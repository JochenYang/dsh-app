/**
 * DSH APP MCP migration — host half.
 *
 * This plugin used to be the suite's MCP settings page. On the 0.4.0-rc.2 line
 * the kernel's own Connectors tab manages custom MCP servers (add, edit,
 * test, import, switch, remove, OAuth accounts), so the page is retired and
 * the row `client-ui-connectors` is mounted instead (see the suite overlay).
 * What remains are the two one-time moves that bring a user's servers to where
 * that tab can see them — both run at every start and do nothing once done:
 *
 * 1. The retired `$DSH_HOME/storages/dsh-app-plugin-mcp/servers.json` is
 *    imported into the `mcp-manager` row's `config.servers` (legacy.ts).
 * 2. Every `config.servers` entry the profile wrote is moved onto a loader row
 *    of its own (rows.ts) — the tab lists rows only.
 *
 * BOTH are held back while the shared home patch (`$DSH_HOME/cordis.patch.yml`)
 * overrides the `mcp-manager` row: the kernel's editor would write that row to
 * the home patch, the file every profile of this installation shares, and the
 * check runs before the legacy import for the same reason as before the row
 * migration — the import writes that row too.
 *
 * Both kernel services are read structurally and waited for with a scoped
 * inject: a kernel without them simply never runs the migrations, and the boot
 * never fails because of this plugin. `enabled: false` in this plugin's own
 * config holds both back.
 *
 * @module @dsh-app/plugin-mcp
 */

import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { importLegacyServers } from './legacy.ts'
import { HOME_PATCH_FILENAME, HomeOverrideError, homeFileOverridesManager, moveServersOntoRows, type PluginManagerLike, refuseHomeTarget } from './rows.ts'
import { McpStore, type ConfigEditorLike } from './store.ts'

export const name = 'plugin-mcp'

/** Config: this plugin's own switch, plus where the pre-0.2.2 file lived. */
export interface Config {
  /** Master switch: false holds both migrations back until an enabled start. */
  enabled: boolean
  /** Absolute directory of the legacy store; empty → $DSH_HOME/storages/dsh-app-plugin-mcp. */
  storePath: string
}

export const Config: z<Config> = z.object({
  enabled: z.boolean().default(true),
  storePath: z.string().default(''),
})

/**
 * The kernel's own notion of the harness home: the `profileContext` it booted
 * with when it publishes one (the editor reads the home patch from there),
 * else the `DSH_HOME` this plugin's storage already resolves through.
 * @param scope - the context the services were injected into.
 * @returns absolute directory of the harness home.
 */
function homeOf(scope: Context): string {
  const published = (scope.get('profileContext') as { home?: unknown } | undefined)?.home
  return typeof published === 'string' && published.trim() !== '' ? published : resolveDshHome()
}

/**
 * Host apply: run the two one-time migrations once the kernel services exist.
 *
 * @param ctx - the host plugin context.
 * @param config - validated plugin config.
 */
export function apply(ctx: Context, config: Config): void {
  const log = ctx.logger(name)

  if (!config.enabled) {
    log.info('mcp: plugin disabled by config; the migrations wait for an enabled start')
    return
  }

  ctx.inject(['configEditor', 'pluginManager'], (scope) => {
    const editor = scope.get('configEditor') as ConfigEditorLike
    const plugins = scope.get('pluginManager') as PluginManagerLike
    const home = homeOf(scope)
    const dir = config.storePath !== '' ? config.storePath : join(home, 'storages', 'dsh-app-plugin-mcp')
    const homePatchFile = join(home, HOME_PATCH_FILENAME)
    void (async () => {
      // Before either migration touches the `mcp-manager` row: with the home
      // patch overriding that row, every write to it — the legacy import's
      // included — lands in the file every profile shares.
      if (homeFileOverridesManager(homePatchFile)) {
        log.warn(`mcp: held back — the home patch configures the mcp-manager row (${homePatchFile}); `
          + 'neither the legacy import nor the row migration runs, and servers configured there are shared by every profile')
        return
      }
      await importLegacyServers(new McpStore(() => editor, () => refuseHomeTarget(homePatchFile)), join(dir, 'servers.json'), (message) => {
        if (message.includes('imported')) log.info(message)
        else log.warn(message)
      })
      await moveServersOntoRows({
        editor,
        plugins,
        stateFile: join(dir, 'row-migration.json'),
        homePatchFile,
        log: (message) => { log.info(message) },
        warn: (message) => { log.warn(message) },
      })
    })().catch((error: unknown) => {
      // The legacy import's write refused its target: the home patch came to
      // configure the row between the check above and the write. Nothing was
      // written and the legacy file was not retired; the next start retries.
      if (error instanceof HomeOverrideError) {
        log.warn(`mcp: held back — ${error.message}; the legacy file stays and the next start retries`)
        return
      }
      log.warn(`mcp: a migration did not finish: ${(error as Error).message}`)
    })
  })
}
