import { auditExtension } from "@/lib/audit/extension"
import { prismaBase } from "@/lib/prisma-base"

/**
 * Application-wide Prisma client. Always import from here — the base client is
 * internal and does not write audit trails.
 */
export const prisma = prismaBase.$extends(auditExtension(prismaBase))

export type Db = typeof prisma
/** Transaction-scoped client, passed into helpers that must run atomically. */
export type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0]

export { prismaBase }
