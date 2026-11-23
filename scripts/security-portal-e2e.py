"""Browser check of: two-factor sign-in (enrol, sign in, replay, recovery codes,
admin reset, turn off), idle auto sign-out, printable lab/imaging reports (staff
and patient access rules), and patient-portal booking/cancellation.
Needs a fresh seed and a production server at BASE."""
import asyncio, base64, hashlib, hmac, os, re, struct, subprocess, time
from playwright.async_api import async_playwright, expect

BASE = os.environ.get("BASE", "http://127.0.0.1:3000")
PW = "DigitalFueled#2026"
def q(sql): return subprocess.run(["mariadb","-N","-B","-uhms","-phms_pass","hms","-e",sql],capture_output=True,text=True).stdout.strip()
results = []
SERVER_LOG = os.environ.get("SERVER_LOG")
def server_errors():
    if not SERVER_LOG or not os.path.exists(SERVER_LOG): return 0
    return sum(1 for line in open(SERVER_LOG, errors="ignore") if line.startswith("⨯"))
def check(name, ok, detail=""):
    results.append(bool(ok)); print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""), f"[server ⨯ {server_errors()}]" if SERVER_LOG else "", flush=True)

def totp(secret, step):
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    h = hmac.new(key, struct.pack(">Q", step), hashlib.sha1).digest()
    o = h[-1] & 15
    return str((struct.unpack(">I", h[o:o+4])[0] & 0x7fffffff) % 1_000_000).zfill(6)
def step_now(): return int(time.time() // 30)

async def password_step(page, email, password=PW):
    await page.goto(BASE + "/login")
    await page.fill("input[type=email]", email); await page.fill("input[type=password]", password)
    await page.keyboard.press("Enter")

async def login(page, email, password=PW):
    await password_step(page, email, password)
    await page.wait_for_url(lambda u: "/login" not in u, timeout=60000)

KH = "dr.khanna@digitalfueled.com"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        async def fresh():
            ctx = await b.new_context(viewport={"width": 1440, "height": 900})
            page = await ctx.new_page(); page.on("pageerror", lambda e: errs.append(str(e)[:200]))
            return ctx, page

        # ── 1. Enrol ──────────────────────────────────────────────────────────
        ctx, page = await fresh()
        await login(page, KH)
        await page.goto(BASE + "/profile")
        await page.get_by_role("button", name="Set up two-factor sign-in").click()
        secret = (await page.get_by_test_id("totp-secret").inner_text()).replace(" ", "")
        qr = await page.locator("img[alt^='QR code']").count()
        check("2fa: QR code and manual key shown", qr == 1 and len(secret) == 32, f"key {secret[:8]}…")
        await page.fill("#tf-confirm-code", "12345")
        await page.get_by_role("button", name="Turn on").click()
        await expect(page.locator("[data-slot=field-error]")).to_be_visible()
        check("2fa: malformed code rejected inline", await page.locator("#tf-confirm-code[aria-invalid=true]").count() == 1)
        wrong = "000000" if totp(secret, step_now()) != "000000" else "111111"
        await page.fill("#tf-confirm-code", wrong)
        await page.get_by_role("button", name="Turn on").click()
        await expect(page.get_by_text("That code didn't match")).to_be_visible()
        check("2fa: wrong code refused, still off", q(f"select twoFactorEnabled from User where email='{KH}'") == "0")
        await page.fill("#tf-confirm-code", totp(secret, step_now()))
        await page.get_by_role("button", name="Turn on").click()
        await expect(page.get_by_test_id("recovery-codes")).to_be_visible(timeout=15000)
        codes = [c.strip() for c in await page.get_by_test_id("recovery-codes").locator("li").all_inner_texts()]
        row = q(f"select twoFactorEnabled, left(twoFactorSecret,3), twoFactorRecoveryCodes from User where email='{KH}'").split("\t")
        check("2fa: turned on, 10 recovery codes shown once", row[0] == "1" and len(codes) == 10, codes[0])
        check("2fa: secret encrypted at rest, recovery codes hashed", row[1] == "v1." and secret not in row[2] and codes[0] not in row[2] and codes[0].replace("-", "") not in row[2])
        await page.get_by_role("button", name="I've saved them").click()
        await expect(page.get_by_text("10 recovery codes left")).to_be_visible()
        check("2fa: profile shows On + codes left", True)
        await ctx.close()

        # ── 2. Sign in with the app ──────────────────────────────────────────
        ctx, page = await fresh()
        await password_step(page, KH)
        await expect(page.locator("#login-otp")).to_be_visible(timeout=20000)
        check("login: password alone asks for the code (no session yet)", "/login" in page.url and not any(c["name"].endswith("session-token") for c in await ctx.cookies()))
        await page.fill("#login-otp", "999999" if totp(secret, step_now()) != "999999" else "888888")
        await page.get_by_role("button", name="Verify and sign in").click()
        await expect(page.get_by_text("That code didn't work")).to_be_visible(timeout=20000)
        check("login: wrong code refused and counted towards lockout", q(f"select failedLoginAttempts from User where email='{KH}'") == "1")
        good = totp(secret, step_now() + 1)
        await page.fill("#login-otp", good)
        await page.get_by_role("button", name="Verify and sign in").click()
        await page.wait_for_url(lambda u: "/login" not in u, timeout=30000)
        audit = q(f"select summary from AuditLog where actorEmail='{KH}' and action='LOGIN' order by createdAt desc limit 1")
        check("login: correct code signs in, counter cleared, audited", q(f"select failedLoginAttempts from User where email='{KH}'") == "0" and "two-factor: app" in audit, audit)
        kh_ctx, kh_page = ctx, page

        ctx, page = await fresh()
        await password_step(page, KH)
        await expect(page.locator("#login-otp")).to_be_visible(timeout=20000)
        await page.fill("#login-otp", good)
        await page.get_by_role("button", name="Verify and sign in").click()
        await expect(page.get_by_text("That code didn't work")).to_be_visible(timeout=20000)
        check("login: the same code can't be replayed", "/login" in page.url)

        # ── 3. Recovery code ─────────────────────────────────────────────────
        await page.get_by_role("button", name="Use a recovery code instead").click()
        await page.fill("#login-otp", codes[0].upper())
        await page.get_by_role("button", name="Verify and sign in").click()
        await page.wait_for_url(lambda u: "/login" not in u, timeout=30000)
        left = q(f"select json_length(twoFactorRecoveryCodes) from User where email='{KH}'")
        check("recovery: a recovery code signs in and is used up", left == "9", f"{left} left")
        await ctx.close()
        ctx, page = await fresh()
        await password_step(page, KH)
        await expect(page.locator("#login-otp")).to_be_visible(timeout=20000)
        await page.get_by_role("button", name="Use a recovery code instead").click()
        await page.fill("#login-otp", codes[0])
        await page.get_by_role("button", name="Verify and sign in").click()
        await expect(page.get_by_text("That code didn't work")).to_be_visible(timeout=20000)
        check("recovery: a used recovery code is refused", True)
        await ctx.close()

        # ── 4. Admin reset ───────────────────────────────────────────────────
        kh_name = q(f"select name from User where email='{KH}'")
        ctx, page = await fresh()
        await login(page, "admin@digitalfueled.com")
        await page.goto(BASE + "/admin/users?q=khanna"); await page.wait_for_load_state("networkidle")
        row_text = await page.locator("tr", has_text=KH).inner_text()
        check("admin: users list shows the 2FA badge", "2FA" in row_text)
        tv_before = q(f"select tokenVersion from User where email='{KH}'")
        await page.get_by_role("button", name=f"Actions for {kh_name}").click()
        await page.get_by_role("menuitem", name="Reset two-factor").click()
        await page.get_by_role("dialog").get_by_role("button", name="Reset two-factor").click()
        await expect(page.get_by_text("Two-factor sign-in reset for")).to_be_visible(timeout=15000)
        row = q(f"select twoFactorEnabled, twoFactorSecret is null, tokenVersion from User where email='{KH}'").split("\t")
        check("admin: reset clears 2FA and revokes sessions", row[0] == "0" and row[1] == "1" and int(row[2]) == int(tv_before) + 1)
        await kh_page.goto(BASE + "/dashboard")
        check("admin: the user's open session is signed out", "/login" in kh_page.url, kh_page.url[-40:])
        await kh_ctx.close(); await ctx.close()

        # ── 5. Re-enrol, then turn off with password + recovery code ─────────
        ctx, page = await fresh()
        await login(page, KH)  # password only again
        check("after reset: password alone signs in", "/login" not in page.url)
        await page.goto(BASE + "/profile")
        await page.get_by_role("button", name="Set up two-factor sign-in").click()
        secret2 = (await page.get_by_test_id("totp-secret").inner_text()).replace(" ", "")
        await page.fill("#tf-confirm-code", totp(secret2, step_now()))
        await page.get_by_role("button", name="Turn on").click()
        await expect(page.get_by_test_id("recovery-codes")).to_be_visible(timeout=15000)
        codes2 = [c.strip() for c in await page.get_by_test_id("recovery-codes").locator("li").all_inner_texts()]
        check("re-enrol: new secret and new codes", secret2 != secret and codes2[0] not in codes)
        await page.get_by_role("button", name="I've saved them").click()
        await page.get_by_role("button", name="Turn off").click()
        await page.fill("#tf-disable-password", "wrong-password")
        await page.fill("#tf-disable-code", codes2[1])
        await page.get_by_role("dialog").get_by_role("button", name="Turn off").click()
        await expect(page.get_by_text("Incorrect password")).to_be_visible()
        check("turn off: wrong password refused", q(f"select twoFactorEnabled from User where email='{KH}'") == "1")
        await page.fill("#tf-disable-password", PW)
        await page.get_by_role("dialog").get_by_role("button", name="Turn off").click()
        await expect(page.get_by_text("Two-factor sign-in is off")).to_be_visible(timeout=15000)
        row = q(f"select twoFactorEnabled, twoFactorSecret is null, twoFactorRecoveryCodes is null from User where email='{KH}'")
        check("turn off: password + recovery code turns it off and wipes the secret", row == "0\t1\t1", row)
        await ctx.close()

        # ── 6. Idle sign-out ─────────────────────────────────────────────────
        ctx, page = await fresh()
        await page.clock.install()
        await login(page, "reception@digitalfueled.com")
        await page.goto(BASE + "/appointments"); await page.wait_for_load_state("networkidle")
        await page.clock.fast_forward("14:05")
        await expect(page.get_by_test_id("idle-warning")).to_be_visible(timeout=10000)
        check("idle: warning with countdown after 14 min", "signed out in" in await page.get_by_test_id("idle-warning").inner_text())
        await page.get_by_role("button", name="Stay signed in").click()
        await page.clock.fast_forward("00:30")
        await page.wait_for_timeout(1500)
        check("idle: 'Stay signed in' keeps the session", await page.get_by_test_id("idle-warning").count() == 0 and "/appointments" in page.url)
        await page.clock.fast_forward("14:05")
        await expect(page.get_by_test_id("idle-warning")).to_be_visible(timeout=10000)
        await page.clock.fast_forward("01:05")
        await page.wait_for_url("**/login?reason=idle**", timeout=30000)
        notice = await page.get_by_test_id("login-notice").inner_text()
        check("idle: signed out at 15 min, back-link kept, notice shown", "callbackUrl=%2Fappointments" in page.url and "idle" in notice)
        await page.goto(BASE + "/appointments")
        check("idle: the session is really gone", "/login" in page.url)
        await ctx.close()

        # ── 7. Printable reports ─────────────────────────────────────────────
        def order_id(no): return q(f"select id from ClinicalOrder where orderNo='{no}'")
        verified_lab = q("select o.id from ClinicalOrder o where o.type='LAB' and not exists (select 1 from LabOrderItem i where i.orderId=o.id and i.status<>'VERIFIED') and exists (select 1 from LabOrderItem i where i.orderId=o.id) limit 1")
        provisional_lab = q("select o.id from ClinicalOrder o join Patient p on p.id=o.patientId where o.type='LAB' and p.userId is null and exists (select 1 from LabOrderItem i where i.orderId=o.id and i.status='RESULTED') limit 1")
        study = q("select id from RadiologyStudy where status='VERIFIED' limit 1")
        ctx, page = await fresh()
        await login(page, "lab@digitalfueled.com")
        r = await page.goto(f"{BASE}/print/lab/{verified_lab}")
        body = (await page.locator("main").inner_text()).lower()
        check("print lab: verified report renders for lab staff", r.status == 200 and "laboratory report" in body and "end of report" in body and "provisional" not in body)
        r = await page.goto(f"{BASE}/print/lab/{provisional_lab}")
        body = (await page.locator("main").inner_text()).lower()
        check("print lab: unverified results are marked provisional", r.status == 200 and "provisional" in body and "not verified" in body)
        await page.goto(f"{BASE}/lab/{verified_lab}")
        await expect(page.get_by_role("link", name="Print report")).to_be_visible(timeout=20000)
        check("print lab: 'Print report' button on the lab order", await page.get_by_role("link", name="Print report").count() == 1)
        await ctx.close()
        ctx, page = await fresh()
        await login(page, "radiology@digitalfueled.com")
        r = await page.goto(f"{BASE}/print/radiology/{study}")
        body = (await page.locator("main").inner_text()).lower()
        check("print imaging: verified report renders", r.status == 200 and "imaging report" in body and "impression" in body and "preliminary" not in body)
        await ctx.close()
        ctx, page = await fresh()
        await login(page, "reception@digitalfueled.com")
        r = await page.goto(f"{BASE}/print/lab/{verified_lab}")
        check("print: staff without lab access get 404", r.status == 404)
        await ctx.close()

        own = order_id("ORD-26-000004")
        ctx, page = await fresh()
        await login(page, "patient@digitalfueled.com")
        r = await page.goto(f"{BASE}/print/lab/{own}")
        check("portal print: own but unverified results are not printable", r.status == 404)
        r = await page.goto(f"{BASE}/print/lab/{verified_lab}")
        check("portal print: another patient's report is 404", r.status == 404)
        q(f"update LabOrderItem set status='VERIFIED', verifiedAt=now() where orderId='{own}'")
        await page.goto(BASE + "/portal/reports")
        link = page.get_by_role("link", name="Print / PDF").first
        await expect(link).to_be_visible(timeout=20000)
        check("portal: results page has a Print / PDF link", await link.count() == 1)
        r = await page.goto(f"{BASE}/print/lab/{own}")
        body = await page.locator("main").inner_text()
        check("portal print: patient prints their own verified report", r.status == 200 and "UH-2026-00001" in body)

        # ── 8. Portal booking ────────────────────────────────────────────────
        await page.goto(BASE + "/portal/appointments"); await page.wait_for_load_state("networkidle")
        async def pick(confirm=True):
            await page.get_by_role("button", name="Book appointment").click()
            dlg = page.get_by_role("dialog")
            await dlg.locator("#pb-doctor").click()
            await page.get_by_role("option").first.click()
            days = dlg.get_by_role("radiogroup", name="Day").get_by_role("radio")
            n = await days.count(); chosen = None
            for i in range(1, n):  # skip today, so cancelling stays possible
                if await days.nth(i).is_enabled():
                    chosen = i; break
            await days.nth(chosen).click()
            slot = dlg.get_by_role("radiogroup", name="Time").get_by_role("radio").and_(page.locator(":enabled")).first
            await slot.wait_for(timeout=20000)
            await slot.click()
            await dlg.locator("#pb-reason").fill("Review of blood pressure")
            if confirm:
                await dlg.get_by_role("button", name="Confirm booking").click()
            return dlg
        dlg = await page.get_by_role("button", name="Book appointment").count()
        check("portal: Book appointment button", dlg == 1)
        dlg = await pick(confirm=False)
        await dlg.get_by_role("radiogroup", name="Time").get_by_role("radio").first.wait_for()
        await page.keyboard.press("Escape")
        await page.get_by_role("button", name="Book appointment").click()
        await page.get_by_role("dialog").get_by_role("button", name="Confirm booking").click()
        await expect(page.get_by_role("dialog").locator("[data-slot=field-error]").first).to_be_visible()
        check("portal: confirming with nothing chosen shows inline errors", await page.get_by_role("dialog").locator("[data-slot=field-error]").count() >= 2)
        await page.keyboard.press("Escape")
        await pick()
        await expect(page.get_by_test_id("portal-booked-no")).to_be_visible(timeout=30000)
        appt_no = await page.get_by_test_id("portal-booked-no").inner_text()
        row = q(f"select a.source, a.status, p.mrn, a.reason from Appointment a join Patient p on p.id=a.patientId where a.appointmentNo='{appt_no}'")
        check("portal: booking lands for the signed-in patient, source PORTAL", row.startswith("PORTAL\tBOOKED\tUH-2026-00001\tReview"), f"{appt_no} {row}")
        await page.get_by_role("button", name="Done").click()
        await pick()
        await expect(page.get_by_text("already have an appointment with this doctor that day")).to_be_visible(timeout=20000)
        check("portal: a second booking with the same doctor that day is refused", True)
        await page.keyboard.press("Escape")
        await page.reload()
        await expect(page.get_by_text(appt_no)).to_be_visible()
        await page.get_by_role("button", name=f"Cancel {appt_no}").click()
        await page.get_by_role("dialog").locator("input").fill("Feeling better")
        await page.get_by_role("dialog").get_by_role("button", name="Cancel appointment").click()
        await expect(page.get_by_text(f"Appointment {appt_no} cancelled")).to_be_visible(timeout=15000)
        row = q(f"select status, cancellationReason from Appointment where appointmentNo='{appt_no}'")
        check("portal: patient cancels their own booking", row.startswith("CANCELLED\tPatient (portal): Feeling better"), row)
        await ctx.close()

        check("no client-side exceptions", not errs, "; ".join(errs[:3]))
        await b.close()
    print(f"\n{sum(results)}/{len(results)} passed")

asyncio.run(main())
