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
  AudioLines,
  Clapperboard,
  Cpu,
  Image as ImageIcon,
  Layers,
  MessageSquareText,
  Puzzle,
  Sparkles,
} from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import {
  classifyModelCategory,
  getMediaModelSubkind,
  requiresTaskPluginBadge,
  type MediaSubkind,
  type ModelCategory,
} from '../lib/model-category'
import type { PricingModel } from '../types'

export interface CategoryTabsProps {
  models: PricingModel[]
  category: ModelCategory
  mediaSubkind: MediaSubkind
  onCategoryChange: (category: ModelCategory) => void
  onMediaSubkindChange: (subkind: MediaSubkind) => void
}

const SUBKIND_ORDER: Array<{
  key: Exclude<MediaSubkind, 'all'>
  labelKey: string
  icon: React.ReactNode
}> = [
  {
    key: 'image',
    labelKey: 'Image Generation',
    icon: <ImageIcon className='size-3.5' aria-hidden='true' />,
  },
  {
    key: 'video',
    labelKey: 'Video Generation',
    icon: <Clapperboard className='size-3.5' aria-hidden='true' />,
  },
  {
    key: 'audio',
    labelKey: 'Audio & Speech',
    icon: <AudioLines className='size-3.5' aria-hidden='true' />,
  },
  {
    key: 'task',
    labelKey: 'Task Plugins',
    icon: <Puzzle className='size-3.5' aria-hidden='true' />,
  },
  {
    key: 'embedding',
    labelKey: 'Embedding & Rerank',
    icon: <Cpu className='size-3.5' aria-hidden='true' />,
  },
]

/**
 * Primary v7 Model Plaza category partition:
 * separates LLM chat/reasoning models from Image / Video / Audio / Task-plugin models.
 */
export function CategoryTabs(props: CategoryTabsProps) {
  const { t } = useTranslation()

  const counts = useMemo(() => {
    let llm = 0
    let media = 0
    const sub: Record<Exclude<MediaSubkind, 'all'>, number> = {
      image: 0,
      video: 0,
      audio: 0,
      task: 0,
      embedding: 0,
    }
    for (const m of props.models) {
      if (classifyModelCategory(m) === 'llm') {
        llm += 1
      } else {
        media += 1
        const sk = getMediaModelSubkind(m)
        sub[sk] += 1
        if (sk !== 'task' && requiresTaskPluginBadge(m)) {
          sub.task += 1
        }
      }
    }
    return { llm, media, total: props.models.length, sub }
  }, [props.models])

  const visibleSubkinds = SUBKIND_ORDER.filter((s) => counts.sub[s.key] > 0)

  return (
    <div className='pz-cat-wrap'>
      <div
        role='tablist'
        aria-label={t('Model Category')}
        className='pz-cat-bar'
      >
        <div className='pz-cat-primary'>
          <button
            type='button'
            role='tab'
            aria-selected={props.category === 'llm'}
            className={`pz-cat-tab is-llm ${props.category === 'llm' ? 'on' : ''}`}
            onClick={() => props.onCategoryChange('llm')}
          >
            <span className='pz-cat-ico'>
              <MessageSquareText className='size-4' aria-hidden='true' />
            </span>
            <span className='pz-cat-copy'>
              <span className='pz-cat-title'>
                {t('LLM Models')}
                <b className='pz-cat-cnt'>{counts.llm}</b>
              </span>
              <span className='pz-cat-sub'>
                {t('Chat, Reasoning & Coding · Token billing')}
              </span>
            </span>
          </button>

          <button
            type='button'
            role='tab'
            aria-selected={props.category === 'media'}
            className={`pz-cat-tab is-media ${props.category === 'media' ? 'on' : ''}`}
            onClick={() => props.onCategoryChange('media')}
          >
            <span className='pz-cat-ico'>
              <Sparkles className='size-4' aria-hidden='true' />
            </span>
            <span className='pz-cat-copy'>
              <span className='pz-cat-title'>
                {t('Image, Video, Audio & Task Models')}
                <b className='pz-cat-cnt'>{counts.media}</b>
              </span>
              <span className='pz-cat-sub'>
                {t('Visual, Video, Speech & Task plugin billing')}
              </span>
            </span>
          </button>
        </div>

        <button
          type='button'
          role='tab'
          aria-selected={props.category === 'all'}
          className={`pz-cat-all ${props.category === 'all' ? 'on' : ''}`}
          onClick={() => props.onCategoryChange('all')}
        >
          <Layers className='size-3.5' aria-hidden='true' />
          <span>{t('All Models')}</span>
          <b>{counts.total}</b>
        </button>
      </div>

      {props.category === 'media' && (
        <div className='pz-media-strip'>
          <div
            role='group'
            aria-label={t('Media model type')}
            className='pz-media-pills'
          >
            <button
              type='button'
              className={`pz-media-pill ${props.mediaSubkind === 'all' ? 'on' : ''}`}
              aria-pressed={props.mediaSubkind === 'all'}
              onClick={() => props.onMediaSubkindChange('all')}
            >
              <span>{t('All Media & Tasks')}</span>
              <b>{counts.media}</b>
            </button>

            {visibleSubkinds.map((item) => (
              <button
                key={item.key}
                type='button'
                className={`pz-media-pill ${props.mediaSubkind === item.key ? 'on' : ''}`}
                aria-pressed={props.mediaSubkind === item.key}
                onClick={() => props.onMediaSubkindChange(item.key)}
              >
                {item.icon}
                <span>{t(item.labelKey)}</span>
                <b>{counts.sub[item.key]}</b>
              </button>
            ))}
          </div>

          <span className='pz-media-tip'>
            <Puzzle className='size-3.5 shrink-0' aria-hidden='true' />
            <span>
              {t(
                'Some media & video models require task plugins or per-call/tiered pricing — open a card for specs.'
              )}
            </span>
          </span>
        </div>
      )}
    </div>
  )
}
