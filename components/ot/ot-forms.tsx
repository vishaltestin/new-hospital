"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CalendarPlus, CheckCircle2, ClipboardCheck, Loader2, Play, Scissors } from "lucide-react"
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
  cancelSurgery,
  completeSurgery,
  saveIntraOpRecord,
  savePostOpRecord,
  savePreOpChecklist,
  scheduleSurgery,
  startSurgery,
  upsertTheatre,
} from "@/lib/actions/ot"
import { THEATRE_TYPES, theatreSchema, surgerySchema, preOpSchema, intraOpSchema, postOpSchema, cancelSurgerySchema } from "@/lib/validation/criticalcare"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useField, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"

export type Staff = { id: string; name: string; designation: string | null }
export type Theatre = { id: string; code: string; name: string; status: string; isActive: boolean }

const ANAESTHESIA = [
  ["GENERAL", "General"],
  ["SPINAL", "Spinal"],
  ["EPIDURAL", "Epidural"],
  ["REGIONAL_BLOCK", "Regional block"],
  ["LOCAL", "Local"],
  ["SEDATION", "Sedation"],
  ["NONE", "None"],
] as const

const ASA = ["ASA_1", "ASA_2", "ASA_3", "ASA_4", "ASA_5", "ASA_6"] as const

/** ISO string for a datetime-local input, local time. */
function localInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function TheatreDialog({
  theatre,
  trigger,
}: {
  theatre?: {
    id: string
    code: string
    name: string
    type: string
    status: string
    floor: string | null
    isActive: boolean
  }
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(theatreSchema, { defaultValues: {
    code: theatre?.code ?? "",
    name: theatre?.name ?? "",
    type: theatre?.type ?? "GENERAL",
    status: theatre?.status ?? "AVAILABLE",
    floor: theatre?.floor ?? "",
    isActive: theatre?.isActive ?? true,
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <Scissors /> New theatre
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{theatre ? "Edit theatre" : "Add a theatre"}</DialogTitle>
          <DialogDescription>
            Theatres carry a live status; a case can only be started in a theatre that is available.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Code</Label>
            <Input
              value={form.code}
              onChange={(event) => setForm({ ...form, code: event.target.value })}
              placeholder="OT-1"
            />
            <FieldError control={fm.control} name="code" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input
              value={form.name}
              onChange={(event) => setForm({ ...form, name: event.target.value })}
              placeholder="Main theatre"
            />
            <FieldError control={fm.control} name="name" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Type</Label>
            <Select value={form.type} onValueChange={(value) => setForm({ ...form, type: value })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {THEATRE_TYPES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {value.toLowerCase().replace(/_/g, " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="type" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Status</Label>
            <Select
              value={form.status}
              onValueChange={(value) => setForm({ ...form, status: value })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["AVAILABLE", "IN_USE", "CLEANING", "OUT_OF_SERVICE"].map((value) => (
                  <SelectItem key={value} value={value}>
                    {value.toLowerCase().replace(/_/g, " ")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="status" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Floor</Label>
            <Input
              value={form.floor}
              onChange={(event) => setForm({ ...form, floor: event.target.value })}
            />
            <FieldError control={fm.control} name="floor" />
          </div>
          <label className="mt-5 flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
            />
            <FieldError control={fm.control} name="isActive" />
            In service
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertTheatre({
                  id: theatre?.id ?? null,
                  code: form.code,
                  name: form.name,
                  type: form.type as never,
                  status: form.status as never,
                  floor: form.floor || null,
                  isActive: form.isActive,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Scissors />}
            Save theatre
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ScheduleSurgeryDialog({
  patients,
  theatres,
  surgeons,
  nurses,
  admissions,
  defaultDate,
  trigger,
}: {
  patients: { id: string; mrn: string; firstName: string; lastName: string }[]
  theatres: Theatre[]
  surgeons: Staff[]
  nurses: Staff[]
  admissions: {
    id: string
    admissionNo: string
    patient: { id: string; firstName: string; lastName: string }
  }[]
  defaultDate?: string
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [search, setSearch] = useState("")
  const fm = useZodForm(surgerySchema, { defaultValues: {
    patientId: "",
    procedureName: "",
    procedureCode: "",
    site: "",
    urgency: "ELECTIVE",
    theatreId: "none",
    plannedStart: localInput(defaultDate ? new Date(`${defaultDate}T09:00:00`) : new Date()),
    estimatedMinutes: "60",
    surgeonId: "none",
    anaesthetistId: "none",
    scrubNurseId: "none",
    anaesthesiaType: "GENERAL",
    asaGrade: "ASA_2",
    bloodReservedUnits: "0",
    notes: "",
    allowConflict: false,
  } })
  const [form, setForm] = useFormValues(fm)

  const matches = search.trim()
    ? patients
        .filter((patient) =>
          `${patient.firstName} ${patient.lastName} ${patient.mrn}`
            .toLowerCase()
            .includes(search.trim().toLowerCase())
        )
        .slice(0, 8)
    : []
  const chosen = patients.find((patient) => patient.id === form.patientId)
  const admission = admissions.find((row) => row.patient.id === form.patientId)
  const staffSelect = (
    key: "surgeonId" | "anaesthetistId" | "scrubNurseId",
    label: string,
    options: Staff[]
  ) => (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <Select
        value={form[key]}
        onValueChange={(value) => setForm({ ...form, [key]: value })}
      >
        <SelectTrigger>
          <SelectValue placeholder="Unassigned" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">Unassigned</SelectItem>
          {options.map((person) => (
            <SelectItem key={person.id} value={person.id}>
              {person.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <CalendarPlus /> Book a case
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Book a surgical case</DialogTitle>
          <DialogDescription>
            The theatre is checked against every other case in that window. Overlaps are refused
            unless you override, and the override is recorded on the case.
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
                  {admission ? (
                    <span className="text-muted-foreground">
                      {" "}
                      · inpatient {admission.admissionNo}
                    </span>
                  ) : null}
                </span>
                <Button size="xs" variant="ghost" onClick={() => setForm({ ...form, patientId: "" })}>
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
                          setForm({ ...form, patientId: patient.id })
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
                ) : null}
              </>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Procedure</Label>
              <Input
                value={form.procedureName}
                onChange={(event) => setForm({ ...form, procedureName: event.target.value })}
                placeholder="Laparoscopic cholecystectomy"
              />
              <FieldError control={fm.control} name="procedureName" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Site</Label>
              <Input
                value={form.site}
                onChange={(event) => setForm({ ...form, site: event.target.value })}
                placeholder="right upper quadrant"
              />
              <FieldError control={fm.control} name="site" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Tariff code (optional)</Label>
              <Input
                value={form.procedureCode}
                onChange={(event) => setForm({ ...form, procedureCode: event.target.value })}
                placeholder="PROC-LAP-CHOLE"
              />
              <FieldError control={fm.control} name="procedureCode" />
              <p className="text-muted-foreground text-[10px]">
                On completion the charge is raised from this code in the tariff book.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Urgency</Label>
              <Select
                value={form.urgency}
                onValueChange={(value) => setForm({ ...form, urgency: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["ELECTIVE", "URGENT", "EMERGENCY"].map((value) => (
                    <SelectItem key={value} value={value}>
                      {value.toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="urgency" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Theatre</Label>
              <Select
                value={form.theatreId}
                onValueChange={(value) => setForm({ ...form, theatreId: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Assign later" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Assign later</SelectItem>
                  {theatres
                    .filter((theatre) => theatre.isActive)
                    .map((theatre) => (
                      <SelectItem key={theatre.id} value={theatre.id}>
                        {theatre.code} · {theatre.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="theatreId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Starts</Label>
              <Input
                type="datetime-local"
                value={form.plannedStart}
                onChange={(event) => setForm({ ...form, plannedStart: event.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Minutes</Label>
              <Input
                value={form.estimatedMinutes}
                onChange={(event) => setForm({ ...form, estimatedMinutes: event.target.value })}
                inputMode="numeric"
              />
              <FieldError control={fm.control} name="estimatedMinutes" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Anaesthesia</Label>
              <Select
                value={form.anaesthesiaType}
                onValueChange={(value) => setForm({ ...form, anaesthesiaType: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ANAESTHESIA.map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="anaesthesiaType" />
            </div>
            {staffSelect("surgeonId", "Surgeon", surgeons)}
            {staffSelect("anaesthetistId", "Anaesthetist", surgeons)}
            {staffSelect("scrubNurseId", "Scrub nurse", nurses)}
            <div className="space-y-1.5">
              <Label className="text-xs">ASA grade</Label>
              <Select
                value={form.asaGrade}
                onValueChange={(value) => setForm({ ...form, asaGrade: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASA.map((value) => (
                    <SelectItem key={value} value={value}>
                      {value.replace("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="asaGrade" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Blood reserved (units)</Label>
              <Input
                value={form.bloodReservedUnits}
                onChange={(event) => setForm({ ...form, bloodReservedUnits: event.target.value })}
                inputMode="numeric"
              />
              <FieldError control={fm.control} name="bloodReservedUnits" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Notes</Label>
            <Textarea
              rows={2}
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
            />
            <FieldError control={fm.control} name="notes" />
          </div>

          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={form.allowConflict}
              onChange={(event) => setForm({ ...form, allowConflict: event.target.checked })}
            />
            <FieldError control={fm.control} name="allowConflict" />
            Book even if the theatre is already used in that window
          </label>
        </div>

        <FormErrorSummary control={fm.control} names={["patientId","surgeonId","anaesthetistId","scrubNurseId"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={
              isPending || !form.plannedStart
            }
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await scheduleSurgery({
                  patientId: form.patientId,
                  procedureName: form.procedureName,
                  procedureCode: form.procedureCode || null,
                  site: form.site || null,
                  urgency: form.urgency as never,
                  theatreId: form.theatreId === "none" ? null : form.theatreId,
                  plannedStartISO: new Date(form.plannedStart).toISOString(),
                  estimatedMinutes: Number(form.estimatedMinutes) || 60,
                  admissionId: admission?.id ?? null,
                  surgeonId: form.surgeonId === "none" ? null : form.surgeonId,
                  anaesthetistId: form.anaesthetistId === "none" ? null : form.anaesthetistId,
                  scrubNurseId: form.scrubNurseId === "none" ? null : form.scrubNurseId,
                  anaesthesiaType: form.anaesthesiaType as never,
                  asaGrade: form.asaGrade as never,
                  bloodReservedUnits: Number(form.bloodReservedUnits) || 0,
                  notes: form.notes || null,
                  allowConflict: form.allowConflict,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Case booked")
                setOpen(false)
                if (result.data?.id) router.push(`/ot/${result.data.id}`)
                else router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <CalendarPlus />}
            Book case
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PreOpChecklistForm({
  caseId,
  initial,
}: {
  caseId: string
  initial: {
    consentSigned: boolean
    consentBy: string | null
    npoSinceISO: string | null
    allergiesChecked: boolean
    siteMarked: boolean
    bloodArranged: boolean
    investigationsReviewed: boolean
    pacDone: boolean
    asaGrade: string | null
    airwayAssessment: string | null
    notes: string | null
  } | null
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(preOpSchema, { defaultValues: {
    consentSigned: initial?.consentSigned ?? false,
    consentBy: initial?.consentBy ?? "",
    allergiesChecked: initial?.allergiesChecked ?? false,
    siteMarked: initial?.siteMarked ?? false,
    bloodArranged: initial?.bloodArranged ?? false,
    investigationsReviewed: initial?.investigationsReviewed ?? false,
    pacDone: initial?.pacDone ?? false,
    asaGrade: initial?.asaGrade ?? "ASA_2",
    airwayAssessment: initial?.airwayAssessment ?? "",
    notes: initial?.notes ?? "",
  } })
  const [form, setForm] = useFormValues(fm)

  const items: [keyof typeof form, string][] = [
    ["consentSigned", "Consent signed"],
    ["allergiesChecked", "Allergies checked"],
    ["siteMarked", "Site marked"],
    ["bloodArranged", "Blood arranged"],
    ["investigationsReviewed", "Investigations reviewed"],
    ["pacDone", "Pre-anaesthetic check done"],
  ]

  return (
    <div className="space-y-3">
      <div className="grid gap-1.5 sm:grid-cols-2">
        {items.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={Boolean(form[key])}
              onChange={(event) => setForm({ ...form, [key]: event.target.checked })}
            />
            {label}
          </label>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-xs">Consent taken by</Label>
          <Input
            value={form.consentBy}
            onChange={(event) => setForm({ ...form, consentBy: event.target.value })}
          />
          <FieldError control={fm.control} name="consentBy" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">ASA grade</Label>
          <Select
            value={form.asaGrade}
            onValueChange={(value) => setForm({ ...form, asaGrade: value })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ASA.map((value) => (
                <SelectItem key={value} value={value}>
                  {value.replace("_", " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError control={fm.control} name="asaGrade" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Airway assessment</Label>
        <Input
          value={form.airwayAssessment}
          onChange={(event) => setForm({ ...form, airwayAssessment: event.target.value })}
          placeholder="Mallampati II, mouth opening adequate"
        />
        <FieldError control={fm.control} name="airwayAssessment" />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Notes</Label>
        <Textarea
          rows={2}
          value={form.notes}
          onChange={(event) => setForm({ ...form, notes: event.target.value })}
        />
        <FieldError control={fm.control} name="notes" />
      </div>
      <FormErrorSummary control={fm.control} names={["consentSigned","allergiesChecked","siteMarked","bloodArranged","investigationsReviewed","pacDone"]} />
      <Button
        size="sm"
        disabled={isPending}
        onClick={fm.handleSubmit(() =>
          startTransition(async () => {
            const result = await savePreOpChecklist({
              caseId,
              consentSigned: form.consentSigned,
              consentBy: form.consentBy || null,
              allergiesChecked: form.allergiesChecked,
              siteMarked: form.siteMarked,
              bloodArranged: form.bloodArranged,
              investigationsReviewed: form.investigationsReviewed,
              pacDone: form.pacDone,
              asaGrade: form.asaGrade as never,
              airwayAssessment: form.airwayAssessment || null,
              notes: form.notes || null,
            })
            if (!result.ok) {
              if (!applyServerErrors(fm, result)) toast.error(result.error)
              return
            }
            toast.success(result.message ?? "Checklist saved")
            router.refresh()
          }))
        }
      >
        {isPending ? <Loader2 className="animate-spin" /> : <ClipboardCheck />}
        Save checklist
      </Button>
      <p className="text-muted-foreground text-[10px]">
        Consent and the pre-anaesthetic check are both required before the case can be started.
      </p>
    </div>
  )
}

export function IntraOpForm({ caseId }: { caseId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(intraOpSchema, { defaultValues: {
    procedurePerformed: "",
    findings: "",
    complications: "",
    bloodLossMl: "",
    urineOutputMl: "",
    specimens: "",
    drains: "",
    implants: "",
    notes: "",
    countsCorrect: true,
    surgeryStart: localInput(new Date()),
    surgeryEnd: "",
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label className="text-xs">Procedure performed</Label>
        <Textarea
          rows={2}
          value={form.procedurePerformed}
          onChange={(event) => setForm({ ...form, procedurePerformed: event.target.value })}
          placeholder="Four-port laparoscopic cholecystectomy, gallbladder removed intact"
        />
        <FieldError control={fm.control} name="procedurePerformed" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(
          [
            ["surgeryStart", "Surgery start"],
            ["surgeryEnd", "Surgery end"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="space-y-1.5">
            <Label className="text-xs">{label}</Label>
            <Input
              type="datetime-local"
              value={form[key]}
              onChange={(event) => setForm({ ...form, [key]: event.target.value })}
            />
          </div>
        ))}
        {(
          [
            ["bloodLossMl", "Blood loss (mL)"],
            ["urineOutputMl", "Urine (mL)"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="space-y-1.5">
            <Label className="text-xs">{label}</Label>
            <Input
              value={form[key]}
              inputMode="numeric"
              onChange={(event) => setForm({ ...form, [key]: event.target.value })}
            />
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ["findings", "Findings"],
            ["specimens", "Specimens"],
            ["drains", "Drains"],
            ["implants", "Implants"],
            ["complications", "Complications"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="space-y-1.5">
            <Label className="text-xs">{label}</Label>
            <Input
              value={form[key]}
              onChange={(event) => setForm({ ...form, [key]: event.target.value })}
            />
          </div>
        ))}
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={form.countsCorrect}
          onChange={(event) => setForm({ ...form, countsCorrect: event.target.checked })}
        />
        <FieldError control={fm.control} name="countsCorrect" />
        Instrument and swab counts correct
      </label>
      <div className="space-y-1.5">
        <Label className="text-xs">Notes</Label>
        <Textarea
          rows={2}
          value={form.notes}
          onChange={(event) => setForm({ ...form, notes: event.target.value })}
        />
        <FieldError control={fm.control} name="notes" />
      </div>
      <FormErrorSummary control={fm.control} names={["findings","complications","bloodLossMl","urineOutputMl","specimens","drains","implants"]} />
      <Button
        size="sm"
        disabled={isPending}
        onClick={fm.handleSubmit(() =>
          startTransition(async () => {
            const iso = (value: string) => (value ? new Date(value).toISOString() : null)
            const result = await saveIntraOpRecord({
              caseId,
              surgeryStartISO: iso(form.surgeryStart),
              surgeryEndISO: iso(form.surgeryEnd),
              procedurePerformed: form.procedurePerformed,
              findings: form.findings || null,
              complications: form.complications || null,
              bloodLossMl: form.bloodLossMl ? Number(form.bloodLossMl) : null,
              urineOutputMl: form.urineOutputMl ? Number(form.urineOutputMl) : null,
              specimens: form.specimens || null,
              countsCorrect: form.countsCorrect,
              drains: form.drains || null,
              implants: form.implants || null,
              notes: form.notes || null,
            })
            if (!result.ok) {
              if (!applyServerErrors(fm, result)) toast.error(result.error)
              return
            }
            toast.success(result.message ?? "Operation note saved")
            router.refresh()
          }))
        }
      >
        {isPending ? <Loader2 className="animate-spin" /> : <Scissors />}
        Save operation note
      </Button>
      <p className="text-muted-foreground text-[10px]">
        A case cannot be completed without this note and correct counts.
      </p>
    </div>
  )
}

export function PostOpForm({
  caseId,
  nurses,
}: {
  caseId: string
  nurses: Staff[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(postOpSchema, { defaultValues: {
    destination: "WARD",
    aldreteScore: "9",
    painScore: "3",
    recoveryMinutes: "45",
    handoverToId: "none",
    notes: "",
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-xs">Destination</Label>
          <Select
            value={form.destination}
            onValueChange={(value) => setForm({ ...form, destination: value })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["WARD", "HDU", "ICU", "DAYCARE", "DISCHARGE_HOME"].map((value) => (
                <SelectItem key={value} value={value}>
                  {value.toLowerCase().replace(/_/g, " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError control={fm.control} name="destination" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Handed over to</Label>
          <Select
            value={form.handoverToId}
            onValueChange={(value) => setForm({ ...form, handoverToId: value })}
          >
            <SelectTrigger>
              <SelectValue placeholder="Unassigned" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Unassigned</SelectItem>
              {nurses.map((nurse) => (
                <SelectItem key={nurse.id} value={nurse.id}>
                  {nurse.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError control={fm.control} name="handoverToId" />
        </div>
        {(
          [
            ["aldreteScore", "Aldrete (0–10)"],
            ["painScore", "Pain (0–10)"],
            ["recoveryMinutes", "Recovery (min)"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="space-y-1.5">
            <Label className="text-xs">{label}</Label>
            <Input
              value={form[key]}
              inputMode="numeric"
              onChange={(event) => setForm({ ...form, [key]: event.target.value })}
            />
          </div>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs">Notes</Label>
        <Textarea
          rows={2}
          value={form.notes}
          onChange={(event) => setForm({ ...form, notes: event.target.value })}
        />
        <FieldError control={fm.control} name="notes" />
      </div>
      <FormErrorSummary control={fm.control} names={["aldreteScore","painScore","recoveryMinutes"]} />
      <Button
        size="sm"
        disabled={isPending}
        onClick={fm.handleSubmit(() =>
          startTransition(async () => {
            const result = await savePostOpRecord({
              caseId,
              destination: form.destination as never,
              aldreteScore: form.aldreteScore ? Number(form.aldreteScore) : null,
              painScore: form.painScore ? Number(form.painScore) : null,
              recoveryMinutes: form.recoveryMinutes ? Number(form.recoveryMinutes) : null,
              handoverToId: form.handoverToId === "none" ? null : form.handoverToId,
              notes: form.notes || null,
            })
            if (!result.ok) {
              if (!applyServerErrors(fm, result)) toast.error(result.error)
              return
            }
            toast.success(result.message ?? "Recovery note saved")
            router.refresh()
          }))
        }
      >
        {isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
        Save recovery note
      </Button>
    </div>
  )
}

export function SurgeryActions({
  caseId,
  status,
  ready,
}: {
  caseId: string
  status: string
  ready: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [cancelOpen, setCancelOpen] = useState(false)
  const fm = useZodForm(cancelSurgerySchema, {
    defaultValues: {
      reason: "",
    },
  })
  const [reason, setReason] = useField(fm, "reason")

  const run = (label: string, fn: () => Promise<{ ok: boolean; error?: string; message?: string }>) =>
    startTransition(async () => {
      const result = await fn()
      if (!result.ok) {
        toast.error(result.error ?? "That did not work")
        return
      }
      toast.success(result.message ?? label)
      setCancelOpen(false)
      router.refresh()
    })

  const closed = status === "COMPLETED" || status === "CANCELLED"

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!closed && status !== "IN_PROGRESS" ? (
        <Button
          size="xs"
          variant="outline"
          disabled={isPending || !ready}
          title={ready ? undefined : "Save a checklist with consent and PAC first"}
          onClick={() => run("Case started", () => startSurgery({ caseId }))}
        >
          <Play /> Start case
        </Button>
      ) : null}
      {!closed && status === "IN_PROGRESS" ? (
        <Button
          size="xs"
          disabled={isPending}
          onClick={() => run("Case completed", () => completeSurgery({ caseId }))}
        >
          <CheckCircle2 /> Complete
        </Button>
      ) : null}
      {!closed ? (
        <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <DialogTrigger asChild>
            <Button size="xs" variant="ghost">
              Cancel case
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Cancel this case</DialogTitle>
              <DialogDescription>
                The reason is kept on the case record. A cancelled case keeps its row and its
                number.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label className="text-xs">Reason</Label>
              <Textarea
                rows={2}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Patient developed fever overnight"
              />
              <FieldError control={fm.control} name="reason" />
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setCancelOpen(false)}>
                Keep case
              </Button>
              <Button
                variant="destructive"
                disabled={isPending}
                onClick={fm.handleSubmit(() => run("Case cancelled", () => cancelSurgery({ caseId, reason })))}
              >
                {isPending ? <Loader2 className="animate-spin" /> : null}
                Cancel case
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  )
}
