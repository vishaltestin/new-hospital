import { z } from "zod"

// ─── Enumerations (mirror the Prisma enums, used for labels and selects) ─────

export const WARD_TYPES = [
  "GENERAL",
  "SEMI_PRIVATE",
  "PRIVATE",
  "DELUXE",
  "ICU",
  "HDU",
  "ISOLATION",
  "MATERNITY",
  "PEDIATRIC",
  "DAYCARE",
  "EMERGENCY",
] as const

export const WARD_TYPE_LABELS: Record<(typeof WARD_TYPES)[number], string> = {
  GENERAL: "General ward",
  SEMI_PRIVATE: "Semi-private room",
  PRIVATE: "Private room",
  DELUXE: "Deluxe suite",
  ICU: "Intensive care",
  HDU: "High dependency",
  ISOLATION: "Isolation",
  MATERNITY: "Maternity",
  PEDIATRIC: "Paediatric",
  DAYCARE: "Day care",
  EMERGENCY: "Emergency observation",
}

export const BED_STATUSES = [
  "AVAILABLE",
  "OCCUPIED",
  "RESERVED",
  "CLEANING",
  "BLOCKED",
] as const

export const BED_STATUS_LABELS: Record<(typeof BED_STATUSES)[number], string> =
  {
    AVAILABLE: "Available",
    OCCUPIED: "Occupied",
    RESERVED: "Reserved",
    CLEANING: "Cleaning",
    BLOCKED: "Blocked",
  }

export const ADMISSION_TYPES = [
  "ELECTIVE",
  "EMERGENCY",
  "DAYCARE",
  "TRANSFER_IN",
] as const

export const ADMISSION_TYPE_LABELS: Record<
  (typeof ADMISSION_TYPES)[number],
  string
> = {
  ELECTIVE: "Elective",
  EMERGENCY: "Emergency",
  DAYCARE: "Day care",
  TRANSFER_IN: "Transfer in",
}

export const DISCHARGE_TYPES = [
  "ROUTINE",
  "LAMA",
  "TRANSFER_OUT",
  "DEATH",
  "ABSCONDED",
] as const

export const DISCHARGE_TYPE_LABELS: Record<
  (typeof DISCHARGE_TYPES)[number],
  string
> = {
  ROUTINE: "Routine discharge",
  LAMA: "Left against medical advice",
  TRANSFER_OUT: "Transferred to another facility",
  DEATH: "Death",
  ABSCONDED: "Absconded",
}

export const NOTE_TYPES = [
  "ADMISSION",
  "PROGRESS",
  "CONSULT",
  "OPD_NOTE",
  "PROCEDURE",
  "NURSING",
  "DISCHARGE",
] as const

export const NOTE_TYPE_LABELS: Record<(typeof NOTE_TYPES)[number], string> = {
  ADMISSION: "Admission note",
  PROGRESS: "Progress note",
  CONSULT: "Consultation note",
  OPD_NOTE: "OPD note",
  PROCEDURE: "Procedure note",
  NURSING: "Nursing note",
  DISCHARGE: "Discharge note",
}

export const DIAGNOSIS_TYPES = ["PRIMARY", "SECONDARY", "DIFFERENTIAL"] as const

export const DIAGNOSIS_TYPE_LABELS: Record<
  (typeof DIAGNOSIS_TYPES)[number],
  string
> = {
  PRIMARY: "Primary",
  SECONDARY: "Secondary",
  DIFFERENTIAL: "Differential",
}

export const DIAGNOSIS_CERTAINTIES = [
  "CONFIRMED",
  "SUSPECTED",
  "RULED_OUT",
] as const

export const DIAGNOSIS_CERTAINTY_LABELS: Record<
  (typeof DIAGNOSIS_CERTAINTIES)[number],
  string
> = {
  CONFIRMED: "Confirmed",
  SUSPECTED: "Suspected",
  RULED_OUT: "Ruled out",
}

export const ORDER_TYPES = [
  "LAB",
  "RADIOLOGY",
  "PHARMACY",
  "PROCEDURE",
  "DIET",
  "NURSING",
] as const

export const ORDER_TYPE_LABELS: Record<(typeof ORDER_TYPES)[number], string> = {
  LAB: "Laboratory",
  RADIOLOGY: "Radiology",
  PHARMACY: "Pharmacy",
  PROCEDURE: "Procedure",
  DIET: "Diet",
  NURSING: "Nursing task",
}

export const ORDER_PRIORITIES = ["ROUTINE", "URGENT", "STAT"] as const

export const ORDER_PRIORITY_LABELS: Record<
  (typeof ORDER_PRIORITIES)[number],
  string
> = {
  ROUTINE: "Routine",
  URGENT: "Urgent",
  STAT: "STAT",
}

export const ORDER_STATUSES = [
  "ORDERED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
] as const

export const ORDER_STATUS_LABELS: Record<
  (typeof ORDER_STATUSES)[number],
  string
> = {
  ORDERED: "Ordered",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
}

// ─── Notes ───────────────────────────────────────────────────────────────────

const optionalText = (max: number) =>
  z.string().trim().max(max).optional().or(z.literal(""))

export const clinicalNoteSchema = z.object({
  encounterId: z.string().min(1).optional(),
  admissionId: z.string().min(1).optional(),
  patientId: z.string().min(1),
  type: z.enum(NOTE_TYPES).default("PROGRESS"),
  title: optionalText(120),
  body: z
    .string()
    .trim()
    .min(10, "Write at least a sentence — this is the legal record")
    .max(20000),
})

export type ClinicalNoteInput = z.infer<typeof clinicalNoteSchema>

export const updateNoteSchema = z.object({
  noteId: z.string().min(1),
  title: optionalText(120),
  body: z.string().trim().min(10).max(20000),
})

export const signNoteSchema = z.object({
  noteId: z.string().min(1),
})

// ─── Diagnoses ───────────────────────────────────────────────────────────────

export const diagnosisSchema = z.object({
  encounterId: z.string().min(1).optional(),
  admissionId: z.string().min(1).optional(),
  patientId: z.string().min(1),
  code: optionalText(20),
  description: z.string().trim().min(3, "Describe the diagnosis").max(300),
  type: z.enum(DIAGNOSIS_TYPES).default("PRIMARY"),
  certainty: z.enum(DIAGNOSIS_CERTAINTIES).default("CONFIRMED"),
  notes: optionalText(500),
})

export type DiagnosisInput = z.infer<typeof diagnosisSchema>

// ─── Vitals ──────────────────────────────────────────────────────────────────

export const vitalSignsSchema = z.object({
  patientId: z.string().min(1),
  encounterId: z.string().min(1).optional(),
  admissionId: z.string().min(1).optional(),
  temperatureC: z.coerce.number().min(25).max(45).optional(),
  pulse: z.coerce.number().int().min(20).max(250).optional(),
  respRate: z.coerce.number().int().min(4).max(80).optional(),
  systolic: z.coerce.number().int().min(40).max(300).optional(),
  diastolic: z.coerce.number().int().min(20).max(200).optional(),
  spo2: z.coerce.number().int().min(40).max(100).optional(),
  weightKg: z.coerce.number().min(0.3).max(400).optional(),
  heightCm: z.coerce.number().min(20).max(260).optional(),
  painScore: z.coerce.number().int().min(0).max(10).optional(),
  randomGlucose: z.coerce.number().min(10).max(900).optional(),
  notes: optionalText(500),
})

export type VitalSignsInput = z.infer<typeof vitalSignsSchema>

// ─── Orders ──────────────────────────────────────────────────────────────────

export const clinicalOrderSchema = z.object({
  patientId: z.string().min(1),
  encounterId: z.string().min(1).optional(),
  admissionId: z.string().min(1).optional(),
  type: z.enum(ORDER_TYPES).default("LAB"),
  priority: z.enum(ORDER_PRIORITIES).default("ROUTINE"),
  summary: z.string().trim().min(2, "What is being ordered?").max(160),
  details: optionalText(2000),
})

export type ClinicalOrderInput = z.infer<typeof clinicalOrderSchema>

// ─── Admissions, transfers and discharge ─────────────────────────────────────

export const admitPatientSchema = z.object({
  patientId: z.string().min(1, "Choose a patient"),
  wardId: z.string().min(1, "Choose a ward"),
  bedId: z.string().min(1, "Choose a bed"),
  admittingDoctorId: z.string().min(1).optional(),
  departmentId: z.string().min(1).optional(),
  type: z.enum(ADMISSION_TYPES).default("ELECTIVE"),
  reason: z.string().trim().min(3, "Record the reason for admission").max(500),
  notes: optionalText(2000),
  expectedStayDays: z.coerce.number().int().min(0).max(365).optional(),
  depositAmount: z.coerce.number().min(0).max(10_000_000).default(0),
  encounterId: z.string().min(1).optional(),
})

export type AdmitPatientInput = z.infer<typeof admitPatientSchema>

export const transferBedSchema = z.object({
  admissionId: z.string().min(1),
  bedId: z.string().min(1, "Choose the new bed"),
  reason: optionalText(200),
})

export const dischargePatientSchema = z.object({
  admissionId: z.string().min(1),
  dischargeType: z.enum(DISCHARGE_TYPES).default("ROUTINE"),
  dischargeSummary: z
    .string()
    .trim()
    .min(20, "The discharge summary is part of the legal record")
    .max(20000),
  followUpDateISO: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
    .optional()
    .or(z.literal("")),
})

export type DischargePatientInput = z.infer<typeof dischargePatientSchema>

export const bedStatusSchema = z.object({
  bedId: z.string().min(1),
  status: z.enum(BED_STATUSES),
})

// ─── Ward & bed master data ──────────────────────────────────────────────────

export const wardSchema = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  type: z.enum(WARD_TYPES).default("GENERAL"),
  departmentId: z.string().min(1).optional().or(z.literal("")),
  floor: optionalText(40),
  phone: optionalText(30),
})

export type WardInput = z.infer<typeof wardSchema>

export const bedSchema = z.object({
  wardId: z.string().min(1),
  code: z.string().trim().min(1).max(20).toUpperCase(),
  roomNo: optionalText(20),
  dailyRate: z.coerce.number().min(0).max(1_000_000).default(0),
})

export type BedInput = z.infer<typeof bedSchema>
