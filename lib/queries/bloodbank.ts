import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { expiryBucket, summariseBloodInventory } from "@/lib/pharmacy/stock"

function orgScope(context: SessionContext) {
  return { organizationId: context.organizationId ?? "" }
}

export async function listTransfusionRequests(
  context: SessionContext,
  filter: { status?: "open" | "issued" | "all"; q?: string } = {}
) {
  const status = filter.status ?? "open"

  return prisma.transfusionRequest.findMany({
    where: {
      ...orgScope(context),
      ...(status === "open"
        ? { status: { in: ["REQUESTED", "CROSSMATCHED", "RESERVED"] as const } }
        : status === "issued"
          ? { status: { in: ["ISSUED", "TRANSFUSED"] as const } }
          : {}),
      ...(filter.q
        ? {
            OR: [
              { requestNo: { contains: filter.q } },
              { patient: { mrn: { contains: filter.q } } },
              { patient: { firstName: { contains: filter.q } } },
              { patient: { lastName: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: [{ urgency: "desc" }, { requestedAt: "asc" }],
    take: 100,
    select: {
      id: true,
      requestNo: true,
      bloodGroup: true,
      component: true,
      unitsRequested: true,
      urgency: true,
      status: true,
      indication: true,
      haemoglobin: true,
      requestedAt: true,
      patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
      admission: { select: { id: true, admissionNo: true, ward: { select: { name: true } } } },
      requestedBy: { select: { name: true } },
      crossmatches: {
        select: { id: true, status: true, unit: { select: { unitNo: true } } },
      },
    },
  })
}

export async function getTransfusionRequest(context: SessionContext, id: string) {
  const request = await prisma.transfusionRequest.findFirst({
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
      encounter: { select: { id: true, encounterNo: true } },
      admission: {
        select: {
          id: true,
          admissionNo: true,
          admittedAt: true,
          ward: { select: { name: true } },
          bed: { select: { code: true } },
        },
      },
      requestedBy: { select: { name: true } },
      crossmatches: {
        orderBy: { createdAt: "asc" },
        include: {
          unit: {
            select: {
              id: true,
              unitNo: true,
              bloodGroup: true,
              component: true,
              volumeMl: true,
              expiresAt: true,
              status: true,
              storageLocation: true,
              hiv: true,
              hbv: true,
              hcv: true,
              vdrl: true,
              malaria: true,
              donor: { select: { donorNo: true, name: true } },
            },
          },
          crossmatchedBy: { select: { name: true } },
          releasedBy: { select: { name: true } },
        },
      },
    },
  })

  if (!request) return null

  const now = new Date()
  return {
    ...request,
    crossmatches: request.crossmatches.map((crossmatch) => ({
      ...crossmatch,
      unit: {
        ...crossmatch.unit,
        bucket: expiryBucket(crossmatch.unit.expiresAt, now),
      },
    })),
  }
}

/** Units that could be crossmatched for a request: same component, usable, in stock. */
export async function listIssuableUnits(
  context: SessionContext,
  filter: { component?: string; bloodGroup?: string } = {}
) {
  const units = await prisma.bloodUnit.findMany({
    where: {
      ...orgScope(context),
      status: "AVAILABLE",
      expiresAt: { gt: new Date() },
      hiv: "NEGATIVE",
      hbv: "NEGATIVE",
      hcv: "NEGATIVE",
      vdrl: "NEGATIVE",
      malaria: "NEGATIVE",
      ...(filter.component ? { component: filter.component as never } : {}),
      ...(filter.bloodGroup ? { bloodGroup: filter.bloodGroup as never } : {}),
    },
    orderBy: [{ expiresAt: "asc" }],
    take: 50,
    select: {
      id: true,
      unitNo: true,
      bloodGroup: true,
      component: true,
      volumeMl: true,
      expiresAt: true,
      storageLocation: true,
      donor: { select: { donorNo: true } },
    },
  })

  const now = new Date()
  return units.map((unit) => ({ ...unit, bucket: expiryBucket(unit.expiresAt, now, 7) }))
}

export async function listBloodUnits(
  context: SessionContext,
  filter: { status?: "available" | "reserved" | "discarded" | "all" | string; q?: string } = {}
) {
  const now = new Date()
  const units = await prisma.bloodUnit.findMany({
    where: {
      ...orgScope(context),
      ...(filter.status === "available"
        ? { status: "AVAILABLE" as const, expiresAt: { gt: now } }
        : filter.status === "reserved"
          ? { status: { in: ["RESERVED", "ISSUED", "TRANSFUSED"] as const } }
          : filter.status === "discarded"
            ? { status: { in: ["DISCARDED", "EXPIRED"] as const } }
            : filter.status === "expired"
              ? { expiresAt: { lte: now } }
              : filter.status && filter.status !== "all"
                ? { status: filter.status as never }
                : {}),
      ...(filter.q
        ? {
            OR: [
              { unitNo: { contains: filter.q } },
              { donor: { name: { contains: filter.q } } },
              { donor: { donorNo: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    orderBy: [{ status: "asc" }, { expiresAt: "asc" }],
    take: 200,
    select: {
      id: true,
      unitNo: true,
      bloodGroup: true,
      component: true,
      volumeMl: true,
      collectedAt: true,
      expiresAt: true,
      status: true,
      storageLocation: true,
      hiv: true,
      hbv: true,
      hcv: true,
      vdrl: true,
      malaria: true,
      screenedAt: true,
      donor: { select: { donorNo: true, name: true, donorType: true } },
      crossmatches: {
        select: {
          id: true,
          status: true,
          request: { select: { id: true, requestNo: true, patientId: true } },
        },
      },
    },
  })

  return units.map((unit) => ({
    ...unit,
    bucket: expiryBucket(unit.expiresAt, now, 7),
    screened:
      unit.hiv !== "PENDING" &&
      unit.hbv !== "PENDING" &&
      unit.hcv !== "PENDING" &&
      unit.vdrl !== "PENDING" &&
      unit.malaria !== "PENDING",
    reactive:
      unit.hiv === "POSITIVE" ||
      unit.hbv === "POSITIVE" ||
      unit.hcv === "POSITIVE" ||
      unit.vdrl === "POSITIVE" ||
      unit.malaria === "POSITIVE",
  }))
}

export async function listDonors(context: SessionContext, filter: { q?: string } = {}) {
  return prisma.bloodDonor.findMany({
    where: {
      ...orgScope(context),
      ...(filter.q
        ? {
            OR: [
              { name: { contains: filter.q } },
              { donorNo: { contains: filter.q } },
              { phone: { contains: filter.q } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      donorNo: true,
      name: true,
      phone: true,
      bloodGroup: true,
      donorType: true,
      status: true,
      lastDonationAt: true,
      createdAt: true,
      _count: { select: { units: true } },
    },
  })
}

/** Stock by group × component, which is what the ward actually asks for. */
export async function getBloodInventory(context: SessionContext) {
  const units = await prisma.bloodUnit.findMany({
    where: orgScope(context),
    select: {
      id: true,
      bloodGroup: true,
      component: true,
      status: true,
      expiresAt: true,
    },
  })

  const now = new Date()
  const groups = ["O_POSITIVE", "O_NEGATIVE", "A_POSITIVE", "A_NEGATIVE", "B_POSITIVE", "B_NEGATIVE", "AB_POSITIVE", "AB_NEGATIVE"]
  const components = ["PRBC", "WHOLE_BLOOD", "FFP", "PLATELETS", "CRYOPRECIPITATE"]

  const table = groups.map((group) => {
    const cells = components.map((component) => {
      const inStock = units.filter(
        (unit) =>
          unit.bloodGroup === group &&
          unit.component === component &&
          unit.status === "AVAILABLE" &&
          unit.expiresAt.getTime() > now.getTime()
      )
      return {
        component,
        available: inStock.length,
        expiringSoon: inStock.filter((unit) => expiryBucket(unit.expiresAt, now, 7) === "critical")
          .length,
      }
    })
    return {
      bloodGroup: group,
      cells,
      total: cells.reduce((sum, cell) => sum + cell.available, 0),
    }
  })

  return {
    table,
    components,
    summary: summariseBloodInventory(units, now),
  }
}

export async function getBloodBankStats(context: SessionContext) {
  const startOfDay = new Date()
  startOfDay.setHours(0, 0, 0, 0)

  const [open, issuedToday, units, donors] = await Promise.all([
    prisma.transfusionRequest.count({
      where: {
        ...orgScope(context),
        status: { in: ["REQUESTED", "CROSSMATCHED", "RESERVED"] },
      },
    }),
    prisma.crossMatch.count({
      where: {
        request: { ...orgScope(context) },
        status: "RELEASED",
        releasedAt: { gte: startOfDay },
      },
    }),
    prisma.bloodUnit.findMany({
      where: orgScope(context),
      select: { bloodGroup: true, component: true, status: true, expiresAt: true },
    }),
    prisma.bloodDonor.count({ where: orgScope(context) }),
  ])

  return {
    openRequests: open,
    issuedToday,
    donors,
    ...summariseBloodInventory(units, new Date()),
  }
}

export async function getPatientTransfusions(
  context: SessionContext,
  patientId: string,
  filter: { limit?: number } = {}
) {
  return prisma.transfusionRequest.findMany({
    where: { ...orgScope(context), patientId },
    orderBy: { requestedAt: "desc" },
    take: filter.limit ?? 10,
    select: {
      id: true,
      requestNo: true,
      bloodGroup: true,
      component: true,
      unitsRequested: true,
      urgency: true,
      status: true,
      haemoglobin: true,
      requestedAt: true,
      requestedBy: { select: { name: true } },
      crossmatches: {
        where: { status: "RELEASED" },
        select: { id: true, releasedAt: true, unit: { select: { unitNo: true } } },
      },
    },
  })
}
