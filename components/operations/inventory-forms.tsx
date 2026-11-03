"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, PackagePlus, Plus, Send, SlidersHorizontal, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { Textarea } from "@/components/ui/textarea"
import { issueFromStore, recordStockMovement, upsertStoreItem } from "@/lib/actions/inventory"
import { STORE_ITEM_CATEGORIES, STORE_ITEM_CATEGORY_LABELS } from "@/lib/validation/operations"

export type StoreOption = { id: string; label: string }
export type ItemOption = {
  id: string
  label: string
  unit: string
  unitCost: number
  gstRate: number
}

type Line = { itemId: string; quantity: string }

/**
 * Draws stock for a ward or department. The whole issue is refused if any line
 * is short, so the form says what is short before you commit.
 */
export function IssueStockDialog({
  locations,
  items,
  wards,
  departments,
  trigger,
}: {
  locations: StoreOption[]
  items: ItemOption[]
  wards: StoreOption[]
  departments: StoreOption[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "")
  const [wardId, setWardId] = useState("none")
  const [departmentId, setDepartmentId] = useState("none")
  const [notes, setNotes] = useState("")
  const [lines, setLines] = useState<Line[]>([{ itemId: items[0]?.id ?? "", quantity: "1" }])

  const setLine = (index: number, patch: Partial<Line>) =>
    setLines((current) =>
      current.map((line, position) => (position === index ? { ...line, ...patch } : line))
    )

  const estimate = lines.reduce((sum, line) => {
    const item = items.find((row) => row.id === line.itemId)
    return sum + (item?.unitCost ?? 0) * (Number(line.quantity) || 0)
  }, 0)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Send /> Issue stock
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Issue from the store</DialogTitle>
          <DialogDescription>
            Stock leaves the shelf through this form, so the ledger and the ward know about it at
            the same moment.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Store</Label>
              <Select value={locationId} onValueChange={setLocationId}>
                <SelectTrigger>
                  <SelectValue placeholder="Pick a store" />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((location) => (
                    <SelectItem key={location.id} value={location.id}>
                      {location.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Issued to ward</Label>
              <Select value={wardId} onValueChange={setWardId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not a ward</SelectItem>
                  {wards.map((ward) => (
                    <SelectItem key={ward.id} value={ward.id}>
                      {ward.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Department (optional)</Label>
            <Select value={departmentId} onValueChange={setDepartmentId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No department</SelectItem>
                {departments.map((department) => (
                  <SelectItem key={department.id} value={department.id}>
                    {department.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Items</Label>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() =>
                  setLines((current) => [
                    ...current,
                    { itemId: items[0]?.id ?? "", quantity: "1" },
                  ])
                }
              >
                <Plus /> Add line
              </Button>
            </div>
            {lines.map((line, index) => (
              <div key={index} className="flex items-end gap-2">
                <div className="flex-1">
                  <Select
                    value={line.itemId}
                    onValueChange={(value) => setLine(index, { itemId: value })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Item" />
                    </SelectTrigger>
                    <SelectContent>
                      {items.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Input
                  className="w-20"
                  type="number"
                  min={1}
                  value={line.quantity}
                  onChange={(event) => setLine(index, { quantity: event.target.value })}
                />
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={lines.length === 1}
                  onClick={() =>
                    setLines((current) => current.filter((_, position) => position !== index))
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Note</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="What is it for?"
            />
          </div>

          <p className="text-muted-foreground text-xs">
            Value at last agreed cost: ₹{estimate.toLocaleString("en-IN")}
          </p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || !locationId || lines.some((line) => !line.itemId)}
            onClick={() =>
              startTransition(async () => {
                const result = await issueFromStore({
                  locationId,
                  wardId: wardId === "none" ? null : wardId,
                  departmentId: departmentId === "none" ? null : departmentId,
                  notes: notes || null,
                  lines: lines.map((line) => ({
                    itemId: line.itemId,
                    quantity: Number(line.quantity) || 0,
                  })),
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Issued")
                setOpen(false)
                setNotes("")
                setLines([{ itemId: items[0]?.id ?? "", quantity: "1" }])
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Send />}
            Issue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Receipt, return, wastage or a physical count against one item. */
export function StockMovementDialog({
  locations,
  items,
  defaultItemId,
  defaultLocationId,
  trigger,
}: {
  locations: StoreOption[]
  items: ItemOption[]
  defaultItemId?: string
  defaultLocationId?: string
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [itemId, setItemId] = useState(defaultItemId ?? items[0]?.id ?? "")
  const [locationId, setLocationId] = useState(defaultLocationId ?? locations[0]?.id ?? "")
  const [type, setType] = useState("RECEIPT")
  const [quantity, setQuantity] = useState("1")
  const [unitCost, setUnitCost] = useState("")
  const [notes, setNotes] = useState("")

  const isCount = type === "ADJUSTMENT"

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <SlidersHorizontal /> Adjust stock
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Stock movement</DialogTitle>
          <DialogDescription>
            A count states what is actually on the shelf; the difference from the book is derived.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Item</Label>
            <Select value={itemId} onValueChange={setItemId}>
              <SelectTrigger>
                <SelectValue placeholder="Item" />
              </SelectTrigger>
              <SelectContent>
                {items.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Store</Label>
              <Select value={locationId} onValueChange={setLocationId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((location) => (
                    <SelectItem key={location.id} value={location.id}>
                      {location.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Movement</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="RECEIPT">Receipt</SelectItem>
                  <SelectItem value="RETURN">Return to store</SelectItem>
                  <SelectItem value="WASTAGE">Wastage</SelectItem>
                  <SelectItem value="ADJUSTMENT">Physical count</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">{isCount ? "Counted quantity" : "Quantity"}</Label>
              <Input
                type="number"
                min={0}
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Unit cost (optional)</Label>
              <Input
                type="number"
                min={0}
                value={unitCost}
                onChange={(event) => setUnitCost(event.target.value)}
                placeholder="last agreed cost"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Note</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Why did the stock move?"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || !itemId || !locationId}
            onClick={() =>
              startTransition(async () => {
                const result = await recordStockMovement({
                  itemId,
                  locationId,
                  type,
                  quantity: Number(quantity) || 0,
                  unitCost: Number(unitCost) || 0,
                  notes: notes || null,
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Stock updated")
                setOpen(false)
                setNotes("")
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <SlidersHorizontal />}
            Record
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The item master: code, base unit, pack size and reorder level. */
export function StoreItemDialog({
  item,
  trigger,
}: {
  item?: {
    id: string
    code: string
    name: string
    category: string
    unit: string
    packSize: number
    reorderLevel: number
    unitCost: number
    gstRate: number
  }
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [form, setForm] = useState({
    code: item?.code ?? "",
    name: item?.name ?? "",
    category: item?.category ?? "CONSUMABLE",
    unit: item?.unit ?? "piece",
    packSize: String(item?.packSize ?? 1),
    reorderLevel: String(item?.reorderLevel ?? 0),
    unitCost: String(item?.unitCost ?? 0),
    gstRate: String(item?.gstRate ?? 12),
  })

  const set = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }))

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <PackagePlus /> New item
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{item ? "Edit item" : "New store item"}</DialogTitle>
          <DialogDescription>
            The reorder level is what puts the item on the replenishment queue, so set it in base
            units.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Code</Label>
            <Input value={form.code} onChange={(event) => set("code", event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input value={form.name} onChange={(event) => set("name", event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Category</Label>
            <Select value={form.category} onValueChange={(value) => set("category", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STORE_ITEM_CATEGORIES.map((category) => (
                  <SelectItem key={category} value={category}>
                    {STORE_ITEM_CATEGORY_LABELS[category]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Base unit</Label>
            <Input value={form.unit} onChange={(event) => set("unit", event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Pack size</Label>
            <Input
              type="number"
              min={1}
              value={form.packSize}
              onChange={(event) => set("packSize", event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Reorder level</Label>
            <Input
              type="number"
              min={0}
              value={form.reorderLevel}
              onChange={(event) => set("reorderLevel", event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Unit cost</Label>
            <Input
              type="number"
              min={0}
              value={form.unitCost}
              onChange={(event) => set("unitCost", event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">GST %</Label>
            <Input
              type="number"
              min={0}
              value={form.gstRate}
              onChange={(event) => set("gstRate", event.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                const result = await upsertStoreItem({
                  id: item?.id ?? null,
                  code: form.code,
                  name: form.name,
                  category: form.category,
                  unit: form.unit,
                  packSize: Number(form.packSize) || 1,
                  reorderLevel: Number(form.reorderLevel) || 0,
                  unitCost: Number(form.unitCost) || 0,
                  gstRate: Number(form.gstRate) || 0,
                  isActive: true,
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Saved")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <PackagePlus />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
