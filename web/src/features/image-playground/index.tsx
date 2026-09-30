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
import { PublicLayout } from '@/components/layout'

import { ImagePlaygroundFrame } from './image-playground-frame'

// Standalone public entry (top navbar). The console-embedded variant lives at
// /dashboard-image-playground and reuses the same frame.
export function ImagePlayground() {
  return (
    <PublicLayout showMainContainer={false}>
      {/* mt-16 clears the fixed 64px public header; showMainContainer=false skips
          the main wrapper that would normally provide that offset. */}
      <div className='relative mt-16 h-[calc(100svh-4rem)] w-full'>
        <ImagePlaygroundFrame />
      </div>
    </PublicLayout>
  )
}
