import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { toNumber } from "@/lib/format"
import { PORTAL_CANCEL_CUTOFF_MINUTES } from "@/lib/validation/public-booking"

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Patient portal queries.
 *
 * The single rule of this module: **every query starts from the patient row
 * that belongs to the signed-in user.** Nothing here takes a patient id from the
 * caller, so a patient cannot read another patient's chart by editing a URL —
 * the id is never in the request in the first place.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export interface PortalPatient {
  id: string
  mrn: string
  name: string
  firstName: string
  lastName: string
  gender: string
  dateOfBirth: Date | null
  bloodGroup: string
  phone: string | null
  email: string | null
  city: string | null
  addressLine1: string | null
  registeredAt: Date
}

/** The patient record linked to this login, or null when the login is unlinked. */
export async function getPortalPatient(
  context: SessionContext
): Promise<PortalPatient | null> {
  const patient = await prisma.patient.findFirst({
    where: { userId: context.userId, isActive: true },
    select: {
      id: true,
      mrn: true,
      firstName: true,
      lastName: true,
      gender: true,
      dateOfBirth: true,
      bloodGroup: true,
      phone: true,
      email: true,
      city: true,
      addressLine1: true,
      registeredAt: true,
    },
  })

  if (!patient) return null

  return {
    ...patient,
    name: `${patient.firstName} ${patient.lastName}`,
  }
}

export interface PortalAppointment {
  id: string
  appointmentNo: string
  scheduledStart: Date
  type: string
  status: string
  doctor: string
  speciality: string | null
  department: string | null
  room: string | null
  fee: number
  reason: string | null
  /** Still far enough out for the patient to cancel online. */
  cancellable: boolean
}

export async function getPortalAppointments(
  patientId: string,
  options: { upcomingOnly?: boolean } = {}
): Promise<PortalAppointment[]> {
  const appointments = await prisma.appointment.findMany({
    where: {
      patientId,
      ...(options.upcomingOnly
        ? {
            scheduledStart: { gte: new Date() },
            status: { in: ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"] },
          }
        : {}),
    },
    orderBy: { scheduledStart: options.upcomingOnly ? "asc" : "desc" },
    take: 50,
    select: {
      id: true,
      appointmentNo: true,
      scheduledStart: true,
      type: true,
      status: true,
      room: true,
      fee: true,
      reason: true,
      department: { select: { name: true } },
      doctorProfile: {
        select: { speciality: true, user: { select: { name: true } } },
      },
    },
  })

  return appointments.map((appointment) => ({
    id: appointment.id,
    appointmentNo: appointment.appointmentNo,
    scheduledStart: appointment.scheduledStart,
    type: appointment.type,
    status: appointment.status,
    doctor: appointment.doctorProfile.user.name,
    speciality: appointment.doctorProfile.speciality,
    department: appointment.department?.name ?? null,
    room: appointment.room,
    fee: toNumber(appointment.fee),
    reason: appointment.reason,
    cancellable:
      appointment.status === "BOOKED" &&
      appointment.scheduledStart.getTime() > Date.now() + PORTAL_CANCEL_CUTOFF_MINUTES * 60_000,
  }))
}

export interface PortalLabReport {
  orderId: string
  orderNo: string
  orderSummary: string
  reportedOn: Date | null
  orderedBy: string | null
  items: {
    id: string
    testName: string
    value: string
    unit: string | null
    reference: string | null
    flag: string | null
    status: string
  }[]
}

/** Only verified results reach a patient — a draft value is not a result yet. */
export async function getPortalLabReports(patientId: string): Promise<PortalLabReport[]> {
  const orders = await prisma.clinicalOrder.findMany({
    where: {
      patientId,
      type: "LAB",
      labItems: { some: { status: "VERIFIED" } },
    },
    orderBy: { orderedAt: "desc" },
    take: 25,
    select: {
      id: true,
      orderNo: true,
      summary: true,
      orderedAt: true,
      completedAt: true,
      orderedBy: { select: { name: true } },
      labItems: {
        where: { status: "VERIFIED" },
        orderBy: { testName: "asc" },
        select: {
          id: true,
          testName: true,
          value: true,
          valueText: true,
          unit: true,
          refLow: true,
          refHigh: true,
          refText: true,
          flag: true,
          status: true,
          verifiedAt: true,
        },
      },
    },
  })

  return orders.map((order) => ({
    orderId: order.id,
    orderNo: order.orderNo,
    orderSummary: order.summary,
    reportedOn: order.completedAt ?? order.orderedAt,
    orderedBy: order.orderedBy?.name ?? null,
    items: order.labItems.map((item) => ({
      id: item.id,
      testName: item.testName,
      value:
        item.value !== null && item.value !== undefined
          ? String(toNumber(item.value))
          : (item.valueText ?? "—"),
      unit: item.unit,
      reference:
        item.refText ??
        (item.refLow !== null && item.refHigh !== null
          ? `${toNumber(item.refLow)} – ${toNumber(item.refHigh)}`
          : null),
      flag: item.flag,
      status: item.status,
    })),
  }))
}

export interface PortalImagingReport {
  studyId: string
  orderNo: string
  examName: string
  modality: string
  reportedAt: Date | null
  impression: string | null
  recommendation: string | null
  radiologist: string | null
}

/** A study is visible once a radiologist has filed an impression. */
export async function getPortalImagingReports(
  patientId: string
): Promise<PortalImagingReport[]> {
  const studies = await prisma.radiologyStudy.findMany({
    where: {
      order: { patientId },
      reportedAt: { not: null },
    },
    orderBy: { reportedAt: "desc" },
    take: 25,
    select: {
      id: true,
      examName: true,
      modality: true,
      reportedAt: true,
      impression: true,
      recommendation: true,
      order: { select: { orderNo: true } },
      reportedBy: { select: { name: true } },
    },
  })

  return studies.map((study) => ({
    studyId: study.id,
    orderNo: study.order.orderNo,
    examName: study.examName,
    modality: study.modality,
    reportedAt: study.reportedAt,
    impression: study.impression,
    recommendation: study.recommendation,
    radiologist: study.reportedBy?.name ?? null,
  }))
}

export interface PortalBill {
  id: string
  invoiceNo: string
  issuedAt: Date | null
  type: string
  status: string
  total: number
  paid: number
  insurance: number
  balance: number
  itemCount: number
}

export async function getPortalBills(patientId: string): Promise<PortalBill[]> {
  const invoices = await prisma.invoice.findMany({
    where: { patientId, status: { not: "CANCELLED" } },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      invoiceNo: true,
      issuedAt: true,
      type: true,
      status: true,
      totalAmount: true,
      paidAmount: true,
      insuranceAmount: true,
      balanceAmount: true,
      _count: { select: { items: true } },
    },
  })

  return invoices.map((invoice) => ({
    id: invoice.id,
    invoiceNo: invoice.invoiceNo,
    issuedAt: invoice.issuedAt,
    type: invoice.type,
    status: invoice.status,
    total: toNumber(invoice.totalAmount),
    paid: toNumber(invoice.paidAmount),
    insurance: toNumber(invoice.insuranceAmount),
    balance: toNumber(invoice.balanceAmount),
    itemCount: invoice._count.items,
  }))
}

export async function getPortalBill(patientId: string, invoiceId: string) {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, patientId },
    select: {
      id: true,
      invoiceNo: true,
      status: true,
      type: true,
      issuedAt: true,
      subtotal: true,
      discountAmount: true,
      taxAmount: true,
      totalAmount: true,
      paidAmount: true,
      insuranceAmount: true,
      balanceAmount: true,
      items: {
        orderBy: { serviceDate: "asc" },
        select: {
          id: true,
          description: true,
          quantity: true,
          unitPrice: true,
          taxAmount: true,
          lineTotal: true,
          serviceDate: true,
        },
      },
      payments: {
        orderBy: { receivedAt: "desc" },
        select: { id: true, paymentNo: true, receivedAt: true, amount: true, method: true },
      },
    },
  })

  if (!invoice) return null

  return {
    ...invoice,
    items: invoice.items.map((item) => ({
      ...item,
      quantity: toNumber(item.quantity),
      unitPrice: toNumber(item.unitPrice),
      taxAmount: toNumber(item.taxAmount),
      lineTotal: toNumber(item.lineTotal),
    })),
    payments: invoice.payments.map((payment) => ({
      ...payment,
      amount: toNumber(payment.amount),
    })),
  }
}

/** Headline numbers for the portal landing page. */
export async function getPortalOverview(patient: PortalPatient) {
  const now = new Date()
  const [nextAppointment, bills, labReports, imaging, visitCount] = await Promise.all([
    prisma.appointment.findFirst({
      where: {
        patientId: patient.id,
        scheduledStart: { gte: now },
        status: { in: ["BOOKED", "CHECKED_IN", "IN_CONSULTATION"] },
      },
      orderBy: { scheduledStart: "asc" },
      select: {
        scheduledStart: true,
        appointmentNo: true,
        room: true,
        department: { select: { name: true } },
        doctorProfile: { select: { user: { select: { name: true } } } },
      },
    }),
    getPortalBills(patient.id),
    prisma.labOrderItem.count({
      where: { order: { patientId: patient.id }, status: "VERIFIED" },
    }),
    prisma.radiologyStudy.count({
      where: { order: { patientId: patient.id }, reportedAt: { not: null } },
    }),
    prisma.appointment.count({ where: { patientId: patient.id, status: "COMPLETED" } }),
  ])

  const outstanding = bills.reduce((total, bill) => total + bill.balance, 0)

  return {
    nextAppointment,
    outstanding,
    openBills: bills.filter((bill) => bill.balance > 0).length,
    labReports,
    imaging,
    visitCount,
    recentBills: bills.slice(0, 3),
  }
}
