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
export type DetectionStatus = 'pass' | 'degraded' | 'error'

export type DetectionTag = {
  name: string
  ok: boolean
}

export type DetectionRecord = {
  id: number
  target_id: number
  status: DetectionStatus
  model_name: string
  elapsed_seconds: number
  checked_at: string
  verdict_text: string
  images: string[] | null
  detail: Record<string, unknown> | null
  source: string
  source_id: string
  created_time: number
  has_report?: boolean
}

export type DetectionTarget = {
  id: number
  name: string
  group: string
  claim: string
  description: string
  sort: number
  enabled: boolean
  source_type: string
  source_url: string
  source_image_base_url: string
  auto_pull: boolean
  last_pull_at: number
  check_mode?: string
  check_token_id?: number
  check_model?: string
  check_prompt?: string
  check_auto_run?: boolean
  check_running_since?: number
}

export type DetectionTokenOption = {
  id: number
  name: string
  group: string
  key: string
  status: number
}

export type DetectionTargetWithLatest = DetectionTarget & {
  latest_record?: DetectionRecord
}

export type DetectionOverview = {
  notice: string
  enabled: boolean
  targets: DetectionTargetWithLatest[]
}

export type DetectionRecordsPage = {
  page: number
  page_size: number
  total: number
  items: DetectionRecord[]
}

export type DetectionTagRecordInput = {
  target_id?: number
  target_name?: string
  status: DetectionStatus
  model?: string
  elapsed_seconds?: number
  checked_at?: string
  verdict?: string
  images?: string[]
  source_id?: string
  detail?: Record<string, unknown>
}

export type DetectionTargetInput = {
  id?: number
  name: string
  group: string
  claim: string
  description: string
  sort: number
  enabled: boolean
  source_type: string
  source_url: string
  source_image_base_url: string
  auto_pull: boolean
  check_mode: string
  check_token_id: number
  check_model: string
  check_prompt: string
  check_auto_run: boolean
}

export type DetectionReportRef = {
  recordId: number
  reportUrl: string
  externalUrl: string
}
