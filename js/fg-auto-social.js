/* FriesGo Global V4.0 Phase 2 — Automated Social Media Harvest Pool, T1/T2/T3 Scheduler & Watchlist UI
 * Modular frontend companion for /api/social-harvest/* routes (renders inside Intel Warehouse modal tab or standalone).
 */
(function (w, d) {
  "use strict";

  var PLAT_LABELS = {
    youtube: "▶️ YouTube",
    tiktok: "🎵 TikTok",
    facebook: "📘 Facebook",
    instagram: "📸 Instagram",
    linkedin: "👔 LinkedIn",
    reddit: "🟠 Reddit",
  };

  var GRADE_LABELS = {
    A: "🔥 A级热询盘",
    B: "⚡ B级潜在",
    C: "🔇 C级噪音",
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getApiBase() {
    var base = (w.FG_CLOUD && typeof w.FG_CLOUD.getApiBase === "function" && w.FG_CLOUD.getApiBase()) || "";
    if (!base) {
      try {
        base = localStorage.getItem("friesgo_cloud_api_url_v1") || "";
      } catch (e) {}
    }
    return String(base || "https://friesgo-api.ntigravity-project.workers.dev").replace(/\/+$/, "");
  }

  function getAuthToken() {
    try {
      if (w.FG_CLOUD && typeof w.FG_CLOUD.getState === "function") {
        var st = w.FG_CLOUD.getState();
        if (st && st.session && st.session.token) return String(st.session.token);
      }
      var raw = localStorage.getItem("friesgo_cloud_session_v1");
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.token) return String(parsed.token);
      }
    } catch (e) {}
    return "";
  }

  async function apiCall(method, path, bodyObj) {
    var tok = getAuthToken();
    var headers = { Accept: "application/json" };
    if (tok) headers.Authorization = "Bearer " + tok;
    if (bodyObj !== undefined) headers["Content-Type"] = "application/json";
    var res = await fetch(getApiBase() + path, {
      method: method,
      headers: headers,
      body: bodyObj !== undefined ? JSON.stringify(bodyObj) : undefined,
    });
    var data = await res.json().catch(function () {
      return {};
    });
    return { ok: res.ok, status: res.status, data: data };
  }

  var REPLY_VARIANT_LABELS = {
    spec_expert: "🧪 参数切入型",
    factory_direct: "🧪 工厂直发价型",
    pain_switcher: "🧪 痛点替代型",
  };

  var state = {
    grade: "",
    platform: "",
    country: "",
    hasContact: false,
    includeNoise: false,
    q: "",
    showConfig: false,
    showEvolution: false,
    summary: null,
  };

  function formatRelativeAge(tsStr) {
    if (!tsStr) return "";
    var ms = Date.parse(tsStr);
    if (!Number.isFinite(ms)) return String(tsStr).slice(0, 10);
    var diffH = Math.max(0, Math.floor((Date.now() - ms) / 3600000));
    if (diffH < 1) return "🔥 刚刚";
    if (diffH < 24) return "🔥 " + diffH + "小时前";
    var diffD = Math.floor(diffH / 24);
    if (diffD <= 7) return "📅 " + diffD + "天前 (" + String(tsStr).slice(5, 10) + ")";
    return String(tsStr).slice(0, 10);
  }

  function renderLeadCard(ld) {
    var meta = {};
    try { meta = ld.raw_json ? JSON.parse(ld.raw_json) : {}; } catch (e) { meta = {}; }
    var rvKey = meta.replyVariant || "";
    var rvLang = ld.lang || "en";
    var gradeBg = ld.intent_grade === "A" ? "background:var(--orange);color:#fff" : "background:var(--surface2)";
    var waHtml = "";
    var rawPhone = ld.contact_whatsapp || ld.contact_phone || "";
    if (rawPhone && w.FG_I18N_CATALOG && typeof w.FG_I18N_CATALOG.buildWhatsAppDirectLink === "function") {
      var wi = w.FG_I18N_CATALOG.buildWhatsAppDirectLink(rawPhone, ld.country_en || ld.country_cn, {
        company: ld.author_name || "",
        product: ld.product_tags || ld.product_category || "industrial equipment",
        lang: ld.lang || undefined,
      });
      if (wi && wi.ok) {
        var msgUse = ld.suggested_reply || wi.msg;
        var waHref = "https://wa.me/" + wi.digits + "?text=" + encodeURIComponent(msgUse);
        waHtml =
          '<a class="pill good-btn" target="_blank" rel="noopener noreferrer" href="' + esc(waHref) + '" data-sh-wa-track="' + esc(rvKey) + '" data-sh-lang="' + esc(rvLang) + '" title="' +
          esc("母语直聊 WhatsApp（" + wi.formatted + (wi.autoAddedCc ? " · 已自动补国际区号" : "") + "）") +
          '" style="min-height:26px;padding:2px 10px;font-size:12px">💬 母语直聊 WhatsApp</a>';
      }
    }

    var claimBtn = ld.claimed_company_id
      ? '<span class="fta-tag" style="margin-left:0">✅ 已认领进公海</span>'
      : '<button type="button" class="pill primary" data-sh-claim="' + esc(ld.lead_uid) + '" style="min-height:26px;padding:2px 10px;font-size:12px">📥 一键认领进公海</button>';

    var fbHtml = ld.feedback_status === "valid"
      ? '<span class="meta-pill" style="padding:1px 7px;color:var(--good)">👍 已标记有效</span>'
      : (ld.feedback_status && ld.feedback_status.indexOf("noise_") === 0
          ? '<span class="meta-pill" style="padding:1px 7px;color:var(--muted)">🔇 已折叠噪音</span>'
          : '<button type="button" class="pill" data-sh-fb="' + esc(ld.lead_uid) + '" data-fb-val="valid" style="min-height:24px;padding:1px 8px;font-size:11.5px">👍 有效</button>' +
            '<button type="button" class="pill" data-sh-fb="' + esc(ld.lead_uid) + '" data-fb-val="noise_competitor" style="min-height:24px;padding:1px 8px;font-size:11.5px">👎 同行</button>' +
            '<button type="button" class="pill" data-sh-fb="' + esc(ld.lead_uid) + '" data-fb-val="noise_retail" style="min-height:24px;padding:1px 8px;font-size:11.5px">👎 零售</button>');

    var postTitleZh = meta.postTitleZh || "";
    var postDisplay = postTitleZh
      ? esc(postTitleZh) + (ld.post_title ? ' <span style="opacity:.7">(' + esc(ld.post_title.slice(0, 80)) + ")</span>" : "")
      : esc(ld.post_title || "");

    return (
      '<div class="radar-card" style="padding:11px">' +
      '  <div class="radar-card-head" style="margin-bottom:4px">' +
      '    <span class="action-tag" style="margin-left:0;' + gradeBg + '">' + esc(GRADE_LABELS[ld.intent_grade] || ld.intent_grade) + " (" + esc(ld.intent_score) + ")</span>" +
      '    <span class="fta-tag" style="margin-left:0">' + esc(PLAT_LABELS[ld.platform] || ld.platform) + "</span>" +
      '    <span class="meta-pill" style="padding:1px 7px">' + esc(ld.country_cn || ld.country_en) + " · " + esc(String(ld.lang || "en").toUpperCase()) + "</span>" +
      (ld.product_category === "valve_pipe" ? '<span class="meta-pill" style="padding:1px 7px;background:#fef3c7;color:#92400e">🔧 阀门/PE管道</span>' : "") +
      (meta.replyCount === 0 ? '<span class="action-tag" style="margin-left:0;background:var(--good);color:#fff">⚡ 原厂家未回复</span>' : "") +
      (meta.signalKind === "pain_point" ? '<span class="action-tag" style="margin-left:0;background:var(--danger);color:#fff">🎯 痛点撬墙角</span>' : "") +
      (meta.bioEnriched ? '<span class="meta-pill" style="padding:1px 7px;color:var(--good)">🔗 主页Bio已挖号</span>' : "") +
      (meta.websiteEnriched ? '<span class="meta-pill" style="padding:1px 7px;color:#5b21b6">🌐 官网已背调</span>' : "") +
      (meta.emailMxValid ? '<span class="meta-pill" style="padding:1px 7px;color:var(--good)">✅ MX验活</span>' : "") +
      (rvKey && REPLY_VARIANT_LABELS[rvKey] ? '<span class="meta-pill" style="padding:1px 7px">' + esc(REPLY_VARIANT_LABELS[rvKey]) + "</span>" : "") +
      (ld.watchlist_handle ? '<span class="meta-pill" style="padding:1px 7px">👁️ 竞品：' + esc(ld.watchlist_handle) + "</span>" : "") +
      '    <span class="src-ok">' + esc(formatRelativeAge(ld.published_at || ld.first_seen_at)) + "</span>" +
      "  </div>" +
      (postDisplay ? '<div style="font-size:12.5px;color:var(--brown);font-weight:700;margin-bottom:4px">📌 询问产品/视频：' + postDisplay + "</div>" : "") +
      '  <div style="font-weight:800;font-size:14px;margin-bottom:4px">' + esc(ld.comment_zh || ld.comment_text) + "</div>" +
      '  <div style="font-size:12px;color:var(--muted);margin-bottom:5px;word-break:break-word"><b>原评论（' + esc(ld.author_name || "买家") + '）：</b>' + esc(ld.comment_text) + "</div>" +
      '  <div style="font-size:12.5px;color:var(--ink);margin-bottom:6px">' +
      (rawPhone ? "<b>📱 WhatsApp/电话：</b>" + esc(rawPhone) + " ｜ " : "") +
      (ld.contact_email ? '<b>📧 邮箱：</b><a href="mailto:' + esc(ld.contact_email) + '">' + esc(ld.contact_email) + "</a> ｜ " : "") +
      (ld.contact_website ? '<b>🌐 官网：</b><a target="_blank" rel="noopener noreferrer" href="' + esc(ld.contact_website) + '">' + esc(ld.contact_website.slice(0, 40)) + "</a>" : "") +
      "  </div>" +
      (ld.suggested_reply
        ? '<div style="font-size:12px;padding:6px 8px;border-radius:8px;background:var(--surface2);margin-bottom:7px;word-break:break-word"><b>💬 推荐母语首句：</b>' +
          esc(ld.suggested_reply) +
          ' <button type="button" class="pill" data-sh-copy="' + esc(ld.suggested_reply) + '" data-sh-rv="' + esc(rvKey) + '" data-sh-lang="' + esc(rvLang) + '" style="min-height:22px;padding:1px 7px;font-size:11px;margin-left:6px">复制</button></div>'
        : "") +
      '  <div class="pills" style="gap:6px;flex-wrap:wrap">' +
      claimBtn +
      waHtml +
      (ld.post_url ? '<a class="pill" target="_blank" rel="noopener noreferrer" href="' + esc(ld.post_url) + '" style="min-height:26px;padding:2px 10px;font-size:12px">查看原帖</a>' : "") +
      fbHtml +
      "  </div>" +
      "</div>"
    );
  }

  async function renderConfigDrawer(hostEl, refreshAll) {
    hostEl.innerHTML = '<div style="padding:10px;color:var(--muted);font-size:12.5px">正在加载 T1/T2 国家调度与竞品监控名单…</div>';
    var [cfgRes, wlRes] = await Promise.all([apiCall("GET", "/api/social-harvest/config"), apiCall("GET", "/api/social-harvest/watchlists")]);
    if (!cfgRes.ok) {
      hostEl.innerHTML = '<div style="padding:10px;color:var(--danger);font-size:12.5px">加载配置失败：' + esc((cfgRes.data && cfgRes.data.error) || cfgRes.status) + "</div>";
      return;
    }
    var cfg = cfgRes.data.config || {};
    var budget = cfgRes.data.budget || {};
    var wls = (wlRes.ok && wlRes.data && wlRes.data.watchlists) || [];
    var t1Text = (cfg.t1Countries || []).join(", ");
    var plats = cfg.enabledPlatforms || ["youtube", "tiktok", "facebook", "instagram"];

    hostEl.innerHTML =
      '<div class="card" style="padding:12px;margin-bottom:10px;background:var(--surface2)">' +
      '  <div style="font-weight:800;font-size:13.5px;margin-bottom:8px">⚙️ 自动抓取调度 · 预算熔断 · 个人微信 PushPlus 推送设置</div>' +
      '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;margin-bottom:8px;font-size:12.5px">' +
      '    <label style="display:flex;align-items:center;gap:5px"><input type="checkbox" id="shCfgEnabled"' + (cfg.enabled ? " checked" : "") + "> 启用 6 小时全自动抓取</label>" +
      '    <label style="display:flex;align-items:center;gap:5px"><input type="checkbox" id="shCfgPush"' + (cfg.pushplusSTierEnabled ? " checked" : "") + "> 🔥 S级热线索实时推个人微信(PushPlus)</label>" +
      '    <label>月度 Apify 硬熔断 (USD): <input id="shCfgBudget" type="number" step="1" min="0" max="500" value="' + esc(cfg.monthlyApifyBudgetUsd) + '" style="width:70px;padding:3px 6px"></label>' +
      '    <label>单日评论上限: <input id="shCfgMaxC" type="number" step="50" min="20" max="5000" value="' + esc(cfg.dailyMaxComments) + '" style="width:74px;padding:3px 6px"></label>' +
      "  </div>" +
      '  <div style="font-size:12px;margin-bottom:8px"><b>启用平台：</b>' +
      ["youtube", "tiktok", "facebook", "instagram"]
        .map(function (pl) {
          return '<label style="margin-right:10px"><input type="checkbox" class="shCfgPlat" value="' + pl + '"' + (plats.indexOf(pl) >= 0 ? " checked" : "") + "> " + esc(PLAT_LABELS[pl]) + "</label>";
        })
        .join("") +
      "  </div>" +
      '  <div style="font-size:12px;margin-bottom:8px"><b>T1 每日高频抓取国家（当前 ' + (cfg.t1Countries || []).length + ' 国，英文逗号分隔）：</b>' +
      '    <textarea id="shCfgT1" rows="2" style="width:100%;margin-top:4px;padding:6px;border:1px solid var(--line);border-radius:6px;font-size:12px">' + esc(t1Text) + "</textarea>" +
      "  </div>" +
      '  <div class="pills" style="gap:8px;margin-bottom:10px">' +
      '    <button type="button" class="pill primary" id="btnShSaveCfg" style="min-height:28px;padding:3px 12px;font-size:12px">💾 保存调度与预算配置（仅管理员）</button>' +
      '    <span class="meta-pill">本月 Apify 已用：<b>$' + esc(Number(budget.monthApifySpendUsd || 0).toFixed(2)) + "</b> / $" + esc(cfg.monthlyApifyBudgetUsd) + "</span>" +
      "  </div>" +
      '  <hr style="border:none;border-top:1px solid var(--line);margin:10px 0">' +
      '  <div style="font-weight:800;font-size:13px;margin-bottom:6px">👁️ 竞品/同行自动监控主页清单（共 ' + wls.length + " 个）</div>" +
      '  <div class="pills" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' +
      '    <select id="shWlPlat" style="min-height:30px;padding:3px 8px;border:1px solid var(--line);border-radius:6px;font-size:12px">' +
      '      <option value="youtube">▶️ YouTube（免费）</option><option value="tiktok">🎵 TikTok</option><option value="facebook">📘 Facebook</option><option value="instagram">📸 Instagram</option>' +
      "    </select>" +
      '    <input id="shWlName" type="text" placeholder="竞品名称（如 XX Valve Factory）" style="min-width:140px;padding:5px 8px;border:1px solid var(--line);border-radius:6px;font-size:12px">' +
      '    <input id="shWlUrl" type="url" placeholder="粘贴主页/视频/帖子链接 https://..." style="flex:1;min-width:200px;padding:5px 8px;border:1px solid var(--line);border-radius:6px;font-size:12px">' +
      '    <button type="button" class="pill primary" id="btnShAddWl" style="min-height:30px;padding:3px 10px;font-size:12px">＋ 添加自动盯防</button>' +
      "  </div>" +
      '  <div id="shWlList" style="display:grid;gap:5px;font-size:12px">' +
      (wls.length
        ? wls
            .map(function (it) {
              return (
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 8px;border:1px solid var(--line);border-radius:6px;background:var(--surface)">' +
                '  <div style="min-width:0;overflow:hidden;text-overflow:ellipsis"><b>' + esc(PLAT_LABELS[it.platform] || it.platform) + "</b> · " + esc(it.handle_or_name) +
                '    <a target="_blank" rel="noopener noreferrer" href="' + esc(it.profile_url) + '" style="margin-left:6px;color:var(--muted)">' + esc(it.profile_url.slice(0, 48)) + "</a>" +
                "  </div>" +
                '  <button type="button" class="pill" data-sh-del-wl="' + esc(it.id) + '" style="min-height:24px;padding:1px 8px;font-size:11px">删除</button>' +
                "</div>"
              );
            })
            .join("")
        : '<div style="color:var(--muted)">暂未添加定向竞品主页（系统仍会按 23 国 T1 母语工业关键词自动发现 YouTube 热门视频评论区）。</div>') +
      "  </div>" +
      "</div>";

    var saveBtn = d.getElementById("btnShSaveCfg");
    if (saveBtn) {
      saveBtn.addEventListener("click", async function () {
        saveBtn.disabled = true;
        var t1Arr = String((d.getElementById("shCfgT1") || {}).value || "")
          .split(/[,，\n]/)
          .map(function (x) { return x.trim(); })
          .filter(Boolean);
        var selPlats = Array.prototype.slice.call(hostEl.querySelectorAll(".shCfgPlat:checked")).map(function (c) { return c.value; });
        var resp = await apiCall("PUT", "/api/social-harvest/config", {
          enabled: !!(d.getElementById("shCfgEnabled") || {}).checked,
          pushplusSTierEnabled: !!(d.getElementById("shCfgPush") || {}).checked,
          monthlyApifyBudgetUsd: Number((d.getElementById("shCfgBudget") || {}).value || 15),
          dailyMaxComments: parseInt((d.getElementById("shCfgMaxC") || {}).value || "600", 10),
          enabledPlatforms: selPlats,
          t1Countries: t1Arr,
        });
        saveBtn.disabled = false;
        if (w.showToast) {
          w.showToast(resp.ok ? "✅ 自动抓取配置与预算上限已保存" : ("保存失败：" + ((resp.data && resp.data.error) || resp.status)));
        }
        if (resp.ok) refreshAll();
      });
    }

    var addWlBtn = d.getElementById("btnShAddWl");
    if (addWlBtn) {
      addWlBtn.addEventListener("click", async function () {
        var plat = (d.getElementById("shWlPlat") || {}).value || "youtube";
        var nm = ((d.getElementById("shWlName") || {}).value || "").trim();
        var url = ((d.getElementById("shWlUrl") || {}).value || "").trim();
        if (!url) {
          if (w.showToast) w.showToast("请先粘贴竞品主页或视频/帖子链接");
          return;
        }
        addWlBtn.disabled = true;
        var resp = await apiCall("POST", "/api/social-harvest/watchlists", { platform: plat, handleOrName: nm, profileUrl: url, tier: "T1" });
        addWlBtn.disabled = false;
        if (w.showToast) {
          w.showToast(resp.ok ? "✅ 已加入自动盯防名单" : ("添加失败：" + ((resp.data && resp.data.error) || resp.status)));
        }
        if (resp.ok) renderConfigDrawer(hostEl, refreshAll);
      });
    }

    hostEl.querySelectorAll("button[data-sh-del-wl]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var wid = btn.getAttribute("data-sh-del-wl");
        btn.disabled = true;
        var resp = await apiCall("DELETE", "/api/social-harvest/watchlists/" + encodeURIComponent(wid));
        if (resp.ok) renderConfigDrawer(hostEl, refreshAll);
        else btn.disabled = false;
      });
    });
  }

  async function renderEvolutionDrawer(hostEl, refreshAll) {
    hostEl.innerHTML = '<div style="padding:10px;color:var(--muted);font-size:12.5px">正在加载 V5.0 AI 自进化控制台（Bandit 词库权重、去噪黑名单、竞品自动发现与话术 A/B 榜）…</div>';
    var res = await apiCall("GET", "/api/social-evolution/dashboard");
    if (!res.ok || !res.data || !res.data.ok) {
      hostEl.innerHTML = '<div style="padding:10px;color:var(--danger);font-size:12.5px">加载 AI 进化控制台失败：' + esc((res.data && res.data.error) || res.status) + "</div>";
      return;
    }
    var k = res.data.kpis || {};
    var arms = res.data.arms || [];
    var rules = res.data.negativeRules || [];
    var variants = res.data.replyVariants || [];
    var wls = res.data.watchlists || [];
    var logs = res.data.logs || [];

    var ARM_PLAT = { youtube: "▶️ YT", tiktok: "🎵 TT", facebook_ads: "📘 FB广告库" };
    var ARM_ORIGIN = { builtin: "内置", ai_mutant: "🧬 AI裂变", manual: "👤 人工" };
    var ARM_STATUS = { pinned: "📌 置顶", active: "✅ 活跃", probation: "🧪 试跑", retired: "❄️ 冻结" };

    hostEl.innerHTML =
      '<div class="card" style="padding:12px;margin-bottom:10px;background:var(--surface2)">' +
      '  <div style="font-weight:800;font-size:13.5px;margin-bottom:8px">🧠 FriesGo V5.0 AI 获客自进化控制台（80% 奖励高产 + 20% 探索新词 · 阀门/PE管道 ≥ 75% 锚点）</div>' +
      '  <div class="pills" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">' +
      '    <span class="meta-pill">🏆 活跃/置顶词：<b>' + esc(k.activeArms) + "</b>（置顶 " + esc(k.pinnedArms) + "）</span>" +
      '    <span class="meta-pill">🧬 AI裂变试跑：<b>' + esc(k.probationMutants) + "</b></span>" +
      '    <span class="meta-pill">❄️ 自动淘汰：<b>' + esc(k.retiredArms) + "</b></span>" +
      '    <span class="meta-pill">🤖 自动收录竞品：<b>' + esc(k.autoDiscoveredWatchlists) + "</b></span>" +
      '    <span class="meta-pill">🛡️ 去噪黑名单：<b>' + esc(k.activeNegativeRules) + "</b>（已拦截 " + esc(k.totalNoiseBlocked) + " 次）</span>" +
      '    <span class="meta-pill">💵 单条有效成本：<b>$' + esc(Number(k.costPerAbLeadUsd || 0).toFixed(3)) + "</b></span>" +
      "  </div>" +

      '  <div style="font-weight:800;font-size:12.5px;margin:8px 0 6px">🏆 种子词 / 行业标签 / FB 广告库 Bandit 排行榜（展示前 20 条，支持一键置顶或冻结）</div>' +
      '  <div class="pills" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">' +
      '    <select id="evoArmPlat" style="min-height:28px;padding:3px 6px;border:1px solid var(--line);border-radius:6px;font-size:12px">' +
      '      <option value="youtube">▶️ YouTube 关键词</option><option value="tiktok">🎵 TikTok 关键词/标签</option><option value="facebook_ads">📘 Facebook 广告库</option>' +
      "    </select>" +
      '    <select id="evoArmType" style="min-height:28px;padding:3px 6px;border:1px solid var(--line);border-radius:6px;font-size:12px">' +
      '      <option value="keyword">关键词</option><option value="hashtag">标签(逗号分隔)</option><option value="ad_keyword">FB广告词</option>' +
      "    </select>" +
      '    <input id="evoArmQuery" type="text" placeholder="新增高精准阀门/PE管道词（如 PE100 SDR11 pipe）" style="flex:1;min-width:170px;padding:4px 8px;border:1px solid var(--line);border-radius:6px;font-size:12px">' +
      '    <input id="evoArmLang" type="text" value="en" placeholder="语种" style="width:46px;padding:4px 6px;border:1px solid var(--line);border-radius:6px;font-size:12px">' +
      '    <button type="button" class="pill primary" id="btnEvoAddArm" style="min-height:28px;padding:2px 10px;font-size:12px">📌 新增并置顶</button>' +
      "  </div>" +
      '  <div style="display:grid;gap:4px;max-height:230px;overflow:auto;font-size:12px;margin-bottom:10px">' +
      arms
        .slice(0, 20)
        .map(function (a) {
          var isPinned = a.status === "pinned";
          var isRetired = a.status === "retired";
          return (
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:4px 8px;border:1px solid var(--line);border-radius:6px;background:var(--surface)">' +
            '  <div style="min-width:0;overflow:hidden;text-overflow:ellipsis">' +
            "    <b>" + esc(ARM_PLAT[a.platform] || a.platform) + "</b> · " + esc(a.query_text) +
            '    <span style="color:var(--muted);margin-left:6px">[' + esc(String(a.lang || "").toUpperCase()) + " · " + esc(ARM_ORIGIN[a.origin] || a.origin) + " · " + esc(ARM_STATUS[a.status] || a.status) + "]</span>" +
            '    <span style="margin-left:6px">权重 <b>' + esc(a.bandit_score) + "</b> · 跑" + esc(a.runs_count) + "次 · AB=" + esc(a.ab_leads) + " · 有效=" + esc(a.valid_leads) + " · 噪=" + esc(a.noise_leads) + "</span>" +
            "  </div>" +
            '  <div class="pills" style="gap:4px;flex-shrink:0">' +
            (!isPinned ? '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="pinned" style="min-height:22px;padding:1px 6px;font-size:11px">置顶</button>' : '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="active" style="min-height:22px;padding:1px 6px;font-size:11px">取消置顶</button>') +
            (!isRetired ? '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="retired" style="min-height:22px;padding:1px 6px;font-size:11px">冻结</button>' : '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="active" style="min-height:22px;padding:1px 6px;font-size:11px">恢复</button>') +
            "  </div>" +
            "</div>"
          );
        })
        .join("") +
      "  </div>" +

      '  <div style="font-weight:800;font-size:12.5px;margin:8px 0 6px">🛡️ 自进化动态去噪黑名单（AI 总结 + 人工规则，支持一键停用回滚）</div>' +
      '  <div class="pills" style="gap:6px;flex-wrap:wrap;margin-bottom:6px">' +
      '    <input id="evoNegPat" type="text" placeholder="添加屏蔽词（如 washing machine / 汽车气门）" style="flex:1;min-width:170px;padding:4px 8px;border:1px solid var(--line);border-radius:6px;font-size:12px">' +
      '    <input id="evoNegReason" type="text" placeholder="原因备注" style="min-width:130px;padding:4px 8px;border:1px solid var(--line);border-radius:6px;font-size:12px">' +
      '    <button type="button" class="pill primary" id="btnEvoAddNeg" style="min-height:28px;padding:2px 10px;font-size:12px">＋ 添加屏蔽</button>' +
      "  </div>" +
      '  <div style="display:flex;flex-wrap:wrap;gap:6px;font-size:12px;margin-bottom:10px">' +
      rules
        .slice(0, 20)
        .map(function (r) {
          var active = r.status === "active";
          return (
            '<span class="meta-pill" style="display:inline-flex;align-items:center;gap:5px;padding:3px 8px;' + (active ? "" : "opacity:.55") + '">' +
            "  <b>" + esc(r.pattern) + "</b>" +
            '  <span style="color:var(--muted)">(' + esc(r.origin === "ai_evolved" ? "AI" : r.origin === "manual" ? "人工" : "内置") + " · 拦" + esc(r.hit_count) + "次)</span>" +
            '  <button type="button" class="pill" data-evo-neg="' + esc(r.rule_id) + '" data-evo-neg-st="' + (active ? "disabled" : "active") + '" style="min-height:20px;padding:0 6px;font-size:10.5px">' + (active ? "停用" : "启用") + "</button>" +
            "</span>"
          );
        })
        .join("") +
      "  </div>" +

      '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:10px;font-size:12px">' +
      '    <div style="padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--surface)">' +
      '      <div style="font-weight:800;margin-bottom:5px">🧪 破冰话术 A/B 胜率榜</div>' +
      (variants.length
        ? variants
            .map(function (v) {
              return (
                '<div style="padding:3px 0;border-bottom:1px dashed var(--line)"><b>' +
                esc(REPLY_VARIANT_LABELS[v.variant_key] || v.variant_key) +
                "</b> · 胜率分 <b>" + esc(v.avg_win_score) + "</b>（曝" + esc(v.impressions) + " / WA点" + esc(v.wa_clicks) + " / 复制" + esc(v.copy_clicks) + " / 认领" + esc(v.claimed_count) + "）</div>"
              );
            })
            .join("")
        : '<div style="color:var(--muted)">业务员点击 WhatsApp / 复制首句 / 认领后自动累计 A/B 胜率并动态收敛。</div>') +
      "    </div>" +
      '    <div style="padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--surface)">' +
      '      <div style="font-weight:800;margin-bottom:5px">🤖 自动收录竞品池（' + esc(wls.length) + "）</div>" +
      (wls.length
        ? wls
            .slice(0, 6)
            .map(function (wl) {
              var isAuto = wl.created_by === "auto_discovered";
              var isPaused = wl.status === "paused";
              return (
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:3px 0;border-bottom:1px dashed var(--line)">' +
                '  <span style="min-width:0;overflow:hidden;text-overflow:ellipsis">' + (isAuto ? "🤖" : "👤") + " " + esc(wl.handle_or_name) + " (" + esc(wl.total_leads_found) + "线索)</span>" +
                '  <button type="button" class="pill" data-evo-wl="' + esc(wl.id) + '" data-evo-wl-st="' + (isPaused ? "active" : "paused") + '" style="min-height:20px;padding:0 6px;font-size:10.5px">' + (isPaused ? "恢复" : "暂停") + "</button>" +
                "</div>"
              );
            })
            .join("")
        : '<div style="color:var(--muted)">一旦抓取命中高买盘视频或 FB 竞品广告，系统将自动收录同行主页到此处每 6 小时蹲守。</div>') +
      "    </div>" +
      "  </div>" +

      (logs.length
        ? '<div style="margin-top:8px;font-size:11.5px;color:var(--muted)"><b>📜 最近进化日志：</b>' +
          logs
            .slice(0, 3)
            .map(function (lg) {
              return "<div>• [" + esc(String(lg.created_at || "").slice(0, 16).replace("T", " ")) + "] " + esc(lg.summary_md) + "</div>";
            })
            .join("") +
          "</div>"
        : "") +
      "</div>";

    var addArmBtn = d.getElementById("btnEvoAddArm");
    if (addArmBtn) {
      addArmBtn.addEventListener("click", async function () {
        var q = ((d.getElementById("evoArmQuery") || {}).value || "").trim();
        var plat = (d.getElementById("evoArmPlat") || {}).value || "youtube";
        var atype = (d.getElementById("evoArmType") || {}).value || "keyword";
        var lg = ((d.getElementById("evoArmLang") || {}).value || "en").trim().toLowerCase() || "en";
        if (!q) {
          if (w.showToast) w.showToast("请先输入抓取关键词或标签");
          return;
        }
        addArmBtn.disabled = true;
        var r = await apiCall("POST", "/api/social-evolution/arms", { platform: plat, armType: atype, queryText: q, lang: lg, productCategory: "valve_pipe", pinned: true });
        addArmBtn.disabled = false;
        if (w.showToast) w.showToast(r.ok ? "📌 已添加并置顶该高优抓取词" : ("添加失败：" + ((r.data && r.data.error) || r.status)));
        if (r.ok) renderEvolutionDrawer(hostEl, refreshAll);
      });
    }

    hostEl.querySelectorAll("button[data-evo-arm]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var aid = btn.getAttribute("data-evo-arm");
        var st = btn.getAttribute("data-evo-st");
        btn.disabled = true;
        var r = await apiCall("PATCH", "/api/social-evolution/arms/" + encodeURIComponent(aid), { status: st });
        if (r.ok) renderEvolutionDrawer(hostEl, refreshAll);
        else btn.disabled = false;
      });
    });

    var addNegBtn = d.getElementById("btnEvoAddNeg");
    if (addNegBtn) {
      addNegBtn.addEventListener("click", async function () {
        var pat = ((d.getElementById("evoNegPat") || {}).value || "").trim();
        var reason = ((d.getElementById("evoNegReason") || {}).value || "").trim();
        if (!pat) {
          if (w.showToast) w.showToast("请先输入噪声屏蔽词");
          return;
        }
        addNegBtn.disabled = true;
        var r = await apiCall("POST", "/api/social-evolution/negative-rules", { scope: "both", pattern: pat, reason: reason || "人工添加防噪声屏蔽词" });
        addNegBtn.disabled = false;
        if (w.showToast) w.showToast(r.ok ? "🛡️ 动态黑名单已立即生效" : ("添加失败：" + ((r.data && r.data.error) || r.status)));
        if (r.ok) renderEvolutionDrawer(hostEl, refreshAll);
      });
    }

    hostEl.querySelectorAll("button[data-evo-neg]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var rid = btn.getAttribute("data-evo-neg");
        var st = btn.getAttribute("data-evo-neg-st");
        btn.disabled = true;
        var r = await apiCall("PATCH", "/api/social-evolution/negative-rules/" + encodeURIComponent(rid), { status: st });
        if (r.ok) renderEvolutionDrawer(hostEl, refreshAll);
        else btn.disabled = false;
      });
    });

    hostEl.querySelectorAll("button[data-evo-wl]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var wid = btn.getAttribute("data-evo-wl");
        var st = btn.getAttribute("data-evo-wl-st");
        btn.disabled = true;
        var r = await apiCall("PATCH", "/api/social-harvest/watchlists/" + encodeURIComponent(wid), { status: st });
        if (r.ok) renderEvolutionDrawer(hostEl, refreshAll);
        else btn.disabled = false;
      });
    });
  }

  async function renderAutoSocialTab(container) {
    if (!getAuthToken()) {
      container.innerHTML =
        '<div class="card" style="text-align:center;padding:24px">' +
        '  <h4 style="margin:0 0 8px">🔒 请先登录成员账号查看「社媒全自动线索池」</h4>' +
        '  <p style="color:var(--muted);font-size:13px;margin:0 0 14px">登录后可查看每 6 小时自动抓取并翻译的 YouTube / TikTok / Facebook / Instagram 询价评论，一键母语直聊 WhatsApp 或认领进团队公海防撞单。</p>' +
        '  <button type="button" class="pill primary" id="btnShLoginNow">🔑 立即登录成员账号</button>' +
        "</div>";
      var lb = d.getElementById("btnShLoginNow");
      if (lb) {
        lb.addEventListener("click", function () {
          var m = d.getElementById("fgIntelWarehouseModal");
          if (m) m.hidden = true;
          var trigger = d.getElementById("btnCloudAuth") || d.getElementById("btnFooterCloudAuth");
          if (trigger) trigger.click();
        });
      }
      return;
    }

    container.innerHTML =
      '<div id="fgShKpiBar" class="pills" style="margin-bottom:8px;gap:6px"><span class="meta-pill">正在加载社媒自动抓取统计…</span></div>' +
      '<div class="pills" style="margin-bottom:10px;gap:6px;flex-wrap:wrap">' +
      '  <select id="shFltGrade" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">' +
      '    <option value="">A+B 有效线索</option><option value="A">🔥 仅 A 级热询盘</option><option value="B">⚡ 仅 B 级潜在</option><option value="C">🔇 C 级噪音审计</option>' +
      "  </select>" +
      '  <select id="shFltPlat" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">' +
      '    <option value="">全部平台</option><option value="youtube">▶️ YouTube</option><option value="tiktok">🎵 TikTok</option><option value="facebook">📘 Facebook</option><option value="instagram">📸 Instagram</option><option value="reddit">🟠 Reddit</option><option value="linkedin">👔 LinkedIn</option>' +
      "  </select>" +
      '  <input id="shFltQ" type="text" value="' + esc(state.q) + '" placeholder="搜中文译文、原评论、手机号、产品或国家…" style="flex:1;min-width:170px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">' +
      '  <label style="display:inline-flex;align-items:center;gap:4px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="shFltContact"' + (state.hasContact ? " checked" : "") + "> 仅看有电话/WhatsApp/邮箱</label>" +
      '  <button type="button" class="pill primary" id="btnShSearch" style="min-height:32px;padding:4px 12px;font-size:12.5px">筛选</button>' +
      '  <button type="button" class="pill" id="btnShToggleEvo" style="min-height:32px;padding:4px 10px;font-size:12.5px">🧠 AI 进化控制台</button>' +
      '  <button type="button" class="pill" id="btnShToggleCfg" style="min-height:32px;padding:4px 10px;font-size:12.5px">⚙️ 调度与竞品名单</button>' +
      "</div>" +
      '<div id="fgShEvoDrawer" hidden></div>' +
      '<div id="fgShCfgDrawer" hidden></div>' +
      '<div id="fgShLeadsList" style="display:grid;gap:8px"><div style="padding:14px;color:var(--muted)">正在加载社媒自动线索…</div></div>';

    if (d.getElementById("shFltGrade")) d.getElementById("shFltGrade").value = state.grade;
    if (d.getElementById("shFltPlat")) d.getElementById("shFltPlat").value = state.platform;

    async function loadSummaryAndLeads() {
      var [sumRes, listRes] = await Promise.all([
        apiCall("GET", "/api/social-harvest/summary"),
        (function () {
          var qs = new URLSearchParams({ limit: "40" });
          if (state.grade) qs.set("grade", state.grade);
          if (state.grade === "C") qs.set("include_noise", "1");
          if (state.platform) qs.set("platform", state.platform);
          if (state.hasContact) qs.set("has_contact", "1");
          if (state.q) qs.set("q", state.q);
          return apiCall("GET", "/api/social-harvest/leads?" + qs.toString());
        })(),
      ]);

      var kpi = d.getElementById("fgShKpiBar");
      if (kpi && sumRes.ok && sumRes.data && sumRes.data.summary) {
        var s = sumRes.data.summary;
        state.summary = s;
        var b = s.budget || {};
        kpi.innerHTML =
          '<span class="meta-pill">🔥 A级热盘：<b>' + esc(s.gradeA) + "</b></span>" +
          '<span class="meta-pill">⚡ B级潜在：<b>' + esc(s.gradeB) + "</b></span>" +
          '<span class="meta-pill">📱 含直联触点：<b>' + esc(s.withContact) + "</b></span>" +
          '<span class="meta-pill">👁️ 盯防竞品：<b>' + esc(s.activeWatchlists) + "</b></span>" +
          '<span class="meta-pill">💰 本月Apify：<b>$' + esc(Number(b.monthApifySpendUsd || 0).toFixed(2)) + "</b>/$" + esc(b.monthlyCapUsd || 15) + "</span>" +
          (b.latestRunAt ? '<span class="meta-pill">最近自动跑：' + esc(String(b.latestRunAt).slice(0, 16).replace("T", " ")) + " UTC</span>" : "");
      }

      var listEl = d.getElementById("fgShLeadsList");
      if (!listEl) return;
      if (!listRes.ok) {
        listEl.innerHTML =
          '<div style="padding:14px;color:var(--danger)">加载失败：' +
          esc((listRes.data && listRes.data.error) || ("HTTP " + listRes.status)) +
          "（如刚升级 V4.0，请确认服务端已执行 0008 数据库迁移）</div>";
        return;
      }
      var rows = (listRes.data && listRes.data.leads) || [];
      if (!rows.length) {
        listEl.innerHTML =
          '<div style="padding:18px;color:var(--muted);text-align:center">当前条件下暂无自动抓回的社媒线索。<br>点上方「🧠 AI 进化控制台」查看动态词库权重，或点「⚙️ 调度与竞品名单」添加竞品主页。</div>';
        return;
      }
      listEl.innerHTML =
        '<div style="font-size:12px;color:var(--muted)">共匹配 <b>' + esc(listRes.data.total) + "</b> 条自动社媒线索（按意向分与有联系方式优先排序）</div>" +
        rows.map(renderLeadCard).join("");

      listEl.querySelectorAll("button[data-sh-claim]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var uid = btn.getAttribute("data-sh-claim");
          btn.disabled = true;
          btn.textContent = "认领中…";
          var cr = await apiCall("POST", "/api/social-harvest/leads/" + encodeURIComponent(uid) + "/claim");
          if (cr.ok) {
            btn.outerHTML = '<span class="fta-tag" style="margin-left:0">✅ ' + esc((cr.data && cr.data.message) || "已认领进公海") + "</span>";
          } else {
            btn.disabled = false;
            btn.textContent = "📥 一键认领进公海";
            if (w.showToast) w.showToast("认领失败：" + ((cr.data && cr.data.error) || cr.status));
          }
        });
      });

      listEl.querySelectorAll("button[data-sh-fb]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var uid = btn.getAttribute("data-sh-fb");
          var val = btn.getAttribute("data-fb-val");
          btn.disabled = true;
          var fr = await apiCall("POST", "/api/social-harvest/leads/" + encodeURIComponent(uid) + "/feedback", { status: val });
          if (fr.ok) {
            if (w.showToast) w.showToast(val === "valid" ? "👍 已标记有效线索（已实时反哺 AI 与 Bandit 加权）" : "🔇 已折叠该条噪音并反哺 AI 去噪学习");
            loadSummaryAndLeads();
          } else {
            btn.disabled = false;
          }
        });
      });

      listEl.querySelectorAll("button[data-sh-copy]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var txt = btn.getAttribute("data-sh-copy") || "";
          var rv = btn.getAttribute("data-sh-rv") || "";
          var lg = btn.getAttribute("data-sh-lang") || "en";
          if (rv) apiCall("POST", "/api/social-evolution/reply-track", { variantKey: rv, lang: lg, action: "copy" }).catch(function () {});
          if (navigator.clipboard && txt) {
            navigator.clipboard.writeText(txt).then(function () {
              if (w.showToast) w.showToast("已复制推荐母语首句");
            }).catch(function () {});
          }
        });
      });

      listEl.querySelectorAll("a[data-sh-wa-track]").forEach(function (lnk) {
        lnk.addEventListener("click", function () {
          var rv = lnk.getAttribute("data-sh-wa-track") || "";
          var lg = lnk.getAttribute("data-sh-lang") || "en";
          if (rv) apiCall("POST", "/api/social-evolution/reply-track", { variantKey: rv, lang: lg, action: "wa_click" }).catch(function () {});
        });
      });
    }

    function applyFilters() {
      state.grade = (d.getElementById("shFltGrade") || {}).value || "";
      state.platform = (d.getElementById("shFltPlat") || {}).value || "";
      state.hasContact = !!(d.getElementById("shFltContact") || {}).checked;
      state.q = ((d.getElementById("shFltQ") || {}).value || "").trim();
      loadSummaryAndLeads();
    }

    d.getElementById("btnShSearch").addEventListener("click", applyFilters);
    d.getElementById("shFltGrade").addEventListener("change", applyFilters);
    d.getElementById("shFltPlat").addEventListener("change", applyFilters);
    d.getElementById("shFltContact").addEventListener("change", applyFilters);
    d.getElementById("shFltQ").addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") applyFilters();
    });

    var evoBtn = d.getElementById("btnShToggleEvo");
    var evoHost = d.getElementById("fgShEvoDrawer");
    if (evoBtn && evoHost) {
      evoBtn.addEventListener("click", function () {
        state.showEvolution = !state.showEvolution;
        evoHost.hidden = !state.showEvolution;
        if (state.showEvolution) renderEvolutionDrawer(evoHost, loadSummaryAndLeads);
      });
    }

    var cfgBtn = d.getElementById("btnShToggleCfg");
    var cfgHost = d.getElementById("fgShCfgDrawer");
    if (cfgBtn && cfgHost) {
      cfgBtn.addEventListener("click", function () {
        state.showConfig = !state.showConfig;
        cfgHost.hidden = !state.showConfig;
        if (state.showConfig) renderConfigDrawer(cfgHost, loadSummaryAndLeads);
      });
    }

    loadSummaryAndLeads();
  }

  w.FG_AUTO_SOCIAL = {
    VERSION: "5.0.0-flywheel",
    renderTab: renderAutoSocialTab,
  };
})(window, document);
