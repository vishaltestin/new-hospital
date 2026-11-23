"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Check, Loader2, Plus } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { addDiagnosis, resolveDiagnosis } from "@/lib/actions/emr"
import { DIAGNOSIS_CERTAINTIES, DIAGNOSIS_CERTAINTY_LABELS, DIAGNOSIS_TYPES, DIAGNOSIS_TYPE_LABELS, diagnosisSchema } from "@/lib/validation/clinical"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"

export interface DiagnosisRow {
  id: string
  code: string | null
  description: string
  type: string
  certainty: string
  diagnosedAt: Date
  resolvedAt: Date | null
  diagnosedBy: { name: string } | null
}

export function DiagnosisPanel({
  patientId,
  encounterId,
  admissionId,
  diagnoses,
  canWrite,
}: {
  patientId: string
  encounterId?: string
  admissionId?: string
  diagnoses: DiagnosisRow[]
  canWrite: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(diagnosisSchema, {
    defaultValues: {
      code: "",
      description: "",
      type: "PRIMARY" as "PRIMARY" | "SECONDARY" | "DIFFERENTIAL",
      certainty: "CONFIRMED" as "CONFIRMED" | "SUSPECTED",
    },
  })
  const [code, setCode] = useField(fm, "code")
  const [description, setDescription] = useField(fm, "description")
  const [type, setType] = useField(fm, "type")
  const [certainty, setCertainty] = useField(fm, "certainty")

  const add = fm.handleSubmit(() => {
    startTransition(async () => {
      const result = await addDiagnosis({
        patientId,
        encounterId,
        admissionId,
        code,
        description,
        type,
        certainty,
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Diagnosis added")
      setCode("")
      setDescription("")
      router.refresh()
    })
  })

  function resolve(id: string) {
    startTransition(async () => {
      const result = await resolveDiagnosis({ diagnosisId: id })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Resolved")
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      {diagnoses.length === 0 ? (
        <p className="text-sm text-muted-foreground">No diagnoses recorded.</p>
      ) : (
        <ul className="space-y-1.5">
          {diagnoses.map((diagnosis) => (
            <li
              key={diagnosis.id}
              className={cn(
                "flex items-start justify-between gap-2 rounded-md border px-2.5 py-2",
                diagnosis.resolvedAt && "opacity-60"
              )}
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 text-sm">
                  {diagnosis.code ? (
                    <span className="rounded bg-muted px-1 font-mono text-[10px]">
                      {diagnosis.code}
                    </span>
                  ) : null}
                  <span className={cn(diagnosis.resolvedAt && "line-through")}>
                    {diagnosis.description}
                  </span>
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {DIAGNOSIS_TYPE_LABELS[
                    diagnosis.type as keyof typeof DIAGNOSIS_TYPE_LABELS
                  ] ?? diagnosis.type}
                  {" · "}
                  {
                    DIAGNOSIS_CERTAINTY_LABELS[
                      diagnosis.certainty as keyof typeof DIAGNOSIS_CERTAINTY_LABELS
                    ]
                  }
                  {diagnosis.diagnosedBy
                    ? ` · ${diagnosis.diagnosedBy.name}`
                    : ""}
                  {" · "}
                  {formatDate(diagnosis.diagnosedAt)}
                  {diagnosis.resolvedAt
                    ? ` · resolved ${formatDate(diagnosis.resolvedAt)}`
                    : ""}
                </p>
              </div>
              {canWrite && !diagnosis.resolvedAt ? (
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={isPending}
                  onClick={() => resolve(diagnosis.id)}
                >
                  <Check /> Resolve
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canWrite ? (
        <div className="space-y-2 rounded-md border border-dashed p-2.5">
          <div className="grid gap-2 sm:grid-cols-[90px_1fr]">
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              placeholder="ICD-10"
              className="h-8 font-mono text-xs"
            />
            <FieldError control={fm.control} name="code" />
            <Input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Diagnosis"
              className="h-8"
            />
            <FieldError control={fm.control} name="description" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={type}
              onValueChange={(value) => setType(value as typeof type)}
            >
              <SelectTrigger className="h-8 w-[150px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIAGNOSIS_TYPES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {DIAGNOSIS_TYPE_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="type" />
            <Select
              value={certainty}
              onValueChange={(value) => setCertainty(value as typeof certainty)}
            >
              <SelectTrigger className="h-8 w-[140px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DIAGNOSIS_CERTAINTIES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {DIAGNOSIS_CERTAINTY_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="certainty" />
            <Button
              size="sm"
              disabled={isPending}
              onClick={add}
              className="ml-auto"
            >
              {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
              Add
            </Button>
          </div>
        </div>
      ) : null}

      {diagnoses.length > 0 ? (
        <Badge variant="outline" className="text-[10px] font-normal">
          {diagnoses.filter((diagnosis) => !diagnosis.resolvedAt).length} active
        </Badge>
      ) : null}
    </div>
  )
}
