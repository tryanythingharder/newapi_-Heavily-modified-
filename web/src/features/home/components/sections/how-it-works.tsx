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

/* 三步快查面板（营销展示位文案，对齐 prototypes/type-magazine 首版） */
const STEPS = [
  {
    num: '01',
    title: '注册领取体验金',
    desc: '邮箱即注册，送 ¥5.00 体验额度，无需绑卡。',
  },
  {
    num: '02',
    title: '创建 API 令牌',
    desc: '控制台一键生成 sk- 令牌，可设额度与过期时间。',
  },
  {
    num: '03',
    title: '改一行 base_url',
    desc: 'OpenAI SDK 完全兼容，所有模型随取随用。',
  },
]

export function HowItWorks() {
  return (
    <section className='relative z-10 px-6 pb-20 md:pb-24'>
      <div className='mx-auto grid max-w-6xl grid-cols-1 gap-5 lg:grid-cols-[1.2fr_1fr]'>
        {/* 终端窗口 */}
        <div className='border-2 border-foreground bg-foreground text-[#E8E4D8]'>
          <div className='flex items-center gap-2 border-b-2 border-black bg-[#23211E] px-4 py-2.5 font-mono text-[11px] font-bold tracking-[0.08em] text-[#8F8B80]'>
            QUICKSTART.PY — 三步跑通
          </div>
          <pre className='overflow-x-auto p-6 font-mono text-[13px] leading-[1.85]'>
            <code>
              <span className='text-[#6E6A60]'>
                # 换掉 base_url 和 key，其余代码一行不动
              </span>
              {'\n'}
              <span className='text-primary'>from</span> openai{' '}
              <span className='text-primary'>import</span> OpenAI
              {'\n\n'}
              client = OpenAI({'\n'}
              {'    '}base_url=
              <span className='text-[#F0C29A]'>
                &quot;https://api.newapi.pro/v1&quot;
              </span>
              ,{'\n'}
              {'    '}api_key=
              <span className='text-[#F0C29A]'>&quot;sk-...&quot;</span>,
              {'\n'})
              {'\n\n'}
              resp = client.chat.completions.create({'\n'}
              {'    '}model=
              <span className='text-[#F0C29A]'>&quot;gpt-5&quot;</span>,
              {'\n'}
              {'    '}messages=[{'{'}
              <span className='text-[#F0C29A]'>&quot;role&quot;</span>:{' '}
              <span className='text-[#F0C29A]'>&quot;user&quot;</span>,{'\n'}
              {'               '}
              <span className='text-[#F0C29A]'>&quot;content&quot;</span>:{' '}
              <span className='text-[#F0C29A]'>&quot;你好，大模型！&quot;</span>
              {'}'}],{'\n'})
            </code>
          </pre>
        </div>

        {/* 三步面板 */}
        <div className='border-2 border-foreground bg-card p-7'>
          <span className='font-mono text-[11px] font-bold tracking-[0.16em] uppercase'>
            <span className='text-primary'>§02</span> HOW IT WORKS — 三步
          </span>
          <div className='mt-2.5'>
            {STEPS.map((s) => (
              <div
                key={s.num}
                className='flex items-start gap-4 border-b border-border py-4 last:border-b-0'
              >
                <span className='pt-0.5 font-mono text-[13px] font-extrabold text-primary'>
                  {s.num}
                </span>
                <div>
                  <b className='block text-[15px] font-extrabold'>
                    {s.title}
                  </b>
                  <span className='text-muted-foreground text-[13px]'>
                    {s.desc}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <Link
            to='/sign-up'
            className='mt-4 flex h-11 w-full items-center justify-center gap-2 bg-primary text-sm font-semibold text-white transition-colors hover:bg-[#c92315]'
          >
            现在就试
            <ArrowRight className='size-4' />
          </Link>
        </div>
      </div>
    </section>
  )
}
