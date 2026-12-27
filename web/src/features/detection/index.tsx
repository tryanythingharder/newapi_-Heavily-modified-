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
import { useNavigate, useSearch } from '@tanstack/react-router'
import { Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { PublicLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { PageTransition } from '@/components/page-transition'
import { Alert, AlertDescription } from '@/components/ui/alert'

import { TargetList } from './components/target-list'
import { TargetPanel } from './components/target-panel'
import { useDetectionOverview } from './hooks/use-detection-overview'
import type { DetectionTargetWithLatest } from './types'

export function Detection() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const search = useSearch({ from: '/detection/' })
  const overviewQuery = useDetectionOverview()

  const overview = overviewQuery.data?.data
  const targets = overview?.targets ?? []

  // URL 指定了 target 就用它，否则默认选中排序最前的目标
  const requestedId = typeof search.target === 'number' ? search.target : null
  const selected =
    targets.find((item) => item.id === requestedId) ?? targets[0] ?? null

  const handleSelect = (target: DetectionTargetWithLatest) => {
    navigate({
      to: '/detection',
      search: (prev) => ({ ...prev, target: target.id }),
    })
  }

  let bodyContent: React.ReactNode = null
  if (overviewQuery.isLoading) {
    bodyContent = (
      <div className='flex flex-1 items-center justify-center'>
        <LoadingState message={t('Loading detection results...')} />
      </div>
    )
  } else if (overviewQuery.isError) {
    bodyContent = (
      <div className='flex flex-1 items-center justify-center'>
        <ErrorState
          title={t('Failed to load detection results')}
          onRetry={() => overviewQuery.refetch()}
        />
      </div>
    )
  } else if (targets.length === 0) {
    bodyContent = (
      <div className='flex flex-1 items-center justify-center'>
        <EmptyState
          title={t('No degradation check targets')}
          description={t(
            'The administrator has not published any check results yet.'
          )}
        />
      </div>
    )
  } else if (selected) {
    bodyContent = (
      <div className='grid min-h-0 flex-1 items-stretch gap-4 lg:grid-cols-[300px_1fr]'>
        <TargetList
          targets={targets}
          selectedId={selected.id}
          onSelect={handleSelect}
        />
        <TargetPanel target={selected} />
      </div>
    )
  }

  return (
    <PublicLayout showMainContainer={false}>
      <PageTransition className='mx-auto flex w-full max-w-[1680px] flex-col gap-4 px-4 pt-[84px] pb-6 sm:px-6 lg:h-svh lg:overflow-hidden xl:px-8'>
        <header className='shrink-0 space-y-2.5'>
          <div className='flex flex-wrap items-end justify-between gap-x-4 gap-y-1.5 border-b-2 border-[#0a0a0a] pb-3 dark:border-white/15'>
            <div className='space-y-1'>
              <div className='flex items-center gap-2 font-mono text-[10.5px] font-bold tracking-[0.14em] text-[#ff4f1f] uppercase'>
                <span className='inline-block size-2 rounded-full bg-[#22c55e]' />
                <span>LIVE MONITOR · /DETECTION</span>
              </div>
              <h1 className='text-2xl font-black tracking-tight sm:text-3xl'>
                {t('Degradation Check')}
              </h1>
            </div>
            <p className='text-muted-foreground max-w-xl text-xs sm:text-sm'>
              {t(
                'Live degradation check results for each user group, so you can tell at a glance whether the channel is running at full strength.'
              )}
            </p>
          </div>
          {overview?.notice ? (
            <Alert className='rounded-xl border-2 border-[#0a0a0a] bg-[#fff8e7] py-2 text-[#0a0a0a] shadow-[3px_3px_0_#0a0a0a] dark:border-white/20 dark:bg-[#232018] dark:text-[#f4f1ea] dark:shadow-none'>
              <Info className='size-4 text-[#ff4f1f]' />
              <AlertDescription className='text-xs font-medium'>
                {overview.notice}
              </AlertDescription>
            </Alert>
          ) : null}
        </header>

        {bodyContent}
      </PageTransition>
    </PublicLayout>
  )
}
