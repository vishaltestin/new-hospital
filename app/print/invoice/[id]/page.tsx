import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Field, Letterhead, PrintFooter } from "@/components/print/letterhead"
import { PrintToolbar } from "@/components/print/print-toolbar"
import { gstSplit, toNumber } from "@/lib/billing/money"
import { calculateAge, formatDate, formatDateTime } from "@/lib/format"
import { rupeesInWords } from "@/lib/print/amount-in-words"
import { getInvoiceForPrint } from "@/lib/queries/print"
import { requirePermission } from "@/lib/rbac/guard"
import {
  CHARGE_SOURCE_LABELS,
  CLAIM_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/validation/billing"
import { GENDER_LABELS } from "@/lib/validation/patient"

export const metadata: Metadata = { title: "Invoice" }
export const dynamic = "force-dynamic"

const TYPE_LABEL: Record<string, string> = {
  OPD: "Outpatient",
  IPD: "Inpatient",
  PHARMACY: "Pharmacy",
  DIAGNOSTIC: "Diagnostics",
  PACKAGE: "Package",
  MIXED: "Outpatient",
  ADVANCE: "Advance",
}

export default async function InvoicePrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const context = await requirePermission("billing:read", {
    nextPath: `/print/invoice/${id}`,
  })
  const invoice = await getInvoiceForPrint(context, id)
  if (!invoice) notFound()

  const org = invoice.organization
  const fmt = { timezone: org.timezone, locale: org.locale }
  const money = new Intl.NumberFormat(org.locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  const rupee = (value: number) => `₹${money.format(value)}`

  const subtotal = toNumber(invoice.subtotal)
  const discount = toNumber(invoice.discountAmount)
  const tax = toNumber(invoice.taxAmount)
  const roundOff = toNumber(invoice.roundOff)
  const total = toNumber(invoice.totalAmount)
  const paid = toNumber(invoice.paidAmount)
  const insurance = toNumber(invoice.insuranceAmount)
  const balance = toNumber(invoice.balanceAmount)
  const { cgst, sgst } = gstSplit(tax)
  // Healthcare services are GST-exempt in India; a bill with no taxable line
  // is a Bill of Supply, not a Tax Invoice.
  const docTitle = tax > 0 ? "Tax Invoice" : "Bill of Supply"
  const isDraft = invoice.status === "DRAFT"
  const isVoid = invoice.status === "CANCELLED"

  const patient = invoice.patient
  const patientName = [patient.firstName, patient.middleName, patient.lastName]
    .filter(Boolean)
    .join(" ")
  const age = calculateAge(patient.dateOfBirth)
  const doctor =
    invoice.encounter?.doctorProfile?.user.name ??
    invoice.admission?.admittingDoctor?.name ??
    null

  // Group lines by charge type so a long inpatient bill reads like a hospital bill.
  const groups = new Map<string, typeof invoice.items>()
  for (const item of invoice.items) {
    const key = item.sourceType
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  let lineNo = 0

  return (
    <>
      <PrintToolbar
        title={`${docTitle} ${invoice.invoiceNo}`}
        backHref={`/billing/${invoice.id}`}
      />
      <main className="print-sheet relative mx-auto my-6 min-h-[297mm] w-[210mm] bg-white px-[14mm] py-[12mm] shadow-[0_1px_3px_rgba(0,0,0,.08),0_8px_30px_rgba(0,0,0,.06)]">
        {isDraft || isVoid ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden">
            <p className="-rotate-[28deg] text-[110px] font-bold tracking-widest text-neutral-900/[0.05] uppercase">
              {isVoid ? "Cancelled" : "Draft"}
            </p>
          </div>
        ) : null}

        <Letterhead
          organization={org}
          facility={invoice.facility}
          title={docTitle}
          meta={[
            { label: "Invoice no.", value: invoice.invoiceNo },
            {
              label: "Date",
              value: formatDate(invoice.issuedAt ?? invoice.createdAt, fmt),
            },
            ...(invoice.dueDate && balance > 0
              ? [{ label: "Due", value: formatDate(invoice.dueDate, fmt) }]
              : []),
            { label: "Type", value: TYPE_LABEL[invoice.type] ?? invoice.type },
          ]}
        />

        <section className="mt-5 grid grid-cols-[1.4fr_1fr] gap-6 rounded-md border border-neutral-200 p-4">
          <div className="grid grid-cols-2 gap-x-6 gap-y-2.5">
            <div className="col-span-2">
              <p className="text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">
                Billed to
              </p>
              <p className="text-[14px] font-semibold text-neutral-900">
                {patientName}
              </p>
            </div>
            <Field label={org.patientIdLabel} value={patient.mrn} mono />
            <Field
              label="Age / Sex"
              value={`${age !== null ? `${age} y` : "—"} / ${GENDER_LABELS[patient.gender]}`}
            />
            <Field label="Mobile" value={patient.phone} />
            <Field
              label="Address"
              value={[patient.addressLine1, patient.city, patient.state]
                .filter(Boolean)
                .join(", ")}
            />
          </div>
          <div className="grid content-start gap-y-2.5 border-l border-neutral-200 pl-6">
            {invoice.admission ? (
              <>
                <Field
                  label="Admission"
                  value={invoice.admission.admissionNo}
                  mono
                />
                <Field
                  label="Stay"
                  value={`${formatDate(invoice.admission.admittedAt, fmt)} → ${
                    invoice.admission.dischargedAt
                      ? formatDate(invoice.admission.dischargedAt, fmt)
                      : "in house"
                  }`}
                />
                <Field
                  label="Ward / Bed"
                  value={[
                    invoice.admission.ward?.name,
                    invoice.admission.bed?.code,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
              </>
            ) : invoice.encounter ? (
              <Field label="Visit" value={invoice.encounter.encounterNo} mono />
            ) : null}
            {doctor ? <Field label="Consultant" value={doctor} /> : null}
          </div>
        </section>

        <table className="mt-5 w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-y border-neutral-300 bg-neutral-50 text-left text-[9.5px] tracking-wider text-neutral-600 uppercase">
              <th className="w-8 py-2 pl-2 font-medium">#</th>
              <th className="py-2 font-medium">Description</th>
              <th className="w-[72px] py-2 font-medium">Date</th>
              <th className="w-10 py-2 text-right font-medium">Qty</th>
              <th className="w-[72px] py-2 text-right font-medium">Rate</th>
              {discount > 0 ? (
                <th className="w-16 py-2 text-right font-medium">Disc.</th>
              ) : null}
              {tax > 0 ? (
                <th className="w-12 py-2 text-right font-medium">GST</th>
              ) : null}
              <th className="w-[84px] py-2 pr-2 text-right font-medium">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {[...groups.entries()].map(([sourceType, items]) => (
              <GroupRows
                key={sourceType}
                label={
                  CHARGE_SOURCE_LABELS[
                    sourceType as keyof typeof CHARGE_SOURCE_LABELS
                  ] ?? sourceType
                }
                showGroup={groups.size > 1}
                colSpan={6 + (discount > 0 ? 1 : 0) + (tax > 0 ? 1 : 0)}
                subtotal={rupee(
                  items.reduce((sum, item) => sum + toNumber(item.lineTotal), 0)
                )}
              >
                {items.map((item) => {
                  lineNo += 1
                  return (
                    <tr
                      key={item.id}
                      className="avoid-break border-b border-neutral-100 align-top"
                    >
                      <td className="py-1.5 pl-2 text-neutral-500 tabular-nums">
                        {lineNo}
                      </td>
                      <td className="py-1.5 pr-3 text-neutral-900">
                        {item.description.replace(
                          /\s*\(\d{4}-\d{2}-\d{2}\)$/,
                          ""
                        )}
                      </td>
                      <td className="py-1.5 text-neutral-600 tabular-nums">
                        {formatDate(item.serviceDate, fmt).replace(
                          / \d{4}$/,
                          ""
                        )}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {toNumber(item.quantity)}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">
                        {money.format(toNumber(item.unitPrice))}
                      </td>
                      {discount > 0 ? (
                        <td className="py-1.5 text-right text-neutral-600 tabular-nums">
                          {toNumber(item.discountAmount)
                            ? money.format(toNumber(item.discountAmount))
                            : "—"}
                        </td>
                      ) : null}
                      {tax > 0 ? (
                        <td className="py-1.5 text-right text-neutral-600 tabular-nums">
                          {toNumber(item.taxRate)
                            ? `${toNumber(item.taxRate)}%`
                            : "—"}
                        </td>
                      ) : null}
                      <td className="py-1.5 pr-2 text-right font-medium tabular-nums">
                        {money.format(toNumber(item.lineTotal))}
                      </td>
                    </tr>
                  )
                })}
              </GroupRows>
            ))}
          </tbody>
        </table>

        <section className="avoid-break mt-5 grid grid-cols-[1fr_260px] gap-8">
          <div className="space-y-4">
            <div>
              <p className="text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">
                Amount in words
              </p>
              <p className="text-[11.5px] font-medium text-neutral-900">
                {rupeesInWords(total)}
              </p>
            </div>
            {invoice.allocations.length > 0 ? (
              <div>
                <p className="mb-1 text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">
                  Payments received
                </p>
                <table className="w-full text-[10.5px]">
                  <tbody>
                    {invoice.allocations.map((allocation) => (
                      <tr
                        key={allocation.id}
                        className="border-b border-neutral-100"
                      >
                        <td className="py-1 font-mono text-neutral-700">
                          {allocation.payment.paymentNo}
                        </td>
                        <td className="py-1 text-neutral-600">
                          {formatDate(allocation.payment.receivedAt, fmt)}
                        </td>
                        <td className="py-1 text-neutral-600">
                          {allocation.payment.isAdvance
                            ? "Advance adjusted"
                            : PAYMENT_METHOD_LABELS[allocation.payment.method]}
                          {allocation.payment.reference
                            ? ` · ${allocation.payment.reference}`
                            : ""}
                        </td>
                        <td className="py-1 text-right tabular-nums">
                          {rupee(toNumber(allocation.amount))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {invoice.claims.length > 0 ? (
              <div>
                <p className="mb-1 text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">
                  Insurance
                </p>
                {invoice.claims.map((claim) => (
                  <p
                    key={claim.claimNo}
                    className="text-[10.5px] text-neutral-700"
                  >
                    Claim <span className="font-mono">{claim.claimNo}</span>
                    {claim.policy
                      ? ` · ${claim.policy.insurerName}, policy ${claim.policy.policyNo}`
                      : ""}
                    {" · "}
                    {CLAIM_STATUS_LABELS[claim.status] ?? claim.status}
                    {toNumber(claim.approvedAmount) > 0
                      ? ` · approved ${rupee(toNumber(claim.approvedAmount))}`
                      : ""}
                  </p>
                ))}
              </div>
            ) : null}
            {invoice.discountReason ? (
              <p className="text-[10.5px] text-neutral-600">
                Discount: {invoice.discountReason}
              </p>
            ) : null}
            {invoice.notes && !invoice.notes.startsWith("seed:") ? (
              <p className="text-[10.5px] text-neutral-600">{invoice.notes}</p>
            ) : null}
          </div>

          <dl className="space-y-1 text-[11px]">
            <Row label="Gross amount" value={rupee(subtotal)} />
            {discount > 0 ? (
              <Row label="Less: discount" value={`− ${rupee(discount)}`} />
            ) : null}
            {tax > 0 ? (
              <>
                <Row label="CGST" value={rupee(cgst)} />
                <Row label="SGST" value={rupee(sgst)} />
              </>
            ) : null}
            {roundOff !== 0 ? (
              <Row label="Round off" value={rupee(roundOff)} />
            ) : null}
            <div className="flex justify-between border-y-2 border-neutral-900 py-1.5 text-[13px] font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{rupee(total)}</dd>
            </div>
            {paid > 0 ? <Row label="Paid" value={rupee(paid)} /> : null}
            {insurance > 0 ? (
              <Row label="Insurance (approved)" value={rupee(insurance)} />
            ) : null}
            <div
              className={`flex justify-between rounded px-2 py-1.5 text-[12px] font-semibold ${
                balance > 0
                  ? "bg-amber-50 text-amber-900"
                  : "bg-emerald-50 text-emerald-900"
              }`}
            >
              <dt>{balance > 0 ? "Balance due" : "Settled"}</dt>
              <dd className="tabular-nums">{rupee(balance)}</dd>
            </div>
          </dl>
        </section>

        <section className="avoid-break mt-12 flex items-end justify-between text-[10.5px]">
          <div className="max-w-[55%] space-y-1 text-neutral-500">
            {tax === 0 ? (
              <p>
                Healthcare services are exempt from GST under Notification
                12/2017 – Central Tax (Rate).
              </p>
            ) : null}
            <p>
              Please retain this {docTitle.toLowerCase()} for insurance and
              reimbursement claims.
            </p>
          </div>
          <div className="text-center">
            <div className="mb-1 h-10 w-44 border-b border-neutral-400" />
            <p className="font-medium text-neutral-800">Authorised signatory</p>
            <p className="text-neutral-500">
              {invoice.createdBy?.name ?? "Billing"}
            </p>
          </div>
        </section>

        <PrintFooter
          printedBy={context.name ?? "Staff"}
          printedAt={formatDateTime(new Date(), fmt)}
          note={`${docTitle} ${invoice.invoiceNo} · computer-generated, valid without signature when settled.`}
        />
      </main>
    </>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-neutral-700">
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}

function GroupRows({
  label,
  showGroup,
  colSpan,
  subtotal,
  children,
}: {
  label: string
  showGroup: boolean
  colSpan: number
  subtotal: string
  children: React.ReactNode
}) {
  if (!showGroup) return <>{children}</>
  return (
    <>
      <tr className="avoid-break">
        <td
          colSpan={colSpan - 1}
          className="pt-3 pb-1 pl-2 text-[10px] font-semibold tracking-wider text-[#1659C7] uppercase"
        >
          {label}
        </td>
        <td className="pt-3 pr-2 pb-1 text-right text-[10px] font-medium text-neutral-500 tabular-nums">
          {subtotal}
        </td>
      </tr>
      {children}
    </>
  )
}
