import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { redactPII, stripSensitiveUrlParams } from '../lib/util.js'
import { openVault, closeVault } from '../lib/store.js'
import { classifyBookmark, TRAIT_KEYS } from '../lib/taxonomy.js'
import {
  runFullAnalysis,
  encodeShareGeneCode,
  decodeShareGeneCode,
  compareFishGenes,
  buildPersonalContextMarkdown,
} from '../lib/analyzer.js'
import { computeEvolution, compileFishPersona } from '../lib/evolution.js'
import { buildDemoSamplePack } from '../lib/importers.js'

test('redactPII and stripSensitiveUrlParams scrub secrets, phones, emails, and ID cards', () => {
  const dirty = '联系 13812345678 或 user@example.com，身份证 31010119950816123X，密钥 sk-abcdefghijklmnopqrstuvwxyz12345'
  const clean = redactPII(dirty)
  assert.ok(!clean.includes('13812345678'))
  assert.ok(!clean.includes('user@example.com'))
  assert.ok(!clean.includes('31010119950816123X'))
  assert.ok(!clean.includes('sk-abcdef'))

  const cleanUrl = stripSensitiveUrlParams('https://www.xiaohongshu.com/explore/123?xsec_token=SECRET123&utm_source=copy')
  assert.ok(!cleanUrl.includes('SECRET123'))
  assert.ok(cleanUrl.includes('utm_source=copy'))
})

test('SQLite + FTS5 vault deduplicates items, filters excluded keywords, and runs full 6D paradox analysis', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sf-core-test-'))
  try {
    const vault = openVault(root)
    const demo = buildDemoSamplePack()

    // 插入一批含私密屏蔽词的记录 + 跨平台体验集
    const res = vault.ingestItems([
      ...demo,
      { platform: 'zhihu', title: '公司机密财务报表内参', summary: '不该进画像' },
    ], {
      platform: 'demo',
      mode: 'test',
      classifyFn: classifyBookmark,
      excludedKeywords: ['公司机密'],
    })

    assert.equal(res.inserted, demo.length + 1)
    // 重复导入应走更新而非新增
    const dup = vault.ingestItems(demo.slice(0, 3), { platform: 'demo', mode: 'test', classifyFn: classifyBookmark })
    assert.equal(dup.inserted, 0)
    assert.equal(dup.updated, 3)

    // hidden 条目不计入公开统计与搜索
    const stats = vault.countStats()
    assert.equal(stats.total, demo.length)

    const hits = vault.listItems({ query: '空气炸锅' })
    assert.ok(hits.length >= 1)
    assert.equal(hits[0].platform, 'xiaohongshu')

    // 运行完整画像
    const snap = await runFullAnalysis(vault, { config: { fishName: '测试肥鱼', roastStyle: '冷面毒舌' } })
    const dimSum = TRAIT_KEYS.reduce((s, k) => s + Number(snap.dimensions[k] || 0), 0)
    assert.equal(dimSum, 100)
    assert.ok(snap.paradoxScore >= 20 && snap.paradoxScore <= 98)
    assert.ok(snap.clusters.length >= 2)
    assert.ok(snap.dustyGems.length >= 3)
    assert.match(snap.shareGeneCode, /^SF1-G\d{2}B\d{2}-F\d{2}O\d{2}-C\d{2}X\d{2}-P\d{2}$/)

    // 进化状态机验证：20 条数据应进化到 Lv.2（>=10 条），补满 35 条应上 Lv.3
    const evo2 = computeEvolution({
      dimensions: snap.dimensions,
      totalItems: stats.total,
      paradoxScore: snap.paradoxScore,
    })
    assert.equal(evo2.level, 2)
    const evo3 = computeEvolution({
      dimensions: snap.dimensions,
      totalItems: 42,
      paradoxScore: snap.paradoxScore,
    })
    assert.equal(evo3.level, 3)
    assert.notEqual(evo3.appearance.prop.id, 'none')

    const personaText = compileFishPersona({ config: { fishName: '大蓝鲸' }, fish: evo3, snapshot: snap })
    assert.ok(personaText.includes('大蓝鲸'))
    assert.ok(personaText.includes('soulfish_search'))

    const ctxMd = buildPersonalContextMarkdown({ fish: evo3, snapshot: snap, recentItems: hits })
    assert.ok(ctxMd.includes('My Personal Taste & Knowledge Context'))
  } finally {
    closeVault(root)
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 })
  }
})

test('Share Gene Code encoding, decoding, and Dual-Fish Compatibility comparison', () => {
  const codeA = encodeShareGeneCode({ geek: 40, builder: 25, foodie: 15, otaku: 8, cozy: 7, chaos: 5 }, 72)
  const decoded = decodeShareGeneCode(codeA)
  assert.deepEqual(decoded.dimensions, { geek: 40, builder: 25, foodie: 15, otaku: 8, cozy: 7, chaos: 5 })
  assert.equal(decoded.paradoxScore, 72)

  const sameMatch = compareFishGenes(codeA, codeA)
  assert.equal(sameMatch.ok, true)
  assert.ok(sameMatch.compatibility >= 95)

  const diffMatch = compareFishGenes(codeA, 'SF1-G05B05-F55O15-C10X10-P40')
  assert.equal(diffMatch.ok, true)
  assert.ok(diffMatch.compatibility < sameMatch.compatibility)

  const bad = compareFishGenes(codeA, 'INVALID-CODE')
  assert.equal(bad.ok, false)
})
