// ==UserScript==
// @name         SoulFish 灵魂大肥鱼 · Web已登录态一键直连伴侣
// @namespace    https://github.com/deepseek-ai/dsh-soul-fish
// @version      1.3.0
// @description  零手动粘贴！直接复用当前浏览器已登录的 B站、知乎、小红书、抖音、快手 Web 会话，一键全自动拉取收藏夹喂给本地 DSH 灵魂大肥鱼（纯只读、零伪造签名、零封号风险）。
// @match        *://*.bilibili.com/*
// @match        *://*.zhihu.com/*
// @match        *://*.xiaohongshu.com/*
// @match        *://*.douyin.com/*
// @match        *://*.kuaishou.com/*
// @match        *://*.youtube.com/*
// @match        *://github.com/*
// @match        *://*.reddit.com/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @connect      127.0.0.1
// @connect      localhost
// ==/UserScript==

(function () {
  'use strict'

  // 由本地 DSH 下载时自动注入固定回环端口（19527）与动态端口双通道 + Token，开箱零配置！
  const INJECTED_ORIGIN = '__SOULFISH_PREFILLED_ORIGIN__'
  const INJECTED_FIXED = '__SOULFISH_FIXED_BRIDGE_ORIGIN__'
  const INJECTED_TOKEN = '__SOULFISH_PREFILLED_TOKEN__'

  const FIXED_ORIGIN = INJECTED_FIXED.startsWith('http') ? INJECTED_FIXED : 'http://127.0.0.1:19527'
  const DYN_ORIGIN = INJECTED_ORIGIN.startsWith('http') ? INJECTED_ORIGIN : FIXED_ORIGIN
  const FALLBACK_TOKEN = INJECTED_TOKEN.startsWith('__') ? '' : INJECTED_TOKEN

  const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window
  const passiveBuffer = []
  let autoFlushTimer = null
  let toastEl = null

  function getOrigins() {
    const custom = GM_getValue('sf_origin', '')
    return [...new Set([custom, FIXED_ORIGIN, DYN_ORIGIN].filter(Boolean))]
  }

  function getToken() {
    return GM_getValue('sf_token', '') || FALLBACK_TOKEN
  }

  // 1. 只读嗅探页面官方自己加载的收藏夹接口返回（抖音/小红书/知乎/快手零风控直取）
  function pickItemsFromJson(url, data) {
    const out = []
    if (!data || typeof data !== 'object') return out
    const u = String(url || '')

    if (u.includes('aweme/v1/web/') && (u.includes('collection') || u.includes('collects'))) {
      for (const a of (data.aweme_list || [])) {
        if (!a || !a.aweme_id) continue
        const desc = String(a.desc || a.item_title || '').trim()
        if (!desc) continue
        const tags = Array.isArray(a.text_extra) ? a.text_extra.map((t) => t && t.hashtag_name).filter(Boolean) : []
        out.push({
          platform: 'douyin',
          title: desc.slice(0, 180),
          author: (a.author && a.author.nickname) || '',
          url: 'https://www.douyin.com/video/' + a.aweme_id,
          tags: tags.slice(0, 8),
          folder: '抖音已登录收藏',
          savedAt: a.create_time ? Number(a.create_time) * 1000 : Date.now(),
        })
      }
    }

    if (u.includes('/note/collect/') || (data.data && Array.isArray(data.data.notes))) {
      for (const n of ((data.data && data.data.notes) || [])) {
        const id = n && (n.note_id || n.id)
        const title = String((n && (n.display_title || n.title || n.desc)) || '').trim()
        if (!id || !title) continue
        out.push({
          platform: 'xiaohongshu',
          title: title.slice(0, 180),
          author: (n.user && (n.user.nickname || n.user.nick_name)) || '',
          url: 'https://www.xiaohongshu.com/explore/' + id,
          folder: '小红书已登录收藏',
          savedAt: Date.now(),
        })
      }
    }

    if (u.includes('/api/v4/collections/') && Array.isArray(data.data)) {
      for (const row of data.data) {
        const c = (row && row.content) || row
        if (!c || typeof c !== 'object') continue
        const title = String((c.question && c.question.title) || c.title || '').trim()
        if (!title) continue
        let itemUrl = String(c.url || '')
        if (c.type === 'answer' && c.question && c.question.id && c.id) {
          itemUrl = 'https://www.zhihu.com/question/' + c.question.id + '/answer/' + c.id
        } else if (c.type === 'article' && c.id) {
          itemUrl = 'https://zhuanlan.zhihu.com/p/' + c.id
        }
        out.push({
          platform: 'zhihu',
          title: title.slice(0, 180),
          summary: String(c.excerpt || '').replace(/<[^>]+>/g, '').slice(0, 320),
          author: (c.author && c.author.name) || '',
          url: itemUrl,
          folder: '知乎已登录收藏',
          savedAt: row.created ? Number(row.created) * 1000 : Date.now(),
        })
      }
    }

    if (u.includes('/graphql') && data.data) {
      for (const val of Object.values(data.data)) {
        for (const f of ((val && val.feeds) || [])) {
          const p = f && f.photo
          const cap = String((p && (p.caption || p.originCaption)) || '').trim()
          if (!p || !p.id || !cap) continue
          out.push({
            platform: 'kuaishou',
            title: cap.slice(0, 180),
            author: (f.author && f.author.name) || '',
            url: 'https://www.kuaishou.com/short-video/' + p.id,
            folder: '快手已登录收藏',
            savedAt: p.timestamp ? Number(p.timestamp) : Date.now(),
          })
        }
      }
    }
    return out
  }

  function recordPassive(items) {
    if (!items || !items.length) return
    for (const it of items) passiveBuffer.push(it)
    if (location.href.includes('favorite_collection') || location.pathname.includes('/collections') || location.hash.includes('sf_autosync')) {
      clearTimeout(autoFlushTimer)
      autoFlushTimer = setTimeout(() => {
        const batch = dedupeByUrlOrTitle(passiveBuffer)
        if (batch.length) sendToFish(batch)
      }, 900)
    }
  }

  try {
    const origFetch = pageWin.fetch
    if (typeof origFetch === 'function') {
      pageWin.fetch = async function (...args) {
        const res = await origFetch.apply(this, args)
        try {
          const reqUrl = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || ''
          if (/(collection|collect|graphql|api\/v4\/collections)/i.test(reqUrl)) {
            res.clone().json().then((j) => recordPassive(pickItemsFromJson(reqUrl, j))).catch(() => {})
          }
        } catch {}
        return res
      }
    }
    const origOpen = pageWin.XMLHttpRequest.prototype.open
    const origSend = pageWin.XMLHttpRequest.prototype.send
    pageWin.XMLHttpRequest.prototype.open = function (m, url, ...rest) {
      this.__sf_url = String(url || '')
      return origOpen.call(this, m, url, ...rest)
    }
    pageWin.XMLHttpRequest.prototype.send = function (...args) {
      if (/(collection|collect|graphql|api\/v4\/collections)/i.test(this.__sf_url || '')) {
        this.addEventListener('load', function () {
          try {
            if (this.responseText && this.responseText[0] === '{') {
              recordPassive(pickItemsFromJson(this.__sf_url, JSON.parse(this.responseText)))
            }
          } catch {}
        })
      }
      return origSend.apply(this, args)
    }
  } catch {}

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  function detectPlatform() {
    const h = location.hostname
    if (h.includes('bilibili.com')) return 'bilibili'
    if (h.includes('zhihu.com')) return 'zhihu'
    if (h.includes('xiaohongshu.com')) return 'xiaohongshu'
    if (h.includes('douyin.com')) return 'douyin'
    if (h.includes('kuaishou.com')) return 'kuaishou'
    if (h.includes('youtube.com')) return 'youtube'
    if (h.includes('github.com')) return 'github'
    if (h.includes('reddit.com')) return 'reddit'
    return 'bookmark'
  }

  function hasCaptchaOrGate() {
    const txt = (document.title || '') + ' ' + (document.body ? document.body.innerText.slice(0, 600) : '')
    return /(安全验证|滑动验证|验证码|captcha|verify you are human)/i.test(txt) &&
      Boolean(document.querySelector('iframe[src*="captcha"], [class*="captcha"], [id*="captcha"]'))
  }

  function dedupeByUrlOrTitle(list) {
    const seen = new Set()
    const out = []
    for (const it of list) {
      if (!it || !it.title) continue
      const k = (it.url ? it.url.split('?')[0] : '') + '|' + it.title.slice(0, 40)
      if (seen.has(k)) continue
      seen.add(k)
      out.push(it)
    }
    return out
  }

  function extractCurrentPage() {
    const plat = detectPlatform()
    const ogTitle = document.querySelector('meta[property="og:title"]')?.content || ''
    const rawTitle = (ogTitle || document.title || '')
      .replace(/\s*[-_|]\s*(哔哩哔哩|bilibili|知乎|小红书|抖音|快手|YouTube|GitHub|Reddit).*$/i, '')
      .trim()
    const summary = (
      document.querySelector('meta[name="description"]')?.content ||
      document.querySelector('meta[property="og:description"]')?.content ||
      ''
    ).trim().slice(0, 500)
    return { platform: plat, title: rawTitle || document.title, summary, url: location.href, savedAt: Date.now() }
  }

  function extractVisibleCards() {
    const plat = detectPlatform()
    const cards = []
    const seen = new Set()
    if (plat === 'xiaohongshu') {
      for (const sec of document.querySelectorAll('section.note-item, [class*="note-item"]')) {
        const a = sec.querySelector('a[href*="/explore/"], a[href*="/discovery/item/"], a.cover')
        const titleEl = sec.querySelector('.title, span.title, a.title, .footer span')
        const title = (titleEl ? titleEl.textContent : '').trim()
        if (!title) continue
        const href = a ? a.href : location.href
        if (seen.has(href + title)) continue
        seen.add(href + title)
        cards.push({ platform: 'xiaohongshu', title: title.slice(0, 180), url: href, folder: '小红书已登录收藏', savedAt: Date.now() })
      }
    }
    for (const a of document.querySelectorAll('a[href]')) {
      const href = a.href || ''
      const imgAlt = a.querySelector('img')?.getAttribute('alt') || ''
      const text = (a.innerText || a.getAttribute('title') || imgAlt || '').trim().replace(/\s+/g, ' ')
      if (text.length < 4 || text.length > 220) continue
      const ok =
        /bilibili\.com\/video\/BV/i.test(href) ||
        /zhihu\.com\/(question\/\d+|p\/\d+)/i.test(href) ||
        /zhuanlan\.zhihu\.com\/p\/\d+/i.test(href) ||
        /xiaohongshu\.com\/(explore|discovery\/item)\/[a-zA-Z0-9]+/i.test(href) ||
        /douyin\.com\/(video|note)\/\d+/i.test(href) ||
        /kuaishou\.com\/(short-video|video)\/[a-zA-Z0-9_-]+/i.test(href) ||
        /youtube\.com\/watch\?v=/i.test(href)
      if (!ok || seen.has(href)) continue
      seen.add(href)
      cards.push({ platform: plat, title: text, url: href, folder: plat + '已登录收藏', savedAt: Date.now() })
      if (cards.length >= 120) break
    }
    return cards
  }

  async function pullLoggedInFavorites() {
    const plat = detectPlatform()
    if (hasCaptchaOrGate()) {
      showToast('🫧 页面出现平台验证弹窗，已暂停自动读取')
      return
    }

    if (plat === 'bilibili') {
      showToast('🐳 正在利用 B站 当前登录态全自动拉取收藏夹...')
      const nav = await (await fetch('https://api.bilibili.com/x/web-interface/nav', { credentials: 'include' })).json()
      if (nav.code !== 0 || !nav.data?.isLogin || !nav.data?.mid) {
        showToast('🫧 当前浏览器未登录 B站，先登录网页即可一键全拉取！')
        return
      }
      const fj = await (await fetch('https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=' + nav.data.mid, { credentials: 'include' })).json()
      const folders = (fj.data?.list || []).slice(0, 6)
      const items = []
      for (const f of folders) {
        for (let pn = 1; pn <= 2; pn++) {
          showToast(`🐳 正在同步 B站《${f.title}》第 ${pn} 页...`)
          const j = await (await fetch(`https://api.bilibili.com/x/v3/fav/resource/list?media_id=${f.id}&pn=${pn}&ps=20&platform=web`, { credentials: 'include' })).json()
          const medias = j.data?.medias || []
          for (const m of medias) {
            if (!m?.title || m.title === '已失效视频') continue
            items.push({
              platform: 'bilibili',
              title: m.title,
              summary: String(m.intro || '').slice(0, 320),
              author: m.upper?.name || '',
              url: m.bvid ? `https://www.bilibili.com/video/${m.bvid}` : `https://www.bilibili.com/video/av${m.id}`,
              folder: f.title,
              savedAt: m.fav_time ? Number(m.fav_time) * 1000 : Date.now(),
            })
          }
          if (!j.data?.has_more || medias.length < 20) break
          await sleep(300)
        }
      }
      if (items.length) sendToFish(items)
      else showToast('🫧 你的 B站 收藏夹暂时是空的哦')
      return
    }

    if (plat === 'zhihu') {
      showToast('🐳 正在利用知乎当前登录态拉取你的收藏夹...')
      const items = [...passiveBuffer]
      try {
        const initEl = document.getElementById('js-initialData')
        if (initEl?.textContent) {
          const entities = JSON.parse(initEl.textContent)?.initialState?.entities || {}
          for (const ans of Object.values(entities.answers || {})) {
            if (ans?.question?.title) {
              items.push({
                platform: 'zhihu',
                title: ans.question.title,
                summary: String(ans.excerpt || '').replace(/<[^>]+>/g, '').slice(0, 300),
                author: ans.author?.name || '',
                url: `https://www.zhihu.com/question/${ans.question.id}/answer/${ans.id}`,
                folder: '知乎已登录收藏',
              })
            }
          }
        }
        const meRes = await fetch('https://www.zhihu.com/api/v4/me', { credentials: 'include' })
        if (meRes.ok) {
          const me = await meRes.json()
          if (me?.url_token) {
            const colRes = await fetch(`https://www.zhihu.com/api/v4/people/${encodeURIComponent(me.url_token)}/collections?offset=0&limit=20`, { credentials: 'include' })
            if (colRes.ok) {
              const cols = ((await colRes.json()).data || []).slice(0, 5)
              for (const col of cols) {
                const ir = await fetch(`https://www.zhihu.com/api/v4/collections/${col.id}/items?offset=0&limit=20`, { credentials: 'include' })
                if (ir.ok) {
                  for (const row of ((await ir.json()).data || [])) {
                    const c = row.content || row
                    const title = String(c?.question?.title || c?.title || '').trim()
                    if (!title) continue
                    items.push({
                      platform: 'zhihu',
                      title,
                      summary: String(c.excerpt || '').replace(/<[^>]+>/g, '').slice(0, 300),
                      author: c.author?.name || '',
                      url: c.type === 'answer' && c.question?.id ? `https://www.zhihu.com/question/${c.question.id}/answer/${c.id}` : (c.url || ''),
                      folder: col.title,
                    })
                  }
                }
                await sleep(260)
              }
            }
          }
        }
      } catch {}
      for (const c of extractVisibleCards()) items.push(c)
      const deduped = dedupeByUrlOrTitle(items)
      if (deduped.length) sendToFish(deduped)
      else showToast('🫧 未读到知乎收藏，请确认知乎已登录')
      return
    }

    if (plat === 'xiaohongshu') {
      if (!location.pathname.includes('/user/profile/')) {
        const meLink = Array.from(document.querySelectorAll('a[href*="/user/profile/"]'))
          .find((a) => /我|个人/.test(a.textContent || '') || a.closest('.channel-list, .side-bar, nav'))
        if (meLink?.href) {
          location.href = meLink.href.split('#')[0] + '#sf_autosync=1'
          return
        }
      }
      const collectTab = Array.from(document.querySelectorAll('.reds-tab-item, [class*="tab-item"], span, div'))
        .find((el) => el.childElementCount === 0 && (el.textContent || '').trim() === '收藏')
      if (collectTab) {
        collectTab.click()
        showToast('🐳 已切到小红书「收藏」页，正在接取官方收藏流...')
        await sleep(1400)
      }
    }

    if (plat === 'douyin' && !location.href.includes('showTab=favorite_collection') && !location.pathname.includes('/user/')) {
      location.href = 'https://www.douyin.com/user/self?showTab=favorite_collection#sf_autosync=1'
      return
    }

    for (let i = 0; i < 2; i++) {
      if (hasCaptchaOrGate()) break
      showToast(`🐳 正在收集当前已登录收藏 (${i + 1}/2)...`)
      window.scrollBy({ top: Math.round(window.innerHeight * 0.8), behavior: 'smooth' })
      await sleep(1050)
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
    const merged = dedupeByUrlOrTitle([...passiveBuffer, ...extractVisibleCards()])
    sendToFish(merged.length ? merged : [extractCurrentPage()])
  }

  function postWithFallback(origins, idx, token, items) {
    if (idx >= origins.length) {
      showToast('🫧 连不上本地鱼缸（请确认 DSH 已打开）')
      return
    }
    GM_xmlhttpRequest({
      method: 'POST',
      url: `${origins[idx]}/soul-fish/bridge/ingest`,
      headers: { 'content-type': 'application/json', 'x-sf-token': token },
      data: JSON.stringify({ items }),
      onload(res) {
        try {
          const data = JSON.parse(res.responseText)
          if (data.ok) {
            showToast(`🐳 啊呜！已从你登录的网页自动喂进 ${data.count || items.length} 条收藏（新增 ${data.inserted ?? 0} 条）！`)
            return
          }
        } catch {}
        postWithFallback(origins, idx + 1, token, items)
      },
      onerror() {
        postWithFallback(origins, idx + 1, token, items)
      },
    })
  }

  function sendToFish(items) {
    const token = getToken()
    if (!token) {
      showToast('🫧 缺少口令，请回 DSH 鱼缸点一次安装伴侣脚本自动注入')
      return
    }
    postWithFallback(getOrigins(), 0, token, items)
  }

  function showToast(msg) {
    if (!toastEl) mountWidget()
    if (!toastEl) return
    toastEl.textContent = msg
    toastEl.style.opacity = '1'
    toastEl.style.transform = 'translateY(0)'
    clearTimeout(toastEl._timer)
    toastEl._timer = setTimeout(() => {
      toastEl.style.opacity = '0'
      toastEl.style.transform = 'translateY(6px)'
    }, 3400)
  }

  function mountWidget() {
    if (document.getElementById('sf-bridge-fab') || !document.body) return
    const box = document.createElement('div')
    box.id = 'sf-bridge-fab'
    box.style.cssText = 'position:fixed;left:16px;bottom:18px;z-index:2147483640;display:flex;align-items:center;gap:7px;font-family:system-ui,-apple-system,sans-serif;'

    const btnSync = document.createElement('button')
    btnSync.innerHTML = '🐳 <span style="margin-left:3px;">同步已登录收藏</span>'
    btnSync.title = '无需粘贴！直接用当前网页登录态拉取你的收藏夹喂给大肥鱼'
    btnSync.style.cssText = 'padding:6px 13px;border-radius:999px;border:1px solid rgba(56,189,248,.5);background:linear-gradient(135deg,rgba(30,58,138,.92),rgba(15,23,42,.92));color:#f0f9ff;font-size:12.5px;font-weight:700;cursor:pointer;backdrop-filter:blur(10px);box-shadow:0 6px 18px rgba(37,99,235,.32);transition:all .2s ease;'

    const btnPage = document.createElement('button')
    btnPage.textContent = '+喂当前页'
    btnPage.style.cssText = 'padding:5px 10px;border-radius:999px;border:1px solid rgba(148,163,184,.3);background:rgba(15,23,42,.78);color:#cbd5e1;font-size:11.5px;cursor:pointer;opacity:0;pointer-events:none;transform:translateX(-6px);transition:all .2s ease;'

    box.addEventListener('mouseenter', () => {
      btnPage.style.opacity = '1'
      btnPage.style.pointerEvents = 'auto'
      btnPage.style.transform = 'translateX(0)'
    })
    box.addEventListener('mouseleave', () => {
      btnPage.style.opacity = '0'
      btnPage.style.pointerEvents = 'none'
      btnPage.style.transform = 'translateX(-6px)'
    })

    toastEl = document.createElement('span')
    toastEl.style.cssText = 'padding:6px 12px;border-radius:999px;background:rgba(37,99,235,.95);color:#fff;font-size:12px;opacity:0;transform:translateY(6px);transition:all .22s ease;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.22);'

    btnSync.addEventListener('click', pullLoggedInFavorites)
    btnPage.addEventListener('click', () => sendToFish([extractCurrentPage()]))

    box.appendChild(btnSync)
    box.appendChild(btnPage)
    box.appendChild(toastEl)
    document.body.appendChild(box)

    document.addEventListener('click', (e) => {
      const t = e.target?.closest?.('button, a, div[role="button"], span')
      if (!t) return
      const label = `${t.getAttribute('title') || ''} ${t.getAttribute('aria-label') || ''} ${(t.innerText || '').slice(0, 16)}`
      if (/(收藏|加入收藏|collect|favorite|bookmark|star)/i.test(label) && getToken()) {
        setTimeout(() => sendToFish([extractCurrentPage()]), 380)
      }
    }, true)

    if (location.hash.includes('sf_autosync=1')) {
      history.replaceState(null, '', location.pathname + location.search)
      setTimeout(pullLoggedInFavorites, 900)
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountWidget)
  } else {
    mountWidget()
  }
})()
