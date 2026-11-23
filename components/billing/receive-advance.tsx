"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { BanknoteArrowDown, Loader2 } from "lucide-react"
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
import { FieldError } from "@/components/forms/field-error"
import { recordAdvance } from "@/lib/actions/billing"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { advanceSchema, PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/validation/billing"
import { cn } from "@/lib/utils"

const QUICK_AMOUNTS = [5000, 10000, 25000, 50000]

/**
 * Takes a deposit against a patient (typically at admission or before a
 * procedure). It sits as unapplied credit and is adjusted on the final bill.
 */
export function ReceiveAdvanceButton({
  patientId,
  patientName,
  suggestedAmount,
  context,
  size = "sm",
  variant = "outline",
  className,
}: {
  patientId: string
  patientName: string
  suggestedAmount?: number
  context?: string
  size?: "sm" | "xs" | "default"
  variant?: "outline" | "default" | "secondary" | "ghost"
  className?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const form = useZodForm(
    advanceSchema.refine(
      (value) => value.method === "CASH" || value.method === "WAIVER" || Boolean(value.reference?.trim()),
      { path: ["reference"], message: "Enter the transaction or cheque reference" }
    ),
    {
      defaultValues: {
        patientId,
        amount: suggestedAmount ? String(suggestedAmount) : "",
        method: "UPI" as string,
        reference: "",
        notes: context ?? "",
      },
      scope: "full",
    }
  )
  const [amount, setAmount] = useField(form, "amount")
  const [method, setMethod] = useField(form, "method")
  const [reference, setReference] = useField(form, "reference")
  const [notes, setNotes] = useField(form, "notes")

  const numeric = Number(amount)
  const valid = Number.isFinite(numeric) && numeric > 0
  const needsReference = method !== "CASH" && method !== "WAIVER"

  const submit = form.handleSubmit(() => {
    startTransition(async () => {
      const result = await recordAdvance({
        patientId,
        amount,
        method,
        reference: reference || null,
        notes: notes || null,
      })
      if (!result.ok) {
        if (!applyServerErrors(form, result)) toast.error(result.error)
        return
      }
      toast.success(`Advance ${result.data.paymentNo} received`, {
        description: "Held as credit and adjustable against any invoice for this patient.",
      })
      setOpen(false)
      form.reset()
      router.refresh()
    })
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size={size} variant={variant} className={className}>
          <BanknoteArrowDown /> Receive advance
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Receive advance deposit</DialogTitle>
          <DialogDescription>
            From {patientName}. The deposit stays as credit on their account until it is
            applied to an invoice or refunded.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Amount (₹)</Label>
            <Input
              value={amount}
              onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, ""))}
              inputMode="decimal"
              className="h-11 text-lg font-semibold tabular-nums"
              placeholder="0"
              autoFocus
              aria-invalid={Boolean(form.formState.errors.amount)}
            />
            <FieldError control={form.control} name="amount" />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {QUICK_AMOUNTS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAmount(String(value))}
                  className={cn(
                    "rounded-md border px-2 py-1 text-xs tabular-nums transition-colors hover:bg-muted",
                    numeric === value && "border-primary/50 bg-accent text-accent-foreground"
                  )}
                >
                  ₹{value.toLocaleString("en-IN")}
                </button>
              ))}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Method</Label>
              <Select value={method} onValueChange={setMethod}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.filter(
                    (value) => value !== "WAIVER" && value !== "INSURANCE"
                  ).map((value) => (
                    <SelectItem key={value} value={value}>
                      {PAYMENT_METHOD_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">
                Reference{needsReference ? "" : " (optional)"}
              </Label>
              <Input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder={method === "CHEQUE" ? "Cheque no." : "Txn / UTR ref"}
                aria-invalid={Boolean(form.formState.errors.reference)}
              />
              <FieldError control={form.control} name="reference" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Note</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Admission deposit"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button disabled={isPending} onClick={submit}>
            {isPending ? <Loader2 className="animate-spin" /> : <BanknoteArrowDown />}
            {valid ? `Receive ₹${numeric.toLocaleString("en-IN")}` : "Receive"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
