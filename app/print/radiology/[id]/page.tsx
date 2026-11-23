import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Letterhead, PrintFooter } from "@/components/print/letterhead"
import { PrintToolbar } from "@/components/print/print-toolbar"
import { ReportPatientBlock, Watermark } from "@/components/print/report-patient"
import { logPhiView } from "@/lib/audit/phi"
import { formatDateTime, toNumber } from "@/lib/format"
import { getImagingReportForPrint } from "@/lib/queries/print"
import { requireSession } from "@/lib/rbac/guard"
import { MODALITY_LABELS } from "@/lib/validation/diagnostics"

export const metadata: Metadata = { title: "Imaging report" }
export const dynamic = "force-dynamic"

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="avoid-break mt-5">
      <p className="text-[9.5px] font-semibold tracking-wider text-neutral-500 uppercase">{label}</p>
      <div className="mt-1 text-[12px] leading-relaxed whitespace-pre-line text-neutral-900">{children}</div>
    </section>
  )
}

export default async function ImagingReportPrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const context = await requireSession(`/print/radiology/${id}`)
  const study = await getImagingReportForPrint(context, id)
  if (!study) notFound()

  const order = study.order
  await logPhiView(context, {
    patientId: order.patient.id,
    entityLabel: `printed imaging report ${order.orderNo}`,
    path: `/print/radiology/${study.id}`,
  })

  const org = order.organization
  const fmt = { timezone: org.timezone, locale: org.locale }
  const reported = Boolean(study.reportedAt && (study.findings || study.impression))
  const verified = study.status === "VERIFIED"
  const modality = MODALITY_LABELS[study.modality as keyof typeof MODALITY_LABELS] ?? study.modality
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
        title={`Imaging report ${order.orderNo}`}
        backHref={study.audience === "staff" ? `/radiology/${study.id}` : "/portal/reports"}
      />
      <main className="print-sheet relative mx-auto my-6 min-h-[297mm] w-[210mm] bg-white px-[14mm] py-[12mm] shadow-[0_1px_3px_rgba(0,0,0,.08),0_8px_30px_rgba(0,0,0,.06)]">
        {study.status === "CANCELLED" ? (
          <Watermark text="Cancelled" />
        ) : !reported ? (
          <Watermark text="Not reported" />
        ) : !verified ? (
          <Watermark text="Preliminary" />
        ) : null}

        <Letterhead
          organization={org}
          facility={order.facility}
          title="Imaging report"
          meta={[
            { label: "Order no.", value: order.orderNo },
            ...(study.performedAt ? [{ label: "Performed", value: formatDateTime(study.performedAt, fmt) }] : []),
            ...(study.reportedAt ? [{ label: "Reported", value: formatDateTime(study.reportedAt, fmt) }] : []),
          ]}
        />

        <ReportPatientBlock
          patient={order.patient}
          patientIdLabel={org.patientIdLabel}
          referredBy={order.orderedBy ? [order.orderedBy.name, order.orderedBy.designation].filter(Boolean).join(", ") : null}
          location={location}
          extra={[
            { label: "Modality", value: modality },
            { label: "Body part", value: study.bodyPart },
            { label: "Contrast", value: study.contrastUsed ? "Yes" : "No" },
            { label: "Dose", value: study.doseMgy !== null ? `${toNumber(study.doseMgy)} mGy` : null },
          ]}
        />

        <h2 className="mt-6 text-[15px] font-semibold text-neutral-900">{study.examName}</h2>

        {study.isCritical ? (
          <p className="mt-2 rounded border border-red-300 bg-red-50 px-3 py-1.5 text-[10.5px] font-medium text-red-800">
            Critical finding — communicated to the treating team at the time of reporting.
          </p>
        ) : null}
        {reported && !verified ? (
          <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-[10.5px] text-amber-900">
            Preliminary report — awaiting final verification. The final report may differ.
          </p>
        ) : null}

        {study.clinicalNotes ? <Section label="Clinical information">{study.clinicalNotes}</Section> : null}
        {reported ? (
          <>
            {study.findings ? <Section label="Findings">{study.findings}</Section> : null}
            {study.impression ? (
              <Section label="Impression">
                <span className="font-medium">{study.impression}</span>
              </Section>
            ) : null}
            {study.recommendation ? <Section label="Recommendation">{study.recommendation}</Section> : null}
          </>
        ) : (
          <p className="mt-6 text-[12px] text-neutral-500">This study has not been reported yet.</p>
        )}

        <p className="mt-8 text-center text-[10px] tracking-[0.3em] text-neutral-400 uppercase">— End of report —</p>

        <section className="avoid-break mt-8 flex justify-between gap-10 text-[10.5px]">
          <div className="text-neutral-500">{study.performedBy ? <>Technologist: {study.performedBy.name}</> : null}</div>
          <div className="min-w-[50mm] border-t border-neutral-400 pt-1 text-center">
            <p className="font-medium text-neutral-900">{study.reportedBy?.name ?? "Awaiting report"}</p>
            <p className="text-neutral-500">{study.reportedBy?.designation ?? "Radiologist"}</p>
          </div>
        </section>

        <PrintFooter
          printedBy={context.name ?? "Staff"}
          printedAt={formatDateTime(new Date(), fmt)}
          note="Imaging findings must be correlated clinically. Images are retained by the department and available on request."
        />
      </main>
    </>
  )
}
