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
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { GroupBadge } from '@/components/group-badge'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'

import { useDetectionRecords } from '../hooks/use-detection-records'
import { formatDetectionTime, getDetectionStatusMeta } from '../lib'
import type { DetectionTargetWithLatest } from '../types'
import { RecordDetail } from './record-detail'

type TargetPanelProps = {
  target: DetectionTargetWithLatest
}

export function TargetPanel({ target }: TargetPanelProps) {
  const { t } = useTranslation()
  const [panelState, setPanelState] = useState<{
    targetId: number
    page: number
    selectedId: number | null
  }>({
    targetId: target.id,
    page: 1,
    selectedId: target.latest_record?.id ?? null,
  })
  const page = panelState.targetId === target.id ? panelState.page : 1
  const selectedId =
    panelState.targetId === target.id
      ? panelState.selectedId
      : (target.latest_record?.id ?? null)

  const recordsQuery = useDetectionRecords(target.id, page)
  const records = recordsQuery.data?.data.items ?? []
  const total = recordsQuery.data?.data.total ?? 0
  const pageSize = recordsQuery.data?.data.page_size ?? 20

  const selected =
    records.find((record) => record.id === selectedId) ?? records[0] ?? null
  const hasMore = page * pageSize < total

  let recordsBody: ReactNode
  if (recordsQuery.isLoading && page === 1) {
    recordsBody = (
      <div className='text-muted-foreground p-3 text-sm'>{t('Loading...')}</div>
    )
  } else if (records.length === 0) {
    recordsBody = (
      <div className='text-muted-foreground p-3 text-sm'>{t('No records')}</div>
    )
  } else {
    recordsBody = records.map((record) => {
      const meta = getDetectionStatusMeta(record.status, t)
      const active = selected?.id === record.id
      return (
        <button
          key={record.id}
          type='button'
          onClick={() =>
            setPanelState({
              targetId: target.id,
              page,
              selectedId: record.id,
            })
          }
          className={cn(
            'cursor-pointer rounded-xl border-2 px-2.5 py-2 text-left transition-all',
            active
              ? 'border-[#0a0a0a] bg-white shadow-[2px_2px_0_#ff4f1f] dark:border-[#ff4f1f] dark:bg-[#ff4f1f]/12 dark:shadow-none'
              : 'border-transparent bg-white/55 hover:border-black/20 hover:bg-white dark:bg-white/[0.03] dark:hover:border-white/20'
          )}
        >
          <div className='flex items-center justify-between gap-2'>
            <span className='text-sm font-medium tabular-nums'>
              {formatDetectionTime(record.checked_at)}
            </span>
            <span className='text-muted-foreground shrink-0 text-xs tabular-nums'>
              {record.elapsed_seconds}s
            </span>
          </div>
          <div className='mt-1 flex items-center gap-1.5'>
            <StatusBadge
              label={meta.label}
              variant={meta.variant}
              size='sm'
              copyable={false}
            />
            <span className='text-muted-foreground truncate text-xs'>
              {record.model_name}
            </span>
          </div>
        </button>
      )
    })
  }

  return (
    <section className='flex min-h-0 flex-col overflow-hidden rounded-2xl border-2 border-[#0a0a0a] bg-[#faf7f0] shadow-[4px_4px_0_#0a0a0a] dark:border-white/15 dark:bg-[#1c1c1a] dark:shadow-none'>
      <div className='flex shrink-0 flex-wrap items-center gap-2.5 border-b-2 border-[#0a0a0a] bg-[#141413] px-4 py-3 text-[#f4f1ea] dark:border-white/15'>
        <h2 className='truncate text-base font-bold tracking-tight text-[#f4f1ea]'>
          {target.name}
          {target.claim ? `【${target.claim}】` : ''}
        </h2>
        <GroupBadge group={target.group} copyable={false} />
        {target.description ? (
          <span className='min-w-0 flex-1 truncate text-xs text-[#f4f1ea]/70'>
            {target.description}
          </span>
        ) : null}
      </div>

      <div className='grid min-h-0 flex-1 gap-0 md:grid-cols-[260px_1fr]'>
        <div className='flex min-h-0 flex-col border-b border-black/10 bg-[#f4f0e6] p-2.5 md:border-r md:border-b-0 dark:border-white/10 dark:bg-[#161614]'>
          <ScrollArea className='h-[320px] md:h-full'>
            <div className='flex flex-col gap-1.5 pr-1'>
              {recordsBody}
              {hasMore ? (
                <Button
                  variant='outline'
                  size='sm'
                  disabled={recordsQuery.isFetching}
                  onClick={() =>
                    setPanelState({
                      targetId: target.id,
                      page: page + 1,
                      selectedId,
                    })
                  }
                >
                  {recordsQuery.isFetching ? t('Loading...') : t('Load more')}
                </Button>
              ) : null}
            </div>
          </ScrollArea>
        </div>

        <div className='min-h-0'>
          <ScrollArea className='h-[520px] md:h-full'>
            <RecordDetail record={selected} />
          </ScrollArea>
        </div>
      </div>
    </section>
  )
}
