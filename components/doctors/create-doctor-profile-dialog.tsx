"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, UserCog } from "lucide-react"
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
import { createDoctorProfile } from "@/lib/actions/doctors"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { doctorProfileSchema } from "@/lib/validation/appointment"

export function CreateDoctorProfileDialog({
  candidates,
  departments,
}: {
  candidates: {
    id: string
    name: string
    email: string
    designation: string | null
  }[]
  departments: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(doctorProfileSchema, {
    defaultValues: {
      userId: "",
      departmentId: "",
      speciality: "",
      registrationNo: "",
      consultationFee: "500",
      followUpFee: "300",
      slotMinutes: "15",
    },
  })
  const [userId, setUserId] = useField(fm, "userId")
  const [departmentId, setDepartmentId] = useField(fm, "departmentId")
  const [speciality, setSpeciality] = useField(fm, "speciality")
  const [registrationNo, setRegistrationNo] = useField(fm, "registrationNo")
  const [consultationFee, setConsultationFee] = useField(fm, "consultationFee")
  const [followUpFee, setFollowUpFee] = useField(fm, "followUpFee")
  const [slotMinutes, setSlotMinutes] = useField(fm, "slotMinutes")

  const submit = fm.handleSubmit(() => {
    if (!userId) {
      toast.error("Choose a staff member.")
      return
    }

    startTransition(async () => {
      const result = await createDoctorProfile({
        userId,
        departmentId,
        speciality,
        registrationNo,
        consultationFee: Number(consultationFee) || 0,
        followUpFee: Number(followUpFee) || 0,
        slotMinutes: Number(slotMinutes) || 15,
        isAcceptingAppointments: true,
      })

      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }

      toast.success(result.message ?? "Doctor profile created")
      setOpen(false)
      setUserId("")
      router.refresh()
    })
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <UserCog /> Add doctor profile
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Enable scheduling for a doctor</DialogTitle>
          <DialogDescription>
            Only staff holding the Doctor role appear here. Their profile
            controls fees and slots.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-2">
            <Label>Staff member</Label>
            <Select value={userId} onValueChange={setUserId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose a doctor" />
              </SelectTrigger>
              <SelectContent>
                {candidates.length === 0 ? (
                  <SelectItem value="none" disabled>
                    Every doctor already has a profile
                  </SelectItem>
                ) : (
                  candidates.map((candidate) => (
                    <SelectItem key={candidate.id} value={candidate.id}>
                      {candidate.name}
                      {candidate.designation
                        ? ` — ${candidate.designation}`
                        : ""}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="userId" />
          </div>

          <div className="grid grid-cols-2 gap-3">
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
              <Label htmlFor="speciality">Speciality</Label>
              <Input
                id="speciality"
                value={speciality}
                onChange={(event) => setSpeciality(event.target.value)}
                placeholder="Cardiology"
              />
              <FieldError control={fm.control} name="speciality" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="reg-no">Registration no.</Label>
              <Input
                id="reg-no"
                value={registrationNo}
                onChange={(event) => setRegistrationNo(event.target.value)}
                placeholder="DMC/12345"
              />
              <FieldError control={fm.control} name="registrationNo" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="slot-min">Default slot (min)</Label>
              <Input
                id="slot-min"
                type="number"
                min={5}
                max={120}
                value={slotMinutes}
                onChange={(event) => setSlotMinutes(event.target.value)}
              />
              <FieldError control={fm.control} name="slotMinutes" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="fee">Consultation fee (₹)</Label>
              <Input
                id="fee"
                type="number"
                min={0}
                value={consultationFee}
                onChange={(event) => setConsultationFee(event.target.value)}
              />
              <FieldError control={fm.control} name="consultationFee" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="follow-fee">Follow-up fee (₹)</Label>
              <Input
                id="follow-fee"
                type="number"
                min={0}
                value={followUpFee}
                onChange={(event) => setFollowUpFee(event.target.value)}
              />
              <FieldError control={fm.control} name="followUpFee" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button disabled={isPending} onClick={submit}>
            {isPending ? <Loader2 className="animate-spin" /> : <UserCog />}
            Create profile
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
