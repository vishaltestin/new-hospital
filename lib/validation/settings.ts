import { z } from "zod"

export const organizationProfileSchema = z.object({
  name: z.string().trim().min(2, "Hospital name is required").max(160),
  legalName: z.string().trim().max(160).optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  email: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .refine((value) => !value || z.string().email().safeParse(value).success, {
      message: "Enter a valid email address",
    }),
  website: z.string().trim().max(120).optional().or(z.literal("")),
  addressLine1: z.string().trim().max(160).optional().or(z.literal("")),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  state: z.string().trim().max(80).optional().or(z.literal("")),
  postalCode: z.string().trim().max(12).optional().or(z.literal("")),
  country: z.string().trim().length(2, "Use a 2-letter country code"),
  taxId: z.string().trim().max(40).optional().or(z.literal("")),
  currency: z.enum(["INR", "USD", "EUR", "GBP", "AED", "SGD"]),
  locale: z.enum(["en-IN", "en-US", "en-GB", "ar-AE", "fr-FR"]),
  timezone: z.enum([
    "Asia/Kolkata",
    "UTC",
    "America/New_York",
    "Europe/London",
    "Asia/Dubai",
    "Asia/Singapore",
  ]),
  patientIdLabel: z.string().trim().min(2, "Label is required").max(12),
  patientIdPrefix: z.string().trim().min(1).max(6),
  taxLabel: z.string().trim().min(2).max(12),
})

export type OrganizationProfileInput = z.infer<typeof organizationProfileSchema>

export const settingValueSchema = z.object({
  key: z.string().min(1),
  value: z.string(),
})
