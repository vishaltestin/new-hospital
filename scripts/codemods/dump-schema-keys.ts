import { readdirSync, writeFileSync } from "node:fs"
import path from "node:path"
const out: Record<string, string[]> = {}
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- walks zod internals
const keysOf = (s: any): string[] => {
  const def = s?._zod?.def ?? s?.def
  if (!def) return []
  if (def.shape) return Object.keys(def.shape)
  if (def.options) return [...new Set(def.options.flatMap(keysOf))] as string[]
  if (def.in) return keysOf(def.in)
  if (def.innerType) return keysOf(def.innerType)
  if (def.schema) return keysOf(def.schema)
  return []
}
async function main() {
  const dir = path.join(process.cwd(), "lib/validation")
  for (const f of readdirSync(dir)) {
    const mod = await import(path.join(dir, f))
    for (const [k, v] of Object.entries(mod)) if (v && typeof v === "object" && "_zod" in (v as object)) out[k] = keysOf(v)
  }
  writeFileSync("/tmp/schema-keys.json", JSON.stringify(out))
  console.log(Object.keys(out).length, "schemas;", "advanceSchema:", out.advanceSchema, "createAppointmentSchema:", out.createAppointmentSchema)
}
main()
