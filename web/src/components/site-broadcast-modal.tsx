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
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  Megaphone,
  Percent,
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
import {
  groupModelChangelogEntries,
  type ModelChangeSectionKey,
  type ModelChangeType,
  type ModelChangelogEntry,
} from '@/lib/model-changelog'
import { formatDateTimeObject } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useModelUpdatesStore } from '@/stores/model-updates-store'

const SUPPRESSED_PATH_PREFIXES = [
  '/sign-in',
  '/sign-up',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/reset',
  '/user/reset',
  '/oauth',
  '/2fa',
  '/otp',
  '/setup',
  '/errors',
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

function getSectionMeta(
  sectionKey: ModelChangeSectionKey,
  t: (key: string) => string
): {
  title: string
  subtitle: string
  chipLabel: string
  icon: React.ReactNode
  headerBarClass: string
  badgeClass: string
  pillActiveClass: string
  pillIdleClass: string
} {
  switch (sectionKey) {
    case 'new':
      return {
        title: t('New Model Launches'),
        subtitle: t('Newly listed models ready to call via API & Playground'),
        chipLabel: t('New Launch'),
        icon: <Sparkles className='size-3.5' aria-hidden='true' />,
        headerBarClass:
          'border-[#ff4f1f]/30 bg-[#ff4f1f]/8 text-[#c9360c] dark:border-[#ff4f1f]/35 dark:bg-[#ff4f1f]/14 dark:text-[#ff7d57]',
        badgeClass: 'bg-[#ff4f1f] text-white',
        pillActiveClass: 'border-[#ff4f1f] bg-[#ff4f1f] text-white',
        pillIdleClass:
          'border-[#ff4f1f]/25 bg-[#ff4f1f]/8 text-[#c9360c] hover:bg-[#ff4f1f]/15 dark:text-[#ff7d57]',
      }
    case 'price_drop':
      return {
        title: t('Model Price Drops'),
        subtitle: t('Base model pricing lowered across all enabled groups'),
        chipLabel: t('Model Price Drop'),
        icon: <TrendingDown className='size-3.5' aria-hidden='true' />,
        headerBarClass:
          'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/14 dark:text-emerald-300',
        badgeClass: 'bg-emerald-600 text-white',
        pillActiveClass: 'border-emerald-600 bg-emerald-600 text-white',
        pillIdleClass:
          'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 hover:bg-emerald-500/18 dark:text-emerald-300',
      }
    case 'group_ratio_drop':
      return {
        title: t('Group Ratio Drops'),
        subtitle: t(
          'Group billing multipliers reduced — every model in the group costs less'
        ),
        chipLabel: t('Group Ratio Drop'),
        icon: <Percent className='size-3.5' aria-hidden='true' />,
        headerBarClass:
          'border-teal-500/35 bg-teal-500/10 text-teal-800 dark:border-teal-400/30 dark:bg-teal-500/14 dark:text-teal-300',
        badgeClass: 'bg-teal-600 text-white',
        pillActiveClass: 'border-teal-600 bg-teal-600 text-white',
        pillIdleClass:
          'border-teal-500/35 bg-teal-500/10 text-teal-800 hover:bg-teal-500/18 dark:text-teal-300',
      }
    case 'group_update':
      return {
        title: t('New Group Availability'),
        subtitle: t('Existing models now accessible in additional groups'),
        chipLabel: t('New Groups'),
        icon: <Layers className='size-3.5' aria-hidden='true' />,
        headerBarClass:
          'border-sky-500/30 bg-sky-500/10 text-sky-800 dark:border-sky-400/30 dark:bg-sky-500/14 dark:text-sky-300',
        badgeClass: 'bg-sky-600 text-white',
        pillActiveClass: 'border-sky-600 bg-sky-600 text-white',
        pillIdleClass:
          'border-sky-500/30 bg-sky-500/10 text-sky-800 hover:bg-sky-500/18 dark:text-sky-300',
      }
    case 'price_adjust':
      return {
        title: t('Price & Ratio Adjustments'),
        subtitle: t('Updated model list rates or group billing multipliers'),
        chipLabel: t('Price Update'),
        icon: <TrendingUp className='size-3.5' aria-hidden='true' />,
        headerBarClass:
          'border-amber-500/35 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-500/14 dark:text-amber-300',
        badgeClass: 'bg-amber-600 text-white',
        pillActiveClass: 'border-amber-600 bg-amber-600 text-white',
        pillIdleClass:
          'border-amber-500/35 bg-amber-500/10 text-amber-900 hover:bg-amber-500/18 dark:text-amber-300',
      }
    case 'deprecated':
      return {
        title: t('Offline / Removed'),
        subtitle: t('Deprecated or removed models — migrate to active options'),
        chipLabel: t('Offline / Removed'),
        icon: <AlertTriangle className='size-3.5' aria-hidden='true' />,
        headerBarClass:
          'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:border-rose-400/30 dark:bg-rose-500/14 dark:text-rose-300',
        badgeClass: 'bg-rose-600 text-white',
        pillActiveClass: 'border-rose-600 bg-rose-600 text-white',
        pillIdleClass:
          'border-rose-500/35 bg-rose-500/10 text-rose-800 hover:bg-rose-500/18 dark:text-rose-300',
      }
  }
}

function getChangeBadgeMeta(
  changeType: ModelChangeType,
  deltaPct: number | undefined,
  t: (key: string, opts?: Record<string, unknown>) => string
): {
  label: string
  className: string
  icon: React.ReactNode
} {
  switch (changeType) {
    case 'new':
      return {
        label: t('New Launch'),
        className: 'bg-[#ff4f1f] text-white border-[#ff4f1f]',
        icon: <Sparkles className='size-3' aria-hidden='true' />,
      }
    case 'price_drop':
      return {
        label:
          deltaPct !== undefined && deltaPct < 0
            ? `${t('Model Price Drop')} ${deltaPct}%`
            : t('Model Price Drop'),
        className:
          'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
        icon: <TrendingDown className='size-3' aria-hidden='true' />,
      }
    case 'group_ratio_drop':
      return {
        label:
          deltaPct !== undefined && deltaPct < 0
            ? `${t('Group Ratio Drop')} ${deltaPct}%`
            : t('Group Ratio Drop'),
        className:
          'bg-teal-500/15 text-teal-800 dark:text-teal-300 border-teal-500/35',
        icon: <Percent className='size-3' aria-hidden='true' />,
      }
    case 'price_up':
      return {
        label:
          deltaPct !== undefined && deltaPct > 0
            ? `${t('Price Update')} +${deltaPct}%`
            : t('Price Update'),
        className:
          'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
        icon: <TrendingUp className='size-3' aria-hidden='true' />,
      }
    case 'group_ratio_up':
      return {
        label:
          deltaPct !== undefined && deltaPct > 0
            ? `${t('Group Ratio Update')} +${deltaPct}%`
            : t('Group Ratio Update'),
        className:
          'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
        icon: <Percent className='size-3' aria-hidden='true' />,
      }
    case 'deprecated':
      return {
        label: t('Offline / Removed'),
        className:
          'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
        icon: <AlertTriangle className='size-3' aria-hidden='true' />,
      }
    case 'group_update':
      return {
        label: t('New Groups'),
        className:
          'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35',
        icon: <Layers className='size-3' aria-hidden='true' />,
      }
  }
}

function getAnnouncementToneClass(type?: string): string {
  switch (type) {
    case 'error':
      return 'border-rose-500/35 bg-rose-500/8 text-rose-800 dark:text-rose-200'
    case 'warning':
      return 'border-amber-500/35 bg-amber-500/8 text-amber-900 dark:text-amber-200'
    case 'success':
      return 'border-emerald-500/35 bg-emerald-500/8 text-emerald-800 dark:text-emerald-200'
    case 'ongoing':
      return 'border-sky-500/35 bg-sky-500/8 text-sky-700 dark:text-sky-300'
    default:
      return 'border-[var(--fx-rule,rgba(20,20,19,0.12))] bg-[var(--fx-stone,#efeae1)]/60 text-foreground'
  }
}

function normalizeNoticeFingerprint(text?: string): string {
  if (!text) return ''
  return text
    .replaceAll(/[#*_`>\-\s]+/g, ' ')
    .trim()
    .toLowerCase()
}

function isDuplicateOfSystemNotice(
  announcementContent: string | undefined,
  systemNotice: string
): boolean {
  const normNotice = normalizeNoticeFingerprint(systemNotice)
  const normAnn = normalizeNoticeFingerprint(announcementContent)
  if (!normNotice || !normAnn) return false
  if (normNotice === normAnn) return true
  const shorter = normNotice.length <= normAnn.length ? normNotice : normAnn
  const longer = normNotice.length <= normAnn.length ? normAnn : normNotice
  if (shorter.length >= 40 && longer.includes(shorter.slice(0, 60))) {
    return true
  }
  return false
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
  const dismissedModalSignal = useModelUpdatesStore(
    (s) => s.dismissedModalSignal
  )
  const sessionClosed = useModelUpdatesStore((s) => s.sessionClosed)
  const requestedTab = useModelUpdatesStore((s) => s.requestedTab)
  const closeModal = useModelUpdatesStore((s) => s.closeModal)

  const [tabSelection, setTabSelection] = useState<{
    signal: number
    tab: 'notice' | 'models'
  } | null>(null)
  const [selectedSection, setSelectedSection] = useState<
    'all' | ModelChangeSectionKey
  >('all')
  const [expandedGroupIds, setExpandedGroupIds] = useState<
    Record<string, boolean>
  >({})

  const toggleGroupExpand = (id: string) => {
    setExpandedGroupIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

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

  const manualOpen = openModalSignal > dismissedModalSignal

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

  const categorizedSections = useMemo(
    () => groupModelChangelogEntries(modelUpdates.entries),
    [modelUpdates.entries]
  )

  const activeSectionFilter: 'all' | ModelChangeSectionKey =
    selectedSection === 'all' ||
    categorizedSections.some((s) => s.key === selectedSection)
      ? selectedSection
      : 'all'

  const visibleSections = useMemo(
    () =>
      activeSectionFilter === 'all'
        ? categorizedSections
        : categorizedSections.filter((s) => s.key === activeSectionFilter),
    [activeSectionFilter, categorizedSections]
  )

  if (!isOpen) return null

  const totalPending =
    notifications.unreadNoticeCount +
    notifications.unreadAnnouncementsCount +
    modelUpdates.unreadCount

  const handleConfirmAll = () => {
    notifications.acknowledgeAll()
    modelUpdates.acknowledge()
    closeModal()
    setTabSelection(null)
    setSelectedSection('all')
  }

  const handleDismissToday = () => {
    if (noticeForceConfirm) return
    notifications.dismissNoticeForToday()
    modelUpdates.dismissForToday()
    closeModal({ markSessionClosed: true })
    setTabSelection(null)
    setSelectedSection('all')
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) return
    if (noticeForceConfirm) return
    closeModal({ markSessionClosed: true })
    setTabSelection(null)
    setSelectedSection('all')
  }

  const handleInspectEntry = (entry: ModelChangelogEntry) => {
    handleConfirmAll()
    if (entry.targetKind === 'group') {
      void navigate({
        to: '/pricing',
        search: entry.groupKey ? { group: entry.groupKey } : {},
      })
      return
    }
    void navigate({
      to: '/pricing/$modelId',
      params: { modelId: encodeURIComponent(entry.modelName) },
    })
  }

  const handleInspectGroupModel = (modelName: string, groupKey?: string) => {
    handleConfirmAll()
    void navigate({
      to: '/pricing/$modelId',
      params: { modelId: encodeURIComponent(modelName) },
      search: groupKey ? { group: groupKey } : {},
    })
  }

  const rawAnnouncements = notifications.announcements as AnnouncementItem[]
  const announcements = notifications.notice
    ? rawAnnouncements.filter(
        (item) => !isDuplicateOfSystemNotice(item.content, notifications.notice)
      )
    : rawAnnouncements

  return (
    <Dialog.Root open={isOpen} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className='fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px] transition-opacity' />
        <Dialog.Popup
          aria-describedby='site-broadcast-desc'
          className='fixed top-1/2 left-1/2 z-50 flex max-h-[min(88svh,790px)] w-[min(720px,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[22px] border border-[var(--fx-hair2,rgba(20,20,19,0.18))] bg-[#f4f1ea] text-[#141413] shadow-[0_28px_72px_rgba(0,0,0,0.42)] outline-none dark:border-white/14 dark:bg-[#191918] dark:text-[#f4f1ea]'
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
              <div className='space-y-4'>
                {/* Interactive Category Filter Chips */}
                {categorizedSections.length > 0 && (
                  <div
                    role='group'
                    aria-label={t('Filter model updates by category')}
                    className='flex flex-wrap items-center gap-1.5'
                  >
                    <button
                      type='button'
                      onClick={() => setSelectedSection('all')}
                      aria-pressed={activeSectionFilter === 'all'}
                      className={cn(
                        'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold transition-colors',
                        activeSectionFilter === 'all'
                          ? 'border-[#141413] bg-[#141413] text-[#f4f1ea] dark:border-[#f4f1ea] dark:bg-[#f4f1ea] dark:text-[#141413]'
                          : 'border-black/12 bg-white text-neutral-700 hover:bg-neutral-100 dark:border-white/12 dark:bg-[#222220] dark:text-neutral-200'
                      )}
                    >
                      <span>{t('All Updates')}</span>
                      <span className='opacity-75'>
                        {modelUpdates.entries.length}
                      </span>
                    </button>

                    {categorizedSections.map((section) => {
                      const meta = getSectionMeta(section.key, t)
                      const isActive = activeSectionFilter === section.key
                      return (
                        <button
                          key={section.key}
                          type='button'
                          onClick={() => setSelectedSection(section.key)}
                          aria-pressed={isActive}
                          className={cn(
                            'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[11px] font-bold transition-colors',
                            isActive ? meta.pillActiveClass : meta.pillIdleClass
                          )}
                        >
                          {meta.icon}
                          <span>{meta.chipLabel}</span>
                          <span className='opacity-80'>
                            {section.entries.length}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}

                {/* Categorized Dedicated Sections */}
                {visibleSections.length > 0 ? (
                  <div className='space-y-4'>
                    {visibleSections.map((section) => {
                      const meta = getSectionMeta(section.key, t)
                      return (
                        <section
                          key={section.key}
                          className='overflow-hidden rounded-2xl border border-black/10 bg-white/85 shadow-xs dark:border-white/10 dark:bg-[#20201e]'
                        >
                          <div
                            className={cn(
                              'flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5',
                              meta.headerBarClass
                            )}
                          >
                            <div className='flex min-w-0 items-center gap-2'>
                              <span
                                className={cn(
                                  'inline-flex size-6 shrink-0 items-center justify-center rounded-lg',
                                  meta.badgeClass
                                )}
                              >
                                {meta.icon}
                              </span>
                              <div className='min-w-0'>
                                <h4 className='text-xs font-bold tracking-tight'>
                                  {meta.title}
                                </h4>
                                <p className='truncate text-[11px] opacity-80'>
                                  {meta.subtitle}
                                </p>
                              </div>
                            </div>
                            <span
                              className={cn(
                                'shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold',
                                meta.badgeClass
                              )}
                            >
                              {section.entries.length}
                            </span>
                          </div>

                          <div className='divide-y divide-black/6 dark:divide-white/8'>
                            {section.entries.map((entry) => {
                              const badge = getChangeBadgeMeta(
                                entry.changeType,
                                entry.deltaPct,
                                t
                              )
                              const isGroupEntry = entry.targetKind === 'group'
                              const isNewGroup =
                                isGroupEntry &&
                                entry.changeType === 'group_update'
                              const groupModels = entry.groupModels ?? []
                              const isGroupExpanded = Boolean(
                                expandedGroupIds[entry.id]
                              )
                              const iconNode =
                                !isGroupEntry && entry.icon
                                  ? getLobeIcon(entry.icon, 18)
                                  : null
                              let avatarNode: React.ReactNode =
                                iconNode ??
                                entry.modelName.charAt(0).toUpperCase()
                              if (isNewGroup) {
                                avatarNode = (
                                  <Layers
                                    className='size-3.5 text-sky-700 dark:text-sky-300'
                                    aria-hidden='true'
                                  />
                                )
                              } else if (isGroupEntry) {
                                avatarNode = (
                                  <Percent
                                    className='size-3.5 text-teal-700 dark:text-teal-300'
                                    aria-hidden='true'
                                  />
                                )
                              }

                              const ratioText =
                                typeof entry.appliedGroupRatio === 'number'
                                  ? `×${Number(entry.appliedGroupRatio.toFixed(4))}`
                                  : undefined

                              let priceNode: React.ReactNode = null
                              if (entry.oldPriceText && entry.newPriceText) {
                                priceNode = (
                                  <span className='inline-flex flex-wrap items-center gap-1'>
                                    <s className='opacity-65'>
                                      {entry.oldPriceText}
                                    </s>
                                    <span>→</span>
                                    <strong
                                      className={
                                        entry.changeType === 'price_drop' ||
                                        entry.changeType === 'group_ratio_drop'
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : 'text-[#ff4f1f]'
                                      }
                                    >
                                      {entry.newPriceText}
                                    </strong>
                                  </span>
                                )
                              } else if (
                                entry.newPriceText &&
                                entry.basePriceText
                              ) {
                                priceNode = (
                                  <span className='inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5'>
                                    <span>{t('Group-adjusted price')}:</span>
                                    <strong className='text-[#ff4f1f] dark:text-[#ff7d57]'>
                                      {entry.newPriceText}
                                    </strong>
                                    <span className='opacity-75'>
                                      ({t('Official')}{' '}
                                      <s>{entry.basePriceText}</s>)
                                    </span>
                                  </span>
                                )
                              } else if (entry.newPriceText && !isNewGroup) {
                                priceNode = (
                                  <span>
                                    {isGroupEntry
                                      ? t('Group ratio')
                                      : t('Reference price')}
                                    :{' '}
                                    <strong
                                      className={
                                        isGroupEntry
                                          ? 'text-[#ff4f1f] dark:text-[#ff7d57]'
                                          : 'text-foreground'
                                      }
                                    >
                                      {entry.newPriceText}
                                    </strong>
                                  </span>
                                )
                              }

                              return (
                                <div
                                  key={entry.id}
                                  className='px-3.5 py-3 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.025]'
                                >
                                  <div className='flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between'>
                                    <div className='min-w-0 flex-1'>
                                      <div className='flex flex-wrap items-center gap-2'>
                                        <span className='inline-flex size-6 shrink-0 items-center justify-center rounded-lg border border-black/10 bg-[#f4f1ea] text-xs font-bold dark:border-white/12 dark:bg-[#141413]'>
                                          {avatarNode}
                                        </span>
                                        <span className='truncate font-mono text-sm font-bold'>
                                          {entry.modelName}
                                        </span>
                                        {isGroupEntry &&
                                        entry.groupKey &&
                                        entry.groupKey !== entry.modelName ? (
                                          <span className='rounded-md border border-black/10 bg-black/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-neutral-600 dark:border-white/12 dark:bg-white/8 dark:text-neutral-300'>
                                            {entry.groupKey}
                                          </span>
                                        ) : null}
                                        <span
                                          className={cn(
                                            'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold',
                                            badge.className
                                          )}
                                        >
                                          {badge.icon}
                                          {badge.label}
                                        </span>
                                        {isGroupEntry && ratioText ? (
                                          <span className='inline-flex items-center rounded-full border border-amber-500/40 bg-[#ffd23f]/45 px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-[#141413] dark:border-amber-400/40 dark:bg-amber-400/20 dark:text-amber-200'>
                                            {ratioText}
                                          </span>
                                        ) : null}
                                        {!isGroupEntry &&
                                        entry.groupLabel &&
                                        ratioText ? (
                                          <span className='inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-950 dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-200'>
                                            {entry.enabledGroupCount &&
                                            entry.enabledGroupCount > 1
                                              ? `${t('Lowest')} `
                                              : ''}
                                            <span>{entry.groupLabel}</span>
                                            <span className='text-[#c9360c] dark:text-[#ff7d57]'>
                                              {ratioText}
                                            </span>
                                          </span>
                                        ) : null}
                                      </div>

                                      {entry.summary ? (
                                        <p className='mt-1.5 text-xs text-neutral-600 dark:text-neutral-300'>
                                          {entry.summary}
                                        </p>
                                      ) : null}

                                      <div className='mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 font-mono text-[11px] text-neutral-500 dark:text-neutral-400'>
                                        {priceNode}
                                        {isGroupEntry &&
                                        groupModels.length > 0 ? (
                                          <button
                                            type='button'
                                            aria-expanded={isGroupExpanded}
                                            onClick={() =>
                                              toggleGroupExpand(entry.id)
                                            }
                                            className={cn(
                                              'inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold transition-colors',
                                              isGroupExpanded
                                                ? 'border-[#141413] bg-[#141413] text-[#f4f1ea] dark:border-[#ffd23f] dark:bg-[#ffd23f] dark:text-[#141413]'
                                                : 'border-sky-600/40 bg-sky-500/12 text-sky-900 hover:bg-sky-500/20 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-200'
                                            )}
                                          >
                                            <span>
                                              {isGroupExpanded
                                                ? t('Hide models')
                                                : t('Show {{count}} models', {
                                                    count: groupModels.length,
                                                  })}
                                            </span>
                                            {isGroupExpanded ? (
                                              <ChevronUp
                                                className='size-3.5'
                                                aria-hidden='true'
                                              />
                                            ) : (
                                              <ChevronDown
                                                className='size-3.5'
                                                aria-hidden='true'
                                              />
                                            )}
                                          </button>
                                        ) : null}
                                        {!isGroupEntry &&
                                        entry.addedGroups &&
                                        entry.addedGroups.length > 0 ? (
                                          <span>
                                            +{entry.addedGroups.join(', ')}
                                          </span>
                                        ) : null}
                                      </div>
                                    </div>

                                    <div className='flex shrink-0 items-center gap-1.5'>
                                      <CopyButton
                                        value={
                                          isGroupEntry && entry.groupKey
                                            ? entry.groupKey
                                            : entry.modelName
                                        }
                                        variant='outline'
                                        size='sm'
                                        tooltip={
                                          isGroupEntry
                                            ? t('Copy group name')
                                            : t('Copy model name')
                                        }
                                        aria-label={`${isGroupEntry ? t('Copy group name') : t('Copy model name')}: ${entry.modelName}`}
                                        className='h-7 px-2 text-xs'
                                      />
                                      {entry.available && (
                                        <button
                                          type='button'
                                          onClick={() =>
                                            handleInspectEntry(entry)
                                          }
                                          className='inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg bg-[#141413] px-2.5 font-mono text-[11px] font-semibold text-[#f4f1ea] transition-colors hover:bg-[#ff4f1f] hover:text-white dark:bg-[#ff4f1f] dark:hover:bg-[#e54014]'
                                        >
                                          <span>
                                            {isGroupEntry
                                              ? t('View Group Rates')
                                              : t('View Model')}
                                          </span>
                                          <ArrowUpRight
                                            className='size-3.5'
                                            aria-hidden='true'
                                          />
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  {isGroupEntry &&
                                  isGroupExpanded &&
                                  groupModels.length > 0 ? (
                                    <div className='mt-2.5 overflow-hidden rounded-xl border border-black/12 bg-[#f4f1ea]/85 dark:border-white/12 dark:bg-[#161615]'>
                                      <div className='divide-y divide-black/6 dark:divide-white/8'>
                                        {groupModels.map((item) => {
                                          const mIcon = item.icon
                                            ? getLobeIcon(item.icon, 15)
                                            : null
                                          return (
                                            <div
                                              key={item.modelName}
                                              className='flex flex-wrap items-center justify-between gap-2 px-3 py-2'
                                            >
                                              <div className='flex min-w-0 flex-1 flex-wrap items-center gap-2'>
                                                <span className='inline-flex size-5 shrink-0 items-center justify-center rounded-md border border-black/10 bg-white text-[10px] font-bold dark:border-white/12 dark:bg-[#222220]'>
                                                  {mIcon ??
                                                    item.modelName
                                                      .charAt(0)
                                                      .toUpperCase()}
                                                </span>
                                                <span className='truncate font-mono text-xs font-semibold'>
                                                  {item.modelName}
                                                </span>
                                                {item.priceText ? (
                                                  <span className='font-mono text-[11px] font-bold text-[#ff4f1f] dark:text-[#ff7d57]'>
                                                    {item.priceText}
                                                  </span>
                                                ) : null}
                                                {item.basePriceText ? (
                                                  <span className='font-mono text-[10.5px] text-neutral-400'>
                                                    <s>{item.basePriceText}</s>
                                                  </span>
                                                ) : null}
                                              </div>
                                              <div className='flex shrink-0 items-center gap-1'>
                                                <CopyButton
                                                  value={item.modelName}
                                                  variant='outline'
                                                  size='sm'
                                                  tooltip={t('Copy model name')}
                                                  aria-label={`${t('Copy model name')}: ${item.modelName}`}
                                                  className='h-6 px-1.5 text-[11px]'
                                                />
                                                <button
                                                  type='button'
                                                  onClick={() =>
                                                    handleInspectGroupModel(
                                                      item.modelName,
                                                      entry.groupKey
                                                    )
                                                  }
                                                  className='inline-flex h-6 cursor-pointer items-center gap-0.5 rounded-md border border-black/15 bg-white px-2 font-mono text-[10.5px] font-semibold text-neutral-800 transition-colors hover:border-[#ff4f1f] hover:bg-[#ff4f1f] hover:text-white dark:border-white/15 dark:bg-[#222220] dark:text-neutral-100'
                                                >
                                                  <span>{t('View Model')}</span>
                                                  <ArrowUpRight
                                                    className='size-3'
                                                    aria-hidden='true'
                                                  />
                                                </button>
                                              </div>
                                            </div>
                                          )
                                        })}
                                      </div>
                                    </div>
                                  ) : null}
                                </div>
                              )
                            })}
                          </div>
                        </section>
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
              <span className='font-mono text-[11px] font-medium text-[#ff4f1f]'>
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
