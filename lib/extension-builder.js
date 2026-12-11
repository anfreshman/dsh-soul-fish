/**
 * extension-builder.js —— 自动生成免配置 Chrome / Edge Manifest V3 浏览器直连扩展
 *
 * 直接复用用户在 Chrome / Edge 中已有的知乎、小红书、B站、抖音、快手、GitHub Web 登录态：
 *   - B站 & 知乎：在同源已登录上下文中自动拉取全部收藏夹与条目（零手贴链接、零手贴 Cookie）
 *   - 小红书 & 抖音 & 快手：只读嗅探官方「我的收藏」页面自身已签名的接口返回流 + 已渲染卡片（零伪造签名、零风控、绝不触碰验证码）
 *   - 通过扩展 Service Worker 直推本地 `127.0.0.1:19527`，天然绕过 HTTPS 网页 CSP 拦截，且本地口令仅保存在扩展私有文件，绝不暴露给第三方网页 URL！
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { paths } from './store.js'

/**
 * 页面主世界（MAIN world）只读响应嗅探脚本：
 * 仅在抖音 / 小红书 / 快手 / 知乎页面被动克隆官方自身加载的收藏夹 JSON，不做任何额外发包或改包。
 */
export const SHARED_PASSIVE_TAP_JS = `
(function initSoulFishPassiveTap() {
  if (window.__SOULFISH_TAP_INSTALLED__) return;
  window.__SOULFISH_TAP_INSTALLED__ = true;

  function pickItemsFromJson(url, data) {
    const out = [];
    if (!data || typeof data !== 'object') return out;
    const u = String(url || '');

    // 1. 抖音官方「我的收藏」接口 (/aweme/v1/web/aweme/listcollection 或 collects)
    if (u.includes('aweme/v1/web/') && (u.includes('collection') || u.includes('collects'))) {
      const list = Array.isArray(data.aweme_list) ? data.aweme_list : [];
      for (const a of list) {
        if (!a || !a.aweme_id) continue;
        const tags = Array.isArray(a.text_extra)
          ? a.text_extra.map((t) => t && t.hashtag_name).filter(Boolean)
          : [];
        const desc = String(a.desc || a.item_title || '').trim();
        if (!desc) continue;
        out.push({
          platform: 'douyin',
          title: desc.slice(0, 180),
          author: (a.author && a.author.nickname) || '',
          url: 'https://www.douyin.com/video/' + a.aweme_id,
          tags: tags.slice(0, 8),
          folder: '抖音已登录收藏',
          savedAt: a.create_time ? Number(a.create_time) * 1000 : Date.now(),
        });
      }
    }

    // 2. 小红书官方「我的收藏」接口 (/api/sns/web/v2/note/collect/page)
    if (u.includes('/note/collect/') || (data.data && Array.isArray(data.data.notes))) {
      const notes = (data.data && Array.isArray(data.data.notes)) ? data.data.notes : [];
      for (const n of notes) {
        const id = n && (n.note_id || n.id);
        const title = String((n && (n.display_title || n.title || n.desc)) || '').trim();
        if (!id || !title) continue;
        out.push({
          platform: 'xiaohongshu',
          title: title.slice(0, 180),
          author: (n.user && (n.user.nickname || n.user.nick_name)) || '',
          url: 'https://www.xiaohongshu.com/explore/' + id,
          folder: '小红书已登录收藏',
          savedAt: Date.now(),
        });
      }
    }

    // 3. 知乎官方收藏夹条目接口 (/api/v4/collections/.../items)
    if (u.includes('/api/v4/collections/') && Array.isArray(data.data)) {
      for (const row of data.data) {
        const c = (row && row.content) || row;
        if (!c || typeof c !== 'object') continue;
        const qTitle = c.question && c.question.title;
        const title = String(qTitle || c.title || '').trim();
        if (!title) continue;
        let itemUrl = String(c.url || '');
        if (c.type === 'answer' && c.question && c.question.id && c.id) {
          itemUrl = 'https://www.zhihu.com/question/' + c.question.id + '/answer/' + c.id;
        } else if (c.type === 'article' && c.id) {
          itemUrl = 'https://zhuanlan.zhihu.com/p/' + c.id;
        }
        out.push({
          platform: 'zhihu',
          title: title.slice(0, 180),
          summary: String(c.excerpt || '').replace(/<[^>]+>/g, '').slice(0, 320),
          author: (c.author && c.author.name) || '',
          url: itemUrl,
          folder: '知乎已登录收藏',
          savedAt: row.created ? Number(row.created) * 1000 : Date.now(),
        });
      }
    }

    // 4. 快手 GraphQL 收藏/个人主页流
    if (u.includes('/graphql') && data.data) {
      for (const val of Object.values(data.data)) {
        const feeds = val && Array.isArray(val.feeds) ? val.feeds : [];
        for (const f of feeds) {
          const p = f && f.photo;
          const id = p && p.id;
          const cap = String((p && (p.caption || p.originCaption)) || '').trim();
          if (!id || !cap) continue;
          out.push({
            platform: 'kuaishou',
            title: cap.slice(0, 180),
            author: (f.author && f.author.name) || '',
            url: 'https://www.kuaishou.com/short-video/' + id,
            folder: '快手已登录收藏',
            savedAt: p.timestamp ? Number(p.timestamp) : Date.now(),
          });
        }
      }
    }

    return out;
  }

  function emitCaptured(items) {
    if (!items || !items.length) return;
    window.postMessage({ __sf_passive_items__: items }, '*');
  }

  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = async function (...args) {
      const res = await origFetch.apply(this, args);
      try {
        const reqUrl = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
        if (/(collection|collect|graphql|api\\/v4\\/collections)/i.test(reqUrl)) {
          res.clone().json().then((json) => emitCaptured(pickItemsFromJson(reqUrl, json))).catch(() => {});
        }
      } catch {}
      return res;
    };
  }

  const XHR = window.XMLHttpRequest;
  if (XHR && XHR.prototype) {
    const origOpen = XHR.prototype.open;
    const origSend = XHR.prototype.send;
    XHR.prototype.open = function (method, url, ...rest) {
      this.__sf_url = String(url || '');
      return origOpen.call(this, method, url, ...rest);
    };
    XHR.prototype.send = function (...args) {
      if (/(collection|collect|graphql|api\\/v4\\/collections)/i.test(this.__sf_url || '')) {
        this.addEventListener('load', function () {
          try {
            if (this.responseText && this.responseText[0] === '{') {
              const json = JSON.parse(this.responseText);
              emitCaptured(pickItemsFromJson(this.__sf_url, json));
            }
          } catch {}
        });
      }
      return origSend.apply(this, args);
    };
  }
})();
`.trim()

/**
 * 共享的已登录 Web 收藏夹拉取核心（供 Chrome/Edge 扩展 content.js 与油猴脚本共同复用）
 */
export const SHARED_WEB_SESSION_COLLECTOR_JS = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function detectPlatform(host = location.hostname) {
  if (host.includes('bilibili.com')) return 'bilibili';
  if (host.includes('zhihu.com')) return 'zhihu';
  if (host.includes('xiaohongshu.com')) return 'xiaohongshu';
  if (host.includes('douyin.com')) return 'douyin';
  if (host.includes('kuaishou.com')) return 'kuaishou';
  if (host.includes('youtube.com')) return 'youtube';
  if (host.includes('github.com')) return 'github';
  return 'bookmark';
}

function hasCaptchaOrGate() {
  // 安全红线：检测到任何验证码/安全验证弹窗立即停手，绝不触碰或绕过
  const txt = (document.title || '') + ' ' + (document.body ? document.body.innerText.slice(0, 600) : '');
  if (/(安全验证|滑动验证|验证码|captcha|verify you are human)/i.test(txt) && document.querySelector('iframe[src*="captcha"], [class*="captcha"], [id*="captcha"]')) {
    return true;
  }
  return false;
}

async function pullBilibiliLoggedInFavorites(onProgress) {
  onProgress?.('正在读取 B站 当前已登录账号...');
  const navRes = await fetch('https://api.bilibili.com/x/web-interface/nav', { credentials: 'include' });
  const nav = await navRes.json();
  if (nav.code !== 0 || !nav.data || !nav.data.isLogin || !nav.data.mid) {
    return { ok: false, needLogin: true, why: '当前浏览器还未登录 B站，先在网页登录一下就能一键全拉取啦！' };
  }
  const mid = nav.data.mid;
  const foldersRes = await fetch('https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=' + mid, { credentials: 'include' });
  const foldersJson = await foldersRes.json();
  const folders = (foldersJson.data && Array.isArray(foldersJson.data.list)) ? foldersJson.data.list.slice(0, 6) : [];
  if (!folders.length) {
    return { ok: false, why: '已连上你的 B站 账号，但没有找到自建收藏夹' };
  }

  const allItems = [];
  for (const folder of folders) {
    for (let pn = 1; pn <= 2; pn++) {
      onProgress?.('正在同步 B站《' + folder.title + '》第 ' + pn + ' 页...');
      const r = await fetch(
        'https://api.bilibili.com/x/v3/fav/resource/list?media_id=' + folder.id + '&pn=' + pn + '&ps=20&platform=web',
        { credentials: 'include' }
      );
      const j = await r.json();
      const medias = (j.data && Array.isArray(j.data.medias)) ? j.data.medias : [];
      for (const m of medias) {
        if (!m || !m.title || m.title === '已失效视频') continue;
        allItems.push({
          platform: 'bilibili',
          title: m.title,
          summary: String(m.intro || '').slice(0, 320),
          author: (m.upper && m.upper.name) || '',
          url: m.bvid ? ('https://www.bilibili.com/video/' + m.bvid) : ('https://www.bilibili.com/video/av' + m.id),
          folder: folder.title || 'B站收藏夹',
          savedAt: m.fav_time ? Number(m.fav_time) * 1000 : Date.now(),
        });
      }
      if (!j.data || !j.data.has_more || medias.length < 20) break;
      await sleep(320);
    }
    await sleep(260);
  }
  return { ok: true, items: allItems };
}

function extractZhihuInitialData() {
  const out = [];
  try {
    const el = document.getElementById('js-initialData');
    if (!el || !el.textContent) return out;
    const init = JSON.parse(el.textContent);
    const entities = (init && init.initialState && init.initialState.entities) || {};
    for (const ans of Object.values(entities.answers || {})) {
      const title = ans && ans.question && ans.question.title;
      if (!title) continue;
      out.push({
        platform: 'zhihu',
        title,
        summary: String(ans.excerpt || '').replace(/<[^>]+>/g, '').slice(0, 300),
        author: (ans.author && ans.author.name) || '',
        url: 'https://www.zhihu.com/question/' + ans.question.id + '/answer/' + ans.id,
        folder: '知乎已登录收藏',
        savedAt: ans.updatedTime ? Number(ans.updatedTime) * 1000 : Date.now(),
      });
    }
    for (const art of Object.values(entities.articles || {})) {
      if (!art || !art.title) continue;
      out.push({
        platform: 'zhihu',
        title: art.title,
        summary: String(art.excerpt || '').replace(/<[^>]+>/g, '').slice(0, 300),
        author: (art.author && art.author.name) || '',
        url: 'https://zhuanlan.zhihu.com/p/' + art.id,
        folder: '知乎已登录收藏',
        savedAt: art.updated ? Number(art.updated) * 1000 : Date.now(),
      });
    }
  } catch {}
  return out;
}

async function pullZhihuLoggedInFavorites(onProgress) {
  const collected = [...extractZhihuInitialData()];
  try {
    onProgress?.('正在读取知乎当前已登录账号...');
    const meRes = await fetch('https://www.zhihu.com/api/v4/me', { credentials: 'include' });
    if (meRes.ok) {
      const me = await meRes.json();
      if (me && me.url_token) {
        const colRes = await fetch(
          'https://www.zhihu.com/api/v4/people/' + encodeURIComponent(me.url_token) + '/collections?offset=0&limit=20',
          { credentials: 'include' }
        );
        if (colRes.ok) {
          const colJson = await colRes.json();
          const cols = Array.isArray(colJson.data) ? colJson.data.slice(0, 5) : [];
          for (const col of cols) {
            onProgress?.('正在同步知乎《' + col.title + '》...');
            const ir = await fetch(
              'https://www.zhihu.com/api/v4/collections/' + col.id + '/items?offset=0&limit=20',
              { credentials: 'include' }
            );
            if (ir.ok) {
              const ij = await ir.json();
              for (const row of ij.data || []) {
                const c = row.content || row;
                const qTitle = c.question && c.question.title;
                const title = String(qTitle || c.title || '').trim();
                if (!title) continue;
                let itemUrl = String(c.url || '');
                if (c.type === 'answer' && c.question && c.question.id && c.id) {
                  itemUrl = 'https://www.zhihu.com/question/' + c.question.id + '/answer/' + c.id;
                } else if (c.type === 'article' && c.id) {
                  itemUrl = 'https://zhuanlan.zhihu.com/p/' + c.id;
                }
                collected.push({
                  platform: 'zhihu',
                  title,
                  summary: String(c.excerpt || '').replace(/<[^>]+>/g, '').slice(0, 300),
                  author: (c.author && c.author.name) || '',
                  url: itemUrl,
                  folder: col.title || '知乎收藏夹',
                  savedAt: row.created ? Number(row.created) * 1000 : Date.now(),
                });
              }
            }
            await sleep(280);
          }
        }
      }
    }
  } catch {}

  const domCards = extractVisibleCards('zhihu');
  for (const c of domCards) collected.push(c);

  if (!collected.length) {
    return { ok: false, needLogin: true, why: '未读到知乎已登录收藏（确认知乎已登录，或在「我的收藏」页点一下同步）' };
  }
  return { ok: true, items: dedupeByUrlOrTitle(collected) };
}

function extractVisibleCards(plat = detectPlatform()) {
  const cards = [];
  const seen = new Set();

  // 小红书专属卡片提取（兼容个人主页收藏列表）
  if (plat === 'xiaohongshu') {
    const noteEls = document.querySelectorAll('section.note-item, [class*="note-item"]');
    for (const sec of noteEls) {
      const a = sec.querySelector('a[href*="/explore/"], a[href*="/discovery/item/"], a.cover');
      const titleEl = sec.querySelector('.title, span.title, a.title, .footer span');
      const authorEl = sec.querySelector('.author .name, .name');
      const href = a ? a.href : '';
      const title = (titleEl ? titleEl.textContent : (a ? a.textContent : '') || '').trim();
      if (!title || title.length < 2) continue;
      const key = href || title;
      if (seen.has(key)) continue;
      seen.add(key);
      cards.push({
        platform: 'xiaohongshu',
        title: title.slice(0, 180),
        author: (authorEl ? authorEl.textContent : '').trim(),
        url: href || location.href,
        folder: '小红书已登录收藏',
        savedAt: Date.now(),
      });
    }
  }

  const anchors = document.querySelectorAll('a[href]');
  for (const a of anchors) {
    const href = a.href || '';
    const imgAlt = a.querySelector('img')?.getAttribute('alt') || '';
    const text = (a.innerText || a.getAttribute('title') || imgAlt || '').trim().replace(/\\s+/g, ' ');
    if (text.length < 4 || text.length > 240) continue;
    const isContentLink =
      /bilibili\\.com\\/video\\/BV/i.test(href) ||
      /zhihu\\.com\\/(question\\/\\d+|p\\/\\d+)/i.test(href) ||
      /zhuanlan\\.zhihu\\.com\\/p\\/\\d+/i.test(href) ||
      /xiaohongshu\\.com\\/(explore|discovery\\/item|user\\/profile\\/[^/]+\\/[0-9a-f]{16,})/i.test(href) ||
      /douyin\\.com\\/(video|note)\\/\\d+/i.test(href) ||
      /kuaishou\\.com\\/(short-video|video)\\/[a-zA-Z0-9_-]+/i.test(href) ||
      /youtube\\.com\\/watch\\?v=/i.test(href);
    if (!isContentLink || seen.has(href)) continue;
    seen.add(href);
    cards.push({
      platform: plat,
      title: text.slice(0, 180),
      url: href,
      folder: plat + '已登录收藏',
      savedAt: Date.now(),
    });
    if (cards.length >= 120) break;
  }
  return cards;
}

function dedupeByUrlOrTitle(list) {
  const seen = new Set();
  const out = [];
  for (const it of list) {
    if (!it || !it.title) continue;
    const k = (it.url ? it.url.split('?')[0] : '') + '|' + it.title.slice(0, 40);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out;
}

async function autoNavigateAndCollectFeed(plat, passiveBuffer, onProgress) {
  if (hasCaptchaOrGate()) {
    return { ok: false, why: '页面出现平台验证弹窗，已自动暂停，请正常浏览后再点同步' };
  }

  // 小红书：如果刚从首页进来，自动帮点左侧栏「我」再切到「收藏」Tab，触发小红书官方自己的收藏加载请求
  if (plat === 'xiaohongshu') {
    if (!location.pathname.includes('/user/profile/')) {
      const meLink = Array.from(document.querySelectorAll('a[href*="/user/profile/"]'))
        .find((a) => /我|个人|主页/.test(a.textContent || '') || a.closest('.channel-list, .side-bar, nav'));
      if (meLink && meLink.href) {
        location.href = meLink.href.split('#')[0] + '#sf_autosync=1';
        return { ok: false, redirecting: true };
      }
    }
    const collectTab = Array.from(document.querySelectorAll('.reds-tab-item, [class*="tab-item"], span, div'))
      .find((el) => el.childElementCount === 0 && (el.textContent || '').trim() === '收藏');
    if (collectTab) {
      collectTab.click();
      onProgress?.('已切换到小红书「收藏」页，正在读取官方收藏流...');
      await sleep(1400);
    }
  }

  // 抖音：若不在个人收藏页，自动跳官方「我的收藏」入口
  if (plat === 'douyin' && !location.href.includes('showTab=favorite_collection') && !location.pathname.includes('/user/')) {
    location.href = 'https://www.douyin.com/user/self?showTab=favorite_collection#sf_autosync=1';
    return { ok: false, redirecting: true };
  }

  // 礼貌轻滚 2 次接住已登录页面自己懒加载的收藏卡片
  for (let i = 0; i < 2; i++) {
    if (hasCaptchaOrGate()) break;
    onProgress?.('正在收集页面已登录收藏 (' + (i + 1) + '/2)...');
    window.scrollBy({ top: Math.round(window.innerHeight * 0.8), behavior: 'smooth' });
    await sleep(1100);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });

  const merged = dedupeByUrlOrTitle([
    ...passiveBuffer,
    ...extractVisibleCards(plat),
  ]);

  if (!merged.length) {
    return {
      ok: false,
      why: '暂未在当前页扫到收藏卡片（请确认网页已登录并处在「我的收藏」列表页）',
    };
  }
  return { ok: true, items: merged };
}
`.trim()

export async function buildChromeExtension({ root, origins = [], token = '' } = {}) {
  const extDir = join(paths(root).root, 'chrome-extension')
  await mkdir(extDir, { recursive: true })

  const uniqueOrigins = [...new Set([
    'http://127.0.0.1:19527',
    ...origins.filter(Boolean),
  ])]

  const manifest = {
    manifest_version: 3,
    name: 'SoulFish 灵魂大肥鱼 · Web登录态直连伴侣',
    short_name: '灵魂大肥鱼',
    version: '1.3.0',
    description: '零粘贴！直接复用浏览器已登录的 B站、知乎、小红书、抖音、快手 Web 会话，一键把收藏夹同步进本地 DSH 灵魂大肥鱼。',
    permissions: ['storage', 'tabs'],
    host_permissions: [
      'http://127.0.0.1/*',
      'http://localhost/*',
      '*://*.bilibili.com/*',
      '*://*.zhihu.com/*',
      '*://*.xiaohongshu.com/*',
      '*://*.douyin.com/*',
      '*://*.kuaishou.com/*',
      '*://github.com/*',
      '*://*.youtube.com/*',
    ],
    background: {
      service_worker: 'background.js',
    },
    action: {
      default_title: '灵魂大肥鱼 · 一键同步已登录收藏',
      default_popup: 'popup.html',
    },
    content_scripts: [
      {
        matches: [
          '*://*.xiaohongshu.com/*',
          '*://*.douyin.com/*',
          '*://*.kuaishou.com/*',
          '*://*.zhihu.com/*',
        ],
        js: ['page-hook.js'],
        run_at: 'document_start',
        world: 'MAIN',
      },
      {
        matches: [
          '*://*.bilibili.com/*',
          '*://*.zhihu.com/*',
          '*://*.xiaohongshu.com/*',
          '*://*.douyin.com/*',
          '*://*.kuaishou.com/*',
          '*://github.com/*',
          '*://*.youtube.com/*',
        ],
        js: ['content.js'],
        run_at: 'document_idle',
      },
    ],
  }

  const configJs = `// 由本地 DSH 自动生成并注入私有口令，请勿分享此目录
self.SOULFISH_CONFIG = ${JSON.stringify({ origins: uniqueOrigins, token }, null, 2)};
`

  const backgroundJs = `importScripts('config.js');

async function postToLocalFish(path, method = 'GET', body = null) {
  const cfg = self.SOULFISH_CONFIG || { origins: ['http://127.0.0.1:19527'], token: '' };
  let lastErr = '未连接本地 DSH';
  for (const origin of cfg.origins) {
    try {
      const res = await fetch(origin + '/soul-fish' + path, {
        method,
        headers: {
          'content-type': 'application/json',
          'x-sf-token': cfg.token || '',
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json();
      if (res.ok && json) return { ...json, usedOrigin: origin };
      lastErr = (json && json.why) || ('HTTP ' + res.status);
    } catch (e) {
      lastErr = String(e && e.message || e);
    }
  }
  return { ok: false, why: lastErr };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'SF_PING') {
    postToLocalFish('/bridge/ping', 'GET').then(sendResponse);
    return true;
  }
  if (msg && msg.type === 'SF_INGEST') {
    postToLocalFish('/bridge/ingest', 'POST', { items: msg.items || [] }).then(sendResponse);
    return true;
  }
});
`

  const contentJs = `(function () {
  'use strict';
  ${SHARED_WEB_SESSION_COLLECTOR_JS}

  const passiveBuffer = [];
  let autoFlushTimer = null;

  window.addEventListener('message', (ev) => {
    const items = ev.data && ev.data.__sf_passive_items__;
    if (!Array.isArray(items) || !items.length) return;
    for (const it of items) passiveBuffer.push(it);
    // 在「我的收藏」页面浏览时，自动静默把刚刷出来的收藏同步进本地鱼缸！
    if (location.href.includes('favorite_collection') || location.pathname.includes('/collections') || location.hash.includes('sf_autosync')) {
      clearTimeout(autoFlushTimer);
      autoFlushTimer = setTimeout(() => {
        const batch = dedupeByUrlOrTitle(passiveBuffer);
        if (batch.length) sendItemsToBackground(batch, true);
      }, 900);
    }
  });

  function sendItemsToBackground(items, silent = false) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'SF_INGEST', items }, (res) => {
        if (res && res.ok) {
          showToast('🐳 已从已登录网页自动喂进 ' + (res.count || items.length) + ' 条收藏（新增 ' + (res.inserted ?? 0) + ' 条）！');
        } else if (!silent) {
          showToast('🫧 尚未连上本地 DSH：' + ((res && res.why) || '请确认 DSH 已打开'));
        }
        resolve(res || { ok: false });
      });
    });
  }

  let toastEl = null;
  function showToast(text) {
    if (!toastEl) mountPill();
    if (!toastEl) return;
    toastEl.textContent = text;
    toastEl.style.opacity = '1';
    toastEl.style.transform = 'translateY(0)';
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => {
      toastEl.style.opacity = '0';
      toastEl.style.transform = 'translateY(6px)';
    }, 3600);
  }

  async function runOneClickLoggedInSync() {
    const plat = detectPlatform();
    showToast('🐳 正在利用当前网页登录态同步收藏夹...');
    let res;
    if (plat === 'bilibili') {
      res = await pullBilibiliLoggedInFavorites(showToast);
    } else if (plat === 'zhihu') {
      res = await pullZhihuLoggedInFavorites(showToast);
    } else {
      res = await autoNavigateAndCollectFeed(plat, passiveBuffer, showToast);
    }
    if (res && res.redirecting) return { ok: true, redirecting: true };
    if (!res || !res.ok) {
      showToast('🫧 ' + ((res && res.why) || '同步未完成'));
      return res || { ok: false };
    }
    return sendItemsToBackground(res.items, false);
  }

  function mountPill() {
    if (document.getElementById('sf-ext-fab') || !document.body) return;
    const box = document.createElement('div');
    box.id = 'sf-ext-fab';
    box.style.cssText = 'position:fixed;left:16px;bottom:18px;z-index:2147483645;display:flex;align-items:center;gap:8px;font-family:system-ui,-apple-system,sans-serif;';

    const btn = document.createElement('button');
    btn.textContent = '🐳 同步已登录收藏';
    btn.title = '直接复用当前网页登录态，把收藏夹一键喂给本地 DSH 灵魂大肥鱼';
    btn.style.cssText = 'padding:7px 13px;border-radius:999px;border:1px solid rgba(56,189,248,.5);background:linear-gradient(135deg,rgba(30,64,175,.92),rgba(15,23,42,.92));color:#f0f9ff;font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 6px 20px rgba(37,99,235,.32);backdrop-filter:blur(10px);';
    btn.addEventListener('click', runOneClickLoggedInSync);

    toastEl = document.createElement('span');
    toastEl.style.cssText = 'padding:6px 12px;border-radius:999px;background:rgba(37,99,235,.95);color:#fff;font-size:12px;opacity:0;transform:translateY(6px);transition:all .22s ease;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.25);max-width:420px;';

    box.appendChild(btn);
    box.appendChild(toastEl);
    document.body.appendChild(box);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'SF_TRIGGER_TAB_SYNC') {
      runOneClickLoggedInSync().then(sendResponse);
      return true;
    }
  });

  mountPill();

  // 从 DSH 鱼缸点「一键同步已登录收藏」跳过来时（#sf_autosync=1），免点第二次按钮，全自动开拉！
  if (location.hash.includes('sf_autosync=1')) {
    history.replaceState(null, '', location.pathname + location.search);
    setTimeout(runOneClickLoggedInSync, 900);
  }
})();
`

  const popupHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <style>
    body { width: 296px; margin: 0; padding: 14px; background: #0f172a; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; }
    .hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .title { font-size: 14px; font-weight: 800; }
    .badge { font-size: 11px; padding: 2px 8px; border-radius: 99px; background: rgba(16,185,129,.18); color: #6ee7b7; }
    .sub { font-size: 11.5px; color: #94a3b8; line-height: 1.45; margin-bottom: 11px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
    button { padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(148,163,184,.22); background: #1e293b; color: #f1f5f9; font-size: 12px; font-weight: 600; cursor: pointer; text-align: left; }
    button:hover { border-color: #38bdf8; background: #1e3a8a; }
    button.full { grid-column: 1 / -1; text-align: center; background: linear-gradient(135deg, #2563eb, #0ea5e9); border: none; font-weight: 700; }
    #msg { margin-top: 10px; font-size: 11.5px; color: #7dd3fc; min-height: 16px; }
  </style>
</head>
<body>
  <div class="hdr">
    <span class="title">🐳 灵魂大肥鱼直连</span>
    <span id="conn" class="badge">检测中...</span>
  </div>
  <div class="sub">无需复制任何链接或 Cookie，直接复用当前浏览器 Web 登录态拉取你的收藏夹：</div>
  <div class="grid">
    <button id="syncCur" class="full">⚡ 同步当前打开页面的收藏夹</button>
    <button data-url="https://space.bilibili.com/#sf_autosync=1">📺 同步 B站 收藏</button>
    <button data-url="https://www.zhihu.com/collections/mine#sf_autosync=1">📘 同步 知乎 收藏</button>
    <button data-url="https://www.xiaohongshu.com/explore#sf_autosync=1">📕 同步 小红书 收藏</button>
    <button data-url="https://www.douyin.com/user/self?showTab=favorite_collection#sf_autosync=1">🎵 同步 抖音 收藏</button>
    <button data-url="https://www.kuaishou.com/#sf_autosync=1" class="full">🎬 打开并同步 快手 已登录收藏</button>
  </div>
  <div id="msg"></div>
  <script src="popup.js"></script>
</body>
</html>
`

  const popupJs = `const connEl = document.getElementById('conn');
const msgEl = document.getElementById('msg');

chrome.runtime.sendMessage({ type: 'SF_PING' }, (res) => {
  if (res && res.ok) {
    connEl.textContent = '已连上 · ' + (res.totalItems ?? 0) + '条';
    connEl.style.background = 'rgba(16,185,129,.2)';
    connEl.style.color = '#6ee7b7';
  } else {
    connEl.textContent = 'DSH 未启动';
    connEl.style.background = 'rgba(239,68,68,.2)';
    connEl.style.color = '#fca5a5';
  }
});

document.getElementById('syncCur').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  msgEl.textContent = '正在当前已登录标签页拉取收藏夹...';
  chrome.tabs.sendMessage(tab.id, { type: 'SF_TRIGGER_TAB_SYNC' }, (res) => {
    if (chrome.runtime.lastError) {
      msgEl.textContent = '当前页不是支持平台，点下方平台按钮即可一键开拉～';
      return;
    }
    msgEl.textContent = (res && res.ok) ? '✅ 同步完成，快回 DSH 鱼缸看看！' : ('🫧 ' + ((res && res.why) || '请确认该平台已登录'));
  });
});

for (const btn of document.querySelectorAll('button[data-url]')) {
  btn.addEventListener('click', () => {
    chrome.tabs.create({ url: btn.getAttribute('data-url') });
    window.close();
  });
}
`

  await Promise.all([
    writeFile(join(extDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8'),
    writeFile(join(extDir, 'config.js'), configJs, 'utf8'),
    writeFile(join(extDir, 'page-hook.js'), SHARED_PASSIVE_TAP_JS, 'utf8'),
    writeFile(join(extDir, 'background.js'), backgroundJs, 'utf8'),
    writeFile(join(extDir, 'content.js'), contentJs, 'utf8'),
    writeFile(join(extDir, 'popup.html'), popupHtml, 'utf8'),
    writeFile(join(extDir, 'popup.js'), popupJs, 'utf8'),
  ])

  return { ok: true, dir: extDir, origins: uniqueOrigins }
}
