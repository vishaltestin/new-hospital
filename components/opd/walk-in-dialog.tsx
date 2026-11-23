"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, TicketPlus } from "lucide-react"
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
import {
  PatientPicker,
  type PickedPatient,
} from "@/components/patients/patient-picker"
import { issueWalkInToken } from "@/lib/actions/opd"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { issueTokenSchema } from "@/lib/validation/appointment"

export function WalkInTokenDialog({
  doctors,
  defaultDoctorId,
}: {
  doctors: { id: string; name: string; departmentName: string | null }[]
  defaultDoctorId?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [patient, setPatient] = useState<PickedPatient | null>(null)
  const fm = useZodForm(issueTokenSchema, {
    defaultValues: {
      doctorProfileId: defaultDoctorId ?? "",
      priority: "0",
      notes: "",
    },
  })
  const [doctorId, setDoctorId] = useField(fm, "doctorProfileId")
  const [priority, setPriority] = useField(fm, "priority")
  const [notes, setNotes] = useField(fm, "notes")

  const submit = fm.handleSubmit(() => {
    if (!patient || !doctorId) {
      toast.error("Choose a patient and a doctor.")
      return
    }

    startTransition(async () => {
      const result = await issueWalkInToken({
        patientId: patient.id,
        doctorProfileId: doctorId,
        priority: Number(priority),
        notes,
      })

      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }

      toast.success(result.message ?? "Token issued")
      setPatient(null)
      setNotes("")
      setOpen(false)
      router.refresh()
    })
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <TicketPlus /> Issue walk-in token
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Issue an OPD token</DialogTitle>
          <DialogDescription>
            For patients without a prior appointment. Tokens are numbered per
            doctor per day.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-2">
            <Label>Patient</Label>
            <PatientPicker value={patient} onChange={setPatient} autoFocus />
          </div>

          <div className="space-y-2">
            <Label htmlFor="walkin-doctor">Doctor</Label>
            <Select value={doctorId} onValueChange={setDoctorId}>
              <SelectTrigger id="walkin-doctor" className="w-full">
                <SelectValue placeholder="Choose a doctor" />
              </SelectTrigger>
              <SelectContent>
                {doctors.map((doctor) => (
                  <SelectItem key={doctor.id} value={doctor.id}>
                    {doctor.name}
                    {doctor.departmentName ? ` (${doctor.departmentName})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="doctorProfileId" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="priority">Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger id="priority" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Normal</SelectItem>
                  <SelectItem value="3">Elderly / child</SelectItem>
                  <SelectItem value="6">Urgent</SelectItem>
                  <SelectItem value="9">Emergency</SelectItem>
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="priority" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="token-notes">Note</Label>
              <Input
                id="token-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Optional"
              />
              <FieldError control={fm.control} name="notes" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || !patient}
            onClick={submit}
          >
            {isPending ? <Loader2 className="animate-spin" /> : <TicketPlus />}
            Issue token
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
