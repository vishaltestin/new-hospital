import { Field } from "@/components/print/letterhead"
import { calculateAge } from "@/lib/format"
import { GENDER_LABELS } from "@/lib/validation/patient"

type Patient = {
  mrn: string
  firstName: string
  middleName: string | null
  lastName: string
  gender: string
  dateOfBirth: Date | null
}

/** Patient + referral block shared by the lab and imaging reports. */
export function ReportPatientBlock({
  patient,
  patientIdLabel,
  referredBy,
  location,
  extra = [],
}: {
  patient: Patient
  patientIdLabel: string
  referredBy: string | null
  location: string | null
  extra?: { label: string; value: string | null; mono?: boolean }[]
}) {
  const name = [patient.firstName, patient.middleName, patient.lastName].filter(Boolean).join(" ")
  const age = calculateAge(patient.dateOfBirth)
  return (
    <section className="avoid-break mt-5 grid grid-cols-4 gap-x-6 gap-y-2.5 rounded-md border border-neutral-200 p-4">
      <div className="col-span-2">
        <p className="text-[9.5px] font-medium tracking-wider text-neutral-500 uppercase">Patient</p>
        <p className="text-[14px] font-semibold text-neutral-900">{name}</p>
      </div>
      <Field label={patientIdLabel} value={patient.mrn} mono />
      <Field label="Age / Sex" value={`${age !== null ? `${age} y` : "—"} / ${GENDER_LABELS[patient.gender as keyof typeof GENDER_LABELS] ?? patient.gender}`} />
      <div className="col-span-2">
        <Field label="Referred by" value={referredBy} />
      </div>
      <div className="col-span-2">
        <Field label="Location" value={location ?? "Outpatient"} />
      </div>
      {extra.map((item) => (
        <Field key={item.label} label={item.label} value={item.value} mono={item.mono} />
      ))}
    </section>
  )
}

export function Watermark({ text }: { text: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center overflow-hidden">
      <p className="-rotate-[28deg] text-[96px] font-bold tracking-widest text-red-900/[0.06] uppercase">{text}</p>
    </div>
  )
}
