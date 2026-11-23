"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  CalendarClock,
  CheckCheck,
  FileText,
  Loader2,
  Play,
  Save,
} from "lucide-react"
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
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  markStudyPerformed,
  saveRadiologyReport,
  scheduleStudy,
} from "@/lib/actions/diagnostics"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"
import { studyReportSchema } from "@/lib/validation/diagnostics"

function toLocalInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

export function StudyActions({
  studyId,
  status,
  canPerform,
  canReport,
  existing,
}: {
  studyId: string
  status: string
  canPerform: boolean
  canReport: boolean
  existing?: {
    findings: string | null
    impression: string | null
    recommendation: string | null
    isCritical: boolean
  }
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [performOpen, setPerformOpen] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)

  // Lazily computed: an impure read during render would trip the React Compiler rules.
  const [scheduledFor, setScheduledFor] = useState(() =>
    toLocalInput(new Date(Date.now() + 3_600_000))
  )
  const [contrast, setContrast] = useState(false)
  const [dose, setDose] = useState("")
  const fm = useZodForm(studyReportSchema, {
    defaultValues: {
      findings: existing?.findings ?? "",
      impression: existing?.impression ?? "",
      recommendation: existing?.recommendation ?? "",
      isCritical: existing?.isCritical ?? false,
    },
  })
  const [findings, setFindings] = useField(fm, "findings")
  const [impression, setImpression] = useField(fm, "impression")
  const [recommendation, setRecommendation] = useField(fm, "recommendation")
  const [critical, setCritical] = useField(fm, "isCritical")

  const scheduled = status === "REQUESTED" || status === "SCHEDULED"
  const performed =
    status === "PERFORMED" || status === "REPORTED" || status === "VERIFIED"
  const locked = status === "VERIFIED"

  function schedule() {
    startTransition(async () => {
      const result = await scheduleStudy({
        studyId,
        scheduledForISO: new Date(scheduledFor).toISOString(),
      })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Scheduled")
      setScheduleOpen(false)
      router.refresh()
    })
  }

  function perform() {
    startTransition(async () => {
      const result = await markStudyPerformed({
        studyId,
        contrastUsed: contrast,
        doseMgy: dose.trim() === "" ? null : dose,
      })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Performed")
      setPerformOpen(false)
      router.refresh()
    })
  }

  const report = (sign: boolean) => fm.handleSubmit(() => {
    startTransition(async () => {
      const result = await saveRadiologyReport({
        studyId,
        findings,
        impression,
        recommendation: recommendation.trim() || null,
        isCritical: critical,
        sign,
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Saved")
      setReportOpen(false)
      router.refresh()
    })
  })()

  return (
    <div className="flex flex-wrap gap-1.5">
      {canPerform && scheduled ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setScheduleOpen(true)}
        >
          <CalendarClock /> Schedule
        </Button>
      ) : null}

      {canPerform && scheduled ? (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setPerformOpen(true)}
        >
          <Play /> Mark performed
        </Button>
      ) : null}

      {canReport && performed && !locked ? (
        <Button
          size="sm"
          variant={existing?.impression ? "outline" : "default"}
          onClick={() => setReportOpen(true)}
        >
          <FileText /> {existing?.impression ? "Edit report" : "Write report"}
        </Button>
      ) : null}

      {/* Schedule */}
      <Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Schedule the study</DialogTitle>
            <DialogDescription>
              Pick the slot the patient should attend.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label className="text-xs">Date &amp; time</Label>
            <Input
              type="datetime-local"
              value={scheduledFor}
              onChange={(event) => setScheduledFor(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setScheduleOpen(false)}>
              Cancel
            </Button>
            <Button onClick={schedule} disabled={isPending}>
              {isPending ? (
                <Loader2 className="animate-spin" />
              ) : (
                <CalendarClock />
              )}
              Schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Perform */}
      <Dialog open={performOpen} onOpenChange={setPerformOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark the study performed</DialogTitle>
            <DialogDescription>
              Recording contrast and dose keeps the radiation record complete.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={contrast}
                onCheckedChange={(value) => setContrast(value === true)}
              />
              Contrast administered
            </label>
            <div className="space-y-1.5">
              <Label className="text-xs">Dose (mGy, optional)</Label>
              <Input
                value={dose}
                onChange={(event) => setDose(event.target.value)}
                inputMode="decimal"
                placeholder="1.2"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPerformOpen(false)}>
              Cancel
            </Button>
            <Button onClick={perform} disabled={isPending}>
              {isPending ? <Loader2 className="animate-spin" /> : <Play />}
              Mark performed
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Report */}
      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Radiology report</DialogTitle>
            <DialogDescription>
              Signing releases the report to the chart and locks it. Drafts stay
              on the worklist.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Findings</Label>
              <Textarea
                rows={5}
                value={findings}
                onChange={(event) => setFindings(event.target.value)}
                placeholder="Lungs are clear. No focal consolidation…"
              />
              <FieldError control={fm.control} name="findings" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Impression</Label>
              <Textarea
                rows={2}
                value={impression}
                onChange={(event) => setImpression(event.target.value)}
                placeholder="No significant abnormality."
              />
              <FieldError control={fm.control} name="impression" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Recommendation (optional)</Label>
              <Input
                value={recommendation}
                onChange={(event) => setRecommendation(event.target.value)}
                placeholder="Correlate clinically; repeat in 6 weeks."
              />
              <FieldError control={fm.control} name="recommendation" />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={critical}
                onCheckedChange={(value) => setCritical(value === true)}
              />
              This is a critical finding — raise an alert to the treating team
            </label>
          </div>
          <DialogFooter className="sm:justify-between">
            <Button variant="ghost" onClick={() => setReportOpen(false)}>
              Cancel
            </Button>
            <div className="flex gap-1.5">
              <Button
                variant="outline"
                onClick={() => report(false)}
                disabled={
                  isPending ||
                  findings.trim().length < 10 ||
                  impression.trim().length < 3
                }
              >
                <Save /> Save draft
              </Button>
              <Button
                onClick={() => report(true)}
                disabled={
                  isPending ||
                  findings.trim().length < 10 ||
                  impression.trim().length < 3
                }
              >
                {isPending ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <CheckCheck />
                )}
                Sign &amp; release
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
