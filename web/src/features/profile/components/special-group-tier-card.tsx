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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CheckCircle2,
  Coins,
  Flame,
  Layers,
  Lock,
  Sparkles,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useStatus } from '@/hooks/use-status'
import { getSelf } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'
import { createServerError } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore, type AuthUser } from '@/stores/auth-store'

import { claimBenefitGroup, getBenefitStatus } from '../api'
import type { BenefitGroupRateItem } from '../types'

export interface SpecialGroupTierCardProps {
  /** 'showcase' for Wallet / dedicated benefits showcase; 'compact' for Console Overview */
  variant?: 'showcase' | 'compact'
  /** Optional callback after claiming (e.g. refresh wallet user data) */
  onClaimed?: () => void
  /** Optional handler to jump to the recharge panel on the same page */
  onTopupClick?: () => void
}

function formatCNY(value: number): string {
  const rounded = Math.round((value || 0) * 100) / 100
  return `¥${rounded.toFixed(2)}`
}

function formatRatio(value: number): string {
  return `×${Number((value || 0).toFixed(4))}`
}

function calcDiscountPct(baseRatio: number, specialRatio: number): number {
  if (baseRatio <= 0 || specialRatio >= baseRatio) return 0
  return Math.round(((baseRatio - specialRatio) / baseRatio) * 100)
}

function calcPercent(current: number, target: number): number {
  if (target <= 0) return 100
  return Math.max(0, Math.min(100, Math.round((current / target) * 100)))
}

function ThresholdMeter({
  icon,
  label,
  current,
  target,
  done,
  remainingLabel,
}: {
  icon: React.ReactNode
  label: string
  current: number
  target: number
  done: boolean
  remainingLabel: string
}) {
  const pct = calcPercent(current, target)
  const remain = Math.max(0, Math.round((target - current) * 100) / 100)

  return (
    <div className='rounded-xl border border-black/8 bg-white/85 p-3 dark:border-white/10 dark:bg-white/[0.04]'>
      <div className='flex items-center justify-between gap-2 text-xs'>
        <span className='inline-flex items-center gap-1.5 font-medium text-neutral-700 dark:text-neutral-200'>
          {done ? (
            <CheckCircle2
              className='size-3.5 text-emerald-600 dark:text-emerald-400'
              aria-hidden='true'
            />
          ) : (
            <span className='text-[#ff4f1f]'>{icon}</span>
          )}
          <span>{label}</span>
        </span>
        <span
          className={cn(
            'font-mono text-xs font-bold tabular-nums',
            done
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-neutral-800 dark:text-neutral-100'
          )}
        >
          {formatCNY(current)} / {formatCNY(target)}
        </span>
      </div>

      <div className='mt-2 h-2 w-full overflow-hidden rounded-full bg-black/8 dark:bg-white/10'>
        <div
          className={cn(
            'h-full rounded-full transition-all duration-500',
            done
              ? 'bg-emerald-500'
              : 'bg-linear-to-r from-[#ff4f1f] to-[#ff7d57]'
          )}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className='mt-1.5 flex items-center justify-between font-mono text-[10.5px] text-neutral-500 dark:text-neutral-400'>
        <span>{pct}%</span>
        <span>
          {done ? remainingLabel : `${remainingLabel} ${formatCNY(remain)}`}
        </span>
      </div>
    </div>
  )
}

function GroupRateRow({
  item,
  exclusiveLabel,
}: {
  item: BenefitGroupRateItem
  exclusiveLabel: string
}) {
  const discountPct = calcDiscountPct(item.base_ratio, item.special_ratio)
  const hasBaseDiff =
    item.base_ratio > 0 && Math.abs(item.special_ratio - item.base_ratio) > 1e-6

  return (
    <div className='flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-2.5 py-2'>
      <div className='min-w-0'>
        <div className='flex items-center gap-1.5'>
          <span className='truncate text-xs font-semibold text-white'>
            {item.desc || item.group}
          </span>
          {item.exclusive && (
            <span className='shrink-0 rounded-full bg-[#ff4f1f]/25 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#ff8e6b]'>
              {exclusiveLabel}
            </span>
          )}
        </div>
        {item.desc && item.desc !== item.group ? (
          <div className='truncate font-mono text-[10px] text-[#f4f1ea]/50'>
            {item.group}
          </div>
        ) : null}
      </div>

      <div className='flex shrink-0 items-center gap-1.5 font-mono text-xs'>
        {hasBaseDiff ? (
          <s className='text-[10.5px] text-[#f4f1ea]/45'>
            {formatRatio(item.base_ratio)}
          </s>
        ) : null}
        <span className='rounded-md bg-emerald-500/20 px-1.5 py-0.5 font-bold text-emerald-300'>
          {formatRatio(item.special_ratio)}
        </span>
        {discountPct > 0 ? (
          <span className='text-[10px] font-bold text-[#ff8e6b]'>
            -{discountPct}%
          </span>
        ) : null}
      </div>
    </div>
  )
}

export function SpecialGroupTierCard({
  variant = 'showcase',
  onClaimed,
  onTopupClick,
}: SpecialGroupTierCardProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { status } = useStatus()
  const authUser = useAuthStore((s) => s.auth.user)
  const setUser = useAuthStore((s) => s.auth.setUser)

  const benefitEnabled = status?.benefit_enabled === true

  const { data: benefitStatus, isLoading } = useQuery({
    queryKey: ['benefit-status'],
    queryFn: async () => {
      const res = await getBenefitStatus()
      if (res.success && res.data) {
        return res.data
      }
      throw createServerError(res, t('Failed to fetch benefit status'))
    },
    enabled: benefitEnabled,
    staleTime: 30_000,
    retry: false,
  })

  const claimMutation = useMutation({
    mutationFn: async () => {
      const res = await claimBenefitGroup()
      if (!res.success) {
        throw createServerError(res, t('Failed to claim special group'))
      }
      return res.data
    },
    onSuccess: async () => {
      toast.success(t('Special group claimed'))
      await queryClient.invalidateQueries({ queryKey: ['benefit-status'] })
      try {
        const selfRes = await getSelf()
        if (selfRes.success && selfRes.data) {
          setUser(selfRes.data as AuthUser)
        }
      } catch {
        // Ignore refresh error; user data will sync on next navigation
      }
      onClaimed?.()
    },
    onError: (error) => {
      handleServerError(error, t('Failed to claim special group'))
    },
  })

  const groupClaim = benefitStatus?.group_claim
  if (!benefitEnabled || isLoading || !groupClaim || !groupClaim.enabled) {
    return null
  }

  const currentGroup = String(authUser?.group || 'default')
  const targetGroup = groupClaim.target_group
  const targetRatio = groupClaim.target_ratio
  const groupRates = groupClaim.target_group_rates ?? []
  const hasMultiGroupRates = groupRates.length > 0
  const fallbackSavingsPct =
    !hasMultiGroupRates && targetRatio > 0 && targetRatio < 1
      ? Math.round((1 - targetRatio) * 100)
      : 0

  const hasTopupGoal = groupClaim.min_topup_cny > 0
  const minConsume = groupClaim.min_consume_cny ?? 0
  const totalConsumed = groupClaim.total_consumed_cny ?? 0
  const hasConsumeGoal = minConsume > 0
  const consumeOk =
    groupClaim.consume_ok ?? (minConsume <= 0 || totalConsumed >= minConsume)
  const isAutoGrant = Boolean(groupClaim.auto_grant)
  const isProtectedGroup = Boolean(groupClaim.protected_group)

  let statusPill: React.ReactNode
  if (groupClaim.claimed) {
    statusPill = (
      <span className='inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-emerald-300'>
        <CheckCircle2 className='size-3' aria-hidden='true' />
        {t('Unlocked')}
      </span>
    )
  } else if (isProtectedGroup) {
    statusPill = (
      <span className='inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-amber-200'>
        <Award className='size-3' aria-hidden='true' />
        {t('Custom group preserved')}
      </span>
    )
  } else if (groupClaim.eligible) {
    statusPill = (
      <span className='inline-flex items-center gap-1 rounded-full bg-[#ff4f1f] px-2.5 py-0.5 font-mono text-[10.5px] font-bold text-white shadow-[0_0_12px_rgba(255,79,31,0.5)]'>
        <Sparkles className='size-3' aria-hidden='true' />
        {t('Ready to claim')}
      </span>
    )
  } else {
    statusPill = (
      <span className='inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#f4f1ea]/80'>
        <Lock className='size-3' aria-hidden='true' />
        {isAutoGrant ? t('Auto-unlocks on milestone') : t('In progress')}
      </span>
    )
  }

  if (variant === 'compact') {
    const previewRates = groupRates.slice(0, 3)
    const extraRateCount = Math.max(0, groupRates.length - previewRates.length)

    return (
      <div
        role='region'
        aria-label={t('Special Group Tier')}
        style={{
          background:
            'linear-gradient(95deg, #141413 0%, #1d1c1a 60%, #2a1b14 100%)',
          color: '#f4f1ea',
        }}
        className='overflow-hidden rounded-[20px] border border-black/15 px-4 py-3.5 shadow-[0_8px_24px_rgba(20,20,19,0.14)] dark:border-white/14'
      >
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div className='flex min-w-0 items-center gap-3'>
            <span className='inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-[#ff4f1f]/40 bg-[#ff4f1f]/18 text-[#ff7d57]'>
              <Award className='size-4.5' aria-hidden='true' />
            </span>
            <div className='min-w-0'>
              <div className='flex flex-wrap items-center gap-2'>
                <span className='font-mono text-[10px] tracking-[0.12em] text-[#ff7d57] uppercase'>
                  {t('Special Group Tier')}
                </span>
                <span className='rounded-md border border-white/15 bg-white/8 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white'>
                  {targetGroup}
                  {!hasMultiGroupRates && targetRatio > 0
                    ? ` ${formatRatio(targetRatio)}`
                    : ''}
                </span>
                {hasMultiGroupRates && (
                  <span className='rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300'>
                    {t('Includes {{count}} special group ratios', {
                      count: groupRates.length,
                    })}
                  </span>
                )}
                {fallbackSavingsPct > 0 && (
                  <span className='rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300'>
                    {t('Save {{pct}}%', { pct: fallbackSavingsPct })}
                  </span>
                )}
                {statusPill}
              </div>

              {previewRates.length > 0 && (
                <div className='mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]'>
                  {previewRates.map((item) => (
                    <span
                      key={item.group}
                      className='inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[#f4f1ea]/90'
                    >
                      <span>{item.desc || item.group}</span>
                      <strong className='text-emerald-300'>
                        {formatRatio(item.special_ratio)}
                      </strong>
                    </span>
                  ))}
                  {extraRateCount > 0 && (
                    <span className='rounded-md bg-white/8 px-1.5 py-0.5 text-[#f4f1ea]/65'>
                      +{extraRateCount}
                    </span>
                  )}
                </div>
              )}

              <div className='mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-[#f4f1ea]/75'>
                {hasTopupGoal && (
                  <span>
                    {t('Cumulative top-up')}:{' '}
                    <strong
                      className={
                        groupClaim.topup_ok ? 'text-emerald-300' : 'text-white'
                      }
                    >
                      {formatCNY(groupClaim.total_topup_cny)} /{' '}
                      {formatCNY(groupClaim.min_topup_cny)}
                    </strong>
                  </span>
                )}
                {hasConsumeGoal && (
                  <span>
                    {t('Cumulative consumption')}:{' '}
                    <strong
                      className={consumeOk ? 'text-emerald-300' : 'text-white'}
                    >
                      {formatCNY(totalConsumed)} / {formatCNY(minConsume)}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className='flex shrink-0 items-center gap-2'>
            {groupClaim.eligible && !groupClaim.claimed ? (
              <button
                type='button'
                disabled={claimMutation.isPending}
                onClick={() => claimMutation.mutate()}
                className='inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-[#ff4f1f] px-3.5 text-xs font-bold text-white shadow-[0_6px_16px_rgba(255,79,31,0.35)] transition-colors hover:bg-[#e54014] disabled:opacity-60'
              >
                <Sparkles className='size-3.5' aria-hidden='true' />
                <span>
                  {claimMutation.isPending
                    ? t('Claiming...')
                    : t('Claim Special Group')}
                </span>
              </button>
            ) : (
              <Link
                to='/wallet'
                hash='wallet-group-benefits'
                className='inline-flex h-8 items-center gap-1 rounded-xl border border-white/18 bg-white/10 px-3 text-xs font-semibold text-[#f4f1ea] transition-colors hover:bg-white/18'
              >
                <span>
                  {groupClaim.claimed
                    ? t('View Group Benefits')
                    : t('View Progress & Top Up')}
                </span>
                <ArrowUpRight className='size-3.5' aria-hidden='true' />
              </Link>
            )}
          </div>
        </div>
      </div>
    )
  }

  let targetSummaryBadge: React.ReactNode = null
  if (hasMultiGroupRates) {
    targetSummaryBadge = (
      <span className='rounded-md bg-[#ff4f1f] px-2 py-0.5 font-mono text-[11px] font-bold text-white'>
        {t('{{count}} group rates', { count: groupRates.length })}
      </span>
    )
  } else if (targetRatio > 0) {
    targetSummaryBadge = (
      <span className='rounded-md bg-[#ff4f1f] px-2 py-0.5 font-mono text-xs font-bold text-white'>
        {formatRatio(targetRatio)}
      </span>
    )
  }

  let claimButtonClass =
    'cursor-not-allowed border border-black/10 bg-black/8 text-neutral-500 dark:border-white/10 dark:bg-white/8 dark:text-neutral-400'
  if (groupClaim.claimed) {
    claimButtonClass =
      'cursor-default border border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
  } else if (groupClaim.eligible) {
    claimButtonClass =
      'cursor-pointer bg-[#ff4f1f] text-white shadow-[0_6px_16px_rgba(255,79,31,0.3)] hover:bg-[#141413] dark:hover:bg-[#e54014]'
  }

  return (
    <section
      id='wallet-group-benefits'
      aria-label={t('Special Group Tier')}
      className='fxc-card scroll-mt-6 overflow-hidden rounded-[22px] border border-black/12 bg-[#f4f1ea] shadow-sm dark:border-white/12 dark:bg-[#1c1c1a]'
    >
      <div className='grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]'>
        {/* Left Plume Obsidian Badge & Multi-Group Ratios Card */}
        <div className='relative flex flex-col justify-between gap-4 overflow-hidden bg-[#141413] p-5 text-[#f4f1ea] sm:p-6'>
          <div
            className='pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-[#ff4f1f]/20 blur-3xl'
            aria-hidden='true'
          />
          <div>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <span className='inline-flex items-center gap-1.5 font-mono text-[10.5px] font-bold tracking-[0.14em] text-[#ff7d57] uppercase'>
                <Award className='size-3.5' aria-hidden='true' />
                <span>{t('Special Group Tier')}</span>
              </span>
              {statusPill}
            </div>

            <h3 className='mt-2.5 text-lg font-bold tracking-tight text-[#f4f1ea] sm:text-xl'>
              {t('Unlock Exclusive Group Pricing')}
            </h3>
            <p className='mt-1 text-xs leading-relaxed text-[#f4f1ea]/70'>
              {isAutoGrant
                ? t(
                    'Reach the cumulative top-up and consumption milestone configured by the administrator to automatically unlock your special user group permanently.'
                  )
                : t(
                    'Reach the cumulative top-up or consumption milestone configured by the administrator to claim your special user group permanently.'
                  )}
            </p>
          </div>

          {/* Current -> Target User Group Summary */}
          <div className='relative flex flex-wrap items-center gap-2.5 rounded-2xl border border-white/12 bg-white/[0.05] p-3.5'>
            <div className='min-w-0'>
              <div className='font-mono text-[10px] tracking-wider text-[#f4f1ea]/55 uppercase'>
                {t('Current Group')}
              </div>
              <div className='mt-0.5 font-mono text-sm font-semibold text-[#f4f1ea]/90'>
                {currentGroup}
              </div>
            </div>

            <ArrowRight
              className='size-4 shrink-0 text-[#ff4f1f]'
              aria-hidden='true'
            />

            <div className='min-w-0 flex-1'>
              <div className='font-mono text-[10px] tracking-wider text-[#ff7d57] uppercase'>
                {t('Target Special Group')}
              </div>
              <div className='mt-0.5 flex flex-wrap items-center gap-2'>
                <span className='font-mono text-base font-bold text-white'>
                  {targetGroup}
                </span>
                {targetSummaryBadge}
                {fallbackSavingsPct > 0 && (
                  <span className='rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10.5px] font-bold text-emerald-300'>
                    {t('Save {{pct}}%', { pct: fallbackSavingsPct })}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Multi-Channel-Group Special Ratio Matrix */}
          {hasMultiGroupRates && (
            <div className='space-y-2'>
              <div className='flex items-center justify-between gap-2 font-mono text-[10.5px] tracking-wider text-[#f4f1ea]/65 uppercase'>
                <span className='inline-flex items-center gap-1.5'>
                  <Layers
                    className='size-3 text-[#ff7d57]'
                    aria-hidden='true'
                  />
                  <span>{t('Included Special Group Ratios')}</span>
                </span>
                <span>{t('Applies across channels')}</span>
              </div>
              <div className='grid max-h-44 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2'>
                {groupRates.map((item) => (
                  <GroupRateRow
                    key={item.group}
                    item={item}
                    exclusiveLabel={t('Exclusive')}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Warm Paper Progress & Action Panel */}
        <div className='flex flex-col justify-between gap-4 p-5 sm:p-6'>
          <div className='space-y-3'>
            <div className='flex items-center justify-between gap-2'>
              <span className='font-mono text-[11px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400'>
                {t('Qualification Progress')}
              </span>
              <Link
                to='/pricing'
                className='inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#ff4f1f] hover:underline'
              >
                <span>{t('View Group Rates')}</span>
                <ArrowUpRight className='size-3' aria-hidden='true' />
              </Link>
            </div>

            <div className='grid gap-2.5'>
              {hasTopupGoal && (
                <ThresholdMeter
                  icon={<Coins className='size-3.5' aria-hidden='true' />}
                  label={t('Cumulative top-up')}
                  current={groupClaim.total_topup_cny}
                  target={groupClaim.min_topup_cny}
                  done={groupClaim.topup_ok}
                  remainingLabel={
                    groupClaim.topup_ok
                      ? t('Requirement met')
                      : t('Still needed')
                  }
                />
              )}

              {hasConsumeGoal && (
                <ThresholdMeter
                  icon={<Flame className='size-3.5' aria-hidden='true' />}
                  label={t('Cumulative consumption')}
                  current={totalConsumed}
                  target={minConsume}
                  done={consumeOk}
                  remainingLabel={
                    consumeOk ? t('Requirement met') : t('Still needed')
                  }
                />
              )}

              {!hasTopupGoal && !hasConsumeGoal && (
                <div className='rounded-xl border border-emerald-500/25 bg-emerald-500/8 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300'>
                  {t(
                    'No minimum threshold configured — eligible users can claim immediately.'
                  )}
                </div>
              )}
            </div>

            {groupClaim.blocked_by_subscription && (
              <p className='rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200'>
                {t('Cannot claim while a subscription is active')}
              </p>
            )}
          </div>

          <div className='flex flex-wrap items-center justify-between gap-2.5 border-t border-black/8 pt-3.5 dark:border-white/10'>
            {(() => {
              if (groupClaim.claimed) {
                return (
                  <span className='inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400'>
                    <CheckCircle2 className='size-4' aria-hidden='true' />
                    {t('You have unlocked this special user group')}
                  </span>
                )
              }
              if (isProtectedGroup) {
                return (
                  <span className='text-xs text-amber-800 dark:text-amber-300'>
                    {t(
                      'Your account is in a custom group ({{group}}) and will not be overwritten automatically.',
                      { group: currentGroup }
                    )}
                  </span>
                )
              }
              if (groupClaim.eligible) {
                return (
                  <span className='text-xs text-neutral-600 dark:text-neutral-400'>
                    {t(
                      'All thresholds met! Click to switch to your exclusive group.'
                    )}
                  </span>
                )
              }
              return (
                <span className='text-xs text-neutral-600 dark:text-neutral-400'>
                  {isAutoGrant
                    ? t(
                        'Once all thresholds are met, your account will be upgraded automatically and notified.'
                      )
                    : t(
                        'Top up or consume quota to reach the target milestone automatically.'
                      )}
                </span>
              )
            })()}

            <div className='flex flex-wrap items-center gap-2'>
              {!groupClaim.claimed &&
                !isProtectedGroup &&
                !groupClaim.topup_ok &&
                onTopupClick && (
                  <button
                    type='button'
                    onClick={onTopupClick}
                    className='inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-black/14 bg-white px-3.5 text-xs font-semibold text-[#141413] transition-colors hover:bg-neutral-100 dark:border-white/16 dark:bg-white/10 dark:text-[#f4f1ea] dark:hover:bg-white/16'
                  >
                    <span>{t('Top up now')}</span>
                  </button>
                )}

              {(() => {
                let btnLabel: string
                if (groupClaim.claimed) {
                  btnLabel = t('Claimed')
                } else if (isProtectedGroup) {
                  btnLabel = t('Custom group preserved')
                } else if (claimMutation.isPending) {
                  btnLabel = t('Claiming...')
                } else if (isAutoGrant && !groupClaim.eligible) {
                  btnLabel = t('Auto-unlocks on milestone')
                } else {
                  btnLabel = t('Claim Special Group')
                }
                return (
                  <button
                    type='button'
                    disabled={
                      claimMutation.isPending ||
                      groupClaim.claimed ||
                      isProtectedGroup ||
                      !groupClaim.eligible
                    }
                    onClick={() => claimMutation.mutate()}
                    className={cn(
                      'inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-bold transition-colors',
                      claimButtonClass
                    )}
                  >
                    {groupClaim.claimed ? (
                      <CheckCircle2 className='size-4' aria-hidden='true' />
                    ) : (
                      <Sparkles className='size-3.5' aria-hidden='true' />
                    )}
                    <span>{btnLabel}</span>
                  </button>
                )
              })()}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
