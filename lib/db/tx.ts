import { ConflictError } from "@/lib/errors"
import { prisma, type Tx } from "@/lib/prisma"

/**
 * Transaction runner used by every write path.
 *
 * MariaDB (11.6+, `innodb_snapshot_isolation=ON`) refuses to write a row that
 * another transaction changed after ours took its snapshot — error 1020,
 * surfaced by Prisma as P2039. That is the database protecting us from lost
 * updates, and it decides what is safe to retry:
 *
 *  • a conflict on `NumberSequence` is pure counter contention (two clerks
 *    allocating the next UHID at the same moment). Nothing business-relevant
 *    was decided on stale data, so the whole transaction is replayed.
 *  • "could not start a transaction in time" means no statement ran — replay.
 *  • a conflict on any other table means somebody else just changed the very
 *    record this request was acting on (paid the same bill, took the same
 *    bed). Replaying would act on a decision made from stale data, so the user
 *    gets a clear conflict message and refreshes.
 *
 * Pass `retry: "all"` only when every guard lives inside `fn` and re-reads
 * fresh rows (booking does this).
 */
export interface TxOptions {
  timeout?: number
  maxWait?: number
  isolationLevel?: "ReadUncommitted" | "ReadCommitted" | "RepeatableRead" | "Serializable"
  retry?: "safe" | "all"
  attempts?: number
}

const DEFAULTS = { timeout: 20_000, maxWait: 10_000, attempts: 8 }

function describe(error: unknown) {
  const code = (error as { code?: string }).code
  const message = error instanceof Error ? error.message : String(error)
  return { code, message }
}

function classify(error: unknown): "retry" | "retry-if-all" | "conflict" | "other" {
  const { code, message } = describe(error)
  const changed = code === "P2039" || /Code: `1020`|has changed since last read/.test(message)
  if (changed) return /NumberSequence/.test(message) ? "retry" : "conflict"
  if (code === "P2028" && /Unable to start a transaction/.test(message)) return "retry"
  if (code === "P2034" || /Code: `1213`|Deadlock found/.test(message)) return "retry-if-all"
  if (/Code: `1205`|Lock wait timeout/.test(message)) return "retry-if-all"
  return "other"
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export async function withTx<T>(fn: (tx: Tx) => Promise<T>, options: TxOptions = {}): Promise<T> {
  const attempts = options.attempts ?? DEFAULTS.attempts
  const retryAll = options.retry === "all"

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await prisma.$transaction(fn, {
        timeout: options.timeout ?? DEFAULTS.timeout,
        maxWait: options.maxWait ?? DEFAULTS.maxWait,
        ...(options.isolationLevel ? { isolationLevel: options.isolationLevel } : {}),
      })
    } catch (error) {
      const kind = classify(error)
      const retryable = kind === "retry" || (kind === "retry-if-all" && retryAll)
      if (retryable && attempt < attempts) {
        // Jittered backoff so replaying transactions do not collide again in lock-step.
        await sleep(15 * attempt + Math.floor(Math.random() * 40))
        continue
      }
      if (kind === "conflict" || kind === "retry-if-all" || (kind === "retry" && attempt >= attempts)) {
        throw new ConflictError(
          "Someone else just updated this record. Refresh the page and try again."
        )
      }
      throw error
    }
  }
}

/**
 * Takes row locks (SELECT … FOR UPDATE) on the given ids. Call it as the FIRST
 * statement of a transaction: InnoDB creates the read snapshot at the first
 * plain read, so every read after the lock sees the latest committed data and
 * concurrent requests for the same record queue up instead of racing.
 */
export async function lockRows(tx: Tx, table: string, ids: string[]) {
  if (!/^[A-Za-z]+$/.test(table)) throw new Error(`Invalid table name: ${table}`)
  if (ids.length === 0) return
  const placeholders = ids.map(() => "?").join(", ")
  await tx.$queryRawUnsafe(`SELECT id FROM \`${table}\` WHERE id IN (${placeholders}) FOR UPDATE`, ...ids)
}
