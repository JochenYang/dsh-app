/**
 * Advanced Models page store: the read join (configurable-provider directory
 * + shared settings mirror) and the write helper.
 *
 * Mirrors the official Models page's store discipline: the host stays the
 * single fact source, every mutation writes through `settings.mutate` as
 * path ops against the STORED user layer, and the page re-renders from the
 * next describe (pushed or refetched). This page only ever writes under
 * `llm-pi-ai` → `providers.<route>`.
 *
 * Migration note (dsh 0.1.2): the host no longer publishes a per-provider
 * model catalog (`ModelProviderGroup` was removed upstream), so the store
 * joins only the configurable-provider directory with the live routes, the
 * same join the official Models page makes.
 */

import type {
  CredentialInfo, LlmConfigurableProvider, LlmDiscoveredModel, LlmModelDiscoveryRequest, LlmProviderInfo,
  RemoteResult, SettingsNamespaceView, SettingsPathOpView,
} from '@deepseek-ai/dsh-api-remotes/client'
// Type-only, and it must be here: 0.1.7 moved the settings vocabulary
// (`settings/conflict`, `settings/rejected`) out of the remotes client and into
// this package's declaration merge of the Remote error map. Without it in the
// program, `response.error.code` narrows to the generic gateway codes and the
// conflict branch below stops compiling — while the code is still sent.
import type {} from '@deepseek-ai/dsh-api-settings-controller/types'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SettingsDescribeFace, SettingsSchemaService } from '@deepseek-ai/dsh-client-ui-settings/client'
import { wireText } from './messages.ts'
import type { PageMessage } from './messages.ts'

/** Plain schema callbacks, hidden behind bound functions (no cordis leakage). */
export type SchemaOps = Pick<
  SettingsSchemaService,
  'rehydrate' | 'getPath' | 'hasPath' | 'setPath' | 'deletePath' | 'nodeAtPath'
>

/**
 * The wire face this page talks to: the `llm` and `settings` Remote domains,
 * structurally narrowed to the methods the page calls (the client replaces
 * the deleted `IApiClient` connection face; calls are positional and answer
 * `RemoteResult`, exactly the official Models page's discipline). The apply
 * body hands over `ctx.remote`, which satisfies this shape structurally.
 */
export interface AdvancedModelsRemote {
  llm: {
    listProviders(): Promise<RemoteResult<LlmProviderInfo[]>>
    listConfigurableProviders(): Promise<RemoteResult<LlmConfigurableProvider[]>>
    discoverModels(
      settingsNs: string,
      request: LlmModelDiscoveryRequest,
      signal?: AbortSignal,
    ): Promise<RemoteResult<LlmDiscoveredModel[]>>
  }
  settings: {
    mutate(
      ns: string,
      ops: SettingsPathOpView[],
      expectedRevision: number | undefined,
    ): Promise<RemoteResult<SettingsNamespaceView>>
  }
  credentials: {
    /**
     * Whether the references a route names currently resolve. Batched and
     * status-only: no call on this face ever returns a secret value.
     */
    describe(refs: string[]): Promise<RemoteResult<Record<string, CredentialInfo>>>
    /** Write one credential. The value is never echoed back by any read. */
    set(ref: string, value: string): Promise<RemoteResult<void>>
    /** Remove one credential. */
    unset(ref: string): Promise<RemoteResult<void>>
  }
  models: {
    /**
     * The LIVE model catalog: which models each route can actually serve right
     * now. This is the list the chat's model picker shows, so it is the only
     * honest source for "which model am I overriding" — the page's own store no
     * longer receives a per-provider model list (upstream removed it in 0.1.2).
     *
     * Under the `models` Remote namespace since 0.2.3-alpha.3, when it left the
     * session controller (`session.modelCatalog` is no longer answered).
     */
    catalog(): Promise<RemoteResult<{
      readonly groups: readonly {
        readonly id: string
        readonly models: readonly { readonly id: string, readonly name?: string }[]
      }[]
    }>>
  }
}

/**
 * One provider row after joining the configurable directory with live routes.
 * Same shape the official Models page's store joins (the route id, display
 * name, settings address, live/declared state this page renders with).
 */
export interface ProviderDirectoryEntry {
  readonly provider: string
  readonly displayName: string
  readonly settingsNs: string
  readonly settingsPath: readonly string[]
  readonly active: boolean
  readonly declared?: boolean
  /** Credential variables the ADAPTER resolves when the profile names none. */
  readonly nativeAuthEnv?: readonly string[]
  /** Endpoint the ADAPTER uses when the profile names none. */
  readonly defaultBaseURL?: string
}

/**
 * Join declared configurable providers with the currently registered routes.
 * @param registered - live provider routes in registration order.
 * @param directory - declared configurable providers in declaration order.
 * @returns declared rows followed by live routes with no declaration.
 */
export function joinProviderDirectory(
  registered: readonly LlmProviderInfo[],
  directory: readonly LlmConfigurableProvider[],
): ProviderDirectoryEntry[] {
  const active = new Set(registered.map(provider => provider.id))
  const declared = new Set(directory.map(entry => entry.provider))
  const rows: ProviderDirectoryEntry[] = directory.map(entry => ({
    provider: entry.provider,
    displayName: entry.displayName,
    settingsNs: entry.settingsNs,
    settingsPath: [...entry.settingsPath],
    active: active.has(entry.provider),
    ...entry.declared === undefined ? {} : { declared: entry.declared },
    ...entry.nativeAuth?.env === undefined ? {} : { nativeAuthEnv: [...entry.nativeAuth.env] },
    ...entry.defaultBaseURL === undefined ? {} : { defaultBaseURL: entry.defaultBaseURL },
  }))
  for (const provider of registered) {
    if (declared.has(provider.id)) continue
    rows.push({
      provider: provider.id,
      displayName: provider.name,
      settingsNs: '',
      settingsPath: [],
      active: true,
    })
  }
  return rows
}

/**
 * Every credential reference a route would use: the profile's own variable
 * first, then the adapter's native-auth variables in lookup order.
 *
 * A shipped route can authenticate from the adapter (no `apiKeyEnv` in the
 * profile), and the page must see that variable when it reports whether a key
 * is configured, when it refuses to write a colliding new provider, and when it
 * decides whether deleting one leaves the key in use.
 *
 * @param entry - the route's directory entry.
 * @param profile - its resolved profile (any layer).
 * @returns the references, deduplicated, in lookup order.
 */
export function credentialRefs(entry: ProviderDirectoryEntry, profile: unknown): string[] {
  // The adapter's native authentication is consulted only when the profile
  // names NO credential reference. A declared-but-unresolved reference does
  // NOT fall back to it, so this order is exclusive rather than cumulative.
  if (typeof profile === 'object' && profile !== null && !Array.isArray(profile)) {
    const value = (profile as Record<string, unknown>).apiKeyEnv
    if (typeof value === 'string' && value.trim() !== '') return [value.trim()]
  }
  return [...new Set((entry.nativeAuthEnv ?? []).filter(env => env !== ''))]
}

/** One pi-ai route this page can edit, with its user-layer profile state. */export interface RouteRow {
  /** The directory entry (route id, display name, settings address, live state). */
  entry: ProviderDirectoryEntry
  /** The user-layer profile object, or undefined when only composition configures it. */
  userProfile: Record<string, unknown> | undefined
  /**
   * Which model-addressing mode the user layer is in. `models` = the route
   * owns a full list (hand-written routes always land here once they declare
   * one); `overrides` = per-id tweaks over the installed catalog; `empty` =
   * the user layer addresses no models at all.
   */
  mode: 'models' | 'overrides' | 'empty'
}

/** Page snapshot. */
export interface AdvancedModelsState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  /** Whole-load failure text; write failures stay in the editor. */
  error: string | null
  /** Whether the settings provider accepts writes. */
  writable: boolean
  /** pi-ai routes in directory order. */
  routes: readonly RouteRow[]
  /** Namespace views by ns (schema/layers/revision for the write path). */
  namespaces: ReadonlyMap<string, SettingsNamespaceView>
}

/** Human text for a rejected wire call (transport rejects with anything). */
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Outcome of one settings write attempt. */
export type WriteOutcome =
  | { kind: 'ok'; namespace: SettingsNamespaceView }
  | { kind: 'conflict' }
  | { kind: 'failure'; message: PageMessage }

/**
 * The settings namespace this page reads and writes: the base bundle's own row id
 * for the pi-ai route plugin.
 *
 * Named once, and named as NOT OURS, for two reasons. It is the single address
 * every write of this page goes to, so a second literal somewhere is a second
 * answer to "where does this page write". And an upstream rename of that row id
 * would leave the page listing nothing — which is why the empty case is reported
 * to the user (see the directory load) instead of rendering as "you have no
 * routes".
 */
export const ROUTE_SETTINGS_NS = 'llm-pi-ai'

/**
 * One `settings.mutate` against the stored route user layer ({@link
 * ROUTE_SETTINGS_NS}). Ops are path-addressed and name only what this page edits,
 * so a concurrent edit to another route or field survives. A conflict is reported
 * as its own outcome: the page reloads and lets the user retry on fresh state.
 */
export async function writeOps(
  api: Pick<AdvancedModelsRemote, 'settings'>,
  ops: readonly SettingsPathOpView[],
  expectedRevision: number | undefined,
): Promise<WriteOutcome> {
  try {
    const response = await api.settings.mutate(ROUTE_SETTINGS_NS, [...ops], expectedRevision)
    if (response.ok) return { kind: 'ok', namespace: response.value }
    return response.error.code === 'settings/conflict'
      ? { kind: 'conflict' }
      // The host owns this sentence and writes it in the active locale: the
      // page shows it verbatim instead of re-wording it.
      : { kind: 'failure', message: wireText(response.error.message) }
  } catch (error) {
    return { kind: 'failure', message: wireText(messageOf(error)) }
  }
}

/**
 * The wire protocols a route may name at the profile level, read out of the
 * namespace's own schema (the choices offered cannot drift from what the
 * adapter accepts). Same read the official page makes.
 */
export function protocolChoices(
  namespace: SettingsNamespaceView | undefined,
  schema: SchemaOps,
): string[] {
  if (namespace === undefined) return []
  // Any route key walks a dict schema to the same profile node; \0 cannot
  // collide with a configured route.
  const node = schema.nodeAtPath(schema.rehydrate(namespace.schema), ['providers', '\u0000probe', 'api'])
  const list = node as { type?: string; list?: readonly { value?: unknown }[] } | undefined
  if (list?.type !== 'union' || list.list === undefined) return []
  return list.list.map(entry => entry.value).filter((value): value is string => typeof value === 'string')
}

/** The Advanced Models page controller (one per settings surface). */
export class AdvancedModelsStore {
  /** The snapshot the section renders from (uSES-safe store). */
  readonly store: SnapshotStore<AdvancedModelsState> = createSnapshotStore<AdvancedModelsState>({
    status: 'idle', error: null, writable: false, routes: [], namespaces: new Map(),
  })

  /** Latest load wins; an older response never overwrites a newer one. */
  private generation = 0

  /**
   * @param api - the wire face (llm/settings remote domains).
   * @param schema - settings-owned schema operations.
   * @param describeFace - the shared mirror's describe face.
   */
  constructor(
    private readonly api: AdvancedModelsRemote,
    private readonly schema: SchemaOps,
    private readonly describeFace: SettingsDescribeFace,
  ) {}

  /**
   * The in-flight catalog refresh. The official Models page mounts one provider
   * card per route and every one of them asks for the same snapshot, so the
   * promise is shared rather than repeated per card.
   */
  private loading: Promise<void> | undefined

  /**
   * Refresh the page snapshot: the provider directory and the settings mirror
   * in parallel, exactly the official Models page's join. Only pi-ai routes
   * are kept — the advanced fields (reasoningEfforts / input / compat) are
   * pi-ai profile fields.
   * @returns nothing; the snapshot carries the outcome.
   */
  async load(): Promise<void> {
    if (this.loading !== undefined) return this.loading
    const run = this.runLoad()
    this.loading = run
    try {
      await run
    } finally {
      this.loading = undefined
    }
  }

  /** One refresh; the promise {@link load} hands to concurrent callers. */
  private async runLoad(): Promise<void> {
    const generation = ++this.generation
    this.store.update((s) => { s.status = 'loading'; s.error = null })
    try {
      const [registered, declared] = await Promise.all([
        this.api.llm.listProviders(),
        this.api.llm.listConfigurableProviders(),
        this.describeFace.ensure(),
      ])
      if (!registered.ok) throw new Error(registered.error.message)
      if (!declared.ok) throw new Error(declared.error.message)
      const mirrored = this.describeFace.getSnapshot()
      if (mirrored.view === undefined) {
        throw new Error(mirrored.error ?? 'settings are unavailable in this browser')
      }
      const providers = joinProviderDirectory(registered.value, declared.value)
      const writable = mirrored.view.writable
      const views: readonly SettingsNamespaceView[] = mirrored.view.namespaces
      const namespaces = new Map(views.map(view => [view.ns, view]))
      const routes: RouteRow[] = providers
        .filter(entry => entry.settingsNs === ROUTE_SETTINGS_NS)
        .map((entry) => {
          const namespace = namespaces.get(entry.settingsNs)
          const profile = namespace === undefined
            ? undefined
            : this.schema.getPath(namespace.user, entry.settingsPath)
          const userProfile = typeof profile === 'object' && profile !== null && !Array.isArray(profile)
            ? profile as Record<string, unknown>
            : undefined
          const hasModels = userProfile !== undefined && Array.isArray(userProfile.models)
          const hasOverrides = userProfile !== undefined && typeof userProfile.modelOverrides === 'object'
            && userProfile.modelOverrides !== null && !Array.isArray(userProfile.modelOverrides)
            && Object.keys(userProfile.modelOverrides as Record<string, unknown>).length > 0
          return {
            entry,
            userProfile,
            // A route carrying both is a config the adapter would reject; the
            // page shows what the user layer owns rather than deciding for them.
            mode: hasModels ? 'models' : hasOverrides ? 'overrides' : 'empty',
          }
        })
      if (generation !== this.generation) return
      this.store.update((s) => {
        s.status = 'ready'
        s.error = null
        s.writable = writable
        s.routes = routes
        s.namespaces = namespaces
      })
    } catch (error) {
      if (generation !== this.generation) return
      this.store.update((s) => {
        s.status = 'error'
        s.error = messageOf(error)
      })
    }
  }
}
