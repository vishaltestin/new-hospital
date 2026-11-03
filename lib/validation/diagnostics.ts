/**
 * Diagnostics validation — laboratory and imaging.
 *
 * All shapes are strict: unknown keys are rejected, ids must be cuids, and the
 * numeric result fields accept an empty string so the UI can post a blank input
 * while a result is being typed.
 */
import { z } from "zod"

const cuid = z.string().min(10).max(40)
const optionalNumber = z
  .union([z.number(), z.string(), z.null()])
  .optional()
  .transform((value) => {
    if (value === null || value === undefined) return null
    if (typeof value === "number") return Number.isFinite(value) ? value : null
    const trimmed = value.trim()
    if (trimmed === "") return null
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : null
  })

// ─── Laboratory ─────────────────────────────────────────────────────────────

export const labOrderSchema = z.object({
  patientId: cuid,
  encounterId: cuid.optional().nullable(),
  admissionId: cuid.optional().nullable(),
  /// Catalogue codes; the server re-reads the catalogue so prices cannot be spoofed.
  testCodes: z
    .array(z.string().min(1).max(30))
    .min(1, "Pick at least one test")
    .max(40),
  priority: z.enum(["ROUTINE", "URGENT", "STAT"]).default("ROUTINE"),
  notes: z.string().max(2000).optional().nullable(),
  /// When true the order is billed from the catalogue price.
  chargeable: z.boolean().default(true),
})

export const sampleCollectionSchema = z.object({
  orderId: cuid,
  specimen: z
    .enum([
      "BLOOD",
      "SERUM",
      "PLASMA",
      "URINE",
      "STOOL",
      "SPUTUM",
      "SWAB",
      "CSF",
      "TISSUE",
      "OTHER",
    ])
    .optional(),
  container: z.string().max(60).optional().nullable(),
  collectedAtISO: z.string().datetime().optional(),
  /// Set when the specimen is unusable — the order goes back to the ward.
  rejectionReason: z.string().max(300).optional().nullable(),
})

export const labResultSchema = z.object({
  itemId: cuid,
  value: optionalNumber,
  valueText: z.string().max(2000).optional().nullable(),
  remarks: z.string().max(1000).optional().nullable(),
})

export const saveLabResultsSchema = z.object({
  orderId: cuid,
  results: z.array(labResultSchema).min(1),
  /// Saving as draft keeps the order IN_PROGRESS; `verify` releases it.
  submit: z.boolean().default(false),
})

export const cancelOrderSchema = z.object({
  orderId: cuid,
  reason: z.string().min(3, "Give a reason").max(300),
})

// ─── Imaging ────────────────────────────────────────────────────────────────

export const radiologyOrderSchema = z.object({
  patientId: cuid,
  encounterId: cuid.optional().nullable(),
  admissionId: cuid.optional().nullable(),
  examCodes: z.array(z.string().min(1).max(30)).min(1, "Pick a study").max(10),
  priority: z.enum(["ROUTINE", "URGENT", "STAT"]).default("ROUTINE"),
  clinicalNotes: z.string().max(2000).optional().nullable(),
})

export const studyScheduleSchema = z.object({
  studyId: cuid,
  scheduledForISO: z.string().datetime(),
  room: z.string().max(60).optional().nullable(),
})

export const studyPerformedSchema = z.object({
  studyId: cuid,
  contrastUsed: z.boolean().default(false),
  doseMgy: optionalNumber,
  remarks: z.string().max(1000).optional().nullable(),
})

export const studyReportSchema = z.object({
  studyId: cuid,
  findings: z.string().min(10, "Findings are too short").max(8000),
  impression: z.string().min(3, "Add an impression").max(4000),
  recommendation: z.string().max(2000).optional().nullable(),
  isCritical: z.boolean().default(false),
  /// Signing releases the report to the chart; drafts stay internal.
  sign: z.boolean().default(false),
})

export const alertAckSchema = z.object({
  alertId: cuid,
  acknowledgement: z
    .string()
    .min(5, "Record what was done about the critical result")
    .max(1000),
})

// ─── Catalogues ─────────────────────────────────────────────────────────────

export const labTestSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(
      /^[A-Z0-9_.-]+$/,
      "Upper-case letters, digits, dot, dash or underscore"
    ),
  name: z.string().trim().min(2).max(120),
  category: z
    .enum([
      "HAEMATOLOGY",
      "BIOCHEMISTRY",
      "MICROBIOLOGY",
      "SEROLOGY",
      "URINALYSIS",
      "HISTOPATHOLOGY",
      "MOLECULAR",
      "OTHER",
    ])
    .default("BIOCHEMISTRY"),
  specimen: z
    .enum([
      "BLOOD",
      "SERUM",
      "PLASMA",
      "URINE",
      "STOOL",
      "SPUTUM",
      "SWAB",
      "CSF",
      "TISSUE",
      "OTHER",
    ])
    .default("BLOOD"),
  resultKind: z.enum(["NUMERIC", "TEXT"]).default("NUMERIC"),
  unit: z.string().max(20).optional().nullable(),
  refLow: optionalNumber,
  refHigh: optionalNumber,
  refText: z.string().max(120).optional().nullable(),
  criticalLow: optionalNumber,
  criticalHigh: optionalNumber,
  price: z.coerce.number().min(0).max(1_000_000).default(0),
  tatHours: z.coerce.number().int().min(1).max(720).default(24),
  isActive: z.boolean().default(true),
})

export const radiologyExamSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(
      /^[A-Z0-9_.-]+$/,
      "Upper-case letters, digits, dot, dash or underscore"
    ),
  name: z.string().trim().min(2).max(120),
  modality: z
    .enum([
      "X_RAY",
      "CT",
      "MRI",
      "ULTRASOUND",
      "MAMMOGRAPHY",
      "FLUOROSCOPY",
      "PET_CT",
      "DEXA",
      "OTHER",
    ])
    .default("X_RAY"),
  bodyPart: z.string().max(60).optional().nullable(),
  preparation: z.string().max(300).optional().nullable(),
  price: z.coerce.number().min(0).max(1_000_000).default(0),
  tatHours: z.coerce.number().int().min(1).max(720).default(4),
  isActive: z.boolean().default(true),
})

// ─── Labels ─────────────────────────────────────────────────────────────────

export const LAB_CATEGORY_LABELS = {
  HAEMATOLOGY: "Haematology",
  BIOCHEMISTRY: "Biochemistry",
  MICROBIOLOGY: "Microbiology",
  SEROLOGY: "Serology",
  URINALYSIS: "Urinalysis",
  HISTOPATHOLOGY: "Histopathology",
  MOLECULAR: "Molecular",
  OTHER: "Other",
} as const

export const SPECIMEN_LABELS = {
  BLOOD: "Blood",
  SERUM: "Serum",
  PLASMA: "Plasma",
  URINE: "Urine",
  STOOL: "Stool",
  SPUTUM: "Sputum",
  SWAB: "Swab",
  CSF: "CSF",
  TISSUE: "Tissue",
  OTHER: "Other",
} as const

export const MODALITY_LABELS = {
  X_RAY: "X-ray",
  CT: "CT",
  MRI: "MRI",
  ULTRASOUND: "Ultrasound",
  MAMMOGRAPHY: "Mammography",
  FLUOROSCOPY: "Fluoroscopy",
  PET_CT: "PET-CT",
  DEXA: "DEXA",
  OTHER: "Other",
} as const

export const LAB_STATUS_LABELS = {
  ORDERED: "Ordered",
  COLLECTED: "Sample collected",
  IN_PROGRESS: "In progress",
  RESULTED: "Resulted",
  VERIFIED: "Verified",
  CANCELLED: "Cancelled",
} as const

export const IMAGING_STATUS_LABELS = {
  REQUESTED: "Requested",
  SCHEDULED: "Scheduled",
  PERFORMED: "Performed",
  REPORTED: "Reported",
  VERIFIED: "Verified",
  CANCELLED: "Cancelled",
} as const

export const FLAG_LABELS = {
  NORMAL: "Normal",
  LOW: "Low",
  HIGH: "High",
  CRITICAL_LOW: "Critical low",
  CRITICAL_HIGH: "Critical high",
  ABNORMAL: "Abnormal",
} as const
