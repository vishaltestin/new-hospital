import { prismaBase } from "@/lib/prisma-base"

/**
 * Rate limiter shared by every app instance.
 *
 * Counters live in the `RateLimitBucket` table as fixed windows and are read as
 * a sliding estimate (current window + the overlapping share of the previous
 * one), which avoids the burst-at-the-boundary weakness of plain fixed windows.
 * One atomic `INSERT … ON DUPLICATE KEY UPDATE` per hit keeps it race-free.
 *
 * If the database is unreachable the check falls back to an in-process window,
 * so a limit always applies — just per instance until the database is back.
 * Per-account lockout and database constraints remain the authoritative controls.
 */
export interface RateLimitResult {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

export async function rateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<RateLimitResult> {
  const now = Date.now()
  const bucketKey = key.slice(0, 191)
  const current = Math.floor(now / windowMs) * windowMs
  const previous = current - windowMs
  try {
    await prismaBase.$executeRaw`
      INSERT INTO RateLimitBucket (\`key\`, windowStart, hits, expiresAt)
      VALUES (${bucketKey}, ${current}, 1, ${new Date(current + 2 * windowMs)})
      ON DUPLICATE KEY UPDATE hits = hits + 1`
    const rows = await prismaBase.$queryRaw<{ windowStart: bigint | number; hits: number }[]>`
      SELECT windowStart, hits FROM RateLimitBucket
      WHERE \`key\` = ${bucketKey} AND windowStart IN (${current}, ${previous})`

    let currentHits = 0
    let previousHits = 0
    for (const row of rows) {
      if (Number(row.windowStart) === current) currentHits = Number(row.hits)
      else previousHits = Number(row.hits)
    }
    const overlap = 1 - (now - current) / windowMs
    const estimate = currentHits + previousHits * overlap

    if (Math.random() < 0.01) void sweepExpired()

    if (estimate > limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((current + windowMs - now) / 1000)),
      }
    }
    return { allowed: true, remaining: Math.max(0, Math.floor(limit - estimate)), retryAfterSeconds: 0 }
  } catch (error) {
    console.warn(
      "[rate-limit] shared store unavailable, using in-process window:",
      error instanceof Error ? error.message.split("\n")[0] : error
    )
    return memoryRateLimit(key, limit, windowMs, now)
  }
}

async function sweepExpired() {
  try {
    await prismaBase.$executeRaw`DELETE FROM RateLimitBucket WHERE expiresAt < ${new Date()} LIMIT 1000`
  } catch {
    // Housekeeping only; the next sweep will catch up.
  }
}

// ─── In-process fallback ────────────────────────────────────────────────────

const buckets = new Map<string, number[]>()
let lastSweep = Date.now()

function memoryRateLimit(key: string, limit: number, windowMs: number, now: number): RateLimitResult {
  if (now - lastSweep > 60_000) {
    lastSweep = now
    for (const [bucket, hits] of buckets) {
      if (hits.length === 0 || now - hits[hits.length - 1] > windowMs) buckets.delete(bucket)
    }
  }
  const hits = (buckets.get(key) ?? []).filter((at) => now - at < windowMs)
  if (hits.length >= limit) {
    buckets.set(key, hits)
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((windowMs - (now - hits[0])) / 1000)),
    }
  }
  hits.push(now)
  buckets.set(key, hits)
  return { allowed: true, remaining: limit - hits.length, retryAfterSeconds: 0 }
}
