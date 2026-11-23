"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, MoreHorizontal, Pencil, Power, PowerOff } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  CreateDepartmentDialog,
  type EditableDepartment,
} from "@/components/admin/create-department-dialog"
import { toggleDepartmentActive } from "@/lib/actions/admin"

export function DepartmentActions({
  department,
  facilityId,
  isActive,
}: {
  department: EditableDepartment
  facilityId: string
  isActive: boolean
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [isPending, startTransition] = useTransition()

  function toggle() {
    startTransition(async () => {
      const result = await toggleDepartmentActive({ id: department.id, isActive: !isActive })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Saved")
      router.refresh()
    })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            className="-mr-1 text-muted-foreground"
            aria-label={`Actions for ${department.name}`}
          >
            {isPending ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil /> Edit details
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {isActive ? (
            <DropdownMenuItem variant="destructive" onSelect={toggle}>
              <PowerOff /> Deactivate
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={toggle}>
              <Power /> Reactivate
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {editing ? (
        <CreateDepartmentDialog
          facilityId={facilityId}
          department={department}
          open={editing}
          onOpenChange={setEditing}
        />
      ) : null}
    </>
  )
}
