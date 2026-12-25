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
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { useTranslation } from 'react-i18next'

import { DEFAULT_PALETTE } from '@/features/home/fridge/providers'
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
import { ActiveFilters, type ActiveFilter } from './plaza/active-filters'
import { pickFormulaSample } from './plaza/formula-sample'
import { GroupRail } from './plaza/group-rail'
import { PlazaHero } from './plaza/plaza-hero'
import { PlazaShell } from './plaza/plaza-shell'
import { usePlazaMotion } from './plaza/use-plaza-motion'
import { VendorMagnets } from './plaza/vendor-magnets'
import { findMagnet } from './plaza/vendor-palette'

export function Pricing() {
  const { t } = useTranslation()
  const rootRef = useRef<HTMLDivElement>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [selectedModelName, setSelectedModelName] = useState<string | null>(
    null
  )

  const {
    models,
    vendors,
    groupRatio,
    usableGroup,
    endpointMap,
    autoGroups,
    isLoading,
    priceRate,
    usdExchangeRate,
  } = usePricingData()

  const {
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
  } = useFilters(models || [])

  const handleModelClick = useCallback((modelName: string) => {
    setSelectedModelName(modelName)
  }, [])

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

  // The toolbar gets a solid backing once it sticks under the header stickers.
  useEffect(() => {
    const sentinel = sentinelRef.current
    if (!sentinel) return
    const io = new IntersectionObserver(
      ([entry]) => setStuck(!entry.isIntersecting),
      { rootMargin: '-84px 0px 0px 0px' }
    )
    io.observe(sentinel)
    return () => io.disconnect()
  }, [isLoading])

  const resultsKey = [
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

  const vendorMagnet = useMemo(() => {
    if (vendorFilter === FILTER_ALL) return undefined
    const vendor = vendors?.find((v) => v.name === vendorFilter)
    return findMagnet(vendorFilter, vendor?.icon)
  }, [vendorFilter, vendors])
  const doorPalette = vendorMagnet ?? DEFAULT_PALETTE
  const doorStyle = {
    '--door-bg': doorPalette.bg,
    '--door-fg': doorPalette.fg,
    '--door-acc': doorPalette.acc,
  } as CSSProperties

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
        <EmptyState
          searchQuery={searchInput}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={handleClearAll}
        />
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
        onModelClick={handleModelClick}
      />
    )
  }

  if (isLoading) {
    return (
      <PlazaShell>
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
    models: models || [],
    hasActiveFilters,
    onClearFilters: clearFilters,
  }

  return (
    <PlazaShell>
      <div ref={rootRef} className='pz-stack'>
        <section
          className='pz-door pz-door-top'
          style={doorStyle}
          data-vendor={vendorMagnet?.id ?? 'all'}
        >
          <PlazaHero
            modelCount={models?.length || 0}
            vendorCount={
              (vendors || []).filter((v) =>
                (models || []).some((m) => m.vendor_name === v.name)
              ).length
            }
            groupCount={availableGroups.length}
            sample={
              pickFormulaSample(filteredModels) ??
              pickFormulaSample(models || [])
            }
            selectedGroup={groupFilter}
            tokenUnit={tokenUnit}
            showRechargePrice={showRechargePrice}
            rates={{ priceRate, usdExchangeRate }}
            vendorName={vendorFilter === FILTER_ALL ? undefined : vendorFilter}
          />
          <VendorMagnets
            vendors={vendors || []}
            models={models || []}
            value={vendorFilter}
            onChange={setVendorFilter}
          />
        </section>

        <div className='pz-handle' aria-hidden>
          <i />
        </div>

        <section
          className={
            viewMode === VIEW_MODES.TABLE
              ? 'pz-door pz-door-main is-ledger'
              : 'pz-door pz-door-main'
          }
          data-plaza-results
        >
          <GroupRail
            groups={availableGroups}
            groupRatio={groupRatio || {}}
            usableGroup={usableGroup || {}}
            models={models || []}
            value={groupFilter}
            onChange={setGroupFilter}
          />

          <div ref={sentinelRef} className='pz-sentinel' aria-hidden />
          <div className={stuck ? 'pz-bar is-stuck' : 'pz-bar'}>
            <PricingToolbar
              {...sharedFilterProps}
              filteredCount={filteredModels.length}
              totalCount={models?.length}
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
            <ActiveFilters items={activeFilters} onClearAll={handleClearAll} />
          </div>

          <div className='pz-body'>
            <PricingSidebar
              {...sharedFilterProps}
              sections={['quota', 'endpoint', 'tag']}
              className='pz-side'
            />
            <div className='pz-results'>{renderPricingContent()}</div>
          </div>
        </section>
      </div>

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
        />
      )}
    </PlazaShell>
  )
}
