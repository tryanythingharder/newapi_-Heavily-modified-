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
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { GroupBadge } from '@/components/group-badge'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'

import { RecordDetail } from './record-detail'
import { useDetectionRecords } from '../hooks/use-detection-records'
import { formatDetectionTime, getDetectionStatusMeta } from '../lib'
import type { DetectionTargetWithLatest } from '../types'

type TargetPanelProps = {
  target: DetectionTargetWithLatest
}

export function TargetPanel({ target }: TargetPanelProps) {
  const { t } = useTranslation()
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const recordsQuery = useDetectionRecords(target.id, page)
  const records = recordsQuery.data?.data.items ?? []
  const total = recordsQuery.data?.data.total ?? 0
  const pageSize = recordsQuery.data?.data.page_size ?? 20

  useEffect(() => {
    setPage(1)
    setSelectedId(target.latest_record?.id ?? null)
  }, [target.id, target.latest_record])

  useEffect(() => {
    if (records.length === 0) return
    if (
      selectedId === null ||
      !records.some((record) => record.id === selectedId)
    ) {
      setSelectedId(records[0].id)
    }
  }, [records, selectedId])

  const selected =
    records.find((record) => record.id === selectedId) ?? records[0] ?? null
  const hasMore = page * pageSize < total

  return (
    <section className='flex min-h-0 flex-col rounded-lg border bg-card/40'>
      <div className='flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2.5'>
        <h2 className='truncate text-base font-semibold'>
          {target.name}
          {target.claim ? `【${target.claim}】` : ''}
        </h2>
        <GroupBadge group={target.group} copyable={false} />
        {target.description ? (
          <span className='text-muted-foreground min-w-0 flex-1 truncate text-xs'>
            {target.description}
          </span>
        ) : null}
      </div>

      <div className='grid min-h-0 flex-1 gap-0 md:grid-cols-[260px_1fr]'>
        <div className='flex min-h-0 flex-col border-b p-2 md:border-r md:border-b-0'>
          <ScrollArea className='h-[320px] md:h-full'>
            <div className='flex flex-col gap-1.5 pr-1'>
              {recordsQuery.isLoading && page === 1 ? (
                <div className='text-muted-foreground p-3 text-sm'>
                  {t('Loading...')}
                </div>
              ) : records.length === 0 ? (
                <div className='text-muted-foreground p-3 text-sm'>
                  {t('No records')}
                </div>
              ) : (
                records.map((record) => {
                  const meta = getDetectionStatusMeta(record.status, t)
                  const active = selected?.id === record.id
                  return (
                    <button
                      key={record.id}
                      type='button'
                      onClick={() => setSelectedId(record.id)}
                      className={cn(
                        'rounded-md border px-2.5 py-1.5 text-left transition-colors',
                        active
                          ? 'border-primary/50 bg-primary/5'
                          : 'border-transparent hover:bg-muted/50'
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
              )}
              {hasMore ? (
                <Button
                  variant='outline'
                  size='sm'
                  disabled={recordsQuery.isFetching}
                  onClick={() => setPage((prev) => prev + 1)}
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
