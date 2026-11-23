import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { Field, Letterhead, PrintFooter } from "@/components/print/letterhead"
import { PrintToolbar } from "@/components/print/print-toolbar"
import { calculateAge, formatDate, formatDateTime } from "@/lib/format"
import { describeFrequency } from "@/lib/print/frequency"
import { getPrescriptionForPrint } from "@/lib/queries/print"
import { requirePermission } from "@/lib/rbac/guard"
import { DRUG_FORM_LABELS, ROUTE_LABELS } from "@/lib/validation/pharmacy"
import { GENDER_LABELS } from "@/lib/validation/patient"

export const metadata: Metadata = { title: "Prescription" }
export const dynamic = "force-dynamic"

export default async function PrescriptionPrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const context = await requirePermission("prescription:read", {
    nextPath: `/print/prescription/${id}`,
  })
  const rx = await getPrescriptionForPrint(context, id)
  if (!rx) notFound()

  const org = rx.organization
  const fmt = { timezone: org.timezone, locale: org.locale }
  const patient = rx.patient
  const patientName = [patient.firstName, patient.middleName, patient.lastName]
    .filter(Boolean)
    .join(" ")
  const age = calculateAge(patient.dateOfBirth)
  const doctorName =
    rx.doctorProfile?.user.name ?? rx.prescribedBy?.name ?? "Treating doctor"
  const vitals = rx.encounter?.vitals[0]
  const diagnoses = rx.encounter?.diagnoses ?? []
  const isVoid = rx.status === "CANCELLED"

  return (
    <>
      <PrintToolbar
        title={`Prescription ${rx.prescriptionNo}`}
        backHref={`/pharmacy/${rx.id}`}
      />
      <main className="print-sheet relative mx-auto my-6 min-h-[297mm] w-[210mm] bg-white px-[14mm] py-[12mm] shadow-[0_1px_3px_rgba(0,0,0,.08),0_8px_30px_rgba(0,0,0,.06)]">
        {isVoid ? (
          <div className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden">
            <p className="-rotate-[28deg] text-[110px] font-bold tracking-widest text-red-900/[0.06] uppercase">
              Cancelled
            </p>
          </div>
        ) : null}

        <Letterhead
          organization={org}
          facility={rx.facility}
          title="Prescription"
          meta={[
            { label: "Rx no.", value: rx.prescriptionNo },
            { label: "Date", value: formatDate(rx.prescribedAt, fmt) },
            ...(rx.encounter
              ? [{ label: "Visit", value: rx.encounter.encounterNo }]
              : []),
            ...(rx.admission
              ? [{ label: "Admission", value: rx.admission.admissionNo }]
              : []),
          ]}
        />

        <section className="mt-5 flex items-start justify-between gap-6">
          <div>
            <p className="font-semibold text-[1.25rem] leading-tight text-neutral-900">
              {doctorName}
            </p>
            <p className="text-[11px] text-neutral-600">
              {[
                rx.doctorProfile?.qualifications,
                rx.doctorProfile?.speciality ?? rx.prescribedBy?.designation,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <p className="text-[11px] text-neutral-600">
              {[
                rx.doctorProfile?.department?.name,
                rx.doctorProfile?.registrationNo
                  ? `Reg. No. ${rx.doctorProfile.registrationNo}`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </section>

        <section className="mt-4 grid grid-cols-4 gap-x-6 gap-y-2.5 rounded-md border border-neutral-200 p-4">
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
          {vitals ? (
            <div className="col-span-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-neutral-100 pt-2.5 text-[11px] text-neutral-700">
              {vitals.systolic && vitals.diastolic ? (
                <span>
                  BP {vitals.systolic}/{vitals.diastolic} mmHg
                </span>
              ) : null}
              {vitals.pulse ? <span>Pulse {vitals.pulse}/min</span> : null}
              {vitals.temperatureC ? (
                <span>Temp {Number(vitals.temperatureC)} °C</span>
              ) : null}
              {vitals.spo2 ? <span>SpO₂ {vitals.spo2}%</span> : null}
              {vitals.weightKg ? (
                <span>Wt {Number(vitals.weightKg)} kg</span>
              ) : null}
            </div>
          ) : null}
        </section>

        {rx.encounter?.chiefComplaint || diagnoses.length ? (
          <section className="mt-4 grid grid-cols-2 gap-6 text-[11.5px]">
            {rx.encounter?.chiefComplaint ? (
              <div>
                <p className="text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">
                  Complaints
                </p>
                <p className="text-neutral-900">
                  {rx.encounter.chiefComplaint}
                </p>
              </div>
            ) : null}
            {diagnoses.length ? (
              <div>
                <p className="text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">
                  Diagnosis
                </p>
                {diagnoses.map((diagnosis, index) => (
                  <p key={index} className="text-neutral-900">
                    {diagnosis.description}
                    {diagnosis.code ? (
                      <span className="ml-1.5 font-mono text-[10px] text-neutral-500">
                        {diagnosis.code}
                      </span>
                    ) : null}
                  </p>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="mt-6">
          <p className="font-semibold text-[2.1rem] leading-none text-[#1659C7]">
            ℞
          </p>
          <ol className="mt-3 divide-y divide-neutral-200 border-y border-neutral-200">
            {rx.items.map((item, index) => {
              const plain = describeFrequency(item.frequency)
              return (
                <li
                  key={item.id}
                  className="avoid-break grid grid-cols-[22px_1fr_190px] gap-3 py-3"
                >
                  <span className="text-[11px] text-neutral-500 tabular-nums">
                    {index + 1}.
                  </span>
                  <div>
                    <p className="text-[12.5px] font-semibold text-neutral-900">
                      {DRUG_FORM_LABELS[item.form]} {item.drugName}
                      {item.strength ? (
                        <span className="font-normal"> {item.strength}</span>
                      ) : null}
                      {item.isControlled ? (
                        <span className="ml-2 rounded border border-red-300 px-1 text-[9px] font-medium text-red-700 uppercase">
                          Controlled
                        </span>
                      ) : null}
                    </p>
                    <p className="text-[11px] text-neutral-600">
                      {item.dose} · {ROUTE_LABELS[item.route]}
                      {item.instructions ? ` · ${item.instructions}` : ""}
                    </p>
                  </div>
                  <div className="text-right text-[11px]">
                    <p className="font-medium text-neutral-900">
                      {item.frequency}
                      <span className="text-neutral-500">
                        {" "}
                        × {item.durationDays} day
                        {item.durationDays === 1 ? "" : "s"}
                      </span>
                    </p>
                    {plain ? <p className="text-neutral-600">{plain}</p> : null}
                    <p className="text-[10px] text-neutral-500">
                      Qty {item.quantity}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>

        {rx.notes ? (
          <section className="mt-5 text-[11.5px]">
            <p className="text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">
              Advice
            </p>
            <p className="whitespace-pre-line text-neutral-900">{rx.notes}</p>
          </section>
        ) : null}

        <section className="avoid-break mt-14 flex items-end justify-between text-[10.5px]">
          <p className="max-w-[55%] text-neutral-500">
            Take medicines exactly as prescribed. Do not stop or change a dose
            without consulting your doctor. In an emergency call{" "}
            {org.phone ?? "the hospital"}.
          </p>
          <div className="text-center">
            <div className="mb-1 h-10 w-48 border-b border-neutral-400" />
            <p className="font-medium text-neutral-800">{doctorName}</p>
            {rx.doctorProfile?.registrationNo ? (
              <p className="text-neutral-500">
                Reg. No. {rx.doctorProfile.registrationNo}
              </p>
            ) : null}
          </div>
        </section>

        <PrintFooter
          printedBy={context.name ?? "Staff"}
          printedAt={formatDateTime(new Date(), fmt)}
          note="Valid for dispensing only within the prescribed duration. Schedule H/H1 drugs require this prescription at the pharmacy."
        />
      </main>
    </>
  )
}
