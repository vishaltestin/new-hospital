/**
 * Route-of-administration rules by dosage form. Pure functions, shared by the
 * prescription writer (sensible default), the server action (safety check) and
 * the seed.
 */

type Form = string
type Route = string

const DEFAULT_ROUTE: Record<Form, Route> = {
  TABLET: "ORAL",
  CAPSULE: "ORAL",
  SYRUP: "ORAL",
  SUSPENSION: "ORAL",
  SACHET: "ORAL",
  INJECTION: "IV",
  INHALER: "INHALATION",
  OINTMENT: "TOPICAL",
  PATCH: "TOPICAL",
  DROPS: "OPHTHALMIC",
  SUPPOSITORY: "RECTAL",
  OTHER: "ORAL",
}

/** Routes that are physically impossible for a form. */
const FORBIDDEN: Record<Form, Route[]> = {
  INJECTION: ["ORAL", "TOPICAL", "INHALATION", "RECTAL", "NASAL", "OPHTHALMIC"],
  TABLET: ["IV", "IM", "SC", "INHALATION", "OPHTHALMIC"],
  CAPSULE: ["IV", "IM", "SC", "INHALATION", "OPHTHALMIC"],
  SYRUP: ["IV", "IM", "SC", "INHALATION", "OPHTHALMIC", "TOPICAL"],
  SUSPENSION: ["IV", "IM", "SC", "INHALATION", "OPHTHALMIC"],
  SACHET: ["IV", "IM", "SC", "INHALATION", "OPHTHALMIC"],
  INHALER: ["IV", "IM", "SC", "ORAL", "RECTAL", "OPHTHALMIC"],
  OINTMENT: ["IV", "IM", "SC", "ORAL", "INHALATION"],
  PATCH: [
    "IV",
    "IM",
    "SC",
    "ORAL",
    "INHALATION",
    "RECTAL",
    "OPHTHALMIC",
    "NASAL",
  ],
  SUPPOSITORY: ["IV", "IM", "SC", "ORAL", "INHALATION", "OPHTHALMIC", "NASAL"],
}

export function defaultRouteForForm(form: Form): Route {
  return DEFAULT_ROUTE[form] ?? "ORAL"
}

export function isRouteCompatible(form: Form, route: Route): boolean {
  return !(FORBIDDEN[form] ?? []).includes(route)
}

/** Routes worth offering for a form, default first. */
export function routesForForm<R extends Route>(
  form: Form,
  all: readonly R[]
): R[] {
  const allowed = all.filter((route) => isRouteCompatible(form, route))
  const preferred = allowed.find((route) => route === defaultRouteForForm(form))
  return preferred
    ? [preferred, ...allowed.filter((route) => route !== preferred)]
    : allowed
}
