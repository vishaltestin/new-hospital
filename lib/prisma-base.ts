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
    // Sized for a busy front desk; override with DATABASE_POOL_SIZE.
    connectionLimit: Number(process.env.DATABASE_POOL_SIZE ?? 20),
    acquireTimeout: 15_000,
    // Return DECIMAL/BIGINT as strings so we never silently lose precision in JS.
    decimalAsNumber: false,
    bigIntAsNumber: false,
  })
}

const globalForPrisma = globalThis as unknown as {
  prismaBase?: PrismaClient
}

/**
 * Write conflicts (1020), deadlocks (1213) and lock-wait timeouts (1205) are
 * expected under concurrency and replayed by `withTx`; logging each attempt
 * as an error would bury real faults. Everything else is still logged.
 */
const TRANSIENT_DB_ERROR = /Code: `(1020|1213|1205)`|P2034|P2039/

function createBaseClient() {
  const client = new PrismaClient({
    adapter: createAdapter(),
    log: [
      { emit: "event", level: "error" },
      ...(env.NODE_ENV === "development" ? [{ emit: "stdout" as const, level: "warn" as const }] : []),
    ],
    transactionOptions: { maxWait: 10_000, timeout: 20_000 },
  })
  client.$on("error", (event) => {
    if (TRANSIENT_DB_ERROR.test(event.message)) return
    console.error(`prisma:error ${event.message}`)
  })
  return client
}

/** Un-extended client — used internally by the audit writer to avoid recursion. */
export const prismaBase = globalForPrisma.prismaBase ?? createBaseClient()

if (env.NODE_ENV !== "production") {
  globalForPrisma.prismaBase = prismaBase
}

export type { PrismaClient }
