"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  Check,
  FileText,
  Loader2,
  PackageCheck,
  Plus,
  RotateCcw,
  Send,
  ShoppingCart,
  Trash2,
  Truck,
  X,
} from "lucide-react"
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
import {
  actOnPurchaseOrder,
  createPurchaseOrder,
  createRequisition,
  decideRequisition,
  postGoodsReceipt,
  reverseGoodsReceipt,
  upsertVendor,
} from "@/lib/actions/procurement"
import { STORE_ITEM_CATEGORIES, STORE_ITEM_CATEGORY_LABELS, vendorSchema, requisitionSchema, requisitionDecisionSchema, purchaseOrderSchema, goodsReceiptSchema } from "@/lib/validation/operations"
import type { ItemOption, StoreOption } from "@/components/operations/inventory-forms"
import { FieldError, FormErrorSummary } from "@/components/forms/field-error"
import { applyServerErrors, useField, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"

export type VendorOption = { id: string; label: string }

export function VendorDialog({
  vendor,
  trigger,
}: {
  vendor?: {
    id: string
    code: string
    name: string
    category: string
    contactName: string | null
    phone: string | null
    email: string | null
    gstin: string | null
    paymentTermDays: number
    rating: number
  }
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(vendorSchema, { defaultValues: {
    code: vendor?.code ?? "",
    name: vendor?.name ?? "",
    category: vendor?.category ?? "OTHER",
    contactName: vendor?.contactName ?? "",
    phone: vendor?.phone ?? "",
    email: vendor?.email ?? "",
    gstin: vendor?.gstin ?? "",
    paymentTermDays: String(vendor?.paymentTermDays ?? 30),
    rating: String(vendor?.rating ?? 3),
  } })
  const [form, setForm] = useFormValues(fm)

  const set = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }))

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <Truck /> New vendor
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{vendor ? "Edit vendor" : "New vendor"}</DialogTitle>
          <DialogDescription>
            The payment term decides the credit the store is given on every receipt.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Code</Label>
            <Input value={form.code} onChange={(event) => set("code", event.target.value)} />
            <FieldError control={fm.control} name="code" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input value={form.name} onChange={(event) => set("name", event.target.value)} />
            <FieldError control={fm.control} name="name" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Supplies</Label>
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
            <FieldError control={fm.control} name="category" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Contact</Label>
            <Input
              value={form.contactName}
              onChange={(event) => set("contactName", event.target.value)}
            />
            <FieldError control={fm.control} name="contactName" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Phone</Label>
            <Input value={form.phone} onChange={(event) => set("phone", event.target.value)} />
            <FieldError control={fm.control} name="phone" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Email</Label>
            <Input value={form.email} onChange={(event) => set("email", event.target.value)} />
            <FieldError control={fm.control} name="email" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">GSTIN</Label>
            <Input value={form.gstin} onChange={(event) => set("gstin", event.target.value)} />
            <FieldError control={fm.control} name="gstin" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Credit days</Label>
            <Input
              type="number"
              min={0}
              value={form.paymentTermDays}
              onChange={(event) => set("paymentTermDays", event.target.value)}
            />
            <FieldError control={fm.control} name="paymentTermDays" />
          </div>
        </div>

        <FormErrorSummary control={fm.control} names={["rating"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertVendor({
                  id: vendor?.id ?? null,
                  code: form.code,
                  name: form.name,
                  category: form.category,
                  contactName: form.contactName || null,
                  phone: form.phone || null,
                  email: form.email || null,
                  gstin: form.gstin || null,
                  paymentTermDays: Number(form.paymentTermDays) || 30,
                  rating: Number(form.rating) || 3,
                  isActive: true,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Truck />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

type ReqLine = { itemId: string; quantity: string; estimatedCost: string }

export function RequisitionDialog({
  items,
  departments,
  suggestions,
  trigger,
}: {
  items: ItemOption[]
  departments: StoreOption[]
  suggestions?: { itemId: string; name: string; suggestedQty: number; unitCost: number }[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(requisitionSchema, {
    defaultValues: {
      departmentId: "none",
      justification: "",
      lines: [{ itemId: items[0]?.id ?? "", quantity: "1", estimatedCost: "" }] as ReqLine[],
    },
  })
  const [departmentId, setDepartmentId] = useField(fm, "departmentId")
  const [neededBy, setNeededBy] = useState("")
  const [justification, setJustification] = useField(fm, "justification")
  const [lines, setLines] = useField(fm, "lines")

  const setLine = (index: number, patch: Partial<ReqLine>) =>
    setLines((current) =>
      current.map((line, position) => (position === index ? { ...line, ...patch } : line))
    )

  const estimate = lines.reduce(
    (sum, line) =>
      sum +
      (Number(line.estimatedCost) ||
        (items.find((item) => item.id === line.itemId)?.unitCost ?? 0)) *
        (Number(line.quantity) || 0),
    0
  )

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <FileText /> New requisition
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Purchase requisition</DialogTitle>
          <DialogDescription>
            A requisition is approved by someone else before it becomes an order.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {suggestions && suggestions.length > 0 ? (
            <div className="rounded-md border bg-muted/40 p-2">
              <p className="mb-1 text-[11px] font-medium">Suggested from the reorder queue</p>
              <div className="flex flex-wrap gap-1">
                {suggestions.slice(0, 8).map((suggestion) => (
                  <Button
                    key={suggestion.itemId}
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() =>
                      setLines((current) => [
                        ...current.filter((line) => line.itemId !== suggestion.itemId),
                        {
                          itemId: suggestion.itemId,
                          quantity: String(suggestion.suggestedQty),
                          estimatedCost: String(suggestion.unitCost),
                        },
                      ])
                    }
                  >
                    <Plus /> {suggestion.name} · {suggestion.suggestedQty}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Department</Label>
              <Select value={departmentId} onValueChange={setDepartmentId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Central</SelectItem>
                  {departments.map((department) => (
                    <SelectItem key={department.id} value={department.id}>
                      {department.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="departmentId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Needed by</Label>
              <Input
                type="date"
                value={neededBy}
                onChange={(event) => setNeededBy(event.target.value)}
              />
            </div>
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
                    { itemId: items[0]?.id ?? "", quantity: "1", estimatedCost: "" },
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
                  className="w-16"
                  type="number"
                  min={1}
                  value={line.quantity}
                  onChange={(event) => setLine(index, { quantity: event.target.value })}
                />
                <Input
                  className="w-24"
                  type="number"
                  min={0}
                  placeholder="est. cost"
                  value={line.estimatedCost}
                  onChange={(event) => setLine(index, { estimatedCost: event.target.value })}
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
            <Label className="text-xs">Justification</Label>
            <Textarea
              rows={2}
              value={justification}
              onChange={(event) => setJustification(event.target.value)}
              placeholder="Why is this needed?"
            />
            <FieldError control={fm.control} name="justification" />
          </div>

          <p className="text-muted-foreground text-xs">
            Estimated: ₹{estimate.toLocaleString("en-IN")}
          </p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="outline"
            disabled={isPending || lines.some((line) => !line.itemId)}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await createRequisition({
                  departmentId: departmentId === "none" ? null : departmentId,
                  neededByISO: neededBy || null,
                  justification: justification || null,
                  submit: false,
                  lines: lines.map((line) => ({
                    itemId: line.itemId,
                    quantity: Number(line.quantity) || 0,
                    estimatedCost:
                      Number(line.estimatedCost) ||
                      items.find((item) => item.id === line.itemId)?.unitCost ||
                      0,
                  })),
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Draft saved")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            Save draft
          </Button>
          <Button
            disabled={isPending || lines.some((line) => !line.itemId)}
            onClick={() =>
              startTransition(async () => {
                const result = await createRequisition({
                  departmentId: departmentId === "none" ? null : departmentId,
                  neededByISO: neededBy || null,
                  justification: justification || null,
                  submit: true,
                  lines: lines.map((line) => ({
                    itemId: line.itemId,
                    quantity: Number(line.quantity) || 0,
                    estimatedCost:
                      Number(line.estimatedCost) ||
                      items.find((item) => item.id === line.itemId)?.unitCost ||
                      0,
                  })),
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Submitted")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Send />}
            Submit for approval
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function RequisitionDecision({
  requisitionId,
  requisitionNo,
}: {
  requisitionId: string
  requisitionNo: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const fm = useZodForm(requisitionDecisionSchema, {
    defaultValues: {
      note: "",
    },
  })
  const [note, setNote] = useField(fm, "note")

  const decide = (decision: "APPROVE" | "REJECT", reason?: string) => fm.handleSubmit(() => ((decision: "APPROVE" | "REJECT", reason?: string) =>
    startTransition(async () => {
      const result = await decideRequisition({ requisitionId, decision, note: reason ?? null })
      if (!result.ok) {
        if (!applyServerErrors(fm, result)) toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Recorded")
      setOpen(false)
      setNote("")
      router.refresh()
    }))(decision, reason))()

  return (
    <div className="flex items-center gap-1">
      <Button size="xs" variant="outline" disabled={isPending} onClick={() => decide("APPROVE")}>
        {isPending ? <Loader2 className="animate-spin" /> : <Check />} Approve
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="xs" variant="ghost">
            <X /> Reject
          </Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Reject {requisitionNo}</DialogTitle>
            <DialogDescription>
              The department is told why, so it does not resubmit the same request.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Reason for rejection"
          />
          <FieldError control={fm.control} name="note" />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={isPending} onClick={() => decide("REJECT", note)}>
              Reject requisition
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

type OrderLine = { itemId: string; quantity: string; unitPrice: string; taxRate: string }

export function PurchaseOrderDialog({
  items,
  vendors,
  requisition,
  trigger,
}: {
  items: ItemOption[]
  vendors: VendorOption[]
  requisition?: {
    id: string
    requisitionNo: string
    lines: { itemId: string; quantity: number; estimatedCost: number }[]
  }
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(purchaseOrderSchema, {
    defaultValues: {
      vendorId: vendors[0]?.id ?? "",
      notes: "",
      lines: requisition && requisition.lines.length > 0
      ? requisition.lines.map((line) => ({
          itemId: line.itemId,
          quantity: String(line.quantity),
          unitPrice: String(line.estimatedCost ?? 0),
          taxRate: "12",
        }))
      : [{ itemId: items[0]?.id ?? "", quantity: "1", unitPrice: "0", taxRate: "12" }] as OrderLine[],
    },
  })
  const [vendorId, setVendorId] = useField(fm, "vendorId")
  const [expectedAt, setExpectedAt] = useState("")
  const [freight, setFreight] = useState("0")
  const [notes, setNotes] = useField(fm, "notes")
  const [lines, setLines] = useField(fm, "lines")

  const setLine = (index: number, patch: Partial<OrderLine>) =>
    setLines((current) =>
      current.map((line, position) => (position === index ? { ...line, ...patch } : line))
    )

  const subtotal = lines.reduce(
    (sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0),
    0
  )
  const tax = lines.reduce(
    (sum, line) =>
      sum +
      ((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) * (Number(line.taxRate) || 0)) /
        100,
    0
  )
  const total = subtotal + tax + (Number(freight) || 0)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <ShoppingCart /> New order
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {requisition ? `Order against ${requisition.requisitionNo}` : "Purchase order"}
          </DialogTitle>
          <DialogDescription>
            Prices are entered per line; the order total is computed from them and cannot be typed
            over.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Vendor</Label>
              <Select value={vendorId} onValueChange={setVendorId}>
                <SelectTrigger>
                  <SelectValue placeholder="Pick a vendor" />
                </SelectTrigger>
                <SelectContent>
                  {vendors.map((vendor) => (
                    <SelectItem key={vendor.id} value={vendor.id}>
                      {vendor.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="vendorId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Expected</Label>
              <Input
                type="date"
                value={expectedAt}
                onChange={(event) => setExpectedAt(event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Lines</Label>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() =>
                  setLines((current) => [
                    ...current,
                    { itemId: items[0]?.id ?? "", quantity: "1", unitPrice: "0", taxRate: "12" },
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
                  className="w-14"
                  type="number"
                  min={1}
                  value={line.quantity}
                  onChange={(event) => setLine(index, { quantity: event.target.value })}
                />
                <Input
                  className="w-20"
                  type="number"
                  min={0}
                  placeholder="price"
                  value={line.unitPrice}
                  onChange={(event) => setLine(index, { unitPrice: event.target.value })}
                />
                <Input
                  className="w-14"
                  type="number"
                  min={0}
                  value={line.taxRate}
                  onChange={(event) => setLine(index, { taxRate: event.target.value })}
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

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Freight</Label>
              <Input
                type="number"
                min={0}
                value={freight}
                onChange={(event) => setFreight(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Note</Label>
              <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
              <FieldError control={fm.control} name="notes" />
            </div>
          </div>

          <div className="rounded-md border bg-muted/40 p-2 text-xs">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span className="tabular-nums">₹{subtotal.toLocaleString("en-IN")}</span>
            </div>
            <div className="flex justify-between">
              <span>GST</span>
              <span className="tabular-nums">₹{tax.toLocaleString("en-IN")}</span>
            </div>
            <div className="flex justify-between font-medium">
              <span>Total</span>
              <span className="tabular-nums">₹{total.toLocaleString("en-IN")}</span>
            </div>
          </div>
        </div>

        <FormErrorSummary control={fm.control} names={["lines"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await createPurchaseOrder({
                  vendorId,
                  requisitionId: requisition?.id ?? null,
                  expectedAtISO: expectedAt || null,
                  freightAmount: Number(freight) || 0,
                  notes: notes || null,
                  lines: lines.map((line) => ({
                    itemId: line.itemId,
                    quantity: Number(line.quantity) || 0,
                    unitPrice: Number(line.unitPrice) || 0,
                    taxRate: Number(line.taxRate) || 0,
                  })),
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Order raised")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <ShoppingCart />}
            Raise order
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function OrderActions({
  orderId,
  status,
}: {
  orderId: string
  status: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const run = (action: "APPROVE" | "SEND" | "CANCEL") =>
    startTransition(async () => {
      const result = await actOnPurchaseOrder({ orderId, action })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Updated")
      router.refresh()
    })

  return (
    <div className="flex items-center gap-1">
      {status === "PENDING_APPROVAL" || status === "DRAFT" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => run("APPROVE")}>
          {isPending ? <Loader2 className="animate-spin" /> : <Check />} Approve
        </Button>
      ) : null}
      {status === "APPROVED" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => run("SEND")}>
          <Send /> Send
        </Button>
      ) : null}
      {status !== "RECEIVED" && status !== "CANCELLED" ? (
        <Button size="xs" variant="ghost" disabled={isPending} onClick={() => run("CANCEL")}>
          <X /> Cancel
        </Button>
      ) : null}
    </div>
  )
}

type ReceiveLine = {
  itemId: string
  name: string
  outstanding: number
  quantity: string
  unitPrice: string
  taxRate: string
  batchNo: string
  rejectedQty: string
}

/** Posts a GRN against an order: stock only moves on the quantities accepted. */
export function ReceiveDialog({
  order,
  locations,
  trigger,
}: {
  order: {
    id: string
    orderNo: string
    vendorId: string
    vendorName: string
    freight: number
    lines: {
      itemId: string
      name: string
      outstanding: number
      unitPrice: number
      taxRate: number
    }[]
  }
  locations: StoreOption[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(goodsReceiptSchema, {
    defaultValues: {
      locationId: locations[0]?.id ?? "",
      invoiceNo: "",
      notes: "",
      lines: order.lines.map((line) => ({
      itemId: line.itemId,
      name: line.name,
      outstanding: line.outstanding,
      quantity: String(line.outstanding),
      unitPrice: String(line.unitPrice),
      taxRate: String(line.taxRate),
      batchNo: "",
      rejectedQty: "0",
    })) as ReceiveLine[],
      invoiceAmount: "",
    },
  })
  const [locationId, setLocationId] = useField(fm, "locationId")
  const [invoiceNo, setInvoiceNo] = useField(fm, "invoiceNo")
  const [invoiceDate, setInvoiceDate] = useState("")
  const [notes, setNotes] = useField(fm, "notes")
  const [lines, setLines] = useField(fm, "lines")

  const setLine = (index: number, patch: Partial<ReceiveLine>) =>
    setLines((current) =>
      current.map((line, position) => (position === index ? { ...line, ...patch } : line))
    )

  const accepted = lines.reduce(
    (sum, line) => sum + (Number(line.quantity) || 0) * (Number(line.unitPrice) || 0),
    0
  )
  const tax = lines.reduce(
    (sum, line) =>
      sum +
      ((Number(line.quantity) || 0) * (Number(line.unitPrice) || 0) * (Number(line.taxRate) || 0)) /
        100,
    0
  )
  const [invoiceAmount, setInvoiceAmount] = useField(fm, "invoiceAmount")
  const expected = Math.round((accepted + tax + order.freight) * 100) / 100
  const bill = invoiceAmount === "" ? expected : Number(invoiceAmount) || 0
  const variance = Math.round((bill - expected) * 100) / 100

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="xs" variant="outline">
            <PackageCheck /> Receive
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Goods receipt against {order.orderNo}</DialogTitle>
          <DialogDescription>
            {order.vendorName} — accept what arrived. A bill that disagrees with the goods by more
            than ₹1 is posted with a variance flag.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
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
              <FieldError control={fm.control} name="locationId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Invoice no.</Label>
              <Input value={invoiceNo} onChange={(event) => setInvoiceNo(event.target.value)} />
              <FieldError control={fm.control} name="invoiceNo" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Invoice date</Label>
              <Input
                type="date"
                value={invoiceDate}
                onChange={(event) => setInvoiceDate(event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            {lines.map((line, index) => (
              <div key={line.itemId} className="rounded-md border p-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium">{line.name}</p>
                  <span className="text-muted-foreground text-[11px]">
                    {line.outstanding} outstanding
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Accepted</Label>
                    <Input
                      type="number"
                      min={0}
                      max={line.outstanding}
                      value={line.quantity}
                      onChange={(event) => setLine(index, { quantity: event.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Rejected</Label>
                    <Input
                      type="number"
                      min={0}
                      value={line.rejectedQty}
                      onChange={(event) => setLine(index, { rejectedQty: event.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Price</Label>
                    <Input
                      type="number"
                      min={0}
                      value={line.unitPrice}
                      onChange={(event) => setLine(index, { unitPrice: event.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Batch</Label>
                    <Input
                      value={line.batchNo}
                      onChange={(event) => setLine(index, { batchNo: event.target.value })}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Vendor bill amount</Label>
              <Input
                type="number"
                min={0}
                value={invoiceAmount}
                onChange={(event) => setInvoiceAmount(event.target.value)}
                placeholder={String(expected)}
              />
              <FieldError control={fm.control} name="invoiceAmount" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Note</Label>
              <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
              <FieldError control={fm.control} name="notes" />
            </div>
          </div>

          <div className="rounded-md border bg-muted/40 p-2 text-xs">
            <div className="flex justify-between">
              <span>Goods accepted (with tax and freight)</span>
              <span className="tabular-nums">₹{expected.toLocaleString("en-IN")}</span>
            </div>
            <div className="flex justify-between">
              <span>Variance against the bill</span>
              <span
                className={
                  Math.abs(variance) > 1 ? "text-destructive tabular-nums" : "tabular-nums"
                }
              >
                ₹{variance.toLocaleString("en-IN")}
              </span>
            </div>
          </div>
        </div>

        <FormErrorSummary control={fm.control} names={["lines"]} />
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await postGoodsReceipt({
                  orderId: order.id,
                  vendorId: order.vendorId,
                  locationId,
                  invoiceNo: invoiceNo || null,
                  invoiceDateISO: invoiceDate || null,
                  invoiceAmount: bill,
                  notes: notes || null,
                  lines: lines.map((line) => ({
                    itemId: line.itemId,
                    quantity: Number(line.quantity) || 0,
                    unitPrice: Number(line.unitPrice) || 0,
                    taxRate: Number(line.taxRate) || 0,
                    batchNo: line.batchNo || null,
                    rejectedQty: Number(line.rejectedQty) || 0,
                  })),
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Receipt posted")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <PackageCheck />}
            Post receipt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ReverseReceiptButton({
  receiptId,
  grnNo,
  disabled,
}: {
  receiptId: string
  grnNo: string
  disabled?: boolean
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  if (disabled) return null

  return (
    <Button
      size="xs"
      variant="ghost"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await reverseGoodsReceipt({ receiptId })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          toast.success(result.message ?? `${grnNo} reversed`)
          router.refresh()
        })
      }
    >
      {isPending ? <Loader2 className="animate-spin" /> : <RotateCcw />} Reverse
    </Button>
  )
}
