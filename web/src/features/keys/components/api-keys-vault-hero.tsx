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
import { Check, Copy, Loader2, Plus, Terminal } from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import { useStatus } from '@/hooks/use-status'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { formatNumber, formatQuota } from '@/lib/format'
import { cn } from '@/lib/utils'

import { API_KEY_STATUS } from '../constants'
import type { ApiKey } from '../types'
import { useApiKeys } from './api-keys-provider'

const RULER_TICKS = Array.from({ length: 33 }, (_, i) => i)

function getRulerTickClass(
  tick: number,
  activeTick: number
): string | undefined {
  if (tick === activeTick) return 'cur'
  if (tick % 8 === 0) return 'maj'
  return undefined
}

function maskKeyDisplay(rawKey: string): string {
  const clean = rawKey.startsWith('sk-') ? rawKey : `sk-${rawKey}`
  if (clean.length <= 16) return clean
  return `${clean.slice(0, 9)}••••${clean.slice(-4)}`
}

export interface ApiKeysVaultHeroProps {
  apiKeys: ApiKey[]
  total: number
  isLoading: boolean
}

export function ApiKeysVaultHero(props: ApiKeysVaultHeroProps) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const {
    setOpen,
    setCurrentRow,
    resolveRealKey,
    resolvedKeys,
    loadingKeys,
    copiedKeyId,
    markKeyCopied,
  } = useApiKeys()
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [copiedPreset, setCopiedPreset] = useState<string | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)

  const safeIdx =
    props.apiKeys.length > 0
      ? Math.min(selectedIdx, props.apiKeys.length - 1)
      : 0
  const activeKey = props.apiKeys[safeIdx] ?? null
  const isResolvingKey = activeKey ? !!loadingKeys[activeKey.id] : false
  const isCopiedKey = activeKey ? copiedKeyId === activeKey.id : false

  const serverOrigin =
    (typeof status?.server_address === 'string' &&
      status.server_address.trim()) ||
    (typeof window !== 'undefined' ? window.location.origin : '')

  const handleCopyQuickSetup = useCallback(
    async (preset: 'claude' | 'openai' | 'curl') => {
      if (!activeKey) return
      const realKey =
        resolvedKeys[activeKey.id] || (await resolveRealKey(activeKey.id))
      const tokenVal = realKey || `sk-${activeKey.key}`
      const base = serverOrigin.replace(/\/+$/, '')
      let snippet = `export OPENAI_BASE_URL="${base}/v1"\nexport OPENAI_API_KEY="${tokenVal}"`
      if (preset === 'claude') {
        snippet = `export ANTHROPIC_BASE_URL="${base}"\nexport ANTHROPIC_AUTH_TOKEN="${tokenVal}"`
      } else if (preset === 'curl') {
        snippet = `curl ${base}/v1/chat/completions \\\n  -H "Authorization: Bearer ${tokenVal}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model":"gpt-5.1","messages":[{"role":"user","content":"hi"}]}'`
      }
      const ok = await copyToClipboard(snippet)
      if (ok) {
        setCopiedPreset(preset)
        window.setTimeout(() => setCopiedPreset(null), 1800)
      }
    },
    [activeKey, resolvedKeys, resolveRealKey, serverOrigin]
  )

  const handleCopyActiveKey = useCallback(async () => {
    if (!activeKey) return
    const realKey =
      resolvedKeys[activeKey.id] || (await resolveRealKey(activeKey.id))
    if (!realKey) return
    const ok = await copyToClipboard(realKey)
    if (ok) markKeyCopied(activeKey.id)
  }, [activeKey, resolvedKeys, resolveRealKey, markKeyCopied])

  const stats = useMemo(() => {
    let enabled = 0
    let totalUsed = 0
    for (const k of props.apiKeys) {
      if (k.status === API_KEY_STATUS.ENABLED) enabled += 1
      totalUsed += Number(k.used_quota) || 0
    }
    return { enabled, totalUsed }
  }, [props.apiKeys])

  const burnPillars = useMemo(() => {
    const top = [...props.apiKeys]
      .sort((a, b) => (Number(b.used_quota) || 0) - (Number(a.used_quota) || 0))
      .slice(0, 5)
    let maxUsed = 0
    for (const k of top) {
      const v = Number(k.used_quota) || 0
      if (v > maxUsed) maxUsed = v
    }
    return { top, maxUsed }
  }, [props.apiKeys])

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = (e.clientX - rect.left) / Math.max(1, rect.width)
    const y = (e.clientY - rect.top) / Math.max(1, rect.height)
    el.style.setProperty('--kx', `${x * 100}%`)
    el.style.setProperty('--ky', `${y * 100}%`)
    el.style.transform = `rotateX(${(0.5 - y) * 10}deg) rotateY(${(x - 0.5) * 12}deg)`
  }

  const handlePointerLeave = () => {
    if (cardRef.current) {
      cardRef.current.style.transform = ''
    }
  }

  let usedRatioTick = 4
  let quotaSummary = t('Unlimited')
  if (activeKey && !activeKey.unlimited_quota) {
    const used = Number(activeKey.used_quota) || 0
    const rem = Math.max(0, Number(activeKey.remain_quota) || 0)
    const denom = used + rem
    const pct = denom > 0 ? Math.min(100, Math.round((used / denom) * 100)) : 0
    usedRatioTick = Math.round((pct / 100) * (RULER_TICKS.length - 1))
    quotaSummary = `${pct}% USED`
  }

  const isKeyEnabled = activeKey?.status === API_KEY_STATUS.ENABLED
  const modelListCount =
    activeKey?.model_limits_enabled && activeKey.model_limits
      ? activeKey.model_limits
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean).length
      : 0

  let keycardBody: React.ReactNode
  if (props.isLoading) {
    keycardBody = (
      <Skeleton className='h-[192px] w-full max-w-[448px] rounded-[18px]' />
    )
  } else if (activeKey) {
    keycardBody = (
      <div
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        className={cn('cd-hw-keycard', !isKeyEnabled && 'is-off')}
      >
        <div className='relative z-2 flex items-center justify-between'>
          <div className='cd-hw-chip' aria-hidden='true' />
          <span className='rounded-full bg-[#ff4f1f] px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-white'>
            {activeKey.group || 'default'}
          </span>
        </div>

        <div className='relative z-2 mt-3.5 truncate text-lg font-bold'>
          {activeKey.name}
        </div>

        <div className='relative z-2 mt-1.5 flex items-center justify-between gap-2 font-mono text-xs tracking-wider text-[#f4f1ea]/80'>
          <span className='truncate'>{maskKeyDisplay(activeKey.key)}</span>
          <button
            type='button'
            onClick={() => void handleCopyActiveKey()}
            disabled={isResolvingKey}
            aria-label={t('Copy API key')}
            title={isCopiedKey ? t('Copied!') : t('Copy API key')}
            className='inline-flex h-6 shrink-0 cursor-pointer items-center justify-center rounded-md bg-[#ff4f1f] px-2 text-white shadow-xs transition-colors hover:bg-[#e54014] disabled:opacity-60'
          >
            {isResolvingKey && (
              <Loader2 className='size-3 animate-spin' aria-hidden='true' />
            )}
            {!isResolvingKey && isCopiedKey && (
              <Check className='size-3' aria-hidden='true' />
            )}
            {!isResolvingKey && !isCopiedKey && (
              <Copy className='size-3' aria-hidden='true' />
            )}
          </button>
        </div>

        <div className='relative z-2 mt-4 grid grid-cols-3 gap-2 border-t border-dashed border-[#f4f1ea]/20 pt-3'>
          <div>
            <span className='block font-mono text-[9px] text-[#f4f1ea]/50 uppercase'>
              {t('Remaining')}
            </span>
            <strong className='mt-0.5 block truncate font-mono text-sm text-[#f4f1ea]'>
              {activeKey.unlimited_quota
                ? t('Unlimited')
                : formatQuota(Number(activeKey.remain_quota) || 0)}
            </strong>
          </div>
          <div>
            <span className='block font-mono text-[9px] text-[#f4f1ea]/50 uppercase'>
              {t('Used')}
            </span>
            <strong className='mt-0.5 block truncate font-mono text-sm text-[#ff9c7d]'>
              {formatQuota(Number(activeKey.used_quota) || 0)}
            </strong>
          </div>
          <div>
            <span className='block font-mono text-[9px] text-[#f4f1ea]/50 uppercase'>
              {t('Models')}
            </span>
            <strong className='mt-0.5 block truncate font-mono text-sm text-[#f4f1ea]'>
              {modelListCount > 0 ? `${modelListCount}` : 'ALL'}
            </strong>
          </div>
        </div>
      </div>
    )
  } else {
    keycardBody = (
      <div className='cd-hw-keycard flex h-[180px] flex-col items-center justify-center gap-2 text-center'>
        <span className='font-mono text-xs text-[#f4f1ea]/65'>
          {t('No API Keys Found')}
        </span>
      </div>
    )
  }

  return (
    <div className='mb-4 grid gap-4 xl:grid-cols-[1.12fr_1.18fr] xl:items-stretch'>
      {/* Left: 3D-Tilt Hardware Keycard Vault */}
      <div className='cd-panel-studio flex min-h-[324px] flex-col justify-between p-5'>
        <div className='relative z-5 flex items-center justify-between gap-2'>
          <div className='flex items-center gap-2'>
            <span
              className={cn('cd-led', activeKey && !isKeyEnabled && 'is-warn')}
              aria-hidden='true'
            />
            <span className='text-xs font-bold tracking-wide'>
              {t('Hardware Keycard Vault')}
            </span>
          </div>
          {props.apiKeys.length > 1 && (
            <div className='flex items-center gap-1'>
              {props.apiKeys.slice(0, 5).map((k, idx) => (
                <button
                  key={k.id}
                  type='button'
                  onClick={() => setSelectedIdx(idx)}
                  aria-label={k.name}
                  className={cn(
                    'h-6 cursor-pointer rounded-md border px-2 font-mono text-[10px] font-semibold transition-all',
                    idx === safeIdx
                      ? 'border-[#141413] bg-[#141413] text-white dark:border-[#ff4f1f] dark:bg-[#ff4f1f]'
                      : 'border-[var(--fx-hair2)] bg-[var(--fx-paper)] text-[var(--fx-mute)] hover:text-[var(--fx-ink)]'
                  )}
                >
                  #{idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className='relative z-5 my-3 grid place-items-center [perspective:1000px]'>
          {keycardBody}
        </div>

        <div className='relative z-5'>
          <div className='cd-ruler'>
            {RULER_TICKS.map((tick) => (
              <span
                key={tick}
                className={getRulerTickClass(tick, usedRatioTick)}
              />
            ))}
          </div>
          <div className='text-muted-foreground mt-1 flex justify-between font-mono text-[9.5px]'>
            <span>0%</span>
            <span className='font-semibold text-[#ff4f1f]'>{quotaSummary}</span>
            <span>100%</span>
          </div>

          {activeKey && (
            <div className='mt-3 flex flex-wrap items-center justify-between gap-1.5 border-t border-dashed border-[var(--fx-hair)] pt-2.5'>
              <span className='text-muted-foreground inline-flex items-center gap-1 font-mono text-[10px]'>
                <Terminal className='size-3' aria-hidden='true' />
                {t('Quick Setup')}:
              </span>
              <div className='flex flex-wrap items-center gap-1.5'>
                {(
                  [
                    ['claude', 'Claude Code'],
                    ['openai', 'OpenAI Env'],
                    ['curl', 'cURL'],
                  ] as const
                ).map(([preset, label]) => (
                  <button
                    key={preset}
                    type='button'
                    onClick={() => void handleCopyQuickSetup(preset)}
                    className={cn(
                      'inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border px-2 font-mono text-[10px] font-semibold transition-colors',
                      copiedPreset === preset
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-[var(--fx-hair2)] bg-[var(--fx-paper)] text-[var(--fx-ink)] hover:border-[#ff4f1f] hover:text-[#ff4f1f]'
                    )}
                  >
                    {copiedPreset === preset ? (
                      <Check className='size-2.5' aria-hidden='true' />
                    ) : (
                      <Copy className='size-2.5' aria-hidden='true' />
                    )}
                    {copiedPreset === preset ? t('Copied!') : label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Orange CTA + Obsidian Active Count + Key Burn Pillars */}
      <div className='flex min-w-0 flex-col gap-4'>
        <div className='grid gap-4 sm:grid-cols-[1.15fr_1fr]'>
          <div className='cd-orange-block' data-wm='KEY'>
            <div>
              <div className='flex items-center justify-between gap-2 font-mono text-[10px] tracking-wider uppercase opacity-90'>
                <span>{t('Credentials')}</span>
                <span className='rounded-full bg-black/22 px-2 py-0.5 text-[10px]'>
                  {t('Instant')}
                </span>
              </div>
              <div className='mt-2.5 text-lg leading-tight font-bold'>
                {t('Create API Key')}
              </div>
              <p className='mt-1 text-xs opacity-85'>
                {t(
                  'Each token can have its own quota, model whitelist, and expiry'
                )}
              </p>
            </div>
            <div className='mt-3 flex items-center justify-between border-t border-white/25 pt-2.5'>
              <button
                type='button'
                onClick={() => {
                  setCurrentRow(null)
                  setOpen('create')
                }}
                className='inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-bold text-[#0a0a0a] shadow-sm transition-colors hover:bg-[#141413] hover:text-white'
              >
                <Plus className='size-3.5' aria-hidden='true' />
                <span>{t('Create API Key')}</span>
              </button>
              <span className='font-mono text-xl' aria-hidden='true'>
                ↗
              </span>
            </div>
          </div>

          <div className='cd-obsidian flex flex-col justify-between p-5'>
            <div className='flex items-center justify-between font-mono text-[10px] tracking-wider text-[#f4f1ea]/55 uppercase'>
              <span>ACTIVE KEYS</span>
              <span className='text-[#5ee39a]'>{t('Enabled')}</span>
            </div>
            <div className='mt-2 font-mono text-[42px] leading-none font-bold tabular-nums'>
              {formatNumber(stats.enabled)}
              <span className='ml-1 text-lg text-[#f4f1ea]/45'>
                /{formatNumber(props.total)}
              </span>
            </div>
            <div className='mt-3 font-mono text-[11px] text-[#f4f1ea]/65'>
              {t('Used')}: {formatQuota(stats.totalUsed)}
            </div>
          </div>
        </div>

        {/* Bottom: CoreDrill Key Burn Breakdown */}
        <div className='fxc-paper flex flex-1 flex-col justify-between p-4 sm:p-5'>
          <div className='flex items-center justify-between gap-2'>
            <span className='text-sm font-bold'>
              {t('Key Consumption Breakdown')}
            </span>
            <span className='fxc-tag'>
              {formatNumber(props.apiKeys.length)} {t('Keys')}
            </span>
          </div>

          <div
            className='mt-3 grid h-[112px] items-end gap-3'
            style={{
              gridTemplateColumns: `repeat(${Math.max(2, Math.min(5, burnPillars.top.length || 2))}, minmax(0, 1fr))`,
            }}
          >
            {burnPillars.top.map((k, idx) => {
              const used = Number(k.used_quota) || 0
              const pct =
                burnPillars.maxUsed > 0
                  ? Math.max(14, Math.round((used / burnPillars.maxUsed) * 86))
                  : 16
              return (
                <button
                  key={k.id}
                  type='button'
                  onClick={() => {
                    const realIndex = props.apiKeys.findIndex(
                      (item) => item.id === k.id
                    )
                    if (realIndex >= 0) setSelectedIdx(realIndex)
                  }}
                  className={cn(
                    'cd-pil cursor-pointer',
                    idx === 0 && 'is-hi',
                    idx === 1 && 'is-blue'
                  )}
                >
                  <span className='cd-pil-v'>{formatQuota(used)}</span>
                  <div className='cd-pil-bar' style={{ height: `${pct}%` }} />
                  <span className='cd-pil-x max-w-full truncate'>{k.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
