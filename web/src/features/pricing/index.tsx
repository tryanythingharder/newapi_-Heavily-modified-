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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useMediaQuery } from '@/hooks/use-media-query'

import {
  EmptyState,
  LoadingSkeleton,
  ModelCardGrid,
  ModelDetailsDrawer,
  PricingSidebar,
  PricingTable,
  PricingToolbar,
  SearchBar,
} from './components'
import {
  ENDPOINT_TYPES,
  EXCLUDED_GROUPS,
  FILTER_ALL,
  QUOTA_TYPES,
  VIEW_MODES,
  getEndpointTypeLabels,
  getQuotaTypeLabels,
  type EndpointTypeOption,
  type QuotaTypeOption,
} from './constants'
import { useFilters } from './hooks/use-filters'
import { usePricingData } from './hooks/use-pricing-data'
import { filterAndSortModels } from './lib/filters'
import { filterByModelCategory, type ModelCategory } from './lib/model-category'
import { ActiveFilters, type ActiveFilter } from './plaza/active-filters'
import { CategoryTabs } from './plaza/category-tabs'
import {
  ComparePanel,
  CompareTray,
  MAX_COMPARE_MODELS,
} from './plaza/compare-panel'
import { pickFormulaSample } from './plaza/formula-sample'
import { GroupRail } from './plaza/group-rail'
import { PlazaHero } from './plaza/plaza-hero'
import { PlazaShell } from './plaza/plaza-shell'
import { usePlazaMotion } from './plaza/use-plaza-motion'

export function Pricing() {
  const { t } = useTranslation()
  const rootRef = useRef<HTMLDivElement>(null)
  const ctlRef = useRef<HTMLDivElement>(null)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [selectedModelName, setSelectedModelName] = useState<string | null>(
    null
  )
  const [pinnedModelNames, setPinnedModelNames] = useState<string[]>([])
  const [compareOpen, setCompareOpen] = useState(false)

  const {
    models,
    vendors,
    groupRatio,
    usableGroup,
    endpointMap,
    autoGroups,
    modelOrder,
    isLoading,
    isFetching,
    dataUpdatedAt,
    refetch,
    priceRate,
    usdExchangeRate,
  } = usePricingData()

  const {
    categoryFilter,
    mediaSubkindFilter,
    categoryScopedModels,
    setCategoryFilter,
    setMediaSubkindFilter,
    searchInput,
    sortBy,
    vendorFilter,
    groupFilter,
    quotaTypeFilter,
    endpointTypeFilter,
    tagFilter,
    tokenUnit,
    viewMode,
    showRechargePrice,
    setSearchInput,
    setSortBy,
    setVendorFilter,
    setGroupFilter,
    setQuotaTypeFilter,
    setEndpointTypeFilter,
    setTagFilter,
    setTokenUnit,
    setViewMode,
    setShowRechargePrice,
    filteredModels,
    hasActiveFilters,
    activeFilterCount,
    availableTags,
    clearFilters,
    clearSearch,
  } = useFilters(models || [], modelOrder)

  // Models matching everything except groupFilter, so group counts reflect
  // the current category, search & sidebar filters accurately.
  const modelsWithoutGroupFilter = useMemo(
    () =>
      filterAndSortModels(categoryScopedModels, {
        search: searchInput,
        vendor: vendorFilter,
        group: FILTER_ALL,
        quotaType: quotaTypeFilter,
        endpointType: endpointTypeFilter,
        tag: tagFilter,
        sortBy,
      }),
    [
      categoryScopedModels,
      searchInput,
      vendorFilter,
      quotaTypeFilter,
      endpointTypeFilter,
      tagFilter,
      sortBy,
    ]
  )

  // When searching inside LLM or Media and getting 0 results, check whether the
  // sibling category has matches so users can switch with 1 click.
  const crossCategoryMatches = useMemo(() => {
    if (!searchInput.trim() || categoryFilter === 'all') return null
    const otherCategory: ModelCategory =
      categoryFilter === 'llm' ? 'media' : 'llm'
    const otherScoped = filterByModelCategory(models || [], otherCategory)
    const count = filterAndSortModels(otherScoped, {
      search: searchInput,
      vendor: FILTER_ALL,
      group: FILTER_ALL,
      quotaType: QUOTA_TYPES.ALL,
      endpointType: ENDPOINT_TYPES.ALL,
      tag: FILTER_ALL,
      sortBy,
    }).length
    return count > 0 ? { category: otherCategory, count } : null
  }, [categoryFilter, models, searchInput, sortBy])

  const handleModelClick = useCallback((modelName: string) => {
    setSelectedModelName(modelName)
  }, [])

  const handleTogglePin = useCallback(
    (modelName: string) => {
      setPinnedModelNames((prev) => {
        if (prev.includes(modelName)) {
          const next = prev.filter((name) => name !== modelName)
          if (next.length < 2) setCompareOpen(false)
          return next
        }
        if (prev.length >= MAX_COMPARE_MODELS) {
          toast.info(
            t('You can compare up to {{max}} models at a time.', {
              max: MAX_COMPARE_MODELS,
            })
          )
          return prev
        }
        return [...prev, modelName]
      })
    },
    [t]
  )

  const handleClearPins = useCallback(() => {
    setPinnedModelNames([])
    setCompareOpen(false)
  }, [])

  const pinnedModels = useMemo(() => {
    if (!models || pinnedModelNames.length === 0) return []
    const byName = new Map(models.map((m) => [m.model_name, m]))
    return pinnedModelNames
      .map((name) => byName.get(name))
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
  }, [models, pinnedModelNames])

  const selectedModel = useMemo(
    () =>
      selectedModelName
        ? (models || []).find(
            (model) => model.model_name === selectedModelName
          ) || null
        : null,
    [models, selectedModelName]
  )

  const availableGroups = useMemo(
    () =>
      Object.keys(usableGroup || {}).filter(
        (g) => !EXCLUDED_GROUPS.includes(g)
      ),
    [usableGroup]
  )

  const handleClearAll = useCallback(() => {
    clearFilters()
    clearSearch()
  }, [clearFilters, clearSearch])

  // Keep --ctlH synced to the sticky controls bar height so sidebar & table
  // headers align snugly right underneath it.
  useEffect(() => {
    const el = ctlRef.current
    const root = rootRef.current
    if (!el || !root) return
    const update = () => {
      root.style.setProperty('--ctlH', `${el.offsetHeight}px`)
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [isLoading])

  const resultsKey = [
    categoryFilter,
    mediaSubkindFilter,
    viewMode,
    filteredModels.length,
    filteredModels[0]?.model_name,
    vendorFilter,
    groupFilter,
    quotaTypeFilter,
    endpointTypeFilter,
    tagFilter,
    sortBy,
  ].join('|')
  usePlazaMotion(rootRef, isLoading ? 'loading' : resultsKey, reducedMotion)

  const quotaLabels = getQuotaTypeLabels(t)
  const endpointLabels = getEndpointTypeLabels(t)
  const activeFilters: ActiveFilter[] = []
  if (searchInput) {
    activeFilters.push({
      key: 'search',
      kind: t('Search'),
      label: searchInput,
      onRemove: clearSearch,
    })
  }
  if (vendorFilter !== FILTER_ALL) {
    activeFilters.push({
      key: 'vendor',
      kind: t('Vendor'),
      label: vendorFilter,
      onRemove: () => setVendorFilter(FILTER_ALL),
    })
  }
  if (groupFilter !== FILTER_ALL) {
    activeFilters.push({
      key: 'group',
      kind: t('Group'),
      label: `${usableGroup?.[groupFilter]?.desc || groupFilter} ×${
        groupRatio?.[groupFilter] ?? 1
      }`,
      onRemove: () => setGroupFilter(FILTER_ALL),
    })
  }
  if (quotaTypeFilter !== QUOTA_TYPES.ALL) {
    activeFilters.push({
      key: 'quota',
      kind: t('Type'),
      label: quotaLabels[quotaTypeFilter as QuotaTypeOption] ?? quotaTypeFilter,
      onRemove: () => setQuotaTypeFilter(QUOTA_TYPES.ALL),
    })
  }
  if (endpointTypeFilter !== ENDPOINT_TYPES.ALL) {
    activeFilters.push({
      key: 'endpoint',
      kind: t('Endpoint'),
      label:
        endpointLabels[endpointTypeFilter as EndpointTypeOption] ??
        endpointTypeFilter,
      onRemove: () => setEndpointTypeFilter(ENDPOINT_TYPES.ALL),
    })
  }
  if (tagFilter !== FILTER_ALL) {
    activeFilters.push({
      key: 'tag',
      kind: t('Tag'),
      label: tagFilter,
      onRemove: () => setTagFilter(FILTER_ALL),
    })
  }

  const renderPricingContent = () => {
    if (filteredModels.length === 0) {
      return (
        <div className='space-y-3'>
          {crossCategoryMatches && (
            <div className='pz-cross-hint'>
              <span>
                {t(
                  'Found {{count}} matching models in "{{category}}" — switch tab to view them.',
                  {
                    count: crossCategoryMatches.count,
                    category:
                      crossCategoryMatches.category === 'media'
                        ? t('Image, Video, Audio & Task Models')
                        : t('LLM Models'),
                  }
                )}
              </span>
              <button
                type='button'
                className='pz-cross-btn'
                onClick={() => setCategoryFilter(crossCategoryMatches.category)}
              >
                {t('Switch category')}
              </button>
            </div>
          )}
          <EmptyState
            searchQuery={searchInput}
            hasActiveFilters={hasActiveFilters}
            onClearFilters={handleClearAll}
          />
        </div>
      )
    }

    if (viewMode === VIEW_MODES.CARD) {
      return (
        <ModelCardGrid
          models={filteredModels}
          onModelClick={handleModelClick}
          priceRate={priceRate}
          usdExchangeRate={usdExchangeRate}
          tokenUnit={tokenUnit}
          showRechargePrice={showRechargePrice}
          selectedGroup={groupFilter}
          usableGroup={usableGroup}
          pinnedModelNames={pinnedModelNames}
          onTogglePin={handleTogglePin}
        />
      )
    }

    return (
      <PricingTable
        models={filteredModels}
        priceRate={priceRate}
        usdExchangeRate={usdExchangeRate}
        tokenUnit={tokenUnit}
        showRechargePrice={showRechargePrice}
        selectedGroup={groupFilter}
        groupRatio={groupRatio}
        pinnedModelNames={pinnedModelNames}
        onTogglePin={handleTogglePin}
        onModelClick={handleModelClick}
      />
    )
  }

  if (isLoading) {
    return (
      <PlazaShell unit={tokenUnit}>
        <LoadingSkeleton viewMode={viewMode} />
      </PlazaShell>
    )
  }

  const sharedFilterProps = {
    quotaTypeFilter,
    endpointTypeFilter,
    vendorFilter,
    groupFilter,
    tagFilter,
    onQuotaTypeChange: setQuotaTypeFilter,
    onEndpointTypeChange: setEndpointTypeFilter,
    onVendorChange: setVendorFilter,
    onGroupChange: setGroupFilter,
    onTagChange: setTagFilter,
    vendors: vendors || [],
    groups: availableGroups,
    groupRatios: groupRatio,
    tags: availableTags,
    models: categoryScopedModels,
    hasActiveFilters,
    onClearFilters: clearFilters,
  }

  const formulaSample =
    selectedModel && pickFormulaSample([selectedModel])
      ? selectedModel
      : (pickFormulaSample(filteredModels) ??
        pickFormulaSample(categoryScopedModels) ??
        pickFormulaSample(models || []))

  return (
    <PlazaShell unit={tokenUnit}>
      <div ref={rootRef} className='pz-root'>
        <PlazaHero
          modelCount={models?.length || 0}
          vendorCount={
            (vendors || []).filter((v) =>
              (models || []).some((m) => m.vendor_name === v.name)
            ).length
          }
          groupCount={availableGroups.length}
          sample={formulaSample}
          selectedGroup={groupFilter}
          tokenUnit={tokenUnit}
          showRechargePrice={showRechargePrice}
          rates={{ priceRate, usdExchangeRate }}
          vendorName={vendorFilter === FILTER_ALL ? undefined : vendorFilter}
          dataUpdatedAt={dataUpdatedAt}
          isFetching={isFetching}
          onRefresh={() => {
            void refetch()
          }}
        />

        <div className='pz-cat-band'>
          <div className='pz-wrap'>
            <CategoryTabs
              models={models || []}
              category={categoryFilter}
              mediaSubkind={mediaSubkindFilter}
              onCategoryChange={setCategoryFilter}
              onMediaSubkindChange={setMediaSubkindFilter}
            />
          </div>
        </div>

        <div ref={ctlRef} className='pz-ctl'>
          <div className='pz-wrap'>
            <PricingToolbar
              {...sharedFilterProps}
              filteredCount={filteredModels.length}
              totalCount={categoryScopedModels.length}
              sortBy={sortBy}
              onSortChange={setSortBy}
              tokenUnit={tokenUnit}
              onTokenUnitChange={setTokenUnit}
              showRechargePrice={showRechargePrice}
              onRechargePriceChange={setShowRechargePrice}
              viewMode={viewMode}
              onViewModeChange={setViewMode}
              activeFilterCount={activeFilterCount}
              leading={
                <SearchBar
                  value={searchInput}
                  onChange={setSearchInput}
                  onClear={clearSearch}
                  placeholder={t(
                    'Search model name, provider, endpoint, or tag...'
                  )}
                />
              }
            />

            <GroupRail
              groups={availableGroups}
              groupRatio={groupRatio || {}}
              usableGroup={usableGroup || {}}
              models={categoryScopedModels}
              scopedModels={modelsWithoutGroupFilter}
              value={groupFilter}
              onChange={setGroupFilter}
            />

            <ActiveFilters items={activeFilters} onClearAll={handleClearAll} />
          </div>
        </div>

        <div className='pz-wrap'>
          <div className='pz-body' data-plaza-results>
            <PricingSidebar
              {...sharedFilterProps}
              sections={['quota', 'vendor', 'tag', 'endpoint']}
              className='pz-side-desk'
            />
            <section className='pz-results'>{renderPricingContent()}</section>
          </div>
        </div>
      </div>

      <CompareTray
        pinnedModels={pinnedModels}
        onRemove={handleTogglePin}
        onClear={handleClearPins}
        onOpenCompare={() => setCompareOpen(true)}
      />

      <ComparePanel
        open={compareOpen}
        onOpenChange={setCompareOpen}
        models={pinnedModels}
        selectedGroup={groupFilter}
        usableGroup={usableGroup || {}}
        tokenUnit={tokenUnit}
        showRechargePrice={showRechargePrice}
        priceRate={priceRate}
        usdExchangeRate={usdExchangeRate}
        onSelectModel={handleModelClick}
      />

      {selectedModel && (
        <ModelDetailsDrawer
          open={Boolean(selectedModel)}
          onOpenChange={(open) => {
            if (!open) setSelectedModelName(null)
          }}
          model={selectedModel}
          groupRatio={groupRatio || {}}
          usableGroup={usableGroup || {}}
          endpointMap={
            (endpointMap as Record<
              string,
              { path?: string; method?: string }
            >) || {}
          }
          autoGroups={autoGroups || []}
          priceRate={priceRate ?? 1}
          usdExchangeRate={usdExchangeRate ?? 1}
          tokenUnit={tokenUnit}
          showRechargePrice={showRechargePrice}
          selectedGroup={groupFilter}
          pinned={pinnedModelNames.includes(selectedModel.model_name)}
          onTogglePin={handleTogglePin}
        />
      )}
    </PlazaShell>
  )
}
