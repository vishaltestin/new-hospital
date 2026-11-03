import type { Metadata } from "next"
import Link from "next/link"
import { Ambulance as AmbulanceIcon, Fuel, Navigation, Road, Siren } from "lucide-react"

import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  FleetStatusButton,
  RequestTripDialog,
  TripActions,
  VehicleDialog,
} from "@/components/operations/ambulance-forms"
import {
  PriorityBadge,
  TripStatusBadge,
  VehicleStatusBadge,
} from "@/components/operations/status-badges"
import { requirePermission } from "@/lib/rbac/guard"
import {
  getAmbulanceSummary,
  listFleet,
  listTripOptions,
  listTripPatients,
  listTrips,
} from "@/lib/queries/ambulance"
import { TRIP_PURPOSE_LABELS } from "@/lib/validation/operations"
import { formatCurrency, formatDateTime, formatDate } from "@/lib/format"

export const metadata: Metadata = { title: "Ambulance fleet" }
export const dynamic = "force-dynamic"

export default async function AmbulancePage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>
}) {
  const context = await requirePermission("ambulance:read", { nextPath: "/ambulance" })
  const params = await searchParams

  const [summary, fleet, trips, tripOptions, patients] = await Promise.all([
    getAmbulanceSummary(context),
    listFleet(context),
    listTrips(context, {
      status: params.status === "all" ? undefined : (params.status ?? "active"),
    }),
    listTripOptions(context),
    listTripPatients(context),
  ])

  const canDispatch = context.can("ambulance:dispatch")
  const canManage = context.can("ambulance:manage")
  const activeTrips = trips.filter((trip) =>
    ["REQUESTED", "DISPATCHED", "AT_SCENE"].includes(trip.status)
  )

  return (
    <div className="space-y-4">
      <PageHeader
        title="Ambulance fleet"
        description="Which vehicle is free, where it is, and what the run has to be billed at when it comes back."
        icon={AmbulanceIcon}
        breadcrumb={[{ label: "Dashboard", href: "/dashboard" }, { label: "Ambulance" }]}
        actions={
          <>
            {canManage ? <VehicleDialog /> : null}
            {canDispatch ? <RequestTripDialog fleet={tripOptions} patients={patients} /> : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Available now"
          value={summary.available}
          icon={AmbulanceIcon}
          hint={`${summary.onTrip} on a trip · ${summary.offRoad} off the road`}
        />
        <StatCard
          label="Live trips"
          value={summary.active}
          icon={Navigation}
          hint={`${summary.completedToday} completed today`}
        />
        <StatCard
          label="Km run"
          value={summary.fleetKm}
          icon={Road}
          hint="from odometer readings"
        />
        <StatCard
          label="Fares billed"
          value={formatCurrency(summary.revenue)}
          icon={Fuel}
          hint={`avg ${summary.avgMinutes} min per run`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Fleet</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {fleet.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">
              No vehicles registered. Add one to start dispatching.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Crew</TableHead>
                  <TableHead>Next service</TableHead>
                  <TableHead className="text-right">Trips</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fleet.map((vehicle) => (
                  <TableRow key={vehicle.id}>
                    <TableCell>
                      <p className="font-mono text-xs">{vehicle.registrationNo}</p>
                      <p className="text-muted-foreground text-[11px]">
                        {vehicle.callSign ?? "—"} · {vehicle.model ?? "model not recorded"}
                      </p>
                    </TableCell>
                    <TableCell className="text-xs">
                      {vehicle.type}
                      <span className="text-muted-foreground">
                        {vehicle.ventilator ? " · ventilator" : ""}
                        {vehicle.oxygenOnBoard ? " · O₂" : ""}
                      </span>
                    </TableCell>
                    <TableCell>
                      <VehicleStatusBadge value={vehicle.status} />
                    </TableCell>
                    <TableCell className="text-[11px]">
                      {vehicle.driverName ?? "driver not assigned"}
                      {vehicle.paramedicName ? ` · ${vehicle.paramedicName}` : ""}
                    </TableCell>
                    <TableCell className="text-xs">
                      {vehicle.nextServiceDue ? formatDate(vehicle.nextServiceDue) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {vehicle._count.trips}
                    </TableCell>
                    <TableCell className="text-right">
                      {canManage ? (
                        <div className="flex items-center justify-end gap-1">
                          <FleetStatusButton
                            ambulanceId={vehicle.id}
                            registrationNo={vehicle.registrationNo}
                            status={vehicle.status}
                          />
                          <VehicleDialog
                            vehicle={{
                              id: vehicle.id,
                              registrationNo: vehicle.registrationNo,
                              callSign: vehicle.callSign,
                              type: vehicle.type,
                              status: vehicle.status,
                              model: vehicle.model,
                              driverName: vehicle.driverName,
                              driverPhone: vehicle.driverPhone,
                              paramedicName: vehicle.paramedicName,
                              oxygenOnBoard: vehicle.oxygenOnBoard,
                              ventilator: vehicle.ventilator,
                              nextServiceDue: vehicle.nextServiceDue,
                            }}
                            trigger={
                              <Button size="xs" variant="ghost">
                                Edit
                              </Button>
                            }
                          />
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0">
          <CardTitle className="text-sm">
            {params.status === "all" ? "All trips" : "Live trips"}
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button asChild size="xs" variant="ghost">
              <Link href={params.status === "all" ? "/ambulance" : "/ambulance?status=all"}>
                {params.status === "all" ? "Live only" : "Show all"}
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {trips.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">
              Nothing on the road. {summary.available} vehicle(s) available.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Trip</TableHead>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Purpose</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Route</TableHead>
                  <TableHead className="text-right">Fare</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trips.slice(0, 20).map((trip) => (
                  <TableRow key={trip.id}>
                    <TableCell>
                      <p className="font-mono text-xs">{trip.tripNo}</p>
                      <p className="text-muted-foreground text-[11px]">
                        {trip.patient
                          ? `${trip.patient.firstName} ${trip.patient.lastName} · ${trip.patient.mrn}`
                          : (trip.contactName ?? "no patient")}{" "}
                        · {formatDateTime(trip.requestedAt)}
                      </p>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {trip.ambulance.registrationNo}
                    </TableCell>
                    <TableCell className="text-xs">
                      {TRIP_PURPOSE_LABELS[
                        trip.purpose as keyof typeof TRIP_PURPOSE_LABELS
                      ] ?? trip.purpose}
                      <div className="mt-1">
                        <PriorityBadge value={trip.priority} />
                      </div>
                    </TableCell>
                    <TableCell>
                      <TripStatusBadge value={trip.status} />
                    </TableCell>
                    <TableCell className="max-w-56 text-[11px]">
                      <p>{trip.pickupAddress ?? "—"}</p>
                      <p className="text-muted-foreground">{trip.dropAddress ?? "—"}</p>
                      {trip.distanceKm !== null ? (
                        <p className="text-muted-foreground">{trip.distanceKm} km</p>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {trip.fare > 0 ? formatCurrency(trip.fare) : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      {canDispatch && trip.status !== "COMPLETED" && trip.status !== "CANCELLED" ? (
                        <TripActions
                          tripId={trip.id}
                          status={trip.status}
                          registrationNo={trip.ambulance.registrationNo}
                        />
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <p className="text-muted-foreground text-xs">
        <Siren className="mr-1 inline size-3" />
        {activeTrips.length} run(s) in progress; fares are priced from the tariff master by vehicle
        class on completion.
      </p>
    </div>
  )
}
