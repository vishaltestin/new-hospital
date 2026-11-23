"use client"

import { cloneElement, isValidElement, useId, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  KeyRound,
  Link2,
  Loader2,
  MoreHorizontal,
  Pencil,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  UserX,
  Wand2,
} from "lucide-react"
import { toast } from "sonner"

import { adminResetTwoFactor } from "@/lib/actions/two-factor"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { resetUserPassword, setUserRoles, updateUser } from "@/lib/actions/users"
import { cn } from "@/lib/utils"
import { ResetLinkDialog } from "@/components/admin/reset-link-dialog"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useField, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"
import { updateUserSchema, resetUserPasswordSchema } from "@/lib/validation/user"

export interface UserActionTarget {
  id: string
  name: string
  email: string
  phone: string | null
  employeeCode: string | null
  designation: string | null
  speciality?: string | null
  status: "INVITED" | "ACTIVE" | "SUSPENDED" | "INACTIVE"
  twoFactorEnabled?: boolean
  department: { id: string; name: string } | null
  roles: {
    scope?: "ALL" | "DEPARTMENT" | "OWN"
    departmentId?: string | null
    role: { id: string; name: string; slug: string }
  }[]
}

export interface UserActionOptions {
  roles: { id: string; name: string; description: string | null }[]
  departments: { id: string; name: string }[]
  currentUserId: string
  canUpdate: boolean
  canAssign: boolean
  canReset: boolean
}

type DialogKind = "edit" | "roles" | "password" | "link" | "2fa" | null

export function UserRowActions({
  user,
  options,
}: {
  user: UserActionTarget
  options: UserActionOptions
}) {
  const [dialog, setDialog] = useState<DialogKind>(null)
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const isSelf = user.id === options.currentUserId

  const anything = options.canUpdate || options.canAssign || options.canReset
  if (!anything) return null

  function toggleStatus() {
    const next = user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE"
    startTransition(async () => {
      const result = await updateUser({
        id: user.id,
        name: user.name,
        phone: user.phone ?? undefined,
        employeeCode: user.employeeCode ?? "",
        designation: user.designation ?? "",
        speciality: user.speciality ?? "",
        departmentId: user.department?.id ?? "",
        status: next,
      })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(
        next === "ACTIVE"
          ? `${user.name} can sign in again.`
          : `${user.name} is suspended and has been signed out everywhere.`
      )
      router.refresh()
    })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.name}`}>
            {isPending ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">
            {user.email}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {options.canUpdate ? (
            <DropdownMenuItem onSelect={() => setDialog("edit")}>
              <Pencil /> Edit details
            </DropdownMenuItem>
          ) : null}
          {options.canAssign ? (
            <DropdownMenuItem disabled={isSelf} onSelect={() => setDialog("roles")}>
              <ShieldCheck /> Manage roles
            </DropdownMenuItem>
          ) : null}
          {options.canReset ? (
            <DropdownMenuItem onSelect={() => setDialog("password")}>
              <KeyRound /> Set a new password
            </DropdownMenuItem>
          ) : null}
          {options.canReset && user.status === "ACTIVE" ? (
            <DropdownMenuItem onSelect={() => setDialog("link")}>
              <Link2 /> Send reset link
            </DropdownMenuItem>
          ) : null}
          {options.canReset && user.twoFactorEnabled && !isSelf ? (
            <DropdownMenuItem onSelect={() => setDialog("2fa")}>
              <ShieldOff /> Reset two-factor
            </DropdownMenuItem>
          ) : null}
          {options.canUpdate && !isSelf ? (
            <>
              <DropdownMenuSeparator />
              {user.status === "ACTIVE" ? (
                <DropdownMenuItem variant="destructive" onSelect={toggleStatus}>
                  <UserX /> Suspend access
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onSelect={toggleStatus}>
                  <UserCheck /> {user.status === "INVITED" ? "Activate account" : "Reactivate"}
                </DropdownMenuItem>
              )}
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      {dialog === "edit" ? (
        <EditUserDialog user={user} options={options} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === "roles" ? (
        <RolesDialog user={user} options={options} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === "password" ? (
        <PasswordDialog user={user} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === "link" ? (
        <ResetLinkDialog user={user} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === "2fa" ? (
        <ResetTwoFactorDialog user={user} onClose={() => setDialog(null)} />
      ) : null}
    </>
  )
}

function EditUserDialog({
  user,
  options,
  onClose,
}: {
  user: UserActionTarget
  options: UserActionOptions
  onClose: () => void
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [errors, setErrors] = useState<Record<string, string[]>>({})
  const fm = useZodForm(updateUserSchema, { defaultValues: {
    name: user.name,
    phone: user.phone ?? "",
    employeeCode: user.employeeCode ?? "",
    designation: user.designation ?? "",
    speciality: user.speciality ?? "",
    departmentId: user.department?.id ?? "",
    status: user.status,
  } })
  const [values, setValues] = useFormValues(fm)
  const isSelf = user.id === options.currentUserId

  function set<K extends keyof typeof values>(key: K, value: (typeof values)[K]) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  const submit = (event: React.FormEvent) => fm.handleSubmit(() => {
    event.preventDefault()
    startTransition(async () => {
      const result = await updateUser({ id: user.id, ...values })
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {})
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success("User details saved.")
      onClose()
      router.refresh()
    })
  })(event)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <FormErrorSummary control={fm.control} names={["departmentId"]} />
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Edit staff account</DialogTitle>
            <DialogDescription>{user.email}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" error={errors.name} className="sm:col-span-2">
              <Input value={values.name} onChange={(e) => set("name", e.target.value)} required />
              <FieldError control={fm.control} name="name" />
            </Field>
            <Field label="Mobile" error={errors.phone}>
              <Input value={values.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" />
              <FieldError control={fm.control} name="phone" />
            </Field>
            <Field label="Employee code" error={errors.employeeCode}>
              <Input value={values.employeeCode} onChange={(e) => set("employeeCode", e.target.value)} />
              <FieldError control={fm.control} name="employeeCode" />
            </Field>
            <Field label="Designation" error={errors.designation}>
              <Input value={values.designation} onChange={(e) => set("designation", e.target.value)} />
              <FieldError control={fm.control} name="designation" />
            </Field>
            <Field label="Speciality" error={errors.speciality}>
              <Input value={values.speciality} onChange={(e) => set("speciality", e.target.value)} />
              <FieldError control={fm.control} name="speciality" />
            </Field>
            <Field label="Department" error={errors.departmentId}>
              <Select
                value={values.departmentId || "none"}
                onValueChange={(value) => set("departmentId", value === "none" ? "" : value)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No department</SelectItem>
                  {options.departments.map((department) => (
                    <SelectItem key={department.id} value={department.id}>
                      {department.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Account status" error={errors.status}>
              <Select
                value={values.status}
                disabled={isSelf}
                onValueChange={(value) => set("status", value as typeof values.status)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="INVITED">Invited</SelectItem>
                  <SelectItem value="SUSPENDED">Suspended</SelectItem>
                  <SelectItem value="INACTIVE">Inactive</SelectItem>
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="status" />
            </Field>
          </div>
          {values.status !== "ACTIVE" && user.status === "ACTIVE" ? (
            <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              Saving will sign this person out of every device immediately.
            </p>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? <Loader2 className="animate-spin" /> : null} Save changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function RolesDialog({
  user,
  options,
  onClose,
}: {
  user: UserActionTarget
  options: UserActionOptions
  onClose: () => void
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [selected, setSelected] = useState<
    Record<string, { scope: "ALL" | "DEPARTMENT" | "OWN"; departmentId: string | null }>
  >(() =>
    Object.fromEntries(
      user.roles.map((assignment) => [
        assignment.role.id,
        { scope: assignment.scope ?? "ALL", departmentId: assignment.departmentId ?? null },
      ])
    )
  )

  function toggle(roleId: string, checked: boolean) {
    setSelected((current) => {
      const next = { ...current }
      if (checked) next[roleId] = { scope: "ALL", departmentId: null }
      else delete next[roleId]
      return next
    })
  }

  function submit() {
    const assignments = Object.entries(selected).map(([roleId, value]) => ({
      roleId,
      scope: value.scope,
      departmentId: value.scope === "DEPARTMENT" ? value.departmentId : null,
    }))
    if (assignments.length === 0) {
      toast.error("A user needs at least one role.")
      return
    }
    if (assignments.some((entry) => entry.scope === "DEPARTMENT" && !entry.departmentId)) {
      toast.error("Choose a department for department-scoped roles.")
      return
    }
    startTransition(async () => {
      const result = await setUserRoles({ userId: user.id, assignments })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success("Roles updated. The change applies to their next request.")
      onClose()
      router.refresh()
    })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Roles for {user.name}</DialogTitle>
          <DialogDescription>
            Permissions are the union of every role. Scope narrows a role to one department or to the
            user&apos;s own records.
          </DialogDescription>
        </DialogHeader>

        <div className="scrollbar-thin -mx-1 max-h-[52vh] space-y-1.5 overflow-y-auto px-1">
          {options.roles.map((role) => {
            const entry = selected[role.id]
            return (
              <div
                key={role.id}
                className={cn(
                  "rounded-lg border px-3 py-2.5 transition-colors",
                  entry ? "border-primary/30 bg-accent/40" : "hover:bg-muted/50"
                )}
              >
                <label className="flex cursor-pointer items-start gap-3">
                  <Checkbox
                    checked={Boolean(entry)}
                    onCheckedChange={(checked) => toggle(role.id, checked === true)}
                    className="mt-0.5"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{role.name}</span>
                    {role.description ? (
                      <span className="block text-xs text-muted-foreground">{role.description}</span>
                    ) : null}
                  </span>
                </label>
                {entry ? (
                  <div className="mt-2 grid gap-2 pl-7 sm:grid-cols-2">
                    <Select
                      value={entry.scope}
                      onValueChange={(scope) =>
                        setSelected((current) => ({
                          ...current,
                          [role.id]: { ...entry, scope: scope as typeof entry.scope },
                        }))
                      }
                    >
                      <SelectTrigger size="sm" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">Hospital-wide</SelectItem>
                        <SelectItem value="DEPARTMENT">One department</SelectItem>
                        <SelectItem value="OWN">Own records only</SelectItem>
                      </SelectContent>
                    </Select>
                    {entry.scope === "DEPARTMENT" ? (
                      <Select
                        value={entry.departmentId ?? undefined}
                        onValueChange={(departmentId) =>
                          setSelected((current) => ({
                            ...current,
                            [role.id]: { ...entry, departmentId },
                          }))
                        }
                      >
                        <SelectTrigger size="sm" className="w-full">
                          <SelectValue placeholder="Department…" />
                        </SelectTrigger>
                        <SelectContent>
                          {options.departments.map((department) => (
                            <SelectItem key={department.id} value={department.id}>
                              {department.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : null}
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={submit} disabled={isPending}>
            {isPending ? <Loader2 className="animate-spin" /> : null} Save roles
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function generatePassword() {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
  const lower = "abcdefghijkmnpqrstuvwxyz"
  const digits = "23456789"
  const symbols = "#@$%&*!"
  const all = upper + lower + digits + symbols
  const bytes = new Uint32Array(14)
  crypto.getRandomValues(bytes)
  const chars = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    digits[bytes[2] % digits.length],
    symbols[bytes[3] % symbols.length],
    ...Array.from(bytes.slice(4), (value) => all[value % all.length]),
  ]
  return chars.sort(() => (crypto.getRandomValues(new Uint8Array(1))[0] > 127 ? 1 : -1)).join("")
}

function PasswordDialog({ user, onClose }: { user: UserActionTarget; onClose: () => void }) {
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(resetUserPasswordSchema, {
    defaultValues: {
      newPassword: "",
      forceLogout: true,
    },
  })
  const [password, setPassword] = useField(fm, "newPassword")
  const [forceLogout, setForceLogout] = useField(fm, "forceLogout")
  const [errors, setErrors] = useState<string[]>([])

  const submit = (event: React.FormEvent) => fm.handleSubmit(() => {
    event.preventDefault()
    startTransition(async () => {
      const result = await resetUserPassword({ userId: user.id, newPassword: password, forceLogout })
      if (!result.ok) {
        setErrors(result.fieldErrors?.newPassword ?? [result.error])
        return
      }
      toast.success(`Password reset for ${user.name}. Share it through a secure channel.`)
      onClose()
    })
  })(event)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <FormErrorSummary control={fm.control} names={["forceLogout"]} />
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>
              Set a temporary password for {user.name}. Failed-attempt locks are cleared.
            </DialogDescription>
          </DialogHeader>
          <Field label="New password" error={errors}>
            <div className="flex gap-2">
              <Input
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                  setErrors([])
                }}
                className="font-mono"
                autoComplete="new-password"
                required
              />
              <FieldError control={fm.control} name="newPassword" />
              <Button type="button" variant="outline" onClick={() => setPassword(generatePassword())}>
                <Wand2 /> Generate
              </Button>
            </div>
          </Field>
          <label className="flex items-center gap-2.5 text-sm">
            <Checkbox checked={forceLogout} onCheckedChange={(checked) => setForceLogout(checked === true)} />
            Sign them out of all active sessions
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || password.length === 0}>
              {isPending ? <Loader2 className="animate-spin" /> : <KeyRound />} Reset password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Field({
  label,
  error,
  className,
  children,
}: {
  label: string
  error?: string[]
  className?: string
  children: React.ReactNode
}) {
  const id = useId()
  const control = isValidElement<{ id?: string }>(children)
    ? cloneElement(children, { id: children.props.id ?? id })
    : children
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id} className="text-xs font-medium">{label}</Label>
      {control}
      {error && error.length > 0 ? (
        <p className="text-xs text-destructive">{error[0]}</p>
      ) : null}
    </div>
  )
}

function ResetTwoFactorDialog({ user, onClose }: { user: UserActionTarget; onClose: () => void }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  function confirm() {
    startTransition(async () => {
      const result = await adminResetTwoFactor({ userId: user.id })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Two-factor sign-in reset")
      onClose()
      router.refresh()
    })
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reset two-factor sign-in?</DialogTitle>
          <DialogDescription>
            For when {user.name} has lost their phone and their recovery codes. Their authenticator
            link and recovery codes stop working, they are signed out everywhere, and they can sign in
            with just their password and set it up again from their profile. Confirm who you are
            talking to before you do this.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" onClick={confirm} disabled={isPending}>
            {isPending ? <Loader2 className="animate-spin" /> : <ShieldOff />} Reset two-factor
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
