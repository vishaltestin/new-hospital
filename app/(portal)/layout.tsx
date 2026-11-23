import Link from "next/link"
import { HeartPulse } from "lucide-react"

import { NotificationBell } from "@/components/notifications/notification-bell"
import { PortalSignOut } from "@/components/portal/portal-signout"
import { PortalNav } from "@/components/portal/portal-nav"
import { IdleLogout } from "@/components/auth/idle-logout"
import { requirePermission } from "@/lib/rbac/guard"
import { getNotificationSummary } from "@/lib/queries/notifications"
import { getPortalPatient } from "@/lib/queries/portal"

/**
 * The portal's own chrome — deliberately not the staff shell. A patient gets a
 * narrow, quiet header and four tabs; there is no sidebar of hospital modules to
 * wander into. `requirePermission("portal:access")` is the gate, and the patient
 * record is resolved from the *session*, never from the URL.
 */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const context = await requirePermission("portal:access", { nextPath: "/portal" })
  const [patient, notifications] = await Promise.all([
    getPortalPatient(context),
    getNotificationSummary(context),
  ])

  return (
    <div className="flex min-h-svh flex-col bg-muted/30">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-3 px-4">
          <Link href="/portal" className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <HeartPulse className="size-4" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold">
                {context.organizationName ?? "DigitalFueled"}
              </span>
              <span className="block text-[11px] text-muted-foreground">Patient portal</span>
            </span>
          </Link>

          <div className="ml-auto flex items-center gap-1">
            <NotificationBell
              unread={notifications.unread}
              items={notifications.items}
              allHref="/portal/notifications"
            />
            <PortalSignOut />
          </div>
        </div>
        <div className="mx-auto w-full max-w-5xl px-4">
          <PortalNav patientName={patient?.name ?? null} />
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5">{children}</main>
      <IdleLogout />

      <footer className="border-t bg-background/60 py-3 text-center text-[11px] text-muted-foreground">
        Your results are visible here only after a clinician has verified them. For an emergency,
        contact the hospital reception — do not wait for a portal message.
      </footer>
    </div>
  )
}
