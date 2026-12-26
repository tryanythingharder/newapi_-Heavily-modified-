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
import type { CSSProperties, ReactNode } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export type StickerTone = 'paper' | 'yellow' | 'ink' | 'orange' | 'mint'

type StatStickerProps = {
  label: ReactNode
  value: ReactNode
  desc?: ReactNode
  icon?: ReactNode
  tone?: StickerTone
  loading?: boolean
  className?: string
}

/** One figure on a paper sticker: caps label, big number, small note. */
export function StatSticker(props: StatStickerProps) {
  return (
    <div
      className={cn('fxc-stat', props.className)}
      data-tone={props.tone ?? 'paper'}
    >
      <div className='fxc-stat-k'>
        <span className='min-w-0 truncate'>{props.label}</span>
        {props.icon}
      </div>
      {props.loading ? (
        <Skeleton className='mt-2.5 h-7 w-28' />
      ) : (
        <span className='fxc-stat-v'>{props.value}</span>
      )}
      {props.desc && <span className='fxc-stat-d'>{props.desc}</span>}
    </div>
  )
}

type TicketProps = {
  children: ReactNode
  tone?: 'yellow' | 'paper' | 'ink' | 'orange'
  className?: string
  /** Vertical position of the punched notches, e.g. "62%". */
  notchY?: string
  style?: CSSProperties
}

/** Perforated paper ticket with punched notches on both edges. */
export function Ticket(props: TicketProps) {
  const style = {
    ...props.style,
    ...(props.notchY ? { '--notch-y': props.notchY } : null),
  } as CSSProperties
  return (
    <div
      className={cn('fxc-ticket', props.className)}
      data-tone={props.tone ?? 'yellow'}
      style={style}
    >
      <span className='fxc-ticket-notch l' aria-hidden='true' />
      <span className='fxc-ticket-notch r' aria-hidden='true' />
      {props.children}
    </div>
  )
}

/** Decorative magnet pin for the top edge of a paper note. */
export function MagnetPin(props: { color?: string; className?: string }) {
  return (
    <span
      className={cn('fxc-pin', props.className)}
      style={
        props.color ? ({ '--pin': props.color } as CSSProperties) : undefined
      }
      aria-hidden='true'
    />
  )
}
