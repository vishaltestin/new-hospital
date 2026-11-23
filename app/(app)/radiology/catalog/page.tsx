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
import { DataGrid } from "@/components/data-grid"

export const metadata: Metadata = { title: "Study catalogue" }
export const dynamic = "force-dynamic"

export default async function RadiologyCatalogPage() {
  const context = await requirePermission("radiology:read", {
    nextPath: "/radiology/catalog",
  })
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

      <DataGrid
        columns={[
          { id: "study", header: "Study", wrap: true },
          { id: "modality", header: "Modality" },
          { id: "body_part", header: "Body part" },
          { id: "preparation", header: "Preparation", wrap: true },
          { id: "price", header: "Price", align: "right" },
          { id: "tat", header: "TAT", align: "right" },
          { id: "performed", header: "Performed", align: "right" },
          { id: "actions", header: "", align: "right", sortable: false },
        ]}
        rows={exams.map((exam) => ({
          id: String(exam.id),
          className: "hover:bg-muted/40",
          cells: {
            study: (
              <>
                <p className="font-medium">{exam.name}</p>
                <p className="font-mono text-[10px] text-muted-foreground">
                  {exam.code}
                </p>
              </>
            ),
            modality: (
              <>
                {MODALITY_LABELS[
                  exam.modality as keyof typeof MODALITY_LABELS
                ] ?? exam.modality}
              </>
            ),
            body_part: <>{exam.bodyPart ?? "—"}</>,
            preparation: <>{exam.preparation ?? "—"}</>,
            price: (
              <>
                {formatCurrency(exam.price, {
                  currency: context.organization?.currency ?? "INR",
                  locale: context.organization?.locale ?? "en-IN",
                })}
              </>
            ),
            tat: <>{exam.tatHours}h</>,
            performed: <>{exam._count.studies}</>,
            actions: (
              <>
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
              </>
            ),
          },
        }))}
      />
    </div>
  )
}
