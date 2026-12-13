#!/usr/bin/env node
/**
 * Bundles the node:test suites with esbuild (TS, type-only framework imports
 * stripped) into .test-dist/ and runs them with `node --test`.
 *
 * Run from anywhere:
 *   node plugins/plugin-workbench/scripts/test.mjs
 * or inside the plugin:
 *   npm test
 */
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runSuiteTests } from '../../test-lib.mjs'

const here = dirname(fileURLToPath(import.meta.url))

// The primitives package is a browser bundle (clsx, CSS modules, dynamic
// shikijs) that neither esbuild nor node can load from here, and
// `tests/client-entry.test.ts` reaches it through the Creator row. The build
// path does not need this: `buildClient` marks every `@deepseek-ai/*`
// external. See the stub's own header.
//
// The key is the `/client` specifier, which is what the sources import since
// the 0.2.3 line made the package a dynamic plugin package. esbuild's alias
// matches a key exactly or as a `key/` prefix, and the prefix form would turn
// this import into `<stub file>/client` — a path that does not exist.
runSuiteTests(here, {
  stubModules: { '@deepseek-ai/dsh-client-ui-primitives/client': 'stub-dsh-client-ui-primitives.mjs' },
})
