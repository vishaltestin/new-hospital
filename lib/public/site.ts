import { cache } from "react"

import type { SessionContext } from "@/lib/auth/session"
import { prismaBase } from "@/lib/prisma-base"
import { getDoctorDayAvailability } from "@/lib/scheduling/availability"
import { doctorPortrait } from "@/lib/public/media"
import { addDaysISO, nowMinutes, todayISO, weekdayOf } from "@/lib/time/zone"

/**
 * Read models for the public website. Everything here is safe to show to an
 * anonymous visitor: names, specialities, clinic days and published fees —
 * never patient data, never staff contact details.
 */

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const

export interface SiteInfo {
  organizationId: string
  facilityId: string
  hospitalName: string
  brandName: string
  phone: string | null
  email: string | null
  addressLines: string[]
  timezone: string
  currencySymbol: string
  patientIdLabel: string
}

export const getSiteInfo = cache(async (): Promise<SiteInfo | null> => {
  const facility = await prismaBase.facility.findFirst({
    where: { isActive: true, organization: { isActive: true } },
    orderBy: { createdAt: "asc" },
    include: { organization: true },
  })
  if (!facility) return null
  const org = facility.organization
  const line2 = [facility.city ?? org.city, facility.postalCode ?? org.postalCode]
    .filter(Boolean)
    .join(" ")
  return {
    organizationId: org.id,
    facilityId: facility.id,
    hospitalName: facility.name,
    brandName: org.name,
    phone: facility.phone ?? org.phone,
    email: facility.email ?? org.email,
    addressLines: [facility.addressLine1 ?? org.addressLine1, line2].filter(
      (line): line is string => Boolean(line)
    ),
    timezone: facility.timezone ?? org.timezone,
    currencySymbol: org.currencySymbol,
    patientIdLabel: org.patientIdLabel,
  }
})

export interface PublicDoctor {
  id: string
  name: string
  initials: string
  speciality: string | null
  qualifications: string | null
  bio: string | null
  departmentId: string | null
  departmentName: string | null
  consultationFee: number
  clinicDays: string
  /** 0 = Sunday … 6 = Saturday */
  weekdays: number[]
  sessions: { day: string; from: string; to: string }[]
  isAccepting: boolean
  /** Public portrait, or null to fall back to a monogram. */
  photo: string | null
}

function timeLabel(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  const suffix = h >= 12 ? "PM" : "AM"
  const hour = h % 12 === 0 ? 12 : h % 12
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${suffix}`
}

function initialsOf(name: string) {
  return name
    .replace(/^Dr\.?\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
}

export const getPublicDoctors = cache(async (): Promise<PublicDoctor[]> => {
  const site = await getSiteInfo()
  if (!site) return []
  const rows = await prismaBase.doctorProfile.findMany({
    where: {
      isActive: true,
      facilityId: site.facilityId,
      user: { isActive: true, deletedAt: null, status: "ACTIVE" },
    },
    orderBy: [{ department: { sortOrder: "asc" } }, { user: { name: "asc" } }],
    select: {
      id: true,
      speciality: true,
      qualifications: true,
      bio: true,
      consultationFee: true,
      isAcceptingAppointments: true,
      user: { select: { name: true } },
      department: { select: { id: true, name: true } },
      schedules: {
        where: { isActive: true },
        orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
        select: { dayOfWeek: true, startMinute: true, endMinute: true },
      },
    },
  })

  return rows.map((row) => {
    const days = [...new Set(row.schedules.map((s) => s.dayOfWeek))].sort(
      (a, b) => ((a + 6) % 7) - ((b + 6) % 7)
    )
    return {
      id: row.id,
      name: row.user.name,
      initials: initialsOf(row.user.name),
      speciality: row.speciality,
      qualifications: row.qualifications,
      bio: row.bio,
      departmentId: row.department?.id ?? null,
      departmentName: row.department?.name ?? null,
      consultationFee: Number(row.consultationFee),
      clinicDays: days.map((d) => DAY_NAMES[d]).join(" · ") || "By appointment",
      weekdays: days,
      sessions: row.schedules.map((s) => ({
        day: DAY_NAMES[s.dayOfWeek],
        from: timeLabel(s.startMinute),
        to: timeLabel(s.endMinute),
      })),
      isAccepting: row.isAcceptingAppointments,
      photo: doctorPortrait(row.user.name),
    }
  })
})

export async function getPublicDoctor(id: string) {
  const doctors = await getPublicDoctors()
  return doctors.find((doctor) => doctor.id === id) ?? null
}

export interface PublicDepartment {
  id: string
  code: string
  name: string
  description: string | null
  location: string | null
  doctorCount: number
}

/** Clinical and diagnostic departments a visitor would recognise. */
export const getPublicDepartments = cache(async (): Promise<PublicDepartment[]> => {
  const site = await getSiteInfo()
  if (!site) return []
  const rows = await prismaBase.department.findMany({
    where: {
      facilityId: site.facilityId,
      isActive: true,
      type: { in: ["CLINICAL", "DIAGNOSTIC"] },
      code: { notIn: ["NURS", "OT"] },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      code: true,
      name: true,
      description: true,
      location: true,
      type: true,
      _count: { select: { doctorProfiles: { where: { isActive: true } } } },
    },
  })
  const rank = (row: (typeof rows)[number]) =>
    (row.type === "CLINICAL" ? 0 : 2) + (row._count.doctorProfiles > 0 ? 0 : 1)
  rows.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  return rows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    location: row.location,
    doctorCount: row._count.doctorProfiles,
  }))
})

export const getSiteStats = cache(async () => {
  const site = await getSiteInfo()
  if (!site) return null
  const [doctors, departments, beds] = await Promise.all([
    getPublicDoctors(),
    getPublicDepartments(),
    prismaBase.bed.count({ where: { ward: { facilityId: site.facilityId } } }).catch(() => 0),
  ])
  return { doctors: doctors.length, specialities: departments.length, beds }
})

/** Next 14 bookable dates, with which weekdays each doctor sits. */
export function bookingWindow(timezone: string, days = 14) {
  const today = todayISO(timezone)
  return Array.from({ length: days }, (_, index) => {
    const dateISO = addDaysISO(today, index)
    return { dateISO, weekday: weekdayOf(dateISO) }
  })
}

/**
 * The scheduling engine is written against a staff session. Public bookings
 * run under a minimal, permission-less context scoped to the hospital.
 */
export function publicContext(site: SiteInfo): SessionContext {
  return {
    userId: "",
    name: "Online booking",
    email: "",
    image: null,
    employeeCode: null,
    designation: null,
    departmentId: null,
    departmentName: null,
    facilityId: site.facilityId,
    facilityName: site.hospitalName,
    organizationId: site.organizationId,
    organizationName: site.brandName,
    organization: {
      currency: "INR",
      currencySymbol: site.currencySymbol,
      locale: "en-IN",
      timezone: site.timezone,
      patientIdLabel: site.patientIdLabel,
    },
    roles: [],
    permissions: [],
    isSuperAdmin: false,
    scopeFor: () => "OWN",
    can: () => false,
    canAny: () => false,
  }
}

export interface NextSlot {
  doctorId: string
  doctorName: string
  speciality: string | null
  initials: string
  dateISO: string
  dayLabel: string
  timeLabel: string
}

/** Earliest open slot for up to `limit` doctors, looking a few days ahead. */
export const getNextAvailableSlots = cache(async (limit = 3): Promise<NextSlot[]> => {
  const site = await getSiteInfo()
  if (!site) return []
  const context = publicContext(site)
  const doctors = (await getPublicDoctors()).filter((doctor) => doctor.isAccepting)
  const window = bookingWindow(site.timezone, 5)
  const found: NextSlot[] = []

  for (const doctor of doctors) {
    if (found.length >= limit) break
    for (const [index, day] of window.entries()) {
      if (!doctor.weekdays.includes(day.weekday)) continue
      const availability = await getDoctorDayAvailability(context, doctor.id, day.dateISO)
      const slot = availability?.closedReason
        ? undefined
        : availability?.slots.find((candidate) => candidate.state === "available" && candidate.available > 0)
      if (!slot) continue
      found.push({
        doctorId: doctor.id,
        doctorName: doctor.name,
        speciality: doctor.speciality,
        initials: doctor.initials,
        dateISO: day.dateISO,
        dayLabel:
          index === 0
            ? "Today"
            : index === 1
              ? "Tomorrow"
              : new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
                  new Date(`${day.dateISO}T00:00:00Z`)
                ),
        timeLabel: slot.label,
      })
      break
    }
  }
  return found
})

/** Published outpatient hours: Monday to Saturday, 9 AM to 7 PM. */
const OPD_OPEN_MINUTE = 9 * 60
const OPD_CLOSE_MINUTE = 19 * 60

export interface OpdStatus {
  open: boolean
  headline: string
  detail: string
}

/** Whether outpatient clinics are open right now, in the hospital's time zone. */
export function getOpdStatus(timezone: string): OpdStatus {
  const weekday = weekdayOf(todayISO(timezone))
  const minute = nowMinutes(timezone)
  const clinicDay = weekday !== 0
  if (clinicDay && minute >= OPD_OPEN_MINUTE && minute < OPD_CLOSE_MINUTE) {
    return { open: true, headline: "Open now", detail: "Clinics run until 7:00 PM today" }
  }
  const opensToday = clinicDay && minute < OPD_OPEN_MINUTE
  const nextDay = opensToday ? "today" : weekday === 6 || weekday === 0 ? "Monday" : "tomorrow"
  return { open: false, headline: "Closed now", detail: `Clinics open at 9:00 AM ${nextDay}` }
}
