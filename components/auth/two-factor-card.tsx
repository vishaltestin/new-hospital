"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Copy, Download, KeyRound, Loader2, ShieldCheck, ShieldOff, Smartphone } from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useZodForm } from "@/lib/forms/use-zod-form"
import {
  beginTwoFactorSetup,
  confirmTwoFactorSetup,
  disableTwoFactor,
  regenerateRecoveryCodes,
} from "@/lib/actions/two-factor"
import { disableTwoFactorSchema, totpCodeSchema } from "@/lib/validation/auth"

type Setup = { qrSvg: string; secret: string }

export function TwoFactorCard({
  enabled,
  enabledAt,
  recoveryLeft,
  email,
}: {
  enabled: boolean
  enabledAt: string | null
  recoveryLeft: number
  email: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [setup, setSetup] = useState<Setup | null>(null)
  const [codes, setCodes] = useState<string[] | null>(null)
  const [dialog, setDialog] = useState<"regenerate" | "disable" | null>(null)

  const confirmForm = useZodForm(totpCodeSchema, { defaultValues: { code: "" } })
  const regenForm = useZodForm(totpCodeSchema, { defaultValues: { code: "" } })
  const disableForm = useZodForm(disableTwoFactorSchema, { defaultValues: { password: "", code: "" } })

  function start() {
    startTransition(async () => {
      const result = await beginTwoFactorSetup()
      if (!result.ok) return void toast.error(result.error)
      confirmForm.reset({ code: "" })
      setSetup({ qrSvg: result.data.qrSvg, secret: result.data.secret })
    })
  }

  const confirm = confirmForm.handleSubmit((values) =>
    startTransition(async () => {
      const result = await confirmTwoFactorSetup(values)
      if (!result.ok) {
        if (!applyServerErrors(confirmForm, result)) toast.error(result.error)
        return
      }
      setSetup(null)
      setCodes(result.data.recoveryCodes)
      toast.success("Two-factor sign-in is on")
    })
  )

  const regenerate = regenForm.handleSubmit((values) =>
    startTransition(async () => {
      const result = await regenerateRecoveryCodes(values)
      if (!result.ok) {
        if (!applyServerErrors(regenForm, result)) toast.error(result.error)
        return
      }
      setDialog(null)
      regenForm.reset({ code: "" })
      setCodes(result.data.recoveryCodes)
      toast.success(result.message ?? "New recovery codes created")
    })
  )

  const disable = disableForm.handleSubmit((values) =>
    startTransition(async () => {
      const result = await disableTwoFactor(values)
      if (!result.ok) {
        if (!applyServerErrors(disableForm, result)) toast.error(result.error)
        return
      }
      setDialog(null)
      disableForm.reset({ password: "", code: "" })
      toast.success("Two-factor sign-in is off")
      router.refresh()
    })
  )

  function copyCodes() {
    if (!codes) return
    void navigator.clipboard?.writeText(codes.join("\n")).then(
      () => toast.success("Recovery codes copied"),
      () => toast.error("Copy failed — select and copy them manually")
    )
  }

  function downloadCodes() {
    if (!codes) return
    const body = [
      "DigitalFueled HMS — two-factor recovery codes",
      `Account: ${email}`,
      `Created: ${new Date().toLocaleString("en-IN")}`,
      "",
      "Each code works once. Keep them somewhere safe and private.",
      "",
      ...codes,
      "",
    ].join("\n")
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain" }))
    const link = document.createElement("a")
    link.href = url
    link.download = "hms-recovery-codes.txt"
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Card className="max-w-xl">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
          <ShieldCheck className="size-3.5" /> Two-factor sign-in
          {enabled ? (
            <Badge className="ml-1 bg-emerald-600/10 text-emerald-700 hover:bg-emerald-600/10">On</Badge>
          ) : (
            <Badge variant="secondary" className="ml-1">Off</Badge>
          )}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          After your password, sign-in asks for a 6-digit code from an authenticator app on your phone
          (Google Authenticator, Microsoft Authenticator, 1Password, Authy…). A stolen password alone is
          then not enough to open patient records.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {codes ? (
          <div className="space-y-3" data-testid="recovery-codes">
            <Alert>
              <AlertDescription className="text-xs">
                Save these recovery codes now — they will not be shown again. Each one signs you in once if
                you lose your phone.
              </AlertDescription>
            </Alert>
            <ol className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg border bg-muted/40 p-3 font-mono text-sm">
              {codes.map((code) => (
                <li key={code}>{code}</li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={copyCodes}>
                <Copy /> Copy
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={downloadCodes}>
                <Download /> Download .txt
              </Button>
              <Button
                type="button"
                size="sm"
                className="ml-auto"
                onClick={() => {
                  setCodes(null)
                  router.refresh()
                }}
              >
                I&apos;ve saved them
              </Button>
            </div>
          </div>
        ) : setup ? (
          <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
            {/* eslint-disable-next-line @next/next/no-img-element -- inline SVG data URI; nothing for next/image to optimise */}
            <img
              src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`}
              alt="QR code to add this account to an authenticator app"
              className="size-[180px] rounded-lg border bg-white p-2"
            />
            <div className="space-y-3 text-sm">
              <ol className="list-decimal space-y-1 pl-4 text-xs text-muted-foreground">
                <li>In your authenticator app, add an account and scan this code.</li>
                <li>
                  Can&apos;t scan? Enter this key instead:
                  <code className="mt-1 block break-all rounded bg-muted px-2 py-1 font-mono text-[11px] text-foreground" data-testid="totp-secret">
                    {setup.secret}
                  </code>
                </li>
                <li>Type the 6-digit code the app shows.</li>
              </ol>
              <div className="space-y-1.5">
                <Label htmlFor="tf-confirm-code">Code from the app</Label>
                <Input
                  id="tf-confirm-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  placeholder="123456"
                  className="font-mono tracking-[0.3em]"
                  {...confirmForm.register("code")}
                />
                <FieldError control={confirmForm.control} name="code" />
              </div>
              <div className="flex gap-2">
                <Button type="button" size="sm" onClick={confirm} disabled={isPending}>
                  {isPending ? <Loader2 className="animate-spin" /> : <ShieldCheck />} Turn on
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setSetup(null)} disabled={isPending}>
                  Cancel
                </Button>
              </div>
            </div>
          </div>
        ) : enabled ? (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              On since {enabledAt ? new Date(enabledAt).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "—"} ·{" "}
              <span className={recoveryLeft <= 3 ? "font-medium text-amber-700" : ""}>
                {recoveryLeft} recovery code{recoveryLeft === 1 ? "" : "s"} left
              </span>
            </p>
            {recoveryLeft <= 3 ? (
              <Alert>
                <AlertDescription className="text-xs">
                  You are running low on recovery codes. Create a new set so you are not locked out if you
                  lose your phone.
                </AlertDescription>
              </Alert>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDialog("regenerate")}>
                <KeyRound /> New recovery codes
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setDialog("disable")}>
                <ShieldOff /> Turn off
              </Button>
            </div>
          </div>
        ) : (
          <Button type="button" size="sm" onClick={start} disabled={isPending}>
            {isPending ? <Loader2 className="animate-spin" /> : <Smartphone />} Set up two-factor sign-in
          </Button>
        )}
      </CardContent>

      <Dialog open={dialog === "regenerate"} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>New recovery codes</DialogTitle>
            <DialogDescription>Your current codes stop working as soon as the new set is made.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="tf-regen-code">Code from your authenticator app</Label>
            <Input
              id="tf-regen-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              className="font-mono tracking-[0.3em]"
              {...regenForm.register("code")}
            />
            <FieldError control={regenForm.control} name="code" />
          </div>
          <DialogFooter>
            <Button type="button" onClick={regenerate} disabled={isPending}>
              {isPending ? <Loader2 className="animate-spin" /> : null} Create new codes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "disable"} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Turn off two-factor sign-in?</DialogTitle>
            <DialogDescription>Your password alone will open this account again.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="tf-disable-password">Password</Label>
              <Input id="tf-disable-password" type="password" autoComplete="current-password" {...disableForm.register("password")} />
              <FieldError control={disableForm.control} name="password" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tf-disable-code">App code or recovery code</Label>
              <Input id="tf-disable-code" autoComplete="one-time-code" className="font-mono" {...disableForm.register("code")} />
              <FieldError control={disableForm.control} name="code" />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="destructive" onClick={disable} disabled={isPending}>
              {isPending ? <Loader2 className="animate-spin" /> : null} Turn off
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
