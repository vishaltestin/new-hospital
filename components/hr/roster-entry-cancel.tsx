"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, X } from "lucide-react"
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
import { cancelRosterEntry } from "@/lib/actions/hr"

/** Takes one person off one day's duty, after a confirmation. */
export function CancelRosterEntryButton({
  entryId,
  label,
}: {
  entryId: string
  /** e.g. "Nurse Kavya · Night shift, Fri 20 Nov" */
  label: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          size="icon-xs"
          variant="ghost"
          className="text-muted-foreground hover:text-destructive -mr-1 shrink-0"
          aria-label={`Cancel duty: ${label}`}
          disabled={isPending}
        >
          {isPending ? <Loader2 className="animate-spin" /> : <X />}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancel this duty?</AlertDialogTitle>
          <AlertDialogDescription>
            {label}. The slot will show as uncovered until someone else is rostered.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep</AlertDialogCancel>
          <AlertDialogAction
            onClick={() =>
              startTransition(async () => {
                const result = await cancelRosterEntry({ id: entryId })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Duty cancelled")
                router.refresh()
              })
            }
          >
            Cancel duty
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
