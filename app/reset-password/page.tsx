import type { Metadata } from "next"
import Link from "next/link"
import { Clock, LinkIcon } from "lucide-react"

import { AuthShell } from "@/components/auth/auth-shell"
import { ResetPasswordForm } from "@/components/auth/password-reset-forms"
import { Button } from "@/components/ui/button"
import { inspectResetToken } from "@/lib/actions/password-reset"

export const metadata: Metadata = { title: "Choose a new password" }
export const dynamic = "force-dynamic"

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token = "" } = await searchParams
  const state = await inspectResetToken(token)

  if (state !== "valid") {
    const expired = state === "expired"
    return (
      <AuthShell
        title={expired ? "This link has expired" : "This link can't be used"}
        description={
          expired
            ? "Reset links work for 30 minutes. Request a fresh one — it only takes a moment."
            : "It may have been used already, replaced by a newer link, or copied incompletely."
        }
      >
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
            {expired ? <Clock className="size-4" /> : <LinkIcon className="size-4" />}
            Only the most recent link sent to you works, and each works once.
          </div>
          <Button asChild className="w-full">
            <Link href="/forgot-password">Request a new link</Link>
          </Button>
          <Button asChild variant="ghost" className="w-full">
            <Link href="/login">Back to sign in</Link>
          </Button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell title="Choose a new password" description="This signs you out on every other device.">
      <ResetPasswordForm token={token} />
    </AuthShell>
  )
}
