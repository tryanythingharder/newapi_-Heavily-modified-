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
import { InfiniteCanvasFrame } from './infinite-canvas-frame'

// Standalone public entry (top navbar). The console-embedded variant lives at
// /playground-canvas and reuses the same frame.
export function InfiniteCanvas() {
  // 创作台自带侧栏与顶栏，这里不再套主站公共导航，避免两层导航叠在一起。
  return (
    <div className='relative h-svh w-full overflow-hidden bg-background text-foreground'>
      <InfiniteCanvasFrame />
    </div>
  )
}
