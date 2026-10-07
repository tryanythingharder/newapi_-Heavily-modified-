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
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import { getPricing } from '@/features/pricing/api'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'

type AuthLayoutProps = {
  children: React.ReactNode
  /** 左栏报头 meta 行左侧文案（期号 — 场景） */
  metaLabel?: string
  /** 左栏引言区眉线 */
  quoteLabel?: string
  /** 左栏大字标语（可含红字/描边 span） */
  quoteTitle?: React.ReactNode
  /** 左栏引言正文（只写真实能力，不编造数据） */
  quoteText?: string
}

/** 真实上线天数（/api/status.start_time），取不到时返回 0 */
function useDaysOnline() {
  const { status } = useStatus()
  const startTime = Number(status?.start_time ?? 0)
  if (startTime <= 0) return 0
  return Math.max(1, Math.floor((Date.now() - startTime * 1000) / 86400000))
}

/* 未传品牌文案的认证页（忘记密码 / OTP / 重置密码 / OAuth 回调）使用默认标语 */
const DEFAULT_META_LABEL = 'ISSUE 02 — NEW API'
const DEFAULT_QUOTE_LABEL = 'NEW API — CONSOLE'
const DEFAULT_QUOTE_TITLE = (
  <>
    一个 Key，
    <br />
    <span className='text-primary'>所有模型</span>
    <br />
    <span
      className='text-transparent'
      style={{ WebkitTextStroke: '2px var(--background)' }}
    >
      随取随用。
    </span>
  </>
)
const DEFAULT_QUOTE_TEXT =
  '登录后创建令牌、监控用量、管理余额。全部上架模型已就位，价格与倍率公开可查。'

export function AuthLayout(props: AuthLayoutProps) {
  const {
    children,
    metaLabel = DEFAULT_META_LABEL,
    quoteLabel = DEFAULT_QUOTE_LABEL,
    quoteTitle = DEFAULT_QUOTE_TITLE,
    quoteText = DEFAULT_QUOTE_TEXT,
  } = props
  const { t } = useTranslation()
  const { systemName, logo, loading } = useSystemConfig()
  // 品牌区三列数据：全部为系统真实数据（/api/pricing + /api/status）
  const { data: pricing } = useQuery({
    queryKey: ['home-ticker-pricing'],
    queryFn: getPricing,
    staleTime: 5 * 60 * 1000,
  })
  const modelCount = pricing?.data?.length ?? 0
  const endpointCount = Object.keys(pricing?.supported_endpoint ?? {}).length
  const daysOnline = useDaysOnline()

  const figures: { value: string; sup?: string; label: string }[] = [
    {
      value: modelCount > 0 ? String(modelCount) : '—',
      label: 'MODELS 在线模型',
    },
    {
      value: endpointCount > 0 ? String(endpointCount) : '—',
      label: 'ENDPOINTS 端点',
    },
    {
      value: daysOnline > 0 ? String(daysOnline) : '—',
      label: 'DAYS 稳定运行',
    },
  ]

  const wordmark = (dark: boolean) => (
    <Link
      to='/'
      className='flex items-center gap-2.5 transition-opacity hover:opacity-80'
    >
      {loading ? (
        <Skeleton className='h-8 w-8 rounded-full' />
      ) : (
        <img
          src={logo}
          alt={t('Logo')}
          className='h-8 w-8 rounded-full object-cover'
        />
      )}
      <span
        className={`font-display text-xl font-black tracking-tight ${
          dark ? 'text-background' : 'text-foreground'
        }`}
      >
        {systemName}
      </span>
    </Link>
  )

  return (
    <div className='grid min-h-svh max-w-none lg:grid-cols-[1.1fr_1fr]'>
      {/* 左栏：墨底品牌区（杂志封面；窄屏隐藏） */}
      <aside className='bg-foreground text-background relative hidden flex-col overflow-hidden border-r-2 border-foreground p-12 lg:flex'>
        {/* 报头 meta 行 */}
        <div className='flex items-center justify-between border-b border-white/15 pb-3.5 font-mono text-[10.5px] font-bold tracking-[0.12em] text-[#8F8B80] uppercase'>
          <span>{metaLabel}</span>
          <span className='flex items-center gap-1.5 text-primary'>
            <span aria-hidden className='bg-primary inline-block size-1.5 rounded-full' />
            {daysOnline > 0 ? `SERVICE RUNNING — DAY ${daysOnline}` : 'SERVICE RUNNING'}
          </span>
        </div>

        {/* 品牌字标 */}
        <div className='mt-7'>{wordmark(true)}</div>

        {/* 引言区 */}
        <div className='relative z-2 my-auto py-10'>
          <span className='mb-6 block font-mono text-[10.5px] font-bold tracking-[0.14em] text-[#8F8B80] uppercase'>
            {quoteLabel}
          </span>
          <h2 className='leading-[0.98] font-black tracking-[-0.02em] [font-size:clamp(3rem,5.6vw,5.25rem)]'>
            {quoteTitle}
          </h2>
          <p className='mt-6 max-w-[44ch] text-[15px] leading-[1.8] text-white/60'>
            {quoteText}
          </p>
        </div>

        {/* 三列真实数据 */}
        <div className='relative z-10 grid grid-cols-3 gap-5 border-t-2 border-white/20 pt-5'>
          {figures.map((f) => (
            <div key={f.label}>
              <b className='font-display block text-[26px] leading-none font-black'>
                {f.value}
              </b>
              <span className='mt-1.5 block font-mono text-[9.5px] font-bold tracking-[0.12em] text-[#8F8B80] uppercase'>
                {f.label}
              </span>
            </div>
          ))}
        </div>

        {/* 巨号描边期号 */}
        <div
          aria-hidden
          className='pointer-events-none absolute right-[-30px] bottom-[60px] font-mono text-[200px] leading-[0.8] font-extrabold text-transparent select-none'
          style={{ WebkitTextStroke: '1.5px rgba(255,255,255,0.16)' }}
        >
          N°02
        </div>
      </aside>

      {/* 右栏：纸面表单区 */}
      <main className='relative flex flex-col'>
        {/* 窄屏顶栏：字标 + 注册入口 */}
        <div className='flex items-center justify-between border-b border-border px-6 py-4 lg:hidden'>
          {wordmark(false)}
        </div>

        <div className='flex flex-1 items-center justify-center px-6 py-10 sm:px-12'>
          <div className='w-full max-w-[440px]'>{children}</div>
        </div>
      </main>
    </div>
  )
}
