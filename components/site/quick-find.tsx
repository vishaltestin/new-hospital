"use client"

import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { ArrowRight } from "lucide-react"

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const TRIGGER =
  "h-auto w-full rounded-none border-0 border-b border-[#0B1F3A]/25 bg-transparent px-0 pb-2.5 pt-1 text-[17px] font-medium text-[#0B1F3A] shadow-none focus-visible:border-primary focus-visible:ring-0 data-[placeholder]:text-slate-400 data-[size=default]:h-auto"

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
      aria-label="Find a consultant"
      className="border-t border-slate-200 pt-6"
      onSubmit={(event) => {
        event.preventDefault()
        router.push(doctor ? `/book?doctor=${doctor}` : department !== "all" ? `/book?speciality=${department}` : "/book")
      }}
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">Check availability</p>
      <div className="mt-4 grid gap-6 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="grid gap-1">
          <span className="text-[13px] text-slate-500">Speciality</span>
          <Select
            value={department}
            onValueChange={(value) => {
              setDepartment(value)
              setDoctor("")
            }}
          >
            <SelectTrigger className={TRIGGER} aria-label="Speciality">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-none">
              <SelectItem value="all">All specialities</SelectItem>
              {departments.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="grid gap-1">
          <span className="text-[13px] text-slate-500">Consultant</span>
          <Select value={doctor} onValueChange={setDoctor}>
            <SelectTrigger className={TRIGGER} aria-label="Doctor">
              <SelectValue placeholder="Any consultant" />
            </SelectTrigger>
            <SelectContent className="rounded-none">
              {options.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                  {d.speciality ? ` — ${d.speciality}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <button
          type="submit"
          className="inline-flex h-11 items-center justify-center gap-2 bg-[#0B1F3A] px-5 text-sm font-semibold text-white transition-colors hover:bg-primary"
        >
          See times <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
    </form>
  )
}
