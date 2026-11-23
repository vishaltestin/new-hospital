import { z } from "zod"

/**
 * Adapts a server-action schema for use in a browser form.
 *
 * - Only fields the form actually holds are checked; ids passed in as props
 *   are validated by the server (which re-parses everything anyway).
 * - Inputs hold strings. A value is accepted when it, or the conversion the
 *   submit handler applies anyway ("" → undefined/null, "12" → 12,
 *   "true" → true), satisfies the server rule — so the browser never rejects
 *   what the server would accept, and never accepts what it would reject.
 * - Non-primitive fields (line-item arrays, nested objects) stay
 *   server-validated; their errors come back through `applyServerErrors`.
 */
export function formSchemaFor(schema: z.ZodType, defaults: Record<string, unknown>): z.ZodType {
  const shape = (schema as unknown as { shape?: Record<string, z.ZodType> }).shape
  if (!shape) return schema
  const picked: Record<string, z.ZodType> = {}
  for (const [key, value] of Object.entries(defaults)) {
    const field = shape[key]
    if (!field) continue
    if (value !== null && typeof value === "object") continue
    picked[key] = lenient(field)
  }
  return z.looseObject(picked)
}

function candidates(value: unknown): unknown[] {
  const list: unknown[] = [value]
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (trimmed === "") list.push(undefined, null)
    else {
      list.push(trimmed)
      if (/^-?\d+(\.\d+)?$/.test(trimmed)) list.push(Number(trimmed))
      if (trimmed === "true" || trimmed === "false") list.push(trimmed === "true")
    }
  }
  if (typeof value === "number" && Number.isFinite(value)) list.push(String(value))
  return list
}

function friendly(issue: z.core.$ZodIssue, value: unknown): string {
  const empty = value === undefined || value === null || (typeof value === "string" && value.trim() === "")
  if (issue.code === "invalid_type" || issue.code === "invalid_value" || issue.code === "invalid_union") {
    return empty ? "This field is required" : "Enter a valid value"
  }
  // zod's built-in range wording ("Too big: expected number to be <=250") reads
  // like a stack trace; schema-authored messages pass through untouched.
  if ((issue.code === "too_big" || issue.code === "too_small") && /^Too (big|small)/.test(issue.message)) {
    const big = issue.code === "too_big"
    const limit = Number(big ? (issue as { maximum: unknown }).maximum : (issue as { minimum: unknown }).minimum)
    const inclusive = (issue as { inclusive?: boolean }).inclusive !== false
    switch (issue.origin) {
      case "string":
        return big ? `Use at most ${limit} characters` : limit <= 1 ? "This field is required" : `Enter at least ${limit} characters`
      case "array":
      case "set":
        return big ? `Choose at most ${limit}` : `Add at least ${limit}`
      default:
        return big
          ? `Must be ${inclusive ? "at most" : "less than"} ${limit}`
          : `Must be ${inclusive ? "at least" : "more than"} ${limit}`
    }
  }
  return issue.message
}

function lenient(field: z.ZodType): z.ZodType {
  return z.any().superRefine((value, ctx) => {
    let best: z.core.$ZodIssue | undefined
    for (const candidate of candidates(value)) {
      const result = field.safeParse(candidate)
      if (result.success) return
      const issue = result.error.issues[0]
      // Prefer a rule message ("At least one") over a type mismatch.
      if (!best || (best.code === "invalid_type" && issue?.code !== "invalid_type")) best = issue
    }
    ctx.addIssue({ code: "custom", message: best ? friendly(best, value) : "Enter a valid value" })
  })
}
