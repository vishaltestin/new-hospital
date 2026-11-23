import { LogoMark } from "@/components/brand/logo"

export interface LetterheadOrg {
  name: string
  legalName: string | null
  registrationNo: string | null
  taxId: string | null
  taxNumberLabel: string
  phone: string | null
  email: string | null
  website: string | null
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  state: string | null
  postalCode: string | null
}

export interface LetterheadFacility {
  name: string
  registrationNo: string | null
  phone: string | null
  email: string | null
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  state: string | null
  postalCode: string | null
}

function address(parts: (string | null | undefined)[]) {
  return parts.filter(Boolean).join(", ")
}

/** Hospital letterhead with a document title block on the right. */
export function Letterhead({
  organization,
  facility,
  title,
  meta,
}: {
  organization: LetterheadOrg
  facility: LetterheadFacility
  title: string
  meta?: { label: string; value: string }[]
}) {
  const line = address([
    facility.addressLine1 ?? organization.addressLine1,
    facility.addressLine2 ?? organization.addressLine2,
    facility.city ?? organization.city,
    facility.state ?? organization.state,
    facility.postalCode ?? organization.postalCode,
  ])
  const contact = [
    facility.phone ?? organization.phone,
    facility.email ?? organization.email,
    organization.website?.replace(/^https?:\/\//, ""),
  ].filter(Boolean)

  return (
    <header className="flex items-start justify-between gap-8 border-b-2 border-[#1659C7] pb-5">
      <div className="flex gap-3.5">
        <LogoMark className="size-12 shrink-0" />
        <div className="space-y-0.5">
          <p className="font-semibold text-[1.45rem] leading-tight text-neutral-900">
            {facility.name}
          </p>
          <p className="text-[10.5px] text-neutral-600">
            A unit of {organization.legalName ?? organization.name}
          </p>
          {line ? (
            <p className="text-[10.5px] text-neutral-600">{line}</p>
          ) : null}
          {contact.length ? (
            <p className="text-[10.5px] text-neutral-600">
              {contact.join("  ·  ")}
            </p>
          ) : null}
          <p className="text-[10.5px] text-neutral-600">
            {[
              organization.taxId
                ? `${organization.taxNumberLabel}: ${organization.taxId}`
                : null,
              (facility.registrationNo ?? organization.registrationNo)
                ? `Reg. No: ${facility.registrationNo ?? organization.registrationNo}`
                : null,
            ]
              .filter(Boolean)
              .join("  ·  ")}
          </p>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[11px] font-semibold tracking-[0.18em] text-[#1659C7] uppercase">
          {title}
        </p>
        {meta?.length ? (
          <dl className="mt-2 space-y-0.5 text-[11px]">
            {meta.map((item) => (
              <div key={item.label} className="flex justify-end gap-2">
                <dt className="text-neutral-500">{item.label}</dt>
                <dd className="font-medium text-neutral-900 tabular-nums">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </header>
  )
}

/** Small labelled value used in patient/doctor blocks. */
export function Field({
  label,
  value,
  mono,
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
}) {
  return (
    <div>
      <p className="text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">
        {label}
      </p>
      <p
        className={`text-[11.5px] text-neutral-900 ${mono ? "font-mono" : ""}`}
      >
        {value || "—"}
      </p>
    </div>
  )
}

/** Footer line printed at the bottom of every document. */
export function PrintFooter({
  note,
  printedBy,
  printedAt,
}: {
  note?: string
  printedBy: string
  printedAt: string
}) {
  return (
    <footer className="mt-10 flex items-end justify-between gap-6 border-t border-neutral-200 pt-3 text-[9.5px] text-neutral-500">
      <p className="max-w-[60%]">
        {note ?? "This is a computer-generated document."}
      </p>
      <p className="text-right">
        Printed by {printedBy}
        <br />
        {printedAt}
      </p>
    </footer>
  )
}
