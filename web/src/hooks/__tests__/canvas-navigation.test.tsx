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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  parseHeaderNavModules as parseHeaderNavSettings,
  serializeHeaderNavModules,
} from '@/features/system-settings/maintenance/config'
import { useSidebarData } from '@/hooks/use-sidebar-data'
import { useTopNavLinks } from '@/hooks/use-top-nav-links'
import { externalLinkProps } from '@/lib/external-link'
import { resolveCanvasUrl } from '@/lib/nav-modules'
import { STATUS_QUERY_KEY } from '@/lib/status-query'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

function renderNav(status: Record<string, unknown>) {
  const client = new QueryClient()
  client.setQueryData(STATUS_QUERY_KEY, status)
  const { result } = renderHook(
    () => ({ top: useTopNavLinks(), side: useSidebarData() }),
    {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    }
  )
  const side = result.current.side.navGroups.flatMap((group) => group.items)
  return { top: result.current.top, side }
}

const LEGACY_STUDIO_PATHS = ['/infinite-canvas', '/playground-canvas']

describe('canvas navigation', () => {
  it.each([
    { name: 'no HeaderNavModules', modules: undefined },
    { name: 'canvas without url', modules: { canvas: { enabled: true } } },
    {
      name: 'canvas switched off',
      modules: {
        canvas: { enabled: false, url: 'https://canvas.example.com' },
      },
    },
    {
      name: 'non-http url',
      modules: { canvas: { enabled: true, url: 'javascript:alert(1)' } },
    },
    {
      name: 'legacy studio switch',
      modules: { infiniteCanvas: { enabled: true, requireAuth: false } },
    },
  ])('hides the entry for $name', ({ modules }) => {
    const { top, side } = renderNav({
      infinite_canvas_enabled: true,
      HeaderNavModules: modules ? JSON.stringify(modules) : undefined,
    })
    const titles = [
      ...top.map((link) => link.title),
      ...side.map((item) => item.title),
    ]
    expect(titles).not.toContain('Canvas')
    expect(titles).not.toContain('AI Studio')
    const hrefs = [
      ...top.map((link) => link.href),
      ...side.map((item) => item.url),
    ]
    for (const path of LEGACY_STUDIO_PATHS) expect(hrefs).not.toContain(path)
  })

  it('links the header and sidebar to the configured canvas site in the same tab', () => {
    const { top, side } = renderNav({
      HeaderNavModules: JSON.stringify({
        canvas: { enabled: true, url: ' https://canvas.example.com ' },
      }),
    })
    const link = top.find((item) => item.title === 'Canvas')
    expect(link).toEqual({
      title: 'Canvas',
      href: 'https://canvas.example.com/',
      external: true,
      sameTab: true,
    })
    expect(externalLinkProps(link ?? {})).toEqual({ rel: 'noopener' })
    expect(side.find((item) => item.title === 'Canvas')).toMatchObject({
      url: 'https://canvas.example.com/',
      external: true,
    })
  })

  it('falls back to the build-time PUBLIC_CANVAS_URL', () => {
    vi.stubEnv('PUBLIC_CANVAS_URL', 'https://build.example.com/app')
    const { top } = renderNav({})
    expect(top.find((item) => item.title === 'Canvas')?.href).toBe(
      'https://build.example.com/app'
    )
  })

  it('prefers the admin setting over the build-time url', () => {
    expect(
      resolveCanvasUrl(
        { enabled: true, url: 'https://admin.example.com' },
        'https://build.example.com'
      )
    ).toBe('https://admin.example.com/')
    expect(
      resolveCanvasUrl({ enabled: false, url: '' }, 'https://build.example.com')
    ).toBe('')
  })

  it('keeps other external links in a new tab', () => {
    expect(externalLinkProps({})).toEqual({
      target: '_blank',
      rel: 'noopener noreferrer',
    })
  })

  it.each([
    { image: true, shown: true },
    { image: false, shown: false },
  ])(
    'offers the image playground only when its upstream is on (image=$image)',
    ({ image, shown }) => {
      const { top, side } = renderNav({
        image_playground_enabled: image,
        HeaderNavModules: JSON.stringify({
          canvas: { enabled: true, url: 'https://canvas.example.com' },
        }),
      })
      expect(top.some((link) => link.href === '/image-playground')).toBe(shown)
      expect(side.some((item) => item.url === '/playground-image')).toBe(shown)
    }
  )

  it('stores the canvas address in HeaderNavModules and drops the retired studio switch', () => {
    const settings = parseHeaderNavSettings(
      JSON.stringify({
        infiniteCanvas: { enabled: true, requireAuth: true },
        canvas: { enabled: true, url: ' https://canvas.example.com ' },
      })
    )
    expect(settings.canvas).toEqual({
      enabled: true,
      url: 'https://canvas.example.com',
    })
    const saved = JSON.parse(serializeHeaderNavModules(settings))
    expect(saved.canvas).toEqual({
      enabled: true,
      url: 'https://canvas.example.com',
    })
    expect(saved).not.toHaveProperty('infiniteCanvas')
    expect(parseHeaderNavSettings(undefined).canvas).toEqual({
      enabled: true,
      url: '',
    })
  })
})
