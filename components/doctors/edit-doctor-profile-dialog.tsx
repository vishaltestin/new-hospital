"use client"

import { cloneElement, isValidElement, useId, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Settings2 } from "lucide-react"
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
import { Switch } from "@/components/ui/switch"
import { updateDoctorProfile } from "@/lib/actions/doctors"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"
import { doctorProfileUpdateSchema } from "@/lib/validation/appointment"

export interface EditableDoctor {
  id: string
  name: string
  departmentId: string | null
  registrationNo: string | null
  qualifications: string | null
  speciality: string | null
  consultationFee: number
  followUpFee: number
  slotMinutes: number
  isAcceptingAppointments: boolean
  isActive: boolean
}

const SLOT_OPTIONS = [10, 15, 20, 30, 45, 60]

export function EditDoctorProfileDialog({
  doctor,
  departments,
}: {
  doctor: EditableDoctor
  departments: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const fm = useZodForm(doctorProfileUpdateSchema, { defaultValues: {
    departmentId: doctor.departmentId ?? "",
    registrationNo: doctor.registrationNo ?? "",
    qualifications: doctor.qualifications ?? "",
    speciality: doctor.speciality ?? "",
    consultationFee: String(doctor.consultationFee),
    followUpFee: String(doctor.followUpFee),
    slotMinutes: doctor.slotMinutes,
    isAcceptingAppointments: doctor.isAcceptingAppointments,
    isActive: doctor.isActive,
  } })
  const [values, setValues] = useFormValues(fm)

  function set<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: [] }))
  }

  const submit = (event: React.FormEvent) => fm.handleSubmit(() => {
    event.preventDefault()
    startTransition(async () => {
      const result = await updateDoctorProfile({
        doctorProfileId: doctor.id,
        ...values,
        consultationFee: Number(values.consultationFee),
        followUpFee: Number(values.followUpFee),
      })
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {})
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success("Profile saved. New bookings use the updated fee and slot length.")
      setOpen(false)
      router.refresh()
    })
  })(event)

  const slotChoices = SLOT_OPTIONS.includes(values.slotMinutes)
    ? SLOT_OPTIONS
    : [...SLOT_OPTIONS, values.slotMinutes].sort((a, b) => a - b)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Settings2 /> Edit profile
        </Button>
      </DialogTrigger>
      <FormErrorSummary control={fm.control} names={["departmentId","slotMinutes","isAcceptingAppointments","isActive"]} />
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Practice profile — {doctor.name}</DialogTitle>
            <DialogDescription>
              Fees feed consultation charges at check-in; slot length drives the booking grid.
              Existing appointments are not changed.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Speciality" error={errors.speciality}>
              <Input value={values.speciality} onChange={(e) => set("speciality", e.target.value)} />
              <FieldError control={fm.control} name="speciality" />
            </Field>
            <Field label="Department" error={errors.departmentId}>
              <Select
                value={values.departmentId || "none"}
                onValueChange={(value) => set("departmentId", value === "none" ? "" : value)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unassigned</SelectItem>
                  {departments.map((department) => (
                    <SelectItem key={department.id} value={department.id}>
                      {department.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Qualifications" error={errors.qualifications}>
              <Input
                value={values.qualifications}
                placeholder="MBBS, MD, DM"
                onChange={(e) => set("qualifications", e.target.value)}
              />
              <FieldError control={fm.control} name="qualifications" />
            </Field>
            <Field label="Registration no." error={errors.registrationNo}>
              <Input
                value={values.registrationNo}
                placeholder="State medical council no."
                onChange={(e) => set("registrationNo", e.target.value)}
              />
              <FieldError control={fm.control} name="registrationNo" />
            </Field>
            <Field label="New consultation fee (₹)" error={errors.consultationFee}>
              <Input
                type="number"
                min={0}
                step={50}
                inputMode="numeric"
                value={values.consultationFee}
                onChange={(e) => set("consultationFee", e.target.value)}
              />
              <FieldError control={fm.control} name="consultationFee" />
            </Field>
            <Field label="Follow-up fee (₹)" error={errors.followUpFee}>
              <Input
                type="number"
                min={0}
                step={50}
                inputMode="numeric"
                value={values.followUpFee}
                onChange={(e) => set("followUpFee", e.target.value)}
              />
              <FieldError control={fm.control} name="followUpFee" />
            </Field>
            <Field label="Default slot length" error={errors.slotMinutes}>
              <Select
                value={String(values.slotMinutes)}
                onValueChange={(value) => set("slotMinutes", Number(value))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {slotChoices.map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {minutes} minutes
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="divide-y rounded-lg border">
            <ToggleRow
              label="Accepting new appointments"
              hint="Turn off to pause online and front-desk booking without touching the roster."
              checked={values.isAcceptingAppointments && values.isActive}
              disabled={!values.isActive}
              onChange={(checked) => set("isAcceptingAppointments", checked)}
            />
            <ToggleRow
              label="Active practitioner"
              hint="Inactive doctors are hidden from booking, OPD queues and dashboards."
              checked={values.isActive}
              onChange={(checked) => set("isActive", checked)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? <Loader2 className="animate-spin" /> : null} Save profile
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ToggleRow({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string
  hint: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 px-3 py-2.5">
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} className="mt-0.5" />
    </label>
  )
}

function Field({
  label,
  error,
  children,
}: {
  label: string
  error?: string[]
  children: React.ReactNode
}) {
  const id = useId()
  const control = isValidElement<{ id?: string }>(children)
    ? cloneElement(children, { id: children.props.id ?? id })
    : children
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs font-medium">{label}</Label>
      {control}
      {error && error.length > 0 ? <p className="text-xs text-destructive">{error[0]}</p> : null}
    </div>
  )
}
