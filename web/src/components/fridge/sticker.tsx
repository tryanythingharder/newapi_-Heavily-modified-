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
import type { ComponentProps, CSSProperties, ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type StickerTone = 'cream' | 'ink' | 'yellow' | 'orange' | 'ghost'

type StickerButtonProps = Omit<
  ComponentProps<typeof Button>,
  'variant' | 'size'
> & {
  tone?: StickerTone
  size?: 'sm' | 'md' | 'lg'
  /** Rotation in degrees; hover flips it, as on the home page top bar. */
  tilt?: number
  /** Full width. */
  block?: boolean
}

/**
 * The project Button drawn as a die-cut sticker. All Button behaviour
 * (type, disabled, render-as-link, focus) is unchanged.
 */
export function StickerButton({
  tone = 'cream',
  size = 'md',
  tilt,
  block,
  className,
  style,
  ...rest
}: StickerButtonProps) {
  const tiltStyle = tilt
    ? ({ '--r': `${tilt}deg` } as CSSProperties)
    : undefined
  return (
    <Button
      {...rest}
      variant='ghost'
      data-tone={tone}
      data-size={size}
      data-block={block || undefined}
      className={cn('fz-sbtn', className)}
      style={{ ...tiltStyle, ...(style as CSSProperties | undefined) }}
    />
  )
}

type StickerTagProps = {
  children: ReactNode
  tone?: 'paper' | 'ink' | 'yellow' | 'orange' | 'mint' | 'ghost'
  /** Leading status dot. */
  dot?: boolean
  tilt?: number
  className?: string
}

/** A small caps label sticker: kickers, section tags, status chips. */
export function StickerTag(props: StickerTagProps) {
  const style = props.tilt
    ? ({ '--r': `${props.tilt}deg` } as CSSProperties)
    : undefined
  return (
    <span
      data-tone={props.tone ?? 'paper'}
      className={cn('fz-tag', props.className)}
      style={style}
    >
      {props.dot && <i aria-hidden='true' />}
      {props.children}
    </span>
  )
}
