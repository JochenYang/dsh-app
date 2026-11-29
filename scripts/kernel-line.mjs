/**
 * Kernel-line resolution, shared by the build script and the release workflow.
 *
 * WHICH kernel line to follow has exactly one source of truth: the root
 * package.json's `@deepseek-ai/dsh` devDependency. The shell and all twenty suite
 * plugins are typechecked and built against that spec, so the kernel bundled
 * into an installer must be resolved from the same line. Keeping a second,
 * hand-flipped copy of the channel in the workflow is how v0.11.1 shipped an
 * alpha kernel beside rc-typed code with every CI job green — nothing ever
 * compared the two.
 *
 * Two distinct questions this module answers, deliberately not conflated:
 *   - which VERSION to resolve FROM   → the committed package-lock.json, with the
 *     followed spec's dist-tag as the fallback for a tree that has no lockfile
 *   - which channel to LABEL an artifact with → the version actually built
 *
 * The lockfile leads because the dist-tag drifts: measured on v0.17.8, a
 * suite-only release rebuilt the runtime and the dist-tag carried the KERNEL to
 * 0.2.1-rc.4 while the tree pinned rc.3, which failed all six runtime cells.
 *
 * CLI (used by the release workflow):
 *   node scripts/kernel-line.mjs            → resolved dist-tag name
 *   node scripts/kernel-line.mjs --json     → { spec, channel, tag, suiteVersion }
 *   node scripts/kernel-line.mjs --resolve  → the concrete version a build ships
 *   node scripts/kernel-line.mjs --assert V → V, asserted against the followed line
 */

import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import semver from 'semver'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

/** The kernel package whose line this repo follows. */
export const DSH_PACKAGE = '@deepseek-ai/dsh'

/**
 * Suite plugins copied into the runtime's node_modules. KEEP IN SYNC with
 * plugins/dsh-app.patch.yml (insert rows), src/main/brand-suite.ts
 * SUITE_PLUGIN_DIRS, and scripts/smoke-suite.mjs SUITE_DIRS — a row in the
 * overlay without its package here ships a runtime that fails to compose
 * (settings pages silently missing), while the reverse ships dead weight.
 */
export const SUITE_PLUGINS = [
  '@dsh-app/plugin-brand',
  '@dsh-app/plugin-client-ui',
  '@dsh-app/plugin-sidebar',
  '@dsh-app/plugin-swarm',
  '@dsh-app/plugin-usage',
  '@dsh-app/plugin-archives',
  '@dsh-app/plugin-memory',
  '@dsh-app/plugin-mcp',
  '@dsh-app/plugin-hooks',
  '@dsh-app/plugin-ppt',
  '@dsh-app/plugin-image',
  '@dsh-app/plugin-market',
  '@dsh-app/plugin-presets',
  '@dsh-app/plugin-pdf',
  '@dsh-app/plugin-websearch',
  '@dsh-app/plugin-rewind',
  '@dsh-app/plugin-effort',
  '@dsh-app/plugin-workbench',
  '@dsh-app/plugin-todo',
  '@dsh-app/plugin-codegraph',
]

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

/**
 * The LibreOffice kit version this build ships, or null to let the kernel
 * line's `^0.1.1` range decide.
 *
 * It lives HERE rather than in `build-runtime.mjs` because it is part of the
 * build's IDENTITY, not a build knob: the kit version becomes the office
 * payload version (`officePayloadVersion(kitVersion, pythonVersion)`), and that
 * payload is a separate artifact published once per runtime release. Two
 * consequences, both fixed by {@link computeSuiteVersion} hashing this value:
 *
 *   - A floating range makes the same source demand whatever kit existed on the
 *     build DATE. Measured on this tree: kit 0.1.2 shipped 2026-09-25T16:02Z,
 *     twelve hours after the 0.1.7-rc.2 runtime was cut, so a rebuild resolved
 *     0.1.2 and required `0.1.2-py3.12.14`; every installed `0.1.1-py3.12.14`
 *     stopped satisfying its kernel and the settings row offered a download
 *     that could only fail (release assets are named after the KERNEL version,
 *     so the requirement pointed at an asset still carrying the old payload).
 *   - Bumping this value alone changes what users must download. Without it in
 *     the suite hash, `bundledStamp` would be unchanged, `decideBundledAdoption`
 *     would answer `already-adopted`, and the new runtime would never reach
 *     anyone — the same silent no-op the CI reuse gate was fixed for.
 *
 * Bumping it is a deliberate act with two steps, in this order:
 *   1. Build and PUBLISH the runtime — the release then carries an
 *      `office-payload-<platform>-<arch>.json` whose `payloadVersion` names the
 *      new kit.
 *   2. Only after that artifact is public does a runtime requiring it become
 *      installable by existing users.
 */
export const DESKTOP_OFFICE_KIT_VERSION = '0.2.3'

/** The devDependency spec every shell/plugin build is typechecked against. */
export function followedSpec(repoRoot = root) {
  const pkg = readJson(path.join(repoRoot, 'package.json'))
  const specs = new Set()
  for (const [name, spec] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
    // The repo pins the individual subpackages (@deepseek-ai/dsh-session, …);
    // they are released together with the kernel itself, so any one of them
    // describes the followed line. Every one must agree — a split set means
    // the tree was half-upgraded and no single kernel line can satisfy it.
    if (name !== DSH_PACKAGE && !name.startsWith(`${DSH_PACKAGE}-`)) continue
    if (typeof spec === 'string' && spec !== '') specs.add(spec)
  }
  if (specs.size === 0) {
    throw new Error(`package.json declares no ${DSH_PACKAGE}* dependency — cannot determine the followed kernel line`)
  }
  if (specs.size > 1) {
    throw new Error(
      `the ${DSH_PACKAGE}* dependencies are on ${specs.size} different specs (${[...specs].sort().join(', ')}) — `
      + 'every dsh package must move together before a kernel version can be resolved from them',
    )
  }
  return [...specs][0]
}

/**
 * Which line a spec follows: `-alpha.` → alpha, `-rc.`/`-beta.` → beta (the
 * `next` tag), anything else → stable. Used to pick the dist-tag to resolve.
 */
export function channelFromSpec(spec) {
  if (/-alpha\./.test(spec)) return 'alpha'
  if (/-rc\.|-beta\./.test(spec)) return 'beta'
  return 'stable'
}

/**
 * Which line a concrete version belongs to. Used to LABEL an artifact: a
 * workflow_dispatch build of an explicitly pinned version must be labelled by
 * that version, not by whatever line the repo currently follows.
 */
export function channelFromVersion(version) {
  if (/-alpha\./.test(version)) return 'alpha'
  if (/-rc\.|-beta\./.test(version)) return 'beta'
  return 'stable'
}

/** npm dist-tag for a channel: alpha→alpha, beta→next, stable→latest. */
export function distTagFor(channel) {
  return channel === 'alpha' ? 'alpha' : channel === 'beta' ? 'next' : 'latest'
}

/**
 * The channel to resolve FROM. `DSH_APP_CHANNEL` stays as an explicit override
 * (a workflow_dispatch input, or a deliberate one-off build); without it the
 * followed spec decides.
 */
export function resolveFollowChannel(repoRoot = root, env = process.env) {
  const override = env.DSH_APP_CHANNEL
  if (override === 'alpha' || override === 'beta' || override === 'stable') return override
  return channelFromSpec(followedSpec(repoRoot))
}

/**
 * Require a well-formed semver without tying it to the followed line — the
 * shape check for a deliberate cross-line build.
 */
export function assertValidVersion(version) {
  if (!semver.valid(version)) {
    throw new Error(`resolved dsh version "${version}" is not a valid semver version`)
  }
  return version
}

/**
 * Guard against building a kernel the code was not written against: the
 * resolved version must satisfy the followed spec. This is the assertion whose
 * absence let an alpha kernel ship next to rc-typed code — it runs on both the
 * dist-tag path and an explicitly pinned version, so a wrong pin fails CI
 * loudly instead of producing a silently mismatched installer.
 */
export function assertFollowedVersion(version, spec = followedSpec()) {
  assertValidVersion(version)
  // includePrerelease: without it semver refuses to match ANY prerelease
  // version against a range that does not spell one out itself — so a spec of
  // `*`, the deliberate cross-line escape hatch, would reject exactly the rc
  // and alpha builds it exists to let through.
  if (!semver.satisfies(version, spec, { includePrerelease: true })) {
    throw new Error(
      `resolved dsh ${version} does not satisfy the followed spec ${spec} — the bundled kernel would come from a `
      + 'different line than the shell and plugins are built against. Align the devDependency, or pass an explicit '
      + 'DSH_APP_CHANNEL/DSH_VERSION if a mismatched build is genuinely intended.',
    )
  }
  return version
}

/**
 * Suite version, content-addressed from the bundled plugins' package.json
 * versions AND the office kit pin. Any suite change yields a new versionDir name
 * (dsh-<v>+suite-<h>) so activation lands in a fresh directory and the previous
 * one stays for rollback, while an unchanged suite keeps the same name AND —
 * with the reproducible tarball — the same artifact sha512, so a boot-time drift
 * check sees "no change" and skips the extract entirely.
 *
 * The kit pin is part of this hash because it decides the PAYLOAD version every
 * kernel will require: a pin bump changes what users must download, so it has to
 * move the kernel's identity with it. Without that, `bundledStamp` stays equal,
 * `decideBundledAdoption` answers `already-adopted`, and the new runtime reaches
 * nobody — see {@link DESKTOP_OFFICE_KIT_VERSION}.
 *
 * An explicit DSH_APP_SUITE_VERSION still wins for hand-tagged builds.
 */
export function computeSuiteVersion(repoRoot = root, env = process.env) {
  const explicit = env.DSH_APP_SUITE_VERSION?.trim()
  if (explicit) return explicit
  const parts = [...SUITE_PLUGINS].sort().map((name) => {
    const pkg = readJson(path.join(repoRoot, 'plugins', name.replace('@dsh-app/', ''), 'package.json'))
    return `${name}@${pkg.version}`
  })
  // A named suffix rather than a bare value, so a reader of the hash input can
  // tell which fact moved without re-deriving the string.
  parts.push(`office-kit@${DESKTOP_OFFICE_KIT_VERSION}`)
  return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 8)
}

/**
 * The kernel version the tree's committed lockfile resolved, or null.
 *
 * THE LOCKFILE OUTRANKS THE DIST-TAG, and the reason is measured. v0.17.8's
 * release (run 40351118119) studied the dist-tag alone, so a SUITE-ONLY release
 * moved the KERNEL: the plugins changed, the runtime therefore had to be
 * rebuilt, and the rebuild resolved `next` — 0.2.1-rc.4 — while package.json
 * still said `^rc.3`. All six runtime cells failed the assembly audit with
 * "two kernel versions in one tree".
 *
 * `package-lock.json` is committed, reviewed, and holds exactly ONE version per
 * kernel package (asserted here, because two would be the same bug). Reading it
 * makes "which kernel ships" a fact of the tree that a human changes on
 * purpose, which is what a release should be.
 *
 * build-runtime.mjs applies this same rule for its own resolution; the two must
 * agree, or the version the workflow advertises and the version the artifact
 * contains diverge.
 *
 * @param repoRoot - the repository root.
 * @returns the single version the lockfile resolved, or null when it says nothing.
 */
export function lockfileKernelVersion(repoRoot = root) {
  let lock
  try {
    lock = readJson(path.join(repoRoot, 'package-lock.json'))
  } catch {
    return null
  }
  const versions = new Set()
  for (const [key, value] of Object.entries(lock.packages ?? {})) {
    // The PACKAGE NAME, not the path prefix. A nested copy under another kernel
    // package (`node_modules/@deepseek-ai/dsh-<pkg>/node_modules/@deepseek-ai/cosmokit`)
    // starts with the same characters, and its version then reads as a second
    // KERNEL version — measured on 0.2.2-rc.1: the two vendored packages
    // (cosmokit 1.9.0, schemastery 3.19.0) made this refuse every runtime build
    // with "3 different versions". A nested copy of a KERNEL package is still
    // caught, which is the double-instance bug this check exists for; whether the
    // two copies agree is a separate question (`packages` vs `dependencies`
    // dedupe), so a nested kernel package with a DIFFERENT version also lands in
    // this set.
    const name = key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length)
    if (!/^@deepseek-ai\/dsh(?:-|$)/u.test(name)) continue
    if (typeof value?.version === 'string' && value.version !== '') versions.add(value.version)
  }
  if (versions.size === 0) return null
  if (versions.size > 1) {
    // One line, one version. Two in one lockfile is the double-instance bug the
    // assembly audit refuses; failing here names the cause, not the symptom.
    throw new Error(
      `package-lock.json resolved ${String(versions.size)} different @deepseek-ai/dsh* versions `
      + `(${[...versions].sort().join(', ')}) — one line must resolve as one version; re-run npm install before building`,
    )
  }
  return [...versions][0]
}

/** Resolve one npm dist-tag to a concrete version, with a hard timeout. */
export async function resolveDistTagVersion(tag, { timeoutMs = 15_000 } = {}) {
  const res = await fetch(`https://registry.npmjs.org/-/package/${DSH_PACKAGE}/dist-tags`, {
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error(`dist-tag lookup failed: HTTP ${res.status}`)
  const tags = await res.json()
  const version = tags[tag]
  if (typeof version !== 'string' || version === '') {
    throw new Error(`dist-tag "${tag}" is absent from the registry response (tags=${JSON.stringify(tags)})`)
  }
  return version
}

/** Everything the release workflow needs in one shot. */
export function describeLine(repoRoot = root, env = process.env) {
  const spec = followedSpec(repoRoot)
  const channel = resolveFollowChannel(repoRoot, env)
  return { spec, channel, tag: distTagFor(channel), suiteVersion: computeSuiteVersion(repoRoot, env) }
}

// ------------------------------------------------------------------- CLI

const invokedDirectly = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (invokedDirectly) {
  const args = process.argv.slice(2)
  const override = process.env.DSH_APP_CHANNEL?.trim() || undefined
  const assertIndex = args.indexOf('--assert')
  try {
    if (args.includes('--resolve')) {
      // A version obtained this way belongs to the followed line by
      // construction, so it is always asserted; only an explicit
      // DSH_APP_CHANNEL override — the documented escape hatch for a deliberate
      // cross-line build — is exempt.
      //
      // THE COMMITTED LOCKFILE DECIDES FIRST, and the dist-tag is the fallback.
      // Measured on v0.17.8: the dist-tag alone made a SUITE-ONLY release move
      // the kernel, because the plugins changed, so the runtime had to be
      // rebuilt, and the rebuild resolved `next` (0.2.1-rc.4) while the tree was
      // pinned to rc.3 — every runtime cell then failed the assembly audit.
      // Reading package-lock.json makes "which kernel ships" a fact of the tree
      // a human changes on purpose. build-runtime.mjs applies the same rule; the
      // two must agree or the resolved version and the built one diverge.
      const locked = override === undefined ? lockfileKernelVersion(root) : null
      const version = locked ?? await resolveDistTagVersion(distTagFor(resolveFollowChannel()))
      process.stdout.write(`${override === undefined ? assertFollowedVersion(version) : assertValidVersion(version)}\n`)
    } else if (assertIndex >= 0) {
      const version = args[assertIndex + 1]
      if (version === undefined || version === '') throw new Error('--assert needs a version argument')
      process.stdout.write(`${override === undefined ? assertFollowedVersion(version) : assertValidVersion(version)}\n`)
    } else {
      const line = describeLine()
      process.stdout.write(args.includes('--json') ? `${JSON.stringify(line)}\n` : `${line.tag}\n`)
    }
  } catch (error) {
    console.error(`[kernel-line] ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
}
