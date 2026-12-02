#!/usr/bin/env node
/**
 * Bundles the node:test suites with esbuild (TS, type-only framework imports
 * stripped) into .test-dist/ and runs them with `node --test`.
 *
 * Run from anywhere:
 *   node plugins/plugin-image/scripts/test.mjs
 * or inside the plugin:
 *   npm test
 */
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CREATE_REQUIRE_BANNER, runSuiteTests } from '../../test-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))

// The bundled CJS deps (pngjs, jpeg-js) call require() for node builtins
// (zlib, buffer) at decode time; ESM output has no require, so hand one over —
// the same fix the host build applies post-build.
runSuiteTests(here, { banner: CREATE_REQUIRE_BANNER })
