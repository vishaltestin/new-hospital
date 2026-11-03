/**
 * Presentation formatting helpers. All values are stored in UTC / plain
 * decimals; the organisation's locale, timezone and currency drive rendering.
 */

export interface OrgFormatOptions {
  locale?: string
  timezone?: string
  currency?: string
  dateFormat?: string
}

const DEFAULTS: Required<OrgFormatOptions> = {
  locale: "en-IN",
  timezone: "Asia/Kolkata",
  currency: "INR",
  dateFormat: "dd/MM/yyyy",
}

export function formatCurrency(
  value: PrismaDecimalLike,
  options: OrgFormatOptions = {}
): string {
  const merged = { ...DEFAULTS, ...options }
  const numeric = toNumber(value)

  return new Intl.NumberFormat(merged.locale, {
    style: "currency",
    currency: merged.currency,
    maximumFractionDigits: 2,
  }).format(numeric)
}

export type PrismaDecimalLike =
  number | string | { toString(): string } | null | undefined

export function toNumber(value: PrismaDecimalLike): number {
  if (value === null || value === undefined) return 0
  if (typeof value === "number") return value
  if (typeof value === "string") return Number.parseFloat(value) || 0
  return Number.parseFloat(value.toString()) || 0
}

export function formatNumber(value: number, locale = DEFAULTS.locale) {
  return new Intl.NumberFormat(locale).format(value)
}

export function formatDate(
  value: Date | string | null | undefined,
  options: OrgFormatOptions = {}
): string {
  if (!value) return "—"
  const merged = { ...DEFAULTS, ...options }
  const date = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return "—"

  return new Intl.DateTimeFormat(merged.locale, {
    timeZone: merged.timezone,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date)
}

export function formatDateTime(
  value: Date | string | null | undefined,
  options: OrgFormatOptions = {}
): string {
  if (!value) return "—"
  const merged = { ...DEFAULTS, ...options }
  const date = typeof value === "string" ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return "—"

  return new Intl.DateTimeFormat(merged.locale, {
    timeZone: merged.timezone,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

export function formatRelative(
  value: Date | string | null | undefined
): string {
  if (!value) return "—"
  const date = typeof value === "string" ? new Date(value) : value
  const diffMs = Date.now() - date.getTime()
  const minutes = Math.round(diffMs / 60_000)

  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes}m ago`

  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`

  const days = Math.round(hours / 24)
  if (days < 30) return `${days}d ago`

  return formatDate(date)
}

export function calculateAge(
  dateOfBirth: Date | string | null | undefined
): number | null {
  if (!dateOfBirth) return null
  const dob =
    typeof dateOfBirth === "string" ? new Date(dateOfBirth) : dateOfBirth
  if (Number.isNaN(dob.getTime())) return null

  const diff = Date.now() - dob.getTime()
  return Math.max(0, Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000)))
}

export function initials(name: string | null | undefined): string {
  if (!name) return "?"
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("")
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
}

/** Masking helper for identifiers shown to users who lack full access. */
export function maskId(value: string | null | undefined, visible = 4): string {
  if (!value) return "—"
  if (value.length <= visible) return value
  return `${"•".repeat(Math.max(0, value.length - visible))}${value.slice(-visible)}`
}
