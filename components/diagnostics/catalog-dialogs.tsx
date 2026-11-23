"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Pencil, Plus } from "lucide-react"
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
import { upsertLabTest, upsertRadiologyExam } from "@/lib/actions/diagnostics"
import { LAB_CATEGORY_LABELS, MODALITY_LABELS, SPECIMEN_LABELS, labTestSchema, radiologyExamSchema } from "@/lib/validation/diagnostics"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"

export interface LabTestRecord {
  code: string
  name: string
  category: string
  specimen: string
  resultKind: string
  unit: string | null
  refLow: string | null
  refHigh: string | null
  refText: string | null
  criticalLow: string | null
  criticalHigh: string | null
  price: string
  tatHours: number
  isActive: boolean
}

export function LabTestDialog({ test }: { test?: LabTestRecord }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(labTestSchema, { defaultValues: {
    code: test?.code ?? "",
    name: test?.name ?? "",
    category: test?.category ?? "BIOCHEMISTRY",
    specimen: test?.specimen ?? "SERUM",
    resultKind: test?.resultKind ?? "NUMERIC",
    unit: test?.unit ?? "",
    refLow: test?.refLow ?? "",
    refHigh: test?.refHigh ?? "",
    refText: test?.refText ?? "",
    criticalLow: test?.criticalLow ?? "",
    criticalHigh: test?.criticalHigh ?? "",
    price: test?.price ?? "0",
    tatHours: String(test?.tatHours ?? 24),
    isActive: test?.isActive ?? true,
  } })
  const [form, setForm] = useFormValues(fm)

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const submit = fm.handleSubmit(() => {
    startTransition(async () => {
      const result = await upsertLabTest({
        ...form,
        refLow: form.refLow === "" ? null : form.refLow,
        refHigh: form.refHigh === "" ? null : form.refHigh,
        criticalLow: form.criticalLow === "" ? null : form.criticalLow,
        criticalHigh: form.criticalHigh === "" ? null : form.criticalHigh,
        refText: form.refText || null,
        unit: form.unit || null,
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Saved")
      setOpen(false)
      router.refresh()
    })
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {test ? (
          <Button size="xs" variant="ghost">
            <Pencil /> Edit
          </Button>
        ) : (
          <Button size="sm">
            <Plus /> New test
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {test ? `Edit ${test.name}` : "Add a laboratory test"}
          </DialogTitle>
          <DialogDescription>
            Reference and critical ranges drive the flags and alerts the bench
            sees. Editing a test never changes results already issued.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Code</Label>
            <Input
              value={form.code}
              onChange={(event) =>
                set("code", event.target.value.toUpperCase())
              }
              disabled={Boolean(test)}
              placeholder="HB"
              className="font-mono"
            />
            <FieldError control={fm.control} name="code" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input
              value={form.name}
              onChange={(event) => set("name", event.target.value)}
              placeholder="Haemoglobin"
            />
            <FieldError control={fm.control} name="name" />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Category</Label>
            <Select
              value={form.category}
              onValueChange={(value) => set("category", value)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(LAB_CATEGORY_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="category" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Specimen</Label>
            <Select
              value={form.specimen}
              onValueChange={(value) => set("specimen", value)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(SPECIMEN_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="specimen" />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Result type</Label>
            <Select
              value={form.resultKind}
              onValueChange={(value) => set("resultKind", value)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NUMERIC">Numeric (range-checked)</SelectItem>
                <SelectItem value="TEXT">Text (culture, smear)</SelectItem>
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="resultKind" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Unit</Label>
            <Input
              value={form.unit}
              onChange={(event) => set("unit", event.target.value)}
              placeholder="g/dL"
            />
            <FieldError control={fm.control} name="unit" />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Reference low</Label>
            <Input
              value={form.refLow}
              onChange={(event) => set("refLow", event.target.value)}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="refLow" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Reference high</Label>
            <Input
              value={form.refHigh}
              onChange={(event) => set("refHigh", event.target.value)}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="refHigh" />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Critical low</Label>
            <Input
              value={form.criticalLow}
              onChange={(event) => set("criticalLow", event.target.value)}
              inputMode="decimal"
              placeholder="raises an alert"
            />
            <FieldError control={fm.control} name="criticalLow" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Critical high</Label>
            <Input
              value={form.criticalHigh}
              onChange={(event) => set("criticalHigh", event.target.value)}
              inputMode="decimal"
              placeholder="raises an alert"
            />
            <FieldError control={fm.control} name="criticalHigh" />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Price</Label>
            <Input
              value={form.price}
              onChange={(event) => set("price", event.target.value)}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="price" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Turnaround (hours)</Label>
            <Input
              value={form.tatHours}
              onChange={(event) => set("tatHours", event.target.value)}
              inputMode="numeric"
            />
            <FieldError control={fm.control} name="tatHours" />
          </div>
        </div>

        <FormErrorSummary control={fm.control} names={["refText","isActive"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={isPending}>
            {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            Save test
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export interface ImagingExamRecord {
  code: string
  name: string
  modality: string
  bodyPart: string | null
  preparation: string | null
  price: string
  tatHours: number
  isActive: boolean
}

export function ImagingExamDialog({ exam }: { exam?: ImagingExamRecord }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(radiologyExamSchema, { defaultValues: {
    code: exam?.code ?? "",
    name: exam?.name ?? "",
    modality: exam?.modality ?? "X_RAY",
    bodyPart: exam?.bodyPart ?? "",
    preparation: exam?.preparation ?? "",
    price: exam?.price ?? "0",
    tatHours: String(exam?.tatHours ?? 4),
    isActive: exam?.isActive ?? true,
  } })
  const [form, setForm] = useFormValues(fm)

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const submit = fm.handleSubmit(() => {
    startTransition(async () => {
      const result = await upsertRadiologyExam({
        ...form,
        bodyPart: form.bodyPart || null,
        preparation: form.preparation || null,
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Saved")
      setOpen(false)
      router.refresh()
    })
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {exam ? (
          <Button size="xs" variant="ghost">
            <Pencil /> Edit
          </Button>
        ) : (
          <Button size="sm">
            <Plus /> New study
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {exam ? `Edit ${exam.name}` : "Add an imaging study"}
          </DialogTitle>
          <DialogDescription>
            Preparation instructions are shown to whoever schedules the study.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Code</Label>
            <Input
              value={form.code}
              onChange={(event) =>
                set("code", event.target.value.toUpperCase())
              }
              disabled={Boolean(exam)}
              className="font-mono"
              placeholder="XR_CHEST_PA"
            />
            <FieldError control={fm.control} name="code" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input
              value={form.name}
              onChange={(event) => set("name", event.target.value)}
              placeholder="Chest X-ray (PA view)"
            />
            <FieldError control={fm.control} name="name" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Modality</Label>
            <Select
              value={form.modality}
              onValueChange={(value) => set("modality", value)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(MODALITY_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="modality" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Body part</Label>
            <Input
              value={form.bodyPart}
              onChange={(event) => set("bodyPart", event.target.value)}
              placeholder="Chest"
            />
            <FieldError control={fm.control} name="bodyPart" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Price</Label>
            <Input
              value={form.price}
              onChange={(event) => set("price", event.target.value)}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="price" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Turnaround (hours)</Label>
            <Input
              value={form.tatHours}
              onChange={(event) => set("tatHours", event.target.value)}
              inputMode="numeric"
            />
            <FieldError control={fm.control} name="tatHours" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Preparation</Label>
            <Input
              value={form.preparation}
              onChange={(event) => set("preparation", event.target.value)}
              placeholder="Fast 4 hours, remove metal objects"
            />
            <FieldError control={fm.control} name="preparation" />
          </div>
        </div>

        <FormErrorSummary control={fm.control} names={["isActive"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={isPending}>
            {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            Save study
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
