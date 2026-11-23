import { z } from "zod"

/** Shared by the public booking form (client) and its server action. */
export const publicBookingSchema = z.object({
  doctorProfileId: z.string().min(1, "Choose a doctor"),
  dateISO: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  startMinute: z.number().int().min(0).max(24 * 60 - 1),
  firstName: z.string().trim().min(1, "Enter the patient's first name").max(60),
  lastName: z.string().trim().min(1, "Enter the patient's last name").max(60),
  phone: z
    .string()
    .trim()
    .transform((value) => value.replace(/[\s\-()]/g, "").replace(/^(\+91|0)/, ""))
    .refine((value) => /^[6-9]\d{9}$/.test(value), "Enter a 10-digit Indian mobile number"),
  email: z
    .string()
    .trim()
    .max(120)
    .refine((value) => value === "" || z.email().safeParse(value).success, "Enter a valid email address"),
  gender: z.enum(["MALE", "FEMALE", "OTHER"], { message: "Select a gender" }),
  dateOfBirth: z
    .string()
    .refine((value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value), "Enter a valid date")
    .refine((value) => value === "" || new Date(value) <= new Date(), "Date of birth cannot be in the future"),
  reason: z.string().trim().max(300, "Keep it under 300 characters"),
  consent: z.boolean().refine((value) => value, "Please accept to continue"),
  /** Honeypot — real visitors never see or fill this. */
  website: z.string().max(0).optional(),
})

export type PublicBookingInput = z.input<typeof publicBookingSchema>
export type PublicBookingValues = z.output<typeof publicBookingSchema>

// ─── Patient portal (signed-in patient books for themself) ───────────────────

export const portalBookingSchema = z.object({
  doctorProfileId: z.string().min(1, "Choose a doctor"),
  dateISO: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date"),
  startMinute: z.number({ message: "Choose a time" }).int().min(0, "Choose a time").max(24 * 60 - 1),
  reason: z.string().trim().max(300, "Keep it under 300 characters").default(""),
})

export const portalCancelSchema = z.object({
  appointmentId: z.string().min(1),
  reason: z.string().trim().max(200, "Keep it under 200 characters").default(""),
})

export type PortalBookingInput = z.input<typeof portalBookingSchema>

/** A patient may cancel online until this long before the appointment. */
export const PORTAL_CANCEL_CUTOFF_MINUTES = 120
