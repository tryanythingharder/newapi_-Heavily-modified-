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

import { PublicLayout } from '@/components/layout'
import { PageTransition } from '@/components/page-transition'
import { EmptyState } from '@/components/empty-state'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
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

  return (
    <PublicLayout showMainContainer={false}>
      <PageTransition className='mx-auto flex w-full max-w-[1800px] flex-col gap-4 px-3 pt-[72px] pb-4 sm:px-6 lg:h-svh lg:overflow-hidden xl:px-8'>
        <header className='shrink-0 space-y-2'>
          <div className='flex flex-wrap items-baseline gap-x-3 gap-y-1'>
            <h1 className='text-xl font-semibold tracking-tight sm:text-2xl'>
              {t('Degradation Check')}
            </h1>
            <p className='text-muted-foreground text-sm'>
              {t(
                'Live degradation check results for each user group, so you can tell at a glance whether the channel is running at full strength.'
              )}
            </p>
          </div>
          {overview?.notice ? (
            <Alert className='py-2'>
              <Info className='size-4' />
              <AlertDescription className='text-xs'>
                {overview.notice}
              </AlertDescription>
            </Alert>
          ) : null}
        </header>

        {overviewQuery.isLoading ? (
          <div className='flex flex-1 items-center justify-center'>
            <LoadingState message={t('Loading detection results...')} />
          </div>
        ) : overviewQuery.isError ? (
          <div className='flex flex-1 items-center justify-center'>
            <ErrorState
              title={t('Failed to load detection results')}
              onRetry={() => overviewQuery.refetch()}
            />
          </div>
        ) : targets.length === 0 ? (
          <div className='flex flex-1 items-center justify-center'>
            <EmptyState
              title={t('No degradation check targets')}
              description={t(
                'The administrator has not published any check results yet.'
              )}
            />
          </div>
        ) : selected ? (
          <div className='grid min-h-0 flex-1 items-stretch gap-4 lg:grid-cols-[300px_1fr]'>
            <TargetList
              targets={targets}
              selectedId={selected.id}
              onSelect={handleSelect}
            />
            <TargetPanel target={selected} />
          </div>
        ) : null}
      </PageTransition>
    </PublicLayout>
  )
}
