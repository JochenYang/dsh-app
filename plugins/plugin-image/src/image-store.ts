/**
 * The persisted image-generation configuration:
 * `$DSH_HOME/storages/dsh-app-plugin-image/image.json`.
 *
 * The capability moved out of the presentation plugin, so a configuration a
 * user already saved under `dsh-app-plugin-ppt` is read once as a fallback
 * when the new file is absent; the first save writes the new path and the old
 * file is left untouched, which keeps a rollback to the previous runtime
 * working.
 *
 * Reads validate and DEGRADE — a hand-edited typo falls back to the default
 * template with a log line instead of taking the settings page down. The one
 * exception is a file that EXISTS but cannot be read (EACCES, EISDIR, a lock):
 * degrading there would let the next save overwrite a configuration nobody
 * could read, so it is remembered and `save` refuses until the file is fixed.
 *
 * Writes go through `writeFileAtomic` (random temp name, failure cleanup,
 * Windows EPERM/EACCES/EBUSY retry) with `0600` — this file holds the API key.
 * The key never leaves the host unmasked: the routes mask it, this store holds
 * the real value.
 *
 * @module @dsh-app/plugin-image/image-store
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'
import { defaultImageConfig, validateImageConfig } from './image-config.ts'
import type { ImageConfigFile } from './image-config.ts'

/** The logger face this store needs (the kernel's Logger satisfies it). */
export interface ImageStoreLog {
  warn(message: string): void
}

type RawRead =
  | { readonly kind: 'missing' }
  | { readonly kind: 'invalid', readonly message: string }
  | { readonly kind: 'unreadable', readonly message: string }
  | { readonly kind: 'ok', readonly value: unknown }

/** Read the file and classify the outcome; only ENOENT is the first-run case. */
function readRaw(path: string): RawRead {
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch (error) {
    const code = (error as { code?: unknown }).code
    if (code === 'ENOENT') return { kind: 'missing' }
    return { kind: 'unreadable', message: error instanceof Error ? error.message : String(error) }
  }
  try {
    const parsed: unknown = JSON.parse(text)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { kind: 'invalid', message: 'expected a JSON object' }
    }
    return { kind: 'ok', value: parsed }
  } catch {
    // The parse error text can quote the input on some Node lines, and the
    // input holds the API key. A fixed phrase is all the log needs.
    return { kind: 'invalid', message: 'invalid JSON' }
  }
}

/** The image-generation config store. */
export class ImageStore {
  readonly filePath: string
  /** The presentation plugin's file, read once so an existing config survives the split. */
  private readonly legacyFilePath: string
  private current: ImageConfigFile = defaultImageConfig()
  /** A file that exists but could not be read; saving over it is refused. */
  private unreadable = false

  constructor(dshHome: string, private readonly log?: ImageStoreLog) {
    this.filePath = join(dshHome, 'storages', 'dsh-app-plugin-image', 'image.json')
    this.legacyFilePath = join(dshHome, 'storages', 'dsh-app-plugin-ppt', 'image.json')
  }

  /** Load once at mount; an unusable file degrades to the defaults. */
  load(): void {
    const raw = readRaw(this.filePath)
    this.unreadable = false
    if (raw.kind === 'missing') {
      const legacy = readRaw(this.legacyFilePath)
      if (legacy.kind === 'ok') {
        try {
          this.current = validateImageConfig(legacy.value)
          this.log?.warn('image config: using the legacy dsh-app-plugin-ppt/image.json until the next save')
          return
        } catch {
          // A stale legacy file that no longer validates is ignored; the new
          // defaults are the better answer.
        }
      }
      this.current = defaultImageConfig()
      return
    }
    if (raw.kind === 'unreadable') {
      this.unreadable = true
      this.log?.warn(`image config: unreadable, falling back to defaults: ${raw.message}`)
      this.current = defaultImageConfig()
      return
    }
    if (raw.kind === 'invalid') {
      // A file that parses but does not validate is the same hazard as an
      // unreadable one: the fallback is defaults, and a save would silently
      // replace the user's profiles (keys included) with whatever the page
      // rendered. Refuse the write until the file is repaired or removed.
      this.unreadable = true
      this.log?.warn(`image config: invalid, falling back to defaults: ${raw.message}`)
      this.current = defaultImageConfig()
      return
    }
    try {
      this.current = validateImageConfig(raw.value)
    } catch (error) {
      this.unreadable = true
      this.log?.warn(`image config: invalid, falling back to defaults: ${error instanceof Error ? error.message : String(error)}`)
      this.current = defaultImageConfig()
    }
  }

  /** The live configuration. */
  get(): ImageConfigFile {
    return this.current
  }

  /**
   * Persist a full configuration.
   * @param raw - untrusted body from the settings route.
   * @throws {ImageConfigError} when the body is invalid.
   */
  async save(raw: unknown): Promise<ImageConfigFile> {
    const file = validateImageConfig(raw)
    if (this.unreadable) {
      throw new Error('图像生成配置文件当前不可读；请先修复或删除它再保存')
    }
    await writeFileAtomic(this.filePath, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600, dirMode: 0o700 })
    this.current = file
    return file
  }
}
