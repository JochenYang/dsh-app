#!/usr/bin/env node
// Shared esbuild recipe for the brand suite plugins (@dsh-app/*).
//
// Every dual-face plugin bundles the same two halves:
//   lib/index.js  - the host half (Node), bundled with the framework
//                   imports EXTERNAL (they resolve from the profile's
//                   node_modules at load time).
//   lib/client.js - the browser half, wrapped in the
//                   window.__ModuleLoader__.load({ id, factory }) closure
//                   the dsh web client loader expects.
//
// Per-plugin build.mjs files are thin wrappers around buildDual /
// buildHostOnly below; only the plugin id and the small option deltas
// (css bundling, cordis externality, extra externals, host target, and the
// framework packages the client half must bundle instead of externalize) live
// in the wrapper.
//
// Run from the dsh-app root (esbuild resolves out of dsh-app/node_modules):
//   node plugins/plugin-<name>/build.mjs
import { build } from 'esbuild'
import { join } from 'node:path'

/** A package name as an exact regex (the dots and slashes are literal). */
function escapeRegExp(spec) {
  return spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// esbuild plugin marking every framework import external: the composed
// loader's module table answers these specifiers at runtime, so inlining
// them would duplicate runtime instances (cordis, react) or require a
// specifier the table cannot answer.
//
// `inline` names the exceptions. The browser module table answers only the
// packages a Web composition materialized; a `require` for any OTHER
// `@deepseek-ai/*` specifier throws `missed the module table` at load. A
// package this suite uses that is not in the table therefore has to travel
// inside the bundle — the kernel does the same through its own inline list.
// Only the entry named here (and its subpaths) is bundled; everything else
// under `@deepseek-ai/` stays external, and its own dependencies (which are
// not framework packages) are bundled by esbuild's default resolution.
export function externalFramework(extraFilters = [], withCordis = true, inline = []) {
  const inlineFilters = inline.map((spec) => new RegExp(`^${escapeRegExp(spec)}(?:/|$)`, 'u'))
  return {
    name: 'external-framework',
    setup(b) {
      b.onResolve({ filter: /^@deepseek-ai\// }, (a) => {
        if (inlineFilters.some((re) => re.test(a.path))) return null
        return { path: a.path, external: true }
      })
      if (withCordis) {
        b.onResolve({ filter: /^@cordisjs\// }, (a) => ({ path: a.path, external: true }))
      }
      b.onResolve({ filter: /^react(\/|$)/ }, (a) => ({ path: a.path, external: true }))
      b.onResolve({ filter: /^react-dom(\/|$)/ }, (a) => ({ path: a.path, external: true }))
      for (const filter of extraFilters) {
        b.onResolve({ filter }, (a) => ({ path: a.path, external: true }))
      }
    },
  }
}

// Closure-factory handoff consumed by the vendored client module loader.
function clientBanner(id) {
  return {
    js: [
      'window.__ModuleLoader__.load({ id: ' + JSON.stringify(id) + ', factory: (require) => {',
      'var module = { exports: {} };',
      'var exports = module.exports;',
    ].join('\n'),
  }
}

// Bundle the host half (src/index.ts) into lib/index.js.
export async function buildHost(here, options = {}) {
  const { target = 'node20', external = externalFramework() } = options
  await build({
    entryPoints: [join(here, 'src', 'index.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target,
    plugins: [external],
    outfile: join(here, 'lib', 'index.js'),
    logLevel: 'warning',
  })
}

// Bundle the browser half (src/client.ts) into lib/client.js.
export async function buildClient(here, id, options = {}) {
  const { css = false, svg = false, external = externalFramework() } = options
  // One loader table, built up: two spread keys of the same name would silently
  // drop the first, so a plugin that wants both gets both.
  const loader = {
    ...(css ? { '.css': 'text' } : {}),
    ...(svg ? { '.svg': 'dataurl' } : {}),
  }
  await build({
    entryPoints: [join(here, 'src', 'client.ts')],
    bundle: true,
    format: 'cjs',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    ...(Object.keys(loader).length > 0 ? { loader } : {}),
    plugins: [external],
    outfile: join(here, 'lib', 'client.js'),
    banner: clientBanner(id),
    footer: { js: '\nreturn module.exports;\n} });' },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
  })
}

// Standard dual-face plugin: host half + browser half.
// Options: { cordis, css, svg, extra, hostTarget, inline } - see externalFramework.
// `inline` applies to the CLIENT half only: the host half resolves every
// framework package from the profile's node_modules at load time, where
// nothing is missing.
export async function buildDual(here, id, options = {}) {
  const { cordis = true, css = false, svg = false, extra = [], hostTarget = 'node20', inline = [] } = options
  await buildHost(here, { target: hostTarget, external: externalFramework(extra, cordis) })
  await buildClient(here, id, { css, svg, external: externalFramework(extra, cordis, inline) })
  console.log('built ' + id + ': lib/index.js + lib/client.js')
}

// Host-only plugin (no client half — a plugin whose whole surface is host rows
// and LLM tools).
export async function buildHostOnly(here, id, options = {}) {
  const { extra = [], hostTarget = 'node20' } = options
  await buildHost(here, { target: hostTarget, external: externalFramework(extra) })
  console.log('built ' + id + ': lib/index.js')
}
