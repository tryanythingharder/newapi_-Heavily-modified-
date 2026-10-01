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
import { ExternalLink, Globe, Store } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  WebPreview,
  WebPreviewBody,
} from '@/components/ai-elements/web-preview'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { TitledCard } from '@/components/ui/titled-card'
import { getLiandongShopUrl } from '@/lib/liandong-shop'

import type { TopupInfo } from '../types'

type LiandongShopCardProps = {
  topupInfo: TopupInfo | null
}

export function LiandongShopCard(props: LiandongShopCardProps) {
  const { t } = useTranslation()
  const [shopOpen, setShopOpen] = useState(false)
  const info = props.topupInfo
  const shopUrl = getLiandongShopUrl(info?.liandong_shop_url)
  if (
    !info?.enable_liandong_shop ||
    info.payment_compliance_confirmed !== true ||
    info.enable_redemption !== true ||
    !shopUrl
  ) {
    return null
  }

  const name = info.liandong_display_name?.trim() || t('Liandong Shop')

  return (
    <>
      <TitledCard
        title={name}
        description={t(
          'Choose products in the shop, then paste the purchased redemption code below.'
        )}
        icon={<Store aria-hidden='true' />}
        iconTone='success'
        disableHoverEffect
        className='min-w-0'
        titleClassName='break-words'
        action={
          <Button
            variant='outline'
            size='sm'
            nativeButton={false}
            role='link'
            className='w-full gap-2 sm:w-auto'
            render={
              <a href={shopUrl} target='_blank' rel='noopener noreferrer' />
            }
          >
            <ExternalLink className='size-4' aria-hidden='true' />
            {t('Open shop in new tab')}
          </Button>
        }
        contentClassName='space-y-3'
      >
        <p className='text-muted-foreground text-xs'>
          {t(
            'If the shop cannot be displayed or checkout does not work here, open it in a new tab. Payment does not automatically add wallet balance.'
          )}
        </p>
        <Button
          size='lg'
          className='h-10 w-full gap-2 px-5 text-base font-semibold sm:w-auto'
          onClick={() => setShopOpen(true)}
        >
          <Globe className='size-5' aria-hidden='true' />
          {t('Browse the card shop')}
        </Button>
      </TitledCard>
      <Dialog
        open={shopOpen}
        onOpenChange={setShopOpen}
        title={name}
        description={t(
          'If the shop cannot be displayed or checkout does not work here, open it in a new tab. Payment does not automatically add wallet balance.'
        )}
        contentClassName='max-sm:w-[calc(100vw-1.5rem)] sm:max-w-5xl'
      >
        <WebPreview defaultUrl={shopUrl} className='min-w-0 overflow-hidden'>
          {/* The shop is a cross-origin SPA that needs its own first-party storage
              to mount; allow-same-origin restores its real origin while our origin
              stays isolated (no top navigation, referrer still stripped). */}
          <WebPreviewBody
            src={shopUrl}
            title={t('Card shop: {{name}}', { name })}
            className='block h-[75vh] w-full border-0'
            sandbox='allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox'
            referrerPolicy='no-referrer'
            iframeLoading='lazy'
          />
        </WebPreview>
      </Dialog>
    </>
  )
}
