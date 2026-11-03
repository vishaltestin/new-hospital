import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import {
  average,
  bucketSeries,
  growthPercent,
  minutesBetween,
  monthBuckets,
  occupancyRate,
  percentage,
  percentile90,
  sum,
  topN,
  withShare,
} from "@/lib/analytics/rules"

function num(value: { toString(): string } | number | null | undefined): number {
  if (value === null || value === undefined) return 0
  return typeof value === "number" ? value : Number(value.toString())
}

function facilityScope(context: SessionContext) {
  return { facilityId: context.facilityId ?? "" }
}

// ─── Headline numbers ───────────────────────────────────────────────────────

export async function getKpiCards(context: SessionContext) {
  const scope = facilityScope(context)
  const now = new Date()
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const lastMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
  const todayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))

  const [thisMonthRevenue, lastMonthRevenue, todayRevenue, todayOpd, beds, collections, outstanding] =
    await Promise.all([
      prisma.serviceCharge.aggregate({
        where: { ...scope, createdAt: { gte: monthStart }, status: { not: "CANCELLED" } },
        _sum: { netAmount: true },
      }),
      prisma.serviceCharge.aggregate({
        where: {
          ...scope,
          createdAt: { gte: lastMonthStart, lt: monthStart },
          status: { not: "CANCELLED" },
        },
        _sum: { netAmount: true },
      }),
      prisma.serviceCharge.aggregate({
        where: { ...scope, createdAt: { gte: todayStart }, status: { not: "CANCELLED" } },
        _sum: { netAmount: true },
      }),
      prisma.appointment.count({ where: { ...scope, scheduledDate: { gte: todayStart } } }),
      prisma.bed.findMany({
        where: { ward: { facilityId: context.facilityId ?? "" } },
        select: { status: true },
      }),
      prisma.payment.aggregate({
        where: { ...scope, receivedAt: { gte: monthStart } },
        _sum: { amount: true },
      }),
      prisma.invoice.aggregate({
        where: { ...scope, status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
        _sum: { balanceAmount: true },
      }),
    ])

  const occupied = beds.filter((bed) => bed.status === "OCCUPIED").length
  const monthly = num(thisMonthRevenue._sum?.netAmount)
  const previous = num(lastMonthRevenue._sum?.netAmount)

  return {
    monthRevenue: monthly,
    lastMonthRevenue: previous,
    revenueGrowth: growthPercent(monthly, previous),
    todayRevenue: num(todayRevenue._sum?.netAmount),
    todayOpd,
    collections: num(collections._sum.amount),
    outstanding: num(outstanding._sum?.balanceAmount),
    beds: beds.length,
    occupied,
    occupancy: occupancyRate(occupied, beds.length),
  }
}

// ─── Revenue ────────────────────────────────────────────────────────────────

export async function getRevenueSeries(context: SessionContext, months = 6) {
  const buckets = monthBuckets(new Date(), months)
  const [charges, payments] = await Promise.all([
    prisma.serviceCharge.findMany({
      where: {
        ...facilityScope(context),
        status: { not: "CANCELLED" },
        createdAt: { gte: buckets[0].start },
      },
      select: { createdAt: true, netAmount: true },
    }),
    prisma.payment.findMany({
      where: { ...facilityScope(context), receivedAt: { gte: buckets[0].start } },
      select: { receivedAt: true, amount: true },
    }),
  ])

  const billed = bucketSeries(
    charges.map((row) => ({ at: row.createdAt, amount: num(row.netAmount) })),
    buckets,
    (row) => row.amount
  )
  const collected = bucketSeries(
    payments.map((row) => ({ at: row.receivedAt, amount: num(row.amount) })),
    buckets,
    (row) => row.amount
  )

  return billed.map((row, index) => ({
    label: row.label,
    billed: row.value,
    collected: collected[index]?.value ?? 0,
  }))
}

export async function getRevenueByDepartment(context: SessionContext, months = 6) {
  const buckets = monthBuckets(new Date(), months)
  const charges = await prisma.serviceCharge.findMany({
    where: {
      ...facilityScope(context),
      status: { not: "CANCELLED" },
      createdAt: { gte: buckets[0].start },
    },
    select: {
      netAmount: true,
      sourceType: true,
      tariff: { select: { department: { select: { name: true } } } },
    },
  })

  const byDepartment = new Map<string, { name: string; value: number }>()
  for (const charge of charges) {
    const name = charge.tariff?.department?.name ?? "Unallocated"
    const row = byDepartment.get(name) ?? { name, value: 0 }
    row.value += num(charge.netAmount)
    byDepartment.set(name, row)
  }

  const bySource = new Map<string, { name: string; value: number }>()
  for (const charge of charges) {
    const name = charge.sourceType.toLowerCase().replace(/_/g, " ")
    const row = bySource.get(name) ?? { name, value: 0 }
    row.value += num(charge.netAmount)
    bySource.set(name, row)
  }

  return {
    byDepartment: topN([...byDepartment.values()], (row) => row.value, 8),
    bySource: withShare(
      topN([...bySource.values()], (row) => row.value, 6),
      (row) => row.value
    ),
    total: sum(charges.map((charge) => num(charge.netAmount))),
  }
}

// ─── Throughput ─────────────────────────────────────────────────────────────

export async function getOpdSeries(context: SessionContext, months = 6) {
  const buckets = monthBuckets(new Date(), months)
  const appointments = await prisma.appointment.findMany({
    where: { ...facilityScope(context), scheduledDate: { gte: buckets[0].start } },
    select: { scheduledDate: true, status: true },
  })

  const rows = appointments.map((row) => ({
    at: row.scheduledDate,
    seen: ["COMPLETED", "IN_CONSULTATION"].includes(row.status) ? 1 : 0,
    missed: ["CANCELLED", "NO_SHOW"].includes(row.status) ? 1 : 0,
    total: 1,
  }))

  const total = bucketSeries(rows, buckets, (row) => row.total)
  const seen = bucketSeries(rows, buckets, (row) => row.seen)
  const missed = bucketSeries(rows, buckets, (row) => row.missed)

  return total.map((row, index) => ({
    label: row.label,
    booked: row.value,
    seen: seen[index]?.value ?? 0,
    missed: missed[index]?.value ?? 0,
  }))
}

export async function getWardOccupancy(context: SessionContext) {
  const wards = await prisma.ward.findMany({
    where: { facilityId: context.facilityId ?? "" },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      type: true,
      beds: { select: { status: true } },
    },
  })

  return wards.map((ward) => {
    const total = ward.beds.length
    const occupied = ward.beds.filter((bed) => bed.status === "OCCUPIED").length
    const cleaning = ward.beds.filter((bed) => bed.status === "CLEANING").length
    const blocked = ward.beds.filter((bed) => bed.status === "BLOCKED").length
    return {
      id: ward.id,
      name: ward.name,
      wardType: ward.type,
      total,
      occupied,
      cleaning,
      blocked,
      available: total - occupied - cleaning - blocked,
      occupancy: occupancyRate(occupied, total),
    }
  })
}

export async function getTurnaround(context: SessionContext) {
  const [labItems, studies] = await Promise.all([
    prisma.labOrderItem.findMany({
      where: { order: { facilityId: context.facilityId ?? "" }, verifiedAt: { not: null } },
      orderBy: { verifiedAt: "desc" },
      take: 300,
      select: {
        verifiedAt: true,
        sample: { select: { collectedAt: true } },
        order: { select: { orderedAt: true } },
      },
    }),
    prisma.radiologyStudy.findMany({
      where: {
        order: { facilityId: context.facilityId ?? "" },
        reportedAt: { not: null },
      },
      orderBy: { reportedAt: "desc" },
      take: 300,
      select: { reportedAt: true, scheduledFor: true, performedAt: true },
    }),
  ])

  const labMinutes = labItems.map((item) =>
    minutesBetween(item.sample?.collectedAt ?? item.order.orderedAt, item.verifiedAt)
  )
  const radiologyMinutes = studies.map((study) =>
    minutesBetween(study.performedAt ?? study.scheduledFor, study.reportedAt)
  )

  return {
    lab: {
      samples: labMinutes.length,
      averageMinutes: average(labMinutes),
      p90Minutes: percentile90(labMinutes),
      withinFourHours: percentage(
        labMinutes.filter((value) => value !== null && value <= 240).length,
        labMinutes.filter((value) => value !== null).length
      ),
    },
    radiology: {
      studies: radiologyMinutes.length,
      averageMinutes: average(radiologyMinutes),
      p90Minutes: percentile90(radiologyMinutes),
    },
  }
}

// ─── Money owed, stock and payroll ──────────────────────────────────────────

export async function getPayerMix(context: SessionContext) {
  const invoices = await prisma.invoice.findMany({
    where: { ...facilityScope(context), status: { not: "CANCELLED" } },
    select: { totalAmount: true, paidAmount: true, insuranceAmount: true, balanceAmount: true },
  })

  const billed = sum(invoices.map((row) => num(row.totalAmount)))
  const patientPaid = sum(invoices.map((row) => num(row.paidAmount)))
  const insured = sum(invoices.map((row) => num(row.insuranceAmount)))
  const outstanding = sum(invoices.map((row) => num(row.balanceAmount)))

  return [
    { name: "Patient paid", value: patientPaid, share: percentage(patientPaid, billed || 1) },
    { name: "Insurance", value: insured, share: percentage(insured, billed || 1) },
    { name: "Outstanding", value: outstanding, share: percentage(outstanding, billed || 1) },
  ]
}

export async function getStockValue(context: SessionContext) {
  const rows = await prisma.storeStock.findMany({
    where: { item: { organizationId: context.organizationId ?? "" } },
    select: {
      quantity: true,
      item: { select: { unitCost: true, category: true, reorderLevel: true, name: true } },
    },
  })

  const byCategory = new Map<string, { name: string; value: number }>()
  let totalValue = 0
  let belowReorder = 0
  for (const row of rows) {
    const value = row.quantity * num(row.item.unitCost)
    totalValue += value
    const name = row.item.category.toLowerCase().replace(/_/g, " ")
    const entry = byCategory.get(name) ?? { name, value: 0 }
    entry.value += value
    byCategory.set(name, entry)
    if (row.quantity <= row.item.reorderLevel) belowReorder += 1
  }

  return {
    totalValue,
    belowReorder,
    byCategory: topN([...byCategory.values()], (row) => row.value, 8),
  }
}

export async function getPayrollSeries(context: SessionContext, months = 6) {
  const runs = await prisma.payrollRun.findMany({
    where: {
      ...facilityScope(context),
      status: { in: ["APPROVED", "PAID"] },
    },
    orderBy: { periodStart: "asc" },
    take: months,
    select: {
      periodStart: true,
      totalGross: true,
      totalNet: true,
      totalEmployerPf: true,
      employeeCount: true,
    },
  })

  return runs.map((run) => ({
    label: run.periodStart.toLocaleDateString("en-IN", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    }),
    gross: num(run.totalGross),
    net: num(run.totalNet),
    employerPf: num(run.totalEmployerPf),
    headcount: {
      employeeCount: run.employeeCount,
    },
  }))
}

export async function getClinicalMix(context: SessionContext) {
  const [admissions, erVisits, surgeries, transfusions] = await Promise.all([
    prisma.admission.count({ where: { ...facilityScope(context) } }),
    prisma.emergencyVisit.count({ where: { ...facilityScope(context) } }),
    prisma.surgicalCase.count({ where: { facilityId: context.facilityId ?? "" } }),
    prisma.transfusionRequest.count({ where: { ...facilityScope(context) } }),
  ])

  return { admissions, erVisits, surgeries, transfusions }
}
