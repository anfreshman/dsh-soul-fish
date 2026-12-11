#!/usr/bin/env node
/**
 * soulfish-board —— 启动「灵魂大肥鱼 × Agent Autoloop」本地实时任务看板或初始化私有数据目录
 *
 * 用法：
 *   soulfish-board                 # 初始化私有目录 ~/.soul-fish/autoloop 并启动看板 (127.0.0.1:3355)
 *   soulfish-board init            # 仅初始化私有目录（不进入 Git）
 *   soulfish-board print-rules     # 打印可直接并入 ~/.agent-autoloop/rules.json 的规则模板
 */

import { initUserWorkspace, renderRulesTemplate, startAutoloopBoard } from '../lib/autoloop.js'

const cmd = process.argv[2] || 'serve'

if (cmd === 'init') {
  const dir = initUserWorkspace()
  console.log(`✅ 已初始化个人私有数据与汇总目录（不入 Git）：${dir}`)
  console.log(`   请编辑 ${dir}/profile.md 填写你的个人偏好与画像。`)
} else if (cmd === 'print-rules') {
  const dir = initUserWorkspace()
  console.log(JSON.stringify(renderRulesTemplate({ userDir: dir }), null, 2))
} else {
  const started = await startAutoloopBoard()
  console.log(`🐟 灵魂大肥鱼 × Agent Autoloop 任务看板已启动: http://${started.host}:${started.port}`)
  console.log(`📁 个人私有画像与汇总目录（不入 Git）: ${started.userDataDir}`)
}
