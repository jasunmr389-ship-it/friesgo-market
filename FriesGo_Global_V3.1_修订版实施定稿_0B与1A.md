# FriesGo Global V3.1 修订版实施定稿（0B 数据发布与通知可靠性 + 1A 合规社媒业务辅助）

> **版本定位**：基于独立评审 [review.md](file:///Users/jasun/FriesGo%20Global-%20project/%E6%B5%8B%E8%AF%95%E6%8A%A5%E5%91%8A/v31-plan-review/review.md) 对 `V31-01` 至 `V31-08` 的全部合理意见完成修订；原初稿 `FriesGo_Global_V3.1_社媒截流获客优化_数据保鲜与公众号准点推送总方案.md` 完整保留作历史记录。  
> **基准基线**：`origin/main` = `9f68706f3076a738a1956dd420d5d6e398844c81`；本轮开发严格在独立隔离分支 `feat/v3.1-reliability-social-1a` 中实施。

---

## 1. 修订摘要（对照 `V31-01` – `V31-08` 逐项纠正）

1. **`V31-01`（客观调度目标，删去绝对送达承诺）**：删除“07:22 必达”“30 秒生效”“workflow_dispatch 高优实时队列”“10 万 Cron 专用额度”等无依据承诺；改为**“目标北京时间 07:25 前完成当期采集、全门禁发布并提交渠道通知，配合 08:00 全链路巡检与恢复”**。全链路分别记录 `scheduledAt / triggeredAt / fetchedAt / publishedAt / verifiedAt / notifiedAt`，实际达标率待上线后连续观察 14 天统计后报告。
2. **`V31-02`（单一可信发布入口，严禁绕过完整质量门禁）**：废弃在数据工作流中另写精简静态部署的做法。将 `ci-quality-gate.yml` 升级为同时支持 `push(main)` 与 `workflow_call(checkout_ref, deploy_pages)` 的单一可信门禁入口；`daily-radar.yml` 与 `monthly-trade-data.yml` 提交数据后，将精确 `data_commit_sha` 传入 `ci-quality-gate.yml` 跑完**完整全套质量门禁**，并在 `_pages_dist/.build-manifest.json` 固化 `commitSha` 与核心数据文件 `SHA-256`，最终部署同一已验制品。并发锁 `pages-main` 仅加在 `deploy-pages` 阶段，避免同名嵌套死锁。
3. **`V31-03`（采集 → 发布核验 → 逐收件人发送三段彻底解耦）**：修正原先“先发微信后提交推送”的顺序颠倒。拆分为：① `fetch_radar.py --mode fetch-only` 仅采集、落盘并校验 JSON/JS 同源一致；② `ci-quality-gate.yml` 全门禁通过并发布 GitHub Pages；③ `scripts/dispatch_radar_notify.py` 先核对公网已发布的 `.build-manifest.json` / `radar_feed.json` 哈希一致，再基于明确白名单 `WX_OPENIDS`（不再默认盲发测试号全体关注者，除非显式开启 `WX_ALLOW_ALL_FOLLOWERS=1`）和持久化逐收件人台账（`businessDate + contentSha256 + channel + recipientHash`）逐项发送。严格区分 `accepted / failed / unknown`（超时标 `unknown`，绝不假标成功），普通重试只补发 `failed` 不重复发 `accepted`，通知失败绝不撤销已发布数据。
4. **`V31-04`（暂停三平台评论采集扩展 `1B`，明确边界）**：撤回“主动点击 = 零风险 / 100% 稳定”表述；**本轮不实现、不加载任何第三方社媒评论采集 Chrome 扩展**，待明确各平台许可及账号用途后再另行评估。绝不将主会话 Bearer Token 注入第三方页面 DOM。
5. **`V31-05`（观察事实与推断严格分离、零未核验承诺）**：Smart Paste 仅标注「疑似询价 / 待人工确认 / 疑似同行卖方提示」，**默认不勾选、绝不自动隐藏评论**；原观察文本（`observed_text`）与推断字段（`ai_inferred_fields_json`）严格分存；绝不凭语种臆造国家。回复草稿**严禁硬编码未核验口径/现货/ISO/CE 或未发送的“已私信”表述**，仅当 `product_catalog_approvals` 存在 `direct_supply` 且未过期的核验记录时才引用，否则显式输出 `[待人工核对已核验规格/认证]`。撤回“新号 15–20 条防封安全阈值”与“同义替换规避检测”表述。
6. **`V31-06`（批量导入一致性合同）**：新增 `signal_import_batches` 与 `POST /api/v3/acq/signals/batch-import`，具备批次 `idem_key` + `request_sha256`（异参返 `409`）、单批上限（≤25 条）、长度上限（≤2000 字符）、`external_id` 与无 ID 时的 `content_fingerprint` 规范化指纹去重、区分“同评论重复”与“同联系人新需求”（`same_contact_different_need` 提示）、退订硬阻断（`blocked_opt_out`）、纯文本防 CSV/Markdown 公式注入，逐条返回状态，导入后仅进入 `pending_verify` 待审核。
7. **`V31-07`（逐源新鲜度诚实展示，杜绝顶层日期假绿）**：升级 `scripts/check_radar_fresh.py` 与官网雷达状态角标：逐一检查 `sourcesStatus` 中各源的 `ok / lastOk / staleFallback`，任一源回退旧快照时明确标示降级（顶层 `updatedDate` 绝不能让过期源变绿），同时强制验证 `radar_feed.json` 与 `radar_feed.js`（及 `trade_data.json` 与 `trade_data.js`）内容哈希一致。
8. **`V31-08`（去夸大化渠道能力矩阵与兜底体验）**：删去未经测量的效率倍数与“最高 ROI”断言；每个找帖链接旁附带**一键可复制布尔搜索词**兜底；Tab 4 看板明确标示为「线索与询盘漏斗对比（真实成交与分佣 ROI 归属 Slice-2）」。

---

## 2. 渠道能力、许可与未验证边界矩阵

| 渠道 / 能力 | 本轮（1A）实现方式 | 平台许可与账号前提 | 费用 | 未验证 / 明确不实现边界 |
| --- | --- | --- | --- | --- |
| **Meta Ad Library（公开广告库）** | 仅生成公开检索直达链接 + 可复制关键词，由业务员在浏览器人工查看 | 公开网页，无需额外 API 权限 | 0 | 不保证所有广告均有可访问原帖或可见评论；不做自动抓取 |
| **Facebook / Instagram / LinkedIn 检索辅助** | Tab 2 生成检索链接 + **一键复制 6 语种可编辑布尔搜索词**（兜底） | 业务员用自有合法账号在浏览器人工浏览 | 0 | URL 过滤参数可能随平台改版或登录态失效，以可复制搜索词为兜底；**本轮不做任何浏览器采集扩展（1B 暂停）** |
| **FriesGo 内部 Smart Paste 与批量入库** | 业务员粘贴自己有权处理的原文 → 确定性规则拆解 → 人工勾选核对 → 批量入库 Tab 3 | 仅在 FriesGo 内部工作台运行，不代表对任意第三方内容的普遍复制许可 | 0 | 需人工核对推断字段与联系方式营销授权；退订主体自动阻断 |
| **首页世行 / GDACS / 新闻商机雷达联动** | 首页四大品类筛选 +「转入 V3 审核派发池」调用 `POST /api/v3/acq/signals/from-radar` | 复用既有公开官方数据源，经审核查重后方可派单 | 0 | 仅作公开情报线索入口，不自动派单 |
| **微信测试号 / 备用通知通道** | 解耦为发布后独立步骤 `dispatch_radar_notify.py` + 显式 `WX_OPENIDS` 白名单 + 逐收件人台账 | 测试号仅限内部小团队（微信官方无 SLA 保障）；跨通道切换需按实际正式服务号/企微能力另验模板与格式 | 0 | 仅记录“平台 API 接受”而非“终端设备已读”；真实生产切换需另行演练 |

---

## 3. 新增增量数据库迁移（`0005_v3_1_social_assist.sql`）

> 严格增量追加，**绝不改写已落盘生产的 `0001–0004`**。兼容回滚/前向恢复策略：新增表与列均为可空或带安全默认值，不破坏 `0004` 已有读写路径；同步更新 `admin.js` 灾备表清单与 `auth.js` Schema 校验。

- **`competitor_watchlists`**：`(id, org_id, platform, target_kind, title, target_url, product_line, country_scope, keywords, notes, status, created_by, created_at, updated_at)`，按 `(org_id, platform, status)` 建索引，严格租户隔离。
- **`signal_import_batches`**：`(id, org_id, actor_id, idem_key, request_sha256, total_items, created_count, duplicate_count, needs_review_count, blocked_count, failed_count, results_json, created_at)`，唯一索引 `(org_id, actor_id, idem_key)`。
- **`demand_signals` 增量列**：
  - `watchlist_id TEXT NOT NULL DEFAULT ''`
  - `content_fingerprint TEXT NOT NULL DEFAULT ''`（与 `(org_id, source_platform, content_fingerprint)` 索引配合处理无 `external_id` 去重）
  - `observed_text TEXT NOT NULL DEFAULT ''`（严格隔离原始观察文本与推断字段）
  - `import_batch_id TEXT NOT NULL DEFAULT ''`

---

## 4. 分阶段推进与验收清单

- **0B（数据发布与通知可靠性）**：
  - `ci-quality-gate.yml` `workflow_call` 复用 + `.build-manifest.json` 制品哈希冻结；
  - `daily-radar.yml` / `monthly-trade-data.yml` 接入单一门禁入口，发布校验成功后再触发 `dispatch_radar_notify.py`；
  - `check_radar_fresh.py` 逐源 `staleFallback` 检查与 JSON/JS 双文件校验；
  - `workers/friesgo-cron-dispatcher/` 独立 Cron 调度与 08:00 全链路巡检模板及完整单测（未授权前不部署生产）；
  - 自动化故障演练（`tests/v31-data-notify-verify.js`）：覆盖发布失败不发消息、部分失败 `6/7` 与重跑不重发已接受人、超时 `unknown` 不假绿、`refresh-only` 零发送、强制重发留痕、单源回退不假绿、JSON/JS 失配阻断发布。
- **1A（低风险社媒业务辅助）**：
  - `0005_v3_1_social_assist.sql` + Watchlists + Smart Paste 确定性拆解 + `batch-import` 一致性合同 + 仅引已核验目录的多语种草稿 + `from-radar` 联动 + Tab 2 投入内嵌表单弹窗 + 首页雷达筛选与转入；
  - 自动化与反例回归（`tests/v31-social-1a-verify.js` + 真 Headless Chrome 桌面/360px 移动视口 + 既有全部 16 套门禁干净克隆复验）。
