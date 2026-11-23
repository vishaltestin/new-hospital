"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeftRight, Loader2, LogOut } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { dischargePatient, transferBed } from "@/lib/actions/ipd"
import { DISCHARGE_TYPES, DISCHARGE_TYPE_LABELS, dischargePatientSchema } from "@/lib/validation/clinical"
import { cn } from "@/lib/utils"
import type { AllocatableWard } from "@/components/ipd/admit-form"
import { FieldError } from "@/components/forms/field-error"
import { useField, useZodForm } from "@/lib/forms/use-zod-form"

export function AdmissionActions({
  admissionId,
  status,
  currentBedId,
  wards,
  canTransfer,
  canDischarge,
}: {
  admissionId: string
  status: string
  currentBedId: string | null
  wards: AllocatableWard[]
  canTransfer: boolean
  canDischarge: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [transferOpen, setTransferOpen] = useState(false)
  const [dischargeOpen, setDischargeOpen] = useState(false)

  const [wardId, setWardId] = useState("")
  const [bedId, setBedId] = useState("")
  const [transferReason, setTransferReason] = useState("")

  const fm = useZodForm(dischargePatientSchema, {
    defaultValues: {
      dischargeType: "ROUTINE" as "ROUTINE" | "LAMA" | "TRANSFER_OUT" | "DEATH" | "ABSCONDED",
      dischargeSummary: "",
      followUpDateISO: "",
    },
  })
  const [dischargeType, setDischargeType] = useField(fm, "dischargeType")
  const [summary, setSummary] = useField(fm, "dischargeSummary")
  const [followUp, setFollowUp] = useField(fm, "followUpDateISO")

  const ward = wards.find((entry) => entry.id === wardId)
  const admitted = status === "ADMITTED"

  function run(
    action: () => Promise<{ ok: boolean; message?: string; error?: string }>,
    onOk?: () => void
  ) {
    startTransition(async () => {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Done")
      onOk?.()
      router.refresh()
    })
  }

  if (!admitted) return null

  return (
    <div className="flex flex-wrap gap-2">
      {canTransfer ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setTransferOpen(true)}
        >
          <ArrowLeftRight /> Transfer bed
        </Button>
      ) : null}
      {canDischarge ? (
        <Button size="sm" onClick={() => setDischargeOpen(true)}>
          <LogOut /> Discharge
        </Button>
      ) : null}

      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Transfer to another bed</DialogTitle>
            <DialogDescription>
              The current bed is released for cleaning and the move is written
              to the occupancy history.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-2">
              <Label>Ward</Label>
              <Select
                value={wardId}
                onValueChange={(value) => {
                  setWardId(value)
                  setBedId("")
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose a ward" />
                </SelectTrigger>
                <SelectContent>
                  {wards.map((entry) => (
                    <SelectItem key={entry.id} value={entry.id}>
                      {entry.name} — {entry.beds.length} free
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {ward ? (
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
                {ward.beds.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    disabled={entry.id === currentBedId}
                    onClick={() => setBedId(entry.id)}
                    className={cn(
                      "rounded-md border px-2 py-1.5 text-xs tabular-nums",
                      bedId === entry.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "hover:border-foreground/30 hover:bg-muted/60",
                      entry.id === currentBedId && "opacity-40"
                    )}
                  >
                    {entry.code}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="space-y-2">
              <Label>Reason</Label>
              <Input
                value={transferReason}
                onChange={(event) => setTransferReason(event.target.value)}
                placeholder="Stepping down from ICU"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={isPending || !bedId}
              onClick={() =>
                run(
                  () =>
                    transferBed({
                      admissionId,
                      bedId,
                      reason: transferReason,
                    }),
                  () => setTransferOpen(false)
                )
              }
            >
              {isPending ? (
                <Loader2 className="animate-spin" />
              ) : (
                <ArrowLeftRight />
              )}
              Transfer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dischargeOpen} onOpenChange={setDischargeOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Discharge patient</DialogTitle>
            <DialogDescription>
              The summary is signed into the chart, the bed is released for
              cleaning and the admission is closed. Unsigned notes block
              discharge.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-2">
              <Label>Discharge type</Label>
              <Select
                value={dischargeType}
                onValueChange={(value) =>
                  setDischargeType(value as typeof dischargeType)
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DISCHARGE_TYPES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {DISCHARGE_TYPE_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="dischargeType" />
            </div>

            <div className="space-y-2">
              <Label>Discharge summary *</Label>
              <Textarea
                rows={6}
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                placeholder="Diagnosis, hospital course, treatment given, condition at discharge, medication and follow-up advice."
                className="text-xs"
              />
              <FieldError control={fm.control} name="dischargeSummary" />
            </div>

            <div className="space-y-2">
              <Label>Follow-up date</Label>
              <Input
                type="date"
                value={followUp}
                onChange={(event) => setFollowUp(event.target.value)}
              />
              <FieldError control={fm.control} name="followUpDateISO" />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDischargeOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={isPending}
              onClick={fm.handleSubmit(() =>
                run(
                  () =>
                    dischargePatient({
                      admissionId,
                      dischargeType,
                      dischargeSummary: summary,
                      followUpDateISO: followUp,
                    }),
                  () => setDischargeOpen(false)
                ))
              }
            >
              {isPending ? <Loader2 className="animate-spin" /> : <LogOut />}
              Discharge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
