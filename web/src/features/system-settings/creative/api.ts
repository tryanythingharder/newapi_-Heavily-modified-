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
import { requireServerSuccess } from '@/lib/server-error-message'

export type StorageProvider = {
  id: string
  name: string
  type: 's3' | 'webdav'
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  publicBaseUrl: string
  pathPrefix: string
  username: string
  password: string
  weight: number
  enabled: boolean
}

export type CanvasStorage = {
  mode: string
  allowUserProvider: boolean
  allowUserGlobalProvider: boolean
  autoSyncAllAssets: boolean
  providers: StorageProvider[]
  roundRobinCursor: number
  capacityCheck: { enabled: boolean | null; cron: string }
  capacityLimitBytes: number
}

type ServerResponse<T> = { success: boolean; message?: string; data: T }

export async function getCanvasStorage() {
  const response = await api.get<ServerResponse<{ available: boolean; storage: CanvasStorage }>>(
    '/api/infinite_canvas/storage'
  )
  return requireServerSuccess(response.data).data
}

export async function saveCanvasStorage(storage: CanvasStorage) {
  const response = await api.put<ServerResponse<CanvasStorage>>(
    '/api/infinite_canvas/storage',
    { storage }
  )
  return requireServerSuccess(response.data).data
}

export type StorageCapacity = {
  bytes: number
  limitBytes: number
  overLimit: boolean
  checkedAt: string
  providerName: string
}

export async function measureCanvasStorage(index: number) {
  const response = await api.post<ServerResponse<StorageCapacity>>(
    '/api/infinite_canvas/storage/measure',
    { index }
  )
  return requireServerSuccess(response.data).data
}
