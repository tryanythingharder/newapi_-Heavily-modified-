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
import { Menu } from '@base-ui/react/menu'
import { Popover } from '@base-ui/react/popover'
import { Tabs } from '@base-ui/react/tabs'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import {
  Bell,
  Check,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Moon,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  SunMoon,
  User,
  Wallet,
} from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useTranslation } from 'react-i18next'

import { usePublicHeaderNav } from '@/components/layout/hooks/use-public-header-nav'
import { RichContent } from '@/components/rich-content'
import { useTheme } from '@/context/theme-provider'
import { SystemUpdateAction } from '@/features/system-update/system-update-action'
import { useInterfaceLanguage } from '@/hooks/use-interface-language'
import { useModelUpdates } from '@/hooks/use-model-updates'
import { useNotifications } from '@/hooks/use-notifications'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { useSignOut } from '@/hooks/use-sign-out'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'
import { useTopNavLinks, type TopNavLink } from '@/hooks/use-top-nav-links'
import { useUserDisplay } from '@/hooks/use-user-display'
import { INTERFACE_LANGUAGE_OPTIONS } from '@/i18n/languages'
import {
  getAnnouncementRenderKey,
  getRelativeTime,
  type AnnouncementItem,
} from '@/lib/announcements'
import { getUserAvatarFallback, getUserAvatarStyle } from '@/lib/avatar'
import { ROLE } from '@/lib/roles'
import { formatDateTimeObject } from '@/lib/time'
import { useAuthStore, type AuthUser } from '@/stores/auth-store'

import { isNavActive, LANG_SHORT, splitKeyLabel, tilt } from './chrome'

const THEMES = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: SunMoon },
] as const

function KeyLabel({ label }: { label: string }) {
  const [head, key] = splitKeyLabel(label)
  return (
    <>
      {head}
      {key && <b>{key}</b>}
    </>
  )
}

function BrandMark() {
  const { logo, loading, logoLoaded } = useSystemConfig()
  const [failedLogo, setFailedLogo] = useState<string | null>(null)
  const failed = Boolean(logo) && failedLogo === logo
  const showImage = !!logo && !loading && logoLoaded && !failed
  return (
    <span className='fz-mark' aria-hidden='true'>
      {showImage ? (
        <img src={logo} alt='' onError={() => setFailedLogo(logo ?? null)} />
      ) : (
        <span className='fz-ring' />
      )}
    </span>
  )
}

function NavSticker(props: {
  link: TopNavLink
  index: number
  active: boolean
  onClick: (e: React.MouseEvent<HTMLAnchorElement>) => void
  className?: string
}) {
  const { t } = useTranslation()
  const { link } = props
  const cls = [
    'stk',
    props.className,
    props.active ? 'is-active' : '',
    link.disabled ? 'is-disabled' : '',
  ]
    .filter(Boolean)
    .join(' ')
  if (link.external) {
    return (
      <a
        href={link.href}
        title={t(link.title)}
        target='_blank'
        rel='noopener noreferrer'
        aria-disabled={link.disabled}
        tabIndex={link.disabled ? -1 : undefined}
        onClick={props.onClick}
        className={cls}
        style={tilt(props.index)}
      >
        {t(link.title)}
      </a>
    )
  }
  return (
    <Link
      to={link.href}
      title={t(link.title)}
      disabled={link.disabled}
      onClick={props.onClick}
      className={cls}
      style={tilt(props.index)}
      aria-current={props.active ? 'page' : undefined}
    >
      {t(link.title)}
    </Link>
  )
}

function LanguageMenu({ index }: { index: number }) {
  const { t } = useTranslation()
  const { currentLanguage, handleChangeLanguage } = useInterfaceLanguage()
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className='stk ico'
        style={tilt(index)}
        aria-label={t('Change language')}
      >
        <span className='fz-code'>{LANG_SHORT[currentLanguage] ?? 'EN'}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className='fz-pos' align='end' sideOffset={12}>
          <Menu.Popup className='fz-layer fz-menu'>
            <div className='fz-menu-tag'>{t('Language')}</div>
            {INTERFACE_LANGUAGE_OPTIONS.map((lang) => (
              <Menu.Item
                key={lang.code}
                className='fz-item'
                data-checked={currentLanguage === lang.code || undefined}
                onClick={() => handleChangeLanguage(lang.code)}
              >
                <span className='fz-item-code'>{LANG_SHORT[lang.code]}</span>
                {lang.label}
                {currentLanguage === lang.code && (
                  <Check className='fz-check' />
                )}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function ThemeMenu({ index }: { index: number }) {
  const { t } = useTranslation()
  const { theme, setTheme, resolvedTheme } = useTheme()
  useEffect(() => {
    const themeColor = theme === 'dark' ? '#020817' : '#fff'
    const meta = document.querySelector("meta[name='theme-color']")
    if (meta) meta.setAttribute('content', themeColor)
  }, [theme])
  const Icon = resolvedTheme === 'dark' ? Moon : Sun
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className='stk ico'
        style={tilt(index)}
        aria-label={t('Toggle theme')}
      >
        <Icon className='fz-ico' />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className='fz-pos' align='end' sideOffset={12}>
          <Menu.Popup className='fz-layer fz-menu'>
            <div className='fz-menu-tag'>{t('Theme')}</div>
            {THEMES.map(({ value, label, Icon: ItemIcon }) => (
              <Menu.Item
                key={value}
                className='fz-item'
                data-checked={theme === value || undefined}
                onClick={() => setTheme(value)}
              >
                <ItemIcon className='fz-ico' />
                {t(label)}
                {theme === value && <Check className='fz-check' />}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

function EmptyNote({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div className='fz-empty'>
      <span className='fz-empty-ring'>{icon}</span>
      <span>{title}</span>
    </div>
  )
}

function getModelChangeTone(changeType: string): string {
  if (changeType === 'deprecated') return 'error'
  if (changeType === 'price_drop' || changeType === 'group_ratio_drop') {
    return 'success'
  }
  return 'ongoing'
}

function NoticeBell({
  index,
  showModelUpdates = true,
}: {
  index: number
  showModelUpdates?: boolean
}) {
  const { t } = useTranslation()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const isAuthPage =
    !showModelUpdates ||
    pathname.startsWith('/sign-in') ||
    pathname.startsWith('/sign-up') ||
    pathname.startsWith('/forgot-password') ||
    pathname.startsWith('/reset-password') ||
    pathname.startsWith('/oauth') ||
    pathname.startsWith('/2fa') ||
    pathname.startsWith('/otp')
  const n = useNotifications()
  const m = useModelUpdates(!isAuthPage)
  const totalUnread = n.unreadCount + m.unreadCount
  const announcements = n.announcements as AnnouncementItem[]
  let noticeBody: ReactNode = (
    <EmptyNote icon={<Bell />} title={t('No announcements at this time')} />
  )
  let annBody: ReactNode = (
    <EmptyNote icon={<Megaphone />} title={t('No system announcements')} />
  )
  if (n.loading) {
    noticeBody = <EmptyNote icon={<Bell />} title={t('Loading...')} />
    annBody = <EmptyNote icon={<Megaphone />} title={t('Loading...')} />
  }
  if (!n.loading && n.notice) {
    noticeBody = (
      <div className='fz-scroll'>
        <RichContent breaks content={n.notice} />
      </div>
    )
  }
  if (!n.loading && announcements.length) {
    annBody = (
      <div className='fz-scroll'>
        {announcements.map((item) => {
          const date = item.publishDate ? new Date(item.publishDate) : null
          const rel = date ? getRelativeTime(date, t) : ''
          const abs = date ? formatDateTimeObject(date) : ''
          return (
            <div
              key={getAnnouncementRenderKey(item)}
              className='fz-ann'
              data-type={item.type || 'default'}
            >
              <i aria-hidden='true' />
              <div>
                <RichContent breaks content={item.content || ''} />
                {item.extra ? (
                  <div className='fz-ann-extra'>
                    <RichContent breaks content={item.extra} />
                  </div>
                ) : null}
                {abs ? (
                  <div className='fz-ann-time'>
                    {rel ? `${rel} • ` : null}
                    {abs}
                  </div>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>
    )
  }
  const modelBody: ReactNode =
    m.entries.length > 0 ? (
      <div className='fz-scroll'>
        {m.entries.map((entry) => (
          <div
            key={entry.id}
            className='fz-ann'
            data-type={getModelChangeTone(entry.changeType)}
          >
            <i aria-hidden='true' />
            <div>
              <div className='font-mono text-xs font-bold'>
                {entry.modelName}
              </div>
              {entry.summary ? (
                <div className='fz-ann-extra'>{entry.summary}</div>
              ) : null}
              {entry.newPriceText || entry.groupModels?.length ? (
                <div className='fz-ann-time'>
                  {entry.oldPriceText && entry.newPriceText
                    ? `${entry.oldPriceText} → ${entry.newPriceText}`
                    : entry.newPriceText}
                  {entry.targetKind === 'group' &&
                  entry.groupModels &&
                  entry.groupModels.length > 0
                    ? `${entry.newPriceText ? ' · ' : ''}${t('{{count}} models', { count: entry.groupModels.length })}`
                    : null}
                  {entry.targetKind === 'model' &&
                  entry.groupLabel &&
                  typeof entry.appliedGroupRatio === 'number'
                    ? ` · ${entry.groupLabel} ×${Number(entry.appliedGroupRatio.toFixed(4))}`
                    : null}
                </div>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    ) : (
      <EmptyNote
        icon={<Sparkles />}
        title={t('No recent model launches or pricing changes.')}
      />
    )
  return (
    <Popover.Root open={n.popoverOpen} onOpenChange={n.setPopoverOpen}>
      <Popover.Trigger
        className='stk ico'
        style={tilt(index)}
        aria-label={t('Notifications')}
      >
        <Bell className='fz-ico' />
        {totalUnread > 0 ? (
          <span className='fz-badge'>
            {totalUnread > 99 ? '99+' : totalUnread}
          </span>
        ) : null}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          className='fz-pos'
          align='end'
          sideOffset={14}
          collisionPadding={8}
        >
          <Popover.Popup className='fz-layer fz-notice'>
            <span className='fz-pin' aria-hidden='true' />
            <div className='fz-notice-hd'>
              <span className='fz-kicker'>NOTICE</span>
              <Popover.Title className='fz-notice-title'>
                {t('System Announcements')}
              </Popover.Title>
              <Popover.Description className='fz-notice-sub'>
                {t('Latest platform updates and notices')}
              </Popover.Description>
            </div>
            <Tabs.Root
              value={n.activeTab}
              onValueChange={(v) =>
                n.setActiveTab(v as 'notice' | 'announcements' | 'models')
              }
            >
              <Tabs.List className='fz-tabs'>
                <Tabs.Tab value='notice' className='fz-tab'>
                  <Bell className='fz-ico' />
                  {t('Notice')}
                </Tabs.Tab>
                <Tabs.Tab value='announcements' className='fz-tab'>
                  <Megaphone className='fz-ico' />
                  {t('Timeline')}
                </Tabs.Tab>
                <Tabs.Tab value='models' className='fz-tab'>
                  <Sparkles className='fz-ico' />
                  {t('Models')}
                </Tabs.Tab>
              </Tabs.List>
              <Tabs.Panel value='notice' className='fz-panel'>
                {noticeBody}
              </Tabs.Panel>
              <Tabs.Panel value='announcements' className='fz-panel'>
                {annBody}
              </Tabs.Panel>
              <Tabs.Panel value='models' className='fz-panel'>
                {modelBody}
              </Tabs.Panel>
            </Tabs.Root>
            <div className='fz-actions'>
              <button
                type='button'
                className='fz-btn'
                onClick={() => {
                  n.setPopoverOpen(false)
                  m.requestOpenModal(
                    n.activeTab === 'models' ? 'models' : 'notice'
                  )
                }}
              >
                {t('Full Briefing')}
              </button>
              <button
                type='button'
                className='fz-btn ink'
                onClick={() => n.setPopoverOpen(false)}
              >
                {t('Close')}
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function Avatar({ user, big }: { user: AuthUser; big?: boolean }) {
  const { displayName } = useUserDisplay(user)
  const name = user.username || displayName
  const style = useMemo(() => getUserAvatarStyle(name), [name])
  return (
    <span
      className={big ? 'fz-ava big' : 'fz-ava'}
      style={style}
      aria-hidden='true'
    >
      {getUserAvatarFallback(name)}
    </span>
  )
}

/** Signed-in account entries: the same set, rules and order as ProfileDropdown. */
function useAccountLinks(user: AuthUser | null) {
  const { t } = useTranslation()
  const isWalletVisible = useIsSidebarModuleVisible('/wallet')
  const isSecurityVisible = useIsSidebarModuleVisible('/security')
  const isSuperAdmin = user?.role === ROLE.SUPER_ADMIN
  const items: {
    key: string
    label: string
    Icon: typeof User
    go: { to: string; params?: Record<string, string> }
  }[] = [
    { key: 'profile', label: t('Profile'), Icon: User, go: { to: '/profile' } },
  ]
  if (isSecurityVisible) {
    items.push({
      key: 'security',
      label: t('Security & Access'),
      Icon: ShieldCheck,
      go: { to: '/security' },
    })
  }
  if (isWalletVisible) {
    items.push({
      key: 'wallet',
      label: t('Wallet'),
      Icon: Wallet,
      go: { to: '/wallet' },
    })
  }
  if (isSuperAdmin) {
    items.push({
      key: 'settings',
      label: t('System Settings'),
      Icon: Settings,
      go: {
        to: '/system-settings/site/$section',
        params: { section: 'system-info' },
      },
    })
  }
  return items
}

function UserMenu({
  user,
  index,
  onSignOut,
}: {
  user: AuthUser
  index: number
  onSignOut: () => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { displayName, roleLabel } = useUserDisplay(user)
  const items = useAccountLinks(user)
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className='stk ico fz-user'
        style={tilt(index)}
        aria-label={displayName}
      >
        <Avatar user={user} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className='fz-pos' align='end' sideOffset={12}>
          <Menu.Popup className='fz-layer fz-menu fz-account'>
            <div className='fz-who'>
              <Avatar user={user} big />
              <div>
                <b>{displayName}</b>
                <span>
                  {roleLabel}
                  {user.group ? ` · ${String(user.group)}` : ''}
                </span>
              </div>
            </div>
            <Menu.Separator className='fz-sep' />
            {items.map(({ key, label, Icon, go }) => (
              <Menu.Item
                key={key}
                className='fz-item'
                onClick={() => navigate(go as Parameters<typeof navigate>[0])}
              >
                <Icon className='fz-ico' />
                {label}
              </Menu.Item>
            ))}
            <Menu.Separator className='fz-sep' />
            <Menu.Item className='fz-item danger' onClick={onSignOut}>
              <LogOut className='fz-ico' />
              {t('Sign out')}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** Paper-note modal used for "sign in required" and the sign-out confirm. */
function NoteDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  children?: ReactNode
  actions: ReactNode
}) {
  return (
    <Dialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className='fz-layer fz-backdrop' />
        <Dialog.Popup className='fz-layer fz-dialog'>
          <span className='fz-pin' aria-hidden='true' />
          <Dialog.Title className='fz-dialog-title'>{props.title}</Dialog.Title>
          <Dialog.Description className='fz-dialog-desc'>
            {props.description}
          </Dialog.Description>
          {props.children}
          <div className='fz-actions'>{props.actions}</div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export type FridgeHeaderProps = {
  /** The magnet click-sound toggle (3D mode only), as in the prototype's top bar. */
  sound?: { on: boolean; toggle: () => void }
  /** Fetch and show model changelog updates in the header bell (default true). */
  showModelUpdates?: boolean
}

/**
 * The home page's own top bar in the fridge-magnet style. Same functions as
 * PublicHeader (admin-configured nav modules, auth-gated links, language,
 * theme, notices, sign in / account menu, mobile menu), drawn as stickers.
 */
export function FridgeHeader({ sound, showModelUpdates }: FridgeHeaderProps) {
  const { t } = useTranslation()
  const { systemName, loading } = useSystemConfig()
  const { status } = useStatus()
  const user = useAuthStore((s) => s.auth.user)
  const links = useTopNavLinks()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const nav = usePublicHeaderNav()
  const { isSigningOut, handleSignOut } = useSignOut()
  const [signOutOpen, setSignOutOpen] = useState(false)
  const { theme, setTheme } = useTheme()
  const { currentLanguage, handleChangeLanguage } = useInterfaceLanguage()
  const accountLinks = useAccountLinks(user)
  const navigate = useNavigate()
  const { displayName, roleLabel } = useUserDisplay(user)
  const close = () => nav.setMobileOpen(false)
  const headerRef = useRef<HTMLElement>(null)
  const hasSound = !!sound
  const [tight, setTight] = useState(false)

  // Long locales can outgrow the desktop sticker row: fall back to the menu
  // button instead of letting stickers overlap the logo.
  useLayoutEffect(() => {
    const el = headerRef.current
    if (!el) return
    const measure = () => {
      el.classList.remove('is-tight')
      const brand = el.querySelector('.fz-brand')?.getBoundingClientRect()
      const right = el.querySelector('.fz-right')
      const over =
        !!brand &&
        !!right &&
        (right.scrollWidth > right.clientWidth + 1 ||
          right.getBoundingClientRect().left < brand.right + 12)
      el.classList.toggle('is-tight', over)
      setTight(over)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [links.length, currentLanguage, user, loading, hasSound])

  useEffect(() => {
    if (!nav.mobileOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') nav.setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nav])

  const canRegister = status?.register_enabled !== false
  const ctaLabel = user ? t('API Keys') : t('Get a free KEY')
  const cta = user ? (
    <Link to='/keys' className='stk cta' style={tilt(3)} onClick={close}>
      <KeyRound className='fz-ico' />
      {ctaLabel}
    </Link>
  ) : (
    canRegister && (
      <Link to='/sign-up' className='stk cta' style={tilt(3)} onClick={close}>
        <KeyLabel label={ctaLabel} />
      </Link>
    )
  )

  let i = links.length
  return (
    <>
      <header
        ref={headerRef}
        className={[
          'fz-hd',
          nav.mobileOpen ? 'is-open' : '',
          tight ? 'is-tight' : '',
        ].join(' ')}
      >
        <div className='fz-brand'>
          <Link to='/' className='fz-logo' onClick={close}>
            <BrandMark />
            <span className='fz-name' title={systemName}>
              {loading ? '···' : systemName}
            </span>
          </Link>
          <span className='fz-sysupd'>
            <SystemUpdateAction presentation='version' />
          </span>
        </div>

        <div className='fz-right'>
          <nav className='fz-nav' aria-label={t('Main navigation')}>
            {links.map((link, k) => (
              <NavSticker
                key={`${link.title}:${link.href}`}
                link={link}
                index={k}
                active={isNavActive(pathname, link.href)}
                onClick={(e) => nav.handleNavLinkClick(e, link)}
              />
            ))}
          </nav>
          <div className='fz-tools'>
            {sound && (
              <button
                type='button'
                className='stk snd'
                style={tilt(i++)}
                aria-pressed={sound.on}
                onClick={sound.toggle}
              >
                {t('Click sound')} <i>{sound.on ? 'ON' : 'OFF'}</i>
              </button>
            )}
            <span className='fz-desk'>
              <LanguageMenu index={i++} />
              <ThemeMenu index={i++} />
            </span>
            <NoticeBell index={i++} showModelUpdates={showModelUpdates} />
            <span className='fz-desk'>
              {loading && <span className='stk fz-skel' aria-hidden='true' />}
              {!loading && user && (
                <UserMenu
                  user={user}
                  index={i++}
                  onSignOut={() => setSignOutOpen(true)}
                />
              )}
              {!loading && !user && (
                <Link to='/sign-in' className='stk' style={tilt(i++)}>
                  {t('Sign in')}
                </Link>
              )}
              {!loading && cta}
            </span>
            <button
              type='button'
              className='stk ico fz-burger'
              style={tilt(1)}
              aria-expanded={nav.mobileOpen}
              aria-controls='fz-drawer'
              aria-label={t('Toggle navigation menu')}
              onClick={() => nav.setMobileOpen((v) => !v)}
            >
              <span className='fz-bars' aria-hidden='true'>
                <i />
                <i />
                <i />
              </span>
            </button>
          </div>
        </div>
      </header>

      <div
        id='fz-drawer'
        className={[
          'fz-drawer',
          nav.mobileOpen ? 'is-open' : '',
          tight ? 'is-tight' : '',
        ].join(' ')}
        aria-hidden={!nav.mobileOpen}
        inert={!nav.mobileOpen}
      >
        <div className='fz-sheet'>
          <span className='fz-kicker'>MENU</span>
          <nav className='fz-dnav' aria-label={t('Main navigation')}>
            {links.map((link, k) => (
              <NavSticker
                key={`${link.title}:${link.href}`}
                link={link}
                index={k}
                active={isNavActive(pathname, link.href)}
                className='big'
                onClick={(e) => nav.handleNavLinkClick(e, link, true)}
              />
            ))}
          </nav>

          <div className='fz-drow'>
            <span className='fz-dlab'>{t('Language')}</span>
            <div className='fz-chips'>
              {INTERFACE_LANGUAGE_OPTIONS.map((lang) => (
                <button
                  key={lang.code}
                  type='button'
                  aria-pressed={currentLanguage === lang.code}
                  onClick={() => handleChangeLanguage(lang.code)}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>
          <div className='fz-drow'>
            <span className='fz-dlab'>{t('Theme')}</span>
            <div className='fz-chips'>
              {THEMES.map(({ value, label }) => (
                <button
                  key={value}
                  type='button'
                  aria-pressed={theme === value}
                  onClick={() => setTheme(value)}
                >
                  {t(label)}
                </button>
              ))}
            </div>
          </div>

          {user ? (
            <div className='fz-dacct'>
              <div className='fz-who'>
                <Avatar user={user} big />
                <div>
                  <b>{displayName}</b>
                  <span>
                    {roleLabel}
                    {user.group ? ` · ${String(user.group)}` : ''}
                  </span>
                </div>
              </div>
              <div className='fz-dlinks'>
                <Link to='/dashboard' onClick={close}>
                  <LayoutDashboard className='fz-ico' />
                  {t('Go to Dashboard')}
                </Link>
                {accountLinks.map(({ key, label, Icon, go }) => (
                  <button
                    key={key}
                    type='button'
                    onClick={() => {
                      close()
                      navigate(go as Parameters<typeof navigate>[0])
                    }}
                  >
                    <Icon className='fz-ico' />
                    {label}
                  </button>
                ))}
                <button
                  type='button'
                  className='danger'
                  onClick={() => setSignOutOpen(true)}
                >
                  <LogOut className='fz-ico' />
                  {t('Sign out')}
                </button>
              </div>
              <div className='fz-dcta'>{cta}</div>
            </div>
          ) : (
            <div className='fz-dcta'>
              <Link
                to='/sign-in'
                className='stk'
                onClick={close}
                style={tilt(0)}
              >
                {t('Sign in')}
              </Link>
              {cta}
            </div>
          )}
        </div>
      </div>

      <NoteDialog
        open={!!nav.authPromptTarget}
        onOpenChange={(open) => {
          if (!open) nav.closeAuthPrompt()
        }}
        title={t('Sign in required')}
        description={t('Please sign in to view {{module}}.', {
          module: nav.authPromptTarget?.title || '',
        })}
        actions={
          <>
            <button
              type='button'
              className='fz-btn'
              onClick={nav.closeAuthPrompt}
            >
              {t('Cancel')}
            </button>
            <button
              type='button'
              className='fz-btn ink'
              onClick={nav.navigateToSignIn}
            >
              {t('Sign in now')}
            </button>
          </>
        }
      >
        <div className='fz-count'>
          <b>{nav.authPromptSecondsLeft}</b>
          {t('Redirecting to sign in in {{seconds}} seconds.', {
            seconds: nav.authPromptSecondsLeft,
          })}
        </div>
      </NoteDialog>

      <NoteDialog
        open={signOutOpen}
        onOpenChange={setSignOutOpen}
        title={t('Sign out')}
        description={t(
          'Are you sure you want to sign out? You will need to sign in again to access your account.'
        )}
        actions={
          <>
            <button
              type='button'
              className='fz-btn'
              onClick={() => setSignOutOpen(false)}
            >
              {t('Cancel')}
            </button>
            <button
              type='button'
              className='fz-btn ink'
              disabled={isSigningOut}
              onClick={handleSignOut}
            >
              {t('Sign out')}
            </button>
          </>
        }
      />
    </>
  )
}
