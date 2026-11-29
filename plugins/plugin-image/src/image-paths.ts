/**
 * Workspace-path discipline for the image tools.
 *
 * Unlike the presentation plugin, this capability writes a plain workspace
 * file: there is no project directory and no manifest. Relative paths resolve
 * against the executing session's workspace root, symbolic links are refused,
 * and every existing ancestor must realpath back inside the workspace — the
 * same fence the presentation plugin applies to its project files, without the
 * project layer.
 *
 * @module @dsh-app/plugin-image/image-paths
 */

import { lstat, realpath } from 'node:fs/promises'
import path from 'node:path'
import { resolveInWorkspace } from './workspace.ts'

/** Extensions an image output or source may use. */
export const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp'])

/**
 * Sanitize one workspace-relative image path.
 * @param value - model-supplied value.
 * @param what - field label used in errors.
 */
export function imageFileRelative(value: unknown, what: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${what}：必须是非空的工程内相对路径`)
  }
  if (value.includes('\\') || /^([a-zA-Z]:|\/)/u.test(value)) {
    throw new Error(`${what}：必须是工作区相对路径（收到 ${value}）`)
  }
  const normalized = path.posix.normalize(value)
  if (normalized === '..' || normalized.startsWith('../') || normalized.startsWith('/') || normalized === '.') {
    throw new Error(`${what}：路径越出工作区（${value}）`)
  }
  if (!IMAGE_EXTENSIONS.has(path.posix.extname(normalized).toLowerCase())) {
    throw new Error(`${what}：不支持的图片扩展名（${normalized}）`)
  }
  return normalized
}

/**
 * Every existing ancestor must resolve back inside the workspace. A missing
 * ancestor is not a reason to stop: `a/b/x.png` with a nonexistent `b` still
 * has a real `a`, and a symlinked `a` would write outside.
 */
async function assertInside(root: string, lexical: string, what: string): Promise<string> {
  if (lexical === root || !lexical.startsWith(`${root}${path.sep}`)) {
    throw new Error(`${what}：必须位于工作区内`)
  }
  let ancestor = path.dirname(lexical)
  for (;;) {
    const resolved = await realpath(ancestor).catch(() => undefined)
    if (resolved !== undefined) {
      if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
        throw new Error(`${what}：父目录越出工作区`)
      }
      break
    }
    const parent = path.dirname(ancestor)
    if (parent === ancestor) throw new Error(`${what}：无法在工作区内创建目标目录`)
    ancestor = parent
  }
  return lexical
}

/**
 * Canonical form of the workspace root.
 *
 * Windows hands out short (8.3) names for temp folders and macOS resolves
 * `/var` to `/private/var`; comparing a lexical path against the un-canonical
 * root then fails from the wrong side. Both halves of every comparison use this
 * form.
 */
async function canonicalRoot(root: string): Promise<string> {
  return realpath(root).catch(() => root)
}

/** Writable workspace image target (parent directories may not exist yet). */
export async function writableWorkspaceImage(root: string, relative: string, what: string): Promise<string> {
  const canonical = await canonicalRoot(root)
  return assertInside(canonical, resolveInWorkspace(canonical, relative, what), what)
}

/** Existing workspace image, containment-checked and symlink-free. */
export async function existingWorkspaceImage(root: string, relative: string, what: string): Promise<string> {
  const canonical = await canonicalRoot(root)
  const lexical = await writableWorkspaceImage(canonical, relative, what)
  const metadata = await lstat(lexical).catch(() => undefined)
  if (metadata === undefined || metadata.isSymbolicLink() || !metadata.isFile()) {
    throw new Error(`${what}：文件不存在或不是普通文件（${relative}）`)
  }
  const target = await realpath(lexical)
  if (target !== canonical && !target.startsWith(`${canonical}${path.sep}`)) {
    throw new Error(`${what}：路径越出工作区`)
  }
  return target
}
