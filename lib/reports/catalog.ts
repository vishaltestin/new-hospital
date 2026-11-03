import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import {
  minutesBetween,
  percentage,
  resolveRange,
  round2,
  sum,
  toCsv,
  type DateRange,
} from "@/lib/analytics/rules"

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * The report catalogue.
 *
 * A report is declared once — title, permission, columns and a query — and both
 * the on-screen table and the CSV export render from that single declaration,
 * so the file a finance officer downloads cannot drift from the table they were
 * looking at. Every row is a flat object keyed by the column keys.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export type ReportFormat = "text" | "currency" | "number" | "date" | "datetime" | "percent"

export interface ReportColumn {
  header: string
  key: string
  format?: ReportFormat
}

export type ReportRow = Record<string, string | number | Date | null>

export interface ReportDefinition {
  key: string
  title: string
  description: string
  /** Permission that lets someone open or export this report. */
  permission: string
  columns: ReportColumn[]
  run: (context: SessionContext, range: DateRange) => Promise<ReportRow[]>
}

function num(value: { toString(): string } | number | null | undefined): number {
  if (value === null || value === undefined) return 0
  return typeof value === "number" ? value : Number(value.toString())
}

function facilityId(context: SessionContext) {
  return context.facilityId ?? ""
}

function organisation(context: SessionContext) {
  return context.organizationId ?? ""
}

const revenueByService: ReportDefinition = {
  key: "revenue-by-service",
  title: "Revenue by service line",
  description:
    "Every charge raised in the period, grouped by the service that caused it, with tax and net.",
  permission: "report:view",
  columns: [
    { header: "Service line", key: "serviceLine" },
    { header: "Charges", key: "charges", format: "number" },
    { header: "Gross", key: "gross", format: "currency" },
    { header: "Tax", key: "tax", format: "currency" },
    { header: "Net", key: "net", format: "currency" },
    { header: "Share", key: "share", format: "percent" },
  ],
  run: async (context, range) => {
    const charges = await prisma.serviceCharge.findMany({
      where: {
        facilityId: facilityId(context),
        status: { not: "CANCELLED" },
        serviceDate: { gte: range.from, lte: range.to },
      },
      select: { sourceType: true, unitPrice: true, taxAmount: true, netAmount: true },
    })
    const grouped = new Map<string, { charges: number; gross: number; tax: number; net: number }>()
    for (const charge of charges) {
      const key = charge.sourceType.toLowerCase().replace(/_/g, " ")
      const row = grouped.get(key) ?? { charges: 0, gross: 0, tax: 0, net: 0 }
      row.charges += 1
      row.gross += num(charge.unitPrice)
      row.tax += num(charge.taxAmount)
      row.net += num(charge.netAmount)
      grouped.set(key, row)
    }
    const total = sum([...grouped.values()].map((row) => row.net))
    return [...grouped.entries()]
      .map(([serviceLine, row]) => ({
        serviceLine,
        charges: row.charges,
        gross: round2(row.gross),
        tax: round2(row.tax),
        net: round2(row.net),
        share: percentage(row.net, total),
      }))
      .sort((a, b) => Number(b.net) - Number(a.net))
  },
}

const collections: ReportDefinition = {
  key: "collections",
  title: "Collections",
  description: "Payments received in the period, with method and the invoice they settled.",
  permission: "report:view",
  columns: [
    { header: "Payment", key: "paymentNo" },
    { header: "Received", key: "receivedAt", format: "datetime" },
    { header: "UHID", key: "mrn" },
    { header: "Patient", key: "patient" },
    { header: "Invoice", key: "invoiceNo" },
    { header: "Amount", key: "amount", format: "currency" },
    { header: "Method", key: "method" },
    { header: "Received by", key: "receivedBy" },
  ],
  run: async (context, range) => {
    const payments = await prisma.payment.findMany({
      where: {
        facilityId: facilityId(context),
        receivedAt: { gte: range.from, lte: range.to },
      },
      orderBy: { receivedAt: "desc" },
      take: 1000,
      select: {
        paymentNo: true,
        receivedAt: true,
        amount: true,
        method: true,
        patient: { select: { mrn: true, firstName: true, lastName: true } },
        invoice: { select: { invoiceNo: true } },
        receivedBy: { select: { name: true } },
      },
    })
    return payments.map((payment) => ({
      paymentNo: payment.paymentNo,
      receivedAt: payment.receivedAt,
      mrn: payment.patient.mrn,
      patient: `${payment.patient.firstName} ${payment.patient.lastName}`,
      invoiceNo: payment.invoice?.invoiceNo ?? "",
      amount: num(payment.amount),
      method: payment.method,
      receivedBy: payment.receivedBy?.name ?? "",
    }))
  },
}

const outstandingInvoices: ReportDefinition = {
  key: "outstanding-invoices",
  title: "Outstanding invoices",
  description: "Invoices that still carry a balance, with how long the money has been owed.",
  permission: "report:view",
  columns: [
    { header: "Invoice", key: "invoiceNo" },
    { header: "Issued", key: "issuedAt", format: "date" },
    { header: "UHID", key: "mrn" },
    { header: "Patient", key: "patient" },
    { header: "Total", key: "total", format: "currency" },
    { header: "Paid", key: "paid", format: "currency" },
    { header: "Insurance", key: "insurance", format: "currency" },
    { header: "Balance", key: "balance", format: "currency" },
    { header: "Ageing (days)", key: "ageingDays", format: "number" },
    { header: "Status", key: "status" },
  ],
  run: async (context) => {
    const invoices = await prisma.invoice.findMany({
      where: {
        facilityId: facilityId(context),
        balanceAmount: { gt: 0 },
        status: { in: ["ISSUED", "PARTIALLY_PAID", "DRAFT"] },
      },
      orderBy: { createdAt: "asc" },
      take: 1000,
      select: {
        invoiceNo: true,
        createdAt: true,
        status: true,
        totalAmount: true,
        paidAmount: true,
        insuranceAmount: true,
        balanceAmount: true,
        patient: { select: { mrn: true, firstName: true, lastName: true } },
      },
    })
    const now = Date.now()
    return invoices.map((invoice) => ({
      invoiceNo: invoice.invoiceNo,
      issuedAt: invoice.createdAt,
      mrn: invoice.patient.mrn,
      patient: `${invoice.patient.firstName} ${invoice.patient.lastName}`,
      total: num(invoice.totalAmount),
      paid: num(invoice.paidAmount),
      insurance: num(invoice.insuranceAmount),
      balance: num(invoice.balanceAmount),
      ageingDays: Math.floor((now - invoice.createdAt.getTime()) / 86_400_000),
      status: invoice.status,
    }))
  },
}

const opdRegister: ReportDefinition = {
  key: "opd-register",
  title: "OPD register",
  description: "Appointments in the period with the doctor, department and what happened.",
  permission: "report:view",
  columns: [
    { header: "Date", key: "date", format: "date" },
    { header: "Appointment", key: "appointmentNo" },
    { header: "UHID", key: "mrn" },
    { header: "Patient", key: "patient" },
    { header: "Doctor", key: "doctor" },
    { header: "Department", key: "department" },
    { header: "Type", key: "type" },
    { header: "Status", key: "status" },
    { header: "Fee", key: "fee", format: "currency" },
  ],
  run: async (context, range) => {
    const appointments = await prisma.appointment.findMany({
      where: {
        facilityId: facilityId(context),
        scheduledDate: { gte: range.from, lte: range.to },
      },
      orderBy: { scheduledStart: "asc" },
      take: 1000,
      select: {
        appointmentNo: true,
        scheduledDate: true,
        type: true,
        status: true,
        fee: true,
        patient: { select: { mrn: true, firstName: true, lastName: true } },
        doctorProfile: { select: { user: { select: { name: true } } } },
        department: { select: { name: true } },
      },
    })
    return appointments.map((appointment) => ({
      date: appointment.scheduledDate,
      appointmentNo: appointment.appointmentNo,
      mrn: appointment.patient.mrn,
      patient: `${appointment.patient.firstName} ${appointment.patient.lastName}`,
      doctor: appointment.doctorProfile?.user?.name ?? "",
      department: appointment.department?.name ?? "",
      type: appointment.type,
      status: appointment.status,
      fee: num(appointment.fee),
    }))
  },
}

const ipdCensus: ReportDefinition = {
  key: "ipd-census",
  title: "Admissions & census",
  description: "Stays that overlap the period, with the bed, the ward and the length of stay.",
  permission: "report:view",
  columns: [
    { header: "Admission", key: "admissionNo" },
    { header: "UHID", key: "mrn" },
    { header: "Patient", key: "patient" },
    { header: "Ward", key: "ward" },
    { header: "Bed", key: "bed" },
    { header: "Admitted", key: "admittedAt", format: "datetime" },
    { header: "Discharged", key: "dischargedAt", format: "datetime" },
    { header: "Days", key: "days", format: "number" },
    { header: "Status", key: "status" },
  ],
  run: async (context, range) => {
    const admissions = await prisma.admission.findMany({
      where: {
        facilityId: facilityId(context),
        admittedAt: { lte: range.to },
        OR: [{ dischargedAt: null }, { dischargedAt: { gte: range.from } }],
      },
      orderBy: { admittedAt: "asc" },
      take: 1000,
      select: {
        admissionNo: true,
        admittedAt: true,
        dischargedAt: true,
        status: true,
        patient: { select: { mrn: true, firstName: true, lastName: true } },
        ward: { select: { name: true } },
        bed: { select: { code: true } },
      },
    })
    const now = Date.now()
    return admissions.map((admission) => {
      const end = admission.dischargedAt ?? new Date(now)
      return {
        admissionNo: admission.admissionNo,
        mrn: admission.patient.mrn,
        patient: `${admission.patient.firstName} ${admission.patient.lastName}`,
        ward: admission.ward?.name ?? "",
        bed: admission.bed?.code ?? "",
        admittedAt: admission.admittedAt,
        dischargedAt: admission.dischargedAt,
        days: Math.max(1, Math.ceil((end.getTime() - admission.admittedAt.getTime()) / 86_400_000)),
        status: admission.status,
      }
    })
  },
}

const labTurnaround: ReportDefinition = {
  key: "lab-turnaround",
  title: "Laboratory turnaround",
  description: "Verified results in the period, timed from collection to verification.",
  permission: "report:view",
  columns: [
    { header: "Order", key: "orderNo" },
    { header: "Test", key: "test" },
    { header: "UHID", key: "mrn" },
    { header: "Collected", key: "collectedAt", format: "datetime" },
    { header: "Verified", key: "verifiedAt", format: "datetime" },
    { header: "Minutes", key: "minutes", format: "number" },
    { header: "Flag", key: "flag" },
  ],
  run: async (context, range) => {
    const items = await prisma.labOrderItem.findMany({
      where: {
        order: { facilityId: facilityId(context) },
        verifiedAt: { gte: range.from, lte: range.to },
      },
      orderBy: { verifiedAt: "desc" },
      take: 1000,
      select: {
        testName: true,
        flag: true,
        verifiedAt: true,
        sample: { select: { collectedAt: true } },
        order: {
          select: {
            orderNo: true,
            orderedAt: true,
            encounter: { select: { patient: { select: { mrn: true } } } },
          },
        },
      },
    })
    return items.map((item) => ({
      orderNo: item.order.orderNo,
      test: item.testName,
      mrn: item.order.encounter?.patient?.mrn ?? "",
      collectedAt: item.sample?.collectedAt ?? item.order.orderedAt,
      verifiedAt: item.verifiedAt,
      minutes: minutesBetween(item.sample?.collectedAt ?? item.order.orderedAt, item.verifiedAt),
      flag: item.flag ?? "",
    }))
  },
}

const stockValuation: ReportDefinition = {
  key: "stock-valuation",
  title: "Stock valuation",
  description: "What is on every shelf, at the last agreed cost, with the reorder level.",
  permission: "inventory:read",
  columns: [
    { header: "Item code", key: "code" },
    { header: "Item", key: "name" },
    { header: "Category", key: "category" },
    { header: "Store", key: "store" },
    { header: "Quantity", key: "quantity", format: "number" },
    { header: "Unit cost", key: "unitCost", format: "currency" },
    { header: "Value", key: "value", format: "currency" },
    { header: "Reorder level", key: "reorderLevel", format: "number" },
    { header: "Below reorder", key: "belowReorder" },
  ],
  run: async (context) => {
    const rows = await prisma.storeStock.findMany({
      where: { item: { organizationId: organisation(context) } },
      orderBy: { item: { name: "asc" } },
      take: 1000,
      select: {
        quantity: true,
        location: { select: { name: true } },
        item: { select: { code: true, name: true, category: true, unitCost: true, reorderLevel: true } },
      },
    })
    return rows.map((row) => ({
      code: row.item.code,
      name: row.item.name,
      category: row.item.category,
      store: row.location.name,
      quantity: row.quantity,
      unitCost: num(row.item.unitCost),
      value: round2(row.quantity * num(row.item.unitCost)),
      reorderLevel: row.item.reorderLevel,
      belowReorder: row.quantity <= row.item.reorderLevel ? "yes" : "no",
    }))
  },
}

const payrollRegister: ReportDefinition = {
  key: "payroll-register",
  title: "Payroll register",
  description: "Payslips from runs in the period with days paid, deductions and net.",
  permission: "payroll:read",
  columns: [
    { header: "Run", key: "runNo" },
    { header: "Period", key: "period", format: "date" },
    { header: "Staff code", key: "code" },
    { header: "Name", key: "name" },
    { header: "Days paid", key: "daysPaid", format: "number" },
    { header: "LOP", key: "daysLop", format: "number" },
    { header: "Gross", key: "gross", format: "currency" },
    { header: "Deductions", key: "deductions", format: "currency" },
    { header: "Net", key: "net", format: "currency" },
    { header: "Status", key: "status" },
  ],
  run: async (context, range) => {
    const payslips = await prisma.payslip.findMany({
      where: {
        run: {
          facilityId: facilityId(context),
          periodStart: { gte: range.from, lte: range.to },
        },
      },
      orderBy: [{ run: { periodStart: "desc" } }, { employee: { code: "asc" } }],
      take: 1000,
      select: {
        daysPaid: true,
        daysLop: true,
        grossEarnings: true,
        totalDeductions: true,
        netPay: true,
        status: true,
        run: { select: { runNo: true, periodStart: true } },
        employee: { select: { code: true, user: { select: { name: true } } } },
      },
    })
    return payslips.map((payslip) => ({
      runNo: payslip.run.runNo,
      period: payslip.run.periodStart,
      code: payslip.employee.code,
      name: payslip.employee.user?.name ?? "",
      daysPaid: num(payslip.daysPaid),
      daysLop: num(payslip.daysLop),
      gross: num(payslip.grossEarnings),
      deductions: num(payslip.totalDeductions),
      net: num(payslip.netPay),
      status: payslip.status,
    }))
  },
}

const attendanceSummaryReport: ReportDefinition = {
  key: "attendance-summary",
  title: "Attendance summary",
  description: "Per-person attendance in the period: marked, present, leave, absence and overtime.",
  permission: "hr:read",
  columns: [
    { header: "Staff code", key: "code" },
    { header: "Name", key: "name" },
    { header: "Marked", key: "marked", format: "number" },
    { header: "Present", key: "present", format: "number" },
    { header: "Half days", key: "halfDays", format: "number" },
    { header: "Leave", key: "leave", format: "number" },
    { header: "Absent", key: "absent", format: "number" },
    { header: "LOP days", key: "lop", format: "number" },
    { header: "Overtime (min)", key: "overtime", format: "number" },
    { header: "Attendance", key: "rate", format: "percent" },
  ],
  run: async (context, range) => {
    const records = await prisma.attendanceRecord.findMany({
      where: {
        facilityId: facilityId(context),
        date: { gte: range.from, lte: range.to },
      },
      take: 5000,
      select: {
        status: true,
        overtimeMinutes: true,
        employee: { select: { code: true, user: { select: { name: true } } } },
      },
    })
    const byEmployee = new Map<
      string,
      {
        name: string
        marked: number
        present: number
        halfDays: number
        leave: number
        absent: number
        lop: number
        overtime: number
      }
    >()
    for (const record of records) {
      const key = record.employee.code
      const row =
        byEmployee.get(key) ??
        {
          name: record.employee.user?.name ?? "",
          marked: 0,
          present: 0,
          halfDays: 0,
          leave: 0,
          absent: 0,
          lop: 0,
          overtime: 0,
        }
      row.marked += 1
      if (record.status === "PRESENT") row.present += 1
      if (record.status === "HALF_DAY") {
        row.halfDays += 1
        row.lop += 0.5
      }
      if (record.status === "LEAVE") row.leave += 1
      if (record.status === "ABSENT") {
        row.absent += 1
        row.lop += 1
      }
      row.overtime += record.overtimeMinutes
      byEmployee.set(key, row)
    }
    return [...byEmployee.entries()]
      .map(([code, row]) => ({
        code,
        name: row.name,
        marked: row.marked,
        present: row.present,
        halfDays: row.halfDays,
        leave: row.leave,
        absent: row.absent,
        lop: round2(row.lop),
        overtime: row.overtime,
        rate: percentage(row.present + row.halfDays * 0.5, row.marked),
      }))
      .sort((a, b) => a.code.localeCompare(b.code))
  },
}

const patientRegistrations: ReportDefinition = {
  key: "patient-registrations",
  title: "Patient registrations",
  description: "Patients registered in the period. Names and phone numbers — treat as PHI.",
  permission: "patient:read",
  columns: [
    { header: "UHID", key: "mrn" },
    { header: "Name", key: "name" },
    { header: "Gender", key: "gender" },
    { header: "Phone", key: "phone" },
    { header: "City", key: "city" },
    { header: "Registered", key: "registeredAt", format: "datetime" },
    { header: "Status", key: "status" },
  ],
  run: async (context, range) => {
    const patients = await prisma.patient.findMany({
      where: {
        organizationId: organisation(context),
        registeredAt: { gte: range.from, lte: range.to },
      },
      orderBy: { registeredAt: "desc" },
      take: 1000,
      select: {
        mrn: true,
        firstName: true,
        lastName: true,
        gender: true,
        phone: true,
        city: true,
        registeredAt: true,
        status: true,
      },
    })
    return patients.map((patient) => ({
      mrn: patient.mrn,
      name: `${patient.firstName} ${patient.lastName}`,
      gender: patient.gender,
      phone: patient.phone ?? "",
      city: patient.city ?? "",
      registeredAt: patient.registeredAt,
      status: patient.status,
    }))
  },
}

export const REPORTS: readonly ReportDefinition[] = [
  revenueByService,
  collections,
  outstandingInvoices,
  opdRegister,
  ipdCensus,
  labTurnaround,
  stockValuation,
  payrollRegister,
  attendanceSummaryReport,
  patientRegistrations,
]

export function findReport(key: string | undefined): ReportDefinition | null {
  if (!key) return REPORTS[0] ?? null
  return REPORTS.find((report) => report.key === key) ?? null
}

export { resolveRange }

// ─── Rendering ──────────────────────────────────────────────────────────────

/**
 * One cell, as CSV wants it: money and counts as plain numbers (no symbols or
 * thousands separators — Excel and Tally both choke on them), dates as ISO so
 * the sort order survives the round trip.
 */
export function csvValue(column: ReportColumn, row: ReportRow): string | number | null {
  const raw = row[column.key]
  if (raw === null || raw === undefined) return null

  switch (column.format) {
    case "date":
      return raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw)
    case "datetime":
      return raw instanceof Date ? raw.toISOString().slice(0, 19).replace("T", " ") : String(raw)
    case "currency":
    case "number":
    case "percent":
      return round2(Number(raw))
    default:
      return typeof raw === "number" || typeof raw === "string" ? raw : String(raw)
  }
}

export function csvForReport(definition: ReportDefinition, rows: readonly ReportRow[]): string {
  return toCsv(
    definition.columns.map((column) => ({
      header: column.header,
      value: (row: ReportRow) => csvValue(column, row),
    })),
    rows
  )
}
