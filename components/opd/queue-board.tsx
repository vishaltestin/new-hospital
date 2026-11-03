"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Loader2,
  PlayCircle,
  SkipForward,
  Undo2,
} from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { TokenStatusBadge } from "@/components/clinical/status-badges"
import {
  callNextToken,
  completeConsultation,
  recallToken,
  skipToken,
  startConsultation,
} from "@/lib/actions/opd"
import { formatRelative } from "@/lib/format"
import type { QueueToken } from "@/lib/queries/opd"

const COLUMNS = [
  {
    key: "WAITING",
    label: "Waiting",
    tone: "border-t-2 border-t-amber-500/60",
  },
  { key: "CALLED", label: "Called", tone: "border-t-2 border-t-blue-500/60" },
  {
    key: "IN_CONSULTATION",
    label: "In consultation",
    tone: "border-t-2 border-t-emerald-500/60",
  },
  {
    key: "DONE",
    label: "Done today",
    tone: "border-t-2 border-t-muted-foreground/30",
  },
] as const

export function QueueBoard({
  tokens,
  selectedDoctorId,
  canCall,
  canConsult,
}: {
  tokens: QueueToken[]
  selectedDoctorId: string | null
  /** Front desk (`opd:manage`) or the doctor themselves (`opd:consult`). */
  canCall: boolean
  canConsult: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  function run(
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

  const grouped = {
    WAITING: tokens.filter((token) => token.status === "WAITING"),
    CALLED: tokens.filter((token) => token.status === "CALLED"),
    IN_CONSULTATION: tokens.filter(
      (token) => token.status === "IN_CONSULTATION"
    ),
    DONE: tokens.filter((token) =>
      ["COMPLETED", "SKIPPED"].includes(token.status)
    ),
  }

  return (
    <div className="grid gap-3 lg:grid-cols-4">
      {COLUMNS.map((column) => {
        const items = grouped[column.key]
        return (
          <Card key={column.key} className={column.tone}>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                {column.label}
                <Badge
                  variant="secondary"
                  className="ml-2 font-normal tabular-nums"
                >
                  {items.length}
                </Badge>
              </CardTitle>
              {column.key === "WAITING" && canCall && selectedDoctorId ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending || items.length === 0}
                  onClick={() =>
                    run(() =>
                      callNextToken({ doctorProfileId: selectedDoctorId })
                    )
                  }
                >
                  <BellRing /> Call next
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-2">
              {items.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Empty
                </p>
              ) : (
                items.map((token) => (
                  <div
                    key={token.id}
                    className="space-y-2 rounded-md border bg-background p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="grid size-8 place-items-center rounded-md bg-muted font-mono text-xs font-medium">
                          {token.tokenNo}
                        </span>
                        <div className="min-w-0">
                          <Link
                            href={`/patients/${token.patient.id}`}
                            className="block truncate text-sm font-medium hover:underline"
                          >
                            {token.patient.firstName} {token.patient.lastName}
                          </Link>
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {token.patient.mrn}
                          </p>
                        </div>
                      </div>
                      {token.priority > 0 ? (
                        <Badge
                          variant="destructive"
                          className="text-[9px] font-normal"
                        >
                          P{token.priority}
                        </Badge>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                      <TokenStatusBadge status={token.status} />
                      <span>· {token.doctorProfile.user.name}</span>
                      <span>· issued {formatRelative(token.issuedAt)}</span>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {token.status === "WAITING" && canCall ? (
                        <>
                          <Button
                            size="xs"
                            variant="outline"
                            disabled={isPending}
                            onClick={() =>
                              run(() => recallToken({ tokenId: token.id }))
                            }
                          >
                            <BellRing /> Call
                          </Button>
                          <Button
                            size="xs"
                            variant="ghost"
                            disabled={isPending}
                            onClick={() =>
                              run(() => skipToken({ tokenId: token.id }))
                            }
                          >
                            <SkipForward /> Skip
                          </Button>
                        </>
                      ) : null}

                      {token.status === "CALLED" && canConsult ? (
                        <Button
                          size="xs"
                          disabled={isPending}
                          onClick={() =>
                            run(() => startConsultation({ tokenId: token.id }))
                          }
                        >
                          <PlayCircle /> Start
                        </Button>
                      ) : null}

                      {token.status === "CALLED" && canCall ? (
                        <Button
                          size="xs"
                          variant="ghost"
                          disabled={isPending}
                          onClick={() =>
                            run(() => skipToken({ tokenId: token.id }))
                          }
                        >
                          <SkipForward /> Skip
                        </Button>
                      ) : null}

                      {token.status === "IN_CONSULTATION" && canConsult ? (
                        <Button
                          size="xs"
                          disabled={isPending}
                          onClick={() =>
                            run(() =>
                              completeConsultation({ tokenId: token.id })
                            )
                          }
                        >
                          <CheckCircle2 /> Complete
                        </Button>
                      ) : null}

                      {token.status === "SKIPPED" && canCall ? (
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={isPending}
                          onClick={() =>
                            run(() => recallToken({ tokenId: token.id }))
                          }
                        >
                          <Undo2 /> Recall
                        </Button>
                      ) : null}

                      {token.appointment ? (
                        <Button size="xs" variant="ghost" asChild>
                          <Link href={`/appointments/${token.appointment.id}`}>
                            Visit <ArrowRight />
                          </Link>
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        )
      })}

      {isPending ? (
        <div className="col-span-full flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Updating queue…
        </div>
      ) : null}
    </div>
  )
}
