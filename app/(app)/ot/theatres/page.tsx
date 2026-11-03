import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Scissors } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { TheatreDialog } from "@/components/ot/ot-forms"
import { requirePermission } from "@/lib/rbac/guard"
import { listTheatres } from "@/lib/queries/ot"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Theatres" }
export const dynamic = "force-dynamic"

export default async function TheatresPage() {
  const context = await requirePermission("ot:read", { nextPath: "/ot/theatres" })
  const theatres = await listTheatres(context)
  const canSchedule = context.permissions.includes("ot:schedule")

  return (
    <div className="space-y-4">
      <PageHeader
        title="Theatres"
        description="What exists in the suite, what it is being used for and which rooms are out of service."
        icon={Scissors}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Theatre", href: "/ot" },
          { label: "Theatres" },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/ot">
                <ArrowLeft /> Day list
              </Link>
            </Button>
            {canSchedule ? <TheatreDialog /> : null}
          </>
        }
      />

      <Card>
        <CardContent className="p-0">
          {theatres.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">
              No theatres yet. Add the first room and it will appear on the day list.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Code</th>
                    <th className="px-3 py-2 text-left font-medium">Name</th>
                    <th className="px-3 py-2 text-left font-medium">Type</th>
                    <th className="px-3 py-2 text-left font-medium">Floor</th>
                    <th className="px-3 py-2 text-left font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Cases</th>
                    <th className="px-3 py-2 text-right font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {theatres.map((theatre) => (
                    <tr key={theatre.id} className="border-t">
                      <td className="px-3 py-2 font-mono">{theatre.code}</td>
                      <td className="px-3 py-2">{theatre.name}</td>
                      <td className="text-muted-foreground px-3 py-2 text-[11px]">
                        {theatre.type.toLowerCase().replace(/_/g, " ")}
                      </td>
                      <td className="text-muted-foreground px-3 py-2">{theatre.floor ?? "—"}</td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px]",
                            theatre.status === "AVAILABLE"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                              : theatre.status === "IN_USE"
                                ? "bg-violet-500/15 text-violet-700 dark:text-violet-400"
                                : "bg-muted text-muted-foreground"
                          )}
                        >
                          {theatre.status.toLowerCase().replace(/_/g, " ")}
                        </span>
                        {!theatre.isActive ? (
                          <span className="text-muted-foreground ml-1 text-[10px]">retired</span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {theatre._count.cases}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {canSchedule ? (
                          <TheatreDialog
                            theatre={{
                              id: theatre.id,
                              code: theatre.code,
                              name: theatre.name,
                              type: theatre.type,
                              status: theatre.status,
                              floor: theatre.floor,
                              isActive: theatre.isActive,
                            }}
                            trigger={
                              <Button size="xs" variant="ghost">
                                Edit
                              </Button>
                            }
                          />
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
