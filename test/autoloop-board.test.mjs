import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initUserWorkspace, renderRulesTemplate, startAutoloopBoard } from '../lib/autoloop.js'

test('autoloop user workspace isolates profile & summaries outside repo and serves Kanban API', async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'sf-autoloop-test-'))
  const userDir = join(tempRoot, 'private-user-data')
  const hubDir = join(tempRoot, 'fake-autoloop-home')

  try {
    const initialized = initUserWorkspace(userDir)
    assert.equal(initialized, userDir)
    assert.ok(existsSync(join(userDir, 'profile.md')))
    assert.ok(existsSync(join(userDir, 'decisions.md')))
    assert.ok(existsSync(join(userDir, 'brain', 'digest.md')))
    assert.ok(existsSync(join(userDir, 'oss', 'watchlist.md')))
    assert.ok(existsSync(join(userDir, 'jobs', 'inbox')))
    assert.ok(existsSync(join(userDir, 'quant', 'experiment_log.md')))

    const tpl = renderRulesTemplate({ workerName: 'demo-worker', userDir })
    assert.equal(tpl.rules.length, 6)
    assert.equal(tpl.agents['soulfish-brain'].worker, 'demo-worker')

    // Mock minimal Agent Autoloop hub
    const mockHub = createServer((req, res) => {
      if (req.url === '/v1/state') {
        assert.equal(req.headers.authorization, 'Bearer test-owner-key')
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ seq: 7, totals: { running: 1, queued: 0, doneToday: 3 }, cards: [], runs: [], lines: [], agents: [], channels: [] }))
        return
      }
      if (req.url === '/v1/events' && req.method === 'POST') {
        assert.equal(req.headers.authorization, 'Bearer test-source-key')
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ event: 42 }))
        return
      }
      res.writeHead(404).end()
    })
    await new Promise((r) => mockHub.listen(0, '127.0.0.1', r))
    const hubPort = mockHub.address().port

    initUserWorkspace(hubDir)
    writeFileSync(
      join(hubDir, 'config.json'),
      JSON.stringify({ url: `http://127.0.0.1:${hubPort}`, owner: 'test-owner-key', source: 'test-source-key' }),
      'utf8',
    )

    const board = await startAutoloopBoard({ port: 0, autoloopHome: hubDir, userDir })
    try {
      const health = await (await fetch(`http://127.0.0.1:${board.port}/api/health`)).json()
      assert.equal(health.ok, true)

      const state = await (await fetch(`http://127.0.0.1:${board.port}/api/state`)).json()
      assert.equal(state.seq, 7)
      assert.equal(state.totals.doneToday, 3)

      const htmlRes = await fetch(`http://127.0.0.1:${board.port}/`)
      assert.equal(htmlRes.status, 200)
      const html = await htmlRes.text()
      assert.ok(html.includes('灵魂大肥鱼 × Agent Autoloop'))
      assert.ok(!html.includes('test-owner-key'))

      const taskRes = await fetch(`http://127.0.0.1:${board.port}/api/tasks`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'oss.task', subject: 'demo/repo', summary: 'Evaluate repo' }),
      })
      assert.equal(taskRes.status, 200)
      const taskJson = await taskRes.json()
      assert.equal(taskJson.event, 42)
    } finally {
      await board.close()
      await new Promise((r) => mockHub.close(r))
    }
  } finally {
    rmSync(tempRoot, { recursive: true, force: true })
  }
})
