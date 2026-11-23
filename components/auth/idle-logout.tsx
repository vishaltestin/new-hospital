"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Clock, LogOut } from "lucide-react"

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { logoutAction } from "@/lib/actions/auth"

const MINUTES = Number(process.env.NEXT_PUBLIC_IDLE_TIMEOUT_MINUTES ?? 15)
const TIMEOUT_MS = Number.isFinite(MINUTES) && MINUTES > 0 ? MINUTES * 60_000 : 0
const WARN_MS = Math.min(60_000, TIMEOUT_MS / 2)
const ACTIVITY_KEY = "hms:last-activity"
const SIGNED_OUT_KEY = "hms:signed-out"
const EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const

/** Tell every other open tab to leave too (they listen for this key). */
export function broadcastSignOut() {
  try {
    localStorage.setItem(SIGNED_OUT_KEY, String(Date.now()))
  } catch {
    /* private mode / storage disabled */
  }
}

function readShared(): number {
  try {
    return Number(localStorage.getItem(ACTIVITY_KEY)) || 0
  } catch {
    return 0
  }
}

/**
 * Signs a shared workstation out after a quiet spell (default 15 minutes,
 * NEXT_PUBLIC_IDLE_TIMEOUT_MINUTES; 0 turns it off). Activity in any tab keeps
 * every tab alive, a warning with a countdown comes up for the last minute,
 * and a sign-out in one tab closes the others. Clocks are wall-time, so a
 * laptop that slept past the limit signs out the moment it wakes.
 */
export function IdleLogout({ loginPath = "/login" }: { loginPath?: string }) {
  const [remaining, setRemaining] = useState<number | null>(null)
  const lastActivity = useRef(0)
  const leaving = useRef(false)

  const leave = useCallback(
    async (reason: "idle" | "elsewhere") => {
      if (leaving.current) return
      leaving.current = true
      if (reason === "idle") broadcastSignOut()
      try {
        await logoutAction()
      } catch {
        /* the session may already be gone */
      }
      const back = `${window.location.pathname}${window.location.search}`
      // A full page load on purpose: it drops every client cache holding PHI.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(
        `${loginPath}?reason=${reason === "idle" ? "idle" : "signed-out"}&callbackUrl=${encodeURIComponent(back)}`
      )
    },
    [loginPath]
  )

  const markActive = useCallback((force = false) => {
    const now = Date.now()
    // Pointer moves fire constantly; one write every few seconds is plenty.
    if (!force && now - lastActivity.current < 5_000) return
    lastActivity.current = now
    try {
      localStorage.setItem(ACTIVITY_KEY, String(now))
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    if (!TIMEOUT_MS) return
    markActive(true)

    const onActivity = () => markActive()
    const onStorage = (event: StorageEvent) => {
      if (event.key === SIGNED_OUT_KEY && event.newValue) void leave("elsewhere")
    }
    for (const name of EVENTS) window.addEventListener(name, onActivity, { passive: true })
    window.addEventListener("storage", onStorage)

    const timer = window.setInterval(() => {
      const last = Math.max(lastActivity.current, readShared())
      const left = TIMEOUT_MS - (Date.now() - last)
      if (left <= 0) {
        window.clearInterval(timer)
        void leave("idle")
        return
      }
      setRemaining(left <= WARN_MS ? left : null)
    }, 1_000)

    return () => {
      for (const name of EVENTS) window.removeEventListener(name, onActivity)
      window.removeEventListener("storage", onStorage)
      window.clearInterval(timer)
    }
  }, [leave, markActive])

  if (!TIMEOUT_MS) return null
  const seconds = remaining === null ? 0 : Math.ceil(remaining / 1000)

  return (
    <AlertDialog open={remaining !== null}>
      <AlertDialogContent className="sm:max-w-sm" data-testid="idle-warning">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <Clock className="size-4 text-amber-600" /> Still there?
          </AlertDialogTitle>
          <AlertDialogDescription>
            For patient privacy you&apos;ll be signed out in{" "}
            <span className="font-semibold tabular-nums text-foreground">{seconds}s</span> because this
            screen has been idle for {MINUTES} minutes. Unsaved changes in an open form will be lost.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => void leave("idle")}>
            <LogOut /> Sign out now
          </Button>
          <Button
            autoFocus
            onClick={() => {
              markActive(true)
              setRemaining(null)
            }}
          >
            Stay signed in
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
