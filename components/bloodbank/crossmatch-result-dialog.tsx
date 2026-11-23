"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { FlaskConical, Loader2 } from "lucide-react"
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
import { FieldError } from "@/components/forms/field-error"
import { crossmatchResult } from "@/lib/actions/bloodbank"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { crossmatchResultSchema } from "@/lib/validation/pharmacy"
import { cn } from "@/lib/utils"

/**
 * The ABO check grades a crossmatch automatically; this records the bench
 * result that can overrule it (e.g. a positive AHG phase on an ABO-matched
 * unit). Marking a unit incompatible returns it to available stock.
 */
export function CrossmatchResultDialog({
  crossmatchId,
  unitNo,
  current,
}: {
  crossmatchId: string
  unitNo: string
  current: "COMPATIBLE" | "INCOMPATIBLE"
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(crossmatchResultSchema, {
    defaultValues: {
      status: current === "COMPATIBLE" ? "INCOMPATIBLE" : "COMPATIBLE",
      notes: "",
    },
  })
  const [status, setStatus] = useField(fm, "status")
  const [notes, setNotes] = useField(fm, "notes")

  const submit = fm.handleSubmit(() =>
    startTransition(async () => {
      const result = await crossmatchResult({
        crossmatchId,
        status,
        notes: notes.trim() || null,
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Result recorded")
      setOpen(false)
      router.refresh()
    })
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs" variant="ghost">
          <FlaskConical /> Bench result
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Bench result · {unitNo}</DialogTitle>
          <DialogDescription>
            Currently {current.toLowerCase()} on the ABO check. Record the serological result.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Result">
            {(["COMPATIBLE", "INCOMPATIBLE"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={status === value}
                onClick={() => setStatus(value)}
                className={cn(
                  "rounded-md border px-3 py-2 text-sm font-medium transition-colors",
                  status === value
                    ? value === "COMPATIBLE"
                      ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300"
                      : "border-destructive bg-destructive/10 text-destructive"
                    : "hover:bg-muted"
                )}
              >
                {value === "COMPATIBLE" ? "Compatible" : "Incompatible"}
              </button>
            ))}
          </div>
          {status === "INCOMPATIBLE" ? (
            <p className="text-muted-foreground text-xs">
              The unit goes back to available stock for other patients.
            </p>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="xm-notes">Bench notes</Label>
            <Textarea
              id="xm-notes"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="AHG phase 2+ agglutination; antibody screen sent."
            />
            <FieldError control={fm.control} name="notes" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={isPending}>
            {isPending ? <Loader2 className="animate-spin" /> : <FlaskConical />}
            Record result
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
