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
import { api } from '@/lib/api'

import type {
  DetectionOverview,
  DetectionRecordsPage,
  DetectionTagRecordInput,
  DetectionTargetInput,
  DetectionTokenOption,
} from './types'

type ApiEnvelope<T> = {
  success: boolean
  message?: string
  data: T
}

export function detectionReportUrl(recordId: number): string {
  return `/api/detection/record/${recordId}/report`
}

export async function getDetectionTokens(): Promise<
  ApiEnvelope<{ items: DetectionTokenOption[] }>
> {
  const res = await api.get('/api/token/', { params: { p: 0, page_size: 100 } })
  return res.data
}

export async function getDetectionGroups(): Promise<
  ApiEnvelope<string[]>
> {
  const res = await api.get('/api/group')
  return res.data
}

export async function getDetectionOverview(): Promise<
  ApiEnvelope<DetectionOverview>
> {
  const res = await api.get('/api/detection/targets')
  return res.data
}

export async function getDetectionRecords(
  targetId: number,
  page: number,
  pageSize: number
): Promise<ApiEnvelope<DetectionRecordsPage>> {
  const res = await api.get(`/api/detection/target/${targetId}/records`, {
    params: { p: page, page_size: pageSize },
  })
  return res.data
}

export async function getAllDetectionRecords(
  targetId: number | undefined,
  page: number,
  pageSize: number
): Promise<ApiEnvelope<DetectionRecordsPage>> {
  const res = await api.get('/api/detection/records', {
    params: { target_id: targetId, p: page, page_size: pageSize },
  })
  return res.data
}

export async function createDetectionTarget(
  input: DetectionTargetInput
): Promise<ApiEnvelope<unknown>> {
  const res = await api.post('/api/detection/target', input)
  return res.data
}

export async function updateDetectionTarget(
  input: DetectionTargetInput
): Promise<ApiEnvelope<unknown>> {
  const res = await api.put('/api/detection/target', input)
  return res.data
}

export async function deleteDetectionTarget(id: number): Promise<void> {
  await api.delete(`/api/detection/target/${id}`)
}

export async function addDetectionRecord(
  input: DetectionTagRecordInput
): Promise<ApiEnvelope<unknown>> {
  const res = await api.post('/api/detection/record', input)
  return res.data
}

export async function deleteDetectionRecord(id: number): Promise<void> {
  await api.delete(`/api/detection/record/${id}`)
}

export async function pullDetectionTarget(
  id: number
): Promise<ApiEnvelope<{ added: number; updated: number }>> {
  const res = await api.post(`/api/detection/target/${id}/pull`)
  return res.data
}

export async function startDetectionCheck(
  id: number
): Promise<ApiEnvelope<{ started: boolean }>> {
  const res = await api.post(`/api/detection/target/${id}/check`)
  return res.data
}

export async function resetDetectionPushSecret(): Promise<
  ApiEnvelope<{ push_secret: string }>
> {
  const res = await api.post('/api/detection/secret/reset')
  return res.data
}
