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
import { Link } from '@tanstack/react-router'
import { ChevronDown, ChevronUp } from 'lucide-react'
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react'
import { useTranslation } from 'react-i18next'

import { QUOTA_TYPE_VALUES } from '@/features/pricing/constants'
import type { PricingModel } from '@/features/pricing/types'

import { ILLUSTRATIVE_CONTEXT, ILLUSTRATIVE_ROUTE_HEALTH } from '../constants'
import {
  formatContext,
  formatRatio,
  formatUsd,
  officialPerCall,
  officialPerMillion,
  payPrice,
  sampleCallUsd,
  type PriceRates,
  type ProviderGroup,
  type ProviderSummary,
} from '../provider-data'
import type { MagnetProvider } from '../providers'

export type BestMap = Partial<
  Record<'ratio' | 'latency' | 'success' | 'pay', string>
>

type ProviderNoteProps = {
  provider: MagnetProvider
  index: number
  summary?: ProviderSummary
  loading: boolean
  group?: ProviderGroup
  onGroup: (name: string) => void
  compare: boolean
  best: BestMap
  rates: PriceRates
  delayed: boolean
  onRemove: () => void
}

function isPerCall(model: PricingModel) {
  return (
    model.quota_type === QUOTA_TYPE_VALUES.REQUEST ||
    officialPerCall(model) !== null
  )
}

/** Shrink the big vendor name until it fits; drop rows the note can't hold. */
function useNoteFit(ref: RefObject<HTMLDivElement | null>, layoutKey: string) {
  useLayoutEffect(() => {
    const note = ref.current
    if (!note) return
    const fit = () => {
      const style = getComputedStyle(note)
      const name = note.querySelector<HTMLElement>('[data-fit]')
      if (name) {
        name.style.fontSize = ''
        let size = Number.parseFloat(getComputedStyle(name).fontSize)
        const max =
          note.clientWidth -
          Number.parseFloat(style.paddingLeft) -
          Number.parseFloat(style.paddingRight) -
          4
        for (let g = 0; name.offsetWidth > max && g < 60 && size > 16; g++) {
          size -= 2
          name.style.fontSize = `${size}px`
        }
      }
      // only the fixed-height desktop note trims; the mobile note grows
      if (style.position !== 'absolute') return
      const overflows = () => note.scrollHeight > note.clientHeight + 14
      const rows = [...note.querySelectorAll<HTMLElement>('.tr')]
      rows.forEach((r) => (r.style.display = ''))
      for (let k = rows.length - 1; k >= 1 && overflows(); k--) {
        rows[k].style.display = 'none'
      }
      for (const sel of ['.unit', '.ex']) {
        const el = note.querySelector<HTMLElement>(sel)
        if (el) el.style.display = ''
      }
      for (const sel of ['.unit', '.ex']) {
        if (!overflows()) break
        const el = note.querySelector<HTMLElement>(sel)
        if (el) el.style.display = 'none'
      }
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(note)
    return () => ro.disconnect()
  }, [ref, layoutKey])
}

const MAX_COLLAPSED_GROUPS = 6
const EMPTY_GROUPS: ProviderGroup[] = []

export function ProviderNote(props: ProviderNoteProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const [chipsExpanded, setChipsExpanded] = useState(false)
  const p = props.provider
  const s = props.summary
  const ratio = props.group?.ratio ?? 1
  const health = ILLUSTRATIVE_ROUTE_HEALTH[p.id]
  const no = String(props.index + 1).padStart(2, '0')
  const context = s?.maxContext
    ? formatContext(s.maxContext)
    : ILLUSTRATIVE_CONTEXT[p.id]
  const groupName = props.group?.name
  const groupPriced = useMemo(() => {
    const all = s?.priced ?? []
    if (!groupName) return all
    const matching = all.filter((m) => m.enable_groups?.includes(groupName))
    return matching.length > 0 ? matching : all
  }, [s?.priced, groupName])
  const flagship = groupPriced.find((m) => !isPerCall(m))
  const compareFlagship = flagship ?? s?.priced.find((m) => !isPerCall(m))
  const listed = !s || s.modelCount > 0
  const allGroups = s?.groups ?? EMPTY_GROUPS
  const hasMoreGroups = allGroups.length > MAX_COLLAPSED_GROUPS
  const visibleGroups = useMemo(() => {
    if (chipsExpanded || !hasMoreGroups) return allGroups
    const head = allGroups.slice(0, MAX_COLLAPSED_GROUPS)
    if (groupName && !head.some((g) => g.name === groupName)) {
      const picked = allGroups.find((g) => g.name === groupName)
      if (picked) {
        return [...head.slice(0, MAX_COLLAPSED_GROUPS - 1), picked]
      }
    }
    return head
  }, [allGroups, chipsExpanded, hasMoreGroups, groupName])
  const hiddenGroupCount = Math.max(0, allGroups.length - visibleGroups.length)
  useNoteFit(
    ref,
    `${p.id}|${props.compare}|${props.group?.name}|${s?.priced.length}|${chipsExpanded}`
  )

  const style = {
    '--nc': p.bg === '#F2EFE6' ? '#FF4F1F' : p.bg,
    '--rot': `${(props.index % 2 ? 1 : -1) * 0.6}deg`,
  } as CSSProperties
  const className = [
    'note',
    props.compare ? 'cmp' : '',
    props.delayed ? 'enter delayed' : 'enter',
  ].join(' ')
  const goLink = (
    <Link
      className='go'
      to='/pricing'
      search={s?.vendorName ? { vendor: s.vendorName } : {}}
    >
      {props.compare ? t('Models →') : t('See all in the model square →')}
    </Link>
  )
  const footer = (
    <div className='ft'>
      {goLink}
      <button type='button' className='rm' onClick={props.onRemove}>
        {t('Remove')}
      </button>
    </div>
  )
  const head = (
    <>
      <div className='tp'>
        <span>
          No.{no}
          {props.compare ? '' : ` · ${t('Stuck on')}`}
        </span>
        <span className={listed ? 'st' : 'st dim'}>
          {listed ? `● ${t('Healthy')}` : t('Not listed yet')}
        </span>
      </div>
      <div className='pn' data-fit>
        {p.name}
      </div>
    </>
  )

  if (!listed) {
    return (
      <div ref={ref} className={className} style={style}>
        {head}
        <div className='pc'>{t(p.familyKey)}</div>
        <div className='xtra'>
          {t('This site does not list models from this vendor yet.')}
        </div>
        <div className='unit'>
          {t(
            'Browse the model square for everything you can call with one key.'
          )}
        </div>
        {footer}
      </div>
    )
  }

  const pay = (usd: number) => payPrice(usd, ratio, props.rates)
  const best = (k: keyof BestMap) =>
    props.best[k] === p.id ? 'best' : undefined

  if (props.compare) {
    const f = compareFlagship ? officialPerMillion(compareFlagship) : null
    const fallbackCallModel = !f ? groupPriced.find(isPerCall) : undefined
    const fallbackCallPrice = fallbackCallModel
      ? (officialPerCall(fallbackCallModel) ??
        fallbackCallModel.model_price ??
        0)
      : null
    let officialText = '—'
    let payText = '—'
    if (f) {
      officialText = `${formatUsd(f.input)}/${formatUsd(f.output)}`
      payText = `${pay(f.input)}/${pay(f.output)}`
    } else if (fallbackCallPrice !== null) {
      officialText = `${formatUsd(fallbackCallPrice)}${t('/call')}`
      payText = `${pay(fallbackCallPrice)}${t('/call')}`
    }
    return (
      <div ref={ref} className={className} style={style}>
        {head}
        <div className='pc'>
          {props.group?.label ?? t(p.familyKey)} ·{' '}
          {t('{{count}} models', { count: s?.modelCount ?? 0 })}
        </div>
        <div className='kv'>
          <div>
            <span>{t('Group ratio')}</span>
            <b className={best('ratio')}>{formatRatio(ratio)}</b>
          </div>
          <div>
            <span>{t('Saves vs official')}</span>
            <b>{ratio < 1 ? `${Math.round((1 - ratio) * 100)}%` : '—'}</b>
          </div>
          <div>
            <span>{t('Flagship')}</span>
            <span className='mn2'>
              {compareFlagship?.model_name ??
                fallbackCallModel?.model_name ??
                '—'}
            </span>
          </div>
          <div>
            <span>{t('Official $')}</span>
            <b className='of2'>{officialText}</b>
          </div>
          <div>
            <span>{t('You pay')}</span>
            <b className={best('pay')}>{payText}</b>
          </div>
          <div>
            <span>{t('P50 first token')}</span>
            <b className={best('latency')}>{health.p50}s</b>
          </div>
          <div>
            <span>{t('Success rate')}</span>
            <b className={best('success')}>{health.success}%</b>
          </div>
          <div>
            <span>{t('Context')}</span>
            <b>{context}</b>
          </div>
        </div>
        {footer}
      </div>
    )
  }

  const sample = flagship ? sampleCallUsd(flagship) : 0
  return (
    <div ref={ref} className={className} style={style}>
      {head}
      <div className='pc'>
        {t(p.familyKey)} ·{' '}
        {t('{{count}} models', { count: s?.modelCount ?? 0 })}
        {allGroups.length > 0
          ? ` · ${t('{{count}} groups', { count: allGroups.length })}`
          : ''}{' '}
        · {t('Context {{size}}', { size: context })}
      </div>
      {allGroups.length > 0 && (
        <div
          className={chipsExpanded ? 'chips is-expanded' : 'chips'}
          role='group'
          aria-label={t('Groups')}
        >
          {visibleGroups.map((g) => (
            <button
              key={g.name}
              type='button'
              aria-pressed={g.name === props.group?.name}
              title={
                g.desc && g.desc !== g.label ? `${g.name} · ${g.desc}` : g.name
              }
              onClick={() => props.onGroup(g.name)}
            >
              {g.label}
              <b>{formatRatio(g.ratio)}</b>
            </button>
          ))}
          {hasMoreGroups && (
            <button
              type='button'
              className={chipsExpanded ? 'chips-more is-open' : 'chips-more'}
              aria-expanded={chipsExpanded}
              onClick={() => setChipsExpanded((prev) => !prev)}
            >
              {chipsExpanded ? (
                <>
                  <span>{t('Collapse groups')}</span>
                  <ChevronUp className='chips-more-ico' aria-hidden='true' />
                </>
              ) : (
                <>
                  <span>{t('Expand all groups')}</span>
                  <em className='chips-more-cnt'>+{hiddenGroupCount}</em>
                  <ChevronDown className='chips-more-ico' aria-hidden='true' />
                </>
              )}
            </button>
          )}
        </div>
      )}
      <div className='th'>
        <span>{t('Model · per 1M tokens in / out')}</span>
        <span>{t('Official $')}</span>
        <span>{t('You pay ({{ratio}})', { ratio: formatRatio(ratio) })}</span>
      </div>
      {!s && (
        <div className='tr'>
          <span className='mn'>
            {props.loading
              ? t('Loading...')
              : t('Prices are not available right now')}
          </span>
        </div>
      )}
      {groupPriced.slice(0, 4).map((m) => {
        if (isPerCall(m)) {
          const price = officialPerCall(m) ?? m.model_price ?? 0
          return (
            <div className='tr' key={m.model_name}>
              <span className='mn'>{m.model_name}</span>
              <span className='of'>
                {formatUsd(price)}
                <small>{t('/call')}</small>
              </span>
              <span className='pay'>
                {pay(price)}
                <small>{t('/call')}</small>
              </span>
            </div>
          )
        }
        const o = officialPerMillion(m)
        return (
          <div className='tr' key={m.model_name}>
            <span className='mn'>{m.model_name}</span>
            <span className='of'>
              {formatUsd(o.input)} / {formatUsd(o.output)}
            </span>
            <span className='pay'>
              {pay(o.input)} / {pay(o.output)}
            </span>
          </div>
        )
      })}
      <div className='ms3'>
        <div className='m'>
          <small>
            {t('{{group}} ratio', {
              group: props.group?.label ?? t('Default'),
            })}
          </small>
          <b>{formatRatio(ratio)}</b>
        </div>
        <div className='m'>
          <small>{t('P50 first token')}</small>
          <b>{health.p50}s</b>
        </div>
        <div className='m'>
          <small>{t('Success · 24h')}</small>
          <b>{health.success}%</b>
        </div>
      </div>
      {flagship && (
        <div className='ex'>
          <span>
            {t('Try one: {{model}} · 2K in + 1K out', {
              model: flagship.model_name,
            })}
          </span>
          <b>{pay(sample)}</b>
          <s>{t('Official {{price}}', { price: formatUsd(sample) })}</s>
        </div>
      )}
      <div className='unit'>
        {t(
          'You pay = official USD price × group ratio. Latency and success rate are illustrative.'
        )}
      </div>
      {footer}
    </div>
  )
}
