"""Concurrency stress test — fires the same server action N times in parallel.

A hospital front desk is a concurrency problem: two cashiers on one bill, two
clerks on the last OPD slot, a double-clicked "Create invoice". Each scenario
below races real HTTP server-action calls from a logged-in session against the
running app, then checks the database for the invariant that must hold.

Usage:  python3 scripts/stress-test.py        (app on :3000, seeded DB)
It mutates demo data — reseed afterwards.
"""

import datetime
import glob
import json
import random
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = os.environ.get("BASE", "http://127.0.0.1:3000")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB = ["mariadb", "-N", "-B", "-uhms", "-phms_pass", "hms"]

passed, failed = 0, []


def sql(query):
    out = subprocess.run(DB + ["-e", query], capture_output=True, text=True)
    if out.returncode:
        raise RuntimeError(out.stderr)
    return out.stdout.strip()


def rows(query):
    text = sql(query)
    return [line.split("\t") for line in text.splitlines()] if text else []


def check(label, ok, detail=""):
    global passed
    if ok:
        passed += 1
        print(f"  \u2713 {label}")
    else:
        failed.append(label)
        print(f"  \u2717 {label}  {detail}")


def login(email):
    jar = f"/tmp/stress-{email.split('@')[0]}.txt"
    csrf = subprocess.run(["curl", "-s", "-c", jar, f"{BASE}/api/auth/csrf"], capture_output=True, text=True).stdout
    token = json.loads(csrf)["csrfToken"]
    subprocess.run(
        ["curl", "-s", "-o", "/dev/null", "-b", jar, "-c", jar, "-X", "POST",
         f"{BASE}/api/auth/callback/credentials",
         "--data-urlencode", f"csrfToken={token}", "--data-urlencode", f"email={email}",
         "--data-urlencode", "password=DigitalFueled#2026",
         "--data-urlencode", f"callbackUrl={BASE}/dashboard"],
        capture_output=True, text=True,
    )
    cookies = {}
    for line in open(jar):
        line = line.replace("#HttpOnly_", "")
        parts = line.strip().split("\t")
        if not line.startswith("#") and len(parts) >= 7:
            cookies[parts[5]] = parts[6]
    return "; ".join(f"{k}={v}" for k, v in cookies.items())


COOKIE = ""
ACTIONS = {}  # name -> (id, page path)


def warm(paths):
    """Compiles pages so the dev server writes their action manifests."""
    for path in paths:
        try:
            urllib.request.urlopen(urllib.request.Request(BASE + path, headers={"Cookie": COOKIE}), timeout=180).read()
        except urllib.error.HTTPError:
            pass


def discover():
    for manifest in glob.glob(os.path.join(ROOT, ".next/**/server-reference-manifest.json"), recursive=True):
        try:
            data = json.load(open(manifest))
        except ValueError:
            continue
        for action_id, entry in (data.get("node") or {}).items():
            name = entry.get("exportedName")
            if name and name not in ACTIONS:
                page = next(iter(entry.get("workers", {}) or {}), "")
                path = re.sub(r"^app", "", page)
                path = re.sub(r"/\([^)]+\)", "", path)
                path = re.sub(r"/page$", "", path) or "/"
                ACTIONS[name] = (action_id, path)


def call(name, args, path=None, anonymous=False, ip=None):
    action_id, page = ACTIONS[name]
    headers = {"Next-Action": action_id, "Content-Type": "text/plain;charset=UTF-8"}
    if not anonymous:
        headers["Cookie"] = COOKIE
    if ip:
        headers["X-Forwarded-For"] = ip
    request = urllib.request.Request(
        BASE + (path or page),
        data=json.dumps([args]).encode(),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            raw = response.read().decode()
    except urllib.error.HTTPError as error:
        return {"ok": False, "error": f"HTTP {error.code}", "http": error.code}
    except Exception as error:  # noqa: BLE001 — timeouts count as failures
        return {"ok": False, "error": f"{type(error).__name__}: {error}", "http": 0}
    for line in raw.splitlines():
        match = re.match(r"^\d+:(\{.*\})$", line)
        if match:
            payload = json.loads(match.group(1))
            if "ok" in payload:
                return payload
    return {"ok": False, "error": f"unparsed: {raw[:160]}", "http": 500}


def race(name, payloads, path=None):
    with ThreadPoolExecutor(max_workers=len(payloads)) as pool:
        return list(pool.map(lambda p: call(name, p, path), payloads))


def summarize(results):
    ok = [r for r in results if r.get("ok")]
    crashed = [r for r in results if not r.get("ok") and (r.get("http") or not r.get("code"))]
    return ok, crashed


def describe(results):
    return "; ".join(sorted({(r.get("error") or r.get("message") or "ok")[:70] for r in results}))


# ─── scenarios ──────────────────────────────────────────────────────────────


def s_registration():
    print("\n12 concurrent patient registrations (UHID sequence)")
    stamp = datetime.datetime.now().strftime("%H%M%S")
    payloads = [
        {"firstName": "Stress", "lastName": f"Reg{stamp}{i:02d}", "gender": "MALE",
         "phone": f"98{stamp}{i:02d}"[:10], "allowDuplicate": True}
        for i in range(12)
    ]
    results = race("createPatient", payloads)
    print("    ↳ " + describe(results)[:300])
    ok, crashed = summarize(results)
    check("every registration succeeds", len(ok) == 12, f"{len(ok)}/12 ok — {describe(results)}")
    mrns = [r["data"]["mrn"] for r in ok]
    check("every UHID is unique", len(set(mrns)) == len(mrns), str(mrns))


def s_duplicate_registration():
    print("\n4 concurrent registrations of the SAME person (duplicate guard)")
    stamp = datetime.datetime.now().strftime("%H%M%S")
    payload = {"firstName": "Twin", "lastName": f"Dup{stamp}", "gender": "FEMALE", "phone": f"97{stamp}55"[:10]}
    results = race("createPatient", [payload] * 4)
    print("    ↳ " + describe(results)[:300])
    ok, crashed = summarize(results)
    check("only one record is created", len(ok) == 1, f"{len(ok)} created — {describe(results)}")
    check("no request crashes", not crashed, describe(crashed))


def s_payment():
    print("\n5 cashiers pay the full balance of the same invoice")
    inv = rows("""select i.id, i.totalAmount - coalesce(i.insuranceAmount,0) - coalesce((select sum(a.amount) from PaymentAllocation a where a.invoiceId=i.id),0)
                  from Invoice i where i.status in ('ISSUED','PARTIALLY_PAID') order by i.createdAt desc limit 1""")
    if not inv:
        return check("an open invoice exists", False)
    invoice_id, balance = inv[0][0], round(float(inv[0][1]), 2)
    results = race("recordPayment", [{"invoiceId": invoice_id, "amount": balance, "method": "CASH"}] * 5)
    print("    ↳ " + describe(results)[:300])
    ok, crashed = summarize(results)
    after = float(sql(f"""select i.totalAmount - coalesce(i.insuranceAmount,0) - coalesce((select sum(a.amount) from PaymentAllocation a where a.invoiceId=i.id),0)
                          from Invoice i where i.id='{invoice_id}'"""))
    check("exactly one payment is accepted", len(ok) == 1, f"{len(ok)} accepted — {describe(results)}")
    check("balance never goes negative", after > -0.01, f"balance now {after}")
    check("the rejected ones fail cleanly", not crashed, describe(crashed))


def s_invoice():
    print("\n3 concurrent 'Create invoice' clicks for the same unbilled charges")
    pat = rows("""select patientId, count(*) from ServiceCharge where status='UNBILLED'
                  group by patientId order by count(*) desc limit 1""")
    if not pat:
        return check("unbilled charges exist", False)
    patient_id, charges = pat[0]
    results = race("createInvoice", [{"patientId": patient_id, "type": "OPD", "issue": True}] * 3)
    print("    ↳ " + describe(results)[:300])
    ok, crashed = summarize(results)
    ids = [r["data"]["id"] for r in ok]
    lines = sql("select count(*) from InvoiceItem where invoiceId in ('" + "','".join(ids) + "')") if ids else "0"
    dup = "0" if len(ok) <= 1 else lines
    check("only one invoice is raised", len(ok) == 1, f"{len(ok)} invoices — {describe(results)}")
    check("no charge is billed twice", dup == "0", f"{dup} charges double-billed")
    check("losers fail cleanly", not crashed, describe(crashed))


def s_dispense():
    print("\n3 pharmacists dispense the same prescription")
    rx = rows("""select p.id from Prescription p where p.status = 'PRESCRIBED'
                 and not exists (select 1 from Dispense d where d.prescriptionId=p.id) order by p.prescribedAt desc limit 1""")
    if not rx:
        return check("an undispensed prescription exists", False)
    rx_id = rx[0][0]
    allocations = []
    for item_id, drug_id, qty in rows(f"select id, drugId, quantity from PrescriptionItem where prescriptionId='{rx_id}'"):
        batch = rows(f"""select id from DrugBatch where drugId='{drug_id}' and quantity >= {qty} and isActive=1
                         and expiryDate > now() order by expiryDate limit 1""")
        if batch:
            allocations.append({"prescriptionItemId": item_id, "batchId": batch[0][0], "quantity": int(qty)})
    if not allocations:
        return check("stock exists for the prescription", False)
    results = race("dispensePrescription", [{"prescriptionId": rx_id, "allocations": allocations}] * 3)
    print("    ↳ " + describe(results)[:300])
    ok, crashed = summarize(results)
    neg = sql("select count(*) from DrugBatch where quantity < 0")
    check("exactly one dispense goes through", len(ok) == 1, f"{len(ok)} dispenses — {describe(results)}")
    check("no batch goes negative", neg == "0", f"{neg} negative batches")
    check("losers fail cleanly", not crashed, describe(crashed))


def s_bed():
    print("\n4 nurses admit 4 different patients into the same free bed")
    bed = rows("""select b.id, b.wardId from Bed b join Ward w on w.id=b.wardId where b.status='AVAILABLE' and w.isActive=1 limit 1""")
    patients = rows("""select p.id from Patient p where p.deletedAt is null and not exists
                       (select 1 from Admission a where a.patientId=p.id and a.status='ADMITTED') order by rand() limit 4""")
    if not bed or len(patients) < 4:
        return check("a free bed and 4 patients exist", False)
    bed_id, ward_id = bed[0]
    payloads = [{"patientId": p[0], "wardId": ward_id, "bedId": bed_id, "type": "ELECTIVE", "reason": "Stress test admission"} for p in patients]
    results = race("admitPatient", payloads)
    print("    ↳ " + describe(results)[:300])
    ok, crashed = summarize(results)
    occupants = sql(f"select count(*) from Admission where bedId='{bed_id}' and status='ADMITTED'")
    check("only one patient gets the bed", len(ok) == 1 and occupants == "1", f"{len(ok)} admitted, {occupants} in bed — {describe(results)}")
    check("losers fail cleanly", not crashed, describe(crashed))


def s_same_patient_admit():
    print("\n3 concurrent admissions of the SAME patient into different beds")
    beds = rows("""select b.id, b.wardId from Bed b join Ward w on w.id=b.wardId where b.status='AVAILABLE' and w.isActive=1 limit 3""")
    patient = rows("""select p.id from Patient p where p.deletedAt is null and not exists
                      (select 1 from Admission a where a.patientId=p.id and a.status='ADMITTED') order by rand() limit 1""")
    if len(beds) < 3 or not patient:
        return check("3 free beds exist", False)
    payloads = [{"patientId": patient[0][0], "wardId": w, "bedId": b, "type": "ELECTIVE", "reason": "Stress test admission"} for b, w in beds]
    results = race("admitPatient", payloads)
    print("    ↳ " + describe(results)[:300])
    ok, crashed = summarize(results)
    stays = sql(f"select count(*) from Admission where patientId='{patient[0][0]}' and status='ADMITTED'")
    check("patient holds one bed only", stays == "1", f"{stays} open stays — {describe(results)}")
    check("losers fail cleanly", not crashed, describe(crashed))


def s_booking():
    print("\n6 clerks book 6 patients into the same OPD slot")
    doctor = sql("select id from DoctorProfile where isActive=1 order by createdAt limit 1") if has_column("DoctorProfile", "isActive") else sql("select id from DoctorProfile order by createdAt limit 1")
    patients = [r[0] for r in rows("select id from Patient where deletedAt is null order by rand() limit 6")]
    slot = None
    for offset in range(1, 10):
        date_iso = (datetime.date.today() + datetime.timedelta(days=offset)).isoformat()
        availability = call("getAvailability", {"doctorProfileId": doctor, "dateISO": date_iso})
        free = [s for s in (availability.get("data") or {}).get("slots", []) if s.get("available", 0) > 0 and s.get("capacity") == 1]
        if free:
            slot = (date_iso, free[0]["startMinute"])
            break
    if not slot:
        return check("a free slot exists", False)
    payloads = [{"patientId": p, "doctorProfileId": doctor, "dateISO": slot[0], "startMinute": slot[1]} for p in patients]
    results = race("createAppointment", payloads)
    print("    ↳ " + describe(results)[:300])
    ok, crashed = summarize(results)
    check("exactly one booking wins", len(ok) == 1, f"{len(ok)} booked — {describe(results)}")
    check("losers fail cleanly", not crashed, describe(crashed))


_COLUMNS = {}


def has_column(table, column):
    key = (table, column)
    if key not in _COLUMNS:
        _COLUMNS[key] = sql(f"select count(*) from information_schema.columns where table_schema='hms' and table_name='{table}' and column_name='{column}'") == "1"
    return _COLUMNS[key]


def public_free_slot():
    doctors = [r[0] for r in rows("select id from DoctorProfile where isActive=1 order by createdAt")]
    for doctor in doctors:
        for offset in range(1, 10):
            date_iso = (datetime.date.today() + datetime.timedelta(days=offset)).isoformat()
            result = call("getPublicSlots", {"doctorProfileId": doctor, "dateISO": date_iso}, "/book", anonymous=True, ip="10.9.0.1")
            free = [s for s in (result.get("data") or {}).get("slots", []) if s.get("available")]
            if free:
                return doctor, date_iso, free[0]["startMinute"]
    return None


def visitor(index, doctor, date_iso, minute, **extra):
    payload = {
        "doctorProfileId": doctor, "dateISO": date_iso, "startMinute": minute,
        "firstName": "Visitor", "lastName": f"Race{index:02d}{random.randint(100, 999)}",
        "phone": f"9{random.randint(100000000, 999999999)}", "email": "", "gender": "FEMALE",
        "dateOfBirth": "", "reason": "Stress test", "consent": True, "website": "",
    }
    payload.update(extra)
    return payload


def s_public_booking():
    print("\n8 anonymous visitors book the same public slot at once")
    found = public_free_slot()
    if not found:
        return check("a free public slot exists", False)
    doctor, date_iso, minute = found
    capacity = int(sql(f"select coalesce(max(maxPatients),1) from DoctorSchedule where doctorProfileId='{doctor}'") or 1)
    payloads = [visitor(i, doctor, date_iso, minute) for i in range(8)]
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda ip_p: call("bookPublicAppointment", ip_p[1], "/book", anonymous=True, ip=f"10.8.0.{ip_p[0]}"), enumerate(payloads)))
    print("    ↳ " + describe(results)[:300])
    ok, crashed = summarize(results)
    check("slot is never oversold", 1 <= len(ok) <= capacity, f"{len(ok)} booked, capacity {capacity}")
    check("losers fail cleanly", not crashed, describe(crashed))
    names = "','".join(p["lastName"] for p in payloads)
    orphans = sql(f"select count(*) from Patient p where p.lastName in ('{names}') and not exists (select 1 from Appointment a where a.patientId=p.id)")
    check("no orphan patient records from losing bookings", orphans == "0", f"{orphans} orphans")


def s_public_abuse():
    print("\nPublic booking abuse: honeypot, validation, rate limit")
    found = public_free_slot()
    if not found:
        return check("a free public slot exists", False)
    doctor, date_iso, minute = found
    bot = call("bookPublicAppointment", visitor(0, doctor, date_iso, minute, website="http://spam"), "/book", anonymous=True, ip="10.7.0.1")
    check("honeypot submissions are refused", not bot.get("ok"), bot.get("error", ""))
    bad = call("bookPublicAppointment", visitor(0, doctor, date_iso, minute, phone="12345", consent=False), "/book", anonymous=True, ip="10.7.0.2")
    check("server re-validates input", bad.get("code") == "VALIDATION" and "phone" in (bad.get("fieldErrors") or {}), json.dumps(bad)[:160])
    far = (datetime.date.today() + datetime.timedelta(days=90)).isoformat()
    beyond = call("bookPublicAppointment", visitor(0, doctor, far, minute), "/book", anonymous=True, ip="10.7.0.3")
    check("bookings beyond 30 days are refused", not beyond.get("ok"), beyond.get("error", ""))
    flood = [call("bookPublicAppointment", visitor(i, doctor, date_iso, minute, phone="12"), "/book", anonymous=True, ip="10.7.0.9") for i in range(10)]
    limited = [r for r in flood if r.get("code") == "RATE_LIMITED"]
    check("one address is throttled after 8 attempts", len(limited) == 2, f"{len(limited)} throttled")


def s_login_bruteforce():
    print("\n25 parallel wrong-password logins against one account")
    email = "auditor@digitalfueled.com"
    sql(f"update User set failedLoginAttempts=0, lockedUntil=null where email='{email}'")

    def attempt(i):
        jar = f"/tmp/bf-{i}.txt"
        token = json.loads(subprocess.run(["curl", "-s", "-c", jar, f"{BASE}/api/auth/csrf"], capture_output=True, text=True).stdout)["csrfToken"]
        subprocess.run(["curl", "-s", "-o", "/dev/null", "-b", jar, "-c", jar, "-H", f"X-Forwarded-For: 10.6.{i}.1", "-X", "POST",
                        f"{BASE}/api/auth/callback/credentials", "--data-urlencode", f"csrfToken={token}",
                        "--data-urlencode", f"email={email}", "--data-urlencode", "password=wrong-password"], capture_output=True)
        return "session-token" in open(jar).read()

    with ThreadPoolExecutor(max_workers=25) as pool:
        sessions = list(pool.map(attempt, range(25)))
    attempts, locked = rows(f"select failedLoginAttempts, lockedUntil > now() from User where email='{email}'")[0]
    check("no wrong password ever yields a session", not any(sessions))
    check("account locks despite parallel guesses", locked == "1", f"attempts={attempts} locked={locked}")
    sql(f"update User set failedLoginAttempts=0, lockedUntil=null where email='{email}'")


def s_burst():
    print("\nRead burst: 120 requests, 30 concurrent (staff pages + public site)")
    paths = ["/dashboard", "/patients", "/billing", "/appointments", "/ipd", "/pharmacy", "/", "/book", "/our-doctors", "/specialities"] * 12

    def fetch(path):
        try:
            started = datetime.datetime.now()
            urllib.request.urlopen(urllib.request.Request(BASE + path, headers={"Cookie": COOKIE}), timeout=120).read()
            return (datetime.datetime.now() - started).total_seconds()
        except Exception as error:  # noqa: BLE001
            return str(error)

    with ThreadPoolExecutor(max_workers=30) as pool:
        results = list(pool.map(fetch, paths))
    errors = [r for r in results if isinstance(r, str)]
    times = sorted(r for r in results if not isinstance(r, str))
    p95 = times[int(len(times) * 0.95) - 1] if times else 0
    check("no request fails under burst", not errors, "; ".join(sorted(set(errors))[:3]))
    print(f"    p50 {times[len(times)//2]:.2f}s  p95 {p95:.2f}s  max {times[-1]:.2f}s" if times else "")


SCENARIOS = {
    "registration": s_registration, "duplicate": s_duplicate_registration, "payment": s_payment,
    "invoice": s_invoice, "dispense": s_dispense, "bed": s_bed, "same_patient": s_same_patient_admit,
    "booking": s_booking, "public_booking": s_public_booking, "public_abuse": s_public_abuse,
    "login_bruteforce": s_login_bruteforce, "burst": s_burst,
}


def main():
    global COOKIE
    COOKIE = login("admin@digitalfueled.com")
    if "session-token" not in COOKIE:
        sys.exit("login failed")
    invoice = sql("select id from Invoice limit 1")
    rx = sql("select id from Prescription limit 1")
    warm(["/book", "/patients/new", "/appointments/new", "/ipd/new", f"/billing/{invoice}", "/billing/charges", f"/pharmacy/{rx}"])
    discover()
    needed = ["createPatient", "recordPayment", "createInvoice", "dispensePrescription", "admitPatient", "createAppointment", "getAvailability", "getPublicSlots", "bookPublicAppointment"]
    missing = [n for n in needed if n not in ACTIONS]
    if missing:
        print("missing action ids:", missing)
    server_log = os.environ.get("SERVER_LOG")
    log_offset = os.path.getsize(server_log) if server_log and os.path.exists(server_log) else 0
    chosen = sys.argv[1:] or list(SCENARIOS)
    for name in chosen:
        try:
            SCENARIOS[name]()
        except KeyError as error:
            check(f"{name}: action available", False, str(error))
    if server_log and os.path.exists(server_log):
        with open(server_log, errors="ignore") as handle:
            handle.seek(log_offset)
            tail = handle.read()
        noisy = sorted({line.strip()[:120] for line in tail.splitlines() if re.search(r"prisma:error|Code: `\d+`|\[action\]|⨯|Unhandled", line)})
        print("\nServer log during the run")
        check("server logged no database or unhandled errors", not noisy, " | ".join(noisy[:4]))
    print(f"\n{passed} passed, {len(failed)} failed")
    if failed:
        print("failed: " + "; ".join(failed))
        sys.exit(1)


main()
