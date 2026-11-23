"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, PackagePlus, Pencil, Plus, SlidersHorizontal } from "lucide-react"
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
import { adjustStock, receiveBatch, upsertDrug } from "@/lib/actions/pharmacy"
import { DRUG_FORMS, DRUG_FORM_LABELS, DRUG_SCHEDULES, DRUG_SCHEDULE_LABELS, drugSchema, batchReceiptSchema, stockAdjustmentSchema } from "@/lib/validation/pharmacy"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"

export interface DrugRecord {
  id: string
  code: string
  name: string
  genericName: string | null
  form: string
  strength: string | null
  unit: string
  schedule: string
  isControlled: boolean
  gstRate: string
  hsnCode: string | null
  storage: string | null
  isActive: boolean
}

export function DrugDialog({ drug }: { drug?: DrugRecord }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(drugSchema, { defaultValues: {
    code: drug?.code ?? "",
    name: drug?.name ?? "",
    genericName: drug?.genericName ?? "",
    form: drug?.form ?? "TABLET",
    strength: drug?.strength ?? "",
    unit: drug?.unit ?? "tablet",
    schedule: drug?.schedule ?? "H",
    isControlled: drug?.isControlled ?? false,
    gstRate: drug?.gstRate ?? "12",
    hsnCode: drug?.hsnCode ?? "",
    storage: drug?.storage ?? "",
    isActive: drug?.isActive ?? true,
  } })
  const [form, setForm] = useFormValues(fm)

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {drug ? (
          <Button size="xs" variant="ghost">
            <Pencil /> Edit
          </Button>
        ) : (
          <Button size="sm">
            <Plus /> New drug
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{drug ? `Edit ${drug.name}` : "Add a drug to the formulary"}</DialogTitle>
          <DialogDescription>
            Schedule X drugs are marked controlled automatically and need a supervisor to dispense.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Code</Label>
            <Input
              value={form.code}
              onChange={(event) => set("code", event.target.value.toUpperCase())}
              disabled={Boolean(drug)}
              className="font-mono"
              placeholder="TAB-PCM-500"
            />
            <FieldError control={fm.control} name="code" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Brand / trade name</Label>
            <Input value={form.name} onChange={(event) => set("name", event.target.value)} />
            <FieldError control={fm.control} name="name" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Generic name</Label>
            <Input
              value={form.genericName}
              onChange={(event) => set("genericName", event.target.value)}
              placeholder="Paracetamol"
            />
            <FieldError control={fm.control} name="genericName" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Strength</Label>
            <Input
              value={form.strength}
              onChange={(event) => set("strength", event.target.value)}
              placeholder="500 mg"
            />
            <FieldError control={fm.control} name="strength" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Form</Label>
            <Select value={form.form} onValueChange={(value) => set("form", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DRUG_FORMS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {DRUG_FORM_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="form" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Stock unit</Label>
            <Input
              value={form.unit}
              onChange={(event) => set("unit", event.target.value)}
              placeholder="tablet"
            />
            <FieldError control={fm.control} name="unit" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Schedule</Label>
            <Select value={form.schedule} onValueChange={(value) => set("schedule", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DRUG_SCHEDULES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {DRUG_SCHEDULE_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="schedule" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">GST %</Label>
            <Input
              value={form.gstRate}
              onChange={(event) => set("gstRate", event.target.value)}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="gstRate" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">HSN code</Label>
            <Input
              value={form.hsnCode}
              onChange={(event) => set("hsnCode", event.target.value)}
              placeholder="30049099"
            />
            <FieldError control={fm.control} name="hsnCode" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Storage</Label>
            <Input
              value={form.storage}
              onChange={(event) => set("storage", event.target.value)}
              placeholder="Below 25°C"
            />
            <FieldError control={fm.control} name="storage" />
          </div>
        </div>

        <FormErrorSummary control={fm.control} names={["isControlled","isActive"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertDrug({
                  ...form,
                  genericName: form.genericName || null,
                  strength: form.strength || null,
                  hsnCode: form.hsnCode || null,
                  storage: form.storage || null,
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
            {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            Save drug
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ReceiveBatchButton({ drug }: { drug: { id: string; name: string } }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(batchReceiptSchema, { defaultValues: {
    batchNo: "",
    expiryDateISO: "",
    mrp: "",
    purchaseRate: "",
    quantity: "",
    location: "Pharmacy — main shelf",
    supplierName: "",
  } })
  const [form, setForm] = useFormValues(fm)

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function handleOpenChange(next: boolean) {
    if (next && !form.expiryDateISO) {
      setForm((current) => ({
        ...current,
        expiryDateISO: new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10),
      }))
    }
    setOpen(next)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="xs" variant="ghost" title="Receive stock">
          <PackagePlus /> Stock in
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Receive stock — {drug.name}</DialogTitle>
          <DialogDescription>
            Receiving an existing batch number tops that batch up; a new number opens a new batch.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Batch no.</Label>
            <Input
              value={form.batchNo}
              onChange={(event) => set("batchNo", event.target.value)}
              className="font-mono"
              placeholder="B1234A"
            />
            <FieldError control={fm.control} name="batchNo" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Expiry</Label>
            <Input
              type="date"
              value={form.expiryDateISO}
              onChange={(event) => set("expiryDateISO", event.target.value)}
            />
            <FieldError control={fm.control} name="expiryDateISO" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Quantity</Label>
            <Input
              value={form.quantity}
              onChange={(event) => set("quantity", event.target.value)}
              inputMode="numeric"
            />
            <FieldError control={fm.control} name="quantity" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">MRP per unit</Label>
            <Input
              value={form.mrp}
              onChange={(event) => set("mrp", event.target.value)}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="mrp" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Purchase rate</Label>
            <Input
              value={form.purchaseRate}
              onChange={(event) => set("purchaseRate", event.target.value)}
              inputMode="decimal"
            />
            <FieldError control={fm.control} name="purchaseRate" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Supplier</Label>
            <Input
              value={form.supplierName}
              onChange={(event) => set("supplierName", event.target.value)}
            />
            <FieldError control={fm.control} name="supplierName" />
          </div>
        </div>
        <FormErrorSummary control={fm.control} names={["location"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={
              isPending
            }
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await receiveBatch({
                  drugId: drug.id,
                  ...form,
                  purchaseRate: form.purchaseRate || form.mrp,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Stock received")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <PackagePlus />}
            Receive
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function AdjustStockButton({
  batchId,
  label,
  quantity,
}: {
  batchId: string
  label: string
  quantity: number
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(stockAdjustmentSchema, { defaultValues: { quantity: "", type: "ADJUSTMENT", notes: "" } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs" variant="ghost">
          <SlidersHorizontal /> Adjust
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Adjust stock — {label}</DialogTitle>
          <DialogDescription>
            {quantity} on hand. Use a negative number to write stock off (breakage, expiry) and a
            positive one to correct a count. Every change is in the ledger with your name.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Movement</Label>
            <Select value={form.type} onValueChange={(value) => setForm((c) => ({ ...c, type: value }))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ADJUSTMENT">Adjustment</SelectItem>
                <SelectItem value="DISPOSAL">Disposal / write-off</SelectItem>
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="type" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Quantity change</Label>
            <Input
              value={form.quantity}
              onChange={(event) => setForm((c) => ({ ...c, quantity: event.target.value }))}
              inputMode="numeric"
              placeholder="-5"
            />
            <FieldError control={fm.control} name="quantity" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Reason</Label>
            <Textarea
              rows={2}
              value={form.notes}
              onChange={(event) => setForm((c) => ({ ...c, notes: event.target.value }))}
              placeholder="Physical count correction"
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
                const result = await adjustStock({
                  batchId,
                  quantity: Number(form.quantity),
                  type: form.type as "ADJUSTMENT" | "DISPOSAL",
                  notes: form.notes,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Adjusted")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <SlidersHorizontal />}
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
