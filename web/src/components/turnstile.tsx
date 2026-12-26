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
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert, AlertDescription } from '@/components/ui/alert'

declare global {
  interface Window {
    turnstile?: {
      render: (element: HTMLElement, options: Record<string, unknown>) => string
      remove: (widgetId: string) => void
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
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => {
    document.querySelector(`#${TURNSTILE_SCRIPT_ID}`)?.remove()
    setState('loading')
    setAttempt((value) => value + 1)
  }, [])

  useEffect(() => {
    if (!siteKey) return
    let widgetId: string | undefined
    let script: HTMLScriptElement | null = null
    const render = () => {
      if (!ref.current || !window.turnstile) return
      try {
        widgetId = window.turnstile.render(ref.current, {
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
    } else {
      // A previous page may have started loading the script before navigation.
      script = document.querySelector<HTMLScriptElement>(
        `#${TURNSTILE_SCRIPT_ID}`
      )
      if (!script) {
        script = document.createElement('script')
        script.id = TURNSTILE_SCRIPT_ID
        script.src = TURNSTILE_SCRIPT_SRC
        script.async = true
        script.defer = true
        document.head.appendChild(script)
      }
      const handleError = () => setState('error')
      script.addEventListener('load', render, { once: true })
      script.addEventListener('error', handleError, { once: true })
      return () => {
        script?.removeEventListener('load', render)
        script?.removeEventListener('error', handleError)
        if (widgetId) window.turnstile?.remove(widgetId)
      }
    }
    return () => {
      if (widgetId) window.turnstile?.remove(widgetId)
    }
  }, [siteKey, onVerify, onExpire, attempt])

  if (!siteKey) {
    return (
      <Alert variant='destructive'>
        <AlertDescription>
          {t('Turnstile is enabled but site key is empty.')}
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <div className={className}>
      <div ref={ref} />
      {state === 'loading' && (
        <p className='text-muted-foreground py-2 text-xs'>
          {t('Please wait a moment, human check is initializing...')}
        </p>
      )}
      {state === 'error' && (
        <button
          type='button'
          onClick={retry}
          className='text-muted-foreground hover:text-foreground py-2 text-xs underline'
        >
          {t('Human check failed to load, click to retry')}
        </button>
      )}
    </div>
  )
}
