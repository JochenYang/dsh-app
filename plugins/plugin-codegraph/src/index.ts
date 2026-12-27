/**
 * DSH APP code graph — host half.
 *
 * One incrementally maintained knowledge graph per project, parsed with
 * tree-sitter and stored in the kernel's own `node:sqlite`, exposed as three
 * model tools. The design and its deferred parts:
 * `docs/plans/plugin-codegraph.md`.
 *
 * Why the graph exists. Two questions a coding agent asks constantly are
 * unanswerable from the file it is looking at: "what does this project consist
 * of" and "who is affected if I change this". Grep answers neither precisely —
 * a name search cannot tell a caller from a same-named unrelated function — and
 * reading every file to answer is exactly the cost the graph removes.
 *
 * Scope discipline, deliberate:
 *   - **Syntax, not types.** tree-sitter gives one grammar per language and no
 *     type resolution, so a reference is "this name appears here", not "this
 *     binding". That buys 36 languages for ~15 MB instead of one language and a
 *     compiler. Precision is the trade, and `codegraph_impact` reports the
 *     candidates rather than pretending to be a compiler.
 *   - **Calls, not data flow.** `references` edges come from call expressions
 *     only. Variable-level flow costs an order of magnitude more to compute and
 *     answers a question this plugin is not for.
 *   - **One database per project.** A corrupt graph cannot take another project
 *     with it, and deleting a project is one directory. Cross-project queries
 *     are impossible by construction — see the plan's out-of-scope list.
 *   - **Freshness is always reported.** Every tool answer carries whether the
 *     graph matches the working tree. A graph that answers from a stale snapshot
 *     without saying so is worse than one that refuses: the model cannot tell
 *     "no callers" from "we did not look".
 *
 * Stability: no global side effects beyond the registrations below. A kernel
 * without the services this needs never mounts anything.
 *
 * @module @dsh-app/plugin-codegraph
 */

import type { Context } from '@deepseek-ai/cordis'
import { defineTool, type ToolExecutionToken } from '@deepseek-ai/dsh-tools'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
// Type-only: pulls the Connection Context merge (ctx.connection) into scope, so
// the settings routes register on ctx.connection.fetch rather than webServer.
import type {} from '@deepseek-ai/dsh-client-connection'
// Type-only: pulls the systemPrompt Context merge (ctx.systemPrompt) and the
// AssembleContext.agent augmentation into scope, so the overview can be pushed as
// runtime context and read the session's cwd.
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-agent'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, unlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gitHead, indexProject, isStale, projectChanged } from './indexer.ts'
import { OverviewStabilizer } from './overview-state.ts'
import { projectLayout } from './query.ts'
import { UsageCounters } from './usage.ts'
import { createUserMessage, type MessageSource } from '@deepseek-ai/dsh-llm'
import type { UserMessage } from '@deepseek-ai/dsh-session'
import { SearchNoteMemory, searchNote } from './grep-note.ts'
import { buildPrefetchPack } from './prefetch.ts'
import { SWITCH_ENV, switchIsOn } from './switches.ts'

declare module '@deepseek-ai/dsh-llm/types' {
  interface MessageSourceMap {
    'dsh-app-codegraph': { kind: 'dsh-app-codegraph' }
  }
}

/** Source stamped on every note the search-note listener appends. */
const NOTE_SOURCE: MessageSource = { kind: 'dsh-app-codegraph' }

/**
 * The kernel's search tools whose `pattern` is a regular expression over file
 * CONTENTS (`dsh-tool-fs-search`: `grep`). `glob` matches paths, so a bare
 * identifier there names a file, never a symbol.
 */
const SEARCH_TOOLS: ReadonlySet<string> = new Set(['grep'])

/**
 * The most notes one outer call may append. A `run_code` program can search fifty
 * names in a loop; five lines after its output inform, fifty bury it.
 */
const MAX_NOTES_PER_CALL = 5

/** The languages read by a scanner instead of a grammar, by id. */
const SCANNERS: Readonly<Record<string, (source: string, path: string) => ParsedFile>> = {
  sql: parseSql,
  prisma: parsePrisma,
  graphql: parseGraphql,
  terraform: parseHcl,
}

/** How many project graphs one process keeps open at a time. */
const MAX_OPEN_GRAPHS = 8

/**
 * Cached HEAD per project.
 *
 * A tool call asks once, and a turn that makes several graph calls would otherwise
 * spawn `git rev-parse` each time — tens of milliseconds on a warm repo, which is
 * most of a small context answer's latency. Two seconds is short enough that a
 * commit is seen by the next turn and long enough that one turn shares the answer.
 */
const HEAD_TTL_MS = 2_000
const headCache = new Map<string, { head: string, at: number }>()

/**
 * `gitHead` with a short per-project cache.
 * @param cwd - the project root.
 * @returns the commit HEAD.
 */
async function gitHeadCached(cwd: string): Promise<string> {
  const now = Date.now()
  const hit = headCache.get(cwd)
  if (hit !== undefined && now - hit.at < HEAD_TTL_MS) return hit.head
  const head = await gitHead(cwd)
  headCache.set(cwd, { head, at: now })
  return head
}
import { parseFile } from './tree-sitter.ts'
import { unsupportedFor } from './parse.ts'
import { textForParse } from './sfc.ts'
import { parseSql } from './sql.ts'
import { parseGraphql, parsePrisma } from './schema.ts'
import { parseHcl } from './hcl.ts'
import type { ParsedFile } from './parse.ts'
import { LANGUAGES, bundledGrammarDir, downloadGrammar, grammarPath, type GrammarPaths } from './languages.ts'
import {
  ambiguousCandidates,
  calledBy,
  callerTree,
  callsOf,
  documentsFor,
  dropUndefined,
  findSymbols,
  fileOutline,
  fileCount,
  freshnessNote,
  importsOf,
  projectOverview,
  referencesTo,
  relatedTo,
  resolveSymbol,
  symbolSpan,
  symbolsInFile,
  testFilesReferencing,
  type ContextResult,
  type FindResult,
  type Freshness,
  type ImpactResult,
} from './query.ts'
import {
  IMPACT_SITES_MAX_BYTES,
  IMPACT_SITES_MAX_FILES,
  IMPACT_SITES_TOTAL_CHARS,
  IMPACT_SITE_LINE_CHARS,
  IMPACT_SOURCE_CHARS,
  IMPACT_SOURCE_LINES,
  MAX_OUTLINE_ROWS,
  planOutline,
  sourceBudget,
} from './budget.ts'
import { changedFilesSinceIndex, readCallSites, readSourceSlice } from './source.ts'
import { createIndexQueue, type IndexQueue } from './queue.ts'
import { overviewContextText } from './prompt.ts'
import { createRefreshScheduler } from './refresh.ts'
import { outlineRow, renderContext, renderFind, renderImpact } from './tool-text.ts'
import { removeTree } from './remove-tree.ts'
import { registerCodegraphRoutes, type CodegraphRoutesOptions } from './routes.ts'
import { fileNodeId, forgetFile, openGraph, peekProjectMeta, readFiles, readProjectMeta, type Graph, type ProjectMeta } from './store.ts'

export const name = 'plugin-codegraph'

/**
 * Services this plugin cannot work without.
 *
 * `tools` because the three tools are the plugin's whole point; `systemPrompt`
 * because the project overview is pushed as runtime context — the one mechanism that
 * does not depend on the model choosing to look. `connection` is deliberately ABSENT:
 * only the settings routes ride its exact-Fetch registry, and a headless or TUI
 * profile has no such carrier, so requiring it made the tools vanish from every
 * composition that is not web-shaped (measured — see the route block in `apply`).
 */
export const inject = ['tools', 'systemPrompt']

/** How many rows one tool answer may carry before it reports truncation. */
const MAX_ROWS = 40

/**
 * The schema for one list's counts, shared by every list that reports its own cut.
 *
 * A function rather than a constant because the tool definitions pass plain objects,
 * and reusing one object reference across two schema branches is the kind of shared
 * mutable state a validator may legitimately walk once and annotate. The return type
 * is inferred (all `as const`) so the tool's output type keeps the exact keys: a
 * `Record<string, …>` annotation here widened the inferred value to an index
 * signature, and every real answer then failed the `satisfies ImpactResult` check.
 */
function listMetaSchema() {
  return {
    type: 'object' as const,
    additionalProperties: false as const,
    properties: {
      shown: { type: 'number' as const, required: true as const },
      // Absent when the total is unknown — the relationship groups only count when
      // they were cut, so their totals are optional rather than zero.
      total: { type: 'number' as const },
      truncated: { type: 'boolean' as const, required: true as const },
    },
  }
}

/** A declaration's source as `context` and `impact` both carry it (`SourceView`). */
function sourceViewSchema() {
  return {
    type: 'object' as const,
    additionalProperties: false as const,
    properties: {
      path: { type: 'string' as const, required: true as const },
      startLine: { type: 'number' as const, required: true as const },
      endLine: { type: 'number' as const, required: true as const },
      text: { type: 'string' as const, required: true as const },
      truncated: { type: 'boolean' as const, required: true as const },
      drift: { type: 'boolean' as const, required: true as const },
    },
  }
}

/** The files a stale answer cites that moved (`ToolEnvelope.pendingFiles`). */
function pendingFilesSchema() {
  return { type: 'array' as const, items: { type: 'string' as const } }
}

/**
 * Where one project's graph lives.
 *
 * Derived from the cwd's sha256, never from a request body: a caller-chosen path
 * here would be an arbitrary file create/overwrite inside the storage root.
 */
export function graphFileFor(root: string): string {
  const key = createHash('sha256').update(root).digest('hex').slice(0, 32)
  return join(graphStorageRoot(), 'projects', key, 'graph.db')
}

/** The storage root this plugin owns under the kernel's home. */
function graphStorageRoot(): string {
  return join(resolveDshHome(), 'storages', 'dsh-app-plugin-codegraph')
}

/** The grammar directories this plugin reads and writes. */
function grammarPaths(): GrammarPaths {
  return {
    bundledDir: bundledGrammarDir(),
    downloadDir: join(resolveDshHome(), 'storages', 'dsh-app-plugin-codegraph', 'grammars'),
  }
}

/**
 * The tree-sitter runtime wasm this plugin ships.
 *
 * It lives beside the grammars in `grammars/` (asserted by the language suite),
 * so `Parser.init` resolves it from the plugin rather than the module layout of
 * whichever `web-tree-sitter` happened to be installed at build time.
 */
function runtimeWasm(): string {
  return join(bundledGrammarDir(), 'web-tree-sitter.wasm')
}

/**
 * The projects this machine already has a graph for.
 *
 * The queue keeps its project list in memory, so without this a restart shows
 * only the project a session happens to open — the five graphs on disk were
 * invisible until each was visited again. The directory NAME is a hash of the
 * project root and cannot be reversed, so the root is read out of each graph's
 * own `meta` row: the file is opened read-only, its metadata read, and the handle
 * closed before anything else touches the file.
 *
 * A directory with no readable metadata is skipped rather than reported: it is
 * either a half-written graph from a killed pass (the next visit rebuilds it) or
 * a leftovers directory, and neither is a fact a user can act on.
 *
 * @param storageRoot - the plugin's storage root, which holds `projects/`.
 * @returns one `{ cwd, meta }` per graph that carries metadata.
 */
export function knownProjects(storageRoot: string): { cwd: string, meta: ProjectMeta }[] {
  const projectsDir = join(storageRoot, 'projects')
  if (!existsSync(projectsDir)) return []
  const found: { cwd: string, meta: ProjectMeta }[] = []
  for (const entry of readdirSync(projectsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const file = join(projectsDir, entry.name, 'graph.db')
    if (!existsSync(file)) continue
    // A PEEK, never `openGraph`: opening applies the schema version, and a version
    // mismatch drops every table — `meta` and its `cwd` with them. The directory name
    // is `sha256(cwd)`, so a listing that opened the graphs would erase the one field
    // it needs and could not recover it. See `peekProjectMeta`.
    const meta = peekProjectMeta(file)
    if (meta !== undefined && meta.cwd !== '') found.push({ cwd: meta.cwd, meta })
  }
  return found
}

export function apply(ctx: Context): void {
  /** Open graphs by project root; a graph stays open for the plugin's lifetime. */
  const graphs = new Map<string, Graph>()
  /**
   * What the model-facing features did, per project, since this process started.
   * Served by `/status`; nothing here reaches a prompt.
   */
  const usage = new UsageCounters()
  /**
   * Which overview text each session was last shown, so the pushed block changes
   * only when the project's shape really did (`overview-state.ts`).
   */
  const overviewState = new OverviewStabilizer()
  /**
   * Which identifiers each session has already been told where a search's name is
   * declared (`grep-note.ts`). The note rides on the model's OWN search result, so
   * a repeat would be noise, not information.
   */
  const searchNotes = new SearchNoteMemory()
  /**
   * Notes appended under one outer call, by that call's execution token: every
   * sub-dispatch of a `run_code` carries the same `parent`, the outer execution's
   * own token, so the count is per outer call even when several run side by side,
   * and the entry leaves with the execution.
   */
  const notesUnder = new WeakMap<ToolExecutionToken, number>()
  /**
   * The request each session last claimed, whether its pack was counted, and the
   * pack text the model was last given (held through a re-index, see the provider).
   * The context provider runs on EVERY assembly, so the counters move only when the
   * request is new.
   */
  const requestOf = new WeakMap<object, { text: string, counted: boolean, sent: string }>()
  /**
   * A project whose graph is being deleted.
   *
   * `forgetProject` closes the handle and removes the directory, and the queue's own
   * cancellation keeps a pass from writing during that window. This set covers the
   * remaining window: a tool call (or the runner's own `graphFor`) that asks for the
   * graph of a project mid-delete must not open a fresh database at the path that is
   * about to disappear. `graphFor` throws for it, which the caller reports as an
   * ordinary tool error — an answer about a deleted graph would be worse.
   */
  const deleting = new Set<string>()
  const queue: IndexQueue = createIndexQueue(async (cwd, signal) => {
    if (deleting.has(cwd)) throw new Error('this project’s code graph is being deleted')
    const graph = graphFor(cwd)
    return await indexProject(graph, cwd, async (source, path, languageId) => {
      // A grammar is resolved per file rather than per pass: an unsupported or
      // not-yet-installed language answers `unsupported` and the file is still
      // recorded, so the next pass skips it on the cheap comparison.
      const language = LANGUAGES.find(entry => entry.id === languageId)
      // No table entry at all means the extension slipped past `languageForPath`, which
      // is a mapping bug rather than a missing download — but it is still reported as
      // `noShape`, because that is the answer that does not send anyone to a download.
      if (language === undefined) return { symbols: [], calls: [], imports: [], heritage: [], typeRefs: [], exports: [], hasError: false, unsupported: 'noShape' as const }
      // Scanned rather than parsed: these have no grammar in the pinned package, and
      // their declarations are keywords rather than a syntax tree (`sql.ts`, `schema.ts`).
      // One table, so adding the next scanned language is a row rather than a branch that
      // has to be placed in the right order.
      const scanner = SCANNERS[language.id]
      if (scanner !== undefined) return scanner(source, path)
      const paths = grammarPaths()
      const grammar = grammarPath(language, paths)
      if (grammar === undefined) {
        // `missing` only when a download would actually help: a stylesheet declares
        // nothing by design, so offering its grammar as the cure is advice that cannot
        // work (measured: ten `.css`/`.scss` files told the user exactly that).
        const refusal = unsupportedFor(language.id, false)
        return { symbols: [], calls: [], imports: [], heritage: [], typeRefs: [], exports: [], hasError: false, unsupported: refusal === false ? 'noShape' : refusal }
      }
      // A single-file component's code lives in its `<script>` block, at its own line
      // numbers; `textForParse` masks everything else away so the grammar can read it.
      // A component with no script block declares nothing, which is a `noShape` answer —
      // not a missing download and not an empty file.
      const text = textForParse(source, language.id)
      if (text === undefined) return { symbols: [], calls: [], imports: [], heritage: [], typeRefs: [], exports: [], hasError: false, unsupported: 'noShape' as const }
      return await parseFile(grammar, runtimeWasm(), text, path, languageId)
    }, Date.now, undefined, signal)
  }, {
    // THE READ-ONLY HALF OF THE FRESHNESS QUESTION. A tool result proves a tool ran,
    // not that a byte changed; this predicate asks the same stat comparison the pass
    // uses, so `stale` is only reported once something really moved.
    changed: (cwd) => {
      // `graphFor`, not `graphs.get`: the open-graph map is BOUNDED and evicts, so
      // "not open" has two meanings now — never opened, and evicted. Reading the map
      // directly made an evicted project answer `changed: true` on every tool call:
      // a full pass for a tree that had not moved, and an `indexing` answer about a
      // project that was merely not resident. `graphFor` is one SQLite open plus the
      // same stat comparison.
      let graph: Graph
      try {
        graph = graphFor(cwd)
      } catch {
        return true
      }
      try {
        return projectChanged(graph, cwd)
      } catch {
        return true
      }
    },
  })

  /** The open graph for a project, opening and adopting it on first use. */
  const graphFor = (cwd: string): Graph => {
    if (deleting.has(cwd)) throw new Error('this project’s code graph is being deleted')
    const existing = graphs.get(cwd)
    if (existing !== undefined) {
      // Touch. `graphs` is insertion-ordered and the eviction below closes the FIRST
      // entry, so without this the bound behaves as FIFO — and the first project the
      // user opened, often the one they are working in, is the first one closed.
      graphs.delete(cwd)
      graphs.set(cwd, existing)
      return existing
    }
    const opened = openGraph(graphFileFor(cwd))
    graphs.set(cwd, opened)
    queue.adopt(cwd, readProjectMeta(opened.db))
    // Bounded: each entry pins a SQLite handle, and a session that visits many
    // projects would otherwise keep one per project for ever. The oldest entry whose
    // project is NOT mid-pass is closed; `indexing`/`checking` are the two states that
    // hold a reference to the handle, and closing one under them would write into a
    // closed database. Everything else is cheap to reopen.
    for (const [key, handle] of graphs) {
      if (graphs.size <= MAX_OPEN_GRAPHS) break
      if (key === cwd) continue
      const status = queue.status(key)
      if (status?.state === 'indexing' || status?.checking === true) continue
      graphs.delete(key)
      try { handle.close() } catch { /* already closed */ }
    }
    return opened
  }

  /**
   * Delete one project's graph from disk and from this process's bookkeeping.
   *
   * ORDER IS THE CONTRACT, and the first step is the one that used to be missing:
   *   0. **cancel the project's work and WAIT for it** — `queue.forget` aborts the pass
   *      in flight, fails every waiting job for this cwd, and resolves only after the
   *      aborted pass has settled. Skipping the wait (the previous behaviour: a
   *      synchronous `forget` whose comment claimed it waited) let a running pass write
   *      through a handle that was about to close, and an owed compensating pass
   *      re-create the directory this function had just deleted. `deleting` also makes
   *      `graphFor` refuse the project during the window, so a tool call cannot open a
   *      fresh database at the path being removed;
   *   1. close the open handle — Windows refuses to delete a file another handle holds,
   *      so deleting before closing fails with EBUSY;
   *   2. drop the queue entry (step 0 does it), or the settings list keeps showing the
   *      project and the next `graphFor` re-creates an empty database from the same path;
   *   3. remove the project's DIRECTORY, not just `graph.db` — the WAL and SHM sidecars
   *      live beside it, and a leftover `-wal` holding pages of a deleted database is
   *      exactly the kind of thing that looks clean and is not.
   *
   * The directory comes from `graphFileFor`, which hashes the cwd, so a caller
   * cannot name the path to delete.
   *
   * @param cwd - the project whose graph goes away.
   */
  const forgetProject = async (cwd: string): Promise<void> => {
    deleting.add(cwd)
    try {
      // 0. Stop the work first, and wait for it. Every promise this settles is one the
      // plugin already catches (`request`/`check` call sites), so nothing here leaks an
      // unhandled rejection.
      await queue.forget(cwd)
      // 1. Close, now that no pass can be writing through the handle.
      const open = graphs.get(cwd)
      if (open !== undefined) {
        graphs.delete(cwd)
        try { open.close() } catch { /* already closed is the desired state */ }
      }
      // 2–3. The directory (graph.db plus its WAL/SHM sidecars).
      await removeTree(dirname(graphFileFor(cwd)))
    } finally {
      deleting.delete(cwd)
    }
  }

  // Restore the project list from disk, once, at activation.
  //
  // The queue's project list is in memory, so without this a restart shows only
  // the project a session happens to open: measured on this machine, five graphs
  // were on disk and one was visible. `knownProjects` reads each graph's own
  // `meta.cwd` (the directory name is a hash and cannot be reversed) and adopts
  // it, which is exactly what `graphFor` does on first use — this just does it for
  // every project that already has a graph.
  //
  // WHY THIS IS DEFERRED. The first version ran `knownProjects` inline, and that
  // takes an exclusive SQLite lock per database (`journal_mode = WAL` does), so on
  // a machine whose graph was mid-pass it blocked the KERNEL's event loop inside
  // activation: the whole UI went dead — an empty settings pane and a code-graph
  // view stuck on "loading" — until the lock cleared. Restoring a LIST is not worth
  // one millisecond of that, so it happens after activation, and a failure to read
  // one graph cannot stop the plugin from loading.
  ctx.effect(() => {
    const timer = setTimeout(() => {
      try {
        for (const project of knownProjects(join(resolveDshHome(), 'storages', 'dsh-app-plugin-codegraph'))) {
          queue.adopt(project.cwd, project.meta)
        }
      } catch {
        // A storage root this process cannot read is not a reason to fail to load:
        // the list stays empty and each project is adopted on first use instead.
      }
    }, 0)
    return () => { clearTimeout(timer) }
  }, 'plugin-codegraph: restore the project list')

  // Sync tool disposers and the routes' async disposer share one list. The type
  // has to admit both: a `() => Promise<void>` assigned to a `() => void` slot
  // type-checks, so an unawaited route teardown would only show up as a route
  // still registered after unload.
  const disposers: (() => void | Promise<void>)[] = []

  // THE TRIGGER FOR A WORKING TREE THAT MOVED WITHOUT COMMITTING.
  //
  // Every other freshness signal this plugin had reads Git: `isStale` compares the
  // stored HEAD with a fresh one. A session's own writes do not move HEAD, so an
  // uncommitted edit left the graph answering from before the edit while reporting
  // `current` — the one failure mode that looks authoritative. The kernel emits
  // `tools/result` for every settled call, which is where each way a session changes
  // the tree converges: a `write`, an `edit`, a `shell` command that ran a formatter,
  // a nested `run_code` dispatch. Watching the event, not a list of tool names, is
  // what makes that coverage a property of the pipeline rather than of a table
  // somebody has to maintain.
  //
  // WHAT IT SCHEDULES IS A CHECK. `refresh.ts` owns the timing (one debounced wake per
  // project) and `queue.check` owns the decision, which is a read-only stat comparison:
  // a `Read`, a `Grep` or a passing test run must NOT turn a current graph `stale`, and
  // must not make it walk its tree on every tool call. Only a proved change schedules a
  // pass, and a pass already running owes a compensation.
  const refresh = createRefreshScheduler({
    // The window is open from the first result, not from the timer: a query that lands
    // before the check answers must not claim `current` (see `freshnessOf`).
    observe: (cwd) => { queue.observe(cwd) },
    request: (cwd) => { queue.check(cwd) },
  })

  ctx.effect(() => {
    const dispose = ctx.on('tools/result', (exec) => {
      // THE LOOP THIS AVOIDS: a codegraph tool's own answer is a tool result too,
      // and a check requested from inside one would make every query walk the tree.
      // The tools decide staleness themselves (`gitHead` plus the queue's state); they
      // must never be the thing that starts the work.
      if (exec.name.startsWith('codegraph_')) return
      // Same boundary the tools use: no session cwd, no project. `requireCwd`
      // throws for a tool call in that state, and an observer must not throw — a
      // `tools/result` listener's failure is contained and logged, never useful.
      const cwd = exec.agent?.session?.header?.cwd
      if (typeof cwd !== 'string' || cwd === '') return
      // A project this process holds no graph for is not scheduled from here.
      // `session/created` and the first tool call already cover "index this
      // project"; scheduling from an unrelated result would create a graph for
      // every directory a session ever mentions.
      if (!graphs.has(cwd) && queue.status(cwd) === undefined) return
      // Two steps, and the first is the one that keeps the answer honest: the window is
      // open NOW (a query in it must not say `current`), the check runs after the debounce.
      refresh.observe(cwd)
      refresh.notify(cwd)
    })
    return () => {
      refresh.dispose()
      dispose()
    }
  }, 'plugin-codegraph: incremental refresh after tool results')

  // THE NOTE AFTER A SEARCH (switch: `DSH_APP_CODEGRAPH_GREP_NOTE`).
  //
  // Measured on this machine's 234 sessions: `grep` 1,942 times, `codegraph_*` six.
  // Telling the model the graph exists does not move it at the moment it plans, so
  // the graph goes to the moment it already chose — one line after a result, naming
  // where the searched identifier is declared and which call lists its references,
  // and only when the graph is certain (`grep-note.ts` says what certain means).
  //
  // The gates, cheapest first, and each one's reason:
  //   - the downstream decision is an `accept` of a result that is not an error: a
  //     note on a blocked or failed search explains nothing;
  //   - at most MAX_NOTES_PER_CALL notes per OUTER call, counted by the outer
  //     execution's token. Any search counts, a `run_code` sub-dispatch included:
  //     with the PTC executor selected — the configuration the live check ran in —
  //     a model-direct native call is refused as UNKNOWN_TOOL and every search is a
  //     sub-dispatch, whose contexts the executor ferries to the outer result. The
  //     plan first scoped the note to model-direct calls, which in that
  //     configuration is never. The cap keeps a script that loops over fifty names
  //     from appending fifty lines; keyed by the enclosing execution's TOKEN
  //     rather than by a "last root seen" slot, two outer calls running side by
  //     side cannot reset each other. (`exec.parent` became `{ token, host }` on
  //     the 0.2.3 line; the token is the identity, the object is not.)
  //   - the graph is `current` with no check pending: a line number from a graph an
  //     edit has just outrun is the one thing a note must never give.
  //
  // The listener never throws: it runs inside the tool pipeline, where an exception
  // would turn a successful search into a failed one.
  ctx.effect(() => ctx.on('tools/post-execute', async (exec, result, next) => {
    const decision = await next()
    if (decision.kind !== 'accept' || result.isError) return decision
    if (!SEARCH_TOOLS.has(exec.name) || !switchIsOn(process.env, SWITCH_ENV.grepNote)) return decision
    const args = exec.arguments
    const pattern = typeof args === 'object' && args !== null && 'pattern' in args ? args.pattern : undefined
    if (typeof pattern !== 'string') return decision
    const cwd = exec.agent?.session?.header?.cwd
    if (typeof cwd !== 'string' || cwd === '') return decision
    const status = queue.status(cwd)
    if (status?.state !== 'current' || status.pendingCheck === true) return decision
    let note: string | undefined
    try {
      note = searchNote(graphFor(cwd), pattern)
    } catch {
      // A graph this process cannot read is the tools' failure to report, not the
      // search's.
      return decision
    }
    if (note === undefined) return decision
    // The cap before the memory, and only a note that is actually appended counts:
    // a name the cap skipped has not been "told about" and keeps its turn for a
    // later call, and a repeat consumes nothing.
    const parentToken = exec.parent?.token
    const under = parentToken === undefined ? 0 : notesUnder.get(parentToken) ?? 0
    if (under >= MAX_NOTES_PER_CALL || !searchNotes.shouldNote(exec.agent, pattern)) return decision
    if (parentToken !== undefined) notesUnder.set(parentToken, under + 1)
    usage.bump(cwd, 'grepNotes')
    return {
      ...decision,
      additionalContexts: [
        ...(decision.additionalContexts ?? []),
        createUserMessage({ content: [{ type: 'text', text: note }], source: NOTE_SOURCE }),
      ],
    }
  }), 'plugin-codegraph: the search note')

  /**
   * The files a `stale` answer cites that moved since the index, or undefined for
   * any other freshness. One `stat` per distinct file and no read
   * (`source.ts`); a `current` answer never asks, because the check that made it
   * current has just compared the tree.
   */
  const pendingFilesOf = (graph: Graph, cwd: string, freshness: Freshness, paths: readonly string[]): string[] | undefined =>
    freshness === 'stale' ? changedFilesSinceIndex(graph.db, cwd, paths) : undefined

  /**
   * The file a `calledBy` row names. Its `path` is the other end of the edge as
   * the graph stores it — a symbol id (`<path>#<kind>:<name>`) when the caller is
   * a declaration, a `file:` path stripped of its prefix when it is file scope.
   * The cut is made only at the id's `#<kind>:` mark, so a file whose own name
   * holds a `#` keeps it.
   */
  const fileOfEdge = (path: string): string => {
    const mark = /#[a-z]+:[^#]*$/u.exec(path)
    return mark === null ? path : path.slice(0, mark.index)
  }

  /** The freshness of one project's graph, as every tool answer reports it. */
  const freshnessOf = async (cwd: string): Promise<{ freshness: Freshness, note: string | undefined }> => {
    const status = queue.status(cwd)
    const meta = readProjectMeta(graphFor(cwd).db)
    if (status?.state === 'failed') {
      // A structural failure is terminal until something explicit retries it.
      // Re-queueing here would re-run the whole pass on EVERY tool call and still
      // report `indexing` — the spin the queue's own header forbids, reintroduced
      // by the caller. The failure message goes to the model so it can act.
      return {
        freshness: 'indexing',
        note: `The last index pass for this project failed and will not retry on its own: ${status.failure ?? 'unknown error'}. Re-index from the code graph settings to try again.`,
      }
    }
    if (status?.state === 'indexing') {
      return { freshness: 'indexing', note: freshnessNote('indexing', meta?.truncated ?? false, meta?.removalSkipped ?? false, meta?.generatedSkipped ?? 0) }
    }
    if (meta === undefined) {
      // A project touched for the first time has no graph. "All projects get a
      // graph" (the plan's premise) means this call must START the pass, not just
      // report the absence forever — otherwise the first tool call on a fresh
      // project returns nothing and nothing ever schedules it. The answer is still
      // empty (there is nothing to return), but it is reported as `indexing`, the
      // honest state once a pass is queued, and the next call sees rows.
      queue.request(cwd).catch(() => { /* recorded on the queue's status */ })
      return { freshness: 'indexing', note: freshnessNote('indexing', false, false) }
    }
    if (status?.pendingCheck === true && status.state === 'current') {
      // A TOOL RESULT LANDED AND THE DEBOUNCED CHECK HAS NOT RUN YET.
      //
      // Two wrong answers are available and both were shipped once:
      //   - `current` — the defect this round is about: an edit followed immediately by a
      //     query answered from the previous bytes and called them current;
      //   - `stale` — claiming work nobody proved, which turned a read-only session into a
      //     permanently stale graph and a permanently walking tree.
      //
      // So ask the SAME read-only question the check will ask, right now. It is a stat
      // walk (the pass's own comparison, no writes), it resolves this answer instead of
      // guessing, and it keeps a read-only stream `current` — which is the truth. If it
      // finds a change the answer is `stale` (proved) and the pass that is already
      // scheduled indexes it; if it cannot read the tree it falls through to the
      // honest `indexing`.
      // Same reasoning as `changed` above: `graphs.get` cannot tell "never opened"
      // from "evicted", and answering `indexing` for a resident-again project would
      // be a wrong freshness claim. `graphFor` reopens it and touches the LRU.
      let graph: Graph | undefined
      try {
        graph = graphFor(cwd)
      } catch {
        graph = undefined
      }
      if (graph !== undefined) {
        let changed = true
        try {
          changed = projectChanged(graph, cwd)
        } catch {
          changed = true
        }
        if (!changed) {
          // The walk already answered the check's question, so the check does not owe
          // another one: clearing the flag is what keeps a stream of queries in one
          // window from walking the tree per query.
          queue.settleCheck(cwd)
          return { freshness: 'current', note: freshnessNote('current', meta.truncated, meta.removalSkipped, meta.generatedSkipped) }
        }
        const extra = freshnessNote('current', meta.truncated, meta.removalSkipped, meta.generatedSkipped)
        return {
          freshness: 'stale',
          note: `A change in the working tree was detected and a re-index is running; this answer describes the previous state. Ask again in a moment.${extra === undefined ? '' : ` ${extra}`}`,
        }
      }
      return {
        freshness: 'indexing',
        note: 'A tool call just finished in this project and a change check is running, so this answer may describe the state before it. Ask again in a moment.',
      }
    }
    // Reading the working tree's HEAD is the only way to know the graph is
    // behind; doing it per call keeps the answer honest without a background
    // timer that would re-index projects nobody is looking at.
    const head = await gitHeadCached(cwd)
    if (isStale(meta, head)) {
      queue.markStale(cwd)
      // A stale graph is still useful, so the answer is served AND the rebuild
      // is requested. The next call reports `indexing` or `current`.
      void queue.request(cwd).catch(() => { /* recorded on the queue's status */ })
      return { freshness: 'stale', note: freshnessNote('stale', meta.truncated, meta.removalSkipped, meta.generatedSkipped) }
    }
    if (status?.state === 'stale') {
      // A PROVED STALE GRAPH — a check compared the tree and found work, and the pass
      // that follows has not settled yet. Two rules, both learned the hard way:
      //
      //   - The answer must NOT say `current`: the change is real.
      //   - The answer must NOT start anything. This branch used to call
      //     `refresh.notify(cwd)`, which re-armed the debounce on every query — so a
      //     model asking twice kept the project walking, and a project at the
      //     compensation ceiling was resurrected by a READ, which is exactly what that
      //     ceiling exists to prevent. The queue already owns the work: the check that
      //     proved the change scheduled the pass, and `awaitingRetry` says whether a
      //     human has to.
      const awaitingRetry = status.awaitingRetry
      const reason = awaitingRetry
        ? 'This project kept changing during every index pass, so automatic re-indexing stopped. Re-index it from the code graph settings page to try again.'
        : 'A change in the working tree was detected and a re-index is running; this answer describes the previous state. Ask again in a moment.'
      return {
        freshness: 'stale',
        note: [reason, freshnessNote('current', meta.truncated, meta.removalSkipped, meta.generatedSkipped)].filter(part => part !== undefined).join(' '),
      }
    }
    return { freshness: 'current', note: freshnessNote('current', meta.truncated, meta.removalSkipped, meta.generatedSkipped) }
  }

  disposers.push(ctx.tools.register(defineTool({
    name: 'codegraph_find',
    description:
      'Locate a symbol in this project WITHOUT reading files: answers "where is X declared / defined" with '
      + 'its kind, file and line, and its call-site count, in one call. Use it as the first step of almost '
      + 'any question about the codebase — before opening files, grepping, or guessing a path. '
      + 'The query accepts field prefixes, alone or with words: `kind:function`, `path:src/main`, `lang:typescript`, '
      + '`name:auth` — combine them to narrow a common name (`kind:class name:Service path:src`) instead of '
      + 'scanning a long list.',
    parameters: {
      query: {
        type: 'string',
        required: true,
        description: 'A symbol name to look for. Exact names are preferred; a partial name falls back to a substring search.',
      },
      limit: {
        type: 'number',
        description: `Maximum matches to return (default ${String(MAX_ROWS)}).`,
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          freshness: { type: 'string', required: true, enum: ['current', 'stale', 'indexing'] },
          note: { type: 'string' },
          pendingFiles: pendingFilesSchema(),
          truncated: { type: 'boolean', required: true },
          symbols: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                id: { type: 'string', required: true },
                name: { type: 'string', required: true },
                kind: { type: 'string', required: true },
                path: { type: 'string', required: true },
                line: { type: 'number', required: true },
                parent: { type: 'string' },
                references: { type: 'number', required: true },
                // The declaration's head (schema v5). Absent, never '', when the
                // parse found none — `dropUndefined` removes the key.
                signature: { type: 'string' },
              },
            },
          },
        },
      },
      render: (_args, value) => renderFind(value as FindResult),
    },
    async execute(args, exec) {
      const cwd = requireCwd(exec.agent)
      usage.bump(cwd, 'find')
      const { freshness, note } = await freshnessOf(cwd)
      const graph = graphFor(cwd)
      const found = findSymbols(graph, args.query, clampLimit(args.limit))
      return dropUndefined({
        freshness,
        note,
        pendingFiles: pendingFilesOf(graph, cwd, freshness, found.symbols.map(symbol => symbol.path)),
        symbols: found.symbols,
        truncated: found.truncated,
      }) satisfies FindResult
    },
  })))

  disposers.push(ctx.tools.register(defineTool({
    name: 'codegraph_impact',
    description:
      'Answer "what else does this touch before I change it" in ONE call: resolves a symbol, then lists '
      + 'every place that references it plus the files its own file imports. Use it before editing anything '
      + 'shared — a utility, a type, a public function — so the change does not surprise a caller you did '
      + 'not see. This is the reverse direction of codegraph_find: that one goes from a name to its '
      + 'declaration, this one from a declaration to its users. '
      + 'References are resolved by NAME, so a call through an interface or a dynamic dispatch may be '
      + 'missing — an empty list means "no direct calls found", never "safe to change". When a name is '
      + 'declared in more than one place it answers the candidates instead of picking one, because '
      + 'describing the wrong symbol would look correct.',
    parameters: {
      symbol: {
        type: 'string',
        required: true,
        description: 'A symbol id from codegraph_find, or a name that is unique in this project.',
      },
      depth: {
        type: 'number',
        description: 'How many levels of callers to expand into an indented tree (1-3; default 1, which lists only the direct references). Use 2 or 3 to see who calls the callers, e.g. before changing a shared helper.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          freshness: { type: 'string', required: true, enum: ['current', 'stale', 'indexing'] },
          note: { type: 'string' },
          target: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string', required: true },
              name: { type: 'string', required: true },
              kind: { type: 'string', required: true },
              path: { type: 'string', required: true },
              line: { type: 'number', required: true },
              parent: { type: 'string' },
            },
          },
          referencing: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', required: true },
                line: { type: 'number', required: true },
                kind: { type: 'string', required: true },
                // The calling SYMBOL's name. W11b made `referencesTo` answer it,
                // and `additionalProperties: false` means an undeclared field is
                // an INVALID_TOOL_OUTPUT for the whole answer — so this row is
                // what keeps "who calls this" from failing the tool that asks.
                // Absent (not null) for a reference at file scope, which is why
                // it is optional rather than required.
                name: { type: 'string' },
                // True when the referring file itself resolved the name (a
                // same-file declaration or the import clause the name came
                // through); absent when it was a project-wide name match. The
                // render prints it as a `✓` with a legend.
                narrowed: { type: 'boolean' },
                // The calling symbol's id, absent for a reference at file scope.
                callerId: { type: 'string' },
                // The reference line's own text, read from the caller's file at
                // answer time; absent when source reading is off, the file could
                // not be read within the answer's bounds, or the text budget was
                // spent on earlier rows. A row without it is still a location.
                text: { type: 'string' },
                // The caller's file no longer matches its recorded hash, so the
                // line number counts the old bytes. Printed as a warning on the row.
                drift: { type: 'boolean' },
                // Set when the edge was synthesized: this call names the key of a
                // registration in another file (an IPC channel, an event, a route).
                provenance: { type: 'string', enum: ['ipc', 'event', 'route'] },
              },
            },
          },
          // The target's own declaration when it is short enough to ride along:
          // the list names the callers, this is what they call.
          source: sourceViewSchema(),
          imports: { type: 'array', required: true, items: { type: 'string' } },
          truncated: { type: 'boolean', required: true },
          total: { type: 'number', required: true },
          ambiguity: { type: 'number' },
          pendingFiles: pendingFilesSchema(),
          // The test files among the references, deduplicated. Absent when no
          // test file references the target: the group would be a heading with
          // no rows under it.
          tests: {
            type: 'object',
            additionalProperties: false,
            properties: {
              files: { type: 'array', required: true, items: { type: 'string' } },
              total: { type: 'number', required: true },
            },
          },
          // The callers expanded to `depth` levels, present only when more than
          // one level was asked for. Written out to three levels: `depth` is
          // clamped to 3 in `execute`, a level-3 node always carries an empty
          // `children`, and that innermost array therefore declares no items.
          // Raising the clamp means adding a level here, which is the right
          // place to be reminded.
          callers: {
            type: 'object',
            additionalProperties: false,
            properties: {
              depth: { type: 'number', required: true },
              nodes: { type: 'number', required: true },
              // True when the node budget (60) stopped the walk. A per-symbol cut
              // is stated by `callers` on the node it belongs to, not here.
              truncated: { type: 'boolean', required: true },
              // How many distinct symbols call the target, when the roots were cut.
              callers: { type: 'number' },
              roots: {
                type: 'array',
                required: true,
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    id: { type: 'string', required: true },
                    name: { type: 'string', required: true },
                    kind: { type: 'string', required: true },
                    path: { type: 'string', required: true },
                    line: { type: 'number', required: true },
                    callers: { type: 'number' },
                    repeated: { type: 'boolean' },
                    provenance: { type: 'string', enum: ['ipc', 'event', 'route'] },
                    children: {
                      type: 'array',
                      required: true,
                      items: {
                        type: 'object',
                        additionalProperties: false,
                        properties: {
                          id: { type: 'string', required: true },
                          name: { type: 'string', required: true },
                          kind: { type: 'string', required: true },
                          path: { type: 'string', required: true },
                          line: { type: 'number', required: true },
                          callers: { type: 'number' },
                          repeated: { type: 'boolean' },
                          provenance: { type: 'string', enum: ['ipc', 'event', 'route'] },
                          children: {
                            type: 'array',
                            required: true,
                            items: {
                              type: 'object',
                              additionalProperties: false,
                              properties: {
                                id: { type: 'string', required: true },
                                name: { type: 'string', required: true },
                                kind: { type: 'string', required: true },
                                path: { type: 'string', required: true },
                                line: { type: 'number', required: true },
                                callers: { type: 'number' },
                                repeated: { type: 'boolean' },
                                provenance: { type: 'string', enum: ['ipc', 'event', 'route'] },
                                children: { type: 'array', required: true },
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          candidates: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                id: { type: 'string', required: true },
                name: { type: 'string', required: true },
                kind: { type: 'string', required: true },
                path: { type: 'string', required: true },
                line: { type: 'number', required: true },
                parent: { type: 'string' },
              },
            },
          },
          related: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                kind: { type: 'string', required: true },
                rows: {
                  type: 'array',
                  required: true,
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                      path: { type: 'string', required: true },
                      line: { type: 'number', required: true },
                      kind: { type: 'string', required: true },
                      name: { type: 'string' },
                    },
                  },
                },
                // Each group reports its OWN cut, because they are cut independently:
                // a class can have two subclasses and three hundred implementers, and
                // one boolean for the answer cannot say which of those lists is a
                // sample. Optional so an answer that carries no cut stays as small as
                // it was (and `dropUndefined` removes the absent ones).
                total: { type: 'number' },
                truncated: { type: 'boolean' },
              },
            },
          },
          // Per-list counts. Optional, and additive: `truncated` and `total` above keep
          // their existing meaning for any consumer that already reads them.
          lists: {
            type: 'object',
            additionalProperties: false,
            properties: {
              references: listMetaSchema(),
              imports: listMetaSchema(),
            },
          },
        },
      },
      render: (args, value) => renderImpact(args, value as ImpactResult),
    },
    async execute(args, exec) {
      const cwd = requireCwd(exec.agent)
      usage.bump(cwd, 'impact')
      const { freshness, note } = await freshnessOf(cwd)
      const graph = graphFor(cwd)
      const target = resolveSymbol(graph, args.symbol)
      if (target === undefined) {
        // An ambiguous name must not render like an absent one. `resolveSymbol`
        // answers undefined for both, and the previous version said "no unambiguous
        // symbol matched" with nothing to act on — measured: `streamWithDeltas` is
        // declared twice and the answer read as "no callers". The edges are built now
        // (see `parse.ts`'s `linkTargets`), so the sentence names the declarations
        // that share the name and asks for one of them rather than claiming the
        // graph holds nothing.
        const shared = ambiguousCandidates(graph, args.symbol, 5)
        return dropUndefined({
          freshness,
          note,
          pendingFiles: pendingFilesOf(graph, cwd, freshness, shared.candidates.map(candidate => candidate.path)),
          target: undefined,
          referencing: [],
          imports: [],
          related: [],
          // No list is missing from THIS answer: it carries no rows at all, so
          // nothing was cut. The ambiguity flag is what says it is not an answer
          // about callers.
          truncated: false,
          total: 0,
          candidates: shared.candidates,
          ambiguity: shared.total,
          lists: { references: { shown: 0, total: 0, truncated: false }, imports: { shown: 0, total: 0, truncated: false } },
        }) satisfies ImpactResult
      }
      const referencing = referencesTo(graph, target.id, MAX_ROWS)
      const imports = importsOf(graph, target.path, MAX_ROWS)
      // Heritage and type references, kept in their own groups. Merging them into
      // `referencing` would make "who calls this" wrong — a class that implements an
      // interface does not call it, and an interface's reader is usually asking
      // exactly that question.
      const related = relatedTo(graph, target.id, MAX_ROWS)
      // The depth is clamped here, at the boundary, because the parameter is the
      // model's: a missing, fractional or oversized value is the default, not an
      // error the model has to retry. Three is the ceiling the schema below is
      // written out to.
      const depth = args.depth === undefined || !Number.isFinite(args.depth)
        ? 1
        : Math.max(1, Math.min(Math.floor(args.depth), 3))
      // The tests are a view over the references above, and the tree walks the
      // same edges further; neither is another question about the graph.
      const tests = testFilesReferencing(graph, target.id)
      const callers = depth > 1 ? callerTree(graph, target.id, depth) : undefined
      /** Every file a caller tree node sits in, so a stale answer names them too. */
      const filesOfTree = (tree: typeof callers): string[] => (tree?.roots ?? []).flatMap(function walk(node): string[] {
        return [node.path, ...(node.children ?? []).flatMap(walk)]
      })
      // THE ROWS CARRY THE CALL ITSELF. A row that says only where a call sits
      // sends the reader to the file to see what it is — measured in a real
      // session, five reads after "5 call site(s)". Each caller's file is read
      // once, under a bound (`budget.ts`), and the target rides along when its
      // declaration is short: the list names the callers, the source is what
      // they call, and a reader holding both has no file to open.
      const sites = readCallSites({
        db: graph.db,
        root: cwd,
        sites: referencing.rows.map(row => ({ path: row.path, line: row.line })),
        maxFiles: IMPACT_SITES_MAX_FILES,
        maxBytes: IMPACT_SITES_MAX_BYTES,
        maxChars: IMPACT_SITE_LINE_CHARS,
        maxTotalChars: IMPACT_SITES_TOTAL_CHARS,
      })
      const span = symbolSpan(graph, target.id)
      const read = span === undefined || span.endLine - span.line + 1 > IMPACT_SOURCE_LINES
        ? undefined
        : readSourceSlice({
          db: graph.db,
          root: cwd,
          path: target.path,
          startLine: span.line,
          endLine: span.endLine,
          maxLines: IMPACT_SOURCE_LINES,
          maxChars: IMPACT_SOURCE_CHARS,
        })
      return dropUndefined({
        freshness,
        note,
        pendingFiles: pendingFilesOf(graph, cwd, freshness, [
          target.path,
          ...referencing.rows.map(row => row.path),
          ...related.groups.flatMap(group => group.rows.map(row => row.path)),
          ...(tests.files),
          ...filesOfTree(callers),
        ]),
        target,
        referencing: referencing.rows.map((row) => {
          const site = sites?.sites.get(`${row.path}:${String(row.line)}`)
          return site === undefined ? row : { ...row, text: site.text, ...(site.drift ? { drift: true } : {}) }
        }),
        source: read?.ok
          ? {
            path: target.path,
            startLine: read.slice.startLine,
            endLine: read.slice.endLine,
            text: read.slice.text,
            truncated: read.slice.truncated,
            drift: read.slice.drift,
          }
          : undefined,
        imports: imports.rows,
        // Each group carries its own cut. The rows are rebuilt as mutable arrays
        // because the output schema describes what a JSON snapshot carries; the
        // query layer types them `readonly` on purpose.
        related: related.groups.map(group => ({
          kind: group.kind,
          rows: group.rows.map(row => ({ path: row.path, line: row.line, kind: row.kind, name: row.name })),
          total: group.total,
          truncated: group.truncated,
        })),
        // Every list in this answer reports whether it was cut: an incomplete list
        // of callers read as complete is the one failure that silently produces
        // wrong code rather than a wrong answer. The aggregate stays for consumers
        // that only ask "is anything missing"; the per-list counts are what the
        // render uses, because the aggregate cannot say WHICH list. The caller
        // tree's node-budget cut counts as a cut of this answer too.
        truncated: referencing.truncated || imports.truncated || related.truncated || (callers?.truncated ?? false),
        total: referencing.total,
        candidates: [],
        // No test file, no group: an empty one would print a heading over nothing.
        tests: tests.total === 0 ? undefined : { files: tests.files, total: tests.total },
        callers,
        lists: {
          references: { shown: referencing.rows.length, total: referencing.total, truncated: referencing.truncated },
          imports: { shown: imports.rows.length, total: imports.total, truncated: imports.truncated },
        },
      }) satisfies ImpactResult
    },
  })))

  disposers.push(ctx.tools.register(defineTool({
    name: 'codegraph_context',
    description:
      'Read one symbol\u2019s whole neighbourhood in a single call — its declaration, the other symbols in '
      + 'the same file, the calls it makes, what references it, what its file imports, and the project '
      + 'documents that mention it. Use it when you need to UNDERSTAND a piece before changing it. '
      + 'OMIT `symbol` to get the project OVERVIEW instead — file/symbol/edge counts, the language split, '
      + 'the files nothing imports (entry points, or a library\u2019s public surface) and the most-referenced '
      + 'symbols. Call it with no argument whenever you are asked what a project IS, where it starts, how '
      + 'it is organised, or how to begin in an unfamiliar repo, BEFORE listing directories or reading '
      + 'files: the graph already holds that shape. '
      + 'PASS A FILE PATH (any path the project holds, with or without ./) to get that file\u2019S OUTLINE: '
      + 'every symbol it declares, each with its own call-site count. That answers "what '
      + 'does this file define", "which methods does this class have" and "what is this module\u2019s public '
      + 'surface" — questions keyword search answers badly, because a method definition does not name its '
      + 'class and a symbol is not a keyword. '
      + 'A call belongs to its enclosing declaration (or the file at top level), so `calls` is this '
      + 'symbol\u2019s own calls plus any file-level one.',
    parameters: {
      symbol: {
        type: 'string',
        description: 'A symbol id from codegraph_find, a name unique in this project, or a project file path for its outline. Omit it to get the project overview.',
      },
      detail: {
        type: 'string',
        enum: ['auto', 'names', 'signatures', 'full'],
        description: 'For a FILE outline, how much each row says: `full` = signature plus the comment\u2019s first sentence, `signatures` = signature only, `names` = kind and name only. `auto` (the default) picks by file size. Every level still fits the answer budget (~1200 tokens), so a large file is stepped down and says so on the first line.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          freshness: { type: 'string', required: true, enum: ['current', 'stale', 'indexing'] },
          note: { type: 'string' },
          pendingFiles: pendingFilesSchema(),
          symbol: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'string', required: true },
              name: { type: 'string', required: true },
              kind: { type: 'string', required: true },
              path: { type: 'string', required: true },
              line: { type: 'number', required: true },
              parent: { type: 'string' },
            },
          },
          source: sourceViewSchema(),
          sourceRefused: { type: 'string', enum: ['disabled', 'not-indexed', 'outside-root', 'unreadable', 'shortened', 'too-large'] },
          siblings: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                id: { type: 'string', required: true },
                name: { type: 'string', required: true },
                kind: { type: 'string', required: true },
                path: { type: 'string', required: true },
                line: { type: 'number', required: true },
                parent: { type: 'string' },
                // The sibling's head (schema v5); absent when the parse found none.
                signature: { type: 'string' },
              },
            },
          },
          calls: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                kind: { type: 'string', required: true },
                line: { type: 'number', required: true },
                path: { type: 'string' },
                name: { type: 'string' },
                // The callee's head, only when the call resolves to one declaration.
                signature: { type: 'string' },
                provenance: { type: 'string', enum: ['ipc', 'event', 'route'] },
              },
            },
          },
          calledBy: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                kind: { type: 'string', required: true },
                line: { type: 'number', required: true },
                path: { type: 'string' },
                name: { type: 'string' },
                provenance: { type: 'string', enum: ['ipc', 'event', 'route'] },
              },
            },
          },
          imports: { type: 'array', required: true, items: { type: 'string' } },
          truncated: { type: 'boolean', required: true },
          documents: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', required: true },
                line: { type: 'number', required: true },
              },
            },
          },
          file: {
            type: 'object',
            additionalProperties: false,
            properties: {
              path: { type: 'string', required: true },
              // The detail level the rows are drawn at, decided in `execute` and
              // printed on the first line: one value for the JSON and the text.
              detail: { type: 'string', enum: ['names', 'signatures', 'full'], required: true },
              // How many rows the list budget dropped; absent when it dropped none.
              cut: { type: 'number' },
              symbols: {
                type: 'array',
                required: true,
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    id: { type: 'string', required: true },
                    name: { type: 'string', required: true },
                    kind: { type: 'string', required: true },
                    path: { type: 'string', required: true },
                    line: { type: 'number', required: true },
                    parent: { type: 'string' },
                    references: { type: 'number', required: true },
                    exported: { type: 'boolean', required: true },
                    // The declaration's head and its summary (schema v5); each
                    // absent when the parse found none.
                    signature: { type: 'string' },
                    doc: { type: 'string' },
                  },
                },
              },
              reExports: { type: 'array', required: true, items: { type: 'string' } },
            },
          },
          overview: {
            type: 'object',
            additionalProperties: false,
            properties: {
              files: { type: 'number', required: true },
              symbols: { type: 'number', required: true },
              edges: { type: 'number', required: true },
              truncated: { type: 'boolean', required: true },
              byLanguage: {
                type: 'array',
                required: true,
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    lang: { type: 'string', required: true },
                    files: { type: 'number', required: true },
                  },
                },
              },
              entryCandidates: {
                type: 'array',
                required: true,
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    path: { type: 'string', required: true },
                    symbols: { type: 'number', required: true },
                    symbol: {
                      type: 'object',
                      additionalProperties: false,
                      properties: {
                        id: { type: 'string', required: true },
                        name: { type: 'string', required: true },
                        kind: { type: 'string', required: true },
                        path: { type: 'string', required: true },
                        line: { type: 'number', required: true },
                        parent: { type: 'string' },
                      },
                    },
                  },
                },
              },
              hubs: {
                type: 'array',
                required: true,
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    references: { type: 'number', required: true },
                    sourceReferences: { type: 'number', required: true },
                    symbol: {
                      type: 'object',
                      additionalProperties: false,
                      properties: {
                        id: { type: 'string', required: true },
                        name: { type: 'string', required: true },
                        kind: { type: 'string', required: true },
                        path: { type: 'string', required: true },
                        line: { type: 'number', required: true },
                        parent: { type: 'string' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      render: (_args, value) => renderContext(value as ContextResult, MAX_ROWS),
    },
    async execute(args, exec) {
      const cwd = requireCwd(exec.agent)
      usage.bump(cwd, 'context')
      const { freshness, note } = await freshnessOf(cwd)
      const graph = graphFor(cwd)
      // No selector: answer the question no symbol name can, from the graph's
      // own shape. This is the branch that makes the plugin reachable at all for
      // "where does this project start", which names nothing.
      if (args.symbol === undefined || args.symbol.trim() === '') {
        const shape = projectOverview(graph, MAX_ROWS)
        return dropUndefined({
          freshness,
          note,
          // The overview names more files than any other answer — every entry
          // candidate, every hub's file — so a stale one says which of them moved.
          pendingFiles: pendingFilesOf(graph, cwd, freshness, [
            ...shape.entryCandidates.map(entry => entry.path),
            ...shape.hubs.map(hub => hub.symbol.path),
          ]),
          siblings: [],
          calls: [],
          calledBy: [],
          imports: [],
          documents: [],
          // The overview's own lists are bounded and it reports its own
          // `truncated`; the symbol-shaped fields here are all empty.
          truncated: false,
          // The query layer types its lists `readonly`; the tool's output schema
          // describes mutable arrays because that is what the JSON snapshot
          // carries. One cast at the boundary, where the shape is known equal.
          overview: shape as unknown as NonNullable<ContextResult['overview']>,
        }) satisfies ContextResult
      }
      // A FILE PATH: the outline, which is a structural question no keyword search
      // answers well. Measured (structural/semantic taxonomy): 6.5% accuracy for
      // "list the methods of class X" and 0-10% for "list the symbols in this file",
      // because a method definition does not mention its class and a symbol is not a
      // keyword. `symbolsInFile` already existed but was only reachable THROUGH a
      // symbol the model had to name first, which inverted the question.
      const asFile = fileOutline(graph, args.symbol.replace(/^\.\//u, '').replace(/\\/gu, '/'), MAX_OUTLINE_ROWS)
      if (asFile.symbols.length > 0) {
        // The rows as the answer carries them; the plan then measures THESE, with
        // the renderer's own row function, so the level it picks is the level the
        // text is drawn at and the first line's size is the size that was spent.
        const entries = asFile.symbols.map(entry => ({
          id: entry.symbol.id,
          name: entry.symbol.name,
          kind: entry.symbol.kind,
          path: entry.symbol.path,
          line: entry.symbol.line,
          parent: entry.symbol.parent,
          references: entry.references,
          // The public surface first, and marked: an exported symbol with no
          // internal caller is still the API, and that is the row a reader
          // asking "what does this module expose" wants.
          exported: entry.exported,
          signature: entry.symbol.signature,
          doc: entry.symbol.doc,
        }))
        const plan = planOutline(args.detail ?? 'auto', entries, outlineRow)
        return dropUndefined({
          freshness,
          note,
          pendingFiles: pendingFilesOf(graph, cwd, freshness, [asFile.path]),
          siblings: [],
          calls: [],
          calledBy: [],
          imports: importsOf(graph, asFile.path, MAX_ROWS).rows,
          documents: [],
          // A row the budget dropped is a row the answer does not carry, so it
          // counts as a cut exactly like the row limit does.
          truncated: asFile.truncated || plan.cut > 0,
          file: {
            path: asFile.path,
            detail: plan.detail,
            cut: plan.cut > 0 ? plan.cut : undefined,
            symbols: entries.slice(0, plan.rows),
            reExports: asFile.starReExports,
          },
        } satisfies ContextResult)
      }
      const symbol = resolveSymbol(graph, args.symbol)
      if (symbol === undefined) {
        return dropUndefined({ freshness, note, symbol: undefined, siblings: [], calls: [], calledBy: [], imports: [], documents: [], truncated: false }) satisfies ContextResult
      }
      const symbolCalls = callsOf(graph, symbol.id, MAX_ROWS)
      const fileCalls = callsOf(graph, fileNodeId(symbol.path), MAX_ROWS)
      const called = calledBy(graph, symbol.id, MAX_ROWS)
      const imported = importsOf(graph, symbol.path, MAX_ROWS)
      const docs = documentsFor(graph, symbol.id, MAX_ROWS)
      // The answer's reason to exist: the declaration's own bytes, so a model can
      // edit from this call instead of opening the file. Read at query time from
      // disk (source.ts explains why they are not stored), bounded by a budget
      // that is tiered by the project's size (budget.ts explains why per-file depth
      // never shrinks with it).
      const span = symbolSpan(graph, symbol.id)
      const budget = sourceBudget(fileCount(graph))
      const read = span === undefined
        ? { ok: false as const, reason: 'not-indexed' as const }
        : readSourceSlice({
          db: graph.db,
          root: cwd,
          path: symbol.path,
          startLine: span.line,
          endLine: span.endLine,
          maxLines: budget.maxLines,
          maxChars: budget.maxChars,
        })
      // Asked once: the siblings are both a list in the answer and a set of files
      // a stale answer names, and two reads could straddle a pass.
      const siblings = symbolsInFile(graph, symbol.path, MAX_ROWS)
      return dropUndefined({
        freshness,
        note,
        // The files this answer cites: the symbol's own, its siblings', and its
        // callers' — named when the answer is stale, so the reader opens the ones
        // that moved and trusts the rest.
        pendingFiles: pendingFilesOf(graph, cwd, freshness, [
          symbol.path,
          ...siblings.flatMap(row => row.path === undefined ? [] : [row.path]),
          ...called.rows.flatMap(row => row.path === undefined ? [] : [fileOfEdge(row.path)]),
        ]),
        symbol,
        source: read.ok
          ? {
            path: symbol.path,
            startLine: read.slice.startLine,
            endLine: read.slice.endLine,
            text: read.slice.text,
            truncated: read.slice.truncated,
            drift: read.slice.drift,
          }
          : undefined,
        sourceRefused: read.ok ? undefined : read.reason,
        siblings,
        // The symbol's OWN calls, plus whatever its file calls at file scope.
        // Before W11b this was the file's calls for every symbol in it, so a
        // 40-function file answered with the same 40-entry list 40 times.
        calls: [...symbolCalls.rows, ...fileCalls.rows],
        calledBy: called.rows,
        imports: imported.rows,
        documents: docs.rows,
        truncated: symbolCalls.truncated || fileCalls.truncated || called.truncated
          || imported.truncated || docs.truncated,
      }) satisfies ContextResult
    },
  })))

  // Settings routes ride the Connection carrier's exact-Fetch registry, which only a
  // WEB-SHAPED composition has. That is why `connection` is NOT in this plugin's
  // required `inject` list: the three tools and the pushed overview need only `tools`
  // and `systemPrompt`, and a headless or TUI profile has neither a browser nor a
  // Fetch registry. Measured in a real headless kernel with the suite mounted: while
  // `connection` was required, the whole plugin stayed inactive and the session
  // answered "this environment has no code graph tool" — the tools were gated by a
  // service they never touch. `ctx.inject` is cordis's optional door: the routes
  // mount where the carrier exists, and nothing is registered where it does not.
  const routeHandler: CodegraphRoutesOptions = {
    statuses: () => queue.statuses(),
    usage: () => usage.all(),
    grammarPaths,
    installLanguage: async (id) => {
      const spec = LANGUAGES.find(language => language.id === id)
      if (spec === undefined) throw new Error(`no language "${id}"`)
      await downloadGrammar(spec, grammarPaths())
      // Installing a grammar makes files of that language PARSEABLE, but their rows
      // already say "indexed, zero symbols": the pass skips a file whose mtime and
      // size did not move, and installing a grammar moves neither. Forgetting the
      // rows is what puts those files back in front of the parser.
      //
      // EVERY project with a graph on disk, not only the ones this process has
      // opened: a project the user has not touched this session holds exactly the
      // same stale rows, and leaving it out would fix the language only where the
      // settings page happened to be used. Each graph is opened, cleaned and closed
      // here so a grammar install does not pin one handle per project.
      const extensions = spec.extensions
      const targets = new Set<string>(graphs.keys())
      for (const project of knownProjects(graphStorageRoot())) targets.add(project.cwd)
      for (const cwd of targets) {
        const live = graphs.get(cwd)
        const graph = live ?? openGraph(graphFileFor(cwd))
        try {
          let forgotten = 0
          for (const path of readFiles(graph.db).keys()) {
            const lower = path.toLowerCase()
            if (!extensions.some(extension => lower.endsWith(extension))) continue
            forgetFile(graph.db, path)
            forgotten += 1
          }
          // Awaited, not fire-and-forget: the route promises the settings page that
          // the language is usable now. A project with no such files costs nothing.
          if (forgotten > 0) await queue.request(cwd)
        } finally {
          // Only a graph this call opened is closed here; a live one belongs to the
          // tool surface.
          if (live === undefined) graph.close()
        }
      }
    },
    removeLanguage: async (id) => {
      const spec = LANGUAGES.find(language => language.id === id)
      if (spec === undefined) throw new Error(`no language "${id}"`)
      const file = grammarPath(spec, grammarPaths())
      // Only a downloaded grammar is removable; a bundled one lives in the
      // plugin and is never in the download directory. `unlinkSync` on the one
      // exact file, not a recursive delete: this is a single .wasm, and a sync
      // recursive call is the shape that follows a junction (see the guard in
      // test/recursive-delete-guard.test.mjs).
      if (file === undefined || spec.bundled) return
      try { unlinkSync(file) } catch { /* absent is the already-removed case */ }
    },
    reindex: async (cwd) => { await queue.request(cwd) },
    forgetProject,
    graphFor,
  }
  ctx.inject(['connection'], (routeCtx) => {
    disposers.push(registerCodegraphRoutes(routeCtx.connection.fetch, routeHandler))
  })

  // THE ONE MECHANISM THAT DOES NOT DEPEND ON THE MODEL LOOKING.
  //
  // Measured, twice, on real sessions with a current graph and a correct tool
  // description: the model wrote "I should use codegraph_find / codegraph_context"
  // in its reasoning and then planned `glob` + `read` anyway, eight times. A
  // description is an instruction, and an instruction loses to the "explore =
  // list directories, read files" prior at the moment the plan is made.
  //
  // The overview is the ANSWER rather than an instruction, and it arrives before
  // that plan exists: "what is this project, where does it start" is already
  // answered, so the explore chain has nothing left to fetch. This is a push where
  // the tools were a pull — the plugin's output moves to where the decision is
  // made instead of waiting to be asked.
  //
  // Evaluated per assembly (`text` as a function), so a fresh graph, a re-index or
  // a new session all land without a restart. The `agent` in the assembly context
  // is the session whose cwd names the project, exactly as plugin-memory does for
  // its own per-session text.
  ctx.effect(() => ctx.systemPrompt.context({
    name: 'dsh-app:codegraph:overview',
    // After the kernel's own operational context (cwd, sandbox) and beside the
    // suite's other per-session blocks: the model reads the project's shape after
    // it knows where it is, not before.
    order: 60,
    // Literal text. The block carries file paths and directory names, and a
    // scaffold's `templates/{{name}}/index.ts` would otherwise be read as a prompt
    // variable — an unknown one makes the kernel's renderer throw, and the whole
    // prompt with it. (The request pack below sets it for the same reason.)
    interpolate: false,
    text: (assembly) => {
      const cwd = assembly.agent?.session.header.cwd
      if (cwd === undefined || cwd === '') return ''
      const status = queue.status(cwd)
      // A project with no entry in the queue has no graph yet. Queueing a pass
      // here would start an index on every assembly; `session/created` already
      // does it once, which is the right moment.
      if (status === undefined) return ''
      // Everything below is I/O; the DECISION lives in `overviewContextText`, so the
      // five states are testable without a Context, a queue or a database.
      let overview
      let layout: ReturnType<typeof projectLayout> = []
      let meta
      if (status.state !== 'indexing' && status.state !== 'failed') {
        try {
          const graph = graphFor(cwd)
          overview = projectOverview(graph, MAX_ROWS)
          layout = projectLayout(graph)
          meta = readProjectMeta(graph.db)
        } catch {
          // A graph this process cannot read is not a reason to break the prompt:
          // the tools report the failure when they are called.
          return ''
        }
      }
      const candidate = overviewContextText({
        state: status.state === 'unindexed' ? 'indexing' : status.state,
        failure: status.failure,
        overview,
        truncated: meta?.truncated ?? false,
        removalSkipped: meta?.removalSkipped ?? false,
        generatedSkipped: meta?.generatedSkipped ?? 0,
        layout,
      })
      // STABLE ACROSS ASSEMBLIES. The kernel appends a new snapshot whenever this
      // text changes and retires nothing, so the text is decided for the SESSION:
      // a re-index keeps the last complete block instead of flipping to the status
      // sentence and back, and a real change is taken at most once per interval.
      // Measured before this existed: 35 sessions re-pushed the block 354 times,
      // 280 of them because its own text had moved.
      const kind = status.state === 'failed'
        ? 'failure'
        : status.state === 'indexing' || status.state === 'unindexed' ? 'status' : 'full'
      const before = overviewState.changes(cwd)
      const text = overviewState.resolve(cwd, assembly.agent, kind, candidate)
      if (overviewState.changes(cwd) !== before) usage.bump(cwd, 'overviewChanges')
      return text
    },
  }), 'plugin-codegraph: project overview as runtime context')

  // THE REQUEST PACK: the answer to "what are these files and names" before the plan.
  //
  // The kernel claims the inbox right before it assembles a step, so by the time the
  // context provider below runs, the step's request is known. A request that names
  // an indexed file or a uniquely declared identifier gets that declaration's
  // position and signature (≤ 1,700 characters, `prefetch.ts`), as a SECOND runtime
  // context: a user-role snapshot the kernel appends only when its text changes, so
  // the steps of one turn cost nothing and the prompt's cached prefix stays cached.
  // `interpolate: false` because declaration text is not a template.
  //
  // Why the project must be `current` with no check pending before a pack is FIRST
  // built: a pack is a promise that these are the declarations as they stand. A
  // line from a graph an edit has just outrun is the one thing it must never carry
  // — so a not-yet-indexed project simply gets no pack for its first turn, and the
  // overview carries the indexing sentence instead.
  //
  // A pack already sent is HELD through that window, though. The pack and the
  // overview ride the same snapshot, so dropping it while a re-index runs and
  // restoring it after is two whole-snapshot re-pushes per editing turn — the exact
  // churn this round removes. The held text is the one the model already has; the
  // next `current` assembly rebuilds it, and a real change lands once.
  //
  // Registered inside the `agents` scope, as plugin-memory does for its own
  // request-relevant block: `agent/inbox/claimed` is that scope's event, and a
  // kernel without the seam (a headless profile) mounts neither half.
  ctx.inject(['agents'], (agentCtx) => {
    agentCtx.on('agent/inbox/claimed', ({ agent, message }) => {
      const request = requestTextOf(message)
      // The last request claimed wins, and its counters start over: a new message
      // is a new question, however alike its text.
      if (request !== undefined) requestOf.set(agent, { text: request, counted: false, sent: '' })
    })
    agentCtx.effect(() => agentCtx.systemPrompt.context({
      name: 'dsh-app:codegraph:request',
      // Right after the overview: the project's shape first, the named declarations
      // on top of it.
      order: 61,
      interpolate: false,
      text: (assembly) => {
        const agent = assembly.agent
        const cwd = agent?.session.header.cwd
        const request = agent === undefined ? undefined : requestOf.get(agent)
        if (agent === undefined || cwd === undefined || cwd === '' || request === undefined) return ''
        if (!switchIsOn(process.env, SWITCH_ENV.prefetch)) return ''
        const status = queue.status(cwd)
        if (status?.state !== 'current' || status.pendingCheck === true) return request.sent
        let text = ''
        try {
          text = buildPrefetchPack(graphFor(cwd), request.text)?.text ?? ''
        } catch {
          // A graph this process cannot read is the tools' failure to report.
          return request.sent
        }
        // The provider runs on every assembly, so a request is counted once: the
        // first time its project was current for it.
        if (!request.counted) {
          request.counted = true
          usage.bump(cwd, text === '' ? 'prefetchSkipped' : 'prefetchAttached')
        }
        request.sent = text
        return text
      },
    }), 'plugin-codegraph: request pack context')
  })

  ctx.effect(() => async () => {
    // THE ORDER IS THE CONTRACT, and the first await is the one that was missing.
    //
    // 1. `queue.dispose()` aborts every pass in flight AND waits for them to settle.
    //    Without the wait the next step closed graph handles underneath a phase 2 or
    //    phase 3 that was still committing batches — or running its recovery path's
    //    `forgetStatCache` — so the teardown itself produced a write against a closed
    //    database, or left a write spanning a reload.
    // 2. Only then the tools and routes come down (a route left registered after unload
    //    collides on the next mount, which lands on the boot audit rather than a warning).
    // 3. Only then are the graphs closed. Nothing can reach them now: the queue refuses
    //    new work, the tools are gone and `graphs` is the only handle owner.
    await queue.dispose()
    for (const dispose of disposers.splice(0)) await dispose()
    for (const graph of graphs.values()) {
      try { graph.close() } catch { /* already closed */ }
    }
    graphs.clear()
  }, 'plugin-codegraph: tools, routes and graphs')

  /**
   * Build a project's graph when a session enters it, without being asked.
   *
   * The graph used to appear only after a session called one of the tools, which
   * made the settings page and the view empty for every project the user had not
   * queried — the index existed but only ever ran on demand. `session/created`
   * fires when a session is entered and announced, so it covers BOTH a new
   * session and a resumed one: an old session reopened after this plugin was
   * installed still gets its project indexed, which is the promise.
   *
   * `queue.request` is idempotent while a project is queued or running, so the
   * several events one project produces cost one pass, and a failure is recorded
   * on the project rather than thrown into the session's creation path.
   */
  ctx.on('session/created', (session) => {
    const cwd = session.header.cwd
    if (typeof cwd !== 'string' || cwd === '') return
    void queue.request(cwd).catch(() => {
      // Deliberately swallowed HERE and nowhere else: this listener runs inside
      // session creation, and a rejected promise there would surface as a broken
      // session. The failure is not lost — `request` records it on the project,
      // which the settings page reports.
    })
  })
}

/** The session's cwd, or a throw the model can act on. */
function requireCwd(agent: { session?: { header?: { cwd?: unknown } } } | undefined): string {
  const cwd = agent?.session?.header?.cwd
  if (typeof cwd !== 'string' || cwd === '') {
    throw new Error('codegraph needs a session working directory; this turn has none')
  }
  return cwd
}

/**
 * The text of a claimed inbox message when it IS the request, else undefined.
 *
 * The harness injects its own material through the same inbox — runtime context, a
 * skill catalog, a notice — each under its own producer `kind`; only `kind: 'user'`
 * is what the person asked for. Non-text blocks carry nothing a declaration can be
 * named by.
 */
function requestTextOf(message: UserMessage): string | undefined {
  if (message.source.kind !== 'user') return undefined
  let text = ''
  for (const block of message.content) {
    if (block.type === 'text') text += `${block.text}\n`
  }
  // Whitespace only is no request: a synthesized "ok" with no letters must not
  // replace the question the session is still on.
  const request = text.trim()
  return request === '' ? undefined : request
}

/** Clamp a requested row limit into a sane range. */
function clampLimit(requested: number | undefined): number {
  if (requested === undefined || !Number.isFinite(requested)) return MAX_ROWS
  return Math.max(1, Math.min(Math.floor(requested), 200))
}
