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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { StatusBadge } from '@/components/status-badge'
import { Markdown } from '@/components/ui/markdown'

import { detectionReportUrl } from '../api'
import {
  buildRecordMarkdown,
  formatDetectionTime,
  getDetectionStatusMeta,
  getRecordErrorText,
  getRecordEvaluatorModel,
  getRecordHtmlUrl,
  getRecordImages,
} from '../lib'
import { ReportFrame } from './report-frame'
import type { DetectionRecord } from '../types'

export function RecordDetail({ record }: { record: DetectionRecord | null }) {
  const { t } = useTranslation()
  const [previewImage, setPreviewImage] = useState<string | null>(null)
  if (!record) {
    return (
      <div className='text-muted-foreground flex h-full items-center justify-center p-8 text-sm'>
        {t('No records')}
      </div>
    )
  }
  const meta = getDetectionStatusMeta(record.status, t)
  const errorText = getRecordErrorText(record)
  const evaluator = getRecordEvaluatorModel(record)
  const images = getRecordImages(record)
  // 内置检测自产报告与外站报告统一走本站报告路由：代理抓取、去外站外壳脚本并注入高度上报
  const hasReport = Boolean(record.has_report) || getRecordHtmlUrl(record) !== ''
  const reportSrc = hasReport ? detectionReportUrl(record.id) : ''
  const markdown = buildRecordMarkdown(record, t)

  return (
    <div className='flex flex-col gap-3 p-3 sm:p-4'>
      <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
        <StatusBadge label={meta.label} variant={meta.variant} copyable={false} />
        <span className='text-muted-foreground text-xs tabular-nums'>
          {t('Elapsed')}: {record.elapsed_seconds}s
        </span>
        <span className='text-muted-foreground text-xs tabular-nums'>
          {t('Checked at')}: {formatDetectionTime(record.checked_at)}
        </span>
        {record.model_name ? (
          <span className='text-muted-foreground truncate text-xs'>
            {t('Returned model')}: {record.model_name}
          </span>
        ) : null}
        {evaluator ? (
          <span className='text-muted-foreground truncate text-xs'>
            {t('Evaluator model')}: {evaluator}
          </span>
        ) : null}
      </div>

      {markdown ? (
        <div className='rounded-md border p-3'>
          <Markdown
            breaks
            className='text-sm [&_h1]:mt-0 [&_h1]:mb-2 [&_h1]:text-xl [&_h2]:mt-0 [&_h2]:mb-2 [&_h2]:text-lg [&_h3]:mt-0 [&_h3]:mb-1.5 [&_h3]:text-base'
          >
            {markdown}
          </Markdown>
        </div>
      ) : null}

      {errorText ? (
        <div className='text-destructive rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm break-all'>
          {errorText}
        </div>
      ) : null}

      {images.length > 0 ? (
        <div className='grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4'>
          {images.map((image, index) => (
            <button
              key={`${image}-${index}`}
              type='button'
              className='hover:border-primary/50 overflow-hidden rounded-md border'
              onClick={() => setPreviewImage(image)}
            >
              <img
                src={image}
                alt={`${index + 1}/${images.length}`}
                className='aspect-[4/3] w-full object-cover'
                loading='lazy'
              />
              <div className='text-muted-foreground py-0.5 text-center text-xs'>
                {index + 1} / {images.length}
              </div>
            </button>
          ))}
        </div>
      ) : null}

      {reportSrc ? (
        <div className='flex flex-col gap-2'>
          <div className='text-sm font-medium'>{t('Interactive preview')}</div>
          <ReportFrame src={reportSrc} title={t('Interactive preview')} />
        </div>
      ) : null}

      <Dialog
        open={previewImage !== null}
        onOpenChange={(next) => {
          if (!next) setPreviewImage(null)
        }}
        title={t('Image preview')}
        contentClassName='sm:max-w-4xl'
      >
        {previewImage ? (
          <img
            src={previewImage}
            alt={t('Image preview')}
            className='max-h-[70vh] w-full rounded-md object-contain'
            loading='lazy'
          />
        ) : null}
      </Dialog>
    </div>
  )
}
