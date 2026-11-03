import { PrismaMariaDb } from "@prisma/adapter-mariadb"

import { PrismaClient } from "@/generated/prisma/client"
import { env } from "@/lib/env"

/**
 * Prisma 7 removed the Rust query engine: the client always talks to the
 * database through a driver adapter. We parse DATABASE_URL ourselves and hand
 * the connection details to the MariaDB adapter (works for MySQL 8 too).
 */
function createAdapter() {
  const url = new URL(env.DATABASE_URL)

  return new PrismaMariaDb({
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ""),
    connectionLimit: 10,
    // Return DECIMAL/BIGINT as strings so we never silently lose precision in JS.
    decimalAsNumber: false,
    bigIntAsNumber: false,
  })
}

const globalForPrisma = globalThis as unknown as {
  prismaBase?: PrismaClient
}

function createBaseClient() {
  return new PrismaClient({
    adapter: createAdapter(),
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  })
}

/** Un-extended client — used internally by the audit writer to avoid recursion. */
export const prismaBase = globalForPrisma.prismaBase ?? createBaseClient()

if (env.NODE_ENV !== "production") {
  globalForPrisma.prismaBase = prismaBase
}

export type { PrismaClient }
