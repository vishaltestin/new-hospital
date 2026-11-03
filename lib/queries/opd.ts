import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { dateOnlyUtc, todayISO } from "@/lib/time/zone"
import { listBookableDoctors } from "@/lib/scheduling/availability"

export interface QueueToken {
  id: string
  tokenNo: number
  status: string
  priority: number
  notes: string | null
  issuedAt: Date
  calledAt: Date | null
  startedAt: Date | null
  completedAt: Date | null
  patient: {
    id: string
    mrn: string
    firstName: string
    lastName: string
    phone: string | null
  }
  doctorProfile: {
    id: string
    user: { name: string }
    department: { name: string } | null
  }
  appointment: { id: string; appointmentNo: string; type: string } | null
}

export interface OpdBoard {
  dateISO: string
  doctors: Awaited<ReturnType<typeof listBookableDoctors>>
  tokens: QueueToken[]
  counts: {
    waiting: number
    called: number
    inConsultation: number
    completed: number
    skipped: number
  }
  selectedDoctorId: string | null
}

/** Everything the OPD board needs for one day, optionally filtered by doctor. */
export async function getOpdBoard(
  context: SessionContext,
  input: { dateISO?: string; doctorProfileId?: string }
): Promise<OpdBoard> {
  const timezone = context.organization?.timezone ?? "Asia/Kolkata"
  const dateISO = input.dateISO ?? todayISO(timezone)
  const tokenDate = dateOnlyUtc(dateISO)

  const [doctors, tokens] = await Promise.all([
    listBookableDoctors(context),
    prisma.opdToken.findMany({
      where: {
        facilityId: context.facilityId ?? undefined,
        tokenDate,
        ...(input.doctorProfileId
          ? { doctorProfileId: input.doctorProfileId }
          : {}),
      },
      orderBy: [{ priority: "desc" }, { tokenNo: "asc" }],
      select: {
        id: true,
        tokenNo: true,
        status: true,
        priority: true,
        notes: true,
        issuedAt: true,
        calledAt: true,
        startedAt: true,
        completedAt: true,
        patient: {
          select: {
            id: true,
            mrn: true,
            firstName: true,
            lastName: true,
            phone: true,
          },
        },
        doctorProfile: {
          select: {
            id: true,
            user: { select: { name: true } },
            department: { select: { name: true } },
          },
        },
        appointment: { select: { id: true, appointmentNo: true, type: true } },
      },
    }),
  ])

  const counts = {
    waiting: 0,
    called: 0,
    inConsultation: 0,
    completed: 0,
    skipped: 0,
  }

  for (const token of tokens) {
    if (token.status === "WAITING") counts.waiting += 1
    else if (token.status === "CALLED") counts.called += 1
    else if (token.status === "IN_CONSULTATION") counts.inConsultation += 1
    else if (token.status === "COMPLETED") counts.completed += 1
    else if (token.status === "SKIPPED") counts.skipped += 1
  }

  return {
    dateISO,
    doctors,
    tokens: tokens as QueueToken[],
    counts,
    selectedDoctorId: input.doctorProfileId ?? null,
  }
}

/** Queue depth per doctor — shown as badges on the OPD doctor picker. */
export async function getQueueDepthByDoctor(context: SessionContext) {
  const timezone = context.organization?.timezone ?? "Asia/Kolkata"
  const tokenDate = dateOnlyUtc(todayISO(timezone))

  const grouped = await prisma.opdToken.groupBy({
    by: ["doctorProfileId", "status"],
    where: {
      facilityId: context.facilityId ?? undefined,
      tokenDate,
    },
    _count: { _all: true },
  })

  const depth = new Map<string, { waiting: number; active: number }>()
  for (const row of grouped) {
    const entry = depth.get(row.doctorProfileId) ?? { waiting: 0, active: 0 }
    if (row.status === "WAITING") entry.waiting += row._count._all
    if (row.status === "CALLED" || row.status === "IN_CONSULTATION") {
      entry.active += row._count._all
    }
    depth.set(row.doctorProfileId, entry)
  }

  return depth
}
