import Link from "next/link"
import { ArrowUpRight } from "lucide-react"

import { Container, PageIntro, TextLink } from "@/components/site/site-bits"
import { getSiteInfo } from "@/lib/public/site"

export const dynamic = "force-dynamic"
export const metadata = { title: "Hours, directions & contact — DigitalFueled Multispeciality Hospital" }

const HOURS = [
  ["Emergency department", "Open 24 hours, every day"],
  ["Pharmacy", "Open 24 hours, every day"],
  ["Outpatient clinics", "Monday – Saturday, 9:00 AM – 7:00 PM"],
  ["Sample collection", "Mon – Sat 7:30 AM – 8 PM · Sun 8 AM – 1 PM"],
  ["Billing & insurance desk", "Monday – Saturday, 8:00 AM – 8:00 PM"],
  ["Ward visiting hours", "11 AM – 1 PM and 5 PM – 7 PM"],
]

export default async function ContactPage() {
  const site = await getSiteInfo()
  const tel = site?.phone?.replace(/\s/g, "")
  const mapsHref = site?.addressLines.length
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${site.hospitalName}, ${site.addressLines.join(", ")}`)}`
    : null

  return (
    <>
      <PageIntro
        kicker="Visiting"
        title="Hours, directions and how to reach us"
        lede="The front desk books appointments, answers billing questions and arranges ambulance pick-ups."
      />

      <Container className="grid gap-16 py-20 lg:grid-cols-12 lg:gap-16">
        {/* Hours */}
        <section className="lg:col-span-7" aria-labelledby="hours">
          <h2 id="hours" className="border-t-2 border-[#0B1F3A] pt-5 text-[28px] font-editorial font-normal tracking-[-0.015em] text-[#0B1F3A]">
            Opening hours
          </h2>
          <table className="mt-6 w-full text-[16px]">
            <tbody className="divide-y divide-slate-200 border-y border-slate-200">
              {HOURS.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row" className="py-4 pr-6 text-left align-top font-semibold text-[#0B1F3A]">{label}</th>
                  <td className="py-4 text-slate-600 sm:text-right">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-6 text-[15px] text-slate-500">
            Outpatient clinics are closed on Sundays and public holidays. The emergency department and pharmacy never close.
          </p>
        </section>

        {/* Address & contact */}
        <aside className="space-y-12 lg:col-span-5">
          <section aria-labelledby="address">
            <h2 id="address" className="border-t-2 border-[#0B1F3A] pt-5 text-[28px] font-editorial font-normal tracking-[-0.015em] text-[#0B1F3A]">
              Address
            </h2>
            {site?.addressLines.length ? (
              <address className="mt-6 text-[18px] not-italic leading-relaxed text-[#0B1F3A]">
                {site.hospitalName}
                <br />
                {site.addressLines.map((line) => (
                  <span key={line} className="block">{line}</span>
                ))}
              </address>
            ) : null}
            {mapsHref ? (
              <a
                href={mapsHref}
                target="_blank"
                rel="noreferrer"
                className="mt-5 inline-flex items-center gap-1.5 border-b border-[#0B1F3A]/25 pb-1 text-[15px] font-semibold text-[#0B1F3A] hover:border-primary hover:text-primary"
              >
                Open in Google Maps <ArrowUpRight className="size-4" aria-hidden />
              </a>
            ) : null}
            <dl className="mt-8 divide-y divide-slate-200 border-y border-slate-200 text-[15px]">
              <div className="grid grid-cols-[7rem_1fr] gap-4 py-3">
                <dt className="text-slate-500">By metro</dt>
                <dd className="text-slate-700">Lajpat Nagar station (Violet and Pink lines), about ten minutes on foot.</dd>
              </div>
              <div className="grid grid-cols-[7rem_1fr] gap-4 py-3">
                <dt className="text-slate-500">By car</dt>
                <dd className="text-slate-700">Visitor parking at the Ring Road entrance; drop-off bay at the emergency gate.</dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="desk">
            <h2 id="desk" className="border-t-2 border-[#0B1F3A] pt-5 text-[28px] font-editorial font-normal tracking-[-0.015em] text-[#0B1F3A]">
              Front desk
            </h2>
            <dl className="mt-6 divide-y divide-slate-200 border-y border-slate-200 text-[15px]">
              {site?.phone ? (
                <div className="grid grid-cols-[7rem_1fr] gap-4 py-3">
                  <dt className="text-slate-500">Telephone</dt>
                  <dd><a href={`tel:${tel}`} className="font-semibold tabular-nums text-[#0B1F3A] hover:text-primary">{site.phone}</a></dd>
                </div>
              ) : null}
              {site?.email ? (
                <div className="grid grid-cols-[7rem_1fr] gap-4 py-3">
                  <dt className="text-slate-500">Email</dt>
                  <dd><a href={`mailto:${site.email}`} className="font-semibold text-[#0B1F3A] hover:text-primary">{site.email}</a></dd>
                </div>
              ) : null}
              <div className="grid grid-cols-[7rem_1fr] gap-4 py-3">
                <dt className="text-slate-500">Online</dt>
                <dd><Link href="/book" className="font-semibold text-primary hover:underline">Book an appointment</Link></dd>
              </div>
            </dl>
            <TextLink href="/login" className="mt-6">Patient portal sign-in</TextLink>
          </section>
        </aside>
      </Container>
    </>
  )
}
