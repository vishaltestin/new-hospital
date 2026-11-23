"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  Ambulance as AmbulanceIcon,
  Check,
  MapPin,
  Loader2,
  Navigation,
  Siren,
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
  actOnTrip,
  requestTrip,
  setFleetStatus,
  upsertAmbulance,
} from "@/lib/actions/ambulance"
import { AMBULANCE_TYPES, TRIP_PURPOSE_LABELS, TRIP_PURPOSES, ambulanceSchema, ambulanceTripSchema, tripActionSchema } from "@/lib/validation/operations"
import { FieldError } from "@/components/forms/field-error"
import { applyServerErrors, useField, useFormValues, useZodForm } from "@/lib/forms/use-zod-form"

type FleetOption = { id: string; label: string; busy: boolean }
type PatientOption = { id: string; label: string; ward: string | null }

export function VehicleDialog({
  vehicle,
  trigger,
}: {
  vehicle?: {
    id: string
    registrationNo: string
    callSign: string | null
    type: string
    status: string
    model: string | null
    driverName: string | null
    driverPhone: string | null
    paramedicName: string | null
    oxygenOnBoard: boolean
    ventilator: boolean
    nextServiceDue: Date | null
  }
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const fm = useZodForm(ambulanceSchema, { defaultValues: {
    registrationNo: vehicle?.registrationNo ?? "",
    callSign: vehicle?.callSign ?? "",
    type: vehicle?.type ?? "BLS",
    status: vehicle?.status === "ON_TRIP" ? "AVAILABLE" : (vehicle?.status ?? "AVAILABLE"),
    model: vehicle?.model ?? "",
    driverName: vehicle?.driverName ?? "",
    driverPhone: vehicle?.driverPhone ?? "",
    paramedicName: vehicle?.paramedicName ?? "",
    nextServiceDue:
      vehicle?.nextServiceDue instanceof Date
        ? vehicle.nextServiceDue.toISOString().slice(0, 10)
        : "",
  } })
  const [form, setForm] = useFormValues(fm)
  const [oxygenOnBoard, setOxygenOnBoard] = useState(vehicle?.oxygenOnBoard ?? true)
  const [ventilator, setVentilator] = useState(vehicle?.ventilator ?? false)

  const set = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }))

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" variant="outline">
            <AmbulanceIcon /> Add vehicle
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{vehicle ? "Edit vehicle" : "Add a vehicle"}</DialogTitle>
          <DialogDescription>
            The vehicle class picks the tariff code that prices every completed trip.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Registration</Label>
            <Input
              value={form.registrationNo}
              onChange={(event) => set("registrationNo", event.target.value)}
              placeholder="DL 01 AB 1234"
            />
            <FieldError control={fm.control} name="registrationNo" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Call sign</Label>
            <Input value={form.callSign} onChange={(event) => set("callSign", event.target.value)} />
            <FieldError control={fm.control} name="callSign" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Class</Label>
            <Select value={form.type} onValueChange={(value) => set("type", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {AMBULANCE_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="type" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Status</Label>
            <Select value={form.status} onValueChange={(value) => set("status", value)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="AVAILABLE">Available</SelectItem>
                <SelectItem value="MAINTENANCE">In workshop</SelectItem>
                <SelectItem value="OFF_ROAD">Off road</SelectItem>
              </SelectContent>
            </Select>
            <FieldError control={fm.control} name="status" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Model</Label>
            <Input value={form.model} onChange={(event) => set("model", event.target.value)} />
            <FieldError control={fm.control} name="model" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Next service</Label>
            <Input
              type="date"
              value={form.nextServiceDue}
              onChange={(event) => set("nextServiceDue", event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Driver</Label>
            <Input
              value={form.driverName}
              onChange={(event) => set("driverName", event.target.value)}
            />
            <FieldError control={fm.control} name="driverName" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Driver phone</Label>
            <Input
              value={form.driverPhone}
              onChange={(event) => set("driverPhone", event.target.value)}
            />
            <FieldError control={fm.control} name="driverPhone" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Paramedic</Label>
            <Input
              value={form.paramedicName}
              onChange={(event) => set("paramedicName", event.target.value)}
            />
            <FieldError control={fm.control} name="paramedicName" />
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={oxygenOnBoard}
              onChange={(event) => setOxygenOnBoard(event.target.checked)}
            />
            Oxygen on board
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={ventilator}
              onChange={(event) => setVentilator(event.target.checked)}
            />
            Ventilator
          </label>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            disabled={isPending}
            onClick={fm.handleSubmit(() =>
              startTransition(async () => {
                const result = await upsertAmbulance({
                  id: vehicle?.id ?? null,
                  registrationNo: form.registrationNo,
                  callSign: form.callSign || null,
                  type: form.type,
                  status: form.status,
                  model: form.model || null,
                  driverName: form.driverName || null,
                  driverPhone: form.driverPhone || null,
                  paramedicName: form.paramedicName || null,
                  oxygenOnBoard,
                  ventilator,
                  nextServiceDueISO: form.nextServiceDue || null,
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
            {isPending ? <Loader2 className="animate-spin" /> : <AmbulanceIcon />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function RequestTripDialog({
  fleet,
  patients,
  trigger,
}: {
  fleet: FleetOption[]
  patients: PatientOption[]
  trigger?: React.ReactNode
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()
  const available = fleet.filter((vehicle) => !vehicle.busy)
  const fm = useZodForm(ambulanceTripSchema, {
    defaultValues: {
      ambulanceId: available[0]?.id ?? fleet[0]?.id ?? "",
      patientId: "none",
      purpose: "EMERGENCY_PICKUP",
      priority: "NORMAL",
      pickupAddress: "",
      dropAddress: "",
      contactName: "",
      contactPhone: "",
      notes: "",
    },
  })
  const [ambulanceId, setAmbulanceId] = useField(fm, "ambulanceId")
  const [patientId, setPatientId] = useField(fm, "patientId")
  const [purpose, setPurpose] = useField(fm, "purpose")
  const [priority, setPriority] = useField(fm, "priority")
  const [pickupAddress, setPickupAddress] = useField(fm, "pickupAddress")
  const [dropAddress, setDropAddress] = useField(fm, "dropAddress")
  const [contactName, setContactName] = useField(fm, "contactName")
  const [contactPhone, setContactPhone] = useField(fm, "contactPhone")
  const [notes, setNotes] = useField(fm, "notes")

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Siren /> New trip
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Log a trip</DialogTitle>
          <DialogDescription>
            {available.length} of {fleet.length} vehicles are free right now.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Vehicle</Label>
              <Select value={ambulanceId} onValueChange={setAmbulanceId}>
                <SelectTrigger>
                  <SelectValue placeholder="Pick a vehicle" />
                </SelectTrigger>
                <SelectContent>
                  {fleet.map((vehicle) => (
                    <SelectItem key={vehicle.id} value={vehicle.id} disabled={vehicle.busy}>
                      {vehicle.label}
                      {vehicle.busy ? " — on a trip" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="ambulanceId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Patient (optional)</Label>
              <Select value={patientId} onValueChange={setPatientId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not a registered patient</SelectItem>
                  {patients.map((patient) => (
                    <SelectItem key={patient.id} value={patient.id}>
                      {patient.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="patientId" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Purpose</Label>
              <Select value={purpose} onValueChange={setPurpose}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TRIP_PURPOSES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {TRIP_PURPOSE_LABELS[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="purpose" />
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
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Pick up from</Label>
            <Input
              value={pickupAddress}
              onChange={(event) => setPickupAddress(event.target.value)}
            />
            <FieldError control={fm.control} name="pickupAddress" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Drop at</Label>
            <Input value={dropAddress} onChange={(event) => setDropAddress(event.target.value)} />
            <FieldError control={fm.control} name="dropAddress" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Contact</Label>
              <Input value={contactName} onChange={(event) => setContactName(event.target.value)} />
              <FieldError control={fm.control} name="contactName" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Phone</Label>
              <Input value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} />
              <FieldError control={fm.control} name="contactPhone" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Note</Label>
            <Textarea
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
            <FieldError control={fm.control} name="notes" />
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
                const result = await requestTrip({
                  ambulanceId,
                  patientId: patientId === "none" ? null : patientId,
                  purpose,
                  priority,
                  pickupAddress: pickupAddress || null,
                  dropAddress: dropAddress || null,
                  contactName: contactName || null,
                  contactPhone: contactPhone || null,
                  notes: notes || null,
                })
                if (!result.ok) {
                  if (!applyServerErrors(fm, result)) toast.error(result.error)
                  return
                }
                toast.success(result.message ?? "Trip logged")
                setOpen(false)
                router.refresh()
              }))
            }
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Siren />}
            Log trip
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function TripActions({
  tripId,
  status,
  registrationNo,
}: {
  tripId: string
  status: string
  registrationNo: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [open, setOpen] = useState(false)
  const fm = useZodForm(tripActionSchema, {
    defaultValues: {
      odometerStart: "",
      odometerEnd: "",
      notes: "",
    },
  })
  const [odometerStart, setOdometerStart] = useField(fm, "odometerStart")
  const [odometerEnd, setOdometerEnd] = useField(fm, "odometerEnd")
  const [fare, setFare] = useState("")
  const [notes, setNotes] = useField(fm, "notes")
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState("")

  const run = (
    action: "DISPATCH" | "AT_SCENE" | "CANCEL",
    extra: Record<string, unknown> = {}
  ) =>
    startTransition(async () => {
      const result = await actOnTrip({ tripId, action, ...extra })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Updated")
      setCancelOpen(false)
      router.refresh()
    })

  return (
    <div className="flex flex-wrap items-center gap-1">
      {status === "REQUESTED" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => run("DISPATCH")}>
          {isPending ? <Loader2 className="animate-spin" /> : <Navigation />} Dispatch
        </Button>
      ) : null}
      {status === "DISPATCHED" ? (
        <Button size="xs" variant="outline" disabled={isPending} onClick={() => run("AT_SCENE")}>
          <MapPin /> At scene
        </Button>
      ) : null}
      {status !== "COMPLETED" && status !== "CANCELLED" ? (
        <>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="xs" variant="outline">
                <Check /> Complete
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>Complete the trip</DialogTitle>
                <DialogDescription>
                  The fare is priced from the tariff master by vehicle class; leave it blank to use
                  the list price.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Odometer start</Label>
                    <Input
                      type="number"
                      min={0}
                      value={odometerStart}
                      onChange={(event) => setOdometerStart(event.target.value)}
                    />
                    <FieldError control={fm.control} name="odometerStart" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Odometer end</Label>
                    <Input
                      type="number"
                      min={0}
                      value={odometerEnd}
                      onChange={(event) => setOdometerEnd(event.target.value)}
                    />
                    <FieldError control={fm.control} name="odometerEnd" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Fare override (optional)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={fare}
                    onChange={(event) => setFare(event.target.value)}
                    placeholder="list price"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Note</Label>
                  <Textarea
                    rows={2}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                  />
                  <FieldError control={fm.control} name="notes" />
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
                      const result = await actOnTrip({
                        tripId,
                        action: "COMPLETE",
                        odometerStart: odometerStart ? Number(odometerStart) : null,
                        odometerEnd: odometerEnd ? Number(odometerEnd) : null,
                        fareAmount: fare ? Number(fare) : null,
                        notes: notes || null,
                      })
                      if (!result.ok) {
                        if (!applyServerErrors(fm, result)) toast.error(result.error)
                        return
                      }
                      toast.success(result.message ?? "Completed")
                      setOpen(false)
                      router.refresh()
                    }))
                  }
                >
                  Complete trip
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
            <DialogTrigger asChild>
              <Button size="xs" variant="ghost">
                <X /> Cancel
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>Cancel this trip?</DialogTitle>
                <DialogDescription>
                  {registrationNo} goes back into the available pool as soon as the trip is
                  cancelled.
                </DialogDescription>
              </DialogHeader>
              <Textarea
                rows={2}
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
                placeholder="Why was the trip cancelled?"
              />
              <DialogFooter>
                <Button variant="ghost" onClick={() => setCancelOpen(false)}>
                  Keep trip
                </Button>
                <Button
                  variant="destructive"
                  disabled={isPending}
                  onClick={() => run("CANCEL", { cancelReason: cancelReason || null })}
                >
                  Cancel trip
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
    </div>
  )
}

/** Move a vehicle in or out of the workshop without raising a trip. */
export function FleetStatusButton({
  ambulanceId,
  registrationNo,
  status,
}: {
  ambulanceId: string
  registrationNo: string
  status: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const next = status === "AVAILABLE" ? "MAINTENANCE" : "AVAILABLE"

  return (
    <Button
      size="xs"
      variant="ghost"
      disabled={isPending || status === "ON_TRIP"}
      onClick={() =>
        startTransition(async () => {
          const result = await setFleetStatus({ ambulanceId, status: next })
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          toast.success(result.message ?? "Updated")
          router.refresh()
        })
      }
    >
      {isPending ? <Loader2 className="animate-spin" /> : null}
      {next === "MAINTENANCE" ? `Workshop ${registrationNo}` : "Back in service"}
    </Button>
  )
}
