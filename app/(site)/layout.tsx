import { notFound } from "next/navigation"

import { SiteFooter } from "@/components/site/site-footer"
import { SiteHeader } from "@/components/site/site-header"
import { getSessionContext } from "@/lib/auth/session"
import { getPublicDepartments, getSiteInfo } from "@/lib/public/site"

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [site, departments, session] = await Promise.all([
    getSiteInfo(),
    getPublicDepartments(),
    getSessionContext().catch(() => null),
  ])
  if (!site) notFound()

  const account = session
    ? session.can("dashboard:view")
      ? { href: "/dashboard", label: "Open dashboard" }
      : { href: "/portal", label: "My portal" }
    : null

  return (
    <div className="flex min-h-svh flex-col bg-white text-slate-900">
      <SiteHeader phone={site.phone} area={site.addressLines.join(", ") || null} account={account} />
      <main className="flex-1">{children}</main>
      <SiteFooter site={site} departments={departments} />
    </div>
  )
}
