/** Plain-language reading of common Indian prescription frequency codes. */
const CODES: Record<string, string> = {
  OD: "Once a day",
  QD: "Once a day",
  BD: "Twice a day",
  BID: "Twice a day",
  TDS: "Three times a day",
  TID: "Three times a day",
  QID: "Four times a day",
  QDS: "Four times a day",
  HS: "At bedtime",
  SOS: "Only when needed",
  PRN: "Only when needed",
  STAT: "Immediately, once",
  AC: "Before food",
  PC: "After food",
  Q4H: "Every 4 hours",
  Q6H: "Every 6 hours",
  Q8H: "Every 8 hours",
  Q12H: "Every 12 hours",
  WEEKLY: "Once a week",
}

const SLOTS = ["Morning", "Afternoon", "Night"]

export function describeFrequency(code: string): string | null {
  const trimmed = code.trim().toUpperCase()
  if (CODES[trimmed]) return CODES[trimmed]
  // "1-0-1" / "1-1-1" / "0-0-1" / "½-0-½"
  const parts = trimmed.split(/[-–]/)
  if (
    parts.length === 3 &&
    parts.every((part) => /^(\d+|½|1\/2)$/.test(part))
  ) {
    const taken = parts
      .map((part, index) =>
        part === "0"
          ? null
          : `${SLOTS[index]}${part === "1" ? "" : ` (${part})`}`
      )
      .filter(Boolean)
    return taken.length ? taken.join(" · ") : null
  }
  return null
}
