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
import {
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { GroupBadge } from '@/components/group-badge'
import { StatusBadge } from '@/components/status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'

import { useDetectionTargetRecords } from '../../hooks/use-detection-target-records'
import { formatDetectionTime, getDetectionStatusMeta } from '../../lib'
import type { DetectionTarget } from '../../types'

const RUNNING_STALE_SECONDS = 15 * 60

export function isDetectionCheckRunning(target: DetectionTarget): boolean {
  const since = target.check_running_since ?? 0
  if (since <= 0) return false
  return Date.now() / 1000 - since < RUNNING_STALE_SECONDS
}

type TargetDetailPanelProps = {
  target: DetectionTarget
  onEdit: () => void
  onDelete: () => void
  onToggleEnabled: (enabled: boolean) => void
  onRunCheck: () => void
  onPull: () => void
  onAddRecord: () => void
  onDeleteRecord: (recordId: number) => void
  onToggleAutoRun: (enabled: boolean) => void
  onToggleAutoPull: (enabled: boolean) => void
  busy: boolean
  dataVersion: number
}

export function TargetDetailPanel({
  target,
  onEdit,
  onDelete,
  onToggleEnabled,
  onRunCheck,
  onPull,
  onAddRecord,
  onDeleteRecord,
  onToggleAutoRun,
  onToggleAutoPull,
  busy,
  dataVersion,
}: TargetDetailPanelProps) {
  const { t } = useTranslation()
  const [page, setPage] = useState(1)
  const recordsQuery = useDetectionTargetRecords(target.id, page)
  const records = recordsQuery.data?.data.items ?? []
  const total = recordsQuery.data?.data.total ?? 0
  const pageSize = recordsQuery.data?.data.page_size ?? 10
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const running = isDetectionCheckRunning(target)

  useEffect(() => {
    setPage(1)
  }, [target.id])

  useEffect(() => {
    if (dataVersion > 0) recordsQuery.refetch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataVersion])

  const builtin = target.check_mode === 'builtin'
  const external = Boolean(target.source_type)

  return (
    <section className='rounded-lg border bg-card/40'>
      <div className='flex flex-wrap items-start justify-between gap-3 border-b p-4'>
        <div className='min-w-0'>
          <div className='flex flex-wrap items-center gap-2'>
            <h2 className='truncate text-base font-semibold'>
              {target.name}
              {target.claim ? `【${target.claim}】` : ''}
            </h2>
            <GroupBadge group={target.group} copyable={false} />
            {builtin ? <Badge variant='secondary'>{t('Built-in check')}</Badge> : null}
            {external ? <Badge variant='outline'>{t('External source')}</Badge> : null}
            {!target.enabled ? (
              <Badge variant='outline'>{t('Disabled')}</Badge>
            ) : null}
          </div>
          {target.description ? (
            <p className='text-muted-foreground mt-1 text-xs'>
              {target.description}
            </p>
          ) : null}
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <div className='flex items-center gap-2 rounded-md border px-2.5 py-1.5'>
            <span className='text-muted-foreground text-xs'>{t('Enabled')}</span>
            <Switch
              checked={target.enabled}
              disabled={busy}
              onCheckedChange={onToggleEnabled}
            />
          </div>
          {builtin ? (
            <Button size='sm' onClick={onRunCheck} disabled={busy || running}>
              {running ? (
                <Loader2 className='size-4 animate-spin' />
              ) : (
                <Sparkles className='size-4' />
              )}
              {running ? t('Checking...') : t('Check now')}
            </Button>
          ) : null}
          {external ? (
            <Button
              size='sm'
              variant='outline'
              onClick={onPull}
              disabled={busy}
            >
              <RefreshCw className='size-4' />
              {t('Pull now')}
            </Button>
          ) : null}
          <Button size='sm' variant='outline' onClick={onEdit}>
            <Pencil className='size-4' />
            {t('Edit')}
          </Button>
          <Button
            size='sm'
            variant='outline'
            className='text-destructive'
            onClick={onDelete}
          >
            <Trash2 className='size-4' />
            {t('Delete')}
          </Button>
        </div>
      </div>

      <div className='grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-4'>
        {builtin ? (
          <>
            <ConfigItem label={t('Model')} value={target.check_model ?? ''} />
            <ConfigItem
              label={t('API token')}
              value={
                target.check_token_id ? `#${target.check_token_id}` : ''
              }
            />
            <ConfigToggle
              label={t('Auto run')}
              checked={Boolean(target.check_auto_run)}
              disabled={busy}
              onCheckedChange={onToggleAutoRun}
            />
          </>
        ) : null}
        {external ? (
          <>
            <ConfigItem label={t('External source type')} value={target.source_type} />
            <ConfigItem label={t('Source URL')} value={target.source_url} />
            <ConfigItem
              label={t('Last pull')}
              value={
                target.last_pull_at
                  ? formatDetectionTime(
                      new Date(target.last_pull_at * 1000).toISOString()
                    )
                  : t('Not pulled yet')
              }
            />
            <ConfigToggle
              label={t('Auto pull')}
              checked={target.auto_pull}
              disabled={busy}
              onCheckedChange={onToggleAutoPull}
            />
          </>
        ) : null}
      </div>

      <div className='flex items-center justify-between p-4 pb-2'>
        <div className='text-sm font-medium'>
          {t('Check records')}
          <span className='text-muted-foreground ml-2 text-xs tabular-nums'>
            {total}
          </span>
        </div>
        <Button size='sm' variant='outline' onClick={onAddRecord}>
          <Plus className='size-4' />
          {t('Add record')}
        </Button>
      </div>

      <div className='flex flex-col gap-2 px-4 pb-4'>
        {recordsQuery.isLoading ? (
          <div className='text-muted-foreground py-4 text-sm'>
            {t('Loading...')}
          </div>
        ) : records.length === 0 ? (
          <div className='text-muted-foreground py-4 text-sm'>
            {t('No records')}
          </div>
        ) : (
          records.map((record) => {
            const meta = getDetectionStatusMeta(record.status, t)
            return (
              <div
                key={record.id}
                className='flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-sm'
              >
                <span className='w-40 shrink-0 tabular-nums'>
                  {formatDetectionTime(record.checked_at)}
                </span>
                <StatusBadge
                  label={meta.label}
                  variant={meta.variant}
                  copyable={false}
                />
                <span className='text-muted-foreground min-w-0 flex-1 truncate'>
                  {record.model_name}
                  {record.verdict_text ? ` · ${record.verdict_text}` : ''}
                </span>
                <span className='text-muted-foreground text-xs tabular-nums'>
                  {record.elapsed_seconds}s
                </span>
                <Button
                  variant='ghost'
                  size='sm'
                  className='text-destructive'
                  onClick={() => onDeleteRecord(record.id)}
                >
                  {t('Delete')}
                </Button>
              </div>
            )
          })
        )}
        {totalPages > 1 ? (
          <div className='flex items-center justify-end gap-2 text-sm'>
            <Button
              variant='outline'
              size='sm'
              disabled={page <= 1 || recordsQuery.isFetching}
              onClick={() => setPage((prev) => Math.max(1, prev - 1))}
            >
              {t('Previous')}
            </Button>
            <span className='text-muted-foreground tabular-nums'>
              {page} / {totalPages}
            </span>
            <Button
              variant='outline'
              size='sm'
              disabled={page >= totalPages || recordsQuery.isFetching}
              onClick={() => setPage((prev) => prev + 1)}
            >
              {t('Next')}
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  )
}

function ConfigItem({ label, value }: { label: string; value: string }) {
  if (!value) return null
  return (
    <div className='rounded-md bg-muted/40 px-2.5 py-1.5'>
      <div className='text-muted-foreground text-xs'>{label}</div>
      <div className='truncate text-sm font-medium' title={value}>
        {value}
      </div>
    </div>
  )
}

function ConfigToggle({
  label,
  checked,
  disabled,
  onCheckedChange,
}: {
  label: string
  checked: boolean
  disabled: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className='flex items-center justify-between rounded-md bg-muted/40 px-2.5 py-1.5'>
      <span className='text-muted-foreground text-xs'>{label}</span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
    </div>
  )
}
