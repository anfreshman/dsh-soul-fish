/**
 * util.js —— 基础工具：短 ID、哈希指纹、隐私脱敏、中英分词、时间工具
 *
 * 零外部依赖，纯确定性函数，方便单测。
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export function shortId(prefix = 'sf') {
  return `${prefix}_${Date.now().toString(36)}_${randomBytes(4).toString('hex')}`
}

export function sha256Hex(input) {
  return createHash('sha256').update(String(input ?? ''), 'utf8').digest('hex')
}

export function contentFingerprint({ platform = '', title = '', url = '' }) {
  const cleanUrl = stripSensitiveUrlParams(url)
  const normTitle = String(title ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  return sha256Hex(`${String(platform).toLowerCase()}|${normTitle}|${cleanUrl}`).slice(0, 24)
}

export function clip(text, max = 200) {
  const s = String(text ?? '').trim().replace(/\s+/g, ' ')
  if (s.length <= max) return s
  return `${s.slice(0, Math.max(0, max - 1)).trimEnd()}…`
}

export function safeEqual(a, b) {
  const sa = Buffer.from(String(a ?? ''), 'utf8')
  const sb = Buffer.from(String(b ?? ''), 'utf8')
  if (!sa.length || sa.length !== sb.length) return false
  return timingSafeEqual(sa, sb)
}

const SENSITIVE_QUERY_KEYS = new Set([
  'token', 'access_token', 'auth', 'key', 'apikey', 'api_key', 'secret',
  'sessdata', 'bili_jct', 'cookie', 'session', 'sessionid', 'sig', 'signature',
  'password', 'passwd', 'pwd', 'code', 'state', 'xsec_token',
])

export function stripSensitiveUrlParams(rawUrl) {
  const str = String(rawUrl ?? '').trim()
  if (!str) return ''
  try {
    const u = new URL(str)
    for (const k of [...u.searchParams.keys()]) {
      if (SENSITIVE_QUERY_KEYS.has(k.toLowerCase())) {
        u.searchParams.delete(k)
      }
    }
    return u.toString()
  } catch {
    return str.replace(/([?&])(token|access_token|sessdata|bili_jct|xsec_token|api_key|secret)=[^&#]*/gi, '$1$2=[REDACTED]')
  }
}

/**
 * 本地隐私脱敏过滤器：发往任何外部 LLM 或导出分享前剥离敏感个人信息（手机号、邮箱、身份证、密钥串）。
 */
export function redactPII(input) {
  let s = String(input ?? '')
  if (!s) return ''
  // Email
  s = s.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]')
  // 中国大陆 18 位身份证号（严格校验出生年月区间 19xx/20xx，避免误伤普通长数字 ID）
  s = s.replace(/\b[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]\b/g, '[ID_CARD]')
  // 中国大陆手机号
  s = s.replace(/(?<!\d)1[3-9]\d{9}(?!\d)/g, '[PHONE]')
  // 常见 API Key / Bearer Token
  s = s.replace(/\b(sk-[a-zA-Z0-9_-]{16,}|ghp_[a-zA-Z0-9]{20,}|SESSDATA=[^;\s]+)/g, '[SECRET]')
  // URL 内敏感参数
  s = s.replace(/([?&])(token|access_token|sessdata|bili_jct|xsec_token|api_key|secret)=[^&#\s]*/gi, '$1$2=[REDACTED]')
  return s
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'you', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'what', 'how', 'why', 'when', 'where', 'who', 'all',
  'can', 'will', 'just', 'into', 'out', 'about', 'more', 'some', 'one', 'new', 'use', 'using',
  'http', 'https', 'www', 'com', 'org', 'net', 'html', 'bilibili', 'zhihu', 'xiaohongshu',
  'douyin', 'kuaishou', 'youtube', 'github', 'reddit',
  '一个', '一些', '这个', '那个', '怎么', '如何', '什么', '为什么', '可以', '就是', '不是',
  '我们', '你们', '他们', '自己', '知道', '看到', '觉得', '真的', '非常', '特别', '分享',
  '视频', '收藏', '合集', '最新', '全集', '官方', '完整版', '第一', '没有', '已经', '还是',
])

/**
 * 轻量中英混合分词：英文按词根切分，中文提取连续汉字双字词（Bigram）+ 高信息量词块，
 * 无需加载几十 MB 分词词典即可支撑本地 TF-IDF 向量聚类。
 */
export function tokenize(text) {
  const norm = String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
  const tokens = []

  // 英文/数字技术词（如 python, react, gpt4, rust, llm, etf）
  const enMatches = norm.match(/[a-z][a-z0-9+#.-]{1,24}/g) ?? []
  for (const w of enMatches) {
    const clean = w.replace(/^[.-]+|[.-]+$/g, '')
    if (clean.length >= 2 && !STOPWORDS.has(clean)) tokens.push(clean)
  }

  // 中文连续片段：既保留 2-4 字短块，也切双字 Bigram 提高召回
  const zhRuns = norm.match(/[\u4e00-\u9fa5]{2,}/g) ?? []
  for (const run of zhRuns) {
    if (run.length <= 4) {
      if (!STOPWORDS.has(run)) tokens.push(run)
    } else {
      for (let i = 0; i < run.length - 1; i++) {
        const bi = run.slice(i, i + 2)
        if (!STOPWORDS.has(bi)) tokens.push(bi)
      }
    }
  }
  return tokens
}

export function isLateNightHour(tsMs, tzOffsetHours = 8) {
  if (!Number.isFinite(tsMs) || tsMs <= 0) return false
  const d = new Date(tsMs + tzOffsetHours * 3600_000)
  const h = d.getUTCHours()
  return h >= 0 && h < 5
}

export function periodLabelOf(tsMs) {
  const d = new Date(Number.isFinite(tsMs) && tsMs > 0 ? tsMs : Date.now())
  const y = d.getFullYear()
  const q = Math.floor(d.getMonth() / 3) + 1
  return `${y}-Q${q}`
}

export function monthLabelOf(tsMs) {
  const d = new Date(Number.isFinite(tsMs) && tsMs > 0 ? tsMs : Date.now())
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
