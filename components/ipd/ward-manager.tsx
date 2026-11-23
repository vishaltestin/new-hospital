"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { BedDouble, Building2, Loader2, Plus } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { BedStatusBadge } from "@/components/clinical/status-badges"
import { createBed, createWard, setWardActive } from "@/lib/actions/ipd"
import { WARD_TYPES, WARD_TYPE_LABELS, wardSchema } from "@/lib/validation/clinical"
import { formatCurrency } from "@/lib/format"
import { FieldError } from "@/components/forms/field-error"
import { useField, useZodForm } from "@/lib/forms/use-zod-form"

export interface ManagedWard {
  id: string
  name: string
  code: string
  type: string
  floor: string | null
  isActive: boolean
  occupancy: { total: number; occupied: number; available: number }
  beds: { id: string; code: string; status: string; dailyRate: string }[]
}

export function WardManager({
  wards,
  departments,
  currency,
  locale,
}: {
  wards: ManagedWard[]
  departments: { id: string; name: string }[]
  currency: string
  locale: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const fm = useZodForm(wardSchema, {
    defaultValues: {
      code: "",
      name: "",
      type: "GENERAL" as (typeof WARD_TYPES)[number],
      departmentId: "",
      floor: "",
    },
  })
  const [code, setCode] = useField(fm, "code")
  const [name, setName] = useField(fm, "name")
  const [type, setType] = useField(fm, "type")
  const [departmentId, setDepartmentId] = useField(fm, "departmentId")
  const [floor, setFloor] = useField(fm, "floor")

  const [bedWardId, setBedWardId] = useState("")
  const [bedCode, setBedCode] = useState("")
  const [bedRoom, setBedRoom] = useState("")
  const [bedRate, setBedRate] = useState("2500")

  function run(
    action: () => Promise<{ ok: boolean; message?: string; error?: string }>
  ) {
    startTransition(async () => {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(result.message ?? "Saved")
      router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
            <Plus className="size-3.5" /> Add a ward
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-5">
            <div className="space-y-1.5">
              <Label className="text-xs">Code</Label>
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="GW-M"
              />
              <FieldError control={fm.control} name="code" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs">Name</Label>
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="General Ward — Male"
              />
              <FieldError control={fm.control} name="name" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Type</Label>
              <Select
                value={type}
                onValueChange={(value) => setType(value as typeof type)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WARD_TYPES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {WARD_TYPE_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="type" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Floor</Label>
              <Input
                value={floor}
                onChange={(event) => setFloor(event.target.value)}
                placeholder="2"
              />
              <FieldError control={fm.control} name="floor" />
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <div className="w-56 space-y-1.5">
              <Label className="text-xs">Department</Label>
              <Select value={departmentId} onValueChange={setDepartmentId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  {departments.map((department) => (
                    <SelectItem key={department.id} value={department.id}>
                      {department.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError control={fm.control} name="departmentId" />
            </div>
            <Button
              size="sm"
              className="ml-auto"
              disabled={isPending}
              onClick={fm.handleSubmit(() =>
                run(async () => {
                  const result = await createWard({
                    code,
                    name,
                    type,
                    departmentId,
                    floor,
                  })
                  if (result.ok) {
                    setCode("")
                    setName("")
                    setFloor("")
                  }
                  return result
                }))
              }
            >
              {isPending ? <Loader2 className="animate-spin" /> : <Building2 />}
              Create ward
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
            <BedDouble className="size-3.5" /> Add beds
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-56 space-y-1.5">
              <Label className="text-xs">Ward</Label>
              <Select value={bedWardId} onValueChange={setBedWardId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose a ward" />
                </SelectTrigger>
                <SelectContent>
                  {wards.map((ward) => (
                    <SelectItem key={ward.id} value={ward.id}>
                      {ward.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-24 space-y-1.5">
              <Label className="text-xs">Bed code</Label>
              <Input
                value={bedCode}
                onChange={(event) =>
                  setBedCode(event.target.value.toUpperCase())
                }
                placeholder="M-01"
              />
            </div>
            <div className="w-28 space-y-1.5">
              <Label className="text-xs">Room</Label>
              <Input
                value={bedRoom}
                onChange={(event) => setBedRoom(event.target.value)}
                placeholder="201"
              />
            </div>
            <div className="w-32 space-y-1.5">
              <Label className="text-xs">Tariff / night</Label>
              <Input
                type="number"
                value={bedRate}
                onChange={(event) => setBedRate(event.target.value)}
              />
            </div>
            <Button
              size="sm"
              disabled={isPending || !bedWardId || bedCode.length === 0}
              onClick={() =>
                run(async () => {
                  const result = await createBed({
                    wardId: bedWardId,
                    code: bedCode,
                    roomNo: bedRoom,
                    dailyRate: Number(bedRate) || 0,
                  })
                  if (result.ok) setBedCode("")
                  return result
                })
              }
            >
              {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
              Add bed
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        {wards.map((ward) => (
          <Card key={ward.id} className={ward.isActive ? "" : "opacity-60"}>
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-medium">
                    {ward.name}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    {ward.code} ·{" "}
                    {
                      WARD_TYPE_LABELS[
                        ward.type as keyof typeof WARD_TYPE_LABELS
                      ]
                    }
                    {ward.floor ? ` · floor ${ward.floor}` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs tabular-nums">
                    {ward.occupancy.occupied}/{ward.occupancy.total}
                  </p>
                  <Badge
                    variant={ward.isActive ? "secondary" : "outline"}
                    className="text-[10px]"
                  >
                    {ward.isActive ? "open" : "closed"}
                  </Badge>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex flex-wrap gap-1">
                {ward.beds.slice(0, 24).map((bed) => (
                  <span
                    key={bed.id}
                    className="rounded border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px]"
                    title={`${bed.status} · ${formatCurrency(bed.dailyRate, { currency, locale })}`}
                  >
                    {bed.code}
                  </span>
                ))}
                {ward.beds.length > 24 ? (
                  <span className="text-[10px] text-muted-foreground">
                    +{ward.beds.length - 24} more
                  </span>
                ) : null}
              </div>
              <Separator />
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <BedStatusBadge
                    status={
                      ward.occupancy.available > 0 ? "AVAILABLE" : "OCCUPIED"
                    }
                  />
                  {ward.occupancy.available} free
                </span>
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={isPending}
                  onClick={() =>
                    run(() =>
                      setWardActive({
                        wardId: ward.id,
                        isActive: !ward.isActive,
                      })
                    )
                  }
                >
                  {ward.isActive ? "Close ward" : "Reopen ward"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
