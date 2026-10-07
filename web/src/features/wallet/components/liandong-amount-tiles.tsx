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
import { ArrowUpRight, Ticket } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/format'

export type LiandongAmountTile = {
  amount: number
  url: string
}

type LiandongAmountTilesProps = {
  shopName: string
  tiles: LiandongAmountTile[]
  onSelect: (tile: LiandongAmountTile) => void
  onBrowseShop: () => void
}

/**
 * Quick-amount tiles for the embedded card shop. Each tile deep-links into a
 * fixed product page; purchase still settles through manual redemption.
 */
export function LiandongAmountTiles({
  shopName,
  tiles,
  onSelect,
  onBrowseShop,
}: LiandongAmountTilesProps) {
  const { t } = useTranslation()
  if (tiles.length === 0) {
    return null
  }

  return (
    <div className='space-y-2.5 sm:space-y-3'>
      <div className='flex items-center justify-between gap-2'>
        <div className='flex items-center gap-2'>
          <span className='flex size-5 items-center justify-center rounded-md bg-primary/10 text-primary'>
            <Ticket className='h-3.5 w-3.5' aria-hidden='true' />
          </span>
          <span className='text-foreground text-sm font-bold'>
            {t('Buy a redemption code')}
          </span>
        </div>
        <Button
          variant='link'
          size='sm'
          className='h-auto p-0 text-xs font-semibold'
          onClick={onBrowseShop}
        >
          {t('Browse all of {{shop}}', { shop: shopName })}
        </Button>
      </div>
      <div className='grid grid-cols-2 gap-1.5 sm:gap-3 md:grid-cols-4'>
        {tiles.map((tile) => (
          <Button
            key={tile.amount}
            variant='outline'
            aria-label={t('Buy {{amount}} credit in {{shop}}', {
              amount: tile.amount,
              shop: shopName,
            })}
            className='group flex min-h-16 flex-col items-start rounded-lg bg-card px-3 py-2.5 text-left whitespace-normal transition-colors hover:border-primary hover:bg-primary/5 sm:min-h-[72px] sm:p-4 dark:bg-input/30 dark:hover:bg-input/50'
            onClick={() => onSelect(tile)}
          >
            <div className='flex w-full items-center justify-between gap-1'>
              <div className='text-foreground text-xl font-black tabular-nums sm:text-2xl'>
                {formatNumber(tile.amount)}
              </div>
              <ArrowUpRight className='text-muted-foreground group-hover:text-primary size-4 shrink-0 transition-colors' />
            </div>
            <div className='text-muted-foreground mt-1.5 w-full text-xs font-medium sm:mt-2'>
              {t('Buy in shop')}
            </div>
          </Button>
        ))}
      </div>
    </div>
  )
}
