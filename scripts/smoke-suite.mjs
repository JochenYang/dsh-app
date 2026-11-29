#!/usr/bin/env node
/**
 * Suite smoke probe: boots a REAL dsh web kernel with the full brand-suite
 * overlay and asserts every suite plugin's runtime surface. This is the
 * executable answer to the "compile-green ≠ runtime-green" kernel-bump
 * failure mode (`docs/agents/testing.md`): the type gate cannot see across the
 * plugin/kernel boundary, this probe can.
 *
 * Modes (mutually exclusive):
 *   --runtime <dir>   extracted runtime dir containing node/ + app/
 *                     (what build-runtime.mjs lays out under a work dir,
 *                     or an installed <userData>/kernel/dsh-* dir)
 *   --tgz <file>      runtime tarball (extracted to a temp dir first)
 *   (default)         dev checkout: probes ../deepseek-harness and
 *                     ../../deepseek-harness, launches `pnpm dsh web`
 *
 * What is asserted:
 *   1. health: GET / answers 200 within 90 s;
 *   2. the loader audit's optional-entry warning is expanded to every entry it
 *      names (id, package, reason), and a suite package among them fails the
 *      probe — the audit is the only place a suite entry with no route of its
 *      own (plugin-effort's host half is empty by design) would show up;
 *   3. every suite plugin's settings routes answer 200 with ok:true, PLUS the
 *      bundled-resource facts a bare ok:true cannot see: the PPT template
 *      catalog is non-empty and every listed template carries a cover preview,
 *      the bundled PDF CJK font asset resolves, and (--tgz) the extracted
 *      artifact really contains plugin-ppt/templates/, plugin-pdf/assets/ and
 *      plugin-market/docs/ (the catalog-source contract an external author
 *      reads);
 *   4. every dual-face plugin's client bundle is served non-empty, including
 *      plugin-effort's, whose served combo must carry its own slot code;
 *   5. the plugin-mcp dynamic-mount chain works end to end: create a stdio
 *      server pointing at scripts/fixtures/minimal-mcp-server.mjs, poll until
 *      it reports mounted with >= 1 live mcp__<server>__* tool, then delete
 *      it (leaving the store empty).
 *
 * The probe always runs against a THROWAWAY DSH_HOME (temp dir) — the user's
 * real ~/.dsh is never touched. Exit code 0 = all green.
 *
 * @module scripts/smoke-suite
 */

import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, existsSync, readFileSync, readdirSync, rmSync, statSync, openSync, closeSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'
import { removeTree } from './lib/remove-tree.mjs'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const OVERLAY = path.join(root, 'plugins', 'dsh-app.patch.yml')
const SUITE_DIRS = ['plugin-brand', 'plugin-client-ui', 'plugin-sidebar', 'plugin-swarm', 'plugin-usage', 'plugin-archives', 'plugin-memory', 'plugin-mcp', 'plugin-hooks', 'plugin-ppt', 'plugin-image', 'plugin-market', 'plugin-presets', 'plugin-pdf', 'plugin-websearch', 'plugin-rewind', 'plugin-effort', 'plugin-workbench', 'plugin-todo', 'plugin-codegraph']

// Mirrors SUITE_PROFILE / SUITE_PROFILE_BUNDLES in src/shared/constants.ts.
// The suite boots its own profile; the throwaway home below has no legacy
// profile to migrate from, so this probe mirrors the post-migration state: the
// profile manifest plus the module links the shell keeps in the shared
// fallback (that directory resolves for every profile).
const SUITE_PROFILE = 'dsh-app'
const SUITE_PROFILE_BUNDLES = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app']
const FIXTURE = path.join(root, 'scripts', 'fixtures', 'minimal-mcp-server.mjs')
const MCP_PREFIX = '/api/plugins/dsh-app/plugin-mcp'

/**
 * Bundled-template floor for the PPT catalog. 30 templates ship today; the
 * floor is 20 so an intentional trim does not trip the probe, while the
 * regression that motivated it — templates/ missing from the runtime, the route
 * answering `ok:true` with an EMPTY list — cannot pass.
 */
const PPT_TEMPLATE_FLOOR = 20

// --- args --------------------------------------------------------------------

function parseArgs(argv) {
  const args = { mode: 'dev' }
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--runtime') { args.mode = 'runtime'; args.runtime = argv[++i] }
    else if (argv[i] === '--tgz') { args.mode = 'tgz'; args.tgz = argv[++i] }
    else if (argv[i] === '--dev-checkout') { args.mode = 'dev'; args.devCheckout = argv[++i] }
    else throw new Error(`unknown argument: ${argv[i]}`)
  }
  return args
}

// --- launch spec -------------------------------------------------------------

function findDevCheckout() {
  for (const candidate of [path.resolve(root, '..', 'deepseek-harness'), path.resolve(root, '..', '..', 'deepseek-harness')]) {
    if (existsSync(path.join(candidate, 'package.json'))) return candidate
  }
  throw new Error('dev checkout not found (../deepseek-harness or ../../deepseek-harness); pass --dev-checkout / --runtime / --tgz')
}

/** Extract a runtime tgz into a temp dir; returns <tmp>/runtime. */
async function extractTgz(tgzPath) {
  const work = await mkdtemp(path.join(tmpdir(), 'dsh-smoke-rt-'))
  await new Promise((resolve, reject) => {
    // Array form with shell:false on every platform: tar needs no shell, and
    // array+shell on Windows mangles quoting (DEP0190 class). Both paths are
    // script-built absolute paths passed as argv, never a command line.
    const child = spawn('tar', ['-xf', tgzPath, '-C', work], { stdio: 'inherit', shell: false })
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`tar exited ${code}`))))
    child.on('error', reject)
  })
  const dir = path.join(work, 'runtime')
  if (!existsSync(path.join(dir, 'app'))) throw new Error(`unexpected tgz layout: ${dir} has no app/`)
  // No cleanup closure here: the main() finally block removes the extraction
  // root — a tree this probe made, so a plain sync delete is safe and is what
  // the delete-guard AUDIT entry records — once the kernel child is gone.
  // (The scratch HOME, which DOES hold links into this tree, goes through
  // removeTree instead.)
  return { dir }
}

/**
 * Launch spec for the kernel child: command/args/cwd + the suite plugin
 * source dir (where @dsh-app/* packages live: repo in dev, runtime in prod).
 */
function buildLaunch(args) {
  if (args.mode === 'runtime' || args.mode === 'tgz') {
    // Absolute, and the rest of the spec derives from it. spawn resolves a
    // RELATIVE executable against the child's cwd (the `cwd` option below),
    // not this process's, so a relative runtime dir became
    // `smoke-rt/runtime/app/smoke-rt/runtime/node/node` and died with ENOENT
    // on Linux — the probe's own path handling, not the kernel's.
    const dir = path.resolve(args.mode === 'tgz' ? args.extracted.dir : args.runtime)
    const nodeBin = path.join(dir, 'node', process.platform === 'win32' ? 'node.exe' : 'node')
    const script = path.join(dir, 'app', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
    if (!existsSync(nodeBin) || !existsSync(script)) throw new Error(`runtime dir incomplete: ${dir}`)
    return {
      command: nodeBin,
      args: [script, '--profile', SUITE_PROFILE, '--patch', OVERLAY, '--host', '127.0.0.1', '--port', String(args.port), '--no-open'],
      cwd: path.join(dir, 'app'),
      suiteSource: path.join(dir, 'app', 'node_modules', '@dsh-app'),
      shell: false,
    }
  }
  const checkout = args.devCheckout ?? findDevCheckout()
  if (process.platform === 'win32') {
    // pnpm is a .cmd on Windows: one shell-resolved command line, like the
    // shell's own server.ts dev path. Top-level `--profile`, never the `web`
    // subcommand alias: that alias cannot address another profile.
    return {
      command: `pnpm dsh --profile ${SUITE_PROFILE} --patch "${OVERLAY}" --host 127.0.0.1 --port ${String(args.port)} --no-open`,
      args: [],
      cwd: checkout,
      suiteSource: path.join(root, 'plugins'),
      shell: true,
    }
  }
  return {
    command: 'pnpm',
    args: ['dsh', '--profile', SUITE_PROFILE, '--patch', OVERLAY, '--host', '127.0.0.1', '--port', String(args.port), '--no-open'],
    cwd: checkout,
    suiteSource: path.join(root, 'plugins'),
    shell: false,
  }
}

// --- helpers -----------------------------------------------------------------

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
    server.on('error', reject)
  })
}

/** Session cookie captured by waitHealthy; sent on every probe request. */
let authCookie = ''

async function getJson(base, route) {
  const response = await fetch(`${base}${route}`, {
    signal: AbortSignal.timeout(15_000),
    headers: authCookie === '' ? {} : { cookie: authCookie },
  })
  const text = await response.text()
  let body = null
  try { body = JSON.parse(text) } catch { /* non-JSON: keep text in the error path */ }
  return { status: response.status, body, text }
}

/**
 * Wait for the settled server URL (`dsh web: http://…?token=…` line in the
 * child log — the same harvest the shell's server.ts does), then establish a
 * session the way the shell's probeHealth does: the token URL answers with a
 * 303 + session cookie, or already 200s. Returns { url, cookie } where
 * `url` is the same-origin base for every probe and `cookie` authenticates
 * the API routes (node fetch keeps no cookie jar).
 */
async function waitHealthy(logPath, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs
  let settled = ''
  while (Date.now() < deadline) {
    try {
      const log = readFileSync(logPath, 'utf8')
      const match = /(?:^|\s)dsh web:\s+(http:\/\/\S+)/m.exec(log)
      if (match !== null) {
        settled = match[1]
        break
      }
    } catch { /* log not written yet */ }
    await new Promise((resolve) => setTimeout(resolve, 1_000))
  }
  if (settled === '') {
    let tail = ''
    try { tail = readFileSync(logPath, 'utf8').split('\n').slice(-30).join('\n') } catch { /* no log */ }
    throw new Error(`server never printed its settled URL. Last log lines:\n${tail}`)
  }
  while (Date.now() < deadline) {
    try {
      const exchange = await fetch(settled, { redirect: 'manual', signal: AbortSignal.timeout(3_000) })
      if (exchange.ok) return { url: settled, cookie: firstCookie(exchange.headers) }
      if (exchange.status === 303) {
        const cookie = firstCookie(exchange.headers)
        const next = new URL(exchange.headers.get('location') ?? '', settled)
        const follow = await fetch(next, { redirect: 'manual', signal: AbortSignal.timeout(3_000), headers: cookie === '' ? {} : { cookie } })
        if (follow.ok) return { url: settled, cookie }
        return { url: settled, cookie }
      }
    } catch { /* not accepting connections yet */ }
    await new Promise((resolve) => setTimeout(resolve, 1_000))
  }
  throw new Error(`server answered but never became healthy at ${settled}`)
}

function stopChild(child) {
  if (child === undefined || child.exitCode !== null) return
  child.stopping = true
  if (process.platform === 'win32') {
    // A shell-spawned pnpm tree needs the whole job killed.
    spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    child.kill('SIGTERM')
    setTimeout(() => { if (child.exitCode === null) child.kill('SIGKILL') }, 5_000).unref()
  }
}

/** Resolve when the child exits, or after timeoutMs (the kill is already issued). */
function waitExit(child, timeoutMs = 15_000) {
  if (child === undefined || child.exitCode !== null) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs)
    child.once('exit', () => { clearTimeout(timer); resolve() })
  })
}

/** First cookie of a response, tolerating multiple Set-Cookie headers. */
function firstCookie(headers) {
  const list = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : []
  const candidates = list.length > 0 ? list : [headers.get('set-cookie')].filter(value => value !== null)
  return candidates.find(value => /^[^=]+=/.test(value)) ?? candidates[0] ?? ''
}

/**
 * Recursive count and byte total under one directory, optionally counting only
 * entries whose file name matches `match`. An absent or unreadable directory
 * counts as zero files so the caller's assertion owns the failure message.
 */
function dirStats(dir, match = () => true) {
  let files = 0
  let bytes = 0
  const walk = (current) => {
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const child = path.join(current, entry.name)
      if (entry.isDirectory()) walk(child)
      else if (entry.isFile() && match(entry.name)) {
        files += 1
        try { bytes += statSync(child).size } catch { /* unreadable file: count it, not its size */ }
      }
    }
  }
  walk(dir)
  return { files, bytes }
}

/** Human-readable byte size for probe detail lines. */
function formatBytes(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${String(bytes)} B`
}

/**
 * Shape of the kernel's optional-entry warning.
 *
 * The loader audit prints ONE warning: a count line, then one line per inactive
 * entry — `<entry id> (<package>): <reason>` — whose reason runs on over
 * further lines. A reason is an error stack, so its continuation lines are
 * indented frames (`    at …`) or a NESTED error's own `<Name>Error: …` header,
 * which Node prints at column 0 (`formatActivationError` renders an
 * AggregateError's members one after another that way — measured: one
 * `typert-loader` entry whose reason is 22 nested `Error:` headers).
 *
 * The kernel writes the whole warning in a single stderr write, so in the log
 * the block is contiguous and it ends at the first line that is neither.
 */
const ACTIVATION_SUMMARY = /^.+?: warning: (\d+) entr(?:y|ies) did not activate$/u
const ACTIVATION_ENTRY = /^(\S+) \((.+)\): (.*)$/u
const ACTIVATION_CONTINUATION = /^(?:\s|[A-Za-z]*Error\b)/u

/**
 * Read every activation warning out of the kernel log: the count the kernel
 * declared plus the entries it named under it.
 *
 * Echoing only the count line left "1 entry did not activate" unable to say
 * WHICH entry, so a suite plugin that stopped mounting stayed invisible
 * whenever no route probe covered its surface.
 *
 * @param logPath - the kernel child's captured stdout/stderr.
 * @returns one record per warning, in log order.
 */
function readActivationWarnings(logPath) {
  const lines = readFileSync(logPath, 'utf8').split(/\r?\n/u)
  const warnings = []
  for (let index = 0; index < lines.length; index += 1) {
    const summary = ACTIVATION_SUMMARY.exec(lines[index])
    if (summary === null) continue
    const entries = []
    let cursor = index + 1
    while (cursor < lines.length && lines[cursor].trim() !== '') {
      const line = lines[cursor]
      const entry = /^\s/u.test(line) ? null : ACTIVATION_ENTRY.exec(line)
      if (entry === null) {
        if (!ACTIVATION_CONTINUATION.test(line)) break
        // A continuation line belongs to the reason above it.
        if (entries.length > 0) entries[entries.length - 1].detail.push(line)
      } else {
        entries.push({ id: entry[1], name: entry[2], detail: [entry[3]] })
      }
      cursor += 1
    }
    warnings.push({ summary: lines[index], declared: Number(summary[1]), entries })
    index = cursor - 1
  }
  return warnings
}

// --- probes ------------------------------------------------------------------

const failures = []

function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ok  ${name}`)
  } else {
    failures.push(`${name}${detail === '' ? '' : ` — ${detail}`}`)
    console.error(`FAIL  ${name}${detail === '' ? '' : ` — ${detail}`}`)
  }
}

async function probeRoute(base, route, name) {
  const { status, body, text } = await getJson(base, route)
  const okJson = status === 200 && body !== null && body.ok === true
  check(name, okJson, okJson ? '' : `HTTP ${status}: ${text.slice(0, 200)}`)
}

async function postJson(base, route, body) {
  const response = await fetch(`${base}${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(authCookie === '' ? {} : { cookie: authCookie }) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  })
  return { status: response.status, body: await response.json().catch(() => null) }
}

/**
 * Web search verification: the plugin must load inside the composed tree, its
 * routes must answer, and a REAL search must come back through `ctx.web` —
 * the same path the model's `web_search` tool takes. Only Bing is asserted to
 * return sources: it is the chain's default first engine and the only one of
 * the six with no rate limit or configuration requirement, so requiring all
 * six would make this probe flaky for reasons unrelated to the plugin.
 */
async function probeWebSearch(base) {
  const WS = '/api/plugins/dsh-app/plugin-websearch'
  const config = await getJson(base, `${WS}/config`)
  const view = config.body?.value
  check('websearch: config route answers ok', config.status === 200 && config.body?.ok === true, `HTTP ${config.status}`)
  check('websearch: ctx.web seam is available', view?.seamAvailable === true)
  check('websearch: five engines registered',
    Array.isArray(view?.engines) && view.engines.length === 5,
    `got ${view?.engines?.length ?? 0}`)
  // The view reports the seam's live selection, which this profile's overlay
  // pins to the brand chain — not the page's own stored preference.
  check('websearch: the profile selects the brand chain', view?.file?.provider === 'dsh-app', `got ${view?.file?.provider}`)
  // Every provider the line mounts must carry an explicit state: a UI that
  // cannot tell the user a source is unusable lets them select it and fail
  // every search. The list is the seam's registry plus the ids this line is
  // expected to mount, so a disabled loader row still shows up as
  // `unavailable` instead of disappearing.
  const providers = view?.providers ?? []
  const EXPECTED_PROVIDERS = ['dsh-app', 'deepseek-official', 'deepseek-search-api']
  check('websearch: every expected provider reports a state',
    EXPECTED_PROVIDERS.every(id => providers.some(p => p.id === id))
      && providers.every(p => ['ready', 'unavailable', 'unknown'].includes(p.state)),
    providers.map(p => `${p.id}=${p.state}`).join(', ') || 'none')

  const probe = await postJson(base, `${WS}/engine/test`, { id: 'bing', query: 'DeepSeek Harness' })
  const bing = probe.body?.value?.results?.find(row => row.id === 'bing')
  check('websearch: bing engine returns sources (real network)', bing?.ok === true && (bing?.resultCount ?? 0) > 0,
    bing?.ok === true ? `${bing.resultCount} sources / ${bing.latencyMs}ms` : (bing?.error ?? 'no result row'))

  const selftest = await postJson(base, `${WS}/selftest`, { query: 'DeepSeek Harness' })
  const st = selftest.body?.value
  check('websearch: search through ctx.web resolves to the brand provider',
    st?.provider === 'dsh-app', `provider=${st?.provider ?? 'none'}`)
  check('websearch: search through ctx.web returns sources',
    (st?.resultCount ?? 0) > 0, `${st?.resultCount ?? 0} sources${st?.error === undefined ? '' : ` err=${st.error}`}`)
}

/**
 * End-to-end dynamic-mount verification: create → poll for mounted+tools →
 * delete → confirm gone. Uses a throwaway serverName so a re-run is clean.
 */
async function probeMcpChain(base) {
  const serverName = 'smokeecho'
  const created = await postJson(base, `${MCP_PREFIX}/server/create`, {
    serverName,
    transport: 'stdio',
    command: process.execPath,
    args: [FIXTURE],
    enabled: true,
  })
  check('mcp: create smokeecho server', created.status === 200 && created.body?.ok === true,
    `HTTP ${created.status}: ${JSON.stringify(created.body).slice(0, 200)}`)
  if (created.status !== 200) return

  const id = created.body?.value?.servers?.find(entry => entry.serverName === serverName)?.id
  check('mcp: created entry has an id', typeof id === 'string' && id !== '')

  // Tools appear after the bridge's initial handshake; poll briefly.
  let status = null
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    const { body } = await getJson(base, `${MCP_PREFIX}/servers`)
    const entry = body?.value?.servers?.find(candidate => candidate.serverName === serverName)
    status = entry?.status ?? null
    if (status?.state === 'mounted' && (status.toolCount ?? 0) >= 1) break
    await new Promise((resolve) => setTimeout(resolve, 1_000))
  }
  check('mcp: smokeecho mounted with >=1 tool',
    status?.state === 'mounted' && (status.toolCount ?? 0) >= 1,
    `final status: ${JSON.stringify(status)}`)

  // The edit path: update is a FULL-entry replace (the UI always submits the
  // complete form), so fetch the view and flip enabled on it.
  if (typeof id === 'string') {
    const before = await getJson(base, `${MCP_PREFIX}/servers`)
    const view = before.body?.value?.servers?.find(entry => entry.serverName === serverName)
    const disabled = await postJson(base, `${MCP_PREFIX}/server/update`, { ...view, enabled: false })
    check('mcp: update disables the server', disabled.status === 200 && disabled.body?.ok === true,
      `HTTP ${disabled.status}: ${JSON.stringify(disabled.body).slice(0, 200)}`)
    const afterUpdate = await getJson(base, `${MCP_PREFIX}/servers`)
    const updated = afterUpdate.body?.value?.servers?.find(entry => entry.serverName === serverName)
    check('mcp: disabled entry reports disabled status', updated?.enabled === false && updated?.status?.state === 'disabled',
      `view: ${JSON.stringify(updated)}`)
  }

  // The JSON import path: paste-style payload with the wrapper shape, server
  // defined by the fixture under a second name.
  const imported = await postJson(base, `${MCP_PREFIX}/server/import`, {
    json: JSON.stringify({
      mcpServers: {
        smokeecho2: { type: 'stdio', command: process.execPath, args: [FIXTURE] },
      },
    }),
  })
  check('mcp: import smokeecho2 via mcpServers JSON', imported.status === 200 && imported.body?.ok === true
    && (imported.body?.value?.imported ?? []).includes('smokeecho2'),
  `HTTP ${imported.status}: ${JSON.stringify(imported.body).slice(0, 200)}`)
  // Mounting is the kernel manager's job since 0.2.2-rc.2: the write returns
  // before the instance is connected, so this polls like the create path above
  // instead of reading once (a single read caught `starting` and called it a
  // failure).
  let importedView = null
  const importDeadline = Date.now() + 20_000
  while (Date.now() < importDeadline) {
    importedView = (await getJson(base, `${MCP_PREFIX}/servers`)).body?.value?.servers
      ?.find(entry => entry.serverName === 'smokeecho2') ?? null
    if (importedView?.status?.state === 'mounted') break
    await new Promise((resolve) => setTimeout(resolve, 1_000))
  }
  check('mcp: imported server mounted', importedView?.status?.state === 'mounted', `view: ${JSON.stringify(importedView)}`)
  await postJson(base, `${MCP_PREFIX}/server/delete`, { id: importedView?.id })

  // Display-name keys auto-slug: "Smoke Echo Two" → "Smoke_Echo_Two".
  const renamed = await postJson(base, `${MCP_PREFIX}/server/import`, {
    json: JSON.stringify({ mcpServers: { 'Smoke Echo Two': { type: 'stdio', command: process.execPath, args: [FIXTURE] } } }),
  })
  const renamedTo = renamed.body?.value?.renamed ?? []
  check('mcp: display-name import auto-slugs with a report',
    renamed.status === 200 && (renamed.body?.value?.imported ?? []).includes('Smoke_Echo_Two')
    && renamedTo.some(entry => entry.from === 'Smoke Echo Two' && entry.to === 'Smoke_Echo_Two'),
  `HTTP ${renamed.status}: ${JSON.stringify(renamed.body).slice(0, 240)}`)
  const renamedView = (await getJson(base, `${MCP_PREFIX}/servers`)).body?.value?.servers
    ?.find(entry => entry.serverName === 'Smoke_Echo_Two')
  await postJson(base, `${MCP_PREFIX}/server/delete`, { id: renamedView?.id })

  const removed = await postJson(base, `${MCP_PREFIX}/server/delete`, { id })
  check('mcp: delete smokeecho server', removed.status === 200 && removed.body?.ok === true,
    `HTTP ${removed.status}: ${JSON.stringify(removed.body).slice(0, 200)}`)
  const after = await getJson(base, `${MCP_PREFIX}/servers`)
  check('mcp: store empty after delete',
    !(after.body?.value?.servers ?? []).some(entry => entry.serverName === serverName))
}

// --- main --------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!existsSync(OVERLAY)) throw new Error(`overlay missing: ${OVERLAY}`)

  // Built plugins are a precondition in dev mode (runtime mode ships them).
  if (args.mode === 'dev') {
    for (const dir of SUITE_DIRS) {
      // No exceptions: a missing lib/ (including plugin-brand's tsc output)
      // fails fast here instead of a silent vanilla boot downstream.
      if (!existsSync(path.join(root, 'plugins', dir, 'lib', 'index.js'))) {
        throw new Error(`plugins not built (missing plugins/${dir}/lib) — run the plugin builds first`)
      }
    }
  }

  const port = await freePort()
  args.port = port
  if (args.mode === 'tgz') args.extracted = await extractTgz(args.tgz)
  const launch = buildLaunch(args)

  // Artifact completeness (tgz mode): the extracted runtime must carry the
  // plugins' bundled runtime RESOURCES, not just lib/. This is the most direct
  // guard against the regression that motivated this probe — an artifact that
  // dropped plugin-ppt/templates/ still boots and answers ok:true everywhere,
  // so the file counts are asserted against the extracted tree itself.
  if (args.mode === 'tgz') {
    const suiteNm = path.join(args.extracted.dir, 'app', 'node_modules', '@dsh-app')
    const pptDir = path.join(suiteNm, 'plugin-ppt', 'templates')
    const pdfDir = path.join(suiteNm, 'plugin-pdf', 'assets')
    const metas = dirStats(pptDir, name => name === 'metadata.json')
    const covers = dirStats(pptDir, name => name === '01.jpg')
    check(`artifact: plugin-ppt/templates ships >= ${String(PPT_TEMPLATE_FLOOR)} template metadata files (${String(metas.files)}, ${formatBytes(metas.bytes)})`,
      metas.files >= PPT_TEMPLATE_FLOOR, `found ${String(metas.files)} metadata.json under ${pptDir}`)
    check(`artifact: plugin-ppt/templates ships >= ${String(PPT_TEMPLATE_FLOOR)} cover previews (${String(covers.files)}, ${formatBytes(covers.bytes)})`,
      covers.files >= PPT_TEMPLATE_FLOOR, `found ${String(covers.files)} pages/01.jpg under ${pptDir}`)
    const fonts = dirStats(pdfDir, name => /\.(?:ttf|otf)$/iu.test(name))
    check(`artifact: plugin-pdf/assets ships a bundled CJK font (${String(fonts.files)} file(s), ${formatBytes(fonts.bytes)})`,
      fonts.files >= 1, `no .ttf/.otf under ${pdfDir}`)
    // plugin-market publishes the catalog-source contract for EXTERNAL authors
    // (docs/catalog-source.md + .schema.json). A `files` entry the build drops
    // is invisible to every in-repo gate — the schema's `$id` points at the
    // repository copy — so the contract is asserted against the shipped tree.
    const contract = dirStats(path.join(suiteNm, 'plugin-market', 'docs'), name => name === 'catalog-source.schema.json' || name === 'catalog-source.md')
    check(`artifact: plugin-market/docs ships the catalog-source contract (${String(contract.files)} file(s), ${formatBytes(contract.bytes)})`,
      contract.files >= 2, `found ${String(contract.files)} of 2 contract files under ${path.join(suiteNm, 'plugin-market', 'docs')}`)
  }

  const home = mkdtempSync(path.join(tmpdir(), 'dsh-smoke-home-'))
  // The shell's migration materializes the profile manifest before the first
  // boot of the suite profile (upstream refuses a profile without one); a
  // throwaway home has nothing to migrate, so write it directly.
  const profileDir = path.join(home, 'profiles', SUITE_PROFILE)
  mkdirSync(profileDir, { recursive: true })
  const profileManifest = path.join(profileDir, 'package.json')
  if (!existsSync(profileManifest)) {
    writeFileSync(profileManifest, `${JSON.stringify({
      name: `dsh-profile-${SUITE_PROFILE}`,
      private: true,
      dependencies: {},
      // Mirrors the shell's own seed (`src/main/suite-profile.ts`): no
      // `patchReload` — the field was removed upstream and decides nothing.
      dsh: { profile: { bundles: SUITE_PROFILE_BUNDLES } },
    }, undefined, 2)}\n`)
  }
  // Replicate the shell's brand-suite seam inside the throwaway home: one link
  // per suite plugin in BOTH scopes the shell writes — the profile the kernel
  // actually boots, and the shared fallback. The profile-local link is the one
  // that matters: the host's enforcing profile resolver collects candidates
  // from the booted profile's own node_modules walk, so the shared fallback
  // alone leaves every suite entry inactive ("17 entries did not activate")
  // while the client bundles still load. Scope paths and profile name must
  // match src/main/brand-suite.ts and src/shared/constants.ts.
  const { symlinkSync } = await import('node:fs')
  const scopes = [
    path.join(home, 'profiles', SUITE_PROFILE, 'node_modules', '@dsh-app'),
    path.join(home, 'profiles', 'node_modules', '@dsh-app'),
  ]
  for (const dir of SUITE_DIRS) {
    const target = path.join(launch.suiteSource, dir)
    if (!existsSync(path.join(target, 'package.json'))) {
      throw new Error(`suite plugin missing at ${target} (built? runtime complete?)`)
    }
    for (const scope of scopes) {
      // node's symlinkSync('junction') works on Windows without elevation and
      // avoids cmd.exe argument re-quoting on paths with spaces.
      mkdirSync(scope, { recursive: true })
      symlinkSync(target, path.join(scope, dir), 'junction')
    }
  }

  const logPath = path.join(home, 'smoke-server.log')
  let child
  let logFd
  try {
    console.log(`smoke: launching kernel (mode=${args.mode}, port=${String(port)}, DSH_HOME=${home})`)
    logFd = openSync(logPath, 'a')
    child = spawn(launch.command, launch.args, {
      cwd: launch.cwd,
      shell: launch.shell,
      stdio: ['ignore', logFd, logFd],
      env: { ...process.env, DSH_HOME: home, DSH_APP_PROFILE: SUITE_PROFILE },
    })
    child.on('exit', (code) => {
      if (child.stopping !== true && code !== null && code !== 0) {
        console.error(`smoke: kernel exited early with code ${String(code)}`)
      }
    })

    const session = await waitHealthy(logPath)
    authCookie = session.cookie.split(';')[0] ?? ''
    const base = new URL(session.url).origin
    console.log(`smoke: server healthy at ${base}, probing suite surfaces`)

    // The loader's activation verdict, echoed before the route probes: with a
    // suite entry inactive every route below answers 404, and the kernel names
    // the culprit — entry id, package and reason — under its count line. Every
    // name is printed, not just the count, and a SUITE package among them fails
    // the probe: some suite entries have no route of their own (plugin-effort's
    // host half is empty by design), so the audit is the only place their
    // failure would surface.
    const warnings = readActivationWarnings(logPath)
    for (const warning of warnings) {
      console.log(`smoke: kernel said: ${warning.summary}`)
      for (const entry of warning.entries) {
        console.log(`smoke: kernel said: ${entry.id} (${entry.name}): ${entry.detail[0]}`)
        for (const line of entry.detail.slice(1)) console.log(`smoke: kernel said: ${line}`)
      }
    }
    const named = warnings.flatMap((warning) => warning.entries)
    const suitePackages = new Set(SUITE_DIRS.map((dir) => `@dsh-app/${dir}`))
    const inactiveSuite = named.filter((entry) => suitePackages.has(entry.name))
    check('activation: every suite plugin entry activated', inactiveSuite.length === 0,
      inactiveSuite.map((entry) => `${entry.id} (${entry.name}): ${entry.detail[0]}`).join('; '))
    // A count the parser could not expand would let the check above pass by
    // reading nothing, so the two numbers have to agree.
    const unnamed = warnings.filter((warning) => warning.entries.length !== warning.declared)
    check('activation: every inactive entry is named in the log', unnamed.length === 0,
      unnamed.map((warning) => `${warning.summary} — parsed ${String(warning.entries.length)}`).join('; '))

    for (const [route, name] of [
      ['/api/plugins/dsh-app/plugin-usage/status', 'usage: status route'],
      ['/api/plugins/dsh-app/plugin-memory/status', 'memory: status route'],
      ['/api/plugins/dsh-app/plugin-archives/list', 'archives: list route'],
      ['/api/plugins/dsh-app/plugin-archives/search?q=probe', 'archives: search route'],
      ['/api/plugins/dsh-app/plugin-swarm/config', 'swarm: config route'],
      [`${MCP_PREFIX}/servers`, 'mcp: servers route'],
      ['/api/plugins/dsh-app/plugin-hooks/hooks', 'hooks: hooks route'],
      ['/api/plugins/dsh-app/plugin-market/sources', 'market: sources route'],
      ['/api/plugins/dsh-app/plugin-presets/presets', 'presets: list route'],
      ['/api/plugins/dsh-app/plugin-ppt/mode?sessionId=smoke', 'ppt: mode route'],
      ['/api/plugins/dsh-app/plugin-pdf/mode?sessionId=smoke', 'pdf: mode route'],
    ]) {
      await probeRoute(base, route, name)
    }

    // PPT template catalog: `ok:true` alone is NOT the assertion — a runtime
    // packaged without plugin-ppt/templates answers ok:true with an EMPTY list,
    // which is exactly how the blank template panel shipped. Assert the catalog
    // size and that every listed template carries a cover preview, so the
    // metadata AND the preview JPGs are proven present on the served path.
    {
      const templates = await getJson(base, '/api/plugins/dsh-app/plugin-ppt/templates')
      const list = templates.body?.value?.templates
      const count = Array.isArray(list) ? list.length : 0
      check(`ppt: templates route lists >= ${String(PPT_TEMPLATE_FLOOR)} templates (30 bundled)`,
        templates.status === 200 && count >= PPT_TEMPLATE_FLOOR,
        `HTTP ${templates.status}: ${String(count)} templates — ${templates.text.slice(0, 200)}`)
      const withCover = Array.isArray(list)
        ? list.filter(entry => typeof entry?.cover === 'string' && entry.cover.startsWith('data:image/')).length
        : 0
      check(`ppt: every listed template carries a cover preview (${String(withCover)}/${String(count)})`,
        count > 0 && withCover === count,
        `HTTP ${templates.status}: ${String(withCover)} of ${String(count)} templates have a cover`)
    }

    // PDF font asset: the bundled CJK subset is read from disk at render time,
    // so a runtime packaged without plugin-pdf/assets only fails later inside a
    // render. The diagnostic route resolves the same candidates and reports
    // whether one is readable.
    {
      const font = await getJson(base, '/api/plugins/dsh-app/plugin-pdf/font-status')
      const value = font.body?.value
      check(`pdf: bundled CJK font asset readable (${formatBytes(typeof value?.bytes === 'number' ? value.bytes : 0)})`,
        font.status === 200 && value?.available === true && (value?.bytes ?? 0) > 0,
        `HTTP ${font.status}: ${font.text.slice(0, 200)}`)
    }

    // Sidebar probe: the git routes demand a live session cwd (scopedCwd),
    // which a throwaway smoke home cannot offer — so assert the MISSING-param
    // shape instead. A 400 { ok:false, code: bad-request } proves the sidebar
    // host half is mounted, fenced, and validating; any 404/500 would mean the
    // routes never registered.
    {
      const sidebar = await getJson(base, '/api/plugins/dsh-app/plugin-sidebar/git/status')
      check('sidebar: git routes mounted (paramless status rejects 400)',
        sidebar.status === 400 && sidebar.body !== null && sidebar.body.ok === false,
        `HTTP ${sidebar.status}: ${sidebar.text.slice(0, 200)}`)
    }

    // plugin-rewind's host half is its quarantine manager, and the list route is
    // its only host surface — it owns no settings section and no tool, so
    // nothing else here would notice the plugin missing. A throwaway home holds
    // no quarantine root at all, so the answer must be the empty listing.
    {
      const quarantine = await getJson(base, '/api/plugins/dsh-app/plugin-rewind/quarantine')
      const listing = quarantine.body?.value
      check('rewind: quarantine route lists the empty store',
        quarantine.status === 200 && quarantine.body?.ok === true
          && Array.isArray(listing?.groups) && listing.groups.length === 0 && listing.entries === 0,
        `HTTP ${quarantine.status}: ${quarantine.text.slice(0, 200)}`)
    }

    // plugin-brand's host half: the desktop-bridge status route the diagnostics
    // page reads. `bridge` reports whether the SHELL published its action route,
    // which is false under this probe (no desktop host) — the assertion is the
    // coded answer itself, not its value.
    {
      const brand = await getJson(base, '/api/plugins/dsh-app/plugin-brand/status')
      check('brand: desktop status route answers with a bridge flag',
        brand.status === 200 && brand.body?.ok === true && typeof brand.body?.bridge === 'boolean',
        `HTTP ${brand.status}: ${brand.text.slice(0, 200)}`)
    }

    // Client bundles are served only as revisioned combo URLs composed from
    // the boot graph injected into the index page (a plain
    // /plugins/<id>/client.js path 404s by design). So verify the dual-face
    // scan the meaningful way: the boot graph must name every suite CLIENT
    // package (by package name — the graph's identity), the advertised combo
    // must include plugin-mcp's bundle, and one combo must actually serve.
    const index = await getJson(base, '/')
    const html = index.text
    // Every suite plugin with a dsh.client half (package.json dsh.client +
    // lib/client.js); host-only plugins (brand) are absent by design.
    // Derived from the manifests rather than hand-listed: a sixth roster would
    // drift from the other five the moment a plugin gains a client half.
    const suiteClientPackages = SUITE_DIRS
      .map((dir) => {
        const manifestPath = path.join(root, 'plugins', dir, 'package.json')
        // A manifest this probe cannot read is a build fault, not a smaller
        // list: silently dropping the plugin would shrink the assertion.
        return JSON.parse(readFileSync(manifestPath, 'utf8'))
      })
      .filter((manifest) => manifest?.dsh?.client !== undefined)
      .map((manifest) => manifest.name)
    check('client: boot graph lists suite client packages',
      index.status === 200 && suiteClientPackages.every(id => html.includes(id)),
      `HTTP ${index.status}; ids found: ${suiteClientPackages.filter(id => html.includes(id)).join(',') || 'none'}`)
    // 0.1.7 serves the shell, its API and its plugin resources from the DOCUMENT
    // directory, so the index advertises each combo document-relative
    // (`plugins/??…`); every earlier line advertised an absolute path
    // (`/plugins/??…`). Both address the same route from this index, so the check
    // accepts either.
    //
    // The index carries SEVERAL combos, not one: the application phase's batches
    // as preloads, then the bootstrap phase's as scripts (see
    // `packages/client/modules/src/index.ts`, "index injection"). Which batch a
    // package lands in is the graph's business, so the check asks the union —
    // pinning the FIRST match silently asserted "everything is in one batch" and
    // broke the moment the suite gained a package that boots late.
    const advertised = [...html.matchAll(/(?:\/)?plugins\/\?\?[^"']+/gu)].map((match) => match[0].replace(/&amp;/g, '&'))
    check('client: combo bundle URL advertised', advertised.length > 0,
      `no plugin combo reference in the index (${String(html.length)} bytes scanned)`)
    const comboUnion = advertised.join(' ')
    // `base` is a bare origin and these helpers join by concatenation, so the
    // fetch needs the absolute form of whichever combo we picked.
    const first = advertised[0]
    const combo = first === undefined ? undefined : (first.startsWith('/') ? first : `/${first}`)
    if (advertised.length > 0) {
      check('client: combo bundles include plugin-mcp', comboUnion.includes('@dsh-app/plugin-mcp/client.js'))
      check('client: combo bundles include plugin-websearch', comboUnion.includes('@dsh-app/plugin-websearch/client.js'))
      const served = await getJson(base, combo)
      check('client: combo bundle serves 200', served.status === 200, `HTTP ${served.status} for ${combo.slice(0, 120)}`)
    }

    // plugin-effort has no host surface at all: `apply()` is a documented no-op,
    // and its whole contribution is a client-side slot (the reasoning-effort
    // track in the official model menu). So the observable half is the CLIENT
    // bundle, and naming it in the boot graph is not enough — the bundle the
    // graph advertises has to be served, carrying this plugin's own code.
    {
      const effortBundle = '@dsh-app/plugin-effort/client.js'
      // Either shape serves: the batch a package lands in, or its own combo row.
      const effortCombo = advertised.find((ref) => ref.split('&')[0].includes(effortBundle))
      check('effort: client bundle advertised in a combo', effortCombo !== undefined,
        `no advertised combo lists ${effortBundle}`)
      if (effortCombo !== undefined) {
        const served = await getJson(base, effortCombo.startsWith('/') ? effortCombo : `/${effortCombo}`)
        // The id of the slot registration the client half makes — a literal in
        // its own built bundle, so finding it proves the served bytes are this
        // package's code rather than a same-named empty module.
        const marker = 'dsh-app-effort-anchor'
        check('effort: served combo carries the effort slider code',
          served.status === 200 && served.text.includes(marker),
          `HTTP ${served.status}: ${String(served.text.length)} bytes, ${marker} ${served.text.includes(marker) ? 'present' : 'absent'}`)
      }
    }

    await probeMcpChain(base)
    await probeWebSearch(base)

    // Hooks bridge dynamic-mount chain: create a claude-code bridge pointing
    // at the fixture hooks.json → mounted → disable → delete.
    const HOOKS_FIXTURE = path.join(root, 'scripts', 'fixtures', 'hooks-claude-code.json')
    const HOOKS_ROUTE = '/api/plugins/dsh-app/plugin-hooks'
    const hookCreated = await postJson(base, `${HOOKS_ROUTE}/bridge/create`, {
      dialect: 'claude-code',
      enabled: true,
      configPath: HOOKS_FIXTURE,
    })
    check('hooks: create claude-code bridge', hookCreated.status === 200 && hookCreated.body?.ok === true,
      `HTTP ${hookCreated.status}: ${JSON.stringify(hookCreated.body).slice(0, 200)}`)
    if (hookCreated.status === 200) {
      const hookId = hookCreated.body?.value?.bridges?.find(b => b.configPath === HOOKS_FIXTURE)?.id
      check('hooks: bridge has an id', typeof hookId === 'string' && hookId !== '')
      // Hooks mount may take a moment (configPath read at load).
      let hookStatus = null
      const hookDeadline = Date.now() + 10_000
      while (Date.now() < hookDeadline) {
        const hookList = await getJson(base, `${HOOKS_ROUTE}/hooks`)
        const bridge = hookList.body?.value?.bridges?.find(b => b.id === hookId)
        hookStatus = bridge?.status ?? null
        if (hookStatus?.state === 'mounted' || hookStatus?.state === 'error') break
        await new Promise((resolve) => setTimeout(resolve, 1_000))
      }
      check('hooks: bridge mounted', hookStatus?.state === 'mounted', `final status: ${JSON.stringify(hookStatus)}`)
      // Disable + re-enable to exercise the update path.
      const hookView = (await getJson(base, `${HOOKS_ROUTE}/hooks`)).body?.value?.bridges?.find(b => b.id === hookId)
      const disabled = await postJson(base, `${HOOKS_ROUTE}/bridge/update`, { ...hookView, enabled: false })
      check('hooks: update disables the bridge', disabled.status === 200 && disabled.body?.ok === true,
        `HTTP ${disabled.status}`)
      await postJson(base, `${HOOKS_ROUTE}/bridge/delete`, { id: hookId })
      const hookAfter = await getJson(base, `${HOOKS_ROUTE}/hooks`)
      check('hooks: bridge gone after delete',
        !(hookAfter.body?.value?.bridges ?? []).some(b => b.id === hookId))

      // Inline-mode bridge: content authored in the UI, saved as a managed
      // file. This is the path that had the configContent-stripped-on-load
      // bug — verify the entry survives a fresh GET after create.
      const inlineCreated = await postJson(base, `${HOOKS_ROUTE}/bridge/create`, {
        dialect: 'claude-code',
        enabled: true,
        configSource: 'inline',
        configContent: JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo inline-hook-smoke' }] }] } }),
      })
      check('hooks: create inline bridge', inlineCreated.status === 200 && inlineCreated.body?.ok === true,
        `HTTP ${inlineCreated.status}: ${JSON.stringify(inlineCreated.body).slice(0, 200)}`)
      if (inlineCreated.status === 200) {
        // The critical assertion: the entry must survive a fresh GET (not
        // dropped as "invalid" by validateBridge on re-read).
        const inlineList = await getJson(base, `${HOOKS_ROUTE}/hooks`)
        const inlineBridge = inlineList.body?.value?.bridges?.find(b => b.configSource === 'inline')
        check('hooks: inline bridge survives re-read', inlineBridge !== undefined && inlineBridge.id !== undefined,
          `bridges: ${JSON.stringify(inlineList.body?.value?.bridges?.map(b => ({ id: b.id, source: b.configSource }))) ?? '[]'}`)
        if (inlineBridge !== undefined) {
          check('hooks: inline bridge has configContent', typeof inlineBridge.configContent === 'string' && inlineBridge.configContent !== '',
            `configContent: ${String(inlineBridge.configContent).slice(0, 80)}`)
          await postJson(base, `${HOOKS_ROUTE}/bridge/delete`, { id: inlineBridge.id })
        }
      }

      // Native-format bridge: DSH APP's own hook format, no kernel bridge
      // mounted — the native runtime registers typed interception handlers.
      const nativeCreated = await postJson(base, `${HOOKS_ROUTE}/bridge/create`, {
        dialect: 'native',
        enabled: true,
        configSource: 'inline',
        configContent: JSON.stringify({ rules: [{ name: 'smoke-block', on: 'pre-tool-use', matcher: 'read|Read', action: 'block', message: 'smoke native block' }] }),
      })
      check('hooks: create native bridge', nativeCreated.status === 200 && nativeCreated.body?.ok === true,
        `HTTP ${nativeCreated.status}: ${JSON.stringify(nativeCreated.body).slice(0, 200)}`)
      if (nativeCreated.status === 200) {
        const nativeList = await getJson(base, `${HOOKS_ROUTE}/hooks`)
        const nativeBridge = nativeList.body?.value?.bridges?.find(b => b.dialect === 'native')
        check('hooks: native bridge survives re-read', nativeBridge !== undefined && nativeBridge.id !== undefined)
        if (nativeBridge !== undefined) {
          check('hooks: native bridge mounted', nativeBridge.status?.state === 'mounted',
            `status: ${JSON.stringify(nativeBridge.status)}`)
          // Event-name contract, end to end through the real kernel: an unknown
          // interception event and an unsupported action-for-event must both
          // surface as an error status naming the offense — never mount, and
          // never fail the create call itself (rule validation lives in
          // native.sync, so create stores the entry and the status reports it).
          // The host half never sends prose: the offense arrives as a coded
          // HostText whose params name the rule, and the client owns the
          // sentence, so the assertion is the code plus those params.
          for (const [label, rules, match, wantCode, wantParams] of [
            ['unknown event', [{ name: 'smoke-bad-on', on: 'session-end', action: 'context', message: 'x' }], 'session-end', 'native.onInvalid', { name: 'smoke-bad-on' }],
            ['unsupported action', [{ name: 'smoke-bad-action', on: 'session-start', action: 'block', message: 'x' }], 'session-start', 'native.actionUnsupported', { name: 'smoke-bad-action', on: 'session-start', action: 'block' }],
          ]) {
            const badCreated = await postJson(base, `${HOOKS_ROUTE}/bridge/create`, {
              dialect: 'native',
              enabled: true,
              configSource: 'inline',
              configContent: JSON.stringify({ rules }),
            })
            check(`hooks: native accepts ${label} entry for validation`, badCreated.status === 200 && badCreated.body?.ok === true,
              `HTTP ${badCreated.status}: ${JSON.stringify(badCreated.body).slice(0, 200)}`)
            if (badCreated.status === 200) {
              const badList = await getJson(base, `${HOOKS_ROUTE}/hooks`)
              const badBridge = badList.body?.value?.bridges?.find(b => typeof b.configContent === 'string' && b.configContent.includes(match) && b.id !== nativeBridge.id)
              check(`hooks: native ${label} reports error status`, badBridge?.status?.state === 'error',
                `status: ${JSON.stringify(badBridge?.status)}`)
              // The error names the offense (event predicate / unsupported pair),
              // proving the rule was validated rather than silently dropped.
              const message = badBridge?.status?.message
              check(`hooks: native ${label} error names the offense`,
                message?.code === wantCode
                  && Object.entries(wantParams).every(([key, value]) => message?.params?.[key] === value),
                `message: ${JSON.stringify(message)}`)
              if (badBridge?.id !== undefined) await postJson(base, `${HOOKS_ROUTE}/bridge/delete`, { id: badBridge.id })
            }
          }
          await postJson(base, `${HOOKS_ROUTE}/bridge/delete`, { id: nativeBridge.id })
        }
      }
    }

    if (failures.length > 0) {
      console.error(`\nsmoke: ${String(failures.length)} check(s) failed`)
      process.exitCode = 1
    } else {
      console.log('\nsmoke: all checks passed')
    }
  } finally {
    stopChild(child)
    if (logFd !== undefined) closeSync(logFd)
    // Wait for the kill to land BEFORE removing the tree: a detached timer
    // would leak the temp dir whenever the process exits first (and the delete
    // fails EBUSY on Windows while the child still holds the log files open).
    await waitExit(child)
    // The home is NOT a plain tree: it holds the @dsh-app junction links built
    // above, pointing at the runtime (or the dev checkout). A sync recursive
    // delete follows a junction and would empty those plugin packages — exactly
    // the wipe this walker exists to prevent (scripts/lib/remove-tree.mjs).
    try { await removeTree(home) } catch { /* best effort */ }
    if (args.mode === 'tgz' && args.extracted !== undefined) {
      rmSync(path.dirname(args.extracted.dir), { recursive: true, force: true })
    }
  }
}

main().catch((error) => {
  console.error(`smoke: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
