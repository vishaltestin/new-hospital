import { Prisma } from "@/generated/prisma/client"

/**
 * Domain errors. Route handlers and server actions translate these into
 * ActionResult / HTTP responses; anything else is treated as a 500 and logged
 * without leaking internals.
 */
export class AppError extends Error {
  readonly code: string
  readonly status: number
  readonly expose: boolean

  constructor(
    message: string,
    options: { code?: string; status?: number; expose?: boolean } = {}
  ) {
    super(message)
    this.name = new.target.name
    this.code = options.code ?? "INTERNAL"
    this.status = options.status ?? 500
    this.expose = options.expose ?? this.status < 500
  }
}

export class UnauthenticatedError extends AppError {
  constructor(message = "You must sign in to continue.") {
    super(message, { code: "UNAUTHENTICATED", status: 401 })
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to perform this action.") {
    super(message, { code: "FORBIDDEN", status: 403 })
  }
}

export class NotFoundError extends AppError {
  constructor(entity = "Record") {
    super(`${entity} not found.`, { code: "NOT_FOUND", status: 404 })
  }
}

export class ConflictError extends AppError {
  constructor(message = "That change conflicts with existing data.") {
    super(message, { code: "CONFLICT", status: 409 })
  }
}

export class ValidationError extends AppError {
  constructor(message = "The submitted data is invalid.") {
    super(message, { code: "VALIDATION", status: 422 })
  }
}

export class RateLimitError extends AppError {
  constructor(message = "Too many attempts. Please try again shortly.") {
    super(message, { code: "RATE_LIMITED", status: 429 })
  }
}

/** Maps Prisma error codes onto domain errors. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002": {
        const target = Array.isArray(error.meta?.target)
          ? (error.meta?.target as string[]).join(", ")
          : "value"
        return new ConflictError(`A record with this ${target} already exists.`)
      }
      case "P2003":
        return new ConflictError(
          "This record is referenced by other data and cannot be changed."
        )
      case "P2025":
        return new NotFoundError()
      case "P2039":
      case "P2034":
        return new ConflictError(
          "The record was modified concurrently. Please retry."
        )
      case "P2028":
      case "P1001":
      case "P1008":
      case "P2024":
        // Pool exhausted, transaction could not start in time, or DB unreachable.
        return new AppError(
          "The system is busy right now. Please try again in a moment.",
          { code: "UNAVAILABLE", status: 503 }
        )
      default:
        return new AppError("Database request failed.", { status: 500 })
    }
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return new ValidationError("Invalid query submitted.")
  }

  return new AppError("Something went wrong. Please try again.", {
    status: 500,
  })
}

/** Converts any thrown value into an ActionResult-shaped failure. */
export function toActionFailure(error: unknown) {
  const appError = toAppError(error)

  if (!appError.expose || appError.status >= 500) {
    const code = (error as { code?: string }).code
    console.error(`[action] ${code ?? "unhandled"} error:`, error instanceof Error ? error.message : error)
  }

  return {
    ok: false as const,
    error: appError.message,
    code: appError.code as never,
  }
}
