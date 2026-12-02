/**
 * Market API on the shared Connection `/api` channel, under
 * `/api/plugins/dsh-app/plugin-market`:
 *   GET  /sources          — the saved catalog source URLs
 *   POST /sources          — replace the source list (validated https, deduped)
 *   GET  /catalog          — TTL cache: a catalog-cache.json inside the 6 h
 *                            window answers instantly (`cached: true`); an
 *                            expired/missing cache fetches every source
 *                            concurrently, persists the result, and falls back
 *                            to the stale cache when EVERY source fails; with
 *                            no cache at all the bundled offline snapshot
 *                            renders (`snapshot: true`). `?refresh=1` skips
 *                            the cache and forces the live fetch.
 *   GET  /installed        — the current profile's dependencies + mount state
 *                            + per-package suite membership, entry id,
 *                            enabled state, installed version, install source
 *                            (registry/local/git), and the normalized repo key
 *                            read from the package's own manifest
 *                            (`repository`/`homepage`; every source, when a
 *                            repo URL exists — it is the evidence behind the
 *                            same-name origin checks). Everything above is a
 *                            local disk read and answers immediately; the
 *                            registry `latest` (5-min cache; registry packages
 *                            only — a local or git dependency is never probed
 *                            and never reports an update, so the panel cannot
 *                            offer to overwrite it with the npm release) is
 *                            layered on only under `?updates=1`, so the first
 *                            paint is never gated on the network
 *   POST /toggle           — {package, entryId, enable}: add/remove a disable
 *                            row for the entry id in the profile's own patch
 *                            layer (managed marker block; hot-reloaded)
 *   POST /install-intent   — {entryId, force?}: mint the ONE-SHOT install
 *                            intent for the catalog row that id names,
 *                            resolved inside the host's OWN catalog (see
 *                            install-intent.ts). The caller names a row, never
 *                            a package or a version; the answer is
 *                            {token, expiresAt}, and issuance is rate-fenced
 *                            per profile (a burst of mints would otherwise
 *                            evict the confirmation the user has open)
 *   POST /install          — {token}: consume the intent and run the install
 *                            chain it bound — registry-resolve the exact
 *                            version, then the kernel's plugin CLI `add`. The
 *                            npm name is not an identity: a same-name
 *                            collision is the same plugin only when the
 *                            installed package's repo key matches the
 *                            incoming one (`repoKey`, read from the resolved
 *                            row by the host). A local/git dev install or a
 *                            repo mismatch — an unknown side included —
 *                            requires the intent's `force: true`, and the
 *                            refusal plus the force-confirmed override name
 *                            both repos; responses carry `blockedBuilds`
 *                            when pnpm skipped build scripts. Any other
 *                            field of the body is ignored: the package,
 *                            version, force flag and repo key are the
 *                            intent's, not the caller's
 *   POST /allow-build      — {packages, package}: merge the packages into the
 *                            profile's pnpm-workspace.yaml
 *                            `onlyBuiltDependencies` whitelist, then re-run
 *                            the install for `package` (the retry for a
 *                            blocked-builds result). Authorized against the
 *                            host's OWN record of the installs it ran and
 *                            pnpm's own report about them, so a target it never
 *                            attempted — and a name pnpm never named — is
 *                            refused before the whitelist is touched
 *                            (build-allow.ts `BlockedBuildLedger`)
 *   POST /uninstall        — {package}: kernel plugin CLI `remove`
 *   POST /update           — {package}: verify the package is installed AND
 *                            outdated, then re-run the install chain at the
 *                            registry's latest version
 *
 * Trust is the carrier's: the Connection transport applies its Host/Origin
 * fence and browser authentication before a route handler runs (see
 * `ConnectionFetchRoute.fetch`), so a route never re-checks them. Install/
 * remove/update run serialized (see installer.ts) so concurrent panel actions
 * can never interleave profile mutations. Reads expose only package facts — no
 * absolute paths beyond the suite-conventional profile name, no registry/auth
 * internals.
 *
 * Isolation note: the transport helpers below intentionally mirror the other
 * suite plugins' routes instead of being shared — each suite plugin bundles
 * standalone (esbuild, no cross-plugin runtime imports), so a shared util
 * would be a new package for ~40 lines.
 *
 * @module @dsh-app/plugin-market/routes
 */

import { readFileSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import type { HostConnectionFetch } from '@deepseek-ai/dsh-client-connection'
import {
  fetchCatalog,
  mergeCatalogs,
  mergeCatalogsDetailed,
  validateSourceUrl,
  MAX_SOURCES,
  type CatalogEntry,
  type SourceFetchResult,
} from './catalog.ts'
import { installSkill, listInstalledSkills, searchSkills, skillDetail, uninstallSkill } from './skills.ts'
import { MarketBlockedBuildError, MarketExecutionError, MarketValidationError, type HostText } from './errors.ts'
import { repoKeyOf, sameOrigin as sameRepoOrigin } from './identity.ts'
import type { CliRunResult, PluginInstaller } from './installer.ts'
import {
  CatalogHold,
  InstallIntentStore,
  type CatalogBuild,
  type IntentClock,
} from './install-intent.ts'
import { compareVersions, latestVersionOf, latestVersionsOf, validatePackageName } from './npm.ts'
import { allowBuilds, BlockedBuildLedger } from './build-allow.ts'
import {
  disabledIdsOf,
  insertedEntryIdOf,
  toggleManagedDisable,
  ENTRY_ID_PATTERN,
} from './patchfile.ts'
import {
  buildCatalogCache,
  loadCatalogCache,
  loadSources,
  saveCatalogCache,
  saveSources,
  type CatalogCache,
  type CachedSourceState,
} from './store.ts'
import { loadSnapshot, type SnapshotFallback } from './snapshot.ts'

/**
 * Route namespace on the shared Connection `/api` channel. The registry admits
 * only path segments matching `[A-Za-z0-9_$.-]`, so the npm scope's `@` cannot
 * appear in the URL: `@dsh-app/plugin-market` travels as `dsh-app/plugin-market`.
 */
export const ROUTE_PREFIX = '/api/plugins/dsh-app/plugin-market'

/** Collaborators the routes need; injectable for tests. */
export interface MarketDeps {
  /** Absolute path of sources.json. */
  readonly sourcesPath: string
  /** Absolute path of catalog-cache.json (the cache-first snapshot). */
  readonly catalogCachePath: string
  /** The serialized install/uninstall executor. */
  readonly installer: PluginInstaller
  /** Profile whose package.json backs /installed and the CLI --profile. */
  readonly profile: string
  /**
   * The one-shot install-intent lane (`/install-intent` → `/install`). ONE
   * instance serves the whole host half, so a token minted here is also the
   * lane the model-facing tool consumes from.
   */
  readonly installIntents: InstallIntentStore
  /**
   * Registry `latest` prober for the update check; defaults to the cached npm
   * resolver. Injectable so tests never touch the network.
   */
  readonly latestVersions?: (names: readonly string[]) => Promise<Record<string, string | undefined>>
}

/** The GET /catalog payload (every mode shares the shape; flags mark the mode). */
export interface CatalogPayload {
  readonly plugins: readonly CatalogEntry[]
  readonly failed: ReadonlyArray<{ url: string, reason: HostText }>
  readonly sources: readonly string[]
  /** Snapshot time of the served data (cache write moment, or the fetch moment). */
  readonly cachedAt?: number
  /** True = answered from a cache inside the TTL window (the fast path). */
  readonly cached?: boolean
  /** True = every live fetch failed and the stale cache rescued the response. */
  readonly stale?: boolean
  /** True = no cache existed and the bundled offline snapshot is served. */
  readonly snapshot?: boolean
  /** ISO generation timestamp of the served offline snapshot. */
  readonly snapshotAt?: string
}

/**
 * Where an installed dependency's spec points. Registry packages have a
 * meaningful npm identity the panel can update; local (file:/link:) and git
 * dependencies are user-managed development installs — the registry knows
 * nothing about them, and treating them as updatable would replace the local
 * version with the npm release.
 */
export type PackageSource = 'local' | 'git' | 'registry'

/** Git hosts a dependency spec may point at (scp-style `host:path` included). */
const GIT_HOST_PATTERN = /(?:github|gitlab|bitbucket|gitee)\.(?:com|org)[:/]/

/**
 * Classify one dependency spec. Only the spec decides — the same package name
 * can be installed from npm in one profile and from a local path in another,
 * so the manifest is the sole authority.
 */
export function dependencySourceOf(spec: string): PackageSource {
  const value = spec.trim()
  if (/^(?:file|link):/i.test(value)) return 'local'
  if (/^(?:github:|git\+|git:)/i.test(value) || value.endsWith('.git') || GIT_HOST_PATTERN.test(value)) return 'git'
  return 'registry'
}

/** One installed package as the client sees it. */
export interface InstalledPackageView {
  readonly name: string
  /** The dependency spec as written in the profile manifest. */
  readonly version: string
  /** Whether the package is listed in the profile's bundle (mount) layer. */
  readonly bundled: boolean
  /**
   * True for @dsh-app suite packages: the shell's overlay applies AFTER the
   * profile patch layer (last write wins), so a profile-layer disable row
   * would be a silent no-op — the panel must not offer toggling for them.
   */
  readonly suite: boolean
  /** False only when the profile patch layer disables this package's entry. */
  readonly enabled: boolean
  /** The composed entry id the disable patch must target (fallback: package name). */
  readonly entryId: string
  /** The version recorded in the package's own manifest (absent = unreadable). */
  readonly installedVersion?: string
  /** What the dependency spec points at; drives the local-version guard. */
  readonly source: PackageSource
  /**
   * Normalized repo identity (`host/owner/repo`) read from the package's own
   * manifest (`repository`, then `homepage`) — present for every source when
   * a repo URL exists. The npm name is not an identity: this key is the
   * evidence the same-name origin checks compare.
   */
  readonly repoKey?: string
  /** Registry `latest` at query time (absent = unknown or the lookup failed). */
  readonly latest?: string
  /** True only when both versions are known and latest sorts above installed. */
  readonly updateAvailable?: boolean
}

/** Cap on one request body: sources lists and install requests are small. */
const MAX_BODY_BYTES = 16_384

function sendJson(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function ok(value: unknown): Response {
  return sendJson(200, { ok: true, value })
}

/**
 * Failure answer. `code` is the transport-ish category (kept for the existing
 * client checks); `host` is the coded message the panel renders in its own
 * language. The plain `message` stays an English diagnostic for logs and for a
 * client that does not know the code yet.
 */
function fail(
  status: number,
  code: string,
  host: HostText,
  extra?: Record<string, unknown>,
): Response {
  return sendJson(status, { ok: false, error: { code, message: host.text ?? host.code, host, ...extra } })
}

/** Error-envelope extras for install-chain failures (blocked-builds payload). */
function errorExtras(error: unknown): Record<string, unknown> | undefined {
  if (error instanceof MarketBlockedBuildError) return { blockedBuilds: error.blockedBuilds }
  return undefined
}

/**
 * Bounded JSON body read. The carrier has already buffered the body (the route
 * declares `requestBody: 'buffered'`) under the channel's own cap; this much
 * smaller route limit is checked before parsing so an oversized body can never
 * become an install request.
 */
async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new Error('payload-too-large')
  const text = await request.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) throw new Error('payload-too-large')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    // The parser's message quotes the offending input, which can carry a
    // literal credential — a fixed code, never the rethrown SyntaxError.
    throw new Error('invalid-json')
  }
  return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : {}
}

/** Map one route error to its status + stable coded message. */
function errorStatus(error: unknown): { status: number, code: string, host: HostText } {
  if (error instanceof MarketValidationError) return { status: 400, code: 'bad-request', host: error.host }
  if (error instanceof MarketExecutionError) return { status: 502, code: error.code, host: error.host }
  const detail = error instanceof Error ? error.message : String(error)
  return {
    status: 500,
    code: 'io',
    host: {
      code: 'route.internalError',
      params: { detail },
      text: `the operation failed: ${detail}`,
    },
  }
}

/**
 * Force-refresh marker of GET /catalog (`?refresh=1`): the panel's reload
 * buttons must pay the live fetch even when a fresh cache exists.
 */
export function wantsRefresh(rawUrl: string | undefined): boolean {
  if (rawUrl === undefined || rawUrl === '') return false
  try {
    return new URL(rawUrl, 'http://localhost').searchParams.get('refresh') === '1'
  } catch {
    return false
  }
}

/**
 * Update-probe opt-in of GET /installed (`?updates=1`). Absent/anything else
 * answers the local facts alone — a pure disk read the panel can render at
 * once — so the registry round-trips are paid only when explicitly requested
 * and the default response stays wire-compatible with older clients.
 */
export function wantsUpdates(rawUrl: string | undefined): boolean {
  if (rawUrl === undefined || rawUrl === '') return false
  try {
    return new URL(rawUrl, 'http://localhost').searchParams.get('updates') === '1'
  } catch {
    return false
  }
}

/** Sanitize a client-supplied source list (order-preserving dedupe). */
export function sanitizeSourceList(raw: unknown): { ok: true, urls: string[] } | { ok: false, reason: HostText } {
  if (!Array.isArray(raw)) {
    return { ok: false, reason: { code: 'source.notArray', text: 'sources must be an array of strings' } }
  }
  if (raw.length > MAX_SOURCES) {
    return {
      ok: false,
      reason: {
        code: 'source.tooMany',
        params: { max: MAX_SOURCES },
        text: `at most ${String(MAX_SOURCES)} catalog sources`,
      },
    }
  }
  const urls: string[] = []
  const seen = new Set<string>()
  for (const candidate of raw) {
    const check = validateSourceUrl(candidate)
    if (!check.ok) return { ok: false, reason: check.reason }
    if (seen.has(check.url)) continue
    seen.add(check.url)
    urls.push(check.url)
  }
  return { ok: true, urls }
}

/** Sanity cap on one /allow-build request: real block lists are a handful. */
const MAX_ALLOW_PACKAGES = 32

/** Validate + dedupe the whitelist of one /allow-build request. */
function sanitizePackageList(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new MarketValidationError({
      code: 'allowBuild.packagesNotArray',
      text: 'packages must be a non-empty array of package names',
    })
  }
  if (raw.length > MAX_ALLOW_PACKAGES) {
    throw new MarketValidationError({
      code: 'allowBuild.tooMany',
      params: { max: MAX_ALLOW_PACKAGES },
      text: `at most ${String(MAX_ALLOW_PACKAGES)} packages per request`,
    })
  }
  const names: string[] = []
  for (const candidate of raw) {
    const name = validatePackageName(candidate)
    if (!names.includes(name)) names.push(name)
  }
  return names
}

/** Read a text file, answering '' when absent or unreadable (degrade to "enabled"/"no id"). */
function readTextIfPresent(path: string): string {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

/**
 * The repo identity of one package manifest: `repository` (string or {url}
 * are the two shapes npm manifests carry) first, then `homepage` — answered
 * through the shared repo-key normalization so an installed package and a
 * catalog entry are compared by the same rule. A manifest without either has
 * no provable origin and the view omits the key.
 */
function manifestRepoKeyOf(manifest: { homepage?: unknown, repository?: unknown }): string | undefined {
  const repository = manifest.repository
  const repositoryUrl = typeof repository === 'string'
    ? repository
    : (typeof repository === 'object' && repository !== null && typeof (repository as { url?: unknown }).url === 'string'
      ? (repository as { url: string }).url
      : undefined)
  const homepage = typeof manifest.homepage === 'string' ? manifest.homepage : undefined
  return repoKeyOf(repositoryUrl) ?? repoKeyOf(homepage) ?? undefined
}

/**
 * The per-package facts read from the package's own manifest: the composed
 * entry id (the manifest's bundle patch is the kernel's authoritative id
 * source — the insert row may name the entry differently from the package),
 * the actually installed version, and the normalized repo key. The patch
 * path is only honored when it stays inside the package directory; an
 * unreadable manifest or patch degrades to the package name / no version —
 * a disable row keyed on a wrong id is a no-op, never a misfire, a missing
 * version only hides the update badge, and a missing repo key only hides
 * the origin evidence.
 */
function installedFactsOf(profileDir: string, name: string): {
  entryId: string
  installedVersion: string | undefined
  repoKey: string | undefined
} {
  const segments = name.split('/')
  try {
    const manifest = JSON.parse(readFileSync(join(profileDir, 'node_modules', ...segments, 'package.json'), 'utf8')) as {
      version?: unknown
      homepage?: unknown
      repository?: unknown
      dsh?: { bundle?: { patch?: unknown } }
    }
    const installedVersion = typeof manifest.version === 'string' && manifest.version !== ''
      ? manifest.version
      : undefined
    const repoKey = manifestRepoKeyOf(manifest)
    const patch = manifest.dsh?.bundle?.patch
    // `dsh.bundle.patch` is ONE file or an ordered LIST of them on this kernel line
    // (`packages/boot/app-boot`, `bundlePatchPaths`). A list used to fall through to
    // `entryId: name` — a lookup key that matches no composed row, so the panel's
    // disable toggle wrote a row nothing named, showed "disabled", and the package
    // stayed loaded. The files are read in declaration order and the first one whose
    // patch inserts this package wins, which is the order the kernel composes them.
    const patchFiles = typeof patch === 'string'
      ? [patch]
      : Array.isArray(patch) ? patch.filter((file): file is string => typeof file === 'string') : []
    for (const file of patchFiles) {
      if (file === '' || isAbsolute(file) || file.split(/[\\/]/).includes('..')) continue
      const patchText = readTextIfPresent(join(profileDir, 'node_modules', ...segments, file))
      const inserted = insertedEntryIdOf(patchText, name)
      if (inserted !== undefined) return { entryId: inserted, installedVersion, repoKey }
    }
    return { entryId: name, installedVersion, repoKey }
  } catch {
    return { entryId: name, installedVersion: undefined, repoKey: undefined }
  }
}

/**
 * Read the profile manifest (package.json) and project it to the installed
 * view: dependencies + per-package bundle-layer membership, suite membership,
 * entry id, and enabled state (the profile patch layer's disabled rows, which
 * the kernel hot-reloads).
 * @param profileDir - absolute path of the profile directory.
 * @param profile - profile display name for the response.
 * @returns the view; a missing/unusable manifest degrades to an empty list.
 */
export function readInstalled(profileDir: string, profile: string): {
  profile: string
  packages: InstalledPackageView[]
  manifestAvailable: boolean
} {
  let manifest: { dependencies?: Record<string, unknown>, dsh?: { profile?: { bundles?: unknown } } }
  try {
    manifest = JSON.parse(readFileSync(join(profileDir, 'package.json'), 'utf8'))
  } catch {
    return { profile, packages: [], manifestAvailable: false }
  }
  const dependencies = manifest.dependencies ?? {}
  const bundles = manifest.dsh?.profile?.bundles
  const bundledSet = new Set<string>(
    Array.isArray(bundles) ? bundles.filter((name): name is string => typeof name === 'string') : [],
  )
  const disabled = disabledIdsOf(readTextIfPresent(join(profileDir, 'cordis.patch.yml')))
  const packages: InstalledPackageView[] = Object.entries(dependencies)
    .filter(([name, spec]) => typeof name === 'string' && typeof spec === 'string')
    .map(([name, spec]) => {
      const { entryId, installedVersion, repoKey } = installedFactsOf(profileDir, name)
      return {
        name,
        version: spec as string,
        bundled: bundledSet.has(name),
        suite: name.startsWith('@dsh-app/'),
        entryId,
        enabled: !disabled.has(entryId),
        source: dependencySourceOf(spec as string),
        ...(installedVersion !== undefined ? { installedVersion } : {}),
        ...(repoKey !== undefined ? { repoKey } : {}),
      }
    })
  return { profile, packages, manifestAvailable: true }
}

/**
 * Attach the update facts to an installed view. `updateAvailable` requires
 * both versions to be known — a dependency spec (`^1.2.0`) is not a version
 * and never participates in the comparison, so an unreadable manifest can
 * never fake an update. Local/git installs are passed through untouched: the
 * registry has no version for them, and even a probed latest must never read
 * as "update" for a package whose local version an update would destroy.
 * @param view - the projected installed view.
 * @param latest - per-package registry `latest` (undefined = unknown).
 * @returns the view with per-package latest/updateAvailable filled in.
 */
export function withUpdateFacts(
  view: { profile: string, packages: InstalledPackageView[], manifestAvailable: boolean },
  latest: Readonly<Record<string, string | undefined>>,
): { profile: string, packages: InstalledPackageView[], manifestAvailable: boolean } {
  return {
    ...view,
    packages: view.packages.map((pkg) => {
      if (pkg.source !== 'registry') return pkg
      const newest = latest[pkg.name]
      if (newest === undefined || pkg.installedVersion === undefined) return pkg
      const updateAvailable = compareVersions(newest, pkg.installedVersion) > 0
      return {
        ...pkg,
        latest: newest,
        ...(updateAvailable ? { updateAvailable: true } : {}),
      }
    }),
  }
}

/** Cache age within which a snapshot answers without a live fetch. */
export const CATALOG_CACHE_TTL_MS = 6 * 60 * 60 * 1000

/** A source's contribution to a payload (mergeCatalogs applies the caps). */
function listsOf(
  results: ReadonlyArray<SourceFetchResult>,
  cache: CatalogCache | null,
): {
  lists: CatalogEntry[][]
  failed: Array<{ url: string, reason: HostText }>
  /** Sources whose contribution is LIVE (fresh entries or a confirmed 304). */
  served: number
  /** Rows whose origin answered 304, keyed by URL: their cached state survives as-is. */
  revalidated: Readonly<Record<string, CachedSourceState>>
  /** True when any contributing source row was clipped by the per-source cap. */
  truncated: boolean
} {
  const lists: CatalogEntry[][] = []
  const failed: Array<{ url: string, reason: HostText }> = []
  const revalidated: Record<string, CachedSourceState> = {}
  let served = 0
  let truncated = false
  for (const result of results) {
    if ('entries' in result) {
      lists.push([...result.entries])
      served += 1
      if (result.truncated !== undefined) truncated = true
    } else if ('notModified' in result) {
      // The cached copy is confirmed current: reuse it, validators included
      // (the next refresh revalidates against the same origin state).
      const cached = cache?.sources[result.url]
      if (cached !== undefined) {
        lists.push([...cached.entries])
        revalidated[result.url] = cached
        served += 1
        if (cached.truncated === true) truncated = true
      } else {
        // A 304 without a local copy cannot render anything; treat it as a
        // failure so the panel's normal failure path reports it.
        failed.push({
          url: result.url,
          reason: { code: 'catalog.notModifiedNoCache', text: 'the source answered "not modified" but no cached copy exists' },
        })
      }
    } else {
      failed.push({ url: result.url, reason: result.reason })
      // A failed source with a cached row still lends its rows — but only
      // into THIS payload: the flow below keys the live/stale decision on
      // `served`, so a wholesale outage still takes the stale-rescue branch
      // (same rows via cachePayload, marked `stale`, nothing written). The
      // measured shape here: one dead 4282-row source must not shrink the
      // list to the survivors. Known trade, accepted: the lent rows ride a
      // payload stamped `cachedAt: now`, so the panel's age hint reads
      // fresher than those rows are; the failure reason alongside tells the
      // user which source did not refresh. Also the merge-order note: the
      // lent rows enter `lists` in source order, so a failed FIRST source's
      // rows outrank a later source's live same-package rows (npm names are
      // the merge key) — last write wins stays with the leading source.
      const cached = cache?.sources[result.url]
      // ANY cached rows are lent, failed mark or not: the rows are what the user
      // sees, and the failure reason beside them is what says they did not refresh.
      // Requiring `failed === undefined` made the second consecutive outage shrink
      // the very list the first one was allowed to keep.
      if (cached !== undefined && cached.entries.length > 0) {
        lists.push([...cached.entries])
        if (cached.truncated === true) truncated = true
      }
    }
  }
  return { lists, failed, served, revalidated, truncated }
}

/**
 * Fill each entry's repo key at payload assembly, recomputed from
 * `homepage`: entries persisted before the identity rule existed (catalog
 * caches, older snapshots) lack the field, and recomputing also heals a
 * stored key against later normalization changes. A homepage that is no
 * repo URL leaves the entry untouched.
 */
function withRepoKeys(entries: readonly CatalogEntry[]): CatalogEntry[] {
  return entries.map((entry) => {
    const repoKey = repoKeyOf(entry.homepage)
    return repoKey === null ? entry : { ...entry, repoKey }
  })
}

/**
 * Project the persisted cache to a payload, in the CURRENT source order.
 * Exported because the model bridge answers from the same projection when its
 * refresh does not land in time — one cache must not read as two catalogs.
 */
export function cachePayload(cache: CatalogCache, sources: readonly string[], fresh: boolean): CatalogPayload {
  const lists: CatalogEntry[][] = []
  const failed: Array<{ url: string, reason: HostText }> = []
  for (const url of sources) {
    const state = cache.sources[url]
    if (state === undefined) continue
    if (state.failed !== undefined) failed.push({ url, reason: state.failed })
    // The two are independent: a row can carry its last good entries AND the reason
    // it could not refresh. Treating them as an either-or dropped the rows, which is
    // what made a flaky source disappear from the model's catalog entirely.
    if (state.entries.length > 0) lists.push([...state.entries])
  }
  return {
    plugins: withRepoKeys(mergeCatalogs(lists)),
    failed,
    sources,
    cachedAt: cache.fetchedAt,
    ...(fresh ? { cached: true } : { stale: true }),
  }
}

/**
 * A cache is usable only when it is inside the TTL and covers every source.
 * Exported because the model bridge makes the same decision before choosing
 * between an answer and a refresh (see `searchPluginsBranch`).
 */
export function isCacheFresh(cache: CatalogCache, sources: readonly string[], now: number): boolean {
  if (!Number.isSafeInteger(cache.fetchedAt) || now - cache.fetchedAt < 0) return false
  if (now - cache.fetchedAt >= CATALOG_CACHE_TTL_MS) return false
  // A failed row is NOT fresh. The TTL bounds how long a GOOD answer is reused;
  // using it to lock in a failure meant one flaky fetch hid a source for hours.
  // The rows such a row still carries stay readable — the retry is what makes the
  // next request prove them.
  return sources.every(url => {
    const row = cache.sources[url]
    return row !== undefined && row.failed === undefined
  })
}

/**
 * Whether any source row behind this snapshot was clipped by the per-source
 * entry cap. A cache written before the flag existed reads as untruncated —
 * deliberately, since a format-version bump would throw the snapshot away to
 * learn something only a refetch could prove.
 */
export function isTruncatedCache(cache: CatalogCache | null, sources: readonly string[]): boolean {
  if (cache === null) return false
  return sources.some(url => cache.sources[url]?.truncated === true)
}

/**
 * Project catalog rows into the shape an install intent resolves against: the
 * rows plus, per row, which directory source contributed it.
 *
 * Attribution walks `sources` in the order the merge used — the first source
 * that carries a package owns that row — so the directory a token names is the
 * one that actually supplied the row the user saw. A build with no cache behind
 * it (the bundled offline snapshot) attributes nothing: an unknown origin is
 * reported as unknown, never guessed.
 *
 * Exported because the model bridge feeds the same hold with the build its own
 * search just made: two readers of one catalog must attribute rows by one rule.
 */
export function catalogBuildOf(
  entries: readonly CatalogEntry[],
  at: number | undefined,
  sources: readonly string[],
  cache: CatalogCache | null,
): CatalogBuild {
  return {
    entries,
    at: at ?? null,
    sourceOf: cache === null ? () => null : (pkg: string) => {
      for (const url of sources) {
        const state = cache.sources[url]
        if (state !== undefined && state.entries.some(entry => entry.package === pkg)) return url
      }
      return null
    },
  }
}

/**
 * The host's own catalog as a disk read — the fallback for a process that has
 * served nothing yet (a model-tool install in a session where the panel was
 * never opened). Same order the panel's own chain uses, minus the network: the
 * persisted cache in the current source order, then the bundled snapshot. Both
 * are the host's data; neither is the caller's claim.
 */
function readCatalogBuild(
  paths: { readonly sourcesPath: string, readonly catalogCachePath: string },
  log: (message: string) => void,
): CatalogBuild | null {
  const sources = loadSources(paths.sourcesPath, log)
  const cache = loadCatalogCache(paths.catalogCachePath, log)
  if (cache !== null) {
    return catalogBuildOf(cachePayload(cache, sources, true).plugins, cache.fetchedAt, sources, cache)
  }
  const snapshot = loadSnapshot()
  if (snapshot === null) return null
  const generated = snapshot.snapshotAt === undefined ? Number.NaN : Date.parse(snapshot.snapshotAt)
  return {
    entries: withRepoKeys([...snapshot.entries]),
    at: Number.isFinite(generated) ? generated : null,
    sourceOf: () => null,
  }
}

/**
 * Build the install-intent lane: the one-shot store plus the hold over the
 * host's own catalog. The caller creates ONE and hands it to both the routes
 * and the model-facing install tool, so a token minted by the panel is
 * consumable in the conversation and vice versa.
 *
 * @param deps - the host's own paths (sources, catalog cache), the target
 *   profile, and the diagnostic logger.
 * @returns the store; `store.hold` is the catalog handle the readers feed.
 */
export function createInstallIntents(deps: {
  readonly profile: string
  readonly sourcesPath: string
  readonly catalogCachePath: string
  readonly log: (message: string) => void
  /** Clock override; tests pin it to drive the expiry fence and the rate bucket. */
  readonly clock?: IntentClock
  /** Token generator override; tests pin it to name a token instead of guessing one. */
  readonly mintToken?: () => string
}): InstallIntentStore {
  const paths = { sourcesPath: deps.sourcesPath, catalogCachePath: deps.catalogCachePath }
  const hold = new CatalogHold(() => readCatalogBuild(paths, deps.log))
  return new InstallIntentStore(
    () => ({ profile: deps.profile, profileDir: join(resolveDshHome(), 'profiles', deps.profile) }),
    hold,
    deps.clock,
    deps.mintToken,
  )
}


/** Collaborators of the catalog resolution, injectable for tests. */
export interface CatalogResolveDeps {
  readonly sources: readonly string[]
  /** True = skip the cache entirely (the panel's force reload). */
  readonly refresh: boolean
  /** Fetch one source, carrying the previous download's validators when held. */
  readonly fetchSource: (url: string, validators: { etag?: string, modified?: string }) => Promise<SourceFetchResult>
  readonly readCache: () => CatalogCache | null
  readonly loadSnapshot: () => SnapshotFallback | null
  readonly now: () => number
  /** Warning sink for the conditions that must not be silent (a clipped source). */
  readonly log?: (message: string) => void
}

/** The resolution outcome: the response payload plus the cache to persist. */
export interface CatalogResolution {
  readonly payload: CatalogPayload
  /** Non-null = persist this snapshot (atomic write is the caller's job). */
  readonly cacheToWrite: CatalogCache | null
  /**
   * True when a source row behind this answer was clipped by the per-source
   * entry cap. Carried beside the payload rather than inside it: the payload is
   * the catalog's wire shape, this is a statement about how complete it is.
   */
  readonly truncated: boolean
}

/** One stale-while-revalidate pass at a time, per process. */
let catalogRefreshInFlight: Promise<CatalogResolution | null> | null = null

/**
 * What one background refresh needs. The FIRST caller's request leads the pass;
 * a caller that arrives while it runs joins it and shares the result, which is
 * why the process needs one pass rather than one per caller.
 */
export interface CatalogRefreshRequest {
  readonly sources: readonly string[]
  /** The snapshot this refresh revalidates against (validators, fallback rows). */
  readonly readCache: () => CatalogCache | null
  /** Persist a rebuilt snapshot; the caller owns the path and its write-error policy. */
  readonly persist: (cache: CatalogCache) => void
  /** The install-intent hold the refreshed build is remembered into. */
  readonly hold?: CatalogHold
  /** Diagnostic logger (English; never user-facing). */
  readonly log: (message: string) => void
  /** Fetch seam; defaults to {@link fetchCatalog}. Tests supply a fake. */
  readonly fetchSource?: CatalogResolveDeps['fetchSource']
  /** Clock seam; defaults to `Date.now`. Tests pin it. */
  readonly now?: () => number
}

/**
 * Refresh the catalog BEHIND an already-answered request — one pass per
 * process, awaited by every caller that arrives while it runs.
 *
 * The expired-open path used to block the panel on every source. Measured on this
 * machine 2026-11-01: the jsDelivr index is 3.3 MB in 1.8 s, the community API
 * 2.25 s, and parsing the merged snapshot costs about another second — so the first
 * open after the six-hour window sat on a spinner for ~3.5 s. The snapshot is now
 * served immediately and this runs behind it, which is what makes the next open
 * instant (and what the community plugin's CDN-fed panel effectively does).
 *
 * Single-flight, not a boolean latch, because there are two callers with two
 * different needs: the panel fires and forgets (it has already answered), while
 * `market_search` answers from the result when the pass lands inside its wait
 * window and persists it either way (see `BRIDGE_REFRESH_WAIT_MS`). Both await
 * the same promise, so a model call can never start a second download.
 *
 * @param request - sources, the snapshot to revalidate against, where a rebuilt
 *   snapshot goes, and the hold to remember it into.
 * @returns the pass's resolution, or null when the refresh FAILED (logged here;
 *   the joined callers answer from whatever they already hold).
 */
export function refreshCatalogBehind(request: CatalogRefreshRequest): Promise<CatalogResolution | null> {
  if (catalogRefreshInFlight !== null) return catalogRefreshInFlight
  const run = async (): Promise<CatalogResolution | null> => {
    try {
      const resolution = await resolveCatalog({
        sources: request.sources,
        refresh: true,
        fetchSource: request.fetchSource ?? fetchCatalog,
        readCache: request.readCache,
        loadSnapshot,
        now: request.now ?? Date.now,
        log: request.log,
      })
      if (resolution.cacheToWrite !== null) request.persist(resolution.cacheToWrite)
      request.hold?.remember(catalogBuildOf(
        resolution.payload.plugins,
        resolution.payload.cachedAt,
        request.sources,
        resolution.cacheToWrite ?? request.readCache(),
      ))
      return resolution
    } catch (error) {
      // A silent catch leaves the banner's "refreshing" claim unverifiable: this log
      // line is the only place the failure shows up for whoever reads it next.
      request.log(`plugin-market: the background catalog refresh failed: ${String(error)}`)
      return null
    } finally {
      catalogRefreshInFlight = null
    }
  }
  const promise = run()
  catalogRefreshInFlight = promise
  return promise
}

/**
 * The catalog flow, one place and pure enough to test without HTTP:
 *
 * 1. fresh cache (TTL + covers every source) → answer immediately;
 * 2. otherwise fetch all sources concurrently, each with its cached
 *    validators (`If-None-Match` / `If-Modified-Since`) — a 304 keeps the
 *    cached entries at zero bytes transferred, any success replaces that
 *    source's rows, and a failed source with a cached row lends its rows to
 *    THIS payload (its failure still reaches `failed`, and the refreshed
 *    cache records the failure so the next open retries it);
 * 3. every source failed with nothing live → fall back to the stale cache
 *    (marked `stale`; the rebuild is still written, its timestamp unmoved);
 * 4. no cache either → render the bundled offline snapshot (`snapshot`);
 * 5. nothing at all → an empty payload whose failed list drives the panel's
 *    prominent reload box.
 *
 * `truncated` states how complete the answer is: a source clipped by
 * `MAX_ENTRIES_PER_SOURCE` makes every "not found" answer provisional, and the
 * callers that can reach a model say so.
 */
export async function resolveCatalog(deps: CatalogResolveDeps): Promise<CatalogResolution> {
  const { sources } = deps
  if (sources.length === 0) {
    return { payload: { plugins: [], failed: [], sources }, cacheToWrite: null, truncated: false }
  }
  // A forced refresh skips the freshness window but still reads the cache:
  // the moment a user most likely hits reload is exactly when the sources are
  // down, and a stale copy rescued from disk beats an empty or snapshot panel.
  // `refresh` re-enters the fetch path below regardless.
  const cache = deps.readCache()
  if (!deps.refresh && cache !== null && isCacheFresh(cache, sources, deps.now())) {
    return { payload: cachePayload(cache, sources, true), cacheToWrite: null, truncated: isTruncatedCache(cache, sources) }
  }
  // Per-source validators from the last download: a source the origin can
  // revalidate answers 304 and contributes its cached rows at zero bytes —
  // the expired-open path drops from a 5 MB re-download (~6 s) to a 0-byte
  // check (~0.5 s, measured against the primary source 2026-10-03). The
  // revalidated rows flow back into the rebuilt cache verbatim, so the next
  // open revalidates against the same validators again.
  const validatorsOf = (url: string): { etag?: string, modified?: string } => {
    const row = cache?.sources[url]
    if (row === undefined) return {}
    return { ...(row.etag !== undefined ? { etag: row.etag } : {}), ...(row.modified !== undefined ? { modified: row.modified } : {}) }
  }
  const results = await Promise.all(sources.map(url => deps.fetchSource(url, validatorsOf(url))))
  // A clipped source is a warning, never a silent drop: the panel and the model
  // both search a partial directory, and only this line says so to whoever reads
  // the logs (the rows and the flag travel with the payload and the cache).
  for (const result of results) {
    if ('entries' in result && result.truncated !== undefined) {
      deps.log?.(`plugin-market catalog: ${result.url} declared ${String(result.truncated.declared)} entries and the per-source cap kept ${String(result.truncated.kept)}`)
    }
  }
  const { lists, failed, served, revalidated, truncated } = listsOf(results, cache)
  if (served > 0) {
    // At least one source answered live (fresh entries or a confirmed 304):
    // this is a refresh, so stamp a new timestamp and persist — including the
    // per-source failure rows a partial outage leaves behind. A source that
    // failed but LENT its cached rows counts as unserved: the next open must
    // retry it, and its old rows stay in the cache for that retry to read.
    const fetchedAt = deps.now()
    // The merged cap is the second place rows disappear: two full sources
    // (16,000 each against a 24,000 total) drop the second one's tail. It counts
    // as truncation for the same reason a per-source clip does — "not found" is
    // only as good as the list that was searched.
    const merged = mergeCatalogsDetailed(lists)
    return {
      payload: { plugins: withRepoKeys(merged.entries), failed, sources, cachedAt: fetchedAt },
      cacheToWrite: buildCatalogCache(fetchedAt, results, revalidated, cache?.sources ?? {}),
      truncated: truncated || merged.truncated,
    }
  }
  // Every source failed with nothing live: the last good snapshot (even an
  // expired one) beats an empty panel, and the current failure reasons still
  // reach the user.
  if (cache !== null) {
    const payload = cachePayload(cache, sources, false)
    // A total failure WRITES too, and keeps the ORIGINAL timestamp: the next open
    // has to see both the last good rows AND why they did not refresh. Writing
    // nothing was the silent-failure path — the panel's banner promised an update
    // that never happened, and `failed` stayed empty in the file for ever. Keeping
    // the original `fetchedAt` also stops an older row set from masquerading as
    // fresh.
    return {
      payload: { ...payload, failed },
      cacheToWrite: buildCatalogCache(cache.fetchedAt, results, revalidated, cache.sources),
      truncated: isTruncatedCache(cache, sources),
    }
  }
  const snapshot = deps.loadSnapshot()
  if (snapshot !== null) {
    return {
      payload: {
        plugins: withRepoKeys([...snapshot.entries]),
        failed,
        sources,
        ...(snapshot.snapshotAt !== undefined ? { snapshotAt: snapshot.snapshotAt } : {}),
        snapshot: true,
      },
      cacheToWrite: null,
      truncated: false,
    }
  }
  return { payload: { plugins: [], failed, sources }, cacheToWrite: null, truncated: false }
}

/**
 * Validate one update request against the installed view + registry latest.
 * Pure so the route keeps only glue: the answer is either the exact target
 * version to install (the install chain re-verifies it against the registry)
 * or a stable coded refusal the panel renders.
 * @param pkg - the installed view row for the requested package.
 * @param latest - the registry `latest` for the package (undefined = probe failed).
 */
export function checkUpdateTarget(
  pkg: InstalledPackageView | undefined,
  latest: string | undefined,
): { ok: true, version: string } | { ok: false, reason: HostText } {
  if (pkg === undefined) {
    return {
      ok: false,
      reason: { code: 'update.notInstalled', text: 'this plugin is not installed, so it cannot be updated' },
    }
  }
  if (pkg.suite) {
    return {
      ok: false,
      reason: {
        code: 'update.suiteManaged',
        text: 'suite plugins are managed by the desktop shell and cannot be updated in the market',
      },
    }
  }
  if (pkg.source !== 'registry') {
    return {
      ok: false,
      reason: {
        code: 'update.localOrGit',
        text: 'a locally or Git-installed plugin does not update through npm; update it at its own source and reinstall',
      },
    }
  }
  if (latest === undefined) {
    return {
      ok: false,
      reason: {
        code: 'update.latestUnknown',
        text: "the plugin's latest version could not be fetched right now; try again later",
      },
    }
  }
  if (pkg.installedVersion === undefined || compareVersions(latest, pkg.installedVersion) <= 0) {
    return {
      ok: false,
      reason: { code: 'update.upToDate', text: 'already on the latest version; nothing to update' },
    }
  }
  return { ok: true, version: latest }
}

/**
 * The same-name install gate, pure so its texts are testable without HTTP.
 * The npm name is not an identity: a collision is the same plugin only when
 * both repo keys are known and equal. Anything else — a local/git dev
 * install, a different repo, an unknown side — reads as "a different plugin
 * sharing the name", and replacing it demands the explicit `force`
 * confirmation. The refusal and the force-confirmed log name both sides
 * (`host/owner/repo`, 未知来源 when a side is unprovable) so the replacement
 * is an informed, auditable decision rather than a silent overwrite.
 *
 * The two install paths ask different questions of a same-repo collision, so
 * `incomingIsGit` selects between them: a git install re-pinning its own
 * repository passes (the repo key IS its identity, and its manifest name is
 * not knowable before the CLI reads the repo), while an npm install over an
 * existing local/git copy keeps the refusal — that copy is the user-managed
 * dev install, and silently replacing it with an npm release is what the
 * confirmLocal gate exists to prevent.
 *
 * @param current - the installed row for the requested name (undefined = no collision).
 * @param incomingRepoKey - the incoming package's claimed repo key (null = unclaimed/unknown).
 * @param force - the caller's explicit replacement confirmation.
 * @param incomingIsGit - true when the incoming install is a git source.
 */
export function installGateOf(
  current: InstalledPackageView | undefined,
  incomingRepoKey: string | null,
  force: boolean,
  incomingIsGit = false,
): { action: 'allow' } | { action: 'refuse', reason: HostText } | { action: 'confirm', log: string } {
  if (current === undefined) return { action: 'allow' }
  // An unprovable side travels as a nested code, not as the word 未知来源: the
  // sentence is the dictionary's in either language.
  const installedRepo = current.repoKey ?? 'repo.unknown'
  const incomingRepo = incomingRepoKey ?? 'repo.unknown'
  // A same-repo collision is the same plugin, but the two install paths ask
  // different questions of it. A GIT install keys its guard on the repo
  // identity itself — a git source's manifest name is not knowable before
  // the CLI reads the repo — so re-pinning the same repository passes here.
  // An NPM install over an existing local/git copy keeps the old refusal:
  // that copy is the user-managed dev install, and silently replacing it
  // with an npm release is what the confirmLocal gate exists to prevent.
  if (incomingIsGit && sameRepoOrigin(incomingRepoKey, current.repoKey ?? null)) {
    return { action: 'allow' }
  }
  if (current.source === 'registry' && sameRepoOrigin(incomingRepoKey, current.repoKey ?? null)) {
    return { action: 'allow' }
  }
  if (!force) {
    return {
      action: 'refuse',
      reason: current.source !== 'registry'
        ? {
            code: 'install.confirmLocal',
            params: { installed: installedRepo, incoming: incomingRepo },
            text: `this plugin is installed locally or from Git (local: ${current.repoKey ?? 'unknown'}), this install comes from npm (repo: ${incomingRepoKey ?? 'unknown'}), and installing directly would replace the existing version; to replace it, send force: true`,
          }
        : {
            code: 'install.confirmCrossOrigin',
            params: { installed: installedRepo, incoming: incomingRepo },
            text: `an installed plugin with the same name comes from ${current.repoKey ?? 'unknown'}, not from this install's source (${incomingRepoKey ?? 'unknown'}); they are two different plugins, and installing replaces the existing version; to replace it, send force: true`,
          },
    }
  }
  return {
    action: 'confirm',
    log: `plugin-market: ${current.name} is ${current.source}-installed (repo: ${current.repoKey ?? 'unknown'}); the incoming install claims repo ${incomingRepoKey ?? 'unknown'} and will REPLACE it (force confirmed)`,
  }
}

/**
 * Register the market routes on the Connection exact-Fetch registry.
 *
 * Every route owns its exact path (a parameter rides the query string, never a
 * path segment) and its methods; another method of the same path falls through
 * to the shared channel's own 404 rather than a route body.
 *
 * @param connectionFetch - the Connection exact-Fetch registry (`ctx.connection.fetch`).
 * @param deps - collaborators (paths, installer, profile).
 * @param log - diagnostic logger.
 * @returns disposer removing the routes.
 */
export function registerMarketRoutes(
  connectionFetch: HostConnectionFetch,
  deps: MarketDeps,
  log: (message: string) => void,
): () => Promise<void> {
  /** Cache writes are an optimization: a failed write degrades to a log line, never a failed response. */
  const persistCache = (cache: CatalogCache): void => {
    try {
      saveCatalogCache(deps.catalogCachePath, cache)
    } catch (error) {
      log(`plugin-market catalog cache: write failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  /** Toggle jobs queue behind each other so patch-file rewrites never interleave. */
  let toggleChain: Promise<unknown> = Promise.resolve()

  /**
   * The host's own record of installs it ran whose build scripts pnpm skipped.
   * `POST /allow-build` authorizes against this and nothing else (see
   * BlockedBuildLedger), so the ledger is fed by every install this host runs —
   * on success (pnpm warns and exits 0) and on failure (the blocked-builds
   * error) alike, which are the two ways the panel learns to offer the retry.
   */
  const allowBuildLedger = deps.installer.ledger

  /**
   * Run one install of this host's own and record a blocked-builds outcome
   * before returning or rethrowing it.
   *
   * `target` is the package the HOST resolved (`undefined` for a git install:
   * the retry reinstalls from the registry, which a git install never came
   * from, so nothing about it is recorded). Recording here — rather than at
   * each response — is what keeps the ledger consistent with the one place
   * `blockedBuilds` can come from.
   */
  const runInstall = async (
    target: string | undefined,
    run: () => Promise<CliRunResult>,
  ): Promise<CliRunResult> => {
    try {
      const result = await run()
      if (target !== undefined && result.blockedBuilds !== undefined) {
        allowBuildLedger.record(deps.profile, target, result.blockedBuilds)
      }
      return result
    } catch (error: unknown) {
      if (target !== undefined && error instanceof MarketBlockedBuildError) {
        allowBuildLedger.record(deps.profile, target, error.blockedBuilds)
      }
      throw error
    }
  }

  /**
   * One toggle job: validate, then add/remove the disable row in the profile
   * patch layer. The kernel's live patch reload applies the change without a
   * restart. Suite packages are refused — the shell's overlay re-applies them
   * after this layer, so a disable row would be a silent no-op.
   */
  const runToggle = (body: Record<string, unknown>): { package: string, entryId: string, enabled: boolean } => {
    const name = validatePackageName(body.package)
    if (name.startsWith('@dsh-app/')) {
      throw new MarketValidationError({
        code: 'toggle.suiteManaged',
        text: 'suite plugins are managed by the desktop shell and cannot be enabled or disabled in the market',
      })
    }
    const rawEntryId = body.entryId
    let entryId = name
    if (rawEntryId !== undefined && rawEntryId !== null && rawEntryId !== '') {
      if (typeof rawEntryId !== 'string' || !ENTRY_ID_PATTERN.test(rawEntryId.trim())) {
        const id = typeof rawEntryId === 'string' ? rawEntryId.trim() : String(rawEntryId)
        throw new MarketValidationError({
          code: 'entryId.invalid',
          params: { id },
          text: `invalid plugin entry id: "${id}"`,
        })
      }
      entryId = rawEntryId.trim()
    }
    if (typeof body.enable !== 'boolean') {
      throw new MarketValidationError({ code: 'toggle.enableNotBoolean', text: 'enable must be a boolean' })
    }
    const patchPath = join(resolveDshHome(), 'profiles', deps.profile, 'cordis.patch.yml')
    const outcome = toggleManagedDisable(patchPath, entryId, body.enable)
    if (body.enable && outcome.foreign) {
      // The id shows as disabled but the row lives outside the managed block
      // (hand-written). Reporting success here would strand the user in a
      // toggle that never flips — point them at the file instead.
      throw new MarketValidationError({
        code: 'toggle.manualDisable',
        text: "this plugin's disable entry was written into the patch file by hand, so it cannot be re-enabled from here; edit cordis.patch.yml under profiles and remove the matching disabled row",
      })
    }
    log(`plugin-market: ${body.enable ? 'enabled' : 'disabled'} entry ${entryId} (${name}) via profile patch`)
    return { package: name, entryId, enabled: body.enable }
  }

  const disposers = [
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/sources`,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (request.method === 'GET') return ok({ sources: loadSources(deps.sourcesPath, log) })
        try {
          const body = await readJsonBody(request)
          const check = sanitizeSourceList(body.sources)
          if (!check.ok) return fail(400, 'bad-request', check.reason)
          saveSources(deps.sourcesPath, check.urls)
          return ok({ sources: check.urls })
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : 'invalid body'
          if (message === 'payload-too-large') {
            return fail(413, 'payload-too-large', { code: 'route.bodyTooLarge', text: 'request body too large (16 KiB cap)' })
          }
          return fail(400, 'bad-request', { code: 'route.invalidBody', text: message })
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/catalog`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async (request) => {
        const sources = loadSources(deps.sourcesPath, log)
        try {
          // The cache read is hoisted out of `resolveCatalog` because the
          // answer is also the attribution source of the build remembered
          // below: which directory contributed each row must come from the same
          // snapshot the rows do.
          const heldCache = loadCatalogCache(deps.catalogCachePath, log)
          // STALE-WHILE-REVALIDATE. An expired snapshot is answered NOW and refreshed
          // behind the request; blocking on the sources is what made the first open
          // every six hours take seconds (see `refreshCatalogBehind`). A forced
          // `?refresh=1` still pays the live fetch, because that click asks for it.
          if (heldCache !== null && !wantsRefresh(request.url) && !isCacheFresh(heldCache, sources, Date.now())) {
            void refreshCatalogBehind({
              sources,
              readCache: () => heldCache,
              persist: persistCache,
              hold: deps.installIntents.hold,
              log,
            })
            const payload = cachePayload(heldCache, sources, false)
            deps.installIntents.hold.remember(catalogBuildOf(payload.plugins, payload.cachedAt, sources, heldCache))
            return ok(payload)
          }
          const resolution = await resolveCatalog({
            sources,
            // ?refresh=1 is the panel's force reload: skip the cache and pay
            // the live fetch even when a fresh snapshot exists.
            refresh: wantsRefresh(request.url),
            fetchSource: fetchCatalog,
            readCache: () => heldCache,
            loadSnapshot,
            now: Date.now,
            log,
          })
          if (resolution.cacheToWrite !== null) persistCache(resolution.cacheToWrite)
          // The answer becomes the host's own catalog for install-intent
          // issuance: an intent can only ever name a row from a build the host
          // itself made and served.
          deps.installIntents.hold.remember(catalogBuildOf(
            resolution.payload.plugins,
            resolution.payload.cachedAt,
            sources,
            resolution.cacheToWrite ?? heldCache,
          ))
          return ok(resolution.payload)
        } catch {
          // fetchCatalog never rejects across sources; this is a last-resort
          // fence so the panel always gets an envelope.
          return fail(500, 'io', { code: 'route.catalogFailed', text: 'could not fetch the catalog; try again later' })
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/installed`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async (request) => {
        const profileDir = join(resolveDshHome(), 'profiles', deps.profile)
        const view = readInstalled(profileDir, deps.profile)
        // First paint: the default answer is the local facts alone (manifest
        // deps, node_modules versions, suite/entry/enabled state, patch layer)
        // — a disk read that never waits on the registry.
        if (!wantsUpdates(request.url)) return ok(view)
        // `?updates=1` layers the update facts on top: the 5-minute in-memory
        // cache keeps repeat opens off the registry, the probe batch is
        // concurrency-capped and per-probe timed out (see npm.ts), a failed
        // probe degrades to "unknown" per package, and two groups are skipped
        // — suite packages (the shell owns their lifecycle) and local/git
        // installs (the registry knows nothing about them, and probing would
        // only let the panel offer an update that overwrites the local
        // version with the npm release).
        const probe = deps.latestVersions ?? latestVersionsOf
        try {
          const latest = await probe(view.packages.filter(pkg => !pkg.suite && pkg.source === 'registry').map(pkg => pkg.name))
          return ok(withUpdateFacts(view, latest))
        } catch {
          return ok(view)
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/install-intent`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          // The caller names a catalog ROW (`entryId`) and whether it has
          // confirmed a same-name replacement (`force`); everything the
          // install chain will act on is read from the host's own catalog
          // inside `issue`, which also refuses a row that is missing,
          // uninstallable, or carries a target this host cannot verify.
          const body = await readJsonBody(request)
          const issued = deps.installIntents.issue({ entryId: body.entryId }, body.force === true)
          return ok({ token: issued.token, expiresAt: issued.expiresAt })
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host)
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/install`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const body = await readJsonBody(request)
          // The body carries ONE field: `token`. Package, declared version,
          // force flag, repo key and target profile are the facts the host
          // bound at issuance (install-intent.ts) — consuming it is also the
          // one-shot check, so a replayed body is refused here whatever the
          // first attempt did.
          const intent = deps.installIntents.consume(body.token)
          // A git intent carries `gitTarget` INSTEAD of an npm name: the target
          // names a repository, whose manifest dependency name only exists
          // AFTER the CLI reads it — so the same-name guard below cannot key on
          // `name` for this path. It keys on the repo identity instead, already
          // normalized by the host at issuance, and a match with a DIFFERENT
          // source or a same-name stranger requires the explicit `force` the
          // user confirmed, exactly like the npm path's gate.
          const isGit = intent.gitTarget !== null
          const installed = readInstalled(intent.profileDir, intent.profile).packages
          let gate: ReturnType<typeof installGateOf>
          let current: InstalledPackageView | undefined
          if (isGit) {
            const incomingRepoKey = intent.repoKey
            // Same repo already installed → allow (a re-pin of the same
            // source). A same-name package from a DIFFERENT side (npm name or
            // another repo) is the stranger the gate exists for.
            current = installed.find(pkg => pkg.repoKey !== undefined && sameRepoOrigin(pkg.repoKey, incomingRepoKey))
              ?? installed.find(pkg => pkg.name === intent.package)
            gate = installGateOf(current, incomingRepoKey, intent.force, true)
          } else {
            current = installed.find(pkg => pkg.name === intent.package)
            gate = installGateOf(current, intent.repoKey, intent.force)
          }
          if (gate.action === 'refuse') throw new MarketValidationError(gate.reason)
          if (gate.action === 'confirm') log(gate.log)
          const replacedLocal = gate.action === 'confirm' && current !== undefined && current.source !== 'registry'
          // The version installed is the registry's, resolved inside the
          // executor: the intent's `version` is the row's source-declared
          // display metadata and never reaches the CLI (see npm.ts).
          const result = await runInstall(
            isGit ? undefined : intent.package,
            () => (isGit ? deps.installer.installGit(intent.gitTarget) : deps.installer.install(intent.package)),
          )
          return ok({
            installed: true,
            version: result.version,
            output: result.output,
            ...(isGit ? { gitInstall: true } : {}),
            ...(replacedLocal ? { replacedLocal: true } : {}),
            ...(result.blockedBuilds !== undefined ? { blockedBuilds: result.blockedBuilds } : {}),
          })
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host, errorExtras(error))
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/allow-build`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const body = await readJsonBody(request)
          const name = validatePackageName(body.package)
          const allowed = sanitizePackageList(body.packages)
          // Authorization FIRST, and fail-closed. `body.package` is the
          // renderer's string, so it is only ever a KEY into the host's own
          // record of installs it ran (see BlockedBuildLedger): the request must
          // name a package this host attempted to install, and every name it
          // wants whitelisted must be one pnpm reported to this host. A name the
          // host never attempted — installed or not, existing or not — is
          // refused before the whitelist is touched.
          const refusal = allowBuildLedger.permits(deps.profile, name, allowed)
          if (refusal !== null) throw new MarketValidationError(refusal)
          // The retry reinstalls from npm, so a local/git install must never
          // be its target — the same guard as /install, without a force
          // escape: allow-build retries a blocked npm install, which a
          // locally installed version can never have been.
          const profileDir = join(resolveDshHome(), 'profiles', deps.profile)
          const current = readInstalled(profileDir, deps.profile).packages.find(pkg => pkg.name === name)
          if (current !== undefined && current.source !== 'registry') {
            throw new MarketValidationError({
              code: 'allowBuild.localOrGit',
              text: 'this plugin is installed locally or from Git, so it cannot be reinstalled from npm to allow build scripts',
            })
          }
          const workspacePath = join(profileDir, 'pnpm-workspace.yaml')
          // The whitelist write is a profile mutation like any install, so
          // it runs under the installer's own mutex. The retry is chained
          // AFTER the exclusive section rather than nested inside it — the
          // mutex is not reentrant, and install() enqueues on it too.
          await deps.installer.exclusive(async () => {
            if (allowBuilds(workspacePath, allowed)) {
              log(`plugin-market: allowed build scripts for ${allowed.join(', ')} in profile ${deps.profile}`)
            }
          })
          // The retry is itself an install the host runs, so it goes through
          // the same recording: a retry pnpm blocks again stays retryable.
          const result = await runInstall(name, () => deps.installer.install(name))
          return ok({
            allowed,
            installed: true,
            version: result.version,
            output: result.output,
            ...(result.blockedBuilds !== undefined ? { blockedBuilds: result.blockedBuilds } : {}),
          })
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host, errorExtras(error))
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/toggle`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const body = await readJsonBody(request)
          // Read-modify-write on the patch file is serialized so concurrent
          // panel switches can never interleave (mirrors the installer queue).
          const next = toggleChain.then(() => runToggle(body), () => runToggle(body))
          toggleChain = next.catch(() => undefined)
          return ok(await next)
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host)
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/uninstall`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const body = await readJsonBody(request)
          // Suite packages are refused for the same reason `/toggle` refuses them:
          // the shell's overlay re-mounts them on every boot, so a removal is undone
          // by the next launch — after the user waited through a full install cycle.
          const name = validatePackageName(body.package)
          if (name.startsWith('@dsh-app/')) {
            throw new MarketValidationError({
              code: 'uninstall.suiteManaged',
              text: 'suite plugins are managed by the desktop shell and cannot be removed in the market',
            })
          }
          const result = await deps.installer.uninstall(name)
          return ok({ installed: false, output: result.output })
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host)
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/update`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const body = await readJsonBody(request)
          const name = validatePackageName(body.package)
          // Update = install at the registry's latest, but only after the
          // server-side gate confirms the package really is installed and
          // outdated — the panel's badge is a hint, never the authority.
          const profileDir = join(resolveDshHome(), 'profiles', deps.profile)
          const installed = readInstalled(profileDir, deps.profile)
          const current = installed.packages.find(pkg => pkg.name === name)
          const check = checkUpdateTarget(current, await latestVersionOf(name))
          if (!check.ok) throw new MarketValidationError(check.reason)
          // An update is an install the host ran, so a blocked outcome here is
          // recorded too: the panel offers the same whitelist-and-retry path
          // from the update strip.
          const result = await runInstall(name, () => deps.installer.install(name, check.version))
          return ok({
            updated: true,
            version: result.version,
            output: result.output,
            ...(result.blockedBuilds !== undefined ? { blockedBuilds: result.blockedBuilds } : {}),
          })
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host, errorExtras(error))
        }
      },
    }),

    // ── Skills (the SkillHub catalog): server-side search/paging, zip install
    // into $DSH_HOME/skills, installed listing, uninstall. The API is DATA
    // ONLY; every field is re-validated in skills.ts before it reaches the
    // panel, and archive paths are checked per entry at extract time. ──
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/skills/search`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const url = new URL(request.url)
          const query = url.searchParams.get('q') ?? ''
          const category = url.searchParams.get('category') ?? ''
          const page = Number(url.searchParams.get('page') ?? '1')
          return ok(await searchSkills(query, category, Number.isFinite(page) ? page : 1))
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host)
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/skills/detail`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const url = new URL(request.url)
          return ok(await skillDetail(url.searchParams.get('slug') ?? ''))
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host)
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/skills/installed`,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async () => {
        try {
          const skillsDir = join(resolveDshHome(), 'skills')
          return ok({ skillsDir, items: await listInstalledSkills(skillsDir) })
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host)
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/skills/install`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const body = await readJsonBody(request) as { slug?: unknown }
          const skillsDir = join(resolveDshHome(), 'skills')
          await installSkill(skillsDir, String(body.slug ?? ''))
          return ok({ installed: true, slug: body.slug, restartHint: true })
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host)
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/skills/uninstall`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        try {
          const body = await readJsonBody(request) as { slug?: unknown }
          const skillsDir = join(resolveDshHome(), 'skills')
          await uninstallSkill(skillsDir, String(body.slug ?? ''))
          return ok({ installed: false, slug: body.slug })
        } catch (error: unknown) {
          const mapped = errorStatus(error)
          return fail(mapped.status, mapped.code, mapped.host)
        }
      },
    }),
  ]
  return async () => { for (const dispose of disposers) await dispose() }
}
