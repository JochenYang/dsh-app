#!/usr/bin/env node
/**
 * Bundles the node:test suites with esbuild (TS, type-only framework imports
 * stripped) into .test-dist/ and runs them with `node --test`.
 *
 * Run from anywhere:
 *   node plugins/plugin-swarm/scripts/test.mjs
 * or inside the plugin:
 *   npm test
 */
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runSuiteTests } from '../../test-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))

// Identity-brand stub — see stub-dsh-session.mjs.
runSuiteTests(here, {
  stubModules: { '@deepseek-ai/dsh-session': 'stub-dsh-session.mjs' },
})
