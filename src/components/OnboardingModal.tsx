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

// 首次进入图像工场的引导：选择 new-api 令牌（决定分组）与模型，可跳过。
// 已看过引导的浏览器通过 localStorage 标记不再弹出。
export default function OnboardingModal() {
  const [visible, setVisible] = useState(() => localStorage.getItem(ONBOARDING_SEEN_KEY) !== '1')
  const [state, setState] = useState<'loading' | 'ready' | 'auth' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const [snapshot, setSnapshot] = useState<NewApiSnapshot | null>(null)
  const [selectedTokenId, setSelectedTokenId] = useState<number | null>(null)
  const [selectedModel, setSelectedModel] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [applying, setApplying] = useState(false)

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
        // 占位选项：未选择时 Select 才能显示提示文案而非原始 value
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
        profile.id === state.settings.activeProfileId ? { ...profile, apiKey: key, model } : profile,
      )
      await state.setSettings({ profiles })
      localStorage.setItem(ONBOARDING_SEEN_KEY, '1')
      setVisible(false)
    } catch {
      setApplying(false)
      // 密钥获取失败时保持弹窗，让用户重试或跳过
    }
  }

  return createPortal(
    <div
      data-no-drag-select
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      onClick={close}
    >
      <div className="absolute inset-0 bg-black/30 backdrop-blur-sm animate-overlay-in" />
      <div
        className="relative z-10 w-full max-w-md rounded-[2rem] border border-white/50 bg-white/95 p-6 pb-7 shadow-2xl ring-1 ring-black/5 animate-modal-in dark:border-white/[0.08] dark:bg-gray-900/95 dark:ring-white/10 flex flex-col"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="absolute right-4 top-4">
          <button
            type="button"
            onClick={close}
            className="rounded-full p-2 text-gray-400 transition-colors hover:bg-gray-200 hover:text-gray-600 dark:hover:bg-white/[0.08] dark:hover:text-gray-200"
            aria-label="关闭"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <h3 className="mb-2 mt-3 text-center text-xl font-bold text-gray-800 dark:text-gray-100 font-display">
          欢迎使用图像工场 🎨
        </h3>

        <p className="mb-5 px-2 text-center text-[14px] leading-relaxed text-gray-500 dark:text-gray-400">
          只需两步即可开始生成图片：<br />
          <strong className="text-gray-700 dark:text-gray-200">① 选择你的 API 令牌</strong>（令牌对应的分组决定可用模型与计费）<br />
          <strong className="text-gray-700 dark:text-gray-200">② 选择模型</strong>（按分组自动列出）<br />
          也可以跳过，稍后在「设置 → API 配置」中完成。
        </p>

        {state === 'auth' ? (
          <div className="mb-6 rounded-xl bg-gray-100/80 px-4 py-3 text-center text-sm text-gray-600 dark:bg-white/[0.04] dark:text-gray-300">
            检测到你还未登录本站，无法读取令牌列表。<br />
            请先登录后再刷新本页面，或在设置中手动填写 API Key。
          </div>
        ) : (
          <div className="mb-6 space-y-4">
            <div>
              <span className="mb-1.5 block text-sm font-medium text-gray-600 dark:text-gray-300">① API 令牌</span>
              <Select
                value={selectedTokenId ? String(selectedTokenId) : MANUAL_TOKEN}
                onChange={(value) => setSelectedTokenId(value === MANUAL_TOKEN ? null : Number(value))}
                options={tokenOptions}
                disabled={state !== 'ready'}
                className="w-full rounded-xl border border-gray-200/70 bg-white/60 px-3 py-2.5 text-sm text-gray-700 outline-none transition focus:border-blue-300 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-gray-200 dark:focus:border-blue-500/50"
              />
              {state === 'error' && (
                <div className="mt-1.5 text-xs text-red-500">
                  读取令牌列表失败：{errorMessage}。可跳过后在设置中手动配置。
                </div>
              )}
              {state === 'ready' && enabledTokens.length === 0 && (
                <div className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                  账号下暂无启用中的令牌，请先在 new-api 控制台创建。
                </div>
              )}
            </div>

            <div>
              <span className="mb-1.5 block text-sm font-medium text-gray-600 dark:text-gray-300">
                ② 模型{selectedToken && groupLabel ? `（分组：${groupLabel}）` : ''}
              </span>
              <Select
                value={selectedModel || MANUAL_MODEL}
                onChange={(value) => setSelectedModel(value === MANUAL_MODEL ? '' : String(value))}
                options={modelOptions}
                disabled={modelsLoading || models.length === 0}
                className="w-full rounded-xl border border-gray-200/70 bg-white/60 px-3 py-2.5 text-sm text-gray-700 outline-none transition focus:border-blue-300 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-gray-200 dark:focus:border-blue-500/50"
              />
              <div className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                {modelsLoading
                  ? '正在读取分组可用模型…'
                  : models.length === 0
                    ? '该分组下暂未读到模型，完成引导后可在设置中手动输入。'
                    : `共 ${models.length} 个可用模型，完成后仍可在设置中更改。`}
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleFinish}
            disabled={state !== 'ready' || !selectedToken || !selectedModel || applying}
            className="flex w-full sm:w-auto flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-500 px-5 py-3 text-[15px] font-semibold text-gray-900 transition-all hover:bg-blue-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {applying ? '正在应用…' : '完成并开始使用'}
          </button>
          <button
            type="button"
            onClick={close}
            className="flex w-full sm:w-auto flex-1 items-center justify-center rounded-2xl bg-[#f4f4f5] px-5 py-3 text-[15px] font-semibold text-gray-600 transition-all hover:bg-gray-200 dark:bg-[#27272a] dark:text-gray-300 dark:hover:bg-[#3f3f46]"
          >
            跳过
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
