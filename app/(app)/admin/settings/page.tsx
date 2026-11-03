import type { Metadata } from "next"
import { Building2, Settings, ShieldCheck } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PageHeader } from "@/components/page-header"
import { OrganizationSettingsForm } from "@/components/admin/organization-settings-form"
import { requirePermission } from "@/lib/rbac/guard"
import { getOrganization } from "@/lib/queries/admin"
import type { OrganizationProfileInput } from "@/lib/validation/settings"

export const metadata: Metadata = { title: "Settings" }
export const dynamic = "force-dynamic"

export default async function SettingsPage() {
  const context = await requirePermission("setting:read", {
    nextPath: "/admin/settings",
  })
  const organization = await getOrganization(context)

  if (!organization) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          No organisation is configured for this account.
        </CardContent>
      </Card>
    )
  }

  const settingsByGroup = organization.settings.reduce<
    Record<string, typeof organization.settings>
  >((groups, setting) => {
    groups[setting.group] = groups[setting.group]
      ? [...groups[setting.group], setting]
      : [setting]
    return groups
  }, {})

  return (
    <div className="space-y-4">
      <PageHeader
        title="System settings"
        description="Organisation profile, localisation and operational defaults. All changes are audited with before/after values."
        icon={Settings}
        breadcrumb={[
          { label: "Dashboard", href: "/dashboard" },
          { label: "Administration" },
          { label: "Settings" },
        ]}
        actions={
          <Badge variant="outline" className="h-8 px-2.5 font-normal">
            {organization.currency} · {organization.timezone}
          </Badge>
        }
      />

      <div className="grid gap-4 xl:grid-cols-4">
        <Card className="xl:col-span-3">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">
              Organisation profile
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Currency, locale and identifier formats flow through the whole
              system — invoices, reports and patient IDs included.
            </p>
          </CardHeader>
          <CardContent>
            <OrganizationSettingsForm
              canEdit={context.can("setting:update")}
              defaultValues={{
                name: organization.name,
                legalName: organization.legalName ?? "",
                phone: organization.phone ?? "",
                email: organization.email ?? "",
                website: organization.website ?? "",
                addressLine1: organization.addressLine1 ?? "",
                city: organization.city ?? "",
                state: organization.state ?? "",
                postalCode: organization.postalCode ?? "",
                country: organization.country,
                taxId: organization.taxId ?? "",
                currency: organization.currency as "INR",
                locale: organization.locale as "en-IN",
                timezone:
                  organization.timezone as OrganizationProfileInput["timezone"],
                patientIdLabel: organization.patientIdLabel,
                patientIdPrefix: organization.patientIdPrefix,
                taxLabel: organization.taxLabel,
              }}
            />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <Building2 className="size-3.5" /> Footprint
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Facilities</span>
                <span className="tabular-nums">
                  {organization._count.facilities}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Staff accounts</span>
                <span className="tabular-nums">
                  {organization._count.users}
                </span>
              </p>
              <p className="flex justify-between gap-2">
                <span className="text-muted-foreground">Patient records</span>
                <span className="tabular-nums">
                  {organization._count.patients}
                </span>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
                <ShieldCheck className="size-3.5" /> Governed settings
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {Object.entries(settingsByGroup).length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No key/value settings configured yet. Later phases add
                  clinical, billing and notification defaults here.
                </p>
              ) : (
                Object.entries(settingsByGroup).map(([group, items]) => (
                  <div key={group} className="space-y-1">
                    <p className="text-[11px] text-muted-foreground uppercase">
                      {group}
                    </p>
                    {items.map((setting) => (
                      <p
                        key={setting.id}
                        className="flex justify-between gap-2 text-xs"
                      >
                        <span className="truncate">{setting.label}</span>
                        <code className="max-w-24 truncate text-muted-foreground">
                          {setting.value}
                        </code>
                      </p>
                    ))}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
