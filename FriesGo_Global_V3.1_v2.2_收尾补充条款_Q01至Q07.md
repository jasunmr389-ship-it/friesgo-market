# FriesGo Global V3.1 v2.2 收尾补充条款（Q01–Q07 及口径收尾）

> **性质**：[融合总实施方案 v2.2](file:///Users/jasun/Antigravity-project/FriesGo_Global_V3.1_融合总实施方案_定稿_v2.2.md) 的一页补充约束，吸纳 [v2.2 遗漏复审](file:///Users/jasun/FriesGo%20Global-%20project/测试报告/v31-v22-review/review.md) 全部 7 项实现约束与 3 处口径收尾，**自本页起冻结 V3.1 设计进入闸门 A 编码闭环**（历史 v2.1/v2.2 原文保留不覆写）。  
> **状态口径更正**：v2.2 抬头中“12 项全闭环”统一更正为**“12 项复审意见已纳入设计，待实现与分环境验收”**。

| 条款 | 映射 R/T | 冻结实现约束（编码前即生效） | 对应闸门 |
|---|---|---|---|
| **V22-Q01** | R30/R31, T19 | 分离「权威发布目标」「过门禁候选」「最后已发布制品」；登记按 `(env, ops_generation, commit_sha)` 幂等并依据权威提交时序/祖先关系裁决新旧，晚到旧任务不得凭较大 `release_seq` 顶替新版本；未过门禁的较大 `release_seq` 不得阻塞有效候选；使用 `env + ops_generation + release_seq` 唯一标识（不称全仓全局自增），`run_number` 严禁跨工作流排序。 | 闸门 A (模拟) + 闸门 B (云端) |
| **V22-Q02** | R34/R35, T21/T22 | `ops_radar_editions` 采用复合主键 `(edition_id, edition_revision)` 永久保留旧版载荷与元数据不可变；首次冻结时原子写入该修订的固定 `ops_notify_deliveries` 成员行（按固定排序算 `recipient_set_hash`），Worker 仅遍历冻结行并与当前白名单/撤权取交集；深链携带 `edition+slot+rev`，同条目内容变化亦提示版次差异。 | 闸门 A + 闸门 B |
| **V22-Q03** | R35/R36, T22/T23 | `claimed → dispatching` 须执行严格 CAS 条件更新（校验 `status='claimed'`、`lease_owner`、`current_attempt_id`、`lease_epoch` 及未过期租约），**仅影响 1 行才允许发 POST，0 行立即退出**；区分可重试暂态错、永久拒绝、配置错与不确定结果，落库 `next_retry_at`、最大次数与当日最迟补发截止点，跨日不静默补发旧报。 | 闸门 A |
| **V22-Q04** | R03/R35/R36/R39, T02/T22/T25 | 补齐无密配置矩阵（含 Worker 必需的 `WX_APP_ID`/`WX_APP_SECRET`/`WX_TEMPLATE_ID`/`WX_OPENIDS`/Token 缓存与刷新锁）；生产明确**唯一早报发送器 = Worker**，切换时关停 `daily-radar.yml` 旧早报发送步骤与 `fetch_radar.py` 默认通知；Python 紧急兜底统一走同一 `OPS_DB` 状态机；闸门 B 实测测试号/未来正式号出口 IP 兼容性。 | 闸门 A (Mock) + 闸门 B (真实账号) |
| **V22-Q05** | R37/R40, T23/T24 | 将“免费额度内/毫秒级启动”改为**闸门 B 套餐实测假设**；设定单次执行固定批量上限（`MAX_BATCH_PER_RUN`）与持久进度接续；`07:25` 缺当日合格版次时等待/告警/截止，**绝不静默发送上一日旧版**；14 天运行报告全分母包含故障日与无版次日。 | 闸门 A (上限单测) + 闸门 B/C2 (实测) |
| **V22-Q06** | R33/R35/R39, T21/T25 | 独立于 `OPS_DB` 的外部环境开关 `OPS_SEND_ENABLED="0"` 与 `OPS_GENERATION` 代次；`OPS_DB` 恢复前必须先关闭外部发送开关、等在途停止，再执行恢复，恢复启动默认拒绝发送，核对恢复点外外部记录并将存疑项标 `unknown` 后才可人工重开。 | 闸门 A (演练) + 闸门 B (Staging) |
| **V22-Q07** | R13/R29/R39, T08/T09/T25 | 保持旧 `verified_certs_json` / `approved_specs_json` 原形状不动，防止旧前端 `fg-v3-ui.js` 出现 `[object Object]`；在 `0006` 向 `product_catalog_approvals` 严格增量追加 `cert_details_json`、`fact_freshness_json` 与乐观锁 `version`；旧页面 `PUT` 缺失新字段时服务端保留原新字段不覆盖；草稿逐条校验有效未过期结构化证书（无到期日的旧纯字符串不输出确定认证承诺）；将“100% 兼容”改为具体可测兼容矩阵。 | 闸门 A |

### 三处口径收尾
1. **闸门 C 拆分**：**C1** = 已获准按兼容顺序生产灰度上线并可启动观测（Phase 3 依赖 C1）；**C2** = 交付 14 天可靠性全分母报告与 14/28 天运营复盘报告；15 分钟真机冒烟仅属快速抽检，完整 `T11/T13` 以设备记录表为准。
2. **分页一致性命名**：`as_of(created_at) + cursor` 明确定义为**“新增上界稳定翻页视图”**（隔离翻页期间新插入项，编辑/删除时给出刷新提示，权限过滤严格先于 `total` 计数，不自建全库历史快照表）。
3. **支持请求并发审计**：`support_requests` 采用 `version` 乐观锁 + 独立不可变追加事件表 `support_request_events`（彻底避免多人答复覆盖 `history_json`），明示取消/重开/转派的合法状态与负责人；未定业务参数继续留待业务确认，不由工程代填。
