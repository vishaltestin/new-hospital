"use client"

import { useState, useTransition } from "react"
import { Check, Copy, Link2, Loader2, MailCheck } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { issuePasswordResetLink } from "@/lib/actions/password-reset"

/**
 * Helpdesk reset: emails the user a one-time link and shows it once here, for
 * when the user can't reach their inbox. The user picks their own password —
 * the administrator never learns it.
 */
export function ResetLinkDialog({
  user,
  onClose,
}: {
  user: { id: string; name: string; email: string }
  onClose: () => void
}) {
  const [isPending, startTransition] = useTransition()
  const [issued, setIssued] = useState<{ link: string; emailed: boolean; minutes: number } | null>(null)
  const [copied, setCopied] = useState(false)

  const issue = () =>
    startTransition(async () => {
      const result = await issuePasswordResetLink({ userId: user.id })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      setIssued({ link: result.data.link, emailed: result.data.emailed, minutes: result.data.expiresInMinutes })
      toast.success(result.message ?? "Reset link created")
    })

  const copy = async () => {
    if (!issued) return
    try {
      await navigator.clipboard.writeText(issued.link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Copy failed — select the link and copy it manually.")
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Send a reset link to {user.name}</DialogTitle>
          <DialogDescription>
            {user.name} chooses their own new password from the link. It works once and expires in
            30 minutes; any earlier link stops working.
          </DialogDescription>
        </DialogHeader>
        {issued ? (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-sm">
              <MailCheck className="size-4 text-emerald-600" />
              {issued.emailed
                ? `Emailed to ${user.email}.`
                : "Email delivery isn't configured on this server — hand the link over directly."}
            </p>
            <div className="flex gap-2">
              <Input readOnly value={issued.link} onFocus={(event) => event.target.select()} className="font-mono text-xs" />
              <Button variant="outline" onClick={copy} aria-label="Copy link">
                {copied ? <Check /> : <Copy />}
              </Button>
            </div>
            <p className="text-muted-foreground text-xs">
              Treat this like a password: share it only with {user.name}. Expires in {issued.minutes} minutes.
            </p>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {issued ? "Done" : "Cancel"}
          </Button>
          {issued ? null : (
            <Button onClick={issue} disabled={isPending}>
              {isPending ? <Loader2 className="animate-spin" /> : <Link2 />}
              Create and email link
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
