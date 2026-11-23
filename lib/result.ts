import { z } from "zod"

/**
 * Every server action returns this discriminated union. It gives the client a
 * single, typed shape to render errors from and keeps Prisma/stack traces off
 * the wire.
 */
export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | {
      ok: false
      error: string
      code?: ActionErrorCode
      fieldErrors?: Record<string, string[]>
    }

export type ActionErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "VALIDATION"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "TWO_FACTOR_REQUIRED"
  | "UNAVAILABLE"
  | "INTERNAL"

export function actionOk<T>(data: T, message?: string): ActionResult<T> {
  return { ok: true, data, message }
}

export function actionError(
  error: string,
  options: {
    code?: ActionErrorCode
    fieldErrors?: Record<string, string[]>
  } = {}
): ActionResult<never> {
  return {
    ok: false,
    error,
    code: options.code,
    fieldErrors: options.fieldErrors,
  }
}

export function fromZodError(error: z.ZodError): ActionResult<never> {
  const flattened = error.flatten()
  const fieldErrors = Object.fromEntries(
    Object.entries(flattened.fieldErrors).filter(
      (entry): entry is [string, string[]] =>
        Array.isArray(entry[1]) && entry[1].length > 0
    )
  )

  return {
    ok: false,
    error: "Please correct the highlighted fields.",
    code: "VALIDATION",
    fieldErrors,
  }
}

/** Type guard used by client components before touching `data`. */
export function isOk<T>(
  result: ActionResult<T>
): result is { ok: true; data: T; message?: string } {
  return result.ok
}
