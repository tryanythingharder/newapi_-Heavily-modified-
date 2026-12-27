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
import { memo, useMemo, useState } from 'react'

import { useMediaQuery } from '@/hooks/use-media-query'

import { DEFAULT_PRICING_PAGE_SIZE, DEFAULT_TOKEN_UNIT } from '../constants'
import { usePerfMap } from '../hooks/use-perf-map'
import { PlazaPager } from '../plaza/plaza-pager'
import type { PricingModel, TokenUnit } from '../types'
import { ModelCard } from './model-card'

export interface ModelCardGridProps {
  models: PricingModel[]
  onModelClick: (modelName: string) => void
  priceRate?: number
  usdExchangeRate?: number
  tokenUnit?: TokenUnit
  showRechargePrice?: boolean
  selectedGroup?: string
  usableGroup?: Record<string, { desc: string; ratio: number }>
  pinnedModelNames?: string[]
  onTogglePin?: (modelName: string) => void
}

export const ModelCardGrid = memo(function ModelCardGrid(
  props: ModelCardGridProps
) {
  const listKey = useMemo(
    () =>
      `${props.models.length}:${props.models[0]?.model_name ?? ''}:${props.models.at(-1)?.model_name ?? ''}:${props.selectedGroup ?? ''}`,
    [props.models, props.selectedGroup]
  )
  const [pageState, setPageState] = useState({ key: listKey, page: 1 })
  const page = pageState.key === listKey ? pageState.page : 1
  const setPage = (next: number) => setPageState({ key: listKey, page: next })
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const pageSize = DEFAULT_PRICING_PAGE_SIZE
  const tokenUnit = props.tokenUnit ?? DEFAULT_TOKEN_UNIT
  const totalPages = Math.max(1, Math.ceil(props.models.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pinnedSet = useMemo(
    () => new Set(props.pinnedModelNames ?? []),
    [props.pinnedModelNames]
  )

  const pagedModels = useMemo(() => {
    const start = (currentPage - 1) * pageSize
    return props.models.slice(start, start + pageSize)
  }, [currentPage, pageSize, props.models])
  const perfMap = usePerfMap(pagedModels.map((model) => model.model_name || ''))

  if (props.models.length === 0) {
    return null
  }

  return (
    <div className='pz-grid-wrap'>
      <div
        className='pz-grid grid grid-cols-1 gap-5 min-[1400px]:grid-cols-4 md:grid-cols-2 xl:grid-cols-3'
        data-page={currentPage}
      >
        {pagedModels.map((model) => (
          <ModelCard
            key={model.id ?? model.model_name}
            model={model}
            tokenUnit={tokenUnit}
            priceRate={props.priceRate}
            usdExchangeRate={props.usdExchangeRate}
            showRechargePrice={props.showRechargePrice}
            selectedGroup={props.selectedGroup}
            usableGroup={props.usableGroup}
            perf={perfMap.get(model.model_name || '')}
            pinned={pinnedSet.has(model.model_name || '')}
            onTogglePin={props.onTogglePin}
            reducedMotion={reducedMotion}
            onClick={props.onModelClick}
          />
        ))}
      </div>

      {totalPages > 1 && (
        <PlazaPager
          page={currentPage}
          totalPages={totalPages}
          totalItems={props.models.length}
          pageSize={pageSize}
          onPageChange={setPage}
        />
      )}
    </div>
  )
})
