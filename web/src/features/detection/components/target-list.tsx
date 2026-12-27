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
import { useTranslation } from 'react-i18next'

import { GroupBadge } from '@/components/group-badge'
import { StatusBadge } from '@/components/status-badge'
import { cn } from '@/lib/utils'

import { formatDetectionTime, getDetectionStatusMeta } from '../lib'
import type { DetectionTargetWithLatest } from '../types'

type TargetListProps = {
  targets: DetectionTargetWithLatest[]
  selectedId: number | null
  onSelect: (target: DetectionTargetWithLatest) => void
}

export function TargetList({ targets, selectedId, onSelect }: TargetListProps) {
  const { t } = useTranslation()

  return (
    <nav
      aria-label={t('Check targets')}
      className={cn(
        'flex min-h-0 flex-col rounded-2xl border-2 border-[#0a0a0a] bg-[#faf7f0] p-2.5 shadow-[4px_4px_0_#0a0a0a] dark:border-white/15 dark:bg-[#1c1c1a] dark:shadow-none',
        // 移动端限高，桌面端占满父级高度并内部滚动
        'max-h-[45vh] overflow-y-auto lg:max-h-none'
      )}
    >
      <div className='shrink-0 border-b border-black/10 px-2 py-1.5 font-mono text-[11px] font-bold tracking-wider text-neutral-500 uppercase dark:border-white/10 dark:text-neutral-400'>
        {t('Check targets')}
      </div>
      <div className='mt-2 flex min-h-0 flex-col gap-1.5'>
        {targets.map((target) => {
          const meta = getDetectionStatusMeta(target.latest_record?.status, t)
          const active = target.id === selectedId
          return (
            <button
              key={target.id}
              type='button'
              onClick={() => onSelect(target)}
              className={cn(
                'cursor-pointer rounded-xl border-2 px-3 py-2 text-left transition-all',
                active
                  ? 'border-[#0a0a0a] bg-[#fff4ee] shadow-[3px_3px_0_#ff4f1f] dark:border-[#ff4f1f] dark:bg-[#ff4f1f]/12 dark:shadow-none'
                  : 'border-black/10 bg-white/80 hover:border-[#0a0a0a]/45 hover:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-white/25',
                !target.enabled && 'opacity-60'
              )}
            >
              <div className='flex items-center justify-between gap-2'>
                <span className='truncate text-sm font-medium'>
                  {target.name}
                </span>
                <StatusBadge
                  label={meta.label}
                  variant={meta.variant}
                  size='sm'
                  copyable={false}
                />
              </div>
              <div className='mt-1 flex items-center gap-1.5'>
                <GroupBadge group={target.group} size='sm' copyable={false} />
                <span className='text-muted-foreground truncate text-xs'>
                  {target.claim ||
                    formatDetectionTime(target.latest_record?.checked_at)}
                </span>
              </div>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
