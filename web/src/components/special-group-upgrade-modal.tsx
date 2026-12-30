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
import { Dialog } from '@base-ui/react/dialog'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import {
  ArrowUpRight,
  Award,
  CheckCheck,
  Coins,
  Flame,
  Layers,
  Sparkles,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  acknowledgeBenefitGroupNotification,
  getBenefitStatus,
} from '@/features/profile/api'
import type {
  BenefitGroupRateItem,
  BenefitStatus,
} from '@/features/profile/types'
import { useStatus } from '@/hooks/use-status'
import { getSelf } from '@/lib/api'
import { useAuthStore, type AuthUser } from '@/stores/auth-store'

const SUPPRESSED_PATH_PREFIXES = [
  '/sign-in',
  '/sign-up',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/reset',
  '/user/reset',
  '/oauth',
  '/2fa',
  '/otp',
  '/setup',
  '/errors',
  '/401',
  '/403',
  '/404',
  '/429',
  '/500',
  '/503',
]

function isSuppressedPath(pathname: string): boolean {
  return SUPPRESSED_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )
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

function UpgradeRateItem({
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
    <div className='flex items-center justify-between gap-2 rounded-xl border border-black/8 bg-white px-3 py-2 shadow-[0_1px_2px_rgba(20,20,19,0.04)] dark:border-white/10 dark:bg-white/[0.04]'>
      <div className='min-w-0'>
        <div className='flex items-center gap-1.5'>
          <span className='truncate text-xs font-semibold text-[#141413] dark:text-[#f4f1ea]'>
            {item.desc || item.group}
          </span>
          {item.exclusive && (
            <span className='shrink-0 rounded-full bg-[#ff4f1f]/15 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-[#c9360c] dark:text-[#ff8e6b]'>
              {exclusiveLabel}
            </span>
          )}
        </div>
        {item.desc && item.desc !== item.group ? (
          <div className='truncate font-mono text-[10px] text-neutral-500 dark:text-neutral-400'>
            {item.group}
          </div>
        ) : null}
      </div>

      <div className='flex shrink-0 items-center gap-1.5 font-mono text-xs'>
        {hasBaseDiff ? (
          <s className='text-[10.5px] text-neutral-400 dark:text-neutral-500'>
            {formatRatio(item.base_ratio)}
          </s>
        ) : null}
        <span className='rounded-md bg-emerald-500/15 px-1.5 py-0.5 font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'>
          {formatRatio(item.special_ratio)}
        </span>
        {discountPct > 0 ? (
          <span className='text-[10px] font-bold text-[#ff4f1f]'>
            -{discountPct}%
          </span>
        ) : null}
      </div>
    </div>
  )
}

export function SpecialGroupUpgradeModal() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const pathname = useRouterState({
    select: (s) => s.location.pathname,
  })
  const suppressed = isSuppressedPath(pathname)

  const { status } = useStatus()
  const authUser = useAuthStore((s) => s.auth.user)
  const setUser = useAuthStore((s) => s.auth.setUser)
  const signedIn = Boolean(authUser)
  const benefitEnabled = status?.benefit_enabled === true

  const [dismissedClaimKey, setDismissedClaimKey] = useState<string | null>(
    null
  )
  const syncedGroupKeyRef = useRef<string | null>(null)

  const { data: benefitStatus } = useQuery({
    queryKey: ['benefit-status'],
    queryFn: async () => {
      const res = await getBenefitStatus()
      if (res.success && res.data) {
        return res.data
      }
      return null
    },
    enabled: signedIn && benefitEnabled && !suppressed,
    staleTime: 60_000,
    retry: false,
  })

  const groupClaim = benefitStatus?.group_claim
  const claimKey =
    groupClaim?.claimed && groupClaim.target_group
      ? `${authUser?.id ?? 0}:${groupClaim.target_group}:${groupClaim.claimed_at ?? 0}`
      : null

  const shouldOpen = Boolean(
    signedIn &&
    benefitEnabled &&
    !suppressed &&
    groupClaim?.enabled &&
    groupClaim.claimed &&
    groupClaim.unnotified &&
    claimKey &&
    dismissedClaimKey !== claimKey
  )

  // Refresh the auth store's user object once when an auto-upgrade lands so
  // the user's current group badge across the console updates immediately.
  useEffect(() => {
    if (!shouldOpen || !claimKey || !groupClaim?.target_group) return
    if (syncedGroupKeyRef.current === claimKey) return
    if (authUser?.group === groupClaim.target_group) {
      syncedGroupKeyRef.current = claimKey
      return
    }
    syncedGroupKeyRef.current = claimKey
    void getSelf()
      .then((res) => {
        if (res.success && res.data) {
          setUser(res.data as AuthUser)
        }
      })
      .catch(() => {
        // Ignore refresh failures; user state will sync on next navigation.
      })
  }, [shouldOpen, claimKey, groupClaim?.target_group, authUser?.group, setUser])

  const ackMutation = useMutation({
    mutationFn: acknowledgeBenefitGroupNotification,
    onMutate: () => {
      if (claimKey) {
        setDismissedClaimKey(claimKey)
      }
      queryClient.setQueryData<BenefitStatus | null>(
        ['benefit-status'],
        (prev) => {
          if (!prev) return prev
          return {
            ...prev,
            group_claim: {
              ...prev.group_claim,
              unnotified: false,
            },
          }
        }
      )
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['benefit-status'] })
    },
  })

  if (!shouldOpen || !groupClaim) return null

  const targetGroup = groupClaim.target_group
  const groupRates = groupClaim.target_group_rates ?? []
  const hasTopupGoal = groupClaim.min_topup_cny > 0
  const hasConsumeGoal = (groupClaim.min_consume_cny ?? 0) > 0

  const handleAcknowledge = () => {
    if (!ackMutation.isPending) {
      ackMutation.mutate()
    }
  }

  const handleGoPricing = () => {
    handleAcknowledge()
    void navigate({ to: '/pricing' })
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      handleAcknowledge()
    }
  }

  return (
    <Dialog.Root open={shouldOpen} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className='fixed inset-0 z-[60] bg-black/60 backdrop-blur-[3px] transition-opacity' />
        <Dialog.Popup
          aria-describedby='special-group-upgrade-desc'
          className='fixed top-1/2 left-1/2 z-[60] flex max-h-[min(88svh,760px)] w-[min(640px,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[22px] border border-[var(--fx-hair2,rgba(20,20,19,0.2))] bg-[#f4f1ea] text-[#141413] shadow-[0_28px_72px_rgba(0,0,0,0.45)] outline-none dark:border-white/14 dark:bg-[#191918] dark:text-[#f4f1ea]'
        >
          {/* Top Obsidian Celebratory Header */}
          <div className='relative overflow-hidden bg-[#141413] px-5 pt-5 pb-4 text-[#f4f1ea]'>
            <div
              className='pointer-events-none absolute -top-14 -right-12 size-44 rounded-full bg-[#ff4f1f]/28 blur-3xl'
              aria-hidden='true'
            />
            <div className='relative flex items-start justify-between gap-3'>
              <div>
                <div className='flex flex-wrap items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-[#ff7d57] uppercase'>
                  <span className='inline-block size-2 rounded-full bg-[#5ee39a] shadow-[0_0_8px_#5ee39a]' />
                  <span>GROUP UPGRADE UNLOCKED</span>
                  <span className='inline-flex items-center gap-1 rounded-full bg-[#ff4f1f] px-2 py-0.5 text-[9.5px] font-bold text-white'>
                    <Sparkles className='size-2.5' aria-hidden='true' />
                    {t('Auto-upgraded')}
                  </span>
                </div>
                <Dialog.Title className='mt-2 flex flex-wrap items-center gap-2 text-lg font-bold tracking-tight text-[#f4f1ea] sm:text-xl'>
                  <Award
                    className='size-5 shrink-0 text-[#ffd23f]'
                    aria-hidden='true'
                  />
                  <span>
                    {t('Congratulations! Upgraded to {{group}}', {
                      group: targetGroup,
                    })}
                  </span>
                </Dialog.Title>
                <p
                  id='special-group-upgrade-desc'
                  className='mt-1 text-xs leading-relaxed text-[#f4f1ea]/75'
                >
                  {t(
                    'Your account has reached the milestone and has been automatically upgraded to the {{group}} user group permanently.',
                    { group: targetGroup }
                  )}
                </p>
              </div>

              <button
                type='button'
                onClick={handleAcknowledge}
                aria-label={t('Close')}
                className='inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/15 bg-white/8 text-[#f4f1ea]/80 transition-colors hover:bg-white/15 hover:text-white'
              >
                <X className='size-4' />
              </button>
            </div>

            {/* Milestone Summary Pills */}
            {(hasTopupGoal || hasConsumeGoal) && (
              <div className='relative mt-3.5 flex flex-wrap items-center gap-2 font-mono text-[11px]'>
                {hasTopupGoal && (
                  <span className='inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-emerald-200'>
                    <Coins className='size-3.5' aria-hidden='true' />
                    <span>
                      {t('Cumulative top-up')}:{' '}
                      <strong>{formatCNY(groupClaim.total_topup_cny)}</strong>
                    </span>
                  </span>
                )}
                {hasConsumeGoal && (
                  <span className='inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-emerald-200'>
                    <Flame className='size-3.5' aria-hidden='true' />
                    <span>
                      {t('Cumulative consumption')}:{' '}
                      <strong>
                        {formatCNY(groupClaim.total_consumed_cny ?? 0)}
                      </strong>
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Body: Unlocked Special Group Rates */}
          <div className='min-h-0 flex-1 space-y-3.5 overflow-y-auto px-5 py-4'>
            {groupRates.length > 0 ? (
              <div className='space-y-2'>
                <div className='flex items-center justify-between gap-2 font-mono text-[10.5px] font-semibold tracking-wider text-neutral-600 uppercase dark:text-neutral-400'>
                  <span className='inline-flex items-center gap-1.5'>
                    <Layers
                      className='size-3.5 text-[#ff4f1f]'
                      aria-hidden='true'
                    />
                    <span>{t('Included Special Group Ratios')}</span>
                  </span>
                  <span className='rounded-full bg-[#ff4f1f]/12 px-2 py-0.5 text-[10px] font-bold text-[#c9360c] dark:text-[#ff8e6b]'>
                    {t('{{count}} group rates', { count: groupRates.length })}
                  </span>
                </div>
                <div className='grid gap-2 sm:grid-cols-2'>
                  {groupRates.map((item) => (
                    <UpgradeRateItem
                      key={item.group}
                      item={item}
                      exclusiveLabel={t('Exclusive')}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className='rounded-xl border border-emerald-500/25 bg-emerald-500/8 px-4 py-3 text-sm font-medium text-emerald-800 dark:text-emerald-200'>
                {t('You have unlocked this special user group')}:{' '}
                <strong className='font-mono'>{targetGroup}</strong>
                {groupClaim.target_ratio > 0 ? (
                  <span className='ml-1.5 font-mono'>
                    {formatRatio(groupClaim.target_ratio)}
                  </span>
                ) : null}
              </div>
            )}

            <p className='rounded-xl border border-black/8 bg-black/[0.03] px-3.5 py-2.5 text-xs leading-relaxed text-neutral-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-300'>
              {t(
                'All existing API keys and Playground calls automatically enjoy the new group pricing immediately — no need to recreate keys.'
              )}
            </p>
          </div>

          {/* Footer Actions */}
          <div className='flex flex-wrap items-center justify-between gap-2 border-t border-black/10 bg-[#ece8df] px-5 py-3.5 dark:border-white/10 dark:bg-[#141413]'>
            <button
              type='button'
              onClick={handleGoPricing}
              className='inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-black/15 bg-white px-3.5 text-xs font-semibold text-[#141413] transition-colors hover:bg-neutral-100 dark:border-white/15 dark:bg-white/8 dark:text-[#f4f1ea] dark:hover:bg-white/15'
            >
              <span>{t('Explore Model Plaza')}</span>
              <ArrowUpRight className='size-3.5' aria-hidden='true' />
            </button>

            <button
              type='button'
              onClick={handleAcknowledge}
              className='inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#ff4f1f] px-4 text-xs font-bold text-white shadow-[0_6px_16px_rgba(255,79,31,0.32)] transition-colors hover:bg-[#e54014]'
            >
              <CheckCheck className='size-3.5' aria-hidden='true' />
              <span>{t('Got it')}</span>
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
