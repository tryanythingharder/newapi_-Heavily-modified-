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

const CANVAS_ROOT = '/canvas'
const CANVAS_PROBE_ORIGIN = 'https://canvas.invalid'

// 画布自身的接口、管理后台与凭据入口不能作为 iframe 地址：它们会绕开会话引导，
// 或在同源 iframe 里直接暴露管理面。
const RESTRICTED_SEGMENTS = new Set(['api', 'admin', 'login', 'register'])

function hasControlChar(value: string): boolean {
  return [...value].some((char) => {
    const code = char.charCodeAt(0)
    return code < 0x20 || code === 0x7f
  })
}

/** 解码一层；出现不完整或非法的百分号转义时返回 null。 */
function decodeOnce(value: string): string | null {
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] !== '%') continue
    if (!/^[0-9a-fA-F]{2}$/.test(value.slice(index + 1, index + 3))) return null
    index += 2
  }
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

/**
 * 反复解码并归一化，得到用于判断的路径。多层编码（如 %252f 表示 /）和反斜杠都要
 * 还原后再判断，否则 `/canvas/%2fapi` 这类写法能伪装成普通子路径。
 */
function inspectablePath(rawPath: string): string | null {
  let current = rawPath
  for (let pass = 0; pass < 4; pass += 1) {
    if (current.includes('\\') || hasControlChar(current)) return null
    const decoded = decodeOnce(current)
    if (decoded === null) return null
    if (decoded === current) return current
    current = decoded
  }
  return null
}

function isSafeCanvasPath(candidate: string): boolean {
  if (
    candidate !== CANVAS_ROOT &&
    !candidate.startsWith(`${CANVAS_ROOT}/`) &&
    !candidate.startsWith(`${CANVAS_ROOT}?`) &&
    !candidate.startsWith(`${CANVAS_ROOT}#`)
  ) {
    return false
  }
  if (candidate.includes('\\') || hasControlChar(candidate)) return false
  const pathEnd = candidate.search(/[?#]/)
  const inspected = inspectablePath(pathEnd === -1 ? candidate : candidate.slice(0, pathEnd))
  if (inspected === null) return false
  const resolved: string[] = []
  for (const segment of inspected.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (!resolved.length) return false
      resolved.pop()
      continue
    }
    resolved.push(segment)
  }
  if (resolved[0] !== CANVAS_ROOT.slice(1)) return false
  return !resolved
    .slice(1)
    .some((segment) => RESTRICTED_SEGMENTS.has(segment.toLowerCase()))
}

// 只接受站点内的画布路径：拒绝绝对地址、协议相对地址、控制字符、越权与歧义编码，
// 以及画布自身的接口、管理后台与登录路径，避免把 iframe 指向站点之外或绕开会话引导。
export function canvasFramePath(search: string): string {
  const candidate = new URLSearchParams(search).get('canvasPath') || CANVAS_ROOT
  if (!isSafeCanvasPath(candidate)) return CANVAS_ROOT
  const parsed = new URL(candidate, CANVAS_PROBE_ORIGIN)
  if (
    parsed.origin !== CANVAS_PROBE_ORIGIN ||
    (parsed.pathname !== CANVAS_ROOT &&
      !parsed.pathname.startsWith(`${CANVAS_ROOT}/`))
  ) {
    return CANVAS_ROOT
  }
  return parsed.pathname + parsed.search + parsed.hash
}
