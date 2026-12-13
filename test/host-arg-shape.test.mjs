// The host child's argv shape and transport: which positional arguments a given
// @deepseek-ai/dsh-desktop-host line takes, how the shell reaches its web
// surface, and what happens when the shell cannot tell. The two shapes are the
// ends of the range this shell ships against — 0.1.5-rc.2 takes the profile
// directory alone, 0.1.6-alpha.1 takes the runtime tree as well — so a wrong
// guess is a hard boot failure ("unsupported internal option"), and the
// refused-then-retried fallback is what keeps an unmapped version from being a
// dead app. The transport moved between 0.1.6-alpha.1 and -alpha.2, from the
// framed byte pipes to the child's own authenticated URL.
//
// The fallback is exercised against a fake host that enforces the old line's
// contract and refuses the new shape the way the real one does, because no
// single real runtime can prove both sides of the discovery. The web transport
// is exercised against a fake host that binds a real loopback listener, so the
// exchange, the forward and the index rendering all run for real.
// Run after the build: node --test test/   (or: npm test)
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { scratchDir } from './scratch.mjs'

const require = createRequire(import.meta.url)
const { EventLog } = require('../dist/main/event-log.js')
const {
  DshHost,
  desktopHostDir,
  desktopHostEntry,
  hostArgShape,
  hostExitError,
  hostPackageVersion,
  hostProfileAnchor,
  hostStartFailureDetail,
  hostTransport,
} = require('../dist/main/desktop-host.js')

/**
 * Fake host child: enforces the argv contract it is told to have, reports ready
 * over the IPC channel, and answers `GET /index.html` over the byte pipes. A
 * shape it does not accept is refused exactly as the real hosts refuse it —
 * a `fatal` event naming the argument, then a non-zero exit.
 */
const FAKE_HOST = `
const fs = require('node:fs')
const argv = process.argv.slice(2)
const flag = argv[argv.length - 1] === '--allow-linked-profile'
const positional = flag ? argv.slice(0, -1) : argv
const expected = process.env.FAKE_HOST_CONTRACT === 'runtime-and-project' ? 2 : 1
if (process.env.FAKE_HOST_CONTRACT === 'fail-with-stderr') {
  process.stderr.write('node ' + __filename + ' --profile dsh-app --transport web\\n')
  process.stderr.write('[deepseek-account] request { path: "/api/account/status", method: "GET" }\\n')
  setTimeout(() => { process.exit(1) }, 10)
} else if (process.env.FAKE_HOST_CONTRACT === 'fail-other') {
  process.send({ type: 'fatal', message: 'dsh desktop: composition did not provide connection, typertGateway, and clientModules' })
  setTimeout(() => { process.exit(1) }, 10)
} else if (positional.length !== expected) {
  process.send({ type: 'fatal', message: 'dsh desktop: unsupported internal option ' + JSON.stringify(positional[1] || '') })
  setTimeout(() => { process.exit(1) }, 10)
} else {
  const response = fs.createWriteStream('', { fd: 4, autoClose: false })
  const request = fs.createReadStream('', { fd: 3, autoClose: false })
  let pending = Buffer.alloc(0)
  const frame = (type, streamId, payload) => {
    const value = Buffer.allocUnsafe(13 + payload.byteLength)
    value.writeUInt32BE(0x44534833, 0)
    value.writeUInt8(type, 4)
    value.writeUInt32BE(streamId, 5)
    value.writeUInt32BE(payload.byteLength, 9)
    payload.copy(value, 13)
    response.write(value)
  }
  request.on('data', (chunk) => {
    pending = Buffer.concat([pending, chunk])
    while (pending.byteLength >= 13 && pending.byteLength >= 13 + pending.readUInt32BE(9)) {
      const type = pending.readUInt8(4)
      const streamId = pending.readUInt32BE(5)
      const length = pending.readUInt32BE(9)
      const payload = pending.subarray(13, 13 + length)
      pending = pending.subarray(13 + length)
      if (type !== 1) continue
      const url = new URL(JSON.parse(payload.toString('utf8')).url)
      const body = Buffer.from('<!doctype html><title>fake ' + url.pathname + '</title>')
      frame(1, streamId, Buffer.from(JSON.stringify({ status: url.pathname === '/index.html' ? 200 : 404, headers: [['content-type', 'text/html']], hasBody: true })))
      frame(2, streamId, body)
      frame(3, streamId, Buffer.alloc(0))
    }
  })
  process.on('message', (message) => { if (message && message.type === 'shutdown') process.exit(0) })
  process.send({ type: 'ready', protocolVersion: 3, dshVersion: 'fake' })
}
`

/**
 * Fake host child of the WEB transport line (0.1.6-alpha.2 and later): it takes
 * the fixed positional contract, announces `starting`, waits for the parent's
 * `desktop-auth` secret (the 0.2.3-alpha.1 credential contract), binds its own
 * loopback listener and serves one index document only to a request carrying
 * that secret as its cookie — which is what the shell's credential path and
 * forward path are exercised against. A contract it does not get is refused
 * exactly as the real host refuses it.
 */
const FAKE_WEB_HOST = `
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const argv = process.argv.slice(2)
const problems = []
if (!process.execArgv.includes('--expose-internals')) problems.push('missing --expose-internals')
// The 0.1.7 contract: runtime tree, profile, primary-runtime — then, and only
// then, the package-manager pair (the pnpm script and the Node directory that
// runs it). The slot this line dropped used to be the profile-resolution mode,
// and the slot after that is the package-manager script, so a shell still
// sending a mode is handing the child a package manager it never chose.
if (argv.length !== 3 && argv.length !== 5) problems.push('positional count ' + String(argv.length))
if (argv.length === 5) {
  if (!String(argv[3] || '').endsWith('pnpm.mjs')) problems.push('package manager script ' + JSON.stringify(argv[3] || ''))
  if (!fs.existsSync(path.join(String(argv[4] || ''), 'node.exe')) && !fs.existsSync(path.join(String(argv[4] || ''), 'node'))) {
    problems.push('package manager node dir ' + JSON.stringify(argv[4] || ''))
  }
}
if (process.env.FAKE_WEB_CONTRACT === 'refuse') problems.push('unsupported internal option ' + JSON.stringify(argv[1] || ''))
// 0.2.2-rc.2's host writes this argument into its own DSH_PRIMARY_RUNTIME and
// reads runtime.json out of it; the office skills it used to derive from the
// same argument's parent now come from the kernel package's own assets. So the
// only thing this fixture still enforces is the shape the shell owns: a path
// ending in the fixed leaf, whether or not anything exists under it.
if (argv[2] !== undefined && path.basename(String(argv[2])) !== 'primary-runtime') {
  problems.push('primary-runtime argument is not the fixed leaf: ' + JSON.stringify(argv[2]))
}
if (process.env.FAKE_WEB_CONTRACT === 'die') {
  // A web child that dies before it reports ready, with its own words on stderr.
  // The web transport has no frame pipes, so nothing else can produce the
  // rejection: this is exactly the shape a real 0.1.6-alpha.2+ host leaves when
  // it cannot compose, and the one the shell's own stderr tail rides out on.
  process.stderr.write('node ' + __filename + ' --profile dsh-app --transport web\\n')
  process.stderr.write('[deepseek-account] request { path: "/api/account/status", method: "GET" }\\n')
  setTimeout(() => { process.exit(1) }, 10)
} else if (problems.length > 0) {
  process.send({ type: 'fatal', message: 'dsh desktop: ' + problems.join('; ') })
  setTimeout(() => { process.exit(1) }, 10)
} else {
  // The child's own PATH, written where the test can read it: the shell puts the
  // bundled package manager's shim in front of it, and the kernel's CLI path
  // resolves pnpm by NAME through exactly this variable.
  fs.writeFileSync(path.join(process.cwd(), '.fake-web-path.txt'), process.env.PATH || '')
  // The 0.2.3-alpha.1 credential contract: announce \`starting\`, wait for the
  // parent's \`desktop-auth\` secret, then serve. The secret IS the session
  // cookie, so the server refuses a request that does not carry it — which is
  // what proves the shell used the credential it was handed. The format check
  // is the real receiver's own (32 bytes base64url, 43 characters).
  let secret = null
  // The PREVIOUS line's credential (0.2.2 and earlier): no \`starting\`, a
  // one-shot token in the reported URL, traded for a cookie. The shell keeps
  // that path so a kernel rolled back one line still boots, and this switch is
  // what exercises it.
  const legacy = process.env.FAKE_WEB_CREDENTIAL === 'legacy'
  const injections = () => process.env.FAKE_WEB_INJECTIONS === 'missing'
    ? undefined
    : [{ kind: 'global', name: '__DSH_BOOT__', value: { entries: [] } }]
  const server = http.createServer((request, response) => {
    const cookie = String(request.headers.cookie || '')
    const url = new URL(request.url, 'http://x')
    if (legacy && url.pathname === '/' && url.searchParams.has('token')) {
      response.writeHead(303, { 'set-cookie': 'dsh-auth-legacy=fake-session; Path=/; HttpOnly', location: '/' })
      response.end()
      return
    }
    const carries = (secret !== null && cookie.split(';').some((part) => part.trim() === 'dsh-desktop-session=' + secret))
      || (legacy && cookie.split(';').some((part) => part.trim() === 'dsh-auth-legacy=fake-session'))
    if (!carries) {
      response.writeHead(401, { 'content-type': 'text/plain' })
      response.end('unauthorized')
      return
    }
    if (url.pathname === '/index.html') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end('<html><head></head><body>fake web index</body></html>')
      return
    }
    response.writeHead(404)
    response.end()
  })
  process.on('message', (message) => {
    if (message && message.type === 'shutdown') { server.close(); process.exit(0) }
    if (message && message.type === 'desktop-auth') {
      if (typeof message.secret !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(message.secret)) {
        process.send({ type: 'fatal', message: 'Desktop authentication message is invalid' })
        setTimeout(() => { process.exit(1) }, 10)
        return
      }
      secret = message.secret
      fs.writeFileSync(path.join(process.cwd(), '.fake-web-secret.txt'), secret)
      server.listen(0, '127.0.0.1', () => {
        process.send({
          type: 'ready',
          // No token: the credential arrived over the private IPC channel, and
          // this is exactly the URL the real host reports on this line.
          url: 'http://127.0.0.1:' + String(server.address().port) + '/',
          injections: injections(),
        })
      })
      return
    }
    // The two task questions the shell now asks before it replaces the app (see
    // DshHost.inspectQuit / askHostTasks). Answered here the way the real host
    // answers them, so the shell's own exchange is exercised end to end rather
    // than against a stub of our own making: FAKE_WEB_TASKS picks the verdict,
    // and an absent env var leaves the request unanswered — which is how the
    // "the host never answers" path gets tested.
    if (message && message.type === 'quit-inspection' && process.env.FAKE_WEB_TASKS !== 'silent') {
      // 'no-quit-inspection' models a host older than 0.1.7-rc.2: it IGNORES the
      // tag rather than refusing it, so the shell must fall back on its own.
      if (process.env.FAKE_WEB_TASKS !== 'no-quit-inspection') {
        process.send({ type: 'quit-inspection', requestId: message.requestId,
          activeTasks: process.env.FAKE_WEB_TASKS === 'busy', scheduledTasks: false })
      }
    }
    if (message && message.type === 'update-tasks' && process.env.FAKE_WEB_TASKS !== 'silent') {
      process.send({ type: 'update-tasks', requestId: message.requestId,
        active: process.env.FAKE_WEB_TASKS === 'busy' })
    }
  })
  if (legacy) {
    // The previous line's report: a token-bearing URL, no credential wait.
    server.listen(0, '127.0.0.1', () => {
      process.send({
        type: 'ready',
        url: 'http://127.0.0.1:' + String(server.address().port) + '/?token=legacy-one-shot',
        injections: injections(),
      })
    })
  } else {
    process.send({ type: 'starting', runId: 'fake-run' })
  }
}
`

/** A runtime tree whose host package reports `version` and enforces `contract`. */
function fakeRuntime(version, contract) {
  const root = scratchDir('dsh-arg-shape-')
  const dir = desktopHostDir(root)
  mkdirSync(path.join(dir, 'lib'), { recursive: true })
  writeFileSync(path.join(dir, 'package.json'), `${JSON.stringify({ name: '@deepseek-ai/dsh-desktop-host', version })}\n`)
  writeFileSync(path.join(dir, 'lib', 'index.js'), FAKE_HOST)
  return { root, contract, projectDir: scratchDir('dsh-arg-shape-profile-') }
}

/**
 * A runtime tree whose host speaks the web transport, plus the shell data
 * directory the primary-runtime leaf is answered under.
 */
function fakeWebRuntime(version, contract = 'accept', env = {}) {
  const runtime = fakeRuntime(version, undefined)
  writeFileSync(path.join(desktopHostDir(runtime.root), 'lib', 'index.js'), FAKE_WEB_HOST)
  return {
    ...runtime,
    dataDir: scratchDir('dsh-web-data-'),
    env: { FAKE_WEB_CONTRACT: contract, ...env },
  }
}

/** Start a fake host through the real transport, collecting its log lines. */
async function start(runtime, logs = [], options = {}) {
  const host = new DshHost({
    executable: process.execPath,
    entry: desktopHostEntry(runtime.root),
    runtimeDir: runtime.root,
    projectDir: runtime.projectDir,
    env: { ...process.env, FAKE_HOST_CONTRACT: runtime.contract, ...runtime.env },
    onLog: (line) => { logs.push(line) },
    ...options,
  })
  await host.start()
  return { host, logs, shapes: () => shapes(logs) }
}

/** The start's inputs for a web runtime. */
function webStartOptions(runtime) {
  return {
    userDataDir: runtime.dataDir,
    allowLinkedProfile: true,
    // What index.ts names for an installed runtime tree: the host is handed the
    // tree's `app/` directory as `runtimeDir`, and the bundled pnpm sits at the
    // tree's root.
    pnpmTree: runtime.root,
  }
}

/** Absolute path of a shell's data directory, read off a start's argv. */
function dataDirOf(runtime) {
  return path.join(runtime.dataDir, 'dsh-app-office')
}

/**
 * A web runtime that CARRIES the bundled package manager: `pnpm/bin/pnpm.mjs`
 * and the Node directory beside the tree, the two things the shell hands the
 * child in its last argument slots.
 */
function withBundledPnpm(runtime) {
  const bin = path.join(runtime.root, 'pnpm', 'bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(path.join(bin, 'pnpm.mjs'), '#!/usr/bin/env node\nconsole.log("fake pnpm")\n')
  writeFileSync(path.join(bin, 'pnpm.cmd'), '@echo off\r\necho fake pnpm\r\n')
  mkdirSync(path.join(runtime.root, 'node'), { recursive: true })
  writeFileSync(path.join(runtime.root, 'node', process.platform === 'win32' ? 'node.exe' : 'node'), 'fake node\n')
  return runtime
}

/** The PATH the child was spawned with, as the fake host recorded it. */
function childPath(runtime) {
  return readFileSync(path.join(runtime.projectDir, '.fake-web-path.txt'), 'utf8')
}

/**
 * Canonical long-form path for comparisons.
 *
 * `realpathSync` on a Windows junction hands back the 8.3 SHORT form
 * (`ADMINI~1`) of a long target, so a plain realpath comparison between a link
 * and the directory it points at fails on a machine with short names enabled.
 * `.native` resolves the same link to the long form both sides agree on.
 */
function canonical(target) {
  return realpathSync.native(target)
}

/** One shell log line, by the prefix that names it. */
function line(logs, prefix) {
  const found = logs.find((entry) => entry.startsWith(prefix))
  assert.ok(found !== undefined, `the shell must log "${prefix}" (got ${JSON.stringify(logs)})`)
  return found
}

/** The shell's own lines saying which argv shape it used, in order. */
function shapes(logs) {
  return logs.filter((line) => line.startsWith('dsh host: argv shape'))
}

test('the shape follows the host package version', () => {
  assert.equal(hostArgShape('0.1.5-rc.2'), 'project-only')
  assert.equal(hostArgShape('0.1.5'), 'project-only')
  assert.equal(hostArgShape('0.1.4'), 'project-only')
  assert.equal(hostArgShape('0.1.6-alpha.1'), 'runtime-and-project')
  assert.equal(hostArgShape('0.1.7'), 'runtime-and-project')
  assert.equal(hostArgShape('0.2.0'), 'runtime-and-project')
  assert.equal(hostArgShape('1.0.0'), 'runtime-and-project')
  assert.equal(hostArgShape('local'), undefined)
  assert.equal(hostArgShape(undefined), undefined)
})

test('the profile anchor follows the same boundary as the shape', () => {
  // The release that moved the runtime slot into argv also moved where the host
  // resolves the profile's kernel packages from, so one version answers both.
  assert.equal(hostProfileAnchor('0.1.5-rc.2'), 'profile')
  assert.equal(hostProfileAnchor('0.1.5'), 'profile')
  assert.equal(hostProfileAnchor('0.1.4'), 'profile')
  assert.equal(hostProfileAnchor('0.1.6-alpha.1'), 'runtime')
  assert.equal(hostProfileAnchor('1.0.0'), 'runtime')
  assert.equal(hostProfileAnchor('local'), undefined)
  assert.equal(hostProfileAnchor(undefined), undefined)
})

test('the version comes from the runtime tree, or from the app directory itself', () => {
  const installed = fakeRuntime('0.1.5-rc.2', 'project-only')
  assert.equal(hostPackageVersion(installed.root), '0.1.5-rc.2')
  // A dev checkout hands over the app directory as the runtime: its own
  // manifest answers, but only when it really is the host package.
  assert.equal(hostPackageVersion(path.join(installed.root, 'node_modules', '@deepseek-ai', 'dsh-desktop-host')), '0.1.5-rc.2')
  assert.equal(hostPackageVersion(path.dirname(installed.root)), undefined)
})

test('the transport follows the host package version at its own boundary', () => {
  // The move happened inside the 0.1.6 alpha line, so a prerelease is what
  // decides — not the patch level the argv shape moved at.
  assert.equal(hostTransport('0.1.5-rc.2'), 'frames')
  assert.equal(hostTransport('0.1.6-alpha.1'), 'frames')
  assert.equal(hostTransport('0.1.6-alpha.2'), 'web')
  assert.equal(hostTransport('0.1.6'), 'web')
  assert.equal(hostTransport('0.1.7'), 'web')
  assert.equal(hostTransport('1.0.0'), 'web')
  // A loose parse still answers a `v` prefix, and an unreadable version is not
  // a guess: the caller then keeps today's frames contract.
  assert.equal(hostTransport('v0.1.6-alpha.2'), 'web')
  assert.equal(hostTransport('local'), undefined)
  assert.equal(hostTransport(undefined), undefined)
})

test('a mapped version boots the shape it takes', async () => {
  const old = fakeRuntime('0.1.5-rc.2', 'project-only')
  const oldRun = await start(old)
  assert.equal(oldRun.shapes().length, 1)
  assert.match(oldRun.shapes()[0], /argv shape project-only \(host package 0\.1\.5-rc\.2\)/)
  assert.equal(oldRun.host.dshVersion, 'fake')
  const oldResponse = await oldRun.host.fetch(new Request('http://dsh-app.local/index.html'))
  assert.equal(oldResponse.status, 200)
  assert.match(await oldResponse.text(), /doctype html/u)
  await oldRun.host.stop()

  const current = fakeRuntime('0.1.6-alpha.1', 'runtime-and-project')
  const currentRun = await start(current)
  assert.equal(currentRun.shapes().length, 1)
  assert.match(currentRun.shapes()[0], /argv shape runtime-and-project \(host package 0\.1\.6-alpha\.1\)/)
  assert.equal((await currentRun.host.fetch(new Request('http://dsh-app.local/index.html'))).status, 200)
  await currentRun.host.stop()
})

test('an unmapped version is discovered by the refusal, once', async () => {
  const runtime = fakeRuntime('local', 'project-only')
  const run = await start(runtime)
  const shapes = run.shapes()
  assert.equal(shapes.length, 2)
  assert.match(shapes[0], /argv shape runtime-and-project \(host package version local unmapped/u)
  assert.match(shapes[1], /argv shape project-only \(fallback: the host refused runtime-and-project — .*unsupported internal option/u)
  // The retry must leave the transport whole: a request still round-trips.
  const response = await run.host.fetch(new Request('http://dsh-app.local/index.html'))
  assert.equal(response.status, 200)
  assert.match(await response.text(), /doctype html/u)
  await run.host.stop()
})

test('an unmapped version that takes the current shape never retries', async () => {
  const runtime = fakeRuntime('local', 'runtime-and-project')
  const run = await start(runtime)
  assert.equal(run.shapes().length, 1)
  assert.match(run.shapes()[0], /argv shape runtime-and-project \(host package version local unmapped/u)
  assert.equal((await run.host.fetch(new Request('http://dsh-app.local/index.html'))).status, 200)
  await run.host.stop()
})

test('an unreadable version starts on the current shape and falls back', async () => {
  // A manifest that parses but carries no usable version...
  const versionless = fakeRuntime('0.1.5-rc.2', 'project-only')
  writeFileSync(path.join(desktopHostDir(versionless.root), 'package.json'), `${JSON.stringify({ name: '@deepseek-ai/dsh-desktop-host', version: 42 })}\n`)
  const run = await start(versionless)
  const shapeLines = run.shapes()
  assert.equal(shapeLines.length, 2)
  assert.match(shapeLines[0], /argv shape runtime-and-project \(host package version unreadable/u)
  assert.match(shapeLines[1], /fallback/u)
  assert.equal((await run.host.fetch(new Request('http://dsh-app.local/index.html'))).status, 200)
  await run.host.stop()

  // ...and one that is not there at all (a checkout root that never installed it).
  const manifestless = fakeRuntime('0.1.5-rc.2', 'project-only')
  rmSync(path.join(desktopHostDir(manifestless.root), 'package.json'))
  const second = await start(manifestless)
  assert.equal(second.shapes().length, 2)
  assert.equal((await second.host.fetch(new Request('http://dsh-app.local/index.html'))).status, 200)
  await second.host.stop()
})

test('a failure that is not about the shape is reported, never retried', async () => {
  // A mapped version never retries, whatever the child says.
  const mappedLogs = []
  const mapped = fakeRuntime('0.1.5-rc.2', 'fail-other')
  await assert.rejects(start(mapped, mappedLogs), /composition did not provide connection/u)
  assert.equal(shapes(mappedLogs).length, 1)

  // An unmapped version retries only on the shape refusal itself: a real boot
  // failure must surface on the first attempt instead of being started twice.
  const unmappedLogs = []
  const unmapped = fakeRuntime('local', 'fail-other')
  await assert.rejects(start(unmapped, unmappedLogs), /composition did not provide connection/u)
  assert.equal(shapes(unmappedLogs).length, 1)
})

test('a host that dies before ready never hands its stderr to the event detail', async () => {
  // The path that carries the child's own words: a WEB child, whose transport
  // has no frame pipes, so nothing else can produce the rejection — the exit is
  // the only way out of `start()`, and `exitError` builds its message from the
  // stderr tail. This is the shape a real 0.1.6-alpha.2+ host leaves when it
  // cannot compose.
  const runtime = fakeWebRuntime('0.1.6-alpha.2', 'die')
  const error = await start(runtime, [], webStartOptions(runtime)).then(() => null, (thrown) => thrown)
  assert.ok(error instanceof Error, 'a child that died before ready fails the start')
  assert.match(error.message, /deepseek-account/u, 'the child\'s own words are what the message carries')
  assert.match(error.message, /--transport web/u, 'the whole tail, not a summary of it')

  const detail = hostStartFailureDetail(error, { attempt: 3, transport: 'web' })
  assert.deepEqual(detail, {
    attempt: 3,
    transport: 'web',
    how: 'exit code 1',
    code: 1,
    signal: null,
  })
  // And the file itself, written by the real sink: `host.start.failed` is the
  // one event a user is asked to hand over, so the tail must not be in it.
  const dir = scratchDir('dsh-app-events-')
  const sink = new EventLog({ dir, run: 'run-host-died' })
  sink.log('host.start.failed', { detail })
  const written = readFileSync(sink.file, 'utf8')
  for (const fragment of ['deepseek-account', '--transport', '--profile', 'node ']) {
    assert.equal(written.includes(fragment), false, `the child's stderr must not reach the event file: ${fragment}`)
  }
  assert.deepEqual(JSON.parse(written.trim()).detail, detail)

  // The frames transport has frame pipes, so its child's death races: the exit
  // above, or the response pipe ending — this shell's own sentence. Either way
  // the DERIVED detail is what is recorded, so the tail cannot ride out.
  const frames = fakeRuntime('0.1.5-rc.2', 'fail-with-stderr')
  const raced = await start(frames, []).then(() => null, (thrown) => thrown)
  assert.ok(raced instanceof Error)
  assert.deepEqual(
    Object.keys(hostStartFailureDetail(raced, { attempt: 3, transport: 'frames' })),
    ['attempt', 'transport', 'how', 'code', 'signal'],
    'the detail is derived fields only, whichever half of the death won the race',
  )

  // An error that is not a child's exit still says how the start failed, and the
  // facts ride on the Error as a Symbol, so nothing that prints an Error changes.
  assert.deepEqual(
    hostStartFailureDetail(new TypeError('dsh host response pipe ended'), { attempt: 1, transport: 'web' }),
    { attempt: 1, transport: 'web', how: 'TypeError', code: null, signal: null },
  )
  assert.equal(hostStartFailureDetail('not an error', { attempt: 0, transport: 'web' }).how, 'string')
  // The tail is still redacted where it DOES go (the message, which the failure
  // card shows), so a provider key echoed by the child cannot show up there.
  const withKey = hostExitError({ how: 'exit code 1', code: 1, signal: null }, 'refused api_key=sk-abcdefghij0123456789')
  assert.equal(withKey.message.includes('sk-abcdefghij0123456789'), false)
  assert.deepEqual(Object.keys(withKey), [], 'the facts are a Symbol, not an own string key')
})

test('a web-transport version starts on the child URL contract, office payload and all', async () => {
  const runtime = fakeWebRuntime('0.1.6-alpha.2')
  const logs = []
  const run = await start(runtime, logs, webStartOptions(runtime))
  try {
    assert.match(line(logs, 'dsh host: argv shape'), /argv shape runtime-and-project \(host package 0\.1\.6-alpha\.2\)/u)
    assert.match(line(logs, 'dsh host: web transport'), /web transport \(host package 0\.1\.6-alpha\.2\)/u)

    // The shape is fixed, so the arguments it used are logged: a child that
    // refuses them leaves nothing else to read.
    const argv = JSON.parse(line(logs, 'dsh host: web argv').slice('dsh host: web argv '.length))
    const primaryRuntime = path.join(runtime.dataDir, 'dsh-app-office', 'primary-runtime')
    // The list ENDS at the primary-runtime path ON A TREE WITHOUT pnpm: the
    // kernel line that removed the profile-resolution mode also turned the old
    // next slot into the package-manager script, so a shell still sending
    // `'link'` here handed the child `node --expose-internals link` as its
    // package manager. The pair a tree WITH pnpm gets is the next test's.
    assert.deepEqual(argv, [
      '--expose-internals',
      desktopHostEntry(runtime.root),
      runtime.root,
      runtime.projectDir,
      primaryRuntime,
    ])
    // And nothing was put in front of this child's PATH: a shell that invented a
    // shim directory would be pointing the kernel at a pnpm that is not there.
    assert.equal(childPath(runtime).includes(`${path.sep}pnpm${path.sep}`), false)
    // The argument is the shell's fixed leaf, and nothing had to exist under it
    // for this start to succeed: since 0.2.2-rc.2 the child reads runtime.json
    // from that path when a payload was installed and reports the path it looked
    // for otherwise. A shell that still copied skills there would be writing
    // files no package reads.
    assert.equal(path.basename(primaryRuntime), 'primary-runtime')
    assert.equal(existsSync(primaryRuntime), false, 'no payload was named, so no leaf is created')
    assert.equal(existsSync(path.join(path.dirname(primaryRuntime), 'office-skills')), false)
    // No shape fallback is possible on this transport.
    assert.equal(run.shapes().length, 1)

    // The URL contract reports no dsh version, and the CREDENTIAL is the
    // secret the shell answered `starting` with: it is the session cookie, and
    // it may never reach a log line.
    assert.equal(run.host.dshVersion, undefined)
    const origin = line(logs, 'dsh host: web transport ready at').slice('dsh host: web transport ready at '.length)
    assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/u)
    const secret = readFileSync(path.join(runtime.projectDir, '.fake-web-secret.txt'), 'utf8')
    assert.match(secret, /^[A-Za-z0-9_-]{43}$/u, 'the shell sent a 32-byte base64url secret')
    assert.deepEqual(run.host.webTarget(), { origin, cookie: `dsh-desktop-session=${secret}` })
    assert.equal(logs.some((entry) => entry.includes(secret)), false, 'the secret must never be logged')

    // The whole path runs against the fake child: authenticate, forward, and
    // render the boot rows into the index document it served raw.
    const response = await run.host.fetch(new Request('http://dsh-app.local/index.html'))
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.match(html, /fake web index/u)
    assert.ok(html.includes('globalThis["__DSH_BOOT__"] = {"entries":[]}'), 'the boot row reaches the document')
    assert.ok(html.includes('globalThis.__DSH_BOOT_READY__ = Promise.withResolvers()'), 'the client gate is created')
  } finally {
    await run.host.stop()
  }
})

test('a web child of the previous line still boots through the token exchange', async () => {
  // The shell keeps the pre-0.2.3-alpha.1 path so a kernel rolled back one line
  // still boots: a child that never announces `starting` reports a token-bearing
  // URL, and the shell trades it for a `set-cookie`. The fixture's default speaks
  // the NEW contract, so without this case nothing exercises the fallback — a
  // regression there would surface only as a failed rollback on a user's machine.
  const runtime = fakeWebRuntime('0.1.6-alpha.2', 'accept', { FAKE_WEB_CREDENTIAL: 'legacy' })
  const logs = []
  const run = await start(runtime, logs, webStartOptions(runtime))
  try {
    const origin = line(logs, 'dsh host: web transport ready at').slice('dsh host: web transport ready at '.length)
    assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/u)
    assert.deepEqual(run.host.webTarget(), { origin, cookie: 'dsh-auth-legacy=fake-session' },
      'the cookie came from the exchange, not from a secret this child never asked for')
    // The traded cookie is what the forward path attaches; the fixture refuses
    // every request without it, so a 200 proves the exchange reached the request.
    const response = await run.host.fetch(new Request('http://dsh-app.local/index.html'))
    assert.equal(response.status, 200)
    assert.match(await response.text(), /fake web index/u)
    // The one-shot token is a credential and may not reach a log line.
    assert.equal(logs.some((entry) => entry.includes('legacy-one-shot')), false)
  } finally {
    await run.host.stop()
  }
})

test('a runtime carrying pnpm sends the package-manager pair and puts its shim on PATH', async () => {
  // The kernel's package operations are child processes: the service path takes
  // the script from these two slots, and the CLI path (`dsh plugin … add`) runs
  // `execa('pnpm')`, resolving the command NAME through PATH. Without both, a
  // package operation works only where the user happens to have pnpm installed.
  const runtime = withBundledPnpm(fakeWebRuntime('0.1.7-alpha.2'))
  const logs = []
  const run = await start(runtime, logs, webStartOptions(runtime))
  try {
    const argv = JSON.parse(line(logs, 'dsh host: web argv').slice('dsh host: web argv '.length))
    const primaryRuntime = path.join(runtime.dataDir, 'dsh-app-office', 'primary-runtime')
    assert.deepEqual(argv, [
      '--expose-internals',
      desktopHostEntry(runtime.root),
      runtime.root,
      runtime.projectDir,
      primaryRuntime,
      // The script the host runs with its own Node, then the Node directory that
      // governs the package manager's own child processes — upstream's two slots.
      path.join(runtime.root, 'pnpm', 'bin', 'pnpm.mjs'),
      path.join(runtime.root, 'node'),
    ])
    // The shim comes FIRST on the child's PATH: a later entry would lose to a
    // global pnpm of another version, which is the whole reason to bundle one.
    const childPathValue = childPath(runtime)
    assert.equal(childPathValue.split(path.delimiter)[0], path.join(runtime.root, 'pnpm', 'bin'))
    // …and the child accepted it, which is what the fake host's own contract
    // check proves: it refuses a count other than 3 or 5, and a fifth slot pair
    // that is not a pnpm script plus a Node directory.
    assert.equal(run.shapes().length, 1)
    assert.match(line(logs, 'dsh host: web transport ready at'), /^dsh host: web transport ready at http:\/\/127\.0\.0\.1:\d+$/u)
  } finally {
    await run.host.stop()
  }
})

test('a web-transport child that refuses its fixed argv is reported, never retried', async () => {
  const runtime = fakeWebRuntime('0.1.6-alpha.2', 'refuse')
  const logs = []
  await assert.rejects(start(runtime, logs, webStartOptions(runtime)), /unsupported internal option/u)
  assert.equal(shapes(logs).length, 1)
  assert.ok(logs.some((entry) => entry.startsWith('dsh host: web argv')), 'the refused arguments are in the log')
})

test('a web-transport start with no place to answer a primary-runtime path fails before the spawn', async () => {
  const runtime = fakeWebRuntime('0.1.6-alpha.2')
  const logs = []
  await assert.rejects(
    start(runtime, [], { ...webStartOptions(runtime), userDataDir: undefined }),
    /needs the shell data directory/u,
  )
  // No child ever reported ready, so nothing was started and nothing to stop.
  assert.equal(logs.some((entry) => entry.includes('web transport ready')), false)
})

test('a web-transport ready without an injection table fails the start', async () => {
  const runtime = fakeWebRuntime('0.1.6-alpha.2', 'accept', { FAKE_WEB_INJECTIONS: 'missing' })
  const logs = []
  await assert.rejects(start(runtime, logs, webStartOptions(runtime)), /without an index injection table/u)
})

/**
 * A payload's primary-runtime directory: `runtime.json` is what
 * `primaryRuntimeDir` gates on, so a fixture that is linked into the leaf models
 * it.
 */
function fakePayloadRuntime() {
  const dir = scratchDir('dsh-payload-')
  writeFileSync(path.join(dir, 'runtime.json'), '{}\n')
  return dir
}

/**
 * The leaf stays the shell's own fixed path instead of the payload directory.
 *
 * The payload is version-pruned, so handing its directory straight to the child
 * would make the argument change with every payload version — and, before
 * 0.2.2-rc.2 derived the skill asset root from that argument's parent, it also
 * moved the root somewhere no artifact carried. The argument is the leaf; the
 * set is reachable through it.
 */
test('a payload carrying a Python set is linked into the leaf, never handed as the argument', async () => {
  const runtime = fakeWebRuntime('0.1.6-alpha.2')
  const payloadRuntime = fakePayloadRuntime()
  const logs = []
  const run = await start(runtime, logs, { ...webStartOptions(runtime), officePrimaryRuntime: payloadRuntime })
  try {
    const leaf = path.join(dataDirOf(runtime), 'primary-runtime')
    // The leaf is a link to the payload's set, not the payload path itself.
    assert.equal(lstatSync(leaf).isSymbolicLink(), true, 'the leaf is a link')
    assert.equal(canonical(leaf), canonical(payloadRuntime), 'the link resolves to the payload set')
    // And the argument the child was handed is that leaf.
    const argv = JSON.parse(line(logs, 'dsh host: web argv').slice('dsh host: web argv '.length))
    assert.equal(argv[4], leaf)
    // The set is reachable through the argument: the host writes it into
    // DSH_PRIMARY_RUNTIME and `load_workspace_dependencies` installs it.
    assert.ok(existsSync(path.join(argv[4], 'runtime.json')), 'the tool finds its runtime.json through the argument')
    // Nothing was materialized beside it: the skills come from the kernel package.
    assert.equal(existsSync(path.join(dataDirOf(runtime), 'office-skills')), false)
  } finally {
    await run.host.stop()
  }
})

test('the leaf follows the payload when it moves, and is left empty when none is declared', async () => {
  const runtime = fakeWebRuntime('0.1.6-alpha.2')
  const first = fakePayloadRuntime()
  const second = fakePayloadRuntime()
  const leaf = path.join(dataDirOf(runtime), 'primary-runtime')

  const a = await start(runtime, [], { ...webStartOptions(runtime), officePrimaryRuntime: first })
  await a.host.stop()
  assert.equal(canonical(leaf), canonical(first))

  // A kernel update installs a new payload version: the leaf follows it.
  const b = await start(runtime, [], { ...webStartOptions(runtime), officePrimaryRuntime: second })
  await b.host.stop()
  assert.equal(canonical(leaf), canonical(second))

  // A payload carrying no Python set must not leave a stale link pointing at a
  // pruned payload directory. The leaf is answered but left absent — the tool
  // then reports the path it looked for, which is what every install without a
  // set has always done.
  const c = await start(runtime, [], webStartOptions(runtime))
  await c.host.stop()
  assert.equal(existsSync(leaf), false, 'the stale link is gone, not left pointing at a pruned payload')
  assert.equal(existsSync(path.join(dataDirOf(runtime), 'office-skills')), false, 'nothing is materialized')
})

// ---------------------------------------------- the task questions before a quit

// Why these exist: the shell replaces the app by spawning the NSIS wizard and
// quitting, and a quit kills whatever the host is running. The verdict must come
// from the child's OWN answer (`quit-inspection` / `update-tasks` lock) rather
// than from the shell's guess about itself. Every failure has to read as "work is
// in flight" — the caller is deciding whether to kill a process — and that safe
// direction is what these pin.

test('an idle host answers both task questions with no work in flight', async () => {
  const runtime = fakeWebRuntime('0.1.6-alpha.2')
  const run = await start(runtime, [], webStartOptions(runtime))
  try {
    assert.deepEqual(await run.host.inspectQuit(5_000), { active: false })
    assert.deepEqual(await run.host.askHostTasks('lock', 5_000), { active: false })
    assert.deepEqual(await run.host.askHostTasks('unlock', 5_000), { active: false })
  } finally {
    await run.host.stop()
  }
})

test('a host with work in flight says so, and the answer is the child\'s', async () => {
  const runtime = fakeWebRuntime('0.1.6-alpha.2', 'accept', { FAKE_WEB_TASKS: 'busy' })
  const run = await start(runtime, [], webStartOptions(runtime))
  try {
    // The verdict must come from the CHILD, not from the shell's own idea of
    // whether it is busy: a shell that answered this itself would report `false`
    // here while the host was mid-turn.
    assert.equal((await run.host.inspectQuit(5_000)).active, true)
    assert.equal((await run.host.askHostTasks('lock', 5_000)).active, true)
  } finally {
    await run.host.stop()
  }
})

test('a host that never answers is read as busy, and the wait is bounded', async () => {
  const runtime = fakeWebRuntime('0.1.6-alpha.2', 'accept', { FAKE_WEB_TASKS: 'silent' })
  const run = await start(runtime, [], webStartOptions(runtime))
  try {
    const started = Date.now()
    const quit = await run.host.inspectQuit(700)
    const elapsed = Date.now() - started
    // `active: true` is the safe reading; the error names why, so the warning the
    // user sees can say the host did not answer instead of pretending it was busy.
    assert.equal(quit.active, true)
    assert.match(String(quit.error), /did not answer/u)
    // Bounded: an unanswerable question must not turn "install now" into a hang.
    assert.ok(elapsed < 5_000, `the wait was bounded (took ${String(elapsed)}ms)`)
  } finally {
    await run.host.stop()
  }
})

test('a host that is already gone has no work to interrupt', async () => {
  const runtime = fakeWebRuntime('0.1.6-alpha.2')
  const run = await start(runtime, [], webStartOptions(runtime))
  await run.host.stop()
  // A clean `false`, not an error and not `true`: there is no child left to
  // destroy work in, and reading this as busy would make every quit warn.
  assert.deepEqual(await run.host.inspectQuit(5_000), { active: false })
})

test('the frames transport is read as busy, because its work is invisible to us', async () => {
  // A ≤0.1.5 host has no task control at all. Reporting `false` would let an
  // install cut a running turn in half without a word; the shell cannot see that
  // line's work, so the only safe answer is the warning.
  const runtime = fakeRuntime('0.1.5-rc.2', 'accept')
  const logs = []
  const run = await start(runtime, logs)
  try {
    assert.equal((await run.host.inspectQuit(5_000)).active, true)
  } finally {
    await run.host.stop()
  }
})

test('a host that ignores quit-inspection is re-asked through update-tasks', async () => {
  // 0.1.7-rc.2 introduced `quit-inspection`; an older web host IGNORES the tag
  // instead of refusing it, so no send error marks the gap — the timeout does.
  // Without the fallback this host would always read as busy, and every install
  // would warn for no reason on a perfectly idle machine.
  const runtime = fakeWebRuntime('0.1.6-alpha.2', 'accept', { FAKE_WEB_TASKS: 'no-quit-inspection' })
  const run = await start(runtime, [], webStartOptions(runtime))
  try {
    assert.deepEqual(await run.host.inspectQuit(700), { active: false })
  } finally {
    await run.host.stop()
  }
})
