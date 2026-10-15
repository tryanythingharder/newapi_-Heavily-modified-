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
import { z } from 'zod'

import type { CanvasStorage, StorageProvider } from './api'

export const storageFormSchema = z.object({
  type: z.enum(['s3', 'webdav']),
  name: z.string().trim(),
  endpoint: z.string().trim().min(1),
  region: z.string().trim(),
  bucket: z.string().trim(),
  accessKeyId: z.string().trim(),
  secretAccessKey: z.string(),
  publicBaseUrl: z.string().trim(),
  pathPrefix: z.string().trim(),
  username: z.string().trim(),
  password: z.string(),
  allowUserProvider: z.boolean(),
  allowUserGlobalProvider: z.boolean(),
  autoSyncAllAssets: z.boolean(),
  capacityCheckEnabled: z.boolean(),
  capacityCheckCron: z.string().trim().min(1),
  capacityLimitBytes: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})

export type StorageFormValues = z.infer<typeof storageFormSchema>

export function providerIndex(storage: CanvasStorage, type: 's3' | 'webdav') {
  const enabled = storage.providers.findIndex(
    (provider) => provider.type === type && provider.enabled
  )
  return enabled >= 0
    ? enabled
    : storage.providers.findIndex((provider) => provider.type === type)
}

export function formValues(storage: CanvasStorage, type: 's3' | 'webdav'): StorageFormValues {
  const index = providerIndex(storage, type)
  const provider = storage.providers[index]
  return {
    type,
    name: provider?.name ?? '',
    endpoint: provider?.endpoint ?? '',
    region: provider?.region ?? 'auto',
    bucket: provider?.bucket ?? '',
    accessKeyId: provider?.accessKeyId ?? '',
    // The server returns redacted secrets. Never store them in form defaults.
    secretAccessKey: '',
    publicBaseUrl: provider?.publicBaseUrl ?? '',
    pathPrefix: provider?.pathPrefix ?? 'canvas',
    username: provider?.username ?? '',
    password: '',
    allowUserProvider: storage.allowUserProvider,
    allowUserGlobalProvider: storage.allowUserGlobalProvider,
    autoSyncAllAssets: storage.autoSyncAllAssets,
    capacityCheckEnabled: storage.capacityCheck?.enabled === true,
    capacityCheckCron: storage.capacityCheck?.cron || '0 */6 * * *',
    capacityLimitBytes: storage.capacityLimitBytes || 9 * 1024 ** 3,
  }
}

export function storageForSave(storage: CanvasStorage, values: StorageFormValues): CanvasStorage {
  const index = providerIndex(storage, values.type)
  const existing = storage.providers[index]
  const provider: StorageProvider = {
    id: existing?.id ?? '',
    name: values.name,
    type: values.type,
    endpoint: values.endpoint,
    region: values.type === 's3' ? values.region : '',
    bucket: values.type === 's3' ? values.bucket : '',
    accessKeyId: values.type === 's3' ? values.accessKeyId : '',
    secretAccessKey: values.type === 's3' ? values.secretAccessKey : '',
    publicBaseUrl: values.type === 's3' ? values.publicBaseUrl : '',
    pathPrefix: values.pathPrefix,
    username: values.type === 'webdav' ? values.username : '',
    password: values.type === 'webdav' ? values.password : '',
    weight: existing?.weight ?? 1,
    enabled: true,
  }
  const providers = storage.providers.map((item, position) => ({
    ...item,
    // Keep other providers and their IDs; only one backend type is active.
    enabled: position === index,
  }))
  if (index < 0) providers.push(provider)
  else providers[index] = { ...providers[index], ...provider }
  return {
    ...storage,
    allowUserProvider: values.allowUserProvider,
    allowUserGlobalProvider: values.allowUserGlobalProvider,
    autoSyncAllAssets: values.autoSyncAllAssets,
    providers,
    capacityCheck: {
      enabled: values.capacityCheckEnabled,
      cron: values.capacityCheckCron,
    },
    capacityLimitBytes: values.capacityLimitBytes,
  }
}
