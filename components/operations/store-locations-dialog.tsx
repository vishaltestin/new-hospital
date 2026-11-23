"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Pencil, Plus, Warehouse } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { FieldError } from "@/components/forms/field-error"
import { upsertStoreLocation } from "@/lib/actions/inventory"
import { applyServerErrors, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"
import { storeLocationSchema } from "@/lib/validation/operations"

export type StoreLocationRow = {
  id: string
  code: string
  name: string
  wardId: string | null
  isActive: boolean
}

const NO_WARD = "__none"
const EMPTY = { id: "", code: "", name: "", wardId: "", isActive: true }

/** Lists every store (active or not) with an add/edit form alongside. */
export function StoreLocationsDialog({
  stores,
  wards,
}: {
  stores: StoreLocationRow[]
  wards: { id: string; label: string }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(storeLocationSchema, { defaultValues: EMPTY })
  const [form, setForm] = useFormValues(fm)
  const editing = stores.find((store) => store.id === form.id) ?? null

  const edit = (store: StoreLocationRow | null) => {
    fm.reset(
      store
        ? { id: store.id, code: store.code, name: store.name, wardId: store.wardId ?? "", isActive: store.isActive }
        : EMPTY
    )
  }

  const submit = fm.handleSubmit(() =>
    startTransition(async () => {
      const result = await upsertStoreLocation({
        id: form.id || null,
        code: form.code.trim(),
        name: form.name.trim(),
        wardId: form.wardId || null,
        isActive: form.isActive,
      })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Store saved")
      edit(null)
      router.refresh()
    })
  )

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) edit(null)
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <Warehouse /> Stores
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Store locations</DialogTitle>
          <DialogDescription>
            Each store keeps its own shelf balance. A deactivated store keeps its history but
            stops appearing in issue and receipt forms.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-[1fr_1.1fr]">
          <div className="max-h-80 space-y-1 overflow-y-auto">
            {stores.length === 0 ? (
              <p className="text-muted-foreground text-sm">No stores yet — add the first one.</p>
            ) : (
              stores.map((store) => (
                <button
                  key={store.id}
                  type="button"
                  onClick={() => edit(store)}
                  className={
                    "hover:bg-muted/60 flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left text-sm " +
                    (store.id === form.id ? "border-primary bg-primary/5" : "")
                  }
                >
                  <span className="font-mono text-xs">{store.code}</span>
                  <span className="min-w-0 flex-1 truncate">{store.name}</span>
                  {store.isActive ? null : <Badge variant="secondary">Inactive</Badge>}
                  <Pencil className="text-muted-foreground size-3.5" />
                </button>
              ))
            )}
          </div>

          <div className="space-y-3 rounded-md border p-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">{editing ? `Edit ${editing.code}` : "New store"}</p>
              {editing ? (
                <Button size="xs" variant="ghost" onClick={() => edit(null)}>
                  <Plus /> New instead
                </Button>
              ) : null}
            </div>
            <div className="grid grid-cols-[7rem_1fr] gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="store-code">Code</Label>
                <Input
                  id="store-code"
                  value={form.code}
                  onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })}
                  placeholder="MAIN"
                />
                <FieldError control={fm.control} name="code" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="store-name">Name</Label>
                <Input
                  id="store-name"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="Central stores"
                />
                <FieldError control={fm.control} name="name" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Serves ward (optional)</Label>
              <Select
                value={form.wardId || NO_WARD}
                onValueChange={(value) => setForm({ ...form, wardId: value === NO_WARD ? "" : value })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_WARD}>Hospital-wide</SelectItem>
                  {wards.map((ward) => (
                    <SelectItem key={ward.id} value={ward.id}>
                      {ward.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="flex items-center justify-between gap-2 text-sm">
              Active
              <Switch
                checked={form.isActive}
                onCheckedChange={(value) => setForm({ ...form, isActive: value })}
              />
            </label>
            <Button className="w-full" onClick={submit} disabled={isPending}>
              {isPending ? <Loader2 className="animate-spin" /> : <Warehouse />}
              {editing ? "Save changes" : "Add store"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
