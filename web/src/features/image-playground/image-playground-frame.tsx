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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'

/**
 * Embedded drawing app frame. Fills its nearest positioned/flow parent, so the
 * route decides the chrome around it (public page vs console layout).
 */
export function ImagePlaygroundFrame() {
  const { t } = useTranslation()
  const [loaded, setLoaded] = useState(false)

  return (
    <div className='relative h-full w-full'>
      {!loaded && <Skeleton className='absolute inset-0' />}
      {/* eslint-disable-next-line react/iframe-missing-sandbox -- no sandbox keeps the real origin so the app's IndexedDB storage (API keys, gallery) survives; content is operator-configured and same-origin, same as the chat preset embed */}
      <iframe
        // /pgp/index.html (file-shaped URL) instead of /pgp/: Gin 301s any
        // trailing-slash path to its bare form, which would break the app's
        // relative asset base ('./assets') and un-anchor the iframe. The
        // embed=1 marker gives the frame its own cache key, independent of
        // anyone's history with the standalone app.
        src='/pgp/index.html?embed=1'
        title={t('Image Playground')}
        className='h-full w-full border-0'
        onLoad={() => setLoaded(true)}
      />
    </div>
  )
}
