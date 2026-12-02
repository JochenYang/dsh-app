#!/usr/bin/env node
// Shared esbuild recipe for the brand suite's node:test suites (@dsh-app/*).
//
// Every plugin runs the same pipeline: bundle tests/*.test.ts into
// .test-dist/ (type-only framework imports stripped, so the suites need no
// kernel) and hand the bundles to `node --test`. Per-plugin
// scripts/test.mjs files are thin wrappers around runSuiteTests below; only
// the two deltas a plugin actually needs live in the wrapper:
//   banner      - the createRequire handoff a bundled CommonJS dependency
//                 needs (image, pdf, ppt, market, presets);
//   stubModules - an esbuild alias for a kernel package the tests cannot
//                 load (swarm, workbench).
//
// Run from anywhere; esbuild resolves relative to THIS file, out of
// dsh-app/node_modules (the convention build-lib.mjs already relies on):
//   node plugins/plugin-<name>/scripts/test.mjs
import { buildSync } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { readdirSync, rmSync, existsSync } from 'node:fs'
import { basename, join } from 'node:path'

// The ESM require handoff for a plugin whose bundled dependency is CommonJS:
// its internal require('zlib') would otherwise hit esbuild's shim and throw at
// load time. This is the same text the host build prepends to lib/index.js,
// and all five plugins that need it used it verbatim.
export const CREATE_REQUIRE_BANNER = {
  js: "import { createRequire as __createRequire } from 'node:module';\nvar require = __createRequire(import.meta.url);",
}

// Bundle the plugin's tests and run them.
// Options: { banner, stubModules } - see the file header.
//   stubModules: { '@scope/package': 'stub-file.mjs' } - each stub file is
//   resolved beside the plugin's test.mjs (its scripts/ directory).
export function runSuiteTests(here, options = {}) {
  const { banner, stubModules = {} } = options
  const pluginRoot = join(here, '..')
  const testsDir = join(pluginRoot, 'tests')
  const outDir = join(pluginRoot, '.test-dist')

  // esbuild writes the bundles it builds and leaves everything else, so a bundle
  // whose source file was deleted stays behind and keeps running. Measured: a
  // deleted test reported a failure against a fixture that no longer existed
  // (plugin-sidebar's zz-measure bundle survived its source and failed with
  // ENOENT). The guard is kept even though `force: true` makes an absent
  // directory safe: three wrappers called rmSync bare and behaved identically,
  // and one (codegraph) never cleared the directory, so the shared recipe
  // clears it for every plugin.
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true })

  const entryPoints = readdirSync(testsDir)
    .filter(name => name.endsWith('.test.ts'))
    .map(name => join(testsDir, name))

  buildSync({
    entryPoints,
    bundle: true,
    platform: 'node',
    format: 'esm',
    outdir: outDir,
    outExtension: { '.js': '.test.mjs' },
    ...(banner ? { banner } : {}),
    ...(Object.keys(stubModules).length > 0
      ? { alias: Object.fromEntries(Object.entries(stubModules).map(([specifier, file]) => [specifier, join(here, file)])) }
      : {}),
    logLevel: 'error',
  })

  // Run the bundles THIS build produced, by name, rather than whatever the
  // directory happens to hold. esbuild never removes an output whose source is
  // gone, and three wrappers used to scan .test-dist/ for `*.test.mjs`; that is
  // the same set only because the clean above is unconditional.
  const bundles = entryPoints.map(entry => join(outDir, `${basename(entry, '.test.ts')}.test.test.mjs`))
  execFileSync(process.execPath, ['--test', ...bundles], { stdio: 'inherit' })
}
