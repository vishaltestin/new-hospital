"use server"

/**
 * Pharmacy actions — prescribing, dispensing, returns and stock.
 *
 * The rules that matter:
 *
 *   • A prescription is the clinician's intent; dispensing is the pharmacy's act.
 *     Neither can be edited into the other, and a dispensed line keeps the batch
 *     it came from forever.
 *   • Stock is only ever changed together with a `StockMovement` row inside the
 *     same transaction, so the ledger always explains the balance.
 *   • Batches are allocated first-expiry-first-out and expired ones are invisible.
 *   • Schedule X / controlled drugs need `pharmacy:controlled` in addition to
 *     `pharmacy:dispense`; the check is on the server, not the button.
 */
import { revalidatePath } from "next/cache"

import { protectedAction } from "@/lib/rbac/guard"
import { prisma } from "@/lib/prisma"
import { isRouteCompatible } from "@/lib/pharmacy/routes"
import { actionError, actionOk, fromZodError } from "@/lib/result"
import { consumeSequence } from "@/lib/sequences"
import {
  batchReceiptSchema,
  dispenseReturnSchema,
  dispenseSchema,
  drugSchema,
  prescriptionSchema,
  stockAdjustmentSchema,
} from "@/lib/validation/pharmacy"
import { planAllocation, summarisePrescription } from "@/lib/pharmacy/stock"
import { chargeForDispense } from "@/lib/billing/charges"
import { withTx } from "@/lib/db/tx"

function revalidatePharmacy(input: {
  patientId?: string
  encounterId?: string | null
  prescriptionId?: string
}) {
  revalidatePath("/pharmacy")
  revalidatePath("/pharmacy/stock")
  revalidatePath("/pharmacy/drugs")
  if (input.prescriptionId) revalidatePath(`/pharmacy/${input.prescriptionId}`)
  if (input.patientId) revalidatePath(`/patients/${input.patientId}`)
  if (input.encounterId) revalidatePath(`/encounters/${input.encounterId}`)
}

// ─── Prescribing ────────────────────────────────────────────────────────────

export const createPrescription = protectedAction<
  unknown,
  { id: string; prescriptionNo: string; items: number }
>("prescription:create", async (context, input) => {
  const parsed = prescriptionSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  if (!context.organizationId) {
    return actionError("Your account is not attached to an organisation.", {
      code: "FORBIDDEN",
    })
  }

  const patient = await prisma.patient.findUnique({
    where: { id: data.patientId },
    select: { id: true, facilityId: true },
  })
  if (!patient) return actionError("Patient not found.", { code: "NOT_FOUND" })

  const drugs = await prisma.drug.findMany({
    where: {
      id: { in: data.items.map((item) => item.drugId) },
      organizationId: context.organizationId,
      isActive: true,
    },
  })
  if (drugs.length !== new Set(data.items.map((item) => item.drugId)).size) {
    return actionError("One of those drugs is not in the formulary.", { code: "VALIDATION" })
  }
  const drugById = new Map(drugs.map((drug) => [drug.id, drug]))

  // Safety: an injection cannot be "oral", a tablet cannot be "IV".
  for (const item of data.items) {
    const drug = drugById.get(item.drugId)!
    if (!isRouteCompatible(drug.form, item.route)) {
      return actionError(
        `${drug.name} is a ${drug.form.toLowerCase()} and cannot be given by the ${item.route.toLowerCase()} route.`,
        { code: "VALIDATION" }
      )
    }
  }

  // The prescribing clinician's profile, for the printed prescription header.
  const doctorProfile = await prisma.doctorProfile.findUnique({
    where: { userId: context.userId },
    select: { id: true },
  })

  const prescription = await withTx(async (tx) => {
    const sequence = await consumeSequence(tx, "pharmacy.rx")

    const created = await tx.prescription.create({
      data: {
        prescriptionNo: sequence.formatted,
        organizationId: context.organizationId!,
        facilityId: patient.facilityId ?? context.facilityId ?? "",
        patientId: patient.id,
        encounterId: data.encounterId ?? null,
        admissionId: data.admissionId ?? null,
        doctorProfileId: doctorProfile?.id ?? null,
        prescribedById: context.userId,
        createdById: context.userId,
        notes: data.notes || null,
        status: "PRESCRIBED",
        items: {
          create: data.items.map((item) => {
            const drug = drugById.get(item.drugId)!
            return {
              drugId: drug.id,
              drugName: drug.name,
              strength: drug.strength,
              form: drug.form,
              dose: item.dose,
              route: item.route,
              frequency: item.frequency,
              durationDays: item.durationDays,
              quantity: item.quantity,
              instructions: item.instructions || null,
              isControlled: drug.isControlled || drug.schedule === "X",
            }
          }),
        },
      },
      select: { id: true, prescriptionNo: true },
    })

    return created
  })

  revalidatePharmacy({
    patientId: patient.id,
    encounterId: data.encounterId,
    prescriptionId: prescription.id,
  })

  return actionOk(
    { ...prescription, items: data.items.length },
    `Prescription ${prescription.prescriptionNo} sent to the pharmacy.`
  )
})

export const cancelPrescription = protectedAction<
  unknown,
  { id: string }
>("prescription:create", async (context, input) => {
  const { prescriptionId } = input as { prescriptionId?: string }
  if (!prescriptionId) return actionError("Prescription is required.", { code: "VALIDATION" })

  const prescription = await prisma.prescription.findUnique({
    where: { id: prescriptionId },
    select: {
      id: true,
      patientId: true,
      encounterId: true,
      status: true,
      prescribedById: true,
      items: { select: { dispensedQuantity: true } },
    },
  })
  if (!prescription) return actionError("Prescription not found.", { code: "NOT_FOUND" })
  if (prescription.status === "DISPENSED") {
    return actionError("A dispensed prescription cannot be cancelled — process a return.", {
      code: "CONFLICT",
    })
  }
  if (
    prescription.items.some((item) => item.dispensedQuantity > 0) &&
    !context.can("pharmacy:return")
  ) {
    return actionError("Part of this prescription was dispensed. Ask the pharmacy.", {
      code: "FORBIDDEN",
    })
  }
  if (prescription.prescribedById !== context.userId && !context.can("prescription:verify")) {
    return actionError("You can only cancel your own prescriptions.", { code: "FORBIDDEN" })
  }

  await prisma.prescription.update({
    where: { id: prescription.id },
    data: { status: "CANCELLED" },
  })

  revalidatePharmacy({
    patientId: prescription.patientId,
    encounterId: prescription.encounterId,
    prescriptionId: prescription.id,
  })
  return actionOk({ id: prescription.id }, "Prescription cancelled.")
})

// ─── Dispensing ─────────────────────────────────────────────────────────────

interface AllocatableRow {
  id: string
  batchNo: string
  expiryDate: Date
  quantity: number
  mrp: unknown
}

export const dispensePrescription = protectedAction<
  unknown,
  { dispenseNo: string; amount: number; lines: number; shortfall: string[] }
>("pharmacy:dispense", async (context, input) => {
  const parsed = dispenseSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const prescription = await prisma.prescription.findUnique({
    where: { id: data.prescriptionId },
    select: {
      id: true,
      prescriptionNo: true,
      patientId: true,
      encounterId: true,
      facilityId: true,
      status: true,
      items: {
        select: {
          id: true,
          drugId: true,
          drugName: true,
          quantity: true,
          dispensedQuantity: true,
          isControlled: true,
        },
      },
    },
  })
  if (!prescription) return actionError("Prescription not found.", { code: "NOT_FOUND" })
  if (prescription.status === "CANCELLED") {
    return actionError("This prescription was cancelled.", { code: "CONFLICT" })
  }
  if (prescription.status === "DISPENSED") {
    return actionError("This prescription is already fully dispensed.", { code: "CONFLICT" })
  }

  const itemById = new Map(prescription.items.map((item) => [item.id, item]))

  const needsControlled = data.allocations.some(
    (allocation) => itemById.get(allocation.prescriptionItemId)?.isControlled
  )
  if (needsControlled && !context.can("pharmacy:controlled")) {
    return actionError(
      "This prescription contains a controlled substance. A pharmacist supervisor must dispense it.",
      { code: "FORBIDDEN" }
    )
  }

  const now = new Date()
  const shortfalls: string[] = []
  const plans: {
    itemId: string
    batchId: string
    quantity: number
    mrp: number
  }[] = []

  for (const allocation of data.allocations) {
    const item = itemById.get(allocation.prescriptionItemId)
    if (!item) {
      return actionError("One of the lines is not on this prescription.", { code: "VALIDATION" })
    }
    const remaining = item.quantity - item.dispensedQuantity
    if (allocation.quantity > remaining) {
      shortfalls.push(`${item.drugName}: only ${remaining} left to dispense`)
      continue
    }

    const batch = (await prisma.drugBatch.findUnique({
      where: { id: allocation.batchId },
      select: { id: true, drugId: true, batchNo: true, expiryDate: true, quantity: true, mrp: true },
    })) as AllocatableRow & { drugId: string } | null

    if (!batch || batch.drugId !== item.drugId) {
      return actionError(`Batch does not belong to ${item.drugName}.`, { code: "VALIDATION" })
    }
    if (batch.expiryDate.getTime() < now.getTime()) {
      shortfalls.push(`${item.drugName}: batch ${batch.batchNo} has expired`)
      continue
    }
    if (batch.quantity < allocation.quantity) {
      shortfalls.push(`${item.drugName}: batch ${batch.batchNo} has ${batch.quantity} left`)
      continue
    }

    plans.push({
      itemId: item.id,
      batchId: batch.id,
      quantity: allocation.quantity,
      mrp: Number(batch.mrp),
    })
  }

  if (plans.length === 0) {
    return actionError(
      shortfalls[0] ?? "Nothing could be allocated — check the batch and quantity.",
      { code: "CONFLICT" }
    )
  }

  const amount = plans.reduce((sum, plan) => sum + plan.quantity * plan.mrp, 0)

  const result = await withTx(async (tx) => {
    const sequence = await consumeSequence(tx, "pharmacy.dispense")

    const dispense = await tx.dispense.create({
      data: {
        dispenseNo: sequence.formatted,
        facilityId: prescription.facilityId,
        prescriptionId: prescription.id,
        patientId: prescription.patientId,
        dispensedById: context.userId,
        status: "COMPLETED",
        amount,
        chargeStatus: "PENDING",
        notes: data.notes || null,
        items: {
          create: plans.map((plan) => ({
            prescriptionItemId: plan.itemId,
            drugId: itemById.get(plan.itemId)!.drugId,
            batchId: plan.batchId,
            quantity: plan.quantity,
            mrp: plan.mrp,
            amount: plan.quantity * plan.mrp,
          })),
        },
      },
      select: { id: true, dispenseNo: true },
    })

    for (const plan of plans) {
      const batch = await tx.drugBatch.update({
        where: { id: plan.batchId },
        data: { quantity: { decrement: plan.quantity } },
        select: { quantity: true },
      })
      await tx.stockMovement.create({
        data: {
          drugId: itemById.get(plan.itemId)!.drugId,
          batchId: plan.batchId,
          type: "ISSUE",
          quantity: -plan.quantity,
          balanceAfter: batch.quantity,
          referenceType: "Dispense",
          referenceId: dispense.id,
          performedById: context.userId,
          notes: `Dispensed on ${prescription.prescriptionNo}`,
        },
      })
      await tx.prescriptionItem.update({
        where: { id: plan.itemId },
        data: { dispensedQuantity: { increment: plan.quantity } },
      })
    }

    // Billing hand-off: each dispensed line becomes a charge carrying the
    // drug's own GST rate, so the invoice is built from facts, not a re-price.
    const dispenseItems = await tx.dispenseItem.findMany({
      where: { dispenseId: dispense.id },
      select: {
        id: true,
        quantity: true,
        mrp: true,
        drug: {
          select: { name: true, strength: true, gstRate: true, form: true },
        },
      },
    })
    await chargeForDispense(tx, {
      organizationId: context.organizationId ?? "",
      facilityId: prescription.facilityId,
      patientId: prescription.patientId,
      encounterId: prescription.encounterId,
      createdById: context.userId,
      dispenseId: dispense.id,
      items: dispenseItems.map((item) => ({
        dispenseItemId: item.id,
        description: `${item.drug.name} ${item.drug.strength ?? ""}`.trim(),
        quantity: item.quantity,
        mrp: Number(item.mrp),
        gstRate: Number(item.drug.gstRate),
      })),
    })

    const updatedItems = await tx.prescriptionItem.findMany({
      where: { prescriptionId: prescription.id },
      select: { quantity: true, dispensedQuantity: true },
    })
    const summary = summarisePrescription(updatedItems)
    await tx.prescription.update({
      where: { id: prescription.id },
      data: {
        status: summary.complete
          ? "DISPENSED"
          : summary.dispensedUnits > 0
            ? "PARTIALLY_DISPENSED"
            : "PRESCRIBED",
      },
    })

    return { dispense, summary }
  })

  revalidatePharmacy({
    patientId: prescription.patientId,
    encounterId: prescription.encounterId,
    prescriptionId: prescription.id,
  })

  return actionOk(
    {
      dispenseNo: result.dispense.dispenseNo,
      amount,
      lines: plans.length,
      shortfall: shortfalls,
    },
    shortfalls.length > 0
      ? `Dispensed ${plans.length} line(s); ${shortfalls.length} could not be filled.`
      : `Dispensed ${plans.length} line(s) · ${result.summary.label}.`
  )
})

export const returnDispense = protectedAction<
  unknown,
  { returned: number; amount: number }
>("pharmacy:return", async (context, input) => {
  const parsed = dispenseReturnSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const dispense = await prisma.dispense.findUnique({
    where: { id: data.dispenseId },
    select: {
      id: true,
      dispenseNo: true,
      prescriptionId: true,
      patientId: true,
      status: true,
      prescription: { select: { encounterId: true } },
      items: {
        select: {
          id: true,
          drugId: true,
          batchId: true,
          quantity: true,
          returnedQuantity: true,
          mrp: true,
        },
      },
    },
  })
  if (!dispense) return actionError("Dispense not found.", { code: "NOT_FOUND" })
  if (dispense.status === "RETURNED") {
    return actionError("Everything on this dispense has already been returned.", {
      code: "CONFLICT",
    })
  }

  const itemById = new Map(dispense.items.map((item) => [item.id, item]))
  let amount = 0
  let returned = 0

  for (const line of data.items) {
    const item = itemById.get(line.dispenseItemId)
    if (!item) return actionError("That line is not on this dispense.", { code: "VALIDATION" })
    const available = item.quantity - item.returnedQuantity
    if (line.quantity > available) {
      return actionError(`You can return at most ${available} of that line.`, {
        code: "VALIDATION",
      })
    }
    returned += line.quantity
    amount += line.quantity * Number(item.mrp)
  }

  await withTx(async (tx) => {
    for (const line of data.items) {
      const item = itemById.get(line.dispenseItemId)!
      await tx.dispenseItem.update({
        where: { id: item.id },
        data: { returnedQuantity: { increment: line.quantity } },
      })
      const batch = await tx.drugBatch.update({
        where: { id: item.batchId },
        data: { quantity: { increment: line.quantity } },
        select: { quantity: true },
      })
      await tx.stockMovement.create({
        data: {
          drugId: item.drugId,
          batchId: item.batchId,
          type: "RETURN",
          quantity: line.quantity,
          balanceAfter: batch.quantity,
          referenceType: "Dispense",
          referenceId: dispense.id,
          performedById: context.userId,
          notes: data.reason,
        },
      })
      await tx.prescriptionItem.updateMany({
        where: {
          prescriptionId: dispense.prescriptionId,
          dispenseItems: { some: { id: item.id } },
        },
        data: { dispensedQuantity: { decrement: line.quantity } },
      })
    }

    const items = await tx.dispenseItem.findMany({
      where: { dispenseId: dispense.id },
      select: { quantity: true, returnedQuantity: true },
    })
    const allReturned = items.every((item) => item.returnedQuantity >= item.quantity)
    await tx.dispense.update({
      where: { id: dispense.id },
      data: {
        status: allReturned ? "RETURNED" : "PARTIALLY_RETURNED",
        amount: { decrement: amount },
      },
    })

    const prescriptionItems = await tx.prescriptionItem.findMany({
      where: { prescriptionId: dispense.prescriptionId },
      select: { quantity: true, dispensedQuantity: true },
    })
    const summary = summarisePrescription(prescriptionItems)
    await tx.prescription.update({
      where: { id: dispense.prescriptionId },
      data: {
        status: summary.dispensedUnits === 0 ? "PRESCRIBED" : "PARTIALLY_DISPENSED",
      },
    })
  })

  revalidatePharmacy({
    patientId: dispense.patientId,
    encounterId: dispense.prescription.encounterId,
    prescriptionId: dispense.prescriptionId,
  })

  return actionOk(
    { returned, amount },
    `${returned} unit(s) returned to stock.`
  )
})

// ─── Stock & formulary ──────────────────────────────────────────────────────

export const upsertDrug = protectedAction<unknown, { id: string }>(
  "pharmacy:stock",
  async (context, input) => {
    const parsed = drugSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data
    if (!context.organizationId) {
      return actionError("Your account is not attached to an organisation.", {
        code: "FORBIDDEN",
      })
    }

    const drug = await prisma.drug.upsert({
      where: {
        organizationId_code: { organizationId: context.organizationId, code: data.code },
      },
      update: {
        name: data.name,
        genericName: data.genericName || null,
        form: data.form,
        strength: data.strength || null,
        unit: data.unit,
        schedule: data.schedule,
        isControlled: data.isControlled || data.schedule === "X",
        gstRate: data.gstRate,
        hsnCode: data.hsnCode || null,
        storage: data.storage || null,
        isActive: data.isActive,
      },
      create: {
        organizationId: context.organizationId,
        code: data.code,
        name: data.name,
        genericName: data.genericName || null,
        form: data.form,
        strength: data.strength || null,
        unit: data.unit,
        schedule: data.schedule,
        isControlled: data.isControlled || data.schedule === "X",
        gstRate: data.gstRate,
        hsnCode: data.hsnCode || null,
        storage: data.storage || null,
        isActive: data.isActive,
      },
      select: { id: true },
    })

    revalidatePharmacy({})
    return actionOk(drug, "Drug saved to the formulary.")
  }
)

export const receiveBatch = protectedAction<
  unknown,
  { id: string; batchNo: string; quantity: number }
>("pharmacy:stock", async (context, input) => {
  const parsed = batchReceiptSchema.safeParse(input)
  if (!parsed.success) return fromZodError(parsed.error)
  const data = parsed.data

  const expiry = new Date(data.expiryDateISO)
  if (Number.isNaN(expiry.getTime())) {
    return actionError("Enter a valid expiry date.", { code: "VALIDATION" })
  }
  if (expiry.getTime() < Date.now()) {
    return actionError("That batch has already expired — it cannot be received.", {
      code: "VALIDATION",
    })
  }

  const drug = await prisma.drug.findUnique({
    where: { id: data.drugId },
    select: { id: true, name: true },
  })
  if (!drug) return actionError("Drug not found.", { code: "NOT_FOUND" })

  const batch = await withTx(async (tx) => {
    const existing = await tx.drugBatch.findFirst({
      where: { drugId: drug.id, batchNo: data.batchNo },
      select: { id: true },
    })

    const saved = existing
      ? await tx.drugBatch.update({
          where: { id: existing.id },
          data: {
            quantity: { increment: data.quantity },
            mrp: data.mrp,
            purchaseRate: data.purchaseRate,
            expiryDate: expiry,
            location: data.location || null,
            supplierName: data.supplierName || null,
          },
          select: { id: true, quantity: true, batchNo: true },
        })
      : await tx.drugBatch.create({
          data: {
            drugId: drug.id,
            batchNo: data.batchNo,
            expiryDate: expiry,
            mrp: data.mrp,
            purchaseRate: data.purchaseRate,
            quantity: data.quantity,
            location: data.location || null,
            supplierName: data.supplierName || null,
          },
          select: { id: true, quantity: true, batchNo: true },
        })

    await tx.stockMovement.create({
      data: {
        drugId: drug.id,
        batchId: saved.id,
        type: existing ? "RECEIPT" : "OPENING",
        quantity: data.quantity,
        balanceAfter: saved.quantity,
        referenceType: "Batch",
        referenceId: saved.id,
        performedById: context.userId,
        notes: data.supplierName ? `Received from ${data.supplierName}` : null,
      },
    })

    return saved
  })

  revalidatePharmacy({})
  return actionOk(
    { id: batch.id, batchNo: batch.batchNo, quantity: batch.quantity },
    `${data.quantity} × ${drug.name} added to batch ${batch.batchNo}.`
  )
})

export const adjustStock = protectedAction<unknown, { balance: number }>(
  "pharmacy:stock",
  async (context, input) => {
    const parsed = stockAdjustmentSchema.safeParse(input)
    if (!parsed.success) return fromZodError(parsed.error)
    const data = parsed.data

    const batch = await prisma.drugBatch.findUnique({
      where: { id: data.batchId },
      select: { id: true, drugId: true, batchNo: true, quantity: true, drug: { select: { name: true } } },
    })
    if (!batch) return actionError("Batch not found.", { code: "NOT_FOUND" })
    if (batch.quantity + data.quantity < 0) {
      return actionError(
        `Batch ${batch.batchNo} only has ${batch.quantity} on hand.`,
        { code: "CONFLICT" }
      )
    }

    const updated = await withTx(async (tx) => {
      const saved = await tx.drugBatch.update({
        where: { id: batch.id },
        data: { quantity: { increment: data.quantity } },
        select: { quantity: true },
      })
      await tx.stockMovement.create({
        data: {
          drugId: batch.drugId,
          batchId: batch.id,
          type: data.type,
          quantity: data.quantity,
          balanceAfter: saved.quantity,
          referenceType: "Manual",
          referenceId: batch.id,
          performedById: context.userId,
          notes: data.notes,
        },
      })
      return saved
    })

    revalidatePharmacy({})
    return actionOk(
      { balance: updated.quantity },
      `Stock ${data.quantity > 0 ? "increased" : "reduced"} — ${batch.drug.name} batch ${batch.batchNo} now ${updated.quantity}.`
    )
  }
)

/** Suggests batches for a line, so the UI offers the same FEFO order the server uses. */
export const suggestBatches = protectedAction<
  { drugId: string; quantity: number },
  { allocations: { batchId: string; batchNo: string; quantity: number; mrp: number }[]; shortfall: number }
>("pharmacy:dispense", async (_context, input) => {
  const batches = await prisma.drugBatch.findMany({
    where: { drugId: input.drugId, quantity: { gt: 0 }, isActive: true },
    select: { id: true, batchNo: true, expiryDate: true, quantity: true, mrp: true },
  })

  const plan = planAllocation(
    batches.map((batch) => ({ ...batch, mrp: Number(batch.mrp) })),
    input.quantity,
    new Date()
  )

  return actionOk({
    allocations: plan.allocations.map((allocation) => ({
      batchId: allocation.batchId,
      batchNo: allocation.batchNo,
      quantity: allocation.quantity,
      mrp: allocation.mrp,
    })),
    shortfall: plan.shortfall,
  })
})

export const findFormularyDrugs = protectedAction<
  { q?: string },
  { id: string; name: string; strength: string | null; form: string; schedule: string }[]
>("prescription:create", async (context, input) => {
  const q = (input.q ?? "").trim()
  const drugs = await prisma.drug.findMany({
    where: {
      organizationId: context.organizationId ?? "",
      isActive: true,
      ...(q
        ? {
            OR: [
              { name: { contains: q } },
              { genericName: { contains: q } },
              { code: { contains: q } },
            ],
          }
        : {}),
    },
    orderBy: { name: "asc" },
    take: 20,
    select: { id: true, name: true, strength: true, form: true, schedule: true },
  })
  return actionOk(drugs)
})
