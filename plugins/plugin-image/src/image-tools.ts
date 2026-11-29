/**
 * The image tools: status, generation, inspection.
 *
 * One capability, every consumer: a deck, a document, a web page or a game
 * asset asks `image_generate` for a workspace file. Generation writes ONE image
 * under the workspace path fence (no project layer, no remote URL accepted from
 * the model), and the provider's endpoint is the only network destination — it
 * comes from the user's settings, never from a prompt.
 *
 * `image_inspect` exists so a text-only model can place native text over a
 * generated plate: it answers the field colour, a borrowable palette and the
 * quiet regions.
 *
 * @module @dsh-app/plugin-image/image-tools
 */

import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import path from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'
import { configProblem, configuredRatios, defaultProfile, endpointLabel, findProfile, IMAGE_RATIOS } from './image-config.ts'
import type { ImageRatio } from './image-config.ts'
import { generateImage } from './image-generate.ts'
import { imageInfo } from './image-info.ts'
import { inspectImage } from './image-inspect.ts'
import { existingWorkspaceImage, imageFileRelative, writableWorkspaceImage } from './image-paths.ts'
import type { ImageStore } from './image-store.ts'
import { workspaceRootOf } from './workspace.ts'

/** One reference image's bytes are capped well below the provider's own limit. */
const MAX_REFERENCE_BYTES = 8 * 1024 * 1024
/** Inspect reads a plate, not a video; 32 MiB is generous for a 4K PNG. */
const MAX_INSPECT_BYTES = 32 * 1024 * 1024

/** Shared output declaration: lossless JSON, rendered as model-facing text. */
const OUTCOME_OUTPUT = {
  schema: { type: 'json' },
  render: (_args: unknown, value: unknown) => [{ type: 'text' as const, text: JSON.stringify(value) }],
} satisfies {
  schema: { type: 'json' }
  render(args: unknown, value: unknown): { type: 'text', text: string }[]
}

/** Tool-level failure value: Chinese, one actionable message. */
function failed(message: string): JsonValue {
  return { status: 'error', error: message } as unknown as JsonValue
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/** The extension a generated format must use, or undefined for an unknown one. */
function extensionFor(mime: string): readonly string[] | undefined {
  switch (mime) {
    case 'image/png': return ['.png']
    case 'image/jpeg': return ['.jpg', '.jpeg']
    case 'image/gif': return ['.gif']
    case 'image/webp': return ['.webp']
    default: return undefined
  }
}

/**
 * Register the image tools.
 * @param ctx - host plugin context (tools service).
 * @param store - the persisted image configuration.
 * @returns the exact disposer.
 */
export function registerImageTools(ctx: Context, store: ImageStore): () => void {
  const disposers: (() => void)[] = []

  disposers.push(ctx.tools.register(defineTool({
    name: 'image_status',
    description:
      'Report the configured image profiles: the default id, and for each profile its model, endpoint host '
      + 'and aspect ratios. Call this before proposing an image-first workflow; a task can always continue '
      + 'without images.',
    parameters: {},
    output: OUTCOME_OUTPUT,
    async execute(): Promise<JsonValue> {
      const config = store.get()
      const fallback = defaultProfile(config)
      const problem = configProblem(fallback)
      return {
        configured: problem === undefined,
        defaultProfileId: config.defaultProfileId,
        ...(problem === undefined ? {} : { reason: problem }),
        profiles: config.profiles.map((profile) => {
          const profileProblem = configProblem(profile)
          return {
            id: profile.id,
            name: profile.name,
            model: profile.model,
            default: profile.id === config.defaultProfileId,
            ratios: configuredRatios(profile.template),
            endpoint: endpointLabel(profile.template),
            ready: profileProblem === undefined,
            ...(profileProblem === undefined ? {} : { reason: profileProblem }),
          }
        }),
      } as unknown as JsonValue
    },
  })))

  disposers.push(ctx.tools.register(defineTool({
    name: 'image_generate',
    description:
      'Generate ONE image (illustration, icon, background, texture, mockup) with a user-configured '
      + 'image profile and write it to a workspace-relative path. `profile` picks a named configuration; '
      + 'omitted uses the default one. Use `size` for a provider-specific size token, or `ratio` for one of '
      + 'the configured ratios. A reference image is a workspace-relative file. The output extension must '
      + 'match the returned format; a mismatch is corrected and reported.',
    parameters: {
      prompt: { type: 'string', required: true, description: '画面描述：这张图要画什么。' },
      output: { type: 'string', required: true, description: '工作区相对路径，扩展名必须是图片（.png/.jpg/.jpeg/.gif/.webp）。' },
      profile: { type: 'string', description: '可选的配置 id（见 image_status）；省略时用默认配置。' },
      ratio: { type: 'string', enum: [...IMAGE_RATIOS], description: '目标画幅比例；省略时用 16:9。' },
      size: { type: 'string', description: '可选的 provider 尺寸 token（如 1024x1024）；给了它就不再查 ratio 的尺寸。' },
      reference: { type: 'string', description: '可选的参考图，工作区相对路径；用于保持画风或做变体。' },
      model: { type: 'string', description: '可选的本次模型覆盖；省略时用所选配置的模型 ID。' },
      overwrite: { type: 'boolean', description: '目标已存在时必须显式传 true 才会覆盖。' },
    },
    output: OUTCOME_OUTPUT,
    async execute(args, exec: ToolRunContext): Promise<JsonValue> {
      const {
        prompt,
        output,
        profile: profileArg,
        ratio,
        size,
        reference,
        model,
        overwrite,
      } = args as Record<string, unknown>
      const workspace = workspaceRootOf(exec)
      if ('reason' in workspace) return failed(workspace.reason)
      if (typeof prompt !== 'string' || prompt.trim() === '') return failed('prompt：不能为空')
      const ratioValue = ratio ?? '16:9'
      if (typeof ratioValue !== 'string' || !(IMAGE_RATIOS as readonly string[]).includes(ratioValue)) {
        return failed(`ratio：必须是 ${IMAGE_RATIOS.join('、')} 之一`)
      }
      if (size !== undefined && (typeof size !== 'string' || size.trim() === '' || size.length > 32)) {
        return failed('size：必须是非空字符串，且不超过 32 个字符')
      }
      const config = store.get()
      const requestedProfile = typeof profileArg === 'string' && profileArg.trim() !== ''
        ? profileArg.trim()
        : config.defaultProfileId
      const selected = findProfile(config, requestedProfile)
      if (selected === undefined) {
        return failed(`profile：未知配置 ${requestedProfile}；可用：${config.profiles.map(entry => entry.id).join('、')}`)
      }
      try {
        const outputRelative = imageFileRelative(output, 'output')
        const target = await writableWorkspaceImage(workspace.root, outputRelative, 'output')
        const existing = await lstat(target).catch(() => undefined)
        if (existing !== undefined) {
          if (overwrite !== true) throw new Error(`output：${outputRelative} 已存在；确认覆盖时传 overwrite: true`)
          if (!existing.isFile() || existing.isSymbolicLink()) throw new Error('output：目标不是普通文件')
        }

        let referenceDataUrl: string | undefined
        if (reference !== undefined) {
          if (typeof reference !== 'string' || reference.trim() === '') throw new Error('reference：必须是非空的工作区相对路径')
          const referenceRelative = imageFileRelative(reference, 'reference')
          const referencePath = await existingWorkspaceImage(workspace.root, referenceRelative, 'reference')
          const metadata = await lstat(referencePath)
          if (metadata.size > MAX_REFERENCE_BYTES) throw new Error(`reference：参考图超过 ${String(MAX_REFERENCE_BYTES)} 字节上限`)
          const bytes = await readFile(referencePath)
          const info = imageInfo(bytes)
          if (info === undefined) throw new Error('reference：参考图不是可识别的图片')
          referenceDataUrl = `data:${info.mime};base64,${bytes.toString('base64')}`
        }

        const result = await generateImage({
          profile: selected,
          prompt,
          ratio: ratioValue as ImageRatio,
          ...(typeof size === 'string' ? { sizeOverride: size } : {}),
          ...(referenceDataUrl === undefined ? {} : { referenceDataUrl }),
          ...(typeof model === 'string' && model.trim() !== '' ? { model } : {}),
        })

        // The provider decides the format, and the model cannot know it before
        // paying for the call. A wrong extension is corrected to the real one
        // (and reported), rather than throwing the paid bytes away.
        const allowed = extensionFor(result.mime)
        if (allowed === undefined) throw new Error(`生成了不支持的图片格式：${result.mime}`)
        const extension = path.posix.extname(outputRelative).toLowerCase()
        let finalRelative = outputRelative
        let warning: string | undefined
        if (!allowed.includes(extension)) {
          finalRelative = `${outputRelative.slice(0, outputRelative.length - extension.length)}${allowed[0]}`
          warning = `output：扩展名已按实际格式 ${result.mime} 从 ${extension} 改为 ${allowed[0]}`
        }
        const finalTarget = finalRelative === outputRelative
          ? target
          : await writableWorkspaceImage(workspace.root, finalRelative, 'output')
        if (finalTarget !== target) {
          const corrected = await lstat(finalTarget).catch(() => undefined)
          if (corrected !== undefined) {
            if (overwrite !== true) throw new Error(`output：${finalRelative} 已存在；确认覆盖时传 overwrite: true`)
            if (!corrected.isFile() || corrected.isSymbolicLink()) throw new Error('output：目标不是普通文件')
          }
        }

        await mkdir(dirname(finalTarget), { recursive: true })
        await writeFile(finalTarget, result.bytes, { mode: 0o644 })
        return {
          status: 'ok',
          path: finalRelative,
          mime: result.mime,
          width: result.width,
          height: result.height,
          bytes: result.bytes.byteLength,
          elapsedMs: result.elapsedMs,
          endpoint: result.endpoint,
          ...(warning === undefined ? {} : { warning }),
        } as unknown as JsonValue
      } catch (cause) {
        return failed(messageOf(cause))
      }
    },
  })))

  disposers.push(ctx.tools.register(defineTool({
    name: 'image_inspect',
    description:
      'Measure one workspace image before placing native text on it: dominant field colour, a small palette '
      + 'with shares, and the quiet regions (column/row, fraction bounds, suggested ink and contrast). '
      + 'Supports PNG and JPEG. Use the result to set a page background, borrow accent colours, and keep '
      + 'text inside a safe area instead of guessing.',
    parameters: {
      src: { type: 'string', required: true, description: '工作区相对图片路径；取色与安全区只支持 .png/.jpg/.jpeg。' },
    },
    output: OUTCOME_OUTPUT,
    async execute(args, exec: ToolRunContext): Promise<JsonValue> {
      const { src } = args as Record<string, unknown>
      const workspace = workspaceRootOf(exec)
      if ('reason' in workspace) return failed(workspace.reason)
      try {
        const source = imageFileRelative(src, 'src')
        const target = await existingWorkspaceImage(workspace.root, source, 'src')
        const metadata = await lstat(target)
        if (metadata.size > MAX_INSPECT_BYTES) throw new Error(`src：图片超过 ${String(MAX_INSPECT_BYTES)} 字节上限`)
        const bytes = await readFile(target)
        const inspection = inspectImage(bytes)
        return { src: source, ...inspection } as unknown as JsonValue
      } catch (cause) {
        return failed(messageOf(cause))
      }
    },
  })))

  return () => { for (const dispose of disposers) dispose() }
}
