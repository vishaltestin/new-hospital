import { AsyncLocalStorage } from "node:async_hooks"
import mariadb from "mariadb"

import { AppError } from "@/lib/errors"
import { env } from "@/lib/env"

/**
 * Per-record serialisation for server actions.
 *
 * Most actions read a record, check its state ("is this invoice still open?",
 * "is this prescription still undispensed?") and then write in a transaction.
 * Two submissions arriving together — two counters, or one double-click —
 * would both pass the check. Holding a database named lock (GET_LOCK) on every
 * record id in the action input makes the second request wait until the first
 * has committed, so its own checks then see the new state and reject cleanly.
 *
 * Named locks live in MariaDB, so this also holds across several app servers.
 * Locks are taken in sorted order (no lock-order deadlocks) and are re-entrant
 * within one request.
 */

const CUID = /^c[a-z0-9]{20,32}$/
const MAX_LOCKS = 6
const WAIT_SECONDS = 12

declare const globalThis: { __entityLockPool?: mariadb.Pool } & typeof global

function pool() {
  if (!globalThis.__entityLockPool) {
    const url = new URL(env.DATABASE_URL)
    globalThis.__entityLockPool = mariadb.createPool({
      host: url.hostname,
      port: url.port ? Number(url.port) : 3306,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: url.pathname.replace(/^\//, ""),
      connectionLimit: Number(process.env.ENTITY_LOCK_POOL_SIZE ?? 20),
      acquireTimeout: 15_000,
    })
  }
  return globalThis.__entityLockPool
}

const held = new AsyncLocalStorage<Set<string>>()

/** Record ids at the top level of an action input (and one level into `data`). */
export function lockKeysFrom(input: unknown): string[] {
  if (!input || typeof input !== "object" || Array.isArray(input)) return []
  const keys = new Set<string>()
  const scan = (value: Record<string, unknown>) => {
    for (const [field, candidate] of Object.entries(value)) {
      if (typeof candidate === "string" && CUID.test(candidate) && /id$/i.test(field)) {
        keys.add(candidate)
      }
    }
  }
  scan(input as Record<string, unknown>)
  const nested = (input as Record<string, unknown>).data
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    scan(nested as Record<string, unknown>)
  }
  return [...keys].sort().slice(0, MAX_LOCKS)
}

export async function withEntityLocks<T>(ids: string[], fn: () => Promise<T>): Promise<T> {
  const already = held.getStore()
  const needed = ids.filter((id) => !already?.has(id))
  if (needed.length === 0) return fn()

  let connection: mariadb.PoolConnection
  try {
    connection = await pool().getConnection()
  } catch {
    throw new AppError("The system is busy right now. Please try again in a moment.", {
      code: "UNAVAILABLE",
      status: 503,
    })
  }

  const acquired: string[] = []
  try {
    for (const id of needed) {
      const name = `hms:${id}`
      const rows = (await connection.query("SELECT GET_LOCK(?, ?) AS ok", [name, WAIT_SECONDS])) as {
        ok: number | bigint | null
      }[]
      if (Number(rows[0]?.ok) !== 1) {
        throw new AppError(
          "Someone else is working on this record right now. Please try again in a moment.",
          { code: "CONFLICT", status: 409 }
        )
      }
      acquired.push(name)
    }

    const scope = new Set([...(already ?? []), ...needed])
    return await held.run(scope, fn)
  } finally {
    for (const name of acquired.reverse()) {
      await connection.query("SELECT RELEASE_LOCK(?)", [name]).catch(() => undefined)
    }
    connection.release()
  }
}
