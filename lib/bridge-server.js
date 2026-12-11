/**
 * bridge-server.js —— 固定本地回环直连通道（默认 127.0.0.1:19527）
 *
 * 为什么需要它：
 *   DSH 桌面端每次启动的内部 webServer 端口可能动态变化；
 *   固定在 `127.0.0.1:19527`（若被占则顺延 19528..19530）开启轻量回环监听后，
 *   用户的 Chrome/Edge 直连扩展或油猴伴侣只需安装一次，永久自动连上大肥鱼，无需手改端口！
 */

import http from 'node:http'

export const DEFAULT_BRIDGE_PORTS = [19527, 19528, 19529]

function tryListen(handler, port) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = String(req.url || '/')
      // 固定回环端口仅暴露 `/soul-fish/bridge/*` 与 `/soul-fish/health` 最小安全面
      if (
        req.method !== 'OPTIONS' &&
        !url.startsWith('/soul-fish/bridge/') &&
        !url.startsWith('/bridge/') &&
        !url.startsWith('/soul-fish/health') &&
        !url.startsWith('/health')
      ) {
        res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' })
        return res.end(JSON.stringify({ ok: false, why: 'bridge-only loopback port' }))
      }
      handler(req, res)
    })

    const onError = () => {
      try { server.close() } catch { /* ignore */ }
      resolve(null)
    }
    server.once('error', onError)
    server.listen(port, '127.0.0.1', () => {
      server.removeListener('error', onError)
      server.unref?.()
      const addr = server.address()
      const actualPort = typeof addr === 'object' && addr ? addr.port : port
      resolve({ server, port: actualPort })
    })
  })
}

export async function startBridgeLoopbackServer({ handler, preferredPort, log } = {}) {
  if (preferredPort === false || preferredPort === null) {
    return { ok: false, port: 0, dispose() {} }
  }

  const candidates = typeof preferredPort === 'number'
    ? [preferredPort]
    : DEFAULT_BRIDGE_PORTS

  for (const p of candidates) {
    const bound = await tryListen(handler, p)
    if (bound) {
      log?.(`Web 登录态直连桥已监听固定回环端口 http://127.0.0.1:${bound.port}`)
      let closed = false
      return {
        ok: true,
        port: bound.port,
        origin: `http://127.0.0.1:${bound.port}`,
        dispose() {
          if (closed) return
          closed = true
          try {
            bound.server.closeAllConnections?.()
            bound.server.close()
          } catch { /* ignore */ }
        },
      }
    }
  }

  log?.('固定回环端口已被占用（可能已有另一个 DSH 实例在线），回落复用宿主 webServer 路由')
  return { ok: false, port: 0, origin: '', dispose() {} }
}
