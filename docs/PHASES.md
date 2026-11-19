# Delivery plan & phase roadmap

Status: **Phase 9 complete** (foundation → patients/appointments/OPD → EMR/IPD → diagnostics →
pharmacy/blood bank → revenue cycle → emergency/ICU/theatre → operations & supply → workforce & payroll
→ analytics, portal, notifications & integrations). Every phase ends in a working, demoable state.
Architecture rules that make this sequence cheap to execute are in [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## 1. Repo audit — what actually exists

The repo is **not** an existing HMS. It is a fresh scaffold: **28 files, 1 commit** titled
_"add: auth and form"_ — but there is **no auth, no form, and no Prisma model** in it.
The commit message is aspirational; the tree is a `create-next-app` + shadcn starter.

What is real and must be preserved:

| Area       | Current state                                                                                                                                                                       |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App Router | at repo **root** (`app/`), not `src/`; alias `@/*` → `./*`                                                                                                                          |
| Versions   | Next **16.3.6**, React **19.3**, Tailwind **v4**, Prisma **7.10**, next-auth **5.0.0-beta.32**, Node 20.20.2                                                                        |
| UI         | shadcn style **`radix-nova`**, unified `radix-ui` package, `lucide` icons, only `button.tsx` installed                                                                              |
| Styling    | Tailwind v4 **CSS-first** (no `tailwind.config`), oklch tokens in `app/globals.css`, dark mode via `.dark`                                                                          |
| Utils      | `lib/utils.ts` re-exports `cn` from the **`cn` npm package** (not clsx/tailwind-merge) — keep using it                                                                              |
| Theme      | `components/theme-provider.tsx` with next-themes + `d` hotkey                                                                                                                       |
| Prisma     | `prisma/schema.prisma` **empty** (datasource `mysql` only), generator `prisma-client` → `../generated/prisma`, config in **`prisma7.config.ts`**, adapter `@prisma/adapter-mariadb` |
| Prettier   | **no semicolons**, double quotes, 80 cols, prettier-tailwind plugin, `tailwindFunctions: cn                                                                                         | cva` |
| Scripts    | `dev`, `build`, `start`, `lint`, `format`, `typecheck` (no `next lint` — removed in 16)                                                                                             |

### Verified landmines (checked against `node_modules/next/dist/docs` — AGENTS.md requires this)

1. **`middleware.ts` is deprecated → renamed `proxy.ts`**, exporting `proxy`. All route-level auth gating must live in `proxy.ts`. This is the single biggest deviation from every Auth.js tutorial.
2. **Sync request APIs are fully removed** — `params`, `searchParams`, `cookies()`, `headers()` are async-only.
3. `revalidateTag` now **requires a second `cacheLife` argument**; `next lint` and `eslint` config key are gone.
4. **Prisma 7 = driver adapters + ESM**: `new PrismaClient({ adapter })` with `PrismaMariaDb`, generated client imported from `generated/prisma` (gitignored). `prisma7.config.ts` already imports `dotenv/config`.
5. **`cacheComponents` is opt-in** — we will _not_ enable it in v1 (avoids mandatory `<Suspense>` wrapping of every dynamic read and PPR surprises). Standard dynamic rendering + `revalidatePath` instead.
6. Prisma client engine supports Node `^20.19` ✓ (a transitive `@prisma/streams-local` wants Node 22 — CLI-only, non-blocking; noted, not fatal).

### Missing dependencies we must add (per stack requirement)

`zod`, `@hookform/resolvers`, `@auth/prisma-adapter`, `argon2` (or `bcryptjs`), `@tanstack/react-table`, `recharts`, `@xyflow/react` (React Flow), `sonner`, `date-fns`. Plus more shadcn primitives via the CLI (table, dialog, sheet, select, form, tabs, badge, card, chart, command, calendar, etc.).

---

## 2. Strategy: vertical slice → replicate (not 30 CRUD apps)

The failure mode for a request this size is 30 disconnected CRUD screens. The antidote is to
build a **spine** exactly once, then make every module a thin slice over it:

**Spine (built in Phase 1, never duplicated):**

- Auth + session + RBAC engine + permission catalog + scoped queries
- Audit-trail extension (auto-captures every mutation + PHI _read_ access)
- `ActionResult` contract (typed success/failure union) + error boundaries + toast conventions
- One `DataTable` (TanStack: server pagination/sort/filter, column defs per module), one `FormShell` (RHF + Zod), one detail-page layout, one filter bar
- Shared Zod schemas reused by RHF **and** server actions **and** route handlers (single source of truth)
- A **module registry** (nav tree, permissions, dashboard widgets) so a module is ~5 files: `schema.ts`, `actions.ts`, `queries.ts`, `columns.tsx`, `page.tsx` (+ detail route)

**Reference module:** Patients (MPI) is built end-to-end first as the canonical pattern, reviewed, then the remaining ~30 modules follow the same shape. This is what makes the result feel like one ERP.

---

## 3. Domain map & interconnections

Modules are grouped into 8 domains. The important part is the **shared event flow**, not the screens:

```
Registration ─▶ Encounter ─▶ Orders ─┬─▶ Lab order ─▶ Sample ─▶ Result ─┐
   (patient)     (OPD/IPD/ER)        ├─▶ Radiology ─▶ Study ─▶ Report ─┤
                                      ├─▶ Prescription ─▶ Pharmacy ────┼─▶ Charge events
                                      └─▶ Procedure/OT ───────────────┘        │
                                                                               ▼
                        Billing (invoice) ◀── Price list / packages ──▶ Payments / Refunds
                                    │                                              │
                                    └──▶ Insurance claim ◀── Payer/TPA ◀───────────┘
```

| Domain                  | Modules                                                                                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Foundation**          | Auth, users, roles & permissions, org/facility, master data (departments, specialities, price lists, ICD-10, drug master)                               |
| **Patient & clinical**  | Patients/MPI, appointments, OPD queue, IPD admission/transfer/discharge, EMR (notes, diagnoses, orders, vitals, history), patient portal                |
| **Critical care**       | Emergency (triage, MLC), ICU (beds, ventilator, scores), OT (scheduling, teams, anesthesia, implants), nursing (assessments, MAR, I/O charts, handover) |
| **Diagnostics**         | Laboratory (orders→samples→results, reference ranges, critical-value alerts), Radiology (modality worklist, reports, PACS-ready DICOM metadata)         |
| **Therapeutics**        | Pharmacy (drug master, stock, dispensing, returns, controlled substances), blood bank (donors, units, crossmatch, issue, reactions)                     |
| **Facilities & supply** | Wards/beds/bed board, inventory, procurement (PR→PO→GRN→payments), housekeeping, biomedical maintenance, ambulance/fleet                                |
| **Revenue cycle**       | Charge capture, billing, payments/refunds, insurance & TPA claims, packages, discounts/approvals, day-close                                             |
| **Administration**      | HR (staff, attendance, roster, leaves), payroll, notifications, reports & analytics, audit logs, settings                                               |

**Cross-cutting rules enforced centrally:**

- Anything clinical that consumes stock or time **emits a charge event** → billing never re-enters data by hand.
- Every bed/OT/unit state change goes through a state machine (no free-text status).
- Every mutation writes an audit record; PHI reads by non-clinical roles also logged.

---

## 4. Data model

~90–110 Prisma models, delivered as **10 incremental migrations** (MySQL can't be reset casually once seeded).
Conventions: `cuid()` PKs, `createdAt/updatedAt`, soft-delete (`deletedAt`) only where legally required,
`Decimal(12,2)` for money (**never** float), Prisma enums for state machines, explicit `@@index` on every
FK + every column used in list filters, `@@unique` for business keys (MRN, invoice no., sample barcode).
Timestamps stored **UTC**, rendered in **Asia/Kolkata**.

Tricky models called out early: `Encounter` (polymorphic OPD/IPD/ER), `ClinicalOrder` (lab/radiology/pharmacy/procedure
via discriminator), `ChargeEvent` (append-only ledger feeding invoices), `BedAssignment` (history, not a mutable FK),
`AuditLog` (partition-friendly, insert-only).

---

## 5. RBAC design (customizable roles + granular permissions)

```
User ──< UserRole >── Role ──< RolePermission >── Permission
                        │
                        └── scope: ALL | DEPARTMENT | OWN
```

- **Permission catalog in code** (`lib/rbac/permissions.ts`), e.g. `patient:read`, `patient:create`, `billing:invoice:approve`, `pharmacy:controlled:dispense`. Code-owned catalog = no typos, no ghost permissions; roles are DB rows so admins can compose them.
- **Custom roles**: DB-backed, `isSystem` flag protects the 13 seeded roles (Super Admin, Hospital Admin, Doctor, Nurse, Receptionist/Lobby, Lab Technician, Radiologist, Pharmacist, Billing Officer, Insurance Officer, HR Manager, Store Manager, Auditor, Patient).
- **Three enforcement layers** (defence in depth): `proxy.ts` (route gate by area) → server layout `requireSession()` → action/route-handler `requirePermission()` → query-level `scopeFilter()` (a doctor sees their own patients; a department head sees their department).
- Client hides UI it can't use, but **never** is the only guard. Every denial is audited.

**Auth:** Auth.js v5 Credentials provider + **JWT session** (required for `proxy.ts` edge checks), argon2id hashing,
email verification, password reset tokens, account lockout after N failures, optional TOTP MFA column reserved,
session revocation via `tokenVersion`. Roles/permissions embedded in the token with a short TTL and re-validation on privileged actions.

---

## 6. Delivery mechanics & quality gates

- **Local DB**: MariaDB installed in this sandbox (verified: `sudo` + `apt` work, MySQL-compatible) → **real `prisma migrate dev`, real seed, real queries** — not schema-only guesswork.
- **Preview**: `next dev` bound to `0.0.0.0` served as a live preview so you can click through each milestone.
- **Per-phase gates**: `tsc --noEmit` · `eslint` · `prisma migrate` clean · idempotent seed · `next build` · scripted smoke test of the new routes.
- **Git**: conventional commits, one phase per commit series. ⚠️ **No push credentials in the sandbox** (no token/SSH) — see Q1.

### Milestones (each ends in a working, demoable state)

| #        | Milestone                     | Contains                                                                                                                                                                    | DoD                                                                      |
| -------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **0** ✅ | Foundation                    | Deps, shadcn set, Prisma 7 adapter client, `proxy.ts`, Auth.js, user/role/permission models, RBAC guards, audit extension, `ActionResult`, seed, app shell + role-aware nav | Login works, 13 roles seed, forbidden routes blocked, audit rows written |
| **1** ✅ | Patients + appointments + OPD | MPI/registration, search, duplicate detection, appointment booking + queue, doctor schedule, patient 360 view                                                               | Register→book→check-in→consult→charge event                              |
| **2** ✅ | EMR + IPD + wards/beds        | Encounters, notes, diagnoses, orders, vitals, admission/transfer/discharge, bed board                                                                                       | Admit→round→discharge with full trail                                    |
| **3** ✅ | Diagnostics                   | Lab + radiology order→result lifecycle, critical alerts                                                                                                                     | Order from EMR, result back on chart                                     |
| **4** ✅ | Pharmacy + blood bank         | Drug master, batch stock with ledger, FEFO dispensing and returns, donors/units/serology/crossmatch/issue                                                                   | Prescription dispensed, stock and ledger agree, unit transfused          |
| **5** ✅ | Revenue cycle                 | Billing, payments, insurance/TPA, packages, discounts/approvals                                                                                                             | Invoice from charge events, payment, claim                               |
| **6** ✅ | Critical care                 | ER triage, ICU, OT scheduling & notes, nursing MAR/I-O/handover                                                                                                             | ER→ICU→OT→ward continuity                                                |
| **7** ✅ | Ops & supply                  | Inventory, procurement, housekeeping, maintenance, ambulance                                                                                                                | PR→PO→GRN updates stock                                                  |
| **8** ✅ | HR + payroll                  | Staff, roster/attendance, leaves, payroll run                                                                                                                               | Payroll from attendance                                                  |
| **9**    | Analytics + portal + admin    | Dashboards (Recharts), reports, patient portal, notifications, audit viewer, settings                                                                                       | Role dashboards + exportable reports                                     |

**All 30+ requested features are covered**; ordering is chosen so each milestone is usable, not so the list is alphabetical.

**Delivered in milestone 7.** Twenty tables behind one migration
(`20261102174832_phase7_operations_supply`): the stores chain (`Vendor`, `StoreLocation`, `StoreItem`,
`StoreStock`, `StoreMovement`, `StoreIssue`, `StoreIssueLine`), procurement
(`PurchaseRequisition`, `PurchaseRequisitionLine`, `PurchaseOrder`, `PurchaseOrderLine`,
`GoodsReceipt`, `GoodsReceiptLine`), the estate (`HousekeepingTask`, `Asset`, `MaintenanceRequest`)
and the fleet (`Ambulance`, `AmbulanceTrip`), plus seven numbering sequences
(`IS-YY-NNNNN`, `PR-YY-NNNNN`, `PO-YY-NNNNN`, `GRN-YY-NNNNN`, `HK-YY-NNNNN`, `MR-YY-NNNNN`,
`AMB-YY-NNNNN`) and three ambulance tariffs.

- _Stock is a ledger._ `lib/actions/inventory.ts` has one writer of `StoreStock` — `applyMovement` —
  which writes the `StoreMovement` row (signed quantity and `balanceAfter`) in the same transaction
  and refuses a movement that would take the shelf negative. The screen, the reorder queue and the
  test all read the same numbers from `lib/operations/rules.ts`.
- _Replenishment is derived, not remembered._ `reorderSuggestions` compares on-hand across stores
  with the item's reorder level, tops up to twice the level and rounds to full packs, so the queue is
  always a computation from the catalogue.
- _Procurement is three documents, not one form._ A requisition is raised by a department and
  approved by someone with `procurement:approve`; approval makes it orderable exactly once (the
  `requisitionId` unique index is the backstop); the order is priced from its lines by
  `purchaseOrderTotals`; and stock only moves on the GRN.
- _The GRN is a three-way match._ `postGoodsReceipt` refuses a quantity beyond the outstanding
  balance on the line, writes one ledger row per accepted line inside the transaction that updates
  `receivedQty` and closes the order, records rejected quantities without stocking them, and flags
  the bill when `threeWayMatch` puts it more than ₹1 away from the goods accepted. Reversal is the
  only correction, and it refuses once the goods have been issued.
- _Housekeeping owns the bed transition._ `markBedForCleaning` in `lib/ipd/beds.ts` is the only way a
  bed is freed — discharge, transfer, ICU step-down and an ER bay closing all call it, and it raises
  the turnover job inside the same transaction. A job raised on an available bed moves it to `CLEANING`;
  `VERIFY` on a completed job is what returns it to `AVAILABLE`, and a second job on a bed with an
  open one returns the existing job instead of duplicating it. `HOUSEKEEPING_SLA_MINUTES` (15 min
  spill → 240 min pest control) sets `dueAt` at raise time, so "overdue" is a stored fact.
- _Maintenance measures downtime, not opinions._ `START` takes the asset `UNDER_MAINTENANCE`,
  `RESOLVE` returns it to `IN_SERVICE` and stores `downtimeMinutes` from the two timestamps; a
  `PREVENTIVE`/`CALIBRATION` job also stamps `lastServicedAt` and recomputes `nextServiceDue` from
  the interval. Reporting an `URGENT` fault takes a machine out of service immediately, and
  `raisePreventiveJobs` opens jobs for everything whose service has come due.
- _The fleet is one live trip per vehicle._ `requestTrip` refuses a vehicle already out or in the
  workshop, `DISPATCH` sets it `ON_TRIP`, and `COMPLETE`/`CANCEL` return it to `AVAILABLE` in the
  same transaction. Completion prices the run from the tariff master by vehicle class
  (`SERV-AMB-BLS/ALS/CARDIAC/NEONATAL/MORTUARY`) and posts it through `createCharge`, so an
  ambulance trip appears on the patient's bill like any other service.
- _Verification._ `test:operations` (96 checks: 55 pure rules + 41 live invariants), smoke
  extended to 62 checks, and the E2E probe grew an eighth journey — requisition → approve → order → send →
  receipt → refused over-receipt → reversal → issue → refused over-issue → return → clean → verify →
  fault → repair → dispatch → complete, with the housekeeping ladder (verify before done) and the
  fleet rule (two live trips) asserted as refusals — for 177 checks over real HTTP.

Deliberately not in milestone 7: general-ledger postings for stores and vendor bills, barcode/RFID
picking and cycle-count programmes, purchase-order amendments after approval, linen and CSSD
tracking, biomedical calibration certificates, ambulance GPS tracking and driver rostering, and
vendor-portal self-service (milestone 9 or later).

**Delivered in milestone 9 — analytics, patient portal, notifications & integrations.** Two new
tables (`Notification`, plus `Patient.userId` linking a login to a chart), one route handler, six
screens and a second test suite.

- _One catalogue, two renderings._ Ten reports are declared once in `lib/reports/catalog.ts`; the
  `/reports` table and the CSV export both render from that declaration, so the download cannot
  disagree with the screen.
- _Money leaves as a number._ CSV currency columns are bare two-decimal numbers, dates are ISO, and
  cells that would be read as a formula are defused with a leading apostrophe — while a genuinely
  negative number stays negative.
- _An export is an event._ `GET /api/reports/:key` requires the report's permission *and*
  `report:export`, and writes an `EXPORT` audit row with the row count and the period.
- _A bell is rung in the transaction that caused it._ `emitForRole`/`emitQuietly` are called from
  leave application, leave decision, a critical lab result and payroll computation, so a rolled-back
  write never leaves a notification behind.
- _The portal is scoped by session, not by URL._ Every portal read resolves the patient from
  `Patient.userId`; a foreign invoice id is a 404 rather than a 403, and only verified results and
  signed reports are visible.
- _Integration status is derived._ The registry declares the environment each channel needs and the
  page reports presence only — a channel without credentials reads "awaiting credentials".
- _Verification._ `test:analytics` (100 checks: 60 pure rules + 40 live invariants), smoke extended to
  83 checks, and the E2E probe grew an eleventh journey — analytics → report catalogue → CSV export →
  an export refused without `report:export` → the notification centre → a leave application's bell →
  the patient portal's four tabs → a patient redirected off the dashboard → a patient refused analytics
  → another patient's bill answered with 404 — for 230 checks over real HTTP.

**Delivered in milestone 9.1 — observations & growth** (after the first clinical review). The
observation panel now asks for weight and height at every visit, computes BMI live, colours it by the
Asian-Indian bands (overweight ≥ 23, obese ≥ 25), and charts weight, BMI and blood pressure over time.
Children get growth velocity in kg/month and cm/year, and BMI is explicitly *not* interpreted under 18
because the percentile curves are not in the build. `lib/clinical/vitals.ts` holds the arithmetic
(BMI, banding, BSA, MAP, weight change, growth velocity) as pure functions shared by the panel, the
charts and the tests; `test:clinical` grew from 21 to 59 checks and the E2E probe from 230 to 239.

Deliberately not in milestone 9.1: WHO/ICMR growth percentile curves, allergy and structured history
registers, and printable documents — they head the list in the gap analysis.

Deliberately not in milestone 9: scheduled report delivery by email, saved report filters per user,
an outbound SMS/WhatsApp/email adapter (the registry is declared, the credentials are not there),
patient-initiated appointment requests and online payment in the portal, HL7/PACS and ABDM exchange,
a general-ledger export shape for Tally, and multi-facility analytics comparison.

**Delivered in milestone 8 — workforce & payroll.** Thirteen tables (`EmployeeProfile`, `Shift`,
`RosterEntry`, `AttendanceRecord`, `LeaveType`, `LeaveBalance`, `LeaveRequest`, `Holiday`,
`SalaryStructure`, `SalaryStructureLine`, `PayrollRun`, `Payslip`, `PayslipLine`) and five screens.

- _A staff record is not a login._ The register carries the code, the terms and the payroll identity;
  a login is optional, so the ward attendant who never signs in is still rostered, marked and paid.
- _Attendance is one row per person per day._ A unique index, not a convention. Worked minutes,
  lateness and overtime are derived from the punches against the shift — a night shift wraps midnight.
- _Absence is the only thing that reduces pay._ `payableDays = daysInMonth − lopDays`; an unmarked day
  is paid, because the roster, not the punches, is the contract.
- _Leave is counted against the calendar._ Weekly offs and holidays never count as leave days, a
  half-day is 0.5, an application cannot overlap another live request, and a paid type is checked
  against the balance before it is accepted.
- _Approval writes the calendar._ `decideLeave` consumes the balance and writes the attendance rows in
  the same transaction, so payroll never reinterprets a request. Nobody decides their own leave.
- _Statutory money is computed._ PF 12% of basic (₹15,000 ceiling), ESI 0.75% below ₹21,000, Delhi
  professional tax by slab, new-regime TDS with the ₹75,000 standard deduction, §87A rebate and cess —
  all in `lib/hr/rules.ts`, all asserted to the rupee.
- _A structure is a revision; a payslip is a freeze._ Revisions close the previous structure the day
  before the new one starts; approval finalises the payslips, after which recomputation is refused.
- _Verification._ `test:hr` (108 checks: 73 pure rules + 35 live invariants), smoke extended to 74
  checks, and the E2E probe grew a tenth journey — staff record → duplicate code refused → roster →
  attendance → salary structure → leave applied and approved → a nurse refused → payroll computed →
  absence visible on the payslip → HR refused approval → administrator approves → recomputation
  refused → paid → cancellation refused — for 202 checks over real HTTP.

Deliberately not in milestone 8: biometric or device punch import, shift-swap approval, overtime
pre-authorisation, full statutory returns (24Q, PF ECR, ESI challan), arrears and retro revisions,
loans and advances with interest schedules, gratuity, bonus and leave encashment, multi-state
professional tax, and the employee self-service portal (milestone 9).

**Delivered in milestone 6.** Eleven tables (`EmergencyVisit`, `CriticalCareStay`, `IcuObservation`,
`OperationTheatre`, `SurgicalCase`, `PreOpChecklist`, `IntraOpRecord`, `PostOpRecord`,
`MedicationAdministration`, `IntakeOutputEntry`, `ShiftHandover`) behind one migration
(`20261102113146_phase6_critical_care`), the four rule modules that the screens and the tests share,
and two new numbering sequences (`ER-YY-NNNNN`, `OT-YY-NNNNN`).

- _Emergency is a state machine with a clock._ `registerErVisit` opens the encounter and the
  attendance in one transaction, refuses a second live attendance for the same patient and takes the
  bay. `triageErVisit` writes the ESI level, the nurse, the time and — from the same form — the
  vitals into the encounter's chart, and returns the early-warning score so the board can flag an
  escalation. `TRIAGE_TARGET_MINUTES` (0/10/30/60/120) turns the wait into a breach the board can
  show; the target lives in `lib/criticalcare/rules.ts`, not in the page.
- _Disposition closes the loop._ Nothing can be disposed before it is triaged, `ADMITTED` must name
  the admission, and every route out (discharge, transfer, death, LAMA, left without being seen)
  sends the bay to `CLEANING`. The ER consultation fee is raised from the `ER-CONSULT` tariff inside
  the same transaction, never from a figure typed at the desk.
- _ICU is a flowsheet attached to an admission._ `startCriticalCare` requires a live admission and an
  ICU/HDU bed, refuses a second open stay, moves the ward bed to housekeeping and takes the ICU bed;
  `chartIcuObservation` writes one row of vitals, neuro (GCS components, total summed server-side)
  and ventilation; `endCriticalCare` closes the stay, releases the bed to `CLEANING` and accrues one
  charge per night keyed `icu:<stayId>:<yyyy-mm-dd>` so a retry cannot double-bill.
- _Theatre is booked with its conflicts checked._ `theatreConflicts` (a pure function) refuses an
  overlap in the same room unless `allowConflict` is set, which is recorded on the case.
  `scheduleSurgery` derives `plannedEnd` from the estimate, and a case can be rescheduled or
  cancelled with a reason but never silently dropped.
- _Two gates around a case._ `startSurgery` refuses unless the checklist has signed consent **and** a
  completed PAC, and it takes the theatre `IN_USE`; `completeSurgery` refuses unless an operation
  note exists and counts are reconciled, then stamps the end time, returns the theatre to `CLEANING`
  and raises the procedure charge from the case's tariff code. Recovery (Aldrete, pain, destination,
  handover) is its own record.
- _Nursing is the chart the shift actually works from._ `scheduleMar` lays out one row per prescription
  line per scheduled hour (`OD/BD/TDS/QID/HS/OM/NOCTE`, plus `1-0-1`-style slots) keyed by
  `(prescriptionItemId, scheduledAt)` so it is idempotent; PRN/SOS lines schedule nothing.
  `chartAdministration` walks `DUE → GIVEN|HELD|REFUSED|MISSED`, demands a reason for anything not
  given, and demands a different second nurse for a controlled drug. Intake/output is correctable for
  24 hours and locked after that; the balance is recomputed from the entries that remain.
  `createHandover`/`acknowledgeHandover` close the shift, and the author cannot sign for it.
- _Verification._ `test:criticalcare` (92 checks: 48 pure rules for triage, EWS, GCS, conflicts,
  utilisation, MAR scheduling and fluids, plus 44 live invariants — one live attendance per patient,
  GCS totals that add up, no double-booked theatre, no double-charted dose, no self-acknowledged
  handover), smoke extended to 46 checks, and the E2E probe grew an eighth journey — arrival → triage
  (with a refused admission disposition) → treatment → discharge → ICU start/duplicate refusal/
  observation/close → theatre create/book/conflict refusal/start gating/operation note/complete/
  recovery → fluid entry and correction → handover with a refused self-acknowledgement — for **135
  checks** over real HTTP. The probe restores the seed's bed census exactly.

Deliberately not in milestone 6: ventilator/anaesthesia device integration, closed-loop medication
administration (barcode scanning), OT scheduling optimisation across surgeons and rooms, ER
fast-track/queue modelling, formal ICU scoring beyond NEWS+GCS (APACHE/SOFA), and statutory ER/MLC
registers — the MLC fields are captured, the registers are milestone 9.

**Delivered in milestone 5.** Eleven tables (`ServiceTariff`, `ServiceCharge`, `Invoice`,
`InvoiceItem`, `Payment`, `PaymentAllocation`, `Refund`, `InsurancePolicy`, `InsuranceClaim`,
`Package`, `PackageEnrollment`) behind one migration
(`20261102081458_phase5_revenue_cycle`), plus the charge hooks inside the clinical write paths.

- _Charge capture is a side effect of care, not a separate job._ `lib/billing/charges.ts` is called
  from inside the existing transactions: `startConsultation` bills the appointment fee,
  `createLabOrder` and `createRadiologyOrder` bill each analyte/study from the catalogue, the pharmacy
  dispense bills every line at the batch MRP with that drug's GST, `createAdmission` takes the deposit
  as an advance `Payment`, and `dischargePatient` accrues one bed charge per night before releasing the
  bed. Every charge carries a `sourceId` (appointment, order item, study, dispense item,
  `bed:<assignmentId>:<yyyy-mm-dd>`), and `createCharge` refuses a duplicate — retrying a transaction
  cannot double-bill.
- _Money maths lives in one file._ `lib/billing/money.ts` computes a line (gross → discount → tax on
  the discounted amount → `lineTotal`) and an invoice (subtotal + tax, invoice discount **after** tax,
  then a rupee round-off), all in paise with `round2`. Percent discounts, the approval thresholds
  (₹1,000 / 10 %), the GST split into CGST/SGST, the ageing buckets, the co-pay split and the
  collection summary are pure functions, so the UI and any future report cannot disagree.
- _An invoice is a grouping._ `createInvoice` takes charge ids (or everything unbilled for the
  patient), re-reads them, recomputes the totals server-side and writes `InvoiceItem` rows; each
  charge flips `UNBILLED → INVOICED` and is linked to the line it became. Voiding an invoice with no
  money on it returns those charges to `UNBILLED`.
- _Payments, advances, refunds._ `recordPayment` refuses to over-tender (an advance is the right
  answer there) and allocates to the invoice; `recordAdvance` / `applyAdvance` hold money before
  there is a bill and spend it later; `refreshInvoiceStatus` derives
  `DRAFT|ISSUED|PARTIALLY_PAID|PAID|CANCELLED` from the allocations plus `insuranceAmount`. Refunds run
  `REQUESTED → APPROVED|REJECTED → PROCESSED` behind `billing:approve`, and processing reverses the
  allocation so the invoice reopens.
- _Insurance._ A policy carries the sum insured and co-pay; a claim walks pre-auth → submitted →
  under review → approved / partially approved / rejected → settled. The approved amount becomes
  `Invoice.insuranceAmount`, which is what moves the balance off the patient without a fake payment.
- _Tariffs and packages._ `ServiceTariff` is the per-organisation price list (category, GST, HSN,
  department, retirement), `Package` + `PackageEnrollment` sell a bundle up front with a validity
  window and a `PACKAGE` charge.
- _Verification._ `test:billing` (58 checks: 32 pure money rules + ledger invariants + charge
  idempotency), smoke extended to 40 checks, and the E2E probe grew a seventh journey — capture →
  invoice → part payment → refused over-tender → refused large discount → refund → refused
  self-approval → approved → paid out → invoice reopens → policy → claim → approve → settle — for 99
  checks over real HTTP. The probe is idempotent: it leaves the seed exactly as it found it.

Deliberately not in milestone 5: general-ledger postings and TDS/GST return files, credit notes and
corporate/employer billing, payment-gateway integration and reconciliation statements, e-claim
submission to TPAs over their portals, and instalment plans (milestone 9 or later).

**Delivered in milestone 4.** Eleven tables (`Drug`, `DrugBatch`, `StockMovement`, `Prescription`,
`PrescriptionItem`, `Dispense`, `DispenseItem`, `BloodDonor`, `BloodUnit`, `TransfusionRequest`,
`CrossMatch`), one migration (`20261102064128_phase4_pharmacy_bloodbank`), a 22-drug formulary with
three batches each seeded, plus six donors, twelve units and three requests.

- _Stock is a ledger, not a number._ `DrugBatch.quantity` is the shelf; every change to it writes a
  `StockMovement` (signed quantity + `balanceAfter`) in the same transaction — opening, receipt,
  issue, return, adjustment, disposal. `test:pharmacy` re-derives every batch balance from its newest
  movement and fails on drift, which is how a seed bug (bumping stock behind the ledger's back) was
  caught and fixed.
- _Dispensing._ `planAllocation` in `lib/pharmacy/stock.ts` offers first-expiry-first-out and skips
  expired or empty batches; the counter re-checks stock server-side, so a stale screen cannot dispense
  what is not there. Lines snapshot drug name/strength/form, track `dispensedQuantity`, and derive the
  prescription status (`PRESCRIBED → PARTIALLY_DISPENSED → DISPENSED`).
- _Returns are the correction path._ A dispensed line cannot be un-dispensed or cancelled; a return
  restores the batch, writes a `RETURN` movement and reopens the line.
- _Controlled drugs._ Schedule X lines need `pharmacy:controlled` on top of `pharmacy:dispense`, and
  dispensed amounts are parked with `chargeStatus PENDING` and each drug's GST rate for milestone 5.
- _Blood bank._ Donor (`DON-YY-NNNNN`) → unit (`BU-YY-NNNNN`) with component-derived shelf life →
  five-marker serology (any reactive result quarantines the unit) → request (`BR-YY-NNNNN`) →
  crossmatch (ABO matrix checked first) → issue by `bloodbank:issue` → transfused. A new
  `blood-bank` role ("Blood Bank Officer") makes the whole path operable in the UI.
- _Verification._ `test:pharmacy` (32 checks) and `test:bloodbank` (39 checks) added, smoke extended to
  35 checks, and the E2E probe now runs six journeys for 75 checks over real HTTP — including the
  refusal cases (over-dispense, unscreened crossmatch, doctor attempting to issue).

Deliberately not in milestone 4: purchase orders and GRN for pharmacy replenishment (milestone 7),
invoicing of dispensed drugs and blood units (milestone 5), medication administration records and
nurse MAR (milestone 6), component separation/apheresis workflows and donor deferral schedules, and
interface to a national blood bank registry (milestone 9).

**Delivered in milestone 3.** Five tables (`LabTest`, `LabOrderItem`, `LabSample`, `RadiologyExam`,
`RadiologyStudy`) plus `CriticalAlert`, one migration (`20261102050649_phase3_diagnostics`), and two
catalogues seeded with 30 tests and 10 studies.

- _One spine._ `ClinicalOrder` remains the request the chart shows; lab analytes and the imaging study
  hang off it, so "/emr orders", "/lab" and "/radiology" all agree by construction.
- _Bench workflow._ Barcoded sample at order time (`SMP-YY-NNNNN`), collect/reject with a reason,
  result entry with live reference ranges, then verify-and-release. Verification locks the value.
- _Critical alerts._ Automatic on results past a configured critical limit, or when a radiologist marks
  a study critical. The bench and the ward both see them; closing one records who was told and what
  was done.
- _Imaging._ Requested → scheduled → performed (contrast/dose recorded) → reported → signed. Only a
  signed report counts as final on the chart.
- _Catalogues._ Editable per organisation, with reference and critical ranges — no code change needed
  to add a test.
- _Verification._ `test:diagnostics` (27 checks: 16 pure rules + 11 workflow/invariants), smoke extended
  to 28 checks, and the E2E probe now runs four journeys for 57 checks.

Deliberately not in milestone 3: analyser/LIS interfacing and PACS/DICOM viewers, report templates with
referring-doctor distribution, billing capture for diagnostics (milestone 5), and ABDM-compatible
report exchange (milestone 9). Imaging _files_ are not stored — only the report, since object storage
is out of scope for a workspace deliverable.

**Delivered in milestone 2.** Nine new tables (`Ward`, `Bed`, `BedAssignment`, `Admission`,
`Encounter`, `ClinicalNote`, `Diagnosis`, `VitalSigns`, `ClinicalOrder`) behind one migration,
`20261102044820_phase2_emr_ipd_wards`.

- _Charts._ `startConsultation` opens the encounter and returns its id; `completeConsultation`
  closes it. Closing is refused while any note is a draft, and is idempotent afterwards. Notes,
  diagnoses, vitals and orders all hang off the encounter; the same panels are reused on the
  inpatient stay page.
- _Notes._ Drafts are editable and deletable by their author; signing locks them, records who signed
  and when, and blocks later edits — corrections are amendment rows pointing at the original.
- _Bed board._ Ward and bed master data with nightly tariffs, a per-ward grid with occupancy,
  one-click actions for admit / clean / out-of-service, and a census strip on `/ipd`.
- _Inpatient loop._ Admit (bed locked inside the transaction), transfer (history preserved, old bed
  to `CLEANING`), discharge (blocked by unsigned notes; writes a signed discharge note, closes the
  charts, stamps the summary, releases the bed to `CLEANING`).
- _Verification._ `test:clinical` (21 checks incl. live data invariants), smoke extended to 21 checks,
  and the E2E probe now runs three connected journeys — OPD, EMR, IPD — for 43 checks over real HTTP.

Deliberately not in milestone 2, and picked up later: lab/radiology catalogues and result workflows
(3), medication administration records and shift handover (6), billing for bed-days and procedures (5),
and e-signatures / statutory discharge formats (9).

**Delivered in milestone 1** (beyond the original DoD, agreed up front so it is not retrofitted later):
recurring/series appointments (`AppointmentSeries` + `expandRecurrenceDates`), multi-doctor slot grids,
per-slot capacity, leave/block/extra schedule exceptions, and a serializable booking transaction with
retries. Charge events (the last step of the milestone-1 DoD) land with billing in milestone 5; the
appointment row already carries the fee that will become the charge.

---

## 7. Honest scope note

A genuinely production-grade hospital ERP is a multi-person, multi-month product (compliance, hardware
integration — LIS/PACS/ABDM — and clinical safety review are their own projects). What this plan delivers
is: **every requested module implemented end-to-end and interconnected against a real schema and real DB,
with production-shaped RBAC, auditing, validation, and error handling**, designed so the gaps
(device integrations, e-signatures, statutory filings, load hardening) are clearly marked, not hidden.
Expect roughly **300–450 files** by milestone 9.

---

## 8. Open questions → answered before Phase 0 starts

See the message accompanying this document.
