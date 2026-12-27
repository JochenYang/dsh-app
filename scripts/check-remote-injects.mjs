#!/usr/bin/env node
/**
 * Remote-namespace inject check: does every `remote.<ns>` a client half reaches
 * appear in that plugin's `inject` declaration?
 *
 * Why this is a static check. Cordis gates `ctx.remote.<ns>` on the calling
 * plugin's `inject` list: a namespace read that is not declared there throws
 * `cannot get property "remote.<ns>" without inject` at the moment of the call.
 * The kernel then unmounts the WHOLE slot entry the component lives in, so the
 * symptom is not an error message where the user can see it — it is a settings
 * page that turns blank while every log line says the boot was clean, and every
 * existing gate stays green:
 *
 *   - `typecheck` sees `ctx.remote.models` as a property of a merged interface
 *     and is satisfied;
 *   - `check:slots` proves the registration resolves, not that the component's
 *     first read of a service will not throw;
 *   - `verify`/`check:plugins` boot the kernel and see routes answer 200.
 *
 * Measured 2026-12-15 (v0.21.2): the 0.3.0-rc.1 line move renamed the live
 * model catalog from `session.modelCatalog` to `models.catalog`, and the call
 * site was updated while `plugin-client-ui`'s `inject` still listed
 * `remote.session`. Opening 供应商管理 → any provider unmounted the settings
 * section (`slot entry crashed in 'settings.section'`). This check is that
 * defect written down as a decidable question.
 *
 * What it reads: each plugin's client halves (`src/client.ts`, `src/client/**`,
 * `src/client/*`), comments stripped so prose cannot trip it, and the plugin's
 * own `inject` declaration, which may be a string array or a `const` referenced
 * from it. A namespace is reported when it is reached as `remote.<ns>`,
 * `ctx.remote.<ns>`, or `api.<ns>.<method>` where `api` is the slot-injected
 * Remote face (the same object, handed to a section through `inject`).
 *
 * Usage:
 *   node scripts/check-remote-injects.mjs [--repo <dir>] [--json]
 *
 * Exit: 0 every accessed namespace is declared; 1 at least one is not; 2 usage
 * or input error (including a tree with no plugins at all, which is a broken
 * invocation rather than a clean bill).
 *
 * @module scripts/check-remote-injects
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripComments } from './lib/strip-comments.mjs'
import { pluginDirs } from './lib/kernel-exports.mjs'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const SKIP_DIRS = new Set(['node_modules', 'lib', '.test-dist', 'dist', 'scratch'])

/** `remote.<ns>` or `ctx.remote.<ns>`: one namespace read, bare. */
const REMOTE_READ_RE = /\b(?:ctx\.)?remote\.([A-Za-z_$][\w$]*)/gu
/**
 * The `inject` declaration's own line(s): a namespace NAME there is a
 * declaration, not a read. Restricted to a line that starts an `inject` array
 * literal entry or the declaration itself, so a real `ctx.remote.x` call on the
 * same line as an unrelated list is still judged.
 */
const INJECT_DECLARATION_RE = /^\s*(?:export\s+)?const\s+inject\s*=|^\s*['"]remote(?:[.:][\w$]+)?['"]\s*,?\s*$/u
/**
 * A LOCAL binding named `remote` that is really `ctx.remote.<ns>` (plugin-rewind
 * does this to narrow a cast): `const remote = (ctx.get('remote') as …).commands`.
 * Reads through that binding are already covered by the `ctx.get('remote')`
 * access, and reporting the local name would be a false positive.
 */
const LOCAL_REMOTE_BINDING_RE = /\bconst\s+remote\s*=/u
/**
 * `api.<ns>.<method>(` — the injected Remote face under its slot prop name.
 *
 * `api` is what `AdvancedModelsInjected` and its siblings hand a section; the
 * object IS `ctx.remote`, so a read through it is the same Cordis-gated access.
 * The trailing `(` is what keeps a data field named `api` (a profile's `api:
 * 'openai-responses'`) out of the report.
 */
const API_FACE_READ_RE = /\bapi\.([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)\s*\(/gu
/** Members of `remote` that are the service itself, not a namespace. */
const REMOTE_SERVICE_MEMBERS = new Set(['$mount', '$on', '$stream', '$host'])

/**
 * Every `.ts`/`.tsx` a plugin ships to the browser, relative to the plugin dir.
 *
 * The client half is what this check is about, and a plugin's client entry is
 * `src/client.ts` plus everything under `src/client/`; a host-only plugin has
 * neither, and is skipped rather than guessed at.
 *
 * @param {string} pluginRoot - the plugin's directory.
 * @returns {string[]} absolute file paths.
 */
function clientSources(pluginRoot) {
  const entry = path.join(pluginRoot, 'src', 'client.ts')
  const found = existsSync(entry) ? [entry] : []
  const walk = (dir) => {
    let entries
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue
        walk(full)
        continue
      }
      if (/\.tsx?$/u.test(entry.name)) found.push(full)
    }
  }
  walk(path.join(pluginRoot, 'src', 'client'))
  return found
}

/**
 * The namespace names a plugin's `inject` declaration lists.
 *
 * Reads the declaration text (`export const inject = [...]`, or the identifier
 * it names) and keeps only the `remote.<ns>` entries: the rest are services,
 * which are a different question.
 *
 * @param {string} text - the stripped source of the plugin's client entry.
 * @returns {Set<string>} declared namespaces.
 */
function declaredNamespaces(text) {
  const declared = new Set()
  const declaration = /export\s+const\s+inject\s*=\s*(\[[^\]]*\]|[A-Za-z_$][\w$]*)/u.exec(text)
  if (declaration === null) return declared
  let listText = declaration[1]
  if (!listText.startsWith('[')) {
    // `inject = SOME_LIST` — the list is a const in the same file.
    const referenced = new RegExp(`const\\s+${listText.replaceAll('$', '\\$')}\\s*=\\s*(\\[[^\\]]*\\])`, 'u').exec(text)
    if (referenced === null) return declared
    listText = referenced[1]
  }
  for (const match of listText.matchAll(/['"]([^'"]+)['"]/gu)) {
    const spec = match[1]
    // Associated namespace keys are written `remote:<ns>` since the 0.4.0 line
    // (cordis 4.3); the dotted spelling is still read so a pre-move tree judges.
    if (spec.startsWith('remote:')) declared.add(spec.slice('remote:'.length))
    else if (spec.startsWith('remote.')) declared.add(spec.slice('remote.'.length))
    else if (spec === 'remote') declared.add('')
  }
  return declared
}

/** One occurrence of an undeclared namespace read. */
function run(argv) {
  let json = false
  let repoRoot = root
  for (let i = 0; i < argv.length; i += 1) {
    switch (argv[i]) {
      case '--repo': repoRoot = path.resolve(argv[++i]); break
      case '--json': json = true; break
      default:
        console.error('usage: node scripts/check-remote-injects.mjs [--repo <dir>] [--json]')
        console.error(`[remote-injects] unknown argument: ${argv[i]}`)
        process.exitCode = 2
        return
    }
  }

  const plugins = pluginDirs(repoRoot)
  if (plugins.length === 0) {
    console.error(`[remote-injects] no plugins/ under ${repoRoot} — nothing to judge`)
    process.exitCode = 2
    return
  }

  const findings = []
  let judged = 0
  for (const pluginDir of plugins) {
    const sources = clientSources(pluginDir)
    if (sources.length === 0) continue
    const entryText = stripComments(readFileSync(sources[0], 'utf8'))
    const declared = declaredNamespaces(entryText)
    const name = path.basename(pluginDir)
    for (const file of sources) {
      const text = stripComments(readFileSync(file, 'utf8'))
      const relative = path.relative(repoRoot, file).replaceAll('\\', '/')
      const lines = text.split('\n')
      // A file that binds a local named `remote` (a narrowed `ctx.remote.<ns>`)
      // means every BARE `remote.<x>` read there is that local, not the service.
      const hasLocalRemote = LOCAL_REMOTE_BINDING_RE.test(text)
      for (let index = 0; index < lines.length; index += 1) {
        // A namespace name inside the inject declaration is the declaration.
        if (INJECT_DECLARATION_RE.test(lines[index])) continue
        for (const match of lines[index].matchAll(REMOTE_READ_RE)) {
          if (hasLocalRemote && !match[0].startsWith('ctx.')) continue
          const namespace = match[1]
          if (REMOTE_SERVICE_MEMBERS.has(namespace)) continue
          judged += 1
          if (!declared.has(namespace)) {
            findings.push({ plugin: name, namespace, file: relative, line: index + 1, form: match[0] })
          }
        }
        for (const match of lines[index].matchAll(API_FACE_READ_RE)) {
          const namespace = match[1]
          judged += 1
          if (!declared.has(namespace)) {
            findings.push({ plugin: name, namespace, file: relative, line: index + 1, form: `api.${namespace}.${match[2]}` })
          }
        }
      }
    }
  }

  if (judged === 0) {
    console.error('[remote-injects] no client remote reads were found — the pattern table has drifted from the code')
    process.exitCode = 2
    return
  }

  if (json) {
    console.log(JSON.stringify({ judged, findings }, null, 2))
  } else {
    for (const finding of findings) {
      console.log(`[remote-injects] ${finding.plugin}: ${finding.form} is not declared — ${finding.file}:${finding.line}`)
    }
    if (findings.length === 0) console.log(`remote-injects: ${judged} read(s) checked, every namespace declared`)
    else console.log(`remote-injects: ${findings.length} undeclared namespace read(s) of ${judged} — the kernel will unmount the slot entry that makes the read`)
  }
  process.exitCode = findings.length === 0 ? 0 : 1
}

run(process.argv.slice(2))
