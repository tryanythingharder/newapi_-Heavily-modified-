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
import { CherryStudio } from '@lobehub/icons'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ArrowRight, BookOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'
import { getPricing } from '@/features/pricing/api'

// Stylized three-dots indicator representing "More"
const MoreIcon = () => (
  <svg
    className='text-muted-foreground/60 group-hover:text-foreground size-6 shrink-0 transition-colors'
    viewBox='0 0 24 24'
    fill='none'
    xmlns='http://www.w3.org/2000/svg'
  >
    <circle cx='6' cy='12' r='2' fill='currentColor' />
    <circle cx='12' cy='12' r='2' fill='currentColor' />
    <circle cx='18' cy='12' r='2' fill='currentColor' />
  </svg>
)

export function Hero(props: HeroProps) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const docsUrl =
    (status?.docs_link as string | undefined) || 'https://docs.newapi.pro'

  // 封面数据卡：模型数为真实 /api/pricing 数量，其余为系统真实状态
  const { data: pricing } = useQuery({
    queryKey: ['hero-cover-pricing'],
    queryFn: getPricing,
    staleTime: 5 * 60 * 1000,
  })
  const modelCount = pricing?.data?.length ?? 0
  const coverStats = [
    { value: modelCount > 0 ? `${modelCount}` : '—', label: 'MODELS' },
    {
      value: status?.version ? `v${status.version}` : '—',
      label: 'VERSION',
    },
    {
      value:
        (status?.start_time as number | undefined) != null
          ? new Date(Number(status.start_time) * 1000)
              .toISOString()
              .slice(0, 10)
              .replaceAll('-', '.')
          : '—',
      label: 'SINCE',
    },
  ]

  const renderDocsButton = () => {
    const isExternal = docsUrl.startsWith('http')
    if (isExternal) {
      return (
        <Button
          variant='outline'
          className='group border-border/50 hover:border-border hover:bg-muted/50 inline-flex h-11 items-center gap-1.5 rounded-lg px-5 text-sm font-medium'
          render={
            <a href={docsUrl} target='_blank' rel='noopener noreferrer' />
          }
        >
          <BookOpen className='text-muted-foreground/80 group-hover:text-foreground size-4 transition-colors duration-200' />
          <span>{t('Docs')}</span>
        </Button>
      )
    }
    return (
      <Button
        variant='outline'
        className='group border-border/50 hover:border-border hover:bg-muted/50 inline-flex h-11 items-center gap-1.5 rounded-lg px-5 text-sm font-medium'
        render={<Link to={docsUrl} />}
      >
        <BookOpen className='text-muted-foreground/80 group-hover:text-foreground size-4 transition-colors duration-200' />
        <span>{t('Docs')}</span>
      </Button>
    )
  }

  return (
    <section className='relative z-10 overflow-hidden px-6 pt-24 pb-16 md:pb-20'>
      {/* 网格底纹（墨色发丝，杂志纸面） */}
      <div
        aria-hidden
        className='pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_30%,black_20%,transparent_100%)] bg-[size:4rem_4rem] opacity-[0.35]'
      />

      {/* 报头 meta 行：期号 — 服务状态 — 卷号 */}
      <div className='mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 border-b border-border py-2.5 font-mono text-[10.5px] font-bold tracking-[0.12em] text-muted-foreground uppercase'>
        <span>ISSUE 02 — LLM GATEWAY</span>
        <span className='flex items-center gap-1.5 text-primary'>
          <span aria-hidden className='inline-block size-1.5 rounded-full bg-primary' />
          {(() => {
            const days = (() => {
              const st = Number(status?.start_time ?? 0)
              return st > 0
                ? Math.max(1, Math.floor((Date.now() - st * 1000) / 86400000))
                : 0
            })()
            return days > 0
              ? `SERVICE RUNNING — DAY ${days}`
              : 'SERVICE RUNNING'
          })()}
        </span>
        <span className='hidden md:inline'>2026 — VOL.2</span>
      </div>

      <div className='mx-auto mt-10 grid max-w-6xl grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-10'>
        {/* 左列：期号 + 大标题 + 描述 + 动作 + 应用支持 */}
        <div className='relative flex flex-col items-start text-left lg:col-span-7'>
          {/* 巨号描边期号 */}
          <div
            aria-hidden
            className='pointer-events-none absolute -top-10 right-0 hidden select-none font-mono text-[120px] leading-none font-extrabold text-transparent lg:block'
            style={{ WebkitTextStroke: '1.5px var(--border)' }}
          >
            №02
          </div>

          <div className='landing-animate-fade-up mb-5 inline-flex items-center gap-2 opacity-0'>
            <span className='h-[2px] w-7 bg-primary' />
            <span className='font-mono text-[11px] font-bold tracking-[0.16em] text-muted-foreground uppercase'>
              THE UNIFIED GATEWAY — 大模型统一网关
            </span>
          </div>

          <h1
            className='landing-animate-fade-up text-[clamp(3.5rem,7.5vw,7rem)] leading-[1.04] font-black tracking-[-0.02em]'
            style={{ animationDelay: '60ms' }}
          >
            一个入口，
            <br />
            <span className='text-primary'>调用所有</span>
            <br />
            <span
              className='text-transparent'
              style={{ WebkitTextStroke: '2px var(--foreground)' }}
            >
              大模型。
            </span>
          </h1>
          <p
            className='landing-animate-fade-up text-muted-foreground/80 mt-6 max-w-xl text-base leading-relaxed opacity-0 md:text-[15px]'
            style={{ animationDelay: '120ms' }}
          >
            New API 把 GPT、Claude、Gemini、DeepSeek、Qwen
            收进同一个接口，同一本账。统一计费、透明倍率、秒级故障切换 ——
            你只管创造，路由的事交给我们。
          </p>

          <div
            className='landing-animate-fade-up mt-8 flex flex-wrap items-center gap-3 opacity-0'
            style={{ animationDelay: '180ms' }}
          >
            {props.isAuthenticated ? (
              <>
                <Button
                  className='group h-11 rounded-lg px-5 text-sm font-medium'
                  render={<Link to='/dashboard' />}
                >
                  {t('Go to Dashboard')}
                  <ArrowRight className='ml-1.5 size-4 transition-transform duration-200 group-hover:translate-x-0.5' />
                </Button>
                {renderDocsButton()}
              </>
            ) : (
              <>
                <Button
                  className='group h-11 rounded-lg px-5 text-sm font-medium'
                  render={<Link to='/sign-up' />}
                >
                  {t('Get Started')}
                  <ArrowRight className='ml-1.5 size-4 transition-transform duration-200 group-hover:translate-x-0.5' />
                </Button>
                <Button
                  variant='outline'
                  className='border-border/50 hover:border-border hover:bg-muted/50 h-11 rounded-lg px-5 text-sm font-medium'
                  render={<Link to='/pricing' />}
                >
                  {t('View Pricing')}
                </Button>
                {renderDocsButton()}
              </>
            )}
          </div>

          {/* Supported Apps */}
          <div
            className='landing-animate-fade-up mt-10 w-full max-w-xl opacity-0'
            style={{ animationDelay: '240ms' }}
          >
            <div className='mb-4 flex flex-col gap-1'>
              <span className='text-muted-foreground/50 text-[10px] font-bold tracking-[0.15em] uppercase'>
                {t('Supported Applications')}
              </span>
            </div>
            <div className='flex flex-wrap items-center gap-3'>
              <a
                href='https://cherry-ai.com'
                target='_blank'
                rel='noopener noreferrer'
                className='group border-border/40 bg-muted/15 text-foreground/80 hover:border-border hover:bg-muted/30 hover:text-foreground flex items-center gap-3 rounded-full border px-5 py-2.5 text-sm font-medium transition-all duration-300 hover:scale-[1.02]'
              >
                <CherryStudio.Color size={24} className='shrink-0' />
                <span>Cherry Studio</span>
              </a>

              <a
                href='https://ccswitch.io'
                target='_blank'
                rel='noopener noreferrer'
                className='group border-border/40 bg-muted/15 text-foreground/80 hover:border-border hover:bg-muted/30 hover:text-foreground flex items-center gap-3 rounded-full border px-5 py-2.5 text-sm font-medium transition-all duration-300 hover:scale-[1.02]'
              >
                <img
                  src='https://ccswitch.io/favicon.png'
                  alt='CC Switch'
                  className='size-6 shrink-0 rounded-md object-contain'
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                    const fallback = e.currentTarget.nextSibling as HTMLElement
                    if (fallback) fallback.style.display = 'flex'
                  }}
                />
                <span
                  style={{ display: 'none' }}
                  className='size-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-[10px] font-bold text-primary'
                >
                  CC
                </span>
                <span>CC Switch</span>
              </a>

              <div className='group border-border/40 bg-muted/15 text-foreground/55 hover:border-border hover:bg-muted/30 hover:text-foreground flex cursor-default items-center gap-2.5 rounded-full border px-5 py-2.5 text-sm font-medium transition-all duration-300 hover:scale-[1.02]'>
                <MoreIcon />
                <span>{t('More Apps')}</span>
              </div>
            </div>
          </div>
        </div>

        {/* 右列：封面数据卡（200+ 模型在线目录） */}
        <div
          className='landing-animate-fade-up flex w-full justify-center opacity-0 lg:col-span-5'
          style={{ animationDelay: '320ms' }}
        >
          <div className='relative w-full max-w-md border-2 border-foreground bg-card shadow-[6px_6px_0_var(--primary)]'>
            <div className='absolute -top-3 right-5 bg-primary px-3 py-1 font-mono text-[10px] font-extrabold tracking-[0.14em] text-white uppercase'>
              New Issue
            </div>
            <div className='p-7'>
              <div
                aria-hidden
                className='font-mono text-6xl leading-none font-extrabold text-transparent'
                style={{ WebkitTextStroke: '1.5px var(--primary)' }}
              >
                02
              </div>
              <h2 className='mt-5 text-2xl font-black tracking-tight md:text-3xl'>
                {modelCount > 0 ? `${modelCount} 模型` : '在线模型'}
                <br />
                在线目录
              </h2>
              <div className='mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-dashed pt-6'>
                {coverStats.map((s) => (
                  <div key={s.label}>
                    <div className='font-mono text-xl font-extrabold tracking-tight'>
                      {s.value}
                    </div>
                    <div className='text-muted-foreground/70 mt-0.5 font-mono text-[10px] font-bold tracking-[0.12em]'>
                      {s.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

interface HeroProps {
  className?: string
  isAuthenticated?: boolean
}
