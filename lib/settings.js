/**
 * settings.js —— 配置与 0600 敏感凭据隔离管理
 *
 * 任何写坏的字段就地修复并记录 warning，绝不阻塞插件启动。
 * 敏感字段（LLM API Key、B站私有收藏夹只读 Cookie）只保存在 0600 secrets.json，前端永远只看到布尔掩码。
 */

import { paths, readJson, writeJson } from './store.js'

export const ROAST_STYLES = ['温柔治愈', '冷面毒舌', '人间清醒']
export const TANK_THEMES = ['air', 'ancient', 'cyber', 'rainforest']

export const DEFAULTS = {
  fishName: '灵魂大肥鱼',
  ownerTitle: '主人',
  roastStyle: '冷面毒舌',
  tankTheme: 'air',
  equippedSpecies: '',
  bellyUpCuredUntil: 0,
  lastScrapedAt: 0,
  floatingPet: true,
  floatingCorner: 'bottom-right',
  injectToWorkSessions: false,
  autoAnalyzeThreshold: 15,
  excludedKeywords: [],
  llmEnhance: {
    enabled: false,
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
}

export function normalizeConfig(raw = {}) {
  const warnings = []
  const c = typeof raw === 'object' && raw !== null ? raw : {}

  const fishName = String(c.fishName ?? DEFAULTS.fishName).trim().slice(0, 24) || DEFAULTS.fishName
  const ownerTitle = String(c.ownerTitle ?? DEFAULTS.ownerTitle).trim().slice(0, 24) || DEFAULTS.ownerTitle

  let roastStyle = String(c.roastStyle ?? DEFAULTS.roastStyle)
  if (!ROAST_STYLES.includes(roastStyle)) {
    warnings.push(`roastStyle "${roastStyle}" 不合法，已回落为 ${DEFAULTS.roastStyle}`)
    roastStyle = DEFAULTS.roastStyle
  }

  const floatingPet = c.floatingPet === undefined ? DEFAULTS.floatingPet : Boolean(c.floatingPet)
  const validCorners = ['bottom-right', 'bottom-left', 'top-right']
  const floatingCorner = validCorners.includes(c.floatingCorner) ? c.floatingCorner : DEFAULTS.floatingCorner
  const tankTheme = TANK_THEMES.includes(c.tankTheme) ? c.tankTheme : DEFAULTS.tankTheme
  const equippedSpecies = String(c.equippedSpecies ?? '').trim().slice(0, 40)
  const bellyUpCuredUntil = Number.isFinite(Number(c.bellyUpCuredUntil)) ? Number(c.bellyUpCuredUntil) : 0
  const lastScrapedAt = Number.isFinite(Number(c.lastScrapedAt)) ? Number(c.lastScrapedAt) : 0

  const injectToWorkSessions = Boolean(c.injectToWorkSessions)

  let autoAnalyzeThreshold = Number(c.autoAnalyzeThreshold ?? DEFAULTS.autoAnalyzeThreshold)
  if (!Number.isFinite(autoAnalyzeThreshold) || autoAnalyzeThreshold < 1 || autoAnalyzeThreshold > 500) {
    warnings.push('autoAnalyzeThreshold 超出范围 [1,500]，已重置为 15')
    autoAnalyzeThreshold = DEFAULTS.autoAnalyzeThreshold
  }

  const excludedKeywords = Array.isArray(c.excludedKeywords)
    ? [...new Set(c.excludedKeywords.map((x) => String(x).trim()).filter(Boolean))].slice(0, 50)
    : []

  const llmRaw = typeof c.llmEnhance === 'object' && c.llmEnhance ? c.llmEnhance : {}
  const llmEnhance = {
    enabled: Boolean(llmRaw.enabled),
    baseUrl: String(llmRaw.baseUrl ?? DEFAULTS.llmEnhance.baseUrl).trim().replace(/\/+$/, '') || DEFAULTS.llmEnhance.baseUrl,
    model: String(llmRaw.model ?? DEFAULTS.llmEnhance.model).trim() || DEFAULTS.llmEnhance.model,
  }

  return {
    config: {
      fishName,
      ownerTitle,
      roastStyle,
      tankTheme,
      equippedSpecies,
      bellyUpCuredUntil,
      lastScrapedAt,
      floatingPet,
      floatingCorner,
      injectToWorkSessions,
      autoAnalyzeThreshold,
      excludedKeywords,
      llmEnhance,
    },
    warnings,
  }
}

export async function loadConfig(root) {
  const raw = await readJson(paths(root).config, {})
  const { config, warnings } = normalizeConfig(raw ?? {})
  await writeJson(paths(root).config, config)
  return { config, warnings }
}

export async function saveConfig(root, patch = {}) {
  const current = await readJson(paths(root).config, DEFAULTS)
  const merged = {
    ...current,
    ...patch,
    llmEnhance: {
      ...(current?.llmEnhance ?? DEFAULTS.llmEnhance),
      ...(patch?.llmEnhance ?? {}),
    },
  }
  const { config, warnings } = normalizeConfig(merged)
  await writeJson(paths(root).config, config)
  return { config, warnings }
}

export async function loadSecrets(root) {
  const s = await readJson(paths(root).secrets, {})
  return {
    llmApiKey: String(s?.llmApiKey ?? ''),
    biliCookie: String(s?.biliCookie ?? ''),
  }
}

export async function saveSecrets(root, patch = {}) {
  const cur = await loadSecrets(root)
  const next = {
    llmApiKey: patch.llmApiKey !== undefined ? String(patch.llmApiKey ?? '').trim() : cur.llmApiKey,
    biliCookie: patch.biliCookie !== undefined ? String(patch.biliCookie ?? '').trim() : cur.biliCookie,
  }
  await writeJson(paths(root).secrets, next, { mode: 0o600 })
  return publicSecrets(next)
}

export function publicSecrets(secrets = {}) {
  return {
    hasLlmApiKey: Boolean(secrets?.llmApiKey),
    hasBiliCookie: Boolean(secrets?.biliCookie),
  }
}
