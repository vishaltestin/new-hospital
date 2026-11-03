import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { fluidBalance, summariseMar } from "@/lib/criticalcare/rules"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

/**
 * The nurse's worklist: every dose that is due in the next hour (plus anything
 * already overdue) across the live inpatients, with the patient and bed attached.
 */
export async function getMarWorklist(
  context: SessionContext,
  filter: { wardId?: string; withinMinutes?: number; admissionId?: string } = {}
) {
  const now = new Date()
  const horizon = new Date(now.getTime() + (filter.withinMinutes ?? 120) * 60_000)
  const since = new Date(now.getTime() - 24 * 3_600_000)

  const rows = await prisma.medicationAdministration.findMany({
    where: {
      ...orgScope(context),
      status: "DUE",
      scheduledAt: { gte: since, lte: horizon },
      ...(filter.admissionId ? { admissionId: filter.admissionId } : {}),
      ...(filter.wardId ? { admission: { wardId: filter.wardId } } : {}),
    },
    orderBy: [{ scheduledAt: "asc" }],
    take: 200,
    select: {
      id: true,
      drugName: true,
      dose: true,
      route: true,
      scheduledAt: true,
      status: true,
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      admission: { select: { id: true, admissionNo: true, ward: { select: { name: true } } } },
      prescriptionItem: { select: { isControlled: true, instructions: true } },
    },
  })

  const [given, held] = await Promise.all([
    prisma.medicationAdministration.count({
      where: {
        ...orgScope(context),
        status: "GIVEN",
        administeredAt: { gte: new Date(now.getTime() - 24 * 3_600_000) },
      },
    }),
    prisma.medicationAdministration.count({
      where: {
        ...orgScope(context),
        status: { in: ["HELD", "REFUSED", "MISSED"] },
        scheduledAt: { gte: new Date(now.getTime() - 24 * 3_600_000) },
      },
    }),
  ])

  return {
    rows: rows.map((row) => ({
      ...row,
      overdue: row.scheduledAt.getTime() < now.getTime(),
      minutesAway: Math.round((row.scheduledAt.getTime() - now.getTime()) / 60_000),
    })),
    counts: {
      due: rows.length,
      overdue: rows.filter((row) => row.scheduledAt.getTime() < now.getTime()).length,
      controlled: rows.filter((row) => row.prescriptionItem.isControlled).length,
      given24h: given,
      notGiven24h: held,
    },
  }
}

/** Every dose on one admission, newest first, with its summary. */
export async function getAdmissionMar(context: SessionContext, admissionId: string) {
  const rows = await prisma.medicationAdministration.findMany({
    where: { admissionId, ...orgScope(context) },
    orderBy: [{ scheduledAt: "desc" }],
    take: 200,
    select: {
      id: true,
      drugName: true,
      dose: true,
      route: true,
      scheduledAt: true,
      administeredAt: true,
      status: true,
      reason: true,
      witnessId: true,
      administeredBy: { select: { name: true } },
      witness: { select: { name: true } },
      prescriptionItem: { select: { isControlled: true, frequency: true, instructions: true } },
    },
  })

  const now = new Date()
  return { rows, summary: summariseMar(rows, now) }
}

export async function getPatientMar(context: SessionContext, patientId: string) {
  const rows = await prisma.medicationAdministration.findMany({
    where: { patientId, ...orgScope(context) },
    orderBy: [{ scheduledAt: "desc" }],
    take: 60,
    select: {
      id: true,
      drugName: true,
      dose: true,
      route: true,
      scheduledAt: true,
      status: true,
      administeredAt: true,
    },
  })
  return { rows, summary: summariseMar(rows, new Date()) }
}

/** A day's fluid chart for one admission, with the balance recomputed from entries. */
export async function getIntakeOutput(
  context: SessionContext,
  filter: { admissionId?: string; patientId?: string; dateISO?: string }
) {
  const day = filter.dateISO ? new Date(`${filter.dateISO}T00:00:00`) : new Date()
  day.setHours(0, 0, 0, 0)
  const nextDay = new Date(day.getTime() + 86_400_000)

  const rows = await prisma.intakeOutputEntry.findMany({
    where: {
      ...orgScope(context),
      ...(filter.admissionId
        ? { admissionId: filter.admissionId }
        : { patientId: filter.patientId ?? "" }),
      recordedAt: { gte: day, lt: nextDay },
    },
    orderBy: { recordedAt: "desc" },
    select: {
      id: true,
      type: true,
      category: true,
      volumeMl: true,
      shift: true,
      recordedAt: true,
      notes: true,
      recordedBy: { select: { name: true } },
    },
  })

  return {
    date: day,
    rows,
    balance: fluidBalance(
      rows.map((row) => ({ type: row.type, category: row.category, volumeMl: row.volumeMl }))
    ),
  }
}

export async function listHandovers(
  context: SessionContext,
  filter: { wardId?: string; scope?: "open" | "recent" } = {}
) {
  return prisma.shiftHandover.findMany({
    where: {
      ...orgScope(context),
      ...(filter.wardId ? { wardId: filter.wardId } : {}),
      ...(filter.scope === "open" ? { status: "DRAFT" } : {}),
    },
    orderBy: { handoverAt: "desc" },
    take: 40,
    select: {
      id: true,
      shift: true,
      handoverAt: true,
      summary: true,
      sickPatients: true,
      pendingTasks: true,
      bedStatusNote: true,
      status: true,
      acknowledgedAt: true,
      ward: { select: { id: true, name: true } },
      fromUser: { select: { id: true, name: true } },
      toUser: { select: { id: true, name: true } },
      acknowledgedBy: { select: { name: true } },
    },
  })
}

/** Live inpatients with their bed, for the I/O and MAR pickers. */
export async function listLiveAdmissions(context: SessionContext) {
  return prisma.admission.findMany({
    where: { ...orgScope(context), status: "ADMITTED" },
    orderBy: { admittedAt: "desc" },
    select: {
      id: true,
      admissionNo: true,
      admittedAt: true,
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      ward: { select: { id: true, name: true } },
      bed: { select: { code: true } },
    },
  })
}

export async function listNursingWards(context: SessionContext) {
  return prisma.ward.findMany({
    where: { facilityId: context.facilityId ?? undefined, isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, type: true, _count: { select: { beds: true, admissions: true, shiftHandovers: true } } },
  })
}

export async function listNurses(context: SessionContext) {
  return prisma.user.findMany({
    where: {
      organizationId: context.organizationId ?? undefined,
      status: "ACTIVE",
      roles: { some: { role: { slug: { in: ["nurse", "doctor", "hospital-admin", "super-admin"] } } } },
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, designation: true },
  })
}
