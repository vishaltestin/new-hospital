# DigitalFueled HMS

Hospital Management System built on Next.js 16 (App Router), React 19, TypeScript, Tailwind v4,
shadcn/ui, Prisma 7 + MySQL/MariaDB, and Auth.js v5.

**Current state: Phase 7 — operations and supply are live.**
Phase 0 delivered the foundation: authentication, granular RBAC with custom roles, the audit
engine, the application shell, the patient master index and the administrative back office.
Phase 1 added the clinical front door: a real slot engine (weekly clinic templates, leave/block/extra
exceptions, per-slot capacity), recurring series bookings, a multi-doctor day sheet, an OPD token
queue with call-next/consult/complete.
Phase 2 added the record itself: encounters that open when a consultation starts and close when the
doctor finishes, notes that are drafts until signed and immutable afterwards, diagnoses, vital signs
with abnormal-range flagging, clinical orders, and the whole inpatient loop — ward and bed master
data, a live bed board, admission with a deposit, transfers that keep bed history, and discharge that
refuses to run while notes are unsigned.
Phase 3 closes the diagnostic loop: a clinician orders tests or imaging from the chart, the lab
collects and receives a barcoded sample, runs the analyte, and a different person verifies it — at
which point the result appears on the chart with its reference range and flag. Results past a
critical limit raise an alert that must be acknowledged by name with a note. Imaging moves request →
scheduled → performed → signed report.
Phase 4 puts the medicines and the blood behind the same discipline: a prescription written on the
chart lands on the pharmacy counter, stock leaves the shelf first-expiry-first-out with every unit
written to an append-only ledger, returns reopen the prescription, and the blood bank carries a unit
from donor to transfusion with serology and ABO compatibility gating every issue.
Phase 5 closes the loop that every one of those services owed money into: each service captures a
`ServiceCharge` at the point of care, an invoice only *groups* charges and recomputes the totals
server-side, payments are allocated against invoices with advances held separately, refunds need a
second pair of eyes, and an insurance claim moves the insurer's share off the patient's balance only
when the insurer has actually approved it. See [`docs/PHASES.md`](docs/PHASES.md).

**The record in one paragraph.** An `Encounter` is the unit of care: it is created the moment a
clinician starts a consultation (`startConsultation`) or the moment a patient is admitted, it carries
notes, diagnoses, vitals and orders, and it is closed explicitly — closing is refused while any note
is still a draft. Signed notes are the legal record and are immutable; corrections are new amendment
rows. The bed is the lock for the inpatient side: one `BedAssignment` per bed may be open, occupancy
is derived from `Bed.status`, and discharge moves the bed to `CLEANING` rather than `AVAILABLE`, so a
bed cannot silently take the next patient before housekeeping has seen it.

**Diagnostics in one paragraph.** `ClinicalOrder` stays the single request the chart shows; a lab
order attaches one `LabOrderItem` per analyte plus a barcoded `LabSample`, an imaging order attaches a
`RadiologyStudy`. The test name, unit and reference range are snapshotted onto the item at order time,
so re-pricing a test never rewrites a report. Entering a result flags it against the range and, past a
critical limit, opens a `CriticalAlert` in the same transaction; verification is a separate permission
and locks the value. Signed imaging reports and verified results are the only things the chart treats
as final.

**Pharmacy in one paragraph.** `Drug` is the master record per organisation; `DrugBatch` is the only
thing that actually holds stock, and every change to a batch's `quantity` writes a `StockMovement`
(signed quantity + resulting `balanceAfter`) inside the same transaction — so the shelf and the ledger
can never disagree, and `npm run test:pharmacy` asserts exactly that on every batch. Dispensing reads
its batch plan from `lib/pharmacy/stock.ts` (`planAllocation`): expired and empty batches are never
offered, the earliest expiry goes first, and the server re-checks stock before writing, because a
screen can be stale. Each line snapshots the drug name, strength and form, so editing the formulary
never rewrites a history.

**Blood bank in one paragraph.** `BloodDonor` → `BloodUnit` → serology → `TransfusionRequest` →
`CrossMatch` → issue → transfused. A unit carries five screening results (HIV, HBsAg, anti-HCV, VDRL,
malaria); any reactive result quarantines it (`DISCARDED`) in the same action, and
`requireIssuableUnit` refuses a unit that is not available, not expired and fully negative. ABO is
checked against an RBC donor→recipient matrix (plasma/cryo use the inverted rule) before a crossmatch
is recorded as compatible, and only a `COMPATIBLE` crossmatch can be released — by the blood bank,
not by the requesting doctor.

**Scheduling in one paragraph.** Clinic templates store wall-clock minutes from midnight plus the
organisation timezone, so a closed day is a row, not a timezone bug. `lib/scheduling/slots.ts`
turns template + exceptions + existing bookings into the exact slot grid a clerk sees, and the
_same_ function runs inside the booking transaction — the UI cannot offer a slot the server will
reject. Bookings run in a `SERIALIZABLE` transaction with bounded retries, so two clerks cannot
claim the last opening.

---

## Quickstart

```bash
# 1. Install
npm install

# 2. Configure — copy and fill in
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # → AUTH_SECRET

# 3. Database (MySQL 8 or MariaDB 11)
mysql -u root -e "CREATE DATABASE hms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
npx prisma migrate deploy   # or `npx prisma migrate dev` while developing
npx prisma db seed          # org, departments, 125 permissions, 15 roles, demo staff, 24 patients

# 4. Run
npm run dev                 # http://localhost:3000
```

### Demo accounts

All seeded accounts use the password **`DigitalFueled#2026`**.

| Role                   | Email                        | Sees                                          |
| ---------------------- | ---------------------------- | --------------------------------------------- |
| Super Administrator    | `admin@digitalfueled.com`      | Everything, including settings & role editing |
| Hospital Administrator | `meera.nair@digitalfueled.com` | Everything except destructive system changes  |
| Doctor                 | `dr.rao@digitalfueled.com`     | Patients, records, clinical orders            |
| Nurse                  | `nurse.k@digitalfueled.com`    | Wards, observations, handover                 |
| Front Desk             | `reception@digitalfueled.com`  | Registration, appointments, OPD               |
| Lab Technician         | `lab@digitalfueled.com`        | Lab orders & results                          |
| Radiologist            | `radiology@digitalfueled.com`  | Imaging & reporting                           |
| Pharmacist             | `pharmacy@digitalfueled.com`   | Dispensing, batches & stock ledger            |
| Blood Bank Officer     | `bloodbank@digitalfueled.com`  | Donors, units, serology, crossmatch & issue   |
| Billing Officer        | `billing@digitalfueled.com`    | Invoices, payments, tariffs                   |
| Insurance Officer      | `insurance@digitalfueled.com`  | Claims & settlements                          |
| HR Manager             | `hr@digitalfueled.com`         | Staff, rosters, payroll prep                  |
| Stores                 | `stores@digitalfueled.com`     | Inventory & procurement                       |
| Support Services       | `support@digitalfueled.com`    | Housekeeping, maintenance, fleet              |
| Auditor                | `auditor@digitalfueled.com`    | Read-only + audit trail                       |
| Patient (portal only)  | `patient@digitalfueled.com`    | Their own appointments, results, bills — and nothing else |

Sign in as the nurse and then try `/admin/users` — you will be redirected to `/forbidden` and the
denial will appear in the audit trail.

---

## Commands

| Command                       | Purpose                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                 | Development server                                                                                            |
| `npm run build` / `npm start` | Production build & serve                                                                                      |
| `npm run typecheck`           | `tsc --noEmit`                                                                                                |
| `npm run lint`                | ESLint (flat config, React Compiler rules enabled)                                                            |
| `npm run test:scheduling`     | Unit tests for the slot engine, timezone conversion and recurrence (no DB)                                    |
| `npm run test:booking`        | Integration test of the booking write path against the live DB (self-cleaning)                                |
| `npm run test:clinical`       | Bed allocation, transfer, discharge and encounter lifecycle against the live DB                               |
| `npm run test:diagnostics`    | Result interpretation rules plus the lab and imaging workflow against the live DB                             |
| `npm run test:pharmacy`       | FEFO allocation, expiry buckets and the stock-ledger invariant against the live DB                            |
| `npm run test:bloodbank`      | Issue gate, ABO matrix and the donor→unit→issue workflow against the live DB                                  |
| `npm run test:billing`        | Money maths (totals, discounts, GST, ageing, co-pay) plus the ledger invariants against the live DB           |
| `npm run test:criticalcare`   | Triage ranking/targets, early warning, GCS, theatre conflicts, MAR scheduling, fluid balance — plus live invariants |
| `npm run test:operations`     | Purchase-order maths, three-way match, stock valuation/replenishment, cleaning SLAs, downtime, service dates, fleet state — plus live invariants |
| `npm run test:hr`             | Leave counting, attendance roll-ups, overtime, PF/ESI/PT/TDS and the payslip maths — plus live payroll invariants         |
| `npm run test:analytics`      | Ratios, growth, month bucketing, turnaround percentiles, CSV safety, the report catalogue, the portal's scoping and the notification invariants |
| `npm run test:e2e`            | Real server actions over HTTP: book → consult → labs → imaging → prescribe → dispense → transfuse → charge → invoice → pay → refund → claim → discharge → ER triage → ICU → theatre → handover → requisition → order → receipt → issue → clean → repair → dispatch → staff → roster → attendance → leave → payroll → analytics → CSV export → notifications → patient portal |
| `npm run smoke`               | Data invariants: sequences, audit writes, redaction, slot/capacity consistency                                |
| `npm run verify`              | typecheck + lint + every test suite + smoke                                                                   |
| `npm run db:migrate`          | Create and apply a migration                                                                                  |
| `npm run db:deploy`           | Apply pending migrations (no schema drift check)                                                              |
| `npm run db:seed`             | Idempotent seed                                                                                               |
| `npm run db:studio`           | Prisma Studio                                                                                                 |
| `npm run db:reset`            | Drop, re-migrate and re-seed                                                                                  |

### What Phase 1 ships

| Area         | Route                | Notes                                                                                   |
| ------------ | -------------------- | --------------------------------------------------------------------------------------- |
| Day sheet    | `/appointments`      | Per-day list with status, doctor filter, token numbers, expected collection             |
| Booking      | `/appointments/new`  | Patient type-ahead, 14-day strip, live slot grid, recurring series                      |
| Visit record | `/appointments/[id]` | Check in, reschedule, cancel (single or whole series), no-show, audit timeline          |
| OPD queue    | `/opd`               | Live board: waiting → called → in consultation → done; walk-in tokens; per-doctor depth |

**Who may move the queue.** `opd:manage` (front desk) can call, recall and skip across every clinic;
`opd:consult` (clinicians) can call and are the only ones who can start or complete a consultation.
A clinician holding `opd:consult` without `opd:manage` is scoped to their own `DoctorProfile` — a
doctor cannot call or close another doctor's patients. This is enforced in the action layer, not just
hidden in the UI.

### What Phase 2 ships

| Area         | Route              | Notes                                                                                                |
| ------------ | ------------------ | ---------------------------------------------------------------------------------------------------- |
| Chart        | `/encounters/[id]` | Notes (draft → sign → locked), diagnoses, vitals with abnormal flags, orders, close-the-chart action |
| Records list | `/emr`             | Open charts and today's activity, searchable by chart number, UHID or name, with per-chart counts    |
| Bed board    | `/ipd`             | Ward-by-ward grid, occupancy, click a bed to admit / clean / block, live census per ward             |
| Admit        | `/ipd/new`         | Patient picker, ward + bed, type, deposit, expected stay — one transaction, bed locked on the way in |
| Stay         | `/ipd/[id]`        | Timeline, the whole chart, transfer and discharge dialogs, day-wise bed history                      |
| Ward master  | `/ipd/wards`       | Create wards and beds with nightly tariffs, close a ward for renovation, take a bed out of service   |

### What Phase 3 ships

| Area             | Route                | Notes                                                                                            |
| ---------------- | -------------------- | ------------------------------------------------------------------------------------------------ |
| Lab worklist     | `/lab`               | Four buckets (in the lab, awaiting verification, verified, ordered today), live counters, alerts |
| Lab order        | `/lab/[id]`          | Specimen barcode, collect/reject, result entry with ranges, verify-and-release, cancel           |
| Test catalogue   | `/lab/catalog`       | Code, category, specimen, unit, reference and critical limits, price, TAT — all editable         |
| Imaging worklist | `/radiology`         | Requests to schedule, studies performed awaiting a report, signed reports, critical findings     |
| Imaging study    | `/radiology/[id]`    | Schedule, mark performed (contrast + dose), write findings/impression, save draft or sign        |
| Study catalogue  | `/radiology/catalog` | Modality, body part, preparation instructions, price, TAT                                        |
| On the chart     | `/encounters/[id]`   | Order labs and imaging inline; released results and report impressions appear on the same page   |

### What Phase 4 ships

| Area             | Route               | Notes                                                                                          |
| ---------------- | ------------------- | ---------------------------------------------------------------------------------------------- |
| Pharmacy counter | `/pharmacy`         | Four buckets (to dispense, dispensed, prescribed today, all), stock and expiry counters        |
| Prescription     | `/pharmacy/[id]`    | Line-by-line dispensing with the FEFO batch already chosen, returns, full dispensing history   |
| Formulary        | `/pharmacy/drugs`   | Code, generic, form, schedule, GST, HSN, storage, stock on hand, nearest expiry, stock-in      |
| Batch stock      | `/pharmacy/stock`   | Every live batch with expiry bucket, MRP, cost, location, adjustment and write-off             |
| Blood bank       | `/blood-bank`       | Open requests by urgency, available stock grid (group × component), donor count                |
| Request          | `/blood-bank/[id]`  | Crossmatch against compatible screened units, issue, record the transfusion, cancel            |
| Units & donors   | `/blood-bank/units` | Donor register, collection, five-marker serology, discard, expiry                              |
| On the chart     | `/encounters/[id]`  | Prescribe inline; the patient's prescriptions and transfusions appear on chart and patient 360 |

**Pharmacy and blood bank rules the server enforces:**

1. **The shelf and the ledger move together.** Every receipt, issue, return, adjustment and disposal
   writes a `StockMovement` inside the same transaction as the balance change; a batch with no ledger
   is a bug the smoke test fails on.
2. **First expiry, first out — but verified.** `planAllocation` skips expired and empty batches and
   offers the nearest expiry first; `dispensePrescription` re-reads the batch and rejects an expired
   batch, a batch belonging to another drug, or a quantity beyond what is on the shelf.
3. **Part-dispensing is normal, cancelling is not.** Status derives from the lines
   (`PRESCRIBED → PARTIALLY_DISPENSED → DISPENSED`); a partly dispensed prescription cannot be
   cancelled — the way back is a return, which restores the batch, writes a `RETURN` movement and
   reopens the line.
4. **Controlled drugs are a separate permission.** Any line marked controlled (schedule X) needs
   `pharmacy:controlled`; a pharmacist without it can dispense the rest of the prescription but not
   that line.
5. **Money is parked, not lost.** Each dispense stores the MRP, the line amount and a `chargeStatus`
   of `PENDING`, ready for Phase-5 billing with each drug's own GST rate.
6. **Serology gates the bag.** All five markers must be `NEGATIVE`; a reactive result flips the unit
   to `DISCARDED` in the same action, and an unscreened unit cannot be crossmatched at all.
7. **ABO is checked before compatibility is recorded, and issue is a second permission.** A doctor can
   raise a request and crossmatch (`bloodbank:crossmatch`) but only the blood bank officer can release
   it (`bloodbank:issue`) — the E2E probe asserts the refusal as well as the success.

### What Phase 5 ships

| Area             | Route                | Notes                                                                                       |
| ---------------- | -------------------- | ------------------------------------------------------------------------------------------- |
| Billing desk     | `/billing`           | Collected today by method, outstanding, unbilled, claims in flight; five invoice worklists   |
| Invoice          | `/billing/[id]`      | Lines with tax and discount, money received, refunds with approve/pay-out, claims, void      |
| Unbilled charge  | `/billing/charges`   | Everything captured but not billed, grouped per patient, one click to raise the invoice      |
| Tariff master    | `/billing/tariffs`   | Price list by category with GST, department and retirement                                   |
| Packages         | `/billing/packages`  | Bundles with validity, sold and tracked per patient                                          |
| Insurance & TPA  | `/insurance`         | Claims in flight / settled / all, plus every policy on file                                  |
| Claim            | `/insurance/[id]`    | Claimed vs approved vs settled, TDS, the invoice it belongs to, approve / settle             |
| On the chart     | `/encounters/[id]`, `/ipd/[id]`, `/patients/[id]` | Unbilled total with a "raise invoice" button, recent invoices, the patient's account |

**Revenue-cycle rules the server enforces:**

1. **Charges are captured where the work happens, not at the counter.** Starting a consultation
   captures the appointment fee, ordering a lab test or a scan captures the catalogue price, a
   dispense captures each line at the batch MRP with the drug's GST, and a discharge accrues one bed
   charge per night — each one inside the transaction that produced it, each keyed to its source row
   so a retry cannot bill twice.
2. **An invoice groups charges; it never invents money.** `createInvoice` re-reads the charges it was
   given, recomputes every line with `lineTotals` and the invoice with `invoiceTotals`, and ignores any
   amount sent from the browser. Money is held in paise and rounded once, half-up, at the end.
3. **Discounts are audited, not free.** A discount over ₹1,000 or over 10 % of the bill needs
   `billing:approve`; the refuser is told why, and an approval stamps the approver and the time.
4. **Payments cannot over-tender.** `recordPayment` refuses an amount above the balance and points at
   `recordAdvance` instead; an advance is a `Payment` with `isAdvance` and `unappliedAmount`, applied
   later with `applyAdvance` to the same patient only.
5. **Status is derived, never typed.** `refreshInvoiceStatus` recomputes `paidAmount` from the
   allocation sums and `balance = total − paid − insurer`, so a refund or a settlement cannot leave a
   stale "PAID" behind.
6. **Voiding is only possible while the money is not real.** An invoice with any completed payment
   refuses to void; voiding returns its charges to `UNBILLED` so they can be billed correctly.
7. **Refunds are two pairs of hands.** `REQUESTED → APPROVED|REJECTED → PROCESSED`, approval needs
   `billing:approve` (so the officer who raised it cannot approve it), and processing reverses the
   allocation — which is what reopens the invoice. The E2E probe asserts the refusal and the reopen.
8. **Insurance is a decision, not an assumption.** A claim walks pre-auth → submitted → under review →
   approved/partially approved/rejected → settled; the approved amount becomes
   `Invoice.insuranceAmount`, so only the co-pay and the non-payables stay on the patient.
9. **Every billable document is numbered.** `INV-YYYY-NNNNNN`, `PAY-YY-NNNNNN`, `REF-YY-NNNNN` and
   `CLM-YY-NNNNN` come from `NumberSequence` rows inside the same transaction, so numbers stay gap-free.

**Diagnostics rules the server enforces:**

1. **Nothing is entered before the sample arrives.** `saveLabResult` refuses while the sample is
   `PENDING`; rejection sends the order back for recollection with a reason.
2. **Ranges are snapshotted, not looked up later.** Editing a catalogue test changes future orders
   only — historical reports keep the limits they were issued against.
3. **Critical means an alert, not just a colour.** A value past `criticalLow`/`criticalHigh` opens a
   `CriticalAlert` inside the same transaction as the result, and closing it requires a name and a note.
4. **Entry and verification are different jobs.** `lab:result` writes a value; `lab:verify` releases
   it and locks it. The E2E probe asserts the lock by trying to overwrite a verified result.
5. **A report needs an impression.** A study cannot be reported without findings and an impression;
   signing completes the order, drafting does not.
6. **Cancellation cannot erase verified work.** Orders with any verified item (or a signed study)
   refuse cancellation; the rest are cancelled with a mandatory reason.

**Clinical rules the server enforces** (not just the UI):

1. **One patient per bed, ever.** `assignBed` runs inside the admission transaction and re-reads
   `Bed.status` under `SERIALIZABLE`; a second allocation for the same bed is a `ConflictError`, and
   the `BedAssignment` history keeps every move with `startedAt`/`endedAt`.
2. **Transfers keep history.** Moving a patient closes the open assignment, releases the old bed to
   `CLEANING`, opens a new assignment and re-points `Admission.bedId`. Nothing is overwritten.
3. **Discharge is gated.** `dischargePatient` refuses while any note on the stay is `DRAFT`; on
   success it writes a `SIGNED` `DISCHARGE` note per open encounter, closes those encounters, stamps
   `dischargedAt`/`dischargeType`/`dischargeSummary` and moves the bed to `CLEANING`.
4. **Signed = locked.** `updateClinicalNote` and `deleteDraftNote` reject `SIGNED` rows; amendments
   are separate rows pointing back via `amendedFromId`, and signing records who signed and when.
5. **Charts close deliberately.** `closeEncounter` refuses unsigned notes and is idempotent
   afterwards, so completion of an OPD visit and closing the chart cannot drift apart.
6. **Numbering stays sequential.** Admissions (`IPD-YY-NNNNN`), encounters (`ENC-YYYY-NNNNNN`) and
   orders (`ORD-YY-NNNNNN`) come from `NumberSequence` rows inside the same transaction.
7. **RBAC is real here.** Front desk may admit (`ipd:admit`) but not move or discharge; nurses record
   observations (`nursing:*`), move beds and clean them, but cannot discharge; only holders of
   `ipd:discharge` (clinicians, hospital admin) can end a stay. The E2E probe asserts all three.

### What Phase 6 ships

| Area              | Route                 | Notes                                                                                       |
| ----------------- | --------------------- | ------------------------------------------------------------------------------------------- |
| Emergency board   | `/emergency`          | Live attendances sickest-first by ESI, wait times against the triage target, bay status, acuity mix |
| Arrival & triage  | `/emergency`, dialog  | Register an arrival (walk-in/ambulance/police/transfer, MLC), triage with vitals in one step |
| ER attendance     | `/emergency/[id]`     | Complaint, triage decision, vitals with an early-warning score, notes, orders, disposition    |
| Critical care     | `/icu`                | Every open ICU/HDU stay, last observations, EWS and GCS, escalation flag, bed status         |
| ICU stay          | `/icu/[id]`           | Flowsheet (vitals, neuro, ventilation, urine) with charting, stay summary, close the stay     |
| Theatre list      | `/ot`                 | Day list grouped by theatre, late cases, utilisation against open hours, date picker         |
| Surgical case     | `/ot/[id]`            | Pre-op checklist, start/complete gating, operation note, recovery record, cancel             |
| Theatres          | `/ot/theatres`        | Rooms with type, floor, live status and case counts                                          |
| Nursing station   | `/nursing`            | Doses due in the next four hours with charting, fluid chart with 24-hour balance, handovers   |
| On the chart      | `/ipd/[id]`, `/patients/[id]` | ICU stays, theatre cases, medication-chart summary and today's fluid balance per admission |

**Critical-care rules the server enforces:**

1. **One live attendance per patient.** `registerErVisit` refuses a second open ER visit, so the
   board cannot show the same person twice.
2. **Triage is a decision with a timestamp.** `triageErVisit` records the ESI level, the note, the
   nurse and the time, and writes the vitals into the encounter's chart in the same transaction —
   the early-warning score is computed from those numbers, never from the browser.
3. **A disposition needs the prior step.** Nothing can be disposed before it is triaged, an
   `ADMITTED` disposition must name the admission that was opened for the patient, and disposing
   sends the bay to `CLEANING` rather than straight back into service.
4. **Critical care starts from a live admission, once.** `startCriticalCare` requires an `ADMITTED`
   patient, only an ICU/HDU bed, and refuses a second open stay on the same admission; the ward bed
   is released to housekeeping in the same transaction.
5. **Observations are a flowsheet, not a form.** Each `IcuObservation` is one row of vitals, neuro
   (GCS components summed server-side) and ventilation; the EWS band and escalation flag are derived
   on read, so the round order and the chart never disagree.
6. **A theatre cannot be double-booked.** `scheduleSurgery` runs `theatreConflicts` over the same
   theatre and window and refuses an overlap unless the surgeon explicitly overrides, which is
   recorded on the case.
7. **Two gates around a case.** `startSurgery` refuses without signed consent and a completed PAC;
   `completeSurgery` refuses without an operation note and reconciled counts, then moves the theatre
   to `CLEANING` and raises the procedure charge from its tariff code.
8. **The MAR is idempotent.** `scheduleMar` lays down one row per prescription line per scheduled hour
   keyed by `(prescriptionItemId, scheduledAt)`, so re-running it cannot duplicate a dose; a second
   nurse must witness a controlled drug, and a dose that was not given carries a reason.
9. **Fluids are correctable for a day, then locked.** An intake/output entry can be deleted within
   24 hours and not after; the balance is recomputed from the entries that remain.
10. **A handover is signed by the other shift.** The author cannot acknowledge their own handover —
    the E2E probe asserts the refusal and then acknowledges as the incoming nurse.


---

## Stack notes (read before contributing)

This repo pins versions with breaking changes. Code written from memory will not compile:

| Area              | Reality in this repo                                                                                                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Middleware**    | Next 16 renamed it: the file is **`proxy.ts`** exporting `proxy()`. `middleware.ts` is deprecated.                                                                                                    |
| **Request APIs**  | `params`, `searchParams`, `cookies()`, `headers()` are **async only**.                                                                                                                                |
| **Prisma 7**      | No Rust query engine. The client is instantiated with the **MariaDB driver adapter**; the generated client lives in `generated/prisma` (gitignored) and is imported from `@/generated/prisma/client`. |
| **Prisma config** | `prisma7.config.ts` (not `package.json`) supplies the datasource URL, migrations path and seed command.                                                                                               |
| **UI**            | shadcn `radix-nova` style: `radix-ui` is a single namespaced package (`Slot.Root`), and `cn` comes from the **`cn`** package, not clsx/tailwind-merge.                                                |
| **Forms**         | This registry variant ships `field` but not the classic `form` wrapper, so `components/ui/form.tsx` is the canonical shadcn RHF implementation ported to local conventions.                           |
| **Lint**          | `next lint` no longer exists. Run ESLint directly.                                                                                                                                                    |
| **Caching**       | `cacheComponents` is intentionally **off** in Phase 0. Pages opt into freshness with `export const dynamic = "force-dynamic"`; mutations call `revalidatePath`.                                       |
| **Formatting**    | Prettier: no semicolons, double quotes, 80 columns, Tailwind class sorting.                                                                                                                           |

---

## Architecture at a glance

```
app/
  (app)/            authenticated shell — sidebar + topbar + guarded pages
    dashboard/      role-aware overview (charts, KPIs, access summary)
    patients/       index, registration (UHID allocation), patient 360 record
    admin/          users, roles & permission matrix, departments, audit, settings
    profile/        own account, effective permissions, password change
  login/            credentials sign-in
  forbidden/        permission-denied screen (linked from every guard)
  api/auth/         Auth.js route handlers
proxy.ts            optimistic session gate + security headers
prisma/             schema, migration, idempotent seed
lib/
  auth/             Auth.js config, password hashing, per-request session context
  rbac/             permission catalogue, system roles, guards, scoped actions
  audit/            AsyncLocalStorage actor context + Prisma audit extension
  actions/          server actions (every mutation passes through a guard)
  queries/          read models used by server components
  pharmacy/         pure stock rules: FEFO planning, expiry buckets, ABO matrix
  validation/       Zod schemas shared by forms, actions and query parsing
components/
  ui/               shadcn primitives
  data-table.tsx    server-driven TanStack table (URL state)
  app-sidebar.tsx   module registry–driven navigation
```

### How a request is authorised

1. **`proxy.ts`** — no session cookie at all? Redirect to `/login` (cheap, no DB).
2. **`app/(app)/layout.tsx`** — loads the real session: account status, token version, roles and
   permissions from the database. Deactivated users and revoked tokens are rejected here.
3. **`requirePermission("patient:create")`** in a page, or **`protectedAction("patient:create", …)`**
   around a server action. Denials redirect to `/forbidden` and are written to the audit trail.
4. **Query-level scoping** — `SessionContext.scopeFor()` returns `ALL | DEPARTMENT | OWN`; later
   phases use it to restrict doctors to their own patients.

### How auditing works

`runWithActor()` puts the acting user, IP, user agent and request id into an `AsyncLocalStorage`
context. The Prisma client is wrapped by an extension that writes an `AuditLog` row after every
mutation on an audited model — with a before/after snapshot, a computed `changedFields` diff, and
secrets redacted. Pages that render a patient chart additionally call `logPhiView()`, so
"who read whose record" is answered too. The audit table is append-only.

### Permissions

125 permissions are declared in `lib/rbac/permissions.ts` (`resource:action`, grouped, with
sensitive ones flagged). Seeding syncs them into the database, so permissions can never drift from
code. Roles are database rows — the 16 seeded system roles are editable but not deletable, and
administrators can compose unlimited custom roles in **Admin → Roles → permission matrix**.
Permission changes take effect on the user's next request (token version bump).

---

## Security posture

- Passwords: bcrypt (cost 12), policy-enforced, lockout after 5 failures for 15 minutes.
- Sessions: JWT (required for the proxy check) with an 8-hour lifespan, `tokenVersion` revocation
  on password change, role change, or deactivation.
- All mutations: Zod-validated server-side, authorised, audited, and returned through a single
  `ActionResult` union so stack traces never reach the browser.
- PHI reads are logged; audit snapshots redact password hashes and national IDs.
- Password reset: self-service at `/forgot-password` (identical reply whether or not the address
  exists; per-IP and per-address limits) and a helpdesk "Send reset link" in Admin › Users.
  Links are single-use, stored as SHA-256 hashes, expire in 30 minutes, retire earlier links,
  are claimed atomically, and on use bump `tokenVersion` (signs out everywhere) and clear lockout.
- Two-factor sign-in (TOTP, RFC 6238): optional per user from Profile, works with any authenticator
  app. The secret is AES-256-GCM encrypted at rest (key derived from `AUTH_SECRET`, or
  `TOTP_ENCRYPTION_KEY`), a code is accepted once (replay-proof), wrong codes count toward the
  account lockout, and ten single-use recovery codes are stored only as hashes. Admins with
  `user:reset` can reset a user's 2FA (lost phone), which also signs them out everywhere.
- Idle sign-out: shared workstations sign out after `NEXT_PUBLIC_IDLE_TIMEOUT_MINUTES` (default
  15) with a one-minute warning; activity in any tab keeps all tabs alive and signing out in one
  tab signs out the rest. A revoked session (password change, suspension, 2FA reset) now lands
  cleanly on the sign-in page instead of looping.
- Rate limits (sign-in, public booking, password reset) are counted in the `RateLimitBucket`
  table, so they hold across every app instance; an in-process window takes over if the
  database is unreachable.
- Security headers (nosniff, referrer policy, permissions policy) on every response; frame
  blocking and CSP added in production builds only, so the hosted preview stays usable.

### Deliberately deferred (tracked, not hidden)

Field-level encryption with a KMS, TOTP MFA enrolment (column reserved), SSO/OIDC providers (the
`Account` model is ready), IP allow-listing, rate limiting at the edge, database read replicas,
LIS/PACS/ABDM device integration, and statutory report formats. See `docs/PHASES.md`.

### What Phase 7 ships

| Area               | Route                    | Notes                                                                                      |
| ------------------ | ------------------------ | ------------------------------------------------------------------------------------------ |
| Stores             | `/inventory`             | Shelf stock per store with value at last agreed cost, reorder warnings, replenishment queue, recent issues |
| Stock ledger       | `/inventory/movements`   | Every movement with the balance it left behind, filterable by store, type and item          |
| Procurement        | `/procurement`           | Requisitions up for approval, priced orders, receipts, vendors and the reorder queue        |
| Housekeeping       | `/housekeeping`          | Work queue with SLAs, beds waiting for verification, one-click sign-off that returns a bed |
| Maintenance        | `/maintenance`           | Asset register, fault queue with triage/start/hold/resolve, preventive work coming due      |
| Ambulance          | `/ambulance`             | Fleet availability, live and completed trips, dispatch → at scene → complete with the fare  |

**Operations rules the server enforces:**

1. **Stock is a ledger.** `StoreStock` is only ever written by `applyMovement`, which writes the
   `StoreMovement` row carrying `balanceAfter` in the same transaction. Handsets and the shelf
   cannot drift, and the operations test asserts the last ledger row equals the quantity on hand.
2. **An issue never goes negative.** Every line is checked inside the transaction that writes it; if
   any line is short the whole issue is refused, so a ward cannot half-draw a request.
3. **A count is absolute.** An `ADJUSTMENT` states the counted quantity and the difference is
   derived (and refused if it would go negative); receipts, issues, returns and wastage are deltas.
4. **An order is priced from its lines.** `purchaseOrderTotals` computes subtotal, GST and freight;
   nothing on the screen can be typed over, and a requisition can be ordered exactly once.
5. **Stock moves on the GRN, not the order.** `postGoodsReceipt` refuses a quantity beyond what is
   still outstanding, writes one ledger row per accepted line, updates `receivedQty`, and closes the
   order when every line is complete. A rejected quantity is recorded but never stocked.
6. **The bill has to agree with the goods.** `threeWayMatch` compares ordered, received and the
   vendor's invoice (freight included) within ₹1; outside that the receipt posts with a variance.
7. **A receipt can be reversed, not edited.** Reversal refuses once the goods have been issued, and
   it puts the order back to `PARTIALLY_RECEIVED` or `APPROVED` rather than deleting history.
8. **A bed comes back through housekeeping.** Every path that frees a bed — discharge, transfer,
   ICU step-down, an ER bay closing — goes through `markBedForCleaning`, which moves it to
   `CLEANING` and raises the turnover job in the same transaction. Only `VERIFY` on a completed job
   returns the bed to `AVAILABLE`, and raising a job on a bed that already has one open returns the
   existing job instead of duplicating it.
9. **Every job carries its SLA.** The due time comes from `housekeepingDue` (15 minutes for a spill,
   45 for a discharge clean, 180 for a deep clean), so overdue is a fact about the record.
10. **A machine and its fault move together.** `START` puts the asset `UNDER_MAINTENANCE`, `RESOLVE`
    puts it back `IN_SERVICE` and records downtime from the two timestamps; a `PREVENTIVE` or
    `CALIBRATION` job also stamps `lastServicedAt` and rolls `nextServiceDue` forward.
11. **An urgent fault takes the machine out at once.** Reporting an `URGENT` fault on a machine in
    service marks it `OUT_OF_SERVICE`, so no list is planned around equipment that is known bad.
12. **One live trip per vehicle.** `requestTrip` refuses a vehicle already on a live trip or in the
    workshop; `DISPATCH` sets the vehicle `ON_TRIP`, and `COMPLETE`/`CANCEL` return it to
    `AVAILABLE` (the same transaction also frees the vehicle if a second live trip exists).
13. **The fare is a price, not a guess.** On completion the trip is billed from the tariff master by
    vehicle class (`SERV-AMB-BLS/ALS/CARDIAC/NEONATAL/MORTUARY`) through `createCharge`, so an
    ambulance run appears on the patient's bill like any other service.

### What Phase 8 ships

| Area            | Route             | Notes                                                                                     |
| --------------- | ----------------- | ----------------------------------------------------------------------------------------- |
| Staff register  | `/hr`             | Every employee with their department, shift, employment type, gross and status; staff records without a login included |
| Staff record    | `/hr/[id]`        | Employment terms, payroll identity, leave balances, salary structure, payslips and leave history |
| Duty roster     | `/hr/roster`      | A seven-day board per shift, one duty per person per day, shifts defined in minutes from midnight |
| Attendance      | `/hr/attendance`  | Day sheet with punch times, worked minutes, overtime and lateness; month-to-date roll-up per person |
| Leave desk      | `/hr/leave`       | Applications with balances, holiday calendar and a decision that writes the attendance |
| Payroll         | `/payroll`        | Monthly runs with gross, deductions, net and employer PF; compute → approve → pay          |
| Pay run         | `/payroll/[id]`   | Every payslip with its line-by-line earnings and deductions, and the run's state machine   |

**Workforce rules the server enforces:**

1. **A staff record is not a login.** `EmployeeProfile` carries the code, the terms and the payroll
   identity; `User` is optional. A ward attendant who never signs in is still paid, and a code, once
   used, is never reused — a payslip points at it forever.
2. **Attendance is one row per person per day.** A unique index, not a convention; marking the same
   day again updates it. Worked minutes, lateness and overtime are derived from the punches against
   the shift, so nobody types a number the ledger did not compute.
3. **Absence is the only thing that reduces pay.** `payableDays = daysInMonth − lopDays`, where LOP is
   a full day per absence and half a day per half-day. An unmarked day is paid: Indian payroll pays
   the month, and the roster is what the day was supposed to be.
4. **Leave is counted against the calendar.** `leaveDaysCount` skips the employee's weekly off and the
   facility's holidays, so a Friday-to-Monday application is two days, not four, and a half day is 0.5.
5. **Leave has to fit the balance.** A paid type is checked against `LeaveBalance` inside the
   application; unpaid leave never is. An application cannot overlap another pending or approved
   request, and nobody decides their own leave.
6. **Approval writes the calendar.** `decideLeave` consumes the balance and writes the `LEAVE` (or
   `ABSENT`, for unpaid) attendance rows in the same transaction, so payroll sees the decision without
   a second pass.
7. **A salary revision is a new row.** `upsertSalaryStructure` closes the previous structure the day
   before the new one starts; nothing is edited, so a past payslip can always be rebuilt.
8. **Statutory amounts are computed, never typed.** PF at 12% of basic capped at ₹15,000, ESI at 0.75%
   below ₹21,000, Delhi professional tax by slab, and new-regime TDS with the ₹75,000 standard
   deduction and the §87A rebate — all in `lib/hr/rules.ts`, all asserted to the rupee.
9. **Prorate first, deduct second.** Every earning line is prorated by payable days and statutory
   deductions are computed on the *prorated* wage, so a month with loss of pay does not over-withhold.
10. **A payslip is frozen at approval.** `processPayroll` recomputes drafts freely, but an approved or
    paid run refuses recomputation, approval needs `payroll:approve`, and payment only moves an
    approved run — the same permission that can approve it.

### What Phase 9 ships

| Area            | Route                  | Notes                                                                                     |
| --------------- | ---------------------- | ----------------------------------------------------------------------------------------- |
| Analytics       | `/analytics`           | Six-month billed vs collected, revenue by service line, OPD footfall, ward occupancy, payer mix, lab/imaging turnaround, stock value and payroll cost |
| Reports         | `/reports`             | Ten reports from one catalogue, a date range, a preview table and a CSV of the same query  |
| CSV export      | `GET /api/reports/:key`| Route handler, `report:export` required, every call written to the audit trail            |
| Notifications   | `/notifications`       | The bell in the topbar plus a full page: all/unread, mark one, mark all, clear the read    |
| Patient portal  | `/portal`              | A patient's own appointments, verified results, bills and messages — in its own chrome     |
| Integrations    | `/admin/integrations`  | The outbound channel registry with a status derived from the environment, plus delivery volume |

**Observations & growth (added after the first review):** the observation panel asks for **weight and
height** at every visit alongside the acute numbers, computes **BMI live**, colours it by the
**Asian-Indian bands** (overweight from 23, obese from 25), and draws a **weight/BMI trend** and a
**blood-pressure chart** from the readings. A child's chart adds **growth velocity** (kg/month, cm/year)
and deliberately does not label a BMI band under 18 — paediatric BMI is read against percentile curves
that this build does not carry. The patient 360 page shows the same history as a "Growth & measurements"
card with BSA and mean arterial pressure.

**Analytics & notification rules the server enforces:**

1. **One catalogue, two renderings.** A report is declared once — title, permission, columns, query —
   and both the on-screen table and the CSV come out of that declaration, so the file cannot disagree
   with the screen it was exported from.
2. **Money leaves as a number.** CSV currency columns are bare two-decimal numbers, dates are ISO, and
   any cell starting `=`, `+`, `@` (or `-` that is not a number) is prefixed with an apostrophe, so a
   patient called `=HYPERLINK(...)` cannot execute in a finance officer's spreadsheet.
3. **An export is an event.** `GET /api/reports/:key` needs both the report's own permission and
   `report:export`, and writes an `EXPORT` audit entry with the row count and the period.
4. **A bell is rung in the transaction that caused it.** `emitForRole`/`emitQuietly` are called inside
   the domain actions (leave applied, leave decided, critical lab result, payroll computed), so a
   rolled-back approval never leaves a notification behind — and a failed notification never fails the
   clinical write.
5. **Critical results go to a person and to a ward.** A critically flagged lab value notifies the
   clinician who ordered it and every active nurse, with a link straight to the order.
6. **Notifications are private.** Every query is scoped by `userId`; there is no facility-wide inbox, and
   marking read is an `authenticatedAction` that can only touch your own rows.
7. **Only verified results reach a patient.** The portal filters `status = VERIFIED` for labs and
   `reportedAt != null` for imaging; a draft value is not a result yet.
8. **A portal query starts at the session.** Every portal read resolves the patient from
   `Patient.userId = session.userId` — no patient id is ever taken from the URL, so editing the address
   bar reads nothing.
9. **Someone else's bill is a 404, not a 403.** `getPortalBill` scopes by patient, so a foreign invoice id
   is indistinguishable from one that does not exist.
10. **A patient never lands in the staff shell.** `/dashboard` redirects a `portal:access` login to
    `/portal`, and the root route picks the right home from the permissions.
11. **Integration status is derived, never asserted.** `lib/integrations/registry.ts` declares each
    channel and the variables it needs; the page shows *presence*, never values, and a channel with no
    credentials says "awaiting credentials" instead of pretending.

---

## Roadmap

| Phase | Scope                                                         |
| ----- | ------------------------------------------------------------- |
| 0 ✅  | Foundation: auth, RBAC, audit, shell, patients, admin         |
| 1 ✅  | Appointments, OPD queue, doctor schedules, patient 360        |
| 2 ✅  | EMR/encounters, IPD admissions, wards & bed board             |
| 3 ✅  | Laboratory and radiology order→result lifecycles              |
| 4 ✅  | Pharmacy (formulary, batches, FEFO dispensing) and blood bank |
| 5 ✅  | Revenue cycle: charges, invoices, payments/refunds, insurance/TPA, tariffs, packages |
| 6 ✅  | Emergency (ESI triage), ICU/HDU stays, theatre & surgery, nursing MAR/I-O/handover |
| 7 ✅  | Inventory & stores, procurement, housekeeping, maintenance, ambulance fleet |
| 8 ✅  | HR, attendance & rosters, payroll                             |
| 9 ✅  | Analytics, patient portal, notifications, integrations        |

Architecture details and the "add a module in six files" recipe live in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Public website & online booking

| Path | What it is |
| --- | --- |
| `/` | Landing page — live "next available" slots, specialities, consultants, services |
| `/specialities` | Every clinical/diagnostic department with its team |
| `/our-doctors`, `/our-doctors/[id]` | Consultant directory and profiles (clinic timings, fees) |
| `/book` | 3-step booking: doctor → live slot → patient details → instant appointment number |
| `/about`, `/contact` | Hospital story, hours, emergency line, directions |

Online bookings create (or reuse — same name + mobile) the patient record, use the same
SERIALIZABLE slot guard as staff bookings, and are tagged `source = ONLINE` so they appear
in the front-desk appointment list. Abuse controls: honeypot field, per-IP and per-mobile
rate limits, 30-day booking horizon, server-side zod re-validation.

## Load & concurrency testing

```bash
npm run build && npm start            # test against a production server
SERVER_LOG=/path/to/server.log python3 scripts/stress-test.py   # all scenarios
python3 scripts/stress-test.py public_booking login_bruteforce  # pick scenarios
```

Scenarios race real server actions: concurrent registrations, duplicate patients, double
payments, double invoicing, double dispensing, bed contention, same-patient admissions,
staff and public slot races, public-form abuse, parallel password guessing, and a
120-request read burst. The script mutates data — reseed afterwards. `GET /api/health`
reports database readiness for load balancers.

## Forms

Every data-entry form uses **react-hook-form + zod**, validated against the *same* schemas the
server actions enforce (`lib/validation/*`):

- `useZodForm(schema, { defaultValues })` — by default derives a lenient, field-scoped client
  schema (`lib/forms/form-schema.ts`): only fields the form edits are checked, string inputs are
  coerced the way the server will coerce them, and zod's built-in wording is turned into plain
  messages. Pass `scope: "full"` to apply a schema (with its refinements) as-is.
- `useField(form, name)` / `useFormValues(form)` — drop-in replacements for `useState`.
- `<FieldError control name />` — inline message; also flags the control above it with
  `aria-invalid` (red outline + screen-reader state). `applyServerErrors(form, result)` maps a
  failed action's `fieldErrors` back onto the fields.

`scripts/codemods/formify.cjs` is the AST codemod that converted the existing dialogs.

## Printable diagnostic reports

`/print/lab/[orderId]` and `/print/radiology/[studyId]` render A4 reports on the hospital
letterhead: results grouped by section with H/L/critical flags and reference intervals, verifier
signature blocks, and a PROVISIONAL / PRELIMINARY watermark until everything is verified. Staff
reach them from the lab order or imaging study ("Print report"); patients get a "Print / PDF"
link on Portal › Results and can print only their *own verified* results. Every print is logged
as a PHI view.

## Patient portal booking

Signed-in patients book from Portal › Appointments (doctor → day → live slot) and cancel their
own bookings up to 2 hours before. Bookings are tagged `source = PORTAL`, use the same
SERIALIZABLE slot guard as staff and website bookings, and are limited to one per doctor per
day and five upcoming appointments.

## Email & password reset

Set `SMTP_URL` and `MAIL_FROM` (see `.env.example`) to deliver reset links by email. Without
them the app still works: each message is printed to the server log as a `[mail:outbox]` entry,
and administrators can hand a link over from Admin › Users › Send reset link.

## Browser test scripts

```bash
python3 scripts/forms-e2e.py        # RHF + zod: inline errors, nothing written when invalid
SERVER_LOG=/path/to/server.log python3 scripts/features-e2e.py   # reset flows, OT reschedule,
                                                                  # roster, attendance, stores…
python3 scripts/security-portal-e2e.py   # 2FA, idle sign-out, report printing, portal booking
```

Both expect a freshly seeded database and a running server. See also `AUDIT.md`.

