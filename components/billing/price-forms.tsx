"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, PackagePlus, Plus, Save } from "lucide-react"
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
import { enrollPackage, upsertPackage, upsertTariff } from "@/lib/actions/billing"
import { CHARGE_SOURCE_LABELS, CHARGE_SOURCE_TYPES, tariffSchema, packageSchema, enrollmentSchema } from "@/lib/validation/billing"
import { formatCurrency } from "@/lib/format"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"

type Tariff = {
  id: string
  code: string
  name: string
  category: string
  price: number
  gstRate: number
  isActive: boolean
}

export function TariffDialog({
  tariff,
  currency,
  locale,
  trigger,
}: {
  tariff?: Tariff
  currency: string
  locale: string
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(tariffSchema, { defaultValues: {
    code: tariff?.code ?? "",
    name: tariff?.name ?? "",
    category: tariff?.category ?? "PROCEDURE",
    price: tariff ? String(tariff.price) : "",
    gstRate: tariff ? String(tariff.gstRate) : "0",
    isActive: tariff?.isActive ?? true,
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant={tariff ? "ghost" : "default"}>
            {tariff ? <Save /> : <Plus />}
            {tariff ? "Edit" : "New tariff"}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{tariff ? `Edit ${tariff.code}` : "New tariff"}</DialogTitle>
          <DialogDescription>
            The price list the counter picks from.{" "}
            {tariff ? "" : "Codes are unique per organisation."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Code</Label>
            <Input
              value={form.code}
              onChange={(event) => setForm((c) => ({ ...c, code: event.target.value }))}
              placeholder="CONS-SPECIALIST"
            />
            <FieldError control={fm.control} name="code" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Category</Label>
            <Select
              value={form.category}
              onValueChange={(value) => setForm((c) => ({ ...c, category: value }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHARGE_SOURCE_TYPES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {CHARGE_SOURCE_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="category" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Name</Label>
            <Input
              value={form.name}
              onChange={(event) => setForm((c) => ({ ...c, name: event.target.value }))}
              placeholder="Specialist consultation"
            />
            <FieldError control={fm.control} name="name" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Price</Label>
            <Input
              value={form.price}
              onChange={(event) => setForm((c) => ({ ...c, price: event.target.value }))}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="price" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">GST %</Label>
            <Input
              value={form.gstRate}
              onChange={(event) => setForm((c) => ({ ...c, gstRate: event.target.value }))}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="gstRate" />
          </div>
          <label className="flex items-center gap-2 text-xs sm:col-span-2">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm((c) => ({ ...c, isActive: event.target.checked }))}
            />
            <FieldError control={fm.control} name="isActive" />
            Available at the counter
          </label>
        </div>
        <DialogFooter>
          <p className="text-muted-foreground mr-auto text-[11px]">
            {form.price ? formatCurrency(Number(form.price), { currency, locale }) : "—"}
          </p>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertTariff({
                  id: tariff?.id ?? null,
                  code: form.code,
                  name: form.name,
                  category: form.category as never,
                  price: form.price,
                  gstRate: form.gstRate,
                  isActive: form.isActive,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Tariff saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Save />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PackageDialog({
  pkg,
  currency,
  locale,
}: {
  pkg?: {
    id: string
    code: string
    name: string
    kind: string
    price: number
    listPrice: number
    validityDays: number
    inclusions: string | null
    isActive: boolean
  }
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(packageSchema, { defaultValues: {
    code: pkg?.code ?? "",
    name: pkg?.name ?? "",
    kind: pkg?.kind ?? "HEALTH_CHECK",
    price: pkg ? String(pkg.price) : "",
    listPrice: pkg ? String(pkg.listPrice) : "0",
    validityDays: pkg ? String(pkg.validityDays) : "30",
    inclusions: pkg?.inclusions ?? "",
    isActive: pkg?.isActive ?? true,
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant={pkg ? "ghost" : "default"}>
          {pkg ? <Save /> : <PackagePlus />}
          {pkg ? "Edit" : "New package"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{pkg ? `Edit ${pkg.code}` : "New package"}</DialogTitle>
          <DialogDescription>
            A bundle sold up front. Enrolling a patient raises a PACKAGE charge for the bundle price.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Code</Label>
            <Input
              value={form.code}
              onChange={(event) => setForm((c) => ({ ...c, code: event.target.value }))}
              placeholder="PKG-EXEC"
            />
            <FieldError control={fm.control} name="code" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Kind</Label>
            <Select
              value={form.kind}
              onValueChange={(value) => setForm((c) => ({ ...c, kind: value }))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["HEALTH_CHECK", "SURGICAL", "MATERNITY", "CHRONIC_CARE", "OTHER"].map((value) => (
                  <SelectItem key={value} value={value}>
                    {value.replace(/_/g, " ").toLowerCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="kind" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Name</Label>
            <Input
              value={form.name}
              onChange={(event) => setForm((c) => ({ ...c, name: event.target.value }))}
              placeholder="Executive health check"
            />
            <FieldError control={fm.control} name="name" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Price</Label>
            <Input
              value={form.price}
              onChange={(event) => setForm((c) => ({ ...c, price: event.target.value }))}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="price" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">List price (sum of parts)</Label>
            <Input
              value={form.listPrice}
              onChange={(event) => setForm((c) => ({ ...c, listPrice: event.target.value }))}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="listPrice" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Validity (days)</Label>
            <Input
              value={form.validityDays}
              onChange={(event) => setForm((c) => ({ ...c, validityDays: event.target.value }))}
              inputMode="numeric"
            />
            <FieldError control={fm.control} name="validityDays" />
          </div>
          <label className="flex items-end gap-2 text-xs">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm((c) => ({ ...c, isActive: event.target.checked }))}
            />
            <FieldError control={fm.control} name="isActive" />
            On sale
          </label>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">What it includes</Label>
            <Textarea
              rows={2}
              value={form.inclusions}
              onChange={(event) => setForm((c) => ({ ...c, inclusions: event.target.value }))}
              placeholder="CBC, LFT, KFT, lipid profile, ECG, chest X-ray, physician consult"
            />
            <FieldError control={fm.control} name="inclusions" />
          </div>
        </div>
        <DialogFooter>
          <p className="text-muted-foreground mr-auto text-[11px]">
            {form.price ? formatCurrency(Number(form.price), { currency, locale }) : "—"}
          </p>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertPackage({
                  id: pkg?.id ?? null,
                  code: form.code,
                  name: form.name,
                  kind: form.kind as never,
                  price: form.price,
                  listPrice: form.listPrice,
                  validityDays: form.validityDays,
                  inclusions: form.inclusions || null,
                  isActive: form.isActive,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Package saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Save />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function EnrollPackageButton({
  packages,
  patients,
  currency,
  locale,
}: {
  packages: { id: string; code: string; name: string; price: number }[]
  patients: { id: string; label: string; mrn: string }[]
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(enrollmentSchema, {
    defaultValues: {
      packageId: packages[0]?.id ?? "",
      patientId: patients[0]?.id ?? "",
      notes: "",
    },
  })
  const [packageId, setPackageId] = useField(fm, "packageId")
  const [patientId, setPatientId] = useField(fm, "patientId")
  const [notes, setNotes] = useField(fm, "notes")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <PackagePlus /> Sell a package
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Enrol a patient</DialogTitle>
          <DialogDescription>
            The bundle price is captured as a PACKAGE charge and expires after the package validity.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Package</Label>
            <Select value={packageId} onValueChange={setPackageId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {packages.map((pkg) => (
                  <SelectItem key={pkg.id} value={pkg.id}>
                    {pkg.code} · {pkg.name} · {formatCurrency(pkg.price, { currency, locale })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="packageId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Patient</Label>
            <Select value={patientId} onValueChange={setPatientId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a patient" />
              </SelectTrigger>
              <SelectContent>
                {patients.map((patient) => (
                  <SelectItem key={patient.id} value={patient.id}>
                    {patient.label} · {patient.mrn}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="patientId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Note (optional)</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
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
                const result = await enrollPackage({
                  packageId,
                  patientId,
                  notes: notes || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Enrolled")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <PackagePlus />}
            Enrol
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
