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
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Button } from '@/components/ui/button'
import { ThemeProvider, useTheme } from '@/context/theme-provider'
import { useAuthStore, type AuthBundle } from '@/stores/auth-store'

import { InfiniteCanvasFrame } from '../infinite-canvas-frame'

const projectPath = '/canvas/canvas/project-42?tab=image#node-1'
const projectSearch = new URLSearchParams({ canvasPath: projectPath }).toString()
const bundle: AuthBundle = {
  access_token: 'test-access-token',
  token_type: 'Bearer',
  access_expires_at: 2_000_000_000,
  user: { id: 42, username: 'canvas-user', role: 1 },
  session: {
    sid: 'canvas-session',
    current: true,
    login_method: 'password',
    ip: '',
    user_agent: '',
    created_at: 1,
    last_active_at: 1,
    expires_at: 2_000_000_000,
  },
}
let prime: ReturnType<typeof vi.fn<typeof fetch>>
let refreshStatus: number
let refreshData: unknown

beforeEach(() => {
  window.localStorage.clear()
  vi.stubGlobal('BroadcastChannel', undefined)
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  useAuthStore.getState().auth.setBundle(bundle)
  prime = vi.fn<typeof fetch>(async () => Response.json({ code: 0 }))
  vi.stubGlobal('fetch', prime)
  refreshStatus = 200
  refreshData = { success: true, data: bundle }
  vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(function (this: XMLHttpRequest) {
    Object.defineProperties(this, {
      status: { value: refreshStatus, configurable: true },
      statusText: { value: 'Session response', configurable: true },
      responseText: { value: JSON.stringify(refreshData), configurable: true },
      readyState: { value: 4, configurable: true },
    })
    this.onloadend?.(new ProgressEvent('loadend'))
  })
})

afterEach(() => {
  cleanup()
  useAuthStore.getState().auth.reset('idle')
  window.localStorage.clear()
  window.history.replaceState({}, '', '/')
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function ThemeControl() {
  const { setTheme } = useTheme()
  return <Button type='button' onClick={() => setTheme('dark')}>Use dark theme</Button>
}

async function renderFrame(entry = `/infinite-canvas?${projectSearch}`) {
  window.history.replaceState({}, '', entry)
  const root = createRootRoute()
  const routes = ['/infinite-canvas', '/playground-canvas'].map((path) => createRoute({
    getParentRoute: () => root,
    path,
    component: InfiniteCanvasFrame,
  }))
  const destinations = ['/keys', '/wallet', '/sign-in'].map((path) => createRoute({
    getParentRoute: () => root,
    path,
    component: () => null,
  }))
  const router = createRouter({
    routeTree: root.addChildren([...routes, ...destinations]),
    history: createMemoryHistory({ initialEntries: [entry] }),
  })
  await router.load()
  const rendered = render(
    <ThemeProvider defaultTheme='light'>
      <ThemeControl />
      <RouterProvider router={router} />
    </ThemeProvider>
  )
  return { ...rendered, router }
}

function sendMessage(
  frame: HTMLIFrameElement,
  data: unknown,
  options: { origin?: string; source?: MessageEventSource | null } = {}
) {
  fireEvent(window, new MessageEvent('message', {
    data,
    origin: options.origin ?? window.location.origin,
    source: options.source === undefined ? frame.contentWindow : options.source,
  }))
}

function revisitHost() {
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000)
  fireEvent(document, new Event('visibilitychange'))
}

async function readyFrame() {
  const frame = await screen.findByTitle<HTMLIFrameElement>('Infinite Canvas')
  sendMessage(frame, { type: 'canvas:ready' })
  return frame
}

function pendingPrime() {
  let resolve: (response: Response) => void = () => undefined
  const promise = new Promise<Response>((accept) => { resolve = accept })
  return { promise, resolve }
}

describe('canvas frame lifecycle', () => {
  it('offers retry without mounting an iframe when initial session priming is unavailable', async () => {
    prime.mockResolvedValueOnce(Response.json({ code: 1 }, { status: 503 }))
    await renderFrame()
    expect(await screen.findByText('Request failed')).toBeVisible()
    expect(screen.queryByTitle('Infinite Canvas')).not.toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }))
    const frame = await readyFrame()
    expect(frame).toHaveAttribute('src', projectPath)
    expect(screen.queryByText('Request failed')).not.toBeInTheDocument()
  })

  it.each(['gateway unavailable', 'session refresh unavailable'])(
    'keeps the mounted editor and draft when %s and retry succeed',
    async (failure) => {
      await renderFrame()
      const frame = await readyFrame()
      const document = frame.contentDocument
      if (!document) throw new Error('Missing canvas document')
      // jsdom does not load iframe documents; supply the editor document at that boundary.
      if (!document.documentElement) document.append(document.createElement('html'))
      if (!document.body) document.documentElement.append(document.createElement('body'))
      const draft = document.createElement('textarea')
      draft.setAttribute('aria-label', 'Draft')
      document.body.append(draft)
      await userEvent.setup({ document }).type(within(document.body).getByRole('textbox', { name: 'Draft' }), 'Unsubmitted scene')
      if (failure === 'gateway unavailable') {
        prime.mockRejectedValueOnce(new TypeError('Network unavailable'))
      } else {
        useAuthStore.getState().auth.setBundle({ ...bundle, access_expires_at: 1 })
        refreshStatus = 503
        refreshData = { success: false }
      }

      revisitHost()
      expect(await screen.findByRole('alert')).toHaveTextContent('Request failed')
      expect(screen.getByTitle('Infinite Canvas')).toBe(frame)
      expect(draft).toHaveValue('Unsubmitted scene')
      refreshStatus = 200
      refreshData = { success: true, data: bundle }
      await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }))
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
      expect(screen.getByTitle('Infinite Canvas')).toBe(frame)
      expect(draft).toHaveValue('Unsubmitted scene')
    }
  )

  it('keeps loading after document load until a trusted application-ready message arrives', async () => {
    await renderFrame()
    const frame = await screen.findByTitle<HTMLIFrameElement>('Infinite Canvas')
    fireEvent.load(frame)
    expect(screen.getByText('Loading...')).toBeVisible()
    sendMessage(frame, { type: 'canvas:ready' }, { origin: 'https://untrusted.example' })
    sendMessage(frame, { type: 'canvas:ready' }, { source: window })
    expect(screen.getByText('Loading...')).toBeVisible()
    sendMessage(frame, { type: 'canvas:ready' })
    expect(screen.queryByText('Loading...')).not.toBeInTheDocument()
  })

  it.each(['session', 'account'])(
    'isolates the old iframe immediately when the %s changes and waits for a fresh prime',
    async (change) => {
      await renderFrame()
      const previous = await readyFrame()
      const nextPrime = pendingPrime()
      prime.mockReturnValueOnce(nextPrime.promise)
      const next = { ...bundle }
      if (change === 'session') next.session = { ...bundle.session, sid: 'next-session' }
      else next.user = { ...bundle.user, id: 43 }
      act(() => useAuthStore.getState().auth.setBundle(next))
      expect(previous).not.toBeInTheDocument()
      expect(screen.queryByTitle('Infinite Canvas')).not.toBeInTheDocument()
      await act(async () => nextPrime.resolve(Response.json({ code: 0 })))
      const frame = await screen.findByTitle<HTMLIFrameElement>('Infinite Canvas')
      expect(frame).not.toBe(previous)
      expect(screen.getByText('Loading...')).toBeVisible()
    }
  )

  it.each([
    { state: 'anonymous', status: 401, data: { success: false } },
    { state: 'out of sync', status: 200, data: { success: true, data: null } },
  ])('removes the old frame and preserves the login return when the server confirms $state', async ({ status, data }) => {
    const { router } = await renderFrame()
    const frame = await readyFrame()
    useAuthStore.getState().auth.setBundle({ ...bundle, access_expires_at: 1 })
    refreshStatus = status
    refreshData = data
    revisitHost()
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'))
    expect(frame).not.toBeInTheDocument()
    expect(router.state.location.search).toEqual({ redirect: `/infinite-canvas?${projectSearch}` })
  })

  it('does not revive an old iframe after a late prime response for a former account', async () => {
    await renderFrame()
    const previous = await readyFrame()
    const stale = pendingPrime()
    prime.mockReturnValueOnce(stale.promise)
    revisitHost()
    await waitFor(() => expect(prime).toHaveBeenCalledTimes(2))
    prime.mockResolvedValueOnce(Response.json({ code: 1 }, { status: 503 }))
    act(() => useAuthStore.getState().auth.setBundle({ ...bundle, user: { ...bundle.user, id: 43 } }))
    expect(await screen.findByText('Request failed')).toBeVisible()
    await act(async () => stale.resolve(Response.json({ code: 0 })))
    expect(previous).not.toBeInTheDocument()
    expect(screen.queryByTitle('Infinite Canvas')).not.toBeInTheDocument()
    expect(screen.getByText('Request failed')).toBeVisible()
  })
})

describe('canvas frame bridge', () => {
  it('sends the current theme and credential-free session only after ready, then updates the theme', async () => {
    await renderFrame()
    const frame = await screen.findByTitle<HTMLIFrameElement>('Infinite Canvas')
    if (!frame.contentWindow) throw new Error('Missing canvas window')
    const messages = vi.spyOn(frame.contentWindow, 'postMessage')
    fireEvent.load(frame)
    expect(messages).not.toHaveBeenCalled()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Use dark theme' }))
    expect(messages).not.toHaveBeenCalled()
    sendMessage(frame, { type: 'canvas:ready' })
    expect(messages).toHaveBeenCalledWith({ type: 'new-api:canvas-theme', theme: 'dark' }, window.location.origin)
    expect(messages).toHaveBeenCalledWith({ type: 'new-api:canvas-session' }, window.location.origin)
  })

  it('updates theme after ready without reloading or re-priming the iframe', async () => {
    await renderFrame()
    const frame = await readyFrame()
    if (!frame.contentWindow) throw new Error('Missing canvas window')
    const messages = vi.spyOn(frame.contentWindow, 'postMessage')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Use dark theme' }))
    expect(messages).toHaveBeenCalledWith({ type: 'new-api:canvas-theme', theme: 'dark' }, window.location.origin)
    expect(screen.getByTitle('Infinite Canvas')).toBe(frame)
    expect(prime).toHaveBeenCalledTimes(1)
  })

  it.each(['/infinite-canvas', '/playground-canvas'])('replaces %s search with the child location without reloading and restores it after remount', async (entry) => {
    const view = await renderFrame(entry)
    const frame = await readyFrame()
    sendMessage(frame, { type: 'canvas:navigate', path: projectPath })
    await waitFor(() => expect(view.router.state.location.search).toEqual({ canvasPath: projectPath }))
    expect(view.router.history.length).toBe(1)
    expect(screen.getByTitle('Infinite Canvas')).toBe(frame)
    expect(frame).toHaveAttribute('src', '/canvas')
    const href = view.router.state.location.href
    view.unmount()
    await renderFrame(href)
    expect(await screen.findByTitle('Infinite Canvas')).toHaveAttribute('src', projectPath)
  })

  it.each(['keys', 'wallet'])('opens only the mapped %s route and retains the current canvas location in history', async (target) => {
    const { router } = await renderFrame('/infinite-canvas')
    const frame = await readyFrame()
    sendMessage(frame, { type: 'canvas:navigate', path: projectPath })
    await waitFor(() => expect(router.state.location.search).toEqual({ canvasPath: projectPath }))
    sendMessage(frame, { type: 'canvas:host-navigate', target })
    await waitFor(() => expect(router.state.location.pathname).toBe(`/${target}`))
    expect(router.history.length).toBe(2)
    act(() => router.history.back())
    expect(await screen.findByTitle('Infinite Canvas')).toHaveAttribute('src', projectPath)
  })

  it('isolates the frame and uses main-site login with a canvas redirect on an explicit login request', async () => {
    const { router } = await renderFrame()
    const frame = await readyFrame()
    refreshStatus = 401
    refreshData = { success: false }
    sendMessage(frame, { type: 'canvas:host-navigate', target: 'login' })
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'))
    expect(frame).not.toBeInTheDocument()
    expect(router.state.location.search).toEqual({ redirect: `/infinite-canvas?${projectSearch}` })
  })

  it('ignores untrusted senders, unsafe paths, malformed payloads and arbitrary host destinations', async () => {
    const { router } = await renderFrame()
    const frame = await readyFrame()
    const before = router.state.location.href
    sendMessage(frame, { type: 'canvas:navigate', path: '/canvas/foreign' }, { source: window })
    sendMessage(frame, { type: 'canvas:navigate', path: '/canvas/foreign' }, { origin: 'https://untrusted.example' })
    sendMessage(frame, { type: 'canvas:host-navigate', target: 'login' }, { source: null })
    for (const data of [
      null,
      'canvas:ready',
      { type: 'canvas:navigate', path: '//untrusted.example' },
      { type: 'canvas:navigate', path: '/canvas/api/gateway/config' },
      { type: 'canvas:navigate', path: '/canvas/%61dmin' },
      { type: 'canvas:navigate', path: '/canvas/login' },
      { type: 'canvas:navigate', path: { href: '/canvas/other' } },
      { type: 'canvas:host-navigate', target: 'https://untrusted.example' },
      { type: 'canvas:host-navigate', target: 'admin', href: 'https://untrusted.example' },
      { type: 'unknown', path: 'https://untrusted.example' },
    ]) sendMessage(frame, data)
    expect(router.state.location.href).toBe(before)
    expect(screen.getByTitle('Infinite Canvas')).toBe(frame)
  })
})
