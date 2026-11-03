import { z } from "zod"

const cuid = z.string().min(20, "Pick a record").max(40)
const text = (max: number) => z.string().trim().max(max)
const requiredText = (min: number, max: number, message: string) =>
  z.string().trim().min(min, message).max(max)

const PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const

export const STORE_ITEM_CATEGORIES = [
  "SURGICAL",
  "CONSUMABLE",
  "LINEN",
  "STATIONERY",
  "HOUSEKEEPING",
  "ENGINEERING",
  "IMPLANT",
  "KITCHEN",
  "OTHER",
] as const

export const STORE_ITEM_CATEGORY_LABELS: Record<(typeof STORE_ITEM_CATEGORIES)[number], string> = {
  SURGICAL: "Surgicals",
  CONSUMABLE: "Consumables",
  LINEN: "Linen",
  STATIONERY: "Stationery",
  HOUSEKEEPING: "Housekeeping",
  ENGINEERING: "Engineering",
  IMPLANT: "Implants",
  KITCHEN: "Kitchen",
  OTHER: "Other",
}

// ─── Stores ─────────────────────────────────────────────────────────────────

export const storeItemSchema = z.object({
  id: cuid.optional().nullable(),
  code: requiredText(2, 30, "Give the item a code"),
  name: requiredText(2, 120, "Give the item a name"),
  category: z.enum(STORE_ITEM_CATEGORIES).default("CONSUMABLE"),
  unit: requiredText(1, 20, "What is the base unit"),
  packSize: z.coerce.number().int().min(1).max(1000).default(1),
  reorderLevel: z.coerce.number().int().min(0).max(1_000_000).default(0),
  unitCost: z.coerce.number().min(0).max(10_000_000).default(0),
  gstRate: z.coerce.number().min(0).max(28).default(12),
  hsnCode: text(20).optional().nullable(),
  isActive: z.boolean().default(true),
  notes: text(500).optional().nullable(),
})

export const storeLocationSchema = z.object({
  id: cuid.optional().nullable(),
  code: requiredText(2, 20, "Give the store a code"),
  name: requiredText(2, 80, "Give the store a name"),
  wardId: cuid.optional().nullable(),
  isActive: z.boolean().default(true),
})

export const stockMovementSchema = z
  .object({
    itemId: cuid,
    locationId: cuid,
    type: z.enum(["RECEIPT", "ISSUE", "RETURN", "ADJUSTMENT", "WASTAGE"]),
    /** A physical count is an absolute quantity, so it may legitimately be zero. */
    quantity: z.coerce.number().int().min(0).max(1_000_000),
    unitCost: z.coerce.number().min(0).max(10_000_000).default(0),
    notes: text(500).optional().nullable(),
  })
  .refine((value) => value.type === "ADJUSTMENT" || value.quantity > 0, {
    message: "Enter how many units to move",
    path: ["quantity"],
  })

export const issueSchema = z.object({
  locationId: cuid,
  wardId: cuid.optional().nullable(),
  departmentId: cuid.optional().nullable(),
  notes: text(500).optional().nullable(),
  lines: z
    .array(
      z.object({
        itemId: cuid,
        quantity: z.coerce.number().int().min(1).max(100_000),
      })
    )
    .min(1, "Add at least one item"),
})

// ─── Procurement ────────────────────────────────────────────────────────────

export const vendorSchema = z.object({
  id: cuid.optional().nullable(),
  code: requiredText(2, 20, "Give the vendor a code"),
  name: requiredText(2, 120, "Give the vendor a name"),
  category: z.enum(STORE_ITEM_CATEGORIES).default("OTHER"),
  contactName: text(120).optional().nullable(),
  phone: text(20).optional().nullable(),
  email: z.union([z.string().email("Enter a valid email"), z.literal("")]).optional().nullable(),
  address: text(500).optional().nullable(),
  gstin: text(20).optional().nullable(),
  drugLicenceNo: text(30).optional().nullable(),
  paymentTermDays: z.coerce.number().int().min(0).max(365).default(30),
  rating: z.coerce.number().int().min(1).max(5).default(3),
  isActive: z.boolean().default(true),
  notes: text(500).optional().nullable(),
})

export const requisitionSchema = z.object({
  departmentId: cuid.optional().nullable(),
  neededByISO: z.string().optional().nullable(),
  justification: text(1000).optional().nullable(),
  /// A requisition can be raised from the reorder suggestions in one click.
  lines: z
    .array(
      z.object({
        itemId: cuid,
        quantity: z.coerce.number().int().min(1).max(100_000),
        estimatedCost: z.coerce.number().min(0).max(10_000_000).default(0),
      })
    )
    .min(1, "Add at least one item"),
  submit: z.boolean().default(false),
})

export const requisitionDecisionSchema = z.object({
  requisitionId: cuid,
  decision: z.enum(["APPROVE", "REJECT"]),
  note: text(500).optional().nullable(),
})

export const purchaseOrderSchema = z.object({
  vendorId: cuid,
  requisitionId: cuid.optional().nullable(),
  expectedAtISO: z.string().optional().nullable(),
  freightAmount: z.coerce.number().min(0).max(1_000_000).default(0),
  notes: text(1000).optional().nullable(),
  lines: z
    .array(
      z.object({
        itemId: cuid,
        quantity: z.coerce.number().int().min(1).max(100_000),
        unitPrice: z.coerce.number().min(0).max(10_000_000).default(0),
        taxRate: z.coerce.number().min(0).max(28).default(12),
      })
    )
    .min(1, "An order needs at least one line"),
})

export const purchaseOrderActionSchema = z.object({
  orderId: cuid,
  action: z.enum(["APPROVE", "SEND", "CANCEL"]),
  note: text(500).optional().nullable(),
})

export const goodsReceiptSchema = z.object({
  orderId: cuid.optional().nullable(),
  vendorId: cuid,
  locationId: cuid,
  invoiceNo: text(40).optional().nullable(),
  invoiceDateISO: z.string().optional().nullable(),
  invoiceAmount: z.coerce.number().min(0).max(100_000_000).default(0),
  notes: text(1000).optional().nullable(),
  lines: z
    .array(
      z.object({
        itemId: cuid,
        quantity: z.coerce.number().int().min(0).max(100_000),
        unitPrice: z.coerce.number().min(0).max(10_000_000).default(0),
        taxRate: z.coerce.number().min(0).max(28).default(12),
        batchNo: text(40).optional().nullable(),
        expiryISO: z.string().optional().nullable(),
        rejectedQty: z.coerce.number().int().min(0).max(100_000).default(0),
      })
    )
    .min(1, "A receipt needs at least one line"),
})

export const receiptIdSchema = z.object({ receiptId: cuid })

// ─── Housekeeping ───────────────────────────────────────────────────────────

export const HOUSEKEEPING_TYPES = [
  "DISCHARGE_CLEAN",
  "TERMINAL_CLEAN",
  "DAILY_CLEAN",
  "DEEP_CLEAN",
  "LINEN_CHANGE",
  "SPILL",
  "PEST_CONTROL",
] as const

export const HOUSEKEEPING_TYPE_LABELS: Record<(typeof HOUSEKEEPING_TYPES)[number], string> = {
  DISCHARGE_CLEAN: "Discharge clean",
  TERMINAL_CLEAN: "Terminal clean",
  DAILY_CLEAN: "Daily clean",
  DEEP_CLEAN: "Deep clean",
  LINEN_CHANGE: "Linen change",
  SPILL: "Spill response",
  PEST_CONTROL: "Pest control",
}

export const housekeepingTaskSchema = z.object({
  bedId: cuid.optional().nullable(),
  wardId: cuid.optional().nullable(),
  type: z.enum(HOUSEKEEPING_TYPES).default("DISCHARGE_CLEAN"),
  priority: z.enum(PRIORITIES).default("NORMAL"),
  assignedToId: cuid.optional().nullable(),
  notes: text(500).optional().nullable(),
})

export const housekeepingActionSchema = z.object({
  taskId: cuid,
  /** START | DONE | VERIFY | CANCEL */
  action: z.enum(["START", "DONE", "VERIFY", "CANCEL"]),
  assignedToId: cuid.optional().nullable(),
  notes: text(500).optional().nullable(),
})

// ─── Maintenance ────────────────────────────────────────────────────────────

export const MAINTENANCE_KINDS = [
  "CORRECTIVE",
  "PREVENTIVE",
  "CALIBRATION",
  "SAFETY_CHECK",
  "INSTALLATION",
] as const

export const ASSET_CATEGORIES = [
  "EQUIPMENT",
  "BIOMEDICAL",
  "FURNITURE",
  "ELECTRICAL",
  "HVAC",
  "IT",
  "VEHICLE",
  "OTHER",
] as const

export const assetSchema = z.object({
  id: cuid.optional().nullable(),
  code: requiredText(2, 30, "Give the asset a code"),
  name: requiredText(2, 120, "Give the asset a name"),
  category: z.enum(ASSET_CATEGORIES).default("EQUIPMENT"),
  manufacturer: text(80).optional().nullable(),
  model: text(80).optional().nullable(),
  serialNo: text(60).optional().nullable(),
  location: text(120).optional().nullable(),
  wardId: cuid.optional().nullable(),
  purchasedAtISO: z.string().optional().nullable(),
  warrantyUntilISO: z.string().optional().nullable(),
  serviceIntervalMonths: z.coerce.number().int().min(0).max(120).optional().nullable(),
  lastServicedAtISO: z.string().optional().nullable(),
  status: z.enum(["IN_SERVICE", "UNDER_MAINTENANCE", "OUT_OF_SERVICE", "RETIRED"]).default("IN_SERVICE"),
  cost: z.coerce.number().min(0).max(100_000_000).default(0),
  notes: text(1000).optional().nullable(),
})

export const maintenanceRequestSchema = z.object({
  assetId: cuid.optional().nullable(),
  wardId: cuid.optional().nullable(),
  location: text(120).optional().nullable(),
  kind: z.enum(MAINTENANCE_KINDS).default("CORRECTIVE"),
  priority: z.enum(PRIORITIES).default("NORMAL"),
  title: requiredText(3, 160, "Say what is wrong"),
  description: requiredText(5, 2000, "Describe the fault"),
  assignedToId: cuid.optional().nullable(),
})

export const maintenanceActionSchema = z.object({
  requestId: cuid,
  action: z.enum(["TRIAGE", "START", "HOLD", "RESOLVE", "CLOSE", "CANCEL"]),
  assignedToId: cuid.optional().nullable(),
  priority: z.enum(PRIORITIES).optional().nullable(),
  resolution: text(2000).optional().nullable(),
  note: text(500).optional().nullable(),
  cost: z.coerce.number().min(0).max(10_000_000).default(0),
})

// ─── Ambulance ──────────────────────────────────────────────────────────────

export const AMBULANCE_TYPES = ["BLS", "ALS", "CARDIAC", "NEONATAL", "MORTUARY"] as const
export const TRIP_PURPOSES = [
  "EMERGENCY_PICKUP",
  "INTERFACILITY_TRANSFER",
  "DISCHARGE_HOME",
  "DEAD_ON_ARRIVAL",
  "MORTUARY",
  "OTHER",
] as const

export const TRIP_PURPOSE_LABELS: Record<(typeof TRIP_PURPOSES)[number], string> = {
  EMERGENCY_PICKUP: "Emergency pickup",
  INTERFACILITY_TRANSFER: "Inter-facility transfer",
  DISCHARGE_HOME: "Discharge home",
  DEAD_ON_ARRIVAL: "Dead on arrival",
  MORTUARY: "Mortuary transfer",
  OTHER: "Other",
}

export const ambulanceSchema = z.object({
  id: cuid.optional().nullable(),
  registrationNo: requiredText(4, 20, "Enter the registration number"),
  callSign: text(20).optional().nullable(),
  type: z.enum(AMBULANCE_TYPES).default("BLS"),
  model: text(80).optional().nullable(),
  driverName: text(80).optional().nullable(),
  driverPhone: text(20).optional().nullable(),
  paramedicName: text(80).optional().nullable(),
  oxygenOnBoard: z.boolean().default(true),
  ventilator: z.boolean().default(false),
  lastServiceAtISO: z.string().optional().nullable(),
  nextServiceDueISO: z.string().optional().nullable(),
  status: z.enum(["AVAILABLE", "MAINTENANCE", "OFF_ROAD"]).default("AVAILABLE"),
  notes: text(500).optional().nullable(),
})

export const ambulanceTripSchema = z.object({
  ambulanceId: cuid,
  patientId: cuid.optional().nullable(),
  encounterId: cuid.optional().nullable(),
  purpose: z.enum(TRIP_PURPOSES).default("EMERGENCY_PICKUP"),
  priority: z.enum(PRIORITIES).default("NORMAL"),
  pickupAddress: text(300).optional().nullable(),
  dropAddress: text(300).optional().nullable(),
  contactName: text(80).optional().nullable(),
  contactPhone: text(20).optional().nullable(),
  notes: text(500).optional().nullable(),
})

export const tripActionSchema = z.object({
  tripId: cuid,
  action: z.enum(["DISPATCH", "AT_SCENE", "COMPLETE", "CANCEL"]),
  driverId: cuid.optional().nullable(),
  odometerStart: z.coerce.number().int().min(0).max(10_000_000).optional().nullable(),
  odometerEnd: z.coerce.number().int().min(0).max(10_000_000).optional().nullable(),
  fareAmount: z.coerce.number().min(0).max(1_000_000).optional().nullable(),
  notes: text(500).optional().nullable(),
  cancelReason: text(500).optional().nullable(),
})

export const fleetStatusSchema = z.object({
  ambulanceId: cuid,
  status: z.enum(["AVAILABLE", "ON_TRIP", "MAINTENANCE", "OFF_ROAD"]),
})
