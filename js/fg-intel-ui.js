/* FriesGo Global V3.2: Zero-Waste Permanent Opportunity & Buyer Warehouse + Country Social/Portal Router UI
 * Native lightweight modal matching existing FriesGo CSS tokens (zero UI overhaul).
 */
(function (w, d) {
  "use strict";

  var PRODUCT_OPTIONS = [
    ["", "全部工业品"],
    ["valve", "🔧 工业阀门"],
    ["pump", "💧 工业水泵"],
    ["pipe", "🚰 管道法兰"],
    ["heating", "🔥 热力/锅炉/保温管"],
    ["power", "⚡ 电力/光伏/变压器"],
    ["cable", "🔌 电力电缆"],
    ["steel", "🏗️ 钢结构/厂房"],
    ["mining", "⛏️ 矿山/油气"],
    ["agri", "🌾 农机/灌溉"],
    ["infra", "🛣️ 综合基建"],
  ];

  var PRODUCT_LABELS = {};
  PRODUCT_OPTIONS.forEach(function (pair) {
    if (pair[0]) PRODUCT_LABELS[pair[0]] = pair[1];
  });

  var CAT_LABELS = {
    award: "🏆 中标总包商",
    design: "📐 设计院/前期设计",
    loan: "📢 在投招标",
    news: "🏭 扩产/热力/基建",
    weather: "⚡ 灾害/停电补库",
  };

  var ROLE_LABELS = {
    awarded_contractor: "🏆 中标总包商",
    design_institute: "📐 设计院/工程咨询",
    project_owner: "🏛️ 招标业主/机构",
    epc_news: "🏭 EPC/扩产企业",
    disaster_signal: "⚡ 灾害补库信号",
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
    if (w.FG_CLOUD && typeof w.FG_CLOUD.getApiBase === "function") {
      return String(w.FG_CLOUD.getApiBase() || "").replace(/\/+$/, "");
    }
    return "https://friesgo-api.ntigravity-project.workers.dev";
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
    } catch (_) {}
    return "";
  }

  async function apiCall(method, path, body) {
    var tok = getAuthToken();
    var headers = { "Content-Type": "application/json" };
    if (tok) headers.Authorization = "Bearer " + tok;
    var res = await fetch(getApiBase() + path, {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    var data = await res.json().catch(function () {
      return {};
    });
    return { ok: res.ok, status: res.status, data: data };
  }

  function ensureModal() {
    var el = d.getElementById("fgIntelWarehouseModal");
    if (el) return el;
    var html =
      '<div id="fgIntelWarehouseModal" class="fg-modal-backdrop" role="dialog" aria-modal="true" aria-label="全球线索库" hidden>' +
      '  <div class="fg-modal-dialog" style="max-width:1040px;width:96vw;max-height:90vh;display:flex;flex-direction:column">' +
      '    <div class="fg-modal-head" style="flex-wrap:wrap;gap:8px">' +
      '      <div>' +
      '        <h3 style="margin:0">🗄️ 全球线索库</h3>' +
      '        <div style="font-size:12px;color:var(--muted);margin-top:2px">自动抓取的全部历史商机与买家名录统一沉淀，按国家、品类与角色归类，一键转入客户管理</div>' +
      '      </div>' +
      '      <button type="button" class="pill" id="btnCloseIntelModal" style="min-height:28px;padding:2px 10px;font-size:12px">✕ 关闭</button>' +
      '    </div>' +
      '    <div id="fgIntelSummaryBar" class="pills" style="margin:8px 0;gap:6px"></div>' +
      '    <div class="pills" id="fgIntelTabs" style="margin:0 0 10px;border-bottom:1px solid var(--line);padding-bottom:8px">' +
      '      <button type="button" class="pill primary" data-intel-tab="items">📦 全部线索归档</button>' +
      '      <button type="button" class="pill" data-intel-tab="buyers">🏢 买家与设计院名录</button>' +
      '      <button type="button" class="pill" data-intel-tab="channels">🌍 各国社媒与找客入口</button>' +
      '      <button type="button" class="pill" data-intel-tab="autosocial">🔥 社媒询盘池</button>' +
      '      <button type="button" class="pill" data-intel-tab="roi">📊 渠道复盘</button>' +
      '    </div>' +
      '    <div id="fgIntelBody" style="overflow-y:auto;flex:1;min-height:260px;padding-right:2px"></div>' +
      '  </div>' +
      '</div>';
    d.body.insertAdjacentHTML("beforeend", html);
    el = d.getElementById("fgIntelWarehouseModal");
    d.getElementById("btnCloseIntelModal").addEventListener("click", function () {
      el.hidden = true;
    });
    el.addEventListener("click", function (ev) {
      if (ev.target === el) el.hidden = true;
    });
    d.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && !el.hidden) el.hidden = true;
    });
    d.getElementById("fgIntelTabs").addEventListener("click", function (ev) {
      var btn = ev.target.closest("button[data-intel-tab]");
      if (!btn) return;
      var tab = btn.getAttribute("data-intel-tab");
      d.querySelectorAll("#fgIntelTabs button[data-intel-tab]").forEach(function (b) {
        b.classList.toggle("primary", b === btn);
      });
      renderTab(tab);
    });
    return el;
  }

  var state = {
    tab: "items",
    summary: null,
    country: "",
    cat: "",
    product: "",
    role: "",
    hasContact: false,
    minProjects: 1,
    itemQ: "",
    buyerQ: "",
    channelQ: "",
  };

  function renderSummaryBar() {
    var bar = d.getElementById("fgIntelSummaryBar");
    if (!bar) return;
    if (!state.summary) {
      bar.innerHTML = '<span class="meta-pill">正在读取云端永久沉淀库统计…</span>';
      return;
    }
    var s = state.summary;
    bar.innerHTML =
      '<span class="meta-pill">📦 累计归档商机：<b>' + esc(s.totalItems) + '</b> 条</span>' +
      '<span class="meta-pill">🏢 累计去重买家/设计院：<b>' + esc(s.totalBuyers) + '</b> 家</span>' +
      '<span class="meta-pill">🔥 多次中标实力买家：<b>' + esc(s.repeatBuyers) + '</b> 家</span>' +
      '<span class="meta-pill">📧 含直连邮箱/电话：<b>' + esc(s.itemsWithContact) + '</b> 条</span>' +
      '<span class="meta-pill">✅ 已加入团队客户库：<b>' + esc(s.claimedItems) + '</b> 条</span>' +
      (s.latestIngestedAt ? (function () {
        var dt = new Date(s.latestIngestedAt);
        var bjt = !isNaN(dt.getTime()) ? new Date(dt.getTime() + 8 * 3600000).toISOString().slice(0, 16).replace("T", " ") + " 北京时间" : String(s.latestIngestedAt).slice(0, 16).replace("T", " ");
        return '<span class="meta-pill">最新入库：' + esc(bjt) + "</span>";
      })() : "");
  }

  function populateCountrySelect(selectId) {
    var sel = d.getElementById(selectId);
    if (!sel || !state.summary || !Array.isArray(state.summary.topCountries)) return;
    var cur = state.country || "";
    sel.innerHTML =
      '<option value="">全部国家</option>' +
      state.summary.topCountries
        .map(function (c) {
          var val = c.country_en || "";
          var lbl = (c.country_cn || val) + " (" + c.cnt + ")";
          return '<option value="' + esc(val) + '"' + (cur === val ? " selected" : "") + ">" + esc(lbl) + "</option>";
        })
        .join("");
  }

  async function loadSummary() {
    if (!getAuthToken()) {
      var bar = d.getElementById("fgIntelSummaryBar");
      if (bar) bar.innerHTML = '<span class="meta-pill">🔒 登录后可检索云端永久商机库并加入团队客户库；「国别社媒与本地找客库」免登录可直接查</span>';
      return;
    }
    var r = await apiCall("GET", "/api/intel/summary");
    if (r.ok && r.data && r.data.summary) {
      state.summary = r.data.summary;
      renderSummaryBar();
      populateCountrySelect("fgIntelCountry");
      populateCountrySelect("fgBuyerCountry");
    }
  }

  function channelBadgeHtml(countryEn, regionCn, countryCn) {
    if (!w.FG_CHANNELS) return "";
    var ch = w.FG_CHANNELS.getCountryChannel(countryEn, regionCn);
    if (!ch) return "";
    var jumpQ = countryCn || ch.countryCn || countryEn || regionCn || "";
    return (
      '<button type="button" class="meta-pill" data-open-ch-q="' +
      esc(jumpQ) +
      '" style="padding:1px 7px;background:var(--surface2);cursor:pointer;border:1px solid var(--line)" title="' +
      esc("点击查全套社媒与官方找客入口｜触达语种：" + ch.outreachLang + "｜工作周：" + ch.workWeek + "｜" + ch.pitchTip) +
      '">💬 首选：' +
      esc(ch.primaryIm) +
      "</button>"
    );
  }

  function bindChannelJumpButtons(scopeEl) {
    if (!scopeEl) return;
    scopeEl.querySelectorAll("button[data-open-ch-q]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var q = btn.getAttribute("data-open-ch-q") || "";
        openIntelWarehouse("channels", q);
      });
    });
  }

  function renderAuthGateCard(container, descText) {
    container.innerHTML =
      '<div class="card" style="text-align:center;padding:24px">' +
      '  <h4 style="margin:0 0 8px">🔒 请先登录成员账号查看云端永久商机沉淀库</h4>' +
      '  <p style="color:var(--muted);font-size:13px;margin:0 0 14px">' + esc(descText) + "</p>" +
      '  <div class="pills" style="justify-content:center;gap:8px">' +
      '    <button type="button" class="pill primary" id="btnIntelLoginNow">🔑 立即登录成员账号</button>' +
      '    <button type="button" class="pill" id="btnIntelGoChannels">🌍 免登录查「国别社媒与本地找客库」→</button>' +
      "  </div>" +
      "</div>";
    var loginBtn = d.getElementById("btnIntelLoginNow");
    if (loginBtn) {
      loginBtn.addEventListener("click", function () {
        var m = d.getElementById("fgIntelWarehouseModal");
        if (m) m.hidden = true;
        var authTrigger = d.getElementById("btnCloudAuth") || d.getElementById("btnFooterCloudAuth");
        if (authTrigger) authTrigger.click();
      });
    }
    var chBtn = d.getElementById("btnIntelGoChannels");
    if (chBtn) {
      chBtn.addEventListener("click", function () {
        openIntelWarehouse("channels", state.channelQ);
      });
    }
  }

  function renderChannelsTab(container) {
    if (!w.FG_CHANNELS) {
      container.innerHTML = '<div style="padding:16px;color:var(--muted)">国别社媒与本地渠道库未加载。</div>';
      return;
    }
    var profiles = w.FG_CHANNELS.COUNTRY_PROFILES || {};
    var regions = w.FG_CHANNELS.REGION_DEFAULTS || {};
    var entries = Object.keys(profiles).map(function (k) {
      var p = profiles[k];
      var disp = p.countryCn ? (p.countryCn + " · " + k) : k;
      return { key: k, name: disp, countryCn: p.countryCn || "", kind: "country", data: p };
    });
    Object.keys(regions).forEach(function (rk) {
      entries.push({ key: rk, name: rk + "（区域通用）", countryCn: rk, kind: "region", data: regions[rk] });
    });

    container.innerHTML =
      '<div class="pills" style="margin-bottom:10px;gap:6px">' +
      '  <input id="fgIntelChSearch" type="text" value="' + esc(state.channelQ || "") + '" placeholder="搜国家、软件或平台（如 越南 / 沙特 / Telegram / Zalo / LINE / 2GIS / EBRD / BOI）…" style="flex:1;min-width:220px;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:13px">' +
      '  <button type="button" class="pill primary" id="btnIntelChGo" style="min-height:32px;padding:4px 12px;font-size:12px">查询</button>' +
      '  <button type="button" class="pill" id="btnIntelChClear" style="min-height:32px;padding:4px 10px;font-size:12px">重置</button>' +
      '  <span class="meta-pill" id="fgIntelChCount"></span>' +
      "</div>" +
      '<div id="fgIntelChGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px"></div>';

    function updateGrid() {
      var ql = String(state.channelQ || "").trim().toLowerCase();
      var filtered = entries.filter(function (e) {
        if (!ql) return true;
        var hay = (
          e.key + " " + e.name + " " + e.countryCn + " " +
          e.data.primaryIm + " " + e.data.secondaryIm + " " +
          (e.data.social || []).join(" ") + " " +
          e.data.pitchTip + " " +
          (e.data.portals || []).map(function (p) { return p.name; }).join(" ")
        ).toLowerCase();
        return hay.indexOf(ql) >= 0;
      });
      // QA09: If user searches any of the 149 master countries without a dedicated card, synthesize an explicit regional-fallback card
      var masterList = (w.FG_GEO && typeof w.FG_GEO.listAllCountries === "function")
        ? w.FG_GEO.listAllCountries()
        : (Array.isArray(w.DATA) ? w.DATA : []);
      if (ql && masterList.length) {
        var dedicatedKeySet = Object.create(null);
        entries.forEach(function (e) {
          if (e.kind === "country") {
            dedicatedKeySet[String(e.key || "").toLowerCase()] = 1;
            if (e.countryCn) dedicatedKeySet[String(e.countryCn).toLowerCase()] = 1;
          }
        });
        var matchedMaster = masterList.filter(function (row) {
          if (!row || !row.country) return false;
          var en = String(row.country).toLowerCase();
          var cn = String(row.cn || "").toLowerCase();
          if (dedicatedKeySet[en] || (cn && dedicatedKeySet[cn])) return false;
          // Exact/prefix match always surfaces; substring match surfaces when no dedicated cards matched
          var exactOrPrefix = (en === ql || cn === ql || (ql.length >= 2 && (en.indexOf(ql) === 0 || (cn && cn.indexOf(ql) === 0))));
          var subMatch = !filtered.length && ((en && en.indexOf(ql) >= 0) || (cn && cn.indexOf(ql) >= 0));
          return exactOrPrefix || subMatch;
        }).slice(0, 6);
        if (matchedMaster.length) {
          var synthesized = matchedMaster.map(function (row) {
            var reg = String(row.region || "").trim();
            var fallbackData = w.FG_CHANNELS.getCountryChannel(row.country, reg);
            var cnName = row.cn || row.country;
            return {
              key: row.country,
              name: cnName + " · " + row.country + "（区域通用兜底 · 尚无本国专属卡）",
              countryCn: cnName,
              kind: "fallback",
              data: fallbackData,
            };
          });
          filtered = synthesized.concat(filtered);
        }
      }
      var cntEl = d.getElementById("fgIntelChCount");
      if (cntEl) cntEl.textContent = "共 " + filtered.length + " 条国别/区域路由";
      var gridEl = d.getElementById("fgIntelChGrid");
      if (!gridEl) return;
      gridEl.innerHTML =
        filtered
          .map(function (e) {
            var x = e.data;
            var portalsHtml = (x.portals || [])
              .map(function (p) {
                var pHref = safeHref(p.url);
                return pHref ? '<a class="pill" target="_blank" rel="noopener noreferrer" href="' + esc(pHref) + '" style="min-height:24px;padding:1px 8px;font-size:11.5px">🔗 ' + esc(p.name) + "</a>" : "";
              })
              .filter(Boolean)
              .join(" ");
            return (
              '<div class="radar-card" style="padding:12px">' +
              '  <div class="radar-card-head" style="margin-bottom:6px">' +
              '    <span class="fta-tag" style="margin-left:0">' + esc(e.name) + "</span>" +
              '    <span class="action-tag" style="margin-left:0">💬 首选：' + esc(x.primaryIm) + "</span>" +
              '    <span class="meta-pill" style="padding:1px 7px">次选：' + esc(x.secondaryIm) + "</span>" +
              '    <span class="meta-pill" style="padding:1px 7px">语种：' + esc(x.outreachLang) + "</span>" +
              '    <span class="meta-pill" style="padding:1px 7px">' + esc(x.workWeek) + "</span>" +
              "  </div>" +
              '  <div style="font-size:12.5px;margin-bottom:6px"><b>常用社媒/找客：</b>' + esc((x.social || []).join(" · ")) + "</div>" +
              '  <div style="font-size:12.5px;color:var(--brown);background:var(--surface2);padding:7px 10px;border-radius:8px;margin-bottom:8px">💡 ' + esc(x.pitchTip) + "</div>" +
              '  <div class="pills" style="gap:6px">' + portalsHtml + "</div>" +
              "</div>"
            );
          })
          .join("") || '<div style="color:var(--muted);padding:16px">未匹配到对应国家或平台，可点「清空」查看全部 ' + entries.length + " 条国别与区域路由。</div>";
    }

    var inp = d.getElementById("fgIntelChSearch");
    if (inp) {
      inp.addEventListener("input", function () {
        state.channelQ = inp.value;
        updateGrid();
      });
    }
    var goCh = d.getElementById("btnIntelChGo");
    if (goCh) {
      goCh.addEventListener("click", function () {
        state.channelQ = inp ? inp.value : "";
        updateGrid();
      });
    }
    var clr = d.getElementById("btnIntelChClear");
    if (clr) {
      clr.addEventListener("click", function () {
        state.channelQ = "";
        if (inp) {
          inp.value = "";
          inp.focus();
        }
        updateGrid();
      });
    }
    updateGrid();
  }

  function bindClaimButtons(scopeEl) {
    if (!scopeEl) return;
    scopeEl.querySelectorAll("button[data-claim-uid]").forEach(function (btn) {
      btn.addEventListener("click", async function () {
        var uid = btn.getAttribute("data-claim-uid");
        if (!uid) return;
        btn.disabled = true;
        btn.textContent = "加入中…";
        var cr = await apiCall("POST", "/api/intel/items/" + encodeURIComponent(uid) + "/claim");
        if (cr.ok) {
          btn.outerHTML = '<span class="fta-tag" style="margin-left:0">✅ ' + esc((cr.data && cr.data.message) || "已加入团队客户库") + "</span>";
          loadSummary();
        } else {
          btn.disabled = false;
          btn.textContent = "📥 加入团队客户库";
          if (w.showToast) w.showToast("加入失败：" + ((cr.data && cr.data.error) || cr.status));
        }
      });
    });
  }

  async function renderItemsTab(container) {
    if (!getAuthToken()) {
      renderAuthGateCard(container, "登录后可按国家、工业品大类、项目阶段、有无邮箱秒级检索全部历史抓取商机，并一键认领进团队公海。");
      return;
    }

    var prodOpts = PRODUCT_OPTIONS.map(function (p) {
      return '<option value="' + esc(p[0]) + '"' + (state.product === p[0] ? " selected" : "") + ">" + esc(p[1]) + "</option>";
    }).join("");
    var catOpts =
      '<option value="">全部阶段</option>' +
      Object.keys(CAT_LABELS)
        .map(function (k) {
          return '<option value="' + esc(k) + '"' + (state.cat === k ? " selected" : "") + ">" + esc(CAT_LABELS[k]) + "</option>";
        })
        .join("");

    container.innerHTML =
      '<div class="pills" style="margin-bottom:10px;gap:6px;flex-wrap:wrap">' +
      '  <select id="fgIntelCountry" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px"><option value="">全部国家</option></select>' +
      '  <select id="fgIntelProd" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">' + prodOpts + "</select>" +
      '  <select id="fgIntelCat" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">' + catOpts + "</select>" +
      '  <input id="fgIntelQ" type="text" value="' + esc(state.itemQ) + '" placeholder="搜国家、总包商、设计院、邮箱或项目名…" style="flex:1;min-width:180px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">' +
      '  <label style="display:inline-flex;align-items:center;gap:4px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="fgIntelHasContact"' + (state.hasContact ? " checked" : "") + "> 仅看有邮箱/电话</label>" +
      '  <button type="button" class="pill primary" id="btnIntelSearch" style="min-height:32px;padding:4px 12px;font-size:12.5px">查询</button>' +
      '  <button type="button" class="pill" id="btnIntelReset" style="min-height:32px;padding:4px 10px;font-size:12.5px">重置</button>' +
      "</div>" +
      '<div id="fgIntelItemsList" style="display:grid;gap:8px"><div style="padding:14px;color:var(--muted)">正在加载云端归档商机…</div></div>';

    populateCountrySelect("fgIntelCountry");

    function runQuery() {
      state.country = d.getElementById("fgIntelCountry").value;
      state.product = d.getElementById("fgIntelProd").value;
      state.cat = d.getElementById("fgIntelCat").value;
      state.itemQ = d.getElementById("fgIntelQ").value.trim();
      state.hasContact = d.getElementById("fgIntelHasContact").checked;
      fetchItems();
    }
    d.getElementById("btnIntelSearch").addEventListener("click", runQuery);
    d.getElementById("btnIntelReset").addEventListener("click", function () {
      state.country = "";
      state.product = "";
      state.cat = "";
      state.itemQ = "";
      state.hasContact = false;
      d.getElementById("fgIntelCountry").value = "";
      d.getElementById("fgIntelProd").value = "";
      d.getElementById("fgIntelCat").value = "";
      d.getElementById("fgIntelQ").value = "";
      d.getElementById("fgIntelHasContact").checked = false;
      fetchItems();
    });
    d.getElementById("fgIntelCountry").addEventListener("change", runQuery);
    d.getElementById("fgIntelProd").addEventListener("change", runQuery);
    d.getElementById("fgIntelCat").addEventListener("change", runQuery);
    d.getElementById("fgIntelHasContact").addEventListener("change", runQuery);
    d.getElementById("fgIntelQ").addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") runQuery();
    });

    async function fetchItems() {
      var listEl = d.getElementById("fgIntelItemsList");
      var qs = new URLSearchParams({ limit: "40" });
      if (state.country) qs.set("country", state.country);
      if (state.product) qs.set("product", state.product);
      if (state.cat) qs.set("cat", state.cat);
      if (state.itemQ) qs.set("q", state.itemQ);
      if (state.hasContact) qs.set("has_contact", "1");
      var res = await apiCall("GET", "/api/intel/items?" + qs.toString());
      if (!res.ok) {
        listEl.innerHTML = '<div style="padding:14px;color:var(--danger)">加载失败：' + esc((res.data && res.data.error) || ("HTTP " + res.status)) + "</div>";
        return;
      }
      var rows = (res.data && res.data.items) || [];
      if (!rows.length) {
        listEl.innerHTML = '<div style="padding:16px;color:var(--muted);text-align:center">当前筛选条件下暂无归档商机。</div>';
        return;
      }
      listEl.innerHTML =
        '<div style="font-size:12px;color:var(--muted)">共匹配 <b>' + esc(res.data.total) + "</b> 条永久归档商机（当前展示前 " + rows.length + " 条）</div>" +
        rows
          .map(function (it) {
            var tagsHtml = String(it.product_tags || "")
              .split(",")
              .filter(Boolean)
              .slice(0, 4)
              .map(function (t) {
                return '<span class="meta-pill" style="padding:1px 6px;font-size:11px">' + esc(PRODUCT_LABELS[t] || t) + "</span>";
              })
              .join(" ");
            var claimBtn = it.claimed_company_id
              ? '<span class="fta-tag" style="margin-left:0">✅ 已在团队客户库</span>'
              : '<button type="button" class="pill primary" data-claim-uid="' + esc(it.item_uid) + '" style="min-height:26px;padding:2px 10px;font-size:12px">📥 加入团队客户库</button>';
            var waHtml = "";
            if (it.contact_phone && w.FG_I18N_CATALOG && typeof w.FG_I18N_CATALOG.buildWhatsAppDirectLink === "function") {
              var waInfo = w.FG_I18N_CATALOG.buildWhatsAppDirectLink(it.contact_phone, it.country_en || it.country_cn, {
                company: it.buyer_name || "",
                product: it.product_tags || "industrial equipment",
                projectTitle: it.title || ""
              });
              if (waInfo && waInfo.ok) {
                waHtml =
                  '<a class="pill good-btn" target="_blank" rel="noopener noreferrer" href="' + esc(waInfo.waUrl) + '" title="' +
                  esc("母语直聊 WhatsApp（" + waInfo.langNameCn + " · " + waInfo.formatted + (waInfo.autoAddedCc ? " · 已自动补国际区号" : "") + "）") +
                  '" style="min-height:26px;padding:2px 10px;font-size:12px">💬 母语直聊 WhatsApp</a>';
              }
            }
            return (
              '<div class="radar-card" style="padding:11px">' +
              '  <div class="radar-card-head" style="margin-bottom:4px">' +
              '    <span class="fta-tag" style="margin-left:0">' + esc(CAT_LABELS[it.cat] || it.cat_label || it.cat) + "</span>" +
              '    <span class="meta-pill" style="padding:1px 7px">' + esc(it.country_cn || it.country_en) + "</span>" +
              channelBadgeHtml(it.country_en, it.region, it.country_cn) +
              tagsHtml +
              '    <span class="src-ok">' + esc(it.item_date) + " · 抓取 " + esc(it.seen_count) + " 次</span>" +
              "  </div>" +
              '  <div style="font-weight:800;font-size:14px;margin-bottom:4px">' + esc(it.title_cn || it.title) + "</div>" +
              '  <div style="font-size:12.5px;color:var(--muted);margin-bottom:6px">' +
              (it.buyer_name ? "<b>买家/机构：</b>" + esc(it.buyer_name) + " ｜ " : "") +
              (it.amount ? "<b>金额：</b>" + esc(it.amount) + " ｜ " : "") +
              (it.contact_email ? '<b>邮箱：</b><a target="_blank" rel="noopener noreferrer" href="' + esc(window.FG_PLAYBOOKS_V6 ? window.FG_PLAYBOOKS_V6.buildChromeWebmailUrl(null, { to: it.contact_email, subject: it.title || "Supply Inquiry" }) : ("https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(it.contact_email))) + '">' + esc(it.contact_email) + " ↗</a> ｜ " : "") +
              (it.contact_phone ? "<b>电话：</b>" + esc(it.contact_phone) + " ｜ " : "") +
              (it.deadline ? "<b>截标：</b>" + esc(it.deadline) : "") +
              "  </div>" +
              '  <div class="pills" style="gap:6px">' +
              claimBtn +
              waHtml +
              (function () {
                var srcHref = safeHref(it.source_url);
                return srcHref ? '<a class="pill" target="_blank" rel="noopener noreferrer" href="' + esc(srcHref) + '" style="min-height:26px;padding:2px 10px;font-size:12px">查看原文</a>' : "";
              }()) +
              "  </div>" +
              "</div>"
            );
          })
          .join("");

      bindClaimButtons(listEl);
      bindChannelJumpButtons(listEl);
    }

    fetchItems();
  }

  async function renderBuyersTab(container) {
    if (!getAuthToken()) {
      renderAuthGateCard(container, "登录后可按重复中标次数、国家、工业品大类和角色检索自动聚合的全球买家、中标总包商与工程设计院名录。");
      return;
    }
    var prodOpts = PRODUCT_OPTIONS.map(function (p) {
      return '<option value="' + esc(p[0]) + '"' + (state.product === p[0] ? " selected" : "") + ">" + esc(p[1]) + "</option>";
    }).join("");
    container.innerHTML =
      '<div class="pills" style="margin-bottom:10px;gap:6px;flex-wrap:wrap">' +
      '  <select id="fgBuyerCountry" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px"><option value="">全部国家</option></select>' +
      '  <select id="fgBuyerProd" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">' + prodOpts + "</select>" +
      '  <select id="fgBuyerRole" style="min-height:32px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">' +
      '    <option value="">全部角色</option>' +
      '    <option value="awarded_contractor"' + (state.role === "awarded_contractor" ? " selected" : "") + ">🏆 中标总包商</option>" +
      '    <option value="design_institute"' + (state.role === "design_institute" ? " selected" : "") + ">📐 设计院/咨询</option>" +
      '    <option value="project_owner"' + (state.role === "project_owner" ? " selected" : "") + ">🏛️ 招标业主</option>" +
      '    <option value="epc_news"' + (state.role === "epc_news" ? " selected" : "") + ">🏭 EPC/扩产企业</option>" +
      "  </select>" +
      '  <label style="display:inline-flex;align-items:center;gap:4px;font-size:12.5px;cursor:pointer"><input type="checkbox" id="fgBuyerRepeat"' + (state.minProjects >= 2 ? " checked" : "") + "> 🔥 仅看多次出现实力买家 (≥2)</label>" +
      '  <input id="fgBuyerQ" type="text" value="' + esc(state.buyerQ) + '" placeholder="搜买家公司名、设计院、国家或邮箱…" style="flex:1;min-width:180px;padding:6px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">' +
      '  <button type="button" class="pill primary" id="btnBuyerSearch" style="min-height:32px;padding:4px 12px;font-size:12.5px">查询</button>' +
      '  <button type="button" class="pill" id="btnBuyerReset" style="min-height:32px;padding:4px 10px;font-size:12.5px">重置</button>' +
      "</div>" +
      '<div id="fgIntelBuyersList" style="display:grid;gap:8px"><div style="padding:14px;color:var(--muted)">正在加载全球买家与设计院名录…</div></div>';

    populateCountrySelect("fgBuyerCountry");

    function runBuyerQuery() {
      state.country = d.getElementById("fgBuyerCountry").value;
      state.product = d.getElementById("fgBuyerProd").value;
      state.role = d.getElementById("fgBuyerRole").value;
      state.minProjects = d.getElementById("fgBuyerRepeat").checked ? 2 : 1;
      state.buyerQ = d.getElementById("fgBuyerQ").value.trim();
      fetchBuyers();
    }
    d.getElementById("btnBuyerSearch").addEventListener("click", runBuyerQuery);
    d.getElementById("btnBuyerReset").addEventListener("click", function () {
      state.country = "";
      state.product = "";
      state.role = "";
      state.minProjects = 1;
      state.buyerQ = "";
      d.getElementById("fgBuyerCountry").value = "";
      d.getElementById("fgBuyerProd").value = "";
      d.getElementById("fgBuyerRole").value = "";
      d.getElementById("fgBuyerRepeat").checked = false;
      d.getElementById("fgBuyerQ").value = "";
      fetchBuyers();
    });
    d.getElementById("fgBuyerCountry").addEventListener("change", runBuyerQuery);
    d.getElementById("fgBuyerProd").addEventListener("change", runBuyerQuery);
    d.getElementById("fgBuyerRole").addEventListener("change", runBuyerQuery);
    d.getElementById("fgBuyerRepeat").addEventListener("change", runBuyerQuery);
    d.getElementById("fgBuyerQ").addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") runBuyerQuery();
    });

    async function fetchBuyers() {
      var listEl = d.getElementById("fgIntelBuyersList");
      var qs = new URLSearchParams({ limit: "40", min_projects: String(state.minProjects) });
      if (state.country) qs.set("country", state.country);
      if (state.product) qs.set("product", state.product);
      if (state.role) qs.set("role", state.role);
      if (state.buyerQ) qs.set("q", state.buyerQ);
      var res = await apiCall("GET", "/api/intel/buyers?" + qs.toString());
      if (!res.ok) {
        listEl.innerHTML = '<div style="padding:14px;color:var(--danger)">加载失败：' + esc((res.data && res.data.error) || ("HTTP " + res.status)) + "</div>";
        return;
      }
      var rows = (res.data && res.data.buyers) || [];
      if (!rows.length) {
        listEl.innerHTML = '<div style="padding:16px;color:var(--muted);text-align:center">暂无匹配买家或设计院。</div>';
        return;
      }
      listEl.innerHTML =
        '<div style="font-size:12px;color:var(--muted)">共聚合 <b>' + esc(res.data.total) + "</b> 家去重买家/设计院</div>" +
        rows
          .map(function (b) {
            var repeatBadge =
              Number(b.project_count) >= 2
                ? '<span class="action-tag" style="margin-left:0;background:var(--orange);color:#fff">🔥 累计 ' + esc(b.project_count) + " 个项目</span>"
                : '<span class="meta-pill" style="padding:1px 7px">项目 ' + esc(b.project_count) + "</span>";
            var liQ = encodeURIComponent('site:linkedin.com/in/ "' + b.buyer_name + '" ("Procurement" OR "Purchasing" OR "Project Manager" OR "Engineer")');
            var claimBtn = b.claimed_company_id
              ? '<span class="fta-tag" style="margin-left:0">✅ 已在团队客户库</span>'
              : (b.latest_project_uid
                  ? '<button type="button" class="pill primary" data-claim-uid="' + esc(b.latest_project_uid) + '" style="min-height:26px;padding:2px 10px;font-size:12px">📥 加入团队客户库</button>'
                  : "");
            var buyerWaHtml = "";
            if (b.contact_phone && w.FG_I18N_CATALOG && typeof w.FG_I18N_CATALOG.buildWhatsAppDirectLink === "function") {
              var bWa = w.FG_I18N_CATALOG.buildWhatsAppDirectLink(b.contact_phone, b.country_en || b.country_cn, {
                company: b.buyer_name || "",
                product: "industrial valves, pumps & project equipment",
                projectTitle: b.latest_project_title || ""
              });
              if (bWa && bWa.ok) {
                buyerWaHtml =
                  '<a class="pill good-btn" target="_blank" rel="noopener noreferrer" href="' + esc(bWa.waUrl) + '" title="' +
                  esc("母语直聊 WhatsApp（" + bWa.langNameCn + " · " + bWa.formatted + (bWa.autoAddedCc ? " · 已自动补国际区号" : "") + "）") +
                  '" style="min-height:26px;padding:2px 10px;font-size:12px">💬 母语直聊 WhatsApp</a>';
              }
            }
            return (
              '<div class="radar-card" style="padding:11px">' +
              '  <div class="radar-card-head" style="margin-bottom:4px">' +
              '    <span class="fta-tag" style="margin-left:0">' + esc(ROLE_LABELS[b.buyer_role] || b.buyer_role) + "</span>" +
              repeatBadge +
              '    <span class="meta-pill" style="padding:1px 7px">' + esc(b.country_cn || b.country_en) + "</span>" +
              channelBadgeHtml(b.country_en, b.region, b.country_cn) +
              "  </div>" +
              '  <div style="font-weight:800;font-size:14px;margin-bottom:4px">' + esc(b.buyer_name) + "</div>" +
              '  <div style="font-size:12.5px;color:var(--muted);margin-bottom:6px">' +
              "<b>最近项目（" + esc(b.latest_project_date) + "）：</b>" + esc(b.latest_project_title) +
              (b.latest_amount ? " · <b>" + esc(b.latest_amount) + "</b>" : "") +
              (b.contact_email ? ' ｜ <b>邮箱：</b><a target="_blank" rel="noopener noreferrer" href="' + esc(window.FG_PLAYBOOKS_V6 ? window.FG_PLAYBOOKS_V6.buildChromeWebmailUrl(null, { to: b.contact_email, subject: b.latest_project_title || "Supply Inquiry" }) : ("https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(b.contact_email))) + '">' + esc(b.contact_email) + " ↗</a>" : "") +
              (b.contact_phone ? " ｜ <b>电话：</b>" + esc(b.contact_phone) : "") +
              "  </div>" +
              '  <div class="pills" style="gap:6px">' +
              claimBtn +
              buyerWaHtml +
              '    <a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=' + liQ + '" style="min-height:26px;padding:2px 10px;font-size:12px">👔 挖采购/总工 LinkedIn</a>' +
              "  </div>" +
              "</div>"
            );
          })
          .join("");

      bindClaimButtons(listEl);
      bindChannelJumpButtons(listEl);
    }

    fetchBuyers();
  }

  function renderTab(tab) {
    state.tab = tab;
    var body = d.getElementById("fgIntelBody");
    if (!body) return;
    if (tab === "autosocial") {
      if (w.FG_AUTO_SOCIAL && typeof w.FG_AUTO_SOCIAL.renderTab === "function") {
        w.FG_AUTO_SOCIAL.renderTab(body);
      } else {
        body.innerHTML = '<div style="padding:16px;color:var(--muted)">社媒全自动线索模块尚未加载。</div>';
      }
      return;
    }
    if (tab === "roi") {
      if (w.FG_ROI_UI && typeof w.FG_ROI_UI.renderRoiTab === "function") {
        w.FG_ROI_UI.renderRoiTab(body);
      } else {
        body.innerHTML = '<div style="padding:16px;color:var(--muted)">ROI 复盘看板模块尚未加载。</div>';
      }
      return;
    }
    if (tab === "channels") renderChannelsTab(body);
    else if (tab === "buyers") renderBuyersTab(body);
    else renderItemsTab(body);
  }

  function openIntelWarehouse(defaultTab, prefillQuery) {
    var modal = ensureModal();
    modal.hidden = false;
    var t = defaultTab || "items";
    if (typeof prefillQuery === "string") {
      if (t === "channels") state.channelQ = prefillQuery;
      else if (t === "buyers") state.buyerQ = prefillQuery;
      else state.itemQ = prefillQuery;
    }
    d.querySelectorAll("#fgIntelTabs button[data-intel-tab]").forEach(function (b) {
      b.classList.toggle("primary", b.getAttribute("data-intel-tab") === t);
    });
    loadSummary();
    renderTab(t);
  }

  function mountTriggers() {
    // 1. Add crisp trigger buttons next to "刷新最新情报" in radar-live
    var refreshBtn = d.getElementById("btnRefreshFeed");
    if (refreshBtn && !d.getElementById("btnOpenIntelWarehouse")) {
      var btn = d.createElement("button");
      btn.type = "button";
      btn.id = "btnOpenIntelWarehouse";
      btn.className = "pill";
      btn.textContent = "🗄️ 商机沉淀总库 & 国别渠道";
      btn.addEventListener("click", function () {
        openIntelWarehouse("items");
      });
      refreshBtn.insertAdjacentElement("afterend", btn);

      var asBtn = d.createElement("button");
      asBtn.type = "button";
      asBtn.id = "btnOpenAutoSocialPool";
      asBtn.className = "pill";
      asBtn.textContent = "🔥 社媒全自动热盘";
      asBtn.addEventListener("click", function () {
        if (typeof w.navigateTo === "function") {
          w.navigateTo("social-inbox-page");
        } else {
          openIntelWarehouse("autosocial");
        }
      });
      btn.insertAdjacentElement("afterend", asBtn);
    }
    // 2. Add quick channel router button in market-table meta strip
    var cmpBtn = d.getElementById("btnJumpCompare");
    if (cmpBtn && !d.getElementById("btnOpenCountryChannels")) {
      var cBtn = d.createElement("button");
      cBtn.type = "button";
      cBtn.id = "btnOpenCountryChannels";
      cBtn.className = "pill";
      cBtn.style.cssText = "min-height:28px;padding:2px 10px;font-size:12px";
      cBtn.textContent = "🌍 国别社媒与官方找客库";
      cBtn.addEventListener("click", function () {
        openIntelWarehouse("channels", "");
      });
      cmpBtn.insertAdjacentElement("afterend", cBtn);
    }
    // 3. Wire independent sidebar "全球线索库" (#btnTopOpenIntelWarehouse) or fallback inject if missing
    var existingTopBtn = d.getElementById("btnTopOpenIntelWarehouse");
    if (existingTopBtn) {
      if (!existingTopBtn._fgIntelBound) {
        existingTopBtn._fgIntelBound = true;
        existingTopBtn.addEventListener("click", function () {
          openIntelWarehouse("items");
        });
      }
    } else {
      var v3HubBtn = d.getElementById("btnOpenV3Hub");
      if (v3HubBtn) {
        var tBtn = d.createElement("button");
        tBtn.type = "button";
        tBtn.id = "btnTopOpenIntelWarehouse";
        tBtn.className = "pill fg-ghost-pill";
        tBtn.style.cssText = "min-height:30px;padding:2px 9px;font-size:12px";
        tBtn.title = "永久商机归档库、全球买家与设计院名录、各国社媒入口";
        tBtn.textContent = "🗄️ 全球线索库";
        tBtn.addEventListener("click", function () {
          openIntelWarehouse("items");
        });
        v3HubBtn.insertAdjacentElement("afterend", tBtn);
      }
    }
    // 4. Sync modal immediately when member logs in / logs out via FG_CLOUD
    if (w.FG_CLOUD && typeof w.FG_CLOUD.subscribe === "function") {
      w.FG_CLOUD.subscribe(function () {
        var modal = d.getElementById("fgIntelWarehouseModal");
        if (modal && !modal.hidden) {
          loadSummary();
          renderTab(state.tab);
        }
      });
    }
    // 5. V5.1 PushPlus personal WeChat S-tier deep-link (?open=autosocial or ?open=roi) -> full-page workspace!
    try {
      var sp = new URLSearchParams(w.location.search || "");
      if (sp.get("open") === "autosocial") {
        setTimeout(function () {
          if (typeof w.navigateTo === "function") {
            w.navigateTo("social-inbox-page");
          } else {
            openIntelWarehouse("autosocial");
          }
        }, 180);
      } else if (sp.get("open") === "roi") {
        setTimeout(function () {
          if (typeof w.navigateTo === "function") {
            w.navigateTo("ai-ops-page", { aiTab: "roi" });
          } else {
            openIntelWarehouse("roi");
          }
        }, 180);
      }
    } catch (e) {}
  }

  w.FG_INTEL_UI = {
    open: openIntelWarehouse,
  };

  if (d.readyState === "loading") {
    d.addEventListener("DOMContentLoaded", mountTriggers);
  } else {
    mountTriggers();
  }
})(window, document);
