"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Plus, Receipt, Wallet } from "lucide-react"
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
import { captureCharge, createInvoice } from "@/lib/actions/billing"
import { CHARGE_SOURCE_LABELS } from "@/lib/validation/billing"
import { formatCurrency } from "@/lib/format"

type TariffOption = { id: string; code: string; name: string; price: number; taxRate: number }

const MANUAL_SOURCES = ["CONSULTATION", "PROCEDURE", "PACKAGE", "MANUAL", "OTHER"] as const

export function CaptureChargeButton({
  patients,
  tariffs,
  currency,
  locale,
}: {
  patients: { id: string; label: string; mrn: string }[]
  tariffs: TariffOption[]
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [patientId, setPatientId] = useState(patients[0]?.id ?? "")
  const [sourceType, setSourceType] = useState<string>("SERVICE")
  const [description, setDescription] = useState("")
  const [quantity, setQuantity] = useState("1")
  const [unitPrice, setUnitPrice] = useState("")
  const [taxRate, setTaxRate] = useState("0")
  const [tariffId, setTariffId] = useState("")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus /> Capture a charge
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Capture a charge</DialogTitle>
          <DialogDescription>
            For services with no clinical worklist behind them. It lands in the unbilled queue and
            is invoiced with everything else for that patient.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Patient</Label>
            <Select value={patientId} onValueChange={setPatientId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a patient" />
              </SelectTrigger>
              <SelectContent>
                {patients.map((patient) => (
                  <SelectItem key={patient.id} value={patient.id}>
                    {patient.label} · {patient.mrn}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Type</Label>
            <Select
              value={sourceType}
              onValueChange={(value) => {
                setSourceType(value)
                setTariffId("")
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MANUAL_SOURCES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {CHARGE_SOURCE_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Tariff (optional)</Label>
            <Select
              value={tariffId || "none"}
              onValueChange={(value) => {
                if (value === "none") {
                  setTariffId("")
                  return
                }
                setTariffId(value)
                const tariff = tariffs.find((row) => row.id === value)
                if (tariff) {
                  setDescription(tariff.name)
                  setUnitPrice(String(tariff.price))
                  setTaxRate(String(tariff.taxRate))
                }
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                {tariffs.map((tariff) => (
                  <SelectItem key={tariff.id} value={tariff.id}>
                    {tariff.code} · {tariff.name} ·{" "}
                    {formatCurrency(tariff.price, { currency, locale })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-xs">Description</Label>
            <Input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Attendant meal tray"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Quantity</Label>
            <Input
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              inputMode="decimal"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Unit price</Label>
            <Input
              value={unitPrice}
              onChange={(event) => setUnitPrice(event.target.value)}
              inputMode="decimal"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">GST %</Label>
            <Input
              value={taxRate}
              onChange={(event) => setTaxRate(event.target.value)}
              inputMode="decimal"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || !patientId || description.trim().length < 2 || !unitPrice}
            onClick={() =>
              startTransition(async () => {
                const result = await captureCharge({
                  patientId,
                  sourceType: sourceType as never,
                  description,
                  quantity,
                  unitPrice,
                  taxRate,
                  tariffId: tariffId || null,
                })
                if (!result.ok) {
                  toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Charge captured")
                setOpen(false)
                router.refresh()
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
            Capture
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function RaiseInvoiceButton({
  patientId,
  chargeIds,
  amount,
  currency,
  locale,
  label = "Raise invoice",
}: {
  patientId: string
  chargeIds: string[]
  amount: number
  currency: string
  locale: string
  label?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [type, setType] = useState("OPD")
  const [admissionId, setAdmissionId] = useState("")
  const [encounterId, setEncounterId] = useState("")
  const [notes, setNotes] = useState("")
  const [issueNow, setIssueNow] = useState(true)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs" variant="outline" disabled={chargeIds.length === 0}>
          <Receipt /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Raise an invoice</DialogTitle>
          <DialogDescription>
            {chargeIds.length} charge(s) totalling{" "}
            {formatCurrency(amount, { currency, locale })} will be grouped into one invoice. Totals
            are recomputed from the charges.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Invoice type</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["OPD", "IPD", "DIAGNOSTIC", "PHARMACY", "EMERGENCY", "PACKAGE"].map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {type === "IPD" ? (
            <div className="space-y-1.5">
              <Label className="text-xs">Admission id (optional)</Label>
              <Input
                value={admissionId}
                onChange={(event) => setAdmissionId(event.target.value)}
                placeholder="Link the stay"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label className="text-xs">Chart id (optional)</Label>
              <Input
                value={encounterId}
                onChange={(event) => setEncounterId(event.target.value)}
                placeholder="Link the consultation"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs">Note (optional)</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={issueNow}
              onChange={(event) => setIssueNow(event.target.checked)}
            />
            Issue immediately (otherwise it stays a draft)
          </label>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending || chargeIds.length === 0}
            onClick={() =>
              startTransition(async () => {
                const created = await createInvoice({
                  patientId,
                  type: type as never,
                  chargeIds,
                  admissionId: type === "IPD" && admissionId ? admissionId : null,
                  encounterId: type !== "IPD" && encounterId ? encounterId : null,
                  notes: notes || null,
                  issueNow,
                })
                if (!created.ok) {
                  toast.error(created.error)
                  return
                }
                toast.success(created.message ?? "Invoice raised")
                setOpen(false)
                if (created.data?.id) {
                  router.push(`/billing/${created.data.id}`)
                } else {
                  router.refresh()
                }
              })
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Wallet />}
            Raise invoice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
