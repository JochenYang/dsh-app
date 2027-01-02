/**
 * The kernel preflight's contract.
 *
 * `scripts/kernel-preflight.mjs` exists because three line moves paid for the
 * same miss: a change no gate could see until it was already adapted (a renamed
 * registry return value, a renamed Office provider plus a cut skill list, a new
 * peer that `--legacy-peer-deps` skips). Each is a question about the TARGET
 * line, askable without adapting anything.
 *
 * What is worth asserting, and nothing else:
 *
 *   1. the installed line is clean. This is what makes the script usable as a
 *      CI step: it must not report a blocker against the line this repository
 *      actually runs, or the report becomes noise and stops being read.
 *   2. a target that dropped a name we import is a blocker, naming the symbol.
 *   3. a target that does not ship a package we import is a blocker naming the
 *      package — the rename case (dsh-office-to-pdf → dsh-office-kit) is exactly
 *      this, and it is invisible to every type gate because the failing import
 *      is a runtime value.
 *   4. the two skill-name mirrors are compared against the target's own list.
 *      The 7 → 4 cut was three names, and both copies of the list refused at
 *      different moments (build, boot).
 *   5. overlay rows: a patched row the target no longer carries is a silent
 *      no-op, and an insert id that collides with a row the target added is a
 *      duplicate mount.
 *   6. the CLI contract: `--json` parses, an unknown flag exits 2, `--dir` and
 *      `--npm` are exclusive.
 *
 * Deliberately NOT asserted: any count of packages, slots or overlay rows. Those
 * move with every ordinary dependency change; pinning them would make the test
 * a churn source rather than a contract.
 *
 * The fixtures are fake upstream trees, not real ones: a real checkout would
 * make this suite depend on network state and on a repository that is not this
 * one. What matters is that each check fires on the shape it is meant to catch.
 *
 * @module test/kernel-preflight.test
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import * as kernelLine from '../scripts/kernel-line.mjs'
import { followedSpec } from '../scripts/kernel-line.mjs'
import { Findings, checkEngines, checkLine, checkPeers, compareVersions, installedTarget, ourImports, ourOverlayRows } from '../scripts/kernel-preflight.mjs'
import { scratchDir } from './scratch.mjs'

const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const script = path.join(repoRoot, 'scripts', 'kernel-preflight.mjs')

/**
 * Run the preflight and return its parsed JSON report.
 *
 * @param {string[]} args - CLI arguments.
 * @returns {{ status: number, report: object }} the exit code and the report.
 */
function run(args) {
  try {
    const stdout = execFileSync(process.execPath, [script, ...args, '--json'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { status: 0, report: JSON.parse(stdout) }
  } catch (error) {
    // A non-zero exit is the interesting case: the report is on stdout, the exit
    // code on the error. Anything else is a real failure of the script.
    if (typeof error.stdout === 'string' && error.stdout.trim().startsWith('{')) {
      return { status: error.status, report: JSON.parse(error.stdout) }
    }
    throw error
  }
}

/**
 * Write a fake upstream checkout.
 *
 * @param {Record<string, string>} files - repository-relative path → content.
 * @returns {string} the checkout root.
 */
function checkout(files) {
  const dir = scratchDir('dsh-preflight-')
  for (const [relative, content] of Object.entries(files)) {
    const full = path.join(dir, relative)
    mkdirSync(path.dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
  return dir
}

/** A package manifest for the fake line, at the version this repository follows. */
function manifest(name) {
  return JSON.stringify({ name, version: followedSpec().replace(/^[\^~]/u, ''), type: 'module' }, null, 2)
}

test('the installed line reports no blocker', () => {
  const { status, report } = run([])
  assert.equal(status, 0, `the followed line must be clean: ${JSON.stringify(report.findings.filter((f) => f.severity === 'blocker'))}`)
  assert.equal(report.target.mode, 'installed')
  assert.equal(report.target.line, followedSpec().replace(/^[\^~]/u, ''))
  assert.equal(report.blockers, 0)
  // The line check must have RUN, not silently skipped: it is the one that says
  // every consumed package resolves at one version.
  assert.ok(report.findings.some((finding) => finding.check === 'line' && finding.subject === report.target.line))
})

test('a target that dropped an imported name is a blocker naming the symbol', () => {
  // `dsh-tools` ships an empty entry: every name this repository imports from
  // it is gone, which is the removal case a type gate cannot see for a value.
  const dir = checkout({
    'packages/tooling/dsh-tools/package.json': manifest('@deepseek-ai/dsh-tools'),
    'packages/tooling/dsh-tools/src/index.ts': 'export const nothingWeUse = 1\n',
  })
  const { status, report } = run(['--dir', dir])
  assert.equal(status, 1)
  const finding = report.findings.find((item) => item.check === 'exports' && item.subject === '@deepseek-ai/dsh-tools')
  assert.ok(finding, 'the dropped name must be reported')
  assert.equal(finding.severity, 'blocker')
  assert.match(finding.detail, /defineTool/u)
})

test('a package the target no longer ships is a blocker naming the package', () => {
  // The rename case: rc.2 replaced `dsh-office-to-pdf` with `dsh-office-kit`, and
  // the refusal was a runtime import in a plugin whose build does not type check.
  const dir = checkout({
    'packages/tooling/dsh-tools/package.json': manifest('@deepseek-ai/dsh-tools'),
    'packages/tooling/dsh-tools/src/index.ts': 'export const nothingWeUse = 1\n',
  })
  const imported = [...ourImports(repoRoot).keys()].map((spec) => spec.split('/').slice(0, 2).join('/'))
  const absent = imported.find((name) => name.includes('atomic-write'))
  assert.ok(absent, 'this repository imports a package the fixture omits')
  const { report } = run(['--dir', dir])
  const finding = report.findings.find((item) => item.check === 'published' && item.subject === absent)
  assert.ok(finding, `${absent} must be reported as absent from the target`)
  assert.equal(finding.severity, 'blocker')
})

test('a kernel office skill the `/` menu names but the target does not ship is a blocker', () => {
  // The menu table is this repository's only remaining NAME for a kernel office
  // skill (the build no longer stages the skills and the shell dropped its
  // list). A line that ships only the three old format skills would leave the
  // `office` row invoking nothing — silently, because the chip still inserts.
  const skillSource = (names) => `export const SKILL_NAMES = [\n${names.map((name) => `  '${name}',`).join('\n')}\n]\n`
  const dir = checkout({
    'packages/skill/dsh-skill-office/package.json': manifest('@deepseek-ai/dsh-skill-office'),
    'packages/skill/dsh-skill-office/src/index.ts': skillSource(['office-docx', 'office-pptx', 'office-xlsx']),
    'packages/tooling/dsh-tools/package.json': manifest('@deepseek-ai/dsh-tools'),
    'packages/tooling/dsh-tools/src/index.ts': 'export const nothingWeUse = 1\n',
  })
  const { report } = run(['--dir', dir])
  const finding = report.findings.find((item) => item.check === 'skill-office' && item.severity === 'blocker')
  assert.ok(finding, 'the menu naming a skill the line dropped must be reported')
  assert.match(finding.detail, /named here but not shipped: office/u)

  // The menu lists a SUBSET, not a mirror: a kernel skill it does not offer is
  // a product choice, so a line that ships the skill the menu names is clean
  // however many others it carries.
  const shipsIt = checkout({
    'packages/skill/dsh-skill-office/package.json': manifest('@deepseek-ai/dsh-skill-office'),
    'packages/skill/dsh-skill-office/src/index.ts': skillSource(['office', 'office-pro']),
    'packages/tooling/dsh-tools/package.json': manifest('@deepseek-ai/dsh-tools'),
    'packages/tooling/dsh-tools/src/index.ts': 'export const nothingWeUse = 1\n',
  })
  const clean = run(['--dir', shipsIt]).report.findings.find((item) => item.check === 'skill-office')
  assert.equal(clean.severity, 'note')
})

test('a LibreOffice kit pin that disagrees with the target office provider is a blocker', () => {
  // `DESKTOP_OFFICE_KIT_VERSION` is one hand-kept number the assembly FORCES
  // onto the tree. Upstream moved it 0.2.3 → 0.2.4 → 0.2.5 across the 0.2.3/0.3.0
  // alphas and nothing here noticed: the provider resolves the kit at first
  // use, so neither the type gate nor a boot says anything.
  const { DESKTOP_OFFICE_KIT_VERSION } = kernelLine
  const other = DESKTOP_OFFICE_KIT_VERSION === '0.0.1' ? '0.0.2' : '0.0.1'
  const line = (kit) => checkout({
    'packages/document/office-kit/package.json': JSON.stringify({
      name: '@deepseek-ai/dsh-office-kit',
      version: followedSpec().replace(/^[\^~]/u, ''),
      type: 'module',
      dependencies: { '@deepseek-ai/libreoffice-kit': kit },
    }, null, 2),
    'packages/tooling/dsh-tools/package.json': manifest('@deepseek-ai/dsh-tools'),
    'packages/tooling/dsh-tools/src/index.ts': 'export const nothingWeUse = 1\n',
  })
  const drifted = run(['--dir', line(other)]).report.findings.find((item) => item.check === 'office-kit')
  assert.equal(drifted.severity, 'blocker', 'a pin the provider was not built against must be reported')
  assert.match(drifted.detail, new RegExp(`DESKTOP_OFFICE_KIT_VERSION is ${DESKTOP_OFFICE_KIT_VERSION.replaceAll('.', '\\.')}`, 'u'))

  const agreed = run(['--dir', line(DESKTOP_OFFICE_KIT_VERSION)]).report.findings.find((item) => item.check === 'office-kit')
  assert.equal(agreed.severity, 'note')
})

test('an overlay row the target dropped is a blocker, a colliding insert id too', () => {
  const { patched, inserted } = ourOverlayRows(repoRoot)
  assert.ok(patched.length > 0 && inserted.length > 0, 'this repository patches and inserts overlay rows')
  const dir = checkout({
    // One row of ours, and no row for the ones we patch: the patch is a no-op
    // and the insert is a duplicate mount.
    'packages/bundle/base/cordis.patch.yml': `- insert:\n    - id: ${inserted[0]}\n      name: x\n`,
    'packages/tooling/dsh-tools/package.json': manifest('@deepseek-ai/dsh-tools'),
    'packages/tooling/dsh-tools/src/index.ts': 'export const nothingWeUse = 1\n',
  })
  const { report } = run(['--dir', dir])
  const missing = report.findings.find((item) => item.check === 'overlay' && item.subject === patched[0])
  assert.ok(missing, `the patched row ${patched[0]} must be reported as gone`)
  assert.equal(missing.severity, 'blocker')
  const collision = report.findings.find((item) => item.check === 'overlay' && item.subject === inserted[0])
  assert.ok(collision, `the insert id ${inserted[0]} must be reported as colliding`)
  assert.match(collision.detail, /collides/u)
})

test('the CLI contract: exclusive modes and an unknown flag', () => {
  assert.throws(() => execFileSync(process.execPath, [script, '--dir', '.', '--npm', '1.0.0'], { stdio: 'ignore' }), /Command failed/u)
  assert.throws(() => execFileSync(process.execPath, [script, '--nope'], { stdio: 'ignore' }), /Command failed/u)
})

test('a host service id the target dropped is a blocker', () => {
  // The host-side twin of a slot, and the 0.2.2 break itself: rc.2 renamed the
  // Office provider's service id, and every `ctx.officeToPdf.…` call became a
  // property read on `undefined` in the plugins whose build does not type check.
  // The id scanned for is one the suite reads through `ctx.get` today
  // (`sessions`, plugin-archives): the scan only sees that spelling, so the
  // sample has to be a live use, not the historical one.
  const dir = checkout({
    'packages/tooling/dsh-tools/package.json': manifest('@deepseek-ai/dsh-tools'),
    'packages/tooling/dsh-tools/src/index.ts': 'export const nothingWeUse = 1\n',
    'packages/tooling/dsh-tools/src/context.ts': "declare module '@deepseek-ai/cordis' {\n  interface Context {\n    tools: unknown\n  }\n}\n",
  })
  const { report } = run(['--dir', dir])
  const finding = report.findings.find((item) => item.check === 'services' && item.subject === 'sessions')
  assert.ok(finding, 'the dropped service must be reported')
  assert.equal(finding.severity, 'blocker')
  // A name the baseline never declared (cordis's own members) must not be
  // reported: that would blame the line for the scan's own blind spot.
  assert.ok(!report.findings.some((item) => item.check === 'services' && item.subject === 'effect'))
})

test('a newly declared peer that nothing installs is a blocker', () => {
  // `--legacy-peer-deps` does not install peers, so a peer the target ADDS fails
  // at bundle time ("Could not resolve") in every suite that bundles the package,
  // and never at type-check time. The name is invented: a real one could be
  // installed by the time this runs, which would test the tree, not the check.
  const dir = checkout({
    'packages/tooling/dsh-tools/package.json': JSON.stringify({
      name: '@deepseek-ai/dsh-tools',
      version: followedSpec().replace(/^[\^~]/u, ''),
      type: 'module',
      peerDependencies: { '@deepseek-ai/dsh-invented-peer': '^0.2.2' },
    }, null, 2),
    'packages/tooling/dsh-tools/src/index.ts': 'export const nothingWeUse = 1\n',
  })
  const { report } = run(['--dir', dir])
  const finding = report.findings.find((item) => item.check === 'peers' && item.subject === '@deepseek-ai/dsh-tools → @deepseek-ai/dsh-invented-peer')
  assert.ok(finding, 'the added peer must be reported')
  assert.equal(finding.severity, 'blocker')
  assert.match(finding.detail, /no manifest of this repository installs/u)
})

test('a move can be re-audited in its own direction: --baseline-dir', () => {
  const before = checkout({
    'packages/tooling/dsh-commands/package.json': manifest('@deepseek-ai/dsh-commands'),
    'packages/tooling/dsh-commands/src/index.ts': 'export interface CommandResult {\n  ok: boolean\n}\n',
  })
  const after = (member) => checkout({
    'packages/tooling/dsh-commands/package.json': manifest('@deepseek-ai/dsh-commands'),
    'packages/tooling/dsh-commands/src/index.ts': `export interface CommandResult {\n  ok: boolean\n  ${member}\n}\n`,
  })

  // An OPTIONAL member added breaks no call site: a note, not a work item.
  const optional = run(['--dir', after('extra?: string'), '--baseline-dir', before])
  const note = optional.report.findings.find((item) => item.check === 'declarations' && item.subject.endsWith('CommandResult') && item.severity === 'note')
  assert.ok(note, 'an added optional member must be reported as additive')
  assert.match(note.detail, /additive/u)
  assert.ok(!optional.report.findings.some((item) => item.check === 'declarations' && item.severity === 'adapt' && item.subject.endsWith('CommandResult')),
    'an added optional member must not be a work item')

  // A REQUIRED member added is the shape that forces call-site changes.
  const required = run(['--dir', after('extra: string'), '--baseline-dir', before])
  const adapt = required.report.findings.find((item) => item.check === 'declarations' && item.severity === 'adapt' && item.subject.endsWith('CommandResult'))
  assert.ok(adapt, 'an added required member must be a work item')
})

test('a transitive pin the target moved past is a blocker', () => {
  // The zod case: the kernel's projection began pinning a version the plugin did
  // not bundle, and the mismatch surfaced as a missing method at runtime.
  const dir = checkout({
    'packages/tooling/dsh-commands/package.json': JSON.stringify({
      name: '@deepseek-ai/dsh-commands',
      version: followedSpec().replace(/^[\^~]/u, ''),
      type: 'module',
      dependencies: { zod: '99.0.0' },
    }, null, 2),
    'packages/tooling/dsh-commands/src/index.ts': 'export interface CommandResult {\n  ok: boolean\n}\n',
  })
  const { report } = run(['--dir', dir])
  const finding = report.findings.find((item) => item.check === 'deps' && item.subject.startsWith('zod 99.0.0'))
  assert.ok(finding, 'the mismatched pin must be reported')
  assert.equal(finding.severity, 'blocker')
  assert.match(finding.detail, /this tree has/u)
})

test('the baseline flags are exclusive', () => {
  assert.throws(
    () => execFileSync(process.execPath, [script, '--baseline-dir', '.', '--baseline-npm', '1.0.0'], { stdio: 'ignore' }),
    /Command failed/u,
  )
})

test('the line-move process keeps the preflight as its first step', () => {
  // The documented process is the only thing that makes this command run at the
  // right moment; a step that quietly drops out of the checklist is a step that
  // stops happening. Four assertions, each pinned to what the doc actually says:
  const doc = readFileSync(path.join(repoRoot, 'docs', 'agents', 'kernel-line-regression.md'), 'utf8')

  // 1. both target shapes are named (a checkout before publication, the
  //    published packages after it)
  assert.match(doc, /check:preflight -- --npm/u)
  assert.match(doc, /check:preflight -- --dir/u)

  // 2. the checklist gates on it BEFORE the contact-surface scan
  const checklist = doc.slice(doc.indexOf('## 9 升线清单'))
  const preflightAt = checklist.indexOf('check:preflight')
  const touchpointsAt = checklist.indexOf('check:touchpoints')
  assert.ok(preflightAt > 0, 'the checklist must name the preflight')
  assert.ok(touchpointsAt === -1 || preflightAt < touchpointsAt, 'the preflight must come before the touchpoint scan')

  // 3. the round's record has a field for the result
  assert.match(doc, /`预检`/u)

  // 4. the command exists in the manifest: a doc naming a script nobody wired is
  //    worse than no doc at all
  const manifest = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8'))
  assert.match(manifest.scripts['check:preflight'] ?? '', /kernel-preflight\.mjs/u)
})

test('one line: a copy BELOW the followed line blocks, a copy ABOVE it is a bump', () => {
  // Two failures used to share one blocker, and that is why the check could not
  // run on every pull request: the day upstream tags a release, the plugin trees
  // float ahead of the root lockfile and every unrelated PR went red. They mean
  // different things, so they get different severities.
  const installed = (pluginVersion, rootVersion) => {
    const dir = scratchDir('dsh-preflight-line-')
    for (const [relative, version] of [['node_modules', rootVersion], [path.join('plugins', 'plugin-x', 'node_modules'), pluginVersion]]) {
      const pkg = path.join(dir, relative, '@deepseek-ai', 'dsh-tools')
      mkdirSync(pkg, { recursive: true })
      writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-tools', version }, null, 2))
      writeFileSync(path.join(pkg, 'index.d.ts'), 'export const defineTool = 1\n')
    }
    return dir
  }
  const report = (dir, policy) => {
    const findings = new Findings()
    checkLine(installedTarget(dir), new Map([['@deepseek-ai/dsh-tools', new Set(['defineTool'])]]), findings, policy)
    return findings.items
  }
  const floor = followedSpec().replace(/^[\^~]/u, '')
  // The two copies are derived from the FOLLOWED line, never spelled out: the
  // pair this test used to hard-code (0.2.2-rc.1 / 0.2.2-rc.99) silently became
  // "both below the line" the day the line moved to 0.3.0, which turned the
  // "ahead is only a bump" half into a false failure.
  //
  // A prerelease line steps its own counter (`-rc.1` → `-rc.0` / `-rc.99`). A
  // STABLE `X.Y.0` line cannot step the patch down (0 → 0 is itself), so it
  // overflows into the previous minor (`0.3.0` → `0.2.99`); a `X.Y.Z` with Z>0
  // steps the patch.
  const prerelease = /^(\d+\.\d+\.\d+)-(rc|alpha|beta)\.(\d+)$/u.exec(floor)
  const stable = /^(\d+)\.(\d+)\.(\d+)$/u.exec(floor)
  let older
  let newer
  if (prerelease !== null) {
    older = `${prerelease[1]}-${prerelease[2]}.${String(Math.max(0, Number.parseInt(prerelease[3], 10) - 1))}`
    newer = `${prerelease[1]}-${prerelease[2]}.${String(Number.parseInt(prerelease[3], 10) + 98)}`
  } else if (stable !== null) {
    const [major, minor, patch] = [Number(stable[1]), Number(stable[2]), Number(stable[3])]
    older = patch > 0 ? `${String(major)}.${String(minor)}.${String(patch - 1)}` : `${String(major)}.${String(Math.max(0, minor - 1))}.99`
    newer = `${String(major)}.${String(minor)}.${String(patch + 1)}`
  } else {
    throw new Error(`cannot derive two neighbouring versions from the followed line ${floor}`)
  }

  const stale = report(installed(older, floor))
  const staleFinding = stale.find((item) => item.check === 'line' && item.severity === 'blocker' && item.subject.startsWith('@deepseek-ai/dsh-tools'))
  assert.ok(staleFinding, 'a copy older than the followed line must block — it wins resolution silently')
  assert.match(staleFinding.subject, new RegExp(older.replace(/\./gu, '\.')))

  const ahead = report(installed(newer, floor))
  assert.ok(!ahead.some((item) => item.check === 'line' && item.severity === 'blocker' && item.subject.includes(newer)),
    'a copy ahead of the line is a bump that is due, not a defect')
  const bump = ahead.find((item) => item.check === 'line' && item.severity === 'note' && item.subject.includes('ahead of the followed line'))
  assert.ok(bump, 'the drift must still be reported, with the action')
  assert.match(bump.detail, /bump the line/u)

  // …and a release run wants it fatal again.
  const exact = report(installed(newer, floor), 'exact')
  assert.ok(exact.some((item) => item.check === 'line' && item.severity === 'blocker'), '--line-policy=exact must block on drift')
})

test('version comparison understands prereleases', () => {
  // The whole repository moves BETWEEN prereleases; a comparator that drops the
  // rc number reads 0.2.2-rc.1 and 0.2.2-rc.2 as equal, and the drift rule above
  // then never fires.
  assert.ok(compareVersions('0.2.2-rc.1', '0.2.2-rc.2') < 0)
  assert.ok(compareVersions('0.2.2-rc.10', '0.2.2-rc.9') > 0)
  assert.ok(compareVersions('0.2.2', '0.2.2-rc.9') > 0)
  assert.ok(compareVersions('^0.2.2-rc.2', '0.2.2-rc.2') === 0)
  assert.ok(compareVersions('0.2.1', '0.2.2-rc.2') < 0)
})

test('a line package pinned to the line version is not a transitive mismatch', () => {
  // The first release-day run reported 11 blockers of the shape "dsh-brand
  // 0.2.2-rc.3 pinned, this tree has rc.2" — the expected state before a bump,
  // owned by the line check, not by this one. Third-party pins stay judged.
  const dir = checkout({
    'packages/tooling/dsh-commands/package.json': JSON.stringify({
      name: '@deepseek-ai/dsh-commands',
      version: followedSpec().replace(/^[\^~]/u, ''),
      type: 'module',
      // A line package two lines ahead of this tree, and a third-party pin that
      // really is behind: only the second one is a finding.
      dependencies: { '@deepseek-ai/dsh-brand': '0.2.2-rc.99', zod: '99.0.0' },
    }, null, 2),
    'packages/tooling/dsh-commands/src/index.ts': 'export interface CommandResult {\n  ok: boolean\n}\n',
  })
  const { report } = run(['--dir', dir])
  assert.ok(!report.findings.some((item) => item.check === 'deps' && item.subject.includes('dsh-brand')),
    'a line package pin belongs to the line check, not the transitive one')
  assert.ok(report.findings.some((item) => item.check === 'deps' && item.subject.startsWith('zod 99.0.0')),
    'a third-party pin that is behind is still a finding')
})

test('the Node floor is judged as a range, so a raised minor inside the same major is a blocker', () => {
  // 0.2.3-alpha.2 kept the major and raised the minor: `^24.22.3 || >=26.13.1`.
  // The first version of this check compared majors, and a CI pinned to the
  // PREVIOUS floor (`24.9`) — the Node build-runtime.mjs packs — read as fine.
  const raised = { enginesOfDsh: () => '^24.22.3 || >=26.13.1' }
  const behind = new Findings()
  checkEngines(raised, behind, ['24.9', '24.9'])
  assert.equal(behind.count('blocker'), 1, 'one finding for every workflow line that is under the floor')
  assert.match(behind.items[0].detail, /CI runs 24\.9, 24\.9/u)

  const atFloor = new Findings()
  checkEngines(raised, atFloor, ['24.22.3', '24.22.3'])
  assert.equal(atFloor.count('blocker'), 0)
  assert.equal(atFloor.count('note'), 1)

  const wholeMajor = new Findings()
  checkEngines(raised, wholeMajor, ['24', '26'])
  assert.equal(wholeMajor.count('blocker'), 0, 'a bare major is the whole major, and the runner hands over its newest')

  const oldFloor = { enginesOfDsh: () => '>=24.9.0' }
  const majorBehind = new Findings()
  checkEngines(oldFloor, majorBehind, ['22'])
  assert.equal(majorBehind.count('blocker'), 1, 'the 0.2.2 case still holds')
  const unparseable = new Findings()
  checkEngines({ enginesOfDsh: () => undefined }, unparseable, ['24.9'])
  assert.equal(unparseable.count('blocker'), 0, 'no declared floor is a note, not a guess')
})

test('a declared peer whose spec shares no version with the target\u2019s range is a blocker', () => {
  // 0.2.3-alpha.2 moved the vendored cordis to `~4.2.0-alpha.1`; this repository
  // pins `4.1.0` for the type gate, so tsc would check the plugins against 4.1.0
  // while the kernel runs 4.2.0. The name check is silent — the name IS declared.
  const target = {
    packageOf: (name) => ({
      '@deepseek-ai/dsh-agent': { manifest: { peerDependencies: { '@deepseek-ai/cordis': '~4.2.0-alpha.1', '@deepseek-ai/dsh-tools': '0.2.3-alpha.2' } } },
      '@deepseek-ai/dsh-tools': { manifest: { peerDependencies: { '@deepseek-ai/cordis': '~4.2.0-alpha.1' } } },
    })[name],
  }
  const baseline = { packageOf: () => ({ manifest: { peerDependencies: { '@deepseek-ai/dsh-tools': '0.2.2-rc.5' } } }) }
  const imports = new Map([['@deepseek-ai/dsh-agent', new Set(['defineTool'])], ['@deepseek-ai/dsh-tools', new Set(['ToolDefinition'])]])
  const declared = new Map([
    ['@deepseek-ai/cordis', new Set(['4.1.0', '^4.1.0'])],
    ['@deepseek-ai/dsh-tools', new Set(['^0.2.2-rc.5'])],
  ])
  const findings = new Findings()
  checkPeers(target, baseline, imports, findings, declared)
  const blockers = findings.items.filter((item) => item.severity === 'blocker')
  assert.equal(blockers.length, 1, 'one per (peer, range), not one per consuming package')
  assert.match(blockers[0].subject, /^@deepseek-ai\/cordis ~4\.2\.0-alpha\.1 ← /u)
  // The caret peer range is named too: semver lets a prerelease satisfy a spec
  // only when the spec carries a prerelease on the same tuple, so `^4.1.0` does
  // not reach a `~4.2.0-alpha.1` install — at npm's hands or at pnpm's peer check.
  assert.match(blockers[0].detail, /declares 4\.1\.0, \^4\.1\.0, which shares no version/u)
  assert.ok(!blockers.some((item) => item.subject.includes('dsh-tools 0.2.3-alpha.2')),
    'a line package peer is the line check\u2019s question, not this one')

  const moved = new Map([['@deepseek-ai/cordis', new Set(['4.2.0-alpha.1', '~4.2.0-alpha.1'])], ['@deepseek-ai/dsh-tools', new Set(['^0.2.2-rc.5'])]])
  const after = new Findings()
  checkPeers(target, baseline, imports, after, moved)
  assert.equal(after.count('blocker'), 0, 'once the pin moves with the line, nothing is reported')
  assert.match(after.items.find((item) => item.check === 'peers' && /peer range/u.test(item.subject)).detail, /every declared peer spec shares a version/u)

  // A stable range is judged by intersection, not by its lowest version: the
  // target's `~4.1.0` installs its newest 4.1.x, which a `^4.1.5` admits.
  const stable = {
    packageOf: () => ({ manifest: { peerDependencies: { '@deepseek-ai/cordis': '~4.1.0' } } }),
  }
  const stableFindings = new Findings()
  checkPeers(stable, { packageOf: () => ({ manifest: {} }) }, imports, stableFindings, new Map([['@deepseek-ai/cordis', new Set(['^4.1.5'])]]))
  assert.equal(stableFindings.count('blocker'), 0)
})

test('a non-semver target range (a checkout\u2019s workspace: spec) is noted as undecidable, never a silent pass', () => {
  // In --dir mode the target is a pnpm checkout whose internal ranges are
  // `workspace:~`; semver.minVersion throws on those. The pair must be counted
  // and noted, and the summary must not claim every spec was judged.
  const target = {
    packageOf: () => ({ manifest: { peerDependencies: { '@deepseek-ai/cordis': 'workspace:~' } } }),
  }
  const findings = new Findings()
  checkPeers(target, { packageOf: () => ({ manifest: {} }) }, new Map([['@deepseek-ai/dsh-agent', new Set(['defineTool'])]]), findings, new Map([['@deepseek-ai/cordis', new Set(['4.1.0'])]]))
  assert.equal(findings.count('blocker'), 0, 'an undecidable pair is not a finding on a guess')
  const undecidable = findings.items.find((item) => item.subject.includes('not decidable'))
  assert.ok(undecidable, 'the skip is reported, not silent')
  const summary = findings.items.find((item) => /peer range\(s\) outside/u.test(item.subject))
  assert.doesNotMatch(summary.detail, /every declared peer spec shares/u, 'the summary must not claim coverage it did not judge')
})
