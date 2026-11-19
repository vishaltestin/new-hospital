import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"

/** The full clinical workspace for one encounter. */
export async function getEncounter(
  context: SessionContext,
  encounterId: string
) {
  const encounter = await prisma.encounter.findFirst({
    where: {
      id: encounterId,
      organizationId: context.organizationId ?? "",
      ...(context.facilityId ? { facilityId: context.facilityId } : {}),
    },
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
          phone: true,
        },
      },
      doctorProfile: {
        select: {
          id: true,
          speciality: true,
          user: { select: { id: true, name: true } },
        },
      },
      department: { select: { id: true, name: true } },
      appointment: {
        select: {
          id: true,
          appointmentNo: true,
          scheduledStart: true,
          status: true,
        },
      },
      admission: {
        select: {
          id: true,
          admissionNo: true,
          status: true,
          admittedAt: true,
          ward: { select: { name: true } },
          bed: { select: { code: true } },
        },
      },
      notes: {
        orderBy: { createdAt: "desc" },
        include: {
          author: { select: { id: true, name: true } },
          signedBy: { select: { id: true, name: true } },
        },
      },
      diagnoses: {
        orderBy: [{ type: "asc" }, { diagnosedAt: "desc" }],
        include: { diagnosedBy: { select: { name: true } } },
      },
      vitals: {
        orderBy: { recordedAt: "desc" },
        take: 24,
        include: { recordedBy: { select: { name: true } } },
      },
      orders: {
        orderBy: { orderedAt: "desc" },
        include: { orderedBy: { select: { name: true } } },
      },
    },
  })

  if (!encounter) return null

  const [previous, allergies] = await Promise.all([
    prisma.encounter.findMany({
      where: {
        patientId: encounter.patientId,
        id: { not: encounter.id },
        organizationId: context.organizationId ?? "",
      },
      orderBy: { startedAt: "desc" },
      take: 5,
      select: {
        id: true,
        encounterNo: true,
        type: true,
        status: true,
        startedAt: true,
        department: { select: { name: true } },
        doctorProfile: { select: { user: { select: { name: true } } } },
      },
    }),
    prisma.patient.findUnique({
      where: { id: encounter.patientId },
      select: { notes: true, tags: true },
    }),
  ])

  return { encounter, previous, patientFlags: allergies }
}

/** Finds the encounter opened from an appointment, if the doctor has started. */
export async function getEncounterForAppointment(
  context: SessionContext,
  appointmentId: string
) {
  return prisma.encounter.findUnique({
    where: { appointmentId },
    select: {
      id: true,
      encounterNo: true,
      status: true,
      organizationId: true,
      patientId: true,
    },
  })
}

/** Clinical history for the patient 360 page. */
export async function getPatientClinicalSummary(
  context: SessionContext,
  patientId: string
) {
  const [
    activeAdmission,
    recentEncounters,
    activeDiagnoses,
    latestVitals,
    vitalsHistory,
    pendingOrders,
  ] = await Promise.all([
    prisma.admission.findFirst({
      where: { patientId, status: "ADMITTED" },
      orderBy: { admittedAt: "desc" },
      select: {
        id: true,
        admissionNo: true,
        admittedAt: true,
        reason: true,
        ward: { select: { name: true, type: true } },
        bed: { select: { code: true } },
        admittingDoctor: { select: { name: true } },
      },
    }),
    prisma.encounter.findMany({
      where: { patientId, organizationId: context.organizationId ?? "" },
      orderBy: { startedAt: "desc" },
      take: 5,
      select: {
        id: true,
        encounterNo: true,
        type: true,
        status: true,
        startedAt: true,
        chiefComplaint: true,
        department: { select: { name: true } },
        doctorProfile: { select: { user: { select: { name: true } } } },
        _count: { select: { notes: true, orders: true } },
      },
    }),
    prisma.diagnosis.findMany({
      where: { patientId, resolvedAt: null },
      orderBy: { diagnosedAt: "desc" },
      take: 6,
      select: {
        id: true,
        code: true,
        description: true,
        type: true,
        certainty: true,
        diagnosedAt: true,
      },
    }),
    prisma.vitalSigns.findFirst({
      where: { patientId },
      orderBy: { recordedAt: "desc" },
      select: {
        id: true,
        recordedAt: true,
        temperatureC: true,
        pulse: true,
        respRate: true,
        systolic: true,
        diastolic: true,
        spo2: true,
        weightKg: true,
        heightCm: true,
        painScore: true,
      },
    }),
    // The weigh-in history: what the growth and BMI chart is drawn from.
    prisma.vitalSigns.findMany({
      where: { patientId },
      orderBy: { recordedAt: "desc" },
      take: 40,
      select: {
        id: true,
        recordedAt: true,
        weightKg: true,
        heightCm: true,
        systolic: true,
        diastolic: true,
        pulse: true,
        respRate: true,
        temperatureC: true,
        spo2: true,
        painScore: true,
        randomGlucose: true,
      },
    }),
    prisma.clinicalOrder.count({
      where: { patientId, status: { in: ["ORDERED", "IN_PROGRESS"] } },
    }),
  ])

  return {
    activeAdmission,
    recentEncounters,
    activeDiagnoses,
    latestVitals,
    vitalsHistory,
    pendingOrders,
  }
}

/** Encounter list — the /emr index and the dashboard's clinical feed. */
export async function listEncounters(
  context: SessionContext,
  filter: {
    scope?: "today" | "open" | "all"
    q?: string
    doctorProfileId?: string
  } = {}
) {
  const scope = filter.scope ?? "open"
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  const where = {
    organizationId: context.organizationId ?? "",
    ...(context.facilityId ? { facilityId: context.facilityId } : {}),
    ...(scope === "today" ? { startedAt: { gte: startOfDay } } : {}),
    ...(scope === "open"
      ? {
          status: {
            in: ["PLANNED", "IN_PROGRESS"] as ("PLANNED" | "IN_PROGRESS")[],
          },
        }
      : {}),
    ...(filter.doctorProfileId
      ? { doctorProfileId: filter.doctorProfileId }
      : {}),
    ...(filter.q
      ? {
          OR: [
            { encounterNo: { contains: filter.q } },
            { patient: { mrn: { contains: filter.q } } },
            { patient: { firstName: { contains: filter.q } } },
            { patient: { lastName: { contains: filter.q } } },
          ],
        }
      : {}),
  }

  const [rows, totals] = await Promise.all([
    prisma.encounter.findMany({
      where,
      orderBy: { startedAt: "desc" },
      take: 40,
      select: {
        id: true,
        encounterNo: true,
        type: true,
        status: true,
        chiefComplaint: true,
        startedAt: true,
        closedAt: true,
        patient: {
          select: { id: true, mrn: true, firstName: true, lastName: true },
        },
        doctorProfile: { select: { user: { select: { name: true } } } },
        department: { select: { name: true } },
        _count: { select: { notes: true, orders: true } },
      },
    }),
    prisma.encounter.count({ where }),
  ])

  return { rows, total: totals }
}
