/**
 * Idempotent seed.
 *
 * Creates the organisation, its facility and departments, the full permission
 * catalogue, the 14 system roles with their composed permission sets, a demo
 * staff account for each role, numbering sequences, and a starter set of patient
 * records. Safe to run repeatedly (`npx prisma db seed`).
 *
 * Uses the un-extended Prisma client on purpose: seeding is configuration, not
 * user activity, and should not pollute the audit trail.
 */
import "dotenv/config"
import { PrismaMariaDb } from "@prisma/adapter-mariadb"
import bcrypt from "bcryptjs"

import { PrismaClient, type Prisma } from "../generated/prisma/client"
import { lineTotals } from "../lib/billing/money"
import { defaultRouteForForm } from "../lib/pharmacy/routes"
import { computePayslip } from "../lib/hr/rules"
import { PERMISSION_CATALOGUE } from "../lib/rbac/permissions"
import { SYSTEM_ROLES, resolveRolePermissions } from "../lib/rbac/roles"
import {
  addDaysISO,
  dateOnlyUtc,
  todayISO,
  zonedMinutesToUtc,
} from "../lib/time/zone"


const url = new URL(process.env.DATABASE_URL ?? "")

const prisma = new PrismaClient({
  adapter: new PrismaMariaDb({
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    connectionLimit: 5,
  }),
})

const DEMO_PASSWORD = "DigitalFueled#2026"

const DEPARTMENTS = [
  {
    code: "CARD",
    name: "Cardiology",
    type: "CLINICAL",
    location: "Block B · 2nd floor",
    description: "Heart care from ECG and echo to interventional cardiology, with a cardiac-monitored ward and a round-the-clock chest-pain pathway.",
  },
  {
    code: "GENMED",
    name: "General Medicine",
    type: "CLINICAL",
    location: "Block A · 1st floor",
    description: "First stop for fever, infections, diabetes, blood pressure and long-term conditions — with same-day lab results for most tests.",
  },
  {
    code: "ORTHO",
    name: "Orthopaedics",
    type: "CLINICAL",
    location: "Block C · 1st floor",
    description: "Fractures, joint pain, sports injuries and joint replacement, supported by in-house physiotherapy and digital X-ray.",
  },
  {
    code: "PAED",
    name: "Paediatrics",
    type: "CLINICAL",
    location: "Block A · 3rd floor",
    description: "Child-friendly care for newborns to teenagers: vaccinations, growth checks, and a dedicated paediatric ward.",
  },
  {
    code: "SURG",
    name: "General Surgery",
    type: "CLINICAL",
    location: "Block C · 2nd floor",
    description: "Laparoscopic and open surgery for gallbladder, hernia, appendix and GI conditions, with day-care options where safe.",
  },
  {
    code: "EMER",
    name: "Emergency",
    type: "CLINICAL",
    location: "Ground floor · East wing",
    description: "24×7 emergency department with triage on arrival, resuscitation bays and an on-site ambulance fleet.",
  },
  {
    code: "ICU",
    name: "Critical Care (ICU)",
    type: "CLINICAL",
    location: "Block B · 4th floor",
    description: "Critical-care unit with continuous monitoring, ventilators and intensivists on site day and night.",
  },
  {
    code: "OT",
    name: "Operation Theatre",
    type: "CLINICAL",
    location: "Block C · 3rd floor",
  },
  {
    code: "LAB",
    name: "Laboratory",
    type: "DIAGNOSTIC",
    location: "Ground floor · West wing",
    description: "In-house pathology lab — haematology, biochemistry and microbiology, with reports delivered to your patient portal.",
  },
  {
    code: "RAD",
    name: "Radiology",
    type: "DIAGNOSTIC",
    location: "Ground floor · West wing",
    description: "Digital X-ray, ultrasound and CT with radiologist-reported results, usually within the same day.",
  },
  {
    code: "PHARM",
    name: "Pharmacy",
    type: "SUPPORT",
    location: "Ground floor · Lobby",
  },
  { code: "NURS", name: "Nursing", type: "CLINICAL", location: "All wards" },
  {
    code: "BLOOD",
    name: "Blood Bank",
    type: "DIAGNOSTIC",
    location: "Ground floor · West wing",
    description: "Licensed blood bank with component separation and cross-matching for surgical and emergency needs.",
  },
  {
    code: "HK",
    name: "Housekeeping",
    type: "SUPPORT",
    location: "Service block",
  },
  {
    code: "MAINT",
    name: "Biomedical Maintenance",
    type: "SUPPORT",
    location: "Service block",
  },
  {
    code: "FIN",
    name: "Finance & Billing",
    type: "ADMINISTRATIVE",
    location: "Block D · 1st floor",
  },
  {
    code: "HR",
    name: "Human Resources",
    type: "ADMINISTRATIVE",
    location: "Block D · 2nd floor",
  },
  {
    code: "IT",
    name: "Administration",
    type: "ADMINISTRATIVE",
    location: "Block D · 3rd floor",
  },
] as const

const DEMO_USERS = [
  {
    name: "Vikram Sethi",
    email: "admin@digitalfueled.com",
    role: "super-admin",
    designation: "Chief Information Officer",
    department: "IT",
    employeeCode: "EMP-1001",
    speciality: null as string | null,
  },
  {
    name: "Meera Nair",
    email: "meera.nair@digitalfueled.com",
    role: "hospital-admin",
    designation: "Hospital Administrator",
    department: "IT",
    employeeCode: "EMP-1002",
    speciality: null,
  },
  {
    name: "Dr. Ananya Rao",
    email: "dr.rao@digitalfueled.com",
    role: "doctor",
    designation: "Consultant Cardiologist",
    department: "CARD",
    employeeCode: "EMP-2001",
    speciality: "Interventional Cardiology",
  },
  {
    name: "Dr. Kabir Menon",
    email: "dr.menon@digitalfueled.com",
    role: "doctor",
    designation: "Consultant Physician",
    department: "GENMED",
    employeeCode: "EMP-2002",
    speciality: "Internal Medicine",
  },
  {
    name: "Dr. Arjun Khanna",
    email: "dr.khanna@digitalfueled.com",
    role: "doctor",
    designation: "Consultant Orthopaedic Surgeon",
    department: "ORTHO",
    employeeCode: "EMP-2003",
    speciality: "Joint Replacement & Sports Medicine",
  },
  {
    name: "Dr. Sana Qureshi",
    email: "dr.qureshi@digitalfueled.com",
    role: "doctor",
    designation: "Consultant Paediatrician",
    department: "PAED",
    employeeCode: "EMP-2004",
    speciality: "Paediatrics & Neonatology",
  },
  {
    name: "Dr. Rahul Bhatia",
    email: "dr.bhatia@digitalfueled.com",
    role: "doctor",
    designation: "Consultant General Surgeon",
    department: "SURG",
    employeeCode: "EMP-2005",
    speciality: "Laparoscopic & GI Surgery",
  },
  {
    name: "Dr. Nidhi Kapoor",
    email: "dr.kapoor@digitalfueled.com",
    role: "doctor",
    designation: "Consultant Physician",
    department: "GENMED",
    employeeCode: "EMP-2006",
    speciality: "Diabetes & Endocrinology",
  },
  {
    name: "Kavita Sharma",
    email: "nurse.k@digitalfueled.com",
    role: "nurse",
    designation: "Senior Staff Nurse",
    department: "NURS",
    employeeCode: "EMP-3001",
    speciality: null,
  },
  {
    name: "Rohit Verma",
    email: "reception@digitalfueled.com",
    role: "receptionist",
    designation: "Front Desk Executive",
    department: "FIN",
    employeeCode: "EMP-4001",
    speciality: null,
  },
  {
    name: "Sanjay Patel",
    email: "lab@digitalfueled.com",
    role: "lab-technician",
    designation: "Lab Technologist",
    department: "LAB",
    employeeCode: "EMP-5001",
    speciality: null,
  },
  {
    name: "Dr. Farah Khan",
    email: "radiology@digitalfueled.com",
    role: "radiologist",
    designation: "Consultant Radiologist",
    department: "RAD",
    employeeCode: "EMP-5002",
    speciality: "Neuroradiology",
  },
  {
    name: "Neha Gupta",
    email: "pharmacy@digitalfueled.com",
    role: "pharmacist",
    designation: "Chief Pharmacist",
    department: "PHARM",
    employeeCode: "EMP-6001",
    speciality: null,
  },
  {
    name: "Arjun Mehta",
    email: "billing@digitalfueled.com",
    role: "billing-officer",
    designation: "Billing Supervisor",
    department: "FIN",
    employeeCode: "EMP-7001",
    speciality: null,
  },
  {
    name: "Priya Desai",
    email: "insurance@digitalfueled.com",
    role: "insurance-officer",
    designation: "TPA Coordinator",
    department: "FIN",
    employeeCode: "EMP-7002",
    speciality: null,
  },
  {
    name: "Sunita Iyer",
    email: "hr@digitalfueled.com",
    role: "hr-manager",
    designation: "HR Manager",
    department: "HR",
    employeeCode: "EMP-8001",
    speciality: null,
  },
  {
    name: "Kavita Rane",
    email: "bloodbank@digitalfueled.com",
    role: "blood-bank",
    designation: "Blood Bank Officer",
    department: "PHARM",
    employeeCode: "EMP-6002",
    speciality: null,
  },
  {
    name: "Ramesh Yadav",
    email: "stores@digitalfueled.com",
    role: "store-manager",
    designation: "Stores Manager",
    department: "PHARM",
    employeeCode: "EMP-9001",
    speciality: null,
  },
  {
    name: "Imran Sheikh",
    email: "support@digitalfueled.com",
    role: "support-services",
    designation: "Support Services Lead",
    department: "HK",
    employeeCode: "EMP-9101",
    speciality: null,
  },
  {
    name: "Deepa Krishnan",
    email: "auditor@digitalfueled.com",
    role: "auditor",
    designation: "Internal Auditor",
    department: "FIN",
    employeeCode: "EMP-9901",
    speciality: null,
  },
] as const

const DEMO_PATIENTS = [
  {
    first: "Aarav",
    last: "Sharma",
    gender: "MALE",
    dob: "1988-04-12",
    blood: "O_POSITIVE",
    phone: "9810012301",
    city: "New Delhi",
  },
  {
    first: "Ishita",
    last: "Banerjee",
    gender: "FEMALE",
    dob: "1994-09-23",
    blood: "A_POSITIVE",
    phone: "9810012302",
    city: "New Delhi",
  },
  {
    first: "Mohammed",
    last: "Iqbal",
    gender: "MALE",
    dob: "1971-01-05",
    blood: "B_POSITIVE",
    phone: "9810012303",
    city: "Noida",
  },
  {
    first: "Lakshmi",
    last: "Narayanan",
    gender: "FEMALE",
    dob: "1959-11-30",
    blood: "AB_POSITIVE",
    phone: "9810012304",
    city: "Gurugram",
  },
  {
    first: "Kabir",
    last: "Chopra",
    gender: "MALE",
    dob: "2001-06-17",
    blood: "O_NEGATIVE",
    phone: "9810012305",
    city: "New Delhi",
  },
  {
    first: "Sneha",
    last: "Reddy",
    gender: "FEMALE",
    dob: "1997-03-08",
    blood: "A_NEGATIVE",
    phone: "9810012306",
    city: "Faridabad",
  },
  {
    first: "Arnav",
    last: "Joshi",
    gender: "MALE",
    dob: "2015-08-21",
    blood: "B_NEGATIVE",
    phone: "9810012307",
    city: "New Delhi",
  },
  {
    first: "Meera",
    last: "Kulkarni",
    gender: "FEMALE",
    dob: "1983-12-02",
    blood: "O_POSITIVE",
    phone: "9810012308",
    city: "Pune",
  },
  {
    first: "Rahul",
    last: "Deshmukh",
    gender: "MALE",
    dob: "1979-07-14",
    blood: "A_POSITIVE",
    phone: "9810012309",
    city: "New Delhi",
  },
  {
    first: "Fatima",
    last: "Sheikh",
    gender: "FEMALE",
    dob: "1966-05-19",
    blood: "AB_NEGATIVE",
    phone: "9810012310",
    city: "Delhi",
  },
  {
    first: "Vivaan",
    last: "Agarwal",
    gender: "MALE",
    dob: "2019-02-11",
    blood: "UNKNOWN",
    phone: "9810012311",
    city: "Noida",
  },
  {
    first: "Ananya",
    last: "Pillai",
    gender: "FEMALE",
    dob: "1991-10-27",
    blood: "B_POSITIVE",
    phone: "9810012312",
    city: "Kochi",
  },
  {
    first: "Dev",
    last: "Malhotra",
    gender: "MALE",
    dob: "1955-04-03",
    blood: "O_POSITIVE",
    phone: "9810012313",
    city: "New Delhi",
  },
  {
    first: "Riya",
    last: "Sethi",
    gender: "FEMALE",
    dob: "2008-09-09",
    blood: "A_POSITIVE",
    phone: "9810012314",
    city: "Gurugram",
  },
  {
    first: "Aditya",
    last: "Bose",
    gender: "MALE",
    dob: "1986-01-25",
    blood: "B_NEGATIVE",
    phone: "9810012315",
    city: "Kolkata",
  },
  {
    first: "Priyanka",
    last: "Chauhan",
    gender: "FEMALE",
    dob: "1993-06-30",
    blood: "O_NEGATIVE",
    phone: "9810012316",
    city: "Jaipur",
  },
  {
    first: "Karan",
    last: "Gill",
    gender: "MALE",
    dob: "1976-11-16",
    blood: "AB_POSITIVE",
    phone: "9810012317",
    city: "Chandigarh",
  },
  {
    first: "Nisha",
    last: "Rathore",
    gender: "FEMALE",
    dob: "2003-03-22",
    blood: "A_NEGATIVE",
    phone: "9810012318",
    city: "Delhi",
  },
  {
    first: "Suresh",
    last: "Kumar",
    gender: "MALE",
    dob: "1962-08-07",
    blood: "B_POSITIVE",
    phone: "9810012319",
    city: "New Delhi",
  },
  {
    first: "Tara",
    last: "Menon",
    gender: "FEMALE",
    dob: "1999-12-13",
    blood: "O_POSITIVE",
    phone: "9810012320",
    city: "Bengaluru",
  },
  {
    first: "Harish",
    last: "Prasad",
    gender: "MALE",
    dob: "1968-02-28",
    blood: "A_POSITIVE",
    phone: "9810012321",
    city: "Chennai",
  },
  {
    first: "Zoya",
    last: "Ahmed",
    gender: "FEMALE",
    dob: "1995-07-04",
    blood: "UNKNOWN",
    phone: "9810012322",
    city: "Delhi",
  },
  {
    first: "Nikhil",
    last: "Rangan",
    gender: "MALE",
    dob: "1984-05-15",
    blood: "O_NEGATIVE",
    phone: "9810012323",
    city: "Hyderabad",
  },
  {
    first: "Divya",
    last: "Shah",
    gender: "FEMALE",
    dob: "1973-10-01",
    blood: "AB_NEGATIVE",
    phone: "9810012324",
    city: "Ahmedabad",
  },
] as const

const SETTINGS = [
  {
    key: "general.app_name",
    label: "Application name",
    value: "DigitalFueled HMS",
    group: "general",
    type: "STRING",
  },
  {
    key: "registration.require_phone",
    label: "Require a phone number at registration",
    value: "true",
    group: "registration",
    type: "BOOLEAN",
  },
  {
    key: "registration.duplicate_check",
    label: "Duplicate detection strategy",
    value: "phone+dob",
    group: "registration",
    type: "SELECT",
    options: JSON.stringify(["phone", "phone+dob", "name+dob"]),
  },
  {
    key: "appointments.slot_minutes",
    label: "Default appointment slot (minutes)",
    value: "15",
    group: "appointments",
    type: "NUMBER",
  },
  {
    key: "security.session_idle_minutes",
    label: "Idle session timeout (minutes)",
    value: "480",
    group: "security",
    type: "NUMBER",
  },
  {
    key: "security.max_failed_logins",
    label: "Lock account after failed logins",
    value: "5",
    group: "security",
    type: "NUMBER",
  },
  {
    key: "billing.invoice_prefix",
    label: "Invoice number prefix",
    value: "INV-{YYYY}-",
    group: "billing",
    type: "STRING",
  },
  {
    key: "notifications.email_enabled",
    label: "Send email notifications",
    value: "false",
    group: "notifications",
    type: "BOOLEAN",
  },
] as const

async function main() {
  console.log("→ Seeding DigitalFueled HMS…")
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12)

  // ─── Organisation ──────────────────────────────────────────────────────────
  const existingOrg = await prisma.organization.findFirst({
    orderBy: { createdAt: "asc" },
  })

  const organization = existingOrg
    ? await prisma.organization.update({
        where: { id: existingOrg.id },
        data: { name: "DigitalFueled" },
      })
    : await prisma.organization.create({
        data: {
          name: "DigitalFueled",
          legalName: "DigitalFueled Healthcare Pvt. Ltd.",
          registrationNo: "DL-HOSP-2019-0042",
          taxId: "07AABCM1234D1Z5",
          phone: "+91 11 4567 8900",
          email: "hello@digitalfueled.com",
          website: "https://digitalfueled.com",
          addressLine1: "12 Ring Road, Lajpat Nagar IV",
          city: "New Delhi",
          state: "Delhi",
          postalCode: "110024",
          country: "IN",
          currency: "INR",
          currencySymbol: "₹",
          locale: "en-IN",
          timezone: "Asia/Kolkata",
          taxLabel: "GST",
          taxNumberLabel: "GSTIN",
          patientIdLabel: "UHID",
          patientIdPrefix: "UH",
        },
      })

  console.log(`  ✓ organisation: ${organization.name}`)

  // ─── Facility ──────────────────────────────────────────────────────────────
  const facility = await prisma.facility.upsert({
    where: {
      organizationId_code: { organizationId: organization.id, code: "MAIN" },
    },
    update: {},
    create: {
      organizationId: organization.id,
      code: "MAIN",
      name: "DigitalFueled Multispeciality Hospital",
      type: "HOSPITAL",
      phone: "+91 11 4567 8900",
      addressLine1: "12 Ring Road, Lajpat Nagar IV",
      city: "New Delhi",
      state: "Delhi",
      postalCode: "110024",
      country: "IN",
      timezone: "Asia/Kolkata",
    },
  })

  console.log(`  ✓ facility: ${facility.name}`)

  // ─── Departments ───────────────────────────────────────────────────────────
  const departmentByCode = new Map<string, string>()

  for (const department of DEPARTMENTS) {
    const row = await prisma.department.upsert({
      where: {
        facilityId_code: { facilityId: facility.id, code: department.code },
      },
      update: {
        name: department.name,
        type: department.type,
        location: department.location,
        description: "description" in department ? department.description : undefined,
      },
      create: {
        facilityId: facility.id,
        code: department.code,
        name: department.name,
        type: department.type,
        location: department.location,
        description: "description" in department ? department.description : undefined,
      },
    })
    departmentByCode.set(department.code, row.id)
  }

  console.log(`  ✓ departments: ${DEPARTMENTS.length}`)

  // ─── Permission catalogue ──────────────────────────────────────────────────
  for (const permission of PERMISSION_CATALOGUE) {
    await prisma.permission.upsert({
      where: { key: permission.key },
      update: {
        label: permission.label,
        description: permission.description,
        group: permission.group,
        resource: permission.resource,
        action: permission.action,
        isSensitive: permission.isSensitive,
        sortOrder: permission.sortOrder,
      },
      create: {
        key: permission.key,
        label: permission.label,
        description: permission.description,
        group: permission.group,
        resource: permission.resource,
        action: permission.action,
        isSensitive: permission.isSensitive,
        sortOrder: permission.sortOrder,
      },
    })
  }

  // Remove permissions that no longer exist in code.
  const removed = await prisma.permission.deleteMany({
    where: {
      key: { notIn: PERMISSION_CATALOGUE.map((permission) => permission.key) },
    },
  })

  console.log(
    `  ✓ permissions: ${PERMISSION_CATALOGUE.length} synced${removed.count ? `, ${removed.count} stale removed` : ""}`
  )

  // ─── Roles ─────────────────────────────────────────────────────────────────
  const roleBySlug = new Map<string, string>()

  for (const role of SYSTEM_ROLES) {
    const keys = resolveRolePermissions(role.permissions)
    const permissions = await prisma.permission.findMany({
      where: { key: { in: keys } },
      select: { id: true },
    })

    const row = await prisma.role.upsert({
      where: { slug: role.slug },
      update: {
        name: role.name,
        description: role.description,
        color: role.color,
        priority: role.priority,
        isSystem: true,
      },
      create: {
        slug: role.slug,
        name: role.name,
        description: role.description,
        color: role.color,
        priority: role.priority,
        isSystem: true,
      },
    })

    await prisma.rolePermission.deleteMany({ where: { roleId: row.id } })
    if (permissions.length > 0) {
      await prisma.rolePermission.createMany({
        data: permissions.map((permission) => ({
          roleId: row.id,
          permissionId: permission.id,
        })),
      })
    }

    roleBySlug.set(role.slug, row.id)
  }

  console.log(`  ✓ roles: ${SYSTEM_ROLES.length}`)

  // ─── Staff ─────────────────────────────────────────────────────────────────
  for (const person of DEMO_USERS) {
    const user = await prisma.user.upsert({
      where: { email: person.email },
      update: {
        name: person.name,
        designation: person.designation,
        speciality: person.speciality,
        employeeCode: person.employeeCode,
        departmentId: departmentByCode.get(person.department) ?? null,
        facilityId: facility.id,
        organizationId: organization.id,
        status: "ACTIVE",
        isActive: true,
        passwordHash,
      },
      create: {
        name: person.name,
        email: person.email,
        designation: person.designation,
        speciality: person.speciality,
        employeeCode: person.employeeCode,
        departmentId: departmentByCode.get(person.department) ?? null,
        facilityId: facility.id,
        organizationId: organization.id,
        status: "ACTIVE",
        isActive: true,
        passwordHash,
        emailVerified: new Date(),
        passwordChangedAt: new Date(),
      },
    })

    const roleId = roleBySlug.get(person.role)
    if (roleId) {
      await prisma.userRole.deleteMany({ where: { userId: user.id } })
      await prisma.userRole.create({
        data: { userId: user.id, roleId, scope: "ALL" },
      })
    }
  }

  console.log(
    `  ✓ staff accounts: ${DEMO_USERS.length} (password: ${DEMO_PASSWORD})`
  )

  /** Allocates the next value of a sequence — the same rule `lib/sequences.ts` uses. */
  async function nextSequence(key: string) {
    const sequence = await prisma.numberSequence.findUnique({ where: { key } })
    if (!sequence) throw new Error(`Number sequence "${key}" is not configured`)
    const year = new Date().getFullYear()
    const value = sequence.resetYearly && sequence.year !== year ? 1 : sequence.nextValue
    await prisma.numberSequence.update({
      where: { key },
      data: { nextValue: value + 1, year },
    })
    const yy = String(year).slice(-2)
    const padded = String(value).padStart(sequence.padding, "0")
    return {
      formatted: sequence.prefix
        .replace(/\{YYYY\}/g, String(year))
        .replace(/\{YY\}/g, yy)
        .replace(/\{MM\}/g, String(new Date().getMonth() + 1).padStart(2, "0")) + padded,
    }
  }

  const staffByEmail = new Map(
    (
      await prisma.user.findMany({
        where: { email: { in: DEMO_USERS.map((person) => person.email) } },
        select: { id: true, email: true },
      })
    ).map((user) => [user.email, user])
  )

  // ─── Number sequences ──────────────────────────────────────────────────────
  const sequences = [
    {
      key: "patient.mrn",
      prefix: `${organization.patientIdPrefix}-{YYYY}-`,
      padding: 5,
    },
    { key: "billing.invoice", prefix: "INV-{YYYY}-", padding: 6 },
    { key: "ipd.admission", prefix: "IPD-{YY}-", padding: 5 },
    { key: "lab.order", prefix: "LAB-{YY}-", padding: 6 },
    { key: "pharmacy.prescription", prefix: "RX-{YY}-", padding: 6 },
    { key: "appointment", prefix: "APT-{YYYY}-", padding: 6 },
    { key: "emr.encounter", prefix: "ENC-{YYYY}-", padding: 6 },
    { key: "clinical.order", prefix: "ORD-{YY}-", padding: 6 },
    { key: "lab.sample", prefix: "SMP-{YY}-", padding: 6 },
    { key: "pharmacy.rx", prefix: "RX-{YY}-", padding: 5 },
    { key: "pharmacy.dispense", prefix: "DSP-{YY}-", padding: 5 },
    { key: "blood.donor", prefix: "DON-{YY}-", padding: 5 },
    { key: "blood.unit", prefix: "BU-{YY}-", padding: 5 },
    { key: "blood.request", prefix: "BR-{YY}-", padding: 5 },
    { key: "billing.payment", prefix: "PAY-{YY}-", padding: 6 },
    { key: "billing.refund", prefix: "REF-{YY}-", padding: 5 },
    { key: "insurance.claim", prefix: "CLM-{YY}-", padding: 5 },
    { key: "emergency.visit", prefix: "ER-{YY}-", padding: 5 },
    { key: "ot.case", prefix: "OT-{YY}-", padding: 5 },
    { key: "store.issue", prefix: "IS-{YY}-", padding: 5 },
    { key: "procurement.requisition", prefix: "PR-{YY}-", padding: 5 },
    { key: "procurement.order", prefix: "PO-{YY}-", padding: 5 },
    { key: "procurement.grn", prefix: "GRN-{YY}-", padding: 5 },
    { key: "housekeeping.task", prefix: "HK-{YY}-", padding: 5 },
    { key: "maintenance.request", prefix: "MR-{YY}-", padding: 5 },
    { key: "ambulance.trip", prefix: "AMB-{YY}-", padding: 5 },
    { key: "hr.leave", prefix: "LV-{YY}-", padding: 5 },
    { key: "payroll.run", prefix: "PRL-{YYYY}-", padding: 5 },
    { key: "payroll.payslip", prefix: "PSL-{YYYY}-", padding: 5 },
  ]

  for (const sequence of sequences) {
    await prisma.numberSequence.upsert({
      where: { key: sequence.key },
      update: {},
      create: {
        key: sequence.key,
        prefix: sequence.prefix,
        padding: sequence.padding,
        resetYearly: true,
        year: new Date().getFullYear(),
      },
    })
  }

  console.log(`  ✓ number sequences: ${sequences.length}`)

  // ─── Settings ──────────────────────────────────────────────────────────────
  for (const setting of SETTINGS) {
    await prisma.setting.upsert({
      where: {
        organizationId_key: {
          organizationId: organization.id,
          key: setting.key,
        },
      },
      update: {
        label: setting.label,
        value: setting.value,
        group: setting.group,
      },
      create: {
        organizationId: organization.id,
        key: setting.key,
        label: setting.label,
        value: setting.value,
        group: setting.group,
        type: setting.type,
        options: "options" in setting ? setting.options : null,
      },
    })
  }

  console.log(`  ✓ settings: ${SETTINGS.length}`)

  // ─── Patients ──────────────────────────────────────────────────────────────
  const patientCount = await prisma.patient.count({
    where: { organizationId: organization.id },
  })

  if (patientCount === 0) {
    const doctor = await prisma.user.findUnique({
      where: { email: "reception@digitalfueled.com" },
    })
    let sequenceValue = 1

    for (const [index, patient] of DEMO_PATIENTS.entries()) {
      const year = new Date().getFullYear()
      const mrn = `${organization.patientIdPrefix}-${year}-${String(sequenceValue).padStart(5, "0")}`
      sequenceValue += 1

      const registeredAt = new Date()
      registeredAt.setDate(
        registeredAt.getDate() - (DEMO_PATIENTS.length - index) * 4
      )

      await prisma.patient.create({
        data: {
          organizationId: organization.id,
          facilityId: facility.id,
          mrn,
          firstName: patient.first,
          lastName: patient.last,
          gender: patient.gender,
          dateOfBirth: new Date(patient.dob),
          bloodGroup: patient.blood,
          phone: patient.phone,
          email: `${patient.first.toLowerCase()}.${patient.last.toLowerCase()}@example.com`,
          city: patient.city,
          state: patient.city === "New Delhi" ? "Delhi" : patient.city === "Gurugram" ? "Haryana" : patient.city === "Noida" ? "Uttar Pradesh" : null,
          country: "IN",
          addressLine1: `${100 + index} Sector ${5 + (index % 12)}`,
          emergencyContactName: "Family contact",
          emergencyContactRelation: "Spouse",
          emergencyContactPhone: `98100999${String(index).padStart(2, "0")}`,
          registeredAt,
          registeredById: doctor?.id ?? null,
          notes: index % 7 === 0 ? "Referred by primary care physician." : null,
          tags: index % 5 === 0 ? "follow-up" : null,
        },
      })
    }

    await prisma.numberSequence.update({
      where: { key: "patient.mrn" },
      data: { nextValue: sequenceValue, year: new Date().getFullYear() },
    })

    console.log(`  ✓ patients: ${DEMO_PATIENTS.length}`)
  } else {
    console.log(`  • patients: ${patientCount} already present — skipped`)
  }

  // ─── Doctor profiles & clinic templates ────────────────────────────────────
  // Scheduling lives in minutes-from-midnight wall-clock times; the timezone
  // conversion happens only when an appointment is actually booked.
  const timezone = organization.timezone

  type DoctorSeed = {
    email: string
    department: string
    speciality: string
    qualifications: string
    registrationNo: string
    consultationFee: number
    followUpFee: number
    slotMinutes: number
    bio: string
    sessions: {
      dayOfWeek: number
      startMinute: number
      endMinute: number
      slotMinutes: number
      maxPatients: number
      room: string
    }[]
    exceptions: {
      dayOffset: number
      type: "LEAVE" | "BLOCK" | "EXTRA"
      isFullDay: boolean
      startMinute?: number
      endMinute?: number
      reason: string
    }[]
  }

  const DOCTOR_SEED: DoctorSeed[] = [
    {
      email: "dr.rao@digitalfueled.com",
      department: "CARD",
      speciality: "Interventional Cardiology",
      qualifications: "MBBS, MD, DM (Cardiology)",
      registrationNo: "DMC/2009/14821",
      consultationFee: 1200,
      followUpFee: 700,
      slotMinutes: 20,
      bio: "Interventional cardiologist with a focus on complex coronary interventions and preventive cardiology.",
      sessions: [
        {
          dayOfWeek: 1,
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          slotMinutes: 20,
          maxPatients: 1,
          room: "OPD-201",
        },
        {
          dayOfWeek: 2,
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          slotMinutes: 20,
          maxPatients: 1,
          room: "OPD-201",
        },
        {
          dayOfWeek: 4,
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          slotMinutes: 20,
          maxPatients: 1,
          room: "OPD-201",
        },
        {
          dayOfWeek: 6,
          startMinute: 10 * 60,
          endMinute: 13 * 60,
          slotMinutes: 20,
          maxPatients: 1,
          room: "OPD-201",
        },
      ],
      exceptions: [
        {
          dayOffset: 3,
          type: "LEAVE",
          isFullDay: true,
          reason: "Cardiology conference",
        },
      ],
    },
    {
      email: "dr.menon@digitalfueled.com",
      department: "GENMED",
      speciality: "Internal Medicine",
      qualifications: "MBBS, MD (Internal Medicine)",
      registrationNo: "DMC/2011/20934",
      consultationFee: 800,
      followUpFee: 500,
      slotMinutes: 15,
      bio: "Physician covering diabetes, hypertension and general internal medicine clinics.",
      sessions: [
        {
          dayOfWeek: 1,
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          slotMinutes: 15,
          maxPatients: 2,
          room: "OPD-105",
        },
        {
          dayOfWeek: 2,
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          slotMinutes: 15,
          maxPatients: 2,
          room: "OPD-105",
        },
        {
          dayOfWeek: 3,
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          slotMinutes: 15,
          maxPatients: 2,
          room: "OPD-105",
        },
        {
          dayOfWeek: 4,
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          slotMinutes: 15,
          maxPatients: 2,
          room: "OPD-105",
        },
        {
          dayOfWeek: 5,
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          slotMinutes: 15,
          maxPatients: 2,
          room: "OPD-105",
        },
        {
          dayOfWeek: 6,
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          slotMinutes: 15,
          maxPatients: 2,
          room: "OPD-105",
        },
        {
          dayOfWeek: 2,
          startMinute: 17 * 60,
          endMinute: 19 * 60,
          slotMinutes: 15,
          maxPatients: 1,
          room: "OPD-105",
        },
        {
          dayOfWeek: 4,
          startMinute: 17 * 60,
          endMinute: 19 * 60,
          slotMinutes: 15,
          maxPatients: 1,
          room: "OPD-105",
        },
      ],
      exceptions: [
        {
          dayOffset: 2,
          type: "BLOCK",
          isFullDay: false,
          startMinute: 11 * 60,
          endMinute: 13 * 60,
          reason: "Ward rounds",
        },
      ],
    },
    {
      email: "dr.khanna@digitalfueled.com",
      department: "ORTHO",
      speciality: "Joint Replacement & Sports Medicine",
      qualifications: "MBBS, MS (Orthopaedics), Fellowship in Arthroplasty",
      registrationNo: "DMC/2009/17702",
      consultationFee: 1000,
      followUpFee: 600,
      slotMinutes: 20,
      bio: "Orthopaedic surgeon with fifteen years in knee and hip replacement, arthroscopy and sports injuries. Runs the hospital's fracture and joint-pain clinics.",
      sessions: [
        { dayOfWeek: 1, startMinute: 600, endMinute: 840, slotMinutes: 20, maxPatients: 1, room: "OPD-112" },
        { dayOfWeek: 3, startMinute: 600, endMinute: 840, slotMinutes: 20, maxPatients: 1, room: "OPD-112" },
        { dayOfWeek: 5, startMinute: 600, endMinute: 840, slotMinutes: 20, maxPatients: 1, room: "OPD-112" },
        { dayOfWeek: 6, startMinute: 600, endMinute: 780, slotMinutes: 20, maxPatients: 1, room: "OPD-112" },
      ],
      exceptions: [],
    },
    {
      email: "dr.qureshi@digitalfueled.com",
      department: "PAED",
      speciality: "Paediatrics & Neonatology",
      qualifications: "MBBS, MD (Paediatrics), Fellowship in Neonatology",
      registrationNo: "DMC/2013/24418",
      consultationFee: 900,
      followUpFee: 500,
      slotMinutes: 15,
      bio: "Paediatrician caring for newborns through teenagers — vaccinations, growth and development, asthma and allergy, and newborn follow-up.",
      sessions: [
        { dayOfWeek: 1, startMinute: 570, endMinute: 810, slotMinutes: 15, maxPatients: 1, room: "OPD-301" },
        { dayOfWeek: 2, startMinute: 570, endMinute: 810, slotMinutes: 15, maxPatients: 1, room: "OPD-301" },
        { dayOfWeek: 3, startMinute: 570, endMinute: 810, slotMinutes: 15, maxPatients: 1, room: "OPD-301" },
        { dayOfWeek: 4, startMinute: 570, endMinute: 810, slotMinutes: 15, maxPatients: 1, room: "OPD-301" },
        { dayOfWeek: 5, startMinute: 570, endMinute: 810, slotMinutes: 15, maxPatients: 1, room: "OPD-301" },
        { dayOfWeek: 6, startMinute: 570, endMinute: 810, slotMinutes: 15, maxPatients: 1, room: "OPD-301" },
      ],
      exceptions: [],
    },
    {
      email: "dr.bhatia@digitalfueled.com",
      department: "SURG",
      speciality: "Laparoscopic & GI Surgery",
      qualifications: "MBBS, MS (General Surgery), FMAS",
      registrationNo: "DMC/2010/19053",
      consultationFee: 1000,
      followUpFee: 600,
      slotMinutes: 20,
      bio: "General and laparoscopic surgeon — gallbladder, hernia, appendix and GI procedures, with a day-care approach wherever it is safe.",
      sessions: [
        { dayOfWeek: 2, startMinute: 660, endMinute: 900, slotMinutes: 20, maxPatients: 1, room: "OPD-214" },
        { dayOfWeek: 4, startMinute: 660, endMinute: 900, slotMinutes: 20, maxPatients: 1, room: "OPD-214" },
        { dayOfWeek: 6, startMinute: 660, endMinute: 840, slotMinutes: 20, maxPatients: 1, room: "OPD-214" },
      ],
      exceptions: [],
    },
    {
      email: "dr.kapoor@digitalfueled.com",
      department: "GENMED",
      speciality: "Diabetes & Endocrinology",
      qualifications: "MBBS, MD (Medicine), CCEBDM",
      registrationNo: "DMC/2014/26671",
      consultationFee: 700,
      followUpFee: 400,
      slotMinutes: 15,
      bio: "Physician focused on diabetes, thyroid and metabolic health. Holds evening clinics for working patients.",
      sessions: [
        { dayOfWeek: 1, startMinute: 960, endMinute: 1140, slotMinutes: 15, maxPatients: 1, room: "OPD-106" },
        { dayOfWeek: 2, startMinute: 960, endMinute: 1140, slotMinutes: 15, maxPatients: 1, room: "OPD-106" },
        { dayOfWeek: 3, startMinute: 960, endMinute: 1140, slotMinutes: 15, maxPatients: 1, room: "OPD-106" },
        { dayOfWeek: 4, startMinute: 960, endMinute: 1140, slotMinutes: 15, maxPatients: 1, room: "OPD-106" },
        { dayOfWeek: 5, startMinute: 960, endMinute: 1140, slotMinutes: 15, maxPatients: 1, room: "OPD-106" },
      ],
      exceptions: [],
    },
  ]

  const doctorProfileByEmail = new Map<
    string,
    {
      id: string
      slotMinutes: number
      room: string | null
      consultationFee: number
    }
  >()

  for (const seed of DOCTOR_SEED) {
    const staff = await prisma.user.findUnique({ where: { email: seed.email } })
    if (!staff) continue

    const profile = await prisma.doctorProfile.upsert({
      where: { userId: staff.id },
      update: {
        speciality: seed.speciality,
        qualifications: seed.qualifications,
        registrationNo: seed.registrationNo,
        bio: seed.bio,
        consultationFee: seed.consultationFee,
        followUpFee: seed.followUpFee,
        slotMinutes: seed.slotMinutes,
        isAcceptingAppointments: true,
        isActive: true,
      },
      create: {
        userId: staff.id,
        facilityId: facility.id,
        departmentId: departmentByCode.get(seed.department) ?? null,
        speciality: seed.speciality,
        qualifications: seed.qualifications,
        registrationNo: seed.registrationNo,
        bio: seed.bio,
        consultationFee: seed.consultationFee,
        followUpFee: seed.followUpFee,
        slotMinutes: seed.slotMinutes,
      },
    })

    // Templates are replaced wholesale so edits in the seed stay authoritative.
    await prisma.doctorSchedule.deleteMany({
      where: { doctorProfileId: profile.id },
    })
    await prisma.doctorSchedule.createMany({
      data: seed.sessions.map((session) => ({
        doctorProfileId: profile.id,
        facilityId: facility.id,
        dayOfWeek: session.dayOfWeek,
        startMinute: session.startMinute,
        endMinute: session.endMinute,
        slotMinutes: session.slotMinutes,
        maxPatients: session.maxPatients,
        room: session.room,
      })),
    })

    for (const exception of seed.exceptions) {
      const date = dateOnlyUtc(
        addDaysISO(todayISO(timezone), exception.dayOffset)
      )
      const existing = await prisma.scheduleException.findFirst({
        where: { doctorProfileId: profile.id, date },
      })
      if (existing) continue
      await prisma.scheduleException.create({
        data: {
          doctorProfileId: profile.id,
          date,
          type: exception.type,
          isFullDay: exception.isFullDay,
          startMinute: exception.startMinute ?? null,
          endMinute: exception.endMinute ?? null,
          reason: exception.reason,
        },
      })
    }

    doctorProfileByEmail.set(seed.email, {
      id: profile.id,
      slotMinutes: seed.slotMinutes,
      room: seed.sessions[0]?.room ?? null,
      consultationFee: seed.consultationFee,
    })
  }

  console.log(
    `  ✓ doctor profiles: ${doctorProfileByEmail.size} with clinic templates`
  )

  // ─── Appointments & OPD tokens ─────────────────────────────────────────────
  const appointmentCount = await prisma.appointment.count()
  const patients = await prisma.patient.findMany({
    orderBy: { mrn: "asc" },
    take: 10,
    select: { id: true, facilityId: true },
  })

  if (appointmentCount === 0 && patients.length >= 6) {
    const RAO = "dr.rao@digitalfueled.com"
    const MENON = "dr.menon@digitalfueled.com"
    const today = todayISO(timezone)
    const year = new Date().getUTCFullYear()
    let appointmentValue = 1
    const tokenCounters = new Map<string, number>()

    // A seeded appointment must sit on a slot the clinic actually generates, so a
    // booking whose day or time falls outside the doctor's roster is moved to the
    // next date that carries a matching window. That keeps the seeded day sheets
    // and the live booking grid in agreement.
    async function snapToRoster(
      doctorProfileId: string,
      dateISO: string,
      startMinute: number
    ): Promise<string | null> {
      const schedules = await prisma.doctorSchedule.findMany({
        where: { doctorProfileId, isActive: true },
        select: { dayOfWeek: true, startMinute: true, endMinute: true, slotMinutes: true },
      })
      const fullDayLeaves = await prisma.scheduleException.findMany({
        where: {
          doctorProfileId,
          isFullDay: true,
          date: { in: Array.from({ length: 15 }, (_, i) => dateOnlyUtc(addDaysISO(dateISO, i))) },
        },
        select: { date: true },
      })
      const leaveDays = new Set(fullDayLeaves.map((row) => row.date.toISOString().slice(0, 10)))

      for (let offset = 0; offset < 15; offset += 1) {
        const candidate = addDaysISO(dateISO, offset)
        if (leaveDays.has(candidate)) continue
        const dayOfWeek = new Date(`${candidate}T00:00:00.000Z`).getUTCDay()
        for (const window of schedules.filter((row) => row.dayOfWeek === dayOfWeek)) {
          const aligned =
            startMinute >= window.startMinute &&
            startMinute < window.endMinute &&
            (startMinute - window.startMinute) % window.slotMinutes === 0
          if (aligned) return candidate
        }
      }
      return null
    }

    const claimedSlots = new Set<string>()
    const daysBetweenISO = (from: string, to: string) =>
      Math.round(
        (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
      )

    /** Guarantees the doctor has a clinic window today that covers `startMinute`. */
    async function ensureClinicToday(doctorProfileId: string, startMinute: number) {
      const onRoster = (await snapToRoster(doctorProfileId, today, startMinute)) === today
      if (onRoster) return
      const date = dateOnlyUtc(today)
      const existing = await prisma.scheduleException.findFirst({
        where: { doctorProfileId, date, type: "EXTRA" },
      })
      if (existing) return
      await prisma.scheduleException.create({
        data: {
          doctorProfileId,
          date,
          type: "EXTRA",
          isFullDay: false,
          startMinute: 9 * 60,
          endMinute: 13 * 60,
          reason: "Additional OPD session",
        },
      })
    }

    function nextTokenNo(doctorKey: string, dateISO: string) {
      const key = `${doctorKey}:${dateISO}`
      const current = tokenCounters.get(key) ?? 0
      tokenCounters.set(key, current + 1)
      return current + 1
    }

    async function book(input: {
      doctorEmail: string
      patientIndex: number
      dayOffset: number
      startMinute: number
      type?: "NEW" | "FOLLOW_UP" | "PROCEDURE" | "TELECONSULT"
      status?:
        | "BOOKED"
        | "CHECKED_IN"
        | "IN_CONSULTATION"
        | "COMPLETED"
        | "CANCELLED"
        | "NO_SHOW"
      tokenStatus?:
        "WAITING" | "CALLED" | "IN_CONSULTATION" | "COMPLETED" | "SKIPPED"
      seriesId?: string
      reason?: string
    }) {
      const doctor = doctorProfileByEmail.get(input.doctorEmail)
      const patient = patients[input.patientIndex % patients.length]
      if (!doctor || !patient) return

      const requestedISO = addDaysISO(today, input.dayOffset)
      // Past-dated rows (a no-show from earlier in the week) are kept where they are.
      // Today's clinic stays on today — if the doctor's weekly template has no
      // session today, an EXTRA clinic is opened so the live queue is real.
      // Forward bookings are snapped onto the roster, skipping slots already taken.
      let dateISO: string
      if (input.dayOffset < 0) {
        dateISO = requestedISO
      } else if (input.dayOffset === 0) {
        dateISO = requestedISO
        await ensureClinicToday(doctor.id, input.startMinute)
      } else {
        dateISO = requestedISO
        for (let attempt = 0; attempt < 15; attempt += 1) {
          const snapped =
            (await snapToRoster(doctor.id, addDaysISO(requestedISO, attempt), input.startMinute)) ??
            requestedISO
          if (!claimedSlots.has(`${doctor.id}:${snapped}:${input.startMinute}`)) {
            dateISO = snapped
            break
          }
          attempt = Math.max(attempt, daysBetweenISO(requestedISO, snapped))
        }
      }
      claimedSlots.add(`${doctor.id}:${dateISO}:${input.startMinute}`)
      const duration = doctor.slotMinutes
      const start = zonedMinutesToUtc(dateISO, input.startMinute, timezone)
      const status = input.status ?? "BOOKED"
      const appointmentNo = `APT-${year}-${String(appointmentValue).padStart(6, "0")}`
      appointmentValue += 1

      const appointment = await prisma.appointment.create({
        data: {
          appointmentNo,
          organizationId: organization.id,
          facilityId: patient.facilityId ?? facility.id,
          patientId: patient.id,
          doctorProfileId: doctor.id,
          departmentId:
            departmentByCode.get(
              input.doctorEmail === RAO ? "CARD" : "GENMED"
            ) ?? null,
          scheduledDate: dateOnlyUtc(dateISO),
          scheduledStart: start,
          scheduledEnd: new Date(start.getTime() + duration * 60_000),
          type: input.type ?? "NEW",
          status,
          source: "WALK_IN",
          reason: input.reason ?? null,
          fee: doctor.consultationFee,
          room: doctor.room,
          seriesId: input.seriesId ?? null,
          checkedInAt:
            status === "CHECKED_IN" ||
            status === "IN_CONSULTATION" ||
            status === "COMPLETED"
              ? start
              : null,
          startedAt:
            status === "IN_CONSULTATION" || status === "COMPLETED"
              ? start
              : null,
          completedAt:
            status === "COMPLETED"
              ? new Date(start.getTime() + duration * 60_000)
              : null,
        },
      })

      if (input.tokenStatus) {
        const tokenNo = nextTokenNo(input.doctorEmail, dateISO)
        await prisma.opdToken.create({
          data: {
            tokenNo,
            tokenDate: dateOnlyUtc(dateISO),
            facilityId: patient.facilityId ?? facility.id,
            patientId: patient.id,
            doctorProfileId: doctor.id,
            departmentId: appointment.departmentId,
            appointmentId: appointment.id,
            status: input.tokenStatus,
            priority: 0,
            issuedAt: start,
            calledAt: input.tokenStatus === "WAITING" ? null : start,
            startedAt:
              input.tokenStatus === "IN_CONSULTATION" ||
              input.tokenStatus === "COMPLETED"
                ? start
                : null,
            completedAt:
              input.tokenStatus === "COMPLETED"
                ? new Date(start.getTime() + duration * 60_000)
                : null,
          },
        })
      }
    }

    // A recurring cardiology series: 3 weekly follow-ups starting in 4 days.
    const RAO_ID = doctorProfileByEmail.get(RAO)!.id
    const seriesStart =
      (await snapToRoster(RAO_ID, addDaysISO(today, 5), 11 * 60 + 20)) ??
      addDaysISO(today, 5)
    const series = await prisma.appointmentSeries.create({
      data: {
        organizationId: organization.id,
        patientId: patients[0].id,
        doctorProfileId: RAO_ID,
        pattern: "WEEKLY",
        interval: 1,
        occurrences: 3,
        startDate: dateOnlyUtc(seriesStart),
        startMinute: 11 * 60 + 20,
        type: "FOLLOW_UP",
        reason: "Post-angioplasty review",
      },
    })

    // Today — Dr. Rao's morning clinic
    await book({
      doctorEmail: RAO,
      patientIndex: 0,
      dayOffset: 0,
      startMinute: 9 * 60,
      status: "COMPLETED",
      tokenStatus: "COMPLETED",
      reason: "Chest pain follow-up",
    })
    await book({
      doctorEmail: RAO,
      patientIndex: 1,
      dayOffset: 0,
      startMinute: 9 * 60 + 20,
      status: "IN_CONSULTATION",
      tokenStatus: "IN_CONSULTATION",
      reason: "Palpitations",
    })
    await book({
      doctorEmail: RAO,
      patientIndex: 2,
      dayOffset: 0,
      startMinute: 9 * 60 + 40,
      status: "CHECKED_IN",
      tokenStatus: "WAITING",
      reason: "Hypertension review",
    })
    await book({
      doctorEmail: RAO,
      patientIndex: 3,
      dayOffset: 0,
      startMinute: 10 * 60,
      status: "CHECKED_IN",
      tokenStatus: "WAITING",
      reason: "ECG review",
    })
    await book({
      doctorEmail: RAO,
      patientIndex: 4,
      dayOffset: 0,
      startMinute: 11 * 60,
      reason: "Second opinion",
    })

    // Today — Dr. Menon's clinic
    await book({
      doctorEmail: MENON,
      patientIndex: 5,
      dayOffset: 0,
      startMinute: 9 * 60,
      status: "COMPLETED",
      tokenStatus: "COMPLETED",
      reason: "Diabetes review",
    })
    await book({
      doctorEmail: MENON,
      patientIndex: 6,
      dayOffset: 0,
      startMinute: 9 * 60 + 15,
      status: "CHECKED_IN",
      tokenStatus: "CALLED",
      reason: "Fever",
    })
    await book({
      doctorEmail: MENON,
      patientIndex: 7,
      dayOffset: 0,
      startMinute: 9 * 60 + 30,
      status: "CHECKED_IN",
      tokenStatus: "WAITING",
      reason: "Thyroid review",
    })
    await book({
      doctorEmail: MENON,
      patientIndex: 0,
      dayOffset: 0,
      startMinute: 10 * 60,
      type: "FOLLOW_UP",
      reason: "Lab report review",
    })

    // Next few days
    await book({
      doctorEmail: RAO,
      patientIndex: 1,
      dayOffset: 1,
      startMinute: 9 * 60,
      reason: "Angiography discussion",
    })
    await book({
      doctorEmail: RAO,
      patientIndex: 6,
      dayOffset: 1,
      startMinute: 9 * 60 + 20,
      reason: "Chest discomfort",
    })
    await book({
      doctorEmail: MENON,
      patientIndex: 2,
      dayOffset: 1,
      startMinute: 9 * 60,
      type: "FOLLOW_UP",
      reason: "BP recheck",
    })
    await book({
      doctorEmail: MENON,
      patientIndex: 4,
      dayOffset: 2,
      startMinute: 10 * 60,
      reason: "General check-up",
    })
    await book({
      doctorEmail: MENON,
      patientIndex: 7,
      dayOffset: 3,
      startMinute: 17 * 60,
      reason: "Evening clinic",
    })

    // The series itself
    for (let index = 0; index < 3; index += 1) {
      await book({
        doctorEmail: RAO,
        patientIndex: 0,
        dayOffset: 5 + index * 7,
        startMinute: 11 * 60 + 20,
        type: "FOLLOW_UP",
        seriesId: series.id,
        reason: "Post-angioplasty review",
      })
    }

    // A no-show from earlier in the week, so the day sheet has every status.
    await book({
      doctorEmail: MENON,
      patientIndex: 3,
      dayOffset: -2,
      startMinute: 9 * 60,
      status: "NO_SHOW",
      reason: "Routine review",
    })

    await prisma.numberSequence.update({
      where: { key: "appointment" },
      data: { nextValue: appointmentValue, year },
    })

    console.log(
      `  ✓ appointments: ${appointmentValue - 1} across today and the coming week`
    )
  } else {
    console.log(
      `  • appointments: ${appointmentCount} already present — skipped`
    )
  }

  // ─── Wards & beds ──────────────────────────────────────────────────────────
  const WARD_SEED = [
    {
      code: "GW-M",
      name: "General Ward — Male",
      type: "GENERAL" as const,
      floor: "1",
      department: "GENMED",
      beds: 12,
      rate: 1800,
      roomPrefix: "1",
    },
    {
      code: "GW-F",
      name: "General Ward — Female",
      type: "GENERAL" as const,
      floor: "1",
      department: "GENMED",
      beds: 12,
      rate: 1800,
      roomPrefix: "2",
    },
    {
      code: "PVT",
      name: "Private Rooms",
      type: "PRIVATE" as const,
      floor: "3",
      department: "CARD",
      beds: 8,
      rate: 6500,
      roomPrefix: "3",
    },
    {
      code: "ICU",
      name: "Intensive Care Unit",
      type: "ICU" as const,
      floor: "4",
      department: "CARD",
      beds: 6,
      rate: 12000,
      roomPrefix: "4",
    },
    {
      code: "HDU",
      name: "High Dependency Unit",
      type: "HDU" as const,
      floor: "4",
      department: "GENMED",
      beds: 4,
      rate: 7500,
      roomPrefix: "5",
    },
    {
      code: "MAT",
      name: "Maternity Ward",
      type: "MATERNITY" as const,
      floor: "2",
      department: "OBGY",
      beds: 6,
      rate: 3500,
      roomPrefix: "6",
    },
  ]

  const wardIds = new Map<string, string>()

  for (const seed of WARD_SEED) {
    const ward = await prisma.ward.upsert({
      where: { facilityId_code: { facilityId: facility.id, code: seed.code } },
      update: { name: seed.name, type: seed.type, floor: seed.floor },
      create: {
        facilityId: facility.id,
        departmentId: departmentByCode.get(seed.department) ?? null,
        code: seed.code,
        name: seed.name,
        type: seed.type,
        floor: seed.floor,
      },
    })
    wardIds.set(seed.code, ward.id)

    const existingBeds = await prisma.bed.count({ where: { wardId: ward.id } })
    if (existingBeds === 0) {
      await prisma.bed.createMany({
        data: Array.from({ length: seed.beds }, (_, index) => ({
          wardId: ward.id,
          code: `${seed.code}-${String(index + 1).padStart(2, "0")}`,
          roomNo: `${seed.roomPrefix}${String(Math.floor(index / 2) + 1).padStart(2, "0")}`,
          dailyRate: seed.rate,
        })),
      })
    }
  }

  const bedCount = await prisma.bed.count({
    where: { ward: { facilityId: facility.id } },
  })
  console.log(`  ✓ wards: ${WARD_SEED.length} (${bedCount} beds)`)

  // ─── Encounter numbering for existing OPD visits ───────────────────────────
  // Patients already in consultation get a chart so the workspace is not empty.
  const startedVisits = await prisma.appointment.findMany({
    where: { status: "IN_CONSULTATION" },
    take: 5,
    select: {
      id: true,
      patientId: true,
      facilityId: true,
      organizationId: true,
      doctorProfileId: true,
      departmentId: true,
    },
  })

  let encountersCreated = 0
  for (const visit of startedVisits) {
    const existing = await prisma.encounter.findUnique({
      where: { appointmentId: visit.id },
      select: { id: true },
    })
    if (existing) continue

    const sequence = await prisma.numberSequence.update({
      where: { key: "emr.encounter" },
      data: { nextValue: { increment: 1 } },
    })
    const value = sequence.nextValue - 1
    const encounterNo = `ENC-${new Date().getUTCFullYear()}-${String(value).padStart(6, "0")}`

    const encounter = await prisma.encounter.create({
      data: {
        encounterNo,
        organizationId: visit.organizationId,
        facilityId: visit.facilityId,
        patientId: visit.patientId,
        doctorProfileId: visit.doctorProfileId,
        departmentId: visit.departmentId,
        appointmentId: visit.id,
        type: "OPD",
        status: "IN_PROGRESS",
        chiefComplaint: "Review",
      },
    })

    await prisma.vitalSigns.create({
      data: {
        patientId: visit.patientId,
        encounterId: encounter.id,
        temperatureC: 37.1,
        pulse: 82,
        respRate: 16,
        systolic: 128,
        diastolic: 82,
        spo2: 98,
      },
    })
    encountersCreated += 1
  }
  console.log(
    `  ✓ encounters: ${encountersCreated} opened for visiting patients`
  )

  // ─── A live inpatient demo ─────────────────────────────────────────────────
  const admissionCount = await prisma.admission.count()
  if (admissionCount === 0 && patients.length >= 8) {
    const ipdSequenceStart =
      (
        await prisma.numberSequence.findUnique({
          where: { key: "ipd.admission" },
        })
      )?.nextValue ?? 1
    let admissionValue = ipdSequenceStart
    const year = String(new Date().getUTCFullYear()).slice(-2)
    const raoUserId =
      (
        await prisma.user.findUnique({
          where: { email: "dr.rao@digitalfueled.com" },
          select: { id: true },
        })
      )?.id ?? null

    async function admit(input: {
      bedCode: string
      patientIndex: number
      reason: string
      daysAgo: number
      type?: "ELECTIVE" | "EMERGENCY" | "DAYCARE" | "TRANSFER_IN"
      note: string
      diagnosis: { code: string; description: string }
      vitals?: {
        temperatureC: number
        pulse: number
        systolic: number
        diastolic: number
        spo2: number
      }
      order?: {
        type: "LAB" | "RADIOLOGY" | "PHARMACY"
        summary: string
        priority?: "ROUTINE" | "URGENT" | "STAT"
      }
    }) {
      const patient = patients[input.patientIndex % patients.length]
      const bed = await prisma.bed.findFirst({
        where: { code: input.bedCode, ward: { facilityId: facility.id } },
        include: { ward: true },
      })
      if (!patient || !bed) return null

      const admittedAt = new Date(Date.now() - input.daysAgo * 86_400_000)
      const admissionNo = `IPD-${year}-${String(admissionValue).padStart(5, "0")}`
      admissionValue += 1

      const admission = await prisma.admission.create({
        data: {
          admissionNo,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patient.id,
          departmentId: bed.ward.departmentId,
          wardId: bed.wardId,
          bedId: bed.id,
          admittingDoctorId: raoUserId,
          type: input.type ?? "ELECTIVE",
          status: "ADMITTED",
          admittedAt,
          expectedStayDays: 4,
          reason: input.reason,
          depositAmount: 20000,
        },
      })

      await prisma.bedAssignment.create({
        data: {
          bedId: bed.id,
          admissionId: admission.id,
          patientId: patient.id,
          startedAt: admittedAt,
          reason: "Admission",
        },
      })
      await prisma.bed.update({
        where: { id: bed.id },
        data: { status: "OCCUPIED" },
      })

      const encSequence = await prisma.numberSequence.update({
        where: { key: "emr.encounter" },
        data: { nextValue: { increment: 1 } },
      })
      const encValue = encSequence.nextValue - 1
      const encounter = await prisma.encounter.create({
        data: {
          encounterNo: `ENC-${new Date().getUTCFullYear()}-${String(encValue).padStart(6, "0")}`,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patient.id,
          doctorProfileId:
            doctorProfileByEmail.get("dr.rao@digitalfueled.com")?.id ?? null,
          departmentId: bed.ward.departmentId,
          admissionId: admission.id,
          type: "IPD",
          status: "IN_PROGRESS",
          chiefComplaint: input.reason,
          startedAt: admittedAt,
        },
      })

      await prisma.clinicalNote.create({
        data: {
          encounterId: encounter.id,
          admissionId: admission.id,
          patientId: patient.id,
          type: "ADMISSION",
          status: "SIGNED",
          title: "Admission note",
          body: input.note,
          signedAt: admittedAt,
        },
      })

      await prisma.diagnosis.create({
        data: {
          encounterId: encounter.id,
          admissionId: admission.id,
          patientId: patient.id,
          code: input.diagnosis.code,
          description: input.diagnosis.description,
          type: "PRIMARY",
          certainty: "CONFIRMED",
          diagnosedAt: admittedAt,
        },
      })

      if (input.vitals) {
        await prisma.vitalSigns.create({
          data: {
            patientId: patient.id,
            encounterId: encounter.id,
            admissionId: admission.id,
            recordedAt: new Date(admittedAt.getTime() + 3_600_000),
            ...input.vitals,
          },
        })
      }

      if (input.order) {
        const orderSequence = await prisma.numberSequence.update({
          where: { key: "clinical.order" },
          data: { nextValue: { increment: 1 } },
        })
        const orderValue = orderSequence.nextValue - 1
        await prisma.clinicalOrder.create({
          data: {
            orderNo: `ORD-${year}-${String(orderValue).padStart(6, "0")}`,
            organizationId: organization.id,
            facilityId: facility.id,
            patientId: patient.id,
            encounterId: encounter.id,
            admissionId: admission.id,
            type: input.order.type,
            priority: input.order.priority ?? "ROUTINE",
            status: "ORDERED",
            summary: input.order.summary,
            orderedAt: new Date(admittedAt.getTime() + 3_600_000),
          },
        })
        await prisma.numberSequence.update({
          where: { key: "clinical.order" },
          data: { nextValue: orderValue + 1 },
        })
      }

      return admission
    }

    await admit({
      bedCode: "ICU-01",
      patientIndex: 0,
      reason: "Acute decompensated heart failure",
      daysAgo: 2,
      type: "EMERGENCY",
      note: "Admitted via emergency with breathlessness and orthopnoea. Started on IV diuretics and oxygen. Monitor urine output hourly.",
      diagnosis: {
        code: "I50.9",
        description: "Congestive heart failure, unspecified",
      },
      vitals: {
        temperatureC: 37.4,
        pulse: 104,
        systolic: 96,
        diastolic: 62,
        spo2: 92,
      },
      order: { type: "LAB", summary: "NT-proBNP", priority: "STAT" },
    })

    await admit({
      bedCode: "PVT-01",
      patientIndex: 2,
      reason: "Chest pain, rule out acute coronary syndrome",
      daysAgo: 1,
      note: "Admitted for observation. Serial troponins and ECGs. Pain-free since admission.",
      diagnosis: { code: "R07.9", description: "Chest pain, unspecified" },
      vitals: {
        temperatureC: 36.9,
        pulse: 76,
        systolic: 138,
        diastolic: 86,
        spo2: 98,
      },
      order: { type: "RADIOLOGY", summary: "Chest X-ray PA" },
    })

    await admit({
      bedCode: "GW-M-03",
      patientIndex: 4,
      reason: "Uncontrolled type 2 diabetes with cellulitis",
      daysAgo: 4,
      note: "Admitted for IV antibiotics and insulin titration. Wound review daily.",
      diagnosis: {
        code: "E11.9",
        description: "Type 2 diabetes mellitus without complications",
      },
      vitals: {
        temperatureC: 38.2,
        pulse: 96,
        systolic: 126,
        diastolic: 78,
        spo2: 97,
      },
      order: { type: "PHARMACY", summary: "Inj. Ceftriaxone 1 g IV BD" },
    })

    await admit({
      bedCode: "MAT-01",
      patientIndex: 6,
      reason: "Post-partum observation, day 1",
      daysAgo: 1,
      note: "Normal vaginal delivery. Mother and baby stable. Breastfeeding support in place.",
      diagnosis: {
        code: "Z39.0",
        description: "Care and examination immediately after delivery",
      },
      vitals: {
        temperatureC: 36.8,
        pulse: 84,
        systolic: 118,
        diastolic: 74,
        spo2: 99,
      },
    })

    await prisma.numberSequence.update({
      where: { key: "ipd.admission" },
      data: { nextValue: admissionValue, year: new Date().getUTCFullYear() },
    })

    console.log(
      `  ✓ admissions: ${admissionValue - ipdSequenceStart} inpatients with charts`
    )
  } else {
    console.log(`  • admissions: ${admissionCount} already present — skipped`)
  }

  // ─── Diagnostics catalogue ────────────────────────────────────────────────
  const raoUserIdForDiagnostics =
    (
      await prisma.user.findUnique({
        where: { email: "dr.rao@digitalfueled.com" },
        select: { id: true },
      })
    )?.id ?? null
  const LAB_TESTS = [
    // code, name, category, specimen, unit, refLow, refHigh, criticalLow, criticalHigh, price
    ["HB", "Haemoglobin", "HAEMATOLOGY", "BLOOD", "g/dL", 12, 16, 7, 20, 120],
    [
      "TLC",
      "Total leucocyte count",
      "HAEMATOLOGY",
      "BLOOD",
      "/µL",
      4000,
      11000,
      1500,
      30000,
      120,
    ],
    [
      "PLT",
      "Platelet count",
      "HAEMATOLOGY",
      "BLOOD",
      "/µL",
      150000,
      450000,
      20000,
      1000000,
      150,
    ],
    [
      "ESR",
      "Erythrocyte sedimentation rate",
      "HAEMATOLOGY",
      "BLOOD",
      "mm/hr",
      0,
      20,
      null,
      null,
      100,
    ],
    [
      "PT_INR",
      "Prothrombin time / INR",
      "HAEMATOLOGY",
      "PLASMA",
      "INR",
      0.8,
      1.2,
      null,
      3,
      300,
    ],
    [
      "FBS",
      "Fasting blood sugar",
      "BIOCHEMISTRY",
      "SERUM",
      "mg/dL",
      70,
      100,
      40,
      400,
      90,
    ],
    [
      "PPBS",
      "Post-prandial blood sugar",
      "BIOCHEMISTRY",
      "SERUM",
      "mg/dL",
      70,
      140,
      40,
      500,
      90,
    ],
    [
      "HBA1C",
      "Glycated haemoglobin (HbA1c)",
      "BIOCHEMISTRY",
      "BLOOD",
      "%",
      4,
      5.7,
      null,
      null,
      600,
    ],
    [
      "UREA",
      "Blood urea",
      "BIOCHEMISTRY",
      "SERUM",
      "mg/dL",
      15,
      40,
      null,
      200,
      110,
    ],
    [
      "CREAT",
      "Serum creatinine",
      "BIOCHEMISTRY",
      "SERUM",
      "mg/dL",
      0.6,
      1.3,
      null,
      6,
      110,
    ],
    [
      "NA",
      "Sodium",
      "BIOCHEMISTRY",
      "SERUM",
      "mmol/L",
      135,
      145,
      120,
      160,
      130,
    ],
    [
      "K",
      "Potassium",
      "BIOCHEMISTRY",
      "SERUM",
      "mmol/L",
      3.5,
      5.1,
      2.5,
      6.5,
      130,
    ],
    ["CA", "Calcium", "BIOCHEMISTRY", "SERUM", "mg/dL", 8.5, 10.5, 6, 13, 140],
    [
      "BIL_T",
      "Total bilirubin",
      "BIOCHEMISTRY",
      "SERUM",
      "mg/dL",
      0.2,
      1.2,
      null,
      15,
      130,
    ],
    [
      "ALT",
      "Alanine transaminase (SGPT)",
      "BIOCHEMISTRY",
      "SERUM",
      "U/L",
      7,
      56,
      null,
      1000,
      130,
    ],
    [
      "AST",
      "Aspartate transaminase (SGOT)",
      "BIOCHEMISTRY",
      "SERUM",
      "U/L",
      10,
      40,
      null,
      1000,
      130,
    ],
    [
      "ALB",
      "Serum albumin",
      "BIOCHEMISTRY",
      "SERUM",
      "g/dL",
      3.5,
      5.2,
      1.5,
      null,
      140,
    ],
    [
      "CRP",
      "C-reactive protein",
      "BIOCHEMISTRY",
      "SERUM",
      "mg/L",
      0,
      5,
      null,
      null,
      450,
    ],
    [
      "TROP_I",
      "Troponin I",
      "BIOCHEMISTRY",
      "SERUM",
      "ng/mL",
      0,
      0.04,
      null,
      0.5,
      900,
    ],
    [
      "TSH",
      "Thyroid stimulating hormone",
      "BIOCHEMISTRY",
      "SERUM",
      "µIU/mL",
      0.4,
      4.2,
      null,
      null,
      500,
    ],
    [
      "ABG",
      "Arterial blood gas",
      "BIOCHEMISTRY",
      "BLOOD",
      "pH",
      7.35,
      7.45,
      7.2,
      7.55,
      800,
    ],
    [
      "PT_CULT",
      "Prothrombin time",
      "HAEMATOLOGY",
      "PLASMA",
      "sec",
      11,
      13.5,
      null,
      null,
      200,
    ],
  ] as const

  const LAB_TEXT_TESTS = [
    ["URINE_RM", "Urine routine & microscopy", "URINALYSIS", "URINE", 150],
    ["URINE_CS", "Urine culture & sensitivity", "MICROBIOLOGY", "URINE", 700],
    ["BLOOD_CS", "Blood culture & sensitivity", "MICROBIOLOGY", "BLOOD", 900],
    ["SPUTUM_AFB", "Sputum for AFB", "MICROBIOLOGY", "SPUTUM", 400],
    ["MALARIA", "Malaria parasite smear", "MICROBIOLOGY", "BLOOD", 250],
    ["HIV", "HIV I & II (ELISA)", "SEROLOGY", "SERUM", 600],
    ["HBSAG", "Hepatitis B surface antigen", "SEROLOGY", "SERUM", 550],
    ["DENGUE", "Dengue NS1 / IgM / IgG", "SEROLOGY", "SERUM", 900],
  ] as const

  let labTestCount = 0
  for (const [
    code,
    name,
    category,
    specimen,
    unit,
    refLow,
    refHigh,
    criticalLow,
    criticalHigh,
    price,
  ] of LAB_TESTS) {
    await prisma.labTest.upsert({
      where: { organizationId_code: { organizationId: organization.id, code } },
      update: {
        name,
        category,
        specimen,
        unit,
        refLow,
        refHigh,
        criticalLow,
        criticalHigh,
        price,
      },
      create: {
        organizationId: organization.id,
        code,
        name,
        category,
        specimen,
        resultKind: "NUMERIC",
        unit,
        refLow,
        refHigh,
        criticalLow,
        criticalHigh,
        price,
        tatHours: category === "HAEMATOLOGY" ? 2 : 6,
      },
    })
    labTestCount += 1
  }

  for (const [code, name, category, specimen, price] of LAB_TEXT_TESTS) {
    await prisma.labTest.upsert({
      where: { organizationId_code: { organizationId: organization.id, code } },
      update: { name, category, specimen, price },
      create: {
        organizationId: organization.id,
        code,
        name,
        category,
        specimen,
        resultKind: "TEXT",
        refText: "Negative",
        price,
        tatHours: 48,
      },
    })
    labTestCount += 1
  }
  console.log(`  ✓ lab catalogue: ${labTestCount} tests`)

  const IMAGING_EXAMS = [
    ["XR_CHEST_PA", "Chest X-ray (PA view)", "X_RAY", "Chest", 450, 2],
    ["XR_ABDOMEN", "Abdomen X-ray (erect)", "X_RAY", "Abdomen", 450, 2],
    ["XR_KNEE", "Knee X-ray (AP/Lateral)", "X_RAY", "Knee", 500, 2],
    ["CT_HEAD", "CT brain (plain)", "CT", "Head", 3500, 4],
    ["CT_ABDO", "CT abdomen & pelvis (contrast)", "CT", "Abdomen", 7500, 6],
    ["MRI_LS", "MRI lumbosacral spine", "MRI", "Spine", 9000, 12],
    [
      "USG_ABDO",
      "Ultrasound abdomen & pelvis",
      "ULTRASOUND",
      "Abdomen",
      1400,
      2,
    ],
    ["USG_OBS", "Obstetric ultrasound", "ULTRASOUND", "Pelvis", 1600, 2],
    ["MAMMO", "Bilateral mammography", "MAMMOGRAPHY", "Breast", 3200, 6],
    ["DEXA", "DEXA bone density scan", "DEXA", "Spine / hip", 2800, 4],
  ] as const

  for (const [
    code,
    name,
    modality,
    bodyPart,
    price,
    tatHours,
  ] of IMAGING_EXAMS) {
    await prisma.radiologyExam.upsert({
      where: { organizationId_code: { organizationId: organization.id, code } },
      update: { name, modality, bodyPart, price, tatHours },
      create: {
        organizationId: organization.id,
        code,
        name,
        modality,
        bodyPart,
        price,
        tatHours,
        preparation:
          modality === "CT" || modality === "MRI"
            ? "Fast 4 hours. Remove metal objects. Bring previous reports."
            : null,
      },
    })
  }
  console.log(`  ✓ imaging catalogue: ${IMAGING_EXAMS.length} studies`)

  // ─── Live diagnostics work: pending, resulted and critical ────────────────
  const labOrderCount = await prisma.clinicalOrder.count({
    where: { type: "LAB", labItems: { some: {} } },
  })
  if (labOrderCount === 0) {
    const admissionRows = await prisma.admission.findMany({
      orderBy: { admittedAt: "asc" },
      select: {
        id: true,
        patientId: true,
        admittedAt: true,
        ward: { select: { code: true } },
        encounters: { select: { id: true }, take: 1 },
      },
    })
    const catalogue = new Map(
      (await prisma.labTest.findMany()).map((test) => [test.code, test])
    )
    const examsByCode = new Map(
      (await prisma.radiologyExam.findMany()).map((exam) => [exam.code, exam])
    )
    const year = String(new Date().getUTCFullYear()).slice(-2)

    async function createLabOrder(input: {
      patientId: string
      encounterId?: string | null
      admissionId?: string | null
      codes: string[]
      priority?: "ROUTINE" | "URGENT" | "STAT"
      orderedAt: Date
      collected?: boolean
      results?: Record<string, number | string>
      verified?: boolean
      criticalCode?: string
    }) {
      const tests = input.codes
        .map((code) => catalogue.get(code))
        .filter((test): test is NonNullable<typeof test> => Boolean(test))
      if (tests.length === 0) return null

      const sequence = await prisma.numberSequence.update({
        where: { key: "clinical.order" },
        data: { nextValue: { increment: 1 } },
      })
      const orderValue = sequence.nextValue - 1
      const order = await prisma.clinicalOrder.create({
        data: {
          orderNo: `ORD-${year}-${String(orderValue).padStart(6, "0")}`,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: input.patientId,
          encounterId: input.encounterId ?? null,
          admissionId: input.admissionId ?? null,
          type: "LAB",
          priority: input.priority ?? "ROUTINE",
          status: input.verified
            ? "COMPLETED"
            : input.results
              ? "IN_PROGRESS"
              : "ORDERED",
          summary:
            tests.length === 1
              ? tests[0].name
              : `${tests[0].name} +${tests.length - 1} more`,
          orderedById: raoUserIdForDiagnostics,
          orderedAt: input.orderedAt,
          startedAt: input.results ? input.orderedAt : null,
          completedAt: input.verified
            ? new Date(input.orderedAt.getTime() + 7_200_000)
            : null,
        },
        select: { id: true },
      })

      const sampleSequence = await prisma.numberSequence.update({
        where: { key: "lab.sample" },
        data: { nextValue: { increment: 1 } },
      })
      const sampleValue = sampleSequence.nextValue - 1
      const sample = await prisma.labSample.create({
        data: {
          sampleNo: `SMP-${year}-${String(sampleValue).padStart(6, "0")}`,
          orderId: order.id,
          patientId: input.patientId,
          specimen: tests[0].specimen,
          status: input.collected ? "RECEIVED" : "PENDING",
          collectedAt: input.collected ? input.orderedAt : null,
          receivedAt: input.collected ? input.orderedAt : null,
        },
        select: { id: true },
      })

      for (const test of tests) {
        const raw = input.results?.[test.code]
        const numeric = typeof raw === "number"
        const flag =
          numeric && test.refLow != null && test.refHigh != null
            ? raw < Number(test.refLow)
              ? test.criticalLow != null && raw <= Number(test.criticalLow)
                ? "CRITICAL_LOW"
                : "LOW"
              : raw > Number(test.refHigh)
                ? test.criticalHigh != null && raw >= Number(test.criticalHigh)
                  ? "CRITICAL_HIGH"
                  : "HIGH"
                : "NORMAL"
            : raw
              ? "ABNORMAL"
              : null

        await prisma.labOrderItem.create({
          data: {
            orderId: order.id,
            labTestId: test.id,
            testCode: test.code,
            testName: test.name,
            category: test.category,
            specimen: test.specimen,
            resultKind: test.resultKind,
            unit: test.unit,
            refLow: test.refLow,
            refHigh: test.refHigh,
            refText: test.refText,
            criticalLow: test.criticalLow,
            criticalHigh: test.criticalHigh,
            sampleId: sample.id,
            status: input.verified
              ? "VERIFIED"
              : input.results
                ? "RESULTED"
                : input.collected
                  ? "COLLECTED"
                  : "ORDERED",
            value: numeric ? raw : null,
            valueText: numeric ? null : raw ? String(raw) : null,
            flag,
            resultedAt: input.results ? input.orderedAt : null,
            verifiedAt: input.verified
              ? new Date(input.orderedAt.getTime() + 7_200_000)
              : null,
          },
        })
      }

      if (input.criticalCode) {
        const test = catalogue.get(input.criticalCode)
        const item = await prisma.labOrderItem.findFirst({
          where: { orderId: order.id, testCode: input.criticalCode },
          select: { id: true, value: true, unit: true, testName: true },
        })
        if (item && test) {
          await prisma.criticalAlert.create({
            data: {
              organizationId: organization.id,
              facilityId: facility.id,
              patientId: input.patientId,
              orderId: order.id,
              labItemId: item.id,
              status: "OPEN",
              message: `${item.testName} ${item.value} ${item.unit ?? ""} is outside the critical range.`,
              raisedAt: input.orderedAt,
            },
          })
        }
      }

      return order
    }

    const icu = admissionRows.find((row) => row.ward?.code === "ICU")
    const cardiac = admissionRows.find((row) => row.ward?.code === "PVT")
    const ward = admissionRows.find((row) => row.ward?.code === "GW-M")
    const maternity = admissionRows.find((row) => row.ward?.code === "MAT")

    if (icu) {
      const at = new Date(Date.now() - 20 * 3_600_000)
      await createLabOrder({
        patientId: icu.patientId,
        encounterId: icu.encounters[0]?.id ?? null,
        admissionId: icu.id,
        codes: ["NA", "K", "UREA", "CREAT", "ABG"],
        priority: "STAT",
        orderedAt: at,
        collected: true,
        results: { NA: 131, K: 6.8, UREA: 78, CREAT: 2.4, ABG: 7.28 },
        criticalCode: "K",
      })
      await createLabOrder({
        patientId: icu.patientId,
        encounterId: icu.encounters[0]?.id ?? null,
        admissionId: icu.id,
        codes: ["HB", "TLC", "PLT"],
        priority: "URGENT",
        orderedAt: new Date(Date.now() - 90 * 60_000),
        collected: true,
      })
    }

    if (cardiac) {
      await createLabOrder({
        patientId: cardiac.patientId,
        encounterId: cardiac.encounters[0]?.id ?? null,
        admissionId: cardiac.id,
        codes: ["TROP_I", "HB", "CRP"],
        priority: "URGENT",
        orderedAt: new Date(Date.now() - 5 * 3_600_000),
        collected: true,
        results: { TROP_I: 0.02, HB: 14.2, CRP: 3.1 },
        verified: true,
      })
    }

    if (ward) {
      await createLabOrder({
        patientId: ward.patientId,
        encounterId: ward.encounters[0]?.id ?? null,
        admissionId: ward.id,
        codes: ["FBS", "HBA1C", "URINE_RM"],
        orderedAt: new Date(Date.now() - 45 * 60_000),
      })
    }

    if (maternity) {
      await createLabOrder({
        patientId: maternity.patientId,
        encounterId: maternity.encounters[0]?.id ?? null,
        admissionId: maternity.id,
        codes: ["HB", "BLOOD_CS"],
        orderedAt: new Date(Date.now() - 3 * 3_600_000),
        collected: true,
        results: { HB: 10.8 },
      })
    }

    console.log("  ✓ lab orders: STAT, urgent, pending and verified examples")

    // Imaging: one reported with a signed report, one waiting to be scheduled.
    async function createImaging(input: {
      patientId: string
      encounterId?: string | null
      admissionId?: string | null
      code: string
      priority?: "ROUTINE" | "URGENT" | "STAT"
      orderedAt: Date
      performed?: boolean
      report?: {
        findings: string
        impression: string
        recommendation?: string
        critical?: boolean
      }
    }) {
      const exam = examsByCode.get(input.code)
      if (!exam) return null

      const sequence = await prisma.numberSequence.update({
        where: { key: "clinical.order" },
        data: { nextValue: { increment: 1 } },
      })
      const orderValue = sequence.nextValue - 1
      const order = await prisma.clinicalOrder.create({
        data: {
          orderNo: `ORD-${year}-${String(orderValue).padStart(6, "0")}`,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: input.patientId,
          encounterId: input.encounterId ?? null,
          admissionId: input.admissionId ?? null,
          type: "RADIOLOGY",
          priority: input.priority ?? "ROUTINE",
          status: input.report
            ? "COMPLETED"
            : input.performed
              ? "IN_PROGRESS"
              : "ORDERED",
          summary: exam.name,
          orderedById: raoUserIdForDiagnostics,
          orderedAt: input.orderedAt,
          startedAt: input.performed ? input.orderedAt : null,
          completedAt: input.report
            ? new Date(input.orderedAt.getTime() + 3_600_000)
            : null,
        },
        select: { id: true },
      })

      await prisma.radiologyStudy.create({
        data: {
          orderId: order.id,
          examId: exam.id,
          examCode: exam.code,
          examName: exam.name,
          modality: exam.modality,
          bodyPart: exam.bodyPart,
          status: input.report
            ? "VERIFIED"
            : input.performed
              ? "PERFORMED"
              : "REQUESTED",
          performedAt: input.performed ? input.orderedAt : null,
          findings: input.report?.findings ?? null,
          impression: input.report?.impression ?? null,
          recommendation: input.report?.recommendation ?? null,
          isCritical: input.report?.critical ?? false,
          reportedAt: input.report
            ? new Date(input.orderedAt.getTime() + 3_600_000)
            : null,
        },
      })
      return order
    }

    if (cardiac) {
      await createImaging({
        patientId: cardiac.patientId,
        encounterId: cardiac.encounters[0]?.id ?? null,
        admissionId: cardiac.id,
        code: "XR_CHEST_PA",
        priority: "URGENT",
        orderedAt: new Date(Date.now() - 6 * 3_600_000),
        performed: true,
        report: {
          findings:
            "Lungs are clear. No focal consolidation, pleural effusion or pneumothorax. Cardiac silhouette is within normal limits. Bones and soft tissues are unremarkable.",
          impression: "No significant cardiopulmonary abnormality.",
          recommendation: "Correlate with serial troponins and ECG.",
        },
      })
    }

    if (icu) {
      await createImaging({
        patientId: icu.patientId,
        encounterId: icu.encounters[0]?.id ?? null,
        admissionId: icu.id,
        code: "XR_CHEST_PA",
        priority: "STAT",
        orderedAt: new Date(Date.now() - 2 * 3_600_000),
      })
    }

    if (maternity) {
      await createImaging({
        patientId: maternity.patientId,
        encounterId: maternity.encounters[0]?.id ?? null,
        admissionId: maternity.id,
        code: "USG_OBS",
        orderedAt: new Date(Date.now() - 30 * 60_000),
        performed: true,
        report: {
          findings:
            "Single live fetus in cephalic presentation. Placenta anterior, grade II. Adequate liquor. Estimated fetal weight 3.1 kg.",
          impression: "Normal third-trimester obstetric ultrasound.",
        },
      })
    }

    console.log("  ✓ imaging studies: performed, reported and pending")
  } else {
    console.log(
      `  • diagnostics: ${labOrderCount} lab orders already present — skipped`
    )
  }

  // ─── Formulary & stock ────────────────────────────────────────────────────
  const DRUGS = [
    // code, name, generic, form, strength, unit, schedule, gst, mrp, batches
    [
      "TAB-PCM-500",
      "Paracetamol",
      "Acetaminophen",
      "TABLET",
      "500 mg",
      "tablet",
      "OTC",
      12,
      2.4,
    ],
    [
      "TAB-AMOX-500",
      "Amoxicillin",
      "Amoxicillin",
      "CAPSULE",
      "500 mg",
      "capsule",
      "H",
      12,
      8.5,
    ],
    [
      "TAB-AZI-500",
      "Azithromycin",
      "Azithromycin",
      "TABLET",
      "500 mg",
      "tablet",
      "H",
      12,
      32,
    ],
    [
      "INJ-CEFT-1G",
      "Ceftriaxone",
      "Ceftriaxone",
      "INJECTION",
      "1 g",
      "vial",
      "H",
      12,
      145,
    ],
    [
      "TAB-METF-500",
      "Metformin",
      "Metformin hydrochloride",
      "TABLET",
      "500 mg",
      "tablet",
      "H",
      5,
      3.2,
    ],
    [
      "TAB-AMLO-5",
      "Amlodipine",
      "Amlodipine besylate",
      "TABLET",
      "5 mg",
      "tablet",
      "H",
      5,
      2.8,
    ],
    [
      "TAB-ATOR-10",
      "Atorvastatin",
      "Atorvastatin calcium",
      "TABLET",
      "10 mg",
      "tablet",
      "H",
      5,
      6.4,
    ],
    [
      "TAB-PANT-40",
      "Pantoprazole",
      "Pantoprazole sodium",
      "TABLET",
      "40 mg",
      "tablet",
      "H",
      12,
      7.9,
    ],
    [
      "INJ-ONDA-4",
      "Ondansetron",
      "Ondansetron",
      "INJECTION",
      "4 mg/2 ml",
      "ampoule",
      "H",
      12,
      18,
    ],
    [
      "INJ-FURO-40",
      "Furosemide",
      "Furosemide",
      "INJECTION",
      "40 mg/2 ml",
      "ampoule",
      "H",
      12,
      9.5,
    ],
    [
      "INJ-ENOX-40",
      "Enoxaparin",
      "Enoxaparin sodium",
      "INJECTION",
      "40 mg/0.4 ml",
      "syringe",
      "H",
      12,
      285,
    ],
    [
      "INJ-INSULIN-100",
      "Human Insulin",
      "Insulin human (rDNA)",
      "INJECTION",
      "100 IU/ml",
      "vial",
      "H",
      5,
      320,
    ],
    [
      "INH-SALB-100",
      "Salbutamol inhaler",
      "Salbutamol",
      "INHALER",
      "100 mcg/puff",
      "inhaler",
      "H",
      12,
      168,
    ],
    [
      "IVF-NS-500",
      "Normal saline",
      "Sodium chloride 0.9%",
      "INJECTION",
      "500 ml",
      "bottle",
      "OTC",
      5,
      42,
    ],
    [
      "IVF-RL-500",
      "Ringer lactate",
      "Compound sodium lactate",
      "INJECTION",
      "500 ml",
      "bottle",
      "OTC",
      5,
      46,
    ],
    [
      "IVF-D5-500",
      "Dextrose 5%",
      "Dextrose",
      "INJECTION",
      "500 ml",
      "bottle",
      "OTC",
      5,
      40,
    ],
    [
      "TAB-IBU-400",
      "Ibuprofen",
      "Ibuprofen",
      "TABLET",
      "400 mg",
      "tablet",
      "OTC",
      12,
      3.1,
    ],
    [
      "SAC-ORS",
      "ORS sachet",
      "Oral rehydration salts",
      "SACHET",
      "21.8 g",
      "sachet",
      "OTC",
      5,
      18,
    ],
    [
      "TAB-IRON-FA",
      "Iron + folic acid",
      "Ferrous fumarate + folic acid",
      "TABLET",
      "100 mg",
      "tablet",
      "H",
      5,
      2.2,
    ],
    [
      "INJ-TRAM-50",
      "Tramadol",
      "Tramadol hydrochloride",
      "INJECTION",
      "50 mg/ml",
      "ampoule",
      "X",
      12,
      24,
    ],
    [
      "INJ-MORPH-10",
      "Morphine",
      "Morphine sulphate",
      "INJECTION",
      "10 mg/ml",
      "ampoule",
      "X",
      12,
      38,
    ],
    [
      "TAB-CLON-0.5",
      "Clonazepam",
      "Clonazepam",
      "TABLET",
      "0.5 mg",
      "tablet",
      "X",
      12,
      4.6,
    ],
  ] as const

  const drugCount = await prisma.drug.count()
  const drugByCode = new Map<
    string,
    {
      id: string
      name: string
      unit: string
      form: string
      strength: string | null
      isControlled: boolean
    }
  >()

  if (drugCount === 0) {
    for (const [
      code,
      name,
      genericName,
      form,
      strength,
      unit,
      schedule,
      gstRate,
      mrp,
    ] of DRUGS) {
      const drug = await prisma.drug.create({
        data: {
          organizationId: organization.id,
          code,
          name,
          genericName,
          form,
          strength,
          unit,
          schedule,
          isControlled: schedule === "X",
          gstRate,
          hsnCode: "30049099",
          storage:
            form === "INJECTION"
              ? "2–8°C, do not freeze"
              : "Below 25°C, protect from light",
        },
        select: {
          id: true,
          name: true,
          unit: true,
          form: true,
          strength: true,
          isControlled: true,
        },
      })
      drugByCode.set(code, drug)

      // Three batches per drug: a healthy one, one expiring soon, one long-dated.
      const batchPlan = [
        { batchNo: `B${code.slice(-3)}A`, days: 26, qty: 60 },
        { batchNo: `B${code.slice(-3)}B`, days: 210, qty: 180 },
        { batchNo: `B${code.slice(-3)}C`, days: 540, qty: 240 },
      ]
      for (const plan of batchPlan) {
        const batch = await prisma.drugBatch.create({
          data: {
            drugId: drug.id,
            batchNo: plan.batchNo,
            expiryDate: new Date(Date.now() + plan.days * 86_400_000),
            mrp,
            purchaseRate: Number((mrp * 0.68).toFixed(2)),
            quantity: plan.qty,
            location: "Pharmacy — main shelf",
            supplierName: "MedPlus Distributors",
          },
          select: { id: true, quantity: true },
        })
        await prisma.stockMovement.create({
          data: {
            drugId: drug.id,
            batchId: batch.id,
            type: "OPENING",
            quantity: plan.qty,
            balanceAfter: batch.quantity,
            referenceType: "Seed",
            notes: "Opening stock",
          },
        })
      }
    }

    // A couple of drugs sit at reorder level so the low-stock view is not empty.
    for (const code of ["INJ-MORPH-10", "TAB-AZI-500"]) {
      const drug = drugByCode.get(code)
      if (!drug) continue
      const batches = await prisma.drugBatch.findMany({
        where: { drugId: drug.id },
        orderBy: { expiryDate: "desc" },
        select: { id: true },
      })
      // Move the balance down through the ledger, never behind its back.
      for (const batch of batches.slice(1)) {
        const moved = await prisma.drugBatch.update({
          where: { id: batch.id },
          data: { quantity: 6 },
          select: { quantity: true },
        })
        const opening = await prisma.stockMovement.findFirst({
          where: { batchId: batch.id },
          orderBy: { createdAt: "desc" },
          select: { balanceAfter: true },
        })
        const before = opening?.balanceAfter ?? 0
        if (before !== moved.quantity) {
          await prisma.stockMovement.create({
            data: {
              drugId: drug.id,
              batchId: batch.id,
              type: "ADJUSTMENT",
              quantity: moved.quantity - before,
              balanceAfter: moved.quantity,
              referenceType: "Seed",
              notes: "Count correction — held at reorder level for the demo",
            },
          })
        }
      }
    }

    console.log(`  ✓ formulary: ${DRUGS.length} drugs with batches`)
  } else {
    for (const drug of await prisma.drug.findMany({
      select: {
        id: true,
        code: true,
        name: true,
        unit: true,
        form: true,
        strength: true,
        isControlled: true,
      },
    })) {
      drugByCode.set(drug.code, drug)
    }
    console.log(`  • formulary: ${drugCount} drugs already present — skipped`)
  }

  // ─── Prescriptions ────────────────────────────────────────────────────────
  const rxCount = await prisma.prescription.count()
  if (rxCount === 0) {
    const clinicalRows = await prisma.admission.findMany({
      orderBy: { admittedAt: "asc" },
      take: 2,
      select: {
        id: true,
        patientId: true,
        encounters: { select: { id: true }, take: 1 },
      },
    })
    const raoId =
      (
        await prisma.user.findUnique({
          where: { email: "dr.rao@digitalfueled.com" },
          select: { id: true },
        })
      )?.id ?? null
    const raoProfileId =
      (
        await prisma.doctorProfile.findUnique({
          where: { userId: raoId ?? "" },
          select: { id: true },
        })
      )?.id ?? null
    const year = String(new Date().getUTCFullYear()).slice(-2)

    async function nextSequence(key: string) {
      const row = await prisma.numberSequence.update({
        where: { key },
        data: { nextValue: { increment: 1 } },
      })
      return row.nextValue - 1
    }

    async function createRx(input: {
      patientId: string
      encounterId?: string | null
      admissionId?: string | null
      hoursAgo: number
      lines: {
        code: string
        dose: string
        frequency: string
        days: number
        qty: number
        instructions?: string
      }[]
      dispense?: "none" | "full" | "partial"
    }) {
      const rxValue = await nextSequence("pharmacy.rx")
      const items = input.lines
        .map((line) => ({ line, drug: drugByCode.get(line.code) }))
        .filter(
          (
            row
          ): row is {
            line: (typeof input.lines)[number]
            drug: NonNullable<ReturnType<typeof drugByCode.get>>
          } => Boolean(row.drug)
        )

      const prescription = await prisma.prescription.create({
        data: {
          prescriptionNo: `RX-${year}-${String(rxValue).padStart(5, "0")}`,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: input.patientId,
          encounterId: input.encounterId ?? null,
          admissionId: input.admissionId ?? null,
          doctorProfileId: raoProfileId,
          prescribedById: raoId,
          createdById: raoId,
          status: "PRESCRIBED",
          prescribedAt: new Date(Date.now() - input.hoursAgo * 3_600_000),
          items: {
            create: items.map(({ line, drug }) => ({
              drugId: drug.id,
              drugName: drug.name,
              strength: drug.strength,
              form: drug.form as never,
              dose: line.dose,
              route: defaultRouteForForm(drug.form) as never,
              frequency: line.frequency,
              durationDays: line.days,
              quantity: line.qty,
              instructions: line.instructions ?? null,
              isControlled: drug.isControlled,
            })),
          },
        },
        select: {
          id: true,
          items: { select: { id: true, drugId: true, quantity: true } },
        },
      })

      if (input.dispense && input.dispense !== "none") {
        const dispenseValue = await nextSequence("pharmacy.dispense")
        const linesToFill =
          input.dispense === "full"
            ? prescription.items
            : prescription.items.slice(0, 1)

        let amount = 0
        const allocations: {
          prescriptionItemId: string
          drugId: string
          batchId: string
          quantity: number
          mrp: number
        }[] = []

        for (const item of linesToFill) {
          const batch = await prisma.drugBatch.findFirst({
            where: { drugId: item.drugId, quantity: { gte: item.quantity } },
            orderBy: { expiryDate: "asc" },
            select: { id: true, mrp: true, quantity: true },
          })
          if (!batch) continue
          const mrp = Number(batch.mrp)
          amount += item.quantity * mrp
          allocations.push({
            prescriptionItemId: item.id,
            drugId: item.drugId,
            batchId: batch.id,
            quantity: item.quantity,
            mrp,
          })
        }

        if (allocations.length > 0) {
          const dispense = await prisma.dispense.create({
            data: {
              dispenseNo: `DSP-${year}-${String(dispenseValue).padStart(5, "0")}`,
              facilityId: facility.id,
              prescriptionId: prescription.id,
              patientId: input.patientId,
              amount,
              dispensedAt: new Date(
                Date.now() - (input.hoursAgo - 0.5) * 3_600_000
              ),
              items: {
                create: allocations.map((allocation) => ({
                  prescriptionItemId: allocation.prescriptionItemId,
                  drugId: allocation.drugId,
                  batchId: allocation.batchId,
                  quantity: allocation.quantity,
                  mrp: allocation.mrp,
                  amount: allocation.quantity * allocation.mrp,
                })),
              },
            },
            select: { id: true },
          })

          for (const allocation of allocations) {
            const batch = await prisma.drugBatch.update({
              where: { id: allocation.batchId },
              data: { quantity: { decrement: allocation.quantity } },
              select: { quantity: true },
            })
            await prisma.stockMovement.create({
              data: {
                drugId: allocation.drugId,
                batchId: allocation.batchId,
                type: "ISSUE",
                quantity: -allocation.quantity,
                balanceAfter: batch.quantity,
                referenceType: "Dispense",
                referenceId: dispense.id,
              },
            })
            await prisma.prescriptionItem.update({
              where: { id: allocation.prescriptionItemId },
              data: { dispensedQuantity: { increment: allocation.quantity } },
            })
          }

          await prisma.prescription.update({
            where: { id: prescription.id },
            data: {
              status:
                allocations.length === prescription.items.length
                  ? "DISPENSED"
                  : "PARTIALLY_DISPENSED",
            },
          })
        }
      }

      return prescription
    }

    const first = clinicalRows[0]
    const second = clinicalRows[1]

    if (first) {
      await createRx({
        patientId: first.patientId,
        encounterId: first.encounters[0]?.id ?? null,
        admissionId: first.id,
        hoursAgo: 26,
        lines: [
          {
            code: "INJ-CEFT-1G",
            dose: "1 g",
            frequency: "BD",
            days: 5,
            qty: 10,
          },
          {
            code: "TAB-PCM-500",
            dose: "1 tablet",
            frequency: "TDS",
            days: 3,
            qty: 9,
          },
          {
            code: "INJ-FURO-40",
            dose: "40 mg",
            frequency: "OD",
            days: 3,
            qty: 3,
            instructions: "IV slowly, monitor urine output",
          },
        ],
        dispense: "full",
      })
      await createRx({
        patientId: first.patientId,
        encounterId: first.encounters[0]?.id ?? null,
        admissionId: first.id,
        hoursAgo: 3,
        lines: [
          {
            code: "INJ-MORPH-10",
            dose: "5 mg",
            frequency: "SOS",
            days: 1,
            qty: 2,
            instructions: "For severe pain — controlled drug register",
          },
          {
            code: "TAB-PANT-40",
            dose: "1 tablet",
            frequency: "OD",
            days: 5,
            qty: 5,
          },
        ],
      })
    }

    if (second) {
      await createRx({
        patientId: second.patientId,
        encounterId: second.encounters[0]?.id ?? null,
        admissionId: second.id,
        hoursAgo: 8,
        lines: [
          {
            code: "TAB-AMLO-5",
            dose: "1 tablet",
            frequency: "OD",
            days: 30,
            qty: 30,
          },
          {
            code: "TAB-ATOR-10",
            dose: "1 tablet",
            frequency: "HS",
            days: 30,
            qty: 30,
          },
        ],
        dispense: "partial",
      })
    }

    console.log(
      "  ✓ prescriptions: dispensed, partial and awaiting, including a controlled line"
    )
  } else {
    console.log(`  • prescriptions: ${rxCount} already present — skipped`)
  }

  // ─── Blood bank ───────────────────────────────────────────────────────────
  const donorCount = await prisma.bloodDonor.count()
  if (donorCount === 0) {
    const year = String(new Date().getUTCFullYear()).slice(-2)
    async function nextSequence(key: string) {
      const row = await prisma.numberSequence.update({
        where: { key },
        data: { nextValue: { increment: 1 } },
      })
      return row.nextValue - 1
    }

    const DONORS = [
      ["Rakesh Sharma", "MALE", "O_POSITIVE", "VOLUNTARY", "9810012345"],
      ["Neha Bansal", "FEMALE", "A_POSITIVE", "VOLUNTARY", "9811023456"],
      ["Imran Qureshi", "MALE", "B_POSITIVE", "REPLACEMENT", "9812034567"],
      ["Sunita Desai", "FEMALE", "O_NEGATIVE", "VOLUNTARY", "9813045678"],
      ["Vikram Chauhan", "MALE", "AB_POSITIVE", "VOLUNTARY", "9814056789"],
      ["Ritu Malhotra", "FEMALE", "A_NEGATIVE", "VOLUNTARY", "9815067890"],
    ] as const

    const donors: { id: string; no: string; name: string; group: string }[] = []
    for (const [name, gender, bloodGroup, donorType, phone] of DONORS) {
      const value = await nextSequence("blood.donor")
      const donorNo = `DON-${year}-${String(value).padStart(5, "0")}`
      const donor = await prisma.bloodDonor.create({
        data: {
          donorNo,
          organizationId: organization.id,
          facilityId: facility.id,
          name,
          phone,
          gender,
          bloodGroup,
          donorType,
          lastDonationAt: new Date(Date.now() - 20 * 86_400_000),
        },
        select: { id: true, donorNo: true, name: true, bloodGroup: true },
      })
      donors.push({
        id: donor.id,
        no: donor.donorNo,
        name: donor.name,
        group: donor.bloodGroup,
      })
    }

    const UNIT_PLAN: {
      donorIndex: number
      component: "PRBC" | "FFP" | "PLATELETS" | "WHOLE_BLOOD"
      daysAgo: number
      status: "AVAILABLE" | "ISSUED" | "TRANSFUSED" | "DISCARDED"
      reactive?: "hiv" | "hcv"
      expired?: boolean
    }[] = [
      { donorIndex: 0, component: "PRBC", daysAgo: 2, status: "AVAILABLE" },
      { donorIndex: 0, component: "FFP", daysAgo: 2, status: "AVAILABLE" },
      { donorIndex: 1, component: "PRBC", daysAgo: 4, status: "AVAILABLE" },
      { donorIndex: 2, component: "PRBC", daysAgo: 6, status: "AVAILABLE" },
      { donorIndex: 3, component: "PRBC", daysAgo: 1, status: "AVAILABLE" },
      {
        donorIndex: 3,
        component: "PLATELETS",
        daysAgo: 1,
        status: "AVAILABLE",
      },
      { donorIndex: 4, component: "FFP", daysAgo: 10, status: "AVAILABLE" },
      { donorIndex: 5, component: "PRBC", daysAgo: 3, status: "AVAILABLE" },
      {
        donorIndex: 1,
        component: "PLATELETS",
        daysAgo: 40,
        status: "AVAILABLE",
        expired: true,
      },
      {
        donorIndex: 2,
        component: "PRBC",
        daysAgo: 12,
        status: "DISCARDED",
        reactive: "hcv",
      },
      { donorIndex: 4, component: "PRBC", daysAgo: 16, status: "TRANSFUSED" },
      { donorIndex: 5, component: "FFP", daysAgo: 30, status: "ISSUED" },
    ]

    const units: {
      id: string
      no: string
      group: string
      component: string
      donorIndex: number
    }[] = []

    for (const plan of UNIT_PLAN) {
      const donor = donors[plan.donorIndex]
      const value = await nextSequence("blood.unit")
      const collectedAt = new Date(Date.now() - plan.daysAgo * 86_400_000)
      const shelfDays =
        plan.component === "PLATELETS" ? 5 : plan.component === "FFP" ? 365 : 42
      const expiresAt = plan.expired
        ? new Date(Date.now() - 2 * 86_400_000)
        : new Date(collectedAt.getTime() + shelfDays * 86_400_000)

      const unit = await prisma.bloodUnit.create({
        data: {
          unitNo: `BU-${year}-${String(value).padStart(5, "0")}`,
          organizationId: organization.id,
          facilityId: facility.id,
          donorId: donor.id,
          bloodGroup: donor.group as never,
          component: plan.component,
          volumeMl: plan.component === "PLATELETS" ? 50 : 350,
          collectedAt,
          expiresAt,
          storageLocation:
            plan.component === "PLATELETS"
              ? "Agitator 1"
              : "Fridge A / shelf 2",
          status: plan.status,
          hiv: plan.reactive === "hiv" ? "POSITIVE" : "NEGATIVE",
          hcv: plan.reactive === "hcv" ? "POSITIVE" : "NEGATIVE",
          hbv: "NEGATIVE",
          vdrl: "NEGATIVE",
          malaria: "NEGATIVE",
          screenedAt: new Date(collectedAt.getTime() + 4 * 3_600_000),
          notes: plan.reactive ? "Reactive on screening — quarantined" : null,
        },
        select: { id: true, unitNo: true, bloodGroup: true, component: true },
      })
      units.push({
        id: unit.id,
        no: unit.unitNo,
        group: unit.bloodGroup,
        component: unit.component,
        donorIndex: plan.donorIndex,
      })
    }

    // Two open requests and one completed transfusion.
    const admissionsForBlood = await prisma.admission.findMany({
      orderBy: { admittedAt: "asc" },
      take: 3,
      select: {
        id: true,
        patientId: true,
        encounters: { select: { id: true }, take: 1 },
      },
    })

    if (admissionsForBlood[0]) {
      const value = await nextSequence("blood.request")
      await prisma.transfusionRequest.create({
        data: {
          requestNo: `BR-${year}-${String(value).padStart(5, "0")}`,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: admissionsForBlood[0].patientId,
          encounterId: admissionsForBlood[0].encounters[0]?.id ?? null,
          admissionId: admissionsForBlood[0].id,
          bloodGroup: "A_POSITIVE",
          component: "PRBC",
          unitsRequested: 2,
          urgency: "URGENT",
          indication:
            "Symptomatic anaemia, Hb 6.8 g/dL, planned transfusion 2 units PRBC.",
          haemoglobin: 6.8,
          status: "REQUESTED",
        },
      })
    }

    if (admissionsForBlood[1]) {
      const value = await nextSequence("blood.request")
      const request = await prisma.transfusionRequest.create({
        data: {
          requestNo: `BR-${year}-${String(value).padStart(5, "0")}`,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: admissionsForBlood[1].patientId,
          encounterId: admissionsForBlood[1].encounters[0]?.id ?? null,
          admissionId: admissionsForBlood[1].id,
          bloodGroup: "O_POSITIVE",
          component: "FFP",
          unitsRequested: 1,
          urgency: "ROUTINE",
          indication: "Coagulopathy with raised INR before procedure.",
          haemoglobin: 9.4,
          status: "RESERVED",
        },
        select: { id: true },
      })

      const ffoUnit = units.find(
        (unit) => unit.component === "FFP" && unit.group === "O_POSITIVE"
      )
      if (ffoUnit) {
        await prisma.crossMatch.create({
          data: {
            requestId: request.id,
            unitId: ffoUnit.id,
            status: "COMPATIBLE",
            method: "Gel column",
            crossmatchedAt: new Date(Date.now() - 3_600_000),
            notes: "ABO identical, antibody screen negative.",
          },
        })
      }
    }

    if (admissionsForBlood[2]) {
      const value = await nextSequence("blood.request")
      const request = await prisma.transfusionRequest.create({
        data: {
          requestNo: `BR-${year}-${String(value).padStart(5, "0")}`,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: admissionsForBlood[2].patientId,
          admissionId: admissionsForBlood[2].id,
          bloodGroup: "AB_POSITIVE",
          component: "PRBC",
          unitsRequested: 1,
          urgency: "ROUTINE",
          indication: "Post-operative drop in haemoglobin.",
          haemoglobin: 7.9,
          status: "TRANSFUSED",
        },
        select: { id: true },
      })

      const transfusedUnit = units.find(
        (unit) => unit.component === "PRBC" && unit.group === "AB_POSITIVE"
      )
      if (transfusedUnit) {
        await prisma.crossMatch.create({
          data: {
            requestId: request.id,
            unitId: transfusedUnit.id,
            status: "RELEASED",
            method: "Gel column",
            crossmatchedAt: new Date(Date.now() - 26 * 3_600_000),
            releasedAt: new Date(Date.now() - 24 * 3_600_000),
            notes: "Transfused without reaction.",
          },
        })
      }
    }

    console.log(
      `  ✓ blood bank: ${donors.length} donors, ${units.length} units, 3 requests`
    )
  } else {
    console.log(
      `  • blood bank: ${donorCount} donors already present — skipped`
    )
  }

  // ─── Revenue cycle ─────────────────────────────────────────────────────────
  const tariffCount = await prisma.serviceTariff.count()
  if (tariffCount === 0) {
    const TARIFFS: [
      string,
      string,
      "CONSULTATION" | "PROCEDURE" | "OTHER",
      number,
      number,
    ][] = [
      ["CONS-GEN", "Consultation — general medicine", "CONSULTATION", 600, 0],
      ["CONS-SPL", "Consultation — specialist", "CONSULTATION", 900, 0],
      ["CONS-FOLLOWUP", "Follow-up consultation", "CONSULTATION", 350, 0],
      ["PROC-DRESSING", "Wound dressing", "PROCEDURE", 450, 0],
      ["PROC-SUTURE", "Suturing — simple", "PROCEDURE", 1200, 0],
      ["PROC-ECG", "ECG (12 lead)", "PROCEDURE", 400, 0],
      ["PROC-NEB", "Nebulisation", "PROCEDURE", 300, 0],
      ["PROC-IV", "IV cannulation & fluids", "PROCEDURE", 550, 0],
      ["PROC-CATH", "Urinary catheterisation", "PROCEDURE", 700, 0],
      ["PROC-ENEMA", "Enema", "PROCEDURE", 350, 0],
      ["PROC-PHYSIO", "Physiotherapy session", "PROCEDURE", 500, 18],
      ["SERV-AMB-BLS", "Ambulance — BLS (per trip)", "OTHER", 1500, 0],
      ["SERV-AMB-ALS", "Ambulance — ALS (per trip)", "OTHER", 3500, 0],
      ["SERV-MLC", "Medico-legal report", "OTHER", 500, 0],
      ["SERV-CERT", "Medical certificate", "OTHER", 250, 0],
    ]

    for (const [code, name, category, price, gstRate] of TARIFFS) {
      await prisma.serviceTariff.create({
        data: {
          organizationId: organization.id,
          code,
          name,
          category,
          price,
          gstRate,
          hsnCode: category === "PROCEDURE" ? "999312" : "999311",
          notes: "Seeded tariff — edit in Billing → Tariffs",
        },
      })
    }
    console.log(`  ✓ tariffs: ${TARIFFS.length}`)

    // Packages bundle a few services at a discount.
    const PACKAGES: [
      string,
      string,
      "HEALTH_CHECK" | "MATERNITY" | "SURGICAL",
      number,
      number,
      string,
    ][] = [
      [
        "PKG-BASIC",
        "Basic health check",
        "HEALTH_CHECK",
        2499,
        4200,
        "CBC, blood sugar, lipid profile, urine routine, ECG, physician consult",
      ],
      [
        "PKG-EXEC",
        "Executive health check",
        "HEALTH_CHECK",
        6999,
        11500,
        "CBC, HbA1c, lipid, LFT, KFT, TSH, urine routine, chest X-ray, ECG, cardiology consult",
      ],
      [
        "PKG-MATERNITY",
        "Normal delivery package",
        "MATERNITY",
        45000,
        62000,
        "3-day private room, labour room, obstetrician, paediatrician, routine labs",
      ],
    ]
    for (const [code, name, kind, price, listPrice, inclusions] of PACKAGES) {
      await prisma.package.create({
        data: {
          organizationId: organization.id,
          code,
          name,
          kind,
          price,
          listPrice,
          validityDays: kind === "HEALTH_CHECK" ? 30 : 120,
          inclusions,
        },
      })
    }
    console.log(`  ✓ packages: ${PACKAGES.length}`)
  } else {
    console.log(`  • tariffs: ${tariffCount} already present — skipped`)
  }

  // Charges for the clinical work the rest of the seed created directly. Real
  // workflows write these at the point of service; the seed back-fills them so
  // the billing screens have something to look at.
  const chargeCount = await prisma.serviceCharge.count()
  if (chargeCount === 0) {
    const labItems = await prisma.labOrderItem.findMany({
      where: { status: { not: "CANCELLED" } },
      select: {
        id: true,
        testName: true,
        labTest: { select: { price: true } },
        order: {
          select: {
            organizationId: true,
            facilityId: true,
            patientId: true,
            encounterId: true,
            admissionId: true,
            orderedAt: true,
          },
        },
      },
      take: 40,
    })
    for (const item of labItems) {
      await prisma.serviceCharge.create({
        data: {
          organizationId: item.order.organizationId,
          facilityId: item.order.facilityId,
          patientId: item.order.patientId,
          encounterId: item.order.encounterId,
          admissionId: item.order.admissionId,
          sourceType: "LAB",
          sourceId: item.id,
          description: `Laboratory — ${item.testName}`,
          quantity: 1,
          unitPrice: item.labTest?.price ?? 0,
          netAmount: item.labTest?.price ?? 0,
          status: "UNBILLED",
          serviceDate: item.order.orderedAt,
        },
      })
    }

    const studies = await prisma.radiologyStudy.findMany({
      select: {
        id: true,
        examName: true,
        exam: { select: { price: true } },
        order: {
          select: {
            organizationId: true,
            facilityId: true,
            patientId: true,
            encounterId: true,
            admissionId: true,
            orderedAt: true,
          },
        },
      },
    })
    for (const study of studies) {
      await prisma.serviceCharge.create({
        data: {
          organizationId: study.order.organizationId,
          facilityId: study.order.facilityId,
          patientId: study.order.patientId,
          encounterId: study.order.encounterId,
          admissionId: study.order.admissionId,
          sourceType: "RADIOLOGY",
          sourceId: study.id,
          description: `Radiology — ${study.examName}`,
          quantity: 1,
          unitPrice: study.exam?.price ?? 0,
          netAmount: study.exam?.price ?? 0,
          status: "UNBILLED",
          serviceDate: study.order.orderedAt,
        },
      })
    }

    const dispenseItems = await prisma.dispenseItem.findMany({
      select: {
        id: true,
        quantity: true,
        amount: true,
        dispense: {
          select: {
            patientId: true,
            dispensedAt: true,
            prescription: { select: { encounterId: true } },
          },
        },
        drug: {
          select: {
            name: true,
            strength: true,
            organizationId: true,
            gstRate: true,
          },
        },
      },
    })
    for (const item of dispenseItems) {
      // Same arithmetic the charge helper uses: GST rides on top of the line.
      const unitPrice = Number(item.amount) / Math.max(item.quantity, 1)
      const totals = lineTotals({
        quantity: item.quantity,
        unitPrice,
        taxRate: Number(item.drug.gstRate),
      })
      await prisma.serviceCharge.create({
        data: {
          organizationId: item.drug.organizationId,
          facilityId: facility.id,
          patientId: item.dispense.patientId,
          encounterId: item.dispense.prescription.encounterId,
          sourceType: "PHARMACY",
          sourceId: item.id,
          description: `${item.drug.name} ${item.drug.strength ?? ""}`.trim(),
          quantity: item.quantity,
          unitPrice,
          taxRate: item.drug.gstRate,
          taxAmount: totals.taxAmount,
          netAmount: totals.lineTotal,
          status: "UNBILLED",
          serviceDate: item.dispense.dispensedAt,
        },
      })
    }

    // Bed nights for every stay, one charge per night per bed.
    const admissions = await prisma.admission.findMany({
      select: {
        id: true,
        patientId: true,
        organizationId: true,
        facilityId: true,
        admittedAt: true,
        dischargedAt: true,
        encounters: {
          select: { id: true },
          take: 1,
          orderBy: { startedAt: "asc" },
        },
        assignments: {
          select: {
            id: true,
            startedAt: true,
            endedAt: true,
            bed: {
              select: {
                code: true,
                dailyRate: true,
                ward: { select: { name: true } },
              },
            },
          },
        },
      },
    })

    for (const admission of admissions) {
      for (const assignment of admission.assignments) {
        const start = new Date(assignment.startedAt)
        start.setHours(0, 0, 0, 0)
        const last = new Date(
          assignment.endedAt ?? admission.dischargedAt ?? Date.now()
        )
        last.setHours(0, 0, 0, 0)
        const nights = Math.max(
          1,
          Math.round((last.getTime() - start.getTime()) / 86_400_000) + 1
        )
        for (let night = 0; night < nights; night += 1) {
          const day = new Date(start.getTime() + night * 86_400_000)
          await prisma.serviceCharge.create({
            data: {
              organizationId: admission.organizationId,
              facilityId: admission.facilityId,
              patientId: admission.patientId,
              admissionId: admission.id,
              encounterId: admission.encounters[0]?.id ?? null,
              sourceType: "BED",
              sourceId: `bed:${assignment.id}:${day.toISOString().slice(0, 10)}`,
              description: `Bed charge — ${assignment.bed.ward.name} / ${assignment.bed.code} (${day.toISOString().slice(0, 10)})`,
              quantity: 1,
              unitPrice: assignment.bed.dailyRate,
              netAmount: assignment.bed.dailyRate,
              status: "UNBILLED",
              serviceDate: day,
            },
          })
        }
      }
    }

    const total = await prisma.serviceCharge.count()
    console.log(
      `  ✓ charges: ${total} captured (lab, imaging, pharmacy, bed nights)`
    )
  } else {
    console.log(`  • charges: ${chargeCount} already present — skipped`)
  }

  // A few invoices so the worklist, ledger and ageing views are not empty.
  const invoiceCount = await prisma.invoice.count()
  if (invoiceCount === 0) {
    const billed: string[] = []

    async function raiseInvoice(
      patientId: string,
      options: {
        type: "OPD" | "IPD" | "PHARMACY" | "DIAGNOSTIC" | "MIXED"
        take?: number
        pay?: number
        method?: "CASH" | "CARD" | "UPI"
        discount?: { type: "AMOUNT" | "PERCENT"; value: number; reason: string }
        admissionId?: string
      }
    ) {
      const charges = await prisma.serviceCharge.findMany({
        where: {
          patientId,
          status: "UNBILLED",
          ...(options.admissionId ? { admissionId: options.admissionId } : {}),
        },
        orderBy: { serviceDate: "asc" },
        take: options.take ?? 5,
      })
      if (charges.length === 0) return null

      const gross = charges.reduce(
        (sum, charge) => sum + Number(charge.netAmount),
        0
      )
      const discountAmount =
        options.discount?.type === "PERCENT"
          ? Math.round(((gross * options.discount.value) / 100) * 100) / 100
          : (options.discount?.value ?? 0)
      const total = Math.round(gross - discountAmount)

      const sequence = await nextSequence("billing.invoice")
      const issuedAt = new Date(Date.now() - billed.length * 26 * 3_600_000)
      const invoice = await prisma.invoice.create({
        data: {
          invoiceNo: sequence.formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId,
          admissionId: options.admissionId ?? null,
          encounterId: charges[0].encounterId,
          type: options.type,
          status: "ISSUED",
          subtotal: gross,
          discountType: options.discount
            ? options.discount.type === "PERCENT"
              ? "PERCENT"
              : "AMOUNT"
            : "NONE",
          discountValue: options.discount?.value ?? 0,
          discountAmount,
          discountReason: options.discount?.reason ?? null,
          taxAmount: 0,
          roundOff: 0,
          totalAmount: total,
          paidAmount: 0,
          insuranceAmount: 0,
          balanceAmount: total,
          issuedAt,
          dueDate: new Date(issuedAt.getTime() + 7 * 86_400_000),
          createdById: staffByEmail.get("billing@digitalfueled.com")?.id ?? null,
          items: {
            create: charges.map((charge) => ({
              sourceType: charge.sourceType,
              sourceId: charge.sourceId,
              description: charge.description,
              quantity: charge.quantity,
              unitPrice: charge.unitPrice,
              taxRate: charge.taxRate,
              taxAmount: charge.taxAmount,
              lineTotal: charge.netAmount,
              serviceDate: charge.serviceDate,
            })),
          },
        },
        select: { id: true, invoiceNo: true, totalAmount: true },
      })

      // Link each charge to the line it became, then mark it billed.
      const lines = await prisma.invoiceItem.findMany({
        where: { invoiceId: invoice.id },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      })
      for (const [index, charge] of charges.entries()) {
        await prisma.serviceCharge.update({
          where: { id: charge.id },
          data: { status: "INVOICED", invoiceItemId: lines[index]?.id ?? null },
        })
      }

      if (options.pay && options.pay > 0) {
        const paySequence = await nextSequence("billing.payment")
        const payment = await prisma.payment.create({
          data: {
            paymentNo: paySequence.formatted,
            organizationId: organization.id,
            facilityId: facility.id,
            patientId,
            invoiceId: invoice.id,
            amount: options.pay,
            method: options.method ?? "CASH",
            status: "COMPLETED",
            receivedAt: issuedAt,
            receivedById:
              staffByEmail.get("billing@digitalfueled.com")?.id ?? null,
            notes: `Against ${invoice.invoiceNo}`,
          },
          select: { id: true },
        })
        await prisma.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            invoiceId: invoice.id,
            amount: options.pay,
          },
        })
        const balance = Math.round((total - options.pay) * 100) / 100
        await prisma.invoice.update({
          where: { id: invoice.id },
          data: {
            paidAmount: options.pay,
            balanceAmount: balance,
            status: balance <= 0 ? "PAID" : "PARTIALLY_PAID",
            closedAt: balance <= 0 ? issuedAt : null,
          },
        })
      }

      billed.push(invoice.invoiceNo)
      return invoice
    }

    const patients = await prisma.patient.findMany({
      orderBy: { registeredAt: "asc" },
      take: 4,
      select: { id: true },
    })
    const admitted = await prisma.admission.findFirst({
      orderBy: { admittedAt: "asc" },
      select: { id: true, patientId: true },
    })

    if (patients[0]) {
      await raiseInvoice(patients[0].id, {
        type: "DIAGNOSTIC",
        take: 3,
        pay: 0,
      })
    }
    if (patients[1]) {
      await raiseInvoice(patients[1].id, {
        type: "OPD",
        take: 2,
        pay: 0,
        discount: {
          type: "PERCENT",
          value: 5,
          reason: "Senior citizen concession",
        },
      })
    }
    if (admitted) {
      await raiseInvoice(admitted.patientId, {
        type: "IPD",
        admissionId: admitted.id,
        take: 6,
        pay: 5000,
        method: "UPI",
      })
    }

    // An advance sitting on a patient's account, ready to be applied.
    if (patients[2]) {
      const advanceSequence = await nextSequence("billing.payment")
      await prisma.payment.create({
        data: {
          paymentNo: advanceSequence.formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patients[2].id,
          amount: 3000,
          method: "CARD",
          status: "COMPLETED",
          isAdvance: true,
          unappliedAmount: 3000,
          receivedById: staffByEmail.get("billing@digitalfueled.com")?.id ?? null,
          notes: "Advance against planned admission",
        },
      })
    }

    console.log(`  ✓ invoices: ${billed.length} raised (${billed.join(", ")})`)
  } else {
    console.log(`  • invoices: ${invoiceCount} already present — skipped`)
  }

  // Insurance: one policy and one claim in flight on the inpatient bill.
  const policyCount = await prisma.insurancePolicy.count()
  if (policyCount === 0) {
    const insured = await prisma.patient.findFirst({
      orderBy: { registeredAt: "asc" },
      skip: 2,
      select: { id: true },
    })
    const ipdInvoice = await prisma.invoice.findFirst({
      where: { type: "IPD" },
      orderBy: { issuedAt: "desc" },
      select: { id: true, patientId: true, totalAmount: true },
    })

    if (insured) {
      await prisma.insurancePolicy.create({
        data: {
          organizationId: organization.id,
          patientId: insured.id,
          insurerName: "Star Health",
          tpaName: "Medi Assist",
          policyNo: "SH-2026-482991",
          memberId: "MA-778120",
          validFrom: new Date(Date.now() - 200 * 86_400_000),
          validTo: new Date(Date.now() + 165 * 86_400_000),
          sumInsured: 500000,
          copayPercent: 10,
          status: "ACTIVE",
          notes:
            "Corporate floater — room rent capped at 1% of sum insured/day",
        },
      })
    }

    if (ipdInvoice) {
      const policy = await prisma.insurancePolicy.findFirst({
        where: { patientId: ipdInvoice.patientId },
        select: { id: true },
      })
      const claimSequence = await nextSequence("insurance.claim")
      await prisma.insuranceClaim.create({
        data: {
          claimNo: claimSequence.formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: ipdInvoice.patientId,
          invoiceId: ipdInvoice.id,
          policyId: policy?.id ?? null,
          preAuthNo: "PA-2026-11482",
          preAuthAmount: 35000,
          claimedAmount: ipdInvoice.totalAmount,
          status: "SUBMITTED",
          submittedAt: new Date(Date.now() - 6 * 3_600_000),
          notes: "Discharge summary and bills attached",
        },
      })
    }

    console.log("  ✓ insurance: 1 policy, 1 claim submitted")
  } else {
    console.log(
      `  • insurance: ${policyCount} policies already present — skipped`
    )
  }


  // ─── Emergency, critical care, theatre & nursing ────────────────────────────
  const erWard = await prisma.ward.upsert({
    where: { facilityId_code: { facilityId: facility.id, code: "ER" } },
    update: { name: "Emergency Department", type: "EMERGENCY", floor: "0" },
    create: {
      facilityId: facility.id,
      departmentId: departmentByCode.get("GENMED") ?? null,
      code: "ER",
      name: "Emergency Department",
      type: "EMERGENCY",
      floor: "0",
    },
  })
  if ((await prisma.bed.count({ where: { wardId: erWard.id } })) === 0) {
    await prisma.bed.createMany({
      data: Array.from({ length: 6 }, (_, index) => ({
        wardId: erWard.id,
        code: `ER-${String(index + 1).padStart(2, "0")}`,
        roomNo: "ER",
        dailyRate: 2500,
      })),
    })
  }

  const THEATRE_SEED = [
    { code: "OT-1", name: "Main Theatre", type: "GENERAL" as const, floor: "2" },
    { code: "OT-2", name: "Orthopaedic Theatre", type: "ORTHOPAEDIC" as const, floor: "2" },
    { code: "OT-3", name: "Day-care Theatre", type: "DAYCARE" as const, floor: "2" },
  ]
  const theatreIds = new Map<string, string>()
  for (const theatre of THEATRE_SEED) {
    const row = await prisma.operationTheatre.upsert({
      where: { facilityId_code: { facilityId: facility.id, code: theatre.code } },
      update: { name: theatre.name, type: theatre.type, floor: theatre.floor },
      create: {
        facilityId: facility.id,
        code: theatre.code,
        name: theatre.name,
        type: theatre.type,
        floor: theatre.floor,
      },
    })
    theatreIds.set(theatre.code, row.id)
  }
  console.log(`  ✓ emergency bays: 6 · theatres: ${THEATRE_SEED.length}`)

  const nurseUser = staffByEmail.get("nurse.k@digitalfueled.com")
  const rao = staffByEmail.get("dr.rao@digitalfueled.com")
  const menon = staffByEmail.get("dr.menon@digitalfueled.com")

  // Emergency attendances — a live board and a disposed case.
  const erVisitCount = await prisma.emergencyVisit.count()
  if (erVisitCount === 0) {
    const erBays = await prisma.bed.findMany({ where: { wardId: erWard.id }, orderBy: { code: "asc" } })
    const ER_SEED = [
      {
        patientIndex: 0,
        complaint: "Central chest pain radiating to the left arm, sweating",
        level: "EMERGENT" as const,
        status: "IN_TREATMENT" as const,
        minutesAgo: 35,
        bay: 0,
        vitals: { temperatureC: 37.1, pulse: 112, respRate: 22, systolic: 92, diastolic: 60, spo2: 93 },
        note: "Diaphoretic, clutching chest. ECG and troponin sent, aspirin given.",
        mlc: false,
      },
      {
        patientIndex: 1,
        complaint: "Road traffic accident — right forearm deformity",
        level: "URGENT" as const,
        status: "TRIAGED" as const,
        minutesAgo: 70,
        bay: 1,
        vitals: { temperatureC: 36.8, pulse: 96, respRate: 18, systolic: 128, diastolic: 78, spo2: 98 },
        note: "Arm splinted, X-ray requested. Police informed.",
        mlc: true,
      },
      {
        patientIndex: 2,
        complaint: "Fever and breathlessness for three days",
        level: null,
        status: "WAITING" as const,
        minutesAgo: 12,
        bay: null,
        vitals: null,
        note: null,
        mlc: false,
      },
    ]

    for (const seed of ER_SEED) {
      const patient = patients[seed.patientIndex % patients.length]
      if (!patient) continue
      const arrivalAt = new Date(Date.now() - seed.minutesAgo * 60_000)
      const sequence = await nextSequence("emergency.visit")
      const visit = await prisma.emergencyVisit.create({
        data: {
          erNo: sequence.formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patient.id,
          bayId: seed.bay === null ? null : (erBays[seed.bay]?.id ?? null),
          arrivalAt,
          chiefComplaint: seed.complaint,
          arrivalMode: seed.mlc ? "POLICE" : "WALK_IN",
          status: seed.status,
          triageLevel: seed.level,
          triagedAt: seed.level ? new Date(arrivalAt.getTime() + 6 * 60_000) : null,
          triagedById: seed.level ? (nurseUser?.id ?? null) : null,
          triageNote: seed.note,
          attendingId: seed.status === "IN_TREATMENT" ? (rao?.id ?? null) : null,
          isMlc: seed.mlc,
          mlcNumber: seed.mlc ? "MLC/2026/0084" : null,
          policeStation: seed.mlc ? "Connaught Place" : null,
          createdById: nurseUser?.id ?? null,
        },
      })
      if (seed.bay !== null && erBays[seed.bay]) {
        await prisma.bed.update({
          where: { id: erBays[seed.bay]!.id },
          data: { status: "OCCUPIED" },
        })
      }
      if (seed.vitals) {
        await prisma.vitalSigns.create({
          data: {
            patientId: patient.id,
            recordedById: nurseUser?.id ?? null,
            recordedAt: arrivalAt,
            temperatureC: seed.vitals.temperatureC,
            pulse: seed.vitals.pulse,
            respRate: seed.vitals.respRate,
            systolic: seed.vitals.systolic,
            diastolic: seed.vitals.diastolic,
            spo2: seed.vitals.spo2,
          },
        })
      }
      void visit
    }

    // One attendance that has already been closed today.
    const disposedPatient = patients[3 % patients.length]
    if (disposedPatient) {
      const sequence = await nextSequence("emergency.visit")
      const arrived = new Date(Date.now() - 5 * 3_600_000)
      await prisma.emergencyVisit.create({
        data: {
          erNo: sequence.formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: disposedPatient.id,
          arrivalAt: arrived,
          chiefComplaint: "Acute gastroenteritis with dehydration",
          arrivalMode: "WALK_IN",
          status: "DISPOSED",
          triageLevel: "LESS_URGENT",
          triagedAt: new Date(arrived.getTime() + 10 * 60_000),
          triagedById: nurseUser?.id ?? null,
          attendingId: rao?.id ?? null,
          disposition: "DISCHARGED",
          disposedAt: new Date(arrived.getTime() + 150 * 60_000),
          disposedById: rao?.id ?? null,
          dispositionNote: "Rehydrated, tolerating oral fluids, discharged with ORS and review.",
          createdById: nurseUser?.id ?? null,
        },
      })
    }
    console.log("  ✓ emergency: 3 live attendances + 1 discharged")
  } else {
    console.log(`  • emergency: ${erVisitCount} attendances already present — skipped`)
  }

  // Critical-care stay on the first live ICU admission we can find.
  const icuStayCount = await prisma.criticalCareStay.count()
  const liveAdmissions = await prisma.admission.findMany({
    where: { facilityId: facility.id, status: "ADMITTED" },
    orderBy: { admittedAt: "asc" },
    select: {
      id: true,
      patientId: true,
      bedId: true,
      reason: true,
      ward: { select: { type: true, code: true } },
    },
  })
  const icuBed = await prisma.bed.findFirst({
    where: { ward: { facilityId: facility.id, type: "ICU" }, status: "AVAILABLE" },
    orderBy: { code: "asc" },
  })
  const icuCandidate = liveAdmissions.find(
    (admission) => admission.ward?.type !== "ICU" && admission.ward?.type !== "HDU"
  )

  if (icuStayCount === 0 && icuCandidate && icuBed) {
    const stay = await prisma.criticalCareStay.create({
      data: {
        organizationId: organization.id,
        facilityId: facility.id,
        admissionId: icuCandidate.id,
        patientId: icuCandidate.patientId,
        bedId: icuBed.id,
        level: "ICU",
        startedAt: new Date(Date.now() - 26 * 3_600_000),
        reason: "Post-operative respiratory failure requiring invasive ventilation",
        ventilated: true,
        attendingId: menon?.id ?? rao?.id ?? null,
        dailyCharge: 12000,
        createdById: menon?.id ?? null,
      },
    })
    await prisma.bed.update({ where: { id: icuBed.id }, data: { status: "OCCUPIED" } })

    // The ward bed is released as the patient moves into the unit.
    if (icuCandidate.bedId) {
      await prisma.bedAssignment.updateMany({
        where: { admissionId: icuCandidate.id, endedAt: null },
        data: { endedAt: new Date(Date.now() - 26 * 3_600_000), reason: "Transfer to ICU" },
      })
      await prisma.bed.update({
        where: { id: icuCandidate.bedId },
        data: { status: "CLEANING" },
      })
      await prisma.admission.update({
        where: { id: icuCandidate.id },
        data: { bedId: null },
      })
    }

    const OBS = [
      {
        hoursAgo: 22,
        temperatureC: 38.4,
        pulse: 124,
        respRate: 26,
        systolic: 94,
        diastolic: 58,
        spo2: 89,
        cvp: 8,
        urineOutputMl: 25,
        gcsEye: 2,
        gcsVerbal: 3,
        gcsMotor: 5,
        ventMode: "INVASIVE" as const,
        fio2: 70,
        peep: 10,
        tidalVolume: 420,
        ventRate: 18,
        glucose: 188,
        painScore: 6,
        notes: "Sedated for ventilation, noradrenaline at 0.08 mcg/kg/min.",
      },
      {
        hoursAgo: 10,
        temperatureC: 37.8,
        pulse: 108,
        respRate: 22,
        systolic: 108,
        diastolic: 64,
        spo2: 94,
        cvp: 9,
        urineOutputMl: 40,
        gcsEye: 3,
        gcsVerbal: 4,
        gcsMotor: 5,
        ventMode: "INVASIVE" as const,
        fio2: 55,
        peep: 8,
        tidalVolume: 440,
        ventRate: 16,
        glucose: 162,
        painScore: 4,
        notes: "FiO2 weaned, sedation lightened for a spontaneous breathing trial.",
      },
      {
        hoursAgo: 2,
        temperatureC: 37.2,
        pulse: 92,
        respRate: 18,
        systolic: 118,
        diastolic: 70,
        spo2: 97,
        cvp: 7,
        urineOutputMl: 60,
        gcsEye: 4,
        gcsVerbal: 5,
        gcsMotor: 6,
        ventMode: "HFNC" as const,
        fio2: 40,
        peep: 5,
        tidalVolume: 460,
        ventRate: 14,
        glucose: 138,
        painScore: 2,
        notes: "Extubated to high-flow oxygen, obeying commands.",
      },
    ]

    for (const observation of OBS) {
      await prisma.icuObservation.create({
        data: {
          criticalCareStayId: stay.id,
          recordedAt: new Date(Date.now() - observation.hoursAgo * 3_600_000),
          recordedById: nurseUser?.id ?? null,
          temperatureC: observation.temperatureC,
          pulse: observation.pulse,
          respRate: observation.respRate,
          systolic: observation.systolic,
          diastolic: observation.diastolic,
          spo2: observation.spo2,
          cvp: observation.cvp,
          urineOutputMl: observation.urineOutputMl,
          gcsEye: observation.gcsEye,
          gcsVerbal: observation.gcsVerbal,
          gcsMotor: observation.gcsMotor,
          gcsTotal: observation.gcsEye + observation.gcsVerbal + observation.gcsMotor,
          ventMode: observation.ventMode,
          fio2: observation.fio2,
          peep: observation.peep,
          tidalVolume: observation.tidalVolume,
          ventRate: observation.ventRate,
          glucose: observation.glucose,
          painScore: observation.painScore,
          notes: observation.notes,
        },
      })
    }
    console.log("  ✓ critical care: 1 ICU stay with 3 observations")
  } else {
    console.log(`  • critical care: ${icuStayCount} stays already present — skipped`)
  }

  // Theatre list for today plus one completed case in the past.
  const surgicalCount = await prisma.surgicalCase.count()
  if (surgicalCount === 0) {
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)
    const at = (hour: number, minute = 0, dayOffset = 0) =>
      new Date(todayStart.getTime() + dayOffset * 86_400_000 + hour * 3_600_000 + minute * 60_000)

    const CASE_SEED = [
      {
        patientIndex: 0,
        procedureName: "Laparoscopic cholecystectomy",
        procedureCode: "PROC-LAP-CHOLE",
        site: "right upper quadrant",
        urgency: "ELECTIVE" as const,
        status: "SCHEDULED" as const,
        theatre: "OT-1",
        start: at(9, 30),
        minutes: 90,
        anaesthesia: "GENERAL" as const,
        asa: "ASA_2" as const,
        admission: null,
        note: "Symptomatic gallstones, two previous admissions. Day-care list.",
      },
      {
        patientIndex: 1,
        procedureName: "Open reduction and internal fixation — right radius",
        procedureCode: null,
        site: "right forearm",
        urgency: "URGENT" as const,
        status: "SCHEDULED" as const,
        theatre: "OT-2",
        start: at(11, 0),
        minutes: 120,
        anaesthesia: "REGIONAL_BLOCK" as const,
        asa: "ASA_1" as const,
        admission: null,
        note: "Fracture from the road traffic accident attended in the emergency department.",
      },
      {
        patientIndex: 2,
        procedureName: "Wound debridement and dressing",
        procedureCode: null,
        site: "left lower leg",
        urgency: "EMERGENCY" as const,
        status: "IN_PROGRESS" as const,
        theatre: "OT-3",
        start: at(new Date().getHours(), 0),
        minutes: 45,
        anaesthesia: "LOCAL" as const,
        asa: "ASA_3" as const,
        // Only an admission whose reason fits the operation is linked.
        admission: /cellulitis/i,
        note: "Spreading cellulitis with a necrotic patch, not settling on IV antibiotics.",
      },
      {
        patientIndex: 3,
        procedureName: "Total abdominal hysterectomy",
        procedureCode: null,
        site: "pelvis",
        urgency: "ELECTIVE" as const,
        status: "COMPLETED" as const,
        theatre: "OT-1",
        start: at(9, 0, -3),
        minutes: 150,
        anaesthesia: "SPINAL" as const,
        asa: "ASA_2" as const,
        admission: null,
        note: "Fibroid uterus with menorrhagia.",
      },
    ]

    // A case is linked to an admission only when the admission's reason fits the
    // operation; everyone else comes from patients who are not in a bed, so a
    // heart-failure ICU patient is never booked for an elective gallbladder.
    const admittedIds = new Set(liveAdmissions.map((row) => row.patientId))
    const notAdmitted = patients.filter((row) => !admittedIds.has(row.id))
    for (const seed of CASE_SEED) {
      const admission = seed.admission
        ? (liveAdmissions.find((row) => seed.admission?.test(row.reason ?? "")) ?? null)
        : null
      const patient = admission
        ? patients.find((row) => row.id === admission.patientId)
        : notAdmitted[seed.patientIndex % Math.max(1, notAdmitted.length)]
      if (!patient) continue
      const sequence = await nextSequence("ot.case")
      const theatreId = theatreIds.get(seed.theatre) ?? null
      const caseRow = await prisma.surgicalCase.create({
        data: {
          caseNo: sequence.formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patient.id,
          admissionId: admission?.id ?? null,
          theatreId,
          procedureName: seed.procedureName,
          procedureCode: seed.procedureCode,
          site: seed.site,
          urgency: seed.urgency,
          status: seed.status,
          plannedStart: seed.start,
          plannedEnd: new Date(seed.start.getTime() + seed.minutes * 60_000),
          actualStart:
            seed.status === "IN_PROGRESS"
              ? new Date(seed.start.getTime() + 5 * 60_000)
              : seed.status === "COMPLETED"
                ? new Date(seed.start.getTime() + 8 * 60_000)
                : null,
          actualEnd:
            seed.status === "COMPLETED"
              ? new Date(seed.start.getTime() + (seed.minutes + 8) * 60_000)
              : null,
          estimatedMinutes: seed.minutes,
          surgeonId: rao?.id ?? null,
          anaesthetistId: menon?.id ?? null,
          scrubNurseId: nurseUser?.id ?? null,
          anaesthesiaType: seed.anaesthesia,
          asaGrade: seed.asa,
          bloodReservedUnits: seed.urgency === "EMERGENCY" ? 2 : 0,
          notes: seed.note,
          createdById: rao?.id ?? null,
        },
      })

      if (seed.status !== "SCHEDULED") {
        await prisma.preOpChecklist.create({
          data: {
            caseId: caseRow.id,
            consentSigned: true,
            consentBy: "Patient",
            npoSince: new Date(seed.start.getTime() - 8 * 3_600_000),
            allergiesChecked: true,
            siteMarked: true,
            bloodArranged: seed.urgency === "EMERGENCY",
            investigationsReviewed: true,
            pacDone: true,
            airwayAssessment: "Mallampati II, mouth opening adequate",
            checkedById: menon?.id ?? null,
            checkedAt: new Date(seed.start.getTime() - 12 * 3_600_000),
            notes: "Fit for the planned anaesthetic.",
          },
        })
      }

      if (seed.status === "COMPLETED") {
        await prisma.intraOpRecord.create({
          data: {
            caseId: caseRow.id,
            anaesthesiaStart: new Date(seed.start.getTime() + 5 * 60_000),
            surgeryStart: new Date(seed.start.getTime() + 8 * 60_000),
            surgeryEnd: new Date(seed.start.getTime() + seed.minutes * 60_000),
            anaesthesiaEnd: new Date(seed.start.getTime() + (seed.minutes + 15) * 60_000),
            procedurePerformed: "Total abdominal hysterectomy with bilateral salpingo-oophorectomy",
            findings: "Enlarged fibroid uterus, no omental deposits, abdomen clear",
            bloodLossMl: 350,
            urineOutputMl: 200,
            specimens: "Uterus with both adnexa sent to histopathology",
            countsCorrect: true,
            drains: "One pelvic drain in situ",
            recordedById: rao?.id ?? null,
          },
        })
        await prisma.postOpRecord.create({
          data: {
            caseId: caseRow.id,
            destination: "WARD",
            aldreteScore: 9,
            painScore: 3,
            recoveryMinutes: 55,
            handoverToId: nurseUser?.id ?? null,
            notes: "Comfortable, drain draining serosanguinous fluid, PCA in place.",
            recordedById: menon?.id ?? null,
          },
        })
      }
    }
    console.log(`  ✓ theatre: ${CASE_SEED.length} cases (1 completed, 1 in progress)`)
  } else {
    console.log(`  • theatre: ${surgicalCount} cases already present — skipped`)
  }

  // A medication chart for the cohort, built from real prescription items.
  const marDayStart = new Date()
  marDayStart.setHours(0, 0, 0, 0)
  const atHour = (hour: number) => new Date(marDayStart.getTime() + hour * 3_600_000)
  const marCount = await prisma.medicationAdministration.count()
  if (marCount === 0) {
    const items = await prisma.prescriptionItem.findMany({
      where: { prescription: { status: { in: ["PRESCRIBED", "PARTIALLY_DISPENSED", "DISPENSED"] } } },
      take: 8,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        drugName: true,
        dose: true,
        route: true,
        prescription: {
          select: {
            patientId: true,
            admissionId: true,
            encounterId: true,
            organizationId: true,
            facilityId: true,
          },
        },
      },
    })

    let created = 0
    for (const item of items) {
      for (const hour of [8, 20]) {
        const scheduledAt = atHour(hour)
        // Every dose gets its own row; the unique key is (item, scheduled time).
        const exists = await prisma.medicationAdministration.findFirst({
          where: { prescriptionItemId: item.id, scheduledAt },
          select: { id: true },
        })
        if (exists) continue
        const due = scheduledAt.getTime() <= Date.now()
        await prisma.medicationAdministration.create({
          data: {
            organizationId: item.prescription.organizationId,
            facilityId: item.prescription.facilityId,
            patientId: item.prescription.patientId,
            admissionId: item.prescription.admissionId,
            encounterId: item.prescription.encounterId,
            prescriptionId: null,
            prescriptionItemId: item.id,
            drugName: item.drugName,
            dose: item.dose,
            route: item.route,
            scheduledAt,
            administeredAt: due && hour === 8 ? scheduledAt : null,
            status: due && hour === 8 ? "GIVEN" : "DUE",
            administeredById: due && hour === 8 ? (nurseUser?.id ?? null) : null,
            batchNo: due && hour === 8 ? "B-4471" : null,
          },
        })
        created += 1
      }
    }
    console.log(`  ✓ medication chart: ${created} doses laid down today`)
  } else {
    console.log(`  • medication chart: ${marCount} doses already present — skipped`)
  }

  // Fluid chart and a shift handover for the same cohort.
  const ioCount = await prisma.intakeOutputEntry.count()
  if (ioCount === 0) {
    const charted = liveAdmissions.slice(0, 2)
    for (const admission of charted) {
      for (const entry of [
        { type: "INTAKE" as const, category: "IV normal saline 0.9%", volumeMl: 500, hoursAgo: 6 },
        { type: "INTAKE" as const, category: "Oral fluids", volumeMl: 250, hoursAgo: 3 },
        { type: "OUTPUT" as const, category: "Urine", volumeMl: 400, hoursAgo: 4 },
        { type: "OUTPUT" as const, category: "Drain", volumeMl: 60, hoursAgo: 2 },
      ]) {
        await prisma.intakeOutputEntry.create({
          data: {
            organizationId: organization.id,
            facilityId: facility.id,
            patientId: admission.patientId,
            admissionId: admission.id,
            type: entry.type,
            category: entry.category,
            volumeMl: entry.volumeMl,
            shift: "MORNING",
            recordedAt: new Date(Date.now() - entry.hoursAgo * 3_600_000),
            recordedById: nurseUser?.id ?? null,
          },
        })
      }
    }
    console.log(`  ✓ fluid chart: 8 entries across ${charted.length} admissions`)
  } else {
    console.log(`  • fluid chart: ${ioCount} entries already present — skipped`)
  }

  const handoverCount = await prisma.shiftHandover.count()
  if (handoverCount === 0 && nurseUser) {
    const wardId = wardIds.get("GW-M") ?? null
    await prisma.shiftHandover.create({
      data: {
        organizationId: organization.id,
        facilityId: facility.id,
        wardId,
        shift: "MORNING",
        handoverAt: new Date(new Date().setHours(8, 0, 0, 0)),
        fromUserId: nurseUser.id,
        toUserId: null,
        summary:
          "Twelve patients. Bed 6 is post-op day 1 after a laparotomy — watch the drain output. Bed 9 awaiting a CT. Two discharges expected before noon.",
        sickPatients: "Bed 6: tachycardia 112, drain 60 mL in two hours — surgeon informed.",
        pendingTasks: "Chase the CT report for bed 9; reconcile the drug chart for bed 3.",
        bedStatusNote: "6 free, 2 cleaning, 1 blocked for isolation",
        status: "DRAFT",
      },
    })
    console.log("  ✓ handover: 1 shift handover awaiting acknowledgement")
  } else {
    console.log(`  • handover: ${handoverCount} handovers already present — skipped`)
  }

  // ─── Operations & supply (Phase 7) ─────────────────────────────────────────
  // Stores, procurement, housekeeping, maintenance and the fleet. Each block is
  // guarded by a count so re-running the seed never duplicates the catalogue.

  const storesUser = staffByEmail.get("stores@digitalfueled.com")
  const nurseUserPhase7 = staffByEmail.get("nurse.k@digitalfueled.com")
  const supportUser = staffByEmail.get("support@digitalfueled.com")

  // Ambulance tariffs for the vehicle classes the fleet can be.
  for (const [code, name, price] of [
    ["SERV-AMB-CARDIAC", "Ambulance — cardiac (per trip)", 5000],
    ["SERV-AMB-NEONATAL", "Ambulance — neonatal (per trip)", 4500],
    ["SERV-AMB-MORTUARY", "Mortuary van (per trip)", 2000],
  ] as [string, string, number][]) {
    await prisma.serviceTariff.upsert({
      where: { organizationId_code: { organizationId: organization.id, code } },
      update: { name, price },
      create: {
        organizationId: organization.id,
        code,
        name,
        category: "AMBULANCE",
        price,
        gstRate: 0,
        hsnCode: "999311",
        notes: "Seeded tariff — edit in Billing → Tariffs",
      },
    })
  }

  const STORE_LOCATIONS: [string, string, string | null][] = [
    ["MAIN", "Central Store", null],
    ["OT-STORE", "OT Store", "OT"],
    ["WARD-STORE", "Ward Store", "GW-M"],
  ]
  const storeLocationIds = new Map<string, string>()
  for (const [code, name, wardCode] of STORE_LOCATIONS) {
    const location = await prisma.storeLocation.upsert({
      where: { facilityId_code: { facilityId: facility.id, code } },
      update: { name },
      create: {
        facilityId: facility.id,
        code,
        name,
        wardId: wardCode ? (wardIds.get(wardCode) ?? null) : null,
      },
    })
    storeLocationIds.set(code, location.id)
  }
  console.log(`  ✓ store locations: ${STORE_LOCATIONS.length}`)

  const STORE_ITEMS: [string, string, string, string, number, number, number, number][] = [
    ["SUR-GLOVE", "Sterile surgical gloves (7.5)", "SURGICAL", "pair", 50, 200, 32, 12],
    ["SUR-GOWN", "Sterile surgical gown", "SURGICAL", "piece", 25, 80, 145, 12],
    ["SUR-BLADE", "Scalpel blade #15", "SURGICAL", "piece", 100, 300, 6, 12],
    ["CON-SYRINGE", "Syringe 5 mL with needle", "CONSUMABLE", "piece", 100, 600, 4.5, 12],
    ["CON-IVSET", "IV administration set", "CONSUMABLE", "piece", 50, 250, 22, 12],
    ["CON-CANNULA", "IV cannula 20G", "CONSUMABLE", "piece", 100, 300, 9, 12],
    ["CON-MASK", "Surgical mask (3-ply)", "CONSUMABLE", "piece", 500, 2000, 1.2, 5],
    ["CON-ECGBP", "ECG electrode pads", "CONSUMABLE", "set", 50, 150, 18, 12],
    ["LIN-BEDSHEET", "Bed sheet", "LINEN", "piece", 20, 120, 210, 12],
    ["LIN-PILLOW", "Pillow cover", "LINEN", "piece", 20, 120, 85, 12],
    ["HOUSE-DETERGENT", "Floor detergent (5 L)", "HOUSEKEEPING", "can", 4, 12, 480, 18],
    ["HOUSE-MOP", "Mop head", "HOUSEKEEPING", "piece", 6, 18, 260, 18],
    ["ENG-BULB", "LED tube light", "ENGINEERING", "piece", 10, 40, 310, 18],
    ["STN-PRINT", "A4 paper ream", "STATIONERY", "ream", 10, 40, 285, 12],
    ["IMP-MESH", "Hernia mesh (polypropylene)", "IMPLANT", "piece", 5, 15, 2400, 12],
  ]
  const storeItemIds = new Map<string, string>()
  const storeItemCost = new Map<string, number>()
  for (const [code, name, category, unit, packSize, reorderLevel, unitCost, gstRate] of STORE_ITEMS) {
    const item = await prisma.storeItem.upsert({
      where: { organizationId_code: { organizationId: organization.id, code } },
      update: { name, unitCost },
      create: {
        organizationId: organization.id,
        code,
        name,
        category: category as never,
        unit,
        packSize,
        reorderLevel,
        unitCost,
        gstRate,
        hsnCode: "9997",
      },
    })
    storeItemIds.set(code, item.id)
    storeItemCost.set(code, unitCost)
  }
  console.log(`  ✓ store items: ${STORE_ITEMS.length}`)

  const VENDORS: [string, string, string, string, string, string, number][] = [
    ["VEN-MEDISURG", "Medisurg Distributors", "SURGICAL", "Rakesh Menon", "9810012345", "07AABCM1234C1Z5", 30],
    ["VEN-LINENCO", "LinenCo Laundry Supplies", "LINEN", "Sarita Gill", "9810099887", "07AAGCL5678D1Z2", 21],
    ["VEN-GENSUP", "General Supplies & Engineering", "ENGINEERING", "Imran Qureshi", "9810077665", "07AABCG9012E1Z9", 45],
  ]
  const vendorIds = new Map<string, string>()
  for (const [code, name, category, contactName, phone, gstin, paymentTermDays] of VENDORS) {
    const vendor = await prisma.vendor.upsert({
      where: { organizationId_code: { organizationId: organization.id, code } },
      update: { name },
      create: {
        organizationId: organization.id,
        code,
        name,
        category: category as never,
        contactName,
        phone,
        email: `${code.toLowerCase()}@vendors.example`,
        gstin,
        paymentTermDays,
        rating: 4,
        address: "Industrial Area, New Delhi",
      },
    })
    vendorIds.set(code, vendor.id)
  }
  console.log(`  ✓ vendors: ${VENDORS.length}`)

  const stockCount = await prisma.storeMovement.count()
  if (stockCount === 0) {
    const mainStore = storeLocationIds.get("MAIN")!
    let openingLines = 0
    for (const [code] of STORE_ITEMS) {
      const itemId = storeItemIds.get(code)!
      const cost = storeItemCost.get(code)!
      const opening = code === "IMP-MESH" ? 6 : 300
      await prisma.storeStock.create({
        data: { itemId, locationId: mainStore, quantity: opening },
      })
      await prisma.storeMovement.create({
        data: {
          facilityId: facility.id,
          itemId,
          locationId: mainStore,
          type: "RECEIPT",
          quantity: opening,
          balanceAfter: opening,
          unitCost: cost,
          referenceType: "OPENING",
          notes: "Opening stock",
          performedById: storesUser?.id ?? null,
        },
      })
      openingLines += 1
    }
    console.log(`  ✓ opening stock: ${openingLines} items at the central store`)
  } else {
    console.log(`  • stock ledger: ${stockCount} movements already present — skipped`)
  }

  // An approved requisition that became a priced order and was fully received.
  const poCount = await prisma.purchaseOrder.count()
  if (poCount === 0 && storesUser) {
    const prNo = await nextSequence("procurement.requisition")
    const requisition = await prisma.purchaseRequisition.create({
      data: {
        requisitionNo: prNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        departmentId: departmentByCode.get("SURG") ?? null,
        requestedById: storesUser.id,
        approvedById: storesUser.id,
        status: "ORDERED",
        neededBy: new Date(Date.now() + 7 * 86_400_000),
        justification: "Surgical consumables are below the reorder level before the elective list.",
        approvedAt: new Date(Date.now() - 3 * 86_400_000),
        lines: {
          create: [
            { itemId: storeItemIds.get("SUR-GLOVE")!, quantity: 400, estimatedCost: 32 },
            { itemId: storeItemIds.get("SUR-GOWN")!, quantity: 150, estimatedCost: 145 },
            { itemId: storeItemIds.get("CON-SYRINGE")!, quantity: 1000, estimatedCost: 4.5 },
          ],
        },
      },
    })

    const poNo = await nextSequence("procurement.order")
    const order = await prisma.purchaseOrder.create({
      data: {
        orderNo: poNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        vendorId: vendorIds.get("VEN-MEDISURG")!,
        requisitionId: requisition.id,
        createdById: storesUser.id,
        approvedById: storesUser.id,
        status: "RECEIVED",
        orderedAt: new Date(Date.now() - 2 * 86_400_000),
        approvedAt: new Date(Date.now() - 2 * 86_400_000),
        expectedAt: new Date(Date.now() - 86_400_000),
        freightAmount: 450,
        notes: "Weekly surgical top-up.",
        lines: {
          create: [
            {
              itemId: storeItemIds.get("SUR-GLOVE")!,
              quantity: 400,
              unitPrice: 32,
              taxRate: 12,
              receivedQty: 400,
              description: "Sterile surgical gloves (7.5)",
            },
            {
              itemId: storeItemIds.get("SUR-GOWN")!,
              quantity: 150,
              unitPrice: 145,
              taxRate: 12,
              receivedQty: 150,
              description: "Sterile surgical gown",
            },
            {
              itemId: storeItemIds.get("CON-SYRINGE")!,
              quantity: 1000,
              unitPrice: 4.5,
              taxRate: 12,
              receivedQty: 1000,
              description: "Syringe 5 mL with needle",
            },
          ],
        },
      },
      include: { lines: true },
    })

    const grnNo = await nextSequence("procurement.grn")
    const receivedValue =
      order.lines.reduce((sum, line) => sum + line.quantity * Number(line.unitPrice), 0)
    const receipt = await prisma.goodsReceipt.create({
      data: {
        grnNo: grnNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        vendorId: vendorIds.get("VEN-MEDISURG")!,
        orderId: order.id,
        locationId: storeLocationIds.get("MAIN")!,
        receivedById: storesUser.id,
        status: "POSTED",
        invoiceNo: "MD/2026/1187",
        invoiceDate: new Date(Date.now() - 86_400_000),
        invoiceAmount: receivedValue + 450,
        taxAmount: Math.round(receivedValue * 0.12 * 100) / 100,
        notes: "Delivered to the central store, two cartons short — balance cancelled by the vendor.",
        receivedAt: new Date(Date.now() - 86_400_000),
        lines: {
          create: order.lines.map((line) => ({
            itemId: line.itemId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxRate: line.taxRate,
            batchNo: "B-2601",
          })),
        },
      },
    })

    for (const line of order.lines) {
      const stock = await prisma.storeStock.findFirst({
        where: { itemId: line.itemId, locationId: storeLocationIds.get("MAIN")! },
      })
      const current = stock?.quantity ?? 0
      const next = current + line.quantity
      if (stock) {
        await prisma.storeStock.update({ where: { id: stock.id }, data: { quantity: next } })
      } else {
        await prisma.storeStock.create({
          data: {
            itemId: line.itemId,
            locationId: storeLocationIds.get("MAIN")!,
            quantity: next,
          },
        })
      }
      await prisma.storeMovement.create({
        data: {
          facilityId: facility.id,
          itemId: line.itemId,
          locationId: storeLocationIds.get("MAIN")!,
          type: "RECEIPT",
          quantity: line.quantity,
          balanceAfter: next,
          unitCost: line.unitPrice,
          referenceType: "GRN",
          referenceId: receipt.id,
          performedById: storesUser.id,
        },
      })
    }

    // A requisition still waiting for approval, and one approved but not yet ordered.
    const pendingPr = await nextSequence("procurement.requisition")
    await prisma.purchaseRequisition.create({
      data: {
        requisitionNo: pendingPr.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        departmentId: departmentByCode.get("HOUSE") ?? departmentByCode.get("SURG") ?? null,
        requestedById: nurseUserPhase7?.id ?? storesUser.id,
        status: "SUBMITTED",
        neededBy: new Date(Date.now() + 5 * 86_400_000),
        justification:
          "Two mop heads and a detergent can are needed for the terminal cleans booked this week.",
        lines: {
          create: [
            { itemId: storeItemIds.get("HOUSE-MOP")!, quantity: 12, estimatedCost: 260 },
            { itemId: storeItemIds.get("HOUSE-DETERGENT")!, quantity: 6, estimatedCost: 480 },
          ],
        },
      },
    })

    const approvedPr = await nextSequence("procurement.requisition")
    await prisma.purchaseRequisition.create({
      data: {
        requisitionNo: approvedPr.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        departmentId: departmentByCode.get("SURG") ?? null,
        requestedById: storesUser.id,
        approvedById: storesUser.id,
        status: "APPROVED",
        approvedAt: new Date(Date.now() - 3_600_000),
        neededBy: new Date(Date.now() + 10 * 86_400_000),
        justification: "Hernia mesh is down to six pieces; the elective list needs three a week.",
        lines: {
          create: [{ itemId: storeItemIds.get("IMP-MESH")!, quantity: 9, estimatedCost: 2400 }],
        },
      },
    })

    // A small issue to the ward, so the ledger shows consumption rather than only receipts.
    const issueNo = await nextSequence("store.issue")
    const issue = await prisma.storeIssue.create({
      data: {
        issueNo: issueNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        locationId: storeLocationIds.get("MAIN")!,
        wardId: wardIds.get("GW-M") ?? null,
        requestedById: nurseUserPhase7?.id ?? null,
        issuedById: storesUser.id,
        status: "ISSUED",
        notes: "Morning ward top-up.",
      },
    })
    for (const [code, quantity] of [
      ["CON-SYRINGE", 50],
      ["CON-MASK", 100],
      ["LIN-BEDSHEET", 12],
    ] as [string, number][]) {
      const itemId = storeItemIds.get(code)!
      const cost = storeItemCost.get(code)!
      await prisma.storeIssueLine.create({
        data: { issueId: issue.id, itemId, quantity, unitCost: cost },
      })
      const stock = await prisma.storeStock.findFirst({
        where: { itemId, locationId: storeLocationIds.get("MAIN")! },
      })
      if (!stock) continue
      const next = stock.quantity - quantity
      await prisma.storeStock.update({ where: { id: stock.id }, data: { quantity: next } })
      await prisma.storeMovement.create({
        data: {
          facilityId: facility.id,
          itemId,
          locationId: storeLocationIds.get("MAIN")!,
          type: "ISSUE",
          quantity,
          balanceAfter: next,
          unitCost: cost,
          referenceType: "STORE_ISSUE",
          referenceId: issue.id,
          performedById: storesUser.id,
        },
      })
    }

    console.log("  ✓ procurement: 1 received order, 1 goods receipt, 3 requisitions, 1 issue")
  } else {
    console.log(`  • procurement: ${poCount} orders already present — skipped`)
  }

  // ─── Housekeeping ──────────────────────────────────────────────────────────
  const hkCount = await prisma.housekeepingTask.count()
  if (hkCount === 0) {
    const cleaningBed = await prisma.bed.findFirst({
      where: { wardId: wardIds.get("GW-M") ?? "", status: "AVAILABLE" },
      orderBy: { code: "asc" },
    })
    if (cleaningBed) {
      await prisma.bed.update({ where: { id: cleaningBed.id }, data: { status: "CLEANING" } })
      const taskNo = await nextSequence("housekeeping.task")
      const requestedAt = new Date(Date.now() - 40 * 60_000)
      await prisma.housekeepingTask.create({
        data: {
          taskNo: taskNo.formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          wardId: cleaningBed.wardId,
          bedId: cleaningBed.id,
          type: "DISCHARGE_CLEAN",
          status: "DONE",
          priority: "NORMAL",
          requestedById: nurseUserPhase7?.id ?? null,
          assignedToId: supportUser?.id ?? null,
          completedById: supportUser?.id ?? null,
          requestedAt,
          dueAt: new Date(requestedAt.getTime() + 45 * 60_000),
          startedAt: new Date(requestedAt.getTime() + 8 * 60_000),
          completedAt: new Date(Date.now() - 6 * 60_000),
          notes: "Bed vacated after a discharge; linen changed, floor and bathroom cleaned.",
        },
      })
    }

    const spillNo = await nextSequence("housekeeping.task")
    const spillRequested = new Date(Date.now() - 20 * 60_000)
    await prisma.housekeepingTask.create({
      data: {
        taskNo: spillNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        wardId: wardIds.get("GW-F") ?? null,
        type: "SPILL",
        status: "PENDING",
        priority: "URGENT",
        requestedById: nurseUserPhase7?.id ?? null,
        requestedAt: spillRequested,
        dueAt: new Date(spillRequested.getTime() + 15 * 60_000),
        notes: "Fluid spill in the GW-F corridor outside bed 4 — cones placed.",
      },
    })

    const linenNo = await nextSequence("housekeeping.task")
    await prisma.housekeepingTask.create({
      data: {
        taskNo: linenNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        wardId: wardIds.get("PVT") ?? null,
        type: "LINEN_CHANGE",
        status: "VERIFIED",
        priority: "LOW",
        requestedById: nurseUserPhase7?.id ?? null,
        assignedToId: supportUser?.id ?? null,
        completedById: supportUser?.id ?? null,
        requestedAt: new Date(Date.now() - 5 * 3_600_000),
        dueAt: new Date(Date.now() - 4.6 * 3_600_000),
        startedAt: new Date(Date.now() - 4.5 * 3_600_000),
        completedAt: new Date(Date.now() - 4.4 * 3_600_000),
        verifiedAt: new Date(Date.now() - 4.3 * 3_600_000),
        notes: "Weekly linen change for the private rooms.",
      },
    })
    // Any bed the clinical seed left in CLEANING (an ICU transfer, for instance)
    // gets its turnover job here, so the estate never opens with a dirty bed and
    // no work order behind it.
    const orphanCleaningBeds = await prisma.bed.findMany({
      where: {
        status: "CLEANING",
        housekeepingTasks: { none: { status: { in: ["PENDING", "IN_PROGRESS", "DONE"] } } },
      },
      select: { id: true, wardId: true },
    })
    for (const bed of orphanCleaningBeds) {
      const orphanNo = await nextSequence("housekeeping.task")
      const releasedAt = new Date(Date.now() - 26 * 3_600_000)
      await prisma.housekeepingTask.create({
        data: {
          taskNo: orphanNo.formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          wardId: bed.wardId,
          bedId: bed.id,
          type: "DISCHARGE_CLEAN",
          status: "PENDING",
          priority: "NORMAL",
          requestedById: nurseUserPhase7?.id ?? null,
          requestedAt: releasedAt,
          dueAt: new Date(releasedAt.getTime() + 45 * 60_000),
          notes: "Bed vacated when the patient moved to the ICU; waiting for the cleaning round.",
        },
      })
    }

    const jobTotal = await prisma.housekeepingTask.count()
    console.log(
      `  ✓ housekeeping: ${jobTotal} jobs (1 awaiting sign-off, 1 urgent, 1 verified, ${orphanCleaningBeds.length} turnover)`
    )
  } else {
    console.log(`  • housekeeping: ${hkCount} jobs already present — skipped`)
  }

  // ─── Maintenance ───────────────────────────────────────────────────────────
  const assetCount = await prisma.asset.count()
  let ventilatorAssetId: string | null = null
  if (assetCount === 0) {
    const ASSETS: {
      code: string
      name: string
      category: string
      manufacturer: string
      model: string
      wardCode: string | null
      location: string
      cost: number
      interval: number | null
      lastServicedDaysAgo: number | null
      status: string
    }[] = [
      {
        code: "AST-VENT-01",
        name: "ICU ventilator",
        category: "BIOMEDICAL",
        manufacturer: "Dräger",
        model: "Savina 300",
        wardCode: "ICU",
        location: "ICU bed 1",
        cost: 1_450_000,
        interval: 6,
        lastServicedDaysAgo: 200,
        status: "IN_SERVICE",
      },
      {
        code: "AST-MON-01",
        name: "Multipara monitor",
        category: "BIOMEDICAL",
        manufacturer: "Philips",
        model: "IntelliVue MX450",
        wardCode: "ICU",
        location: "ICU bed 2",
        cost: 480_000,
        interval: 12,
        lastServicedDaysAgo: 30,
        status: "IN_SERVICE",
      },
      {
        code: "AST-XRAY-01",
        name: "Digital X-ray unit",
        category: "EQUIPMENT",
        manufacturer: "Siemens",
        model: "Multix Impact",
        wardCode: null,
        location: "Radiology room 1",
        cost: 8_900_000,
        interval: 6,
        lastServicedDaysAgo: 190,
        status: "IN_SERVICE",
      },
      {
        code: "AST-USG-01",
        name: "Ultrasound scanner",
        category: "EQUIPMENT",
        manufacturer: "GE",
        model: "Voluson S8",
        wardCode: null,
        location: "OBGY scan room",
        cost: 3_200_000,
        interval: 12,
        lastServicedDaysAgo: 120,
        status: "IN_SERVICE",
      },
      {
        code: "AST-GEN-01",
        name: "Standby diesel generator",
        category: "ELECTRICAL",
        manufacturer: "Cummins",
        model: "C200 D5",
        wardCode: null,
        location: "Basement plant room",
        cost: 2_100_000,
        interval: 3,
        lastServicedDaysAgo: 21,
        status: "IN_SERVICE",
      },
      {
        code: "AST-AC-OT1",
        name: "OT air-handling unit",
        category: "HVAC",
        manufacturer: "Blue Star",
        model: "AHU-OT1",
        wardCode: null,
        location: "OT suite 1",
        cost: 640_000,
        interval: 3,
        lastServicedDaysAgo: 100,
        status: "UNDER_MAINTENANCE",
      },
    ]

    for (const asset of ASSETS) {
      const lastServicedAt =
        asset.lastServicedDaysAgo === null
          ? null
          : new Date(Date.now() - asset.lastServicedDaysAgo * 86_400_000)
      const nextServiceDue = lastServicedAt
        ? new Date(
            new Date(lastServicedAt).setMonth(
              new Date(lastServicedAt).getMonth() + (asset.interval ?? 0)
            )
          )
        : null
      const created = await prisma.asset.create({
        data: {
          organizationId: organization.id,
          facilityId: facility.id,
          code: asset.code,
          name: asset.name,
          category: asset.category,
          manufacturer: asset.manufacturer,
          model: asset.model,
          serialNo: `SN-${asset.code.slice(4)}-26`,
          location: asset.location,
          wardId: asset.wardCode ? (wardIds.get(asset.wardCode) ?? null) : null,
          purchasedAt: new Date(Date.now() - 900 * 86_400_000),
          warrantyUntil: new Date(Date.now() + 400 * 86_400_000),
          serviceIntervalMonths: asset.interval,
          lastServicedAt,
          nextServiceDue,
          status: asset.status as never,
          cost: asset.cost,
        },
      })
      if (asset.code === "AST-VENT-01") ventilatorAssetId = created.id
    }

    const maintNo = await nextSequence("maintenance.request")
    const started = new Date(Date.now() - 5 * 3_600_000)
    await prisma.maintenanceRequest.create({
      data: {
        requestNo: maintNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        assetId: ventilatorAssetId,
        location: "ICU bed 1",
        wardId: wardIds.get("ICU") ?? null,
        kind: "CORRECTIVE",
        status: "IN_PROGRESS",
        priority: "HIGH",
        title: "Ventilator alarms on power-up",
        description:
          "Unit alarms on self-test and shows an oxygen-cell fault. Taken out of the rotation; the spare is in use.",
        reportedById: nurseUserPhase7?.id ?? null,
        assignedToId: supportUser?.id ?? null,
        startedAt: started,
        cost: 18500,
      },
    })

    const closedNo = await nextSequence("maintenance.request")
    const closedStarted = new Date(Date.now() - 6 * 86_400_000)
    const closedResolved = new Date(Date.now() - 6 * 86_400_000 + 95 * 60_000)
    await prisma.maintenanceRequest.create({
      data: {
        requestNo: closedNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        location: "Basement plant room",
        kind: "PREVENTIVE",
        status: "CLOSED",
        priority: "NORMAL",
        title: "Quarterly generator service",
        description: "Oil and filter change, load-bank test and battery check.",
        reportedById: supportUser?.id ?? null,
        assignedToId: supportUser?.id ?? null,
        startedAt: closedStarted,
        resolvedAt: closedResolved,
        closedAt: new Date(closedResolved.getTime() + 86_400_000),
        resolution: "Serviced, load bank test passed at 80% for 30 minutes. Next visit in 3 months.",
        cost: 42000,
        downtimeMinutes: 95,
      },
    })

    const acAsset = await prisma.asset.findFirst({
      where: { organizationId: organization.id, code: "AST-AC-OT1" },
      select: { id: true },
    })
    const acNo = await nextSequence("maintenance.request")
    await prisma.maintenanceRequest.create({
      data: {
        requestNo: acNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        assetId: acAsset?.id ?? null,
        location: "OT suite 1",
        kind: "SAFETY_CHECK",
        status: "TRIAGED",
        priority: "URGENT",
        title: "OT air handling unit tripping",
        description:
          "AHU trips when the theatre reaches 19°C; the room is not usable until the compressor is checked.",
        reportedById: supportUser?.id ?? null,
        assignedToId: supportUser?.id ?? null,
      },
    })
    console.log("  ✓ maintenance: 6 assets, 3 requests (1 in progress, 1 closed, 1 triaged)")
  } else {
    console.log(`  • maintenance: ${assetCount} assets already present — skipped`)
  }

  // ─── Ambulance fleet ───────────────────────────────────────────────────────
  const fleetCount = await prisma.ambulance.count()
  if (fleetCount === 0) {
    const bls = await prisma.ambulance.create({
      data: {
        facilityId: facility.id,
        registrationNo: "DL 01 AB 2468",
        callSign: "DF-AMB-1",
        type: "BLS",
        status: "AVAILABLE",
        model: "Force Traveller",
        driverName: "Balbir Singh",
        driverPhone: "9811122334",
        paramedicName: "Anita Roy",
        oxygenOnBoard: true,
        ventilator: false,
        lastServiceAt: new Date(Date.now() - 40 * 86_400_000),
        nextServiceDue: new Date(Date.now() + 50 * 86_400_000),
      },
    })
    const als = await prisma.ambulance.create({
      data: {
        facilityId: facility.id,
        registrationNo: "DL 01 CD 9876",
        callSign: "DF-AMB-2",
        type: "ALS",
        status: "ON_TRIP",
        model: "Mahindra Bolero",
        driverName: "Ramesh Yadav",
        driverPhone: "9815566778",
        paramedicName: "Joseph Mathew",
        oxygenOnBoard: true,
        ventilator: true,
        lastServiceAt: new Date(Date.now() - 70 * 86_400_000),
        nextServiceDue: new Date(Date.now() + 20 * 86_400_000),
      },
    })

    const completedNo = await nextSequence("ambulance.trip")
    const dispatched = new Date(Date.now() - 5 * 3_600_000)
    await prisma.ambulanceTrip.create({
      data: {
        tripNo: completedNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        ambulanceId: bls.id,
        purpose: "INTERFACILITY_TRANSFER",
        status: "COMPLETED",
        priority: "HIGH",
        pickupAddress: "DigitalFueled Hospital, Sector 44, Gurugram",
        dropAddress: "Medanta, Sector 38, Gurugram",
        contactName: "Sunita Devi",
        contactPhone: "9873301122",
        requestedById: nurseUserPhase7?.id ?? null,
        requestedAt: new Date(dispatched.getTime() - 15 * 60_000),
        dispatchedAt: dispatched,
        atSceneAt: new Date(dispatched.getTime() + 20 * 60_000),
        completedAt: new Date(dispatched.getTime() + 105 * 60_000),
        odometerStart: 48210,
        odometerEnd: 48248,
        fareAmount: 3500,
        notes: "Stable patient transferred for a cardiology opinion; handover accepted at the gate.",
      },
    })

    const liveNo = await nextSequence("ambulance.trip")
    await prisma.ambulanceTrip.create({
      data: {
        tripNo: liveNo.formatted,
        organizationId: organization.id,
        facilityId: facility.id,
        ambulanceId: als.id,
        purpose: "EMERGENCY_PICKUP",
        status: "DISPATCHED",
        priority: "URGENT",
        pickupAddress: "DLF Phase 3, Sector 24, Gurugram",
        dropAddress: "DigitalFueled Hospital emergency bay",
        contactName: "Mohit Sharma",
        contactPhone: "9910055331",
        requestedById: nurseUserPhase7?.id ?? null,
        requestedAt: new Date(Date.now() - 12 * 60_000),
        dispatchedAt: new Date(Date.now() - 9 * 60_000),
        notes: "Chest pain, 54-year-old male, conscious. Ambulance 2 en route with oxygen running.",
      },
    })
    console.log("  ✓ fleet: 2 vehicles, 1 completed trip, 1 live dispatch")
  } else {
    console.log(`  • fleet: ${fleetCount} vehicles already present — skipped`)
  }


  // ─── Workforce: shifts, staff records, rosters, attendance, leave, payroll ──
  const shiftCount = await prisma.shift.count()
  if (shiftCount === 0) {
    const SHIFTS = [
      { code: "MORNING", name: "Morning", startMinute: 8 * 60, endMinute: 14 * 60, breakMinutes: 0, isNight: false },
      { code: "EVENING", name: "Evening", startMinute: 14 * 60, endMinute: 20 * 60, breakMinutes: 0, isNight: false },
      { code: "NIGHT", name: "Night", startMinute: 20 * 60, endMinute: 8 * 60, breakMinutes: 30, isNight: true },
      { code: "GEN", name: "General (9–5)", startMinute: 9 * 60, endMinute: 17 * 60, breakMinutes: 45, isNight: false },
    ]
    const shiftByCode = new Map<string, string>()
    for (const shift of SHIFTS) {
      const row = await prisma.shift.create({
        data: { facilityId: facility.id, ...shift, graceMinutes: 10, isActive: true },
      })
      shiftByCode.set(shift.code, row.id)
    }

    // One staff record per seeded login, plus two people who never sign in.
    const employees = await prisma.user.findMany({
      where: { email: { in: DEMO_USERS.map((person) => person.email) } },
      select: {
        id: true,
        name: true,
        email: true,
        employeeCode: true,
        designation: true,
        departmentId: true,
        facilityId: true,
      },
    })

    const SALARY: Record<string, [number, number, number]> = {
      "super-admin": [90000, 36000, 12000],
      "hospital-admin": [110000, 44000, 16000],
      doctor: [180000, 72000, 40000],
      nurse: [42000, 16800, 9000],
      reception: [28000, 11200, 5000],
      lab: [35000, 14000, 6000],
      radiology: [38000, 15200, 6500],
      pharmacy: [32000, 12800, 5500],
      bloodbank: [34000, 13600, 6000],
      billing: [30000, 12000, 5000],
      insurance: [32000, 12800, 5500],
      hr: [55000, 22000, 9000],
      stores: [30000, 12000, 5000],
      support: [18000, 7200, 3000],
      auditor: [60000, 24000, 9000],
    }

    const shiftForRole = (role: string) =>
      role === "nurse" ? shiftByCode.get("MORNING")! : shiftByCode.get("GEN")!

    let created = 0
    for (const employee of employees) {
      const person = DEMO_USERS.find((row) => row.email === employee.email)
      if (!person) continue
      const roleKey = person.role === "doctor" ? "doctor" : person.role.replace("-manager", "")
      const pay = SALARY[roleKey] ?? SALARY.support
      const joinedAt = new Date(Date.now() - (400 + created * 37) * 86_400_000)

      const profile = await prisma.employeeProfile.create({
        data: {
          organizationId: organization.id,
          facilityId: employee.facilityId ?? facility.id,
          departmentId: employee.departmentId,
          userId: employee.id,
          code: employee.employeeCode ?? `EMP-${9000 + created}`,
          designation: employee.designation ?? person.designation,
          employmentType: person.role === "doctor" ? "CONSULTANT" : "PERMANENT",
          status: "ACTIVE",
          dateOfJoining: joinedAt,
          defaultShiftId: shiftForRole(roleKey),
          weeklyOffDays: roleKey === "nurse" ? "0,6" : "0",
          overtimeEligible: ["nurse", "support", "lab", "radiology"].includes(roleKey),
          bankName: "HDFC Bank",
          bankAccountNo: `XXXXXX${(4411 + created * 7).toString().padStart(4, "0")}`,
          ifscCode: "HDFC0000123",
          panNumber: `ABCDE${1000 + created}${String.fromCharCode(65 + created)}`,
          pfNumber: `PF/DL/${12000 + created}`,
          uanNumber: `10020030${4000 + created}`,
          emergencyContactName: "Family contact",
          emergencyContactPhone: `98${10000000 + created * 137}`,
          highestQualification: roleKey === "doctor" ? "MBBS, MD" : "B.Sc Nursing",
        },
      })

      await prisma.salaryStructure.create({
        data: {
          employeeId: profile.id,
          effectiveFrom: new Date(Date.UTC(new Date().getUTCFullYear(), 3, 1)),
          isActive: true,
          lines: {
            create: [
              { kind: "EARNING", code: "BASIC", name: "Basic pay", amount: pay[0], sortOrder: 0 },
              { kind: "EARNING", code: "HRA", name: "House rent allowance", amount: pay[1], sortOrder: 1 },
              { kind: "EARNING", code: "SPECIAL", name: "Special allowance", amount: pay[2], sortOrder: 2 },
              ...(roleKey === "nurse"
                ? [
                    {
                      kind: "EARNING" as const,
                      code: "NURSING",
                      name: "Nursing allowance",
                      amount: 4000,
                      sortOrder: 3,
                    },
                  ]
                : []),
              ...(roleKey === "support"
                ? [
                    {
                      kind: "DEDUCTION" as const,
                      code: "CANTEEN",
                      name: "Canteen recovery",
                      amount: 800,
                      sortOrder: 4,
                    },
                  ]
                : []),
            ],
          },
        },
      })
      created += 1
    }

    // Two staff with no login at all — the register is not the user table.
    for (const [index, person] of [
      { code: "EMP-9501", designation: "Ward attendant", shift: "MORNING" },
      { code: "EMP-9502", designation: "OT technician", shift: "EVENING" },
    ].entries()) {
      const profile = await prisma.employeeProfile.create({
        data: {
          organizationId: organization.id,
          facilityId: facility.id,
          code: person.code,
          designation: person.designation,
          employmentType: "PERMANENT",
          status: "ACTIVE",
          dateOfJoining: new Date(Date.now() - (120 + index * 60) * 86_400_000),
          defaultShiftId: shiftByCode.get(person.shift)!,
          weeklyOffDays: "0",
          overtimeEligible: true,
        },
      })
      await prisma.salaryStructure.create({
        data: {
          employeeId: profile.id,
          effectiveFrom: new Date(Date.UTC(new Date().getUTCFullYear(), 3, 1)),
          isActive: true,
          lines: {
            create: [
              { kind: "EARNING", code: "BASIC", name: "Basic pay", amount: 16000, sortOrder: 0 },
              { kind: "EARNING", code: "HRA", name: "House rent allowance", amount: 6400, sortOrder: 1 },
              { kind: "EARNING", code: "SPECIAL", name: "Special allowance", amount: 2600, sortOrder: 2 },
            ],
          },
        },
      })
    }

    const allStaff = await prisma.employeeProfile.findMany({
      where: { facilityId: facility.id },
      orderBy: { code: "asc" },
      select: { id: true, code: true, defaultShiftId: true, weeklyOffDays: true, overtimeEligible: true },
    })

    // Next seven days of duties — nurses on a rotation, everyone else on general shift.
    const shiftIds = Array.from(shiftByCode.values())
    for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
      const day = new Date(Date.now() + dayOffset * 86_400_000)
      const date = new Date(
        Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate())
      )
      for (const [index, member] of allStaff.entries()) {
        const rotation = shiftIds[(index + dayOffset) % shiftIds.length]
        await prisma.rosterEntry.create({
          data: {
            facilityId: facility.id,
            employeeId: member.id,
            shiftId: dayOffset % 7 === 6 ? shiftByCode.get("NIGHT")! : member.defaultShiftId ?? rotation,
            date,
            status: dayOffset === 0 ? "CONFIRMED" : "PLANNED",
          },
        })
      }
    }

    // Ten days of attendance this month, with a deliberate absence and half day.
    const today = new Date()
    let attendanceRows = 0
    for (let back = 0; back < 10; back += 1) {
      const day = new Date(today.getTime() - back * 86_400_000)
      if (day.getUTCDay() === 0) continue
      const date = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()))
      for (const [index, member] of allStaff.entries()) {
        const slot = (index + back) % 11
        const status =
          slot === 5 ? "ABSENT" : slot === 8 ? "HALF_DAY" : slot === 9 ? "LEAVE" : "PRESENT"
        const checkInMinute = 9 * 60 + (slot === 3 ? 25 : 0)
        const worked = status === "HALF_DAY" ? 240 : status === "PRESENT" ? 480 : 0
        await prisma.attendanceRecord.create({
          data: {
            facilityId: facility.id,
            employeeId: member.id,
            shiftId: member.defaultShiftId,
            date,
            status,
            source: "MANUAL",
            checkInAt:
              status === "PRESENT" || status === "HALF_DAY"
                ? new Date(date.getTime() + checkInMinute * 60_000)
                : null,
            checkOutAt:
              status === "PRESENT" || status === "HALF_DAY"
                ? new Date(date.getTime() + (checkInMinute + worked) * 60_000)
                : null,
            workedMinutes: worked,
            overtimeMinutes:
              member.overtimeEligible && status === "PRESENT" && slot === 2 ? 60 : 0,
            lateMinutes: slot === 3 ? 15 : 0,
            note: status === "LEAVE" ? "Approved earned leave" : null,
          },
        })
        attendanceRows += 1
      }
    }

    // Leave types, balances and three applications in different states.
    const LEAVE_TYPES = [
      { code: "EL", name: "Earned leave", quota: 18, isPaid: true, max: 15 },
      { code: "CL", name: "Casual leave", quota: 12, isPaid: true, max: 3 },
      { code: "SL", name: "Sick leave", quota: 10, isPaid: true, max: 7 },
      { code: "ML", name: "Maternity leave", quota: 182, isPaid: true, max: 182 },
      { code: "LWP", name: "Leave without pay", quota: 0, isPaid: false, max: null },
    ]
    const leaveTypeByCode = new Map<string, string>()
    for (const type of LEAVE_TYPES) {
      const row = await prisma.leaveType.create({
        data: {
          organizationId: organization.id,
          code: type.code,
          name: type.name,
          annualQuota: type.quota,
          isPaid: type.isPaid,
          allowHalfDay: type.code !== "ML",
          maxConsecutive: type.max,
          requiresDocument: type.code === "ML" || type.code === "SL",
        },
      })
      leaveTypeByCode.set(type.code, row.id)
    }

    const year = new Date().getUTCFullYear()
    for (const member of allStaff) {
      for (const type of LEAVE_TYPES.filter((row) => row.isPaid)) {
        await prisma.leaveBalance.create({
          data: {
            employeeId: member.id,
            leaveTypeId: leaveTypeByCode.get(type.code)!,
            year,
            entitled: type.quota,
            used: type.code === "EL" ? 2 : type.code === "CL" ? 1 : 0,
          },
        })
      }
    }

    const HOLIDAYS = [
      { month: 0, day: 26, name: "Republic Day" },
      { month: 2, day: 8, name: "Holi" },
      { month: 7, day: 15, name: "Independence Day" },
      { month: 9, day: 2, name: "Gandhi Jayanti" },
      { month: 11, day: 25, name: "Christmas" },
    ]
    for (const holiday of HOLIDAYS) {
      await prisma.holiday.create({
        data: {
          facilityId: facility.id,
          date: new Date(Date.UTC(year, holiday.month, holiday.day)),
          name: holiday.name,
        },
      })
    }

    const approver = await prisma.user.findUnique({
      where: { email: "hr@digitalfueled.com" },
      select: { id: true },
    })
    const leaveSeed = [
      { member: allStaff[0], type: "CL", days: 2, status: "APPROVED" as const, offset: 4, reason: "Family function" },
      { member: allStaff[1], type: "EL", days: 3, status: "PENDING" as const, offset: 9, reason: "Annual holiday" },
      { member: allStaff[2], type: "EL", days: 1, status: "REJECTED" as const, offset: -6, reason: "Personal errand" },
    ]
    let leaveValue = 1
    for (const row of leaveSeed) {
      const from = new Date(Date.now() + row.offset * 86_400_000)
      const to = new Date(from.getTime() + (row.days - 1) * 86_400_000)
      await prisma.leaveRequest.create({
        data: {
          requestNo: `LV-${String(year).slice(-2)}-${String(leaveValue++).padStart(5, "0")}`,
          organizationId: organization.id,
          facilityId: facility.id,
          employeeId: row.member.id,
          leaveTypeId: leaveTypeByCode.get(row.type)!,
          fromDate: new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate())),
          toDate: new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate())),
          days: row.days,
          reason: row.reason,
          status: row.status,
          decidedById: row.status === "PENDING" ? null : approver?.id ?? null,
          decidedAt: row.status === "PENDING" ? null : new Date(),
          decisionNote: row.status === "REJECTED" ? "Clinic is short-staffed that week." : null,
        },
      })
    }
    await prisma.numberSequence.update({
      where: { key: "hr.leave" },
      data: { nextValue: leaveValue, year },
    })

    // Last month, paid in full — so the payroll screen opens with history rather
    // than an empty table and the YTD figure means something.
    const lastMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1))
    const lastMonthEnd = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0)
    )
    const periodDays = lastMonthEnd.getUTCDate()
    const runNo = `PRL-${today.getUTCFullYear()}-00001`
    const staffWithPay = await prisma.employeeProfile.findMany({
      where: { facilityId: facility.id },
      select: {
        id: true,
        employmentType: true,
        structures: {
          where: { isActive: true },
          take: 1,
          select: { lines: { orderBy: { sortOrder: "asc" } } },
        },
      },
    })

    let gross = 0
    let deductions = 0
    let net = 0
    let employerPfTotal = 0
    const slips: {
      employeeId: string
      gross: number
      deductions: number
      net: number
      employerPf: number
      lines: { kind: string; code: string; name: string; amount: number; note?: string }[]
    }[] = []

    for (const member of staffWithPay) {
      const structure = member.structures[0]
      if (!structure) continue
      const payslip = computePayslip({
        daysInMonth: periodDays,
        payableDays: periodDays,
        lines: structure.lines.map((line) => ({
          kind: line.kind as "EARNING" | "DEDUCTION" | "EMPLOYER",
          code: line.code,
          name: line.name,
          amount: Number(line.amount),
        })),
        statutory: member.employmentType !== "CONSULTANT" && member.employmentType !== "VISITING",
      })
      slips.push({
        employeeId: member.id,
        gross: payslip.grossEarnings,
        deductions: payslip.totalDeductions,
        net: payslip.netPay,
        employerPf: payslip.employerPf,
        lines: payslip.lines,
      })
      gross += payslip.grossEarnings
      deductions += payslip.totalDeductions
      net += payslip.netPay
      employerPfTotal += payslip.employerPf
    }

    const run = await prisma.payrollRun.create({
      data: {
        runNo,
        organizationId: organization.id,
        facilityId: facility.id,
        periodStart: lastMonth,
        periodEnd: lastMonthEnd,
        status: "PAID",
        workingDays: periodDays,
        employeeCount: slips.length,
        totalGross: gross,
        totalDeductions: deductions,
        totalNet: net,
        totalEmployerPf: employerPfTotal,
        processedById: approver?.id ?? null,
        processedAt: lastMonthEnd,
        approvedById: approver?.id ?? null,
        approvedAt: lastMonthEnd,
        paidAt: new Date(lastMonthEnd.getTime() + 86_400_000),
        notes: "Seeded month — paid in full, no loss of pay.",
      },
    })

    let payslipValue = 1
    for (const slip of slips) {
      const payslipNo = `PSL-${today.getUTCFullYear()}-${String(payslipValue++).padStart(5, "0")}`
      const payslip = await prisma.payslip.create({
        data: {
          payslipNo,
          runId: run.id,
          employeeId: slip.employeeId,
          status: "PAID",
          daysInMonth: periodDays,
          daysPaid: periodDays,
          daysLop: 0,
          presentDays: periodDays,
          leaveDays: 0,
          grossEarnings: slip.gross,
          totalDeductions: slip.deductions,
          netPay: slip.net,
          employerPf: slip.employerPf,
          paidAt: lastMonthEnd,
        },
      })
      await prisma.payslipLine.createMany({
        data: slip.lines.map((line, index) => ({
          payslipId: payslip.id,
          kind: line.kind as "EARNING" | "DEDUCTION" | "EMPLOYER",
          code: line.code,
          name: line.name,
          amount: line.amount,
          sortOrder: index,
          note: line.note ?? null,
        })),
      })
    }

    await prisma.numberSequence.update({
      where: { key: "payroll.payslip" },
      data: { nextValue: payslipValue, year },
    })
    await prisma.numberSequence.update({
      where: { key: "payroll.run" },
      data: { nextValue: 2, year },
    })

    console.log(
      `  ✓ workforce: ${SHIFTS.length} shifts, ${allStaff.length} staff (2 without logins), ${allStaff.length * 7} roster entries`
    )
    console.log(`  ✓ attendance: ${attendanceRows} rows over the last 10 working days`)
    console.log(
      `  ✓ leave: ${LEAVE_TYPES.length} types, ${allStaff.length * 3} balances, 3 requests, ${HOLIDAYS.length} holidays`
    )
    console.log(
      `  ✓ payroll: ${runNo} paid (${slips.length} payslips, net ₹${net.toLocaleString("en-IN")})`
    )
  } else {
    console.log(`  • workforce: ${shiftCount} shifts already present — skipped`)
  }

  // ─── Portal access & notifications (Phase 9) ───────────────────────────────
  // One patient gets a real login of their own, so the portal can be exercised
  // end to end without inventing data at request time.
  const portalEmail = "patient@digitalfueled.com"
  const firstPatient = await prisma.patient.findFirst({
    where: { organizationId: organization.id },
    orderBy: { registeredAt: "asc" },
    select: { id: true, mrn: true, firstName: true, lastName: true, userId: true },
  })

  if (firstPatient) {
    const portalUser = await prisma.user.upsert({
      where: { email: portalEmail },
      update: {
        name: `${firstPatient.firstName} ${firstPatient.lastName}`,
        facilityId: facility.id,
        organizationId: organization.id,
        status: "ACTIVE",
        isActive: true,
        passwordHash,
      },
      create: {
        name: `${firstPatient.firstName} ${firstPatient.lastName}`,
        email: portalEmail,
        designation: "Patient",
        facilityId: facility.id,
        organizationId: organization.id,
        status: "ACTIVE",
        isActive: true,
        passwordHash,
        emailVerified: new Date(),
        passwordChangedAt: new Date(),
      },
    })

    const patientRoleId = roleBySlug.get("patient")
    if (patientRoleId) {
      await prisma.userRole.deleteMany({ where: { userId: portalUser.id } })
      await prisma.userRole.create({
        data: { userId: portalUser.id, roleId: patientRoleId, scope: "ALL" },
      })
    }

    await prisma.patient.update({
      where: { id: firstPatient.id },
      data: { userId: portalUser.id },
    })

    console.log(`  ✓ portal login: ${portalEmail} → ${firstPatient.mrn}`)
  }

  const notificationCount = await prisma.notification.count({
    where: { organizationId: organization.id },
  })

  if (notificationCount === 0) {
    const adminUser = staffByEmail.get("admin@digitalfueled.com")
    const portalUser = await prisma.user.findUnique({
      where: { email: portalEmail },
      select: { id: true },
    })
    const hrs = (count: number) => new Date(Date.now() - count * 3_600_000)

    const inbox = [
      {
        userId: adminUser?.id,
        type: "ALERT" as const,
        title: "Critical result awaiting acknowledgement",
        body:
          "A potassium result crossed the critical threshold on a STAT order. The ordering clinician and the ward have been alerted.",
        link: "/lab",
        createdAt: hrs(2),
        readAt: null,
      },
      {
        userId: adminUser?.id,
        type: "APPROVAL" as const,
        title: "Payroll run needs approval",
        body:
          "The latest run is computed. Nothing is paid until it is approved, and payslips are frozen at that moment.",
        link: "/payroll",
        createdAt: hrs(6),
        readAt: null,
      },
      {
        userId: adminUser?.id,
        type: "TASK" as const,
        title: "Three stock items are at their reorder level",
        body: "Consumables dipped below reorder during the morning issue. Raise a purchase requisition.",
        link: "/inventory",
        createdAt: hrs(26),
        readAt: null,
      },
      {
        userId: adminUser?.id,
        type: "INFO" as const,
        title: "Monthly analytics are ready",
        body: "Revenue, occupancy and turnaround for the last six months are on the analytics page.",
        link: "/analytics",
        createdAt: hrs(50),
        readAt: hrs(49),
      },
      {
        userId: adminUser?.id,
        type: "SYSTEM" as const,
        title: "Notification centre is live",
        body:
          "Approvals, critical results and stock alerts now arrive here, written in the same transaction as the change that caused them.",
        link: "/notifications",
        createdAt: hrs(72),
        readAt: hrs(70),
      },
      {
        userId: portalUser?.id,
        type: "INFO" as const,
        title: "Your results have been released",
        body:
          "A clinician has verified your laboratory results. Open Results to read them — a flagged value is not a diagnosis.",
        link: "/portal/reports",
        createdAt: hrs(8),
        readAt: null,
      },
      {
        userId: portalUser?.id,
        type: "INFO" as const,
        title: "Appointment reminder",
        body:
          "You have an upcoming appointment. Please arrive ten minutes early with your UHID card.",
        link: "/portal/appointments",
        createdAt: hrs(30),
        readAt: null,
      },
    ].filter((row) => Boolean(row.userId))

    if (inbox.length > 0) {
      await prisma.notification.createMany({
        data: inbox.map((row) => ({
          organizationId: organization.id,
          facilityId: facility.id,
          userId: row.userId!,
          type: row.type,
          title: row.title,
          body: row.body,
          link: row.link,
          createdAt: row.createdAt,
          readAt: row.readAt,
        })),
      })
    }

    console.log(`  ✓ notifications: ${inbox.length}`)
  } else {
    console.log(`  • notifications: ${notificationCount} already present — skipped`)
  }


  // ─── Weigh-in history (Phase 9.1) ──────────────────────────────────────────
  // Weight and height are what a growth / BMI chart is drawn from, and a chart
  // needs more than one point. These are ordinary outpatient weigh-ins spread
  // over a year, including two children whose growth is the point.
  const weighedCount = await prisma.vitalSigns.count({
    where: { weightKg: { not: null } },
  })

  if (weighedCount === 0) {
    const nurse = staffByEmail.get("nurse.k@digitalfueled.com")
    const roster = await prisma.patient.findMany({
      where: { organizationId: organization.id },
      orderBy: { registeredAt: "asc" },
      take: 12,
      select: { id: true, dateOfBirth: true, firstName: true, lastName: true },
    })

    const ageOf = (dob: Date | null) =>
      dob ? Math.floor((Date.now() - dob.getTime()) / (365.25 * 86_400_000)) : 30

    // [weight kg …, height cm …, days ago …] — a steady line with one adult who
    // has lost 6% of body weight, which is the finding the chart exists to show.
    const ADULT_SERIES = [
      { kg: [86.2, 87.0, 88.4, 89.1], cm: [170, 170, 170, 170] },
      { kg: [62.4, 63.1, 61.8, 62.2], cm: [158, 158, 158, 158] },
      { kg: [74.9, 73.6, 71.8, 70.4], cm: [176, 176, 176, 176] },
      { kg: [91.5, 90.8, 92.2, 91.0], cm: [168, 168, 168, 168] },
      { kg: [68.0, 68.4, 68.1, 68.6], cm: [165, 165, 165, 165] },
      { kg: [55.2, 55.8, 54.9, 55.4], cm: [152, 152, 152, 152] },
    ]
    const DAYS_AGO = [430, 300, 170, 40]

    // A child's numbers are derived from age rather than copied from a slot:
    // a rough height of 76 + 6 cm a year and 8 + 2 kg a year, growing on by
    // about 0.5 cm and 0.25 kg a month. Illustrative, not a percentile curve.
    const childSeries = (age: number) => {
      const startKg = Math.round((8 + 2 * age) * 10) / 10
      const startCm = Math.round(76 + 6 * age)
      return {
        kg: [0, 1, 2, 3].map((step) => Math.round((startKg + step * 0.25) * 10) / 10),
        cm: [0, 1, 2, 3].map((step) => Math.round((startCm + step * 0.5) * 10) / 10),
      }
    }

    let adultIndex = 0
    let readings = 0

    for (const person of roster) {
      const age = ageOf(person.dateOfBirth)
      const series =
        age < 18
          ? childSeries(age)
          : ADULT_SERIES[adultIndex++ % ADULT_SERIES.length]
      if (!series) continue

      for (const [index, days] of DAYS_AGO.entries()) {
        const recordedAt = new Date(Date.now() - days * 86_400_000)
        recordedAt.setUTCHours(9 + index, 20, 0, 0)
        await prisma.vitalSigns.create({
          data: {
            patientId: person.id,
            recordedAt,
            recordedById: nurse?.id ?? null,
            weightKg: series.kg[index],
            heightCm: series.cm[index],
            pulse: 72 + ((index * 7 + age) % 12),
            systolic: 118 + ((index * 5 + age) % 14),
            diastolic: 74 + ((index * 3) % 8),
            respRate: 16,
            spo2: 97 + (index % 2),
            temperatureC: 36.6,
            notes: index === 0 ? "Baseline weight at registration." : null,
          },
        })
        readings += 1
      }
    }

    console.log(`  ✓ weigh-ins: ${readings} readings across ${roster.length} patients`)
  } else {
    console.log(`  • weigh-ins: ${weighedCount} readings already present — skipped`)
  }


  // ─── Admission deposits as real money ─────────────────────────────────────
  // The live admit flow records the deposit as an advance payment; seeded stays
  // must match, or the IPD billing panel contradicts the stay summary.
  {
    const stays = await prisma.admission.findMany({
      where: { organizationId: organization.id, depositAmount: { gt: 0 } },
      select: { id: true, admissionNo: true, patientId: true, admittedAt: true, depositAmount: true },
    })
    let recorded = 0
    for (const stay of stays) {
      const note = `Admission deposit — ${stay.admissionNo}`
      const exists = await prisma.payment.findFirst({
        where: { patientId: stay.patientId, isAdvance: true, notes: note },
        select: { id: true },
      })
      if (exists) continue
      const sequence = await nextSequence("billing.payment")
      await prisma.payment.create({
        data: {
          paymentNo: sequence.formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: stay.patientId,
          amount: stay.depositAmount,
          method: "CARD",
          status: "COMPLETED",
          isAdvance: true,
          unappliedAmount: stay.depositAmount,
          receivedAt: stay.admittedAt,
          receivedById: staffByEmail.get("billing@digitalfueled.com")?.id ?? null,
          notes: note,
        },
      })
      recorded += 1
    }
    console.log(`  ✓ admission deposits: ${recorded} recorded as advances`)
  }

  // ─── Six months of settled OPD history ────────────────────────────────────
  // Trend charts (revenue cycle, footfall, payer mix) need a past to draw. This
  // block lays down completed clinic visits for the previous five months and the
  // earlier part of this one, each with its charges, a fully paid invoice, the
  // payment and its allocation — so every ledger invariant still holds.
  const historyCutoff = new Date(Date.now() - 2 * 86_400_000)
  const existingHistory = await prisma.appointment.count({
    where: { organizationId: organization.id, notes: "seed:history" },
  })
  if (existingHistory === 0) {
    let state = 20261120
    const rand = () => {
      state |= 0
      state = (state + 0x6d2b79f5) | 0
      let t = Math.imul(state ^ (state >>> 15), 1 | state)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const pick = <T,>(items: readonly T[]) => items[Math.floor(rand() * items.length)]
    const newId = () => `h${Date.now().toString(36)}${Math.floor(rand() * 1e12).toString(36)}`.slice(0, 25)

    const historyDoctors = await prisma.doctorProfile.findMany({
      where: { isActive: true },
      select: { id: true, departmentId: true, consultationFee: true, slotMinutes: true },
    })
    // A realistic patient population: the hand-written demo records plus a
    // registered catchment spread over the period, so search, lists and trends
    // look like a working hospital rather than a fixture.
    const FIRST_F = ["Aanya", "Diya", "Kavya", "Meera", "Neha", "Pooja", "Riya", "Sanya", "Shreya", "Tanvi", "Anjali", "Bhavna", "Deepika", "Gauri", "Ishani", "Jyoti", "Lata", "Madhu", "Nandini", "Radhika", "Sunita", "Usha", "Vandana", "Farah", "Simran", "Harleen", "Lakshmi", "Revathi"]
    const FIRST_M = ["Aarav", "Vihaan", "Arjun", "Rohan", "Kabir", "Ishaan", "Aditya", "Rahul", "Siddharth", "Vikram", "Manish", "Nitin", "Pranav", "Rajesh", "Sandeep", "Tarun", "Varun", "Yash", "Imran", "Gurpreet", "Harsh", "Kunal", "Mohit", "Naveen", "Om", "Suresh", "Venkat", "Joseph"]
    const LAST = ["Sharma", "Verma", "Gupta", "Mehta", "Iyer", "Nair", "Reddy", "Rao", "Kapoor", "Malhotra", "Singh", "Chopra", "Bansal", "Agarwal", "Joshi", "Kulkarni", "Desai", "Patel", "Shah", "Banerjee", "Chatterjee", "Das", "Khan", "Qureshi", "Fernandes", "Pillai", "Menon", "Saxena", "Tiwari", "Mishra", "Bhatia", "Sethi", "Arora", "Gill"]
    const CITIES = [
      { city: "New Delhi", state: "Delhi", pin: "1100" },
      { city: "Gurugram", state: "Haryana", pin: "1220" },
      { city: "Noida", state: "Uttar Pradesh", pin: "2013" },
      { city: "Faridabad", state: "Haryana", pin: "1210" },
      { city: "Ghaziabad", state: "Uttar Pradesh", pin: "2010" },
    ]
    const BLOOD = ["A_POSITIVE", "B_POSITIVE", "O_POSITIVE", "AB_POSITIVE", "O_POSITIVE", "B_POSITIVE", "A_NEGATIVE", "O_NEGATIVE", "B_NEGATIVE", "UNKNOWN"] as const
    const mrnSeq = await prisma.numberSequence.findUniqueOrThrow({ where: { key: "patient.mrn" } })
    let mrnNo = mrnSeq.nextValue
    const mrnPrefix = mrnSeq.prefix.replace(/\{YYYY\}/g, String(new Date().getFullYear()))
    const nowMs = Date.now()
    const spanStart = new Date(new Date().getFullYear(), new Date().getMonth() - 6, 1).getTime()
    const generated: Prisma.PatientCreateManyInput[] = []
    for (let index = 0; index < 156; index += 1) {
      const female = rand() < 0.5
      const firstName = pick(female ? FIRST_F : FIRST_M)
      const lastName = pick(LAST)
      const age = rand() < 0.12 ? 2 + Math.floor(rand() * 14) : 18 + Math.floor(rand() * 64)
      const dob = new Date(nowMs - (age * 365.25 + rand() * 300) * 86_400_000)
      // Registrations skew toward recent months as the catchment grows.
      const registeredAt = new Date(spanStart + Math.pow(rand(), 0.8) * (historyCutoff.getTime() - spanStart))
      const place = pick(CITIES)
      generated.push({
        id: newId(),
        organizationId: organization.id,
        facilityId: facility.id,
        mrn: `${mrnPrefix}${String(mrnNo++).padStart(mrnSeq.padding, "0")}`,
        firstName,
        lastName,
        dateOfBirth: dateOnlyUtc(dob.toISOString().slice(0, 10)),
        gender: female ? "FEMALE" : "MALE",
        bloodGroup: pick(BLOOD),
        maritalStatus: age >= 26 ? (rand() < 0.8 ? "Married" : "Single") : "Single",
        phone: `9${String(700000000 + Math.floor(rand() * 299999999))}`,
        email: rand() < 0.45 ? `${firstName}.${lastName}.${mrnNo}@mail.example.in`.toLowerCase() : null,
        city: place.city,
        state: place.state,
        postalCode: `${place.pin}${String(10 + Math.floor(rand() * 89))}`,
        country: "IN",
        emergencyContactName: `${pick(female ? FIRST_M : FIRST_F)} ${lastName}`,
        emergencyContactRelation: age < 18 ? "Parent" : pick(["Spouse", "Sibling", "Child", "Parent"]),
        emergencyContactPhone: `9${String(700000000 + Math.floor(rand() * 299999999))}`,
        registeredAt,
        registeredById: staffByEmail.get("reception@digitalfueled.com")?.id ?? null,
        createdAt: registeredAt,
      })
    }
    await prisma.patient.createMany({ data: generated })
    await prisma.numberSequence.update({ where: { key: "patient.mrn" }, data: { nextValue: mrnNo } })

    const historyPatients = await prisma.patient.findMany({
      where: { organizationId: organization.id, deletedAt: null },
      select: { id: true, facilityId: true, registeredAt: true },
    })
    const cashier = staffByEmail.get("billing@digitalfueled.com")?.id ?? null

    const LAB_TESTS = [
      { name: "Complete blood count", price: 450 },
      { name: "Lipid profile", price: 900 },
      { name: "HbA1c", price: 650 },
      { name: "Liver function test", price: 1100 },
      { name: "Kidney function test", price: 950 },
      { name: "Thyroid profile (T3, T4, TSH)", price: 1200 },
      { name: "Vitamin D (25-OH)", price: 1800 },
    ]
    const IMAGING = [
      { name: "X-ray chest PA view", price: 650 },
      { name: "Ultrasound abdomen", price: 1800 },
      { name: "2D echocardiography", price: 2800 },
      { name: "CT brain (plain)", price: 4200 },
    ]
    const PROCEDURES = [
      { name: "Treadmill stress test", price: 3200 },
      { name: "Holter monitoring (24 h)", price: 4500 },
      { name: "Upper GI endoscopy", price: 6500 },
      { name: "Coronary angiography (day care)", price: 18500 },
      { name: "Minor procedure — wound debridement", price: 2500 },
    ]
    const REASONS = [
      "Routine follow-up", "Chest discomfort", "Blood pressure review", "Fever and cough",
      "Diabetes review", "Joint pain", "Breathlessness on exertion", "Lab report review",
      "Palpitations", "Headache", "Annual health check", "Post-procedure review",
    ]
    const METHODS = ["UPI", "UPI", "UPI", "UPI", "CASH", "CASH", "CARD", "CARD", "CARD", "NETBANKING"] as const

    const appointmentRows: Prisma.AppointmentCreateManyInput[] = []
    const invoiceRows: Prisma.InvoiceCreateManyInput[] = []
    const itemRows: Prisma.InvoiceItemCreateManyInput[] = []
    const chargeRows: Prisma.ServiceChargeCreateManyInput[] = []
    const paymentRows: Prisma.PaymentCreateManyInput[] = []
    const allocationRows: Prisma.PaymentAllocationCreateManyInput[] = []

    const aptSeq = await prisma.numberSequence.findUniqueOrThrow({ where: { key: "appointment" } })
    const invSeq = await prisma.numberSequence.findUniqueOrThrow({ where: { key: "billing.invoice" } })
    const paySeq = await prisma.numberSequence.findUniqueOrThrow({ where: { key: "billing.payment" } })
    let aptNo = aptSeq.nextValue
    let invNo = invSeq.nextValue
    let payNo = paySeq.nextValue
    const yearNow = new Date().getFullYear()
    const yy = String(yearNow).slice(-2)

    const now = new Date()
    const first = new Date(now.getFullYear(), now.getMonth() - 5, 1)
    let visits = 0
    for (let day = new Date(first); day < historyCutoff; day = new Date(day.getTime() + 86_400_000)) {
      if (day.getDay() === 0) continue // OPD closed on Sundays
      const monthIndex = (day.getFullYear() - first.getFullYear()) * 12 + day.getMonth() - first.getMonth()
      const growth = 0.75 + monthIndex * 0.07
      const dateISO = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`

      for (const doctor of historyDoctors) {
        const count = Math.max(1, Math.round((2 + rand() * 3) * growth))
        for (let index = 0; index < count; index += 1) {
          const eligible = historyPatients.filter((patient) => patient.registeredAt <= day)
          const patient = eligible.length > 0 ? pick(eligible) : null
          if (!patient) continue
          const startMinute = 9 * 60 + index * (doctor.slotMinutes || 15)
          const start = zonedMinutesToUtc(dateISO, startMinute, timezone)
          const end = new Date(start.getTime() + (doctor.slotMinutes || 15) * 60_000)
          const fee = Number(doctor.consultationFee ?? 800)
          const appointmentId = newId()
          appointmentRows.push({
            id: appointmentId,
            appointmentNo: `APT-${yearNow}-${String(aptNo++).padStart(6, "0")}`,
            organizationId: organization.id,
            facilityId: patient.facilityId ?? facility.id,
            patientId: patient.id,
            doctorProfileId: doctor.id,
            departmentId: doctor.departmentId,
            scheduledDate: dateOnlyUtc(dateISO),
            scheduledStart: start,
            scheduledEnd: end,
            type: rand() < 0.45 ? "FOLLOW_UP" : "NEW",
            status: "COMPLETED",
            source: pick(["WALK_IN", "PHONE", "ONLINE", "REFERRAL"] as const),
            reason: pick(REASONS),
            notes: "seed:history",
            fee,
            checkedInAt: new Date(start.getTime() - 10 * 60_000),
            startedAt: start,
            completedAt: end,
            createdAt: new Date(start.getTime() - 86_400_000),
          })

          // Lines for this visit.
          const lines: { type: "CONSULTATION" | "LAB" | "RADIOLOGY" | "PROCEDURE"; name: string; price: number }[] = [
            { type: "CONSULTATION", name: "Consultation fee", price: fee },
          ]
          if (rand() < 0.4) {
            const tests = 1 + Math.floor(rand() * 3)
            for (let t = 0; t < tests; t += 1) {
              const test = pick(LAB_TESTS)
              if (!lines.some((line) => line.name === test.name)) lines.push({ type: "LAB", ...test })
            }
          }
          if (rand() < 0.14) lines.push({ type: "RADIOLOGY", ...pick(IMAGING) })
          if (rand() < 0.07) lines.push({ type: "PROCEDURE", ...pick(PROCEDURES) })

          const issuedAt = new Date(end.getTime() + 5 * 60_000)
          const total = lines.reduce((sum, line) => sum + line.price, 0)
          const invoiceId = newId()
          const invoiceNo = `INV-${yearNow}-${String(invNo++).padStart(6, "0")}`
          invoiceRows.push({
            id: invoiceId,
            invoiceNo,
            organizationId: organization.id,
            facilityId: patient.facilityId ?? facility.id,
            patientId: patient.id,
            type: lines.length > 1 ? "MIXED" : "OPD",
            status: "PAID",
            subtotal: total,
            totalAmount: total,
            paidAmount: total,
            balanceAmount: 0,
            issuedAt,
            dueDate: issuedAt,
            closedAt: issuedAt,
            createdById: cashier,
            createdAt: issuedAt,
          })
          for (const line of lines) {
            const itemId = newId()
            itemRows.push({
              id: itemId,
              invoiceId,
              sourceType: line.type,
              sourceId: line.type === "CONSULTATION" ? appointmentId : null,
              description: line.name,
              quantity: 1,
              unitPrice: line.price,
              lineTotal: line.price,
              serviceDate: start,
              createdAt: issuedAt,
            })
            chargeRows.push({
              id: newId(),
              organizationId: organization.id,
              facilityId: patient.facilityId ?? facility.id,
              patientId: patient.id,
              sourceType: line.type,
              sourceId: line.type === "CONSULTATION" ? appointmentId : null,
              description: line.name,
              quantity: 1,
              unitPrice: line.price,
              netAmount: line.price,
              status: "INVOICED",
              serviceDate: start,
              invoiceItemId: itemId,
              createdById: cashier,
              createdAt: start,
            })
          }
          const paymentId = newId()
          paymentRows.push({
            id: paymentId,
            paymentNo: `PAY-${yy}-${String(payNo++).padStart(6, "0")}`,
            organizationId: organization.id,
            facilityId: patient.facilityId ?? facility.id,
            patientId: patient.id,
            invoiceId,
            amount: total,
            method: pick(METHODS),
            status: "COMPLETED",
            receivedAt: issuedAt,
            receivedById: cashier,
            notes: `Against ${invoiceNo}`,
            createdAt: issuedAt,
          })
          allocationRows.push({ paymentId, invoiceId, amount: total })
          visits += 1
        }
      }
    }

    const chunked = async <T,>(rows: T[], write: (batch: T[]) => Promise<unknown>) => {
      for (let i = 0; i < rows.length; i += 400) await write(rows.slice(i, i + 400))
    }
    await chunked(appointmentRows, (data) => prisma.appointment.createMany({ data }))
    await chunked(invoiceRows, (data) => prisma.invoice.createMany({ data }))
    await chunked(itemRows, (data) => prisma.invoiceItem.createMany({ data }))
    await chunked(chargeRows, (data) => prisma.serviceCharge.createMany({ data }))
    await chunked(paymentRows, (data) => prisma.payment.createMany({ data }))
    await chunked(allocationRows, (data) => prisma.paymentAllocation.createMany({ data }))

    await prisma.numberSequence.update({ where: { key: "appointment" }, data: { nextValue: aptNo, year: yearNow } })
    await prisma.numberSequence.update({ where: { key: "billing.invoice" }, data: { nextValue: invNo, year: yearNow } })
    await prisma.numberSequence.update({ where: { key: "billing.payment" }, data: { nextValue: payNo, year: yearNow } })

    const revenue = invoiceRows.reduce((sum, row) => sum + Number(row.totalAmount), 0)
    console.log(`  ✓ catchment: ${generated.length} additional registered patients`)
    console.log(
      `  ✓ history: ${visits} settled OPD visits over six months (₹${Math.round(revenue).toLocaleString("en-IN")} collected)`
    )
  } else {
    console.log(`  • history: ${existingHistory} visits already present — skipped`)
  }

  // ─── A completed inpatient episode ────────────────────────────────────────
  // One stay that has run its whole course — admitted, treated, discharged
  // with a summary and follow-up date, final bill settled against the deposit —
  // so the discharge summary, IPD history and closed IPD invoices are demoable.
  {
    const already = await prisma.admission.count({
      where: { organizationId: organization.id, status: "DISCHARGED" },
    })
    const bed = await prisma.bed.findFirst({
      where: { code: "GW-F-04", ward: { facilityId: facility.id } },
      include: { ward: true },
    })
    const patient = await prisma.patient.findFirst({
      where: {
        organizationId: organization.id,
        gender: "FEMALE",
        status: "ACTIVE",
        admissions: { none: {} },
        dateOfBirth: { lte: new Date(Date.now() - 40 * 365 * 86_400_000) },
      },
      orderBy: { mrn: "asc" },
    })
    const raoId = staffByEmail.get("dr.rao@digitalfueled.com")?.id ?? null
    const nurseId = staffByEmail.get("nurse.k@digitalfueled.com")?.id ?? null
    const labId = staffByEmail.get("lab@digitalfueled.com")?.id ?? null
    const cashierId = staffByEmail.get("billing@digitalfueled.com")?.id ?? null
    const raoProfile = raoId
      ? await prisma.doctorProfile.findFirst({ where: { userId: raoId }, select: { id: true } })
      : null

    if (already === 0 && bed && patient) {
      // Wall-clock times in the hospital's zone (IST, UTC+05:30), whatever the server's TZ.
      const at = (daysAgo: number, hour: number, minute = 0) => {
        const ist = new Date(Date.now() + 330 * 60_000 - daysAgo * 86_400_000)
        return new Date(
          Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), hour, minute) - 330 * 60_000
        )
      }
      const admittedAt = at(8, 10, 40)
      const dischargedAt = at(3, 12, 15)
      const followUp = new Date(Date.now() + 4 * 86_400_000)
      const followUpDate = new Date(
        Date.UTC(followUp.getFullYear(), followUp.getMonth(), followUp.getDate())
      )

      const admission = await prisma.admission.create({
        data: {
          admissionNo: (await nextSequence("ipd.admission")).formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patient.id,
          departmentId: bed.ward.departmentId,
          wardId: bed.wardId,
          bedId: null,
          admittingDoctorId: raoId,
          type: "EMERGENCY",
          status: "DISCHARGED",
          admittedAt,
          expectedStayDays: 5,
          reason: "Community-acquired pneumonia with hypoxia",
          depositAmount: 20000,
          dischargedAt,
          dischargedById: raoId,
          dischargeType: "ROUTINE",
          followUpDate,
          dischargeSummary: [
            "Admitted through emergency with 4 days of fever, productive cough and breathlessness; SpO₂ 90% on room air. Chest X-ray showed right lower lobe consolidation; TLC 16,800/µL and CRP 96 mg/L.",
            "Treated with IV ceftriaxone and oral azithromycin, oxygen by nasal prongs for 48 hours, nebulisation and chest physiotherapy. Blood sugars were controlled on a basal-bolus insulin regimen and switched back to metformin before discharge.",
            "Afebrile from day 3, weaned off oxygen on day 3, ambulant and tolerating oral diet. Repeat TLC 8,900/µL and CRP 12 mg/L at discharge. Discharged in stable condition on oral antibiotics.",
          ].join("\n\n"),
        },
      })

      const assignment = await prisma.bedAssignment.create({
        data: {
          bedId: bed.id,
          admissionId: admission.id,
          patientId: patient.id,
          startedAt: admittedAt,
          endedAt: dischargedAt,
          reason: "Admission",
        },
      })

      const encounter = await prisma.encounter.create({
        data: {
          encounterNo: (await nextSequence("emr.encounter")).formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patient.id,
          doctorProfileId: raoProfile?.id ?? null,
          departmentId: bed.ward.departmentId,
          admissionId: admission.id,
          type: "IPD",
          status: "CLOSED",
          chiefComplaint: "Fever, cough and breathlessness for 4 days",
          startedAt: admittedAt,
          closedAt: dischargedAt,
        },
      })

      const clinical = { encounterId: encounter.id, admissionId: admission.id, patientId: patient.id }
      await prisma.diagnosis.createMany({
        data: [
          { ...clinical, code: "J18.1", description: "Lobar pneumonia, right lower lobe", type: "PRIMARY", certainty: "CONFIRMED", diagnosedAt: admittedAt },
          { ...clinical, code: "E11.9", description: "Type 2 diabetes mellitus without complications", type: "SECONDARY", certainty: "CONFIRMED", diagnosedAt: admittedAt },
          { ...clinical, code: "I10", description: "Essential (primary) hypertension", type: "SECONDARY", certainty: "CONFIRMED", diagnosedAt: admittedAt },
        ],
      })

      const notes: { type: "ADMISSION" | "PROGRESS" | "DISCHARGE"; title: string; body: string; when: Date; author: string | null }[] = [
        { type: "ADMISSION", title: "Admission note", when: admittedAt, author: raoId, body: "Known diabetic and hypertensive. Fever with productive cough for 4 days, breathless on exertion since yesterday. Bronchial breathing right infrascapular area. Admitted for IV antibiotics and oxygen." },
        { type: "PROGRESS", title: "Day 2", when: at(7, 9, 30), author: raoId, body: "Febrile overnight (38.6 °C). Needs 2 L/min oxygen to keep SpO₂ above 94%. Continue ceftriaxone and azithromycin; sliding-scale insulin." },
        { type: "PROGRESS", title: "Day 3", when: at(6, 9, 45), author: raoId, body: "Afebrile for 18 hours. Weaned to room air, SpO₂ 95%. Cough less, chest clearer. Start ambulation and chest physiotherapy." },
        { type: "PROGRESS", title: "Day 5", when: at(4, 10, 0), author: raoId, body: "Clinically improved, eating well. Repeat counts normalising. Switch to oral antibiotics; plan discharge tomorrow." },
        { type: "DISCHARGE", title: "Discharge summary", when: dischargedAt, author: raoId, body: "Discharged in stable condition on oral antibiotics. Review in OPD with chest X-ray." },
      ]
      for (const note of notes) {
        await prisma.clinicalNote.create({
          data: { ...clinical, type: note.type, status: "SIGNED", title: note.title, body: note.body, authorId: note.author, signedAt: note.when, createdAt: note.when },
        })
      }

      const vitals = [
        { when: at(8, 10, 50), temperatureC: 38.9, pulse: 112, respRate: 26, systolic: 138, diastolic: 86, spo2: 90 },
        { when: at(7, 8, 0), temperatureC: 38.6, pulse: 104, respRate: 24, systolic: 132, diastolic: 82, spo2: 94 },
        { when: at(6, 8, 0), temperatureC: 37.4, pulse: 92, respRate: 20, systolic: 128, diastolic: 80, spo2: 95 },
        { when: at(4, 8, 0), temperatureC: 36.9, pulse: 84, respRate: 18, systolic: 126, diastolic: 78, spo2: 97 },
        { when: at(3, 8, 0), temperatureC: 36.8, pulse: 80, respRate: 16, systolic: 124, diastolic: 78, spo2: 98 },
      ]
      await prisma.vitalSigns.createMany({
        data: vitals.map(({ when, ...reading }) => ({ ...clinical, ...reading, recordedAt: when, recordedById: nurseId })),
      })

      // Admission and pre-discharge labs.
      const tests = await prisma.labTest.findMany({
        where: { organizationId: organization.id, code: { in: ["TLC", "CRP", "HB", "CREAT"] } },
      })
      const testByCode = new Map(tests.map((test) => [test.code, test]))
      const panels: { when: Date; results: Record<string, number> }[] = [
        { when: at(8, 11, 30), results: { TLC: 16800, CRP: 96, HB: 12.4, CREAT: 1.1 } },
        { when: at(4, 7, 30), results: { TLC: 8900, CRP: 12 } },
      ]
      const labCharges: { description: string; price: number; when: Date }[] = []
      for (const panel of panels) {
        const order = await prisma.clinicalOrder.create({
          data: {
            orderNo: (await nextSequence("clinical.order")).formatted,
            organizationId: organization.id,
            facilityId: facility.id,
            ...clinical,
            type: "LAB",
            priority: "URGENT",
            status: "COMPLETED",
            summary: Object.keys(panel.results).map((code) => testByCode.get(code)?.name ?? code).join(", "),
            orderedById: raoId,
            orderedAt: panel.when,
            startedAt: panel.when,
            completedAt: new Date(panel.when.getTime() + 3 * 3_600_000),
          },
        })
        for (const [code, value] of Object.entries(panel.results)) {
          const test = testByCode.get(code)
          if (!test) continue
          const low = test.refLow === null ? null : Number(test.refLow)
          const high = test.refHigh === null ? null : Number(test.refHigh)
          const flag = high !== null && value > high ? "HIGH" : low !== null && value < low ? "LOW" : "NORMAL"
          const resultedAt = new Date(panel.when.getTime() + 2 * 3_600_000)
          await prisma.labOrderItem.create({
            data: {
              orderId: order.id,
              labTestId: test.id,
              testCode: test.code,
              testName: test.name,
              category: test.category,
              specimen: test.specimen,
              resultKind: test.resultKind,
              unit: test.unit,
              refLow: test.refLow,
              refHigh: test.refHigh,
              status: "VERIFIED",
              value,
              flag,
              resultedAt,
              resultedById: labId,
              verifiedAt: new Date(resultedAt.getTime() + 30 * 60_000),
              verifiedById: labId,
            },
          })
          labCharges.push({ description: `Laboratory — ${test.name}`, price: Number(test.price), when: panel.when })
        }
      }

      // Discharge medication.
      const drugs = await prisma.drug.findMany({
        where: { organizationId: organization.id, name: { in: ["Amoxicillin", "Paracetamol", "Metformin", "Amlodipine", "Pantoprazole"] } },
      })
      const drugByName = new Map(drugs.map((drug) => [drug.name, drug]))
      const rxLines = [
        { name: "Amoxicillin", dose: "1 capsule", frequency: "TDS", days: 5, qty: 15, instructions: "After food; complete the full course" },
        { name: "Paracetamol", dose: "1 tablet", frequency: "SOS", days: 3, qty: 6, instructions: "For fever above 38 °C; at most 4 a day" },
        { name: "Metformin", dose: "1 tablet", frequency: "BD", days: 30, qty: 60, instructions: "With breakfast and dinner" },
        { name: "Amlodipine", dose: "1 tablet", frequency: "OD", days: 30, qty: 30, instructions: null },
        { name: "Pantoprazole", dose: "1 tablet", frequency: "OD", days: 5, qty: 5, instructions: "Before breakfast" },
      ].filter((line) => drugByName.has(line.name))
      if (rxLines.length) {
        await prisma.prescription.create({
          data: {
            prescriptionNo: (await nextSequence("pharmacy.rx")).formatted,
            organizationId: organization.id,
            facilityId: facility.id,
            ...clinical,
            doctorProfileId: raoProfile?.id ?? null,
            prescribedById: raoId,
            createdById: raoId,
            status: "PRESCRIBED",
            prescribedAt: new Date(dischargedAt.getTime() - 60 * 60_000),
            notes: "Steam inhalation twice daily. Breathing exercises with the incentive spirometer. Diabetic diet; check fasting sugar after one week.",
            items: {
              create: rxLines.map((line) => {
                const drug = drugByName.get(line.name)!
                return {
                  drugId: drug.id,
                  drugName: drug.name,
                  strength: drug.strength,
                  form: drug.form,
                  dose: line.dose,
                  route: defaultRouteForForm(drug.form) as never,
                  frequency: line.frequency,
                  durationDays: line.days,
                  quantity: line.qty,
                  instructions: line.instructions,
                  isControlled: drug.isControlled,
                }
              }),
            },
          },
        })
      }

      // Final bill: every charge, settled by the deposit plus a balance payment.
      type Line = { sourceType: "BED" | "CONSULTATION" | "LAB" | "RADIOLOGY" | "PHARMACY" | "PROCEDURE"; sourceId: string | null; description: string; quantity: number; unitPrice: number; when: Date }
      const lines: Line[] = []
      const rate = Number(bed.dailyRate)
      for (const night = new Date(admittedAt); ; night.setDate(night.getDate() + 1)) {
        const day = new Date(night)
        day.setHours(0, 0, 0, 0)
        const last = new Date(dischargedAt)
        last.setHours(0, 0, 0, 0)
        if (day.getTime() > last.getTime()) break
        const dayISO = day.toISOString().slice(0, 10)
        lines.push({ sourceType: "BED", sourceId: `bed:${assignment.id}:${dayISO}`, description: `Bed charge — ${bed.ward.name} / ${bed.code} (${dayISO})`, quantity: 1, unitPrice: rate, when: day })
      }
      for (let day = 8; day >= 4; day -= 1) {
        lines.push({ sourceType: "CONSULTATION", sourceId: null, description: "Inpatient consultant visit — Dr. Ananya Rao", quantity: 1, unitPrice: 1000, when: at(day, 10) })
      }
      for (const lab of labCharges) {
        lines.push({ sourceType: "LAB", sourceId: null, description: lab.description, quantity: 1, unitPrice: lab.price, when: lab.when })
      }
      lines.push(
        { sourceType: "RADIOLOGY", sourceId: null, description: "X-ray chest PA view", quantity: 1, unitPrice: 450, when: at(8, 12) },
        { sourceType: "PHARMACY", sourceId: null, description: "Ceftriaxone 1 g injection", quantity: 10, unitPrice: 62, when: at(6, 9) },
        { sourceType: "PHARMACY", sourceId: null, description: "Azithromycin 500 mg tablet", quantity: 5, unitPrice: 24, when: at(6, 9) },
        { sourceType: "PHARMACY", sourceId: null, description: "Normal saline 500 ml", quantity: 6, unitPrice: 38, when: at(7, 9) },
        { sourceType: "PROCEDURE", sourceId: null, description: "Oxygen therapy (per day)", quantity: 2, unitPrice: 600, when: at(7, 9) },
        { sourceType: "PROCEDURE", sourceId: null, description: "Nebulisation", quantity: 6, unitPrice: 150, when: at(6, 9) },
      )

      const total = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0)
      const deposit = 20000
      const invoiceNo = (await nextSequence("billing.invoice")).formatted
      const invoice = await prisma.invoice.create({
        data: {
          invoiceNo,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patient.id,
          encounterId: encounter.id,
          admissionId: admission.id,
          type: "IPD",
          status: "PAID",
          subtotal: total,
          totalAmount: total,
          paidAmount: total,
          balanceAmount: 0,
          issuedAt: new Date(dischargedAt.getTime() - 45 * 60_000),
          dueDate: dischargedAt,
          closedAt: dischargedAt,
          createdById: cashierId,
          createdAt: new Date(dischargedAt.getTime() - 50 * 60_000),
        },
      })
      for (const line of lines) {
        const net = line.quantity * line.unitPrice
        const item = await prisma.invoiceItem.create({
          data: { invoiceId: invoice.id, sourceType: line.sourceType, sourceId: line.sourceId, description: line.description, quantity: line.quantity, unitPrice: line.unitPrice, lineTotal: net, serviceDate: line.when },
        })
        await prisma.serviceCharge.create({
          data: {
            organizationId: organization.id,
            facilityId: facility.id,
            ...clinical,
            sourceType: line.sourceType,
            sourceId: line.sourceId,
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            netAmount: net,
            status: "INVOICED",
            serviceDate: line.when,
            invoiceItemId: item.id,
            createdById: cashierId,
            createdAt: line.when,
          },
        })
      }

      const advance = await prisma.payment.create({
        data: {
          paymentNo: (await nextSequence("billing.payment")).formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patient.id,
          amount: deposit,
          method: "UPI",
          reference: "UTR604418372915",
          status: "COMPLETED",
          isAdvance: true,
          unappliedAmount: 0,
          receivedAt: admittedAt,
          receivedById: cashierId,
          notes: `Admission deposit — ${admission.admissionNo}`,
        },
      })
      const settlement = await prisma.payment.create({
        data: {
          paymentNo: (await nextSequence("billing.payment")).formatted,
          organizationId: organization.id,
          facilityId: facility.id,
          patientId: patient.id,
          invoiceId: invoice.id,
          amount: total - deposit,
          method: "CARD",
          reference: "AUTH 482913",
          status: "COMPLETED",
          receivedAt: new Date(dischargedAt.getTime() - 30 * 60_000),
          receivedById: cashierId,
          notes: `Final settlement — ${invoiceNo}`,
        },
      })
      await prisma.paymentAllocation.createMany({
        data: [
          { paymentId: advance.id, invoiceId: invoice.id, amount: deposit, createdAt: new Date(dischargedAt.getTime() - 40 * 60_000) },
          { paymentId: settlement.id, invoiceId: invoice.id, amount: total - deposit, createdAt: new Date(dischargedAt.getTime() - 30 * 60_000) },
        ],
      })

      console.log(`  ✓ discharged stay: ${admission.admissionNo} with summary and settled bill ${invoiceNo} (₹${total.toLocaleString("en-IN")})`)
    }
  }

  console.log("\n✅ Seed complete.")
  console.log(
    "   Sign in at /login with any account below and password " + DEMO_PASSWORD
  )
  for (const person of DEMO_USERS.slice(0, 4)) {
    console.log(`     ${person.role.padEnd(16)} ${person.email}`)
  }
}

main()
  .catch((error) => {
    console.error("❌ Seed failed:", error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
