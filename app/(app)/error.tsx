"use client"

import { useEffect } from "react"
import Link from "next/link"
import { RotateCcw, TriangleAlert } from "lucide-react"

import { Button } from "@/components/ui/button"

/** Module-level error boundary: the shell stays usable, only the page fails. */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="max-w-md space-y-5 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-lg bg-destructive/10 text-destructive">
          <TriangleAlert className="size-5" />
        </span>
        <div className="space-y-2">
          <h1 className="text-xl font-semibold tracking-[-0.02em]">This screen didn&apos;t load</h1>
          <p className="text-sm text-muted-foreground">
            Something went wrong while fetching this page. Nothing you saved has been lost — try
            again, or head back to the dashboard.
          </p>
          {error.digest ? (
            <p className="font-mono text-[11px] text-muted-foreground">Reference {error.digest}</p>
          ) : null}
        </div>
        <div className="flex justify-center gap-2">
          <Button onClick={reset}>
            <RotateCcw /> Try again
          </Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard">Dashboard</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
