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
import { afterEach, describe, expect, it } from 'vitest'

import { useSidebarData } from '@/hooks/use-sidebar-data'
import { useTopNavLinks } from '@/hooks/use-top-nav-links'
import { getModuleAccessForGuard } from '@/lib/nav-modules'
import { STATUS_QUERY_KEY } from '@/lib/status-query'

afterEach(cleanup)

describe('creative navigation', () => {
  it.each([
    { canvas: true, image: true, modules: {}, entry: 'studio' },
    { canvas: true, image: false, modules: {}, entry: 'studio' },
    { canvas: false, image: true, modules: {}, entry: 'image' },
    {
      canvas: true,
      image: true,
      modules: { infiniteCanvas: false },
      entry: 'image',
    },
    {
      canvas: false,
      image: true,
      modules: { imagePlayground: false },
      entry: 'none',
    },
    { canvas: false, image: false, modules: {}, entry: 'none' },
  ])(
    'offers $entry for canvas=$canvas, image=$image, overrides=$modules',
    async ({ canvas, image, modules, entry }) => {
      const client = new QueryClient()
      client.setQueryData(STATUS_QUERY_KEY, {
        infinite_canvas_enabled: canvas,
        image_playground_enabled: image,
        HeaderNavModules: JSON.stringify({
          infiniteCanvas: { enabled: true, requireAuth: true },
          ...modules,
        }),
      })
      const { result } = renderHook(
        () => ({ top: useTopNavLinks(), side: useSidebarData() }),
        {
          wrapper: ({ children }) => (
            <QueryClientProvider client={client}>
              {children}
            </QueryClientProvider>
          ),
        }
      )
      const top = result.current.top.filter((link) =>
        ['/infinite-canvas', '/image-playground'].includes(link.href)
      )
      const side = result.current.side.navGroups
        .flatMap((group) => group.items)
        .filter((item) => item.url?.startsWith('/playground-'))
      if (entry === 'none') {
        expect(top).toEqual([])
        expect(side).toEqual([])
        return
      }
      const studio = entry === 'studio'
      const title = studio ? 'AI Studio' : 'Image Playground'
      expect(top).toEqual([
        {
          title,
          href: studio ? '/infinite-canvas' : '/image-playground',
          requiresAuth: studio,
        },
      ])
      expect(side).toMatchObject([
        { title, url: studio ? '/playground-canvas' : '/playground-image' },
      ])
      expect(
        (await getModuleAccessForGuard(client, 'imagePlayground')).enabled
      ).toBe(image)
      expect(
        (await getModuleAccessForGuard(client, 'infiniteCanvas')).enabled
      ).toBe(studio)
    }
  )

  it('opens AI Studio in a new tab when infinite_canvas_url is configured', () => {
    const client = new QueryClient()
    client.setQueryData(STATUS_QUERY_KEY, {
      infinite_canvas_enabled: true,
      infinite_canvas_url: 'https://studio.relaycat.best',
      HeaderNavModules: JSON.stringify({
        infiniteCanvas: { enabled: true, requireAuth: false },
      }),
    })
    const { result } = renderHook(
      () => ({ top: useTopNavLinks(), side: useSidebarData() }),
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      }
    )
    const topStudio = result.current.top.find(
      (link) => link.href === 'https://studio.relaycat.best'
    )
    const sideStudio = result.current.side.navGroups
      .flatMap((group) => group.items)
      .find((item) => item.url === 'https://studio.relaycat.best')

    expect(topStudio).toEqual({
      title: 'AI Studio',
      href: 'https://studio.relaycat.best',
      external: true,
    })
    expect(sideStudio).toMatchObject({
      title: 'AI Studio',
      url: 'https://studio.relaycat.best',
      external: true,
    })
  })
})
