import { prisma } from "@/lib/prisma"
import type { SessionContext } from "@/lib/auth/session"
import { integrationSummary } from "@/lib/integrations/registry"

/**
 * What the Integrations page can say without inventing anything: which channels
 * have their credentials, how many notifications have been raised (by type, over
 * the last month) and whether the bell is allowed to leave the building.
 */
export async function getIntegrationOverview(context: SessionContext) {
  const since = new Date(Date.now() - 30 * 86_400_000)

  const [byType, total, unread, emailSetting, recentExports] = await Promise.all([
    prisma.notification.groupBy({
      by: ["type"],
      where: {
        createdAt: { gte: since },
        ...(context.organizationId ? { organizationId: context.organizationId } : {}),
      },
      _count: { _all: true },
    }),
    prisma.notification.count({
      where: {
        createdAt: { gte: since },
        ...(context.organizationId ? { organizationId: context.organizationId } : {}),
      },
    }),
    prisma.notification.count({
      where: {
        readAt: null,
        ...(context.organizationId ? { organizationId: context.organizationId } : {}),
      },
    }),
    prisma.setting.findFirst({
      where: {
        key: "notifications.email_enabled",
        ...(context.organizationId ? { organizationId: context.organizationId } : {}),
      },
      select: { value: true, label: true },
    }),
    prisma.auditLog.findMany({
      where: {
        action: "EXPORT",
        entity: "Report",
        createdAt: { gte: since },
      },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: { id: true, summary: true, actorName: true, createdAt: true },
    }),
  ])

  return {
    channels: integrationSummary(),
    notificationVolume: byType
      .map((row) => ({ type: row.type, count: row._count._all }))
      .sort((a, b) => b.count - a.count),
    notificationsLast30Days: total,
    unread,
    emailEnabled: emailSetting?.value === "true" || emailSetting?.value === "1",
    emailEnabledLabel: emailSetting?.label ?? "Email notifications",
    recentExports,
  }
}
