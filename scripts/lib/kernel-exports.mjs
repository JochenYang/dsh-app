/**
 * The export surface of the installed kernel line, resolved from this
 * repository's own `node_modules`.
 *
 * Two checks read this surface, in opposite directions:
 *
 *   - `test/plugin-kernel-imports.test.mjs` asks whether a name we IMPORT still
 *     exists (the removal direction — a kernel-deleted export type-checks and is
 *     `undefined` at render);
 *   - `scripts/kernel-surface.mjs` asks what the line exports that we do NOT
 *     import yet (the addition direction — a surface we could adopt).
 *
 * Both must agree about what "the export surface of package X" means, so the
 * resolution lives here once. Two implementations of this rule would drift, and
 * the drift would show up as one check reporting a name the other cannot see.
 *
 * Scope and honesty: this reads a package's BUILT ENTRY as text and extracts the
 * names it exports. It is not a parser and does not follow re-exports through
 * `export * from`. Measured on the followed line, the entry files carry their
 * export lists inline, so the extraction is complete for the packages this
 * repository consumes — but a package that only re-exports would be read as
 * exporting nothing, and the caller sees an empty set rather than a wrong one.
 *
 * @module scripts/lib/kernel-exports
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

/** The scope whose packages belong to the followed kernel line. */
export const KERNEL_SCOPE = '@deepseek-ai/'

/**
 * A kernel specifier split into its package name and its subpath.
 *
 * `'@deepseek-ai/dsh-llm'` → `{ pkg, subpath: null }`;
 * `'@deepseek-ai/dsh-client-ui-primitives/client'` → `{ pkg, subpath: 'client' }`.
 * A subpath is a second ENTRY of the same package, and since the 0.2.3 line
 * three client packages are imported only that way: their root is a Host entry
 * that exports nothing but `apply`, and every name a browser half uses lives
 * behind `./client`. Reading the root for such an import answers "exports
 * nothing we use" — the blind spot this split exists to close.
 *
 * @param {string} spec - the package specifier as written in an import.
 * @returns {{ pkg: string, subpath: string | null }} the two parts.
 */
export function splitKernelSpec(spec) {
  const cut = spec.indexOf('/')
  if (cut === -1) return { pkg: spec, subpath: null }
  const rest = spec.slice(cut + 1)
  const at = rest.indexOf('/')
  return at === -1
    ? { pkg: spec, subpath: null }
    : { pkg: `${spec.slice(0, cut + 1)}${rest.slice(0, at)}`, subpath: rest.slice(at + 1) }
}

/**
 * The built entry file a package's `exports`/`module`/`main` points at, or null.
 *
 * With a `subpath`, the entry is that key of the `exports` map (`./client`),
 * never the root: the two are different modules of one package. A subpath's
 * PUBLISHED JavaScript is the exception to "read the built entry": the client
 * entries are minified loader bundles whose exports live inside a factory, so
 * scraping them yields nothing, and their `types` file is the clean list.
 *
 * A package with no resolvable entry is not an error: it is a package whose
 * surface cannot be read, and every caller treats `null` as "cannot judge"
 * rather than "exports nothing".
 *
 * @param {string} pkgDir - the package directory.
 * @param {string | null} subpath - a subpath of the package, or null for its root.
 */
export function entryOf(pkgDir, subpath = null) {
  let manifest
  try {
    manifest = JSON.parse(readFileSync(path.join(pkgDir, 'package.json'), 'utf8'))
  } catch {
    return null
  }
  const key = subpath === null ? '.' : `./${subpath}`
  let entry = manifest.exports?.[key]
  if (entry === undefined && subpath === null) entry = manifest.module ?? manifest.main
  if (typeof entry === 'object' && entry !== null) {
    // A conditional export map: for a subpath prefer the declaration, which
    // lists the names; for the root prefer the ESM build, then the default,
    // then CJS (what every root entry has been read through so far).
    entry = subpath !== null && typeof entry.types === 'string'
      ? entry.types
      : entry.import ?? entry.default ?? entry.require
  }
  if (typeof entry !== 'string') return null
  const full = path.join(pkgDir, entry)
  return existsSync(full) ? full : null
}

/**
 * Exported names of a built entry: `export { … }` lists plus inline
 * declarations.
 *
 * In a DECLARATION file (the subpath entries are read through one) the relative
 * `export * from './x'` lines are followed: the client packages publish their
 * icons and theme tokens through such a line, and an entry-only scan reported
 * every one of those names as gone the first time it read a `/client` entry.
 * A JavaScript entry is still read entry-only, as it always was.
 *
 * @param {string} pkgDir - the package directory.
 * @param {string | null} subpath - the entry to read (the root when null).
 * @returns {Set<string> | null} null when the package has no readable entry.
 */
export function exportsOf(pkgDir, subpath = null) {
  const entry = entryOf(pkgDir, subpath)
  if (entry === null) return null
  return exportsOfFile(entry, new Set())
}

/**
 * Exported names of one file, following declaration-file re-exports.
 *
 * @param {string} file - the entry or re-export target being read.
 * @param {Set<string>} visited - files already read on this walk (a cycle in a
 *   re-export chain must not loop).
 * @returns {Set<string> | null} null when the file cannot be read.
 */
function exportsOfFile(file, visited) {
  if (visited.has(file)) return null
  visited.add(file)
  let code
  try {
    code = readFileSync(file, 'utf8')
  } catch {
    return null
  }
  const names = new Set()
  for (const match of code.matchAll(/export\s*\{([^}]+)\}/gu)) {
    for (const raw of match[1].split(',')) {
      // `{ A as B }` exports B; the caller compares against what it imports,
      // which is B.
      const exported = raw.trim().split(/\s+as\s+/u).pop().trim()
      if (exported !== '') names.add(exported)
    }
  }
  for (const match of code.matchAll(/export\s+(?:declare\s+)?(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)/gu)) {
    names.add(match[1])
  }
  if (file.endsWith('.d.ts')) {
    for (const match of code.matchAll(/export\s*\*\s*from\s*['"](\.[^'"]+)['"]/gu)) {
      const target = declarationSibling(file, match[1])
      if (target === null) continue
      const inner = exportsOfFile(target, visited)
      if (inner !== null) for (const name of inner) names.add(name)
    }
  }
  return names
}

/**
 * The published file a declaration's relative specifier names.
 *
 * A `.d.ts` keeps the SOURCE extension in its re-export lines
 * (`export * from './icons/index.tsx'`); what ships beside it is
 * `icons/index.d.ts`.
 *
 * @param {string} fromFile - the declaration file carrying the specifier.
 * @param {string} specifier - the relative specifier, e.g. `./icons/index.tsx`.
 * @returns {string | null} the file, or null when nothing it names is published.
 */
function declarationSibling(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier)
  const stem = base.replace(/\.[cm]?[jt]sx?$/u, '')
  for (const candidate of [`${stem}.d.ts`, path.join(stem, 'index.d.ts'), base]) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

/**
 * Every name a package exports across its root entry and the given subpaths.
 *
 * The callers that judge "is this name still exported" group imports by
 * PACKAGE, so one package's surface is the union of the entries its importers
 * actually name: the root alone reads a dynamic plugin package as exporting
 * nothing but `apply`.
 *
 * @param {string} pkgDir - the package directory.
 * @param {Iterable<string>} subpaths - the subpaths this repository imports.
 * @returns {Set<string> | null} null when no entry is readable.
 */
export function exportsAcross(pkgDir, subpaths = []) {
  const names = new Set()
  let readable = false
  for (const subpath of [null, ...new Set(subpaths)]) {
    const part = exportsOf(pkgDir, subpath)
    if (part === null) continue
    readable = true
    for (const name of part) names.add(name)
  }
  return readable ? names : null
}

/**
 * Where a specifier resolves for one importer, or null.
 *
 * Plugin-local FIRST, then the repository root: plugins install inside their own
 * directory (`plugins/AGENTS.md` §2), so a package only the client halves use —
 * `@deepseek-ai/dsh-client-ui-primitives`, `@deepseek-ai/dsh-web` — exists in a
 * plugin's own `node_modules` and not at the root. A root-only lookup answers
 * null for those, and null means "not judged"; that is how 17 named runtime
 * imports sat unjudged until this helper existed.
 *
 * @param {string} repoRoot - repository root.
 * @param {string | undefined} pluginDir - `plugins/<name>` for a plugin-local
 *   first look, or undefined for a root-only resolution.
 * @param {string} spec - the package specifier, e.g. `@deepseek-ai/dsh-llm`.
 */
export function resolvePackageDir(repoRoot, pluginDir, spec) {
  const candidates = []
  if (pluginDir !== undefined) candidates.push(path.join(repoRoot, 'plugins', pluginDir, 'node_modules', spec))
  candidates.push(path.join(repoRoot, 'node_modules', spec))
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

/**
 * Every installed `@deepseek-ai/*` package directory under a tree, sorted.
 *
 * Only the flat scope directory is enumerated: a nested `node_modules` inside a
 * dependency is that dependency's business, not a package of the followed line.
 *
 * @param {string} scopeDir - an absolute path to a `node_modules/@deepseek-ai`.
 * @returns {{ name: string, dir: string }[]}
 */
export function installedKernelPackages(scopeDir) {
  if (!existsSync(scopeDir)) return []
  return readdirSync(scopeDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({ name: entry.name, dir: path.join(scopeDir, entry.name) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Every plugin directory under `plugins/`, alphabetically.
 *
 * Shared because three checks need the same list and a second copy drifts: the
 * suite roster's home is `scripts/kernel-line.mjs`, but that list is the
 * BOOTED set, while these checks sweep whatever is on disk — including a plugin
 * whose roster entry has not landed yet, which is exactly the case
 * `scripts/check-plugin-graph.mjs` rejects.
 *
 * A missing `plugins/` is not an error: a check also runs against a fixture tree
 * in its own test.
 *
 * @param {string} repoRoot - repository root.
 * @returns {string[]} absolute plugin directory paths.
 */
export function pluginDirs(repoRoot) {
  const pluginsRoot = path.join(repoRoot, 'plugins')
  if (!existsSync(pluginsRoot)) return []
  return readdirSync(pluginsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(pluginsRoot, entry.name))
    .sort((a, b) => a.localeCompare(b))
}
