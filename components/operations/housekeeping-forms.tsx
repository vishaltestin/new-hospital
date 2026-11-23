"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CheckCheck, Loader2, Play, Sparkles, ShieldCheck, X } from "lucide-react"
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
import { actOnHousekeepingTask, createHousekeepingTask } from "@/lib/actions/housekeeping"
import { HOUSEKEEPING_TYPES, HOUSEKEEPING_TYPE_LABELS, housekeepingTaskSchema, housekeepingActionSchema } from "@/lib/validation/operations"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"

type Option = { id: string; label: string }

export function NewHousekeepingTaskDialog({
  wards,
  beds,
  staff,
  trigger,
}: {
  wards: Option[]
  beds: { id: string; label: string; wardId: string }[]
  staff: Option[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(housekeepingTaskSchema, {
    defaultValues: {
      wardId: wards[0]?.id ?? "none",
      bedId: "none",
      type: "DISCHARGE_CLEAN",
      priority: "NORMAL",
      assignedToId: "none",
      notes: "",
    },
  })
  const [wardId, setWardId] = useField(fm, "wardId")
  const [bedId, setBedId] = useField(fm, "bedId")
  const [type, setType] = useField(fm, "type")
  const [priority, setPriority] = useField(fm, "priority")
  const [assignedToId, setAssignedToId] = useField(fm, "assignedToId")
  const [notes, setNotes] = useField(fm, "notes")

  const wardBeds = beds.filter((bed) => wardId === "none" || bed.wardId === wardId)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Sparkles /> New job
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Housekeeping job</DialogTitle>
          <DialogDescription>
            The job carries its own SLA clock. A bed job moves the bed to cleaning until the work is
            verified.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Ward</Label>
              <Select
                value={wardId}
                onValueChange={(value) => {
                  setWardId(value)
                  setBedId("none")
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pick a ward" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Whole facility</SelectItem>
                  {wards.map((ward) => (
                    <SelectItem key={ward.id} value={ward.id}>
                      {ward.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="wardId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Bed</Label>
              <Select value={bedId} onValueChange={setBedId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No specific bed</SelectItem>
                  {wardBeds.map((bed) => (
                    <SelectItem key={bed.id} value={bed.id}>
                      {bed.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="bedId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Type</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HOUSEKEEPING_TYPES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {HOUSEKEEPING_TYPE_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="type" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LOW">Low</SelectItem>
                  <SelectItem value="NORMAL">Normal</SelectItem>
                  <SelectItem value="HIGH">High</SelectItem>
                  <SelectItem value="URGENT">Urgent</SelectItem>
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="priority" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Assign to</Label>
            <Select value={assignedToId} onValueChange={setAssignedToId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Leave unassigned</SelectItem>
                {staff.map((person) => (
                  <SelectItem key={person.id} value={person.id}>
                    {person.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="assignedToId" />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Note</Label>
            <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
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
                const result = await createHousekeepingTask({
                  wardId: wardId === "none" ? null : wardId,
                  bedId: bedId === "none" ? null : bedId,
                  type,
                  priority,
                  assignedToId: assignedToId === "none" ? null : assignedToId,
                  notes: notes || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Job raised")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
            Raise job
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function HousekeepingActions({
  taskId,
  status,
}: {
  taskId: string
  status: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const run = (action: "START" | "DONE" | "VERIFY" | "CANCEL") =>
    startTransition(async () => {
      const result = await actOnHousekeepingTask({ taskId, action })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Updated")
      router.refresh()
    })

  return (
    <div className="flex items-center gap-1">
      {status === "PENDING" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => run("START")}>
          {isPending ? <Loader2 className="animate-spin" /> : <Play />} Start
        </Button>
      ) : null}
      {status === "IN_PROGRESS" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => run("DONE")}>
          <CheckCheck /> Done
        </Button>
      ) : null}
      {status === "DONE" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => run("VERIFY")}>
          <ShieldCheck /> Verify
        </Button>
      ) : null}
      {status !== "VERIFIED" && status !== "CANCELLED" ? (
        <Button size="xs" variant="ghost" disabled={isPending} onClick={() => run("CANCEL")}>
          <X /> Cancel
        </Button>
      ) : null}
    </div>
  )
}

/** Sign a finished job off; the bed becomes allocatable in the same step. */
export function VerifyTaskDialog({
  taskId,
  taskNo,
}: {
  taskId: string
  taskNo: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(housekeepingActionSchema, {
    defaultValues: {
      notes: "",
    },
  })
  const [notes, setNotes] = useField(fm, "notes")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs" variant="outline">
          <ShieldCheck /> Sign off
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Verify {taskNo}</DialogTitle>
          <DialogDescription>
            Verifying releases the bed back to the ward as available.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          rows={2}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Anything the ward should know"
        />
        <FieldError control={fm.control} name="notes" />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await actOnHousekeepingTask({
                  taskId,
                  action: "VERIFY",
                  notes: notes || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Verified")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
            Verify
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
