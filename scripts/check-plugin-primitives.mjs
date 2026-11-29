#!/usr/bin/env node
/**
 * The plugin-UI primitives ratchet.
 *
 * `plugins/AGENTS.md` §6 requires a settings page or panel to compose
 * `@deepseek-ai/dsh-client-ui-primitives` — `SettingsValueField`,
 * `SettingsSecretField`, `SegmentedControl`, `DisclosureRow`, `Tag`, `Button` —
 * instead of redrawing a field, a disclosure or a badge by hand. Prose alone has
 * not held: a page can look right and still get the mask, focus, Escape and
 * layering wrong, which is exactly why the rule exists.
 *
 * This gate makes the rule deterministic without demanding a big-bang rewrite:
 * `scripts/plugin-primitives-baseline.json` records every raw control that
 * predates the rule, and only a NEW occurrence fails. A file whose count drops
 * is reported so the baseline can be lowered by hand — the ratchet only turns
 * one way.
 *
 * A raw control may be exempted for a documented reason with a comment on the
 * same line or the nearest line above:
 *
 *   {/* primitive-exception: the package has no multiline field *\/}
 *   <textarea … />
 *
 * Raw controls counted: `<input>`, `<select>`, `<textarea>`, `<details>`,
 * `<dialog>`.
 *
 * Usage:
 *   node scripts/check-plugin-primitives.mjs                 # check (CI)
 *   node scripts/check-plugin-primitives.mjs --write-baseline
 *
 * Exit codes: 0 pass, 1 a new raw control, 2 usage/baseline error.
 */
import { lstatSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const pluginsDir = path.join(root, 'plugins')
const baselineFile = path.join(here, 'plugin-primitives-baseline.json')

const RAW_CONTROL = /<(?:input|select|textarea|details|dialog)\b/u
const EXCEPTION = /primitive-exception/u

/** Every `.tsx` under one plugin's client half, without following symlinks. */
function clientFiles(dir) {
  const out = []
  const walk = (current) => {
    for (const name of readdirSync(current)) {
      const entry = path.join(current, name)
      const metadata = lstatSync(entry)
      if (metadata.isSymbolicLink()) continue
      if (metadata.isDirectory()) walk(entry)
      else if (name.endsWith('.tsx')) out.push(entry)
    }
  }
  const client = path.join(dir, 'src', 'client')
  try {
    const metadata = lstatSync(client)
    if (metadata.isDirectory() && !metadata.isSymbolicLink()) walk(client)
  } catch {
    // A plugin with no client/ directory may still have a client.ts entry.
  }
  // The entry file sits beside client/ rather than under it; the scan must not
  // skip it (check-plugin-graph.mjs makes the same distinction).
  const entry = path.join(dir, 'src', 'client.ts')
  try {
    const metadata = lstatSync(entry)
    if (metadata.isFile() && !metadata.isSymbolicLink()) out.push(entry)
  } catch {
    // No entry file.
  }
  return out
}

/** One file's raw-control count, honouring inline exception comments. */
function countFile(file) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/u)
  let count = 0
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    if (!RAW_CONTROL.test(line)) continue
    // A doc comment or a JSX comment can mention `<input>` in prose; only a
    // line that starts the markup counts. The exception marker itself lives in
    // such a comment and is read from the previous line below.
    const trimmed = line.trim()
    if (trimmed.startsWith('*') || trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('{/*')) continue
    if (EXCEPTION.test(line)) continue
    let previous = ''
    for (let back = index - 1; back >= 0; back -= 1) {
      if (lines[back].trim() !== '') { previous = lines[back]; break }
    }
    if (EXCEPTION.test(previous)) continue
    count += 1
  }
  return count
}

function scan() {
  const counts = {}
  for (const name of readdirSync(pluginsDir)) {
    const dir = path.join(pluginsDir, name)
    if (!statSync(dir).isDirectory()) continue
    for (const file of clientFiles(dir)) {
      const count = countFile(file)
      if (count > 0) counts[path.relative(root, file).replaceAll('\\', '/')] = count
    }
  }
  return counts
}

function readBaseline() {
  let text
  try {
    text = readFileSync(baselineFile, 'utf8')
  } catch {
    console.error(`primitives: baseline missing at ${path.relative(root, baselineFile)}; run --write-baseline once.`)
    process.exit(2)
  }
  try {
    const parsed = JSON.parse(text)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('expected a JSON object')
    return parsed
  } catch (error) {
    console.error(`primitives: baseline is not usable (${error instanceof Error ? error.message : String(error)}).`)
    process.exit(2)
  }
}

const current = scan()
const total = Object.values(current).reduce((sum, count) => sum + count, 0)

if (process.argv.includes('--write-baseline')) {
  writeFileSync(baselineFile, `${JSON.stringify(current, null, 2)}\n`, 'utf8')
  console.log(`primitives: baseline written — ${String(total)} raw control(s) in ${String(Object.keys(current).length)} file(s).`)
  process.exit(0)
}

const baseline = readBaseline()
const failures = []
for (const [file, count] of Object.entries(current)) {
  const allowed = typeof baseline[file] === 'number' ? baseline[file] : 0
  if (count > allowed) failures.push({ file, count, allowed })
}
for (const [file, allowed] of Object.entries(baseline)) {
  const count = current[file] ?? 0
  if (count < allowed) {
    console.log(`lower ${file}: ${String(count)} < ${String(allowed)} — lower the baseline to lock the gain`)
  }
}

if (failures.length > 0) {
  console.error('primitives: NEW raw control(s); compose the official primitive instead (plugins/AGENTS.md §6):')
  for (const { file, count, allowed } of failures) {
    console.error(`  ${file}: ${String(count)} (baseline ${String(allowed)})`)
  }
  console.error('If no primitive exists for this control, add a `primitive-exception: <reason>` comment and explain it in the module header.')
  process.exit(1)
}

console.log(`primitives: no new raw controls — ${String(total)} occurrence(s) in ${String(Object.keys(current).length)} file(s), all at or below the baseline.`)
