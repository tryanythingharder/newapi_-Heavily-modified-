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
import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Info, Loader2, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { GroupBadge } from '@/components/group-badge'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { StatusBadge } from '@/components/status-badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'
import { cn } from '@/lib/utils'

import {
  deleteDetectionRecord,
  deleteDetectionTarget,
  pullDetectionTarget,
  resetDetectionPushSecret,
  startDetectionCheck,
  updateDetectionTarget,
} from '../api'
import { useDetectionOverview } from '../hooks/use-detection-overview'
import { formatDetectionTime, getDetectionStatusMeta } from '../lib'
import type { DetectionTarget, DetectionTargetWithLatest } from '../types'
import { ManualRecordDialog } from './components/manual-record-dialog'
import {
  TargetDetailPanel,
  isDetectionCheckRunning,
} from './components/target-detail-panel'
import { TargetDialog } from './components/target-dialog'
import { useUpdateOption } from '@/features/system-settings/hooks/use-update-option'
import {
  getOptionValue,
  useSystemOptions,
} from '@/features/system-settings/hooks/use-system-options'

const DETECTION_SETTINGS_DEFAULTS = {
  'detection_setting.enabled': false,
  'detection_setting.page_notice': '',
  'detection_setting.max_records_per_target': 200,
  'detection_setting.pull_interval_minutes': 10,
}

function toTargetPayload(target: DetectionTarget) {
  return {
    id: target.id,
    name: target.name,
    group: target.group,
    claim: target.claim,
    description: target.description,
    sort: target.sort,
    enabled: target.enabled,
    source_type: target.source_type,
    source_url: target.source_url,
    source_image_base_url: target.source_image_base_url,
    auto_pull: target.auto_pull,
    check_mode: target.check_mode ?? '',
    check_token_id: target.check_token_id ?? 0,
    check_model: target.check_model ?? '',
    check_prompt: target.check_prompt ?? '',
    check_auto_run: target.check_auto_run ?? false,
  }
}

export function DetectionManage() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { auth } = useAuthStore()
  const isSuperAdmin = auth?.user?.role === ROLE.SUPER_ADMIN

  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [targetDialogOpen, setTargetDialogOpen] = useState(false)
  const [editingTarget, setEditingTarget] = useState<DetectionTarget | null>(null)
  const [recordDialogOpen, setRecordDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<DetectionTarget | null>(null)
  const [deleteRecordId, setDeleteRecordId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [dataVersion, setDataVersion] = useState(0)

  const overviewQuery = useDetectionOverview({ refetchInterval: 5000 })
  const targets = useMemo(
    () => overviewQuery.data?.data.targets ?? [],
    [overviewQuery.data]
  )
  const anyRunning = targets.some(isDetectionCheckRunning)
  const selected =
    targets.find((item) => item.id === selectedId) ?? targets[0] ?? null

  const refresh = () => {
    setDataVersion((prev) => prev + 1)
    queryClient.invalidateQueries({ queryKey: ['detection-overview'] })
    queryClient.invalidateQueries({ queryKey: ['detection-admin-records'] })
    queryClient.invalidateQueries({ queryKey: ['detection-records'] })
  }

  const runTargetAction = async (
    action: () => Promise<unknown>,
    errorMessage: string
  ) => {
    setBusy(true)
    try {
      await action()
      refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : errorMessage)
    } finally {
      setBusy(false)
    }
  }

  const updateTarget = (target: DetectionTarget, patch: Partial<DetectionTarget>) =>
    runTargetAction(
      () => updateDetectionTarget(toTargetPayload({ ...target, ...patch })),
      t('Failed to save the target')
    )

  const handleRunCheck = () =>
    selected &&
    runTargetAction(async () => {
      await startDetectionCheck(selected.id)
      toast.success(t('Check started'))
    }, t('Failed to start the check'))

  const handlePull = () =>
    selected &&
    runTargetAction(async () => {
      const res = await pullDetectionTarget(selected.id)
      toast.success(
        t('Pulled {{added}} records, updated {{updated}}', {
          added: res.data.added,
          updated: res.data.updated,
        })
      )
    }, t('Failed to pull the source'))

  const handleDeleteTarget = () =>
    deleteTarget &&
    runTargetAction(async () => {
      await deleteDetectionTarget(deleteTarget.id)
      toast.success(t('Target deleted'))
      setDeleteTarget(null)
      setSelectedId(null)
    }, t('Failed to delete the target'))

  const handleDeleteRecord = () =>
    deleteRecordId !== null &&
    runTargetAction(async () => {
      await deleteDetectionRecord(deleteRecordId)
      toast.success(t('Record deleted'))
      setDeleteRecordId(null)
    }, t('Failed to delete the record'))

  const stats = useMemo(() => {
    const enabled = targets.filter((item) => item.enabled).length
    const running = targets.filter(isDetectionCheckRunning).length
    const latest = targets
      .map((item) => item.latest_record?.checked_at)
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1)
    return { total: targets.length, enabled, running, latest }
  }, [targets])

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        <div>
          <h1 className='text-lg font-semibold'>
            {t('Degradation Check Admin')}
          </h1>
          <p className='text-muted-foreground text-sm'>
            {t(
              'Publish degradation check results per user group; users see them on the public page.'
            )}
          </p>
        </div>
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button
          onClick={() => {
            setEditingTarget(null)
            setTargetDialogOpen(true)
          }}
        >
          <Plus className='size-4' />
          {t('New check target')}
        </Button>
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='space-y-4'>
          {overviewQuery.data?.data.enabled === false ? (
            <Alert>
              <Info className='size-4' />
              <AlertTitle>{t('Detection check is disabled')}</AlertTitle>
              <AlertDescription>
                {t(
                  'Enable the switch above to publish the page and the navigation entry.'
                )}
              </AlertDescription>
            </Alert>
          ) : null}

          {isSuperAdmin ? <DetectionSettingsCard /> : null}

          {overviewQuery.isLoading ? (
            <LoadingState message={t('Loading...')} />
          ) : overviewQuery.isError ? (
            <ErrorState
              title={t('Failed to load detection results')}
              onRetry={() => overviewQuery.refetch()}
            />
          ) : targets.length === 0 ? (
            <EmptyState
              title={t('No degradation check targets')}
              description={t(
                'Create a target, then push records from your script or pull from an external source.'
              )}
            />
          ) : (
            <>
              <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
                <StatCard label={t('Total targets')} value={String(stats.total)} />
                <StatCard label={t('Enabled')} value={String(stats.enabled)} />
                <StatCard
                  label={t('Checking now')}
                  value={String(stats.running)}
                  highlight={stats.running > 0}
                />
                <StatCard
                  label={t('Last check')}
                  value={formatDetectionTime(stats.latest)}
                />
              </div>

              <div className='grid items-start gap-4 lg:grid-cols-[320px_1fr]'>
                <nav
                  aria-label={t('Check targets')}
                  className='rounded-lg border bg-card/40 p-2 lg:sticky lg:top-20 lg:max-h-[calc(100vh-140px)] lg:overflow-auto'
                >
                  <div className='text-muted-foreground px-2 py-1.5 text-xs font-medium'>
                    {t('Check targets')}
                  </div>
                  <div className='flex flex-col gap-1'>
                    {targets.map((target) => (
                      <TargetListItem
                        key={target.id}
                        target={target}
                        active={target.id === selected?.id}
                        onSelect={() => setSelectedId(target.id)}
                      />
                    ))}
                  </div>
                </nav>

                {selected ? (
                  <TargetDetailPanel
                    target={selected}
                    busy={busy}
                    dataVersion={dataVersion}
                    onEdit={() => {
                      setEditingTarget(selected)
                      setTargetDialogOpen(true)
                    }}
                    onDelete={() => setDeleteTarget(selected)}
                    onToggleEnabled={(enabled) =>
                      updateTarget(selected, { enabled })
                    }
                    onToggleAutoRun={(checkAutoRun) =>
                      updateTarget(selected, { check_auto_run: checkAutoRun })
                    }
                    onToggleAutoPull={(autoPull) =>
                      updateTarget(selected, { auto_pull: autoPull })
                    }
                    onRunCheck={handleRunCheck}
                    onPull={handlePull}
                    onAddRecord={() => setRecordDialogOpen(true)}
                    onDeleteRecord={(recordId) => setDeleteRecordId(recordId)}
                  />
                ) : null}
              </div>

              {anyRunning ? (
                <p className='text-muted-foreground flex items-center gap-2 text-xs'>
                  <Loader2 className='size-3 animate-spin' />
                  {t('A built-in check is running; the list refreshes every few seconds.')}
                </p>
              ) : null}
            </>
          )}
        </div>

        <TargetDialog
          open={targetDialogOpen}
          onOpenChange={setTargetDialogOpen}
          target={editingTarget}
          onSaved={refresh}
        />
        <ManualRecordDialog
          open={recordDialogOpen}
          onOpenChange={setRecordDialogOpen}
          target={selected}
          onSaved={refresh}
        />
        <ConfirmDialog
          open={deleteTarget !== null}
          onOpenChange={(next) => {
            if (!next) setDeleteTarget(null)
          }}
          title={t('Delete check target')}
          desc={t(
            'The target and all of its check records will be permanently deleted.'
          )}
          destructive
          handleConfirm={handleDeleteTarget}
        />
        <ConfirmDialog
          open={deleteRecordId !== null}
          onOpenChange={(next) => {
            if (!next) setDeleteRecordId(null)
          }}
          title={t('Delete record')}
          desc={t('This check record will be permanently deleted.')}
          destructive
          handleConfirm={handleDeleteRecord}
        />
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

function StatCard({
  label,
  value,
  highlight,
}: {
  label: string
  value: string
  highlight?: boolean
}) {
  return (
    <Card>
      <CardContent className='px-4 py-3'>
        <div className='text-muted-foreground text-xs'>{label}</div>
        <div
          className={cn(
            'mt-1 truncate text-lg font-semibold tabular-nums',
            highlight && 'text-primary'
          )}
          title={value}
        >
          {value}
        </div>
      </CardContent>
    </Card>
  )
}

function TargetListItem({
  target,
  active,
  onSelect,
}: {
  target: DetectionTargetWithLatest
  active: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation()
  const meta = getDetectionStatusMeta(target.latest_record?.status, t)
  const running = isDetectionCheckRunning(target)

  return (
    <button
      type='button'
      onClick={onSelect}
      className={cn(
        'rounded-md border px-2.5 py-2 text-left transition-colors',
        active
          ? 'border-primary/50 bg-primary/5'
          : 'border-transparent hover:bg-muted/50',
        !target.enabled && 'opacity-60'
      )}
    >
      <div className='flex items-center justify-between gap-2'>
        <span className='truncate text-sm font-medium'>{target.name}</span>
        {running ? (
          <Loader2 className='text-primary size-3.5 shrink-0 animate-spin' />
        ) : (
          <StatusBadge
            label={meta.label}
            variant={meta.variant}
            size='sm'
            copyable={false}
          />
        )}
      </div>
      <div className='text-muted-foreground mt-0.5 flex items-center gap-1.5 text-xs'>
        <GroupBadge group={target.group} size='sm' copyable={false} />
        {target.check_mode === 'builtin' ? (
          <Badge variant='secondary'>{t('Built-in')}</Badge>
        ) : null}
        {target.source_type ? (
          <Badge variant='outline'>{t('External')}</Badge>
        ) : null}
      </div>
    </button>
  )
}

function DetectionSettingsCard() {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const systemOptions = useSystemOptions()
  const options = getOptionValue(
    systemOptions.data?.data,
    DETECTION_SETTINGS_DEFAULTS
  )
  const [notice, setNotice] = useState<string | null>(null)
  const [maxRecords, setMaxRecords] = useState<string | null>(null)
  const [pullInterval, setPullInterval] = useState<string | null>(null)
  const [pushSecret, setPushSecret] = useState('')
  const [resetting, setResetting] = useState(false)

  const enabled = options['detection_setting.enabled']
  const effectiveNotice = notice ?? options['detection_setting.page_notice']
  const effectiveMaxRecords =
    maxRecords ?? String(options['detection_setting.max_records_per_target'])
  const effectivePullInterval =
    pullInterval ??
    String(options['detection_setting.pull_interval_minutes'])

  const save = async (key: string, value: string | number | boolean) => {
    try {
      await updateOption.mutateAsync({ key, value: String(value) })
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Failed to save settings')
      )
    }
  }

  const handleResetSecret = async () => {
    setResetting(true)
    try {
      const res = await resetDetectionPushSecret()
      setPushSecret(res.data.push_secret)
      toast.success(t('Push secret regenerated'))
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Failed to reset the push secret')
      )
    } finally {
      setResetting(false)
    }
  }

  const settingsDirty = useMemo(
    () => notice !== null || maxRecords !== null || pullInterval !== null,
    [notice, maxRecords, pullInterval]
  )

  const handleSaveSettings = async () => {
    if (notice !== null) {
      await save('detection_setting.page_notice', notice)
    }
    if (maxRecords !== null) {
      await save(
        'detection_setting.max_records_per_target',
        Number.parseInt(maxRecords, 10) || 200
      )
    }
    if (pullInterval !== null) {
      await save(
        'detection_setting.pull_interval_minutes',
        Number.parseInt(pullInterval, 10) || 10
      )
    }
    toast.success(t('Settings saved'))
    setNotice(null)
    setMaxRecords(null)
    setPullInterval(null)
  }

  return (
    <Card>
      <CardHeader className='pb-2'>
        <CardTitle className='text-base'>{t('Detection settings')}</CardTitle>
      </CardHeader>
      <CardContent className='space-y-4'>
        <div className='flex items-center justify-between rounded-md border px-3 py-2'>
          <div>
            <Label htmlFor='detection-enabled'>{t('Enabled')}</Label>
            <p className='text-muted-foreground text-xs'>
              {t(
                'When disabled, the public page and the push API stop serving data.'
              )}
            </p>
          </div>
          <Switch
            id='detection-enabled'
            checked={enabled}
            onCheckedChange={(checked) =>
              save('detection_setting.enabled', checked).then(() =>
                toast.success(t('Settings saved'))
              )
            }
          />
        </div>

        <div className='grid gap-3 sm:grid-cols-3'>
          <div className='space-y-1.5'>
            <Label>{t('Page notice')}</Label>
            <Input
              value={effectiveNotice}
              onChange={(event) => setNotice(event.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label>{t('Max records per target')}</Label>
            <Input
              type='number'
              value={effectiveMaxRecords}
              onChange={(event) => setMaxRecords(event.target.value)}
            />
          </div>
          <div className='space-y-1.5'>
            <Label>{t('Check interval (minutes)')}</Label>
            <Input
              type='number'
              value={effectivePullInterval}
              onChange={(event) => setPullInterval(event.target.value)}
            />
          </div>
        </div>

        <div className='flex justify-end'>
          <Button
            onClick={handleSaveSettings}
            disabled={!settingsDirty || updateOption.isPending}
          >
            {t('Save settings')}
          </Button>
        </div>

        <div className='rounded-md border p-3'>
          <div className='mb-2 text-sm font-medium'>{t('Push API')}</div>
          <p className='text-muted-foreground mb-2 text-xs'>
            {t(
              'POST detection results to /api/detection/push with the header Authorization: Bearer <push secret>.'
            )}
          </p>
          <div className='flex flex-wrap items-center gap-2'>
            <Button
              variant='outline'
              size='sm'
              onClick={handleResetSecret}
              disabled={resetting}
            >
              {t('Regenerate push secret')}
            </Button>
            {pushSecret ? (
              <div className='flex items-center gap-1 rounded-md bg-muted/50 px-2 py-1'>
                <code className='max-w-80 truncate text-xs'>{pushSecret}</code>
                <CopyButton value={pushSecret} size='sm' />
              </div>
            ) : (
              <span className='text-muted-foreground text-xs'>
                {t('The secret is shown only right after it is regenerated.')}
              </span>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
