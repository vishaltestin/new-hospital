import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ScanLine } from "lucide-react"

import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/page-header"
import { ImagingExamDialog } from "@/components/diagnostics/catalog-dialogs"
import { requirePermission } from "@/lib/rbac/guard"
import { getImagingCatalogue } from "@/lib/queries/diagnostics"
import { formatCurrency } from "@/lib/format"
import { MODALITY_LABELS } from "@/lib/validation/diagnostics"

export const metadata: Metadata = { title: "Study catalogue" }
export const dynamic = "force-dynamic"

export default async function RadiologyCatalogPage() {
  const context = await requirePermission("radiology:read", { nextPath: "/radiology/catalog" })
  const exams = await getImagingCatalogue(context)
  const canManage = context.can("radiology:report")

  return (
    <div className="space-y-4">
      <PageHeader
        title="Imaging catalogue"
        description="Studies offered, modalities, preparation instructions and prices."
        icon={ScanLine}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Radiology", href: "/radiology" },
          { label: "Catalogue" },
        ]}
        actions={
          <>
            <Button asChild size="sm" variant="ghost">
              <Link href="/radiology">
                <ArrowLeft /> Worklist
              </Link>
            </Button>
            {canManage ? <ImagingExamDialog /> : null}
          </>
        }
      />

      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Study</th>
              <th className="px-3 py-2 text-left font-medium">Modality</th>
              <th className="px-3 py-2 text-left font-medium">Body part</th>
              <th className="px-3 py-2 text-left font-medium">Preparation</th>
              <th className="px-3 py-2 text-right font-medium">Price</th>
              <th className="px-3 py-2 text-right font-medium">TAT</th>
              <th className="px-3 py-2 text-right font-medium">Performed</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {exams.map((exam) => (
              <tr key={exam.id} className="hover:bg-muted/40">
                <td className="px-3 py-2">
                  <p className="font-medium">{exam.name}</p>
                  <p className="text-muted-foreground font-mono text-[10px]">{exam.code}</p>
                </td>
                <td className="px-3 py-2">
                  {MODALITY_LABELS[exam.modality as keyof typeof MODALITY_LABELS] ?? exam.modality}
                </td>
                <td className="text-muted-foreground px-3 py-2">{exam.bodyPart ?? "—"}</td>
                <td className="text-muted-foreground max-w-64 truncate px-3 py-2">
                  {exam.preparation ?? "—"}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatCurrency(exam.price, {
                    currency: context.organization?.currency ?? "INR",
                    locale: context.organization?.locale ?? "en-IN",
                  })}
                </td>
                <td className="text-muted-foreground px-3 py-2 text-right">{exam.tatHours}h</td>
                <td className="text-muted-foreground px-3 py-2 text-right">
                  {exam._count.studies}
                </td>
                <td className="px-3 py-2 text-right">
                  {canManage ? (
                    <ImagingExamDialog
                      exam={{
                        code: exam.code,
                        name: exam.name,
                        modality: exam.modality,
                        bodyPart: exam.bodyPart,
                        preparation: exam.preparation,
                        price: exam.price.toString(),
                        tatHours: exam.tatHours,
                        isActive: exam.isActive,
                      }}
                    />
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
