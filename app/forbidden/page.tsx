import type { Metadata } from "next"
import Link from "next/link"
import { ShieldAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export const metadata: Metadata = { title: "Access denied" }

export default async function ForbiddenPage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>
}) {
  const { denied } = await searchParams

  return (
    <main className="grid min-h-svh place-items-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 grid size-9 place-items-center rounded-lg bg-destructive/10 text-destructive">
            <ShieldAlert className="size-4" />
          </div>
          <CardTitle>Access denied</CardTitle>
          <CardDescription>
            Your role does not include permission to open this screen. The
            attempt has been recorded in the audit trail.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {denied ? (
            <div className="rounded-md border bg-muted p-3">
              <p className="text-xs text-muted-foreground">
                Required permission
              </p>
              <code className="text-xs text-destructive">{denied}</code>
            </div>
          ) : null}
          <div className="flex gap-2">
            <Button asChild className="flex-1">
              <Link href="/dashboard">Back to dashboard</Link>
            </Button>
            <Button asChild variant="outline" className="flex-1">
              <Link href="/profile">My access</Link>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            If you believe you need this access, ask an administrator to review
            your role.
          </p>
        </CardContent>
      </Card>
    </main>
  )
}
