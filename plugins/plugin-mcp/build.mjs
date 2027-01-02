#!/usr/bin/env node
// Builds the MCP migration plugin's host half via the shared suite recipe
// (host only: it registers no client module).
//
// Run from the dsh-app root (esbuild resolves out of dsh-app/node_modules):
//   node plugins/plugin-mcp/build.mjs
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildHostOnly } from '../build-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))

await buildHostOnly(here, '@dsh-app/plugin-mcp')
