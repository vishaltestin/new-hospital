import Link from "next/link"

import { LogoMark } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"

export default function NotFound() {
  return (
    <main className="grid min-h-svh place-items-center bg-background px-6">
      <div className="max-w-md space-y-6 text-center">
        <LogoMark className="mx-auto size-10" />
        <div className="space-y-2">
          <p className="font-mono text-xs tracking-widest text-muted-foreground">ERROR 404</p>
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">This page doesn&apos;t exist</h1>
          <p className="text-sm text-muted-foreground">
            The link may be outdated or mistyped.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard">Go to dashboard</Link>
        </Button>
      </div>
    </main>
  )
}
