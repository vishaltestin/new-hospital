import bcrypt from "bcryptjs"

const BCRYPT_ROUNDS = 12

export const PASSWORD_MIN_LENGTH = 10

/** Password policy shared by server validation and the client form. */
export function passwordProblems(password: string): string[] {
  const problems: string[] = []

  if (password.length < PASSWORD_MIN_LENGTH) {
    problems.push(`Must be at least ${PASSWORD_MIN_LENGTH} characters.`)
  }
  if (!/[A-Z]/.test(password))
    problems.push("Must include an uppercase letter.")
  if (!/[a-z]/.test(password)) problems.push("Must include a lowercase letter.")
  if (!/[0-9]/.test(password)) problems.push("Must include a number.")
  if (!/[^A-Za-z0-9]/.test(password)) problems.push("Must include a symbol.")

  return problems
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS)
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  if (!hash) return false
  try {
    return await bcrypt.compare(password, hash)
  } catch {
    return false
  }
}

/**
 * Constant-time-ish dummy comparison so a login attempt for an unknown email
 * costs roughly the same as a real one (mitigates user enumeration by timing).
 */
const DUMMY_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKcEe.QO0jvCN1UyzKH0UZ9eYtK/1jS0Z2YbS"

export async function fakeVerify(password: string): Promise<void> {
  await bcrypt.compare(password, DUMMY_HASH)
}
