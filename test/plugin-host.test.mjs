import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

import { apply, inject, name } from '../lib/index.js'
import { paths, closeVault } from '../lib/store.js'

function createFakeDshHost() {
  const tools = new Map()
  const events = new Map()
  const routes = []
  const prompts = []
  let sessionSeq = 1

  const ctx = {
    logger: { info() {} },
    effect(fn) {
      const cleanup = fn()
      return cleanup
    },
    on(event, handler) {
      if (!events.has(event)) events.set(event, new Set())
      events.get(event).add(handler)
      return () => events.get(event)?.delete(handler)
    },
    emit(event, payload) {
      for (const fn of events.get(event) || []) fn(payload)
    },
    tools: {
      register(spec) {
        tools.set(spec.name, spec)
        return () => tools.delete(spec.name)
      },
    },
    webServer: {
      register(spec) {
        routes.push(spec)
        return () => {
          const idx = routes.indexOf(spec)
          if (idx >= 0) routes.splice(idx, 1)
        }
      },
    },
    sessionController: {
      async create({ cwd }) {
        const sessionId = `sess_${sessionSeq++}`
        return { sessionId, cwd }
      },
      async rename() {},
      async prompt(req) {
        prompts.push(req)
      },
    },
    get(serviceName) {
      if (serviceName === 'webServer') return this.webServer
      if (serviceName === 'sessionController') return this.sessionController
      if (serviceName === 'tools') return this.tools
      return null
    },
  }

  return { ctx, tools, routes, prompts, events }
}

test('DSH host contract: single-array inject, 5 tools, isolated systemPrompt sections, full HTTP & bridge token auth, clean dispose', async () => {
  assert.equal(name, 'dsh-soul-fish')
  assert.deepEqual(inject, ['sessionController', 'tools', 'webServer'])

  const root = await mkdtemp(join(tmpdir(), 'sf-host-test-'))
  const host = createFakeDshHost()
  const fakeFetch = async (url) => {
    if (String(url).includes('api.bilibili.com')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return {
            code: 0,
            data: {
              info: { title: '智能识别B站夹' },
              has_more: false,
              medias: [{ bvid: 'BV1smart01', title: '架构师的自我修养', upper: { name: '老王' }, fav_time: 1732000000 }],
            },
          }
        },
      }
    }
    if (String(url).includes('api.github.com')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return [{
            starred_at: '2026-11-11T00:00:00Z',
            repo: { id: 7, full_name: 'tauri-apps/tauri', description: 'Build smaller desktop apps', html_url: 'https://github.com/tauri-apps/tauri', language: 'Rust', topics: ['desktop'] },
          }]
        },
      }
    }
    throw new Error(`unexpected external fetch: ${url}`)
  }
  const plugin = apply(host.ctx, { root, fetchImpl: fakeFetch })
  await plugin.ready

  // 启动临时本地 HTTP 服务器验证全部 `/soul-fish/*` 接口
  const server = http.createServer((req, res) => {
    const route = host.routes[0]
    if (!route) {
      res.writeHead(503)
      return res.end()
    }
    route.handler(req, res)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  const base = `http://127.0.0.1:${port}/soul-fish`

  try {
    // 1. 验证 5 个原生工具全部注册成功
    assert.deepEqual(
      [...host.tools.keys()].sort(),
      ['soulfish_feed', 'soulfish_note', 'soulfish_profile', 'soulfish_rescue', 'soulfish_search'],
    )

    // 2. 验证 agent/created 身份段隔离：鱼缸会话挂完整人设+桌面，普通工作会话默认空串不污染
    const fishSections = []
    host.ctx.emit('agent/created', {
      agent: {
        cwd: paths(root).fish,
        session: { id: 'sess_1' },
        ctx: { systemPrompt: { section: (s) => { fishSections.push(s); return () => {} } } },
      },
    })
    assert.equal(fishSections.length, 2)
    assert.equal(fishSections[0].name, 'soulfish:identity')
    assert.ok(fishSections[0].text().includes('灵魂大肥鱼'))

    const workSections = []
    host.ctx.emit('agent/created', {
      agent: {
        cwd: '/workspace/other-work',
        session: { id: 'sess_work' },
        ctx: { systemPrompt: { section: (s) => { workSections.push(s); return () => {} } } },
      },
    })
    assert.equal(workSections.length, 1)
    assert.equal(workSections[0].text(), '')

    // 3. HTTP 接口全链路验收
    const status0 = await (await fetch(`${base}/status`)).json()
    assert.equal(status0.ok, true)
    assert.equal(status0.stats.total, 0)

    // 一键灌入跨 8 平台体验包
    const demoRes = await (await fetch(`${base}/feed/demo`, { method: 'POST', body: '{}' })).json()
    assert.equal(demoRes.ok, true)
    assert.equal(demoRes.stats.total, 20)
    assert.ok(demoRes.fish.level >= 2)
    assert.ok(demoRes.snapshot.paradoxScore > 0)

    // 调用原生 Agent 工具检索与写观察日记
    const toolSearchOut = await host.tools.get('soulfish_search').execute({ query: '小丑牌' })
    assert.equal(toolSearchOut.ok, true)
    assert.ok(toolSearchOut.note.includes('Balatro'))

    const toolNoteOut = await host.tools.get('soulfish_note').execute({ thought: '主人半夜又偷偷存宵夜了', mood: 'smug' })
    assert.equal(toolNoteOut.ok, true)

    // 互动：摸头、喂小鱼干、叫醒鱼缸会话
    const petRes = await (await fetch(`${base}/interact`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'pet' }),
    })).json()
    assert.equal(petRes.ok, true)
    assert.equal(petRes.fish.petsCount, 1)

    const wakeRes = await (await fetch(`${base}/interact`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'wake' }),
    })).json()
    assert.equal(wakeRes.ok, true)
    assert.equal(host.prompts.length, 1)

    // 双鱼基因码合拍
    const matchRes = await (await fetch(`${base}/match`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ peerCode: 'SF1-G42B26-F12O08-C07X05-P74' }),
    })).json()
    assert.equal(matchRes.ok, true)
    assert.ok(matchRes.compatibility >= 12 && matchRes.compatibility <= 99)

    // 导出 Personal-Context.md 与 Obsidian 本地库
    const ctxExport = await (await fetch(`${base}/export/context.md`)).json()
    assert.equal(ctxExport.ok, true)
    assert.ok(ctxExport.markdown.includes('Cognitive & Interest Genome'))

    const obsExport = await (await fetch(`${base}/export/obsidian`, { method: 'POST', body: '{}' })).json()
    assert.equal(obsExport.ok, true)
    assert.ok(obsExport.filesWritten >= 5)

    // 油猴脚本零配置自动注入测试（端口 + Token 直接预填进 .user.js）与桥 Token 鉴权拦截测试
    const tokenResp = await (await fetch(`${base}/bridge/token`)).json()
    const scriptText = await (await fetch(`${base}/bridge/soul-fish.user.js`)).text()
    assert.ok(scriptText.includes('==UserScript=='))
    assert.ok(scriptText.includes(`http://127.0.0.1:${port}`))
    assert.ok(scriptText.includes(tokenResp.token))
    assert.ok(!scriptText.includes('__SOULFISH_PREFILLED_'))

    // 单框智能投喂（/feed/smart）自动分流：分享口令 / B站收藏夹链接 / @GitHub 用户名
    const smartShare = await (await fetch(`${base}/feed/smart`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ input: '4.12 复制打开小红书 超嫩滑蒸水蛋秘诀 https://xhslink.com/egg123' }),
    })).json()
    assert.equal(smartShare.ok, true)

    const smartBili = await (await fetch(`${base}/feed/smart`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ input: 'https://space.bilibili.com/99/favlist?fid=555666' }),
    })).json()
    assert.equal(smartBili.ok, true)
    assert.equal(smartBili.folderTitle, '智能识别B站夹')

    const smartGh = await (await fetch(`${base}/feed/smart`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ input: '@octocat' }),
    })).json()
    assert.equal(smartGh.ok, true)
    assert.equal(smartGh.username, 'octocat')

    const unauthBridge = await (await fetch(`${base}/bridge/ingest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: '未授权投毒' }),
    })).json()
    assert.equal(unauthBridge.ok, false)

    const authBridge = await (await fetch(`${base}/bridge/ingest`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-sf-token': tokenResp.token,
      },
      body: JSON.stringify({
        platform: 'xiaohongshu',
        title: '周末露营手冲咖啡入门指南',
        url: 'https://www.xiaohongshu.com/explore/camp99',
      }),
    })).json()
    assert.equal(authBridge.ok, true)
    assert.equal(authBridge.inserted, 1)

    // 404 兜底
    const r404 = await fetch(`${base}/non-existent`)
    assert.equal(r404.status, 404)
  } finally {
    server.closeAllConnections?.()
    await new Promise((resolve) => server.close(resolve))
    plugin.dispose()
    assert.equal(host.tools.size, 0)
    assert.equal(host.routes.length, 0)
    closeVault(root)
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 })
  }
})

test('client.js registers exact module id "dsh-soul-fish" and mounts settings.section slot cleanly', async () => {
  const clientPath = fileURLToPath(new URL('../lib/client.js', import.meta.url))
  const code = await readFile(clientPath, 'utf8')

  let loadedModule = null
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(spec) {
          loadedModule = spec
        },
      },
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {},
    },
    fetch: async () => ({ async json() { return { ok: false } } }),
    setTimeout,
    clearTimeout,
    setInterval: () => 1,
    clearInterval() {},
    URLSearchParams,
    CustomEvent: class CustomEvent {},
  }

  vm.createContext(sandbox)
  vm.runInContext(code, sandbox)

  assert.ok(loadedModule)
  assert.equal(loadedModule.id, 'dsh-soul-fish')

  const fakeReact = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useCallback: (fn) => fn,
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useRef: (v) => ({ current: v }),
    useState: (init) => [init, () => {}],
  }

  // 严格模拟浏览器环境：全局不存在 CommonJS 的 module / exports，必须由 factory 内部自建
  const clientExports = loadedModule.factory((pkg) => {
    if (pkg === 'react') return fakeReact
    throw new Error(`unexpected require: ${pkg}`)
  })

  assert.deepEqual(Array.from(clientExports.inject), ['slots'])
  assert.equal(typeof clientExports.apply, 'function')
  assert.equal(typeof clientExports.FishConsoleSection, 'function')

  let registeredSlot = null
  clientExports.apply({
    effect(fn) { fn() },
    slots: {
      inject(_slotName, cb) { return cb() },
      register(meta, comp) { registeredSlot = { meta, comp }; return () => {} },
    },
  })
  assert.equal(registeredSlot.meta.name, 'settings.section')
  assert.equal(registeredSlot.meta.id, 'sf')
  assert.equal(registeredSlot.meta.label(), '灵魂肥鱼')
})
