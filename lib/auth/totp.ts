import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto"

/**
 * RFC 6238 time-based one-time passwords (the six-digit codes shown by Google
 * Authenticator, Microsoft Authenticator, 1Password, Authy …), RFC 4648 base32,
 * and at-rest encryption for the shared secret. Node's crypto only — no
 * third-party OTP dependency to audit.
 */

const STEP_SECONDS = 30
const DIGITS = 6
/** Accept the previous and next step too: phones drift, people are slow. */
const WINDOW = 1
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

export function base32Encode(buffer: Buffer): string {
  let bits = 0
  let value = 0
  let output = ""
  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31]
  return output
}

export function base32Decode(input: string): Buffer {
  const clean = input.replace(/[\s=-]/g, "").toUpperCase()
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of clean) {
    const index = ALPHABET.indexOf(char)
    if (index === -1) throw new Error("Invalid base32 character")
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

/** 160-bit secret, the size RFC 4226 recommends for HMAC-SHA1. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20))
}

export function currentStep(now = Date.now()): number {
  return Math.floor(now / 1000 / STEP_SECONDS)
}

export function totpAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const hmac = createHmac("sha1", base32Decode(secret)).update(counter).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) |
    hmac[offset + 3]
  return String(binary % 10 ** DIGITS).padStart(DIGITS, "0")
}

/**
 * Returns the matched time step, or null. Callers persist the step and pass it
 * back as `afterStep` so the same code (or an older one) is never accepted
 * twice.
 */
export function verifyTotp(
  secret: string,
  code: string,
  options: { afterStep?: number | null; now?: number } = {}
): number | null {
  const digits = code.replace(/\s/g, "")
  if (!/^\d{6}$/.test(digits)) return null
  const now = currentStep(options.now)
  for (let delta = -WINDOW; delta <= WINDOW; delta++) {
    const step = now + delta
    if (options.afterStep != null && step <= options.afterStep) continue
    const expected = Buffer.from(totpAt(secret, step))
    if (timingSafeEqual(expected, Buffer.from(digits))) return step
  }
  return null
}

export function otpauthUri(secret: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`)
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(DIGITS),
    period: String(STEP_SECONDS),
  })
  return `otpauth://totp/${label}?${params.toString()}`
}

// ─── Secret at rest ──────────────────────────────────────────────────────────

function encryptionKey(): Buffer {
  const secret = process.env.TOTP_ENCRYPTION_KEY || process.env.AUTH_SECRET
  if (!secret) throw new Error("AUTH_SECRET is not set")
  return createHash("sha256").update(`hms-totp:${secret}`).digest()
}

/** AES-256-GCM. Format: v1.<iv>.<tag>.<ciphertext>, all base64url. */
export function encryptSecret(plain: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv)
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()])
  return ["v1", iv, cipher.getAuthTag(), body]
    .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
    .join(".")
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, body] = stored.split(".")
  if (version !== "v1" || !iv || !tag || !body) throw new Error("Unrecognised secret format")
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"))
  decipher.setAuthTag(Buffer.from(tag, "base64url"))
  return Buffer.concat([
    decipher.update(Buffer.from(body, "base64url")),
    decipher.final(),
  ]).toString("utf8")
}

// ─── Recovery codes ──────────────────────────────────────────────────────────

const RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789" // no 0/o, 1/l/i

export function normaliseRecoveryCode(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]/g, "")
}

export function hashRecoveryCode(code: string): string {
  return createHash("sha256").update(`hms-recovery:${normaliseRecoveryCode(code)}`).digest("hex")
}

/** Ten single-use codes, formatted xxxxx-xxxxx. */
export function generateRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const bytes = randomBytes(10)
    const chars = Array.from(bytes, (byte) => RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length])
    return `${chars.slice(0, 5).join("")}-${chars.slice(5).join("")}`
  })
}

export function looksLikeRecoveryCode(code: string): boolean {
  return normaliseRecoveryCode(code).length === 10 && /[a-z]/i.test(code)
}
