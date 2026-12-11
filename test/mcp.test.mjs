import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { handleMcpRequest } from '../lib/mcp.js'
import { closeVault } from '../lib/store.js'

test('MCP protocol handler supports initialize, tools/list, feed, search, persona, and resources/read', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sf-mcp-test-'))
  try {
    const initResp = await handleMcpRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, { root })
    assert.equal(initResp.result.serverInfo.name, 'dsh-soul-fish')

    const toolsResp = await handleMcpRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { root })
    assert.equal(toolsResp.result.tools.length, 4)

    const feedResp = await handleMcpRequest({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'soulfish_feed_bookmark',
        arguments: {
          title: 'Python 异步协程与性能优化深度实战教程',
          url: 'https://www.zhihu.com/p/88888',
          tags: ['Python', '教程'],
        },
      },
    }, { root })
    assert.ok(feedResp.result.content[0].text.includes('吞下'))

    const searchResp = await handleMcpRequest({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: { name: 'soulfish_search_bookmarks', arguments: { query: 'Python' } },
    }, { root })
    assert.ok(searchResp.result.content[0].text.includes('Python 异步协程'))

    const resRead = await handleMcpRequest({
      jsonrpc: '2.0',
      id: 5,
      method: 'resources/read',
      params: { uri: 'soulfish://context/personal.md' },
    }, { root })
    assert.ok(resRead.result.contents[0].text.includes('My Personal Taste & Knowledge Context'))
  } finally {
    closeVault(root)
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 })
  }
})

test('bin/soulfish-mcp.js works over real stdio child process and exits cleanly', async () => {
  const root = await mkdtemp(join(tmpdir(), 'sf-mcp-stdio-'))
  const binFile = fileURLToPath(new URL('../bin/soulfish-mcp.js', import.meta.url))

  try {
    const child = spawn(process.execPath, [binFile], {
      env: { ...process.env, DSH_SOUL_FISH_HOME: root },
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    const replyPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('MCP stdio timeout')), 5000)
      let out = ''
      child.stdout.on('data', (chunk) => {
        out += chunk.toString('utf8')
        if (out.includes('\n')) {
          clearTimeout(timer)
          resolve(JSON.parse(out.trim().split('\n')[0]))
        }
      })
    })

    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 99, method: 'initialize', params: {} }) + '\n')
    const reply = await replyPromise
    assert.equal(reply.id, 99)
    assert.equal(reply.result.serverInfo.name, 'dsh-soul-fish')

    const exitPromise = new Promise((resolve) => child.once('exit', resolve))
    child.stdin.end()
    await exitPromise
  } finally {
    closeVault(root)
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 60 })
  }
})
