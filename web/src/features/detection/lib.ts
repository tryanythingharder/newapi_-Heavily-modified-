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
import dayjs from '@/lib/dayjs'
import type { StatusVariant } from '@/components/status-badge'
import type { TFunction } from 'i18next'

import type { DetectionRecord, DetectionStatus, DetectionTag } from './types'

export function getDetectionStatusMeta(
  status: DetectionStatus | string | null | undefined,
  t: (key: string) => string
): { label: string; variant: StatusVariant } {
  switch (status) {
    case 'pass':
      return { label: t('No degradation'), variant: 'green' }
    case 'degraded':
      return { label: t('Degraded'), variant: 'red' }
    case 'error':
      return { label: t('Request failed'), variant: 'grey' }
    default:
      return { label: t('No records'), variant: 'neutral' }
  }
}

export function formatDetectionTime(value: string | null | undefined): string {
  if (!value) return '-'
  const parsed = dayjs(value)
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm:ss') : '-'
}

export function getRecordTags(record: DetectionRecord): DetectionTag[] {
  const detail = record.detail
  if (!detail || typeof detail !== 'object') return []
  const tags = (detail as Record<string, unknown>).tags
  if (!Array.isArray(tags)) return []
  return tags.filter(
    (tag): tag is DetectionTag =>
      !!tag &&
      typeof tag === 'object' &&
      typeof (tag as DetectionTag).name === 'string'
  )
}

export function getRecordDetailStrings(
  record: DetectionRecord
): Array<{ label: string; value: string }> {
  const detail = record.detail
  if (!detail || typeof detail !== 'object') return []
  const entries: Array<{ label: string; value: string }> = []
  const observations = (detail as Record<string, unknown>).observations
  if (observations && typeof observations === 'object') {
    Object.entries(observations as Record<string, unknown>).forEach(
      ([key, value]) => {
        if (typeof value === 'string' && value.trim() !== '') {
          entries.push({ label: key, value })
        }
      }
    )
  }
  return entries
}

export function getRecordErrorText(record: DetectionRecord): string {
  const detail = record.detail
  if (!detail || typeof detail !== 'object') return ''
  const error = (detail as Record<string, unknown>).error
  return typeof error === 'string' ? error : ''
}

export function getRecordEvaluatorModel(record: DetectionRecord): string {
  const detail = record.detail
  if (!detail || typeof detail !== 'object') return ''
  const evaluator = (detail as Record<string, unknown>).evaluator_model
  return typeof evaluator === 'string' ? evaluator : ''
}

export function getRecordHtmlUrl(record: DetectionRecord): string {
  const detail = record.detail
  if (!detail || typeof detail !== 'object') return ''
  const value = (detail as Record<string, unknown>).html_url
  return typeof value === 'string' ? value : ''
}

/**
 * 把一条检测记录合成 Markdown 报告：
 * 「画面判定：通过」标题 + 判定摘要 + 逐项判定（含观察说明）。
 * 判定摘要本身已是 Markdown 标题时不再重复补标题。
 */
export function buildRecordMarkdown(
  record: DetectionRecord,
  t: TFunction
): string {
  const meta = getDetectionStatusMeta(record.status, t)
  const verdict = (record.verdict_text || '').trim()
  const tags = getRecordTags(record)
  const observations = getRecordDetailStrings(record)

  const lines: string[] = []
  if (!/^#{1,6}\s/.test(verdict)) {
    lines.push(`## ${t('Verdict: {{verdict}}', { verdict: meta.label })}`)
  }
  if (verdict) {
    lines.push(verdict)
  }

  const observationByLabel = new Map(
    observations.map((item) => [item.label, item.value])
  )
  const listedLabels = new Set<string>()
  if (tags.length > 0) {
    if (lines.length > 0) lines.push('')
    tags.forEach((tag) => {
      listedLabels.add(tag.name)
      const observation = observationByLabel.get(tag.name)
      const result = tag.ok ? t('Pass') : t('Fail')
      lines.push(
        `- **${tag.name}**: ${result}${observation ? ` — ${observation}` : ''}`
      )
    })
  }
  observations.forEach((item) => {
    if (listedLabels.has(item.label)) return
    lines.push(`- **${item.label}**: ${item.value}`)
  })

  return lines.join('\n')
}

export function getRecordImages(record: DetectionRecord): string[] {
  return Array.isArray(record.images) ? record.images : []
}
