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
        'flex min-h-0 flex-col rounded-lg border bg-card/40 p-2',
        // 移动端限高，桌面端占满父级高度并内部滚动
        'max-h-[45vh] overflow-y-auto lg:max-h-none'
      )}
    >
      <div className='text-muted-foreground shrink-0 px-2 py-1.5 text-xs font-medium'>
        {t('Check targets')}
      </div>
      <div className='flex min-h-0 flex-col gap-1'>
        {targets.map((target) => {
          const meta = getDetectionStatusMeta(target.latest_record?.status, t)
          const active = target.id === selectedId
          return (
            <button
              key={target.id}
              type='button'
              onClick={() => onSelect(target)}
              className={cn(
                'rounded-md border px-2.5 py-1.5 text-left transition-colors',
                active
                  ? 'border-primary/50 bg-primary/5'
                  : 'border-transparent hover:bg-muted/50',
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
                  {target.claim || formatDetectionTime(target.latest_record?.checked_at)}
                </span>
              </div>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
