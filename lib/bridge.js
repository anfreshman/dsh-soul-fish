/**
 * bridge.js —— 浏览器油猴被动捕获桥（知乎/小红书/B站/抖音/快手/YouTube/GitHub/Reddit）
 *
 * 原则：借用主人自己正在浏览的页面，点收藏/点「喂鱼」按钮时才顺手把当前页或当前已渲染的收藏卡片发回本地，
 * 绝不在后台静默扫接口、绝不自动发评点赞，从根源上杜绝封号风险。
 * 桥接口强制校验 16 字节随机 x-sf-token（常数时间比较），防止任意网页跨站投毒。
 */

import { randomBytes } from 'node:crypto'
import { paths, readJson, writeJson } from './store.js'
import { safeEqual } from './util.js'
import { classifyBookmark, normalizePlatform } from './taxonomy.js'

export async function ensureBridge(root, { port = 0 } = {}) {
  const file = paths(root).bridge
  const cur = await readJson(file, null)
  if (cur?.token) {
    if (port && port !== cur.port) {
      const next = { ...cur, port, updatedAt: new Date().toISOString() }
      await writeJson(file, next, { mode: 0o600 })
      return next
    }
    return cur
  }
  const created = {
    token: randomBytes(16).toString('hex'),
    port: Number(port) || 0,
    createdAt: new Date().toISOString(),
  }
  await writeJson(file, created, { mode: 0o600 })
  return created
}

export async function readBridge(root) {
  return readJson(paths(root).bridge, { token: '', port: 0 })
}

export async function rotateBridgeToken(root) {
  const cur = await readBridge(root)
  const next = {
    token: randomBytes(16).toString('hex'),
    port: cur?.port || 0,
    updatedAt: new Date().toISOString(),
  }
  await writeJson(paths(root).bridge, next, { mode: 0o600 })
  return next
}

export function validBridgeToken(bridge, candidate) {
  if (!bridge?.token || !candidate) return false
  return safeEqual(bridge.token, String(candidate).trim())
}

export function ingestFromBridge(vault, payload = {}, { excludedKeywords = [] } = {}) {
  const rawList = Array.isArray(payload?.items)
    ? payload.items
    : (payload?.title ? [payload] : [])

  if (!rawList.length) return { ok: false, why: '没有收到有效的收藏条目' }

  const normalized = rawList
    .slice(0, 200)
    .map((x) => ({
      platform: normalizePlatform(x.platform || payload.platform, x.url),
      title: String(x.title ?? '').trim(),
      author: String(x.author ?? '').trim(),
      summary: String(x.summary ?? '').trim(),
      url: String(x.url ?? '').trim(),
      folder: String(x.folder ?? '').trim(),
      tags: Array.isArray(x.tags) ? x.tags : [],
      savedAt: x.savedAt || Date.now(),
    }))
    .filter((x) => x.title)

  if (!normalized.length) return { ok: false, why: '条目标题全部为空' }

  const plat = normalized[0].platform || 'manual'
  const res = vault.ingestItems(normalized, {
    platform: plat,
    mode: 'bridge',
    label: `${plat} 浏览器被动桥`,
    classifyFn: classifyBookmark,
    excludedKeywords,
  })
  return { ...res, count: normalized.length }
}
