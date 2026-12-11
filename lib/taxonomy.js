/**
 * taxonomy.js —— 六维灵魂基因词典、理想vs本能分类器、平台识别与行动化提取器
 *
 * 六维基因（同时兼容中英文全平台收藏夹）：
 *   1. geek    求知/极客（编程、AI、科学、硬件、数码、架构、数学、开源）
 *   2. builder 搞钱/事业（副业、独立开发、投资理财、商业、职场、效率、出海、营销）
 *   3. foodie  享乐/干饭（美食、菜谱、做饭、探店、咖啡、烘焙、旅游、穿搭、好物）
 *   4. otaku   二次元/审美（动漫、游戏、插画、音乐、摄影、设计、电影、VTB、鬼畜）
 *   5. cozy    情绪/治愈（猫狗萌宠、心理、冥想、家居、露营、植物、睡眠、读书、生活美学）
 *   6. chaos   混沌/吃瓜（热搜八卦、吐槽、沙雕搞笑、奇闻、悬疑、整活、段子、辩论）
 */

export const TRAIT_META = {
  geek: {
    key: 'geek',
    label: '求知极客',
    short: '极客',
    emoji: '⚡',
    color: '#3b82f6',
    intentDefault: 'aspiration',
    desc: '对底层原理、技术工具与硬核知识有天然囤积癖',
  },
  builder: {
    key: 'builder',
    label: '搞钱事业',
    short: '搞钱',
    emoji: '🪙',
    color: '#f59e0b',
    intentDefault: 'aspiration',
    desc: '总在寻找杠杆、商业闭环、效率进化与人生破局点',
  },
  foodie: {
    key: 'foodie',
    label: '享乐干饭',
    short: '干饭',
    emoji: '🍜',
    color: '#ef4444',
    intentDefault: 'indulgence',
    desc: '热爱人间烟火、美食探店、旅行攻略与感官确幸',
  },
  otaku: {
    key: 'otaku',
    label: '次元审美',
    short: '次元',
    emoji: '🎨',
    color: '#8b5cf6',
    intentDefault: 'indulgence',
    desc: '在游戏、番剧、音乐、视觉设计与幻想世界里充电',
  },
  cozy: {
    key: 'cozy',
    label: '情绪治愈',
    short: '治愈',
    emoji: '🌿',
    color: '#10b981',
    intentDefault: 'mixed',
    desc: '关注内心秩序、萌宠自然、阅读哲思与温柔生活空间',
  },
  chaos: {
    key: 'chaos',
    label: '混沌吃瓜',
    short: '吃瓜',
    emoji: '🎭',
    color: '#ec4899',
    intentDefault: 'indulgence',
    desc: '无法拒绝互联网神展开、抽象整活、冷门奇闻与人类观察',
  },
}

export const TRAIT_KEYS = Object.keys(TRAIT_META)

const TRAIT_KEYWORDS = {
  geek: [
    'ai', 'llm', 'gpt', 'claude', 'deepseek', 'agent', 'mcp', 'rag', 'python', 'rust', 'golang',
    'javascript', 'typescript', 'react', 'vue', 'nextjs', 'tauri', 'electron', 'docker', 'k8s',
    'linux', 'sql', 'sqlite', 'postgres', 'github', 'git', 'open source', 'algorithm', 'coding',
    'programming', 'machine learning', 'cuda', 'gpu', 'compiler', 'nvim', 'vscode', 'cursor',
    '编程', '代码', '算法', '大模型', '人工智能', '开源', '架构', '后端', '前端', '全栈', '数据库',
    '源码', '开发', '程序员', '计算机', '服务器', '终端', '芯片', '显卡', '数码', '硬核', '科普',
    '数学', '物理', '论文', '深度学习', '神经网络', '自动化测试', '抓包', '逆向', '插件', '脚本',
  ],
  builder: [
    'saas', 'micro-saas', 'indie hacker', 'startup', 'mrr', 'arr', 'seo', 'stripe', 'paddle',
    'monetize', 'marketing', 'product hunt', 'freelance', 'invest', 'etf', 'quant', 'trading',
    'finance', 'productivity', 'notion', 'obsidian', 'workflow', 'side project', 'solopreneur',
    '副业', '出海', '变现', '赚钱', '搞钱', '创业', '独立开发', '商业', '商业模式', '理财', '基金',
    '量化', '股票', '投资', '财务', '资产', '被动收入', '简历', '面试', '跳槽', '晋升', '职场',
    '效率', '复盘', '时间管理', '知识库', '个人ip', '自媒体', '运营', '增长', '引流', '选品', '电商',
  ],
  foodie: [
    'recipe', 'cooking', 'pasta', 'coffee', 'baking', 'restaurant', 'travel', 'itinerary', 'tokyo',
    'foodie', 'meal prep', 'kitchen', 'outfit', 'ootd', 'skincare', 'shopping',
    '美食', '菜谱', '食谱', '做饭', '家常菜', '减脂餐', '空气炸锅', '烘焙', '甜品', '奶茶', '咖啡',
    '探店', '火锅', '烧烤', '拉面', '宵夜', '早餐', '便当', '旅游', '旅行', '攻略', '酒店', '机票',
    '签证', '穿搭', '护肤', '好物', '测评', '种草', '开箱', '买买买',
  ],
  otaku: [
    'anime', 'manga', 'steam', 'gamedev', 'indie game', 'roguelike', 'godot', 'unity', 'unreal',
    'pixel art', 'blender', 'illustration', 'figma', 'design', 'ui', 'ux', 'music', 'spotify',
    'playlist', 'cinema', 'movie', 'vtuber', 'live2d', 'cosplay',
    '游戏', '独立游戏', '单机', '通关', '实况', '攻略', '动漫', '番剧', '二次元', '插画', '画画',
    '板绘', '建模', '设计', '审美', '排版', '配色', '摄影', '调色', '剪辑', '歌单', '纯音乐',
    '摇滚', '电影', '影评', '解说', '手办', '虚拟主播',
  ],
  cozy: [
    'cozy', 'cat', 'dog', 'pet', 'mindfulness', 'meditation', 'journal', 'reading', 'book',
    'philosophy', 'psychology', 'camping', 'plants', 'interior', 'minimalism', 'sleep', 'lofi',
    '健身', '减脂', '瑜伽', '跑步', '拉伸', '体态', '睡眠', '助眠', '白噪音', '冥想', '心理学',
    '治愈', '猫咪', '小猫', '修勾', '宠物', '鱼缸', '绿植', '露营', '徒步', '租房改造', '家居',
    '收纳', '断舍离', '极简', '读书', '书单', '哲学', '播客', '散步', '情绪',
  ],
  chaos: [
    'meme', 'funny', 'drama', 'roast', 'wtf', 'weird', 'mystery', 'true crime', 'shitpost',
    '搞笑', '沙雕', '鬼畜', '抽象', '整活', '吐槽', '离谱', '逆天', '吃瓜', '八卦', '热搜',
    '塌房', '神回复', '段子', '名场面', '迷惑行为', '悬疑', '奇闻', '未解之谜', '辩论', '对线',
  ],
}

// 明确代表“我想变强/自律/学习”的强信号词（覆盖分类默认倾向）
const ASPIRATION_SIGNALS = [
  'tutorial', 'course', 'guide', 'roadmap', 'learn', 'how to', 'architecture', 'workout', 'study',
  '教程', '入门', '精通', '实战', '指南', '路线图', '干货', '学习', '笔记', '课程', '训练', '计划',
  '自律', '健身', '减脂', '背单词', '英语', '面试', '源码', '论文', '方法论', '复盘', '框架',
]

// 明确代表“当下爽一下/摸鱼/种草消费”的强信号词
const INDULGENCE_SIGNALS = [
  'meme', 'funny', 'vlog', 'asmr', 'haul', 'mukbang', 'gossip',
  '搞笑', '鬼畜', '摸鱼', '吃播', '探店', '种草', '开箱', '八卦', '吃瓜', '爽文', '下饭', '整活',
  '沙雕', '吐槽', '合集', '名场面', '宵夜', '甜品',
]

export const PLATFORM_LABELS = {
  bilibili: 'B站',
  bili: 'B站',
  zhihu: '知乎',
  xiaohongshu: '小红书',
  xhs: '小红书',
  douyin: '抖音',
  kuaishou: '快手',
  youtube: 'YouTube',
  spotify: 'Spotify',
  github: 'GitHub',
  reddit: 'Reddit',
  twitter: 'X/Twitter',
  bookmark: '浏览器书签',
  manual: '随手投喂',
}

export function normalizePlatform(rawPlatform = '', url = '') {
  const p = String(rawPlatform ?? '').trim().toLowerCase()
  if (p === 'bili' || p === 'bilibili' || p === 'b站') return 'bilibili'
  if (p === 'xhs' || p === 'xiaohongshu' || p === 'red' || p === '小红书') return 'xiaohongshu'
  if (p === 'zhihu' || p === '知乎') return 'zhihu'
  if (p === 'douyin' || p === '抖音') return 'douyin'
  if (p === 'kuaishou' || p === '快手') return 'kuaishou'
  if (p === 'yt' || p === 'youtube') return 'youtube'
  if (p === 'gh' || p === 'github') return 'github'
  if (p === 'x' || p === 'twitter') return 'twitter'
  if (p && PLATFORM_LABELS[p]) return p

  const u = String(url ?? '').toLowerCase()
  if (u.includes('bilibili.com') || u.includes('b23.tv')) return 'bilibili'
  if (u.includes('zhihu.com')) return 'zhihu'
  if (u.includes('xiaohongshu.com') || u.includes('xhslink.com')) return 'xiaohongshu'
  if (u.includes('douyin.com')) return 'douyin'
  if (u.includes('kuaishou.com')) return 'kuaishou'
  if (u.includes('youtube.com') || u.includes('youtu.be')) return 'youtube'
  if (u.includes('spotify.com')) return 'spotify'
  if (u.includes('github.com')) return 'github'
  if (u.includes('reddit.com')) return 'reddit'
  if (u.includes('x.com') || u.includes('twitter.com')) return 'twitter'
  return p || 'bookmark'
}

/**
 * 单条收藏分类器：计算 6 维营养权重 + 判定理想自我(aspiration) vs 真实本能(indulgence) + 提取可执行动作清单
 */
export function classifyBookmark({ title = '', summary = '', tags = [], folder = '', platform = '', url = '', itemType = '' } = {}) {
  const normPlat = normalizePlatform(platform, url)
  const blob = `${title} ${summary} ${folder} ${(tags || []).join(' ')}`.toLowerCase()

  const scores = { geek: 0, builder: 0, foodie: 0, otaku: 0, cozy: 0, chaos: 0 }

  // 平台微弱先验（仅在正文信号不足时起辅助作用）
  if (normPlat === 'github') scores.geek += 2.5
  if (normPlat === 'spotify') scores.otaku += 1.5
  if (normPlat === 'xiaohongshu') { scores.foodie += 0.6; scores.cozy += 0.5 }
  if (normPlat === 'zhihu') { scores.geek += 0.5; scores.builder += 0.4 }
  if (normPlat === 'douyin' || normPlat === 'kuaishou') { scores.foodie += 0.4; scores.chaos += 0.5 }

  for (const key of TRAIT_KEYS) {
    for (const kw of TRAIT_KEYWORDS[key]) {
      if (blob.includes(kw)) {
        // 标题直接命中权重更高
        const inTitle = title.toLowerCase().includes(kw)
        scores[key] += inTitle ? 2.0 : 1.0
      }
    }
  }

  const maxScore = Math.max(...Object.values(scores))
  if (maxScore === 0) {
    // 无明显关键词命中时给温和中性分
    scores.cozy = 1
    scores.geek = 0.8
  }

  // 判定 Aspiration vs Indulgence
  let aspHits = 0
  let indHits = 0
  for (const kw of ASPIRATION_SIGNALS) if (blob.includes(kw)) aspHits++
  for (const kw of INDULGENCE_SIGNALS) if (blob.includes(kw)) indHits++

  const sortedTraits = [...TRAIT_KEYS].sort((a, b) => scores[b] - scores[a])
  const topTrait = sortedTraits[0]

  let intentKind = TRAIT_META[topTrait]?.intentDefault || 'mixed'
  if (aspHits > indHits && aspHits >= 1) intentKind = 'aspiration'
  else if (indHits > aspHits && indHits >= 1) intentKind = 'indulgence'

  // 轻量“收藏行动化”提取（菜谱 / 旅行探店 / 教程待办）
  const actionPayload = extractActionable(title, summary, tags, normPlat)
  const inferredType = itemType || actionPayload.kind || (normPlat === 'github' ? 'repo' : 'post')

  return {
    platform: normPlat,
    traits: scores,
    topTrait,
    intentKind,
    itemType: inferredType,
    actionPayload,
  }
}

function shortBookTitle(title = '', max = 24) {
  const clean = String(title ?? '')
    .replace(/【[^】]{1,10}】/g, '')
    .replace(/[（(][^）)]*$/g, '')
    .trim() || String(title ?? '').trim()
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`
}

function extractActionable(title = '', summary = '', tags = [], platform = '') {
  const text = `${title}\n${summary}`
  const lower = text.toLowerCase()
  const st = shortBookTitle(title, 24)

  if (/(菜谱|食谱|做法|空气炸锅|减脂餐|recipe|ingredients|料理|烘焙)/i.test(lower)) {
    return {
      kind: 'recipe',
      badge: '🍳 待做菜谱',
      nextStep: `备料试做：《${st}》`,
    }
  }
  if (/(旅游|旅行|攻略|行程|探店|打卡|itinerary|travel|hotel|签证)/i.test(lower)) {
    return {
      kind: 'place',
      badge: '🗺️ 待去清单',
      nextStep: `加入出行地图：《${st}》`,
    }
  }
  if (/(教程|实战|入门|课程|源码|路线图|tutorial|course|roadmap|how to)/i.test(lower) || platform === 'github') {
    return {
      kind: 'learn',
      badge: '📚 待学实战',
      nextStep: `花 25 分钟动手跑通：《${st}》`,
    }
  }
  if (/(书单|推荐书|好书|电影片单|歌单|book|reading list)/i.test(lower)) {
    return {
      kind: 'list',
      badge: '🔖 待看片书单',
      nextStep: `挑其中最想看的 1 部开始：《${st}》`,
    }
  }
  return {
    kind: 'bookmark',
    badge: '💡 灵感切片',
    nextStep: `回顾核心观点：《${st}》`,
  }
}
