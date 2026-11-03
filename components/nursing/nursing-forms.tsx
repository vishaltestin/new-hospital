"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  CheckCheck,
  ClipboardList,
  Droplets,
  Loader2,
  Pill,
  Trash2,
  UserCheck,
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
import {
  acknowledgeHandover,
  chartAdministration,
  createHandover,
  deleteIntakeOutput,
  recordIntakeOutput,
  scheduleMar,
} from "@/lib/actions/nursing"

type Person = { id: string; name: string }
type Admission = {
  id: string
  admissionNo: string
  patient: { id: string; firstName: string; lastName: string; mrn: string }
}

export function ScheduleMarButton({ admissionId }: { admissionId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <Button
      size="xs"
      variant="outline"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await scheduleMar({ admissionId, days: 1 })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          const { created, skipped } = result.data ?? { created: 0, skipped: 0 }
          toast.success(
            created === 0
              ? `Nothing new to lay down (${skipped} doses already scheduled)`
              : `${created} doses scheduled${skipped ? `, ${skipped} already existed` : ""}`
          )
          router.refresh()
        })
      }
    >
      {isPending ? <Loader2 className="animate-spin" /> : <Pill />}
      Build MAR
    </Button>
  )
}

export function ChartDoseDialog({
  administrationId,
  drugName,
  dose,
  controlled,
  nurses,
  trigger,
}: {
  administrationId: string
  drugName: string
  dose: string | null
  controlled: boolean
  nurses: Person[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [status, setStatus] = useState("GIVEN")
  const [reason, setReason] = useState("")
  const [batchNo, setBatchNo] = useState("")
  const [witnessId, setWitnessId] = useState("none")

  const needsReason = status !== "GIVEN"

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="xs" variant="outline">
            <Pill /> Chart
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {drugName} {dose ? `· ${dose}` : ""}
          </DialogTitle>
          <DialogDescription>
            {controlled
              ? "A controlled drug needs a second nurse to witness the administration."
              : "What was actually given, or why it was not."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Outcome</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="GIVEN">Given</SelectItem>
                <SelectItem value="HELD">Held</SelectItem>
                <SelectItem value="REFUSED">Refused by patient</SelectItem>
                <SelectItem value="MISSED">Missed</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">
              Reason {needsReason ? <span className="text-destructive">*</span> : "(optional)"}
            </Label>
            <Textarea
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={needsReason ? "Patient nil by mouth for theatre" : "Tolerated well"}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Batch</Label>
              <Input value={batchNo} onChange={(event) => setBatchNo(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Witness {controlled ? <span className="text-destructive">*</span> : ""}
              </Label>
              <Select value={witnessId} onValueChange={setWitnessId}>
                <SelectTrigger>
                  <SelectValue placeholder="Not needed" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not needed</SelectItem>
                  {nurses.map((nurse) => (
                    <SelectItem key={nurse.id} value={nurse.id}>
                      {nurse.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={
              isPending ||
              (needsReason && reason.trim().length < 3) ||
              (controlled && witnessId === "none")
            }
            onClick={() =>
              startTransition(async () => {
                const result = await chartAdministration({
                  administrationId,
                  status: status as never,
                  reason: reason || null,
                  batchNo: batchNo || null,
                  witnessId: witnessId === "none" ? null : witnessId,
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Chart updated")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <CheckCheck />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function IntakeOutputDialog({
  admissions,
  defaultAdmissionId,
  trigger,
}: {
  admissions: Admission[]
  defaultAdmissionId?: string
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [admissionId, setAdmissionId] = useState(defaultAdmissionId ?? "")
  const [type, setType] = useState("INTAKE")
  const [category, setCategory] = useState("")
  const [volume, setVolume] = useState("")
  const [notes, setNotes] = useState("")

  const chosen = admissions.find((admission) => admission.id === admissionId)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <Droplets /> Record intake / output
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Fluid entry</DialogTitle>
          <DialogDescription>
            Every entry lands on the 24-hour chart. Entries can be corrected for a day, then they
            are locked to the record.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Inpatient</Label>
            <Select value={admissionId} onValueChange={setAdmissionId}>
              <SelectTrigger>
                <SelectValue placeholder="Pick an admission" />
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
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Type</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INTAKE">Intake</SelectItem>
                  <SelectItem value="OUTPUT">Output</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Volume (mL)</Label>
              <Input
                value={volume}
                inputMode="numeric"
                onChange={(event) => setVolume(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">What</Label>
            <Input
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              placeholder={type === "INTAKE" ? "Oral fluids, IV normal saline" : "Urine, drain"}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Notes</Label>
            <Textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || !admissionId || !chosen || category.trim().length < 2 || !volume}
            onClick={() =>
              startTransition(async () => {
                if (!chosen) return
                const result = await recordIntakeOutput({
                  patientId: chosen.patient.id,
                  admissionId: chosen.id,
                  type: type as never,
                  category,
                  volumeMl: Number(volume),
                  notes: notes || null,
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Recorded")
                setOpen(false)
                setCategory("")
                setVolume("")
                setNotes("")
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Droplets />}
            Record
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function DeleteIoButton({ entryId }: { entryId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  return (
    <Button
      size="icon"
      variant="ghost"
      className="size-6"
      disabled={isPending}
      title="Delete this entry"
      onClick={() =>
        startTransition(async () => {
          const result = await deleteIntakeOutput({ entryId })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          toast.success("Entry removed")
          router.refresh()
        })
      }
    >
      <Trash2 className="size-3" />
    </Button>
  )
}

export function HandoverDialog({
  wards,
  nurses,
  defaultWardId,
  trigger,
}: {
  wards: { id: string; name: string }[]
  nurses: Person[]
  defaultWardId?: string
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [form, setForm] = useState({
    wardId: defaultWardId ?? (wards[0]?.id ?? ""),
    shift: "EVENING",
    toUserId: "none",
    summary: "",
    sickPatients: "",
    pendingTasks: "",
    bedStatusNote: "",
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <ClipboardList /> Write handover
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Shift handover</DialogTitle>
          <DialogDescription>
            The incoming nurse acknowledges it — the author cannot. Once acknowledged the handover
            is closed.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Ward</Label>
              <Select
                value={form.wardId}
                onValueChange={(value) => setForm({ ...form, wardId: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="All wards" />
                </SelectTrigger>
                <SelectContent>
                  {wards.map((ward) => (
                    <SelectItem key={ward.id} value={ward.id}>
                      {ward.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Shift</Label>
              <Select
                value={form.shift}
                onValueChange={(value) => setForm({ ...form, shift: value })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["MORNING", "EVENING", "NIGHT"].map((value) => (
                    <SelectItem key={value} value={value}>
                      {value.toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">To</Label>
              <Select
                value={form.toUserId}
                onValueChange={(value) => setForm({ ...form, toUserId: value })}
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
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Handover</Label>
            <Textarea
              rows={4}
              value={form.summary}
              onChange={(event) => setForm({ ...form, summary: event.target.value })}
              placeholder="Bed-by-bed: who is unstable, what changed, what the next shift must chase."
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Sick patients</Label>
            <Textarea
              rows={2}
              value={form.sickPatients}
              onChange={(event) => setForm({ ...form, sickPatients: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Pending tasks</Label>
            <Textarea
              rows={2}
              value={form.pendingTasks}
              onChange={(event) => setForm({ ...form, pendingTasks: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Bed status</Label>
            <Input
              value={form.bedStatusNote}
              onChange={(event) => setForm({ ...form, bedStatusNote: event.target.value })}
              placeholder="6 free, 2 cleaning, 1 blocked for isolation"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || form.summary.trim().length < 10}
            onClick={() =>
              startTransition(async () => {
                const result = await createHandover({
                  wardId: form.wardId || null,
                  shift: form.shift as never,
                  toUserId: form.toUserId === "none" ? null : form.toUserId,
                  summary: form.summary,
                  sickPatients: form.sickPatients || null,
                  pendingTasks: form.pendingTasks || null,
                  bedStatusNote: form.bedStatusNote || null,
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Handover written")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <ClipboardList />}
            Save handover
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function AcknowledgeHandoverButton({ handoverId }: { handoverId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  return (
    <Button
      size="xs"
      variant="outline"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await acknowledgeHandover({ handoverId })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          toast.success("Handover acknowledged")
          router.refresh()
        })
      }
    >
      {isPending ? <Loader2 className="animate-spin" /> : <UserCheck />}
      Acknowledge
    </Button>
  )
}
