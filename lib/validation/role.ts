import { z } from "zod"

export const ROLE_COLORS = [
  "slate",
  "red",
  "orange",
  "amber",
  "lime",
  "green",
  "teal",
  "cyan",
  "sky",
  "blue",
  "indigo",
  "violet",
  "purple",
  "rose",
  "stone",
] as const

export const createRoleSchema = z.object({
  name: z.string().trim().min(2, "Role name is required").max(60),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Slug is required")
    .max(60)
    .regex(
      /^[a-z0-9]+(-[a-z0-9]+)*$/,
      "Use lowercase letters, numbers and dashes"
    ),
  description: z.string().trim().max(280).optional().or(z.literal("")),
  color: z.enum(ROLE_COLORS).default("slate"),
  priority: z.coerce.number().int().min(1).max(999).default(100),
  permissions: z.array(z.string()).default([]),
})

export type CreateRoleInput = z.infer<typeof createRoleSchema>

export const updateRoleSchema = createRoleSchema.partial().extend({
  id: z.string().min(1),
})

export const updateRolePermissionsSchema = z.object({
  roleId: z.string().min(1),
  permissions: z.array(z.string()),
})

export const departmentSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, "Code is required")
    .max(20)
    .regex(/^[A-Z0-9-]+$/, "Use uppercase letters, numbers and dashes"),
  type: z
    .enum(["CLINICAL", "DIAGNOSTIC", "SUPPORT", "ADMINISTRATIVE"])
    .default("CLINICAL"),
  description: z.string().trim().max(280).optional().or(z.literal("")),
  location: z.string().trim().max(120).optional().or(z.literal("")),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  costCenter: z.string().trim().max(40).optional().or(z.literal("")),
  facilityId: z.string().min(1, "Facility is required"),
})

export type DepartmentInput = z.infer<typeof departmentSchema>
