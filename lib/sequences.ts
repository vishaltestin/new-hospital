import type { Tx } from "@/lib/prisma"

interface SequenceToken {
  YYYY?: string
  YY?: string
  MM?: string
}

function renderPattern(pattern: string, tokens: SequenceToken): string {
  return pattern
    .replace(/\{YYYY\}/g, () => tokens.YYYY ?? "")
    .replace(/\{YY\}/g, () => tokens.YY ?? "")
    .replace(/\{MM\}/g, () => tokens.MM ?? "")
}

export interface ConsumedSequence {
  value: number
  formatted: string
}

/**
 * Atomically allocates the next value of a named sequence and renders it with
 * the configured prefix/padding (supports {YYYY}, {YY}, {MM} tokens).
 *
 * Must be called inside a transaction so a failed insert rolls the counter back
 * — this is what keeps invoice and UHID numbers gap-free.
 *
 * The increment is a single UPDATE, so it takes the row lock before reading.
 * Called as the first statement of a transaction it simply queues behind other
 * allocators; called later it may hit a snapshot conflict, which `withTx`
 * replays automatically.
 */
export async function consumeSequence(
  tx: Tx,
  key: string
): Promise<ConsumedSequence> {
  const now = new Date()
  const year = now.getFullYear()

  const updated = await tx.$executeRaw`
    UPDATE NumberSequence
       SET nextValue = IF(resetYearly AND (year IS NULL OR year <> ${year}), 2, nextValue + 1),
           year = ${year},
           updatedAt = NOW(3)
     WHERE \`key\` = ${key}`

  if (updated === 0) {
    throw new Error(`Number sequence "${key}" is not configured`)
  }

  const sequence = await tx.numberSequence.findUnique({
    where: { key },
    select: { nextValue: true, prefix: true, suffix: true, padding: true },
  })
  if (!sequence) {
    throw new Error(`Number sequence "${key}" is not configured`)
  }

  const value = sequence.nextValue - 1
  const tokens: SequenceToken = {
    YYYY: String(year),
    YY: String(year).slice(-2),
    MM: String(now.getMonth() + 1).padStart(2, "0"),
  }

  const formatted = `${renderPattern(sequence.prefix, tokens)}${String(
    value
  ).padStart(sequence.padding, "0")}${renderPattern(sequence.suffix, tokens)}`

  return { value, formatted }
}

/** Peek at the next value without consuming it (for UI previews). */
export async function peekSequence(tx: Tx, key: string): Promise<string> {
  const sequence = await tx.numberSequence.findUnique({ where: { key } })
  if (!sequence) return "—"

  const now = new Date()
  const tokens: SequenceToken = {
    YYYY: String(now.getFullYear()),
    YY: String(now.getFullYear()).slice(-2),
    MM: String(now.getMonth() + 1).padStart(2, "0"),
  }

  return `${renderPattern(sequence.prefix, tokens)}${String(
    sequence.nextValue
  ).padStart(sequence.padding, "0")}${renderPattern(sequence.suffix, tokens)}`
}

export const SEQUENCE_KEYS = {
  patientMrn: "patient.mrn",
  invoice: "billing.invoice",
  labOrder: "lab.order",
  admission: "ipd.admission",
  prescription: "pharmacy.prescription",
} as const
