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
import { Share2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { IconBadge } from '@/components/ui/icon-badge'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { getAffiliateRebates, type AffiliateRebateItem } from '@/lib/api'
import { formatQuota } from '@/lib/format'

import type { UserWalletData } from '../types'

interface AffiliateRewardsCardProps {
  user: UserWalletData | null
  affiliateLink: string
  onTransfer: () => void
  complianceConfirmed?: boolean
  loading?: boolean
}

export function AffiliateRewardsCard({
  user,
  affiliateLink,
  onTransfer,
  complianceConfirmed = true,
  loading,
}: AffiliateRewardsCardProps) {
  const { t } = useTranslation()
  const [rebates, setRebates] = useState<AffiliateRebateItem[]>([])
  const [pendingQuota, setPendingQuota] = useState(0)
  const [detailOpen, setDetailOpen] = useState(false)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    getAffiliateRebates()
      .then((res) => {
        if (cancelled || !res?.success) return
        setRebates(res.data?.items ?? [])
        setPendingQuota(res.data?.pending_quota ?? 0)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user?.id, user?.aff_quota])
  if (loading) {
    return (
      <Card data-card-hover='false' className='bg-muted/20 py-0'>
        <CardContent className='grid gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(220px,1fr)_minmax(220px,0.72fr)_minmax(320px,1.15fr)] lg:items-center'>
          <div>
            <Skeleton className='h-5 w-32' />
            <Skeleton className='mt-2 h-4 w-48' />
          </div>
          <Skeleton className='h-14 rounded-lg' />
          <Skeleton className='h-10 rounded-lg' />
        </CardContent>
      </Card>
    )
  }

  const hasRewards = (user?.aff_quota ?? 0) > 0

  return (
    <Card data-card-hover='false' className='bg-muted/20 py-0'>
      <CardContent className='grid gap-3 p-3 sm:gap-4 sm:p-4 lg:grid-cols-[minmax(200px,1fr)_minmax(180px,0.65fr)_minmax(280px,1fr)] lg:items-center'>
        <div className='flex min-w-0 items-center gap-2.5'>
          <IconBadge tone='chart-3'>
            <Share2 />
          </IconBadge>
          <div className='min-w-0'>
            <h3 className='truncate text-sm font-semibold'>
              {t('Referral Program')}
            </h3>
            <p className='text-muted-foreground line-clamp-1 text-xs'>
              {t(
                'Earn rewards when users join through your referral link. Transfer accumulated rewards to your balance anytime.'
              )}
            </p>
          </div>
        </div>

        <div className='grid grid-cols-3 gap-1.5 text-center'>
          {[
            [t('Pending'), formatQuota(user?.aff_quota ?? 0)],
            [t('Total Earned'), formatQuota(user?.aff_history_quota ?? 0)],
            [t('Invites'), String(user?.aff_count ?? 0)],
          ].map(([label, value]) => (
            <div key={label}>
              <div className='text-muted-foreground truncate text-[10px] font-medium tracking-wider uppercase'>
                {label}
              </div>
              <div className='mt-0.5 truncate text-sm font-semibold tabular-nums'>
                {value}
              </div>
            </div>
          ))}
        </div>

        <div className='flex items-center gap-2'>
          <Input
            value={affiliateLink}
            readOnly
            className='border-muted bg-background/70 h-9 min-w-0 flex-1 font-mono text-xs'
          />
          <CopyButton
            value={affiliateLink}
            variant='outline'
            className='bg-background size-9 shrink-0'
            iconClassName='size-4'
            tooltip={t('Copy referral link')}
            aria-label={t('Copy referral link')}
          />
          {hasRewards && (
            <Button
              onClick={onTransfer}
              disabled={!complianceConfirmed}
              className='h-9 shrink-0 px-3'
              size='sm'
            >
              {t('Transfer to Balance')}
            </Button>
          )}
        </div>
        {!complianceConfirmed ? (
          <p className='text-muted-foreground text-xs lg:col-span-3'>
            {t(
              'Referral reward transfer is disabled until the administrator confirms compliance terms.'
            )}
          </p>
        ) : null}
        {pendingQuota > 0 ? (
          <p className='text-muted-foreground text-xs lg:col-span-3'>
            {t(
              'Settling: {{quota}} — credited 48 hours after the invitee redeems a code.',
              { quota: formatQuota(pendingQuota) }
            )}
          </p>
        ) : null}
        {rebates.length > 0 ? (
          <div className='lg:col-span-3'>
            <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
              <DialogTrigger asChild>
                <Button variant='ghost' size='sm' className='h-7 px-2 text-xs'>
                  {t('Rebate details')}
                </Button>
              </DialogTrigger>
              <DialogContent className='max-h-[70vh] overflow-y-auto sm:max-w-lg'>
                <DialogHeader>
                  <DialogTitle>{t('Rebate details')}</DialogTitle>
                </DialogHeader>
                <div className='space-y-2'>
                  {rebates.map((item) => (
                    <div
                      key={item.id}
                      className='flex items-center justify-between gap-2 rounded-md border p-2 text-xs'
                    >
                      <div className='min-w-0'>
                        <div className='truncate font-medium'>{item.invitee}</div>
                        <div className='text-muted-foreground'>
                          {t('Top-up')} {formatQuota(item.base_quota)} · {item.rate}%
                        </div>
                      </div>
                      <div className='text-right'>
                        <div className='font-semibold tabular-nums'>
                          +{formatQuota(item.rebate_quota)}
                        </div>
                        <div className='text-muted-foreground'>
                          {item.status === 2
                            ? t('Credited')
                            : t('Available {{time}}', {
                                time: new Date(item.available_time * 1000).toLocaleString(),
                              })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </DialogContent>
            </Dialog>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
