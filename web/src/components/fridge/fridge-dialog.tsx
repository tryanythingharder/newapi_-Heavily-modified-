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

import { Dialog } from '@/components/dialog'
import { cn } from '@/lib/utils'

import { FRIDGE_LAYER } from './field'

type FridgeDialogProps = ComponentProps<typeof Dialog> & {
  /** Colour of the ring magnet pinning the note (default orange). */
  pin?: 'orange' | 'blue' | 'mint' | 'yellow' | 'pink'
}

/**
 * The shared Dialog drawn as a paper note pinned by a magnet. Same props and
 * behaviour as components/dialog; plain Buttons inside read as stickers and
 * the submit button as the ink sticker.
 */
export function FridgeDialog({
  pin = 'orange',
  contentClassName,
  ...rest
}: FridgeDialogProps) {
  return (
    <Dialog
      {...rest}
      contentClassName={cn(FRIDGE_LAYER, `fz-pin-${pin}`, contentClassName)}
    />
  )
}
