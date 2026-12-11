/**
 * identity.js —— 动态灵魂人设与桌面待消化清单挂载
 *
 * 通过 DSH `agent.ctx.systemPrompt.section()` 动态注入：
 *   1. 鱼缸专属会话（cwd === ~/.soul-fish/fish）：注入完整灵魂人设 + 鱼缸桌面的沉睡宝藏与新收藏摘要。
 *   2. 普通工作会话：仅当主人显式开启 `config.injectToWorkSessions` 时，才注入极简脱敏的 `<owner_taste>` 摘要，做到默认严格隐私隔离。
 */

export const IDENTITY_SECTION = 'soulfish:identity'
export const DESK_SECTION = 'soulfish:desk'
export const TASTE_SECTION = 'soulfish:owner-taste'

export const IDENTITY_ORDER = 8500
export const DESK_ORDER = 8600
export const TASTE_ORDER = 8700

export function cwdOf(agent) {
  return String(agent?.cwd ?? agent?.session?.header?.cwd ?? agent?.workspace?.cwd ?? '')
}

export function sessionIdOf(agent) {
  return String(agent?.session?.header?.id ?? agent?.session?.id ?? '')
}

export function flatPath(p) {
  const s = String(p ?? '').split('\\').join('/')
  return (s.endsWith('/') ? s.slice(0, -1) : s).toLowerCase()
}

export function attachFishSections(agent, { identityText, deskText }) {
  const sp = agent?.ctx?.systemPrompt
  if (!sp || typeof sp.section !== 'function') {
    return { ok: false, why: 'agent.ctx 上没有 systemPrompt.section' }
  }
  const disposers = []
  try {
    disposers.push(sp.section({
      name: IDENTITY_SECTION,
      order: IDENTITY_ORDER,
      text: () => identityText?.(agent) ?? '',
    }))
    disposers.push(sp.section({
      name: DESK_SECTION,
      order: DESK_ORDER,
      text: () => deskText?.(agent) ?? '',
    }))
  } catch (err) {
    return { ok: false, why: String(err?.message ?? err).slice(0, 160) }
  }
  return {
    ok: true,
    dispose() {
      for (const d of disposers) { try { d?.() } catch { /* ignore */ } }
    },
  }
}

export function attachWorkTasteSection(agent, { workTasteText }) {
  const sp = agent?.ctx?.systemPrompt
  if (!sp || typeof sp.section !== 'function') return { ok: false }
  try {
    const d = sp.section({
      name: TASTE_SECTION,
      order: TASTE_ORDER,
      text: () => workTasteText?.(agent) ?? '',
    })
    return { ok: true, dispose: () => { try { d?.() } catch { /* ignore */ } } }
  } catch {
    return { ok: false }
  }
}

export function registerIdentity(ctx, { fishDir, identityText, deskText, workTasteText, shouldInjectWork, log } = {}) {
  const want = flatPath(fishDir)
  const activeDisposers = []

  const off = ctx.on?.('agent/created', ({ agent } = {}) => {
    try {
      const agentCwd = flatPath(cwdOf(agent))
      if (want && agentCwd === want) {
        const r = attachFishSections(agent, { identityText, deskText })
        if (r.ok) {
          activeDisposers.push(r.dispose)
          log?.(`灵魂肥鱼人设已挂载到鱼缸会话（${sessionIdOf(agent) || 'unknown'}）`)
        } else {
          log?.(`灵魂肥鱼人设挂载失败：${r.why}`)
        }
        return
      }

      // 非鱼缸会话：挂载动态函数，函数内实时判断 shouldInjectWork()，用户随时开关立即生效
      const r = attachWorkTasteSection(agent, {
        workTasteText: (ag) => (shouldInjectWork?.() ? (workTasteText?.(ag) ?? '') : ''),
      })
      if (r.ok) activeDisposers.push(r.dispose)
    } catch (err) {
      log?.(`agent/created 挂载异常：${String(err?.message ?? err).slice(0, 160)}`)
    }
  })

  return () => {
    try { if (typeof off === 'function') off() } catch { /* ignore */ }
    for (const d of activeDisposers.splice(0)) { try { d?.() } catch { /* ignore */ } }
  }
}
