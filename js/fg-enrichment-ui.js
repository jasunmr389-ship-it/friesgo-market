/* FriesGo Global V4.0 Phase 3 — Contact Enrichment (MX Verify + Domain Crawl),
 * Tracked Multilingual RFQ Link Generator & Bot-Filtered RFQ Return Radar UI.
 */
(function (w, d) {
  "use strict";

  var PUBLIC_RFQ_BASE = "https://jasunmr389-ship-it.github.io/friesgo-market/rfq.html";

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

  function buildTrackedRfqUrl(opts) {
    opts = opts || {};
    var lang = String(opts.lang || "en").trim().toLowerCase().slice(0, 2);
    var supported = { en: 1, zh: 1, ar: 1, es: 1, pt: 1, ru: 1, fr: 1, vi: 1, th: 1, id: 1, my: 1, tr: 1 };
    var useLang = supported[lang] ? lang : "en";
    var qs = new URLSearchParams();
    qs.set("lang", useLang);
    if (opts.country) qs.set("country", String(opts.country).trim().slice(0, 80));
    if (opts.prod) qs.set("prod", String(opts.prod).trim().slice(0, 60));
    var leadSeed = String(opts.leadRef || opts.company || "").trim().replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 36);
    if (leadSeed) qs.set("lead", leadSeed);
    if (opts.repPhone) {
      var digits = String(opts.repPhone).replace(/[^\d]/g, "");
      if (digits.length >= 8 && digits.length <= 15) qs.set("wa", digits);
    }
    return PUBLIC_RFQ_BASE + "?" + qs.toString();
  }

  async function verifyEmail(email) {
    return apiCall("POST", "/api/enrichment/verify-email", { email: email });
  }

  async function crawlDomain(urlOrDomain, force) {
    return apiCall("POST", "/api/enrichment/crawl-domain", { url: urlOrDomain, force: !!force });
  }

  function fmtBjt(ts) {
    if (!ts) return "—";
    var dt = new Date(ts);
    if (isNaN(dt.getTime())) return String(ts).slice(0, 16).replace("T", " ");
    return new Date(dt.getTime() + 8 * 3600000).toISOString().slice(0, 16).replace("T", " ") + " 北京时间";
  }

  async function loadRfqVisitsWidget() {
    var host = d.getElementById("fgRfqVisitsBanner");
    if (!host) return;
    if (w.FG_CLOUD && typeof w.FG_CLOUD.ensureSessionVerified === "function") {
      await w.FG_CLOUD.ensureSessionVerified();
    }
    if (!getAuthToken()) {
      host.hidden = true;
      return;
    }
    try {
      var res = await apiCall("GET", "/api/enrichment/rfq-visits?limit=8");
      if (!res.ok || !res.data || !Array.isArray(res.data.visits) || !res.data.visits.length) {
        host.hidden = true;
        return;
      }
      var visits = res.data.visits;
      host.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">' +
        '  <b style="color:var(--brown);font-size:13.5px">🔥 客户打开询价页（RFQ）提醒（已排除自动扫描 · 停留≥10秒）</b>' +
        '  <span style="font-size:11.5px;color:var(--muted)">跟进建议：顺势补发质检报告或工厂实拍，不要直说“看到你点了我链接”</span>' +
        "</div>" +
        '<div style="display:grid;gap:6px">' +
        visits
          .map(function (v) {
            var dwellSec = Math.round(Number(v.max_dwell_ms || 0) / 1000);
            var badges = [];
            if (Number(v.submitted_rfq) === 1) badges.push('<span class="fta-tag" style="margin-left:0">✅ 已提交询价单</span>');
            if (Number(v.clicked_whatsapp) === 1) badges.push('<span class="action-tag" style="margin-left:0;background:var(--good);color:#fff">💬 点了 WhatsApp</span>');
            if (Number(v.visit_count) >= 2) badges.push('<span class="action-tag" style="margin-left:0;background:var(--orange);color:#fff">🔁 反复看 ' + esc(v.visit_count) + " 次</span>");
            return (
              '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;padding:6px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface);font-size:12.5px">' +
              '  <div><b>' + esc(v.lead_ref) + "</b>" +
              (v.country_hint ? " · " + esc(v.country_hint) : "") +
              " · " + esc(String(v.lang || "en").toUpperCase()) +
              " · 停留 <b>" + esc(dwellSec) + "秒</b> " +
              badges.join(" ") +
              "</div>" +
              '  <span class="src-ok">' + esc(fmtBjt(v.last_seen_at)) + "</span>" +
              "</div>"
            );
          })
          .join("") +
        "</div>";
      host.hidden = false;
    } catch (e) {
      host.hidden = true;
    }
  }

  function mountEnrichmentTools() {
    // 1. Mount A-tier RFQ Return Visits Radar banner on Home Workspace right below KPI stats
    var kpiEl = d.getElementById("homeKpiToday");
    var homeAnchor = (kpiEl && kpiEl.closest && kpiEl.closest(".stats")) || d.getElementById("homeTradeAlertBar") || d.getElementById("homeCloudPoolBanner");
    if (homeAnchor && !d.getElementById("fgRfqVisitsBanner")) {
      var banner = d.createElement("div");
      banner.id = "fgRfqVisitsBanner";
      banner.className = "card";
      banner.style.cssText = "margin-top:10px;margin-bottom:10px;padding:12px;border-left:4px solid var(--orange);background:var(--surface2);max-width:100%;box-sizing:border-box";
      banner.hidden = true;
      homeAnchor.insertAdjacentElement("afterend", banner);
      loadRfqVisitsWidget();
    }

    // 2. Mount 1-click MX Email Verifier & Multilingual Tracked RFQ Link button in Email Generator
    var toEmailInp = d.getElementById("emToEmail");
    if (toEmailInp && !d.getElementById("fgEnrichEmailBar")) {
      var bar = d.createElement("div");
      bar.id = "fgEnrichEmailBar";
      bar.className = "pills";
      bar.style.cssText = "margin-top:6px;gap:6px;flex-wrap:wrap;max-width:100%";
      bar.innerHTML =
        '<button type="button" class="pill" id="btnEnrichVerifyEmail" style="min-height:28px;padding:2px 9px;font-size:12px">✅ 发前检查邮箱（MX）</button>' +
        '<button type="button" class="pill" id="btnEnrichRfqLink" style="min-height:28px;padding:2px 9px;font-size:12px">🔗 复制当地语询价页（RFQ）链接</button>' +
        '<span id="fgEnrichEmailStatus" style="font-size:12px;color:var(--muted);overflow-wrap:anywhere;word-break:break-word;max-width:100%"></span>';
      toEmailInp.parentElement.appendChild(bar);

      d.getElementById("btnEnrichVerifyEmail").addEventListener("click", async function () {
        var em = (toEmailInp.value || "").trim();
        var st = d.getElementById("fgEnrichEmailStatus");
        if (!em) {
          if (st) st.textContent = "请先填写收件人邮箱";
          return;
        }
        if (!getAuthToken()) {
          if (st) st.textContent = "请先登录成员账号后再检查邮箱";
          return;
        }
        if (st) st.textContent = "正在检查企业邮局（MX）…";
        var r = await verifyEmail(em);
        if (!r.ok) {
          if (st) st.textContent = "检查失败：" + ((r.data && r.data.error) || r.status);
          return;
        }
        var okDeliv = !!(r.data && r.data.deliverable);
        if (st) {
          st.style.color = okDeliv ? "var(--good)" : "var(--danger)";
          st.textContent = (okDeliv ? "✅ " : "⚠️ ") + (r.data.reason || r.data.status);
        }
      });

      d.getElementById("btnEnrichRfqLink").addEventListener("click", function () {
        var c = (d.getElementById("emCountry") || {}).value || "";
        var lang = (d.getElementById("emLang") || {}).value || "en";
        var prod = (d.getElementById("emProduct") || {}).value || "";
        var comp = ((d.getElementById("emCompany") || {}).value || "").trim();
        var phone = ((d.getElementById("emPhone") || {}).value || "").trim();
        var link = buildTrackedRfqUrl({ lang: lang, country: c, prod: prod, company: comp, repPhone: phone });
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(link).then(function () {
            if (w.showToast) w.showToast("已复制当地语询价页（RFQ）链接（客户停留≥10秒首页自动提醒）");
          }).catch(function () {});
        }
        var st = d.getElementById("fgEnrichEmailStatus");
        if (st) {
          st.style.color = "var(--brown)";
          st.textContent = "🔗 已生成：" + link;
        }
      });
    }

    // 3. Mount 1-click Website Contact Deep-Crawler button in Customer Due Diligence section
    var ddDomInp = d.getElementById("ddDomain");
    if (ddDomInp && !d.getElementById("btnEnrichCrawlDom")) {
      var cWrap = d.createElement("div");
      cWrap.className = "pills";
      cWrap.style.cssText = "margin-top:6px;gap:6px;flex-wrap:wrap;max-width:100%";
      cWrap.innerHTML =
        '<button type="button" class="pill" id="btnEnrichCrawlDom" style="min-height:28px;padding:2px 10px;font-size:12px">🔍 自动从官网提取邮箱和 WhatsApp</button>' +
        '<span id="fgCrawlDomResult" style="font-size:12px;color:var(--muted);overflow-wrap:anywhere;word-break:break-word;max-width:100%"></span>';
      ddDomInp.parentElement.appendChild(cWrap);

      d.getElementById("btnEnrichCrawlDom").addEventListener("click", async function () {
        var dom = (ddDomInp.value || "").trim();
        var out = d.getElementById("fgCrawlDomResult");
        if (!dom) {
          if (out) out.textContent = "请先填写客户官网域名";
          return;
        }
        if (!getAuthToken()) {
          if (out) out.textContent = "请先登录成员账号后再提取官网联系方式";
          return;
        }
        if (out) out.textContent = "正在扫描官网首页与联系我们页面…";
        var r = await crawlDomain(dom, false);
        if (!r.ok) {
          if (out) out.textContent = "提取失败：" + ((r.data && r.data.error) || r.status);
          return;
        }
        var emails = (r.data && r.data.emails) || [];
        var was = (r.data && r.data.whatsapps) || [];
        var phones = (r.data && r.data.phones) || [];
        if (!emails.length && !was.length && !phones.length) {
          if (out) out.textContent = "官网未公开邮箱或 WhatsApp（可改用 LinkedIn 找采购负责人）";
          return;
        }
        var ddEmailInp = d.getElementById("ddEmail");
        if (ddEmailInp && !ddEmailInp.value.trim() && emails.length) {
          ddEmailInp.value = emails[0];
        }
        var parts = [];
        if (emails.length) parts.push("📧 " + emails.slice(0, 3).join(", "));
        if (was.length) parts.push("💬 WhatsApp: " + was.slice(0, 2).join(", "));
        if (!was.length && phones.length) parts.push("📱 " + phones.slice(0, 2).join(", "));
        if (r.data.topEmailMx) parts.push(r.data.topEmailMx.deliverable ? "✅ 邮箱有效（MX）" : "⚠️ 邮箱异常");
        if (out) {
          out.style.color = "var(--good)";
          out.textContent = parts.join(" ｜ ");
        }
      });
    }

    if (w.FG_CLOUD && typeof w.FG_CLOUD.subscribe === "function") {
      var enrichAuthEvs = { login: 1, account_switched: 1, cleared: 1, totp_confirmed: 1, session_sync: 1, me: 1 };
      w.FG_CLOUD.subscribe(function (_st, evType) {
        if (evType && !enrichAuthEvs[evType]) return;
        loadRfqVisitsWidget();
      });
    }
  }

  w.FG_ENRICH = {
    VERSION: "4.0.0-phase3",
    verifyEmail: verifyEmail,
    crawlDomain: crawlDomain,
    buildTrackedRfqUrl: buildTrackedRfqUrl,
    refreshVisits: loadRfqVisitsWidget,
  };

  if (d.readyState === "loading") {
    d.addEventListener("DOMContentLoaded", mountEnrichmentTools);
  } else {
    mountEnrichmentTools();
  }
})(window, document);
