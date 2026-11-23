import Link from "next/link"
import { Mail, MapPin, Phone } from "lucide-react"

import { LogoMark } from "@/components/brand/logo"
import type { PublicDepartment, SiteInfo } from "@/lib/public/site"

export function SiteFooter({ site, departments }: { site: SiteInfo; departments: PublicDepartment[] }) {
  const year = new Date().getFullYear()
  return (
    <footer className="border-t bg-slate-950 text-slate-300 print:hidden">
      <div className="mx-auto grid grid-cols-1 max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1.2fr]">
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <LogoMark className="size-9" />
            <span className="flex flex-col leading-tight">
              <span className="text-[15px] font-semibold text-white">DigitalFueled</span>
              <span className="text-xs text-slate-400">Multispeciality Hospital</span>
            </span>
          </div>
          <p className="max-w-xs text-sm leading-relaxed text-slate-400">
            Specialist outpatient clinics, inpatient care, diagnostics and a 24×7 emergency department — under one roof in South Delhi.
          </p>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-white">Specialities</h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            {departments.slice(0, 6).map((department) => (
              <li key={department.id}>
                <Link href={`/specialities#${department.code.toLowerCase()}`} className="hover:text-white">
                  {department.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-white">Patients</h2>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link href="/book" className="hover:text-white">Book an appointment</Link></li>
            <li><Link href="/our-doctors" className="hover:text-white">Find a doctor</Link></li>
            <li><Link href="/login" className="hover:text-white">Patient portal</Link></li>
            <li><Link href="/contact" className="hover:text-white">Visiting & directions</Link></li>
            <li><Link href="/about" className="hover:text-white">About the hospital</Link></li>
          </ul>
        </div>
        <div>
          <h2 className="text-sm font-semibold text-white">Reach us</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {site.addressLines.length ? (
              <li className="flex gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />
                <span>{site.addressLines.join(", ")}</span>
              </li>
            ) : null}
            {site.phone ? (
              <li className="flex gap-2.5">
                <Phone className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />
                <a href={`tel:${site.phone.replace(/\s/g, "")}`} className="hover:text-white">{site.phone}</a>
              </li>
            ) : null}
            {site.email ? (
              <li className="flex gap-2.5">
                <Mail className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden />
                <a href={`mailto:${site.email}`} className="hover:text-white">{site.email}</a>
              </li>
            ) : null}
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-800">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>© {year} {site.brandName}. All rights reserved.</span>
          <span>In a medical emergency, call {site.phone ?? "the hospital"} or 112.</span>
        </div>
      </div>
    </footer>
  )
}
