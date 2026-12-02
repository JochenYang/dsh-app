/**
 * Shared boilerplate for the hand-run probes under `scripts/probe-*`.
 *
 * Twenty probes had grown the same scaffolding by copy: the PASS/FAIL counter,
 * the `--tgz`/`--kernel` parser, the free-port picker, the kernel-log tail, the
 * runtime-artifact resolver, and a handful of DOM stubs. This module holds only
 * the pieces that were VERBATIM identical (or differed in a parameter value
 * alone); a probe keeps every variant whose timeout, output shape or error text
 * differs, because those are behaviour, not noise.
 *
 * ## Loaded by both loaders
 *
 * The probes are a mix of CommonJS (`.cjs`) and ESM (`.mjs`). ESM probes import
 * this file; CJS probes `require()` it, which works because the Node the probes
 * run under (Electron 44 carries Node 24) supports `require()` of an ES module
 * with no top-level await. Nothing here may gain a top-level await, and nothing
 * here may import Electron: the probes own their `app` lifecycle.
 *
 * ## Reuse, not re-implementation
 *
 * `sleep` is re-exported from `cdp.mjs`, the artifact resolver from
 * `runtime-artifacts.mjs`, and the link-safe delete from `remove-tree.mjs`, so a
 * probe has one import for all of it. Those modules keep their own behaviour;
 * this one only re-exports.
 *
 * @module scripts/lib/probe-kit
 */

import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, promises as fsp, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'

import { sleep } from './cdp.mjs'
import { newestRuntimeTarball } from './runtime-artifacts.mjs'
import { removeTree } from './remove-tree.mjs'

const require = createRequire(import.meta.url)

export { sleep, newestRuntimeTarball, removeTree }

/**
 * Await `promise`, but fail by NAME when it takes longer than `ms`.
 *
 * A bare `executeJavaScript` against a renderer that stopped pumping waits for
 * ever; a probe has to fail with the observation it never got instead.
 *
 * @param {Promise<unknown>} promise - the operation to bound.
 * @param {number} ms - the deadline.
 * @param {string} label - what is being awaited, for the error.
 * @returns {Promise<unknown>} the promise's value.
 */
export function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => { setTimeout(() => reject(new Error(`timed out waiting for ${label}`)), ms) }),
  ])
}

/**
 * A `path.relative` that prints POSIX separators, bound to one repository root.
 *
 * @param {string} root - the repository root the output is relative to.
 * @returns {(absolute: string) => string} the formatter.
 */
export function relativeTo(root) {
  return (absolute) => path.relative(root, absolute).split(path.sep).join('/')
}

/**
 * The PASS/FAIL counter three probes shared.
 *
 * `check` prints immediately (a probe's output is read as it runs) and records
 * a failure with its detail for the final `RESULT` line. `passed` is a getter so
 * `runProbeMain` reads the count after the run, not a snapshot from destructuring.
 *
 * @returns {{check: (label: string, ok: boolean, detail?: string) => void, readonly passed: number, failures: string[]}}
 *   the counter.
 */
export function createChecker() {
  let passed = 0
  const failures = []
  const check = (label, ok, detail = '') => {
    const suffix = detail === '' ? '' : ` — ${detail}`
    if (ok) {
      passed += 1
      console.log(`  PASS: ${label}`)
      return
    }
    failures.push(`${label}${suffix}`)
    console.log(`  FAIL: ${label}${suffix}`)
  }
  return { check, get passed() { return passed }, failures }
}

/**
 * Print one titled observation block.
 *
 * @param {string} title - the section heading.
 * @param {unknown} value - a string printed as-is, anything else as JSON.
 */
export function section(title, value) {
  console.log(`\n=== ${title} ===`)
  console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 1))
}

/**
 * `--tgz <artifact>` / `--kernel <extracted runtime dir>`, nothing else.
 *
 * @param {string[]} argv - `process.argv.slice(2)`.
 * @returns {{tgz: string|undefined, kernel: string|undefined}} the parsed flags.
 */
export function parseArgs(argv) {
  const args = { tgz: undefined, kernel: undefined }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token !== '--tgz' && token !== '--kernel') {
      throw new Error(`unknown argument: ${token} (this probe takes --tgz <runtime.tgz> or --kernel <extracted runtime dir>)`)
    }
    const value = argv[index + 1]
    // The value is CONSUMED, not visited again: without the extra step the loop
    // reads `--tgz <path>` as the flag followed by an unknown argument.
    if (value === undefined || value.startsWith('--')) throw new Error(`${token} needs a value`)
    if (token === '--tgz') args.tgz = value
    else args.kernel = value
    index += 1
  }
  return args
}

/**
 * An unused loopback port, released before the caller binds it.
 * @returns {Promise<number>} the port number.
 */
export async function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolve(port))
    })
  })
}

/**
 * Wait for the kernel child to print its settled URL into its log.
 *
 * @param {string} logPath - the kernel log the child writes.
 * @param {number} timeoutMs - how long the boot may take.
 * @returns {Promise<string>} the URL as printed.
 */
export async function waitForSettledUrl(logPath, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (existsSync(logPath)) {
      const match = /(?:^|\s)dsh web:\s+(http:\/\/\S+)/m.exec(readFileSync(logPath, 'utf8'))
      if (match !== null) return match[1]
    }
    await sleep(500)
  }
  throw new Error(`kernel never printed its settled URL; see ${logPath}`)
}

/**
 * Refuse a directory that is not a runtime tree.
 *
 * @param {string} dir - the extracted runtime tree.
 * @param {string} source - what the caller named, for the error.
 */
export function assertRuntimeTree(dir, source) {
  const bin = path.join(dir, 'app', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
  const nodeBin = path.join(dir, 'node', process.platform === 'win32' ? 'node.exe' : 'node')
  if (!existsSync(bin) || !existsSync(nodeBin)) {
    throw new Error(`${source} is not a runtime tree: ${bin} and ${nodeBin} must both exist`)
  }
}

/**
 * The runtime tree the kernel child runs out of: an explicit `--kernel`
 * directory, an explicit `--tgz`, or the newest artifact under `runtime-dist/`.
 *
 * An extraction is keyed by its SOURCE: a tree unpacked from a different
 * artifact is discarded instead of reused, because otherwise `--tgz <today's
 * build>` would quietly test yesterday's unpack.
 *
 * @param {{tgz?: string, kernel?: string}} args - the parsed flags.
 * @param {object} layout - this probe's scratch layout.
 * @param {string} layout.root - the repository root.
 * @param {string} layout.marker - the file recording which artifact was unpacked.
 * @param {string} layout.runtimeDir - the extracted runtime tree.
 * @param {string} layout.rtRoot - the directory the tarball is unpacked into.
 * @param {string} layout.tarFailureNote - the probe's own parenthetical for a
 *   failed `tar`, kept per probe because the two probes word it differently.
 * @returns {Promise<{dir: string, source: string}>} the tree and its provenance.
 */
export async function resolveRuntime(args, { root, marker, runtimeDir, rtRoot, tarFailureNote }) {
  if (args.kernel !== undefined) {
    const dir = path.resolve(args.kernel)
    assertRuntimeTree(dir, `--kernel ${args.kernel}`)
    return { dir, source: `kernel:${dir}` }
  }
  const distDir = path.join(root, 'runtime-dist')
  let tarball
  if (args.tgz !== undefined) {
    tarball = path.resolve(args.tgz)
    if (!existsSync(tarball)) throw new Error(`--tgz ${args.tgz} does not exist`)
  } else {
    const names = readdirSync(distDir, { throwIfNoEntry: false }) ?? []
    const name = newestRuntimeTarball(names, process.platform, process.arch)
    if (name === null) {
      throw new Error(`no runtime artifact for ${process.platform}-${process.arch} in ${distDir} — build one: npm run runtime:build, or pass --kernel <dir>`)
    }
    tarball = path.join(distDir, name)
  }
  const source = `tgz:${path.basename(tarball)}`
  const extracted = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : null
  if (existsSync(runtimeDir) && extracted !== source) {
    console.log(`discarding      : the extraction under ${relativeTo(root)(rtRoot)} (from ${extracted ?? 'an unknown source'})`)
    await removeTree(rtRoot)
  }
  if (!existsSync(runtimeDir)) {
    mkdirSync(rtRoot, { recursive: true })
    console.log(`extracting      : ${path.basename(tarball)}`)
    const slashes = (value) => value.replace(/\\/gu, '/')
    // windowsHide: a probe runs under Electron on the user's desktop, and a bare
    // console child pops a terminal onto it (root AGENTS.md §4).
    const result = spawnSync('tar', ['--force-local', '-xzf', slashes(tarball), '-C', slashes(rtRoot)], { stdio: 'inherit', windowsHide: true })
    if (result.status !== 0) {
      throw new Error(`tar failed with status ${String(result.status)} (${tarFailureNote})`)
    }
    writeFileSync(marker, `${source}\n`)
  }
  assertRuntimeTree(runtimeDir, path.basename(tarball))
  return { dir: runtimeDir, source }
}

/**
 * The kernel's own log, redacted, split into lines and failure signals.
 *
 * @param {string} logPath - the kernel log the child writes.
 * @returns {{all: string[], suspicious: string[]}} every non-empty line and the
 *   ones that look like a failure.
 */
export function readKernelLog(logPath) {
  if (!existsSync(logPath)) return { all: [], suspicious: [] }
  const text = readFileSync(logPath, 'utf8').replace(/token=[^\s&]*/gu, 'token=<redacted>')
  const all = text.split(/\r?\n/).filter((line) => line.trim() !== '')
  return { all, suspicious: all.filter((line) => /did not activate|failedToLoadPlugins|not found|ERR_MODULE|failed/.test(line)) }
}

/**
 * Record every `error` and `unhandledrejection` the page raises, once per load.
 *
 * Installed after `loadURL` resolves; a reload replaces the window and therefore
 * needs its own collector.
 */
export const INSTALL_ERROR_COLLECTOR = `(function () {
  if (window.__probeErrors !== undefined) return 'already installed'
  var errors = []
  window.__probeErrors = errors
  window.addEventListener('error', function (event) {
    errors.push('error: ' + (event.message || String(event.error)))
  })
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason
    errors.push('unhandledrejection: ' + (reason && reason.message ? reason.message : String(reason)))
  })
  return 'installed'
})()`

/** The collector's contents, or the fact that no load installed one. */
export const READ_ERRORS = `(function () {
  if (window.__probeErrors === undefined) return { collectorMissing: true }
  return { collectorMissing: false, count: window.__probeErrors.length, errors: window.__probeErrors.slice() }
})()`

/**
 * Arm a dismisser for the kernel's first-run welcome dialog (预览版说明).
 *
 * The dialog mounts a few seconds AFTER boot and puts the page behind it
 * `inert`, so every `focus()` and every `insertText` silently does nothing while
 * it is up. A fixed sleep races it, so the probe installs a MutationObserver
 * instead and clicks the dialog the moment it appears; the observer disconnects
 * after one success. The matcher is deliberately narrow — an `h1`/`h2`/`h3`
 * whose text is exactly 预览版说明, and the first button in its nearest ancestor
 * that has one — so no other surface can be clicked by accident.
 */
export const ARM_WELCOME_DISMISSER = `(function () {
  if (window.__probeDismissWelcome !== undefined) return 'already armed'
  window.__probeWelcomeDismissals = []
  window.__probeDismissWelcome = function () {
    var headings = Array.prototype.slice.call(document.querySelectorAll('h1, h2, h3'))
    var heading = headings.filter(function (h) { return (h.textContent || '').trim() === '预览版说明' })[0]
    if (heading === undefined) return null
    var button = null
    for (var node = heading; node !== null && node !== document.body; node = node.parentElement) {
      var candidate = node.querySelector('button')
      if (candidate !== null) { button = candidate; break }
    }
    if (button === null) return null
    window.__probeWelcomeDismissals.push((button.textContent || '').trim())
    button.click()
    return (button.textContent || '').trim()
  }
  var observer = new MutationObserver(function () {
    if (window.__probeDismissWelcome() !== null) observer.disconnect()
  })
  observer.observe(document.body, { childList: true, subtree: true })
  if (window.__probeDismissWelcome() !== null) observer.disconnect()
  return 'armed'
})()`

/**
 * Run a probe and exit with the verdict its `RESULT` line reports.
 *
 * A crash must never exit 0, and a run that asserted nothing is not a clean run:
 * the exit code keys on both, not only on the failure list.
 *
 * @param {{exit: (code: number) => void}} app - Electron's `app`.
 * @param {() => Promise<void>} run - the probe body.
 * @param {ReturnType<typeof createChecker>} reporter - the shared counter.
 */
export async function runProbeMain(app, run, reporter) {
  let fatal = null
  try {
    await run()
  } catch (error) {
    fatal = error
    console.error('')
    console.error(fatal.stack || fatal.message || String(fatal))
  }
  console.log('')
  if (fatal !== null) {
    console.log(`RESULT: FAIL (crashed before the last assertion: ${fatal.message})`)
  } else if (reporter.passed === 0 && reporter.failures.length === 0) {
    // A run that asserted nothing is not a clean run: the exit code keys on
    // failures, so without this branch an empty run would print PASS and exit 0.
    console.log('RESULT: FAIL (0 checks ran)')
  } else if (reporter.failures.length === 0) {
    console.log(`RESULT: PASS (${String(reporter.passed)} checks)`)
  } else {
    console.log(`RESULT: FAIL (${String(reporter.passed)} passed, ${String(reporter.failures.length)} failed)\n- ${reporter.failures.join('\n- ')}`)
  }
  app.exit(fatal !== null || reporter.failures.length > 0 || reporter.passed === 0 ? 1 : 0)
}

/**
 * The `PASS`/`FAIL` line recorder the CDP probes shared.
 *
 * @returns {{lines: string[], record: (name: string, ok: boolean, detail?: string) => void}}
 *   the recorded lines and the recorder that fills them.
 */
export function createLineRecorder() {
  const lines = []
  const record = (name, ok, detail) => {
    const line = `${ok ? 'PASS' : 'FAIL'} ${name}${detail === undefined ? '' : ` — ${detail}`}`
    lines.push(line)
    console.log(line)
  }
  return { lines, record }
}

/**
 * Print the verdict for a line recorder's run.
 *
 * @param {string[]} lines - the recorded `PASS`/`FAIL` lines.
 * @returns {number} the process exit code.
 */
export function finishLineProbe(lines) {
  const failed = lines.filter((line) => line.startsWith('FAIL'))
  console.log(`\nRESULT: ${failed.length === 0 ? 'PASS' : 'FAIL'} (${String(lines.length)} checks, ${String(failed.length)} failed)`)
  return failed.length === 0 ? 0 : 1
}

/**
 * The deferred `PASS`/`FAIL` recorder the two stylesheet probes shared.
 *
 * Unlike {@link createLineRecorder} this one only collects: the probe prints the
 * lines together after the measurements, so a verdict reads next to its block.
 *
 * @returns {{lines: string[], record: (name: string, ok: boolean, detail?: string) => void}}
 *   the recorded lines and the recorder that fills them.
 */
export function createDeferredRecorder() {
  const lines = []
  const record = (name, ok, detail = '') => {
    lines.push(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : ` — ${detail}`}`)
  }
  return { lines, record }
}

/**
 * The structured-result recorder the two prompt probes shared.
 *
 * @returns {{results: {id: string, ok: boolean, detail: string}[], record: (id: string, ok: boolean, detail: string) => void}}
 *   the recorded results and the recorder that fills them.
 */
export function createResultRecorder() {
  const results = []
  const record = (id, ok, detail) => {
    results.push({ id, ok, detail })
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${detail}`)
  }
  return { results, record }
}

/**
 * Print the verdict for a structured-result run, exiting 1 on any failure.
 *
 * @param {{id: string, ok: boolean, detail: string}[]} results - the recorded results.
 * @param {string} message - the success sentence, which names what was proven.
 */
export function finishResultProbe(results, message) {
  const failed = results.filter((r) => !r.ok)
  console.log('')
  console.log(`probe: ${results.length - failed.length}/${results.length} checks passed`)
  if (failed.length > 0) {
    console.log('failures:')
    for (const item of failed) console.log(`  ${item.id}: ${item.detail}`)
    process.exit(1)
  }
  console.log(`probe: ${message}`)
}

/**
 * The value after `name` in an argument list, or `fallback`.
 *
 * @param {string[]} args - the argument list (`process.argv.slice(2)`).
 * @param {string} name - the flag name, e.g. `--cdp`.
 * @param {unknown} fallback - returned when the flag is absent.
 * @returns {unknown} the flag's value or the fallback.
 */
export function argOf(args, name, fallback) {
  return args.includes(name) ? args[args.indexOf(name) + 1] : fallback
}

/**
 * The value after `flag` on the command line, or undefined.
 * @param {string} flag - the flag name, e.g. `--kernel`.
 * @returns {string|undefined} its value.
 */
export function argValue(flag) {
  const i = process.argv.indexOf(flag)
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : undefined
}

/**
 * The shell's active installed kernel tree.
 * @returns {string|undefined} `<userData>/kernel/<active>/app/node_modules`, or
 *   undefined when no kernel is installed.
 */
export function installedKernelRoot() {
  const appData = process.env.APPDATA ?? path.join(os.homedir(), 'AppData', 'Roaming')
  const kernelDir = path.join(appData, 'DSH APP', 'kernel')
  const currentFile = path.join(kernelDir, 'current.json')
  if (!existsSync(currentFile)) return undefined
  const current = JSON.parse(readFileSync(currentFile, 'utf8'))
  if (typeof current.active !== 'string') return undefined
  return path.join(kernelDir, current.active, 'app', 'node_modules')
}

/**
 * Evaluate a plugin's real stylesheet through its own `adoptStyles`.
 *
 * The module builds its CSS at evaluation time and exposes only `adoptStyles`,
 * so the probe reproduces the DOM surface that function touches and keeps
 * whatever it writes — the same seam the unit suites use. The bundle is built
 * with the repository's own esbuild, loaded lazily so a probe that never needs
 * a stylesheet does not pay for it.
 *
 * @param {object} options - what to evaluate.
 * @param {string} options.entry - the `styles.ts` under test.
 * @param {string} options.prefix - the `mkdtemp` prefix (probe-specific, so a
 *   stray directory is attributable).
 * @returns {Promise<string>} the stylesheet text.
 */
export async function evaluatedStylesheet({ entry, prefix }) {
  const outdir = mkdtempSync(path.join(os.tmpdir(), prefix))
  const outfile = path.join(outdir, 'styles.cjs')
  const { buildSync } = require('esbuild')
  buildSync({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile,
    logLevel: 'error',
  })
  const captured = []
  const appended = new Map()
  const previous = globalThis.document
  globalThis.document = {
    getElementById: id => appended.get(id) ?? null,
    createElement: () => {
      const element = { id: '' }
      Object.defineProperty(element, 'textContent', { set(value) { captured.push(value) } })
      return element
    },
    head: { append: element => appended.set(element.id, element) },
  }
  try {
    delete require.cache[outfile]
    require(outfile).adoptStyles()
  } finally {
    globalThis.document = previous
    // The async form: the repo's recursive-delete guard measures it as safe around
    // links, and its sync twin has followed a junction and emptied a tree.
    await fsp.rm(outdir, { recursive: true, force: true })
  }
  return captured.join('\n')
}

/**
 * Print a stylesheet probe's lines and exit with its verdict.
 *
 * @param {{exit: (code: number) => void}} app - Electron's `app`.
 * @param {{destroy: () => void}} win - the probe's window.
 * @param {string[]} lines - the recorded lines.
 * @param {string} heading - the output heading.
 */
export function finishStyleProbe(app, win, lines, heading) {
  console.log(`\n--- ${heading} ---`)
  for (const line of lines) console.log(line)
  const failed = lines.filter(line => line.startsWith('FAIL')).length
  console.log(`\nRESULT: ${failed === 0 ? 'PASS' : 'FAIL'} (${lines.length - failed}/${lines.length})`)
  win.destroy()
  app.exit(failed === 0 ? 0 : 1)
}

/**
 * The DOM stub's `style` object: assigning `cssText` parses into `style.<prop>`.
 * @returns {Record<string, string>} the stub style.
 */
export function makeStyle() {
  const s = {}
  Object.defineProperty(s, 'cssText', {
    set(v) {
      for (const k of Object.keys(s)) delete s[k]
      for (const part of String(v).split(';')) {
        const idx = part.indexOf(':')
        if (idx > 0) {
          const key = part.slice(0, idx).trim()
          const val = part.slice(idx + 1).trim()
          if (key) s[key] = val
        }
      }
    },
    get() { return '' },
  })
  return s
}
