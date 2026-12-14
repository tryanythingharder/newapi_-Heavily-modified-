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
// Adapted for the New API canvas, 2026-12-14. Selection is managed by React Flow.
import { useViewport } from '@xyflow/react'
import type { SnapGuideLine } from '../lib/snap-guides'

export type SnapGuidesOverlayProps = {
  guides: SnapGuideLine[]
}

function SnapGuidesLines(props: SnapGuidesOverlayProps) {
  const viewport = useViewport()

  return (
    <div
      aria-hidden='true'
      className='pointer-events-none absolute inset-0 z-25 overflow-visible'
    >
      <svg className='h-full w-full overflow-visible'>
        {props.guides.map((guide) => {
          if (guide.orientation === 'horizontal') {
            const sy = guide.coord * viewport.zoom + viewport.y
            return (
              <line
                key={guide.id}
                x1={guide.start * viewport.zoom + viewport.x}
                y1={sy}
                x2={guide.end * viewport.zoom + viewport.x}
                y2={sy}
                stroke='#38bdf8'
                strokeWidth={1}
                strokeOpacity={0.62}
                strokeDasharray='3 3'
              />
            )
          }

          const sx = guide.coord * viewport.zoom + viewport.x
          return (
            <line
              key={guide.id}
              x1={sx}
              y1={guide.start * viewport.zoom + viewport.y}
              x2={sx}
              y2={guide.end * viewport.zoom + viewport.y}
              stroke='#38bdf8'
              strokeWidth={1}
              strokeOpacity={0.62}
              strokeDasharray='3 3'
            />
          )
        })}
      </svg>
    </div>
  )
}

export function SnapGuidesOverlay(props: SnapGuidesOverlayProps) {
  if (props.guides.length === 0) return null
  return <SnapGuidesLines guides={props.guides} />
}
