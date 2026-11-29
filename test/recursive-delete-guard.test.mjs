// Guard for the one recursive-delete shape that has already cost us a tree.
//
// Measured on this machine (scratch/rm-junction-semantics.mjs reproduces it):
// `fs.rmSync(dir, { recursive: true })` FOLLOWS a directory junction — deleting a
// throwaway DSH_HOME whose profiles/*/node_modules held junctions into a runtime
// tree emptied that runtime's own package directories. The hazard belongs to the
// runtime the app actually ships: Electron 44.4.1 / Node 24.21 empties the target,
// the machine's own Node 24.18.0 does not, and the ASYNC `fs.rm` does not on
// either — which is why the shell's own deletes (src/main/suite-profile.ts,
// src/kernel/manager.ts) use the async form and why scripts that clean a scratch
// HOME go through scripts/lib/remove-tree.mjs.
//
// Two things are asserted here:
//   1. every sync recursive delete in the tree is on the audited list below, with
//      a reason — a new call anywhere in src/, scripts/, test/ or plugins/ turns
//      this red until someone reviews it (the plugins hold none: each deletes
//      through its own copy of the walker, `plugins/*/src/remove-tree.ts`);
//   2. the walker that replaces it really does not follow a link, and the test can
//      tell the difference (the contrast below empties a linked tree on purpose).
//
// Known blind spot: occurrences inside comments are not calls and are not counted,
// so a comment may quote the sync form freely (this file does).
import assert from 'node:assert/strict'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { readdir, rmdir, rm, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { removeTree } from '../scripts/lib/remove-tree.mjs'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

// ------------------------------------------------------------------ 1. audit

/** Directories a scan must not enter: dependencies and build output, never source. */
const SKIP_DIRS = new Set([
  'node_modules', '.git', 'dist', '.test-dist', 'release', 'scratch',
  'runtime-dist', 'runtime-layers', 'bundled-kernel', 'repo', 'logs', '__pycache__',
])
const SCAN_ROOTS = ['src', 'scripts', 'test', 'plugins']
const SOURCE_EXT = new Set(['.ts', '.tsx', '.mjs', '.cjs', '.js'])
const CALL = /\b(rmSync|rmdirSync)\s*\(/g

/**
 * The audited list. `match` is a path glob (relative to the repo root, `/`
 * separated): an exact path, or a glob when a whole class of files shares one
 * reason. The FIRST entry that matches a file claims it, so an exact entry above
 * a glob carves that file out. `count` is the number of call occurrences in the
 * files an entry claims — a new call in a claimed file breaks the count, and a
 * count without a claim is reported as a stale entry.
 */
const AUDIT = [
  // ── shell + tooling, reviewed call by call ────────────────────────────────
  {
    match: 'src/main/log-file.ts',
    count: 1,
    why: 'kernel log rotation: unlinks the single file `<dsh-kernel.log>.1` in the app log dir, never a tree',
  },
  {
    match: 'src/main/event-log.ts',
    count: 1,
    why: 'structured event-log retention: unlinks one GENERATION FILE the sink just matched by its own strict name pattern (`dsh-events.<stamp>.<nn>.jsonl`) in the app log dir — a file, never a directory, and no name outside that pattern is ever a candidate',
  },
  {
    match: 'scripts/smoke-suite.mjs',
    count: 1,
    why: 'the mkdtemp dir this probe unpacked a runtime tgz into: a tree the probe made, with no link pointing out of it. The scratch HOME — which DOES hold @dsh-app junctions into that runtime — goes through remove-tree.mjs instead (the extraction root is removed in the same finally, after the kernel child is gone)',
  },
  {
    match: 'scripts/diagnose-modelscope-upload.mjs',
    count: 1,
    why: 'the mkdtemp dir holding the drill body files, created by the drill itself',
  },
  {
    match: 'scripts/probe-launch-folder.mjs',
    count: 1,
    why: 'the mkdtemp out dir for one esbuild bundle of a probe module',
  },
  {
    match: 'scripts/publish-modelscope.mjs',
    count: 2,
    why: 'one downloaded asset file (not recursive), and the mkdtemp download dir',
  },
  // ── plugin tooling: build output only ────────────────────────────────────
  {
    match: 'plugins/plugin-pdf/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-archives/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-brand/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-client-ui/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-effort/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-hooks/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-image/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-market/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-mcp/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-memory/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-presets/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-rewind/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-sidebar/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-swarm/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-usage/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-websearch/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-workbench/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-todo/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-ppt/scripts/test.mjs',
    count: 1,
    why: "wipes the plugin's own `.test-dist` before esbuild writes it",
  },
  {
    match: 'plugins/plugin-ppt/scripts/preview-scenes.mjs',
    count: 1,
    why: 'one generated scene file, not recursive',
  },
  // ── plugin source: no sync delete left ───────────────────────────────────
  // Every delete in a plugin's own source goes through that plugin's private
  // walker copy (`plugins/<plugin>/src/remove-tree.ts`, a copy of the shape
  // below): it unlinks a link and otherwise deletes asynchronously, so the
  // plugin needs no entry here at all.
  // ── suites ───────────────────────────────────────────────────────────────
  {
    match: 'test/recursive-delete-guard.test.mjs',
    count: 1,
    why: 'this file: the contrast below calls the sync form on purpose, on a structure built and thrown away inside the test (everything else here cleans up through the walker it is testing)',
  },
  {
    match: 'test/*.test.mjs',
    count: 41,
    why: 'root suites: every call removes an os.tmpdir scratch root that test just created (the mirror test also deletes a hardlink-only profile mirror on purpose, the kernel-manager suite removes one package out of a scratch runtime tree to prove `load()` refuses an incomplete one and, in the two lost-leaf tests, ONE FILE out of a scratch runtime tree to reproduce a disk cleaner emptying a directory by name, the office-payload suite removes its mkdtemp userData/fixture roots at process exit and, in the on-disk-version test, one engine directory INSIDE a scratch payload root to prove an incomplete payload is not reported as installed, the activation-guard suite removes its mkdtemp bundle/userData roots plus the symlink-privilege probe dir, the graph suite removes the plugin skeleton it wrote, the updater suites remove their mkdtemp download destinations, the changeset-gate suite removes the two mkdtemp fragment directories it read, and the terminal suite removes the mkdtemp userData/resolver roots its cases build — nine calls now, the two the no-kernel and non-ASCII-code-page cases added included, plus the root the Windows open-level case that reaches the spawn boundary builds, which holds the shim directory it just wrote, and the root the real-child case builds, which holds one written bin.js and that shim directory too — plain directories with no link in any of them) — no link out of any of them; the profile-repair suite cleans its scratch roots the same way, through one helper',
  },
  {
    match: 'plugins/*/tests/**',
    count: 110,
    why: 'plugin suites: every call removes an os.tmpdir scratch root or fixture home that test just created — no link points out of any of them (was 97: the two release-age file-level cleanups went away with the exclusion-list tests; back to 97 with the office_to_pdf e2e scratch home + workspace; 98 with the preset-migration suite, whose one call clears the mkdtemp roots its own fixtures built — it creates plain directories only, no symlink or junction; 99 with the market write-tools suite, whose one call clears a mkdtemp skills home holding plain skill directories; 102 with the market install-intent suite, whose three calls clear the mkdtemp intent, route and tool homes its own cases built — a scratch root, a fixture home and a fixture home respectively, none of them holding a link; 103 with the market build-allow route suite, whose one call clears the mkdtemp home its route harness built — a scratch home holding a profile directory and a manifest, no link in it. Down to 84 when the doc and sheet suites left with their plugins; 86 with the pdf_edit end-to-end case, whose two calls clear the mkdtemp workspace root (holding the four real PDFs it wrote) and the mkdtemp DSH_HOME beside it — plain directories, no link or junction in either; 87 with the code-graph store suite, whose one call removes the mkdtemp graph directory its own cases created, holding only SQLite files; 88 with the code-graph language suite, whose one call clears the mkdtemp grammar directories its download cases built — plain directories holding a wasm file or nothing; 89 with the code-graph indexer suite, whose one call clears the mkdtemp project roots its passes built, closing each SQLite graph first because an open handle makes rmSync fail on Windows; 90 with the code-graph query suite, whose one call clears the mkdtemp graph directories its walk cases created (same close-graph-first order); 91 with the code-graph routes suite, whose one call clears the mkdtemp grammar fixtures its install-state cases built; 92 with the code-graph end-to-end suite, whose one call clears the mkdtemp projects its real-grammar passes indexed; 93 with the code-graph graph-view suite, whose one call clears the mkdtemp graph directory its projection cases built — one SQLite file, closed before the delete, no link in it; 94 with the code-graph registration suite, whose after-hook removes the mkdtemp roots its knownProjects cases build (each a storage directory holding one SQLite graph, closed before deletion); 95 with the code-graph freshness suite, whose one after-hook call clears the mkdtemp base holding one project directory (a source file and the graph directory the plugin created) and the DSH home beside it — plain directories, closed before deletion, no link in either; 96 with the code-graph schema-validation suite, whose one after-hook call clears the mkdtemp base holding one project directory and its own DSH home, both created by the case that wrote source files into them — plain directories, the graph handle closed first, no link in either; 97 with the code-graph indexer suite unreadable-root case, whose cleanup removes the mkdtemp base holding a project directory it deliberately deleted and the graph directory BESIDE it (so the root is genuinely unreadable while the handle stays open) — plain directories, no link in either; 98 with the code-graph freshness suite unreadable-root case, whose one call clears the mkdtemp base holding the project root it deleted on purpose and the DSH home beside it — plain directories, closed before deletion, no link in either; 101 with the new pptd path-containment suite, whose three calls clear mkdtemp bases the cases built — one holds a temp project directory, the other two also hold a junction (or directory symlink) to a sibling directory under the SAME mkdtemp base, so the base removal takes the link with it and nothing follows it out of scratch; 102 with the todo store suite, whose after-hook removes the mkdtemp `$DSH_HOME` roots its own cases created — plain directories holding one JSON file, no link in any of them; 103 with the todo apply suite, whose after-hook removes the same shape of `$DSH_HOME` the routes and tools wrote into; 104 with the todo migration suite, whose cleanup removes the mkdtemp `$DSH_HOME` roots its own cases built — plain directories holding one JSON file each, no link in any of them; 105 with the code-graph source suite, whose after-hook removes the mkdtemp base holding one project directory (the source files it wrote) and the graph database BESIDE it — plain directories, each graph handle closed first, no link in either; 106 with the ppt palette suite malformed-brand case, whose cleanup removes the mkdtemp directory it wrote a hand-made mode.json into — one plain directory holding one JSON file, no link in it; 107 with the ppt colour-choice suite, whose cleanup removes the mkdtemp store directory it wrote one mode.json into — plain directory, one JSON file, no link in it; down to 102 when the MCP manager moved onto the kernel fleet and the office payload path stopped materializing anything: the MCP routes harness and its two suites no longer build a servers.json temp root (three cleanups), and the office payload suite left with the skill copy and interpreter tree it existed to test (two cleanups), none of which ever held a link or junction; up to 109 with the MCP legacy-import suite, whose seven calls clear mkdtemp directories the cases built to hold one servers.json each — plain directories, no link or junction in any of them; 110 with the market bridge-refresh suite, whose one after-hook call clears the mkdtemp root its cases built — a scratch base holding the sources file, the catalog cache and the DSH home (one profile manifest) each case wrote, plain directories, no link in any of them)',
  },
]

/** Glob → RegExp: `*` stays inside one path segment, `**` crosses segments. */
function globToRegExp(glob) {
  const source = glob
    .split('/')
    .map((segment) => (segment === '**' ? '.*' : segment.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*/g, '[^/]*')))
    .join('/')
  return new RegExp(`^${source}$`)
}

/** Call occurrences in one file. A line that begins a comment is not a call. */
function countCalls(file) {
  let hits = 0
  for (const raw of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.replace(/\/\/.*$/, '')
    if (/^\s*(?:\/\/|\*|\/\*|<!--)/.test(line)) continue
    hits += (line.match(CALL) ?? []).length
  }
  return hits
}

/** Every source file under the scan roots that calls a sync delete, with its count. */
function scan() {
  const found = new Map()
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      const relative = path.relative(ROOT, full).split(path.sep).join('/')
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue
        // A plugin's own build output is generated, not source — and so is a
        // probe fixture's, which the runtime build never packages but the probe
        // bundles. Both are `lib` beside their own package.json; without the
        // second shape a fixture that pulls in a dependency using `rmSync` fails
        // this audit with a message about generated files.
        if (/^(?:plugins\/[^/]+|scripts\/fixtures\/[^/]+)\/lib$/.test(relative)) continue
        walk(full)
        continue
      }
      if (!SOURCE_EXT.has(path.extname(entry.name))) continue
      const hits = countCalls(full)
      if (hits > 0) found.set(relative, hits)
    }
  }
  for (const root of SCAN_ROOTS) walk(path.join(ROOT, root))
  return found
}

test('every recursive sync delete in the tree is audited', () => {
  const found = new Map(scan())
  const claims = new Map(AUDIT.map((entry) => [entry, { files: [], count: 0 }]))
  const problems = []

  for (const [file, hits] of found) {
    const entry = AUDIT.find((candidate) => globToRegExp(candidate.match).test(file))
    if (entry === undefined) {
      problems.push(`${file} calls a sync recursive delete (${String(hits)}x) and is not on AUDIT.`
        + ' Review what it deletes: a tree that can hold a junction (a profile, a scratch home, a'
        + ' runtime tree) must go through scripts/lib/remove-tree.mjs instead; otherwise add an'
        + ' entry with the reason it is safe.')
      continue
    }
    const claim = claims.get(entry)
    claim.files.push(file)
    claim.count += hits
    found.delete(file)
  }

  // Every problem is reported, not just the first: an audit that stops at one
  // line makes whoever fixes it run the suite once per mistake.
  for (const [entry, claim] of claims) {
    if ((entry.why?.length ?? 0) === 0) problems.push(`AUDIT entry ${entry.match} carries no reason`)
    if (claim.files.length === 0) problems.push(`AUDIT entry ${entry.match} matched no file — stale entry, drop it`)
    else if (claim.count !== entry.count) {
      problems.push(`${entry.match} now holds ${String(claim.count)} sync delete call(s) in ${claim.files.join(', ')};`
        + ` AUDIT says ${String(entry.count)}. Re-review the reason before updating the count.`)
    }
  }
  assert.deepEqual(problems, [])
})

// ------------------------------------------------- 2. the walker's guarantee

/** A throwaway "home" linked into a separate "runtime" tree, in the shell's own shape. */
function buildHome(tag) {
  const root = mkdtempSync(path.join(os.tmpdir(), `dsh-rm-guard-${tag}-`))
  const runtime = path.join(root, 'runtime')
  const home = path.join(root, 'home')
  mkdirSync(path.join(runtime, 'plugin-x'), { recursive: true })
  writeFileSync(path.join(runtime, 'plugin-x', 'package.json'), '{"name":"plugin-x"}\n')
  writeFileSync(path.join(runtime, 'plugin-x', 'client.js'), 'export default 1\n')
  mkdirSync(path.join(home, 'profiles'), { recursive: true })
  writeFileSync(path.join(home, 'profiles', 'state.json'), '{}\n')
  // Both scopes brand-suite.ts writes (src/main/brand-suite.ts).
  const links = [
    path.join(home, 'profiles', 'dsh-app', 'node_modules', '@dsh-app', 'plugin-x'),
    path.join(home, 'profiles', 'node_modules', '@dsh-app', 'plugin-x'),
  ]
  const kind = process.platform === 'win32' ? 'junction' : 'dir'
  for (const link of links) {
    mkdirSync(path.dirname(link), { recursive: true })
    symlinkSync(path.join(runtime, 'plugin-x'), link, kind)
  }
  return { root, runtime, home, links, target: path.join(runtime, 'plugin-x') }
}

/** What is left of the linked tree: the two files it shipped with. */
function targetFiles(target) {
  return existsSync(target) ? readdirSync(target).sort() : []
}

test('removeTree deletes the home and never follows a link out of it', async (t) => {
  const fixture = buildHome('walker')
  // Cleanup is registered before the assertions: a failure below must not leave
  // a temp tree (with junctions in it) behind for the next run to trip over.
  t.after(() => removeTree(fixture.root))
  // The safety of the walker rests on this: a junction reads as a link, not as a
  // directory. If a runtime ever changes that, the walker degrades silently.
  for (const link of fixture.links) {
    assert.equal(lstatSync(link).isSymbolicLink(), true, `${link} must read as a link`)
  }

  await removeTree(fixture.home)

  assert.equal(existsSync(fixture.home), false, 'the home is gone')
  assert.equal(existsSync(fixture.links[0]), false, 'the link inside it is gone, not left dangling')
  assert.deepEqual(targetFiles(fixture.target), ['client.js', 'package.json'],
    'the linked tree still holds every file it had — this is the whole point')
  await removeTree(fixture.home) // idempotent, like force: true
  await removeTree(path.join(fixture.home, 'never-existed')) // absent target is a no-op
})

// ------------------------------------------------------- 3. discriminating

/** A deleter that descends by `stat`, i.e. the naive shape that follows links. */
async function deleteFollowingLinks(target) {
  const stats = await stat(target)
  if (!stats.isDirectory()) {
    await rm(target, { force: true })
    return
  }
  for (const entry of await readdir(target)) await deleteFollowingLinks(path.join(target, entry))
  await rmdir(target)
}

test('the same structure can lose the linked tree — the guarantee above is not vacuous', async (t) => {
  const roots = []
  t.after(async () => { for (const root of roots) await removeTree(root) })
  const make = (tag) => {
    const fixture = buildHome(tag)
    roots.push(fixture.root)
    return fixture
  }

  // A walker built on `stat` instead of `lstat` reads the junction as a directory
  // and deletes THROUGH it. This is the control for the test above: on any platform,
  // if this stops emptying the target, that test could no longer tell the two apart.
  const following = make('following')
  await deleteFollowingLinks(following.home).catch(() => undefined)
  assert.deepEqual(targetFiles(following.target), [],
    'a link-following delete must empty the linked tree, or the test cannot discriminate')

  // The async form is what the shell itself uses on trees that hold links, so it
  // is asserted, not merely observed: it must leave the linked tree alone.
  const asyncCase = make('async')
  await rm(asyncCase.home, { recursive: true, force: true })
  assert.deepEqual(targetFiles(asyncCase.target), ['client.js', 'package.json'],
    'the async recursive form does not follow a link')

  // The sync form's outcome is the environment-specific fact this guard exists
  // for: it is reported rather than asserted, because the machine's own Node does
  // not reproduce what Electron's Node does (see the header).
  const syncCase = make('sync')
  rmSync(syncCase.home, { recursive: true, force: true })
  const survived = targetFiles(syncCase.target).length > 0
  assert.equal(existsSync(syncCase.home), false, 'the sync form does delete the home')
  t.diagnostic(`sync recursive delete on a linked tree: ${survived ? 'linked tree survived' : 'LINKED TREE EMPTIED'}`
    + ` (node ${process.versions.node}${process.versions.electron === undefined ? '' : ` / electron ${process.versions.electron}`};`
    + ' emptied under Electron 44.4.1 / Node 24.21, survived under plain Node 24.18.0)')
})
