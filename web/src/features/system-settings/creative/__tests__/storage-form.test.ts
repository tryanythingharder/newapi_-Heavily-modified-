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
import { describe, expect, test } from 'vitest'

import type { CanvasStorage, StorageProvider } from '../api'
import { formValues, providerIndex, storageFormSchema, storageForSave } from '../storage-form'

const s3Provider: StorageProvider = {
  id: 'p-s3',
  name: 'bucket-a',
  type: 's3',
  endpoint: 'https://s3.example.com',
  region: 'auto',
  bucket: 'canvas',
  accessKeyId: 'key-id',
  secretAccessKey: '',
  publicBaseUrl: '',
  pathPrefix: 'canvas',
  username: '',
  password: '',
  weight: 1,
  enabled: true,
}

const webdavProvider: StorageProvider = {
  ...s3Provider,
  id: 'p-dav',
  name: 'dav',
  type: 'webdav',
  endpoint: 'https://dav.example.com',
  bucket: '',
  accessKeyId: '',
  enabled: false,
}

function makeStorage(providers: StorageProvider[]): CanvasStorage {
  return {
    mode: 'local_indexeddb',
    allowUserProvider: false,
    allowUserGlobalProvider: false,
    autoSyncAllAssets: false,
    providers,
    roundRobinCursor: 0,
    capacityCheck: { enabled: false, cron: '0 */6 * * *' },
    capacityLimitBytes: 9 * 1024 ** 3,
  }
}

describe('formValues', () => {
  test('never prefills secrets from a redacted response', () => {
    const values = formValues(makeStorage([s3Provider]), 's3')
    expect(values.secretAccessKey).toBe('')
    expect(values.password).toBe('')
  })

  test('prefers the enabled provider of the requested type', () => {
    const storage = makeStorage([
      { ...webdavProvider, enabled: false },
      { ...s3Provider, enabled: true },
    ])
    expect(providerIndex(storage, 's3')).toBe(1)
  })
})

describe('storageForSave', () => {
  test('preserves providers of the other type and their ids', () => {
    const storage = makeStorage([s3Provider, webdavProvider])
    const values = {
      ...formValues(storage, 's3'),
      name: 'bucket-a',
      bucket: 'canvas-2',
    }

    const payload = storageForSave(storage, values)

    const webdav = payload.providers.find((provider) => provider.type === 'webdav')
    expect(webdav?.id).toBe('p-dav')
    expect(webdav?.enabled).toBe(false)
    const s3 = payload.providers.find((provider) => provider.type === 's3')
    expect(s3?.id).toBe('p-s3')
    expect(s3?.bucket).toBe('canvas-2')
    expect(s3?.enabled).toBe(true)
  })

  test('leaves the secret blank so the server keeps the stored value', () => {
    const storage = makeStorage([s3Provider])
    const payload = storageForSave(storage, { ...formValues(storage, 's3'), secretAccessKey: '' })
    expect(payload.providers[0].secretAccessKey).toBe('')
  })

  test('appends a provider when the type has none yet', () => {
    const storage = makeStorage([s3Provider])
    const payload = storageForSave(storage, {
      ...formValues(storage, 'webdav'),
      name: 'dav',
      endpoint: 'https://dav.example.com',
    })
    expect(payload.providers).toHaveLength(2)
    const added = payload.providers.at(-1)
    expect(added?.type).toBe('webdav')
    expect(added?.enabled).toBe(true)
    expect(payload.providers[0].enabled).toBe(false)
  })

  test('clears s3-only fields when saving a webdav provider', () => {
    const storage = makeStorage([s3Provider])
    const payload = storageForSave(storage, {
      ...formValues(storage, 'webdav'),
      name: 'dav',
      endpoint: 'https://dav.example.com',
      username: 'user',
      password: 'pass',
      bucket: 'should-be-dropped',
      accessKeyId: 'should-be-dropped',
    })
    const added = payload.providers.at(-1)
    expect(added?.bucket).toBe('')
    expect(added?.accessKeyId).toBe('')
    expect(added?.username).toBe('user')
    expect(added?.password).toBe('pass')
  })
})

describe('storageFormSchema', () => {
  const valid = {
    type: 's3' as const,
    name: 'bucket',
    endpoint: 'https://s3.example.com',
    region: 'auto',
    bucket: 'canvas',
    accessKeyId: 'id',
    secretAccessKey: '',
    publicBaseUrl: '',
    pathPrefix: 'canvas',
    username: '',
    password: '',
    allowUserProvider: true,
    allowUserGlobalProvider: true,
    autoSyncAllAssets: false,
    capacityCheckEnabled: true,
    capacityCheckCron: '0 */6 * * *',
    capacityLimitBytes: 1024,
  }

  test('accepts a complete s3 form', () => {
    expect(storageFormSchema.safeParse(valid).success).toBe(true)
  })

  test('requires an endpoint', () => {
    expect(storageFormSchema.safeParse({ ...valid, endpoint: '' }).success).toBe(false)
  })

  test('rejects a non-positive capacity limit', () => {
    expect(storageFormSchema.safeParse({ ...valid, capacityLimitBytes: 0 }).success).toBe(false)
  })
})
