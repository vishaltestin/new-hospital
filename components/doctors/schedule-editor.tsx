"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CalendarOff, Loader2, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import {
  addScheduleException,
  createDoctorSchedule,
  deleteDoctorSchedule,
  removeScheduleException,
} from "@/lib/actions/doctors"
import { formatDateISO, formatMinutes, WEEKDAY_LABELS } from "@/lib/time/zone"
import { FieldError } from "@/components/forms/field-error"
import { useField, useZodForm } from "@/lib/forms/use-zod-form"
import { doctorScheduleSchema } from "@/lib/validation/appointment"

export interface ScheduleRow {
  id: string
  dayOfWeek: number
  startMinute: number
  endMinute: number
  slotMinutes: number
  maxPatients: number
  room: string | null
}

export interface ExceptionRow {
  id: string
  date: Date
  type: string
  isFullDay: boolean
  startMinute: number | null
  endMinute: number | null
  reason: string | null
}

export function ScheduleEditor({
  doctorProfileId,
  schedules,
  exceptions,
  canManage,
  todayISO,
  locale,
}: {
  doctorProfileId: string
  schedules: ScheduleRow[]
  exceptions: ExceptionRow[]
  canManage: boolean
  todayISO: string
  locale: string
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const fm = useZodForm(doctorScheduleSchema, {
    defaultValues: {
      dayOfWeek: "1",
      startTime: "09:00",
      endTime: "13:00",
      slotMinutes: "15",
      maxPatients: "1",
      room: "",
    },
  })
  const [dayOfWeek, setDayOfWeek] = useField(fm, "dayOfWeek")
  const [startTime, setStartTime] = useField(fm, "startTime")
  const [endTime, setEndTime] = useField(fm, "endTime")
  const [slotMinutes, setSlotMinutes] = useField(fm, "slotMinutes")
  const [maxPatients, setMaxPatients] = useField(fm, "maxPatients")
  const [room, setRoom] = useField(fm, "room")

  const [exceptionDate, setExceptionDate] = useState(todayISO)
  const [exceptionType, setExceptionType] = useState<
    "LEAVE" | "BLOCK" | "EXTRA"
  >("LEAVE")
  const [isFullDay, setIsFullDay] = useState(true)
  const [exceptionStart, setExceptionStart] = useState("14:00")
  const [exceptionEnd, setExceptionEnd] = useState("16:00")
  const [exceptionReason, setExceptionReason] = useState("")

  function run(
    action: () => Promise<{ ok: boolean; message?: string; error?: string }>
  ) {
    startTransition(async () => {
      const result = await action()
      if (!result.ok) {
        toast.error(result.error ?? "Action failed")
        return
      }
      toast.success(result.message ?? "Saved")
      router.refresh()
    })
  }

  const byDay = schedules.reduce<Record<number, ScheduleRow[]>>(
    (groups, schedule) => {
      groups[schedule.dayOfWeek] = groups[schedule.dayOfWeek]
        ? [...groups[schedule.dayOfWeek], schedule]
        : [schedule]
      return groups
    },
    {}
  )

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">
            Weekly clinic template
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Repeats every week. Times are wall-clock clinic times in the
            hospital timezone.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {schedules.length === 0 ? (
            <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
              No clinic sessions yet — this doctor cannot be booked until one is
              added.
            </p>
          ) : (
            <div className="space-y-2">
              {Object.entries(byDay).map(([day, rows]) => (
                <div key={day} className="flex flex-wrap items-center gap-2">
                  <span className="w-24 text-sm">
                    {WEEKDAY_LABELS[Number(day)]}
                  </span>
                  {rows.map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center gap-2 rounded-md border bg-muted/50 px-2 py-1 text-xs"
                    >
                      <span className="tabular-nums">
                        {formatMinutes(row.startMinute)}–
                        {formatMinutes(row.endMinute)}
                      </span>
                      <Badge
                        variant="outline"
                        className="text-[10px] font-normal"
                      >
                        {row.slotMinutes}m × {row.maxPatients}
                      </Badge>
                      {row.room ? (
                        <span className="text-muted-foreground">
                          {row.room}
                        </span>
                      ) : null}
                      {canManage ? (
                        <button
                          type="button"
                          aria-label="Remove session"
                          disabled={isPending}
                          onClick={() =>
                            run(() =>
                              deleteDoctorSchedule({ scheduleId: row.id })
                            )
                          }
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {canManage ? (
            <>
              <Separator />
              <div className="grid gap-3 sm:grid-cols-6">
                <div className="space-y-1.5">
                  <Label className="text-xs">Day</Label>
                  <Select value={dayOfWeek} onValueChange={setDayOfWeek}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {WEEKDAY_LABELS.map((label, index) => (
                        <SelectItem key={label} value={String(index)}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError control={fm.control} name="dayOfWeek" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Start</Label>
                  <Input
                    type="time"
                    value={startTime}
                    onChange={(event) => setStartTime(event.target.value)}
                  />
                  <FieldError control={fm.control} name="startTime" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">End</Label>
                  <Input
                    type="time"
                    value={endTime}
                    onChange={(event) => setEndTime(event.target.value)}
                  />
                  <FieldError control={fm.control} name="endTime" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Slot (min)</Label>
                  <Input
                    type="number"
                    min={5}
                    max={120}
                    value={slotMinutes}
                    onChange={(event) => setSlotMinutes(event.target.value)}
                  />
                  <FieldError control={fm.control} name="slotMinutes" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Per slot</Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={maxPatients}
                    onChange={(event) => setMaxPatients(event.target.value)}
                  />
                  <FieldError control={fm.control} name="maxPatients" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Room</Label>
                  <Input
                    value={room}
                    onChange={(event) => setRoom(event.target.value)}
                    placeholder="OPD-4"
                  />
                  <FieldError control={fm.control} name="room" />
                </div>
              </div>
              <Button
                size="sm"
                disabled={isPending}
                onClick={fm.handleSubmit(() =>
                  run(async () => {
                    const result = await createDoctorSchedule({
                      doctorProfileId,
                      dayOfWeek: Number(dayOfWeek),
                      startTime,
                      endTime,
                      slotMinutes: Number(slotMinutes),
                      maxPatients: Number(maxPatients),
                      room,
                    })
                    if (result.ok) setRoom("")
                    return result
                  }))
                }
              >
                {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                Add session
              </Button>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
            <CalendarOff className="size-3.5" /> Upcoming exceptions
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Leave blocks the whole day; a block removes part of a day; extra
            adds an ad-hoc clinic.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          {exceptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No upcoming leaves or blocks.
            </p>
          ) : (
            <div className="space-y-1.5">
              {exceptions.map((exception) => (
                <div
                  key={exception.id}
                  className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className="text-[10px] font-normal"
                    >
                      {exception.type.toLowerCase()}
                    </Badge>
                    <span className="tabular-nums">
                      {formatDateISO(
                        exception.date.toISOString().slice(0, 10),
                        locale
                      )}
                    </span>
                    <span className="text-muted-foreground">
                      {exception.isFullDay
                        ? "all day"
                        : `${formatMinutes(exception.startMinute ?? 0)}–${formatMinutes(
                            exception.endMinute ?? 0
                          )}`}
                      {exception.reason ? ` · ${exception.reason}` : ""}
                    </span>
                  </div>
                  {canManage ? (
                    <button
                      type="button"
                      aria-label="Remove exception"
                      disabled={isPending}
                      onClick={() =>
                        run(() =>
                          removeScheduleException({ exceptionId: exception.id })
                        )
                      }
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}

          {canManage ? (
            <>
              <Separator />
              <div className="grid gap-3 sm:grid-cols-5">
                <div className="space-y-1.5">
                  <Label className="text-xs">Date</Label>
                  <Input
                    type="date"
                    value={exceptionDate}
                    onChange={(event) => setExceptionDate(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Type</Label>
                  <Select
                    value={exceptionType}
                    onValueChange={(value) =>
                      setExceptionType(value as typeof exceptionType)
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="LEAVE">Leave</SelectItem>
                      <SelectItem value="BLOCK">Block window</SelectItem>
                      <SelectItem value="EXTRA">Extra clinic</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Reason</Label>
                  <Input
                    value={exceptionReason}
                    onChange={(event) => setExceptionReason(event.target.value)}
                    placeholder="Conference"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs">Window</Label>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-xs">
                      <Checkbox
                        checked={isFullDay}
                        onCheckedChange={(checked) =>
                          setIsFullDay(checked === true)
                        }
                      />
                      Full day
                    </label>
                    {!isFullDay ? (
                      <>
                        <Input
                          type="time"
                          value={exceptionStart}
                          onChange={(event) =>
                            setExceptionStart(event.target.value)
                          }
                          className="h-8"
                        />
                        <Input
                          type="time"
                          value={exceptionEnd}
                          onChange={(event) =>
                            setExceptionEnd(event.target.value)
                          }
                          className="h-8"
                        />
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={isPending}
                onClick={() =>
                  run(async () => {
                    const result = await addScheduleException({
                      doctorProfileId,
                      dateISO: exceptionDate,
                      type: exceptionType,
                      isFullDay,
                      startTime: isFullDay ? "" : exceptionStart,
                      endTime: isFullDay ? "" : exceptionEnd,
                      reason: exceptionReason,
                    })
                    if (result.ok) setExceptionReason("")
                    return result
                  })
                }
              >
                {isPending ? <Loader2 className="animate-spin" /> : <Plus />}
                Add exception
              </Button>
            </>
          ) : null}
        </CardContent>
      </Card>
    </div>
  )
}
