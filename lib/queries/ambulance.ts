import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import {
  ACTIVE_TRIP_STATUSES,
  fleetAvailability,
  num,
  tripDistanceKm,
  tripMinutes,
} from "@/lib/operations/rules"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

function facilityScope(context: SessionContext) {
  return { facilityId: context.facilityId ?? "" }
}

export async function listFleet(context: SessionContext) {
  return prisma.ambulance.findMany({
    where: facilityScope(context),
    orderBy: [{ status: "asc" }, { registrationNo: "asc" }],
    select: {
      id: true,
      registrationNo: true,
      callSign: true,
      type: true,
      status: true,
      model: true,
      driverName: true,
      driverPhone: true,
      paramedicName: true,
      oxygenOnBoard: true,
      ventilator: true,
      lastServiceAt: true,
      nextServiceDue: true,
      _count: { select: { trips: true } },
    },
  })
}

export async function listTripOptions(context: SessionContext) {
  const fleet = await prisma.ambulance.findMany({
    where: { ...facilityScope(context), status: { in: ["AVAILABLE", "ON_TRIP"] } },
    orderBy: { registrationNo: "asc" },
    select: { id: true, registrationNo: true, callSign: true, type: true, status: true },
  })
  const active = await prisma.ambulanceTrip.findMany({
    where: { ...facilityScope(context), status: { in: ACTIVE_TRIP_STATUSES as never } },
    select: { ambulanceId: true },
  })
  const busy = new Set(active.map((trip) => trip.ambulanceId))

  return fleet.map((vehicle) => ({
    id: vehicle.id,
    label: `${vehicle.registrationNo}${vehicle.callSign ? ` · ${vehicle.callSign}` : ""} — ${vehicle.type}`,
    busy: busy.has(vehicle.id) || vehicle.status === "ON_TRIP",
  }))
}

export async function listTrips(
  context: SessionContext,
  filter: { status?: string; ambulanceId?: string } = {}
) {
  const trips = await prisma.ambulanceTrip.findMany({
    where: {
      ...orgScope(context),
      ...(filter.status === "active"
        ? { status: { in: ACTIVE_TRIP_STATUSES as never } }
        : filter.status
          ? { status: filter.status as never }
          : {}),
      ...(filter.ambulanceId ? { ambulanceId: filter.ambulanceId } : {}),
    },
    orderBy: { requestedAt: "desc" },
    take: 100,
    select: {
      id: true,
      tripNo: true,
      purpose: true,
      status: true,
      priority: true,
      pickupAddress: true,
      dropAddress: true,
      contactName: true,
      contactPhone: true,
      requestedAt: true,
      dispatchedAt: true,
      atSceneAt: true,
      completedAt: true,
      cancelledAt: true,
      cancelReason: true,
      odometerStart: true,
      odometerEnd: true,
      fareAmount: true,
      notes: true,
      ambulance: { select: { id: true, registrationNo: true, type: true } },
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      requestedBy: { select: { name: true } },
    },
  })

  return trips.map((trip) => ({
    ...trip,
    fare: num(trip.fareAmount),
    minutes: tripMinutes(trip),
    distanceKm: tripDistanceKm(trip),
  }))
}

export async function getAmbulanceSummary(context: SessionContext) {
  const [fleet, trips, fares] = await Promise.all([
    prisma.ambulance.findMany({
      where: facilityScope(context),
      select: { id: true, status: true },
    }),
    prisma.ambulanceTrip.findMany({
      where: { ...orgScope(context) },
      select: {
        ambulanceId: true,
        status: true,
        requestedAt: true,
        completedAt: true,
        fareAmount: true,
        odometerStart: true,
        odometerEnd: true,
        dispatchedAt: true,
      },
    }),
    prisma.ambulanceTrip.aggregate({
      where: { ...orgScope(context), status: "COMPLETED" },
      _sum: { fareAmount: true },
    }),
  ])

  const availability = fleetAvailability(fleet, trips)
  const today = new Date().toDateString()
  const completed = trips.filter((trip) => trip.status === "COMPLETED")
  const runs = completed
    .map((trip) => tripDistanceKm(trip))
    .filter((km): km is number => km !== null)
  const durations = completed
    .map((trip) => tripMinutes(trip))
    .filter((minutes): minutes is number => minutes !== null)

  return {
    ...availability,
    active: trips.filter((trip) =>
      (ACTIVE_TRIP_STATUSES as readonly string[]).includes(trip.status)
    ).length,
    completedToday: completed.filter(
      (trip) => trip.completedAt?.toDateString() === today
    ).length,
    completed: completed.length,
    revenue: num(fares._sum.fareAmount),
    fleetKm: runs.reduce((sum, km) => sum + km, 0),
    avgMinutes:
      durations.length === 0
        ? 0
        : Math.round(durations.reduce((sum, minutes) => sum + minutes, 0) / durations.length),
  }
}

/** Patients a trip can be attached to: those in the building right now. */
export async function listTripPatients(context: SessionContext) {
  const admissions = await prisma.admission.findMany({
    where: {
      organizationId: context.organizationId ?? "",
      status: "ADMITTED",
    },
    orderBy: { admittedAt: "desc" },
    take: 100,
    select: {
      id: true,
      admissionNo: true,
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      ward: { select: { name: true } },
    },
  })

  return admissions.map((admission) => ({
    id: admission.patient.id,
    label: `${admission.patient.firstName} ${admission.patient.lastName} — ${admission.patient.mrn}`,
    ward: admission.ward?.name ?? null,
  }))
}

export async function listAmbulanceTypes() {
  return ["BLS", "ALS", "CARDIAC", "NEONATAL", "MORTUARY"] as const
}
