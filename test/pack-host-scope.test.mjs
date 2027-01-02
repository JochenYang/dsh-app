// `--pack-host` deletes only its own tarballs, and refuses a directory that
// holds any other.
//
// Why this test exists — the cleanup that came with the prebuild job removed
// every `*.tgz` in the caller's directory. In CI that directory is a fresh
// artifact folder; run by hand against `runtime-dist` it would have deleted a
// runtime tarball, an office payload or a packed plugin — none of them this
// command's, none of them restored in place.
//
// The rule: files named after the host package
// (`deepseek-ai-dsh-desktop-host-<version>.tgz`, as npm names them, with a
// version semver accepts) may go; anything else with that extension — another
// package's tarball that shares the prefix, a copy without a version, a
// runtime tarball — is named and the command stops with exit 2 before it
// builds and before it deletes. The refusal is exercised for real: it comes
// before the pnpm check and the clone, so it needs neither.
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const BUILD = path.join(ROOT, 'scripts', 'build-runtime.mjs')
const HOST_TGZ = 'deepseek-ai-dsh-desktop-host'

/**
 * Run `--pack-host` against a scratch directory holding the given files.
 * @param files - file names to create (one byte each).
 * @returns the process result and what the directory holds afterwards.
 */
function packHost(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'dsh-pack-host-'))
  try {
    for (const name of files) writeFileSync(path.join(dir, name), 'stub')
    const result = spawnSync(process.execPath, [BUILD, '--pack-host', dir], { encoding: 'utf8', cwd: ROOT })
    return { ...result, left: readdirSync(dir).sort() }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('refuses a directory holding a tarball it did not write, and deletes nothing on the way', () => {
  const files = ['dsh-runtime-win32-x64-0.4.0-rc.2.tgz', `${HOST_TGZ}-0.3.0.tgz`, 'notes.txt']
  const result = packHost(files)
  assert.equal(result.status, 2, result.stderr)
  assert.match(result.stderr, /did not write and will not delete: dsh-runtime-win32-x64-0\.4\.0-rc\.2\.tgz/u)
  assert.deepEqual(result.left, [...files].sort(), 'the foreign tarball stays, and so does everything else — a refusal touches nothing')
})

test('names every foreign tarball, not the first', () => {
  const result = packHost(['a-1.0.0.tgz', 'b-2.0.0.tgz'])
  assert.equal(result.status, 2)
  assert.match(result.stderr, /a-1\.0\.0\.tgz, b-2\.0\.0\.tgz/u)
})

test('does not take the host package\'s name prefix for its own: another package\'s tarball and a copy are refused too', () => {
  // `@deepseek-ai/dsh-desktop-host-custom` packs as
  // `deepseek-ai-dsh-desktop-host-custom-1.0.0.tgz`, and a hand-made copy may
  // drop the version altogether. Both share the prefix; only `<stem>-<semver>.tgz`
  // is this command's.
  const files = [`${HOST_TGZ}-custom-1.0.0.tgz`, `${HOST_TGZ}-backup.tgz`, `${HOST_TGZ}-v1.0.0.tgz`]
  const result = packHost(files)
  assert.equal(result.status, 2, result.stderr)
  // readdir's order is the file system's; each name is checked on its own.
  for (const name of files) assert.ok(result.stderr.includes(name), `${name} is named: ${result.stderr}`)
  assert.deepEqual(result.left, [...files].sort(), 'nothing deleted')
})

test('scopes its cleanup to the host package\'s own tarballs by name, not by extension', () => {
  // The pass path cannot be run here (it goes on to the pnpm check and a
  // clone), so the scope is read off the source: the mode's only `rm` is
  // fed by the stem AND a semver version check.
  const source = readFileSync(BUILD, 'utf8')
  const start = source.indexOf('async function packHostOnly(')
  assert.ok(start >= 0, 'packHostOnly exists')
  const body = source.slice(start, source.indexOf('\n}\n', start))
  assert.match(body, /name\.startsWith\(own\) && isPackageVersion\(name\.slice\(own\.length, -'\.tgz'\.length\)\)/u)
  assert.match(body, /for \(const name of stale\) await rm\(/u, 'only the names collected as the host package\'s own are removed')
  assert.doesNotMatch(body, /name\.endsWith\('\.tgz'\)\) await rm/u, 'no unconditional delete of every .tgz')
  const check = source.slice(source.indexOf('function isPackageVersion('), source.indexOf('\n}\n', source.indexOf('function isPackageVersion(')))
  assert.match(check, /semver\.parse\(version\)/u)
  assert.match(check, /parsed\.raw === version/u, 'the version must be the string as given')
})
