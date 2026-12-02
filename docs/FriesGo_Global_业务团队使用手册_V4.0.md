# FriesGo Global 全语种全自动外贸获客工作台 · 业务团队使用手册（V4.0）

> **线上访问地址**：`https://jasunmr389-ship-it.github.io/friesgo-market/`  
> **12 语种对外报价页**：`https://jasunmr389-ship-it.github.io/friesgo-market/rfq.html`  
> **每日自动化节拍**：  
> - **06:00** 全球多语种招采/项目自动抓取永久入库 → **07:25** 微信早报准点推送全员  
> - **每 6 小时** 自动扫 23 个 T1 重点国 YouTube / TikTok / Facebook / Instagram 评论区询盘 → **A 级热盘秒推个人微信**

---

## 一、V4.0 四大核心升级一览（相对 V3.2）

1. **146 国 × 25 语种 × 12 大通用工业品类母语引擎（Phase 1）**
   - 选定任意国家（沙特、阿联酋、伊拉克、埃及、越南、泰国、印尼、缅甸、哈萨克、乌兹别克、墨西哥、巴西、土耳其、阿尔及利亚等 146 国）自动匹配母语产品词、双轨搜索（英文国际 + 当地母语，彻底解决小语种搜不到精准客户的问题）、Google Maps 本地语言（`languageCode`）与 25 语种开发信/WhatsApp 模板。
   - 全球早报新增 11 门非英语本土工业商机新闻源并自动归类去重。
2. **全自动社媒评论截流池 + S 级个人微信秒推（Phase 2）**
   - YouTube（官方免费 API）+ TikTok / Facebook / Instagram（Apify 按量付费，内置月度硬预算熔断，默认 \$15/月）全自动运行，AI 自动分 A/B/C 级、翻译成中文并提取电话/WhatsApp/邮箱。
   - 支持**「按品类关键词全网自动抓」+「添加同行/大厂主页链接精准盯防」**双模式。
3. **联系方式瀑布流深挖 + 发前 MX 验真 + 12 语种报价页防误报回流雷达（Phase 3）**
   - 客户背调页支持一键扫描客户官网首页 + `/contact` 深挖公开邮箱与 WhatsApp，发信前一键 **MX 验真**拦截空域/一次性邮箱，防止硬退信伤企业邮箱信誉。
   - [rfq.html](https://jasunmr389-ship-it.github.io/friesgo-market/rfq.html) 升级 **12 语种**（含**阿拉伯语自动右对齐 RTL** + 本地化 WhatsApp 直聊按钮）；自动过滤邮件安全网关扫描器（Proofpoint/SafeLinks/Mimecast），仅真人停留 **≥10 秒** 或点击 WhatsApp 时在首页亮灯提醒。
4. **渠道 / 语种 / 同行账号 ROI 复盘看板 + 可选副域名 HTTP 直发（Phase 4）**
   - 一眼看清哪个平台、哪种语种、哪个国家、哪几个同行观察号最出单，自动标红噪音率 ≥60% 的无效观察号。
   - 默认继续推荐**「复制母语开发信 → 公司企业邮箱发送」**；如需升级追踪打开/点击/退信，可按需接入独立副域名 Resend / Brevo（强制主域名隔离 + 每日限额 + 发前 MX 与退订双拦截）。

---

## 二、业务员日常黄金 3 步动作

### 1. 收到个人微信 S 级热盘提醒（5 分钟内抢单）
- 手机个人微信收到 PushPlus 卡片（社媒 A 级热询盘或海外买家正式提交 RFQ）→ 点卡片链接直达 **`🤖 社媒全自动线索池`**。
- 先点 **`🚀 一键认领进公海`**（自动防团队撞单）→ 再点 **`💬 母语直聊 WhatsApp`**（自动补 146 国区号并预填客户母语开场白，真人核对后一键发出）。
- 顺手点 **`👍 有效`** 或 **`👎 噪音`**，帮系统越跑越准。

### 2. 发开发信前必做 2 个动作（防退信 + 抓回流）
- 在 **开发信生成器** 中填好收件人邮箱后：
  1. 点 **`✅ 发前验真邮箱 (MX)`**：绿勾表示对方邮件服务器正常；若红标无 MX 或一次性邮箱，直接改走 WhatsApp 或换邮，绝不硬发。
  2. 点 **`🔗 复制母语报价页追踪链接`**：把生成的 `?lang=ar&country=...&lead=...` 短链放进邮件正文末尾（“点击查看英文/阿语极速报价单”）。
- 平时继续点 **`复制全文`** 用自己的企业邮箱发出；如果团队已启用独立副域名直发，也可点 **`📤 副域名直发 (可选)`** 确认后直接发出。

### 3. 每天扫一眼首页 `🔥 报价页真人回流雷达`
- 凡是出现在首页回流雷达里的客户，均已通过 **防扫描机器人过滤 + 真人停留 ≥10 秒** 校验。
- **话术护栏（务必遵守）**：借此时机自然补发一份产品检测报告、工厂发货实拍或样品方案，**切勿对客户说“我看到你刚才点了我链接”**。

### 4. 每周五 5 分钟看 `📊 渠道/语种 ROI 复盘`
- 点击顶部 **`🗄️ 商机总库`** → 切到第 5 个标签 **`📊 渠道/语种 ROI 复盘`**：
  - 查看近 7/30/90 天各平台（YouTube / TikTok / FB / IG）、语种、重点国家与同行观察号的真实有效率与单条 A 级线索成本；
  - 看到系统标红 **`[高噪建议停用]`** 的同行账号，切回 `🤖 社媒全自动线索池` 停用，把额度留给最出单的赛道。

---

## 三、管理员上线配置清单（一次性 5 分钟完成）

### 第 1 步：执行 Cloudflare D1 增量迁移（仅新增表，零影响线上 V3.2 数据）
在本地终端进入 `workers/friesgo-api/` 目录依次执行：
```bash
npx wrangler d1 execute friesgo-pool-prod --remote --file=./migrations/0008_v4_autosocial_harvest.sql
npx wrangler d1 execute friesgo-pool-prod --remote --file=./migrations/0009_v4_enrichment_and_rfq_visits.sql
npx wrangler d1 execute friesgo-pool-prod --remote --file=./migrations/0010_v4_outreach_and_roi.sql
npx wrangler deploy
```
部署完成后访问 `https://<你的Worker域名>/api/health`，确认返回 `"version": "v4.0"`、`"schemaVersion": 10`、`"schemaReady": true`。

### 第 2 步：配置个人微信 S 级秒推（PushPlus 一对多群组）
1. 微信搜索关注公众号 **「pushplus 推送加」** → 登录后获取 **Token**。
2. 在 PushPlus 后台「一对多消息」中新建群组（如编码 `friesgo_team`），生成二维码让业务团队成员用个人微信扫码加入。
3. 将 `PUSHPLUS_TOKEN` 和 `PUSHPLUS_TOPIC` 同时填入：
   - **GitHub 仓库 Settings → Secrets and variables → Actions**（用于社媒每 6 小时抓到 A 级热盘推送）；
   - **Cloudflare Worker Secrets**（`npx wrangler secret put PUSHPLUS_TOKEN` / `PUSHPLUS_TOPIC`，用于海外买家提交 `rfq.html` 正式询盘秒推）。

### 第 3 步：配置全自动社媒抓取密钥（GitHub Actions Secrets）
在 GitHub 仓库 **Settings → Secrets and variables → Actions** 中确认以下密钥（已有则无需重复填）：
- `FRIESGO_API_BASE`：你的 Worker 地址（如 `https://friesgo-api.xxx.workers.dev`）
- `OPS_SERVICE_TOKEN`：与 Worker 相同的内部服务鉴权 Token
- `GEMINI_API_KEY`：复用早报已有 Gemini Key（负责意图分级与多语种中文翻译）
- `YOUTUBE_API_KEY`（**免费**）：Google Cloud 控制台启用 `YouTube Data API v3` 生成 API Key
- `APIFY_API_TOKEN`（按量付费，**注册免费送 \$5/月**）：注册 Apify 后复制 API Token；工作台默认月度硬熔断为 **\$15**，管理员可在 `🤖 社媒全自动线索池 → 调度与预算设置` 中随时改成 `\$5` 或 `\$0`（纯跑免费 YouTube）。

### 第 4 步（完全可选）：启用独立副域名 HTTP 直发与打开/退信追踪
> ⚠️ **铁律**：绝不使用公司主力企业邮箱域名做批量冷开发！仅在单独购买并预热副域名（如 `mail.friesgo-industrial.com`）后才配置以下 Cloudflare Worker Secrets：
- `RESEND_API_KEY`（推荐，免费档 3,000 封/月）或 `BREVO_API_KEY`
- `OUTREACH_FROM_EMAIL`：例如 `FriesGo Export <sales@mail.friesgo-industrial.com>`
- `OUTREACH_BLOCKED_PRIMARY_DOMAINS`：填入公司主域名（如 `friesgo.com,company-main.com`），系统将从代码层面死锁拦截主域名误发
- `OUTREACH_DAILY_LIMIT`：默认 `50`（新副域名建议前两周设为 `20–30` 逐步预热）
- `OUTREACH_WEBHOOK_SECRET`：自定义强随机串，在 Resend / Brevo Webhook 中填 `https://<你的Worker域名>/api/webhooks/outreach?secret=<你的随机串>`，即可自动回传已送达/打开/点击/硬退信状态并自动屏蔽退信地址。

---

## 四、团队风控红线（系统已从代码层强制执行）

1. **绝不托管私人社媒号**：全自动社媒抓取仅走官方 API 与无登录态云端采集，业务员个人 Facebook / TikTok / WhatsApp 零封号风险。
2. **主域名绝对隔离**：`OUTREACH_BLOCKED_PRIMARY_DOMAINS` 强制拦截主域名发冷邮件；默认零密钥时依然丝滑使用复制 + 企业邮箱模式。
3. **退订与硬退信单调拦截**：公海已标记退订/合规拦截的客户、以及历史发生过硬退信/投诉的邮箱，系统自动永久禁止再次进入社媒线索池或副域名发信。
4. **费用硬熔断**：Apify 月度估算花费触达设定上限立即熔断跳过付费爬虫，绝不产生意外账单。
