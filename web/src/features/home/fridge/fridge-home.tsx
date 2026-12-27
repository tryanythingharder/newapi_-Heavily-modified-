/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import '@fontsource/archivo-narrow/latin-700.css'
import './fridge.css'
import '@/components/fridge/fridge-chrome.css'
import { useNavigate } from '@tanstack/react-router'
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { FridgeFooter } from '@/components/fridge/fridge-footer'
import { FridgeHeader } from '@/components/fridge/fridge-header'
import { SiteBroadcastModal } from '@/components/site-broadcast-modal'
import { usePricingData } from '@/features/pricing/hooks/use-pricing-data'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useStatus } from '@/hooks/use-status'
import { normalizeInterfaceLanguage } from '@/i18n/languages'
import { useAuthStore } from '@/stores/auth-store'

import { boardReducer, EMPTY_BOARD } from './board'
import { ChargeSection } from './components/charge-section'
import { Headline, LatinLine } from './components/headline'
import { HookSection } from './components/hook-section'
import { MagnetSticker } from './components/magnet-sticker'
import { ProviderNote, type BestMap } from './components/provider-note'
import { RerouteSection } from './components/reroute-section'
import { ILLUSTRATIVE_ROUTE_HEALTH } from './constants'
import {
  formatRatio,
  formatRechargeEquivalenceRate,
  payPrice,
  sampleCallUsd,
  summarizeProviders,
  type ProviderSummary,
} from './provider-data'
import {
  DEFAULT_PALETTE,
  MAGNET_PROVIDERS,
  type MagnetProvider,
} from './providers'
import type { FridgeEngine } from './types'

const SLOT_KEYS = ['first', 'second', 'third'] as const
const DESKTOP_QUERY = '(min-width: 1024px) and (min-height: 600px)'
const REROUTE_STEPS: [number, number][] = [
  [250, 1],
  [1350, 2],
  [2030, 3],
]

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

/**
 * The fridge-door home page: vendor magnets snap onto a display slot to show
 * real prices from /api/pricing, then one base_url, the 429 fall-off and the
 * free-key magnet. The 3D layer (three.js + GSAP) is a lazy chunk mounted on
 * desktop with WebGL; everything else works as plain buttons.
 */
export function FridgeHome() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const rootRef = useRef<HTMLDivElement>(null)
  const { status } = useStatus()
  const pricing = usePricingData()
  const user = useAuthStore((s) => s.auth.user)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const [webgl] = useState(hasWebGL)
  const [engineFailed, setEngineFailed] = useState(false)
  const engineWanted = desktop && webgl && !engineFailed
  const [engine, setEngine] = useState<FridgeEngine | null>(null)
  const [board, dispatch] = useReducer(boardReducer, EMPTY_BOARD)
  const [groupPick, setGroupPick] = useState<Record<string, string>>({})
  const [sound, setSound] = useState(false)
  const [live, setLive] = useState('')
  const [rrStep, setRrStep] = useState(0)
  const [ctaPhase, setCtaPhase] = useState<'idle' | 'popped' | 'pulled'>('idle')
  const lang = normalizeInterfaceLanguage(
    i18n.resolvedLanguage || i18n.language
  )
  let ctaKey = '_cta_en'
  if (lang === 'zhCN') ctaKey = '_cta'
  if (lang === 'zhTW') ctaKey = '_cta_tw'

  const rates = {
    priceRate: pricing.priceRate,
    usdExchangeRate: pricing.usdExchangeRate,
  }
  const summaries = useMemo<Record<string, ProviderSummary> | null>(() => {
    if (!pricing.models.length) return null
    return summarizeProviders(MAGNET_PROVIDERS, {
      models: pricing.models,
      vendors: pricing.vendors,
      groupRatio: pricing.groupRatio,
      usableGroup: pricing.usableGroup,
    })
  }, [pricing.models, pricing.vendors, pricing.groupRatio, pricing.usableGroup])

  const serverAddress =
    typeof status?.server_address === 'string'
      ? status.server_address.trim()
      : ''
  const origin = (serverAddress || window.location.origin).replace(/\/+$/, '')
  const siteName = status?.system_name || 'New API'
  const sampleModel =
    summaries?.deepseek?.priced[0]?.model_name ??
    pricing.models[0]?.model_name ??
    'gpt-4o-mini'
  let ctaTarget: '/sign-up' | '/sign-in' | '/keys' = '/sign-up'
  if (status?.register_enabled === false) ctaTarget = '/sign-in'
  if (user) ctaTarget = '/keys'

  const usableRatios = Object.keys(pricing.usableGroup).map(
    (g) => pricing.groupRatio[g] ?? 1
  )
  const minRatio = usableRatios.length ? Math.min(...usableRatios) : 1
  const rate = formatRechargeEquivalenceRate(rates)
  const zero = payPrice(0, 1, rates)

  const providerOf = (id: string | null) =>
    MAGNET_PROVIDERS.find((p) => p.id === id)
  const groupOf = (p: MagnetProvider) => {
    const groups = summaries?.[p.id]?.groups ?? []
    const picked = groups.find((g) => g.name === groupPick[p.id])
    return picked ?? groups.find((g) => g.name === 'default') ?? groups[0]
  }

  // best value per row in compare mode
  const best: BestMap = {}
  if (board.compare) {
    const rows = board.slots
      .map((id) => providerOf(id))
      .filter(
        (p): p is MagnetProvider => !!p && !!summaries?.[p.id]?.priced.length
      )
      .map((p) => {
        const ratio = groupOf(p)?.ratio ?? 1
        const flagship = summaries?.[p.id]?.priced.find(
          (m) => m.quota_type === 0
        )
        return {
          id: p.id,
          ratio,
          pay: flagship ? sampleCallUsd(flagship) * ratio : Infinity,
          ...ILLUSTRATIVE_ROUTE_HEALTH[p.id],
        }
      })
    if (rows.length > 1) {
      const pick = (f: (r: (typeof rows)[number]) => number) =>
        rows.reduce((a, b) => (f(b) < f(a) ? b : a)).id
      best.ratio = pick((r) => r.ratio)
      best.latency = pick((r) => r.p50)
      best.success = pick((r) => -r.success)
      best.pay = pick((r) => r.pay)
    }
  }

  // ---------------- engine (lazy chunk) ----------------
  const handlers = useRef({
    onStick: (id: string, slot: number) =>
      dispatch({ type: 'stick', id, slot }),
    onUnstick: (id: string) => dispatch({ type: 'unstick', id }),
    onDoorDrop: (_id: string) => {},
    onRerouteStep: setRrStep,
    onCtaPopped: () => setCtaPhase('popped'),
    onCtaPulled: () => setCtaPhase('pulled'),
  })
  handlers.current.onDoorDrop = (id) =>
    setLive(
      t('{{name}} is stuck on the door', { name: providerOf(id)?.name ?? id })
    )

  useEffect(() => {
    const root = rootRef.current
    if (!engineWanted || !root) return
    let alive = true
    let mounted: FridgeEngine | null = null
    import('./engine/engine')
      .then(({ mountFridgeEngine }) => {
        if (!alive) return
        mounted = mountFridgeEngine(root, {
          providers: MAGNET_PROVIDERS,
          defaultPalette: DEFAULT_PALETTE,
          ctaKey,
          reducedMotion,
          labels: { clack: t('Clack!'), snap: t('Snap!') },
          onStick: (id, slot) => handlers.current.onStick(id, slot),
          onUnstick: (id) => handlers.current.onUnstick(id),
          onDoorDrop: (id) => handlers.current.onDoorDrop(id),
          onRerouteStep: (step) => handlers.current.onRerouteStep(step),
          onCtaPopped: () => handlers.current.onCtaPopped(),
          onCtaPulled: () => handlers.current.onCtaPulled(),
        })
        setEngine(mounted)
      })
      .catch(() => {
        if (alive) setEngineFailed(true)
      })
    return () => {
      alive = false
      mounted?.dispose()
      setEngine(null)
    }
    // labels are pushed separately below; remount only for layout-level changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineWanted, ctaKey, reducedMotion])

  useEffect(() => {
    engine?.setBoard(board)
  }, [engine, board])
  useEffect(() => {
    engine?.setSound(sound)
  }, [engine, sound])
  useEffect(() => {
    engine?.setLabels({ clack: t('Clack!'), snap: t('Snap!') })
  }, [engine, t])

  // palette without the 3D layer: the door takes the colour of the last magnet
  const newest = board.slots[board.stamps.indexOf(Math.max(...board.stamps))]
  const palette = providerOf(newest) ?? DEFAULT_PALETTE
  const doorStyle = engine
    ? undefined
    : ({
        '--dbg': palette.bg,
        '--dfg': palette.fg,
        '--dacc': palette.acc,
      } as CSSProperties)

  // ---------------- 429 sequence ----------------
  const timers = useRef<number[]>([])
  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
  }
  const playReroute = useCallback(
    (delay: number) => {
      clearTimers()
      if (engine) {
        timers.current.push(
          window.setTimeout(
            () => engine.playReroute(),
            reducedMotion ? 0 : delay
          )
        )
        return
      }
      setRrStep(0)
      if (reducedMotion) {
        setRrStep(3)
        return
      }
      for (const [ms, step] of REROUTE_STEPS) {
        timers.current.push(
          window.setTimeout(() => setRrStep(step), delay + ms)
        )
      }
    },
    [engine, reducedMotion]
  )
  const rrSeen = useRef(false)
  useEffect(() => {
    const el = rootRef.current?.querySelector('[data-section="reroute"]')
    if (!el) return
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || rrSeen.current) return
        rrSeen.current = true
        playReroute(500)
      },
      { rootMargin: '0px 0px -55% 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [playReroute])
  useEffect(() => clearTimers, [])
  const againReroute = () => {
    engine?.resetReroute(true)
    playReroute(600)
  }

  // ---------------- free key magnet ----------------
  const ctaTargetRef = useRef(ctaTarget)
  ctaTargetRef.current = ctaTarget
  useEffect(() => {
    if (ctaPhase !== 'pulled') return
    const id = window.setTimeout(() => {
      void navigate({ to: ctaTargetRef.current })
    }, 750)
    return () => window.clearTimeout(id)
  }, [ctaPhase, navigate])

  // ---------------- magnets ----------------
  const toggle = (p: MagnetProvider) => {
    const stuck = board.slots.includes(p.id)
    dispatch({ type: 'toggle', id: p.id })
    setLive(
      stuck
        ? t('{{name}} taken off', { name: p.name })
        : t('{{name}} is on the display', { name: p.name })
    )
  }
  const onMagnetKey = (e: KeyboardEvent, p: MagnetProvider) => {
    if (
      !['Escape', 'Delete', 'Backspace'].includes(e.key) ||
      !board.slots.includes(p.id)
    ) {
      return
    }
    e.preventDefault()
    dispatch({ type: 'unstick', id: p.id })
    setLive(t('{{name}} taken off', { name: p.name }))
  }
  const setCompare = (on: boolean) => {
    dispatch({ type: 'compare', on })
    setLive(on ? t('Compare mode: up to 3 side by side') : t('Single mode'))
  }
  const flat = !engineWanted
  const magnets = MAGNET_PROVIDERS.map((p) => {
    const stuck = board.slots.includes(p.id)
    const button = (
      <button
        type='button'
        className='mag'
        data-magnet-id={p.id}
        aria-pressed={stuck}
        aria-label={t(
          '{{name}} magnet: press Enter to stick it on the display',
          { name: p.name }
        )}
        onClick={() => toggle(p)}
        onKeyDown={(e) => onMagnetKey(e, p)}
      >
        {flat && <MagnetSticker icon={p.icon} size={88} />}
      </button>
    )
    const label = (
      <span className='mlab' data-magnet-label={p.id} aria-hidden='true'>
        {p.name}
      </span>
    )
    if (!flat) {
      return (
        <Fragment key={p.id}>
          {button}
          {label}
        </Fragment>
      )
    }
    return (
      <div key={p.id} className={stuck ? 'mag-cell is-stuck' : 'mag-cell'}>
        {button}
        {label}
      </div>
    )
  })

  return (
    <div
      ref={rootRef}
      className={[
        'fridge fridge-ui',
        flat ? 'is-flat' : 'is-3d',
        !flat && engine ? 'is-3d-ready' : '',
        reducedMotion ? 'is-rm' : '',
      ].join(' ')}
    >
      <div data-fx='fx-layer' aria-hidden='true' />
      <div className='grain' aria-hidden='true' />
      <FridgeHeader
        sound={
          flat ? undefined : { on: sound, toggle: () => setSound((v) => !v) }
        }
      />
      <div className='sr-only' aria-live='polite'>
        {live}
      </div>

      <main>
        <section
          className='sec'
          id='fridge'
          data-section='fridge'
          aria-labelledby='fridge-title'
        >
          <div className='door door-hero' data-fx='door' style={doorStyle}>
            <div className='tex' aria-hidden='true' />
            <div className='h-lat' aria-hidden='true'>
              <LatinLine k='lat1' />
            </div>
            <h1 className='h-cjk' id='fridge-title'>
              <Headline k='hero' text={t('Stick it on, it just works')} />
            </h1>
            <p className='h-sub'>
              {t(
                '12 magnets = 12 model vendors. Stick one on the right and its prices, routes and success rate show up on the spot.'
              )}
              <br />
              <b>{t('{{rate}} = $1', { rate })}</b>{' '}
              {t(
                'Official USD prices, then group ratios save more · failed requests are free'
              )}
            </p>
            <div className='pile' data-fx='pile'>
              {flat && (
                <div
                  className='mag-grid'
                  role='group'
                  aria-label={t('Model vendor magnets')}
                >
                  {magnets}
                </div>
              )}
              {!flat && !engine && (
                <div className='mag-grid mag-grid-fallback' aria-hidden='true'>
                  {MAGNET_PROVIDERS.map((p) => {
                    const stuck = board.slots.includes(p.id)
                    return (
                      <div
                        key={p.id}
                        className={stuck ? 'mag-cell is-stuck' : 'mag-cell'}
                      >
                        <button
                          type='button'
                          tabIndex={-1}
                          className='mag mag-fb'
                          onClick={() => toggle(p)}
                        >
                          <MagnetSticker icon={p.icon} size={80} />
                        </button>
                        <span className='mlab'>{p.name}</span>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
            <div className='tipline'>
              <b>TIP</b>
              <span className='tip-desk'>
                <Trans
                  i18nKey='Drag a magnet to the right, it snaps when close · or select with <k>Tab</k> and press <k>Enter</k>'
                  components={{ k: <kbd /> }}
                />
              </span>
              <span className='tip-mob'>
                {t('Tap a magnet to stick it on the display')}
              </span>
            </div>
            <div className='board'>
              <div className='bhead'>
                <span className='lbl'>
                  <i />
                  {t('Display')} · DISPLAY
                </span>
                <div
                  className='modes'
                  role='group'
                  aria-label={t('Display mode')}
                >
                  <button
                    type='button'
                    aria-pressed={!board.compare}
                    onClick={() => setCompare(false)}
                  >
                    {t('Single')}
                  </button>
                  <button
                    type='button'
                    aria-pressed={board.compare}
                    onClick={() => setCompare(true)}
                  >
                    {t('Compare 2–3')}
                  </button>
                </div>
              </div>
              <div className={board.compare ? 'slots cmp' : 'slots'}>
                {SLOT_KEYS.map((slotKey, i) => {
                  const id = board.slots[i]
                  const p = providerOf(id)
                  const visible = board.compare || i === 0
                  return (
                    <div
                      key={slotKey}
                      className={[
                        'slot',
                        visible ? 'vis' : '',
                        p ? 'on' : '',
                      ].join(' ')}
                      data-fx='slot'
                      data-index={i}
                    >
                      <div className='empty'>
                        <span className='tgt' aria-hidden='true'>
                          STICK HERE
                        </span>
                        <span className='big'>
                          {i === 0 ? t('Stick one here') : '＋'}
                        </span>
                        <span className='cn'>
                          {i === 0
                            ? t(
                                "Stick any magnet here to see that vendor's prices, routes and success rate"
                              )
                            : t('Stick another one to compare side by side')}
                        </span>
                        {i === 0 && (
                          <ul>
                            <li>
                              <b>{t('{{rate}} = $1', { rate })}</b>
                              {t('Official USD prices, settled directly')}
                            </li>
                            <li>
                              <b>{formatRatio(minRatio)}</b>
                              {t('Group ratios from this low, on top')}
                            </li>
                            <li>
                              <b>{zero}</b>
                              {t(
                                'Failed requests are free and switch routes automatically'
                              )}
                            </li>
                          </ul>
                        )}
                      </div>
                      {p && (
                        <ProviderNote
                          key={p.id}
                          provider={p}
                          index={MAGNET_PROVIDERS.indexOf(p)}
                          summary={summaries?.[p.id]}
                          loading={pricing.isLoading}
                          group={groupOf(p)}
                          onGroup={(name) =>
                            setGroupPick((g) => ({ ...g, [p.id]: name }))
                          }
                          compare={board.compare}
                          best={best}
                          rates={rates}
                          delayed={!!engine}
                          onRemove={() =>
                            dispatch({ type: 'unstick', id: p.id })
                          }
                        />
                      )}
                      <span className='pin' data-fx='slot-pin'>
                        {(flat || !engine) && p && (
                          <MagnetSticker
                            icon={p.icon}
                            size={board.compare ? 72 : 96}
                          />
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </section>

        {!flat && (
          <div
            className='hits'
            data-fx='hits'
            role='group'
            aria-label={t(
              'Model vendor magnets: press Enter to stick one on the display, again to take it off'
            )}
          >
            {magnets}
          </div>
        )}
        <div className='hdl' aria-hidden='true'>
          <i data-fx='handle' />
        </div>

        <HookSection
          origin={origin}
          sampleModel={sampleModel}
          siteName={siteName}
          onKnock={(pin) => engine?.knock(pin)}
        />
        <div className='gap' />
        <RerouteSection step={rrStep} flat={flat} onAgain={againReroute} />
        <div className='gap' />
        <ChargeSection
          target={ctaTarget}
          engine={!!engine}
          phase={ctaPhase}
          onActivate={() => setCtaPhase('pulled')}
        />
      </main>
      <FridgeFooter />
      <SiteBroadcastModal />
    </div>
  )
}
