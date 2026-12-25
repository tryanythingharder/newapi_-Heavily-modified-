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

type MagnetButtonProps = Omit<
  ComponentProps<typeof Button>,
  'variant' | 'size' | 'children'
> & {
  /** Brand icon, or a short monogram when there is none. */
  icon: ReactNode
  /** Short caps caption under the magnet (e.g. GitHub). */
  label: string
  /** Magnet fill and icon colour. */
  color?: string
  foreground?: string
  tilt?: number
}

/**
 * A round brand magnet with a caps caption, for "continue with" style
 * choices. Pass the full action name as aria-label; the caption is short.
 */
export function MagnetButton({
  icon,
  label,
  color,
  foreground,
  tilt,
  className,
  style,
  ...rest
}: MagnetButtonProps) {
  const vars = {
    ...(color ? { '--mag': color } : {}),
    ...(foreground ? { '--mag-fg': foreground } : {}),
    ...(tilt ? { '--r': `${tilt}deg` } : {}),
  } as CSSProperties
  return (
    <Button
      {...rest}
      variant='ghost'
      className={cn('fz-magnet', className)}
      style={{ ...vars, ...(style as CSSProperties | undefined) }}
    >
      <span className='fz-magnet-disc' aria-hidden='true'>
        {icon}
      </span>
      <span className='fz-magnet-label'>{label}</span>
    </Button>
  )
}
