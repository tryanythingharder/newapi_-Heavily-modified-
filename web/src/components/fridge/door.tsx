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
import type { ComponentProps } from 'react'

import { cn } from '@/lib/utils'

export type DoorTone = 'orange' | 'cream' | 'yellow' | 'mint' | 'ink'

type DoorProps = ComponentProps<'section'> & {
  tone?: DoorTone
}

/** A brushed-metal fridge door panel; children sit above the texture. */
export function Door({
  tone = 'orange',
  className,
  children,
  ...rest
}: DoorProps) {
  return (
    <section {...rest} data-tone={tone} className={cn('fz-door', className)}>
      <div className='fz-tex' aria-hidden='true' />
      {children}
    </section>
  )
}
