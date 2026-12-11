/**
 * index.js —— DSH 原生插件主入口（Cordis 架构）
 *
 * 严格遵循在本机 DSH 0.2.2-rc.5 验证通过的三大铁律：
 *   1. `inject` 必须是单一数组 `['sessionController', 'tools', 'webServer']`
 *   2. `agent/created` 身份挂载必须在 `ensureFishSession` 创建鱼缸会话之前注册
 *   3. `dispose` 清理一切监听器与路由，停用后零后台副作用
 */

import { appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import { rootDir, ensureDirs, paths, openVault, closeVault } from './store.js'
import { loadConfig, loadSecrets } from './settings.js'
import { runFullAnalysis } from './analyzer.js'
import {
  computeEvolution,
  compileFishPersona,
  compileWorkSessionTasteContext,
} from './evolution.js'
import { ensureBridge } from './bridge.js'
import { startBridgeLoopbackServer } from './bridge-server.js'
import { buildChromeExtension } from './extension-builder.js'
import { ensureFishSession } from './session.js'
import { registerIdentity } from './identity.js'
import { registerTools } from './tools.js'
import { registerHttp } from './http.js'
import { VERSION } from './version.js'

export const name = 'dsh-soul-fish'
export { VERSION }

export const inject = ['sessionController', 'tools', 'webServer']

export function apply(ctx, baseConfig = {}) {
  const root = baseConfig.root || process.env.DSH_SOUL_FISH_HOME || rootDir()
  const vault = openVault(root)

  const state = {
    config: null,
    warnings: [],
    sessionId: '',
    bridgePort: 0,
  }

  const disposers = []
  let stopped = false

  const stamp = () => new Date().toISOString().replace('T', ' ').slice(0, 19)
  const log = (...args) => {
    const line = `[${stamp()}] [soul-fish] ${args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')}`
    try { ctx.logger?.info?.(line) } catch { /* ignore */ }
    ensureDirs(root).then(() => appendFile(join(paths(root).logs, 'soul-fish.log'), line + '\n')).catch(() => {})
  }

  async function refreshPersona() {
    const secrets = await loadSecrets(root)
    const snapshot = await runFullAnalysis(vault, { config: state.config ?? {}, secrets })
    const stats = vault.countStats()
    const evo = computeEvolution({
      dimensions: snapshot.dimensions,
      totalItems: stats.total,
      prevFish: vault.getFishState(),
      paradoxScore: snapshot.paradoxScore,
      paradoxMetrics: snapshot.paradoxMetrics,
      config: state.config ?? {},
    })
    const personaPrompt = compileFishPersona({
      config: state.config ?? {},
      fish: evo,
      snapshot,
    })
    const fish = vault.saveFishState({
      ...evo,
      name: state.config?.fishName || '灵魂大肥鱼',
      personaPrompt,
    })
    return { fish, snapshot }
  }

  function buildDeskSectionText() {
    const snap = vault.latestSnapshot()
    const recent = vault.listItems({ limit: 4 })
    const lines = []
    if (recent.length) {
      lines.push('【主人最近刚喂进鱼缸的几样东西】')
      for (const r of recent) {
        lines.push(`- [${r.platform}] ${r.title}${r.folder ? `（${r.folder}）` : ''}`)
      }
    }
    if (snap?.dustyGems?.length) {
      lines.push('')
      lines.push('【鱼缸底沉睡最久、值得提醒主人的宝藏】')
      for (const g of snap.dustyGems.slice(0, 3)) {
        lines.push(`- ${g.badge} 《${g.title}》（沉睡 ${g.ageDays} 天，id:${g.id}）→ ${g.nextStep}`)
      }
    }
    return lines.join('\n')
  }

  async function boot() {
    await ensureDirs(root)
    const { config, warnings } = await loadConfig(root)
    state.config = config
    state.warnings = warnings
    await ensureBridge(root)

    // 初始化默认鱼状态（如果首次启动）
    if (!vault.getFishState()) {
      const evo = computeEvolution({ totalItems: 0 })
      const personaPrompt = compileFishPersona({ config, fish: evo, snapshot: null })
      vault.saveFishState({ ...evo, name: config.fishName, personaPrompt })
    }

    if (stopped) return

    // 1. 必须在建会话之前挂好 agent/created 监听器
    const offIdentity = registerIdentity(ctx, {
      fishDir: paths(root).fish,
      identityText: () => {
        const fish = vault.getFishState() || {}
        const snap = vault.latestSnapshot()
        return fish.personaPrompt || compileFishPersona({ config: state.config ?? {}, fish, snapshot: snap })
      },
      deskText: () => buildDeskSectionText(),
      workTasteText: () => compileWorkSessionTasteContext({ snapshot: vault.latestSnapshot() }),
      shouldInjectWork: () => Boolean(state.config?.injectToWorkSessions),
      log,
    })
    disposers.push(offIdentity)

    // 2. 创建或复用鱼缸专属会话
    const home = await ensureFishSession(ctx, root)
    if (home.ok) {
      state.sessionId = home.sessionId
      log(`灵魂鱼缸已就位（${home.reused ? '复用' : '新建'}）：${home.sessionId}`)
    } else {
      log(`鱼缸会话未创建（headless 或测试环境正常）：${home.why}`)
    }
    if (stopped) return

    // 3. 注册 5 个原生工具
    const offTools = registerTools(ctx, {
      root,
      vault,
      getConfig: () => state.config,
      refreshPersona,
      log,
    })
    disposers.push(offTools)

    // 4. 注册 `/soul-fish/*` Web 面板与桥接口
    const http = registerHttp(ctx, {
      root,
      vault,
      getConfig: () => state.config,
      applyConfig: (cfg) => { state.config = cfg },
      getSessionId: () => state.sessionId,
      getBridgePort: () => state.bridgePort,
      refreshPersona,
      fetchImpl: baseConfig.fetchImpl || fetch,
      log,
    })
    disposers.push(http.dispose)

    // 5. 启动固定回环直连端口（默认 127.0.0.1:19527）并预生成免配置 Chrome/Edge 扩展目录
    const preferredPort = baseConfig.bridgePort !== undefined
      ? baseConfig.bridgePort
      : (process.env.DSH_SOUL_FISH_BRIDGE_PORT !== undefined ? Number(process.env.DSH_SOUL_FISH_BRIDGE_PORT) : undefined)
    const loopback = await startBridgeLoopbackServer({
      handler: http.handle,
      preferredPort,
      log,
    })
    disposers.push(loopback.dispose)
    if (loopback.ok) state.bridgePort = loopback.port

    const bridgeInfo = await ensureBridge(root, { port: state.bridgePort || 19527 })
    await buildChromeExtension({
      root,
      origins: [`http://127.0.0.1:${state.bridgePort || 19527}`],
      token: bridgeInfo.token,
    }).catch(() => {})

    log(`灵魂大肥鱼启动成功 · v${VERSION} · 已吞食 ${vault.countStats().total} 条收藏`)
  }

  const cleanup = () => {
    if (stopped) return
    stopped = true
    for (const d of disposers.splice(0)) {
      try { d?.() } catch { /* ignore */ }
    }
    closeVault(root)
  }

  ctx.effect?.(() => cleanup, 'dsh-soul-fish: lifecycle')

  const ready = boot().catch((err) => {
    log(`启动失败：${String(err?.message ?? err).slice(0, 300)}`)
  })

  return {
    root,
    vault,
    ready,
    dispose: cleanup,
    refreshPersona,
    status: () => ({
      config: state.config,
      sessionId: state.sessionId,
      stats: vault.countStats(),
      fish: vault.getFishState(),
      snapshot: vault.latestSnapshot(),
    }),
  }
}
