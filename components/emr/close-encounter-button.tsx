"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { CheckCheck, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { closeEncounter } from "@/lib/actions/emr"

export function CloseEncounterButton({
  encounterId,
  draftCount,
}: {
  encounterId: string
  draftCount: number
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={isPending || draftCount > 0}
      title={
        draftCount > 0
          ? `Sign or discard ${draftCount} draft note${draftCount === 1 ? "" : "s"} first`
          : "Close the encounter"
      }
      onClick={() =>
        startTransition(async () => {
          const result = await closeEncounter({ encounterId })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          toast.success(result.message ?? "Encounter closed")
          router.refresh()
        })
      }
    >
      {isPending ? <Loader2 className="animate-spin" /> : <CheckCheck />}
      Close encounter
    </Button>
  )
}
