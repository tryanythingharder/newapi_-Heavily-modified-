import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import { useCloseOnEscape } from '../hooks/useCloseOnEscape'
import { usePreventBackgroundScroll } from '../hooks/usePreventBackgroundScroll'
import { CloseIcon } from './icons'
import Select from './Select'
import {
  NewApiAuthError,
  buildTokenLabel,
  fetchGroupImageModels,
  fetchNewApiSnapshot,
  fetchTokenRawKey,
  resolveTokenGroup,
  type NewApiSnapshot,
} from '../lib/newApiConfig'

const ONBOARDING_SEEN_KEY = 'image-playground-onboarding-v1'
const MANUAL_TOKEN = '__manual_token__'
const MANUAL_MODEL = '__manual_model__'

// 首次进入图像工场的保姆级分步引导（共 3 步 + 开始）。
// 面向没有中转站使用经验的新手：每步只做一件事，配说明与示意图。
// 已看过引导的浏览器通过 localStorage 标记不再弹出。
export default function OnboardingModal() {
  const [visible, setVisible] = useState(() => localStorage.getItem(ONBOARDING_SEEN_KEY) !== '1')
  const [step, setStep] = useState(0)
  const [state, setState] = useState<'loading' | 'ready' | 'auth' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const [snapshot, setSnapshot] = useState<NewApiSnapshot | null>(null)
  const [selectedTokenId, setSelectedTokenId] = useState<number | null>(null)
  const [selectedModel, setSelectedModel] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [applying, setApplying] = useState(false)
  const [applied, setApplied] = useState(false)

  const close = () => {
    localStorage.setItem(ONBOARDING_SEEN_KEY, '1')
    setVisible(false)
  }

  useCloseOnEscape(visible, close)
  usePreventBackgroundScroll(visible)

  useEffect(() => {
    if (!visible) return
    let cancelled = false
    setState('loading')
    fetchNewApiSnapshot()
      .then((result) => {
        if (cancelled) return
        setSnapshot(result)
        setState('ready')
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof NewApiAuthError) {
          setState('auth')
        } else {
          setState('error')
          setErrorMessage(err instanceof Error ? err.message : '加载失败')
        }
      })
    return () => {
      cancelled = true
    }
  }, [visible])

  useEffect(() => {
    if (!snapshot) return
    const token = snapshot.tokens.find((item) => item.id === selectedTokenId)
    const group = token ? resolveTokenGroup(token, snapshot.userGroup) : snapshot.userGroup
    let cancelled = false
    setModelsLoading(true)
    setModels([])
    setSelectedModel('')
    fetchGroupImageModels(group)
      .then((list) => {
        if (cancelled) return
        setModels(list)
        setSelectedModel(list[0] ?? '')
        setModelsLoading(false)
      })
      .catch(() => {
        if (cancelled) return
        setModels([])
        setModelsLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [snapshot, selectedTokenId])

  if (!visible) return null

  const enabledTokens = (snapshot?.tokens ?? []).filter((token) => token.status === 1)
  const selectedToken = snapshot?.tokens.find((item) => item.id === selectedTokenId) ?? null
  const groupLabel = snapshot
    ? selectedToken
      ? snapshot.groups[resolveTokenGroup(selectedToken, snapshot.userGroup)]?.desc || resolveTokenGroup(selectedToken, snapshot.userGroup)
      : snapshot.groups[snapshot.userGroup]?.desc || snapshot.userGroup || '默认分组'
    : ''

  const tokenOptions = state !== 'ready' || !snapshot
    ? [{ label: state === 'loading' ? '正在加载令牌…' : '暂无可选令牌', value: MANUAL_TOKEN }]
    : [
        { label: enabledTokens.length > 0 ? '请选择令牌' : '暂无启用中的令牌', value: MANUAL_TOKEN },
        ...enabledTokens.map((token) => ({
          label: buildTokenLabel(token, snapshot.userGroup, snapshot.groups),
          value: String(token.id),
        })),
      ]

  const modelOptions = models.length > 0
    ? models.map((model) => ({ label: model, value: model }))
    : [{ label: modelsLoading ? '正在加载模型…' : '稍后在设置中选择模型', value: MANUAL_MODEL }]

  const handleFinish = async () => {
    if (!selectedToken) return
    setApplying(true)
    try {
      const key = await fetchTokenRawKey(selectedToken.id)
      const model = selectedModel
      const state = useStore.getState()
      const profiles = state.settings.profiles.map((profile) =>
        profile.id === state.settings.activeProfileId ? { ...profile, apiKey: key, model, newApiTokenId: selectedToken.id } : profile,
      )
      await state.setSettings({ profiles })
      setApplied(true)
      setStep(3)
    } catch {
      setApplying(false)
      // 密钥获取失败时保持当前步骤，让用户重试或跳过
    }
  }

  const handleDone = () => {
    localStorage.setItem(ONBOARDING_SEEN_KEY, '1')
    setVisible(false)
  }

  // —— 步骤指示器 ——
  const steps = ['认识界面', '选令牌', '选模型', '开始']
  const stepHeader = (
    <div className="mb-5 flex items-center justify-center gap-2">
      {steps.map((label, idx) => (
        <div key={label} className="flex items-center gap-2">
          <div
            className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition-colors ${
              idx < step
                ? 'bg-green-500 text-white'
                : idx === step
                  ? 'bg-blue-500 text-white'
                  : 'bg-gray-200 text-gray-400 dark:bg-white/[0.08] dark:text-gray-500'
            }`}
          >
            {idx < step ? '✓' : idx + 1}
          </div>
          <span className={`text-[11px] font-medium ${idx === step ? 'text-gray-700 dark:text-gray-200' : 'text-gray-400 dark:text-gray-500'}`}>
            {label}
          </span>
          {idx < steps.length - 1 && <div className="h-px w-4 bg-gray-200 dark:bg-white/[0.08]" />}
        </div>
      ))}
    </div>
  )

  const footer = (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
      {step > 0 && (
        <button
          type="button"
          onClick={() => setStep(step - 1)}
          className="flex w-full sm:w-auto items-center justify-center rounded-2xl bg-[#f4f4f5] px-5 py-3 text-[15px] font-semibold text-gray-600 transition-all hover:bg-gray-200 dark:bg-[#27272a] dark:text-gray-300 dark:hover:bg-[#3f3f46]"
        >
          上一步
        </button>
      )}
      {step < 3 ? (
        <button
          type="button"
          onClick={() => setStep(step + 1)}
          disabled={step === 1 ? !selectedToken : step === 2 ? !selectedModel : false}
          className="flex w-full sm:w-auto flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-500 px-5 py-3 text-[15px] font-semibold text-gray-900 transition-all hover:bg-blue-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {step === 0 ? '下一步：选择令牌' : step === 1 ? '下一步：选择模型' : step === 2 ? '完成配置，开始使用' : '开始使用'}
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleDone}
          className="flex w-full sm:w-auto flex-1 items-center justify-center rounded-2xl bg-green-500 px-5 py-3 text-[15px] font-semibold text-white transition-all hover:bg-green-600 active:scale-[0.98]"
        >
          开始生成图片 🎨
        </button>
      )}
      <button
        type="button"
        onClick={close}
        className="text-[13px] text-gray-400 underline-offset-2 transition-colors hover:text-gray-600 hover:underline dark:text-gray-500 dark:hover:text-gray-300"
      >
        跳过引导
      </button>
    </div>
  )

  return createPortal(
    <div
      data-no-drag-select
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      onClick={handleDone}
    >
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm animate-overlay-in" />
      <div
        className="relative z-10 w-full max-w-lg rounded-[2rem] border border-white/50 bg-white/95 p-6 pb-7 shadow-2xl ring-1 ring-black/5 animate-modal-in dark:border-white/[0.08] dark:bg-gray-900/95 dark:ring-white/10 flex flex-col"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="absolute right-4 top-4">
          <button
            type="button"
            onClick={handleDone}
            className="rounded-full p-2 text-gray-400 transition-colors hover:bg-gray-200 hover:text-gray-600 dark:hover:bg-white/[0.08] dark:hover:text-gray-200"
            aria-label="关闭"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        {stepHeader}

        {/* —— 第 0 步：认识界面 —— */}
        {step === 0 && (
          <>
            <h3 className="mb-2 text-center text-xl font-bold text-gray-800 dark:text-gray-100">
              欢迎使用图像工场 🎨
            </h3>
            <p className="mb-5 text-center text-[14px] leading-relaxed text-gray-500 dark:text-gray-400">
              这里可以调用你账号额度内的 AI 模型生成图片。<br />
              花不到一分钟完成配置，我们一步步来：
            </p>
            <div className="mb-6 space-y-2.5">
              <div className="flex items-start gap-3 rounded-xl bg-gray-50/80 px-4 py-3 dark:bg-white/[0.04]">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-blue-500 text-[11px] font-bold text-white">1</span>
                <div className="text-[13.5px] leading-relaxed text-gray-600 dark:text-gray-300">
                  <b className="text-gray-800 dark:text-gray-100">选择「API 令牌」</b>
                  <span className="block text-[12.5px] text-gray-500 dark:text-gray-400">令牌就是你账号的"钥匙"，它属于哪个分组，就能用哪些模型、按什么价格计费。后面从下拉里选一个就行。</span>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-xl bg-gray-50/80 px-4 py-3 dark:bg-white/[0.04]">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-blue-500 text-[11px] font-bold text-white">2</span>
                <div className="text-[13.5px] leading-relaxed text-gray-600 dark:text-gray-300">
                  <b className="text-gray-800 dark:text-gray-100">选择「模型」</b>
                  <span className="block text-[12.5px] text-gray-500 dark:text-gray-400">选好令牌后，界面会自动列出这个分组能用的生图模型，挑一个点击即可，不用自己记名字。</span>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-xl bg-gray-50/80 px-4 py-3 dark:bg-white/[0.04]">
                <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-blue-500 text-[11px] font-bold text-white">3</span>
                <div className="text-[13.5px] leading-relaxed text-gray-600 dark:text-gray-300">
                  <b className="text-gray-800 dark:text-gray-100">输入描述，点生成</b>
                  <span className="block text-[12.5px] text-gray-500 dark:text-gray-400">在下方输入框用一句中文描述想要的画面（例如"一只在阳光下打盹的橘猫，水彩风格"），点右下角蓝色箭头就开始生成，费用从你的账号余额里按量扣除。</span>
                </div>
              </div>
            </div>
            {state === 'auth' && (
              <div className="mb-5 rounded-xl bg-amber-50 px-4 py-3 text-center text-[13px] leading-relaxed text-amber-700 dark:bg-amber-500/[0.08] dark:text-amber-300">
                ⚠️ 检测到你还未登录本站。请先在本站登录后<b>刷新本页面</b>再进入引导，否则无法读取你的令牌。
              </div>
            )}
          </>
        )}

        {/* —— 第 1 步：选令牌 —— */}
        {step === 1 && (
          <>
            <h3 className="mb-1 text-center text-xl font-bold text-gray-800 dark:text-gray-100">
              第 1 步：选择你的 API 令牌
            </h3>
            <p className="mb-5 text-center text-[13px] leading-relaxed text-gray-500 dark:text-gray-400">
              令牌决定了你用哪些模型、按什么价格计费。<br />
              不确定选哪个？选名字里带「默认」或最像日常使用的那个即可。
            </p>
            {state === 'auth' ? (
              <div className="mb-6 rounded-xl bg-amber-50 px-4 py-4 text-center text-[13px] leading-relaxed text-amber-700 dark:bg-amber-500/[0.08] dark:text-amber-300">
                你还未登录本站，读不到令牌列表。<br />
                请先登录本站账号，然后<b>刷新本页面</b>重新进入引导。<br />
                也可以点「跳过引导」，稍后在「设置 → API 配置」中手动填写。
              </div>
            ) : (
              <div className="mb-6">
                <Select
                  value={selectedTokenId ? String(selectedTokenId) : MANUAL_TOKEN}
                  onChange={(value) => setSelectedTokenId(value === MANUAL_TOKEN ? null : Number(value))}
                  options={tokenOptions}
                  disabled={state !== 'ready'}
                  className="w-full rounded-xl border border-gray-200/70 bg-white/60 px-3 py-3 text-sm text-gray-700 outline-none transition focus:border-blue-300 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-gray-200 dark:focus:border-blue-500/50"
                />
                {state === 'error' && (
                  <div className="mt-2 text-xs text-red-500">
                    读取令牌列表失败：{errorMessage}。可跳过引导后在设置中手动配置。
                  </div>
                )}
                {state === 'ready' && selectedToken && (
                  <div className="mt-3 rounded-xl bg-blue-50/80 px-4 py-2.5 text-[12.5px] text-blue-600 dark:bg-blue-500/[0.08] dark:text-blue-300">
                    ✓ 已选择「{selectedToken.name}」— 所属分组：{groupLabel}，费用将按该分组价格从你的余额扣除。
                  </div>
                )}
                {state === 'ready' && enabledTokens.length === 0 && (
                  <div className="mt-3 rounded-xl bg-gray-50/80 px-4 py-3 text-[12.5px] leading-relaxed text-gray-500 dark:bg-white/[0.04] dark:text-gray-400">
                    你的账号还没有启用中的令牌。请先回到本站控制台 → <b>API 令牌</b> → 新建一个令牌（保持启用状态），再回来刷新本页面。
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* —— 第 2 步：选模型 —— */}
        {step === 2 && (
          <>
            <h3 className="mb-1 text-center text-xl font-bold text-gray-800 dark:text-gray-100">
              第 2 步：选择生图模型
            </h3>
            <p className="mb-5 text-center text-[13px] leading-relaxed text-gray-500 dark:text-gray-400">
              下面是「{groupLabel}」分组可用的生图模型，已自动过滤出支持图片生成的。<br />
              拿不准就选列表里的第一个，之后随时能换。
            </p>
            <div className="mb-6">
              <Select
                value={selectedModel || MANUAL_MODEL}
                onChange={(value) => setSelectedModel(value === MANUAL_MODEL ? '' : String(value))}
                options={modelOptions}
                disabled={modelsLoading || models.length === 0}
                className="w-full rounded-xl border border-gray-200/70 bg-white/60 px-3 py-3 text-sm text-gray-700 outline-none transition focus:border-blue-300 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-gray-200 dark:focus:border-blue-500/50"
              />
              <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                {modelsLoading
                  ? '正在读取分组可用模型…'
                  : models.length === 0
                    ? '该分组下暂未读到生图模型。可以跳过引导，在「设置 → API 配置」中手动输入模型 ID，或换个分组的令牌。'
                    : `共 ${models.length} 个可用，选中后仍可在设置中随时更改。`}
              </div>
            </div>
          </>
        )}

        {/* —— 第 3 步：完成 —— */}
        {step === 3 && (
          <>
            <div className="mb-4 mt-2 flex justify-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-green-600 dark:bg-green-500/15 dark:text-green-400">
                <svg className="h-8 w-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                </svg>
              </div>
            </div>
            <h3 className="mb-2 text-center text-xl font-bold text-gray-800 dark:text-gray-100">
              配置完成！
            </h3>
            <p className="mb-5 text-center text-[13.5px] leading-relaxed text-gray-500 dark:text-gray-400">
              已为你填好密钥与模型：<br />
              <b className="text-gray-700 dark:text-gray-200">{selectedToken?.name}</b>（{groupLabel}）+ <b className="text-gray-700 dark:text-gray-200">{selectedModel}</b>
            </p>
            <div className="mb-6 rounded-xl bg-gray-50/80 px-4 py-4 text-[13px] leading-relaxed text-gray-600 dark:bg-white/[0.04] dark:text-gray-300">
              <b className="block text-gray-800 dark:text-gray-100">最后一步：开始创作</b>
              关闭本引导后，在底部输入框用一句中文描述你想要的画面（如"黄昏沙滩上的灯塔，油画风格"），点右下角蓝色箭头即可生成。<br />
              <span className="text-gray-500 dark:text-gray-400">生成的图片会出现在画廊里，可收藏、下载或复用配置。有什么想调的（尺寸/质量/格式）都在输入框下方那一排。</span>
            </div>
            <div className="mb-6 rounded-xl bg-blue-50/70 px-4 py-3 text-[12.5px] leading-relaxed text-blue-700 dark:bg-blue-500/[0.08] dark:text-blue-300">
              <b className="block text-blue-800 dark:text-blue-200">收藏夹和历史记录会跟着账号走</b>
              换设备或换浏览器后，用同一账号登录就能看到之前的记录（图片本体存在生成它的那台设备上，同步过来的记录会标注「原图不在本设备」）。
            </div>
          </>
        )}

        {footer}
      </div>
    </div>,
    document.body,
  )
}
