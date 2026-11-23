import Link from "next/link"
import { Ambulance, Car, Clock, Mail, MapPin, Phone, TrainFront } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageIntro } from "@/components/site/site-bits"
import { getSiteInfo } from "@/lib/public/site"

export const dynamic = "force-dynamic"
export const metadata = { title: "Contact & directions — DigitalFueled Multispeciality Hospital" }

const HOURS = [
  ["Emergency & pharmacy", "Open 24 hours, 7 days"],
  ["Outpatient clinics", "Mon – Sat, 9:00 AM – 7:00 PM"],
  ["Laboratory sample collection", "Mon – Sat, 7:30 AM – 8:00 PM · Sun 8:00 AM – 1:00 PM"],
  ["Billing & insurance desk", "Mon – Sat, 8:00 AM – 8:00 PM"],
  ["Visiting hours (wards)", "11:00 AM – 1:00 PM and 5:00 PM – 7:00 PM"],
]

export default async function ContactPage() {
  const site = await getSiteInfo()
  const tel = site?.phone?.replace(/\s/g, "")
  return (
    <>
      <PageIntro eyebrow="Contact" title="Visit, call or write to us" description="Our front desk can book appointments, answer billing questions and arrange ambulance pick-ups." />
      <div className="mx-auto grid grid-cols-1 max-w-7xl gap-6 px-4 py-12 sm:px-6 md:py-16 lg:grid-cols-3">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6">
          <Ambulance className="size-7 text-red-700" aria-hidden />
          <h2 className="mt-3 text-lg font-semibold text-red-900">Medical emergency</h2>
          <p className="mt-1 text-sm text-red-800">Our emergency department is always open. For an ambulance, call:</p>
          {tel ? (
            <a href={`tel:${tel}`} className="mt-4 block text-2xl font-semibold tabular-nums text-red-800">{site?.phone}</a>
          ) : null}
          <p className="mt-1 text-sm text-red-800">or the national emergency number 112.</p>
        </div>
        <div className="rounded-xl border bg-white p-6 lg:col-span-2">
          <h2 className="text-lg font-semibold text-slate-900">Front desk</h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {site?.addressLines.length ? (
              <li className="flex gap-3">
                <MapPin className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <span>
                  <span className="block text-sm text-slate-500">Address</span>
                  <span className="font-medium text-slate-800">{site.hospitalName}<br />{site.addressLines.join(", ")}</span>
                </span>
              </li>
            ) : null}
            {site?.phone ? (
              <li className="flex gap-3">
                <Phone className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <span>
                  <span className="block text-sm text-slate-500">Appointments & enquiries</span>
                  <a href={`tel:${tel}`} className="font-medium text-slate-800 hover:text-primary">{site.phone}</a>
                </span>
              </li>
            ) : null}
            {site?.email ? (
              <li className="flex gap-3">
                <Mail className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                <span>
                  <span className="block text-sm text-slate-500">Email</span>
                  <a href={`mailto:${site.email}`} className="font-medium text-slate-800 hover:text-primary">{site.email}</a>
                </span>
              </li>
            ) : null}
            <li className="flex gap-3">
              <Clock className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <span>
                <span className="block text-sm text-slate-500">Prefer to book yourself?</span>
                <Link href="/book" className="font-medium text-primary hover:underline">Book online in a minute</Link>
              </span>
            </li>
          </ul>
        </div>
        <div className="rounded-xl border bg-white p-6 lg:col-span-2">
          <h2 className="text-lg font-semibold text-slate-900">Hours</h2>
          <table className="mt-3 w-full text-sm">
            <tbody className="divide-y">
              {HOURS.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row" className="py-3 pr-4 text-left font-medium text-slate-700">{label}</th>
                  <td className="py-3 text-right text-slate-600">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="rounded-xl border bg-white p-6">
          <h2 className="text-lg font-semibold text-slate-900">Getting here</h2>
          <ul className="mt-4 space-y-4 text-sm text-slate-600">
            <li className="flex gap-3">
              <TrainFront className="mt-0.5 size-5 shrink-0 text-slate-400" aria-hidden />
              <span>Lajpat Nagar metro station (Violet & Pink lines) is about 10 minutes away on foot.</span>
            </li>
            <li className="flex gap-3">
              <Car className="mt-0.5 size-5 shrink-0 text-slate-400" aria-hidden />
              <span>Visitor parking at the Ring Road entrance; drop-off bay at the emergency gate.</span>
            </li>
          </ul>
          {site?.addressLines.length ? (
            <Button asChild variant="outline" className="mt-5 w-full">
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${site.hospitalName}, ${site.addressLines.join(", ")}`)}`}
                target="_blank"
                rel="noreferrer"
              >
                Open in Google Maps
              </a>
            </Button>
          ) : null}
        </div>
      </div>
    </>
  )
}
