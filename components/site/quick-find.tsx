"use client"

import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { ArrowRight } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export function QuickFind({
  departments,
  doctors,
}: {
  departments: { id: string; name: string }[]
  doctors: { id: string; name: string; departmentId: string | null; speciality: string | null }[]
}) {
  const router = useRouter()
  const [department, setDepartment] = useState<string>("all")
  const [doctor, setDoctor] = useState<string>("")
  const options = useMemo(
    () => doctors.filter((d) => department === "all" || d.departmentId === department),
    [doctors, department]
  )

  return (
    <form
      className="grid gap-3 rounded-xl border bg-white p-4 shadow-lg shadow-slate-900/5 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      onSubmit={(event) => {
        event.preventDefault()
        router.push(doctor ? `/book?doctor=${doctor}` : department !== "all" ? `/book?speciality=${department}` : "/book")
      }}
    >
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium text-slate-700">Speciality</span>
        <Select
          value={department}
          onValueChange={(value) => {
            setDepartment(value)
            setDoctor("")
          }}
        >
          <SelectTrigger className="w-full data-[size=default]:h-11" aria-label="Speciality">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All specialities</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium text-slate-700">Doctor</span>
        <Select value={doctor} onValueChange={setDoctor}>
          <SelectTrigger className="w-full data-[size=default]:h-11" aria-label="Doctor">
            <SelectValue placeholder="Any available doctor" />
          </SelectTrigger>
          <SelectContent>
            {options.map((d) => (
              <SelectItem key={d.id} value={d.id}>
                {d.name}
                {d.speciality ? ` — ${d.speciality}` : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>
      <Button type="submit" size="lg" className="h-11">
        Check availability
        <ArrowRight className="size-4" aria-hidden />
      </Button>
    </form>
  )
}
