# 🐟 dsh-soul-fish（灵魂大肥鱼）

> **你喂它什么，它就长成什么鱼。**  
> 一款专为 **DeepSeek Harness (DSH)** 打造的 **100% 本地优先（Local-First）跨平台收藏夹画像 + 千人千鱼基因进化桌宠 + Personal MCP 第二大脑插件**。

---

## ✨ 核心亮点（v1.3.0 Web 登录态免粘贴直连版）

1. **🔑 Web 已登录态一键直连 + 本机书签直读（零粘贴、零封号风险）**
   - **🌐 免导出直连本机书签**：鱼缸内置 **「一键吃本机 Chrome/Edge 书签」**，100% 本地只读扫描，0.5 秒喂入真实收藏。
   - **🧩 原生 Chrome/Edge 免配直连扩展 + 油猴 v1.3 双伴侣**：启动时自动在本地生成已预填固定回环通道（`127.0.0.1:19527`）与私有口令的 Chrome/Edge 扩展目录（无需安装油猴即可加载）。在鱼缸直接点 **`📺 B站 / 📘 知乎 / 📕 小红书 / 🎵 抖音 / 🎬 快手 已登录直连`**，直接复用你浏览器现有的 Web 登录态把收藏夹自动灌进大肥鱼肚子里，**彻底不用手动复制粘贴任何链接或 Cookie**！
   - **折叠备用投喂口**：依然保留 `@GitHub名` 直拉 Stars、拖拽导出文件与分享口令识别。
2. **五大社交养鱼爆点全量落地**
   - **🧽 吃灰爆绿藻 → 一刮刀秒变超白空气缸**：收藏夹未读吃灰率过高时鱼缸玻璃自动长出青苔绿藻；点一下刮藻刀丝滑横扫全缸、唤醒 1 条沉睡干货，瞬间变回透亮超白空气缸。
   - **🙃 吃撑失鳔翻肚皮 + 12 物种 SSR/UR 闪光图鉴**：硬核干货光囤不看会把肥鱼撑成头朝下的 `SSR·失鳔躺平咸鱼鲸`（点「🤲 揉肚顺气」或刮藻即可翻身）；内置 `呆萌蓝鱼苗`、`深海荧光水母鲸`、`双面反差阴阳鲸`、`黄金锦鲤暴富鲸`、`UR·七彩琉璃六边形鲸` 等 12 款全收集盲盒图鉴，支持一键换肤。
   - **🫧 点水面撒粮追食 & 4 套工位造景白噪音**：点击鱼缸水面任意位置即可撒下彩色鱼粮，大肥鱼自动转身游过去张嘴吞食；支持 `🫧 空气缸 / 🪷 古法缸 / 🌃 赛博海 / 🌿 雨林缸` 一键切换 + 纯 Web Audio 合成水流气泡 ASMR 白噪音。
   - **📱 大肥鱼偷发赛博朋友圈**：每次吃进新收藏自动生成神吐槽动态，支持点赞与当场回怼互动。
3. **全景个人画像 +「理想自我 vs 真实本能」认知反差引擎**
   - **零 API 成本本地聚类**：内置中英混合分词 + TF-IDF 余弦聚类 + SQLite FTS5 全文索引，毫秒级跑完数千条收藏。
   - **六维灵魂基因雷达**：`⚡求知极客` · `🪙搞钱事业` · `🍜享乐干饭` · `🎨次元审美` · `🌿情绪治愈` · `🎭混沌吃瓜`。
   - **反差指数（Paradox Score）**：精准对比你“白天囤积却吃灰的硬核干货”与“凌晨一点半反复刷的美食/搞笑”，输出笑中带泪的锐评，并捞出**沉睡宝藏唤醒行动清单**。
4. **DSH 专属灵魂伴侣 & 9:16 海报合拍 & Personal MCP**
   - 通过 `systemPrompt.section` 将编译后的专属人设与鱼缸桌面记忆实时注入 DSH 专属鱼缸会话（`🐟 和灵魂大肥鱼说话`），并向 Agent 提供 5 个原生工具（`soulfish_profile`、`soulfish_search`、`soulfish_feed`、`soulfish_rescue`、`soulfish_note`）。
   - 纯前端 Canvas 一键渲染 9:16 高清基因鉴定海报 + 16 字符脱敏基因码好友双鱼合拍；支持导出 `Personal-Context.md`、Obsidian 知识库与独立 stdio MCP Server（`bin/soulfish-mcp.js`）。

---

## 🚀 安装与启动

### 在 DeepSeek Harness (DSH) 中安装

```bash
# 从插件市场 / npm 直接安装
dsh plugin --profile desktop add dsh-soul-fish
dsh plugin --profile web add dsh-soul-fish

# 或从本地源码目录安装
dsh plugin --profile desktop add file:/path/to/dsh-soul-fish
```

启动 DSH 后：
1. 打开 **设置 → 灵魂肥鱼**，即可进入完整的六页签水族箱控制台（右上/右下角还会出现可互动的悬浮大肥鱼挂件）。
2. 新手可直接点击 **「🚀 一键灌入8平台体验样本」**，1 秒体验大肥鱼进化、六维雷达图与 9:16 海报生成；试玩后随时可在设置页一键清空再喂自己的真实收藏夹。

### 作为独立 MCP Server 接入 Claude / Cursor / Antigravity

```json
{
  "mcpServers": {
    "soulfish": {
      "command": "npx",
      "args": ["-y", "dsh-soul-fish"]
    }
  }
}
```

### 🐟 × ⚙️ 联动 Agent Autoloop（活大脑巡检 + 实时并发任务看板，v1.4.0 新增）

大肥鱼可作为 [Agent Autoloop](https://github.com/KKKKhazix/agent-autoloop) 的「活大脑（Supervisor）」定时巡检全局看板、结合你的收藏夹画像智能拆解与并发推进任务卡（需要拍板时才停下发卡片）：

```bash
# 1. 初始化本机私有画像与总结目录（默认 ~/.soul-fish/autoloop，绝不进入 Git）
npx soulfish-board init

# 2. 打印可直接合入 ~/.agent-autoloop/rules.json 的并发规则模板
npx soulfish-board print-rules

# 3. 启动本地实时四列任务看板（默认监听 http://127.0.0.1:3355）
npx soulfish-board
```

> **隐私隔离设计**：每个人的个人画像（`profile.md`）、拍板记录（`decisions.md`）以及所有自动汇总报告全部保存在独立的本机私有目录 `~/.soul-fish/autoloop/`（可通过 `SOUL_FISH_USER_DATA` 指定其他私有目录），与代码仓库彻底分离、绝不进入 Git。

---

## 🔒 隐私与安全承诺

- **零外部运行时依赖（`"dependencies": {}`）**：基于 Node 22+ 原生 `node:sqlite` + `FTS5` 构建。
- **100% 本地存储**：所有数据默认存放在 `~/.soul-fish/`（可通过 `DSH_SOUL_FISH_HOME` 自定义），不上传任何第三方云端数据库。
- **0600 凭据隔离与 PII 脱敏**：可选 API Key / 只读 Cookie 独立保存在 `0600` 权限的 `secrets.json`，永不进入 SQLite、日志或前端回显；导出 `Personal-Context.md` 或调用可选云端增强前自动剥离手机号、邮箱、身份证与敏感 URL Token。

---

## 🧪 运行测试

```bash
npm test
```
