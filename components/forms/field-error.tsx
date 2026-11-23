"use client"

import { useEffect, useRef } from "react"
import { get, useFormState, type Control, type FieldPath, type FieldValues } from "react-hook-form"

import { cn } from "@/lib/utils"

/**
 * Inline validation message for one field of a react-hook-form form.
 * Renders nothing while the field is valid.
 */
export function FieldError<TValues extends FieldValues>({
  control,
  name,
  className,
}: {
  control: Control<TValues>
  name: FieldPath<TValues>
  className?: string
}) {
  const { errors } = useFormState({ control, name })
  const error = get(errors, name) as { message?: string } | undefined
  const ref = useRef<HTMLParagraphElement>(null)
  const message = error?.message

  // Flag the control this message sits under, so the input picks up its
  // invalid styling (red border/ring) and screen readers announce the state.
  useEffect(() => {
    const control = message ? controlBefore(ref.current) : null
    if (!control || control.hasAttribute("aria-invalid")) return
    control.setAttribute("aria-invalid", "true")
    return () => control.removeAttribute("aria-invalid")
  }, [message])

  if (!message) return null
  return (
    <p ref={ref} role="alert" data-slot="field-error" className={cn("text-xs font-medium text-destructive", className)}>
      {error.message}
    </p>
  )
}

const CONTROL = "input:not([type=hidden]), textarea, select, [role=combobox], button[data-slot=select-trigger]"

function controlBefore(node: HTMLElement | null): HTMLElement | null {
  // Walk back a few siblings: Radix Select may leave a hidden native <select>
  // between its trigger and this message.
  let previous = node?.previousElementSibling ?? null
  for (let step = 0; previous && step < 3; step++, previous = previous.previousElementSibling) {
    if (!(previous instanceof HTMLElement) || previous.closest("[aria-hidden=true]")) continue
    if (previous.matches(CONTROL)) return previous
    const inner = previous.querySelector<HTMLElement>(CONTROL)
    if (inner && !inner.closest("[aria-hidden=true]")) return inner
  }
  return null
}

/** Form-level summary for errors on fields that have no visible input. */
export function FormErrorSummary<TValues extends FieldValues>({
  control,
  names,
  className,
}: {
  control: Control<TValues>
  names: FieldPath<TValues>[]
  className?: string
}) {
  const { errors } = useFormState({ control })
  const messages = names
    .map((name) => (get(errors, name) as { message?: string } | undefined)?.message)
    .filter((message): message is string => Boolean(message))
  if (!messages.length) return null
  return (
    <div role="alert" className={cn("rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive", className)}>
      {messages.map((message) => (
        <p key={message}>{message}</p>
      ))}
    </div>
  )
}

export type { FieldValues }
