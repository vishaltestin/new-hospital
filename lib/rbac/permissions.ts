/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Permission catalogue — the single source of truth for every capability in
 * the system. Rows in the `Permission` table are synced from this file at
 * seed/migration time, so a permission can never exist in the database without
 * existing in code (and vice versa).
 *
 * Key format:  `resource:action`   e.g. `patient:read`, `billing:approve`
 * ─────────────────────────────────────────────────────────────────────────────
 */

export type PermissionGroup =
  | "General"
  | "Patients & Clinical"
  | "Inpatient & Critical Care"
  | "Diagnostics"
  | "Therapeutics"
  | "Revenue Cycle"
  | "Operations"
  | "Workforce"
  | "Administration"

interface ResourceDef {
  label: string
  group: PermissionGroup
  actions: readonly ActionDef[]
}

interface ActionDef {
  /** Permission key suffix. */
  action: string
  label: string
  /** Sensitive permissions are highlighted in the UI and flagged in audit logs. */
  sensitive?: boolean
}

const RESOURCES = {
  // ─── General ──────────────────────────────────────────────────────────────
  dashboard: {
    label: "Dashboard",
    group: "General",
    actions: [
      { action: "view", label: "View dashboards" },
      { action: "clinical", label: "View clinical dashboard" },
      { action: "financial", label: "View financial dashboard" },
    ],
  },
  report: {
    label: "Reports",
    group: "General",
    actions: [
      { action: "view", label: "View reports" },
      { action: "export", label: "Export reports", sensitive: true },
    ],
  },
  analytics: {
    label: "Analytics",
    group: "General",
    actions: [{ action: "view", label: "View analytics" }],
  },

  // ─── Patients & clinical ──────────────────────────────────────────────────
  patient: {
    label: "Patients",
    group: "Patients & Clinical",
    actions: [
      { action: "read", label: "View patients" },
      { action: "create", label: "Register patients" },
      { action: "update", label: "Edit patient records" },
      { action: "delete", label: "Delete patient records", sensitive: true },
      { action: "export", label: "Export patient data", sensitive: true },
      { action: "merge", label: "Merge duplicate records", sensitive: true },
    ],
  },
  appointment: {
    label: "Appointments",
    group: "Patients & Clinical",
    actions: [
      { action: "read", label: "View appointments" },
      { action: "create", label: "Book appointments" },
      { action: "update", label: "Reschedule appointments" },
      { action: "cancel", label: "Cancel appointments" },
    ],
  },
  opd: {
    label: "OPD",
    group: "Patients & Clinical",
    actions: [
      { action: "read", label: "View OPD queue" },
      { action: "manage", label: "Manage OPD queue" },
      { action: "consult", label: "Record consultations" },
    ],
  },
  emr: {
    label: "Medical Records",
    group: "Patients & Clinical",
    actions: [
      { action: "read", label: "View medical records" },
      { action: "create", label: "Write clinical notes" },
      { action: "update", label: "Amend clinical notes" },
      { action: "sign", label: "Sign & lock records", sensitive: true },
      {
        action: "read-psych",
        label: "Access restricted records",
        sensitive: true,
      },
    ],
  },
  doctor: {
    label: "Doctors",
    group: "Patients & Clinical",
    actions: [
      { action: "read", label: "View doctors" },
      { action: "manage", label: "Manage doctor profiles & schedules" },
    ],
  },
  portal: {
    label: "Patient Portal",
    group: "Patients & Clinical",
    actions: [
      { action: "access", label: "Access patient portal" },
      { action: "manage", label: "Manage portal access" },
    ],
  },

  // ─── Inpatient & critical care ────────────────────────────────────────────
  ipd: {
    label: "IPD",
    group: "Inpatient & Critical Care",
    actions: [
      { action: "read", label: "View admissions" },
      { action: "admit", label: "Admit patients" },
      { action: "transfer", label: "Transfer patients" },
      { action: "discharge", label: "Discharge patients" },
    ],
  },
  ward: {
    label: "Wards",
    group: "Inpatient & Critical Care",
    actions: [
      { action: "read", label: "View wards" },
      { action: "manage", label: "Manage wards" },
    ],
  },
  bed: {
    label: "Beds",
    group: "Inpatient & Critical Care",
    actions: [
      { action: "read", label: "View bed board" },
      { action: "assign", label: "Assign beds" },
      { action: "release", label: "Release beds" },
    ],
  },
  nursing: {
    label: "Nursing",
    group: "Inpatient & Critical Care",
    actions: [
      { action: "read", label: "View nursing charts" },
      { action: "record", label: "Record observations & medication" },
      { action: "handover", label: "Complete shift handover" },
    ],
  },
  emergency: {
    label: "Emergency",
    group: "Inpatient & Critical Care",
    actions: [
      { action: "read", label: "View emergency board" },
      { action: "register", label: "Register emergency cases" },
      { action: "triage", label: "Triage patients" },
    ],
  },
  icu: {
    label: "ICU",
    group: "Inpatient & Critical Care",
    actions: [
      { action: "read", label: "View ICU board" },
      { action: "manage", label: "Manage ICU care" },
    ],
  },
  ot: {
    label: "Operation Theatre",
    group: "Inpatient & Critical Care",
    actions: [
      { action: "read", label: "View OT schedule" },
      { action: "schedule", label: "Schedule surgeries" },
      { action: "manage", label: "Manage OT notes & teams" },
    ],
  },

  // ─── Diagnostics ──────────────────────────────────────────────────────────
  lab: {
    label: "Laboratory",
    group: "Diagnostics",
    actions: [
      { action: "read", label: "View lab orders & results" },
      { action: "order", label: "Create lab orders" },
      { action: "collect", label: "Collect samples" },
      { action: "result", label: "Enter results" },
      { action: "verify", label: "Verify & release results", sensitive: true },
    ],
  },
  radiology: {
    label: "Radiology",
    group: "Diagnostics",
    actions: [
      { action: "read", label: "View imaging orders" },
      { action: "order", label: "Create imaging orders" },
      { action: "perform", label: "Perform studies" },
      { action: "report", label: "Write radiology reports", sensitive: true },
    ],
  },
  bloodbank: {
    label: "Blood Bank",
    group: "Diagnostics",
    actions: [
      { action: "read", label: "View blood bank" },
      { action: "donor", label: "Register donors" },
      { action: "unit", label: "Manage blood units" },
      { action: "crossmatch", label: "Crossmatch units", sensitive: true },
      { action: "issue", label: "Issue blood products", sensitive: true },
    ],
  },

  // ─── Therapeutics ─────────────────────────────────────────────────────────
  pharmacy: {
    label: "Pharmacy",
    group: "Therapeutics",
    actions: [
      { action: "read", label: "View pharmacy" },
      { action: "dispense", label: "Dispense medication" },
      { action: "stock", label: "Manage pharmacy stock" },
      { action: "return", label: "Process returns" },
      {
        action: "controlled",
        label: "Handle controlled substances",
        sensitive: true,
      },
    ],
  },
  prescription: {
    label: "Prescriptions",
    group: "Therapeutics",
    actions: [
      { action: "read", label: "View prescriptions" },
      { action: "create", label: "Write prescriptions" },
      { action: "verify", label: "Verify prescriptions" },
    ],
  },

  // ─── Revenue cycle ────────────────────────────────────────────────────────
  billing: {
    label: "Billing",
    group: "Revenue Cycle",
    actions: [
      { action: "read", label: "View invoices" },
      { action: "create", label: "Create invoices" },
      { action: "update", label: "Edit invoices" },
      { action: "discount", label: "Apply discounts", sensitive: true },
      {
        action: "approve",
        label: "Approve invoices & refunds",
        sensitive: true,
      },
      { action: "void", label: "Void invoices", sensitive: true },
    ],
  },
  payment: {
    label: "Payments",
    group: "Revenue Cycle",
    actions: [
      { action: "read", label: "View payments" },
      { action: "record", label: "Record payments" },
      { action: "refund", label: "Issue refunds", sensitive: true },
    ],
  },
  insurance: {
    label: "Insurance & TPA",
    group: "Revenue Cycle",
    actions: [
      { action: "read", label: "View claims" },
      { action: "create", label: "Create claims" },
      { action: "claim", label: "Submit claims" },
      { action: "approve", label: "Approve settlements", sensitive: true },
    ],
  },
  package: {
    label: "Packages & Tariffs",
    group: "Revenue Cycle",
    actions: [
      { action: "read", label: "View price lists" },
      { action: "manage", label: "Manage price lists & packages" },
    ],
  },

  // ─── Operations ───────────────────────────────────────────────────────────
  inventory: {
    label: "Inventory",
    group: "Operations",
    actions: [
      { action: "read", label: "View stock" },
      { action: "manage", label: "Manage stock" },
      { action: "issue", label: "Issue stock" },
    ],
  },
  procurement: {
    label: "Procurement",
    group: "Operations",
    actions: [
      { action: "read", label: "View procurement" },
      { action: "request", label: "Raise purchase requests" },
      { action: "approve", label: "Approve purchases", sensitive: true },
      { action: "receive", label: "Receive goods (GRN)" },
    ],
  },
  housekeeping: {
    label: "Housekeeping",
    group: "Operations",
    actions: [
      { action: "read", label: "View housekeeping tasks" },
      { action: "manage", label: "Manage housekeeping" },
    ],
  },
  maintenance: {
    label: "Maintenance",
    group: "Operations",
    actions: [
      { action: "read", label: "View maintenance requests" },
      { action: "manage", label: "Manage maintenance & assets" },
    ],
  },
  ambulance: {
    label: "Ambulance",
    group: "Operations",
    actions: [
      { action: "read", label: "View fleet" },
      { action: "dispatch", label: "Dispatch ambulances" },
      { action: "manage", label: "Manage fleet" },
    ],
  },

  // ─── Workforce ────────────────────────────────────────────────────────────
  hr: {
    label: "Human Resources",
    group: "Workforce",
    actions: [
      { action: "read", label: "View staff records" },
      { action: "manage", label: "Manage staff & rosters" },
      { action: "leave", label: "Approve leave", sensitive: true },
    ],
  },
  payroll: {
    label: "Payroll",
    group: "Workforce",
    actions: [
      { action: "read", label: "View payroll" },
      { action: "process", label: "Process payroll" },
      { action: "approve", label: "Approve payroll", sensitive: true },
    ],
  },

  // ─── Administration ───────────────────────────────────────────────────────
  user: {
    label: "Users",
    group: "Administration",
    actions: [
      { action: "read", label: "View users" },
      { action: "create", label: "Invite users" },
      { action: "update", label: "Edit users" },
      { action: "delete", label: "Deactivate users", sensitive: true },
      { action: "reset", label: "Reset passwords & MFA", sensitive: true },
    ],
  },
  role: {
    label: "Roles & Permissions",
    group: "Administration",
    actions: [
      { action: "read", label: "View roles" },
      { action: "create", label: "Create roles" },
      { action: "update", label: "Edit roles & permissions", sensitive: true },
      { action: "delete", label: "Delete roles", sensitive: true },
      { action: "assign", label: "Assign roles to users", sensitive: true },
    ],
  },
  department: {
    label: "Departments",
    group: "Administration",
    actions: [
      { action: "read", label: "View departments" },
      { action: "manage", label: "Manage departments" },
    ],
  },
  facility: {
    label: "Facilities",
    group: "Administration",
    actions: [
      { action: "read", label: "View facilities" },
      { action: "manage", label: "Manage facilities" },
    ],
  },
  setting: {
    label: "System Settings",
    group: "Administration",
    actions: [
      { action: "read", label: "View settings" },
      { action: "update", label: "Change settings", sensitive: true },
    ],
  },
  audit: {
    label: "Audit Trail",
    group: "Administration",
    actions: [
      { action: "read", label: "View audit trail" },
      { action: "export", label: "Export audit trail", sensitive: true },
    ],
  },
  notification: {
    label: "Notifications",
    group: "Administration",
    actions: [
      { action: "read", label: "View notifications" },
      { action: "manage", label: "Manage notification templates" },
    ],
  },
  integration: {
    label: "Integrations",
    group: "Administration",
    actions: [
      { action: "read", label: "View integrations" },
      { action: "manage", label: "Configure integrations", sensitive: true },
    ],
  },
} as const satisfies Record<string, ResourceDef>

export type Resource = keyof typeof RESOURCES

export interface PermissionDef {
  key: string
  resource: string
  action: string
  group: PermissionGroup
  label: string
  description: string
  isSensitive: boolean
  sortOrder: number
}

function buildCatalogue(): PermissionDef[] {
  const catalogue: PermissionDef[] = []
  let sortOrder = 0

  for (const [resource, def] of Object.entries(RESOURCES)) {
    for (const action of def.actions) {
      sortOrder += 1
      catalogue.push({
        key: `${resource}:${action.action}`,
        resource,
        action: action.action,
        group: def.group,
        label: action.label,
        description: `${action.label} — ${def.label}`,
        isSensitive: "sensitive" in action ? Boolean(action.sensitive) : false,
        sortOrder,
      })
    }
  }

  return catalogue
}

export const PERMISSION_CATALOGUE: PermissionDef[] = buildCatalogue()

export const PERMISSION_KEYS = PERMISSION_CATALOGUE.map(
  (permission) => permission.key
)

/** Permission groups in display order, with their permissions. */
export const PERMISSION_GROUPS = PERMISSION_CATALOGUE.reduce(
  (groups, permission) => {
    const existing = groups.find((group) => group.name === permission.group)
    if (existing) {
      existing.permissions.push(permission)
    } else {
      groups.push({ name: permission.group, permissions: [permission] })
    }
    return groups
  },
  [] as { name: PermissionGroup; permissions: PermissionDef[] }[]
)

/**
 * Expands wildcard patterns used by role definitions:
 *   `*`            → every permission
 *   `patient:*`    → every patient permission
 */
export function expandPermissionPatterns(
  patterns: readonly string[]
): string[] {
  const expanded = new Set<string>()

  for (const pattern of patterns) {
    if (pattern === "*") {
      PERMISSION_KEYS.forEach((key) => expanded.add(key))
      continue
    }

    if (pattern.endsWith(":*")) {
      const resource = pattern.slice(0, -2)
      PERMISSION_CATALOGUE.filter(
        (permission) => permission.resource === resource
      ).forEach((permission) => expanded.add(permission.key))
      continue
    }

    if (!PERMISSION_KEYS.includes(pattern)) {
      throw new Error(
        `Unknown permission pattern "${pattern}" in role definition`
      )
    }

    expanded.add(pattern)
  }

  return [...expanded]
}

export function isPermissionKey(key: string): boolean {
  return PERMISSION_KEYS.includes(key)
}
