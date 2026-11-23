"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, MailCheck } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { FieldError } from "@/components/forms/field-error"
import { requestPasswordReset, resetPasswordWithToken } from "@/lib/actions/password-reset"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/validation/auth"

export function ForgotPasswordForm() {
  const [isPending, startTransition] = useTransition()
  const [sentTo, setSentTo] = useState<{ email: string; message: string } | null>(null)
  const fm = useZodForm(forgotPasswordSchema, { defaultValues: { email: "" }, scope: "full" })
  const [email, setEmail] = useField(fm, "email")

  const submit = fm.handleSubmit(() =>
    startTransition(async () => {
      const result = await requestPasswordReset({ email })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      setSentTo({ email: email.trim(), message: result.message ?? "Check your inbox." })
    })
  )

  if (sentTo) {
    return (
      <div className="space-y-4" role="status">
        <div className="flex items-start gap-3 rounded-md border border-emerald-600/30 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
          <MailCheck className="mt-0.5 size-4 shrink-0" />
          <p>{sentTo.message}</p>
        </div>
        <p className="text-muted-foreground text-xs">
          Sent for <span className="text-foreground font-medium">{sentTo.email}</span>. Nothing
          arriving? Check spam, or ask the IT helpdesk on +91 11 4567 8900 to issue a link.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={() => setSentTo(null)}>
            Use another address
          </Button>
          <Button asChild className="flex-1">
            <Link href="/login">Back to sign in</Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="forgot-email">Work email</Label>
        <Input
          id="forgot-email"
          type="email"
          autoComplete="email"
          autoFocus
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="name@digitalfueled.com"
          className="h-10"
        />
        <FieldError control={fm.control} name="email" />
      </div>
      <Button type="submit" size="lg" className="h-10 w-full" disabled={isPending}>
        {isPending ? <Loader2 className="animate-spin" /> : <MailCheck />}
        {isPending ? "Sending…" : "Email me a reset link"}
      </Button>
      <Link
        href="/login"
        className="text-muted-foreground hover:text-foreground flex items-center justify-center gap-1 text-xs"
      >
        <ArrowLeft className="size-3.5" /> Back to sign in
      </Link>
    </form>
  )
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [done, setDone] = useState(false)
  const fm = useZodForm(resetPasswordSchema, {
    defaultValues: { token, newPassword: "", confirmPassword: "" },
    scope: "full",
  })
  const [password, setPassword] = useField(fm, "newPassword")
  const [confirm, setConfirm] = useField(fm, "confirmPassword")

  const submit = fm.handleSubmit(() =>
    startTransition(async () => {
      const result = await resetPasswordWithToken({ token, newPassword: password, confirmPassword: confirm })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      setDone(true)
      setTimeout(() => router.push("/login"), 2500)
    })
  )

  if (done) {
    return (
      <div className="space-y-4" role="status">
        <div className="flex items-start gap-3 rounded-md border border-emerald-600/30 bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
          <p>Password updated. Every other session has been signed out. Taking you to sign in…</p>
        </div>
        <Button asChild className="w-full">
          <Link href="/login">Sign in now</Link>
        </Button>
      </div>
    )
  }

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="reset-password">New password</Label>
        <Input
          id="reset-password"
          type="password"
          autoComplete="new-password"
          autoFocus
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="h-10"
        />
        <FieldError control={fm.control} name="newPassword" />
        <p className="text-muted-foreground text-xs">
          At least 10 characters with upper- and lower-case letters, a number and a symbol.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="reset-confirm">Confirm new password</Label>
        <Input
          id="reset-confirm"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          className="h-10"
        />
        <FieldError control={fm.control} name="confirmPassword" />
      </div>
      <FieldError control={fm.control} name="token" />
      <Button type="submit" size="lg" className="h-10 w-full" disabled={isPending}>
        {isPending ? <Loader2 className="animate-spin" /> : <KeyRound />}
        {isPending ? "Saving…" : "Set new password"}
      </Button>
    </form>
  )
}
