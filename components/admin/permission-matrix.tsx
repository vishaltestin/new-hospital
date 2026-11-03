"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Save, Search, ShieldAlert } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { updateRolePermissions } from "@/lib/actions/admin"
import { PERMISSION_GROUPS } from "@/lib/rbac/permissions"
import { cn } from "@/lib/utils"

export function PermissionMatrix({
  roleId,
  initialPermissions,
  canEdit,
  isSystemRole,
}: {
  roleId: string
  initialPermissions: string[]
  canEdit: boolean
  isSystemRole: boolean
}) {
  const router = useRouter()
  const [selected, setSelected] = useState<Set<string>>(
    new Set(initialPermissions)
  )
  const [search, setSearch] = useState("")
  const [isPending, startTransition] = useTransition()

  const initialSet = useMemo(
    () => new Set(initialPermissions),
    [initialPermissions]
  )
  const dirty =
    selected.size !== initialSet.size ||
    [...selected].some((key) => !initialSet.has(key))

  const filteredGroups = PERMISSION_GROUPS.map((group) => ({
    ...group,
    permissions: group.permissions.filter((permission) => {
      if (!search.trim()) return true
      const term = search.toLowerCase()
      return (
        permission.label.toLowerCase().includes(term) ||
        permission.key.toLowerCase().includes(term) ||
        permission.group.toLowerCase().includes(term)
      )
    }),
  })).filter((group) => group.permissions.length > 0)

  function toggle(key: string) {
    if (!canEdit) return
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function toggleGroup(keys: string[], check: boolean) {
    if (!canEdit) return
    setSelected((current) => {
      const next = new Set(current)
      for (const key of keys) {
        if (check) next.add(key)
        else next.delete(key)
      }
      return next
    })
  }

  function save() {
    startTransition(async () => {
      const result = await updateRolePermissions({
        roleId,
        permissions: [...selected],
      })

      if (!result.ok) {
        toast.error(result.error)
        return
      }

      toast.success(result.message ?? "Permissions updated")
      router.refresh()
    })
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Filter permissions…"
            className="h-8 pl-8"
          />
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="font-normal tabular-nums">
            {selected.size} granted
          </Badge>
          {dirty ? (
            <Badge variant="outline" className="font-normal">
              Unsaved changes
            </Badge>
          ) : null}
          <Button
            size="sm"
            onClick={save}
            disabled={!canEdit || !dirty || isPending}
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Save />}
            Save permissions
          </Button>
        </div>
      </div>

      {!canEdit ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldAlert className="size-3.5" />
          You have read-only access to roles. The role:update permission is
          required to change this matrix.
        </p>
      ) : null}

      {isSystemRole ? (
        <p className="text-xs text-muted-foreground">
          This is a system role. Permissions can be tuned, but the role itself
          cannot be renamed or deleted.
        </p>
      ) : null}

      <ScrollArea className="h-[560px] rounded-lg border">
        <div className="divide-y">
          {filteredGroups.map((group) => {
            const keys = group.permissions.map((permission) => permission.key)
            const allChecked = keys.every((key) => selected.has(key))
            const someChecked = keys.some((key) => selected.has(key))

            return (
              <section key={group.name} className="p-3">
                <header className="mb-2 flex items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={
                        allChecked
                          ? true
                          : someChecked
                            ? "indeterminate"
                            : false
                      }
                      onCheckedChange={(next) =>
                        toggleGroup(keys, next === true)
                      }
                      disabled={!canEdit}
                    />
                    <span className="text-sm font-medium">{group.name}</span>
                    <Badge
                      variant="outline"
                      className="font-normal tabular-nums"
                    >
                      {keys.filter((key) => selected.has(key)).length}/
                      {keys.length}
                    </Badge>
                  </label>
                </header>

                <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
                  {group.permissions.map((permission) => (
                    <label
                      key={permission.key}
                      className={cn(
                        "flex cursor-pointer items-start gap-2 rounded px-1 py-0.5 hover:bg-muted/50",
                        !canEdit && "cursor-not-allowed opacity-80"
                      )}
                    >
                      <Checkbox
                        checked={selected.has(permission.key)}
                        onCheckedChange={() => toggle(permission.key)}
                        disabled={!canEdit}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="flex items-center gap-1.5 text-xs">
                          {permission.label}
                          {permission.isSensitive ? (
                            <Badge
                              variant="secondary"
                              className="px-1 py-0 text-[9px] font-normal"
                            >
                              sensitive
                            </Badge>
                          ) : null}
                        </span>
                        <code className="block text-[10px] text-muted-foreground">
                          {permission.key}
                        </code>
                      </span>
                    </label>
                  ))}
                </div>
                <Separator className="mt-3" />
              </section>
            )
          })}
        </div>
      </ScrollArea>
    </div>
  )
}
