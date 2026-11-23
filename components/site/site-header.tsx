import Link from "next/link"
import { Clock, MapPin, Phone } from "lucide-react"

import { LogoMark } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import { SiteMobileNav } from "@/components/site/site-mobile-nav"
import { SiteNavLinks } from "@/components/site/site-nav-links"

export const SITE_NAV = [
  { href: "/specialities", label: "Specialities" },
  { href: "/our-doctors", label: "Doctors" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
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
  return (
    <header className="sticky top-0 z-40 print:hidden">
      <div className="hidden border-b bg-slate-50 text-[13px] text-slate-600 md:block">
        <div className="mx-auto flex h-9 max-w-7xl items-center justify-between px-6">
          <div className="flex items-center gap-5">
            {phone ? (
              <a href={`tel:${phone.replace(/\s/g, "")}`} className="flex items-center gap-1.5 font-medium text-red-700">
                <Phone className="size-3.5" aria-hidden />
                24×7 Emergency {phone}
              </a>
            ) : null}
            <span className="flex items-center gap-1.5">
              <Clock className="size-3.5" aria-hidden />
              OPD Mon–Sat, 9 AM – 7 PM
            </span>
          </div>
          {area ? (
            <span className="flex items-center gap-1.5">
              <MapPin className="size-3.5" aria-hidden />
              {area}
            </span>
          ) : null}
        </div>
      </div>
      <div className="border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-8 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5" aria-label="DigitalFueled Multispeciality Hospital — home">
            <LogoMark className="size-9" />
            <span className="flex flex-col leading-tight">
              <span className="text-[15px] font-semibold tracking-[-0.01em] text-slate-900">DigitalFueled</span>
              <span className="text-xs text-slate-500">Multispeciality Hospital</span>
            </span>
          </Link>
          <SiteNavLinks items={SITE_NAV} />
          <div className="ml-auto flex items-center gap-2">
            {account ? (
              <Button asChild variant="ghost" className="hidden sm:inline-flex">
                <Link href={account.href}>{account.label}</Link>
              </Button>
            ) : (
              <Button asChild variant="ghost" className="hidden sm:inline-flex">
                <Link href="/login">Sign in</Link>
              </Button>
            )}
            <Button asChild className="hidden sm:inline-flex">
              <Link href="/book">Book appointment</Link>
            </Button>
            <SiteMobileNav items={SITE_NAV} account={account} phone={phone} />
          </div>
        </div>
      </div>
    </header>
  )
}
