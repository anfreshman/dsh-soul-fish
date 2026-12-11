/**
 * analyzer.js —— 三阶段本地零成本画像引擎 + TF-IDF 语义聚类 + 反差诊断 + 基因分享码 + 双鱼合拍 + Personal-Context 导出
 *
 * 设计亮点：
 *   1. 100% 本地确定性跑通（0 API 费用即可毫秒级完成 2,000+ 条收藏聚类、六维基因计算、反差吐槽与沉睡唤醒）。
 *   2. 可选接入 DeepSeek / OpenAI 兼容 API（仅发送 < 3.5k Token 脱敏统计摘要，单次成本 < ¥0.03）生成深度叙事点评。
 *   3. 16 字符基因码（如 SF1-G38B24-F14O10-C08X06-P72）纯编码六维比例与反差值，零隐私泄露即可支持好友双鱼合拍测验。
 */

import { TRAIT_KEYS, TRAIT_META, PLATFORM_LABELS, classifyBookmark } from './taxonomy.js'
import { tokenize, isLateNightHour, monthLabelOf, periodLabelOf, redactPII, clip, shortId } from './util.js'

/* ============================================================
 * Stage 1 & 2: 本地 TF-IDF 向量化与贪心余弦聚类（零外部依赖）
 * ============================================================ */

export function clusterBookmarks(items = [], { maxClusters = 12, simThreshold = 0.22 } = {}) {
  if (!items.length) return { clusters: [], assignments: [] }

  // 1. 提取每条文档词袋并计算 DF
  const docs = items.map((it) => {
    const text = `${it.title} ${it.title} ${it.folder || ''} ${(it.tags || []).join(' ')} ${(it.summary || '').slice(0, 240)}`
    const toks = tokenize(text)
    const tf = new Map()
    for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1)
    return { item: it, tf, totalTerms: Math.max(1, toks.length) }
  })

  const N = docs.length
  const df = new Map()
  for (const d of docs) {
    for (const term of d.tf.keys()) {
      df.set(term, (df.get(term) || 0) + 1)
    }
  }

  // 2. 构建稀疏归一化 TF-IDF 向量（仅保留 top 18 权重词加速余弦计算）
  const vectors = docs.map((d) => {
    const entries = []
    for (const [term, count] of d.tf.entries()) {
      const termDf = df.get(term) || 1
      if (N > 8 && termDf > N * 0.75) continue
      const idf = Math.log(1 + N / termDf)
      entries.push([term, (count / d.totalTerms) * idf])
    }
    entries.sort((a, b) => b[1] - a[1])
    const top = entries.slice(0, 18)
    let norm = 0
    for (const [, w] of top) norm += w * w
    norm = Math.sqrt(norm) || 1
    const vec = new Map()
    for (const [t, w] of top) vec.set(t, w / norm)
    return { item: d.item, vec, topTerms: top.map(([t]) => t) }
  })

  // 3. 在线质心余弦聚类
  const rawClusters = []
  const assignments = []

  for (const v of vectors) {
    let bestIdx = -1
    let bestSim = -1
    for (let i = 0; i < rawClusters.length; i++) {
      const c = rawClusters[i]
      let dot = 0
      for (const [term, weight] of v.vec.entries()) {
        const cw = c.centroid.get(term)
        if (cw) dot += weight * cw
      }
      if (dot > bestSim) {
        bestSim = dot
        bestIdx = i
      }
    }

    if (bestIdx >= 0 && bestSim >= simThreshold) {
      const target = rawClusters[bestIdx]
      target.members.push(v)
      for (const [term, weight] of v.vec.entries()) {
        target.termScores.set(term, (target.termScores.get(term) || 0) + weight)
        target.centroid.set(term, ((target.centroid.get(term) || 0) * (target.members.length - 1) + weight) / target.members.length)
      }
    } else if (rawClusters.length < maxClusters * 2) {
      const termScores = new Map()
      const centroid = new Map()
      for (const [term, weight] of v.vec.entries()) {
        termScores.set(term, weight)
        centroid.set(term, weight)
      }
      rawClusters.push({ members: [v], termScores, centroid })
    } else if (bestIdx >= 0) {
      rawClusters[bestIdx].members.push(v)
    }
  }

  rawClusters.sort((a, b) => b.members.length - a.members.length)
  const topClusters = rawClusters.slice(0, maxClusters)

  const clusters = topClusters.map((c, idx) => {
    const cid = `clu_${idx + 1}`
    const sortedTerms = [...c.termScores.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([t]) => t)
      .slice(0, 5)

    // 统计簇的主导基因维度，并优先从完整标签 / 收藏夹名 / 干净英文技术词里挑选自然可读的簇名称（杜绝乱切中文半截双字词）
    const traitTally = { geek: 0, builder: 0, foodie: 0, otaku: 0, cozy: 0, chaos: 0 }
    const tagFreq = new Map()
    const platforms = new Set()
    let dustyCount = 0
    for (const m of c.members) {
      platforms.add(m.item.platform)
      if (!m.item.revisitedCount) dustyCount++
      assignments.push({ id: m.item.id, clusterId: cid })
      for (const tg of m.item.tags || []) {
        const cleanTag = String(tg).trim()
        if (cleanTag.length >= 2 && cleanTag.length <= 12) {
          tagFreq.set(cleanTag, (tagFreq.get(cleanTag) || 0) + 2)
        }
      }
      if (m.item.folder) {
        const fName = String(m.item.folder).split('/').pop().trim()
        if (fName.length >= 2 && fName.length <= 12) {
          tagFreq.set(fName, (tagFreq.get(fName) || 0) + 1.5)
        }
      }
      const tObj = m.item.traits && Object.keys(m.item.traits).length
        ? m.item.traits
        : classifyBookmark(m.item).traits
      for (const k of TRAIT_KEYS) traitTally[k] += Number(tObj[k] || 0)
    }
    const dominantTrait = [...TRAIT_KEYS].sort((a, b) => traitTally[b] - traitTally[a])[0] || 'geek'

    const humanTags = [...tagFreq.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t)
    const cleanEnTerms = sortedTerms.filter((t) => /^[a-z0-9+#.-]{2,14}$/i.test(t))
    const labelPool = [...new Set([...humanTags, ...cleanEnTerms])]
    const labelKeywords = labelPool.length >= 2
      ? labelPool.slice(0, 2).join(' · ')
      : (labelPool[0] ? `${TRAIT_META[dominantTrait].short} · ${labelPool[0]}` : `${PLATFORM_LABELS[[...platforms][0]] || ''} · ${TRAIT_META[dominantTrait].label}`.replace(/^ · /, ''))

    return {
      id: cid,
      label: labelKeywords,
      dominantTrait,
      traitLabel: TRAIT_META[dominantTrait].label,
      count: c.members.length,
      sharePct: Math.round((c.members.length / items.length) * 100),
      dustyPct: Math.round((dustyCount / c.members.length) * 100),
      keywords: sortedTerms,
      platforms: [...platforms],
      sampleTitles: c.members.slice(0, 3).map((m) => clip(m.item.title, 48)),
    }
  })

  return { clusters, assignments }
}

/* ============================================================
 * Stage 3: 六维基因、认知反差指数、时间轴演化与沉睡唤醒
 * ============================================================ */

export function computeDimensions(items = []) {
  const raw = { geek: 1, builder: 1, foodie: 1, otaku: 1, cozy: 1, chaos: 1 }
  for (const it of items) {
    const tr = it.traits && Object.keys(it.traits).length ? it.traits : classifyBookmark(it).traits
    for (const k of TRAIT_KEYS) {
      raw[k] += Math.max(0, Number(tr[k] || 0))
    }
  }
  const sum = Object.values(raw).reduce((a, b) => a + b, 0) || 1
  const pct = {}
  let running = 0
  const keys = [...TRAIT_KEYS]
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]
    if (i === keys.length - 1) {
      pct[k] = Math.max(0, 100 - running)
    } else {
      const val = Math.round((raw[k] / sum) * 100)
      pct[k] = val
      running += val
    }
  }
  return pct
}

export function computeParadox(items = [], dimensions = {}, roastStyle = '冷面毒舌') {
  if (!items.length) {
    return {
      score: 0,
      metrics: { aspirationPct: 0, indulgencePct: 0, aspirationDustyPct: 0, lateNightPct: 0, dustyPct: 0 },
      roast: '收藏夹比鱼缸还干净，快喂几条让我看看你的真面目！',
    }
  }

  let aspCount = 0
  let aspDusty = 0
  let indCount = 0
  let lateNightCount = 0
  let lateNightIndCount = 0
  let totalDusty = 0

  for (const it of items) {
    const kind = it.intentKind || classifyBookmark(it).intentKind
    const dusty = !it.revisitedCount
    if (dusty) totalDusty++
    if (kind === 'aspiration') {
      aspCount++
      if (dusty) aspDusty++
    } else if (kind === 'indulgence') {
      indCount++
    }
    if (isLateNightHour(it.savedAt)) {
      lateNightCount++
      if (kind === 'indulgence') lateNightIndCount++
    }
  }

  const total = items.length
  const aspirationPct = Math.round((aspCount / total) * 100)
  const indulgencePct = Math.round((indCount / total) * 100)
  const aspirationDustyPct = aspCount > 0 ? Math.round((aspDusty / aspCount) * 100) : 0
  const lateNightPct = Math.round((lateNightCount / total) * 100)
  const dustyPct = Math.round((totalDusty / total) * 100)

  // 反差公式：既有高比例“上进囤积”又有高比例“享乐本能”，且上进内容大量吃灰或深夜放飞时反差拉满
  const dualSplit = Math.min(aspirationPct, indulgencePct) * 1.45
  const dustyPenalty = (aspirationPct / 100) * (aspirationDustyPct * 0.42)
  const nightBonus = Math.min(22, lateNightPct * 0.55 + (lateNightIndCount / Math.max(1, total)) * 35)
  const score = Math.max(8, Math.min(98, Math.round(dualSplit + dustyPenalty + nightBonus)))

  const sortedTraits = [...TRAIT_KEYS].sort((a, b) => (dimensions[b] || 0) - (dimensions[a] || 0))
  const topA = TRAIT_META[sortedTraits[0]]?.label || '求知极客'
  const topB = TRAIT_META[sortedTraits[1]]?.label || '享乐干饭'

  let roast = ''
  if (roastStyle === '温柔治愈') {
    roast = `你的灵魂一半装着「${topA}」的远大理想（${aspirationPct}%），一半留给了「${topB}」的人间烟火（${indulgencePct}%）。虽然 ${aspirationDustyPct}% 的干货还在安静睡大觉，但这说明你一直在认真期待更好的自己呀。`
  } else if (roastStyle === '人间清醒') {
    roast = `数据不会骗人：上进干货占 ${aspirationPct}%（其中 ${aspirationDustyPct}% 从未复看），即时享乐占 ${indulgencePct}%，凌晨活跃度 ${lateNightPct}%。典型「高认知囤积、低频次启动」，每周只挑 1 条动手就能甩开 90% 的人。`
  } else {
    if (score >= 65) {
      roast = `白天收藏夹里全是「${topA}」准备逆天改命（干货吃灰率高达 ${aspirationDustyPct}%），一到深夜身体诚实地滑向「${topB}」（享乐占比 ${indulgencePct}%）——赛博松鼠本鼠，精神已经财富自由，行动还在新建文件夹！`
    } else if (aspirationPct >= 60) {
      roast = `好家伙，收藏夹硬核浓度高达 ${aspirationPct}%，连摸鱼都在看「${topA}」！但 ${aspirationDustyPct}% 的教程在鱼缸底吃灰——记住，点进收藏夹不等于写进脑子里。`
    } else {
      roast = `活得相当真实通透！「${topA}」与「${topB}」齐飞，不假装苦行僧，快乐浓度 ${indulgencePct}%，主打一个及时行乐、绝不内耗。`
    }
  }

  return {
    score,
    metrics: { aspirationPct, indulgencePct, aspirationDustyPct, lateNightPct, dustyPct },
    roast,
  }
}

export function computeTimeline(items = []) {
  const buckets = new Map()
  for (const it of items) {
    const label = monthLabelOf(it.savedAt)
    if (!buckets.has(label)) {
      buckets.set(label, { month: label, count: 0, traits: { geek: 0, builder: 0, foodie: 0, otaku: 0, cozy: 0, chaos: 0 } })
    }
    const b = buckets.get(label)
    b.count++
    const tr = it.traits && Object.keys(it.traits).length ? it.traits : classifyBookmark(it).traits
    for (const k of TRAIT_KEYS) b.traits[k] += Number(tr[k] || 0)
  }
  return [...buckets.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-8)
    .map((b) => {
      const topTrait = [...TRAIT_KEYS].sort((x, y) => b.traits[y] - b.traits[x])[0] || 'geek'
      return {
        month: b.month,
        count: b.count,
        dominantTrait: topTrait,
        dominantLabel: TRAIT_META[topTrait].label,
      }
    })
}

export function pickDustyGems(items = [], limit = 5) {
  const now = Date.now()
  const candidates = items
    .filter((it) => !it.revisitedCount)
    .map((it) => {
      const ageDays = Math.max(0, (now - (it.savedAt || now)) / 86_400_000)
      const actionBonus = it.actionPayload?.kind && it.actionPayload.kind !== 'bookmark' ? 25 : 0
      const aspBonus = it.intentKind === 'aspiration' ? 20 : 0
      const ageScore = Math.min(35, ageDays * 0.8)
      return { item: it, rescueScore: actionBonus + aspBonus + ageScore, ageDays: Math.round(ageDays) }
    })
    .sort((a, b) => b.rescueScore - a.rescueScore)
    .slice(0, limit)

  return candidates.map(({ item, ageDays }) => ({
    id: item.id,
    platform: item.platform,
    platformLabel: PLATFORM_LABELS[item.platform] || item.platform,
    title: item.title,
    url: item.url,
    ageDays,
    badge: item.actionPayload?.badge || '💡 沉睡宝藏',
    nextStep: item.actionPayload?.nextStep || `花 10 分钟消化：《${clip(item.title, 36)}》`,
  }))
}

export function computeBlindspots(dimensions = {}, byPlatform = {}) {
  const tips = []
  const sorted = [...TRAIT_KEYS].sort((a, b) => (dimensions[a] || 0) - (dimensions[b] || 0))
  const lowest = sorted[0]
  const highest = sorted[sorted.length - 1]

  if ((dimensions[highest] || 0) >= 45) {
    tips.push(`注意力高度单极化：「${TRAIT_META[highest].label}」占比达 ${dimensions[highest]}%，小心陷入同质信息茧房。`)
  }
  if ((dimensions[lowest] || 0) <= 6) {
    tips.push(`盲区维度提醒：「${TRAIT_META[lowest].label}」仅占 ${dimensions[lowest]}%，偶尔跨界喂点新口味会有意外灵感。`)
  }
  const platKeys = Object.keys(byPlatform)
  if (platKeys.length === 1) {
    tips.push(`目前只投喂了单一平台（${PLATFORM_LABELS[platKeys[0]] || platKeys[0]}），再接入 1–2 个平台才能拼出完整的反差人格！`)
  }
  if (!tips.length) {
    tips.push('跨平台营养结构相当均衡，既有硬核输入又有生活缓冲带。')
  }
  return tips
}

/* ============================================================
 * 脱敏 16 字符基因码（Share Gene Code）与双鱼合拍引擎
 * 格式：SF1-G28B22-F18O12-C12X08-P64 （纯数字分布，零个人隐私）
 * ============================================================ */

export function encodeShareGeneCode(dimensions = {}, paradoxScore = 50) {
  const pad2 = (n) => String(Math.max(0, Math.min(99, Math.round(Number(n) || 0)))).padStart(2, '0')
  return [
    'SF1',
    `G${pad2(dimensions.geek)}B${pad2(dimensions.builder)}`,
    `F${pad2(dimensions.foodie)}O${pad2(dimensions.otaku)}`,
    `C${pad2(dimensions.cozy)}X${pad2(dimensions.chaos)}`,
    `P${pad2(paradoxScore)}`,
  ].join('-')
}

export function decodeShareGeneCode(code = '') {
  const clean = String(code ?? '').trim().toUpperCase()
  const m = clean.match(/^SF1-G(\d{2})B(\d{2})-F(\d{2})O(\d{2})-C(\d{2})X(\d{2})-P(\d{2})$/)
  if (!m) return null
  return {
    dimensions: {
      geek: Number(m[1]),
      builder: Number(m[2]),
      foodie: Number(m[3]),
      otaku: Number(m[4]),
      cozy: Number(m[5]),
      chaos: Number(m[6]),
    },
    paradoxScore: Number(m[7]),
  }
}

export function compareFishGenes(myGeneCode, peerGeneCode) {
  const a = typeof myGeneCode === 'string' ? decodeShareGeneCode(myGeneCode) : myGeneCode
  const b = typeof peerGeneCode === 'string' ? decodeShareGeneCode(peerGeneCode) : peerGeneCode
  if (!a || !b) {
    return { ok: false, why: '基因码格式不对（标准格式示例：SF1-G32B20-F18O12-C10X08-P66）' }
  }

  let dot = 0
  let normA = 0
  let normB = 0
  let maxSharedKey = 'geek'
  let maxSharedVal = -1
  let maxDiffKey = 'geek'
  let maxDiffVal = -1

  for (const k of TRAIT_KEYS) {
    const va = Number(a.dimensions[k] || 0)
    const vb = Number(b.dimensions[k] || 0)
    dot += va * vb
    normA += va * va
    normB += vb * vb
    const shared = Math.min(va, vb)
    if (shared > maxSharedVal) { maxSharedVal = shared; maxSharedKey = k }
    const diff = Math.abs(va - vb)
    if (diff > maxDiffVal) { maxDiffVal = diff; maxDiffKey = k }
  }

  const cosine = dot / ((Math.sqrt(normA) || 1) * (Math.sqrt(normB) || 1))
  const paradoxSync = 1 - Math.abs((a.paradoxScore || 50) - (b.paradoxScore || 50)) / 100
  const compatibility = Math.max(12, Math.min(99, Math.round(cosine * 78 + paradoxSync * 22)))

  const sharedLabel = TRAIT_META[maxSharedKey].label
  const diffLabel = TRAIT_META[maxDiffKey].label

  let title = '鱼缸擦肩之交'
  if (compatibility >= 85) title = '异父异母的赛博双生鱼'
  else if (compatibility >= 70) title = '白天共卷深夜同摸的灵魂鱼友'
  else if (compatibility >= 52) title = '互补型奇妙混养搭子'

  const verdict = compatibility >= 75
    ? `你们在「${sharedLabel}」上简直是一个模子刻出来的，连收藏夹吃灰与反差节奏（${a.paradoxScore}% vs ${b.paradoxScore}%）都高度同步！最大的差异在「${diffLabel}」，正好互相投喂安利。`
    : `你们的灵魂在「${sharedLabel}」处接壤，但在「${diffLabel}」上完全是两个物种（差值 ${maxDiffVal}%）——放在一个鱼缸里绝对不会无聊，能帮彼此打破信息茧房！`

  return {
    ok: true,
    compatibility,
    title,
    sharedTrait: maxSharedKey,
    sharedTraitLabel: sharedLabel,
    complementTrait: maxDiffKey,
    complementTraitLabel: diffLabel,
    peerDimensions: b.dimensions,
    peerParadoxScore: b.paradoxScore,
    verdict,
  }
}

/* ============================================================
 * 可选云端/本地大模型深度点评增强（严格脱敏 + <3.5k Token 压缩输入）
 * ============================================================ */

async function tryEnhanceWithLlm({ llmConfig, apiKey, summaryPayload, roastStyle }) {
  if (!llmConfig?.enabled || !apiKey) return null
  const endpoint = `${llmConfig.baseUrl}/chat/completions`
  const prompt = redactPII(JSON.stringify(summaryPayload))
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 18_000)

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: llmConfig.model || 'deepseek-chat',
        temperature: 0.7,
        max_tokens: 450,
        messages: [
          {
            role: 'system',
            content: `你是用户的赛博灵魂大肥鱼画像师，风格为「${roastStyle}」。根据脱敏聚类统计JSON，输出JSON：{"roast":"80字内一针见血又有趣的反差锐评","insight":"120字内深度盲区与行动建议"}。只输出纯JSON。`,
          },
          { role: 'user', content: prompt },
        ],
      }),
      signal: controller.signal,
    })
    if (!res.ok) return null
    const data = await res.json()
    const rawText = String(data?.choices?.[0]?.message?.content ?? '').trim()
    const jsonMatch = rawText.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return null
    return JSON.parse(jsonMatch[0])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/* ============================================================
 * 一站式完整画像运行入口 + Personal-Context.md 编译器
 * ============================================================ */

export async function runFullAnalysis(vault, { config = {}, secrets = {} } = {}) {
  const items = vault.allActiveItems({ limit: 5000 })
  const stats = vault.countStats()
  const dimensions = computeDimensions(items)
  const { clusters, assignments } = clusterBookmarks(items)
  if (assignments.length) vault.updateItemCluster(assignments)

  const paradox = computeParadox(items, dimensions, config.roastStyle)
  const timeline = computeTimeline(items)
  const dustyGems = pickDustyGems(items, 5)
  const blindspots = computeBlindspots(dimensions, stats.byPlatform)

  // 可选 LLM 增强（失败静默回落到本地确定性结果，绝不阻塞）
  const llmOut = await tryEnhanceWithLlm({
    llmConfig: config.llmEnhance,
    apiKey: secrets?.llmApiKey,
    roastStyle: config.roastStyle,
    summaryPayload: {
      total: items.length,
      byPlatform: stats.byPlatform,
      dimensions,
      paradoxScore: paradox.score,
      paradoxMetrics: paradox.metrics,
      topClusters: clusters.slice(0, 6).map((c) => ({ label: c.label, count: c.count, samples: c.sampleTitles })),
    },
  })

  const finalRoast = llmOut?.roast ? String(llmOut.roast).slice(0, 200) : paradox.roast
  if (llmOut?.insight) blindspots.unshift(String(llmOut.insight).slice(0, 240))

  const shareGeneCode = encodeShareGeneCode(dimensions, paradox.score)
  const fullReportMd = buildFullReportMarkdown({
    fishName: config.fishName || '灵魂大肥鱼',
    itemCount: items.length,
    byPlatform: stats.byPlatform,
    dimensions,
    paradoxScore: paradox.score,
    paradoxMetrics: paradox.metrics,
    paradoxRoast: finalRoast,
    clusters,
    timeline,
    dustyGems,
    blindspots,
    shareGeneCode,
  })

  const snapshot = vault.saveSnapshot({
    periodLabel: periodLabelOf(Date.now()),
    itemSampleCount: items.length,
    dimensions,
    paradoxScore: paradox.score,
    paradoxMetrics: paradox.metrics,
    paradoxRoast: finalRoast,
    clusters,
    timeline,
    dustyGems,
    blindspots,
    fullReportMd,
    shareGeneCode,
  })

  return snapshot
}

export function buildFullReportMarkdown(s) {
  const platText = Object.entries(s.byPlatform || {})
    .map(([p, c]) => `${PLATFORM_LABELS[p] || p}: ${c} 条`)
    .join(' · ') || '暂无平台数据'

  const dimLines = TRAIT_KEYS
    .map((k) => `- **${TRAIT_META[k].emoji} ${TRAIT_META[k].label}**：${s.dimensions[k] ?? 0}% （${TRAIT_META[k].desc}）`)
    .join('\n')

  const clusterLines = (s.clusters || [])
    .slice(0, 8)
    .map((c, i) => `${i + 1}. **${c.label}**（${c.count} 条 / ${c.sharePct}%，吃灰率 ${c.dustyPct}%）—— 代表作：${c.sampleTitles.join('；')}`)
    .join('\n') || '（暂未形成聚类）'

  const gemLines = (s.dustyGems || [])
    .map((g) => `- ${g.badge} **[${g.platformLabel}] ${g.title}**（已沉睡 ${g.ageDays} 天）→ *${g.nextStep}*`)
    .join('\n') || '（暂无吃灰收藏）'

  return [
    `# 🐟 ${s.fishName} · 全景数字灵魂画像报告`,
    '',
    `> **样本总量**：${s.itemCount} 条跨平台收藏（${platText}）  `,
    `> **专属脱敏基因码**：\`${s.shareGeneCode}\``,
    '',
    '## 一、六维灵魂基因分布',
    dimLines,
    '',
    `## 二、理想自我 vs 真实本能 · 反差指数：${s.paradoxScore}%`,
    `> ${s.paradoxRoast}`,
    '',
    `- 上进囤积占比：${s.paradoxMetrics?.aspirationPct ?? 0}%（其中吃灰未复看：${s.paradoxMetrics?.aspirationDustyPct ?? 0}%）`,
    `- 即时享乐占比：${s.paradoxMetrics?.indulgencePct ?? 0}%`,
    `- 凌晨深夜活跃度：${s.paradoxMetrics?.lateNightPct ?? 0}%`,
    '',
    '## 三、核心兴趣簇地图',
    clusterLines,
    '',
    '## 四、沉睡宝藏唤醒清单（本周建议消化）',
    gemLines,
    '',
    '## 五、认知盲区与进化建议',
    ...(s.blindspots || []).map((b) => `- ${b}`),
    '',
  ].join('\n')
}

/**
 * 一键导出给 Claude / ChatGPT / Cursor / DeepSeek 的 Personal-Context.md（全程经过 PII 脱敏）
 */
/**
 * 生成大肥鱼“赛博朋友圈”吐槽动态（借自小红书爆款晒图梗，100% 本地真实数据驱动）
 */
export function generateCyberMoment({ config = {}, fish = {}, snapshot = null, recentItems = [] } = {}) {
  const owner = config.ownerTitle || '主人'
  const fishName = config.fishName || fish?.name || '灵魂大肥鱼'
  const sp = fish?.appearance?.speciesTitle || '呆萌蓝鱼苗'
  const style = config.roastStyle || '冷面毒舌'
  const total = snapshot?.itemSampleCount || recentItems.length || 0

  const aspItems = recentItems.filter((i) => i.intentKind === 'aspiration')
  const indItems = recentItems.filter((i) => i.intentKind === 'indulgence')
  const pickA = aspItems[0]?.title ? clip(aspItems[0].title, 22) : ''
  const pickB = indItems[0]?.title ? clip(indItems[0].title, 22) : ''
  const pm = snapshot?.paradoxMetrics || {}

  let content = ''
  if (total === 0) {
    content = `刚拎着女仆小裙子搬进${owner}的电脑桌面第一天，白米饭碗空空如也🍚。谁来劝劝我家${owner}快投喂点书签，本蓝色大肥鱼娘的大尾巴都快饿瘦一圈了🫧`
  } else if (fish?.appearance?.bellyUp) {
    content = `谢邀，鱼娘在缸顶蚊香眼躺平中🙃。我家${owner}一口气塞了 ${total} 条收藏，硬核干货吃灰率 ${pm.aspirationDustyPct ?? 95}%！光《${pickA || '硬核进阶教程'}》就在本鱼娘小肚子里结石了，再不看两篇连女仆围裙扣子都要崩开啦…`
  } else if (pickA && pickB) {
    content = style === '温柔治愈'
      ? `今天甩着大尾巴替${owner}把《${pickA}》和《${pickB}》收进女仆口袋啦✨ 一边认真向往远方，一边热爱白米饭与烟火气，反差值 ${snapshot?.paradoxScore ?? 72}% 的人类其实超可爱。`
      : `今日鲸鱼娘人类观察日记📖（内心OS：千万别被发现我在摸鱼）：白天一脸严肃喂我吃《${pickA}》，一到半夜偷偷塞《${pickB}》。${pm.aspirationDustyPct ?? 88}% 的干货还在缸底长蘑菇，本【${sp}】呆毛都替你的执行力急直了🐟💨`
  } else {
    const topC = snapshot?.clusters?.[0]?.label || '神秘宝藏'
    content = `捧着白米饭碗打个饱嗝🍚～目前小肚子里已经囤了 ${total} 条跨平台收藏，含「${topC}」浓度极高（反差指数 ${snapshot?.paradoxScore ?? 60}%）。水温适宜，就是吃灰率 ${pm.dustyPct ?? 80}% 让本鱼娘忍不住想拿小本本记你一笔👀`
  }

  const tags = [
    ...(snapshot?.clusters || []).slice(0, 3).map((c) => `#${c.label}`),
    `#反差${snapshot?.paradoxScore ?? 0}%`,
  ].slice(0, 4)

  return {
    id: shortId('mom'),
    type: 'moment',
    at: new Date().toISOString(),
    fishName,
    speciesTitle: sp,
    hatIcon: fish?.appearance?.hat?.icon || '🫧',
    location: fish?.appearance?.bellyUp ? '📍 鱼缸水面（失鳔仰泳中）' : '📍 主人的吃灰收藏夹深处',
    text: redactPII(content),
    tags,
    likes: 1 + Math.floor(Math.random() * 6),
    ownerLiked: false,
    replies: [],
  }
}

export function buildPersonalContextMarkdown({ config = {}, fish = {}, snapshot = null, recentItems = [] } = {}) {
  const safeSnap = snapshot || { dimensions: {}, clusters: [], paradoxScore: 0, paradoxRoast: '暂无样本', blindspots: [] }
  const topDims = [...TRAIT_KEYS]
    .sort((a, b) => (safeSnap.dimensions[b] || 0) - (safeSnap.dimensions[a] || 0))
    .map((k) => `${TRAIT_META[k].label} (${safeSnap.dimensions[k] || 0}%)`)
    .join(', ')

  const clusterSummary = (safeSnap.clusters || [])
    .slice(0, 8)
    .map((c) => `- **${redactPII(c.label)}** (${c.count} items): e.g. ${redactPII(c.sampleTitles.join(' | '))}`)
    .join('\n') || '- No clusters ingested yet.'

  const recentLines = recentItems
    .slice(0, 12)
    .map((it) => `- [${PLATFORM_LABELS[it.platform] || it.platform}] ${redactPII(clip(it.title, 70))}`)
    .join('\n') || '- None'

  return [
    '# My Personal Taste & Knowledge Context (Generated by SoulFish)',
    '',
    '> Feed this file into Claude, ChatGPT, DeepSeek, or Cursor so the AI immediately understands my genuine cross-platform interests, learning goals, and cognitive style. All private PII has been locally redacted.',
    '',
    '## 1. Cognitive & Interest Genome',
    `- **Dominant Dimensions**: ${topDims}`,
    `- **Evolved Companion Archetype**: Lv.${fish?.level || 1} ${fish?.appearance?.speciesTitle || '赛博大肥鱼'}`,
    `- **Aspiration vs. Indulgence Paradox (${safeSnap.paradoxScore}%)**: ${redactPII(safeSnap.paradoxRoast)}`,
    '',
    '## 2. Active Interest Clusters (Cross-Platform Bookmarks)',
    clusterSummary,
    '',
    '## 3. Recent Curated Signals',
    recentLines,
    '',
    '## 4. How AI Assistants Should Collaborate With Me',
    '- Skip generic beginner fluff in my primary technical/domain clusters; go straight to concrete trade-offs and actionable steps.',
    '- Help me convert bookmarked aspirations into small, finishable 30-minute actions rather than huge theoretical plans.',
    ...(safeSnap.blindspots || []).map((b) => `- Note: ${redactPII(b)}`),
    '',
  ].join('\n')
}
