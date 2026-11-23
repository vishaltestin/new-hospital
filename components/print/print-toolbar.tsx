"use client"

import { useRouter } from "next/navigation"
import { ArrowLeft, Printer } from "lucide-react"

import { Button } from "@/components/ui/button"

/** Screen-only toolbar; hidden on paper. */
export function PrintToolbar({
  title,
  backHref,
}: {
  title: string
  backHref?: string
}) {
  const router = useRouter()
  return (
    <div className="sticky top-0 z-10 border-b border-neutral-200 bg-white/90 backdrop-blur print:hidden">
      <div className="mx-auto flex h-14 max-w-[210mm] items-center justify-between gap-3 px-2">
        <Button
          variant="ghost"
          size="sm"
          className="text-neutral-700"
          onClick={() => (backHref ? router.push(backHref) : router.back())}
        >
          <ArrowLeft /> Back
        </Button>
        <p className="truncate text-sm font-medium text-neutral-700">{title}</p>
        <Button size="sm" onClick={() => window.print()}>
          <Printer /> Print / Save PDF
        </Button>
      </div>
    </div>
  )
}
