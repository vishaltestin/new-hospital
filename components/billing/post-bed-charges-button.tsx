"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { BedDouble, Loader2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { accrueBedCharges } from "@/lib/actions/billing"

/**
 * Posts every not-yet-charged bed night for a stay. Safe to press repeatedly:
 * each night is keyed by assignment and date, so nothing is charged twice.
 */
export function PostBedChargesButton({ admissionId }: { admissionId: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <Button
      size="xs"
      variant="outline"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await accrueBedCharges({ admissionId })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          const created = result.data.created
          toast.success(
            created === 0
              ? "Bed charges are already up to date."
              : `${created} bed-night charge${created === 1 ? "" : "s"} posted.`
          )
          router.refresh()
        })
      }
    >
      {isPending ? <Loader2 className="animate-spin" /> : <BedDouble />} Post bed charges
    </Button>
  )
}
