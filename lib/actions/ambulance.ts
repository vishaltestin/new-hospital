"use server"

/**
 * Ambulance fleet and trips.
 *
 * The rules that matter:
 *
 *   • A vehicle is one of four things — available, on a trip, in the workshop,
 *     off the road — and a trip is what takes it out of the available pool.
 *     Dispatching flips the vehicle to `ON_TRIP`; completing or cancelling puts
 *     it back, so the fleet board cannot disagree with the trips on it.
 *   • One live trip per vehicle: a second dispatch on a vehicle already out is
 *     refused rather than queued.
 *   • The fare is priced from the tariff master by vehicle class
 *     (`AMB-BLS/ALS/CARDIAC/NEONATAL/MORTUARY`), only on completion, and only
 *     when the trip is carrying a registered patient — a pick-up that ends at
 *     another hospital still bills, but to nobody we know there is no charge.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma, type Tx } from "@/lib/prisma"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import { createCharge } from "@/lib/billing/charges"
import { ambulanceTariffCode } from "@/lib/operations/rules"
import {
  ambulanceSchema,
  ambulanceTripSchema,
  fleetStatusSchema,
  tripActionSchema,
} from "@/lib/validation/operations"

function revalidateAmbulance() {
  revalidatePath("/ambulance")
  revalidatePath("/ambulance/trips")
  revalidatePath("/dashboard")
}

const LIVE_TRIP = ["REQUESTED", "DISPATCHED", "AT_SCENE"]

export const upsertAmbulance = protectedAction<unknown, { id: string; registrationNo: string }>(
  "ambulance:manage",
  async (context, input) => {
    const parsed = ambulanceSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const registrationNo = data.registrationNo.toUpperCase().replace(/\s+/g, " ")
    const clash = await prisma.ambulance.findFirst({
      where: {
        registrationNo,
        ...(data.id ? { id: { not: data.id } } : {}),
      },
      select: { id: true },
    })
    if (clash) {
      return actionError(`${registrationNo} is already registered in the fleet.`, {
        code: "CONFLICT",
      })
    }

    const payload = {
      facilityId: context.facilityId,
      registrationNo,
      callSign: data.callSign || null,
      type: data.type as never,
      status: data.status as never,
      model: data.model || null,
      driverName: data.driverName || null,
      driverPhone: data.driverPhone || null,
      paramedicName: data.paramedicName || null,
      oxygenOnBoard: data.oxygenOnBoard,
      ventilator: data.ventilator,
      lastServiceAt: data.lastServiceAtISO ? new Date(data.lastServiceAtISO) : null,
      nextServiceDue: data.nextServiceDueISO ? new Date(data.nextServiceDueISO) : null,
      notes: data.notes || null,
    }

    const vehicle = data.id
      ? await prisma.ambulance.update({ where: { id: data.id }, data: payload })
      : await prisma.ambulance.create({ data: payload })

    revalidateAmbulance()
    return actionOk(
      { id: vehicle.id, registrationNo: vehicle.registrationNo },
      `${vehicle.registrationNo} saved`
    )
  }
)

export const requestTrip = protectedAction<unknown, { id: string; tripNo: string }>(
  "ambulance:dispatch",
  async (context, input) => {
    const parsed = ambulanceTripSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId || !context.facilityId) {
      return actionError("Your account is not attached to a facility.", { code: "FORBIDDEN" })
    }

    const vehicle = await prisma.ambulance.findFirst({
      where: { id: data.ambulanceId, facilityId: context.facilityId },
      select: { id: true, registrationNo: true, status: true },
    })
    if (!vehicle) return actionError("Ambulance not found.", { code: "NOT_FOUND" })
    if (vehicle.status === "OFF_ROAD" || vehicle.status === "MAINTENANCE") {
      return actionError(
        `${vehicle.registrationNo} is ${vehicle.status === "OFF_ROAD" ? "off the road" : "in the workshop"}.`,
        { code: "CONFLICT" }
      )
    }

    const busy = await prisma.ambulanceTrip.findFirst({
      where: { ambulanceId: vehicle.id, status: { in: LIVE_TRIP as never } },
      select: { tripNo: true },
    })
    if (busy) {
      return actionError(`${vehicle.registrationNo} is already out on ${busy.tripNo}.`, {
        code: "CONFLICT",
      })
    }

    const trip = await prisma.$transaction(async (tx) => {
      const sequence = await consumeSequence(tx as unknown as Tx, "ambulance.trip")
      return tx.ambulanceTrip.create({
        data: {
          tripNo: sequence.formatted,
          organizationId: context.organizationId!,
          facilityId: context.facilityId!,
          ambulanceId: vehicle.id,
          patientId: data.patientId || null,
          encounterId: data.encounterId || null,
          requestedById: context.userId,
          purpose: data.purpose as never,
          status: "REQUESTED",
          priority: data.priority as never,
          pickupAddress: data.pickupAddress || null,
          dropAddress: data.dropAddress || null,
          contactName: data.contactName || null,
          contactPhone: data.contactPhone || null,
          requestedAt: new Date(),
          notes: data.notes || null,
        },
        select: { id: true, tripNo: true },
      })
    })

    revalidateAmbulance()
    return actionOk({ id: trip.id, tripNo: trip.tripNo }, `${trip.tripNo} logged for ${vehicle.registrationNo}`)
  }
)

export const actOnTrip = protectedAction<
  unknown,
  { id: string; status: string; fareAmount?: number }
>("ambulance:dispatch", async (context, input) => {
  const parsed = tripActionSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const trip = await prisma.ambulanceTrip.findFirst({
    where: { id: data.tripId, organizationId: context.organizationId ?? "" },
    select: {
      id: true,
      tripNo: true,
      status: true,
      organizationId: true,
      facilityId: true,
      ambulanceId: true,
      patientId: true,
      encounterId: true,
      dispatchedAt: true,
      purpose: true,
      ambulance: { select: { id: true, registrationNo: true, type: true } },
    },
  })
  if (!trip) return actionError("Trip not found.", { code: "NOT_FOUND" })
  if (trip.status === "COMPLETED" || trip.status === "CANCELLED") {
    return actionError(`${trip.tripNo} is already ${trip.status.toLowerCase()}.`, { code: "CONFLICT" })
  }

  const now = new Date()

  if (data.action === "DISPATCH") {
    if (trip.status !== "REQUESTED") {
      return actionError("Only a requested trip can be dispatched.", { code: "CONFLICT" })
    }
    await prisma.$transaction(async (tx) => {
      await tx.ambulanceTrip.update({
        where: { id: trip.id },
        data: { status: "DISPATCHED", dispatchedAt: now, driverId: data.driverId || undefined },
      })
      await tx.ambulance.update({
        where: { id: trip.ambulanceId },
        data: { status: "ON_TRIP" },
      })
    })
    revalidateAmbulance()
    return actionOk(
      { id: trip.id, status: "DISPATCHED" },
      `${trip.ambulance.registrationNo} dispatched on ${trip.tripNo}`
    )
  }

  if (data.action === "AT_SCENE") {
    if (trip.status !== "DISPATCHED") {
      return actionError("The vehicle has to be en route before it reaches the scene.", {
        code: "CONFLICT",
      })
    }
    await prisma.ambulanceTrip.update({
      where: { id: trip.id },
      data: { status: "AT_SCENE", atSceneAt: now },
    })
    revalidateAmbulance()
    return actionOk({ id: trip.id, status: "AT_SCENE" }, `${trip.tripNo} at scene`)
  }

  if (data.action === "CANCEL") {
    await prisma.$transaction(async (tx) => {
      await tx.ambulanceTrip.update({
        where: { id: trip.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancelReason: data.cancelReason || data.notes || "Cancelled",
        },
      })
      const live = await tx.ambulanceTrip.count({
        where: {
          ambulanceId: trip.ambulanceId,
          status: { in: LIVE_TRIP as never },
          id: { not: trip.id },
        },
      })
      await tx.ambulance.update({
        where: { id: trip.ambulanceId },
        data: { status: live > 0 ? "ON_TRIP" : "AVAILABLE" },
      })
    })
    revalidateAmbulance()
    return actionOk({ id: trip.id, status: "CANCELLED" }, `${trip.tripNo} cancelled`)
  }

  // COMPLETE — the fare is priced from the tariff master by vehicle class.
  const charged = await prisma.$transaction(async (tx) => {
    const tariff = await tx.serviceTariff.findFirst({
      where: {
        organizationId: trip.organizationId,
        code: ambulanceTariffCode(trip.ambulance.type),
        isActive: true,
      },
      select: { id: true, name: true, price: true, gstRate: true },
    })

    const fare = data.fareAmount ?? (tariff ? Number(tariff.price) : 0)

    await tx.ambulanceTrip.update({
      where: { id: trip.id },
      data: {
        status: "COMPLETED",
        completedAt: now,
        dispatchedAt: trip.dispatchedAt ?? now,
        odometerStart: data.odometerStart ?? undefined,
        odometerEnd: data.odometerEnd ?? undefined,
        fareAmount: fare,
        notes: data.notes || undefined,
      },
    })

    const live = await tx.ambulanceTrip.count({
      where: {
        ambulanceId: trip.ambulanceId,
        status: { in: LIVE_TRIP as never },
        id: { not: trip.id },
      },
    })
    await tx.ambulance.update({
      where: { id: trip.ambulanceId },
      data: { status: live > 0 ? "ON_TRIP" : "AVAILABLE" },
    })

    if (!trip.patientId || !tariff || fare <= 0) return { fare, charged: false }

    const charge = await createCharge(tx, {
      organizationId: trip.organizationId,
      facilityId: trip.facilityId,
      patientId: trip.patientId,
      encounterId: trip.encounterId,
      sourceType: "AMBULANCE",
      sourceId: `amb:${trip.id}`,
      tariffId: tariff.id,
      description: `${tariff.name} — ${trip.tripNo}`,
      quantity: 1,
      unitPrice: fare,
      taxRate: Number(tariff.gstRate),
      serviceDate: now,
      createdById: context.userId,
    })
    return { fare, charged: charge !== null }
  })

  revalidateAmbulance()
  return actionOk(
    { id: trip.id, status: "COMPLETED", fareAmount: charged.fare, charged: charged.charged },
    charged.charged
      ? `${trip.tripNo} completed — ₹${charged.fare.toLocaleString("en-IN")} added to the bill`
      : `${trip.tripNo} completed`
  )
})

/** Marks a vehicle in or out of the workshop without raising a trip. */
export const setFleetStatus = protectedAction<unknown, { id: string; status: string }>(
  "ambulance:manage",
  async (context, input) => {
    const parsed = fleetStatusSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const vehicle = await prisma.ambulance.findFirst({
      where: { id: data.ambulanceId, facilityId: context.facilityId ?? "" },
      select: { id: true, registrationNo: true, status: true },
    })
    if (!vehicle) return actionError("Ambulance not found.", { code: "NOT_FOUND" })

    const busy = await prisma.ambulanceTrip.count({
      where: { ambulanceId: vehicle.id, status: { in: LIVE_TRIP as never } },
    })
    if (busy > 0 && data.status !== "ON_TRIP") {
      return actionError(`${vehicle.registrationNo} is still on a live trip.`, { code: "CONFLICT" })
    }

    const updated = await prisma.ambulance.update({
      where: { id: vehicle.id },
      data: { status: data.status as never },
      select: { id: true, status: true },
    })
    revalidateAmbulance()
    return actionOk(
      { id: updated.id, status: updated.status },
      `${vehicle.registrationNo} marked ${data.status.toLowerCase().replace(/_/g, " ")}`
    )
  }
)
