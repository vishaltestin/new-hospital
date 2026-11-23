"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Archive, ArchiveRestore, Loader2 } from "lucide-react"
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
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { archivePatient, restorePatient } from "@/lib/actions/patients"

export function ArchivePatientButton({
  patientId,
  patientName,
  archived,
}: {
  patientId: string
  patientName: string
  archived: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [isPending, startTransition] = useTransition()

  if (archived) {
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            const result = await restorePatient({ id: patientId })
            if (!result.ok) return void toast.error(result.error)
            toast.success(result.message ?? "Record restored")
            router.refresh()
          })
        }
      >
        {isPending ? <Loader2 className="animate-spin" /> : <ArchiveRestore />} Restore record
      </Button>
    )
  }

  return (
    <>
      <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setOpen(true)}>
        <Archive /> Archive
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Archive {patientName}?</DialogTitle>
            <DialogDescription>
              The record leaves patient lists, search and booking. Clinical history and invoices are
              kept as a legal record and the archive can be reversed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="archive-reason" className="text-xs">
              Reason (recorded on the chart)
            </Label>
            <Textarea
              id="archive-reason"
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="e.g. Duplicate registration of UH-2026-00012"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Keep record
            </Button>
            <Button
              variant="destructive"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  const result = await archivePatient({ id: patientId, reason })
                  if (!result.ok) return void toast.error(result.error)
                  toast.success(result.message ?? "Record archived")
                  setOpen(false)
                  router.push("/patients")
                  router.refresh()
                })
              }
            >
              {isPending ? <Loader2 className="animate-spin" /> : <Archive />} Archive record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
