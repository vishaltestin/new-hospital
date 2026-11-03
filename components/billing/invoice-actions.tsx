"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  BadgeCheck,
  BadgePercent,
  Ban,
  BanknoteArrowUp,
  CreditCard,
  Loader2,
  Plus,
  Receipt,
  ShieldPlus,
  Undo2,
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
  addInvoiceLine,
  applyAdvance,
  applyDiscount,
  createClaim,
  decideRefund,
  issueInvoice,
  recordPayment,
  requestRefund,
  voidInvoice,
} from "@/lib/actions/billing"
import { PAYMENT_METHODS, PAYMENT_METHOD_LABELS } from "@/lib/validation/billing"
import { formatCurrency } from "@/lib/format"

type Money = (value: number) => string

export function RecordPaymentButton({
  invoiceId,
  balance,
  currency,
  locale,
  disabled,
}: {
  invoiceId: string
  balance: number
  currency: string
  locale: string
  disabled?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [amount, setAmount] = useState(balance > 0 ? balance.toFixed(2) : "")
  const [method, setMethod] = useState("CASH")
  const [reference, setReference] = useState("")
  const [notes, setNotes] = useState("")

  const money: Money = (value) => formatCurrency(value, { currency, locale })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" disabled={disabled || balance <= 0}>
          <CreditCard /> Take payment
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record a payment</DialogTitle>
          <DialogDescription>
            {money(balance)} outstanding on this invoice. Anything left over belongs on an advance,
            not here.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Amount</Label>
            <Input
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              inputMode="decimal"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Method</Label>
              <Select value={method} onValueChange={setPaymentMethod}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.filter((value) => value !== "WAIVER" && value !== "INSURANCE").map(
                    (value) => (
                      <SelectItem key={value} value={value}>
                        {PAYMENT_METHOD_LABELS[value]}
                      </SelectItem>
                    )
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Reference</Label>
              <Input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="UPI ref / cheque no."
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Note (optional)</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Paid at the discharge counter"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || !amount || Number(amount) <= 0}
            onClick={() =>
              startTransition(async () => {
                const result = await recordPayment({
                  invoiceId,
                  amount,
                  method: method as never,
                  reference: reference || null,
                  notes: notes || null,
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Payment recorded")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <CreditCard />}
            Record {money(Number(amount) || 0)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  function setPaymentMethod(value: string) {
    setMethod(value)
  }
}

export function ApplyDiscountButton({
  invoiceId,
  gross,
  canApprove,
  currency,
  locale,
}: {
  invoiceId: string
  gross: number
  canApprove: boolean
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [type, setType] = useState("PERCENT")
  const [value, setValue] = useState("5")
  const [reason, setReason] = useState("")

  const amount =
    type === "PERCENT" ? (gross * Math.min(Number(value) || 0, 100)) / 100 : Number(value) || 0
  const needsApproval = amount >= 1000 || (gross > 0 && (amount / gross) * 100 > 10)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <BadgePercent /> Discount
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Apply a discount</DialogTitle>
          <DialogDescription>
            Discounts above 10% or {formatCurrency(1000, { currency, locale })} need an approver —
            the action refuses them without <code>billing:approve</code>.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Type</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PERCENT">Percentage</SelectItem>
                  <SelectItem value="AMOUNT">Amount</SelectItem>
                  <SelectItem value="NONE">Remove discount</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Value</Label>
              <Input
                value={value}
                onChange={(event) => setValue(event.target.value)}
                inputMode="decimal"
                disabled={type === "NONE"}
              />
            </div>
          </div>
          <p className="text-muted-foreground text-xs">
            Discount comes to{" "}
            <span className="font-medium">
              {formatCurrency(type === "NONE" ? 0 : amount, { currency, locale })}
            </span>
            {needsApproval && type !== "NONE" ? (
              <span className={canApprove ? "text-emerald-600" : "text-destructive"}>
                {" "}
                · {canApprove ? "you can approve this" : "needs an approver"}
              </span>
            ) : null}
          </p>
          <div className="space-y-1.5">
            <Label className="text-xs">Reason</Label>
            <Textarea
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Staff concession / package adjustment"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || reason.trim().length < 3}
            onClick={() =>
              startTransition(async () => {
                const result = await applyDiscount({
                  invoiceId,
                  type: type as never,
                  value: type === "NONE" ? 0 : value,
                  reason,
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Discount applied")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <BadgePercent />}
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ApplyAdvanceButton({
  invoiceId,
  balance,
  advances,
  currency,
  locale,
}: {
  invoiceId: string
  balance: number
  advances: { id: string; paymentNo: string; unappliedAmount: number; method: string }[]
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [paymentId, setPaymentId] = useState(advances[0]?.id ?? "")
  const [amount, setAmount] = useState(String(Math.min(balance, advances[0]?.unappliedAmount ?? 0)))

  if (advances.length === 0) return null

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <BanknoteArrowUp /> Apply advance
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Apply an advance</DialogTitle>
          <DialogDescription>
            Money already received from this patient, waiting on their account.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Advance</Label>
            <Select
              value={paymentId}
              onValueChange={(value) => {
                setPaymentId(value)
                const chosen = advances.find((row) => row.id === value)
                setAmount(String(Math.min(balance, chosen?.unappliedAmount ?? 0)))
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {advances.map((advance) => (
                  <SelectItem key={advance.id} value={advance.id}>
                    {advance.paymentNo} ·{" "}
                    {formatCurrency(advance.unappliedAmount, { currency, locale })} left
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Amount to apply</Label>
            <Input
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              inputMode="decimal"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || !amount}
            onClick={() =>
              startTransition(async () => {
                const result = await applyAdvance({ paymentId, invoiceId, amount })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Advance applied")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <BanknoteArrowUp />}
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function AddInvoiceLineButton({ invoiceId }: { invoiceId: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [form, setForm] = useState({
    description: "",
    quantity: "1",
    unitPrice: "",
    taxRate: "0",
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost">
          <Plus /> Add line
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a line to this invoice</DialogTitle>
          <DialogDescription>
            For things charged without a worklist entry. The totals are recomputed server-side.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Description</Label>
            <Input
              value={form.description}
              onChange={(event) => setForm((c) => ({ ...c, description: event.target.value }))}
              placeholder="Attendant meal / courier"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Quantity</Label>
            <Input
              value={form.quantity}
              onChange={(event) => setForm((c) => ({ ...c, quantity: event.target.value }))}
              inputMode="decimal"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Unit price</Label>
            <Input
              value={form.unitPrice}
              onChange={(event) => setForm((c) => ({ ...c, unitPrice: event.target.value }))}
              inputMode="decimal"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">GST %</Label>
            <Input
              value={form.taxRate}
              onChange={(event) => setForm((c) => ({ ...c, taxRate: event.target.value }))}
              inputMode="decimal"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || form.description.trim().length < 2 || !form.unitPrice}
            onClick={() =>
              startTransition(async () => {
                const result = await addInvoiceLine({ invoiceId, ...form })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Line added")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            Add line
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function IssueInvoiceButton({ invoiceId }: { invoiceId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  return (
    <Button
      size="sm"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await issueInvoice({ invoiceId })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          toast.success(result.message ?? "Invoice issued")
          router.refresh()
        })
      }
    >
      {isPending ? <Loader2 className="animate-spin" /> : <Receipt />}
      Issue invoice
    </Button>
  )
}

export function VoidInvoiceButton({
  invoiceId,
  canVoid,
}: {
  invoiceId: string
  canVoid: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [reason, setReason] = useState("")

  if (!canVoid) return null

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost">
          <Ban /> Void
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Void this invoice</DialogTitle>
          <DialogDescription>
            The invoice is cancelled and its charges become billable again. An invoice that has
            received money must be refunded first.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Raised against the wrong patient"
        />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={isPending || reason.trim().length < 5}
            onClick={() =>
              startTransition(async () => {
                const result = await voidInvoice({ invoiceId, reason })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Invoice voided")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Ban />}
            Void invoice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function RefundButton({
  paymentId,
  invoiceId,
  maxAmount,
  currency,
  locale,
}: {
  paymentId: string
  invoiceId: string
  maxAmount: number
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [amount, setAmount] = useState(maxAmount.toFixed(2))
  const [reason, setReason] = useState("")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs" variant="ghost">
          <Undo2 /> Refund
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Request a refund</DialogTitle>
          <DialogDescription>
            Up to {formatCurrency(maxAmount, { currency, locale })} on this payment. A refund needs
            approval before it is paid out.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Amount</Label>
            <Input
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              inputMode="decimal"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Reason</Label>
            <Textarea
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Patient cancelled the scan before it was done"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || reason.trim().length < 5 || !amount}
            onClick={() =>
              startTransition(async () => {
                const result = await requestRefund({ paymentId, invoiceId, amount, reason })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Refund requested")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Undo2 />}
            Request refund
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CreateClaimButton({
  invoiceId,
  balance,
  policies,
  currency,
  locale,
}: {
  invoiceId: string
  balance: number
  policies: { id: string; label: string }[]
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [policyId, setPolicyId] = useState(policies[0]?.id ?? "")
  const [preAuthNo, setPreAuthNo] = useState("")
  const [preAuthAmount, setPreAuthAmount] = useState("")
  const [claimed, setClaimed] = useState(balance.toFixed(2))

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={balance <= 0}>
          <ShieldPlus /> Insurance claim
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Raise an insurance claim</DialogTitle>
          <DialogDescription>
            Up to {formatCurrency(balance, { currency, locale })} on this invoice. Approving the
            claim moves that much of the balance to the insurer.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Policy</Label>
            <Select value={policyId} onValueChange={setPolicyId}>
              <SelectTrigger>
                <SelectValue placeholder="No policy on file" />
              </SelectTrigger>
              <SelectContent>
                {policies.map((policy) => (
                  <SelectItem key={policy.id} value={policy.id}>
                    {policy.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Pre-auth no.</Label>
              <Input
                value={preAuthNo}
                onChange={(event) => setPreAuthNo(event.target.value)}
                placeholder="PA-2026-11482"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Pre-auth amount</Label>
              <Input
                value={preAuthAmount}
                onChange={(event) => setPreAuthAmount(event.target.value)}
                inputMode="decimal"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Claimed amount</Label>
            <Input
              value={claimed}
              onChange={(event) => setClaimed(event.target.value)}
              inputMode="decimal"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || !claimed}
            onClick={() =>
              startTransition(async () => {
                const result = await createClaim({
                  invoiceId,
                  patientId: null,
                  policyId: policyId || null,
                  preAuthNo: preAuthNo || null,
                  preAuthAmount: preAuthAmount || 0,
                  claimedAmount: claimed,
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Claim created")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <ShieldPlus />}
            Create claim
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Approve, reject or pay out a refund request. Needs `billing:approve`. */
export function DecideRefundButtons({
  refundId,
  status,
  amount,
  currency,
  locale,
}: {
  refundId: string
  status: string
  amount: number
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const decide = (decision: "APPROVED" | "REJECTED" | "PROCESSED") =>
    startTransition(async () => {
      const result = await decideRefund({ refundId, decision })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Refund updated")
      router.refresh()
    })

  if (status === "PROCESSED" || status === "REJECTED") return null

  return (
    <div className="flex items-center gap-1">
      {status === "REQUESTED" ? (
        <>
          <Button size="xs" variant="outline" disabled={isPending} onClick={() => decide("APPROVED")}>
            {isPending ? <Loader2 className="animate-spin" /> : <BadgeCheck />} Approve
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={isPending}
            onClick={() => decide("REJECTED")}
          >
            <Ban /> Reject
          </Button>
        </>
      ) : (
        <Button size="xs" disabled={isPending} onClick={() => decide("PROCESSED")}>
          {isPending ? <Loader2 className="animate-spin" /> : <BanknoteArrowUp />} Pay out{" "}
          {formatCurrency(amount, { currency, locale })}
        </Button>
      )}
    </div>
  )
}
