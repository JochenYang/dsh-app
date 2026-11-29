/**
 * DSH APP image plugin — host half.
 *
 * Named image profiles, each a user-owned request template (endpoint, model,
 * write-only key, headers/body/response mapping), with one selected as the
 * default. Every consumer — a deck, a document, a web page, a game asset —
 * calls the same tools:
 *
 *   1. `image_status`   — the profiles, the default, and each one's readiness.
 *   2. `image_generate` — one image into a workspace path; optional `profile`.
 *   3. `image_inspect`  — field colour, palette and quiet regions of an image.
 *
 * The configuration is edited in the 图像生成 settings section at order 16 and
 * stored at `<DSH_HOME>/storages/dsh-app-plugin-image/image.json`. The HTTP
 * shape varies per provider, so the template stays configurable; the key is
 * write-only and may be an `$ENV:NAME` reference.
 *
 * Presentation is a consumer, not the owner: `plugin-ppt`'s skill calls these
 * tools for text-free background plates, while any other task calls them for
 * its own assets.
 *
 * @module @dsh-app/plugin-image
 */

import type { Context } from '@deepseek-ai/cordis'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
// Type-only: pulls the tools Context merge (ctx.tools) into scope.
import type {} from '@deepseek-ai/dsh-tools'
// Type-only: pulls the connection Context merge (ctx.connection) into scope.
import type {} from '@deepseek-ai/dsh-client-connection'
import { ImageStore } from './image-store.ts'
import { registerImageRoutes } from './image-routes.ts'
import { registerImageTools } from './image-tools.ts'

export const name = 'plugin-image'

/** The tools registry and the Connection exact-Fetch registry. */
export const inject = ['tools', 'connection']

/**
 * Host apply: load the configuration once, then register the tools and routes.
 * @param ctx - the host plugin context.
 */
export function apply(ctx: Context): void {
  const log = ctx.logger(name)
  const store = new ImageStore(resolveDshHome(), log)
  store.load()

  ctx.effect(() => registerImageTools(ctx, store), 'plugin-image: tools')
  ctx.effect(() => registerImageRoutes(ctx.connection.fetch, store), 'plugin-image: routes')
}
