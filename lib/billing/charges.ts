import type { prisma as appPrisma } from "@/lib/prisma"
import { lineTotals, round2, toNumber } from "@/lib/billing/money"

/**
 * Charge capture.
 *
 * A `ServiceCharge` is written at the point of service, inside the same
 * transaction as the clinical event, so the bill can never be missing something
 * the patient actually received. Invoicing later only *groups* charges; it never
 * has to go looking through lab orders, dispenses and bed history hoping to find
 * everything.
 */

/**
 * The shape of an interactive transaction client for this app's (audited) Prisma
 * instance. Deriving it from the app client keeps the audit extension in play,
 * which a bare `Prisma.TransactionClient` would drop.
 */
export type Tx = Omit<
  typeof appPrisma,
  "$connect" | "$disconnect" | "$on" | "$extends" | "$transaction"
>

export interface ChargeInput {
  organizationId: string
  facilityId: string
  patientId: string
  encounterId?: string | null
  admissionId?: string | null
  sourceType:
    | "CONSULTATION"
    | "BED"
    | "LAB"
    | "RADIOLOGY"
    | "PHARMACY"
    | "BLOOD"
    | "PROCEDURE"
    | "PACKAGE"
    | "AMBULANCE"
    | "MANUAL"
    | "OTHER"
  sourceId?: string | null
  tariffId?: string | null
  description: string
  quantity?: number
  unitPrice: number
  discountAmount?: number
  taxRate?: number
  serviceDate?: Date
  createdById?: string | null
}

/**
 * Writes one charge. Returns `null` when the amount is zero — a free test or a
 * zero-tariff bed should not clutter the ledger — and when an identical charge
 * (same source row) already exists, which makes callers idempotent.
 */
export async function createCharge(tx: Tx, input: ChargeInput) {
  const quantity = input.quantity ?? 1
  const totals = lineTotals({
    quantity,
    unitPrice: input.unitPrice,
    discountAmount: input.discountAmount ?? 0,
    taxRate: input.taxRate ?? 0,
  })
  if (totals.lineTotal <= 0) return null

  if (input.sourceId) {
    const existing = await tx.serviceCharge.findFirst({
      where: {
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        status: { not: "CANCELLED" },
      },
      select: { id: true },
    })
    if (existing) return existing
  }

  return tx.serviceCharge.create({
    data: {
      organizationId: input.organizationId,
      facilityId: input.facilityId,
      patientId: input.patientId,
      encounterId: input.encounterId ?? null,
      admissionId: input.admissionId ?? null,
      sourceType: input.sourceType,
      sourceId: input.sourceId ?? null,
      tariffId: input.tariffId ?? null,
      description: input.description,
      quantity,
      unitPrice: round2(input.unitPrice),
      discountAmount: totals.discountAmount,
      taxRate: input.taxRate ?? 0,
      taxAmount: totals.taxAmount,
      netAmount: totals.lineTotal,
      status: "UNBILLED",
      serviceDate: input.serviceDate ?? new Date(),
      createdById: input.createdById ?? null,
    },
    select: { id: true },
  })
}

/** Charges for a freshly created lab order: one per analyte, price from the catalogue. */
export async function chargeForLabItems(
  tx: Tx,
  args: {
    organizationId: string
    facilityId: string
    patientId: string
    encounterId?: string | null
    admissionId?: string | null
    createdById?: string | null
    items: { id: string; testName: string; price: number; gstRate: number }[]
  }
) {
  for (const item of args.items) {
    await createCharge(tx, {
      organizationId: args.organizationId,
      facilityId: args.facilityId,
      patientId: args.patientId,
      encounterId: args.encounterId,
      admissionId: args.admissionId,
      sourceType: "LAB",
      sourceId: item.id,
      description: `Laboratory — ${item.testName}`,
      unitPrice: item.price,
      taxRate: item.gstRate,
      createdById: args.createdById,
    })
  }
}

/** Charges for an imaging study. */
export async function chargeForStudy(
  tx: Tx,
  args: {
    organizationId: string
    facilityId: string
    patientId: string
    encounterId?: string | null
    admissionId?: string | null
    createdById?: string | null
    studyId: string
    examName: string
    price: number
    gstRate: number
  }
) {
  await createCharge(tx, {
    organizationId: args.organizationId,
    facilityId: args.facilityId,
    patientId: args.patientId,
    encounterId: args.encounterId,
    admissionId: args.admissionId,
    sourceType: "RADIOLOGY",
    sourceId: args.studyId,
    description: `Radiology — ${args.examName}`,
    unitPrice: args.price,
    taxRate: args.gstRate,
    createdById: args.createdById,
  })
}

/** The consultation fee for an appointment that has just opened a chart. */
export async function chargeForConsultation(
  tx: Tx,
  args: {
    organizationId: string
    facilityId: string
    patientId: string
    encounterId: string
    createdById?: string | null
    appointmentId: string
    fee: number
    doctorName: string
  }
) {
  await createCharge(tx, {
    organizationId: args.organizationId,
    facilityId: args.facilityId,
    patientId: args.patientId,
    encounterId: args.encounterId,
    sourceType: "CONSULTATION",
    sourceId: args.appointmentId,
    description: `Consultation — ${args.doctorName}`,
    unitPrice: args.fee,
    createdById: args.createdById,
  })
}

/**
 * Nightly bed charges for a stay.
 *
 * A stay is a time span, not a list of rows, so nights are generated on demand:
 * every night from admission (or the current assignment) up to `through` gets a
 * charge keyed by `bed:<assignmentId>:<yyyy-mm-dd>`, which makes the accrual
 * idempotent — run it as often as you like, from the ward or from the biller.
 */
export async function accrueBedNights(
  tx: Tx,
  args: {
    organizationId: string
    facilityId: string
    patientId: string
    admissionId: string
    encounterId?: string | null
    createdById?: string | null
    assignment: {
      id: string
      startedAt: Date
      endedAt: Date | null
      bed: { code: string; nightlyRate: number; ward: { name: string } }
    }
    through: Date
  }
) {
  const start = new Date(args.assignment.startedAt)
  start.setHours(0, 0, 0, 0)
  const end = new Date(
    Math.min(args.through.getTime(), args.assignment.endedAt?.getTime() ?? args.through.getTime())
  )
  end.setHours(0, 0, 0, 0)

  let created = 0
  const night = new Date(start)
  while (night.getTime() <= end.getTime()) {
    const dayISO = night.toISOString().slice(0, 10)
    const sourceId = `bed:${args.assignment.id}:${dayISO}`
    const existing = await tx.serviceCharge.findFirst({
      where: { sourceType: "BED", sourceId },
      select: { id: true },
    })
    if (!existing) {
      const charge = await createCharge(tx, {
        organizationId: args.organizationId,
        facilityId: args.facilityId,
        patientId: args.patientId,
        admissionId: args.admissionId,
        encounterId: args.encounterId,
        sourceType: "BED",
        sourceId,
        description: `Bed charge — ${args.assignment.bed.ward.name} / ${args.assignment.bed.code} (${dayISO})`,
        unitPrice: args.assignment.bed.nightlyRate,
        serviceDate: new Date(night),
        createdById: args.createdById,
      })
      if (charge) created += 1
    }
    night.setDate(night.getDate() + 1)
  }
  return created
}

/** Pharmacy: one charge per dispensed line, carrying the drug's GST rate. */
export async function chargeForDispense(
  tx: Tx,
  args: {
    organizationId: string
    facilityId: string
    patientId: string
    encounterId?: string | null
    admissionId?: string | null
    createdById?: string | null
    dispenseId: string
    items: {
      dispenseItemId: string
      description: string
      quantity: number
      mrp: number
      gstRate: number
    }[]
  }
) {
  for (const item of args.items) {
    await createCharge(tx, {
      organizationId: args.organizationId,
      facilityId: args.facilityId,
      patientId: args.patientId,
      encounterId: args.encounterId,
      admissionId: args.admissionId,
      sourceType: "PHARMACY",
      sourceId: item.dispenseItemId,
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.mrp,
      taxRate: item.gstRate,
      createdById: args.createdById,
    })
  }
}

/** Convenience: an admission's nightly total, used by the ward and the biller. */
export function bedNightEstimate(
  assignments: {
    startedAt: Date
    endedAt: Date | null
    bed: { nightlyRate: number | string | { toString(): string } }
  }[],
  through: Date
): { nights: number; amount: number } {
  let nights = 0
  let amount = 0
  for (const assignment of assignments) {
    const start = new Date(assignment.startedAt)
    start.setHours(0, 0, 0, 0)
    const endRaw = assignment.endedAt ?? through
    const end = new Date(Math.min(through.getTime(), endRaw.getTime()))
    end.setHours(0, 0, 0, 0)
    const stay = Math.max(0, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1)
    nights += stay
    amount += stay * toNumber(assignment.bed.nightlyRate)
  }
  return { nights, amount: round2(amount) }
}
