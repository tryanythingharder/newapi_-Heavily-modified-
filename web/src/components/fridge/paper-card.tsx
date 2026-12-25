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
import type { ComponentProps, CSSProperties } from 'react'

import { cn } from '@/lib/utils'

export type PaperTone = 'paper' | 'yellow' | 'cream' | 'mint' | 'pink' | 'white'

type MagnetPinProps = {
  /** Fill colour of the magnet, any CSS colour (default orange). */
  color?: string
  /** Target-style ring magnet (ink centre, colour ring, cream rim). */
  ring?: boolean
  /** Diameter in px (default 52). */
  size?: number
  className?: string
}

/** A decorative round magnet. Inside a PaperCard it pins the card's top edge. */
export function MagnetPin(props: MagnetPinProps) {
  const style = {
    ...(props.color ? { '--pin': props.color } : {}),
    ...(props.size ? { '--size': `${props.size}px` } : {}),
  } as CSSProperties
  return (
    <span
      aria-hidden='true'
      data-ring={props.ring || undefined}
      className={cn('fz-pin', props.className)}
      style={style}
    />
  )
}

type PaperCardProps = ComponentProps<'div'> & {
  tone?: PaperTone
  /** Rotation in degrees, e.g. -1.2. */
  tilt?: number
  /** Punch ticket notches into both sides (filled with the door colour). */
  ticket?: boolean
  /** Faint ruled lines, like a note pad. */
  lined?: boolean
  /** Pin the card with a magnet: true for the default orange, or a colour. */
  pin?: boolean | string
  /** Use the ring magnet for the pin. */
  pinRing?: boolean
}

/** A paper note / ticket with an ink outline and an offset print shadow. */
export function PaperCard({
  tone = 'paper',
  tilt,
  ticket,
  lined,
  pin,
  pinRing,
  className,
  style,
  children,
  ...rest
}: PaperCardProps) {
  const tiltStyle = tilt
    ? ({ '--r': `${tilt}deg` } as CSSProperties)
    : undefined
  return (
    <div
      {...rest}
      data-tone={tone}
      data-ticket={ticket || undefined}
      data-lined={lined || undefined}
      className={cn('fz-paper', className)}
      style={{ ...tiltStyle, ...style }}
    >
      {pin && (
        <MagnetPin
          color={typeof pin === 'string' ? pin : undefined}
          ring={pinRing}
        />
      )}
      {children}
    </div>
  )
}
