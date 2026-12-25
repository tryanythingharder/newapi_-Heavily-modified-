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
import { Activity, BarChart3, Gift } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { StatSticker, Ticket } from '@/components/console-fridge'
import { Skeleton } from '@/components/ui/skeleton'
import { formatQuota } from '@/lib/format'

import type { UserWalletData } from '../types'

interface WalletStatsCardProps {
  user: UserWalletData | null
  loading?: boolean
}

/* Balance ticket + three stat stickers (all real account data). */
export function WalletStatsCard(props: WalletStatsCardProps) {
  const { t } = useTranslation()
  const stats = [
    {
      label: t('Total Usage'),
      value: formatQuota(props.user?.used_quota ?? 0),
      description: t('Total consumed quota'),
      icon: BarChart3,
      tone: 'paper' as const,
    },
    {
      label: t('API Requests'),
      value: (props.user?.request_count ?? 0).toLocaleString(),
      description: t('Total requests made'),
      icon: Activity,
      tone: 'paper' as const,
    },
    {
      label: t('Total Earned'),
      value: formatQuota(props.user?.aff_history_quota ?? 0),
      description: t('Referral rewards to date'),
      icon: Gift,
      tone: 'mint' as const,
    },
  ]

  return (
    <div className='grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,2fr)] lg:items-stretch'>
      <Ticket className='justify-between gap-4 px-7 py-5' notchY='64%'>
        <div className='flex items-center justify-between gap-3'>
          <span className='fxc-ticket-k'>{t('Current Balance')}</span>
          <span className='fxc-ticket-k opacity-60'>
            No.{props.user?.id ?? '—'}
          </span>
        </div>
        {props.loading ? (
          <Skeleton className='h-12 w-48 bg-black/10' />
        ) : (
          <div className='fxc-ticket-v'>
            {formatQuota(props.user?.quota ?? 0)}
          </div>
        )}
        <hr className='fxc-ticket-rule' />
        <div className='flex items-center justify-between gap-3 text-[13px]'>
          <span>{t('Remaining quota')}</span>
          <span className='font-mono text-xs opacity-70'>
            {props.user?.group ? String(props.user.group) : ''}
          </span>
        </div>
      </Ticket>

      <div className='fxc-stats'>
        {stats.map((item) => (
          <StatSticker
            key={item.label}
            label={item.label}
            value={item.value}
            desc={item.description}
            tone={item.tone}
            loading={props.loading}
            icon={<item.icon aria-hidden='true' />}
          />
        ))}
      </div>
    </div>
  )
}
