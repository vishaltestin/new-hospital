"""Browser check of RHF + zod forms: client errors inline, no write on invalid, write on valid."""
import asyncio, subprocess, sys
from playwright.async_api import async_playwright, expect

BASE = "http://127.0.0.1:3000"
def q(sql): return subprocess.run(["mariadb","-N","-B","-uhms","-phms_pass","hms","-e",sql],capture_output=True,text=True).stdout.strip()
results = []
def check(name, ok, detail=""):
    results.append(ok); print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""))

async def login(page, email):
    await page.goto(BASE+"/login", timeout=180000)
    await page.fill("input[type=email]", email); await page.fill("input[type=password]", "DigitalFueled#2026")
    await page.keyboard.press("Enter"); await page.wait_for_url(lambda u: "/login" not in u, timeout=180000)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(viewport={"width":1440,"height":900}); page = await ctx.new_page()
        errs = []; page.on("pageerror", lambda e: errs.append(str(e)[:200]))
        await login(page, "admin@digitalfueled.com")

        # 1. Procurement → New vendor
        await page.goto(BASE+"/procurement"); await page.wait_for_load_state("networkidle")
        before = q("select count(*) from Vendor")
        await page.get_by_role("button", name="New vendor").click()
        dlg = page.get_by_role("dialog")
        await dlg.get_by_role("button", name="Save").click()
        await page.wait_for_timeout(600)
        msgs = await dlg.locator("[data-slot=field-error], [role=alert]").all_inner_texts()
        check("vendor: empty submit shows inline errors", len(msgs) >= 1, "; ".join(m.strip() for m in msgs)[:160])
        check("vendor: nothing written on invalid", q("select count(*) from Vendor") == before)
        await page.screenshot(path="/home/user/shots/forms_vendor_errors.png")
        inputs = dlg.locator("input")
        await inputs.nth(0).fill("VND-QA01"); await inputs.nth(1).fill("QA Medical Supplies")
        await page.wait_for_timeout(300)
        left = await dlg.locator("[data-slot=field-error], [role=alert]").all_inner_texts()
        check("vendor: errors clear as fields are corrected", len(left) == 0, "; ".join(left)[:120])
        await dlg.get_by_role("button", name="Save").click()
        await expect(dlg).to_be_hidden(timeout=20000)
        check("vendor: valid submit saves", q("select count(*) from Vendor where code='VND-QA01'") == "1")

        # 2. Encounter → vitals out of range
        enc = q("select id from Encounter where status='IN_PROGRESS' limit 1")
        await page.goto(f"{BASE}/encounters/{enc}"); await page.wait_for_load_state("networkidle")
        vbefore = q(f"select count(*) from VitalSigns where encounterId='{enc}'")
        pulse = page.locator("label:text-is('Pulse') + input")
        await pulse.fill("999")
        await page.get_by_role("button", name="Record", exact=True).click()
        await page.wait_for_timeout(600)
        err = page.locator("[data-slot=field-error], [role=alert]").filter(has_text="")
        txt = " | ".join(await err.all_inner_texts())
        check("vitals: pulse 999 rejected inline", bool(txt.strip()), txt[:120])
        check("vitals: nothing written on invalid", q(f"select count(*) from VitalSigns where encounterId='{enc}'") == vbefore)
        await page.screenshot(path="/home/user/shots/forms_vitals_error.png")
        await pulse.fill("88")
        await page.get_by_role("button", name="Record", exact=True).click()
        await page.wait_for_timeout(2500)
        check("vitals: valid value saves", int(q(f"select count(*) from VitalSigns where encounterId='{enc}'")) == int(vbefore) + 1)

        # 3. Lab → acknowledge critical alert (schema min 5 chars)
        await page.goto(BASE+"/lab"); await page.wait_for_load_state("networkidle")
        open_btn = page.get_by_role("button", name="Acknowledge").first
        if await open_btn.count():
            await open_btn.click(); dlg = page.get_by_role("dialog")
            await dlg.locator("textarea").fill("ok")
            await dlg.get_by_role("button", name="Acknowledge").click(); await page.wait_for_timeout(600)
            t = " | ".join(await dlg.locator("[data-slot=field-error], [role=alert]").all_inner_texts())
            check("alert: short note shows the schema's message", "Record what was done" in t, t[:120])
            await dlg.locator("textarea").fill("Informed on-call physician; repeat sample sent.")
            await dlg.get_by_role("button", name="Acknowledge").click()
            await expect(dlg).to_be_hidden(timeout=20000)
            check("alert: valid note saves", q("select count(*) from CriticalAlert where acknowledgement like 'Informed on-call%'") == "1")
        else:
            check("alert: an open alert is listed", False)

        check("no client-side exceptions", not errs, "; ".join(errs)[:200])
        await b.close()
    print(f"\n{sum(results)}/{len(results)} passed"); sys.exit(0 if all(results) else 1)

asyncio.run(main())
