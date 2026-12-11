/**
 * client.js —— DSH 浏览器端「灵动 · 可爱 · 零配置 · 五大爆点全满版」水族箱与全局悬浮大肥鱼 (v1.2)
 *
 * 内置五大爆款机制 + 免导出直连本机书签：
 *   1. 吃灰爆绿藻 → 一刮刀秒变「超白空气缸」（强迫症清缸爽感 + 唤醒吃灰干货）
 *   2. 吃撑失鳔翻白肚皮仰泳 + SSR/UR 闪光变异 + 12 物种收集图鉴（支持自由换肤穿戴）
 *   3. 点水面任意处撒彩色鱼粮 → 大肥鱼转身游过去“啊呜”抢食 & 鼠标贴贴互动
 *   4. 大肥鱼偷发「赛博朋友圈」（可点赞、可回怼且大肥鱼当场傲娇回嘴）
 *   5. 4 套工位开缸造景（超白空气缸/古法荷花缸/赛博海底/雨林草缸）+ 纯代码 Web Audio 水流气泡 ASMR 白噪音
 *   6. 一键读取本机 Chrome / Edge 书签（免导出文件，点一下即连上你自己的真实收藏）
 */

window.__ModuleLoader__.load({
  id: 'dsh-soul-fish',
  factory: (require) => {
    const module = { exports: {} }
    const exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const { createElement: h, useCallback, useEffect, useMemo, useRef, useState } = React

    const API = '/soul-fish'
    const NS = 'sf'

    const TRAITS = [
      { key: 'geek', label: '求知极客', short: '极客', emoji: '⚡', color: '#3b82f6' },
      { key: 'builder', label: '搞钱事业', short: '搞钱', emoji: '🪙', color: '#f59e0b' },
      { key: 'foodie', label: '享乐干饭', short: '干饭', emoji: '🍜', color: '#f97316' },
      { key: 'otaku', label: '次元审美', short: '次元', emoji: '🎨', color: '#8b5cf6' },
      { key: 'cozy', label: '情绪治愈', short: '治愈', emoji: '🌿', color: '#10b981' },
      { key: 'chaos', label: '混沌吃瓜', short: '吃瓜', emoji: '🎭', color: '#ec4899' },
    ]

    const THEMES = [
      { id: 'air', label: '🫧 空气缸', decorLeft: '🫧', decorRight: '💎' },
      { id: 'ancient', label: '🪷 古法缸', decorLeft: '🪷', decorRight: '🎋' },
      { id: 'cyber', label: '🌃 赛博海', decorLeft: '⚡', decorRight: '🔮' },
      { id: 'rainforest', label: '🌿 雨林缸', decorLeft: '🌿', decorRight: '🪸' },
    ]

    const RARITY_COLOR = {
      N: '#94a3b8',
      R: '#3b82f6',
      SSR: '#ec4899',
      UR: '#f59e0b',
    }

    const PLAT_NAME = {
      bilibili: 'B站',
      zhihu: '知乎',
      xiaohongshu: '小红书',
      douyin: '抖音',
      kuaishou: '快手',
      youtube: 'YouTube',
      spotify: 'Spotify',
      github: 'GitHub',
      reddit: 'Reddit',
      twitter: 'X',
      bookmark: '书签',
      manual: '随手喂',
    }

    async function api(path, body) {
      try {
        const res = await fetch(API + path, body === undefined ? {} : {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
        return await res.json()
      } catch (err) {
        return { ok: false, why: String(err?.message ?? '网络开小差了') }
      }
    }

    /* ============================================================
     * 纯代码 Web Audio 鱼缸水流气泡白噪音 & 抢食/刮缸清脆音效（0 音频文件体积）
     * ============================================================ */

    const soundEngine = (() => {
      let ctx = null
      let ambientNodes = null

      function getCtx() {
        if (typeof window === 'undefined') return null
        const AC = window.AudioContext || window.webkitAudioContext
        if (!AC) return null
        if (!ctx) ctx = new AC()
        if (ctx.state === 'suspended') ctx.resume().catch(() => {})
        return ctx
      }

      function playBubblePop() {
        const ac = getCtx()
        if (!ac) return
        try {
          const osc = ac.createOscillator()
          const gain = ac.createGain()
          osc.type = 'sine'
          const now = ac.currentTime
          osc.frequency.setValueAtTime(380, now)
          osc.frequency.exponentialRampToValueAtTime(790, now + 0.09)
          gain.gain.setValueAtTime(0.08, now)
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
          osc.connect(gain)
          gain.connect(ac.destination)
          osc.start(now)
          osc.stop(now + 0.12)
        } catch { /* ignore */ }
      }

      function playScrapeSparkle() {
        const ac = getCtx()
        if (!ac) return
        try {
          const notes = [523.25, 659.25, 783.99, 1046.5]
          notes.forEach((freq, idx) => {
            const osc = ac.createOscillator()
            const gain = ac.createGain()
            osc.type = 'triangle'
            const t = ac.currentTime + idx * 0.065
            osc.frequency.setValueAtTime(freq, t)
            gain.gain.setValueAtTime(0.07, t)
            gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22)
            osc.connect(gain)
            gain.connect(ac.destination)
            osc.start(t)
            osc.stop(t + 0.24)
          })
        } catch { /* ignore */ }
      }

      function toggleAmbient(enable) {
        if (!enable) {
          if (ambientNodes) {
            clearInterval(ambientNodes.bubbleTimer)
            try { ambientNodes.src.stop() } catch { /* ignore */ }
            try { ambientNodes.gain.disconnect() } catch { /* ignore */ }
            ambientNodes = null
          }
          return false
        }
        if (ambientNodes) return true
        const ac = getCtx()
        if (!ac) return false
        try {
          // 生成 2 秒循环柔和溪流粉红/棕噪底声
          const bufferSize = ac.sampleRate * 2
          const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate)
          const data = buffer.getChannelData(0)
          let lastOut = 0
          for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1
            data[i] = (lastOut + 0.02 * white) / 1.02
            lastOut = data[i]
            data[i] *= 1.8
          }
          const src = ac.createBufferSource()
          src.buffer = buffer
          src.loop = true

          const filter = ac.createBiquadFilter()
          filter.type = 'bandpass'
          filter.frequency.value = 420
          filter.Q.value = 0.7

          const gain = ac.createGain()
          gain.gain.value = 0.035

          src.connect(filter)
          filter.connect(gain)
          gain.connect(ac.destination)
          src.start()

          const bubbleTimer = setInterval(() => {
            if (Math.random() < 0.55) playBubblePop()
          }, 2600)

          ambientNodes = { src, gain, bubbleTimer }
          return true
        } catch {
          return false
        }
      }

      return {
        playBubblePop,
        playScrapeSparkle,
        toggleAmbient,
        isAmbientOn: () => Boolean(ambientNodes),
      }
    })()

    const CSS = `
      .sf-wrap{font-size:13px;line-height:1.65;color:inherit}
      .sf-nav{display:flex;gap:8px;margin:4px 0 14px;flex-wrap:wrap;align-items:center}
      .sf-tab{padding:6px 15px;border-radius:999px;border:1px solid rgba(128,128,128,.22);background:rgba(128,128,128,.04);color:inherit;cursor:pointer;font-size:12.5px;transition:all .18s cubic-bezier(.34,1.56,.64,1)}
      .sf-tab:hover{transform:translateY(-1px);background:rgba(128,128,128,.1)}
      .sf-tab.on{background:linear-gradient(135deg,rgba(59,130,246,.2),rgba(139,92,246,.18));border-color:rgba(59,130,246,.55);color:#3b82f6;font-weight:600;box-shadow:0 3px 12px rgba(59,130,246,.14)}
      .sf-card{border:1px solid rgba(128,128,128,.18);border-radius:18px;padding:15px;margin-bottom:12px;background:rgba(128,128,128,.03)}
      /* 四套工位开缸造景主题 */
      .sf-tank{position:relative;overflow:hidden;border-radius:22px;padding:16px;margin-bottom:12px;border:1.5px solid rgba(96,165,250,.35);transition:all .28s ease}
      .sf-tank.theme-air{background:linear-gradient(165deg,rgba(224,242,254,.24) 0%,rgba(56,189,248,.11) 52%,rgba(186,230,253,.18) 100%);border-color:rgba(56,189,248,.48);box-shadow:0 6px 26px rgba(56,189,248,.1) inset}
      .sf-tank.theme-ancient{background:linear-gradient(165deg,rgba(20,83,45,.22) 0%,rgba(13,148,136,.14) 55%,rgba(120,113,108,.18) 100%);border-color:rgba(45,212,191,.38)}
      .sf-tank.theme-cyber{background:linear-gradient(165deg,rgba(15,23,42,.72) 0%,rgba(49,46,129,.52) 52%,rgba(112,26,117,.38) 100%);border-color:rgba(34,211,238,.48);color:#f8fafc}
      .sf-tank.theme-rainforest{background:linear-gradient(165deg,rgba(6,78,59,.28) 0%,rgba(16,185,129,.15) 55%,rgba(101,163,13,.16) 100%);border-color:rgba(52,211,153,.42)}
      .sf-tank.dropping{border-color:#38bdf8;border-style:dashed;box-shadow:0 0 0 4px rgba(56,189,248,.22) inset;transform:scale(1.006)}
      /* 吃灰爆绿藻层 & 刮刀清缸动画 */
      .sf-algae-overlay{position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 10% 15%,rgba(101,163,13,.32),transparent 36%),radial-gradient(circle at 88% 82%,rgba(77,124,15,.34),transparent 40%),radial-gradient(circle at 85% 16%,rgba(132,204,22,.24),transparent 32%);border:3px solid rgba(132,204,22,.32);border-radius:21px;z-index:3;transition:opacity .4s}
      .sf-wiper{position:absolute;top:-10%;bottom:-10%;width:38px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.88),rgba(56,189,248,.4),transparent);transform:skewX(-14deg);z-index:9;pointer-events:none;animation:sf-wipe-across .78s cubic-bezier(.22,1,.36,1) forwards}
      @keyframes sf-wipe-across{0%{left:-12%}100%{left:112%}}
      /* 可点击撒粮抢食水域舞台 */
      .sf-water-stage{position:relative;height:164px;border-radius:16px;margin:8px 0 10px;background:rgba(255,255,255,.04);border:1px dashed rgba(148,163,184,.2);cursor:crosshair;overflow:hidden;user-select:none}
      .sf-water-hint{position:absolute;right:10px;bottom:6px;font-size:11px;opacity:.52;pointer-events:none}
      .sf-swimmer{position:absolute;transform:translate(-50%,-50%);transition:left .72s cubic-bezier(.22,1,.36,1),top .65s cubic-bezier(.22,1,.36,1);z-index:4}
      .sf-pellet{position:absolute;transform:translate(-50%,-50%);font-size:15px;pointer-events:none;z-index:3;animation:sf-pellet-sink 2.2s ease-in-out infinite}
      .sf-ripple{position:absolute;width:24px;height:12px;border-radius:50%;border:1.5px solid rgba(56,189,248,.75);transform:translate(-50%,-50%);pointer-events:none;animation:sf-ripple-out .65s ease-out forwards}
      @keyframes sf-pellet-sink{0%,100%{margin-top:0}50%{margin-top:5px}}
      @keyframes sf-ripple-out{0%{transform:translate(-50%,-50%) scale(.4);opacity:1}100%{transform:translate(-50%,-50%) scale(2.1);opacity:0}}
      .sf-drop-mask{position:absolute;inset:0;background:rgba(14,165,233,.18);backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:700;color:#0284c7;z-index:10;pointer-events:none}
      .sf-kelp{position:absolute;bottom:0;opacity:.34;pointer-events:none;animation:sf-sway 4.2s ease-in-out infinite;transform-origin:bottom center}
      .sf-bubble-bg{position:absolute;border-radius:50%;border:1px solid rgba(125,211,252,.45);background:rgba(255,255,255,.14);pointer-events:none;animation:sf-rise 5.8s ease-in infinite}
      @keyframes sf-sway{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(6deg)}}
      @keyframes sf-rise{0%{transform:translateY(14px) scale(.7);opacity:0}25%{opacity:.68}100%{transform:translateY(-130px) scale(1.15);opacity:0}}
      .sf-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .sf-grow{flex:1;min-width:0}
      .sf-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}
      .sf-dex-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:10px;margin-top:10px}
      .sf-dex-item{border:1px solid rgba(128,128,128,.2);border-radius:14px;padding:10px;background:rgba(128,128,128,.03);transition:all .16s}
      .sf-dex-item.locked{opacity:.55;filter:grayscale(.4)}
      .sf-dex-item.equipped{border-color:#3b82f6;background:rgba(59,130,246,.08);box-shadow:0 3px 12px rgba(59,130,246,.12)}
      .sf-moment{border:1px solid rgba(128,128,128,.18);border-radius:16px;padding:12px 14px;margin-top:10px;background:rgba(128,128,128,.025)}
      .sf-btn{border-radius:999px;padding:6px 14px;border:1px solid rgba(128,128,128,.26);background:rgba(128,128,128,.04);color:inherit;cursor:pointer;font-size:12px;transition:all .16s cubic-bezier(.34,1.56,.64,1);display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
      .sf-btn:hover:not(:disabled){transform:translateY(-1px) scale(1.02);background:rgba(128,128,128,.12)}
      .sf-btn:active:not(:disabled){transform:scale(.96)}
      .sf-btn.primary{background:linear-gradient(135deg,#3b82f6,#2563eb);border-color:#2563eb;color:#fff;font-weight:600;box-shadow:0 4px 12px rgba(37,99,235,.24)}
      .sf-btn.warm{background:linear-gradient(135deg,#f472b6,#ec4899);border-color:#ec4899;color:#fff;font-weight:600;box-shadow:0 4px 12px rgba(236,72,153,.22)}
      .sf-btn.green{background:linear-gradient(135deg,#10b981,#059669);border-color:#059669;color:#fff;font-weight:600;box-shadow:0 4px 12px rgba(16,185,129,.25)}
      .sf-btn.soft{background:rgba(59,130,246,.12);border-color:rgba(59,130,246,.35);color:#3b82f6;font-weight:500}
      .sf-btn.danger{color:#ef4444;border-color:rgba(239,68,68,.35)}
      .sf-btn:disabled{opacity:.45;cursor:not-allowed;transform:none}
      .sf-badge{display:inline-flex;align-items:center;gap:4px;font-size:11px;padding:2px 9px;border-radius:999px;border:1px solid rgba(128,128,128,.24);background:rgba(128,128,128,.06)}
      .sf-speech{position:relative;padding:9px 13px;border-radius:15px;background:rgba(255,255,255,.55);border:1px solid rgba(96,165,250,.32);font-size:12.6px;backdrop-filter:blur(6px);z-index:5}
      @media (prefers-color-scheme: dark){.sf-speech{background:rgba(15,23,42,.56)}}
      .sf-bar{height:8px;border-radius:999px;background:rgba(128,128,128,.16);overflow:hidden;margin-top:5px}
      .sf-bar > i{display:block;height:100%;border-radius:999px;transition:width .45s cubic-bezier(.34,1.56,.64,1)}
      .sf-input,.sf-area,.sf-select{width:100%;box-sizing:border-box;border:1px solid rgba(128,128,128,.26);border-radius:12px;padding:8px 12px;background:rgba(128,128,128,.03);color:inherit;font-size:12.5px;font-family:inherit;transition:border-color .15s}
      .sf-input:focus,.sf-area:focus{outline:none;border-color:#3b82f6}
      .sf-omnibox{display:flex;gap:8px;align-items:center;padding:6px;border-radius:999px;border:1.5px solid rgba(59,130,246,.32);background:rgba(128,128,128,.03)}
      .sf-omnibox input{border:none;background:transparent;flex:1;min-width:0;padding:5px 10px;color:inherit;font-size:12.5px;outline:none}
      .sf-label{font-size:12px;font-weight:600;opacity:.82;margin:10px 0 5px}
      .sf-hint{font-size:11.5px;opacity:.64;margin-top:4px}
      .sf-kv{display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px dashed rgba(128,128,128,.15)}
      .sf-code{font-family:ui-monospace,Consolas,monospace;font-size:11.5px;padding:8px 11px;border-radius:12px;background:rgba(128,128,128,.08);word-break:break-all;white-space:pre-wrap}
      .sf-gene-line{font-family:ui-monospace,Consolas,monospace;font-size:11.5px;padding:8px 11px;border-radius:12px;background:rgba(128,128,128,.08);white-space:nowrap;overflow-x:auto}
      .sf-toast{position:fixed;right:24px;top:18px;z-index:9995;padding:9px 16px;border-radius:999px;background:linear-gradient(135deg,#1d4ed8,#4f46e5);color:#fff;font-size:12.5px;font-weight:500;box-shadow:0 8px 24px rgba(37,99,235,.35);pointer-events:none}
      /* 胖鲸鱼灵动与失鳔翻肚动画 */
      .sf-whale-wrap{position:relative;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;user-select:none}
      .sf-whale-svg .sf-tail{transform-origin:32px 62px;animation:sf-wag 1.45s ease-in-out infinite}
      .sf-whale-svg.excited .sf-tail{animation-duration:.38s}
      .sf-whale-svg .sf-flipper{transform-origin:72px 76px;animation:sf-flap 1.8s ease-in-out infinite}
      .sf-whale-svg .sf-body-bob{animation:sf-bob 2.7s ease-in-out infinite}
      .sf-whale-svg.belly-up .sf-body-bob{transform-origin:72px 58px;animation:sf-belly-float 2.9s ease-in-out infinite}
      .sf-whale-svg.squish{animation:sf-squish .52s cubic-bezier(.34,1.56,.64,1)}
      .sf-spout{animation:sf-spout-pop 1.8s ease-in-out infinite;transform-origin:78px 25px}
      .sf-particle{position:absolute;pointer-events:none;font-size:16px;animation:sf-fly-up .95s ease-out forwards}
      @keyframes sf-wag{0%,100%{transform:rotate(-10deg)}50%{transform:rotate(12deg)}}
      @keyframes sf-flap{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(11deg)}}
      @keyframes sf-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4.5px)}}
      @keyframes sf-belly-float{0%,100%{transform:rotate(180deg) translateY(3px)}50%{transform:rotate(174deg) translateY(-4px)}}
      @keyframes sf-squish{0%{transform:scale(1,1)}30%{transform:scale(1.16,.84)}65%{transform:scale(.93,1.08)}100%{transform:scale(1,1)}}
      @keyframes sf-spout-pop{0%,100%{transform:scale(.88);opacity:.65}50%{transform:scale(1.12);opacity:1}}
      @keyframes sf-fly-up{0%{transform:translate(0,0) scale(.6);opacity:1}100%{transform:translate(var(--dx,8px),-44px) scale(1.25);opacity:0}}
      /* 全局角落真鱼悬浮窗 */
      .sf-corner-root{position:fixed;z-index:9990;display:flex;flex-direction:column;align-items:center;gap:4px;user-select:none}
      .sf-corner-fishbox{position:relative;cursor:grab;padding:4px 8px;border-radius:24px;background:radial-gradient(circle at 50% 45%,rgba(59,130,246,.16),rgba(15,23,42,.55));border:1px solid rgba(147,197,253,.32);backdrop-filter:blur(10px);box-shadow:0 8px 26px rgba(15,23,42,.28);transition:transform .18s,box-shadow .18s}
      .sf-corner-fishbox:hover{transform:translateY(-2px) scale(1.04);box-shadow:0 12px 30px rgba(37,99,235,.32)}
      .sf-corner-fishbox.dropping{border:2px dashed #38bdf8;transform:scale(1.12)}
      .sf-corner-actions{display:flex;gap:4px;opacity:0;pointer-events:none;transform:translateY(4px);transition:all .18s ease}
      .sf-corner-root:hover .sf-corner-actions,.sf-corner-root.open .sf-corner-actions{opacity:1;pointer-events:auto;transform:translateY(0)}
      .sf-mini-pill{padding:3px 9px;border-radius:999px;border:1px solid rgba(147,197,253,.38);background:rgba(15,23,42,.86);color:#f0f9ff;font-size:11px;cursor:pointer;backdrop-filter:blur(8px)}
      .sf-mini-pill:hover{background:#2563eb}
      .sf-corner-bubble{max-width:225px;padding:8px 12px;border-radius:15px;background:rgba(15,23,42,.9);border:1px solid rgba(147,197,253,.35);color:#f8fafc;font-size:11.5px;line-height:1.45;box-shadow:0 8px 22px rgba(0,0,0,.28)}
      .sf-corner-feedpop{display:flex;gap:5px;padding:6px;border-radius:999px;background:rgba(15,23,42,.94);border:1px solid rgba(96,165,250,.5);box-shadow:0 8px 24px rgba(0,0,0,.35);width:240px}
      .sf-corner-feedpop input{flex:1;min-width:0;border:none;background:transparent;color:#fff;font-size:11.5px;padding:2px 8px;outline:none}
    `

    function ensureStyles() {
      if (typeof document === 'undefined' || document.getElementById('sf-style-tag')) return
      const el = document.createElement('style')
      el.id = 'sf-style-tag'
      el.textContent = CSS
      document.head.appendChild(el)
    }

    function isNightNow() {
      const hr = new Date().getHours()
      return hr >= 23 || hr < 6
    }

    /* ============================================================
     * Q 版圆滚滚果冻胖鲸鱼 SVG（支持正常泳姿 + 失鳔翻白肚皮仰泳 + SSR 幻彩光晕）
     * ============================================================ */

    function CuteWhaleSvg({
      fish,
      size = 136,
      faceMode = 'auto',
      squishing = false,
      pupil = { x: 0, y: 0 },
      blinking = false,
      flipX = false,
    }) {
      const uid = useMemo(() => `sfw_${Math.random().toString(36).slice(2, 8)}`, [])
      const app = fish?.appearance || {}
      const pal = app.palette || { primary: '#3b82f6', belly: '#eff6ff', fin: '#60a5fa', accent: '#38bdf8' }
      const chub = Number(app.chubbiness || 1.06)
      const hatId = app.hat?.id || 'bubble'
      const propIcon = app.prop?.icon || ''
      const halo = app.aura === 'soul_halo' || app.rarity === 'SSR' || app.rarity === 'UR'
      const bellyUp = Boolean(app.bellyUp) && faceMode !== 'eating'

      const effectiveFace = bellyUp
        ? 'dizzy'
        : (faceMode !== 'auto'
            ? faceMode
            : (isNightNow() && fish?.mood !== 'smug' ? 'sleepy' : (fish?.mood === 'smug' ? 'smug' : 'normal')))

      const excited = effectiveFace === 'happy' || effectiveFace === 'eating' || squishing

      const renderHat = () => {
        if (bellyUp) return null
        if (hatId === 'cyber_visor') {
          return h('g', null,
            h('rect', { x: 82, y: 44, width: 28, height: 11, rx: 5.5, fill: '#06b6d4', opacity: 0.85, stroke: '#e0f2fe', strokeWidth: 1.3 }),
            h('line', { x1: 86, y1: 49.5, x2: 105, y2: 49.5, stroke: '#fff', strokeWidth: 1.5, strokeLinecap: 'round' }),
          )
        }
        if (hatId === 'gold_crown') {
          return h('polygon', { points: '65,30 70,17 77,26 84,15 91,26 97,18 99,30', fill: '#fbbf24', stroke: '#fef08a', strokeWidth: 1.3, strokeLinejoin: 'round' })
        }
        if (hatId === 'chef_beret') {
          return h('g', null,
            h('ellipse', { cx: 80, cy: 22, rx: 16, ry: 9.5, fill: '#ffffff', stroke: '#e2e8f0', strokeWidth: 1.2 }),
            h('rect', { x: 68, y: 27, width: 24, height: 5, rx: 2.5, fill: '#f8fafc', stroke: '#cbd5e1', strokeWidth: 1 }),
          )
        }
        if (hatId === 'headphone_neko') {
          return h('g', null,
            h('path', { d: 'M64 44 Q80 17 96 44', stroke: '#f0abfc', strokeWidth: 3.5, fill: 'none', strokeLinecap: 'round' }),
            h('polygon', { points: '65,31 70,19 76,28', fill: '#f472b6' }),
            h('polygon', { points: '84,28 90,19 95,31', fill: '#f472b6' }),
            h('circle', { cx: 64, cy: 46, r: 5.5, fill: '#c084fc' }),
          )
        }
        if (hatId === 'sprout_leaf') {
          return h('g', null,
            h('path', { d: 'M80 30 Q80 19 80 16', stroke: '#10b981', strokeWidth: 2.4, fill: 'none', strokeLinecap: 'round' }),
            h('ellipse', { cx: 73.5, cy: 16.5, rx: 6.5, ry: 3.6, transform: 'rotate(-22 73.5 16.5)', fill: '#34d399' }),
            h('ellipse', { cx: 86.5, cy: 16.5, rx: 6.5, ry: 3.6, transform: 'rotate(22 86.5 16.5)', fill: '#10b981' }),
          )
        }
        if (hatId === 'detective_cap') {
          return h('g', null,
            h('path', { d: 'M63 30 Q80 15 97 30 Z', fill: '#b45309' }),
            h('ellipse', { cx: 82, cy: 30, rx: 21, ry: 3.8, fill: '#78350f' }),
          )
        }
        return h('g', { className: 'sf-spout' },
          h('path', { d: 'M78 28 Q73 17 67 21', stroke: pal.accent, strokeWidth: 2, strokeLinecap: 'round', fill: 'none' }),
          h('path', { d: 'M80 28 Q85 17 91 21', stroke: pal.accent, strokeWidth: 2, strokeLinecap: 'round', fill: 'none' }),
          h('circle', { cx: 79, cy: 14, r: 2.5, fill: pal.accent, opacity: 0.85 }),
        )
      }

      const renderFace = () => {
        if (effectiveFace === 'dizzy') {
          // 吃撑失鳔翻肚皮的呆萌蚊香圈圈眼 @_@
          return h('g', null,
            h('circle', { cx: 95, cy: 50, r: 6.2, fill: '#ffffff', stroke: '#0f172a', strokeWidth: 1.8 }),
            h('circle', { cx: 95, cy: 50, r: 2.6, fill: 'none', stroke: '#0f172a', strokeWidth: 1.6 }),
            h('ellipse', { cx: 89, cy: 58, rx: 6, ry: 3.2, fill: '#fb7185', opacity: 0.78 }),
            h('path', { d: 'M100 60 Q104 56 108 60', stroke: '#0f172a', strokeWidth: 2, strokeLinecap: 'round', fill: 'none' }),
          )
        }
        if (effectiveFace === 'happy') {
          return h('g', null,
            h('path', { d: 'M89 51 Q95 44 101 51', stroke: '#0f172a', strokeWidth: 2.6, strokeLinecap: 'round', fill: 'none' }),
            h('ellipse', { cx: 90, cy: 59, rx: 6.2, ry: 3.5, fill: '#fb7185', opacity: 0.72 }),
            h('path', { d: 'M99 59 Q104 65 109 59', stroke: '#0f172a', strokeWidth: 2.2, strokeLinecap: 'round', fill: 'none' }),
          )
        }
        if (effectiveFace === 'eating') {
          return h('g', null,
            h('circle', { cx: 95, cy: 49, r: 6.4, fill: '#0f172a' }),
            h('circle', { cx: 97, cy: 46.8, r: 2.5, fill: '#ffffff' }),
            h('circle', { cx: 93, cy: 51.5, r: 1.2, fill: '#ffffff' }),
            h('ellipse', { cx: 89, cy: 58, rx: 5.8, ry: 3.2, fill: '#fb7185', opacity: 0.65 }),
            h('ellipse', { cx: 105, cy: 61, rx: 5.5, ry: 6.8, fill: '#881337' }),
            h('ellipse', { cx: 104.5, cy: 64.5, rx: 3.8, ry: 2.6, fill: '#fb7185' }),
          )
        }
        if (effectiveFace === 'sleepy') {
          return h('g', null,
            h('path', { d: 'M90 52 Q95 55 100 52', stroke: '#0f172a', strokeWidth: 2.3, strokeLinecap: 'round', fill: 'none' }),
            h('ellipse', { cx: 90, cy: 59, rx: 5.5, ry: 3, fill: '#f472b6', opacity: 0.5 }),
            h('circle', { cx: 104, cy: 61, r: 2.2, fill: '#0f172a', opacity: 0.65 }),
            h('text', { x: 108, y: 34, fontSize: 12, fill: pal.accent, fontWeight: 700 }, 'zZz'),
          )
        }
        if (effectiveFace === 'smug') {
          return h('g', null,
            h('circle', { cx: 95, cy: 51, r: 5.6, fill: '#ffffff' }),
            h('circle', { cx: 96.8 + pupil.x * 0.5, cy: 51.2, r: 3.2, fill: '#0f172a' }),
            h('circle', { cx: 97.8, cy: 49.8, r: 1.1, fill: '#ffffff' }),
            h('rect', { x: 88.5, y: 44.5, width: 13, height: 5.2, fill: pal.primary }),
            h('line', { x1: 89, y1: 49.5, x2: 101.5, y2: 48.5, stroke: '#0f172a', strokeWidth: 2, strokeLinecap: 'round' }),
            h('ellipse', { cx: 90, cy: 59, rx: 5.8, ry: 3.1, fill: '#fb7185', opacity: 0.72 }),
            h('path', { d: 'M99 60 Q105 62 108.5 57.5', stroke: '#0f172a', strokeWidth: 2, strokeLinecap: 'round', fill: 'none' }),
          )
        }

        return h('g', null,
          blinking
            ? h('path', { d: 'M89.5 51 Q95.5 54 101.5 51', stroke: '#0f172a', strokeWidth: 2.4, strokeLinecap: 'round', fill: 'none' })
            : h('g', null,
              h('circle', { cx: 95.5, cy: 50.5, r: 6.4, fill: '#0f172a' }),
              h('circle', { cx: 95.5 + pupil.x, cy: 50.5 + pupil.y, r: 5.2, fill: '#1e1b4b' }),
              h('circle', { cx: 97.4 + pupil.x * 0.7, cy: 48.2 + pupil.y * 0.7, r: 2.3, fill: '#ffffff' }),
              h('circle', { cx: 93.4 + pupil.x * 0.5, cy: 52.8 + pupil.y * 0.5, r: 1.1, fill: '#ffffff', opacity: 0.9 }),
            ),
          h('ellipse', { cx: 89.5, cy: 58.8, rx: 5.8, ry: 3.2, fill: '#fb7185', opacity: app.paradoxCheek ? 0.8 : 0.55 }),
          h('path', { d: 'M100 59.5 Q102.5 62.5 105 59.8 Q107.5 62.5 109.5 59.2', stroke: '#0f172a', strokeWidth: 1.9, strokeLinecap: 'round', fill: 'none' }),
        )
      }

      const topY = Math.round(29 - (chub - 1) * 14)
      const botY = Math.round(86 + (chub - 1) * 14)

      return h('svg', {
        className: `sf-whale-svg${excited ? ' excited' : ''}${squishing ? ' squish' : ''}${bellyUp ? ' belly-up' : ''}`,
        width: size,
        height: Math.round(size * 0.8),
        viewBox: '0 0 140 112',
        fill: 'none',
        style: flipX ? { transform: 'scaleX(-1)' } : undefined,
      },
        h('defs', null,
          h('linearGradient', { id: `${uid}_body`, x1: '30', y1: '24', x2: '105', y2: '90', gradientUnits: 'userSpaceOnUse' },
            h('stop', { offset: '0%', stopColor: pal.accent }),
            h('stop', { offset: '48%', stopColor: pal.primary }),
            h('stop', { offset: '100%', stopColor: app.speciesId === 'rainbow_prism' ? '#ec4899' : pal.primary }),
          ),
          h('linearGradient', { id: `${uid}_belly`, x1: '45', y1: '62', x2: '95', y2: '92', gradientUnits: 'userSpaceOnUse' },
            h('stop', { offset: '0%', stopColor: '#ffffff' }),
            h('stop', { offset: '100%', stopColor: pal.belly || '#dbeafe' }),
          ),
        ),
        halo
          ? h('ellipse', { cx: 75, cy: 58, rx: 56, ry: 41, stroke: pal.accent, strokeWidth: 2, strokeDasharray: '6 5', opacity: 0.65 })
          : null,
        h('g', { className: 'sf-body-bob' },
          h('g', { className: 'sf-tail' },
            h('path', {
              d: 'M33 60 C21 52, 11 39, 16 35 C22 31, 30 46, 34 56 C30 66, 22 81, 16 77 C11 73, 21 64, 33 60 Z',
              fill: pal.fin,
            }),
          ),
          h('path', {
            d: `M 31 60 C 31 ${topY}, 115 ${topY - 2}, 115 59 C 115 ${botY}, 31 ${botY + 2}, 31 60 Z`,
            fill: `url(#${uid}_body)`,
          }),
          h('path', {
            d: `M 36 65 C 54 62, 94 63, 113 64 C 107 ${botY - 2}, 44 ${botY - 1}, 36 65 Z`,
            fill: `url(#${uid}_belly)`,
            opacity: 0.95,
          }),
          h('ellipse', { cx: 68, cy: 38, rx: 16, ry: 5.2, transform: 'rotate(-10 68 38)', fill: '#ffffff', opacity: 0.34 }),
          h('circle', { cx: 48, cy: 44, r: 3, fill: '#ffffff', opacity: 0.25 }),
          renderFace(),
          h('g', { className: 'sf-flipper' },
            h('ellipse', { cx: 72, cy: 74, rx: 11, ry: 6.2, transform: 'rotate(25 72 74)', fill: pal.fin }),
          ),
          renderHat(),
          !bellyUp && propIcon && app.prop?.id !== 'none'
            ? h('text', { x: 105, y: 84, fontSize: '18' }, propIcon)
            : null,
        ),
      )
    }

    function InteractiveWhale({ fish, size = 136, forceFace = 'auto', flipX = false, onClick }) {
      const boxRef = useRef(null)
      const [blinking, setBlinking] = useState(false)
      const [pupil, setPupil] = useState({ x: 0, y: 0 })
      const [squishing, setSquishing] = useState(false)
      const [tempFace, setTempFace] = useState('')
      const [particles, setParticles] = useState([])

      useEffect(() => {
        let alive = true
        let t1 = null
        let t2 = null
        const loop = () => {
          t1 = setTimeout(() => {
            if (!alive) return
            setBlinking(true)
            t2 = setTimeout(() => {
              if (!alive) return
              setBlinking(false)
              loop()
            }, 150)
          }, 3200 + Math.random() * 2400)
        }
        loop()
        return () => { alive = false; clearTimeout(t1); clearTimeout(t2) }
      }, [])

      useEffect(() => {
        const onMove = (e) => {
          const rect = boxRef.current?.getBoundingClientRect?.()
          if (!rect) return
          const cx = rect.left + rect.width * 0.65
          const cy = rect.top + rect.height * 0.48
          const angle = Math.atan2(e.clientY - cy, e.clientX - cx)
          const dist = Math.min(2.2, Math.hypot(e.clientX - cx, e.clientY - cy) / 70)
          setPupil({ x: Math.cos(angle) * dist * (flipX ? -1 : 1), y: Math.sin(angle) * dist })
        }
        window.addEventListener('mousemove', onMove, { passive: true })
        return () => window.removeEventListener('mousemove', onMove)
      }, [flipX])

      const triggerBounce = (emoji = '💗', face = 'happy') => {
        setSquishing(false)
        requestAnimationFrame(() => setSquishing(true))
        setTempFace(face)
        const pid = `${Date.now()}_${Math.random()}`
        const dx = `${Math.round((Math.random() - 0.5) * 34)}px`
        setParticles((prev) => [...prev.slice(-4), { id: pid, emoji, dx }])
        setTimeout(() => setSquishing(false), 540)
        setTimeout(() => setTempFace(''), 1300)
        setTimeout(() => setParticles((prev) => prev.filter((p) => p.id !== pid)), 950)
      }

      const activeFace = forceFace !== 'auto' ? forceFace : (tempFace || 'auto')

      return h('div', {
        ref: boxRef,
        className: 'sf-whale-wrap',
        onClick: (e) => {
          e.stopPropagation()
          triggerBounce('💗', 'happy')
          onClick?.()
        },
      },
        h(CuteWhaleSvg, { fish, size, faceMode: activeFace, squishing, pupil, blinking, flipX }),
        particles.map((p) =>
          h('span', {
            key: p.id,
            className: 'sf-particle',
            style: { top: '10%', right: '20%', '--dx': p.dx },
          }, p.emoji)),
      )
    }

    function SixDimRadar({ dimensions = {}, size = 228 }) {
      const cx = size / 2
      const cy = size / 2
      const R = size * 0.33
      const pt = (idx, ratio) => {
        const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / 6
        return [cx + R * ratio * Math.cos(angle), cy + R * ratio * Math.sin(angle)]
      }
      const maxVal = Math.max(35, ...TRAITS.map((t) => Number(dimensions[t.key] || 0)))
      const polyPoints = TRAITS.map((t, i) => {
        const val = Number(dimensions[t.key] || 0)
        const ratio = Math.max(0.14, Math.min(1, val / maxVal))
        return pt(i, ratio).map((n) => n.toFixed(1)).join(',')
      }).join(' ')

      return h('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}` },
        [0.35, 0.7, 1].map((lv) =>
          h('polygon', {
            key: lv,
            points: TRAITS.map((_, i) => pt(i, lv).map((n) => n.toFixed(1)).join(',')).join(' '),
            fill: 'none',
            stroke: 'rgba(148,163,184,0.22)',
            strokeWidth: 1,
          }),
        ),
        h('polygon', {
          points: polyPoints,
          fill: 'rgba(59,130,246,0.24)',
          stroke: '#3b82f6',
          strokeWidth: 2.4,
          strokeLinejoin: 'round',
        }),
        TRAITS.map((t, i) => {
          const [lx, ly] = pt(i, 1.28)
          const val = Number(dimensions[t.key] || 0)
          return h('text', {
            key: t.key,
            x: lx,
            y: ly,
            textAnchor: 'middle',
            dominantBaseline: 'middle',
            fontSize: 11.5,
            fontWeight: 600,
            fill: 'currentColor',
          }, `${t.emoji}${t.short} ${val}%`)
        }),
      )
    }

    /* ============================================================
     * 大肥鱼赛博朋友圈卡片流组件（支持点赞、回怼、刷新动态）
     * ============================================================ */

    function CyberMomentsCard({ moments = [], onNewMoment, onLike, onReply, busy }) {
      const [replyingId, setReplyingId] = useState('')
      const [replyText, setReplyText] = useState('')

      return h('div', { className: 'sf-card' },
        h('div', { className: 'sf-row' },
          h('strong', null, '📱 大肥鱼的赛博朋友圈（每次吃饱收藏都会偷发动态吐槽你）'),
          h('button', { className: 'sf-btn soft', style: { marginLeft: 'auto' }, disabled: busy, onClick: onNewMoment }, '✨ 让它发一条'),
        ),
        moments.length
          ? moments.slice(0, 4).map((m) =>
            h('div', { key: m.id, className: 'sf-moment' },
              h('div', { className: 'sf-row' },
                h('span', { style: { fontSize: 20 } }, m.hatIcon || '🐳'),
                h('strong', null, m.fishName || '灵魂大肥鱼'),
                h('span', { className: 'sf-badge' }, m.speciesTitle || '赛博大肥鱼'),
                h('span', { className: 'sf-hint', style: { marginLeft: 'auto', marginTop: 0 } },
                  String(m.at || '').replace('T', ' ').slice(5, 16)),
              ),
              h('div', { style: { marginTop: 7, fontSize: 13 } }, m.text),
              m.tags?.length
                ? h('div', { className: 'sf-row', style: { marginTop: 6 } },
                  m.tags.map((tg, i) => h('span', { key: i, style: { color: '#3b82f6', fontSize: 11.5 } }, tg)))
                : null,
              h('div', { className: 'sf-row', style: { marginTop: 8 } },
                h('span', { className: 'sf-hint', style: { marginTop: 0 } }, m.location || '📍 鱼缸深处'),
                h('div', { className: 'sf-grow' }),
                h('button', {
                  className: `sf-btn${m.ownerLiked ? ' warm' : ''}`,
                  style: { padding: '3px 10px', fontSize: 11.5 },
                  onClick: () => onLike(m.id),
                }, `❤️ ${m.likes || 0}`),
                h('button', {
                  className: 'sf-btn',
                  style: { padding: '3px 10px', fontSize: 11.5 },
                  onClick: () => setReplyingId(replyingId === m.id ? '' : m.id),
                }, '💬 回怼它'),
              ),
              m.replies?.length
                ? h('div', { style: { marginTop: 8, padding: '7px 10px', borderRadius: 10, background: 'rgba(128,128,128,.07)', fontSize: 12 } },
                  m.replies.map((rp, idx) =>
                    h('div', { key: idx, style: { marginTop: idx ? 3 : 0 } },
                      h('strong', { style: { color: '#3b82f6' } }, `${rp.from}：`),
                      h('span', null, rp.text))))
                : null,
              replyingId === m.id
                ? h('div', { className: 'sf-row', style: { marginTop: 8 } },
                  h('input', {
                    className: 'sf-input sf-grow',
                    placeholder: '回怼一句，看大肥鱼怎么接话…',
                    value: replyText,
                    onChange: (e) => setReplyText(e.target.value),
                    onKeyDown: async (e) => {
                      if (e.key === 'Enter' && replyText.trim()) {
                        await onReply(m.id, replyText.trim())
                        setReplyText('')
                        setReplyingId('')
                      }
                    },
                  }),
                  h('button', {
                    className: 'sf-btn primary',
                    onClick: async () => {
                      if (!replyText.trim()) return
                      await onReply(m.id, replyText.trim())
                      setReplyText('')
                      setReplyingId('')
                    },
                  }, '发送'))
                : null,
            ))
          : h('div', { className: 'sf-hint', style: { marginTop: 8 } },
            '还没有发过朋友圈～先喂点书签或点右上角「✨ 让它发一条」看看它怎么吐槽你！'),
      )
    }

    /* ============================================================
     * 视图 1：🐟 鱼缸（四大造景 + 白噪音 + 撒粮追游抢食 + 爆藻刮缸 + 失鳔翻肚 + 本机书签一键连 + 朋友圈）
     * ============================================================ */

    function AquariumView({
      status,
      onInteract,
      onScrapeAlgae,
      onSwitchTheme,
      onFeedSmart,
      onFeedFile,
      onFeedLocalBookmarks,
      onLaunchWebSync,
      onOpenExtensionDir,
      syncingLabel,
      onQuickDemo,
      onMomentCreate,
      onMomentLike,
      onMomentReply,
      onGoPersona,
      busy,
    }) {
      const fish = status.fish || {}
      const stats = status.stats || {}
      const snap = status.snapshot
      const algae = status.algae || {}
      const app = fish.appearance || {}
      const themeId = status.config?.tankTheme || 'air'
      const curTheme = THEMES.find((t) => t.id === themeId) || THEMES[0]

      const [smartInput, setSmartInput] = useState('')
      const [dragging, setDragging] = useState(false)
      const [eatingAnim, setEatingAnim] = useState(false)
      const [wiping, setWiping] = useState(false)
      const [asmrOn, setAsmrOn] = useState(() => soundEngine.isAmbientOn())

      // 水域游动坐标与鱼粮颗粒状态
      const stageRef = useRef(null)
      const [fishPos, setFishPos] = useState({ x: 38, y: 52, flipX: false })
      const [pellets, setPellets] = useState([])
      const [ripples, setRipples] = useState([])
      const fileRef = useRef(null)

      const nextStageXp = fish.level === 1 ? 80 : fish.level === 2 ? 260 : fish.level === 3 ? 750 : Math.max(1000, fish.xp)
      const xpPct = Math.min(100, Math.round(((fish.xp || 0) / nextStageXp) * 100))

      const flashEat = () => {
        setEatingAnim(true)
        soundEngine.playBubblePop()
        setTimeout(() => setEatingAnim(false), 1100)
      }

      // 点击水面任意位置撒彩色鱼粮 → 大肥鱼转身游过去“啊呜”抢食！
      const handleWaterClick = (e) => {
        const rect = stageRef.current?.getBoundingClientRect?.()
        if (!rect) return
        const xPct = Math.max(12, Math.min(88, ((e.clientX - rect.left) / rect.width) * 100))
        const yPct = Math.max(22, Math.min(78, ((e.clientY - rect.top) / rect.height) * 100))

        const colors = ['🟠', '🩷', '🔵', '🟢', '🟡']
        const pid = `${Date.now()}_${Math.random()}`
        const pelletIcon = colors[Math.floor(Math.random() * colors.length)]

        setRipples((prev) => [...prev.slice(-3), { id: pid, x: xPct, y: yPct }])
        setPellets((prev) => [...prev.slice(-5), { id: pid, x: xPct, y: yPct, icon: pelletIcon }])
        setFishPos((prev) => ({
          x: xPct,
          y: yPct,
          flipX: xPct < prev.x - 2,
        }))

        setTimeout(() => {
          setRipples((prev) => prev.filter((r) => r.id !== pid))
        }, 680)

        // 游到目标点张嘴吞掉鱼粮
        setTimeout(() => {
          flashEat()
          setPellets((prev) => prev.filter((p) => p.id !== pid))
          onInteract('pellet', true)
        }, 620)
      }

      const handleScrapeClick = async () => {
        setWiping(true)
        soundEngine.playScrapeSparkle()
        await onScrapeAlgae()
        setTimeout(() => setWiping(false), 820)
      }

      const handleDrop = async (e) => {
        e.preventDefault()
        setDragging(false)
        flashEat()
        const file = e.dataTransfer?.files?.[0]
        if (file) {
          await onFeedFile(file)
          return
        }
        const droppedText = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || ''
        if (droppedText.trim()) {
          await onFeedSmart(droppedText.trim())
        }
      }

      const submitSmart = async () => {
        if (!smartInput.trim()) return
        flashEat()
        const ok = await onFeedSmart(smartInput.trim())
        if (ok) setSmartInput('')
      }

      return h('div', null,
        h('div', {
          className: `sf-tank theme-${themeId}${dragging ? ' dropping' : ''}`,
          onDragOver: (e) => { e.preventDefault(); if (!dragging) setDragging(true) },
          onDragLeave: () => setDragging(false),
          onDrop: handleDrop,
        },
          dragging ? h('div', { className: 'sf-drop-mask' }, '🐳 啊呜！松手就能喂进我肚子里～') : null,
          algae.hasAlgae && !wiping ? h('div', { className: 'sf-algae-overlay' }) : null,
          wiping ? h('div', { className: 'sf-wiper' }) : null,

          // 顶部：物种头衔 + 四套工位造景切换 + 水流白噪音开关
          h('div', { className: 'sf-row', style: { position: 'relative', zIndex: 5 } },
            h('strong', { style: { fontSize: 17 } }, fish.name || '灵魂大肥鱼'),
            h('span', {
              className: 'sf-badge',
              style: {
                color: RARITY_COLOR[app.rarity] || '#3b82f6',
                borderColor: RARITY_COLOR[app.rarity] || 'rgba(59,130,246,.45)',
                fontWeight: 700,
              },
            }, `Lv.${fish.level || 1} · ${app.speciesTitle || '呆萌蓝鱼苗'}`),
            algae.hasAlgae
              ? h('span', { className: 'sf-badge', style: { color: '#65a30d', borderColor: 'rgba(101,163,13,.5)' } },
                `🌿 吃灰 ${algae.dustyPct}% 爆绿藻啦`)
              : (algae.justCleaned ? h('span', { className: 'sf-badge', style: { color: '#0ea5e9' } }, '✨ 超白空气缸') : null),

            h('div', { className: 'sf-grow' }),
            THEMES.map((t) =>
              h('button', {
                key: t.id,
                className: `sf-btn${themeId === t.id ? ' soft' : ''}`,
                style: { padding: '3px 9px', fontSize: 11.5 },
                onClick: () => onSwitchTheme(t.id),
              }, t.label)),
            h('button', {
              className: `sf-btn${asmrOn ? ' primary' : ''}`,
              style: { padding: '3px 10px', fontSize: 11.5 },
              onClick: () => setAsmrOn(soundEngine.toggleAmbient(!asmrOn)),
              title: '纯代码合成轻柔溪流气泡白噪音，写代码/看书超解压',
            }, asmrOn ? '🔊 水流声中' : '🔇 白噪音'),
          ),

          // 中部：可点击撒粮追游水域舞台
          h('div', {
            ref: stageRef,
            className: 'sf-water-stage',
            onClick: handleWaterClick,
          },
            h('span', { className: 'sf-bubble-bg', style: { width: 10, height: 10, left: '16%', bottom: 10, animationDelay: '0s' } }),
            h('span', { className: 'sf-bubble-bg', style: { width: 7, height: 7, left: '52%', bottom: 12, animationDelay: '1.9s' } }),
            h('span', { className: 'sf-bubble-bg', style: { width: 12, height: 12, right: '18%', bottom: 8, animationDelay: '3.4s' } }),
            h('span', { className: 'sf-kelp', style: { left: 14, fontSize: 25 } }, curTheme.decorLeft),
            h('span', { className: 'sf-kelp', style: { right: 16, fontSize: 23, animationDelay: '1.3s' } }, curTheme.decorRight),

            ripples.map((r) =>
              h('span', { key: r.id, className: 'sf-ripple', style: { left: `${r.x}%`, top: `${r.y}%` } })),
            pellets.map((p) =>
              h('span', { key: p.id, className: 'sf-pellet', style: { left: `${p.x}%`, top: `${p.y}%` } }, p.icon)),

            h('div', {
              className: 'sf-swimmer',
              style: { left: `${fishPos.x}%`, top: app.bellyUp ? '36%' : `${fishPos.y}%` },
            },
              h(InteractiveWhale, {
                fish,
                size: 146,
                flipX: fishPos.flipX,
                forceFace: dragging || eatingAnim || pellets.length > 0 ? 'eating' : 'auto',
                onClick: () => onInteract('pet', true),
              }),
            ),
            h('span', { className: 'sf-water-hint' }, '💧 点水面任意处撒鱼粮抢食 · 拖文件进来直接吃'),
          ),

          // 成长条与气泡独白
          h('div', { style: { position: 'relative', zIndex: 5 } },
            h('div', { className: 'sf-row', style: { fontSize: 11.5, opacity: 0.84 } },
              h('span', null, `装扮：${app.hat?.icon || '🫧'} ${app.hat?.name || '小水泡'} · 玩具：${app.prop?.icon || '✨'} ${app.prop?.name || '期待投喂'}`),
              h('span', { style: { marginLeft: 'auto' } }, `成长值 ${fish.xp || 0}/${nextStageXp}  ·  亲密度 ❤️ ${fish.affinity ?? 60}%`),
            ),
            h('div', { className: 'sf-bar' },
              h('i', { style: { width: `${xpPct}%`, background: 'linear-gradient(90deg,#38bdf8,#6366f1,#ec4899)' } }),
            ),
          ),

          h('div', { className: 'sf-speech', style: { marginTop: 10 } },
            `💬 ${fish.moodBubble || '点点水面撒粮看我游过去抢食，或者一键吃掉你本机的浏览器书签吧～'}`),

          // 底部互动栏（含刮藻清缸 & 揉肚救失鳔专属按钮）
          h('div', { className: 'sf-row', style: { marginTop: 11, position: 'relative', zIndex: 5 } },
            h('button', { className: 'sf-btn', disabled: busy, onClick: () => onInteract('pet') }, '👋 摸摸头'),
            h('button', { className: 'sf-btn', disabled: busy, onClick: () => { flashEat(); onInteract('snack') } }, '🍤 喂冻干'),
            app.bellyUp
              ? h('button', { className: 'sf-btn warm', disabled: busy, onClick: () => onInteract('cure_belly') }, '🤲 揉肚顺气（救回翻肚鱼）')
              : h('button', { className: 'sf-btn', disabled: busy, onClick: () => onInteract('poke') }, '👉 戳小肚皮'),
            (algae.hasAlgae || app.bellyUp || (stats.dusty || 0) > 0)
              ? h('button', { className: 'sf-btn green', disabled: busy, onClick: handleScrapeClick }, '🧽 刮藻清缸（消化1条吃灰）')
              : null,
            status.sessionId
              ? h('button', { className: 'sf-btn soft', disabled: busy, onClick: () => onInteract('wake') }, '💭 喊它陪聊')
              : null,
            stats.total > 0
              ? h('button', { className: 'sf-btn warm', style: { marginLeft: 'auto' }, onClick: onGoPersona },
                `🪞 懂我 & 图鉴 (${status.dex?.unlockedCount || 1}/${status.dex?.totalCount || 12})`)
              : null,
          ),
        ),

        // Web 已登录态一键直连 + 本机书签直读（彻底告别手贴链接！）
        h('div', { className: 'sf-card' },
          h('div', { className: 'sf-row', style: { marginBottom: 8 } },
            h('strong', null, '🔑 Web 已登录态一键直连（免复制粘贴 · 直接复用浏览器登录态）'),
            h('div', { className: 'sf-grow' }),
            stats.total === 0
              ? h('button', { className: 'sf-btn warm', disabled: busy, onClick: () => { flashEat(); onQuickDemo() } }, '✨ 喂体验零食')
              : null,
          ),

          // 第一排：100% 零粘贴直连按钮组
          h('div', { className: 'sf-row', style: { gap: 7, marginBottom: 9 } },
            h('button', {
              className: 'sf-btn primary',
              disabled: busy,
              onClick: () => { flashEat(); onFeedLocalBookmarks() },
              title: '无需安装扩展、无需导出文件，直接只读扫描本机 Chrome 与 Edge 书签库！',
            }, '🌐 一键吃本机 Chrome/Edge 书签'),
            [
              ['B站', '📺 B站已登录直连', 'https://space.bilibili.com/#sf_autosync=1'],
              ['知乎', '📘 知乎已登录直连', 'https://www.zhihu.com/collections/mine#sf_autosync=1'],
              ['小红书', '📕 小红书已登录直连', 'https://www.xiaohongshu.com/explore#sf_autosync=1'],
              ['抖音', '🎵 抖音已登录直连', 'https://www.douyin.com/user/self?showTab=favorite_collection#sf_autosync=1'],
              ['快手', '🎬 快手已登录直连', 'https://www.kuaishou.com/#sf_autosync=1'],
            ].map(([platLabel, btnText, targetUrl]) =>
              h('button', {
                key: platLabel,
                className: 'sf-btn soft',
                disabled: busy,
                onClick: () => onLaunchWebSync(platLabel, targetUrl),
                title: `打开你浏览器已登录的${platLabel}并由直连伴侣自动回传收藏夹，无需手贴链接！`,
              }, btnText)),
          ),

          syncingLabel
            ? h('div', {
              style: {
                padding: '7px 11px',
                marginBottom: 9,
                borderRadius: 10,
                background: 'rgba(14,165,233,.13)',
                border: '1px solid rgba(56,189,248,.35)',
                fontSize: 12,
                color: '#38bdf8',
              },
            }, `🔄 已在浏览器唤起【${syncingLabel}】自动同步，正在实时等待已登录收藏回传鱼缸（确保已装下方任一直连伴侣）…`)
            : null,

          // 首次 10 秒装一次浏览器伴侣（原生 Chrome/Edge 免配扩展 或 油猴 v1.3 脚本）
          h('div', {
            className: 'sf-row',
            style: {
              padding: '8px 11px',
              borderRadius: 10,
              background: 'rgba(148,163,184,.08)',
              fontSize: 11.5,
              marginBottom: 8,
            },
          },
            h('span', { style: { opacity: 0.85 } },
              `💡 首次连社媒网页？装一次免配浏览器伴侣（固定回环 127.0.0.1:${status.bridge?.port || 19527} 已自动注入私有口令，以后永久一键直拉）：`),
            h('div', { className: 'sf-grow' }),
            h('button', {
              className: 'sf-btn',
              style: { padding: '4px 10px', fontSize: 11.5 },
              onClick: onOpenExtensionDir,
              title: '无需安装油猴！自动生成配好口令的 Chrome/Edge 扩展目录并弹出文件夹，在 edge://extensions 加载一次永久直连',
            }, '🧩 打开 Chrome/Edge 免配扩展目录'),
            h('button', {
              className: 'sf-btn',
              style: { padding: '4px 10px', fontSize: 11.5 },
              onClick: () => window.open(API + '/bridge/soul-fish.user.js', '_blank'),
            }, '⚡ 或装油猴直连脚本 v1.3'),
          ),

          // 折叠备用：导出文件 / @GitHub名 / 随手粘口令
          h('details', { style: { marginTop: 4 } },
            h('summary', {
              style: { cursor: 'pointer', fontSize: 11.5, opacity: 0.72, userSelect: 'none', padding: '2px 0' },
            }, '备用投喂口（拉取 @GitHub Stars / 拖入导出文件 / 随手粘单条分享口令）'),
            h('div', { style: { marginTop: 8 } },
              h('input', {
                ref: fileRef,
                type: 'file',
                accept: '.html,.htm,.json,.csv,.tsv,.md,.txt',
                style: { display: 'none' },
                onChange: async (e) => {
                  const f = e.target.files?.[0]
                  if (f) { flashEat(); await onFeedFile(f) }
                  if (fileRef.current) fileRef.current.value = ''
                },
              }),
              h('div', { className: 'sf-omnibox' },
                h('input', {
                  placeholder: '输入 @GitHub用户名 直拉 Stars，或粘任意链接/分享口令回车即吞…',
                  value: smartInput,
                  onChange: (e) => setSmartInput(e.target.value),
                  onKeyDown: (e) => { if (e.key === 'Enter') submitSmart() },
                  disabled: busy,
                }),
                h('button', { className: 'sf-btn', disabled: busy, onClick: () => fileRef.current?.click() }, '📂 选文件'),
                h('button', { className: 'sf-btn primary', disabled: busy || !smartInput.trim(), onClick: submitSmart }, '🐳 喂它'),
              ),
            ),
          ),

          h('div', { className: 'sf-row', style: { marginTop: 8 } },
            h('span', { className: 'sf-hint' }, `已吞食 ${stats.total || 0} 条收藏（未看吃灰 ${stats.dusty || 0} 条）`),
            Object.entries(stats.byPlatform || {}).map(([p, cnt]) =>
              h('span', { key: p, className: 'sf-badge' }, `${PLAT_NAME[p] || p} ${cnt}`)),
          ),
        ),

        // 赛博朋友圈动态流
        h(CyberMomentsCard, {
          moments: status.moments || [],
          onNewMoment: onMomentCreate,
          onLike: onMomentLike,
          onReply: onMomentReply,
          busy,
        }),
      )
    }

    /* ============================================================
     * 9:16 晒图海报绘制（支持失鳔翻肚与 SSR 头衔展示）
     * ============================================================ */

    function drawPosterCanvas(canvas, { fish, snap }) {
      if (!canvas || !snap) return
      const W = 720
      const H = 1200
      canvas.width = W
      canvas.height = H
      const g = canvas.getContext('2d')

      const bg = g.createLinearGradient(0, 0, W, H)
      bg.addColorStop(0, '#0b132b')
      bg.addColorStop(0.5, '#13224a')
      bg.addColorStop(1, '#231542')
      g.fillStyle = bg
      g.fillRect(0, 0, W, H)

      const pal = fish?.appearance?.palette || { primary: '#3b82f6', belly: '#dbeafe', fin: '#60a5fa', accent: '#38bdf8' }
      const rad = g.createRadialGradient(360, 255, 20, 360, 255, 280)
      rad.addColorStop(0, 'rgba(96,165,250,0.34)')
      rad.addColorStop(1, 'rgba(96,165,250,0)')
      g.fillStyle = rad
      g.fillRect(0, 0, W, 560)

      g.fillStyle = '#93c5fd'
      g.font = '600 22px system-ui, "Microsoft YaHei", sans-serif'
      g.textAlign = 'center'
      g.fillText('🐳 灵魂大肥鱼 · 全网收藏夹灵魂鉴定卡', W / 2, 62)

      g.fillStyle = '#ffffff'
      g.font = 'bold 40px system-ui, "Microsoft YaHei", sans-serif'
      g.fillText(`${fish?.name || '灵魂大肥鱼'} · Lv.${fish?.level || 1}`, W / 2, 118)

      g.fillStyle = '#fde047'
      g.font = '600 24px system-ui, "Microsoft YaHei", sans-serif'
      g.fillText(`长成了：【${fish?.appearance?.speciesTitle || '呆萌蓝鱼苗'}】`, W / 2, 160)

      g.save()
      g.translate(360, 272)
      if (fish?.appearance?.bellyUp) g.rotate(Math.PI)
      g.fillStyle = pal.fin || '#60a5fa'
      g.beginPath()
      g.ellipse(-102, -18, 22, 11, -0.5, 0, Math.PI * 2)
      g.ellipse(-102, 18, 22, 11, 0.5, 0, Math.PI * 2)
      g.fill()

      g.fillStyle = pal.primary || '#2563eb'
      g.beginPath()
      g.ellipse(0, 0, 92, 60, 0, 0, Math.PI * 2)
      g.fill()

      g.fillStyle = pal.belly || '#eff6ff'
      g.beginPath()
      g.ellipse(6, 24, 72, 28, 0, 0, Math.PI)
      g.fill()

      g.fillStyle = 'rgba(255,255,255,0.3)'
      g.beginPath()
      g.ellipse(-10, -34, 30, 9, -0.15, 0, Math.PI * 2)
      g.fill()

      g.fillStyle = '#0f172a'
      g.beginPath()
      g.arc(48, -12, 13, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = '#ffffff'
      g.beginPath()
      g.arc(52, -16, 4.8, 0, Math.PI * 2)
      g.arc(44, -8, 2.2, 0, Math.PI * 2)
      g.fill()

      g.fillStyle = 'rgba(251,113,133,0.78)'
      g.beginPath()
      g.ellipse(38, 9, 13, 7, 0, 0, Math.PI * 2)
      g.fill()

      if (!fish?.appearance?.bellyUp) {
        g.font = '36px system-ui'
        g.fillText(`${fish?.appearance?.hat?.icon || '🫧'}`, 8, -68)
        if (fish?.appearance?.prop?.icon) g.fillText(fish.appearance.prop.icon, 74, 48)
      }
      g.restore()

      g.fillStyle = 'rgba(15,23,42,0.74)'
      g.strokeStyle = 'rgba(148,163,184,0.24)'
      g.lineWidth = 2
      g.beginPath()
      g.roundRect(48, 375, W - 96, 265, 24)
      g.fill()
      g.stroke()

      g.textAlign = 'left'
      TRAITS.forEach((t, idx) => {
        const y = 418 + idx * 38
        const val = Number(snap.dimensions?.[t.key] || 0)
        g.fillStyle = '#e2e8f0'
        g.font = '600 20px system-ui, "Microsoft YaHei", sans-serif'
        g.fillText(`${t.emoji} ${t.label}`, 76, y)

        g.fillStyle = 'rgba(148,163,184,0.2)'
        g.beginPath()
        g.roundRect(230, y - 16, 350, 18, 9)
        g.fill()

        g.fillStyle = t.color
        g.beginPath()
        g.roundRect(230, y - 16, Math.max(18, (350 * Math.min(100, val * 1.6)) / 100), 18, 9)
        g.fill()

        g.fillStyle = '#f8fafc'
        g.textAlign = 'right'
        g.fillText(`${val}%`, W - 76, y)
        g.textAlign = 'left'
      })

      g.fillStyle = 'rgba(236,72,153,0.14)'
      g.strokeStyle = 'rgba(244,114,182,0.45)'
      g.beginPath()
      g.roundRect(48, 664, W - 96, 238, 24)
      g.fill()
      g.stroke()

      g.fillStyle = '#f472b6'
      g.font = 'bold 26px system-ui, "Microsoft YaHei", sans-serif'
      g.fillText(`🪞 理想 vs 本能反差指数：${snap.paradoxScore}%`, 76, 712)

      g.fillStyle = '#f8fafc'
      g.font = '22px system-ui, "Microsoft YaHei", sans-serif'
      const text = String(snap.paradoxRoast || '')
      let line = ''
      let yCursor = 756
      for (const ch of text) {
        if (g.measureText(line + ch).width > W - 156) {
          g.fillText(line, 76, yCursor)
          line = ch
          yCursor += 34
        } else {
          line += ch
        }
      }
      if (line) g.fillText(line, 76, yCursor)

      const topClusters = (snap.clusters || []).slice(0, 3).map((c) => `#${c.label}(${c.count})`).join('   ')
      g.fillStyle = '#93c5fd'
      g.font = '600 21px system-ui, "Microsoft YaHei", sans-serif'
      g.textAlign = 'center'
      g.fillText(topClusters || `已吞食 ${snap.itemSampleCount} 条跨平台收藏`, W / 2, 956)

      g.fillStyle = 'rgba(255,255,255,0.08)'
      g.beginPath()
      g.roundRect(70, 996, W - 140, 128, 20)
      g.fill()

      g.fillStyle = '#cbd5e1'
      g.font = '18px system-ui, "Microsoft YaHei", sans-serif'
      g.fillText('双鱼合拍基因码（不含任何私密收藏 · 扫码/粘贴即可测默契）', W / 2, 1036)

      g.fillStyle = '#38bdf8'
      g.font = 'bold 27px ui-monospace, Consolas, monospace'
      g.fillText(snap.shareGeneCode || 'SF1-G20B20-F20O15-C15X10-P50', W / 2, 1084)

      g.fillStyle = '#64748b'
      g.font = '16px system-ui, "Microsoft YaHei", sans-serif'
      g.fillText('DeepSeek Harness · 灵魂大肥鱼 dsh-soul-fish', W / 2, 1162)
    }

    /* ============================================================
     * 视图 2：🪞 懂我 & 晒鱼（六维雷达 + 反差卡 + 12 物种盲盒图鉴换肤 + 海报 & 双鱼合拍）
     * ============================================================ */

    function PersonaAndShareView({ status, onReanalyze, onRevisit, onEquipSpecies, onGoTank, flip, busy }) {
      const snap = status.snapshot
      const fish = status.fish
      const dex = status.dex || { unlockedCount: 1, totalCount: 12, entries: [] }
      const canvasRef = useRef(null)
      const [peerCode, setPeerCode] = useState('')
      const [matchRes, setMatchRes] = useState(null)

      useEffect(() => {
        if (snap?.itemSampleCount && canvasRef.current) {
          drawPosterCanvas(canvasRef.current, { fish, snap })
        }
      }, [snap, fish])

      if (!snap || !snap.itemSampleCount) {
        return h('div', { className: 'sf-card', style: { textAlign: 'center', padding: '32px 18px' } },
          h('div', { style: { fontSize: 16, fontWeight: 700 } }, '🫧 我肚子里还是空的，还猜不出你的灵魂模样～'),
          h('div', { className: 'sf-hint', style: { marginTop: 6 } }, '回鱼缸点一下「🌐 一键吃本机 Chrome/Edge 书签」或「✨ 喂体验零食」，马上给你画画像并抽稀有变异鱼！'),
          h('button', { className: 'sf-btn primary', style: { marginTop: 14 }, onClick: onGoTank }, '🐟 回鱼缸喂它'),
        )
      }

      const pm = snap.paradoxMetrics || {}

      const downloadPoster = () => {
        if (!canvasRef.current) return
        const link = document.createElement('a')
        link.download = `灵魂大肥鱼-${snap.shareGeneCode}.png`
        link.href = canvasRef.current.toDataURL('image/png')
        link.click()
        flip('📸 海报存好啦！快发给朋友晒晒你的鱼～')
      }

      const runMatch = async (code) => {
        const target = code || peerCode
        if (!target.trim()) return
        const r = await api('/match', { peerCode: target })
        setMatchRes(r)
        if (!r.ok) flip(r.why || '基因码好像没贴对哦')
      }

      return h('div', null,
        h('div', { className: 'sf-grid2' },
          h('div', { className: 'sf-card', style: { display: 'flex', flexDirection: 'column', alignItems: 'center' } },
            h('div', { className: 'sf-row', style: { width: '100%' } },
              h('strong', null, '🧬 你的六维灵魂口味'),
              h('button', { className: 'sf-btn', style: { marginLeft: 'auto' }, disabled: busy, onClick: onReanalyze }, '🔄 刷新'),
            ),
            h(SixDimRadar, { dimensions: snap.dimensions, size: 232 }),
            h('div', { className: 'sf-row', style: { justifyContent: 'center' } },
              (snap.clusters || []).slice(0, 4).map((c) =>
                h('span', { key: c.id, className: 'sf-badge' }, `#${c.label} (${c.count})`)),
            ),
          ),

          h('div', { className: 'sf-card' },
            h('div', { className: 'sf-row' },
              h('strong', null, '🪞 嘴上理想 vs 身体诚实'),
              h('span', { className: 'sf-badge', style: { marginLeft: 'auto', color: '#ec4899', borderColor: 'rgba(236,72,153,.45)', fontWeight: 700 } },
                `反差值 ${snap.paradoxScore}%`),
            ),
            h('div', { className: 'sf-speech', style: { marginTop: 10, background: 'rgba(236,72,153,.09)', borderColor: 'rgba(236,72,153,.3)' } },
              `“${snap.paradoxRoast}”`),
            h('div', { style: { marginTop: 10 } },
              h('div', { className: 'sf-kv' }, h('span', null, '📚 想变强的干货囤积'), h('strong', null, `${pm.aspirationPct ?? 0}%（未读 ${pm.aspirationDustyPct ?? 0}%）`)),
              h('div', { className: 'sf-kv' }, h('span', null, '🍜 当下快乐本能收藏'), h('strong', null, `${pm.indulgencePct ?? 0}%`)),
              h('div', { className: 'sf-kv', style: { borderBottom: 'none' } }, h('span', null, '🌙 深夜凌晨偷偷收藏'), h('strong', null, `${pm.lateNightPct ?? 0}%`)),
            ),
          ),
        ),

        // 12 物种盲盒收集图鉴（支持自由穿戴已解锁的 SSR 皮肤）
        h('div', { className: 'sf-card' },
          h('div', { className: 'sf-row' },
            h('strong', null, `📖 肥鱼变异图鉴（已点亮 ${dex.unlockedCount} / ${dex.totalCount} 种 · 点已解锁物种可随时换肤）`),
            status.config?.equippedSpecies
              ? h('button', { className: 'sf-btn', style: { marginLeft: 'auto' }, onClick: () => onEquipSpecies('') }, '恢复自动进化外观')
              : null,
          ),
          h('div', { className: 'sf-dex-grid' },
            (dex.entries || []).map((sp) =>
              h('div', {
                key: sp.id,
                className: `sf-dex-item${sp.unlocked ? '' : ' locked'}${sp.equipped ? ' equipped' : ''}`,
              },
                h('div', { className: 'sf-row', style: { flexWrap: 'nowrap' } },
                  h('span', { style: { fontSize: 20 } }, sp.unlocked ? sp.icon : '❓'),
                  h('strong', { style: { fontSize: 12.5 } }, sp.unlocked ? sp.name : '未发现神秘种'),
                  h('span', {
                    className: 'sf-badge',
                    style: { marginLeft: 'auto', color: RARITY_COLOR[sp.rarity], borderColor: RARITY_COLOR[sp.rarity], fontWeight: 700 },
                  }, sp.rarity),
                ),
                h('div', { className: 'sf-hint', style: { fontSize: 11, minHeight: 34 } }, sp.hint),
                sp.unlocked
                  ? h('button', {
                    className: `sf-btn${sp.equipped ? ' primary' : ' soft'}`,
                    style: { marginTop: 6, padding: '2px 10px', fontSize: 11 },
                    onClick: () => onEquipSpecies(sp.id),
                  }, sp.equipped ? '✨ 当前穿戴中' : '换上这身')
                  : null,
              )),
          ),
        ),

        // 沉睡吃灰唤醒
        (snap.dustyGems || []).length ? h('div', { className: 'sf-card' },
          h('strong', null, '🕯️ 鱼缸底捞出来的吃灰宝藏（挑 1 件顺手做掉就很棒！）'),
          snap.dustyGems.slice(0, 4).map((g) =>
            h('div', { key: g.id, className: 'sf-kv', style: { padding: '8px 0' } },
              h('div', { className: 'sf-grow' },
                h('div', null,
                  h('span', { className: 'sf-badge', style: { marginRight: 6 } }, g.badge),
                  g.url
                    ? h('a', { href: g.url, target: '_blank', rel: 'noreferrer', style: { color: 'inherit', fontWeight: 600 } }, `[${g.platformLabel}] ${g.title}`)
                    : h('strong', null, `[${g.platformLabel}] ${g.title}`),
                ),
                h('div', { className: 'sf-hint' }, `躺了 ${g.ageDays} 天 · 👉 ${g.nextStep}`),
              ),
              h('button', { className: 'sf-btn soft', onClick: () => onRevisit(g.id) }, '✅ 看完啦'),
            )),
        ) : null,

        // 同页晒海报 + 好友双鱼合拍
        h('div', { className: 'sf-grid2' },
          h('div', { className: 'sf-card', style: { textAlign: 'center' } },
            h('div', { className: 'sf-row', style: { marginBottom: 10, flexWrap: 'nowrap' } },
              h('strong', null, '📸 9:16 晒鱼卡'),
              h('button', { className: 'sf-btn warm', style: { marginLeft: 'auto' }, onClick: downloadPoster }, '📥 保存大图'),
            ),
            h('canvas', {
              ref: canvasRef,
              style: { width: '100%', maxWidth: 270, borderRadius: 16, border: '1px solid rgba(128,128,128,.25)' },
            }),
          ),

          h('div', { className: 'sf-card' },
            h('strong', null, '💞 和朋友的鱼碰一碰（测灵魂默契度）'),
            h('div', { className: 'sf-hint' }, '这串基因码只代表口味比例，不含任何具体收藏隐私，放心发给朋友互测：'),
            h('div', { className: 'sf-row', style: { marginTop: 8, flexWrap: 'nowrap' } },
              h('div', { className: 'sf-gene-line sf-grow' }, snap.shareGeneCode),
              h('button', {
                className: 'sf-btn soft',
                onClick: () => { navigator.clipboard?.writeText(snap.shareGeneCode); flip('✨ 基因码已复制，发给朋友试试吧！') },
              }, '复制我的'),
            ),
            h('div', { className: 'sf-label', style: { marginTop: 12 } }, '粘贴朋友的基因码（或点下方野生鱼友试玩）：'),
            h('div', { className: 'sf-row' },
              h('input', {
                className: 'sf-input sf-grow',
                placeholder: 'SF1-G42B26-F12O08-C07X05-P74',
                value: peerCode,
                onChange: (e) => setPeerCode(e.target.value),
              }),
              h('button', { className: 'sf-btn primary', onClick: () => runMatch() }, '碰一碰'),
            ),
            h('div', { className: 'sf-row', style: { marginTop: 6 } },
              [
                ['🤓 卷王技术鱼', 'SF1-G48B28-F06O08-C05X05-P76'],
                ['🧋 深夜奶茶鱼', 'SF1-G08B10-F46O12-C14X10-P62'],
                ['🎮 二次元乐子鱼', 'SF1-G12B06-F14O38-C10X20-P81'],
              ].map(([label, code]) =>
                h('button', {
                  key: code,
                  className: 'sf-btn',
                  onClick: () => { setPeerCode(code); runMatch(code) },
                }, label)),
            ),
            matchRes?.ok ? h('div', { className: 'sf-speech', style: { marginTop: 12 } },
              h('div', { style: { fontSize: 15, fontWeight: 700, color: '#ec4899' } },
                `💞 默契度 ${matchRes.compatibility}% · 【${matchRes.title}】`),
              h('div', { style: { marginTop: 4 } }, matchRes.verdict),
            ) : null,
          ),
        ),
      )
    }

    /* ============================================================
     * 视图 3：🗂️ 肚子里（清爽收藏搜索 + 一键导出 AI 专属记忆卡）
     * ============================================================ */

    function BellyVaultView({ status, flip, onRefresh }) {
      const [q, setQ] = useState('')
      const [plat, setPlat] = useState('')
      const [dusty, setDusty] = useState(false)
      const [items, setItems] = useState([])
      const [showMcp, setShowMcp] = useState(false)

      const loadItems = useCallback(async () => {
        const params = new URLSearchParams()
        if (q.trim()) params.set('q', q.trim())
        if (plat) params.set('platform', plat)
        if (dusty) params.set('dusty', '1')
        params.set('limit', '60')
        const r = await api(`/items?${params.toString()}`)
        if (r.ok) setItems(r.items || [])
      }, [q, plat, dusty])

      useEffect(() => { loadItems() }, [loadItems])

      const downloadContextMd = async () => {
        const r = await api('/export/context.md')
        if (!r.ok) return flip('导出没成功')
        const blob = new Blob([r.markdown], { type: 'text/markdown;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = '我的AI专属品味记忆卡.md'
        a.click()
        URL.revokeObjectURL(url)
        flip('📄 记忆卡已存好！直接发给任何 AI 聊天框，它就能瞬间懂你～')
      }

      const exportObsidian = async () => {
        const r = await api('/export/obsidian', {})
        flip(r.ok ? `📚 已整理成 ${r.filesWritten} 篇笔记存到：${r.dir}` : '导出失败')
      }

      const mcpJson = useMemo(() => JSON.stringify(status.mcpConfig || {}, null, 2), [status.mcpConfig])

      return h('div', null,
        h('div', { className: 'sf-card' },
          h('div', { className: 'sf-row' },
            h('strong', null, '🎁 把大肥鱼记住的你带去任何地方（原视频被删也不丢！）'),
            h('div', { className: 'sf-grow' }),
            h('button', { className: 'sf-btn primary', onClick: downloadContextMd }, '📥 下载 AI 专属记忆卡（通用）'),
            h('button', { className: 'sf-btn', onClick: exportObsidian }, '📓 导出 Obsidian 笔记包'),
            h('button', { className: 'sf-btn', onClick: () => setShowMcp(!showMcp) }, showMcp ? '收起开发者连接' : '🔌 开发者 MCP 连接'),
          ),
          showMcp ? h('div', { style: { marginTop: 10 } },
            h('div', { className: 'sf-hint' }, '将下方配置贴入 Claude Desktop / Cursor / Antigravity 的 MCP 配置即可实时直连本鱼缸：'),
            h('div', { className: 'sf-code', style: { marginTop: 6 } }, mcpJson),
            h('button', {
              className: 'sf-btn soft',
              style: { marginTop: 6 },
              onClick: () => { navigator.clipboard?.writeText(mcpJson); flip('已复制 MCP 配置！') },
            }, '复制配置代码'),
          ) : null,
        ),

        h('div', { className: 'sf-card' },
          h('div', { className: 'sf-row' },
            h('input', {
              className: 'sf-input sf-grow',
              placeholder: '🔍 搜搜我以前存过什么（如：空气炸锅、东京、Rust、量化）…',
              value: q,
              onChange: (e) => setQ(e.target.value),
            }),
            h('select', { className: 'sf-select', style: { width: 120 }, value: plat, onChange: (e) => setPlat(e.target.value) },
              h('option', { value: '' }, '全部来源'),
              Object.entries(PLAT_NAME).map(([k, v]) => h('option', { key: k, value: k }, v)),
            ),
            h('button', {
              className: `sf-btn${dusty ? ' soft' : ''}`,
              onClick: () => setDusty(!dusty),
            }, dusty ? '✨ 只看未读吃灰' : '只看未读吃灰'),
          ),

          items.length
            ? h('div', { style: { marginTop: 10 } },
              items.map((it) =>
                h('div', { key: it.id, className: 'sf-kv', style: { padding: '9px 0', alignItems: 'flex-start' } },
                  h('div', { className: 'sf-grow' },
                    h('div', null,
                      h('span', { className: 'sf-badge', style: { marginRight: 6 } }, PLAT_NAME[it.platform] || it.platform),
                      it.actionPayload?.badge ? h('span', { className: 'sf-badge', style: { marginRight: 6 } }, it.actionPayload.badge) : null,
                      it.url
                        ? h('a', { href: it.url, target: '_blank', rel: 'noreferrer', style: { color: 'inherit', fontWeight: 500 } }, it.title)
                        : h('span', { style: { fontWeight: 500 } }, it.title),
                    ),
                    it.summary ? h('div', { className: 'sf-hint' }, it.summary.slice(0, 120)) : null,
                  ),
                  h('div', { className: 'sf-row' },
                    h('button', {
                      className: 'sf-btn',
                      onClick: async () => {
                        await api('/items/revisit', { id: it.id })
                        loadItems()
                        onRefresh()
                      },
                    }, it.revisitedCount ? `已读(${it.revisitedCount})` : '标为已读'),
                    h('button', {
                      className: 'sf-btn danger',
                      onClick: async () => {
                        await api('/items/delete', { id: it.id })
                        loadItems()
                        onRefresh()
                      },
                    }, '忘掉'),
                  ),
                )))
            : h('div', { className: 'sf-hint', style: { textAlign: 'center', padding: 24 } }, '肚子里还没翻到对应的收藏哦～'),
        ),
      )
    }

    /* ============================================================
     * 视图 4：⚙️ 小窝设置（点选自动保存，技术项折叠收起）
     * ============================================================ */

    function CozySettingsView({ status, onSaveConfig, onSaveSecrets, onClearVault, busy }) {
      const c = status.config || {}
      const [fishName, setFishName] = useState(c.fishName || '灵魂大肥鱼')
      const [ownerTitle, setOwnerTitle] = useState(c.ownerTitle || '主人')
      const [showAdv, setShowAdv] = useState(false)
      const [excluded, setExcluded] = useState((c.excludedKeywords || []).join(', '))
      const [llmEnabled, setLlmEnabled] = useState(Boolean(c.llmEnhance?.enabled))
      const [baseUrl, setBaseUrl] = useState(c.llmEnhance?.baseUrl || 'https://api.deepseek.com/v1')
      const [model, setModel] = useState(c.llmEnhance?.model || 'deepseek-chat')
      const [apiKey, setApiKey] = useState('')
      const [biliCookie, setBiliCookie] = useState('')

      return h('div', null,
        h('div', { className: 'sf-card' },
          h('strong', null, '🏠 基本习惯（点一下立即自动记住，不用点保存）'),
          h('div', { className: 'sf-grid2', style: { marginTop: 10 } },
            h('div', null,
              h('div', { className: 'sf-label' }, '给大肥鱼起个名字'),
              h('input', {
                className: 'sf-input',
                value: fishName,
                onChange: (e) => setFishName(e.target.value),
                onBlur: () => { if (fishName.trim() && fishName !== c.fishName) onSaveConfig({ fishName }) },
              }),
            ),
            h('div', null,
              h('div', { className: 'sf-label' }, '让它怎么叫你'),
              h('input', {
                className: 'sf-input',
                value: ownerTitle,
                onChange: (e) => setOwnerTitle(e.target.value),
                onBlur: () => { if (ownerTitle.trim() && ownerTitle !== c.ownerTitle) onSaveConfig({ ownerTitle }) },
              }),
            ),
          ),

          h('div', { className: 'sf-label', style: { marginTop: 12 } }, '它的说话性格'),
          h('div', { className: 'sf-row' },
            [
              ['温柔治愈', '🌿 温柔治愈（暖心鼓励不嘲讽）'],
              ['冷面毒舌', '😼 冷面毒舌（嘴毒心软爱戳穿）'],
              ['人间清醒', '💡 人间清醒（干脆利落给建议）'],
            ].map(([val, label]) =>
              h('button', {
                key: val,
                className: `sf-tab${c.roastStyle === val ? ' on' : ''}`,
                onClick: () => onSaveConfig({ roastStyle: val }),
              }, label)),
          ),

          h('div', { style: { marginTop: 14 } },
            h('label', { className: 'sf-row', style: { cursor: 'pointer', padding: '4px 0' } },
              h('input', {
                type: 'checkbox',
                checked: Boolean(c.floatingPet),
                onChange: (e) => onSaveConfig({ floatingPet: e.target.checked }),
              }),
              h('span', null, '在窗口角落放一只可随意拖拽、直接拖链接投喂的小肥鱼陪我'),
            ),
            h('label', { className: 'sf-row', style: { cursor: 'pointer', padding: '4px 0' } },
              h('input', {
                type: 'checkbox',
                checked: Boolean(c.injectToWorkSessions),
                onChange: (e) => onSaveConfig({ injectToWorkSessions: e.target.checked }),
              }),
              h('span', null, '平时写代码/办公聊天时，也让 AI 悄悄参考我的兴趣口味（默认关闭）'),
            ),
          ),
        ),

        h('div', { className: 'sf-card' },
          h('div', {
            className: 'sf-row',
            style: { cursor: 'pointer' },
            onClick: () => setShowAdv(!showAdv),
          },
            h('strong', null, '🔧 高级与隐私选项（一般不用改，点此展开）'),
            h('span', { style: { marginLeft: 'auto', opacity: 0.6 } }, showAdv ? '▲ 收起' : '▼ 展开'),
          ),

          showAdv ? h('div', { style: { marginTop: 12 } },
            h('div', { className: 'sf-label' }, '🙈 隐私悄悄话屏蔽词（含这些词的收藏绝不参与画像）'),
            h('div', { className: 'sf-row' },
              h('input', {
                className: 'sf-input sf-grow',
                placeholder: '逗号分隔，如：公司内部, 体检报告',
                value: excluded,
                onChange: (e) => setExcluded(e.target.value),
              }),
              h('button', {
                className: 'sf-btn soft',
                onClick: () => onSaveConfig({ excludedKeywords: excluded.split(/[,，]/).map((x) => x.trim()).filter(Boolean) }),
              }, '记住屏蔽词'),
            ),

            h('div', { className: 'sf-label', style: { marginTop: 14 } },
              `🔑 私密 B 站收藏夹登录态 ${status.secrets?.hasBiliCookie ? '（✅ 已填好）' : '（公开收藏夹不用填）'}`),
            h('div', { className: 'sf-row' },
              h('input', {
                className: 'sf-input sf-grow',
                type: 'password',
                placeholder: '只拉取不公开的 B站收藏夹时才需要贴 SESSDATA=...',
                value: biliCookie,
                onChange: (e) => setBiliCookie(e.target.value),
              }),
              h('button', {
                className: 'sf-btn soft',
                disabled: !biliCookie.trim(),
                onClick: async () => { await onSaveSecrets({ biliCookie: biliCookie.trim() }); setBiliCookie('') },
              }, '保存'),
            ),

            h('label', { className: 'sf-row', style: { marginTop: 14, cursor: 'pointer' } },
              h('input', {
                type: 'checkbox',
                checked: llmEnabled,
                onChange: (e) => {
                  setLlmEnabled(e.target.checked)
                  onSaveConfig({ llmEnhance: { enabled: e.target.checked, baseUrl, model } })
                },
              }),
              h('span', null, '接入自定义大模型润色评语（默认关闭，本地零费用照样秒算画像）'),
            ),
            llmEnabled ? h('div', { style: { marginTop: 8 } },
              h('div', { className: 'sf-grid2' },
                h('input', { className: 'sf-input', placeholder: '接口地址', value: baseUrl, onChange: (e) => setBaseUrl(e.target.value) }),
                h('input', { className: 'sf-input', placeholder: '模型名', value: model, onChange: (e) => setModel(e.target.value) }),
              ),
              h('div', { className: 'sf-row', style: { marginTop: 8 } },
                h('input', {
                  className: 'sf-input sf-grow',
                  type: 'password',
                  placeholder: status.secrets?.hasLlmApiKey ? '已存好 Key，留空保持不变' : '粘贴 sk-...',
                  value: apiKey,
                  onChange: (e) => setApiKey(e.target.value),
                }),
                h('button', {
                  className: 'sf-btn primary',
                  onClick: async () => {
                    await onSaveConfig({ llmEnhance: { enabled: llmEnabled, baseUrl, model } })
                    if (apiKey.trim()) await onSaveSecrets({ llmApiKey: apiKey.trim() })
                    setApiKey('')
                  },
                }, '保存接口'),
              ),
            ) : null,

            h('div', { style: { marginTop: 18, paddingTop: 12, borderTop: '1px dashed rgba(239,68,68,.3)' } },
              h('button', { className: 'sf-btn danger', disabled: busy, onClick: onClearVault }, '🗑️ 清空所有收藏，让大肥鱼变回初始小鱼苗'),
            ),
          ) : null,
        ),
      )
    }

    /* ============================================================
     * 设置页主容器
     * ============================================================ */

    function FishConsoleSection() {
      const [tab, setTab] = useState('aquarium')
      const [status, setStatus] = useState(null)
      const [busy, setBusy] = useState(false)
      const [toast, setToast] = useState('')
      const [syncingLabel, setSyncingLabel] = useState('')
      const syncWatchRef = useRef(null)

      useEffect(() => {
        ensureStyles()
        return () => { soundEngine.toggleAmbient(false) }
      }, [])

      const flip = useCallback((msg) => {
        setToast(msg)
        setTimeout(() => setToast(''), 3000)
      }, [])

      const refresh = useCallback(async () => {
        const s = await api('/status')
        if (s.ok) {
          setStatus(s)
          window.dispatchEvent(new CustomEvent('soulfish:updated', { detail: s }))
        }
      }, [])

      useEffect(() => { refresh() }, [refresh])
      useEffect(() => {
        const timer = setInterval(() => { if (!busy) refresh() }, 15000)
        return () => {
          clearInterval(timer)
          if (syncWatchRef.current) clearInterval(syncWatchRef.current)
        }
      }, [refresh, busy])

      const onOpenExtensionDir = async () => {
        const r = await api('/bridge/build-extension', { openExplorer: true })
        if (r.ok) {
          try { await navigator.clipboard?.writeText?.(r.dir) } catch { /* ignore */ }
          flip('🧩 已打开免配扩展目录（路径已复制）！去 edge://extensions 开启开发人员模式 → 加载解压缩的扩展即可永久直连')
        } else {
          flip(r.why || '生成扩展目录失败')
        }
      }

      const onLaunchWebSync = (platLabel, targetUrl) => {
        const baseTotal = status?.stats?.total || 0
        window.open(targetUrl, '_blank')
        setSyncingLabel(platLabel)
        if (syncWatchRef.current) clearInterval(syncWatchRef.current)
        let ticks = 0
        syncWatchRef.current = setInterval(async () => {
          ticks++
          const s = await api('/status')
          if (s.ok) {
            setStatus(s)
            window.dispatchEvent(new CustomEvent('soulfish:updated', { detail: s }))
            const nowTotal = s.stats?.total || 0
            if (nowTotal > baseTotal) {
              clearInterval(syncWatchRef.current)
              syncWatchRef.current = null
              setSyncingLabel('')
              soundEngine.playBubblePop()
              flip(`🎉 已从你的【${platLabel}】Web 登录态自动同步 ${nowTotal - baseTotal} 条新收藏！`)
              return
            }
          }
          if (ticks >= 20) {
            clearInterval(syncWatchRef.current)
            syncWatchRef.current = null
            setSyncingLabel('')
          }
        }, 1600)
      }

      const onInteract = async (kind, silent = false) => {
        const r = await api('/interact', { kind })
        if (kind === 'wake' && !silent) {
          flip(r.ok ? '💭 大肥鱼已经在左侧会话里开口跟你说悄悄话啦！' : (r.why || '还没睡醒'))
        }
        if (kind === 'cure_belly') {
          flip('🤲 揉完小肚皮，大肥鱼终于翻回正常泳姿啦！')
        }
        refresh()
      }

      const onScrapeAlgae = async () => {
        const r = await api('/tank/scrape', {})
        if (r.ok) {
          flip(r.rescuedGem
            ? `✨ 绿藻刮干净变空气缸啦！顺手唤醒：《${r.rescuedGem.title.slice(0, 18)}》`
            : '✨ 唰——鱼缸擦得亮晶晶！')
        }
        refresh()
      }

      const onSwitchTheme = async (tankTheme) => {
        await api('/config', { tankTheme })
        refresh()
      }

      const onEquipSpecies = async (speciesId) => {
        const r = await api('/dex/equip', { speciesId })
        if (r.ok) flip(speciesId ? `✨ 已换上【${r.fish?.appearance?.speciesTitle}】外观！` : '已恢复自动进化外观')
        refresh()
      }

      const onFeedSmart = async (input) => {
        setBusy(true)
        const r = await api('/feed/smart', { input })
        setBusy(false)
        if (r.ok) {
          flip(`🐳 啊呜！吞下 ${r.ingest?.totalProcessed || 1} 口营养，快看朋友圈动态～`)
          refresh()
          return true
        }
        flip(r.why || '这口没嚼动，换个链接或文件试试～')
        return false
      }

      const onFeedFile = async (file) => {
        setBusy(true)
        try {
          const content = await file.text()
          const r = await api('/feed/import', { content, filename: file.name })
          flip(r.ok ? `🐳 啊呜一口闷！吃进了 ${r.ingest?.totalProcessed || 0} 条收藏！` : (r.why || '文件没认出来'))
          if (r.ok) refresh()
        } finally {
          setBusy(false)
        }
      }

      const onFeedLocalBookmarks = async () => {
        setBusy(true)
        const r = await api('/feed/local-bookmarks', {})
        setBusy(false)
        flip(r.ok
          ? `🌐 已直接吃进本机 ${r.browsersFound?.join(' + ')} 共 ${r.ingest?.totalProcessed || 0} 条书签！`
          : (r.why || '没找到默认浏览器书签'))
        if (r.ok) refresh()
      }

      const onQuickDemo = async () => {
        setBusy(true)
        const r = await api('/feed/demo', {})
        setBusy(false)
        flip(r.ok ? `🎉 哇！一口吃下 ${r.ingest?.totalProcessed || 0} 条跨平台美味，还发了条朋友圈！` : '没喂进去')
        refresh()
      }

      const onMomentCreate = async () => {
        const r = await api('/moments/create', {})
        if (r.ok) flip('📱 大肥鱼刚发了一条新朋友圈！')
        refresh()
      }

      const onMomentLike = async (id) => {
        await api('/moments/like', { id })
        refresh()
      }

      const onMomentReply = async (id, text) => {
        const r = await api('/moments/reply', { id, text })
        if (r.ok) flip('😼 大肥鱼秒回了你的评论！')
        refresh()
      }

      const onReanalyze = async () => {
        setBusy(true)
        const r = await api('/analyze', {})
        setBusy(false)
        flip(r.ok ? '✨ 重新消化完毕！' : '刷新失败')
        refresh()
      }

      const onRevisit = async (id) => {
        await api('/items/revisit', { id })
        await api('/analyze', {})
        flip('🎉 又清掉一条吃灰宝藏，为你骄傲！')
        refresh()
      }

      const onSaveConfig = async (patch) => {
        const r = await api('/config', patch)
        flip(r.ok ? '已记住啦 ✨' : (r.why || '没存上'))
        refresh()
      }

      const onSaveSecrets = async (patch) => {
        setBusy(true)
        const r = await api('/secrets', patch)
        setBusy(false)
        flip(r.ok ? '🔐 私密口令已安全锁好' : '保存失败')
        refresh()
      }

      const onClearVault = async () => {
        setBusy(true)
        const r = await api('/vault/clear', {})
        setBusy(false)
        flip(r.ok ? '🫧 咕噜咕噜，变回干净的小鱼苗啦！' : '清空失败')
        refresh()
      }

      if (!status) {
        return h('div', { className: 'sf-wrap' },
          h('div', { className: 'sf-card', style: { textAlign: 'center', padding: 28, opacity: 0.75 } }, '🐳 小肥鱼正在吐着泡泡游过来…'))
      }

      const tabs = [
        ['aquarium', '🐟 鱼缸'],
        ['persona', `🪞 懂我 & 图鉴 (${status.dex?.unlockedCount || 1}/${status.dex?.totalCount || 12})`],
        ['vault', `🗂️ 肚子里 (${status.stats?.total || 0})`],
        ['settings', '⚙️ 小窝'],
      ]

      return h('div', { className: 'sf-wrap' },
        h('div', { className: 'sf-nav' },
          tabs.map(([k, label]) =>
            h('button', {
              key: k,
              className: `sf-tab${tab === k ? ' on' : ''}`,
              onClick: () => setTab(k),
            }, label)),
        ),
        tab === 'aquarium' ? h(AquariumView, {
          status,
          onInteract,
          onScrapeAlgae,
          onSwitchTheme,
          onFeedSmart,
          onFeedFile,
          onFeedLocalBookmarks,
          onLaunchWebSync,
          onOpenExtensionDir,
          syncingLabel,
          onQuickDemo,
          onMomentCreate,
          onMomentLike,
          onMomentReply,
          onGoPersona: () => setTab('persona'),
          busy,
        }) : null,
        tab === 'persona' ? h(PersonaAndShareView, {
          status,
          onReanalyze,
          onRevisit,
          onEquipSpecies,
          onGoTank: () => setTab('aquarium'),
          flip,
          busy,
        }) : null,
        tab === 'vault' ? h(BellyVaultView, { status, flip, onRefresh: refresh }) : null,
        tab === 'settings' ? h(CozySettingsView, { status, onSaveConfig, onSaveSecrets, onClearVault, busy }) : null,
        toast ? h('div', { className: 'sf-toast' }, toast) : null,
      )
    }

    /* ============================================================
     * 全局角落真鱼悬浮桌宠（同步支持失鳔翻肚仰泳、自由拖拽与拖入即食）
     * ============================================================ */

    function buildMiniWhaleHtml(fish, { eating = false, happy = false } = {}) {
      const app = fish?.appearance || {}
      const pal = app.palette || { primary: '#3b82f6', belly: '#eff6ff', fin: '#60a5fa', accent: '#38bdf8' }
      const hat = app.hat?.icon || '🫧'
      const bellyUp = Boolean(app.bellyUp) && !eating
      const eye = bellyUp
        ? '<circle cx="95" cy="50" r="5.5" fill="#fff" stroke="#0f172a" stroke-width="1.6"/><circle cx="95" cy="50" r="2.2" fill="#0f172a"/>'
        : (happy
            ? '<path d="M88 50 Q94 43 100 50" stroke="#0f172a" stroke-width="2.6" stroke-linecap="round" fill="none"/>'
            : '<circle cx="95" cy="50" r="6" fill="#0f172a"/><circle cx="97" cy="48" r="2.2" fill="#fff"/>')
      const mouth = eating
        ? '<ellipse cx="104" cy="60" rx="5" ry="6.5" fill="#881337"/><ellipse cx="104" cy="63" rx="3.5" ry="2.2" fill="#fb7185"/>'
        : '<path d="M99 59 Q103 63 108 59" stroke="#0f172a" stroke-width="2" stroke-linecap="round" fill="none"/>'

      return `
        <svg class="sf-whale-svg${eating || happy ? ' excited squish' : ''}${bellyUp ? ' belly-up' : ''}" width="66" height="52" viewBox="0 0 136 106" fill="none">
          <g class="sf-body-bob">
            <g class="sf-tail"><path d="M32 58 C20 50,11 38,16 34 C22 30,29 45,33 54 C29 64,22 79,16 75 C11 71,20 62,32 58 Z" fill="${pal.fin}"/></g>
            <path d="M30 58 C30 26,114 24,114 57 C114 86,30 88,30 58 Z" fill="${pal.primary}"/>
            <path d="M35 63 C54 60,94 61,112 62 C106 84,43 85,35 63 Z" fill="${pal.belly || '#eff6ff'}" opacity="0.93"/>
            <ellipse cx="67" cy="36" rx="15" ry="4.8" transform="rotate(-10 67 36)" fill="#fff" opacity="0.32"/>
            ${eye}
            <ellipse cx="89" cy="58" rx="5.5" ry="3" fill="#fb7185" opacity="0.72"/>
            ${mouth}
            <g class="sf-flipper"><ellipse cx="72" cy="72" rx="10" ry="5.8" transform="rotate(24 72 72)" fill="${pal.fin}"/></g>
            ${bellyUp ? '' : `<text x="68" y="25" font-size="18">${hat}</text>`}
          </g>
        </svg>
      `
    }

    function mountGlobalFloatingOverlay() {
      if (typeof document === 'undefined') return () => {}
      ensureStyles()
      let host = document.getElementById('sf-global-float-root')
      if (!host) {
        host = document.createElement('div')
        host.id = 'sf-global-float-root'
        document.body.appendChild(host)
      }

      let savedPos = null
      try { savedPos = JSON.parse(localStorage.getItem('sf_float_xy') || 'null') } catch { savedPos = null }

      let pos = savedPos || { right: 20, bottom: 20 }
      let collapsed = false
      let showBubble = false
      let showFeedInput = false
      let faceState = 'normal'
      let latest = null
      let bubbleTimer = null

      const popBubble = (msg, duration = 3600) => {
        if (msg && latest?.fish) latest = { ...latest, fish: { ...latest.fish, moodBubble: msg } }
        showBubble = true
        clearTimeout(bubbleTimer)
        bubbleTimer = setTimeout(() => { showBubble = false; renderDom() }, duration)
      }

      const applyPosStyle = (el) => {
        if (!el) return
        if (pos.left !== undefined && pos.top !== undefined) {
          el.style.left = `${Math.max(8, Math.min(window.innerWidth - 96, pos.left))}px`
          el.style.top = `${Math.max(8, Math.min(window.innerHeight - 90, pos.top))}px`
          el.style.right = 'auto'
          el.style.bottom = 'auto'
        } else {
          el.style.right = `${pos.right ?? 20}px`
          el.style.bottom = `${pos.bottom ?? 20}px`
        }
      }

      const renderDom = () => {
        if (!host) return
        if (!latest?.config?.floatingPet || !latest?.fish) {
          host.innerHTML = ''
          return
        }
        const fish = latest.fish
        const sp = fish.appearance?.speciesTitle || '灵魂肥鱼'

        host.innerHTML = `
          <div class="sf-corner-root${showFeedInput ? ' open' : ''}" id="sf-corner-box">
            ${showBubble && !collapsed ? `<div class="sf-corner-bubble"><b>Lv.${fish.level} ${sp}</b><br/>${String(fish.moodBubble || '').replace(/</g, '&lt;')}</div>` : ''}
            ${showFeedInput && !collapsed ? `
              <div class="sf-corner-feedpop">
                <input id="sf-corner-input" placeholder="粘链接/口令回车即吞…" />
                <button class="sf-mini-pill" id="sf-corner-send">喂</button>
              </div>
            ` : ''}
            <div class="sf-corner-actions">
              ${collapsed ? '' : '<button class="sf-mini-pill" id="sf-act-pet">👋摸摸</button><button class="sf-mini-pill" id="sf-act-feed">+喂一口</button>'}
            </div>
            <div class="sf-corner-fishbox" id="sf-corner-whale" title="拖拽可挪位置 · 直接拖文件/链接到我嘴里吃 · 左键摸摸 · 右键收起">
              ${collapsed
                ? `<span style="font-size:18px;padding:2px 4px;">🫧</span>`
                : buildMiniWhaleHtml(fish, { eating: faceState === 'eating', happy: faceState === 'happy' })}
            </div>
          </div>
        `

        const rootBox = document.getElementById('sf-corner-box')
        const whaleBtn = document.getElementById('sf-corner-whale')
        applyPosStyle(rootBox)

        if (whaleBtn && rootBox) {
          whaleBtn.onmousedown = (e) => {
            if (e.button !== 0) return
            const startX = e.clientX
            const startY = e.clientY
            const rect = rootBox.getBoundingClientRect()
            let moved = false

            const onMove = (ev) => {
              const dx = ev.clientX - startX
              const dy = ev.clientY - startY
              if (Math.hypot(dx, dy) > 5) moved = true
              if (moved) {
                pos = { left: rect.left + dx, top: rect.top + dy }
                applyPosStyle(rootBox)
              }
            }
            const onUp = async () => {
              window.removeEventListener('mousemove', onMove)
              window.removeEventListener('mouseup', onUp)
              if (moved) {
                try { localStorage.setItem('sf_float_xy', JSON.stringify(pos)) } catch { /* ignore */ }
              } else if (collapsed) {
                collapsed = false
                renderDom()
              } else {
                faceState = 'happy'
                const r = await api('/interact', { kind: fish.appearance?.bellyUp ? 'cure_belly' : 'poke' })
                if (r.ok && r.fish) latest = { ...latest, fish: r.fish }
                popBubble()
                renderDom()
                setTimeout(() => { faceState = 'normal'; renderDom() }, 900)
              }
            }
            window.addEventListener('mousemove', onMove)
            window.addEventListener('mouseup', onUp)
          }

          whaleBtn.oncontextmenu = (e) => {
            e.preventDefault()
            collapsed = !collapsed
            showFeedInput = false
            renderDom()
          }

          whaleBtn.ondragover = (e) => {
            e.preventDefault()
            whaleBtn.classList.add('dropping')
            if (faceState !== 'eating') { faceState = 'eating'; renderDom() }
          }
          whaleBtn.ondragleave = () => {
            whaleBtn.classList.remove('dropping')
            faceState = 'normal'
            renderDom()
          }
          whaleBtn.ondrop = async (e) => {
            e.preventDefault()
            faceState = 'eating'
            renderDom()
            const file = e.dataTransfer?.files?.[0]
            let r = null
            if (file) {
              const content = await file.text()
              r = await api('/feed/import', { content, filename: file.name })
            } else {
              const text = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain') || ''
              if (text.trim()) r = await api('/feed/smart', { input: text.trim() })
            }
            faceState = 'happy'
            if (r?.ok) {
              if (r.fish) latest = { ...latest, fish: r.fish }
              popBubble(`🐳 啊呜！吞下 ${r.ingest?.totalProcessed || 1} 口新收藏～`)
              window.dispatchEvent(new CustomEvent('soulfish:updated', { detail: latest }))
            } else {
              popBubble(r?.why || '这口没嚼动哦～')
            }
            renderDom()
            setTimeout(() => { faceState = 'normal'; renderDom() }, 1000)
          }
        }

        const petBtn = document.getElementById('sf-act-pet')
        if (petBtn) {
          petBtn.onclick = async (e) => {
            e.stopPropagation()
            faceState = 'happy'
            const r = await api('/interact', { kind: 'pet' })
            if (r.ok && r.fish) latest = { ...latest, fish: r.fish }
            popBubble()
            renderDom()
            setTimeout(() => { faceState = 'normal'; renderDom() }, 900)
          }
        }

        const feedToggle = document.getElementById('sf-act-feed')
        if (feedToggle) {
          feedToggle.onclick = (e) => {
            e.stopPropagation()
            showFeedInput = !showFeedInput
            renderDom()
            setTimeout(() => document.getElementById('sf-corner-input')?.focus(), 30)
          }
        }

        const sendBtn = document.getElementById('sf-corner-send')
        const inputEl = document.getElementById('sf-corner-input')
        const doQuickFeed = async () => {
          const val = inputEl?.value?.trim()
          if (!val) return
          showFeedInput = false
          faceState = 'eating'
          renderDom()
          const r = await api('/feed/smart', { input: val })
          faceState = 'happy'
          if (r.ok) {
            if (r.fish) latest = { ...latest, fish: r.fish }
            popBubble(`🐳 好吃！消化了 ${r.ingest?.totalProcessed || 1} 条新营养！`)
          } else {
            popBubble(r.why || '没吃进去～')
          }
          renderDom()
          setTimeout(() => { faceState = 'normal'; renderDom() }, 1000)
        }
        if (sendBtn) sendBtn.onclick = doQuickFeed
        if (inputEl) inputEl.onkeydown = (e) => { if (e.key === 'Enter') doQuickFeed() }
      }

      const poll = async () => {
        const s = await api('/status')
        if (s.ok) {
          latest = s
          renderDom()
        }
      }

      const onCustomUpdate = (ev) => {
        if (ev?.detail) {
          latest = ev.detail
          renderDom()
        }
      }

      window.addEventListener('soulfish:updated', onCustomUpdate)
      poll()
      const timer = setInterval(poll, 25000)

      return () => {
        clearInterval(timer)
        clearTimeout(bubbleTimer)
        window.removeEventListener('soulfish:updated', onCustomUpdate)
        if (host && host.parentNode) host.parentNode.removeChild(host)
      }
    }

    const inject = ['slots']
    const NAMES = { nav: '灵魂肥鱼' }

    function apply(ctx) {
      ctx.effect(() => {
        const disposeOverlay = mountGlobalFloatingOverlay()
        const disposeSlot = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: NS, order: 9, label: () => NAMES.nav },
            FishConsoleSection,
          ),
          'dsh-soul-fish: settings section',
        )
        return () => {
          try { disposeOverlay?.() } catch { /* ignore */ }
          try { disposeSlot?.() } catch { /* ignore */ }
        }
      }, 'dsh-soul-fish: client ui')
    }

    exports.apply = apply
    exports.inject = inject
    exports.FishConsoleSection = FishConsoleSection
    return module.exports
  },
})
