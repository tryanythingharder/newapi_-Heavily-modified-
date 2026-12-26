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
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { cn } from '@/lib/utils'

import type { RouterPortId } from './relay-router-canvas'

const LazyRelayRouterCanvas = lazy(() =>
  import('./relay-router-canvas').then((m) => ({
    default: m.RelayRouterCanvas,
  }))
)

interface PortSpec {
  id: RouterPortId
  slot: string
  vendor: string
  ratio: string
  routeSub: string
  modelLabel: string
  modelAccent: string
  latency: string
  rate: string
}

const PORT_SPECS: readonly PortSpec[] = [
  {
    id: 'claude',
    slot: 'SLOT 01',
    vendor: 'ANTHROPIC',
    ratio: '×0.55',
    routeSub: 'claude_special · ×0.55',
    modelLabel: 'SLOT 01 · SONNET',
    modelAccent: '4.5',
    latency: '410ms · 114t/s',
    rate: '99.8',
  },
  {
    id: 'openai',
    slot: 'SLOT 02',
    vendor: 'OPENAI',
    ratio: '×0.50',
    routeSub: 'codex_only · ×0.50',
    modelLabel: 'SLOT 02 · GPT-5',
    modelAccent: 'CODEX',
    latency: '370ms · 122t/s',
    rate: '99.7',
  },
  {
    id: 'gemini',
    slot: 'SLOT 03',
    vendor: 'GOOGLE',
    ratio: '×0.88',
    routeSub: 'gemini · ×0.88',
    modelLabel: 'SLOT 03 · GEMINI',
    modelAccent: '3 PRO',
    latency: '510ms · 158t/s',
    rate: '99.4',
  },
  {
    id: 'deepseek',
    slot: 'SLOT 04',
    vendor: 'DEEPSEEK',
    ratio: '×0.40',
    routeSub: 'deepseek · ×0.40',
    modelLabel: 'SLOT 04 · DEEPSEEK',
    modelAccent: 'V3.2',
    latency: '390ms · 92t/s',
    rate: '99.9',
  },
]

const DOT_EQ_COLS = [2, 3, 5, 4, 6, 3, 5, 7, 6, 4, 5, 7, 6, 4].map(
  (height, col) => ({
    id: `col-${col}`,
    dots: Array.from({ length: height }, (_, row) => ({
      id: `col-${col}-row-${row}`,
      isAccent: row === 0 && (col === 7 || col === 11),
    })),
  })
)
const RULER_TICKS = Array.from({ length: 33 }, (_, i) => i)

function getTickClass(tick: number, rulerIndex: number): string | undefined {
  if (tick === rulerIndex) return 'cur'
  if (tick % 8 === 0) return 'maj'
  return undefined
}

export interface RelayRouterStageProps {
  requestCount: number
}

export function RelayRouterStage(props: RelayRouterStageProps) {
  const { t } = useTranslation()
  const [activePort, setActivePort] = useState<RouterPortId>('claude')
  const [failoverActive, setFailoverActive] = useState(false)
  const [rulerIndex, setRulerIndex] = useState(16)
  const failoverTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (failoverTimerRef.current !== null) {
        window.clearTimeout(failoverTimerRef.current)
      }
    }
  }, [])

  const currentSpec =
    PORT_SPECS.find((item) => item.id === activePort) ?? PORT_SPECS[0]

  const handleFailoverDemo = () => {
    if (failoverActive) return
    setFailoverActive(true)
    const idx = PORT_SPECS.findIndex((item) => item.id === activePort)
    const nextSpec = PORT_SPECS[(idx + 1) % PORT_SPECS.length]
    failoverTimerRef.current = window.setTimeout(() => {
      setActivePort(nextSpec.id)
      setFailoverActive(false)
      toast.success(
        t('429 failover complete: switched to {{vendor}} (retry cost $0)', {
          vendor: nextSpec.vendor,
        })
      )
    }, 340)
  }

  return (
    <div className='cd-panel-studio flex min-h-[480px] flex-col justify-between p-4 sm:min-h-[520px]'>
      <Suspense fallback={null}>
        <LazyRelayRouterCanvas activePort={activePort} />
      </Suspense>

      {/* Top floating Plume obsidian card + status pill & 429 trigger */}
      <div className='pointer-events-none relative z-5 flex items-start justify-between gap-2.5'>
        <div className='cd-obsidian pointer-events-auto w-[164px] p-3'>
          <div className='flex items-center justify-between font-mono text-[9.5px] tracking-[0.14em] text-[#f4f1ea]/55 uppercase'>
            <span>UPTIME</span>
            <span>24H</span>
          </div>
          <div className='mt-1 font-mono text-[34px] leading-none font-bold tracking-tight text-[#f4f1ea] tabular-nums'>
            {currentSpec.rate}
            <span className='ml-0.5 text-base text-[#ff4f1f]'>%</span>
          </div>
          <div className='mt-1 truncate font-mono text-[10px] text-[#f4f1ea]/60'>
            {currentSpec.routeSub}
          </div>
          <div
            className='mt-2.5 grid h-6 grid-cols-14 items-end gap-[3px]'
            aria-hidden='true'
          >
            {DOT_EQ_COLS.map((col) => (
              <div
                key={col.id}
                className='flex flex-col items-center gap-[2.5px]'
              >
                {col.dots.map((dot) => (
                  <i
                    key={dot.id}
                    className={cn(
                      'size-[3px] rounded-full',
                      dot.isAccent ? 'bg-[#ff4f1f]' : 'bg-[#f4f1ea]/80'
                    )}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className='pointer-events-auto flex flex-col items-end gap-1.5'>
          <div className='cd-glass inline-flex items-center gap-2 rounded-full px-3 py-1.5 font-mono text-[10.5px]'>
            <span
              className='size-2 animate-spin rounded-full border-2 border-[#ff4f1f] border-t-transparent'
              aria-hidden='true'
            />
            <span>
              {failoverActive
                ? t('HTTP 429 · Switching blade...')
                : t('1 KEY → 4 BLADES · {{count}} reqs', {
                    count: props.requestCount,
                  })}
            </span>
          </div>
          <button
            type='button'
            onClick={handleFailoverDemo}
            className='inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#ff4f1f]/50 bg-[#141413] px-2.5 py-1 font-mono text-[10.5px] font-semibold text-[#f4f1ea] shadow-md transition-colors hover:border-[#ff4f1f] hover:bg-[#ff4f1f] hover:text-white'
          >
            <span className='cd-led is-warn size-1.5' aria-hidden='true' />
            <span>{t('Simulate 429 failover')}</span>
          </button>
        </div>
      </div>

      {/* Mid telemetry badges */}
      <div className='pointer-events-none relative z-5 mt-auto mb-2.5 flex flex-wrap items-end justify-between gap-2'>
        <div className='cd-glass pointer-events-auto rounded-xl px-3 py-2'>
          <span className='text-muted-foreground block font-mono text-[9.5px] tracking-wider uppercase'>
            {t('Active Blade')}
          </span>
          <span className='mt-0.5 block font-mono text-sm font-bold tracking-tight'>
            {currentSpec.modelLabel}{' '}
            <em className='text-[#ff4f1f] not-italic'>
              {currentSpec.modelAccent}
            </em>
          </span>
        </div>
        <div className='cd-glass pointer-events-auto rounded-xl px-3 py-2 text-right'>
          <span className='text-muted-foreground block font-mono text-[9.5px] tracking-wider uppercase'>
            {t('Optical Stream · Demo')}
          </span>
          <span className='mt-0.5 block font-mono text-sm font-bold tabular-nums'>
            {currentSpec.latency}
          </span>
        </div>
      </div>

      {/* Bottom blade matrix + Plume ruler */}
      <div className='cd-glass relative z-5 rounded-2xl p-3'>
        <div className='mb-2 flex items-center justify-between gap-2'>
          <div className='flex items-center gap-1.5 text-xs font-bold'>
            <span className='cd-led is-or size-2' aria-hidden='true' />
            <span>{t('Relay Blade Matrix')}</span>
          </div>
          <span className='text-muted-foreground hidden font-mono text-[10px] sm:inline'>
            {t('Drag 3D router · Click slot to hot-swap')}
          </span>
        </div>

        <div className='mb-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4'>
          {PORT_SPECS.map((spec) => {
            const isOn = spec.id === activePort
            return (
              <button
                key={spec.id}
                type='button'
                onClick={() => setActivePort(spec.id)}
                aria-pressed={isOn}
                className={cn('cd-port-key cursor-pointer', isOn && 'is-on')}
              >
                <span
                  className={cn(
                    'flex items-center justify-between font-mono text-[9.5px]',
                    isOn ? 'text-white/70' : 'text-muted-foreground'
                  )}
                >
                  <span>
                    {spec.slot} · {spec.ratio}
                  </span>
                  <span
                    className={cn(
                      'size-1.5 rounded-full',
                      isOn
                        ? 'bg-[#ff4f1f] shadow-[0_0_6px_#ff4f1f] dark:bg-white'
                        : 'bg-current opacity-25'
                    )}
                    aria-hidden='true'
                  />
                </span>
                <strong className='mt-0.5 block font-mono text-[11px] font-semibold'>
                  {spec.vendor}
                </strong>
              </button>
            )
          })}
        </div>

        <div
          className='cd-ruler cursor-ew-resize'
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            const ratio = (e.clientX - rect.left) / Math.max(1, rect.width)
            setRulerIndex(
              Math.max(
                0,
                Math.min(
                  RULER_TICKS.length - 1,
                  Math.round(ratio * (RULER_TICKS.length - 1))
                )
              )
            )
          }}
        >
          {RULER_TICKS.map((tick) => (
            <span key={tick} className={getTickClass(tick, rulerIndex)} />
          ))}
        </div>
        <div className='text-muted-foreground mt-1 flex justify-between font-mono text-[9.5px]'>
          <span>-12H</span>
          <span className='font-semibold text-[#ff4f1f]'>
            {t('AUTO FAILOVER $0')}
          </span>
          <span>NOW</span>
        </div>
      </div>
    </div>
  )
}
