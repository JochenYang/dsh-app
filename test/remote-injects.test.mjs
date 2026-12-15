/**
 * The remote-namespace inject check's contract.
 *
 * `scripts/check-remote-injects.mjs` answers a question no other gate asks:
 * does every `remote.<ns>` a client half reaches appear in that plugin's
 * `inject` declaration? Cordis refuses an undeclared namespace and the kernel
 * unmounts the WHOLE slot entry that made the read — measured 2026-12-15
 * (v0.21.2): opening 供应商管理 → any provider blanked the settings page because
 * `plugin-client-ui` still declared `remote.session` after the 0.3.0-rc.1 line
 * move renamed the call to `models.catalog()`.
 *
 * So this file pins four things:
 *
 *   1. the checker resolves the reads we actually make. Today every namespace
 *      is declared; if a line move renames a domain and a call site follows
 *      while `inject` does not, this is where it surfaces.
 *   2. the mutation discipline: dropping a namespace from `inject` must fail
 *      the check, and the finding must name the file and the read.
 *   3. false positives stay out: a local `const remote = ctx.remote.commands`
 *      (plugin-rewind's narrowed cast) is not a namespace read, and a namespace
 *      name inside the `inject` list itself is a declaration.
 *   4. a tree with no plugins exits 2, not 0 — a silent pass in the state where
 *      the check has nothing to judge is the failure this file exists to avoid.
 *
 * @module dsh-app/tests/remote-injects
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { removeTree } from '../scripts/lib/remove-tree.mjs'

const cleanup = (dir) => removeTree(dir).catch(() => undefined)

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CHECKER = join(ROOT, 'scripts', 'check-remote-injects.mjs')

/** Run the checker against a repository root; returns status and both streams. */
function check(repoRoot = ROOT) {
  const result = spawnSync(process.execPath, [CHECKER, '--json', '--repo', repoRoot], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
}

/** A throwaway tree with the pieces the checker reads: our client halves. */
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-remote-injects-fixture-'))
  mkdirSync(join(dir, 'plugins'), { recursive: true })
  cpSync(join(ROOT, 'plugins', 'plugin-client-ui'), join(dir, 'plugins', 'plugin-client-ui'), { recursive: true })
  cpSync(join(ROOT, 'plugins', 'plugin-rewind'), join(dir, 'plugins', 'plugin-rewind'), { recursive: true })
  return dir
}

const CLIENT_UI = join('plugins', 'plugin-client-ui', 'src', 'client.ts')

test('every remote namespace our client halves reach is declared', () => {
  const { status, stdout } = check()
  const report = JSON.parse(stdout)

  assert.ok(report.judged > 5, `only ${String(report.judged)} reads were judged, which cannot be the whole surface`)
  assert.deepEqual(
    report.findings,
    [],
    'a client half reads a remote namespace its plugin does not declare — the kernel unmounts the slot entry that made the read',
  )
  assert.equal(status, 0)
})

test('dropping a namespace from inject fails the check', async () => {
  const dir = fixture()
  try {
    const file = join(dir, CLIENT_UI)
    const original = readFileSync(file, 'utf8')
    const mutated = original.replace("'remote.models', 'configForms'", "'remote.session', 'configForms'")
    assert.notEqual(mutated, original, 'the fixture no longer declares remote.models the way this mutation expects')
    writeFileSync(file, mutated)

    const { status, stdout } = check(dir)
    assert.equal(status, 1, 'an undeclared namespace read must fail')
    const findings = JSON.parse(stdout).findings
    assert.ok(
      findings.some((row) => row.namespace === 'models' && row.form === 'api.models.catalog'),
      'the finding must name the read',
    )
  } finally {
    await cleanup(dir)
  }
})

test('a local remote binding and the inject list itself are not reads', async () => {
  const dir = fixture()
  try {
    // plugin-rewind narrows `ctx.remote.commands` into a local `remote` and calls
    // `remote.execute(...)`; the checker runs against it already, and this case
    // pins that the fixture's own inject list is not miscounted either.
    const { status, stdout } = check(dir)
    assert.equal(status, 0, 'the unmodified fixture must stay green')
    assert.ok(!JSON.parse(stdout).findings.some((row) => row.namespace === 'execute'), 'a local remote binding is not a namespace')
  } finally {
    await cleanup(dir)
  }
})

test('a tree with no plugins exits 2, not 0', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-remote-injects-empty-'))
  try {
    mkdirSync(join(dir, 'plugins'), { recursive: true })
    const result = spawnSync(process.execPath, [CHECKER, '--repo', dir], { encoding: 'utf8' })
    assert.equal(result.status, 2, 'an empty tree must be a usage error, not a clean bill')
    assert.match(result.stderr ?? '', /no plugins/u)
  } finally {
    await cleanup(dir)
  }
})

test('an unknown flag exits 2 rather than reporting', () => {
  const result = spawnSync(process.execPath, [CHECKER, '--bogus'], { encoding: 'utf8' })
  assert.equal(result.status, 2)
})
