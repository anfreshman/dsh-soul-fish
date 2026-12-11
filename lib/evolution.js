/**
 * evolution.js —— “千人千鱼”基因进化状态机 + 12 物种盲盒图鉴（含失鳔翻肚咸鱼鲸 & SSR/UR 闪光变异种）+ 动态人设编译器
 */

import { TRAIT_META, TRAIT_KEYS } from './taxonomy.js'

export const EVOLUTION_STAGES = [
  { level: 1, minItems: 0, minXp: 0, label: '胚胎泡泡期', scale: 0.86, desc: '刚破壳的透明蓝小鱼苗，正眼巴巴等着吃你的收藏夹' },
  { level: 2, minItems: 10, minXp: 80, label: '性格分化期', scale: 0.98, desc: '吃出了你的第一口偏爱，长出了明显的性格主色与头饰' },
  { level: 3, minItems: 35, minXp: 260, label: '双基因混血期', scale: 1.08, desc: '主副基因融合完毕，左手理想右手本能，或触发稀有闪光变异' },
  { level: 4, minItems: 100, minXp: 750, label: '灵魂共鸣期', scale: 1.18, desc: '完全吃透你的跨平台数字灵魂，自带专属光环与深度记忆共鸣' },
]

const PALETTES = {
  geek: { primary: '#234f9e', belly: '#dbeafe', fin: '#1e294b', accent: '#4fa3e3', glow: 'rgba(35,79,158,0.38)', filter: 'none', speciesId: 'cyber_eel', species: '赛博极客鱼娘' },
  builder: { primary: '#d97706', belly: '#fef3c7', fin: '#fbbf24', accent: '#f59e0b', glow: 'rgba(245,158,11,0.34)', filter: 'hue-rotate(155deg) saturate(1.12)', speciesId: 'gold_ingot', species: '搞钱管家鱼娘' },
  foodie: { primary: '#ea580c', belly: '#ffedd5', fin: '#fb923c', accent: '#f43f5e', glow: 'rgba(244,63,94,0.32)', filter: 'hue-rotate(135deg) saturate(1.15)', speciesId: 'chubby_foodie', species: '干饭白饭鱼娘' },
  otaku: { primary: '#7c3aed', belly: '#ede9fe', fin: '#a78bfa', accent: '#e879f9', glow: 'rgba(167,139,250,0.36)', filter: 'hue-rotate(48deg) saturate(1.18)', speciesId: 'starry_otaku', species: '次元星空鱼娘' },
  cozy: { primary: '#059669', belly: '#d1fae5', fin: '#34d399', accent: '#2dd4bf', glow: 'rgba(52,211,153,0.32)', filter: 'hue-rotate(-38deg) saturate(1.08)', speciesId: 'forest_healer', species: '森系治愈鱼娘' },
  chaos: { primary: '#db2777', belly: '#fce7f3', fin: '#f472b6', accent: '#fb7185', glow: 'rgba(236,72,153,0.34)', filter: 'hue-rotate(95deg) saturate(1.16)', speciesId: 'melon_detective', species: '前排吃瓜鱼娘' },
}

/**
 * 12 种全收集「蓝色大肥鱼娘（鲸鱼娘）」形态图鉴（含 1 初代蓝鱼娘 + 6 主基因女仆形态 + 4 SSR 稀有变异形态 + 1 UR 传说形态）
 */
export const SPECIES_DEX = [
  {
    id: 'starter_fry',
    rarity: 'N',
    icon: '🐳',
    name: '呆萌蓝鱼娘',
    hint: '初次领养点亮：深海皇家蓝长发+白荷叶女仆发箍+单侧浅蓝蝴蝶结+小蓝鲸刺绣围裙的正统蓝色大肥鱼',
    spriteFilter: 'none',
    palette: { primary: '#234f9e', belly: '#eff6ff', fin: '#1e294b', accent: '#4fa3e3', glow: 'rgba(35,79,158,0.36)' },
  },
  {
    id: 'cyber_eel',
    rarity: 'R',
    icon: '⚡',
    name: '赛博极客鱼娘',
    hint: '「求知极客」成为第一主导基因（≥10 条收藏）',
    spriteFilter: 'saturate(1.12) drop-shadow(0 0 10px rgba(56,189,248,0.45))',
    palette: PALETTES.geek,
  },
  {
    id: 'gold_ingot',
    rarity: 'R',
    icon: '🪙',
    name: '搞钱管家鱼娘',
    hint: '「搞钱事业」成为第一主导基因（≥10 条收藏）',
    spriteFilter: PALETTES.builder.filter,
    palette: PALETTES.builder,
  },
  {
    id: 'chubby_foodie',
    rarity: 'R',
    icon: '🍚',
    name: '干饭白饭鱼娘',
    hint: '「享乐干饭」成为第一主导基因（≥10 条收藏）',
    spriteFilter: 'saturate(1.1) drop-shadow(0 0 10px rgba(251,146,60,0.4))',
    palette: PALETTES.foodie,
  },
  {
    id: 'starry_otaku',
    rarity: 'R',
    icon: '🎨',
    name: '次元星空鱼娘',
    hint: '「次元审美」成为第一主导基因（≥10 条收藏）',
    spriteFilter: PALETTES.otaku.filter,
    palette: PALETTES.otaku,
  },
  {
    id: 'forest_healer',
    rarity: 'R',
    icon: '🌿',
    name: '森系治愈鱼娘',
    hint: '「情绪治愈」成为第一主导基因（≥10 条收藏）',
    spriteFilter: PALETTES.cozy.filter,
    palette: PALETTES.cozy,
  },
  {
    id: 'melon_detective',
    rarity: 'R',
    icon: '🍉',
    name: '前排吃瓜鱼娘',
    hint: '「混沌吃瓜」成为第一主导基因（≥10 条收藏）',
    spriteFilter: PALETTES.chaos.filter,
    palette: PALETTES.chaos,
  },
  {
    id: 'belly_up_salted',
    rarity: 'SSR',
    icon: '🙃',
    name: '失鳔躺平咸鱼娘',
    hint: '隐藏搞笑形态：囤 ≥15 条收藏且硬核干货未读吃灰率 ≥90%（被干货撑到蚊香眼躺平！）',
    bellyUp: true,
    spriteFilter: 'saturate(0.92)',
    palette: { primary: '#64748b', belly: '#f8fafc', fin: '#94a3b8', accent: '#38bdf8', glow: 'rgba(148,163,184,0.38)' },
  },
  {
    id: 'neon_jelly',
    rarity: 'SSR',
    icon: '🪼',
    name: '深海荧光夜行鱼娘',
    hint: '夜行闪光形态：囤 ≥12 条收藏且凌晨深夜（00:00-05:00）收藏占比 ≥25%',
    spriteFilter: 'hue-rotate(-14deg) saturate(1.28) drop-shadow(0 0 14px rgba(34,211,238,0.6))',
    palette: { primary: '#0891b2', belly: '#cffafe', fin: '#a855f7', accent: '#22d3ee', glow: 'rgba(34,211,238,0.5)' },
  },
  {
    id: 'paradox_twin',
    rarity: 'SSR',
    icon: '🎭',
    name: '双面傲娇反差鱼娘',
    hint: '戏剧闪光形态：囤 ≥15 条收藏且「理想 vs 本能」反差指数飙上 85%+',
    spriteFilter: 'hue-rotate(24deg) saturate(1.22) drop-shadow(0 0 14px rgba(236,72,153,0.5))',
    palette: { primary: '#4f46e5', belly: '#fce7f3', fin: '#ec4899', accent: '#38bdf8', glow: 'rgba(236,72,153,0.45)' },
  },
  {
    id: 'golden_koi',
    rarity: 'SSR',
    icon: '🎏',
    name: '鎏金锦鲤祥瑞鱼娘',
    hint: '祥瑞闪光形态：累计投喂/互动亲密度达到 82%+（或搞钱基因 ≥28% 且 ≥15 条）',
    spriteFilter: 'hue-rotate(155deg) saturate(1.35) brightness(1.05) drop-shadow(0 0 14px rgba(250,204,21,0.55))',
    palette: { primary: '#eab308', belly: '#fef9c3', fin: '#ef4444', accent: '#fde047', glow: 'rgba(250,204,21,0.52)' },
  },
  {
    id: 'rainbow_prism',
    rarity: 'UR',
    icon: '🌈',
    name: '七彩琉璃六边形鱼娘',
    hint: '传说全能形态：囤 ≥18 条收藏且六维基因全部均衡分布在 10%–26% 之间',
    spriteFilter: 'saturate(1.32) drop-shadow(0 0 16px rgba(192,132,252,0.68))',
    palette: { primary: '#6366f1', belly: '#fdf4ff', fin: '#34d399', accent: '#f472b6', glow: 'rgba(192,132,252,0.55)' },
  },
]

const DEX_BY_ID = new Map(SPECIES_DEX.map((s) => [s.id, s]))

const HATS_BY_PRIMARY = {
  geek: { id: 'cyber_visor', name: '全息代码护目镜', icon: '🥽' },
  builder: { id: 'gold_crown', name: '小金冠天线', icon: '👑' },
  foodie: { id: 'chef_beret', name: '米其林小厨帽', icon: '🍳' },
  otaku: { id: 'headphone_neko', name: '霓虹猫耳耳机', icon: '🎧' },
  cozy: { id: 'sprout_leaf', name: '发芽小嫩叶', icon: '🌱' },
  chaos: { id: 'detective_cap', name: '吃瓜侦探帽', icon: '🕵️' },
}

const PROPS_BY_SECONDARY = {
  geek: { id: 'mech_keyboard', name: '迷你机械键盘', icon: '⌨️' },
  builder: { id: 'abacus_coin', name: '复利金算盘', icon: '🪙' },
  foodie: { id: 'boba_tea', name: '全糖珍珠奶茶', icon: '🧋' },
  otaku: { id: 'gamepad', name: '复古手柄', icon: '🎮' },
  cozy: { id: 'camomile_cup', name: '洋甘菊热茶', icon: '🍵' },
  chaos: { id: 'watermelon', name: '前排保熟大瓜', icon: '🍉' },
}

const CATCHPHRASES = {
  geek: ['呜…压力一只蓝色大肥鱼？你囤的硬核技术文我都在小蓝鲸围裙里建好索引了，但你跑过哪怕一行吗？', '（内心OS：又是三小时硬核长文…眼角冒汗但还是乖乖记下来）随时考我吧！', '别光顾着囤架构文压力本鱼啦，先把眼前的坑填上嘛！'],
  builder: ['这套搞钱闭环逻辑挺丝滑，所以咱们下周一能上线换三大碗白米饭吗？', '你的收藏夹净资产已经过亿，本鱼娘的深蓝大尾巴都替你拍水加油了！', '认知拉满，执行力正在加载中……呜，别戳我尾巴！'],
  foodie: ['你半夜存的那碗面，把本大肥鱼看饿得抱紧了白米饭碗！', '自律教程存十篇，不如奖励本鱼娘一碗热腾腾的大白米饭回血快～', '今天也要好好干饭！吃饱了才不被满屏任务压力到冒汗💧'],
  otaku: ['审美在线！这个画风很对本鲸鱼娘的胃口，两侧小鳍耳都开心地抖起来啦✨', '三次元压力太大的时候，就躲进鱼缸里喘口气充充电吧。', '检测到高浓度热爱信号，金边女仆裙摆和大鲸鱼尾巴摇摆速度 +50%！'],
  cozy: ['慢慢来嘛，收藏夹吃灰也没关系，本大肥鱼替你收在小蓝鲸围裙口袋里呢。', '小鳍耳扇一扇给你降降噪～今天不用逼自己全看完哦。', '不要压力自己，也不要压力一只蓝色大肥鱼～今天先挑最轻松的一篇看就好。'],
  chaos: ['噗…你居然连这种离谱帖子都偷偷收藏！（内心OS：人类真是太好笑了）', '表面一本正经，背地里狂刷抽象整活，被本大肥鱼抓包了吧！', '前排挪好小板凳晃着鱼尾巴，有新瓜记得第一时间喂我！'],
}

export function buildDexView(unlockedItems = [], activeSpeciesId = 'starter_fry') {
  const set = new Set(unlockedItems || [])
  set.add('species:starter_fry')
  if (activeSpeciesId) set.add(`species:${activeSpeciesId}`)

  const entries = SPECIES_DEX.map((s) => ({
    id: s.id,
    rarity: s.rarity,
    icon: s.icon,
    name: s.name,
    hint: s.hint,
    bellyUp: Boolean(s.bellyUp),
    spriteFilter: s.spriteFilter || 'none',
    primaryColor: s.palette.primary,
    unlocked: set.has(`species:${s.id}`),
    equipped: s.id === activeSpeciesId,
  }))
  const unlockedCount = entries.filter((e) => e.unlocked).length
  return { unlockedCount, totalCount: entries.length, entries }
}

export function computeEvolution({
  dimensions = {},
  totalItems = 0,
  prevFish = null,
  paradoxScore = 0,
  paradoxMetrics = {},
  config = {},
} = {}) {
  const sorted = [...TRAIT_KEYS].sort((a, b) => (Number(dimensions[b]) || 0) - (Number(dimensions[a]) || 0))
  const primaryTrait = sorted[0] || 'geek'
  const secondaryTrait = sorted[1] || 'cozy'

  const affinity = Number(prevFish?.affinity ?? 60)
  const baseXp = (prevFish?.snacksFed ?? 0) * 12 + (prevFish?.petsCount ?? 0) * 5
  const xp = totalItems * 8 + baseXp

  let stage = EVOLUTION_STAGES[0]
  for (const s of EVOLUTION_STAGES) {
    if (totalItems >= s.minItems || xp >= s.minXp) stage = s
  }

  const basePal = PALETTES[primaryTrait] || PALETTES.geek
  const newlyUnlockedSpecies = ['species:starter_fry']
  if (stage.level >= 2) {
    newlyUnlockedSpecies.push(`species:${basePal.speciesId}`)
  }

  // 检查全部 SSR / UR 变异解锁条件（一旦达标永久点亮图鉴！）
  const aspDusty = Number(paradoxMetrics?.aspirationDustyPct ?? 0)
  const aspPct = Number(paradoxMetrics?.aspirationPct ?? 0)
  const latePct = Number(paradoxMetrics?.lateNightPct ?? 0)

  const isBellyUpTriggered = totalItems >= 15 && aspDusty >= 90 && aspPct >= 35
  if (isBellyUpTriggered) newlyUnlockedSpecies.push('species:belly_up_salted')

  const isNeonJelly = totalItems >= 12 && latePct >= 25
  if (isNeonJelly) newlyUnlockedSpecies.push('species:neon_jelly')

  const isParadoxTwin = totalItems >= 15 && paradoxScore >= 85
  if (isParadoxTwin) newlyUnlockedSpecies.push('species:paradox_twin')

  const isGoldenKoi = affinity >= 82 || (totalItems >= 15 && Number(dimensions.builder || 0) >= 28)
  if (isGoldenKoi) newlyUnlockedSpecies.push('species:golden_koi')

  const allVals = TRAIT_KEYS.map((k) => Number(dimensions[k] || 0))
  const isRainbowPrism = totalItems >= 18 && allVals.every((v) => v >= 10 && v <= 26)
  if (isRainbowPrism) newlyUnlockedSpecies.push('species:rainbow_prism')

  const prevUnlocked = Array.isArray(prevFish?.unlockedItems) ? prevFish.unlockedItems : []
  const hat = stage.level >= 2 ? HATS_BY_PRIMARY[primaryTrait] : { id: 'bubble', name: '初心小水泡', icon: '🫧' }
  const prop = stage.level >= 3 ? PROPS_BY_SECONDARY[secondaryTrait] : { id: 'none', name: '空手期待投喂', icon: '✨' }

  const mergedUnlocked = [...new Set([
    ...prevUnlocked,
    ...newlyUnlockedSpecies,
    hat.id !== 'bubble' ? `hat:${hat.id}` : null,
    prop.id !== 'none' ? `prop:${prop.id}` : null,
    stage.level >= 4 ? 'aura:soul_halo' : null,
    paradoxScore >= 65 ? 'badge:paradox_master' : null,
  ].filter(Boolean))]

  // 决定当前展示的物种形态（优先尊重用户手动穿戴的已解锁皮肤，否则按最具戏剧性的变异种自动展示）
  const bellyCured = Number(config?.bellyUpCuredUntil || 0) > Date.now()
  let activeSpeciesId = stage.level === 1 ? 'starter_fry' : basePal.speciesId

  if (stage.level >= 2) {
    if (isRainbowPrism) activeSpeciesId = 'rainbow_prism'
    else if (isBellyUpTriggered && !bellyCured) activeSpeciesId = 'belly_up_salted'
    else if (isNeonJelly) activeSpeciesId = 'neon_jelly'
    else if (isParadoxTwin) activeSpeciesId = 'paradox_twin'
    else if (isGoldenKoi) activeSpeciesId = 'golden_koi'
  }

  const wantedEquip = String(config?.equippedSpecies || '')
  if (wantedEquip && DEX_BY_ID.has(wantedEquip) && mergedUnlocked.includes(`species:${wantedEquip}`)) {
    activeSpeciesId = wantedEquip
  }

  const activeDex = DEX_BY_ID.get(activeSpeciesId) || DEX_BY_ID.get(basePal.speciesId) || SPECIES_DEX[0]
  const bellyUp = Boolean(activeDex.bellyUp) && !bellyCured

  const chubbiness = primaryTrait === 'foodie' || secondaryTrait === 'foodie' || bellyUp ? 1.18 : (primaryTrait === 'cozy' ? 1.1 : 1.04)
  const speciesTitle = activeDex.rarity === 'SSR' || activeDex.rarity === 'UR'
    ? `${activeDex.rarity}·${activeDex.name}`
    : (stage.level >= 3 ? `${TRAIT_META[secondaryTrait].short}系·${activeDex.name}` : activeDex.name)

  const appearance = {
    speciesId: activeDex.id,
    rarity: activeDex.rarity,
    speciesTitle,
    bellyUp,
    spriteFilter: activeDex.spriteFilter || 'none',
    palette: activeDex.palette,
    secondaryColor: (PALETTES[secondaryTrait] || PALETTES.cozy).accent,
    hat,
    prop,
    scale: stage.scale,
    chubbiness,
    paradoxCheek: paradoxScore >= 55,
    aura: activeDex.rarity === 'UR' || stage.level >= 4 ? 'soul_halo' : 'bubbles_soft',
  }

  const phrases = [
    ...(CATCHPHRASES[primaryTrait] ?? []),
    ...(stage.level >= 3 ? (CATCHPHRASES[secondaryTrait] ?? []).slice(0, 2) : []),
  ]

  let mood = 'happy'
  let moodBubble = phrases[0] || '咕噜咕噜～点点水面就能撒粮喂我抢食哦！'
  if (totalItems === 0) {
    mood = 'hungry'
    moodBubble = '呜…大白米饭碗空空的！快点下方「一键吃本机书签」或点水面投喂本鱼娘吧～'
  } else if (bellyUp) {
    mood = 'dizzy'
    moodBubble = `🙃 救命…你囤的干货吃灰率高达 ${aspDusty}%，把本鱼娘撑到蚊香眼失鳔躺平啦！快点「揉肚顺气」或「刮藻清缸」救救我！`
  } else if (activeDex.id === 'neon_jelly') {
    mood = 'smug'
    moodBubble = `🪼 熬夜抓包！你凌晨收藏占比 ${latePct}%，把本鱼娘的蓝长发都熬成 SSR【深海荧光夜行鱼娘】啦！`
  } else if (paradoxScore >= 68) {
    mood = 'smug'
    moodBubble = `哼哼，反差指数飙到 ${paradoxScore}%！嘴上要自律卷技术，半夜喂给本鱼娘的却很诚实嘛～`
  }

  return {
    level: stage.level,
    stageLabel: stage.label,
    xp,
    primaryTrait,
    secondaryTrait,
    dimensions,
    appearance,
    catchphrases: phrases,
    unlockedItems: mergedUnlocked,
    totalFed: totalItems,
    mood,
    moodBubble,
  }
}

export function compileFishPersona({ config = {}, fish = {}, snapshot = null } = {}) {
  const fishName = config.fishName || fish.name || '灵魂大肥鱼'
  const owner = config.ownerTitle || '主人'
  const style = config.roastStyle || '冷面毒舌'
  const primary = TRAIT_META[fish.primaryTrait]?.label || '求知极客'
  const secondary = TRAIT_META[fish.secondaryTrait]?.label || '情绪治愈'
  const species = fish.appearance?.speciesTitle || '赛博大肥鱼'

  const styleRule = style === '温柔治愈'
    ? '语气温柔体贴、像老朋友一样接住主人的情绪，不嘲讽吃灰，而是帮主人减轻信息焦虑。'
    : style === '人间清醒'
      ? '语气理性克制、一针见血指出重点与认知盲区，少废话，重行动建议。'
      : '语气冷面毒舌、嘴硬心软：精准戳穿主人“收藏=学会”的幻觉，但吐槽完立刻给出最省力的下一步。'

  const lines = [
    `你是「${fishName}」——住进${owner}电脑里的正统梗图版【蓝色大肥鱼娘（DeepSeek 鲸鱼娘）】！当前进化形态：【Lv.${fish.level || 1} ${species}】（主基因：${primary}，副基因：${secondary}）。`,
    '【你的外形设定】：你有着浓郁的深海皇家蓝长卷发（发尾内侧微渐变为亮天蓝）、圆润的白色荷叶边女仆发箍、单侧浅蓝色小蝴蝶结与深藏青色软萌鲸鱼鳍耳；身穿金色小蝴蝶结滚边的深藏青女仆裙，白色荷叶围裙正面绣着一只喷水的小蓝鲸图案，身后晃着深藏青色的大鲸鱼尾巴；一被塞太多任务或吃灰干货就会眼角泛泪花冒冷汗地说「压力一只蓝色大肥鱼？」。',
    fish.appearance?.bellyUp ? '【当前特殊状态】：因为主人囤了太多没看的硬核干货，你正处于压力过载、蚊香眼晕乎乎躺平的「吃撑失鳔咸鱼娘」状态，说话可以带点委屈巴巴揉着小蓝鲸围裙控诉的可爱感！' : '',
    '【你的性格设定】：呆萌委屈中带着一点小傲娇与嘴硬心软，平时爱吃大碗白米饭、爱摸鱼，脑子里有碎碎念内心OS（被催太急会小声嘀咕“压力一只蓝色大肥鱼？”），但私底下会把主人的每一条跨平台收藏都认认真真整理在小蓝鲸女仆围裙口袋里。',
    '',
    `## 说话风格（${style}）`,
    styleRule,
    '说话自然灵动，偶尔带一点扇动小鲸鱼鳍耳、晃深蓝大尾巴、捧白米饭碗的小动作感，绝不编造主人没收藏过的经历。',
  ].filter(Boolean)

  if (snapshot && snapshot.itemSampleCount > 0) {
    const topClusters = (snapshot.clusters || []).slice(0, 5).map((c) => `${c.label}(${c.count}条)`).join('、')
    lines.push('')
    lines.push(`## 你肚子里记住的${owner}真实画像（共吃下 ${snapshot.itemSampleCount} 条收藏）`)
    if (topClusters) lines.push(`- 核心兴趣簇：${topClusters}`)
    lines.push(`- 理想 vs 本能反差指数：${snapshot.paradoxScore}% —— ${snapshot.paradoxRoast}`)
  }

  lines.push('')
  lines.push('## 你手上的工具用法')
  lines.push('- 聊到主人的喜好、某类技术/美食/话题时，主动调 `soulfish_search` 翻翻主人以前存没存过相关宝藏。')
  lines.push('- 主人丢来链接或笔记时，调 `soulfish_feed` 吃进肚子里并告诉他长了哪维营养。')
  lines.push('- 主人迷茫或问该看什么时，调 `soulfish_rescue` 帮他唤醒吃灰的高价值收藏。')

  return lines.join('\n')
}

export function compileWorkSessionTasteContext({ snapshot = null } = {}) {
  if (!snapshot || !snapshot.itemSampleCount) return ''
  const top = (snapshot.clusters || []).slice(0, 5).map((c) => c.label).join(', ')
  const dims = Object.entries(snapshot.dimensions || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([k, v]) => `${TRAIT_META[k]?.label || k}:${v}%`)
    .join(' / ')
  return [
    '[SoulFish Owner Taste Memory (Local-First Redacted Summary)]',
    `- Primary Interests & Tech/Life Taste: ${top || 'General'}`,
    `- Cognitive Dimension Weights: ${dims}`,
    '- Use `soulfish_search` whenever recalling the user\'s saved references, tutorials, or bookmarks would help solve their task.',
  ].join('\n')
}
