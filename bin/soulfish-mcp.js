#!/usr/bin/env node
/**
 * soulfish-mcp.js —— 标准 stdio MCP Server 启动入口
 *
 * 同时兼容：
 *   1. 按行分隔的 JSON-RPC（现代 Claude Desktop / Cursor / Antigravity / DSH 标准 stdio 传输）
 *   2. Content-Length 头帧格式（经典 LSP/早期 MCP 客户端）
 */

import { handleMcpRequest } from '../lib/mcp.js'
import { rootDir, closeVault } from '../lib/store.js'

const root = process.env.DSH_SOUL_FISH_HOME || rootDir()
let buffer = Buffer.alloc(0)
let useContentLength = false

function writeResponse(resp) {
  if (!resp) return
  const payload = JSON.stringify(resp)
  if (useContentLength) {
    const byteLen = Buffer.byteLength(payload, 'utf8')
    process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${payload}`)
  } else {
    process.stdout.write(payload + '\n')
  }
}

async function dispatchRawJson(jsonStr) {
  const trimmed = jsonStr.trim()
  if (!trimmed) return
  try {
    const msg = JSON.parse(trimmed)
    const resp = await handleMcpRequest(msg, { root })
    if (resp) writeResponse(resp)
  } catch {
    // 忽略非 JSON 杂音
  }
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk])

  while (buffer.length > 0) {
    const headerProbe = buffer.subarray(0, Math.min(64, buffer.length)).toString('utf8')
    if (/^Content-Length:/i.test(headerProbe)) {
      useContentLength = true
      const sepIdx = buffer.indexOf('\r\n\r\n')
      if (sepIdx === -1) return
      const headerStr = buffer.subarray(0, sepIdx).toString('utf8')
      const m = headerStr.match(/Content-Length:\s*(\d+)/i)
      const len = m ? Number(m[1]) : 0
      const bodyStart = sepIdx + 4
      if (buffer.length < bodyStart + len) return
      const bodyStr = buffer.subarray(bodyStart, bodyStart + len).toString('utf8')
      buffer = buffer.subarray(bodyStart + len)
      dispatchRawJson(bodyStr)
    } else {
      const nlIdx = buffer.indexOf('\n')
      if (nlIdx === -1) return
      const line = buffer.subarray(0, nlIdx).toString('utf8')
      buffer = buffer.subarray(nlIdx + 1)
      dispatchRawJson(line)
    }
  }
})

process.stdin.on('end', () => {
  closeVault(root)
  process.exit(0)
})

