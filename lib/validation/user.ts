import { z } from "zod"

import { passwordSchema } from "@/lib/validation/auth"

export const createUserSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  phone: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value.replace(/[\s\-()]/g, "") : undefined)),
  employeeCode: z.string().trim().max(40).optional().or(z.literal("")),
  designation: z.string().trim().max(120).optional().or(z.literal("")),
  speciality: z.string().trim().max(120).optional().or(z.literal("")),
  departmentId: z.string().optional().or(z.literal("")),
  facilityId: z.string().optional().or(z.literal("")),
  roleIds: z.array(z.string()).min(1, "Assign at least one role"),
  password: passwordSchema,
  mustChangePassword: z.boolean().default(true),
})

export type CreateUserInput = z.infer<typeof createUserSchema>

export const updateUserSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2, "Name is required").max(120),
  phone: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value.replace(/[\s\-()]/g, "") : undefined)),
  employeeCode: z.string().trim().max(40).optional().or(z.literal("")),
  designation: z.string().trim().max(120).optional().or(z.literal("")),
  speciality: z.string().trim().max(120).optional().or(z.literal("")),
  departmentId: z.string().optional().or(z.literal("")),
  status: z.enum(["INVITED", "ACTIVE", "SUSPENDED", "INACTIVE"]),
})

export const setUserRolesSchema = z.object({
  userId: z.string().min(1),
  assignments: z
    .array(
      z.object({
        roleId: z.string().min(1),
        scope: z.enum(["ALL", "DEPARTMENT", "OWN"]).default("ALL"),
        departmentId: z.string().optional().nullable(),
      })
    )
    .min(1, "A user needs at least one role"),
})

export const resetUserPasswordSchema = z.object({
  userId: z.string().min(1),
  newPassword: passwordSchema,
  forceLogout: z.boolean().default(true),
})

export const userListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  status: z.enum(["INVITED", "ACTIVE", "SUSPENDED", "INACTIVE"]).optional(),
  roleId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(10),
  sort: z.string().default("createdAt"),
  dir: z.enum(["asc", "desc"]).default("desc"),
})

export const USER_STATUS_LABELS: Record<string, string> = {
  INVITED: "Invited",
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  INACTIVE: "Inactive",
}
