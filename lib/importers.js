/**
 * importers.js —— 多平台收藏夹解析器与合规低频连接器
 *
 * 支持：
 *   1. 浏览器书签 HTML（Chrome / Edge / Safari / Firefox Netscape 格式，保留文件夹层级与时间戳）
 *   2. 知乎 / 小红书 / B站 / 抖音 / 快手 / YouTube / Spotify / TikTok 官方导出包或社区导出 JSON
 *   3. 通用 CSV / TSV / Markdown 链接列表 / 纯文本
 *   4. B站公开（或带只读 SESSDATA）收藏夹分页拉取（带限速与随机抖动）
 *   5. GitHub Stars 官方公开 API 拉取
 *   6. 内置跨平台真实感体验样本包（一键验证大肥鱼从鱼苗进化到混血完全体）
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { normalizePlatform } from './taxonomy.js'
import { stripSensitiveUrlParams } from './util.js'

function decodeHtmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
}

function parseTimestamp(val) {
  if (!val) return Date.now()
  if (typeof val === 'number') {
    return val < 1e11 ? val * 1000 : val
  }
  const s = String(val).trim()
  if (/^\d{10}$/.test(s)) return Number(s) * 1000
  if (/^\d{13}$/.test(s)) return Number(s)
  const parsed = Date.parse(s)
  return Number.isFinite(parsed) ? parsed : Date.now()
}

/* ============================================================
 * 1. Netscape 浏览器书签 HTML 解析器
 * ============================================================ */

export function parseBookmarksHtml(html = '') {
  const items = []
  const folderStack = []
  const lines = String(html).split(/\r?\n/)

  for (const line of lines) {
    const h3 = line.match(/<H3[^>]*>([\s\S]*?)<\/H3>/i)
    if (h3) {
      folderStack.push(decodeHtmlEntities(h3[1].replace(/<[^>]+>/g, '')).trim())
      continue
    }
    if (/<\/DL>/i.test(line) && folderStack.length > 0) {
      folderStack.pop()
    }
    const a = line.match(/<A\s+([^>]+)>([\s\S]*?)<\/A>/i)
    if (a) {
      const attrs = a[1]
      const title = decodeHtmlEntities(a[2].replace(/<[^>]+>/g, '')).trim()
      const hrefMatch = attrs.match(/HREF\s*=\s*"([^"]+)"/i)
      const dateMatch = attrs.match(/ADD_DATE\s*=\s*"?(\d+)"?/i)
      const tagsMatch = attrs.match(/TAGS\s*=\s*"([^"]+)"/i)
      const url = stripSensitiveUrlParams(hrefMatch ? decodeHtmlEntities(hrefMatch[1]) : '')
      if (!title || /^javascript:/i.test(url) || /^place:/i.test(url)) continue
      const folder = folderStack.filter(Boolean).slice(-2).join('/')
      const platform = normalizePlatform('', url)
      const tags = tagsMatch ? tagsMatch[1].split(',').map((t) => t.trim()).filter(Boolean) : []
      if (folder) tags.push(folder.split('/').pop())
      items.push({
        platform: platform === 'bookmark' ? 'bookmark' : platform,
        title,
        url,
        folder,
        tags,
        savedAt: dateMatch ? parseTimestamp(Number(dateMatch[1])) : Date.now(),
      })
    }
  }
  return items
}

/* ============================================================
 * 2. 多平台 JSON 智能识别解析器（知乎/小红书/B站/抖音/快手/YouTube/Spotify/TikTok）
 * ============================================================ */

export function parseMultiPlatformJson(rawJson, platformHint = '') {
  const data = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson
  const items = []

  // Spotify StreamingHistory / Library
  if (Array.isArray(data) && data[0] && (data[0].artistName || data[0].master_metadata_track_name)) {
    for (const row of data) {
      const track = row.trackName || row.master_metadata_track_name
      const artist = row.artistName || row.master_metadata_album_artist_name || ''
      if (!track) continue
      items.push({
        platform: 'spotify',
        itemType: 'track',
        title: `${track}${artist ? ` - ${artist}` : ''}`,
        author: artist,
        tags: ['音乐', artist].filter(Boolean),
        savedAt: parseTimestamp(row.endTime || row.ts),
      })
    }
    return items
  }

  // TikTok / 抖音 / 快手 官方隐私数据导出格式（如 Favorite Videos / Like List）
  const favVideoList =
    data?.Activity?.['Favorite Videos']?.FavoriteVideoList ||
    data?.Activity?.['Like List']?.ItemFavoriteList ||
    data?.FavoriteVideoList ||
    data?.aweme_list ||
    data?.feeds
  if (Array.isArray(favVideoList)) {
    for (const v of favVideoList) {
      const url = v.Link || v.VideoLink || v.share_url || ''
      const plat = normalizePlatform(platformHint || (url.includes('tiktok') ? 'twitter' : 'douyin'), url)
      const title = v.desc || v.title || v.caption || (url ? `短视频收藏 (${url.slice(-14)})` : '')
      if (!title) continue
      items.push({
        platform: plat === 'bookmark' ? (platformHint || 'douyin') : plat,
        itemType: 'video',
        title,
        author: v.author?.nickname || v.author_name || '',
        url,
        tags: Array.isArray(v.text_extra) ? v.text_extra.map((x) => x.hashtag_name).filter(Boolean) : [],
        savedAt: parseTimestamp(v.Date || v.create_time),
      })
    }
    return items
  }

  // B站收藏夹导出格式（data.medias 或 medias 或 vlist）
  const biliMedias = data?.data?.medias || data?.medias || data?.data?.list?.vlist
  if (Array.isArray(biliMedias)) {
    for (const m of biliMedias) {
      if (!m?.title || m.title === '已失效视频') continue
      const bvid = m.bvid || m.bv_id || ''
      items.push({
        platform: 'bilibili',
        externalId: bvid || String(m.id || ''),
        itemType: 'video',
        title: m.title,
        author: m.upper?.name || m.author || '',
        summary: m.intro || m.description || '',
        url: bvid ? `https://www.bilibili.com/video/${bvid}` : (m.link || ''),
        savedAt: parseTimestamp(m.fav_time || m.ctime || m.pubtime),
      })
    }
    return items
  }

  // 小红书导出格式（notes / note_list / items 含 note_card 或 display_title）
  const xhsList = data?.notes || data?.note_list || data?.data?.notes || (Array.isArray(data) ? data : null)
  if (Array.isArray(xhsList) && xhsList[0] && (xhsList[0].display_title || xhsList[0].note_card || xhsList[0].note_id || xhsList[0].xhs_id)) {
    for (const n of xhsList) {
      const card = n.note_card || n
      const title = card.display_title || card.title || card.desc || ''
      if (!title) continue
      const nid = n.note_id || n.id || ''
      const tags = Array.isArray(card.tag_list) ? card.tag_list.map((t) => t.name || t).filter(Boolean) : (card.tags || [])
      items.push({
        platform: 'xiaohongshu',
        externalId: String(nid),
        itemType: 'note',
        title,
        author: card.user?.nickname || card.nickname || card.author || '',
        summary: card.desc || card.content || '',
        url: n.url || (nid ? `https://www.xiaohongshu.com/explore/${nid}` : ''),
        tags,
        savedAt: parseTimestamp(card.time || n.saved_at || n.create_time),
      })
    }
    return items
  }

  // 知乎收藏夹导出格式（data 数组含 content/question/excerpt）
  const zhList = Array.isArray(data?.data) ? data.data : null
  if (zhList && zhList[0] && (zhList[0].content?.question || zhList[0].question || zhList[0].excerpt !== undefined)) {
    for (const z of zhList) {
      const target = z.content || z
      const title = target.question?.title || target.title || ''
      if (!title) continue
      items.push({
        platform: 'zhihu',
        externalId: String(target.id || ''),
        itemType: 'article',
        title,
        author: target.author?.name || '',
        summary: String(target.excerpt || target.content || '').replace(/<[^>]+>/g, '').slice(0, 500),
        url: target.url || '',
        savedAt: parseTimestamp(z.created_time || target.updated_time || target.created),
      })
    }
    return items
  }

  // 通用 JSON 数组（包括 YouTube Google Takeout、自定义导出、SoulFish 备份）
  const arr = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : [])
  for (const row of arr) {
    if (!row || typeof row !== 'object') continue
    let title = String(row.title || row.name || row.headline || row.desc || row.text || '').trim()
    if (row.titleUrl && title.startsWith('Watched ')) title = title.slice(8).trim()
    if (!title) continue
    const url = String(row.url || row.link || row.href || row.titleUrl || '').trim()
    const plat = normalizePlatform(row.platform || platformHint, url)
    const tags = Array.isArray(row.tags)
      ? row.tags
      : (typeof row.tags === 'string' ? row.tags.split(/[,，;；\s]+/).filter(Boolean) : [])
    items.push({
      platform: plat,
      externalId: String(row.externalId || row.id || ''),
      title,
      author: String(row.author || row.creator || row.subtitles?.[0]?.name || ''),
      summary: String(row.summary || row.description || row.excerpt || row.note || ''),
      url,
      folder: String(row.folder || row.collection || row.category || ''),
      tags,
      savedAt: parseTimestamp(row.savedAt || row.time || row.created_at || row.date || row.timestamp),
    })
  }
  return items
}

/* ============================================================
 * 3. CSV / Markdown / 纯文本多格式解析器
 * ============================================================ */

function splitCsvLine(line, sep = ',') {
  const cols = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++ } else { inQuotes = !inQuotes }
    } else if (ch === sep && !inQuotes) {
      cols.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  cols.push(cur.trim())
  return cols
}

export function parseCsvOrText(text = '', platformHint = '') {
  const raw = String(text ?? '').replace(/^\uFEFF/, '').trim()
  if (!raw) return []
  const lines = raw.split(/\r?\n/).filter((l) => l.trim())
  if (!lines.length) return []

  // 检测 CSV / TSV 表头
  const firstLine = lines[0]
  const sep = firstLine.includes('\t') ? '\t' : ','
  const headerCols = splitCsvLine(firstLine, sep).map((h) => h.toLowerCase())
  const hasHeader = headerCols.length >= 2 && headerCols.some((h) =>
    /^(title|标题|笔记标题|视频标题|名称|name|desc|内容|url|链接|link)$/.test(h),
  )

  if (hasHeader) {
    const idxOf = (regex) => headerCols.findIndex((h) => regex.test(h))
    const iTitle = idxOf(/^(title|标题|笔记标题|视频标题|名称|name|desc|描述)$/)
    const iUrl = idxOf(/^(url|链接|link|href|地址)$/)
    const iPlat = idxOf(/^(platform|平台|来源|source)$/)
    const iSummary = idxOf(/^(summary|摘要|内容|正文|简介|description|excerpt|note)$/)
    const iAuthor = idxOf(/^(author|作者|up主|博主|creator|nickname)$/)
    const iTags = idxOf(/^(tags|标签|话题|分类)$/)
    const iFolder = idxOf(/^(folder|收藏夹|目录|collection)$/)
    const iTime = idxOf(/^(time|date|saved_at|收藏时间|时间|created_at)$/)

    const out = []
    for (let r = 1; r < lines.length; r++) {
      const cols = splitCsvLine(lines[r], sep)
      const title = (iTitle >= 0 ? cols[iTitle] : cols[0]) || ''
      if (!title) continue
      const url = iUrl >= 0 ? (cols[iUrl] || '') : ''
      const plat = normalizePlatform((iPlat >= 0 ? cols[iPlat] : '') || platformHint, url)
      const tags = iTags >= 0 && cols[iTags] ? cols[iTags].split(/[,，;；#\s]+/).filter(Boolean) : []
      out.push({
        platform: plat,
        title,
        url,
        author: iAuthor >= 0 ? (cols[iAuthor] || '') : '',
        summary: iSummary >= 0 ? (cols[iSummary] || '') : '',
        folder: iFolder >= 0 ? (cols[iFolder] || '') : '',
        tags,
        savedAt: iTime >= 0 && cols[iTime] ? parseTimestamp(cols[iTime]) : Date.now(),
      })
    }
    return out
  }

  // Markdown `- [标题](链接)` 或每行一条文本/链接
  const items = []
  for (const line of lines) {
    const clean = line.trim().replace(/^[-*•\d.)]+\s*/, '')
    if (!clean) continue
    const md = clean.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)(?:\s*[-—:：]\s*(.*))?$/)
    if (md) {
      const url = md[2].trim()
      items.push({
        platform: normalizePlatform(platformHint, url),
        title: md[1].trim(),
        url,
        summary: (md[3] || '').trim(),
        savedAt: Date.now(),
      })
      continue
    }
    // 手机 App 分享口令格式（如小红书/抖音/B站/快手复制链接文案：「7.25 复制打开抖音... 标题 https://v.douyin.com/xxx/」）
    const urlMatch = clean.match(/https?:\/\/[^\s]+/)
    const url = urlMatch ? urlMatch[0] : ''
    const titlePart = clean
      .replace(/https?:\/\/[^\s]+/g, '')
      .replace(/^\d+\.\d+\s*[a-zA-Z@:/]+\s*/, '')
      .replace(/复制打开(抖音|小红书|快手).*?[:：]?/, '')
      .trim()
    const finalTitle = titlePart || url
    if (!finalTitle) continue
    items.push({
      platform: normalizePlatform(platformHint, url),
      title: finalTitle.slice(0, 240),
      url,
      savedAt: Date.now(),
    })
  }
  return items
}

/**
 * 统一入口：根据文件内容或后缀自动识别 HTML / JSON / CSV / Markdown / 分享口令
 */
export function parseImportPayload({ content = '', filename = '', platformHint = '' } = {}) {
  const str = String(content ?? '').trim()
  if (!str) return { ok: false, why: '导入内容是空的', items: [] }

  const lowerName = String(filename ?? '').toLowerCase()
  try {
    if (lowerName.endsWith('.html') || lowerName.endsWith('.htm') || /<!DOCTYPE NETSCAPE-Bookmark-file/i.test(str) || /<DL><p>/i.test(str)) {
      const items = parseBookmarksHtml(str)
      return { ok: true, format: 'bookmarks_html', items }
    }
    if (lowerName.endsWith('.json') || str.startsWith('{') || str.startsWith('[')) {
      const items = parseMultiPlatformJson(str, platformHint)
      return { ok: true, format: 'json', items }
    }
    const items = parseCsvOrText(str, platformHint)
    return { ok: true, format: 'csv_or_text', items }
  } catch (err) {
    return { ok: false, why: `解析失败：${String(err?.message ?? err).slice(0, 140)}`, items: [] }
  }
}

/* ============================================================
 * 4. B站收藏夹低频礼貌拉取器（支持公开收藏夹 fid / URL，可选只读 cookie）
 * ============================================================ */

export function extractBiliMediaId(input = '') {
  const s = String(input ?? '').trim()
  if (/^\d+$/.test(s)) return s
  const m = s.match(/[?&](?:fid|media_id)=(\d+)/i) || s.match(/ml(\d+)/i)
  return m ? m[1] : ''
}

export async function fetchBilibiliFavlist({ mediaIdOrUrl, cookie = '', maxPages = 4, fetchImpl = fetch } = {}) {
  const mediaId = extractBiliMediaId(mediaIdOrUrl)
  if (!mediaId) return { ok: false, why: '没认出 B 站收藏夹 ID（请填纯数字 fid 或带 fid=xxx 的收藏夹链接）', items: [] }

  const items = []
  let folderTitle = 'B站收藏夹'
  const headers = {
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    referer: 'https://www.bilibili.com/',
  }
  if (cookie) headers.cookie = cookie

  const pages = Math.max(1, Math.min(8, Number(maxPages) || 4))
  for (let pn = 1; pn <= pages; pn++) {
    if (pn > 1) {
      // 礼貌限速 + 随机抖动（750~1250ms），绝不毫秒级刷接口
      await new Promise((r) => setTimeout(r, 750 + Math.floor(Math.random() * 500)))
    }
    const apiUrl = `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${encodeURIComponent(mediaId)}&pn=${pn}&ps=20&platform=web`
    const res = await fetchImpl(apiUrl, { headers })
    if (!res.ok) return { ok: false, why: `B站接口返回 HTTP ${res.status}`, items }
    const body = await res.json()
    if (body?.code !== 0) {
      return {
        ok: false,
        why: body?.code === -403 || body?.code === -400
          ? '该收藏夹是私密的（可在 B 站设为公开后免登录拉取，或在设置里填入只读 SESSDATA）'
          : `B站返回 (${body?.code})：${body?.message || '拉取失败'}`,
        items,
      }
    }
    folderTitle = body?.data?.info?.title || folderTitle
    const medias = body?.data?.medias || []
    for (const m of medias) {
      if (!m?.title || m.title === '已失效视频') continue
      items.push({
        platform: 'bilibili',
        externalId: m.bvid || String(m.id || ''),
        itemType: 'video',
        title: m.title,
        author: m.upper?.name || '',
        summary: m.intro || '',
        folder: folderTitle,
        url: m.bvid ? `https://www.bilibili.com/video/${m.bvid}` : '',
        savedAt: parseTimestamp(m.fav_time || m.ctime),
      })
    }
    if (!body?.data?.has_more || medias.length < 20) break
  }
  return { ok: true, mediaId, folderTitle, items }
}

/* ============================================================
 * 5. GitHub Stars 官方公开 API 拉取器（零封号风险）
 * ============================================================ */

export async function fetchGithubStars({ username, maxPages = 2, fetchImpl = fetch } = {}) {
  const user = String(username ?? '').trim().replace(/^@/, '')
  if (!user || !/^[a-zA-Z0-9-]{1,39}$/.test(user)) {
    return { ok: false, why: '请输入合法的 GitHub 用户名', items: [] }
  }
  const items = []
  const pages = Math.max(1, Math.min(5, Number(maxPages) || 2))
  for (let page = 1; page <= pages; page++) {
    const url = `https://api.github.com/users/${encodeURIComponent(user)}/starred?per_page=50&page=${page}`
    const res = await fetchImpl(url, {
      headers: {
        accept: 'application/vnd.github.v3.star+json',
        'user-agent': 'dsh-soul-fish/1.0',
      },
    })
    if (!res.ok) return { ok: false, why: `GitHub API 返回 HTTP ${res.status}`, items }
    const rows = await res.json()
    if (!Array.isArray(rows) || !rows.length) break
    for (const entry of rows) {
      const repo = entry.repo || entry
      if (!repo?.full_name) continue
      const tags = [...(repo.topics || []), repo.language].filter(Boolean)
      items.push({
        platform: 'github',
        externalId: String(repo.id || repo.full_name),
        itemType: 'repo',
        title: `${repo.full_name}${repo.description ? ` — ${repo.description.slice(0, 90)}` : ''}`,
        author: repo.owner?.login || '',
        summary: repo.description || '',
        url: repo.html_url || `https://github.com/${repo.full_name}`,
        tags,
        savedAt: entry.starred_at ? parseTimestamp(entry.starred_at) : Date.now(),
      })
    }
    if (rows.length < 50) break
  }
  return { ok: true, username: user, items }
}

/* ============================================================
 * 6. 一键自动发现并读取本机 Chrome / Edge 浏览器书签（免导出文件，100% 本地只读）
 * ============================================================ */

function walkChromiumBookmarkNode(node, folderStack, out, browserLabel) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'url' && node.url && node.name) {
    const url = stripSensitiveUrlParams(String(node.url))
    if (/^https?:\/\//i.test(url)) {
      // Chromium 时间戳为自 1601-01-01 起的微秒数
      let savedAt = Date.now()
      const rawDate = Number(node.date_added || 0)
      if (rawDate > 1e15) {
        const ms = Math.round(rawDate / 1000 - 11644473600000)
        if (ms > 946684800000 && ms < Date.now() + 86400000) savedAt = ms
      }
      const folder = folderStack.filter(Boolean).slice(-2).join('/')
      const plat = normalizePlatform('', url)
      out.push({
        platform: plat,
        title: String(node.name).trim(),
        url,
        folder: folder || browserLabel,
        tags: folder ? [folder.split('/').pop(), browserLabel] : [browserLabel],
        savedAt,
      })
    }
    return
  }
  const nextStack = node.name && !['书签栏', 'Bookmarks bar', '其他书签', 'Other bookmarks', '移动设备书签', 'Favorites bar'].includes(node.name)
    ? [...folderStack, String(node.name).trim()]
    : folderStack
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      walkChromiumBookmarkNode(child, nextStack, out, browserLabel)
    }
  }
}

export function defaultLocalBrowserBookmarkPaths() {
  const home = homedir()
  const localApp = process.env.LOCALAPPDATA || join(home, 'AppData', 'Local')
  const candidates = []
  const profiles = ['Default', 'Profile 1', 'Profile 2']

  if (process.platform === 'win32') {
    for (const p of profiles) {
      candidates.push({ browser: 'Chrome', path: join(localApp, 'Google', 'Chrome', 'User Data', p, 'Bookmarks') })
      candidates.push({ browser: 'Edge', path: join(localApp, 'Microsoft', 'Edge', 'User Data', p, 'Bookmarks') })
    }
  } else if (process.platform === 'darwin') {
    for (const p of profiles) {
      candidates.push({ browser: 'Chrome', path: join(home, 'Library', 'Application Support', 'Google', 'Chrome', p, 'Bookmarks') })
      candidates.push({ browser: 'Edge', path: join(home, 'Library', 'Application Support', 'Microsoft Edge', p, 'Bookmarks') })
    }
  } else {
    for (const p of profiles) {
      candidates.push({ browser: 'Chrome', path: join(home, '.config', 'google-chrome', p, 'Bookmarks') })
      candidates.push({ browser: 'Edge', path: join(home, '.config', 'microsoft-edge', p, 'Bookmarks') })
    }
  }
  return candidates
}

export async function readLocalBrowserBookmarks({ customPaths = null, maxItems = 1500 } = {}) {
  const targets = Array.isArray(customPaths) ? customPaths : defaultLocalBrowserBookmarkPaths()
  const items = []
  const browsersFound = []

  for (const t of targets) {
    if (!t?.path || !existsSync(t.path)) continue
    try {
      const raw = await readFile(t.path, 'utf8')
      const json = JSON.parse(raw)
      const roots = json?.roots || {}
      const before = items.length
      walkChromiumBookmarkNode(roots.bookmark_bar, [], items, t.browser || 'Browser')
      walkChromiumBookmarkNode(roots.other, [], items, t.browser || 'Browser')
      walkChromiumBookmarkNode(roots.synced, [], items, t.browser || 'Browser')
      if (items.length > before) {
        browsersFound.push(`${t.browser}(${items.length - before})`)
      }
    } catch {
      // 单个损坏或无权限跳过
    }
  }

  if (!items.length) {
    return { ok: false, why: '未在本机默认目录扫到 Chrome 或 Edge 书签，您可直接导出书签 HTML 拖进鱼缸', items: [], browsersFound: [] }
  }
  return {
    ok: true,
    browsersFound,
    items: items.slice(0, maxItems),
  }
}

/* ============================================================
 * 7. 内置真实感跨平台体验样本包（覆盖知乎/小红书/B站/抖音/快手/GitHub/YouTube/书签）
 * ============================================================ */

export function buildDemoSamplePack() {
  const day = 86_400_000
  const now = Date.now()
  // 构造几个凌晨 01:30 CST (17:30 UTC) 与白天 14:00 CST (06:00 UTC) 的时间戳，真实还原白天囤干货、半夜刷宵夜的反差
  const baseDayUtc = Math.floor(now / day) * day
  const daytime = (daysAgo) => baseDayUtc - daysAgo * day + 6 * 3600_000   // 14:00 北京时间
  const midnight = (daysAgo) => baseDayUtc - daysAgo * day + 17.5 * 3600_000 // 01:30 北京时间

  return [
    { platform: 'bilibili', title: '【硬核实战】从零手写 AI Agent 记忆架构与 MCP 协议全解析（3小时完整版）', author: '极客架构师', summary: '深入拆解大模型长期记忆、SQLite 向量索引与插件系统设计教程', tags: ['AI', 'MCP', '架构', '教程'], url: 'https://www.bilibili.com/video/BV1demoAgent1', savedAt: daytime(45) },
    { platform: 'bilibili', title: 'Rust + Tauri 2 桌面应用开发入门到精通路线图', author: '野生全栈君', summary: '超低内存跨平台桌面软件实战课程', tags: ['Rust', 'Tauri', '独立开发', '实战'], url: 'https://www.bilibili.com/video/BV1demoTauri2', savedAt: daytime(38) },
    { platform: 'bilibili', title: '凌晨两点半！成都街头爆辣蹄花汤配红油抄手，一口下去灵魂升天', author: '深夜探店王', summary: '宵夜吃播探店，肥而不腻入口即化', tags: ['美食', '探店', '宵夜', '吃播'], url: 'https://www.bilibili.com/video/BV1demoFood03', savedAt: midnight(12) },
    { platform: 'bilibili', title: '【鬼畜名场面】当代打工人周一早八精神状态实录哈哈哈哈', author: '抽象大师', summary: '沙雕搞笑整活合集，过于真实', tags: ['搞笑', '鬼畜', '摸鱼'], url: 'https://www.bilibili.com/video/BV1demoMeme04', savedAt: midnight(5) },
    { platform: 'zhihu', title: '独立开发者如何通过 Micro-SaaS 出海赚到第一个 5000 美元 MRR？', author: '出海老船长', summary: '拆解 Paddle 收款、税务合规、Reddit 痛点挖掘与定价策略复盘', tags: ['独立开发', '出海', 'SaaS', '副业'], url: 'https://www.zhihu.com/question/10001/answer/1', savedAt: daytime(52) },
    { platform: 'zhihu', title: '有哪些让你相见恨晚的 Python 自动化测试与代码质量效能工具？', author: '测试开发笔记', summary: 'pytest、流量回放与 CI Flaky Test 治理实战指南', tags: ['Python', '自动化测试', '开源'], url: 'https://www.zhihu.com/question/10002/answer/2', savedAt: daytime(31) },
    { platform: 'zhihu', title: '有哪些看似离谱但真实发生过的互联网草台班子奇闻？', author: '匿名吃瓜人', summary: '神回复吐槽合集，笑到睡不着', tags: ['吃瓜', '吐槽', '奇闻'], url: 'https://www.zhihu.com/question/10003/answer/3', savedAt: midnight(9) },
    { platform: 'xiaohongshu', title: '空气炸锅 10 分钟懒人蒜香黄油烤排骨菜谱！零失败巨香', author: '厨房小当家', summary: '腌料配方与火候做法清单，下班回家快手菜', tags: ['菜谱', '空气炸锅', '美食', '做饭'], url: 'https://www.xiaohongshu.com/explore/xhsdemo01', savedAt: midnight(18) },
    { platform: 'xiaohongshu', title: '东京镰仓 5 天 4 晚不走回头路自由行攻略（附拉面探店地图）', author: '旅行收集癖', summary: '机票签证酒店与小众打卡路线行程表', tags: ['旅游', '旅行', '攻略', '探店'], url: 'https://www.xiaohongshu.com/explore/xhsdemo02', savedAt: daytime(27) },
    { platform: 'xiaohongshu', title: '30平米出租屋极简桌面改造与绿植鱼缸氛围感布置', author: '森系生活家', summary: '低成本家居收纳断舍离与治愈系工位', tags: ['家居', '极简', '鱼缸', '治愈'], url: 'https://www.xiaohongshu.com/explore/xhsdemo03', savedAt: daytime(15) },
    { platform: 'xiaohongshu', title: '每天 15 分钟办公室肩颈体态拉伸训练计划（亲测告别斜方肌）', author: '体态教练安安', summary: '久坐程序员必练拉伸教程指南', tags: ['健身', '拉伸', '训练', '自律'], url: 'https://www.xiaohongshu.com/explore/xhsdemo04', savedAt: daytime(60) },
    { platform: 'douyin', title: '一口气看完《小丑牌 Balatro》单人开发者如何靠数值构筑狂卖500万份', author: '游戏葡萄君', summary: 'Steam 独立游戏设计拆解与发行解说', tags: ['独立游戏', 'Steam', '游戏'], url: 'https://www.douyin.com/video/dydemo01', savedAt: midnight(14) },
    { platform: 'douyin', title: '救命！这只橘猫为了偷吃小鱼干居然学会了开抽屉', author: '喵星人日报', summary: '治愈猫咪搞笑日常', tags: ['猫咪', '宠物', '搞笑', '治愈'], url: 'https://www.douyin.com/video/dydemo02', savedAt: midnight(3) },
    { platform: 'kuaishou', title: '东北夜市18块钱自助盒饭30个硬菜随便炫！锅包肉管够', author: '干饭老铁', summary: '街头人间烟火美食探店', tags: ['美食', '探店', '下饭'], url: 'https://www.kuaishou.com/short-video/ksdemo01', savedAt: midnight(7) },
    { platform: 'github', title: 'deepseek-ai/deepseek-harness — Everything-is-a-plugin AI Agent Harness on Cordis', author: 'deepseek-ai', summary: 'Modular open-source AI agent runtime and plugin ecosystem', tags: ['ai', 'agent', 'typescript', 'plugin'], url: 'https://github.com/deepseek-ai/deepseek-harness', savedAt: daytime(6) },
    { platform: 'github', title: 'godotengine/godot — Multi-platform 2D and 3D game engine', author: 'godotengine', summary: 'Lightweight open source indie game engine', tags: ['gamedev', 'indie game', 'godot'], url: 'https://github.com/godotengine/godot', savedAt: daytime(21) },
    { platform: 'youtube', title: 'How To Market A Steam Indie Game Without Spending $0 on Ads (Chris Zukowski)', author: 'How To Market A Game', summary: 'Steam wishlist funnel, genre selection, and Next Fest guide', tags: ['steam', 'gamedev', 'marketing', 'tutorial'], url: 'https://www.youtube.com/watch?v=ytdemo01', savedAt: daytime(19) },
    { platform: 'youtube', title: '3 Hours Cozy Rainy Night Lofi Hip Hop Mix — Focus & Study Beats', author: 'Cozy Lofi Girl', summary: 'Chill background music playlist for coding and reading', tags: ['lofi', 'music', 'cozy', 'sleep'], url: 'https://www.youtube.com/watch?v=ytdemo02', savedAt: midnight(2) },
    { platform: 'bookmark', title: 'ETF 动量轮动量化回测避坑指南：过拟合、滑点与风险归因实战', author: 'QuantBlog', summary: '量化交易策略回测与资产配置框架笔记', folder: '搞钱理财', tags: ['量化', 'ETF', '投资', '理财'], url: 'https://example.com/quant-etf-guide', savedAt: daytime(42) },
    { platform: 'bookmark', title: '2026 年度必读的 10 本认知心理学与商业哲学书单', author: '读书周刊', summary: '深度阅读书单推荐与笔记框架', folder: '待读书单', tags: ['书单', '心理学', '哲学', '读书'], url: 'https://example.com/books-2026', savedAt: daytime(75) },
  ]
}
