"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  FileSignature,
  Loader2,
  PenLine,
  Pencil,
  Trash2,
  X,
} from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { NoteStatusBadge } from "@/components/clinical/status-badges"
import {
  createClinicalNote,
  deleteDraftNote,
  signClinicalNote,
  updateClinicalNote,
} from "@/lib/actions/emr"
import { NOTE_TYPE_LABELS, NOTE_TYPES, updateNoteSchema } from "@/lib/validation/clinical"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useZodForm } from "@/lib/forms/use-zod-form"

export interface NoteRow {
  id: string
  type: string
  status: string
  title: string | null
  body: string
  createdAt: Date
  signedAt: Date | null
  author: { id: string; name: string } | null
  signedBy: { name: string } | null
}

const TEMPLATES: Record<string, string> = {
  PROGRESS: "S: \nO: \nA: \nP: ",
  OPD_NOTE: "Complaints:\nOn examination:\nAssessment:\nAdvice:",
  ADMISSION: "Presenting complaints:\nHistory:\nExamination:\nPlan:",
  CONSULT: "Reason for consult:\nFindings:\nRecommendations:",
}

export function NoteComposer({
  patientId,
  encounterId,
  admissionId,
  notes,
  canWrite,
  canSign,
  currentUserId,
}: {
  patientId: string
  encounterId?: string
  admissionId?: string
  notes: NoteRow[]
  canWrite: boolean
  canSign: boolean
  currentUserId: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [type, setType] = useState<"PROGRESS" | "OPD_NOTE">(
    encounterId ? "OPD_NOTE" : "PROGRESS"
  )
  const fm = useZodForm(updateNoteSchema, {
    defaultValues: {
      title: "",
      body: "",
      noteId: null as string | null,
    },
  })
  const [title, setTitle] = useField(fm, "title")
  const [body, setBody] = useField(fm, "body")
  const [editingId, setEditingId] = useField(fm, "noteId")

  function reset() {
    setEditingId(null)
    setBody("")
    setTitle("")
  }

  function edit(note: NoteRow) {
    setEditingId(note.id)
    setTitle(note.title ?? "")
    setBody(note.body)
  }

  const save = fm.handleSubmit(() => {
    startTransition(async () => {
      const result = editingId
        ? await updateClinicalNote({ noteId: editingId, title, body })
        : await createClinicalNote({
            patientId,
            encounterId,
            admissionId,
            type,
            title,
            body,
          })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Draft saved")
      reset()
      router.refresh()
    })
  })

  function act(
    action: () => Promise<{ ok: boolean; message?: string; error?: string }>
  ) {
    startTransition(async () => {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error ?? "Action failed")
        return
      }
      toast.success(result.message ?? "Done")
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      {canWrite ? (
        <div className="space-y-2">
          <div
            className={cn(
              "grid gap-2",
              editingId ? "sm:grid-cols-1" : "sm:grid-cols-[160px_1fr]"
            )}
          >
            {editingId ? null : (
              <div className="space-y-1.5">
                <Label className="text-xs">Note type</Label>
                <Select
                  value={type}
                  onValueChange={(value) => setType(value as typeof type)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NOTE_TYPES.filter((option) => option !== "DISCHARGE").map(
                      (option) => (
                        <SelectItem key={option} value={option}>
                          {NOTE_TYPE_LABELS[option]}
                        </SelectItem>
                      )
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs">Title (optional)</Label>
              <Input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Day 2 review"
              />
              <FieldError control={fm.control} name="title" />
            </div>
          </div>

          <Textarea
            rows={5}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={TEMPLATES[type] ?? "Clinical note…"}
            className="font-mono text-xs leading-relaxed"
          />
          <FieldError control={fm.control} name="body" />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {Object.keys(TEMPLATES).map((template) => (
                <Button
                  key={template}
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => {
                    setType(template as typeof type)
                    setBody(TEMPLATES[template])
                  }}
                >
                  {NOTE_TYPE_LABELS[template as keyof typeof NOTE_TYPE_LABELS]}
                </Button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              {editingId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={isPending}
                  onClick={reset}
                >
                  <X /> Cancel
                </Button>
              ) : null}
              <Button
                size="sm"
                disabled={isPending}
                onClick={save}
              >
                {isPending ? (
                  <Loader2 className="animate-spin" />
                ) : editingId ? (
                  <Pencil />
                ) : (
                  <PenLine />
                )}
                {editingId ? "Update draft" : "Save draft"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <Separator />

      <div className="space-y-2">
        {notes.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No notes recorded yet.
          </p>
        ) : (
          notes.map((note) => {
            const mine = note.author?.id === currentUserId
            return (
              <article
                key={note.id}
                className="rounded-md border bg-background p-3"
              >
                <header className="mb-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium">
                    {NOTE_TYPE_LABELS[
                      note.type as keyof typeof NOTE_TYPE_LABELS
                    ] ?? note.type}
                  </span>
                  <NoteStatusBadge status={note.status} />
                  <span className="text-[11px] text-muted-foreground">
                    {note.author?.name ?? "—"} ·{" "}
                    {formatDateTime(note.createdAt)}
                    {note.signedBy ? ` · signed by ${note.signedBy.name}` : ""}
                  </span>
                  <span className="ml-auto flex gap-1">
                    {note.status !== "SIGNED" && canSign ? (
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={isPending}
                        onClick={() =>
                          act(() => signClinicalNote({ noteId: note.id }))
                        }
                        title={
                          mine
                            ? "Sign and lock"
                            : "Sign as supervising clinician"
                        }
                      >
                        <FileSignature /> Sign
                      </Button>
                    ) : null}
                    {note.status !== "SIGNED" && canWrite ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={isPending}
                        onClick={() => edit(note)}
                        aria-label="Edit draft"
                      >
                        <Pencil />
                      </Button>
                    ) : null}
                    {note.status !== "SIGNED" && canWrite ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={isPending}
                        onClick={() =>
                          act(() => deleteDraftNote({ noteId: note.id }))
                        }
                        aria-label="Discard draft"
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </span>
                </header>

                {note.title ? (
                  <p className="text-sm font-medium">{note.title}</p>
                ) : null}
                <p
                  className={cn(
                    "text-sm whitespace-pre-wrap",
                    note.status === "SIGNED" ? "" : "text-muted-foreground"
                  )}
                >
                  {note.body}
                </p>
              </article>
            )
          })
        )}
      </div>
    </div>
  )
}
