"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

const TABS = [
  { href: "/portal", label: "Overview" },
  { href: "/portal/appointments", label: "Appointments" },
  { href: "/portal/reports", label: "Results" },
  { href: "/portal/bills", label: "Bills" },
  { href: "/portal/notifications", label: "Notifications" },
]

export function PortalNav({ patientName }: { patientName: string | null }) {
  const pathname = usePathname()

  return (
    <nav className="flex items-center gap-1 overflow-x-auto pb-1" aria-label="Portal">
      {TABS.map((tab) => {
        const active = tab.href === "/portal" ? pathname === "/portal" : pathname.startsWith(tab.href)
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "shrink-0 rounded-md px-3 py-1.5 text-sm transition-colors",
              active
                ? "bg-primary/10 font-medium text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {tab.label}
          </Link>
        )
      })}
      {patientName ? (
        <span className="ml-auto shrink-0 pl-2 text-[11px] text-muted-foreground">
          Signed in as {patientName}
        </span>
      ) : null}
    </nav>
  )
}
