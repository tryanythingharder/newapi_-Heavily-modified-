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
import { useEffect, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

const MIN_HEIGHT = 320
const MAX_HEIGHT = 4000
const INITIAL_HEIGHT = 640

type ReportFrameProps = {
  src: string
  title: string
  className?: string
}

/**
 * 报告页内嵌容器：报告由后端注入高度上报脚本，
 * 这里按上报的内容高度撑开 iframe，避免 iframe 内部再出现滚动条。
 */
export function ReportFrame({ src, title, className }: ReportFrameProps) {
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(INITIAL_HEIGHT)

  useEffect(() => {
    setHeight(INITIAL_HEIGHT)
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return
      const data = event.data as { type?: unknown; height?: unknown } | null
      if (!data || data.type !== 'detection-report-height') return
      const next = Number(data.height)
      if (!Number.isFinite(next) || next <= 0) return
      setHeight(Math.min(Math.max(Math.round(next), MIN_HEIGHT), MAX_HEIGHT))
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [src])

  return (
    <iframe
      ref={frameRef}
      src={src}
      title={title}
      sandbox='allow-scripts'
      loading='lazy'
      style={{ height }}
      className={cn('bg-background w-full rounded-md border', className)}
    />
  )
}
