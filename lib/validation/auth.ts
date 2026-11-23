import { z } from "zod"

import { PASSWORD_MIN_LENGTH, passwordProblems } from "@/lib/auth/password"

export const loginSchema = z.object({
  email: z
    .string()
    .min(1, "Email is required")
    .email("Enter a valid email address")
    .transform((value) => value.toLowerCase().trim()),
  password: z.string().min(1, "Password is required"),
  /** Second step, only when the account has two-factor sign-in on. */
  otp: z.string().trim().max(20).optional(),
  callbackUrl: z.string().optional(),
})

export type LoginInput = z.infer<typeof loginSchema>

export const passwordSchema = z
  .string()
  .min(
    PASSWORD_MIN_LENGTH,
    `Must be at least ${PASSWORD_MIN_LENGTH} characters`
  )
  .superRefine((value, ctx) => {
    for (const problem of passwordProblems(value)) {
      ctx.addIssue({ code: "custom", message: problem })
    }
  })

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "Choose a password you have not used here before",
    path: ["newPassword"],
  })

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .min(1, "Email is required")
    .email("Enter a valid email address"),
})

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, "Reset token is missing"),
    newPassword: passwordSchema,
    confirmPassword: z.string().min(1, "Confirm your new password"),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })

// ─── Two-factor sign-in ──────────────────────────────────────────────────────

export const totpCodeSchema = z.object({
  code: z
    .string()
    .transform((value) => value.replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app")),
})

/** A 6-digit app code or a one-time recovery code (xxxxx-xxxxx). */
export const secondFactorCodeSchema = z
  .string()
  .trim()
  .min(1, "Enter a code")
  .refine(
    (value) => /^\d{3}\s?\d{3}$/.test(value) || /^[a-z0-9]{5}-?[a-z0-9]{5}$/i.test(value),
    "Enter the 6-digit code, or one of your recovery codes"
  )

export const disableTwoFactorSchema = z.object({
  password: z.string().min(1, "Enter your password"),
  code: secondFactorCodeSchema,
})
