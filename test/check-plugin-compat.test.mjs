// The plugin-compat dry-run (`npm run check:plugins`) refuses the suite profile in a
// temp DSH_HOME before it extracts anything.
//
// The suite profile (`dsh-app`) is materialized by the desktop shell and has no
// built-in kernel template, so booting it in a fresh home can only end one way:
// `profile "dsh-app" does not exist` over a stack trace. The tool used to reach that
// the slow way — extract the runtime, wait, then report "ready signal never
// appeared" — which reads as a broken kernel or plugin. That misreading was recorded
// twice: the rc.4 kernel-line round and the v0.20.0 release.
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const SCRIPT = path.join(ROOT, 'scripts', 'check-plugin-compat.mjs')
/** A kernel path that does not exist: reaching it means the refusal came too late. */
const NO_KERNEL = path.join(ROOT, 'scratch', 'no-such-runtime.tgz')

/**
 * Run the checker against a kernel path that does not exist.
 * @param {string[]} extra - arguments after `--kernel`.
 * @returns the spawn result.
 */
function run(extra) {
  return spawnSync(process.execPath, [SCRIPT, '--kernel', NO_KERNEL, ...extra], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30_000,
  })
}

test('check:plugins refuses the suite profile without --home before it touches the kernel', () => {
  const result = run([])
  assert.equal(result.status, 2, `a usage refusal exits 2, got ${String(result.status)}:\n${result.stderr}`)
  assert.match(result.stderr, /--home/u, 'the refusal names the way out')
  assert.doesNotMatch(`${result.stderr}${result.stdout}`, /no-such-runtime/u, 'the kernel path was never read')
})

test('check:plugins leaves a profile the kernel materializes itself to the kernel', () => {
  // `--profile web` is the bare-kernel dry run a temp home is for; it must not be
  // caught by the rule above — the missing kernel path is what stops this run.
  const result = run(['--profile', 'web'])
  assert.equal(result.status, 1, `an unreachable kernel exits 1, got ${String(result.status)}:\n${result.stderr}`)
  assert.match(result.stderr, /no-such-runtime/u)
})

test('source rule: a profile the kernel reports missing is the stated reason, not "timed out"', () => {
  // Cannot run without a kernel tree: assert the shape of the verdict instead. The
  // generic reason is printed only when no line of the startup output named a
  // missing profile, so the two can never be printed for one run.
  const source = readFileSync(SCRIPT, 'utf8')
  assert.match(source, /MISSING_PROFILE\.exec\(line\)/u, 'the output is searched for the kernel\u2019s own wording')
  assert.match(
    source,
    /if \(!readySeen && missingProfile === undefined\) console\.log\('原因: 就绪信号未出现/u,
    'the timeout wording yields to the missing-profile reason',
  )
})
