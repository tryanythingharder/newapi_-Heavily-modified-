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

export type CanvasFailureCategory =
  | 'quota'
  | 'policy'
  | 'timeout'
  | 'rate_limit'
  | 'generic'

export type CanvasFailureClassification = {
  category: CanvasFailureCategory
  /** English i18n key passed through `t(...)` in components, or `null` for generic errors. */
  titleKey: string | null
  /** Concise actionable suggestion i18n key, or `null` when raw error is self-explanatory. */
  hintKey: string | null
}

const STORAGE_QUOTA_ERROR_RE =
  /storage[\s_-]?(?:inflight[\s_-]?)?quota[\s_-]?exceeded|cloud storage(?: is)? (?:quota|full|over limit)|remaining cloud storage|云端存储|云端空间|云端并发预留/i

const POLICY_ERROR_RE =
  /copyright|safety|policy|moderat|nsfw|sensitive|prohibit|content[\s_-]?filter|inappropriate|violat|blocked|版权|违规|审核|敏感|安全拦截|违禁/i

const TIMEOUT_ERROR_RE =
  /timeout|timed[\s_-]?out|deadline[\s_-]?exceeded|time[\s_-]?limit|超时/i

const RATE_LIMIT_ERROR_RE =
  /rate[\s_-]?limit|too[\s_-]?many[\s_-]?requests|\b429\b|overloaded?|capacity|throttl|限流|繁忙|并发/i

/**
 * Classifies an upstream/gateway failure string into a concise user-facing
 * category without hiding the authoritative error message from the backend.
 */
export function classifyCanvasFailureReason(
  rawError: string | undefined,
  isQuotaError: boolean
): CanvasFailureClassification {
  if (isQuotaError) {
    return {
      category: 'quota',
      titleKey: 'Insufficient balance',
      hintKey: 'Top up your balance and retry',
    }
  }
  const text = (rawError ?? '').trim()
  if (!text) {
    return { category: 'generic', titleKey: null, hintKey: null }
  }
  if (STORAGE_QUOTA_ERROR_RE.test(text)) {
    return { category: 'generic', titleKey: null, hintKey: null }
  }
  if (POLICY_ERROR_RE.test(text)) {
    return {
      category: 'policy',
      titleKey: 'Blocked by content policy',
      hintKey: 'Adjust the prompt or reference media and retry',
    }
  }
  if (TIMEOUT_ERROR_RE.test(text)) {
    return {
      category: 'timeout',
      titleKey: 'Generation timed out',
      hintKey: 'Retry or switch to another model',
    }
  }
  if (RATE_LIMIT_ERROR_RE.test(text)) {
    return {
      category: 'rate_limit',
      titleKey: 'Service is busy',
      hintKey: 'Wait a moment and retry',
    }
  }
  return { category: 'generic', titleKey: null, hintKey: null }
}
