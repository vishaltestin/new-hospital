"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { BedDouble, Loader2, Sparkles, Wrench } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { BedStatusBadge } from "@/components/clinical/status-badges"
import { reopenBed, setBedStatus } from "@/lib/actions/ipd"
import { formatRelative } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { BedBoardWard } from "@/lib/queries/ipd"

const TILE_STYLES: Record<string, string> = {
  AVAILABLE: "border-emerald-500/40 bg-emerald-500/5 hover:border-emerald-500",
  OCCUPIED: "border-blue-500/40 bg-blue-500/5 hover:border-blue-500",
  RESERVED: "border-amber-500/40 bg-amber-500/5 hover:border-amber-500",
  CLEANING: "border-dashed text-muted-foreground hover:border-foreground/30",
  BLOCKED: "border-destructive/40 bg-destructive/5",
}

export function BedBoard({
  wards,
  canManageBeds,
}: {
  wards: BedBoardWard[]
  canManageBeds: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [selected, setSelected] = useState<{
    ward: BedBoardWard
    bed: BedBoardWard["beds"][number]
  } | null>(null)

  function run(
    action: () => Promise<{ ok: boolean; message?: string; error?: string }>
  ) {
    startTransition(async () => {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error ?? "Action failed")
        return
      }
      toast.success(result.message ?? "Updated")
      setSelected(null)
      router.refresh()
    })
  }

  return (
    <>
      <div className="space-y-4">
        {wards.map((ward) => (
          <section key={ward.id} className="rounded-lg border bg-card p-3">
            <header className="mb-2 flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-medium">{ward.name}</h2>
              <Badge variant="outline" className="text-[10px] font-normal">
                {ward.code}
              </Badge>
              {ward.floor ? (
                <span className="text-xs text-muted-foreground">
                  {ward.floor}
                </span>
              ) : null}
              <span className="ml-auto flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {ward.summary.occupied}/{ward.summary.total} occupied
                </span>
                <span className="tabular-nums">
                  {ward.summary.occupancyRate}% full
                </span>
                <span className="tabular-nums">
                  {ward.summary.available} free
                </span>
                {ward.summary.cleaning > 0 ? (
                  <span className="tabular-nums">
                    {ward.summary.cleaning} cleaning
                  </span>
                ) : null}
              </span>
            </header>

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8">
              {ward.beds.map((bed) => (
                <button
                  key={bed.id}
                  type="button"
                  onClick={() => setSelected({ ward, bed })}
                  className={cn(
                    "rounded-md border p-2 text-left transition-colors",
                    TILE_STYLES[bed.status] ?? "hover:border-foreground/30"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-xs font-medium">
                      {bed.code}
                    </span>
                    <BedDouble className="size-3 opacity-50" />
                  </div>
                  <p className="mt-0.5 truncate text-[10px]">
                    {bed.occupant
                      ? bed.occupant.patientName
                      : bed.status === "CLEANING"
                        ? "awaiting cleaning"
                        : bed.status.toLowerCase()}
                  </p>
                  {bed.occupant ? (
                    <p className="truncate text-[9px] text-muted-foreground">
                      {formatRelative(bed.occupant.admittedAt)}
                    </p>
                  ) : null}
                </button>
              ))}
              {ward.beds.length === 0 ? (
                <p className="col-span-full text-xs text-muted-foreground">
                  No beds configured in this ward yet.
                </p>
              ) : null}
            </div>
          </section>
        ))}
      </div>

      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {selected
                ? `${selected.ward.name} · bed ${selected.bed.code}`
                : ""}
            </DialogTitle>
            <DialogDescription>
              {selected?.bed.roomNo ? `Room ${selected.bed.roomNo} · ` : ""}
              {selected ? (
                <BedStatusBadge status={selected.bed.status} />
              ) : null}
            </DialogDescription>
          </DialogHeader>

          {selected?.bed.occupant ? (
            <div className="space-y-2 rounded-md border p-3 text-sm">
              <p className="font-medium">{selected.bed.occupant.patientName}</p>
              <p className="font-mono text-xs text-muted-foreground">
                {selected.bed.occupant.mrn} ·{" "}
                {selected.bed.occupant.admissionNo}
              </p>
              {selected.bed.occupant.reason ? (
                <p className="text-xs text-muted-foreground">
                  {selected.bed.occupant.reason}
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                Admitted {formatRelative(selected.bed.occupant.admittedAt)}
              </p>
              <Button asChild size="sm" className="w-full">
                <Link href={`/ipd/${selected.bed.occupant.admissionId}`}>
                  Open admission
                </Link>
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              This bed is free. Admit a patient to occupy it — beds are only
              filled through an admission or a transfer.
            </p>
          )}

          {canManageBeds && !selected?.bed.occupant ? (
            <DialogFooter className="flex-wrap gap-2 sm:justify-start">
              {selected?.bed.status === "CLEANING" ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() =>
                    run(() => reopenBed({ bedId: selected.bed.id }))
                  }
                >
                  {isPending ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Sparkles />
                  )}
                  Mark clean & available
                </Button>
              ) : null}
              {selected?.bed.status === "AVAILABLE" ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() =>
                    run(() =>
                      setBedStatus({
                        bedId: selected!.bed.id,
                        status: "CLEANING",
                      })
                    )
                  }
                >
                  <Wrench /> Take out of service
                </Button>
              ) : null}
              {selected?.bed.status === "BLOCKED" ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() =>
                    run(() =>
                      setBedStatus({
                        bedId: selected!.bed.id,
                        status: "AVAILABLE",
                      })
                    )
                  }
                >
                  Return to service
                </Button>
              ) : null}
            </DialogFooter>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
