"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Ambulance, BedDouble, ClipboardPlus, Loader2, LogOut, Stethoscope } from "lucide-react"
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
import {
  disposeErVisit,
  markErLeftWithoutBeingSeen,
  registerErVisit,
  startErTreatment,
  triageErVisit,
} from "@/lib/actions/emergency"
import { ARRIVAL_MODES, ARRIVAL_MODE_LABELS, ER_DISPOSITIONS, ER_DISPOSITION_LABELS, TRIAGE_LEVEL_VALUES, registrationSchema, triageSchema, erDispositionSchema } from "@/lib/validation/criticalcare"
import { TRIAGE_LABELS } from "@/lib/criticalcare/rules"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useField, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"

type Patient = { id: string; mrn: string; firstName: string; lastName: string }
type Bay = { id: string; code: string; ward: { name: string } }

export function RegisterErDialog({
  patients,
  bays,
  trigger,
}: {
  patients: Patient[]
  bays: Bay[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [search, setSearch] = useState("")
  const fm = useZodForm(registrationSchema, {
    defaultValues: {
      patientId: "",
      chiefComplaint: "",
      arrivalMode: "WALK_IN",
      bayId: "none",
      isMlc: false,
      mlcNumber: "",
      policeStation: "",
    },
  })
  const [patientId, setPatientId] = useField(fm, "patientId")
  const [chiefComplaint, setChiefComplaint] = useField(fm, "chiefComplaint")
  const [arrivalMode, setArrivalMode] = useField(fm, "arrivalMode")
  const [level, setLevel] = useState("none")
  const [bayId, setBayId] = useField(fm, "bayId")
  const [isMlc, setIsMlc] = useField(fm, "isMlc")
  const [mlcNumber, setMlcNumber] = useField(fm, "mlcNumber")
  const [policeStation, setPoliceStation] = useField(fm, "policeStation")

  const matches = search.trim()
    ? patients
        .filter((patient) =>
          `${patient.firstName} ${patient.lastName} ${patient.mrn}`
            .toLowerCase()
            .includes(search.trim().toLowerCase())
        )
        .slice(0, 8)
    : []
  const chosen = patients.find((patient) => patient.id === patientId) ?? null

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Ambulance /> Register arrival
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Register an emergency arrival</DialogTitle>
          <DialogDescription>
            This opens the chart, numbers the attendance and — when a level is chosen — records the
            triage decision the board will sort on.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Patient</Label>
            {chosen ? (
              <div className="flex items-center justify-between rounded-md border px-2 py-1.5 text-xs">
                <span>
                  {chosen.firstName} {chosen.lastName}{" "}
                  <span className="text-muted-foreground font-mono text-[10px]">{chosen.mrn}</span>
                </span>
                <Button size="xs" variant="ghost" onClick={() => setPatientId("")}>
                  Change
                </Button>
              </div>
            ) : (
              <>
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by name or UHID…"
                />
                {matches.length > 0 ? (
                  <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border p-1">
                    {matches.map((patient) => (
                      <button
                        key={patient.id}
                        type="button"
                        className="hover:bg-muted flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs"
                        onClick={() => {
                          setPatientId(patient.id)
                          setSearch("")
                        }}
                      >
                        <span>
                          {patient.firstName} {patient.lastName}
                        </span>
                        <span className="text-muted-foreground font-mono text-[10px]">
                          {patient.mrn}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : search.trim() ? (
                  <p className="text-muted-foreground text-[11px]">No patient matches that.</p>
                ) : (
                  <p className="text-muted-foreground text-[11px]">
                    Register the patient first if they are new to the hospital.
                  </p>
                )}
              </>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Presenting complaint</Label>
            <Textarea
              rows={2}
              value={chiefComplaint}
              onChange={(event) => setChiefComplaint(event.target.value)}
              placeholder="Chest pain since 40 minutes, radiating to the left arm"
            />
            <FieldError control={fm.control} name="chiefComplaint" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Arrival</Label>
              <Select value={arrivalMode} onValueChange={setArrivalMode}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ARRIVAL_MODES.map((mode) => (
                    <SelectItem key={mode} value={mode}>
                      {ARRIVAL_MODE_LABELS[mode]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="arrivalMode" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Triage now (optional)</Label>
              <Select value={level} onValueChange={setLevel}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Leave for the nurse</SelectItem>
                  {TRIAGE_LEVEL_VALUES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {TRIAGE_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Bay (optional)</Label>
            <Select value={bayId} onValueChange={setBayId}>
              <SelectTrigger>
                <SelectValue placeholder="Assign later" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Assign later</SelectItem>
                {bays
                  .filter((bay) => bay.id)
                  .map((bay) => (
                    <SelectItem key={bay.id} value={bay.id}>
                      {bay.ward.name} · {bay.code}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="bayId" />
          </div>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isMlc}
              onChange={(event) => setIsMlc(event.target.checked)}
            />
            <FieldError control={fm.control} name="isMlc" />
            Medico-legal case
          </label>
          {isMlc ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs">MLC number</Label>
                <Input value={mlcNumber} onChange={(event) => setMlcNumber(event.target.value)} />
                <FieldError control={fm.control} name="mlcNumber" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Police station</Label>
                <Input
                  value={policeStation}
                  onChange={(event) => setPoliceStation(event.target.value)}
                />
                <FieldError control={fm.control} name="policeStation" />
              </div>
            </div>
          ) : null}
        </div>

        <FormErrorSummary control={fm.control} names={["patientId"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await registerErVisit({
                  patientId,
                  chiefComplaint,
                  arrivalMode: arrivalMode as never,
                  triageLevel: level === "none" ? null : (level as never),
                  bayId: bayId === "none" ? null : bayId,
                  isMlc,
                  mlcNumber: isMlc ? mlcNumber || null : null,
                  policeStation: isMlc ? policeStation || null : null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Registered")
                setOpen(false)
                if (result.data?.id) router.push(`/emergency/${result.data.id}`)
                else router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <ClipboardPlus />}
            Register
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function TriageDialog({
  visitId,
  bays,
  trigger,
}: {
  visitId: string
  bays: Bay[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [level, setLevel] = useState("URGENT")
  const [note, setNote] = useState("")
  const fm = useZodForm(triageSchema, { defaultValues: {
    respRate: "",
    spo2: "",
    systolic: "",
    diastolic: "",
    pulse: "",
    temperatureC: "",
  } })
  const [vitals, setVitals] = useFormValues(fm)
  const [bayId, setBayId] = useState("none")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="xs" variant="outline">
            <Stethoscope /> Triage
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Triage</DialogTitle>
          <DialogDescription>
            The level, the reason and the vitals taken here all land on the chart. A high early
            warning score is called out when it is saved.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Acuity</Label>
            <Select value={level} onValueChange={setLevel}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TRIAGE_LEVEL_VALUES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {TRIAGE_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["respRate", "RR"],
                ["spo2", "SpO₂"],
                ["pulse", "Pulse"],
                ["systolic", "SBP"],
                ["diastolic", "DBP"],
                ["temperatureC", "Temp °C"],
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <Label className="text-[11px]">{label}</Label>
                <Input
                  value={vitals[key]}
                  onChange={(event) =>
                    setVitals((current) => ({ ...current, [key]: event.target.value }))
                  }
                  inputMode="decimal"
                  className="h-8"
                />
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Bay</Label>
            <Select value={bayId} onValueChange={setBayId}>
              <SelectTrigger>
                <SelectValue placeholder="Assign later" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Assign later</SelectItem>
                {bays.map((bay) => (
                  <SelectItem key={bay.id} value={bay.id}>
                    {bay.ward.name} · {bay.code}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Triage note</Label>
            <Textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Diaphoretic, clutching chest, ECG requested"
            />
          </div>
        </div>
        <FormErrorSummary control={fm.control} names={["respRate","spo2","systolic","diastolic","pulse","temperatureC"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const empty = (value: string) => (value.trim() === "" ? null : value)
                const result = await triageErVisit({
                  visitId,
                  level: level as never,
                  note: note || null,
                  bayId: bayId === "none" ? null : bayId,
                  respRate: empty(vitals.respRate),
                  spo2: empty(vitals.spo2),
                  systolic: empty(vitals.systolic),
                  diastolic: empty(vitals.diastolic),
                  pulse: empty(vitals.pulse),
                  temperatureC: empty(vitals.temperatureC),
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Triaged")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Stethoscope />}
            Save triage
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ErTreatmentButtons({
  visitId,
  status,
  admissions,
}: {
  visitId: string
  status: string
  admissions: { id: string; admissionNo: string }[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const fm = useZodForm(erDispositionSchema, {
    defaultValues: {
      disposition: "DISCHARGED",
      admissionId: admissions[0]?.id ?? "",
      note: "",
    },
  })
  const [disposition, setDisposition] = useField(fm, "disposition")
  const [admissionId, setAdmissionId] = useField(fm, "admissionId")
  const [note, setNote] = useField(fm, "note")

  const closed = status === "DISPOSED" || status === "LEFT_WITHOUT_BEING_SEEN"

  const move = (next: "IN_TREATMENT" | "OBSERVATION") =>
    startTransition(async () => {
      const result = await startErTreatment({ visitId, status: next })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Updated")
      router.refresh()
    })

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!closed && status !== "IN_TREATMENT" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => move("IN_TREATMENT")}>
          <Stethoscope /> Start treatment
        </Button>
      ) : null}
      {!closed && status !== "OBSERVATION" ? (
        <Button size="xs" variant="ghost" disabled={isPending} onClick={() => move("OBSERVATION")}>
          <BedDouble /> Observation
        </Button>
      ) : null}

      {!closed ? (
        <>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="xs" variant="outline">
                <LogOut /> Disposition
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Close the attendance</DialogTitle>
                <DialogDescription>
                  The disposition ends the ER visit and frees the bay for cleaning. An admission
                  disposition needs the admission that was opened for this patient.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Disposition</Label>
                  <Select value={disposition} onValueChange={setDisposition}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ER_DISPOSITIONS.map((value) => (
                        <SelectItem key={value} value={value}>
                          {ER_DISPOSITION_LABELS[value]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError control={fm.control} name="disposition" />
                </div>
                {disposition === "ADMITTED" ? (
                  <div className="space-y-1.5">
                    <Label className="text-xs">Admission</Label>
                    <Select value={admissionId} onValueChange={setAdmissionId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Open an admission first" />
                      </SelectTrigger>
                      <SelectContent>
                        {admissions.map((admission) => (
                          <SelectItem key={admission.id} value={admission.id}>
                            {admission.admissionNo}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FieldError control={fm.control} name="admissionId" />
                    {admissions.length === 0 ? (
                      <p className="text-muted-foreground text-[11px]">
                        No live admission for this patient yet — admit them from the ward board, then
                        come back.
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <div className="space-y-1.5">
                  <Label className="text-xs">Note</Label>
                  <Textarea
                    rows={2}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Pain settled after analgesia, discharged with advice"
                  />
                  <FieldError control={fm.control} name="note" />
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
                      const result = await disposeErVisit({
                        visitId,
                        disposition: disposition as never,
                        admissionId: disposition === "ADMITTED" ? admissionId : null,
                        note: note || null,
                      })
                      if (!result.ok) {
                        if (!applyServerErrors(fm, result)) toast.error(result.error)
                        return
                      }
                      toast.success(result.message ?? "Disposed")
                      setOpen(false)
                      router.refresh()
                    }))
                  }
                >
                  {isPending ? <Loader2 className="animate-spin" /> : <LogOut />}
                  Close attendance
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Button
            size="xs"
            variant="ghost"
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                const result = await markErLeftWithoutBeingSeen({ visitId })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Closed")
                router.refresh()
              })
            }
          >
            Left unseen
          </Button>
        </>
      ) : null}
    </div>
  )
}
