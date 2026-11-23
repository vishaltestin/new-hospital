import Link from "next/link"
import { FileQuestion } from "lucide-react"

import { Button } from "@/components/ui/button"

/** Rendered inside the shell when a record id doesn't exist or isn't visible. */
export default function AppNotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <div className="max-w-md space-y-5 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-lg bg-muted text-muted-foreground">
          <FileQuestion className="size-5" />
        </span>
        <div className="space-y-2">
          <h1 className="text-xl font-semibold tracking-[-0.02em]">Record not found</h1>
          <p className="text-sm text-muted-foreground">
            It may have been archived, merged, or belong to another facility. Search for the
            patient or record number instead.
          </p>
        </div>
        <div className="flex justify-center gap-2">
          <Button asChild>
            <Link href="/patients">Find a patient</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/dashboard">Dashboard</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
