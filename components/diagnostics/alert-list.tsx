"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Loader2, ShieldCheck, Siren } from "lucide-react"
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
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { CriticalBadge } from "@/components/diagnostics/status-badges"
import { acknowledgeCriticalAlert } from "@/lib/actions/diagnostics"
import { formatRelative } from "@/lib/format"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { alertAckSchema } from "@/lib/validation/diagnostics"

export interface AlertRow {
  id: string
  message: string
  status: string
  raisedAt: Date
  acknowledgedAt?: Date | null
  acknowledgement?: string | null
  acknowledgedBy?: { name: string } | null
  patient: { id: string; mrn: string; firstName: string; lastName: string }
  order: { id: string; orderNo: string; type: string } | null
  study: { id: string; examName: string } | null
}

export function CriticalAlertList({
  alerts,
  canAcknowledge = true,
  emptyLabel = "No open critical results.",
}: {
  alerts: AlertRow[]
  canAcknowledge?: boolean
  emptyLabel?: string
}) {
  if (alerts.length === 0) {
    return <p className="py-3 text-xs text-muted-foreground">{emptyLabel}</p>
  }

  return (
    <div className="space-y-1.5">
      {alerts.map((alert) => (
        <AlertItem
          key={alert.id}
          alert={alert}
          canAcknowledge={canAcknowledge}
        />
      ))}
    </div>
  )
}

function AlertItem({
  alert,
  canAcknowledge,
}: {
  alert: AlertRow
  canAcknowledge: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const fm = useZodForm(alertAckSchema, {
    defaultValues: {
      acknowledgement: "",
    },
  })
  const [note, setNote] = useField(fm, "acknowledgement")

  const closed = alert.status === "CLOSED"
  const href = alert.study
    ? `/radiology/${alert.study.id}`
    : alert.order
      ? `/lab/${alert.order.id}`
      : null

  return (
    <div
      className={
        closed
          ? "rounded-md border p-2.5 text-xs"
          : "rounded-md border border-destructive/40 bg-destructive/5 p-2.5 text-xs"
      }
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <Siren className="size-3.5 text-destructive" />
        <span className="font-medium">
          {alert.patient.firstName} {alert.patient.lastName}
        </span>
        <span className="font-mono text-[10px] text-muted-foreground">
          {alert.patient.mrn}
        </span>
        {closed ? (
          <span className="text-[10px] text-muted-foreground">
            acknowledged by {alert.acknowledgedBy?.name ?? "—"}
          </span>
        ) : (
          <CriticalBadge label="Critical result" />
        )}
        <span className="ml-auto text-[10px] text-muted-foreground">
          {formatRelative(alert.raisedAt)}
        </span>
      </div>

      <p className="mt-1">{alert.message}</p>

      {closed ? (
        alert.acknowledgement ? (
          <p className="mt-1 text-muted-foreground italic">
            “{alert.acknowledgement}”
          </p>
        ) : null
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {href ? (
            <Button asChild size="xs" variant="outline">
              <Link href={href}>Open result</Link>
            </Button>
          ) : null}
          {canAcknowledge ? (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="xs">
                  <ShieldCheck /> Acknowledge
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>Acknowledge critical result</DialogTitle>
                  <DialogDescription>
                    Record who was informed and what was done. This closes the
                    alert and stays in the audit trail.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-1.5">
                  <Label className="text-xs">Action taken</Label>
                  <Textarea
                    rows={3}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="Informed the on-call physician; repeat potassium requested."
                  />
                  <FieldError control={fm.control} name="acknowledgement" />
                </div>
                <DialogFooter>
                  <Button variant="ghost" onClick={() => setOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    disabled={isPending}
                    onClick={fm.handleSubmit(() =>
                      startTransition(async () => {
                        const result = await acknowledgeCriticalAlert({
                          alertId: alert.id,
                          acknowledgement: note,
                        })
                        if (!result.ok) {
                          if (!applyServerErrors(fm, result)) toast.error(result.error)
                          return
                        }
                        toast.success(result.message ?? "Acknowledged")
                        setOpen(false)
                        setNote("")
                        router.refresh()
                      }))
                    }
                  >
                    {isPending ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <ShieldCheck />
                    )}
                    Acknowledge
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          ) : null}
        </div>
      )}
    </div>
  )
}
