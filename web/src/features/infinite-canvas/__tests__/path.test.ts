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

import { canvasFramePath } from '../lib/canvas-frame-path'

describe('canvas frame path validation', () => {
  test('keeps canvas paths with search parameters and fragments', () => {
    expect(
      canvasFramePath('?canvasPath=%2Fcanvas%2F1%3Ftab%3Dimage%23node')
    ).toBe('/canvas/1?tab=image#node')
  })

  test('falls back to the canvas root when no path is provided', () => {
    expect(canvasFramePath('')).toBe('/canvas')
    expect(canvasFramePath('?canvasPath=')).toBe('/canvas')
  })

  test('rejects paths outside the canvas mount point', () => {
    expect(canvasFramePath('?canvasPath=%2Fconsole')).toBe('/canvas')
    expect(canvasFramePath('?canvasPath=%2Fcanvasx')).toBe('/canvas')
    expect(canvasFramePath('?canvasPath=%2F')).toBe('/canvas')
  })

  test('rejects absolute and protocol relative addresses', () => {
    expect(canvasFramePath('?canvasPath=https%3A%2F%2Fevil.example')).toBe(
      '/canvas'
    )
    expect(canvasFramePath('?canvasPath=%2F%2Fevil.example')).toBe('/canvas')
    expect(canvasFramePath('?canvasPath=%2F%5Cevil.example')).toBe('/canvas')
  })

  test('rejects control characters that browsers strip or reinterpret', () => {
    expect(canvasFramePath('?canvasPath=%2Fcanvas%2F1%09%2Fevil')).toBe(
      '/canvas'
    )
    expect(canvasFramePath('?canvasPath=%2Fcanvas%00')).toBe('/canvas')
  })

  test.each([
    '/canvas?view=recent#project',
    '/canvas/canvas/project-42?tab=image#node-1',
    '/canvas/canvas/%E9%A1%B9%E7%9B%AE?tab=image#node-1',
  ])('preserves the project location %s including its query and fragment', (path) => {
    expect(canvasFramePath(new URLSearchParams({ canvasPath: path }).toString())).toBe(path)
  })

  test.each([
    '/canvas/api',
    '/canvas/api/gateway/config',
    '/canvas/admin',
    '/canvas/admin/users',
    '/canvas/login?redirect=/canvas/canvas/42',
    '/canvas/register',
    '/canvas/%61pi/gateway/config',
    '/canvas/%61dmin/users',
    '/canvas/%6cogin',
    '/canvas/API/gateway/config',
    '/canvas//api/gateway/config',
    '/canvas/%2fapi/gateway/config',
    '/canvas/%252fapi/gateway/config',
    '/canvas/canvas/%252e%252e/api',
    '/canvas/canvas/../../api',
    '/canvas/canvas/%2e%2e/%2e%2e/api',
    '/canvas/%5c..%5capi',
    '/canvas/canvas/%00',
    '/canvas/canvas/%7f',
    '/canvas/canvas/%',
  ])('rejects restricted or ambiguously decoded location %s', (path) => {
    expect(canvasFramePath(new URLSearchParams({ canvasPath: path }).toString())).toBe('/canvas')
  })
})
