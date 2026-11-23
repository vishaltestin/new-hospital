"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Ban,
  CheckCheck,
  Loader2,
  Save,
  Syringe,
  Trash2,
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
import { Textarea } from "@/components/ui/textarea"
import {
  ResultFlagBadge,
  SampleStatusBadge,
} from "@/components/diagnostics/status-badges"
import {
  cancelDiagnosticOrder,
  collectSample,
  saveLabResult,
  verifyLabResults,
} from "@/lib/actions/diagnostics"
import { formatReference } from "@/lib/diagnostics/results"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { DataGrid } from "@/components/data-grid"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { sampleCollectionSchema, cancelOrderSchema } from "@/lib/validation/diagnostics"

export interface ResultItem {
  id: string
  testCode: string
  testName: string
  category: string
  resultKind: string
  unit: string | null
  refLow: number | null
  refHigh: number | null
  refText: string | null
  value: number | null
  valueText: string | null
  flag: string | null
  status: string
  remarks: string | null
  resultedAt: Date | null
  verifiedAt: Date | null
  resultedBy: { name: string } | null
  verifiedBy: { name: string } | null
  alerts: { id: string }[]
}

/**
 * The bench. One row per analyte, entered as they come off the analyser; the
 * whole order is signed off at the bottom. Verified rows are read-only.
 */
export function ResultEntry({
  orderId,
  items,
  canResult,
  canVerify,
}: {
  orderId: string
  items: ResultItem[]
  canResult: boolean
  canVerify: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [draft, setDraft] = useState<
    Record<string, { value: string; text: string; remarks: string }>
  >(() =>
    Object.fromEntries(
      items.map((item) => [
        item.id,
        {
          value: item.value == null ? "" : String(item.value),
          text: item.valueText ?? "",
          remarks: item.remarks ?? "",
        },
      ])
    )
  )
  const [savingId, setSavingId] = useState<string | null>(null)

  const editable = items.filter(
    (item) => item.status !== "VERIFIED" && item.status !== "CANCELLED"
  )
  const resulted = items.filter((item) => item.status === "RESULTED")

  function update(
    itemId: string,
    field: "value" | "text" | "remarks",
    next: string
  ) {
    setDraft((current) => ({
      ...current,
      [itemId]: { ...current[itemId], [field]: next },
    }))
  }

  function save(item: ResultItem) {
    const entry = draft[item.id]
    setSavingId(item.id)
    startTransition(async () => {
      const result = await saveLabResult({
        itemId: item.id,
        value: item.resultKind === "NUMERIC" ? entry.value : null,
        valueText: item.resultKind === "NUMERIC" ? null : entry.text,
        remarks: entry.remarks.trim() || null,
      })
      setSavingId(null)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Result saved")
      router.refresh()
    })
  }

  function verify() {
    startTransition(async () => {
      const result = await verifyLabResults({
        orderId,
        results: resulted.map((item) => ({ itemId: item.id })),
      })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Verified")
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      <DataGrid
        columns={[
          { id: "test", header: "Test", wrap: true },
          { id: "reference", header: "Reference", wrap: true },
          { id: "result", header: "Result" },
          { id: "flag", header: "Flag" },
          { id: "entered", header: "Entered" },
          { id: "actions", header: "", align: "right", sortable: false },
        ]}
        rows={items.map((item) => {
          const entry = draft[item.id]
          const locked =
            item.status === "VERIFIED" || item.status === "CANCELLED"
          return {
            id: String(item.id),
            className: cn(locked && "bg-muted/30"),
            cells: {
              test: (
                <>
                  <p className="font-medium">{item.testName}</p>
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {item.testCode}
                  </p>
                </>
              ),
              reference: (
                <>
                  {formatReference({
                    refLow: item.refLow,
                    refHigh: item.refHigh,
                    refText: item.refText,
                  })}
                  {item.unit ? <span className="ml-1">{item.unit}</span> : null}
                </>
              ),
              result: (
                <>
                  {locked ? (
                    <span
                      className={cn(
                        "tabular-nums",
                        item.flag?.startsWith("CRITICAL") &&
                          "font-semibold text-destructive"
                      )}
                    >
                      {item.resultKind === "NUMERIC"
                        ? (item.value ?? "—")
                        : (item.valueText ?? "—")}
                    </span>
                  ) : item.resultKind === "NUMERIC" ? (
                    <Input
                      value={entry.value}
                      onChange={(event) =>
                        update(item.id, "value", event.target.value)
                      }
                      inputMode="decimal"
                      className="h-7 w-24 tabular-nums"
                      placeholder="—"
                      disabled={!canResult}
                    />
                  ) : (
                    <Input
                      value={entry.text}
                      onChange={(event) =>
                        update(item.id, "text", event.target.value)
                      }
                      className="h-7 w-48"
                      placeholder="Negative"
                      disabled={!canResult}
                    />
                  )}
                </>
              ),
              flag: (
                <>
                  <ResultFlagBadge flag={item.flag} />
                </>
              ),
              entered: (
                <>
                  {item.verifiedAt
                    ? `${formatDateTime(item.verifiedAt)} · ${item.verifiedBy?.name ?? "—"}`
                    : item.resultedAt
                      ? `${formatDateTime(item.resultedAt)} · ${item.resultedBy?.name ?? "—"}`
                      : "—"}
                </>
              ),
              actions: (
                <>
                  {!locked && canResult ? (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => save(item)}
                      disabled={isPending}
                    >
                      {savingId === item.id ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <Save />
                      )}
                      Save
                    </Button>
                  ) : null}
                </>
              ),
            },
          }
        })}
      />

      {items.some((item) => item.alerts.length > 0) ? (
        <p className="flex items-center gap-1.5 text-xs text-destructive">
          <AlertTriangle className="size-3.5" />A critical result on this order
          raised an alert. Acknowledge it below once the treating team has been
          informed.
        </p>
      ) : null}

      {canVerify && resulted.length > 0 ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-dashed p-2.5">
          <p className="text-xs text-muted-foreground">
            {resulted.length} result{resulted.length === 1 ? "" : "s"} ready for
            verification. Verification releases them to the chart and locks
            them.
          </p>
          <Button size="sm" onClick={verify} disabled={isPending}>
            {isPending ? <Loader2 className="animate-spin" /> : <CheckCheck />}
            Verify &amp; release
          </Button>
        </div>
      ) : null}

      {editable.length === 0 && resulted.length === 0 ? (
        <p className="text-center text-xs text-muted-foreground">
          Nothing left to enter on this order.
        </p>
      ) : null}

      <p className="text-[11px] text-muted-foreground">
        Blank rows mean the test has not been run yet. Results outside the
        reference range are flagged; results outside the critical limits raise
        an alert automatically.
      </p>
    </div>
  )
}

/** Collect or reject the specimen. */
export function SampleActions({
  orderId,
  sampleNo,
  status,
  specimen,
  canCollect,
}: {
  orderId: string
  sampleNo: string
  status: string
  specimen: string
  canCollect: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [rejectOpen, setRejectOpen] = useState(false)
  const fm = useZodForm(sampleCollectionSchema, {
    defaultValues: {
      rejectionReason: "",
    },
  })
  const [reason, setReason] = useField(fm, "rejectionReason")

  const collectible = status === "PENDING" || status === "COLLECTED"

  function collect() {
    startTransition(async () => {
      const result = await collectSample({ orderId })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Collected")
      router.refresh()
    })
  }

  const reject = fm.handleSubmit(() => {
    startTransition(async () => {
      const result = await collectSample({ orderId, rejectionReason: reason })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Sample rejected")
      setRejectOpen(false)
      setReason("")
      router.refresh()
    })
  })

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="font-mono text-[10px]">{sampleNo}</span>
      <SampleStatusBadge status={status} />
      <span className="text-muted-foreground capitalize">
        {specimen.toLowerCase()}
      </span>
      {canCollect && collectible ? (
        <>
          <Button
            size="xs"
            variant="outline"
            onClick={collect}
            disabled={isPending}
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Syringe />}
            Receive sample
          </Button>
          <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
            <DialogTrigger asChild>
              <Button size="xs" variant="ghost">
                <Ban /> Reject
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Reject sample {sampleNo}</DialogTitle>
                <DialogDescription>
                  The order returns to the ward for recollection. Give the
                  reason so the ward knows what went wrong.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label className="text-xs">Reason</Label>
                <Textarea
                  rows={3}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Haemolysed sample…"
                />
                <FieldError control={fm.control} name="rejectionReason" />
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setRejectOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  onClick={reject}
                  disabled={isPending}
                >
                  <Ban /> Reject sample
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
    </div>
  )
}

/** Cancel a diagnostic order with a mandatory reason. */
export function CancelOrderButton({ orderId }: { orderId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const fm = useZodForm(cancelOrderSchema, {
    defaultValues: {
      reason: "",
    },
  })
  const [reason, setReason] = useField(fm, "reason")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost">
          <Trash2 /> Cancel order
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel this order</DialogTitle>
          <DialogDescription>
            Verified work cannot be cancelled. Cancelling stops the sample and
            closes the request.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label className="text-xs">Reason</Label>
          <Textarea
            rows={3}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Duplicate request…"
          />
          <FieldError control={fm.control} name="reason" />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Keep order
          </Button>
          <Button
            variant="destructive"
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await cancelDiagnosticOrder({ orderId, reason })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Order cancelled")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Cancel order
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
