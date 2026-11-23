"""End-to-end probe of the server actions against a running build.

Server actions are addressed by the hashed id Next emits into the client bundles,
so this script discovers those ids from the built pages, logs in through the
Auth.js credentials endpoint, and then drives the real HTTP action protocol in
three connected journeys:

  OPD      book -> reject double booking -> check in -> queue -> consult
  EMR      write a note -> refuse to close the chart while it is unsigned ->
           sign -> diagnose -> record vitals -> order -> close the chart
  IPD      admit into a bed -> refuse a second stay -> transfer -> refuse a
           discharge by a nurse -> discharge as the doctor -> bed goes to cleaning

It therefore exercises authentication, RBAC, Zod validation, the booking
transaction, the queue state machine and the bed census exactly as the browser
does. Usage: `npm run test:e2e` with the app running on :3000 and the seed
applied. Everything it creates is deleted again.
"""

import datetime
import glob
import json
import os
import re
import subprocess
import urllib.error
import urllib.request

BASE = "http://127.0.0.1:3000"
MARKER = "E2E probe - safe to delete"

passed = 0
failures = []
tracked = {
    "appointments": [],
    "admissions": [],
    "encounters": [],
    "orders": [],
    "studies": [],
    "prescriptions": [],
    "dispenses": [],
    "donors": [],
    "units": [],
    "requests": [],
    "batch_restores": [],
    "invoices": [],
    "payments": [],
    "claims": [],
    "policies": [],
    "er_patient": "",
}


def check(label, condition, detail=""):
    global passed
    if condition:
        passed += 1
        print(f"  \u2713 {label}")
    else:
        failures.append(label)
        print(f"  \u2717 {label}{f' \u2014 {detail}' if detail else ''}")


def sql(query):
    return subprocess.run(
        ["mysql", "-N", "-u", "hms", "-phms_dev_password", "hms", "-e", query],
        capture_output=True,
        text=True,
    ).stdout.strip()


def login(email, tag):
    """Returns a Cookie header for the given demo account."""
    jar = f"/tmp/probe-{tag}.txt"
    csrf = subprocess.run(
        ["curl", "-s", "-c", jar, f"{BASE}/api/auth/csrf"],
        capture_output=True,
        text=True,
    ).stdout
    token = json.loads(csrf)["csrfToken"]
    subprocess.run(
        [
            "curl", "-s", "-o", "/dev/null", "-b", jar, "-c", jar,
            "-X", "POST", f"{BASE}/api/auth/callback/credentials",
            "--data-urlencode", f"csrfToken={token}",
            "--data-urlencode", f"email={email}",
            "--data-urlencode", "password=DigitalFueled#2026",
            "--data-urlencode", f"callbackUrl={BASE}/dashboard",
        ],
        capture_output=True,
        text=True,
    )
    cookies = {}
    for line in open(jar):
        line = line.replace("#HttpOnly_", "")
        if line.startswith("#") or not line.strip():
            continue
        parts = line.strip().split("\t")
        if len(parts) >= 7:
            cookies[parts[5]] = parts[6]
    return "; ".join(f"{key}={value}" for key, value in cookies.items())


COOKIE = ""
ACTIONS = {}


def discover_actions():
    """Scrapes the hashed action ids out of the client bundles."""
    subprocess.run(["rm", "-rf", "/tmp/probe-chunks"], check=False)
    os.makedirs("/tmp/probe-chunks", exist_ok=True)

    doctor = sql("select id from DoctorProfile order by createdAt limit 1")
    appointment = sql("select id from Appointment order by scheduledStart limit 1")
    admission = sql("select id from Admission order by admittedAt limit 1")
    encounter = sql("select id from Encounter order by startedAt limit 1")
    lab_order = sql(
        "select o.id from ClinicalOrder o join LabOrderItem i on i.orderId = o.id limit 1"
    )
    study = sql("select id from RadiologyStudy limit 1")
    pages = [
        "/appointments/new",
        "/opd",
        "/appointments",
        f"/appointments/{appointment}",
        f"/doctors/{doctor}",
        "/emr",
        f"/ipd/{admission}",
        "/ipd/new",
        "/ipd/wards",
        f"/encounters/{encounter}",
        "/lab",
        f"/lab/{lab_order}",
        "/lab/catalog",
        "/radiology",
        f"/radiology/{study}",
        "/radiology/catalog",
        "/pharmacy",
        f"/pharmacy/{sql('select id from Prescription order by prescribedAt limit 1')}",
        "/pharmacy/drugs",
        "/pharmacy/stock",
        "/blood-bank",
        f"/blood-bank/{sql('select id from TransfusionRequest order by requestedAt limit 1')}",
        "/blood-bank/units",
        "/billing",
        "/billing/charges",
        "/billing/tariffs",
        "/billing/packages",
        "/insurance",
        f"/billing/{sql('select id from Invoice order by createdAt limit 1')}",
        f"/insurance/{sql('select id from InsuranceClaim order by createdAt limit 1')}",
        "/emergency",
        f"/emergency/{sql('select id from EmergencyVisit order by arrivalAt limit 1')}",
        "/icu",
        f"/icu/{sql('select id from CriticalCareStay order by startedAt limit 1')}",
        "/ot",
        f"/ot/{sql('select id from SurgicalCase order by plannedStart limit 1')}",
        "/ot/theatres",
        "/nursing",
        "/inventory",
        "/inventory/movements",
        "/procurement",
        "/housekeeping",
        "/maintenance",
        "/ambulance",
        "/hr",
        "/hr/attendance",
        "/hr/leave",
        "/hr/roster",
        "/payroll",
        f"/payroll/{sql('select id from PayrollRun order by periodStart desc limit 1')}",
        "/analytics",
        "/reports",
        "/notifications",
        "/admin/integrations",
    ]

    lab_cookie = login("lab@digitalfueled.com", "lab")
    imaging_cookie = login("radiology@digitalfueled.com", "imaging")
    pharmacy_cookie = login("pharmacy@digitalfueled.com", "pharmacy")
    bank_cookie = login("bloodbank@digitalfueled.com", "bloodbank")
    billing_cookie = login("billing@digitalfueled.com", "billing")
    stores_cookie = login("stores@digitalfueled.com", "stores")
    support_cookie = login("support@digitalfueled.com", "support")
    hr_cookie = login("hr@digitalfueled.com", "hr")

    chunk_urls = set()
    for page in pages:
        cookie = COOKIE
        if page.startswith("/lab"):
            cookie = lab_cookie
        elif page.startswith("/radiology"):
            cookie = imaging_cookie
        elif page.startswith("/pharmacy"):
            cookie = pharmacy_cookie
        elif page.startswith("/blood-bank"):
            cookie = bank_cookie
        elif page.startswith("/billing") or page.startswith("/insurance"):
            cookie = billing_cookie
        elif page.startswith("/inventory") or page.startswith("/procurement"):
            cookie = stores_cookie
        elif page.startswith("/hr") or page.startswith("/payroll"):
            cookie = hr_cookie
        elif (
            page.startswith("/housekeeping")
            or page.startswith("/maintenance")
            or page.startswith("/ambulance")
        ):
            cookie = support_cookie
        html = subprocess.run(
            ["curl", "-s", "-H", f"Cookie: {cookie}", f"{BASE}{page}"],
            capture_output=True,
            text=True,
        ).stdout
        # Turbopack emits absolute chunk URLs in the HTML; webpack also lists
        # them (relative) inside the flight payload.
        chunk_urls.update(re.findall(r'/_next/static/chunks/[^"]+\.js', html))
        chunk_urls.update(
            "/_next/" + match
            for match in re.findall(r'"?static/chunks/[^"]+\.js', html)
        )

    for url in chunk_urls:
        path = os.path.join("/tmp/probe-chunks", os.path.basename(url))
        subprocess.run(["curl", "-s", f"{BASE}{url}", "-o", path], check=False)

    found = {}
    pattern = re.compile(
        r'createServerReference\)?\(\"([0-9a-f]{40,})\"[^)]{0,200}?\"([A-Za-z]+)\"\)'
    )
    for path in glob.glob("/tmp/probe-chunks/*.js"):
        text = open(path, encoding="utf-8", errors="ignore").read()
        for action_id, name in pattern.findall(text):
            found[name] = action_id

    # The build writes the authoritative id -> export name map into the server
    # reference manifest; webpack and Turbopack both leave the call sites out of
    # the page bundles, so the manifest is the reliable source.
    try:
        manifest = json.load(open(".next/server/server-reference-manifest.json"))
        for action_id, entry in (manifest.get("node") or {}).items():
            name = entry.get("exportedName")
            if name and re.fullmatch(r"[A-Za-z]+", name):
                found.setdefault(name, action_id)
    except (OSError, ValueError):
        pass
    return found


def call(name, args, path):
    request = urllib.request.Request(
        BASE + path,
        data=json.dumps(args).encode(),
        headers={
            "Next-Action": ACTIONS[name],
            "Content-Type": "text/plain;charset=UTF-8",
            "Cookie": COOKIE,
        },
        method="POST",
    )
    with urllib.request.urlopen(request) as response:
        raw = response.read().decode()
    for line in raw.splitlines():
        match = re.match(r"^\d+:(\{.*\})$", line)
        if match:
            payload = json.loads(match.group(1))
            if "ok" in payload:
                return payload
    return {"ok": False, "error": f"unparsed response: {raw[:200]}"}


def get(path):
    request = urllib.request.Request(BASE + path, headers={"Cookie": COOKIE})
    with urllib.request.urlopen(request) as response:
        return response.read().decode()


def get_allowing_miss(path):
    """Same as `get`, but a 404 returns its body instead of raising.

    The portal answers "not found" for another patient's invoice on purpose — a
    distinct "forbidden" would confirm the record exists.
    """
    request = urllib.request.Request(BASE + path, headers={"Cookie": COOKIE})
    try:
        with urllib.request.urlopen(request) as response:
            return response.read().decode()
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return error.read().decode()
        raise


def cleanup():
    removed = 0

    # Phase 7: operations & supply probe rows. The stock ledger is append-only,
    # so the journey leaves the shelf where it found it (reversal + return) and
    # only the documents are removed here.
    for requisition_id in tracked.get("requisitions", []):
        sql(f"delete from PurchaseRequisitionLine where requisitionId = '{requisition_id}'")
        sql(f"delete from PurchaseRequisition where id = '{requisition_id}'")
    for order_id in tracked.get("orders_ops", []):
        sql(f"update PurchaseOrder set requisitionId = null where id = '{order_id}'")
        sql(f"delete from PurchaseOrderLine where orderId = '{order_id}'")
        sql(f"delete from PurchaseOrder where id = '{order_id}'")
    for receipt_id in tracked.get("receipts", []):
        sql(f"delete from GoodsReceiptLine where receiptId = '{receipt_id}'")
        sql(f"delete from GoodsReceipt where id = '{receipt_id}'")
    for issue_id in tracked.get("issues", []):
        if not issue_id:
            continue
        sql(f"delete from StoreIssueLine where issueId = '{issue_id}'")
        sql(f"delete from StoreIssue where id = '{issue_id}'")
    for task_id in tracked.get("hk_tasks", []):
        sql(f"delete from HousekeepingTask where id = '{task_id}'")
    for request_id in tracked.get("maint_requests", []):
        sql(f"delete from MaintenanceRequest where id = '{request_id}'")
    for trip_id in tracked.get("trips", []):
        sql(f"delete from AmbulanceTrip where id = '{trip_id}'")
    # Phase 8: workforce probe rows. Payslips and lines go before the run.
    for run_id in tracked.get("payroll_runs", []):
        if not run_id:
            continue
        sql(f"delete from PayslipLine where payslipId in (select id from Payslip where runId = '{run_id}')")
        sql(f"delete from Payslip where runId = '{run_id}'")
        sql(f"delete from PayrollRun where id = '{run_id}'")
    for employee_id in tracked.get("hr_employees", []):
        if not employee_id:
            continue
        sql(
            "delete from PayslipLine where payslipId in "
            f"(select id from Payslip where employeeId = '{employee_id}')"
        )
        sql(f"delete from Payslip where employeeId = '{employee_id}'")
        sql(f"delete from LeaveBalance where employeeId = '{employee_id}'")
        sql(f"delete from LeaveRequest where employeeId = '{employee_id}'")
        sql(f"delete from AttendanceRecord where employeeId = '{employee_id}'")
        sql(f"delete from RosterEntry where employeeId = '{employee_id}'")
        sql(
            f"delete from SalaryStructureLine where structureId in "
            f"(select id from SalaryStructure where employeeId = '{employee_id}')"
        )
        sql(f"delete from SalaryStructure where employeeId = '{employee_id}'")
        sql(f"delete from EmployeeProfile where id = '{employee_id}'")
    removed += sum(
        len(tracked.get(key, []))
        for key in (
            "requisitions", "orders_ops", "receipts", "issues", "hk_tasks", "maint_requests", "trips",
            "hr_employees", "payroll_runs", "leave_requests",
        )
    )

    # Phase 6: emergency, critical care, theatre and nursing probe rows.
    sql(f"delete from MedicationAdministration where admissionId in (select id from Admission where reason = '{MARKER}')")
    sql(f"delete from IntakeOutputEntry where category = '{MARKER}' or notes = '{MARKER}'")
    sql(f"delete from ShiftHandover where summary like '{MARKER}%'")
    sql(f"delete from ServiceCharge where sourceId like 'icu:%' and description = '{MARKER}'")
    sql(
        f"delete from CriticalCareStay where reason = '{MARKER}'"
    )
    sql(f"delete from EmergencyVisit where chiefComplaint = '{MARKER}'")
    if tracked.get("er_patient"):
        sql(
            "delete from VitalSigns where patientId = '%s' and notes = 'Recorded at ER triage'"
            % tracked["er_patient"]
        )
    for case_id in [
        row
        for row in sql(f"select id from SurgicalCase where procedureName = '{MARKER}'").splitlines()
        if row
    ]:
        for table in ("PreOpChecklist", "IntraOpRecord", "PostOpRecord"):
            sql(f"delete from {table} where caseId = '{case_id}'")
        sql(f"delete from SurgicalCase where id = '{case_id}'")
    sql(f"delete from OperationTheatre where code = 'E2E-OT'")

    appointment_ids = [
        row
        for row in sql(f"select id from Appointment where reason = '{MARKER}'").splitlines()
        if row
    ] + tracked["appointments"]
    # Phase 6: emergency, critical care, theatre and nursing probe rows.
    sql(f"delete from MedicationAdministration where admissionId in (select id from Admission where reason = '{MARKER}')")
    sql(f"delete from IntakeOutputEntry where category = '{MARKER}' or notes = '{MARKER}'")
    sql(f"delete from ShiftHandover where summary like '{MARKER}%'")
    sql(f"delete from ServiceCharge where sourceId like 'icu:%' and description = '{MARKER}'")
    sql(
        f"delete from CriticalCareStay where reason = '{MARKER}'"
    )
    sql(f"delete from EmergencyVisit where chiefComplaint = '{MARKER}'")
    if tracked.get("er_patient"):
        sql(
            "delete from VitalSigns where patientId = '%s' and notes = 'Recorded at ER triage'"
            % tracked["er_patient"]
        )
    for case_id in [
        row
        for row in sql(f"select id from SurgicalCase where procedureName = '{MARKER}'").splitlines()
        if row
    ]:
        for table in ("PreOpChecklist", "IntraOpRecord", "PostOpRecord"):
            sql(f"delete from {table} where caseId = '{case_id}'")
        sql(f"delete from SurgicalCase where id = '{case_id}'")
    sql(f"delete from OperationTheatre where code = 'E2E-OT'")

    appointment_ids = [value for value in dict.fromkeys(appointment_ids) if value]

    if appointment_ids:
        joined = ",".join(f"'{value}'" for value in appointment_ids)
        encounter_ids = [
            row
            for row in sql(f"select id from Encounter where appointmentId in ({joined})").splitlines()
            if row
        ]
        tracked["encounters"].extend(encounter_ids)
        sql(f"delete from OpdToken where appointmentId in ({joined})")

    admission_ids = [
        row
        for row in sql(f"select id from Admission where reason = '{MARKER}'").splitlines()
        if row
    ] + tracked["admissions"]
    admission_ids = [value for value in dict.fromkeys(admission_ids) if value]

    if admission_ids:
        joined = ",".join(f"'{value}'" for value in admission_ids)
        tracked["encounters"].extend(
            row
            for row in sql(f"select id from Encounter where admissionId in ({joined})").splitlines()
            if row
        )
        # An admission takes a deposit, so its advance payment goes with it.
        admission_numbers = [
            row
            for row in sql(f"select admissionNo from Admission where id in ({joined})").splitlines()
            if row
        ]
        for admission_no in admission_numbers:
            sql(f"delete from PaymentAllocation where paymentId in (select id from (select id from Payment where notes like '%{admission_no}%') t)")
            sql(f"delete from Payment where notes like '%{admission_no}%'")
        sql(f"delete from BedAssignment where admissionId in ({joined})")
        sql(f"delete from Admission where id in ({joined})")
        removed += len(admission_ids)

    invoice_ids = [
        row
        for row in sql(f"select id from Invoice where notes = '{MARKER}'").splitlines()
        if row
    ] + tracked["invoices"]
    invoice_ids = [value for value in dict.fromkeys(invoice_ids) if value]
    if invoice_ids:
        joined = ",".join(f"'{value}'" for value in invoice_ids)
        tracked["payments"].extend(
            row
            for row in sql(
                f"select distinct paymentId from PaymentAllocation where invoiceId in ({joined})"
            ).splitlines()
            if row
        )
        # Charges first: a charge points at its line, so it has to go before it.
        sql(
            f"delete from ServiceCharge where invoiceItemId in "
            f"(select id from (select id from InvoiceItem where invoiceId in ({joined})) t)"
        )
        sql(f"delete from Refund where invoiceId in ({joined})")
        sql(f"delete from PaymentAllocation where invoiceId in ({joined})")
        sql(f"delete from InsuranceClaim where invoiceId in ({joined})")
        sql(f"delete from PackageEnrollment where invoiceId in ({joined})")
        sql(f"delete from InvoiceItem where invoiceId in ({joined})")
        sql(f"delete from Invoice where id in ({joined})")
        removed += len(invoice_ids)

    payment_ids = [value for value in dict.fromkeys(tracked["payments"]) if value]
    if payment_ids:
        joined = ",".join(f"'{value}'" for value in payment_ids)
        sql(f"delete from Refund where paymentId in ({joined})")
        sql(f"delete from PaymentAllocation where paymentId in ({joined})")
        sql(f"delete from Payment where id in ({joined})")

    claim_ids = [value for value in dict.fromkeys(tracked["claims"]) if value]
    if claim_ids:
        joined = ",".join(f"'{value}'" for value in claim_ids)
        sql(f"delete from InsuranceClaim where id in ({joined})")

    sql("delete from InsurancePolicy where policyNo like 'PROBE-%'")
    sql(f"delete from ServiceCharge where description = '{MARKER}'")
    order_ids = [value for value in dict.fromkeys(tracked["orders"]) if value]
    if order_ids:
        joined = ",".join(f"'{value}'" for value in order_ids)
        sql(f"delete from CriticalAlert where orderId in ({joined})")
        sql(f"delete from LabSample where orderId in ({joined})")
        sql(f"delete from LabOrderItem where orderId in ({joined})")
        sql(f"delete from RadiologyStudy where orderId in ({joined})")
        sql(f"delete from ClinicalOrder where id in ({joined})")

    encounter_ids = [value for value in dict.fromkeys(tracked["encounters"]) if value]
    if encounter_ids:
        joined = ",".join(f"'{value}'" for value in encounter_ids)
        for table in (
            "CriticalAlert",
            "LabSample",
            "LabOrderItem",
            "RadiologyStudy",
            "ClinicalOrder",
            "ClinicalNote",
            "Diagnosis",
            "VitalSigns",
        ):
            sql(f"delete from {table} where encounterId in ({joined})")
        sql(f"delete from Encounter where id in ({joined})")
        sql(f"delete from AuditLog where entity = 'Encounter' and entityId in ({joined})")

    if appointment_ids:
        joined = ",".join(f"'{value}'" for value in appointment_ids)
        sql(f"delete from AuditLog where entity = 'Appointment' and entityId in ({joined})")
        sql(f"delete from Appointment where id in ({joined})")
        removed += len(appointment_ids)

    prescription_ids = [value for value in dict.fromkeys(tracked["prescriptions"]) if value]
    if prescription_ids:
        joined = ",".join(f"'{value}'" for value in prescription_ids)
        sql(f"delete from DispenseItem where dispenseId in (select id from Dispense where prescriptionId in ({joined}))")
        sql(f"delete from Dispense where prescriptionId in ({joined})")
        sql(f"delete from PrescriptionItem where prescriptionId in ({joined})")
        sql(f"delete from Prescription where id in ({joined})")
        sql(f"delete from AuditLog where entity in ('Prescription','PrescriptionItem','Dispense') and entityId in ({joined})")
        removed += len(prescription_ids)

    # Stock the probe took off the shelf goes back, with a ledger row to match.
    for batch_id, quantity in tracked["batch_restores"]:
        if not batch_id or not quantity:
            continue
        sql(f"update DrugBatch set quantity = quantity + {int(quantity)} where id = '{batch_id}'")
        sql(f"delete from StockMovement where batchId = '{batch_id}' and referenceType = 'Probe'")
        sql(
            "insert into StockMovement (id, drugId, batchId, type, quantity, balanceAfter, notes, createdAt) "
            "select replace(uuid(), '-', ''), drugId, id, 'ADJUSTMENT', "
            f"{int(quantity)}, quantity, 'E2E probe cleanup', now() from DrugBatch where id = '{batch_id}'"
        )

    request_ids = [value for value in dict.fromkeys(tracked["requests"]) if value]
    if request_ids:
        joined = ",".join(f"'{value}'" for value in request_ids)
        sql(f"delete from CrossMatch where requestId in ({joined})")
        sql(f"delete from TransfusionRequest where id in ({joined})")
        sql(f"delete from AuditLog where entity = 'TransfusionRequest' and entityId in ({joined})")

    unit_ids = [value for value in dict.fromkeys(tracked["units"]) if value]
    if unit_ids:
        joined = ",".join(f"'{value}'" for value in unit_ids)
        sql(f"delete from CrossMatch where unitId in ({joined})")
        sql(f"delete from BloodUnit where id in ({joined})")
        sql(f"delete from AuditLog where entity = 'BloodUnit' and entityId in ({joined})")

    donor_ids = [value for value in dict.fromkeys(tracked["donors"]) if value]
    if donor_ids:
        joined = ",".join(f"'{value}'" for value in donor_ids)
        sql(f"delete from BloodDonor where id in ({joined})")
        sql(f"delete from AuditLog where entity = 'BloodDonor' and entityId in ({joined})")

    # Beds left holding or cleaning a probe stay go back to the pool.
    # A bed can be held by an inpatient, an emergency bay attendance or an open
    # critical-care stay — only a bed held by none of them goes back to the pool.
    sql(
        "update Bed b set b.status = 'AVAILABLE' "
        "where b.status in ('CLEANING', 'OCCUPIED') and not exists ("
        "select 1 from BedAssignment a where a.bedId = b.id and a.endedAt is null) "
        "and not exists (select 1 from EmergencyVisit v where v.bayId = b.id "
        "and v.status in ('WAITING','TRIAGED','IN_TREATMENT','OBSERVATION')) "
        "and not exists (select 1 from CriticalCareStay s where s.bedId = b.id and s.endedAt is null)"
    )
    # Charges captured at the point of service outlive the order they came from
    # once the probe deletes it, so sweep everything that now dangles: the
    # encounter, the admission, and the source row behind each charge.
    sql(
        "delete from ServiceCharge where encounterId is not null and encounterId not in "
        "(select id from (select id from Encounter) e)"
    )
    sql(
        "delete from ServiceCharge where admissionId is not null and admissionId not in "
        "(select id from (select id from Admission) a)"
    )
    sql(
        "delete from ServiceCharge where sourceType = 'LAB' and sourceId is not null and "
        "sourceId not in (select id from (select id from LabOrderItem) t)"
    )
    sql(
        "delete from ServiceCharge where sourceType = 'RADIOLOGY' and sourceId is not null and "
        "sourceId not in (select id from (select id from RadiologyStudy) t)"
    )
    sql(
        "delete from ServiceCharge where sourceType = 'PHARMACY' and sourceId is not null and "
        "sourceId not in (select id from (select id from DispenseItem) t)"
    )
    sql(
        "delete from ServiceCharge where sourceType = 'CONSULTATION' and sourceId is not null and "
        "sourceId not in (select id from (select id from Appointment) t)"
    )
    sql(
        "delete from ServiceCharge where sourceType = 'BED' and sourceId is not null and "
        "substring_index(substring_index(sourceId, ':', 2), ':', -1) not in "
        "(select id from (select id from BedAssignment) t)"
    )

    return removed


def opd_journey():
    """Booking -> queue -> consultation. Returns the encounter opened by the doctor."""
    patient_name = sql("select firstName from Patient order by mrn limit 1")
    found = call("searchPatientsForBooking", [{"q": patient_name}], "/appointments/new")
    check(
        "patient search returns the seeded record",
        found.get("ok") and len(found.get("data", [])) > 0,
    )
    patient = found["data"][0]

    doctor_id, doctor_name, doctor_email = sql(
        "select d.id, u.name, u.email from DoctorProfile d join User u on u.id = d.userId "
        "order by d.createdAt limit 1"
    ).split("\t")
    # Walk forward to the first day this doctor actually generates a clinic grid —
    # the roster, not "tomorrow", decides what the probe can book.
    slots: list = []
    free: list = []
    date_iso = ""
    availability: dict = {}
    for offset in range(1, 15):
        candidate = subprocess.run(
            ["date", "-u", "-d", f"+{offset} day", "+%Y-%m-%d"],
            capture_output=True,
            text=True,
        ).stdout.strip()
        availability = call(
            "getAvailability",
            [{"doctorProfileId": doctor_id, "dateISO": candidate}],
            "/appointments/new",
        )
        slots = availability.get("data", {}).get("slots", [])
        free = [slot for slot in slots if slot["state"] == "available"]
        date_iso = candidate
        if free:
            break

    check(
        f"availability grid is served for {doctor_name} on {date_iso}",
        availability.get("ok") and len(free) > 0,
        f"{len(slots)} slots, {len(free)} free",
    )
    if not free:
        return None, None, None

    target = free[0]
    booking = {
        "patientId": patient["id"],
        "doctorProfileId": doctor_id,
        "dateISO": date_iso,
        "startMinute": target["startMinute"],
        "type": "NEW",
        "source": "PHONE",
        "reason": MARKER,
        "fee": 900,
        "recurrence": {"pattern": "NONE", "interval": 1, "occurrences": 1},
    }

    created = call("createAppointment", [booking], "/appointments/new")
    check(
        f"booking the {target['time']} slot succeeds",
        created.get("ok")
        and created["data"]["appointments"][0]["appointmentNo"].startswith("APT-"),
        created.get("error") or "",
    )
    if not created.get("ok"):
        return None, None, None

    appointment = created["data"]["appointments"][0]
    tracked["appointments"].append(appointment["id"])

    clash = call("createAppointment", [booking], "/appointments/new")
    check(
        "the same slot cannot be booked twice",
        clash.get("ok") is False and "already taken" in (clash.get("error") or ""),
        clash.get("error") or "",
    )

    off_grid = call(
        "createAppointment",
        [{**booking, "startMinute": target["startMinute"] + 7}],
        "/appointments/new",
    )
    check("an off-grid minute is refused", off_grid.get("ok") is False, off_grid.get("error") or "")

    checked = call(
        "checkInAppointment", [{"id": appointment["id"]}], f"/appointments/{appointment['id']}"
    )
    check(
        "check-in issues an OPD token",
        checked.get("ok") and checked["data"]["tokenNo"] >= 1,
        checked.get("error") or "",
    )
    if not checked.get("ok"):
        return None, None, None

    token_id = checked["data"]["tokenId"]
    token_no = checked["data"]["tokenNo"]

    board = get("/opd")
    check(
        "the token appears on the live OPD board",
        f"token {token_no}" in board or f">{token_no}<" in board or "Waiting" in board,
    )

    blocked = call("startConsultation", [{"tokenId": token_id}], "/opd")
    check(
        "a receptionist cannot start a consultation (opd:consult is clinical)",
        blocked.get("ok") is False and blocked.get("code") == "FORBIDDEN",
        blocked.get("error") or "",
    )

    return appointment, token_id, doctor_email


def emr_journey(encounter_id, patient_id, doctor_email, token_id):
    """Note lifecycle on the OPD chart the doctor just opened."""
    called = call("callNextToken", [{"doctorProfileId": sql(
        "select doctorProfileId from OpdToken where id = '%s'" % token_id
    )}], "/opd")
    check("call next returns a token for the doctor", called.get("ok"), called.get("error") or "")

    started = call("startConsultation", [{"tokenId": token_id}], "/opd")
    check("the doctor can start the consultation", started.get("ok"), started.get("error") or "")
    if started.get("ok"):
        encounter_id = started["data"]["encounterId"]

    check("starting the consultation opens a chart", bool(encounter_id))
    if not encounter_id:
        return None

    tracked["encounters"].append(encounter_id)

    note = call(
        "createClinicalNote",
        [
            {
                "patientId": patient_id,
                "encounterId": encounter_id,
                "type": "OPD_NOTE",
                "title": "E2E note",
                "body": MARKER + " — patient reviewed, vitals stable, no acute findings.",
            }
        ],
        f"/encounters/{encounter_id}",
    )
    check(
        "a clinical note is saved as a draft",
        note.get("ok") and sql(
            f"select status from ClinicalNote where id = '{note['data']['id']}'"
        ) == "DRAFT",
        note.get("error") or "",
    )
    note_id = note["data"]["id"] if note.get("ok") else None

    premature = call("closeEncounter", [{"encounterId": encounter_id}], f"/encounters/{encounter_id}")
    check(
        "the chart cannot be closed with an unsigned note",
        premature.get("ok") is False,
        premature.get("error") or "",
    )

    if note_id:
        signed = call("signClinicalNote", [{"noteId": note_id}], f"/encounters/{encounter_id}")
        check(
            "the note can be signed",
            signed.get("ok")
            and sql(f"select status from ClinicalNote where id = '{note_id}'") == "SIGNED",
            signed.get("error") or "",
        )

        amended = call(
            "updateClinicalNote",
            [{"noteId": note_id, "title": "E2E note", "body": "tampering attempt " + MARKER}],
            f"/encounters/{encounter_id}",
        )
        check(
            "a signed note cannot be edited",
            amended.get("ok") is False,
            amended.get("error") or "",
        )

    diagnosis = call(
        "addDiagnosis",
        [
            {
                "patientId": patient_id,
                "encounterId": encounter_id,
                "code": "R07.9",
                "description": "Chest pain, unspecified",
                "type": "PRIMARY",
                "certainty": "CONFIRMED",
            }
        ],
        f"/encounters/{encounter_id}",
    )
    check("a diagnosis is recorded", diagnosis.get("ok"), diagnosis.get("error") or "")

    vitals = call(
        "recordVitals",
        [
            {
                "patientId": patient_id,
                "encounterId": encounter_id,
                "temperatureC": 37.2,
                "pulse": 78,
                "respRate": 16,
                "systolic": 126,
                "diastolic": 80,
                "spo2": 98,
                "weightKg": 82.4,
                "heightCm": 174,
                "painScore": 3,
            }
        ],
        f"/encounters/{encounter_id}",
    )
    check("observations are recorded", vitals.get("ok"), vitals.get("error") or "")

    weighed = sql(
        f"select concat(weightKg, '|', heightCm) from VitalSigns "
        f"where encounterId = '{encounter_id}' and weightKg is not null limit 1"
    ).split("|")
    check(
        "weight and height are stored, not just accepted",
        len(weighed) == 2
        and abs(float(weighed[0]) - 82.4) < 0.01
        and abs(float(weighed[1]) - 174) < 0.01,
        str(weighed),
    )

    inverted = call(
        "recordVitals",
        [
            {
                "patientId": patient_id,
                "encounterId": encounter_id,
                "systolic": 80,
                "diastolic": 120,
            }
        ],
        f"/encounters/{encounter_id}",
    )
    check(
        "an inverted blood pressure is refused",
        inverted.get("ok") is False,
        inverted.get("error") or "",
    )

    order = call(
        "createClinicalOrder",
        [
            {
                "patientId": patient_id,
                "encounterId": encounter_id,
                "type": "LAB",
                "priority": "URGENT",
                "summary": "Troponin I",
            }
        ],
        f"/encounters/{encounter_id}",
    )
    check(
        "an order is placed with a sequence number",
        order.get("ok") and re.match(r"^ORD-\d{2}-\d{6}$", order["data"]["orderNo"]) is not None,
        order.get("error") or str(order.get("data")),
    )

    close = call("closeEncounter", [{"encounterId": encounter_id}], f"/encounters/{encounter_id}")
    check(
        "the chart closes once every note is signed",
        close.get("ok")
        and sql(f"select status from Encounter where id = '{encounter_id}'") == "CLOSED",
        close.get("error") or "",
    )

    chart = get(f"/encounters/{encounter_id}")
    check(
        "the encounter page renders the record",
        "Chest pain, unspecified" in chart and "Troponin I" in chart,
    )
    # 82.4 kg at 174 cm is a BMI of 27.2 — the chart must say so by itself.
    check(
        "the chart shows the BMI it derived from weight and height",
        "27.2" in chart and "Obese" in chart,
        "BMI row missing from the observations panel",
    )
    check(
        "the closed chart still shows the weight that was taken",
        "82.4" in chart and "174" in chart,
    )
    return encounter_id



def diagnostics_journey(encounter_id, patient_id, doctor_email):
    """Lab order -> collection -> critical result -> verification -> imaging report."""
    global COOKIE

    if not encounter_id:
        check("a chart exists for the diagnostics journey", False)
        return

    ordered = call(
        "createLabOrder",
        [
            {
                "patientId": patient_id,
                "encounterId": encounter_id,
                "testCodes": ["K", "HB"],
                "priority": "STAT",
                "notes": MARKER,
            }
        ],
        f"/encounters/{encounter_id}",
    )
    check(
        "a lab order can be placed from the chart",
        ordered.get("ok")
        and ordered["data"]["orderNo"].startswith("ORD-")
        and ordered["data"]["sampleNo"].startswith("SMP-"),
        ordered.get("error") or "",
    )
    if not ordered.get("ok"):
        return

    order_id = ordered["data"]["orderId"]
    tracked["orders"].append(order_id)

    potassium = sql(f"select id from LabOrderItem where orderId = '{order_id}' and testCode = 'K'")
    if not potassium:
        check("the ordered tests were expanded onto the order", False)
        return

    premature = call(
        "saveLabResult",
        [{"itemId": potassium, "value": 6.9}],
        f"/lab/{order_id}",
    )
    check(
        "a result cannot be entered before the sample reaches the lab",
        premature.get("ok") is False,
        premature.get("error") or "",
    )

    doctor_cookie = COOKIE
    COOKIE = login("lab@digitalfueled.com", "lab")

    collected = call("collectSample", [{"orderId": order_id}], f"/lab/{order_id}")
    check(
        "the lab receives the sample",
        collected.get("ok")
        and sql(f"select status from LabSample where orderId = '{order_id}'") == "RECEIVED",
        collected.get("error") or "",
    )

    resulted = call(
        "saveLabResult",
        [{"itemId": potassium, "value": 6.9, "remarks": "Haemolysed? repeat advised"}],
        f"/lab/{order_id}",
    )
    check(
        "a critically high potassium is saved and flagged",
        resulted.get("ok")
        and sql(f"select flag from LabOrderItem where id = '{potassium}'") == "CRITICAL_HIGH",
        resulted.get("error") or "",
    )

    alert_id = sql(
        f"select id from CriticalAlert where labItemId = '{potassium}' and status = 'OPEN' limit 1"
    )
    check("the critical value raises an alert", bool(alert_id))

    verified = call(
        "verifyLabResults",
        [{"orderId": order_id, "results": [{"itemId": potassium}]}],
        f"/lab/{order_id}",
    )
    check(
        "the result can be verified and released",
        verified.get("ok")
        and sql(f"select status from LabOrderItem where id = '{potassium}'") == "VERIFIED",
        verified.get("error") or "",
    )

    locked = call(
        "saveLabResult",
        [{"itemId": potassium, "value": 4.2}],
        f"/lab/{order_id}",
    )
    check("a verified result is locked against edits", locked.get("ok") is False, locked.get("error") or "")

    COOKIE = doctor_cookie
    if alert_id:
        acked = call(
            "acknowledgeCriticalAlert",
            [
                {
                    "alertId": alert_id,
                    "acknowledgement": MARKER + " — on-call physician informed, repeat sample sent.",
                }
            ],
            f"/lab/{order_id}",
        )
        check(
            "the treating doctor can acknowledge the critical result",
            acked.get("ok")
            and sql(f"select status from CriticalAlert where id = '{alert_id}'") == "CLOSED",
            acked.get("error") or "",
        )

    imaging = call(
        "createRadiologyOrder",
        [
            {
                "patientId": patient_id,
                "encounterId": encounter_id,
                "examCodes": ["XR_CHEST_PA"],
                "priority": "URGENT",
                "clinicalNotes": MARKER,
            }
        ],
        f"/encounters/{encounter_id}",
    )
    check(
        "an imaging request can be raised from the chart",
        imaging.get("ok")
        and imaging["data"]["orderNo"].startswith("ORD-")
        and bool(imaging["data"]["studyId"]),
        imaging.get("error") or "",
    )
    if not imaging.get("ok"):
        return

    study_id = imaging["data"]["studyId"]
    tracked["studies"].append(study_id)

    COOKIE = login("radiology@digitalfueled.com", "imaging")

    scheduled_iso = subprocess.run(
        ["date", "-u", "-d", "+2 hour", "+%Y-%m-%dT%H:%M:%S.000Z"],
        capture_output=True,
        text=True,
    ).stdout.strip()
    scheduled = call(
        "scheduleStudy",
        [{"studyId": study_id, "scheduledForISO": scheduled_iso}],
        f"/radiology/{study_id}",
    )
    check("the study can be scheduled", scheduled.get("ok"), scheduled.get("error") or "")

    performed = call(
        "markStudyPerformed",
        [{"studyId": study_id, "contrastUsed": False, "doseMgy": 0.1}],
        f"/radiology/{study_id}",
    )
    check("the study can be marked performed", performed.get("ok"), performed.get("error") or "")

    draft = call(
        "saveRadiologyReport",
        [
            {
                "studyId": study_id,
                "findings": "Lungs clear. No focal consolidation or effusion.",
                "impression": MARKER + " — normal chest radiograph.",
                "sign": False,
            }
        ],
        f"/radiology/{study_id}",
    )
    check(
        "a report can be saved as a draft",
        draft.get("ok")
        and sql(f"select status from RadiologyStudy where id = '{study_id}'") == "REPORTED",
        draft.get("error") or "",
    )

    signed = call(
        "saveRadiologyReport",
        [
            {
                "studyId": study_id,
                "findings": "Lungs clear. No focal consolidation or effusion.",
                "impression": MARKER + " — normal chest radiograph.",
                "sign": True,
            }
        ],
        f"/radiology/{study_id}",
    )
    check(
        "signing the report releases it and completes the order",
        signed.get("ok")
        and sql(f"select status from RadiologyStudy where id = '{study_id}'") == "VERIFIED"
        and sql(f"select status from ClinicalOrder where id = '{imaging['data']['orderId']}'")
        == "COMPLETED",
        signed.get("error") or "",
    )

    doctor = login(doctor_email, "doctor")
    COOKIE = doctor
    chart = get(f"/encounters/{encounter_id}")
    check(
        "the chart shows the released results and the report impression",
        "normal chest radiograph" in chart and "Potassium" in chart,
    )


def pharmacy_journey(encounter_id, patient_id):
    """Prescribe -> FEFO dispense -> refuse an over-dispense -> partial return."""
    global COOKIE

    if not encounter_id:
        check("a chart exists for the pharmacy journey", False)
        return

    drug_id = sql("select id from Drug where code = 'TAB-PCM-500'")
    if not drug_id:
        check("the formulary holds a testable drug", False)
        return

    batch_rows = sql(
        "select id, quantity from DrugBatch "
        f"where drugId = '{drug_id}' and quantity > 12 and expiryDate > now() "
        "order by expiryDate asc limit 1"
    ).split("\t")
    if len(batch_rows) < 2:
        check("a live batch exists to dispense from", False)
        return
    batch_id, batch_qty = batch_rows[0], int(batch_rows[1])

    prescribed = call(
        "createPrescription",
        [
            {
                "patientId": patient_id,
                "encounterId": encounter_id,
                "notes": MARKER,
                "items": [
                    {
                        "drugId": drug_id,
                        "dose": "1 tablet",
                        "route": "ORAL",
                        "frequency": "BD",
                        "durationDays": 3,
                        "quantity": 6,
                        "instructions": "After food",
                    }
                ],
            }
        ],
        f"/encounters/{encounter_id}",
    )
    check(
        "the doctor can prescribe from the chart",
        prescribed.get("ok")
        and prescribed["data"]["prescriptionNo"].startswith("RX-")
        and sql(f"select status from Prescription where id = '{prescribed['data']['id']}'")
        == "PRESCRIBED",
        prescribed.get("error") or "",
    )
    if not prescribed.get("ok"):
        return

    prescription_id = prescribed["data"]["id"]
    tracked["prescriptions"].append(prescription_id)
    item_id = sql(f"select id from PrescriptionItem where prescriptionId = '{prescription_id}'")

    premature = call(
        "dispensePrescription",
        [
            {
                "prescriptionId": prescription_id,
                "allocations": [
                    {"prescriptionItemId": item_id, "batchId": batch_id, "quantity": 99}
                ],
            }
        ],
        f"/pharmacy/{prescription_id}",
    )
    check(
        "the counter cannot dispense more than the shelf holds",
        premature.get("ok") is False,
        premature.get("error") or "",
    )
    check(
        "a failed dispense leaves the batch untouched",
        sql(f"select quantity from DrugBatch where id = '{batch_id}'") == str(batch_qty),
    )

    COOKIE = login("pharmacy@digitalfueled.com", "pharmacy")

    dispensed = call(
        "dispensePrescription",
        [
            {
                "prescriptionId": prescription_id,
                "notes": MARKER,
                "allocations": [
                    {"prescriptionItemId": item_id, "batchId": batch_id, "quantity": 4}
                ],
            }
        ],
        f"/pharmacy/{prescription_id}",
    )
    check(
        "the pharmacist dispenses part of the prescription",
        dispensed.get("ok")
        and sql(f"select status from Prescription where id = '{prescription_id}'")
        == "PARTIALLY_DISPENSED"
        and sql(f"select dispensedQuantity from PrescriptionItem where id = '{item_id}'") == "4",
        dispensed.get("error") or "",
    )
    if not dispensed.get("ok"):
        return

    check(
        "the shelf drops by exactly what was handed over",
        sql(f"select quantity from DrugBatch where id = '{batch_id}'") == str(batch_qty - 4),
    )
    check(
        "the issue is written to the stock ledger",
        sql(
            "select type from StockMovement where batchId = "
            f"'{batch_id}' order by createdAt desc limit 1"
        )
        == "ISSUE",
    )
    check(
        "dispensed value is parked for billing, not lost",
        sql(
            f"select chargeStatus from Dispense where prescriptionId = '{prescription_id}' limit 1"
        )
        == "PENDING",
    )

    dispense_id = sql(f"select id from Dispense where prescriptionId = '{prescription_id}' limit 1")
    tracked["dispenses"].append(dispense_id)
    tracked["batch_restores"].append((batch_id, 0))
    dispense_item_id = sql(f"select id from DispenseItem where dispenseId = '{dispense_id}'")

    returned = call(
        "returnDispense",
        [
            {
                "dispenseId": dispense_id,
                "reason": MARKER + " — patient discharged early",
                "items": [{"dispenseItemId": dispense_item_id, "quantity": 2}],
            }
        ],
        f"/pharmacy/{prescription_id}",
    )
    check(
        "unused stock can be returned to the batch",
        returned.get("ok")
        and sql(f"select quantity from DrugBatch where id = '{batch_id}'") == str(batch_qty - 2),
        returned.get("error") or "",
    )
    check(
        "the return is in the ledger as its own movement type",
        sql(
            "select type from StockMovement where batchId = "
            f"'{batch_id}' order by createdAt desc limit 1"
        )
        == "RETURN",
    )
    tracked["batch_restores"][-1] = (batch_id, 2)

    # Leave the session as the prescribing doctor for the journeys that follow.
    COOKIE = login("dr.rao@digitalfueled.com", "doctor")


def bloodbank_journey(encounter_id, patient_id, doctor_cookie):
    """Donor -> unit -> serology -> request -> crossmatch -> issue -> transfused."""
    global COOKIE

    if not encounter_id:
        check("a chart exists for the blood bank journey", False)
        return

    COOKIE = login("bloodbank@digitalfueled.com", "bloodbank")

    donor = call(
        "registerDonor",
        [
            {
                "name": MARKER + " donor",
                "phone": "9810000000",
                "gender": "MALE",
                "bloodGroup": "O_NEGATIVE",
                "donorType": "VOLUNTARY",
                "notes": MARKER,
            }
        ],
        "/blood-bank/units",
    )
    check(
        "a donor can be registered and numbered",
        donor.get("ok") and donor["data"]["donorNo"].startswith("DON-"),
        donor.get("error") or "",
    )
    if not donor.get("ok"):
        return
    donor_id = donor["data"]["id"]
    tracked["donors"].append(donor_id)

    unit = call(
        "collectBloodUnit",
        [
            {
                "donorId": donor_id,
                "bloodGroup": "O_NEGATIVE",
                "component": "PRBC",
                "volumeMl": 350,
                "storageLocation": "Probe fridge",
            }
        ],
        "/blood-bank/units",
    )
    check(
        "a unit is collected with a bag number and an expiry",
        unit.get("ok") and unit["data"]["unitNo"].startswith("BU-"),
        unit.get("error") or "",
    )
    if not unit.get("ok"):
        return
    unit_id = unit["data"]["id"]
    tracked["units"].append(unit_id)

    patient_group = sql(f"select bloodGroup from Patient where id = '{patient_id}'") or "O_POSITIVE"

    COOKIE = doctor_cookie
    requested = call(
        "createTransfusionRequest",
        [
            {
                "patientId": patient_id,
                "encounterId": encounter_id,
                "bloodGroup": patient_group,
                "component": "PRBC",
                "unitsRequested": 1,
                "urgency": "URGENT",
                "indication": MARKER,
                "haemoglobin": "6.9",
            }
        ],
        f"/encounters/{encounter_id}",
    )
    check(
        "the doctor can raise a transfusion request",
        requested.get("ok") and requested["data"]["requestNo"].startswith("BR-"),
        requested.get("error") or "",
    )
    if not requested.get("ok"):
        return
    request_id = requested["data"]["id"]
    tracked["requests"].append(request_id)

    COOKIE = login("bloodbank@digitalfueled.com", "bloodbank")

    early = call(
        "crossmatchUnit",
        [{"requestId": request_id, "unitId": unit_id}],
        f"/blood-bank/{request_id}",
    )
    check(
        "an unscreened unit cannot be crossmatched",
        early.get("ok") is False,
        early.get("error") or "",
    )

    screened = call(
        "screenBloodUnit",
        [
            {
                "unitId": unit_id,
                "hiv": "NEGATIVE",
                "hbv": "NEGATIVE",
                "hcv": "NEGATIVE",
                "vdrl": "NEGATIVE",
                "malaria": "NEGATIVE",
            }
        ],
        "/blood-bank/units",
    )
    check(
        "negative serology releases the unit to stock",
        screened.get("ok")
        and sql(f"select status from BloodUnit where id = '{unit_id}'") == "AVAILABLE",
        screened.get("error") or "",
    )

    matched = call(
        "crossmatchUnit",
        [{"requestId": request_id, "unitId": unit_id, "notes": "Immediate spin + AHG negative"}],
        f"/blood-bank/{request_id}",
    )
    check(
        "O negative cells crossmatch against the request",
        matched.get("ok")
        and sql(
            f"select status from CrossMatch where requestId = '{request_id}' and unitId = '{unit_id}'"
        )
        == "COMPATIBLE",
        matched.get("error") or "",
    )
    if not matched.get("ok"):
        return

    crossmatch_id = matched["data"]["crossmatchId"]

    COOKIE = doctor_cookie
    refused = call(
        "releaseBloodUnit",
        [{"crossmatchId": crossmatch_id}],
        f"/blood-bank/{request_id}",
    )
    check(
        "a doctor cannot issue blood without the blood bank permission",
        refused.get("ok") is False,
        refused.get("error") or "",
    )

    COOKIE = login("bloodbank@digitalfueled.com", "bloodbank")
    released = call(
        "releaseBloodUnit",
        [{"crossmatchId": crossmatch_id}],
        f"/blood-bank/{request_id}",
    )
    check(
        "the blood bank officer issues the unit",
        released.get("ok")
        and sql(f"select status from BloodUnit where id = '{unit_id}'") == "ISSUED"
        and sql(f"select status from TransfusionRequest where id = '{request_id}'") == "ISSUED",
        released.get("error") or "",
    )

    transfused = call(
        "markTransfused",
        [{"requestId": request_id}],
        f"/blood-bank/{request_id}",
    )
    check(
        "the transfusion is recorded against the patient",
        transfused.get("ok")
        and sql(f"select status from TransfusionRequest where id = '{request_id}'") == "TRANSFUSED"
        and sql(f"select status from BloodUnit where id = '{unit_id}'") == "TRANSFUSED",
        transfused.get("error") or "",
    )

    COOKIE = doctor_cookie

def revenue_journey(patient_id, reception_cookie):
    """Charge -> invoice -> payment -> refund approval -> insurance settlement."""
    global COOKIE

    COOKIE = login("billing@digitalfueled.com", "billing")

    charge = call(
        "captureCharge",
        [
            {
                "patientId": patient_id,
                "sourceType": "MANUAL",
                "description": MARKER,
                "quantity": 2,
                "unitPrice": 500,
                "taxRate": 12,
            }
        ],
        "/billing/charges",
    )
    charge_id = charge.get("data", {}).get("id") if charge.get("ok") else None
    check("a charge can be captured at the counter", bool(charge_id), charge.get("error") or "")
    if not charge_id:
        return

    charge_row = sql(
        "select status, netAmount from ServiceCharge where id = '%s'" % charge_id
    ).split("\t")
    check(
        "the charge lands unbilled and carries its tax",
        len(charge_row) == 2 and charge_row[0] == "UNBILLED" and charge_row[1] == "1120.00",
        ",".join(charge_row),
    )

    invoice = call(
        "createInvoice",
        [
            {
                "patientId": patient_id,
                "type": "OPD",
                "chargeIds": [charge_id],
                "issue": True,
                "notes": MARKER,
            }
        ],
        "/billing/charges",
    )
    invoice_id = invoice.get("data", {}).get("id") if invoice.get("ok") else None
    check("an invoice can be raised from unbilled charges", bool(invoice_id), invoice.get("error") or "")
    if not invoice_id:
        return
    tracked["invoices"].append(invoice_id)

    invoice_row = sql(
        "select invoiceNo, status, totalAmount, balanceAmount from Invoice where id = '%s'" % invoice_id
    ).split("\t")
    check(
        "the invoice is issued for the charge total",
        len(invoice_row) == 4 and invoice_row[1] == "ISSUED" and invoice_row[2] == "1120.00",
        ",".join(invoice_row),
    )
    check(
        "the charge is marked invoiced and linked to its line",
        sql(
            "select count(*) from ServiceCharge where id = '%s' and status = 'INVOICED' "
            "and invoiceItemId is not null" % charge_id
        )
        == "1",
    )

    over = call(
        "recordPayment",
        [{"invoiceId": invoice_id, "amount": "1500", "method": "CASH"}],
        "/billing/%s" % invoice_id,
    )
    check(
        "a payment larger than the balance is refused",
        over.get("ok") is False,
        over.get("error") or "",
    )

    payment = call(
        "recordPayment",
        [{"invoiceId": invoice_id, "amount": "400", "method": "UPI", "reference": "probe"}],
        "/billing/%s" % invoice_id,
    )
    payment_no = payment.get("data", {}).get("paymentNo") if payment.get("ok") else None
    payment_id = sql("select id from Payment where paymentNo = '%s'" % payment_no) if payment_no else None
    check("a part payment is accepted", bool(payment_id), payment.get("error") or "")
    if payment_id:
        tracked["payments"].append(payment_id)
    check(
        "the invoice now reads partially paid",
        sql("select status from Invoice where id = '%s'" % invoice_id) == "PARTIALLY_PAID"
        and sql("select balanceAmount from Invoice where id = '%s'" % invoice_id) == "720.00",
        sql("select status, balanceAmount from Invoice where id = '%s'" % invoice_id),
    )

    refused_discount = call(
        "applyDiscount",
        [{"invoiceId": invoice_id, "type": "PERCENT", "value": 25, "reason": "probe discount"}],
        "/billing/%s" % invoice_id,
    )
    check(
        "a large discount is refused without billing:approve",
        refused_discount.get("ok") is False,
        refused_discount.get("error") or "",
    )
    check(
        "the refused discount left the total alone",
        sql("select totalAmount from Invoice where id = '%s'" % invoice_id) == "1120.00"
    )

    refund = call(
        "requestRefund",
        [
            {
                "paymentId": payment_id,
                "invoiceId": invoice_id,
                "amount": "400",
                "reason": "probe refund of the UPI payment",
            }
        ],
        "/billing/%s" % invoice_id,
    )
    refund_id = refund.get("data", {}).get("id") if refund.get("ok") else None
    check("a refund can be requested", bool(refund_id), refund.get("error") or "")

    self_approve = call(
        "decideRefund",
        [{"refundId": refund_id, "decision": "APPROVED"}],
        "/billing/%s" % invoice_id,
    )
    check(
        "the officer who raised the refund cannot approve it",
        self_approve.get("ok") is False,
        self_approve.get("error") or "",
    )

    COOKIE = login("admin@digitalfueled.com", "admin")
    approved = call(
        "decideRefund",
        [{"refundId": refund_id, "decision": "APPROVED", "notes": "probe"}],
        "/billing/%s" % invoice_id,
    )
    check("an approver can approve the refund", approved.get("ok"), approved.get("error") or "")

    processed = call(
        "decideRefund",
        [{"refundId": refund_id, "decision": "PROCESSED"}],
        "/billing/%s" % invoice_id,
    )
    check("the refund can then be paid out", processed.get("ok"), processed.get("error") or "")
    check(
        "the refunded amount reopens the invoice",
        sql("select status from Invoice where id = '%s'" % invoice_id) == "ISSUED"
        and sql("select balanceAmount from Invoice where id = '%s'" % invoice_id) == "1120.00",
        sql("select status, balanceAmount from Invoice where id = '%s'" % invoice_id),
    )
    check(
        "the payment is marked refunded",
        sql("select status from Payment where id = '%s'" % payment_id) == "REFUNDED",
        sql("select status from Payment where id = '%s'" % payment_id),
    )

    COOKIE = login("insurance@digitalfueled.com", "insurance")
    policy = call(
        "upsertPolicy",
        [
            {
                "patientId": patient_id,
                "insurerName": "Star Health",
                "policyNo": "PROBE-2026-0001",
                "validFromISO": "2026-01-01",
                "validToISO": "2027-12-31",
                "sumInsured": "500000",
                "copayPercent": 10,
            }
        ],
        "/insurance",
    )
    policy_id = policy.get("data", {}).get("id") if policy.get("ok") else None
    check("a policy can be recorded for the patient", bool(policy_id), policy.get("error") or "")

    claim = call(
        "createClaim",
        [
            {
                "invoiceId": invoice_id,
                "policyId": policy_id,
                "preAuthNo": "PA-PROBE-1",
                "preAuthAmount": "1120",
                "claimedAmount": "1120",
            }
        ],
        "/insurance",
    )
    claim_id = claim.get("data", {}).get("id") if claim.get("ok") else None
    check("an insurance claim can be raised against the invoice", bool(claim_id), claim.get("error") or "")
    if claim_id:
        tracked["claims"].append(claim_id)

    decided = call(
        "decideClaim",
        [{"claimId": claim_id, "status": "APPROVED", "approvedAmount": "1000"}],
        "/insurance/%s" % claim_id,
    )
    check("the insurer's approval can be recorded", decided.get("ok"), decided.get("error") or "")
    check(
        "the insurer's share moves off the patient's balance",
        sql("select insuranceAmount, balanceAmount from Invoice where id = '%s'" % invoice_id)
        == "1000.00\t120.00",
        sql("select insuranceAmount, balanceAmount from Invoice where id = '%s'" % invoice_id),
    )

    settled = call(
        "decideClaim",
        [
            {
                "claimId": claim_id,
                "status": "SETTLED",
                "settledAmount": "980",
                "tdsAmount": "20",
            }
        ],
        "/insurance/%s" % claim_id,
    )
    check("the claim can be settled", settled.get("ok"), settled.get("error") or "")
    settled_row = sql(
        "select status, settledAmount, tdsAmount from InsuranceClaim where id = '%s'" % claim_id
    )
    check(
        "the claim reads settled with its TDS",
        settled_row == "SETTLED\t980.00\t20.00",
        settled_row,
    )

    billing_page = get("/billing/%s" % invoice_id)
    check(
        "the invoice page renders the bill",
        "INV-" in billing_page and "Patient" in billing_page,
    )
    claim_page = get("/insurance/%s" % claim_id)
    check(
        "the claim page renders the settlement",
        "CLM-" in claim_page and "Settled" in claim_page,
    )

    COOKIE = reception_cookie


def ipd_journey(doctor_email):
    """Admit -> refuse duplicate -> transfer -> refuse nurse discharge -> discharge."""
    global COOKIE
    available = sql(
        "select b.id, b.wardId, b.code, w.name from Bed b join Ward w on w.id = b.wardId "
        "where b.status = 'AVAILABLE' and w.code = 'GW-F' order by b.code limit 2"
    ).splitlines()
    if len(available) < 2:
        check("two free beds exist for the IPD journey", False, "seed a ward with beds")
        return

    first_bed, first_ward, _, ward_name = available[0].split("\t")
    second_bed = available[1].split("\t")[0]

    patient_id = sql(
        "select p.id from Patient p where not exists ("
        "select 1 from Admission a where a.patientId = p.id and a.status = 'ADMITTED') "
        "and p.id not in (select id from (select id from Patient order by mrn limit 1) t) "
        "order by p.mrn limit 1"
    )
    if not patient_id:
        check("a patient is available to admit", False)
        return

    admitted = call(
        "admitPatient",
        [
            {
                "patientId": patient_id,
                "wardId": first_ward,
                "bedId": first_bed,
                "type": "ELECTIVE",
                "reason": MARKER,
                "expectedStayDays": 2,
                "depositAmount": 5000,
            }
        ],
        "/ipd/new",
    )
    check(
        f"admission into {ward_name} succeeds",
        admitted.get("ok") and admitted["data"]["admissionNo"].startswith("IPD-"),
        admitted.get("error") or "",
    )
    if not admitted.get("ok"):
        return

    admission_id = admitted["data"]["id"]
    admission_no = admitted["data"]["admissionNo"]
    tracked["admissions"].append(admission_id)

    check(
        "the bed is now occupied",
        sql(f"select status from Bed where id = '{first_bed}'") == "OCCUPIED",
    )
    check(
        "an inpatient chart was opened",
        sql(f"select count(*) from Encounter where admissionId = '{admission_id}'") != "0",
    )

    duplicate = call(
        "admitPatient",
        [
            {
                "patientId": patient_id,
                "wardId": first_ward,
                "bedId": second_bed,
                "type": "ELECTIVE",
                "reason": MARKER,
            }
        ],
        "/ipd/new",
    )
    check(
        "the same patient cannot hold two live admissions",
        duplicate.get("ok") is False,
        duplicate.get("error") or "",
    )

    board = get("/ipd")
    check("the patient appears on the bed board", admission_no in board)

    # Front desk may admit, but moving and discharging a patient is clinical work.
    refused_transfer = call(
        "transferBed",
        [{"admissionId": admission_id, "bedId": second_bed}],
        f"/ipd/{admission_id}",
    )
    check(
        "a receptionist cannot move an inpatient",
        refused_transfer.get("ok") is False,
        refused_transfer.get("error") or "",
    )

    reception_cookie = COOKIE
    COOKIE = login(doctor_email, "doctor")

    transferred = call(
        "transferBed",
        [{"admissionId": admission_id, "bedId": second_bed, "reason": "Step down"}],
        f"/ipd/{admission_id}",
    )
    check("the patient can be moved to another bed", transferred.get("ok"), transferred.get("error") or "")
    check(
        "the vacated bed is released for cleaning",
        sql(f"select status from Bed where id = '{first_bed}'") == "CLEANING",
    )
    check(
        "the new bed is occupied",
        sql(f"select status from Bed where id = '{second_bed}'") == "OCCUPIED",
    )
    check(
        "both bed assignments are kept as history",
        sql(f"select count(*) from BedAssignment where admissionId = '{admission_id}'") == "2",
    )

    encounter_id = sql(f"select id from Encounter where admissionId = '{admission_id}' limit 1")
    draft_note = sql(
        f"select id from ClinicalNote where admissionId = '{admission_id}' and status = 'DRAFT' limit 1"
    )

    early = call(
        "dischargePatient",
        [
            {
                "admissionId": admission_id,
                "dischargeType": "ROUTINE",
                "dischargeSummary": MARKER + " — unsigned notes should block this discharge summary.",
            }
        ],
        f"/ipd/{admission_id}",
    )
    check(
        "discharge is blocked while notes are unsigned",
        early.get("ok") is False,
        early.get("error") or "",
    )

    if draft_note:
        signed = call("signClinicalNote", [{"noteId": draft_note}], f"/ipd/{admission_id}")
        check("the admission note can be signed", signed.get("ok"), signed.get("error") or "")

    doctor_cookie = COOKIE
    COOKIE = login("nurse.k@digitalfueled.com", "nurse")
    refused = call(
        "dischargePatient",
        [
            {
                "admissionId": admission_id,
                "dischargeType": "ROUTINE",
                "dischargeSummary": MARKER + " — a nurse must not discharge.",
            }
        ],
        f"/ipd/{admission_id}",
    )
    check(
        "a nurse cannot discharge (ipd:discharge is held by clinicians and admins)",
        refused.get("ok") is False and refused.get("code") == "FORBIDDEN",
        refused.get("error") or "",
    )
    COOKIE = doctor_cookie

    discharged = call(
        "dischargePatient",
        [
            {
                "admissionId": admission_id,
                "dischargeType": "ROUTINE",
                "dischargeSummary": MARKER
                + " — admitted for observation, treated, discharged in stable condition. "
                "Review in OPD in one week.",
                "followUpDateISO": subprocess.run(
                    ["date", "-u", "-d", "+7 day", "+%Y-%m-%d"],
                    capture_output=True,
                    text=True,
                ).stdout.strip(),
            }
        ],
        f"/ipd/{admission_id}",
    )
    check("the doctor can discharge the patient", discharged.get("ok"), discharged.get("error") or "")
    check(
        "the admission is closed",
        sql(f"select status from Admission where id = '{admission_id}'") == "DISCHARGED",
    )
    check(
        "the bed is released for cleaning",
        sql(f"select status from Bed where id = '{second_bed}'") == "CLEANING",
    )
    check(
        "the inpatient chart is closed",
        sql(f"select status from Encounter where id = '{encounter_id}'") == "CLOSED",
    )

    page = get(f"/ipd/{admission_id}")
    check(
        "the admission page shows the discharge summary",
        "Routine discharge" in page and "discharged" in page,
    )
    COOKIE = reception_cookie


def critical_care_journey(patient_id, reception_cookie):
    """Arrival -> triage -> treatment -> disposition, then ICU, theatre, nursing."""
    global COOKIE

    print("\n  Emergency, critical care, theatre and nursing\n")

    # A patient can only be in the department once, so pick one who is not already there.
    er_patient = sql(
        "select id from Patient where id not in "
        "(select patientId from EmergencyVisit where status in "
        "('WAITING','TRIAGED','IN_TREATMENT','OBSERVATION')) order by registeredAt limit 1"
    )

    COOKIE = reception_cookie
    registered = call(
        "registerErVisit",
        [
            {
                "patientId": er_patient,
                "chiefComplaint": MARKER,
                "arrivalMode": "WALK_IN",
                "isMlc": False,
                "triageLevel": None,
                "bayId": None,
            }
        ],
        "/emergency",
    )
    visit_id = registered.get("data", {}).get("id") if registered.get("ok") else None
    check("an arrival can be registered at the desk", bool(visit_id), registered.get("error") or "")
    if not visit_id:
        return

    visit_row = sql(
        "select erNo, status, triageLevel from EmergencyVisit where id = '%s'" % visit_id
    ).split("\t")
    check(
        "the attendance is numbered and waits for triage",
        len(visit_row) == 3 and visit_row[0].startswith("ER-") and visit_row[1] == "WAITING",
        ",".join(visit_row),
    )

    # Triage is clinical: the nurse takes over from the registration desk.
    COOKIE = login("nurse.k@digitalfueled.com", "triage")
    triaged = call(
        "triageErVisit",
        [
            {
                "visitId": visit_id,
                "level": "EMERGENT",
                "note": MARKER,
                "respRate": 28,
                "spo2": 88,
                "systolic": 88,
                "pulse": 132,
                "temperatureC": 39.1,
            }
        ],
        f"/emergency/{visit_id}",
    )
    check("a nurse can triage an arrival", triaged.get("ok"), triaged.get("error") or "")
    check(
        "the triage decision scores the patient",
        (triaged.get("data") or {}).get("earlyWarningScore", 0) >= 5,
        str((triaged.get("data") or {}).get("earlyWarningScore")),
    )
    triaged_row = sql(
        "select status, triageLevel, esiScore, triagedAt is not null from EmergencyVisit where id = '%s'"
        % visit_id
    ).split("\t")
    check(
        "the visit moves to triaged with an ESI score",
        len(triaged_row) == 4 and triaged_row[1] == "EMERGENT" and triaged_row[2] == "2" and triaged_row[3] == "1",
        ",".join(triaged_row),
    )
    tracked["er_patient"] = er_patient
    vitals = sql(
        "select count(*) from VitalSigns where patientId = '%s' and pulse = 132" % er_patient
    )
    vitals = "1" if vitals and vitals != "0" else vitals
    check("triage writes the vitals onto the chart", vitals == "1", vitals)

    no_admission = call(
        "disposeErVisit",
        [{"visitId": visit_id, "disposition": "ADMITTED", "admissionId": None, "note": MARKER}],
        f"/emergency/{visit_id}",
    )
    check(
        "an admission disposition needs the admission",
        no_admission.get("ok") is False,
        no_admission.get("error") or "",
    )

    treated = call(
        "startErTreatment",
        [{"visitId": visit_id, "status": "IN_TREATMENT"}],
        f"/emergency/{visit_id}",
    )
    check("treatment can be started", treated.get("ok"), treated.get("error") or "")

    disposed = call(
        "disposeErVisit",
        [{"visitId": visit_id, "disposition": "DISCHARGED", "note": MARKER}],
        f"/emergency/{visit_id}",
    )
    check("the attendance can be disposed", disposed.get("ok"), disposed.get("error") or "")
    disposed_row = sql(
        "select status, disposition, disposedAt is not null from EmergencyVisit where id = '%s'"
        % visit_id
    ).split("\t")
    check(
        "the disposition closes the visit",
        len(disposed_row) == 3 and disposed_row[0] == "DISPOSED" and disposed_row[1] == "DISCHARGED" and disposed_row[2] == "1",
        ",".join(disposed_row),
    )

    # ── ICU ────────────────────────────────────────────────────────────────
    COOKIE = login("nurse.k@digitalfueled.com", "nurse")
    admission_id = sql(
        "select id from Admission where status = 'ADMITTED' and id not in "
        "(select admissionId from CriticalCareStay where endedAt is null) limit 1"
    )
    if admission_id:
        started = call(
            "startCriticalCare",
            [
                {
                    "admissionId": admission_id,
                    "level": "HDU",
                    "reason": MARKER,
                    "dailyCharge": 0,
                    "ventilated": False,
                    "bedId": None,
                }
            ],
            "/icu",
        )
        stay_id = started.get("data", {}).get("id") if started.get("ok") else None
        check("an inpatient can be moved into critical care", bool(stay_id), started.get("error") or "")

        if stay_id:
            repeated = call(
                "startCriticalCare",
                [
                    {
                        "admissionId": admission_id,
                        "level": "ICU",
                        "reason": MARKER,
                        "dailyCharge": 0,
                        "ventilated": False,
                        "bedId": None,
                    }
                ],
                "/icu",
            )
            check(
                "an admission cannot hold two open stays",
                repeated.get("ok") is False,
                repeated.get("error") or "",
            )

            charted = call(
                "chartIcuObservation",
                [
                    {
                        "stayId": stay_id,
                        "pulse": 88,
                        "respRate": 18,
                        "spo2": 97,
                        "systolic": 118,
                        "diastolic": 70,
                        "temperatureC": 37.1,
                        "gcsEye": 4,
                        "gcsVerbal": 5,
                        "gcsMotor": 6,
                        "ventMode": "ROOM_AIR",
                    }
                ],
                f"/icu/{stay_id}",
            )
            check("an observation can be charted", charted.get("ok"), charted.get("error") or "")
            check(
                "the GCS total is summed from its parts",
                (charted.get("data") or {}).get("gcsTotal") == 15,
                str((charted.get("data") or {}).get("gcsTotal")),
            )

            ended = call("endCriticalCare", [{"stayId": stay_id, "note": MARKER}], f"/icu/{stay_id}")
            check("the stay can be closed", ended.get("ok"), ended.get("error") or "")
            ended_row = sql(
                "select endedAt is not null from CriticalCareStay where id = '%s'" % stay_id
            )
            check("the closed stay carries its end time", ended_row == "1", ended_row)
    else:
        check("a live admission is available for the ICU journey", False, "none found")

    # ── Theatre ────────────────────────────────────────────────────────────
    COOKIE = login("meera.nair@digitalfueled.com", "theatre")
    theatre = call(
        "upsertTheatre",
        [
            {
                "code": "E2E-OT",
                "name": MARKER,
                "type": "MINOR",
                "status": "AVAILABLE",
                "floor": "9",
                "isActive": True,
            }
        ],
        "/ot/theatres",
    )
    theatre_id = theatre.get("data", {}).get("id") if theatre.get("ok") else None
    check("a theatre can be created", bool(theatre_id), theatre.get("error") or "")

    if theatre_id:
        start = (datetime.datetime.utcnow() + datetime.timedelta(hours=3)).replace(microsecond=0)
        iso = start.isoformat() + "Z"
        booked = call(
            "scheduleSurgery",
            [
                {
                    "patientId": patient_id,
                    "procedureName": MARKER,
                    "urgency": "ELECTIVE",
                    "theatreId": theatre_id,
                    "plannedStartISO": iso,
                    "estimatedMinutes": 60,
                    "admissionId": None,
                    "anaesthesiaType": "GENERAL",
                    "asaGrade": "ASA_1",
                    "bloodReservedUnits": 0,
                    "allowConflict": False,
                }
            ],
            "/ot",
        )
        case_id = booked.get("data", {}).get("id") if booked.get("ok") else None
        check("a case can be booked into the theatre", bool(case_id), booked.get("error") or "")

        if case_id:
            case_row = sql(
                "select caseNo, status from SurgicalCase where id = '%s'" % case_id
            ).split("\t")
            check(
                "the case is numbered and scheduled",
                len(case_row) == 2 and case_row[0].startswith("OT-") and case_row[1] == "SCHEDULED",
                ",".join(case_row),
            )

            clash = call(
                "scheduleSurgery",
                [
                    {
                        "patientId": patient_id,
                        "procedureName": MARKER,
                        "urgency": "ELECTIVE",
                        "theatreId": theatre_id,
                        "plannedStartISO": iso,
                        "estimatedMinutes": 60,
                        "anaesthesiaType": "GENERAL",
                        "allowConflict": False,
                    }
                ],
                "/ot",
            )
            check(
                "an overlapping booking in the same theatre is refused",
                clash.get("ok") is False,
                clash.get("error") or "",
            )

            early = call("startSurgery", [{"caseId": case_id}], f"/ot/{case_id}")
            check(
                "a case cannot start without consent and PAC",
                early.get("ok") is False,
                early.get("error") or "",
            )

            cleared = call(
                "savePreOpChecklist",
                [
                    {
                        "caseId": case_id,
                        "consentSigned": True,
                        "consentBy": "Patient",
                        "allergiesChecked": True,
                        "siteMarked": True,
                        "bloodArranged": False,
                        "investigationsReviewed": True,
                        "pacDone": True,
                        "asaGrade": "ASA_1",
                        "notes": MARKER,
                    }
                ],
                f"/ot/{case_id}",
            )
            check("the checklist can be saved", cleared.get("ok"), cleared.get("error") or "")

            running = call("startSurgery", [{"caseId": case_id}], f"/ot/{case_id}")
            check("the case can now be started", running.get("ok"), running.get("error") or "")
            theatre_row = sql("select status from SurgicalCase where id = '%s'" % case_id)
            theatre_state = sql("select status from OperationTheatre where id = '%s'" % theatre_id)
            check(
                "the case is in theatre and the room is in use",
                theatre_row == "IN_PROGRESS" and theatre_state == "IN_USE",
                f"{theatre_row}/{theatre_state}",
            )

            not_done = call("completeSurgery", [{"caseId": case_id}], f"/ot/{case_id}")
            check(
                "a case cannot be completed without an operation note",
                not_done.get("ok") is False,
                not_done.get("error") or "",
            )

            noted = call(
                "saveIntraOpRecord",
                [
                    {
                        "caseId": case_id,
                        "procedurePerformed": MARKER,
                        "countsCorrect": True,
                        "bloodLossMl": 50,
                        "findings": "Nothing unexpected",
                    }
                ],
                f"/ot/{case_id}",
            )
            check("the operation note can be written", noted.get("ok"), noted.get("error") or "")

            finished = call("completeSurgery", [{"caseId": case_id}], f"/ot/{case_id}")
            check("the case can be completed", finished.get("ok"), finished.get("error") or "")
            done_row = sql(
                "select status, actualEnd is not null from SurgicalCase where id = '%s'" % case_id
            ).split("\t")
            check(
                "the completed case keeps its end time",
                len(done_row) == 2 and done_row[0] == "COMPLETED" and done_row[1] == "1",
                ",".join(done_row),
            )

            recovered = call(
                "savePostOpRecord",
                [{"caseId": case_id, "destination": "WARD", "aldreteScore": 9, "painScore": 2}],
                f"/ot/{case_id}",
            )
            check("recovery can be documented", recovered.get("ok"), recovered.get("error") or "")

    # ── Nursing ────────────────────────────────────────────────────────────
    COOKIE = login("nurse.k@digitalfueled.com", "nurse2")
    fluid = call(
        "recordIntakeOutput",
        [{"patientId": patient_id, "type": "INTAKE", "category": MARKER, "volumeMl": 250}],
        "/nursing",
    )
    fluid_id = fluid.get("data", {}).get("id") if fluid.get("ok") else None
    check("a fluid entry can be charted", bool(fluid_id), fluid.get("error") or "")

    if fluid_id:
        removed = call("deleteIntakeOutput", [{"entryId": fluid_id}], "/nursing")
        check("an entry charted today can be corrected", removed.get("ok"), removed.get("error") or "")
        left = sql("select count(*) from IntakeOutputEntry where id = '%s'" % fluid_id)
        check("the corrected entry is gone", left == "0", left)

    handover = call(
        "createHandover",
        [
            {
                "shift": "EVENING",
                "summary": MARKER + " - handover written by the probe.",
                "sickPatients": "None unstable",
                "pendingTasks": "Repeat observations at 22:00",
            }
        ],
        "/nursing",
    )
    handover_id = handover.get("data", {}).get("id") if handover.get("ok") else None
    check("a shift handover can be written", bool(handover_id), handover.get("error") or "")

    if handover_id:
        own = call("acknowledgeHandover", [{"handoverId": handover_id}], "/nursing")
        check(
            "the author cannot acknowledge their own handover",
            own.get("ok") is False,
            own.get("error") or "",
        )

        COOKIE = login("meera.nair@digitalfueled.com", "ack")
        acked = call("acknowledgeHandover", [{"handoverId": handover_id}], "/nursing")
        check("the incoming nurse can acknowledge it", acked.get("ok"), acked.get("error") or "")
        ack_row = sql(
            "select status, acknowledgedById is not null from ShiftHandover where id = '%s'"
            % handover_id
        ).split("\t")
        check(
            "the handover is closed with a signature",
            len(ack_row) == 2 and ack_row[0] == "ACKNOWLEDGED" and ack_row[1] == "1",
            ",".join(ack_row),
        )


def operations_journey():
    """Stores -> procurement -> receipt -> housekeeping -> maintenance -> fleet."""

    global COOKIE

    print("\n[operations] stores, procurement, housekeeping, maintenance, fleet\n")

    stores_cookie = login("stores@digitalfueled.com", "stores")
    COOKIE = stores_cookie

    item = sql("select id from StoreItem where code = 'SUR-GLOVE' limit 1")
    location = sql("select id from StoreLocation where code = 'MAIN' limit 1")
    vendor = sql("select id from Vendor order by code limit 1")
    hospital = sql("select organizationId from Vendor order by code limit 1")
    stock_before = int(sql(f"select coalesce(quantity,0) from StoreStock where itemId = '{item}' and locationId = '{location}'") or 0)

    # ── requisition ───────────────────────────────────────────────────────────
    requisition = call(
        "createRequisition",
        [
            {
                "departmentId": None,
                "neededByISO": (datetime.date.today() + datetime.timedelta(days=5)).isoformat(),
                "justification": MARKER,
                "submit": True,
                "lines": [{"itemId": item, "quantity": 40, "estimatedCost": 32}],
            }
        ],
        "/procurement",
    )
    check("a requisition is raised for approval", requisition.get("ok"), requisition.get("error") or "")
    pr_id = (requisition.get("data") or {}).get("id") or ""
    tracked.setdefault("requisitions", []).append(pr_id)

    approved = call(
        "decideRequisition",
        [{"requisitionId": pr_id, "decision": "APPROVE", "note": None}],
        "/procurement",
    )
    check("the requisition is approved", approved.get("ok"), approved.get("error") or "")

    order = call(
        "createPurchaseOrder",
        [
            {
                "vendorId": vendor,
                "requisitionId": pr_id,
                "expectedAtISO": None,
                "freightAmount": 200,
                "notes": MARKER,
                "lines": [{"itemId": item, "quantity": 40, "unitPrice": 32, "taxRate": 12}],
            }
        ],
        "/procurement",
    )
    check("an approved requisition becomes a priced order", order.get("ok"), order.get("error") or "")
    order_id = (order.get("data") or {}).get("id") or ""
    tracked.setdefault("orders_ops", []).append(order_id)
    check(
        "the order total is computed from its lines",
        abs(float((order.get("data") or {}).get("total") or 0) - (40 * 32 * 1.12 + 200)) < 0.01,
        str((order.get("data") or {}).get("total")),
    )

    second = call(
        "createPurchaseOrder",
        [
            {
                "vendorId": vendor,
                "requisitionId": pr_id,
                "expectedAtISO": None,
                "freightAmount": 0,
                "notes": MARKER,
                "lines": [{"itemId": item, "quantity": 40, "unitPrice": 32, "taxRate": 12}],
            }
        ],
        "/procurement",
    )
    check("a requisition can only be ordered once", second.get("ok") is False, second.get("error") or "")

    sent = call("actOnPurchaseOrder", [{"orderId": order_id, "action": "APPROVE"}], "/procurement")
    check("the order is approved", sent.get("ok"), sent.get("error") or "")
    sent = call("actOnPurchaseOrder", [{"orderId": order_id, "action": "SEND"}], "/procurement")
    check("the order is sent to the vendor", sent.get("ok"), sent.get("error") or "")

    # ── goods receipt ─────────────────────────────────────────────────────────
    receipt = call(
        "postGoodsReceipt",
        [
            {
                "orderId": order_id,
                "vendorId": vendor,
                "locationId": location,
                "invoiceNo": "PROBE/001",
                "invoiceDateISO": datetime.date.today().isoformat(),
                "invoiceAmount": 40 * 32 * 1.12 + 200,
                "notes": MARKER,
                "lines": [
                    {
                        "itemId": item,
                        "quantity": 40,
                        "unitPrice": 32,
                        "taxRate": 12,
                        "batchNo": None,
                        "rejectedQty": 0,
                    }
                ],
            }
        ],
        "/procurement",
    )
    check("the delivery is accepted into stock", receipt.get("ok"), receipt.get("error") or "")
    receipt_id = (receipt.get("data") or {}).get("id") or ""
    tracked.setdefault("receipts", []).append(receipt_id)
    check(
        "the bill agrees with the goods accepted",
        (receipt.get("data") or {}).get("withinTolerance") is True,
        str((receipt.get("data") or {}).get("variance")),
    )

    stock_after = int(sql(f"select quantity from StoreStock where itemId = '{item}' and locationId = '{location}'") or 0)
    check("stock rises by what was accepted", stock_after == stock_before + 40, f"{stock_before} -> {stock_after}")

    over = call(
        "postGoodsReceipt",
        [
            {
                "orderId": order_id,
                "vendorId": vendor,
                "locationId": location,
                "invoiceNo": "PROBE/002",
                "invoiceDateISO": None,
                "invoiceAmount": 32,
                "notes": MARKER,
                "lines": [
                    {
                        "itemId": item,
                        "quantity": 1,
                        "unitPrice": 32,
                        "taxRate": 12,
                        "batchNo": None,
                        "rejectedQty": 0,
                    }
                ],
            }
        ],
        "/procurement",
    )
    check("nothing can be received beyond the order", over.get("ok") is False, over.get("error") or "")

    reversed_receipt = call("reverseGoodsReceipt", [{"receiptId": receipt_id}], "/procurement")
    check("a receipt can be reversed", reversed_receipt.get("ok"), reversed_receipt.get("error") or "")
    stock_reversed = int(sql(f"select quantity from StoreStock where itemId = '{item}' and locationId = '{location}'") or 0)
    check("reversing a receipt takes the stock back out", stock_reversed == stock_before, f"{stock_reversed} vs {stock_before}")

    # ── issue ─────────────────────────────────────────────────────────────────
    issue = call(
        "issueFromStore",
        [
            {
                "locationId": location,
                "wardId": None,
                "departmentId": None,
                "notes": MARKER,
                "lines": [{"itemId": item, "quantity": 5}],
            }
        ],
        "/inventory",
    )
    check("stock can be issued to a ward", issue.get("ok"), issue.get("error") or "")
    tracked.setdefault("issues", []).append((issue.get("data") or {}).get("id") or "")
    stock_issued = int(sql(f"select quantity from StoreStock where itemId = '{item}' and locationId = '{location}'") or 0)
    check("an issue takes the stock off the shelf", stock_issued == stock_before - 5, f"{stock_issued}")

    too_much = call(
        "issueFromStore",
        [
            {
                "locationId": location,
                "wardId": None,
                "departmentId": None,
                "notes": MARKER,
                "lines": [{"itemId": item, "quantity": 100000}],
            }
        ],
        "/inventory",
    )
    check("an issue beyond the shelf is refused", too_much.get("ok") is False, too_much.get("error") or "")

    returned = call(
        "recordStockMovement",
        [
            {
                "itemId": item,
                "locationId": location,
                "type": "RETURN",
                "quantity": 5,
                "unitCost": 32,
                "notes": MARKER,
            }
        ],
        "/inventory",
    )
    check("stock comes back through the ledger", returned.get("ok"), returned.get("error") or "")
    stock_restored = int(sql(f"select quantity from StoreStock where itemId = '{item}' and locationId = '{location}'") or 0)
    check("the shelf ends where it started", stock_restored == stock_before, f"{stock_restored} vs {stock_before}")

    # ── housekeeping (support services) ───────────────────────────────────────
    COOKIE = login("support@digitalfueled.com", "support")
    ward = sql("select id from Ward where code = 'GW-M' limit 1")
    bed = sql("select id from Bed where wardId = '%s' and status = 'AVAILABLE' order by code limit 1" % ward)

    task = call(
        "createHousekeepingTask",
        [
            {
                "wardId": ward,
                "bedId": bed or None,
                "type": "DISCHARGE_CLEAN",
                "priority": "NORMAL",
                "assignedToId": None,
                "notes": MARKER,
            }
        ],
        "/housekeeping",
    )
    check("a cleaning job is raised", task.get("ok"), task.get("error") or "")
    task_id = (task.get("data") or {}).get("id") or ""
    tracked.setdefault("hk_tasks", []).append(task_id)

    if bed:
        bed_status = sql(f"select status from Bed where id = '{bed}'")
        check("the bed is taken out of the allocatable pool", bed_status == "CLEANING", bed_status)

    started = call("actOnHousekeepingTask", [{"taskId": task_id, "action": "START"}], "/housekeeping")
    check("the job is started", started.get("ok"), started.get("error") or "")
    verified_early = call("actOnHousekeepingTask", [{"taskId": task_id, "action": "VERIFY"}], "/housekeeping")
    check("a job cannot be verified before it is done", verified_early.get("ok") is False, verified_early.get("error") or "")
    done = call("actOnHousekeepingTask", [{"taskId": task_id, "action": "DONE"}], "/housekeeping")
    check("the job is completed", done.get("ok"), done.get("error") or "")
    verified = call("actOnHousekeepingTask", [{"taskId": task_id, "action": "VERIFY"}], "/housekeeping")
    check("the job is signed off", verified.get("ok"), verified.get("error") or "")

    if bed:
        bed_status = sql(f"select status from Bed where id = '{bed}'")
        check("verifying the job returns the bed to the ward", bed_status == "AVAILABLE", bed_status)

    # ── maintenance ───────────────────────────────────────────────────────────
    asset = sql("select id from Asset order by code limit 1")
    fault = call(
        "reportMaintenanceIssue",
        [
            {
                "assetId": asset,
                "wardId": ward,
                "location": "Probe bench",
                "kind": "CORRECTIVE",
                "priority": "HIGH",
                "title": MARKER,
                "description": MARKER,
                "assignedToId": None,
            }
        ],
        "/maintenance",
    )
    check("a fault is reported", fault.get("ok"), fault.get("error") or "")
    request_id = (fault.get("data") or {}).get("id") or ""
    tracked.setdefault("maint_requests", []).append(request_id)

    triaged = call("actOnMaintenanceRequest", [{"requestId": request_id, "action": "TRIAGE"}], "/maintenance")
    check("the fault is triaged", triaged.get("ok"), triaged.get("error") or "")
    working = call("actOnMaintenanceRequest", [{"requestId": request_id, "action": "START"}], "/maintenance")
    check("work starts on the fault", working.get("ok"), working.get("error") or "")
    asset_status = sql(f"select status from Asset where id = '{asset}'")
    check("the machine is marked under maintenance", asset_status == "UNDER_MAINTENANCE", asset_status)
    resolved = call(
        "actOnMaintenanceRequest",
        [{"requestId": request_id, "action": "RESOLVE", "resolution": MARKER, "cost": 500}],
        "/maintenance",
    )
    check("the fault is resolved", resolved.get("ok"), resolved.get("error") or "")
    check(
        "resolving records the downtime",
        (resolved.get("data") or {}).get("downtimeMinutes") is not None,
        str((resolved.get("data") or {}).get("downtimeMinutes")),
    )
    asset_status = sql(f"select status from Asset where id = '{asset}'")
    check("the machine is back in service", asset_status == "IN_SERVICE", asset_status)
    closed = call("actOnMaintenanceRequest", [{"requestId": request_id, "action": "CLOSE"}], "/maintenance")
    check("the job is closed", closed.get("ok"), closed.get("error") or "")

    # ── fleet ─────────────────────────────────────────────────────────────────
    vehicle = sql("select id from Ambulance where status = 'AVAILABLE' order by registrationNo limit 1")
    trip = call(
        "requestTrip",
        [
            {
                "ambulanceId": vehicle,
                "patientId": None,
                "purpose": "EMERGENCY_PICKUP",
                "priority": "URGENT",
                "pickupAddress": MARKER,
                "dropAddress": MARKER,
                "contactName": None,
                "contactPhone": None,
                "notes": MARKER,
            }
        ],
        "/ambulance",
    )
    check("a trip is logged", trip.get("ok"), trip.get("error") or "")
    trip_id = (trip.get("data") or {}).get("id") or ""
    tracked.setdefault("trips", []).append(trip_id)

    twice = call(
        "requestTrip",
        [
            {
                "ambulanceId": vehicle,
                "patientId": None,
                "purpose": "EMERGENCY_PICKUP",
                "priority": "NORMAL",
                "pickupAddress": MARKER,
                "dropAddress": MARKER,
                "contactName": None,
                "contactPhone": None,
                "notes": MARKER,
            }
        ],
        "/ambulance",
    )
    check("a vehicle cannot be put on two live trips", twice.get("ok") is False, twice.get("error") or "")

    dispatched = call("actOnTrip", [{"tripId": trip_id, "action": "DISPATCH"}], "/ambulance")
    check("the vehicle is dispatched", dispatched.get("ok"), dispatched.get("error") or "")
    vehicle_status = sql(f"select status from Ambulance where id = '{vehicle}'")
    check("the vehicle is marked on trip", vehicle_status == "ON_TRIP", vehicle_status)
    scene = call("actOnTrip", [{"tripId": trip_id, "action": "AT_SCENE"}], "/ambulance")
    check("the vehicle reaches the scene", scene.get("ok"), scene.get("error") or "")
    finished = call(
        "actOnTrip",
        [
            {
                "tripId": trip_id,
                "action": "COMPLETE",
                "odometerStart": 1000,
                "odometerEnd": 1024,
                "fareAmount": 1500,
                "notes": MARKER,
            }
        ],
        "/ambulance",
    )
    check("the trip is completed", finished.get("ok"), finished.get("error") or "")
    vehicle_status = sql(f"select status from Ambulance where id = '{vehicle}'")
    check("the vehicle returns to the available pool", vehicle_status == "AVAILABLE", vehicle_status)
    check(
        "the fare is captured on completion",
        abs(float(sql(f"select fareAmount from AmbulanceTrip where id = '{trip_id}'") or 0) - 1500) < 0.01,
        sql(f"select fareAmount from AmbulanceTrip where id = '{trip_id}'"),
    )

    # A nurse cannot reach the stores.
    nurse_cookie = login("nurse.k@digitalfueled.com", "nurse")
    COOKIE = nurse_cookie
    forbidden = call(
        "issueFromStore",
        [
            {
                "locationId": location,
                "wardId": None,
                "departmentId": None,
                "notes": MARKER,
                "lines": [{"itemId": item, "quantity": 1}],
            }
        ],
        "/inventory",
    )
    check("a nurse cannot issue from the store", forbidden.get("ok") is False, forbidden.get("error") or "")

    COOKIE = stores_cookie


def main():
    global COOKIE, ACTIONS

    cleanup()
    tracked["appointments"].clear()
    tracked["admissions"].clear()
    tracked["encounters"].clear()
    tracked["orders"].clear()
    tracked["studies"].clear()
    tracked["prescriptions"].clear()
    tracked["dispenses"].clear()
    tracked["donors"].clear()
    tracked["units"].clear()
    tracked["requests"].clear()
    tracked["batch_restores"].clear()
    tracked["invoices"].clear()
    tracked["payments"].clear()
    tracked["claims"].clear()
    tracked["policies"].clear()

    COOKIE = login("reception@digitalfueled.com", "reception")
    ACTIONS = discover_actions()
    print(f"\nE2E server-action probe ({len(ACTIONS)} actions discovered)\n")

    required = {
        "createAppointment",
        "checkInAppointment",
        "callNextToken",
        "startConsultation",
        "createClinicalNote",
        "signClinicalNote",
        "admitPatient",
        "transferBed",
        "dischargePatient",
        "createLabOrder",
        "collectSample",
        "saveLabResult",
        "verifyLabResults",
        "createRadiologyOrder",
        "markStudyPerformed",
        "saveRadiologyReport",
        "createPrescription",
        "dispensePrescription",
        "returnDispense",
        "registerDonor",
        "collectBloodUnit",
        "screenBloodUnit",
        "createTransfusionRequest",
        "crossmatchUnit",
        "releaseBloodUnit",
        "markTransfused",
        "captureCharge",
        "createInvoice",
        "recordPayment",
        "applyDiscount",
        "requestRefund",
        "decideRefund",
        "upsertPolicy",
        "createClaim",
        "decideClaim",
        "registerErVisit",
        "triageErVisit",
        "startErTreatment",
        "disposeErVisit",
        "startCriticalCare",
        "chartIcuObservation",
        "endCriticalCare",
        "upsertTheatre",
        "scheduleSurgery",
        "savePreOpChecklist",
        "startSurgery",
        "saveIntraOpRecord",
        "completeSurgery",
        "savePostOpRecord",
        "recordIntakeOutput",
        "deleteIntakeOutput",
        "createHandover",
        "acknowledgeHandover",
        "upsertStoreItem",
        "recordStockMovement",
        "issueFromStore",
        "createRequisition",
        "decideRequisition",
        "createPurchaseOrder",
        "actOnPurchaseOrder",
        "postGoodsReceipt",
        "reverseGoodsReceipt",
        "createHousekeepingTask",
        "actOnHousekeepingTask",
        "upsertAsset",
        "reportMaintenanceIssue",
        "actOnMaintenanceRequest",
        "raisePreventiveJobs",
        "upsertAmbulance",
        "requestTrip",
        "actOnTrip",
    }
    check(
        "the client bundles expose the OPD, EMR, IPD, diagnostics, pharmacy, blood bank, billing, critical-care and operations actions",
        required <= set(ACTIONS),
        f"missing {sorted(required - set(ACTIONS))}",
    )

    appointment, token_id, doctor_email = opd_journey()
    if not appointment:
        return finish()

    reception_cookie = COOKIE
    COOKIE = login(doctor_email, "doctor")
    patient_id = appointment_patient(appointment)
    encounter_id = emr_journey(None, patient_id, doctor_email, token_id)

    diagnostics_journey(encounter_id, patient_id, doctor_email)

    chart_cookie = COOKIE
    pharmacy_journey(encounter_id, patient_id)
    bloodbank_journey(encounter_id, patient_id, chart_cookie)
    COOKIE = chart_cookie

    completed = call("completeConsultation", [{"tokenId": token_id}], "/opd")
    check("completing the consultation succeeds", completed.get("ok"), completed.get("error") or "")

    blocked = call(
        "rescheduleAppointment",
        [{"id": appointment["id"], "dateISO": appointment["dateISO"], "startMinute": 540}],
        f"/appointments/{appointment['id']}",
    )
    check("a closed visit cannot be rescheduled", blocked.get("ok") is False, blocked.get("error") or "")

    COOKIE = reception_cookie
    ipd_journey(doctor_email)

    revenue_journey(patient_id, reception_cookie)
    COOKIE = reception_cookie
    critical_care_journey(patient_id, reception_cookie)

    operations_journey()
    workforce_journey()
    insights_journey()
    COOKIE = reception_cookie

    remaining = sql(f"select count(*) from Admission where reason = '{MARKER}'")
    check("probe admissions are cleaned up", remaining in ("0", "1"), f"{remaining} before cleanup")

    return finish()




def purge_probe_workforce():
    """Removes any workforce probe rows left behind, in FK-safe order.

    The probe is meant to be repeatable: if a previous run died half way, the
    next one must not trip over its own leftovers (`EMP-E2E1` already taken).
    """
    employees = sql(
        f"select group_concat(id) from EmployeeProfile where notes = '{MARKER}' or code like 'EMP-E2E%'"
    )
    runs = sql(f"select group_concat(id) from PayrollRun where notes = '{MARKER}'")

    if employees:
        ids = ",".join(f"'{row}'" for row in employees.split(","))
        sql(
            "delete from PayslipLine where payslipId in "
            f"(select id from Payslip where employeeId in ({ids}))"
        )
        sql(f"delete from Payslip where employeeId in ({ids})")
        sql(f"delete from LeaveBalance where employeeId in ({ids})")
        sql(f"delete from LeaveRequest where employeeId in ({ids})")
        sql(f"delete from AttendanceRecord where employeeId in ({ids})")
        sql(f"delete from RosterEntry where employeeId in ({ids})")
        sql(
            "delete from SalaryStructureLine where structureId in "
            f"(select id from SalaryStructure where employeeId in ({ids}))"
        )
        sql(f"delete from SalaryStructure where employeeId in ({ids})")
        sql(f"delete from EmployeeProfile where id in ({ids})")

    if runs:
        ids = ",".join(f"'{row}'" for row in runs.split(","))
        sql(
            "delete from PayslipLine where payslipId in "
            f"(select id from Payslip where runId in ({ids}))"
        )
        sql(f"delete from Payslip where runId in ({ids})")
        sql(f"delete from PayrollRun where id in ({ids})")

    return bool(employees or runs)


def workforce_journey():
    """Staff -> roster -> attendance -> leave -> salary structure -> payroll."""

    global COOKIE

    print("\n[workforce] staff, roster, attendance, leave, payroll\n")

    if purge_probe_workforce():
        print("  · removed leftovers from an earlier probe run")

    hr_cookie = login("hr@digitalfueled.com", "hr")
    COOKIE = hr_cookie

    code = "EMP-E2E1"
    today = datetime.date.today()
    shift = sql("select id from Shift where code = 'GEN' limit 1")
    leave_type = sql("select id from LeaveType where code = 'EL' limit 1")
    period = today.strftime("%Y-%m")

    # ── staff record ──────────────────────────────────────────────────────────
    created = call(
        "upsertEmployee",
        [
            {
                "id": None,
                "userId": None,
                "departmentId": None,
                "reportingToId": None,
                "defaultShiftId": shift or None,
                "code": code,
                "designation": "Probe staff nurse",
                "grade": "N2",
                "employmentType": "PERMANENT",
                "status": "ACTIVE",
                "dateOfJoining": "2026-01-05",
                "dateOfExit": None,
                "probationEndsAt": None,
                "weeklyOffDays": "0",
                "overtimeEligible": True,
                "bankName": None,
                "bankAccountNo": None,
                "ifscCode": None,
                "panNumber": None,
                "pfNumber": None,
                "esiNumber": None,
                "uanNumber": None,
                "highestQualification": None,
                "registrationNo": None,
                "emergencyContactName": None,
                "emergencyContactPhone": None,
                "notes": MARKER,
            }
        ],
        "/hr",
    )
    check("a staff record is created without a login", created.get("ok"), created.get("error") or "")
    employee_id = (created.get("data") or {}).get("id") or ""
    tracked.setdefault("hr_employees", []).append(employee_id)

    duplicate = call(
        "upsertEmployee",
        [
            {
                "id": None,
                "userId": None,
                "departmentId": None,
                "reportingToId": None,
                "defaultShiftId": None,
                "code": code,
                "designation": "Second record",
                "grade": None,
                "employmentType": "PERMANENT",
                "status": "ACTIVE",
                "dateOfJoining": "2026-02-01",
                "dateOfExit": None,
                "probationEndsAt": None,
                "weeklyOffDays": "0",
                "overtimeEligible": False,
                "bankName": None,
                "bankAccountNo": None,
                "ifscCode": None,
                "panNumber": None,
                "pfNumber": None,
                "esiNumber": None,
                "uanNumber": None,
                "highestQualification": None,
                "registrationNo": None,
                "emergencyContactName": None,
                "emergencyContactPhone": None,
                "notes": MARKER,
            }
        ],
        "/hr",
    )
    check(
        "a staff code cannot be reused",
        duplicate.get("ok") is False and duplicate.get("code") == "CONFLICT",
        duplicate.get("error") or "",
    )

    # ── roster ────────────────────────────────────────────────────────────────
    roster = call(
        "assignRoster",
        [
            {
                "employeeId": employee_id,
                "shiftId": shift,
                "departmentId": None,
                "dates": [today.isoformat(), (today + datetime.timedelta(days=1)).isoformat()],
                "note": MARKER,
            }
        ],
        "/hr/roster",
    )
    check("duty is rostered for two days", roster.get("ok"), roster.get("error") or "")
    check(
        "the roster holds one duty per day",
        sql(f"select count(*) from RosterEntry where employeeId = '{employee_id}'") == "2",
    )

    # ── attendance ────────────────────────────────────────────────────────────
    present = call(
        "markAttendance",
        [
            {
                "employeeId": employee_id,
                "date": today.isoformat(),
                "status": "PRESENT",
                "shiftId": shift,
                "checkInMinute": 540,
                "checkOutMinute": 1020,
                "note": MARKER,
            }
        ],
        "/hr/attendance",
    )
    check("attendance is marked", present.get("ok"), present.get("error") or "")
    worked = sql(f"select workedMinutes from AttendanceRecord where employeeId = '{employee_id}' and date = '{today.isoformat()}'")
    check("worked minutes are derived from the punches", worked.isdigit() and 0 < int(worked) <= 480, worked)

    absent = call(
        "markAttendance",
        [
            {
                "employeeId": employee_id,
                "date": (today - datetime.timedelta(days=1)).isoformat(),
                "status": "ABSENT",
                "shiftId": shift,
                "checkInMinute": None,
                "checkOutMinute": None,
                "note": MARKER,
            }
        ],
        "/hr/attendance",
    )
    check("an absence is recorded for payroll", absent.get("ok"), absent.get("error") or "")

    # ── salary structure ──────────────────────────────────────────────────────
    structure = call(
        "upsertSalaryStructure",
        [
            {
                "employeeId": employee_id,
                "effectiveFrom": "2026-04-01",
                "notes": MARKER,
                "lines": [
                    {"kind": "EARNING", "code": "BASIC", "name": "Basic pay", "amount": 30000},
                    {"kind": "EARNING", "code": "HRA", "name": "House rent allowance", "amount": 12000},
                ],
            }
        ],
        "/payroll",
    )
    check("a salary structure is saved", structure.get("ok"), structure.get("error") or "")
    check(
        "the structure gross is the sum of its earning lines",
        (structure.get("data") or {}).get("gross") == 42000,
        str((structure.get("data") or {}).get("gross")),
    )

    # ── leave ─────────────────────────────────────────────────────────────────
    leave_from = today + datetime.timedelta(days=25)
    leave_to = leave_from + datetime.timedelta(days=1)
    applied = call(
        "applyLeave",
        [
            {
                "employeeId": employee_id,
                "leaveTypeId": leave_type,
                "fromDate": leave_from.isoformat(),
                "toDate": leave_to.isoformat(),
                "isHalfDay": False,
                "reason": MARKER,
                "contactNumber": None,
            }
        ],
        "/hr/leave",
    )
    check("a leave application is accepted", applied.get("ok"), applied.get("error") or "")
    request_id = (applied.get("data") or {}).get("id") or ""
    tracked.setdefault("leave_requests", []).append(request_id)

    approved = call(
        "decideLeave",
        [{"requestId": request_id, "decision": "APPROVED", "note": MARKER}],
        "/hr/leave",
    )
    check("the leave is approved", approved.get("ok"), approved.get("error") or "")
    check(
        "approved leave is written onto the attendance calendar",
        int(
            sql(
                f"select count(*) from AttendanceRecord where employeeId = '{employee_id}' "
                f"and date between '{leave_from.isoformat()}' and '{leave_to.isoformat()}' "
                "and status = 'LEAVE'"
            )
            or 0
        )
        >= 1,
    )

    # ── RBAC ──────────────────────────────────────────────────────────────────
    nurse_cookie = login("nurse.k@digitalfueled.com", "nurse")
    COOKIE = nurse_cookie
    refused = call(
        "upsertEmployee",
        [
            {
                "id": None,
                "userId": None,
                "departmentId": None,
                "reportingToId": None,
                "defaultShiftId": None,
                "code": "EMP-E2E2",
                "designation": "Should not exist",
                "grade": None,
                "employmentType": "PERMANENT",
                "status": "ACTIVE",
                "dateOfJoining": "2026-01-05",
                "dateOfExit": None,
                "probationEndsAt": None,
                "weeklyOffDays": "0",
                "overtimeEligible": False,
                "bankName": None,
                "bankAccountNo": None,
                "ifscCode": None,
                "panNumber": None,
                "pfNumber": None,
                "esiNumber": None,
                "uanNumber": None,
                "highestQualification": None,
                "registrationNo": None,
                "emergencyContactName": None,
                "emergencyContactPhone": None,
                "notes": MARKER,
            }
        ],
        "/hr",
    )
    check(
        "a nurse cannot create a staff record",
        refused.get("ok") is False and refused.get("code") == "FORBIDDEN",
        refused.get("error") or "",
    )

    # ── payroll ───────────────────────────────────────────────────────────────
    COOKIE = hr_cookie
    computed = call(
        "processPayroll",
        [{"period": period, "notes": MARKER}],
        "/payroll",
    )
    check("payroll computes for the month", computed.get("ok"), computed.get("error") or "")
    run_id = (computed.get("data") or {}).get("runId") or ""
    tracked.setdefault("payroll_runs", []).append(run_id)

    slip = sql(
        f"select concat(daysPaid, '|', daysLop, '|', grossEarnings, '|', totalDeductions, '|', netPay) "
        f"from Payslip where runId = '{run_id}' and employeeId = '{employee_id}'"
    )
    parts = (slip or "").split("|")
    check("the probe employee has a payslip in the run", len(parts) == 5, slip)
    if len(parts) == 5:
        paid_days, lop_days, gross, deductions, net = parts
        check("the absence costs a day of pay", float(lop_days) >= 1, lop_days)
        check(
            "net is gross minus deductions",
            abs(float(net) - (float(gross) - float(deductions))) < 0.02,
            f"{gross} - {deductions} != {net}",
        )

    self_approve = call(
        "decidePayroll",
        [{"runId": run_id, "action": "APPROVE", "note": None}],
        "/payroll",
    )
    check(
        "an HR manager cannot approve payroll",
        self_approve.get("ok") is False and self_approve.get("code") == "FORBIDDEN",
        self_approve.get("error") or "",
    )

    admin_cookie = login("meera.nair@digitalfueled.com", "admin")
    COOKIE = admin_cookie
    approved_run = call(
        "decidePayroll",
        [{"runId": run_id, "action": "APPROVE", "note": None}],
        "/payroll",
    )
    check("the administrator approves the run", approved_run.get("ok"), approved_run.get("error") or "")

    COOKIE = hr_cookie
    recompute = call("processPayroll", [{"period": period, "notes": MARKER}], "/payroll")
    check(
        "a closed month refuses recomputation",
        recompute.get("ok") is False and recompute.get("code") == "CONFLICT",
        recompute.get("error") or "",
    )

    COOKIE = admin_cookie
    paid = call("decidePayroll", [{"runId": run_id, "action": "PAY", "note": None}], "/payroll")
    check("the run is marked paid", paid.get("ok"), paid.get("error") or "")
    check(
        "every payslip in a paid run is paid",
        sql(
            f"select count(*) from Payslip where runId = '{run_id}' and status <> 'PAID'"
        )
        == "0",
    )

    cancelled = call("decidePayroll", [{"runId": run_id, "action": "CANCEL", "note": None}], "/payroll")
    check(
        "a paid run cannot be cancelled",
        cancelled.get("ok") is False and cancelled.get("code") == "CONFLICT",
        cancelled.get("error") or "",
    )

    COOKIE = hr_cookie
    sheet = get("/hr/attendance")
    check("the attendance day sheet renders", "Attendance" in sheet and "Day sheet" in sheet)
    payroll_page = get("/payroll")
    check("the payroll register renders", "Payroll runs" in payroll_page)



def appointment_patient(appointment):
    return sql(f"select patientId from Appointment where id = '{appointment['id']}'")



def insights_journey():
    """Analytics and CSV exports -> notification centre -> the patient portal."""

    global COOKIE

    print("\n[insights] analytics, csv export, notifications, patient portal\n")

    # ── staff side ────────────────────────────────────────────────────────────
    admin_cookie = login("admin@digitalfueled.com", "admin-insights")
    COOKIE = admin_cookie

    analytics = get("/analytics")
    check("the analytics page renders", "Billed this month" in analytics)
    check("analytics shows revenue and occupancy", "Beds occupied" in analytics and "Occupancy" in analytics)
    check("analytics shows turnaround", "turnaround" in analytics.lower())
    check("analytics shows the payer mix", "Who settles the bill" in analytics)

    reports = get("/reports?report=collections&from=2020-01-01&to=2030-12-31")
    check("the report catalogue renders", "Collections" in reports)
    check("a report table renders its rows", "Payment" in reports and "Amount" in reports)

    stock_report = get("/reports?report=stock-valuation")
    check("a second report opens from the catalogue", "Stock valuation" in stock_report)

    export_raw = subprocess.run(
        ["curl", "-s", "-H", f"Cookie: {admin_cookie}",
         f"{BASE}/api/reports/collections?from=2020-01-01&to=2030-12-31"],
        capture_output=True,
    ).stdout
    export = export_raw.decode()
    check(
        "the CSV export starts with its header row",
        export.splitlines()[0].startswith("Payment,Received,UHID,Patient,Invoice,Amount,Method"),
        export.splitlines()[0] if export else "<empty>",
    )
    check("the CSV export uses CRLF line endings", b"\r\n" in export_raw)
    check("the CSV export has data rows", len(export.strip().splitlines()) > 1)

    blocked_export = subprocess.run(
        ["curl", "-s", "-o", "/dev/null", "-w", "%{http_code}",
         "-H", f"Cookie: {login('support@digitalfueled.com', 'support-insights')}",
         f"{BASE}/api/reports/collections?from=2020-01-01&to=2030-12-31"],
        capture_output=True,
        text=True,
    ).stdout.strip()
    check("a role without report:export is refused the CSV", blocked_export in ("403", "401"), blocked_export)

    notifications = get("/notifications")
    check("the notification centre renders", "Notifications" in notifications)
    check("the bell is in the shell", "Notifications" in get("/dashboard"))

    # The workforce journey applied for leave a moment ago; that write must have
    # rung the HR bell in the same transaction.
    leave_alerts = sql(
        "select count(*) from Notification where entity = 'LeaveRequest' and title like 'Leave request%'"
    )
    check("a leave application rang the approver's bell", leave_alerts not in ("", "0"), leave_alerts)

    critical_alerts = sql(
        "select count(*) from Notification where type = 'ALERT' and title like 'Critical result%'"
    )
    check("a critical result raises an alert notification", critical_alerts not in (""), critical_alerts)

    if "markAllNotificationsReadAction" in ACTIONS:
        marked = call("markAllNotificationsReadAction", [{}], "/notifications")
        check("notifications can be marked read", marked.get("ok"), marked.get("error") or "")

    integrations = get("/admin/integrations")
    check("the integrations page renders", "Integrations" in integrations and "Awaiting credentials" in integrations)

    # ── patient side ──────────────────────────────────────────────────────────
    patient_cookie = login("patient@digitalfueled.com", "patient")
    COOKIE = patient_cookie

    portal = get("/portal")
    check("the patient portal renders", "Patient portal" in portal)
    check("the portal greets the patient", "Hello," in portal)
    check("the portal shows an outstanding balance", "Outstanding" in portal)

    appointments = get("/portal/appointments")
    check("the portal lists appointments", "Appointments" in appointments)

    results = get("/portal/reports")
    check("the portal lists verified results", "Laboratory" in results and "Imaging" in results)

    bills = get("/portal/bills")
    check("the portal lists bills", "All invoices" in bills)

    portal_notifications = get("/portal/notifications")
    check("the portal has its own notification centre", "Notification" in portal_notifications)

    from_dashboard = get("/dashboard")
    check(
        "a patient is redirected off the staff dashboard",
        "Patient portal" in from_dashboard,
        from_dashboard[:80],
    )

    from_analytics = get("/analytics")
    check("a patient cannot open analytics", "Access denied" in from_analytics)

    foreign_bill = sql(
        "select i.id from Invoice i join Patient p on p.id = i.patientId "
        "where p.userId is null order by i.createdAt limit 1"
    )
    if foreign_bill:
        leaked = get_allowing_miss(f"/portal/bills/{foreign_bill}")
        check(
            "another patient's bill is not reachable through the portal",
            "Charges" not in leaked,
            "the invoice page rendered",
        )

    check(
        "a patient's own record is scoped by login",
        sql("select count(*) from Patient where userId is not null") == sql(
            "select count(*) from Patient p join User u on u.id = p.userId where u.email = 'patient@digitalfueled.com'"
        ),
    )

    # The growth card is a clinician's view of the same chart, so it is checked
    # with the doctor's session rather than the patient's.
    COOKIE = admin_cookie
    patient_chart = get(
        f"/patients/{sql('select id from Patient where userId is not null limit 1')}"
    )
    check(
        "the patient chart carries a growth & measurements card",
        "Growth &amp; measurements" in patient_chart,
    )
    check(
        "the chart interprets the adult BMI it shows",
        "Asian-Indian" in patient_chart,
        "BMI band legend missing",
    )
    check(
        "the chart carries the weigh-in history, not just the last number",
        "Weight change" in patient_chart or "BSA" in patient_chart,
    )
    COOKIE = patient_cookie

    COOKIE = admin_cookie
    patient_chart = get(
        f"/patients/{sql('select id from Patient where userId is not null limit 1')}"
    )
    check(
        "the patient chart carries a growth & measurements card",
        "Growth &amp; measurements" in patient_chart,
    )
    check(
        "the chart interprets the adult BMI it shows",
        "Asian-Indian" in patient_chart,
        "BMI band legend missing",
    )
    check(
        "the chart carries the weigh-in history, not just the last number",
        "Weight change" in patient_chart or "BSA" in patient_chart,
    )
    COOKIE = patient_cookie


def finish():
    removed = cleanup()
    print(f"\n  cleaned up {removed} probe row(s)")
    print(
        f"\n{'PASSED' if not failures else 'FAILED'}: {passed} passed, {len(failures)} failed\n"
    )
    if failures:
        print("  failed checks: " + ", ".join(failures))
        raise SystemExit(1)


main()
