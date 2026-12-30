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
import { Check, Gift, Sparkles, Users } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Turnstile } from '@/components/turnstile'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { handleServerError } from '@/lib/handle-server-error'
import { createServerError } from '@/lib/server-error-message'

import { claimBenefitGroup, getBenefitStatus, performCheckin } from '../api'
import type { BenefitStatus } from '../types'

interface BenefitClaimCardProps {
  checkinEnabled: boolean
  turnstileEnabled: boolean
  turnstileSiteKey: string
  /** Called after a successful claim so the parent can refresh the profile */
  onChanged?: () => void
}

function formatCNY(value: number): string {
  const rounded = Math.round((value || 0) * 100) / 100
  return `¥${rounded.toFixed(2)}`
}

function ProgressRow({
  label,
  current,
  target,
  done,
}: {
  label: string
  current: number
  target: number
  done: boolean
}) {
  return (
    <div className='flex items-center justify-between gap-2 text-xs sm:text-sm'>
      <span className='text-muted-foreground inline-flex items-center gap-1.5'>
        {done ? (
          <Check className='h-3.5 w-3.5 text-emerald-500' />
        ) : (
          <span className='bg-muted-foreground/40 size-1.5 rounded-full' />
        )}
        {label}
      </span>
      <span
        className={
          done
            ? 'font-medium text-emerald-600 tabular-nums dark:text-emerald-400'
            : 'font-medium tabular-nums'
        }
      >
        {formatCNY(current)} / {formatCNY(target)}
      </span>
    </div>
  )
}

export function BenefitClaimCard({
  checkinEnabled,
  turnstileEnabled,
  turnstileSiteKey,
  onChanged,
}: BenefitClaimCardProps) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [checkinLoading, setCheckinLoading] = useState(false)
  const [turnstileModalVisible, setTurnstileModalVisible] = useState(false)
  const [turnstileWidgetKey, setTurnstileWidgetKey] = useState(0)

  const {
    data: benefitData,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ['benefit-status'],
    queryFn: async () => {
      const res = await getBenefitStatus()
      if (res.success && res.data) {
        return res.data
      }
      throw createServerError(res, t('Failed to fetch benefit status'))
    },
    staleTime: 30000,
  })

  const claimMutation = useMutation({
    mutationFn: async () => {
      const res = await claimBenefitGroup()
      if (!res.success) {
        throw createServerError(res, t('Failed to claim special group'))
      }
      return res.data
    },
    onSuccess: () => {
      toast.success(t('Special group claimed'))
      refetch()
      onChanged?.()
    },
    onError: (error) => {
      handleServerError(error, t('Failed to claim special group'))
    },
  })

  const shouldTriggerTurnstile = useCallback(
    (message?: string) => {
      if (!turnstileEnabled) return false
      if (typeof message !== 'string') return true
      return message.includes('Turnstile')
    },
    [turnstileEnabled]
  )

  const doCheckin = useCallback(
    async (token?: string) => {
      setCheckinLoading(true)
      try {
        const res = await performCheckin(token)
        if (res.success && res.data) {
          toast.success(t('Check-in successful'))
          refetch()
          queryClient.invalidateQueries({ queryKey: ['checkin-status'] })
          onChanged?.()
          setTurnstileModalVisible(false)
        } else {
          if (!token && shouldTriggerTurnstile(res.message)) {
            if (!turnstileSiteKey) {
              toast.error(t('Turnstile is enabled but site key is empty.'))
              return
            }
            setTurnstileModalVisible(true)
            return
          }
          if (token && shouldTriggerTurnstile(res.message)) {
            setTurnstileWidgetKey((v) => v + 1)
          }
          handleServerError(res, t('Check-in failed'))
          refetch()
        }
      } catch (error) {
        handleServerError(error, t('Check-in failed'))
      } finally {
        setCheckinLoading(false)
      }
    },
    [
      onChanged,
      queryClient,
      refetch,
      shouldTriggerTurnstile,
      t,
      turnstileSiteKey,
    ]
  )

  const status: BenefitStatus | undefined = benefitData
  const checkin = status?.checkin
  const groupClaim = status?.group_claim

  const showCheckin = checkinEnabled && !!checkin?.enabled
  const showGroupClaim = !!groupClaim?.enabled

  if (isLoading) {
    return (
      <Card className='p-4 sm:p-6'>
        <Skeleton className='h-24 w-full' />
      </Card>
    )
  }

  if (!status || (!showCheckin && !showGroupClaim)) {
    return null
  }

  return (
    <>
      <Card className='overflow-hidden'>
        <div className='flex items-start gap-3 p-4 sm:p-6'>
          <IconBadge tone='neutral' size='lg' className='sm:size-11'>
            <Gift className='h-4 w-4 sm:h-5 sm:w-5' strokeWidth={2} />
          </IconBadge>
          <div className='min-w-0 flex-1'>
            <h3 className='text-base font-semibold tracking-tight sm:text-lg'>
              {t('Benefit Claims')}
            </h3>
            <p className='text-muted-foreground mt-1 text-xs sm:text-sm'>
              {t('Meet the requirements to claim your benefits')}
            </p>
          </div>
        </div>

        <div className='space-y-4 border-t p-4 sm:p-6'>
          {showCheckin && checkin && (
            <div className='space-y-3'>
              <div className='flex items-center justify-between gap-2'>
                <h4 className='inline-flex items-center gap-1.5 text-sm font-semibold'>
                  <Sparkles className='h-4 w-4' />
                  {t('Daily Check-in')}
                </h4>
                {checkin.checked_in_today && (
                  <span className='inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400'>
                    {t('Checked in')}
                  </span>
                )}
              </div>

              <div className='space-y-1.5'>
                {checkin.min_topup_cny > 0 && (
                  <ProgressRow
                    label={t('Cumulative top-up')}
                    current={checkin.total_topup_cny}
                    target={checkin.min_topup_cny}
                    done={checkin.topup_ok}
                  />
                )}
                {checkin.min_daily_consume_cny > 0 && (
                  <ProgressRow
                    label={t('Consumed today')}
                    current={checkin.today_consumed_cny}
                    target={checkin.min_daily_consume_cny}
                    done={checkin.consume_ok}
                  />
                )}
              </div>

              {checkin.streak_bonus_enabled && (
                <div className='flex items-center justify-between gap-2 text-xs sm:text-sm'>
                  <span className='text-muted-foreground inline-flex items-center gap-1.5'>
                    {checkin.streak_bonus_active ? (
                      <Check className='h-3.5 w-3.5 text-emerald-500' />
                    ) : (
                      <span className='bg-muted-foreground/40 size-1.5 rounded-full' />
                    )}
                    {t('Consecutive check-in')}
                  </span>
                  <span
                    className={
                      checkin.streak_bonus_active
                        ? 'font-medium text-emerald-600 tabular-nums dark:text-emerald-400'
                        : 'font-medium tabular-nums'
                    }
                  >
                    {checkin.streak_days} / {checkin.streak_bonus_days}{' '}
                    {t('days')}
                    {checkin.streak_bonus_amount > 0 && (
                      <span className='ml-1'>
                        (+{formatCNY(checkin.streak_bonus_amount)})
                      </span>
                    )}
                  </span>
                </div>
              )}

              {!status.consume_log_enabled &&
                checkin.min_daily_consume_cny > 0 && (
                  <p className='text-muted-foreground text-[11px]'>
                    {t('Consumption logging is disabled by the administrator')}
                  </p>
                )}

              <Button
                onClick={() => doCheckin()}
                disabled={
                  checkinLoading ||
                  checkin.checked_in_today ||
                  !checkin.eligible
                }
                size='sm'
                className='w-full sm:w-auto'
              >
                {(() => {
                  if (checkinLoading) return t('Checking in...')
                  if (checkin.checked_in_today) return t('Checked in')
                  return t('Check in now')
                })()}
              </Button>
            </div>
          )}

          {showGroupClaim && groupClaim && (
            <div className='space-y-3 border-t pt-4'>
              <div className='flex items-center justify-between gap-2'>
                <h4 className='inline-flex items-center gap-1.5 text-sm font-semibold'>
                  <Users className='h-4 w-4' />
                  {t('Special Group')}
                </h4>
                {groupClaim.claimed && (
                  <span className='inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400'>
                    {t('Claimed')}
                  </span>
                )}
              </div>

              <p className='text-muted-foreground text-xs'>
                {groupClaim.target_group}
                {!groupClaim.target_group_rates?.length &&
                  groupClaim.target_ratio > 0 && (
                    <span className='ml-1'>×{groupClaim.target_ratio}</span>
                  )}
              </p>

              {groupClaim.target_group_rates &&
                groupClaim.target_group_rates.length > 0 && (
                  <div className='flex flex-wrap gap-1.5'>
                    {groupClaim.target_group_rates.map((rate) => (
                      <span
                        key={rate.group}
                        className='bg-muted/70 inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px]'
                      >
                        <span>{rate.desc || rate.group}</span>
                        <strong className='text-emerald-600 dark:text-emerald-400'>
                          ×{Number(rate.special_ratio.toFixed(4))}
                        </strong>
                      </span>
                    ))}
                  </div>
                )}

              {groupClaim.min_topup_cny > 0 && (
                <ProgressRow
                  label={t('Cumulative top-up')}
                  current={groupClaim.total_topup_cny}
                  target={groupClaim.min_topup_cny}
                  done={groupClaim.topup_ok}
                />
              )}

              {(groupClaim.min_consume_cny ?? 0) > 0 && (
                <ProgressRow
                  label={t('Cumulative consumption')}
                  current={groupClaim.total_consumed_cny ?? 0}
                  target={groupClaim.min_consume_cny ?? 0}
                  done={Boolean(groupClaim.consume_ok)}
                />
              )}

              {groupClaim.blocked_by_subscription && (
                <p className='text-muted-foreground text-[11px]'>
                  {t('Cannot claim while a subscription is active')}
                </p>
              )}

              {groupClaim.protected_group && (
                <p className='text-muted-foreground text-[11px]'>
                  {t(
                    'Your account is in a custom group and will not be overwritten automatically.'
                  )}
                </p>
              )}

              <Button
                onClick={() => claimMutation.mutate()}
                disabled={
                  claimMutation.isPending ||
                  groupClaim.claimed ||
                  Boolean(groupClaim.protected_group) ||
                  !groupClaim.eligible
                }
                size='sm'
                className='w-full sm:w-auto'
              >
                {(() => {
                  if (groupClaim.claimed) return t('Claimed')
                  if (groupClaim.protected_group) {
                    return t('Custom group preserved')
                  }
                  if (claimMutation.isPending) return t('Claiming...')
                  if (groupClaim.auto_grant && !groupClaim.eligible) {
                    return t('Auto-unlocks on milestone')
                  }
                  return t('Claim group')
                })()}
              </Button>
            </div>
          )}
        </div>
      </Card>

      <Dialog
        open={turnstileModalVisible}
        onOpenChange={(open) => {
          setTurnstileModalVisible(open)
          if (!open) {
            setTurnstileWidgetKey((v) => v + 1)
          }
        }}
        title={t('Security Check')}
        contentClassName='sm:max-w-md'
        contentHeight='auto'
        bodyClassName='space-y-4'
      >
        <div className='flex justify-center'>
          <Turnstile
            key={turnstileWidgetKey}
            siteKey={turnstileSiteKey}
            onVerify={(token) => {
              doCheckin(token)
            }}
            onExpire={() => {
              setTurnstileWidgetKey((v) => v + 1)
            }}
          />
        </div>
      </Dialog>
    </>
  )
}
