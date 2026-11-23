"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Pill, Plus, Search, Trash2 } from "lucide-react"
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
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ControlledBadge } from "@/components/pharmacy/status-badges"
import { createPrescription } from "@/lib/actions/pharmacy"
import { DRUG_FORM_LABELS, PRESCRIPTION_ROUTES, ROUTE_LABELS, prescriptionSchema } from "@/lib/validation/pharmacy"
import { cn } from "@/lib/utils"
import { defaultRouteForForm, routesForForm } from "@/lib/pharmacy/routes"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"

export interface FormularyDrug {
  id: string
  name: string
  genericName: string | null
  strength: string | null
  form: string
  unit: string
  schedule: string
  isControlled: boolean
}

interface Line {
  key: string
  drug: FormularyDrug
  dose: string
  route: string
  frequency: string
  durationDays: string
  quantity: string
  instructions: string
}

const FREQUENCIES = ["OD", "BD", "TDS", "QID", "HS", "SOS", "STAT", "1-0-1", "1-1-1"]

export function PrescriptionWriter({
  patientId,
  encounterId,
  admissionId,
  drugs,
  disabled,
  disabledReason,
  label = "Prescribe",
}: {
  patientId: string
  encounterId?: string | null
  admissionId?: string | null
  drugs: FormularyDrug[]
  disabled?: boolean
  disabledReason?: string
  label?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [query, setQuery] = useState("")
  const [lines, setLines] = useState<Line[]>([])
  const fm = useZodForm(prescriptionSchema, {
    defaultValues: {
      notes: "",
    },
  })
  const [notes, setNotes] = useField(fm, "notes")

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const list = needle
      ? drugs.filter(
          (drug) =>
            drug.name.toLowerCase().includes(needle) ||
            (drug.genericName ?? "").toLowerCase().includes(needle)
        )
      : drugs
    return list.slice(0, 40)
  }, [drugs, query])

  function add(drug: FormularyDrug) {
    setLines((current) => [
      ...current,
      {
        key: `${drug.id}-${current.length}`,
        drug,
        dose: drug.strength ? `1 ${drug.unit}` : `1 ${drug.unit}`,
        route: defaultRouteForForm(drug.form),
        frequency: "BD",
        durationDays: "5",
        quantity: "10",
        instructions: "",
      },
    ])
    setQuery("")
  }

  function update(key: string, field: keyof Line, value: string) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, [field]: value } : line))
    )
  }

  const submit = fm.handleSubmit(() => {
    startTransition(async () => {
      const result = await createPrescription({
        patientId,
        encounterId: encounterId ?? undefined,
        admissionId: admissionId ?? undefined,
        notes: notes.trim() || null,
        items: lines.map((line) => ({
          drugId: line.drug.id,
          dose: line.dose,
          route: line.route,
          frequency: line.frequency,
          durationDays: line.durationDays,
          quantity: line.quantity,
          instructions: line.instructions.trim() || null,
        })),
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Prescription sent")
      setLines([])
      setNotes("")
      setOpen(false)
      router.refresh()
    })
  })

  const hasControlled = lines.some((line) => line.drug.isControlled || line.drug.schedule === "X")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" disabled={disabled} title={disabledReason}>
          <Pill /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Write a prescription</DialogTitle>
          <DialogDescription>
            The pharmacy sees this immediately. Controlled drugs need a supervisor to dispense.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="relative">
            <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search the formulary by brand or generic name"
              className="pl-8"
            />
          </div>

          {query.trim() ? (
            <ScrollArea className="h-36 rounded-md border">
              <div className="divide-y">
                {filtered.length === 0 ? (
                  <p className="text-muted-foreground p-3 text-xs">Nothing matches.</p>
                ) : (
                  filtered.map((drug) => (
                    <button
                      key={drug.id}
                      type="button"
                      onClick={() => add(drug)}
                      className="hover:bg-muted/50 flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs"
                    >
                      <Plus className="size-3" />
                      <span className="font-medium">{drug.name}</span>
                      <span className="text-muted-foreground">{drug.strength}</span>
                      <span className="text-muted-foreground text-[10px]">
                        {DRUG_FORM_LABELS[drug.form as keyof typeof DRUG_FORM_LABELS] ?? drug.form}
                      </span>
                      {drug.isControlled || drug.schedule === "X" ? <ControlledBadge /> : null}
                    </button>
                  ))
                )}
              </div>
            </ScrollArea>
          ) : null}

          {lines.length === 0 ? (
            <p className="text-muted-foreground rounded-md border border-dashed p-4 text-center text-xs">
              Search above to add drugs to this prescription.
            </p>
          ) : (
            <div className="space-y-2">
              {lines.map((line) => (
                <div key={line.key} className="rounded-md border p-2.5">
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <span className="text-xs font-medium">{line.drug.name}</span>
                    <span className="text-muted-foreground text-[11px]">{line.drug.strength}</span>
                    {line.drug.isControlled || line.drug.schedule === "X" ? (
                      <ControlledBadge />
                    ) : null}
                    <Button
                      size="xs"
                      variant="ghost"
                      className="ml-auto"
                      onClick={() =>
                        setLines((current) => current.filter((row) => row.key !== line.key))
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-6">
                    <div className="space-y-1">
                      <Label className="text-[10px]">Dose</Label>
                      <Input
                        value={line.dose}
                        onChange={(event) => update(line.key, "dose", event.target.value)}
                        className="h-7 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Route</Label>
                      <Select
                        value={line.route}
                        onValueChange={(value) => update(line.key, "route", value)}
                      >
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {routesForForm(line.drug.form, PRESCRIPTION_ROUTES).map((route) => (
                            <SelectItem key={route} value={route}>
                              {ROUTE_LABELS[route]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Frequency</Label>
                      <Select
                        value={line.frequency}
                        onValueChange={(value) => update(line.key, "frequency", value)}
                      >
                        <SelectTrigger className="h-7 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {FREQUENCIES.map((frequency) => (
                            <SelectItem key={frequency} value={frequency}>
                              {frequency}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Days</Label>
                      <Input
                        value={line.durationDays}
                        onChange={(event) => update(line.key, "durationDays", event.target.value)}
                        inputMode="numeric"
                        className="h-7 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Qty ({line.drug.unit})</Label>
                      <Input
                        value={line.quantity}
                        onChange={(event) => update(line.key, "quantity", event.target.value)}
                        inputMode="numeric"
                        className="h-7 text-xs"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-[10px]">Instructions</Label>
                      <Input
                        value={line.instructions}
                        onChange={(event) => update(line.key, "instructions", event.target.value)}
                        placeholder="After food"
                        className="h-7 text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">Note for the pharmacist (optional)</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Dispense 5 days, review on Friday"
            />
            <FieldError control={fm.control} name="notes" />
          </div>

          {hasControlled ? (
            <p className={cn("text-destructive text-[11px]")}>
              This prescription contains a controlled substance — it will be held until a
              supervisor with the controlled-drug permission dispenses it.
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={isPending || lines.length === 0}>
            {isPending ? <Loader2 className="animate-spin" /> : <Pill />}
            Send to pharmacy
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
