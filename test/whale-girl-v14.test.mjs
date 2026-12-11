import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { apply } from '../lib/index.js'
import { closeVault } from '../lib/store.js'
import { SPECIES_DEX } from '../lib/evolution.js'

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
      async create({ cwd }) { return { sessionId: 'sess_wg', cwd } },
      async rename() {},
      async prompt() {},
    },
    get(k) { return this[k] ?? null },
  }
  return { ctx, routes }
}

test('v1.4.0 Blue Whale-Girl Maid 3-state PNG assets, persona canon, and custom avatar upload/reset', async () => {
  assert.equal(SPECIES_DEX[0].name, '呆萌蓝鱼娘')
  assert.ok(SPECIES_DEX.some((s) => s.name === '失鳔躺平咸鱼娘'))

  const root = await mkdtemp(join(tmpdir(), 'sf-wg-test-'))
  const host = createFakeHost()
  const plugin = apply(host.ctx, { root, bridgePort: false })
  await plugin.ready

  const server = http.createServer((req, res) => host.routes[0].handler(req, res))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}/soul-fish`

  try {
    // 1. 验证三态透明 PNG 立绘均正常返回 image/png 且非空
    for (const asset of ['whale-girl-idle.png', 'whale-girl-eat.png', 'whale-girl-dizzy.png']) {
      const res = await fetch(`${base}/assets/${asset}`)
      assert.equal(res.status, 200)
      assert.equal(res.headers.get('content-type'), 'image/png')
      const buf = await res.arrayBuffer()
      assert.ok(buf.byteLength > 20_000)
    }

    // 2. 验证非法路径不会产生目录穿越
    const badRes = await fetch(`${base}/assets/../../package.json`)
    assert.equal(badRes.status, 404)

    // 3. 验证自定义鱼娘立绘上传与重置
    const tinyPngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    const up = await (await fetch(`${base}/avatar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mime: 'image/png', data: `data:image/png;base64,${tinyPngB64}` }),
    })).json()
    assert.equal(up.ok, true)
    assert.equal(up.customAvatar.present, true)

    const getAv = await fetch(`${base}/avatar`)
    assert.equal(getAv.status, 200)
    assert.equal(getAv.headers.get('content-type'), 'image/png')

    const reset = await (await fetch(`${base}/avatar/reset`, { method: 'POST', body: '{}' })).json()
    assert.equal(reset.ok, true)
    assert.equal(reset.customAvatar.present, false)
  } finally {
    server.closeAllConnections?.()
    await new Promise((r) => server.close(r))
    plugin.dispose()
    closeVault(root)
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 })
  }
})
