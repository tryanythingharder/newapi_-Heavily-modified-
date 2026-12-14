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
import i18next from 'i18next'
import { useCallback, useEffect, useRef, useState } from 'react'

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: Record<string, unknown>) => void
    }
  }
}

interface TurnstileProps {
  siteKey: string
  onVerify: (token: string) => void
  onExpire?: () => void
  className?: string
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile'
const TURNSTILE_SCRIPT_SRC =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

export function Turnstile({
  siteKey,
  onVerify,
  onExpire,
  className,
}: TurnstileProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => {
    document.getElementById(TURNSTILE_SCRIPT_ID)?.remove()
    setState('loading')
    setAttempt((value) => value + 1)
  }, [])

  useEffect(() => {
    const render = () => {
      if (!ref.current || !window.turnstile) return
      try {
        window.turnstile.render(ref.current, {
          sitekey: siteKey,
          callback: (token: string) => onVerify(token),
          'error-callback': () => onExpire?.(),
          'expired-callback': () => onExpire?.(),
        })
        setState('ready')
      } catch {
        setState('error')
      }
    }

    if (window.turnstile) {
      render()
      return
    }
    const existing = document.getElementById(TURNSTILE_SCRIPT_ID)
    if (existing) {
      // 脚本可能仍在下载：等它 load 完再渲染，不要放弃
      existing.addEventListener('load', render, { once: true })
      existing.addEventListener('error', () => setState('error'), {
        once: true,
      })
      return () => {
        existing.removeEventListener('load', render)
      }
    }
    const s = document.createElement('script')
    s.id = TURNSTILE_SCRIPT_ID
    s.src = TURNSTILE_SCRIPT_SRC
    s.async = true
    s.defer = true
    s.onload = () => render()
    s.onerror = () => setState('error')
    document.head.appendChild(s)
  }, [siteKey, onVerify, onExpire, attempt])

  return (
    <div className={className}>
      <div ref={ref} />
      {state === 'loading' && (
        <p className='text-muted-foreground py-2 text-xs'>
          {i18next.t('Please wait a moment, human check is initializing...')}
        </p>
      )}
      {state === 'error' && (
        <button
          type='button'
          onClick={retry}
          className='text-muted-foreground hover:text-foreground py-2 text-xs underline'
        >
          {i18next.t('Human check failed to load, click to retry')}
        </button>
      )}
    </div>
  )
}
