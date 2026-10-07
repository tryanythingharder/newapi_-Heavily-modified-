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
import { ExternalLink } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  WebPreview,
  WebPreviewBody,
} from '@/components/ai-elements/web-preview'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'

export type LiandongShop = {
  url: string
  name: string
  /** Wallet amounts mapped to fixed product links, shown as quick tiles */
  amountLinks?: { amount: number; url: string }[]
  /** Opened directly when the shop is entered through an amount tile */
  productUrl?: string
}

type LiandongShopDialogProps = {
  shop: LiandongShop | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function LiandongShopDialog(props: LiandongShopDialogProps) {
  const { t } = useTranslation()
  const shop = props.shop
  if (!shop) {
    return null
  }
  const targetUrl = shop.productUrl || shop.url

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={shop.name}
      description={t(
        'If the shop cannot be displayed or checkout does not work here, open it in a new tab. Payment does not automatically add wallet balance.'
      )}
      contentClassName='max-sm:w-[calc(100vw-1.5rem)] sm:w-[90vw] sm:max-w-[90vw]'
      footer={
        <Button
          variant='outline'
          nativeButton={false}
          role='link'
          className='gap-2'
          render={
            <a href={targetUrl} target='_blank' rel='noopener noreferrer' />
          }
        >
          <ExternalLink className='size-4' aria-hidden='true' />
          {t('Open shop in new tab')}
        </Button>
      }
    >
      <WebPreview defaultUrl={targetUrl} className='min-w-0 overflow-hidden'>
        {/* The shop is a cross-origin SPA that needs its own first-party storage
            to mount; allow-same-origin restores its real origin while our origin
            stays isolated (no top navigation, referrer still stripped). */}
        <WebPreviewBody
          src={targetUrl}
          title={t('Card shop: {{name}}', { name: shop.name })}
          className='block h-[75vh] w-full border-0'
          sandbox='allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox'
          referrerPolicy='no-referrer'
          iframeLoading='lazy'
        />
      </WebPreview>
    </Dialog>
  )
}
