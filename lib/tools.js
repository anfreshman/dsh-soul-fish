/**
 * tools.js —— 注册到 DSH 宿主的 5 个原生工具（纯标准 JSON Schema，零外部包依赖）
 *
 *   1. soulfish_profile —— 读取或重算主人的六维灵魂基因、反差指数、兴趣簇与大肥鱼进化形态
 *   2. soulfish_search  —— 跨平台（知乎/小红书/B站/抖音/快手/YouTube/GitHub/书签）混合检索历史收藏
 *   3. soulfish_feed    —— 在对话中直接把链接或笔记喂给大肥鱼并触发进化
 *   4. soulfish_rescue  —— 唤醒沉睡吃灰的高价值收藏并生成行动清单（支持标记已消化）
 *   5. soulfish_note    —— 大肥鱼给自己记一条关于主人口味变化或反差瞬间的观察日记
 */

import { classifyBookmark, PLATFORM_LABELS, TRAIT_META } from './taxonomy.js'
import { appendJsonl, paths } from './store.js'
import { clip } from './util.js'

const OUT = {
  schema: {
    type: 'object',
    properties: { ok: { type: 'boolean' }, note: { type: 'string' } },
    required: ['ok', 'note'],
  },
  render: (_args, value) => [{ type: 'text', text: String(value?.note ?? '') }],
}

const say = (note, ok = true) => ({ ok, note })

export function registerTools(ctx, deps) {
  const { root, vault, getConfig, refreshPersona, log } = deps
  const disposers = []

  const reg = (spec) => {
    try {
      const d = ctx.tools.register(spec)
      if (typeof d === 'function') disposers.push(d)
      else if (d && typeof d.dispose === 'function') disposers.push(() => d.dispose())
    } catch (err) {
      log?.(`工具注册失败 ${spec.name}：${String(err?.message ?? err).slice(0, 160)}`)
    }
  }

  reg({
    name: 'soulfish_profile',
    description: '读取（或重新聚类计算）主人的跨平台收藏夹灵魂画像：六维基因、理想vs本能反差指数、核心兴趣簇、专属基因码与大肥鱼当前进化形态。',
    parameters: {
      type: 'object',
      properties: {
        recompute: { type: 'boolean', description: '是否强制重新聚类生成新快照（默认 false）' },
      },
    },
    output: OUT,
    async execute(args = {}) {
      const stats = vault.countStats()
      if (stats.total === 0) {
        return say('大肥鱼肚子里还是空的（0 条收藏）。请让主人在设置页「灵魂肥鱼 → 投喂站」导入书签/B站收藏夹/导出包，或直接用 soulfish_feed 投喂。', false)
      }
      let snap = vault.latestSnapshot()
      if (args.recompute || !snap) {
        const out = await refreshPersona()
        snap = out.snapshot
      }
      const fish = vault.getFishState() || {}
      const dims = Object.entries(snap.dimensions || {})
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `${TRAIT_META[k]?.emoji || ''}${TRAIT_META[k]?.label || k} ${v}%`)
        .join(' · ')
      const clusters = (snap.clusters || []).slice(0, 6).map((c) => `「${c.label}」(${c.count}条)`).join('、')

      return say([
        `🐟 【Lv.${fish.level} ${fish.appearance?.speciesTitle || '赛博大肥鱼'}】（已吞食 ${stats.total} 条收藏，吃灰 ${stats.dusty} 条）`,
        `🧬 六维基因：${dims}`,
        `🪞 反差指数 ${snap.paradoxScore}%：${snap.paradoxRoast}`,
        `🗺️ 核心兴趣簇：${clusters || '暂无'}`,
        `🔑 脱敏基因码：${snap.shareGeneCode}`,
      ].join('\n'))
    },
  })

  reg({
    name: 'soulfish_search',
    description: '在主人的跨平台收藏库（知乎、小红书、B站、抖音、快手、YouTube、GitHub、浏览器书签）中搜索相关条目。',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词（可空，空则返回最近收藏）' },
        platform: { type: 'string', description: '可选平台过滤：bilibili / zhihu / xiaohongshu / douyin / kuaishou / youtube / github / bookmark' },
        dustyOnly: { type: 'boolean', description: '只检索从未复看过的吃灰条目' },
        limit: { type: 'number', description: '条数上限（1-30，默认 10）' },
      },
    },
    output: OUT,
    async execute(args = {}) {
      const limit = Math.min(30, Math.max(1, Number(args.limit) || 10))
      const items = vault.listItems({
        query: String(args.query ?? ''),
        platform: String(args.platform ?? ''),
        dustyOnly: Boolean(args.dustyOnly),
        limit,
      })
      if (!items.length) {
        return say(`在收藏库里没翻到与「${args.query || args.platform || '该条件'}」匹配的条目。`)
      }
      const lines = items.map((it, i) => {
        const p = PLATFORM_LABELS[it.platform] || it.platform
        return `${i + 1}. [${p}] ${it.title}${it.author ? ` (@${it.author})` : ''}${it.url ? ` — ${it.url}` : ''} (id:${it.id}, 复看:${it.revisitedCount})`
      })
      return say(`翻出 ${items.length} 条收藏：\n${lines.join('\n')}`)
    },
  })

  reg({
    name: 'soulfish_feed',
    description: '向灵魂大肥鱼投喂一条新的收藏（链接、视频标题、知乎回答、小红书笔记或灵感），大肥鱼会自动吸收营养并进化。',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '收藏标题或核心内容' },
        url: { type: 'string', description: '原始链接（可空）' },
        platform: { type: 'string', description: '平台名（可空，会根据 URL 自动识别）' },
        summary: { type: 'string', description: '摘要或主人的备注（可空）' },
        tags: { type: 'array', items: { type: 'string' }, description: '标签数组（可空）' },
      },
      required: ['title'],
    },
    output: OUT,
    async execute(args = {}) {
      const title = clip(args.title ?? '', 300)
      if (!title) return say('标题是空的，喂不进去。', false)
      const cfg = getConfig()
      const classified = classifyBookmark(args)
      const res = vault.ingestItems([{
        title,
        url: String(args.url ?? ''),
        platform: classified.platform,
        summary: String(args.summary ?? ''),
        tags: Array.isArray(args.tags) ? args.tags : [],
      }], {
        platform: classified.platform,
        mode: 'chat_tool',
        label: '对话直接投喂',
        classifyFn: classifyBookmark,
        excludedKeywords: cfg.excludedKeywords,
      })

      const { fish, snapshot } = await refreshPersona()
      const topTraitName = TRAIT_META[classified.topTrait]?.label || classified.topTrait
      return say(
        `🐟 咕噜一口吞下！（新增 ${res.inserted} 条 / 更新 ${res.updated} 条，主要补充了「${topTraitName}」营养）\n` +
        `当前进化：Lv.${fish.level} ${fish.appearance?.speciesTitle} · 反差指数 ${snapshot.paradoxScore}%`,
      )
    },
  })

  reg({
    name: 'soulfish_rescue',
    description: '从吃灰收藏夹里捞出最值得立刻动手的高价值宝藏（待做菜谱、待学实战、待去攻略），或把某条标记为“已消化”。',
    parameters: {
      type: 'object',
      properties: {
        markDoneId: { type: 'string', description: '可选：主人已看完/做完某条收藏时，传入其 id 标记为已消化' },
      },
    },
    output: OUT,
    async execute(args = {}) {
      if (args.markDoneId) {
        const updated = vault.markRevisited(String(args.markDoneId))
        if (!updated) return say(`没找到 ID 为 ${args.markDoneId} 的收藏。`, false)
        await refreshPersona()
        return say(`🎉 已把《${updated.title}》标记为已消化（累计复看 ${updated.revisitedCount} 次），吃灰率下降啦！`)
      }
      let snap = vault.latestSnapshot()
      if (!snap && vault.countStats().total > 0) {
        snap = (await refreshPersona()).snapshot
      }
      const gems = snap?.dustyGems || []
      if (!gems.length) return say('目前鱼缸底没有吃灰的沉睡收藏，保持得相当清爽！')
      const lines = gems.map((g, i) =>
        `${i + 1}. ${g.badge} [${g.platformLabel}] ${g.title}（沉睡 ${g.ageDays} 天 · id:${g.id}）\n   👉 下一步：${g.nextStep}${g.url ? `\n   🔗 ${g.url}` : ''}`,
      )
      return say(`帮你从鱼缸底捞出了 ${gems.length} 件吃灰宝藏：\n${lines.join('\n')}`)
    },
  })

  reg({
    name: 'soulfish_note',
    description: '大肥鱼给自己写一条关于主人的私密观察日记（记录主人的口味变化、有趣反差或想提醒主人的小事）。',
    parameters: {
      type: 'object',
      properties: {
        thought: { type: 'string', description: '观察日记正文（200字以内）' },
        mood: { type: 'string', enum: ['curious', 'happy', 'smug', 'cozy'], description: '写下时的心情' },
      },
      required: ['thought'],
    },
    output: OUT,
    async execute(args = {}) {
      const thought = clip(args.thought ?? '', 240)
      if (!thought) return say('空的，不记。', false)
      await appendJsonl(paths(root).notes, {
        at: new Date().toISOString(),
        mood: args.mood || 'curious',
        thought,
      })
      vault.saveFishState({ mood: args.mood || 'happy', moodBubble: thought.slice(0, 80) })
      return say('写进鱼缸日记本了。')
    },
  })

  return () => {
    for (const d of disposers) { try { d() } catch { /* ignore */ } }
  }
}
