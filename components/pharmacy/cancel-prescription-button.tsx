"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Ban, Loader2 } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { cancelPrescription } from "@/lib/actions/pharmacy"

export function CancelPrescriptionButton({
  prescriptionId,
  prescriptionNo,
  partiallyDispensed,
}: {
  prescriptionId: string
  prescriptionNo: string
  partiallyDispensed: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="outline" className="text-destructive hover:text-destructive">
          <Ban /> Cancel prescription
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel {prescriptionNo}?</AlertDialogTitle>
          <AlertDialogDescription>
            {partiallyDispensed
              ? "Some lines have already been dispensed. Cancelling stops the remainder; dispensed stock must be handled as a pharmacy return."
              : "The prescription leaves the pharmacy worklist and can no longer be dispensed. The record stays on the patient chart."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep it</AlertDialogCancel>
          <AlertDialogAction
            disabled={isPending}
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={(event) => {
              event.preventDefault()
              startTransition(async () => {
                const result = await cancelPrescription({ prescriptionId })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(`${prescriptionNo} cancelled`)
                router.refresh()
              })
            }}
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Ban />} Cancel prescription
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
