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
    youtube: "▶️ YouTube",
    tiktok: "🎵 TikTok",
    facebook: "📘 Facebook",
    instagram: "📸 Instagram",
    linkedin: "👔 LinkedIn",
    reddit: "🟠 Reddit",
    telegram: "✈️ Telegram",
  };

  var GRADE_LABELS = {
    A: "高意向线索",
    B: "潜在客户",
    C: "无效内容",
  };

  var GRADE_SHORT = {
    A: "高意向",
    B: "潜在",
    C: "无效",
  };

  var WATCHLIST_SOURCE_LABELS = {
    apify_linkedin: "LinkedIn 自动收集",
    scrapecreators_tiktok: "TikTok 自动收集",
    apify_tiktok: "TikTok 自动收集",
    apify_facebook: "Facebook 自动收集",
    apify_instagram: "Instagram 自动收集",
    apify_youtube: "YouTube 自动收集",
  };

  function formatWatchlistChip(rawHandle, platform) {
    var h = String(rawHandle || "").trim();
    if (!h) return "";
    var low = h.toLowerCase();
    if (WATCHLIST_SOURCE_LABELS[low]) {
      return '<span class="fg-chip-soft">📌 来源：' + esc(WATCHLIST_SOURCE_LABELS[low]) + "</span>";
    }
    if (/^(apify|scrapecreators|auto|scraper|crawler|harvester)[_-]/i.test(low)) {
      var platTxt = PLAT_LABELS[platform] ? PLAT_LABELS[platform].replace(/^[^\w]+/, "") : "社媒";
      return '<span class="fg-chip-soft">📌 来源：' + esc(platTxt) + " 自动收集</span>";
    }
    return '<span class="fg-chip-soft">👁️ 同行：' + esc(h) + "</span>";
  }

  var REPLY_VARIANT_LABELS = {
    spec_expert: "🧪 参数切入型",
    factory_direct: "🧪 工厂直发价型",
    pain_switcher: "🧪 替代同行型",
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
        el.title = "7天内社媒询盘：高意向 " + aCnt + " 条 / 潜在客户 " + Number((summary && summary.gradeB) || 0) + " 条";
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
    if (ld.claimed_company_id) chips.push('<span class="fg-chip-soft ok">✅ 已入库</span>');
    else if (ld.feedback_status === "valid") chips.push('<span class="fg-chip-soft ok">👍 有效</span>');

    return (
      '<div class="fg-inbox-row' + (isActive ? " active" : "") + '" data-sh-select="' + esc(ld.lead_uid) + '" role="button" tabindex="0">' +
      '  <div class="fg-inbox-row-top">' +
      '    <div style="display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap">' +
      '      <span class="fg-grade-dot grade-' + esc(grade) + '">' + esc(GRADE_SHORT[grade] || grade) + " · " + esc(ld.intent_score || 0) + "分</span>" +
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
        '  <div style="font-weight:800;color:var(--brown);margin-bottom:4px">点击左侧任意社媒询盘查看详情</div>' +
        '  <div style="font-size:12.5px">支持直接发当地语 WhatsApp、一键转入团队客户库，或标记有效/无效帮系统越筛越准。</div>' +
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
          esc("用当地语发 WhatsApp（" + wi.formatted + (wi.autoAddedCc ? " · 已自动补国际区号" : "") + "）") +
          '" style="min-height:36px;padding:7px 14px;border-radius:var(--r-sm)">💬 发 WhatsApp（当地语）</a>';
      }
    }

    var claimBtn = ld.claimed_company_id
      ? '<span class="fg-chip-soft ok" style="min-height:36px;padding:7px 14px;font-size:13px;border-radius:var(--r-sm)">✅ 已在客户库</span>'
      : '<button type="button" class="pill primary" data-sh-claim="' + esc(ld.lead_uid) + '" style="min-height:36px;padding:7px 14px;border-radius:var(--r-sm)">📥 转入客户库</button>';

    var postTitleZh = meta.postTitleZh || "";
    var postDisplay = postTitleZh
      ? "<b>" + esc(postTitleZh) + "</b>" + (ld.post_title ? '<div style="font-size:12px;color:var(--muted);margin-top:2px">' + esc(ld.post_title) + "</div>" : "")
      : (ld.post_title ? "<b>" + esc(ld.post_title) + "</b>" : "");

    var signalChips = [];
    if (ld.product_category === "valve_pipe") signalChips.push('<span class="fg-chip-soft hi">🔧 阀门/PE管道优先</span>');
    if (meta.replyCount === 0) signalChips.push('<span class="fg-chip-soft ok">⚡ 原厂家未回复</span>');
    if (meta.signalKind === "pain_point") signalChips.push('<span class="fg-chip-soft" style="color:var(--danger);background:var(--danger-bg)">🎯 对同行不满意</span>');
    if (ld.watchlist_handle) {
      var wlChip = formatWatchlistChip(ld.watchlist_handle, ld.platform);
      if (wlChip) signalChips.push(wlChip);
    }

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
        (meta.emailMxValid ? ' <span class="fg-chip-soft ok" style="margin-left:4px">✅ 邮箱有效（MX）</span>' : "") + "</div>"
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
    if (meta.bioEnriched) enrichChips.push('<span class="fg-chip-soft ok">🔗 主页已提取号码</span>');
    if (meta.websiteEnriched) enrichChips.push('<span class="fg-chip-soft">🌐 已核查官网信息</span>');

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
      '<div style="font-size:12.5px;color:var(--muted);margin-bottom:8px">暂未提取到公开电话/邮箱 — 可发带追踪的询价页链接引流，或快速查对方公司联系方式：</div>' +
      '<div class="pills" style="margin:0;gap:6px">' +
      '  <a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=' + encodeURIComponent(buyerQuery + " email OR whatsapp") + '" style="min-height:28px;padding:2px 9px;font-size:11.5px">🔎 Google反查公司/邮箱</a>' +
      '  <a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.linkedin.com/search/results/all/?keywords=' + encodeURIComponent(buyerQuery) + '" style="min-height:28px;padding:2px 9px;font-size:11.5px">👔 LinkedIn找采购</a>' +
      '  <a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/' + encodeURIComponent(buyerQuery) + '" style="min-height:28px;padding:2px 9px;font-size:11.5px">🗺️ 地图查官网电话</a>' +
      (safeTrackedRfqHref ? ('  <a class="pill" target="_blank" rel="noopener noreferrer" href="' + esc(safeTrackedRfqHref) + '" style="min-height:28px;padding:2px 9px;font-size:11.5px">🎯 预览询价页（RFQ）</a>') : '') +
      "</div>";

    var waGuardHtml = "";
    if (w.FG_WA_GUARD && typeof w.FG_WA_GUARD.getDailyStats === "function") {
      var wg = w.FG_WA_GUARD.getDailyStats();
      var wgCls = wg.level === "red" ? "color:var(--danger);background:var(--danger-bg)" : wg.level === "yellow" ? "color:var(--med);background:var(--med-bg)" : "";
      waGuardHtml = '<span class="fg-chip-soft' + (wg.level === "green" ? " ok" : "") + '" id="fgShWaGuardPill" style="min-height:36px;padding:6px 12px;border-radius:var(--r-sm);font-size:12.5px;' + wgCls + '">' + esc(wg.badgeText) + "</span>";
    }

    var fbHtml =
      ld.feedback_status === "valid"
        ? '<span class="fg-chip-soft ok" style="padding:4px 10px">👍 已标记为真实需求</span>'
        : ld.feedback_status && ld.feedback_status.indexOf("noise_") === 0
        ? '<span class="fg-chip-soft" style="padding:4px 10px">🔇 已标记为无效内容</span>'
        : '<div class="pills" style="margin:0;gap:6px">' +
          '  <button type="button" class="pill" data-sh-fb="' + esc(ld.lead_uid) + '" data-fb-val="valid" style="min-height:30px;padding:3px 10px;font-size:12px">👍 真实需求</button>' +
          '  <button type="button" class="pill" data-sh-fb="' + esc(ld.lead_uid) + '" data-fb-val="noise_competitor" style="min-height:30px;padding:3px 10px;font-size:12px">👎 同行</button>' +
          '  <button type="button" class="pill" data-sh-fb="' + esc(ld.lead_uid) + '" data-fb-val="noise_retail" style="min-height:30px;padding:3px 10px;font-size:12px">👎 零售散户</button>' +
          "</div>";

    return (
      '<button type="button" class="pill fg-mobile-back-list" data-sh-back-list="1" style="margin-bottom:10px;min-height:30px;padding:3px 10px;font-size:12px">↑ 返回询盘列表</button>' +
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
      '  <div class="fg-detail-box-lbl"><span>📇 联系方式与官网信息</span>' + (enrichChips.length ? '<span style="display:flex;gap:5px;flex-wrap:wrap">' + enrichChips.join("") + "</span>" : "") + "</div>" +
      (contactRows.length
        ? '<div style="display:grid;gap:5px;font-size:13px">' + contactRows.join("") + "</div>"
        : reverseLookupHtml) +
      "</div>" +

      (ld.suggested_reply
        ? '<div class="fg-detail-box" style="background:var(--orange-soft);border-color:color-mix(in srgb,var(--orange) 26%,var(--line))">' +
          '  <div class="fg-detail-box-lbl">' +
          '    <span style="color:var(--high)">✨ 建议首条联系消息（当地语）' + (rvKey && REPLY_VARIANT_LABELS[rvKey] ? " · " + esc(REPLY_VARIANT_LABELS[rvKey]) : "") + "</span>" +
          '    <div style="display:flex;gap:5px;flex-wrap:wrap">' +
          '      <button type="button" class="pill" data-sh-spintax="1" data-sh-lang="' + esc(rvLang) + '" style="min-height:26px;padding:2px 9px;font-size:11.5px">🔄 换一种说法</button>' +
          '      <button type="button" class="pill" data-sh-copy="' + esc(ld.suggested_reply) + '" data-sh-rv="' + esc(rvKey) + '" data-sh-lang="' + esc(rvLang) + '" style="min-height:26px;padding:2px 9px;font-size:11.5px">📋 复制消息</button>' +
          '      <button type="button" class="pill primary" data-sh-copy-rfq="' + esc(trackedRfqUrl) + '" data-sh-rv="' + esc(rvKey) + '" data-sh-lang="' + esc(rvLang) + '" style="min-height:26px;padding:2px 9px;font-size:11.5px">🔗 复制消息 + 询价页链接</button>' +
          "    </div>" +
          "  </div>" +
          '  <div id="fgShReplyBody" style="font-size:13px;color:var(--ink);line-height:1.55;white-space:pre-wrap">' + esc(ld.suggested_reply) + "</div>" +
          "</div>"
        : "") +

      '<div class="fg-detail-triage">' +
      '  <span style="font-size:12px;color:var(--muted);font-weight:700">标记是否有效（帮系统越筛越准）：</span>' +
      fbHtml +
      "</div>"
    );
  }

  /* ==================== Settings & Watchlists Panel (Used in AI Ops Tab 3 & Modal Drawer) ==================== */
  async function renderConfigDrawer(hostEl, refreshAll) {
    hostEl.innerHTML = '<div class="card" style="padding:18px;color:var(--muted);font-size:13px">正在加载重点国家调度与同行关注名单…</div>';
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
      '    <h3 style="margin:0 0 10px">⚙️ 自动收集计划与费用上限</h3>' +
      '    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin-bottom:12px;font-size:13px">' +
      '      <label class="chk-row" style="padding:8px 10px;margin:0"><input type="checkbox" id="shCfgEnabled"' + (cfg.enabled ? " checked" : "") + "> <span><b>每 6 小时自动收集</b><br>自动寻找 7 天内新询价评论</span></label>" +
      '      <label class="chk-row" style="padding:8px 10px;margin:0"><input type="checkbox" id="shCfgPush"' + (cfg.pushplusSTierEnabled ? " checked" : "") + "> <span><b>高意向线索推送个人微信</b><br>有高质量询盘立即微信提醒</span></label>" +
      "    </div>" +
      '    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:12px;font-size:12.5px">' +
      '      <div><label style="display:block;font-weight:700;color:var(--muted);margin-bottom:4px">每月自动收集费用上限（超额自动暂停，USD）</label><input id="shCfgBudget" type="number" step="1" min="0" max="500" value="' + esc(cfg.monthlyApifyBudgetUsd) + '" style="width:100%;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)"></div>' +
      '      <div><label style="display:block;font-weight:700;color:var(--muted);margin-bottom:4px">每天最多扫描评论条数</label><input id="shCfgMaxC" type="number" step="50" min="20" max="5000" value="' + esc(cfg.dailyMaxComments) + '" style="width:100%;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)"></div>' +
      "    </div>" +
      '    <div style="font-size:12.5px;margin-bottom:12px"><div style="font-weight:700;color:var(--muted);margin-bottom:5px">开启自动收集的平台（YouTube / Reddit / Telegram / LinkedIn 免费）：</div><div style="display:flex;gap:12px;flex-wrap:wrap">' +
      ["youtube", "reddit", "telegram", "linkedin", "tiktok", "facebook", "instagram"]
        .map(function (pl) {
          return '<label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" class="shCfgPlat" value="' + pl + '"' + (plats.indexOf(pl) >= 0 ? " checked" : "") + "> " + esc(PLAT_LABELS[pl]) + "</label>";
        })
        .join("") +
      "    </div></div>" +
      '    <div style="font-size:12.5px;margin-bottom:12px"><div style="font-weight:700;color:var(--muted);margin-bottom:5px">每日重点收集国家（当前 ' + (cfg.t1Countries || []).length + " 国，英文逗号分隔）：</div>" +
      '      <textarea id="shCfgT1" rows="3" style="width:100%;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' + esc(t1Text) + "</textarea>" +
      "    </div>" +
      '    <details class="adv-drawer" style="margin-bottom:12px;border:1px dashed var(--line);border-radius:9px;background:var(--surface2)">' +
      '      <summary style="padding:9px 10px;font-size:12.5px;font-weight:700;color:var(--brown);cursor:pointer">⚙️ 管理员高级设置（自定义询价页网址与发信接口）</summary>' +
      '      <div style="padding:8px 10px 10px;border-top:1px dashed var(--line);font-size:12.5px">' +
      '        <div style="font-weight:700;color:var(--brown);margin-bottom:4px">🌐 自定义客户询价页（RFQ）网址（选填，留空使用系统默认地址）</div>' +
      '        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">' +
      '          <input id="shCustomRfqBase" type="url" value="' + esc(customRfqBase) + '" placeholder="例如：https://rfq.yourbrand.com/rfq.html" style="flex:1;min-width:180px;padding:5px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12px">' +
      '          <button type="button" class="pill" id="btnSaveCustomRfqBase" style="min-height:30px;padding:2px 10px;font-size:12px">保存网址</button>' +
      "        </div>" +
      '        <div style="font-size:11.5px;color:var(--muted)">备用发信邮箱接口（Resend / Brevo）：' +
      (outConfigured
        ? '<b style="color:var(--good)">✅ 已启用（' + esc(outRes.data.provider || "接口") + " · 今日已发 " + esc(outRes.data.dailyUsed || 0) + "/" + esc(outRes.data.dailyLimit || 20) + " 封）</b>"
        : '<b style="color:var(--med)">⏳ 未配置（管理员在服务器配置备用发信域名与密钥后即可站内直发并看打开率）</b>') +
      "</div>" +
      "      </div>" +
      "    </details>" +
      '    <div class="pills" style="gap:8px;margin-top:4px">' +
      '      <button type="button" class="pill primary" id="btnShSaveCfg">💾 保存设置（仅管理员）</button>' +
      '      <span class="meta-pill">本月自动收集已花：<b>$' + esc(Number(budget.monthApifySpendUsd || 0).toFixed(2)) + "</b> / $" + esc(cfg.monthlyApifyBudgetUsd) + "</span>" +
      "    </div>" +
      "  </div>" +

      '  <div class="card">' +
      '    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">' +
      '      <h3 style="margin:0">👁️ 关注的同行主页清单（' + wls.length + "）</h3>" +
      '      <button type="button" class="pill primary" id="btnShSeedValvePack" style="min-height:30px;padding:3px 11px;font-size:12px">⚡ 一键导入 24 家阀门/PE管头部同行</button>' +
      "    </div>" +
      '    <div style="display:grid;gap:8px;margin-bottom:12px">' +
      '      <div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '        <select id="shWlPlat" style="min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
      '          <option value="youtube">▶️ YouTube（免费）</option><option value="telegram">✈️ Telegram 频道（免费）</option><option value="tiktok">🎵 TikTok</option><option value="facebook">📘 Facebook</option><option value="instagram">📸 Instagram</option>' +
      "        </select>" +
      '        <input id="shWlName" type="text" placeholder="同行名称（如 XX Valve Factory）" style="flex:1;min-width:140px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
      "      </div>" +
      '      <div style="display:flex;gap:6px;flex-wrap:wrap">' +
      '        <input id="shWlUrl" type="url" placeholder="粘贴主页/视频/帖子链接 https://..." style="flex:1;min-width:180px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
      '        <button type="button" class="pill primary" id="btnShAddWl" style="min-height:34px;padding:4px 12px;font-size:12.5px">＋ 添加关注</button>' +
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
        : '<div style="color:var(--muted);padding:10px 0">暂未添加关注的同行主页 — 点击右上角「⚡ 一键导入 24 家阀门/PE管头部同行」即可开始关注 YouTube / TikTok / Facebook / Instagram 同行评论区！</div>') +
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
        if (w.showToast) w.showToast(val ? "✅ 已保存自定义询价页（RFQ）网址" : "已恢复默认询价页网址");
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
          w.showToast(resp.ok ? ("✅ " + ((resp.data && resp.data.message) || "已导入 24 家阀门/PE管头部同行")) : ("导入失败：" + ((resp.data && resp.data.error) || resp.status)));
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
          w.showToast(resp.ok ? "✅ 自动收集计划与费用上限已保存" : ("保存失败：" + ((resp.data && resp.data.error) || resp.status)));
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
          if (w.showToast) w.showToast("请先粘贴同行主页或视频/帖子链接");
          return;
        }
        addWlBtn.disabled = true;
        var resp = await apiCall("POST", "/api/social-harvest/watchlists", { platform: plat, handleOrName: nm, profileUrl: url, tier: "T1" });
        addWlBtn.disabled = false;
        if (w.showToast) {
          w.showToast(resp.ok ? "✅ 已加入关注同行名单" : ("添加失败：" + ((resp.data && resp.data.error) || resp.status)));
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
    hostEl.innerHTML = '<div class="card" style="padding:18px;color:var(--muted);font-size:13px">正在加载搜索关键词排行、屏蔽词清单与话术回复率数据…</div>';
    var res = await apiCall("GET", "/api/social-evolution/dashboard");
    if (!res.ok || !res.data || !res.data.ok) {
      hostEl.innerHTML = '<div class="card" style="padding:16px;color:var(--danger);font-size:13px">加载词库优化数据失败：' + esc((res.data && res.data.error) || res.status) + "</div>";
      return;
    }
    var k = res.data.kpis || {};
    var arms = res.data.arms || [];
    var rules = res.data.negativeRules || [];
    var variants = res.data.replyVariants || [];
    var wls = res.data.watchlists || [];
    var logs = res.data.logs || [];

    var ARM_PLAT = { youtube: "▶️ YouTube", tiktok: "🎵 TikTok", facebook_ads: "📘 Facebook 广告" };
    var ARM_ORIGIN = { builtin: "系统内置", ai_mutant: "✨ 系统推荐", manual: "👤 手动添加" };
    var ARM_STATUS = { pinned: "📌 置顶", active: "✅ 启用中", probation: "🧪 测试中", retired: "❄️ 已停用" };

    hostEl.innerHTML =
      '<div class="fg-kpi-strip">' +
      '  <div class="fg-kpi-card"><div class="k">🏆 启用 / 置顶关键词</div><div class="v hi">' + esc(k.activeArms || 0) + '</div><div class="d">已置顶保护 ' + esc(k.pinnedArms || 0) + " 条</div></div>" +
      '  <div class="fg-kpi-card"><div class="k">✨ 系统试跑新词</div><div class="v">' + esc(k.probationMutants || 0) + '</div><div class="d">用少量预算自动测试新词</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">❄️ 自动停用低效词</div><div class="v">' + esc(k.retiredArms || 0) + '</div><div class="d">连续无线索自动停用</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">🤖 自动发现同行主页</div><div class="v ok">' + esc(k.autoDiscoveredWatchlists || 0) + '</div><div class="d">每 6 小时检查同行评论区</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">🛡️ 自动屏蔽词</div><div class="v">' + esc(k.activeNegativeRules || 0) + '</div><div class="d">累计过滤无效内容 ' + esc(k.totalNoiseBlocked || 0) + " 次</div></div>" +
      '  <div class="fg-kpi-card"><div class="k">💵 单条有效成本</div><div class="v ok">$' + esc(Number(k.costPerAbLeadUsd || 0).toFixed(3)) + '</div><div class="d">每条有效询盘平均花费</div></div>' +
      "</div>" +

      '<div class="fg-aiops-grid">' +
      '  <div class="card">' +
      '    <h3 style="margin:0 0 8px">🏆 搜索关键词与 Facebook 广告词效果榜（前 25 条）</h3>' +
      '    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">' +
      '      <select id="evoArmPlat" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12px">' +
      '        <option value="youtube">▶️ YouTube</option><option value="tiktok">🎵 TikTok</option><option value="facebook_ads">📘 Facebook 广告库</option>' +
      "      </select>" +
      '      <select id="evoArmType" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12px">' +
      '        <option value="keyword">关键词</option><option value="hashtag">标签</option><option value="ad_keyword">广告词</option>' +
      "      </select>" +
      '      <input id="evoArmQuery" type="text" placeholder="新增阀门/PE管道关键词（如 PE100 SDR11 pipe）" style="flex:1;min-width:150px;padding:5px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">' +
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
            '    <div style="font-size:11.5px;color:var(--muted);margin-top:2px">' + esc(String(a.lang || "").toUpperCase()) + " · " + esc(ARM_ORIGIN[a.origin] || a.origin) + " · " + esc(ARM_STATUS[a.status] || a.status) + " ｜ 效果分 <b>" + esc(a.bandit_score) + "</b> · 已跑" + esc(a.runs_count) + "次 · 线索=" + esc(a.ab_leads) + " · 有效=" + esc(a.valid_leads) + " · 无效=" + esc(a.noise_leads) + "</div>" +
            "  </div>" +
            '  <div style="display:flex;gap:4px;flex-shrink:0">' +
            (!isPinned ? '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="pinned" style="min-height:26px;padding:2px 8px;font-size:11.5px">置顶</button>' : '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="active" style="min-height:26px;padding:2px 8px;font-size:11.5px">取消置顶</button>') +
            (!isRetired ? '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="retired" style="min-height:26px;padding:2px 8px;font-size:11.5px">停用</button>' : '<button type="button" class="pill" data-evo-arm="' + esc(a.arm_id) + '" data-evo-st="active" style="min-height:26px;padding:2px 8px;font-size:11.5px">恢复</button>') +
            "  </div>" +
            "</div>"
          );
        })
        .join("") +
      "    </div>" +
      "  </div>" +

      '  <div style="display:grid;gap:14px">' +
      '    <div class="card">' +
      '      <h3 style="margin:0 0 8px">🛡️ 自动屏蔽词清单（随时开启 / 停用）</h3>' +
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
            '  <span style="color:var(--muted)">(' + esc(r.origin === "ai_evolved" ? "自动" : r.origin === "manual" ? "手动" : "内置") + " · 已拦" + esc(r.hit_count) + "次)</span>" +
            '  <button type="button" class="pill" data-evo-neg="' + esc(r.rule_id) + '" data-evo-neg-st="' + (active ? "disabled" : "active") + '" style="min-height:20px;padding:0 6px;font-size:10.5px">' + (active ? "停用" : "启用") + "</button>" +
            "</span>"
          );
        })
        .join("") +
      "      </div>" +
      "    </div>" +

      '    <div class="card">' +
      '      <h3 style="margin:0 0 8px">🧪 不同开场白效果对比</h3>' +
      (variants.length
        ? variants
            .map(function (v) {
              return (
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px dashed var(--line);font-size:12.5px">' +
                "  <b>" + esc(REPLY_VARIANT_LABELS[v.variant_key] || v.variant_key) + "</b>" +
                '  <span style="color:var(--muted)">得分 <b style="color:var(--orange)">' + esc(v.avg_win_score) + "</b> · 展示 " + esc(v.impressions) + " / 点聊 " + esc(v.wa_clicks) + " / 复制 " + esc(v.copy_clicks) + " / 入库 " + esc(v.claimed_count) + "</span>" +
                "</div>"
              );
            })
            .join("")
        : '<div style="font-size:12.5px;color:var(--muted)">业务员点击发 WhatsApp、复制消息或转入客户库后，这里会自动统计哪种开场白更好用。</div>') +
      "    </div>" +

      '    <div class="card">' +
      '      <h3 style="margin:0 0 8px">🤖 自动收录的同行主页（' + esc(wls.length) + "）</h3>" +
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
        : '<div style="font-size:12.5px;color:var(--muted)">发现高质量行业视频或 Facebook 同行广告后，系统会自动收录并每 6 小时关注新评论。</div>') +
      "    </div>" +
      "  </div>" +
      "</div>" +

      (logs.length
        ? '<div class="card" style="margin-top:14px"><h3 style="margin:0 0 8px">📜 最近系统优化周报</h3><div style="display:grid;gap:5px;font-size:12.5px;color:var(--muted)">' +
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
        if (w.showToast) w.showToast(r.ok ? "📌 已新增并置顶该关键词" : ("添加失败：" + ((r.data && r.data.error) || r.status)));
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
          if (w.showToast) w.showToast("请先输入屏蔽词");
          return;
        }
        addNegBtn.disabled = true;
        var r = await apiCall("POST", "/api/social-evolution/negative-rules", { scope: "both", pattern: pat, reason: reason || "手动添加屏蔽词" });
        addNegBtn.disabled = false;
        if (w.showToast) w.showToast(r.ok ? "🛡️ 屏蔽词已立即生效" : ("添加失败：" + ((r.data && r.data.error) || r.status)));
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
        "请先登录成员账号查看「社媒询盘」",
        "登录后即可查看每 6 小时自动收集并翻译的 7 天内 YouTube / TikTok / Facebook / Instagram / LinkedIn 询价评论，支持发当地语 WhatsApp 或一键转入团队客户库防撞单。"
      );
      return;
    }

    var drawerButtonsHtml = isFullPage
      ? ""
      : '<button type="button" class="pill" id="btnShToggleEvo" style="min-height:32px;padding:4px 10px;font-size:12.5px">🧠 关键词与话术优化</button>' +
        '<button type="button" class="pill" id="btnShToggleCfg" style="min-height:32px;padding:4px 10px;font-size:12.5px">⚙️ 自动收集与同行设置</button>';

    container.innerHTML =
      '<div id="fgShKpiBar" class="fg-kpi-strip">' +
      '  <div class="fg-kpi-card"><div class="k">🔥 高意向线索</div><div class="v hi">…</div><div class="d">优先联系</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">⚡ 潜在客户</div><div class="v">…</div><div class="d">有采购或产品意向</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">📱 有联系方式</div><div class="v ok">…</div><div class="d">含 WhatsApp / 邮箱 / 官网</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">👁️ 关注同行主页</div><div class="v">…</div><div class="d">自动+手动关注的主页</div></div>' +
      '  <div class="fg-kpi-card"><div class="k">💰 本月收集费用</div><div class="v">…</div><div class="d">本月实际花费</div></div>' +
      "</div>" +

      '<div class="fg-inbox-toolbar">' +
      '  <div class="fg-seg-group" role="tablist" aria-label="线索意向筛选">' +
      '    <button type="button" class="fg-seg-btn' + (state.grade === "" ? " active" : "") + '" data-sh-grade="">全部有效</button>' +
      '    <button type="button" class="fg-seg-btn' + (state.grade === "A" ? " active" : "") + '" data-sh-grade="A">🔥 高意向</button>' +
      '    <button type="button" class="fg-seg-btn' + (state.grade === "B" ? " active" : "") + '" data-sh-grade="B">⚡ 潜在客户</button>' +
      '    <button type="button" class="fg-seg-btn' + (state.grade === "C" ? " active" : "") + '" data-sh-grade="C">🔇 已过滤无效</button>' +
      "  </div>" +
      '  <select id="shFltPlat" aria-label="按平台筛选">' +
      '    <option value="">全部平台</option><option value="youtube">▶️ YouTube</option><option value="reddit">🟠 Reddit</option><option value="telegram">✈️ Telegram</option><option value="linkedin">👔 LinkedIn</option><option value="tiktok">🎵 TikTok</option><option value="facebook">📘 Facebook</option><option value="instagram">📸 Instagram</option>' +
      "  </select>" +
      '  <input id="shFltQ" type="text" value="' + esc(state.q) + '" placeholder="搜中文译文、原评论、手机号、国家…" style="flex:1;min-width:150px">' +
      '  <label style="display:inline-flex;align-items:center;gap:5px;font-size:12.5px;color:var(--muted);font-weight:700;cursor:pointer;white-space:nowrap"><input type="checkbox" id="shFltContact"' + (state.hasContact ? " checked" : "") + " style=\"min-height:auto\"> 只看有电话/邮箱</label>" +
      '  <button type="button" class="pill primary" id="btnShSearch" style="min-height:34px;padding:4px 13px;font-size:12.5px">查询</button>' +
      '  <button type="button" class="pill" id="btnShReset" style="min-height:34px;padding:4px 10px;font-size:12.5px">重置</button>' +
      drawerButtonsHtml +
      "</div>" +

      (!isFullPage ? '<div id="fgShEvoDrawer" hidden style="margin-bottom:12px"></div><div id="fgShCfgDrawer" hidden style="margin-bottom:12px"></div>' : "") +

      '<div class="fg-inbox-split" id="fgShSplitWrap">' +
      '  <div class="fg-inbox-list-card">' +
      '    <div class="fg-inbox-list-head"><span id="fgShCountLbl">正在加载近 7 天社媒询盘…</span><span>点击查看详情</span></div>' +
      '    <div class="fg-inbox-rows" id="fgShLeadsList"><div style="padding:20px;color:var(--muted);text-align:center">正在加载最新社媒询盘…</div></div>' +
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
          btn.textContent = "转入中…";
          var cr = await apiCall("POST", "/api/social-harvest/leads/" + encodeURIComponent(uid) + "/claim");
          if (cr.ok) {
            state.leads.forEach(function (x) {
              if (x.lead_uid === uid) x.claimed_company_id = (cr.data && cr.data.companyId) || "claimed";
            });
            if (w.showToast) w.showToast("✅ " + ((cr.data && cr.data.message) || "已转入团队客户库"));
            paintQueueAndInspector();
          } else {
            btn.disabled = false;
            btn.textContent = "📥 转入客户库";
            if (w.showToast) w.showToast("转入失败：" + ((cr.data && cr.data.error) || cr.status));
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
              w.showToast(val === "valid" ? "👍 已标记为真实需求，系统会优先找同类线索" : "🔇 已过滤该条无效内容，系统后续会自动少收同类信息");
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
            if (w.showToast) w.showToast("🔄 已换一种说法并同步更新 WhatsApp 消息内容");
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
          _copySafe(txt, "✅ 已复制建议首条消息");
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
          _copySafe(merged, "🔗 已复制「首条消息 + 询价页链接」（客户打开查看≥10秒将微信提醒您）");
        });
      });

      detailEl.querySelectorAll("a[data-sh-wa-track]").forEach(function (lnk) {
        lnk.addEventListener("click", function (ev) {
          if (w.FG_WA_GUARD && typeof w.FG_WA_GUARD.getDailyStats === "function") {
            var curSt = w.FG_WA_GUARD.getDailyStats();
            if (curSt.level === "red") {
              var okGo = w.confirm(
                "⚠️ 防封号提醒：今日已通过本设备发了 " + curSt.count + " 条 WhatsApp 新客首条消息（建议单号每日 ≤ 15 条）。\n建议切换备用号码，或改用「🔗 复制消息 + 询价页链接」引流。\n\n确认仍要直接打开 WhatsApp？"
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
          '<div style="padding:26px 16px;color:var(--muted);text-align:center;font-size:13px">当前筛选条件下暂无社媒线索。<br>可切换意向级别或平台，或前往「📊 数据复盘」查看关键词与同行设置。</div>';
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
          '<div class="fg-kpi-card"><div class="k">🔥 高意向线索</div><div class="v hi">' + esc(s.gradeA) + '</div><div class="d">优先发 WhatsApp 或邮件</div></div>' +
          '<div class="fg-kpi-card"><div class="k">⚡ 潜在客户</div><div class="v">' + esc(s.gradeB) + '</div><div class="d">有采购或产品意向</div></div>' +
          '<div class="fg-kpi-card"><div class="k">📱 有联系方式</div><div class="v ok">' + esc(s.withContact) + '</div><div class="d">含电话 / 邮箱 / 官网</div></div>' +
          '<div class="fg-kpi-card"><div class="k">👁️ 关注同行主页</div><div class="v">' + esc(s.activeWatchlists) + '</div><div class="d">自动+手动关注的主页</div></div>' +
          '<div class="fg-kpi-card"><div class="k">💰 本月收集费用</div><div class="v">$' + esc(Number(b.monthApifySpendUsd || 0).toFixed(2)) + '</div><div class="d">月上限 $' + esc(b.monthlyCapUsd || 15) + (b.latestRunAt ? " · " + esc(String(b.latestRunAt).slice(5, 16).replace("T", " ")) : "") + "</div></div>";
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
        cntLbl.innerHTML = "共找到 <b>" + esc(listRes.data.total || state.leads.length) + "</b> 条近 7 天社媒询盘（高意向、有联系方式优先）";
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
        "请先登录成员账号进入「数据复盘」",
        "登录后可查看搜索关键词效果、自动屏蔽词、开场白对比、各平台与语种的 ROI（投入产出比）统计，以及重点国家收集计划与同行关注名单。"
      );
      return;
    }

    container.innerHTML =
      '<div class="fg-aiops-tabs" role="tablist" aria-label="数据复盘模块">' +
      '  <button type="button" class="fg-aiops-tab' + (state.aiOpsTab === "evolution" ? " active" : "") + '" data-aiops-tab="evolution">🧠 搜索词与屏蔽词管理</button>' +
      '  <button type="button" class="fg-aiops-tab' + (state.aiOpsTab === "roi" ? " active" : "") + '" data-aiops-tab="roi">📊 各平台获客效果统计</button>' +
      '  <button type="button" class="fg-aiops-tab' + (state.aiOpsTab === "settings" ? " active" : "") + '" data-aiops-tab="settings">⚙️ 自动抓客开关与盯同行</button>' +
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
    if (w.FG_CLOUD && typeof w.FG_CLOUD.ensureSessionVerified === "function") {
      await w.FG_CLOUD.ensureSessionVerified();
    }
    var tok = getAuthToken();
    if (!tok) {
      _homePreviewToken = "";
      syncSidebarSocialBadge(null);
      container.innerHTML =
        '<div class="home-empty" style="padding:14px 8px 6px">' +
        '  <b>近 7 天社媒询盘已就绪</b>' +
        '  <span>登录团队成员账号后，系统自动汇总最新 YouTube / TikTok / Facebook / Instagram / LinkedIn 高意向阀门、PE管道及工业品询盘。</span>' +
        '  <div class="home-empty-acts"><button type="button" class="pill primary" data-home-sh-login="1" style="min-height:32px;padding:4px 12px;font-size:12.5px">🔑 登录查看社媒询盘</button></div>' +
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
    container.innerHTML = '<div style="padding:10px 0;color:var(--muted);font-size:12.5px">正在加载近 7 天社媒询盘…</div>';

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
          '    <span style="font-weight:700;color:var(--brown)">🎯 近 7 天社媒询盘处理进度</span>' +
          '    <span style="color:var(--muted)">已处理 <b>' + esc(processed) + "/" + esc(totalAb) + "</b> (" + pct + "%)</span>" +
          "  </div>" +
          '  <div style="height:6px;border-radius:999px;background:var(--line);overflow:hidden"><div style="height:100%;width:' + pct + '%;background:var(--orange);transition:width .25s"></div></div>' +
          "</div>"
        : "";
      if (!leads.length) {
        container.innerHTML =
          progressHtml +
          '<div style="padding:12px 0;color:var(--muted);font-size:13px">暂无待处理社媒询盘（系统每 6 小时自动收集 7 天内新评论）。</div>';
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
            '      <span class="fg-grade-dot grade-' + esc(g) + '">' + esc(GRADE_SHORT[g] || g) + " · " + esc(ld.intent_score || 0) + "分</span>" +
            "      <span>" + esc(PLAT_SHORT[ld.platform] || ld.platform) + "</span>" +
            '      <b style="color:var(--ink)">' + esc(ld.country_cn || ld.country_en || "海外") + "</b>" +
            (hasC ? '<span class="fg-chip-soft ok">📱 有联系方式</span>' : "") +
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
      container.innerHTML = '<div style="padding:10px 0;color:var(--muted);font-size:12.5px">暂未连接到云端社媒服务，点击右上角进入社媒询盘重试。</div>';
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
      var authRefreshEvs = { login: 1, account_switched: 1, cleared: 1, totp_confirmed: 1, session_sync: 1, me: 1 };
      w.FG_CLOUD.subscribe(function (_st, evType) {
        if (evType && !authRefreshEvs[evType]) return;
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
