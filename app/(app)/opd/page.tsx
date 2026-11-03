import type { Metadata } from "next"
import Link from "next/link"
import {
  Activity,
  Clock,
  ListOrdered,
  Stethoscope,
  TicketPlus,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { DateNav } from "@/components/appointments/date-nav"
import { QueueBoard } from "@/components/opd/queue-board"
import { WalkInTokenDialog } from "@/components/opd/walk-in-dialog"
import { requirePermission } from "@/lib/rbac/guard"
import { getOpdBoard, getQueueDepthByDoctor } from "@/lib/queries/opd"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { todayISO } from "@/lib/time/zone"

export const metadata: Metadata = { title: "OPD queue" }
export const dynamic = "force-dynamic"

export default async function OpdPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; doctor?: string }>
}) {
  const context = await requirePermission("opd:read", { nextPath: "/opd" })
  const { date, doctor } = await searchParams
  const today = todayISO(context.organization?.timezone)

  const [board, depth] = await Promise.all([
    getOpdBoard(context, { dateISO: date ?? today, doctorProfileId: doctor }),
    getQueueDepthByDoctor(context),
  ])

  return (
    <div className="space-y-4">
      <PageHeader
        title="OPD queue"
        description="Live token board. Checked-in appointments appear here automatically; walk-ins can be issued a token directly."
        icon={ListOrdered}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "OPD" },
        ]}
        actions={
          <>
            <DateNav
              dateISO={board.dateISO}
              today={today}
              locale={context.organization?.locale ?? "en-IN"}
            />
            {context.can("opd:manage") ? (
              <WalkInTokenDialog
                doctors={board.doctors.map((entry) => ({
                  id: entry.id,
                  name: entry.user.name,
                  departmentName: entry.department?.name ?? null,
                }))}
                defaultDoctorId={doctor}
              />
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Waiting"
          value={board.counts.waiting}
          icon={Clock}
          hint="In queue right now"
        />
        <StatCard
          label="Called"
          value={board.counts.called}
          icon={TicketPlus}
        />
        <StatCard
          label="In consultation"
          value={board.counts.inConsultation}
          icon={Stethoscope}
        />
        <StatCard
          label="Seen today"
          value={board.counts.completed}
          hint={`${board.counts.skipped} skipped`}
          icon={Activity}
        />
      </div>

      {/* Doctor filter */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-1.5 py-3">
          <span className="mr-1 text-xs text-muted-foreground">Doctor</span>
          <Button asChild size="xs" variant={!doctor ? "default" : "outline"}>
            <Link href={`/opd${date ? `?date=${date}` : ""}`}>All</Link>
          </Button>
          {board.doctors.map((entry) => {
            const counts = depth.get(entry.id)
            const isActive = doctor === entry.id
            const params = new URLSearchParams()
            if (date) params.set("date", date)
            params.set("doctor", entry.id)

            return (
              <Button
                key={entry.id}
                asChild
                size="xs"
                variant={isActive ? "default" : "outline"}
                className={cn("gap-1.5")}
              >
                <Link href={`/opd?${params.toString()}`}>
                  {entry.user.name}
                  {counts?.waiting ? (
                    <Badge
                      variant="secondary"
                      className="ml-1 px-1 py-0 text-[9px] tabular-nums"
                    >
                      {counts.waiting}
                    </Badge>
                  ) : null}
                </Link>
              </Button>
            )
          })}
        </CardContent>
      </Card>

      {board.tokens.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            No tokens issued for this day
            {doctor ? " for the selected doctor" : ""}. Check patients in from
            the{" "}
            <Link href="/appointments" className="underline">
              day sheet
            </Link>{" "}
            or issue a walk-in token.
          </CardContent>
        </Card>
      ) : (
        <QueueBoard
          tokens={board.tokens}
          selectedDoctorId={board.selectedDoctorId}
          canCall={context.can("opd:manage") || context.can("opd:consult")}
          canConsult={context.can("opd:consult")}
        />
      )}
    </div>
  )
}
