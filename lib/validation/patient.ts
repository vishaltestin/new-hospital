import { z } from "zod"

const GENDERS = ["MALE", "FEMALE", "OTHER", "UNDISCLOSED"] as const

const BLOOD_GROUPS = [
  "A_POSITIVE",
  "A_NEGATIVE",
  "B_POSITIVE",
  "B_NEGATIVE",
  "AB_POSITIVE",
  "AB_NEGATIVE",
  "O_POSITIVE",
  "O_NEGATIVE",
  "UNKNOWN",
] as const

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .optional()
    .transform((value) => (value ? value : undefined))

/** Indian mobile numbers, with optional +91 / 0 prefix; tolerant of formatting. */
const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s\-()]/g, ""))
  .refine(
    (value) => value === "" || /^(\+?\d{1,3})?\d{10}$/.test(value),
    "Enter a valid phone number"
  )
  .optional()
  .transform((value) => (value ? value : undefined))

export const patientCreateSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(80),
  middleName: optionalText(80),
  lastName: z.string().trim().min(1, "Last name is required").max(80),
  dateOfBirth: z
    .string()
    .optional()
    .refine(
      (value) =>
        !value ||
        (!Number.isNaN(Date.parse(value)) && new Date(value) <= new Date()),
      "Date of birth cannot be in the future"
    ),
  gender: z.enum(GENDERS).default("UNDISCLOSED"),
  bloodGroup: z.enum(BLOOD_GROUPS).default("UNKNOWN"),
  phone: phoneSchema,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine(
      (value) => value === "" || z.string().email().safeParse(value).success,
      "Enter a valid email address"
    )
    .optional()
    .transform((value) => (value ? value : undefined)),
  addressLine1: optionalText(160),
  city: optionalText(80),
  state: optionalText(80),
  postalCode: optionalText(12),
  nationalIdType: optionalText(40),
  nationalId: optionalText(40),
  emergencyContactName: optionalText(120),
  emergencyContactRelation: optionalText(60),
  emergencyContactPhone: phoneSchema,
  notes: optionalText(2000),
  tags: optionalText(200),
})

export type PatientCreateInput = z.infer<typeof patientCreateSchema>

export const patientUpdateSchema = patientCreateSchema.partial().extend({
  id: z.string().min(1),
})

export type PatientUpdateInput = z.infer<typeof patientUpdateSchema>

export const patientListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "DECEASED", "MERGED"]).optional(),
  gender: z.enum(GENDERS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(10),
  sort: z.string().default("registeredAt"),
  dir: z.enum(["asc", "desc"]).default("desc"),
})

export type PatientListQuery = z.infer<typeof patientListQuerySchema>

export const GENDER_LABELS: Record<(typeof GENDERS)[number], string> = {
  MALE: "Male",
  FEMALE: "Female",
  OTHER: "Other",
  UNDISCLOSED: "Undisclosed",
}

export const BLOOD_GROUP_LABELS: Record<(typeof BLOOD_GROUPS)[number], string> =
  {
    A_POSITIVE: "A+",
    A_NEGATIVE: "A−",
    B_POSITIVE: "B+",
    B_NEGATIVE: "B−",
    AB_POSITIVE: "AB+",
    AB_NEGATIVE: "AB−",
    O_POSITIVE: "O+",
    O_NEGATIVE: "O−",
    UNKNOWN: "Unknown",
  }

export { GENDERS, BLOOD_GROUPS }
