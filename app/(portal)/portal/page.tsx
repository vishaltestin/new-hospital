import type { Metadata } from "next"
import Link from "next/link"
import { CalendarClock, FileText, Receipt } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { NoPortalRecord, StatusPill } from "@/components/portal/portal-parts"
import { requirePermission } from "@/lib/rbac/guard"
import { getPortalOverview, getPortalPatient } from "@/lib/queries/portal"
import { calculateAge, formatCurrency, formatDate, formatDateTime } from "@/lib/format"

export const metadata: Metadata = { title: "Patient portal" }
export const dynamic = "force-dynamic"

export default async function PortalHomePage() {
  const context = await requirePermission("portal:access", { nextPath: "/portal" })
  const patient = await getPortalPatient(context)

  if (!patient) return <NoPortalRecord />

  const overview = await getPortalOverview(patient)
  const age = calculateAge(patient.dateOfBirth)

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Hello, {patient.firstName}</h1>
        <p className="text-sm text-muted-foreground">
          {patient.mrn} · {patient.gender.toLowerCase()}
          {age !== null ? ` · ${age} years` : ""} · blood group{" "}
          {patient.bloodGroup === "UNKNOWN" ? "not recorded" : patient.bloodGroup.replace("_", " ")}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <CalendarClock className="size-4 text-muted-foreground" /> Next appointment
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {overview.nextAppointment ? (
              <>
                <p className="font-medium">
                  {formatDateTime(overview.nextAppointment.scheduledStart)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {overview.nextAppointment.doctorProfile.user.name}
                  {overview.nextAppointment.department
                    ? ` · ${overview.nextAppointment.department.name}`
                    : ""}
                  {overview.nextAppointment.room
                    ? ` · room ${overview.nextAppointment.room}`
                    : ""}
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {overview.nextAppointment.appointmentNo}
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">Nothing booked.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <Receipt className="size-4 text-muted-foreground" /> Outstanding
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <p className="text-xl font-semibold">{formatCurrency(overview.outstanding)}</p>
            <p className="text-xs text-muted-foreground">
              {overview.openBills === 0
                ? "Nothing to pay."
                : `across ${overview.openBills} bill(s)`}
            </p>
            {overview.openBills > 0 ? (
              <Button asChild size="xs" variant="outline" className="mt-2">
                <Link href="/portal/bills">View bills</Link>
              </Button>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium">
              <FileText className="size-4 text-muted-foreground" /> Results
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <p className="text-xl font-semibold">{overview.labReports + overview.imaging}</p>
            <p className="text-xs text-muted-foreground">
              {overview.labReports} lab · {overview.imaging} imaging, all verified
            </p>
            <Button asChild size="xs" variant="outline" className="mt-2">
              <Link href="/portal/reports">Open results</Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Recent bills</CardTitle>
          <Button asChild size="xs" variant="ghost">
            <Link href="/portal/bills">All bills</Link>
          </Button>
        </CardHeader>
        <CardContent className="space-y-2">
          {overview.recentBills.length === 0 ? (
            <p className="text-sm text-muted-foreground">No bills yet.</p>
          ) : (
            overview.recentBills.map((bill) => (
              <Link
                key={bill.id}
                href={`/portal/bills/${bill.id}`}
                className="flex items-center justify-between rounded-md border px-3 py-2 text-sm hover:bg-muted/50"
              >
                <span className="min-w-0">
                  <span className="block font-medium">{bill.invoiceNo}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {formatDate(bill.issuedAt)} · {bill.itemCount} item(s)
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <StatusPill status={bill.status} />
                  <span className="tabular-nums">{formatCurrency(bill.total)}</span>
                </span>
              </Link>
            ))
          )}
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Your details on file</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-xs text-muted-foreground">
            <p>Phone: {patient.phone ?? "—"}</p>
            <p>Email: {patient.email ?? "—"}</p>
            <p>
              Address: {[patient.addressLine1, patient.city].filter(Boolean).join(", ") || "—"}
            </p>
            <p>Registered: {formatDate(patient.registeredAt)}</p>
            <p className="pt-1">
              Something wrong? Reception can correct it at the desk — the portal is read-only.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Visits</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <p>
              <span className="text-xl font-semibold">{overview.visitCount}</span>{" "}
              <span className="text-muted-foreground">completed consultations on record.</span>
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              Clinical notes are shared by your doctor during a consultation; the portal carries
              appointments, verified results and bills.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
