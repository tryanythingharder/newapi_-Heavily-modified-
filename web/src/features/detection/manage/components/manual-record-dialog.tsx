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
import dayjs from '@/lib/dayjs'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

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
import { Textarea } from '@/components/ui/textarea'

import { addDetectionRecord } from '../../api'
import type { DetectionStatus, DetectionTarget } from '../../types'

type ManualRecordDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  target: DetectionTarget | null
  onSaved: () => void
}

type RecordFormState = {
  status: DetectionStatus
  model: string
  elapsedSeconds: string
  checkedAt: string
  verdict: string
  images: string
}

const emptyRecordForm: RecordFormState = {
  status: 'pass',
  model: '',
  elapsedSeconds: '',
  checkedAt: '',
  verdict: '',
  images: '',
}

export function ManualRecordDialog({
  open,
  onOpenChange,
  target,
  onSaved,
}: ManualRecordDialogProps) {
  const { t } = useTranslation()
  const [form, setForm] = useState<RecordFormState>(emptyRecordForm)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (open) setForm(emptyRecordForm)
  }, [open])

  const handleSubmit = async () => {
    if (!target) return
    setSaving(true)
    try {
      const images = form.images
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
      await addDetectionRecord({
        target_id: target.id,
        status: form.status,
        model: form.model.trim(),
        elapsed_seconds: Number.parseFloat(form.elapsedSeconds) || 0,
        checked_at: form.checkedAt
          ? dayjs(form.checkedAt).format('YYYY-MM-DDTHH:mm:ssZ')
          : undefined,
        verdict: form.verdict.trim(),
        images,
      })
      toast.success(t('Record added'))
      onSaved()
      onOpenChange(false)
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : t('Failed to add the record')
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={
        target ? `${t('Add record manually')} · ${target.name}` : t('Add record manually')
      }
      contentClassName='sm:max-w-2xl'
      footer={
        <div className='flex justify-end gap-2'>
          <Button
            variant='outline'
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            {t('Cancel')}
          </Button>
          <Button onClick={handleSubmit} disabled={saving || !target}>
            {t('Add record')}
          </Button>
        </div>
      }
    >
      <div className='grid gap-3 sm:grid-cols-2'>
        <div className='space-y-1.5'>
          <Label>{t('Status')}</Label>
          <Select
            value={form.status}
            onValueChange={(value) =>
              setForm((prev) => ({
                ...prev,
                status: (value ?? 'pass') as DetectionStatus,
              }))
            }
          >
            <SelectTrigger className='w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value='pass'>{t('No degradation')}</SelectItem>
              <SelectItem value='degraded'>{t('Degraded')}</SelectItem>
              <SelectItem value='error'>{t('Request failed')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className='space-y-1.5'>
          <Label>{t('Returned model')}</Label>
          <Input
            value={form.model}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, model: event.target.value }))
            }
          />
        </div>
        <div className='space-y-1.5'>
          <Label>{t('Elapsed seconds')}</Label>
          <Input
            type='number'
            value={form.elapsedSeconds}
            onChange={(event) =>
              setForm((prev) => ({
                ...prev,
                elapsedSeconds: event.target.value,
              }))
            }
          />
        </div>
        <div className='space-y-1.5'>
          <Label>{t('Checked at')}</Label>
          <Input
            type='datetime-local'
            value={form.checkedAt}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, checkedAt: event.target.value }))
            }
          />
        </div>
        <div className='space-y-1.5 sm:col-span-2'>
          <Label>{t('Verdict summary')}</Label>
          <Textarea
            rows={3}
            value={form.verdict}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, verdict: event.target.value }))
            }
            placeholder={t('Markdown is supported.')}
          />
        </div>
        <div className='space-y-1.5 sm:col-span-2'>
          <Label>{t('Image URLs')}</Label>
          <Textarea
            rows={2}
            value={form.images}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, images: event.target.value }))
            }
            placeholder={'https://example.com/1.png\nhttps://example.com/2.png'}
          />
        </div>
      </div>
    </Dialog>
  )
}
