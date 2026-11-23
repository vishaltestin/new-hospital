import nodemailer, { type Transporter } from "nodemailer"

/**
 * Outbound email. Configure `SMTP_URL` (e.g. smtps://user:pass@smtp.example.com:465)
 * and `MAIL_FROM` to deliver for real. Without them the message is written to
 * the server log as an outbox entry, so development and demos still work and
 * nothing is silently dropped.
 */
export interface MailMessage {
  to: string
  subject: string
  text: string
  html?: string
}

let transporter: Transporter | null | undefined

function getTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter
  const url = process.env.SMTP_URL?.trim()
  transporter = url ? nodemailer.createTransport(url) : null
  return transporter
}

export function mailConfigured(): boolean {
  return Boolean(process.env.SMTP_URL?.trim())
}

export async function sendMail(message: MailMessage): Promise<{ delivered: boolean }> {
  const transport = getTransporter()
  if (!transport) {
    console.info(
      `[mail:outbox] SMTP_URL not set — not sent.\n  To: ${message.to}\n  Subject: ${message.subject}\n  ${message.text.replace(/\n/g, "\n  ")}`
    )
    return { delivered: false }
  }
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM?.trim() || "DigitalFueled HMS <no-reply@digitalfueled.com>",
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    })
    return { delivered: true }
  } catch (error) {
    // Never surface SMTP details to the caller; the request itself still succeeds.
    console.error("[mail] delivery failed:", error instanceof Error ? error.message : error)
    return { delivered: false }
  }
}
