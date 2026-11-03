import {
  Activity,
  Ambulance,
  Banknote,
  CalendarCheck2,
  CalendarClock,
  BarChart3,
  BedDouble,
  Bell,
  FileSpreadsheet,
  Plug,
  Building2,
  CalendarDays,
  ClipboardList,
  CreditCard,
  Droplets,
  FlaskConical,
  HeartPulse,
  LayoutDashboard,
  Package,
  Pill,
  Receipt,
  ScanLine,
  Scissors,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Siren,
  Sparkles,
  Stethoscope,
  UserCog,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react"

export interface NavItem {
  title: string
  href: string
  icon: LucideIcon
  /** Permission required to see the entry. */
  permission?: string
  /** `live` renders a link; `soon` renders a disabled row with its milestone. */
  status: "live" | "soon"
  phase?: number
  badge?: string
}

export interface NavSection {
  label: string
  items: NavItem[]
}

/**
 * Module registry. The sidebar, the command palette and (later) the dashboard
 * widget resolver all read from here, so a module is declared once.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    label: "Overview",
    items: [
      {
        title: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
        status: "live",
      },
      {
        title: "Analytics",
        href: "/analytics",
        icon: BarChart3,
        permission: "analytics:view",
        status: "live",
      },
      {
        title: "Reports",
        href: "/reports",
        icon: FileSpreadsheet,
        permission: "report:view",
        status: "live",
      },
    ],
  },
  {
    label: "Front Office",
    items: [
      {
        title: "Patients",
        href: "/patients",
        icon: Users,
        permission: "patient:read",
        status: "live",
      },
      {
        title: "Appointments",
        href: "/appointments",
        icon: CalendarDays,
        permission: "appointment:read",
        status: "live",
      },
      {
        title: "OPD Queue",
        href: "/opd",
        icon: ClipboardList,
        permission: "opd:read",
        status: "live",
      },
      {
        title: "Emergency",
        href: "/emergency",
        icon: Siren,
        permission: "emergency:read",
        status: "live",
      },
    ],
  },
  {
    label: "Clinical",
    items: [
      {
        title: "Admissions (IPD)",
        href: "/ipd",
        icon: BedDouble,
        permission: "ipd:read",
        status: "live",
      },
      {
        title: "Medical Records",
        href: "/emr",
        icon: Stethoscope,
        permission: "emr:read",
        status: "live",
      },
      {
        title: "Nursing",
        href: "/nursing",
        icon: HeartPulse,
        permission: "nursing:read",
        status: "live",
      },
      {
        title: "ICU",
        href: "/icu",
        icon: Activity,
        permission: "icu:read",
        status: "live",
      },
      {
        title: "Operation Theatre",
        href: "/ot",
        icon: Scissors,
        permission: "ot:read",
        status: "live",
      },
      {
        title: "Doctors",
        href: "/doctors",
        icon: UserCog,
        permission: "doctor:read",
        status: "live",
      },
    ],
  },
  {
    label: "Diagnostics",
    items: [
      {
        title: "Laboratory",
        href: "/lab",
        icon: FlaskConical,
        permission: "lab:read",
        status: "live",
      },
      {
        title: "Radiology",
        href: "/radiology",
        icon: ScanLine,
        permission: "radiology:read",
        status: "live",
      },
      {
        title: "Blood Bank",
        href: "/blood-bank",
        icon: Droplets,
        permission: "bloodbank:read",
        status: "live",
      },
    ],
  },
  {
    label: "Therapeutics",
    items: [
      {
        title: "Pharmacy",
        href: "/pharmacy",
        icon: Pill,
        permission: "pharmacy:read",
        status: "live",
      },
    ],
  },
  {
    label: "Revenue",
    items: [
      {
        title: "Billing",
        href: "/billing",
        icon: Receipt,
        permission: "billing:read",
        status: "live",
      },
      {
        title: "Unbilled charges",
        href: "/billing/charges",
        icon: CreditCard,
        permission: "billing:read",
        status: "live",
      },
      {
        title: "Insurance & TPA",
        href: "/insurance",
        icon: ShieldCheck,
        permission: "insurance:read",
        status: "live",
      },
      {
        title: "Tariffs",
        href: "/billing/tariffs",
        icon: ScrollText,
        permission: "package:read",
        status: "live",
      },
      {
        title: "Packages",
        href: "/billing/packages",
        icon: Wallet,
        permission: "package:read",
        status: "live",
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        title: "Wards & Beds",
        href: "/ipd/wards",
        icon: BedDouble,
        permission: "ward:read",
        status: "live",
      },
      {
        title: "Inventory",
        href: "/inventory",
        icon: Package,
        permission: "inventory:read",
        status: "live",
      },
      {
        title: "Procurement",
        href: "/procurement",
        icon: ShoppingCart,
        permission: "procurement:read",
        status: "live",
      },
      {
        title: "Housekeeping",
        href: "/housekeeping",
        icon: Sparkles,
        permission: "housekeeping:read",
        status: "live",
      },
      {
        title: "Maintenance",
        href: "/maintenance",
        icon: Wrench,
        permission: "maintenance:read",
        status: "live",
      },
      {
        title: "Ambulance",
        href: "/ambulance",
        icon: Ambulance,
        permission: "ambulance:read",
        status: "live",
      },
    ],
  },
  {
    label: "Workforce",
    items: [
      {
        title: "Staff",
        href: "/hr",
        icon: Users,
        permission: "hr:read",
        status: "live",
      },
      {
        title: "Duty Roster",
        href: "/hr/roster",
        icon: CalendarDays,
        permission: "hr:read",
        status: "live",
      },
      {
        title: "Attendance",
        href: "/hr/attendance",
        icon: CalendarCheck2,
        permission: "hr:read",
        status: "live",
      },
      {
        title: "Leave",
        href: "/hr/leave",
        icon: CalendarClock,
        permission: "hr:read",
        status: "live",
      },
      {
        title: "Payroll",
        href: "/payroll",
        icon: Banknote,
        permission: "payroll:read",
        status: "live",
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        title: "Users",
        href: "/admin/users",
        icon: Users,
        permission: "user:read",
        status: "live",
      },
      {
        title: "Roles & Permissions",
        href: "/admin/roles",
        icon: ShieldCheck,
        permission: "role:read",
        status: "live",
      },
      {
        title: "Departments",
        href: "/admin/departments",
        icon: Building2,
        permission: "department:read",
        status: "live",
      },
      {
        title: "Audit Trail",
        href: "/admin/audit",
        icon: ScrollText,
        permission: "audit:read",
        status: "live",
      },
      {
        title: "Notifications",
        href: "/notifications",
        icon: Bell,
        permission: "notification:read",
        status: "live",
      },
      {
        title: "Integrations",
        href: "/admin/integrations",
        icon: Plug,
        permission: "integration:read",
        status: "live",
      },
      {
        title: "Settings",
        href: "/admin/settings",
        icon: Settings,
        permission: "setting:read",
        status: "live",
      },
    ],
  },
]

export function visibleSections(
  canAccess: (permission?: string) => boolean
): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => canAccess(item.permission)),
  })).filter((section) => section.items.length > 0)
}
