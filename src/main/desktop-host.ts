/**
 * The dsh desktop host: the kernel as a CHILD PROCESS this shell forwards the
 * window's requests to. Two transports have served that surface across the 0.1
 * line, and the host package's own version decides which one is spoken
 * ({@link hostTransport}).
 *
 * The FRAMES transport (up to `0.1.6-alpha.1`) exports the web surface as
 * framed bytes over pipes instead of a loopback HTTP socket.
 *
 * Why the pipes: a listening socket on 127.0.0.1 is reachable by every process
 * on the machine and by anything that guesses the port, it forces the shell to
 * find a free port, poll a health endpoint and harvest a URL the child prints,
 * and it is a second origin the window has to be fenced against. The upstream
 * desktop host removes all of that — it serves the same routes the `dsh web`
 * server did (`/api/…`, the web frontend's assets, the plugin client bundles,
 * the streaming transport) and exports them over byte pipes, so this process is
 * the only client and no port is ever bound.
 *
 * The WEB transport (`0.1.6-alpha.2` and later) went the other way: the child
 * binds its own loopback port, reports an authenticated URL over IPC, and this
 * shell forwards to it with a cookie bought once at startup — see
 * `host-web.ts`, which owns the exchange, the forward and the index rendering.
 * The window still loads `dsh-app://app/index.html`; the loopback port is the
 * child's, not ours, and it is reachable by anything on the machine, which is
 * the price of that line's contract.
 *
 * Wire shape (upstream `@deepseek-ai/dsh-desktop-host`, protocol version 3):
 *
 *   - the child is spawned with `stdio: ['ignore','pipe','pipe','pipe','pipe','ipc']`;
 *     descriptors 3 and 4 are the request and response byte pipes, descriptor 5
 *     is Node's IPC channel. Only two things cross the IPC channel, because
 *     neither carries Fetch payload bytes: the child's `ready` event (protocol
 *     version + dsh version) and the parent's `shutdown` command.
 *   - every frame is a 13-byte header — magic `0x44534833`, one type byte, a
 *     u32 stream id, a u32 payload length — followed by the payload. Data
 *     frames carry at most 64 KiB, control frames at most 1 MiB.
 *   - request stream ids strictly increase, and the response pipe must be read
 *     continuously: the child applies byte backpressure, so a reader that stops
 *     draining stalls the response it is waiting for.
 *   - the child resolves the dsh packages from `runtimeDir` and composes the
 *     profile in `projectDir`. That runtime slot moved inside the 0.1 line:
 *     hosts up to 0.1.5 take the project directory alone, 0.1.6 and later take
 *     the runtime tree as well, so the shape of the child's argv is read off the
 *     host package's own version (see {@link hostArgShape}). A workspace
 *     checkout resolves its packages per app rather than into one tree, so
 *     `allowLinkedProfile` is what lets the dev checkout boot instead of failing
 *     the "packages must live inside this runtime" check.
 *   - the same release moved where the child ANCHORS the profile's kernel
 *     packages: 0.1.6 and later read them out of `runtimeDir` (the profile holds
 *     only its manifest, bundle list and patch file — what `suite-profile.ts`
 *     seeds), while 0.1.5 and earlier read the profile itself as an installed
 *     tree, so `<projectDir>/node_modules/@deepseek-ai/dsh` must be there and
 *     the bundle layers must resolve inside it. See {@link hostProfileAnchor}.
 *
 * Wire shape of the FRAMES transport's successor (protocol `url`), for contrast:
 * the child is spawned with `stdio: ['ignore','pipe','pipe','ipc']`, takes its
 * runtime, profile, office primary-runtime path and profile resolution mode as
 * positional arguments after `--expose-internals`, and answers `ready` with the
 * authenticated URL plus the index injection table instead of a version.
 *
 * The web transport's credential moved inside the 0.3.0 line, and the shell is
 * the side that owns it now: from `0.2.3-alpha.1` the child announces
 * `{type:'starting'}` first and then WAITS for the parent's
 * `{type:'desktop-auth', secret}` (32 random bytes, base64url, 43 characters)
 * before it reads its own argv; the secret IS the session cookie
 * (`dsh-desktop-session=<secret>`) and the `ready` URL carries no token to
 * trade. A host older than that line never sends `starting` and still reports
 * a token-bearing URL, so {@link authenticateHostWeb} stays as the fallback
 * that keeps a rolled-back kernel bootable — the two paths are told apart by
 * whether a secret was sent, never by the host version.
 *
 * The module deliberately holds no Electron state beyond the protocol
 * registration, which is why the whole transport is testable without a window.
 */
import { protocol } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { lstat, mkdir, realpath, rename, rm, symlink, unlink } from 'node:fs/promises'
import path from 'node:path'
import { Readable, Writable } from 'node:stream'
import semver from 'semver'
import { HOST_READY_TIMEOUT_MS, HOST_SHUTDOWN_GRACE_MS, HOST_SIGNAL_GRACE_MS, KERNEL_NODE_NAME } from '../shared/constants'
import { authenticateHostWeb, forwardHostWebRequest, parseHostInjections, type HostIndexInjection, type HostWebSession } from './host-web'
import { redact } from './redact'

/** Custom scheme the renderer loads the harness UI from. */
export const APP_SCHEME = 'dsh-app'
/** Origin of the harness UI: `standard: true` makes the host part of the origin. */
export const APP_ORIGIN = `${APP_SCHEME}://app`
/** Entry point of the harness UI inside the host. */
export const APP_URL = `${APP_ORIGIN}/index.html`

/** Protocol version this shell speaks; the child refuses anything else. */
export const HOST_PROTOCOL_VERSION = 3

/**
 * The cookie name the desktop host's own credential verifier reads
 * (`@deepseek-ai/dsh-host-authentication-desktop`). It is the kernel's
 * constant, not this shell's: the value is the startup secret, and the
 * verifier matches the name exactly, so it must not be renamed here.
 */
const DESKTOP_SESSION_COOKIE = 'dsh-desktop-session'

/** Package name of the host, as its own manifest spells it. */
const HOST_PACKAGE_NAME = '@deepseek-ai/dsh-desktop-host'

/**
 * How the child takes its two directories, by host package line:
 *
 *   - `runtime-and-project` — `<entry> <runtimeDir> <projectDir> [flag]`, the
 *     shape every host from 0.1.6 on takes;
 *   - `project-only` — `<entry> <projectDir> [flag]`, the earlier one, where the
 *     runtime is implied by the entry script's own location.
 */
export type HostArgShape = 'runtime-and-project' | 'project-only'

/**
 * Where a host line resolves the profile's kernel packages from.
 *
 *   - `runtime` — 0.1.6 and later: the profile is a manifest, a bundle list and
 *     a patch file, and every `@deepseek-ai` package comes from the runtime tree
 *     the child was handed;
 *   - `profile` — 0.1.5 and earlier: the profile IS the installation. Its own
 *     `node_modules/@deepseek-ai/dsh` is the resolution anchor, and both
 *     `installed package "@deepseek-ai/dsh" has no manifest` and `profile bundle
 *     "@deepseek-ai/dsh-base" resolved outside the desktop profile` are that
 *     anchor's guards.
 */
export type HostProfileAnchor = 'runtime' | 'profile'

/**
 * How this shell reaches the child's web surface.
 *
 *   - `frames` — the request/response byte pipes on fd3/fd4 (0.1.5 through
 *     0.1.6-alpha.1), where one Fetch call becomes one framed stream;
 *   - `web` — the child's own authenticated loopback URL (0.1.6-alpha.2 and
 *     later), where one Fetch call becomes one HTTP request (see `host-web.ts`).
 */
export type HostTransport = 'frames' | 'web'

/** Transport assumed when the host package's version cannot be mapped. */
const DEFAULT_HOST_TRANSPORT: HostTransport = 'frames'

/**
 * Version at which the host's web surface moved from the framed pipes to an
 * authenticated loopback URL. The move happened inside the 0.1.6 alpha line,
 * between `-alpha.1` and `-alpha.2`, which is why the comparison is a full
 * semver one rather than a patch-level number.
 */
const WEB_TRANSPORT_VERSION = '0.1.6-alpha.2'

/** Shape tried first when the host's version cannot be mapped. */
const DEFAULT_HOST_ARG_SHAPE: HostArgShape = 'runtime-and-project'

/**
 * Version at which the 0.1 line began to take the runtime directory, and to
 * anchor the profile on it. Both traits moved in the same release (measured
 * against 0.1.5-rc.2's host and 0.1.6-alpha.1's), which is why one comparison
 * answers both — see {@link hostArgShape} / {@link hostProfileAnchor}.
 */
const RUNTIME_TREE_VERSION = { major: 0, minor: 1, patch: 6 } as const

/**
 * How soon after the spawn a failure still counts as the child refusing the
 * shape. A refused argv is answered in tens of milliseconds, long before any
 * composition work; a profile that failed to compose answers much later.
 */
const HOST_SHAPE_RETRY_WINDOW_MS = 10_000

/** The child's own words when it is handed an argument it does not know. */
const HOST_SHAPE_REJECTION = /unsupported internal option/iu

/** Longest child-failure fragment echoed into the fallback log line. */
const MAX_SHAPE_REASON_CHARS = 200

/** The one optional flag both shapes understand, as the last positional. */
const LINKED_PROFILE_FLAG = '--allow-linked-profile'

/** Child descriptor that receives request frames. */
const REQUEST_PIPE_FD = 3
/** Child descriptor that emits response frames. */
const RESPONSE_PIPE_FD = 4

/** Maximum raw body bytes one data frame may carry. */
const PIPE_CHUNK_BYTES = 64 * 1024

/** How much child stderr to keep for a failure message. */
export const MAX_STDERR_TAIL = 4_000

/**
 * Longest single line this side will assemble from a child's output.
 *
 * A child can print a line that never ends — a plugin dumping a whole document
 * on one line — and until the newline arrives every byte of it sits in this
 * process, so the shell's memory would follow whatever the child prints instead
 * of the log's own cap. Past this length the head is forwarded as a line of its
 * own and the rest starts the next one: the bytes still reach the log, in
 * order, and each line is capped there by `redact`. 64 KiB is far above any
 * diagnostic line and small enough to never matter.
 */
export const MAX_PENDING_LINE_CHARS = 64 * 1024

const FRAME_MAGIC = 0x44534833
const FRAME_HEADER_BYTES = 13
const MAX_CONTROL_PAYLOAD_BYTES = 1024 * 1024

const REQUEST_FRAME_START = 1
const REQUEST_FRAME_DATA = 2
const REQUEST_FRAME_END = 3
const REQUEST_FRAME_CANCEL = 4

const RESPONSE_FRAME_START = 1
const RESPONSE_FRAME_DATA = 2
const RESPONSE_FRAME_END = 3
const RESPONSE_FRAME_ERROR = 4

/**
 * The child's half of the IPC channel, across both transports: the fields of a
 * `ready` belong to the transport the shell started the child on (the frames
 * one reports a protocol version and the dsh version, the web one a URL and the
 * index injection table), and `handleMessage` refuses whichever pair does not
 * match. `shutdown-complete`, `update-tasks` and `quit-inspection` are the web
 * transport's own messages: the first is the teardown acknowledgement, and the
 * other two are the child's answers to the task questions the shell asks before
 * it replaces the app (see {@link DshHost.inspectQuit} / {@link DshHost.askHostTasks}).
 * `platform-session` is upstream's account-session report, which this shell has
 * no surface for (see {@link handleMessage}); it is listed so the union stays the
 * complete set of messages the 0.1.7 host line sends.
 *
 * An unknown tag is NOT a fatal condition — see {@link DshHost.startAttempt}.
 */
type HostEvent = {
  readonly type: 'ready'
  readonly protocolVersion?: number
  readonly dshVersion?: string
  readonly url?: string
  readonly injections?: unknown
} | {
  /**
   * The child is up and waiting for its startup credential (0.2.3-alpha.1 and
   * later). The shell answers with `desktop-auth` exactly once per child; see
   * the module header.
   */
  readonly type: 'starting'
  readonly runId?: string
} | {
  readonly type: 'fatal'
  readonly message: string
} | {
  readonly type: 'shutdown-complete'
} | {
  readonly type: 'update-tasks'
  readonly requestId: number
  readonly active: boolean
  readonly error?: string
} | {
  readonly type: 'quit-inspection'
  readonly requestId: number
  readonly activeTasks: boolean
  readonly scheduledTasks: boolean
  readonly error?: string
} | {
  readonly type: 'platform-session'
  readonly session: unknown
}

/**
 * What the child answers to a question the shell asked it. Both are one shape
 * for the caller: whether stopping the host now would interrupt work, and what
 * the child said if it could not tell.
 */
export interface HostTaskAnswer {
  /** True when stopping the host would interrupt work — the safe reading when unknown. */
  readonly active: boolean
  /** The child's own diagnostic when it could not answer; absent on a clean answer. */
  readonly error?: string
}

/**
 * The question kinds this shell asks the host. `inspect` reports whether work
 * would be interrupted; `lock` does the same after refusing new API requests and
 * draining the ones already admitted; `unlock` releases that refusal.
 */
export type HostTaskAction = 'inspect' | 'lock' | 'unlock'

/** One decoded response-pipe frame. */
type ResponseFrame = {
  readonly type: 'start'
  readonly streamId: number
  readonly status: number
  readonly headers: readonly [string, string][]
  readonly hasBody: boolean
} | {
  readonly type: 'data'
  readonly streamId: number
  readonly data: Buffer
} | {
  readonly type: 'end'
  readonly streamId: number
} | {
  readonly type: 'error'
  readonly streamId: number
  readonly message: string
}

interface PendingResponse {
  readonly resolve: (response: Response) => void
  readonly reject: (error: Error) => void
  responseStarted: boolean
  uploadOpen: boolean
  controller?: ReadableStreamDefaultController<Uint8Array>
  requestReader?: ReadableStreamDefaultReader<Uint8Array>
  removeAbort?: () => void
}

/** Anything the `dsh-app://` handler can forward a request to. */
export interface DshAppTarget {
  fetch(request: Request): Promise<Response>
}

/**
 * A route the MAIN process answers inside the app host, before any forward to
 * the kernel (the shell's own action seam — see `shell-actions.ts`).
 *
 * @returns the response, or null when the request is not this route's to answer
 *   (it is then forwarded to the host exactly as any other `dsh-app://app/…`
 *   request is).
 */
export type DshAppRoute = (request: Request) => Promise<Response | null>

export interface DshHostOptions {
  /** Node-compatible executable: this Electron binary, told to behave as node. */
  executable: string
  /** Absolute entry script of `@deepseek-ai/dsh-desktop-host` (see {@link desktopHostEntry}). */
  entry: string
  /**
   * Installed runtime tree holding the dsh packages (`<kernel>/app`), and the
   * place the host package's version is read from. A host up to 0.1.5 takes no
   * runtime argument and ignores it (see {@link hostArgShape}).
   */
  runtimeDir: string
  /** Profile directory the host composes and boots. */
  projectDir: string
  /** Child environment; runtime and package-manager overrides are stripped. */
  env: NodeJS.ProcessEnv
  /**
   * Allow profile bundles resolving outside runtimeDir/projectDir: the dev
   * checkout, and every production host that anchors the profile on its own
   * `node_modules` (see {@link hostProfileAnchor}) — the shell fills that
   * directory with links into the runtime tree, which the host's
   * "resolved outside the desktop profile" check refuses without this flag.
   */
  allowLinkedProfile?: boolean
  /**
   * Primary-runtime path to hand the child as its fourth positional argument,
   * when the installed office payload carries one (a Python set). Absent means
   * the fixed leaf under {@link userDataDir} is answered without being created —
   * the state every install without a Python set has always had, where the
   * child's own `load_workspace_dependencies` tool reports the path it looked
   * for.
   */
  officePrimaryRuntime?: string
  /** Shell data directory (`<userData>`); the primary-runtime leaf lives under it. */
  userDataDir?: string
  /**
   * The kernel RUNTIME TREE the host runs from (`<tree>/node`, `<tree>/app`),
   * when the caller knows it.
   *
   * `runtimeDir` is the tree's `app/` directory, but the bundled package manager
   * lives at the tree's root — beside `node/`. A checkout names no tree, because
   * it carries none: the child then falls back to a `pnpm` from `PATH`, the
   * behaviour before the runtime shipped one.
   */
  pnpmTree?: string
  /** Ride along {@link hostProxyBootstrap} — set when `env` carries a proxy (see `hasProxyEnv`). */
  proxyBootstrap?: boolean
  /** Raw child output lines (stdout + stderr), one per call. */
  onLog?: (line: string) => void
  /** First exit AFTER readiness; a failure before it reaches start()'s rejection. */
  onExit?: (code: number | null, signal: NodeJS.Signals | null) => void
  /**
   * Account session for the embedded Platform views: the credential snapshot the
   * host hands over so a view can be opened signed in, or null when the account
   * is gone. Delivered PRIVATE to the main process only — the payload is never
   * forwarded to a renderer (upstream's comment on the same field says so: "never
   * exposes credentials to the renderer").
   */
  onPlatformSession?: (session: PlatformSession | null) => void
}

/**
 * Host-only account credentials for an embedded Platform document.
 *
 * Declared locally rather than imported: the package that defines it
 * (`@deepseek-ai/dsh-deepseek-account`) lives in the KERNEL's dependency tree, and
 * this shell typechecks against its own. Only these fields are read, and the
 * shape is asserted on arrival — an unreadable payload is treated as absent rather
 * than trusted.
 */
export interface PlatformSession {
  readonly origin: string
  readonly token: string
  /**
   * Stable account ID from the kernel's last successful profile read, or null
   * while it has not succeeded. It keys the view's PERSISTENT storage (see
   * `PlatformView`): the same account must find the page preferences it left
   * behind, and a different one must not inherit them.
   */
  readonly userId: string | null
  readonly embeddedPageDist?: string
  /**
   * Deployment-owned request headers for the Platform origin (never the user's
   * token). Upstream injects these into the embedded view's requests and merges
   * their `cookie` pairs with the session's own; the user's credential travels
   * separately, through the view's preload.
   */
  readonly requestHeaders?: Readonly<Record<string, string>>
}

/** Directory of the host package inside an installed runtime tree. */
export function desktopHostDir(runtimeDir: string): string {
  return path.join(runtimeDir, 'node_modules', '@deepseek-ai', 'dsh-desktop-host')
}

/** Entry script of the host inside an installed runtime tree. */
export function desktopHostEntry(runtimeDir: string): string {
  return path.join(desktopHostDir(runtimeDir), 'lib', 'index.js')
}

/**
 * The package-manager script inside a kernel RUNTIME TREE, when it carries one
 * (see `stagePnpm` in scripts/build-runtime.mjs).
 *
 * The tree, not the `app/` directory the host is handed as its runtime: the
 * bundled pnpm sits beside `node/` at the tree's root. A tree built before it
 * carried pnpm answers undefined, and the caller then sends nothing — the child
 * falls back to a `pnpm` resolved through `PATH`, exactly as it did before this
 * existed.
 */
export function hostPnpmEntry(runtimeTree: string): string | undefined {
  const entry = path.join(runtimeTree, 'pnpm', 'bin', 'pnpm.mjs')
  return existsSync(entry) ? entry : undefined
}

/**
 * Directory holding the bundled `pnpm` shim, for a child's `PATH`.
 *
 * The kernel's CLI path resolves the command NAME (`execa('pnpm')`), so a
 * package operation only works when a `pnpm` executable is findable: the shim in
 * this directory runs the bundled script through the Node beside it.
 *
 * @param runtimeTree - the kernel runtime tree (`<tree>/node`, `<tree>/app`).
 */
export function hostPnpmBinDir(runtimeTree: string): string | undefined {
  const dir = path.join(runtimeTree, 'pnpm', 'bin')
  return existsSync(path.join(dir, 'pnpm.mjs')) ? dir : undefined
}

/**
 * `PATH` with the bundled package manager's shim directory first.
 *
 * `PATH` is spelled with varying case on Windows (`Path` in a stock environment,
 * `PATH` in Git Bash), so the existing entry is looked up case-insensitively and
 * rewritten under its own name — setting a second spelling would leave Node's
 * environment with two variables and the child reading whichever the platform
 * prefers.
 *
 * @param env - the environment to derive from (not mutated).
 * @param runtimeTree - the runtime tree whose pnpm should win.
 * @returns a copy of `env` with the shim first, or `env` itself when the tree
 *   carries no pnpm.
 */
export function withHostPnpmPath(env: NodeJS.ProcessEnv, runtimeTree: string): NodeJS.ProcessEnv {
  const dir = hostPnpmBinDir(runtimeTree)
  if (dir === undefined) return env
  const key = Object.keys(env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH'
  const existing = env[key] ?? ''
  const next = existing === '' ? dir : `${dir}${path.delimiter}${existing}`
  return { ...env, [key]: next }
}

/** One JSON file, parsed; undefined when it is absent or is not readable JSON. */
function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown
  } catch {
    return undefined
  }
}

/** The `version` field of one manifest, when it is a usable string. */
function manifestVersion(manifest: unknown): string | undefined {
  if (!isRecord(manifest) || typeof manifest.version !== 'string') return undefined
  const version = manifest.version.trim()
  return version === '' ? undefined : version
}

/**
 * Version of the host package the child will run, or undefined when it cannot be
 * read.
 *
 * Two layouts answer this: an installed runtime keeps the package under its own
 * node_modules, while the dev checkout hands over the app directory ITSELF as
 * the runtime — so that manifest answers too, matched by name, which keeps an
 * unrelated package.json from being mistaken for the host's.
 */
export function hostPackageVersion(runtimeDir: string): string | undefined {
  const installed = manifestVersion(readJson(path.join(desktopHostDir(runtimeDir), 'package.json')))
  if (installed !== undefined) return installed
  const local = readJson(path.join(runtimeDir, 'package.json'))
  return isRecord(local) && local.name === HOST_PACKAGE_NAME ? manifestVersion(local) : undefined
}

/**
 * The argv shape a host package version takes, or undefined when this shell has
 * no mapping for it.
 *
 * The runtime slot appeared inside the 0.1 line — `0.1.5-rc.2` takes the project
 * directory alone, `0.1.6-alpha.1` takes the runtime tree too — and a prerelease
 * belongs to its own line's shape, so the tag suffix decides nothing while the
 * patch does. Versions off that line follow the same ordering (older: the old
 * shape, newer: the current one); only a version this shell has never seen needs
 * to be discovered by behaviour, which is what DshHost.start does.
 *
 * @param version - the host package's version, or undefined when unreadable.
 * @returns the shape, or undefined for an unmapped version.
 */
export function hostArgShape(version: string | undefined): HostArgShape | undefined {
  const runtimeTree = takesRuntimeTree(version)
  if (runtimeTree === undefined) return undefined
  return runtimeTree ? 'runtime-and-project' : 'project-only'
}

/**
 * Where one host package version anchors the profile, or undefined when this
 * shell has no mapping for it.
 *
 * Undefined is the "prepare nothing" answer on purpose: an unmapped version
 * starts on the current line's assumptions (no profile-local kernel tree, no
 * `--allow-linked-profile`), and DshHost.start's argv fallback keeps such a host
 * bootable at least as far as it can be — see the module header's note on what
 * the fallback does not cover.
 *
 * @param version - the host package's version, or undefined when unreadable.
 * @returns the anchor, or undefined for an unmapped version.
 */
export function hostProfileAnchor(version: string | undefined): HostProfileAnchor | undefined {
  const runtimeTree = takesRuntimeTree(version)
  if (runtimeTree === undefined) return undefined
  return runtimeTree ? 'runtime' : 'profile'
}

/**
 * The transport a host package version speaks, or undefined when this shell has
 * no mapping for it.
 *
 * A prerelease belongs to its own line's contract, so this one is a real semver
 * comparison rather than a patch-level number: `0.1.6-alpha.1` is still on the
 * framed pipes, `0.1.6-alpha.2` (and every stable `0.1.6` after it) binds its
 * own loopback URL. Parsing is loose so a `v`-prefixed or space-padded manifest
 * still answers, and undefined — not a guess — is what an unparseable version
 * gets: the caller then assumes the frames contract.
 *
 * @param version - the host package's version, or undefined when unreadable.
 * @returns the transport, or undefined for an unmapped version.
 */
export function hostTransport(version: string | undefined): HostTransport | undefined {
  if (version === undefined) return undefined
  const parsed = semver.parse(version, { loose: true })
  if (parsed === null) return undefined
  return semver.gte(parsed, WEB_TRANSPORT_VERSION) ? 'web' : 'frames'
}

/**
 * The transport to start with, plus the log line saying which one it is.
 *
 * Only a mapped WEB version announces itself: the frames transport is what this
 * shell has always spoken, and the argv-shape line next to it already names the
 * host package when anything looks odd. An unmapped version keeps today's
 * behaviour — frames, with the argv fallback to discover the shape.
 *
 * @param version - the host package's version, or undefined when unreadable.
 * @returns the transport, and the line to log before the spawn (when there is one).
 */
function decideTransport(version: string | undefined): { transport: HostTransport; log: string | undefined } {
  const transport = hostTransport(version)
  if (transport === undefined || transport === DEFAULT_HOST_TRANSPORT) {
    return { transport: DEFAULT_HOST_TRANSPORT, log: undefined }
  }
  return { transport, log: `dsh host: web transport (host package ${String(version)})` }
}

/**
 * Whether a host package version belongs to the line that takes the runtime tree
 * in argv and anchors the profile on it, or undefined when unmapped.
 */
function takesRuntimeTree(version: string | undefined): boolean | undefined {
  if (version === undefined) return undefined
  const match = /^(\d+)\.(\d+)\.(\d+)/u.exec(version)
  if (match === null) return undefined
  const [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const { major: atMajor, minor: atMinor, patch: atPatch } = RUNTIME_TREE_VERSION
  if (major !== atMajor) return major > atMajor
  if (minor !== atMinor) return minor > atMinor
  return patch >= atPatch
}

/**
 * The shape to start with, plus the log line saying why.
 *
 * A mapped version decides outright. An unmapped one starts on the current shape
 * and lets DshHost.start fall back if the child refuses it, so neither an older
 * package nor an unreadable manifest is a hard failure.
 *
 * @param version - the host package's version, or undefined when unreadable.
 * @returns the shape, whether it came from the version, and the echo line.
 */
function decideArgShape(version: string | undefined): { shape: HostArgShape; mapped: boolean; log: string } {
  const shape = hostArgShape(version)
  if (shape !== undefined) {
    return { shape, mapped: true, log: `dsh host: argv shape ${shape} (host package ${String(version)})` }
  }
  const because = version === undefined
    ? 'host package version unreadable'
    : `host package version ${version} unmapped`
  return {
    shape: DEFAULT_HOST_ARG_SHAPE,
    mapped: false,
    log: `dsh host: argv shape ${DEFAULT_HOST_ARG_SHAPE} (${because}; falls back if the host refuses it)`,
  }
}

/** The child's positional arguments for one shape, proxy flags excluded. */
function shapeArgs(shape: HostArgShape, options: DshHostOptions): string[] {
  const linked = options.allowLinkedProfile === true ? [LINKED_PROFILE_FLAG] : []
  return shape === 'runtime-and-project'
    ? [options.entry, options.runtimeDir, options.projectDir, ...linked]
    : [options.entry, options.projectDir, ...linked]
}

/**
 * The web transport's flags and positional arguments.
 *
 * The shape is the child's own, fixed by its release: `--expose-internals`
 * before the entry, then the runtime tree, the profile and the primary-runtime
 * path. Those last three have no flag form of their own, so nothing else may be
 * inserted before them.
 *
 * The package-manager pair the child also understands is NOT sent, and that has
 * a real cost worth knowing before touching this: the child then leaves
 * `packageManager` undefined and every package operation falls back to a `pnpm`
 * resolved through `PATH` (`plugin-manager`'s `pnpmCommand` default). Our runtime
 * tree carries no pnpm — the official shell bundles
 * `<resources>/runtime/pnpm/bin/pnpm.mjs` and `<resources>/runtime/bin` and sends
 * them in these two slots — so on a machine without a global pnpm the in-app
 * market, the kernel's own plugin manager page and `profileHeal`'s repair all
 * fail at the spawn. Measured: one `dsh plugin --profile <p> add <pkg>` answered
 * `+ <pkg> <version>` with pnpm on `PATH` and cmd.exe's "not recognized"
 * diagnostic without it.
 *
 * The kernel line that REMOVED the profile-resolution mode is why this list ends
 * at the primary-runtime path. Up to 0.1.6 the next positional was
 * `'link' | 'runtime'`, which the child read as its own resolution mode and then
 * treated the slot after it as the package-manager script; a shell that kept
 * sending a mode handed the child `node --expose-internals link` as its package
 * manager and broke every in-app package operation. From 0.1.7 the two anchors of
 * module resolution are consulted unconditionally, so there is no mode to send —
 * and the slots after it are the package-manager pair, which this shell now
 * fills whenever the runtime tree carries a bundled pnpm (see
 * {@link hostPnpmEntry}).
 *
 * `--allow-linked-profile` has no counterpart here either: it travels on the
 * other shape's arguments (see {@link shapeArgs}), and an extra argument here
 * would land in a positional slot.
 *
 * @param options - the start's inputs.
 * @param primaryRuntime - the primary-runtime path (see {@link preparePrimaryRuntime}).
 * @returns the argument list, empty of Node flags except the one the child requires.
 */
function webShapeArgs(options: DshHostOptions, primaryRuntime: string): string[] {
  // The package-manager pair, in the two slots the child reads after the
  // primary-runtime path (its `process.argv[5]`/`[6]`): the pnpm script to run,
  // and the directory to put in front of the package manager's own PATH — the
  // Node that runs it, which is the same thing upstream's desktop sends from its
  // `runtime/bin`. The shim directory rides on this child's own PATH instead
  // (see {@link withHostPnpmPath}), which is what the kernel's CLI path needs to
  // resolve the command NAME. Sent only when the runtime TREE carries a pnpm: a
  // tree built before that answers two argument slots short, the shape it has
  // always had.
  const pnpm = options.pnpmTree === undefined ? undefined : hostPnpmEntry(options.pnpmTree)
  return [
    '--expose-internals',
    options.entry,
    options.runtimeDir,
    options.projectDir,
    primaryRuntime,
    ...(pnpm === undefined || options.pnpmTree === undefined
      ? []
      : [pnpm, path.join(options.pnpmTree, 'node')]),
  ]
}

/**
 * Directory the primary-runtime leaf lives under, inside the shell's data
 * directory. The child's own default is `<runtimeDir>/../runtime`, a layout an
 * installed runtime artifact does not have, so the shell answers a path of its
 * own instead.
 */
const OFFICE_PAYLOAD_ROOT = 'dsh-app-office'

/**
 * Where a pre-0.2.2 line placed an interpreter inside the leaf: the layout of a
 * primary-runtime set, not of the runtime tree, and the only marker that tells
 * a stale shell-made tree from a directory a user pointed at.
 */
const INTERPRETER_LEAF_SEGMENTS = ['dependencies', 'node', 'bin', KERNEL_NODE_NAME] as const

/**
 * Leaf the child's `primaryRuntime` argument ends in.
 *
 * 0.2.2-rc.2's desktop host writes that argument into `DSH_PRIMARY_RUNTIME`
 * itself and `dsh-tool-workspace-dependencies` reads `runtime.json` from it; the
 * office skills it used to derive from the same argument's parent now come from
 * `dsh-skill-office`'s own packaged `assets/`. The shell still owns this leaf so
 * the path it hands the child stays stable across payload versions and kernel
 * rollbacks, but nothing has to exist under it for the child to boot — an
 * install without a Python set answers the path and lets the tool report it.
 */
const OFFICE_PRIMARY_RUNTIME_LEAF = 'primary-runtime'

/**
 * Answer the primary-runtime path the web transport hands its child.
 *
 * Since 0.2.2-rc.2 the host child writes that fourth positional into its own
 * `DSH_PRIMARY_RUNTIME`, and `dsh-tool-workspace-dependencies` reads
 * `runtime.json` out of it; the office skills it used to derive from the same
 * argument's parent now come from the kernel package's packaged `assets/`. So
 * nothing here has to be materialized for the child to boot, and this function
 * copies nothing.
 *
 * The leaf is still the shell's own fixed path rather than the payload
 * directory: the payload is version-pruned, so pointing the child straight at it
 * would make the argument change with every payload version.
 *
 * @param dataDir - the shell's data directory; the leaf lives under it.
 * @param primaryRuntime - the installed payload's own primary-runtime directory,
 *   when it carries one. Given, the leaf becomes a link to it (no copy: the set
 *   is hundreds of MiB and its payload is collected on the next version).
 *   Absent, the leaf is answered without being created — an install with no
 *   Python set, where the tool reports the path it looked for.
 * @returns the primary-runtime path to pass as the child's fourth positional.
 */
export async function preparePrimaryRuntime(dataDir: string | undefined, primaryRuntime?: string): Promise<string> {
  if (dataDir === undefined) {
    throw new Error('dsh host: the web transport needs the shell data directory to answer a primary-runtime path')
  }
  const leaf = path.join(dataDir, OFFICE_PAYLOAD_ROOT, OFFICE_PRIMARY_RUNTIME_LEAF)
  if (primaryRuntime === undefined) {
    // No Python set on this payload: drop a link an earlier payload left behind,
    // so it cannot point at a directory version pruning has removed.
    await clearPrimaryRuntimeLink(leaf)
    return leaf
  }
  await linkPrimaryRuntime(primaryRuntime, leaf)
  return leaf
}

/**
 * Point the child's primary-runtime leaf at the payload's own Python set.
 *
 * A link rather than a copy: the set is ~286 MiB unpacked and the payload it
 * lives in is version-pruned, so a copy would both duplicate the bytes and
 * outlive the payload it came from. `load_workspace_dependencies` copies the
 * tree into the harness home on its first call (`installPrimaryRuntime` with
 * `dereference: true`), so the link is only ever a name.
 *
 * Replaced in place when the payload moves (a kernel update installs a new
 * payload version) and removed when this kernel's payload carries no Python set,
 * so a stale link cannot outlive its target.
 */
async function linkPrimaryRuntime(source: string, leaf: string): Promise<void> {
  const resolved = await realpath(source).catch(() => source)
  const existing = await lstat(leaf).catch(() => undefined)
  let previous: string | undefined
  if (existing !== undefined) {
    if (existing.isSymbolicLink()) {
      previous = await realpath(leaf).catch(() => undefined)
      if (previous === resolved) return
    } else if (!(existing.isDirectory() && isShellMadeLeaf(leaf))) {
      // A directory the user pointed at, or one carrying a payload's own
      // runtime.json, is left where it is and this start reports the conflict
      // rather than destroying it (see isShellMadeLeaf).
      throw new Error(`dsh host: ${leaf} is a directory this shell did not write; move it aside to let the payload's primary runtime be linked`)
    }
  }
  // Create the new link BESIDE the leaf FIRST: a platform that refuses one (a
  // junction needs reparse support, and a UNC data directory has none) must not
  // cost the old link, which is the only thing keeping the previous payload
  // reachable — the app cannot boot without it.
  //
  // The swap is then remove-then-rename rather than rename-over: on Windows a
  // directory (and a junction IS a directory) cannot be replaced by `rename`
  // (EPERM, measured), so the old link has to go first. If anything fails after
  // that point the previous link is recreated before the error propagates, so a
  // failed update still leaves a bootable install.
  const linkType = process.platform === 'win32' ? 'junction' : 'dir'
  await mkdir(path.dirname(leaf), { recursive: true })
  const staged = `${leaf}.${process.pid}.tmp`
  await rm(staged, { recursive: true, force: true })
  await symlink(resolved, staged, linkType)
  try {
    if (existing?.isSymbolicLink()) {
      await unlink(leaf)
    } else if (existing?.isDirectory()) {
      // Only the tree a pre-0.2.2 line built reaches here (isShellMadeLeaf).
      await rm(leaf, { recursive: true, force: true })
    }
    await rename(staged, leaf)
  } catch (error) {
    await rm(staged, { recursive: true, force: true })
    if (previous !== undefined && (await lstat(leaf).catch(() => undefined)) === undefined) {
      await symlink(previous, leaf, linkType).catch(() => undefined)
    }
    throw error
  }
}

/**
 * Whether a real directory at the leaf is the one this shell built.
 *
 * Two shapes are ours: the link (handled by the caller) and the tree a
 * pre-0.2.2 line materialised — it holds `dependencies/node/bin/<node>` and no
 * `runtime.json`, because that line carried no Python set. A directory holding
 * `runtime.json` is either a payload or something the user named; deleting it
 * would be data loss, so both link and clear refuse.
 *
 * @param leaf - the primary-runtime path.
 * @returns true when the shell itself may delete it.
 */
function isShellMadeLeaf(leaf: string): boolean {
  if (!existsSync(path.join(leaf, ...INTERPRETER_LEAF_SEGMENTS))) return false
  return !existsSync(path.join(leaf, 'runtime.json'))
}

/**
 * Remove what the shell itself put at the leaf, leaving a foreign directory alone.
 *
 * Two shapes are ours: a link to a payload set, and the REAL tree a pre-0.2.2
 * line built there (`dependencies/node/bin/<node>` plus no `runtime.json`). The
 * second one is why this removes more than a link: an upgraded install would
 * otherwise keep a dead interpreter of tens of MiB in the shell's data
 * directory forever, and the leaf is the path the child is told to read. The
 * marker is narrow on purpose — a directory holding `runtime.json` is a payload
 * or something a user named, and is never deleted.
 *
 * @param leaf - the primary-runtime path inside the shell's data directory.
 */
async function clearPrimaryRuntimeLink(leaf: string): Promise<void> {
  const existing = await lstat(leaf).catch(() => undefined)
  if (existing === undefined) return
  if (existing.isSymbolicLink()) {
    await unlink(leaf)
    return
  }
  if (!existing.isDirectory() || !isShellMadeLeaf(leaf)) return
  await rm(leaf, { recursive: true, force: true })
}

/**
 * Source of the `--import` bootstrap that installs the outbound proxy policy in
 * the host child.
 *
 * Why it is needed: the policy is process-wide state inside
 * `@deepseek-ai/dsh-http-proxy`, installed by `installProxyFromEnvironment`, and
 * the ONLY caller in the product is the `dsh` CLI's own profile boot
 * (`apps/cli/src/profile-boot.ts`, via `runProfile`). The desktop host boots its
 * profile through `@deepseek-ai/dsh-app-boot` instead, so nothing installs the
 * policy and the environment variables — which the shell does inject — reach a
 * process that never reads them. `web-fetch-http` then takes its direct branch
 * (`proxyRouteFor` answers `proxied: false` without an installed policy),
 * resolves the hostname, and refuses the result.
 *
 * That refusal is what a Clash/TUN fake-IP setup hits: every name resolves into
 * `198.18.0.0/15`, which the provider rejects as non-public, while the proxied
 * branch exists precisely to skip that check because the proxy does the DNS.
 *
 * The module is resolved through the anchor the host itself uses for profile
 * bundles — `@deepseek-ai/dsh` under the runtime tree — so this import shares the
 * one instance `dsh-web-fetch-http` imports later. Installing on any other copy
 * would set state that provider never reads.
 *
 * Fail-soft by construction: this is a bridge until the host installs the policy
 * itself, so an unreachable runtime, a renamed package, or a policy the package
 * rejects must leave the kernel booting exactly as it does today.
 */
const hostProxyBootstrap = ((): string => {
  const source = `import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
try {
  const runtimeDir = process.argv[2] ?? process.cwd()
  const fromRuntime = createRequire(join(runtimeDir, 'index.js'))
  const fromAnchor = createRequire(fromRuntime.resolve('@deepseek-ai/dsh/package.json'))
  const proxy = await import(pathToFileURL(fromAnchor.resolve('@deepseek-ai/dsh-http-proxy')).href)
  const environment = { get: (name) => (process.env[name] === undefined ? undefined : { value: process.env[name] }) }
  await proxy.installProxyFromEnvironment(environment, (message) => { process.stderr.write('dsh-app: ' + message + '\\n') })
} catch (error) {
  process.stderr.write('dsh-app: proxy bootstrap skipped: ' + (error?.message ?? String(error)) + '\\n')
}
`
  return `data:text/javascript,${encodeURIComponent(source)}`
})()

/**
 * Flags that install the proxy policy in the child before its entry runs.
 *
 * The bootstrap rides ahead of the entry so the policy exists before any plugin
 * mounts — the order the CLI's own profile boot establishes.
 *
 * @param enabled - whether the child's environment carries a proxy.
 * @returns the flags to place before the entry script, or none.
 */
export function hostProxyFlags(enabled: boolean): string[] {
  return enabled ? ['--import', hostProxyBootstrap] : []
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isHeaders(value: unknown): value is readonly [string, string][] {
  return Array.isArray(value) && value.every((header) => Array.isArray(header) && header.length === 2
    && typeof header[0] === 'string' && typeof header[1] === 'string')
}

/**
 * The two byte pipes the frames transport needs, or a failure naming them.
 *
 * @param child - the freshly spawned child.
 * @returns the request writer and the response reader.
 * @throws when the spawn exposed no such pair, after killing the child: without
 *   both halves it can never answer a request.
 */
function framePipes(child: ChildProcess): { request: Writable; response: Readable } {
  const request = child.stdio[REQUEST_PIPE_FD]
  const response = child.stdio[RESPONSE_PIPE_FD]
  if (!(request instanceof Writable) || !(response instanceof Readable)) {
    child.kill('SIGTERM')
    throw new Error('dsh host did not expose the required byte pipes and IPC channel')
  }
  return { request, response }
}

function assertStreamId(streamId: number): void {
  if (!Number.isInteger(streamId) || streamId < 1 || streamId > 0xffff_ffff) {
    throw new Error(`dsh host: invalid pipe stream id ${String(streamId)}`)
  }
}

function encodeFrame(type: number, streamId: number, payload: Buffer): Buffer {
  assertStreamId(streamId)
  const limit = type === REQUEST_FRAME_DATA ? PIPE_CHUNK_BYTES : MAX_CONTROL_PAYLOAD_BYTES
  if (payload.byteLength > limit) {
    throw new Error(`dsh host: request frame exceeds the ${String(limit)}-byte limit`)
  }
  const frame = Buffer.allocUnsafe(FRAME_HEADER_BYTES + payload.byteLength)
  frame.writeUInt32BE(FRAME_MAGIC, 0)
  frame.writeUInt8(type, 4)
  frame.writeUInt32BE(streamId, 5)
  frame.writeUInt32BE(payload.byteLength, 9)
  payload.copy(frame, FRAME_HEADER_BYTES)
  return frame
}

function encodeRequestStart(streamId: number, request: {
  readonly url: string
  readonly method: string
  readonly headers: readonly [string, string][]
  readonly hasBody: boolean
}): Buffer {
  return encodeFrame(REQUEST_FRAME_START, streamId, Buffer.from(JSON.stringify(request), 'utf8'))
}

function encodeRequestData(streamId: number, data: Uint8Array): Buffer {
  return encodeFrame(REQUEST_FRAME_DATA, streamId, Buffer.from(data))
}

function encodeRequestEnd(streamId: number): Buffer {
  return encodeFrame(REQUEST_FRAME_END, streamId, Buffer.alloc(0))
}

function encodeRequestCancel(streamId: number): Buffer {
  return encodeFrame(REQUEST_FRAME_CANCEL, streamId, Buffer.alloc(0))
}

/** Incremental decoder for the response pipe: frames arrive in arbitrary chunks. */
class ResponseDecoder {
  private buffer: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): ResponseFrame[] {
    this.buffer = this.buffer.byteLength === 0 ? chunk : Buffer.concat([this.buffer, chunk])
    const frames: ResponseFrame[] = []
    for (;;) {
      const frame = this.next()
      if (frame === undefined) return frames
      frames.push(frame)
    }
  }

  /** Reject an EOF that landed inside a frame. */
  finish(): void {
    if (this.buffer.byteLength !== 0) throw new Error('dsh host: response pipe ended inside a frame')
  }

  private next(): ResponseFrame | undefined {
    if (this.buffer.byteLength < FRAME_HEADER_BYTES) return undefined
    if (this.buffer.readUInt32BE(0) !== FRAME_MAGIC) throw new Error('dsh host: invalid response frame marker')
    const rawType = this.buffer.readUInt8(4)
    const streamId = this.buffer.readUInt32BE(5)
    const payloadLength = this.buffer.readUInt32BE(9)
    assertStreamId(streamId)
    const limit = rawType === RESPONSE_FRAME_DATA ? PIPE_CHUNK_BYTES : MAX_CONTROL_PAYLOAD_BYTES
    if (payloadLength > limit) {
      throw new Error(`dsh host: response frame exceeds the ${String(limit)}-byte limit`)
    }
    const frameLength = FRAME_HEADER_BYTES + payloadLength
    if (this.buffer.byteLength < frameLength) return undefined
    const payload = this.buffer.subarray(FRAME_HEADER_BYTES, frameLength)
    this.buffer = this.buffer.subarray(frameLength)
    switch (rawType) {
      case RESPONSE_FRAME_START:
        return this.parseStart(streamId, payload)
      case RESPONSE_FRAME_DATA:
        return { type: 'data', streamId, data: payload }
      case RESPONSE_FRAME_END:
        if (payloadLength !== 0) throw new Error('dsh host: response end frame carried a payload')
        return { type: 'end', streamId }
      case RESPONSE_FRAME_ERROR:
        return this.parseError(streamId, payload)
      default:
        throw new Error(`dsh host: unknown response frame type ${String(rawType)}`)
    }
  }

  private parseStart(streamId: number, payload: Buffer): ResponseFrame {
    const value = this.parseJson(payload, 'start')
    if (!isRecord(value) || !Number.isInteger(value.status) || (value.status as number) < 100
      || (value.status as number) > 599 || !isHeaders(value.headers) || typeof value.hasBody !== 'boolean') {
      throw new Error('dsh host: invalid response start payload')
    }
    return { type: 'start', streamId, status: value.status as number, headers: value.headers, hasBody: value.hasBody }
  }

  private parseError(streamId: number, payload: Buffer): ResponseFrame {
    const value = this.parseJson(payload, 'error')
    if (!isRecord(value) || typeof value.message !== 'string') {
      throw new Error('dsh host: invalid response error payload')
    }
    return { type: 'error', streamId, message: value.message }
  }

  private parseJson(payload: Buffer, subject: string): unknown {
    try {
      return JSON.parse(payload.toString('utf8')) as unknown
    } catch (error) {
      throw new Error(`dsh host: response ${subject} payload is not JSON: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}

function errorOf(reason: unknown, fallback: string): Error {
  return reason instanceof Error ? reason : new Error(fallback)
}

/**
 * How a child ended before it was ready: the derived facts of a failure whose
 * message is the child's own output (see {@link hostExitError}).
 */
export interface HostExitFacts {
  /** In words: `exit code 1`, `signal SIGKILL`. */
  how: string
  code: number | null
  signal: NodeJS.Signals | null
}

/** Where the facts ride on the Error; not enumerable, so a printed Error is unchanged. */
const HOST_EXIT_FACTS = Symbol('dsh-app.host-exit-facts')

/** An Error carrying {@link HostExitFacts}. */
interface HostExitError extends Error {
  [HOST_EXIT_FACTS]?: HostExitFacts
}

/**
 * The failure a dead child leaves behind: the MESSAGE is its own last words —
 * redacted, because a provider can echo a key into stderr, and it ends up on the
 * user-visible status line — and the FACTS ride beside it for anything durable.
 *
 * The message is deliberately NOT what a durable record reads. It is arbitrary
 * child output: measured on a real `logs/dsh-server-*.log` tail it carries the
 * full host path, the child's whole argv and the account plugin's request lines.
 * That text belongs in `dsh-kernel.log` / `dsh-server-*.log`, which already hold
 * it, and not in the event file the user is asked to send.
 *
 * @param facts - how it ended.
 * @param tail - the child's stderr tail, already trimmed.
 * @returns the Error `start()` rejects with.
 */
export function hostExitError(facts: HostExitFacts, tail: string): Error {
  const message = tail === '' ? `dsh host stopped with ${facts.how}` : `dsh host ${facts.how}: ${tail}`
  const error = new Error(redact(message)) as HostExitError
  Object.defineProperty(error, HOST_EXIT_FACTS, { value: facts })
  return error
}

/**
 * The `detail` recorded for a failed host start: derived facts only, never the
 * rejection's message (see {@link hostExitError}). An error that did not come
 * from a child's exit contributes what can still be derived of it — its `name` —
 * so the line always says WHY the start failed even when the why is only "it
 * threw".
 *
 * @param error - whatever `DshServer.start()` rejected with.
 * @param context - the shell's own counters for this attempt.
 * @returns the `detail` object of the `host.start.failed` event.
 */
export function hostStartFailureDetail(
  error: unknown,
  context: { attempt: number; transport: string },
): Record<string, string | number | null> {
  const facts = error instanceof Error ? (error as HostExitError)[HOST_EXIT_FACTS] : undefined
  return {
    attempt: context.attempt,
    transport: context.transport,
    how: facts?.how ?? (error instanceof Error ? error.name : typeof error),
    code: facts?.code ?? null,
    signal: facts?.signal ?? null,
  }
}

/** Race one settlement against a deadline without leaving a timer behind. */
async function exitsWithin(exit: Promise<void>, milliseconds: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => { resolve(false) }, milliseconds)
    timer.unref()
  })
  try {
    return await Promise.race([exit.then(() => true), timeout])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** Wait for a promise, but fail loudly instead of hanging on a wedged child. */
async function withDeadline<T>(work: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => { reject(new Error(message)) }, milliseconds)
  })
  try {
    return await Promise.race([work, timeout])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/**
 * One incremental line split of child output: the complete lines a chunk
 * finished, and the unterminated remainder the next chunk continues.
 *
 * `\n` and `\r\n` both end a line. A remainder longer than
 * {@link MAX_PENDING_LINE_CHARS} is cut into forwarded lines of that length, so
 * a line the child never ends cannot grow this process's memory (see the
 * constant).
 *
 * @param pending - the remainder the previous chunk left.
 * @param chunk - one decoded chunk of stdout or stderr.
 * @returns the lines to forward, in order, and the remainder to carry.
 */
export function childOutputLines(pending: string, chunk: string): { lines: string[]; rest: string } {
  const parts = `${pending}${chunk}`.split(/\r?\n/u)
  let rest = parts.pop() ?? ''
  while (rest.length > MAX_PENDING_LINE_CHARS) {
    parts.push(rest.slice(0, MAX_PENDING_LINE_CHARS))
    rest = rest.slice(MAX_PENDING_LINE_CHARS)
  }
  return { lines: parts, rest }
}

/**
 * The child's stderr tail with one more line, still at most
 * {@link MAX_STDERR_TAIL} characters.
 *
 * The line is capped BEFORE it is joined. `slice(-MAX_STDERR_TAIL)` returns a
 * view into the string it sliced, so a tail taken from a longer line would keep
 * that line's whole buffer alive for as long as this child instance lives — the
 * failure card reads only these characters, and nothing else should be held.
 *
 * @param tail - the current tail.
 * @param line - one complete stderr line.
 * @returns the last `MAX_STDERR_TAIL` characters of `tail` + `line` + newline.
 */
export function stderrTailAfter(tail: string, line: string): string {
  const kept = line.length > MAX_STDERR_TAIL ? line.slice(0, MAX_STDERR_TAIL) : line
  return `${tail}${kept}\n`.slice(-MAX_STDERR_TAIL)
}

/**
 * One dsh desktop host process.
 *
 * An instance is single-use: `start()` spawns, `fetch()` serves, `stop()`
 * tears down, and a restart is a new instance (the shell's crash-restart path
 * does exactly that). That keeps the two halves of the protocol — the request
 * stream ids, the ready flag — from ever describing a previous process. The one
 * exception is `start()`'s own retry for an argv shape the child refused: it
 * spawns a second child inside the same instance, with every protocol field
 * reset first (see {@link DshHost.resetAttempt}).
 */
export class DshHost implements DshAppTarget {
  private child: ChildProcess | undefined
  private requestPipe: Writable | undefined
  private responsePipe: Readable | undefined
  private decoder = new ResponseDecoder()
  private requestWriteTail: Promise<void> = Promise.resolve()
  private nextStreamId = 1
  private readonly pending = new Map<number, PendingResponse>()
  private readonly blockedResponses = new Set<number>()
  private ready = false
  private stopping = false
  private version: string | undefined
  /** Decided at start, from the host package's own version (see {@link hostTransport}). */
  private transport: HostTransport = DEFAULT_HOST_TRANSPORT
  /** Web transport: what the child reported, before the exchange below. */
  private webReady: { url: string; injections: HostIndexInjection[] } | undefined
  /**
   * The startup credential this child was answered with (`starting` →
   * `desktop-auth`, 0.2.3-alpha.1 and later), which doubles as its session
   * cookie. Undefined for a host of an older line, whose URL still carries a
   * token to trade (see {@link openWebSession}).
   */
  private desktopAuthSecret: string | undefined
  /** Web transport: where the child is and how to reach it; undefined until authenticated. */
  private webSession: HostWebSession | undefined
  private stderrTail = ''
  private failureReported = false
  private exitPromise: Promise<void> | undefined
  private settleReady!: () => void
  private failReady!: (error: Error) => void
  /**
   * In-flight `update-tasks` / `quit-inspection` exchanges, by request id. The
   * child answers each on the IPC channel with the same id; a request that is
   * never answered must not hang a quit, so every wait is bounded by the
   * caller's own timeout (see {@link askHostTasks}).
   */
  private readonly hostQuestions = new Map<number, (event: HostTaskAnswer) => void>()
  private nextQuestionId = 1
  private readyPromise = new Promise<void>((resolve, reject) => {
    this.settleReady = resolve
    this.failReady = reject
  })

  constructor(private readonly options: DshHostOptions) {}

  /** Whether a host this instance started is still alive. */
  get isRunning(): boolean {
    return this.child !== undefined && this.child.exitCode === null && !this.child.killed
  }

  /** dsh version the host reported in its `ready` message, once it has. */
  get dshVersion(): string | undefined {
    return this.version
  }

  /**
   * Spawn the host and wait until it reports its composition active.
   *
   * Both the argv shape and the transport are read off the host package's own
   * version. A version this shell has no mapping for starts on the current shape
   * and falls back to the other one when the child refuses it — that refusal is
   * the child's own `unsupported internal option`, answered before it composes
   * anything, so a host line the shell has never seen still boots.
   *
   * @returns once the host answers requests.
   */
  async start(): Promise<void> {
    if (this.child !== undefined) {
      await this.readyPromise
      return
    }
    // One credential per CHILD, so a reused instance starts clean: `stop()` and
    // `resetAttempt()` clear it too, but a failed attempt can leave the field
    // set while the child is already gone, and the next child's `starting`
    // would then be read as a duplicate and ignored (its 90 s wait would time
    // out). Today `DshServer.start()` builds a new DshHost per start, so this
    // is the re-entrancy contract rather than a live path.
    this.desktopAuthSecret = undefined
    const version = hostPackageVersion(this.options.runtimeDir)
    const decision = decideArgShape(version)
    const transport = decideTransport(version)
    this.transport = transport.transport
    let shape = decision.shape
    this.options.onLog?.(decision.log)
    if (transport.log !== undefined) this.options.onLog?.(transport.log)
    for (let attempt = 0; ; attempt += 1) {
      const spawnedAt = Date.now()
      try {
        await this.startAttempt(shape)
        return
      } catch (error) {
        const message = errorOf(error, 'dsh host failed to start').message
        // The web transport's positional shape is fixed by its release and has
        // no counterpart to fall back to: the startAttempt log line already
        // names the argv it used, and the failure is reported as it stands.
        if (this.transport !== 'frames'
          || decision.mapped || attempt > 0 || Date.now() - spawnedAt > HOST_SHAPE_RETRY_WINDOW_MS
          || !HOST_SHAPE_REJECTION.test(message)) {
          throw error
        }
        const refused = shape
        shape = refused === 'project-only' ? 'runtime-and-project' : 'project-only'
        const reason = message.split(/\r?\n/u, 1)[0]?.slice(0, MAX_SHAPE_REASON_CHARS) ?? ''
        this.options.onLog?.(`dsh host: argv shape ${shape} (fallback: the host refused ${refused} — ${reason})`)
        this.resetAttempt()
      }
    }
  }

  /**
   * One spawn attempt in one argv shape, up to readiness or the failure that
   * condemned it. The child is gone by the time this rejects, so the caller may
   * start another.
   *
   * @param shape - how to lay out the child's positional arguments.
   */
  private async startAttempt(shape: HostArgShape): Promise<void> {
    const { executable, projectDir, env, proxyBootstrap } = this.options
    const web = this.transport === 'web'
    // Runtime and package-manager overrides are removed rather than inherited:
    // NODE_OPTIONS can inject a require hook into the child, NODE_PATH can
    // shadow the runtime's own packages, and the npm/pnpm variables a `npm run`
    // parent leaves behind describe a project this child is not.
    const childEnv: NodeJS.ProcessEnv = {}
    for (const [name, value] of Object.entries(env)) {
      if (name === 'NODE_OPTIONS' || name === 'NODE_PATH' || /^DSH_DESKTOP_/u.test(name) || /^(?:npm|pnpm|corepack)_/iu.test(name)) continue
      childEnv[name] = value
    }
    // Electron's binary has to be told to behave as Node; a real Node ignores
    // the variable, and the shell deliberately ships a real one for the child
    // (see the DshHost note in index.ts about the profile resolver's addon).
    if (/^electron/iu.test(path.basename(executable))) childEnv.ELECTRON_RUN_AS_NODE = '1'
    // The bundled package manager goes on this child's PATH, and through it on
    // the PATH of everything the child spawns: the kernel's CLI path runs
    // `execa('pnpm')`, resolving the command NAME, so without this a package
    // operation from the in-app market or the kernel's own plugin page works only
    // on a machine that happens to have pnpm installed. Applied after the filter
    // above, which drops the parent's own npm/pnpm variables.
    const pnpmBin = this.options.pnpmTree === undefined ? undefined : hostPnpmBinDir(this.options.pnpmTree)
    if (pnpmBin !== undefined) {
      const pathKey = Object.keys(childEnv).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH'
      childEnv[pathKey] = `${pnpmBin}${path.delimiter}${childEnv[pathKey] ?? ''}`
    }
    // The primary-runtime path is resolved before the spawn, so a data directory
    // the shell cannot answer is a start failure with a reason rather than a
    // child that reports a path nobody can explain.
    const args = web
      ? webShapeArgs(this.options, await preparePrimaryRuntime(
        this.options.userDataDir,
        this.options.officePrimaryRuntime,
      ))
      : shapeArgs(shape, this.options)
    if (web) {
      // The one shape this shell cannot vary, echoed so a child that refuses it
      // leaves the arguments it refused in the log.
      this.options.onLog?.(`dsh host: web argv ${JSON.stringify(args)}`)
    }
    const child = spawn(executable, [...hostProxyFlags(proxyBootstrap === true), ...args], {
      cwd: projectDir,
      env: childEnv,
      // Index positions ARE the descriptors: 3 request pipe, 4 response pipe,
      // 5 the IPC channel Node wires up itself. The web transport has no pipes;
      // the IPC channel is there from the start because the child may send a
      // `fatal` long before it reports anything else.
      stdio: web ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe', 'pipe', 'pipe', 'ipc'],
      windowsHide: true,
    })
    const pipes = web ? undefined : framePipes(child)
    this.child = child
    this.requestPipe = pipes?.request
    this.responsePipe = pipes?.response
    // Every handler below belongs to THIS child, and a retried attempt's
    // predecessor can still emit after its replacement is live — a closing pipe
    // or a last log line — which would otherwise fail the new attempt with the
    // old one's death (measured: the refused first attempt's response pipe ends
    // right as the retry is reaching ready). One predicate decides.
    const live = (): boolean => this.child === child

    // Both output streams are drained line by line: a child log line is the only
    // diagnostic a failed composition leaves behind, and an unread pipe would
    // block the child as soon as its buffer filled.
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    const lineBuffers = new Map<NodeJS.ReadableStream, string>()
    const forward = (stream: NodeJS.ReadableStream) => (chunk: string) => {
      if (!live()) return
      const { lines, rest } = childOutputLines(lineBuffers.get(stream) ?? '', chunk)
      lineBuffers.set(stream, rest)
      for (const line of lines) {
        if (stream === child.stderr) this.stderrTail = stderrTailAfter(this.stderrTail, line)
        this.options.onLog?.(line)
      }
    }
    child.stdout?.on('data', forward(child.stdout))
    child.stderr?.on('data', forward(child.stderr))

    if (pipes !== undefined) {
      pipes.response.on('data', (chunk: Buffer) => { if (live()) this.acceptResponseBytes(chunk) })
      pipes.response.once('end', () => {
        if (!live()) return
        try {
          this.decoder.finish()
          this.fail(new Error('dsh host response pipe ended'))
        } catch (error) {
          this.fail(errorOf(error, 'dsh host response pipe failed'))
        }
      })
      pipes.request.once('error', (error: Error) => { if (live()) this.fail(error) })
      pipes.response.once('error', (error: Error) => { if (live()) this.fail(error) })
    }
    child.on('message', (message: unknown) => {
      if (!live()) return
      if (!isHostEvent(message)) {
        // An unknown tag is version skew, not corruption: the host line grows
        // messages of its own (0.1.7 added `platform-session`), and killing the
        // child over a tag this shell has never heard of turned a newer kernel
        // into "the app does not start". The tag is logged, never the payload;
        // the message is dropped and the host keeps running.
        this.options.onLog?.(`dsh host: ignoring an IPC event this shell does not know (${hostEventTag(message)})`)
        return
      }
      this.handleMessage(message)
    })
    child.once('error', (error: Error) => { if (live()) this.fail(error) })
    this.exitPromise = new Promise<void>((resolve) => {
      child.once('exit', (code, signal) => {
        if (!live()) {
          resolve()
          return
        }
        this.child = undefined
        if (this.stopping) {
          resolve()
          return
        }
        // Before readiness the failure belongs to start()'s rejection — firing
        // onExit as well would count one crash twice and skip the backoff retry.
        if (!this.ready) this.fail(this.exitError(code, signal))
        else this.options.onExit?.(code, signal)
        resolve()
      })
    })

    try {
      await withDeadline(
        this.readyPromise,
        HOST_READY_TIMEOUT_MS,
        `dsh host did not become ready within ${String(HOST_READY_TIMEOUT_MS / 1000)}s`,
      )
      if (web) await this.openWebSession()
    } catch (error) {
      await this.stop().catch(() => undefined)
      throw error
    }
  }

  /**
   * Establish the session the window's requests ride: the origin the child
   * reported, and the cookie every forwarded request must carry.
   *
   * Two credential generations, told apart by what this child was sent, never
   * by a version comparison:
   *
   *   - 0.2.3-alpha.1 and later: the shell answered the child's `starting` with
   *     a secret, and that secret IS the cookie (`dsh-desktop-session=<secret>`).
   *     Nothing is fetched here — there is no token in the URL to spend.
   *   - older hosts: the URL carries a one-shot token that is traded for a
   *     `set-cookie` ({@link authenticateHostWeb}). Kept so a kernel rolled
   *     back to the previous line still boots.
   *
   * Both halves are start conditions: a host whose session cannot be
   * established answers every forwarded request with a refusal, so the start
   * fails here rather than at the first page load. A URL carrying a token is
   * never kept or logged — only its origin is worth a line.
   */
  private async openWebSession(): Promise<void> {
    const ready = this.webReady
    if (ready === undefined) throw new Error('dsh host: the web transport reported ready without a URL')
    const secret = this.desktopAuthSecret
    const auth = secret === undefined
      ? await withDeadline(
        authenticateHostWeb(ready.url),
        HOST_READY_TIMEOUT_MS,
        `dsh host did not answer its own authentication URL within ${String(HOST_READY_TIMEOUT_MS / 1000)}s`,
      )
      : { origin: new URL(ready.url).origin, cookie: `${DESKTOP_SESSION_COOKIE}=${secret}` }
    this.webSession = { ...auth, injections: ready.injections, appOrigin: APP_ORIGIN }
    this.options.onLog?.(`dsh host: web transport ready at ${auth.origin}`)
  }

  /**
   * The host origin and cookie the window's OWN connections must carry.
   *
   * The client streams over a WebSocket straight to the host (the transport row
   * this shell injects names it), so that handshake — not just the proxied
   * requests — has to be authenticated. The session rewrite that does it
   * (`host-stream-auth.ts`) reads the pair from here.
   *
   * @returns the origin and cookie once the web transport is ready, else
   *   undefined (the frames transport has neither).
   */
  webTarget(): { origin: string; cookie: string } | undefined {
    const session = this.webSession
    return session === undefined ? undefined : { origin: session.origin, cookie: session.cookie }
  }

  /**
   * Clear everything one attempt wrote, so the next one describes only its own
   * child: the pipes, the frame decoder, the stream-id counter, the ready
   * promise and the child's stderr tail.
   *
   * Only reachable between attempts, before the first `ready` — start() has not
   * resolved, so nothing can have called `fetch()` and the pending-response maps
   * are simply empty.
   */
  private resetAttempt(): void {
    this.child = undefined
    this.requestPipe = undefined
    this.responsePipe = undefined
    this.decoder = new ResponseDecoder()
    this.requestWriteTail = Promise.resolve()
    this.nextStreamId = 1
    this.pending.clear()
    this.blockedResponses.clear()
    this.ready = false
    this.stopping = false
    this.version = undefined
    this.webReady = undefined
    this.desktopAuthSecret = undefined
    this.webSession = undefined
    this.stderrTail = ''
    this.failureReported = false
    this.exitPromise = undefined
    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.settleReady = resolve
      this.failReady = reject
    })
  }

  /**
   * Forward one `dsh-app://app/…` request to the host and stream its response
   * back. The request body is uploaded chunk by chunk, so a large export or
   * file upload never has to fit in memory twice.
   * @param request - the protocol request, body included.
   * @returns the host's response; its body streams until the child ends it.
   */
  async fetch(request: Request): Promise<Response> {
    if (this.transport === 'web') return this.fetchWeb(request)
    const child = this.child
    if (child === undefined || !child.connected || this.requestPipe === undefined || !this.ready) {
      throw new Error('dsh host is not running')
    }
    if (this.nextStreamId > 0xffff_ffff) throw new Error('dsh host exhausted its request stream ids')
    const streamId = this.nextStreamId++
    const method = request.method.toUpperCase()
    const hasBody = method !== 'GET' && method !== 'HEAD' && request.body !== null
    return new Promise<Response>((resolve, reject) => {
      const pending: PendingResponse = { resolve, reject, responseStarted: false, uploadOpen: hasBody }
      const abort = (): void => {
        if (!this.pending.has(streamId)) return
        const error = errorOf(request.signal.reason, 'request aborted')
        pending.uploadOpen = false
        void pending.requestReader?.cancel(error).catch(() => undefined)
        void this.enqueueRequestFrame(encodeRequestCancel(streamId)).catch((pipeError: unknown) => {
          this.fail(errorOf(pipeError, 'dsh host request pipe failed'))
        })
        if (pending.controller === undefined) pending.reject(error)
        else pending.controller.error(error)
        this.finishPending(streamId, false)
      }
      if (request.signal.aborted) {
        reject(errorOf(request.signal.reason, 'request aborted'))
        return
      }
      request.signal.addEventListener('abort', abort, { once: true })
      pending.removeAbort = () => { request.signal.removeEventListener('abort', abort) }
      this.pending.set(streamId, pending)
      void this.pumpRequest(streamId, request, hasBody).catch((error: unknown) => {
        this.failPending(streamId, errorOf(error, 'dsh host request upload failed'))
      })
    })
  }

  /**
   * Forward one request over the web transport.
   *
   * There is no per-request stream to track here: the child is an HTTP server,
   * so a request is one `fetch` call, and cancellation rides the request's own
   * abort signal. The cookie and the boot rows come from the start's exchange
   * (see {@link openWebSession}).
   *
   * @param request - the protocol request, body included.
   * @returns the child's response, index document rewritten.
   */
  private async fetchWeb(request: Request): Promise<Response> {
    const child = this.child
    const session = this.webSession
    // Liveness here is the PROCESS, not the IPC channel: this transport's
    // requests travel over the child's own listener, which stays answerable
    // even if the channel closed.
    if (child === undefined || child.exitCode !== null || child.killed || session === undefined || !this.ready) {
      throw new Error('dsh host is not running')
    }
    return forwardHostWebRequest(request, session)
  }

  /**
   * Ask the host whether stopping it now would interrupt work, optionally
   * locking admission first.
   *
   * This is the host's OWN answer, not a guess: the child counts a generating or
   * tool-running agent (subagents and turns waiting for approval included),
   * queued inbox messages, and running or stopping background jobs (see its
   * `hasDesktopActiveTasks`). The shell needs it because quitting to install
   * kills whatever is running, and that must not happen silently.
   *
   * A `lock` additionally refuses NEW API requests and drains the admitted ones
   * before answering, which is what makes the answer the final word: nothing can
   * start between the answer and the quit.
   *
   * Every failure reads as ACTIVE. The child treats an unanswerable inspection
   * the same way ("the shell treats an unknown state as interruptible work and
   * asks before quitting"), and so must we: the caller is deciding whether to
   * kill a process, so the safe default is the one that does not.
   *
   * @param action - `inspect` to ask, `lock` to ask and hold, `unlock` to release.
   * @param timeoutMs - how long to wait for the answer before reading it as active.
   * @returns the child's answer, or `{ active: true }` when it could not be read.
   */
  async askHostTasks(action: HostTaskAction, timeoutMs: number): Promise<HostTaskAnswer> {
    const child = this.child
    // A frames-transport child (≤0.1.5) has no such control, and a child that is
    // already gone has no work left to interrupt — the second is a clean `false`,
    // the first must read as active because its work is invisible to us.
    if (child === undefined || child.exitCode !== null || child.killed || !child.connected) {
      return { active: child !== undefined }
    }
    if (this.transport !== 'web') return { active: true }
    const requestId = this.nextQuestionId++
    const answer = new Promise<HostTaskAnswer>((resolve) => {
      this.hostQuestions.set(requestId, resolve)
    })
    try {
      child.send({ type: 'update-tasks', requestId, action })
    } catch (err) {
      this.hostQuestions.delete(requestId)
      return { active: true, error: (err as Error).message }
    }
    // The timer is what keeps a lost answer from hanging a quit forever; the
    // entry is removed here rather than by the answer, so a late reply finds
    // nothing and cannot settle a later question.
    const timeout = new Promise<HostTaskAnswer>((resolve) => {
      setTimeout(() => {
        if (this.hostQuestions.delete(requestId)) resolve({ active: true, error: 'the host did not answer in time' })
      }, timeoutMs).unref?.()
    })
    return Promise.race([answer, timeout])
  }

  /**
   * Ask the host whether it is holding work a quit would destroy.
   *
   * `quit-inspection` is the child's quit-specific question (0.1.7-rc.2 and later;
   * it also reports scheduled tasks). A host that predates it IGNORES the request
   * rather than refusing it, so the fallback cannot be a caught send error — it is
   * the timeout: a question that went unanswered is re-asked through
   * `update-tasks`, which every web-transport host line has answered. If that also
   * goes unanswered the answer is still `active: true`, exactly as
   * {@link askHostTasks} reads it.
   *
   * @param timeoutMs - how long to wait for each question before reading it as active.
   * @returns whether a quit would interrupt work.
   */
  async inspectQuit(timeoutMs: number): Promise<HostTaskAnswer> {
    const child = this.child
    if (child === undefined || child.exitCode !== null || child.killed || !child.connected) {
      return { active: child !== undefined }
    }
    if (this.transport !== 'web') return { active: true }
    const requestId = this.nextQuestionId++
    const answer = new Promise<HostTaskAnswer>((resolve) => {
      this.hostQuestions.set(requestId, resolve)
    })
    try {
      child.send({ type: 'quit-inspection', requestId })
    } catch (err) {
      this.hostQuestions.delete(requestId)
      return this.askHostTasks('inspect', timeoutMs)
    }
    const timeout = new Promise<HostTaskAnswer | null>((resolve) => {
      setTimeout(() => {
        if (this.hostQuestions.delete(requestId)) resolve(null)
      }, timeoutMs).unref?.()
    })
    const settled = await Promise.race([answer, timeout])
    // A null here is the timeout: the request was ignored (a host older than
    // 0.1.7-rc.2) or the host is stuck. Re-ask the way every line answers.
    return settled ?? this.askHostTasks('inspect', timeoutMs)
  }

  /** Request teardown and wait for the child to be gone. */
  async stop(): Promise<void> {
    const child = this.child
    if (child === undefined) return
    this.stopping = true
    this.blockedResponses.clear()
    this.responsePipe?.resume()
    const exited = this.exitPromise ?? Promise.resolve()
    try {
      if (child.connected) child.send({ type: 'shutdown' })
    } catch {
      // A channel that closed between the check and the send is already teardown.
    }
    // Destroying the parent's write end is what releases the child's pending
    // Windows pipe read: without it a stopped reader keeps it parked on read()
    // and the process never exits. The web transport has no such pipe — its
    // child closes its own listener and exits — so this is a no-op there.
    this.requestPipe?.destroy()
    if (!await exitsWithin(exited, HOST_SHUTDOWN_GRACE_MS)) {
      child.kill('SIGTERM')
      if (!await exitsWithin(exited, HOST_SIGNAL_GRACE_MS)) {
        await this.killTree(child)
        if (!await exitsWithin(exited, HOST_SIGNAL_GRACE_MS)) {
          throw new Error('dsh host did not exit after being killed')
        }
      }
    }
    this.child = undefined
    this.requestPipe = undefined
    this.responsePipe = undefined
    this.webReady = undefined
    this.desktopAuthSecret = undefined
    this.webSession = undefined
  }

  /**
   * Kill the host and its own children. On Windows `child.kill` terminates one
   * process and leaves anything the host spawned (a shell tool's child, a
   * native helper) behind, so the tree killer is the only way to guarantee the
   * app leaves nothing running after it quits.
   */
  private async killTree(child: ChildProcess): Promise<void> {
    const pid = child.pid
    if (pid === undefined) return
    if (process.platform === 'win32') {
      await new Promise<void>((resolve) => {
        const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
        killer.once('exit', () => { resolve() })
        killer.once('error', () => { resolve() })
      })
      return
    }
    child.kill('SIGKILL')
  }

  /** The failure a dead child leaves behind, with its own last words. */
  private exitError(code: number | null, signal: NodeJS.Signals | null): Error {
    const how = code === null ? `signal ${String(signal)}` : `exit code ${String(code)}`
    return hostExitError({ how, code, signal }, this.stderrTail.trim())
  }

  private async pumpRequest(streamId: number, request: Request, hasBody: boolean): Promise<void> {
    const headers: Array<[string, string]> = []
    // `Headers` is iterable in the browser only with DOM.Iterable; forEach is
    // the shape both lib sets agree on.
    request.headers.forEach((value, name) => { headers.push([name, value]) })
    await this.enqueueRequestFrame(encodeRequestStart(streamId, {
      url: request.url,
      method: request.method.toUpperCase(),
      headers,
      hasBody,
    }))
    if (!hasBody) return
    const body = request.body
    if (body === null) throw new Error('dsh host request body disappeared before upload')
    const reader = body.getReader()
    const pending = this.pending.get(streamId)
    if (pending === undefined) {
      await reader.cancel()
      return
    }
    pending.requestReader = reader
    try {
      for (;;) {
        const next = await reader.read()
        if (next.done) break
        for (let offset = 0; offset < next.value.byteLength; offset += PIPE_CHUNK_BYTES) {
          if (!this.pending.has(streamId)) return
          await this.enqueueRequestFrame(encodeRequestData(streamId, next.value.subarray(offset, offset + PIPE_CHUNK_BYTES)))
        }
      }
      const live = this.pending.get(streamId)
      if (live !== undefined) {
        await this.enqueueRequestFrame(encodeRequestEnd(streamId))
        live.uploadOpen = false
      }
    } finally {
      reader.releaseLock()
      const live = this.pending.get(streamId)
      if (live?.requestReader === reader) delete live.requestReader
    }
  }

  /** Serialize every request-pipe write, applying the pipe's own backpressure. */
  private enqueueRequestFrame(frame: Buffer): Promise<void> {
    const write = this.requestWriteTail.then(async () => {
      const pipe = this.requestPipe
      if (pipe === undefined || pipe.destroyed) throw new Error('dsh host request pipe is unavailable')
      if (!pipe.write(frame)) await once(pipe, 'drain')
    })
    this.requestWriteTail = write.catch(() => undefined)
    return write
  }

  private acceptResponseBytes(chunk: Buffer): void {
    try {
      for (const frame of this.decoder.push(chunk)) this.handleResponseFrame(frame)
    } catch (error) {
      this.fail(errorOf(error, 'dsh host response pipe failed'))
      this.child?.kill('SIGTERM')
    }
  }

  private handleResponseFrame(frame: ResponseFrame): void {
    const pending = this.pending.get(frame.streamId)
    if (pending === undefined) {
      // A response for a stream this process never opened is a protocol
      // violation, but one for a stream it already finished is not (the
      // renderer can abort a request while the host is still answering it).
      if (frame.streamId >= this.nextStreamId) {
        throw new Error(`dsh host responded for unknown stream ${String(frame.streamId)}`)
      }
      return
    }
    switch (frame.type) {
      case 'start': {
        if (pending.responseStarted) throw new Error(`dsh host started stream ${String(frame.streamId)} twice`)
        pending.responseStarted = true
        let body: ReadableStream<Uint8Array> | null = null
        if (frame.hasBody) {
          body = new ReadableStream<Uint8Array>({
            start: (controller) => { pending.controller = controller },
            // The child pauses its own pipe when a frame does not fit; resuming
            // it is this side's job once the consumer asked for more.
            pull: () => {
              this.blockedResponses.delete(frame.streamId)
              this.resumeResponsePipe()
            },
            cancel: (reason) => { this.cancelResponse(frame.streamId, reason) },
          })
        }
        pending.resolve(new Response(body, {
          status: frame.status,
          headers: new Headers(frame.headers.map(([name, value]) => [name, value] as [string, string])),
        }))
        return
      }
      case 'data': {
        const controller = pending.controller
        if (!pending.responseStarted || controller === undefined) {
          throw new Error(`dsh host sent body data before a body start for stream ${String(frame.streamId)}`)
        }
        controller.enqueue(frame.data)
        if ((controller.desiredSize ?? 0) <= 0) {
          this.blockedResponses.add(frame.streamId)
          this.responsePipe?.pause()
        }
        return
      }
      case 'end':
        if (!pending.responseStarted) {
          throw new Error(`dsh host ended stream ${String(frame.streamId)} before its response start`)
        }
        pending.controller?.close()
        this.finishPending(frame.streamId, true)
        return
      case 'error':
        this.failPending(frame.streamId, new Error(frame.message))
        return
      default:
        frame satisfies never
    }
  }

  private cancelResponse(streamId: number, reason: unknown): void {
    const pending = this.pending.get(streamId)
    if (pending === undefined) return
    pending.uploadOpen = false
    void pending.requestReader?.cancel(reason).catch(() => undefined)
    void this.enqueueRequestFrame(encodeRequestCancel(streamId)).catch((error: unknown) => {
      this.fail(errorOf(error, 'dsh host request pipe failed'))
    })
    this.finishPending(streamId, false)
  }

  /** Fail one response and tell the host to stop working on it. */
  private failPending(streamId: number, error: Error): void {
    const pending = this.pending.get(streamId)
    if (pending === undefined) return
    pending.uploadOpen = false
    void pending.requestReader?.cancel(error).catch(() => undefined)
    if (pending.controller === undefined) pending.reject(error)
    else pending.controller.error(error)
    void this.enqueueRequestFrame(encodeRequestCancel(streamId)).catch((pipeError: unknown) => {
      this.fail(errorOf(pipeError, 'dsh host request pipe failed'))
    })
    this.finishPending(streamId, false)
  }

  private finishPending(streamId: number, cancelOpenUpload: boolean): void {
    const pending = this.pending.get(streamId)
    if (pending === undefined) return
    if (cancelOpenUpload && pending.uploadOpen) {
      pending.uploadOpen = false
      void pending.requestReader?.cancel().catch(() => undefined)
      void this.enqueueRequestFrame(encodeRequestCancel(streamId)).catch((error: unknown) => {
        this.fail(errorOf(error, 'dsh host request pipe failed'))
      })
    }
    pending.removeAbort?.()
    this.pending.delete(streamId)
    this.blockedResponses.delete(streamId)
    this.resumeResponsePipe()
  }

  private resumeResponsePipe(): void {
    if (this.blockedResponses.size === 0) this.responsePipe?.resume()
  }

  /**
   * One IPC message from the child, read against the transport it was started
   * on: the two transports' `ready` messages share a type tag and nothing else,
   * and accepting the wrong one would leave the shell forwarding to a surface
   * that is not there.
   */
  private handleMessage(message: HostEvent): void {
    switch (message.type) {
      case 'ready':
        if (this.transport === 'web') {
          if (message.url === undefined) {
            this.fail(new Error('dsh host reported the framed protocol while it was started on the web transport'))
            return
          }
          let injections: HostIndexInjection[]
          try {
            injections = parseHostInjections(message.injections)
          } catch (error) {
            this.fail(errorOf(error, 'dsh host reported an unusable injection table'))
            return
          }
          this.webReady = { url: message.url, injections }
          this.ready = true
          this.settleReady()
          return
        }
        if (message.protocolVersion === undefined) {
          this.fail(new Error('dsh host reported the web transport while it was started on the framed pipes'))
          return
        }
        if (message.protocolVersion !== HOST_PROTOCOL_VERSION) {
          this.fail(new Error(`dsh host speaks protocol ${String(message.protocolVersion)}, this shell speaks ${String(HOST_PROTOCOL_VERSION)}`))
          return
        }
        this.ready = true
        this.version = message.dshVersion
        this.settleReady()
        return
      case 'starting': {
        // The child is waiting for its startup credential (0.2.3-alpha.1 and
        // later; see the module header). One secret per child: the child's own
        // receiver refuses a second delivery, so only the first `starting` is
        // answered. A host of an older line never sends this tag and gets the
        // token exchange instead.
        if (this.transport !== 'web' || this.desktopAuthSecret !== undefined) return
        const child = this.child
        if (child === undefined || !child.connected) return
        const secret = randomBytes(32).toString('base64url')
        try {
          child.send({ type: 'desktop-auth', secret }, (error) => {
            if (error === null) return
            // The IPC error's own message stays OUT of the failure text: it is
            // rendered in the status line and the failure card, and Node's
            // serialization errors are not guaranteed to be message-free
            // (upstream's desktop app discards them for the same reason). The
            // cause still reaches the log, where `redact` applies.
            this.options.onLog?.(`dsh host: credential send failed: ${redact(error.message)}`)
            this.fail(new Error('dsh host did not accept its startup credential'))
          })
        } catch (error) {
          this.options.onLog?.(`dsh host: credential send failed: ${redact(errorOf(error, 'credential send').message)}`)
          this.fail(new Error('dsh host did not accept its startup credential'))
          return
        }
        this.desktopAuthSecret = secret
        return
      }
      case 'fatal':
        this.fail(new Error(redact(message.message)))
        return
      case 'shutdown-complete':
        // The shutdown acknowledgement needs no bookkeeping: stop() waits for the
        // process itself, which is what proves the teardown.
        return
      case 'update-tasks':
      case 'quit-inspection': {
        // An ANSWER to a question this shell asked (see `askHostTasks` and
        // `inspectQuit`). Both carry the same two fields, and both are read the
        // same way: `active` / `activeTasks` says whether work is in flight, and
        // `error` is the child's diagnostic when it could not tell. A request id
        // nobody is waiting on is dropped — a late answer after a timeout must
        // not settle a later question.
        const waiting = this.hostQuestions.get(message.requestId)
        if (waiting === undefined) return
        this.hostQuestions.delete(message.requestId)
        waiting(message.type === 'update-tasks'
          ? { active: message.active, ...(message.error === undefined ? {} : { error: message.error }) }
          : { active: message.activeTasks, ...(message.error === undefined ? {} : { error: message.error }) })
        return
      }
      case 'platform-session':
        // Upstream's account-session report (0.1.7+): the credential snapshot an
        // embedded Platform view (usage / top-up) needs. Upstream delivers it over
        // this private IPC channel precisely so it never touches a renderer, so the
        // payload is forwarded straight to the main process and NOT logged — a log
        // line would put a bearer token in a file.
        this.options.onPlatformSession?.(readPlatformSession(message.session))
        return
      default:
        message satisfies never
    }
  }

  /** Fail readiness and every in-flight request exactly once. */
  private fail(error: Error): void {
    this.failReady(error)
    if (this.failureReported) return
    this.failureReported = true
    for (const pending of this.pending.values()) {
      void pending.requestReader?.cancel(error).catch(() => undefined)
      if (pending.controller === undefined) pending.reject(error)
      else pending.controller.error(error)
      pending.removeAbort?.()
    }
    this.pending.clear()
    this.blockedResponses.clear()
    this.responsePipe?.resume()
  }
}

/**
 * Read the account session out of a `platform-session` payload.
 *
 * The payload arrives from the kernel and is treated as UNTRUSTED input: only the
 * fields this shell actually uses are read, each is type-checked, and anything
 * else — a future shape, a partial object, a null — becomes `null`, which the
 * caller reads as "no account". Returning null rather than throwing is deliberate:
 * a malformed session must leave the app running with the account surface simply
 * signed out, not fail the host handshake.
 *
 * `token` is required: a session without one cannot open an authenticated view.
 * `userId` is optional by design — the kernel publishes null until a profile read
 * has succeeded — and any other value becomes null rather than a storage key.
 *
 * @param value - the raw `session` field of the host's message.
 * @returns the session this shell can use, or null.
 */
export function readPlatformSession(value: unknown): PlatformSession | null {
  if (!isRecord(value)) return null
  const { origin, token, userId, embeddedPageDist, requestHeaders } = value
  if (typeof origin !== 'string' || origin === '') return null
  if (typeof token !== 'string' || token === '') return null
  const headers: Record<string, string> = {}
  if (isRecord(requestHeaders)) {
    for (const [name, headerValue] of Object.entries(requestHeaders)) {
      // Header names and values come from the kernel's own configuration, but a
      // non-string value would corrupt the request rather than be ignored.
      if (typeof headerValue === 'string' && headerValue !== '') headers[name.toLowerCase()] = headerValue
    }
  }
  return {
    origin,
    token,
    userId: typeof userId === 'string' && userId !== '' ? userId : null,
    ...(typeof embeddedPageDist === 'string' && embeddedPageDist !== '' ? { embeddedPageDist } : {}),
    ...(Object.keys(headers).length > 0 ? { requestHeaders: headers } : {}),
  }
}

function isHostEvent(message: unknown): message is HostEvent {
  if (!isRecord(message) || typeof message.type !== 'string') return false
  switch (message.type) {
    case 'ready':
      // Either transport's ready: `handleMessage` reads the pair the shell
      // started this child on, and refuses the other one by name.
      return (typeof message.protocolVersion === 'number' && typeof message.dshVersion === 'string')
        || typeof message.url === 'string'
    case 'starting':
      // The credential wait (0.2.3-alpha.1 and later). The runId is optional:
      // it exists for the child's own diagnostics, and the shell's only duty on
      // this tag is to answer it with the secret.
      return message.runId === undefined || typeof message.runId === 'string'
    case 'fatal':
      return typeof message.message === 'string'
    case 'shutdown-complete':
      return true
    case 'update-tasks':
      return Number.isSafeInteger(message.requestId) && typeof message.active === 'boolean'
        && (message.error === undefined || typeof message.error === 'string')
    case 'quit-inspection':
      return Number.isSafeInteger(message.requestId) && typeof message.activeTasks === 'boolean'
        && typeof message.scheduledTasks === 'boolean'
        && (message.error === undefined || typeof message.error === 'string')
    case 'platform-session':
      // The payload is deliberately unread (see `handleMessage`): accepting the
      // tag is the whole point, and validating a field nothing consumes would
      // make the shell refuse a future shape of a message it ignores anyway.
      return true
    default:
      return false
  }
}

/**
 * The type tag of an IPC message this shell does not know, for its log line.
 *
 * Only the tag is ever read: an unrecognized message's payload is not this
 * shell's to trust, and the one tag upstream sends today carries account
 * material. The line names what arrived so version skew is diagnosable without
 * printing anything that arrived with it.
 *
 * @param message - the value read off the child's IPC channel.
 * @returns the tag, or `<no type>` when the value carries none.
 */
function hostEventTag(message: unknown): string {
  if (!isRecord(message) || typeof message.type !== 'string') return '<no type>'
  return message.type
}

/**
 * Claim the private scheme BEFORE the app is ready, so Electron treats it as
 * standard (a real origin, relative URLs resolve) and secure (the page counts
 * as a trustworthy origin, which the harness UI's APIs need). This must run at
 * module load; a later call is silently ignored by Electron.
 */
export function registerDshAppScheme(): void {
  protocol.registerSchemesAsPrivileged([{
    scheme: APP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: false,
      stream: true,
      codeCache: true,
    },
  }])
}

/**
 * Serve `dsh-app://app/…` from the host: every path — the UI's assets, the
 * plugin client bundles, `/api/…` and the streaming transport — is one request
 * to the child, which routes it exactly as the web server did. Anything else
 * (another host in this scheme) is a 404 rather than a redirect or a blank
 * page: nothing in the app is allowed to claim a second origin within it.
 *
 * The shell's own routes run FIRST and in this process: a `route` that claims a
 * request answers it without the host being involved, which is what keeps the
 * native action seam working while the kernel is down (the case where a user
 * most needs the log folder). Everything the route declines is forwarded.
 *
 * @param target - the current host, or null while none is running (503).
 * @param route - the shell's own handler for this origin, if it has one.
 */
export function installDshAppProtocol(target: () => DshAppTarget | null, route?: DshAppRoute): void {
  protocol.handle(APP_SCHEME, async (request) => {
    let url: URL
    try {
      url = new URL(request.url)
    } catch {
      return new Response(null, { status: 400 })
    }
    if (url.hostname !== 'app') return new Response(null, { status: 404 })
    if (route !== undefined) {
      const claimed = await route(request)
      if (claimed !== null) return claimed
    }
    const host = target()
    if (host === null) return new Response('backend unavailable', { status: 503 })
    try {
      return await host.fetch(request)
    } catch (error) {
      // A dead host (or a request aborted with the window) is reported as an
      // unavailable backend instead of an unhandled rejection: the page shows
      // its own error state either way, and the crash path is driven by the
      // host's exit event, not by this request.
      return new Response(error instanceof Error ? error.message : 'backend unavailable', { status: 503 })
    }
  })
}
