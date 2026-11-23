import { prismaBase } from "@/lib/prisma"
import {
  decryptSecret,
  hashRecoveryCode,
  looksLikeRecoveryCode,
  verifyTotp,
} from "@/lib/auth/totp"

export type SecondFactorUser = {
  id: string
  twoFactorSecret: string | null
  twoFactorLastStep: number | null
  twoFactorRecoveryCodes: string | null
}

export function parseRecoveryHashes(stored: string | null): string[] {
  if (!stored) return []
  try {
    const value = JSON.parse(stored)
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []
  } catch {
    return []
  }
}

/**
 * Checks and *consumes* a second factor. Both branches are compare-and-set
 * single statements, so two parallel requests carrying the same code cannot
 * both succeed:
 *  - TOTP: the matched step must be newer than the last accepted step.
 *  - Recovery code: the stored list must be unchanged since we read it.
 */
export async function consumeSecondFactor(
  user: SecondFactorUser,
  rawCode: string
): Promise<{ ok: false } | { ok: true; method: "totp" | "recovery"; recoveryLeft?: number }> {
  const code = rawCode.trim()
  if (!user.twoFactorSecret || !code) return { ok: false }

  if (looksLikeRecoveryCode(code)) {
    const hashes = parseRecoveryHashes(user.twoFactorRecoveryCodes)
    const hash = hashRecoveryCode(code)
    if (!hashes.includes(hash)) return { ok: false }
    const remaining = hashes.filter((item) => item !== hash)
    const updated = await prismaBase.$executeRaw`UPDATE User SET twoFactorRecoveryCodes = ${JSON.stringify(remaining)} WHERE id = ${user.id} AND twoFactorRecoveryCodes = ${user.twoFactorRecoveryCodes}`
    return updated === 1 ? { ok: true, method: "recovery", recoveryLeft: remaining.length } : { ok: false }
  }

  let secret: string
  try {
    secret = decryptSecret(user.twoFactorSecret)
  } catch {
    console.error(`[2fa] could not decrypt the secret for user ${user.id}; was AUTH_SECRET rotated?`)
    return { ok: false }
  }
  const step = verifyTotp(secret, code, { afterStep: user.twoFactorLastStep })
  if (step === null) return { ok: false }
  const updated = await prismaBase.$executeRaw`UPDATE User SET twoFactorLastStep = ${step} WHERE id = ${user.id} AND (twoFactorLastStep IS NULL OR twoFactorLastStep < ${step})`
  return updated === 1 ? { ok: true, method: "totp" } : { ok: false }
}
