/**
 * mcp.js —— 标准 Model Context Protocol (MCP) JSON-RPC 2.0 协议实现（零外部依赖）
 *
 * 让 Claude Desktop、Cursor、Antigravity、DSH MCP Client 都能直接连上本地 ~/.soul-fish 数据库，
 * 把大肥鱼吃出来的个人画像与跨平台收藏库变成跨所有 AI 工具共享的“第二大脑”。
 */

import { openVault } from './store.js'
import { loadConfig, loadSecrets } from './settings.js'
import { classifyBookmark, PLATFORM_LABELS } from './taxonomy.js'
import { runFullAnalysis, buildPersonalContextMarkdown } from './analyzer.js'
import { computeEvolution, compileFishPersona } from './evolution.js'
import { VERSION } from './version.js'

export const MCP_TOOLS = [
  {
    name: 'soulfish_get_persona',
    description: '获取主人的跨平台兴趣画像（六维灵魂基因、理想vs真实反差指数、核心兴趣簇与大肥鱼进化状态）。',
    inputSchema: {
      type: 'object',
      properties: {
        refresh: { type: 'boolean', description: '是否重新聚类计算最新快照（默认 false）' },
      },
    },
  },
  {
    name: 'soulfish_search_bookmarks',
    description: '检索主人在知乎、小红书、B站、抖音、快手、YouTube、GitHub、书签中收藏过的历史内容。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词（可空）' },
        platform: { type: 'string', description: '按平台过滤：bilibili/zhihu/xiaohongshu/douyin/kuaishou/youtube/github/bookmark' },
        dustyOnly: { type: 'boolean', description: '只看收藏后从未复看的吃灰条目' },
        limit: { type: 'number', description: '返回条数上限（默认 15）' },
      },
    },
  },
  {
    name: 'soulfish_feed_bookmark',
    description: '向灵魂大肥鱼投喂一条新的收藏链接或笔记，自动提取营养基因并入库。',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '标题' },
        url: { type: 'string', description: '链接（可空）' },
        platform: { type: 'string', description: '来源平台（可空，自动根据链接识别）' },
        summary: { type: 'string', description: '摘要或笔记（可空）' },
        tags: { type: 'array', items: { type: 'string' }, description: '标签列表' },
      },
      required: ['title'],
    },
  },
  {
    name: 'soulfish_rescue_dusty',
    description: '唤醒主人收藏夹里吃灰已久的高价值宝藏（菜谱/教程/书单/攻略），输出可执行下一步。',
    inputSchema: {
      type: 'object',
      properties: {
        markRevisitedId: { type: 'string', description: '可选：将某条已消化的收藏 ID 标记为已复看' },
      },
    },
  },
]

export async function handleMcpRequest(msg, { root } = {}) {
  if (!msg || typeof msg !== 'object') return null
  const { id, method, params = {} } = msg
  // Notification 无需回复
  if (id === undefined || id === null) return null

  const vault = openVault(root)
  const { config } = await loadConfig(root)

  try {
    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion || '2024-11-05',
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'dsh-soul-fish', version: VERSION },
        },
      }
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} }
    }

    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } }
    }

    if (method === 'resources/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: 'soulfish://context/personal.md',
              name: 'Personal Taste & Knowledge Context',
              mimeType: 'text/markdown',
              description: '脱敏后的个人跨平台兴趣画像与协作偏好提示词文档',
            },
            {
              uri: 'soulfish://persona/report.md',
              name: 'SoulFish Full Persona Report',
              mimeType: 'text/markdown',
              description: '灵魂大肥鱼生成的完整全景画像报告',
            },
          ],
        },
      }
    }

    if (method === 'resources/read') {
      const uri = String(params?.uri ?? '')
      let snap = vault.latestSnapshot()
      if (!snap && vault.countStats().total > 0) {
        const secrets = await loadSecrets(root)
        snap = await runFullAnalysis(vault, { config, secrets })
      }
      const fish = vault.getFishState() || {}
      if (uri === 'soulfish://context/personal.md') {
        const text = buildPersonalContextMarkdown({
          config,
          fish,
          snapshot: snap,
          recentItems: vault.listItems({ limit: 15 }),
        })
        return { jsonrpc: '2.0', id, result: { contents: [{ uri, mimeType: 'text/markdown', text }] } }
      }
      if (uri === 'soulfish://persona/report.md') {
        return {
          jsonrpc: '2.0',
          id,
          result: { contents: [{ uri, mimeType: 'text/markdown', text: snap?.fullReportMd || '暂无画像，请先投喂收藏夹。' }] },
        }
      }
      return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown resource URI: ${uri}` } }
    }

    if (method === 'tools/call') {
      const name = String(params?.name ?? '')
      const args = params?.arguments ?? {}

      if (name === 'soulfish_get_persona') {
        let snap = vault.latestSnapshot()
        if (args.refresh || (!snap && vault.countStats().total > 0)) {
          const secrets = await loadSecrets(root)
          snap = await runFullAnalysis(vault, { config, secrets })
          const stats = vault.countStats()
          const evo = computeEvolution({
            dimensions: snap.dimensions,
            totalItems: stats.total,
            prevFish: vault.getFishState(),
            paradoxScore: snap.paradoxScore,
            paradoxMetrics: snap.paradoxMetrics,
            config,
          })
          const personaPrompt = compileFishPersona({ config, fish: evo, snapshot: snap })
          vault.saveFishState({ ...evo, name: config.fishName, personaPrompt })
        }
        const fish = vault.getFishState()
        const text = snap
          ? snap.fullReportMd
          : '大肥鱼肚子里还没有收藏记录。请先通过投喂站或 soulfish_feed_bookmark 喂入数据。'
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text }],
            structuredContent: { fish, snapshot: snap },
          },
        }
      }

      if (name === 'soulfish_search_bookmarks') {
        const rows = vault.listItems({
          query: args.query || '',
          platform: args.platform || '',
          dustyOnly: Boolean(args.dustyOnly),
          limit: Math.min(50, Math.max(1, Number(args.limit) || 15)),
        })
        const lines = rows.length
          ? rows.map((r, idx) =>
            `${idx + 1}. [${PLATFORM_LABELS[r.platform] || r.platform}] ${r.title}` +
            `${r.author ? ` (@${r.author})` : ''}` +
            `${r.url ? `\n   URL: ${r.url}` : ''}` +
            `${r.summary ? `\n   摘要: ${r.summary.slice(0, 140)}` : ''}` +
            ` (id: ${r.id}, 复看: ${r.revisitedCount}次)`,
          ).join('\n')
          : '未找到匹配的收藏记录。'
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: lines }] } }
      }

      if (name === 'soulfish_feed_bookmark') {
        const res = vault.ingestItems([args], {
          platform: args.platform || 'manual',
          mode: 'mcp',
          label: 'MCP 投喂',
          classifyFn: classifyBookmark,
          excludedKeywords: config.excludedKeywords,
        })
        const secrets = await loadSecrets(root)
        const snap = await runFullAnalysis(vault, { config, secrets })
        const evo = computeEvolution({
          dimensions: snap.dimensions,
          totalItems: vault.countStats().total,
          prevFish: vault.getFishState(),
          paradoxScore: snap.paradoxScore,
          paradoxMetrics: snap.paradoxMetrics,
          config,
        })
        const personaPrompt = compileFishPersona({ config, fish: evo, snapshot: snap })
        const fish = vault.saveFishState({ ...evo, name: config.fishName, personaPrompt })
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{
              type: 'text',
              text: `🐟 咕噜一口吞下！新增 ${res.inserted} 条（更新 ${res.updated} 条）。当前形态：Lv.${fish.level} ${fish.appearance?.speciesTitle}，反差指数 ${snap.paradoxScore}%。`,
            }],
          },
        }
      }

      if (name === 'soulfish_rescue_dusty') {
        if (args.markRevisitedId) {
          vault.markRevisited(String(args.markRevisitedId))
        }
        let snap = vault.latestSnapshot()
        if (!snap && vault.countStats().total > 0) {
          const secrets = await loadSecrets(root)
          snap = await runFullAnalysis(vault, { config, secrets })
        }
        const gems = snap?.dustyGems || []
        const text = gems.length
          ? gems.map((g, i) => `${i + 1}. ${g.badge} [${g.platformLabel}] ${g.title}（沉睡 ${g.ageDays} 天，id: ${g.id}）\n   👉 ${g.nextStep}${g.url ? `\n   🔗 ${g.url}` : ''}`).join('\n')
          : '太棒了，目前没有沉睡吃灰的收藏！'
        return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } }
      }

      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } }
    }

    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } }
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: String(err?.message ?? err).slice(0, 300) },
    }
  }
}
