# FriesGo Global V3.1 — 最小化数据采集、隐私与留存契约（WP0 / R41–R42）

> **定位**：明确 V3.1 社媒辅助获客、协作支持请求与运维早报账本的数据最小化收集、脱敏、隔离、留存与删除边界。

## 1. 数据分类与最小化采集原则（R41）

| 数据域 | 存储表 / 位置 | 允许入库字段 | 明确禁止入库 / 禁止暴露 |
|---|---|---|---|
| **社媒线索与智能粘贴** | `acq_signals`（业务 `DB`） | 公开来源链接/线索标题、显式国家/产品关键词、人工确认后的需求摘要、公开业务联系方式（邮箱/WhatsApp/官网）、来源标识、去重指纹。 | 禁止抓取并入库非公开个人隐私（身份证、住宅地址、家庭信息、Cookie/登录态）；禁止默认以完整正文写入公海未脱敏日志；`source_url` 仅接受 `http://`/`https://`（拦截 `javascript:`/`data:`）。 |
| **监测目标清单** | `competitor_watchlists`（业务 `DB`） | 目标名称、平台、`target_type`（竞品/KOL/群组/标签/协会）、公开主页链接、产品线标签、优先级理由、负责人。 | 禁止存储任何账号密码、Cookie 或私有访问令牌。 |
| **跨部门协作支持请求** | `support_requests` & `support_request_events`（业务 `DB`） | 请求类别、标题、上下文问题、对外可用答复（`external_answer`）、内部协同备注（`internal_note`）、状态与乐观锁版本、不可变事件流水。 | **`internal_note` 严格隔离**：禁止返回给外部合作伙伴角色，禁止被任何外贸草稿模板引用或拼接进对外文案。 |
| **产品合规事实目录** | `product_catalog_approvals`（业务 `DB`） | 经审批产品参数、结构化证书（`cert_details_json` 含编号、发证机构、适用产品范围、有效期 `valid_until`）、事实保鲜期（`fact_freshness_json`）。 | 过期证书或适用范围不匹配的证书严禁被草稿作为有效认证输出；旧纯字符串证书在缺乏到期日时仅作待核提示，不得生成绝对认证承诺。 |
| **早报运维账本与投递记录** | `OPS_DB`（独立 D1：`ops_radar_editions`、`ops_notify_deliveries`、`ops_notify_attempts`、`ops_audit_logs`） | 版次哈希、提交 SHA、冻结载荷摘要、**收件人 `recipient_hash`（SHA-256 哈希）**、投递状态、错误分类与微信 `msgid`。 | **严禁在 `OPS_DB`、接口响应与日志中明文落盘微信 `OpenID`、`WX_APP_SECRET`、`OPS_SERVICE_TOKEN` 或任何用户会话令牌**。 |

## 2. PII 脱敏与防注入边界

1. **表格导出防公式注入**：所有用户可控文本在导出/展示前均经公式前缀中和（`=`, `+`, `-`, `@`, `\t`, `\r`），同时保留原始观测字段提取准确性。
2. **日志脱敏**：业务与运维审计日志通过 `redactPii()` 脱敏邮箱、URL、凭证前缀、金额与电话号码，禁止原始请求体全量直出。
3. **新 AI 能力默认关闭（V21-N04）**：`V31_AI_ASSIST_ENABLED="0"` 默认关闭所有 V3.1 新增社媒 AI 能力；既有已批准 `fetch_radar.py` 商机摘要所需的 `GEMINI_API_KEY` 保持独立不变。

## 3. 留存周期、撤权与删除策略（R42）

| 资产类型 | 默认留存策略（业务最终确认前基线） | 撤权 / 退订 / 删除处置 |
|---|---|---|
| **客户拒联 / 退订状态 (`opt_out_status`)** | 永久单调保留（防止误二次触达） | `none → marketing_blocked → all_blocked` 单调不可逆；触发后立即中止后续触达。 |
| **社媒未转化线索 (`acq_signals`)** | 建议 180 天滚动复核归档（最终天数待业务确认，不由工程硬编码自动物理清除） | 支持状态流转至 `archived`/`disqualified` 与管理员审计删除。 |
| **早报收件人授权 (`WX_OPENIDS` / `WX_REVOKED_OPENIDS`)** | 实时生效；历史已冻结版次仅保留不可逆 `recipient_hash` 审计记录 | 从 `WX_OPENIDS` 移除或加入 `WX_REVOKED_OPENIDS` 后，即使已在冻结版次内的待发记录也会在发送前被标记为 `suppressed_revoked` 并发送 0 条消息。 |
| **运维审计与投递流水 (`OPS_DB`)** | 建议保留至少 90 天供 14/28 天复盘与对账 | 与业务 `DB` 物理隔离；恢复前须强制关闭外部 `OPS_SEND_ENABLED="0"`，恢复后完成对账并将存疑项标 `unknown` 才可重新启用发送。 |
