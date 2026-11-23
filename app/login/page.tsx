import type { Metadata } from "next"
import { LoginForm, type DemoAccount } from "@/components/auth/login-form"
import { AuthShell } from "@/components/auth/auth-shell"
import { Alert, AlertDescription } from "@/components/ui/alert"

export const metadata: Metadata = { title: "Sign in" }

/**
 * Demo personas shown on the sign-in screen. Hidden when DEMO_MODE=false so a
 * production deployment never advertises credentials.
 */
const DEMO_ACCOUNTS: DemoAccount[] = [
  { role: "Administrator", email: "admin@digitalfueled.com", hint: "Full access" },
  { role: "Doctor", email: "dr.rao@digitalfueled.com", hint: "Cardiology" },
  { role: "Nurse", email: "nurse.k@digitalfueled.com", hint: "Ward & MAR" },
  { role: "Front desk", email: "reception@digitalfueled.com", hint: "Registration" },
  { role: "Billing", email: "billing@digitalfueled.com", hint: "Revenue cycle" },
  { role: "Laboratory", email: "lab@digitalfueled.com", hint: "Worklist" },
  { role: "Pharmacist", email: "pharmacy@digitalfueled.com", hint: "Dispensing" },
  { role: "Patient", email: "patient@digitalfueled.com", hint: "Portal" },
]

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; reason?: string }>
}) {
  const { callbackUrl, reason } = await searchParams
  const notice =
    reason === "idle"
      ? "You were signed out because the screen was idle. Sign in again to carry on where you left off."
      : reason === "signed-out"
        ? "You signed out in another tab."
        : reason === "expired"
          ? "Your session has ended — it expired, your password or two-factor settings changed, or an administrator signed you out. Please sign in again."
          : null
  const showDemo = process.env.DEMO_MODE !== "false"

  return (
    <AuthShell
      title="Sign in"
      description="Use the work account issued by your hospital administrator."
    >
      {notice ? (
        <Alert className="mb-4" data-testid="login-notice">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      <LoginForm callbackUrl={callbackUrl} demoAccounts={showDemo ? DEMO_ACCOUNTS : []} />
    </AuthShell>
  )
}
