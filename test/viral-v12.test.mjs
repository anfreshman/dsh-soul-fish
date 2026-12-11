import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply } from '../lib/index.js'
import { closeVault } from '../lib/store.js'
import { SPECIES_DEX, buildDexView, computeEvolution } from '../lib/evolution.js'
import { readLocalBrowserBookmarks } from '../lib/importers.js'
import { generateCyberMoment } from '../lib/analyzer.js'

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
      async create({ cwd }) { return { sessionId: 'sess_v12', cwd } },
      async rename() {},
      async prompt() {},
    },
    get(k) { return this[k] ?? null },
  }
  return { ctx, routes }
}

test('v1.2.0 12-species Dex, belly-up salted whale SSR trigger & cure, and UR rainbow prism unlock', () => {
  assert.equal(SPECIES_DEX.length, 12)

  // 囤 20 条且硬核干货 95% 吃灰 -> 触发 SSR 失鳔躺平咸鱼鲸 (bellyUp = true)
  const evoBelly = computeEvolution({
    dimensions: { geek: 42, builder: 22, foodie: 16, otaku: 8, cozy: 7, chaos: 5 },
    totalItems: 20,
    paradoxScore: 76,
    paradoxMetrics: { aspirationPct: 55, aspirationDustyPct: 95, lateNightPct: 30 },
    config: {},
  })
  assert.equal(evoBelly.appearance.speciesId, 'belly_up_salted')
  assert.equal(evoBelly.appearance.bellyUp, true)
  assert.ok(evoBelly.unlockedItems.includes('species:belly_up_salted'))
  assert.ok(evoBelly.unlockedItems.includes('species:neon_jelly'))

  // 揉肚顺气后（bellyUpCuredUntil > now）应恢复正立并展示其他稀有种
  const evoCured = computeEvolution({
    dimensions: { geek: 42, builder: 22, foodie: 16, otaku: 8, cozy: 7, chaos: 5 },
    totalItems: 20,
    paradoxScore: 76,
    paradoxMetrics: { aspirationPct: 55, aspirationDustyPct: 95, lateNightPct: 30 },
    prevFish: evoBelly,
    config: { bellyUpCuredUntil: Date.now() + 60_000 },
  })
  assert.equal(evoCured.appearance.bellyUp, false)
  assert.notEqual(evoCured.appearance.speciesId, 'belly_up_salted')

  // 六维均衡（10%~26%）且 >=18 条 -> 解锁 UR 七彩琉璃六边形鲸
  const evoUr = computeEvolution({
    dimensions: { geek: 20, builder: 18, foodie: 17, otaku: 16, cozy: 15, chaos: 14 },
    totalItems: 24,
    paradoxScore: 68,
  })
  assert.equal(evoUr.appearance.speciesId, 'rainbow_prism')
  assert.equal(evoUr.appearance.rarity, 'UR')

  const dex = buildDexView(evoUr.unlockedItems, evoUr.appearance.speciesId)
  assert.equal(dex.totalCount, 12)
  assert.ok(dex.unlockedCount >= 3)
})

test('v1.2.0 readLocalBrowserBookmarks parses Chromium Bookmarks JSON and strips sensitive tokens', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'sf-bmk-test-'))
  try {
    const fakeBookmarksPath = join(dir, 'Bookmarks')
    // 13375000000000000 microsecs since 1601-01-01 -> ~2024-11
    const mockChromiumJson = {
      roots: {
        bookmark_bar: {
          name: '书签栏',
          type: 'folder',
          children: [
            {
              name: 'AI研发',
              type: 'folder',
              children: [
                {
                  name: 'DeepSeek Harness 插件架构指南',
                  type: 'url',
                  url: 'https://github.com/deepseek-ai/deepseek-harness?token=SECRET999',
                  date_added: '13375000000000000',
                },
                {
                  name: '小红书空气炸锅烤翅配方',
                  type: 'url',
                  url: 'https://www.xiaohongshu.com/explore/wing01?xsec_token=PRIV123',
                  date_added: '13375100000000000',
                },
              ],
            },
          ],
        },
        other: { name: '其他书签', type: 'folder', children: [] },
        synced: { name: '移动设备书签', type: 'folder', children: [] },
      },
    }
    await writeFile(fakeBookmarksPath, JSON.stringify(mockChromiumJson), 'utf8')

    const res = await readLocalBrowserBookmarks({
      customPaths: [{ browser: 'Chrome', path: fakeBookmarksPath }],
    })
    assert.equal(res.ok, true)
    assert.deepEqual(res.browsersFound, ['Chrome(2)'])
    assert.equal(res.items.length, 2)
    assert.equal(res.items[0].platform, 'github')
    assert.equal(res.items[0].folder, 'AI研发')
    assert.ok(!res.items[0].url.includes('SECRET999'))
    assert.equal(res.items[1].platform, 'xiaohongshu')
    assert.ok(!res.items[1].url.includes('PRIV123'))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('v1.2.0 HTTP viral endpoints: algae scrape, pellet & cure_belly, dex equip, cyber moments like/reply, local bookmarks feed, and aquascape theme', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sf-v12-http-'))
  const host = createFakeHost()
  const plugin = apply(host.ctx, { root })
  await plugin.ready

  const server = http.createServer((req, res) => host.routes[0].handler(req, res))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${server.address().port}/soul-fish`

  try {
    // 1. 灌入体验样本包 -> 应自动爆绿藻 + 触发 SSR 失鳔躺平咸鱼鲸 + 自动发第一条赛博朋友圈
    const demoRes = await (await fetch(`${base}/feed/demo`, { method: 'POST', body: '{}' })).json()
    assert.equal(demoRes.ok, true)

    const st1 = await (await fetch(`${base}/status`)).json()
    assert.equal(st1.algae.hasAlgae, true)
    assert.ok(st1.algae.dustyPct >= 90)
    assert.equal(st1.fish.appearance.speciesId, 'belly_up_salted')
    assert.equal(st1.fish.appearance.bellyUp, true)
    assert.equal(st1.dex.totalCount, 12)
    assert.ok(st1.moments.length >= 1)

    // 2. 点水面撒粮吞食 (pellet)
    const pelletRes = await (await fetch(`${base}/interact`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'pellet' }),
    })).json()
    assert.equal(pelletRes.ok, true)
    assert.ok(pelletRes.fish.moodBubble.includes('鱼粮'))

    // 3. 赛博朋友圈点赞 + 主人回怼（大肥鱼当场自动回嘴）
    const momentId = st1.moments[0].id
    const likeRes = await (await fetch(`${base}/moments/like`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: momentId }),
    })).json()
    assert.equal(likeRes.ok, true)
    assert.equal(likeRes.moments[0].ownerLiked, true)

    const replyRes = await (await fetch(`${base}/moments/reply`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: momentId, text: '今晚一定看完那篇架构教程！' }),
    })).json()
    assert.equal(replyRes.ok, true)
    assert.equal(replyRes.moments[0].replies.length, 2)

    // 4. 一刮刀清绿藻 -> 秒变超白空气缸 + 唤醒 1 条吃灰收藏 + 治好失鳔翻肚皮
    const scrapeRes = await (await fetch(`${base}/tank/scrape`, { method: 'POST', body: '{}' })).json()
    assert.equal(scrapeRes.ok, true)
    assert.ok(scrapeRes.rescuedGem)
    assert.equal(scrapeRes.stats.dusty, 19)
    assert.equal(scrapeRes.fish.appearance.bellyUp, false)

    const st2 = await (await fetch(`${base}/status`)).json()
    assert.equal(st2.algae.hasAlgae, false)
    assert.equal(st2.algae.justCleaned, true)

    // 5. 图鉴换肤（切换回 starter_fry）与工位造景开缸主题保存
    const equipRes = await (await fetch(`${base}/dex/equip`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ speciesId: 'starter_fry' }),
    })).json()
    assert.equal(equipRes.ok, true)
    assert.equal(equipRes.fish.appearance.speciesId, 'starter_fry')

    const themeRes = await (await fetch(`${base}/config`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tankTheme: 'cyber' }),
    })).json()
    assert.equal(themeRes.ok, true)
    assert.equal(themeRes.config.tankTheme, 'cyber')

    // 6. POST /feed/local-bookmarks 使用隔离临时书签文件测试一键吃本机浏览器书签
    const mockBmkFile = join(root, 'MockChromeBookmarks')
    await writeFile(mockBmkFile, JSON.stringify({
      roots: {
        bookmark_bar: {
          name: 'Bookmarks bar',
          type: 'folder',
          children: [
            { name: 'B站热门造景空气缸教程', type: 'url', url: 'https://www.bilibili.com/video/BV1aquascape' },
          ],
        },
      },
    }), 'utf8')

    const localBmkRes = await (await fetch(`${base}/feed/local-bookmarks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ customPaths: [{ browser: 'Edge', path: mockBmkFile }] }),
    })).json()
    assert.equal(localBmkRes.ok, true)
    assert.deepEqual(localBmkRes.browsersFound, ['Edge(1)'])
    assert.equal(localBmkRes.ingest.inserted, 1)

    // 7. generateCyberMoment 独立校验
    const cm = generateCyberMoment({ config: { fishName: '胖蓝鲸' }, fish: equipRes.fish, snapshot: st2.snapshot })
    assert.ok(cm.id.startsWith('mom_'))
    assert.equal(cm.fishName, '胖蓝鲸')
    assert.ok(cm.text.length > 10)
  } finally {
    server.closeAllConnections?.()
    await new Promise((resolve) => server.close(resolve))
    plugin.dispose()
    closeVault(root)
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 })
  }
})
