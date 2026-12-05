import { notFound } from "next/navigation"
import { Source_Serif_4 } from "next/font/google"

import { SiteFooter } from "@/components/site/site-footer"
import { SiteHeader } from "@/components/site/site-header"
import { getSessionContext } from "@/lib/auth/session"
import { getPublicDepartments, getSiteInfo } from "@/lib/public/site"

// Editorial serif for display headings on the public website only; body copy stays Inter.
const serif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-serif",
  axes: ["opsz"],
  display: "swap",
})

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
    <div className={`${serif.variable} flex min-h-svh flex-col bg-white text-slate-900`}>
      <SiteHeader phone={site.phone} area={site.addressLines.join(", ") || null} account={account} />
      <main className="flex-1">{children}</main>
      <SiteFooter site={site} departments={departments} />
    </div>
  )
}
