"use client"

import { useCallback, useMemo, useState, type SetStateAction } from "react"
import {
  useForm,
  useWatch,
  type FieldPath,
  type FieldValues,
  type PathValue,
  type UseFormProps,
  type UseFormReturn,
} from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import type { z } from "zod"

import { formSchemaFor } from "@/lib/forms/form-schema"
import type { ActionResult } from "@/lib/result"

/**
 * react-hook-form bound to a zod schema — normally the very schema the server
 * action parses with, so the browser and the server enforce identical rules.
 *
 * Field types come from `defaultValues` (the shape inputs actually hold —
 * strings for amounts, etc.); the schema decides what is valid. Submit
 * `form.getValues()` to the action, which re-validates authoritatively.
 */
export function useZodForm<TValues extends FieldValues>(
  schema: z.ZodType,
  options: Omit<UseFormProps<TValues>, "resolver" | "defaultValues"> & {
    defaultValues: TValues
    /** "fields" (default) checks only fields the form holds; "full" applies the schema as-is. */
    scope?: "fields" | "full"
  }
): UseFormReturn<TValues> {
  const { scope = "fields", ...rest } = options
  // Defaults are fixed at mount (like useState initialisers), so is the schema.
  const [initial] = useState(rest.defaultValues)
  const resolverSchema = useMemo(
    () => (scope === "full" ? schema : formSchemaFor(schema, initial)),
    [schema, scope, initial]
  )
  return useForm<TValues>({
    // The resolver validates the input shape; parsed output is not used
    // client-side (the server re-parses), so it is typed loosely.
    resolver: zodResolver(resolverSchema as never) as never,
    mode: "onTouched",
    reValidateMode: "onChange",
    ...(rest as UseFormProps<TValues>),
  })
}

/**
 * `useState`-shaped access to one form field: `[value, setValue]`.
 * Setting a value marks it dirty and re-validates once the form has been
 * submitted, so inline errors clear as the user corrects them.
 */
export function useField<TValues extends FieldValues, TName extends FieldPath<TValues>>(
  form: UseFormReturn<TValues>,
  name: TName
): [PathValue<TValues, TName>, (value: SetStateAction<PathValue<TValues, TName>>) => void] {
  const typed = form
  const value = useWatch({ control: typed.control, name }) as PathValue<TValues, TName>
  const setValue = useCallback(
    (action: SetStateAction<PathValue<TValues, TName>>) => {
      // Same contract as useState: accepts a value or an updater of the latest value.
      const next =
        typeof action === "function"
          ? (action as (current: PathValue<TValues, TName>) => PathValue<TValues, TName>)(typed.getValues(name))
          : action
      typed.setValue(name, next, {
        shouldDirty: true,
        shouldTouch: true,
        // Re-check only to clear an error being corrected, so programmatic
        // resets after a successful save never flash "required".
        shouldValidate: typed.getFieldState(name).invalid,
      })
    },
    [typed, name]
  )
  return [value, setValue]
}

/** Puts a failed action's per-field messages back onto the form. */
export function applyServerErrors<TValues extends FieldValues>(
  form: UseFormReturn<TValues>,
  result: ActionResult<unknown>
): boolean {
  if (result.ok || !result.fieldErrors) return false
  const typed = form
  let applied = false
  for (const [field, messages] of Object.entries(result.fieldErrors)) {
    if (!messages?.[0]) continue
    typed.setError(field as FieldPath<TValues>, { type: "server", message: messages[0] })
    applied = true
  }
  return applied
}

/**
 * `useState`-shaped access to a whole form whose state used to be one object:
 * `[values, setValues]`, where `setValues` accepts an object or an updater.
 */
export function useFormValues<TValues extends FieldValues>(
  form: UseFormReturn<TValues>
): [TValues, (next: TValues | ((current: TValues) => TValues)) => void] {
  const values = useWatch({ control: form.control }) as TValues
  const setValues = useCallback(
    (next: TValues | ((current: TValues) => TValues)) => {
      const current = form.getValues()
      const resolved = typeof next === "function" ? (next as (c: TValues) => TValues)(current) : next
      for (const key of Object.keys(resolved) as FieldPath<TValues>[]) {
        const value = (resolved as Record<string, unknown>)[key]
        if (Object.is(value, (current as Record<string, unknown>)[key])) continue
        form.setValue(key, value as PathValue<TValues, typeof key>, {
          shouldDirty: true,
          shouldTouch: true,
          shouldValidate: form.getFieldState(key).invalid,
        })
      }
    },
    [form]
  )
  return [{ ...form.getValues(), ...values }, setValues]
}
