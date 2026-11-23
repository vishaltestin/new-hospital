import { z } from "zod"

import { isValidDateISO } from "@/lib/time/zone"

const dateISOSchema = z
  .string()
  .refine(isValidDateISO, "Use a valid date (YYYY-MM-DD)")

const minuteSchema = z.coerce
  .number()
  .int("Use a whole minute value")
  .min(0, "Time is out of range")
  .max(24 * 60, "Time is out of range")

export const APPOINTMENT_TYPES = [
  "NEW",
  "FOLLOW_UP",
  "PROCEDURE",
  "TELECONSULT",
] as const
export const APPOINTMENT_STATUSES = [
  "BOOKED",
  "CHECKED_IN",
  "IN_CONSULTATION",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const

export const APPOINTMENT_TYPE_LABELS: Record<
  (typeof APPOINTMENT_TYPES)[number],
  string
> = {
  NEW: "New consultation",
  FOLLOW_UP: "Follow-up",
  PROCEDURE: "Procedure",
  TELECONSULT: "Teleconsultation",
}

export const APPOINTMENT_STATUS_LABELS: Record<
  (typeof APPOINTMENT_STATUSES)[number],
  string
> = {
  BOOKED: "Booked",
  CHECKED_IN: "Checked in",
  IN_CONSULTATION: "In consultation",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_SHOW: "No show",
}

export const APPOINTMENT_SOURCES = [
  "WALK_IN",
  "PHONE",
  "ONLINE",
  "PORTAL",
  "REFERRAL",
] as const

export const RECURRENCE_PATTERNS = [
  "NONE",
  "DAILY",
  "WEEKLY",
  "BIWEEKLY",
  "MONTHLY",
] as const

/**
 * Recurrence rule. A one-off booking is simply `pattern: "NONE"` with a single
 * occurrence, so the same schema serves both paths; only real series are held to
 * the two-session minimum.
 */
export const recurrenceSchema = z
  .object({
    pattern: z.enum(RECURRENCE_PATTERNS).default("NONE"),
    interval: z.coerce.number().int().min(1).max(12).default(1),
    occurrences: z.coerce.number().int().min(1).max(52).default(1),
  })
  .superRefine((value, ctx) => {
    if (value.pattern !== "NONE" && value.occurrences < 2) {
      ctx.addIssue({
        code: "custom",
        message: "A series needs at least two sessions",
        path: ["occurrences"],
      })
    }
  })

export const createAppointmentSchema = z.object({
  patientId: z.string().min(1, "Choose a patient"),
  doctorProfileId: z.string().min(1, "Choose a doctor"),
  dateISO: dateISOSchema,
  startMinute: minuteSchema,
  type: z.enum(APPOINTMENT_TYPES).default("NEW"),
  source: z.enum(APPOINTMENT_SOURCES).default("WALK_IN"),
  reason: z.string().trim().max(280).optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
  fee: z.coerce
    .number()
    .min(0, "Fee cannot be negative")
    .max(1_000_000)
    .default(0),
  room: z.string().trim().max(40).optional().or(z.literal("")),
  recurrence: recurrenceSchema.optional(),
})

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>

export const rescheduleAppointmentSchema = z.object({
  id: z.string().min(1),
  dateISO: dateISOSchema,
  startMinute: minuteSchema,
  reason: z.string().trim().max(280).optional().or(z.literal("")),
})

export const cancelAppointmentSchema = z.object({
  id: z.string().min(1),
  reason: z.string().trim().min(3, "Give a short cancellation reason").max(280),
  cancelSeries: z.boolean().default(false),
})

export const appointmentListQuerySchema = z.object({
  date: dateISOSchema.optional(),
  doctorProfileId: z.string().optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(15),
})

export type AppointmentListQuery = z.infer<typeof appointmentListQuerySchema>

// ─── Schedules ───────────────────────────────────────────────────────────────

const timeStringSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time like 09:30")

export const doctorScheduleSchema = z
  .object({
    doctorProfileId: z.string().min(1),
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startTime: timeStringSchema,
    endTime: timeStringSchema,
    slotMinutes: z.coerce
      .number()
      .int()
      .min(5, "Minimum 5 minutes")
      .max(120)
      .default(15),
    maxPatients: z.coerce.number().int().min(1).max(20).default(1),
    room: z.string().trim().max(40).optional().or(z.literal("")),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: "The clinic must end after it starts",
    path: ["endTime"],
  })

export type DoctorScheduleInput = z.infer<typeof doctorScheduleSchema>

export const scheduleExceptionSchema = z
  .object({
    doctorProfileId: z.string().min(1),
    dateISO: dateISOSchema,
    type: z.enum(["LEAVE", "BLOCK", "EXTRA"]).default("LEAVE"),
    isFullDay: z.boolean().default(true),
    startTime: timeStringSchema.optional().or(z.literal("")),
    endTime: timeStringSchema.optional().or(z.literal("")),
    reason: z.string().trim().max(280).optional().or(z.literal("")),
  })
  .refine((data) => data.isFullDay || Boolean(data.startTime && data.endTime), {
    message: "Partial exceptions need a start and end time",
    path: ["startTime"],
  })
  .refine(
    (data) =>
      data.isFullDay ||
      !data.startTime ||
      !data.endTime ||
      data.endTime > data.startTime,
    { message: "The end time must be after the start time", path: ["endTime"] }
  )

export type ScheduleExceptionInput = z.infer<typeof scheduleExceptionSchema>

export const doctorProfileSchema = z.object({
  userId: z.string().min(1, "Choose a staff member"),
  departmentId: z.string().optional().or(z.literal("")),
  registrationNo: z.string().trim().max(60).optional().or(z.literal("")),
  qualifications: z.string().trim().max(160).optional().or(z.literal("")),
  speciality: z.string().trim().max(120).optional().or(z.literal("")),
  consultationFee: z.coerce.number().min(0).max(1_000_000).default(0),
  followUpFee: z.coerce.number().min(0).max(1_000_000).default(0),
  slotMinutes: z.coerce.number().int().min(5).max(120).default(15),
  isAcceptingAppointments: z.boolean().default(true),
})

export type DoctorProfileInput = z.infer<typeof doctorProfileSchema>

export const doctorProfileUpdateSchema = doctorProfileSchema
  .omit({ userId: true })
  .extend({
    doctorProfileId: z.string().min(1),
    isActive: z.boolean().default(true),
  })

export type DoctorProfileUpdateInput = z.infer<typeof doctorProfileUpdateSchema>

// ─── OPD queue ───────────────────────────────────────────────────────────────

export const issueTokenSchema = z.object({
  patientId: z.string().min(1, "Choose a patient"),
  doctorProfileId: z.string().min(1, "Choose a doctor"),
  priority: z.coerce.number().int().min(0).max(10).default(0),
  notes: z.string().trim().max(280).optional().or(z.literal("")),
})

export type IssueTokenInput = z.infer<typeof issueTokenSchema>
