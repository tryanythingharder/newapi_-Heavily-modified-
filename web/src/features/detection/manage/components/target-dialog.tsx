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

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

import {
  createDetectionTarget,
  getDetectionGroups,
  getDetectionTokens,
  updateDetectionTarget,
} from '../../api'
import type { DetectionTarget, DetectionTokenOption } from '../../types'

type TargetDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: DetectionTarget | null
  onSaved: () => void
}

type TargetFormState = {
  name: string
  group: string
  claim: string
  description: string
  sort: string
  enabled: boolean
  sourceType: string
  sourceUrl: string
  sourceImageBaseUrl: string
  autoPull: boolean
  checkMode: string
  checkTokenId: string
  checkModel: string
  checkPrompt: string
  checkAutoRun: boolean
}

const emptyForm: TargetFormState = {
  name: '',
  group: 'default',
  claim: '',
  description: '',
  sort: '0',
  enabled: true,
  sourceType: '',
  sourceUrl: '',
  sourceImageBaseUrl: '',
  autoPull: false,
  checkMode: '',
  checkTokenId: '',
  checkModel: '',
  checkPrompt: '',
  checkAutoRun: false,
}

export function TargetDialog({
  open,
  onOpenChange,
  target,
  onSaved,
}: TargetDialogProps) {
  const { t } = useTranslation()
  const [form, setForm] = useState<TargetFormState>(emptyForm)
  const [groups, setGroups] = useState<string[]>(['default'])
  const [tokens, setTokens] = useState<DetectionTokenOption[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setError('')
    if (target) {
      setForm({
        name: target.name,
        group: target.group || 'default',
        claim: target.claim,
        description: target.description,
        sort: String(target.sort ?? 0),
        enabled: target.enabled,
        sourceType: target.source_type,
        sourceUrl: target.source_url,
        sourceImageBaseUrl: target.source_image_base_url,
        autoPull: target.auto_pull,
        checkMode: target.check_mode ?? '',
        checkTokenId: target.check_token_id
          ? String(target.check_token_id)
          : '',
        checkModel: target.check_model ?? '',
        checkPrompt: target.check_prompt ?? '',
        checkAutoRun: target.check_auto_run ?? false,
      })
    } else {
      setForm(emptyForm)
    }
    getDetectionGroups()
      .then((res) => {
        const list = res.data
        if (Array.isArray(list) && list.length > 0) setGroups(list)
      })
      .catch(() => undefined)
    getDetectionTokens()
      .then((res) => {
        const items = res.data?.items
        if (Array.isArray(items)) setTokens(items)
      })
      .catch(() => undefined)
  }, [open, target])

  const setField = <K extends keyof TargetFormState>(
    key: K,
    value: TargetFormState[K]
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const builtinEnabled = form.checkMode === 'builtin'

  const handleSubmit = async () => {
    setSaving(true)
    setError('')
    try {
      const payload = {
        id: target?.id,
        name: form.name.trim(),
        group: form.group,
        claim: form.claim.trim(),
        description: form.description.trim(),
        sort: Number.parseInt(form.sort, 10) || 0,
        enabled: form.enabled,
        source_type: form.sourceType,
        source_url: form.sourceUrl.trim(),
        source_image_base_url: form.sourceImageBaseUrl.trim(),
        auto_pull: form.autoPull,
        check_mode: form.checkMode,
        check_token_id: Number.parseInt(form.checkTokenId, 10) || 0,
        check_model: form.checkModel.trim(),
        check_prompt: form.checkPrompt.trim(),
        check_auto_run: form.checkAutoRun,
      }
      if (target) {
        await updateDetectionTarget(payload)
      } else {
        await createDetectionTarget(payload)
      }
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('Failed to save the target')
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={target ? t('Edit check target') : t('New check target')}
      description={t(
        'The target name is the series title shown on the public page; the group decides where the result is displayed.'
      )}
      contentClassName='sm:max-w-3xl'
      footer={
        <div className='flex justify-end gap-2'>
          <Button
            variant='outline'
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            {t('Cancel')}
          </Button>
          <Button onClick={handleSubmit} disabled={saving || !form.name.trim()}>
            {t('Save')}
          </Button>
        </div>
      }
    >
      <div className='grid gap-3 sm:grid-cols-2'>
        <div className='space-y-1.5'>
          <Label>{t('Name')}</Label>
          <Input
            value={form.name}
            onChange={(event) => setField('name', event.target.value)}
            placeholder='ChatGPT-Pro'
          />
        </div>
        <div className='space-y-1.5'>
          <Label>{t('User Group')}</Label>
          <Select
            value={form.group}
            onValueChange={(value) => setField('group', value ?? 'default')}
          >
            <SelectTrigger className='w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {groups.map((group) => (
                <SelectItem key={group} value={group}>
                  {group}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-1.5'>
          <Label>{t('Claim')}</Label>
          <Input
            value={form.claim}
            onChange={(event) => setField('claim', event.target.value)}
            placeholder={t('No degradation - full strength channel')}
          />
        </div>
        <div className='space-y-1.5'>
          <Label>{t('Sort order')}</Label>
          <Input
            type='number'
            value={form.sort}
            onChange={(event) => setField('sort', event.target.value)}
          />
        </div>
        <div className='space-y-1.5 sm:col-span-2'>
          <Label>{t('Description')}</Label>
          <Input
            value={form.description}
            onChange={(event) => setField('description', event.target.value)}
          />
        </div>
        <div className='flex items-center justify-between rounded-md border px-3 py-2 sm:col-span-2'>
          <Label htmlFor='target-enabled'>{t('Enabled')}</Label>
          <Switch
            id='target-enabled'
            checked={form.enabled}
            onCheckedChange={(checked) => setField('enabled', checked)}
          />
        </div>
      </div>

      <div className='rounded-md border p-3'>
        <div className='mb-1 text-sm font-medium'>{t('External source')}</div>
        <p className='text-muted-foreground mb-3 text-xs'>
          {t('Pull results from another site periodically.')}
        </p>
        <div className='grid gap-3 sm:grid-cols-2'>
          <div className='space-y-1.5'>
            <Label>{t('External source type')}</Label>
            <Select
              value={form.sourceType || 'none'}
              onValueChange={(value) => {
                const nextType = !value || value === 'none' ? '' : value
                setField('sourceType', nextType)
                if (nextType === 'aiccxx_history_v1' && !form.sourceUrl.trim()) {
                  setField(
                    'sourceUrl',
                    'https://aiccxx.cn/downgrade-check-full/history.json'
                  )
                }
              }}
            >
              <SelectTrigger className='w-full'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value='none'>{t('No external source')}</SelectItem>
                <SelectItem value='aiccxx_history_v1'>
                  aiccxx history.json
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className='flex items-center justify-between rounded-md border px-3 py-2'>
            <div>
              <Label htmlFor='target-auto-pull'>{t('Auto pull')}</Label>
              <p className='text-muted-foreground text-xs'>
                {t('Pull the source periodically by the system scheduler.')}
              </p>
            </div>
            <Switch
              id='target-auto-pull'
              checked={form.autoPull}
              disabled={!form.sourceType}
              onCheckedChange={(checked) => setField('autoPull', checked)}
            />
          </div>
          {form.sourceType ? (
            <>
              <div className='space-y-1.5 sm:col-span-2'>
                <Label>{t('Source URL')}</Label>
                <Input
                  value={form.sourceUrl}
                  onChange={(event) => setField('sourceUrl', event.target.value)}
                  placeholder='https://aiccxx.cn/downgrade-check-full/history.json'
                />
              </div>
              <div className='space-y-1.5 sm:col-span-2'>
                <Label>{t('Image base URL')}</Label>
                <Input
                  value={form.sourceImageBaseUrl}
                  onChange={(event) =>
                    setField('sourceImageBaseUrl', event.target.value)
                  }
                  placeholder='https://aiccxx.cn/downgrade-check-full/'
                />
                <p className='text-muted-foreground text-xs'>
                  {t('Leave empty to derive from the source URL directory.')}
                </p>
              </div>
            </>
          ) : null}
        </div>
      </div>

      <div className='rounded-md border p-3'>
        <div className='mb-1 text-sm font-medium'>{t('Built-in check')}</div>
        <p className='text-muted-foreground mb-3 text-xs'>
          {t(
            'Ask a model from your own relay (token group) to generate an animated SVG page, then judge its structure.'
          )}
        </p>
        <div className='flex items-center justify-between rounded-md border px-3 py-2'>
          <div>
            <Label htmlFor='target-builtin'>{t('Enable built-in check')}</Label>
            <p className='text-muted-foreground text-xs'>
              {t('Results are recorded like an external source.')}
            </p>
          </div>
          <Switch
            id='target-builtin'
            checked={builtinEnabled}
            onCheckedChange={(checked) =>
              setField('checkMode', checked ? 'builtin' : '')
            }
          />
        </div>
        {builtinEnabled ? (
          <div className='mt-3 grid gap-3 sm:grid-cols-2'>
            <div className='space-y-1.5'>
              <Label>{t('API token')}</Label>
              <Select
                value={form.checkTokenId || ''}
                onValueChange={(value) => setField('checkTokenId', value ?? '')}
              >
                <SelectTrigger className='w-full'>
                  <SelectValue placeholder={t('Select a token')} />
                </SelectTrigger>
                <SelectContent>
                  {tokens.map((token) => (
                    <SelectItem key={token.id} value={String(token.id)}>
                      {token.name || `#${token.id}`}
                      {token.group ? ` (${token.group})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className='space-y-1.5'>
              <Label>{t('Model')}</Label>
              <Input
                value={form.checkModel}
                onChange={(event) => setField('checkModel', event.target.value)}
                placeholder='gpt-6-astra'
              />
            </div>
            <div className='flex items-center justify-between rounded-md border px-3 py-2 sm:col-span-2'>
              <div>
                <Label htmlFor='target-check-auto'>{t('Auto run')}</Label>
                <p className='text-muted-foreground text-xs'>
                  {t('Run the check periodically by the system scheduler.')}
                </p>
              </div>
              <Switch
                id='target-check-auto'
                checked={form.checkAutoRun}
                onCheckedChange={(checked) => setField('checkAutoRun', checked)}
              />
            </div>
            <div className='space-y-1.5 sm:col-span-2'>
              <Label>{t('Custom prompt')}</Label>
              <Textarea
                rows={3}
                value={form.checkPrompt}
                onChange={(event) => setField('checkPrompt', event.target.value)}
                placeholder={t('Leave empty to use the built-in pelican prompt.')}
              />
            </div>
          </div>
        ) : null}
      </div>
      {error ? <p className='text-destructive text-sm'>{error}</p> : null}
    </Dialog>
  )
}
