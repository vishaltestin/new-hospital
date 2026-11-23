"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Trash2 } from "lucide-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { deleteRole } from "@/lib/actions/admin"

export function DeleteRoleButton({
  roleId,
  roleName,
  assignedUsers,
}: {
  roleId: string
  roleName: string
  assignedUsers: number
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const blocked = assignedUsers > 0

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="text-destructive hover:text-destructive"
          disabled={blocked}
          title={blocked ? `Reassign the ${assignedUsers} user(s) holding this role first` : undefined}
        >
          <Trash2 /> Delete role
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{roleName}”?</AlertDialogTitle>
          <AlertDialogDescription>
            The role and its permission set are removed permanently. Nobody currently holds it, so
            no one loses access. This is recorded in the audit log.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep role</AlertDialogCancel>
          <AlertDialogAction
            disabled={isPending}
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={(event) => {
              event.preventDefault()
              startTransition(async () => {
                const result = await deleteRole({ roleId })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(`Role “${roleName}” deleted`)
                router.push("/admin/roles")
                router.refresh()
              })
            }}
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
