/**
 * autoloop.js —— 灵魂大肥鱼 × Agent Autoloop 活大脑与并发任务看板桥接层
 *
 * 隐私与目录隔离原则：
 *   1. 所有个人画像（profile.md）、拍板偏好（decisions.md）与自动汇总报告一律存放在独立的
 *      用户私有目录（默认 ~/.soul-fish/autoloop，可通过 SOUL_FISH_USER_DATA 覆盖），绝不进入 Git 仓库。
 *   2. Agent Autoloop 的密钥仅在本地服务端读取 ~/.agent-autoloop/config.json，绝不暴露给浏览器前端。
 */

import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, hostname } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { rootDir } from './store.js'

const PKG_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BOARD_HTML = join(PKG_ROOT, 'autoloop', 'board.html')

export function userDataDir(customDir) {
  return resolve(customDir || process.env.SOUL_FISH_USER_DATA || join(rootDir(), 'autoloop'))
}

export function autoloopHomeDir(customHome) {
  return resolve(customHome || process.env.AGENT_AUTOLOOP_HOME || join(homedir(), '.agent-autoloop'))
}

function writeIfMissing(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true })
  if (!existsSync(filePath)) {
    writeFileSync(filePath, content, 'utf8')
  }
}

export function initUserWorkspace(customDir) {
  const dir = userDataDir(customDir)
  mkdirSync(join(dir, 'brain'), { recursive: true })
  mkdirSync(join(dir, 'oss', 'reports'), { recursive: true })
  mkdirSync(join(dir, 'jobs', 'inbox'), { recursive: true })
  mkdirSync(join(dir, 'jobs', 'daily'), { recursive: true })
  mkdirSync(join(dir, 'quant', 'runs'), { recursive: true })

  writeIfMissing(
    join(dir, 'profile.md'),
    [
      '# 个人画像与关注偏好（仅存本机私有目录，勿提交 Git）',
      '',
      '## 关注的技术与开源方向',
      '- 在此填写你希望持续追踪的技术主题（如：AI 工程化、代码质量、自动修复、形式化验证等）',
      '',
      '## 职业与机会偏好（可选）',
      '- 目标城市：',
      '- 核心技术栈与方向优先级：',
      '- 期望薪资或团队偏好：',
      '',
      '## 量化 / 实验研究配置（可选）',
      '- 本地研究仓库路径与虚拟环境：',
      '',
    ].join('\n'),
  )

  writeIfMissing(
    join(dir, 'decisions.md'),
    '# 用户拍板记录（Decisions）\n\n> 记录在卡片中明确决定“以后也按此执行”的长期偏好。\n',
  )

  writeIfMissing(
    join(dir, 'brain', 'digest.md'),
    '# 🐟 大肥鱼活大脑巡检日志\n\n> 每轮巡检自动记录看板水位、新派发的任务卡与跨线汇总结论。\n',
  )

  writeIfMissing(
    join(dir, 'oss', 'watchlist.md'),
    '# AI 开源项目追踪总表\n\n| 日期 | 项目 | 方向 | 链接 | 核心亮点 | 下一步 |\n|---|---|---|---|---|---|\n',
  )

  writeIfMissing(
    join(dir, 'jobs', 'jobs_index.md'),
    '# 岗位与 JD 追踪总表\n\n| 日期 | 公司 | 岗位 | 城市 | 薪资参考 | 匹配分 | 状态 |\n|---|---|---|---|---|---|---|\n',
  )

  writeIfMissing(
    join(dir, 'quant', 'baseline.md'),
    '# 策略研究当前基线\n\n> 第一轮探索先建立最小可复现离线回测基线并记录到此文件。\n',
  )

  writeIfMissing(
    join(dir, 'quant', 'experiment_log.md'),
    '# 策略优化实验台账\n\n| 轮次 | 日期 | 假设与改动 | 核心指标 | 风险/回撤 | 结论与下一步 |\n|---|---|---|---|---|---|\n',
  )

  return dir
}

export function renderRulesTemplate({ workerName, agentCommand, userDir, quantCwd } = {}) {
  const dataPath = userDataDir(userDir).replace(/\\/g, '/')
  const pkgPath = PKG_ROOT.replace(/\\/g, '/')
  const worker = workerName || hostname().toLowerCase().replace(/[^a-z0-9-]+/g, '-')
  const cmd = agentCommand || ['agy', 'acp']
  const workCwd = dataPath
  const qCwd = (quantCwd || dataPath).replace(/\\/g, '/')

  return {
    sources: {
      local: { name: '看板事件总线' },
    },
    agents: {
      'oss-watcher': {
        name: 'AI开源0-Token探针',
        worker,
        use: 'command',
        command: ['node', `${pkgPath}/autoloop/watchers/oss-watch.mjs`],
      },
      'job-watcher': {
        name: '本地岗位收件箱0-Token探针',
        worker,
        use: 'command',
        command: ['node', `${pkgPath}/autoloop/watchers/inbox-watch.mjs`, `${dataPath}/jobs/inbox`],
      },
      'soulfish-brain': {
        name: '🐟 大肥鱼活大脑',
        worker,
        use: 'acp',
        access: 'full',
        timeout: 20,
        command: cmd,
      },
      'soulfish-worker': {
        name: '并发任务执行器',
        worker,
        use: 'acp',
        access: 'full',
        timeout: 25,
        command: cmd,
      },
    },
    rules: [
      {
        name: '大肥鱼大脑巡检',
        when: { cron: '0 9,11,13,15,17,19,21 * * *' },
        to: 'soulfish-brain',
        cwd: workCwd,
        maxActive: 1,
        tags: ['brain'],
        emits: { source: 'local', types: ['oss.task', 'job.task', 'qlib.step'] },
        prompt: `请按手册 ${pkgPath}/autoloop/playbooks/brain.md 执行全局巡检，所有个人画像与汇总读写私有目录 ${dataPath}。`,
      },
      {
        name: '探针-AI开源',
        when: { cron: '15 9,13,17,21 * * *' },
        to: 'oss-watcher',
        cwd: workCwd,
        tell: 'never',
        tags: ['watcher', 'ai-oss'],
        emits: { source: 'local', types: ['oss.discovered'] },
      },
      {
        name: '探针-岗位收件箱',
        when: { cron: '*/30 * * * *' },
        to: 'job-watcher',
        cwd: workCwd,
        tell: 'never',
        tags: ['watcher', 'jobs'],
        emits: { source: 'local', types: ['job.discovered'] },
      },
      {
        name: 'AI开源任务卡',
        when: { source: 'local', types: ['oss.*'] },
        to: 'soulfish-worker',
        cwd: workCwd,
        parallel: 2,
        maxActive: 2,
        tags: ['ai-oss', 'card'],
        prompt: `请按手册 ${pkgPath}/autoloop/playbooks/oss.md 处理当前任务卡，产出写入私有目录 ${dataPath}/oss/。`,
      },
      {
        name: '岗位JD任务卡',
        when: { source: 'local', types: ['job.*'] },
        to: 'soulfish-worker',
        cwd: workCwd,
        parallel: 2,
        maxActive: 2,
        tags: ['jobs', 'card'],
        prompt: `请先读取私有画像 ${dataPath}/profile.md，再按手册 ${pkgPath}/autoloop/playbooks/jobs.md 处理当前岗位任务卡，汇总写入 ${dataPath}/jobs/。`,
      },
      {
        name: '量化策略任务卡',
        when: { source: 'local', types: ['qlib.*'] },
        to: 'soulfish-worker',
        cwd: qCwd,
        group: 'heavy',
        parallel: 1,
        maxActive: 1,
        tags: ['qlib', 'card'],
        emits: { source: 'local', types: ['qlib.step'] },
        prompt: `请按手册 ${pkgPath}/autoloop/playbooks/quant.md 执行离线策略实验，实验台账写入私有目录 ${dataPath}/quant/。`,
      },
    ],
  }
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > 1024 * 1024) {
        reject(new Error('Body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(data))
}

export function startAutoloopBoard({
  port = Number(process.env.AUTOLOOP_BOARD_PORT ?? 3355),
  host = '127.0.0.1',
  autoloopHome,
  userDir,
} = {}) {
  const dataDir = initUserWorkspace(userDir)
  const hubHome = autoloopHomeDir(autoloopHome)
  const configPath = join(hubHome, 'config.json')
  const digestPath = join(dataDir, 'brain', 'digest.md')

  function loadHubConfig() {
    if (!existsSync(configPath)) {
      throw new Error(`未找到 Agent Autoloop 配置文件: ${configPath}`)
    }
    const raw = JSON.parse(readFileSync(configPath, 'utf8'))
    return {
      hubUrl: String(raw.url || 'http://127.0.0.1:3350').replace(/\/$/, ''),
      ownerKey: String(raw.owner || ''),
      sourceKey: String(raw.source || ''),
    }
  }

  async function hubFetch(path, init = {}, useSourceKey = false) {
    const cfg = loadHubConfig()
    const key = useSourceKey ? cfg.sourceKey : cfg.ownerKey
    const res = await fetch(`${cfg.hubUrl}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${key}`,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    })
    const text = await res.text()
    let json
    try {
      json = JSON.parse(text)
    } catch {
      json = { raw: text }
    }
    return { status: res.status, json }
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', `http://${host}:${port}`)
      const { pathname } = url
      const method = req.method ?? 'GET'

      if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        res.end(readFileSync(BOARD_HTML, 'utf8'))
        return
      }

      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, port: server.address()?.port ?? port, userDataDir: dataDir })
      }

      if (method === 'GET' && pathname === '/api/state') {
        const r = await hubFetch('/v1/state')
        return sendJson(res, r.status, r.json)
      }

      if (method === 'GET' && pathname === '/api/brain-digest') {
        const content = existsSync(digestPath) ? readFileSync(digestPath, 'utf8') : ''
        return sendJson(res, 200, { content, userDataDir: dataDir })
      }

      if (method === 'GET' && pathname === '/api/stream') {
        const cfg = loadHubConfig()
        const after = url.searchParams.get('after') ?? '0'
        const controller = new AbortController()
        req.on('close', () => controller.abort())
        const upstream = await fetch(`${cfg.hubUrl}/v1/stream?after=${encodeURIComponent(after)}`, {
          headers: { authorization: `Bearer ${cfg.ownerKey}` },
          signal: controller.signal,
        })
        res.writeHead(upstream.status, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store',
          connection: 'keep-alive',
        })
        if (!upstream.body) {
          res.end()
          return
        }
        const reader = upstream.body.getReader()
        try {
          for (;;) {
            const { done, value } = await reader.read()
            if (done) break
            res.write(value)
          }
        } catch {
          // client closed stream
        } finally {
          res.end()
        }
        return
      }

      const whyMatch = /^\/api\/runs\/(\d+)\/why$/.exec(pathname)
      if (method === 'GET' && whyMatch) {
        const r = await hubFetch(`/v1/runs/${whyMatch[1]}/why`)
        return sendJson(res, r.status, r.json)
      }

      const cancelMatch = /^\/api\/runs\/(\d+)\/cancel$/.exec(pathname)
      if (method === 'POST' && cancelMatch) {
        const r = await hubFetch(`/v1/runs/${cancelMatch[1]}/cancel`, { method: 'POST' })
        return sendJson(res, r.status, r.json)
      }

      const cardMatch = /^\/api\/cards\/(\d+)\/(answer|resolve)$/.exec(pathname)
      if (method === 'POST' && cardMatch) {
        const body = await readBody(req)
        const r = await hubFetch(`/v1/cards/${cardMatch[1]}/${cardMatch[2]}`, { method: 'POST', body })
        return sendJson(res, r.status, r.json)
      }

      const ruleMatch = /^\/api\/rules\/([^/]+)\/(run|pause|resume)$/.exec(pathname)
      if (method === 'POST' && ruleMatch) {
        const body = (await readBody(req)) || '{}'
        const r = await hubFetch(`/v1/rules/${ruleMatch[1]}/${ruleMatch[2]}`, { method: 'POST', body })
        return sendJson(res, r.status, r.json)
      }

      if (method === 'POST' && pathname === '/api/tasks') {
        const parsed = JSON.parse((await readBody(req)) || '{}')
        const allowedTypes = new Set(['oss.task', 'job.task', 'qlib.step'])
        const type = String(parsed.type ?? '')
        if (!allowedTypes.has(type)) return sendJson(res, 400, { error: '不支持的任务卡类型' })
        const subject = String(parsed.subject ?? '').trim()
        const summary = String(parsed.summary ?? '').trim()
        if (!subject || !summary) return sendJson(res, 400, { error: '请填写任务卡标识与摘要' })
        const event = {
          id: `board-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type,
          subject: subject.slice(0, 120),
          summary: summary.slice(0, 200),
          detail: String(parsed.detail ?? '').slice(0, 4000),
          ...(parsed.link ? { link: String(parsed.link).trim() } : {}),
        }
        const r = await hubFetch('/v1/events', { method: 'POST', body: JSON.stringify(event) }, true)
        return sendJson(res, r.status, r.json)
      }

      sendJson(res, 404, { error: 'Not found' })
    } catch (err) {
      sendJson(res, 500, { error: String(err?.message ?? err) })
    }
  })

  return new Promise((resolveServer, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => {
      resolveServer({
        server,
        port: server.address().port,
        host,
        userDataDir: dataDir,
        close: () => new Promise((r) => server.close(() => r())),
      })
    })
  })
}
