/**
 * The image-generation settings section.
 *
 * Several named profiles, each with its own endpoint, model, write-only key and
 * request template, plus one DEFAULT profile that `image_generate` uses when the
 * caller does not name one. The page composes the host's official settings
 * primitives — `SettingsValueField`, `SettingsSecretField`,
 * `SegmentedControl`, `DisclosureRow`, `Tag`, `Button`, `Pill`. A raw
 * `<input>`, `<select>` or `<details>` here is a review finding; the ONE
 * documented exception is the multiline request-template editor, because the
 * primitives package has no multiline field.
 *
 * Save writes the whole list (the host merges keys per profile: a blank literal
 * keeps that profile's stored key, and a removed profile drops its key). Test
 * runs ONE paid call against the selected profile's unsaved draft.
 *
 * @module @dsh-app/plugin-image/client/image-section
 */

import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Button,
  DisclosureRow,
  Pill,
  SegmentedControl,
  SettingsSecretField,
  SettingsValueField,
  StateDot,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { normalizeImageEndpoint } from '../image-endpoint.ts'
import { loadImageConfig, saveImageConfig, testImageConfig } from './image-api.ts'
import type {
  ImageConfigDraft,
  ImageConfigResponse,
  ImageProfileDraft,
  ImageProfileView,
  ImageTemplateView,
  ImageTestResult,
} from './image-api.ts'
import { mergeTemplate, splitTemplate } from './image-template-view.ts'
import { NS } from './locales.ts'

/** Props of the section (the framework supplies the namespace-bound `t`). */
export type ImageSectionProps = PropsLocale<typeof NS>

const ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/u
const MAX_PROFILES = 8

/** Endpoint suggestions: full request URLs, so picking one needs only model and key. */
const ENDPOINT_SUGGESTIONS = [
  'https://api.openai.com/v1/images/generations',
  'https://ark.cn-beijing.volces.com/api/v3/images/generations',
  'https://open.bigmodel.cn/api/paas/v4/images/generations',
  'https://api.siliconflow.cn/v1/images/generations',
]

/** A decorative chevron for the advanced disclosure (the shell's 16px grid). */
const CHEVRON_DOWN = (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path
      d="M4 6.5 8 10l4-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** The host part of one suggestion, used as its pill label. */
function hostOf(value: string): string {
  try {
    return new URL(value).host
  } catch {
    return value
  }
}

/** One editable profile: the host view split into fields. */
interface ProfileDraft {
  readonly id: string
  name: string
  model: string
  keyMode: 'literal' | 'env'
  envName: string
  apiKeyInput: string
  /** The stored key's kind, for the write-only field's configured state. */
  keyKind: 'literal' | 'env' | 'none'
  url: string
  templateText: string
  /** Host-reported ratios; refreshed on load/save, not while typing. */
  ratios: readonly string[]
  /** Host-reported readiness; refreshed on load/save, not while typing. */
  ready: boolean
  reason?: string
}

function toDraft(view: ImageProfileView): ProfileDraft {
  const { url, rest } = splitTemplate(view.template)
  return {
    id: view.id,
    name: view.name,
    model: view.model,
    keyMode: view.key.kind === 'env' ? 'env' : 'literal',
    envName: view.key.envName ?? '',
    apiKeyInput: '',
    keyKind: view.key.kind,
    url,
    templateText: rest,
    ratios: view.ratios,
    ready: view.ready,
    ...(view.reason === undefined ? {} : { reason: view.reason }),
  }
}

/** The label a profile shows: its name, or its id while the name is empty. */
function displayName(profile: ProfileDraft | undefined): string {
  if (profile === undefined) return ''
  return profile.name.trim() === '' ? profile.id : profile.name
}

/**
 * A fresh `p<n>` id for this session.
 *
 * The counter only grows: reusing the lowest free id (the old behaviour) let a
 * deleted profile's id come back and, with a blank key draft, inherit the key
 * the user thought they had deleted.
 */
function nextProfileId(profiles: readonly ProfileDraft[], counter: { current: number }): string {
  const taken = new Set(profiles.map(profile => profile.id))
  for (;;) {
    const id = `p${String(counter.current)}`
    counter.current += 1
    if (!taken.has(id)) return id
  }
}

/**
 * The section component.
 * @param props - the framework-supplied `t` seat of this page's namespace.
 * @returns the rendered settings section.
 */
export function ImageSection({ t }: ImageSectionProps): ReactNode {
  const [view, setView] = useState<ImageConfigResponse | null>(null)
  const [profiles, setProfiles] = useState<readonly ProfileDraft[]>([])
  const [defaultProfileId, setDefaultProfileId] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState<'load' | 'save' | 'test' | null>('load')
  const [test, setTest] = useState<ImageTestResult | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const nextIdNumber = useRef(1)

  function applyResponse(response: ImageConfigResponse): void {
    setView(response)
    setProfiles(response.profiles.map(toDraft))
    setDefaultProfileId(response.defaultProfileId)
    setSelectedId(previous => (
      response.profiles.some(profile => profile.id === previous) ? previous : response.defaultProfileId
    ))
  }

  useEffect(() => {
    let cancelled = false
    setBusy('load')
    setLoadError(null)
    void loadImageConfig().then(
      (response) => {
        if (cancelled) return
        applyResponse(response)
        setBusy(null)
      },
      (cause: unknown) => {
        if (cancelled) return
        setLoadError(messageOf(cause))
        setBusy(null)
      },
    )
    return () => { cancelled = true }
  }, [reloadKey])

  const selected = profiles.find(profile => profile.id === selectedId) ?? profiles[0]

  function updateSelected(patch: Partial<ProfileDraft>): void {
    if (selected === undefined) return
    setProfiles(current => current.map(profile => (
      profile.id === selected.id ? { ...profile, ...patch } : profile
    )))
  }

  function selectProfile(id: string): void {
    setSelectedId(id)
    setTest(null)
    setSaved(false)
    setActionError(null)
  }

  function addProfile(): void {
    if (view === null || profiles.length >= MAX_PROFILES) return
    const { url, rest } = splitTemplate(view.example)
    const id = nextProfileId(profiles, nextIdNumber)
    const draft: ProfileDraft = {
      id,
      name: `${t('image.profiles')} ${String(profiles.length + 1)}`,
      model: '',
      keyMode: 'literal',
      envName: '',
      apiKeyInput: '',
      keyKind: 'none',
      url,
      templateText: rest,
      ratios: Object.keys(view.example.sizes ?? {}),
      ready: false,
    }
    setProfiles([...profiles, draft])
    selectProfile(id)
  }

  function duplicateProfile(): void {
    if (selected === undefined || profiles.length >= MAX_PROFILES) return
    const id = nextProfileId(profiles, nextIdNumber)
    const draft: ProfileDraft = {
      ...selected,
      id,
      name: t('image.duplicateName', { name: selected.name }),
      apiKeyInput: '',
      keyKind: 'none',
      ready: false,
    }
    setProfiles([...profiles, draft])
    selectProfile(id)
  }

  function deleteProfile(): void {
    if (selected === undefined || profiles.length <= 1) return
    const index = profiles.findIndex(profile => profile.id === selected.id)
    const remaining = profiles.filter(profile => profile.id !== selected.id)
    const next = remaining[Math.min(index, remaining.length - 1)] ?? remaining[0]
    setProfiles(remaining)
    if (defaultProfileId === selected.id) setDefaultProfileId(next.id)
    selectProfile(next.id)
  }

  /** Merge every visible profile into the host's draft; a local error stops early. */
  function draft(): ImageConfigDraft | undefined {
    if (profiles.length === 0) {
      setActionError(t('image.loading'))
      return undefined
    }
    const wire: ImageProfileDraft[] = []
    for (const profile of profiles) {
      const name = profile.name.trim()
      if (name === '' || name.length > 60) {
        setActionError(`${t('image.name')}: ${t('image.profileNameInvalid')}`)
        return undefined
      }
      const endpoint = profile.url.trim()
      if (!isHttpUrl(endpoint)) {
        setActionError(`${name}: ${t('image.urlInvalid')}`)
        return undefined
      }
      let rest: unknown
      try {
        rest = JSON.parse(profile.templateText) as unknown
      } catch (cause) {
        setActionError(`${name}: ${t('image.invalidJson', { message: messageOf(cause) })}`)
        return undefined
      }
      if (typeof rest !== 'object' || rest === null || Array.isArray(rest)) {
        setActionError(`${name}: ${t('image.invalidJson', { message: 'expected a JSON object' })}`)
        return undefined
      }
      if (profile.keyMode === 'env') {
        const envName = profile.envName.trim()
        if (!ENV_NAME_RE.test(envName)) {
          setActionError(`${name}: ${t('image.envNameInvalid')}`)
          return undefined
        }
        wire.push({ id: profile.id, name, model: profile.model, keyMode: 'env', envName, template: mergeTemplate(endpoint, rest) })
      } else {
        wire.push({
          id: profile.id,
          name,
          model: profile.model,
          keyMode: 'literal',
          apiKey: profile.apiKeyInput,
          template: mergeTemplate(endpoint, rest),
        })
      }
    }
    return {
      profiles: wire,
      defaultProfileId: profiles.some(profile => profile.id === defaultProfileId) ? defaultProfileId : (profiles[0]?.id ?? ''),
      testProfileId: selected?.id,
    }
  }

  async function onSave(): Promise<void> {
    const body = draft()
    if (body === undefined) return
    setBusy('save')
    setActionError(null)
    setSaved(false)
    setTest(null)
    try {
      applyResponse(await saveImageConfig(body))
      setSaved(true)
    } catch (cause) {
      setActionError(t('image.saveFailed', { message: messageOf(cause) }))
    } finally {
      setBusy(null)
    }
  }

  async function onTest(): Promise<void> {
    const body = draft()
    if (body === undefined) return
    setBusy('test')
    setActionError(null)
    setTest(null)
    try {
      setTest(await testImageConfig(body))
    } catch (cause) {
      setActionError(t('image.testFailed', { message: messageOf(cause) }))
    } finally {
      setBusy(null)
    }
  }

  function onExample(): void {
    if (view === null) return
    const { url, rest } = splitTemplate(view.example)
    updateSelected({ url, templateText: rest })
    setActionError(null)
  }

  const ready = selected?.ready === true
  const urlTrimmed = selected?.url.trim() ?? ''
  const urlInvalid = urlTrimmed !== '' && !isHttpUrl(urlTrimmed)
  const nameValue = selected?.name.trim() ?? ''
  const nameInvalid = nameValue === '' || nameValue.length > 60
  const envInvalid = selected?.keyMode === 'env' && !ENV_NAME_RE.test(selected.envName.trim())
  // Show the completion before saving: a base URL becomes the request URL, and
  // the user should see exactly what will be called.
  const completed = (() => {
    if (!isHttpUrl(urlTrimmed)) return undefined
    try {
      return normalizeImageEndpoint(urlTrimmed)
    } catch {
      return undefined
    }
  })()
  const urlHint = completed !== undefined && completed !== urlTrimmed
    ? t('image.urlCompleted', { url: completed })
    : t('image.urlHint')

  return (
    <section className="dshImg-section">
      <div className="dshImg-head">
        <h3 className="dshImg-title">{t('image.nav')}</h3>
        <Tag tone={ready ? 'success' : 'outline'}>{ready ? t('image.ready') : t('image.notReady')}</Tag>
      </div>
      <p className="dshImg-hint">{t('image.hint')}</p>

      {loadError !== null ? (
        <div className="dshImg-error">
          <span>{t('image.loadFailed', { message: loadError })}</span>
          <div className="dshImg-actions">
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => { setLoadError(null); setReloadKey(key => key + 1) }}
            >
              {t('image.retry')}
            </Button>
          </div>
        </div>
      ) : null}
      {busy === 'load' ? <p className="dshImg-hint">{t('image.loading')}</p> : null}

      {view !== null && selected !== undefined ? (
        <div className="dshImg-form">
          <div className="dshImg-profiles">
            <span className="dshImg-label">{t('image.profiles')}</span>
            <div className="dshImg-pills">
              {profiles.map(profile => (
                <Pill
                  key={profile.id}
                  type="button"
                  active={profile.id === selected.id}
                  disabled={busy !== null}
                  onClick={() => { selectProfile(profile.id) }}
                >
                  <span className="dshImg-profileLabel">
                    {profile.id === defaultProfileId
                      ? <StateDot state="done" className="dshImg-defaultDot" />
                      : null}
                    {displayName(profile)}
                  </span>
                </Pill>
              ))}
            </div>
            <p className="dshImg-hint dshImg-defaultHint">
              {t('image.defaultHint', {
                name: displayName(profiles.find(profile => profile.id === defaultProfileId) ?? selected),
              })}
            </p>
          </div>
          <div className="dshImg-actions">
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null || profiles.length >= MAX_PROFILES}
              onClick={addProfile}
            >
              {t('image.addProfile')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null || profiles.length >= MAX_PROFILES}
              onClick={duplicateProfile}
            >
              {t('image.duplicateProfile')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null || defaultProfileId === selected.id}
              onClick={() => { setDefaultProfileId(selected.id) }}
            >
              {defaultProfileId === selected.id ? t('image.defaultCurrent') : t('image.setDefault')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null || profiles.length <= 1}
              onClick={deleteProfile}
            >
              {t('image.deleteProfile')}
            </Button>
          </div>
          {selected.reason !== undefined ? <p className="dshImg-warning">{selected.reason}</p> : null}

          <SettingsValueField
            id="dshImgName"
            label={t('image.name')}
            hint=""
            text={selected.name}
            overridden={false}
            invalid={nameInvalid}
            overriddenLabel={t('image.fieldOverridden')}
            resetLabel={t('image.fieldReset')}
            invalidLabel={t('image.profileNameInvalid')}
            disabled={busy !== null}
            onEdit={value => { updateSelected({ name: value }) }}
            onReset={() => { updateSelected({ name: '' }) }}
            placeholder={t('image.namePlaceholder')}
          />

          <SettingsValueField
            id="dshImgUrl"
            label={t('image.url')}
            hint={urlHint}
            text={selected.url}
            overridden={false}
            invalid={urlInvalid}
            overriddenLabel={t('image.fieldOverridden')}
            resetLabel={t('image.fieldReset')}
            invalidLabel={t('image.urlInvalid')}
            disabled={busy !== null}
            onEdit={value => { updateSelected({ url: value }) }}
            onReset={() => { updateSelected({ url: '' }) }}
            placeholder={t('image.urlPlaceholder')}
          />
          {urlTrimmed.toLowerCase().startsWith('http://')
            ? <p className="dshImg-warning">{t('image.httpWarning')}</p>
            : null}

          <SettingsValueField
            id="dshImgModel"
            label={t('image.model')}
            hint=""
            text={selected.model}
            overridden={false}
            invalid={false}
            overriddenLabel={t('image.fieldOverridden')}
            resetLabel={t('image.fieldReset')}
            invalidLabel={t('image.fieldInvalid')}
            disabled={busy !== null}
            onEdit={value => { updateSelected({ model: value }) }}
            onReset={() => { updateSelected({ model: '' }) }}
            placeholder={t('image.modelPlaceholder')}
          />

          <div className="dshImg-keySource">
            <span className="dshImg-label">{t('image.keyMode')}</span>
            <SegmentedControl
              id="dshImgKeyMode"
              value={selected.keyMode}
              options={[
                { value: 'literal', label: t('image.keyModeLiteral') },
                { value: 'env', label: t('image.keyModeEnv') },
              ]}
              onChange={next => { updateSelected({ keyMode: next }) }}
              label={t('image.keyMode')}
              disabled={busy !== null}
            />
          </div>
          {selected.keyMode === 'env' ? (
            <SettingsValueField
              id="dshImgEnvName"
              label={t('image.envName')}
              hint={t('image.envNameHint')}
              text={selected.envName}
              overridden={false}
              invalid={envInvalid}
              overriddenLabel={t('image.fieldOverridden')}
              resetLabel={t('image.fieldReset')}
              invalidLabel={t('image.envNameInvalid')}
              disabled={busy !== null}
              onEdit={value => { updateSelected({ envName: value }) }}
              onReset={() => { updateSelected({ envName: '' }) }}
              placeholder={t('image.envNamePlaceholder')}
            />
          ) : (
            <SettingsSecretField
              id="dshImgKey"
              label={t('image.key')}
              hint={t('image.keyHint')}
              text={selected.apiKeyInput}
              disabled={busy !== null}
              onEdit={value => { updateSelected({ apiKeyInput: value }) }}
              configured={selected.keyKind === 'literal'}
              stateLabel={selected.keyKind === 'literal' ? t('image.keyConfigured') : t('image.keyNotConfigured')}
            />
          )}

          <DisclosureRow
            icon={CHEVRON_DOWN}
            title={t('image.advanced')}
            open={advancedOpen}
            expandable
            onToggle={() => { setAdvancedOpen(!advancedOpen) }}
            expandOnRowClick
          >
            <div className="dshImg-jsonField">
              <span className="dshImg-label">{t('image.template')}</span>
              {/* primitive-exception: the primitives package has no multiline field; a raw textarea is the documented editor. */}
              <textarea
                className="dshImg-code"
                value={selected.templateText}
                onChange={event => { updateSelected({ templateText: event.target.value }) }}
                spellCheck={false}
                rows={12}
              />
              <p className="dshImg-hint">{t('image.advancedHint')}</p>
              <p className="dshImg-hint">{t('image.templateHint')}</p>
              <p className="dshImg-hint">{`${t('image.ratios')}: ${selected.ratios.join(' / ') || '—'}`}</p>
              <div className="dshImg-suggestions">
                <span className="dshImg-label">{t('image.endpointSuggestions')}</span>
                <div className="dshImg-pills">
                  {ENDPOINT_SUGGESTIONS.map(value => (
                    <Pill
                      key={value}
                      type="button"
                      disabled={busy !== null}
                      onClick={() => { updateSelected({ url: value }) }}
                    >
                      {hostOf(value)}
                    </Pill>
                  ))}
                </div>
              </div>
              <div className="dshImg-actions">
                <Button variant="ghost" size="sm" disabled={busy !== null} onClick={onExample}>
                  {t('image.example')}
                </Button>
              </div>
            </div>
          </DisclosureRow>

          <div className="dshImg-footer">
            <div className="dshImg-actions">
              <Button variant="primary" size="sm" disabled={busy !== null} onClick={() => { void onSave() }}>
                {busy === 'save' ? t('image.saving') : t('image.save')}
              </Button>
              <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => { void onTest() }}>
                {busy === 'test' ? t('image.testing') : t('image.test')}
              </Button>
            </div>

            {actionError !== null ? <div className="dshImg-error">{actionError}</div> : null}
            {saved && actionError === null ? <div className="dshImg-ok">{t('image.saved')}</div> : null}

            {test !== null ? (
              <div className="dshImg-test">
                <span>
                  {t('image.testOk', {
                    width: test.width,
                    height: test.height,
                    bytes: test.bytes,
                    ms: test.elapsedMs,
                  })}
                  {` · ${test.endpoint}`}
                </span>
                {test.preview !== undefined ? (
                  <img className="dshImg-preview" src={test.preview} alt={t('image.testPreview')} />
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  )
}
