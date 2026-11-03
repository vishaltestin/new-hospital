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
 */
export async function consumeSequence(
  tx: Tx,
  key: string
): Promise<ConsumedSequence> {
  const sequence = await tx.numberSequence.findUnique({ where: { key } })

  if (!sequence) {
    throw new Error(`Number sequence "${key}" is not configured`)
  }

  const now = new Date()
  const year = now.getFullYear()
  const startOfYear = sequence.resetYearly && sequence.year !== year
  const value = startOfYear ? 1 : sequence.nextValue

  const tokens: SequenceToken = {
    YYYY: String(year),
    YY: String(year).slice(-2),
    MM: String(now.getMonth() + 1).padStart(2, "0"),
  }

  const formatted = `${renderPattern(sequence.prefix, tokens)}${String(
    value
  ).padStart(sequence.padding, "0")}${renderPattern(sequence.suffix, tokens)}`

  await tx.numberSequence.update({
    where: { key },
    data: { nextValue: value + 1, year },
  })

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
