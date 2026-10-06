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
import { useRef, useEffect, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getPricing } from '@/features/pricing/api'
import { useStatus } from '@/hooks/use-status'

interface CounterProps {
  end: number
  suffix?: string
  prefix?: string
  duration?: number
  decimals?: number
}

function Counter(props: CounterProps) {
  const { end, suffix = '', prefix = '', duration = 1600, decimals = 0 } = props
  const ref = useRef<HTMLSpanElement>(null)
  const startedRef = useRef(false)

  const formatValue = useCallback(
    (v: number) =>
      decimals > 0 ? v.toFixed(decimals) : Math.round(v).toLocaleString(),
    [decimals]
  )

  const animate = useCallback(() => {
    const el = ref.current
    if (!el) return
    const start = performance.now()
    const step = (now: number) => {
      const progress = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(1 - progress, 3)
      el.textContent = `${prefix}${formatValue(eased * end)}${suffix}`
      if (progress < 1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }, [end, duration, prefix, suffix, formatValue])

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (mq.matches) {
      el.textContent = `${prefix}${formatValue(end)}${suffix}`
      return
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !startedRef.current) {
          startedRef.current = true
          animate()
          observer.unobserve(el)
        }
      },
      { threshold: 0.5 }
    )

    observer.observe(el)
    return () => observer.disconnect()
  }, [animate, end, prefix, suffix, formatValue])

  return (
    <span ref={ref} className='tabular-nums'>
      {prefix}0{suffix}
    </span>
  )
}

interface StatsProps {
  className?: string
}

export function Stats(_props: StatsProps) {
  // 数字带：全部为系统真实数据（/api/pricing + /api/status）
  const { data: pricing } = useQuery({
    queryKey: ['home-ticker-pricing'],
    queryFn: getPricing,
    staleTime: 5 * 60 * 1000,
  })
  const { status } = useStatus()

  const modelCount = pricing?.data?.length ?? 0
  const endpointCount = Object.keys(pricing?.supported_endpoint ?? {}).length
  const groupCount = Object.keys(pricing?.usable_group ?? {}).length
  const startTime = Number(status?.start_time ?? 0)
  const daysOnline =
    startTime > 0
      ? Math.max(1, Math.floor((Date.now() - startTime * 1000) / 86400000))
      : 0

  const figures: {
    end: number
    decimals?: number
    sup: string
    label: string
  }[] = [
    { end: modelCount, sup: '', label: 'MODELS — 在线模型' },
    { end: endpointCount, sup: '', label: 'ENDPOINTS — API 端点' },
    { end: groupCount, sup: '', label: 'GROUPS — 可用分组' },
    { end: daysOnline, sup: '', label: 'DAYS ONLINE — 稳定运行' },
  ]

  return (
    <div className='relative z-10'>
      <div className='mx-auto max-w-6xl px-6 py-16 md:py-20'>
        <div className='grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-4 md:gap-5'>
          {figures.map((f) => (
            <div key={f.label} className='border-t-2 border-foreground pt-5'>
              <div className='font-display text-[clamp(2.75rem,4.8vw,4.5rem)] leading-none font-black tracking-[-0.03em]'>
                {f.end > 0 ? (
                  <>
                    <Counter end={f.end} decimals={f.decimals} />
                    {f.sup && (
                      <sup className='text-primary text-[0.45em]'>{f.sup}</sup>
                    )}
                  </>
                ) : (
                  <span className='text-muted-foreground/40'>—</span>
                )}
              </div>
              <span className='text-muted-foreground mt-3 block font-mono text-[11px] font-bold tracking-[0.16em] uppercase'>
                {f.label}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
