import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Letterhead, PrintFooter } from "@/components/print/letterhead"
import { PrintToolbar } from "@/components/print/print-toolbar"
import { ReportPatientBlock, Watermark } from "@/components/print/report-patient"
import { logPhiView } from "@/lib/audit/phi"
import { formatDateTime, toNumber } from "@/lib/format"
import { getLabReportForPrint } from "@/lib/queries/print"
import { requireSession } from "@/lib/rbac/guard"
import { FLAG_LABELS, LAB_CATEGORY_LABELS, LAB_STATUS_LABELS, SPECIMEN_LABELS } from "@/lib/validation/diagnostics"

export const metadata: Metadata = { title: "Laboratory report" }
export const dynamic = "force-dynamic"

const FLAG_MARK: Record<string, string> = {
  LOW: "L",
  HIGH: "H",
  CRITICAL_LOW: "LL",
  CRITICAL_HIGH: "HH",
  ABNORMAL: "A",
}

function num(value: Parameters<typeof toNumber>[0] | null) {
  return value === null || value === undefined ? null : toNumber(value)
}

export default async function LabReportPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const context = await requireSession(`/print/lab/${id}`)
  const order = await getLabReportForPrint(context, id)
  if (!order || order.labItems.length === 0) notFound()

  await logPhiView(context, {
    patientId: order.patient.id,
    entityLabel: `printed lab report ${order.orderNo}`,
    path: `/print/lab/${order.id}`,
  })

  const org = order.organization
  const fmt = { timezone: org.timezone, locale: org.locale }
  const allVerified = order.labItems.every((item) => item.status === "VERIFIED")
  const cancelled = order.status === "CANCELLED"
  const verifiers = Array.from(
    new Map(
      order.labItems
        .filter((item) => item.verifiedBy)
        .map((item) => [item.verifiedBy!.name, item.verifiedBy!.designation])
    )
  )
  const lastVerified = order.labItems
    .map((item) => item.verifiedAt)
    .filter((value): value is Date => Boolean(value))
    .sort((a, b) => b.getTime() - a.getTime())[0]

  const groups = order.labItems.reduce<Record<string, typeof order.labItems>>((acc, item) => {
    ;(acc[item.category] ??= []).push(item)
    return acc
  }, {})

  const location = order.admission
    ? [order.admission.admissionNo, order.admission.ward?.name, order.admission.bed ? `Bed ${order.admission.bed.code}` : null]
        .filter(Boolean)
        .join(" · ")
    : order.encounter
      ? `OPD · ${order.encounter.encounterNo}`
      : null

  return (
    <>
      <PrintToolbar
        title={`Lab report ${order.orderNo}`}
        backHref={order.audience === "staff" ? `/lab/${order.id}` : "/portal/reports"}
      />
      <main className="print-sheet relative mx-auto my-6 min-h-[297mm] w-[210mm] bg-white px-[14mm] py-[12mm] shadow-[0_1px_3px_rgba(0,0,0,.08),0_8px_30px_rgba(0,0,0,.06)]">
        {cancelled ? <Watermark text="Cancelled" /> : !allVerified ? <Watermark text="Provisional" /> : null}

        <Letterhead
          organization={org}
          facility={order.facility}
          title="Laboratory report"
          meta={[
            { label: "Order no.", value: order.orderNo },
            ...(order.sample ? [{ label: "Sample", value: order.sample.sampleNo }] : []),
            { label: "Ordered", value: formatDateTime(order.orderedAt, fmt) },
            ...(lastVerified ? [{ label: "Reported", value: formatDateTime(lastVerified, fmt) }] : []),
          ]}
        />

        <ReportPatientBlock
          patient={order.patient}
          patientIdLabel={org.patientIdLabel}
          referredBy={order.orderedBy ? [order.orderedBy.name, order.orderedBy.designation].filter(Boolean).join(", ") : null}
          location={location}
          extra={[
            {
              label: "Specimen",
              value: order.sample ? SPECIMEN_LABELS[order.sample.specimen as keyof typeof SPECIMEN_LABELS] ?? order.sample.specimen : null,
            },
            { label: "Collected", value: order.sample?.collectedAt ? formatDateTime(order.sample.collectedAt, fmt) : null },
            { label: "Received", value: order.sample?.receivedAt ? formatDateTime(order.sample.receivedAt, fmt) : null },
            { label: "Priority", value: order.priority === "ROUTINE" ? "Routine" : order.priority },
          ]}
        />

        {!allVerified && !cancelled ? (
          <p className="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-[10.5px] text-amber-900">
            Provisional — some results are not yet verified by a pathologist and may change. Do not act on
            unverified values without speaking to the laboratory.
          </p>
        ) : null}

        <table className="mt-5 w-full border-collapse text-[11.5px]">
          <thead>
            <tr className="border-y border-neutral-300 text-left text-[9.5px] tracking-wider text-neutral-500 uppercase">
              <th className="py-1.5 pr-2 font-medium">Investigation</th>
              <th className="py-1.5 pr-2 text-right font-medium">Result</th>
              <th className="w-8 py-1.5 font-medium" />
              <th className="py-1.5 pr-2 font-medium">Unit</th>
              <th className="py-1.5 font-medium">Reference interval</th>
            </tr>
          </thead>
          {Object.entries(groups).map(([category, items]) => (
            <tbody key={category} className="avoid-break">
              <tr>
                <td colSpan={5} className="pt-3 pb-1 text-[10px] font-semibold tracking-wider text-neutral-700 uppercase">
                  {LAB_CATEGORY_LABELS[category as keyof typeof LAB_CATEGORY_LABELS] ?? category}
                </td>
              </tr>
              {items.map((item) => {
                const value = num(item.value)
                const shown = value !== null ? String(value) : item.valueText
                const low = num(item.refLow)
                const high = num(item.refHigh)
                const reference = item.refText ?? (low !== null && high !== null ? `${low} – ${high}` : low !== null ? `≥ ${low}` : high !== null ? `≤ ${high}` : "—")
                const flagged = item.flag && item.flag !== "NORMAL"
                const critical = item.flag === "CRITICAL_LOW" || item.flag === "CRITICAL_HIGH"
                const pending = item.status !== "VERIFIED" && item.status !== "RESULTED"
                return (
                  <tr key={item.id} className="border-b border-neutral-100 align-top">
                    <td className="py-1.5 pr-2">
                      <span className="text-neutral-900">{item.testName}</span>
                      {item.status !== "VERIFIED" ? (
                        <span className="ml-1.5 text-[9.5px] text-amber-700">
                          ({LAB_STATUS_LABELS[item.status as keyof typeof LAB_STATUS_LABELS] ?? item.status}
                          {item.status === "RESULTED" ? ", not verified" : ""})
                        </span>
                      ) : null}
                      {item.remarks ? <p className="text-[10px] text-neutral-500">{item.remarks}</p> : null}
                    </td>
                    <td className={`py-1.5 pr-2 text-right tabular-nums ${flagged ? "font-semibold" : ""} ${critical ? "text-red-700" : "text-neutral-900"}`}>
                      {pending ? <span className="font-normal text-neutral-400">pending</span> : shown ?? "—"}
                    </td>
                    <td
                      className={`py-1.5 text-[10px] font-semibold ${critical ? "text-red-700" : "text-neutral-700"}`}
                      title={item.flag ? FLAG_LABELS[item.flag as keyof typeof FLAG_LABELS] : undefined}
                    >
                      {item.flag ? FLAG_MARK[item.flag] ?? "" : ""}
                    </td>
                    <td className="py-1.5 pr-2 text-neutral-600">{item.unit ?? ""}</td>
                    <td className="py-1.5 text-neutral-600">{reference}</td>
                  </tr>
                )
              })}
            </tbody>
          ))}
        </table>

        <p className="mt-2 text-[9.5px] text-neutral-500">
          Flags: L low · H high · LL / HH critical (phoned to the treating team) · A abnormal. Reference intervals are
          for adults unless stated and depend on the method used.
        </p>

        <p className="mt-6 text-center text-[10px] tracking-[0.3em] text-neutral-400 uppercase">— End of report —</p>

        <section className="avoid-break mt-8 flex justify-end gap-10">
          {verifiers.length ? (
            verifiers.map(([name, designation]) => (
              <div key={name} className="min-w-[46mm] border-t border-neutral-400 pt-1 text-center text-[10.5px]">
                <p className="font-medium text-neutral-900">{name}</p>
                <p className="text-neutral-500">{designation ?? "Verified by"}</p>
              </div>
            ))
          ) : (
            <div className="min-w-[46mm] border-t border-neutral-400 pt-1 text-center text-[10.5px] text-neutral-500">
              Awaiting verification
            </div>
          )}
        </section>

        <PrintFooter
          printedBy={context.name ?? "Staff"}
          printedAt={formatDateTime(new Date(), fmt)}
          note="Results relate only to the sample received. Electronically verified; no signature required. Interpret together with the clinical picture."
        />
      </main>
    </>
  )
}
