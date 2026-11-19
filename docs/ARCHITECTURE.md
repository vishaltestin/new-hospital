# Architecture

How the foundation is put together, and the exact recipe for adding the remaining modules without
the codebase turning into thirty disconnected CRUD apps.

---

## 1. Layering rules

```
app/**/page.tsx            server component — auth guard, data fetch, composition only
  ↓
lib/queries/*.ts           read models (Prisma, no policy decisions)
lib/actions/*.ts           server actions (always wrapped by a guard)
  ↓
lib/rbac/guard.ts          requireSession / requirePermission / protectedAction
lib/auth/session.ts        per-request session context (roles, permissions, scope)
  ↓
lib/prisma.ts              Prisma client + audit extension
lib/audit/*                actor context (AsyncLocalStorage) + audit writer
```

**Hard rules**

1. A page never touches Prisma for writes. Writes live in `lib/actions`.
2. A server action never trusts its input — it re-parses with the shared Zod schema even if the
   client form already validated.
3. A mutation never skips `protectedAction` (or `authenticatedAction` for self-service actions).
4. A component in `components/ui` is vendored shadcn; never edit it for business logic.
5. Column definitions that contain render functions must live in a `"use client"` module — passing
   them from a server component throws "Functions cannot be passed directly to Client Components".

---

## 2. Adding a module (the recipe)

Say Phase 3 needs **Laboratory**. Five files plus one permission entry:

| File                            | Contents                                                                                           |
| ------------------------------- | -------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma`          | `LabOrder`, `LabSample`, `LabResult` models + enums; run `npm run db:migrate`                      |
| `lib/validation/lab.ts`         | Zod schemas for create/update/query                                                                |
| `lib/queries/lab.ts`            | `listLabOrders(ctx, query)`, `getLabOrder(ctx, id)`, stats                                         |
| `lib/actions/lab.ts`            | `createLabOrder = protectedAction("lab:order", …)`, `collectSample`, `enterResult`, `verifyResult` |
| `app/(app)/laboratory/page.tsx` | guard + DataTable; `[id]/page.tsx` for the detail workflow                                         |
| `components/lab/columns.tsx`    | TanStack column defs (`"use client"`)                                                              |

Then flip the navigation entry in `lib/navigation.ts` from `status: "soon"` to `"live"`. The
permission keys (`lab:read`, `lab:order`, `lab:collect`, `lab:result`, `lab:verify`) **already
exist** in the catalogue, and the seeded roles already grant them — so a module is live for the
right people the moment its page exists.

**Connect it to the rest of the hospital, not just to its own table.** Every clinical action that
consumes stock or staff time must emit a `ChargeEvent` (Phase 5) and be reachable from the patient's
timeline, otherwise billing re-enters data by hand and the system stops being an ERP.

---

## 3. RBAC model

```
User ──< UserRole >── Role ──< RolePermission >── Permission
              │
              └─ scope: ALL | DEPARTMENT | OWN   (+ optional departmentId)
```

- **Permission keys** are code-owned (`lib/rbac/permissions.ts`). Seeding upserts them and deletes
  rows that no longer exist in code, so a permission typo is a build-time failure rather than a
  silent hole.
- **Roles** are data. `isSystem` protects the seeded 15 from deletion; everything else is editable
  via the permission matrix at `/admin/roles/[id]`.
- **Effective permissions** are the union across a user's active roles, with the _widest_ scope per
  key winning (`OWN < DEPARTMENT < ALL`). Computed on every request in
  `getSessionContext()` — which is memoised per request with React `cache`, so the layout, page and
  guards share one query.
- **Three enforcement points**: proxy (cookie presence only), layout/page guards, action guards.
  The client hides UI it cannot use, but that is cosmetic — the server check is authoritative.

To add a capability, add it to the catalogue, decide which seeded roles get it, then re-run
`npm run db:seed`.

---

## 4. Audit design

```
server action
   └─ runWithActor({actorId, ip, ua, requestId, …})   ← AsyncLocalStorage
        └─ prisma.<model>.update(...)
             └─ audit extension: before-snapshot → mutation → AuditLog row
```

- **Append-only** by convention: nothing in the app updates or deletes `AuditLog` rows (except the
  smoke test cleaning up its own fixtures).
- **What is captured**: actor (id, email, name, role slugs), action, entity + entityId, human
  summary, before/after JSON, `changedFields`, IP, user agent, request id, path, and an
  `isPhiAccess` flag.
- **Redaction**: `passwordHash`, `twoFactorSecret`, `nationalId`, token hashes and OAuth tokens are
  replaced with `[redacted]` before persistence.
- **Explicit events**: `LOGIN`, `LOGIN_FAILED`, `LOGOUT`, `PASSWORD_CHANGE`, `PERMISSION_DENIED`
  and PHI `READ` are written directly (they are not model mutations).
- **Failure isolation**: audit writes are wrapped in try/catch — a broken audit insert logs loudly
  but never rolls back the clinician's work. If your compliance posture requires
  audit-or-nothing, move the insert into the same transaction and remove the catch.

**Retention** (Phase 9): partition or archive by month; the indexes are already shaped for
`(entity, entityId)` lookup and `(createdAt)` range scans.

---

## 5. Data-model conventions

- `cuid()` string primary keys — safe in URLs, no enumeration.
- Money: `Decimal(12,2)`; the adapter is configured so decimals arrive as strings, never lossy
  floats. Use `lib/format.ts#toNumber` only for display.
- Timestamps: stored UTC, rendered in the organisation's timezone (`Organization.timezone`).
- Documents: `NumberSequence` + `consumeSequence()` inside a transaction → gap-free UHID, invoice,
  admission and lab numbers, with `{YYYY}` / `{YY}` / `{MM}` tokens and yearly reset.
- Soft delete (`deletedAt`) only where retention law requires it; everything else uses state enums
  (`ACTIVE | INACTIVE | DECEASED | MERGED`).
- Every foreign key and every list-filter column has an index.

### Phase 0 tables

`Organization`, `Facility`, `Department`, `User`, `Account`, `Session`, `VerificationToken`,
`PasswordResetToken`, `Role`, `Permission`, `RolePermission`, `UserRole`, `AuditLog`, `Setting`,
`NumberSequence`, `Patient`.

Phase 1+ adds `Encounter`, `Appointment`, `ClinicalNote`, `ClinicalOrder`, `Vitals`, `Admission`,
`Ward`, `Bed`, `LabOrder`, `RadiologyOrder`, `Drug`, `Prescription`, `StockItem`, `ChargeEvent`,
`Invoice`, `Payment`, `Claim`, … roughly 90–110 models in total, delivered as ten incremental
migrations.

---

## 6. Request lifecycle (concrete)

```
GET /patients?q=rao&page=2
 ├─ proxy.ts ......... session cookie present? else 307 → /login?callbackUrl=/patients
 ├─ (app)/layout.tsx . getSessionContext() → user, roles, permissions (DB, cached per request)
 │                     inactive user / stale tokenVersion → redirect to /login
 ├─ patients/page.tsx  requirePermission("patient:read")
 │                     parse searchParams with patientListQuerySchema (Zod)
 │                     listPatients(ctx, query) → rows + count in one transaction
 └─ <DataTable> ...... client component; search/sort/page changes rewrite the URL only
```

```
POST (server action) createPatient
 ├─ protectedAction("patient:create")
 │   ├─ getSessionContext() — 401 if absent
 │   ├─ permission check — 403 + PERMISSION_DENIED audit row if missing
 │   ├─ runWithActor(...) — attributes the write
 │   ├─ handler: Zod parse → duplicate probe → $transaction { consumeSequence, create }
 │   └─ catch → ActionResult failure (Prisma codes mapped in lib/errors.ts)
 └─ revalidatePath("/patients"), revalidatePath("/dashboard")
```

---

## 7. Front-end conventions

- **DataTable** is server-driven: search, sort, page and filters live in the URL, so views are
  shareable and the back button works. Server must allow-list sort keys (SQL injection surface).
- **Forms**: `react-hook-form` + `zodResolver` + the `@/components/ui/form` primitives; submit
  through a server action and render `fieldErrors` back onto the matching inputs.
- **Feedback**: `sonner` toasts for outcomes; inline `Alert` for recoverable states (e.g. the
  duplicate-patient warning offers "Register anyway").
- **Role-awareness in UI**: pages call `context.can("…")` to hide actions, and pass the permission
  list into `AppSidebar` so the navigation only shows reachable modules. "Soon" modules render
  disabled with their phase badge — the roadmap is visible, dead links are not.
- **Formatting**: one module (`lib/format.ts`) owns currency, dates, relative time, age, initials and
  identifier masking; it reads the organisation's locale/currency/timezone.

## Scheduling & queue model (Phase 1)

```
DoctorProfile ──< DoctorSchedule      (weekly template, minutes from midnight)
              ──< ScheduleException   (LEAVE | BLOCK | EXTRA, full-day or window)
              ──< Appointment         (UTC instants + UTC-midnight day key)
Patient       ──< AppointmentSeries   (NONE | DAILY | WEEKLY | BIWEEKLY | MONTHLY)
Appointment   ──1 OpdToken            (per doctor per day sequence)
```

**One slot engine.** `lib/scheduling/slots.ts` is pure: template windows + exceptions + existing
bookings in, `DaySlot[]` out. `lib/scheduling/availability.ts` feeds it from the database for the UI;
`lib/scheduling/booking.ts#assertSlotBookable` feeds it inside the booking transaction. A slot the UI
offers is therefore a slot the server accepts — they cannot drift.

**Time is the boundary, not a library.** Templates store wall-clock minutes; only booking converts to
UTC (`zonedMinutesToUtc`, `Intl`-based). Rendering converts back. No timezone table, no DST arithmetic
in the domain layer, and `appointments.scheduledDate` is a UTC-midnight day key so day sheets and
`@@index([facilityId, scheduledDate])` stay correct.

**Concurrency.** Bookings run through `withBookingTransaction`: `SERIALIZABLE` isolation, 15s timeout
and up to three retries on P2034/P2028. Capacity is re-checked inside the transaction, so the last
opening cannot be sold twice. Series bookings write every occurrence or none.

**Queue state machine.** `WAITING → CALLED → IN_CONSULTATION → COMPLETED`, plus `SKIPPED` (recallable).
Transitions are guarded by status checks in the action layer and mirrored onto the linked appointment,
so the day sheet and the queue never disagree. Token numbers are per doctor per day and allocated
inside the same transaction as check-in, guarded by `@@unique([doctorProfileId, tokenDate, tokenNo])`.

---

## Clinical & inpatient model (Phase 2)

```
Patient ──< Encounter ──< ClinicalNote     (DRAFT → SIGNED; amendments point back)
             │  ├──────< Diagnosis         (PRIMARY/SECONDARY/…, SUSPECTED→CONFIRMED)
             │  ├──────< VitalSigns        (abnormal ranges flagged in the UI layer)
             │  └──────< ClinicalOrder     (ORDERED → IN_PROGRESS/COMPLETED/CANCELLED)
             └─ appointmentId?  (unique — one chart per OPD visit)
             └─ admissionId?    (one chart per stay, re-used by the ward pages)

Ward ──< Bed ──< BedAssignment >── Admission ──< (bedId, wardId = current position)
                    (open row = where the patient is now; closed rows = history)
```

**Two identities per chart.** `Encounter.encounterNo` (`ENC-YYYY-NNNNNN`) is what staff quote on the
phone; the cuid is what URLs carry. Numbers come from `NumberSequence`, allocated inside the writing
transaction so a rolled-back admission does not burn a number into a gap.

**Encounter lifecycle.** `PLANNED → IN_PROGRESS → CLOSED` (plus `CANCELLED`). Opening is idempotent
per appointment (`ensureEncounterInTx` returns `{id, created}`), so a double-click on "Start
consultation" cannot produce two charts. Closing sets `closedAt` once and refuses if any note is
`DRAFT` — the rule lives in `closeEncounterInTx` so the OPD completion path and the manual
close button cannot diverge.

**Note immutability.** A signed note is the legal record. `updateClinicalNote` first re-reads the row
and rejects `SIGNED` with a `CONFLICT`, the UI hides the edit affordance, and the E2E probe asserts the
server refuses even when asked directly. Corrections create a new row with `amendedFromId`.

**The bed is the lock.** Allocation happens inside the admission transaction:

1. `loadAllocatableBed` reads the bed with `SELECT … FOR UPDATE` semantics provided by the
   `SERIALIZABLE` transaction the caller already opened.
2. `assignBed` refuses if `Bed.status !== AVAILABLE`, closes any open assignment for that admission,
   opens the new one, flips the old bed to `CLEANING` and the new one to `OCCUPIED`, and re-points
   `Admission.bedId/wardId`.
3. `releaseBedForAdmission` ends the open assignment, nulls `Admission.bedId`, and sets the bed to
   `CLEANING` — never `AVAILABLE`. Housekeeping (or the bed-board dialog) is the only thing that can
   return it to service.

`BedStatus` therefore means: `AVAILABLE` (usable now), `OCCUPIED` (a live assignment exists),
`CLEANING` (needs housekeeping), `BLOCKED` (out of service), `RESERVED` (held for a booked admission).
`summariseBeds` is a pure function so occupancy maths is unit-testable without a database, and the
smoke test asserts the census agrees with the admissions table.

**Discharge.** `dischargePatient` is a single transaction: it re-checks the admission is still
`ADMITTED`, counts `DRAFT` notes (refusing with the count in the message), writes a `SIGNED`
`DISCHARGE` note on each open encounter, calls `closeEncounterInTx`, stamps
`dischargedAt/dischargeType/dischargeSummary/dischargedBy`, and then releases the bed. A failed
discharge therefore leaves nothing half-written.

**PHI.** Every record view (`/encounters/[id]`, `/ipd/[id]`) logs a `logPhiView(context, …)` audit row
with the patient, entity and path — the same pattern the patient 360 page uses — and mutation actions
log through the audit extension with before/after diffs on the notes they touch.

---

## Diagnostics model (Phase 3)

```
ClinicalOrder (type = LAB) ──< LabOrderItem      one row per analyte, range snapshotted
                          ──1 LabSample          barcoded specimen (SMP-YY-NNNNN)
                          ──? CriticalAlert      raised by a critical result

ClinicalOrder (type = RADIOLOGY) ──1 RadiologyStudy   REQUESTED → SCHEDULED → PERFORMED → REPORTED → VERIFIED
                                     └──? CriticalAlert

LabTest / RadiologyExam  per-organisation catalogue (code unique per org)
```

**Why one order spine.** Every request a clinician makes — a drug, a blood test, an X-ray — is a
`ClinicalOrder`, because that is the list the chart shows and the thing a nurse chases. Each modality
then attaches its own workflow rows. This keeps "what did we order and when" in exactly one place while
letting the lab and the imaging department model their own steps, and it means a new modality added in
Phase 6 (e.g. histopathology) does not need changes to the chart.

**Snapshot, don't join.** `LabOrderItem` copies `testName`, `unit`, `refLow/refHigh`,
`criticalLow/criticalHigh` from the catalogue at order time. A report issued last month must keep the
limits it was interpreted against, even after a lab re-calibrates and edits the catalogue.

**Interpretation is pure.** `lib/diagnostics/results.ts` has no Prisma or date dependency:
`interpretNumericResult` returns `{flag, isCritical, message}` and is unit-tested; the action layer
turns `isCritical` into a `CriticalAlert` inside the same transaction as the result. Text results
(cultures, smears) are flagged by a small known-abnormal vocabulary rather than a numeric range.

**Separation of duties.** `lab:collect`, `lab:result` and `lab:verify` are separate permissions held by
different roles in the seed: the technician collects and runs, the senior/verifier releases. Verification
sets `status = VERIFIED` plus `verifiedAt/verifiedById`; from then on `saveLabResult` returns `CONFLICT`,
which the E2E probe asserts directly over HTTP.

**Imaging status machine.** `REQUESTED → SCHEDULED → PERFORMED → REPORTED → VERIFIED`, with
`CANCELLED` reachable until anything is verified. Signing (`sign: true` on the report action) sets
`VERIFIED` and completes the parent order; saving a draft sets `REPORTED` and leaves the order in
progress, so the worklist still shows it.

**PHI.** `/lab/[id]` and `/radiology/[id]` log a `logPhiView` audit row like the other chart views, and
`LabSample`, `LabOrderItem`, `RadiologyStudy` and `CriticalAlert` are all in the audit extension's
model list, so every state change is diffed into `AuditLog` (Decimal and Date values are normalised to
strings so a clinical mutation can never fail on serialising an audit payload).

---

## Pharmacy and blood bank model (Phase 4)

```
Drug            per-organisation formulary (code unique per org, schedule, GST, controlled flag)
  └──< DrugBatch        the only thing that holds stock: batchNo + expiry + quantity + MRP
        └──< StockMovement   append-only ledger: OPENING | RECEIPT | ISSUE | RETURN | ADJUSTMENT | DISPOSAL

Prescription (RX-YY-NNNNN) ──< PrescriptionItem   snapshots drugName/strength/form, tracks dispensedQuantity
                            └──< Dispense (DSP-YY-NNNNN) ──< DispenseItem  batch + qty + MRP + amount + chargeStatus

BloodDonor (DON-YY-NNNNN) ──< BloodUnit (BU-YY-NNNNN)  hiv/hbv/hcv/vdrl/malaria + expiry + status
TransfusionRequest (BR-YY-NNNNN) ──< CrossMatch ──> BloodUnit   ABO-checked, PENDING→COMPATIBLE→RELEASED
```

**The shelf is derived, the ledger is the truth.** `DrugBatch.quantity` is a cache of the newest
`StockMovement.balanceAfter`, and both are written in the same `$transaction`. Nothing — not a receipt,
not a return, not a stock take — updates a balance without appending a movement. `scripts/pharmacy-test.ts`
asserts the invariant batch-by-batch, so a drift is a failing test rather than a stock-out discovered at
the counter. The same rule caught a seed that lowered two batches to the reorder level behind the ledger's
back; the seed now writes that as an `ADJUSTMENT`.

**Allocation is a pure function.** `lib/pharmacy/stock.ts` has no Prisma or clock dependency:
`planAllocation(batches, requested, now)` filters expired/empty batches, sorts by expiry then batch number,
fills greedily and reports a `shortfall` instead of inventing stock. The dispense dialog renders that plan
as the default selection, and `dispensePrescription` re-reads the batch inside the write transaction — the
plan is advice, the server is the check. Expiry bucketing (`expired | critical | warning | ok`) is the same
function for pharmacy (90-day window) and blood (7-day window).

**Statuses are derived where possible.** A prescription's status is computed from its lines
(`summarisePrescription`), not stored independently, so "partially dispensed" cannot disagree with the
quantities. The dispense row keeps the money (`mrp`, `amount`, `chargeStatus = PENDING`) so Phase 5 can
raise an invoice without re-reading the formulary, which may since have been re-priced.

**Blood safety is a gate, not a warning.** `requireIssuableUnit` (pure) demands `AVAILABLE`/`RESERVED`,
an unexpired bag and five `NEGATIVE` serology results; `isAboCompatible` applies the RBC donor→recipient
matrix for cells and the inverted rule for plasma/cryo (with an Rh-conservative default for negative
recipients). The action layer runs both before writing: a reactive screening flips the unit to `DISCARDED`
in the same action, `crossmatchUnit` refuses an incompatible or unscreened unit, and `releaseBloodUnit`
requires a `COMPATIBLE` crossmatch plus `bloodbank:issue` — a permission the blood bank officer holds and
the requesting doctor does not.

**PHI.** `/pharmacy/[id]` and `/blood-bank/[id]` log `logPhiView`; all eleven new models are in the audit
extension's model list, so stock receipts, dispenses, returns, screenings and crossmatches are diffed into
`AuditLog` with actor attribution.

---

## Critical-care model (Phase 6)

```
EmergencyVisit (ER-YY-NNNNN)   patient, bay (Bed in an EMERGENCY ward), encounter
   WAITING ──triage──> TRIAGED ──start──> IN_TREATMENT / OBSERVATION
                     └──disposition──> DISPOSED (ADMITTED | DISCHARGED | TRANSFERRED |
                                       DECEASED | LEFT_AGAINST_ADVICE)
                     └──left unseen──> LEFT_WITHOUT_BEING_SEEN
   the bay goes to CLEANING on either exit; a patient never has two live attendances

Admission ──< CriticalCareStay   ICU | HDU | CCU | NICU | PICU, bed, dailyCharge
                   └──< IcuObservation   vitals + neuro (GCS parts and total) + ventilation

OperationTheatre ──< SurgicalCase (OT-YY-NNNNN)   planned window, team, urgency, status
                          ├── PreOpChecklist  (consent + PAC gate the start)
                          ├── IntraOpRecord   (note + counts gate the completion)
                          └── PostOpRecord    (Aldrete, destination, handover)

PrescriptionItem ──< MedicationAdministration   @@unique([prescriptionItemId, scheduledAt])
        DUE ──> GIVEN | HELD | REFUSED | MISSED   (controlled drugs need another witness)

Admission ──< IntakeOutputEntry (INTAKE | OUTPUT, shift, 24 h correction window)
Ward ──< ShiftHandover (DRAFT ──> ACKNOWLEDGED, author ≠ acknowledger)
```

**The rules live in one pure module.** `lib/criticalcare/rules.ts` holds triage ranking and targets,
`earlyWarningScore` (NEWS-style, with the red-flag rule), `gcsTotal`/`gcsSeverity`,
`theatreConflicts`/`theatreUtilisation`/`isCaseLate`, `fluidBalance`, `summariseMar`/`dueSoon`,
`shiftForHour`, and the MAR frequency tables including `1-0-1`-style slot notation. Actions and pages
call those functions; nothing re-implements the arithmetic in a component, and `test:criticalcare`
exercises the same functions the screens do.

**Beds are held by three different kinds of record**, which is why occupancy is derived rather than
assumed: an inpatient holds a bed through an open `BedAssignment`, an emergency patient through
`EmergencyVisit.bayId`, and a critical-care patient through `CriticalCareStay.bedId`. Every writer
moves a freed bed to `CLEANING`; only `reopenBed` (housekeeping) or an explicit ward-board action
returns it to `AVAILABLE`, and the smoke test asserts that no bed is occupied by a discharged patient
across all three kinds.

**Charges, hospitals first.** The ER consultation comes from the `ER-CONSULT` tariff at registration,
the ICU bed from `CriticalCareStay.dailyCharge` per night, and a procedure from the case's
`procedureCode` at completion — each inside the transaction that produced the clinical event, each
keyed to its source (`er:<visitId>`, `icu:<stayId>:<date>`, `ot:<caseId>`) so a retry cannot bill twice.

**RBAC on the critical path.** Registration is front desk + clinical (`emergency:register`), triage is
clinical (`emergency:triage` — a receptionist is refused), ICU management is `icu:manage` (nurse,
hospital admin), scheduling is `ot:schedule`, and running a case is `ot:manage` (surgeons and admins,
not nurses). Nursing charts are gated by `nursing:record` and handovers by `nursing:handover`.

---

## Revenue-cycle model (Phase 5)

```
ServiceTariff          per-organisation price list (code unique per org, category, GST, HSN)
ServiceCharge          one row per thing that happened: sourceType + sourceId + amount + status
                       UNBILLED ──> INVOICED ──> (CANCELLED on void, back to UNBILLED)

Invoice (INV-YYYY-NNNNNN) ──< InvoiceItem   description, qty, rate, discount, tax, lineTotal
   │                            ▲
   │                            └── ServiceCharge.invoiceItemId (so a void can undo the link)
   ├──< PaymentAllocation >── Payment (PAY-YY-NNNNNN)   amount, method, isAdvance, unappliedAmount
   ├──< InsuranceClaim (CLM-YY-NNNNN) >── InsurancePolicy
   └──< PackageEnrollment >── Package
Refund (REF-YY-NNNNN)   REQUESTED ──> APPROVED | REJECTED ──> PROCESSED
```

**Charges are written where the care happens.** `lib/billing/charges.ts` is called *inside* the
existing clinical transactions (`startConsultation`, `createLabOrder`, `createRadiologyOrder`,
`dispensePrescription`, `createAdmission`, `dischargePatient`), never from a screen. Each charge
carries the id of the row that caused it, and `createCharge` returns the existing row when that
source has already been billed, which is what makes the hooks safe to retry. A charge of zero is not
written at all, so a free follow-up or an unpriced bed does not clutter the ledger.

**The invoice never computes money from the request.** `createInvoice` re-reads the charges it was
given and runs `invoiceTotals` over them: gross per line, line discount capped at the line, GST on the
discounted amount, invoice-level discount **after** tax (that is what the credit note is issued
against), then a single half-up round to the rupee with the difference stored as `roundOff`. Amounts
are paise integers inside `round2`; nothing is rounded twice. The UI displays these numbers but the
server ignores whatever the browser sent.

**Status is a projection.** `refreshInvoiceStatus` runs after every money movement and derives
`paidAmount` from the `PaymentAllocation` sums, `balance = total − paid − insuranceAmount` (floored at
zero) and the status from `invoiceStatusFrom`. That is why a processed refund *reopens* an invoice
without a second write path: the allocation shrinks, the sum shrinks, the projection changes.

**Advances are money without a bill.** A `Payment` with `isAdvance` and `unappliedAmount` holds the
cash; `applyAdvance` moves part of it onto an invoice through the ordinary allocation row and
decrements `unappliedAmount`. `recordPayment` refuses to over-tender rather than letting a negative
balance appear, and the admission deposit is simply an advance created inside `createAdmission`.

**Insurance moves the liability, not the cash.** An approved claim writes its approved amount to
`Invoice.insuranceAmount`, which reduces the patient's balance; the settlement is then tracked on the
claim (`approvedAmount`, `settledAmount`, `tdsAmount`). No synthetic payment row is invented, so the
day-close cash figures stay honest.

**Approvals are permissions, not screens.** `applyDiscount` calls `requiresDiscountApproval` and then
checks `billing:approve`; `decideRefund` is behind the same permission, so the officer who raised a
refund cannot approve it. The E2E probe asserts both refusals by HTTP, not by reading the UI.

**PHI and audit.** Invoices and claims name a patient, so `/billing/[id]` and `/insurance/[id]` call
`logPhiView`, and all eleven new models are in the audit extension's model list — invoices, payments,
refunds, claims, tariffs and packages are diffed into `AuditLog` with actor attribution.

---

## Operations & supply model (Phase 7)

```
StoreItem ──< StoreStock >── StoreLocation          on-hand per store, written only by the ledger
    │              ▲
    │              └── StoreMovement   type + quantity + balanceAfter + reference (append-only)
    │
    ├──< PurchaseRequisitionLine >── PurchaseRequisition (PR-YY-NNNNN)
    │            DRAFT ──> SUBMITTED ──> APPROVED | REJECTED ──> ORDERED
    ├──< PurchaseOrderLine >── PurchaseOrder (PO-YY-NNNNN)  ← requisitionId is unique
    │            DRAFT ──> PENDING_APPROVAL ──> APPROVED ──> PARTIALLY_RECEIVED ──> RECEIVED
    └──< GoodsReceiptLine >── GoodsReceipt (GRN-YY-NNNNN)   POSTED ──> REVERSED

HousekeepingTask (HK-YY-NNNNN)  bedId?/wardId?  PENDING ─> IN_PROGRESS ─> DONE ─> VERIFIED
Asset ──< MaintenanceRequest (MR-YY-NNNNN)  REPORTED ─> TRIAGED ─> IN_PROGRESS ⇄ ON_HOLD ─> RESOLVED ─> CLOSED
Ambulance ──< AmbulanceTrip (AMB-YY-NNNNN)  REQUESTED ─> DISPATCHED ─> AT_SCENE ─> COMPLETED
```

**The ledger is the only writer.** `lib/actions/inventory.ts` keeps `applyMovement` private: it
upserts the `StoreStock` row, computes the new balance through `balanceAfter` (which floors at zero
and refuses an issue beyond the shelf), and writes the `StoreMovement` in the same transaction. Both
the goods receipt and the ward issue go through it, so there is exactly one place where stock can
change — and `test:operations` re-derives every shelf quantity from its newest movement and fails on
drift.

**Documents are priced, not typed.** `purchaseOrderTotals` computes a line (quantity × price plus
GST) and the order (subtotal + tax + freight); the screens display those numbers and the server
ignores anything else in the request. A requisition becomes an order at most once — enforced by the
`requisitionId` unique index, not just by the check in the action.

**Receipts are the three-way match.** `postGoodsReceipt` refuses a quantity above the outstanding
balance, writes one ledger row per accepted line inside the transaction that increments `receivedQty`
and moves the order to `PARTIALLY_RECEIVED`/`RECEIVED`, and compares the vendor's invoice with the
goods accepted through `threeWayMatch` (tax-inclusive, freight added, ₹1 tolerance). Outside the
tolerance the receipt still posts — the goods are in the building — but the variance is returned.
Reversal is the only correction, and it refuses once the stock has been issued.

**Housekeeping is the bed's door back into service.** `lib/ipd/beds.ts` raises the turnover job inside
`releaseBedForAdmission`, so a discharge always leaves a bed in `CLEANING` with a job behind it; the
duplicate guard returns the job that already exists rather than opening a second. `VERIFY` on a
`DONE` job is the only path that writes `Bed.status = AVAILABLE`, which is why the ward board and the
housekeeping board cannot disagree. `HOUSEKEEPING_SLA_MINUTES` fixes `dueAt` at raise time, so the
breach clock is data, not a colour.

**Maintenance pairs an asset with its fault.** `START` sets `Asset.status = UNDER_MAINTENANCE`,
`RESOLVE` returns it to `IN_SERVICE`, stores `downtimeMinutes` from the two timestamps, and — for a
`PREVENTIVE`/`CALIBRATION` job — stamps `lastServicedAt` and recomputes `nextServiceDue` with
`nextServiceDate`. Reporting an `URGENT` fault on a machine in service takes it `OUT_OF_SERVICE`
immediately, and `raisePreventiveJobs` opens work for anything whose visit has come due, skipping
assets that already have an open preventive job.

**The fleet is a lock per vehicle.** `requestTrip` refuses a vehicle with a live trip
(`REQUESTED|DISPATCHED|AT_SCENE`) or one in the workshop; `DISPATCH` sets it `ON_TRIP`; `COMPLETE`
and `CANCEL` return it to `AVAILABLE` in the same transaction that closes the trip. Completion prices
the run from the tariff master by vehicle class and posts it through `createCharge` with
`sourceType: "AMBULANCE"` and a `amb:<tripId>` source id, so a retry cannot double-bill and the fare
lands on the patient's invoice like any other service.

**PHI.** The operations tables name patients only on trips, which call `logPhiView` like every other
patient-linked screen; the rest carry no clinical detail, and all twenty models are in the audit
extension's model list.

---

## Workforce model (Phase 8)

```
EmployeeProfile (staff code, terms, payroll identity)  ← userId is optional
   ├── Shift (minutes from midnight, night = end < start)
   ├── RosterEntry      one duty per employee per day  (unique employeeId + date)
   ├── AttendanceRecord one row per employee per day   (unique employeeId + date)
   ├── LeaveRequest (LV-YY-NNNNN) ──> LeaveBalance (employee, type, year)
   ├── SalaryStructure (revisions) ──< SalaryStructureLine   EARNING | DEDUCTION | EMPLOYER
   └── Payslip (PSL-YYYY-NNNNN) ──< PayslipLine   ──> PayrollRun (PRL-YYYY-NNNNN)
                                        DRAFT ─> COMPUTED ─> APPROVED ─> PAID
                                                  (CANCELLED while drafted)
```

**The register is not the user table.** `EmployeeProfile` holds the staff code, the terms and the
payroll identity; `User` is an optional link, so a ward attendant who never signs in is still rostered,
marked and paid. The code is unique per organisation and is never reused, and `upsertEmployee` mirrors
the code, designation and department onto the login when there is one, because the sidebar and the
audit trail both read `User.designation`.

**Attendance is derived, not typed.** `markAttendance` converts the punch minutes against the shift
into `workedMinutes` (break deducted), `overtimeMinutes` (only for an overtime-eligible employee) and
`lateMinutes` (against the shift start plus grace). A shift that ends before it starts is a night shift
and its punches roll into the next calendar day. One unique row per employee per day means the second
mark is an update, not a second record.

**Pay is the month minus the loss of pay.** `attendanceSummary` rolls the month into present, half,
absent, leave, off, holiday and on-duty days; payroll then takes `payableDays = daysInMonth − lopDays`,
where an absence costs a day and a half-day costs half a day. An unmarked day is paid — the roster, not
the punches, is the contract — and the choice is visible in the numbers the payroll screen shows.

**Statutory money is a pure function.** `lib/hr/rules.ts` computes PF (12% of basic, capped at
₹15,000), ESI (0.75% below ₹21,000), Delhi's professional tax slabs, and new-regime income tax with the
₹75,000 standard deduction, the §87A rebate and the 4% cess, then divides the annual figure by twelve
for TDS. Each is rounded once, half-up, at the line boundary. Nothing on a payslip can be typed over.

**Leave touches two ledgers.** `applyLeave` counts the days with `leaveDaysCount`, which skips the
employee's weekly off and the facility's holidays, refuses an overlap with another pending or approved
request, and checks a paid type against `LeaveBalance` (auto-provisioning it from the type's quota).
`decideLeave` consumes the balance *and* writes the `LEAVE` (or `ABSENT`, for an unpaid type) attendance
rows in the same transaction, so payroll never has to interpret a request. Nobody decides their own
leave — the action compares the request's employee with the caller's staff record and refuses.

**A structure is a revision, a payslip is a freeze.** `upsertSalaryStructure` closes the previous
structure the day before the new one starts rather than editing it, so `processPayroll` can select the
structure in force at the period end and every historical payslip stays reproducible. Approval
finalises the run's payslips; after that recomputation is refused (`CONFLICT`), approval needs
`payroll:approve`, and payment only moves an approved run. `computePayslip` prorates every earning line
before the statutory deductions are computed on the prorated wage, which is why a month with loss of pay
withholds less rather than more.

**PHI.** The workforce tables carry no clinical data; they are in the audit extension's model list, and
salary figures are treated as sensitive permissions (`payroll:read`, `hr:manage`, `hr:leave`).

---

## Analytics, notifications & portal model (Phase 9)

```
ClinicalOrder / ServiceCharge / Payment / Invoice   ─┐
Admission · Bed · Appointment · LabOrderItem · Study ├─> lib/queries/analytics.ts ─> charts + KPIs
StoreStock · Payslip                                ─┘

lib/reports/catalog.ts   (one declaration per report)
        ├── /reports             table preview + date range
        └── GET /api/reports/:key CSV (report:export, audited)

Notification (userId, type, title, body, link, entity, entityId, readAt)
        ├── topbar bell        getNotificationSummary(session)
        ├── /notifications     staff inbox
        └── /portal/notifications  patient inbox

Patient.userId @unique ──> User      (a login that owns exactly one chart)
        └── /portal/*   every query starts at Patient.userId = session.userId
```

**Analytics are computed, not stored.** `lib/queries/analytics.ts` reads the ledgers directly and
`lib/analytics/rules.ts` owns the arithmetic — ratios, growth, occupancy, month bucketing, turnaround
averages and the 90th percentile. Because the same functions feed the chart and the CSV, a figure
cannot mean one thing on screen and another in the export. Empty months are zero rather than absent: a
gap in a revenue line is a fact worth seeing.

**The report catalogue is a single declaration.** A `ReportDefinition` carries its key, title,
permission and columns, so the `/reports` table, the CSV writer and the test all agree by construction.
Adding a report is one entry, and it is immediately permission-checked, exportable and audited.

**CSV is written for spreadsheets, not for looks.** Money is a bare number with two decimals (no
symbol, no thousands separators), dates are ISO so sorting survives, and `csvCell` defuses formula
injection while leaving real negative numbers alone. Exports are a route handler rather than a server
action so the browser's own download machinery carries multi-thousand-row files.

**A notification is a private message written in the causing transaction.** `emitNotification`,
`emitForRole` and `emitQuietly` live in `lib/notifications/writer.ts` — deliberately not `"use server"`,
so domain actions can `await emitQuietly(...)` with their own `tx`. Queries are scoped by `userId`
only; there is no facility-wide inbox, and the read/unread actions can only touch the caller's rows.
A critical result notifies both the ordering clinician and every active nurse.

**The portal starts from the session.** `getPortalPatient(context)` resolves the chart by
`Patient.userId`, and every portal query takes that id — never one from the URL. A foreign invoice id
returns `notFound()` rather than a distinct "forbidden", because a 403 would confirm the record exists.
Only `VERIFIED` lab items and studies with `reportedAt` are visible; a draft value is not a result.

**Integrations are declared, then derived.** `lib/integrations/registry.ts` lists each channel with the
environment variables it needs; status is computed from presence, and the page never renders a value.

**PHI.** The export route is the only bulk egress in the system, which is why it needs a second
permission (`report:export`) and writes an audit row. Portal screens read one patient's data through
`logPhiView` like every other patient screen, and `Notification` carries no clinical detail — only a
title, a short body and a link the reader is already entitled to follow.

---

## Observations, BMI & growth (Phase 9.1)

```
VitalSigns (per encounter or admission)
   temperatureC · pulse · respRate · systolic · diastolic · spo2 · painScore · randomGlucose
   weightKg · heightCm          ← asked at every visit, not when someone remembers
        │
        └── lib/clinical/vitals.ts (pure)
               bmi · bmiBand · bsaMosteller · meanArterialPressure
               toVitalsPoints · lastWeight · lastHeight · weightChange · growthVelocity
                    ├── VitalsQuickStats   the line a doctor reads first
                    ├── VitalsTrend        weight & BMI · blood pressure
                    └── the observation table's BMI column
```

**BMI is derived, never stored.** A stored BMI would be a third source of truth that silently disagrees
the moment a weight is corrected; the number is computed from the two measurements on the way out.

**The bands are Indian.** Overweight starts at 23 and obesity at 25 (ICMR/WHO Asia-Pacific). The
American 25/30 thresholds would call a material part of this population normal, so the label on screen
says which bands it used.

**A child's BMI is plotted, not interpreted.** Paediatric BMI is read against age-and-sex percentile
curves; rather than invent them, the chart shows the trend and the growth velocity (kg/month, cm/year)
and states that the band does not apply under 18. A missing height is carried forward from the last
measurement (`lastHeight`), so the trend does not break on a visit where only the weight was taken.

**Clinical value that follows from it:** a 5% weight loss over a window is surfaced on the patient's
card, BSA (Mosteller) — the number chemotherapy is dosed on — is one glance away, and mean arterial
pressure flags below 65.
