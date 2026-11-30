# FriesGo Global V3.1 — 渠道能力边界与人工协同矩阵（WP0 / R01–R03 / V22-Q04）

> **定位**：冻结 V3.1 阶段各社媒平台与消息推送渠道的真实能力边界、允许动作、明确禁止动作、无密配置清单与出口 IP 假设，杜绝“后台全自动抓取/评论/私信/必然触达”的不实承诺。

## 1. 社媒渠道合规能力矩阵（R01 / R02）

| 平台 | 允许范围（V3.1 1A 已实现） | 明确禁止（V3.1 永不触碰） | 账号风控与人工责任 |
|---|---|---|---|
| **Facebook / 公开主页 & 群组** | 人工浏览并复制单条/少量公开帖文或评论 → Smart Paste 粘贴提取 → 人工核对字段并点选入库 → 生成多语种外贸草稿 → 人工回平台粘贴发送；4-in-1 检索助手构造公开检索 URL。 | 后台无头爬虫、批量登录态抓取、自动点赞/评论/私信/加好友、绕过私密群组权限、未经确认批量外发。 | 全程人工在浏览器操作，控制单日触达节奏；私密群组内容仅限合法成员人工摘录公开业务诉求。 |
| **Instagram** | 人工浏览公开帖/评论 → Smart Paste / 快速建档 → 复用产品合规草稿 → 人工回复或引导至官网 RFQ。 | 模拟 App 协议抓评论、自动 DM、批量关注/取关。 | 禁止在草稿中输出未经授权的医疗/合规绝对承诺或编造证书。 |
| **LinkedIn** | 人工筛选采购/供应链/工程类帖文与评论 → Smart Paste 识别语言与显式地区 → 建档跟进 → 人工发送定制消息。 | 模拟 Cookie 抓取个人档案、自动发送 Connection/InMail、自动化刷帖脚本。 | 严禁通过语言自动猜测国家；严禁默认输出未核验价格、MOQ、交期。 |
| **WhatsApp / Email（后续直联）** | 仅记录显式留下的公开联系渠道并人工跟进；遵守 `opt_out_status`（退订/拒联单调不可逆）。 | 自动群发未经许可的营销消息。 | 客户明确拒联即刻落库停止跟进。 |
| **Phase 1B 浏览器插件（暂缓）** | **明确不纳入当前闸门 A 范围**（`V31-04` 暂缓，需单独评审权限边界与分发合规后再立项）。 | 任何后台静默读取 Cookie/DOM 上传。 | — |

## 2. 早报与告警渠道配置矩阵（R03 / V22-Q04 / V22-Q06）

> **唯一发送器原则（V22-Q04）**：生产与预发环境中，**Cloudflare `friesgo-cron-dispatcher` Worker 是每日 07:25 北京时间早报的唯一默认发送器**。`daily-radar.yml` 仅负责 06:00 BJT 采集、过门禁、发布 Pages 并向 `OPS_DB` 写入 `published_verified` 版次（默认零直发）；`scripts/fetch_radar.py` 默认 `fetch-only`。

| 运行体 | 必需密钥 / 变量（严禁入库） | 作用与安全边界 | 出口 IP 与平台前提（需闸门 B 实测） |
|---|---|---|---|
| **Cloudflare Worker (`friesgo-cron-dispatcher`)** | `OPS_DB` (独立 D1 绑定)、`ENVIRONMENT`、`OPS_GENERATION`、`OPS_SEND_ENABLED` (默认 `"0"`)、`MAX_BATCH_PER_RUN` (默认 `15`)、`SEND_CUTOFF_BJT` (`"09:00"`)、`GITHUB_ACTIONS_DISPATCH_TOKEN` (单仓 Actions 读写 Fine-Grained PAT)、`WX_APP_ID`、`WX_APP_SECRET`、`WX_TEMPLATE_ID`、`WX_OPENIDS` (显式白名单，严禁默认全员群发)、可选 `WX_REVOKED_OPENIDS`、至少一个独立告警 Webhook (`FEISHU_WEBHOOK` / `DINGTALK_WEBHOOK` / `WECOM_WEBHOOK`) | 06:00 BJT 触发准备流；07:25/07:35 BJT 直读 `OPS_DB` 冻结版次并双源核验公网 Pages 后分批两阶段 CAS 直发微信；08:00 BJT 执行 11 态全链巡检。Token 缓存与刷新锁落库 `ops_wx_token_cache`。 | **测试号**：通常不要求固定出口 IP，但须在闸门 B Staging 用真实测试号端到端验证。**未来已认证正式服务号**：微信公众平台接口要求配置固定出口 IP 白名单，而 Cloudflare Workers 标准出口为动态 IP——届时须评估独立固定出口代理或切回受控固定 IP Python 兜底（共享同一 `OPS_DB` 状态机），严禁在未实测前宣称正式号开箱即用。 |
| **Cloudflare Worker (`friesgo-api`)** | 既有业务 `DB` 绑定与密钥 + 独立 `OPS_DB` 绑定、`OPS_SERVICE_TOKEN` (32+ 字节随机服务令牌)、可选 `OPS_SERVICE_TOKEN_PREV` (轮换期)、`V31_AI_ASSIST_ENABLED="0"` (新社媒 AI 默认关闭) | 承载 `/api/internal/ops/*`（严格拒收用户 Bearer、校验 `X-OPS-Env` 与 `X-Request-Id`、落库 `ops_audit_logs`），物理独立于业务 `DB` 恢复冻结状态。 | 与业务库物理分离，业务库快照恢复不会回滚已发早报账本。 |
| **GitHub Actions (`daily-radar.yml` / `ci-quality-gate.yml`)** | 既有 `GEMINI_API_KEY`（**仅用于既有商机采集摘要，V21-N04 保留不动**）、`OPS_API_URL`、`OPS_SERVICE_TOKEN`、`OPS_ENV`、独立告警 Webhook | `daily-radar.yml` 06:00 BJT 运行采集 → 复用唯一可信 `ci-quality-gate.yml` 发布 Pages → 双源核验后登记 `OPS_DB` 版次；仅人工显式勾选 `emergency_legacy_notify=true` 且填审计原因时才启用紧急兜底。 | 仅用于 06:00 准备与门禁，退出 07:25 发送关键路径。 |

## 3. 套餐与容量声明口径（V22-Q05）

- 本文档**不做**“Cloudflare / GitHub 免费额度必然足够”或“毫秒级必然触达”的绝对化承诺。
- 单次 Worker 执行受 `MAX_BATCH_PER_RUN`（默认 15）硬约束，超量通过后续 Cron 节拍按 `OPS_DB` 持久化进度接续；真实耗时、D1 读写量与 CPU 消耗以 **闸门 B Staging 压测与闸门 C2 14 天全分母实测记录** 为准。
