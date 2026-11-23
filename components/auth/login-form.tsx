"use client"

import Link from "next/link"
import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, LogIn, ShieldCheck } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { loginAction } from "@/lib/actions/auth"
import { loginSchema, type LoginInput } from "@/lib/validation/auth"

export interface DemoAccount {
  role: string
  email: string
  hint: string
}

const DEMO_PASSWORD = "DigitalFueled#2026"

export function LoginForm({
  callbackUrl,
  demoAccounts = [],
}: {
  callbackUrl?: string
  demoAccounts?: DemoAccount[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [formError, setFormError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [activeDemo, setActiveDemo] = useState<string | null>(null)
  // Second step for accounts with two-factor sign-in on.
  const [step, setStep] = useState<"password" | "code">("password")
  const [useRecovery, setUseRecovery] = useState(false)

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema) as Resolver<LoginInput> as never,
    defaultValues: { email: "", password: "", otp: "", callbackUrl },
  })

  function onSubmit(values: LoginInput) {
    setFormError(null)
    const otp = step === "code" ? (values.otp ?? "").trim() : ""
    if (step === "code" && !otp) {
      form.setError("otp", {
        message: useRecovery ? "Enter one of your recovery codes" : "Enter the 6-digit code",
      })
      return
    }
    startTransition(async () => {
      const result = await loginAction({ ...values, otp, callbackUrl })

      if (!result.ok && result.code === "TWO_FACTOR_REQUIRED") {
        setActiveDemo(null)
        setStep("code")
        form.setValue("otp", "")
        return
      }

      if (!result.ok) {
        setActiveDemo(null)
        setFormError(result.error)
        if (result.fieldErrors) {
          for (const [field, messages] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof LoginInput, { message: messages[0] })
          }
        }
        return
      }

      toast.success("Welcome back")
      router.replace(result.data.redirectTo)
      router.refresh()
    })
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-4"
        noValidate
      >
        {formError ? (
          <Alert variant="destructive">
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}

        {step === "code" ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="text-sm">
                <p className="font-medium">Two-factor sign-in</p>
                <p className="text-muted-foreground">
                  {useRecovery
                    ? "Enter one of the recovery codes you saved when you turned this on. Each works once."
                    : <>Open your authenticator app and enter the code for <span className="font-medium text-foreground">{form.getValues("email")}</span>.</>}
                </p>
              </div>
            </div>
            <FormField
              control={form.control}
              name="otp"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{useRecovery ? "Recovery code" : "Authentication code"}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      value={field.value ?? ""}
                      id="login-otp"
                      autoFocus
                      autoComplete="one-time-code"
                      inputMode={useRecovery ? "text" : "numeric"}
                      maxLength={useRecovery ? 11 : 7}
                      placeholder={useRecovery ? "xxxxx-xxxxx" : "123456"}
                      className="h-10 font-mono tracking-[0.3em]"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" size="lg" className="h-10 w-full" disabled={isPending}>
              {isPending ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
              {isPending ? "Verifying…" : "Verify and sign in"}
            </Button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setStep("password")
                  setUseRecovery(false)
                  setFormError(null)
                  form.setValue("otp", "")
                  form.setValue("password", "")
                }}
              >
                <ArrowLeft className="size-3.5" /> Back
              </button>
              <button
                type="button"
                className="font-medium text-primary underline-offset-4 hover:underline"
                onClick={() => {
                  setUseRecovery((value) => !value)
                  form.setValue("otp", "")
                  form.clearErrors("otp")
                }}
              >
                {useRecovery ? "Use the authenticator app" : "Use a recovery code instead"}
              </button>
            </div>
          </div>
        ) : (
        <>
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Work email</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="email"
                  autoComplete="username"
                  placeholder="you@hospital.org"
                  autoFocus
                  className="h-10"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Password</FormLabel>
              <FormControl>
                <div className="relative">
                  <Input
                    {...field}
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="••••••••••"
                    className="h-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground transition-colors hover:text-foreground"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type="submit" size="lg" className="h-10 w-full" disabled={isPending}>
          {isPending ? <Loader2 className="animate-spin" /> : <LogIn />}
          {isPending ? "Signing in…" : "Sign in"}
        </Button>

        <p className="text-center text-xs text-muted-foreground">
          <Link
            href="/forgot-password"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Forgot your password?
          </Link>
        </p>
        </>
        )}
      </form>

      {demoAccounts.length > 0 && step === "password" ? (
        <div className="mt-8 space-y-3">
          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="text-[11px] font-semibold text-muted-foreground">
              Demo accounts
            </span>
            <span className="h-px flex-1 bg-border" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {demoAccounts.map((account) => (
              <button
                key={account.email}
                type="button"
                disabled={isPending}
                onClick={() => {
                  setActiveDemo(account.email)
                  form.setValue("email", account.email)
                  form.setValue("password", DEMO_PASSWORD)
                  void form.handleSubmit(onSubmit)()
                }}
                className="group flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-left shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/40 disabled:opacity-60"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[0.8rem] font-medium">{account.role}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{account.hint}</span>
                </span>
                {isPending && activeDemo === account.email ? (
                  <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />
                ) : (
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                )}
              </button>
            ))}
          </div>
          <p className="text-center text-[11px] text-muted-foreground">
            All demo accounts use the password{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono">{DEMO_PASSWORD}</code>
          </p>
        </div>
      ) : null}
    </Form>
  )
}
