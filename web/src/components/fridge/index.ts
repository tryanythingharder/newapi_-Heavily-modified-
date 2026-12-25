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
/**
 * Fridge-magnet design kit. Import from '@/components/fridge'.
 * See README.md in this folder for every primitive and how to use it.
 */
export { PageShell } from './page-shell'
export { Door, type DoorTone } from './door'
export { PaperCard, MagnetPin, type PaperTone } from './paper-card'
export { StickerButton, StickerTag, type StickerTone } from './sticker'
export { MagnetButton } from './magnet-button'
export {
  Field,
  FridgeInput,
  FridgePasswordInput,
  FridgeCheckbox,
  FridgeSelectContent,
  FridgePopoverContent,
  FRIDGE_LAYER,
} from './field'
export { FridgeDialog } from './fridge-dialog'
export { FridgeHeader, type FridgeHeaderProps } from './fridge-header'
export { FridgeFooter } from './fridge-footer'
export { isNavActive, tilt, TILTS } from './chrome'
