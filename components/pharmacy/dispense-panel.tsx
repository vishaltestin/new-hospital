"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { AlertTriangle, Loader2, PackageCheck, RotateCcw } from "lucide-react"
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
import { ExpiryBadge, ControlledBadge } from "@/components/pharmacy/status-badges"
import { dispensePrescription, returnDispense } from "@/lib/actions/pharmacy"
import { formatCurrency } from "@/lib/format"
import { cn } from "@/lib/utils"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { dispenseSchema, dispenseReturnSchema } from "@/lib/validation/pharmacy"

export interface DispenseLine {
  id: string
  drugName: string
  strength: string | null
  form: string
  dose: string
  route: string
  frequency: string
  durationDays: number
  quantity: number
  dispensedQuantity: number
  isControlled: boolean
  instructions: string | null
  unit: string
  totalStock: number
  batches: {
    id: string
    batchNo: string
    expiryDate: Date
    quantity: number
    mrp: number
    bucket: string
    daysToExpiry: number
    location: string | null
  }[]
  suggested: { batchId: string; batchNo: string; quantity: number; mrp: number }[]
  dispenseItems: {
    id: string
    quantity: number
    returnedQuantity: number
    batch: { batchNo: string; expiryDate: Date }
    dispense: { id: string; dispenseNo: string; dispensedAt: Date }
  }[]
}

/**
 * The counter. Each line shows what is prescribed, what the FEFO plan would take,
 * and lets the pharmacist override the batch. Batch stock is re-checked on the
 * server, so an out-of-date screen cannot dispense stock that is not there.
 */
export function DispensePanel({
  prescriptionId,
  lines,
  currency,
  locale,
  canDispense,
  canControlled,
  disabled,
  disabledReason,
}: {
  prescriptionId: string
  lines: DispenseLine[]
  currency: string
  locale: string
  canDispense: boolean
  canControlled: boolean
  disabled?: boolean
  disabledReason?: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const fm = useZodForm(dispenseSchema, {
    defaultValues: {
      notes: "",
    },
  })
  const [notes, setNotes] = useField(fm, "notes")

  const outstanding = lines.filter((line) => line.dispensedQuantity < line.quantity)
  const [selection, setSelection] = useState<Record<string, { batchId: string; quantity: string }>>(
    () =>
      Object.fromEntries(
        outstanding.map((line) => [
          line.id,
          {
            batchId: line.suggested[0]?.batchId ?? line.batches[0]?.id ?? "",
            quantity: String(line.quantity - line.dispensedQuantity),
          },
        ])
      )
  )

  const total = useMemo(
    () =>
      outstanding.reduce((sum, line) => {
        const chosen = selection[line.id]
        const batch = line.batches.find((candidate) => candidate.id === chosen?.batchId)
        const quantity = Number(chosen?.quantity ?? 0)
        return sum + (batch && Number.isFinite(quantity) ? batch.mrp * quantity : 0)
      }, 0),
    [outstanding, selection]
  )

  const blocked = outstanding.some(
    (line) => (line.isControlled && !canControlled) || line.totalStock === 0
  )

  const submit = fm.handleSubmit(() => {
    const allocations = outstanding
      .map((line) => {
        const chosen = selection[line.id]
        return {
          prescriptionItemId: line.id,
          batchId: chosen?.batchId ?? "",
          quantity: Number(chosen?.quantity ?? 0),
        }
      })
      .filter((allocation) => allocation.batchId && allocation.quantity > 0)

    startTransition(async () => {
      const result = await dispensePrescription({
        prescriptionId,
        allocations,
        notes: notes.trim() || null,
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Dispensed")
      setOpen(false)
      setNotes("")
      router.refresh()
    })
  })

  return (
    <>
      <div className="space-y-2">
        {lines.map((line) => {
          const remaining = line.quantity - line.dispensedQuantity
          const shortStock = line.totalStock < remaining
          return (
            <div key={line.id} className="rounded-md border p-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium">{line.drugName}</span>
                <span className="text-muted-foreground">{line.strength}</span>
                {line.isControlled ? <ControlledBadge /> : null}
                <span className="text-muted-foreground">
                  {line.dose} · {line.route} · {line.frequency} · {line.durationDays}d
                </span>
                <span className="ml-auto tabular-nums">
                  {line.dispensedQuantity}/{line.quantity} {line.unit}
                </span>
              </div>

              {line.instructions ? (
                <p className="text-muted-foreground mt-0.5 italic">{line.instructions}</p>
              ) : null}

              <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                <span>In stock {line.totalStock}</span>
                {line.batches.slice(0, 2).map((batch) => (
                  <span key={batch.id} className="flex items-center gap-1">
                    <span className="font-mono">{batch.batchNo}</span>
                    <ExpiryBadge bucket={batch.bucket} days={batch.daysToExpiry} />
                    <span className="tabular-nums">{batch.quantity}</span>
                  </span>
                ))}
                {shortStock && remaining > 0 ? (
                  <span className="text-destructive flex items-center gap-1">
                    <AlertTriangle className="size-3" /> short by {remaining - line.totalStock}
                  </span>
                ) : null}
              </div>

              {line.dispenseItems.length > 0 ? (
                <div className="text-muted-foreground mt-1 space-y-0.5 text-[11px]">
                  {line.dispenseItems.map((item) => (
                    <p key={item.id}>
                      Dispensed {item.quantity - item.returnedQuantity} of {item.quantity} from{" "}
                      <span className="font-mono">{item.batch.batchNo}</span> on{" "}
                      {item.dispense.dispenseNo}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>

      {outstanding.length > 0 && canDispense ? (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="mt-2" disabled={disabled} title={disabledReason}>
              <PackageCheck /> Dispense {outstanding.length} line
              {outstanding.length === 1 ? "" : "s"}
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>Dispense to the patient</DialogTitle>
              <DialogDescription>
                Batches are offered first-expiry-first-out. Change the batch only when the shelf
                says so — stock is re-checked before anything is written.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
              {outstanding.map((line) => {
                const chosen = selection[line.id]
                const batch = line.batches.find((candidate) => candidate.id === chosen?.batchId)
                const quantity = Number(chosen?.quantity ?? 0)
                return (
                  <div key={line.id} className="rounded-md border p-2.5">
                    <div className="mb-1.5 flex items-center gap-1.5 text-xs">
                      <span className="font-medium">{line.drugName}</span>
                      <span className="text-muted-foreground">{line.strength}</span>
                      {line.isControlled ? <ControlledBadge /> : null}
                      <span className="text-muted-foreground ml-auto">
                        {line.quantity - line.dispensedQuantity} remaining
                      </span>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-[1fr_100px_90px]">
                      <Select
                        value={chosen?.batchId ?? ""}
                        onValueChange={(value) =>
                          setSelection((current) => ({
                            ...current,
                            [line.id]: { ...current[line.id], batchId: value },
                          }))
                        }
                      >
                        <SelectTrigger className="h-8 text-xs">
                          <SelectValue placeholder="Choose a batch" />
                        </SelectTrigger>
                        <SelectContent>
                          {line.batches.map((candidate) => (
                            <SelectItem key={candidate.id} value={candidate.id}>
                              {candidate.batchNo} · {candidate.quantity} left · exp{" "}
                              {candidate.daysToExpiry}d
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        value={chosen?.quantity ?? ""}
                        onChange={(event) =>
                          setSelection((current) => ({
                            ...current,
                            [line.id]: { ...current[line.id], quantity: event.target.value },
                          }))
                        }
                        inputMode="numeric"
                        className="h-8 text-xs"
                      />
                      <span className="text-muted-foreground self-center text-[11px] tabular-nums">
                        {batch
                          ? formatCurrency(batch.mrp * quantity, { currency, locale })
                          : "—"}
                      </span>
                    </div>
                  </div>
                )
              })}

              <div className="space-y-1.5">
                <Label className="text-xs">Note (optional)</Label>
                <Textarea
                  rows={2}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Counselled on completing the course"
                />
                <FieldError control={fm.control} name="notes" />
              </div>

              <p className={cn("text-xs", blocked ? "text-destructive" : "text-muted-foreground")}>
                Total {formatCurrency(total, { currency, locale })}
                {blocked
                  ? " · some lines cannot be dispensed by you (controlled drug or no stock)"
                  : ""}
              </p>
            </div>

            <DialogFooter>
              <Button variant="ghost" onClick={() => setOpen(false)} disabled={isPending}>
                Cancel
              </Button>
              <Button onClick={submit} disabled={isPending || blocked}>
                {isPending ? <Loader2 className="animate-spin" /> : <PackageCheck />}
                Dispense
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  )
}

/** Return issued stock to the shelf. */
export function ReturnDispenseButton({
  dispenseId,
  items,
  canReturn,
}: {
  dispenseId: string
  items: {
    id: string
    label: string
    quantity: number
    returnedQuantity: number
    batchNo: string
  }[]
  canReturn: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const fm = useZodForm(dispenseReturnSchema, {
    defaultValues: {
      reason: "",
    },
  })
  const [reason, setReason] = useField(fm, "reason")
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      items
        .filter((item) => item.quantity > item.returnedQuantity)
        .map((item) => [item.id, String(item.quantity - item.returnedQuantity)])
    )
  )

  if (!canReturn) return null
  const returnable = items.filter((item) => item.quantity > item.returnedQuantity)
  if (returnable.length === 0) return null

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs" variant="ghost">
          <RotateCcw /> Return
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Return stock</DialogTitle>
          <DialogDescription>
            Returned units go back into their original batch and the prescription reopens.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {returnable.map((item) => (
            <div key={item.id} className="flex items-center gap-2 text-xs">
              <span className="flex-1">
                {item.label} <span className="text-muted-foreground font-mono">{item.batchNo}</span>
              </span>
              <Input
                value={quantities[item.id] ?? ""}
                onChange={(event) =>
                  setQuantities((current) => ({ ...current, [item.id]: event.target.value }))
                }
                inputMode="numeric"
                className="h-7 w-20 text-xs"
              />
              <span className="text-muted-foreground text-[10px]">
                of {item.quantity - item.returnedQuantity}
              </span>
            </div>
          ))}
          <div className="space-y-1.5">
            <Label className="text-xs">Reason</Label>
            <Textarea
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Patient discharged, medication discontinued"
            />
            <FieldError control={fm.control} name="reason" />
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
                const result = await returnDispense({
                  dispenseId,
                  reason,
                  items: returnable
                    .map((item) => ({
                      dispenseItemId: item.id,
                      quantity: Number(quantities[item.id] ?? 0),
                    }))
                    .filter((item) => item.quantity > 0),
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Returned")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <RotateCcw />}
            Return to stock
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
