import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { summariseBeds } from "@/lib/ipd/beds"

export interface BedBoardBed {
  id: string
  code: string
  roomNo: string | null
  status: string
  dailyRate: string
  occupant: {
    admissionId: string
    admissionNo: string
    patientId: string
    patientName: string
    mrn: string
    admittedAt: Date
    reason: string | null
  } | null
}

export interface BedBoardWard {
  id: string
  name: string
  code: string
  type: string
  floor: string | null
  department: { name: string } | null
  beds: BedBoardBed[]
  summary: ReturnType<typeof summariseBeds>
}

/** The live bed board: every ward, every bed, and who is in it. */
export async function getBedBoard(
  context: SessionContext,
  filter: { wardId?: string; wardType?: string } = {}
): Promise<{
  wards: BedBoardWard[]
  totals: ReturnType<typeof summariseBeds>
}> {
  const wards = await prisma.ward.findMany({
    where: {
      isActive: true,
      ...(context.facilityId ? { facilityId: context.facilityId } : {}),
      ...(filter.wardId ? { id: filter.wardId } : {}),
      ...(filter.wardType ? { type: filter.wardType as "GENERAL" } : {}),
    },
    orderBy: [{ type: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      code: true,
      type: true,
      floor: true,
      department: { select: { name: true } },
      beds: {
        where: { isActive: true },
        orderBy: [{ code: "asc" }],
        select: {
          id: true,
          code: true,
          roomNo: true,
          status: true,
          dailyRate: true,
        },
      },
    },
  })

  // One query for the occupants rather than N per bed.
  const admissions = await prisma.admission.findMany({
    where: {
      status: "ADMITTED",
      bedId: { not: null },
      ...(context.facilityId ? { facilityId: context.facilityId } : {}),
    },
    select: {
      id: true,
      admissionNo: true,
      bedId: true,
      admittedAt: true,
      reason: true,
      patient: {
        select: { id: true, mrn: true, firstName: true, lastName: true },
      },
    },
  })

  const byBed = new Map(
    admissions.map((admission) => [admission.bedId!, admission])
  )

  const board: BedBoardWard[] = wards.map((ward) => {
    const beds: BedBoardBed[] = ward.beds.map((bed) => {
      const occupant = byBed.get(bed.id)
      return {
        id: bed.id,
        code: bed.code,
        roomNo: bed.roomNo,
        status: bed.status,
        dailyRate: bed.dailyRate.toString(),
        occupant: occupant
          ? {
              admissionId: occupant.id,
              admissionNo: occupant.admissionNo,
              patientId: occupant.patient.id,
              patientName: `${occupant.patient.firstName} ${occupant.patient.lastName}`,
              mrn: occupant.patient.mrn,
              admittedAt: occupant.admittedAt,
              reason: occupant.reason,
            }
          : null,
      }
    })

    return {
      ...ward,
      beds,
      summary: summariseBeds(beds),
    }
  })

  const allBeds = board.flatMap((ward) => ward.beds)
  return { wards: board, totals: summariseBeds(allBeds) }
}

/** Beds that can take a patient right now, grouped for the admission form. */
export async function listAllocatableBeds(context: SessionContext) {
  const wards = await prisma.ward.findMany({
    where: {
      isActive: true,
      ...(context.facilityId ? { facilityId: context.facilityId } : {}),
    },
    orderBy: [{ type: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      type: true,
      beds: {
        where: {
          isActive: true,
          status: { in: ["AVAILABLE", "RESERVED", "CLEANING"] },
        },
        orderBy: { code: "asc" },
        select: {
          id: true,
          code: true,
          roomNo: true,
          status: true,
          dailyRate: true,
        },
      },
    },
  })

  return wards
    .filter((ward) => ward.beds.length > 0)
    .map((ward) => ({
      ...ward,
      beds: ward.beds.map((bed) => ({
        ...bed,
        dailyRate: bed.dailyRate.toString(),
      })),
    }))
}

export async function listAdmissions(
  context: SessionContext,
  filter: {
    status?: "ADMITTED" | "DISCHARGED"
    wardId?: string
    q?: string
  } = {}
) {
  const where = {
    organizationId: context.organizationId ?? "",
    ...(context.facilityId ? { facilityId: context.facilityId } : {}),
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.wardId ? { wardId: filter.wardId } : {}),
    ...(filter.q
      ? {
          OR: [
            { admissionNo: { contains: filter.q } },
            { patient: { mrn: { contains: filter.q } } },
            { patient: { firstName: { contains: filter.q } } },
            { patient: { lastName: { contains: filter.q } } },
          ],
        }
      : {}),
  }

  const [rows, total] = await Promise.all([
    prisma.admission.findMany({
      where,
      orderBy: [{ status: "asc" }, { admittedAt: "desc" }],
      take: 50,
      select: {
        id: true,
        admissionNo: true,
        status: true,
        type: true,
        admittedAt: true,
        dischargedAt: true,
        reason: true,
        patient: {
          select: { id: true, mrn: true, firstName: true, lastName: true },
        },
        ward: { select: { name: true, type: true } },
        bed: { select: { code: true } },
        admittingDoctor: { select: { name: true } },
      },
    }),
    prisma.admission.count({ where }),
  ])

  return { rows, total }
}

/** Everything the admission detail page needs. */
export async function getAdmission(
  context: SessionContext,
  admissionId: string
) {
  const admission = await prisma.admission.findFirst({
    where: {
      id: admissionId,
      organizationId: context.organizationId ?? "",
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
      facility: { select: { name: true } },
      department: { select: { name: true } },
      ward: { select: { id: true, name: true, type: true } },
      bed: { select: { id: true, code: true, roomNo: true, dailyRate: true } },
      admittingDoctor: { select: { id: true, name: true } },
      dischargedBy: { select: { name: true } },
      createdBy: { select: { name: true } },
      assignments: {
        orderBy: { startedAt: "desc" },
        include: {
          bed: {
            select: {
              code: true,
              roomNo: true,
              ward: { select: { name: true, type: true } },
            },
          },
          assignedBy: { select: { name: true } },
        },
      },
      encounters: {
        orderBy: { startedAt: "desc" },
        select: {
          id: true,
          encounterNo: true,
          type: true,
          status: true,
          startedAt: true,
          closedAt: true,
          _count: { select: { notes: true, orders: true, vitals: true } },
        },
      },
      diagnoses: {
        orderBy: [{ type: "asc" }, { diagnosedAt: "desc" }],
        select: {
          id: true,
          code: true,
          description: true,
          type: true,
          certainty: true,
          diagnosedAt: true,
          resolvedAt: true,
        },
      },
      vitals: {
        orderBy: { recordedAt: "desc" },
        take: 12,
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
        },
      },
      orders: {
        orderBy: { orderedAt: "desc" },
        take: 12,
        select: {
          id: true,
          orderNo: true,
          type: true,
          priority: true,
          status: true,
          summary: true,
          orderedAt: true,
        },
      },
      clinicalNotes: {
        orderBy: { createdAt: "desc" },
        take: 12,
        select: {
          id: true,
          type: true,
          status: true,
          title: true,
          body: true,
          createdAt: true,
          signedAt: true,
          author: { select: { name: true } },
        },
      },
    },
  })

  if (!admission) return null

  const bedHistoryDays = admission.assignments.reduce((total, assignment) => {
    const end = assignment.endedAt ?? new Date()
    return (
      total +
      Math.max(
        0,
        Math.round(
          (end.getTime() - assignment.startedAt.getTime()) / 86_400_000
        )
      )
    )
  }, 0)

  return { admission, bedHistoryDays }
}

/** Census tiles: occupancy, admissions today, discharges today. */
export async function getIpdStats(context: SessionContext) {
  const facilityScope = context.facilityId
    ? { facilityId: context.facilityId }
    : {}

  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  const [beds, admittedToday, dischargedToday, currentInpatients] =
    await Promise.all([
      prisma.bed.findMany({
        where: { isActive: true, ward: { ...facilityScope, isActive: true } },
        select: { status: true },
      }),
      prisma.admission.count({
        where: { ...facilityScope, admittedAt: { gte: startOfDay } },
      }),
      prisma.admission.count({
        where: { ...facilityScope, dischargedAt: { gte: startOfDay } },
      }),
      prisma.admission.count({
        where: { ...facilityScope, status: "ADMITTED" },
      }),
    ])

  return {
    ...summariseBeds(beds),
    admittedToday,
    dischargedToday,
    currentInpatients,
  }
}
