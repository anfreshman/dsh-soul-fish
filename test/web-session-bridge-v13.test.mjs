import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import vm from 'node:vm'

import { apply } from '../lib/index.js'
import { closeVault } from '../lib/store.js'
import { SHARED_PASSIVE_TAP_JS, SHARED_WEB_SESSION_COLLECTOR_JS } from '../lib/extension-builder.js'

function createFakeHost() {
  const routes = []
  const ctx = {
    logger: { info() {} },
    effect(fn) { return fn() },
    on() { return () => {} },
    tools: { register() { return () => {} } },
    webServer: {
      register(spec) {
        routes.push(spec)
        return () => {}
      },
    },
    sessionController: {
      async create({ cwd }) { return { sessionId: 'sess_v13', cwd } },
      async rename() {},
      async prompt() {},
    },
    get(k) { return this[k] ?? null },
  }
  return { ctx, routes }
}

test('v1.3.0 fixed loopback bridge server + auto-generated MV3 Chrome/Edge extension + ping/ingest + minimal attack surface', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sf-v13-ext-'))
  const host = createFakeHost()
  // 使用随机可用回环端口 0 验证固定回环直连服务全链路
  const plugin = apply(host.ctx, { root, bridgePort: 0 })
  await plugin.ready

  try {
    // 1. 验证启动时已自动生成完整 Chrome/Edge 免配置 MV3 扩展目录
    const extDir = join(root, 'chrome-extension')
    for (const f of ['manifest.json', 'config.js', 'page-hook.js', 'background.js', 'content.js', 'popup.html', 'popup.js']) {
      assert.equal(existsSync(join(extDir, f)), true, `missing extension file: ${f}`)
    }

    const manifest = JSON.parse(await readFile(join(extDir, 'manifest.json'), 'utf8'))
    assert.equal(manifest.manifest_version, 3)
    assert.equal(manifest.version, '1.3.0')

    const cfgText = await readFile(join(extDir, 'config.js'), 'utf8')
    const cfgMatch = cfgText.match(/self\.SOULFISH_CONFIG\s*=\s*(\{[\s\S]*\});/)
    assert.ok(cfgMatch)
    const extCfg = JSON.parse(cfgMatch[1])
    assert.ok(extCfg.token.length >= 24)
    const loopbackOrigin = extCfg.origins.find((o) => !o.endsWith(':19527')) || extCfg.origins[0]

    // 2. 验证回环直连端口最小安全面：仅允许 /soul-fish/bridge/* 与 /soul-fish/health，拒绝未授权读 /status
    const blockedStatus = await fetch(`${loopbackOrigin}/soul-fish/status`)
    assert.equal(blockedStatus.status, 404)

    const unauthPing = await (await fetch(`${loopbackOrigin}/soul-fish/bridge/ping`)).json()
    assert.equal(unauthPing.ok, false)

    const authPing = await (await fetch(`${loopbackOrigin}/soul-fish/bridge/ping`, {
      headers: { 'x-sf-token': extCfg.token },
    })).json()
    assert.equal(authPing.ok, true)
    assert.equal(authPing.totalItems, 0)

    // 3. 模拟浏览器直连伴侣利用 Web 登录态批量推送已登录收藏 -> 自动入库 + 自动发朋友圈
    const syncRes = await (await fetch(`${loopbackOrigin}/soul-fish/bridge/ingest`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-sf-token': extCfg.token,
      },
      body: JSON.stringify({
        items: [
          { platform: 'bilibili', title: 'Rust WebAssembly 高性能实战', url: 'https://www.bilibili.com/video/BV1wasm', folder: '技术硬核夹' },
          { platform: 'douyin', title: '深夜铁板烤冷面加两个蛋', url: 'https://www.douyin.com/video/7400991', folder: '抖音已登录收藏' },
        ],
      }),
    })).json()
    assert.equal(syncRes.ok, true)
    assert.equal(syncRes.inserted, 2)

    const pingAfter = await (await fetch(`${loopbackOrigin}/soul-fish/bridge/ping`, {
      headers: { 'x-sf-token': extCfg.token },
    })).json()
    assert.equal(pingAfter.totalItems, 2)

    // 4. 验证油猴 v1.3.0 脚本同时预注入动态与固定回环双通道 + 口令
    const userJs = await (await fetch(`${loopbackOrigin}/soul-fish/bridge/soul-fish.user.js`)).text()
    assert.ok(userJs.includes('@version      1.3.0'))
    assert.ok(userJs.includes(extCfg.token))
    assert.ok(!userJs.includes('__SOULFISH_FIXED_BRIDGE_ORIGIN__'))
  } finally {
    plugin.dispose()
    closeVault(root)
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 })
  }
})

test('v1.3.0 passive Web-session tap & logged-in Bilibili collector parse official responses accurately', async () => {
  const captured = []
  const fakeWindow = {
    postMessage(msg) {
      if (msg?.__sf_passive_items__) captured.push(...msg.__sf_passive_items__)
    },
    fetch: async (url) => {
      let payload = {}
      if (String(url).includes('aweme/v1/web/aweme/listcollection')) {
        payload = {
          aweme_list: [
            { aweme_id: '7399881', desc: '超白空气缸造景开缸全流程', author: { nickname: '造景师阿泽' }, create_time: 1732000000, text_extra: [{ hashtag_name: '养鱼' }] },
          ],
        }
      } else if (String(url).includes('/api/sns/web/v2/note/collect/page')) {
        payload = {
          data: {
            notes: [
              { note_id: '673a99b', display_title: '独居桌面极简小鱼缸布置指南', user: { nickname: '森系工位' } },
            ],
          },
        }
      } else if (String(url).includes('/api/v4/collections/')) {
        payload = {
          data: [
            {
              created: 1731500000,
              content: { type: 'answer', id: 5566, excerpt: '深度拆解架构演进', author: { name: '架构老兵' }, question: { id: 1122, title: '如何设计高扩展性的本地优先 Agent 插件？' } },
            },
          ],
        }
      } else if (String(url).includes('/graphql')) {
        payload = {
          data: {
            visionProfileCollectList: {
              feeds: [
                { photo: { id: 'ks8899', caption: '东北早市五块钱吃到撑攻略', timestamp: 1731800000000 }, author: { name: '早市大叔' } },
              ],
            },
          },
        }
      }
      return {
        clone() {
          return { async json() { return payload } }
        },
      }
    },
    XMLHttpRequest: function XMLHttpRequest() {},
  }
  fakeWindow.XMLHttpRequest.prototype = { open() {}, send() {} }

  const tapSandbox = { window: fakeWindow }
  vm.createContext(tapSandbox)
  vm.runInContext(SHARED_PASSIVE_TAP_JS, tapSandbox)

  await fakeWindow.fetch('https://www.douyin.com/aweme/v1/web/aweme/listcollection/?count=20')
  await fakeWindow.fetch('https://edith.xiaohongshu.com/api/sns/web/v2/note/collect/page?num=30')
  await fakeWindow.fetch('https://www.zhihu.com/api/v4/collections/999/items?offset=0&limit=20')
  await fakeWindow.fetch('https://www.kuaishou.com/graphql')
  // 等待微任务完成
  await new Promise((r) => setTimeout(r, 20))

  assert.equal(captured.length, 4)
  assert.deepEqual(captured.map((x) => x.platform), ['douyin', 'xiaohongshu', 'zhihu', 'kuaishou'])
  assert.equal(captured[0].url, 'https://www.douyin.com/video/7399881')
  assert.equal(captured[1].url, 'https://www.xiaohongshu.com/explore/673a99b')
  assert.equal(captured[2].url, 'https://www.zhihu.com/question/1122/answer/5566')
  assert.equal(captured[3].url, 'https://www.kuaishou.com/short-video/ks8899')

  // 验证 B站同源已登录态自动拉取器（无需任何手动 UID 或链接，直接走 nav -> list-all -> resource/list）
  const collectorSandbox = {
    location: { hostname: 'space.bilibili.com', pathname: '/', href: 'https://space.bilibili.com/' },
    document: { title: 'B站', body: { innerText: '' }, querySelector() { return null }, querySelectorAll() { return [] }, getElementById() { return null } },
    setTimeout,
    fetch: async (url) => {
      const u = String(url)
      if (u.includes('/x/web-interface/nav')) {
        return { async json() { return { code: 0, data: { isLogin: true, mid: 888666 } } } }
      }
      if (u.includes('/x/v3/fav/folder/created/list-all')) {
        return { async json() { return { code: 0, data: { list: [{ id: 12345, title: '默认收藏夹' }] } } } }
      }
      if (u.includes('/x/v3/fav/resource/list')) {
        return {
          async json() {
            return {
              code: 0,
              data: {
                has_more: false,
                medias: [{ bvid: 'BV1loginAuto', title: '不用贴链接自动拉出来的B站收藏', intro: '爽快直连', upper: { name: 'UP主' }, fav_time: 1732100000 }],
              },
            }
          },
        }
      }
      throw new Error('unexpected bili url: ' + u)
    },
  }
  vm.createContext(collectorSandbox)
  const biliResult = await vm.runInContext(`${SHARED_WEB_SESSION_COLLECTOR_JS}; pullBilibiliLoggedInFavorites()`, collectorSandbox)
  assert.equal(biliResult.ok, true)
  assert.equal(biliResult.items.length, 1)
  assert.equal(biliResult.items[0].url, 'https://www.bilibili.com/video/BV1loginAuto')
  assert.equal(biliResult.items[0].folder, '默认收藏夹')
})
