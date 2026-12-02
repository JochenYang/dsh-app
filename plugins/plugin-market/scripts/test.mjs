#!/usr/bin/env node
/**
 * Bundles the node:test suites with esbuild (TS, type-only framework imports
 * stripped) into .test-dist/ and runs them with `node --test`.
 *
 * Run from anywhere:
 *   node plugins/plugin-market/scripts/test.mjs
 * or inside the plugin:
 *   npm test
 */
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CREATE_REQUIRE_BANNER, runSuiteTests } from '../../test-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))

// The host half pulls in `yaml` (CommonJS, via src/skills.ts). Bundled into an
// ESM output its internal `require('process')` hits esbuild's shim and throws
// at load time, so every test file gets the same createRequire handoff the
// plugin's own build prepends to lib/index.js.
runSuiteTests(here, { banner: CREATE_REQUIRE_BANNER })
