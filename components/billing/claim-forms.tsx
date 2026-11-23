"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CheckCheck, Loader2, ShieldPlus } from "lucide-react"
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
import { decideClaim, upsertPolicy } from "@/lib/actions/billing"
import { formatCurrency } from "@/lib/format"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useField, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"
import { claimDecisionSchema, policySchema } from "@/lib/validation/billing"

export function DecideClaimButton({
  claimId,
  claimedAmount,
  status,
  canApprove,
  currency,
  locale,
}: {
  claimId: string
  claimedAmount: number
  status: string
  canApprove: boolean
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [decision, setDecision] = useState("APPROVED")
  const fm = useZodForm(claimDecisionSchema, {
    defaultValues: {
      approvedAmount: claimedAmount.toFixed(2),
      tdsAmount: "0",
      settledAmount: "",
    },
  })
  const [approvedAmount, setApprovedAmount] = useField(fm, "approvedAmount")
  const [tdsAmount, setTdsAmount] = useField(fm, "tdsAmount")
  const [settledAmount, setSettledAmount] = useField(fm, "settledAmount")
  const [remarks, setRemarks] = useState("")

  const decided = status === "APPROVED" || status === "PARTIALLY_APPROVED" || status === "SETTLED"

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={status === "SETTLED"}>
          <ShieldPlus /> {decided ? "Record settlement" : "Record decision"}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{decided ? "Settlement from the insurer" : "Insurer decision"}</DialogTitle>
          <DialogDescription>
            Claimed {formatCurrency(claimedAmount, { currency, locale })}. The approved amount moves
            from the patient&apos;s balance to the insurer.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!decided ? (
            <>
              <div className="space-y-1.5">
                <Label className="text-xs">Decision</Label>
                <Select value={decision} onValueChange={setDecision}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="APPROVED">Approved in full</SelectItem>
                    <SelectItem value="PARTIALLY_APPROVED">Partially approved</SelectItem>
                    <SelectItem value="REJECTED">Rejected</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {decision !== "REJECTED" ? (
                <div className="space-y-1.5">
                  <Label className="text-xs">Approved amount</Label>
                  <Input
                    value={approvedAmount}
                    onChange={(event) => setApprovedAmount(event.target.value)}
                    inputMode="decimal"
                  />
                  <FieldError control={fm.control} name="approvedAmount" />
                  <p className="text-muted-foreground text-[10px]">
                    Leave as-is to apply the policy co-pay split.
                  </p>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Settled amount</Label>
                  <Input
                    value={settledAmount}
                    onChange={(event) => setSettledAmount(event.target.value)}
                    placeholder={approvedAmount}
                    inputMode="decimal"
                  />
                  <FieldError control={fm.control} name="settledAmount" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">TDS withheld</Label>
                  <Input
                    value={tdsAmount}
                    onChange={(event) => setTdsAmount(event.target.value)}
                    inputMode="decimal"
                  />
                  <FieldError control={fm.control} name="tdsAmount" />
                </div>
              </div>
            </>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs">Remarks</Label>
            <Textarea
              rows={2}
              value={remarks}
              onChange={(event) => setRemarks(event.target.value)}
              placeholder="Approval letter PA/2026/8841 · deduction for non-payable consumables"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={
              isPending ||
              (!decided && canApprove && decision === "REJECTED" && remarks.trim().length < 5)
            }
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await decideClaim({
                  claimId,
                  status: decided ? "SETTLED" : (decision as never),
                  approvedAmount: decided ? undefined : approvedAmount,
                  settledAmount: decided && settledAmount ? settledAmount : undefined,
                  tdsAmount: decided ? tdsAmount : undefined,
                  notes: remarks || null,
                  rejectionReason: decision === "REJECTED" ? remarks || null : null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Claim updated")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <CheckCheck />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PolicyDialog({
  patientId,
  currency,
  locale,
}: {
  patientId: string
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(policySchema, { defaultValues: {
    policyNo: "",
    insurerName: "",
    tpaName: "",
    sumInsured: "500000",
    copayPercent: "20",
    validFromISO: "",
    validToISO: "",
    memberId: "",
  } })
  const [form, setForm] = useFormValues(fm)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          Add policy
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a policy</DialogTitle>
          <DialogDescription>
            The sum insured and co-pay split drive what the insurer is expected to pay.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["policyNo", "Policy number"],
              ["insurerName", "Insurer"],
              ["tpaName", "TPA"],
              ["memberId", "Member id"],
              ["sumInsured", "Sum insured"],
              ["copayPercent", "Co-pay %"],
              ["validFromISO", "Valid from (YYYY-MM-DD)"],
              ["validToISO", "Valid to (YYYY-MM-DD)"],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="space-y-1.5">
              <Label className="text-xs">{label}</Label>
              <Input
                value={form[key]}
                onChange={(event) => setForm((c) => ({ ...c, [key]: event.target.value }))}
              />
            </div>
          ))}
        </div>
        <FormErrorSummary control={fm.control} names={["policyNo","insurerName","tpaName","sumInsured","copayPercent","validFromISO","validToISO","memberId"]} />
        <DialogFooter>
          <p className="text-muted-foreground mr-auto text-[11px]">
            Sum insured {formatCurrency(Number(form.sumInsured) || 0, { currency, locale })}
          </p>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={
              isPending
            }
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertPolicy({
                  patientId,
                  policyNo: form.policyNo,
                  insurerName: form.insurerName,
                  tpaName: form.tpaName || null,
                  memberId: form.memberId || null,
                  sumInsured: form.sumInsured,
                  copayPercent: form.copayPercent,
                  validFromISO: form.validFromISO,
                  validToISO: form.validToISO,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Policy saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : null}
            Save policy
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
