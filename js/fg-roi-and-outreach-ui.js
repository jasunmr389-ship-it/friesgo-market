/* FriesGo Global V4.0 Phase 4 — Multi-Channel/Language/Watchlist ROI Feedback Dashboard
 * & Optional Secondary-Domain HTTP Outreach Sender (Resend / Brevo with Main-Domain Isolation).
 */
(function (w, d) {
  "use strict";

  var state = {
    days: 30,
    loading: false,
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
      try { base = localStorage.getItem("friesgo_cloud_api_url_v1") || ""; } catch (e) {}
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
    var data = await res.json().catch(function () { return {}; });
    return { ok: res.ok, status: res.status, data: data };
  }

  function fmtPct(v) {
    return v === null || v === undefined ? "—" : (Number(v).toFixed(1) + "%");
  }

  function fmtUsd(v) {
    return v === null || v === undefined ? "—" : ("$" + Number(v).toFixed(2));
  }

  function platBadge(p) {
    var map = { youtube: "▶️ YouTube", tiktok: "🎵 TikTok", facebook: "📘 Facebook", instagram: "📸 Instagram" };
    return map[String(p || "").toLowerCase()] || esc(p || "other");
  }

  function renderRoiTab(container) {
    if (!container) return;
    if (!getAuthToken()) {
      container.innerHTML =
        '<div class="card" style="padding:18px;text-align:center;color:var(--muted)">' +
        '  <div style="font-size:15px;font-weight:800;color:var(--brown);margin-bottom:6px">📊 渠道 / 语种 / 同行观察号 ROI 复盘看板</div>' +
        '  <div>请先点击页面顶部 <b>🔒 成员登录</b>，即可按周/按月查看各平台、25 语种、重点国家与竞品账号的真实有效率、报价页回流与发信打开率。</div>' +
        "</div>";
      return;
    }

    container.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px">' +
      '  <div class="pills" id="fgRoiDaysPills" style="gap:6px">' +
      '    <button type="button" class="pill ' + (state.days === 7 ? "primary" : "") + '" data-roi-days="7" style="min-height:28px;padding:2px 10px;font-size:12px">近 7 天</button>' +
      '    <button type="button" class="pill ' + (state.days === 30 ? "primary" : "") + '" data-roi-days="30" style="min-height:28px;padding:2px 10px;font-size:12px">近 30 天</button>' +
      '    <button type="button" class="pill ' + (state.days === 90 ? "primary" : "") + '" data-roi-days="90" style="min-height:28px;padding:2px 10px;font-size:12px">近 90 天</button>' +
      "  </div>" +
      '  <button type="button" class="pill" id="btnRefreshRoi" style="min-height:28px;padding:2px 10px;font-size:12px">🔄 刷新复盘数据</button>' +
      "</div>" +
      '<div id="fgRoiContent" style="font-size:13px;color:var(--muted)">正在汇总多渠道获客与转化数据…</div>';

    container.querySelectorAll("[data-roi-days]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.days = parseInt(btn.getAttribute("data-roi-days"), 10) || 30;
        renderRoiTab(container);
      });
    });
    var refBtn = d.getElementById("btnRefreshRoi");
    if (refBtn) {
      refBtn.addEventListener("click", function () {
        renderRoiTab(container);
      });
    }

    loadRoiData(container);
  }

  async function loadRoiData(container) {
    var out = d.getElementById("fgRoiContent");
    if (!out) return;
    var res = await apiCall("GET", "/api/analytics/roi?days=" + encodeURIComponent(state.days));
    if (!res.ok || !res.data || !res.data.ok) {
      out.innerHTML = '<div class="flag-note">加载 ROI 复盘失败：' + esc((res.data && res.data.error) || res.status) + "</div>";
      return;
    }

    var data = res.data;
    var t = data.totals || {};
    var kpis = [
      { k: "社媒自动线索", v: String(t.socialLeads || 0), d: "A级热盘 " + (t.gradeALeads || 0) + " · 含号 " + (t.withContact || 0) },
      { k: "已认领进公海", v: String(t.claimedLeads || 0), d: "有效率 " + fmtPct(t.usefulRate) + " (👍" + (t.usefulCount || 0) + "/👎" + (t.noiseCount || 0) + ")" },
      { k: "报价页真人回流", v: String(t.rfqVisits || 0), d: "点WA " + (t.rfqWaClicks || 0) + " · 正式RFQ " + (t.rfqSubmitted || 0) },
      { k: "副域名发信追踪", v: String(t.outreachSent || 0), d: "打开率 " + fmtPct(t.outreachOpenRate) + " · 退信 " + (t.outreachBounced || 0) },
      { k: "Apify 区间花费", v: fmtUsd(t.apifySpendUsd || 0), d: "单条A级成本 " + fmtUsd(t.costPerGradeAUsd) },
      { k: "永久商机归档", v: String(t.intelArchiveItems || 0), d: "近 " + (data.windowDays || 30) + " 天新增招采" },
    ];

    var kpiHtml =
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin-bottom:10px">' +
      kpis
        .map(function (item) {
          return (
            '<div style="padding:9px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface2)">' +
            '  <div style="font-size:11.5px;color:var(--muted)">' + esc(item.k) + "</div>" +
            '  <div style="font-size:18px;font-weight:900;color:var(--brown);margin:2px 0">' + esc(item.v) + "</div>" +
            '  <div style="font-size:11px;color:var(--muted)">' + esc(item.d) + "</div>" +
            "</div>"
          );
        })
        .join("") +
      "</div>";

    var recHtml =
      Array.isArray(data.recommendations) && data.recommendations.length
        ? '<div class="card" style="padding:10px 12px;margin-bottom:10px;border-left:4px solid var(--good);background:var(--surface2)">' +
          '  <div style="font-weight:800;color:var(--brown);font-size:13px;margin-bottom:4px">🧠 智能投流与抓客优化建议</div>' +
          data.recommendations
            .map(function (r) {
              return '<div style="font-size:12.5px;color:var(--ink);margin-top:3px">' + esc(r) + "</div>";
            })
            .join("") +
          "</div>"
        : "";

    function makeTable(title, headers, rowsHtml, emptyMsg) {
      return (
        '<div style="margin-bottom:12px;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--surface)">' +
        '  <div style="font-weight:800;color:var(--brown);font-size:13px;margin-bottom:6px">' + esc(title) + "</div>" +
        (rowsHtml
          ? '<div style="overflow-x:auto;max-width:100%"><table style="width:100%;border-collapse:collapse;font-size:12px">' +
            "<thead><tr>" +
            headers
              .map(function (h) {
                return '<th style="text-align:left;padding:5px 6px;border-bottom:1px solid var(--line);color:var(--muted);white-space:nowrap">' + esc(h) + "</th>";
              })
              .join("") +
            "</tr></thead><tbody>" +
            rowsHtml +
            "</tbody></table></div>"
          : '<div style="font-size:12px;color:var(--muted);padding:4px 0">' + esc(emptyMsg) + "</div>") +
        "</div>"
      );
    }

    var platRows = (data.byPlatform || [])
      .map(function (x) {
        return (
          "<tr>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line);font-weight:700">' + platBadge(x.platform) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.leads) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line);color:var(--danger);font-weight:800">' + esc(x.gradeA) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.withContact) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.claimed) + " (" + esc(fmtPct(x.claimRate)) + ")</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(fmtPct(x.usefulRate)) + " (👍" + esc(x.useful) + "/👎" + esc(x.noise) + ")</td>" +
          "</tr>"
        );
      })
      .join("");

    var langRows = (data.byLanguage || [])
      .map(function (x) {
        return (
          "<tr>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line);font-weight:800">' + esc(String(x.lang || "en").toUpperCase()) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.socialLeads) + " / <b>" + esc(x.gradeA) + "A</b></td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(fmtPct(x.usefulRate)) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.rfqVisits) + " (WA " + esc(x.rfqWaClicks) + ")</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line);color:var(--good);font-weight:800">' + esc(x.rfqSubmitted) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.outreachSent) + " (" + esc(fmtPct(x.outreachOpenRate)) + ")</td>" +
          "</tr>"
        );
      })
      .join("");

    var countryRows = (data.byCountry || [])
      .map(function (x) {
        return (
          "<tr>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line);font-weight:700">' + esc(x.country) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.socialLeads) + " (<b>" + esc(x.gradeA) + "A</b>)</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.claimed) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.intelItems) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.rfqVisits) + " / <b>" + esc(x.rfqSubmitted) + "</b></td>" +
          "</tr>"
        );
      })
      .join("");

    var wlRows = (data.byWatchlist || [])
      .map(function (x) {
        var noisy = x.useful + x.noise >= 3 && x.noise / (x.useful + x.noise) >= 0.6;
        return (
          "<tr>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + platBadge(x.platform) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line);font-weight:700">' + esc(x.handle) + (noisy ? ' <span style="color:var(--danger)">[高噪建议停用]</span>' : "") + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.leads) + " / <b>" + esc(x.gradeA) + "A</b></td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(x.claimed) + "</td>" +
          '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(fmtPct(x.usefulRate)) + " (👍" + esc(x.useful) + "/👎" + esc(x.noise) + ")</td>" +
          "</tr>"
        );
      })
      .join("");

    out.innerHTML =
      kpiHtml +
      recHtml +
      makeTable("📱 社媒平台 ROI 对比", ["平台", "总线索", "A级热盘", "含联系方式", "已认领(率)", "有效率(👍/👎)"], platRows, "近 " + state.days + " 天暂无社媒自动抓取数据（配置自动抓取任务后即实时累计）") +
      makeTable("🌐 25 语种转化效果榜", ["语种", "社媒线索/A级", "有效率", "报价页回流(WA)", "正式RFQ", "副域名发信(打开率)"], langRows, "暂无多语种转化样本，发出母语开发信并附带追踪报价链接后自动统计") +
      makeTable("🌍 重点国家综合产出 Top 15", ["国家", "社媒线索(A级)", "认领进公海", "招采沉淀", "回流 / 正式RFQ"], countryRows, "暂无国家汇总数据") +
      makeTable("🎯 同行观察账号含金量排行", ["平台", "观察账号", "线索/A级", "认领", "有效率(👍/👎)"], wlRows, "在「🤖 社媒全自动线索池」添加同行主页并标记 👍/👎 后，此处自动排出最出单的同行账号") +
      '<div id="fgOutreachRecentWrap" style="margin-top:8px"></div>';

    // Load recent secondary-domain sends quietly if any exist
    var sendsRes = await apiCall("GET", "/api/outreach/sends?limit=10");
    var recentHost = d.getElementById("fgOutreachRecentWrap");
    if (recentHost && sendsRes.ok && sendsRes.data && Array.isArray(sendsRes.data.sends) && sendsRes.data.sends.length) {
      var sRows = sendsRes.data.sends
        .map(function (s) {
          return (
            "<tr>" +
            '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(s.to_email) + "</td>" +
            '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(String(s.lang || "en").toUpperCase()) + " · " + esc(s.country_en || "—") + "</td>" +
            '<td style="padding:5px 6px;border-bottom:1px solid var(--line);font-weight:700">' + esc(s.status) + "</td>" +
            '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">开 ' + esc(s.open_count || 0) + " · 点 " + esc(s.click_count || 0) + "</td>" +
            '<td style="padding:5px 6px;border-bottom:1px solid var(--line)">' + esc(String(s.sent_at || "").slice(0, 16).replace("T", " ")) + "</td>" +
            "</tr>"
          );
        })
        .join("");
      recentHost.innerHTML = makeTable("📤 近期副域名 HTTP 发信与打开/退信追踪", ["收件人", "语种/国家", "状态", "打开/点击", "发送时间(UTC)"], sRows, "");
    }
  }

  function readElText(id) {
    var el = d.getElementById(id);
    if (!el) return "";
    return String(el.value !== undefined ? el.value : el.textContent || "").trim();
  }

  function mountOutreachDirectSendButton() {
    var hostBar = d.getElementById("fgEnrichEmailBar");
    var toEmailInp = d.getElementById("emToEmail");
    if (!hostBar && toEmailInp && toEmailInp.parentElement) {
      hostBar = d.createElement("div");
      hostBar.id = "fgEnrichEmailBar";
      hostBar.className = "pills";
      hostBar.style.cssText = "margin-top:6px;gap:6px;flex-wrap:wrap;max-width:100%";
      toEmailInp.parentElement.appendChild(hostBar);
    }
    if (!hostBar || d.getElementById("btnOutreachDirectSend")) return;

    var btn = d.createElement("button");
    btn.type = "button";
    btn.id = "btnOutreachDirectSend";
    btn.className = "pill";
    btn.style.cssText = "min-height:28px;padding:2px 9px;font-size:12px";
    btn.textContent = "📤 副域名直发 (可选)";
    var statusSpan = d.getElementById("fgEnrichEmailStatus");
    if (statusSpan) {
      hostBar.insertBefore(btn, statusSpan);
    } else {
      hostBar.appendChild(btn);
    }

    var panel = d.createElement("div");
    panel.id = "fgOutreachSendPanel";
    panel.hidden = true;
    panel.style.cssText = "margin-top:8px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface2);font-size:12px;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere";
    hostBar.insertAdjacentElement("afterend", panel);

    btn.addEventListener("click", async function () {
      if (!getAuthToken()) {
        panel.hidden = false;
        panel.innerHTML = '<div style="color:var(--muted)">请先点击页面顶部 <b>🔒 成员登录</b> 后查看副域名直发状态（平时可直接用下方「复制全文」粘贴到企业邮箱发送）。</div>';
        return;
      }
      panel.hidden = false;
      panel.innerHTML = '<div style="color:var(--muted)">正在检查副域名 HTTP 发信通道状态…</div>';
      var stRes = await apiCall("GET", "/api/outreach/status");
      if (!stRes.ok || !stRes.data || !stRes.data.ok) {
        panel.innerHTML = '<div style="color:var(--danger)">无法读取发信配置：' + esc((stRes.data && stRes.data.error) || stRes.status) + "</div>";
        return;
      }
      var st = stRes.data;
      if (!st.configured) {
        panel.innerHTML =
          '<div style="font-weight:800;color:var(--brown);margin-bottom:4px">🛡️ 主域名零风险保护中 · 当前未启用云端副域名直发</div>' +
          '<div style="color:var(--ink);line-height:1.55">' +
          "  团队当前默认推荐 <b>【复制开发信 → 用公司企业邮箱发送】</b>（并点旁边的「✅ 发前验真邮箱」防退信）。<br>" +
          "  如后续想在工作台一键直发并追踪打开/退信，管理员只需购买一个独立副域名（绝不用主域名），在 Cloudflare Worker 配置 " +
          "  <code>RESEND_API_KEY</code>（免费 3,000 封/月）或 <code>BREVO_API_KEY</code> + <code>OUTREACH_FROM_EMAIL</code> + <code>OUTREACH_BLOCKED_PRIMARY_DOMAINS</code> 即可自动激活。" +
          "</div>" +
          '<div style="margin-top:6px"><button type="button" class="pill" id="btnCloseOutreachPanel" style="min-height:26px;padding:2px 10px;font-size:11.5px">知道了</button></div>';
        var closeBtn = d.getElementById("btnCloseOutreachPanel");
        if (closeBtn) closeBtn.addEventListener("click", function () { panel.hidden = true; });
        return;
      }

      var toEmail = readElText("emToEmail");
      var subject = readElText("emSubOut");
      var bodyText = readElText("emBodyOut");
      if (!toEmail || !subject || bodyText.length < 10) {
        panel.innerHTML =
          '<div style="color:var(--danger)">请先填写收件人邮箱并生成完整的开发信主题与正文，然后再点「📤 副域名直发」。</div>' +
          '<div style="margin-top:6px"><button type="button" class="pill" id="btnCloseOutreachPanel" style="min-height:26px;padding:2px 10px;font-size:11.5px">关闭</button></div>';
        var cb1 = d.getElementById("btnCloseOutreachPanel");
        if (cb1) cb1.addEventListener("click", function () { panel.hidden = true; });
        return;
      }

      panel.innerHTML =
        '<div style="font-weight:800;color:var(--brown);margin-bottom:4px">📤 确认通过独立副域名直接发送（' + esc(String(st.provider || "").toUpperCase()) + "）</div>" +
        '<div style="line-height:1.6;color:var(--ink)">' +
        "  <div><b>发件副域名：</b>" + esc(st.fromEmail) + "（今日已发 " + esc(st.dailyUsed) + "/" + esc(st.dailyLimit) + " 封）</div>" +
        "  <div><b>收件人：</b>" + esc(toEmail) + "</div>" +
        "  <div><b>主题：</b>" + esc(subject) + "</div>" +
        '  <div style="color:var(--muted);font-size:11.5px">发送前系统将自动执行：① MX 验真防退信 ② 退订黑名单校验 ③ 历史硬退信拦截。</div>' +
        "</div>" +
        '<div class="pills" style="margin-top:8px;gap:6px">' +
        '  <button type="button" class="pill primary" id="btnConfirmOutreachSend" style="min-height:28px;padding:2px 12px;font-size:12px">✅ 确认立即发送</button>' +
        '  <button type="button" class="pill" id="btnCancelOutreachSend" style="min-height:28px;padding:2px 10px;font-size:12px">取消</button>' +
        "</div>";

      d.getElementById("btnCancelOutreachSend").addEventListener("click", function () {
        panel.hidden = true;
      });
      d.getElementById("btnConfirmOutreachSend").addEventListener("click", async function () {
        var confirmBtn = d.getElementById("btnConfirmOutreachSend");
        confirmBtn.disabled = true;
        confirmBtn.textContent = "发送中…";
        var r = await apiCall("POST", "/api/outreach/send", {
          toEmail: toEmail,
          subject: subject,
          bodyText: bodyText,
          country_en: readElText("emCountry"),
          lang: readElText("emLang") || "en",
          productCategory: readElText("emProduct"),
          companyName: readElText("emCompany"),
        });
        if (!r.ok || !r.data || !r.data.ok) {
          panel.innerHTML =
            '<div style="color:var(--danger);font-weight:700">⚠️ 未发送：' + esc((r.data && r.data.error) || r.status) + "</div>" +
            '<div style="margin-top:6px"><button type="button" class="pill" id="btnCloseOutreachPanel" style="min-height:26px;padding:2px 10px;font-size:11.5px">关闭</button></div>';
          var cb2 = d.getElementById("btnCloseOutreachPanel");
          if (cb2) cb2.addEventListener("click", function () { panel.hidden = true; });
          return;
        }
        panel.innerHTML =
          '<div style="color:var(--good);font-weight:800">✅ 副域名直发成功！（今日已用 ' + esc(r.data.dailyUsed) + "/" + esc(r.data.dailyLimit) + " 封）</div>" +
          '<div style="color:var(--muted);margin-top:2px">回执编号：' + esc(r.data.providerMsgId || r.data.id) + " · 后续打开/点击/退信将自动同步到「📊 渠道/语种 ROI 复盘」。</div>";
        if (w.showToast) w.showToast("已通过副域名发送开发信，打开/退信将自动回传复盘看板");
      });
    });
  }

  w.FG_ROI_UI = {
    VERSION: "4.0.0-phase4",
    renderRoiTab: renderRoiTab,
    getOutreachStatus: function () { return apiCall("GET", "/api/outreach/status"); },
    sendOutreachEmail: function (payload) { return apiCall("POST", "/api/outreach/send", payload); },
    fetchRoi: function (days) { return apiCall("GET", "/api/analytics/roi?days=" + encodeURIComponent(days || 30)); },
  };

  if (d.readyState === "loading") {
    d.addEventListener("DOMContentLoaded", mountOutreachDirectSendButton);
  } else {
    mountOutreachDirectSendButton();
  }
})(window, document);
