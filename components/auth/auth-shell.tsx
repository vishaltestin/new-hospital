import { ShieldCheck } from "lucide-react"

import { LogoMark } from "@/components/brand/logo"
import { env } from "@/lib/env"

/** The frame shared by sign-in, forgot-password and reset-password. */
export function AuthShell({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <main className="flex min-h-svh flex-col bg-muted/60">
      <header className="flex h-16 items-center justify-between px-6 sm:px-10">
        <div className="flex items-center gap-2.5">
          <LogoMark className="size-8" />
          <div className="leading-tight">
            <p className="text-[0.95rem] font-semibold tracking-[-0.01em]">DigitalFueled</p>
            <p className="text-[0.7rem] text-muted-foreground">Hospital Management System</p>
          </div>
        </div>
        <p className="hidden text-xs text-muted-foreground sm:block">
          IT helpdesk · +91 11 4567 8900
        </p>
      </header>

      <section className="flex flex-1 items-start justify-center px-5 pt-6 pb-12 sm:items-center sm:pt-0">
        <div className="w-full max-w-[420px]">
          <div className="rounded-lg border bg-card p-6 sm:p-8">
            <div className="mb-6 space-y-1">
              <h1 className="text-xl font-semibold tracking-[-0.02em]">{title}</h1>
              <p className="text-sm text-muted-foreground">{description}</p>
            </div>
            {children}
          </div>
          <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" />
            Access is role-based and every sign-in is recorded.
          </p>
        </div>
      </section>

      <footer className="flex flex-col items-center justify-between gap-1 px-6 py-5 text-xs text-muted-foreground sm:flex-row sm:px-10">
        <p>© {new Date().getFullYear()} DigitalFueled Healthcare Pvt. Ltd.</p>
        <p>{env.NEXT_PUBLIC_APP_NAME}</p>
      </footer>
    </main>
  )
}
