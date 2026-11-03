/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Integration registry.
 *
 * One honest list of the outside services this hospital can talk to, and the
 * environment variables each one needs. Status is *derived* — an integration is
 * "configured" only when every variable it declares is present — so nobody can
 * be told a channel is live when the credential is missing.
 *
 * Values are never read out to the UI, only presence. A page that prints an API
 * key is a page that leaks it on the first screen-share.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export type IntegrationCategory =
  | "MESSAGING"
  | "PAYMENTS"
  | "INTEROPERABILITY"
  | "ACCOUNTING"

export interface IntegrationDef {
  key: string
  name: string
  category: IntegrationCategory
  /** What the hospital gets once it is wired. */
  summary: string
  /** Environment variables that must all be present for the channel to be live. */
  envVars: readonly string[]
  /** When it is switched on, where its output lands in this app. */
  touches: string
}

export const INTEGRATIONS: readonly IntegrationDef[] = [
  {
    key: "sms",
    name: "SMS gateway",
    category: "MESSAGING",
    summary:
      "Appointment reminders, OPD token alerts and result-ready messages by text message.",
    envVars: ["SMS_PROVIDER", "SMS_API_KEY", "SMS_SENDER_ID"],
    touches: "Notifications · appointment reminders",
  },
  {
    key: "email",
    name: "Transactional email",
    category: "MESSAGING",
    summary: "Invoice copies, discharge summaries and password resets over SMTP.",
    envVars: ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"],
    touches: "Notifications · billing",
  },
  {
    key: "whatsapp",
    name: "WhatsApp Business",
    category: "MESSAGING",
    summary:
      "Reminders and report-ready messages on WhatsApp, using pre-approved message templates.",
    envVars: ["WHATSAPP_PHONE_ID", "WHATSAPP_TOKEN"],
    touches: "Notifications · patient portal",
  },
  {
    key: "payments",
    name: "Payment gateway",
    category: "PAYMENTS",
    summary:
      "UPI and card collection against an invoice, reconciled back to the payment ledger.",
    envVars: ["PAYMENT_GATEWAY_KEY", "PAYMENT_GATEWAY_SECRET"],
    touches: "Billing · payments",
  },
  {
    key: "abdm",
    name: "ABDM / ABHA",
    category: "INTEROPERABILITY",
    summary:
      "Link patient records to ABHA numbers and push consented health records to the national stack.",
    envVars: ["ABDM_CLIENT_ID", "ABDM_CLIENT_SECRET"],
    touches: "Patients · consent artefacts",
  },
  {
    key: "hl7",
    name: "PACS / HL7 lab interface",
    category: "INTEROPERABILITY",
    summary:
      "Bi-directional link to an analyser or imaging archive so results land without a typist.",
    envVars: ["HL7_ENDPOINT", "HL7_API_KEY"],
    touches: "Laboratory · radiology",
  },
  {
    key: "tally",
    name: "Accounting export",
    category: "ACCOUNTING",
    summary:
      "Daily collections, invoices and payroll journals exported in a Tally-importable shape.",
    envVars: ["TALLY_LEDGER_MAP"],
    touches: "Reports · payroll",
  },
]

export type IntegrationStatus = "configured" | "partial" | "awaiting"

export function integrationStatus(
  definition: IntegrationDef,
  env: NodeJS.ProcessEnv = process.env
): IntegrationStatus {
  const present = definition.envVars.filter((name) => Boolean(env[name]?.trim())).length
  if (present === 0) return "awaiting"
  return present === definition.envVars.length ? "configured" : "partial"
}

export function integrationSummary(env: NodeJS.ProcessEnv = process.env) {
  const rows = INTEGRATIONS.map((definition) => ({
    ...definition,
    status: integrationStatus(definition, env),
    present: definition.envVars.filter((name) => Boolean(env[name]?.trim())).length,
  }))

  return {
    rows,
    configured: rows.filter((row) => row.status === "configured").length,
    awaiting: rows.filter((row) => row.status === "awaiting").length,
  }
}
