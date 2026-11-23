"""Browser check of the wrap-up features: password reset (self-service + helpdesk),
invalid-field outline, OT reschedule (incl. conflict), roster cancel, bulk attendance,
crossmatch bench result, store locations, self-service leave, patient-page fixes,
shared rate-limit store. Needs a fresh seed and the server log at SERVER_LOG."""
import asyncio, os, re, subprocess, sys, time
from playwright.async_api import async_playwright, expect

BASE = os.environ.get("BASE", "http://127.0.0.1:3000")
SERVER_LOG = os.environ.get("SERVER_LOG", "/tmp/server.log")
PW = "DigitalFueled#2026"
def q(sql): return subprocess.run(["mariadb","-N","-B","-uhms","-phms_pass","hms","-e",sql],capture_output=True,text=True).stdout.strip()
results = []
def check(name, ok, detail=""):
    results.append(bool(ok)); print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""), flush=True)

async def login(page, email, password=PW):
    await page.goto(BASE + "/login")
    await page.fill("input[type=email]", email); await page.fill("input[type=password]", password)
    await page.keyboard.press("Enter")
    await page.wait_for_url(lambda u: "/login" not in u, timeout=60000)

async def logout(ctx):
    await ctx.clear_cookies()

def last_reset_link():
    text = open(SERVER_LOG, encoding="utf-8", errors="ignore").read()
    links = re.findall(r"https?://\S+/reset-password\?token=[A-Za-z0-9_-]+", text)
    return re.sub(r"^https?://[^/]+", BASE, links[-1]) if links else None

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1440, "height": 900}); page = await ctx.new_page()
        errs = []; page.on("pageerror", lambda e: errs.append(str(e)[:200]))

        # ── 1. Self-service password reset ───────────────────────────────────
        await page.goto(BASE + "/login")
        await page.get_by_role("link", name="Forgot your password?").click()
        await page.wait_for_url("**/forgot-password")
        await page.get_by_role("button", name="Email me a reset link").click()
        await expect(page.get_by_text("Email is required")).to_be_visible()
        check("forgot: empty email shows inline error", True)
        tokens_before = q("select count(*) from PasswordResetToken")
        await page.fill("#forgot-email", "nobody@digitalfueled.com")
        await page.get_by_role("button", name="Email me a reset link").click()
        await expect(page.get_by_text("a reset link is on its way")).to_be_visible()
        generic = await page.get_by_role("status").inner_text()
        check("forgot: unknown address gets the generic reply, no token", q("select count(*) from PasswordResetToken") == tokens_before)
        await page.get_by_role("button", name="Use another address").click()
        await page.fill("#forgot-email", "dr.menon@digitalfueled.com")
        await page.get_by_role("button", name="Email me a reset link").click()
        await expect(page.get_by_text("a reset link is on its way")).to_be_visible()
        same = (await page.get_by_role("status").inner_text()).split("Sent for")[0] == generic.split("Sent for")[0]
        check("forgot: known address gets the identical reply", same)
        time.sleep(0.5)
        link = last_reset_link()
        check("forgot: link written to the mail outbox (no SMTP)", bool(link), (link or "")[:70])

        await page.goto(link)
        await page.fill("#reset-password", "short"); await page.fill("#reset-confirm", "short")
        await page.get_by_role("button", name="Set new password").click()
        await expect(page.locator("[data-slot=field-error]").first).to_be_visible()
        check("reset: weak password rejected inline", True, (await page.locator("[data-slot=field-error]").first.inner_text())[:60])
        await page.fill("#reset-password", "NewPass#2026x"); await page.fill("#reset-confirm", "NewPass#2026y")
        await page.get_by_role("button", name="Set new password").click()
        await expect(page.get_by_text("Passwords do not match")).to_be_visible()
        check("reset: mismatch rejected inline", True)
        await page.fill("#reset-confirm", "NewPass#2026x")
        await page.get_by_role("button", name="Set new password").click()
        await expect(page.get_by_text("Password updated")).to_be_visible(timeout=20000)
        check("reset: valid password accepted", True)
        await page.goto(link)
        check("reset: used link is refused", await page.get_by_text("This link can't be used").is_visible())
        await login(page, "dr.menon@digitalfueled.com", "NewPass#2026x")
        check("reset: sign-in works with the new password", "/login" not in page.url)
        await logout(ctx)

        # ── 2. Helpdesk reset link (admin) ───────────────────────────────────
        await login(page, "admin@digitalfueled.com")
        await page.goto(BASE + "/admin/users"); await page.wait_for_load_state("networkidle")
        await page.get_by_role("button", name="Actions for Kavita Rane").first.click()
        await page.get_by_role("menuitem", name="Send reset link").click()
        await page.get_by_role("button", name="Create and email link").click()
        field = page.get_by_role("dialog").locator("input[readonly]")
        await expect(field).to_be_visible(timeout=15000)
        val = await field.input_value()
        admin_id = q("select id from User where email='admin@digitalfueled.com'")
        check("helpdesk: link shown once and token recorded with issuer",
              "/reset-password?token=" in val and q(f"select count(*) from PasswordResetToken where createdBy='{admin_id}' and usedAt is null") == "1")
        await page.keyboard.press("Escape")

        # ── 3. Invalid-field outline ────────────────────────────────────────
        await page.goto(BASE + "/procurement"); await page.wait_for_load_state("networkidle")
        await page.get_by_role("button", name="New vendor").click()
        dlg = page.get_by_role("dialog"); await dlg.get_by_role("button", name="Save").click()
        await page.wait_for_timeout(400)
        inv = await dlg.locator("input[aria-invalid=true]").count()
        border = await dlg.locator("input").first.evaluate("e => getComputedStyle(e).borderColor")
        check("forms: invalid inputs get aria-invalid + red border", inv >= 2, f"{inv} flagged, border {border}")
        await dlg.locator("input").first.fill("VND-77")
        await page.wait_for_timeout(300)
        check("forms: outline clears once corrected", await dlg.locator("input").first.get_attribute("aria-invalid") is None)
        await page.keyboard.press("Escape")

        # ── 4. OT reschedule + conflict ─────────────────────────────────────
        c1 = q("select id from SurgicalCase where caseNo='OT-26-00001'")
        c2 = q("select id from SurgicalCase where caseNo='OT-26-00002'")
        ot1 = q("select theatreId from SurgicalCase where caseNo='OT-26-00001'")
        await page.goto(f"{BASE}/ot/{c1}"); await page.wait_for_load_state("networkidle")
        await page.get_by_role("button", name="Reschedule").click()
        d = page.get_by_role("dialog")
        await d.locator("#reschedule-start").fill("2026-11-23T10:00")
        await d.get_by_role("button", name="Save new time").click()
        await expect(d).to_be_hidden(timeout=15000)
        check("ot: case moved", q(f"select date(plannedStart) from SurgicalCase where id='{c1}'") == "2026-11-23")
        await page.goto(f"{BASE}/ot/{c2}"); await page.wait_for_load_state("networkidle")
        await page.get_by_role("button", name="Reschedule").click()
        d = page.get_by_role("dialog")
        await d.locator("#reschedule-start").fill("2026-11-23T10:30")
        await d.get_by_role("combobox").click()
        await page.get_by_role("option", name=re.compile(r"^OT-1 ")).click()
        await d.get_by_role("button", name="Save new time").click()
        await expect(d.get_by_text("already booked")).to_be_visible(timeout=15000)
        save_disabled = await d.get_by_role("button", name="Save new time").is_disabled()
        check("ot: overlap detected, save blocked until acknowledged", save_disabled)
        await d.get_by_role("checkbox").click()
        await d.get_by_role("button", name="Save new time").click()
        await expect(d).to_be_hidden(timeout=15000)
        check("ot: deliberate overbooking saved", q(f"select theatreId from SurgicalCase where id='{c2}'") == ot1)

        # ── 5. Roster cancel ────────────────────────────────────────────────
        await page.goto(BASE + "/hr/roster"); await page.wait_for_load_state("networkidle")
        before = int(q("select count(*) from RosterEntry where status='CANCELLED'"))
        await page.get_by_role("button", name=re.compile(r"^Cancel duty:")).first.click()
        await page.get_by_role("alertdialog").get_by_role("button", name="Cancel duty").click()
        await page.wait_for_timeout(2500)
        check("roster: duty cancelled", int(q("select count(*) from RosterEntry where status='CANCELLED'")) == before + 1)

        # ── 6. Bulk attendance ──────────────────────────────────────────────
        day_q = q("select date(date_add(min(date), interval -1 day)) from AttendanceRecord") or "2026-11-01"
        await page.goto(f"{BASE}/hr/attendance?date={day_q}"); await page.wait_for_load_state("networkidle")
        btn = page.get_by_role("button", name=re.compile(r"Mark unmarked \(\d+\)"))
        n = int(re.search(r"\((\d+)\)", await btn.inner_text()).group(1))
        day = await page.locator("input[name=date]").input_value()
        before = int(q(f"select count(*) from AttendanceRecord where date(date)='{day}'"))
        await btn.click(); d = page.get_by_role("dialog")
        await d.get_by_role("button", name="Clear").click()
        await d.get_by_role("button", name=re.compile(r"^Save 0 records")).click()
        await expect(d.get_by_text("Nothing to mark")).to_be_visible()
        check("attendance: empty selection rejected by zod", True)
        await d.get_by_role("button", name="Select all").click()
        await d.get_by_role("button", name=re.compile(r"^Save \d+ record")).click()
        await expect(d).to_be_hidden(timeout=20000)
        after = int(q(f"select count(*) from AttendanceRecord where date(date)='{day}'"))
        check("attendance: everyone unmarked saved in one go", after == before + n, f"{before} → {after} (n={n})")

        # ── 7. Crossmatch bench result ──────────────────────────────────────
        req = q("select r.id from CrossMatch c join TransfusionRequest r on r.id=c.requestId where c.status='COMPATIBLE' limit 1")
        xm = q(f"select id from CrossMatch where requestId='{req}' and status='COMPATIBLE' limit 1")
        unit = q(f"select unitId from CrossMatch where id='{xm}'")
        await page.goto(f"{BASE}/blood-bank/{req}"); await page.wait_for_load_state("networkidle")
        await page.get_by_role("button", name="Bench result").first.click()
        d = page.get_by_role("dialog")
        await d.locator("#xm-notes").fill("AHG phase 2+ agglutination; antibody screen sent.")
        await d.get_by_role("button", name="Record result").click()
        await expect(d).to_be_hidden(timeout=15000)
        check("bloodbank: bench result recorded, unit back in stock",
              q(f"select status from CrossMatch where id='{xm}'") == "INCOMPATIBLE" and q(f"select status from BloodUnit where id='{unit}'") == "AVAILABLE")

        # ── 8. Store locations ─────────────────────────────────────────────
        await page.goto(BASE + "/inventory"); await page.wait_for_load_state("networkidle")
        await page.get_by_role("button", name="Stores").click(); d = page.get_by_role("dialog")
        await d.get_by_role("button", name="Add store").click()
        await expect(d.get_by_text("Give the store a code")).to_be_visible()
        await d.locator("#store-code").fill("qa1"); await d.locator("#store-name").fill("OT sub-store")
        await d.get_by_role("button", name="Add store").click()
        await page.wait_for_timeout(2500)
        check("inventory: store added (code upper-cased)", q("select count(*) from StoreLocation where code='QA1' and name='OT sub-store'") == "1")
        await d.get_by_role("button", name=re.compile(r"QA1")).click()
        await d.get_by_role("switch").click()
        await d.get_by_role("button", name="Save changes").click()
        await page.wait_for_timeout(2500)
        check("inventory: store edited (deactivated)", q("select isActive from StoreLocation where code='QA1'") == "0")
        await page.keyboard.press("Escape")

        # ── 9. Patient page fixes ──────────────────────────────────────────
        admitted = q("select patientId from Admission where status='ADMITTED' limit 1")
        await page.goto(f"{BASE}/patients/{admitted}"); await page.wait_for_load_state("networkidle")
        check("patient: no 'Admit' for an admitted patient", await page.get_by_role("link", name="Admit").count() == 0)
        free = q("""select p.id from Patient p where p.deletedAt is null
          and not exists (select 1 from Admission a where a.patientId=p.id and a.status='ADMITTED')
          and not exists (select 1 from Appointment x where x.patientId=p.id and x.status in ('BOOKED','CHECKED_IN','IN_CONSULTATION'))
          and not exists (select 1 from Invoice i where i.patientId=p.id and i.status in ('ISSUED','PARTIALLY_PAID') and i.balanceAmount>0)
          limit 1""")
        q(f"update Patient set notes='Allergic to penicillin.' where id='{free}'")
        await page.goto(f"{BASE}/patients/{free}"); await page.wait_for_load_state("networkidle")
        check("patient: 'Admit' offered otherwise", await page.get_by_role("link", name="Admit").count() == 1)
        await page.get_by_role("button", name="Archive").first.click()
        d = page.get_by_role("dialog"); await d.locator("#archive-reason").fill("Duplicate registration")
        await d.get_by_role("button", name=re.compile("Archive")).last.click()
        await page.wait_for_timeout(2500)
        notes = q(f"select notes from Patient where id='{free}'")
        check("patient: archive appends to notes", "Allergic to penicillin." in notes and "Duplicate registration" in notes, notes.replace("\\n", " ")[:90])
        await page.reload(); await page.wait_for_load_state("networkidle")
        check("patient: no 'Admit' for an archived patient", await page.get_by_role("link", name="Admit").count() == 0)
        await logout(ctx)

        # ── 10. Self-service leave (nurse, no HR permission) ───────────────
        await login(page, "nurse.k@digitalfueled.com")
        await page.goto(BASE + "/profile"); await page.wait_for_load_state("networkidle")
        check("leave: 'My leave' card on profile", await page.get_by_text("My leave").is_visible())
        await page.get_by_role("button", name="Apply for leave").click(); d = page.get_by_role("dialog")
        await d.get_by_role("combobox").last.click()
        await page.get_by_role("option").first.click()
        dates = d.locator("input[type=date]")
        await dates.nth(0).fill("2026-12-14"); await dates.nth(1).fill("2026-12-15")
        await d.locator("textarea").fill("Family function out of town")
        await d.get_by_role("button", name="Apply").click()
        await expect(d).to_be_hidden(timeout=20000)
        nurse_emp = q("select e.id from EmployeeProfile e join User u on u.id=e.userId where u.email='nurse.k@digitalfueled.com'")
        reqno = q(f"select requestNo from LeaveRequest where employeeId='{nurse_emp}' and status='PENDING' order by createdAt desc limit 1")
        check("leave: nurse applied for own leave", bool(reqno), reqno)
        page.once("dialog", lambda dialog: asyncio.ensure_future(dialog.accept()))
        await page.get_by_role("button", name=re.compile("Withdraw")).first.click()
        await page.wait_for_timeout(2500)
        check("leave: nurse withdrew it", q(f"select status from LeaveRequest where requestNo='{reqno}'") == "CANCELLED")
        await logout(ctx)

        # ── 11. Shared rate-limit store ────────────────────────────────────
        check("rate limit: counters live in the database", int(q("select count(*) from RateLimitBucket where `key` like 'login:%'") or 0) >= 1)

        check("no client-side exceptions", not errs, "; ".join(errs)[:200])
        await b.close()
    print(f"\n{sum(results)}/{len(results)} passed"); sys.exit(0 if all(results) else 1)

asyncio.run(main())
