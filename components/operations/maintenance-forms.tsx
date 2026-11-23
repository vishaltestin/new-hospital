"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  CalendarClock,
  Check,
  ClipboardCheck,
  Loader2,
  Pause,
  Play,
  Wrench,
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
  actOnMaintenanceRequest,
  raisePreventiveJobs,
  reportMaintenanceIssue,
  upsertAsset,
} from "@/lib/actions/maintenance"
import { ASSET_CATEGORIES, MAINTENANCE_KINDS, assetSchema, maintenanceRequestSchema, maintenanceActionSchema } from "@/lib/validation/operations"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"

type Option = { id: string; label: string }

export function AssetDialog({
  asset,
  wards,
  trigger,
}: {
  asset?: {
    id: string
    code: string
    name: string
    category: string
    manufacturer: string | null
    model: string | null
    serialNo: string | null
    location: string | null
    serviceIntervalMonths: number | null
    cost: number
    status: string
  }
  wards: Option[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(assetSchema, { defaultValues: {
    code: asset?.code ?? "",
    name: asset?.name ?? "",
    category: asset?.category ?? "BIOMEDICAL",
    manufacturer: asset?.manufacturer ?? "",
    model: asset?.model ?? "",
    serialNo: asset?.serialNo ?? "",
    location: asset?.location ?? "",
    wardId: "none",
    purchasedAt: "",
    warrantyUntil: "",
    lastServicedAt: "",
    serviceIntervalMonths: String(asset?.serviceIntervalMonths ?? ""),
    cost: String(asset?.cost ?? 0),
    status: asset?.status ?? "IN_SERVICE",
  } })
  const [form, setForm] = useFormValues(fm)

  const set = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }))

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <Wrench /> New asset
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{asset ? "Edit asset" : "Add an asset"}</DialogTitle>
          <DialogDescription>
            Give it a service interval and the next preventive visit is calculated from the last
            service — never typed in.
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
            <Label className="text-xs">Category</Label>
            <Select value={form.category} onValueChange={(value) => set("category", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ASSET_CATEGORIES.map((category) => (
                  <SelectItem key={category} value={category}>
                    {category.replace(/_/g, " ").toLowerCase()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="category" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Ward / department</Label>
            <Select value={form.wardId} onValueChange={(value) => set("wardId", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Facility-wide</SelectItem>
                {wards.map((ward) => (
                  <SelectItem key={ward.id} value={ward.id}>
                    {ward.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="wardId" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Location</Label>
            <Input value={form.location} onChange={(event) => set("location", event.target.value)} />
            <FieldError control={fm.control} name="location" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Manufacturer</Label>
            <Input
              value={form.manufacturer}
              onChange={(event) => set("manufacturer", event.target.value)}
            />
            <FieldError control={fm.control} name="manufacturer" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Model</Label>
            <Input value={form.model} onChange={(event) => set("model", event.target.value)} />
            <FieldError control={fm.control} name="model" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Serial no.</Label>
            <Input
              value={form.serialNo}
              onChange={(event) => set("serialNo", event.target.value)}
            />
            <FieldError control={fm.control} name="serialNo" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Purchased</Label>
            <Input
              type="date"
              value={form.purchasedAt}
              onChange={(event) => set("purchasedAt", event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Warranty until</Label>
            <Input
              type="date"
              value={form.warrantyUntil}
              onChange={(event) => set("warrantyUntil", event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Last serviced</Label>
            <Input
              type="date"
              value={form.lastServicedAt}
              onChange={(event) => set("lastServicedAt", event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Service interval (months)</Label>
            <Input
              type="number"
              min={0}
              value={form.serviceIntervalMonths}
              onChange={(event) => set("serviceIntervalMonths", event.target.value)}
            />
            <FieldError control={fm.control} name="serviceIntervalMonths" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Cost</Label>
            <Input
              type="number"
              min={0}
              value={form.cost}
              onChange={(event) => set("cost", event.target.value)}
            />
            <FieldError control={fm.control} name="cost" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Status</Label>
            <Select value={form.status} onValueChange={(value) => set("status", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="IN_SERVICE">In service</SelectItem>
                <SelectItem value="UNDER_MAINTENANCE">Under maintenance</SelectItem>
                <SelectItem value="OUT_OF_SERVICE">Out of service</SelectItem>
                <SelectItem value="RETIRED">Retired</SelectItem>
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="status" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertAsset({
                  id: asset?.id ?? null,
                  code: form.code,
                  name: form.name,
                  category: form.category,
                  manufacturer: form.manufacturer || null,
                  model: form.model || null,
                  serialNo: form.serialNo || null,
                  location: form.location || null,
                  wardId: form.wardId === "none" ? null : form.wardId,
                  purchasedAtISO: form.purchasedAt || null,
                  warrantyUntilISO: form.warrantyUntil || null,
                  lastServicedAtISO: form.lastServicedAt || null,
                  serviceIntervalMonths: form.serviceIntervalMonths
                    ? Number(form.serviceIntervalMonths)
                    : null,
                  cost: Number(form.cost) || 0,
                  status: form.status,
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
            {isPending ? <Loader2 className="animate-spin" /> : <Wrench />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ReportIssueDialog({
  assets,
  wards,
  staff,
  trigger,
}: {
  assets: Option[]
  wards: Option[]
  staff: Option[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(maintenanceRequestSchema, {
    defaultValues: {
      assetId: "none",
      wardId: "none",
      kind: "CORRECTIVE",
      priority: "NORMAL",
      title: "",
      description: "",
      location: "",
      assignedToId: "none",
    },
  })
  const [assetId, setAssetId] = useField(fm, "assetId")
  const [wardId, setWardId] = useField(fm, "wardId")
  const [kind, setKind] = useField(fm, "kind")
  const [priority, setPriority] = useField(fm, "priority")
  const [title, setTitle] = useField(fm, "title")
  const [description, setDescription] = useField(fm, "description")
  const [location, setLocation] = useField(fm, "location")
  const [assignedToId, setAssignedToId] = useField(fm, "assignedToId")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Wrench /> Report a fault
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Report a fault</DialogTitle>
          <DialogDescription>
            An urgent fault takes the machine out of service immediately, so nobody plans a case
            around it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Title</Label>
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Ventilator alarming on power-up"
            />
            <FieldError control={fm.control} name="title" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Description</Label>
            <Textarea
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            <FieldError control={fm.control} name="description" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Asset</Label>
              <Select value={assetId} onValueChange={setAssetId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not an asset (building)</SelectItem>
                  {assets.map((asset) => (
                    <SelectItem key={asset.id} value={asset.id}>
                      {asset.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="assetId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Ward</Label>
              <Select value={wardId} onValueChange={setWardId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No ward</SelectItem>
                  {wards.map((ward) => (
                    <SelectItem key={ward.id} value={ward.id}>
                      {ward.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="wardId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Kind</Label>
              <Select value={kind} onValueChange={setKind}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MAINTENANCE_KINDS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {value.replace(/_/g, " ").toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="kind" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LOW">Low</SelectItem>
                  <SelectItem value="NORMAL">Normal</SelectItem>
                  <SelectItem value="HIGH">High</SelectItem>
                  <SelectItem value="URGENT">Urgent</SelectItem>
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="priority" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Location detail</Label>
              <Input
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                placeholder="ICU bed 3, second floor"
              />
              <FieldError control={fm.control} name="location" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Assign to</Label>
              <Select value={assignedToId} onValueChange={setAssignedToId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Triage later</SelectItem>
                  {staff.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="assignedToId" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await reportMaintenanceIssue({
                  assetId: assetId === "none" ? null : assetId,
                  wardId: wardId === "none" ? null : wardId,
                  location: location || null,
                  kind,
                  priority,
                  title,
                  description,
                  assignedToId: assignedToId === "none" ? null : assignedToId,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Reported")
                setOpen(false)
                setTitle("")
                setDescription("")
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Wrench />}
            Report
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function MaintenanceActions({
  requestId,
  status,
}: {
  requestId: string
  status: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [resolveOpen, setResolveOpen] = useState(false)
  const fm = useZodForm(maintenanceActionSchema, {
    defaultValues: {
      resolution: "",
      cost: "0",
    },
  })
  const [resolution, setResolution] = useField(fm, "resolution")
  const [cost, setCost] = useField(fm, "cost")

  const run = (action: "TRIAGE" | "START" | "HOLD" | "CLOSE" | "CANCEL") =>
    startTransition(async () => {
      const result = await actOnMaintenanceRequest({ requestId, action })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Updated")
      router.refresh()
    })

  return (
    <div className="flex flex-wrap items-center gap-1">
      {status === "REPORTED" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => run("TRIAGE")}>
          <ClipboardCheck /> Triage
        </Button>
      ) : null}
      {status === "TRIAGED" || status === "ON_HOLD" || status === "REPORTED" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => run("START")}>
          <Play /> Start
        </Button>
      ) : null}
      {status === "IN_PROGRESS" ? (
        <>
          <Button size="xs" variant="ghost" disabled={isPending} onClick={() => run("HOLD")}>
            <Pause /> Hold
          </Button>
          <Dialog open={resolveOpen} onOpenChange={setResolveOpen}>
            <DialogTrigger asChild>
              <Button size="xs" variant="outline">
                <Check /> Resolve
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>Resolve the job</DialogTitle>
                <DialogDescription>
                  Downtime is measured from the start of work, and a preventive visit resets the
                  service clock.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <Textarea
                  rows={3}
                  value={resolution}
                  onChange={(event) => setResolution(event.target.value)}
                  placeholder="What was done"
                />
                <FieldError control={fm.control} name="resolution" />
                <div className="space-y-1.5">
                  <Label className="text-xs">Parts and labour cost</Label>
                  <Input
                    type="number"
                    min={0}
                    value={cost}
                    onChange={(event) => setCost(event.target.value)}
                  />
                  <FieldError control={fm.control} name="cost" />
                </div>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setResolveOpen(false)}>
                  Cancel
                </Button>
                <Button
                  disabled={isPending}
                  onClick={fm.handleSubmit(() =>
                    startTransition(async () => {
                      const result = await actOnMaintenanceRequest({
                        requestId,
                        action: "RESOLVE",
                        resolution: resolution || null,
                        cost: Number(cost) || 0,
                      })
                      if (!result.ok) {
                        if (!applyServerErrors(fm, result)) toast.error(result.error)
                        return
                      }
                      toast.success(result.message ?? "Resolved")
                      setResolveOpen(false)
                      router.refresh()
                    }))
                  }
                >
                  Resolve
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
      {status === "RESOLVED" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => run("CLOSE")}>
          <Check /> Close
        </Button>
      ) : null}
      {status !== "CLOSED" && status !== "CANCELLED" ? (
        <Button size="xs" variant="ghost" disabled={isPending} onClick={() => run("CANCEL")}>
          <X /> Cancel
        </Button>
      ) : null}
    </div>
  )
}

export function RaisePreventiveButton() {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <Button
      size="sm"
      variant="outline"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          const result = await raisePreventiveJobs({})
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          toast.success(result.message ?? "Done")
          router.refresh()
        })
      }
    >
      {isPending ? <Loader2 className="animate-spin" /> : <CalendarClock />}
      Raise due services
    </Button>
  )
}
