import Link from "next/link"

import { LogoMark } from "@/components/brand/logo"
import { SiteMobileNav } from "@/components/site/site-mobile-nav"
import { SiteNavLinks } from "@/components/site/site-nav-links"

export const SITE_NAV = [
  { href: "/specialities", label: "Specialities" },
  { href: "/our-doctors", label: "Doctors" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Visiting" },
] as const

export function SiteHeader({
  phone,
  area,
  account,
}: {
  phone: string | null
  area: string | null
  account: { href: string; label: string } | null
}) {
  const tel = phone?.replace(/\s/g, "")
  return (
    <header className="sticky top-0 z-40 print:hidden">
      {/* Utility bar */}
      <div className="bg-[#0B1F3A] text-[12.5px] text-white/70">
        <div className="mx-auto flex h-9 w-full max-w-[1240px] items-center justify-between gap-4 px-5 sm:px-8">
          {phone ? (
            <a href={`tel:${tel}`} className="flex items-center gap-2 font-medium text-white">
              <span className="relative flex size-2" aria-hidden>
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex size-2 rounded-full bg-red-500" />
              </span>
              Emergency, 24 hours
              <span className="tabular-nums text-white/80">{phone}</span>
            </a>
          ) : (
            <span />
          )}
          <div className="hidden items-center gap-6 md:flex">
            <span>Outpatient clinics Mon–Sat, 9 AM – 7 PM</span>
            {area ? <span className="hidden xl:inline">{area}</span> : null}
            <Link href={account?.href ?? "/login"} className="text-white hover:underline">
              {account?.label ?? "Patient portal"}
            </Link>
          </div>
        </div>
      </div>

      {/* Masthead */}
      <div className="border-b border-slate-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/90">
        <div className="mx-auto flex h-[72px] w-full max-w-[1240px] items-center gap-10 px-5 sm:px-8">
          <Link href="/" className="flex items-center gap-3" aria-label="DigitalFueled Multispeciality Hospital — home">
            <LogoMark className="size-9" />
            <span className="flex flex-col leading-none">
              <span className="text-[17px] font-semibold tracking-[-0.02em] text-[#0B1F3A]">DigitalFueled</span>
              <span className="mt-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                Multispeciality Hospital
              </span>
            </span>
          </Link>
          <SiteNavLinks items={SITE_NAV} />
          <div className="ml-auto flex items-center gap-3">
            <Link
              href="/book"
              className="hidden h-10 items-center bg-primary px-5 text-sm font-semibold text-white transition-colors hover:bg-[#0F4AA8] sm:inline-flex"
            >
              Book an appointment
            </Link>
            <SiteMobileNav items={SITE_NAV} account={account} phone={phone} />
          </div>
        </div>
      </div>
    </header>
  )
}
