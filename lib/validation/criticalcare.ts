import { z } from "zod"

const cuid = z.string().min(20, "Pick a record").max(40)
const text = (max: number) => z.string().trim().max(max)
const requiredText = (min: number, max: number, message: string) =>
  z.string().trim().min(min, message).max(max)

export const TRIAGE_LEVEL_VALUES = [
  "RESUSCITATION",
  "EMERGENT",
  "URGENT",
  "LESS_URGENT",
  "NON_URGENT",
] as const

export const ARRIVAL_MODES = ["WALK_IN", "AMBULANCE", "POLICE", "TRANSFER", "OTHER"] as const

export const ARRIVAL_MODE_LABELS: Record<(typeof ARRIVAL_MODES)[number], string> = {
  WALK_IN: "Walk-in",
  AMBULANCE: "Ambulance",
  POLICE: "Police / medicolegal",
  TRANSFER: "Transfer in",
  OTHER: "Other",
}

export const ER_STATUSES = [
  "WAITING",
  "TRIAGED",
  "IN_TREATMENT",
  "OBSERVATION",
  "DISPOSED",
  "LEFT_WITHOUT_BEING_SEEN",
] as const

export const ER_STATUS_LABELS: Record<(typeof ER_STATUSES)[number], string> = {
  WAITING: "Waiting",
  TRIAGED: "Triaged",
  IN_TREATMENT: "In treatment",
  OBSERVATION: "In observation",
  DISPOSED: "Disposed",
  LEFT_WITHOUT_BEING_SEEN: "Left without being seen",
}

export const ER_DISPOSITIONS = [
  "ADMITTED",
  "DISCHARGED",
  "TRANSFERRED",
  "DECEASED",
  "LEFT_AGAINST_ADVICE",
] as const

export const ER_DISPOSITION_LABELS: Record<(typeof ER_DISPOSITIONS)[number], string> = {
  ADMITTED: "Admitted",
  DISCHARGED: "Discharged",
  TRANSFERRED: "Transferred out",
  DECEASED: "Deceased",
  LEFT_AGAINST_ADVICE: "Left against advice",
}

export const registrationSchema = z.object({
  patientId: cuid,
  chiefComplaint: requiredText(3, 500, "Record what the patient came in with"),
  arrivalMode: z.enum(ARRIVAL_MODES).default("WALK_IN"),
  arrivalNote: text(1000).optional().nullable(),
  isMlc: z.boolean().default(false),
  mlcNumber: text(40).optional().nullable(),
  policeStation: text(120).optional().nullable(),
  /** Triage straight away when the nurse registers a walk-in at the desk. */
  triageLevel: z.enum(TRIAGE_LEVEL_VALUES).optional().nullable(),
  bayId: cuid.optional().nullable(),
})

export const triageSchema = z.object({
  visitId: cuid,
  level: z.enum(TRIAGE_LEVEL_VALUES),
  note: text(1000).optional().nullable(),
  /** Vitals taken during triage; any field may be omitted. */
  respRate: z.coerce.number().int().min(0).max(120).optional().nullable(),
  spo2: z.coerce.number().int().min(0).max(100).optional().nullable(),
  systolic: z.coerce.number().int().min(0).max(300).optional().nullable(),
  diastolic: z.coerce.number().int().min(0).max(200).optional().nullable(),
  pulse: z.coerce.number().int().min(0).max(300).optional().nullable(),
  temperatureC: z.coerce.number().min(25).max(45).optional().nullable(),
  bayId: cuid.optional().nullable(),
})

export const erStatusSchema = z.object({
  visitId: cuid,
  status: z.enum(["IN_TREATMENT", "OBSERVATION"]),
  attendingId: cuid.optional().nullable(),
})

export const erDispositionSchema = z.object({
  visitId: cuid,
  disposition: z.enum(ER_DISPOSITIONS),
  note: text(1000).optional().nullable(),
  /** An admission id when the disposition is ADMITTED and one already exists. */
  admissionId: cuid.optional().nullable(),
})

export const erLeaveSchema = z.object({
  visitId: cuid,
  reason: text(300).optional().nullable(),
})

/** A bare reference to one surgical case — used by start/complete. */
export const surgeryIdSchema = z.object({ caseId: cuid })

// ─── ICU ────────────────────────────────────────────────────────────────────

export const CRITICAL_CARE_LEVELS = ["ICU", "HDU", "CCU", "NICU", "PICU"] as const

export const startCriticalCareSchema = z.object({
  admissionId: cuid,
  bedId: cuid.optional().nullable(),
  level: z.enum(CRITICAL_CARE_LEVELS).default("ICU"),
  reason: requiredText(3, 500, "Say why the patient needs critical care"),
  dailyCharge: z.coerce.number().min(0).max(1_000_000).default(0),
  ventilated: z.boolean().default(false),
})

export const endCriticalCareSchema = z.object({
  stayId: cuid,
  note: text(500).optional().nullable(),
})

export const icuObservationSchema = z.object({
  stayId: cuid,
  temperatureC: z.coerce.number().min(25).max(45).optional().nullable(),
  pulse: z.coerce.number().int().min(0).max(300).optional().nullable(),
  respRate: z.coerce.number().int().min(0).max(120).optional().nullable(),
  systolic: z.coerce.number().int().min(0).max(300).optional().nullable(),
  diastolic: z.coerce.number().int().min(0).max(200).optional().nullable(),
  spo2: z.coerce.number().int().min(0).max(100).optional().nullable(),
  cvp: z.coerce.number().int().min(0).max(60).optional().nullable(),
  urineOutputMl: z.coerce.number().int().min(0).max(10_000).optional().nullable(),
  gcsEye: z.coerce.number().int().min(1).max(4).optional().nullable(),
  gcsVerbal: z.coerce.number().int().min(1).max(5).optional().nullable(),
  gcsMotor: z.coerce.number().int().min(1).max(6).optional().nullable(),
  rassScore: z.coerce.number().int().min(-5).max(4).optional().nullable(),
  ventMode: z
    .enum(["ROOM_AIR", "NASAL_CANNULA", "FACE_MASK", "HFNC", "NIV", "INVASIVE"])
    .optional()
    .nullable(),
  fio2: z.coerce.number().int().min(21).max(100).optional().nullable(),
  peep: z.coerce.number().int().min(0).max(30).optional().nullable(),
  tidalVolume: z.coerce.number().int().min(0).max(1500).optional().nullable(),
  ventRate: z.coerce.number().int().min(0).max(80).optional().nullable(),
  glucose: z.coerce.number().int().min(0).max(1000).optional().nullable(),
  painScore: z.coerce.number().int().min(0).max(10).optional().nullable(),
  notes: text(1000).optional().nullable(),
})

// ─── Operation theatre ──────────────────────────────────────────────────────

export const THEATRE_TYPES = [
  "GENERAL",
  "ORTHOPAEDIC",
  "CARDIAC",
  "NEURO",
  "OBSTETRIC",
  "MINOR",
  "DAYCARE",
] as const

export const theatreSchema = z.object({
  id: cuid.optional().nullable(),
  code: requiredText(2, 20, "Give the theatre a code"),
  name: requiredText(2, 80, "Give the theatre a name"),
  type: z.enum(THEATRE_TYPES).default("GENERAL"),
  status: z.enum(["AVAILABLE", "IN_USE", "CLEANING", "OUT_OF_SERVICE"]).default("AVAILABLE"),
  floor: text(20).optional().nullable(),
  isActive: z.boolean().default(true),
})

export const surgerySchema = z.object({
  patientId: cuid,
  procedureName: requiredText(3, 200, "Name the procedure"),
  procedureCode: text(30).optional().nullable(),
  site: text(60).optional().nullable(),
  urgency: z.enum(["ELECTIVE", "URGENT", "EMERGENCY"]).default("ELECTIVE"),
  theatreId: cuid.optional().nullable(),
  plannedStartISO: z.string().min(8, "Pick a start time"),
  estimatedMinutes: z.coerce.number().int().min(5).max(1440).default(60),
  encounterId: cuid.optional().nullable(),
  admissionId: cuid.optional().nullable(),
  surgeonId: cuid.optional().nullable(),
  anaesthetistId: cuid.optional().nullable(),
  scrubNurseId: cuid.optional().nullable(),
  circulatingNurseId: cuid.optional().nullable(),
  anaesthesiaType: z
    .enum(["GENERAL", "SPINAL", "EPIDURAL", "REGIONAL_BLOCK", "LOCAL", "SEDATION", "NONE"])
    .optional()
    .nullable(),
  asaGrade: z.enum(["ASA_1", "ASA_2", "ASA_3", "ASA_4", "ASA_5", "ASA_6"]).optional().nullable(),
  bloodReservedUnits: z.coerce.number().int().min(0).max(30).default(0),
  notes: text(1000).optional().nullable(),
  /** Theatre conflicts are refused unless the surgeon explicitly overrides. */
  allowConflict: z.boolean().default(false),
})

export const rescheduleSurgerySchema = z.object({
  caseId: cuid,
  plannedStartISO: z.string().min(8),
  estimatedMinutes: z.coerce.number().int().min(5).max(1440).optional(),
  theatreId: cuid.optional().nullable(),
  allowConflict: z.boolean().default(false),
})

export const preOpSchema = z.object({
  caseId: cuid,
  consentSigned: z.boolean().default(false),
  consentBy: text(120).optional().nullable(),
  npoSinceISO: z.string().optional().nullable(),
  allergiesChecked: z.boolean().default(false),
  siteMarked: z.boolean().default(false),
  bloodArranged: z.boolean().default(false),
  investigationsReviewed: z.boolean().default(false),
  pacDone: z.boolean().default(false),
  asaGrade: z.enum(["ASA_1", "ASA_2", "ASA_3", "ASA_4", "ASA_5", "ASA_6"]).optional().nullable(),
  airwayAssessment: text(200).optional().nullable(),
  notes: text(1000).optional().nullable(),
})

export const intraOpSchema = z.object({
  caseId: cuid,
  anaesthesiaStartISO: z.string().optional().nullable(),
  surgeryStartISO: z.string().optional().nullable(),
  surgeryEndISO: z.string().optional().nullable(),
  anaesthesiaEndISO: z.string().optional().nullable(),
  procedurePerformed: requiredText(3, 2000, "Record what was actually done"),
  findings: text(2000).optional().nullable(),
  complications: text(1000).optional().nullable(),
  bloodLossMl: z.coerce.number().int().min(0).max(20_000).optional().nullable(),
  urineOutputMl: z.coerce.number().int().min(0).max(20_000).optional().nullable(),
  specimens: text(500).optional().nullable(),
  countsCorrect: z.boolean().default(true),
  drains: text(200).optional().nullable(),
  implants: text(500).optional().nullable(),
  notes: text(2000).optional().nullable(),
})

export const postOpSchema = z.object({
  caseId: cuid,
  destination: z.enum(["WARD", "HDU", "ICU", "DAYCARE", "DISCHARGE_HOME"]).default("WARD"),
  aldreteScore: z.coerce.number().int().min(0).max(10).optional().nullable(),
  painScore: z.coerce.number().int().min(0).max(10).optional().nullable(),
  recoveryMinutes: z.coerce.number().int().min(0).max(1440).optional().nullable(),
  handoverToId: cuid.optional().nullable(),
  notes: text(1000).optional().nullable(),
})

export const cancelSurgerySchema = z.object({
  caseId: cuid,
  reason: requiredText(5, 500, "Say why the case is being cancelled"),
})

// ─── Nursing ────────────────────────────────────────────────────────────────

export const marScheduleSchema = z.object({
  admissionId: cuid,
  /** How many days of doses to lay down, starting today. */
  days: z.coerce.number().int().min(1).max(7).default(1),
})

export const marChartSchema = z.object({
  administrationId: cuid,
  status: z.enum(["GIVEN", "HELD", "REFUSED", "MISSED"]),
  reason: text(300).optional().nullable(),
  batchNo: text(40).optional().nullable(),
  /** Required for controlled drugs — a second nurse must sign. */
  witnessId: cuid.optional().nullable(),
})

export const intakeOutputSchema = z.object({
  patientId: cuid,
  admissionId: cuid.optional().nullable(),
  type: z.enum(["INTAKE", "OUTPUT"]),
  category: requiredText(2, 60, "Say what was given or lost"),
  volumeMl: z.coerce.number().int().min(1).max(20_000),
  recordedAtISO: z.string().optional().nullable(),
  notes: text(300).optional().nullable(),
})

export const handoverSchema = z.object({
  wardId: cuid.optional().nullable(),
  shift: z.enum(["MORNING", "EVENING", "NIGHT"]),
  toUserId: cuid.optional().nullable(),
  summary: requiredText(10, 4000, "Write the handover"),
  sickPatients: text(2000).optional().nullable(),
  pendingTasks: text(2000).optional().nullable(),
  bedStatusNote: text(300).optional().nullable(),
})

export const intakeOutputIdSchema = z.object({ entryId: cuid })

export const handoverAckSchema = z.object({
  handoverId: cuid,
})
