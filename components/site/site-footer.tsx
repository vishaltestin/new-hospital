import Link from "next/link"

import { LogoMark } from "@/components/brand/logo"
import type { PublicDepartment, SiteInfo } from "@/lib/public/site"

export function SiteFooter({ site, departments }: { site: SiteInfo; departments: PublicDepartment[] }) {
  const year = new Date().getFullYear()
  const tel = site.phone?.replace(/\s/g, "")
  return (
    <footer className="bg-[#0B1F3A] text-white/70 print:hidden">
      <div className="mx-auto w-full max-w-[1240px] px-5 sm:px-8">
        {/* Emergency line */}
        <div className="grid gap-6 border-b border-white/15 py-12 md:grid-cols-12 md:items-end">
          <div className="md:col-span-7">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/50">In an emergency</p>
            <p className="mt-4 text-[34px] font-editorial font-normal leading-[1.05] tracking-[-0.015em] text-white sm:text-[44px]">
              Come straight to the emergency entrance, or call{" "}
              {site.phone ? (
                <a href={`tel:${tel}`} className="whitespace-nowrap underline decoration-red-500 decoration-2 underline-offset-[6px]">
                  {site.phone}
                </a>
              ) : (
                "the hospital"
              )}
              .
            </p>
          </div>
          <p className="text-[15px] leading-relaxed md:col-span-4 md:col-start-9">
            The emergency department is open every hour of every day. You never need an appointment. For an ambulance
            anywhere in India you can also dial 112.
          </p>
        </div>

        {/* Directory */}
        <div className="grid grid-cols-2 gap-10 py-12 md:grid-cols-12">
          <div className="col-span-2 md:col-span-4">
            <div className="flex items-center gap-3">
              <LogoMark className="size-9" />
              <span className="flex flex-col leading-none">
                <span className="text-[17px] font-semibold tracking-[-0.02em] text-white">DigitalFueled</span>
                <span className="mt-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-white/50">
                  Multispeciality Hospital
                </span>
              </span>
            </div>
            {site.addressLines.length ? (
              <address className="mt-6 text-[15px] not-italic leading-relaxed">
                {site.hospitalName}
                <br />
                {site.addressLines.join(", ")}
              </address>
            ) : null}
            <ul className="mt-4 space-y-1 text-[15px]">
              {site.phone ? (
                <li>
                  <a href={`tel:${tel}`} className="hover:text-white">{site.phone}</a>
                </li>
              ) : null}
              {site.email ? (
                <li>
                  <a href={`mailto:${site.email}`} className="hover:text-white">{site.email}</a>
                </li>
              ) : null}
            </ul>
          </div>
          <FooterColumn title="Specialities" className="md:col-span-3 md:col-start-6">
            {departments.slice(0, 7).map((department) => (
              <li key={department.id}>
                <Link href={`/specialities#${department.code.toLowerCase()}`} className="hover:text-white">
                  {department.name}
                </Link>
              </li>
            ))}
          </FooterColumn>
          <FooterColumn title="Patients & visitors" className="md:col-span-2">
            <li><Link href="/book" className="hover:text-white">Book an appointment</Link></li>
            <li><Link href="/our-doctors" className="hover:text-white">Find a doctor</Link></li>
            <li><Link href="/contact" className="hover:text-white">Hours & directions</Link></li>
            <li><Link href="/login" className="hover:text-white">Patient portal</Link></li>
          </FooterColumn>
          <FooterColumn title="The hospital" className="md:col-span-2">
            <li><Link href="/about" className="hover:text-white">About us</Link></li>
            <li><Link href="/specialities" className="hover:text-white">Departments</Link></li>
            <li><Link href="/login" className="hover:text-white">Staff sign-in</Link></li>
          </FooterColumn>
        </div>

        <div className="flex flex-col gap-2 border-t border-white/15 py-6 text-[12.5px] text-white/50 sm:flex-row sm:justify-between">
          <span>© {year} {site.brandName}</span>
          <span>Fees shown are consultation charges only. Tests and procedures are billed separately.</span>
        </div>
      </div>
    </footer>
  )
}

function FooterColumn({ title, className, children }: { title: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-white/50">{title}</h2>
      <ul className="mt-5 space-y-2.5 text-[15px]">{children}</ul>
    </div>
  )
}
