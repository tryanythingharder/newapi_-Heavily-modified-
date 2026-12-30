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
import { ExternalLink, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { InfiniteCanvasFrame } from './infinite-canvas-frame'
import { useExternalStudioUrl } from './lib/external-studio-url'

export function ExternalStudioHandoff({ url }: { url: string }) {
  const { t } = useTranslation()
  return (
    <div className='flex min-h-[70svh] w-full items-center justify-center bg-[#f4f1ea] p-6 text-[#141413] dark:bg-[#161615] dark:text-[#f4f1ea]'>
      <div className='w-full max-w-md rounded-[22px] border border-black/15 bg-white p-6 text-center shadow-[0_20px_50px_rgba(20,20,19,0.12)] dark:border-white/14 dark:bg-[#1d1c1a]'>
        <div className='mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#ff4f1f]/12 text-[#ff4f1f]'>
          <Sparkles className='size-6' aria-hidden='true' />
        </div>
        <h1 className='mt-4 text-xl font-bold tracking-tight'>
          {t('AI Studio')}
        </h1>
        <p className='mt-2 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300'>
          {t(
            'AI Studio has moved to a dedicated standalone workspace connected directly to your relay account.'
          )}
        </p>
        <a
          href={url}
          target='_blank'
          rel='noopener noreferrer'
          className='mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#ff4f1f] px-5 text-sm font-bold text-white shadow-[0_8px_20px_rgba(255,79,31,0.3)] transition-colors hover:bg-[#e54014]'
        >
          <span>{t('Open AI Studio in New Tab')}</span>
          <ExternalLink className='size-4' aria-hidden='true' />
        </a>
      </div>
    </div>
  )
}

// Standalone public entry (top navbar). The console-embedded variant lives at
// /playground-canvas and reuses the same frame.
export function InfiniteCanvas() {
  const externalUrl = useExternalStudioUrl()
  if (externalUrl) {
    return <ExternalStudioHandoff url={externalUrl} />
  }
  // 创作台自带侧栏与顶栏，这里不再套主站公共导航，避免两层导航叠在一起。
  return (
    <div className='bg-background text-foreground relative h-svh w-full overflow-hidden'>
      <InfiniteCanvasFrame />
    </div>
  )
}
