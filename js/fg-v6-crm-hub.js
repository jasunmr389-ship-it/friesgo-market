/* FriesGo Global V6.0 — Unified Customer Pool Command Bar, 5-Gate Lead QC,
 * Inline Status Triage (Local + Cloud), Plan B Pool & Funnel View Switcher.
 */
(function (global) {
  "use strict";

  var localViewMode = "table"; // table | funnel
  var localBucket = "all"; // all | pending | contacted | interested | quoted | plan_b | peer

  global._fgV6CloudFilter = {
    bucket: "",
    tier_grade: "all",
    buyer_type: "all",
    peer_class: "all",
    source_channel: "all",
    stale_only: false,
    viewMode: "list",
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg) {
    if (typeof global.showToast === "function") global.showToast(msg);
    else if (typeof global.toast === "function") global.toast(msg);
  }

  function getActiveProfileKey() {
    var sel = document.getElementById("globalProdProfile");
    return (sel && sel.value) || "all";
  }

  function mountCloudUnifiedBar() {
    var cloudView = document.getElementById("cloudPoolView");
    if (!cloudView || document.getElementById("v6CloudHubBar")) return;

    var bar = document.createElement("div");
    bar.id = "v6CloudHubBar";
    bar.style.cssText = "padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface2);margin-bottom:8px";
    bar.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">'
      + '  <div class="pills fg-pill-scroll-row" id="v6CloudBucketPills" style="margin:0;gap:5px;flex:1 1 320px;max-width:100%">'
      + '    <button type="button" class="pill" data-v6-bucket="" aria-pressed="true" style="min-height:28px;padding:2px 9px;font-size:12px">🌐 全部 <span id="v6CntTotal"></span></button>'
      + '    <button type="button" class="pill" data-v6-bucket="raw" aria-pressed="false" style="min-height:28px;padding:2px 9px;font-size:12px">📥 待筛选 <span id="v6CntRaw"></span></button>'
      + '    <button type="button" class="pill" data-v6-bucket="pool" aria-pressed="false" style="min-height:28px;padding:2px 9px;font-size:12px">🌊 团队公海 <span id="v6CntPool"></span></button>'
      + '    <button type="button" class="pill" data-v6-bucket="mine" aria-pressed="false" style="min-height:28px;padding:2px 9px;font-size:12px">🎯 跟进中 <span id="v6CntActive"></span></button>'
      + '    <button type="button" class="pill" data-v6-bucket="plan_b" aria-pressed="false" style="min-height:28px;padding:2px 9px;font-size:12px">📌 Plan B <span id="v6CntPlanB"></span></button>'
      + '    <button type="button" class="pill" data-v6-bucket="peer" aria-pressed="false" style="min-height:28px;padding:2px 9px;font-size:12px">🚫 同行 <span id="v6CntPeer"></span></button>'
      + '  </div>'
      + '  <div class="pills" style="margin:0;gap:5px;flex:0 0 auto">'
      + '    <button type="button" class="pill" id="btnV6SyncSources" style="min-height:28px;padding:2px 9px;font-size:11.5px;border-color:color-mix(in srgb,var(--orange) 40%,var(--line));color:var(--high)">⚡ 汇入线索</button>'
      + '    <button type="button" class="pill" id="btnV6CloudViewToggle" style="min-height:28px;padding:2px 9px;font-size:11.5px">📊 漏斗</button>'
      + '  </div>'
      + '</div>'
      + '<div id="v6SyncSummaryMsg" hidden class="src-ok" style="font-size:11.5px;margin-top:6px"></div>'
      + '<div id="v6Stale27dBanner" hidden style="margin-top:6px;padding:6px 10px;border-radius:8px;border:1px solid #f59e0b;background:rgba(245,158,11,0.12);font-size:12px;display:none;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">'
      + '  <span id="v6Stale27dText" style="color:var(--ink);font-weight:700"></span>'
      + '  <button type="button" class="pill" id="btnV6StaleFilter" style="min-height:26px;padding:2px 10px;font-size:11.5px;border-color:#d97706">查看未跟进客户</button>'
      + '</div>';

    var listBody = document.getElementById("cloudPoolListBody");
    if (listBody && listBody.parentNode) {
      listBody.parentNode.insertBefore(bar, listBody);
    } else {
      cloudView.prepend(bar);
    }

    // Mount 3 V6 secondary selects inside #v6AdvancedFiltersWrap (collapsed by default)
    var advWrap = document.getElementById("v6AdvancedFiltersWrap");
    var resetAdvBtn = document.getElementById("btnPoolResetAdvFilters");
    var advHtml =
      '<select id="v6CloudTierFilter" style="min-height:30px;padding:2px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12px;max-width:100%;min-width:0">'
      + '  <option value="all">全部级别 (S/A/B/C)</option><option value="S">🔴 S级 (热线索/中标带号)</option><option value="A">🟠 A级 (高意向/可联系)</option><option value="B">🟡 B级 (常规待验证)</option><option value="C">⚪ C级 (低优先)</option>'
      + '</select>'
      + '<select id="v6CloudSourceFilter" style="min-height:30px;padding:2px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12px;max-width:100%;min-width:0">'
      + '  <option value="all">全部来源渠道</option><option value="intel_buyer">🏛️ 全球线索库买家</option><option value="social_youtube">▶️ YouTube 社媒</option><option value="social_tiktok">🎵 TikTok 社媒</option><option value="social_facebook">📘 Facebook 社媒</option><option value="social_instagram">📸 Instagram 社媒</option><option value="social_reddit">💬 Reddit 社区</option><option value="social_telegram">✈️ Telegram 采购</option><option value="social_linkedin">👔 LinkedIn 动态</option><option value="manual">✍️ 手工建档</option><option value="osm">🗺️ OSM 核实转入</option>'
      + '</select>'
      + '<select id="v6CloudBuyerTypeFilter" style="min-height:30px;padding:2px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12px;max-width:100%;min-width:0">'
      + '  <option value="all">全部客户类型</option><option value="epc_contractor">🏗️ EPC总包商</option><option value="mep_subcontractor">🔧 机电/管道分包商</option><option value="utility_owner">🏛️ 市政水务/能源业主</option><option value="distributor_importer">📦 工程分销商/进口商</option><option value="industrial_end_user">🏭 工业终端工厂</option>'
      + '</select>';
    if (advWrap) {
      var tmpAdv = document.createElement("div");
      tmpAdv.innerHTML = advHtml;
      while (tmpAdv.firstChild) {
        if (resetAdvBtn && resetAdvBtn.parentNode === advWrap) {
          advWrap.insertBefore(tmpAdv.firstChild, resetAdvBtn);
        } else {
          advWrap.appendChild(tmpAdv.firstChild);
        }
      }
    } else {
      var fbSec = document.createElement("div");
      fbSec.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;margin-top:6px";
      fbSec.innerHTML = advHtml;
      bar.appendChild(fbSec);
    }

    var bucketStageMap = { raw: "raw_pending", pool: "verified_pool", mine: "active" };
    var stageBucketMap = { raw_pending: "raw", verified_pool: "pool", active: "mine", all: "" };

    function syncBucketPillsUi(activeBucket) {
      bar.querySelectorAll("button[data-v6-bucket]").forEach(function (x) {
        x.setAttribute("aria-pressed", (x.getAttribute("data-v6-bucket") || "") === activeBucket ? "true" : "false");
      });
    }

    global._fgV6SyncStageFromSelect = function (stageVal) {
      var mappedBucket = Object.prototype.hasOwnProperty.call(stageBucketMap, stageVal) ? stageBucketMap[stageVal] : "";
      global._fgV6CloudFilter.bucket = mappedBucket;
      global._fgV6CloudFilter.stale_only = false;
      syncBucketPillsUi(mappedBucket);
    };

    bar.querySelectorAll("button[data-v6-bucket]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var b = btn.getAttribute("data-v6-bucket") || "";
        global._fgV6CloudFilter.bucket = b;
        global._fgV6CloudFilter.stale_only = false;
        syncBucketPillsUi(b);
        var stageSel = document.getElementById("cloudPoolStage");
        if (stageSel) {
          stageSel.value = Object.prototype.hasOwnProperty.call(bucketStageMap, b) ? bucketStageMap[b] : "all";
        }
        if (global._fgV6CloudBridge) global._fgV6CloudBridge.reload(true);
      });
    });

    var staleFilterBtn = document.getElementById("btnV6StaleFilter");
    if (staleFilterBtn) {
      staleFilterBtn.addEventListener("click", function () {
        global._fgV6CloudFilter.stale_only = !global._fgV6CloudFilter.stale_only;
        if (global._fgV6CloudFilter.stale_only) {
          global._fgV6CloudFilter.bucket = "";
          syncBucketPillsUi("");
          var stageSel = document.getElementById("cloudPoolStage");
          if (stageSel) stageSel.value = "all";
        }
        if (global._fgV6CloudBridge) global._fgV6CloudBridge.reload(true);
      });
    }

    var tierSel = document.getElementById("v6CloudTierFilter");
    if (tierSel) {
      tierSel.addEventListener("change", function () {
        global._fgV6CloudFilter.tier_grade = tierSel.value;
        if (typeof global._fgUpdateMoreFiltersBadge === "function") global._fgUpdateMoreFiltersBadge();
        if (global._fgV6CloudBridge) global._fgV6CloudBridge.reload(true);
      });
    }
    var srcSel = document.getElementById("v6CloudSourceFilter");
    if (srcSel) {
      srcSel.addEventListener("change", function () {
        global._fgV6CloudFilter.source_channel = srcSel.value;
        if (typeof global._fgUpdateMoreFiltersBadge === "function") global._fgUpdateMoreFiltersBadge();
        if (global._fgV6CloudBridge) global._fgV6CloudBridge.reload(true);
      });
    }
    var btSel = document.getElementById("v6CloudBuyerTypeFilter");
    if (btSel) {
      btSel.addEventListener("change", function () {
        global._fgV6CloudFilter.buyer_type = btSel.value;
        if (typeof global._fgUpdateMoreFiltersBadge === "function") global._fgUpdateMoreFiltersBadge();
        if (global._fgV6CloudBridge) global._fgV6CloudBridge.reload(true);
      });
    }
    var viewBtn = document.getElementById("btnV6CloudViewToggle");
    if (viewBtn) {
      viewBtn.addEventListener("click", function () {
        global._fgV6CloudFilter.viewMode = global._fgV6CloudFilter.viewMode === "funnel" ? "list" : "funnel";
        viewBtn.textContent = global._fgV6CloudFilter.viewMode === "funnel" ? "📋 列表" : "📊 漏斗";
        if (global._fgV6CloudBridge) global._fgV6CloudBridge.reload(false);
      });
    }
    var syncBtn = document.getElementById("btnV6SyncSources");
    if (syncBtn) {
      syncBtn.addEventListener("click", async function () {
        if (!global.FG_CLOUD || typeof global.FG_CLOUD.syncUnifiedSources !== "function") {
          toast("请先登录团队成员账号后再同步云端客户池");
          return;
        }
        syncBtn.disabled = true;
        var intelCursor = "";
        var socialCursor = "";
        var totIntelIns = 0;
        var totIntelSkip = 0;
        var totSocIns = 0;
        var totSocSkip = 0;
        var totSocHot = 0;
        var totalNow = 0;
        var loops = 0;
        var hasMore = true;
        try {
          while (hasMore && loops < 20) {
            loops++;
            syncBtn.textContent = loops === 1 ? "⏳ 正在去重汇入…" : ("⏳ 正在汇入第 " + loops + " 批…");
            var r = await global.FG_CLOUD.syncUnifiedSources({
              include_intel: true,
              include_social: true,
              batch_size: 200,
              intel_cursor: intelCursor,
              social_cursor: socialCursor,
            });
            if (!r.ok) {
              toast("❌ 汇入失败：" + ((r.data && r.data.error) || ("HTTP " + r.status)));
              syncBtn.disabled = false;
              syncBtn.textContent = "⚡ 汇入线索";
              return;
            }
            var s = (r.data && r.data.synced) || {};
            totIntelIns += Number(s.intel_inserted || 0);
            totIntelSkip += Number(s.intel_skipped || 0);
            totSocIns += Number(s.social_inserted || 0);
            totSocSkip += Number(s.social_skipped || 0);
            totSocHot = Number(s.social_kept_hot_inbox || 0) + totSocHot;
            totalNow = Number(s.total_companies_now || totalNow);
            hasMore = Boolean(s.has_more);
            intelCursor = s.next_intel_cursor || intelCursor;
            socialCursor = s.next_social_cursor || socialCursor;
          }
          syncBtn.disabled = false;
          syncBtn.textContent = "⚡ 汇入线索";
          var msg = "✅ 汇入完成：商机买家 +" + totIntelIns + "（跳过重复 " + totIntelSkip + "）｜社媒线索 +" + totSocIns + "（跳过 " + totSocSkip + (totSocHot ? "，留热盘待私信 " + totSocHot : "") + "）｜当前统一大池共 " + totalNow + " 家！";
          toast(msg);
          var sm = document.getElementById("v6SyncSummaryMsg");
          if (sm) {
            sm.hidden = false;
            sm.textContent = msg;
          }
          if (global._fgV6CloudBridge) global._fgV6CloudBridge.reload(true);
        } catch (err) {
          syncBtn.disabled = false;
          syncBtn.textContent = "⚡ 汇入线索";
          toast("❌ 汇入异常：" + ((err && err.message) || "网络错误"));
        }
      });
    }
  }

  function updateCloudBucketBadges(counts) {
    if (!counts) return;
    var map = {
      v6CntTotal: counts.total,
      v6CntRaw: counts.raw,
      v6CntPool: counts.pool,
      v6CntActive: counts.active,
      v6CntPlanB: counts.plan_b,
      v6CntPeer: counts.peer,
    };
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = "(" + Number(map[id] || 0) + ")";
    });
    var staleBanner = document.getElementById("v6Stale27dBanner");
    var staleText = document.getElementById("v6Stale27dText");
    var staleBtn = document.getElementById("btnV6StaleFilter");
    var staleCnt = Number(counts.stale_27d || 0);
    if (staleBanner && staleText) {
      if (staleCnt > 0 || (global._fgV6CloudFilter && global._fgV6CloudFilter.stale_only)) {
        staleBanner.hidden = false;
        staleBanner.style.display = "flex";
        staleText.textContent = "⏰ 27天未跟进提醒：当前有 " + staleCnt + " 家跟进中客户已超过 27 天无新联系记录（仅提醒，暂不自动回收公海）";
        if (staleBtn) {
          staleBtn.textContent = (global._fgV6CloudFilter && global._fgV6CloudFilter.stale_only) ? "↩️ 返回全部客户" : ("查看这 " + staleCnt + " 家");
        }
      } else {
        staleBanner.hidden = true;
        staleBanner.style.display = "none";
      }
    }
  }

  // ===== 5-Gate Lead QC & Programmatic Dedup Drawer (Works in BOTH Guest & Cloud Mode!) =====
  function mountFiveGateQcDrawer() {
    var toolsSec = document.getElementById("tools");
    if (!toolsSec || document.getElementById("v6FiveGateDrawer")) return;

    var drawer = document.createElement("details");
    drawer.id = "v6FiveGateDrawer";
    drawer.className = "adv-drawer";
    drawer.style.cssText = "margin-bottom:12px;border:1px solid var(--line);border-radius:12px;background:var(--surface)";
    drawer.innerHTML =
      '<summary style="padding:10px 14px;font-weight:800;font-size:13.5px;color:var(--brown);cursor:pointer">'
      + '🛡️ V6.0 买家入库 5 道门控质检仪（物理级别一票否决 · 3类同行鉴别 · 域名+手机后9位去重 · 涉俄/白俄合规）'
      + '</summary>'
      + '<div style="padding:12px 14px;border-top:1px dashed var(--line)">'
      + '  <div class="flag-note" style="margin:0 0 10px">支持全部 <b>9 大产品线</b>（自动读取顶部所选产品画像）。贴入任意候选客户信息，30 秒完成入库前 5 道门控核验，防止民用五金店、纯同行和重复号污染公海库。</div>'
      + '  <div class="form-grid-4" style="gap:8px;margin-bottom:8px">'
      + '    <input id="v6QcCompany" type="text" placeholder="候选公司名（如 Too KazTeploMontazh）" style="min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '    <input id="v6QcCountry" type="text" placeholder="国家英文（如 Kazakhstan / Belarus / UAE）" style="min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '    <input id="v6QcWebEmail" type="text" placeholder="官网 URL 或 公开邮箱" style="min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '    <input id="v6QcPhone" type="text" placeholder="公开手机号 / WhatsApp（自动取后9位去重）" style="min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '  </div>'
      + '  <textarea id="v6QcDesc" rows="2" placeholder="贴入官网主营业务、IG/2GIS 简介或项目描述（例如：Производство БТП и ИТП, Danfoss MSV-F2 DN100 PN16...）" style="width:100%;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px;resize:vertical"></textarea>'
      + '  <div class="pills" style="margin-top:8px;gap:6px">'
      + '    <button type="button" class="pill primary" id="btnV6RunQc" style="min-height:30px;padding:3px 12px;font-size:12.5px">🔍 执行 5 道门控质检</button>'
      + '    <button type="button" class="pill good-btn" id="btnV6QcSaveLead" style="min-height:30px;padding:3px 12px;font-size:12.5px" disabled>✅ 质检通过并建档入池</button>'
      + '  </div>'
      + '  <div id="v6QcResultBox" style="margin-top:10px"></div>'
      + '</div>';

    var cloudViewEl = document.getElementById("cloudPoolView");
    if (cloudViewEl && cloudViewEl.parentNode) {
      cloudViewEl.parentNode.insertBefore(drawer, cloudViewEl.nextSibling);
    } else {
      toolsSec.appendChild(drawer);
    }

    var lastQcPayload = null;
    var btnRun = document.getElementById("btnV6RunQc");
    var btnSave = document.getElementById("btnV6QcSaveLead");
    var outBox = document.getElementById("v6QcResultBox");

    if (btnRun) {
      btnRun.addEventListener("click", function () {
        var pbApi = global.FG_PLAYBOOKS_V6;
        if (!pbApi) return;
        var comp = (document.getElementById("v6QcCompany").value || "").trim();
        var ctry = (document.getElementById("v6QcCountry").value || "").trim() || "Kazakhstan";
        var webOrEm = (document.getElementById("v6QcWebEmail").value || "").trim();
        var phone = (document.getElementById("v6QcPhone").value || "").trim();
        var desc = (document.getElementById("v6QcDesc").value || "").trim();
        if (!comp) { toast("请先填写候选公司名"); return; }

        var profKey = getActiveProfileKey();
        var email = webOrEm.indexOf("@") > 0 ? webOrEm : "";
        var website = email ? "" : webOrEm;
        var hay = [comp, desc, webOrEm, phone].join(" ");

        var g1 = pbApi.evaluatePhysicalGate(hay, profKey);
        var g2 = pbApi.classifyPeer(hay, website, profKey);
        var g3 = pbApi.checkComplianceV6(ctry, hay, website);
        var existingAll = []
          .concat(typeof global._fgV6GetLocalLeads === "function" ? global._fgV6GetLocalLeads() : [])
          .concat(global._fgV6CloudBridge ? global._fgV6CloudBridge.getItems() : []);
        var g4 = pbApi.programmaticDedupe([{ canonical_name: comp, country_en: ctry, website: website, email: email, phone: phone }], existingAll)[0];
        var g5EmailOk = !email || (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && (website || email.indexOf("@gmail") < 0));

        var hardBlocked = g1.grade === "retail_reject" || g2.peerClass === "direct_peer" || g3.level === "red" || (g4 && g4.duplicate);
        var clsMap = { good: "lv-green", warn: "lv-yellow", danger: "lv-red", muted: "" };

        outBox.innerHTML =
          '<div class="v2-guard-bar ' + (hardBlocked ? "lv-red" : "lv-green") + '" style="margin-bottom:8px">'
          + '<b>' + (hardBlocked ? "⛔ 门控未通过（建议拦截，不要污染公海）" : "✅ 5 道门控核验通过（可入库开发）") + '</b> · 当前产品画像：' + esc(pbApi.getPlaybook(profKey).shortLabel)
          + '</div>'
          + '<div style="display:grid;gap:6px;font-size:12.5px">'
          + '  <div class="fb-log-item"><b>门控 1 · 物理级别筛查：</b><span class="' + (clsMap[g1.color] || "") + '">' + esc(g1.label) + '</span> — ' + esc(g1.summary) + '</div>'
          + '  <div class="fb-log-item"><b>门控 2 · 3类同行鉴别：</b>' + esc(g2.label) + ' — ' + esc(g2.reason) + '</div>'
          + '  <div class="fb-log-item"><b>门控 3 · 制裁与涉俄/白俄合规：</b>' + esc(g3.label) + ' — ' + esc(g3.guidance) + '</div>'
          + '  <div class="fb-log-item"><b>门控 4 · 域名+手机号后9位程序化去重：</b>' + (g4 && g4.duplicate ? ('<span class="mx-bad">⛔ ' + esc(g4.reason) + '</span>') : ('<span class="mx-ok">✅ 零重复通过</span>' + (g4 && g4.phoneLast9 ? ('（后9位 …' + esc(g4.phoneLast9) + '）') : ''))) + '</div>'
          + '  <div class="fb-log-item"><b>门控 5 · 邮箱与官网真实性：</b>' + (email ? (g5EmailOk ? '✅ 邮箱格式有效，发送前请确认来自官网/名片实证而非猜测' : '⚠️ 公共免费邮箱或缺少官网核验，建议优先用 WhatsApp / 官网实证') : '⚪ 未填邮箱（如走 WhatsApp/Telegram 直连则无需编造邮箱）') + '</div>'
          + '</div>';

        lastQcPayload = hardBlocked ? null : {
          canonical_name: comp,
          country_en: ctry,
          website: website,
          email: email,
          phone: phone,
          product_summary: pbApi.getPlaybook(profKey).shortLabel,
          product_line: profKey,
          tier_grade: g1.grade === "industrial" ? "A" : "B",
          peer_class: g2.peerClass,
          russia_reexport_risk: g3.russiaReexportRisk,
          note: "[V6质检通过] " + desc.slice(0, 240) + (g3.level === "amber" ? (" · " + g3.label) : ""),
        };
        if (btnSave) btnSave.disabled = !lastQcPayload;
      });
    }

    if (btnSave) {
      btnSave.addEventListener("click", function () {
        if (!lastQcPayload) return;
        var cloudState = global.FG_CLOUD && global.FG_CLOUD.getState();
        if (cloudState && cloudState.loggedIn && !cloudState.requireTotpSetup) {
          btnSave.disabled = true;
          global.FG_CLOUD.createCompany(Object.assign({ source_type: "manual", source_channel: "qc_gate", pool_stage: "verified_pool" }, lastQcPayload)).then(function (r) {
            btnSave.disabled = false;
            if (!r.ok) { toast("❌ 云端建档失败：" + ((r.data && r.data.error) || ("HTTP " + r.status))); return; }
            toast("✅ 已通过 5 道门控并写入团队云端统一公海！");
            lastQcPayload = null;
            btnSave.disabled = true;
            if (global._fgV6CloudBridge) global._fgV6CloudBridge.reload(true);
          });
        } else if (typeof global.addCustomerToCrm === "function") {
          global.addCustomerToCrm({
            company: lastQcPayload.canonical_name,
            country: lastQcPayload.country_en,
            website: lastQcPayload.website,
            email: lastQcPayload.email,
            phone: lastQcPayload.phone,
            product: lastQcPayload.product_summary,
            note: lastQcPayload.note,
            source: "V6质检建档",
          });
          toast("✅ 已通过 5 道门控并写入本地客户库！");
          lastQcPayload = null;
          btnSave.disabled = true;
        }
      });
    }
  }

  // ===== Local CRM Inline Triage Bar + Funnel Board Switcher =====
  function mountLocalTriageControls() {
    var localWrap = document.getElementById("localCrmCardWrap");
    if (!localWrap || document.getElementById("v6LocalTriageBar")) return;
    var splitWrap = document.getElementById("crmSplitWrap");
    if (!splitWrap || !splitWrap.parentNode) return;

    var bar = document.createElement("div");
    bar.id = "v6LocalTriageBar";
    bar.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--surface2);margin-bottom:10px";
    bar.innerHTML =
      '<div class="pills" id="v6LocalBucketPills" style="margin:0;gap:5px">'
      + '  <span style="font-size:12px;font-weight:800;color:var(--brown)">⚡ 状态视图：</span>'
      + '  <button type="button" class="pill" data-lb="all" aria-pressed="true" style="min-height:26px;padding:2px 8px;font-size:11.5px">全部</button>'
      + '  <button type="button" class="pill" data-lb="pending" aria-pressed="false" style="min-height:26px;padding:2px 8px;font-size:11.5px">待跟进</button>'
      + '  <button type="button" class="pill" data-lb="contacted" aria-pressed="false" style="min-height:26px;padding:2px 8px;font-size:11.5px">已联系</button>'
      + '  <button type="button" class="pill" data-lb="interested" aria-pressed="false" style="min-height:26px;padding:2px 8px;font-size:11.5px">🔥有意向/推进中</button>'
      + '  <button type="button" class="pill" data-lb="quoted" aria-pressed="false" style="min-height:26px;padding:2px 8px;font-size:11.5px">已报价/成交</button>'
      + '  <button type="button" class="pill" data-lb="plan_b" aria-pressed="false" style="min-height:26px;padding:2px 8px;font-size:11.5px">📌Plan B</button>'
      + '  <button type="button" class="pill" data-lb="peer" aria-pressed="false" style="min-height:26px;padding:2px 8px;font-size:11.5px">🚫同行过滤</button>'
      + '</div>'
      + '<button type="button" class="pill" id="btnV6LocalFunnelToggle" style="min-height:26px;padding:2px 9px;font-size:11.5px">📊 切到漏斗看板</button>';

    splitWrap.parentNode.insertBefore(bar, splitWrap);

    var funnelDiv = document.createElement("div");
    funnelDiv.id = "v6LocalFunnelView";
    funnelDiv.hidden = true;
    funnelDiv.style.marginBottom = "10px";
    splitWrap.parentNode.insertBefore(funnelDiv, splitWrap);

    bar.querySelectorAll("button[data-lb]").forEach(function (b) {
      b.addEventListener("click", function () {
        localBucket = b.getAttribute("data-lb") || "all";
        bar.querySelectorAll("button[data-lb]").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        applyLocalEnhancements(typeof global._fgV6GetLocalLeads === "function" ? global._fgV6GetLocalLeads() : []);
      });
    });

    var togBtn = document.getElementById("btnV6LocalFunnelToggle");
    if (togBtn) {
      togBtn.addEventListener("click", function () {
        localViewMode = localViewMode === "funnel" ? "table" : "funnel";
        togBtn.textContent = localViewMode === "funnel" ? "📋 切回客户表格" : "📊 切到漏斗看板";
        applyLocalEnhancements(typeof global._fgV6GetLocalLeads === "function" ? global._fgV6GetLocalLeads() : []);
      });
    }
  }

  function matchLocalBucket(lead, bkt) {
    if (bkt === "all") return true;
    var st = String((lead && lead.stage) || "待开发");
    var meta = (lead && lead._v6Meta) || {};
    if (bkt === "peer") return meta.peer_class === "direct_peer" || st === "同行过滤";
    if (bkt === "plan_b") return Boolean(meta.plan_b_wake_at) || st === "Plan B 备选";
    if (bkt === "quoted") return st === "已报价" || st === "已成交";
    if (bkt === "interested") return st === "有意向" || st === "推进中" || st === "寄样/核型";
    if (bkt === "contacted") return st === "已建联" || st === "已联系";
    if (bkt === "pending") return st === "待开发" || st === "跟进中" || !st;
    return true;
  }

  function applyLocalEnhancements(leads) {
    mountLocalTriageControls();
    var list = Array.isArray(leads) ? leads : [];
    var splitWrap = document.getElementById("crmSplitWrap");
    var funnelDiv = document.getElementById("v6LocalFunnelView");
    var fb2 = document.getElementById("followBody");

    if (localViewMode === "funnel" && funnelDiv && splitWrap) {
      splitWrap.hidden = true;
      funnelDiv.hidden = false;
      var cols = [
        { k: "pending", title: "📥 待跟进/待开发", items: [] },
        { k: "contacted", title: "📤 已联系/已建联", items: [] },
        { k: "interested", title: "🔥 有意向/推进中", items: [] },
        { k: "quoted", title: "📄 已报价/成交", items: [] },
        { k: "plan_b", title: "📌 Plan B / 同行", items: [] },
      ];
      list.slice(0, 300).forEach(function (l) {
        if (matchLocalBucket(l, "peer") || matchLocalBucket(l, "plan_b")) cols[4].items.push(l);
        else if (matchLocalBucket(l, "quoted")) cols[3].items.push(l);
        else if (matchLocalBucket(l, "interested")) cols[2].items.push(l);
        else if (matchLocalBucket(l, "contacted")) cols[1].items.push(l);
        else cols[0].items.push(l);
      });
      funnelDiv.innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">' + cols.map(function (col) {
        return '<div style="background:var(--surface2);border:1px solid var(--line);border-radius:10px;padding:10px">'
          + '<div style="font-size:12.5px;font-weight:800;color:var(--brown);margin-bottom:8px;display:flex;justify-content:space-between"><span>' + esc(col.title) + '</span><span class="meta-pill" style="padding:0 7px">' + col.items.length + '</span></div>'
          + (col.items.length
            ? '<div style="display:grid;gap:7px">' + col.items.slice(0, 25).map(function (l) {
                return '<div style="background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:8px;font-size:12px">'
                  + '<div style="font-weight:800">' + esc(l.company) + '</div>'
                  + '<div class="src-ok">' + esc(l.country) + ' · ' + esc(l.stage || "待开发") + '</div>'
                  + '<div class="pills" style="margin-top:5px;gap:4px">'
                  + '<button type="button" class="pill good-btn" data-ltri-id="' + esc(l.id) + '" data-ltri-act="interested" style="min-height:22px;padding:1px 6px;font-size:11px">有意向</button>'
                  + '<button type="button" class="pill" data-ltri-id="' + esc(l.id) + '" data-ltri-act="quoted" style="min-height:22px;padding:1px 6px;font-size:11px">已报价</button>'
                  + '<button type="button" class="pill" data-ltri-id="' + esc(l.id) + '" data-ltri-act="plan_b" style="min-height:22px;padding:1px 6px;font-size:11px">Plan B</button>'
                  + '</div></div>';
              }).join("") + '</div>'
            : '<div class="src-ok" style="text-align:center;padding:12px">暂无</div>')
          + '</div>';
      }).join("") + '</div>';
      funnelDiv.querySelectorAll("[data-ltri-id]").forEach(function (b) {
        b.addEventListener("click", function () {
          if (typeof global._fgV6QuickTriageLocal === "function") {
            global._fgV6QuickTriageLocal(b.getAttribute("data-ltri-id"), b.getAttribute("data-ltri-act"));
            toast("✅ 已一键更新客户跟进状态");
          }
        });
      });
      return;
    }

    if (splitWrap) splitWrap.hidden = false;
    if (funnelDiv) funnelDiv.hidden = true;

    // Enhance table rows with inline 1-click triage buttons + bucket filtering (lightweight, <= 200 visible rows)
    if (!fb2) return;
    var leadById = {};
    list.forEach(function (l) { if (l && l.id) leadById[l.id] = l; });
    var rows = fb2.querySelectorAll("tr.crm-row-tr[data-crm-open]");
    rows.forEach(function (tr) {
      var lid = tr.getAttribute("data-crm-open");
      var lead = leadById[lid];
      if (!lead) return;
      tr.style.display = matchLocalBucket(lead, localBucket) ? "" : "none";
      var actionTd = tr.lastElementChild;
      if (!actionTd || actionTd.querySelector(".v6-inline-triage")) return;
      var strip = document.createElement("div");
      strip.className = "v6-inline-triage";
      strip.style.cssText = "display:flex;gap:3px;flex-wrap:wrap;margin-top:4px";
      strip.innerHTML =
        '<button type="button" class="pill" data-ltri-id="' + esc(lid) + '" data-ltri-act="contacted" style="min-height:22px;padding:0 6px;font-size:10.5px">已联系</button>'
        + '<button type="button" class="pill good-btn" data-ltri-id="' + esc(lid) + '" data-ltri-act="interested" style="min-height:22px;padding:0 6px;font-size:10.5px">有意向</button>'
        + '<button type="button" class="pill" data-ltri-id="' + esc(lid) + '" data-ltri-act="in_progress" style="min-height:22px;padding:0 6px;font-size:10.5px">推进中</button>'
        + '<button type="button" class="pill" data-ltri-id="' + esc(lid) + '" data-ltri-act="no_intent" style="min-height:22px;padding:0 6px;font-size:10.5px">无意向</button>'
        + '<button type="button" class="pill" data-ltri-id="' + esc(lid) + '" data-ltri-act="plan_b" style="min-height:22px;padding:0 6px;font-size:10.5px">Plan B</button>'
        + '<button type="button" class="pill danger" data-ltri-id="' + esc(lid) + '" data-ltri-act="direct_peer" style="min-height:22px;padding:0 6px;font-size:10.5px">同行</button>';
      strip.addEventListener("click", function (ev) {
        var btn = ev.target.closest("[data-ltri-id]");
        if (!btn) return;
        ev.stopPropagation();
        if (typeof global._fgV6QuickTriageLocal === "function") {
          global._fgV6QuickTriageLocal(btn.getAttribute("data-ltri-id"), btn.getAttribute("data-ltri-act"));
          toast("✅ 已一键更新客户状态");
        }
      });
      actionTd.appendChild(strip);
    });
  }

  global._fgV6OnToolsRendered = function (leads) {
    mountFiveGateQcDrawer();
    mountCloudUnifiedBar();
    applyLocalEnhancements(leads);
    if (typeof global._fgV6RenderBossKpiBoard === "function") {
      try { global._fgV6RenderBossKpiBoard(); } catch (_e) {}
    }
  };

  global._fgV6OnCloudPoolRendered = function (_items, bucketCounts) {
    mountFiveGateQcDrawer();
    mountCloudUnifiedBar();
    updateCloudBucketBadges(bucketCounts);
    if (typeof global._fgV6RenderBossKpiBoard === "function") {
      try { global._fgV6RenderBossKpiBoard(); } catch (_e) {}
    }
  };

  function initHub() {
    mountFiveGateQcDrawer();
    mountCloudUnifiedBar();
    mountLocalTriageControls();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHub);
  } else {
    initHub();
  }
})(typeof window !== "undefined" ? window : globalThis);
