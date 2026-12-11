/**
 * store.js —— 本地优先数据存储层（SQLite + FTS5 全文检索 + 0600 凭据隔离 + 原子文件写）
 *
 * 默认目录：~/.soul-fish（支持 DSH_SOUL_FISH_HOME 环境变量或参数覆盖，方便单测完全隔离）
 * 严格遵守安全红线：
 *   - 任何 API Key / Cookie / 桥 Token 只进 0600 权限独立文件，绝不写入 SQLite、Markdown 或日志。
 */

import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { mkdir, readFile, writeFile, rename, chmod, appendFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { contentFingerprint, shortId, stripSensitiveUrlParams } from './util.js'

export function rootDir() {
  return process.env.DSH_SOUL_FISH_HOME || join(homedir(), '.soul-fish')
}

export function paths(root = rootDir()) {
  return {
    root,
    db: join(root, 'soulfish.sqlite'),
    config: join(root, 'config.json'),
    secrets: join(root, 'secrets.json'),
    bridge: join(root, 'bridge.json'),
    home: join(root, 'home.json'),
    notes: join(root, 'notes.jsonl'),
    fish: join(root, 'fish'),
    logs: join(root, 'logs'),
    exports: join(root, 'exports'),
  }
}

export async function ensureDirs(root = rootDir()) {
  const p = paths(root)
  await Promise.all([
    mkdir(p.root, { recursive: true }),
    mkdir(p.fish, { recursive: true }),
    mkdir(p.logs, { recursive: true }),
    mkdir(p.exports, { recursive: true }),
  ])
  return p
}

export function ensureDirsSync(root = rootDir()) {
  const p = paths(root)
  mkdirSync(p.root, { recursive: true })
  mkdirSync(p.fish, { recursive: true })
  mkdirSync(p.logs, { recursive: true })
  mkdirSync(p.exports, { recursive: true })
  return p
}

export async function writeAtomic(filePath, content, { mode } = {}) {
  await mkdir(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp.${process.pid}.${Date.now()}`
  await writeFile(tmp, content, 'utf8')
  if (mode) {
    await chmod(tmp, mode).catch(() => {})
  }
  let lastErr = null
  for (let i = 0; i < 4; i++) {
    try {
      await rename(tmp, filePath)
      if (mode) await chmod(filePath, mode).catch(() => {})
      return
    } catch (err) {
      lastErr = err
      await new Promise((r) => setTimeout(r, 25 * (i + 1)))
    }
  }
  throw lastErr
}

export async function readJson(filePath, fallback = null) {
  try {
    const raw = await readFile(filePath, 'utf8')
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

export async function writeJson(filePath, data, opts = {}) {
  await writeAtomic(filePath, JSON.stringify(data, null, 2) + '\n', opts)
}

export async function appendJsonl(filePath, obj) {
  await mkdir(dirname(filePath), { recursive: true })
  await appendFile(filePath, JSON.stringify(obj) + '\n', 'utf8')
}

export async function readJsonl(filePath, { limit = 100 } = {}) {
  try {
    const raw = await readFile(filePath, 'utf8')
    const lines = raw.split('\n').filter((l) => l.trim())
    const out = []
    for (const line of lines.slice(-limit)) {
      try { out.push(JSON.parse(line)) } catch { /* 坏行跳过 */ }
    }
    return out
  } catch {
    return []
  }
}

/* ============================================================
 * SQLite + FTS5 核心知识库与画像数据库
 * ============================================================ */

const dbCache = new Map()

export function openVault(root = rootDir()) {
  if (dbCache.has(root)) return dbCache.get(root)
  const p = ensureDirsSync(root)
  const db = new DatabaseSync(p.db)
  db.exec('PRAGMA journal_mode = WAL;')
  db.exec('PRAGMA synchronous = NORMAL;')
  db.exec('PRAGMA foreign_keys = ON;')

  db.exec(`
    CREATE TABLE IF NOT EXISTS sources (
      id TEXT PRIMARY KEY,
      platform TEXT NOT NULL,
      mode TEXT NOT NULL,
      label TEXT DEFAULT '',
      cursor TEXT DEFAULT '',
      last_synced_at INTEGER DEFAULT 0,
      status TEXT DEFAULT 'idle',
      item_count INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      platform TEXT NOT NULL,
      external_id TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      item_type TEXT NOT NULL DEFAULT 'post',
      title TEXT NOT NULL,
      author TEXT DEFAULT '',
      url TEXT DEFAULT '',
      folder TEXT DEFAULT '',
      summary TEXT DEFAULT '',
      tags_json TEXT DEFAULT '[]',
      traits_json TEXT DEFAULT '{}',
      intent_kind TEXT DEFAULT 'mixed',
      action_payload_json TEXT DEFAULT '{}',
      saved_at INTEGER NOT NULL,
      ingested_at INTEGER NOT NULL,
      revisited_count INTEGER DEFAULT 0,
      last_revisited_at INTEGER DEFAULT 0,
      cluster_id TEXT DEFAULT '',
      hidden INTEGER DEFAULT 0,
      UNIQUE(platform, content_hash)
    );

    CREATE INDEX IF NOT EXISTS idx_items_platform ON items(platform);
    CREATE INDEX IF NOT EXISTS idx_items_saved_at ON items(saved_at DESC);
    CREATE INDEX IF NOT EXISTS idx_items_revisited ON items(revisited_count, saved_at);

    CREATE TABLE IF NOT EXISTS persona_snapshots (
      id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      period_label TEXT NOT NULL,
      item_sample_count INTEGER NOT NULL,
      dimensions_json TEXT NOT NULL,
      paradox_score INTEGER NOT NULL,
      paradox_metrics_json TEXT NOT NULL,
      paradox_roast TEXT NOT NULL,
      clusters_json TEXT NOT NULL,
      timeline_json TEXT NOT NULL,
      dusty_gems_json TEXT NOT NULL,
      blindspots_json TEXT NOT NULL,
      full_report_md TEXT NOT NULL,
      share_gene_code TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS fish_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL DEFAULT '大肥鱼',
      level INTEGER NOT NULL DEFAULT 1,
      stage_label TEXT NOT NULL DEFAULT '胚胎泡泡期',
      xp INTEGER NOT NULL DEFAULT 0,
      affinity INTEGER NOT NULL DEFAULT 60,
      mood TEXT NOT NULL DEFAULT 'curious',
      mood_bubble TEXT NOT NULL DEFAULT '我肚子空空的，快把你的收藏夹喂给我尝尝！',
      primary_trait TEXT NOT NULL DEFAULT 'geek',
      secondary_trait TEXT NOT NULL DEFAULT 'cozy',
      dimensions_json TEXT NOT NULL DEFAULT '{"geek":20,"builder":15,"foodie":15,"otaku":15,"cozy":20,"chaos":15}',
      appearance_json TEXT NOT NULL DEFAULT '{}',
      persona_prompt TEXT NOT NULL DEFAULT '',
      catchphrases_json TEXT NOT NULL DEFAULT '[]',
      unlocked_items_json TEXT NOT NULL DEFAULT '[]',
      total_fed INTEGER NOT NULL DEFAULT 0,
      snacks_fed INTEGER NOT NULL DEFAULT 0,
      pets_count INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
  `)

  let hasFts = false
  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS items_fts USING fts5(
        item_id UNINDEXED,
        title,
        summary,
        tags,
        author,
        folder
      );
    `)
    hasFts = true
  } catch {
    hasFts = false
  }

  const vault = createVaultApi(db, { root, hasFts })
  dbCache.set(root, vault)
  return vault
}

export function closeVault(root = rootDir()) {
  const v = dbCache.get(root)
  if (v) {
    v.dispose?.()
    dbCache.delete(root)
  }
}

function parseJsonSafe(str, fallback) {
  if (!str) return fallback
  try { return JSON.parse(str) } catch { return fallback }
}

function hydrateItem(row) {
  if (!row) return null
  return {
    id: row.id,
    sourceId: row.source_id,
    platform: row.platform,
    externalId: row.external_id,
    contentHash: row.content_hash,
    itemType: row.item_type,
    title: row.title,
    author: row.author,
    url: row.url,
    folder: row.folder,
    summary: row.summary,
    tags: parseJsonSafe(row.tags_json, []),
    traits: parseJsonSafe(row.traits_json, {}),
    intentKind: row.intent_kind || 'mixed',
    actionPayload: parseJsonSafe(row.action_payload_json, {}),
    savedAt: row.saved_at,
    ingestedAt: row.ingested_at,
    revisitedCount: row.revisited_count,
    lastRevisitedAt: row.last_revisited_at,
    clusterId: row.cluster_id,
    hidden: Boolean(row.hidden),
  }
}

function createVaultApi(db, { root, hasFts }) {
  function ingestItems(rawItems = [], { sourceId = '', platform = 'manual', mode = 'manual', label = '', classifyFn = null, excludedKeywords = [] } = {}) {
    const now = Date.now()
    const sid = sourceId || `src_${platform}_${mode}`
    db.prepare(`
      INSERT INTO sources (id, platform, mode, label, last_synced_at, status, item_count)
      VALUES (?, ?, ?, ?, ?, 'ok', 0)
      ON CONFLICT(id) DO UPDATE SET
        mode = excluded.mode,
        label = CASE WHEN excluded.label != '' THEN excluded.label ELSE sources.label END,
        last_synced_at = excluded.last_synced_at,
        status = 'ok'
    `).run(sid, platform, mode, label || platform, now)

    const checkExistingStmt = db.prepare('SELECT id FROM items WHERE platform = ? AND content_hash = ?')
    const insertItemStmt = db.prepare(`
      INSERT INTO items (
        id, source_id, platform, external_id, content_hash, item_type,
        title, author, url, folder, summary, tags_json, traits_json,
        intent_kind, action_payload_json, saved_at, ingested_at, hidden
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(platform, content_hash) DO UPDATE SET
        summary = CASE WHEN length(excluded.summary) > length(items.summary) THEN excluded.summary ELSE items.summary END,
        tags_json = CASE WHEN length(excluded.tags_json) > length(items.tags_json) THEN excluded.tags_json ELSE items.tags_json END,
        folder = CASE WHEN excluded.folder != '' THEN excluded.folder ELSE items.folder END,
        traits_json = excluded.traits_json,
        intent_kind = excluded.intent_kind,
        action_payload_json = excluded.action_payload_json
      RETURNING id, ingested_at
    `)
    const deleteFtsStmt = hasFts ? db.prepare('DELETE FROM items_fts WHERE item_id = ?') : null
    const insertFtsStmt = hasFts
      ? db.prepare('INSERT INTO items_fts (item_id, title, summary, tags, author, folder) VALUES (?, ?, ?, ?, ?, ?)')
      : null

    const lowerExcluded = (excludedKeywords || []).map((k) => String(k).trim().toLowerCase()).filter(Boolean)
    let inserted = 0
    let updated = 0
    let skipped = 0
    const savedIds = []

    db.exec('BEGIN')
    try {
      for (const raw of rawItems) {
        const title = String(raw?.title ?? '').trim()
        if (!title) {
          skipped++
          continue
        }
        const plat = String(raw?.platform || platform || 'manual').toLowerCase()
        const cleanUrl = stripSensitiveUrlParams(raw?.url ?? '')
        const summary = String(raw?.summary ?? raw?.description ?? '').trim().slice(0, 2000)
        const folder = String(raw?.folder ?? '').trim().slice(0, 100)
        const author = String(raw?.author ?? '').trim().slice(0, 100)
        const tags = Array.isArray(raw?.tags)
          ? [...new Set(raw.tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 20)
          : []

        const combinedLower = `${title} ${summary} ${folder} ${tags.join(' ')}`.toLowerCase()
        const hidden = lowerExcluded.some((kw) => combinedLower.includes(kw)) ? 1 : 0

        const hash = contentFingerprint({ platform: plat, title, url: cleanUrl })
        const extId = String(raw?.externalId || hash)
        const itemId = raw?.id || shortId('itm')
        const savedAt = Number.isFinite(Number(raw?.savedAt)) && Number(raw.savedAt) > 0
          ? (Number(raw.savedAt) < 1e11 ? Number(raw.savedAt) * 1000 : Number(raw.savedAt))
          : now

        const classified = classifyFn
          ? classifyFn({ title, summary, tags, folder, platform: plat, url: cleanUrl, itemType: raw?.itemType })
          : { traits: {}, intentKind: 'mixed', actionPayload: {}, itemType: raw?.itemType || 'post' }

        const existed = checkExistingStmt.get(plat, hash)
        const row = insertItemStmt.get(
          itemId,
          sid,
          plat,
          extId,
          hash,
          classified.itemType || raw?.itemType || 'post',
          title.slice(0, 400),
          author,
          cleanUrl,
          folder,
          summary,
          JSON.stringify(tags),
          JSON.stringify(classified.traits ?? {}),
          classified.intentKind || 'mixed',
          JSON.stringify(classified.actionPayload ?? {}),
          savedAt,
          now,
          hidden,
        )

        const finalId = row?.id || existed?.id || itemId
        if (!existed) inserted++
        else updated++
        savedIds.push(finalId)

        if (hasFts) {
          deleteFtsStmt.run(finalId)
          insertFtsStmt.run(finalId, title, summary, tags.join(' '), author, folder)
        }
      }
      db.prepare('UPDATE sources SET item_count = (SELECT COUNT(*) FROM items WHERE source_id = ?) WHERE id = ?').run(sid, sid)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }

    return { ok: true, sourceId: sid, inserted, updated, skipped, totalProcessed: inserted + updated, ids: savedIds }
  }

  function listItems({ query = '', platform = '', intentKind = '', dustyOnly = false, includeHidden = false, limit = 60, offset = 0 } = {}) {
    const q = String(query ?? '').trim()
    const params = []
    const where = []

    if (!includeHidden) where.push('i.hidden = 0')
    if (platform) {
      where.push('i.platform = ?')
      params.push(platform.toLowerCase())
    }
    if (intentKind) {
      where.push('i.intent_kind = ?')
      params.push(intentKind)
    }
    if (dustyOnly) {
      where.push('i.revisited_count = 0')
    }

    if (q && hasFts) {
      const safeTokens = q
        .replace(/["'*^():-]/g, ' ')
        .split(/\s+/)
        .map((t) => t.trim())
        .filter(Boolean)
      if (safeTokens.length) {
        const ftsExpr = safeTokens.map((t) => `"${t}"*`).join(' OR ')
        try {
          const sql = `
            SELECT i.* FROM items_fts f
            JOIN items i ON i.id = f.item_id
            WHERE items_fts MATCH ?
            ${where.length ? 'AND ' + where.join(' AND ') : ''}
            ORDER BY rank, i.saved_at DESC
            LIMIT ? OFFSET ?
          `
          const rows = db.prepare(sql).all(ftsExpr, ...params, limit, offset)
          if (rows.length > 0) return rows.map(hydrateItem)
        } catch {
          // 回落到 LIKE 模糊查询，保证中文单字或特殊符号也能稳稳命中
        }
      }
    }

    if (q) {
      const like = `%${q}%`
      where.push('(i.title LIKE ? OR i.summary LIKE ? OR i.tags_json LIKE ? OR i.author LIKE ? OR i.folder LIKE ?)')
      params.push(like, like, like, like, like)
    }

    const sql = `
      SELECT i.* FROM items i
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY i.saved_at DESC
      LIMIT ? OFFSET ?
    `
    return db.prepare(sql).all(...params, limit, offset).map(hydrateItem)
  }

  function allActiveItems({ limit = 5000 } = {}) {
    return db
      .prepare('SELECT * FROM items WHERE hidden = 0 ORDER BY saved_at DESC LIMIT ?')
      .all(limit)
      .map(hydrateItem)
  }

  function countStats() {
    const total = db.prepare('SELECT COUNT(*) AS c FROM items WHERE hidden = 0').get()?.c ?? 0
    const dusty = db.prepare('SELECT COUNT(*) AS c FROM items WHERE hidden = 0 AND revisited_count = 0').get()?.c ?? 0
    const revisited = total - dusty
    const byPlatformRows = db
      .prepare('SELECT platform, COUNT(*) AS count FROM items WHERE hidden = 0 GROUP BY platform ORDER BY count DESC')
      .all()
    const byPlatform = {}
    for (const r of byPlatformRows) byPlatform[r.platform] = r.count
    const sources = db.prepare('SELECT * FROM sources ORDER BY last_synced_at DESC').all()
    return { total, dusty, revisited, byPlatform, sources }
  }

  function markRevisited(itemId) {
    const now = Date.now()
    db.prepare('UPDATE items SET revisited_count = revisited_count + 1, last_revisited_at = ? WHERE id = ?').run(now, itemId)
    const row = db.prepare('SELECT * FROM items WHERE id = ?').get(itemId)
    return hydrateItem(row)
  }

  function deleteItem(itemId) {
    if (hasFts) db.prepare('DELETE FROM items_fts WHERE item_id = ?').run(itemId)
    const res = db.prepare('DELETE FROM items WHERE id = ?').run(itemId)
    return { deleted: Number(res?.changes ?? 0) > 0 }
  }

  function clearAllItems() {
    db.exec('DELETE FROM items;')
    if (hasFts) db.exec('DELETE FROM items_fts;')
    db.exec('UPDATE sources SET item_count = 0;')
    return { ok: true }
  }

  function updateItemCluster(clusterAssignments = []) {
    const stmt = db.prepare('UPDATE items SET cluster_id = ? WHERE id = ?')
    db.exec('BEGIN')
    try {
      for (const { id, clusterId } of clusterAssignments) {
        stmt.run(String(clusterId || ''), id)
      }
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }

  function saveSnapshot(snap) {
    const id = snap.id || shortId('snap')
    const now = snap.createdAt || Date.now()
    db.prepare(`
      INSERT INTO persona_snapshots (
        id, created_at, period_label, item_sample_count, dimensions_json,
        paradox_score, paradox_metrics_json, paradox_roast, clusters_json,
        timeline_json, dusty_gems_json, blindspots_json, full_report_md, share_gene_code
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      now,
      snap.periodLabel || 'all_time',
      snap.itemSampleCount || 0,
      JSON.stringify(snap.dimensions ?? {}),
      Number(snap.paradoxScore ?? 0),
      JSON.stringify(snap.paradoxMetrics ?? {}),
      String(snap.paradoxRoast ?? ''),
      JSON.stringify(snap.clusters ?? []),
      JSON.stringify(snap.timeline ?? []),
      JSON.stringify(snap.dustyGems ?? []),
      JSON.stringify(snap.blindspots ?? []),
      String(snap.fullReportMd ?? ''),
      String(snap.shareGeneCode ?? ''),
    )
    return getSnapshot(id)
  }

  function hydrateSnapshot(row) {
    if (!row) return null
    return {
      id: row.id,
      createdAt: row.created_at,
      periodLabel: row.period_label,
      itemSampleCount: row.item_sample_count,
      dimensions: parseJsonSafe(row.dimensions_json, {}),
      paradoxScore: row.paradox_score,
      paradoxMetrics: parseJsonSafe(row.paradox_metrics_json, {}),
      paradoxRoast: row.paradox_roast,
      clusters: parseJsonSafe(row.clusters_json, []),
      timeline: parseJsonSafe(row.timeline_json, []),
      dustyGems: parseJsonSafe(row.dusty_gems_json, []),
      blindspots: parseJsonSafe(row.blindspots_json, []),
      fullReportMd: row.full_report_md,
      shareGeneCode: row.share_gene_code,
    }
  }

  function getSnapshot(id) {
    return hydrateSnapshot(db.prepare('SELECT * FROM persona_snapshots WHERE id = ?').get(id))
  }

  function latestSnapshot() {
    return hydrateSnapshot(db.prepare('SELECT * FROM persona_snapshots ORDER BY created_at DESC LIMIT 1').get())
  }

  function listSnapshots(limit = 20) {
    return db
      .prepare('SELECT * FROM persona_snapshots ORDER BY created_at DESC LIMIT ?')
      .all(limit)
      .map(hydrateSnapshot)
  }

  function getFishState() {
    const row = db.prepare('SELECT * FROM fish_state WHERE id = 1').get()
    if (!row) return null
    return {
      name: row.name,
      level: row.level,
      stageLabel: row.stage_label,
      xp: row.xp,
      affinity: row.affinity,
      mood: row.mood,
      moodBubble: row.mood_bubble,
      primaryTrait: row.primary_trait,
      secondaryTrait: row.secondary_trait,
      dimensions: parseJsonSafe(row.dimensions_json, {}),
      appearance: parseJsonSafe(row.appearance_json, {}),
      personaPrompt: row.persona_prompt,
      catchphrases: parseJsonSafe(row.catchphrases_json, []),
      unlockedItems: parseJsonSafe(row.unlocked_items_json, []),
      totalFed: row.total_fed,
      snacksFed: row.snacks_fed,
      petsCount: row.pets_count,
      updatedAt: row.updated_at,
    }
  }

  function saveFishState(state) {
    const now = Date.now()
    const cur = getFishState() || {}
    const merged = { ...cur, ...state, updatedAt: now }
    db.prepare(`
      INSERT INTO fish_state (
        id, name, level, stage_label, xp, affinity, mood, mood_bubble,
        primary_trait, secondary_trait, dimensions_json, appearance_json,
        persona_prompt, catchphrases_json, unlocked_items_json,
        total_fed, snacks_fed, pets_count, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        level = excluded.level,
        stage_label = excluded.stage_label,
        xp = excluded.xp,
        affinity = excluded.affinity,
        mood = excluded.mood,
        mood_bubble = excluded.mood_bubble,
        primary_trait = excluded.primary_trait,
        secondary_trait = excluded.secondary_trait,
        dimensions_json = excluded.dimensions_json,
        appearance_json = excluded.appearance_json,
        persona_prompt = excluded.persona_prompt,
        catchphrases_json = excluded.catchphrases_json,
        unlocked_items_json = excluded.unlocked_items_json,
        total_fed = excluded.total_fed,
        snacks_fed = excluded.snacks_fed,
        pets_count = excluded.pets_count,
        updated_at = excluded.updated_at
    `).run(
      String(merged.name || '大肥鱼'),
      Number(merged.level ?? 1),
      String(merged.stageLabel || '胚胎泡泡期'),
      Number(merged.xp ?? 0),
      Math.max(0, Math.min(100, Number(merged.affinity ?? 60))),
      String(merged.mood || 'curious'),
      String(merged.moodBubble || ''),
      String(merged.primaryTrait || 'geek'),
      String(merged.secondaryTrait || 'cozy'),
      JSON.stringify(merged.dimensions ?? {}),
      JSON.stringify(merged.appearance ?? {}),
      String(merged.personaPrompt || ''),
      JSON.stringify(merged.catchphrases ?? []),
      JSON.stringify(merged.unlockedItems ?? []),
      Number(merged.totalFed ?? 0),
      Number(merged.snacksFed ?? 0),
      Number(merged.petsCount ?? 0),
      now,
    )
    return getFishState()
  }

  function dispose() {
    try { db.exec('PRAGMA wal_checkpoint(TRUNCATE);') } catch { /* ignore */ }
    try { db.close() } catch { /* ignore */ }
  }

  return {
    root,
    db,
    hasFts,
    dispose,
    ingestItems,
    listItems,
    allActiveItems,
    countStats,
    markRevisited,
    deleteItem,
    clearAllItems,
    updateItemCluster,
    saveSnapshot,
    getSnapshot,
    latestSnapshot,
    listSnapshots,
    getFishState,
    saveFishState,
  }
}
