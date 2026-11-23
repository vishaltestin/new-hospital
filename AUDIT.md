# DigitalFueled HMS — Audit report

Covers the codebase review, the breaking-point audit under concurrency and load, and the fixes
that followed. Every "after" figure is from a production build (`next build && next start`)
on a freshly seeded MariaDB 11 database.

## 1. Breaking points found under pressure

| Scenario | Before | After | Fix |
| --- | --- | --- | --- |
| 12 clerks register patients at once | 0–2 of 12 succeed (number collisions) | 12 / 12 | Atomic sequences (`lib/sequences.ts`): one `UPDATE … RETURNING`-style increment per number |
| Same patient registered twice in parallel | Duplicate records | One record, clean refusal | Entity lock on the natural key (`lib/db/entity-lock.ts`) + re-check inside the transaction |
| Double "Raise invoice" | 3 / 3 duplicate invoices | Exactly one | Lock the encounter/admission row first, then re-check open invoices |
| Double dispense of one prescription | 3 / 3 double-dispensed | Exactly one | Lock the prescription, re-check status and remaining quantity |
| Two admissions into one bed | Possible | Never | Bed row lock + status re-check |
| Same OPD slot booked by 6 clerks | — | Exactly one wins; the losers are offered the next slot | SERIALIZABLE slot guard (unchanged; verified) |
| Same public slot booked by 8 visitors | — | Never oversold; no orphan patients | Same guard; patient created inside the booking transaction |
| Transaction retries on MariaDB 1020 / P2034 / P2039 | Unhandled errors | Retried with jitter | `withTx` runner (`lib/db/tx.ts`) applied to 71 transactions by codemod |
| Long transactions | P2028 at Prisma's 5 s default | None | 20 s ceiling; hot-row updates as a single `UPDATE` |
| 25 parallel wrong-password logins | Lockout counter raced (undercounted) | Locks reliably; never a session | Raw-SQL atomic counters in `authorize` |
| Read burst (120 requests, 30 concurrent) | p95 17.96 s | p95 ≈ 2.5–2.7 s, 0 failures | Bounded analytics queries, indexes, fewer round-trips |
| Credential stuffing / form abuse | Unlimited | Throttled | Rate limits (now shared across instances, see §3) + honeypot |
| Open redirect via `callbackUrl` | Possible | Same-origin paths only | `lib/actions/auth.ts` |

The harness is `scripts/stress-test.py`: 12 scenarios, 30 assertions. It also checks the server
log for database or unhandled errors. Current result: **30 / 30**.

## 2. Functional audit: fixed

- **Forms:** all ~40 form components moved to react-hook-form + zod, validated against the
  server schemas, with inline errors, an `aria-invalid` outline and server field errors mapped
  back onto the fields. The pass also found and fixed:
  - The blood-bank "bench note" was sent under a key the schema dropped. It is now `method`.
  - The BMI band label had been lost from the vitals table during the table migration. It is
    restored.
- **Unwired backend features** now have UI:
  - Surgery reschedule, with a theatre-overlap check and deliberate override.
  - Roster duty cancellation.
  - Bulk attendance.
  - Crossmatch bench result (serological override of the ABO grade).
  - Store-location management.
- **Self-service leave:** any employee can apply for and withdraw their own leave from their
  Profile page. Before, only HR could reach the leave desk. Approve/Reject buttons now show
  only to approvers and never on their own requests; the server already enforced this.
- **Patient record:**
  - Archiving appends a dated note instead of overwriting existing notes.
  - "Admit" is hidden for admitted or archived patients.
- **Password reset:** self-service and helpdesk flows (see README › Security posture).
- **Seed data:** surgeries link only to an admission whose reason fits the operation. Before,
  an ICU heart-failure admission was booked for an elective cholecystectomy.
- **Labels:** doctor fee fields show the currency, "Consultation fee (₹)".
- **Role deletion** validates its input. Roles are a global catalogue (no tenant column), so
  there is no organisation scope to apply. System and in-use roles stay protected.

- **Revoked sessions looped.** Once a session was revoked (password changed on another device, user
  suspended, 2FA reset), the server correctly rejected it, but the proxy saw the cookie and sent
  the browser back: `/dashboard → /login → /dashboard…` until the browser gave up with
  ERR_TOO_MANY_REDIRECTS. The session gate now redirects with `reason=expired` and the proxy
  clears the dead cookie.

## 2b. Gaps closed (second pass)

- **Two-factor sign-in** (authenticator app + recovery codes), with an admin reset for lost
  phones. Protects against the most common breach path, a stolen or reused password.
- **Idle auto sign-out** for shared ward and front-desk workstations.
- **Printable lab and imaging reports**, for staff and for patients' own verified results.
- **Patient-portal booking and cancellation.** The portal was view-only.

## 3. Operational notes

- **Rate limiting** is counted in MariaDB (`RateLimitBucket`). Limits therefore hold across
  multiple app servers without Redis. If the database is unreachable, the limiter falls back to
  a per-process window.
- **Email:** reset links are delivered when `SMTP_URL` is set. Otherwise they go to the server
  log as `[mail:outbox]`, and admins can issue links from Admin › Users.
- **Health:** `GET /api/health` reports database readiness for load balancers.

## 4. Verification (latest run)

| Check | Result |
| --- | --- |
| `tsc --noEmit` | 0 errors |
| `eslint` | 0 errors. 15 warnings remain: unused variables in untouched modules |
| `next build` | passes |
| Smoke + 12 domain suites | 674 / 674 |
| `scripts/stress-test.py` | 30 / 30 |
| `scripts/forms-e2e.py` | 10 / 10 |
| `scripts/features-e2e.py` | 30 / 30 |
| `scripts/security-portal-e2e.py` | 38 / 38 |

## 5. Known limitations

- Two-factor sign-in is optional per user. There is no policy yet that *requires* it for
  particular roles.
- Idle sign-out runs in the browser. The server-side session ceiling is still the 8-hour JWT.
- SSO/OIDC and field-level encryption of clinical data are deferred.
- Rate limiting runs in the app, not at an edge/WAF.
