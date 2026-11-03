/**
 * Pharmacy validation.
 *
 * Prescriptions are written item by item; dispensing is expressed as "the
 * pharmacy chose this batch for this line", so the action layer re-checks the
 * batch's stock and the line's remaining quantity before writing anything.
 */
import { z } from "zod"

const cuid = z.string().min(10).max(40)

const decimalish = z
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

export const DRUG_FORMS = [
  "TABLET",
  "CAPSULE",
  "SYRUP",
  "SUSPENSION",
  "INJECTION",
  "INHALER",
  "OINTMENT",
  "DROPS",
  "SUPPOSITORY",
  "PATCH",
  "SACHET",
  "OTHER",
] as const

export const DRUG_SCHEDULES = ["OTC", "H", "H1", "X"] as const

export const PRESCRIPTION_ROUTES = [
  "ORAL",
  "IV",
  "IM",
  "SC",
  "TOPICAL",
  "INHALATION",
  "RECTAL",
  "NASAL",
  "OPHTHALMIC",
  "OTHER",
] as const

export const drugSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[A-Z0-9_.-]+$/, "Upper-case letters, digits, dot, dash or underscore"),
  name: z.string().trim().min(2).max(120),
  genericName: z.string().trim().max(120).optional().nullable(),
  form: z.enum(DRUG_FORMS).default("TABLET"),
  strength: z.string().trim().max(40).optional().nullable(),
  unit: z.string().trim().min(1).max(20).default("unit"),
  schedule: z.enum(DRUG_SCHEDULES).default("H"),
  isControlled: z.boolean().default(false),
  gstRate: z.coerce.number().min(0).max(28).default(12),
  hsnCode: z.string().trim().max(20).optional().nullable(),
  storage: z.string().trim().max(200).optional().nullable(),
  isActive: z.boolean().default(true),
})

export const batchReceiptSchema = z.object({
  drugId: cuid,
  batchNo: z.string().trim().min(1).max(40),
  /// ISO date (the last day the batch may be used).
  expiryDateISO: z.string().min(8),
  mrp: z.coerce.number().min(0).max(1_000_000),
  purchaseRate: z.coerce.number().min(0).max(1_000_000),
  quantity: z.coerce.number().int().min(1).max(1_000_000),
  location: z.string().trim().max(60).optional().nullable(),
  supplierName: z.string().trim().max(120).optional().nullable(),
})

export const stockAdjustmentSchema = z.object({
  batchId: cuid,
  /// Signed: negative writes stock off, positive adds it back.
  quantity: z.coerce.number().int().refine((value) => value !== 0, "Enter a non-zero quantity"),
  type: z.enum(["ADJUSTMENT", "DISPOSAL"]).default("ADJUSTMENT"),
  notes: z.string().trim().min(3, "Give a reason").max(300),
})

export const prescriptionItemSchema = z.object({
  drugId: cuid,
  dose: z.string().trim().min(1).max(60),
  route: z.enum(PRESCRIPTION_ROUTES).default("ORAL"),
  frequency: z.string().trim().min(1).max(40),
  durationDays: z.coerce.number().int().min(1).max(365).default(1),
  quantity: z.coerce.number().int().min(1).max(10_000),
  instructions: z.string().trim().max(500).optional().nullable(),
})

export const prescriptionSchema = z.object({
  patientId: cuid,
  encounterId: cuid.optional().nullable(),
  admissionId: cuid.optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z.array(prescriptionItemSchema).min(1, "Add at least one drug").max(30),
})

export const dispenseSchema = z.object({
  prescriptionId: cuid,
  notes: z.string().trim().max(500).optional().nullable(),
  /// One allocation per prescription line. The server re-reads batch stock.
  allocations: z
    .array(
      z.object({
        prescriptionItemId: cuid,
        batchId: cuid,
        quantity: z.coerce.number().int().min(1).max(10_000),
      })
    )
    .min(1, "Allocate at least one batch"),
})

export const dispenseReturnSchema = z.object({
  dispenseId: cuid,
  reason: z.string().trim().min(3, "Give a reason").max(300),
  items: z
    .array(
      z.object({
        dispenseItemId: cuid,
        quantity: z.coerce.number().int().min(1).max(10_000),
      })
    )
    .min(1),
})

// ─── Blood bank ─────────────────────────────────────────────────────────────

export const BLOOD_COMPONENTS = [
  "WHOLE_BLOOD",
  "PRBC",
  "FFP",
  "PLATELETS",
  "CRYOPRECIPITATE",
] as const

export const BLOOD_GROUPS = [
  "A_POSITIVE",
  "A_NEGATIVE",
  "B_POSITIVE",
  "B_NEGATIVE",
  "AB_POSITIVE",
  "AB_NEGATIVE",
  "O_POSITIVE",
  "O_NEGATIVE",
] as const

export const donorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .max(20)
    .regex(/^[0-9+\-\s()]*$/, "Digits and + - ( ) only")
    .optional()
    .nullable(),
  gender: z.enum(["MALE", "FEMALE", "OTHER", "UNDISCLOSED"]).default("MALE"),
  bloodGroup: z.enum(BLOOD_GROUPS),
  donorType: z
    .enum(["VOLUNTARY", "REPLACEMENT", "AUTOLOGOUS", "APHERESIS"])
    .default("VOLUNTARY"),
  notes: z.string().trim().max(500).optional().nullable(),
})

export const bloodUnitSchema = z.object({
  donorId: cuid.optional().nullable(),
  bloodGroup: z.enum(BLOOD_GROUPS),
  component: z.enum(BLOOD_COMPONENTS).default("PRBC"),
  volumeMl: z.coerce.number().int().min(100).max(1000).default(350),
  /// Defaults to today when omitted.
  collectedAtISO: z.string().optional(),
  storageLocation: z.string().trim().max(60).optional().nullable(),
})

export const unitScreeningSchema = z.object({
  unitId: cuid,
  hiv: z.enum(["PENDING", "NEGATIVE", "POSITIVE"]),
  hbv: z.enum(["PENDING", "NEGATIVE", "POSITIVE"]),
  hcv: z.enum(["PENDING", "NEGATIVE", "POSITIVE"]),
  vdrl: z.enum(["PENDING", "NEGATIVE", "POSITIVE"]),
  malaria: z.enum(["PENDING", "NEGATIVE", "POSITIVE"]),
})

export const transfusionRequestSchema = z.object({
  patientId: cuid,
  encounterId: cuid.optional().nullable(),
  admissionId: cuid.optional().nullable(),
  bloodGroup: z.enum(BLOOD_GROUPS),
  component: z.enum(BLOOD_COMPONENTS).default("PRBC"),
  unitsRequested: z.coerce.number().int().min(1).max(20).default(1),
  urgency: z.enum(["ROUTINE", "URGENT", "EMERGENCY"]).default("ROUTINE"),
  indication: z.string().trim().max(1000).optional().nullable(),
  haemoglobin: decimalish,
})

export const crossmatchSchema = z.object({
  requestId: cuid,
  unitId: cuid,
  method: z.string().trim().max(60).optional().nullable(),
})

export const crossmatchResultSchema = z.object({
  crossmatchId: cuid,
  status: z.enum(["COMPATIBLE", "INCOMPATIBLE"]),
  notes: z.string().trim().max(300).optional().nullable(),
})

export const releaseUnitSchema = z.object({
  crossmatchId: cuid,
  notes: z.string().trim().max(300).optional().nullable(),
})

// ─── Labels ─────────────────────────────────────────────────────────────────

export const DRUG_FORM_LABELS = {
  TABLET: "Tablet",
  CAPSULE: "Capsule",
  SYRUP: "Syrup",
  SUSPENSION: "Suspension",
  INJECTION: "Injection",
  INHALER: "Inhaler",
  OINTMENT: "Ointment",
  DROPS: "Drops",
  SUPPOSITORY: "Suppository",
  PATCH: "Patch",
  SACHET: "Sachet",
  OTHER: "Other",
} as const

export const DRUG_SCHEDULE_LABELS = {
  OTC: "OTC",
  H: "Schedule H",
  H1: "Schedule H1",
  X: "Schedule X (controlled)",
} as const

export const ROUTE_LABELS = {
  ORAL: "Oral",
  IV: "IV",
  IM: "IM",
  SC: "SC",
  TOPICAL: "Topical",
  INHALATION: "Inhalation",
  RECTAL: "Rectal",
  NASAL: "Nasal",
  OPHTHALMIC: "Ophthalmic",
  OTHER: "Other",
} as const

export const BLOOD_COMPONENT_LABELS = {
  WHOLE_BLOOD: "Whole blood",
  PRBC: "Packed red cells",
  FFP: "Fresh frozen plasma",
  PLATELETS: "Platelet concentrate",
  CRYOPRECIPITATE: "Cryoprecipitate",
} as const

export const TRANSFUSION_STATUS_LABELS = {
  REQUESTED: "Requested",
  CROSSMATCHED: "Crossmatched",
  RESERVED: "Reserved",
  ISSUED: "Issued",
  TRANSFUSED: "Transfused",
  CANCELLED: "Cancelled",
} as const
