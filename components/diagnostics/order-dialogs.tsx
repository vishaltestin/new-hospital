"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { FlaskConical, Loader2, ScanLine, Search } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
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
import { createLabOrder, createRadiologyOrder } from "@/lib/actions/diagnostics"
import { LAB_CATEGORY_LABELS, MODALITY_LABELS, SPECIMEN_LABELS, labOrderSchema, radiologyOrderSchema } from "@/lib/validation/diagnostics"
import { formatCurrency } from "@/lib/format"
import { cn } from "@/lib/utils"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"

export interface CatalogueTest {
  code: string
  name: string
  category: string
  specimen: string
  price: string
  unit: string | null
  refText: string | null
}

export interface CatalogueExam {
  code: string
  name: string
  modality: string
  bodyPart: string | null
  price: string
  preparation: string | null
}

function PriorityPicker({
  value,
  onChange,
}: {
  value: "ROUTINE" | "URGENT" | "STAT"
  onChange: (value: "ROUTINE" | "URGENT" | "STAT") => void
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">Priority</Label>
      <Select
        value={value}
        onValueChange={(next) => onChange(next as typeof value)}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ROUTINE">Routine</SelectItem>
          <SelectItem value="URGENT">Urgent</SelectItem>
          <SelectItem value="STAT">STAT</SelectItem>
        </SelectContent>
      </Select>
    </div>
  )
}

// ─── Laboratory ─────────────────────────────────────────────────────────────

export function LabOrderDialog({
  patientId,
  encounterId,
  admissionId,
  tests,
  currency = "INR",
  locale = "en-IN",
  label = "Order labs",
}: {
  patientId: string
  encounterId?: string | null
  admissionId?: string | null
  tests: CatalogueTest[]
  currency?: string
  locale?: string
  label?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(labOrderSchema, {
    defaultValues: {
      testCodes: [] as string[],
      priority: "ROUTINE" as "ROUTINE" | "URGENT" | "STAT",
      notes: "",
    },
  })
  const [selected, setSelected] = useField(fm, "testCodes")
  const [priority, setPriority] = useField(fm, "priority")
  const [notes, setNotes] = useField(fm, "notes")
  const [query, setQuery] = useState("")

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return tests
    return tests.filter(
      (test) =>
        test.name.toLowerCase().includes(needle) ||
        test.code.toLowerCase().includes(needle) ||
        test.category.toLowerCase().includes(needle)
    )
  }, [tests, query])

  const grouped = useMemo(() => {
    const map = new Map<string, CatalogueTest[]>()
    for (const test of filtered) {
      const list = map.get(test.category) ?? []
      list.push(test)
      map.set(test.category, list)
    }
    return [...map.entries()]
  }, [filtered])

  const total = selected.reduce((sum, code) => {
    const test = tests.find((candidate) => candidate.code === code)
    return sum + (test ? Number(test.price) : 0)
  }, 0)

  function toggle(code: string) {
    setSelected((current) =>
      current.includes(code)
        ? current.filter((value) => value !== code)
        : [...current, code]
    )
  }

  const submit = fm.handleSubmit(() => {
    startTransition(async () => {
      const result = await createLabOrder({
        patientId,
        encounterId: encounterId ?? undefined,
        admissionId: admissionId ?? undefined,
        testCodes: selected,
        priority,
        notes: notes.trim() || null,
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Lab order placed")
      setSelected([])
      setNotes("")
      setQuery("")
      setOpen(false)
      router.refresh()
    })
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <FlaskConical /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Order laboratory tests</DialogTitle>
          <DialogDescription>
            The sample is created with a barcode the moment the order is placed,
            so the collector can label the tube straight away.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search tests by name, code or category"
              className="pl-8"
            />
          </div>

          <ScrollArea className="h-64 rounded-md border">
            <div className="divide-y">
              {grouped.length === 0 ? (
                <p className="p-4 text-sm text-muted-foreground">
                  No tests match that search.
                </p>
              ) : (
                grouped.map(([category, list]) => (
                  <div key={category} className="p-2">
                    <p className="mb-1 px-1 text-xs font-medium text-muted-foreground">
                      {LAB_CATEGORY_LABELS[
                        category as keyof typeof LAB_CATEGORY_LABELS
                      ] ?? category}
                    </p>
                    {list.map((test) => (
                      <label
                        key={test.code}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted/50",
                          selected.includes(test.code) && "bg-primary/5"
                        )}
                      >
                        <Checkbox
                          checked={selected.includes(test.code)}
                          onCheckedChange={() => toggle(test.code)}
                        />
                        <span className="flex-1">
                          {test.name}
                          <span className="ml-1 font-mono text-[10px] text-muted-foreground">
                            {test.code}
                          </span>
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {SPECIMEN_LABELS[
                            test.specimen as keyof typeof SPECIMEN_LABELS
                          ] ?? test.specimen}
                        </span>
                        <span className="tabular-nums">
                          {formatCurrency(test.price, { currency, locale })}
                        </span>
                      </label>
                    ))}
                  </div>
                ))
              )}
            </div>
          </ScrollArea>

          <div className="grid gap-3 sm:grid-cols-2">
            <PriorityPicker value={priority} onChange={setPriority} />
            <div className="space-y-1.5">
              <Label className="text-xs">
                {selected.length} selected ·{" "}
                {formatCurrency(total, { currency, locale })}
              </Label>
              <p className="text-[11px] leading-snug text-muted-foreground">
                Charges are raised from the catalogue at order time.
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Clinical notes (optional)</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Fever day 3, rule out dengue…"
            />
            <FieldError control={fm.control} name="notes" />
          </div>
        </div>

        <FormErrorSummary control={fm.control} names={["priority"]} />
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={isPending || selected.length === 0}
          >
            {isPending ? (
              <Loader2 className="animate-spin" />
            ) : (
              <FlaskConical />
            )}
            Place order
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Imaging ────────────────────────────────────────────────────────────────

export function ImagingOrderDialog({
  patientId,
  encounterId,
  admissionId,
  exams,
  currency = "INR",
  locale = "en-IN",
  label = "Order imaging",
}: {
  patientId: string
  encounterId?: string | null
  admissionId?: string | null
  exams: CatalogueExam[]
  currency?: string
  locale?: string
  label?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [examCode, setExamCode] = useState(exams[0]?.code ?? "")
  const fm = useZodForm(radiologyOrderSchema, {
    defaultValues: {
      priority: "ROUTINE" as "ROUTINE" | "URGENT" | "STAT",
    },
  })
  const [priority, setPriority] = useField(fm, "priority")
  const [notes, setNotes] = useState("")

  const exam = exams.find((candidate) => candidate.code === examCode)

  const submit = fm.handleSubmit(() => {
    startTransition(async () => {
      const result = await createRadiologyOrder({
        patientId,
        encounterId: encounterId ?? undefined,
        admissionId: admissionId ?? undefined,
        examCodes: [examCode],
        priority,
        clinicalNotes: notes.trim() || null,
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Imaging requested")
      setNotes("")
      setOpen(false)
      router.refresh()
    })
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <ScanLine /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request imaging</DialogTitle>
          <DialogDescription>
            Requests land on the radiology worklist; the study is scheduled,
            performed and reported from there.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Study</Label>
            <Select value={examCode} onValueChange={setExamCode}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Pick a study" />
              </SelectTrigger>
              <SelectContent>
                {exams.map((item) => (
                  <SelectItem key={item.code} value={item.code}>
                    {item.name} ·{" "}
                    {MODALITY_LABELS[
                      item.modality as keyof typeof MODALITY_LABELS
                    ] ?? item.modality}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {exam?.preparation ? (
              <p className="text-[11px] text-muted-foreground">
                Prep: {exam.preparation}
              </p>
            ) : null}
          </div>

          <PriorityPicker value={priority} onChange={setPriority} />

          <div className="space-y-1.5">
            <Label className="text-xs">Clinical question</Label>
            <Textarea
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Chest pain, rule out pulmonary oedema…"
            />
          </div>

          {exam ? (
            <p className="text-[11px] text-muted-foreground">
              Catalogue price {formatCurrency(exam.price, { currency, locale })}
            </p>
          ) : null}
        </div>

        <FormErrorSummary control={fm.control} names={["priority"]} />
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button onClick={submit} disabled={isPending || !examCode}>
            {isPending ? <Loader2 className="animate-spin" /> : <ScanLine />}
            Raise request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
