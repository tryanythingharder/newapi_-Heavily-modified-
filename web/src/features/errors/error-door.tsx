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
import './error-door.css'
import { Link } from '@tanstack/react-router'
import type { CSSProperties, ReactNode } from 'react'

import { Door, MagnetPin, PaperCard, type DoorTone } from '@/components/fridge'
import { cn } from '@/lib/utils'
import { useSystemConfigStore } from '@/stores/system-config-store'

type ErrorDoorProps = {
  /** HTTP status, drawn huge as the page heading; omitted when unknown. */
  code?: number
  tone: DoorTone
  /** Latin caps line on the door (brand copy, stays English). */
  latin: string
  title: ReactNode
  description: ReactNode
  /** Extra line under the description. */
  note?: ReactNode
  actions?: ReactNode
  className?: string
}

/** Magnets that slid down the door, purely decorative. */
const FALLEN = [
  { color: 'var(--yellow)', left: '6%', bottom: '6%', size: 64, ring: false },
  {
    color: 'var(--blue)',
    left: '12.5%',
    bottom: '3.5%',
    size: 44,
    ring: false,
  },
  { color: 'var(--orange)', left: '17%', bottom: '8%', size: 58, ring: true },
  { color: 'var(--mint)', left: '24%', bottom: '4%', size: 50, ring: false },
  { color: 'var(--pink)', left: '91%', bottom: '7%', size: 40, ring: false },
]

/**
 * Error pages on a fridge door: the status number as a poster, the
 * explanation on a pinned paper note, sticker buttons for the way out.
 * It fills the viewport on its own and the content area inside the console.
 */
export function ErrorDoor(props: ErrorDoorProps) {
  // Read the cached config straight from the store: error pages can render
  // above the QueryClientProvider (root error boundary).
  const { systemName, logo } = useSystemConfigStore((s) => s.config)
  return (
    <div className={cn('fridge-ui er-shell', props.className)}>
      <Door tone={props.tone} className='er-door'>
        <Link to='/' className='er-brand'>
          <span className='fz-mark' aria-hidden='true'>
            {logo ? <img src={logo} alt='' /> : <span className='fz-ring' />}
          </span>
          <span>{systemName}</span>
        </Link>
        <div className='er-poster'>
          <span className='fz-lat' aria-hidden='true'>
            {props.latin}
          </span>
          {props.code !== undefined ? (
            <h1 className='er-code'>{props.code}</h1>
          ) : (
            <span className='er-code' aria-hidden='true'>
              OOPS
            </span>
          )}
        </div>
        <div className='er-note-wrap'>
          <PaperCard className='er-note' pin pinRing tilt={1.2}>
            <h2 className='er-title'>{props.title}</h2>
            <p className='er-desc'>{props.description}</p>
            {props.note && <p className='er-extra'>{props.note}</p>}
            {props.actions && <div className='er-actions'>{props.actions}</div>}
          </PaperCard>
        </div>
        <div className='er-fallen' aria-hidden='true'>
          {FALLEN.map((m) => (
            <span
              key={m.left}
              style={
                {
                  left: m.left,
                  bottom: m.bottom,
                } as CSSProperties
              }
            >
              <MagnetPin color={m.color} size={m.size} ring={m.ring} />
            </span>
          ))}
        </div>
      </Door>
    </div>
  )
}
