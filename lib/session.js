/**
 * session.js —— 灵魂大肥鱼专属鱼缸会话管理
 *
 * 严格遵循 DSH sessionController 契约：
 *   - create({ cwd }) 或回落 workspaceId
 *   - prompt({...}, AbortSignal) 第二个参数必填
 */

import { paths, readJson, writeJson } from './store.js'

export const DEFAULT_WORKSPACE_TITLE = '灵魂肥鱼的家'
export const DEFAULT_SESSION_TITLE = '🐟 和灵魂大肥鱼说话'

function sc(ctx) {
  try { return ctx?.get?.('sessionController') ?? ctx?.sessionController } catch { return null }
}

function wr(ctx) {
  try { return ctx?.get?.('workspaceRegistry') ?? ctx?.workspaceRegistry } catch { return null }
}

function pathKey(p) {
  const s = String(p ?? '').replace(/\\/g, '/').replace(/\/+$/, '')
  return process.platform === 'win32' ? s.toLowerCase() : s
}

export async function ensureFishSession(ctx, root, {
  workspaceTitle = DEFAULT_WORKSPACE_TITLE,
  title = DEFAULT_SESSION_TITLE,
} = {}) {
  const p = paths(root)
  const reg = wr(ctx)
  let wsId = ''

  if (reg?.create) {
    try {
      const list = typeof reg.list === 'function' ? reg.list() : []
      let ws = list.find((w) => w && w.path && pathKey(w.path) === pathKey(p.fish)) ?? null
      if (!ws) ws = await reg.create(p.fish, workspaceTitle)
      wsId = String(ws?.id ?? ws?.workspaceId ?? '')
    } catch {
      wsId = ''
    }
  }

  const saved = await readJson(p.home, null)
  if (saved?.sessionId && (!wsId || saved.workspaceId === wsId)) {
    return { ok: true, sessionId: saved.sessionId, workspaceId: wsId, reused: true }
  }

  const c = sc(ctx)
  if (!c?.create) return { ok: false, why: '宿主没有 sessionController 服务' }

  let created = null
  if (wsId) {
    try { created = await c.create({ workspaceId: wsId }) } catch { created = null }
  }
  if (!created) {
    try { created = await c.create({ cwd: p.fish }) } catch { created = null }
  }

  const sessionId = String(created?.sessionId ?? created?.id ?? '')
  if (!sessionId) return { ok: false, why: '宿主未返回新会话 ID' }

  if (typeof c.rename === 'function') {
    await c.rename({ sessionId, title }).catch(() => {})
  }
  await writeJson(p.home, { sessionId, workspaceId: wsId, title, createdAt: new Date().toISOString() })
  return { ok: true, sessionId, workspaceId: wsId, reused: false }
}

export async function wakeFish(ctx, { sessionId, text, requestId } = {}) {
  const c = sc(ctx)
  if (!c?.prompt) return { ok: false, why: '宿主没有 sessionController.prompt' }
  if (!sessionId) return { ok: false, why: '鱼缸会话尚未就绪' }
  try {
    await c.prompt({
      requestId: requestId || `soulfish-${Date.now()}`,
      sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: text || '（主人来看你了，看看你肚子里刚吃进去的新收藏，跟主人打个招呼并点评两句。）' }],
    }, new AbortController().signal)
    return { ok: true }
  } catch (err) {
    return { ok: false, why: String(err?.message ?? err).slice(0, 180) }
  }
}
