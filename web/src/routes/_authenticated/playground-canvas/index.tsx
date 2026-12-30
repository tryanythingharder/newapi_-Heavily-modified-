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
import { createFileRoute, redirect } from '@tanstack/react-router'

import { Main } from '@/components/layout'
import { ExternalStudioHandoff } from '@/features/infinite-canvas'
import { InfiniteCanvasFrame } from '@/features/infinite-canvas/infinite-canvas-frame'
import { useExternalStudioUrl } from '@/features/infinite-canvas/lib/external-studio-url'
import { getModuleAccessForGuard } from '@/lib/nav-modules'

export const Route = createFileRoute('/_authenticated/playground-canvas/')({
  beforeLoad: async ({ context }) => {
    const access = await getModuleAccessForGuard(
      context.queryClient,
      'infiniteCanvas'
    )
    if (!access.enabled) {
      throw redirect({ to: '/dashboard' })
    }
  },
  component: InfiniteCanvasPage,
})

// Console-embedded variant: same canvas app as the public /infinite-canvas
// page, but inside the authenticated layout so the sidebar stays around it.
function InfiniteCanvasPage() {
  const externalUrl = useExternalStudioUrl()
  if (externalUrl) {
    return (
      <Main className='p-0'>
        <ExternalStudioHandoff url={externalUrl} />
      </Main>
    )
  }
  return (
    <Main className='p-0'>
      <InfiniteCanvasFrame />
    </Main>
  )
}
