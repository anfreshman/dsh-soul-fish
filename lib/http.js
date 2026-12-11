/**
 * http.js —— 挂载在 DSH 宿主 webServer 上的 `/soul-fish/*` 全量接口
 *
 * 涵盖：
 *   - 鱼缸状态、摸头/投喂小鱼干/叫醒互动
 *   - 多源投喂（书签 HTML、知乎/小红书/B站/抖音/快手/YouTube/Spotify JSON&CSV、B站公开收藏夹直拉、GitHub Stars 直拉、体验样本包）
 *   - 全量本地画像重算、历史演化快照、双鱼基因码合拍测验
 *   - 收藏库全文检索、复看消灰、删除与一键清空
 *   - Personal-Context.md 导出、Obsidian 本地 Markdown 知识库导出、MCP 配置生成
 *   - 油猴被动捕获桥脚本分发与 Token 校验入库
 */

import { readFile, mkdir, writeFile, unlink } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { paths, readJson, writeJson, readJsonl, appendJsonl } from './store.js'
import { saveConfig, saveSecrets, loadSecrets, publicSecrets } from './settings.js'
import { classifyBookmark, PLATFORM_LABELS } from './taxonomy.js'
import {
  parseImportPayload,
  extractBiliMediaId,
  fetchBilibiliFavlist,
  fetchGithubStars,
  readLocalBrowserBookmarks,
  buildDemoSamplePack,
} from './importers.js'
import { compareFishGenes, buildPersonalContextMarkdown, generateCyberMoment } from './analyzer.js'
import { buildDexView } from './evolution.js'
import {
  ensureBridge,
  readBridge,
  rotateBridgeToken,
  validBridgeToken,
  ingestFromBridge,
} from './bridge.js'
import { buildChromeExtension } from './extension-builder.js'
import { wakeFish } from './session.js'
import { VERSION } from './version.js'

export const HTTP_PREFIX = '/soul-fish'

function sendJson(res, code, obj) {
  const text = JSON.stringify(obj)
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, x-sf-token',
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

async function readBody(req, limit = 8 * 1024 * 1024) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new Error('上传文件超过 8MB 上限，请分批导入')
    chunks.push(chunk)
  }
  if (!chunks.length) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function tokenOf(req, u) {
  return String(req.headers['x-sf-token'] ?? u.searchParams.get('token') ?? '')
}

export function registerHttp(ctx, deps) {
  const { root, vault, getConfig, applyConfig, getSessionId, getBridgePort, refreshPersona, log, fetchImpl = fetch } = deps
  const webServer = (() => { try { return ctx.get?.('webServer') ?? ctx.webServer } catch { return null } })()
  if (!webServer?.register) return { dispose() {}, ok: false, handle: () => {} }

  const mcpBinPath = fileURLToPath(new URL('../bin/soulfish-mcp.js', import.meta.url))
  const assetsDir = fileURLToPath(new URL('../assets', import.meta.url))
  const momentsFile = join(paths(root).root, 'moments.json')
  const AVATAR_EXTS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
  const EXT_MIMES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }

  function findCustomAvatar() {
    for (const ext of ['png', 'jpg', 'webp', 'gif']) {
      const f = join(paths(root).root, `custom-avatar.${ext}`)
      if (existsSync(f)) {
        try {
          const st = statSync(f)
          return { file: f, mime: EXT_MIMES[ext], at: Math.round(st.mtimeMs) }
        } catch { /* ignore */ }
      }
    }
    return null
  }

  async function loadMoments() {
    const arr = await readJson(momentsFile, [])
    return Array.isArray(arr) ? arr : []
  }

  async function pushAutoMoment() {
    const cur = await loadMoments()
    const m = generateCyberMoment({
      config: getConfig(),
      fish: vault.getFishState(),
      snapshot: vault.latestSnapshot(),
      recentItems: vault.listItems({ limit: 12 }),
    })
    const next = [m, ...cur].slice(0, 25)
    await writeJson(momentsFile, next)
    return m
  }

  function computeAlgaeStatus(stats, config) {
    const total = Number(stats?.total || 0)
    const dusty = Number(stats?.dusty || 0)
    const dustyPct = total > 0 ? Math.round((dusty / total) * 100) : 0
    const recentlyCleaned = Date.now() - Number(config?.lastScrapedAt || 0) < 90_000
    const hasAlgae = total >= 5 && dustyPct >= 82 && !recentlyCleaned
    return {
      dustyPct,
      hasAlgae,
      justCleaned: recentlyCleaned && total > 0,
    }
  }

  const routes = {
    'GET /health': async () => ({ ok: true, name: 'dsh-soul-fish', version: VERSION }),

    'GET /status': async () => {
      const config = getConfig()
      const secrets = await loadSecrets(root)
      const stats = vault.countStats()
      const fish = vault.getFishState()
      const snapshot = vault.latestSnapshot()
      const bridge = await readBridge(root)
      const notes = await readJsonl(paths(root).notes, { limit: 10 })
      const moments = await loadMoments()
      const dex = buildDexView(fish?.unlockedItems, fish?.appearance?.speciesId)
      const algae = computeAlgaeStatus(stats, config)
      const av = findCustomAvatar()
      return {
        ok: true,
        version: VERSION,
        config,
        secrets: publicSecrets(secrets),
        sessionId: getSessionId(),
        stats,
        fish,
        snapshot,
        dex,
        algae,
        moments,
        customAvatar: av ? { present: true, at: av.at } : { present: false, at: 0 },
        notes: notes.reverse(),
        bridge: {
          hasToken: Boolean(bridge?.token),
          port: getBridgePort?.() || bridge?.port || 19527,
          extensionDir: join(paths(root).root, 'chrome-extension'),
        },
        mcpConfig: {
          mcpServers: {
            soulfish: {
              command: 'node',
              args: [mcpBinPath],
              env: { DSH_SOUL_FISH_HOME: root },
            },
          },
        },
      }
    },

    'POST /config': async ({ body }) => {
      const { config, warnings } = await saveConfig(root, body ?? {})
      applyConfig(config)
      if (body?.fishName || body?.roastStyle || body?.equippedSpecies !== undefined || body?.bellyUpCuredUntil !== undefined) {
        await refreshPersona()
      }
      return { ok: true, config, warnings, fish: vault.getFishState(), snapshot: vault.latestSnapshot() }
    },

    'POST /secrets': async ({ body }) => {
      const pub = await saveSecrets(root, body ?? {})
      return { ok: true, secrets: pub }
    },

    'POST /feed/items': async ({ body }) => {
      const rawItems = Array.isArray(body?.items) ? body.items : (body?.title ? [body] : [])
      if (!rawItems.length) return { ok: false, why: '请至少提供一条带标题的收藏' }
      const cfg = getConfig()
      const res = vault.ingestItems(rawItems, {
        platform: body?.platform || rawItems[0]?.platform || 'manual',
        mode: 'manual',
        label: '手动投喂',
        classifyFn: classifyBookmark,
        excludedKeywords: cfg.excludedKeywords,
      })
      const { fish, snapshot } = await refreshPersona()
      return { ok: true, ingest: res, fish, snapshot, stats: vault.countStats() }
    },

    'POST /feed/import': async ({ body }) => {
      const parsed = parseImportPayload({
        content: body?.content ?? '',
        filename: body?.filename ?? '',
        platformHint: body?.platformHint ?? '',
      })
      if (!parsed.ok) return parsed
      if (!parsed.items.length) return { ok: false, why: '文件中没有识别出有效的收藏条目，请检查格式' }

      const cfg = getConfig()
      const res = vault.ingestItems(parsed.items, {
        platform: body?.platformHint || parsed.items[0]?.platform || 'bookmark',
        mode: `file_${parsed.format}`,
        label: body?.filename || `${parsed.format} 导入`,
        classifyFn: classifyBookmark,
        excludedKeywords: cfg.excludedKeywords,
      })
      const { fish, snapshot } = await refreshPersona()
      if (res.inserted > 0) await pushAutoMoment()
      return { ok: true, format: parsed.format, ingest: res, fish, snapshot, stats: vault.countStats() }
    },

    'POST /feed/local-bookmarks': async ({ body }) => {
      const found = await readLocalBrowserBookmarks({
        customPaths: Array.isArray(body?.customPaths) ? body.customPaths : null,
      })
      if (!found.ok) return found
      const cfg = getConfig()
      const res = vault.ingestItems(found.items, {
        platform: 'bookmark',
        mode: 'local_browser_auto',
        label: `本机浏览器书签 (${found.browsersFound.join(' + ')})`,
        classifyFn: classifyBookmark,
        excludedKeywords: cfg.excludedKeywords,
      })
      const { fish, snapshot } = await refreshPersona()
      if (res.inserted > 0) await pushAutoMoment()
      return { ok: true, browsersFound: found.browsersFound, ingest: res, fish, snapshot, stats: vault.countStats() }
    },

    'POST /feed/demo': async () => {
      const cfg = getConfig()
      const demoItems = buildDemoSamplePack()
      const res = vault.ingestItems(demoItems, {
        platform: 'demo_mix',
        mode: 'demo',
        label: '8大平台真实感体验样本包',
        classifyFn: classifyBookmark,
        excludedKeywords: cfg.excludedKeywords,
      })
      const { fish, snapshot } = await refreshPersona()
      await pushAutoMoment()
      return { ok: true, ingest: res, fish, snapshot, stats: vault.countStats() }
    },

    'POST /feed/smart': async ({ body }) => {
      const raw = String(body?.input ?? '').trim()
      if (!raw) return { ok: false, why: '还没有输入要喂给大肥鱼的内容哦～' }

      // 1. 自动识别 B站收藏夹链接（带 favlist / fid= / ml12345）
      if (!raw.includes('\n') && (/(favlist|[?&]fid=\d+|ml\d{5,})/i.test(raw) || /^fid[:=\s]*\d+$/i.test(raw))) {
        const fid = extractBiliMediaId(raw.replace(/^fid[:=\s]*/i, ''))
        if (fid) {
          return routes['POST /feed/bili']({ body: { mediaIdOrUrl: fid } })
        }
      }

      // 2. 自动识别 GitHub 用户名或 Stars 主页（如 @octocat, github:octocat, https://github.com/octocat?tab=stars）
      const ghMatch = !raw.includes('\n') && (
        raw.match(/^(?:@|github:)([a-zA-Z0-9-]{1,39})$/i) ||
        raw.match(/^https?:\/\/github\.com\/([a-zA-Z0-9-]{1,39})(?:\/?\?tab=stars|\/stars\/?)$/i)
      )
      if (ghMatch) {
        return routes['POST /feed/github']({ body: { username: ghMatch[1] } })
      }

      // 3. 其余全部走智能文本/分享口令/JSON/HTML/CSV 统一解析
      return routes['POST /feed/import']({
        body: { content: raw, filename: body?.filename || 'smart.txt', platformHint: body?.platformHint || '' },
      })
    },

    'POST /feed/bili': async ({ body }) => {
      const secrets = await loadSecrets(root)
      const fetched = await fetchBilibiliFavlist({
        mediaIdOrUrl: body?.mediaIdOrUrl ?? '',
        cookie: secrets.biliCookie,
        maxPages: body?.maxPages ?? 4,
        fetchImpl,
      })
      if (!fetched.ok && !fetched.items.length) return fetched
      const cfg = getConfig()
      const res = vault.ingestItems(fetched.items, {
        sourceId: `src_bili_${fetched.mediaId || 'fav'}`,
        platform: 'bilibili',
        mode: 'bili_favlist',
        label: fetched.folderTitle || `B站收藏夹 ${fetched.mediaId}`,
        classifyFn: classifyBookmark,
        excludedKeywords: cfg.excludedKeywords,
      })
      const { fish, snapshot } = await refreshPersona()
      if (res.inserted > 0) await pushAutoMoment()
      return { ok: true, folderTitle: fetched.folderTitle, ingest: res, fish, snapshot, stats: vault.countStats() }
    },

    'POST /feed/github': async ({ body }) => {
      const fetched = await fetchGithubStars({
        username: body?.username ?? '',
        maxPages: body?.maxPages ?? 2,
        fetchImpl,
      })
      if (!fetched.ok && !fetched.items.length) return fetched
      const cfg = getConfig()
      const res = vault.ingestItems(fetched.items, {
        sourceId: `src_github_${fetched.username}`,
        platform: 'github',
        mode: 'github_stars',
        label: `GitHub @${fetched.username}`,
        classifyFn: classifyBookmark,
        excludedKeywords: cfg.excludedKeywords,
      })
      const { fish, snapshot } = await refreshPersona()
      if (res.inserted > 0) await pushAutoMoment()
      return { ok: true, username: fetched.username, ingest: res, fish, snapshot, stats: vault.countStats() }
    },

    'GET /items': async ({ u }) => {
      const query = u.searchParams.get('q') || ''
      const platform = u.searchParams.get('platform') || ''
      const dustyOnly = u.searchParams.get('dusty') === '1'
      const limit = Math.min(200, Math.max(1, Number(u.searchParams.get('limit')) || 60))
      const items = vault.listItems({ query, platform, dustyOnly, limit })
      return { ok: true, items }
    },

    'POST /items/revisit': async ({ body }) => {
      const item = vault.markRevisited(String(body?.id ?? ''))
      if (!item) return { ok: false, why: '找不到这条收藏' }
      return { ok: true, item, stats: vault.countStats() }
    },

    'POST /items/delete': async ({ body }) => {
      const out = vault.deleteItem(String(body?.id ?? ''))
      return { ok: out.deleted, stats: vault.countStats() }
    },

    'POST /vault/clear': async () => {
      vault.clearAllItems()
      await writeJson(momentsFile, [])
      const { config } = await saveConfig(root, { equippedSpecies: '', lastScrapedAt: 0, bellyUpCuredUntil: 0 })
      applyConfig(config)
      vault.saveFishState({ unlockedItems: ['species:starter_fry'], snacksFed: 0, petsCount: 0, affinity: 60 })
      const { fish, snapshot } = await refreshPersona()
      return { ok: true, fish, snapshot, stats: vault.countStats() }
    },

    'POST /tank/scrape': async () => {
      const snap = vault.latestSnapshot() || (await refreshPersona()).snapshot
      const targetGem = snap?.dustyGems?.[0] || vault.listItems({ dustyOnly: true, limit: 1 })[0] || null
      if (targetGem) {
        vault.markRevisited(targetGem.id)
      }
      const curFish = vault.getFishState() || {}
      vault.saveFishState({
        affinity: Math.min(100, (curFish.affinity ?? 60) + 4),
        snacksFed: (curFish.snacksFed ?? 0) + 1,
        mood: 'happy',
      })
      const { config } = await saveConfig(root, {
        lastScrapedAt: Date.now(),
        bellyUpCuredUntil: Date.now() + 2 * 3600_000,
      })
      applyConfig(config)
      const { fish, snapshot } = await refreshPersona()
      const cleanBubble = targetGem
        ? `✨ 唰——绿藻刮干净变超白空气缸啦！顺手帮你唤醒了《${targetGem.title.slice(0, 22)}》！`
        : '✨ 唰——鱼缸玻璃擦得亮晶晶，透亮空气缸达成！'
      const updatedFish = vault.saveFishState({ mood: 'happy', moodBubble: cleanBubble })
      return { ok: true, rescuedGem: targetGem, fish: updatedFish, snapshot, stats: vault.countStats() }
    },

    'POST /dex/equip': async ({ body }) => {
      const speciesId = String(body?.speciesId ?? '').trim()
      const { config } = await saveConfig(root, {
        equippedSpecies: speciesId,
        bellyUpCuredUntil: speciesId === 'belly_up_salted' ? 0 : getConfig().bellyUpCuredUntil,
      })
      applyConfig(config)
      const { fish, snapshot } = await refreshPersona()
      return { ok: true, fish, snapshot, dex: buildDexView(fish?.unlockedItems, fish?.appearance?.speciesId) }
    },

    'POST /moments/create': async () => {
      const moment = await pushAutoMoment()
      return { ok: true, moment, moments: await loadMoments() }
    },

    'POST /moments/like': async ({ body }) => {
      const id = String(body?.id ?? '')
      const list = await loadMoments()
      const target = list.find((m) => m.id === id)
      if (!target) return { ok: false, why: '动态不存在' }
      target.ownerLiked = !target.ownerLiked
      target.likes = Math.max(0, (target.likes || 0) + (target.ownerLiked ? 1 : -1))
      await writeJson(momentsFile, list)
      return { ok: true, moments: list }
    },

    'POST /moments/reply': async ({ body }) => {
      const id = String(body?.id ?? '')
      const text = String(body?.text ?? '').trim().slice(0, 140)
      if (!text) return { ok: false, why: '回复是空的' }
      const list = await loadMoments()
      const target = list.find((m) => m.id === id)
      if (!target) return { ok: false, why: '动态不存在' }
      target.replies = Array.isArray(target.replies) ? target.replies : []
      const owner = getConfig().ownerTitle || '主人'
      target.replies.push({ from: owner, text })
      // 大肥鱼当场傲娇回嘴一句
      const comebacks = [
        '略略略，那你倒是今晚把置顶那篇教程看完呀🐟',
        '本鱼拿小本本记下了，明天继续监督你！',
        '反驳无效，交两块冻干我就假装没看见～',
      ]
      target.replies.push({
        from: target.fishName || '灵魂大肥鱼',
        text: comebacks[target.replies.length % comebacks.length],
      })
      await writeJson(momentsFile, list)
      return { ok: true, moments: list }
    },

    'POST /analyze': async () => {
      const { fish, snapshot } = await refreshPersona()
      return { ok: true, fish, snapshot, stats: vault.countStats() }
    },

    'GET /snapshots': async () => ({
      ok: true,
      snapshots: vault.listSnapshots(15),
    }),

    'POST /match': async ({ body }) => {
      let snap = vault.latestSnapshot()
      if (!snap) snap = (await refreshPersona()).snapshot
      const peerCode = String(body?.peerCode ?? '').trim()
      if (!peerCode) return { ok: false, why: '请输入好友的 16 字符脱敏基因码' }
      return compareFishGenes(snap.shareGeneCode, peerCode)
    },

    'POST /interact': async ({ body }) => {
      const kind = String(body?.kind ?? 'pet')
      const cur = vault.getFishState() || {}
      if (kind === 'pet') {
        const bubbles = [
          '呜…没有在压力一只蓝色大肥鱼就好！摸摸小鳍耳好感度 +3 💧✨',
          '深蓝小鲸鱼鳍耳开心地扇了扇，大尾巴摇成螺旋桨啦！今天要不要清掉一条吃灰收藏？',
          '（内心OS：被顺毛其实超舒服的…）快去看看我小蓝鲸围裙口袋里的沉睡宝藏嘛～',
        ]
        const fish = vault.saveFishState({
          affinity: Math.min(100, (cur.affinity ?? 60) + 3),
          petsCount: (cur.petsCount ?? 0) + 1,
          xp: (cur.xp ?? 0) + 5,
          mood: 'happy',
          moodBubble: bubbles[(cur.petsCount ?? 0) % bubbles.length],
        })
        return { ok: true, fish }
      }
      if (kind === 'snack') {
        const fish = vault.saveFishState({
          affinity: Math.min(100, (cur.affinity ?? 60) + 5),
          snacksFed: (cur.snacksFed ?? 0) + 1,
          xp: (cur.xp ?? 0) + 12,
          mood: 'cozy',
          moodBubble: '啊呜啊呜！热腾腾的大碗白米饭配小鱼干太香啦，本鱼娘干饭魂拉满 +12 XP 🍚✨',
        })
        return { ok: true, fish }
      }
      if (kind === 'poke') {
        const snap = vault.latestSnapshot()
        const roastLine = snap?.paradoxRoast || (cur.catchphrases?.[0] ?? '干嘛戳本鱼娘的大尾巴！围裙口袋里装的全是你没看的干货哼！')
        const fish = vault.saveFishState({
          mood: 'smug',
          moodBubble: roastLine.slice(0, 88),
        })
        return { ok: true, fish }
      }
      if (kind === 'pellet') {
        const fish = vault.saveFishState({
          affinity: Math.min(100, (cur.affinity ?? 60) + 1),
          petsCount: (cur.petsCount ?? 0) + 1,
          xp: (cur.xp ?? 0) + 3,
          mood: 'happy',
          moodBubble: '啊呜！大尾巴一甩追上鱼粮小饭团一口吞掉，真香～ 🫧',
        })
        return { ok: true, fish }
      }
      if (kind === 'cure_belly') {
        const { config } = await saveConfig(root, { bellyUpCuredUntil: Date.now() + 2 * 3600_000, equippedSpecies: '' })
        applyConfig(config)
        await refreshPersona()
        const cured = vault.saveFishState({
          mood: 'happy',
          moodBubble: '呼～揉完小肚子终于不头晕躺平啦！下次别光塞干货不看咯～',
        })
        return { ok: true, fish: cured }
      }
      if (kind === 'wake') {
        const sid = getSessionId()
        const out = await wakeFish(ctx, {
          sessionId: sid,
          text: '（主人刚在鱼缸戳了你一下！请结合你肚子里主人的收藏夹画像和沉睡宝藏，用你的性格跟主人聊聊，并顺手调 soulfish_note 记一条今日观察。）',
        })
        return { ...out, sessionId: sid }
      }
      return { ok: false, why: `未知互动类型：${kind}` }
    },

    'GET /export/context.md': async () => {
      const cfg = getConfig()
      let snap = vault.latestSnapshot()
      if (!snap && vault.countStats().total > 0) snap = (await refreshPersona()).snapshot
      const markdown = buildPersonalContextMarkdown({
        config: cfg,
        fish: vault.getFishState(),
        snapshot: snap,
        recentItems: vault.listItems({ limit: 15 }),
      })
      return { ok: true, filename: 'Personal-Context.md', markdown }
    },

    'POST /export/obsidian': async () => {
      const outDir = join(paths(root).exports, 'obsidian-soulfish')
      await mkdir(outDir, { recursive: true })
      const snap = vault.latestSnapshot() || (await refreshPersona()).snapshot
      await writeFile(join(outDir, '00-灵魂画像总览.md'), snap.fullReportMd, 'utf8')

      const items = vault.allActiveItems({ limit: 2000 })
      const byPlat = new Map()
      for (const it of items) {
        if (!byPlat.has(it.platform)) byPlat.set(it.platform, [])
        byPlat.get(it.platform).push(it)
      }
      let filesWritten = 1
      for (const [plat, list] of byPlat.entries()) {
        const title = PLATFORM_LABELS[plat] || plat
        const mdLines = [
          `# ${title} 收藏归档（共 ${list.length} 条）`,
          '',
          ...list.map((it) =>
            `- [${it.title}](${it.url || '#'}) ${it.author ? `— *@${it.author}*` : ''} ${it.tags?.length ? it.tags.map((t) => `#${t.replace(/\s+/g, '_')}`).join(' ') : ''}${it.summary ? `\n  > ${it.summary.replace(/\n+/g, ' ').slice(0, 180)}` : ''}`,
          ),
          '',
        ]
        await writeFile(join(outDir, `${plat}-bookmarks.md`), mdLines.join('\n'), 'utf8')
        filesWritten++
      }
      return { ok: true, dir: outDir, filesWritten, itemsExported: items.length }
    },

    'POST /avatar': async ({ body }) => {
      const mime = String(body?.mime || '').toLowerCase()
      const ext = AVATAR_EXTS[mime]
      if (!ext) return { ok: false, why: '仅支持 PNG / JPG / WEBP / GIF 立绘图片' }
      const raw = String(body?.data || '')
      const b64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw
      const buf = Buffer.from(b64, 'base64')
      if (!buf.length || buf.length > 2 * 1024 * 1024) {
        return { ok: false, why: '图片大小需在 2MB 以内' }
      }
      for (const other of ['png', 'jpg', 'webp', 'gif']) {
        await unlink(join(paths(root).root, `custom-avatar.${other}`)).catch(() => {})
      }
      await writeFile(join(paths(root).root, `custom-avatar.${ext}`), buf)
      return { ok: true, customAvatar: { present: true, at: Date.now() } }
    },

    'POST /avatar/reset': async () => {
      for (const other of ['png', 'jpg', 'webp', 'gif']) {
        await unlink(join(paths(root).root, `custom-avatar.${other}`)).catch(() => {})
      }
      return { ok: true, customAvatar: { present: false, at: 0 } }
    },

    'GET /bridge/token': async () => {
      const b = await ensureBridge(root)
      return { ok: true, token: b.token }
    },

    'POST /bridge/rotate': async () => {
      const b = await rotateBridgeToken(root)
      const bp = getBridgePort?.() || b.port || 19527
      await buildChromeExtension({
        root,
        origins: [`http://127.0.0.1:${bp}`],
        token: b.token,
      }).catch(() => {})
      return { ok: true, token: b.token }
    },

    'GET /bridge/ping': async ({ req, u }) => {
      const bridge = await readBridge(root)
      if (!validBridgeToken(bridge, tokenOf(req, u))) {
        return { ok: false, why: '桥接 Token 校验未通过' }
      }
      return {
        ok: true,
        fishName: getConfig()?.fishName || '灵魂大肥鱼',
        totalItems: vault.countStats().total,
      }
    },

    'POST /bridge/build-extension': async ({ req, body }) => {
      const bridge = await ensureBridge(root)
      const hostHeader = String(req?.headers?.host || '').replace(/[^a-zA-Z0-9.:-]/g, '')
      const bp = getBridgePort?.() || bridge.port || 19527
      const origins = [
        `http://127.0.0.1:${bp}`,
        hostHeader ? `http://${hostHeader}` : '',
      ].filter(Boolean)
      const out = await buildChromeExtension({ root, origins, token: bridge.token })
      if (body?.openExplorer) {
        try {
          if (process.platform === 'win32') {
            spawn('explorer.exe', [out.dir], { detached: true, stdio: 'ignore' }).unref()
          } else if (process.platform === 'darwin') {
            spawn('open', [out.dir], { detached: true, stdio: 'ignore' }).unref()
          } else {
            spawn('xdg-open', [out.dir], { detached: true, stdio: 'ignore' }).unref()
          }
        } catch { /* ignore */ }
      }
      return { ...out, bridgePort: bp }
    },

    'POST /bridge/ingest': async ({ req, u, body }) => {
      const bridge = await readBridge(root)
      if (!validBridgeToken(bridge, tokenOf(req, u))) {
        return { ok: false, why: '桥接 Token 校验未通过' }
      }
      const cfg = getConfig()
      const res = ingestFromBridge(vault, body ?? {}, { excludedKeywords: cfg.excludedKeywords })
      if (res.ok && res.inserted > 0) {
        await refreshPersona()
        await pushAutoMoment().catch(() => {})
        await appendJsonl(paths(root).notes, {
          at: new Date().toISOString(),
          mood: 'happy',
          thought: `刚从浏览器已登录网页自动同步了 ${res.inserted} 条新收藏！`,
        }).catch(() => {})
      }
      return res
    },
  }

  async function handle(req, res) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'content-type, x-sf-token',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
      })
      return res.end()
    }

    try {
      const u = new URL(req.url ?? '/', 'http://127.0.0.1')
      const path = u.pathname.startsWith(HTTP_PREFIX)
        ? u.pathname.slice(HTTP_PREFIX.length) || '/'
        : u.pathname

      if (req.method === 'GET' && path.startsWith('/assets/')) {
        const fname = path.slice('/assets/'.length)
        const allowed = new Set(['whale-girl-idle.png', 'whale-girl-eat.png', 'whale-girl-dizzy.png'])
        if (!allowed.has(fname)) return sendJson(res, 404, { ok: false, why: 'asset not found' })
        const file = join(assetsDir, fname)
        if (!existsSync(file)) return sendJson(res, 404, { ok: false, why: 'asset missing' })
        const buf = await readFile(file)
        res.writeHead(200, {
          'content-type': 'image/png',
          'cache-control': 'public, max-age=3600',
          'content-length': buf.length,
        })
        return res.end(buf)
      }

      if (req.method === 'GET' && path === '/avatar') {
        const av = findCustomAvatar()
        if (!av) return sendJson(res, 404, { ok: false, why: 'no custom avatar' })
        const buf = await readFile(av.file)
        res.writeHead(200, {
          'content-type': av.mime,
          'cache-control': 'no-store',
          'content-length': buf.length,
        })
        return res.end(buf)
      }

      if (req.method === 'GET' && path === '/bridge/soul-fish.user.js') {
        const file = fileURLToPath(new URL('../bridge/soul-fish.user.js', import.meta.url))
        const rawScript = await readFile(file, 'utf8')
        const bridge = await ensureBridge(root)
        const hostHeader = String(req.headers.host || '127.0.0.1:19527').replace(/[^a-zA-Z0-9.:-]/g, '')
        const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'
        const prefilledOrigin = `${proto}://${hostHeader}`
        const bp = getBridgePort?.() || bridge.port || 19527
        const fixedOrigin = `http://127.0.0.1:${bp}`
        const text = rawScript
          .replace('__SOULFISH_PREFILLED_ORIGIN__', prefilledOrigin)
          .replace('__SOULFISH_FIXED_BRIDGE_ORIGIN__', fixedOrigin)
          .replace('__SOULFISH_PREFILLED_TOKEN__', bridge.token || '')
        res.writeHead(200, {
          'content-type': 'text/javascript; charset=utf-8',
          'cache-control': 'no-store',
          'content-length': Buffer.byteLength(text),
        })
        return res.end(text)
      }

      const key = `${req.method} ${path}`
      const fn = routes[key] ?? routes[`${req.method} ${path.replace(/\/$/, '')}`]
      if (!fn) return sendJson(res, 404, { ok: false, why: `未找到接口：${key}` })

      const body = req.method === 'POST' ? await readBody(req) : {}
      const out = await fn({ req, res, u, body })
      return sendJson(res, 200, out)
    } catch (err) {
      log?.(`HTTP 异常：${String(err?.message ?? err).slice(0, 200)}`)
      try {
        return sendJson(res, 500, { ok: false, why: String(err?.message ?? err).slice(0, 200) })
      } catch { /* ignore */ }
    }
  }

  let dispose = null
  try {
    const d = webServer.register({ kind: 'prefix', path: HTTP_PREFIX, handler: handle })
    dispose = typeof d === 'function' ? d : () => d?.dispose?.()
  } catch (err) {
    log?.(`HTTP 路由注册失败：${String(err?.message ?? err).slice(0, 160)}`)
    return { dispose() {}, ok: false, handle }
  }

  return { dispose: () => { try { dispose?.() } catch { /* ignore */ } }, ok: true, handle }
}
