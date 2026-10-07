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
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

interface CTAProps {
  className?: string
  isAuthenticated?: boolean
}

export function CTA(props: CTAProps) {
  const { t } = useTranslation()

  if (props.isAuthenticated) {
    return null
  }

  return (
    <section className='relative z-10 overflow-hidden bg-primary text-white'>
      <div className='relative mx-auto max-w-6xl px-6 pt-24 pb-28 text-center md:pt-28 md:pb-32'>
        <p className='flex items-center justify-center gap-3 font-mono text-[11px] font-bold tracking-[0.16em] uppercase'>
          <span aria-hidden className='h-0.5 w-7 bg-white' />
          READY — 现在开始
          <span aria-hidden className='h-0.5 w-7 bg-white' />
        </p>
        <h2 className='mt-7 font-display text-[clamp(3rem,7vw,6.875rem)] leading-[0.95] font-black tracking-[-0.03em]'>
          别再管七七八八
          <br />
          的 API 了。<span className='text-foreground'>✳</span>
        </h2>
        <div className='mt-11 flex items-center justify-center gap-3.5'>
          <Button
            className='group h-12 rounded-none border-2 border-foreground bg-foreground px-7 text-sm font-semibold text-white hover:bg-white hover:text-foreground'
            render={<Link to='/sign-up' />}
          >
            {t('Get Started')}
            <ArrowRight className='ml-1 size-4 transition-transform duration-200 group-hover:translate-x-0.5' />
          </Button>
          <Button
            variant='outline'
            className='h-12 rounded-none border-2 border-white bg-transparent px-7 text-sm font-semibold text-white hover:bg-white hover:text-primary'
            render={<Link to='/pricing' />}
          >
            {t('View Pricing')}
          </Button>
        </div>
        <div
          aria-hidden
          className='pointer-events-none absolute -bottom-8 left-1/2 -translate-x-1/2 font-mono text-[clamp(5rem,13vw,12.5rem)] font-extrabold tracking-[0.05em] whitespace-nowrap text-black/12 select-none'
        >
          NEWAPI
        </div>
      </div>
    </section>
  )
}
