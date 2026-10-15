import { useCallback, useEffect, useMemo, useState } from 'react'
import { getActiveApiProfile } from '../../lib/apiProfiles'
import {
  NewApiAuthError,
  NEW_API_MANUAL_TOKEN,
  buildTokenLabel,
  describeGroup,
  fetchGroupImageModels,
  fetchNewApiSnapshot,
  fetchTokenRawKey,
  resolveTokenGroup,
  type NewApiSnapshot,
} from '../../lib/newApiConfig'
import { useStore } from '../../store'
import type { ApiProfile } from '../../types'
import Select from '../Select'
import ParamPopoverChip from './paramPopoverChip'

const SELECT_CLASS = 'w-full rounded-xl border border-gray-200/70 bg-white/60 px-3 py-2 text-xs text-gray-700 outline-none transition focus:border-blue-300 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-gray-200 dark:focus:border-blue-500/50'

/**
 * 底部参数栏的令牌胶囊：选令牌 → 自动填入密钥 → 按该令牌所属分组刷新模型列表。
 * 模型胶囊的候选来自 profile.model，所以这里写完分组模型列表后，
 * 用户直接在旁边的模型胶囊里选具体模型即可。
 */
export default function NewApiTokenChip() {
  const settings = useStore((s) => s.settings)
  const setSettings = useStore((s) => s.setSettings)
  const showToast = useStore((s) => s.showToast)
  const activeProfile = getActiveApiProfile(settings)

  const [snapshot, setSnapshot] = useState<NewApiSnapshot | null>(null)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'auth' | 'error'>('loading')
  const [picking, setPicking] = useState(false)

  // 选中的令牌 id 记在 profile 上，重进图像工场后仍能恢复
  const selectedTokenId = activeProfile.newApiTokenId ?? null

  const loadSnapshot = useCallback(() => {
    setLoadState('loading')
    fetchNewApiSnapshot()
      .then((value) => {
        setSnapshot(value)
        setLoadState('ready')
      })
      .catch((err) => {
        setSnapshot(null)
        setLoadState(err instanceof NewApiAuthError ? 'auth' : 'error')
      })
  }, [])

  useEffect(() => {
    loadSnapshot()
  }, [loadSnapshot])

  // 令牌被删除或已停用时清掉记忆，避免下拉里找不到对应项而显示成裸 id
  useEffect(() => {
    if (loadState !== 'ready' || !snapshot || selectedTokenId === null) return
    if (snapshot.tokens.some((token) => token.id === selectedTokenId && token.status === 1)) return
    setSettings({
      profiles: settings.profiles.map((profile) => profile.id === activeProfile.id ? { ...profile, newApiTokenId: undefined } : profile),
    })
  }, [activeProfile.id, loadState, selectedTokenId, setSettings, settings.profiles, snapshot])

  const selectedToken = snapshot?.tokens.find((token) => token.id === selectedTokenId) ?? null
  // 选中的令牌决定生效分组，进而决定可用模型列表
  const effectiveGroup = snapshot
    ? selectedToken ? resolveTokenGroup(selectedToken, snapshot.userGroup) : snapshot.userGroup
    : ''

  const tokenOptions = useMemo(() => {
    if (loadState !== 'ready' || !snapshot) {
      return [{ label: loadState === 'loading' ? '正在加载令牌…' : '暂无可选令牌', value: NEW_API_MANUAL_TOKEN }]
    }
    return [
      { label: '请选择令牌', value: NEW_API_MANUAL_TOKEN },
      ...snapshot.tokens
        .filter((token) => token.status === 1)
        .map((token) => ({
          label: buildTokenLabel(token, snapshot.userGroup, snapshot.groups),
          value: String(token.id),
        })),
    ]
  }, [loadState, snapshot])

  const handlePick = async (value: string) => {
    if (value === NEW_API_MANUAL_TOKEN) {
      setSettings({
        profiles: settings.profiles.map((profile) => profile.id === activeProfile.id ? { ...profile, newApiTokenId: undefined } : profile),
      })
      return
    }
    const token = snapshot?.tokens.find((item) => String(item.id) === value)
    if (!token || picking) return
    setPicking(true)
    try {
      const key = await fetchTokenRawKey(token.id)
      const group = snapshot ? resolveTokenGroup(token, snapshot.userGroup) : ''
      const models = await fetchGroupImageModels(group)
      // 密钥与模型（列表 + 选中项）都属于锁定时仍由用户自选的字段
      const patch: Partial<ApiProfile> = { apiKey: key, newApiTokenId: token.id }
      if (models.length > 0) {
        patch.model = models.join(', ')
        patch.selectedModel = models[0]
      }
      setSettings({
        profiles: settings.profiles.map((profile) => profile.id === activeProfile.id ? { ...profile, ...patch } : profile),
      })
      showToast(`已使用令牌「${token.name}」`, 'success')
    } catch (err) {
      showToast(
        err instanceof NewApiAuthError
          ? '登录已过期，请刷新页面后重试'
          : err instanceof Error ? err.message : '获取令牌密钥失败',
        'error',
      )
    } finally {
      setPicking(false)
    }
  }

  const hint = loadState === 'loading'
    ? '正在从 new-api 读取令牌列表…'
    : loadState === 'auth'
      ? '未登录 new-api，无法读取令牌。请先登录后刷新页面，或在设置里手动填入密钥。'
      : loadState === 'error'
        ? '读取令牌列表失败，可在设置里手动填入密钥。'
        : tokenOptions.length <= 1
          ? '账号下暂无启用中的令牌，请先在 new-api 控制台创建。'
          : '令牌所属分组决定可用模型与计费。'

  const summary = loadState === 'auth'
    ? '未登录'
    : loadState === 'loading'
      ? '加载中…'
      : selectedToken
        ? selectedToken.name
        : snapshot
          ? describeGroup(effectiveGroup, snapshot.userGroup, snapshot.groups)
          : '未选择'

  // 非 OpenAI 兼容供应商没有令牌概念，与设置面板保持一致不展示
  if (activeProfile.provider !== 'openai') return null

  return (
    <ParamPopoverChip label="令牌" summary={summary} active={selectedToken !== null} className="sm:shrink-[0.02]">
      <Select
        value={selectedTokenId ? String(selectedTokenId) : NEW_API_MANUAL_TOKEN}
        onChange={(value) => { void handlePick(String(value)) }}
        options={tokenOptions}
        disabled={loadState !== 'ready' || picking}
        className={SELECT_CLASS}
      />
      <div data-selectable-text className="text-xs leading-relaxed text-gray-500 dark:text-gray-500">
        {hint}
      </div>
      {(loadState === 'auth' || loadState === 'error') && (
        <button
          type="button"
          onClick={loadSnapshot}
          className="self-start rounded-lg px-2 py-1 text-xs text-blue-600 transition hover:bg-blue-500/10 dark:text-blue-400"
        >
          重新加载
        </button>
      )}
    </ParamPopoverChip>
  )
}
