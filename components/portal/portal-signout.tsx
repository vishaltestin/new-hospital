"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { LogOut } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { logoutAction } from "@/lib/actions/auth"
import { broadcastSignOut } from "@/components/auth/idle-logout"

export function PortalSignOut() {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await logoutAction()
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          broadcastSignOut()
          router.replace("/login")
          router.refresh()
        })
      }
    >
      <LogOut /> {isPending ? "Signing out…" : "Sign out"}
    </Button>
  )
}
