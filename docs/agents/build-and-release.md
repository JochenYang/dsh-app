# Build & release

How the runtime artifacts are produced and how a release is cut. Design context
for what these artifacts *are*: `docs/ARCHITECTURE.md` §4–§5, §8. Every command
here runs from the repository root.

## 1. Rebuilding the runtime and the bundled kernel

```sh
node scripts/build-runtime.mjs <platform> <arch> [version]
node scripts/prepare-bundled-kernel.mjs <platform> <arch>
```

Both outputs are gitignored; CI rebuilds them. Omit `<version>` to build the
version **the committed `package-lock.json` resolved** (see §3); the npm dist-tag
is only the fallback for a tree with no lockfile. On a **new kernel line**, bump every
`@deepseek-ai/dsh*` dep in the root `package.json` to one spec (plugins follow via
peer/dev deps), **delete `package-lock.json` and `node_modules/`**, then re-run `npm install`
so the lockfile is regenerated: a lock that still resolves the previous line makes npm try to
reconcile the two trees first and fail with `ERESOLVE` (measured on the 0.3.0-rc.1 move — the
rc.5 `dsh-api-settings-controller` in the lock fought the new `cordis@^4.2.0`) before it
re-resolves a single package. Then `npm run typecheck` and smoke `<runtime>/app` →
`node_modules/@deepseek-ai/dsh/lib/bin.js --version`. The runtime also carries the
pinned `@deepseek-ai/dsh-web-frontend` (`latest` lags) and the private
`@deepseek-ai/dsh-desktop-host` (from the line's tag; escape hatches in
`environment.md`). It no longer carries the **Office skills payload**: until 0.2.2
the build staged the kernel's skill directories at `<kernelDir>/runtime/office-skills`
(four of them on 0.2.2-rc.2), but nothing had read that copy since rc.2 —
`dsh-skill-office` serves its own packaged `assets/` from inside the runtime tree —
and the 0.3.0 line merged its four skills into one `office`, so `stageOfficeSkills`,
its name list and the meta layer's `runtime/runtime` entry were removed together
rather than narrowed. What checks the one place that still names a kernel office
skill (the composer's `/` menu): `plugin-ppt`'s suite reads the installed package's
`assets/`, and `check:preflight`'s `skill-office` line compares the menu against the
target line.

The runtime also carries **pnpm** at `<kernelDir>/runtime/pnpm` (`stagePnpm`),
pinned by `scripts/primary-runtime-lock.json` — the same pin the office payload
uses, so one bump moves both, and the tarball is sha512-verified before it is
unpacked. Why it must be there: every package operation the kernel performs is a
child process, and the `dsh plugin … add` path resolves the command by NAME
through `PATH` (`plugin-manager`'s `pnpmCommand` default), so an installer cannot
assume the user has one. The shell wires it in twice — at the front of the kernel
child's `PATH` and in the desktop host's package-manager argument slots
(`webShapeArgs`) — and `split-runtime-layers.mjs` keeps `runtime/pnpm` in the
`node` layer, whose re-assembly check fails if any entry belongs to no layer.
The pin must track CI's `pnpm/action-setup` version: the profile lockfiles are
written by whichever pnpm assembles the runtime.

`build-runtime.mjs` keeps only the **target-scoped** payload (step 2e,
`trimRuntimePayload`): the ported rules from upstream's desktop packaging drop
source maps, `.d.ts`, build caches, `fs-ext` compiler output, domino test
fixtures, other-platform node-pty prebuilds and the koffi import library. The
trim runs BEFORE the file inventory and the tarball, so both describe what
ships.

**Runtime resources come from each plugin's own `package.json` `files` field**,
never a hand list; `smoke-suite.mjs` asserts what a bare `ok:true` cannot.

**An optional loader entry that did not activate is printed BY NAME** — the
kernel's count line is expanded to one `<entry id> (<package>): <reason>` line
per entry it names, and a suite package among them fails the probe (the audit is
the only place a suite entry with no route of its own would surface). A REQUIRED
entry failing is unchanged: the kernel refuses to boot, so the probe never gets
past its health wait.

**Every suite plugin passes four checks before its `lib/` can enter an
artifact** (`scripts/lib/plugin-gates.mjs` for the type gate and the two artifact
checks, `scripts/lib/plugin-imports.mjs` for the import gate).
`build-runtime.mjs` runs all four itself: the type gate, the import gate and the
presence check in its per-plugin build loop, the freshness check in its
`packPlugin`. `.github/workflows/release.yml`'s pre-build loop runs the same four
one plugin at a time through `node ../scripts/plugin-gates.mjs "$p"`, so a break
stops the job before the runtime assembly starts. The verdicts exist once, in
those two modules.

`.github/workflows/ci.yml` runs the same script per plugin in the `gate` job's
per-plugin build loop — that is the call site that matters most, since it is the
only one that fires before a merge. The `smoke` job's identical pre-pass is
deliberately left alone: `build-runtime.mjs` runs its own checks a few steps later
in that same job.

**The artifact checks sit on different sides of the build**, which is why they are
two and not one:

- *before the build* — the only decidable question is staleness; a missing `lib/`
  means "never built", which is not a stale artifact;
- *after the build, before the pack* — absence is a failure: whatever the plugin's
  own manifest declares must be there, because the build was just supposed to
  write it.

Every call site runs the script after that plugin's build, so both artifact halves
are meaningful there. What each call site can SEE still differs, and it matters
when reading a green run: on a CLEAN checkout there is no `lib/` at all, so the
freshness half passes by construction in CI and only ever bites a tree that was
already built (a developer's machine, or a machine running `runtime:build` on
sources edited after the last build) — a clean-checkout run proves the **presence
check**, the **import gate** (which needs nothing installed) and, now that each
plugin declares the packages it imports in its own `devDependencies`, the **type
gate** as well, but never freshness. The local `runtime:build` loop is the one that
could pack a suite missing whole plugins, so it runs all four itself: the type
gate, the import gate and the presence check in its per-plugin loop (the checks
right after that plugin's build), the freshness check in `packPlugin`.

**The type gate has a precondition, and a release once failed on it.** It needs
the plugin's own imports to resolve; both packaging paths install each plugin's
tree with `npm install --legacy-peer-deps`, which installs NO peer at all — so a
package a plugin imports but declares ONLY as a peer is not there, and a gate that
ran anyway failed a whole release on
`error TS2307: Cannot find module '@deepseek-ai/dsh-client-ui-primitives'`
(GitHub run 38377277084). Two things followed, and both are load-bearing:

1. **A plugin that imports a package installed only by a peer declares it in its
   own `devDependencies` too** — `--legacy-peer-deps` installs dependencies AND
   devDependencies, so this is what makes the gate runnable in CI. Fourteen plugins
   import `@deepseek-ai/dsh-client-ui-primitives` and all fourteen now carry
   `"@deepseek-ai/dsh-client-ui-primitives": "^0.2.1-rc.1"` in both fields, the
   spec the first three already used. Measured on fresh copies installed with the
   workflows' own command: every one of the twenty plugins RUNS the type gate
   (none skips), where eleven used to skip.
2. **`pluginMissingPeers` stays as the guard** — read from each plugin's own
   `peerDependencies`, never a list here; a peer also counts as resolvable through
   `@types/<name>` (what tsc actually reads, and how this tree resolves `react` in
   fifteen plugins). It decides whether the gate may run:

- peers resolvable → `npm run typecheck` runs, and a type error is a failure;
- a peer that nothing installs → the gate **skips** that plugin, loudly (one line
  naming the packages) and without failing the run, because failing over an import
  the install never provided is what stopped the release above;
- every run ends with `typecheckSkipSummary`, so a green log says how much of it
  the type gate actually covered (`0 of <n> plugins skipped it` on a CI tree today).

Both artifact checks depend on no peer and keep running regardless.

- **Import gate** — every package a plugin's `src/**` imports must be accounted
  for by a dependency field, and a `@deepseek-ai/*` package imported for RUNTIME
  must be a `peerDependency`. `plugins/build-lib.mjs` marks `@deepseek-ai/*`,
  `react` and `react-dom` external, so esbuild resolves none of them: it writes
  the specifier into the bundle and the composed loader answers it at load time.
  Nothing else on the packaging path sees one — tsc reads the root tree, esbuild
  resolves nothing for an external, `--legacy-peer-deps` installs no peer — which
  is the `plugin-effort`/`pctAt` failure's nearest relative: a green log
  vouching for a bundle whose import nothing declared. Three explanations count,
  in this order: a dependency field of the plugin's own manifest names the
  package; an ANCESTOR manifest does (the repository root carries the kernel
  packages as devDependencies); or a `node_modules/<name>/package.json` exists on
  the plugin's resolution chain, which covers a transitively installed package
  such as `@deepseek-ai/schemastery`. The package's DefinitelyTyped sibling
  (`@types/react-dom` for `react-dom`) also counts, and the run says so: twelve
  plugins import `react-dom`, the host answers it, and every one of them declares
  the types package instead — `importGateSummary` names those packages so a green
  line cannot be read as "plainly declared". An `import type` needs no peer
  (esbuild deletes it; a devDependency is what tsc needs); a dynamic
  `import('x')` is read like any other import. A computed specifier
  (``import(`./${name}`)``) and a CommonJS `require('x')` are outside the gate.

  **Measured over the suite**: hundreds of package imports, none of them
  UNDECLARED, and ONE kernel import that is a runtime import declared only as a
  devDependency: `@deepseek-ai/schemastery` in
  `plugin-market`. Six others were closed by adding the missing peer (with the
  matching `devDependencies` row, so the type gate keeps resolving) to
  `plugin-presets`, `plugin-memory` and `plugin-rewind`, each plugin's version
  bumped with it. Until `plugin-market` is fixed the same way,
  `runtime:build`, `release.yml` and `ci.yml`'s `gate` job refuse that one
  plugin — which is the rule working, not a false positive: it is a value import
  the kernel has to answer at load time.
- **Type gate** — the plugin's own `npm run typecheck`. `plugins/build-lib.mjs`
  bundles with esbuild, which does not type check, and `npm pack` ships what
  esbuild wrote: `plugin-effort`'s client half called `pctAt` while its
  `geometry.ts` no longer exported it, and the result was
  `Uncaught ReferenceError: pctAt is not defined` in the renderer on the user's
  first drag — read out of the artifact, never out of a log. A plugin without a
  `typecheck` script is refused unless its build script is `tsc` (`plugin-brand`),
  which type-checks as it compiles; a plugin whose `node_modules` is missing is
  refused with the install command, because tsc would otherwise answer with a
  wall of unresolved imports; a plugin whose declared peers are missing skips it
  (see above).
- **Presence check** — the build's declared outputs must exist. The declarations
  come from the plugin's own manifest: the `files` entries that name `lib` (the
  entry `lib` must exist and hold a file; a pattern must match one) plus `main`
  and the `exports` targets under `lib/` — the paths npm and the dsh loader
  resolve at LOAD time. `exports[…].types` targets are deliberately NOT required:
  the nineteen esbuild plugins emit no `.d.ts`, and requiring them would refuse
  the whole suite. Without this check a build that writes nothing is silent —
  npm's `files` field omits a missing directory from the tarball without a word,
  and this repository has already shipped a suite that was missing plugins with
  every gate green.
- **Freshness gate** — refuse a `lib/` older than the newest file that feeds it.
  `lib/` is gitignored, so the tree a pack reads and the tree a developer runs
  are two build products from two different moments. Inputs are every file under
  the plugin except `node_modules`, `lib`, `dist`, `.test-dist`, `.git`,
  `package-lock.json`, `*.log` and `*.tsbuildinfo` — `src/**` above all, plus the
  plugin's own `build.mjs`/`tsconfig.json`/`package.json`. An unbuilt plugin (no
  `lib/` at all) is not stale, and a tie is not stale. Cost on the maintainer's
  machine: ~27 s serial for the typechecks over the whole suite, against a runtime
  build measured in minutes.

**The installer pre-extracts the bundled kernel** (`scripts/installer/
installer-hooks.nsh`, wired through `nsis.include` in electron-builder.yml):
an NSIS `customInstall` hook unpacks `resources/kernel/kernel.tgz` into
`resources/kernel-staged/` with Windows' own `tar.exe` while the installer runs,
so the app's first launch adopts the staged tree (`src/kernel/staged.ts`, a
rename — or a copy when userData sits on another volume) instead of unpacking
~13k files behind the splash. The tarball's sha512 is verified against its
sidecar before the stage is touched, and every fault falls back to the app's own
extraction path, so a failed pre-extraction is a slower first launch, never a
broken install. Windows only by construction (macOS/Linux installers have no
NSIS hook); the stage is an installer artifact and dev runs simply have none.

The same file replaces the stock app-running check with an exact-match one
(`customCheckAppRunning`): the stock matches every process whose path starts
with `$INSTDIR`, so installing into a shared directory — a Program Files root —
finds and tries to kill the user's unrelated software and dies in the
"cannot be closed" loop; the replacement matches only
`$INSTDIR\<app>.exe`.

The same file also carries the update-path fallback
(`customUnInstallCheck` / `customUnInstallCheckCurrentUser`). On an update the
installer runs the PREVIOUS version's uninstaller first and treats any non-zero
exit as fatal ("Failed to uninstall old application files"). That uninstaller
ships on the user's machine already, so it cannot be fixed retroactively — and
it cannot survive an install on another drive: with `--updated` it renames
every installed file into `$PLUGINSDIR` (TEMP) before deleting, and **NSIS's
`Rename` cannot cross volumes** (measured: D:→C: and C:→D: both fail), so a
D: install with TEMP on C: aborts on the first file and exits 2. Every in-app
update from a non-system drive hits this (electron-updater invokes the
installer with `--updated /S /D=<dir>`, `NsisUpdater.js`). The hooks replace
the stock failure handling: when the old uninstaller fails or cannot be
launched, remove the previous install directly (`RMDir /r` deletes file by
file, so it is volume-agnostic) plus its registry entries, and let the install
continue. User data is never in scope — `$DSH_HOME` (`~/.dsh`) and the Electron
userData live outside `$INSTDIR`, the registry keys and the shortcuts, and the
update path passes `--updated`, which suppresses app-data deletion.

Rebuild note: the D: drive on the maintainer's machine rejects writes from
electron-builder's bundled 7za and makensis, so local verification builds must
pass `-c.directories.output=<C: path>`.

### 1.1 How the release workflow builds a runtime

`release.yml` runs four stages for a runtime (`workflow_dispatch`, or a tag push
whose `resolve` found the published set missing or stale). A dispatch is NOT a
forced rebuild: it goes through the same `resolve` and reuses a complete,
current set of the same suite identity — read the run's `skip_runtime` before
assuming either. `--pack-host` writes into a directory the prebuild job owns;
run by hand, it deletes only tarballs named after the host package and refuses
a directory that holds any other `*.tgz` (exit 2, nothing deleted).

| stage | runner | what it does |
|---|---|---|
| `resolve` | ubuntu | pins the dsh version, decides whether the matrix can be skipped |
| `prebuild` | ubuntu | the platform-independent work, ONCE: installs, builds and gates the twenty suite plugins; packs the private desktop host from the line's tag (`build-runtime.mjs --pack-host`); both leave as one workflow artifact |
| `runtime` (6 cells) | one per platform/arch | the platform's own parts: the Node binary, the primary runtime (win/mac) smoked ALONGSIDE the build, the runtime closure's native packages, the office payload, the tarball — then attaches the tgz, its sidecar, the manifest and the payload to the release |
| `layers` (6 jobs) | ubuntu | downloads each cell's tgz, splits it into the client's cacheable layers, attaches and prunes them; `mirror-runtime` waits here |

Why it is cut this way (v0.21.7's runtime run, 52052887881 — 19 min wall-clock, 75.5
runner-minutes, 31 of them macOS): every cell used to do the platform-independent
work too, and twice over for the plugins — `Build suite plugins` (159 s on the
Windows x64 cell, 212 s on the macOS one) and then the same build and type check
again inside `build-runtime.mjs` (70 s / 120 s) — plus a harness clone and a host
build (79 s / 94 s), plus the layer split, which is two extractions of ~25 000
files in pure-JS tar and cost 378 s on Windows and 154 s on macOS against 39 s on
ubuntu. The cells now take `plugins/<name>/lib` and the host tarball as
`DSH_APP_SUITE_PREBUILT=1` + `DSH_APP_HOST_PACKAGE`: `build-runtime.mjs` skips the
type gate and the build on that path and still runs its import gate, its output
gate and the packed host's version assertion. Locally nothing changes — a plain
`node scripts/build-runtime.mjs <platform> <arch>` still builds and checks
everything itself.

Three rules of this shape that reviews before the first run paid for:

- **The version every step uses is `needs.resolve.outputs.dsh_version`.** The
  workflow-level `DSH_VERSION` is the optional dispatch input and is EMPTY on a
  tag push or a plain dispatch; a step that derives the harness tag from it
  clones a branch named `dsh-v`.
- **A skipped runtime job is not a reused one.** `runtime` is also skipped when
  `prebuild` fails, so the `app` job runs only when `resolve` succeeded AND
  (`skip_runtime == 'true'`, the reuse it proved, or this run's `runtime`
  succeeded) — never on a skipped or failed build, which used to bundle whatever
  older runtime the release held.
- **A re-cut takes the old layer index down before it replaces the tgz, and the
  new index goes up last, on its own.** The client's incremental path trusts a
  valid index without cross-reading the tgz's manifest; while an old index
  stood beside a new tarball it could install the OLD suite from the OLD layers.
  The takedown has three answers and only two may go on — the index is absent
  (a first release), or gone after the delete (read back from the release, not
  taken from the delete's exit code), or still listed, in which case the cell
  stops before the upload. Swallowing every delete error, as the first version
  did, let a 5xx or a rate limit publish the new tarball under the stale index.

If a `layers` job fails after its cell attached the tgz, the release carries
that platform's tgz without its layers and nothing is mirrored. Re-run the
failed job: it is what puts the layers and the index on the release, and the
`mirror-runtime` job follows once it is green. The mirror workflow only copies
what the release already holds — it cannot make a missing layer — so
`gh workflow run publish-mirror.yml -f tag=runtime-<dshVersion>` is the
backfill for a COMPLETE set whose mirror did not run, never for a missing one.
A later run's `resolve` does not reuse the set until the index is back.

## 2. Building the office payload

Why the engine is a separate artifact, where it lands on disk, why the runtime keeps a loader shim at
the kit's specifier and why the asset name and the install directory disagree are
[`../ARCHITECTURE.md`](../ARCHITECTURE.md) §4.1 — that is the design. This section is the build side.

`buildOfficePayload` assembles it (~330 MiB unpacked, ~115 MiB compressed) from the same tree into
`office-payload-<platform>-<arch>-<version>.tgz` (+ `.sha512` and an
`office-payload-<platform>-<arch>.json` sidecar) and uploads it to the same release;
`stageOfficeKitShim` stages the loader shim into the runtime, and `src/kernel/office-payload.ts` installs
the payload on demand from the 诊断 row — nothing downloads automatically.

**The kit version is PINNED** (`DESKTOP_OFFICE_KIT_VERSION` in
`scripts/kernel-line.mjs`, imported by `build-runtime.mjs` and overridden into
the assembly), and that pin is what keeps the payload version reproducible. The
kernel line declares `^0.1.1` — a floating range — so without the pin the same
source produces a runtime demanding whatever kit existed on the build DATE.
Measured on this tree: kit 0.1.2 was published 2026-09-25T16:02Z, twelve hours
after the 0.1.7-rc.2 runtime was cut, so a rebuild resolved 0.1.2 and every
installed `0.1.1-py3.12.14` payload stopped satisfying its kernel. The row then
offered a download that could only fail: release assets are named after the
KERNEL version, so the 0.1.2 requirement pointed at an asset still carrying the
0.1.1 payload.

The pin lives in `kernel-line.mjs` because it is part of the build's IDENTITY,
not a build knob: `computeSuiteVersion` hashes it, so a pin bump moves the kernel
directory name, the `bundledStamp` and the adoption decision together. Without
that, a pin-only bump would leave the stamp equal, `decideBundledAdoption` would
answer `already-adopted`, and the runtime demanding the new payload would reach
nobody — the same silent no-op the CI reuse gate compares the kit for.

Bumping the pin is therefore a two-step act, in this order:

1. Bump `DESKTOP_OFFICE_KIT_VERSION`, build, and PUBLISH the runtime. The release
   then carries an `office-payload-<platform>-<arch>.json` whose
   `payloadVersion` names the new kit.
2. Only after that artifact is public does a runtime requiring it become
   installable by existing users.

Users see the change as an UPDATE, never as a fresh install: the payload
directory is named for the kit and Python versions alone, so an unchanged kit
keeps satisfying every later kernel, and a bumped one shows the previously
installed version beside the new requirement (`installedOnDisk` in
`src/kernel/office-payload.ts`, rendered by the 诊断 row).

`buildOfficePayload` installs the closure with its own pnpm project and
`supportedArchitectures` naming the target, so a cross-target cell (win32-arm64
built on a windows x64 runner) gets ITS engine rather than the host's; a payload
without the target's engine fails the build.

A staged Python set (upstream's `primary-runtime`) rides the same artifact when
`DSH_APP_PRIMARY_RUNTIME` names one — `scripts/build-primary-runtime.mjs`
produces one per cell (win32 and darwin only: a 0.1.7 host reads a linux
manifest too, but no linux engine is staged or tested here and one would ride
~150 MB in every linux office payload), and it is what makes the host's
`load_workspace_dependencies` tool answer at all. Its inputs are pinned in
`scripts/primary-runtime-lock.json`, a MERGE of upstream's
`scripts/primary-runtime/lock.json` — 0.1.7-alpha.2 moved that file out of
`apps/desktop/scripts/` — with two additions of this repo: a win32-arm64 cell,
and the pnpm pin upstream resolves from its own workspace. Refreshing it for a
new harness line is therefore a merge, not a copy — the shared values move
together, both additions stay, and every digest is then checked against the
official source, and
`node scripts/smoke-primary-runtime.mjs <stagedDir>` proves a staged tree against
the host's own `primary-runtime.ts` — install, five paths, Python imports, Node
and pnpm versions, and the `load_workspace_dependencies` answer itself.

## 3. Line derivation and `suiteVersion`

**Line derivation**: the root `package.json` decides the dsh LINE (which spec all
`@deepseek-ai/dsh*` deps must share) and `scripts/kernel-line.mjs` reads it, maps
it to a dist-tag, and owns the suite roster + `suiteVersion`. The concrete VERSION
comes from the committed `package-lock.json` first — exactly one
`@deepseek-ai/dsh*` version must appear there, and a second one is refused, because
that is the same double-instance bug `assertLockfileCore` catches during assembly.
The dist-tag is the fallback only when the tree carries no lockfile.

Why the split matters, measured on v0.17.8 (run 40351118119): resolving the
version from the dist-tag alone meant a SUITE-ONLY release moved the KERNEL. The
plugins changed, so the runtime had to be rebuilt, and the rebuild followed `next`
to 0.2.1-rc.4 while the tree was still pinned to rc.3 — all six runtime cells then
failed the assembly audit with "two kernel versions in one tree". A release that
only touches the suite must reuse the kernel the tree already pins.

Two halves of the same failure, both now enforced:

- `build-runtime.mjs` and the workflow's `--resolve` share ONE resolver
  (`lockfileKernelVersion`), so the version the release advertises and the version
  it builds cannot diverge.
- Every `@deepseek-ai/*` peer a suite plugin declares gets an **exact override** in
  the assembly. A plugin tarball declares `^<line>` as a peer, `autoInstallPeers`
  resolves a range peer from the REGISTRY, and a glob override does not reach it
  (measured: 181 rc.4 entries with the glob alone). Turning peer installs off is
  not an option either (measured: `dsh-client-ui-primitives` and
  `dsh-client-ui-slots` vanish and the client halves stop resolving).

Moving the line is therefore two edits: bump `package.json`, and re-run
`npm install` so `package-lock.json` agrees.

**`suiteVersion` hashes plugin `package.json` versions**, not code — **any change
under `plugins/` needs a version bump in that plugin**, or CI reuses the published
runtime (shell-only releases reuse it on purpose). The patch field is a single
digit: a tenth change carries into the minor (`0.8.9` → `0.9.0`), never
`0.8.10`. `test/plugin-version-bump.test.mjs` enforces this against the newest
release tag and skips in a shallow clone.

## 4. Shell release SOP

Mechanics live in `.github/workflows/release.yml` (jobs: `prepare-release`,
`resolve`, `runtime` × 6 cells, `app` × 4 cells); the decisions:

**Before anything else — the rules that cost a release each (each is expanded
where it belongs, and each has bitten this project):**

| Rule | Why | Where |
|---|---|---|
| The `runtime-<dshVersion>` release **stays a prerelease** | `/releases/latest` resolves to the newest NON-prerelease release, and a runtime tag carries no `latest.yml` — publishing it as a normal release points the shell's own update check at a release that cannot answer it | §4.3 |
| A shell **`vX.Y.Z` tag is never re-run** | electron-builder's publish is not idempotent (422 `already_exists`); recovery is delete release + delete tag, then re-tag with the same content | §6 |
| **Publish WITH the generated notes** | `node scripts/gen-release-notes.mjs vX.Y.Z` → `release-notes.md`, then `gh release edit vX.Y.Z --draft=false --notes-file release-notes.md`. Flipping the draft without `--notes-file` leaves an EMPTY release page — measured on v0.13.2, where the notes had to be attached afterwards | §4.4–§4.5 |
| **A suite-only release must NOT move the kernel** | The plugins changed, so the runtime has to be rebuilt — and a rebuild used to re-resolve the kernel from npm, so "just a plugin fix" shipped a different kernel (v0.17.8: `next` → 0.2.1-rc.4 against a tree pinned to rc.3, six cells red). The version now comes from `package-lock.json`, and every suite kernel peer is pinned. Before tagging a suite-only release, confirm `node scripts/kernel-line.mjs --resolve` prints the version the tree already pins | §3 |
| **Never hand-dispatch `dsh_version` to force an older kernel** | Measured on v0.17.8's dispatch (run 40432607697): pinning rc.3 while `package.json` allowed `^rc.3` is not the same as pinning the tree — the assembly then inherited rc.4 through a range peer and all six cells failed. If the kernel must not move, fix the resolution (§3), do not pass a version | §3 |
| The **ModelScope mirror runs itself** when the draft is flipped to published | `.github/workflows/publish-mirror.yml` hooks `release: published`, which IS that moment (a job inside `release.yml` cannot observe it), and `MODELSCOPE_TOKEN` supplies the credentials. A manual `gh workflow run publish-mirror.yml -f tag=vX.Y.Z` is the **backfill** path (after a `503`, add `-f mode=diagnose`) — not a required step | §4.5–§4.7 |

**And know which line the release moves**: the shell's kernel channel comes from
the manifest of the kernel it bundles (`bundledKernelChannel`,
`src/main/index.ts:93`), and a user's kernel-update path is pinned to that
channel's dist-tag. So a shell released on an `alpha` bundle cannot update its
kernel past an alpha version whose runtime was never published — the artifact
probe returns early and the alternatives on other tags are never considered
(`src/kernel/manager.ts:358-364`). Shipping a shell whose bundled kernel is
`rc` (channel `beta` → dist-tag `next`) is what moves those users onto the new
line: the shell update installs the newer bundled kernel, and the channel follows
it. Backfilling an older line's runtime helps only users who do NOT take the
shell update.

1. **Bump + changelog**: `version` in `package.json`; `[Unreleased]` →
   `[vX.Y.Z]` in `CHANGELOG.md` (zh/en aligned); commit both.
2. **Tag + push** `vX.Y.Z` = the `package.json` version.
3. **Verify content before publishing** (green is not proof; the release stays a
   draft): all jobs green (prepare-release + 6 runtime + 4 app); the runtime log
   prints `Runtime artifact ready: …` **and `Office payload artifact ready: …`**
   for the intended kernel; 6 cells with sidecars matching the manifest
   `integrity` (`gh api
   repos/JochenYang/dsh-app/releases/tags/runtime-<v> --jq '.assets[].name'`).
   Each cell must carry `office-payload-<cell>-<dshVersion>.tgz` (+ `.sha512`
   and `office-payload-<cell>.json`) — without it that platform's office
   conversion has no engine at all, and nothing else in the release turns red.
   The `runtime-<dshVersion>` release **must stay prerelease** —
   `/releases/latest` resolves to the newest non-prerelease release, and a runtime
   tag has no `latest.yml`, so it would break updates.
4. **Notes**: `node scripts/gen-release-notes.mjs vX.Y.Z`; incremental, bilingual
   (zh open, English in `<details>`), generated — never hand-written HTML.
5. **Publish the draft** (`gh release edit vX.Y.Z --draft=false --notes-file
   release-notes.md`). That moment is what starts the mirror:
   `publish-mirror.yml` hooks `release: published` (a job inside `release.yml`
   cannot observe the flip, and mirroring an unreviewed draft would push every
   version that review later discards into ModelScope for good).
6. **Verify the mirror** (the run appears within seconds of step 5): Summary
   `OK` / `SKIPPED` (no token on the repo) / `FAILED` (+ backfill via
   `gh workflow run publish-mirror.yml -f tag=vX.Y.Z`), `Prune` and
   `Latest cleanup` checked, `releases/latest/` holding
   only this version + the four `latest*.yml`; a failed mirror never rolls the
   release back. Backfill the same tag with
   `gh workflow run publish-mirror.yml -f tag=vX.Y.Z` (after a `503`, add
   `-f mode=diagnose`) — runs of one tag are serialized repo-wide
   (`concurrency: publish-mirror`, `cancel-in-progress: false`), so a queued
   backfill waits instead of racing the running one.
7. **Runtime-only release**: run `npm run check:plugins -- --kernel <runtime.tgz>
   --home <the DSH_HOME, the directory holding profiles/>` first (it is not the
   profile directory itself; no `--home` → temp DSH_HOME). A separate
   `mirror-runtime` job waits for all six runtime cells and the six `layers`
   jobs, then verifies each
   cell's manifest, sha512 sidecar, layer index and office payload against what
   the tree just built before queueing the ModelScope mirror — every name on a
   runtime release is reused by a rebuild, so only content can tell this run's
   assets from a previous run's, and a cell it cannot prove turns the job red
   instead of mirroring a stale set. A dispatch-run runtime therefore no longer
   needs a manual backfill; if a mirror run failed, backfill the same way: `gh
   workflow run publish-mirror.yml -f tag=runtime-<dshVersion>`. A shell
   release's own mirror run never touches runtime assets, so "the shell mirrored
   fine" says nothing about them.

   For a user-visible plugin change declared by a changeset, this is only the
   runtime leg of the release. After all six cells and the runtime mirror pass,
   continue with steps 1–6 above: bump the root shell version, fold the changeset
   into `CHANGELOG.md`, generate release notes, then tag and publish the shell
   release. The shell `resolve` job sees the already-published suite version and
   skips the runtime matrix; the app jobs publish installers carrying that
   runtime. `shell: none` records that no shell source changed, not that the
   changelog or shell release is omitted.

## 5. Mirror and layer facts

Mirror internals: `.github/scripts/mirror_release.py` (+ tests).
`keep_versions` default 10 governs `archive/`/`prerelease/`; `latest/` is
converged to the last upload, so **the archive is the rollback source**; deletes
use allowlists/single-file guards. Runtime assets go under
`releases/runtime/<tag>/`, never into `versions.json`/`latest/`, prune on
`keep_runtime_versions` default **3**, with a disjoint `<tag>/<file>` delete
allowlist validated before the first delete.

Layers: five + one index per cell; names are the cache keys
(`node`/`vendor`/`meta` content-addressed, `dsh`/`suite` version-addressed); the
client prefers layers and falls back to the tarball; digests
official-first/fail-closed/ModelScope-never; `cleanup()` keeps
`<userData>/kernel/layers/` and drops only unreferenced layers. `node` also
carries `runtime/pnpm` (the tree's bundled package manager), so a pnpm bump
renames that layer on its own — and any runtime entry no layer claims fails
`split-runtime-layers.mjs`'s own re-assembly check.

The office payload is part of the runtime set the mirror requires: the script
reads each cell's manifest and demands all three payload assets for every cell
once any manifest declares an `officePayload` block (so an engine-less release
still mirrors, but a failed payload upload does not), and both the workflow's
wait loop and `release.yml`'s resolve assertion name the same trio — a mirror
without it leaves that cell's office conversion a permanent 404 while the
runtime install looks healthy.

## 6. Failure recovery

**Never re-run a tag** — electron-builder's publish is not idempotent (422
`already_exists`); delete release + tag, then re-tag:

```sh
gh api -X DELETE repos/JochenYang/dsh-app/releases/<id>
git tag -d vX.Y.Z && git push origin :refs/tags/vX.Y.Z
```

Publishing a FRESH version number cannot collide: `prepare-release` creates an
empty draft, so the 422 only ever appears on a second upload into a release that
already holds the asset.

Runtime tags re-upload with `--clobber` and are safe to re-run. `gh run rerun
<run> --failed` re-executes the ORIGINAL commit (flakes only; a fix needs
`workflow_dispatch`). Never two writers on one runtime tag: check no other
`release.yml` run is active and `git log origin/main..HEAD` is empty.

**A re-run cascades into the app jobs.** `gh run rerun --failed` is documented
as "rerun only failed jobs, **including dependencies**", and measured on run
35450267252 (2026-09-19): one flaked `runtime` cell was re-run and all four
`app` jobs ran again with it — they started at 15:31:18 having already succeeded
at 15:19. Their electron-builder publish then re-uploaded assets already on the
draft; the Linux and Windows cells took the `overwrite published file …
reason=already exists` branch and passed, the macOS cell died on the 422 above.

So decide by whether the app jobs have already uploaded:

1. **`app` still running, or never started** — a re-run is safe.
2. **`app` already succeeded** — do NOT re-run. Either accept the red cell and
   verify content per §4.3 instead, or take the delete-and-re-tag path above. A
   failed `app` job is not evidence of a missing asset: on that run the macOS
   job died after its four installers and `latest-mac.yml` were already in
   place, and their digests matched.
3. **`gh run rerun --job <databaseId>`** (`databaseId`, not the browser URL's
   job number) is the narrower flag, but its help carries the same "including
   dependencies" wording and its cascade behaviour is UNVERIFIED — treat it as
   a re-run, not as a single-job escape hatch.
