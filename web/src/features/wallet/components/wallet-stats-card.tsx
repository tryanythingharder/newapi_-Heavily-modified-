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

import { Skeleton } from '@/components/ui/skeleton'
import { formatQuota } from '@/lib/format'

import type { UserWalletData } from '../types'

interface WalletStatsCardProps {
  user: UserWalletData | null
  loading?: boolean
}

/* 余额带：墨底 hero + 三张统计卡（杂志版式，全部真实数据） */
export function WalletStatsCard(props: WalletStatsCardProps) {
  const { t } = useTranslation()
  if (props.loading) {
    return (
      <div className='mg-stats' style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className='mg-stat'>
            <Skeleton className='h-3 w-24' />
            <Skeleton className='mt-3 h-8 w-28' />
            <Skeleton className='mt-2 h-3 w-32' />
          </div>
        ))}
      </div>
    )
  }

  const stats: {
    label: string
    value: string
    description: string
    icon: typeof Activity
  }[] = [
    {
      label: t('Total Usage'),
      value: formatQuota(props.user?.used_quota ?? 0),
      description: t('Total consumed quota'),
      icon: BarChart3,
    },
    {
      label: t('API Requests'),
      value: (props.user?.request_count ?? 0).toLocaleString(),
      description: t('Total requests made'),
      icon: Activity,
    },
    {
      label: t('Total Earned'),
      value: formatQuota(props.user?.aff_history_quota ?? 0),
      description: t('Pending'),
      icon: Gift,
    },
  ]

  return (
    <div className='mg-stats' style={{ gridTemplateColumns: '1.35fr 1fr 1fr 1fr' }}>
      {/* 墨底余额 hero */}
      <div className='mg-hero'>
        <div aria-hidden className='mg-hero-bg'>
          ¥
        </div>
        <span className='mg-stat-label'>
          {t('Current Balance')} — CASH BALANCE
        </span>
        <div className='mg-stat-val'>
          <span className='mg-red'>¥ </span>
          {formatQuota(props.user?.quota ?? 0)}
        </div>
        <span className='mg-stat-delta'>{t('Remaining quota')}</span>
      </div>

      {stats.map((item, index) => (
        <div key={item.label} className='mg-stat'>
          <item.icon aria-hidden className='mg-stat-corner size-5' />
          <span className='mg-stat-label'>
            <span className='mg-idx'>{String.fromCharCode(65 + index)}</span>
            {item.label}
          </span>
          <div className='mg-stat-val'>{item.value}</div>
          <span className='mg-stat-delta'>{item.description}</span>
        </div>
      ))}
    </div>
  )
}
