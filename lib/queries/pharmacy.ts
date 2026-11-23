import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import {
  daysUntil,
  expiryBucket,
  planAllocation,
  stockValue,
  summarisePrescription,
} from "@/lib/pharmacy/stock"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

export type PharmacyScope = "pending" | "dispensed" | "today" | "all"

export async function listPrescriptions(
  context: SessionContext,
  filter: { scope?: PharmacyScope; q?: string } = {}
) {
  const scope = filter.scope ?? "pending"
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  const rows = await prisma.prescription.findMany({
    where: {
      ...orgScope(context),
      ...(scope === "pending"
        ? { status: { in: ["PRESCRIBED", "PARTIALLY_DISPENSED"] as const } }
        : scope === "dispensed"
          ? { status: "DISPENSED" }
          : scope === "today"
            ? { prescribedAt: { gte: startOfDay } }
            : {}),
      ...(filter.q
        ? {
            OR: [
              { prescriptionNo: { contains: filter.q } },
              { patient: { mrn: { contains: filter.q } } },
              { patient: { firstName: { contains: filter.q } } },
              { patient: { lastName: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: { prescribedAt: scope === "pending" ? "asc" : "desc" },
    take: 100,
    select: {
      id: true,
      prescriptionNo: true,
      status: true,
      prescribedAt: true,
      notes: true,
      patient: {
        select: {
          id: true,
          mrn: true,
          firstName: true,
          lastName: true,
          bloodGroup: true,
        },
      },
      encounter: { select: { id: true, encounterNo: true, type: true } },
      admission: { select: { id: true, admissionNo: true, ward: { select: { name: true } } } },
      prescribedBy: { select: { name: true } },
      items: {
        select: {
          id: true,
          drugName: true,
          strength: true,
          form: true,
          dose: true,
          frequency: true,
          quantity: true,
          dispensedQuantity: true,
          isControlled: true,
        },
      },
    },
  })

  return rows.map((row) => ({
    ...row,
    progress: summarisePrescription(row.items),
    hasControlled: row.items.some((item) => item.isControlled),
  }))
}

export async function getPrescription(context: SessionContext, id: string) {
  const prescription = await prisma.prescription.findFirst({
    where: { id, ...orgScope(context) },
    include: {
      patient: {
        select: {
          id: true,
          mrn: true,
          firstName: true,
          lastName: true,
          dateOfBirth: true,
          gender: true,
          bloodGroup: true,
        },
      },
      encounter: { select: { id: true, encounterNo: true, type: true } },
      admission: { select: { id: true, admissionNo: true, ward: { select: { name: true } } } },
      prescribedBy: { select: { id: true, name: true } },
      doctorProfile: { select: { registrationNo: true, user: { select: { name: true } } } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          drug: {
            select: {
              id: true,
              code: true,
              name: true,
              genericName: true,
              schedule: true,
              isControlled: true,
              unit: true,
              gstRate: true,
              batches: {
                where: { isActive: true, quantity: { gt: 0 } },
                orderBy: { expiryDate: "asc" },
                select: {
                  id: true,
                  batchNo: true,
                  expiryDate: true,
                  quantity: true,
                  mrp: true,
                  location: true,
                },
              },
            },
          },
          dispenseItems: {
            select: {
              id: true,
              quantity: true,
              returnedQuantity: true,
              batch: { select: { batchNo: true, expiryDate: true } },
              dispense: { select: { id: true, dispenseNo: true, dispensedAt: true } },
            },
          },
        },
      },
      dispenses: {
        orderBy: { dispensedAt: "desc" },
        include: {
          dispensedBy: { select: { name: true } },
          items: {
            include: {
              drug: { select: { name: true, unit: true } },
              batch: { select: { batchNo: true, expiryDate: true } },
            },
          },
        },
      },
    },
  })

  if (!prescription) return null

  const now = new Date()
  return {
    ...prescription,
    progress: summarisePrescription(prescription.items),
    items: prescription.items.map((item) => ({
      ...item,
      suggested: planAllocation(
        item.drug.batches.map((batch) => ({
          id: batch.id,
          batchNo: batch.batchNo,
          expiryDate: batch.expiryDate,
          quantity: batch.quantity,
          mrp: Number(batch.mrp),
        })),
        Math.max(item.quantity - item.dispensedQuantity, 0),
        now
      ),
      totalStock: item.drug.batches.reduce((sum, batch) => sum + batch.quantity, 0),
    })),
  }
}

export async function listDrugs(
  context: SessionContext,
  filter: { q?: string; lowStockOnly?: boolean } = {}
) {
  const drugs = await prisma.drug.findMany({
    where: {
      ...orgScope(context),
      ...(filter.q
        ? {
            OR: [
              { name: { contains: filter.q } },
              { genericName: { contains: filter.q } },
              { code: { contains: filter.q } },
            ],
          }
        : {}),
    },
    orderBy: [{ name: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      genericName: true,
      form: true,
      strength: true,
      unit: true,
      schedule: true,
      isControlled: true,
      gstRate: true,
      hsnCode: true,
      storage: true,
      isActive: true,
      batches: {
        where: { isActive: true },
        orderBy: { expiryDate: "asc" },
        select: {
          id: true,
          batchNo: true,
          expiryDate: true,
          quantity: true,
          mrp: true,
          purchaseRate: true,
          location: true,
          supplierName: true,
        },
      },
      _count: { select: { prescriptionItems: true } },
    },
  })

  const now = new Date()
  return drugs
    .map((drug) => {
      const usable = drug.batches.filter(
        (batch) => batch.quantity > 0 && expiryBucket(batch.expiryDate, now) !== "expired"
      )
      const stock = usable.reduce((sum, batch) => sum + batch.quantity, 0)
      const nextExpiry = usable[0]?.expiryDate ?? null
      return {
        ...drug,
        stock,
        value: stockValue(usable),
        nextExpiry,
        daysToExpiry: nextExpiry ? daysUntil(nextExpiry, now) : null,
        lowStock: stock <= 20,
      }
    })
    .filter((drug) => (filter.lowStockOnly ? drug.lowStock || drug.stock === 0 : true))
}

export async function listBatches(
  context: SessionContext,
  filter: { filter?: "all" | "expiring" | "expired" | "low" } = {}
) {
  const now = new Date()
  const horizon = new Date(now.getTime() + 90 * 86_400_000)

  const batches = await prisma.drugBatch.findMany({
    where: {
      drug: { ...orgScope(context) },
      isActive: true,
      ...(filter.filter === "expiring" ? { expiryDate: { gte: now, lte: horizon } } : {}),
      ...(filter.filter === "expired" ? { expiryDate: { lt: now } } : {}),
      ...(filter.filter === "low" ? { quantity: { lte: 20 } } : {}),
    },
    orderBy: [{ expiryDate: "asc" }],
    take: 200,
    select: {
      id: true,
      batchNo: true,
      expiryDate: true,
      quantity: true,
      mrp: true,
      purchaseRate: true,
      location: true,
      supplierName: true,
      drug: {
        select: {
          id: true,
          code: true,
          name: true,
          strength: true,
          form: true,
          unit: true,
          schedule: true,
        },
      },
      _count: { select: { dispenseItems: true } },
    },
  })

  return batches.map((batch) => ({
    ...batch,
    bucket: expiryBucket(batch.expiryDate, now),
    daysToExpiry: daysUntil(batch.expiryDate, now),
  }))
}

export async function getPharmacyStats(context: SessionContext) {
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)
  const weekAhead = new Date(Date.now() + 90 * 86_400_000)

  const [pending, dispensedToday, batches, controlledPending] = await Promise.all([
    prisma.prescription.count({
      where: {
        ...orgScope(context),
        status: { in: ["PRESCRIBED", "PARTIALLY_DISPENSED"] },
      },
    }),
    prisma.dispense.count({
      where: { prescription: { ...orgScope(context) }, dispensedAt: { gte: startOfDay } },
    }),
    prisma.drugBatch.findMany({
      where: { drug: { ...orgScope(context) }, isActive: true },
      select: { quantity: true, purchaseRate: true, expiryDate: true },
    }),
    prisma.prescription.count({
      where: {
        ...orgScope(context),
        status: { in: ["PRESCRIBED", "PARTIALLY_DISPENSED"] },
        items: { some: { isControlled: true } },
      },
    }),
  ])

  const now = new Date()
  const live = batches.filter((batch) => width(batch.expiryDate, now) > 0)

  return {
    pending,
    dispensedToday,
    controlledPending,
    lowStock: live.filter((batch) => batch.quantity <= 20).length,
    expiringSoon: live.filter(
      (batch) => batch.expiryDate.getTime() <= weekAhead.getTime() && batch.quantity > 0
    ).length,
    expired: batches.length - live.length,
    stockValue: stockValue(live),
    skus: live.length,
  }
}

function width(expiryDate: Date, now: Date) {
  const end = new Date(expiryDate)
  end.setHours(23, 59, 59, 999)
  return end.getTime() - now.getTime()
}

export async function getPatientPrescriptions(
  context: SessionContext,
  patientId: string,
  filter: { limit?: number } = {}
) {
  const rows = await prisma.prescription.findMany({
    where: { ...orgScope(context), patientId },
    orderBy: { prescribedAt: "desc" },
    take: filter.limit ?? 10,
    select: {
      id: true,
      prescriptionNo: true,
      status: true,
      prescribedAt: true,
      prescribedBy: { select: { name: true } },
      items: {
        select: {
          id: true,
          drugName: true,
          strength: true,
          form: true,
          dose: true,
          route: true,
          frequency: true,
          durationDays: true,
          quantity: true,
          dispensedQuantity: true,
          instructions: true,
        },
      },
      dispenses: {
        select: { id: true, dispenseNo: true, amount: true, dispensedAt: true },
        orderBy: { dispensedAt: "desc" },
        take: 1,
      },
    },
  })

  return rows.map((row) => ({ ...row, progress: summarisePrescription(row.items) }))
}

/** Formulary list used by the prescriber dialog (small payload, active only). */
export async function getFormulary(context: SessionContext) {
  return prisma.drug.findMany({
    where: { ...orgScope(context), isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      genericName: true,
      strength: true,
      form: true,
      unit: true,
      schedule: true,
      isControlled: true,
    },
  })
}
