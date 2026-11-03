import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import {
  ArrowUpRight,
  CalendarClock,
  ShieldCheck,
  UserPlus,
  Users,
  UserCog,
  Activity,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { StatCard } from "@/components/stat-card"
import {
  AuditActivityChart,
  GenderBreakdown,
  RegistrationTrend,
} from "@/components/dashboard/charts"
import { requireSession } from "@/lib/rbac/guard"
import {
  getPatientStats,
  getRecentPatients,
  getRegistrationTrend,
} from "@/lib/queries/patients"
import { getAuditFacets, getStaffStats, listRoles } from "@/lib/queries/admin"
import { formatDate, formatRelative, initials } from "@/lib/format"
import { GENDER_LABELS } from "@/lib/validation/patient"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"

export const metadata: Metadata = { title: "Dashboard" }
export const dynamic = "force-dynamic"

export default async function DashboardPage() {
  const context = await requireSession("/dashboard")

  // A patient login has no business on the staff dashboard (and no permission to
  // read its data) — send them to their own portal instead of a 403 page.
  if (!context.can("dashboard:view") && context.can("portal:access")) {
    redirect("/portal")
  }

  const canSeePatients = context.can("patient:read")
  const canSeeStaff = context.can("user:read")
  const canSeeAudit = context.can("audit:read")

  const [patientStats, staffStats, trend, recentPatients, auditFacets, roles] =
    await Promise.all([
      canSeePatients ? getPatientStats(context) : null,
      canSeeStaff ? getStaffStats(context) : null,
      canSeePatients ? getRegistrationTrend(context, 6) : null,
      canSeePatients ? getRecentPatients(context, 5) : null,
      canSeeAudit ? getAuditFacets(context) : null,
      context.can("role:read") ? listRoles() : null,
    ])

  const genderData = (patientStats?.byGender ?? []).map((entry) => ({
    name: GENDER_LABELS[entry.gender] ?? "Unknown",
    value: entry._count._all,
  }))

  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      hour: "numeric",
      hour12: false,
      timeZone: context.organization?.timezone ?? "Asia/Kolkata",
    }).format(new Date())
  )
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"

  const quickActions = [
    {
      label: "Register patient",
      href: "/patients/new",
      icon: UserPlus,
      permission: "patient:create",
    },
    {
      label: "Patient directory",
      href: "/patients",
      icon: Users,
      permission: "patient:read",
    },
    {
      label: "Roles & permissions",
      href: "/admin/roles",
      icon: ShieldCheck,
      permission: "role:read",
    },
    {
      label: "Audit trail",
      href: "/admin/audit",
      icon: Activity,
      permission: "audit:read",
    },
    {
      label: "Manage users",
      href: "/admin/users",
      icon: UserCog,
      permission: "user:read",
    },
  ].filter((action) => context.can(action.permission))

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greeting}, ${context.name.split(" ")[0]}`}
        description={`${context.roles.map((role) => role.name).join(" • ") || "No role assigned"} · ${
          context.departmentName ?? context.facilityName ?? "Hospital-wide"
        }`}
        actions={
          <>
            <Badge variant="outline" className="h-8 gap-1.5 px-2.5 font-normal">
              <CalendarClock className="size-3.5" />
              {formatDate(new Date(), {
                locale: context.organization?.locale,
                timezone: context.organization?.timezone,
              })}
            </Badge>
            {context.can("patient:create") ? (
              <Button asChild size="sm">
                <Link href="/patients/new">
                  <UserPlus /> Register patient
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      {/* Key metrics */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {patientStats ? (
          <>
            <StatCard
              label="Registered patients"
              value={patientStats.total}
              hint={`${patientStats.active} active records`}
              icon={Users}
            />
            <StatCard
              label="New this month"
              value={patientStats.registeredThisMonth}
              hint="Since the 1st of the month"
              icon={UserPlus}
            />
          </>
        ) : null}
        {staffStats ? (
          <>
            <StatCard
              label="Staff accounts"
              value={staffStats.total}
              hint={`${staffStats.active} active · ${staffStats.suspended} suspended`}
              icon={UserCog}
            />
            <StatCard
              label="Roles in use"
              value={roles?.length ?? staffStats.byRole.length}
              hint="Custom roles supported"
              icon={ShieldCheck}
            />
          </>
        ) : null}
        {!patientStats && !staffStats ? (
          <StatCard
            label="Your permissions"
            value={context.permissions.length}
            hint="Across all assigned roles"
            icon={ShieldCheck}
            className="sm:col-span-2 xl:col-span-4"
          />
        ) : null}
      </div>

      {/* Charts */}
      <div className="grid gap-3 lg:grid-cols-3">
        {trend ? (
          <Card className="lg:col-span-2">
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
              <div>
                <CardTitle className="text-sm font-medium">
                  Patient registrations
                </CardTitle>
                <p className="text-xs text-muted-foreground">Last six months</p>
              </div>
              <Badge variant="secondary" className="font-normal">
                Live data
              </Badge>
            </CardHeader>
            <CardContent className="pt-2">
              <RegistrationTrend data={trend} />
            </CardContent>
          </Card>
        ) : null}

        {genderData.length > 0 ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Patient mix by gender
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                All registered records
              </p>
            </CardHeader>
            <CardContent className="pt-2">
              <GenderBreakdown data={genderData} />
            </CardContent>
          </Card>
        ) : null}

        {canSeeAudit && auditFacets ? (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Audit activity
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Events by action type
              </p>
            </CardHeader>
            <CardContent className="pt-2">
              <AuditActivityChart
                data={auditFacets.byAction.map((entry) => ({
                  action: entry.action.replace("_", " "),
                  count: entry.count,
                }))}
              />
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {/* Recent patients */}
        {recentPatients ? (
          <Card className="lg:col-span-2">
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle className="text-sm font-medium">
                Recently registered
              </CardTitle>
              {context.can("patient:read") ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href="/patients">
                    View all <ArrowUpRight />
                  </Link>
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-1">
              {recentPatients.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No patients registered yet.
                </p>
              ) : (
                recentPatients.map((patient) => (
                  <Link
                    key={patient.id}
                    href={`/patients/${patient.id}`}
                    className="flex items-center gap-3 rounded-md p-2 transition-colors hover:bg-muted/60"
                  >
                    <Avatar className="size-8">
                      <AvatarFallback className="text-[10px]">
                        {initials(`${patient.firstName} ${patient.lastName}`)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {patient.firstName} {patient.lastName}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {patient.mrn}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">
                        {formatRelative(patient.registeredAt)}
                      </p>
                      <Badge
                        variant="outline"
                        className="mt-0.5 text-[10px] font-normal"
                      >
                        {GENDER_LABELS[patient.gender]}
                      </Badge>
                    </div>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        ) : null}

        {/* Quick actions + access summary */}
        <div className="space-y-3">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Quick actions
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1.5">
              {quickActions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No actions available for your role.
                </p>
              ) : (
                quickActions.map((action) => (
                  <Button
                    key={action.href}
                    asChild
                    variant="outline"
                    size="sm"
                    className="justify-start"
                  >
                    <Link href={action.href}>
                      <action.icon /> {action.label}
                    </Link>
                  </Button>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">Your access</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex flex-wrap gap-1">
                {context.roles.map((role) => (
                  <Badge
                    key={role.id}
                    variant="secondary"
                    className="font-normal"
                  >
                    {role.name}
                    <span className="ml-1 text-[10px] text-muted-foreground">
                      {role.scope}
                    </span>
                  </Badge>
                ))}
                {context.roles.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No roles assigned.
                  </p>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">
                {context.permissions.length} permissions ·{" "}
                {context.isSuperAdmin ? "super administrator" : "scoped access"}
              </p>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className="w-full justify-start"
              >
                <Link href="/profile">
                  View permission details <ArrowUpRight />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
