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
import { useLocation, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/context/theme-provider'
import { canvasFramePath } from '@/features/infinite-canvas/lib/canvas-frame-path'
import { getFreshAuthHeaders, resolveAuthentication } from '@/lib/auth-session'
import { useAuthStore } from '@/stores/auth-store'

const IDENTITY_PRIME_INTERVAL_MS = 4 * 60 * 1000
const IDENTITY_REVISIT_AFTER_MS = 60 * 1000
const HOST_ROUTES = { keys: '/keys', wallet: '/wallet' } as const

type FrameFailure = 'initial' | 'transient'

function canvasEntry() {
  return `${window.location.pathname}${window.location.search}`
}

/** 子应用只能请求站点内的画布路径，且只能是字符串；其余一律忽略。 */
function safeCanvasPath(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const search = new URLSearchParams({ canvasPath: value }).toString()
  return canvasFramePath(search) === value ? value : null
}

export function InfiniteCanvasFrame() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { resolvedTheme } = useTheme()
  const sessionID = useAuthStore((state) => state.auth.session?.sid)
  const userID = useAuthStore((state) => state.auth.user?.id)
  // 会话或账号变化都必须当作换人处理：旧 iframe 立刻隔离，重新引导成功后才挂载。
  const sessionKey = `${sessionID ?? ''}:${userID ?? ''}`
  const frame = useRef<HTMLIFrameElement>(null)
  // 初始地址取自路由位置：路由自身的查询串才是权威来源，window.location 在
  // 客户端导航后可能仍是旧值。
  const [source] = useState(
    () =>
      safeCanvasPath(
        (location.search as { canvasPath?: unknown } | undefined)?.canvasPath
      ) ?? '/canvas'
  )
  const [primed, setPrimed] = useState(false)
  const [ready, setReady] = useState(false)
  const [failure, setFailure] = useState<FrameFailure | null>(null)
  const sessionRef = useRef(sessionKey)
  const primedRef = useRef(false)
  const themeRef = useRef(resolvedTheme)
  const retryRef = useRef<() => void>(() => undefined)
  themeRef.current = resolvedTheme

  // 身份变化时在渲染阶段就撤掉旧 iframe，而不是等副作用执行。
  if (sessionRef.current !== sessionKey) {
    sessionRef.current = sessionKey
    primedRef.current = false
    setPrimed(false)
    setReady(false)
    setFailure(null)
  }

  useEffect(() => {
    const controller = new AbortController()
    const session = sessionRef.current
    let pending = false
    let lastPrimedAt = 0
    const postToFrame = (message: unknown) => {
      frame.current?.contentWindow?.postMessage(message, window.location.origin)
    }
    const isolate = () => {
      primedRef.current = false
      setPrimed(false)
      setReady(false)
      setFailure(null)
    }
    const leaveForLogin = () => {
      isolate()
      void navigate({
        to: '/sign-in',
        search: { redirect: canvasEntry() },
        replace: true,
      })
    }
    const primeIdentity = async () => {
      if (pending || controller.signal.aborted) return
      pending = true
      try {
        const outcome = await resolveAuthentication()
        if (controller.signal.aborted || sessionRef.current !== session) return
        if (outcome.kind === 'anonymous' || outcome.kind === 'out_of_sync') {
          leaveForLogin()
          return
        }
        if (outcome.kind !== 'authenticated') throw new Error('Session unavailable')
        const headers = await getFreshAuthHeaders()
        if (controller.signal.aborted || sessionRef.current !== session) return
        const response = await fetch('/canvas/api/gateway/session', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers,
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('Canvas session unavailable')
        const payload = (await response.json()) as { code?: number }
        if (payload.code !== 0) throw new Error('Canvas session unavailable')
        if (controller.signal.aborted || sessionRef.current !== session) return
        lastPrimedAt = Date.now()
        primedRef.current = true
        setFailure(null)
        setPrimed(true)
      } catch {
        if (controller.signal.aborted || sessionRef.current !== session) return
        // 已经挂着编辑器时只提示失败，绝不卸载 iframe，否则会丢掉未提交的草稿。
        setFailure(primedRef.current ? 'transient' : 'initial')
      } finally {
        pending = false
      }
    }
    retryRef.current = () => {
      setFailure(null)
      void primeIdentity()
    }

    const handleVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastPrimedAt <= IDENTITY_REVISIT_AFTER_MS) return
      void primeIdentity()
    }
    const handleMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== window.location.origin) return
      if (event.source !== frame.current?.contentWindow) return
      const data = event.data
      if (!data || typeof data !== 'object') return
      const type = (data as { type?: unknown }).type
      if (type === 'canvas:ready') {
        setReady(true)
        postToFrame({ type: 'new-api:canvas-theme', theme: themeRef.current })
        postToFrame({ type: 'new-api:canvas-session' })
        return
      }
      if (type === 'canvas:navigate') {
        const path = safeCanvasPath((data as { path?: unknown }).path)
        if (path === null) return
        // 画布入口的查询串对站点是不透明的，只是子应用位置的载体，路由未声明 schema；
        // 这里只替换当前条目，iframe 不重载、历史不新增。
        void navigate({ search: { canvasPath: path } as never, replace: true })
        return
      }
      if (type === 'canvas:host-navigate') {
        const target = (data as { target?: unknown }).target
        if (target === 'keys' || target === 'wallet') {
          void navigate({ to: HOST_ROUTES[target] })
          return
        }
        if (target === 'login') leaveForLogin()
      }
    }

    void primeIdentity()
    const timer = window.setInterval(
      () => void primeIdentity(),
      IDENTITY_PRIME_INTERVAL_MS
    )
    document.addEventListener('visibilitychange', handleVisible)
    window.addEventListener('message', handleMessage)
    return () => {
      controller.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', handleVisible)
      window.removeEventListener('message', handleMessage)
    }
  }, [navigate, sessionKey])

  // 就绪后主题变化只推消息，不重载也不重新引导。
  useEffect(() => {
    if (!ready) return
    frame.current?.contentWindow?.postMessage(
      { type: 'new-api:canvas-theme', theme: resolvedTheme },
      window.location.origin
    )
  }, [ready, resolvedTheme])

  if (failure === 'initial') {
    return <ErrorState title={t('Request failed')} onRetry={retryRef.current} />
  }

  return (
    <div className='relative h-full min-h-0 w-full overflow-hidden'>
      {(!primed || !ready) && (
        <LoadingState className='absolute inset-0 h-full' />
      )}
      {failure === 'transient' && (
        <div
          role='alert'
          className='absolute inset-x-0 top-0 z-10 flex items-center justify-center gap-3 bg-destructive/10 px-4 py-2 text-sm text-destructive'
        >
          <span>{t('Request failed')}</span>
          <Button variant='outline' size='sm' onClick={retryRef.current}>
            {t('Retry')}
          </Button>
        </div>
      )}
      {primed && (
        /* eslint-disable-next-line react/iframe-missing-sandbox -- this operator-controlled same-origin application shares account-scoped browser storage with the site */
        <iframe
          ref={frame}
          key={sessionKey}
          src={source}
          title={t('Infinite Canvas')}
          className='h-full w-full border-0'
        />
      )}
    </div>
  )
}
