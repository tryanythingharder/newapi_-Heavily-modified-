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
import { Dialog } from '@base-ui/react/dialog'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CheckCheck,
  Clock,
  Layers,
  Megaphone,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { RichContent } from '@/components/rich-content'
import { useModelUpdates } from '@/hooks/use-model-updates'
import { useNotifications } from '@/hooks/use-notifications'
import { useStatus } from '@/hooks/use-status'
import {
  getAnnouncementRenderKey,
  getRelativeTime,
  type AnnouncementItem,
} from '@/lib/announcements'
import { getLobeIcon } from '@/lib/lobe-icon'
import type {
  ModelChangeType,
  ModelChangelogEntry,
} from '@/lib/model-changelog'
import { formatDateTimeObject } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useModelUpdatesStore } from '@/stores/model-updates-store'

const SUPPRESSED_PATH_PREFIXES = [
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password',
  '/oauth',
  '/2fa',
  '/otp',
  '/401',
  '/403',
  '/404',
  '/429',
  '/500',
  '/503',
]

function isSuppressedPath(pathname: string): boolean {
  return SUPPRESSED_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )
}

function getChangeBadgeMeta(
  type: ModelChangeType,
  deltaPct: number | undefined,
  t: (key: string, opts?: Record<string, unknown>) => string
): {
  label: string
  className: string
  icon: React.ReactNode
} {
  switch (type) {
    case 'new':
      return {
        label: t('New Launch'),
        className: 'bg-[#ff4f1f] text-white border-[#ff4f1f]/30',
        icon: <Sparkles className='size-3' aria-hidden='true' />,
      }
    case 'price_drop':
      return {
        label:
          typeof deltaPct === 'number' && deltaPct < 0
            ? `${t('Price Drop')} ${deltaPct}%`
            : t('Price Drop'),
        className:
          'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        icon: <TrendingDown className='size-3' aria-hidden='true' />,
      }
    case 'price_up':
      return {
        label:
          typeof deltaPct === 'number' && deltaPct > 0
            ? `${t('Price Update')} +${deltaPct}%`
            : t('Price Update'),
        className:
          'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
        icon: <TrendingUp className='size-3' aria-hidden='true' />,
      }
    case 'deprecated':
      return {
        label: t('Offline / Removed'),
        className:
          'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
        icon: <AlertTriangle className='size-3' aria-hidden='true' />,
      }
    case 'group_update':
      return {
        label: t('New Groups'),
        className:
          'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
        icon: <Layers className='size-3' aria-hidden='true' />,
      }
  }
}

function getAnnouncementToneClass(type?: string): string {
  switch (type) {
    case 'error':
      return 'border-rose-500/35 bg-rose-500/8 text-rose-700 dark:text-rose-300'
    case 'warning':
      return 'border-amber-500/35 bg-amber-500/8 text-amber-800 dark:text-amber-300'
    case 'success':
      return 'border-emerald-500/35 bg-emerald-500/8 text-emerald-700 dark:text-emerald-300'
    case 'ongoing':
      return 'border-sky-500/35 bg-sky-500/8 text-sky-700 dark:text-sky-300'
    default:
      return 'border-[var(--fx-rule,rgba(20,20,19,0.12))] bg-[var(--fx-stone,#efeae1)]/60 text-foreground'
  }
}

export function SiteBroadcastModal() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const pathname = useRouterState({
    select: (s) => s.location.pathname,
  })
  const suppressed = isSuppressedPath(pathname)

  const { status } = useStatus()
  const notifications = useNotifications()
  const modelUpdates = useModelUpdates(!suppressed)
  const openModalSignal = useModelUpdatesStore((s) => s.openModalSignal)
  const requestedTab = useModelUpdatesStore((s) => s.requestedTab)

  const [dismissedSignal, setDismissedSignal] = useState(0)
  const [sessionClosed, setSessionClosed] = useState(false)
  const [tabSelection, setTabSelection] = useState<{
    signal: number
    tab: 'notice' | 'models'
  } | null>(null)

  const hasNoticeContent = Boolean(
    notifications.notice || notifications.announcements.length > 0
  )
  const hasModelUpdates = modelUpdates.entries.length > 0

  const hasUnreadNotice =
    notifications.unreadNoticeCount > 0 ||
    notifications.unreadAnnouncementsCount > 0
  const hasUnreadModels = modelUpdates.hasUnread

  const noticeForceConfirm = Boolean(
    (status as Record<string, unknown> | undefined)?.notice_force_confirm &&
    hasUnreadNotice
  )

  const manualOpen = openModalSignal > dismissedSignal

  const shouldAutoOpen =
    !suppressed &&
    !sessionClosed &&
    !notifications.loading &&
    ((hasUnreadNotice &&
      (!notifications.isNoticeClosed || noticeForceConfirm)) ||
      (hasUnreadModels && !modelUpdates.isDismissedToday))

  const isOpen = manualOpen || shouldAutoOpen

  const defaultTab: 'notice' | 'models' = (() => {
    if (manualOpen && requestedTab) return requestedTab
    if (hasUnreadNotice) return 'notice'
    if (hasUnreadModels) return 'models'
    if (hasNoticeContent) return 'notice'
    if (hasModelUpdates) return 'models'
    return 'notice'
  })()

  const activeTab: 'notice' | 'models' =
    tabSelection && tabSelection.signal === openModalSignal
      ? tabSelection.tab
      : defaultTab

  const setActiveTab = (tab: 'notice' | 'models') => {
    setTabSelection({ signal: openModalSignal, tab })
  }

  const countsByType = useMemo(() => {
    let added = 0
    let priceDrop = 0
    let priceUp = 0
    let deprecated = 0
    let groups = 0
    for (const item of modelUpdates.entries) {
      if (item.changeType === 'new') added += 1
      else if (item.changeType === 'price_drop') priceDrop += 1
      else if (item.changeType === 'price_up') priceUp += 1
      else if (item.changeType === 'deprecated') deprecated += 1
      else if (item.changeType === 'group_update') groups += 1
    }
    return { added, priceDrop, priceUp, deprecated, groups }
  }, [modelUpdates.entries])

  if (!isOpen) return null

  const totalPending =
    notifications.unreadNoticeCount +
    notifications.unreadAnnouncementsCount +
    modelUpdates.unreadCount

  const handleConfirmAll = () => {
    notifications.acknowledgeAll()
    modelUpdates.acknowledge()
    setDismissedSignal(openModalSignal)
    setSessionClosed(true)
    setTabSelection(null)
  }

  const handleDismissToday = () => {
    if (noticeForceConfirm) return
    notifications.dismissNoticeForToday()
    modelUpdates.dismissForToday()
    setDismissedSignal(openModalSignal)
    setSessionClosed(true)
    setTabSelection(null)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) return
    if (noticeForceConfirm) return
    setDismissedSignal(openModalSignal)
    setSessionClosed(true)
    setTabSelection(null)
  }

  const handleInspectModel = (entry: ModelChangelogEntry) => {
    handleConfirmAll()
    void navigate({
      to: '/pricing/$modelId',
      params: { modelId: encodeURIComponent(entry.modelName) },
    })
  }

  const announcements = notifications.announcements as AnnouncementItem[]

  return (
    <Dialog.Root open={isOpen} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className='fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px] transition-opacity' />
        <Dialog.Popup
          aria-describedby='site-broadcast-desc'
          className='fixed top-1/2 left-1/2 z-50 flex max-h-[min(86svh,760px)] w-[min(680px,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[22px] border border-[var(--fx-hair2,rgba(20,20,19,0.18))] bg-[#f4f1ea] text-[#141413] shadow-[0_28px_72px_rgba(0,0,0,0.42)] outline-none dark:border-white/14 dark:bg-[#191918] dark:text-[#f4f1ea]'
        >
          {/* Top Plume Matte Obsidian Header */}
          <div className='relative bg-[#141413] px-5 pt-4 pb-3.5 text-[#f4f1ea]'>
            <div className='flex items-start justify-between gap-3'>
              <div>
                <div className='flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] text-[#ff4f1f] uppercase'>
                  <span className='inline-block size-2 rounded-full bg-[#5ee39a] shadow-[0_0_8px_#5ee39a]' />
                  <span>PLATFORM BRIEFING</span>
                  {totalPending > 0 && (
                    <span className='rounded-full bg-[#ff4f1f] px-2 py-0.5 text-[9.5px] font-bold text-white'>
                      {t('{{count}} unread', { count: totalPending })}
                    </span>
                  )}
                </div>
                <Dialog.Title className='mt-1.5 text-lg font-bold tracking-tight text-[#f4f1ea]'>
                  {t('Platform Announcements & Model Updates')}
                </Dialog.Title>
                <Dialog.Description
                  id='site-broadcast-desc'
                  className='mt-0.5 text-xs text-[#f4f1ea]/65'
                >
                  {noticeForceConfirm
                    ? t(
                        'Please read and confirm the notice below before continuing.'
                      )
                    : t(
                        'Latest system notices, new model launches, and pricing updates.'
                      )}
                </Dialog.Description>
              </div>
              {!noticeForceConfirm && (
                <button
                  type='button'
                  onClick={() => handleOpenChange(false)}
                  aria-label={t('Close')}
                  className='inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/12 bg-white/8 text-[#f4f1ea]/75 transition-colors hover:bg-white/16 hover:text-white'
                >
                  <X className='size-4' aria-hidden='true' />
                </button>
              )}
            </div>

            {/* Dual-Tab Selector */}
            <div className='mt-3.5 grid grid-cols-2 gap-2'>
              <button
                type='button'
                onClick={() => setActiveTab('notice')}
                className={cn(
                  'flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all',
                  activeTab === 'notice'
                    ? 'border-[#ff4f1f] bg-[#ff4f1f] text-white shadow-sm'
                    : 'border-white/12 bg-white/6 text-[#f4f1ea]/75 hover:bg-white/12'
                )}
              >
                <Megaphone className='size-3.5' aria-hidden='true' />
                <span>{t('System Announcements')}</span>
                {hasUnreadNotice && (
                  <span className='rounded-full bg-black/25 px-1.5 py-0.5 font-mono text-[10px]'>
                    {notifications.unreadNoticeCount +
                      notifications.unreadAnnouncementsCount}
                  </span>
                )}
              </button>

              <button
                type='button'
                onClick={() => setActiveTab('models')}
                className={cn(
                  'flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-all',
                  activeTab === 'models'
                    ? 'border-[#ff4f1f] bg-[#ff4f1f] text-white shadow-sm'
                    : 'border-white/12 bg-white/6 text-[#f4f1ea]/75 hover:bg-white/12'
                )}
              >
                <Sparkles className='size-3.5' aria-hidden='true' />
                <span>{t('Model Launches & Changes')}</span>
                {modelUpdates.entries.length > 0 && (
                  <span className='rounded-full bg-black/25 px-1.5 py-0.5 font-mono text-[10px]'>
                    {modelUpdates.entries.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className='min-h-0 flex-1 overflow-y-auto px-5 py-4'>
            {activeTab === 'notice' ? (
              <div className='space-y-4'>
                {notifications.notice ? (
                  <div className='rounded-2xl border border-black/10 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#222220]'>
                    <div className='mb-2 flex items-center gap-2 font-mono text-[10.5px] font-semibold tracking-wider text-[#ff4f1f] uppercase'>
                      <Bell className='size-3.5' aria-hidden='true' />
                      <span>{t('System Notice')}</span>
                    </div>
                    <div className='text-sm leading-relaxed'>
                      <RichContent breaks content={notifications.notice} />
                    </div>
                  </div>
                ) : null}

                {announcements.length > 0 ? (
                  <div className='space-y-2.5'>
                    <div className='font-mono text-[10.5px] font-semibold tracking-wider text-neutral-500 uppercase dark:text-neutral-400'>
                      {t('Announcement Timeline')}
                    </div>
                    {announcements.map((item) => {
                      const pubDate = item.publishDate
                        ? new Date(item.publishDate)
                        : null
                      const rel = pubDate ? getRelativeTime(pubDate, t) : ''
                      const abs = pubDate ? formatDateTimeObject(pubDate) : ''
                      return (
                        <div
                          key={getAnnouncementRenderKey(item)}
                          className={cn(
                            'rounded-xl border p-3.5',
                            getAnnouncementToneClass(item.type)
                          )}
                        >
                          <div className='text-sm leading-relaxed font-medium'>
                            <RichContent breaks content={item.content || ''} />
                          </div>
                          {item.extra ? (
                            <div className='mt-1.5 text-xs opacity-80'>
                              <RichContent breaks content={item.extra} />
                            </div>
                          ) : null}
                          {abs ? (
                            <div className='mt-2 flex items-center gap-1.5 font-mono text-[10.5px] opacity-65'>
                              <Clock className='size-3' aria-hidden='true' />
                              <span>
                                {rel ? `${rel} · ` : ''}
                                {abs}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                ) : null}

                {!hasNoticeContent && (
                  <div className='rounded-2xl border border-dashed border-black/15 py-10 text-center text-sm text-neutral-500 dark:border-white/15 dark:text-neutral-400'>
                    {t('No announcements at this time')}
                  </div>
                )}
              </div>
            ) : (
              <div className='space-y-3.5'>
                {/* Summary Pill Strip */}
                {modelUpdates.entries.length > 0 && (
                  <div className='flex flex-wrap items-center gap-2'>
                    {countsByType.added > 0 && (
                      <span className='inline-flex items-center gap-1 rounded-full bg-[#ff4f1f] px-2.5 py-1 font-mono text-[11px] font-bold text-white'>
                        <Sparkles className='size-3' aria-hidden='true' />
                        {t('New Launch')} {countsByType.added}
                      </span>
                    )}
                    {countsByType.priceDrop > 0 && (
                      <span className='inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300'>
                        <TrendingDown className='size-3' aria-hidden='true' />
                        {t('Price Drop')} {countsByType.priceDrop}
                      </span>
                    )}
                    {countsByType.priceUp > 0 && (
                      <span className='inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-800 dark:text-amber-300'>
                        <TrendingUp className='size-3' aria-hidden='true' />
                        {t('Price Update')} {countsByType.priceUp}
                      </span>
                    )}
                    {countsByType.deprecated > 0 && (
                      <span className='inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-1 font-mono text-[11px] font-bold text-rose-700 dark:text-rose-300'>
                        <AlertTriangle className='size-3' aria-hidden='true' />
                        {t('Offline / Removed')} {countsByType.deprecated}
                      </span>
                    )}
                    {countsByType.groups > 0 && (
                      <span className='inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-1 font-mono text-[11px] font-bold text-sky-700 dark:text-sky-300'>
                        <Layers className='size-3' aria-hidden='true' />
                        {t('New Groups')} {countsByType.groups}
                      </span>
                    )}
                  </div>
                )}

                {modelUpdates.entries.length > 0 ? (
                  <div className='space-y-2.5'>
                    {modelUpdates.entries.map((entry) => {
                      const badge = getChangeBadgeMeta(
                        entry.changeType,
                        entry.deltaPct,
                        t
                      )
                      const iconNode = entry.icon
                        ? getLobeIcon(entry.icon, 18)
                        : null
                      let priceNode: React.ReactNode = null
                      if (entry.oldPriceText && entry.newPriceText) {
                        priceNode = (
                          <span>
                            <s className='opacity-65'>{entry.oldPriceText}</s> →{' '}
                            <strong className='text-[#ff4f1f]'>
                              {entry.newPriceText}
                            </strong>
                          </span>
                        )
                      } else if (entry.newPriceText) {
                        priceNode = (
                          <span>
                            {t('Reference price')}:{' '}
                            <strong className='text-foreground'>
                              {entry.newPriceText}
                            </strong>
                          </span>
                        )
                      }
                      return (
                        <div
                          key={entry.id}
                          className='flex flex-col gap-2.5 rounded-2xl border border-black/10 bg-white p-3.5 shadow-xs transition-colors hover:border-[#ff4f1f]/45 sm:flex-row sm:items-center sm:justify-between dark:border-white/10 dark:bg-[#222220]'
                        >
                          <div className='min-w-0 flex-1'>
                            <div className='flex flex-wrap items-center gap-2'>
                              <span className='inline-flex size-6 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-[#f4f1ea] text-xs font-bold dark:border-white/12 dark:bg-[#141413]'>
                                {iconNode ??
                                  entry.modelName.charAt(0).toUpperCase()}
                              </span>
                              <span className='truncate font-mono text-sm font-bold'>
                                {entry.modelName}
                              </span>
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold',
                                  badge.className
                                )}
                              >
                                {badge.icon}
                                {badge.label}
                              </span>
                            </div>

                            {entry.summary ? (
                              <p className='mt-1.5 text-xs text-neutral-600 dark:text-neutral-300'>
                                {entry.summary}
                              </p>
                            ) : null}

                            <div className='mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-neutral-500 dark:text-neutral-400'>
                              {priceNode}
                              {entry.addedGroups &&
                              entry.addedGroups.length > 0 ? (
                                <span>+{entry.addedGroups.join(', ')}</span>
                              ) : null}
                            </div>
                          </div>

                          <div className='flex shrink-0 items-center gap-1.5'>
                            <CopyButton
                              value={entry.modelName}
                              variant='outline'
                              size='sm'
                              tooltip={t('Copy model name')}
                              aria-label={`${t('Copy model name')}: ${entry.modelName}`}
                              className='h-7 px-2 text-xs'
                            />
                            {entry.available && (
                              <button
                                type='button'
                                onClick={() => handleInspectModel(entry)}
                                className='inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-[#141413] px-2.5 font-mono text-[11px] font-semibold text-[#f4f1ea] transition-colors hover:bg-[#ff4f1f] hover:text-white dark:bg-[#ff4f1f] dark:hover:bg-[#e54014]'
                              >
                                <span>{t('View Model')}</span>
                                <ArrowUpRight
                                  className='size-3.5'
                                  aria-hidden='true'
                                />
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className='rounded-2xl border border-dashed border-black/15 py-10 text-center text-sm text-neutral-500 dark:border-white/15 dark:text-neutral-400'>
                    {t('No recent model launches or pricing changes.')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sticky Footer Confirmation Bar */}
          <div className='flex flex-wrap items-center justify-between gap-2.5 border-t border-black/10 bg-[#ece7de] px-5 py-3.5 dark:border-white/10 dark:bg-[#141413]'>
            {!noticeForceConfirm ? (
              <button
                type='button'
                onClick={handleDismissToday}
                className='inline-flex h-9 cursor-pointer items-center rounded-xl border border-black/14 bg-white px-3.5 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-white/15 dark:bg-white/8 dark:text-[#f4f1ea]/80 dark:hover:bg-white/14'
              >
                {t('Remind me tomorrow')}
              </button>
            ) : (
              <span className='font-mono text-[11px] text-[#ff4f1f]'>
                {t('Confirmation required')}
              </span>
            )}

            <button
              type='button'
              onClick={handleConfirmAll}
              className='inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#ff4f1f] px-4 text-xs font-bold text-white shadow-[0_6px_16px_rgba(255,79,31,0.3)] transition-colors hover:bg-[#141413] dark:hover:bg-[#e54014]'
            >
              <CheckCheck className='size-4' aria-hidden='true' />
              <span>{t('I have read and confirm')}</span>
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
