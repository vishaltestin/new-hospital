"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  Ban,
  Droplets,
  FlaskConical,
  Loader2,
  Plus,
  Send,
  ShieldCheck,
  TestTube,
  UserPlus,
} from "lucide-react"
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
import { PatientPicker, type PickedPatient } from "@/components/patients/patient-picker"
import { BloodGroupTag } from "@/components/pharmacy/status-badges"
import {
  cancelTransfusionRequest,
  collectBloodUnit,
  crossmatchUnit,
  discardBloodUnit,
  markTransfused,
  registerDonor,
  releaseBloodUnit,
  screenBloodUnit,
  createTransfusionRequest,
} from "@/lib/actions/bloodbank"
import { BLOOD_COMPONENTS, BLOOD_COMPONENT_LABELS, BLOOD_GROUPS, donorSchema, bloodUnitSchema, transfusionRequestSchema, crossmatchSchema, unitScreeningSchema } from "@/lib/validation/pharmacy"
import { CrossmatchResultDialog } from "@/components/bloodbank/crossmatch-result-dialog"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useField, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"

const GROUP_LABELS: Record<string, string> = {
  A_POSITIVE: "A+",
  A_NEGATIVE: "A−",
  B_POSITIVE: "B+",
  B_NEGATIVE: "B−",
  AB_POSITIVE: "AB+",
  AB_NEGATIVE: "AB−",
  O_POSITIVE: "O+",
  O_NEGATIVE: "O−",
}

function GroupSelect({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {BLOOD_GROUPS.map((group) => (
          <SelectItem key={group} value={group}>
            {GROUP_LABELS[group]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ComponentSelect({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {BLOOD_COMPONENTS.map((component) => (
          <SelectItem key={component} value={component}>
            {BLOOD_COMPONENT_LABELS[component]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// ─── Donors & units ─────────────────────────────────────────────────────────

export function DonorDialog() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(donorSchema, { defaultValues: {
    name: "",
    phone: "",
    gender: "MALE",
    bloodGroup: "O_POSITIVE",
    donorType: "VOLUNTARY",
    notes: "",
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <UserPlus /> Register donor
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Register a donor</DialogTitle>
          <DialogDescription>
            A donor number is allocated immediately; units collected from them inherit the group.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input
              value={form.name}
              onChange={(event) => setForm((c) => ({ ...c, name: event.target.value }))}
            />
            <FieldError control={fm.control} name="name" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Phone</Label>
              <Input
                value={form.phone}
                onChange={(event) => setForm((c) => ({ ...c, phone: event.target.value }))}
                placeholder="98100 12345"
              />
              <FieldError control={fm.control} name="phone" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Group</Label>
              <GroupSelect
                value={form.bloodGroup}
                onChange={(value) => setForm((c) => ({ ...c, bloodGroup: value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Gender</Label>
              <Select
                value={form.gender}
                onValueChange={(value) => setForm((c) => ({ ...c, gender: value }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="MALE">Male</SelectItem>
                  <SelectItem value="FEMALE">Female</SelectItem>
                  <SelectItem value="OTHER">Other</SelectItem>
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="gender" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Donation type</Label>
              <Select
                value={form.donorType}
                onValueChange={(value) => setForm((c) => ({ ...c, donorType: value }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="VOLUNTARY">Voluntary</SelectItem>
                  <SelectItem value="REPLACEMENT">Replacement</SelectItem>
                  <SelectItem value="AUTOLOGOUS">Autologous</SelectItem>
                  <SelectItem value="APHERESIS">Apheresis</SelectItem>
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="donorType" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Notes</Label>
            <Textarea
              rows={2}
              value={form.notes}
              onChange={(event) => setForm((c) => ({ ...c, notes: event.target.value }))}
              placeholder="Previous donor, no adverse reactions"
            />
            <FieldError control={fm.control} name="notes" />
          </div>
        </div>
        <FormErrorSummary control={fm.control} names={["bloodGroup"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await registerDonor({
                  ...form,
                  phone: form.phone || null,
                  notes: form.notes || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Donor registered")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <UserPlus />}
            Register
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CollectUnitDialog({
  donors,
}: {
  donors: { id: string; donorNo: string; name: string; bloodGroup: string }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(bloodUnitSchema, { defaultValues: {
    donorId: donors[0]?.id ?? "",
    bloodGroup: donors[0]?.bloodGroup ?? "O_POSITIVE",
    component: "PRBC",
    volumeMl: "350",
    storageLocation: "Fridge A / shelf 2",
  } })
  const [form, setForm] = useFormValues(fm)

  const donor = donors.find((candidate) => candidate.id === form.donorId)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Droplets /> Collect unit
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Collect a blood unit</DialogTitle>
          <DialogDescription>
            The unit number and expiry are generated from the component (platelets 5 days, red cells
            42, plasma 12 months). Screening starts as pending.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Donor</Label>
            <Select
              value={form.donorId}
              onValueChange={(value) => {
                const selected = donors.find((candidate) => candidate.id === value)
                setForm((c) => ({
                  ...c,
                  donorId: value,
                  bloodGroup: selected?.bloodGroup ?? c.bloodGroup,
                }))
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Walk-in donor" />
              </SelectTrigger>
              <SelectContent>
                {donors.map((candidate) => (
                  <SelectItem key={candidate.id} value={candidate.id}>
                    {candidate.name} · {GROUP_LABELS[candidate.bloodGroup]} ·{" "}
                    {candidate.donorNo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="donorId" />
            {donor ? (
              <p className="text-muted-foreground text-[11px]">
                Selected donor group{" "}
                <BloodGroupTag group={donor.bloodGroup} /> — override below only for a documented
                correction.
              </p>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Component</Label>
              <ComponentSelect
                value={form.component}
                onChange={(value) => setForm((c) => ({ ...c, component: value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Group</Label>
              <GroupSelect
                value={form.bloodGroup}
                onChange={(value) => setForm((c) => ({ ...c, bloodGroup: value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Volume (ml)</Label>
              <Input
                value={form.volumeMl}
                onChange={(event) => setForm((c) => ({ ...c, volumeMl: event.target.value }))}
                inputMode="numeric"
              />
              <FieldError control={fm.control} name="volumeMl" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Storage</Label>
              <Input
                value={form.storageLocation}
                onChange={(event) =>
                  setForm((c) => ({ ...c, storageLocation: event.target.value }))
                }
              />
              <FieldError control={fm.control} name="storageLocation" />
            </div>
          </div>
        </div>
        <FormErrorSummary control={fm.control} names={["bloodGroup","component"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await collectBloodUnit({
                  donorId: form.donorId || null,
                  bloodGroup: form.bloodGroup,
                  component: form.component,
                  volumeMl: form.volumeMl,
                  storageLocation: form.storageLocation || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Unit collected")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Droplets />}
            Collect
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const SCREENINGS = ["hiv", "hbv", "hcv", "vdrl", "malaria"] as const

export function ScreenUnitDialog({
  unitId,
  unitNo,
  current,
}: {
  unitId: string
  unitNo: string
  current: Record<(typeof SCREENINGS)[number], string>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(unitScreeningSchema, { defaultValues: { ...current } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs" variant="outline">
          <FlaskConical /> Screen
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Serology — unit {unitNo}</DialogTitle>
          <DialogDescription>
            Any reactive result quarantines the unit immediately. All five must be negative before
            the unit can be crossmatched.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {SCREENINGS.map((marker) => (
            <div key={marker} className="flex items-center justify-between gap-3 text-xs">
              <span className="uppercase">{marker === "hbv" ? "HBsAg" : marker === "hcv" ? "Anti-HCV" : marker === "vdrl" ? "VDRL" : marker === "hiv" ? "HIV I/II" : "Malaria"}</span>
              <Select
                value={form[marker]}
                onValueChange={(value) => setForm((c) => ({ ...c, [marker]: value }))}
              >
                <SelectTrigger className="h-7 w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="NEGATIVE">Non-reactive</SelectItem>
                  <SelectItem value="POSITIVE">Reactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await screenBloodUnit({ unitId, ...form })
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
            {isPending ? <Loader2 className="animate-spin" /> : <TestTube />}
            Save screening
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function DiscardUnitButton({ unitId, unitNo }: { unitId: string; unitNo: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [reason, setReason] = useState("")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs" variant="ghost">
          <Ban /> Discard
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Discard unit {unitNo}</DialogTitle>
          <DialogDescription>
            Discarded units are removed from stock permanently. The reason is kept in the audit
            trail.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Leakage in the bag / expired / reactive"
        />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={isPending || reason.trim().length < 3}
            onClick={() =>
              startTransition(async () => {
                const result = await discardBloodUnit({ unitId, reason })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Discarded")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Ban />}
            Discard unit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Requests, crossmatch, issue ────────────────────────────────────────────

export function NewTransfusionRequestDialog({
  patient,
  admissionId,
  encounterId,
}: {
  patient?: PickedPatient | null
  admissionId?: string | null
  encounterId?: string | null
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [picked, setPicked] = useState<PickedPatient | null>(patient ?? null)
  const fm = useZodForm(transfusionRequestSchema, { defaultValues: {
    bloodGroup: "O_POSITIVE",
    component: "PRBC",
    unitsRequested: "1",
    urgency: "ROUTINE",
    indication: "",
    haemoglobin: "",
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Plus /> Blood request
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Raise a blood request</DialogTitle>
          <DialogDescription>
            The request goes to the blood bank; units are crossmatched against it before issue.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!patient ? (
            <div className="space-y-1.5">
              <Label className="text-xs">Patient</Label>
              <PatientPicker value={picked} onChange={setPicked} />
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Recipient group</Label>
              <GroupSelect
                value={form.bloodGroup}
                onChange={(value) => setForm((c) => ({ ...c, bloodGroup: value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Component</Label>
              <ComponentSelect
                value={form.component}
                onChange={(value) => setForm((c) => ({ ...c, component: value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Units</Label>
              <Input
                value={form.unitsRequested}
                onChange={(event) => setForm((c) => ({ ...c, unitsRequested: event.target.value }))}
                inputMode="numeric"
              />
              <FieldError control={fm.control} name="unitsRequested" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Urgency</Label>
              <Select
                value={form.urgency}
                onValueChange={(value) => setForm((c) => ({ ...c, urgency: value }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ROUTINE">Routine</SelectItem>
                  <SelectItem value="URGENT">Urgent</SelectItem>
                  <SelectItem value="EMERGENCY">Emergency</SelectItem>
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="urgency" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Latest Hb (g/dL)</Label>
              <Input
                value={form.haemoglobin}
                onChange={(event) => setForm((c) => ({ ...c, haemoglobin: event.target.value }))}
                inputMode="decimal"
              />
              <FieldError control={fm.control} name="haemoglobin" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Indication</Label>
            <Textarea
              rows={2}
              value={form.indication}
              onChange={(event) => setForm((c) => ({ ...c, indication: event.target.value }))}
              placeholder="Symptomatic anaemia, Hb 6.8, planned 2 units PRBC"
            />
            <FieldError control={fm.control} name="indication" />
          </div>
        </div>
        <FormErrorSummary control={fm.control} names={["bloodGroup","component"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || !picked}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                if (!picked) return
                const result = await createTransfusionRequest({
                  patientId: picked.id,
                  admissionId: admissionId ?? undefined,
                  encounterId: encounterId ?? undefined,
                  bloodGroup: form.bloodGroup,
                  component: form.component,
                  unitsRequested: form.unitsRequested,
                  urgency: form.urgency,
                  indication: form.indication || null,
                  haemoglobin: form.haemoglobin || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Request raised")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            Raise request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export interface AvailableUnit {
  id: string
  unitNo: string
  bloodGroup: string
  component: string
  expiresAt: Date
  bucket: string
  storageLocation: string | null
}

export interface CrossmatchRowData {
  id: string
  status: string
  crossmatchedBy: { name: string } | null
  releasedBy: { name: string } | null
  unit: {
    id: string
    unitNo: string
    bloodGroup: string
    component: string
    expiresAt: Date
    status: string
    storageLocation: string | null
  }
}

export function CrossMatchPanel({
  requestId,
  bloodGroup,
  available,
  rows,
  canCrossmatch,
  canIssue,
}: {
  requestId: string
  bloodGroup: string
  available: AvailableUnit[]
  rows: CrossmatchRowData[]
  canCrossmatch: boolean
  canIssue: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(crossmatchSchema, {
    defaultValues: {
      unitId: available[0]?.id ?? "",
    },
  })
  const [unitId, setUnitId] = useField(fm, "unitId")
  const [signOff, setSignOff] = useState("")

  function issue(crossmatchId: string) {
    startTransition(async () => {
      const result = await releaseBloodUnit({ crossmatchId })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Unit issued")
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-xs">
          No unit crossmatched yet. Compatible screened units for{" "}
          {bloodGroup.replace("_", " ").toLowerCase()} are listed below.
        </p>
      ) : (
        <div className="space-y-1.5">
          {rows.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center gap-2 rounded-md border p-2 text-xs"
            >
              <span className="font-mono text-[11px]">{row.unit.unitNo}</span>
              <BloodGroupTag group={row.unit.bloodGroup} />
              <span className="text-muted-foreground">
                {BLOOD_COMPONENT_LABELS[
                  row.unit.component as keyof typeof BLOOD_COMPONENT_LABELS
                ] ?? row.unit.component}
              </span>
              <TestTube className="text-muted-foreground size-3" />
              <span className="text-muted-foreground text-xs">{row.status}</span>
              {row.crossmatchedBy ? (
                <span className="text-muted-foreground text-[10px]">
                  by {row.crossmatchedBy.name}
                </span>
              ) : null}
              <span className="ml-auto flex items-center gap-1.5">
                {row.releasedBy ? (
                  <span className="text-muted-foreground text-[10px]">
                    issued by {row.releasedBy.name}
                  </span>
                ) : null}
                {canCrossmatch &&
                !row.releasedBy &&
                (row.status === "COMPATIBLE" || row.status === "INCOMPATIBLE") ? (
                  <CrossmatchResultDialog
                    crossmatchId={row.id}
                    unitNo={row.unit.unitNo}
                    current={row.status}
                  />
                ) : null}
                {canIssue && row.status === "COMPATIBLE" ? (
                  <Button size="xs" disabled={isPending} onClick={() => issue(row.id)}>
                    <Send /> Issue
                  </Button>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      )}

      {canCrossmatch ? (
        available.length === 0 ? (
          <p className="text-destructive text-xs">
            Nothing screened and available for this group and component — collect or screen units
            first.
          </p>
        ) : (
          <div className="flex flex-wrap items-end gap-2 border-t pt-3">
            <div className="min-w-52 flex-1 space-y-1">
              <Label className="text-xs">Crossmatch a unit</Label>
              <Select value={unitId} onValueChange={setUnitId}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Pick a unit" />
                </SelectTrigger>
                <SelectContent>
                  {available.map((unit) => (
                    <SelectItem key={unit.id} value={unit.id}>
                      {unit.unitNo} · {unit.bloodGroup.replace("_", " ").toLowerCase()} · exp{" "}
                      {unit.expiresAt.toISOString().slice(0, 10)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="unitId" />
            </div>
            <div className="min-w-40 flex-1 space-y-1">
              <Label className="text-xs">Method (optional)</Label>
              <Input
                value={signOff}
                maxLength={60}
                onChange={(event) => setSignOff(event.target.value)}
                placeholder="Gel column, AHG phase"
                className="h-8 text-xs"
              />
            </div>
            <Button
              size="sm"
              disabled={isPending}
              onClick={fm.handleSubmit(() =>
                startTransition(async () => {
                  const result = await crossmatchUnit({
                    requestId,
                    unitId,
                    method: signOff.trim() || null,
                  })
                  if (!result.ok) {
                    if (!applyServerErrors(fm, result)) toast.error(result.error)
                    return
                  }
                  toast.success(result.message ?? "Crossmatched")
                  setSignOff("")
                  router.refresh()
                }))
              }
            >
              {isPending ? <Loader2 className="animate-spin" /> : <TestTube />}
              Crossmatch
            </Button>
          </div>
        )
      ) : null}
    </div>
  )
}

export function CancelRequestButton({ requestId }: { requestId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  return (
    <Button
      size="xs"
      variant="ghost"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await cancelTransfusionRequest({ requestId })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          toast.success(result.message ?? "Cancelled")
          router.refresh()
        })
      }
    >
      <Ban /> Cancel request
    </Button>
  )
}

export function MarkTransfusedButton({ requestId }: { requestId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  return (
    <Button
      size="sm"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await markTransfused({ requestId })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          toast.success(result.message ?? "Transfusion recorded")
          router.refresh()
        })
      }
    >
      {isPending ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
      Record transfusion
    </Button>
  )
}
