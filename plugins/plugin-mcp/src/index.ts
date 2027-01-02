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
 *    of its own (rows.ts) — the tab lists rows only. Servers configured in the
 *    shared home patch (`$DSH_HOME/cordis.patch.yml`) are left alone: moving
 *    them would take them from every other profile.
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
import { moveServersOntoRows, type PluginManagerLike } from './rows.ts'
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
 * Host apply: run the two one-time migrations once the kernel services exist.
 *
 * @param ctx - the host plugin context.
 * @param config - validated plugin config.
 */
export function apply(ctx: Context, config: Config): void {
  const log = ctx.logger(name)
  const dir = config.storePath !== '' ? config.storePath : join(resolveDshHome(), 'storages', 'dsh-app-plugin-mcp')

  if (!config.enabled) {
    log.info('mcp: plugin disabled by config; the migrations wait for an enabled start')
    return
  }

  ctx.inject(['configEditor', 'pluginManager'], (scope) => {
    const editor = scope.get('configEditor') as ConfigEditorLike
    const plugins = scope.get('pluginManager') as PluginManagerLike
    void (async () => {
      await importLegacyServers(new McpStore(() => editor), join(dir, 'servers.json'), (message) => {
        if (message.includes('imported')) log.info(message)
        else log.warn(message)
      })
      await moveServersOntoRows({
        editor,
        plugins,
        stateFile: join(dir, 'row-migration.json'),
        // The layer every profile shares: a `mcp-manager` row there makes the
        // editor's write target that file, and the migration is held back.
        homePatchFile: join(resolveDshHome(), 'cordis.patch.yml'),
        log: (message) => { log.info(message) },
        warn: (message) => { log.warn(message) },
      })
    })().catch((error: unknown) => {
      log.warn(`mcp: a migration did not finish: ${(error as Error).message}`)
    })
  })
}
