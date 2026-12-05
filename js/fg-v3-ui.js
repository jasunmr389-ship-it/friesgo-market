/* FriesGo Global V3.0 Slice 1: Operational Growth, Social Demand Discovery & Partner Hub UI
 * Zero external dependencies. Mobile-ready down to 360px with 0px horizontal overflow, light/dark theme native.
 * 6 Role-Aware Operational Views:
 *   1. todos    - Today's Action Queue, Manager Dispatch/Reassign/Quote, Atomic Accept/Reject, Personal WeChat Desensitized Card (UX02/ENG01/ENG06)
 *   2. tasks    - FB / IG / LI Discovery Tasks (API status honestly marked "人工工作流 / API待授权"; YouTube future), Hours & Spend (ACQ01-03)
 *   3. signals  - Candidate Intake (account/org scoped drafts), 4-tier Audit, Editable Reply Draft vs Confirmed Manual Send, Opt-out (ACQ04-09)
 *   4. compare  - Source Comparison with Honest Denominators, Small-Sample Warning, YouTube Exclusion & Weekly Markdown Copy (ACQ10)
 *   5. projects - Lightweight Projects & Multi-Company Buyer Roles + 3-Tier Blind-Dedupe Deal Reg & Manager Adjudication (UX03/UX05/REV07-08)
 *   6. admin    - Applications Review & Separated Activation, Approved Product Catalog/Certs Manager, Independent Space Support Grants (REV09/NEW01/REV01)
 */
(function (global) {
  "use strict";

  var modalEl = null;
  var activeTab = "todos"; // todos | tasks | signals | compare | projects | admin
  var todoBucketFilter = "all";
  var sigFilters = { platform: "", audit_status: "", contact_result: "" };
  var cmpFilters = { country: "", product_line: "", from: "", to: "" };
  var pendingDeepLink = { todoId: "", orgId: "", unauthorizedOrg: false };

  var CURRENCY_DECIMALS = { USD: 2, CNY: 2, EUR: 2, GBP: 2, JPY: 0, AED: 2, SAR: 2 };

  var V3_LABELS = {
    // Roles & org types
    super_admin: "总负责人",
    manager: "业务主管",
    staff: "业务成员",
    partner_followup: "跟进型代理",
    partner_referrer: "推荐型代理",
    independent_user: "独立试用账号",
    support_readonly: "临时协助查看",
    company_main: "公司主团队",
    partner_space: "海外代理空间",
    independent_trial: "独立试用空间",
    // Assignment / support / audit / contact / readiness / reg / app enums
    pending_dispatch: "待派单",
    pending_accept: "待接单",
    accepted: "已接单",
    rejected: "已拒单",
    reclaimed: "已回收待派",
    open: "待处理",
    waiting_requester: "等发起人补充",
    reopened: "已重开",
    answered: "已回复",
    closed: "已关闭",
    cancelled: "已取消",
    pending_verify: "待核实",
    verified_valid: "已核实有效",
    approved: "已通过",
    seller_ad: "同行广告",
    expired: "已过期",
    duplicate: "重复",
    irrelevant: "无关",
    to_contact: "待联系",
    manual_sent: "已人工发送",
    active_dialogue: "有有效回复",
    need_specs: "待补规格",
    converted_inquiry: "已转询盘",
    opted_out: "已拒绝联系",
    manual_discovery: "主动人工发现",
    owned_account_inquiry: "自有账号咨询",
    owned_ad_form: "自有广告表单",
    direct_supply: "可直接供货",
    needs_confirmation: "需技术/工厂确认",
    intelligence_only: "暂仅参考线索",
    relationship_reg: "关系报备",
    demand_reg: "需求报备",
    project_reg: "项目报备",
    neutral_receipt: "常规收件回执",
    protection_cert: "客户保护确认单",
    tech_spec: "技术参数",
    quotation: "核价报价",
    cert_compliance: "认证合规",
    sample: "样品安排",
    delivery: "交期确认",
    logistics: "物流清关",
    active: "启用中",
    paused: "已暂停",
    submitted: "待审核",
    need_more_info: "需补资料",
    disputed: "存在争议",
    training: "培训中",
    partner: "外贸合作伙伴",
    tool_trial: "独立空间试用",
    team_career: "内部团队岗位",
    followup: "业务跟进型",
    referrer: "客户推荐型",
    unknown: "待核实",
    epc: "EPC（工程总包）",
    importer: "进口商",
    distributor: "经销商",
    owner: "业主",
    subcontractor: "分包商",
    designer: "设计院",
    buyer: "采购方",
    high_specificity_buyer_inquiry: "高明确度采购询盘",
    possible_buyer_inquiry: "潜在采购需求",
    suspected_seller_ad: "疑似同行广告",
    suspected_irony_or_noise: "疑似无关吐槽",
    unclear: "待人工判断",
    shared_unallocated: "多国共享未拆分",
    facebook: "Facebook",
    instagram: "Instagram",
    linkedin: "LinkedIn",
    youtube: "YouTube",
    website: "官网",
    worldbank: "世行招标",
    gdacs: "灾害预警",
    news: "行业新闻",
    other: "其他",
  };

  function lbl(v, fallback) {
    if (v === undefined || v === null || v === "") return fallback || "—";
    var k = String(v).toLowerCase();
    return V3_LABELS[k] || String(v);
  }
  function formatSpendMinor(minor, currency) {
    if (minor === null || minor === undefined) return "未知（未记录费用）";
    var code = String(currency || "USD").toUpperCase();
    var dec = Object.prototype.hasOwnProperty.call(CURRENCY_DECIMALS, code) ? CURRENCY_DECIMALS[code] : 2;
    var n = Number(minor);
    if (!Number.isFinite(n)) return "未知";
    return code + " " + (dec === 0 ? String(Math.trunc(n)) : (n / Math.pow(10, dec)).toFixed(dec));
  }

  function formatGroupSpend(g) {
    if (!g) return "未知";
    if (g.spend_display && g.spend_status !== "unknown_not_recorded") return g.spend_display;
    if (g.spend_by_currency && typeof g.spend_by_currency === "object") {
      var keys = Object.keys(g.spend_by_currency);
      if (keys.length) {
        return keys.map(function (k) {
          var item = g.spend_by_currency[k];
          return (item && item.formatted) ? item.formatted : formatSpendMinor(item && item.minor, k);
        }).join(" + ");
      }
    }
    if (g.actual_spend_minor === null || g.actual_spend_minor === undefined) return "未知";
    return formatSpendMinor(g.actual_spend_minor, g.spend_currency || "USD");
  }

  function esc(s) {
    return String(s === undefined || s === null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c];
    });
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast(successMsg || "已复制到剪贴板");
      }).catch(function () {
        toast("复制失败，请手动选中复制");
      });
    } else {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        toast(successMsg || "已复制到剪贴板");
      } catch (_) {
        toast("当前浏览器不支持自动复制，请手动复制");
      }
    }
  }

  function toast(msg) {
    if (typeof global.showToast === "function") global.showToast(msg);
    if (modalEl) {
      var bar = modalEl.querySelector("#v3ToastBar");
      if (bar) {
        bar.textContent = msg;
        bar.hidden = false;
        clearTimeout(bar._t);
        bar._t = setTimeout(function () { bar.hidden = true; }, 4000);
      }
    }
  }

  function injectStylesOnce() {
    if (document.getElementById("fgV3HubStyles")) return;
    var st = document.createElement("style");
    st.id = "fgV3HubStyles";
    st.textContent =
      "#v3GrowthHubBackdrop{padding:8px}" +
      "#v3GrowthHubBackdrop *{box-sizing:border-box}" +
      ".v3-dialog{max-width:1080px;width:100%;max-height:94vh;display:flex;flex-direction:column;gap:10px;overflow:hidden}" +
      ".v3-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:8px}" +
      ".v3-head h3{margin:0;font-size:16px;color:var(--brown);line-height:1.3}" +
      ".v3-tabs{display:flex;gap:6px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:8px}" +
      ".v3-tabs .pill{min-height:34px;padding:4px 10px;font-size:12.5px}" +
      ".v3-body{overflow-y:auto;overflow-x:hidden;flex:1;min-height:280px;padding-right:2px}" +
      ".v3-card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:12px;margin-bottom:10px;max-width:100%;overflow-wrap:anywhere}" +
      ".v3-card.v3-deeplink-highlight{border:2px solid var(--orange);box-shadow:0 0 0 3px var(--orange-soft);background:var(--orange-soft)}" +
      ".v3-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}" +
      ".v3-grid-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}" +
      ".v3-plat-strip{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:10px}" +
      ".v3-plat-box{background:var(--surface2);border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:12px;line-height:1.45}" +
      ".v3-plat-box.is-future{border-style:dashed;opacity:.85}" +
      ".v3-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}" +
      ".v3-chip{border:1px solid var(--line);background:var(--surface2);color:var(--brown);border-radius:999px;padding:4px 10px;min-height:32px;font-size:12px;font-weight:700;cursor:pointer}" +
      ".v3-chip.active{background:var(--brown);color:var(--bg);border-color:var(--brown)}" +
      ".v3-filter-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;padding:8px 10px;background:var(--surface2);border:1px solid var(--line);border-radius:10px}" +
      ".v3-filter-bar select,.v3-filter-bar input{min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px;max-width:100%}" +
      ".v3-acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;align-items:center}" +
      ".v3-acts .pill{min-height:32px;padding:3px 10px;font-size:12px}" +
      ".v3-field label{display:block;font-size:12px;font-weight:700;color:var(--brown);margin-bottom:3px}" +
      ".v3-field input,.v3-field select,.v3-field textarea{width:100%;max-width:100%;min-height:36px;padding:6px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:13px}" +
      ".v3-field textarea{min-height:68px;resize:vertical}" +
      ".v3-draft-box{margin-top:8px;padding:10px;border-radius:10px;background:var(--surface2);border:1px dashed var(--orange)}" +
      ".v3-draft-box textarea{width:100%;min-height:92px;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px}" +
      ".v3-wx-pre{margin-top:8px;padding:8px 10px;border-radius:8px;background:var(--surface2);border:1px dashed var(--line);font-size:12px;white-space:pre-wrap;word-break:break-word}" +
      ".v3-badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:700;background:var(--surface2);border:1px solid var(--line);color:var(--brown)}" +
      ".v3-badge.ok{background:var(--good-bg);border-color:var(--good);color:var(--good)}" +
      ".v3-badge.warn{background:var(--orange-soft);border-color:var(--orange);color:var(--high)}" +
      ".v3-badge.err{background:var(--danger-bg);border-color:var(--danger);color:var(--danger)}" +
      ".v3-table-wrap{width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}" +
      ".v3-table-wrap table{width:100%;border-collapse:collapse;font-size:12.5px}" +
      ".v3-table-wrap th,.v3-table-wrap td{padding:7px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}" +
      "@media(max-width:680px){" +
      "  .v3-grid,.v3-grid-3,.v3-plat-strip{grid-template-columns:1fr}" +
      "  .v3-dialog{padding:12px}" +
      "  #v3ContextSelect{width:100%}" +
      "}";
    document.head.appendChild(st);
  }

  function ensureModal() {
    injectStylesOnce();
    if (modalEl) return modalEl;
    modalEl = document.createElement("div");
    modalEl.id = "v3GrowthHubBackdrop";
    modalEl.className = "fg-modal-backdrop";
    modalEl.hidden = true;
    modalEl.innerHTML =
      '<div class="fg-modal-dialog v3-dialog">' +
      '  <div class="v3-head">' +
      '    <div style="min-width:0;flex:1 1 240px">' +
      '      <h3>🤝 代理与合作</h3>' +
      '      <div style="font-size:12px;color:var(--muted)">海外代理协作、派单跟进、人工社媒开发（Facebook / Instagram / LinkedIn）与项目报备</div>' +
      '    </div>' +
      '    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
      '      <select id="v3ContextSelect" aria-label="切换团队或合作空间" style="min-height:34px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12px;max-width:100%"></select>' +
      '      <button type="button" class="pill" id="v3BtnClose" style="min-height:34px;padding:3px 10px">✕ 关闭</button>' +
      '    </div>' +
      '  </div>' +
      '  <div id="v3ToastBar" class="v2-guard-bar lv-green" hidden style="margin:0"></div>' +
      '  <div id="v3ContextBanner" class="v2-guard-bar lv-yellow" style="margin:0;font-size:12px"></div>' +
      '  <div class="v3-tabs" id="v3TabBar" role="tablist">' +
      '    <button type="button" class="pill primary" data-v3tab="todos">📋 今日待办与微信卡</button>' +
      '    <button type="button" class="pill" data-v3tab="tasks">🎯 社媒找客任务</button>' +
      '    <button type="button" class="pill" data-v3tab="signals">🔎 线索登记 / 审核 / 草稿</button>' +
      '    <button type="button" class="pill" data-v3tab="compare">📊 渠道效果对比</button>' +
      '    <button type="button" class="pill" data-v3tab="projects">🏗️ 项目与客户报备</button>' +
      '    <button type="button" class="pill" data-v3tab="admin">⚙️ 入驻审核 / 产品目录</button>' +
      '  </div>' +
      '  <div id="v3Body" class="v3-body"></div>' +
      '</div>';
    document.body.appendChild(modalEl);

    modalEl.querySelector("#v3BtnClose").addEventListener("click", closeHub);
    modalEl.addEventListener("click", function (ev) {
      if (ev.target === modalEl) closeHub();
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && modalEl && !modalEl.hidden) closeHub();
    });

    modalEl.querySelector("#v3ContextSelect").addEventListener("change", function (ev) {
      var val = ev.target.value;
      var st = global.FG_V3.getState();
      var chosen = st.contexts.find(function (c) { return (c.org_id + "::" + c.membership_id) === val; });
      if (!chosen) {
        var grant = st.supportGrants.find(function (g) { return ("grant::" + g.org_id) === val; });
        if (grant) {
          chosen = { org_id: grant.org_id, org_type: grant.org_type, org_name: grant.org_name + " (临时协助查看)", role: "support_readonly", membership_id: "support_grant" };
        }
      }
      global.FG_V3.switchContext(chosen || null);
      renderCurrentTab();
    });

    modalEl.querySelectorAll("[data-v3tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setTab(btn.getAttribute("data-v3tab"));
      });
    });

    return modalEl;
  }

  function setTab(tab) {
    activeTab = tab || "todos";
    if (modalEl) {
      modalEl.querySelectorAll("[data-v3tab]").forEach(function (b) {
        b.classList.toggle("primary", b.getAttribute("data-v3tab") === activeTab);
      });
    }
    renderCurrentTab();
  }

  function renderContextBar() {
    if (!modalEl || !global.FG_V3) return;
    var st = global.FG_V3.getState();
    var sel = modalEl.querySelector("#v3ContextSelect");
    var banner = modalEl.querySelector("#v3ContextBanner");

    var opts = '<option value="">-- 请选择所属团队或合作空间 --</option>';
    st.contexts.forEach(function (c) {
      var k = c.org_id + "::" + c.membership_id;
      var selected = st.activeContext && st.activeContext.org_id === c.org_id && st.activeContext.membership_id === c.membership_id ? " selected" : "";
      opts += '<option value="' + esc(k) + '"' + selected + '>' + esc(c.org_name) + ' [' + esc(lbl(c.role)) + ']</option>';
    });
    st.supportGrants.forEach(function (g) {
      var k = "grant::" + g.org_id;
      var selected = st.activeContext && st.activeContext.org_id === g.org_id && st.activeContext.role === "support_readonly" ? " selected" : "";
      opts += '<option value="' + esc(k) + '"' + selected + '>🔒 临时协助查看: ' + esc(g.org_name) + '</option>';
    });
    sel.innerHTML = opts;

    if (!st.activeContext) {
      banner.className = "v2-guard-bar lv-yellow";
      banner.textContent = "⚠️ 请先在右上角下拉框中选择您的团队或合作空间（不同空间数据互相独立，避免串号）。";
    } else {
      banner.className = st.activeContext.role === "support_readonly" ? "v2-guard-bar lv-yellow" : "v2-guard-bar lv-green";
      banner.innerHTML =
        "<b>当前空间：</b>" + esc(st.activeContext.org_name) +
        " · <b>类型：</b>" + esc(lbl(st.activeContext.org_type)) +
        " · <b>身份：</b>" + esc(lbl(st.activeContext.role)) +
        (st.activeContext.partner_ref_code
          ? (' · <b>专属推荐码：</b><code>' + esc(st.activeContext.partner_ref_code) + '</code> <button type="button" class="pill" id="v3CopyRefLinkBtn" style="min-height:24px;padding:1px 8px;font-size:11px">复制推荐询价链接</button>')
          : "");
      var copyRef = banner.querySelector("#v3CopyRefLinkBtn");
      if (copyRef) {
        copyRef.addEventListener("click", function () {
          var base = location.href.split("#")[0].replace(/[^/]*$/, "");
          copyText(base + "rfq.html?ref=" + encodeURIComponent(st.activeContext.partner_ref_code), "已复制专属买方询价推荐链接");
        });
      }
    }
  }

  async function renderCurrentTab() {
    if (!modalEl || !global.FG_V3) return;
    renderContextBar();
    var body = modalEl.querySelector("#v3Body");
    var st = global.FG_V3.getState();
    var cloudSt = global.FG_CLOUD && global.FG_CLOUD.getState();
    if (!cloudSt || !cloudSt.loggedIn) {
      body.innerHTML = '<div class="v3-card" id="v3DeepLinkAuthNotice"><b>需要成员登录</b><p class="muted">请先点击顶部「🔒 成员登录」后再进入「代理与合作」' + (pendingDeepLink.todoId ? ('（登录后将自动定位到待办 ' + esc(pendingDeepLink.todoId) + '）') : '') + '。</p></div>';
      return;
    }
    if (pendingDeepLink.unauthorizedOrg) {
      body.innerHTML = '<div class="v3-card" id="v3DeepLinkUnauthNotice"><b>无权查看该团队空间</b><p class="muted">当前账号没有这个空间的访问权限，请在右上角切换您有权查看的工作空间。</p></div>';
      return;
    }
    if (!st.activeContext) {
      body.innerHTML = '<div class="v3-card"><b>请选择团队或合作空间</b><p class="muted">您有多个身份或尚未选择空间，请先在右上角下拉框中选择。</p></div>';
      return;
    }

    var epochAtStart = st.contextEpoch;
    body.innerHTML = '<p class="muted">正在加载数据…</p>';

    if (activeTab === "todos") await renderTodosTab(body, epochAtStart);
    else if (activeTab === "tasks") await renderTasksTab(body, epochAtStart);
    else if (activeTab === "signals") await renderSignalsTab(body, epochAtStart);
    else if (activeTab === "compare") await renderCompareTab(body, epochAtStart);
    else if (activeTab === "projects") await renderProjectsTab(body, epochAtStart);
    else if (activeTab === "admin") await renderAdminTab(body, epochAtStart);
  }

  // =========================================================================
  // TAB 1: Today's Action Queue + Supervisor Dispatch/Quote + Personal WeChat Card
  // =========================================================================
  async function renderTodosTab(body, epoch) {
    var st = global.FG_V3.getState();
    var isMgr = st.activeContext.role === "super_admin" || st.activeContext.role === "manager";
    var res = await global.FG_V3.listTodos(isMgr ? "all" : "");
    if (res.staleContext || epoch !== global.FG_V3.getContextEpoch()) return;
    if (!res.ok) {
      body.innerHTML = '<div class="v2-guard-bar lv-red">' + esc(res.error || "加载待办失败") + '</div>';
      return;
    }

    var allTodos = res.todos || [];
    var mySupportReqs = Array.isArray(res.mySupportRequests) ? res.mySupportRequests : [];
    var slaLabel = (res.slaPolicy && res.slaPolicy.label) || "未设定";
    var isPartner = st.activeContext.role === "partner_followup" || st.activeContext.role === "partner_referrer";
    var targetTodoId = pendingDeepLink.todoId || "";
    if (targetTodoId) {
      todoBucketFilter = "all";
    }
    var buckets = [
      { key: "all", label: "全部待办" },
      { key: "to_contact", label: "待联系 / 待接单" },
      { key: "waiting_buyer", label: "等买方回复" },
      { key: "waiting_internal", label: "等内部支持 / 报价" },
      { key: "need_specs", label: "待补规格" },
      { key: "disputed", label: "争议 / 冲突" },
    ];
    function resolveBucket(t) {
      if (t.v31_bucket) return t.v31_bucket;
      if (t.action_bucket === "need_specs") return "need_specs";
      if (t.action_bucket === "waiting_internal_quote") return "waiting_internal";
      if (t.action_bucket === "waiting_buyer_reply") return "waiting_buyer";
      return "to_contact";
    }
    var counts = { all: allTodos.length };
    allTodos.forEach(function (t) {
      var bk = resolveBucket(t);
      counts[bk] = (counts[bk] || 0) + 1;
    });

    var filtered = todoBucketFilter === "all"
      ? allTodos
      : allTodos.filter(function (t) { return resolveBucket(t) === todoBucketFilter; });

    var html = "";
    if (targetTodoId) {
      var foundTarget = allTodos.some(function (x) { return x.id === targetTodoId; });
      if (foundTarget) {
        html += '<div id="v3DeepLinkFoundNotice" class="v2-guard-bar lv-green" style="margin-bottom:8px">🎯 已通过直达链接定位并高亮待办：<code>' + esc(targetTodoId) + '</code></div>';
      } else {
        html += '<div id="v3DeepLinkMissingNotice" class="v2-guard-bar lv-yellow" style="margin-bottom:8px">ℹ️ 未在当前待办列表中找到目标任务（可能已转派他人、已完成归档，或当前账号无权查看）。</div>';
      }
    }

    html += '<div class="v3-chips">';
    buckets.forEach(function (b) {
      var cls = todoBucketFilter === b.key ? "v3-chip active" : "v3-chip";
      html += '<button type="button" class="' + cls + '" data-todo-bucket="' + b.key + '">' + b.label + ' (' + (counts[b.key] || 0) + ')</button>';
    });
    html += '<span class="v3-badge" id="v3SlaPolicyBadge" style="margin-left:auto">⏱️ 响应时限：' + esc(slaLabel) + '</span>';
    html += '</div>';

    if (res.assignmentEventStats && res.assignmentEventStats.length) {
      html += '<div style="font-size:12px;color:var(--muted);margin-bottom:8px">派单历史统计：' +
        res.assignmentEventStats.map(function (e) { return esc(lbl(e.event_type)) + " " + Number(e.cnt || 0) + " 次"; }).join(" · ") +
        '</div>';
    }

    if (!filtered.length) {
      html += '<div class="v3-card"><b>当前分组暂无待办</b><p class="muted">在「线索登记 / 审核」核实需求或收到客户 RFQ（询价单）后，待办卡片会自动出现在这里。</p></div>';
    } else {
      filtered.forEach(function (t) {
        var isTarget = Boolean(targetTodoId && t.id === targetTodoId);
        var readinessBadge = t.fulfillment_readiness === "direct_supply"
          ? '<span class="v3-badge ok">可直接供货</span>'
          : t.fulfillment_readiness === "intelligence_only"
          ? '<span class="v3-badge">暂仅参考线索</span>'
          : '<span class="v3-badge warn">需技术/工厂确认</span>';
        var srBadge = Number(t.open_support_requests_count || 0) > 0
          ? '<span class="v3-badge warn">🤝 待内部支持 ' + Number(t.open_support_requests_count) + '</span>'
          : '';
        html +=
          '<div class="v3-card' + (isTarget ? ' v3-deeplink-highlight' : '') + '" data-todo-id="' + esc(t.id) + '">' +
          '  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' +
          '    <b>' + esc(t.inquiry_no || t.project_title || t.id) + ' · ' + esc(t.sig_country || "国家待核实") + ' / ' + esc(t.sig_product || "品类待确认") + '</b>' +
          '    <div style="display:flex;gap:5px;flex-wrap:wrap">' +
          readinessBadge +
          srBadge +
          '      <span class="v3-badge">' + esc(lbl(t.assignment_status)) + '</span>' +
          '    </div>' +
          '  </div>' +
          '  <div style="font-size:13px;margin:6px 0">' + esc(t.demand_summary || "—") + '</div>' +
          '  <div style="font-size:12px;color:var(--muted)">来源：' + esc(lbl(t.source_platform, "-")) + '（' + esc(lbl(t.acquisition_mode, "-")) + '）· 负责人：' + esc(t.primary_assignee_id || "未指派") + ' · 响应时限：' + esc(slaLabel) + '</div>' +
          '  <div style="font-size:12px;color:var(--muted)">联系结果：' + esc(lbl(t.contact_result, "-")) + ' · 草稿：' + Number(t.draft_count || 0) + ' / 复制：' + Number(t.copy_count || 0) + ' / <b>人工实发：' + Number(t.manual_sent_count || 0) + '</b></div>' +
          '  <div class="v3-acts">' +
          (isMgr && ["pending_dispatch", "rejected", "reclaimed"].indexOf(t.assignment_status) >= 0
            ? '<button type="button" class="pill primary" data-act-dispatch="' + esc(t.id) + '">📤 派单给成员</button>'
            : "") +
          (isMgr && ["pending_accept", "accepted"].indexOf(t.assignment_status) >= 0
            ? '<button type="button" class="pill" data-act-reassign="' + esc(t.id) + '">🔄 主管转派</button>'
            : "") +
          (t.assignment_status === "pending_accept"
            ? '<button type="button" class="pill primary" data-act-accept="' + esc(t.id) + '" data-ver="' + Number(t.version || 1) + '">✅ 确认接单</button>' +
              '<button type="button" class="pill" data-act-reject="' + esc(t.id) + '">↩️ 拒单填因</button>'
            : "") +
          (t.inquiry_id && t.inquiry_status !== "quoted" && !isPartner
            ? '<button type="button" class="pill" data-act-quote="' + esc(t.inquiry_id) + '">💰 关联正式报价</button>'
            : "") +
          '    <button type="button" class="pill" data-copy-wx="' + esc(t.id) + '">💬 复制微信提醒卡（不含隐私）</button>' +
          '    <button type="button" class="pill" data-preview-wx="' + esc(t.id) + '">👁️ 预览微信卡</button>' +
          '  </div>' +
          '  <div id="v3WxPre_' + esc(t.id) + '" class="v3-wx-pre" hidden>' + esc(t.wechatSafeCard) + '</div>' +
          '</div>';
      });
    }

    // V21-P06: Inline One-to-Many Support Requests Collaboration Queue
    html +=
      '<div class="v3-card" id="v3SupportQueueCard">' +
      '  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' +
      '    <b>🤝 内部技术/报价支持请求（对外答复与内部备注分开保存）</b>' +
      '    <span class="v3-badge">' + mySupportReqs.length + ' 条关联请求</span>' +
      '  </div>';
    if (!mySupportReqs.length) {
      html += '<p class="muted" style="margin:6px 0 0;font-size:12.5px">暂无待处理的跨部门支持请求。可在「线索登记 / 审核」卡片上点击「🤝 发起支持请求」请技术、报价或合规同事协助。</p>';
    } else {
      mySupportReqs.forEach(function (sr) {
        var stCls = sr.status === "answered" ? "ok" : (sr.status === "open" || sr.status === "reopened" ? "warn" : "");
        html +=
          '<div class="v3-draft-box" data-sr-id="' + esc(sr.id) + '" style="margin-top:8px;border-style:solid;border-color:var(--line)">' +
          '  <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;align-items:center">' +
          '    <b>[' + esc(lbl(sr.request_type)) + '] ' + esc(sr.title) + '</b>' +
          '    <div style="display:flex;gap:5px;flex-wrap:wrap">' +
          '      <span class="v3-badge ' + stCls + '">' + esc(lbl(sr.status)) + '</span>' +
          '    </div>' +
          '  </div>' +
          '  <div style="font-size:12px;color:var(--muted);margin-top:4px">问题：' + esc(sr.question || "—") + ' · 发起人：' + esc(sr.requester_id) + ' · 处理人：' + esc(sr.assignee_id || "未指派") + (sr.inquiry_id ? (' · 关联询盘：<code>' + esc(sr.inquiry_id) + '</code>') : '') + '</div>' +
          (sr.external_answer ? ('<div style="font-size:12.5px;margin-top:4px;color:var(--green)"><b>对外可用答复：</b>' + esc(sr.external_answer) + '</div>') : '') +
          (!isPartner && sr.internal_note ? ('<div style="font-size:12px;margin-top:3px;color:var(--brown)"><b>仅内部可见备注：</b>' + esc(sr.internal_note) + '</div>') : '') +
          '  <div class="v3-acts">' +
          (!isPartner && ["open", "waiting_requester", "reopened", "answered"].indexOf(sr.status) >= 0
            ? '<button type="button" class="pill primary" data-sr-toggle-ans="' + esc(sr.id) + '">✍️ 填写/更新答复</button>'
            : '') +
          (["open", "waiting_requester", "reopened", "answered"].indexOf(sr.status) >= 0
            ? '<button type="button" class="pill" data-sr-act="close" data-srid="' + esc(sr.id) + '" data-srver="' + Number(sr.version || 1) + '">✅ 关闭</button>' +
              '<button type="button" class="pill" data-sr-act="cancel" data-srid="' + esc(sr.id) + '" data-srver="' + Number(sr.version || 1) + '">🚫 取消</button>'
            : '') +
          (["answered", "closed", "cancelled"].indexOf(sr.status) >= 0
            ? '<button type="button" class="pill" data-sr-toggle-reopen="' + esc(sr.id) + '">🔄 重开</button>'
            : '') +
          '  </div>' +
          (!isPartner
            ? '<div id="v3SrAnsPanel_' + esc(sr.id) + '" hidden style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line)">' +
              '  <div class="v3-field"><label>对外可用正式答复 *（业务员可直接发给客户）</label><textarea data-sr-ext="' + esc(sr.id) + '" placeholder="填写经确认的技术参数/报价口径/认证情况">' + esc(sr.external_answer || "") + '</textarea></div>' +
              '  <div class="v3-field" style="margin-top:6px"><label>内部协同备注（仅公司内部可见，勿发给客户或代理）</label><input type="text" data-sr-int="' + esc(sr.id) + '" value="' + esc(sr.internal_note || "") + '" placeholder="如：内部底价核对/排产注意事项"></div>' +
              '  <div class="v3-acts"><button type="button" class="pill primary" data-sr-submit-ans="' + esc(sr.id) + '" data-srver="' + Number(sr.version || 1) + '">✅ 提交回复</button></div>' +
              '</div>'
            : '') +
          '  <div id="v3SrReopenPanel_' + esc(sr.id) + '" hidden style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line)">' +
          '    <div class="v3-field"><label>重开原因 *（至少 3 字）</label><input type="text" data-sr-reopen-reason="' + esc(sr.id) + '" placeholder="如：客户追加了新的压力等级要求"></div>' +
          '    <div class="v3-acts"><button type="button" class="pill primary" data-sr-submit-reopen="' + esc(sr.id) + '" data-srver="' + Number(sr.version || 1) + '">🔄 确认重开</button></div>' +
          '  </div>' +
          '</div>';
      });
    }
    html += '</div>';
    body.innerHTML = html;

    if (targetTodoId) {
      var targetCard = body.querySelector('.v3-deeplink-highlight');
      if (targetCard && typeof targetCard.scrollIntoView === "function") {
        try { targetCard.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (_) {}
      }
    }

    body.querySelectorAll("[data-todo-bucket]").forEach(function (b) {
      b.addEventListener("click", function () {
        pendingDeepLink.todoId = "";
        todoBucketFilter = b.getAttribute("data-todo-bucket");
        renderCurrentTab();
      });
    });

    body.querySelectorAll("[data-sr-toggle-ans]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var el = body.querySelector("#v3SrAnsPanel_" + btn.getAttribute("data-sr-toggle-ans"));
        if (el) el.hidden = !el.hidden;
      });
    });
    body.querySelectorAll("[data-sr-toggle-reopen]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var el = body.querySelector("#v3SrReopenPanel_" + btn.getAttribute("data-sr-toggle-reopen"));
        if (el) el.hidden = !el.hidden;
      });
    });
    body.querySelectorAll("[data-sr-submit-ans]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var srid = btn.getAttribute("data-sr-submit-ans");
        var ver = Number(btn.getAttribute("data-srver") || 1);
        var ext = ((body.querySelector('[data-sr-ext="' + srid + '"]') || {}).value || "").trim();
        var intr = ((body.querySelector('[data-sr-int="' + srid + '"]') || {}).value || "").trim();
        if (ext.length < 2) { toast("请填写对外可用正式答复（至少 2 字）"); return; }
        var r = await global.FG_V3.patchSupportRequest(srid, { action: "answer", expected_version: ver, external_answer: ext, internal_note: intr });
        toast(r.ok ? "回复已提交并保存记录" : ("提交失败：" + (r.error || r.code)));
        if (r.ok) renderCurrentTab();
      });
    });
    body.querySelectorAll("[data-sr-submit-reopen]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var srid = btn.getAttribute("data-sr-submit-reopen");
        var ver = Number(btn.getAttribute("data-srver") || 1);
        var reason = ((body.querySelector('[data-sr-reopen-reason="' + srid + '"]') || {}).value || "").trim();
        if (reason.length < 3) { toast("重开原因至少 3 字"); return; }
        var r = await global.FG_V3.patchSupportRequest(srid, { action: "reopen", expected_version: ver, reason: reason });
        toast(r.ok ? "支持请求已重开" : ("重开失败：" + (r.error || r.code)));
        if (r.ok) renderCurrentTab();
      });
    });
    body.querySelectorAll("[data-sr-act]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var act = btn.getAttribute("data-sr-act");
        var srid = btn.getAttribute("data-srid");
        var ver = Number(btn.getAttribute("data-srver") || 1);
        var r = await global.FG_V3.patchSupportRequest(srid, { action: act, expected_version: ver });
        toast(r.ok ? ("操作成功：" + act) : ("操作失败：" + (r.error || r.code)));
        if (r.ok) renderCurrentTab();
      });
    });

    body.querySelectorAll("[data-act-dispatch]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var asgId = btn.getAttribute("data-act-dispatch");
        var assignee = prompt("请输入接单人账号 ID（当前团队成员）：", (global.FG_CLOUD.getState().employee || {}).id || "");
        if (!assignee) return;
        var tz = prompt("请输入接单人工作时区（用于期限提醒）：", "Asia/Singapore") || "Asia/Singapore";
        var r = await global.FG_V3.assignDispatch({ assignment_id: asgId, assignee_employee_id: assignee.trim(), sla_timezone: tz.trim() }, "dsp_" + asgId + "_" + Date.now());
        toast(r.ok ? "派单成功（待接单人确认）" : ("派单失败：" + (r.error || r.code)));
        renderCurrentTab();
      });
    });

    body.querySelectorAll("[data-act-reassign]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var asgId = btn.getAttribute("data-act-reassign");
        var toEmp = prompt("请输入新接单人账号 ID：", "");
        if (!toEmp) return;
        var reason = prompt("请输入转派原因：", "业务负载与语种调配") || "supervisor_reassigned";
        var r = await global.FG_V3.reassignDispatch(asgId, { to_assignee_id: toEmp.trim(), reason: reason });
        toast(r.ok ? "转派完成，历史已留痕" : ("转派失败：" + (r.error || r.code)));
        renderCurrentTab();
      });
    });

    body.querySelectorAll("[data-act-accept]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var id = btn.getAttribute("data-act-accept");
        var ver = Number(btn.getAttribute("data-ver") || 1);
        var r = await global.FG_V3.acceptDispatch(id, { version: ver }, "acc_" + id + "_" + ver);
        toast(r.ok ? "接单成功！" : ("接单失败：" + (r.error || r.code)));
        renderCurrentTab();
      });
    });

    body.querySelectorAll("[data-act-reject]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var id = btn.getAttribute("data-act-reject");
        var reason = prompt("请输入拒单原因（便于主管快速改派）：", "暂不覆盖该语言或产品方向");
        if (!reason) return;
        var r = await global.FG_V3.rejectDispatch(id, { reason: reason });
        toast(r.ok ? "已退回待派单队列" : ("操作失败：" + (r.error || r.code)));
        renderCurrentTab();
      });
    });

    body.querySelectorAll("[data-act-quote]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var inqId = btn.getAttribute("data-act-quote");
        var refNo = prompt("请输入正式报价单号（可留空自动生成）：", "");
        var curCode = (prompt("请输入报价币种（USD / CNY / EUR / GBP / JPY / AED / SAR）：", "USD") || "USD").trim().toUpperCase();
        var dec = Object.prototype.hasOwnProperty.call(CURRENCY_DECIMALS, curCode) ? CURRENCY_DECIMALS[curCode] : 2;
        var amtMajor = prompt("请输入对外报价总额（" + curCode + "，不含内部成本与毛利）：", dec === 0 ? "100000" : "10000.00");
        if (!amtMajor) return;
        var minor = Math.round(Number(amtMajor) * Math.pow(10, dec));
        var confirmApproved = isMgr || st.activeContext.role === "independent_user"
          ? confirm("是否确认为正式已发报价？点击「确定」立即标记为已报价；点击「取消」仅保存为待审批报价草稿。")
          : false;
        var r = await global.FG_V3.createInquiryQuote(inqId, {
          ref_no: refNo || undefined,
          currency: curCode,
          total_minor: minor,
          incoterm: "FOB",
          confirm_approved: confirmApproved,
        });
        toast(r.ok ? ((r.sent_confirmed ? "正式报价已确认：" : "报价草稿已保存：") + r.ref_no) : ("关联失败：" + (r.error || r.code)));
        renderCurrentTab();
      });
    });

    body.querySelectorAll("[data-copy-wx]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-copy-wx");
        var item = allTodos.find(function (x) { return x.id === id; });
        if (item) copyText(item.wechatSafeCard, "已复制微信提醒卡（含直达链接，不含客户电话、邮箱和报价）");
      });
    });

    body.querySelectorAll("[data-preview-wx]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var el = body.querySelector("#v3WxPre_" + btn.getAttribute("data-preview-wx"));
        if (el) el.hidden = !el.hidden;
      });
    });
  }

  // =========================================================================
  // TAB 2: Discovery Tasks, 4-in-1 Search Helper, Watchlists & Inline Effort Form (ACQ01-03 / N02 / V31-08)
  // =========================================================================
  var V31_SEARCH_PACKS = {
    valves: {
      label: "工业阀门 (Valves)",
      en: '"gate valve" OR "ball valve" OR "butterfly valve" ("looking for supplier" OR "RFQ" OR "need quote")',
      es: '"válvulas industriales" OR "válvula de compuerta" ("cotización" OR "proveedor" OR "necesito")',
      ar: '("صمام بوابة" OR "صمامات صناعية") ("عرض سعر" OR "مورد" OR "مطلوب")',
      pt: '("válvula gaveta" OR "válvulas industriais") ("orçamento" OR "fornecedor" OR "preciso")',
      ru: '("задвижка" OR "шаровой кран" OR "клапаны") ("нужен поставщик" OR "цена" OR "закупка")',
      fr: '("vanne industrielle" OR "vanne papillon") ("devis" OR "fournisseur" OR "besoin")',
    },
    pe_pipes: {
      label: "PE / HDPE 管道",
      en: '("HDPE pipe" OR "PE100 pipe" OR "SDR11") ("looking for supplier" OR "RFQ" OR "need price")',
      es: '("tubería HDPE" OR "tubo PE100") ("cotización" OR "proveedor" OR "precio")',
      ar: '("أنابيب HDPE" OR "مواسير بولي ايثيلين") ("عرض سعر" OR "مورد" OR "مطلوب")',
      pt: '("tubo PEAD" OR "tubo HDPE") ("orçamento" OR "fornecedor" OR "preço")',
      ru: '("труба ПНД" OR "ПЭ100") ("цена" OR "поставщик" OR "куплю")',
      fr: '("tuyau PEHD" OR "tube PE100") ("devis" OR "fournisseur" OR "prix")',
    },
    cables: {
      label: "电力与控制电缆",
      en: '("XLPE cable" OR "armored power cable" OR "SWA cable") ("looking for supplier" OR "RFQ" OR "need quote")',
      es: '("cable XLPE" OR "cable armado" OR "cable de potencia") ("cotización" OR "proveedor" OR "precio")',
      ar: '("كابلات كهرباء" OR "كابل XLPE") ("عرض سعر" OR "مورد" OR "مطلوب")',
      pt: '("cabo XLPE" OR "cabo de força") ("orçamento" OR "fornecedor" OR "preço")',
      ru: '("силовой кабель" OR "кабель XLPE") ("цена" OR "поставщик" OR "закупка")',
      fr: '("câble XLPE" OR "câble armé") ("devis" OR "fournisseur" OR "prix")',
    },
    steel_structure: {
      label: "工业钢结构",
      en: '("steel structure warehouse" OR "PEB steel" OR "H-beam") ("looking for supplier" OR "RFQ" OR "need quote")',
      es: '("estructura metálica" OR "nave industrial acero") ("cotización" OR "proveedor" OR "presupuesto")',
      ar: '("هياكل فولاذية" OR "مستودع حديد") ("عرض سعر" OR "مورد" OR "مطلوب")',
      pt: '("estrutura metálica" OR "galpão metálico") ("orçamento" OR "fornecedor" OR "preço")',
      ru: '("металлоконструкции" OR "стальной ангар") ("цена" OR "поставщик" OR "закупка")',
      fr: '("charpente métallique" OR "hangar acier") ("devis" OR "fournisseur" OR "prix")',
    },
  };

  function safeExtHref(u) {
    var s = String(u || "").trim();
    return /^https?:\/\//i.test(s) ? s : "";
  }

  async function renderTasksTab(body, epoch) {
    var st = global.FG_V3.getState();
    var isPartner = st.activeContext.role === "partner_followup" || st.activeContext.role === "partner_referrer";
    var [res, wlRes] = await Promise.all([
      global.FG_V3.listTasks(),
      !isPartner && typeof global.FG_V3.listWatchlists === "function"
        ? global.FG_V3.listWatchlists()
        : Promise.resolve({ ok: false, watchlists: [] }),
    ]);
    if (res.staleContext || epoch !== global.FG_V3.getContextEpoch()) return;
    var tasks = (res.ok && res.tasks) || [];
    var watchlists = (wlRes && wlRes.ok && Array.isArray(wlRes.watchlists)) ? wlRes.watchlists : [];
    var wlSchemaReady = Boolean(wlRes && wlRes.ok);

    var html =
      '<div class="v3-plat-strip">' +
      '  <div class="v3-plat-box"><b>Facebook · 重点平台</b><br><span class="v3-badge ok">每日人工开发</span><br>搜索方式：<b>手动搜索</b></div>' +
      '  <div class="v3-plat-box"><b>Instagram · 重点平台</b><br><span class="v3-badge ok">每日人工开发</span><br>搜索方式：<b>手动搜索</b></div>' +
      '  <div class="v3-plat-box"><b>LinkedIn · 重点平台</b><br><span class="v3-badge ok">每日人工开发</span><br>搜索方式：<b>手动搜索</b></div>' +
      '  <div class="v3-plat-box is-future"><b>YouTube · 备选平台</b><br><span class="v3-badge">已有资源保留</span><br>单独统计不混入</div>' +
      '</div>';

    // V31-08: 4-in-1 Social Search Helper with Editable 6-Language Packs & 1-Click Copyable Boolean Fallback
    html +=
      '<div class="v3-card" id="v3SearchHelperCard">' +
      '  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' +
      '    <b>🔍 社媒找客快捷搜索助手（6 语种关键词组合 · 一键跳转或复制）</b>' +
      '    <span class="v3-badge">纯手动搜索 · 账号安全</span>' +
      '  </div>' +
      '  <div class="v3-grid-3" style="margin-top:8px">' +
      '    <div class="v3-field"><label>产品词包</label><select id="v3ShProd"><option value="valves">工业阀门 (Valves)</option><option value="pe_pipes">PE / HDPE 管道</option><option value="cables">电力与控制电缆</option><option value="steel_structure">工业钢结构</option></select></div>' +
      '    <div class="v3-field"><label>目标语种</label><select id="v3ShLang"><option value="en">English（英语）</option><option value="es">Español（西班牙语 · 拉美）</option><option value="ar">العربية（阿拉伯语 · 中东）</option><option value="pt">Português（葡萄牙语 · 巴西）</option><option value="ru">Русский（俄语 · 中亚）</option><option value="fr">Français（法语 · 非洲）</option></select></div>' +
      '    <div class="v3-field"><label>国家/城市（选填）</label><input id="v3ShGeo" placeholder="如：UAE / Saudi / Vietnam / Chile"></div>' +
      '  </div>' +
      '  <div class="v3-field" style="margin-top:8px">' +
      '    <label>自动生成的搜索关键词组合（如直接打开需要登录，可一键复制到原平台搜索框）</label>' +
      '    <input id="v3SearchQueryOut" type="text" value="">' +
      '  </div>' +
      '  <div class="v3-acts" id="v3SearchHelperLinks">' +
      '    <button type="button" class="pill primary" id="v3BtnCopyBoolQuery">📋 复制关键词组合</button>' +
      '    <a class="pill" id="v3ShMetaAdLib" target="_blank" rel="noopener noreferrer" href="#">📣 Facebook 广告库</a>' +
      '    <a class="pill" id="v3ShLiPosts" target="_blank" rel="noopener noreferrer" href="#">💼 搜 LinkedIn 帖子</a>' +
      '    <a class="pill" id="v3ShFbPosts" target="_blank" rel="noopener noreferrer" href="#">📘 搜 Facebook 帖子</a>' +
      '    <a class="pill" id="v3ShGoogleXray" target="_blank" rel="noopener noreferrer" href="#">🌐 用 Google 搜社媒</a>' +
      '  </div>' +
      '  <div style="font-size:11.5px;color:var(--muted);margin-top:6px">提示：如果目标平台要求先登录，点「复制关键词组合」再粘贴到平台搜索框即可。</div>' +
      '</div>';

    if (!isPartner) {
      // Multi-Type Target Watchlist Card (Part 1A + R14)
      var targetTypeLabels = {
        competitor: "同行主页",
        kol: "行业达人（KOL）",
        group: "采购群组",
        hashtag: "行业标签",
        association: "行业协会",
        buyer_account: "重点买家号",
      };
      html +=
        '<div class="v3-card" id="v3WatchlistCard">' +
        '  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' +
        '    <b>👀 重点关注的社媒主页与群组（定期人工巡看）</b>' +
        '    <span class="v3-badge">' + (wlSchemaReady ? ('共 ' + Number((wlRes && wlRes.pagination && wlRes.pagination.total) || watchlists.length) + ' 个目标') : '暂未在服务器开启') + '</span>' +
        '  </div>';
      if (wlSchemaReady) {
        html +=
          '  <div class="v3-grid-3" style="margin-top:8px">' +
          '    <div class="v3-field"><label>平台</label><select id="v3WlPlat"><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="linkedin">LinkedIn</option><option value="youtube">YouTube</option><option value="other">其他</option></select></div>' +
          '    <div class="v3-field"><label>关注类型</label><select id="v3WlTargetType"><option value="competitor">同行主页</option><option value="kol">行业达人（KOL）</option><option value="group">采购群组</option><option value="hashtag">行业标签</option><option value="association">行业协会</option><option value="buyer_account">重点买家号</option></select></div>' +
          '    <div class="v3-field"><label>目标主页名 / 账号 / 群组名 *</label><input id="v3WlHandle" placeholder="如：@gulf_valves_official 或 GCC Valve Buyers Group"></div>' +
          '    <div class="v3-field"><label>主页链接（选填 http/https）</label><input id="v3WlUrl" placeholder="https://www.facebook.com/..."></div>' +
          '    <div class="v3-field"><label>主营品类（选填）</label><input id="v3WlProd" placeholder="valves / pe_pipes / cables / steel_structure"></div>' +
          '    <div class="v3-field"><label>目标区域（逗号分隔）</label><input id="v3WlRegions" placeholder="UAE, Saudi Arabia, Vietnam"></div>' +
          '    <div class="v3-field"><label>巡检周期（天，1–30）</label><input id="v3WlCadence" type="number" min="1" max="30" value="3"></div>' +
          '    <div class="v3-field" style="grid-column:span 2"><label>优先监测理由（选填）</label><input id="v3WlPriorityReason" placeholder="如：评论区高频出现中东项目 DN100-DN300 询盘"></div>' +
          '  </div>' +
          '  <div class="v3-acts"><button type="button" class="pill primary" id="v3BtnCreateWatchlist">＋ 添加监测目标</button></div>';
        if (watchlists.length) {
          html += '<div style="margin-top:10px;display:flex;flex-direction:column;gap:8px">';
          watchlists.forEach(function (w) {
            var safeHref = safeExtHref(w.profile_url);
            var tLabel = targetTypeLabels[w.target_type || "competitor"] || w.target_type || "同行竞品";
            html +=
              '<div style="border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--surface2)">' +
              '  <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;align-items:center">' +
              '    <b>[' + esc(String(w.platform || "").toUpperCase()) + '] ' + esc(w.handle_or_name) + '</b>' +
              '    <div style="display:flex;gap:5px;flex-wrap:wrap">' +
              '      <span class="v3-badge">' + esc(tLabel) + '</span>' +
              (w.is_due_for_check ? '<span class="v3-badge warn">⏰ 待巡检</span>' : '<span class="v3-badge ok">近期已检</span>') +
              '      <span class="v3-badge">' + esc(lbl(w.status)) + '</span>' +
              '    </div>' +
              '  </div>' +
              '  <div style="font-size:12px;color:var(--muted);margin-top:4px">品类：' + esc(w.product_line || "不限") +
              ' · 区域：' + esc((w.target_regions || []).join(", ") || "不限") +
              ' · 周期：每 ' + Number(w.check_cadence_days || 3) + ' 天' +
              ' · 上次巡检：' + esc(w.last_checked_at ? w.last_checked_at.slice(0, 10) : "未记录") +
              ' · 已收信号：<b>' + Number(w.signals_count || 0) + '</b>（有效 ' + Number(w.verified_valid_count || 0) + ' / 询盘 ' + Number(w.inquiries_count || 0) + '）</div>' +
              (w.priority_reason ? ('<div style="font-size:11.5px;color:var(--brown);margin-top:2px">监测理由：' + esc(w.priority_reason) + '</div>') : '') +
              '  <div class="v3-acts">' +
              (safeHref ? ('<a class="pill" target="_blank" rel="noopener noreferrer" href="' + esc(safeHref) + '">🔗 打开目标主页</a>') : '') +
              '    <button type="button" class="pill primary" data-wl-checked="' + esc(w.id) + '">✓ 标记今日已巡检</button>' +
              '    <button type="button" class="pill" data-wl-toggle="' + esc(w.id) + '" data-next-st="' + (w.status === "active" ? "paused" : "active") + '">' + (w.status === "active" ? "⏸️ 暂停" : "▶️ 恢复") + '</button>' +
              '  </div>' +
              '</div>';
          });
          html += '</div>';
        }
      }
      html += '</div>';

      html +=
        '<div class="v3-card">' +
        '  <b>新建社媒找客任务（默认不限国家、不限品类）</b>' +
        '  <div class="v3-grid" style="margin-top:8px">' +
        '    <div class="v3-field"><label>平台</label><select id="v3TaskPlat"><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="linkedin">LinkedIn</option><option value="youtube">YouTube（备选）</option></select></div>' +
        '    <div class="v3-field"><label>找客方式</label><select id="v3TaskMode"><option value="manual_discovery">主动人工发现</option><option value="owned_account_inquiry">自有账号咨询</option><option value="owned_ad_form">自有广告表单</option></select></div>' +
        '    <div class="v3-field"><label>任务名称 *</label><input id="v3TaskTitle" placeholder="如：Facebook 工业采购群本周找客"></div>' +
        '    <div class="v3-field"><label>国家范围（填 ANY 表示不限）</label><input id="v3TaskCountry" value="ANY"></div>' +
        '    <div class="v3-field"><label>产品关键词（选填）</label><input id="v3TaskProd" placeholder="如：valve, HDPE pipe, cable, steel 或留空"></div>' +
        '    <div class="v3-field"><label>采购意向词（搜索参考）</label><input id="v3TaskIntent" value="looking for supplier, RFQ, need distributor"></div>' +
        '    <div class="v3-field"><label>排除词（过滤卖货广告/招聘）</label><input id="v3TaskExcl" value="we supply, factory direct, wholesale, hiring"></div>' +
        '    <div class="v3-field"><label>实际费用与币种（无支出请留空）</label><div style="display:flex;gap:6px"><select id="v3TaskCurrency" style="width:94px;flex:0 0 auto"><option value="USD">USD</option><option value="CNY">CNY</option><option value="EUR">EUR</option><option value="GBP">GBP</option><option value="JPY">JPY</option><option value="AED">AED</option><option value="SAR">SAR</option></select><input id="v3TaskSpend" type="number" step="0.01" placeholder="留空表示未产生费用"></div></div>' +
        '  </div>' +
        '  <div class="v3-acts"><button type="button" class="pill primary" id="v3BtnCreateTask">＋ 创建找客任务</button></div>' +
        '</div>';
    }

    if (!tasks.length) {
      html += '<div class="v3-card"><p class="muted" style="margin:0">暂无找客任务，请先创建 Facebook / Instagram / LinkedIn 找客任务。</p></div>';
    } else {
      tasks.forEach(function (t) {
        var hrs = (Number(t.hours_logged_tenths || 0) / 10).toFixed(1);
        var spendTxt = (t.spend_display && t.spend_status !== "unknown_not_recorded") ? t.spend_display : formatSpendMinor(t.actual_spend_minor, t.spend_currency);
        html +=
          '<div class="v3-card">' +
          '  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
          '    <b>[' + esc(lbl(t.platform)) + ' · ' + esc(lbl(t.acquisition_mode)) + '] ' + esc(t.title) + '</b>' +
          '    <span class="v3-badge">' + esc(lbl(t.status)) + '</span>' +
          '  </div>' +
          '  <div style="font-size:12px;color:var(--muted);margin-top:4px">国家范围：' + esc(t.country_scope) + ' · 累计工时：<b>' + hrs + 'h</b> · 累计费用：' + esc(spendTxt) + ' · 投入流水：' + Number(t.effort_entries_count || 0) + ' 笔 · 复盘窗：' + Number(t.review_window_days || 14) + ' 天</div>' +
          (!isPartner
            ? '  <div class="v3-acts">' +
              '    <button type="button" class="pill" data-add-hr="' + esc(t.id) + '" data-tenths="5">⏱️ 今日 +0.5h</button>' +
              '    <button type="button" class="pill" data-add-hr="' + esc(t.id) + '" data-tenths="10">⏱️ 今日 +1.0h</button>' +
              '    <button type="button" class="pill" data-log-effort="' + esc(t.id) + '">📝 按日登记投入/更正</button>' +
              '    <button type="button" class="pill" data-toggle-task="' + esc(t.id) + '" data-next-st="' + (t.status === "active" ? "paused" : "active") + '">' + (t.status === "active" ? "⏸️ 暂停" : "▶️ 恢复") + '</button>' +
              '  </div>' +
              '  <div id="v3EffortPanel_' + esc(t.id) + '" class="v3-draft-box" hidden>' +
              '    <b style="font-size:12.5px">📝 按日登记投入 / 历史更正（支持负数更正；无费用请留空）</b>' +
              '    <div class="v3-grid" style="margin-top:8px">' +
              '      <div class="v3-field"><label>投入发生日期（留空为今天）</label><input type="date" data-eff-date="' + esc(t.id) + '"></div>' +
              '      <div class="v3-field"><label>工时变动（小时，最多 1 位小数，如 1.5 或 -0.5）</label><input type="text" inputmode="decimal" value="0" data-eff-hrs="' + esc(t.id) + '"></div>' +
              '      <div class="v3-field"><label>费用变动（主货币单位，无费用请留空）</label><input type="text" inputmode="decimal" placeholder="如 25.50 或 -10.00" data-eff-spend="' + esc(t.id) + '"></div>' +
              '      <div class="v3-field"><label>费用币种</label><select data-eff-cur="' + esc(t.id) + '"><option value="USD">USD</option><option value="CNY">CNY</option><option value="EUR">EUR</option><option value="GBP">GBP</option><option value="JPY">JPY</option><option value="AED">AED</option><option value="SAR">SAR</option></select></div>' +
              '      <div class="v3-field" style="grid-column:1/-1"><label>备注（选填）</label><input type="text" placeholder="如：按日投入登记 / 历史工时更正" data-eff-note="' + esc(t.id) + '"></div>' +
              '    </div>' +
              '    <div class="v3-acts">' +
              '      <button type="button" class="pill primary" data-eff-submit="' + esc(t.id) + '">✅ 提交记账</button>' +
              '      <button type="button" class="pill" data-eff-cancel="' + esc(t.id) + '">取消</button>' +
              '    </div>' +
              '  </div>'
            : "") +
          '</div>';
      });
    }
    body.innerHTML = html;

    // Wire 4-in-1 Search Helper
    (function wireSearchHelper() {
      var prodSel = body.querySelector("#v3ShProd");
      var langSel = body.querySelector("#v3ShLang");
      var geoInp = body.querySelector("#v3ShGeo");
      var qOut = body.querySelector("#v3SearchQueryOut");
      var lnkMeta = body.querySelector("#v3ShMetaAdLib");
      var lnkLi = body.querySelector("#v3ShLiPosts");
      var lnkFb = body.querySelector("#v3ShFbPosts");
      var lnkG = body.querySelector("#v3ShGoogleXray");
      var btnCopyQ = body.querySelector("#v3BtnCopyBoolQuery");
      if (!prodSel || !langSel || !qOut) return;

      function syncLinksFromQuery(q) {
        var enc = encodeURIComponent(q);
        if (lnkMeta) lnkMeta.href = "https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=" + enc;
        if (lnkLi) lnkLi.href = "https://www.linkedin.com/search/results/content/?keywords=" + enc;
        if (lnkFb) lnkFb.href = "https://www.facebook.com/search/posts/?q=" + enc;
        if (lnkG) lnkG.href = "https://www.google.com/search?q=" + encodeURIComponent("(site:facebook.com OR site:instagram.com OR site:linkedin.com) " + q);
      }

      function rebuildQuery() {
        var pack = V31_SEARCH_PACKS[prodSel.value] || V31_SEARCH_PACKS.valves;
        var base = pack[langSel.value] || pack.en;
        var geo = (geoInp && geoInp.value.trim()) || "";
        var full = geo ? (base + ' "' + geo + '"') : base;
        qOut.value = full;
        syncLinksFromQuery(full);
      }

      prodSel.addEventListener("change", rebuildQuery);
      langSel.addEventListener("change", rebuildQuery);
      if (geoInp) geoInp.addEventListener("input", rebuildQuery);
      qOut.addEventListener("input", function () { syncLinksFromQuery(qOut.value.trim()); });
      if (btnCopyQ) {
        btnCopyQ.addEventListener("click", function () {
          copyText(qOut.value.trim(), "已复制搜索关键词组合，可直接粘贴到 Facebook / Instagram / LinkedIn 搜索框");
        });
      }
      rebuildQuery();
    })();

    // Wire Watchlists CRUD
    var btnCreateWl = body.querySelector("#v3BtnCreateWatchlist");
    if (btnCreateWl) {
      btnCreateWl.addEventListener("click", async function () {
        if (btnCreateWl.disabled) return;
        btnCreateWl.disabled = true;
        try {
          var r = await global.FG_V3.createWatchlist({
            platform: body.querySelector("#v3WlPlat").value,
            target_type: (body.querySelector("#v3WlTargetType") || {}).value || "competitor",
            priority_reason: ((body.querySelector("#v3WlPriorityReason") || {}).value || "").trim(),
            handle_or_name: body.querySelector("#v3WlHandle").value.trim(),
            profile_url: body.querySelector("#v3WlUrl").value.trim(),
            product_line: body.querySelector("#v3WlProd").value.trim(),
            target_regions: body.querySelector("#v3WlRegions").value.trim(),
            check_cadence_days: Number(body.querySelector("#v3WlCadence").value || 3),
          });
          toast(r.ok ? "监测目标已添加" : ("添加失败：" + (r.error || r.code)));
          if (r.ok) renderCurrentTab();
        } finally {
          btnCreateWl.disabled = false;
        }
      });
    }
    body.querySelectorAll("[data-wl-checked]").forEach(function (b) {
      b.addEventListener("click", async function () {
        if (b.disabled) return;
        b.disabled = true;
        try {
          var r = await global.FG_V3.patchWatchlist(b.getAttribute("data-wl-checked"), { mark_checked: true });
          toast(r.ok ? "已标记今日巡检完成" : ("更新失败：" + (r.error || r.code)));
          if (r.ok) renderCurrentTab();
        } finally {
          b.disabled = false;
        }
      });
    });
    body.querySelectorAll("[data-wl-toggle]").forEach(function (b) {
      b.addEventListener("click", async function () {
        if (b.disabled) return;
        b.disabled = true;
        try {
          var r = await global.FG_V3.patchWatchlist(b.getAttribute("data-wl-toggle"), { status: b.getAttribute("data-next-st") });
          toast(r.ok ? "观察状态已更新" : ("更新失败：" + (r.error || r.code)));
          if (r.ok) renderCurrentTab();
        } finally {
          b.disabled = false;
        }
      });
    });

    function parseMajorToMinorStrict(raw, decimals, allowNeg) {
      var s = String(raw === undefined || raw === null ? "" : raw).trim();
      if (!s) return { ok: true, value: null };
      var m = s.match(/^([+-]?)(\d+)(?:\.(\d+))?$/);
      if (!m) return { ok: false, error: "金额格式非法（仅支持十进制数字）" };
      var sign = m[1] === "-" ? -1 : 1;
      if (sign < 0 && !allowNeg) return { ok: false, error: "初始金额不可为负数" };
      var intPart = m[2];
      var fracPart = m[3] || "";
      if (fracPart.length > decimals) {
        return { ok: false, error: decimals === 0 ? "该币种不支持小数位" : ("该币种最多支持 " + decimals + " 位小数") };
      }
      var paddedFrac = fracPart + "0".repeat(decimals - fracPart.length);
      var combined = (intPart + paddedFrac).replace(/^0+(?=\d)/, "");
      var num = Number(combined);
      if (!Number.isSafeInteger(num)) return { ok: false, error: "金额超出安全整数范围" };
      return { ok: true, value: sign < 0 ? -num : num };
    }

    function parseHoursToTenthsStrict(raw, allowNeg) {
      var s = String(raw === undefined || raw === null ? "" : raw).trim();
      if (!s) return { ok: true, value: 0 };
      var m = s.match(/^([+-]?)(\d+)(?:\.(\d))?$/);
      if (!m) return { ok: false, error: "工时格式非法（仅支持最多 1 位小数，如 1.5 或 -0.5）" };
      var sign = m[1] === "-" ? -1 : 1;
      if (sign < 0 && !allowNeg) return { ok: false, error: "工时不可为负数" };
      var tenths = Number(m[2]) * 10 + Number(m[3] || 0);
      if (!Number.isSafeInteger(tenths)) return { ok: false, error: "工时超出安全整数范围" };
      return { ok: true, value: sign < 0 ? -tenths : tenths };
    }

    var btnCreate = body.querySelector("#v3BtnCreateTask");
    if (btnCreate) {
      btnCreate.addEventListener("click", async function () {
        if (btnCreate.disabled) return;
        var rawSpend = body.querySelector("#v3TaskSpend").value.trim();
        var curCode = body.querySelector("#v3TaskCurrency").value || "USD";
        var dec = Object.prototype.hasOwnProperty.call(CURRENCY_DECIMALS, curCode) ? CURRENCY_DECIMALS[curCode] : 2;
        var parsedSpend = parseMajorToMinorStrict(rawSpend, dec, false);
        if (!parsedSpend.ok) {
          toast("创建失败：" + parsedSpend.error);
          return;
        }
        var spendMinor = parsedSpend.value;
        btnCreate.disabled = true;
        try {
          var r = await global.FG_V3.createTask({
            platform: body.querySelector("#v3TaskPlat").value,
            acquisition_mode: body.querySelector("#v3TaskMode").value,
            title: body.querySelector("#v3TaskTitle").value.trim(),
            country_scope: body.querySelector("#v3TaskCountry").value.trim() || "ANY",
            product_keywords: body.querySelector("#v3TaskProd").value.trim(),
            intent_keywords: body.querySelector("#v3TaskIntent").value.trim(),
            exclude_keywords: body.querySelector("#v3TaskExcl").value.trim(),
            actual_spend_minor: spendMinor,
            spend_currency: spendMinor !== null ? curCode : "",
          });
          toast(r.ok ? "发现任务已创建" : ("创建失败：" + (r.error || r.code)));
          if (r.ok) renderCurrentTab();
        } finally {
          btnCreate.disabled = false;
        }
      });
    }
    body.querySelectorAll("[data-add-hr]").forEach(function (b) {
      b.addEventListener("click", async function () {
        if (b.disabled) return;
        var tenths = Number(b.getAttribute("data-tenths") || 5);
        b.disabled = true;
        try {
          var r = await global.FG_V3.addTaskEffort(b.getAttribute("data-add-hr"), { hours_delta_tenths: tenths, entry_type: "log", note: "快捷工时登记" });
          toast(r.ok ? ("已登记今日 +" + (tenths / 10).toFixed(1) + "h 工时明细") : ("登记失败：" + (r.error || r.code)));
          if (r.ok || r.code === "TASK_EFFORT_CONFLICT") renderCurrentTab();
        } finally {
          b.disabled = false;
        }
      });
    });
    // Inline Effort Log Panel (replaces 4x window.prompt — zero browser prompt popups!)
    body.querySelectorAll("[data-log-effort]").forEach(function (b) {
      b.addEventListener("click", function () {
        var tid = b.getAttribute("data-log-effort");
        var panel = body.querySelector("#v3EffortPanel_" + tid);
        if (panel) panel.hidden = !panel.hidden;
      });
    });
    body.querySelectorAll("[data-eff-cancel]").forEach(function (b) {
      b.addEventListener("click", function () {
        var tid = b.getAttribute("data-eff-cancel");
        var panel = body.querySelector("#v3EffortPanel_" + tid);
        if (panel) panel.hidden = true;
      });
    });
    body.querySelectorAll("[data-eff-submit]").forEach(function (b) {
      b.addEventListener("click", async function () {
        if (b.disabled) return;
        var tid = b.getAttribute("data-eff-submit");
        var occDate = (body.querySelector('[data-eff-date="' + tid + '"]') || {}).value || "";
        var hrsStr = (body.querySelector('[data-eff-hrs="' + tid + '"]') || {}).value || "0";
        var spendStr = ((body.querySelector('[data-eff-spend="' + tid + '"]') || {}).value || "").trim();
        var curCode = ((body.querySelector('[data-eff-cur="' + tid + '"]') || {}).value || "USD").trim().toUpperCase();
        var noteVal = ((body.querySelector('[data-eff-note="' + tid + '"]') || {}).value || "").trim();

        var parsedHrs = parseHoursToTenthsStrict(hrsStr, true);
        if (!parsedHrs.ok) {
          toast("记账失败：" + parsedHrs.error);
          return;
        }
        var spendDelta = null;
        if (spendStr) {
          var dec = Object.prototype.hasOwnProperty.call(CURRENCY_DECIMALS, curCode) ? CURRENCY_DECIMALS[curCode] : 2;
          var parsedSpend = parseMajorToMinorStrict(spendStr, dec, true);
          if (!parsedSpend.ok) {
            toast("记账失败：" + parsedSpend.error);
            return;
          }
          spendDelta = parsedSpend.value;
        }
        var hoursDelta = parsedHrs.value;
        var isAdj = hoursDelta < 0 || (spendDelta !== null && spendDelta < 0);
        b.disabled = true;
        try {
          var r = await global.FG_V3.addTaskEffort(tid, {
            occurred_at: occDate.trim() || undefined,
            hours_delta_tenths: hoursDelta,
            spend_delta_minor: spendDelta,
            spend_currency: spendDelta !== null ? curCode : "",
            entry_type: isAdj ? "adjustment" : "log",
            note: noteVal || (isAdj ? "人工历史更正" : "按日投入登记"),
          });
          toast(r.ok ? "投入流水已记账并对账更新" : ("记账失败：" + (r.error || r.code)));
          if (r.ok || r.code === "TASK_EFFORT_CONFLICT") renderCurrentTab();
        } finally {
          b.disabled = false;
        }
      });
    });
    body.querySelectorAll("[data-toggle-task]").forEach(function (b) {
      b.addEventListener("click", async function () {
        if (b.disabled) return;
        b.disabled = true;
        try {
          var r = await global.FG_V3.patchTask(b.getAttribute("data-toggle-task"), { status: b.getAttribute("data-next-st") });
          toast(r.ok ? "任务状态已更新" : ("更新失败：" + (r.error || r.code)));
          if (r.ok || r.code === "TASK_EFFORT_CONFLICT") renderCurrentTab();
        } finally {
          b.disabled = false;
        }
      });
    });
  }

  // =========================================================================
  // TAB 3: Smart Paste Batch Intake, Candidate Signals, Audit & Fact-Grounded Multi-Lang Draft (ACQ04-09 / V31-05 / V31-06)
  // =========================================================================
  async function renderSignalsTab(body, epoch) {
    var qsParts = [];
    if (sigFilters.platform) qsParts.push("platform=" + encodeURIComponent(sigFilters.platform));
    if (sigFilters.audit_status) qsParts.push("audit_status=" + encodeURIComponent(sigFilters.audit_status));
    if (sigFilters.contact_result) qsParts.push("contact_result=" + encodeURIComponent(sigFilters.contact_result));

    var st = global.FG_V3.getState();
    var isPartner = st.activeContext.role === "partner_followup" || st.activeContext.role === "partner_referrer";
    var pageLimit = 50;
    qsParts.push("limit=" + pageLimit);
    var [sigRes, taskRes, wlRes] = await Promise.all([
      global.FG_V3.listSignals(qsParts.join("&")),
      global.FG_V3.listTasks(),
      !isPartner && typeof global.FG_V3.listWatchlists === "function"
        ? global.FG_V3.listWatchlists()
        : Promise.resolve({ ok: false, watchlists: [] }),
    ]);
    if (sigRes.staleContext || epoch !== global.FG_V3.getContextEpoch()) return;
    var signals = (sigRes.ok && sigRes.signals) || [];
    var sigPagination = (sigRes.ok && sigRes.pagination) || { total: signals.length, has_more: false, next_cursor: null, as_of: "" };
    var tasks = (taskRes.ok && taskRes.tasks) || [];
    var watchlists = (wlRes && wlRes.ok && Array.isArray(wlRes.watchlists)) ? wlRes.watchlists : [];
    var savedDraft = global.FG_V3.loadScopedDraft("signal") || {};
    var hasDraft = Boolean(savedDraft.demand_summary || savedDraft.country_en || savedDraft.source_url);

    var taskOpts = '<option value="">（不绑定或单独登记）</option>' + tasks.map(function (t) {
      return '<option value="' + esc(t.id) + '">[' + esc(t.platform.toUpperCase()) + '] ' + esc(t.title) + '</option>';
    }).join("");
    var wlOpts = '<option value="">（不绑定观察对象）</option>' + watchlists.map(function (w) {
      return '<option value="' + esc(w.id) + '">[' + esc(String(w.platform || "").toUpperCase()) + '] ' + esc(w.handle_or_name) + '</option>';
    }).join("");

    function renderSignalCardHtml(s) {
      var reasons = (s.judgment_tags && s.judgment_tags.reasons) || [];
      var nextQs = (s.judgment_tags && s.judgment_tags.nextQuestions) || [];
      var auditCls = (s.audit_status === "verified_valid" || s.audit_status === "approved") ? "ok" : (s.audit_status === "pending_verify" ? "warn" : "");
      var contactCls = s.contact_result === "opted_out" ? "err" : (s.contact_result === "active_dialogue" || s.contact_result === "converted_inquiry" ? "ok" : "");
      return (
        '<div class="v3-card" data-sig-card="' + esc(s.id) + '">' +
        '  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' +
        '    <b>[' + esc(lbl(s.source_platform)) + ' · ' + esc(lbl(s.acquisition_mode)) + '] ' + esc(s.country_en || "国家未知") + ' / ' + esc(s.product_line || "品类待确认") + '</b>' +
        '    <div style="display:flex;gap:5px;flex-wrap:wrap">' +
        '      <span class="v3-badge ' + auditCls + '">审核：' + esc(lbl(s.audit_status)) + '</span>' +
        '      <span class="v3-badge ' + contactCls + '">联系：' + esc(lbl(s.contact_result)) + '</span>' +
        '    </div>' +
        '  </div>' +
        '  <div style="font-size:13px;margin:5px 0">' + esc(s.demand_summary) + '</div>' +
        '  <div style="font-size:12px;color:var(--muted)">发布时间：' + esc(s.published_at || "未记录") + ' · 买家角色：' + esc(lbl(s.buyer_role)) + ' · 供货评估：' + esc(lbl(s.fulfillment_readiness)) + '</div>' +
        '  <div style="font-size:12px;color:var(--muted)">初步判断：' + esc(reasons.join("；") || "待人工核实") + ' ｜ 缺少信息：' + esc((s.missing_info || []).join("、") || "无") + '</div>' +
        (nextQs.length ? ('<div style="font-size:12px;color:var(--brown)">建议首轮澄清：' + esc(nextQs.join(" / ")) + '</div>') : "") +
        '  <div style="font-size:12px;color:var(--muted);margin-top:3px">草稿：' + Number(s.draft_count || 0) + ' ｜ 复制：' + Number(s.copy_count || 0) + '（不计触达） ｜ <b>人工实发：' + Number(s.manual_sent_count || 0) + '</b></div>' +
        '  <div class="v3-acts">' +
        (!isPartner && s.audit_status === "pending_verify"
          ? '<button type="button" class="pill primary" data-audit-act="verified_valid|dev_lead" data-sid="' + esc(s.id) + '">✅ 核实有效→建开发单</button>' +
            '<button type="button" class="pill" data-audit-act="verified_valid|valid_inquiry" data-sid="' + esc(s.id) + '">📄 核实有效→直转询盘</button>' +
            '<button type="button" class="pill" data-audit-act="seller_ad|" data-sid="' + esc(s.id) + '">🚫 同行广告</button>' +
            '<button type="button" class="pill" data-audit-act="expired|" data-sid="' + esc(s.id) + '">⏰ 过期</button>' +
            '<button type="button" class="pill" data-audit-act="irrelevant|" data-sid="' + esc(s.id) + '">🗑️ 无关</button>'
          : "") +
        '    <button type="button" class="pill" data-gen-draft="' + esc(s.id) + '" data-sig-lang="' + esc(s.language || "en") + '">✍️ 多语种/风格回复草稿</button>' +
        '    <button type="button" class="pill" data-sig-sr-toggle="' + esc(s.id) + '">🤝 发起支持请求</button>' +
        '    <button type="button" class="pill" data-sig-action="manual_sent" data-sid="' + esc(s.id) + '">📨 确认已人工发送</button>' +
        '    <button type="button" class="pill" data-sig-action="replied" data-sid="' + esc(s.id) + '">💬 登记买方回复</button>' +
        '    <button type="button" class="pill" data-sig-action="need_specs" data-sid="' + esc(s.id) + '">❓ 待补规格</button>' +
        '    <button type="button" class="pill" data-sig-action="convert_inquiry" data-sid="' + esc(s.id) + '">📄 转为正式询盘</button>' +
        '    <button type="button" class="pill" data-sig-action="opted_out" data-sid="' + esc(s.id) + '">⛔ 拒绝联系(退订)</button>' +
        '  </div>' +
        '  <div id="v3SigSrBox_' + esc(s.id) + '" class="v3-draft-box" hidden>' +
        '    <b style="font-size:12.5px">🤝 向内部技术/报价/合规发起支持请求（支持一对多并行，转询盘自动承接）</b>' +
        '    <div class="v3-grid" style="margin-top:6px">' +
        '      <div class="v3-field"><label>支持类别</label><select data-ssr-type="' + esc(s.id) + '"><option value="tech_spec">技术参数核对</option><option value="quotation">报价核价</option><option value="cert_compliance">认证与合规</option><option value="sample">样品安排</option><option value="delivery">交期确认</option><option value="logistics">物流清关</option></select></div>' +
        '      <div class="v3-field"><label>请求标题 *</label><input type="text" data-ssr-title="' + esc(s.id) + '" placeholder="如：确认 DN150 API 600 证书与交期"></div>' +
        '      <div class="v3-field" style="grid-column:1/-1"><label>问题描述</label><input type="text" data-ssr-q="' + esc(s.id) + '" placeholder="写明需要同事确认的具体规格/目的地/证书问题"></div>' +
        (!isPartner ? '<div class="v3-field" style="grid-column:1/-1"><label>内部备注（仅内部可见，严禁外发）</label><input type="text" data-ssr-int="' + esc(s.id) + '" placeholder="选填：内部协同提醒"></div>' : '') +
        '    </div>' +
        '    <div class="v3-acts"><button type="button" class="pill primary" data-ssr-submit="' + esc(s.id) + '">✅ 提交支持请求</button></div>' +
        '  </div>' +
        '  <div id="v3DraftBox_' + esc(s.id) + '" class="v3-draft-box" hidden></div>' +
        '</div>'
      );
    }

    var html =
      // V31-05 / V31-06: Smart Paste Drawer Card (zero auto-selection, never hides sellers/irony, cancel writes 0 rows)
      '<div class="v3-card" id="v3SmartPasteCard">' +
      '  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' +
      '    <b>📋 批量粘贴评论解析入库（单次最多 25 条 · 勾选后才导入）</b>' +
      '    <span class="v3-badge">原帖内容与系统建议分开显示</span>' +
      '  </div>' +
      '  <div class="v3-grid" style="margin-top:8px">' +
      '    <div class="v3-field"><label>粘贴来源平台</label><select id="v3PastePlat"><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="linkedin">LinkedIn</option><option value="youtube">YouTube</option><option value="other">其他</option></select></div>' +
      '    <div class="v3-field"><label>关联关注主页（选填）</label><select id="v3PasteWatchlist">' + wlOpts + '</select></div>' +
      '    <div class="v3-field"><label>关联找客任务（选填）</label><select id="v3PasteTask">' + taskOpts + '</select></div>' +
      '    <div class="v3-field"><label>原帖链接（选填）</label><input id="v3PasteUrl" placeholder="https://www.facebook.com/..."></div>' +
      '    <div class="v3-field" style="grid-column:1/-1"><label for="v3PasteRaw">粘贴多条评论或求购内容（空行或 --- 分隔；支持中/英/西/阿/葡/俄/法；单条超 2000 字自动截断提示）</label><textarea id="v3PasteRaw" aria-describedby="v3PasteErrMsg" placeholder="例如：\n@ahmed_epc: Looking for 500 pcs DN100 gate valves for Dubai water project, whatsapp +971501234567\n\n@factory_cn: We supply direct from China factory, DM us for wholesale catalog"></textarea><div id="v3PasteErrMsg" role="alert" aria-live="polite" hidden style="color:var(--red);font-size:12px;margin-top:4px"></div></div>' +
      '  </div>' +
      '  <div class="v3-acts">' +
      '    <button type="button" class="pill primary" id="v3BtnParsePaste">🔍 解析粘贴内容（先预览）</button>' +
      '    <button type="button" class="pill" id="v3BtnCancelPaste">清空</button>' +
      '  </div>' +
      '  <div id="v3PastePreviewBox" hidden style="margin-top:10px"></div>' +
      '  <div id="v3BatchResultBox" hidden style="margin-top:10px"></div>' +
      '</div>' +
      '<div class="v3-card">' +
      '  <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">' +
      '    <b>手工登记单条社媒线索</b>' +
      '    <span class="v3-badge ' + (hasDraft ? "warn" : "") + '">' + (hasDraft ? "已恢复上次未提交草稿" : "草稿自动按账号分开保存") + '</span>' +
      '  </div>' +
      '  <div class="v3-grid" style="margin-top:8px">' +
      '    <div class="v3-field"><label>来源平台</label><select id="v3SigPlat"><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="linkedin">LinkedIn</option><option value="youtube">YouTube</option><option value="website">官网</option></select></div>' +
      '    <div class="v3-field"><label>找客方式</label><select id="v3SigMode"><option value="manual_discovery">主动人工发现</option><option value="owned_account_inquiry">自有账号咨询</option><option value="owned_ad_form">自有广告表单</option></select></div>' +
      '    <div class="v3-field"><label>关联找客任务（选填）</label><select id="v3SigTask">' + taskOpts + '</select></div>' +
      '    <div class="v3-field"><label>线索类型</label><select id="v3SigTier"><option value="potential_demand">潜在采购讨论</option><option value="verified_opportunity">明确采购机会</option><option value="direct_inquiry">直接询盘</option><option value="market_event">市场/工程动态</option></select></div>' +
      '    <div class="v3-field"><label>国家（选填，未知留空）</label><input id="v3SigCountry" value="' + esc(savedDraft.country_en || "") + '" placeholder="如：UAE / Vietnam / 留空"></div>' +
      '    <div class="v3-field"><label>产品方向（选填，不限品类）</label><input id="v3SigProd" value="' + esc(savedDraft.product_line || "") + '" placeholder="如：PE管道 / 阀门 / 电缆 / 其他"></div>' +
      '    <div class="v3-field"><label>买家角色</label><select id="v3SigRole"><option value="unknown">待核实</option><option value="epc">EPC（工程总包）</option><option value="importer">进口商</option><option value="distributor">经销商</option><option value="owner">业主</option><option value="subcontractor">分包商</option><option value="buyer">采购方</option></select></div>' +
      '    <div class="v3-field"><label>原帖链接（选填）</label><input id="v3SigUrl" value="' + esc(savedDraft.source_url || "") + '" placeholder="粘贴原帖网址或帖子编号"></div>' +
      '    <div class="v3-field" style="grid-column:1/-1"><label>需求摘要与证据 *</label><textarea id="v3SigSummary" placeholder="简述买方采购需求、规格与背景">' + esc(savedDraft.demand_summary || "") + '</textarea></div>' +
      '  </div>' +
      '  <div class="v3-acts"><button type="button" class="pill primary" id="v3BtnCreateSig">＋ 登记线索</button><button type="button" class="pill" id="v3BtnClearSigDraft">清空草稿</button></div>' +
      '</div>' +
      '<div class="v3-filter-bar">' +
      '  <b style="font-size:12px">筛选：</b>' +
      '  <select id="v3FltPlat"><option value="">全部平台</option><option value="facebook">Facebook</option><option value="instagram">Instagram</option><option value="linkedin">LinkedIn</option><option value="youtube">YouTube</option><option value="website">官网</option><option value="worldbank">世行招标</option><option value="gdacs">灾害预警</option><option value="news">行业新闻</option></select>' +
      '  <select id="v3FltAudit"><option value="">全部审核状态</option><option value="pending_verify">待核实</option><option value="verified_valid">已核实有效</option><option value="seller_ad">同行广告</option><option value="expired">已过期</option><option value="duplicate">重复</option><option value="irrelevant">无关</option></select>' +
      '  <select id="v3FltContact"><option value="">全部联系结果</option><option value="to_contact">待联系</option><option value="manual_sent">已人工发送</option><option value="active_dialogue">有有效回复</option><option value="need_specs">待补规格</option><option value="converted_inquiry">已转询盘</option><option value="opted_out">已拒绝联系</option></select>' +
      '  <span id="v3SigTotalLabel" style="font-size:12px;color:var(--muted);margin-left:auto">已加载 ' + signals.length + ' / 共 ' + Number(sigPagination.total || signals.length) + ' 条</span>' +
      '</div>' +
      '<div id="v3SignalsListWrap">' + signals.map(renderSignalCardHtml).join("") + '</div>' +
      (sigPagination.has_more && sigPagination.next_cursor
        ? '<div class="v3-acts" style="justify-content:center;margin-top:10px"><button type="button" class="pill" id="v3BtnLoadMoreSigs">📄 加载更多</button></div>'
        : '');
    body.innerHTML = html;

    // Wire inline support request quick-create buttons on signals (V21-P06)
    function bindSignalSupportButtons(scopeEl) {
      scopeEl.querySelectorAll("[data-sig-sr-toggle]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var el = scopeEl.querySelector("#v3SigSrBox_" + btn.getAttribute("data-sig-sr-toggle"));
          if (el) el.hidden = !el.hidden;
        });
      });
      scopeEl.querySelectorAll("[data-ssr-submit]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var sid = btn.getAttribute("data-ssr-submit");
          var srType = (scopeEl.querySelector('[data-ssr-type="' + sid + '"]') || {}).value || "tech_spec";
          var title = ((scopeEl.querySelector('[data-ssr-title="' + sid + '"]') || {}).value || "").trim();
          var q = ((scopeEl.querySelector('[data-ssr-q="' + sid + '"]') || {}).value || "").trim();
          var intr = ((scopeEl.querySelector('[data-ssr-int="' + sid + '"]') || {}).value || "").trim();
          if (title.length < 2) { toast("请填写支持请求标题（至少 2 字）"); return; }
          var r = await global.FG_V3.createSupportRequest({
            signal_id: sid,
            request_type: srType,
            title: title,
            question: q,
            internal_note: intr,
          });
          toast(r.ok ? "支持请求已发起（可在「今日待办」协同答复）" : ("发起失败：" + (r.error || r.code)));
          if (r.ok) {
            var box = scopeEl.querySelector("#v3SigSrBox_" + sid);
            if (box) box.hidden = true;
          }
        });
      });
    }
    bindSignalSupportButtons(body);

    // Wire insert-bounded cursor Load More (V21-N02)
    var btnLoadMore = body.querySelector("#v3BtnLoadMoreSigs");
    if (btnLoadMore) {
      var curCursor = sigPagination.next_cursor;
      var curAsOf = sigPagination.as_of;
      var loadedCount = signals.length;
      btnLoadMore.addEventListener("click", async function () {
        if (!curCursor || btnLoadMore.disabled) return;
        btnLoadMore.disabled = true;
        try {
          var nextParts = [];
          if (sigFilters.platform) nextParts.push("platform=" + encodeURIComponent(sigFilters.platform));
          if (sigFilters.audit_status) nextParts.push("audit_status=" + encodeURIComponent(sigFilters.audit_status));
          if (sigFilters.contact_result) nextParts.push("contact_result=" + encodeURIComponent(sigFilters.contact_result));
          nextParts.push("limit=" + pageLimit);
          if (curAsOf) nextParts.push("as_of=" + encodeURIComponent(curAsOf));
          nextParts.push("cursor=" + encodeURIComponent(curCursor));
          var moreRes = await global.FG_V3.listSignals(nextParts.join("&"));
          if (moreRes.staleContext || epoch !== global.FG_V3.getContextEpoch()) return;
          if (!moreRes.ok) { toast("加载更多失败：" + (moreRes.error || moreRes.code)); return; }
          var moreRows = moreRes.signals || [];
          var wrap = body.querySelector("#v3SignalsListWrap");
          if (wrap && moreRows.length) {
            var frag = document.createElement("div");
            frag.innerHTML = moreRows.map(renderSignalCardHtml).join("");
            bindSignalSupportButtons(frag);
            while (frag.firstChild) wrap.appendChild(frag.firstChild);
            loadedCount += moreRows.length;
            var lbl = body.querySelector("#v3SigTotalLabel");
            if (lbl) lbl.textContent = "已加载 " + loadedCount + " / 共 " + Number((moreRes.pagination && moreRes.pagination.total) || loadedCount) + " 条";
          }
          curCursor = moreRes.pagination && moreRes.pagination.has_more ? moreRes.pagination.next_cursor : null;
          if (!curCursor) btnLoadMore.remove();
        } finally {
          if (btnLoadMore) btnLoadMore.disabled = false;
        }
      });
    }

    // Wire Smart Paste Drawer (V31-05 / V31-06 / T04 / R21)
    (function wireSmartPaste() {
      var btnParse = body.querySelector("#v3BtnParsePaste");
      var btnCancel = body.querySelector("#v3BtnCancelPaste");
      var prevBox = body.querySelector("#v3PastePreviewBox");
      var resBox = body.querySelector("#v3BatchResultBox");
      var errEl = body.querySelector("#v3PasteErrMsg");
      var pasteInput = body.querySelector("#v3PasteRaw");
      var parsedState = { candidates: [], platform: "facebook", parseNonce: "" };
      if (!btnParse || !prevBox) return;

      function setPasteErr(msg) {
        if (!errEl) return;
        if (msg) {
          errEl.textContent = msg;
          errEl.hidden = false;
          if (pasteInput) {
            pasteInput.setAttribute("aria-invalid", "true");
            pasteInput.focus();
          }
        } else {
          errEl.textContent = "";
          errEl.hidden = true;
          if (pasteInput) pasteInput.removeAttribute("aria-invalid");
        }
      }

      function clearPasteUi() {
        parsedState = { candidates: [], platform: "facebook", parseNonce: "" };
        if (pasteInput) pasteInput.value = "";
        setPasteErr("");
        prevBox.innerHTML = "";
        prevBox.hidden = true;
        if (resBox) { resBox.innerHTML = ""; resBox.hidden = true; }
      }

      if (btnCancel) {
        btnCancel.addEventListener("click", function () {
          clearPasteUi();
          toast("已取消并清空粘贴预览（未写入任何记录）");
        });
      }

      btnParse.addEventListener("click", async function () {
        if (btnParse.disabled) return;
        var rawText = (pasteInput || {}).value || "";
        var plat = (body.querySelector("#v3PastePlat") || {}).value || "facebook";
        var defUrl = ((body.querySelector("#v3PasteUrl") || {}).value || "").trim();
        if (!rawText.trim()) {
          setPasteErr("请先粘贴至少 1 条评论或需求文本再解析");
          toast("请先粘贴评论文本");
          return;
        }
        setPasteErr("");
        btnParse.disabled = true;
        try {
          var r = await global.FG_V3.parsePasteSignals({ raw_text: rawText, source_platform: plat, default_source_url: defUrl });
          if (r.staleContext || epoch !== global.FG_V3.getContextEpoch()) return;
          if (!r.ok) {
            setPasteErr(r.error || r.code || "解析失败");
            toast("解析失败：" + (r.error || r.code));
            return;
          }
          parsedState = {
            candidates: r.candidates || [],
            platform: r.source_platform || plat,
            parseNonce: "imp_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8),
          };
          var pHtml =
            '<div style="font-size:12px;color:var(--muted);margin-bottom:8px">' +
            '  已解析 <b>' + parsedState.candidates.length + '</b> 条候选（共检出 ' + Number(r.totalDetected || 0) + ' 段' + (r.truncated ? '，已按单批上限 25 条截断' : '') + '）。<b>所有条目默认未勾选</b>，请人工复核后逐条勾选导入；疑似同行广告与反讽吐槽保留展示不自动隐藏。' +
            (r.hasOversizedBlocks ? ' <b style="color:var(--red)">⚠️ 检测到超长文本（&gt;2000字），已诚实截断前2000字供预览，请人工核对原帖。</b>' : '') +
            '</div>';
          parsedState.candidates.forEach(function (c, idx) {
            var inf = c.inferred || {};
            var obs = c.observed || {};
            var adv = c.advisory || {};
            var intentCls =
              inf.intent_classification === "high_specificity_buyer_inquiry" ? "ok"
              : (inf.intent_classification === "suspected_seller_ad" || inf.intent_classification === "suspected_irony_or_noise" ? "warn" : "");
            pHtml +=
              '<div class="v3-draft-box" data-paste-row="' + idx + '" style="margin-bottom:8px;border-style:solid;border-color:var(--line)">' +
              '  <div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap">' +
              '    <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:700;font-size:12.5px">' +
              '      <input type="checkbox" class="v3-paste-chk" data-paste-idx="' + idx + '" style="width:18px;height:18px">' +
              '      <span>勾选导入 #' + (idx + 1) + '</span>' +
              '    </label>' +
              '    <span class="v3-badge ' + intentCls + '">' + esc(lbl(inf.intent_classification, "待人工判断")) + '</span>' +
              '    <span class="v3-badge">语种：' + esc(inf.language || "未知") + '</span>' +
              (obs.exceeds_limit ? '<span class="v3-badge warn">⚠️ 超长已截断 (' + Number(obs.original_char_length || 0) + '字→2000字)</span>' : '') +
              (adv.possibleDuplicateInOrg ? '<span class="v3-badge warn">⚠️ 本空间疑似重复</span>' : '') +
              (adv.possibleOptOutBlocked ? '<span class="v3-badge err">⛔ 命中拒收名单</span>' : '') +
              '  </div>' +
              '  <div style="margin-top:6px;padding:6px 8px;border-radius:8px;background:var(--surface);border:1px solid var(--line);font-size:12.5px">' +
              '    <b>[原帖内容]</b> ' + (obs.raw_author_hint ? ('<code>' + esc(obs.raw_author_hint) + '</code>：') : '') + esc(obs.observed_text || "") +
              (obs.extracted_specs && obs.extracted_specs.length ? ('<div style="font-size:11.5px;color:var(--muted);margin-top:3px">提取到的规格词：' + esc(obs.extracted_specs.join(", ")) + '</div>') : '') +
              '  </div>' +
              '  <div style="font-size:11.5px;color:var(--muted);margin-top:5px"><b>[系统初步判断 · 需人工确认]</b> ' + esc((inf.explainable_reasons || []).join("；")) + '</div>' +
              '  <div class="v3-grid-3" style="margin-top:6px">' +
              '    <div class="v3-field"><label>国家（无显式线索留空）</label><input type="text" data-p-country="' + idx + '" value="' + esc(inf.country_en || "") + '"></div>' +
              '    <div class="v3-field"><label>产品方向</label><input type="text" data-p-prod="' + idx + '" value="' + esc(inf.product_line || "") + '"></div>' +
              '    <div class="v3-field"><label>联系方式（如邮箱/手机/@账号）</label><input type="text" data-p-contact="' + idx + '" value="' + esc(inf.suggested_contact_channel || "") + '"></div>' +
              '  </div>' +
              '</div>';
          });
          pHtml +=
            '<div class="v3-acts">' +
            '  <button type="button" class="pill primary" id="v3BtnBatchImport">📥 仅导入已勾选项（进入待核实）</button>' +
            '  <button type="button" class="pill" id="v3BtnClosePreview">取消预览（不保存）</button>' +
            '</div>';
          prevBox.innerHTML = pHtml;
          prevBox.hidden = false;
          if (resBox) resBox.hidden = true;

          var btnClosePrev = prevBox.querySelector("#v3BtnClosePreview");
          if (btnClosePrev) btnClosePrev.addEventListener("click", function () {
            prevBox.innerHTML = "";
            prevBox.hidden = true;
            toast("已放弃预览，未写入任何记录");
          });

          var btnImport = prevBox.querySelector("#v3BtnBatchImport");
          if (btnImport) {
            btnImport.addEventListener("click", async function () {
              if (btnImport.disabled) return;
              var checkedBoxes = Array.prototype.slice.call(prevBox.querySelectorAll(".v3-paste-chk:checked"));
              if (!checkedBoxes.length) { toast("请至少人工勾选 1 条候选再导入"); return; }
              var selectedItems = checkedBoxes.map(function (cb) {
                var idx = Number(cb.getAttribute("data-paste-idx"));
                var c = parsedState.candidates[idx] || {};
                var obs = c.observed || {};
                var inf = c.inferred || {};
                return {
                  source_platform: parsedState.platform,
                  acquisition_mode: "manual_discovery",
                  signal_tier: inf.suggested_signal_tier || "potential_demand",
                  observed_text: obs.observed_text || "",
                  demand_summary: obs.observed_text || "",
                  source_url: inf.suggested_source_url || defUrl,
                  language: inf.language || "",
                  country_en: ((prevBox.querySelector('[data-p-country="' + idx + '"]') || {}).value || "").trim(),
                  product_line: ((prevBox.querySelector('[data-p-prod="' + idx + '"]') || {}).value || "").trim(),
                  buyer_role: inf.buyer_role || "unknown",
                  contact_name: obs.raw_author_hint || "",
                  contact_channel: ((prevBox.querySelector('[data-p-contact="' + idx + '"]') || {}).value || "").trim(),
                  inferred: inf,
                };
              });
              btnImport.disabled = true;
              try {
                var impRes = await global.FG_V3.batchImportSignals(
                  {
                    source_platform: parsedState.platform,
                    watchlist_id: (body.querySelector("#v3PasteWatchlist") || {}).value || "",
                    task_id: (body.querySelector("#v3PasteTask") || {}).value || "",
                    items: selectedItems,
                  },
                  parsedState.parseNonce + "_" + checkedBoxes.map(function (cb) { return cb.getAttribute("data-paste-idx"); }).join("-")
                );
                if (impRes.staleContext || epoch !== global.FG_V3.getContextEpoch()) return;
                if (!impRes.ok) { toast("批量导入失败：" + (impRes.error || impRes.code)); return; }
                var cnt = impRes.counts || {};
                toast("批量导入完成：入库 " + (cnt.inserted || 0) + " 条 · 重复 " + (cnt.duplicate || 0) + " · 退订拦截 " + (cnt.blocked_opt_out || 0) + " · 无效 " + (cnt.invalid || 0));
                if (resBox) {
                  resBox.innerHTML =
                    '<div class="v2-guard-bar lv-green" style="font-size:12px">' +
                    '  <b>导入结果：</b>成功入库 ' + Number(cnt.inserted || 0) + ' 条（全部进入待核实，需人工确认后再派单）｜ 重复跳过 ' + Number(cnt.duplicate || 0) + ' ｜ 拒收拦截 ' + Number(cnt.blocked_opt_out || 0) + ' ｜ 无效 ' + Number(cnt.invalid || 0) + ' ｜ 同联系人新需求提示 ' + Number(cnt.collision_hints || 0) +
                    '</div>';
                  resBox.hidden = false;
                }
                if (Number(cnt.inserted || 0) > 0) {
                  setTimeout(function () { renderCurrentTab(); }, 300);
                }
              } finally {
                btnImport.disabled = false;
              }
            });
          }
        } finally {
          btnParse.disabled = false;
        }
      });
    })();

    // Bind filter values & listeners
    var fPlat = body.querySelector("#v3FltPlat");
    var fAud = body.querySelector("#v3FltAudit");
    var fCon = body.querySelector("#v3FltContact");
    if (fPlat) { fPlat.value = sigFilters.platform; fPlat.addEventListener("change", function () { sigFilters.platform = fPlat.value; renderCurrentTab(); }); }
    if (fAud) { fAud.value = sigFilters.audit_status; fAud.addEventListener("change", function () { sigFilters.audit_status = fAud.value; renderCurrentTab(); }); }
    if (fCon) { fCon.value = sigFilters.contact_result; fCon.addEventListener("change", function () { sigFilters.contact_result = fCon.value; renderCurrentTab(); }); }

    function persistDraft() {
      global.FG_V3.saveScopedDraft("signal", {
        country_en: body.querySelector("#v3SigCountry").value,
        product_line: body.querySelector("#v3SigProd").value,
        source_url: body.querySelector("#v3SigUrl").value,
        demand_summary: body.querySelector("#v3SigSummary").value,
      });
    }
    ["#v3SigCountry", "#v3SigProd", "#v3SigUrl", "#v3SigSummary"].forEach(function (sel) {
      var el = body.querySelector(sel);
      if (el) el.addEventListener("input", persistDraft);
    });

    body.querySelector("#v3BtnClearSigDraft").addEventListener("click", function () {
      global.FG_V3.clearScopedDraft("signal");
      renderCurrentTab();
    });

    body.querySelector("#v3BtnCreateSig").addEventListener("click", async function () {
      var r = await global.FG_V3.createSignal({
        task_id: body.querySelector("#v3SigTask").value,
        source_platform: body.querySelector("#v3SigPlat").value,
        acquisition_mode: body.querySelector("#v3SigMode").value,
        signal_tier: body.querySelector("#v3SigTier").value,
        country_en: body.querySelector("#v3SigCountry").value.trim(),
        product_line: body.querySelector("#v3SigProd").value.trim(),
        buyer_role: body.querySelector("#v3SigRole").value,
        source_url: body.querySelector("#v3SigUrl").value.trim(),
        demand_summary: body.querySelector("#v3SigSummary").value.trim(),
      });
      if (r.ok) {
        global.FG_V3.clearScopedDraft("signal");
        toast("候选信号已登记（已生成可解释判断与缺失项清单）");
        renderCurrentTab();
      } else {
        toast("登记失败（隔离草稿已保留）：" + (r.error || r.code));
      }
    });

    body.querySelectorAll("[data-audit-act]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var parts = b.getAttribute("data-audit-act").split("|");
        var r = await global.FG_V3.auditSignal(b.getAttribute("data-sid"), {
          audit_status: parts[0],
          promote_to: parts[1] || "",
          audit_reason: "人工核实:" + parts[0],
        });
        toast(r.ok ? (r.duplicateDispatchPrevented ? "已核实（同需求已存在有效派单，未重复派发）" : "审核状态已更新") : ("失败：" + (r.error || r.code)));
        renderCurrentTab();
      });
    });

    async function loadDraftIntoBox(sid, box, lang, style) {
      var r = await global.FG_V3.generateDraft(sid, { lang: lang || "en", channel_style: style || "direct_message_intro" });
      if (!r.ok) { toast("草稿生成失败：" + (r.error || r.code)); return; }
      var curLang = r.lang || lang || "en";
      var curStyle = r.channel_style || style || "direct_message_intro";
      var facts = Array.isArray(r.verifiedFactsIncluded) ? r.verifiedFactsIncluded : [];
      box.innerHTML =
        '<div style="font-size:12px;margin-bottom:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
        (r.optOutBlocked
          ? '<b style="color:var(--danger)">⛔ 退订/阻断预警：严禁主动联系该对象！</b>'
          : '<b>可编辑回复草稿</b> · ' +
            (r.approvedCatalogUsed
              ? '<span class="v3-badge ok">已引用核验直供目录事实' + (facts.length ? (' (' + esc(facts.join(" | ")) + ')') : '') + '</span>'
              : '<span class="v3-badge">未匹配直供目录 · 严格保守话术（0 编造认证/库存）</span>')) +
        (r.alreadyFollowedBy ? (' · <span class="v3-badge warn">已有跟进人：' + esc(r.alreadyFollowedBy) + '</span>') : "") +
        '</div>' +
        '<div class="v3-filter-bar" style="margin-bottom:6px">' +
        '  <select data-draft-lang="' + esc(sid) + '">' +
        '    <option value="en">English (EN)</option><option value="es">Español (ES)</option><option value="ar">العربية (AR)</option>' +
        '    <option value="pt">Português (PT)</option><option value="ru">Русский (RU)</option><option value="fr">Français (FR)</option><option value="zh">中文 (ZH)</option>' +
        '  </select>' +
        '  <select data-draft-style="' + esc(sid) + '">' +
        '    <option value="direct_message_intro">首次私信打招呼</option>' +
        '    <option value="public_comment_hook">评论区公开回复</option>' +
        '    <option value="followup_72h">72 小时后温和跟进</option>' +
        '  </select>' +
        '  <button type="button" class="pill" data-regen-draft="' + esc(sid) + '">🔄 切换语种/风格重生成</button>' +
        '</div>' +
        '<textarea id="v3DraftTa_' + esc(sid) + '">' + esc(r.draftText) + '</textarea>' +
        '<div style="font-size:11.5px;color:var(--muted);margin-top:4px">' + esc(r.factGroundingNotice || "") + ' ｜ ' + esc(r.notice) + '</div>' +
        '<div class="v3-acts">' +
        '  <button type="button" class="pill" data-copy-draft="' + esc(sid) + '">📋 复制草稿（仅记辅助·不计触达）</button>' +
        '  <button type="button" class="pill primary" data-sent-after-draft="' + esc(sid) + '">📨 我已在原平台人工发出</button>' +
        '</div>';
      box.hidden = false;
      var lSel = box.querySelector('[data-draft-lang="' + sid + '"]');
      var sSel = box.querySelector('[data-draft-style="' + sid + '"]');
      if (lSel) lSel.value = curLang;
      if (sSel) sSel.value = curStyle;
      var regenBtn = box.querySelector('[data-regen-draft="' + sid + '"]');
      if (regenBtn) {
        regenBtn.addEventListener("click", function () {
          loadDraftIntoBox(sid, box, lSel ? lSel.value : "en", sSel ? sSel.value : "direct_message_intro");
        });
      }
      box.querySelector("[data-copy-draft]").addEventListener("click", async function () {
        var ta = box.querySelector("#v3DraftTa_" + sid);
        copyText(ta ? ta.value : r.draftText, "草稿已复制（仅记录复制次数，不计为已发给客户）");
        await global.FG_V3.logContactAction(sid, { action: "copied" });
      });
      box.querySelector("[data-sent-after-draft]").addEventListener("click", async function () {
        var sr = await global.FG_V3.logContactAction(sid, { action: "manual_sent" });
        toast(sr.ok ? "已登记人工实际发送" : ("拦截：" + (sr.error || sr.code)));
        renderCurrentTab();
      });
    }

    body.querySelectorAll("[data-gen-draft]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var sid = b.getAttribute("data-gen-draft");
        var defaultLang = b.getAttribute("data-sig-lang") || "en";
        var box = body.querySelector("#v3DraftBox_" + sid);
        if (!box) return;
        await loadDraftIntoBox(sid, box, defaultLang, "direct_message_intro");
      });
    });

    body.querySelectorAll("[data-sig-action]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var act = b.getAttribute("data-sig-action");
        var sid = b.getAttribute("data-sid");
        if (act === "opted_out" && !confirm("确认将该信号（及关联企业）标记为拒绝联系/退订？此状态受单调保护，后续联系将被硬拦截。")) return;
        var r = await global.FG_V3.logContactAction(sid, { action: act });
        toast(r.ok ? ("操作成功：" + act + (r.inquiry_no ? (" (" + r.inquiry_no + ")") : "")) : ("失败/拦截：" + (r.error || r.code)));
        renderCurrentTab();
      });
    });
  }

  // =========================================================================
  // TAB 4: Honest Source Comparison (ACQ10 / N02 / N03 / N04)
  // =========================================================================
  async function renderCompareTab(body, epoch) {
    var qs = [];
    if (cmpFilters.country) qs.push("country=" + encodeURIComponent(cmpFilters.country));
    if (cmpFilters.product_line) qs.push("product_line=" + encodeURIComponent(cmpFilters.product_line));
    if (cmpFilters.from) qs.push("from=" + encodeURIComponent(cmpFilters.from));
    if (cmpFilters.to) qs.push("to=" + encodeURIComponent(cmpFilters.to));
    var res = await global.FG_V3.getSourceComparison(qs.join("&"));
    if (res.staleContext || epoch !== global.FG_V3.getContextEpoch()) return;
    if (!res.ok) {
      body.innerHTML = '<div class="v2-guard-bar lv-red">' + esc(res.error || "无权查看来源比较") + '</div>';
      return;
    }

    var rows = res.groups || [];
    var futureRows = res.futureCandidates || [];
    var watchlistRows = res.watchlistBreakdown || [];
    var sharedTasks = res.sharedUnallocatedTasks || [];
    var legacyTasks = res.unallocatedLegacyCumulativeTasks || [];
    var win = res.observationWindow || null;
    var hasDateWin = Boolean(win && (win.from || win.to));

    var html =
      '<div class="v2-guard-bar lv-yellow" style="margin-bottom:10px" id="v3CmpHonestScope">' +
      '  <b>各渠道获客与询盘效果对比：</b>当前统计线索核实、人工发送、客户回复与报价进度（<b>成交额与分佣 ROI（投入产出比）统计将在后续版本开放</b>）；核实有效率 = 已核实有效 / 已完成核实；回复率 = 有效回复 / 人工实发（仅复制草稿不计入）；工时与费用按实际发生日期统计，不同币种分开展示。' +
      '</div>' +
      '<div class="v3-filter-bar">' +
      '  <input id="v3CmpCountry" value="' + esc(cmpFilters.country) + '" placeholder="按国家筛选（如 UAE）">' +
      '  <input id="v3CmpProd" value="' + esc(cmpFilters.product_line) + '" placeholder="按品类筛选（如 PE管道 / 阀门）">' +
      '  <input id="v3CmpFrom" type="date" value="' + esc(cmpFilters.from) + '" aria-label="起始日期">' +
      '  <input id="v3CmpTo" type="date" value="' + esc(cmpFilters.to) + '" aria-label="截止日期">' +
      '  <button type="button" class="pill primary" id="v3BtnRunCmp">刷新对比</button>' +
      '  <button type="button" class="pill" id="v3BtnCopyCmpMd">📋 复制本周汇总表</button>' +
      '</div>';

    if (hasDateWin) {
      html += '<div id="v3CmpWinBanner" style="font-size:12px;color:var(--muted);margin-bottom:8px">统计时间段（北京时间，按实际发生日期统计）：' +
        esc(win.from || "不限") + ' ~ ' + esc(win.to || "不限") + '</div>';
    }

    function formatCumRef(g) {
      if (!g || !g.cumulative_reference) return "";
      var cr = g.cumulative_reference;
      var ch = (Number(cr.hours_logged_tenths || 0) / 10).toFixed(1) + "h";
      var cs = (cr.spend_display && cr.spend_status !== "unknown_not_recorded") ? cr.spend_display : "未记录";
      return ch + " / " + cs;
    }

    function renderGroupTable(list, title) {
      if (!list.length) return '<div class="v3-card"><b>' + esc(title) + '</b><p class="muted" style="margin:6px 0 0">暂无样本数据。</p></div>';
      var t = '<div class="v3-card"><b>' + esc(title) + '</b><div class="v3-table-wrap" style="margin-top:8px"><table><thead><tr>' +
        '<th>平台 / 获客方式</th><th>已查候选</th><th>待核实</th><th>核实有效/已核实(率)</th><th>草稿/复制</th><th>人工实发</th><th>有效回复(率)</th><th>询盘/已报价</th><th>当期工时(h)</th><th>当期费用(按发生时间/分币种)</th>' +
        '</tr></thead><tbody>';
      list.forEach(function (g) {
        var vRate = g.verified_valid_rate_pct === null ? "—" : (g.verified_valid_rate_pct + "%");
        var rRate = g.reply_rate_pct === null ? "—" : (g.reply_rate_pct + "%");
        var hrs = g.hours_logged_tenths === null ? "未知" : (g.hours_logged_tenths / 10).toFixed(1);
        var spend = formatGroupSpend(g);
        var cumLine = hasDateWin && g.cumulative_reference ? ('<br><small class="muted">累计参考：' + esc(formatCumRef(g)) + '</small>') : "";
        t +=
          '<tr>' +
          '<td><b>' + esc(lbl(g.source_platform)) + '</b><br><small>' + esc(lbl(g.acquisition_mode)) +
          (g.zero_yield_task ? ' · <span class="v3-badge warn">零产出投入</span>' : '') +
          (g.small_sample_warning ? ' · ⚠️小样本(n&lt;20)' : '') + '</small></td>' +
          '<td>' + g.checked_candidates + '</td>' +
          '<td>' + g.pending_verify_count + '</td>' +
          '<td>' + g.verified_valid + '/' + g.verified_completed + ' (' + vRate + ')</td>' +
          '<td>' + g.drafts_generated + ' / ' + g.copies_count + '</td>' +
          '<td><b>' + g.manual_outreach_count + '</b></td>' +
          '<td>' + g.replied_count + ' (' + rRate + ')</td>' +
          '<td>' + g.inquiries_count + ' / ' + g.quoted_count + '</td>' +
          '<td>' + hrs + '</td>' +
          '<td>' + esc(spend) + cumLine + '</td>' +
          '</tr>';
      });
      t += '</tbody></table></div></div>';
      return t;
    }

    html += renderGroupTable(rows, "首轮三平台及官网来源对比（Facebook / Instagram / LinkedIn / Website）");
    if (futureRows.length) {
      html += renderGroupTable(futureRows, "后续候选平台单列（YouTube — 不计入首轮完成率）");
    }
    if (watchlistRows.length) {
      html +=
        '<div class="v3-card" id="v3WatchlistFunnelCard">' +
        '  <b>关注同行主页线索与询盘效果（成交与分佣统计后续开放）</b>' +
        '  <div class="v3-table-wrap" style="margin-top:8px"><table><thead><tr>' +
        '    <th>平台 / 同行观察对象</th><th>品类</th><th>已收候选</th><th>待核实</th><th>核实有效/已核实(率)</th><th>人工实发</th><th>有效回复(率)</th><th>询盘/已报价</th>' +
        '  </tr></thead><tbody>' +
        watchlistRows.map(function (w) {
          var vR = w.verified_valid_rate_pct === null ? "—" : (w.verified_valid_rate_pct + "%");
          var rR = w.reply_rate_pct === null ? "—" : (w.reply_rate_pct + "%");
          return '<tr>' +
            '<td><b>[' + esc(String(w.platform || "").toUpperCase()) + '] ' + esc(w.handle_or_name) + '</b>' + (w.small_sample_warning ? '<br><small>⚠️小样本(n&lt;20)</small>' : '') + '</td>' +
            '<td>' + esc(w.product_line || "—") + '</td>' +
            '<td>' + w.checked_candidates + '</td>' +
            '<td>' + w.pending_verify_count + '</td>' +
            '<td>' + w.verified_valid + '/' + w.verified_completed + ' (' + vR + ')</td>' +
            '<td><b>' + w.manual_outreach_count + '</b></td>' +
            '<td>' + w.replied_count + ' (' + rR + ')</td>' +
            '<td>' + w.inquiries_count + ' / ' + w.quoted_count + '</td>' +
            '</tr>';
        }).join("") +
        '  </tbody></table></div>' +
        '</div>';
    }
    if (sharedTasks.length) {
      html += '<div class="v3-card" id="v3SharedTasksCard"><b>跨国家/跨品类共享任务（暂未拆分到单国/单品类）</b>' +
        sharedTasks.map(function (stItem) {
          var pHrs = (Number(stItem.period_hours_tenths !== undefined ? stItem.period_hours_tenths : (stItem.hours_logged_tenths || 0)) / 10).toFixed(1);
          var pSpend = (stItem.spend_display && stItem.spend_status !== "unknown_not_recorded")
            ? stItem.spend_display
            : (stItem.spend && stItem.spend.formatted ? stItem.spend.formatted : "未记录");
          var cHrs = (Number(stItem.cumulative_hours_tenths || 0) / 10).toFixed(1);
          var cSpend = stItem.cumulative_spend_display || "未记录";
          return '<div style="font-size:12px;color:var(--muted);margin-top:4px">[' + esc(lbl(stItem.platform)) + '] ' + esc(stItem.title) +
            ' · <span class="v3-badge">' + esc(lbl(stItem.shared_reason || "shared_unallocated")) + '</span>' +
            ' · 当期 ' + pHrs + 'h / ' + esc(pSpend) +
            (hasDateWin ? ('（累计参考 ' + cHrs + 'h / ' + esc(cSpend) + '）') : '') + '</div>';
        }).join("") + '</div>';
    }
    if (legacyTasks.length) {
      html += '<div class="v3-card" id="v3LegacyUnallocCard"><b>历史无分期流水任务（未计入当期投入，仅作累计参考）</b>' +
        legacyTasks.map(function (lt) {
          return '<div style="font-size:12px;color:var(--muted);margin-top:4px">[' + esc(lt.platform.toUpperCase()) + '] ' + esc(lt.title) +
            ' · 历史累计参考 ' + (Number(lt.cumulative_hours_tenths || 0) / 10).toFixed(1) + 'h / ' + esc(lt.cumulative_spend_display || "未记录") + '</div>';
        }).join("") + '</div>';
    }
    body.innerHTML = html;

    function buildCompareMarkdown() {
      var lines = [];
      if (hasDateWin) {
        lines.push("统计时间段（北京时间，按实际发生日期统计）：" + (win.from || "不限") + " ~ " + (win.to || "不限"));
        lines.push("");
      }
      lines.push("| 平台 | 获客方式 | 候选 | 待核实 | 核实有效/已核实 | 人工实发 | 有效回复 | 询盘/报价 | 当期工时(h) | 当期费用(分币种) | 累计参考 |");
      lines.push("|---|---|---|---|---|---|---|---|---|---|---|");
      rows.forEach(function (g) {
        lines.push("| " + [
          g.source_platform,
          g.acquisition_mode,
          g.checked_candidates,
          g.pending_verify_count,
          g.verified_valid + "/" + g.verified_completed,
          g.manual_outreach_count,
          g.replied_count,
          g.inquiries_count + "/" + g.quoted_count,
          g.hours_logged_tenths === null ? "未知" : (g.hours_logged_tenths / 10).toFixed(1),
          formatGroupSpend(g),
          g.cumulative_reference ? formatCumRef(g) : "—",
        ].join(" | ") + " |");
      });
      if (sharedTasks.length) {
        lines.push("");
        lines.push("### 跨国家/跨品类共享未分摊任务");
        sharedTasks.forEach(function (stItem) {
          var pHrs = (Number(stItem.period_hours_tenths !== undefined ? stItem.period_hours_tenths : (stItem.hours_logged_tenths || 0)) / 10).toFixed(1);
          var pSpend = (stItem.spend_display && stItem.spend_status !== "unknown_not_recorded") ? stItem.spend_display : "未记录";
          lines.push("- [" + stItem.platform + "] " + stItem.title + "（" + (stItem.shared_reason || "shared_unallocated") + "）：当期 " + pHrs + "h / " + pSpend);
        });
      }
      return lines.join("\n");
    }

    global.__FG_V3_LAST_COMPARE_MD__ = buildCompareMarkdown();

    body.querySelector("#v3BtnRunCmp").addEventListener("click", function () {
      cmpFilters.country = body.querySelector("#v3CmpCountry").value.trim();
      cmpFilters.product_line = body.querySelector("#v3CmpProd").value.trim();
      cmpFilters.from = body.querySelector("#v3CmpFrom").value.trim();
      cmpFilters.to = body.querySelector("#v3CmpTo").value.trim();
      renderCurrentTab();
    });
    body.querySelector("#v3BtnCopyCmpMd").addEventListener("click", function () {
      var md = buildCompareMarkdown();
      global.__FG_V3_LAST_COMPARE_MD__ = md;
      copyText(md, "已复制同口径 Markdown 来源对比表");
    });
  }

  // =========================================================================
  // TAB 5: Lightweight Projects & Buyer Roles + 3-Tier Blind-Dedupe Deal Reg (UX03/UX05/REV07-08)
  // =========================================================================
  async function renderProjectsTab(body, epoch) {
    var st = global.FG_V3.getState();
    var isMgr = st.activeContext.role === "super_admin" || st.activeContext.role === "manager";
    var [pRes, dRes, cRes] = await Promise.all([
      global.FG_V3.listProjects(),
      global.FG_V3.listDealRegs(),
      global.FG_V3.listCompanies(),
    ]);
    if (pRes.staleContext || epoch !== global.FG_V3.getContextEpoch()) return;

    var projects = (pRes.ok && pRes.projects) || [];
    var regs = (dRes.ok && dRes.registrations) || [];
    var companies = (cRes.ok && cRes.companies) || [];
    var compOpts = '<option value="">选择当前空间企业…</option>' + companies.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.canonical_name) + ' (' + esc(c.country_en) + ')</option>';
    }).join("");

    var html =
      '<div class="v3-grid">' +
      '  <div class="v3-card">' +
      '    <b>提交客户与项目报备（自动查重防撞单）</b>' +
      '    <div class="v3-field" style="margin-top:6px"><label>报备类型</label><select id="v3RegTier"><option value="relationship_reg">关系报备</option><option value="demand_reg">需求报备</option><option value="project_reg">项目报备</option></select></div>' +
      '    <div class="v3-field" style="margin-top:6px"><label>客户企业名称 *</label><input id="v3RegCompany" placeholder="如：Gulf Water Contracting LLC"></div>' +
      '    <div class="v3-field" style="margin-top:6px"><label>国家 / 项目名（项目报备必填）</label><div class="v3-grid"><input id="v3RegCountry" placeholder="如：UAE"><input id="v3RegProj" placeholder="项目名称"></div></div>' +
      '    <div class="v3-field" style="margin-top:6px"><label>关系或需求证据</label><input id="v3RegEv" placeholder="简述采购沟通证据（仅主管查重用）"></div>' +
      '    <div class="v3-acts"><button type="button" class="pill primary" id="v3BtnSubmitReg">＋ 提交项目报备</button></div>' +
      '  </div>' +
      '  <div class="v3-card">' +
      '    <b>新建工程/采购项目</b>' +
      '    <div class="v3-field" style="margin-top:6px"><label>项目名称 *</label><input id="v3PrjTitle" placeholder="如：Desalination Plant Phase 2"></div>' +
      '    <div class="v3-field" style="margin-top:6px"><label>国家与产品方向</label><div class="v3-grid"><input id="v3PrjCountry" placeholder="如：Saudi Arabia"><input id="v3PrjProd" placeholder="如：阀门 / PE管道"></div></div>' +
      '    <div class="v3-field" style="margin-top:6px"><label>能否接单评估</label><select id="v3PrjReady"><option value="needs_confirmation">需技术/工厂确认</option><option value="direct_supply">可直接供货</option><option value="intelligence_only">暂仅参考线索</option></select></div>' +
      '    <div class="v3-acts"><button type="button" class="pill primary" id="v3BtnCreatePrj">＋ 创建项目</button></div>' +
      '  </div>' +
      '</div>';

    html += '<div class="v3-card"><b>报备记录与审批进度（' + regs.length + ' 条）</b>';
    if (!regs.length) html += '<p class="muted" style="margin:6px 0 0">暂无报备记录。</p>';
    regs.forEach(function (r) {
      html +=
        '<div style="border-top:1px solid var(--line);padding:8px 0;font-size:13px">' +
        '  <b>' + esc(r.reg_no) + '</b> · ' + esc(r.company_name) + ' <span class="v3-badge">' + esc(lbl(r.reg_tier)) + '</span> <span class="v3-badge ok">' + esc(lbl(r.status)) + ' / ' + esc(lbl(r.receipt_type)) + '</span>' +
        (r.protection_cert_no ? ('<br><small>保护确认号：<code>' + esc(r.protection_cert_no) + '</code></small>') : "") +
        (r.review_note ? ('<div style="font-size:12px;color:var(--muted)">主管反馈：' + esc(r.review_note) + '</div>') : "") +
        (Array.isArray(r.duplicateHints) && r.duplicateHints.length
          ? ('<div style="font-size:12px;color:var(--danger);margin-top:3px">⚠️ 主管可见查重提示：匹配已有企业 ' + esc(r.duplicateHints.map(function (h) { return h.canonical_name; }).join(", ")) + '</div>')
          : "") +
        (isMgr
          ? '<div class="v3-acts">' +
            '  <button type="button" class="pill primary" data-reg-rev="approve" data-rid="' + esc(r.id) + '">✅ 批准（按当前政策签发回执/保护单）</button>' +
            '  <button type="button" class="pill" data-reg-rev="need_more_info" data-rid="' + esc(r.id) + '">📝 要求补件</button>' +
            '  <button type="button" class="pill" data-reg-rev="disputed" data-rid="' + esc(r.id) + '">⚖️ 标为争议</button>' +
            '  <button type="button" class="pill" data-reg-rev="rejected" data-rid="' + esc(r.id) + '">❌ 驳回</button>' +
            '</div>'
          : "") +
        '</div>';
    });
    html += '</div>';

    html += '<div class="v3-card"><b>轻量项目与多企业采购角色（' + projects.length + ' 个）</b>';
    if (!projects.length) html += '<p class="muted" style="margin:6px 0 0">暂无项目，请在右上方新建。</p>';
    projects.forEach(function (p) {
      html +=
        '<div style="border-top:1px solid var(--line);padding:8px 0;font-size:13px">' +
        '  <b>' + esc(p.project_code) + ' · ' + esc(p.title) + '</b> <span class="v3-badge">' + esc(p.country_en || "-") + '</span> <span class="v3-badge warn">' + esc(lbl(p.fulfillment_readiness)) + '</span>' +
        '  <div style="font-size:12px;color:var(--muted);margin:4px 0">参与企业角色：' + esc((p.participants || []).map(function (x) { return (x.company_name || x.company_id) + "[" + lbl(x.buyer_role) + "]"; }).join(" · ") || "暂无") + '</div>' +
        '  <div class="v3-filter-bar" style="margin:6px 0 0;padding:6px 8px">' +
        '    <select data-pp-comp="' + esc(p.id) + '">' + compOpts + '</select>' +
        '    <select data-pp-role="' + esc(p.id) + '"><option value="epc">EPC总包</option><option value="owner">业主</option><option value="designer">设计方</option><option value="subcontractor">分包商</option><option value="importer">进口商</option><option value="distributor">经销商</option><option value="buyer">采购方</option><option value="unknown">未知待核实</option></select>' +
        '    <button type="button" class="pill" data-pp-add="' + esc(p.id) + '">＋ 绑定企业角色</button>' +
        '  </div>' +
        '</div>';
    });
    html += '</div>';

    body.innerHTML = html;

    body.querySelector("#v3BtnSubmitReg").addEventListener("click", async function () {
      var r = await global.FG_V3.submitDealReg({
        reg_tier: body.querySelector("#v3RegTier").value,
        company_name: body.querySelector("#v3RegCompany").value.trim(),
        country_en: body.querySelector("#v3RegCountry").value.trim(),
        project_title: body.querySelector("#v3RegProj").value.trim(),
        demand_evidence: body.querySelector("#v3RegEv").value.trim(),
      });
      toast(r.ok ? ("报备已提交，单号：" + r.registration.reg_no) : ("失败：" + (r.error || r.code)));
      if (r.ok) renderCurrentTab();
    });

    body.querySelector("#v3BtnCreatePrj").addEventListener("click", async function () {
      var r = await global.FG_V3.createProject({
        title: body.querySelector("#v3PrjTitle").value.trim(),
        country_en: body.querySelector("#v3PrjCountry").value.trim(),
        product_line: body.querySelector("#v3PrjProd").value.trim(),
        fulfillment_readiness: body.querySelector("#v3PrjReady").value,
      });
      toast(r.ok ? ("项目已创建：" + r.project.project_code) : ("创建失败：" + (r.error || r.code)));
      if (r.ok) renderCurrentTab();
    });

    body.querySelectorAll("[data-pp-add]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var pid = b.getAttribute("data-pp-add");
        var cid = body.querySelector('[data-pp-comp="' + pid + '"]').value;
        var role = body.querySelector('[data-pp-role="' + pid + '"]').value;
        if (!cid) { toast("请先选择一家当前空间的企业"); return; }
        var r = await global.FG_V3.addProjectParticipant(pid, { company_id: cid, buyer_role: role });
        toast(r.ok ? "已绑定项目参与企业角色" : ("绑定失败：" + (r.error || r.code)));
        if (r.ok) renderCurrentTab();
      });
    });

    body.querySelectorAll("[data-reg-rev]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var dec = b.getAttribute("data-reg-rev");
        var rid = b.getAttribute("data-rid");
        var note = prompt("请输入审核反馈说明（伙伴可见，请勿泄露他方客户明细）：", dec === "approve" ? "已核实提交事实" : "请补充具体项目/采购证据") || "";
        var r = await global.FG_V3.reviewDealReg(rid, { decision: dec, review_note: note });
        toast(r.ok ? ("审批完成：" + lbl(r.status) + "（" + lbl(r.receipt_type) + "）") : ("审批失败：" + (r.error || r.code)));
        renderCurrentTab();
      });
    });
  }

  // =========================================================================
  // TAB 6: Applications Review/Activation (REV09), Approved Catalog (NEW01), Support Grants (REV01)
  // =========================================================================
  async function renderAdminTab(body, epoch) {
    var st = global.FG_V3.getState();
    var isMainMgr = st.activeContext.org_type === "company_main" && (st.activeContext.role === "super_admin" || st.activeContext.role === "manager");
    var isTrialOwner = st.activeContext.org_type === "independent_trial" && st.activeContext.role === "independent_user";

    var html = "";

    if (isTrialOwner) {
      var gRes = await global.FG_V3.listSupportGrants();
      if (gRes.staleContext || epoch !== global.FG_V3.getContextEpoch()) return;
      var grants = (gRes.ok && gRes.grants) || [];
      html +=
        '<div class="v3-card">' +
        '  <b>临时协助查看授权（24 小时只读）</b>' +
        '  <p class="muted" style="margin:4px 0">默认情况下管理员与公司成员无法查看您的独立空间；如遇问题需协助排查，可临时开通 24 小时只读权限并随时撤销。</p>' +
        '  <div class="v3-acts"><button type="button" class="pill primary" id="v3BtnCreateGrant">🔑 开通 24 小时协助查看</button></div>' +
        '</div>';
      grants.forEach(function (g) {
        var active = !g.revoked_at && g.expires_at > new Date().toISOString();
        html +=
          '<div class="v3-card">' +
          '  <b>授权单 ' + esc(g.id) + '</b> <span class="v3-badge ' + (active ? "ok" : "") + '">' + (active ? "生效中 (只读)" : (g.revoked_at ? "已撤销" : "已过期")) + '</span>' +
          '  <div style="font-size:12px;color:var(--muted)">有效期至：' + esc(g.expires_at) + ' · 事由：' + esc(g.reason) + '</div>' +
          (active ? ('<div class="v3-acts"><button type="button" class="pill" data-revoke-grant="' + esc(g.id) + '">🔒 立即撤销授权</button></div>') : "") +
          '</div>';
      });
    }

    if (isMainMgr) {
      var [appRes, catRes] = await Promise.all([
        global.FG_V3.listApplications(),
        global.FG_V3.listCatalog(),
      ]);
      if (appRes.staleContext || epoch !== global.FG_V3.getContextEpoch()) return;
      var apps = (appRes.ok && appRes.applications) || [];
      var cats = (catRes.ok && catRes.categories) || [];

      html += '<div class="v3-card"><b>代理与合作入驻申请审核（共 ' + apps.length + ' 条）</b>';
      if (!apps.length) html += '<p class="muted" style="margin:6px 0 0">暂无待处理申请。</p>';
      apps.forEach(function (a) {
        html +=
          '<div style="border-top:1px solid var(--line);padding:8px 0;font-size:13px">' +
          '  <b>' + esc(a.application_no) + '</b> · ' + esc(a.applicant_name) + ' <span class="v3-badge">' + esc(lbl(a.app_type)) + (a.partner_mode ? (" / " + esc(lbl(a.partner_mode))) : "") + '</span> <span class="v3-badge ok">' + esc(lbl(a.status)) + '</span>' +
          '  <div style="font-size:12px;color:var(--muted)">联系：' + esc(a.contact_channel) + ' : ' + esc(a.contact_value) + ' · 地区/语言：' + esc(a.country_tz || "-") + ' / ' + esc(a.languages || "-") + '</div>' +
          '  <div class="v3-acts">' +
          (a.status !== "active" && a.status !== "approved"
            ? '<button type="button" class="pill" data-app-rev="approved" data-aid="' + esc(a.id) + '">✅ 初审通过</button>' +
              '<button type="button" class="pill" data-app-rev="need_more_info" data-aid="' + esc(a.id) + '">📝 需补资料</button>' +
              '<button type="button" class="pill" data-app-rev="rejected" data-aid="' + esc(a.id) + '">❌ 拒绝</button>'
            : "") +
          (a.status === "approved" || a.status === "training"
            ? '<button type="button" class="pill primary" data-app-act="' + esc(a.id) + '" data-atype="' + esc(a.app_type) + '">🚀 正式开通账号与空间</button>'
            : "") +
          '  </div>' +
          '</div>';
      });
      html += '</div>';

      html +=
        '<div class="v3-card">' +
        '  <b>核准产品目录与认证管理（过期或超范围证书自动拦截）</b>' +
        '  <div class="v3-grid" style="margin-top:8px">' +
        '    <div class="v3-field"><label>品类编号 *</label><input id="v3CatKey" placeholder="如：valves / pe_pipes / cables / steel_structures"></div>' +
        '    <div class="v3-field"><label>供货状态</label><select id="v3CatStatus"><option value="direct_supply">可直接供货</option><option value="needs_confirmation">需技术/工厂确认</option><option value="intelligence_only">暂仅参考线索</option></select></div>' +
        '    <div class="v3-field"><label>英文品名 *</label><input id="v3CatEn" placeholder="如：Industrial Gate & Ball Valves"></div>' +
        '    <div class="v3-field"><label>中文品名 *</label><input id="v3CatCn" placeholder="如：工业阀门系列"></div>' +
        '    <div class="v3-field"><label>展示证书名称（逗号分隔）</label><input id="v3CatCerts" placeholder="如：ISO 9001, API 600"></div>' +
        '    <div class="v3-field"><label>MOQ（起订量）/ 供货备注</label><input id="v3CatMoq" placeholder="如：按项目规格核定"></div>' +
        '    <div class="v3-field"><label>资料复核到期日</label><input id="v3CatFreshDue" type="date"></div>' +
        '    <div class="v3-field" style="grid-column:1/-1"><label>证书明细清单（每行一条：证书名 | 编号 | 发证机构 | 适用产品 | 有效期YYYY-MM-DD；留空不改原有记录）</label><textarea id="v3CatCertDetails" placeholder="API 600 | API-2026-001 | API | valves | 2028-12-31\nISO 9001 | ISO-9001-88 | TUV | valves/pe_pipes | 2027-06-30"></textarea></div>' +
        '  </div>' +
        '  <div class="v3-acts"><button type="button" class="pill primary" id="v3BtnSaveCat">💾 保存并发布产品目录</button></div>' +
        '  <div style="margin-top:10px">' +
        cats.map(function (c) {
          var todayStr = new Date().toISOString().slice(0, 10);
          var dets = Array.isArray(c.cert_details) ? c.cert_details : [];
          var detHtml = dets.length
            ? ('<div style="font-size:11.5px;color:var(--muted);margin-top:3px">证书有效期：' + dets.map(function (d) {
                var expired = !d.valid_until || d.valid_until < todayStr;
                return '<span class="v3-badge ' + (expired ? "err" : "ok") + '">' + esc(d.cert_name) + ' (' + esc(d.valid_until || "无到期日") + (expired ? '·过期拦截' : '') + ')</span>';
              }).join(" ") + '</div>')
            : '';
          var ffDue = (c.fact_freshness && c.fact_freshness.next_review_due_at) || "";
          return (
            '<div style="border-top:1px solid var(--line);padding:6px 0;font-size:12.5px">' +
            '  <b>' + esc(c.category_key) + '</b> (' + esc(c.title_cn) + ' / ' + esc(c.title_en) + ') · <span class="v3-badge">' + esc(lbl(c.supply_status)) + '</span> · 认证：' + esc((c.verified_certs || []).join(", ") || "无") +
            (ffDue ? (' · 复核到期日：<code>' + esc(ffDue) + '</code>') : '') +
            detHtml +
            '</div>'
          );
        }).join("") +
        '  </div>' +
        '</div>';
    }

    if (!isMainMgr && !isTrialOwner) {
      html = '<div class="v3-card"><b>权限提示</b><p class="muted" style="margin:4px 0">入驻审核与产品目录审批仅对公司主管/总负责人开放；独立空间排障授权仅对独立试用空间所有者开放。</p></div>';
    }

    body.innerHTML = html;

    var btnGrant = body.querySelector("#v3BtnCreateGrant");
    if (btnGrant) {
      btnGrant.addEventListener("click", async function () {
        var r = await global.FG_V3.createSupportGrant({ ttl_hours: 24, reason: "user_diagnostics_request" });
        toast(r.ok ? "已开通 24 小时协助查看权限" : ("失败：" + (r.error || r.code)));
        renderCurrentTab();
      });
    }
    body.querySelectorAll("[data-revoke-grant]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var r = await global.FG_V3.revokeSupportGrant(b.getAttribute("data-revoke-grant"));
        toast(r.ok ? "已立即撤销协助查看权限" : ("撤销失败：" + r.error));
        renderCurrentTab();
      });
    });
    body.querySelectorAll("[data-app-rev]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var stNext = b.getAttribute("data-app-rev");
        var note = prompt("审核备注（选填）：", "") || "";
        var r = await global.FG_V3.reviewApplication(b.getAttribute("data-aid"), { status: stNext, review_note: note });
        toast(r.ok ? ("申请状态已更新为：" + lbl(stNext)) : ("失败：" + (r.error || r.code)));
        renderCurrentTab();
      });
    });
    body.querySelectorAll("[data-app-act]").forEach(function (b) {
      b.addEventListener("click", async function () {
        var aid = b.getAttribute("data-app-act");
        var atype = b.getAttribute("data-atype");
        var loginId = prompt("请为新成员设定登录名（如 ptn_alex）：", "");
        if (!loginId) return;
        var payload = { login_id: loginId.trim() };
        if (atype === "partner") {
          payload.partner_approved_title = prompt("请输入经批准的对外伙伴称谓：", "Authorized Partner Contact") || "Authorized Partner Contact";
        }
        var r = await global.FG_V3.activateApplication(aid, payload);
        if (r.ok) {
          var summary = "激活成功！登录名：" + r.login_id + " | 组织：" + r.org_id + " | 角色：" + r.role + (r.initial_password_once ? (" | 初始密码(仅本次显示)：" + r.initial_password_once) : "") + (r.partner_ref_code ? (" | 推荐码：" + r.partner_ref_code) : "");
          copyText(summary, "账号已正式激活并复制凭证摘要");
          alert(summary);
          renderCurrentTab();
        } else {
          toast("激活失败：" + (r.error || r.code));
        }
      });
    });
    var btnSaveCat = body.querySelector("#v3BtnSaveCat");
    if (btnSaveCat) {
      btnSaveCat.addEventListener("click", async function () {
        var key = body.querySelector("#v3CatKey").value.trim();
        if (!key) { toast("请填写品类编号"); return; }
        var payload = {
          title_en: body.querySelector("#v3CatEn").value.trim() || key,
          title_cn: body.querySelector("#v3CatCn").value.trim() || key,
          supply_status: body.querySelector("#v3CatStatus").value,
          moq_note: body.querySelector("#v3CatMoq").value.trim(),
        };
        var rawPlainCerts = body.querySelector("#v3CatCerts").value.split(/[,，]/).map(function (x) { return x.trim(); }).filter(Boolean);
        if (rawPlainCerts.length) payload.verified_certs = rawPlainCerts;

        var rawDetLines = ((body.querySelector("#v3CatCertDetails") || {}).value || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
        if (rawDetLines.length) {
          payload.cert_details = rawDetLines.map(function (line) {
            var p = line.split("|").map(function (x) { return x.trim(); });
            return {
              cert_name: p[0] || "",
              cert_no: p[1] || "",
              issuer: p[2] || "",
              scope_products: (p[3] || "").split(/[\/,，]/).map(function (x) { return x.trim(); }).filter(Boolean),
              valid_until: p[4] || "",
              review_status: "approved",
            };
          }).filter(function (d) { return d.cert_name; });
        }
        var freshDue = ((body.querySelector("#v3CatFreshDue") || {}).value || "").trim();
        if (freshDue) {
          payload.fact_freshness = {
            certs_verified_at: new Date().toISOString().slice(0, 10),
            specs_verified_at: new Date().toISOString().slice(0, 10),
            next_review_due_at: freshDue,
          };
        }
        var r = await global.FG_V3.upsertCatalog(key, payload);
        toast(r.ok ? ("已审批发布目录：" + r.category_key + " v" + (r.version || r.catalog_version)) : ("保存失败：" + (r.error || r.code)));
        if (r.ok) renderCurrentTab();
      });
    }
  }

  function parseDeepLinkFromLocation() {
    var todoId = "";
    var orgId = "";
    var openRequested = false;
    try {
      var qs = new URLSearchParams(location.search || "");
      var qTodo = (qs.get("v3_todo") || "").trim();
      var qOrg = (qs.get("v3_org") || "").trim();
      if (qTodo) {
        todoId = qTodo;
        openRequested = true;
      }
      if (qOrg) orgId = qOrg;
    } catch (_) {}
    var h = String(location.hash || "");
    if (h === "#v3-hub") {
      openRequested = true;
    } else if (h.indexOf("#v3-todo=") === 0) {
      openRequested = true;
      var hVal = h.slice("#v3-todo=".length);
      try { hVal = decodeURIComponent(hVal); } catch (_) {}
      if (hVal) todoId = hVal.trim();
    }
    return { openRequested: openRequested, todoId: todoId, orgId: orgId };
  }

  async function openHub(tab, opts) {
    ensureModal();
    if (tab) activeTab = tab;
    if (opts && typeof opts === "object") {
      pendingDeepLink.todoId = String(opts.todoId || "").trim();
      pendingDeepLink.orgId = String(opts.orgId || "").trim();
      pendingDeepLink.unauthorizedOrg = false;
    }
    modalEl.hidden = false;
    modalEl.querySelectorAll("[data-v3tab]").forEach(function (b) {
      b.classList.toggle("primary", b.getAttribute("data-v3tab") === activeTab);
    });
    if (global.FG_V3) {
      await global.FG_V3.loadContexts();
      if (pendingDeepLink.orgId) {
        var st = global.FG_V3.getState();
        var matchCtx = (st.contexts || []).find(function (c) { return c.org_id === pendingDeepLink.orgId; });
        if (matchCtx) {
          global.FG_V3.switchContext(matchCtx);
          pendingDeepLink.unauthorizedOrg = false;
        } else {
          var grantMatch = (st.supportGrants || []).find(function (g) { return g.org_id === pendingDeepLink.orgId; });
          if (grantMatch) {
            global.FG_V3.switchContext({
              org_id: grantMatch.org_id,
              org_type: grantMatch.org_type,
              org_name: grantMatch.org_name + " (只读排障)",
              role: "support_readonly",
              membership_id: "support_grant",
            });
            pendingDeepLink.unauthorizedOrg = false;
          } else if (global.FG_CLOUD && global.FG_CLOUD.getState() && global.FG_CLOUD.getState().loggedIn) {
            pendingDeepLink.unauthorizedOrg = true;
          }
        }
      }
    }
    renderCurrentTab();
  }

  function closeHub() {
    if (modalEl) modalEl.hidden = true;
  }

  if (global.FG_V3 && typeof global.FG_V3.subscribe === "function") {
    global.FG_V3.subscribe(function (st) {
      if (!modalEl || modalEl.hidden) return;
      if (st.activeContext) pendingDeepLink.unauthorizedOrg = false;
      renderContextBar();
      if (!st.contexts.length && !st.activeContext) {
        var body = modalEl.querySelector("#v3Body");
        if (body) body.innerHTML = '<div class="v3-card"><b>会话已重置</b><p class="muted">请重新登录后选择工作空间。</p></div>';
      }
    });
  }

  function checkDeepLink() {
    var dl = parseDeepLinkFromLocation();
    if (dl.openRequested) {
      openHub("todos", { todoId: dl.todoId, orgId: dl.orgId });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    var btn = document.getElementById("btnOpenV3Hub");
    if (btn) btn.addEventListener("click", function () {
      pendingDeepLink = { todoId: "", orgId: "", unauthorizedOrg: false };
      openHub("todos");
    });
    checkDeepLink();
  });
  window.addEventListener("hashchange", checkDeepLink);

  global.FG_V3_UI = {
    openHub: openHub,
    closeHub: closeHub,
    setTab: setTab,
    renderCurrentTab: renderCurrentTab,
    checkDeepLink: checkDeepLink,
  };
})(typeof window !== "undefined" ? window : globalThis);
