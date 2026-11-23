import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Field, Letterhead, PrintFooter } from "@/components/print/letterhead"
import { PrintToolbar } from "@/components/print/print-toolbar"
import {
  calculateAge,
  formatDate,
  formatDateTime,
  titleCase,
} from "@/lib/format"
import { describeFrequency } from "@/lib/print/frequency"
import { getDischargeForPrint } from "@/lib/queries/print"
import { requirePermission } from "@/lib/rbac/guard"
import { DISCHARGE_TYPE_LABELS } from "@/lib/validation/clinical"
import { BLOOD_GROUP_LABELS, GENDER_LABELS } from "@/lib/validation/patient"
import { DRUG_FORM_LABELS, ROUTE_LABELS } from "@/lib/validation/pharmacy"

export const metadata: Metadata = { title: "Discharge summary" }
export const dynamic = "force-dynamic"

const FLAG_LABEL: Record<string, string> = {
  LOW: "L",
  HIGH: "H",
  CRITICAL_LOW: "LL",
  CRITICAL_HIGH: "HH",
  ABNORMAL: "A",
}

export default async function DischargePrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const context = await requirePermission("ipd:read", {
    nextPath: `/print/discharge/${id}`,
  })
  const data = await getDischargeForPrint(context, id)
  if (!data) notFound()
  const { admission, surgeries } = data

  const org = admission.organization
  const fmt = { timezone: org.timezone, locale: org.locale }
  const patient = admission.patient
  const patientName = [patient.firstName, patient.middleName, patient.lastName]
    .filter(Boolean)
    .join(" ")
  const age = calculateAge(patient.dateOfBirth)
  const isDischarged = admission.status === "DISCHARGED"
  const endAt = admission.dischargedAt ?? new Date()
  const days = Math.max(
    1,
    Math.ceil((endAt.getTime() - admission.admittedAt.getTime()) / 86_400_000)
  )

  const primary = admission.diagnoses.filter(
    (diagnosis) => diagnosis.type === "PRIMARY"
  )
  const secondary = admission.diagnoses.filter(
    (diagnosis) => diagnosis.type !== "PRIMARY"
  )
  const admissionNote = admission.clinicalNotes.find(
    (note) => note.type === "ADMISSION"
  )
  const progressNotes = admission.clinicalNotes.filter(
    (note) =>
      note.type === "PROGRESS" ||
      note.type === "CONSULT" ||
      note.type === "PROCEDURE"
  )
  const labs = admission.orders.flatMap((order) => order.labItems)
  const firstVitals = admission.vitals[0]
  const lastVitals = admission.vitals.at(-1)
  // Latest non-cancelled prescription = medication on discharge.
  const dischargeRx = admission.prescriptions[0]
  const transfers =
    admission.assignments.length > 1 ? admission.assignments : []

  const title = isDischarged ? "Discharge Summary" : "Interim Summary"

  return (
    <>
      <PrintToolbar
        title={`${title} · ${admission.admissionNo}`}
        backHref={`/ipd/${admission.id}`}
      />
      <main className="print-sheet relative mx-auto my-6 min-h-[297mm] w-[210mm] bg-white px-[14mm] py-[12mm] shadow-[0_1px_3px_rgba(0,0,0,.08),0_8px_30px_rgba(0,0,0,.06)]">
        <Letterhead
          organization={org}
          facility={admission.facility}
          title={title}
          meta={[
            { label: "Admission no.", value: admission.admissionNo },
            {
              label: "Admitted",
              value: formatDateTime(admission.admittedAt, fmt),
            },
            {
              label: isDischarged ? "Discharged" : "As of",
              value: formatDateTime(endAt, fmt),
            },
            {
              label: "Length of stay",
              value: `${days} day${days === 1 ? "" : "s"}`,
            },
          ]}
        />

        {!isDischarged ? (
          <p className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[10.5px] text-amber-900">
            <strong>Provisional.</strong> The patient is still admitted. This
            interim summary is for referral or insurance pre-authorisation, not
            a discharge document.
          </p>
        ) : null}

        <section className="mt-5 grid grid-cols-4 gap-x-6 gap-y-3 rounded-md border border-neutral-200 p-4">
          <div className="col-span-2">
            <p className="text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">
              Patient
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
          <Field
            label="Blood group"
            value={BLOOD_GROUP_LABELS[patient.bloodGroup]}
          />
          <Field label="Mobile" value={patient.phone} />
          <Field
            label="Next of kin"
            value={
              patient.emergencyContactName
                ? `${patient.emergencyContactName}${
                    patient.emergencyContactRelation
                      ? ` (${patient.emergencyContactRelation})`
                      : ""
                  }`
                : null
            }
          />
          <Field label="Kin phone" value={patient.emergencyContactPhone} />
          <Field label="Consultant" value={admission.admittingDoctor?.name} />
          <Field label="Department" value={admission.department?.name} />
          <Field
            label="Ward / Bed"
            value={[admission.ward?.name, admission.bed?.code]
              .filter(Boolean)
              .join(" · ")}
          />
          <Field
            label="Condition"
            value={
              isDischarged
                ? admission.dischargeType
                  ? DISCHARGE_TYPE_LABELS[admission.dischargeType]
                  : "Discharged"
                : "In house"
            }
          />
        </section>

        <Section title="Diagnosis">
          {admission.diagnoses.length === 0 ? (
            <p className="text-neutral-500">No diagnosis recorded.</p>
          ) : (
            <div className="grid grid-cols-2 gap-6">
              <div>
                <SubLabel>Primary</SubLabel>
                {primary.length ? (
                  primary.map((diagnosis, index) => (
                    <DiagnosisLine key={index} {...diagnosis} />
                  ))
                ) : (
                  <p className="text-neutral-500">—</p>
                )}
              </div>
              <div>
                <SubLabel>Secondary / comorbid</SubLabel>
                {secondary.length ? (
                  secondary.map((diagnosis, index) => (
                    <DiagnosisLine key={index} {...diagnosis} />
                  ))
                ) : (
                  <p className="text-neutral-500">—</p>
                )}
              </div>
            </div>
          )}
        </Section>

        <Section title="Reason for admission">
          <p>{admission.reason}</p>
          {admissionNote ? (
            <p className="mt-1.5 whitespace-pre-line text-neutral-700">
              {admissionNote.body}
            </p>
          ) : null}
          {firstVitals ? (
            <p className="mt-1.5 text-[10.5px] text-neutral-600">
              On admission: <VitalsLine vitals={firstVitals} />
            </p>
          ) : null}
        </Section>

        {surgeries.length ? (
          <Section title="Procedures">
            {surgeries.map((surgery) => (
              <p key={surgery.caseNo}>
                <span className="font-medium">{surgery.procedureName}</span>
                <span className="text-neutral-600">
                  {" "}
                  ·{" "}
                  {formatDate(surgery.actualStart ?? surgery.plannedStart, fmt)}
                  {surgery.surgeon ? ` · ${surgery.surgeon.name}` : ""}
                  {surgery.anaesthesiaType
                    ? ` · ${titleCase(surgery.anaesthesiaType)} anaesthesia`
                    : ""}
                  {surgery.status !== "COMPLETED"
                    ? ` · ${titleCase(surgery.status)}`
                    : ""}
                </span>
              </p>
            ))}
          </Section>
        ) : null}

        <Section title={isDischarged ? "Course in hospital" : "Course so far"}>
          {admission.dischargeSummary ? (
            <p className="whitespace-pre-line">{admission.dischargeSummary}</p>
          ) : progressNotes.length ? (
            <ul className="space-y-1.5">
              {progressNotes.map((note, index) => (
                <li key={index} className="grid grid-cols-[72px_1fr] gap-3">
                  <span className="text-[10.5px] text-neutral-500 tabular-nums">
                    {formatDate(note.signedAt ?? note.createdAt, fmt).replace(
                      / \d{4}$/,
                      ""
                    )}
                  </span>
                  <span className="whitespace-pre-line">
                    {note.title ? (
                      <span className="font-medium">{note.title}: </span>
                    ) : null}
                    {note.body}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-neutral-500">
              No signed progress notes for this stay yet.
            </p>
          )}
          {transfers.length ? (
            <p className="mt-2 text-[10.5px] text-neutral-600">
              Bed movement:{" "}
              {transfers
                .map(
                  (assignment) =>
                    `${assignment.bed.ward.name} ${assignment.bed.code} (${formatDate(assignment.startedAt, fmt).replace(/ \d{4}$/, "")})`
                )
                .join(" → ")}
            </p>
          ) : null}
        </Section>

        {labs.length ? (
          <Section title="Key investigations">
            <table className="w-full text-[10.5px]">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-[9px] tracking-wider text-neutral-500 uppercase">
                  <th className="py-1 font-medium">Test</th>
                  <th className="py-1 font-medium">Result</th>
                  <th className="py-1 font-medium">Reference</th>
                  <th className="py-1 text-right font-medium">Date</th>
                </tr>
              </thead>
              <tbody>
                {labs.map((lab, index) => {
                  const abnormal = lab.flag && lab.flag !== "NORMAL"
                  return (
                    <tr key={index} className="border-b border-neutral-100">
                      <td className="py-1">{lab.testName}</td>
                      <td
                        className={`py-1 tabular-nums ${abnormal ? "font-semibold text-red-800" : ""}`}
                      >
                        {lab.value !== null
                          ? Number(lab.value)
                          : (lab.valueText ?? "—")}{" "}
                        {lab.unit ?? ""}
                        {abnormal ? (
                          <span className="ml-1 text-[9px]">
                            {FLAG_LABEL[lab.flag!]}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-1 text-neutral-500 tabular-nums">
                        {lab.refText ??
                          (lab.refLow !== null && lab.refHigh !== null
                            ? `${Number(lab.refLow)}–${Number(lab.refHigh)}`
                            : "—")}
                      </td>
                      <td className="py-1 text-right text-neutral-500 tabular-nums">
                        {formatDate(lab.resultedAt, fmt).replace(/ \d{4}$/, "")}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Section>
        ) : null}

        {lastVitals && lastVitals !== firstVitals ? (
          <Section
            title={isDischarged ? "Condition at discharge" : "Latest vitals"}
          >
            <p>
              <VitalsLine vitals={lastVitals} />
              <span className="text-[10.5px] text-neutral-500">
                {" "}
                · {formatDateTime(lastVitals.recordedAt, fmt)}
              </span>
            </p>
          </Section>
        ) : null}

        <Section
          title={
            isDischarged ? "Medication on discharge" : "Current medication"
          }
        >
          {dischargeRx && dischargeRx.items.length ? (
            <table className="w-full text-[10.5px]">
              <thead>
                <tr className="border-b border-neutral-200 text-left text-[9px] tracking-wider text-neutral-500 uppercase">
                  <th className="py-1 font-medium">Medicine</th>
                  <th className="py-1 font-medium">Dose / route</th>
                  <th className="py-1 font-medium">Frequency</th>
                  <th className="py-1 text-right font-medium">Duration</th>
                </tr>
              </thead>
              <tbody>
                {dischargeRx.items.map((item, index) => (
                  <tr
                    key={index}
                    className="border-b border-neutral-100 align-top"
                  >
                    <td className="py-1">
                      <span className="font-medium">
                        {DRUG_FORM_LABELS[item.form]} {item.drugName}
                      </span>
                      {item.strength ? ` ${item.strength}` : ""}
                      {item.instructions ? (
                        <span className="block text-[10px] text-neutral-500">
                          {item.instructions}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-1">
                      {item.dose} · {ROUTE_LABELS[item.route]}
                    </td>
                    <td className="py-1">
                      {item.frequency}
                      {describeFrequency(item.frequency) ? (
                        <span className="text-neutral-500">
                          {" "}
                          ({describeFrequency(item.frequency)})
                        </span>
                      ) : null}
                    </td>
                    <td className="py-1 text-right tabular-nums">
                      {item.durationDays} d
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-neutral-500">No medication prescribed.</p>
          )}
        </Section>

        <Section title="Follow-up and advice">
          <ul className="list-disc space-y-0.5 pl-4">
            {admission.followUpDate ? (
              <li>
                Review in OPD with{" "}
                {admission.admittingDoctor?.name ?? "the treating consultant"}{" "}
                on{" "}
                <strong>
                  {formatDate(admission.followUpDate, {
                    ...fmt,
                    timezone: "UTC",
                  })}
                </strong>
                .
              </li>
            ) : (
              <li>
                Follow up in OPD with{" "}
                {admission.admittingDoctor?.name ?? "the treating consultant"}{" "}
                as advised.
              </li>
            )}
            <li>
              Continue medicines as listed; do not stop any medicine without
              medical advice.
            </li>
            <li>
              Return to the emergency department at once for fever,
              breathlessness, chest pain, bleeding, fainting or any worsening of
              symptoms. Emergency: {org.phone ?? "the hospital"}.
            </li>
          </ul>
        </Section>

        <section className="avoid-break mt-12 flex items-end justify-between gap-8 text-[10.5px]">
          <div className="text-center">
            <div className="mb-1 h-10 w-44 border-b border-neutral-400" />
            <p className="font-medium text-neutral-800">
              {admission.dischargedBy?.name ??
                admission.admittingDoctor?.name ??
                "Treating consultant"}
            </p>
            <p className="text-neutral-500">
              {admission.dischargedBy?.designation ??
                admission.admittingDoctor?.designation ??
                "Consultant"}
            </p>
          </div>
          <div className="text-center">
            <div className="mb-1 h-10 w-44 border-b border-neutral-400" />
            <p className="font-medium text-neutral-800">Patient / attendant</p>
            <p className="text-neutral-500">Summary explained and received</p>
          </div>
        </section>

        <PrintFooter
          printedBy={context.name ?? "Staff"}
          printedAt={formatDateTime(new Date(), fmt)}
          note="Please carry this summary to every follow-up visit."
        />
      </main>
    </>
  )
}

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="avoid-break mt-5 text-[11.5px] text-neutral-900">
      <h2 className="mb-1.5 border-b border-neutral-200 pb-1 text-[10px] font-semibold tracking-[0.14em] text-[#1659C7] uppercase">
        {title}
      </h2>
      {children}
    </section>
  )
}

function SubLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-0.5 text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">
      {children}
    </p>
  )
}

function DiagnosisLine({
  code,
  description,
  certainty,
  resolvedAt,
}: {
  code: string | null
  description: string
  certainty: string
  resolvedAt: Date | null
}) {
  return (
    <p>
      {description}
      {code ? (
        <span className="ml-1.5 font-mono text-[10px] text-neutral-500">
          {code}
        </span>
      ) : null}
      {certainty && certainty !== "CONFIRMED" ? (
        <span className="ml-1.5 text-[10px] text-neutral-500">
          ({titleCase(certainty)})
        </span>
      ) : null}
      {resolvedAt ? (
        <span className="ml-1.5 text-[10px] text-emerald-700">resolved</span>
      ) : null}
    </p>
  )
}

function VitalsLine({
  vitals,
}: {
  vitals: {
    temperatureC: unknown
    pulse: number | null
    respRate: number | null
    systolic: number | null
    diastolic: number | null
    spo2: number | null
  }
}) {
  const parts = [
    vitals.systolic && vitals.diastolic
      ? `BP ${vitals.systolic}/${vitals.diastolic}`
      : null,
    vitals.pulse ? `HR ${vitals.pulse}` : null,
    vitals.respRate ? `RR ${vitals.respRate}` : null,
    vitals.temperatureC ? `T ${Number(vitals.temperatureC)} °C` : null,
    vitals.spo2 ? `SpO₂ ${vitals.spo2}%` : null,
  ].filter(Boolean)
  return <>{parts.join(" · ")}</>
}
