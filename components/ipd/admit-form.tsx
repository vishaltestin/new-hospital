"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { BedDouble, Loader2, UserRoundPlus } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Separator } from "@/components/ui/separator"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  PatientPicker,
  type PickedPatient,
} from "@/components/patients/patient-picker"
import { BedStatusBadge } from "@/components/clinical/status-badges"
import { admitPatient } from "@/lib/actions/ipd"
import { ADMISSION_TYPES, ADMISSION_TYPE_LABELS, admitPatientSchema } from "@/lib/validation/clinical"
import { formatCurrency } from "@/lib/format"
import { cn } from "@/lib/utils"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"

export interface AllocatableWard {
  id: string
  name: string
  type: string
  beds: {
    id: string
    code: string
    roomNo: string | null
    status: string
    dailyRate: string
  }[]
}

export function AdmitForm({
  wards,
  doctors,
  departments,
  currency,
  locale,
  presetPatient,
  encounterId,
}: {
  wards: AllocatableWard[]
  doctors: { id: string; name: string }[]
  departments: { id: string; name: string }[]
  currency: string
  locale: string
  presetPatient?: PickedPatient | null
  encounterId?: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [patient, setPatient] = useState<PickedPatient | null>(
    presetPatient ?? null
  )
  const fm = useZodForm(admitPatientSchema, {
    defaultValues: {
      wardId: "",
      bedId: "",
      type: "ELECTIVE" as "ELECTIVE" | "EMERGENCY" | "DAYCARE" | "TRANSFER_IN",
      departmentId: "",
      reason: "",
      notes: "",
    },
  })
  const [wardId, setWardId] = useField(fm, "wardId")
  const [bedId, setBedId] = useField(fm, "bedId")
  const [type, setType] = useField(fm, "type")
  const [doctorId, setDoctorId] = useState("")
  const [departmentId, setDepartmentId] = useField(fm, "departmentId")
  const [reason, setReason] = useField(fm, "reason")
  const [notes, setNotes] = useField(fm, "notes")
  const [expectedStay, setExpectedStay] = useState("3")
  const [deposit, setDeposit] = useState("0")

  const ward = wards.find((entry) => entry.id === wardId)
  const bed = ward?.beds.find((entry) => entry.id === bedId)

  const submit = fm.handleSubmit(() => {
    if (!patient) {
      toast.error("Choose a patient first.")
      return
    }
    if (!wardId || !bedId) {
      toast.error("Choose a ward and a bed.")
      return
    }

    startTransition(async () => {
      const result = await admitPatient({
        patientId: patient.id,
        wardId,
        bedId,
        admittingDoctorId: doctorId || undefined,
        departmentId: departmentId || undefined,
        type,
        reason,
        notes,
        expectedStayDays: Number(expectedStay) || undefined,
        depositAmount: Number(deposit) || 0,
        encounterId,
      })

      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }

      toast.success(result.message ?? "Patient admitted")
      router.push(`/ipd/${result.data.id}`)
      router.refresh()
    })
  })

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-3">
        <section className="rounded-lg border bg-card p-4">
          <h2 className="mb-3 text-sm font-medium">Patient</h2>
          <PatientPicker
            value={patient}
            onChange={setPatient}
            autoFocus={!patient}
          />
        </section>

        <section className="space-y-3 rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium">Ward & bed</h2>

          <div className="space-y-2">
            <Label>Ward</Label>
            <Select
              value={wardId}
              onValueChange={(value) => {
                setWardId(value)
                setBedId("")
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose a ward" />
              </SelectTrigger>
              <SelectContent>
                {wards.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    {entry.name} — {entry.beds.length} free
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="wardId" />
          </div>

          {ward ? (
            <div className="space-y-2">
              <Label>Bed</Label>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                {ward.beds.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setBedId(entry.id)}
                    className={cn(
                      "rounded-md border px-2 py-1.5 text-xs tabular-nums transition-colors",
                      bedId === entry.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "hover:border-foreground/30 hover:bg-muted/60"
                    )}
                  >
                    {entry.code}
                    <span className="block text-[9px] opacity-70">
                      {entry.status === "CLEANING" ? "cleaning" : "free"}
                    </span>
                  </button>
                ))}
              </div>
              {bed ? (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <BedDouble className="size-3" /> Room {bed.roomNo ?? "—"} ·{" "}
                  {formatCurrency(bed.dailyRate, { currency, locale })} / night
                  · <BedStatusBadge status={bed.status} />
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>Admission type</Label>
            <Select
              value={type}
              onValueChange={(value) => setType(value as typeof type)}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ADMISSION_TYPES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {ADMISSION_TYPE_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="type" />
          </div>

          <div className="space-y-2">
            <Label>Admitting doctor</Label>
            <Select value={doctorId} onValueChange={setDoctorId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Unassigned" />
              </SelectTrigger>
              <SelectContent>
                {doctors.map((doctor) => (
                  <SelectItem key={doctor.id} value={doctor.id}>
                    {doctor.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label>Department</Label>
            <Select value={departmentId} onValueChange={setDepartmentId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Unassigned" />
              </SelectTrigger>
              <SelectContent>
                {departments.map((department) => (
                  <SelectItem key={department.id} value={department.id}>
                    {department.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="departmentId" />
          </div>

          <div className="space-y-2">
            <Label>Expected stay (days)</Label>
            <Input
              type="number"
              min={0}
              max={365}
              value={expectedStay}
              onChange={(event) => setExpectedStay(event.target.value)}
            />
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label>Reason for admission *</Label>
            <Input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Acute decompensated heart failure"
            />
            <FieldError control={fm.control} name="reason" />
          </div>

          <div className="space-y-2">
            <Label>Deposit collected</Label>
            <Input
              type="number"
              min={0}
              value={deposit}
              onChange={(event) => setDeposit(event.target.value)}
            />
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label>Notes</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Optional — allergies, attendant details, special instructions"
            />
            <FieldError control={fm.control} name="notes" />
          </div>
        </section>
      </div>

      <aside className="lg:col-span-2">
        <FormErrorSummary control={fm.control} names={["bedId"]} />
        <div className="sticky top-20 space-y-3 rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium">Admission summary</h2>

          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Patient</dt>
              <dd className="truncate text-right">{patient?.name ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Ward</dt>
              <dd className="truncate text-right">{ward?.name ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Bed</dt>
              <dd className="text-right">{bed?.code ?? "—"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Type</dt>
              <dd className="text-right">{ADMISSION_TYPE_LABELS[type]}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Bed tariff</dt>
              <dd className="text-right">
                {bed
                  ? formatCurrency(bed.dailyRate, { currency, locale })
                  : "—"}
              </dd>
            </div>
          </dl>

          <Separator />

          <Button
            className="w-full"
            disabled={isPending || !patient}
            onClick={submit}
          >
            {isPending ? (
              <Loader2 className="animate-spin" />
            ) : (
              <UserRoundPlus />
            )}
            Admit patient
          </Button>

          <p className="text-[11px] text-muted-foreground">
            Admitting allocates the bed, opens the inpatient chart and writes
            the opening note in one transaction.
          </p>
        </div>
      </aside>
    </div>
  )
}
