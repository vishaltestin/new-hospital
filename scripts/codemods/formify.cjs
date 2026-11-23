/* eslint-disable */
/**
 * Codemod: converts useState-driven dialogs/forms to react-hook-form + zod.
 *
 *   node scripts/codemods/formify.cjs <file.tsx> [...more]   (writes in place)
 *   DRY=1 node scripts/codemods/formify.cjs <file.tsx>        (report only)
 *
 * Per component it:
 *   1. finds the server action the component calls and that action's zod schema;
 *   2. turns the state the action reads into RHF fields (`useField` / `useFormValues`),
 *      defaults moved into `useZodForm(schema, { defaultValues })`;
 *   3. wraps the submit handler in `fm.handleSubmit(...)` so zod runs first;
 *   4. maps server fieldErrors back onto fields (`applyServerErrors`);
 *   5. drops hand-written validity gates from the submit button's `disabled`;
 *   6. renders inline `<FieldError>` after each bound input, plus a summary for
 *      fields with no input of their own.
 */
const fs = require("fs")
const path = require("path")
const ts = require(path.join(process.cwd(), "node_modules/typescript"))

const ROOT = process.cwd()
const KEYS = JSON.parse(fs.readFileSync("/tmp/schema-keys.json", "utf8"))
const isPrimitiveInit = (n) => !!n && n.kind !== ts.SyntaxKind.NullKeyword && !ts.isArrayLiteralExpression(n) && !ts.isObjectLiteralExpression(n) && !(ts.isIdentifier(n) && n.text === "undefined") && !ts.isArrowFunction(n) && !ts.isNewExpression(n)
const NOT_FIELDS = new Set(["open", "isPending", "pending", "step", "query", "search", "tab", "expanded", "mode", "editing", "show", "visible", "confirm", "confirming"])

// ── action → schema index ───────────────────────────────────────────────────
const schemaFile = {}
for (const file of fs.readdirSync(path.join(ROOT, "lib/validation"))) {
  const text = fs.readFileSync(path.join(ROOT, "lib/validation", file), "utf8")
  for (const m of text.matchAll(/export const (\w+)\s*=/g)) schemaFile[m[1]] = `@/lib/validation/${file.replace(/\.ts$/, "")}`
}
const actionSchema = {}
for (const file of fs.readdirSync(path.join(ROOT, "lib/actions"))) {
  const text = fs.readFileSync(path.join(ROOT, "lib/actions", file), "utf8")
  const exports = [...text.matchAll(/export const (\w+)\s*=/g)]
  exports.forEach((m, i) => {
    const end = i + 1 < exports.length ? exports[i + 1].index : text.length
    const body = text.slice(m.index, end)
    const parsed = body.match(/(\w+)\.safeParse\(\s*input/) || body.match(/(\w+)\.safeParse\(/) || body.match(/(\w+)\.parse\(/)
    if (parsed && schemaFile[parsed[1]]) actionSchema[`${file.replace(/\.ts$/, "")}:${m[1]}`] = parsed[1]
  })
}

function walk(node, fn) {
  fn(node)
  ts.forEachChild(node, (child) => walk(child, fn))
}
function within(node, ancestor) {
  for (let n = node; n; n = n.parent) if (n === ancestor) return true
  return false
}
function identifiersIn(node, sf) {
  const names = new Set()
  walk(node, (n) => {
    if (ts.isIdentifier(n)) names.add(n.text)
    if (ts.isShorthandPropertyAssignment(n)) names.add(n.name.text)
  })
  return names
}

function convert(file) {
  const source = fs.readFileSync(file, "utf8")
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const edits = []
  const report = []
  const used = new Set()
  const schemaImports = {}
  const text = (n) => source.slice(n.getStart(sf), n.getEnd())
  const indentAt = (pos) => { const ls = source.lastIndexOf("\n", pos - 1) + 1; return source.slice(ls, pos).match(/^\s*/)[0] }

  const actionImports = {}
  for (const st of sf.statements) {
    if (ts.isImportDeclaration(st) && /^@\/lib\/actions\//.test(st.moduleSpecifier.text) && st.importClause?.namedBindings) {
      const mod = st.moduleSpecifier.text.replace("@/lib/actions/", "")
      for (const el of st.importClause.namedBindings.elements || []) actionImports[el.name.text] = `${mod}:${(el.propertyName || el.name).text}`
    }
  }

  const components = sf.statements.filter((st) => {
    if (ts.isFunctionDeclaration(st) && st.name && /^[A-Z]/.test(st.name.text) && st.body) return true
    return false
  })

  for (const comp of components) {
    const name = comp.name.text
    const body = comp.body
    // useState declarations at the top level of the component body
    const states = []
    for (const st of body.statements) {
      if (!ts.isVariableStatement(st)) continue
      const decl = st.declarationList.declarations[0]
      if (!decl || !ts.isArrayBindingPattern(decl.name) || !decl.initializer || !ts.isCallExpression(decl.initializer)) continue
      const call = decl.initializer
      if (!ts.isIdentifier(call.expression) || call.expression.text !== "useState") continue
      const [a, b] = decl.name.elements
      if (!a || !b || !ts.isBindingElement(a) || !ts.isBindingElement(b)) continue
      states.push({
        stmt: st,
        name: a.name.text,
        setter: b.name.text,
        init: call.arguments[0] ? text(call.arguments[0]) : "undefined",
        initNode: call.arguments[0],
        typeArg: call.typeArguments?.[0] ? text(call.typeArguments[0]) : null,
        isObject: call.arguments[0] && ts.isObjectLiteralExpression(call.arguments[0]),
      })
    }
    if (!states.length) continue

    // action calls → containers
    const calls = []
    walk(body, (n) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && actionImports[n.expression.text]) calls.push(n)
    })
    if (!calls.length) continue

    const containerOf = (call) => {
      for (let n = call.parent; n && n !== body; n = n.parent) {
        if (ts.isJsxAttribute(n) && ["onClick", "onSubmit"].includes(n.name.text) && n.initializer && ts.isJsxExpression(n.initializer) && n.initializer.expression &&
            (ts.isArrowFunction(n.initializer.expression) || ts.isFunctionExpression(n.initializer.expression))) return { kind: "attr", node: n, fn: n.initializer.expression }
        if (ts.isFunctionDeclaration(n) && n.parent === body) return { kind: "fdecl", node: n, fn: n }
        if (ts.isVariableDeclaration(n) && n.initializer && (ts.isArrowFunction(n.initializer) || ts.isFunctionExpression(n.initializer)) && n.parent.parent.parent === body)
          return { kind: "vdecl", node: n, fn: n.initializer }
      }
      return null
    }

    const candidates = []
    for (const call of calls) {
      const container = containerOf(call)
      if (!container) continue
      const refs = identifiersIn(container.fn, sf)
      const argRefs = new Set()
      for (const arg of call.arguments) for (const r of identifiersIn(arg, sf)) argRefs.add(r)
      const schema = actionSchema[actionImports[call.expression.text]]
      const keys = new Set(KEYS[schema] || [])
      // `{ acknowledgement: note }` -> state `note` is schema field `acknowledgement`
      const alias = new Map()
      for (const arg of call.arguments) walk(arg, (n) => {
        if (ts.isPropertyAssignment(n) && ts.isIdentifier(n.name) && keys.has(n.name.text)) {
          let v = n.initializer
          if (ts.isCallExpression(v) && ts.isPropertyAccessExpression(v.expression) && v.expression.name.text === "trim") v = v.expression.expression
          if (ts.isIdentifier(v) && v.text !== n.name.text && !keys.has(v.text)) alias.set(v.text, n.name.text)
        }
      })
      const keyOf = (name) => alias.get(name) ?? name
      const fields = states.filter((s) => !NOT_FIELDS.has(s.name) && (
        (!s.isObject && keys.has(keyOf(s.name)) && argRefs.has(s.name)) ||
        (s.isObject && refs.has(s.name) && s.initNode.properties.some((p) => p.name && ts.isIdentifier(p.name) && keys.has(p.name.text)))))
      candidates.push({ call, container, fields, schema, keys, keyOf })
    }
    const best = candidates.filter((c) => c.fields.length).sort((x, y) => y.fields.length - x.fields.length)[0]
    if (!best) { report.push(`${name}: no form fields (action button) — skipped`); continue }
    const actionKey = actionImports[best.call.expression.text]
    const schema = best.schema
    const keys = best.keys
    const keyOf = best.keyOf
    if (!schema) { report.push(`${name}: no exported schema for ${actionKey} — SKIPPED`); continue }
    schemaImports[schema] = schemaFile[schema]

    const fields = best.fields
    const objectState = fields.find((f) => f.isObject)
    const scalar = fields.filter((f) => !f.isObject)
    if (objectState && scalar.length) {
      // mixed: treat object state as the form, scalars stay as plain state
      scalar.length = 0
    }

    // 1. state → form
    const first = (objectState ? [objectState] : scalar).reduce((a, b) => (a.stmt.pos < b.stmt.pos ? a : b))
    let replacement
    if (objectState) {
      const defaults = objectState.typeArg ? `${objectState.init} as ${objectState.typeArg}` : objectState.init
      const ind = indentAt(objectState.stmt.getStart(sf))
      replacement = `const fm = useZodForm(${schema}, { defaultValues: ${defaults} })\n${ind}const [${objectState.name}, ${objectState.setter}] = useFormValues(fm)`
      used.add("useZodForm"); used.add("useFormValues")
      edits.push({ start: objectState.stmt.getStart(sf), end: objectState.stmt.getEnd(), text: replacement })
    } else {
      const ind = indentAt(first.stmt.getStart(sf))
      const entries = scalar.map((f) => `${ind}    ${keyOf(f.name)}: ${f.typeArg ? `${f.init} as ${f.typeArg}` : f.init},`).join("\n")
      used.add("useZodForm"); used.add("useField")
      for (const f of scalar) {
        const line = `const [${f.name}, ${f.setter}] = useField(fm, "${keyOf(f.name)}")`
        const t = f === first ? `const fm = useZodForm(${schema}, {\n${ind}  defaultValues: {\n${entries}\n${ind}  },\n${ind}})\n${ind}${line}` : line
        edits.push({ start: f.stmt.getStart(sf), end: f.stmt.getEnd(), text: t })
      }
    }
    const fieldNames = objectState ? null : new Set(scalar.map((f) => f.name))
    const validated = new Set(objectState
      ? objectState.initNode.properties.filter((p) => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && keys.has(p.name.text) && isPrimitiveInit(p.initializer)).map((p) => p.name.text)
      : scalar.filter((f) => isPrimitiveInit(f.initNode)).map((f) => f.name))
    // An operand of `disabled` can go only if it reads nothing but zod-validated fields.
    const onlyValidated = (node) => {
      let hit = false, foreign = false
      walk(node, (n) => {
        if (objectState) {
          if (ts.isIdentifier(n) && n.text === objectState.name) {
            const pa = n.parent
            if (ts.isPropertyAccessExpression(pa) && pa.expression === n) { if (validated.has(pa.name.text)) hit = true; else foreign = true }
            else foreign = true
          }
        } else if (ts.isIdentifier(n) && fieldNames.has(n.text) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)) {
          if (validated.has(n.text)) hit = true; else foreign = true
        }
      })
      return hit && !foreign
    }

    // 2. wrap submit
    const { container } = best
    const fn = container.fn
    const hasParams = fn.parameters.length > 0
    let submitRef = null
    if (container.kind === "attr" || container.kind === "vdecl") {
      const s = fn.getStart(sf), e = fn.getEnd()
      if (!hasParams) {
        edits.push({ start: s, end: s, text: "fm.handleSubmit(" })
        edits.push({ start: e, end: e, text: ")" })
      } else {
        const params = fn.parameters.map((p) => text(p)).join(", ")
        const args = fn.parameters.map((p) => (ts.isIdentifier(p.name) ? p.name.text : "undefined")).join(", ")
        edits.push({ start: s, end: s, text: `(${params}) => fm.handleSubmit(() => (` })
        edits.push({ start: e, end: e, text: `)(${args}))(${ts.isIdentifier(fn.parameters[0].name) && /^(e|event|evt)$/.test(fn.parameters[0].name.text) ? fn.parameters[0].name.text : ""})` })
      }
      if (container.kind === "vdecl") submitRef = container.node.name.text
    } else {
      const fnName = fn.name.text
      submitRef = fnName
      const header = `const ${fnName} = fm.handleSubmit(${fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword) ? "async " : ""}() => `
      if (hasParams) {
        const params = fn.parameters.map((p) => text(p)).join(", ")
        const p0 = fn.parameters[0]
        const ev = ts.isIdentifier(p0.name) && /^(e|event|evt)$/.test(p0.name.text) ? p0.name.text : ""
        const isAsync = fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)
        edits.push({ start: fn.getStart(sf), end: fn.body.getStart(sf), text: `const ${fnName} = (${params}) => fm.handleSubmit(${isAsync ? "async " : ""}() => ` })
        edits.push({ start: fn.body.getEnd(), end: fn.body.getEnd(), text: `)(${ev})` })
      } else {
        edits.push({ start: fn.getStart(sf), end: fn.body.getStart(sf), text: header })
        edits.push({ start: fn.body.getEnd(), end: fn.body.getEnd(), text: ")" })
      }
    }

    // 3. server field errors
    walk(fn, (n) => {
      if (ts.isExpressionStatement(n) && ts.isCallExpression(n.expression)) {
        const c = n.expression
        if (ts.isPropertyAccessExpression(c.expression) && text(c.expression) === "toast.error" && c.arguments[0] &&
            ts.isPropertyAccessExpression(c.arguments[0]) && c.arguments[0].name.text === "error" && ts.isIdentifier(c.arguments[0].expression)) {
          const v = c.arguments[0].expression.text
          edits.push({ start: n.getStart(sf), end: n.getEnd(), text: `if (!applyServerErrors(fm, ${v})) toast.error(${v}.error)` })
          used.add("applyServerErrors")
        }
      }
    })

    // 4. disabled gates on the submit button(s)
    const buttons = []
    if (container.kind === "attr") buttons.push(container.node.parent) // JsxAttributes
    if (submitRef) walk(body, (n) => {
      if (ts.isJsxAttribute(n) && ["onClick", "onSubmit"].includes(n.name.text) && n.initializer && ts.isJsxExpression(n.initializer) && n.initializer.expression) {
        const ex = n.initializer.expression
        if (ts.isIdentifier(ex) && ex.text === submitRef) buttons.push(n.parent)
      }
    })
    for (const attrs of buttons) {
      for (const prop of attrs.properties) {
        if (!ts.isJsxAttribute(prop) || prop.name.text !== "disabled" || !prop.initializer || !ts.isJsxExpression(prop.initializer)) continue
        const operands = []
        const collect = (e) => {
          if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.BarBarToken) { collect(e.left); collect(e.right) }
          else if (ts.isParenthesizedExpression(e) && ts.isBinaryExpression(e.expression) && e.expression.operatorToken.kind === ts.SyntaxKind.BarBarToken) collect(e.expression)
          else operands.push(e)
        }
        collect(prop.initializer.expression)
        const kept = operands.filter((o) => !onlyValidated(o))
        if (kept.length === operands.length) continue
        const expr = prop.initializer.expression
        edits.push({ start: expr.getStart(sf), end: expr.getEnd(), text: kept.length ? kept.map(text).join(" || ") : "false" })
      }
    }

    // 5. inline errors
    const bound = new Set()
    const valueOf = (attrs) => {
      for (const prop of attrs.properties) {
        if (!ts.isJsxAttribute(prop) || !["value", "checked"].includes(prop.name.text) || !prop.initializer || !ts.isJsxExpression(prop.initializer)) continue
        const ex = prop.initializer.expression
        if (!ex) continue
        if (!objectState && ts.isIdentifier(ex) && fieldNames.has(ex.text)) return ex.text
        if (objectState && ts.isPropertyAccessExpression(ex) && ts.isIdentifier(ex.expression) && ex.expression.text === objectState.name) return ex.name.text
      }
      return null
    }
    walk(body, (n) => {
      let tag, attrs, elem
      if (ts.isJsxSelfClosingElement(n)) { tag = n.tagName.getText(sf); attrs = n.attributes; elem = n }
      else if (ts.isJsxElement(n)) { tag = n.openingElement.tagName.getText(sf); attrs = n.openingElement.attributes; elem = n }
      else return
      if (!/^(Input|Textarea|Select|input|textarea|select|Checkbox|Switch|NumberInput)$/.test(tag)) return
      const field = valueOf(attrs)
      if (!field || bound.has(field) || !validated.has(field)) return
      const parent = elem.parent
      if (!parent || !(ts.isJsxElement(parent) || ts.isJsxFragment(parent))) return
      if (/^(Checkbox|Switch)$/.test(tag) && parent && ts.isJsxElement(parent) && /^(label|Label)$/.test(parent.openingElement.tagName.getText(sf))) return
      bound.add(field)
      used.add("FieldError")
      edits.push({ start: elem.getEnd(), end: elem.getEnd(), text: `\n${indentAt(elem.getStart(sf))}<FieldError control={fm.control} name="${objectState ? field : keyOf(field)}" />` })
    })
    const allNames = objectState
      ? (ts.isObjectLiteralExpression(objectState.initNode) ? objectState.initNode.properties.filter((p) => p.name && ts.isIdentifier(p.name)).map((p) => p.name.text) : [])
      : scalar.map((f) => f.name)
    const unbound = allNames.filter((n) => !bound.has(n) && validated.has(n))
    if (unbound.length && buttons[0]) {
      // summary before the button's container (e.g. DialogFooter)
      let btn = buttons[0].parent // opening/self-closing element
      let elem = ts.isJsxOpeningElement(btn) ? btn.parent : btn
      let host = elem.parent
      if (host && ts.isJsxElement(host) && host.parent && (ts.isJsxElement(host.parent) || ts.isJsxFragment(host.parent))) {
        used.add("FormErrorSummary")
        edits.push({ start: host.getStart(sf), end: host.getStart(sf), text: `<FormErrorSummary control={fm.control} names={${JSON.stringify(unbound.map((n) => (objectState ? n : keyOf(n))))}} />\n${indentAt(host.getStart(sf))}` })
      } else if (host && (ts.isJsxElement(host) || ts.isJsxFragment(host))) {
        used.add("FormErrorSummary")
        edits.push({ start: elem.getStart(sf), end: elem.getStart(sf), text: `<FormErrorSummary control={fm.control} names={${JSON.stringify(unbound.map((n) => (objectState ? n : keyOf(n))))}} />\n${indentAt(elem.getStart(sf))}` })
      }
    }
    report.push(`${name}: ${actionKey} → ${schema}; validated ${validated.size}; fields [${objectState ? `${objectState.name}{${allNames.join(",")}}` : scalar.map((f) => f.name).join(", ")}]; inline ${bound.size}/${allNames.length}; via ${container.kind}`)
  }

  if (!used.size) return { report, changed: false }

  // imports
  const importLines = []
  const fe = ["FieldError", "FormErrorSummary"].filter((x) => used.has(x))
  if (fe.length) importLines.push(`import { ${fe.join(", ")} } from "@/components/forms/field-error"`)
  const fz = ["applyServerErrors", "useField", "useFormValues", "useZodForm"].filter((x) => used.has(x))
  importLines.push(`import { ${fz.join(", ")} } from "@/lib/forms/use-zod-form"`)
  const byModule = {}
  for (const [schema, mod] of Object.entries(schemaImports)) (byModule[mod] ||= []).push(schema)
  for (const [mod, schemas] of Object.entries(byModule)) {
    const existing = sf.statements.find((st) => ts.isImportDeclaration(st) && st.moduleSpecifier.text === mod && st.importClause?.namedBindings && ts.isNamedImports(st.importClause.namedBindings))
    if (existing) {
      const names = existing.importClause.namedBindings.elements.map((e) => e.getText(sf))
      const add = schemas.filter((x) => !names.includes(x))
      if (add.length) {
        const nb = existing.importClause.namedBindings
        edits.push({ start: nb.getStart(sf), end: nb.getEnd(), text: `{ ${[...names, ...add].join(", ")} }` })
      }
    } else importLines.push(`import { ${schemas.join(", ")} } from "${mod}"`)
  }
  const lastImport = [...sf.statements].reverse().find((st) => ts.isImportDeclaration(st))
  edits.push({ start: lastImport.getEnd(), end: lastImport.getEnd(), text: "\n" + importLines.join("\n") })

  edits.sort((a, b) => b.start - a.start || b.end - a.end)
  let out = source
  let lastStart = Infinity
  for (const e of edits) {
    if (e.end > lastStart && e.start !== e.end) { report.push(`!! overlapping edit at ${e.start} skipped`); continue }
    out = out.slice(0, e.start) + e.text + out.slice(e.end)
    lastStart = e.start
  }
  // drop now-unused useState import
  if (!/\buseState\s*[(<]/.test(out.replace(/import[^;]*from "react"/, ""))) {
    out = out.replace(/(import \{[^}]*?)\buseState,\s*/, "$1").replace(/(import \{[^}]*?),\s*useState\b/, "$1").replace(/import \{\s*useState\s*\} from "react"\n/, "")
  }
  return { report, changed: true, out }
}

for (const file of process.argv.slice(2)) {
  try {
    const { report, changed, out } = convert(file)
    console.log(`── ${file}`)
    for (const line of report) console.log(`   ${line}`)
    if (changed && !process.env.DRY) fs.writeFileSync(file, out)
  } catch (error) {
    console.log(`── ${file}\n   ERROR ${error.stack.split("\n").slice(0, 3).join(" | ")}`)
  }
}
