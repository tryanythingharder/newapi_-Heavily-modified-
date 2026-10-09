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
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'

// 身份 cookie 的有效期（与后端 router/infinite-canvas.go 的 TTL 对应），
// 按更短的间隔续期，避免长时间停留后画布应用掉回访客。
const IDENTITY_PRIME_INTERVAL_MS = 10 * 60 * 1000
// 登录态引导异常时的兜底：不能让画布一直白屏
const IDENTITY_PRIME_FALLBACK_MS = 8000

/**
 * Embedded infinite canvas frame. Fills its nearest positioned/flow parent, so
 * the route decides the chrome around it (public page vs console layout).
 */
export function InfiniteCanvasFrame() {
  const { t } = useTranslation()
  const [primed, setPrimed] = useState(false)
  const [loaded, setLoaded] = useState(false)

  // 画布应用的同源请求只带 cookie，拿不到会话身份。这里先换一个 dashboard access
  // token（与图像工场同一套做法：用同源刷新 cookie 调 /api/user/auth/refresh），
  // 再用它打一次反代路径，让 new-api 把身份 cookie 种到 /canvas 上；之后的 iframe
  // 请求就能被识别——画布应用本身无需任何改动。未登录时刷新会失败，画布以访客打开。
  useEffect(() => {
    let cancelled = false

    const primeIdentity = async () => {
      try {
        const response = await fetch('/api/user/auth/refresh', {
          method: 'POST',
          credentials: 'same-origin',
        })
        if (response.ok) {
          const payload = (await response.json()) as {
            data?: { access_token?: string }
          }
          const accessToken = payload?.data?.access_token
          if (accessToken) {
            await fetch('/canvas/api/health', {
              headers: { Authorization: `Bearer ${accessToken}` },
            })
          }
        }
      } catch {
        // 预热失败不阻塞渲染：画布应用会以访客身份打开，仍可自行登录
      }
      if (!cancelled) setPrimed(true)
    }

    void primeIdentity()
    const timer = window.setInterval(() => {
      void primeIdentity()
    }, IDENTITY_PRIME_INTERVAL_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(
      () => setPrimed(true),
      IDENTITY_PRIME_FALLBACK_MS
    )
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <div className='relative h-full w-full'>
      {(!primed || !loaded) && <Skeleton className='absolute inset-0' />}
      {primed && (
        /* eslint-disable-next-line react/iframe-missing-sandbox -- no sandbox keeps the real origin so the app's IndexedDB storage (canvas projects, API keys) survives; content is operator-configured and same-origin, same as the chat preset embed */
        <iframe
          // The canvas app is a Next.js server built with basePath=/canvas, so it
          // is proxied with the prefix intact and its own asset/API URLs already
          // carry the prefix. The bare prefix is the app's root page.
          src='/canvas'
          title={t('Infinite Canvas')}
          className='h-full w-full border-0'
          onLoad={() => setLoaded(true)}
        />
      )}
    </div>
  )
}
