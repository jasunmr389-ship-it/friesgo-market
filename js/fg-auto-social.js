/* FriesGo Global V5.1 — Modern SaaS Master-Detail Social Lead Inbox, Full-Page AI Ops Console & Home Preview
 * Modular frontend companion for /api/social-harvest/* and /api/social-evolution/* routes.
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
    telegram: "✈️ Telegram",
  };

  var PLAT_SHORT = {
    youtube: "▶️ YT",
    tiktok: "🎵 TT",
    facebook: "📘 FB",
    instagram: "📸 IG",
    linkedin: "👔 LI",
    reddit: "🟠 RD",
    telegram: "✈️ TG",
  };

  var GRADE_LABELS = {
    A: "A级热盘",
    B: "B级潜在",
    C: "C级噪音",
  };

  var REPLY_VARIANT_LABELS = {
    spec_expert: "🧪 参数切入型",
    factory_direct: "🧪 工厂直发价型",
    pain_switcher: "🧪 痛点替代型",
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function safeHref(raw) {
    if (w.FG_CORE && typeof w.FG_CORE.safeHttpUrl === "function") {
      return w.FG_CORE.safeHttpUrl(raw);
    }
    var s = String(raw == null ? "" : raw).trim();
    if (!s || /[\x00-\x1f\x7f<>"'`]/.test(s) || !/^https?:\/\//i.test(s)) return "";
    try {
      var u = new URL(s);
      return (u.protocol === "http:" || u.protocol === "https:") ? u.href : "";
    } catch (e) {
      return "";
    }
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
    leads: [],
    selectedUid: "",
    aiOpsTab: "evolution",
  };

  function formatRelativeAge(tsStr) {
    if (!tsStr) return "";
    var ms = Date.parse(tsStr);
    if (!Number.isFinite(ms)) return String(tsStr).slice(0, 10);
    var diffH = Math.max(0, Math.floor((Date.now() - ms) / 3600000));
    if (diffH < 1) return "刚刚";
    if (diffH < 24) return diffH + "小时前";
    var diffD = Math.floor(diffH / 24);
    if (diffD <= 7) return diffD + "天前";
    return String(tsStr).slice(5, 10);
  }

  function parseMeta(ld) {
    try {
      return ld && ld.raw_json ? JSON.parse(ld.raw_json) : {};
    } catch (e) {
      return {};
    }
  }

  function syncSidebarSocialBadge(summary) {
    var aCnt = summary ? Number(summary.gradeA || 0) : 0;
    var abCnt = summary ? Number(summary.gradeA || 0) + Number(summary.gradeB || 0) : 0;
    var showVal = aCnt > 0 ? aCnt : abCnt;
    ["socialHotBadge", "mobileSocialBadge"].forEach(function (id) {
      var el = d.getElementById(id);
      if (!el) return;
      if (showVal > 0) {
        el.textContent = String(showVal);
        el.hidden = false;
        el.title = "7天内社媒热盘：A级 " + aCnt + " 条 / B级 " + Number((summary && summary.gradeB) || 0) + " 条";
      } else {
        el.hidden = true;
      }
    });
  }

  function renderAuthEmptyState(container, title, desc) {
    container.innerHTML =
      '<div class="card" style="text-align:center;padding:32px 20px;max-width:560px;margin:8px auto">' +
      '  <div style="font-size:28px;margin-bottom:8px">🔒</div>' +
      '  <h3 style="margin:0 0 8px;font-size:16px">' + esc(title) + "</h3>" +
      '  <p style="color:var(--muted);font-size:13px;margin:0 0 16px;line-height:1.6">' + esc(desc) + "</p>" +
      '  <button type="button" class="pill primary" data-sh-login-btn="1">🔑 立即登录成员账号</button>' +
      "</div>";
    var lb = container.querySelector("button[data-sh-login-btn]");
    if (lb) {
      lb.addEventListener("click", function () {
        var m = d.getElementById("fgIntelWarehouseModal");
        if (m) m.hidden = true;
        var trigger = d.getElementById("btnCloudAuth") || d.getElementById("btnFooterCloudAuth");
        if (trigger) trigger.click();
      });
    }
  }

  /* ==================== Scannable Left Queue Row (Clean 3-Line Card, Zero Badge Soup) ==================== */
  function renderQueueRow(ld, isActive) {
    var meta = parseMeta(ld);
    var rawPhone = ld.contact_whatsapp || ld.contact_phone || "";
    var grade = ld.intent_grade || "B";
    var summaryLine = ld.comment_zh || ld.comment_text || "(无评论内容)";

    var chips = [];
    if (rawPhone) chips.push('<span class="fg-chip-soft ok">📱 WhatsApp</span>');
    else if (ld.contact_email) chips.push('<span class="fg-chip-soft ok">📧 邮箱</span>');
    else if (ld.contact_website) chips.push('<span class="fg-chip-soft">🌐 官网</span>');
    if (ld.product_category === "valve_pipe") chips.push('<span class="fg-chip-soft hi">🔧 阀门/PE管道</span>');
    if (meta.replyCount === 0) chips.push('<span class="fg-chip-soft ok">⚡ 未回复</span>');
    if (ld.claimed_company_id) chips.push('<span class="fg-chip-soft ok">✅ 已认领</span>');
    else if (ld.feedback_status === "valid") chips.push('<span class="fg-chip-soft ok">👍 有效</span>');

    return (
      '<div class="fg-inbox-row' + (isActive ? " active" : "") + '" data-sh-select="' + esc(ld.lead_uid) + '" role="button" tabindex="0">' +
      '  <div class="fg-inbox-row-top">' +
      '    <div style="display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap">' +
      '      <span class="fg-grade-dot grade-' + esc(grade) + '">' + esc(grade) + " · " + esc(ld.intent_score || 0) + "</span>" +
      "      <span>" + esc(PLAT_SHORT[ld.platform] || ld.platform) + "</span>" +
      '      <span style="font-weight:700;color:var(--ink)">' + esc(ld.country_cn || ld.country_en || "海外") + "</span>" +
      "    </div>" +
      '    <span style="flex:0 0 auto">' + esc(formatRelativeAge(ld.published_at || ld.first_seen_at)) + "</span>" +
      "  </div>" +
      '  <div class="fg-inbox-row-title">' + esc(summaryLine) + "</div>" +
      '  <div class="fg-inbox-row-foot">' +
      '    <span style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">👤 ' + esc(ld.author_name || "海外买家") + "</span>" +
      chips.slice(0, 3).join("") +
      "  </div>" +
      "</div>"
    );
  }

  /* ==================== Right Sticky Contextual Lead Inspector ==================== */
  function renderInspectorHtml(ld) {
    if (!ld) {
      return (
        '<div style="text-align:center;padding:44px 16px;color:var(--muted)">' +
        '  <div style="font-size:28px;margin-bottom:8px">📥</div>' +
        '  <div style="font-weight:800;color:var(--brown);margin-bottom:4px">点击左侧任意社媒热盘查看详情</div>' +
        '  <div style="font-size:12.5px">支持母语直聊 WhatsApp、一键认领进团队公海、或按 J / K 键快速质检过筛。</div>' +
        "</div>"
      );
    }

    var meta = parseMeta(ld);
    var rvKey = meta.replyVariant || "";
    var rvLang = ld.lang || "en";
    var grade = ld.intent_grade || "B";
    var rawPhone = ld.contact_whatsapp || ld.contact_phone || "";

    var waHtml = "";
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
          '" style="padding:7px 14px;border-radius:10px">💬 母语直聊 WhatsApp</a>';
      }
    }

    var claimBtn = ld.claimed_company_id
      ? '<span class="fg-chip-soft ok" style="padding:6px 12px;font-size:13px">✅ 已认领进公海</span>'
      : '<button type="button" class="pill primary" data-sh-claim="' + esc(ld.lead_uid) + '">📥 一键认领进公海</button>';

    var postTitleZh = meta.postTitleZh || "";
    var postDisplay = postTitleZh
      ? "<b>" + esc(postTitleZh) + "</b>" + (ld.post_title ? '<div style="font-size:12px;color:var(--muted);margin-top:2px">' + esc(ld.post_title) + "</div>" : "")
      : (ld.post_title ? "<b>" + esc(ld.post_title) + "</b>" : "");

    var signalChips = [];
    if (ld.product_category === "valve_pipe") signalChips.push('<span class="fg-chip-soft hi">🔧 阀门/PE管道优先</span>');
    if (meta.replyCount === 0) signalChips.push('<span class="fg-chip-soft ok">⚡ 原厂家未回复</span>');
    if (meta.signalKind === "pain_point") signalChips.push('<span class="fg-chip-soft" style="color:var(--danger);background:var(--danger-bg)">🎯 痛点撬墙角</span>');
    if (ld.watchlist_handle) signalChips.push('<span class="fg-chip-soft">👁️ 竞品：' + esc(ld.watchlist_handle) + "</span>");

    var contactRows = [];
    if (rawPhone) {
      contactRows.push('<div><span style="color:var(--muted)">📱 WhatsApp / 电话：</span><b>' + esc(rawPhone) + "</b></div>");
    }
    if (ld.contact_email) {
      var webmailHref = window.FG_PLAYBOOKS_V6
        ? window.FG_PLAYBOOKS_V6.buildChromeWebmailUrl(null, { to: ld.contact_email, subject: ld.post_title || "Technical Supply Inquiry" })
        : ("https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(ld.contact_email));
      contactRows.push(
        '<div><span style="color:var(--muted)">📧 邮箱：</span><a target="_blank" rel="noopener noreferrer" href="' + esc(webmailHref) + '"><b>' + esc(ld.contact_email) + " ↗</b></a>" +
        (meta.emailMxValid ? ' <span class="fg-chip-soft ok" style="margin-left:4px">✅ MX验活</span>' : "") + "</div>"
      );
    }
    var safeWebHref = safeHref(ld.contact_website);
    if (safeWebHref) {
      contactRows.push(
        '<div><span style="color:var(--muted)">🌐 官网：</span><a target="_blank" rel="noopener noreferrer" href="' + esc(safeWebHref) + '">' + esc(safeWebHref) + "</a></div>"
      );
    } else if (ld.contact_website) {
      contactRows.push('<div><span style="color:var(--muted)">🌐 官网：</span><span>' + esc(ld.contact_website) + "</span></div>");
    }
    var enrichChips = [];
    if (meta.bioEnriched) enrichChips.push('<span class="fg-chip-soft ok">🔗 主页Bio已挖号</span>');
    if (meta.websiteEnriched) enrichChips.push('<span class="fg-chip-soft">🌐 官网已自动背调</span>');

    var customRfqBase = "";
    try { customRfqBase = safeHref(localStorage.getItem("friesgo_custom_rfq_base_v1") || ""); } catch (e) {}
    var rfqBase = customRfqBase || "https://jasunmr389-ship-it.github.io/friesgo-market/rfq.html";
    var cleanLang = /^(en|zh|ar|es|pt|ru|fr|vi|th|id|my|tr)$/.test(rvLang) ? rvLang : "en";
    var defaultRfqQs =
      "?ref=soc_" + encodeURIComponent(String(ld.lead_uid || "").slice(0, 24)) +
      "&lead=soc_" + encodeURIComponent(String(ld.lead_uid || "").slice(0, 24)) +
      "&src=" + encodeURIComponent(ld.platform || "social") +
      "&lang=" + encodeURIComponent(cleanLang) +
      "&prod=" + encodeURIComponent(ld.product_category === "valve_pipe" ? "valves" : "unspecified") +
      (ld.country_en && ld.country_en !== "Global" ? "&country=" + encodeURIComponent(ld.country_en) : "");
    var trackedRfqUrl = "";
    if (customRfqBase) {
      var existingQs = meta.trackedRfqUrl && meta.trackedRfqUrl.indexOf("?") >= 0 ? meta.trackedRfqUrl.slice(meta.trackedRfqUrl.indexOf("?")) : defaultRfqQs;
      trackedRfqUrl = safeHref(customRfqBase.replace(/\/+$/, "") + existingQs) || (rfqBase.replace(/\/+$/, "") + defaultRfqQs);
    } else {
      trackedRfqUrl = safeHref(meta.trackedRfqUrl) || (rfqBase.replace(/\/+$/, "") + defaultRfqQs);
    }

    var buyerQuery = ((ld.author_name || ld.author_handle || "").replace(/^[@u/]+/, "") + " " + (ld.country_en && ld.country_en !== "Global" ? ld.country_en : "") + " valve OR HDPE pipe").trim();
    var safeTrackedRfqHref = safeHref(trackedRfqUrl);
    var reverseLookupHtml =
      '<div style="font-size:12.5px;color:var(--muted);margin-bottom:8px">暂未提取公开电话/邮箱 — 可一键反向引流到追踪报价页，或快速反查买家公司触点：</div>' +
      '<div class="pills" style="margin:0;gap:6px">' +
      '  <a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=' + encodeURIComponent(buyerQuery + " email OR whatsapp") + '" style="min-height:28px;padding:2px 9px;font-size:11.5px">🔎 Google反查公司/邮箱</a>' +
      '  <a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.linkedin.com/search/results/all/?keywords=' + encodeURIComponent(buyerQuery) + '" style="min-height:28px;padding:2px 9px;font-size:11.5px">👔 LinkedIn找采购</a>' +
      '  <a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/' + encodeURIComponent(buyerQuery) + '" style="min-height:28px;padding:2px 9px;font-size:11.5px">🗺️ 地图查官网电话</a>' +
      (safeTrackedRfqHref ? ('  <a class="pill" target="_blank" rel="noopener noreferrer" href="' + esc(safeTrackedRfqHref) + '" style="min-height:28px;padding:2px 9px;font-size:11.5px">🎯 预览追踪报价页</a>') : '') +
      "</div>";

    var waGuardHtml = "";
    if (w.FG_WA_GUARD && typeof w.FG_WA_GUARD.getDailyStats === "function") {
      var wg = w.FG_WA_GUARD.getDailyStats();
      var wgCls = wg.level === "red" ? "color:var(--danger);background:var(--danger-bg)" : wg.level === "yellow" ? "color:var(--med);background:var(--med-bg)" : "";
      waGuardHtml = '<span class="fg-chip-soft' + (wg.level === "green" ? " ok" : "") + '" id="fgShWaGuardPill" style="padding:4px 9px;' + wgCls + '">' + esc(wg.badgeText) + "</span>";
    }

    var fbHtml =
      ld.feedback_status === "valid"
        ? '<span class="fg-chip-soft ok" style="padding:4px 10px">👍 已标有效（已反哺AI词库）</span>'
        : ld.feedback_status && ld.feedback_status.indexOf("noise_") === 0
        ? '<span class="fg-chip-soft" style="padding:4px 10px">🔇 已折叠噪音（已反哺去噪）</span>'
        : '<div class="pills" style="margin:0;gap:6px">' +
          '  <button type="button" class="pill" data-sh-fb="' + esc(ld.lead_uid) + '" data-fb-val="valid" style="min-height:30px;padding:3px 10px;font-size:12px">👍 有效</button>' +
          '  <button type="button" class="pill" data-sh-fb="' + esc(ld.lead_uid) + '" data-fb-val="noise_competitor" style="min-height:30px;padding:3px 10px;font-size:12px">👎 同行</button>' +
          '  <button type="button" class="pill" data-sh-fb="' + esc(ld.lead_uid) + '" data-fb-val="noise_retail" style="min-height:30px;padding:3px 10px;font-size:12px">👎 零售</button>' +
          "</div>";

    return (
      '<button type="button" class="pill fg-mobile-back-list" data-sh-back-list="1" style="margin-bottom:10px;min-height:30px;padding:3px 10px;font-size:12px">↑ 返回热盘列表</button>' +
      '<div class="fg-detail-top">' +
      '  <div style="min-width:0;flex:1">' +
      '    <div class="fg-detail-buyer">' + esc(ld.author_name || "海外采购买家") + "</div>" +
      '    <div class="fg-detail-sub">' +
      '      <span class="fg-grade-dot grade-' + esc(grade) + '">' + esc(GRADE_LABELS[grade] || grade) + " · " + esc(ld.intent_score || 0) + "分</span>" +
      "      <span>" + esc(PLAT_LABELS[ld.platform] || ld.platform) + "</span>" +
      "      <span>" + esc(ld.country_cn || ld.country_en || "海外") + " · " + esc(String(ld.lang || "en").toUpperCase()) + "</span>" +
      "      <span>📅 " + esc(formatRelativeAge(ld.published_at || ld.first_seen_at)) + "</span>" +
      "    </div>" +
      (signalChips.length ? '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">' + signalChips.join("") + "</div>" : "") +
      "  </div>" +
      (safeHref(ld.post_url)
        ? '<a class="pill" target="_blank" rel="noopener noreferrer" href="' + esc(safeHref(ld.post_url)) + '" style="min-height:32px;padding:4px 12px;font-size:12.5px">查看原帖 ↗</a>'
        : "") +
      "</div>" +

      '<div class="fg-detail-cta-row">' +
      claimBtn +
      waHtml +
      waGuardHtml +
      "</div>" +

      (postDisplay
        ? '<div class="fg-detail-box"><div class="fg-detail-box-lbl"><span>📌 询问产品 / 视频上下文</span></div><div style="font-size:13px;color:var(--ink);line-height:1.5">' + postDisplay + "</div></div>"
        : "") +

      '<div class="fg-detail-box">' +
      '  <div class="fg-detail-box-lbl"><span>💬 买家评论直译（中文）</span><span>原文语种：' + esc(String(ld.lang || "en").toUpperCase()) + "</span></div>" +
      '  <div style="font-size:14.5px;font-weight:800;color:var(--ink);line-height:1.55;margin-bottom:8px">' + esc(ld.comment_zh || ld.comment_text) + "</div>" +
      '  <div style="font-size:12.5px;color:var(--muted);padding-top:7px;border-top:1px dashed var(--line);line-height:1.5"><b>原评论：</b>' + esc(ld.comment_text) + "</div>" +
      "</div>" +

      '<div class="fg-detail-box">' +
      '  <div class="fg-detail-box-lbl"><span>📇 直联触点 &amp; 自动背调</span>' + (enrichChips.length ? '<span style="display:flex;gap:5px;flex-wrap:wrap">' + enrichChips.join("") + "</span>" : "") + "</div>" +
      (contactRows.length
        ? '<div style="display:grid;gap:5px;font-size:13px">' + contactRows.join("") + "</div>"
        : reverseLookupHtml) +
      "</div>" +

      (ld.suggested_reply
        ? '<div class="fg-detail-box" style="background:var(--orange-soft);border-color:color-mix(in srgb,var(--orange) 26%,var(--line))">' +
          '  <div class="fg-detail-box-lbl">' +
          '    <span style="color:var(--high)">✨ AI 推荐母语破冰首句' + (rvKey && REPLY_VARIANT_LABELS[rvKey] ? " · " + esc(REPLY_VARIANT_LABELS[rvKey]) : "") + "</span>" +
          '    <div style="display:flex;gap:5px;flex-wrap:wrap">' +
          '      <button type="button" class="pill" data-sh-spintax="1" data-sh-lang="' + esc(rvLang) + '" style="min-height:26px;padding:2px 9px;font-size:11.5px">🎲 防重改写</button>' +
          '      <button type="button" class="pill" data-sh-copy="' + esc(ld.suggested_reply) + '" data-sh-rv="' + esc(rvKey) + '" data-sh-lang="' + esc(rvLang) + '" style="min-height:26px;padding:2px 9px;font-size:11.5px">📋 复制首句</button>' +
          '      <button type="button" class="pill primary" data-sh-copy-rfq="' + esc(trackedRfqUrl) + '" data-sh-rv="' + esc(rvKey) + '" data-sh-lang="' + esc(rvLang) + '" style="min-height:26px;padding:2px 9px;font-size:11.5px">🔗 复制首句 + 追踪报价页</button>' +
          "    </div>" +
          "  </div>" +
          '  <div id="fgShReplyBody" style="font-size:13px;color:var(--ink);line-height:1.55;white-space:pre-wrap">' + esc(ld.suggested_reply) + "</div>" +
          "</div>"
        : "") +

      '<div class="fg-detail-triage">' +
      '  <span style="font-size:12px;color:var(--muted);font-weight:700">质检反哺 AI 词库：</span>' +
      fbHtml +
      "</div>"
    );
  }

  /* ==================== Settings & Watchlists Panel (Used in AI Ops Tab 3 & Modal Drawer) ==================== */
  async function renderConfigDrawer(hostEl, refreshAll) {
    hostEl.innerHTML = '<div class="card" style="padding:18px;color:var(--muted);font-size:13px">正在加载 T1/T2 国家调度与竞品监控名单…</div>';
    var [cfgRes, wlRes, outRes] = await Promise.all([
      apiCall("GET", "/api/social-harvest/config"),
      apiCall("GET", "/api/social-harvest/watchlists"),
      apiCall("GET", "/api/outreach/status").catch(function () { return { ok: false, data: {} }; }),
    ]);
    if (!cfgRes.ok) {
      hostEl.innerHTML = '<div class="card" style="padding:16px;color:var(--danger);font-size:13px">加载配置失败：' + esc((cfgRes.data && cfgRes.data.error) || cfgRes.status) + "</div>";
      return;
    }
    var cfg = cfgRes.data.config || {};
    var budget = cfgRes.data.budget || {};
    var wls = (wlRes.ok && wlRes.data && wlRes.data.watchlists) || [];
    var t1Text = (cfg.t1Countries || []).join(", ");
    var plats = cfg.enabledPlatforms || ["youtube", "tiktok", "facebook", "instagram", "reddit", "telegram", "linkedin"];
    var customRfqBase = "";
    try { customRfqBase = (localStorage.getItem("friesgo_custom_rfq_base_v1") || "").trim(); } catch (e) {}
    var outConfigured = !!(outRes && outRes.ok && outRes.data && outRes.data.configured);

    hostEl.innerHTML =
      '<div class="fg-aiops-grid">' +
      '  <div class="card">' +
      '    <h3 style="margin:0 0 10px">⚙️ 自动抓取调度 · 预算熔断 · 独立品牌落地页</h3>' +
      '    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:12px;font-size:13px">' +
      '      <label class="chk-row" style="padding:8px 10px;margin:0"><input type="checkbox" id="shCfgEnabled"' + (cfg.enabled ? " checked" : "") + "> <span><b>启用 6 小时全自动抓取</b><br>每 6 小时自动截流 7 天内新评</span></label>" +
      '      <label class="chk-row" style="padding:8px 10px;margin:0"><input type="checkbox" id="shCfgPush"' + (cfg.pushplusSTierEnabled ? " checked" : "") + "> <span><b>S级热盘推送个人微信</b><br>通过 PushPlus 实时提醒</span></label>" +
      "    </div>" +
      '    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:12px;font-size:12.5px">' +
      '      <div><label style="display:block;font-weight:700;color:var(--muted);margin-bottom:4px">月度 Apify 硬熔断 (USD)</label><input id="shCfgBudget" type="number" step="1" min="0" max="500" value="' + esc(cfg.monthlyApifyBudgetUsd) + '" style="width:100%;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)"></div>' +
      '      <div><label style="display:block;font-weight:700;color:var(--muted);margin-bottom:4px">单日评论扫描上限</label><input id="shCfgMaxC" type="number" step="50" min="20" max="5000" value="' + esc(cfg.dailyMaxComments) + '" style="width:100%;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)"></div>' +
      "    </div>" +
      '    <div style="font-size:12.5px;margin-bottom:12px"><div style="font-weight:700;color:var(--muted);margin-bottom:5px">启用抓取平台（YT / Reddit / Telegram / LinkedIn 完全 0 费用）：</div><div style="display:flex;gap:12px;flex-wrap:wrap">' +
      ["youtube", "reddit", "telegram", "linkedin", "tiktok", "facebook", "instagram"]
        .map(function (pl) {
          return '<label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" class="shCfgPlat" value="' + pl + '"' + (plats.indexOf(pl) >= 0 ? " checked" : "") + "> " + esc(PLAT_LABELS[pl]) + "</label>";
        })
        .join("") +
      "    </div></div>" +
      '    <div style="font-size:12.5px;margin-bottom:12px"><div style="font-weight:700;color:var(--muted);margin-bottom:5px">T1 每日高频抓取国家（当前 ' + (cfg.t1Countries || []).length + " 国，英文逗号分隔）：</div>" +
      '      <textarea id="shCfgT1" rows="3" style="width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' + esc(t1Text) + "</textarea>" +
      "    </div>" +
      '    <div style="font-size:12.5px;margin-bottom:12px;padding:10px;border:1px dashed var(--line);border-radius:9px;background:var(--surface2)">' +
      '      <div style="font-weight:700;color:var(--brown);margin-bottom:4px">🌐 独立品牌 RFQ 落地页域名（选填，留空默认使用 GitHub Pages）</div>' +
      '      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">' +
      '        <input id="shCustomRfqBase" type="url" value="' + esc(customRfqBase) + '" placeholder="例如：https://rfq.yourbrand.com/rfq.html" style="flex:1;min-width:180px;padding:5px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12px">' +
      '        <button type="button" class="pill" id="btnSaveCustomRfqBase" style="min-height:30px;padding:2px 10px;font-size:12px">保存域名</button>' +
      "      </div>" +
      '      <div style="font-size:11.5px;color:var(--muted)">副域名发信引擎（Resend / Brevo）：' +
      (outConfigured
        ? '<b style="color:var(--good)">✅ 已激活（' + esc(outRes.data.provider || "HTTP") + " · 今日额度 " + esc(outRes.data.dailyUsed || 0) + "/" + esc(outRes.data.dailyLimit || 20) + "）</b>"
        : '<b style="color:var(--med)">⏳ 待配置 Worker 密钥（配好 OUTREACH_PROVIDER + 副域名即可工作台直发并追踪打开率）</b>') +
      "</div>" +
      "    </div>" +
      '    <div class="pills" style="gap:8px;margin-top:4px">' +
      '      <button type="button" class="pill primary" id="btnShSaveCfg">💾 保存调度与预算配置（仅管理员）</button>' +
      '      <span class="meta-pill">本月 Apify 已用：<b>$' + esc(Number(budget.monthApifySpendUsd || 0).toFixed(2)) + "</b> / $" + esc(cfg.monthlyApifyBudgetUsd) + "</span>" +
      "    </div>" +
      "  </div>" +

      '  <div class="card">' +
      '    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">' +
      '      <h3 style="margin:0">👁️ 竞品 / 同行自动监控主页清单（' + wls.length + "）</h3>" +
      '      <button type="button" class="pill primary" id="btnShSeedValvePack" style="min-height:30px;padding:3px 11px;font-size:12px">⚡ 一键导入 24 家阀门/PE管头部竞品</button>' +
      "    </div>" +
      '    <div style="display:grid;gap:8px;margin-bottom:12px">' +
      '      <div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '        <select id="shWlPlat" style="min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
      '          <option value="youtube">▶️ YouTube（免费）</option><option value="telegram">✈️ Telegram 频道（免费）</option><option value="tiktok">🎵 TikTok</option><option value="facebook">📘 Facebook</option><option value="instagram">📸 Instagram</option>' +
      "        </select>" +
      '        <input id="shWlName" type="text" placeholder="竞品名称（如 XX Valve Factory）" style="flex:1;min-width:140px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
      "      </div>" +
      '      <div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '        <input id="shWlUrl" type="url" placeholder="粘贴主页/视频/帖子链接 https://..." style="flex:1;min-width:180px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
      '        <button type="button" class="pill primary" id="btnShAddWl" style="min-height:34px;padding:4px 12px;font-size:12.5px">＋ 添加盯防</button>' +
      "      </div>" +
      "    </div>" +
      '    <div id="shWlList" style="display:grid;gap:6px;font-size:12.5px;max-height:380px;overflow-y:auto">' +
      (wls.length
        ? wls
            .map(function (it) {
              return (
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2)">' +
                '  <div style="min-width:0;overflow:hidden;text-overflow:ellipsis">' +
                "    <b>" + esc(PLAT_LABELS[it.platform] || it.platform) + "</b> · " + esc(it.handle_or_name) +
                '    <div style="font-size:11.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + (safeHref(it.profile_url) ? ('<a target="_blank" rel="noopener noreferrer" href="' + esc(safeHref(it.profile_url)) + '">' + esc(it.profile_url) + "</a>") : esc(it.profile_url)) + "</div>" +
                "  </div>" +
                '  <button type="button" class="pill" data-sh-del-wl="' + esc(it.id) + '" style="min-height:26px;padding:2px 9px;font-size:11.5px;flex-shrink:0">删除</button>' +
                "</div>"
              );
            })
            .join("")
        : '<div style="color:var(--muted);padding:10px 0">暂未添加定向竞品主页 — 点击右上角「⚡ 一键导入 24 家阀门/PE管头部竞品」立即激活 YT / TT / FB / IG 四平台评论截流！</div>') +
      "    </div>" +
      "  </div>" +
      "</div>";

    var saveRfqBtn = hostEl.querySelector("#btnSaveCustomRfqBase");
    if (saveRfqBtn) {
      saveRfqBtn.addEventListener("click", function () {
        var rawVal = ((hostEl.querySelector("#shCustomRfqBase") || {}).value || "").trim();
        var val = rawVal ? safeHref(rawVal) : "";
        if (rawVal && !val) {
          if (w.showToast) w.showToast("⚠️ 自定义落地页域名仅支持 https:// 或 http:// 协议");
          return;
        }
        try {
          if (val) localStorage.setItem("friesgo_custom_rfq_base_v1", val);
          else localStorage.removeItem("friesgo_custom_rfq_base_v1");
        } catch (e) {}
        if (w.showToast) w.showToast(val ? "✅ 已设置独立品牌 RFQ 落地页域名" : "已恢复默认 RFQ 落地页地址");
      });
    }

    var seedPackBtn = hostEl.querySelector("#btnShSeedValvePack");
    if (seedPackBtn) {
      seedPackBtn.addEventListener("click", async function () {
        seedPackBtn.disabled = true;
        seedPackBtn.textContent = "导入中…";
        var resp = await apiCall("POST", "/api/social-harvest/watchlists/seed-valve-pipe");
        seedPackBtn.disabled = false;
        if (w.showToast) {
          w.showToast(resp.ok ? ("✅ " + ((resp.data && resp.data.message) || "已导入 24 家阀门/PE管头部竞品")) : ("导入失败：" + ((resp.data && resp.data.error) || resp.status)));
        }
        if (resp.ok) renderConfigDrawer(hostEl, refreshAll);
      });
    }

    var saveBtn = hostEl.querySelector("#btnShSaveCfg");
    if (saveBtn) {
      saveBtn.addEventListener("click", async function () {
        saveBtn.disabled = true;
        var t1Arr = String((hostEl.querySelector("#shCfgT1") || {}).value || "")
          .split(/[,，\n]/)
          .map(function (x) { return x.trim(); })
          .filter(Boolean);
        var selPlats = Array.prototype.slice.call(hostEl.querySelectorAll(".shCfgPlat:checked")).map(function (c) { return c.value; });
        var resp = await apiCall("PUT", "/api/social-harvest/config", {
          enabled: !!(hostEl.querySelector("#shCfgEnabled") || {}).checked,
          pushplusSTierEnabled: !!(hostEl.querySelector("#shCfgPush") || {}).checked,
          monthlyApifyBudgetUsd: Number((hostEl.querySelector("#shCfgBudget") || {}).value || 15),
          dailyMaxComments: parseInt((hostEl.querySelector("#shCfgMaxC") || {}).value || "600", 10),
          enabledPlatforms: selPlats,
          t1Countries: t1Arr,
        });
        saveBtn.disabled = false;
        if (w.showToast) {
          w.showToast(resp.ok ? "✅ 自动抓取配置与预算上限已保存" : ("保存失败：" + ((resp.data && resp.data.error) || resp.status)));
        }
        if (resp.ok && typeof refreshAll === "function") refreshAll();
      });
    }

    var addWlBtn = hostEl.querySelector("#btnShAddWl");
    if (addWlBtn) {
      addWlBtn.addEventListener("click", async function () {
        var plat = (hostEl.querySelector("#shWlPlat") || {}).value || "youtube";
        var nm = ((hostEl.querySelector("#shWlName") || {}).value || "").trim();
        var url = ((hostEl.querySelector("#shWlUrl") || {}).value || "").trim();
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

  /* ==================== V5.0/V5.1 AI Self-Evolution Console (Bandit + Noise Shield + A/B + Watchlists) ==================== */
  async function renderEvolutionDrawer(hostEl, refreshAll) {
    hostEl.innerHTML = '<div class="card" style="padding:18px;color:var(--muted);font-size:13px">正在加载 V5.0 AI 自进化引擎（Bandit 词库权重、动态去噪黑名单、竞品自动发现与话术 A/B 榜）…</div>';
    var res = await apiCall("GET", "/api/social-evolution/dashboard");
    if (!res.ok || !res.data || !res.data.ok) {
      hostEl.innerHTML = '<div class="card" style="padding:16px;color:var(--danger);font-size:13px">加载 AI 进化控制台失败：' + esc((res.data && res.data.error) || res.status) + "</div>";
      return;
    }
    var k = res.data.kpis || {};
    var arms = res.data.arms || [];
    var rules = res.data.negativeRules || [];
    var variants = res.data.replyVariants || [];
    var wls = res.data.watchlists || [];
    var logs = res.data.logs || [];

    var ARM_PLAT = { youtube: "▶️ YT", tiktok: "🎵 TT", facebook_ads: "📘 FB广告" };
    var ARM_ORIGIN = { builtin: "内置", ai_mutant: "🧬 AI裂变", manual: "👤 人工" };
    var ARM_STATUS = { pinned: "📌 置顶", active: "✅ 活跃", probation: "🧪 试跑", retired: "❄️ 冻结" };

    hostEl.innerHTML =
      '<div class="fg-kpi-strip">' +
      '  <div class="fg-kpi-card"><div class="k">🏆 活跃 / 置顶词</div><div class="v hi">' + esc(k.activeArms || 0) + '</div><div class="d">已置顶保护 ' + esc(k.pinnedArms || 0) + " 条</div></div>" +
      '  <div class="fg-kpi-card"><div class="k">🧬 AI 裂变试跑词</div><div class="v">' + esc(k.probationMutants || 0) + '</div><div class="d">20% 预算自动探索新词</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">❄️ 自动淘汰低效词</div><div class="v">' + esc(k.retiredArms || 0) + '</div><div class="d">连跑无产出自动停损</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">🤖 自动收录竞品</div><div class="v ok">' + esc(k.autoDiscoveredWatchlists || 0) + '</div><div class="d">每 6 小时蹲守同行评论区</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">🛡️ 去噪黑名单</div><div class="v">' + esc(k.activeNegativeRules || 0) + '</div><div class="d">累计拦截噪音 ' + esc(k.totalNoiseBlocked || 0) + " 次</div></div>" +
      '  <div class="fg-kpi-card"><div class="k">💵 单条有效成本</div><div class="v ok">$' + esc(Number(k.costPerAbLeadUsd || 0).toFixed(3)) + '</div><div class="d">Apify 实际单条 A/B 成本</div></div>' +
      "</div>" +

      '<div class="fg-aiops-grid">' +
      '  <div class="card">' +
      '    <h3 style="margin:0 0 8px">🏆 Bandit 词库与 FB 广告库权重榜（前 25 条）</h3>' +
      '    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">' +
      '      <select id="evoArmPlat" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12px">' +
      '        <option value="youtube">▶️ YouTube</option><option value="tiktok">🎵 TikTok</option><option value="facebook_ads">📘 FB广告库</option>' +
      "      </select>" +
      '      <select id="evoArmType" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12px">' +
      '        <option value="keyword">关键词</option><option value="hashtag">标签</option><option value="ad_keyword">广告词</option>' +
      "      </select>" +
      '      <input id="evoArmQuery" type="text" placeholder="新增阀门/PE管道词（如 PE100 SDR11 pipe）" style="flex:1;min-width:150px;padding:5px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
      '      <input id="evoArmLang" type="text" value="en" placeholder="语种" style="width:46px;padding:5px 6px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
      '      <button type="button" class="pill primary" id="btnEvoAddArm" style="min-height:32px;padding:4px 12px;font-size:12px">📌 新增并置顶</button>' +
      "    </div>" +
      '    <div style="display:grid;gap:6px;max-height:380px;overflow-y:auto;font-size:12.5px">' +
      arms
        .slice(0, 25)
        .map(function (a) {
          var isPinned = a.status === "pinned";
          var isRetired = a.status === "retired";
          return (
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface2)">' +
            '  <div style="min-width:0;flex:1">' +
            '    <div style="font-weight:700;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(ARM_PLAT[a.platform] || a.platform) + " · " + esc(a.query_text) + "</div>" +
            '    <div style="font-size:11.5px;color:var(--muted);margin-top:2px">' + esc(String(a.lang || "").toUpperCase()) + " · " + esc(ARM_ORIGIN[a.origin] || a.origin) + " · " + esc(ARM_STATUS[a.status] || a.status) + " ｜ 权重 <b>" + esc(a.bandit_score) + "</b> · 跑" + esc(a.runs_count) + "次 · AB=" + esc(a.ab_leads) + " · 有效=" + esc(a.valid_leads) + " · 噪=" + esc(a.noise_leads) + "</div>" +
            "  </div>" +
            '  <div style="display:flex;gap:4px;flex-shrink:0">' +
            (!isPinned ? '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="pinned" style="min-height:26px;padding:2px 8px;font-size:11.5px">置顶</button>' : '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="active" style="min-height:26px;padding:2px 8px;font-size:11.5px">取消置顶</button>') +
            (!isRetired ? '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="retired" style="min-height:26px;padding:2px 8px;font-size:11.5px">冻结</button>' : '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="active" style="min-height:26px;padding:2px 8px;font-size:11.5px">恢复</button>') +
            "  </div>" +
            "</div>"
          );
        })
        .join("") +
      "    </div>" +
      "  </div>" +

      '  <div style="display:grid;gap:14px">' +
      '    <div class="card">' +
      '      <h3 style="margin:0 0 8px">🛡️ 动态去噪黑名单（一键生效 / 回滚）</h3>' +
      '      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">' +
      '        <input id="evoNegPat" type="text" placeholder="添加屏蔽词（如 aquarium / 汽车气门）" style="flex:1;min-width:140px;padding:5px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
      '        <input id="evoNegReason" type="text" placeholder="原因备注" style="width:120px;padding:5px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
      '        <button type="button" class="pill primary" id="btnEvoAddNeg" style="min-height:32px;padding:4px 10px;font-size:12px">＋ 屏蔽</button>' +
      "      </div>" +
      '      <div style="display:flex;flex-wrap:wrap;gap:6px;font-size:12px">' +
      rules
        .slice(0, 24)
        .map(function (r) {
          var active = r.status === "active";
          return (
            '<span class="fg-chip-soft" style="padding:3px 8px;gap:6px;' + (active ? "" : "opacity:.5") + '">' +
            "  <b>" + esc(r.pattern) + "</b>" +
            '  <span style="color:var(--muted)">(' + esc(r.origin === "ai_evolved" ? "AI" : r.origin === "manual" ? "人工" : "内置") + " · 拦" + esc(r.hit_count) + "次)</span>" +
            '  <button type="button" class="pill" data-evo-neg="' + esc(r.rule_id) + '" data-evo-neg-st="' + (active ? "disabled" : "active") + '" style="min-height:20px;padding:0 6px;font-size:10.5px">' + (active ? "停用" : "启用") + "</button>" +
            "</span>"
          );
        })
        .join("") +
      "      </div>" +
      "    </div>" +

      '    <div class="card">' +
      '      <h3 style="margin:0 0 8px">🧪 破冰话术 A/B 胜率榜</h3>' +
      (variants.length
        ? variants
            .map(function (v) {
              return (
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px dashed var(--line);font-size:12.5px">' +
                "  <b>" + esc(REPLY_VARIANT_LABELS[v.variant_key] || v.variant_key) + "</b>" +
                '  <span style="color:var(--muted)">胜率 <b style="color:var(--orange)">' + esc(v.avg_win_score) + "</b> · 曝" + esc(v.impressions) + " / WA" + esc(v.wa_clicks) + " / 复" + esc(v.copy_clicks) + " / 领" + esc(v.claimed_count) + "</span>" +
                "</div>"
              );
            })
            .join("")
        : '<div style="font-size:12.5px;color:var(--muted)">业务员点击 WhatsApp / 复制首句 / 认领后自动累计 A/B 胜率并动态收敛。</div>') +
      "    </div>" +

      '    <div class="card">' +
      '      <h3 style="margin:0 0 8px">🤖 自动收录竞品池（' + esc(wls.length) + "）</h3>" +
      (wls.length
        ? wls
            .slice(0, 8)
            .map(function (wl) {
              var isAuto = wl.created_by === "auto_discovered";
              var isPaused = wl.status === "paused";
              return (
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 0;border-bottom:1px dashed var(--line);font-size:12.5px">' +
                '  <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + (isAuto ? "🤖" : "👤") + " " + esc(wl.handle_or_name) + ' <span style="color:var(--muted)">(' + esc(wl.total_leads_found) + "条)</span></span>" +
                '  <button type="button" class="pill" data-evo-wl="' + esc(wl.id) + '" data-evo-wl-st="' + (isPaused ? "active" : "paused") + '" style="min-height:24px;padding:1px 8px;font-size:11px;flex-shrink:0">' + (isPaused ? "恢复" : "暂停") + "</button>" +
                "</div>"
              );
            })
            .join("")
        : '<div style="font-size:12.5px;color:var(--muted)">一旦命中高买盘视频或 FB 竞品广告，系统将自动收录同行主页每 6 小时蹲守。</div>') +
      "    </div>" +
      "  </div>" +
      "</div>" +

      (logs.length
        ? '<div class="card" style="margin-top:14px"><h3 style="margin:0 0 8px">📜 最近 AI 自进化周报日志</h3><div style="display:grid;gap:5px;font-size:12.5px;color:var(--muted)">' +
          logs
            .slice(0, 5)
            .map(function (lg) {
              return '<div>• <b style="color:var(--ink)">[' + esc(String(lg.created_at || "").slice(0, 16).replace("T", " ")) + "]</b> " + esc(lg.summary_md) + "</div>";
            })
            .join("") +
          "</div></div>"
        : "");

    var addArmBtn = hostEl.querySelector("#btnEvoAddArm");
    if (addArmBtn) {
      addArmBtn.addEventListener("click", async function () {
        var q = ((hostEl.querySelector("#evoArmQuery") || {}).value || "").trim();
        var plat = (hostEl.querySelector("#evoArmPlat") || {}).value || "youtube";
        var atype = (hostEl.querySelector("#evoArmType") || {}).value || "keyword";
        var lg = ((hostEl.querySelector("#evoArmLang") || {}).value || "en").trim().toLowerCase() || "en";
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

    var addNegBtn = hostEl.querySelector("#btnEvoAddNeg");
    if (addNegBtn) {
      addNegBtn.addEventListener("click", async function () {
        var pat = ((hostEl.querySelector("#evoNegPat") || {}).value || "").trim();
        var reason = ((hostEl.querySelector("#evoNegReason") || {}).value || "").trim();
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

  /* ==================== Master-Detail Lead Inbox Renderer (Full-Page & Modal Compatible) ==================== */
  async function renderInbox(container, opts) {
    opts = opts || {};
    var isFullPage = !!opts.fullPage;
    if (!container) return;

    if (!getAuthToken()) {
      syncSidebarSocialBadge(null);
      renderAuthEmptyState(
        container,
        "请先登录成员账号查看「社媒热盘收件箱」",
        "登录后即可实时处理每 6 小时自动截流并翻译的 7 天内 YouTube / TikTok / Facebook / Instagram 询价评论，一键母语直聊 WhatsApp 或认领进团队公海防撞单。"
      );
      return;
    }

    var drawerButtonsHtml = isFullPage
      ? ""
      : '<button type="button" class="pill" id="btnShToggleEvo" style="min-height:32px;padding:4px 10px;font-size:12.5px">🧠 AI 进化控制台</button>' +
        '<button type="button" class="pill" id="btnShToggleCfg" style="min-height:32px;padding:4px 10px;font-size:12.5px">⚙️ 调度与竞品名单</button>';

    container.innerHTML =
      '<div id="fgShKpiBar" class="fg-kpi-strip">' +
      '  <div class="fg-kpi-card"><div class="k">🔥 A级热盘</div><div class="v hi">…</div><div class="d">高意向优先跟进</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">⚡ B级潜在</div><div class="v">…</div><div class="d">有采购/参数意向</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">📱 含直联触点</div><div class="v ok">…</div><div class="d">WhatsApp / 邮箱 / 官网</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">👁️ 盯防竞品</div><div class="v">…</div><div class="d">自动+人工监控主页</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">💰 Apify 预算</div><div class="v">…</div><div class="d">本月实际消耗</div></div>' +
      "</div>" +

      '<div class="fg-inbox-toolbar">' +
      '  <div class="fg-seg-group" role="tablist" aria-label="线索等级筛选">' +
      '    <button type="button" class="fg-seg-btn' + (state.grade === "" ? " active" : "") + '" data-sh-grade="">A+B 有效</button>' +
      '    <button type="button" class="fg-seg-btn' + (state.grade === "A" ? " active" : "") + '" data-sh-grade="A">🔥 仅 A 级</button>' +
      '    <button type="button" class="fg-seg-btn' + (state.grade === "B" ? " active" : "") + '" data-sh-grade="B">⚡ 仅 B 级</button>' +
      '    <button type="button" class="fg-seg-btn' + (state.grade === "C" ? " active" : "") + '" data-sh-grade="C">🔇 噪音审计</button>' +
      "  </div>" +
      '  <select id="shFltPlat" aria-label="按平台筛选">' +
      '    <option value="">全部平台</option><option value="youtube">▶️ YouTube</option><option value="reddit">🟠 Reddit</option><option value="telegram">✈️ Telegram</option><option value="linkedin">👔 LinkedIn</option><option value="tiktok">🎵 TikTok</option><option value="facebook">📘 Facebook</option><option value="instagram">📸 Instagram</option>' +
      "  </select>" +
      '  <input id="shFltQ" type="text" value="' + esc(state.q) + '" placeholder="搜中文译文、原评论、手机号、国家…" style="flex:1;min-width:150px">' +
      '  <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;color:var(--muted);font-weight:700;cursor:pointer;white-space:nowrap"><input type="checkbox" id="shFltContact"' + (state.hasContact ? " checked" : "") + " style=\"min-height:auto\"> 仅看有直联</label>" +
      '  <button type="button" class="pill primary" id="btnShSearch" style="min-height:34px;padding:4px 13px;font-size:12.5px">查询</button>' +
      '  <button type="button" class="pill" id="btnShReset" style="min-height:34px;padding:4px 10px;font-size:12.5px">重置</button>' +
      drawerButtonsHtml +
      "</div>" +

      (!isFullPage ? '<div id="fgShEvoDrawer" hidden style="margin-bottom:12px"></div><div id="fgShCfgDrawer" hidden style="margin-bottom:12px"></div>' : "") +

      '<div class="fg-inbox-split" id="fgShSplitWrap">' +
      '  <div class="fg-inbox-list-card">' +
      '    <div class="fg-inbox-list-head"><span id="fgShCountLbl">正在加载 7 天内社媒热盘…</span><span>J / K 切换</span></div>' +
      '    <div class="fg-inbox-rows" id="fgShLeadsList"><div style="padding:20px;color:var(--muted);text-align:center">正在拉取最新社媒热盘…</div></div>' +
      "  </div>" +
      '  <div class="fg-inbox-detail" id="fgShDetailPane">' + renderInspectorHtml(null) + "</div>" +
      "</div>";

    var platSel = container.querySelector("#shFltPlat");
    if (platSel) platSel.value = state.platform;

    function bindInspectorActions(detailEl) {
      if (!detailEl) return;
      var backBtn = detailEl.querySelector("button[data-sh-back-list]");
      if (backBtn) {
        backBtn.addEventListener("click", function () {
          var listCard = container.querySelector(".fg-inbox-list-card");
          if (listCard) listCard.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }

      detailEl.querySelectorAll("button[data-sh-claim]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var uid = btn.getAttribute("data-sh-claim");
          btn.disabled = true;
          btn.textContent = "认领中…";
          var cr = await apiCall("POST", "/api/social-harvest/leads/" + encodeURIComponent(uid) + "/claim");
          if (cr.ok) {
            state.leads.forEach(function (x) {
              if (x.lead_uid === uid) x.claimed_company_id = (cr.data && cr.data.companyId) || "claimed";
            });
            if (w.showToast) w.showToast("✅ " + ((cr.data && cr.data.message) || "已认领进团队云端公海"));
            paintQueueAndInspector();
          } else {
            btn.disabled = false;
            btn.textContent = "📥 一键认领进公海";
            if (w.showToast) w.showToast("认领失败：" + ((cr.data && cr.data.error) || cr.status));
          }
        });
      });

      detailEl.querySelectorAll("button[data-sh-fb]").forEach(function (btn) {
        btn.addEventListener("click", async function () {
          var uid = btn.getAttribute("data-sh-fb");
          var val = btn.getAttribute("data-fb-val");
          btn.disabled = true;
          var fr = await apiCall("POST", "/api/social-harvest/leads/" + encodeURIComponent(uid) + "/feedback", { status: val });
          if (fr.ok) {
            if (w.showToast) {
              w.showToast(val === "valid" ? "👍 已标记有效（已实时反哺 Bandit 词库加权）" : "🔇 已折叠该条噪音并反哺 AI 去噪学习");
            }
            // Auto-advance selection to next lead in queue for Superhuman/Apollo-speed triage
            var curIdx = state.leads.findIndex(function (x) { return x.lead_uid === uid; });
            var nextLead = state.leads[curIdx + 1] || state.leads[curIdx - 1] || null;
            state.selectedUid = nextLead ? nextLead.lead_uid : "";
            loadSummaryAndLeads();
          } else {
            btn.disabled = false;
          }
        });
      });

      function _copySafe(txt, msg) {
        if (!txt) return;
        if (w.FG_VALVE_PIPE_PRO && typeof w.FG_VALVE_PIPE_PRO.copyTextSafe === "function") {
          w.FG_VALVE_PIPE_PRO.copyTextSafe(txt, function () {
            if (w.showToast && msg) w.showToast(msg);
          });
          return;
        }
        if (navigator.clipboard && txt) {
          navigator.clipboard.writeText(txt).then(function () {
            if (w.showToast && msg) w.showToast(msg);
          }).catch(function () {});
        }
      }

      detailEl.querySelectorAll("button[data-sh-spintax]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var bodyEl = detailEl.querySelector("#fgShReplyBody");
          var lg = btn.getAttribute("data-sh-lang") || "en";
          if (!bodyEl || !w.FG_WA_GUARD || typeof w.FG_WA_GUARD.rewriteOpeningSpintax !== "function") return;
          var nextTxt = w.FG_WA_GUARD.rewriteOpeningSpintax(bodyEl.textContent || "", lg);
          if (nextTxt) {
            bodyEl.textContent = nextTxt;
            var cpBtn = detailEl.querySelector("button[data-sh-copy]");
            if (cpBtn) cpBtn.setAttribute("data-sh-copy", nextTxt);
            detailEl.querySelectorAll("a[data-sh-wa-track]").forEach(function (waLnk) {
              try {
                var u = new URL(waLnk.href);
                u.searchParams.set("text", nextTxt);
                waLnk.href = u.toString();
              } catch (e) {}
            });
            if (w.showToast) w.showToast("🎲 已智能改写母语首句并同步更新 WhatsApp 直聊内容");
          }
        });
      });

      detailEl.querySelectorAll("button[data-sh-copy]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var bodyEl = detailEl.querySelector("#fgShReplyBody");
          var txt = (bodyEl && bodyEl.textContent) || btn.getAttribute("data-sh-copy") || "";
          var rv = btn.getAttribute("data-sh-rv") || "";
          var lg = btn.getAttribute("data-sh-lang") || "en";
          if (rv) apiCall("POST", "/api/social-evolution/reply-track", { variantKey: rv, lang: lg, action: "copy" }).catch(function () {});
          _copySafe(txt, "✅ 已复制推荐母语首句（已记录话术 A/B 反馈）");
        });
      });

      detailEl.querySelectorAll("button[data-sh-copy-rfq]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var bodyEl = detailEl.querySelector("#fgShReplyBody");
          var baseTxt = (bodyEl && bodyEl.textContent) || "";
          var rfqUrl = btn.getAttribute("data-sh-copy-rfq") || "";
          var rv = btn.getAttribute("data-sh-rv") || "";
          var lg = btn.getAttribute("data-sh-lang") || "en";
          var merged = (baseTxt ? baseTxt + "\n" : "") + "Factory Spec & 24h Quote: " + rfqUrl;
          if (rv) apiCall("POST", "/api/social-evolution/reply-track", { variantKey: rv, lang: lg, action: "copy" }).catch(function () {});
          _copySafe(merged, "🔗 已复制「母语首句 + 专属追踪报价页链接」（买家点开停留≥10秒将微信实时提醒！）");
        });
      });

      detailEl.querySelectorAll("a[data-sh-wa-track]").forEach(function (lnk) {
        lnk.addEventListener("click", function (ev) {
          if (w.FG_WA_GUARD && typeof w.FG_WA_GUARD.getDailyStats === "function") {
            var curSt = w.FG_WA_GUARD.getDailyStats();
            if (curSt.level === "red") {
              var okGo = w.confirm(
                "⚠️ 防封号提醒：今日已通过本设备外发 " + curSt.count + " 条 WhatsApp 陌生首句（建议单号每日 ≤ 15 条）。\n建议切换备用号码，或改用「🔗 复制首句 + 追踪报价页」引流。\n\n确认仍要直接打开 WhatsApp？"
              );
              if (!okGo) {
                ev.preventDefault();
                return;
              }
            }
          }
          var rv = lnk.getAttribute("data-sh-wa-track") || "";
          var lg = lnk.getAttribute("data-sh-lang") || "en";
          if (rv) apiCall("POST", "/api/social-evolution/reply-track", { variantKey: rv, lang: lg, action: "wa_click" }).catch(function () {});
          if (w.FG_WA_GUARD && typeof w.FG_WA_GUARD.recordSend === "function") {
            var nextGuard = w.FG_WA_GUARD.recordSend();
            var pill = detailEl.querySelector("#fgShWaGuardPill");
            if (pill) {
              pill.textContent = nextGuard.badgeText;
              if (nextGuard.level === "red") {
                pill.classList.remove("ok");
                pill.style.color = "var(--danger)";
                pill.style.background = "var(--danger-bg)";
              } else if (nextGuard.level === "yellow") {
                pill.classList.remove("ok");
                pill.style.color = "var(--med)";
                pill.style.background = "var(--med-bg)";
              }
            }
          }
        });
      });
    }

    function paintQueueAndInspector(scrollToDetailOnMobile) {
      var listEl = container.querySelector("#fgShLeadsList");
      var detailEl = container.querySelector("#fgShDetailPane");
      if (!listEl || !detailEl) return;

      if (!state.leads.length) {
        listEl.innerHTML =
          '<div style="padding:26px 16px;color:var(--muted);text-align:center;font-size:13px">当前筛选条件下暂无社媒线索。<br>可切换等级/平台，或前往「🧠 复盘与 AI 进化」查看词库与竞品设置。</div>';
        detailEl.innerHTML = renderInspectorHtml(null);
        return;
      }

      var selected = state.leads.find(function (x) { return x.lead_uid === state.selectedUid; }) || state.leads[0];
      state.selectedUid = selected.lead_uid;

      listEl.innerHTML = state.leads
        .map(function (ld) {
          return renderQueueRow(ld, ld.lead_uid === state.selectedUid);
        })
        .join("");

      detailEl.innerHTML = renderInspectorHtml(selected);
      bindInspectorActions(detailEl);

      listEl.querySelectorAll("[data-sh-select]").forEach(function (rowEl) {
        var selectRow = function () {
          state.selectedUid = rowEl.getAttribute("data-sh-select") || "";
          paintQueueAndInspector(true);
        };
        rowEl.addEventListener("click", selectRow);
        rowEl.addEventListener("keydown", function (ev) {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            selectRow();
          }
        });
      });

      if (scrollToDetailOnMobile && w.innerWidth <= 960) {
        detailEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }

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

      var kpi = container.querySelector("#fgShKpiBar");
      if (kpi && sumRes.ok && sumRes.data && sumRes.data.summary) {
        var s = sumRes.data.summary;
        state.summary = s;
        syncSidebarSocialBadge(s);
        var b = s.budget || {};
        kpi.innerHTML =
          '<div class="fg-kpi-card"><div class="k">🔥 A级热盘</div><div class="v hi">' + esc(s.gradeA) + '</div><div class="d">高意向优先直聊</div></div>' +
          '<div class="fg-kpi-card"><div class="k">⚡ B级潜在</div><div class="v">' + esc(s.gradeB) + '</div><div class="d">有采购/参数意向</div></div>' +
          '<div class="fg-kpi-card"><div class="k">📱 含直联触点</div><div class="v ok">' + esc(s.withContact) + '</div><div class="d">含电话 / 邮箱 / 官网</div></div>' +
          '<div class="fg-kpi-card"><div class="k">👁️ 盯防竞品</div><div class="v">' + esc(s.activeWatchlists) + '</div><div class="d">自动+人工监控主页</div></div>' +
          '<div class="fg-kpi-card"><div class="k">💰 Apify 预算</div><div class="v">$' + esc(Number(b.monthApifySpendUsd || 0).toFixed(2)) + '</div><div class="d">熔断上限 $' + esc(b.monthlyCapUsd || 15) + (b.latestRunAt ? " · " + esc(String(b.latestRunAt).slice(5, 16).replace("T", " ")) : "") + "</div></div>";
      }

      var cntLbl = container.querySelector("#fgShCountLbl");
      var listEl = container.querySelector("#fgShLeadsList");
      if (!listEl) return;

      if (!listRes.ok) {
        if (cntLbl) cntLbl.textContent = "加载失败";
        listEl.innerHTML =
          '<div style="padding:18px;color:var(--danger);font-size:13px">加载失败：' +
          esc((listRes.data && listRes.data.error) || ("HTTP " + listRes.status)) +
          "</div>";
        return;
      }

      state.leads = (listRes.data && listRes.data.leads) || [];
      if (opts.selectUid && state.leads.some(function (x) { return x.lead_uid === opts.selectUid; })) {
        state.selectedUid = opts.selectUid;
        opts.selectUid = "";
      }
      if (cntLbl) {
        cntLbl.innerHTML = "共匹配 <b>" + esc(listRes.data.total || state.leads.length) + "</b> 条 7 天内热盘（意向分 + 直联优先）";
      }
      paintQueueAndInspector(false);
    }

    function applyFilters() {
      state.platform = (container.querySelector("#shFltPlat") || {}).value || "";
      state.hasContact = !!(container.querySelector("#shFltContact") || {}).checked;
      state.q = ((container.querySelector("#shFltQ") || {}).value || "").trim();
      loadSummaryAndLeads();
    }

    container.querySelectorAll("button[data-sh-grade]").forEach(function (gBtn) {
      gBtn.addEventListener("click", function () {
        state.grade = gBtn.getAttribute("data-sh-grade") || "";
        container.querySelectorAll("button[data-sh-grade]").forEach(function (b) {
          b.classList.toggle("active", b === gBtn);
        });
        applyFilters();
      });
    });

    var searchBtn = container.querySelector("#btnShSearch");
    if (searchBtn) searchBtn.addEventListener("click", applyFilters);
    var resetBtn = container.querySelector("#btnShReset");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        state.grade = "";
        state.platform = "";
        state.hasContact = false;
        state.q = "";
        if (platSel) platSel.value = "";
        if (contactCb) contactCb.checked = false;
        if (qInp) qInp.value = "";
        container.querySelectorAll("button[data-sh-grade]").forEach(function (b) {
          b.classList.toggle("active", (b.getAttribute("data-sh-grade") || "") === "");
        });
        loadSummaryAndLeads();
        if (w.showToast) w.showToast("已重置社媒询盘筛选条件");
      });
    }
    if (platSel) platSel.addEventListener("change", applyFilters);
    var contactCb = container.querySelector("#shFltContact");
    if (contactCb) contactCb.addEventListener("change", applyFilters);
    var qInp = container.querySelector("#shFltQ");
    if (qInp) {
      qInp.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter") applyFilters();
      });
    }

    container.querySelectorAll("button[data-sh-open-aiops]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tab = btn.getAttribute("data-sh-open-aiops") || "evolution";
        if (typeof w.navigateTo === "function") {
          w.navigateTo("ai-ops-page", { aiTab: tab });
        }
      });
    });

    var evoBtn = container.querySelector("#btnShToggleEvo");
    var evoHost = container.querySelector("#fgShEvoDrawer");
    if (evoBtn && evoHost) {
      evoBtn.addEventListener("click", function () {
        state.showEvolution = !state.showEvolution;
        evoHost.hidden = !state.showEvolution;
        if (state.showEvolution) renderEvolutionDrawer(evoHost, loadSummaryAndLeads);
      });
    }

    var cfgBtn = container.querySelector("#btnShToggleCfg");
    var cfgHost = container.querySelector("#fgShCfgDrawer");
    if (cfgBtn && cfgHost) {
      cfgBtn.addEventListener("click", function () {
        state.showConfig = !state.showConfig;
        cfgHost.hidden = !state.showConfig;
        if (state.showConfig) renderConfigDrawer(cfgHost, loadSummaryAndLeads);
      });
    }

    // Store step-navigation callback for j/k keyboard shortcuts
    w._fgSocialStep = function (delta) {
      if (!state.leads.length) return;
      var idx = state.leads.findIndex(function (x) { return x.lead_uid === state.selectedUid; });
      if (idx < 0) idx = 0;
      var nextIdx = Math.max(0, Math.min(state.leads.length - 1, idx + delta));
      if (nextIdx === idx && state.leads[idx]) return;
      state.selectedUid = state.leads[nextIdx].lead_uid;
      paintQueueAndInspector(false);
      var activeRow = container.querySelector('.fg-inbox-row[data-sh-select="' + state.selectedUid.replace(/"/g, '\\"') + '"]');
      if (activeRow && activeRow.scrollIntoView) activeRow.scrollIntoView({ block: "nearest" });
    };

    loadSummaryAndLeads();
  }

  /* ==================== Full-Page 3-Tab AI Ops & ROI Console (#ai-ops-page) ==================== */
  async function renderAiOpsPage(container, initialTab) {
    if (!container) return;
    if (initialTab && ["evolution", "roi", "settings"].indexOf(initialTab) >= 0) {
      state.aiOpsTab = initialTab;
    }

    if (!getAuthToken()) {
      renderAuthEmptyState(
        container,
        "请先登录成员账号进入「复盘与 AI 进化中心」",
        "登录后可管理 Bandit 高产词库、动态去噪黑名单、破冰话术 A/B 胜率、多平台/25 语种 ROI 复盘，以及 T1 国家调度与竞品监控主页。"
      );
      return;
    }

    container.innerHTML =
      '<div class="fg-aiops-tabs" role="tablist" aria-label="AI 进化与复盘模块">' +
      '  <button type="button" class="fg-aiops-tab' + (state.aiOpsTab === "evolution" ? " active" : "") + '" data-aiops-tab="evolution">🧠 AI 自进化引擎</button>' +
      '  <button type="button" class="fg-aiops-tab' + (state.aiOpsTab === "roi" ? " active" : "") + '" data-aiops-tab="roi">📊 渠道与语种 ROI 复盘</button>' +
      '  <button type="button" class="fg-aiops-tab' + (state.aiOpsTab === "settings" ? " active" : "") + '" data-aiops-tab="settings">⚙️ 自动抓取与竞品设置</button>' +
      "</div>" +
      '<div id="fgAiOpsBody"></div>';

    var bodyEl = container.querySelector("#fgAiOpsBody");

    function mountActiveTab() {
      container.querySelectorAll("button[data-aiops-tab]").forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-aiops-tab") === state.aiOpsTab);
      });
      if (state.aiOpsTab === "evolution") {
        renderEvolutionDrawer(bodyEl, mountActiveTab);
      } else if (state.aiOpsTab === "roi") {
        if (w.FG_ROI_UI && typeof w.FG_ROI_UI.renderRoiTab === "function") {
          w.FG_ROI_UI.renderRoiTab(bodyEl);
        } else {
          bodyEl.innerHTML = '<div class="card" style="padding:18px;color:var(--muted)">正在加载多渠道 ROI 复盘模块…</div>';
        }
      } else {
        renderConfigDrawer(bodyEl, mountActiveTab);
      }
    }

    container.querySelectorAll("button[data-aiops-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.aiOpsTab = btn.getAttribute("data-aiops-tab") || "evolution";
        mountActiveTab();
      });
    });

    mountActiveTab();
  }

  /* ==================== Home Dashboard Top-3 Social Hot Leads Preview + Sidebar Badge ==================== */
  var _homePreviewToken = "";
  async function renderHomePreview(container) {
    if (!container) return;
    var tok = getAuthToken();
    if (!tok) {
      _homePreviewToken = "";
      syncSidebarSocialBadge(null);
      container.innerHTML =
        '<div class="home-empty" style="padding:14px 8px 6px">' +
        '  <b>7 天内社媒热盘已就绪</b>' +
        '  <span>登录团队成员账号后，系统自动汇总最新 YouTube / TikTok / Facebook / Instagram 高意向阀门、PE管道及工业品询盘。</span>' +
        '  <div class="home-empty-acts"><button type="button" class="pill primary" data-home-sh-login="1" style="min-height:32px;padding:4px 12px;font-size:12.5px">🔑 成员登录查看热盘</button></div>' +
        "</div>";
      var lb = container.querySelector("button[data-home-sh-login]");
      if (lb) {
        lb.addEventListener("click", function () {
          var trigger = d.getElementById("btnCloudAuth") || d.getElementById("btnFooterCloudAuth");
          if (trigger) trigger.click();
        });
      }
      return;
    }

    if (_homePreviewToken === tok && container.getAttribute("data-loaded") === "1") return;
    _homePreviewToken = tok;
    container.innerHTML = '<div style="padding:10px 0;color:var(--muted);font-size:12.5px">正在拉取最新 7 天社媒热盘…</div>';

    try {
      var [sumRes, listRes] = await Promise.all([
        apiCall("GET", "/api/social-harvest/summary"),
        apiCall("GET", "/api/social-harvest/leads?limit=3"),
      ]);
      if (sumRes.ok && sumRes.data && sumRes.data.summary) {
        state.summary = sumRes.data.summary;
        syncSidebarSocialBadge(state.summary);
      }
      var leads = (listRes.ok && listRes.data && listRes.data.leads) || [];
      container.setAttribute("data-loaded", "1");
      var sSum = state.summary || {};
      var totalAb = Number(sSum.gradeA || 0) + Number(sSum.gradeB || 0);
      var processed = Math.min(totalAb, Number(sSum.feedbackValid || 0) + Number(sSum.feedbackNoise || 0) + Number(sSum.claimedCount || 0));
      var pct = totalAb > 0 ? Math.min(100, Math.round((processed / totalAb) * 100)) : 0;
      var progressHtml = totalAb > 0
        ? '<div id="fgHomeFlywheelBar" style="margin-bottom:8px;padding:7px 9px;border-radius:8px;background:var(--surface2);border:1px solid var(--line);font-size:11.5px">' +
          '  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:6px">' +
          '    <span style="font-weight:700;color:var(--brown)">🎯 热盘清零 &amp; AI 飞轮喂料进度</span>' +
          '    <span style="color:var(--muted)">已质检/认领 <b>' + esc(processed) + "/" + esc(totalAb) + "</b> (" + pct + "%)</span>" +
          "  </div>" +
          '  <div style="height:6px;border-radius:999px;background:var(--line);overflow:hidden"><div style="height:100%;width:' + pct + '%;background:var(--orange);transition:width .25s"></div></div>' +
          "</div>"
        : "";
      if (!leads.length) {
        container.innerHTML =
          progressHtml +
          '<div style="padding:12px 0;color:var(--muted);font-size:13px">暂无待处理社媒热盘（系统每 6 小时自动抓取 7 天内新评）。</div>';
        return;
      }
      container.innerHTML =
        progressHtml +
        leads
          .map(function (ld) {
          var g = ld.intent_grade || "B";
          var hasC = !!(ld.contact_whatsapp || ld.contact_phone || ld.contact_email);
          return (
            '<div class="fg-home-social-item" data-home-open-uid="' + esc(ld.lead_uid) + '">' +
            '  <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11.5px;color:var(--muted);flex-wrap:wrap">' +
            '    <div style="display:flex;align-items:center;gap:6px">' +
            '      <span class="fg-grade-dot grade-' + esc(g) + '">' + esc(g) + " · " + esc(ld.intent_score || 0) + "</span>" +
            "      <span>" + esc(PLAT_SHORT[ld.platform] || ld.platform) + "</span>" +
            '      <b style="color:var(--ink)">' + esc(ld.country_cn || ld.country_en || "海外") + "</b>" +
            (hasC ? '<span class="fg-chip-soft ok">📱 含直联</span>' : "") +
            "    </div>" +
            "    <span>" + esc(formatRelativeAge(ld.published_at || ld.first_seen_at)) + "</span>" +
            "  </div>" +
            '  <div style="font-size:13px;font-weight:700;color:var(--ink);line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">' + esc(ld.comment_zh || ld.comment_text) + "</div>" +
            "</div>"
          );
        })
        .join("");

      container.querySelectorAll("[data-home-open-uid]").forEach(function (item) {
        item.addEventListener("click", function () {
          var uid = item.getAttribute("data-home-open-uid") || "";
          if (typeof w.navigateTo === "function") {
            w.navigateTo("social-inbox-page", { selectUid: uid });
          }
        });
      });
    } catch (e) {
      container.innerHTML = '<div style="padding:10px 0;color:var(--muted);font-size:12.5px">暂未连接到云端社媒接口，点击右上角进入热盘重试。</div>';
    }
  }

  /* ==================== Global Keyboard Navigation (J/K in Social Inbox) & Cloud Auth Sync ==================== */
  d.addEventListener("keydown", function (ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    var tag = (ev.target && ev.target.tagName) || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || (ev.target && ev.target.isContentEditable)) return;
    var pageEl = d.getElementById("social-inbox-page");
    if (!pageEl || !pageEl.classList.contains("fg-active")) return;
    if (ev.key === "j" || ev.key === "J") {
      if (typeof w._fgSocialStep === "function") w._fgSocialStep(1);
    } else if (ev.key === "k" || ev.key === "K") {
      if (typeof w._fgSocialStep === "function") w._fgSocialStep(-1);
    }
  });

  function bootstrapAutoSocial() {
    var spBox = d.getElementById("homeSocialPreview");
    if (spBox) renderHomePreview(spBox);

    if (w.FG_CLOUD && typeof w.FG_CLOUD.subscribe === "function") {
      w.FG_CLOUD.subscribe(function () {
        _homePreviewToken = "";
        var sp = d.getElementById("homeSocialPreview");
        if (sp) {
          sp.removeAttribute("data-loaded");
          renderHomePreview(sp);
        }
        var shSec = d.getElementById("social-inbox-page");
        if (shSec && shSec.classList.contains("fg-active")) {
          renderInbox(d.getElementById("fgSocialInboxHost"), { fullPage: true });
        }
        var aoSec = d.getElementById("ai-ops-page");
        if (aoSec && aoSec.classList.contains("fg-active")) {
          renderAiOpsPage(d.getElementById("fgAiOpsHost"));
        }
      });
    }
  }

  if (d.readyState === "loading") {
    d.addEventListener("DOMContentLoaded", bootstrapAutoSocial);
  } else {
    bootstrapAutoSocial();
  }

  w.FG_AUTO_SOCIAL = {
    VERSION: "5.0.0-flywheel",
    UI_VERSION: "5.1.0-saas-inbox",
    renderTab: function (container) {
      return renderInbox(container, { fullPage: false });
    },
    renderPage: function (container, opts) {
      return renderInbox(container, Object.assign({ fullPage: true }, opts || {}));
    },
    renderAiOpsPage: renderAiOpsPage,
    renderHomePreview: renderHomePreview,
  };
})(window, document);
