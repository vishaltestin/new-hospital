import type { Metadata } from "next"
import { Activity, Cross, ShieldCheck, Stethoscope } from "lucide-react"

import { LoginForm } from "@/components/auth/login-form"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { env } from "@/lib/env"

export const metadata: Metadata = { title: "Sign in" }

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string }>
}) {
  const { callbackUrl } = await searchParams

  return (
    <main className="grid min-h-svh lg:grid-cols-2">
      {/* Brand / context panel */}
      <section className="relative hidden flex-col justify-between border-r bg-muted/40 p-10 lg:flex">
        <div className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Cross className="size-4" strokeWidth={2.5} />
          </span>
          <div>
            <p className="text-sm font-semibold">{env.NEXT_PUBLIC_APP_NAME}</p>
            <p className="text-xs text-muted-foreground">
              Hospital Management System
            </p>
          </div>
        </div>

        <div className="max-w-sm space-y-6">
          <h1 className="font-heading text-3xl leading-tight font-semibold tracking-tight">
            Every ward, every order, every rupee — in one system.
          </h1>
          <ul className="space-y-3 text-sm text-muted-foreground">
            <li className="flex items-start gap-2.5">
              <Stethoscope className="mt-0.5 size-4 shrink-0" />
              Clinical records, orders and results share one patient timeline.
            </li>
            <li className="flex items-start gap-2.5">
              <Activity className="mt-0.5 size-4 shrink-0" />
              Charges are captured where care happens, so billing reconciles
              itself.
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0" />
              Granular roles, scoped access and a tamper-evident audit trail.
            </li>
          </ul>
        </div>

        <p className="text-xs text-muted-foreground">
          © {new Date().getFullYear()} {env.NEXT_PUBLIC_APP_NAME}. All access is
          audited.
        </p>
      </section>

      {/* Form panel */}
      <section className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex items-center gap-2 lg:hidden">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <Cross className="size-4" strokeWidth={2.5} />
            </span>
            <p className="text-sm font-semibold">{env.NEXT_PUBLIC_APP_NAME}</p>
          </div>

          <Card className="border-0 shadow-none lg:border lg:shadow-sm">
            <CardHeader className="space-y-1 px-0 lg:px-6">
              <CardTitle className="text-lg">Sign in</CardTitle>
              <CardDescription>
                Use the credentials issued by your hospital administrator.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0 lg:px-6">
              <LoginForm callbackUrl={callbackUrl} />
            </CardContent>
          </Card>

          <div className="rounded-lg border bg-muted/50 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium">
              <ShieldCheck className="size-3.5" /> Demo accounts (seeded)
            </p>
            <div className="grid gap-1 text-[11px] text-muted-foreground">
              <p className="flex items-center justify-between gap-2">
                <span>Administrator</span>
                <code>admin@meridian.health</code>
              </p>
              <p className="flex items-center justify-between gap-2">
                <span>Doctor</span>
                <code>dr.rao@meridian.health</code>
              </p>
              <p className="flex items-center justify-between gap-2">
                <span>Nurse</span>
                <code>nurse.k@meridian.health</code>
              </p>
              <p className="mt-1 flex items-center gap-1.5">
                <Badge variant="outline" className="px-1 py-0 text-[10px]">
                  password
                </Badge>
                <code>Meridian#2026</code>
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
