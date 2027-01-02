#!/usr/bin/env node
// Builds the MCP migration plugin's host half via the shared suite recipe
// (host only: it registers no client module).
//
// `yaml` matches none of the external filters, so it is bundled INTO
// lib/index.js. It is CommonJS and calls require() for a node builtin at load
// time; the host half is ESM, where `require` does not exist and esbuild's
// fallback shim throws. The shared recipe has no host-banner hook, so this
// wrapper prepends the standard createRequire handoff to the built file after
// the build — the same fix plugin-market and plugin-pdf use.
//
// Run from the dsh-app root (esbuild resolves out of dsh-app/node_modules):
//   node plugins/plugin-mcp/build.mjs
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildHostOnly } from '../build-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))

await buildHostOnly(here, '@dsh-app/plugin-mcp')

// ESM require handoff for the bundled CJS dependency (idempotent).
const indexFile = join(here, 'lib', 'index.js')
const requireBanner =
  "import { createRequire as __createRequire } from 'node:module';\n"
  + 'var require = __createRequire(import.meta.url);\n'
const code = await readFile(indexFile, 'utf8')
if (!code.startsWith(requireBanner)) {
  await writeFile(indexFile, requireBanner + code)
}
console.log('patched lib/index.js with ESM require handoff')
