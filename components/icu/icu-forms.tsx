"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Activity, BedDouble, Loader2, LogOut, Stethoscope } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { chartIcuObservation, endCriticalCare, startCriticalCare } from "@/lib/actions/icu"
import { CRITICAL_CARE_LEVELS, startCriticalCareSchema, icuObservationSchema, endCriticalCareSchema } from "@/lib/validation/criticalcare"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"

type Admission = {
  id: string
  admissionNo: string
  patient: { firstName: string; lastName: string; mrn: string }
  ward: { name: string } | null
  bed: { code: string } | null
}
type IcuBed = { id: string; code: string; status: string; ward: { name: string; type: string } }

const VENT_MODES = [
  ["ROOM_AIR", "Room air"],
  ["NASAL_CANNULA", "Nasal cannula"],
  ["FACE_MASK", "Face mask"],
  ["HFNC", "High-flow nasal"],
  ["NIV", "Non-invasive (NIV)"],
  ["INVASIVE", "Invasive"],
] as const

export function StartCriticalCareDialog({
  admissions,
  beds,
  trigger,
}: {
  admissions: Admission[]
  beds: IcuBed[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(startCriticalCareSchema, {
    defaultValues: {
      admissionId: "",
      bedId: "none",
      level: "ICU",
      reason: "",
      dailyCharge: "",
      ventilated: false,
    },
  })
  const [admissionId, setAdmissionId] = useField(fm, "admissionId")
  const [bedId, setBedId] = useField(fm, "bedId")
  const [level, setLevel] = useField(fm, "level")
  const [reason, setReason] = useField(fm, "reason")
  const [dailyCharge, setDailyCharge] = useField(fm, "dailyCharge")
  const [ventilated, setVentilated] = useField(fm, "ventilated")

  const available = beds.filter((bed) => bed.status === "AVAILABLE")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <BedDouble /> Move into ICU
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Start a critical-care stay</DialogTitle>
          <DialogDescription>
            The patient must already be an inpatient. The bed moves to the ICU ward, the stay is
            charged per night from the next bed-day, and the nurse charts into the new flowsheet.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Inpatient</Label>
            <Select value={admissionId} onValueChange={setAdmissionId}>
              <SelectTrigger>
                <SelectValue placeholder="Pick a live admission" />
              </SelectTrigger>
              <SelectContent>
                {admissions.map((admission) => (
                  <SelectItem key={admission.id} value={admission.id}>
                    {admission.admissionNo} · {admission.patient.firstName}{" "}
                    {admission.patient.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="admissionId" />
            {admissions.length === 0 ? (
              <p className="text-muted-foreground text-[11px]">
                No live inpatients — admit the patient from the ward board first.
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Bed</Label>
              <Select value={bedId} onValueChange={setBedId}>
                <SelectTrigger>
                  <SelectValue placeholder="Assign later" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Assign later</SelectItem>
                  {available.map((bed) => (
                    <SelectItem key={bed.id} value={bed.id}>
                      {bed.ward.name} · {bed.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="bedId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Level of care</Label>
              <Select value={level} onValueChange={setLevel}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CRITICAL_CARE_LEVELS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {value}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="level" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Why critical care is needed</Label>
            <Textarea
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Post-op respiratory failure, needs invasive ventilation"
            />
            <FieldError control={fm.control} name="reason" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Charge per night (₹)</Label>
              <Input
                value={dailyCharge}
                onChange={(event) => setDailyCharge(event.target.value)}
                inputMode="decimal"
                placeholder="0"
              />
              <FieldError control={fm.control} name="dailyCharge" />
              <p className="text-muted-foreground text-[10px]">
                Leave blank to accrue nothing until the tariff is agreed.
              </p>
            </div>
            <label className="mt-5 flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={ventilated}
                onChange={(event) => setVentilated(event.target.checked)}
              />
              <FieldError control={fm.control} name="ventilated" />
              Ventilated on arrival
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await startCriticalCare({
                  admissionId,
                  bedId: bedId === "none" ? null : bedId,
                  level: level as never,
                  reason,
                  dailyCharge: dailyCharge.trim() === "" ? 0 : Number(dailyCharge),
                  ventilated,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Critical-care stay started")
                setOpen(false)
                if (result.data?.id) router.push(`/icu/${result.data.id}`)
                else router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <BedDouble />}
            Start stay
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ChartObservationDialog({
  stayId,
  trigger,
}: {
  stayId: string
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [values, setValues] = useState<Record<string, string>>({})
  const fm = useZodForm(icuObservationSchema, {
    defaultValues: {
      ventMode: "ROOM_AIR",
      notes: "",
    },
  })
  const [ventMode, setVentMode] = useField(fm, "ventMode")
  const [notes, setNotes] = useField(fm, "notes")

  const set = (key: string) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setValues((current) => ({ ...current, [key]: event.target.value }))
  const number = (key: string) => {
    const raw = values[key]
    return raw === undefined || raw.trim() === "" ? null : Number(raw)
  }

  const VITALS: [string, string][] = [
    ["temperatureC", "Temp °C"],
    ["pulse", "Pulse"],
    ["respRate", "RR"],
    ["systolic", "SBP"],
    ["diastolic", "DBP"],
    ["spo2", "SpO₂ %"],
    ["cvp", "CVP"],
    ["urineOutputMl", "Urine mL"],
  ]
  const NEURO: [string, string][] = [
    ["gcsEye", "GCS eye (1–4)"],
    ["gcsVerbal", "GCS verbal (1–5)"],
    ["gcsMotor", "GCS motor (1–6)"],
    ["rassScore", "RASS (−5..4)"],
    ["painScore", "Pain (0–10)"],
    ["glucose", "Glucose"],
  ]
  const VENT: [string, string][] = [
    ["fio2", "FiO₂ %"],
    ["peep", "PEEP"],
    ["tidalVolume", "Tidal vol"],
    ["ventRate", "Vent rate"],
  ]

  const block = (title: string, fields: [string, string][]) => (
    <div className="space-y-1.5">
      <p className="text-muted-foreground text-xs font-medium">{title}</p>
      <div className="grid grid-cols-3 gap-2">
        {fields.map(([key, label]) => (
          <div key={key} className="space-y-1">
            <Label className="text-[11px]">{label}</Label>
            <Input value={values[key] ?? ""} onChange={set(key)} inputMode="decimal" className="h-8" />
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="xs" variant="outline">
            <Activity /> Chart
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Chart an observation</DialogTitle>
          <DialogDescription>
            One row on the flowsheet. The early warning score and the GCS total are calculated from
            whatever is entered here.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {block("Vitals", VITALS)}
          {block("Neuro & metabolic", NEURO)}
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-xs font-medium">Ventilation</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-[11px]">Mode</Label>
                <Select value={ventMode} onValueChange={setVentMode}>
                  <SelectTrigger className="h-8">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {VENT_MODES.map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError control={fm.control} name="ventMode" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                {VENT.map(([key, label]) => (
                  <div key={key} className="space-y-1">
                    <Label className="text-[11px]">{label}</Label>
                    <Input
                      value={values[key] ?? ""}
                      onChange={set(key)}
                      inputMode="decimal"
                      className="h-8"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Notes</Label>
            <Textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
            <FieldError control={fm.control} name="notes" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await chartIcuObservation({
                  stayId,
                  temperatureC: number("temperatureC"),
                  pulse: number("pulse"),
                  respRate: number("respRate"),
                  systolic: number("systolic"),
                  diastolic: number("diastolic"),
                  spo2: number("spo2"),
                  cvp: number("cvp"),
                  urineOutputMl: number("urineOutputMl"),
                  gcsEye: number("gcsEye"),
                  gcsVerbal: number("gcsVerbal"),
                  gcsMotor: number("gcsMotor"),
                  rassScore: number("rassScore"),
                  painScore: number("painScore"),
                  glucose: number("glucose"),
                  ventMode: ventMode as never,
                  fio2: number("fio2"),
                  peep: number("peep"),
                  tidalVolume: number("tidalVolume"),
                  ventRate: number("ventRate"),
                  notes: notes || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Chart updated")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Stethoscope />}
            Save observation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function EndCriticalCareButton({
  stayId,
  trigger,
}: {
  stayId: string
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(endCriticalCareSchema, {
    defaultValues: {
      note: "",
    },
  })
  const [note, setNote] = useField(fm, "note")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="xs" variant="outline">
            <LogOut /> End stay
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>End the critical-care stay</DialogTitle>
          <DialogDescription>
            The bed returns to the cleaning queue and the patient goes back to the ward bed. Bed
            charges stop accruing from tonight.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label className="text-xs">Closing note</Label>
          <Textarea
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Weaned to nasal oxygen, stepped down to HDU"
          />
          <FieldError control={fm.control} name="note" />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await endCriticalCare({ stayId, note: note || null })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Stay closed")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <LogOut />}
            End stay
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
