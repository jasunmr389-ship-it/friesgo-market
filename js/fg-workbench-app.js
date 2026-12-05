/* FriesGo Global V5.4 — Externalized Cacheable Workbench Application Bundle */
/* ===== Single compressed Logo (128x128) ===== */
var LOGO_SRC = "favicon.png?v=3";
document.querySelectorAll(".js-logo").forEach(function(img){ img.src = LOGO_SRC; });

/* ===== Theme toggle (safe localStorage) ===== */
(function(){
  var saved = null;
  try { saved = localStorage.getItem("friesgo_theme"); } catch(e){}
  var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  var cur = saved || (prefersDark ? "dark" : "light");
  var sunSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  var moonSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"/></svg>';
  function apply(t){
    document.documentElement.setAttribute("data-theme", t);
    var b = document.getElementById("themeBtn");
    if(b) b.innerHTML = t==="dark" ? sunSvg : moonSvg;
  }
  apply(cur);
  document.getElementById("themeBtn").addEventListener("click", function(){
    cur = (document.documentElement.getAttribute("data-theme")==="dark") ? "light" : "dark";
    try { localStorage.setItem("friesgo_theme", cur); } catch(e){}
    apply(cur);
  });
})();

function showToast(msg, action){
  var t = document.getElementById("toast");
  t.innerHTML = "";
  var span = document.createElement("span");
  span.textContent = msg;
  t.appendChild(span);
  if(action && action.label && typeof action.onClick === "function"){
    var btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = action.label;
    btn.style.cssText = "margin-left:10px;padding:3px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.45);background:rgba(255,255,255,.18);color:#fff;font-size:12px;font-weight:700;cursor:pointer";
    btn.addEventListener("click", function(){
      t.classList.remove("show");
      action.onClick();
    });
    t.appendChild(btn);
    t.style.pointerEvents = "auto";
  } else {
    t.style.pointerEvents = "";
  }
  t.classList.add("show");
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(function(){ t.classList.remove("show"); }, action ? 4500 : 2300);
}

/* ===== 数据时效、外部数据热加载与防毒清洗内核（D-01 / D-03 / P-01 / R-02 / R-03 / R-06 / A-01） ===== */
(function(w){
  function todayCn(){
    return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  }
  function daysBetween(a, b){
    return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
  }
  function escHtml(s){
    return String(s == null ? "" : s).replace(/[&<>"']/g, function(ch){
      return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch];
    });
  }

  /* 1. 优先合并外部月度自动更新的 data/trade_data.js，读取失败或旧年份不倒退，无缝回退内置数据 */
  if(w.TRADE_DATA_INLINE && w.TRADE_DATA_INLINE.countries && typeof DATA !== "undefined"){
    var byC = {};
    DATA.forEach(function(r){ byC[r.country] = r; });
    var extC = w.TRADE_DATA_INLINE.countries;
    Object.keys(extC).forEach(function(c){
      var ent = extC[c] || {};
      var row = byC[c];
      if(ent.ind && row){
        var curYr = (IND[c] && IND[c].yr) || row.yr || 0;
        if(ent.ind.override || (ent.ind.y && ent.ind.y >= curYr)){
          var basis = (IND[c] && IND[c].basis) || "CIF";
          if(ent.ind.v != null){
            IND[c] = {
              ind: ent.ind.v,
              full: ent.ind.full != null ? ent.ind.full : (IND[c] ? IND[c].full : +(row.imp / 1000).toFixed(3)),
              excl: ent.ind.excl != null ? ent.ind.excl : (IND[c] ? IND[c].excl : 0),
              share: ent.ind.share != null ? ent.ind.share : (IND[c] ? IND[c].share : 100),
              basis: basis,
              yr: ent.ind.y,
              override: ent.ind.override || null
            };
          }
          row.yr = ent.ind.y;
          if(ent.ind.imp84 != null && ent.ind.imp85 != null){
            row.imp84 = ent.ind.imp84;
            row.imp85 = ent.ind.imp85;
            row.imp = +(ent.ind.imp84 + ent.ind.imp85).toFixed(1);
          }
          if(ent.ind.growth !== undefined) row.growth = ent.ind.growth;
          if(ent.ind.yoy !== undefined) row.g25 = ent.ind.yoy;
          if(ent.ind.g84 !== undefined) row.g84 = ent.ind.g84;
          if(ent.ind.gWin) row.gWin = ent.ind.gWin;
          row.flag = ent.ind.override ? ("海关补充 " + ent.ind.y) : ("UN Comtrade " + ent.ind.y);
          if(ent.ind.override) row.override = ent.ind.override;
        }
      }
      if(ent.steel){
        var curSYr = (STEEL[c] && STEEL[c].y) || 0;
        if(ent.steel.override || (ent.steel.y && ent.steel.y >= curSYr)){
          STEEL[c] = Object.assign({}, STEEL[c] || {}, ent.steel);
        }
      }
    });
  }

  function tradeAsOfText(){
    var y25 = 0, yOlder = 0;
    if(typeof DATA !== "undefined"){
      DATA.forEach(function(r){ if(r.yr === 2025) y25++; else yOlder++; });
    }
    var upd = (w.TRADE_DATA_INLINE && w.TRADE_DATA_INLINE.meta && (w.TRADE_DATA_INLINE.meta.checkedDate || String(w.TRADE_DATA_INLINE.meta.generatedAt || "").slice(0, 10))) || "2026-11-25";
    return "UN Comtrade · 2025 年 " + y25 + " 国 / 2024* 年 " + yOlder + " 国 · 更新于 " + upd;
  }

  function syncTradeBadges(){
    var txt = tradeAsOfText();
    ["tradeAsOfBadge", "cmpAsOfBadge"].forEach(function(id){
      var el = document.getElementById(id);
      if(el) el.textContent = txt;
    });
  }

  /* 2. 商机时效校验、前端二次截标过滤、倒计时与 AI 标签 */
  function prepareFeed(feed){
    if(!feed || !Array.isArray(feed.items)) return feed;
    var t = todayCn(), hidden = 0;
    feed.items = feed.items.filter(function(x){
      if(x.deadline && /^\d{4}-\d{2}-\d{2}$/.test(x.deadline)){
        if(x.deadline < t){ hidden++; return false; }
        x.daysLeft = daysBetween(t, x.deadline);
      }
      // QA02: Always recompute relative ageDays live from x.date (UTC+8) instead of trusting fetch-time snapshot ageDays
      if(x.cat === "news"){
        if(x.date && /^\d{4}-\d{2}-\d{2}$/.test(x.date)){
          var diff = daysBetween(x.date, t);
          x.ageDays = diff >= 0 ? diff : null;
        } else {
          x.ageDays = null;
        }
      }
      return true;
    });
    feed._hiddenExpired = (feed._hiddenExpired || 0) + hidden;
    return feed;
  }

  function staleInfo(feed){
    if(!feed || !feed.updatedIso) return { stale: true, hours: null };
    var h = (Date.now() - Date.parse(feed.updatedIso)) / 3600000;
    return { stale: h > 36, hours: Math.max(0, Math.round(h)) };
  }

  function renderStaleBanner(feed, wrapEl){
    if(!wrapEl) return;
    var s = staleInfo(feed);
    var msgs = [];
    var degradedKeys = [];
    if(feed && feed.sourcesStatus && typeof feed.sourcesStatus === "object"){
      var labelMap = { gdacs: "GDACS灾害", worldbank: "世行招标", gnews: "行业快讯" };
      Object.keys(feed.sourcesStatus).forEach(function(k){
        var st = feed.sourcesStatus[k] || {};
        if(!st.ok || st.staleFallback){
          degradedKeys.push(k);
          var lbl = labelMap[k] || k;
          msgs.push("⚠️ 数据源降级（" + lbl + (st.staleFallback ? "沿用上期缓存" : "抓取异常") + (st.lastOk ? (" · 上次正常：" + st.lastOk) : "") + "）");
        }
      });
    }
    if(s.stale){
      msgs.push("⚠️ 商机数据已超过 " + (s.hours == null ? "36" : s.hours) + " 小时未自动更新（最后更新：" + ((feed && feed.updatedCn) || "未知") + "）。定时任务可能暂停或异常，请点击右方「云端重跑任务」或通知管理员检查 GitHub Actions。");
    }
    if(feed && feed._hiddenExpired > 0){
      msgs.push("已自动拦截并隐藏 " + feed._hiddenExpired + " 条已过截标日的招标公告。");
    }
    if(!msgs.length){ wrapEl.innerHTML = ""; return; }
    var isWarn = s.stale || degradedKeys.length > 0;
    wrapEl.innerHTML = '<div role="status" data-degraded-sources="' + escHtml(degradedKeys.join(",")) + '" style="margin:0 0 10px;padding:9px 12px;border-radius:10px;font-size:12.5px;line-height:1.5;font-weight:700;'
      + (isWarn ? 'background:#fff4e5;color:#8a4b00;border:1px solid #f5c07a' : 'background:var(--surface2);color:var(--muted);border:1px solid var(--line)')
      + '">' + escHtml(msgs.join(" ｜ ")) + '</div>';
  }

  function aiTag(x){
    return (x && Array.isArray(x.aiFields) && x.aiFields.length)
      ? ' <span class="meta-pill" title="中文标题或切入建议含 AI 辅助生成，联系客户前请核实原文公告" style="padding:1px 6px;font-size:11px">🤖 AI生成</span>'
      : '';
  }

  function deadlineTag(x){
    if(!x || x.daysLeft == null) return "";
    var soon = x.daysLeft <= 7;
    return ' <span class="meta-pill" style="padding:1px 7px;font-size:11px;'
      + (soon ? 'background:#fef3f2;color:#b42318;border-color:#fecdca;font-weight:800' : '')
      + '">' + (x.daysLeft === 0 ? "⏰ 今天截标" : ("⏰ 剩 " + x.daysLeft + " 天截标")) + '</span>';
  }

  function ageLabel(x){
    if(!x || x.cat !== "news") return "";
    var d = x.ageDays;
    if(x.date && /^\d{4}-\d{2}-\d{2}$/.test(x.date)){
      var liveDiff = daysBetween(x.date, todayCn());
      d = liveDiff >= 0 ? liveDiff : null;
    }
    if(d == null || d < 0) return "";
    if(d === 0) return "今天";
    if(d === 1) return "昨天";
    return d + "天前";
  }

  /* 3. 政策出处溯源与超期复核红标（P-01 / P-02） */
  var policyMap = null;
  function getPolicyMap(){
    if(policyMap) return policyMap;
    policyMap = {};
    var arr = w.POLICY_SOURCES_INLINE && w.POLICY_SOURCES_INLINE.items;
    if(Array.isArray(arr)) arr.forEach(function(p){ if(p && p.id) policyMap[p.id] = p; });
    return policyMap;
  }

  function policyTagHtml(id){
    var p = getPolicyMap()[id];
    if(!p || !p.url) return "";
    var due = p.reviewBy && p.reviewBy < todayCn();
    var txt = due ? ("⚠️ 待复核（核查于 " + p.checked + "）") : ("官方出处 · " + p.checked);
    var st = due
      ? "font-size:11.5px;margin-left:5px;padding:1px 6px;border-radius:6px;background:#fef3f2;color:#b42318;border:1px solid #fecdca;font-weight:800;text-decoration:none;display:inline-block"
      : "font-size:11.5px;margin-left:5px;color:var(--orange);font-weight:700;text-decoration:underline";
    return ' <a class="fg-policy-tag" href="' + escHtml(p.url) + '" target="_blank" rel="noopener" title="' + escHtml((p.source || "官方来源") + "｜复核期限：" + (p.reviewBy || "—")) + '" style="' + st + '">' + escHtml(txt) + '</a>';
  }

  function markPolicies(root){
    var mp = getPolicyMap(), cnt = 0;
    var latestChecked = "";
    Object.keys(mp).forEach(function(k){
      var c = mp[k] && mp[k].checked ? String(mp[k].checked).slice(0, 10) : "";
      if(c && c > latestChecked) latestChecked = c;
    });
    var chkBadge = document.getElementById("policyCheckedBadge");
    if(chkBadge && latestChecked) chkBadge.textContent = "合规核查：" + latestChecked;
    (root || document).querySelectorAll("[data-policy]").forEach(function(el){
      if(el.querySelector(".fg-policy-tag")) return;
      var id = el.getAttribute("data-policy");
      var html = policyTagHtml(id);
      if(html){
        el.insertAdjacentHTML("beforeend", html);
        if(mp[id] && mp[id].reviewBy && mp[id].reviewBy < todayCn()) cnt++;
      }
    });
    return cnt;
  }

  /* 4. 客户名单 / 地图结果防毒清洗识别器（A-01：识别货代、报关行、物流与非工业零售门店 + 泛邮箱） */
  var RE_FORWARDER = /\b(logistics|logistica|logística|freight|forwarding|forwarder|customs\s*broker|agencia\s*aduanal|despacho\s*aduanero|agencia\s*de\s*carga|carga\s*internacional|despachante|transporte|transportes|transportadora|fletes|mudanzas|mensajer[ií]a|aduana|shipping\s*agency|shipping\s*line|nvocc|cargo\s*service|cargo\s*express|spedition|nakliyat|lojistik|taşımacılık|gümrükleme|expédition|courier|air\s*&\s*sea|sea\s*&\s*air|ekspedisi|pengiriman|jasa\s*kirim|kargo|kepabeanan|dhl|fedex|ups\s*store|maersk|cma\s*cgm|hapag|kuehne|schenker|expeditors|sinotrans|cosco\s*shipping|bollore|ceva\s*logistics|dsv\s*air)\b|(?:vận\s*tải|van\s*tai|giao\s*nhận|giao\s*nhan|chuyển\s*phát|kho\s*vận|kho\s*bãi|hải\s*quan|bưu\s*chính|شحن|تخليص\s*جمركي|نقل\s*بضائع|لوجست|грузоперевоз|логистик|таможен|экспедитор|货代|货运代理|国际物流|报关行|集运|船务|海运代理|空运代理)/i;
  var RE_NON_IND = /\b(hair\s*salon|barber\s*shop|beauty\s*salon|nail\s*spa|restaurant|pizzeria|bakery|coffee\s*shop|cafe\b|boutique|wedding|kindergarten|primary\s*school|church|mosque|dental\s*clinic|pet\s*shop|travel\s*agency|real\s*estate\s*agent|supermarket|minimart|convenience\s*store|vinaphone|mobifone|viettel\s*store|vinamilk|mobile\s*shop|pharmacy)\b|(?:siêu\s*thị|nhà\s*thuốc|bệnh\s*viện|cửa\s*hàng\s*tiện\s*lợi|美发|美容院|餐厅|奶茶|咖啡馆|幼儿园|牙科|旅行社|超市|药店|营业厅)/i;
  var RE_ROLE_EMAIL = /^(info|sales|contact|admin|office|hello|support|service|enquiry|inquiry|mail|marketing|webmaster|general|reception)@/i;

  function detectLeadRisk(r){
    r = r || {};
    var hay = [r.company || "", r.category || "", r.website || ""].join(" ");
    var suspect = "", suspectLabel = "";
    if(RE_FORWARDER.test(hay)){
      suspect = "forwarder";
      suspectLabel = "⚠️ 疑似货代/物流";
    } else if(RE_NON_IND.test(hay)){
      suspect = "non_ind";
      suspectLabel = "⚠️ 非工业主体";
    }
    var em = String(r.email || "").trim();
    var isRole = !!(em && RE_ROLE_EMAIL.test(em));
    return { suspect: suspect, suspectLabel: suspectLabel, isRoleEmail: isRole };
  }

  w.FG_FRESH = {
    todayCn: todayCn,
    daysBetween: daysBetween,
    tradeAsOfText: tradeAsOfText,
    syncTradeBadges: syncTradeBadges,
    prepareFeed: prepareFeed,
    staleInfo: staleInfo,
    renderStaleBanner: renderStaleBanner,
    aiTag: aiTag,
    deadlineTag: deadlineTag,
    ageLabel: ageLabel,
    policyTagHtml: policyTagHtml,
    markPolicies: markPolicies,
    detectLeadRisk: detectLeadRisk
  };
})(window);
var SUP = {
"United States":{"tot":1178.686,"src":"UN Comtrade 2025","s":[["Mexico",241.962,20.5],["Other Asia, nes",177.346,15.0],["China",136.309,11.6]],"co":"墨西哥 $242.0bn（20.5%） · 中国 $136.3bn（11.6%） · 越南 $118.6bn（10.1%）","s84":"墨西哥 150.61 · 其他亚洲（未另列） 140.37 · 越南 56.67","s85":"墨西哥 91.35 · 中国 84.03 · 越南 61.92"},
"China":{"tot":878.212,"src":"UN Comtrade 2025","s":[["Other Asia, nes",206.555,23.5],["South Korea",133.5,15.2],["China (self)",111.769,12.7]],"co":"韩国 $133.5bn（15.2%） · 日本 $86.1bn（9.8%） · 越南 $65.9bn（7.5%）","s84":"其他亚洲（未另列） 36.05 · 日本 35.05 · 中国（自报） 22.11","s85":"其他亚洲（未另列） 170.50 · 韩国 115.50 · 中国（自报） 89.66"},
"Hong Kong SAR":{"tot":554.271,"src":"UN Comtrade 2025","s":[["China",249.057,44.9],["Other Asia, nes",81.281,14.7],["Singapore",49.793,9.0]],"co":"中国 $249.1bn（44.9%） · 新加坡 $49.8bn（9.0%） · 越南 $39.9bn（7.2%）","s84":"中国 53.70 · 其他亚洲（未另列） 12.71 · 英国 8.01","s85":"中国 195.36 · 其他亚洲（未另列） 68.57 · 新加坡 45.02"},
"Germany":{"tot":416.501,"src":"UN Comtrade 2025","s":[["China",111.277,26.7],["United States",24.84,6.0],["Poland",24.416,5.9]],"co":null,"s84":"中国 37.52 · 美国 17.80 · 波兰 13.04","s85":"中国 73.76 · 匈牙利 15.24 · 捷克 12.34"},
"Mexico":{"tot":284.222,"src":"UN Comtrade 2025","s":[["China",71.616,25.2],["United States",62.43,22.0],["Other Asia, nes",43.321,15.2]],"co":"中国 $71.6bn（25.2%） · 美国 $62.4bn（22.0%） · 越南 $16.8bn（5.9%）","s84":"美国 35.46 · 其他亚洲（未另列） 32.35 · 中国 26.64","s85":"中国 44.97 · 美国 26.97 · 其他亚洲（未另列） 10.97"},
"Singapore":{"tot":279.15,"src":"UN Comtrade 2025","s":[["Other Asia, nes",76.354,27.4],["China",37.389,13.4],["Malaysia",32.404,11.6]],"co":"中国 $37.4bn（13.4%） · 马来西亚 $32.4bn（11.6%） · 美国 $30.0bn（10.8%）","s84":"美国 25.27 · 其他亚洲（未另列） 19.00 · 中国 11.92","s85":"其他亚洲（未另列） 57.35 · 中国 25.47 · 马来西亚 21.42"},
"South Korea":{"tot":202.246,"src":"UN Comtrade 2025","s":[["China",67.578,33.4],["Other Asia, nes",28.064,13.9],["Japan",21.009,10.4]],"co":"中国 $67.6bn（33.4%） · 日本 $21.0bn（10.4%） · 越南 $19.3bn（9.5%）","s84":"中国 18.64 · 美国 9.77 · 日本 9.70","s85":"中国 48.93 · 其他亚洲（未另列） 26.46 · 越南 12.26"},
"Japan":{"tot":196.937,"src":"UN Comtrade 2025","s":[["China",85.905,43.6],["Other Asia, nes",21.008,10.7],["United States",20.582,10.5]],"co":"中国 $85.9bn（43.6%） · 美国 $20.6bn（10.5%） · 越南 $11.1bn（5.6%）","s84":"中国 34.15 · 美国 14.92 · 韩国 3.54","s85":"中国 51.75 · 其他亚洲（未另列） 17.48 · 越南 8.46"},
"United Kingdom":{"tot":191.967,"src":"UN Comtrade 2025","s":[["China",45.572,23.7],["United States",33.677,17.5],["Germany",15.99,8.3]],"co":null,"s84":"美国 27.25 · 中国 18.90 · 德国 11.38","s85":"中国 26.67 · 美国 6.42 · 越南 4.99"},
"Vietnam":{"tot":173.61,"src":"OEC/BACI 2024*","s":[["China",77.13,44.4],["South Korea",39.27,22.6],["Hong Kong SAR",15.315,8.8]],"co":null},
"India":{"tot":171.229,"src":"UN Comtrade 2025","s":[["China",88.49,51.7],["Other Asia, nes",10.241,6.0],["United States",9.657,5.6]],"co":"中国 $88.5bn（51.7%） · 美国 $9.7bn（5.6%） · 韩国 $9.4bn（5.5%）"},
"France":{"tot":169.097,"src":"UN Comtrade 2025","s":[["China",38.704,22.9],["Germany",20.242,12.0],["United States",19.472,11.5]],"co":null},
"Malaysia":{"tot":162.468,"src":"UN Comtrade 2025","s":[["China",46.605,28.7],["Other Asia, nes",30.45,18.7],["United States",19.435,12.0]],"co":"中国 $46.6bn（28.7%） · 美国 $19.4bn（12.0%） · 新加坡 $16.7bn（10.3%）"},
"Netherlands":{"tot":157.115,"src":"UN Comtrade 2025","s":[["China",27.058,17.2],["Germany",24.339,15.5],["United States",16.762,10.7]],"co":null},
"Taiwan (Other Asia nes)":{"tot":156.222,"src":"OEC/BACI 2024*","s":[["China",47.498,30.4],["South Korea",29.941,19.2],["Japan",20.1,12.9]],"co":null,"s84":null,"s85":null},
"Canada":{"tot":139.596,"src":"UN Comtrade 2025","s":[["United States",53.308,38.2],["China",26.279,18.8],["Mexico",11.547,8.3]],"co":null},
"Thailand":{"tot":129.472,"src":"UN Comtrade 2025","s":[["China",53.872,41.6],["Other Asia, nes",22.413,17.3],["Japan",11.233,8.7]],"co":"中国 $53.9bn（41.6%） · 日本 $11.2bn（8.7%） · 马来西亚 $6.6bn（5.1%）"},
"Italy":{"tot":112.284,"src":"UN Comtrade 2025","s":[["Germany",22.982,20.5],["China",21.298,19.0],["Netherlands",10.578,9.4]],"co":null},
"Poland":{"tot":104.899,"src":"UN Comtrade 2025","s":[["China",31.821,30.3],["Germany",17.404,16.6],["United States",5.616,5.4]],"co":null},
"Spain":{"tot":91.818,"src":"UN Comtrade 2025","s":[["China",21.056,22.9],["Germany",13.736,15.0],["Italy",7.687,8.4]],"co":null},
"Czechia":{"tot":91.636,"src":"UN Comtrade 2025","s":[["China",29.625,32.3],["Germany",14.5,15.8],["Poland",4.39,4.8]],"co":null},
"United Arab Emirates":{"tot":83.484,"src":"OEC/BACI 2024*","s":[["China",24.799,29.7],["Hong Kong SAR",8.152,9.8],["Saudi Arabia",7.802,9.3]],"co":null,"note":"美国 $7.764bn（9.3%）为第 4，与第 3 仅差 $38m"},
"Brazil":{"tot":80.155,"src":"UN Comtrade 2025","s":[["China",29.335,36.6],["United States",14.095,17.6],["Germany",4.874,6.1]],"co":null},
"Australia":{"tot":79.78,"src":"UN Comtrade 2025","s":[["China",32.396,40.6],["United States",12.163,15.2],["Germany",3.948,4.9]],"co":null},
"Saudi Arabia":{"tot":73.383,"src":"UN Comtrade 2025","s":[["China",33.959,46.3],["United States",6.975,9.5],["Germany",3.956,5.4]],"co":null},
"Turkey (Türkiye)":{"tot":71.63,"src":"UN Comtrade 2025","s":[["China",24.273,33.9],["Germany",8.765,12.2],["Italy",4.492,6.3]],"co":null},
"Indonesia":{"tot":68.52,"src":"UN Comtrade 2025","s":[["China",38.785,56.6],["Japan",4.61,6.7],["Singapore",3.564,5.2]],"co":null},
"Belgium":{"tot":53.814,"src":"UN Comtrade 2025","s":[["Netherlands",11.152,20.7],["Germany",8.25,15.3],["China",4.759,8.8]],"co":null},
"Sweden":{"tot":51.038,"src":"UN Comtrade 2025","s":[["Netherlands",9.044,17.7],["Germany",8.698,17.0],["China",6.146,12.0]],"co":null},
"Austria":{"tot":48.332,"src":"UN Comtrade 2025","s":[["Germany",15.162,31.4],["China",9.456,19.6],["Italy",2.568,5.3]],"co":null},
"Switzerland":{"tot":41.629,"src":"UN Comtrade 2025","s":[["Germany",11.166,26.8],["China",8.422,20.2],["Italy",3.174,7.6]],"co":null},
"South Africa":{"tot":24.466,"src":"UN Comtrade 2025","s":[["China",10.716,43.8],["United States",1.86,7.6],["Germany",1.756,7.2]],"co":null},
"Chile":{"tot":22.682,"src":"UN Comtrade 2025","s":[["China",9.637,42.5],["United States",3.655,16.1],["Vietnam",1.197,5.3]],"co":null},
"Nigeria":{"tot":7.816,"src":"UN Comtrade 2025","s":[["China",5.057,64.7],["India",0.593,7.6],["United States",0.379,4.9]],"co":null}
};
var TREND = [
{c:"United States", src:"UN Comtrade", rows:[[2022,475.93,477.15,953.08,427.34],[2023,459.20,463.36,922.56,433.66],[2024,531.15,485.88,1017.03,466.35],[2025,665.12,513.57,1178.69,509.66]], notes:{2024:"HS84 进口 Comtrade 531.15 vs Corplox 530.53，版本差异",2025:"HS84 进口 Comtrade 665.12 vs Corplox 664.48，版本差异；HS84 进口同比 +25.2%（报告值）"}},
{c:"China", src:"UN Comtrade", rows:[[2022,202.15,644.69,846.84,1506.73],[2023,197.21,548.71,745.92,1407.04],[2024,229.11,583.88,812.99,1495.18],[2025,251.24,626.97,878.21,1620.40]], notes:{2025:"HS85 出口 2025 年超 1 万亿美元（$1,016.58bn）"}},
{c:"Hong Kong SAR", src:"UN Comtrade", rows:[[2022,74.85,375.53,450.38,453.21],[2023,67.97,344.29,412.26,408.28],[2024,86.80,371.76,458.56,462.17],[2025,111.77,442.50,554.27,550.76]], notes:{}},
{c:"Germany", src:"UN Comtrade", rows:[[2022,177.44,207.67,385.11,440.96],[2023,179.23,225.96,405.19,470.44],[2024,174.71,210.23,384.94,453.68],[2025,190.14,226.36,416.50,482.09]], notes:{}},
{c:"Mexico", src:"UN Comtrade", rows:[[2022,94.22,117.28,211.50,200.34],[2023,95.72,121.43,217.15,196.91],[2024,109.69,131.18,240.87,213.67],[2025,144.47,139.75,284.22,276.97]], notes:{2025:"HS84 出口 2025 年跳增 54.8%（报告值）"}},
{c:"Singapore", src:"UN Comtrade", rows:[[2022,65.46,154.73,220.19,256.16],[2023,64.27,131.34,195.61,235.83],[2024,82.69,144.07,226.76,267.27],[2025,107.20,171.95,279.15,332.84]], notes:{}},
{c:"South Korea", src:"UN Comtrade", rows:[[2022,68.42,131.76,200.18,283.46],[2023,63.07,119.48,182.55,244.06],[2024,66.01,123.83,189.84,293.36],[2025,74.71,127.53,202.24,320.10]], notes:{}},
{c:"Taiwan (Other Asia nes)", src:"UN Comtrade", rows:[[2022,72.61,126.97,199.58,309.11],[2023,55.25,107.50,162.75,299.99],[2024,55.86,133.27,189.13,347.39],[2025,null,null,null,null]], notes:{2022:"报告方 490「Other Asia, nes」",2023:"报告方 490「Other Asia, nes」",2024:"报告方 490「Other Asia, nes」",2025:"Comtrade 预览无 2025 年行，无 HS84/HS85 拆分，不估算"}},
{c:"Japan", src:"UN Comtrade", rows:[[2022,71.78,120.09,191.87,255.14],[2023,69.41,115.09,184.50,231.48],[2024,72.84,106.10,178.94,226.78],[2025,82.94,114.00,196.94,236.81]], notes:{}},
{c:"United Kingdom", src:"UN Comtrade", rows:[[2022,91.87,71.21,163.08,101.66],[2023,97.26,74.00,171.26,115.04],[2024,98.63,71.64,170.27,119.86],[2025,115.74,76.22,191.96,139.80]], notes:{}},
{c:"France", src:"UN Comtrade", rows:[[2022,86.24,67.60,153.84,112.47],[2023,91.42,70.71,162.13,125.02],[2024,90.39,67.09,157.48,121.18],[2025,99.60,69.49,169.09,135.04]], notes:{}},
{c:"Netherlands", src:"UN Comtrade", rows:[[2022,70.86,75.64,146.50,151.02],[2023,70.18,74.65,144.83,160.93],[2024,74.33,70.67,145.00,159.55],[2025,79.96,77.16,157.12,173.17]], notes:{}},
{c:"India", src:"UN Comtrade", rows:[[2022,54.79,69.68,124.47,54.07],[2023,57.06,76.06,133.12,61.63],[2024,60.76,83.47,144.23,71.37],[2025,70.69,100.54,171.23,89.83]], notes:{2025:"已升级直读 UN Comtrade 2025 官方全年年报（自然年口径，取代旧第三方 Corplox 估算）"}},
{c:"Canada", src:"UN Comtrade", rows:[[2022,80.38,53.28,133.66,52.44],[2023,84.21,53.10,137.31,58.42],[2024,83.81,52.52,136.33,58.39],[2025,87.66,51.94,139.60,58.63]], notes:{}},
{c:"Malaysia", src:"UN Comtrade", rows:[[2022,25.88,85.20,111.08,155.28],[2023,25.27,72.80,98.07,142.97],[2024,38.87,85.92,124.79,153.07],[2025,52.63,109.84,162.47,247.74]], notes:{2025:"HS85 出口跳增 64.8%、HS84 进口 +35.4%，均为 Comtrade 报告值，引用前建议复核"}},
{c:"Vietnam", src:"混合", rows:[[2022,25.65,122.72,148.37,169.85],[2023,23.30,112.72,136.02,164.95],[2024,29.10,136.05,165.15,145.20],[2025,38.08,180.36,218.44,null]], notes:{2024:"不同来源：TradeImex 越南海关口径；HS85 进口与 TradeImex 自家 2024 文章 116.54 冲突，BACI 出口数未采用，详见趋势区说明",2025:"不同来源：TradeImex；与 WorldsTopExports 的 HS84 45.3 / HS85 184.8 冲突；HS84 出口无干净数字，合计出口留空"}},
{c:"Italy", src:"UN Comtrade", rows:[[2022,58.61,56.00,114.61,147.01],[2023,57.70,55.88,113.58,161.26],[2024,54.79,50.62,105.41,161.04],[2025,60.64,51.64,112.28,167.44]], notes:{}},
{c:"Thailand", src:"UN Comtrade", rows:[[2022,29.10,57.33,86.43,90.21],[2023,30.93,58.65,89.58,90.77],[2024,36.15,65.13,101.28,99.14],[2025,39.96,89.51,129.47,124.69]], notes:{2025:"HS85 进口跳增 37.4%（报告值）"}},
{c:"Poland", src:"UN Comtrade", rows:[[2022,42.79,47.25,90.04,92.75],[2023,45.53,46.04,91.57,99.30],[2024,46.80,45.39,92.19,94.42],[2025,54.33,50.57,104.90,103.15]], notes:{}},
{c:"Czechia", src:"UN Comtrade", rows:[[2022,35.41,51.19,86.60,90.99],[2023,33.93,52.33,86.26,95.29],[2024,34.93,50.99,85.92,97.91],[2025,38.17,53.47,91.64,104.42]], notes:{}}
];
var MARKET = {
"United States":{gdp:29020,pc:85339,pop:340.1,hh:"67.9%",lpi:3.8,tc:68.1},
"China":{gdp:18750,pc:13309,pop:1409.0,hh:"40.0%",lpi:3.7,tc:80.7},
"Hong Kong SAR":{gdp:407,pc:54159,pop:7.5,hh:null,lpi:4.0,tc:32.7},
"Germany":{gdp:4680,pc:56095,pop:83.5,hh:"52.7%",lpi:4.1,tc:53.2},
"Mexico":{gdp:1860,pc:14110,pop:130.9,hh:"70.3%",lpi:2.9,tc:45.5},
"Singapore":{gdp:547,pc:90674,pop:6.0,hh:"31.5%",lpi:4.3,tc:117.9},
"South Korea":{gdp:1880,pc:36239,pop:51.8,hh:null,lpi:3.8,tc:76.5},
"Taiwan (Other Asia nes)":{gdp:884,pc:37600,pop:23.5,hh:null,lpi:3.9,tc:null,star:true},
"Japan":{gdp:4020,pc:32465,pop:124.0,hh:null,lpi:3.9,tc:87.2},
"United Kingdom":{gdp:3670,pc:52947,pop:69.2,hh:null,lpi:3.7,tc:74.2},
"France":{gdp:3160,pc:46145,pop:68.6,hh:null,lpi:3.9,tc:59.8},
"Netherlands":{gdp:1210,pc:67605,pop:18.0,hh:null,lpi:4.1,tc:null},
"Vietnam":{gdp:468,pc:4627,pop:101.0,hh:null,lpi:3.3,tc:154.8},
"India":{gdp:3910,pc:2695,pop:1450.9,hh:"冲突：61.5% vs 56.5%，未采用",lpi:3.4,tc:109.9},
"Canada":{gdp:2240,pc:54436,pop:41.3,hh:null,lpi:4.0,tc:48.3},
"Malaysia":{gdp:422,pc:12247,pop:35.6,hh:null,lpi:3.6,tc:61.4},
"Italy":{gdp:2380,pc:40305,pop:59.0,hh:null,lpi:3.7,tc:66.9},
"Thailand":{gdp:527,pc:7420,pop:71.7,hh:null,lpi:3.5,tc:83.2},
"Poland":{gdp:916,pc:25039,pop:36.6,hh:null,lpi:3.6,tc:42.1},
"Czechia":{gdp:347,pc:31779,pop:10.9,hh:null,lpi:3.3,tc:22.2},
"United Arab Emirates":{gdp:552,pc:50245,pop:10.9,hh:null,lpi:4.0,tc:188.9},
"Saudi Arabia":{gdp:1240,pc:35122,pop:35.3,hh:null,lpi:3.4,tc:104.0},
"Brazil":{gdp:2180,pc:10281,pop:212.0,hh:null,lpi:3.2,tc:102.1},
"Turkey (Türkiye)":{gdp:1360,pc:15888,pop:85.5,hh:"59.4%",lpi:3.4,tc:101.5},
"Indonesia":{gdp:1400,pc:4942,pop:283.5,hh:null,lpi:3.0,tc:105.8},
"Spain":{gdp:1730,pc:35239,pop:48.8,hh:null,lpi:3.9,tc:58.6},
"Belgium":{gdp:668,pc:56418,pop:11.9,hh:null,lpi:4.0,tc:50.6},
"Australia":{gdp:1780,pc:65066,pop:27.2,hh:null,lpi:3.7,tc:85.1},
"Switzerland":{gdp:937,pc:104340,pop:9.0,hh:null,lpi:4.1,tc:63.9},
"Austria":{gdp:529,pc:57738,pop:9.2,hh:null,lpi:4.0,tc:61.2},
"Sweden":{gdp:604,pc:57069,pop:10.6,hh:null,lpi:4.0,tc:69.9}
};
var YTD2026 = {
"United States":{"to":"2026-08","m":8,"i84":619924.4,"i85":409365.2,"tot":1029289.6,"yoy":36.2},
"Hong Kong SAR":{"to":"2026-07","m":7,"i84":83042.4,"i85":357288.3,"tot":440330.8,"yoy":46.0},
"Germany":{"to":"2026-08","m":8,"i84":135417.3,"i85":161497.5,"tot":296914.8,"yoy":9.6},
"Mexico":{"to":"2026-07","m":7,"i84":133424.6,"i85":95250.8,"tot":228675.4,"yoy":52.4},
"Malaysia":{"to":"2026-09","m":9,"i84":47458.2,"i85":130845.7,"tot":178303.9,"yoy":54.0},
"Japan":{"to":"2026-09","m":9,"i84":67462.8,"i85":100269.6,"tot":167732.4,"yoy":16.4},
"India":{"to":"2026-08","m":8,"i84":58358.7,"i85":84991.1,"tot":143349.8,"yoy":28.2},
"United Kingdom":{"to":"2026-08","m":8,"i84":84105.1,"i85":53956.0,"tot":138061.0,"yoy":10.8},
"Netherlands":{"to":"2026-08","m":8,"i84":64837.9,"i85":59384.8,"tot":124222.6,"yoy":23.8},
"Canada":{"to":"2026-08","m":8,"i84":62951.0,"i85":35234.7,"tot":98185.7,"yoy":5.2},
"Singapore":{"to":"2026-03","m":3,"i84":34282.4,"i85":50123.7,"tot":84406.2,"yoy":38.6},
"Czechia":{"to":"2026-09","m":9,"i84":37307.3,"i85":43863.0,"tot":81170.3,"yoy":23.6},
"Poland":{"to":"2026-08","m":8,"i84":41929.5,"i85":37473.7,"tot":79403.2,"yoy":21.0},
"Thailand":{"to":"2026-05","m":5,"i84":19080.5,"i85":58219.3,"tot":77299.8,"yoy":59.6},
"Italy":{"to":"2026-07","m":7,"i84":38252.3,"i85":34229.6,"tot":72481.9,"yoy":14.8},
"Spain":{"to":"2026-08","m":8,"i84":33725.2,"i85":31760.7,"tot":65485.8,"yoy":12.1},
"Australia":{"to":"2026-08","m":8,"i84":37741.0,"i85":26275.2,"tot":64016.2,"yoy":30.1},
"Brazil":{"to":"2026-09","m":9,"i84":32603.3,"i85":26621.0,"tot":59224.3,"yoy":-1.5},
"Indonesia":{"to":"2026-09","m":9,"i84":30251.6,"i85":28005.2,"tot":58256.8,"yoy":18.0},
"Hungary":{"to":"2026-09","m":9,"i84":27829.9,"i85":28101.4,"tot":55931.2,"yoy":36.7},
"Turkey (Türkiye)":{"to":"2026-08","m":8,"i84":28071.7,"i85":21614.0,"tot":49685.6,"yoy":8.0},
"Philippines":{"to":"2026-08","m":8,"i84":8580.4,"i85":34145.4,"tot":42725.8,"yoy":46.9},
"Ireland":{"to":"2026-08","m":8,"i84":25037.7,"i85":13337.5,"tot":38375.1,"yoy":68.8},
"Switzerland":{"to":"2026-09","m":9,"i84":19383.9,"i85":14992.0,"tot":34376.0,"yoy":12.7},
"Belgium":{"to":"2026-07","m":7,"i84":19647.3,"i85":14597.3,"tot":34244.6,"yoy":12.4},
"Sweden":{"to":"2026-07","m":7,"i84":18737.1,"i85":15352.1,"tot":34089.2,"yoy":21.9},
"Saudi Arabia":{"to":"2026-04","m":4,"i84":10964.2,"i85":14283.8,"tot":25248.0,"yoy":18.7},
"Romania":{"to":"2026-07","m":7,"i84":9635.4,"i85":13857.0,"tot":23492.3,"yoy":9.2},
"Norway":{"to":"2026-09","m":9,"i84":14360.8,"i85":8714.0,"tot":23074.9,"yoy":19.4},
"Denmark":{"to":"2026-08","m":8,"i84":11760.9,"i85":9296.9,"tot":21057.8,"yoy":11.0},
"Israel":{"to":"2026-08","m":7,"i84":8634.5,"i85":9540.7,"tot":18175.2,"yoy":28.9},
"Finland":{"to":"2026-08","m":8,"i84":9708.5,"i85":7796.6,"tot":17505.1,"yoy":35.8},
"Portugal":{"to":"2026-08","m":8,"i84":8571.1,"i85":8596.4,"tot":17167.4,"yoy":19.5},
"Slovakia":{"to":"2026-05","m":5,"i84":5931.5,"i85":10635.8,"tot":16567.3,"yoy":6.2},
"Chile":{"to":"2026-09","m":9,"i84":8812.6,"i85":7682.8,"tot":16495.5,"yoy":1.1},
"Kazakhstan":{"to":"2026-08","m":8,"i84":7773.4,"i85":4451.0,"tot":12224.4,"yoy":14.1},
"South Africa":{"to":"2026-05","m":5,"i84":6144.5,"i85":4618.6,"tot":10763.1,"yoy":14.0},
"Egypt":{"to":"2026-07","m":7,"i84":4921.0,"i85":4678.1,"tot":9599.1,"yoy":12.8},
"New Zealand":{"to":"2026-09","m":9,"i84":5665.0,"i85":3888.4,"tot":9553.4,"yoy":13.8},
"Greece":{"to":"2026-08","m":8,"i84":4961.5,"i85":4568.0,"tot":9529.5,"yoy":12.1},
"Argentina":{"to":"2026-06","m":6,"i84":5562.7,"i85":3253.6,"tot":8816.3,"yoy":-15.6},
"Bulgaria":{"to":"2026-06","m":6,"i84":2690.0,"i85":4427.1,"tot":7117.2,"yoy":34.1},
"Uzbekistan":{"to":"2026-07","m":7,"i84":4007.5,"i85":2859.1,"tot":6866.7,"yoy":20.5},
"Lithuania":{"to":"2026-08","m":8,"i84":2831.2,"i85":3598.7,"tot":6429.9,"yoy":9.8},
"Serbia":{"to":"2026-08","m":8,"i84":2842.8,"i85":3309.5,"tot":6152.3,"yoy":9.1},
"Slovenia":{"to":"2026-07","m":7,"i84":2744.2,"i85":3208.8,"tot":5952.9,"yoy":16.7},
"Croatia":{"to":"2026-08","m":8,"i84":2815.3,"i85":2804.4,"tot":5619.7,"yoy":12.0},
"Colombia":{"to":"2026-04","m":4,"i84":2740.4,"i85":2203.9,"tot":4944.3,"yoy":8.5},
"Estonia":{"to":"2026-09","m":9,"i84":1950.6,"i85":2849.3,"tot":4799.9,"yoy":14.9},
"Guatemala":{"to":"2026-08","m":8,"i84":2007.3,"i85":2176.7,"tot":4184.0,"yoy":10.3},
"Latvia":{"to":"2026-08","m":8,"i84":1617.1,"i85":2232.5,"tot":3849.7,"yoy":10.7},
"Iceland":{"to":"2026-09","m":9,"i84":1827.9,"i85":1250.3,"tot":3078.2,"yoy":12.8},
"Azerbaijan":{"to":"2026-08","m":8,"i84":1379.1,"i85":1315.0,"tot":2694.2,"yoy":15.0},
"Luxembourg":{"to":"2026-07","m":7,"i84":1684.3,"i85":869.7,"tot":2554.0,"yoy":14.5},
"Bosnia and Herzegovina":{"to":"2026-09","m":9,"i84":1180.1,"i85":926.3,"tot":2106.4,"yoy":11.4},
"El Salvador":{"to":"2026-09","m":9,"i84":1011.6,"i85":994.0,"tot":2005.6,"yoy":3.9},
"Armenia":{"to":"2026-08","m":7,"i84":914.3,"i85":1083.1,"tot":1997.5,"yoy":34.2},
"Kyrgyz Republic":{"to":"2026-08","m":8,"i84":1387.2,"i85":605.9,"tot":1993.1,"yoy":1.1},
"North Macedonia":{"to":"2026-08","m":8,"i84":600.7,"i85":1091.9,"tot":1692.6,"yoy":4.9},
"Dominican Republic":{"to":"2026-04","m":4,"i84":921.9,"i85":742.8,"tot":1664.7,"yoy":7.9},
"Georgia":{"to":"2026-08","m":8,"i84":853.3,"i85":807.3,"tot":1660.6,"yoy":5.1},
"Panama":{"to":"2026-08","m":8,"i84":802.6,"i85":790.8,"tot":1593.4,"yoy":10.8},
"Ecuador":{"to":"2026-03","m":3,"i84":875.1,"i85":653.4,"tot":1528.5,"yoy":null},
"Macao":{"to":"2026-07","m":7,"i84":324.1,"i85":1132.8,"tot":1457.0,"yoy":24.1},
"Guyana":{"to":"2026-06","m":6,"i84":1039.8,"i85":300.5,"tot":1340.3,"yoy":37.4},
"Angola":{"to":"2026-04","m":4,"i84":953.0,"i85":332.4,"tot":1285.4,"yoy":-6.0},
"Moldova":{"to":"2026-06","m":6,"i84":430.0,"i85":550.9,"tot":980.9,"yoy":12.0},
"Pakistan":{"to":"2026-01","m":1,"i84":452.0,"i85":512.1,"tot":964.2,"yoy":7.1},
"Mauritius":{"to":"2026-06","m":6,"i84":209.0,"i85":311.8,"tot":520.9,"yoy":27.5},
"Fiji":{"to":"2026-08","m":8,"i84":207.1,"i85":157.2,"tot":364.2,"yoy":10.7},
"Barbados":{"to":"2026-07","m":7,"i84":124.7,"i85":89.3,"tot":214.0,"yoy":-8.9},
"Belize":{"to":"2026-08","m":8,"i84":124.3,"i85":72.4,"tot":196.6,"yoy":19.4},
"Togo":{"to":"2026-07","m":4,"i84":84.0,"i85":51.7,"tot":135.7,"yoy":9.1},
"Andorra":{"to":"2026-05","m":5,"i84":46.2,"i85":54.0,"tot":100.2,"yoy":7.2},
"Bermuda":{"to":"2026-04","m":4,"i84":29.1,"i85":23.5,"tot":52.6,"yoy":13.4},
"Grenada":{"to":"2026-06","m":5,"i84":24.6,"i85":18.4,"tot":43.0,"yoy":4.9}
};

/* ===== Global State & Persistence (Customer-Level Mini CRM + Legacy Migration) ===== */
var state = {q:"", region:"", line:"", pot:"", sort:"imp", riskOnly:false, excludeComp:false, scope:"ind", preset:""};
var openCountry = null;
var compareList = [];
var followMap = {}; // kept for legacy backup compat
var crmLeads = [];
var defaultOwner = "";

function makeLeadId(){ return "ld_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2,6); }

function localDateStr(d){
  var dt = (d instanceof Date) ? d : new Date();
  var y = dt.getFullYear();
  var m = String(dt.getMonth() + 1).padStart(2, "0");
  var day = String(dt.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}
function localTzTag(){
  var off = -new Date().getTimezoneOffset();
  var sign = off >= 0 ? "+" : "-";
  var h = Math.floor(Math.abs(off) / 60);
  var m = Math.abs(off) % 60;
  return "UTC" + sign + h + (m ? (":" + String(m).padStart(2, "0")) : "");
}
function localDateTimeStr(d){
  var dt = (d instanceof Date) ? d : new Date();
  var hh = String(dt.getHours()).padStart(2, "0");
  var mm = String(dt.getMinutes()).padStart(2, "0");
  return localDateStr(dt) + " " + hh + ":" + mm + " (" + localTzTag() + ")";
}
function localDateOffsetStr(days){
  var dt = new Date();
  dt.setDate(dt.getDate() + (parseInt(days, 10) || 0));
  return localDateStr(dt);
}

var _deletedLeadIds = {};
var crmTrash = [];
var crmSnapshots = [];
var complianceLogs = [];
var lastSavedAtStr = "";
var lastBackupTs = 0;
var _crmSavePending = false;
var _crmSaveFailed = false;
var _leadsByCountryMap = {};
var _leadsByCountryRefLen = -1;

function rebuildLeadsByCountryMap(){
  var m = {};
  for(var i = 0; i < crmLeads.length; i++){
    var l = crmLeads[i];
    if(!l || !l.country) continue;
    if(!m[l.country]) m[l.country] = [];
    m[l.country].push(l);
  }
  _leadsByCountryMap = m;
  _leadsByCountryRefLen = crmLeads.length;
}

try {
  var savedCmp = JSON.parse(localStorage.getItem("friesgo_cmp") || "[]");
  if(Array.isArray(savedCmp)) compareList = savedCmp.filter(function(c){ return DATA.some(function(d){ return d.country===c; }); }).slice(0,4);
  defaultOwner = localStorage.getItem("friesgo_owner") || "";
  lastBackupTs = parseInt(localStorage.getItem("friesgo_last_backup") || "0", 10) || 0;
} catch(e){}

function syncCountsInToolbar(){
  var tc = document.getElementById("crmTrashCount");
  if(tc) tc.textContent = String(crmTrash.length);
  var sc = document.getElementById("crmSnapCount");
  if(sc) sc.textContent = String(crmSnapshots.length);
}

function setSavingPendingUI(){
  _crmSavePending = true;
  var el = document.getElementById("crmSaveStatus");
  if(el) el.innerHTML = '<span style="color:var(--med)">⏳ 正在写入本地库…</span>';
}

function updateSaveBackupStatus(justSaved){
  if(justSaved){
    _crmSavePending = false;
    _crmSaveFailed = false;
    var dt = new Date();
    lastSavedAtStr = String(dt.getHours()).padStart(2,"0") + ":" + String(dt.getMinutes()).padStart(2,"0");
  }
  var el = document.getElementById("crmSaveStatus");
  if(el){
    var savePart;
    if(_crmSaveFailed){
      savePart = '<b style="color:var(--danger)">⚠️ 未保存（本地库写入失败）</b>';
    } else if(_crmSavePending){
      savePart = '<span style="color:var(--med)">⏳ 正在写入本地库…</span>';
    } else if(window.FG_STORE && window.FG_STORE.isReadOnlyHigherSchema()){
      savePart = '<b style="color:var(--danger)">🔒 高版本数据只读保护</b>';
    } else {
      savePart = lastSavedAtStr ? ("● 已保存到本机 " + lastSavedAtStr) : "● 本机保存正常";
    }
    var daysSince = lastBackupTs ? Math.floor((Date.now() - lastBackupTs) / 86400000) : 999;
    var backupPart = "";
    if(crmLeads.length > 0 && (!lastBackupTs || daysSince >= 7)){
      backupPart = ' · <b style="color:var(--high)">' + (lastBackupTs ? ("已 " + daysSince + " 天未备份") : "尚未导出数据备份") + '</b>';
    } else if(lastBackupTs){
      backupPart = " · 上次触发备份导出(" + localDateStr(new Date(lastBackupTs)) + ")";
    }
    el.innerHTML = savePart + backupPart;
  }
  syncCountsInToolbar();
}

function applyStoreStateToMemory(st, opts){
  if(!st) return;
  opts = opts || {};
  var prevMap = Object.create(null);
  if(Array.isArray(crmLeads)){
    for(var i = 0; i < crmLeads.length; i++){
      if(crmLeads[i] && crmLeads[i].id) prevMap[crmLeads[i].id] = crmLeads[i];
    }
  }
  var nextActive = Array.isArray(st.activeLeads) ? st.activeLeads : [];
  crmLeads = nextActive.map(function(nl){
    var ex = nl && nl.id ? prevMap[nl.id] : null;
    if(ex){
      Object.keys(ex).forEach(function(k){ if(!(k in nl)) delete ex[k]; });
      return Object.assign(ex, nl);
    }
    return nl;
  });
  crmTrash = (st.deletedLeads || []).map(function(dl){
    return {
      deletedAt: dl.deletedAt || 0,
      deletedAtStr: dl.deletedAtStr || "",
      deletedBy: dl.deletedBy || "",
      deleteReason: dl.deleteReason || "",
      lead: dl
    };
  });
  crmSnapshots = Array.isArray(st.snapshots) ? st.snapshots : [];
  complianceLogs = Array.isArray(st.complianceLogs) ? st.complianceLogs : [];
  rebuildLeadsByCountryMap();
  updateFollowBadge();
  syncCountsInToolbar();
  if(typeof window.refreshQuoteClientSelect === "function") window.refreshQuoteClientSelect();
  if(typeof window.refreshPrecheckClientSelect === "function") window.refreshPrecheckClientSelect();
  if(typeof window.renderPrecheckHistory === "function") window.renderPrecheckHistory();
  if(!opts.skipDetailDomRender && typeof renderTools === "function") renderTools();
  if(typeof renderTrashPanel === "function") renderTrashPanel();
  if(typeof renderSnapshotPanel === "function") renderSnapshotPanel();
  if(typeof render === "function") render();
  if(currentToolId !== "home-workspace" && typeof renderHomeWorkspace === "function") renderHomeWorkspace();
}

function reloadCrmFromStore(){
  if(!window.FG_STORE) return Promise.resolve();
  return window.FG_STORE.loadState().then(function(st){
    applyStoreStateToMemory(st);
    return st;
  });
}
window.reloadCrmFromStore = reloadCrmFromStore;

function moveLeadToTrash(lead, reason){
  if(!lead || !lead.company) return Promise.resolve(null);
  var now = Date.now();
  var nowStr = localDateTimeStr();
  var copy = JSON.parse(JSON.stringify(lead));
  copy.deletedAt = now;
  copy.deletedAtStr = nowStr;
  copy.deletedBy = defaultOwner || "当前业务员";
  copy.deleteReason = reason || "手动移入回收站";
  _deletedLeadIds[copy.id] = 1;
  crmTrash.unshift({
    deletedAt: now,
    deletedAtStr: nowStr,
    deletedBy: copy.deletedBy,
    deleteReason: copy.deleteReason,
    lead: copy
  });
  rebuildLeadsByCountryMap();
  syncCountsInToolbar();
  if(!window.FG_STORE) return Promise.resolve(copy);
  setSavingPendingUI();
  var p = window.FG_STORE.softDeleteLead(copy.id, {
    deletedAtStr: nowStr,
    deletedBy: copy.deletedBy,
    deleteReason: copy.deleteReason,
    fallbackLead: copy
  }).then(function(res){
    clearStorageError();
    updateSaveBackupStatus(true);
    updateFollowBadge();
    if(typeof window.refreshQuoteClientSelect === "function") window.refreshQuoteClientSelect();
    if(typeof window.refreshPrecheckClientSelect === "function") window.refreshPrecheckClientSelect();
    if(typeof renderHomeWorkspace === "function") renderHomeWorkspace();
    return res;
  }).catch(function(err){
    _crmSavePending = false;
    _crmSaveFailed = true;
    updateSaveBackupStatus(false);
    showStorageError(err && err.message ? err.message : "移入回收站写入失败");
  });
  window._lastCrmSavePromise = p;
  return p;
}

function restoreLeadFromTrashById(leadId){
  if(!leadId || !window.FG_STORE) return Promise.resolve(null);
  setSavingPendingUI();
  var p = window.FG_STORE.restoreSoftDeletedLead(leadId).then(function(restored){
    if(restored) delete _deletedLeadIds[restored.id];
    return reloadCrmFromStore().then(function(){
      clearStorageError();
      updateSaveBackupStatus(true);
      if(restored) showToast("已从回收站恢复「" + restored.company + "」");
      return restored;
    });
  }).catch(function(err){
    _crmSavePending = false;
    _crmSaveFailed = true;
    updateSaveBackupStatus(false);
    showStorageError(err && err.message ? err.message : "恢复客户失败");
    return null;
  });
  window._lastCrmSavePromise = p;
  return p;
}
function restoreLeadFromTrash(idx){
  var item = crmTrash[idx];
  var lid = item && (item.lead ? item.lead.id : item.id);
  return restoreLeadFromTrashById(lid);
}

function appendTimelineEntry(lead, entry){
  if(!lead) return;
  if(!Array.isArray(lead.timeline)) lead.timeline = [];
  var tlId = window.FG_CORE.genStableId("tl");
  var nowStr = localDateTimeStr();
  var resTxt = String((entry && entry.result) || "").trim();
  lead.timeline.unshift({
    id: tlId,
    tlId: tlId,
    at: nowStr,
    ts: nowStr,
    channel: (entry && entry.channel) || "跟进",
    result: resTxt,
    txt: resTxt,
    nextAction: String((entry && entry.nextAction) || "").trim(),
    nextDate: String((entry && entry.nextDate) || "").trim(),
    owner: String((entry && entry.owner) || lead.owner || defaultOwner || "").trim()
  });
  lead.updated = localDateStr();
  lead.updatedAt = Date.now();
}

function leadsForCountry(countryEn){
  if(_leadsByCountryRefLen !== crmLeads.length) rebuildLeadsByCountryMap();
  return _leadsByCountryMap[countryEn] || [];
}

if(!CN["Democratic Republic of the Congo"]) CN["Democratic Republic of the Congo"] = "刚果（金）";
if(!CN["Solomon Islands"]) CN["Solomon Islands"] = "所罗门群岛";

function showStorageError(msg){
  _crmSaveFailed = true;
  _crmSavePending = false;
  updateSaveBackupStatus(false);
  var b = document.getElementById("storageWarnBanner");
  if(b){
    b.hidden = false;
    b.textContent = "⚠️ 本机保存失败：" + msg + "。当前修改尚未保存，请勿关闭页面并立即点击「客户管理 → 导出数据备份」！";
  }
  if(typeof showToast === "function") showToast("保存失败：本机存储异常，请立即导出数据备份！");
}
function clearStorageError(){
  var b = document.getElementById("storageWarnBanner");
  if(b) b.hidden = true;
}

function saveOwnerOnly(){
  try {
    localStorage.setItem("friesgo_owner", defaultOwner);
  } catch(e){
    showStorageError((e && e.message) ? e.message : "偏好设置写入受限");
  }
}
function saveCompareOnly(){
  try {
    localStorage.setItem("friesgo_cmp", JSON.stringify(compareList));
  } catch(e){
    showStorageError((e && e.message) ? e.message : "对比列表写入受限");
  }
  updateFollowBadge();
}

function saveSingleLead(lead, opts){
  opts = opts || {};
  if(!lead || !lead.id) return saveLeadsLocal(opts);
  rebuildLeadsByCountryMap();
  updateFollowBadge();
  if(typeof window.refreshQuoteClientSelect === "function") window.refreshQuoteClientSelect();
  if(typeof window.refreshPrecheckClientSelect === "function") window.refreshPrecheckClientSelect();
  if(typeof renderHomeWorkspace === "function") renderHomeWorkspace();

  if(!window.FG_STORE){
    showStorageError("本机存储模块未加载，暂时无法保存");
    return Promise.reject(new Error("FG_STORE missing"));
  }
  setSavingPendingUI();
  var p = window.FG_STORE.putLeadMerged(lead, opts)
    .then(function(saved){
      if(saved && saved.deletedAt){
        return reloadCrmFromStore().then(function(){
          clearStorageError();
          updateSaveBackupStatus(true);
          return saved;
        });
      }
      if(saved){
        Object.assign(lead, saved);
        var exInArr = findLeadById(saved.id);
        if(exInArr && exInArr !== lead) Object.assign(exInArr, saved);
      }
      clearStorageError();
      updateSaveBackupStatus(true);
      return saved;
    })
    .catch(function(err){
      showStorageError((err && err.message) ? err.message : "本机保存失败");
      throw err;
    });
  window._lastCrmSavePromise = p;
  return p;
}
window.saveSingleLead = saveSingleLead;

function saveLeadsLocal(opts){
  opts = opts || {};
  rebuildLeadsByCountryMap();
  updateFollowBadge();
  if(typeof window.refreshQuoteClientSelect === "function") window.refreshQuoteClientSelect();
  if(typeof window.refreshPrecheckClientSelect === "function") window.refreshPrecheckClientSelect();
  if(typeof renderHomeWorkspace === "function") renderHomeWorkspace();

  if(!window.FG_STORE){
    showStorageError("本机存储模块未加载，暂时无法保存");
    return Promise.reject(new Error("FG_STORE missing"));
  }
  setSavingPendingUI();
  var p = window.FG_STORE.syncActiveLeads(crmLeads, { replaceActive: !!opts.replaceAll })
    .then(function(res){
      return reloadCrmFromStore().then(function(){
        clearStorageError();
        updateSaveBackupStatus(true);
        return res;
      });
    })
    .catch(function(err){
      showStorageError((err && err.message) ? err.message : "本机保存失败或磁盘空间已满");
      throw err;
    });
  window._lastCrmSavePromise = p;
  return p;
}
function saveLocal(opts){
  return saveLeadsLocal(opts);
}

/* Multi-tab sync: BroadcastChannel for IndexedDB CRM + storage event for small preferences */
if(window.FG_STORE){
  window.FG_STORE.onRemoteChange(function(){
    reloadCrmFromStore().then(function(){
      updateSaveBackupStatus(false);
    });
  });
}
window.addEventListener("storage", function(e){
  if(!e || !e.key) return;
  if(e.key === "friesgo_owner"){
    defaultOwner = e.newValue || "";
    var el = document.getElementById("defaultOwner");
    if(el && el.value !== defaultOwner) el.value = defaultOwner;
  } else if(e.key === "friesgo_cmp" && e.newValue != null){
    try {
      var cmpIn = JSON.parse(e.newValue);
      if(Array.isArray(cmpIn)){
        compareList = cmpIn.slice(0, 4);
        updateFollowBadge();
        if(typeof renderTools === "function") renderTools();
      }
    } catch(err){}
  }
});

var _dueMemoDay = "";
var _dueMemoDayMs = 0;
var _dueMemoMap = Object.create(null);
function followDueInfo(nextDate){
  if(!nextDate) return {prio:3, cls:"", label:""};
  var today = localDateStr();
  if(today !== _dueMemoDay){
    _dueMemoDay = today;
    _dueMemoDayMs = Date.parse(today + "T00:00:00Z");
    _dueMemoMap = Object.create(null);
  }
  var cached = _dueMemoMap[nextDate];
  if(cached) return cached;
  var d1 = Date.parse(nextDate + "T00:00:00Z");
  var res;
  if(isNaN(d1)) res = {prio:3, cls:"", label:""};
  else {
    var diff = Math.round((d1 - _dueMemoDayMs) / 86400000);
    if(diff < 0) res = {prio:0, cls:"mx-bad", label:"已逾期 "+Math.abs(diff)+" 天"};
    else if(diff === 0) res = {prio:1, cls:"mx-warn", label:"今日必跟"};
    else res = {prio:2, cls:"mx-ok", label:nextDate};
  }
  _dueMemoMap[nextDate] = res;
  return res;
}
function updateFollowBadge(){
  var n = crmLeads.length, due = 0;
  for(var i = 0; i < n; i++){
    var info = followDueInfo(crmLeads[i] && crmLeads[i].nextDate);
    if(info.prio <= 1) due++;
  }
  var b = document.getElementById("followBadge");
  if(b){
    b.textContent = due > 0 ? String(due) : String(n);
    b.title = due > 0 ? ("有 " + due + " 位客户超期或今日到期跟进（共 " + n + " 位）") : ("共 " + n + " 位客户档案");
    b.style.background = due > 0 ? "var(--danger)" : "";
    b.hidden = n===0;
  }
  var mb = document.getElementById("mobileFollowBadge");
  if(mb){
    mb.textContent = due > 0 ? String(due) : String(n);
    mb.style.background = due > 0 ? "var(--danger)" : "var(--orange)";
    mb.hidden = n===0;
  }
  var cmpEl = document.getElementById("cmpCountInline");
  if(cmpEl) cmpEl.textContent = String(compareList.length);
}
var defOwnerEl = document.getElementById("defaultOwner");
if(defOwnerEl){
  defOwnerEl.value = defaultOwner;
  defOwnerEl.addEventListener("input", function(){ defaultOwner = this.value.trim(); saveOwnerOnly(); });
}

/* ===== V6.9 Streamlined Chinese Navigation Router ===== */
var WORKSPACE_NAV = {
  home: {
    label: "首页",
    defaultTool: "home-workspace",
    tools: [
      {id:"home-workspace", label:"首页", sections:["home-workspace"]}
    ]
  },
  social: {
    label: "社媒询盘",
    defaultTool: "social-inbox-page",
    tools: [
      {id:"social-inbox-page", label:"社媒询盘", sections:["social-inbox-page"]}
    ]
  },
  find: {
    label: "找客户",
    defaultTool: "map-scraper",
    tools: [
      {id:"radar-live", label:"招投标商机", sections:["radar-live"]},
      {id:"map-scraper", label:"地图找客", sections:["map-scraper"]},
      {id:"lead-finder", label:"搜客工具", sections:["lead-finder"]},
      {id:"csv-workbench", label:"导入表格批量查邮箱", sections:["csv-workbench"], innerTabs:[
        {id:"csv-workbench", label:"导入表格查邮箱", sections:["csv-workbench"]},
        {id:"email-tools", label:"猜邮箱与防进垃圾箱", sections:["email-tools"]}
      ]},
      {id:"project-hunt", label:"海外新厂与招工", sections:["radar-money"], innerTabs:[
        {id:"radar-money", label:"海外新建厂与大工程", sections:["radar-money"]},
        {id:"radar-jobs", label:"看海外招聘找大买家", sections:["radar-jobs"]},
        {id:"radar-weather", label:"灾后急单与旺季备货", sections:["radar-weather"]},
        {id:"radar-expos", label:"国际展会名录", sections:["radar-expos"]}
      ]},
      {id:"radar-agents", label:"找海外代理", sections:["radar-agents"]}
    ]
  },
  clients: {
    label: "客户管理",
    defaultTool: "client-list",
    tools: [
      {id:"client-list", label:"团队客户库", sections:["tools"]},
      {id:"email-gen", label:"写开发信", sections:["email-gen"], innerTabs:[
        {id:"email-gen", label:"写开发信", sections:["email-gen"]},
        {id:"world-clock", label:"各国工作时间", sections:["world-clock"]}
      ]},
      {id:"duediligence", label:"查公司背景", sections:["duediligence"]},
      {id:"objections", label:"谈判话术", sections:["objections"]}
    ]
  },
  quote: {
    label: "报价出运",
    defaultTool: "quote-calc",
    tools: [
      {id:"quote-calc", label:"算报价", sections:["quote-calc"]},
      {id:"container-calc", label:"算装柜", sections:["container-calc"]},
      {id:"precheck", label:"发货自查", sections:["precheck"]},
      {id:"fx-converter", label:"汇率换算", sections:["fx-converter"]},
      {id:"hs-bundles", label:"海关编码与成套方案", sections:["hs-ref"], innerTabs:[
        {id:"hs-ref", label:"海关编码（HS）速查", sections:["hs-ref"]},
        {id:"bundles", label:"工程成套打包清单", sections:["bundles"]}
      ]}
    ]
  },
  aiops: {
    label: "数据复盘",
    defaultTool: "ai-ops-page",
    tools: [
      {id:"ai-ops-page", label:"数据复盘", sections:["ai-ops-page"]}
    ]
  },
  market: {
    label: "市场资料",
    defaultTool: "market-table",
    tools: [
      {id:"market-table", label:"查国家市场", sections:["panel-market","map"]},
      {id:"compare-panel", label:"国家对比", sections:["compare-panel"]},
      {id:"actions", label:"重点国攻略", sections:["actions"]},
      {id:"compliance", label:"禁运与风控", sections:["compliance"]},
      {id:"ref-data", label:"各国经济与行业数据", ref:true, sections:["ytd2026","trend2025"], innerTabs:[
        {id:"ytd2026", label:"2026 月度实况", sections:["ytd2026","trend2025"]},
        {id:"matrix", label:"各国热销产品对照", sections:["matrix","products","growth"]},
        {id:"china", label:"39 国中国占比", sections:["china"]},
        {id:"suppliers", label:"34 国前三大供应国", sections:["suppliers"]},
        {id:"scope", label:"市场打分与4年走势", sections:["scope","score","trend"]},
        {id:"market30", label:"各国经济与市场前景", sections:["market30","competition","outlook"]},
        {id:"sources", label:"数据来源与统计说明", sections:["sources"]}
      ]}
    ]
  }
};

var TOOL_META = {};
var SECTION_TO_TOOL = {};
Object.keys(WORKSPACE_NAV).forEach(function(wsKey){
  WORKSPACE_NAV[wsKey].tools.forEach(function(t){
    TOOL_META[t.id] = {ws:wsKey, tool:t};
    (t.sections||[]).forEach(function(secId){ SECTION_TO_TOOL[secId] = {toolId:t.id, innerId:null}; });
    (t.innerTabs||[]).forEach(function(it){
      SECTION_TO_TOOL[it.id] = {toolId:t.id, innerId:it.id};
      (it.sections||[]).forEach(function(secId){ SECTION_TO_TOOL[secId] = {toolId:t.id, innerId:it.id}; });
    });
  });
});

var LEGACY_TAB_MAP = {
  radar: "radar-live",
  outreach: "lead-finder",
  market: "market-table",
  compliance: "compliance",
  "compliance-ref": "precheck",
  products: "hs-bundles",
  deep: "ref-data",
  "deep-data": "ref-data",
  tools: "client-list",
  "local-agents": "radar-agents",
  home: "home-workspace",
  find: "map-scraper",
  clients: "client-list",
  quote: "quote-calc",
  social: "social-inbox-page",
  autosocial: "social-inbox-page",
  aiops: "ai-ops-page",
  evolution: "ai-ops-page",
  roi: "ai-ops-page"
};

var currentWs = "home";
var currentToolId = "home-workspace";
var currentInnerId = null;
var recentTools = [];
var pinnedTools = [];
try {
  var savedRec = JSON.parse(localStorage.getItem("friesgo_recent_tools") || "[]");
  if(Array.isArray(savedRec)) recentTools = savedRec.filter(function(id){ return !!TOOL_META[id]; }).slice(0, 6);
  var savedPin = JSON.parse(localStorage.getItem("friesgo_pinned_tools") || "[]");
  if(Array.isArray(savedPin)) pinnedTools = savedPin.filter(function(id){ return !!TOOL_META[id]; }).slice(0, 8);
} catch(e){}

function recordRecentTool(toolId){
  if(!toolId || toolId === "home-workspace" || !TOOL_META[toolId]) return;
  recentTools = [toolId].concat(recentTools.filter(function(x){ return x !== toolId; })).slice(0, 6);
  try { localStorage.setItem("friesgo_recent_tools", JSON.stringify(recentTools)); } catch(e){}
}

function syncPinButtonUI(){
  var btn = document.getElementById("btnPinCurrentTool");
  if(!btn) return;
  if(!currentToolId || currentToolId === "home-workspace" || !TOOL_META[currentToolId]){
    btn.hidden = true;
    return;
  }
  btn.hidden = false;
  var isPinned = pinnedTools.indexOf(currentToolId) >= 0;
  btn.textContent = isPinned ? "★ 已收藏" : "☆ 收藏工具";
  btn.classList.toggle("good-btn", isPinned);
}

function resolveNavTarget(raw){
  var key = String(raw || "").replace(/^#/, "").trim();
  if(!key) return {toolId:"home-workspace", innerId:null, anchor:null};
  if(key.indexOf("tab=") === 0) key = key.slice(4);
  if(key.indexOf("act-") === 0) return {toolId:"actions", innerId:null, anchor:key};
  if(key === "table") return {toolId:"market-table", innerId:null, anchor:"table"};
  if(LEGACY_TAB_MAP[key] && !TOOL_META[key] && !SECTION_TO_TOOL[key]) return resolveNavTarget(LEGACY_TAB_MAP[key]);
  if(TOOL_META[key]) return {toolId:key, innerId:null, anchor:null};
  if(SECTION_TO_TOOL[key]) return {toolId:SECTION_TO_TOOL[key].toolId, innerId:SECTION_TO_TOOL[key].innerId, anchor:key};
  if(WORKSPACE_NAV[key]) return {toolId:WORKSPACE_NAV[key].defaultTool, innerId:null, anchor:null};
  return {toolId:"home-workspace", innerId:null, anchor:null};
}

function isRegularMemberAccount(){
  var cstNav = (window.FG_CLOUD && typeof window.FG_CLOUD.getState === "function") ? window.FG_CLOUD.getState() : null;
  if(!cstNav || !cstNav.loggedIn || cstNav.requireTotpSetup) return false;
  var empRole = String((cstNav.employee && cstNav.employee.role) || "").toLowerCase();
  return ["super_admin", "admin", "manager"].indexOf(empRole) < 0;
}

function renderNavChrome(){
  var wsObj = WORKSPACE_NAV[currentWs];
  document.querySelectorAll(".ws-btn[data-ws], .mb-btn[data-ws]").forEach(function(b){
    b.setAttribute("aria-selected", b.getAttribute("data-ws") === currentWs ? "true" : "false");
  });
  var sbWrap = document.getElementById("sidebarSubWrap");
  var sbTitle = document.getElementById("sidebarSubTitle");
  var sbList = document.getElementById("sidebarSubList");
  var mobSub = document.getElementById("mobileSubBar");
  var hideAgentsForStaff = isRegularMemberAccount();
  var visibleTools = wsObj ? wsObj.tools.filter(function(t){ return !(hideAgentsForStaff && t.id === "radar-agents"); }) : [];
  var hasSub = wsObj && visibleTools.length > 1;
  if(sbWrap) sbWrap.hidden = !hasSub;
  if(mobSub) mobSub.hidden = !hasSub;
  if(hasSub){
    if(sbTitle) sbTitle.textContent = wsObj.label;
    if(sbList){
      sbList.innerHTML = visibleTools.map(function(t){
        var pinStar = pinnedTools.indexOf(t.id) >= 0 ? '★ ' : '';
        return (t.ref ? '<div class="sb-ref-label">各国经济与行业数据</div>' : '')
          + '<button type="button" class="sub-tool-btn'+(t.ref?' is-ref':'')+(t.id===currentToolId?' active':'')+'" data-nav-tool="'+t.id+'"><span>'+pinStar+esc(t.label)+'</span></button>';
      }).join("");
    }
    if(mobSub){
      mobSub.innerHTML = visibleTools.map(function(t){
        return '<button type="button" class="m-sub-btn'+(t.ref?' is-ref':'')+(t.id===currentToolId?' active':'')+'" data-nav-tool="'+t.id+'">'+esc(t.label)+'</button>';
      }).join("");
    }
  }
  var toolObj = TOOL_META[currentToolId] && TOOL_META[currentToolId].tool;
  var innerBar = document.getElementById("innerToolBar");
  if(innerBar){
    if(toolObj && toolObj.innerTabs && toolObj.innerTabs.length){
      innerBar.hidden = false;
      innerBar.innerHTML = toolObj.innerTabs.map(function(it){
        return '<button type="button" class="inner-tool-btn'+(it.id===currentInnerId?' active':'')+'" data-inner-tab="'+it.id+'">'+esc(it.label)+'</button>';
      }).join("");
    } else {
      innerBar.hidden = true;
      innerBar.innerHTML = "";
    }
  }
  syncPinButtonUI();
}
window.renderNavChrome = renderNavChrome;
if(window.FG_CLOUD && typeof window.FG_CLOUD.subscribe === "function"){
  window.FG_CLOUD.subscribe(function(){
    renderNavChrome();
    if(typeof renderHomeWorkspace === "function") renderHomeWorkspace();
  });
}

function closeAllOpenModals(){
  document.querySelectorAll(".fg-modal-backdrop, .modal-backdrop, #cmpReplaceModal").forEach(function(m){
    m.hidden = true;
    m.classList.remove("open");
  });
  var mDrw = document.getElementById("mobileMoreDrawer");
  if(mDrw) mDrw.hidden = true;
  var mBtn = document.getElementById("btnMobileMoreNav");
  if(mBtn) mBtn.setAttribute("aria-expanded", "false");
}
window.closeAllOpenModals = closeAllOpenModals;

function navigateTo(target, opts){
  opts = opts || {};
  closeAllOpenModals();
  var res = resolveNavTarget(target);
  var meta = TOOL_META[res.toolId] || TOOL_META["home-workspace"];
  currentWs = meta.ws;
  currentToolId = meta.tool.id;
  var activeSections = meta.tool.sections.slice();
  if(meta.tool.innerTabs && meta.tool.innerTabs.length){
    var chosenInner = opts.innerId || res.innerId || meta.tool.innerTabs[0].id;
    var foundIt = meta.tool.innerTabs.filter(function(x){ return x.id === chosenInner; })[0] || meta.tool.innerTabs[0];
    currentInnerId = foundIt.id;
    activeSections = foundIt.sections.slice();
  } else {
    currentInnerId = null;
  }

  document.querySelectorAll(".main-stage section.block, .main-stage .market-top-wrap").forEach(function(el){
    el.classList.toggle("fg-active", activeSections.indexOf(el.id) >= 0);
  });

  renderNavChrome();
  recordRecentTool(currentToolId);
  if((activeSections.indexOf("map") >= 0 || activeSections.indexOf("market-top") >= 0) && typeof window.ensureWorldMapLoaded === "function"){
    window.ensureWorldMapLoaded();
  }
  if(window.FG_TOOL_USAGE && typeof window.FG_TOOL_USAGE.track === "function"){
    window.FG_TOOL_USAGE.track(currentInnerId || currentToolId);
  }
  if(currentToolId === "home-workspace" && typeof renderHomeWorkspace === "function") renderHomeWorkspace();
  if(currentToolId === "social-inbox-page"){
    var shHost = document.getElementById("fgSocialInboxHost");
    var mountSh = function(){
      if(shHost && window.FG_AUTO_SOCIAL && typeof window.FG_AUTO_SOCIAL.renderPage === "function"){
        window.FG_AUTO_SOCIAL.renderPage(shHost, opts);
      }
    };
    if(window.FG_AUTO_SOCIAL) mountSh(); else setTimeout(mountSh, 60);
  }
  if(currentToolId === "ai-ops-page"){
    var aoHost = document.getElementById("fgAiOpsHost");
    var aoTab = opts.aiTab || opts.tab || (String(target || "").replace(/^#/, "") === "roi" ? "roi" : null);
    var mountAo = function(){
      if(aoHost && window.FG_AUTO_SOCIAL && typeof window.FG_AUTO_SOCIAL.renderAiOpsPage === "function"){
        window.FG_AUTO_SOCIAL.renderAiOpsPage(aoHost, aoTab);
      }
    };
    if(window.FG_AUTO_SOCIAL) mountAo(); else setTimeout(mountAo, 60);
  }

  try { localStorage.setItem("friesgo_last_tool", currentInnerId || currentToolId); } catch(e){}
  if(!opts.skipHash){
    var navKey = currentInnerId || currentToolId;
    var hashVal = "#" + navKey;
    var stateObj = { fgNav: navKey, toolId: currentToolId, innerId: currentInnerId };
    try {
      if(history){
        if(opts.replaceHash || location.hash === hashVal){
          if(history.replaceState) history.replaceState(stateObj, "", hashVal);
        } else if(history.pushState){
          history.pushState(stateObj, "", hashVal);
        }
      }
    } catch(e){}
  }
  if(!opts.skipScroll){
    if(res.anchor && document.getElementById(res.anchor)){
      setTimeout(function(){
        var aEl = document.getElementById(res.anchor);
        if(aEl) aEl.scrollIntoView({behavior:"smooth"});
      }, 50);
    } else {
      window.scrollTo({top:0, behavior:"smooth"});
    }
  }
}
window.navigateTo = navigateTo;

/* Backwards-compatible wrapper for any internal calls */
function switchTab(tabName, skipScroll){
  navigateTo(tabName, {skipScroll: !!skipScroll});
}

/* V2.0 Pin Tool + Global Quick Search (Ctrl/Cmd+K) + Active Client Context Bar */
(function initV2TopEnhancements(){
  var pinBtn = document.getElementById("btnPinCurrentTool");
  if(pinBtn){
    pinBtn.addEventListener("click", function(){
      if(!currentToolId || currentToolId === "home-workspace") return;
      var idx = pinnedTools.indexOf(currentToolId);
      var lbl = (TOOL_META[currentToolId] && TOOL_META[currentToolId].tool.label) || currentToolId;
      if(idx >= 0){
        pinnedTools.splice(idx, 1);
        showToast("已取消收藏：「" + lbl + "」");
      } else {
        pinnedTools.unshift(currentToolId);
        pinnedTools = pinnedTools.slice(0, 8);
        showToast("已固定到首页常用栏：「" + lbl + "」");
      }
      try { localStorage.setItem("friesgo_pinned_tools", JSON.stringify(pinnedTools)); } catch(e){}
      renderNavChrome();
      if(typeof renderHomeWorkspace === "function") renderHomeWorkspace();
    });
  }

  var qsInp = document.getElementById("globalQuickSearch");
  var qsDrop = document.getElementById("globalQuickDrop");
  var TOOL_SEARCH_INDEX = [
    { key:"home-workspace", label:"首页", kw:"首页 今日待办 待联系新客户 统计 节假 斋月 home" },
    { key:"social-inbox-page", label:"🔥 社媒询盘（7天自动收集）", kw:"社媒 询盘 youtube tiktok facebook instagram linkedin social 阀门 pe" },
    { key:"__modal_intel__", label:"🗄️ 全球线索库（历史招标/名录/常用网站）", kw:"全球线索库 线索库 商机总库 买家名录 工程咨询 顾问 国别社媒 intel warehouse" },
    { key:"__modal_v3hub__", label:"⚙️ 合作审批与管理（管理员）", kw:"代理 合作 合作审批 伙伴中心 派单 报备 partner hub" },
    { key:"ai-ops-page", label:"📊 数据复盘（搜索词 / 各平台统计 / 自动抓客）", kw:"数据复盘 词库 搜索词 屏蔽词 平台效果 复盘 同行 预算 话术" },
    { key:"radar-live", label:"招投标商机（中标总包/世行招标）", kw:"招投标 商机 今日商机情报 雷达 标讯 中标 世行 台风 radar award" },
    { key:"map-scraper", label:"地图找客（免费地图 / 谷歌地图）", kw:"地图找客 地图找客户 扫街 抓取 经销商 map google" },
    { key:"lead-finder", label:"搜客工具（谷歌 / 领英找买家）", kw:"搜客工具 搜索找客户 谷歌 搜索 采购 负责人 linkedin" },
    { key:"csv-workbench", label:"导入表格批量查邮箱（整理提单 / 查邮局）", kw:"导入表格批量查邮箱 导表查邮箱 导入表格 csv 提单 货代 whatsapp mx" },
    { key:"email-tools", label:"猜邮箱与防进垃圾箱（SPF/DMARC）", kw:"猜邮箱 域名 spf dmarc 垃圾箱" },
    { key:"client-list", label:"团队客户库（客户跟进与建档）", kw:"客户管理 全部客户 团队客户库 客户列表 跟进 档案 备份 回收站" },
    { key:"email-gen", label:"写开发信（多语种 / 发件人名片 / WhatsApp）", kw:"开发信 写信 邮件 whatsapp linkedin 发件人 名片 三轨迹" },
    { key:"duediligence", label:"查公司背景（防钓鱼 / 法人 / 制裁）", kw:"查公司背景 背景核查 客户背调 风控 制裁 骗子 gleif ofac" },
    { key:"objections", label:"谈判话术（砍价 / 交期 / 8+4应对话术）", kw:"谈判话术 异议 嫌贵 砍价 moq 话术 应对" },
    { key:"quote-calc", label:"算报价（FOB / CIF / 退税）", kw:"算报价 成本与报价 报价 算价 退税 利润 fob cif" },
    { key:"container-calc", label:"算装柜（集装箱拼柜与阀门PE管套算）", kw:"算装柜 装柜 拼柜 集装箱 20gp 40hq cbm 阀门 pe管" },
    { key:"precheck", label:"发货自查（出运前 6 步核查）", kw:"发货自查 发货 出运 合规 自查 cbam 报关" },
    { key:"fx-converter", label:"汇率换算（17 国货币）", kw:"汇率 美元 人民币 比索 盾 fx" },
    { key:"hs-ref", label:"海关编码（HS）速查", kw:"税号 hs编码 海关编码 税率" },
    { key:"bundles", label:"工程成套打包清单（5 大工程场景）", kw:"成套 打包 清单 方案" },
    { key:"radar-money", label:"海外新建厂与大工程", kw:"新建厂 大工程 投资 融资 建厂" },
    { key:"radar-jobs", label:"看海外招聘找大买家", kw:"招聘 扩招 采购 招工" },
    { key:"radar-weather", label:"灾后急单与旺季备货", kw:"灾后 急单 备货 台风 气候" },
    { key:"market-table", label:"市场资料 · 查国家市场（146 国）", kw:"市场资料 国家 进口 关税 认证 146 各国热销" },
    { key:"compare-panel", label:"国家对比", kw:"对比 国家对比" },
    { key:"actions", label:"重点国攻略（10 国行动卡）", kw:"重点国 攻略 打法 行动卡 越南 沙特 墨西哥" },
    { key:"radar-expos", label:"国际展会名录与倒计时", kw:"展会 参展 广交会 汉诺威" },
    { key:"radar-agents", label:"找海外代理", kw:"海外代理 销售代理 佣金 渠道" },
    { key:"world-clock", label:"各国工作时间", kw:"时钟 时差 工作时间 夏令时" }
  ];
  var _qsMatches = [];
  function renderQuickDrop(q){
    if(!qsDrop) return;
    q = String(q || "").trim().toLowerCase();
    if(!q){ qsDrop.hidden = true; _qsMatches = []; return; }
    var out = [];
    var hideMemberProtected = isRegularMemberAccount();
    TOOL_SEARCH_INDEX.forEach(function(t){
      if(hideMemberProtected && (t.key === "radar-agents" || t.key === "__modal_v3hub__")) return;
      if(t.label.toLowerCase().indexOf(q) >= 0 || t.kw.indexOf(q) >= 0){
        out.push({ type:"tool", target:t.key, title:"🛠️ " + t.label, sub:"跳转功能" });
      }
    });
    if(Array.isArray(crmLeads)){
      for(var i=0; i<crmLeads.length && out.length<8; i++){
        var l = crmLeads[i];
        if((l.company||"").toLowerCase().indexOf(q) >= 0 || (l.contact||"").toLowerCase().indexOf(q) >= 0 || (l.email||"").toLowerCase().indexOf(q) >= 0){
          out.push({ type:"client", id:l.id, title:"👤 " + l.company, sub:(CN[l.country]||l.country||"") + " · 打开客户工作区" });
        }
      }
    }
    if(typeof DATA !== "undefined" && Array.isArray(DATA)){
      for(var c=0; c<DATA.length && out.length<10; c++){
        var cEn = DATA[c].country;
        var cCn = (typeof CN !== "undefined" && CN[cEn]) || "";
        var cPy = (typeof PINYIN !== "undefined" && PINYIN[cEn]) || "";
        if(cCn.indexOf(q) >= 0 || cEn.toLowerCase().indexOf(q) >= 0 || cPy.toLowerCase().indexOf(q) >= 0){
          out.push({ type:"country", country:cEn, title:"🌍 " + (cCn || cEn) + " (" + cEn + ")", sub:"查看市场关税与开发入口" });
        }
      }
    }
    _qsMatches = out.slice(0, 8);
    if(!_qsMatches.length){
      qsDrop.innerHTML = '<div style="padding:8px 10px;color:var(--muted);font-size:12px">未找到匹配的功能、客户或国家</div>';
      qsDrop.hidden = false;
      return;
    }
    qsDrop.innerHTML = _qsMatches.map(function(m, idx){
      return '<button type="button" class="v2-qsearch-item'+(idx===0?' active':'')+'" data-qs-idx="'+idx+'">'
        + '<span style="font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(m.title)+'</span>'
        + '<span class="src-ok" style="flex-shrink:0">'+esc(m.sub)+'</span></button>';
    }).join("");
    qsDrop.hidden = false;
  }
  function triggerQsMatch(m){
    if(!m) return;
    if(qsDrop) qsDrop.hidden = true;
    if(qsInp) qsInp.value = "";
    if(m.type === "tool"){
      if(m.target === "__modal_intel__"){
        if(window.FG_INTEL_UI && typeof window.FG_INTEL_UI.open === "function") window.FG_INTEL_UI.open("items");
      } else if(m.target === "__modal_v3hub__"){
        if(window.FG_V3_UI && typeof window.FG_V3_UI.openHub === "function") window.FG_V3_UI.openHub("todos");
      } else {
        navigateTo(m.target);
      }
    }
    else if(m.type === "client"){
      navigateTo("client-list");
      if(typeof window.openClientDetail === "function") window.openClientDetail(m.id, "info");
    } else if(m.type === "country" && typeof jumpToCountry === "function"){
      jumpToCountry(m.country);
    }
  }
  if(qsInp && qsDrop){
    qsInp.addEventListener("input", function(){ renderQuickDrop(qsInp.value); });
    qsInp.addEventListener("keydown", function(ev){
      if(ev.key === "Enter" && _qsMatches.length){
        ev.preventDefault();
        triggerQsMatch(_qsMatches[0]);
      } else if(ev.key === "Escape"){
        qsDrop.hidden = true;
        qsInp.blur();
      }
    });
    qsDrop.addEventListener("click", function(ev){
      var b = ev.target.closest("button[data-qs-idx]");
      if(b) triggerQsMatch(_qsMatches[+b.getAttribute("data-qs-idx")]);
    });
    document.addEventListener("click", function(ev){
      if(!ev.target.closest("#globalQuickSearchWrap")) qsDrop.hidden = true;
    });
    document.addEventListener("keydown", function(ev){
      if((ev.metaKey || ev.ctrlKey) && String(ev.key).toLowerCase() === "k"){
        ev.preventDefault();
        qsInp.focus();
        qsInp.select();
      }
    });
  }
})();

window._activeClientCtx = null;
window.setActiveClientContext = function(clientObj){
  if(!clientObj || !clientObj.company){
    window._activeClientCtx = null;
  } else {
    window._activeClientCtx = {
      id: clientObj.id || "",
      isCloud: Boolean(clientObj.isCloud || (clientObj.id && String(clientObj.id).indexOf("cloud:") === 0)),
      company: clientObj.company || "",
      country: clientObj.country || "Vietnam",
      contact: clientObj.contact || "",
      email: clientObj.email || "",
      phone: clientObj.phone || "",
      website: clientObj.website || "",
      product: clientObj.product || "",
      cadenceStep: clientObj.cadenceStep || ""
    };
  }
  window.renderActiveClientBar();
};
window.renderActiveClientBar = function(){
  var bar = document.getElementById("activeClientBar");
  var info = document.getElementById("activeClientInfo");
  if(!bar || !info) return;
  var ctx = window._activeClientCtx;
  if(ctx && ctx.id && typeof findLeadById === "function"){
    var fresh = findLeadById(ctx.id);
    if(fresh){
      ctx.company = fresh.company;
      ctx.country = fresh.country;
      ctx.contact = fresh.contact || "";
      ctx.email = fresh.email || "";
      ctx.website = fresh.website || "";
      ctx.product = fresh.product || "";
      ctx.cadenceStep = fresh.cadenceStep || "";
    }
  }
  if(!ctx || !ctx.company){
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  var tmHtml = "";
  if(window.FG_CORE && typeof window.FG_CORE.evaluateCountryContactTiming === "function"){
    var tm = window.FG_CORE.evaluateCountryContactTiming(ctx.country);
    tmHtml = ' · <span>' + tm.dot + ' 当地 ' + esc(tm.localTimeStr) + '</span> · <span class="src-ok">' + esc(tm.spec.voltage) + '</span>';
  }
  var cLabel = (typeof CN !== "undefined" && CN[ctx.country]) ? CN[ctx.country] : ctx.country;
  info.innerHTML = '<b>🎯 当前处理客户：' + esc(ctx.company) + '</b> <span style="color:var(--muted)">（' + esc(cLabel) + '）</span>' + tmHtml;
};
(function bindActiveClientBarActions(){
  var bar = document.getElementById("activeClientBar");
  if(!bar) return;
  bar.addEventListener("click", function(e){
    var b = e.target.closest("button[data-ac-act]");
    if(!b || !window._activeClientCtx) return;
    var act = b.getAttribute("data-ac-act");
    var c = window._activeClientCtx;
    if(act === "clear"){
      window.setActiveClientContext(null);
      return;
    }
    if(act === "email" && typeof window.loadIntoEmailGen === "function"){
      var stp = (c.cadenceStep && c.cadenceStep !== "done") ? c.cadenceStep : "first";
      window.loadIntoEmailGen(c.country, guessLang(c.country), c.product || "", c.company, c.email || "", { emType: stp, contact: c.contact || "" });
    } else if(act === "dd" && typeof window.loadIntoDd === "function"){
      window.loadIntoDd(c.country, c.company, c.website || "", c.email || "");
    } else if(act === "quote" && typeof window.loadIntoCalc === "function"){
      window.loadIntoCalc(c.country, c.product || "", c.id || "");
    } else if(act === "detail"){
      navigateTo("client-list");
      if(c.id && typeof window.openClientDetail === "function") window.openClientDetail(c.id, "info");
    }
  });
})();

document.addEventListener("click", function(e){
  var wsBtn = e.target.closest("[data-ws]");
  if(wsBtn){
    var ws = wsBtn.getAttribute("data-ws");
    if(WORKSPACE_NAV[ws]) navigateTo(WORKSPACE_NAV[ws].defaultTool);
    return;
  }
  var stBtn = e.target.closest("[data-nav-tool]");
  if(stBtn){
    navigateTo(stBtn.getAttribute("data-nav-tool"));
    return;
  }
  var inBtn = e.target.closest("[data-inner-tab]");
  if(inBtn){
    navigateTo(currentToolId, {innerId: inBtn.getAttribute("data-inner-tab")});
    return;
  }
  var hj = e.target.closest("[data-home-jump]");
  if(hj){
    navigateTo(hj.getAttribute("data-home-jump"));
    return;
  }
});
document.getElementById("brandHome").addEventListener("click", function(){ navigateTo("home-workspace"); });
var btnJumpCmp = document.getElementById("btnJumpCompare");
if(btnJumpCmp) btnJumpCmp.addEventListener("click", function(){ navigateTo("compare-panel"); });

var hSoc = document.getElementById("homeBtnSocial");
if(hSoc) hSoc.addEventListener("click", function(){ navigateTo("social-inbox-page"); });
var hAdd = document.getElementById("homeBtnAddClient");
if(hAdd) hAdd.addEventListener("click", function(){
  navigateTo("client-list");
  var cstAdd = (window.FG_CLOUD && typeof window.FG_CLOUD.getState === "function") ? window.FG_CLOUD.getState() : null;
  if(cstAdd && cstAdd.loggedIn && !cstAdd.requireTotpSetup){
    var cBox = document.getElementById("cloudAddCompBox");
    var cInp = document.getElementById("cloudNewCompName");
    if(cBox) cBox.hidden = false;
    if(cInp) setTimeout(function(){ cInp.focus(); }, 60);
  } else {
    var box = document.getElementById("crmAddBox"); if(box) box.hidden = false;
    var inp = document.getElementById("crmNewComp"); if(inp) setTimeout(function(){ inp.focus(); }, 60);
  }
});
var hFind = document.getElementById("homeBtnFind");
if(hFind) hFind.addEventListener("click", function(){ navigateTo("map-scraper"); });
var hQuote = document.getElementById("homeBtnQuote");
if(hQuote) hQuote.addEventListener("click", function(){ navigateTo("quote-calc"); });
var hIntel = document.getElementById("homeBtnIntelWarehouse");
if(hIntel) hIntel.addEventListener("click", function(){
  if(window.FG_INTEL_UI && typeof window.FG_INTEL_UI.open === "function") window.FG_INTEL_UI.open("items");
});
var mobIntel = document.getElementById("btnMobileIntelWarehouse");
if(mobIntel) mobIntel.addEventListener("click", function(){
  if(window.FG_INTEL_UI && typeof window.FG_INTEL_UI.open === "function") window.FG_INTEL_UI.open("items");
});
var mobV3 = document.getElementById("btnMobileV3Hub");
if(mobV3) mobV3.addEventListener("click", function(){
  if(window.FG_V3_UI && typeof window.FG_V3_UI.openHub === "function") window.FG_V3_UI.openHub("todos");
});

var homeWorkCb = document.getElementById("homeOnlyWorkingCb");
if(homeWorkCb) homeWorkCb.addEventListener("change", function(){ renderHomeWorkspace(); });

/* 商机标题清洗、世行招标采购类型拆解与重新挂网识别 */
function radarCleanText(t){ return String(t||"").replace(/,(\s*,)+/g, ",").replace(/\s{2,}/g, " ").trim(); }
function radarTitle(x, opts){
  opts = opts || {};
  var t = radarCleanText(x.titleCn || x.title);
  if(opts.dropSev && x.severityLabel && t.indexOf(x.severityLabel) === 0) t = t.slice(x.severityLabel.length).trim();
  if(opts.dropCountry) t = t.replace(/^【[^】]{1,24}】\s*/, "");
  return t || radarCleanText(x.title);
}
var RADAR_NOTICE_CN = {
  "Invitation for Bids": "公开招标",
  "Invitation for Prequalification": "资格预审",
  "General Procurement Notice": "采购总公告",
  "Contract Award": "已授标·找总包"
};
function radarAwardAgeDays(x){
  var rawDt = String((x && (x.awardDate || x.date)) || "").slice(0, 10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(rawDt)) return null;
  var todayCn = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  var diff = Math.round((Date.parse(todayCn) - Date.parse(rawDt)) / 86400000);
  return isNaN(diff) ? null : diff;
}
function radarKindLabel(x){
  if(x && x.cat === "award"){
    var ageD = radarAwardAgeDays(x);
    return (ageD != null && ageD > 14) ? "📋 近期已授标总包" : "🏆 刚中标总包商";
  }
  if(x && x.cat === "loan") return RADAR_NOTICE_CN[x.noticeType] || "世行招标";
  return (x && (x.severityLabel || x.catLabel)) || "";
}
function radarSanctionBadge(x){
  var c = x && x.country;
  var cp = c && typeof COMP !== "undefined" ? COMP[c] : null;
  if(!cp) return "";
  if(cp.cls === "comp-red"){
    return '<span class="comp-tag comp-red" style="margin-left:0" title="'+esc(cp.why||"")+'">'+esc(cp.label)+'</span>';
  }
  return "";
}
function radarDaysLeft(x){
  if(!x || !x.deadline) return null;
  var todayCn = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  var diff = Math.round((Date.parse(x.deadline.slice(0, 10)) - Date.parse(todayCn)) / 86400000);
  return isNaN(diff) ? null : diff;
}
function radarRepostedTag(x){
  if(!x || !x.reposted) return "";
  var orig = x.origNoticeDate ? ("（正文原日期 " + esc(x.origNoticeDate) + "）") : "";
  return '<span class="comp-tag comp-yellow" style="margin-left:0" title="该公告正文原始日期早于挂网日期 1 年以上'+orig+'，属旧项目重新挂网或变更公告，跟进前请先核实项目进展">重新挂网·先核实</span>';
}
function radarAngle(x){
  if(!x) return "";
  if(x.cat === "award"){
    var prodAw = x.productsCn ? ("（" + x.productsCn + "）") : "";
    var ctr = x.contractor || x.entity || "中标总包商";
    return "现成买家：该承包商「" + ctr + "」刚拿下工程/供货合同，正在组建二级采购清单，直接联系其采购部或项目经理报价" + prodAw;
  }
  if(x.cat === "loan"){
    var prod = x.productsCn ? ("（" + x.productsCn + "）") : "";
    if(x.procGroup === "CW") return "土建工程总包招标，工厂一般不能直接投标：跟踪投标或中标的承包商，争取分包供货" + prod;
    if(x.noticeType === "Contract Award") return "已授标公告：核查中标总包商，联系其采购部门争取二级设备/材料供货" + prod;
    if(x.noticeType === "General Procurement Notice") return "项目采购计划公告，正式招标尚未开始：先联系业主或当地代理，提前进入供应商短名单" + prod;
    if(x.noticeType === "Invitation for Prequalification") return "资格预审阶段：先下载预审文件核对业绩与保函门槛，评估直投或联合当地承包商参与" + prod;
    if(x.procGroup === "GO") return "货物直采招标，可直接投标：先下载招标文件，核对资格要求、交货期与投标保函" + prod;
    return "先下载招标文件看资格要求，再决定直接投标，还是经当地代理或承包商配套供货" + prod;
  }
  return String(x.angleCn || "").replace(/！+/g, "，").replace(/实盘/g, "").replace(/[，,]\s*$/, "").trim();
}
function sortRadarForAction(items){
  var todayCn = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  var out = (items || []).filter(function(x){
    if(x && x.cat === "loan" && x.deadline && x.deadline.slice(0,10) < todayCn) return false;
    return !!x;
  });
  var catRank = { award: 0, design: 1, loan: 2, news: 3, weather: 4 };
  out.forEach(function(x){ x._daysLeft = radarDaysLeft(x); });
  out.sort(function(a, b){
    var ra = catRank[a.cat] != null ? catRank[a.cat] : 3;
    var rb = catRank[b.cat] != null ? catRank[b.cat] : 3;
    if(ra !== rb) return ra - rb;
    if((a.cat === "award" && b.cat === "award") || (a.cat === "design" && b.cat === "design")){
      return String(b.awardDate || b.date || "").localeCompare(String(a.awardDate || a.date || ""));
    }
    if(a.cat === "loan" && b.cat === "loan"){
      var da = a._daysLeft == null ? 9999 : a._daysLeft;
      var db = b._daysLeft == null ? 9999 : b._daysLeft;
      if(da !== db) return da - db;
    }
    return 0;
  });
  return out;
}

function renderHomeWorkspace(){
  var kToday = document.getElementById("homeKpiToday");
  if(!kToday) return;

  var cloudBanner = document.getElementById("homeCloudPoolBanner");
  if(cloudBanner && window.FG_CLOUD){
    var cst = window.FG_CLOUD.getState();
    if(cst.loggedIn && !cst.requireTotpSetup && window.FG_CLOUD_UI){
      var cTot = Number(window.FG_CLOUD_UI.getCachedCloudTotal ? window.FG_CLOUD_UI.getCachedCloudTotal() : 0);
      var cArr = window.FG_CLOUD_UI.getCachedCloudCompanies ? window.FG_CLOUD_UI.getCachedCloudCompanies() : [];
      var cActive = cArr.filter(function(x){ return x && x.derived_contact_status !== "stopped"; }).length;
      cloudBanner.hidden = false;
      cloudBanner.innerHTML = '☁️ <b>已同步团队客户库：</b>当前共 <b>' + cTot + '</b> 家团队客户'
        + (cArr.length ? ('（近期活跃可开发 ' + cActive + ' 家）') : '')
        + ' · 登录成员：<b>' + esc(cst.employee ? cst.employee.display_name : "") + '</b>'
        + ' <button type="button" class="pill" id="btnHomeJumpCloudPool" style="min-height:26px;padding:2px 10px;font-size:12px;margin-left:6px">查看全部客户 →</button>';
      var jBtn = document.getElementById("btnHomeJumpCloudPool");
      if(jBtn) jBtn.addEventListener("click", function(){ navigateTo("client-list"); });
    } else {
      cloudBanner.hidden = true;
    }
  }

  var alertBar = document.getElementById("homeTradeAlertBar");
  if(alertBar && window.FG_CORE && typeof window.FG_CORE.getUpcomingGlobalTradeAlerts === "function"){
    var al = window.FG_CORE.getUpcomingGlobalTradeAlerts(localDateStr(), 60);
    var partsAl = [];
    if(al.activeOrSoon && al.activeOrSoon.length){
      partsAl.push('<div><b style="color:var(--danger)">🛑 近期停工/防骚扰窗口：</b>' + al.activeOrSoon.map(function(x){
        return '<b>' + esc(x.nameCn) + '</b>（' + esc(x.regionCn) + ' · ' + (x.daysAway === 0 ? '正在休假中' : (x.daysAway + '天后开始')) + '）';
      }).join("； ") + '</div>');
    }
    if(al.preStocking && al.preStocking.length){
      partsAl.push('<div><b style="color:var(--brown)">🔥 未来 60 天锁单备货催单点：</b>' + al.preStocking.slice(0, 3).map(function(x){
        return '<b>' + esc(x.nameCn) + '</b>（距今 <b>' + x.daysAway + '</b> 天 · ' + esc(x.regionCn) + '）';
      }).join(" ｜ ") + '</div>');
    }
    if(partsAl.length){
      alertBar.hidden = false;
      alertBar.innerHTML = partsAl.join("");
    } else {
      alertBar.hidden = true;
    }
  }

  var nToday = 0, nOver = 0, nInc = 0;
  var dueItems = [];
  var cloudDueItems = [];
  var cstHome = (window.FG_CLOUD && typeof window.FG_CLOUD.getState === "function") ? window.FG_CLOUD.getState() : null;
  var isCloudReady = Boolean(cstHome && cstHome.loggedIn && !cstHome.requireTotpSetup && window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.getCachedCloudCompanies === "function");
  var myEmpId = (cstHome && cstHome.employee && cstHome.employee.id) ? cstHome.employee.id : "";
  var incLblEl = document.getElementById("homeKpiIncompleteLbl");
  var incSubEl = document.getElementById("homeKpiIncompleteSub");
  var onlyWorking = !!((document.getElementById("homeOnlyWorkingCb") || {}).checked);
  var _timingCache = Object.create(null);
  var hasEvalTiming = !!(window.FG_CORE && typeof window.FG_CORE.evaluateCountryContactTiming === "function");

  if(isCloudReady){
    var cComps = window.FG_CLOUD_UI.getCachedCloudCompanies() || [];
    var cCounts = (typeof window.FG_CLOUD_UI.getCachedBucketCounts === "function") ? window.FG_CLOUD_UI.getCachedBucketCounts() : null;
    var todayHomeYmd = localDateStr();
    cComps.forEach(function(c){
      if(!c || c.derived_contact_status === "stopped" || c.opt_out_status !== "none" || c.compliance_status === "blocked") return;
      var pmC = c.pool_meta || {};
      if(pmC.peer_class === "direct_peer") return;
      var lockByMe = Boolean(c.active_lock && c.active_lock.employee_id === myEmpId);
      var lockByOther = Boolean(c.active_lock && c.active_lock.employee_id !== myEmpId);
      if(lockByOther) return;
      var nd = String(c.next_follow_date || "").trim();
      var infoC = nd ? followDueInfo(nd) : (lockByMe ? { prio: 1, cls: "mx-ok", label: "🔒 已领取·24h待联系" } : null);
      if(!infoC) return;
      if(infoC.prio === 1){ nToday++; cloudDueItems.push({ comp: c, info: infoC }); }
      else if(infoC.prio === 0){ nOver++; cloudDueItems.push({ comp: c, info: infoC }); }
    });
    nInc = cCounts && cCounts.pool != null
      ? Number(cCounts.pool || 0)
      : cComps.filter(function(c){
          if(!c || c.derived_contact_status === "stopped" || c.opt_out_status !== "none") return false;
          var pm2 = c.pool_meta || {};
          if(pm2.peer_class === "direct_peer") return false;
          return c.derived_contact_status === "uncontacted" || c.pool_stage === "verified_pool" || c.pool_stage === "raw_pending";
        }).length;
    if(incLblEl) incLblEl.textContent = "待联系新客户";
    if(incSubEl) incSubEl.textContent = "团队池待领取/待首封联系";
  } else {
    if(incLblEl) incLblEl.textContent = "待完善资料";
    if(incSubEl) incSubEl.textContent = "缺邮箱/电话或未设跟进日";
    crmLeads.forEach(function(l){
      var info = followDueInfo(l && l.nextDate);
      if(info.prio === 1){ nToday++; dueItems.push({lead:l, info:info}); }
      else if(info.prio === 0){ nOver++; dueItems.push({lead:l, info:info}); }
      if(!l.email && !l.phone || !l.nextDate) nInc++;
    });
  }
  kToday.textContent = String(nToday);
  document.getElementById("homeKpiOverdue").textContent = String(nOver);
  document.getElementById("homeKpiIncomplete").textContent = String(nInc);

  var rawItems = (window._liveRadarItems && Array.isArray(window._liveRadarItems)) ? window._liveRadarItems : ((window.RADAR_FEED_INLINE && window.RADAR_FEED_INLINE.items) || []);
  var feedItems = sortRadarForAction(rawItems);
  var awards = feedItems.filter(function(x){ return x.cat === "award"; });
  var openLoans = feedItems.filter(function(x){ return x.cat === "loan"; });
  var radarState = window._radarLoadState || (feedItems.length ? "ok" : "loading");
  var kRadarEl = document.getElementById("homeKpiRadar");
  var nearest = openLoans.filter(function(x){ return x._daysLeft != null && x._daysLeft >= 0; })[0];
  var kSub = document.getElementById("homeKpiRadarSub");
  if(radarState === "loading" && !feedItems.length){
    if(kRadarEl) kRadarEl.innerHTML = "<em>…</em>";
    if(kSub) kSub.textContent = "正在加载实时商机…";
  } else if(radarState === "error" && !feedItems.length){
    if(kRadarEl) kRadarEl.innerHTML = "<em>—</em>";
    if(kSub) kSub.textContent = "⚠️ 商机接口异常，点此进入重试";
  } else if(radarState === "cached_warn"){
    if(kRadarEl) kRadarEl.innerHTML = "<em>" + feedItems.length + "</em>";
    if(kSub) kSub.textContent = "⚠️ 最新拉取异常（沿用缓存 " + feedItems.length + " 条）";
  } else if(radarState === "empty" || !feedItems.length){
    if(kRadarEl) kRadarEl.innerHTML = "<em>0</em>";
    if(kSub) kSub.textContent = "暂无有效商机（0 条）";
  } else {
    if(kRadarEl) kRadarEl.innerHTML = "<em>" + feedItems.length + "</em>";
    if(kSub){
      kSub.textContent = (awards.length || openLoans.length)
        ? ((awards.length ? ("刚中标总包 " + awards.length + " 家 · ") : "") + "在投招标 " + openLoans.length + " 条" + (nearest ? (" · 最近截标 " + nearest.deadline.slice(5,10)) : ""))
        : "全球中标总包 · 招标 · 建厂融资";
    }
  }

  function getTiming(ck){
    ck = ck || "";
    if(!_timingCache[ck]){
      _timingCache[ck] = hasEvalTiming ? window.FG_CORE.evaluateCountryContactTiming(ck) : { level: "green", dot: "🟢", localTimeStr: "" };
    }
    return _timingCache[ck];
  }

  var dueBox = document.getElementById("homeDueList");
  if(dueBox){
    if(isCloudReady){
      cloudDueItems.forEach(function(x){ x.timing = getTiming(x.comp && x.comp.country_en); });
      var filteredCloudDue = onlyWorking ? cloudDueItems.filter(function(x){ return x.timing.level !== "red"; }) : cloudDueItems;
      filteredCloudDue.sort(function(a, b){
        if(onlyWorking && a.timing.level !== b.timing.level) return a.timing.level === "green" ? -1 : 1;
        if(a.info.prio !== b.info.prio) return a.info.prio - b.info.prio;
        return String(a.comp.next_follow_date || "").localeCompare(String(b.comp.next_follow_date || ""));
      });
      if(!filteredCloudDue.length){
        dueBox.innerHTML = cloudDueItems.length && onlyWorking
          ? '<p style="color:var(--muted);margin:6px 0">今日待跟进的 ' + cloudDueItems.length + ' 家团队客户当前处于当地深夜或休假时段，可取消「🟢 仅看当地上班中」提前查看。</p>'
          : '<div class="home-empty"><div class="home-empty-ico" aria-hidden="true">✅</div><b>今天团队待办已清零</b><span>可直接在下方「待联系新客户池」领取新客户联系（点击即锁 24 小时防同事撞单）。</span></div>';
      } else {
        dueBox.innerHTML = filteredCloudDue.slice(0, 6).map(function(x){
          var c = x.comp;
          var ct = c.primary_contact || {};
          var tmTag = x.timing && x.timing.localTimeStr ? (' <span class="src-ok" title="'+esc(x.timing.actionAdvice||"")+'">'+x.timing.dot+' 当地 '+esc(x.timing.localTimeStr)+'</span>') : '';
          var lastEv = c.last_event_summary && c.last_event_summary.summary ? (' · ' + esc(String(c.last_event_summary.summary).slice(0, 36))) : '';
          var handlerName = (c.active_lock && c.active_lock.employee_name) || (c.last_event_summary && c.last_event_summary.employee_name) || "";
          return '<div class="due-item" style="flex-direction:column;align-items:stretch;gap:8px">'
            + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">'
            + '<div style="min-width:0;flex:1 1 200px"><b>'+esc(c.canonical_name)+'</b> <span class="'+x.info.cls+'" style="margin-left:4px">'+esc(x.info.label)+'</span>' + tmTag
            + '<div class="src-ok" style="margin-top:2px">'+esc(CN[c.country_en]||c.country_en||"")+' · '+esc(c.stage||"跟进中")+(handlerName?(' · 跟进人：'+esc(handlerName)):'')+(ct.email?(' · '+esc(ct.email)):'')+lastEv+'</div></div>'
            + '<div style="display:flex;gap:5px;flex-wrap:wrap">'
            + '<button type="button" class="pill primary" data-hc-triage="'+esc(c.id)+'" data-hc-act="contacted" style="min-height:28px;padding:2px 9px;font-size:12px">✅ 已联系 (+3天)</button>'
            + '<button type="button" class="pill good-btn" data-hc-triage="'+esc(c.id)+'" data-hc-act="interested" style="min-height:28px;padding:2px 9px;font-size:12px">🔥 有意向</button>'
            + '<button type="button" class="pill" data-hc-triage="'+esc(c.id)+'" data-hc-act="plan_b" style="min-height:28px;padding:2px 9px;font-size:12px">📌 90天后再跟</button>'
            + '<button type="button" class="pill" data-hc-open="'+esc(c.id)+'" style="min-height:28px;padding:2px 9px;font-size:12px">详情</button>'
            + '</div></div></div>';
        }).join("");
      }
    } else {
      dueItems.forEach(function(x){ x.timing = getTiming(x.lead && x.lead.country); });
      var filteredDue = onlyWorking ? dueItems.filter(function(x){ return x.timing.level !== "red"; }) : dueItems;
      filteredDue.sort(function(a,b){
        if(onlyWorking && a.timing.level !== b.timing.level) return a.timing.level === "green" ? -1 : 1;
        if(a.info.prio !== b.info.prio) return a.info.prio - b.info.prio;
        var da = (a.lead && a.lead.nextDate) || "", db = (b.lead && b.lead.nextDate) || "";
        return da === db ? 0 : (da < db ? -1 : 1);
      });
      if(!filteredDue.length){
        dueBox.innerHTML = dueItems.length && onlyWorking
          ? '<p style="color:var(--muted);margin:6px 0">今日待跟进的 ' + dueItems.length + ' 位客户当前均处于当地深夜或公休时段，可取消勾选「仅看当地上班中」提前准备定时邮件。</p>'
          : (crmLeads.length
            ? '<p style="color:var(--muted);margin:6px 0">今天暂无到期或逾期的跟进任务（当前本机共 '+crmLeads.length+' 位暂存客户）。</p>'
            : '<div class="home-empty"><div class="home-empty-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5h5"/></svg></div><b>请先登录团队账号，或点右上角新增客户</b><span>登录后将自动同步团队客户库待办；未登录时仅做本机暂存演示。</span><div class="home-empty-acts"><button class="pill" type="button" data-home-jump="map-scraper">地图找客</button><button class="pill" type="button" data-home-jump="csv-workbench">导入表格查邮箱</button></div></div>');
      } else {
        var defNext3 = localDateOffsetStr(3);
        dueBox.innerHTML = filteredDue.slice(0, 6).map(function(x){
          var l = x.lead;
          var lastTl = (Array.isArray(l.timeline) && l.timeline.length) ? l.timeline[0] : null;
          var summaryTxt = lastTl ? (lastTl.channel + "：" + lastTl.result) : (l.note || "");
          var cadTag = l.cadenceLabel ? (' <span class="meta-pill" style="padding:1px 7px;font-size:11px">'+esc(l.cadenceLabel)+'</span>') : '';
          var tmTag = x.timing && x.timing.localTimeStr ? (' <span class="src-ok" title="'+esc(x.timing.actionAdvice||"")+'">'+x.timing.dot+' 当地 '+esc(x.timing.localTimeStr)+'</span>') : '';
          return '<div class="due-item" style="flex-direction:column;align-items:stretch;gap:8px">'
            + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">'
            + '<div style="min-width:0;flex:1 1 200px"><b>'+esc(l.company)+'</b> <span class="'+x.info.cls+'" style="margin-left:4px">'+esc(x.info.label)+'</span>' + cadTag + tmTag
            + '<div class="src-ok" style="margin-top:2px">'+esc(CN[l.country]||l.country)+' · '+esc(l.stage||"跟进中")+(summaryTxt?(' · '+esc(summaryTxt.slice(0,42))):'')+'</div></div>'
            + '<div style="display:flex;gap:6px;flex-wrap:wrap">'
            + '<button type="button" class="pill primary" data-home-done="'+esc(l.id)+'" style="min-height:30px;padding:3px 9px;font-size:12px">✓ 已联系 (+3天)</button>'
            + '<button type="button" class="pill" data-home-snooze="'+esc(l.id)+'" style="min-height:30px;padding:3px 9px;font-size:12px">顺延 +7天</button>'
            + '<button type="button" class="pill" data-home-log="'+esc(l.id)+'" style="min-height:30px;padding:3px 9px;font-size:12px">记结果</button>'
            + '<button type="button" class="pill" data-home-client="'+esc(l.id)+'" style="min-height:30px;padding:3px 9px;font-size:12px">详情</button>'
            + '</div></div>'
            + '<div class="home-log-bar" data-home-log-box="'+esc(l.id)+'" hidden>'
            + '<select data-hl-ch aria-label="联系渠道"><option value="邮件">邮件</option><option value="WhatsApp">WhatsApp</option><option value="电话">电话</option><option value="会议/拜访">会议/拜访</option><option value="社媒">社媒</option></select>'
            + '<input type="text" data-hl-res placeholder="一句话记录本次联系结果（如：已发报价，客户周四反馈）">'
            + '<input type="date" data-hl-dt value="'+esc(defNext3)+'" aria-label="下次跟进日期">'
            + '<button type="button" class="pill primary" data-home-log-save="'+esc(l.id)+'" style="min-height:30px;padding:3px 10px;font-size:12px">保存</button>'
            + '</div>'
            + '</div>';
        }).join("");
      }
    }
  }

  var poolListEl = document.getElementById("homeNewLeadsPoolList");
  if(poolListEl){
    if(!isCloudReady){
      poolListEl.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:12px;border-radius:10px;background:var(--surface2);border:1px dashed var(--line)">'
        + '<div style="font-size:13px;color:var(--muted)"><b>登录团队成员账号后自动加载最新待联系客户：</b>从社媒评论、世行招标、全球线索库自动汇入的新买家会直接显示在这里；任一业务员点「领取并联系」后即<b>锁定 24 小时防同事撞单</b>，超 24 小时未反馈自动开放给其他人。</div>'
        + '<button type="button" class="pill primary" id="btnHomeGuestLogin" style="min-height:32px;padding:4px 12px;font-size:12.5px">🔓 立即登录团队账号</button>'
        + '</div>';
      var glBtn = document.getElementById("btnHomeGuestLogin");
      if(glBtn) glBtn.addEventListener("click", function(){ var ab = document.getElementById("btnCloudAuth"); if(ab) ab.click(); });
    } else {
      var allPool = (window.FG_CLOUD_UI.getCachedCloudCompanies() || []).filter(function(c){
        if(!c || c.derived_contact_status === "stopped" || c.opt_out_status !== "none" || c.compliance_status === "blocked") return false;
        var pm = c.pool_meta || {};
        if(pm.peer_class === "direct_peer") return false;
        var hasFeedback = Boolean(c.pool_stage === "active" && c.last_event_summary && c.last_event_summary.employee_name);
        if(hasFeedback) return false;
        return c.derived_contact_status === "uncontacted"
          || c.pool_stage === "verified_pool"
          || c.pool_stage === "raw_pending"
          || Boolean(c.active_lock);
      });
      var gradeRank = { S: 0, A: 1, B: 2, C: 3 };
      allPool.sort(function(a, b){
        var aMe = (a.active_lock && a.active_lock.employee_id === myEmpId) ? 0 : 1;
        var bMe = (b.active_lock && b.active_lock.employee_id === myEmpId) ? 0 : 1;
        if(aMe !== bMe) return aMe - bMe;
        var aOth = (a.active_lock && a.active_lock.employee_id !== myEmpId) ? 1 : 0;
        var bOth = (b.active_lock && b.active_lock.employee_id !== myEmpId) ? 1 : 0;
        if(aOth !== bOth) return aOth - bOth;
        var ga = gradeRank[(a.pool_meta && a.pool_meta.tier_grade) || "B"] != null ? gradeRank[(a.pool_meta && a.pool_meta.tier_grade) || "B"] : 2;
        var gb = gradeRank[(b.pool_meta && b.pool_meta.tier_grade) || "B"] != null ? gradeRank[(b.pool_meta && b.pool_meta.tier_grade) || "B"] : 2;
        if(ga !== gb) return ga - gb;
        return String(b.created_at || "").localeCompare(String(a.created_at || ""));
      });
      if(!allPool.length){
        poolListEl.innerHTML = '<div style="padding:12px;border-radius:10px;background:var(--surface2);color:var(--muted);font-size:13px">暂无待联系新客户。可点击右上角「⚡ 同步最新抓取客户」把社媒和全球线索库里的新买家导入这里。</div>';
      } else {
        poolListEl.innerHTML = allPool.slice(0, 10).map(function(c){
          var pm = c.pool_meta || {};
          var prof = c.dd_profile || {};
          var ct = c.primary_contact || {};
          var tier = pm.tier_grade || "B";
          var lockByMe = Boolean(c.active_lock && c.active_lock.employee_id === myEmpId);
          var lockByOther = Boolean(c.active_lock && c.active_lock.employee_id !== myEmpId);
          var timedOutReleased = Boolean(!c.active_lock && c.derived_contact_status === "uncontacted" && c.stage === "已建联");
          var tm = getTiming(c.country_en);
          var waRaw = String(ct.whatsapp || ct.phone_e164 || "").replace(/\D+/g, "");
          var emAddr = String(ct.email || "").trim();
          var lockBadge = "";
          if(lockByMe){
            var expStr = (window.FG_CLOUD_UI.fmtBjt ? window.FG_CLOUD_UI.fmtBjt(c.active_lock.expires_at, { timeOnly: true }) : "");
            lockBadge = '<span class="mx-ok" style="font-size:11.5px">🔒 我已领取·24h防撞单中' + (expStr ? ('（至 ' + esc(expStr) + '）') : '') + '</span>';
          } else if(lockByOther){
            var othExp = (window.FG_CLOUD_UI.fmtBjt ? window.FG_CLOUD_UI.fmtBjt(c.active_lock.expires_at, { timeOnly: true }) : "");
            lockBadge = '<span class="mx-warn" style="font-size:11.5px">🔒 同事 ' + esc(c.active_lock.employee_name || "") + ' 联系中' + (othExp ? ('（至 ' + esc(othExp) + '）') : '') + '</span>';
          } else if(timedOutReleased){
            lockBadge = '<span class="meta-pill" style="font-size:11px;color:var(--med);border-color:var(--med)">⏰ 超24小时未反馈·已开放</span>';
          } else {
            lockBadge = '<span class="meta-pill" style="font-size:11px">🆕 待联系</span>';
          }
          var actHtml = "";
          if(lockByOther){
            actHtml = '<button type="button" class="pill" disabled style="min-height:28px;padding:2px 9px;font-size:11.5px;opacity:.65">🔒 同事跟进中（暂勿重复联系）</button>';
          } else if(lockByMe){
            actHtml = '<button type="button" class="pill good-btn" data-hlp-act="contacted" data-hlp-id="'+esc(c.id)+'" style="min-height:28px;padding:2px 9px;font-size:11.5px">✅ 已联系</button>'
              + '<button type="button" class="pill primary" data-hlp-act="interested" data-hlp-id="'+esc(c.id)+'" style="min-height:28px;padding:2px 9px;font-size:11.5px">🔥 有意向</button>'
              + '<button type="button" class="pill" data-hlp-act="plan_b" data-hlp-id="'+esc(c.id)+'" style="min-height:28px;padding:2px 9px;font-size:11.5px">📌 90天后再跟</button>'
              + '<button type="button" class="pill danger" data-hlp-act="direct_peer" data-hlp-id="'+esc(c.id)+'" style="min-height:28px;padding:2px 9px;font-size:11.5px">🚫 是同行</button>'
              + '<button type="button" class="pill" data-hlp-act="release" data-hlp-id="'+esc(c.id)+'" style="min-height:28px;padding:2px 9px;font-size:11.5px">↩ 暂未联系(释放)</button>';
          } else {
            actHtml = '<button type="button" class="pill primary" data-hlp-claim="'+esc(c.id)+'" style="min-height:28px;padding:2px 10px;font-size:12px">📞 领取并联系（锁24h）</button>';
            if(waRaw.length >= 8){
              actHtml += '<button type="button" class="pill good-btn" data-hlp-wa="'+esc(waRaw)+'" data-hlp-id="'+esc(c.id)+'" style="min-height:28px;padding:2px 9px;font-size:11.5px">💬 发 WhatsApp</button>';
            }
            if(emAddr){
              actHtml += '<button type="button" class="pill" data-hlp-mail="'+esc(emAddr)+'" data-hlp-cname="'+esc(c.canonical_name)+'" data-hlp-id="'+esc(c.id)+'" style="min-height:28px;padding:2px 9px;font-size:11.5px">✉️ 发开发信</button>';
            }
          }
          actHtml += '<button type="button" class="pill" data-hc-open="'+esc(c.id)+'" style="min-height:28px;padding:2px 9px;font-size:11.5px">详情</button>';
          return '<div class="due-item" data-home-pool-id="'+esc(c.id)+'" style="flex-direction:column;align-items:stretch;gap:7px">'
            + '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap">'
            + '<div style="min-width:0;flex:1 1 240px">'
            + '  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">'
            + '    <b>'+esc(c.canonical_name)+'</b>'
            + '    <span class="meta-pill" style="padding:0 6px;font-size:11px;font-weight:800">'+esc(tier)+'级</span>'
            + '    <span class="meta-pill" style="padding:0 6px;font-size:11px">'+esc(CN[c.country_en]||c.country_en||"")+'</span>'
            + (tm && tm.localTimeStr ? ('<span class="src-ok">'+tm.dot+' 当地 '+esc(tm.localTimeStr)+'</span>') : '')
            + '  </div>'
            + '  <div class="src-ok" style="white-space:normal;margin-top:3px">'
            + (prof.products_zh ? ('主需：' + esc(prof.products_zh) + ' · ') : '')
            + (emAddr ? ('✉️ ' + esc(emAddr) + ' · ') : '')
            + (ct.phone_e164 ? ('📱 +' + esc(ct.phone_e164) + ' · ') : '')
            + esc(String(prof.summary_zh || c.note || "自动抓取新客户，点击领取后24小时内归属你联系").slice(0, 68))
            + '  </div>'
            + '</div>'
            + '<div>' + lockBadge + '</div>'
            + '</div>'
            + '<div class="pills" style="margin:0;gap:5px">' + actHtml + '</div>'
            + '</div>';
        }).join("");
      }
    }
  }

  var recBox = document.getElementById("homeRecentTools");
  if(recBox){
    var mergedChips = [];
    pinnedTools.forEach(function(id){ if(mergedChips.indexOf(id) < 0) mergedChips.push(id); });
    (recentTools.length ? recentTools : ["radar-live","map-scraper","quote-calc","email-gen"]).forEach(function(id){
      if(mergedChips.indexOf(id) < 0 && mergedChips.length < 8) mergedChips.push(id);
    });
    recBox.innerHTML = mergedChips.map(function(id){
      var m = TOOL_META[id];
      var star = pinnedTools.indexOf(id) >= 0 ? '★ ' : '';
      if(m) return '<button type="button" class="pill'+(star?' good-btn':'')+'" data-nav-tool="'+id+'" style="min-height:32px;padding:4px 12px;font-size:12.5px">'+star+esc(m.tool.label)+'</button>';
      if(id === "radar-weather") return '<button type="button" class="pill" data-home-jump="radar-weather" style="min-height:32px;padding:4px 12px;font-size:12.5px">突发刚需与备货日历</button>';
      return '';
    }).join("");
  }

  var hrGrid = document.getElementById("homeRadarGrid");
  if(hrGrid){
    if(!feedItems.length){
      hrGrid.innerHTML = '<div style="color:var(--muted);font-size:13px">' + (radarState === "loading" ? "正在加载实时商机…" : (radarState === "error" ? "商机接口拉取异常，请点击「查看全部」进入商机情报重试。" : "暂无有效商机缓存，点击「查看全部」进入商机情报刷新。")) + '</div>';
    } else {
      /* 黄金配比：2 条非制裁国近期中标总包商 + 1 条剩 ≥3 天的优质招标 + 1 条商业建厂/融资线索（全面制裁国与超 35 天旧单不进首页精选） */
      var todayHomeMs = Date.parse(localDateStr() + "T00:00:00Z");
      var nonRedFeed = feedItems.filter(function(x){
        var cp = x && x.country && COMP[x.country];
        return !(cp && cp.cls === "comp-red");
      });
      var freshNonRed = nonRedFeed.filter(function(x){
        var dt = String((x && (x.date || x.awardDate)) || "").slice(0, 10);
        if(!/^\d{4}-\d{2}-\d{2}$/.test(dt)) return true;
        var ageD = Math.round((todayHomeMs - Date.parse(dt + "T00:00:00Z")) / 86400000);
        return ageD <= 35;
      });
      var pickPool = freshNonRed.length >= 4 ? freshNonRed : nonRedFeed;
      var safeAwards = pickPool.filter(function(x){ return x.cat === "award"; });
      var actionableLoans = pickPool.filter(function(x){ return x.cat === "loan" && (x._daysLeft == null || x._daysLeft >= 3); });
      var news = pickPool.filter(function(x){ return x.cat === "news"; });
      var picked = [].concat(safeAwards.slice(0, 2), actionableLoans.slice(0, 1), news.slice(0, 1));
      if(picked.length < 4){
        pickPool.forEach(function(x){
          if(picked.length >= 4 || picked.indexOf(x) >= 0) return;
          if(x.cat === "loan" && x._daysLeft != null && x._daysLeft < 3) return;
          picked.push(x);
        });
      }
      hrGrid.innerHTML = picked.slice(0, 4).map(function(x){
        var cls = "radar-card" + ((x.cat==="loan" || x.cat==="award") ? " rc-loan" : ((x.severity==="Red"||x.severity==="Orange") ? " rc-red" : ""));
        var ageStr = window.FG_FRESH ? window.FG_FRESH.ageLabel(x) : "";
        var dtStr = (x.ongoing && x.startDate && x.lastSeenDate) ? ("起于 " + x.startDate + " · 持续至 " + x.lastSeenDate) : (ageStr ? (ageStr + " · " + (x.date||"")) : (x.date || ""));
        var kindHtml = (x.cat === "loan" || x.cat === "award") ? ('<span class="fta-tag" style="margin-left:0">'+esc(radarKindLabel(x))+'</span>') : '';
        var sancHtml = radarSanctionBadge(x);
        var dlHtml = window.FG_FRESH ? window.FG_FRESH.deadlineTag(x) : "";
        var repHtml = radarRepostedTag(x);
        var aiHtml = window.FG_FRESH ? window.FG_FRESH.aiTag(x) : "";
        var jumpTarget = x.cat === "weather" ? "radar-weather" : "radar-live";
        var jumpLbl = x.cat === "weather" ? "去突发与备货板处理" : "直达商机详情";
        var fmtPrice = x.contractPrice ? formatRadarPrice(x.contractPrice) : "";
        var buyerLine = (x.cat === "award" && x.contractor) ? ('<div class="rc-meta"><b>中标总包：</b>'+esc(x.contractor)+(fmtPrice?('（'+esc(fmtPrice)+'）'):'')+'</div>') : '';
        var btnAttr = (x.cat !== "weather" && x.id) ? ('data-home-radar-id="'+esc(x.id)+'"') : ('data-home-jump="'+jumpTarget+'"');
        return '<div class="'+cls+'">'
          + '<div class="radar-card-head"><span class="meta-pill" style="padding:1px 8px">'+esc(formatRadarCountryCn(x))+'</span>'+sancHtml+kindHtml+dlHtml+repHtml+aiHtml+'<span class="src-ok">'+esc(dtStr)+' · '+esc(x.source||"")+'</span></div>'
          + '<h3>'+esc(radarTitle(x, {dropSev:true, dropCountry:true}))+'</h3>'
          + buyerLine
          + '<div class="rc-meta">建议主推：'+esc(x.productsCn||"")+(x.contactEmail?(' · 有官方采购邮箱'):'')+'</div>'
          + '<div class="rc-acts">'
          + '<button type="button" class="pill" '+btnAttr+'>'+jumpLbl+'</button>'
          + '</div></div>';
      }).join("");
    }
  }

  var fnBox = document.getElementById("homeFunnelBody");
  if(fnBox && window.FG_CORE && typeof window.FG_CORE.computeWeeklyFunnel === "function"){
    var fn = window.FG_CORE.computeWeeklyFunnel(crmLeads, localDateStr());
    var stages = [
      { k: "在库活跃客户（存量）", v: fn.totalActive, sub: "有效档案总数（非同批次转化分母）" },
      { k: "近 7 天实际触达", v: fn.touched7d, sub: "仅计带有效时间且已发出的跟进（不含草稿）" },
      { k: "背景核查通过（存量）", v: fn.ddApproved, sub: "主体+制裁必查通过" },
      { k: "已出报价单（存量）", v: fn.quotedCount, sub: "已归档 V1/V2 报价" },
      { k: "样品 / 谈判 / 成交（存量）", v: fn.highIntentOrWon, sub: "高意向推进或赢单" }
    ];
    var extraLines = [];
    if(fn.unknownTouchTsCount > 0){
      extraLines.push('ℹ️ 另有 <b>' + fn.unknownTouchTsCount + '</b> 条历史跟进缺少时间戳，未计入近 7 天触达。');
    }
    if(fn.lostCount > 0){
      extraLines.push('📉 已归档流失 '+fn.lostCount+' 家 ｜ 主要原因：'
        + fn.topLossReasons.map(function(x){ return '<b>'+esc(x.reason)+'</b> ('+x.count+')'; }).join(' · '));
    }
    var lossLine = extraLines.length ? ('<div class="flag-note" style="margin:8px 0 0">' + extraLines.join(' ｜ ') + '</div>') : '';
    fnBox.innerHTML = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px">'
      + stages.map(function(s, idx){
          return '<div style="padding:10px 12px;border-radius:10px;background:var(--surface2);border:1px solid var(--line)">'
            + '<div style="font-size:11.5px;font-weight:700;color:var(--muted)">'+(idx+1)+'. '+esc(s.k)+'</div>'
            + '<div style="font-size:20px;font-weight:900;color:var(--brown);margin:2px 0">'+s.v+'</div>'
            + '<div class="src-ok" style="white-space:normal">'+esc(s.sub)+'</div>'
            + '</div>';
        }).join("")
      + '</div>' + lossLine;
  }
  var spBox = document.getElementById("homeSocialPreview");
  if(spBox && window.FG_AUTO_SOCIAL && typeof window.FG_AUTO_SOCIAL.renderHomePreview === "function"){
    window.FG_AUTO_SOCIAL.renderHomePreview(spBox);
  }
}
window.renderHomeWorkspace = renderHomeWorkspace;

(function wireHomeM1QuickWins(){
  var btnBrief = document.getElementById("btnCopyWeeklyBrief");
  if(btnBrief){
    btnBrief.addEventListener("click", function(){
      if(!window.FG_CORE || typeof window.FG_CORE.buildPersonalWeeklyBrief !== "function") return;
      var brief = window.FG_CORE.buildPersonalWeeklyBrief(crmLeads, localDateStr());
      window._lastWeeklyBriefText = brief.text;
      if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(brief.text)
          .then(function(){ showToast("已复制本周个人跟进简报（可直接粘贴发群）"); })
          .catch(function(){ showToast("已生成本周个人简报（当前浏览器限制自动剪贴板写入）"); });
      } else {
        showToast("已生成本周个人跟进简报");
      }
    });
  }
  var hrGrid = document.getElementById("homeRadarGrid");
  if(hrGrid){
    hrGrid.addEventListener("click", function(e){
      var bRid = e.target.closest("button[data-home-radar-id]");
      if(!bRid) return;
      var rid = bRid.getAttribute("data-home-radar-id");
      if(rid && typeof window.openRadarDeepLink === "function"){
        window.openRadarDeepLink(rid);
      } else {
        navigateTo("radar-live");
      }
    });
  }
})();

(function initGlobalProdProfile(){
  var sel = document.getElementById("globalProdProfile");
  var hint = document.getElementById("globalProdProfileHint");
  if(!sel || !window.FG_CORE || typeof window.FG_CORE.getProductProfile !== "function") return;
  function applyProfile(key, isManual){
    var p = window.FG_CORE.getProductProfile(key);
    sel.value = p.key;
    try { localStorage.setItem("friesgo_prod_profile_v1", p.key); } catch(_){}
    if(hint){
      hint.textContent = p.key === "all"
        ? "切换后自动同步搜客词、地图找客、查邮箱、开发信与报价默认品名"
        : ("已同步主推词：「" + p.emailProd + "」");
    }
    if(!isManual && p.key === "all") return;
    var lfPre = document.getElementById("lfPreset");
    var lfCus = document.getElementById("lfCustom");
    if(lfPre && p.lfPreset){ lfPre.value = p.lfPreset; }
    if(lfCus){
      lfCus.value = p.lfCustom || "";
      lfCus.dispatchEvent(new Event("input", { bubbles: true }));
    }
    var msKw = document.getElementById("msKeyword");
    if(msKw && p.mapKw) msKw.value = p.mapKw;
    var csvWa = document.getElementById("csvWaProd");
    if(csvWa && p.csvWaProd){
      csvWa.value = p.csvWaProd;
      csvWa.dispatchEvent(new Event("input", { bubbles: true }));
    }
    var emPr = document.getElementById("emProduct");
    if(emPr && p.emailProd){
      emPr.value = p.emailProd;
      emPr.dispatchEvent(new Event("input", { bubbles: true }));
    }
    var qcPr = document.getElementById("qcProdName");
    var keptCustomProd = false;
    if(qcPr && p.quoteProd){
      if(window._qcProdUserEdited && (qcPr.value || "").trim()){
        keptCustomProd = true;
      } else {
        qcPr.value = p.quoteProd;
        qcPr.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    if(isManual) showToast("已切换主推品类档位：「" + p.labelCn + "」" + (keptCustomProd ? "（已保留您手动编辑的报价品名）" : ""));
    try { window.dispatchEvent(new CustomEvent("fg:profile-changed", { detail: { key: p.key || "all" } })); } catch(_ev){}
  }
  window.applyGlobalProductProfile = applyProfile;
  var qcProdTrackEl = document.getElementById("qcProdName");
  if(qcProdTrackEl){
    qcProdTrackEl.addEventListener("input", function(ev){
      if(ev && ev.isTrusted) window._qcProdUserEdited = true;
    });
  }
  sel.addEventListener("change", function(){ applyProfile(sel.value, true); });
  var savedKey = "all";
  try { savedKey = localStorage.getItem("friesgo_prod_profile_v1") || "all"; } catch(_){}
  if(savedKey && savedKey !== "all"){
    setTimeout(function(){ applyProfile(savedKey, false); }, 0);
  }
})();

var homeDueWrap = document.getElementById("homeDueList");
if(homeDueWrap){
  homeDueWrap.addEventListener("click", function(e){
    var bHcTri = e.target.closest("button[data-hc-triage]");
    if(bHcTri && window.FG_CLOUD_UI){
      var hcId = bHcTri.getAttribute("data-hc-triage");
      var hcAct = bHcTri.getAttribute("data-hc-act");
      bHcTri.disabled = true;
      window.FG_CLOUD_UI.triageFromHome(hcId, hcAct).then(function(r){
        bHcTri.disabled = false;
        if(!r || !r.ok){
          showToast((r && r.data && r.data.error) || "更新失败，请刷新重试");
          return;
        }
        var okMsg = hcAct === "interested" ? "已标记为🔥有意向" : (hcAct === "plan_b" ? "已转为90天后提醒，24h锁已释放" : "已记录今日已联系（下次跟进顺延3天）");
        showToast("✅ " + okMsg);
      });
      return;
    }
    var bHcOpen = e.target.closest("button[data-hc-open]");
    if(bHcOpen && window.FG_CLOUD_UI){
      var openId = bHcOpen.getAttribute("data-hc-open");
      navigateTo("client-list");
      window.FG_CLOUD_UI.openCloudCompanyDetail(openId);
      return;
    }
    var bDone = e.target.closest("button[data-home-done]");
    if(bDone){
      var l1 = findLeadById(bDone.getAttribute("data-home-done"));
      if(!l1) return;
      var next3 = (window.FG_CORE && typeof window.FG_CORE.computeDefaultNextFollowDate === "function")
        ? window.FG_CORE.computeDefaultNextFollowDate(localDateStr(), 3, l1.country)
        : localDateOffsetStr(3);
      l1.nextDate = next3;
      appendTimelineEntry(l1, {channel:"快捷打卡", result:"已联系跟进，安排下次跟进", nextDate:next3});
      saveLeadsLocal(); renderTools(); render();
      showToast("已记录联系「" + l1.company + "」，下次提醒：" + next3 + "（已自动避开目的国周末与停工大假）");
      return;
    }
    var bSnz = e.target.closest("button[data-home-snooze]");
    if(bSnz){
      var l2 = findLeadById(bSnz.getAttribute("data-home-snooze"));
      if(!l2) return;
      var next7 = (window.FG_CORE && typeof window.FG_CORE.computeDefaultNextFollowDate === "function")
        ? window.FG_CORE.computeDefaultNextFollowDate(localDateStr(), 7, l2.country)
        : localDateOffsetStr(7);
      l2.nextDate = next7;
      appendTimelineEntry(l2, {channel:"延期", result:"待办顺延 7 天", nextDate:next7});
      saveLeadsLocal(); renderTools(); render();
      showToast("已将「" + l2.company + "」顺延至 " + next7);
      return;
    }
    var bLog = e.target.closest("button[data-home-log]");
    if(bLog){
      var lid = bLog.getAttribute("data-home-log");
      var box = homeDueWrap.querySelector('[data-home-log-box="'+lid+'"]');
      if(box){
        box.hidden = !box.hidden;
        if(!box.hidden){ var inp = box.querySelector("[data-hl-res]"); if(inp) inp.focus(); }
      }
      return;
    }
    var bSave = e.target.closest("button[data-home-log-save]");
    if(bSave){
      var lid2 = bSave.getAttribute("data-home-log-save");
      var l3 = findLeadById(lid2);
      var box2 = homeDueWrap.querySelector('[data-home-log-box="'+lid2+'"]');
      if(!l3 || !box2) return;
      var ch = (box2.querySelector("[data-hl-ch]") || {}).value || "跟进";
      var res = ((box2.querySelector("[data-hl-res]") || {}).value || "").trim();
      var dt = ((box2.querySelector("[data-hl-dt]") || {}).value || "").trim();
      if(!res){ showToast("请先填写本次联系结果"); var i2 = box2.querySelector("[data-hl-res]"); if(i2) i2.focus(); return; }
      if(dt) l3.nextDate = dt;
      appendTimelineEntry(l3, {channel:ch, result:res, nextDate:dt});
      saveLeadsLocal(); renderTools(); render();
      showToast("已记录「" + l3.company + "」跟进结果" + (dt ? ("，下次：" + dt) : ""));
      return;
    }
    var b = e.target.closest("button[data-home-client]");
    if(!b) return;
    var cid = b.getAttribute("data-home-client");
    navigateTo("client-list");
    if(typeof window.openClientDetail === "function") window.openClientDetail(cid);
  });
}

(function wireHomeNewLeadsPool(){
  var poolWrap = document.getElementById("homeNewLeadsPoolList");
  if(poolWrap){
    poolWrap.addEventListener("click", function(e){
      var openBtn = e.target.closest("button[data-hc-open]");
      if(openBtn && window.FG_CLOUD_UI){
        navigateTo("client-list");
        window.FG_CLOUD_UI.openCloudCompanyDetail(openBtn.getAttribute("data-hc-open"));
        return;
      }
      var claimBtn = e.target.closest("button[data-hlp-claim]");
      if(claimBtn && window.FG_CLOUD_UI){
        claimBtn.disabled = true;
        window.FG_CLOUD_UI.triageFromHome(claimBtn.getAttribute("data-hlp-claim"), "claim", { channel: "home_pool" }).then(function(r){
          claimBtn.disabled = false;
          if(!r || !r.ok){
            showToast((r && r.data && r.data.error) || "该客户可能已被同事抢先领取");
            window.FG_CLOUD_UI.fetchCloudCompaniesForBinding(true);
            return;
          }
          showToast("✅ 已领取并锁定 24 小时，联系后请回来点「已联系 / 有意向」");
        });
        return;
      }
      var waBtn = e.target.closest("button[data-hlp-wa]");
      if(waBtn && window.FG_CLOUD_UI){
        var waNum = waBtn.getAttribute("data-hlp-wa");
        var waCid = waBtn.getAttribute("data-hlp-id");
        waBtn.disabled = true;
        window.FG_CLOUD_UI.triageFromHome(waCid, "claim", { channel: "whatsapp" }).then(function(r){
          waBtn.disabled = false;
          if(!r || !r.ok){
            showToast((r && r.data && r.data.error) || "该客户已被同事领取");
            window.FG_CLOUD_UI.fetchCloudCompaniesForBinding(true);
            return;
          }
          showToast("✅ 已锁定 24 小时，正在打开 WhatsApp…");
          if(waNum) window.open("https://wa.me/" + encodeURIComponent(waNum), "_blank", "noopener,noreferrer");
        });
        return;
      }
      var mailBtn = e.target.closest("button[data-hlp-mail]");
      if(mailBtn && window.FG_CLOUD_UI){
        var mTo = mailBtn.getAttribute("data-hlp-mail");
        var mCname = mailBtn.getAttribute("data-hlp-cname") || "";
        var mCid = mailBtn.getAttribute("data-hlp-id");
        mailBtn.disabled = true;
        window.FG_CLOUD_UI.triageFromHome(mCid, "claim", { channel: "email" }).then(function(r){
          mailBtn.disabled = false;
          if(!r || !r.ok){
            showToast((r && r.data && r.data.error) || "该客户已被同事领取");
            window.FG_CLOUD_UI.fetchCloudCompaniesForBinding(true);
            return;
          }
          showToast("✅ 已锁定 24 小时，请点详情或进入「写开发信」发送");
          if(window.FG_PLAYBOOKS_V6 && typeof window.FG_PLAYBOOKS_V6.buildChromeWebmailUrl === "function"){
            var u = window.FG_PLAYBOOKS_V6.buildChromeWebmailUrl(null, { to: mTo, subject: "Supply Inquiry - " + mCname });
            if(u) window.open(u, "_blank", "noopener,noreferrer");
          }
        });
        return;
      }
      var actBtn = e.target.closest("button[data-hlp-act]");
      if(actBtn && window.FG_CLOUD_UI){
        var act = actBtn.getAttribute("data-hlp-act");
        var idA = actBtn.getAttribute("data-hlp-id");
        actBtn.disabled = true;
        window.FG_CLOUD_UI.triageFromHome(idA, act).then(function(r){
          actBtn.disabled = false;
          if(!r || !r.ok){
            showToast((r && r.data && r.data.error) || "反馈提交失败");
            return;
          }
          var labels = { contacted:"✅ 已标记为已联系（下次跟进+3天）", interested:"🔥 已标记为有意向", plan_b:"📌 已设90天后提醒并释放锁", direct_peer:"🚫 已标为同行并加入屏蔽库", release:"↩ 已释放回新客户池，其他同事可联系" };
          showToast(labels[act] || "✅ 已更新");
        });
      }
    });
  }
  var syncBtn = document.getElementById("btnHomeSyncNewLeads");
  if(syncBtn){
    syncBtn.addEventListener("click", function(){
      if(!window.FG_CLOUD || !window.FG_CLOUD.getState().loggedIn || !window.FG_CLOUD_UI){
        var ab = document.getElementById("btnCloudAuth");
        if(ab) ab.click();
        return;
      }
      var orig = syncBtn.textContent;
      syncBtn.disabled = true;
      syncBtn.textContent = "⏳ 正在同步…";
      window.FG_CLOUD_UI.syncSourcesFromHome().then(function(r){
        syncBtn.disabled = false;
        syncBtn.textContent = orig;
        if(!r || !r.ok){
          showToast((r && r.data && r.data.error) || "同步失败，请稍后再试");
          return;
        }
        showToast("✅ 已同步：新增线索库 " + (r.intelInserted || 0) + " 家 · 社媒 " + (r.socialInserted || 0) + " 家（共 " + (r.totalNow || 0) + " 家）");
      });
    });
  }
})();

(function(){
  var bt = document.getElementById("backTopBtn");
  if(!bt) return;
  function onScr(){ bt.classList.toggle("show", (window.scrollY || window.pageYOffset || 0) > 360); }
  window.addEventListener("scroll", onScr, {passive:true});
  bt.addEventListener("click", function(){ window.scrollTo({top:0, behavior:"smooth"}); });
  onScr();
})();

/* ===== Helpers ===== */
function indImpM(d){ var t = d && IND[d.country]; return (t && t.ind != null) ? t.ind * 1000 : null; }
function effImpM(d){
  if(!d) return null;
  if(state.scope === "ind") return indImpM(d); // Strict scope purity: never silently fall back to full HS84+85 d.imp
  return d.imp != null ? d.imp : null;
}
function supName(en){ if(en==="Other Asia, nes") return "其他亚洲（未另列）"; if(en==="China (self)") return "中国（自报）"; return CN[en]||en; }
function supText(c){ var s=SUP[c]; if(!s) return ""; return s.s.map(function(x,i){ return "第"+(i+1)+" "+supName(x[0])+" $"+x[1].toFixed(1)+"bn（"+x[2].toFixed(1)+"%）"; }).join(" · "); }
function compTag(c){ var t=COMP[c]; return t ? ' <span class="comp-tag '+t.cls+'" title="'+esc(t.why)+'">'+t.label+'</span>' : ""; }
function hasChinaFta(c){ var t=DETAILS[c]; return !!(t && t.hasFta); }
function fmt(v){ if(v==null) return "—"; if(v>=999.5) return "$"+(v/1000).toFixed(1)+"bn"; if(v>=100) return "$"+v.toFixed(0)+"m"; return "$"+v.toFixed(1)+"m"; }
function lineCodes(s){ var m = String(s||"").match(/MACH|ELEC|CABLE|VALVE|PUMP|FARM|STEEL/g); return m||[]; }
function esc(s){ return String(s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }

var COUNTRY_DIAL = {
  "Vietnam":"84","Indonesia":"62","Thailand":"66","Malaysia":"60","Philippines":"63","Singapore":"65",
  "Saudi Arabia":"966","United Arab Emirates":"971","Egypt":"20","Qatar":"974","Kuwait":"965","Oman":"968","Bahrain":"973","Iraq":"964","Jordan":"962","Algeria":"213","Morocco":"212","Tunisia":"216","Israel":"972",
  "Mexico":"52","Brazil":"55","Chile":"56","Peru":"51","Colombia":"57","Argentina":"54","Ecuador":"593","Panama":"507","Costa Rica":"506","Guatemala":"502","Dominican Republic":"1","Uruguay":"598","Paraguay":"595","Bolivia":"591",
  "Nigeria":"234","South Africa":"27","Kenya":"254","Ghana":"233","Tanzania":"255","Ethiopia":"251","Angola":"244","Senegal":"221","Cote d'Ivoire":"225","Cameroon":"237","Uganda":"256","Zambia":"260","Mozambique":"258",
  "India":"91","Pakistan":"92","Bangladesh":"880","Sri Lanka":"94","Nepal":"977",
  "Turkey (Türkiye)":"90","Germany":"49","United Kingdom":"44","France":"33","Italy":"39","Spain":"34","Netherlands":"31","Poland":"48","Belgium":"32","Czechia":"420","Austria":"43","Switzerland":"41","Sweden":"46","Romania":"40","Hungary":"36","Portugal":"351","Greece":"30","Norway":"47","Denmark":"45","Finland":"358","Ireland":"353","Serbia":"381","Ukraine":"380",
  "United States":"1","Canada":"1","Australia":"61","New Zealand":"64",
  "Japan":"81","South Korea":"82","China":"86","Hong Kong SAR":"852","Taiwan (Other Asia nes)":"886",
  "Kazakhstan":"7","Russia":"7","Uzbekistan":"998","Kyrgyz Republic":"996","Azerbaijan":"994","Georgia":"995","Mongolia":"976","Cambodia":"855","Myanmar":"95","Laos":"856"
};
if(window.FG_COUNTRY_ROUTER && window.FG_COUNTRY_ROUTER.COUNTRIES){
  Object.keys(window.FG_COUNTRY_ROUTER.COUNTRIES).forEach(function(k){
    var info = window.FG_COUNTRY_ROUTER.COUNTRIES[k];
    if(info && info.dial && !COUNTRY_DIAL[k]) COUNTRY_DIAL[k] = info.dial;
  });
}

var _countryEnCache = Object.create(null);
function resolveCountryEn(c){
  var s = String(c || "").trim();
  if(!s) return "";
  if(CN[s] || COUNTRY_DIAL[s]) return s;
  var low = s.toLowerCase();
  if(_countryEnCache[low]) return _countryEnCache[low];
  var keys = Object.keys(CN);
  for(var i=0; i<keys.length; i++){
    var en = keys[i];
    if(CN[en] === s || en.toLowerCase() === low){ _countryEnCache[low] = en; return en; }
  }
  var mapped = s;
  if(/viet\s*nam|越南/i.test(s)) mapped = "Vietnam";
  else if(/saudi|沙特/i.test(s)) mapped = "Saudi Arabia";
  else if(/uae|emirates|阿联酋/i.test(s)) mapped = "United Arab Emirates";
  else if(/turkey|türkiye|土耳其/i.test(s)) mapped = "Turkey (Türkiye)";
  else if(/usa|u\.s\.|united states|美国/i.test(s)) mapped = "United States";
  else if(/uk|united kingdom|英国/i.test(s)) mapped = "United Kingdom";
  else if(/korea|韩国/i.test(s)) mapped = "South Korea";
  _countryEnCache[low] = mapped;
  return mapped;
}

var COUNTRY_PHONE_LOCAL = {
  "Brazil":[10,11], "China":[11,11], "Mexico":[10,10], "India":[10,10],
  "Vietnam":[9,10], "Indonesia":[9,12], "Thailand":[9,9], "Malaysia":[9,10],
  "Philippines":[10,10], "Singapore":[8,8], "Saudi Arabia":[9,9], "United Arab Emirates":[9,9],
  "Egypt":[10,10], "Turkey (Türkiye)":[10,10], "Argentina":[10,11], "Chile":[9,9],
  "Colombia":[10,10], "Peru":[9,9], "Nigeria":[10,10], "South Africa":[9,9],
  "Kenya":[9,9], "United States":[10,10], "Canada":[10,10], "United Kingdom":[10,10],
  "Germany":[7,12], "France":[9,9], "Spain":[9,9], "Italy":[9,10], "Poland":[9,9],
  "Australia":[9,9], "Japan":[10,10], "South Korea":[9,10], "Russia":[10,10], "Kazakhstan":[10,10]
};

function analyzePhone(p, country){
  var raw = String(p || "").trim();
  if(!raw) return {raw:"", digits:"", ext:"", formatted:"", autoAddedCc:false, needsConfirm:false, cc:"", countryEn:""};
  var cEn = resolveCountryEn(country);
  var cc = COUNTRY_DIAL[cEn] || "";
  var core = window.FG_CORE.analyzePhoneCore(raw, cEn, COUNTRY_DIAL);
  var d = core.digits || "";
  var ext = core.ext || "";
  var hasIntl = /^\+|^00\d/.test(raw);
  var rawBaseDigits = raw.replace(/(?:ext\.?|extension|分机|转|[xX#])\s*[:：.]?\s*\d{1,6}\s*$/i, "").replace(/\D/g, "");
  var autoAddedCc = !hasIntl && !!cc && d.indexOf(cc) === 0 && rawBaseDigits !== d;
  var range = COUNTRY_PHONE_LOCAL[cEn] || [7, 10];
  var minLoc = range[0], maxLoc = range[1];
  var needsConfirm = !core.ok || (!hasIntl && !cc);
  if(cc && d.indexOf(cc) === 0){
    var natLen = d.length - cc.length;
    if(natLen < Math.max(6, minLoc - 1) || natLen > maxLoc + 1) needsConfirm = true;
  } else if(d.length < 10 || d.length > 15){
    needsConfirm = true;
  }
  var baseFmt = d ? ("+" + d) : "";
  var formatted = baseFmt ? (ext ? (baseFmt + " (ext." + ext + ")") : baseFmt) : "";
  return {
    raw: raw,
    digits: d,
    ext: ext,
    formatted: formatted,
    autoAddedCc: autoAddedCc,
    needsConfirm: needsConfirm,
    cc: cc,
    countryEn: cEn
  };
}

function cleanPhoneDigits(p, country){
  return analyzePhone(p, country).digits;
}
window.analyzePhone = analyzePhone;
window.cleanPhoneDigits = cleanPhoneDigits;

/* Multi-provider DoH DNS Resolver (AliDNS China-direct -> Cloudflare -> Google, all CORS-enabled) */
window.queryDoh = function(name, type, timeoutMs, matchFn, extSignal){
  var providers = [
    {label:"阿里云DNS", url:"https://dns.alidns.com/resolve?name="+encodeURIComponent(name)+"&type="+encodeURIComponent(type), headers:{}},
    {label:"Cloudflare", url:"https://cloudflare-dns.com/dns-query?name="+encodeURIComponent(name)+"&type="+encodeURIComponent(type), headers:{"Accept":"application/dns-json"}},
    {label:"Google DNS", url:"https://dns.google/resolve?name="+encodeURIComponent(name)+"&type="+encodeURIComponent(type), headers:{}}
  ];
  var ms = timeoutMs || 4500;
  function fetchOne(p){
    if(extSignal && extSignal.aborted){
      var ae = new Error("Aborted"); ae.name = "AbortError"; return Promise.reject(ae);
    }
    var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, ms) : null;
    function onExtAbort(){ if(ctrl) try { ctrl.abort(); } catch(e){} }
    if(extSignal) extSignal.addEventListener("abort", onExtAbort, {once:true});
    var opts = {headers: p.headers};
    if(ctrl) opts.signal = ctrl.signal;
    return fetch(p.url, opts)
      .then(function(r){
        if(!r.ok) throw new Error("HTTP "+r.status);
        return r.json();
      })
      .then(function(j){
        // Treat SERVFAIL (Status=2) as transient resolver error so next DoH provider takes over
        if(!j || typeof j.Status !== "number" || j.Status === 2) throw new Error("SERVFAIL");
        j._provider = p.label;
        return j;
      })
      .finally(function(){
        if(timer) clearTimeout(timer);
        if(extSignal) extSignal.removeEventListener("abort", onExtAbort);
      });
  }
  var lastValid = null;
  function tryIdx(i){
    if(extSignal && extSignal.aborted){
      var ae = new Error("Aborted"); ae.name = "AbortError"; return Promise.reject(ae);
    }
    return fetchOne(providers[i]).then(function(j){
      var suspiciousEmpty = j.TC === true || (String(type).toUpperCase() === "TXT" && j.Status === 0 && (!j.Answer || !j.Answer.length));
      var failedMatch = (typeof matchFn === "function" && !matchFn(j));
      if((suspiciousEmpty || failedMatch) && i + 1 < providers.length){
        if(!lastValid) lastValid = j;
        return tryIdx(i + 1);
      }
      return j;
    }).catch(function(err){
      if(extSignal && extSignal.aborted) throw err;
      if(i + 1 < providers.length) return tryIdx(i + 1);
      if(lastValid) return lastValid;
      throw err;
    });
  }
  return tryIdx(0);
};

var COUNTRY_GL = {
  "Australia":"au","New Zealand":"nz","Vietnam":"vn","Indonesia":"id","Thailand":"th","Malaysia":"my","Philippines":"ph","Singapore":"sg",
  "Saudi Arabia":"sa","United Arab Emirates":"ae","Egypt":"eg","Qatar":"qa","Kuwait":"kw","Oman":"om","Bahrain":"bh","Iraq":"iq","Jordan":"jo","Algeria":"dz","Morocco":"ma","Tunisia":"tn","Israel":"il",
  "Mexico":"mx","Brazil":"br","Chile":"cl","Peru":"pe","Colombia":"co","Argentina":"ar","Ecuador":"ec","Panama":"pa","Costa Rica":"cr","Guatemala":"gt","Dominican Republic":"do","Uruguay":"uy",
  "Nigeria":"ng","South Africa":"za","Kenya":"ke","Ghana":"gh","Tanzania":"tz","Ethiopia":"et","Angola":"ao","Senegal":"sn",
  "India":"in","Pakistan":"pk","Bangladesh":"bd","Sri Lanka":"lk",
  "Turkey (Türkiye)":"tr","Germany":"de","United Kingdom":"gb","France":"fr","Italy":"it","Spain":"es","Netherlands":"nl","Poland":"pl","Belgium":"be","Czechia":"cz","Austria":"at","Switzerland":"ch","Sweden":"se","Romania":"ro","Hungary":"hu","Portugal":"pt","Greece":"gr","Norway":"no","Denmark":"dk","Finland":"fi","Ireland":"ie","Serbia":"rs",
  "United States":"us","Canada":"ca","Japan":"jp","South Korea":"kr","China":"cn","Hong Kong SAR":"hk","Taiwan (Other Asia nes)":"tw",
  "Kazakhstan":"kz","Uzbekistan":"uz","Russia":"ru","Cambodia":"kh","Myanmar":"mm"
};

function formatProdExpr(rawProd){
  var parts = String(rawProd || "industrial valve").trim().split(/\s+OR\s+/i).map(function(s){
    // QA06: Convert inch marks (e.g. 4" valve -> 4 inch valve) and strip unbalanced internal double quotes & control chars
    s = s.replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/(\d+(?:\.\d+)?)"(?=\s|$|[a-zA-Z])/g, "$1 inch")
      .replace(/"+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if(!s) return "";
    return /\s/.test(s) ? ('"' + s + '"') : s;
  }).filter(Boolean);
  if(!parts.length) return '"industrial valve"';
  return parts.length > 1 ? ("(" + parts.join(" OR ") + ")") : parts[0];
}

/* Upgraded 6-Channel Free Lead Finder URLs (Country-locked & Boolean-safe) */
function buildLeadUrls(countryEn, product){
  var prodRaw = (product || "industrial valve").trim();
  var prodExpr = formatProdExpr(prodRaw);
  var prodMain = prodRaw.split(/\s+OR\s+/i)[0].replace(/"/g, "").trim() || "industrial valve";
  var searchCountry = String(countryEn || "").replace(/\s*\([^)]*\)/g, "").trim();
  if(searchCountry === "Hong Kong SAR") searchCountry = "Hong Kong";

  var routerInfo = (window.FG_COUNTRY_ROUTER && typeof window.FG_COUNTRY_ROUTER.getCountry === "function")
    ? window.FG_COUNTRY_ROUTER.getCountry(countryEn)
    : null;
  var meta = COUNTRY_META[countryEn] || {
    tld: (routerInfo && routerInfo.tld) ? ("." + routerInfo.tld) : "",
    localDist: "distributor OR supplier OR importer",
    hub: (routerInfo && routerInfo.hub) || (searchCountry + " industrial area")
  };
  var cleanTld = (meta.tld || (routerInfo && routerInfo.tld) || "").replace(/^\.+/, "");
  var gl = COUNTRY_GL[countryEn] || (routerInfo && routerInfo.gl) || "";
  var glParam = gl ? ("&gl=" + gl) : "";

  // 1. International English Track: Local TLD + English Product AND English Distributor (avoids English-AND-Native mismatch!)
  var geoFilter = (cleanTld && cleanTld !== "com")
    ? ("site:" + cleanTld + ' "' + searchCountry + '" ')
    : ('"' + searchCountry + '" ');
  var distClause = "(distributor OR supplier OR wholesaler OR importer)";
  var qLocal = encodeURIComponent(geoFilter + prodExpr + " " + distClause + " -job -careers -alibaba -made-in-china -amazon -ebay");

  // 2. Google Maps: MUST include clean primary product (no OR!) + explicit country name so US VPN IP never hijacks map!
  var hubWithCountry = meta.hub || (searchCountry + " industrial park");
  if(searchCountry && hubWithCountry.toLowerCase().indexOf(searchCountry.toLowerCase()) < 0){
    hubWithCountry = hubWithCountry + ", " + searchCountry;
  }
  var qMaps = encodeURIComponent(prodMain + " supplier " + hubWithCountry);

  // 3. ImportYeti (US Customs Bills of Lading database)
  var qYeti = encodeURIComponent(prodMain);

  // 4. Local EPC / Engineering Contractors / Tenders
  var qEpc = encodeURIComponent(prodExpr + ' ("EPC" OR "engineering contractor" OR "tender" OR "RFP") "' + searchCountry + '" -job -careers');

  // 5. LinkedIn Procurement Decision Makers (strictly match product + target country)
  var qLiIn = encodeURIComponent('site:linkedin.com/in ("procurement" OR "purchasing" OR "sourcing" OR "buyer" OR "supply chain") ' + prodExpr + ' "' + searchCountry + '"');

  // 6. Competitor Authorized Distributors / Stockists in Target Country
  var qDist = encodeURIComponent('("our distributors" OR "authorized distributor" OR "stockist" OR "dealer") ' + prodExpr + ' "' + searchCountry + '" -alibaba -made-in-china');

  // 7. Industrial Engineering Forums (Eng-Tips / Control.com / Practical Machinist) replacement & supplier hunting
  var qEngForum = encodeURIComponent('(site:eng-tips.com OR site:control.com OR site:practicalmachinist.com) ' + prodExpr + ' ("replacement" OR "supplier" OR "alternative" OR "lead time" OR "recommend")');

  var links = [
    {label:"🌐 本地域名+找当地经销商" + (cleanTld && cleanTld !== "com" ? " (." + cleanTld + ")" : ""), url:"https://www.google.com/search?q="+qLocal+glParam},
    {label:"🗺️ Google Maps 工业区扫街", url:"https://www.google.com/maps/search/?api=1&query="+qMaps},
    {label:"🚢 ImportYeti 查美国海关提单（仅美国进口）", url:"https://www.importyeti.com/search?q="+qYeti},
    {label:"🏗️ Google 找当地 EPC（工程总包）/ 招标", url:"https://www.google.com/search?q="+qEpc+glParam},
    {label:"👔 LinkedIn 找该国采购负责人", url:"https://www.google.com/search?q="+qLiIn+glParam},
    {label:"🎯 查同行在当地的经销商", url:"https://www.google.com/search?q="+qDist+glParam},
    {label:"🔧 硬核工程论坛找替代件/求购帖", url:"https://www.google.com/search?q="+qEngForum}
  ];

  // V4.0 Dual-Track Native Language Deep Search (25 languages x 12 industrial categories)
  if(window.FG_I18N_CATALOG && typeof window.FG_I18N_CATALOG.buildDualTrackQueries === "function"){
    var dual = window.FG_I18N_CATALOG.buildDualTrackQueries(countryEn, prodRaw);
    if(dual && Array.isArray(dual.links) && dual.links.length){
      dual.links.forEach(function(item){ links.push(item); });
    }
  }
  return links;
}

function guessLang(c){
  if(window.FG_COUNTRY_ROUTER && typeof window.FG_COUNTRY_ROUTER.getLang === "function"){
    return window.FG_COUNTRY_ROUTER.getLang(c);
  }
  var map = {
    "Vietnam":"vi","Indonesia":"id","Thailand":"th",
    "Saudi Arabia":"ar","United Arab Emirates":"en","Egypt":"ar","Qatar":"ar","Kuwait":"ar","Iraq":"ar","Algeria":"ar","Jordan":"ar","Bahrain":"ar","Morocco":"fr",
    "Mexico":"es","Spain":"es","Chile":"es","Peru":"es","Colombia":"es","Argentina":"es","Ecuador":"es","Dominican Republic":"es","Guatemala":"es","Costa Rica":"es","Panama":"es","Uruguay":"es","El Salvador":"es","Honduras":"es","Nicaragua":"es",
    "Brazil":"pt","Portugal":"pt","Angola":"pt","Mozambique":"pt",
    "France":"fr","Belgium":"fr","Tunisia":"fr","Senegal":"fr","Mali":"fr","Burkina Faso":"fr","Congo Republic":"fr","Togo":"fr","Madagascar":"fr",
    "Germany":"de","Austria":"de","Switzerland":"de",
    "Kazakhstan":"ru","Uzbekistan":"ru","Kyrgyz Republic":"ru","Belarus":"ru","Russia":"ru","Armenia":"ru","Azerbaijan":"ru"
  };
  return map[c] || "en";
}

/* ===== Populate Region dropdown & KPI Stats ===== */
var regionSel = document.getElementById("region");
var regions = [];
DATA.forEach(function(d){ if(regions.indexOf(d.region)<0) regions.push(d.region); });
regions.sort();
regions.forEach(function(r){ var o=document.createElement("option"); o.value=r; o.textContent=(REGION_CN[r]||r)+" · "+r; regionSel.appendChild(o); });

document.getElementById("stat-count").textContent = DATA.length + " 个";
document.getElementById("stat-high").textContent = DATA.filter(function(d){return d.potential==="High";}).length + " 个";
document.getElementById("stat-gold").textContent = DATA.filter(function(d){
  var ch=CHINA[d.country]; return ch && ch.share!=null && ch.share>=20 && ch.share<=50 && !COMP[d.country];
}).length + " 个";

/* ===== Filter & Render Main Table ===== */
function filtered(){
  var out = DATA.filter(function(d){
    if(state.preset==="gold"){
      var ch=CHINA[d.country];
      if(!(ch && ch.share!=null && ch.share>=20 && ch.share<=50 && !COMP[d.country])) return false;
    } else if(state.preset==="fast"){
      if(!(d.growth!=null && d.growth>=15 && !COMP[d.country])) return false;
    } else if(state.preset==="fta"){
      if(!hasChinaFta(d.country)) return false;
    } else if(state.preset==="action"){
      if(!ACTION_COUNTRIES[d.country]) return false;
    } else if(state.preset==="follow"){
      if(!leadsForCountry(d.country).length) return false;
    }
    if(state.q){
      var hay=((CN[d.country]||"")+" "+d.country+" "+(PINYIN[d.country]||"")+" "+(REGION_CN[d.region]||"")+" "+d.region).toLowerCase();
      if(hay.indexOf(state.q.toLowerCase())<0) return false;
    }
    if(state.region && d.region!==state.region) return false;
    if(state.pot && d.potential!==state.pot) return false;
    if(state.line && lineCodes(d.lines).indexOf(state.line)<0) return false;
    if(state.riskOnly && !(d.risk && d.risk.length>10 && d.risk.indexOf("综合风险低")!==0)) return false;
    if(state.excludeComp && COMP[d.country]) return false;
    return true;
  });
  out.sort(function(a,b){
    if(state.sort==="name") return (CN[a.country]||a.country).localeCompare(CN[b.country]||b.country, "zh-CN");
    if(state.sort==="chinaShare"){ var ca=CHINA[a.country], cb=CHINA[b.country]; var av=ca&&ca.share!=null?ca.share:-1, bv=cb&&cb.share!=null?cb.share:-1; return bv-av; }
    if(state.sort==="steel"){ var sa=STEEL[a.country], sb=STEEL[b.country]; return (sb?sb.t:-1)-(sa?sa.t:-1); }
    if(state.sort==="imp"){
      var ea = effImpM(a), eb = effImpM(b);
      if(ea == null && eb == null) return (b.imp || 0) - (a.imp || 0);
      if(ea == null) return 1;
      if(eb == null) return -1;
      return eb - ea;
    }
    var k=state.sort; var av=a[k]==null?-9999:a[k], bv=b[k]==null?-9999:b[k]; return bv-av;
  });
  return out;
}

function syncFilterUI(){
  document.getElementById("q").value = state.q;
  regionSel.value = state.region;
  document.getElementById("line").value = state.line;
  document.getElementById("sort").value = state.sort;
  document.querySelectorAll(".pill[data-pot]").forEach(function(x){ x.setAttribute("aria-pressed", x.getAttribute("data-pot")===state.pot?"true":"false"); });
  document.querySelectorAll(".pill[data-preset]").forEach(function(x){ x.setAttribute("aria-pressed", x.getAttribute("data-preset")===state.preset?"true":"false"); });
  document.getElementById("riskOnly").setAttribute("aria-pressed", state.riskOnly?"true":"false");
  document.getElementById("excludeComp").setAttribute("aria-pressed", state.excludeComp?"true":"false");
  document.getElementById("mainScopeInd").setAttribute("aria-pressed", state.scope==="ind"?"true":"false");
  document.getElementById("mainScopeFull").setAttribute("aria-pressed", state.scope==="full"?"true":"false");
}

function jumpToCountry(countryEn){
  switchTab("market");
  state.q = CN[countryEn] || countryEn;
  state.region = ""; state.pot = ""; state.line = ""; state.riskOnly = false; state.excludeComp = false; state.preset = "";
  openCountry = countryEn;
  syncFilterUI();
  render();
  setTimeout(function(){ var el=document.getElementById("table"); if(el) el.scrollIntoView({behavior:"smooth"}); }, 60);
}

var STATUS_OPTS = ["重点跟进","已发开发信","有询盘","已报价","已寄样待测","谈判逼单中","已成交","暂缓"];

var EU_MEMBERS_SET = {"Germany":1,"France":1,"Italy":1,"Poland":1,"Spain":1,"Netherlands":1,"Czechia":1,"Hungary":1,"Belgium":1,"Sweden":1,"Austria":1,"Slovakia":1,"Romania":1,"Ireland":1,"Denmark":1,"Portugal":1,"Finland":1,"Greece":1,"Bulgaria":1,"Slovenia":1,"Lithuania":1,"Croatia":1,"Estonia":1,"Latvia":1,"Luxembourg":1,"Malta":1,"Cyprus":1};

function steelBox(c){
  var s = STEEL[c]; if(!s) return "";
  var yr = s.y===2025 ? "2025" : (s.y+"*");
  var upd = (window.TRADE_DATA_INLINE && window.TRADE_DATA_INLINE.meta && (window.TRADE_DATA_INLINE.meta.checkedDate || String(window.TRADE_DATA_INLINE.meta.generatedAt || "").slice(0, 10))) || "2026-11-25";
  var g = s.g==null ? "" : (' · 两年 <span class="'+(s.g>=0?"growth-up":"growth-dn")+'">'+(s.g>=0?"+":"")+s.g.toFixed(1)+'%</span>');
  var cn = s.cs!=null ? (" · 自中国 "+fmt(s.cn)+"（"+s.cs.toFixed(1)+"%）") : "";
  var parts = [["钢结构 7308",s.s7308],["钢管 7304–7306",s.pipe],["热轧板卷 7208",s.s7208],["型钢 7216",s.s7216],["紧固件 7318",s.s7318]]
    .filter(function(x){ return x[1]>0; }).map(function(x){ return x[0]+" "+fmt(x[1]); }).join(" · ");
  var srcNote = s.override && s.override.src
    ? ('人工官方补充（<a href="'+esc(s.override.src)+'" target="_blank" rel="noopener">查看来源</a> · 核查于 '+esc(s.override.checked)+'）')
    : ('来源 UN Comtrade · 更新于 '+esc(upd)+(s.y!==2025?'（*该国最新已报送年份为 '+s.y+' 年）':''));
  return '<div class="detail-box"><div class="detail-box-title">🔩 钢材与钢制品进口（HS72+73 · '+yr+' · 更新于 '+esc(upd)+'）</div>'
    + '<p style="margin:0 0 4px"><b class="num">'+fmt(s.t)+'</b>'+g+cn+'</p>'
    + '<p style="margin:0;font-size:12.5px;color:var(--muted)">'+parts+'。口径：剔除生铁、铁合金、废钢等冶炼原料（7201–7205）；'+srcNote+'。</p></div>';
}
function countryPolicyHtml(c, field){
  if(!window.FG_FRESH) return "";
  var p = window.FG_FRESH.policyTagHtml;
  if(field === "tariff"){
    if(c === "United States") return p("us-tariffs-2026");
    if(c === "Mexico") return p("mx-tariff-1463") + p("usmca-review");
  } else if(field === "cert"){
    if(c === "Vietnam") return p("vn-used-machinery");
    if(EU_MEMBERS_SET[c]) return p("eu-machinery-2027");
  } else if(field === "bans"){
    if(c === "Saudi Arabia") return p("sa-ad-sections-2026");
    if(c === "Indonesia") return p("id-pi-ls-quota");
    if(c === "Russia") return p("eu-russia-sanctions-21");
    if(c === "Cuba") return p("us-cuba-eo14404");
    if(EU_MEMBERS_SET[c]) return p("eu-cbam-2026");
  }
  return "";
}
function detailExtra(d){
  var c = d.country, h = "", cLeads = leadsForCountry(c);
  var leadLinks = buildLeadUrls(c, "industrial valve");
  var cDueCnt = 0;
  cLeads.forEach(function(l){ if(followDueInfo(l.nextDate).prio <= 1) cDueCnt++; });
  h += '<div class="detail-box" style="border-left:4px solid var(--orange)">'
    + '<div class="detail-box-title">🚀 立即对该国采取行动（搜客 · 报价 · 开发信 · 建客户卡）</div>'
    + '<div class="pills" style="margin:0 0 8px">'
    + (ACTION_COUNTRIES[c] ? '<button class="pill primary" data-open-action="'+esc(c)+'">🎯 查看该国获客行动卡</button>' : '')
    + '<button class="pill primary" data-load-map="'+esc(c)+'">🗺️ 站内地图找客</button>'
    + '<button class="pill primary" data-load-live="'+esc(c)+'">📡 看该国实时标讯</button>'
    + '<button class="pill" data-load-radar="'+esc(c)+'">🏗️ 查新建厂/扩招</button>'
    + '<button class="pill primary" data-load-em="'+esc(c)+'" data-lang="'+(ACTION_COUNTRIES[c]||guessLang(c))+'">✉️ 生成开发信</button>'
    + '<button class="pill good-btn" data-load-calc="'+esc(c)+'">🧮 算该国报价</button>'
    + '<button class="pill" data-load-dd="'+esc(c)+'">🕵️ 查该国客户背景</button>'
    + '<button class="pill" data-act="cmp" data-c="'+esc(c)+'">⚖️ 加入对比（最多 4 国）</button>'
    + (cLeads.length ? '<button class="pill" data-open-crm="'+esc(c)+'">⭐ 管理该国 '+cLeads.length+' 家客户'+(cDueCnt?'（⏰'+cDueCnt+'到期）':'')+'</button>' : '')
    + '</div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">'
    + '<span style="font-size:12px;font-weight:700;color:var(--muted)">🔍 免费搜客（可换词）：</span>'
    + '<input type="text" class="inline-prod-input" data-c="'+esc(c)+'" value="industrial valve" style="width:165px;max-width:100%;min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">'
    + '<span class="inline-lead-links" data-c="'+esc(c)+'" style="display:inline-flex;gap:6px;flex-wrap:wrap">'
    + [leadLinks[0], leadLinks[1], leadLinks[4]].map(function(l){ return '<a class="pill" style="min-height:30px;padding:4px 10px;font-size:12px" target="_blank" rel="noopener" href="'+l.url+'">'+l.label+'</a>'; }).join("")
    + '</span></div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding-top:8px;border-top:1px dashed var(--line)">'
    + '<span style="font-size:12px;font-weight:700;color:var(--muted)">➕ 快捷建该国客户卡：</span>'
    + '<input type="text" class="inline-crm-comp" data-c="'+esc(c)+'" placeholder="输入客户公司名（如 Saigon Valve JSC）" style="flex:1;min-width:160px;min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">'
    + '<select class="inline-crm-stage" data-c="'+esc(c)+'" style="min-height:34px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">'
    + STATUS_OPTS.map(function(st){ return '<option value="'+st+'">'+st+'</option>'; }).join("")
    + '</select>'
    + '<input type="date" class="inline-crm-date" data-c="'+esc(c)+'" title="下次跟进提醒日" style="min-height:34px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">'
    + '<input type="text" class="inline-crm-note" data-c="'+esc(c)+'" placeholder="备注（产品/联系人/进度）" style="flex:1;min-width:130px;min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-size:12.5px">'
    + '<button type="button" class="pill primary inline-crm-add" data-c="'+esc(c)+'" style="min-height:34px;padding:4px 12px">➕ 存入客户库</button>'
    + '</div></div>';

  var t = DETAILS[c];
  if(t){
    h += '<div class="detail-box"><div class="detail-box-title">🚪 市场准入与收汇</div>'
      + '<div class="detail-grid">'
      + '<div><h4>关税（HS 84/85 参考）</h4><p>'+esc(t.tariff)+countryPolicyHtml(c, "tariff")+'</p></div>'
      + '<div><h4>与中国自贸协定</h4><p><b>'+esc(t.fta||"无")+'</b></p></div>'
      + '<div><h4>强制认证与标准</h4><p>'+esc(t.cert)+countryPolicyHtml(c, "cert")+'</p></div>'
      + '<div><h4>付款风险</h4><p>'+esc(t.pay)+'</p></div>'
      + '<div><h4>货币 / 语言</h4><p>'+esc(t.cur)+' · '+esc(t.lang)+'</p></div>'
      + '<div><h4>主要港口</h4><p>'+esc(t.ports)+'</p></div>'
      + '<div style="grid-column:1/-1"><h4>禁令 / 许可 / 特别提示</h4><p>'+esc(t.bans)+countryPolicyHtml(c, "bans")+'</p></div>'
      + '</div></div>';
  }

  var idr = IND[c], ch = CHINA[c], sp = SUP[c], ytd = (typeof YTD2026 !== "undefined" && YTD2026[c]) ? YTD2026[c] : null;
  if(idr || ch || sp || ytd){
    var indYrLbl = idr && idr.yr ? (idr.yr === 2025 ? "2025 官方" : (idr.yr + "*")) : "2024*";
    var chYrLbl = ch && ch.yr ? (ch.yr + " 官方") : "2025 官方";
    h += '<div class="detail-box"><div class="detail-box-title">📊 贸易结构：工业品口径（'+indYrLbl+'）· 中国占比（'+chYrLbl+'）'+(ytd ? (' · 📈 2026最新月度至 '+esc(ytd.to)) : '')+'</div><div class="detail-grid-3">';
    if(ytd){
      var yoyHtml = ytd.yoy == null ? "—" : ('<span class="'+(ytd.yoy>=0?'growth-up':'growth-dn')+'">'+(ytd.yoy>=0?'+':'')+ytd.yoy.toFixed(1)+'%</span>');
      h += '<div style="grid-column:1/-1;padding:6px 10px;border-radius:8px;background:var(--orange-soft);border:1px solid var(--line)">'
        + '<h4>📈 2026 年最新月度官方进口累计（2026-01 至 '+esc(ytd.to)+' · 共 '+ytd.m+' 个月，UN Comtrade）</h4>'
        + '<p class="num">HS84+85 合计 '+fmt(ytd.tot)+'（HS84 '+fmt(ytd.i84)+' / HS85 '+fmt(ytd.i85)+'）· 较 2025 同期同比 '+yoyHtml+'</p></div>';
    }
    if(idr){
      var idrOvHtml = idr.override && idr.override.src ? (' · <a href="'+esc(idr.override.src)+'" target="_blank" rel="noopener">官方出处('+esc(idr.override.checked)+')</a>') : '';
      h += '<div><h4>工业品口径（默认 · '+indYrLbl+'）</h4><p class="num">$'+idr.ind.toFixed(1)+'bn（'+esc(idr.basis)+'）'+idrOvHtml+'</p></div>'
        + '<div><h4>全口径 / 剔除消费电子</h4><p class="num">$'+idr.full.toFixed(1)+'bn / 剔除 $'+idr.excl.toFixed(1)+'bn</p></div>'
        + '<div><h4>工业品占比</h4><p class="num">'+idr.share.toFixed(1)+'%</p></div>';
    }
    if(ch){
      h += '<div><h4>从中国进口（按中国海关出口统计 FOB · '+chYrLbl+'）</h4><p class="num">'+fmt(ch.fc)+'（HS84 '+fmt(ch.fc84)+' / HS85 '+fmt(ch.fc85)+'）</p></div>'
        + '<div><h4>中国占比（按中国出口统计） / '+(ch.cagrWin||'23→25')+' 增速</h4><p class="num">'+(ch.share==null?'不适用':(ch.shareTxt||(ch.share.toFixed(1)+"%")))+(ch.cagr==null?'':' · '+(ch.cagr>=0?'+':'')+ch.cagr.toFixed(1)+'%')+'</p></div>'
        + '<div><h4>非中国替代空间（上限）</h4><p class="num">'+(ch.fc==null?'—':fmt(Math.max(0, ch.tot-ch.fc)))+'</p></div>';
    }
    if(sp){
      h += '<div style="grid-column:1/-1"><h4>前三大供应国（按目的国进口统计 · '+esc(sp.src)+'）</h4><p>'+esc(supText(c))+(sp.co ? ' ｜ <b>纯国家口径：</b>'+esc(sp.co) : '')+(c==="United States" ? ' <span class="src-ok">（注：此处 11.6% 按美国海关进口统计，上方 14.1% 按中国海关出口统计，差异来自第三地转口与 FOB/CIF 计价）</span>' : '')+'</p></div>';
    }
    h += '</div></div>';
  }

  var p = PROD[c], m = MARKET[c];
  if(p || m){
    var pYrLbl = p && p.yr ? (p.yr === 2025 ? "2025 官方" : "2024*") : "2025 官方";
    h += '<div class="detail-box"><div class="detail-box-title">📦 细分品类（'+pYrLbl+'）与宏观物流</div><div class="detail-grid-3">';
    if(p){
      if(p.v!=null) h += '<div><h4>阀门 HS8481 进口</h4><p class="num">'+fmt(p.v)+'</p></div>';
      if(p.p13!=null) h += '<div><h4>液体泵 HS8413 进口</h4><p class="num">'+fmt(p.p13)+'</p></div>';
      if(p.p14!=null) h += '<div><h4>空气泵 HS8414 进口</h4><p class="num">'+fmt(p.p14)+'</p></div>';
      if(p.farm!=null) h += '<div><h4>农机（部分子目）</h4><p class="num">'+fmt(p.farm)+'</p></div>';
      if(p.hs73i!=null) h += '<div><h4>钢铁制品 HS73</h4><p class="num">进 '+fmt(p.hs73i)+(p.hs73e!=null?(' · 出 '+fmt(p.hs73e)):'')+'</p></div>';
      if(p.hs82i!=null) h += '<div><h4>工具 HS82</h4><p class="num">进 '+fmt(p.hs82i)+(p.hs82e!=null?(' · 出 '+fmt(p.hs82e)):'')+'</p></div>';
      if(p.hs83i!=null) h += '<div><h4>杂项金属 HS83</h4><p class="num">进 '+fmt(p.hs83i)+(p.hs83e!=null?(' · 出 '+fmt(p.hs83e)):'')+'</p></div>';
    }
    if(m){
      h += '<div><h4>GDP / 人均 GDP（2024）</h4><p class="num">$'+m.gdp.toLocaleString()+'bn / $'+m.pc.toLocaleString()+'</p></div>';
      h += '<div><h4>人口 / 物流评分 LPI（2023）</h4><p class="num">'+m.pop+' 百万 / LPI '+m.lpi.toFixed(1)+'</p></div>';
      if(m.tc!=null) h += '<div><h4>平均贸易成本</h4><p class="num">'+m.tc+'%（综合摩擦等值）</p></div>';
    }
    h += '</div></div>';
  }
  return h;
}

function render(){
  if(window.FG_FRESH) window.FG_FRESH.syncTradeBadges();
  var rows = filtered();
  var ih=document.getElementById("impHead");
  if(ih) ih.textContent = state.scope==="ind" ? "进口 · 工业品口径（默认）" : "进口 HS 84+85 · 全口径";
  document.getElementById("count").textContent = "显示 "+rows.length+" / "+DATA.length+" 国";
  document.getElementById("empty").hidden = rows.length>0;
  var html = "";
  rows.forEach(function(d){
    var codes = lineCodes(d.lines).map(function(c){return LINE_CN[c]||c;}).join(" · ");
    var yrTag = d.yr === 2025 ? '2025' : ((d.yr||'2024') + '*');
    var gWinTag = d.gWin ? (' <span class="src-ok">'+esc(d.gWin)+'</span>') : '';
    var g = d.growth==null ? "—" : '<span class="'+(d.growth>=0?"growth-up":"growth-dn")+'">'+(d.growth>=0?"+":"")+d.growth.toFixed(1)+"%</span>" + gWinTag + (d.gb==='84' ? ' <span class="src-ok" title="缺少可比的工业品口径数据，此处为 HS84 全口径">HS84</span>' : '');
    var star = (d.yr !== 2025) ? ' <span title="该国最新官方可用年份为 '+esc(d.yr||'2024')+' 年（尚未报送 2025 全年数据）；来源：'+esc(d.flag)+'" style="cursor:help;color:var(--orange)">*</span>' : "";
    var ftaBadge = hasChinaFta(d.country) ? '<span class="fta-tag" title="与中国有已生效自贸协定">FTA</span>' : '';
    var actBadge = ACTION_COUNTRIES[d.country] ? '<span class="action-tag" title="已有获客行动卡">行动卡</span>' : '';
    var cLeads = leadsForCountry(d.country);
    var bestDue = null;
    cLeads.forEach(function(l){ var di = followDueInfo(l.nextDate); if(!bestDue || di.prio < bestDue.prio) bestDue = di; });
    var folBadge = cLeads.length ? '<span class="fta-tag" style="background:var(--orange-soft);color:var(--high)">★ '+cLeads.length+'家客户</span>' + (bestDue && bestDue.prio<=1 ? ' <span class="'+bestDue.cls+'">'+esc(bestDue.label)+'</span>' : '') : '';
    var ytdObj = (typeof YTD2026 !== "undefined" && YTD2026[d.country]) ? YTD2026[d.country] : null;
    var ytdTag = ytdObj && ytdObj.yoy != null ? ('<span class="ytd-line" title="2026-01 至 '+esc(ytdObj.to)+' 官方月度进口累计同比">2026 YTD <span class="'+(ytdObj.yoy>=0?'growth-up':'growth-dn')+'">'+(ytdObj.yoy>=0?'+':'')+ytdObj.yoy.toFixed(0)+'%</span></span>') : '';
    if(state.sort==="steel" && STEEL[d.country]){ var stO=STEEL[d.country]; ytdTag += '<span class="ytd-line" title="HS72+73 钢材与钢制品进口（剔除冶炼原料）">钢材 '+fmt(stO.t)+(stO.y!==2025?'*':'')+(stO.cs!=null?' · 中国 '+stO.cs.toFixed(0)+'%':'')+'</span>'; }
    var impValM = effImpM(d);
    var impCellHtml = (state.scope==="ind" && impValM==null)
      ? ('<span class="src-flag" title="该国暂缺工业品细分剔除数据，为防口径混排已置底">暂缺工业品口径</span> <span class="src-ok">（全口径参考 '+fmt(d.imp)+'·'+yrTag+'）</span>')
      : ('<span class="num">'+fmt(impValM)+'</span> <span class="src-ok">'+(state.scope==="ind" ? (IND[d.country].basis+'·'+yrTag) : ('全口径·'+yrTag))+'</span>');
    html += '<tr class="country-row" data-c="'+esc(d.country)+'">'
      + '<td class="cname-cell" data-label=""><span class="cname">'+esc(CN[d.country]||d.country)+star+compTag(d.country)+ftaBadge+actBadge+folBadge+'<span class="en">'+esc(d.country)+'</span></span></td>'
      + '<td data-label="地区">'+esc(REGION_CN[d.region]||d.region)+'</td>'
      + '<td data-label="进口（'+yrTag+'）">'+impCellHtml+ytdTag+'</td>'
      + '<td data-label="出口 HS 84+85"><span class="num">'+fmt(d.exp)+'</span></td>'
      + '<td data-label="工业品两年增速">'+g+'</td>'
      + '<td data-label="中国占比">'+(function(){ var ch=CHINA[d.country]; if(!ch||ch.share==null) return '<span class="src-ok">—</span>'; var txt=ch.shareTxt||(ch.share.toFixed(1)+"%"); return (ch.share>=20&&ch.share<=50)? '<span class="share-best">'+txt+'</span>' : '<span class="num">'+txt+'</span>'; })()+'</td>'
      + '<td data-label="未来潜力"><span class="badge b-'+d.potential+'" title="人工综合评估（核查 2026-11）">'+(POT_CN[d.potential]||d.potential)+'</span></td>'
      + '<td data-label="适合产品线"><span class="lines">'+esc(codes||d.lines)+'</span></td></tr>';
    if(openCountry===d.country){
      var g25Txt = (d.g25!=null ? (' · '+(d.gb==='84'?'HS84':'工业品')+' 24→25 同比 '+(d.g25>=0?'+':'')+d.g25.toFixed(1)+'%') : '') + (d.g84!=null ? (' · HS84 全口径两年 '+(d.g84>=0?'+':'')+d.g84.toFixed(1)+'%，含电脑/服务器') : '');
      html += '<tr class="detail-row"><td colspan="8">'
        + '<div class="detail-grid">'
        + '<div class="detail-box" style="margin-top:0"><h4>💡 潜力理由与市场现状</h4><p>'+esc(d.reason)+'</p></div>'
        + '<div class="detail-box" style="margin-top:0"><h4>⚠️ 核心风险提示</h4><p>'+esc(d.risk)+'</p></div></div>'
        + '<p class="flag-note">HS 84 进口 '+fmt(d.imp84)+' · HS 85 进口 '+fmt(d.imp85)+'（'+yrTag+g25Txt+'）&nbsp;|&nbsp;来源标记：'+esc(d.flag)+'</p>'
        + steelBox(d.country)
        + detailExtra(d)
        + '</td></tr>';
    }
  });
  document.getElementById("tbody").innerHTML = html;
}

/* Main table events */
document.getElementById("tbody").addEventListener("click", function(e){
  var bAct = e.target.closest("button[data-open-action]");
  if(bAct){
    var ac = bAct.getAttribute("data-open-action");
    navigateTo("actions");
    setTimeout(function(){ var card=document.getElementById("act-"+ac.replace(/\s+/g,"-")); if(card) card.scrollIntoView({behavior:"smooth"}); }, 80);
    return;
  }
  var bOpenCrm = e.target.closest("button[data-open-crm]");
  if(bOpenCrm){
    var crmC = bOpenCrm.getAttribute("data-open-crm");
    navigateTo("client-list");
    var srch = document.getElementById("crmSearch");
    if(srch){ srch.value = CN[crmC] || crmC; srch.dispatchEvent(new Event("input")); }
    return;
  }
  var bAddCrm = e.target.closest("button.inline-crm-add");
  if(bAddCrm){
    var cAdd = bAddCrm.getAttribute("data-c");
    var box = bAddCrm.parentNode;
    var comp = (box.querySelector(".inline-crm-comp") || {}).value || "";
    var stg = (box.querySelector(".inline-crm-stage") || {}).value || "重点跟进";
    var dt = (box.querySelector(".inline-crm-date") || {}).value || "";
    var nt = (box.querySelector(".inline-crm-note") || {}).value || "";
    if(!comp.trim()){ showToast("请先输入客户公司名"); return; }
    if(typeof window.addCustomerToCrm === "function"){
      window.addCustomerToCrm({company:comp.trim(), country:cAdd, stage:stg, nextDate:dt, note:nt.trim(), source:"选市场快捷建档"});
      if(box.querySelector(".inline-crm-comp")) box.querySelector(".inline-crm-comp").value = "";
      if(box.querySelector(".inline-crm-note")) box.querySelector(".inline-crm-note").value = "";
    }
    return;
  }
  var bMap = e.target.closest("button[data-load-map]");
  if(bMap && typeof window.loadIntoMapScraper === "function"){
    var cMap = bMap.getAttribute("data-load-map");
    var inlineKw = (bMap.closest(".detail-box") && bMap.closest(".detail-box").querySelector(".inline-prod-input") || {}).value || "industrial valve pump steel structure distributor";
    window.loadIntoMapScraper(cMap, inlineKw.trim() || "industrial valve pump steel structure distributor");
    return;
  }
  var bLive = e.target.closest("button[data-load-live]");
  if(bLive){
    var cLive = bLive.getAttribute("data-load-live");
    navigateTo("radar-live");
    var allBtn = document.querySelector("#rfCatPills button[data-rfcat='all']");
    if(allBtn) allBtn.click();
    var rfInp = document.getElementById("rfSearch");
    if(rfInp){
      var cnKey = CN[cLive] || cLive;
      rfInp.value = cnKey;
      rfInp.dispatchEvent(new Event("input"));
      var shownCnt = (document.getElementById("radarFeedGrid")._shown || []).length;
      if(!shownCnt && cLive){
        rfInp.value = cLive.replace(/\s*\([^)]*\)/g, "");
        rfInp.dispatchEvent(new Event("input"));
      }
      showToast("已按「" + cnKey + "」筛选今日实时标讯与动态");
    }
    return;
  }
  var bRd = e.target.closest("button[data-load-radar]");
  if(bRd && typeof window.loadIntoRadar==="function"){ window.loadIntoRadar(bRd.getAttribute("data-load-radar")); return; }
  var bEm = e.target.closest("button[data-load-em]");
  if(bEm){ loadIntoEmailGen(bEm.getAttribute("data-load-em"), bEm.getAttribute("data-lang"), bEm.getAttribute("data-prod")); return; }
  var bCalc = e.target.closest("button[data-load-calc]");
  if(bCalc){ loadIntoCalc(bCalc.getAttribute("data-load-calc")); return; }
  var bDd = e.target.closest("button[data-load-dd]");
  if(bDd){ loadIntoDd(bDd.getAttribute("data-load-dd")); return; }
  var bCmp = e.target.closest("button[data-act='cmp']");
  if(bCmp){
    var cc = bCmp.getAttribute("data-c");
    if(compareList.indexOf(cc) >= 0){
      showToast("「"+(CN[cc]||cc)+"」已在对比列表中", {label:"查看对比", onClick:function(){ navigateTo("compare-panel"); }});
      return;
    }
    if(compareList.length >= 4){
      var modal = document.getElementById("cmpReplaceModal");
      var desc = document.getElementById("cmpReplaceDesc");
      var btns = document.getElementById("cmpReplaceBtns");
      if(modal && btns){
        if(desc) desc.textContent = "对比栏已满 4 国。请选择要被「" + (CN[cc]||cc) + "」替换的国家：";
        btns.innerHTML = compareList.map(function(oldC, idx){
          return '<button type="button" class="pill" data-cmp-rep="'+idx+'">替换：'+esc(CN[oldC]||oldC)+'</button>';
        }).join("");
        modal.hidden = false;
        modal.setAttribute("data-pending-c", cc);
        return;
      }
      compareList.shift();
    }
    compareList.push(cc);
    saveCompareOnly(); renderTools();
    showToast("已将「"+(CN[cc]||cc)+"」加入国家对比（市场资料 → 国家对比）", {label:"查看对比", onClick:function(){ navigateTo("compare-panel"); }});
    return;
  }
  var tr = e.target.closest("tr.country-row");
  if(!tr) return;
  var c = tr.getAttribute("data-c");
  openCountry = (openCountry===c ? null : c);
  render();
});

document.getElementById("tbody").addEventListener("input", function(e){
  if(e.target.classList.contains("inline-prod-input")){
    var c = e.target.getAttribute("data-c");
    var links = buildLeadUrls(c, e.target.value);
    var wrap = e.target.parentNode.querySelector(".inline-lead-links");
    if(wrap) wrap.innerHTML = [links[0], links[1], links[4]].map(function(l){ return '<a class="pill" style="min-height:30px;padding:4px 10px;font-size:12px" target="_blank" rel="noopener" href="'+esc(l.url)+'">'+esc(l.label)+'</a>'; }).join("");
  }
});

(function(){
  var modal = document.getElementById("cmpReplaceModal");
  var cancelBtn = document.getElementById("btnCmpReplaceCancel");
  if(!modal) return;
  function closeM(){ modal.hidden = true; modal.removeAttribute("data-pending-c"); }
  if(cancelBtn) cancelBtn.addEventListener("click", closeM);
  modal.addEventListener("click", function(e){
    if(e.target === modal){ closeM(); return; }
    var b = e.target.closest("button[data-cmp-rep]");
    if(!b) return;
    var idx = parseInt(b.getAttribute("data-cmp-rep"), 10);
    var newC = modal.getAttribute("data-pending-c");
    if(!isNaN(idx) && newC && idx >= 0 && idx < compareList.length){
      var oldC = compareList[idx];
      compareList[idx] = newC;
      saveCompareOnly(); renderTools();
      closeM();
      showToast("已将「"+(CN[oldC]||oldC)+"」替换为「"+(CN[newC]||newC)+"」", {label:"查看对比", onClick:function(){ navigateTo("compare-panel"); }});
    }
  });
})();

/* Filter controls */
document.getElementById("q").addEventListener("input", function(e){ state.q=e.target.value.trim(); render(); });
regionSel.addEventListener("change", function(e){ state.region=e.target.value; render(); });
document.getElementById("line").addEventListener("change", function(e){ state.line=e.target.value; render(); });
document.getElementById("sort").addEventListener("change", function(e){ state.sort=e.target.value; render(); });
document.querySelectorAll("th[data-sort]").forEach(function(th){
  th.addEventListener("click", function(){ state.sort = th.getAttribute("data-sort"); document.getElementById("sort").value = state.sort; render(); });
});
document.querySelectorAll(".pill[data-pot]").forEach(function(b){ b.addEventListener("click", function(){ state.pot = b.getAttribute("data-pot"); syncFilterUI(); render(); }); });
document.querySelectorAll(".pill[data-preset]").forEach(function(b){ b.addEventListener("click", function(){ state.preset = b.getAttribute("data-preset"); syncFilterUI(); render(); }); });
document.getElementById("riskOnly").addEventListener("click", function(){ state.riskOnly=!state.riskOnly; syncFilterUI(); render(); });
document.getElementById("excludeComp").addEventListener("click", function(){ state.excludeComp=!state.excludeComp; syncFilterUI(); render(); });
var btnMarketSearchGo = document.getElementById("btnMarketSearchGo");
if(btnMarketSearchGo){
  btnMarketSearchGo.addEventListener("click", function(){
    state.q = (document.getElementById("q") || {}).value || "";
    state.region = (document.getElementById("region") || {}).value || "";
    state.line = (document.getElementById("line") || {}).value || "";
    state.sort = (document.getElementById("sort") || {}).value || "imp";
    syncFilterUI(); render();
    var cntTxt = (document.getElementById("count") || {}).textContent || "";
    showToast(cntTxt ? ("已更新查询结果：" + cntTxt) : "已刷新国家列表");
  });
}
document.getElementById("btnResetFilters").addEventListener("click", function(){
  state.q=""; state.region=""; state.line=""; state.pot=""; state.riskOnly=false; state.excludeComp=false; state.preset="";
  syncFilterUI(); render();
  showToast("已重置市场筛选条件");
});
var mapRedraw = function(){};
document.getElementById("mainScopeInd").addEventListener("click", function(){ state.scope="ind"; syncFilterUI(); render(); mapRedraw(); });
document.getElementById("mainScopeFull").addEventListener("click", function(){ state.scope="full"; syncFilterUI(); render(); mapRedraw(); });

/* ===== World Map (V5.4 Lazy-Loaded TopoJSON from data/world-topo-110m.json) ===== */
(function(){
  var fb=document.getElementById("mapFallback"), svg=document.getElementById("worldmap"), NS="http://www.w3.org/2000/svg";
  var byIso={}; DATA.forEach(function(d){ var id=ISO[d.country]; if(id!=null) byIso[id]=d; });
  var mode="pot", paths=[], mapLoaded=false, mapLoading=false;
  function fillFor(rec){
    if(!rec) return "#ddd3c4";
    if(mode==="pot") return rec.potential==="High" ? "#e67312" : rec.potential==="Medium" ? "#d9a960" : "#b3a58f";
    var eimp = effImpM(rec);
    if(eimp==null) return "#cfc4b2";
    var maxV = state.scope==="ind" ? 606075 : 1178686;
    var s=Math.sqrt(Math.min(eimp,maxV)/maxV);
    var c1=[243,221,186], c2=[217,95,6];
    return "rgb("+c1.map(function(v,i){ return Math.round(v+(c2[i]-v)*s); }).join(",")+")";
  }
  function legend(){
    var scopeLabel = state.scope==="ind" ? "工业品口径：美国最深 $606.1bn" : "全口径 HS84+85：美国最深 $1,178.7bn";
    var lg = document.getElementById("mapLegend");
    if(lg) lg.textContent = mode==="pot"
      ? "橙色 = 高潜力 · 浅棕 = 中等 · 灰棕 = 低 / 谨慎 · 浅灰 = 无数据"
      : "颜色越深进口额越大（当前为"+scopeLabel+"）· 浅灰 = 无数据";
  }
  mapRedraw = function(){ paths.forEach(function(p){ p.el.setAttribute("fill", fillFor(p.rec)); }); legend(); };
  function setMode(m){
    mode=m;
    var bp=document.getElementById("mapPot"), bi=document.getElementById("mapImp");
    if(bp) bp.setAttribute("aria-pressed", m==="pot"?"true":"false");
    if(bi) bi.setAttribute("aria-pressed", m==="imp"?"true":"false");
    mapRedraw();
  }
  var bpEl=document.getElementById("mapPot"), biEl=document.getElementById("mapImp");
  if(bpEl) bpEl.addEventListener("click", function(){ setMode("pot"); });
  if(biEl) biEl.addEventListener("click", function(){ setMode("imp"); });
  function proj(lon,lat){ return [ (lon+180)*960/360, (90-lat)*500/180 ]; }
  function renderTopo(topo){
    if(mapLoaded || !svg) return;
    var tr=topo.transform, sx=tr.scale[0], sy=tr.scale[1], tx=tr.translate[0], ty=tr.translate[1];
    var arcs=topo.arcs.map(function(arc){ var x=0,y=0; return arc.map(function(p){ x+=p[0]; y+=p[1]; return [x*sx+tx, y*sy+ty]; }); });
    function ringPts(idxList){
      var pts=[];
      idxList.forEach(function(ai){
        var arc = ai>=0 ? arcs[ai] : arcs[~ai].slice().reverse();
        if(pts.length) arc=arc.slice(1);
        for(var i=0;i<arc.length;i++) pts.push(arc[i]);
      });
      return pts;
    }
    function geomPath(g){
      var polys = g.type==="Polygon" ? [g.arcs] : g.type==="MultiPolygon" ? g.arcs : [];
      var d="";
      polys.forEach(function(poly){ poly.forEach(function(ring){
        var pts=ringPts(ring); if(!pts.length) return;
        var prev=null;
        pts.forEach(function(p,i){ var xy=proj(p[0],p[1]);
          var jump = prev && Math.abs(p[0]-prev[0])>180;
          d += (i===0||jump?"M":"L")+xy[0].toFixed(1)+","+xy[1].toFixed(1); prev=p; });
        d+="Z";
      });});
      return d;
    }
    topo.objects.countries.geometries.forEach(function(g){
      var rec=byIso[parseInt(g.id,10)];
      var el=document.createElementNS(NS,"path");
      el.setAttribute("d", geomPath(g));
      el.setAttribute("fill", fillFor(rec));
      el.setAttribute("stroke","#fff8ef"); el.setAttribute("stroke-width","0.4");
      el.setAttribute("fill-rule","evenodd");
      if(rec){
        el.style.cursor="pointer";
        el.addEventListener("mousemove", function(){
          var scTxt = state.scope==="ind" ? "工业品口径" : "全口径";
          var compTxt = COMP[rec.country] ? " · "+COMP[rec.country].label : "";
          var ei = effImpM(rec);
          var impTip = (state.scope==="ind" && ei==null) ? ("暂缺工业品口径（全口径参考 "+fmt(rec.imp)+"）") : fmt(ei);
          document.getElementById("mapTip").textContent = (CN[rec.country]||rec.country)+" · 进口（"+scTxt+"）"+impTip+" · "+(POT_CN[rec.potential]||rec.potential)+compTxt;
        });
        el.addEventListener("click", function(){ jumpToCountry(rec.country); });
      }
      svg.appendChild(el); paths.push({el:el, rec:rec});
    });
    mapLoaded = true;
    if(fb) fb.style.display="none";
    legend();
  }
  window.ensureWorldMapLoaded = function(){
    if(mapLoaded || mapLoading || typeof fetch !== "function") return;
    mapLoading = true;
    if(fb){ fb.style.display=""; fb.textContent="正在按需加载世界地图数据…"; }
    fetch("data/world-topo-110m.json")
      .then(function(r){ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); })
      .then(function(topo){ mapLoading = false; renderTopo(topo); })
      .catch(function(){
        mapLoading = false;
        if(fb){ fb.style.display=""; fb.textContent="离线状态下世界地图暂不可用，下方 146 国完整数据表可正常筛选查看。"; }
      });
  };
})();

/* ===== Global Rep Profile Signature Helper (persisted in localStorage, synced site-wide) ===== */
window.getRepProfile = function(){
  var sEl = document.getElementById("emSender"), pEl = document.getElementById("emPhone");
  var saved = {};
  try { saved = JSON.parse(localStorage.getItem("friesgo_profile") || "{}"); } catch(e){}
  var sender = (sEl && sEl.value.trim()) || saved.sender || "FriesGo Global Export Team";
  var phone = (pEl && pEl.value.trim()) || saved.phone || "";
  return {sender: sender, phone: phone};
};
window.getRepSignature = function(){
  var p = window.getRepProfile();
  return p.sender + (p.phone ? ("\nWhatsApp / Tel: " + p.phone) : "");
};

/* ===== Live World Business Clock (DST-Accurate: Germany & South Africa Separated!) ===== */
(function(){
  var ZONES = [
    {label:"🇻🇳 越 / 🇹🇭 泰 / 🇮🇩 印尼", tz:"Asia/Ho_Chi_Minh", sunThu:false},
    {label:"🇮🇳 印度（新德里）", tz:"Asia/Kolkata", sunThu:false},
    {label:"🇸🇦 沙特（周日-四上班）", tz:"Asia/Riyadh", sunThu:true},
    {label:"🇦🇪 阿联酋（迪拜）", tz:"Asia/Dubai", sunThu:false},
    {label:"🇩🇪 德国 / 欧盟（柏林）", tz:"Europe/Berlin", sunThu:false},
    {label:"🇿🇦 南非（约翰内斯堡）", tz:"Africa/Johannesburg", sunThu:false},
    {label:"🇳🇬 尼日利亚（拉各斯）", tz:"Africa/Lagos", sunThu:false},
    {label:"🇧🇷 巴西（圣保罗）", tz:"America/Sao_Paulo", sunThu:false},
    {label:"🇨🇱 智利（圣地亚哥）", tz:"America/Santiago", sunThu:false},
    {label:"🇲🇽 墨西哥（蒙特雷）", tz:"America/Monterrey", sunThu:false}
  ];
  function drawClocks(){
    var grid = document.getElementById("clockGrid");
    if(!grid) return;
    var now = new Date();
    grid.innerHTML = ZONES.map(function(z){
      var hh=0, mm="00", wd="Mon", timeStr="--:--";
      try {
        var parts = new Intl.DateTimeFormat("en-US", {timeZone:z.tz, hour12:false, weekday:"short", hour:"2-digit", minute:"2-digit"}).formatToParts(now);
        parts.forEach(function(p){ if(p.type==="hour") hh=parseInt(p.value,10)%24; if(p.type==="minute") mm=p.value; if(p.type==="weekday") wd=p.value; });
        timeStr = (hh<10?"0":"")+hh+":"+mm;
      } catch(e){}
      var isWeekend = z.sunThu ? (wd==="Fri"||wd==="Sat") : (wd==="Sat"||wd==="Sun");
      var stCls="st-off", stTxt="🌙 已下班（发邮件定时）";
      if(isWeekend){ stCls="st-off"; stTxt="🏖️ 当地周末休息"; }
      else if(hh>=9 && hh<18){ stCls="st-open"; stTxt="🟢 上班中（适合 WhatsApp/电话）"; }
      else if(hh===8){ stCls="st-mid"; stTxt="🟡 即将上班"; }
      else if(hh===18){ stCls="st-mid"; stTxt="🟡 临近下班"; }
      return '<div class="clock-item"><div class="clock-top"><span>'+z.label+'</span><span>'+wd+'</span></div>'
        + '<div class="clock-time">'+timeStr+'</div><div class="clock-st '+stCls+'">'+stTxt+'</div></div>';
    }).join("");
  }
  drawClocks();
  setInterval(drawClocks, 60000);
})();

/* ===== Live Multi-Currency FX Converter (17 Currencies, Zero-Key API + Offline Fallback) ===== */
(function(){
  var FX_LIST = [
    ["USD","🇺🇸 美元 USD","$"],["CNY","🇨🇳 人民币 CNY","¥"],["EUR","🇪🇺 欧元 EUR","€"],
    ["VND","🇻🇳 越南盾 VND","₫"],["IDR","🇮🇩 印尼盾 IDR","Rp"],["THB","🇹🇭 泰铢 THB","฿"],
    ["SAR","🇸🇦 沙特里亚尔 SAR","SAR"],["AED","🇦🇪 阿联酋迪拉姆 AED","AED"],["MXN","🇲🇽 墨西哥比索 MXN","MX$"],
    ["BRL","🇧🇷 巴西雷亚尔 BRL","R$"],["CLP","🇨🇱 智利比索 CLP","CLP"],["NGN","🇳🇬 尼日利亚奈拉 NGN","₦"],
    ["ZAR","🇿🇦 南非兰特 ZAR","R"],["INR","🇮🇳 印度卢比 INR","₹"],["RUB","🇷🇺 俄罗斯卢布 RUB","₽"],
    ["GBP","🇬🇧 英镑 GBP","£"],["JPY","🇯🇵 日元 JPY","¥"]
  ];
  // Built-in 2026-12-04 benchmark fallback (USD base) — overridden immediately by same-origin daily radar_feed.fxRates when present
  var ratesUsd = {
    USD:1, CNY:6.6735, EUR:0.9241, VND:26231, IDR:18438, THB:33.84, SAR:3.75, AED:3.6725,
    MXN:19.68, BRL:5.62, CLP:1022, NGN:1366, ZAR:17.37, INR:93.09, RUB:82.72, GBP:0.7709, JPY:160.74
  };
  var sameOriginFxApplied = false;
  var sameOriginFxLabel = "";
  var fxFrom = document.getElementById("fxFrom"), fxTo = document.getElementById("fxTo");
  if(!fxFrom || !fxTo) return;
  FX_LIST.forEach(function(item){
    var o1 = document.createElement("option"); o1.value = item[0]; o1.textContent = item[1]; fxFrom.appendChild(o1);
    var o2 = document.createElement("option"); o2.value = item[0]; o2.textContent = item[1]; fxTo.appendChild(o2);
  });
  fxFrom.value = "USD"; fxTo.value = "CNY";

  function fmtCur(v, code){
    var big = (code==="VND"||code==="IDR"||code==="CLP"||code==="NGN"||code==="JPY");
    return v.toLocaleString("en-US", {minimumFractionDigits: big?0:2, maximumFractionDigits: big?0:2}) + " " + code;
  }
  function readClampedFxBuf(notifyIfClamped){
    var el = document.getElementById("fxBuf");
    var raw = parseFloat(el ? el.value : "0.08");
    if(isNaN(raw)) raw = 0;
    var clamped = Math.min(0.5, Math.max(0, raw));
    if(clamped !== raw){
      if(el) el.value = clamped.toFixed(2);
      if(notifyIfClamped) showToast("结汇安全缓冲已强制限制在 0.00 ~ 0.50 RMB 安全范围");
    }
    return clamped;
  }
  function renderFx(ev){
    var amtEl = document.getElementById("fxAmt");
    var rawAmt = parseFloat(amtEl ? amtEl.value : "0");
    var amt = isNaN(rawAmt) ? 0 : Math.max(0, rawAmt);
    if(rawAmt < 0 && amtEl && ev && ev.type === "change"){
      amtEl.value = "0";
      showToast("换算金额不能为负数，已自动归零");
    }
    var f = fxFrom.value, t = fxTo.value;
    var rf = ratesUsd[f] || 1, rt = ratesUsd[t] || 1;
    var cross = rt / rf;
    var out = amt * cross;
    var buf = readClampedFxBuf(Boolean(ev && ev.type === "change"));
    var usdCny = ratesUsd.CNY || 6.6735;
    var safeUsdCny = Math.max(1, usdCny - buf);
    var eurCny = (ratesUsd.CNY || 6.6735) / (ratesUsd.EUR || 0.9241);

    document.getElementById("fxResLabel").textContent = amt.toLocaleString("en-US") + " " + f + " 换算结果";
    document.getElementById("fxResMain").textContent = fmtCur(out, t);
    document.getElementById("fxResRate").textContent = "参考汇率：1 " + f + " = " + (cross>=100?cross.toFixed(1):cross.toFixed(4)) + " " + t + " ｜ 1 " + t + " = " + ((1/cross)>=100?(1/cross).toFixed(1):(1/cross).toFixed(4)) + " " + f;
    document.getElementById("fxUsdCny").textContent = "1 USD = ¥" + usdCny.toFixed(4);
    document.getElementById("fxSafeCny").textContent = "安全报价汇率（−" + buf.toFixed(2) + "）：¥" + safeUsdCny.toFixed(4);
    document.getElementById("fxEurCny").textContent = "1 EUR = ¥" + eurCny.toFixed(4);
    document.getElementById("fxUsdEur").textContent = "1 USD = " + (ratesUsd.EUR||0.925).toFixed(4) + " EUR";

    var quickCodes = ["CNY","EUR","VND","IDR","THB","SAR","AED","MXN","BRL","CLP","ZAR","INR"];
    document.getElementById("fxQuickGrid").innerHTML = quickCodes.map(function(code){
      var val = ratesUsd[code] || 1;
      var meta = FX_LIST.filter(function(x){ return x[0]===code; })[0];
      var lbl = meta ? meta[1].replace(" "+code,"") : code;
      var numStr = val >= 100 ? Math.round(val).toLocaleString("en-US") : val.toFixed(2);
      return '<div style="padding:6px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);font-size:12px;cursor:pointer" data-fxpick="'+code+'">'
        + '<div style="color:var(--muted);font-weight:700">'+lbl+'</div>'
        + '<div style="font-weight:900;color:var(--ink);margin-top:2px">1 USD = '+numStr+' '+code+'</div></div>';
    }).join("");
  }

  var curFxSourceLabel = "2026-12 基准 6.67";
  var curFxSourceLevel = "warn";
  function setQcFxSourceTag(label, level){
    curFxSourceLabel = label;
    curFxSourceLevel = level || "warn";
    var tag = document.getElementById("qcFxSourceTag");
    if(!tag) return;
    tag.textContent = label;
    tag.className = "fx-src-pill" + (level === "live" ? " live" : (level === "warn" ? " warn" : ""));
  }
  function applySameOriginFx(fxObj, fxDate){
    if(!fxObj || typeof fxObj !== "object" || !fxObj.CNY) return false;
    var cnt = 0;
    Object.keys(ratesUsd).forEach(function(k){
      var v = Number(fxObj[k]);
      if(isFinite(v) && v > 0){ ratesUsd[k] = v; cnt++; }
    });
    if(!cnt) return false;
    sameOriginFxApplied = true;
    sameOriginFxLabel = String(fxDate || "今日同源");
    var badge = document.getElementById("fxStatusBadge");
    if(badge && curFxSourceLevel !== "live"){
      badge.innerHTML = '<i class="sd-g"></i>每日同源参考汇率（免外网直连 · ' + esc(sameOriginFxLabel) + '）';
    }
    renderFx();
    autoSyncQuoteFx("每日同源安全价 · " + sameOriginFxLabel, "live");
    return true;
  }
  window.friesgoApplySameOriginFx = applySameOriginFx;

  var fxReqSeq = 0;
  function fetchLiveRates(notify){
    var myFxSeq = ++fxReqSeq;
    var badge = document.getElementById("fxStatusBadge");
    if(!sameOriginFxApplied) badge.innerHTML = '<i class="sd-n"></i>正在拉取最新国际实时汇率…';
    if(typeof fetch !== "function"){
      if(!sameOriginFxApplied){
        badge.innerHTML = '<i class="sd-y"></i>2026-12 内置离线参考基准（非实时牌价，正式报价请联网刷新或按银行牌价手填）';
        if(!qcFxTouched) setQcFxSourceTag("2026-12 离线基准 · 请联网或手填", "warn");
      }
      renderFx();
      return;
    }
    fetch("https://open.er-api.com/v6/latest/USD")
      .then(function(r){ if(!r.ok) throw new Error(r.status); return r.json(); })
      .then(function(j){
        if(myFxSeq !== fxReqSeq) return;
        if(j && j.rates && j.rates.CNY){
          Object.keys(ratesUsd).forEach(function(k){ if(j.rates[k]) ratesUsd[k] = j.rates[k]; });
          var upd = j.time_last_update_utc ? String(j.time_last_update_utc).slice(0,16) : "刚刚";
          badge.innerHTML = '<i class="sd-g"></i>实时汇率已更新（open.er-api · ' + esc(upd) + '）';
          try { localStorage.setItem("friesgo_fx_cache", JSON.stringify({rates:ratesUsd, ts:upd})); } catch(e){}
          renderFx();
          autoSyncQuoteFx("实时安全价 · " + upd, "live");
          if(notify) showToast("已刷新 17 国实时汇率（USD/CNY = " + ratesUsd.CNY.toFixed(4) + "）");
        } else throw new Error("bad data");
      })
      .catch(function(){
        if(myFxSeq !== fxReqSeq) return;
        fetch("https://api.frankfurter.app/latest?from=USD")
          .then(function(r){ return r.json(); })
          .then(function(j2){
            if(myFxSeq !== fxReqSeq) return;
            if(j2 && j2.rates && j2.rates.CNY){
              Object.keys(j2.rates).forEach(function(k){ if(ratesUsd[k]!=null) ratesUsd[k] = j2.rates[k]; });
              var d2 = j2.date || "最新";
              badge.innerHTML = '<i class="sd-g"></i>欧洲央行参考汇率（' + esc(d2) + '，其余用 2026-12 基准）';
              renderFx();
              autoSyncQuoteFx("欧央行安全价 · " + d2, "live");
              if(notify) showToast("已刷新主流币种参考汇率");
            } else throw new Error("fail2");
          })
          .catch(function(){
            if(myFxSeq !== fxReqSeq) return;
            if(sameOriginFxApplied){
              badge.innerHTML = '<i class="sd-g"></i>每日同源参考汇率（免外网直连 · ' + esc(sameOriginFxLabel) + '）';
              renderFx();
              if(notify) showToast("外网汇率源暂不可达，已使用今日同源汇率（USD/CNY = " + ratesUsd.CNY.toFixed(4) + "）");
              return;
            }
            try {
              var cached = JSON.parse(localStorage.getItem("friesgo_fx_cache") || "null");
              if(cached && cached.rates){
                ratesUsd = Object.assign(ratesUsd, cached.rates);
                var cts = cached.ts || "上次在线";
                badge.innerHTML = '<i class="sd-y"></i>缓存汇率（' + esc(cts) + '，非实时牌价，联网可刷新）';
                renderFx();
                autoSyncQuoteFx("缓存安全价 · " + cts, "warn");
                return;
              }
            } catch(e){}
            badge.innerHTML = '<i class="sd-y"></i>2026-12 内置离线参考基准（非实时牌价，正式报价请联网刷新或按银行牌价手填）';
            if(!qcFxTouched) setQcFxSourceTag("2026-12 基准 6.67（未联网）", "warn");
            renderFx();
          });
      });
  }

  ["fxAmt","fxFrom","fxTo","fxBuf"].forEach(function(id){
    var el = document.getElementById(id);
    if(el){ el.addEventListener("input", renderFx); el.addEventListener("change", renderFx); }
  });
  document.getElementById("btnFxSwap").addEventListener("click", function(){
    var tmp = fxFrom.value; fxFrom.value = fxTo.value; fxTo.value = tmp; renderFx();
  });
  document.getElementById("btnFxCopy").addEventListener("click", function(){
    var txt = document.getElementById("fxResLabel").textContent + " = " + document.getElementById("fxResMain").textContent + " (" + document.getElementById("fxResRate").textContent + ")";
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function(){ showToast("已复制汇率换算结果"); });
    else showToast(txt);
  });
  // 报价器的「核算汇率」默认值是静态占位（7.15）；拿到实时/缓存汇率后，若业务员尚未手动改过，自动换成安全结汇价，避免按过时汇率算利润
  var qcFxTouched = false;
  window.friesgoMarkQuoteFxTouched = function(){
    qcFxTouched = true;
    setQcFxSourceTag("已手动填写", "info");
  };
  (function(){
    var q = document.getElementById("qcFx");
    if(q) q.addEventListener("input", function(e){
      if(e.isTrusted){
        qcFxTouched = true;
        setQcFxSourceTag("已手动填写", "info");
      }
    });
  })();
  function autoSyncQuoteFx(srcLabel, srcLevel){
    var q = document.getElementById("qcFx");
    if(!q || qcFxTouched || !ratesUsd.CNY) return;
    var buf = readClampedFxBuf(false);
    var safe = Math.max(1, ratesUsd.CNY - buf).toFixed(2);
    if(srcLabel) setQcFxSourceTag(srcLabel, srcLevel);
    if(q.value === safe) return;
    q.value = safe;
    q.dispatchEvent(new Event("input"));
  }
  window.friesgoAutoSyncQuoteFx = autoSyncQuoteFx;
  document.getElementById("btnSyncFxToQuote").addEventListener("click", function(){
    var buf = readClampedFxBuf(true);
    var safeRate = Math.max(1, (ratesUsd.CNY || 6.6735) - buf);
    var qcFxEl = document.getElementById("qcFx");
    if(qcFxEl){
      qcFxEl.value = safeRate.toFixed(2);
      qcFxEl.dispatchEvent(new Event("input"));
      setQcFxSourceTag(curFxSourceLevel === "live" ? "套用汇率器实时安全价" : "套用汇率器（非实时基准）", curFxSourceLevel === "live" ? "live" : "warn");
      showToast("已将安全结汇汇率 " + safeRate.toFixed(2) + " 填入下方报价器！");
    }
  });
  document.getElementById("btnRefreshFx").addEventListener("click", function(){ fetchLiveRates(true); });
  document.getElementById("fxQuickGrid").addEventListener("click", function(e){
    var card = e.target.closest("[data-fxpick]"); if(!card) return;
    fxFrom.value = "USD"; fxTo.value = card.getAttribute("data-fxpick"); renderFx();
  });
  var inlineFx = window.RADAR_FEED_INLINE && window.RADAR_FEED_INLINE.fxRates;
  if(inlineFx && inlineFx.CNY){
    applySameOriginFx(inlineFx, window.RADAR_FEED_INLINE.fxDate || window.RADAR_FEED_INLINE.updatedDate || "今日同源");
  } else {
    try {
      var bootCache = JSON.parse(localStorage.getItem("friesgo_fx_cache") || "null");
      if(bootCache && bootCache.rates && bootCache.rates.CNY){
        ratesUsd = Object.assign(ratesUsd, bootCache.rates);
        setQcFxSourceTag("缓存安全价 · " + (bootCache.ts || "上次在线"), "warn");
      }
    } catch(e){}
  }
  renderFx();
  fetchLiveRates(false);
})();

/* ===== Unified Overseas Country Grouping, Quick-Search, Hub Cities & Cross-Jump Guard ===== */
window.FG_GEO = (function(){
  var EXTRA_CN = {
    "Oman":"阿曼","Ghana":"加纳","Bangladesh":"孟加拉国",
    "Cameroon":"喀麦隆","Democratic Republic of the Congo":"刚果（金）","Solomon Islands":"所罗门群岛",
    "Vanuatu":"瓦努阿图","Burundi":"布隆迪","Guinea-Bissau":"几内亚比绍","Tuvalu":"图瓦卢",
    "West Bank and Gaza":"巴勒斯坦地区","Cote d'Ivoire":"科特迪瓦","Zambia":"赞比亚","Zimbabwe":"津巴布韦",
    "Sudan":"苏丹","South Sudan":"南苏丹","Somalia":"索马里","Djibouti":"吉布提","Chad":"乍得",
    "Gabon":"加蓬","Guinea":"几内亚","Sierra Leone":"塞拉利昂","Benin":"贝宁","Eswatini":"斯威士兰",
    "Tajikistan":"塔吉克斯坦","Turkmenistan":"土库曼斯坦"
  };
  var EXTRA_SELECT_MARKETS = [
    { country: "Oman", region: "Western Asia" },
    { country: "Bangladesh", region: "South Asia" },
    { country: "Ghana", region: "Western Africa" }
  ];
  Object.keys(EXTRA_CN).forEach(function(k){ if(!CN[k]) CN[k] = EXTRA_CN[k]; });

  var HUB_CITIES = {
    "United States":"Houston","Canada":"Toronto","Mexico":"Monterrey","Brazil":"Sao Paulo",
    "Argentina":"Buenos Aires","Chile":"Santiago","Colombia":"Bogota","Peru":"Lima",
    "Ecuador":"Guayaquil","Guatemala":"Guatemala City","Costa Rica":"San Jose","Panama":"Panama City",
    "Dominican Republic":"Santo Domingo","Uruguay":"Montevideo","Honduras":"San Pedro Sula",
    "El Salvador":"San Salvador","Nicaragua":"Managua","Guyana":"Georgetown","Jamaica":"Kingston",
    "Trinidad and Tobago":"Port of Spain","Bahamas":"Nassau","Suriname":"Paramaribo","Barbados":"Bridgetown",
    "Belize":"Belize City","Bermuda":"Hamilton","Antigua and Barbuda":"St. John's","Grenada":"St. George's",
    "Cayman Islands":"George Town","Montserrat":"Brades",
    "Vietnam":"Ho Chi Minh City","Indonesia":"Jakarta","Thailand":"Bangkok","Malaysia":"Kuala Lumpur",
    "Singapore":"Jurong","Philippines":"Manila","Cambodia":"Phnom Penh","Myanmar":"Yangon",
    "Brunei":"Bandar Seri Begawan","India":"Pune","Pakistan":"Karachi","Bangladesh":"Dhaka",
    "Sri Lanka":"Colombo","Maldives":"Male",
    "Saudi Arabia":"Dammam","United Arab Emirates":"Dubai","Qatar":"Doha","Kuwait":"Kuwait City",
    "Iraq":"Baghdad","Oman":"Muscat","Bahrain":"Manama","Jordan":"Amman","Lebanon":"Beirut",
    "Israel":"Haifa","Iran":"Tehran","Yemen":"Aden","West Bank and Gaza":"Ramallah",
    "Turkey (Türkiye)":"Istanbul","Egypt":"Cairo","Morocco":"Casablanca","Algeria":"Algiers","Tunisia":"Tunis",
    "South Africa":"Johannesburg","Nigeria":"Lagos","Kenya":"Nairobi","Angola":"Luanda",
    "Tanzania":"Dar es Salaam","Ethiopia":"Addis Ababa","Ghana":"Accra","Uganda":"Kampala",
    "Senegal":"Dakar","Mozambique":"Maputo","Namibia":"Windhoek","Mauritania":"Nouakchott",
    "Burkina Faso":"Ouagadougou","Mali":"Bamako","Botswana":"Gaborone","Mauritius":"Port Louis",
    "Rwanda":"Kigali","Madagascar":"Antananarivo","Liberia":"Monrovia","Malawi":"Lilongwe",
    "Togo":"Lome","Lesotho":"Maseru","Niger":"Niamey","Seychelles":"Victoria","Cabo Verde":"Praia",
    "Gambia":"Banjul","Comoros":"Moroni","Sao Tome and Principe":"Sao Tome","Congo Republic":"Pointe-Noire",
    "Central African Republic":"Bangui","Cameroon":"Douala","Democratic Republic of the Congo":"Kinshasa",
    "Burundi":"Bujumbura","Guinea-Bissau":"Bissau","Cote d'Ivoire":"Abidjan","Zambia":"Lusaka",
    "Zimbabwe":"Harare","Sudan":"Port Sudan","South Sudan":"Juba","Somalia":"Mogadishu",
    "Djibouti":"Djibouti","Chad":"N'Djamena","Gabon":"Libreville","Guinea":"Conakry",
    "Sierra Leone":"Freetown","Benin":"Cotonou","Eswatini":"Manzini",
    "Russia":"Moscow","Kazakhstan":"Almaty","Uzbekistan":"Tashkent","Azerbaijan":"Baku",
    "Georgia":"Tbilisi","Armenia":"Yerevan","Belarus":"Minsk","Ukraine":"Kyiv","Moldova":"Chisinau",
    "Kyrgyz Republic":"Bishkek","Tajikistan":"Dushanbe","Turkmenistan":"Ashgabat",
    "Poland":"Warsaw","Czechia":"Prague","Hungary":"Budapest","Romania":"Bucharest",
    "Slovakia":"Bratislava","Bulgaria":"Sofia","Serbia":"Belgrade","Croatia":"Zagreb",
    "Slovenia":"Ljubljana","Lithuania":"Vilnius","Latvia":"Riga","Estonia":"Tallinn",
    "North Macedonia":"Skopje","Albania":"Tirana","Montenegro":"Podgorica","Bosnia and Herzegovina":"Sarajevo",
    "Germany":"Hamburg","United Kingdom":"Birmingham","France":"Lyon","Netherlands":"Rotterdam",
    "Italy":"Milan","Spain":"Barcelona","Belgium":"Antwerp","Sweden":"Gothenburg","Austria":"Vienna",
    "Switzerland":"Zurich","Ireland":"Dublin","Denmark":"Copenhagen","Norway":"Oslo","Portugal":"Lisbon",
    "Finland":"Helsinki","Greece":"Athens","Luxembourg":"Luxembourg","Iceland":"Reykjavik",
    "Malta":"Valletta","Cyprus":"Limassol","Andorra":"Andorra la Vella",
    "South Korea":"Busan","Japan":"Osaka","Hong Kong SAR":"Hong Kong","Taiwan (Other Asia nes)":"Kaohsiung",
    "Macao":"Macau","Australia":"Perth","New Zealand":"Auckland","Papua New Guinea":"Lae",
    "Fiji":"Suva","French Polynesia":"Papeete","Samoa":"Apia","Solomon Islands":"Honiara",
    "Vanuatu":"Port Vila","Tuvalu":"Funafuti"
  };

  var MACRO_GROUPS = [
    { label:"东南亚与南亚（越/印尼/泰/马/菲/印等）", match:function(d){ return d.region==="Southeast Asia" || d.region==="South Asia"; }, boost:{"Vietnam":1e9,"Indonesia":9e8,"Thailand":8e8,"Malaysia":7e8,"Philippines":6e8,"India":5e8} },
    { label:"拉美与北美（墨西哥/巴西/智利/秘鲁/美加等）", match:function(d){ return d.region==="North America" || d.region==="Central America" || d.region==="South America" || d.region==="Caribbean"; }, boost:{"Mexico":1e9,"Brazil":9e8,"Chile":8e8,"Peru":7e8,"Colombia":6e8,"Argentina":5e8,"United States":4e8} },
    { label:"中东与北非（沙特/阿联酋/埃及/摩洛哥/卡塔尔等）", match:function(d){ return (d.region==="Western Asia" && d.country!=="Turkey (Türkiye)") || d.region==="Northern Africa"; }, boost:{"Saudi Arabia":1e9,"United Arab Emirates":9e8,"Egypt":8e8,"Iraq":7e8,"Qatar":6e8,"Morocco":5e8,"Algeria":4e8} },
    { label:"撒哈拉以南非洲（南非/尼日利亚/肯尼亚/安哥拉等）", match:function(d){ return d.region==="Southern Africa" || d.region==="Western Africa" || d.region==="Eastern Africa" || d.region==="Central Africa" || d.region==="Indian Ocean"; }, boost:{"South Africa":1e9,"Nigeria":9e8,"Kenya":8e8,"Tanzania":7e8,"Angola":6e8} },
    { label:"中亚、俄语区与中东欧（土耳其/俄罗斯/哈萨克/乌兹别克/波兰等）", match:function(d){ return d.country==="Turkey (Türkiye)" || d.region==="Central Asia" || d.region==="Caucasus" || d.region==="Eastern Europe" || d.region==="Central Europe" || d.region==="Southeast Europe"; }, boost:{"Turkey (Türkiye)":1e9,"Russia":9e8,"Kazakhstan":8e8,"Uzbekistan":7e8,"Poland":6e8} },
    { label:"西欧、日韩澳新与其他地区", match:function(){ return true; }, boost:{"Germany":1e9,"Australia":9e8,"United Kingdom":8e8} }
  ];

  function populateCountrySelect(sel, defaultVal){
    if(!sel) return;
    sel.innerHTML = "";
    var used = {};
    var seenInData = {};
    var pool = DATA.filter(function(d){
      if(d.country === "China") return false;
      seenInData[d.country] = 1;
      return true;
    });
    EXTRA_SELECT_MARKETS.forEach(function(em){
      if(!seenInData[em.country]) pool.push(em);
    });
    MACRO_GROUPS.forEach(function(g){
      var list = pool.filter(function(d){ return !used[d.country] && g.match(d); });
      if(!list.length) return;
      list.forEach(function(d){ used[d.country] = 1; });
      list.sort(function(a,b){
        var ba = (g.boost && g.boost[a.country]) || 0;
        var bb = (g.boost && g.boost[b.country]) || 0;
        if(ba !== bb) return bb - ba;
        return (effImpM(b)||0) - (effImpM(a)||0);
      });
      var og = document.createElement("optgroup");
      og.label = g.label;
      list.forEach(function(d){
        var o = document.createElement("option");
        o.value = d.country;
        o.textContent = (CN[d.country]||d.country) + " (" + d.country + ")";
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    sel.value = defaultVal || "Vietnam";
  }

  function attachQuickFilter(sel){
    if(!sel || !sel.parentNode || sel._hasQuickFilter) return;
    sel._hasQuickFilter = true;
    var inp = document.createElement("input");
    inp.type = "search";
    inp.placeholder = "搜国家中/英文（如：越南 / Mexico）";
    inp.setAttribute("aria-label", "快速搜索国家");
    inp.style.cssText = "width:100%;min-height:30px;padding:3px 9px;margin-bottom:5px;border:1px dashed var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12px";
    var hint = document.createElement("div");
    hint.className = "qf-nomatch-hint";
    hint.setAttribute("role", "status");
    hint.setAttribute("aria-live", "polite");
    hint.hidden = true;
    hint.style.cssText = "font-size:11.5px;color:var(--danger);margin:-2px 0 6px;line-height:1.45;font-weight:700";
    sel.parentNode.insertBefore(inp, sel);
    sel.parentNode.insertBefore(hint, sel);
    inp.addEventListener("input", function(){
      var rawQ = inp.value.trim();
      var q = rawQ.toLowerCase();
      if(!q){
        hint.hidden = true;
        hint.textContent = "";
        hint.removeAttribute("data-qf-nomatch");
        return;
      }
      var best = null, bestScore = -1;
      for(var i = 0; i < sel.options.length; i++){
        var o = sel.options[i];
        var v = o.value.toLowerCase(), t = o.textContent.toLowerCase();
        var cnOnly = (CN[o.value] || "").toLowerCase();
        var sc = -1;
        if(cnOnly === q || v === q) sc = 100;
        else if(cnOnly.indexOf(q) === 0 || v.indexOf(q) === 0) sc = 80;
        else if(t.indexOf(q) >= 0) sc = 50;
        if(sc > bestScore){ bestScore = sc; best = o.value; }
      }
      if(!best){
        Object.keys(EXTRA_CN).forEach(function(k){
          if(EXTRA_CN[k].indexOf(q) >= 0 || k.toLowerCase().indexOf(q) >= 0) best = k;
        });
      }
      if(best){
        hint.hidden = true;
        hint.textContent = "";
        hint.removeAttribute("data-qf-nomatch");
        selectOrAppendCountry(sel, best);
      } else {
        var curOpt = sel.options[sel.selectedIndex];
        var curLbl = curOpt ? curOpt.textContent : (sel.value || "未选择");
        hint.textContent = "⚠️ 未找到「" + rawQ + "」，当前仍为：" + curLbl;
        hint.setAttribute("data-qf-nomatch", "1");
        hint.hidden = false;
      }
    });
  }

  function isGenericRegion(raw){
    var s = String(raw || "").trim();
    if(!s) return true;
    return /^(global|world|your region|southeast asia|middle east|latin america|africa|europe|eastern and southern africa|western and central africa|eastern africa|western africa|全球|全球多国|全球新兴市场)$/i.test(s);
  }

  function selectOrAppendCountry(sel, rawCountry, allowGenericOption){
    if(!sel) return {ok:false, generic:true, value:""};
    var raw = String(rawCountry || "").trim();
    if(isGenericRegion(raw)){
      if(allowGenericOption){
        var genVal = "your region";
        var exGen = Array.prototype.filter.call(sel.options, function(o){ return o.value === genVal; })[0];
        if(!exGen){
          exGen = document.createElement("option");
          exGen.value = genVal;
          exGen.textContent = "全球/区域通用 (your region)";
          sel.insertBefore(exGen, sel.firstChild);
        }
        sel.value = genVal;
        sel.dispatchEvent(new Event("change"));
      }
      return {ok:false, generic:true, value:"your region"};
    }
    var resolved = (typeof resolveCountryEn === "function" && resolveCountryEn(raw)) || raw;
    var low = resolved.toLowerCase();
    var matched = "";
    for(var i = 0; i < sel.options.length; i++){
      var ov = sel.options[i].value;
      if(ov.toLowerCase() === low){ matched = ov; break; }
    }
    if(!matched){
      var aliases = {"turkey":"Turkey (Türkiye)","türkiye":"Turkey (Türkiye)","uae":"United Arab Emirates","hong kong":"Hong Kong SAR","taiwan":"Taiwan (Other Asia nes)","kyrgyzstan":"Kyrgyz Republic","drc":"Democratic Republic of the Congo","dr congo":"Democratic Republic of the Congo","ivory coast":"Cote d'Ivoire"};
      if(aliases[low]) matched = aliases[low];
    }
    if(matched && Array.prototype.some.call(sel.options, function(o){ return o.value === matched; })){
      sel.value = matched;
      sel.dispatchEvent(new Event("change"));
      return {ok:true, generic:false, value:matched, cn:CN[matched]||matched};
    }
    var targetVal = matched || resolved;
    var dynGroup = sel.querySelector("optgroup[data-dyn='1']");
    if(!dynGroup){
      dynGroup = document.createElement("optgroup");
      dynGroup.label = "其他国家 / 世行项目地区";
      dynGroup.setAttribute("data-dyn", "1");
      sel.appendChild(dynGroup);
    }
    var newOpt = document.createElement("option");
    newOpt.value = targetVal;
    newOpt.textContent = (CN[targetVal] ? (CN[targetVal] + " (" + targetVal + ")") : targetVal);
    dynGroup.appendChild(newOpt);
    sel.value = targetVal;
    sel.dispatchEvent(new Event("change"));
    return {ok:true, generic:false, value:targetVal, cn:CN[targetVal]||targetVal};
  }

  function hubCity(countryEn){
    var c = String(countryEn || "").trim();
    if(HUB_CITIES[c]) return HUB_CITIES[c];
    if(typeof COUNTRY_META !== "undefined" && COUNTRY_META[c] && COUNTRY_META[c].hub){
      return COUNTRY_META[c].hub.replace(/\s+(industrial|zone|park|port|freezone).*$/i, "").trim();
    }
    return c || "Industrial Zone";
  }

  function cleanCountryForPitch(countryEn){
    var c = String(countryEn || "").trim();
    if(!c || isGenericRegion(c)) return "your region";
    var map = {
      "Turkey (Türkiye)": "Turkey",
      "Taiwan (Other Asia nes)": "Taiwan",
      "Hong Kong SAR": "Hong Kong",
      "Macao": "Macau",
      "Kyrgyz Republic": "Kyrgyzstan",
      "Congo Republic": "Republic of the Congo"
    };
    if(map[c]) return map[c];
    return c.replace(/\s*\([^)]*\)/g, "").trim();
  }

  function ensureEnglishProd(prodStr){
    var s = String(prodStr || "").trim();
    if(!s) return "industrial equipment";
    if(!/[\u4e00-\u9fff]/.test(s)) return s;
    var rules = [
      [/钢结构|厂房|仓库|彩钢|屋面|檩条/, "prefabricated steel structures & roofing panels"],
      [/紧固件|螺栓|锚栓/, "high-strength structural bolts & fasteners"],
      [/渣浆泵|矿用泵/, "heavy-duty mining slurry pumps"],
      [/灌溉泵|深井泵|潜水泵/, "deep-well & solar/diesel irrigation pumps"],
      [/水泵|离心泵|排涝泵|排水泵|泵/, "industrial centrifugal & dewatering pumps"],
      [/阀门|闸阀|蝶阀|止回阀|球阀/, "industrial valves"],
      [/钢管|管道|法兰|管件/, "steel pipes, flanges & pipe fittings"],
      [/电缆|电线/, "power & control cables"],
      [/变压器|开关柜|配电|稳压/, "transformers & LV/MV switchgear"],
      [/发电机|备电|柴油机/, "backup diesel generator sets"],
      [/光伏|太阳能|储能/, "solar PV mounting & hybrid power systems"],
      [/农机|拖拉机|粮仓|冷库/, "agricultural machinery & farm equipment"],
      [/空压机|风机/, "industrial air compressors & blowers"],
      [/机床|机械|选矿|矿机/, "industrial & engineering machinery"],
      [/五金|工具/, "industrial hardware & tools"]
    ];
    var picked = [];
    rules.forEach(function(pair){
      if(pair[0].test(s) && picked.indexOf(pair[1]) < 0) picked.push(pair[1]);
    });
    if(!picked.length) return "industrial valves, water pumps, steel structures & power cables";
    var top = picked.slice(0, 3);
    return top.length === 1 ? top[0] : (top.slice(0, -1).join(", ") + " & " + top[top.length - 1]);
  }

  function listAllCountries(){
    var seen = Object.create(null);
    var out = [];
    (Array.isArray(DATA) ? DATA : []).concat(EXTRA_SELECT_MARKETS || []).forEach(function(row){
      if(!row || !row.country) return;
      var k = String(row.country).trim();
      if(!k || seen[k.toLowerCase()]) return;
      seen[k.toLowerCase()] = 1;
      out.push({ country: k, cn: CN[k] || k, region: row.region || "" });
    });
    return out;
  }

  return {
    populateCountrySelect: populateCountrySelect,
    attachQuickFilter: attachQuickFilter,
    selectOrAppendCountry: selectOrAppendCountry,
    hubCity: hubCity,
    cleanCountryForPitch: cleanCountryForPitch,
    ensureEnglishProd: ensureEnglishProd,
    isGenericRegion: isGenericRegion,
    listAllCountries: listAllCountries
  };
})();

/* ===== Outreach Tab: 6-Channel Lead Finder + Quote Calculator + Multilingual Email Generator ===== */
window.FG_CORE.safeInit("OutreachQuoteEmail", function(){
  var lfSel = document.getElementById("lfCountry");
  var emSel = document.getElementById("emCountry");
  var qcSel = document.getElementById("qcCountry");
  [lfSel, emSel, qcSel].forEach(function(sel){
    window.FG_GEO.populateCountrySelect(sel, "Vietnam");
    window.FG_GEO.attachQuickFilter(sel);
  });

  function formatLeadTile(l, idx){
    var lbl = String(l.label || "");
    var sub = "直达精准买家检索结果";
    var grp = "project";
    var isPrimary = idx < 2;
    if(lbl.indexOf("本地域名") >= 0){ grp = "channel"; sub = "锁定目标国后缀找进口商与批发商"; }
    else if(lbl.indexOf("Google Maps") >= 0){ grp = "channel"; sub = "工业园区实地五金机电与工程商户"; }
    else if(lbl.indexOf("竞品官网") >= 0){ grp = "channel"; sub = "截取同行已公开的当地授权代理"; }
    else if(l.track === "native_dist" || lbl.indexOf("本土经销商") >= 0){ grp = "channel"; sub = "原生当地语种深挖本土渠道商"; }
    else if(lbl.indexOf("硬核工程论坛") >= 0){ grp = "project"; sub = "Eng-Tips / Control.com 替代件求购"; isPrimary = true; }
    else if(lbl.indexOf("EPC") >= 0 || lbl.indexOf("招标") >= 0){ grp = "project"; sub = "工程总包商与项目招投标线索"; }
    else if(lbl.indexOf("ImportYeti") >= 0){ grp = "project"; sub = "查美国海关提单与真实出货记录"; }
    else if(lbl.indexOf("LinkedIn") >= 0){ grp = "project"; sub = "按国家与产品直搜采购负责人"; }
    else if(l.track === "native_epc" || lbl.indexOf("本土招标") >= 0){ grp = "project"; sub = "原生当地语种深挖工程与投标方"; }
    var html = '<a class="lf-tile'+(isPrimary?' is-primary':'')+'" target="_blank" rel="noopener" href="'+esc(l.url)+'">'
      + '<span class="lf-tile-main"><span class="lf-tile-title">'+esc(lbl)+'</span><span class="lf-tile-sub">'+esc(sub)+'</span></span>'
      + '<span class="lf-tile-arr" aria-hidden="true">↗</span></a>';
    return { grp: grp, html: html };
  }

  function updateLF(){
    var c = lfSel.value;
    var customVal = document.getElementById("lfCustom").value.trim();
    var prod = customVal || document.getElementById("lfPreset").value;
    var links = buildLeadUrls(c, prod);
    var chTiles = [], pjTiles = [];
    links.forEach(function(l, i){
      var t = formatLeadTile(l, i);
      if(t.grp === "channel") chTiles.push(t.html);
      else pjTiles.push(t.html);
    });
    document.getElementById("lfButtons").innerHTML =
      '<div><div class="lf-group-head">① 找当地经销商与渠道</div><div class="lf-tile-grid">'+chTiles.join("")+'</div></div>'
      + '<div><div class="lf-group-head">② 找工程项目、论坛求购与提单</div><div class="lf-tile-grid">'+pjTiles.join("")+'</div></div>';
    var roleSel = document.getElementById("lfRoleSel");
    var roleBtns = document.getElementById("lfRoleBtns");
    if(roleSel && roleBtns && window.FG_CORE && typeof window.FG_CORE.buildBuyerRoleDorks === "function"){
      var dorks = window.FG_CORE.buildBuyerRoleDorks(c, prod, roleSel.value);
      roleBtns.innerHTML = '<a class="pill primary" target="_blank" rel="noopener" href="'+dorks.linkedinPeopleUrl+'">🔍 LinkedIn 搜该职位</a>'
        + '<a class="pill" target="_blank" rel="noopener" href="'+dorks.webDecisionUrl+'">🌐 全网搜邮箱 / 名片</a>';
    }
    var meta = COUNTRY_META[c];
    var gl = COUNTRY_GL[c] || "";
    var activeProdShow = customVal || prod.split(/\s+OR\s+/i)[0];
    document.getElementById("lfHint").textContent = meta
      ? ("当前生效：" + (CN[c]||c) + "（." + (meta.tld||"com").replace(/^\./,"") + (gl ? " · gl=" + gl : "") + "）· 词「" + activeProdShow + "」· 地图定位「" + meta.hub + "」")
      : ("当前生效：" + (CN[c]||c) + (gl ? " (gl=" + gl + ")" : "") + " · 词「" + activeProdShow + "」");
  }
  lfSel.addEventListener("change", updateLF);
  document.getElementById("lfPreset").addEventListener("change", function(){
    document.getElementById("lfCustom").value = "";
    updateLF();
  });
  document.getElementById("lfCustom").addEventListener("input", updateLF);
  var lfRoleEl = document.getElementById("lfRoleSel");
  if(lfRoleEl) lfRoleEl.addEventListener("change", updateLF);
  var btnLiAp = document.getElementById("btnCopyLiAppeal");
  if(btnLiAp){
    btnLiAp.addEventListener("click", function(){
      var txt = (document.getElementById("liAppealTxt") || {}).textContent || "";
      copyTxt(txt.trim(), "领英官方英文申诉草稿");
    });
  }
  updateLF();

  /* Quote Calculator (Unit/Total Mode + Full Export Costs + 1.1x CIF Insurance + FX Drop Risk + MOQ Break-Even) */
  var _lastCutState = {};
  var qcPriceMode = "unit"; // default: unit factory price * qty (prevents accidental half-price quotes!)
  var modePills = document.getElementById("qcModePills");
  if(modePills){
    modePills.addEventListener("click", function(e){
      var b = e.target.closest("button[data-qcmode]"); if(!b) return;
      var newMode = b.getAttribute("data-qcmode");
      if(newMode === qcPriceMode) return;
      var facEl = document.getElementById("qcFactoryRmb");
      var qty = Math.max(1, parseFloat(document.getElementById("qcQty").value) || 1);
      var curVal = parseFloat(facEl.value) || 0;
      if(newMode === "total"){
        facEl.value = Math.round(curVal * qty);
        facEl.step = "1000";
        document.getElementById("qcFacLabel").textContent = "工厂含税采购总价（RMB）";
      } else {
        facEl.value = +(curVal / qty).toFixed(2);
        facEl.step = "10";
        document.getElementById("qcFacLabel").textContent = "工厂含税单价（RMB / 件）";
      }
      qcPriceMode = newMode;
      modePills.querySelectorAll("button[data-qcmode]").forEach(function(x){
        var on = x.getAttribute("data-qcmode") === qcPriceMode;
        x.setAttribute("aria-pressed", on ? "true" : "false");
        x.classList.toggle("primary", on);
      });
      updateCalc();
    });
  }

  var MAJOR_PORTS_EN = {
    "Vietnam":"Ho Chi Minh City (Cat Lai)", "Indonesia":"Jakarta (Tanjung Priok)", "Thailand":"Laem Chabang",
    "Malaysia":"Port Klang", "Philippines":"Manila", "Singapore":"Singapore",
    "Saudi Arabia":"Dammam / Jeddah", "United Arab Emirates":"Jebel Ali (Dubai)", "Egypt":"Alexandria / Sokhna",
    "Mexico":"Manzanillo / Veracruz", "Brazil":"Santos", "Chile":"San Antonio / Valparaiso",
    "Peru":"Callao", "Colombia":"Buenaventura / Cartagena", "Argentina":"Buenos Aires",
    "Nigeria":"Lagos (Apapa)", "South Africa":"Durban", "Kenya":"Mombasa", "Morocco":"Casablanca / Tanger-Med",
    "India":"Nhava Sheva (Mumbai)", "Pakistan":"Karachi", "Turkey (Türkiye)":"Istanbul (Ambarli)",
    "Germany":"Hamburg", "Poland":"Gdansk", "United Kingdom":"Felixstowe", "France":"Le Havre",
    "Italy":"Genoa", "Spain":"Valencia", "Netherlands":"Rotterdam", "Australia":"Sydney / Melbourne",
    "United States":"Los Angeles / Houston", "Canada":"Vancouver", "South Korea":"Busan", "Japan":"Tokyo / Yokohama"
  };

  var qcDutyManuallyVerified = false;
  function syncCountryDuty(){
    var c = qcSel.value;
    var meta = COUNTRY_META[c];
    var det = DETAILS[c];
    var duty = meta ? meta.tariffPct : (hasChinaFta(c) ? 0 : 8);
    qcDutyManuallyVerified = false;
    document.getElementById("qcDutyPct").value = duty;
    var dpEl = document.getElementById("qcDestPort");
    if(dpEl) dpEl.value = MAJOR_PORTS_EN[c] || "";
    var note = document.getElementById("qcFtaNote");
    if(hasChinaFta(c)){
      note.innerHTML = '🆓 <b>'+esc(CN[c]||c)+'享对华自贸协定：</b>'+esc(det?det.fta:"已生效 FTA")+'（办原产地证多可享 0% 优惠关税；<span style="color:var(--med);font-weight:700">当前关税为未核实参考估算值，正式报价须按 6–10 位 HS 编码查 ITC MacMap 与清关行确认</span>）';
    } else if(det){
      note.innerHTML = '📌 <b>'+esc(CN[c]||c)+'参考关税（未核实估算）：</b>'+esc(det.tariff.slice(0,55))+'…（当前按 '+duty+'% 参考试算，<span style="color:var(--med);font-weight:700">非海关最终裁定税率，请按具体 HS 编码在 MacMap 核实后修改</span>）';
    } else {
      note.innerHTML = '📌 未录入该国明细关税，当前按 '+duty+'% 参考估算（<span style="color:var(--med);font-weight:700">未经 HS 编码核实，正式报价请查 ITC MacMap</span>）。';
    }
    updateCalc();
  }
  var _lastQuoteState = {ok: false, errs: ["尚未初始化"]};
  window._lastQuoteState = _lastQuoteState;
  var _lastCutState = null;

  function fmtUsd2(n){
    return "$" + Number(n).toLocaleString("en-US", {minimumFractionDigits:2, maximumFractionDigits:2});
  }

  var _currentDraftQuoteId = window.FG_CORE.genStableId("qt");
  function getQuoteDeviceTag(){
    return (window.FG_STORE && typeof window.FG_STORE.getDeviceTag === "function")
      ? window.FG_STORE.getDeviceTag()
      : "LOC1";
  }
  function getNextQuoteSeq(dateStr){
    var cleanD = String(dateStr || "").replace(/-/g, "").slice(0, 8);
    var k = "friesgo_qseq_" + cleanD;
    if(window.FG_STORE && typeof window.FG_STORE.peekNextQuoteSeq === "function"){
      return { key: k, seq: window.FG_STORE.peekNextQuoteSeq(cleanD) };
    }
    var cur = 1;
    try { cur = (parseInt(localStorage.getItem(k) || "0", 10) || 0) + 1; } catch(e){ cur = 1; }
    return { key: k, seq: cur };
  }
  function commitQuoteSeqAsync(dateStr){
    var cleanD = String(dateStr || "").replace(/-/g, "").slice(0, 8);
    if(window.FG_STORE && typeof window.FG_STORE.reserveNextQuoteSeq === "function"){
      return window.FG_STORE.reserveNextQuoteSeq(cleanD);
    }
    var info = getNextQuoteSeq(cleanD);
    try { localStorage.setItem(info.key, String(info.seq)); } catch(e){}
    return Promise.resolve(info.seq);
  }

  function findCloudCompanyByBindValue(val){
    if(!val || String(val).indexOf("cloud:") !== 0) return null;
    var cid = String(val).slice(6);
    var list = (window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.getCachedCloudCompanies === "function")
      ? window.FG_CLOUD_UI.getCachedCloudCompanies()
      : [];
    for(var i = 0; i < list.length; i++){
      if(list[i] && list[i].id === cid) return list[i];
    }
    return null;
  }

  /* Customer Due Diligence Gate: separates Indicative Quotation vs Formal Quotation vs Hard-Lock (P1-4 + V2.1 Cloud D09) */
  function evaluateQuoteDdGate(){
    var sel = document.getElementById("qcBindClient");
    var cid = sel ? sel.value : "";
    if(cid && cid.indexOf("cloud:") === 0){
      var cComp = findCloudCompanyByBindValue(cid);
      if(!cComp){
        return {
          hardLocked: false,
          quoteTier: "indicative",
          level: "pending_warn",
          lead: null,
          cloudCompany: { id: cid.slice(6), canonical_name: "团队客户" },
          msg: "⚠️ 正在同步团队客户的背景核查状态，当前暂按初步参考报价（Indicative Quotation）处理。"
        };
      }
      var cLeadLike = {
        id: cid,
        cloudId: cComp.id,
        company: cComp.canonical_name,
        country: cComp.country_en,
        isCloud: true
      };
      if(cComp.compliance_status === "blocked" || cComp.opt_out_status !== "none"){
        var optOutCn = cComp.opt_out_status === "hard_bounce" ? "邮箱退信" : (cComp.opt_out_status === "unsubscribed" ? "已退订" : "已停止联系");
        var blockWhy = cComp.compliance_status === "blocked"
          ? "背景核查结论为【禁止交易】"
          : ("客户已登记拒绝/退订（" + optOutCn + "）");
        return {
          hardLocked: true,
          quoteTier: "locked",
          level: "blocked",
          lead: cLeadLike,
          cloudCompany: cComp,
          msg: "⛔ 风控拦截：团队客户「" + cComp.canonical_name + "」" + blockWhy + "。已锁定正式报价生成、复制与保存！"
        };
      }
      if(cComp.compliance_status === "review"){
        return {
          hardLocked: true,
          quoteTier: "locked",
          level: "review",
          lead: cLeadLike,
          cloudCompany: cComp,
          msg: "🔒 风控拦截（🟡 存疑待审核）：团队客户「" + cComp.canonical_name + "」处于复核中，审批通过前禁止对外出具正式报价！"
        };
      }
      if(cComp.compliance_status === "approved"){
        return {
          hardLocked: false,
          quoteTier: "formal",
          level: "approved",
          lead: cLeadLike,
          cloudCompany: cComp,
          msg: "✅ 背景核查已通过（可出正式报价 Formal Quotation）：团队客户「" + cComp.canonical_name + "」已通过风控审核，保存报价后全团队实时可见。"
        };
      }
      return {
        hardLocked: false,
        quoteTier: "indicative",
        level: "pending_warn",
        lead: cLeadLike,
        cloudCompany: cComp,
        msg: "⚠️ 背景核查待完成（仅限初步参考报价 Indicative Quotation）：团队客户「" + cComp.canonical_name + "」尚未通过背景核查，当前可保存初步参考价；核查通过后解锁正式报价！"
      };
    }
    var lead = (cid && typeof findLeadById === "function") ? findLeadById(cid) : null;
    if(!lead){
      return {
        hardLocked: false,
        quoteTier: "indicative",
        level: "unbound_warn",
        lead: null,
        msg: "⚠️ 风控分级（初步参考报价 Indicative Quotation）：当前未关联已核查客户，允许内部试算及生成带参考声明的初步参考报价；须完成建档与背景核查通过后方可出具正式报价（Formal Quotation）或正式 PI（形式发票）！"
      };
    }
    var dd = lead.ddRecord;
    var staleInfo = (typeof isDdRecordStale === "function") ? isDdRecordStale(lead) : {stale: false};
    var dec = dd && dd.decision ? dd.decision : "pending";
    if(dec === "blocked"){
      return {
        hardLocked: true,
        quoteTier: "locked",
        level: "blocked",
        lead: lead,
        msg: "⛔ 风控拦截（🔴 禁止交易）：客户「" + lead.company + "」背景核查结论为【禁止交易】（" + (dd.evidence || dd.label || "命中制裁/严重高危风险") + "）。内部成本测算仍可使用，但已锁定对外报价生成、复制、发送与保存！"
      };
    }
    if(dec === "review"){
      return {
        hardLocked: true,
        quoteTier: "locked",
        level: "review",
        lead: lead,
        msg: "🔒 风控拦截（🟡 存疑待审核）：客户「" + lead.company + "」背景核查处于【存疑待复核】状态。在结论更新为「审核通过」前，严禁发出对外报价！"
      };
    }
    if(dec === "approved" && dd.regChecked && dd.sancChecked && !(staleInfo && staleInfo.stale)){
      return {
        hardLocked: false,
        quoteTier: "formal",
        level: "approved",
        lead: lead,
        msg: "✅ 背景核查已通过（可出正式报价 Formal Quotation）：客户「" + lead.company + "」已通过工商与制裁必查（审核人：" + (dd.reviewer || "已登记") + " · " + (dd.checkedAt || "") + "）。"
      };
    }
    var staleReason = (staleInfo && staleInfo.stale) ? ("客户信息已变更（" + staleInfo.reasons.join("、") + "），原背景核查已失效；") : "该客户尚未完成背景核查（当前为待审核）；";
    return {
      hardLocked: false,
      quoteTier: "indicative",
      level: "pending_warn",
      lead: lead,
      msg: "⚠️ 背景核查待完善（仅限初步参考报价 Indicative Quotation）：" + staleReason + "当前仅允许生成初步参考价，在「查公司背景」审核通过后自动解锁正式报价！"
    };
  }

  function renderQuoteDdGateUI(profitFloorBlocked){
    var gate = evaluateQuoteDdGate();
    var box = document.getElementById("qcDdGateBanner");
    if(box){
      box.hidden = false;
      if(gate.hardLocked){
        box.style.background = "color-mix(in srgb, var(--danger) 12%, var(--surface))";
        box.style.borderColor = "var(--danger)";
        box.style.color = "var(--danger)";
      } else if(gate.level === "approved"){
        box.style.background = "color-mix(in srgb, var(--good) 10%, var(--surface))";
        box.style.borderColor = "var(--good)";
        box.style.color = "var(--good)";
      } else {
        box.style.background = "color-mix(in srgb, var(--med) 14%, var(--surface))";
        box.style.borderColor = "var(--med)";
        box.style.color = "var(--brown)";
      }
      box.textContent = gate.msg;
    }
    var showBtn = document.getElementById("btnShowRfq");
    var copyFullBtn = document.getElementById("btnCopyRfqFull");
    if(showBtn){
      showBtn.textContent = gate.quoteTier === "formal" ? "生成正式英文报价单" : "生成初步参考报价单";
    }
    if(copyFullBtn){
      copyFullBtn.textContent = gate.quoteTier === "formal" ? "复制正式英文报价邮件" : "复制初步参考报价邮件";
    }
    var shouldDisableOut = !!gate.hardLocked || !!profitFloorBlocked;
    ["btnShowRfq","btnCopyQuote","btnCopyRfqFull","btnSaveQuoteVersion"].forEach(function(id){
      var b = document.getElementById(id);
      if(b) b.disabled = shouldDisableOut;
    });
    if(shouldDisableOut){
      var w = document.getElementById("rfqPreviewWrap");
      if(w) w.hidden = true;
      var ml = document.getElementById("btnRfqMailto");
      if(ml) ml.removeAttribute("href");
    }
    if(_lastQuoteState) _lastQuoteState.quoteTier = gate.quoteTier;
    return gate;
  }
  window.refreshQuoteDdGate = function(){
    var pfBlocked = !!(_lastQuoteState && _lastQuoteState.belowProfitFloor);
    renderQuoteDdGateUI(pfBlocked);
    if(typeof updateFormalRfq === "function") updateFormalRfq();
  };

  function syncTaxModeUI(){
    var tm = ((document.getElementById("qcTaxMode")||{}).value) || "small_exempt";
    var exWrap = document.getElementById("qcExTaxExtraWrap");
    if(exWrap) exWrap.hidden = (tm !== "ex_tax");
    var fl = document.getElementById("qcFacLabel");
    if(fl){
      if(tm === "ex_tax"){
        fl.textContent = (qcPriceMode === "total") ? "工厂不含税采购总价（RMB）" : "工厂不含税单价（RMB / 件）";
      } else if(tm === "small_exempt"){
        fl.textContent = (qcPriceMode === "total") ? "实付采购总价（RMB·小规模免税不退税）" : "实付采购单价（RMB·小规模不退税）";
      } else {
        fl.textContent = (qcPriceMode === "total") ? "工厂含税采购总价（RMB）" : "工厂含税单价（RMB / 件）";
      }
    }
  }

  function updateCalc(){
    syncTaxModeUI();
    var taxMode = ((document.getElementById("qcTaxMode")||{}).value) || "small_exempt";
    var vatPctVal = (document.getElementById("qcVatPct")||{}).value;
    var rebPctVal = (document.getElementById("qcRebate")||{}).value;
    var exExtraVal = (document.getElementById("qcExTaxExtraPct")||{}).value;
    var decOpt = ((document.getElementById("qcDecimals")||{}).value) || "auto";
    var commBasis = ((document.getElementById("qcCommBasis")||{}).value) || "cif_keep_amt";
    var minFloorVal = (document.getElementById("qcMinMarginFloor")||{}).value;

    var specBar = document.getElementById("qcSpecGuardBar");
    if(specBar && window.FG_CORE && typeof window.FG_CORE.evaluateCountryContactTiming === "function"){
      var tmQ = window.FG_CORE.evaluateCountryContactTiming(qcSel.value);
      var spQ = tmQ.spec || {};
      var qcProdRaw = ((document.getElementById("qcProdName")||{}).value || "").trim();
      var gProfId = ((document.getElementById("globalProdProfile")||{}).value || "all");
      var rel = (typeof window.FG_CORE.classifyProductSpecRelevance === "function")
        ? window.FG_CORE.classifyProductSpecRelevance(qcProdRaw, gProfId)
        : { kind: "motor_electric", motorSensitive: true, electricalRelevant: true, showPipeStd: true };
      var certSpan = '<span>｜ 常见准入/认证参考（按具体 HS 适用性核查）：<b>' + esc(spQ.cert || "") + '</b></span>';
      var pipeSpan = rel.showPipeStd ? ('<span>｜ 法兰/管标参考：<b>' + esc(spQ.pipeStd || "") + '</b></span>') : '';
      var noteSpan = '<span class="src-ok" style="white-space:normal">（目的国通用参考，正式排产/报价请以具体产品适用性及客户图纸/合同为准）</span>';
      if(spQ.is60Hz && rel.motorSensitive){
        specBar.className = "v2-guard-bar lv-red";
        specBar.innerHTML = '<span>⚡ <b>60Hz 电机/水泵防错警报</b>（严禁按国内 50Hz 默认排产！）：<b>' + esc(spQ.voltage || "") + '</b></span>'
          + pipeSpan + certSpan + noteSpan;
      } else if(rel.kind === "electrical_non_motor"){
        specBar.className = "v2-guard-bar " + (spQ.is60Hz ? "lv-yellow" : "lv-green");
        specBar.innerHTML = '<span>🔌 <b>电力/线缆合规提示</b>（非旋转电机类，重点核对额定电压、绝缘等级与安规标准）：目的国电网参考 <b>' + esc(spQ.voltage || "") + '</b></span>'
          + certSpan + noteSpan;
      } else if(rel.kind === "manual_mechanical_pipe"){
        specBar.className = "v2-guard-bar lv-green";
        specBar.innerHTML = '<span>🔧 <b>机械/手动件标准提示</b>（当前品名识别为非电动机械件，不触发电机频压警报' + (spQ.is60Hz ? '；若改配电动执行器须复核目的国 60Hz 电网' : '') + '）</span>'
          + pipeSpan + certSpan + noteSpan;
      } else if(rel.kind === "structural_hardware"){
        specBar.className = "v2-guard-bar lv-green";
        specBar.innerHTML = '<span>🔩 <b>钢构/紧固件标准提示</b>（非电动设备，重点核对材质牌号、防腐等级与螺纹/型钢标准）</span>'
          + certSpan + noteSpan;
      } else {
        specBar.className = "v2-guard-bar lv-green";
        specBar.innerHTML = '<span>🔌 <b>目的国工业机电标准参考</b>：<b>' + esc(spQ.voltage || "") + '</b></span>'
          + pipeSpan + certSpan + noteSpan;
      }
    }
    var advPill = document.getElementById("qcAdvSummaryPill");
    if(advPill){
      var tmLabelMap = {
        small_exempt: "小规模免税(0%退税)",
        vat_pending: "专票退税待确认(保守0%)",
        vat_rebate: "专票退税(" + (rebPctVal === undefined ? 13 : rebPctVal) + "%)",
        ex_tax: "工厂不含税采购"
      };
      var locShow = Number(document.getElementById("qcLocalRmb").value || 0);
      var cmShow = Number((document.getElementById("qcCommPct")||{}).value || 0);
      var flShow = minFloorVal === undefined ? 8 : minFloorVal;
      advPill.textContent = (tmLabelMap[taxMode] || taxMode) + " · 港杂 ¥" + locShow + " · 佣金 " + cmShow + "% · 利润红线 " + flShow + "%";
    }

    var q = window.FG_CORE.computeQuote({
      quoteId: _currentDraftQuoteId,
      priceMode: qcPriceMode,
      taxMode: taxMode,
      commBasis: commBasis,
      decimals: decOpt,
      minMarginFloorPct: minFloorVal === undefined ? 8 : minFloorVal,
      rawFac: document.getElementById("qcFactoryRmb").value,
      qty: document.getElementById("qcQty").value,
      unitName: (document.getElementById("qcUnitName")||{}).value || "units",
      vatPct: vatPctVal === undefined ? 13 : vatPctVal,
      rebPct: rebPctVal === undefined ? 13 : rebPctVal,
      exTaxExtraPct: exExtraVal === undefined ? 0 : exExtraVal,
      fx: document.getElementById("qcFx").value,
      marginPct: document.getElementById("qcMargin").value,
      commPct: (document.getElementById("qcCommPct")||{}).value,
      locRmb: document.getElementById("qcLocalRmb").value,
      freightUsd: document.getElementById("qcFreightUsd").value,
      insPct: (document.getElementById("qcInsPct")||{}).value,
      bankUsd: (document.getElementById("qcBankUsd")||{}).value,
      dutyPct: document.getElementById("qcDutyPct").value,
      lead: document.getElementById("qcLeadDays").value,
      validDays: (document.getElementById("qcValidDays")||{}).value,
      cutCust: (document.getElementById("qcCutPct")||{}).value
    });

    var errBox = document.getElementById("qcValidationErr");
    var precBox = document.getElementById("qcPrecisionWarn");
    var pfBox = document.getElementById("qcProfitFloorWarn");
    var facHint = document.getElementById("qcFacTotalHint");

    if(!q.ok){
      var gateBad = renderQuoteDdGateUI(true);
      // P0 BUG-09: Synchronously purge BOTH local and global quote state + RFQ preview!
      _lastQuoteState = {ok:false, errs:q.errs, quoteTier: gateBad.quoteTier};
      window._lastQuoteState = _lastQuoteState;
      _lastCutState = null;
      if(errBox){
        errBox.hidden = false;
        errBox.textContent = "参数校验未通过，已暂停计算并清空历史报价缓存：" + q.errs.join("；") + "。";
      }
      if(precBox){ precBox.hidden = true; precBox.textContent = ""; }
      if(pfBox){ pfBox.hidden = true; pfBox.textContent = ""; }
      if(facHint) facHint.textContent = "请修正无效输入项";
      var rfqW = document.getElementById("rfqPreviewWrap");
      if(rfqW) rfqW.hidden = true;
      ["qcFobOut","qcCifOut","qcProfitOut","qcLandedOut","qcBeUnit","qcCut3","qcCutCust","qcCut10"].forEach(function(id){
        var el = document.getElementById(id); if(el) el.textContent = "—";
      });
      ["qcFobUnit","qcCifUnit","qcCostOut","qcCut3Sub","qcCutCustSub","qcCut10Sub"].forEach(function(id){
        var el = document.getElementById(id); if(el) el.textContent = "输入无效，已暂停计算";
      });
      var dualBar = document.getElementById("qcTaxDualBar");
      if(dualBar) dualBar.textContent = "请修正上方红色报错参数后恢复双口径利润精算。";
      if(typeof updateFormalRfq === "function") updateFormalRfq();
      return;
    }

    var gate = renderQuoteDdGateUI(q.belowProfitFloor);
    if(errBox){ errBox.hidden = true; errBox.textContent = ""; }
    if(precBox){
      if(q.precisionNote){
        precBox.hidden = false;
        precBox.textContent = "💡 精度提示：" + q.precisionNote;
      } else {
        precBox.hidden = true;
        precBox.textContent = "";
      }
    }
    var isExtremeQuote = Boolean(q.fobUsd >= 1e7 || q.payableProcRmb >= 1e8);
    q.extremeAmountWarn = isExtremeQuote;
    if(pfBox){
      if(q.belowProfitFloor){
        pfBox.hidden = false;
        pfBox.style.borderColor = "var(--danger)";
        pfBox.style.background = "color-mix(in srgb,var(--danger) 10%,var(--surface))";
        pfBox.style.color = "var(--danger)";
        pfBox.textContent = q.profitFloorMsg;
      } else if(isExtremeQuote){
        pfBox.hidden = false;
        pfBox.style.borderColor = "var(--danger)";
        pfBox.style.background = "color-mix(in srgb,var(--danger) 10%,var(--surface))";
        pfBox.style.color = "var(--danger)";
        pfBox.textContent = "⚠️ 超大金额异常提醒：当前核算 FOB 总额达 $" + Math.round(q.fobUsd).toLocaleString("en-US") + "（折合采购 ¥" + Math.round(q.payableProcRmb).toLocaleString("zh-CN") + "），请务必二次核对工厂价与数量是否多输了零！";
      } else if(q.conservativeNegativeWarn){
        pfBox.hidden = false;
        pfBox.style.borderColor = "var(--med)";
        pfBox.style.background = "color-mix(in srgb,var(--med) 14%,var(--surface))";
        pfBox.style.color = "var(--brown)";
        pfBox.textContent = q.profitFloorMsg;
      } else {
        pfBox.hidden = true;
        pfBox.textContent = "";
      }
    }

    var rawFac = parseFloat(document.getElementById("qcFactoryRmb").value);
    var unitName = ((document.getElementById("qcUnitName")||{}).value || "units").trim();
    var unitSingular = unitName === "tons" ? "MT" : (unitName === "units" ? "unit" : (unitName === "sets" ? "set" : (unitName === "pcs" ? "pc" : "meter")));
    var unitPlural = unitName === "tons" ? "MT" : unitName;

    if(facHint){
      facHint.textContent = (qcPriceMode === "unit")
        ? ("实付采购总额：¥" + q.payableProcRmb.toLocaleString("zh-CN", {maximumFractionDigits:2}) + "（单价 ¥" + rawFac + " × " + q.qty + " " + unitPlural + (q.taxMode === "ex_tax" && q.exTaxExtraPct > 0 ? ("，含附加税费 +" + q.exTaxExtraPct + "%") : "") + "）")
        : ("折合实付采购单价：¥" + (q.payableProcRmb / q.qty).toFixed(4).replace(/\.?0+$/, "") + " / " + unitSingular);
    }

    var destPort = ((document.getElementById("qcDestPort")||{}).value || "").trim();
    var freightNote = ((document.getElementById("qcFreightNote")||{}).value || "").trim();
    var qDate = localDateStr();
    var nextVerNum = (gate.lead && Array.isArray(gate.lead.quotes)) ? (gate.lead.quotes.length + 1) : 1;
    var seqInfo = getNextQuoteSeq(qDate);
    var devTag = getQuoteDeviceTag();
    var refNo = window.FG_CORE.formatQuoteRef({
      dateStr: qDate,
      clientName: gate.lead ? gate.lead.company : qcSel.value,
      deviceTag: devTag,
      seq: seqInfo.seq,
      version: nextVerNum
    });

    _lastQuoteState = {
      ok: true,
      quoteId: q.quoteId,
      quoteTier: gate.quoteTier,
      deviceTag: devTag,
      belowProfitFloor: q.belowProfitFloor,
      minMarginFloorPct: q.minMarginFloorPct,
      profitFloorMsg: q.profitFloorMsg,
      refNo: refNo,
      country: qcSel.value,
      prod: document.getElementById("qcProdName").value.trim() || "Industrial Equipment",
      port: document.getElementById("qcPort").value.trim() || "Ningbo / Shanghai",
      destPort: destPort,
      freightNote: freightNote,
      priceMode: qcPriceMode,
      taxMode: q.taxMode,
      commBasis: q.commBasis,
      decimalsOpt: decOpt,
      decimals: q.decimals,
      cifDecimals: q.cifDecimals,
      rawFac: rawFac,
      vatPct: q.vatPct,
      exTaxExtraPct: q.exTaxExtraPct,
      unitName: unitName,
      unitSingular: unitSingular,
      unitPlural: unitPlural,
      qty: q.qty,
      rebPct: q.rebPct,
      fx: q.fx,
      marginPct: q.marginPct,
      locRmb: parseFloat(document.getElementById("qcLocalRmb").value) || 0,
      costRmb: Math.round(q.pricingTotalCostRmb + q.fobCommRmb),
      conservativeCostRmb: Math.round(q.conservativeCostRmb + q.fobCommRmb),
      freightUsd: q.freightUsd,
      insPct: q.insPct,
      insUsd: q.insUsd,
      bankUsd: parseFloat((document.getElementById("qcBankUsd")||{}).value) || 0,
      commPct: q.commPct,
      fobCommUsd: q.fobCommUsd,
      cifCommUsd: q.cifCommUsd,
      dutyPct: q.dutyPct,
      dutyVerified: qcDutyManuallyVerified,
      lead: q.lead,
      validDays: q.validDays,
      payTerms: (document.getElementById("qcPayTerms") && document.getElementById("qcPayTerms").value) || "",
      fobUsd: q.fobUsd,
      extremeAmountWarn: isExtremeQuote,
      unitFobUsd: q.unitFobUsd,
      unitFobStr: q.unitFobStr,
      cifUsd: q.cifUsd,
      unitCifUsd: q.unitCifUsd,
      unitCifStr: q.unitCifStr,
      fobProfitRmb: q.fobProfitRmb,
      fobMarginPct: q.fobMarginPct,
      fobProfitConservativeRmb: q.fobProfitConservativeRmb,
      fobMarginConservativePct: q.fobMarginConservativePct,
      fobProfitWithRebateRmb: q.fobProfitWithRebateRmb,
      fobMarginWithRebatePct: q.fobMarginWithRebatePct,
      cifProfitRmb: q.cifProfitRmb,
      cifMarginPct: q.cifMarginPct,
      cifProfitConservativeRmb: q.cifProfitConservativeRmb,
      cifMarginConservativePct: q.cifMarginConservativePct,
      cifProfitWithRebateRmb: q.cifProfitWithRebateRmb,
      cifMarginWithRebatePct: q.cifMarginWithRebatePct,
      fobStr: q.fobStr,
      fobUnitEn: q.unitFobStr + " / " + unitSingular,
      cifStr: q.cifStr,
      cifUnitEn: q.unitCifStr + " / " + unitSingular
    };
    window._lastQuoteState = _lastQuoteState;

    document.getElementById("qcFobOut").textContent = q.fobStr;
    document.getElementById("qcFobUnit").textContent = "单价 " + q.unitFobStr + " / " + unitSingular + " × " + q.qty
      + (q.commPct > 0 ? (" ｜ FOB佣金 $" + q.fobCommUsd.toFixed(2)) : "")
      + " ｜ FOB实得净利 ¥" + Math.round(q.fobProfitRmb).toLocaleString("zh-CN") + " (" + q.fobMarginPct.toFixed(2) + "%)";

    document.getElementById("qcCifOut").textContent = q.cifStr;
    document.getElementById("qcCifUnit").textContent = "单价 " + q.unitCifStr + "（运费 $" + q.freightUsd.toFixed(2) + " + 保费 $" + q.insUsd.toFixed(2)
      + (q.commPct > 0 ? (" + CIF佣金 $" + q.cifCommUsd.toFixed(2)) : "")
      + "）｜ CIF实得净利 ¥" + Math.round(q.cifProfitRmb).toLocaleString("zh-CN") + " (" + q.cifMarginPct.toFixed(2) + "%)";

    document.getElementById("qcProfitOut").textContent = "¥" + Math.round(q.fobProfitConservativeRmb).toLocaleString("zh-CN") + "（保底 " + q.fobMarginConservativePct.toFixed(1) + "%）";
    var rebDiffTxt = q.taxMode === "ex_tax"
      ? "不含税采购无出口退税（成本 ¥" + Math.round(q.conservativeCostRmb + q.fobCommRmb).toLocaleString("zh-CN") + "）"
      : ("若享 " + q.rebPct + "% 专票退税：预计净利 ¥" + Math.round(q.fobProfitWithRebateRmb).toLocaleString("zh-CN") + "（" + q.fobMarginWithRebatePct.toFixed(1) + "%，含预估退税 ¥" + Math.round(q.potentialRebateRmb).toLocaleString("zh-CN") + "）");
    document.getElementById("qcCostOut").textContent = rebDiffTxt;

    var dualBar = document.getElementById("qcTaxDualBar");
    if(dualBar){
      var modeTag = q.taxMode === "small_exempt"
        ? "【当前定价基准：小规模纳税人免税不退税 · 按0退税保底定价】"
        : (q.taxMode === "vat_unconfirmed"
            ? "【当前定价基准：退税资格待确认 · 保守按0退税保底定价】"
            : (q.taxMode === "vat_rebate"
                ? "【当前定价基准：已确认一般纳税人专票退税 · 按扣退税净成本定价】"
                : "【当前定价基准：工厂不含税采购 · 无退税】"));
      var cifBasisTag = q.commPct > 0
        ? (q.commBasis === "cif_keep_amt"
            ? " ｜ CIF佣金模式A：保FOB目标利润额不缩水"
            : (q.commBasis === "cif_keep_pct"
                ? " ｜ CIF佣金模式B：保CIF总额目标利润率"
                : " ｜ 佣金仅按FOB离岸货值结算"))
        : "";
      dualBar.innerHTML = '<b>' + esc(modeTag + cifBasisTag) + '</b> ｜ 保守不计退税净利：<b>FOB ¥' + Math.round(q.fobProfitConservativeRmb).toLocaleString("zh-CN") + ' (' + q.fobMarginConservativePct.toFixed(2) + '%) / CIF ¥' + Math.round(q.cifProfitConservativeRmb).toLocaleString("zh-CN") + ' (' + q.cifMarginConservativePct.toFixed(2) + '%)</b>'
        + (q.taxMode !== "ex_tax" ? (' ｜ 预计退税后净利（参考）：<b>FOB ¥' + Math.round(q.fobProfitWithRebateRmb).toLocaleString("zh-CN") + ' (' + q.fobMarginWithRebatePct.toFixed(2) + '%) / CIF ¥' + Math.round(q.cifProfitWithRebateRmb).toLocaleString("zh-CN") + ' (' + q.cifMarginWithRebatePct.toFixed(2) + '%)</b>') : '')
        + ' <span class="src-ok">（最终税务与退税规则须经财务人员确认 · 报价单号预览：' + esc(refNo) + '）</span>';
    }

    document.getElementById("qcLandedOut").textContent = q.landedStr;
    var fxRiskEl = document.getElementById("qcFxRiskNote");
    if(fxRiskEl){
      fxRiskEl.textContent = (qcDutyManuallyVerified ? "已手动核对关税率" : ("含 " + q.dutyPct + "% 未核实参考关税（请查 MacMap）"))
        + " · 汇率若跌 3%（至 " + (q.fx * 0.97).toFixed(2) + "）少赚 ¥" + q.fxDropLossRmb.toLocaleString("zh-CN");
    }

    var commRatio = q.commPct / 100;
    function fmtU(val){ return "$" + Number(val).toFixed(q.decimals); }
    function evalCut(pct){
      var d = pct / 100;
      var newUnitUsd = q.unitFobUsd * (1 - d);
      var cmRmb = newUnitUsd * (1 - commRatio) * q.fx - q.unitVarCostRmb;
      if(q.fobProfitRmb <= 0) return {ok:false, txt:"当前毛利≤0", sub:"请先设正毛利率", qty:null, newUnit:newUnitUsd};
      if(cmRmb <= 0.000001) return {ok:false, txt:"跌破成本线", sub:"单价 " + fmtU(newUnitUsd) + " 越卖越亏", qty:null, newUnit:newUnitUsd};
      var reqQty = Math.ceil((q.fobProfitRmb + q.fixedCostRmb) / cmRmb);
      var addPct = Math.round((reqQty / q.qty - 1) * 100);
      var sameQtyLoss = Math.round((q.unitFobUsd * d * (1 - commRatio) * q.qty) * q.fx);
      return {ok:true, txt:reqQty.toLocaleString()+" "+unitPlural+" (+"+addPct+"%)", sub:"新单价 "+fmtU(newUnitUsd)+" · 不加量少赚 ¥"+sameQtyLoss.toLocaleString(), qty:reqQty, addPct:addPct, newUnit:newUnitUsd};
    }
    var beEl = document.getElementById("qcBeUnit");
    if(beEl){
      beEl.textContent = q.breakEvenUnitStr + " / " + unitSingular;
      document.getElementById("qcBeNote").textContent = "变动单件 $" + (q.unitVarCostRmb / q.fx).toFixed(q.decimals) + " + 摊固定费 $" + ((q.fixedCostRmb / q.qty) / q.fx).toFixed(q.decimals);
      document.getElementById("qcCutCustLbl").textContent = q.cutCust;
      var r3 = evalCut(3), rc = evalCut(q.cutCust), r10 = evalCut(10);
      [
        ["qcCut3", "qcCut3Sub", r3],
        ["qcCutCust", "qcCutCustSub", rc],
        ["qcCut10", "qcCut10Sub", r10]
      ].forEach(function(pair){
        var vEl = document.getElementById(pair[0]), sEl = document.getElementById(pair[1]), res = pair[2];
        vEl.textContent = res.txt;
        vEl.style.color = res.ok ? "" : "var(--danger)";
        sEl.textContent = res.sub;
      });
      _lastCutState = {qty:q.qty, unitFobUsd:q.unitFobUsd, decimals:q.decimals, cutCust:q.cutCust, rc:rc, port:_lastQuoteState.port, prod:_lastQuoteState.prod};
    }
    if(typeof updateFormalRfq === "function") updateFormalRfq();
  }

  function buildFormalRfq(){
    var gate = evaluateQuoteDdGate();
    if(gate.hardLocked){
      return {ok:false, error:gate.msg, sub:"", body:""};
    }
    var s = _lastQuoteState;
    if(!s || !s.ok){
      var errTxt = (s && s.errs && s.errs.length) ? s.errs.join("; ") : "Invalid quotation parameters";
      return {ok:false, error:errTxt, sub:"", body:""};
    }
    if(s.belowProfitFloor){
      return {ok:false, error:s.profitFloorMsg || "折后实际利润率低于公司最低利润底线，已阻断对外报价生成", sub:"", body:""};
    }
    var isFormal = gate.quoteTier === "formal";
    var c = s.country, prod = s.prod, port = s.port;
    var pod = s.destPort ? (s.destPort + ", " + c) : (c + " (Destination Port: To be confirmed)");
    var qDate = localDateStr();
    var incCtn = !!(document.getElementById("qcIncludeCtn") && document.getElementById("qcIncludeCtn").checked);
    var packLine = (incCtn && window._ctnSummaryEn)
      ? window._ctnSummaryEn
      : "To be confirmed upon final packing list & BOQ (standard export wooden cases / pallets)";
    var payTerms = (document.getElementById("qcPayTerms") && document.getElementById("qcPayTerms").value) || "To be confirmed";
    var inspTerms = (document.getElementById("qcInspTerms") && document.getElementById("qcInspTerms").value) || "To be confirmed upon order";
    var docTerms = (document.getElementById("qcDocTerms") && document.getElementById("qcDocTerms").value) || "To be confirmed according to final technical specification";
    var frtBasis = s.freightNote
      ? (s.freightNote + " (quoted date: " + qDate + ", est. freight USD " + s.freightUsd.toFixed(2) + " + 110% insurance USD " + s.insUsd.toFixed(2) + ")")
      : ("Estimated as of " + qDate + " (est. freight USD " + s.freightUsd.toFixed(2) + " + 110% marine insurance USD " + s.insUsd.toFixed(2) + ", subject to carrier rate at booking)");
    var coLine = hasChinaFta(c) ? ("\n- Origin Certificate: Preferential C/O (Form E / RCEP / FTA) subject to final 6-10 digit HS code verification for " + c) : "";
    var dutyDisclaimer = "\n- Import Duty & Local Taxes: Excluded (any tariff figures discussed are indicative reference estimates only; buyer's customs broker to confirm exact HS tariff)";
    var refNo = s.refNo || window.FG_CORE.formatQuoteRef({dateStr: qDate, clientName: c, deviceTag: getQuoteDeviceTag(), seq: 1, version: 1});
    var sig = window.getRepSignature ? window.getRepSignature() : "FriesGo Global Export Team";
    var subLine = isFormal
      ? ("Formal Quotation for " + prod + " — FriesGo Global | Ref: " + refNo)
      : ("Indicative Quotation (For Reference Only) for " + prod + " — FriesGo Global | Ref: " + refNo);
    var introLine = isFormal
      ? ("Thank you for your inquiry regarding " + prod + ". Please find our formal quotation details below (Ref: " + refNo + " | Date: " + qDate + "):\n\n")
      : ("Thank you for your inquiry regarding " + prod + ". Please find our Indicative Quotation (Preliminary Reference Only — Non-Binding & Subject to Buyer KYC / Compliance Approval) below (Ref: " + refNo + " | Date: " + qDate + "):\n\n");
    var closingLine = isFormal
      ? "Please confirm your exact destination port, technical specification, and preferred terms so we can issue the formal Proforma Invoice (PI).\n\n"
      : "IMPORTANT NOTICE: This is an Indicative Quotation provided solely for preliminary budgetary reference and does not constitute a binding commercial offer. Official quotation and Proforma Invoice (PI) issuance are subject to final technical specification confirmation and buyer compliance approval.\n\n";
    return {
      ok: true,
      quoteTier: gate.quoteTier,
      refNo: refNo,
      sub: subLine,
      body: "Dear Procurement Team,\n\n" + introLine
        + "1. PRODUCT & PRICING (USD, Unit Price precision: " + s.decimals + " decimals; Total = Unit Price x Qty)\n"
        + "- Quotation Status: " + (isFormal ? "Official / Approved Buyer" : "Indicative Reference Only (Non-Binding)") + "\n"
        + "- Item Description: " + prod + "\n"
        + "- Quoted Quantity: " + s.qty + " " + s.unitPlural + "\n"
        + "- FOB " + port + " (China): " + s.fobUnitEn + " | Total: " + s.fobStr + "\n"
        + "- CIF " + pod + ": " + s.cifUnitEn + " | Total: " + s.cifStr + "\n"
        + "- Freight & Insurance Basis: " + frtBasis + "\n\n"
        + "2. PRODUCTION & PACKING\n"
        + "- Estimated Lead Time: " + s.lead + " days after order & deposit confirmation\n"
        + "- Packing & Container Fit: " + packLine + "\n\n"
        + "3. COMMERCIAL TERMS\n"
        + "- Incoterms (2020): FOB " + port + " / CIF " + pod + "\n"
        + "- Payment Terms: " + payTerms + "\n"
        + "- Quotation Validity: " + s.validDays + " days from " + qDate + coLine + dutyDisclaimer + "\n\n"
        + "4. QUALITY & DOCUMENTATION\n"
        + "- Inspection Standard: " + inspTerms + "\n"
        + "- Technical Docs: " + docTerms + "\n\n"
        + closingLine
        + "Best regards,\n" + sig
    };
  }
  function updateFormalRfq(){
    var r = buildFormalRfq();
    var out = document.getElementById("rfqEmailOut");
    var ml = document.getElementById("btnRfqMailto");
    if(!r.ok){
      if(out) out.textContent = "无法生成对外报价单：" + r.error;
      if(ml) ml.removeAttribute("href");
      return;
    }
    if(out) out.textContent = "Subject: " + r.sub + "\n\n" + r.body;
    if(ml){
      var rfqUrl = window.FG_PLAYBOOKS_V6
        ? window.FG_PLAYBOOKS_V6.buildChromeWebmailUrl(null, { to: "", subject: r.sub, body: r.body })
        : ("https://mail.google.com/mail/?view=cm&fs=1&su=" + encodeURIComponent(r.sub) + "&body=" + encodeURIComponent(r.body));
      ml.href = rfqUrl;
      ml.target = "_blank";
      ml.rel = "noopener noreferrer";
    }
  }
  window.refreshFormalRfq = updateFormalRfq;
  qcSel.addEventListener("change", syncCountryDuty);
  var dutyInpEl = document.getElementById("qcDutyPct");
  if(dutyInpEl){
    dutyInpEl.addEventListener("input", function(e){ if(e.isTrusted) qcDutyManuallyVerified = true; });
  }
  var bindSelEl = document.getElementById("qcBindClient");
  if(bindSelEl){
    bindSelEl.addEventListener("change", function(){
      _currentDraftQuoteId = window.FG_CORE.genStableId("qt");
      var val = bindSelEl.value || "";
      if(val.indexOf("cloud:") === 0){
        bindSelEl.dataset.fgCloudSource = "1";
      } else {
        delete bindSelEl.dataset.fgCloudSource;
        var qp = document.getElementById("qcProdName");
        if(qp) delete qp.dataset.fgCloudSource;
      }
      var ldB = val && val.indexOf("cloud:") !== 0 && typeof findLeadById === "function" ? findLeadById(val) : null;
      if(ldB && typeof window.setActiveClientContext === "function") window.setActiveClientContext(ldB);
      updateCalc();
    });
  }
  window._resetCloudQuoteForm = function(){
    var cSel = document.getElementById("qcBindClient");
    var qp = document.getElementById("qcProdName");
    var wasCloud = Boolean((cSel && (cSel.dataset.fgCloudSource === "1" || (cSel.value && cSel.value.indexOf("cloud:") === 0))) || (qp && qp.dataset.fgCloudSource === "1"));
    if(!wasCloud) return;
    if(cSel){ cSel.value = ""; delete cSel.dataset.fgCloudSource; }
    if(qp && qp.dataset.fgCloudSource === "1"){
      qp.value = "DN100 PN16 Cast Steel Gate Valve (Industrial Valves)";
      delete qp.dataset.fgCloudSource;
    }
    _currentDraftQuoteId = window.FG_CORE.genStableId("qt");
    updateCalc();
  };
  [
    "qcProdName","qcFactoryRmb","qcQty","qcUnitName","qcTaxMode","qcVatPct","qcRebate","qcExTaxExtraPct",
    "qcDecimals","qcCommBasis","qcFx","qcMargin","qcMinMarginFloor","qcLocalRmb","qcFreightUsd","qcInsPct","qcBankUsd",
    "qcCommPct","qcDutyPct","qcLeadDays","qcValidDays","qcPort","qcDestPort","qcFreightNote",
    "qcCutPct","qcPayTerms","qcInspTerms","qcDocTerms","qcIncludeCtn"
  ].forEach(function(id){
    var el = document.getElementById(id);
    if(el){ el.addEventListener("input", updateCalc); el.addEventListener("change", updateCalc); }
  });

  /* V2.1 M1: Personal Quote Defaults (localStorage only; enforces >=8% floor & conservative tax mode) */
  var QC_FACTORY_DEFAULTS = {
    qcMargin: "18", qcMinMarginFloor: "8", qcLocalRmb: "3500", qcInsPct: "0.3",
    qcBankUsd: "60", qcCommPct: "0", qcLeadDays: "20", qcValidDays: "15",
    qcPort: "Ningbo / Shanghai", qcDecimals: "auto", qcCommBasis: "cif_keep_amt"
  };
  var QC_DEFAULTS_KEY = "friesgo_quote_defaults_v1";
  function applyQuoteDefaultsObj(obj, isSaved){
    if(!obj || typeof obj !== "object") return;
    Object.keys(QC_FACTORY_DEFAULTS).forEach(function(k){
      if(obj[k] == null || obj[k] === "") return;
      var el = document.getElementById(k);
      if(!el) return;
      if(k === "qcMinMarginFloor"){
        var fl = Math.max(8, parseFloat(obj[k]) || 8);
        el.value = String(fl);
      } else {
        el.value = String(obj[k]);
      }
    });
    var h = document.getElementById("qcDefaultsHint");
    if(h && isSaved){
      h.textContent = "已应用个人常用报价默认值（利润红线强制 ≥8%，税务默认仍保持保守安全模式）";
    }
  }
  try {
    var savedQcDef = JSON.parse(localStorage.getItem(QC_DEFAULTS_KEY) || "null");
    if(savedQcDef && typeof savedQcDef === "object"){
      applyQuoteDefaultsObj(savedQcDef, true);
      updateCalc();
    }
  } catch(e){}
  var btnSaveQcDef = document.getElementById("btnSaveQuoteDefaults");
  if(btnSaveQcDef){
    btnSaveQcDef.addEventListener("click", function(){
      var payload = {};
      var clampedFloor = false;
      Object.keys(QC_FACTORY_DEFAULTS).forEach(function(k){
        var el = document.getElementById(k);
        if(!el) return;
        if(k === "qcMinMarginFloor"){
          var rawFl = parseFloat(el.value);
          if(isNaN(rawFl) || rawFl < 8){ rawFl = 8; el.value = "8"; clampedFloor = true; }
          payload[k] = String(rawFl);
        } else {
          payload[k] = String(el.value || "").trim();
        }
      });
      try { localStorage.setItem(QC_DEFAULTS_KEY, JSON.stringify(payload)); } catch(e){}
      updateCalc();
      var h = document.getElementById("qcDefaultsHint");
      if(h) h.textContent = "已保存个人常用报价默认值（仅存本机，下次打开自动带入；利润红线强制 ≥8%）";
      showToast(clampedFloor ? "已保存常用默认值（最低利润红线按安全底线强制保持 ≥8%）" : "已保存为我的常用报价默认值（本机有效）");
    });
  }
  var btnResetQcDef = document.getElementById("btnResetQuoteDefaults");
  if(btnResetQcDef){
    btnResetQcDef.addEventListener("click", function(){
      try { localStorage.removeItem(QC_DEFAULTS_KEY); } catch(e){}
      applyQuoteDefaultsObj(QC_FACTORY_DEFAULTS, false);
      var tmEl = document.getElementById("qcTaxMode");
      if(tmEl) tmEl.value = "small_exempt";
      updateCalc();
      var h = document.getElementById("qcDefaultsHint");
      if(h) h.textContent = "已恢复高级参数出厂默认（小规模 0% 退税 · 港杂 ¥3500 · 利润红线 8%；工厂价/汇率/海运费保持不变）";
      showToast("已恢复高级报价参数默认（工厂价/汇率/海运费保持不变）");
    });
  }
  var btnCutPitch = document.getElementById("btnCopyCutPitch");
  if(btnCutPitch){
    btnCutPitch.addEventListener("click", function(){
      var gate = evaluateQuoteDdGate();
      if(gate.hardLocked){ showToast(gate.msg); return; }
      if(_lastQuoteState && _lastQuoteState.belowProfitFloor){ showToast(_lastQuoteState.profitFloorMsg); return; }
      var s = _lastCutState;
      if(!s || !s.rc || !s.rc.ok){ showToast("当前参数无效或砍价已跌破成本底线，无法生成谈判回复"); return; }
      var dec = s.decimals || 2;
      var sig = window.getRepSignature ? window.getRepSignature() : "FriesGo Global Export Team";
      var txt = "Thank you for sharing your target budget for " + s.prod + ".\n\n"
        + "Our quoted FOB " + s.port + " price of $" + s.unitFobUsd.toFixed(dec) + "/unit is tightly calculated for " + s.qty + " units using full-spec certified materials. "
        + "While we cannot reduce the price on the original trial quantity without compromising quality, we can support your " + s.cutCust + "% price target at $" + s.rc.newUnit.toFixed(dec) + "/unit if we consolidate the order volume to " + s.rc.qty + " units (one batch production & shared export handling).\n\n"
        + "Please let us know whether you prefer to proceed with " + s.qty + " units at $" + s.unitFobUsd.toFixed(dec) + " or lock the volume tier of " + s.rc.qty + " units at $" + s.rc.newUnit.toFixed(dec) + ".\n\nBest regards,\n" + sig;
      copyTxt(txt, "「降价换起订量 MOQ」英文谈判回复");
    });
  }
  document.getElementById("btnCopyQuote").addEventListener("click", function(){
    var gate = evaluateQuoteDdGate();
    if(gate.hardLocked){ showToast(gate.msg); return; }
    var s = _lastQuoteState;
    if(!s || !s.ok){ showToast("请先修正报价参数（数量、工厂价与汇率须大于 0 且税率合法）"); return; }
    if(s.belowProfitFloor){ showToast(s.profitFloorMsg); return; }
    commitQuoteSeqAsync(localDateStr()).then(function(){ updateCalc(); });
    var isFormal = gate.quoteTier === "formal";
    var coLine = hasChinaFta(s.country) ? "\n• Origin Certificate: Preferential C/O subject to HS code verification" : "";
    var sig = window.getRepSignature ? window.getRepSignature() : "FriesGo Global Export Team";
    var hdr = isFormal
      ? ("Formal Quotation Summary — FriesGo Global (Ref: " + s.refNo + ")")
      : ("Indicative Quotation Summary (For Reference Only / Non-Binding) — FriesGo Global (Ref: " + s.refNo + ")");
    var tail = isFormal
      ? "Please share your destination port & detailed specs for a formal Proforma Invoice (PI)."
      : "Note: Preliminary Indicative Quotation for reference only; binding offer subject to buyer KYC/compliance approval.";
    var txt = hdr + "\n"
      + "• Product: " + s.prod + " (Qty: " + s.qty + " " + s.unitPlural + ")\n"
      + "• Destination: " + s.country + "\n"
      + "• FOB " + s.port + ": " + s.fobStr + " (" + s.fobUnitEn + ")\n"
      + "• Estimated CIF " + (s.destPort || s.country) + ": " + s.cifStr + " (" + s.cifUnitEn + ")" + coLine + "\n"
      + "• Validity: " + s.validDays + " days | Duty/Taxes excluded | Payment & Packing: To be confirmed\n"
      + tail + "\n\n" + sig;
    copyTxt(txt, isFormal ? "正式英文报价摘要" : "初步参考报价摘要");
  });
  document.getElementById("btnShowRfq").addEventListener("click", function(){
    if(_lastQuoteState && _lastQuoteState.extremeAmountWarn){
      if(!window.confirm("⚠️ 超大金额确认：当前 FOB 总额高达 $" + Math.round(_lastQuoteState.fobUsd).toLocaleString("en-US") + "。\n请核实工厂价与数量无误后再生成对外报价单，确定继续吗？")) return;
    }
    var r = buildFormalRfq();
    var w = document.getElementById("rfqPreviewWrap");
    if(!r.ok){
      w.hidden = true;
      showToast("无法生成对外报价单：" + r.error);
      return;
    }
    w.hidden = !w.hidden;
    updateFormalRfq();
  });
  document.getElementById("btnCopyRfqFull").addEventListener("click", function(){
    var r = buildFormalRfq();
    if(!r.ok){ showToast("无法复制：" + r.error); return; }
    commitQuoteSeqAsync(localDateStr()).then(function(){ updateCalc(); });
    copyTxt("Subject: "+r.sub+"\n\n"+r.body, r.quoteTier === "formal" ? "正式英文报价邮件" : "初步参考报价邮件");
  });
  syncCountryDuty();

  window.refreshQuoteClientSelect = function(){
    var sel = document.getElementById("qcBindClient");
    if(!sel) return;
    var prev = sel.value;
    var all = crmLeads || [];
    var slice = all.length > 300 ? all.slice(0, 300) : all;
    if(prev && all.length > 300 && !slice.some(function(l){ return l.id === prev; })){
      var foundPrev = findLeadById(prev);
      if(foundPrev) slice = [foundPrev].concat(slice);
    }
    var cloudList = (window.FG_CLOUD && window.FG_CLOUD.getState().loggedIn && window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.getCachedCloudCompanies === "function")
      ? window.FG_CLOUD_UI.getCachedCloudCompanies()
      : [];
    var opts = '<option value="">— 关联客户（查背景状态并保存报价）'+(all.length>300?('（本机最近 300 / 共 '+all.length+' 家）'):'')+' —</option>';
    if(cloudList.length){
      opts += '<optgroup label="☁️ 团队客户库（全成员实时同步）">';
      cloudList.forEach(function(c){
        var cTag = "";
        if(c.opt_out_status && c.opt_out_status !== "none") cTag = " [⛔已退订]";
        else if(c.compliance_status === "blocked") cTag = " [🔴禁止交易]";
        else if(c.compliance_status === "review") cTag = " [🟡复核中]";
        else if(c.compliance_status === "approved") cTag = " [🟢背景核查通过]";
        opts += '<option value="cloud:'+esc(c.id)+'">☁️ '+esc(c.canonical_name)+' ('+esc(CN[c.country_en]||c.country_en)+')'+cTag+'</option>';
      });
      opts += '</optgroup>';
    }
    if(slice.length){
      if(cloudList.length) opts += '<optgroup label="💾 本机暂存客户（仅当前浏览器）">';
      slice.forEach(function(l){
        var ddTag = "";
        if(l.ddRecord && l.ddRecord.decision === "blocked") ddTag = " [🔴禁止交易]";
        else if(l.ddRecord && l.ddRecord.decision === "review") ddTag = " [🟡存疑待审]";
        else if(l.ddRecord && l.ddRecord.decision === "approved") ddTag = " [🟢背景核查通过]";
        opts += '<option value="'+esc(l.id)+'">'+esc(l.company)+' ('+esc(CN[l.country]||l.country)+')'+ddTag+'</option>';
      });
      if(cloudList.length) opts += '</optgroup>';
    }
    sel.innerHTML = opts;
    var validCloudPrev = prev && prev.indexOf("cloud:") === 0 && cloudList.some(function(c){ return ("cloud:" + c.id) === prev; });
    if(validCloudPrev || (prev && slice.some(function(l){ return l.id === prev; }))) sel.value = prev;
    renderQuoteDdGateUI(_lastQuoteState && _lastQuoteState.belowProfitFloor);
  };
  window.refreshQuoteClientSelect();

  var btnSaveQv = document.getElementById("btnSaveQuoteVersion");
  if(btnSaveQv){
    btnSaveQv.addEventListener("click", function(){
      var gate = evaluateQuoteDdGate();
      if(gate.hardLocked){
        showToast(gate.msg);
        return;
      }
      var s = _lastQuoteState;
      if(!s || !s.ok){
        showToast("无法归档：当前报价参数无效，请先修正错误项");
        return;
      }
      if(s.belowProfitFloor){
        showToast("无法归档：" + s.profitFloorMsg);
        return;
      }
      var sel = document.getElementById("qcBindClient");
      var cid = sel ? sel.value : "";

      // D09/S01: Direct cloud quote persistence when bound to a Cloud Company Pool record
      if(cid && cid.indexOf("cloud:") === 0 && window.FG_CLOUD && window.FG_CLOUD.getState().loggedIn){
        var cloudCompId = cid.slice(6);
        var cloudComp = findCloudCompanyByBindValue(cid) || { id: cloudCompId, canonical_name: "云端企业" };
        var qDateC = localDateStr();
        var snapStateC = Object.assign({}, s);
        var draftQidC = _currentDraftQuoteId || window.FG_CORE.genStableId("qt");
        _currentDraftQuoteId = window.FG_CORE.genStableId("qt");
        commitQuoteSeqAsync(qDateC).then(function(seqUsed){
          var refNoC = window.FG_CORE.formatQuoteRef({
            dateStr: qDateC,
            clientName: cloudComp.canonical_name,
            deviceTag: getQuoteDeviceTag(),
            seq: seqUsed,
            version: 1
          });
          var tierC = gate.quoteTier === "formal" ? "formal" : "indicative";
          var tierLabelC = tierC === "formal" ? "正式" : "参考";
          return window.FG_CLOUD.saveQuoteRecord(cloudCompId, {
            quote_id: draftQidC,
            ref_no: refNoC,
            quote_tier: tierC,
            profile_version: "v2.1-m2a",
            sent_confirmed: 0,
            payload: {
              prod: snapStateC.prod,
              qty: Number(snapStateC.qty || 1),
              fx: Number(snapStateC.fx || 7.1),
              unitFob: Number(snapStateC.unitFobUsd || 0),
              fobTotal: Number(snapStateC.fobUsd || 0),
              unitCif: Number(snapStateC.unitCifUsd || 0),
              cifTotal: Number(snapStateC.cifUsd || 0),
              freightUsd: Number(snapStateC.freightUsd || 0),
              marginPct: Number(snapStateC.actualMarginPct || snapStateC.marginPct || 0),
              country: snapStateC.country,
              port: snapStateC.port,
              payTerms: snapStateC.payTerms || "",
              fobStr: snapStateC.fobStr,
              cifStr: snapStateC.cifStr,
              summary: snapStateC.prod + " (" + snapStateC.qty + " " + (snapStateC.unitPlural || "units") + ") FOB " + snapStateC.fobStr + " / CIF " + snapStateC.cifStr
            }
          }).then(function(res){
            if(!res.ok){
              showToast("❌ 云端归档被拒绝：" + ((res.data && res.data.error) || ("HTTP " + res.status)));
              return;
            }
            updateCalc();
            if(window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.loadCloudActiveTab === "function"){
              window.FG_CLOUD_UI.loadCloudActiveTab();
            }
            showToast("☁️ 已为「" + cloudComp.canonical_name + "」归档 " + tierLabelC + " 报价到公司云端（" + refNoC + " · 全团队可见）", {
              label: "查看云端企业",
              onClick: function(){
                navigateTo("client-list");
                if(window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.openCloudCompanyDetail === "function"){
                  window.FG_CLOUD_UI.openCloudCompanyDetail(cloudCompId);
                }
              }
            });
          });
        });
        return;
      }

      var lead = cid ? findLeadById(cid) : null;
      if(!lead){
        showToast("请先在左侧选择要关联的客户（团队客户库或本机客户；如尚未录入，请先到「客户管理」新增）");
        if(sel) sel.focus();
        return;
      }
      var qDate = localDateStr();
      var snapState = Object.assign({}, s);
      var draftQid = _currentDraftQuoteId || window.FG_CORE.genStableId("qt");
      _currentDraftQuoteId = window.FG_CORE.genStableId("qt");
      commitQuoteSeqAsync(qDate).then(function(seqUsed){
        var curLead = findLeadById(cid) || lead;
        if(!Array.isArray(curLead.quotes)) curLead.quotes = [];
        var verNum = curLead.quotes.length + 1;
        var ver = "V" + verNum;
        var refNo = window.FG_CORE.formatQuoteRef({
          dateStr: qDate,
          clientName: curLead.company,
          deviceTag: getQuoteDeviceTag(),
          seq: seqUsed,
          version: verNum
        });
        var tierLabel = gate.quoteTier === "formal" ? "正式" : "参考";
        var snap = {
          quoteId: draftQid,
          refNo: refNo,
          ver: ver,
          quoteTier: gate.quoteTier,
          savedAt: localDateTimeStr(),
          date: qDate,
          prod: snapState.prod,
          qty: snapState.qty,
          priceMode: snapState.priceMode || "unit",
          taxMode: snapState.taxMode || "small_exempt",
          vatPct: snapState.vatPct,
          exTaxExtraPct: snapState.exTaxExtraPct || 0,
          decimalsOpt: snapState.decimalsOpt || "auto",
          decimals: snapState.decimals || 2,
          commBasis: snapState.commBasis || "cif_keep_amt",
          rawFac: snapState.rawFac,
          unitName: snapState.unitName || "units",
          unitSingular: snapState.unitSingular,
          unitPlural: snapState.unitPlural,
          country: snapState.country,
          port: snapState.port,
          destPort: snapState.destPort || "",
          freightNote: snapState.freightNote || "",
          rebPct: snapState.rebPct,
          fx: snapState.fx,
          marginPct: snapState.marginPct,
          minMarginFloorPct: snapState.minMarginFloorPct,
          actualMarginPct: snapState.actualMarginPct,
          locRmb: snapState.locRmb,
          costRmb: snapState.costRmb,
          fobProfitRmb: snapState.fobProfitRmb,
          fobProfitConservativeRmb: snapState.fobProfitConservativeRmb,
          fobProfitWithRebateRmb: snapState.fobProfitWithRebateRmb,
          cifProfitRmb: snapState.cifProfitRmb,
          freightUsd: snapState.freightUsd,
          insPct: snapState.insPct,
          insUsd: snapState.insUsd,
          bankUsd: snapState.bankUsd,
          commPct: snapState.commPct,
          dutyPct: snapState.dutyPct,
          unitFobUsd: snapState.unitFobUsd,
          fobUsd: snapState.fobUsd,
          unitCifUsd: snapState.unitCifUsd,
          cifUsd: snapState.cifUsd,
          fobStr: snapState.fobStr,
          cifStr: snapState.cifStr,
          validDays: snapState.validDays,
          lead: snapState.lead,
          payTerms: snapState.payTerms || "",
          owner: curLead.owner || defaultOwner || ""
        };
        curLead.quotes.unshift(snap);
        appendTimelineEntry(curLead, {
          channel: "报价归档",
          result: "归档 " + tierLabel + " 报价 " + ver + " (" + refNo + ")：" + snapState.prod + " (" + snapState.qty + " " + snapState.unitPlural + ") FOB " + snapState.fobStr + " / CIF " + snapState.cifStr + "（汇率 " + snapState.fx + "，折后利润率 " + Number(snapState.actualMarginPct || 0).toFixed(2) + "%）"
        });
        return saveSingleLead(curLead).then(function(){
          updateCalc();
          if(typeof renderTools === "function") renderTools();
          if(typeof render === "function") render();
          showToast("已为「" + curLead.company + "」归档 " + tierLabel + " 报价 " + ver + "（" + refNo + "）", {
            label: "查看报价版本",
            onClick: function(){
              navigateTo("client-list");
              if(typeof window.openClientDetail === "function") window.openClientDetail(curLead.id, "quote");
            }
          });
        });
      });
    });
  }

  window.loadIntoCalc = function(country, prod, clientId, quoteSnap){
    navigateTo("quote-calc");
    var isCloudBind = Boolean(clientId && String(clientId).indexOf("cloud:") === 0);
    if(country && window.FG_GEO) window.FG_GEO.selectOrAppendCountry(qcSel, country, false);
    var qcProdEl = document.getElementById("qcProdName");
    if(prod && qcProdEl){
      qcProdEl.value = window.FG_GEO ? window.FG_GEO.ensureEnglishProd(prod) : prod;
      if(isCloudBind) qcProdEl.dataset.fgCloudSource = "1";
      else delete qcProdEl.dataset.fgCloudSource;
    } else if(qcProdEl && !isCloudBind){
      delete qcProdEl.dataset.fgCloudSource;
    }
    syncCountryDuty();
    if(typeof window.refreshQuoteClientSelect === "function") window.refreshQuoteClientSelect();
    var cSel = document.getElementById("qcBindClient");
    if(cSel){
      cSel.value = clientId || "";
      if(isCloudBind) cSel.dataset.fgCloudSource = "1";
      else delete cSel.dataset.fgCloudSource;
      renderQuoteDdGateUI(_lastQuoteState && _lastQuoteState.belowProfitFloor);
    }
    var boundLd = (clientId && !isCloudBind && typeof findLeadById === "function") ? findLeadById(clientId) : null;
    if(boundLd && typeof window.setActiveClientContext === "function") window.setActiveClientContext(boundLd);
    if(quoteSnap && typeof quoteSnap === "object"){
      if(quoteSnap.priceMode && quoteSnap.priceMode !== qcPriceMode && modePills){
        qcPriceMode = quoteSnap.priceMode;
        var facEl = document.getElementById("qcFactoryRmb");
        if(facEl) facEl.step = (qcPriceMode === "total") ? "1000" : "10";
        modePills.querySelectorAll("button[data-qcmode]").forEach(function(x){
          var on = x.getAttribute("data-qcmode") === qcPriceMode;
          x.setAttribute("aria-pressed", on ? "true" : "false");
          x.classList.toggle("primary", on);
        });
      }
      var setVal = function(id, val){ var el = document.getElementById(id); if(el && val != null && val !== "") el.value = val; };
      setVal("qcProdName", quoteSnap.prod);
      if(quoteSnap.taxMode) setVal("qcTaxMode", quoteSnap.taxMode);
      if(quoteSnap.vatPct != null) setVal("qcVatPct", quoteSnap.vatPct);
      if(quoteSnap.exTaxExtraPct != null) setVal("qcExTaxExtraPct", quoteSnap.exTaxExtraPct);
      if(quoteSnap.decimalsOpt) setVal("qcDecimals", quoteSnap.decimalsOpt);
      if(quoteSnap.commBasis) setVal("qcCommBasis", quoteSnap.commBasis);
      if(quoteSnap.rawFac != null) setVal("qcFactoryRmb", quoteSnap.rawFac);
      setVal("qcQty", quoteSnap.qty);
      setVal("qcUnitName", quoteSnap.unitName);
      if(quoteSnap.rebPct != null) setVal("qcRebate", quoteSnap.rebPct);
      setVal("qcFx", quoteSnap.fx);
      if(window.friesgoMarkQuoteFxTouched) window.friesgoMarkQuoteFxTouched();
      setVal("qcMargin", quoteSnap.marginPct);
      if(quoteSnap.locRmb != null) setVal("qcLocalRmb", quoteSnap.locRmb);
      if(quoteSnap.freightUsd != null) setVal("qcFreightUsd", quoteSnap.freightUsd);
      if(quoteSnap.insPct != null) setVal("qcInsPct", quoteSnap.insPct);
      if(quoteSnap.bankUsd != null) setVal("qcBankUsd", quoteSnap.bankUsd);
      if(quoteSnap.commPct != null) setVal("qcCommPct", quoteSnap.commPct);
      if(quoteSnap.dutyPct != null) setVal("qcDutyPct", quoteSnap.dutyPct);
      setVal("qcPort", quoteSnap.port);
      if(quoteSnap.destPort != null){ var dp = document.getElementById("qcDestPort"); if(dp) dp.value = quoteSnap.destPort; }
      if(quoteSnap.freightNote != null){ var fn = document.getElementById("qcFreightNote"); if(fn) fn.value = quoteSnap.freightNote; }
      setVal("qcLeadDays", quoteSnap.lead);
      setVal("qcValidDays", quoteSnap.validDays);
      if(quoteSnap.payTerms) setVal("qcPayTerms", quoteSnap.payTerms);
      updateCalc();
      showToast("已载入历史报价版本 " + (quoteSnap.ver || "") + "（" + (quoteSnap.refNo || quoteSnap.date || "") + "）");
      return;
    }
    updateCalc();
    showToast("已载入「"+(CN[country]||country)+"」参考关税到算报价");
  };

  /* Trust Hooks text by language */
  var HOOK_TEXT = {
    en: {
      cad: "Full CAD/3D drawings & technical datasheets (TDS) provided before ordering",
      sgs: "Pre-shipment SGS / BV / TUV third-party inspection fully supported",
      co: "Preferential Certificate of Origin (Form E / RCEP / FTA) available to lower import duty",
      mix: "One-stop multi-category consolidation into a single container to cut ocean freight",
      sample: "Sample dispatch & live factory video tour available upon request"
    },
    vi: {
      cad: "Cung cấp bản vẽ CAD/3D và thông số kỹ thuật (TDS) trước khi đặt hàng",
      sgs: "Hỗ trợ kiểm định độc lập SGS / BV / TUV trước khi giao hàng",
      co: "Cấp đầy đủ C/O Form E / RCEP ưu đãi giảm thuế nhập khẩu về Việt Nam",
      mix: "Gom nhiều danh mục thiết bị công nghiệp chung 1 container giúp tiết kiệm cước biển",
      sample: "Hỗ trợ gửi mẫu thử và gọi video tham quan nhà máy trực tiếp"
    },
    id: {
      cad: "Menyediakan gambar teknis CAD/3D dan datasheet (TDS) sebelum pemesanan",
      sgs: "Mendukung inspeksi pihak ketiga SGS / BV / TUV sebelum pengiriman",
      co: "Tersedia Form E / RCEP untuk tarif bea masuk preferensial",
      mix: "Konsolidasi berbagai kategori produk industri dalam satu kontainer untuk hemat ongkir",
      sample: "Tersedia pengiriman sampel dan tur pabrik via video call"
    },
    th: {
      cad: "มีแบบทางเทคนิค CAD/3D และสเปกสินค้า (TDS) ให้ตรวจสอบก่อนสั่งซื้อ",
      sgs: "รองรับการตรวจสอบสินค้าก่อนจัดส่งโดย SGS / BV / TUV",
      co: "ออกใบรับรองแหล่งกำเนิดสินค้า Form E / RCEP เพื่อลดภาษีนำเข้าได้",
      mix: "รวมสินค้าอุตสาหกรรมหลายหมวดในตู้คอนเทนเนอร์เดียว ช่วยประหยัดค่าขนส่ง",
      sample: "สามารถส่งตัวอย่างสินค้าและวิดีโอคอลเยี่ยมชมโรงงานได้"
    },
    ar: {
      cad: "توفير رسومات CAD/3D والبيانات الفنية الكاملة قبل الطلب",
      sgs: "دعم الفحص قبل الشحن عبر SGS / BV / TUV وشهادات SABER/G-Mark",
      co: "توفير شهادة المنشأ وكافة مستندات التخليص الجمركي الرسمية",
      mix: "تجميع عدة فئات صناعية في حاوية واحدة لتقليل تكاليف الشحن البحري",
      sample: "إمكانية إرسال عينات وجولة فيديو مباشرة داخل المصنع"
    },
    es: {
      cad: "Planos CAD/3D y fichas técnicas (TDS) disponibles antes de confirmar pedido",
      sgs: "Inspección previa al embarque con SGS / BV / TUV totalmente compatible",
      co: "Certificado de Origen preferencial (TLC / Form F según destino) para reducir aranceles",
      mix: "Consolidación multi-categoría en un solo contenedor para ahorrar flete marítimo",
      sample: "Envío de muestras y videollamada en vivo desde fábrica disponibles"
    },
    pt: {
      cad: "Desenhos CAD/3D e especificações técnicas (TDS) enviados antes do pedido",
      sgs: "Inspeção pré-embarque via SGS / BV / TUV totalmente aceita",
      co: "Documentação completa de exportação para desembaraço ágil no Brasil",
      mix: "Consolidação de múltiplos itens industriais no mesmo contêiner reduzindo o frete",
      sample: "Envio de amostras e visita virtual à fábrica por vídeo disponíveis"
    },
    fr: {
      cad: "Plans CAD/3D et fiches techniques (TDS) fournis avant commande",
      sgs: "Inspection avant expédition par SGS / BV / TUV acceptée",
      co: "Documentation d'origine et conformité export complète",
      mix: "Groupage multi-catégories dans un seul conteneur pour réduire le fret",
      sample: "Envoi d'échantillons et visite vidéo d'usine disponibles"
    },
    de: {
      cad: "CAD/3D-Zeichnungen und technische Datenblätter (TDS) vorab verfügbar",
      sgs: "Vorversandprüfung durch SGS / BV / TÜV problemlos möglich",
      co: "Vollständige Export-, CE- und Ursprungsdokumentation",
      mix: "Gebündelte Container-Konsolidierung mehrerer Industriegruppen spart Frachtkosten",
      sample: "Musterversand und Live-Video-Werksbesichtigung auf Anfrage"
    },
    ru: {
      cad: "Предоставляем чертежи CAD/3D и техпаспорта (TDS) до размещения заказа",
      sgs: "Возможна предотгрузочная инспекция SGS / BV / TUV",
      co: "Полный пакет экспортных и сертификационных документов",
      mix: "Сборная консолидация разных категорий оборудования в один контейнер для экономии фрахта",
      sample: "Доступна отправка образцов и видеоэкскурсия по производству"
    }
  };

  var TEMPLATES = {
    en: {
      first: {
        sub: "Industrial Supply Inquiry: {prod} for {comp} | FriesGo Global",
        body: "Dear {contact},\n\nHope this email finds you well.\n\nWe noticed {comp}'s operations in {country} and would like to introduce FriesGo Global — an industrial equipment supplier from China covering valves, pumps, cables, machinery, and steel hardware.\n\nFor your {prod} requirements{edgeParen}:\n{hooks}\n\nMay I share our product catalog and prepare a reference FOB/CIF quotation based on your specifications? Happy to connect by email or WhatsApp.\n\nBest regards,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: Technical Specifications & Quotation for {prod} — {comp}",
        body: "Dear {contact},\n\nFollowing up briefly on my earlier note regarding {prod}.\n\nIf {comp} has an upcoming requirement or BOQ, we would be glad to prepare a tailored FOB/CIF quotation and confirm applicable technical and export documentation for {country}.{coFollowEn}\n\nJust reply with your target specifications or quantity, and we will respond promptly.\n\nBest regards,\n{sender}\n{phone}"
      },
      wa: {
        sub: "（WhatsApp 无需主题，直接发下方正文）",
        body: "Hi {contact}, this is {sender} from FriesGo Global. We supply {prod} from China{edgeParen}. May I send our product catalog for {comp}'s reference?"
      }
    },
    vi: {
      first: {
        sub: "Giới thiệu nguồn cung {prod} từ Trung Quốc cho {comp}",
        body: "Kính gửi {contact},\n\nChúng tôi là FriesGo Global — đơn vị cung cấp thiết bị công nghiệp từ Trung Quốc (van công nghiệp, máy bơm, cáp điện, máy móc và ngũ kim).\n\nĐối với nhu cầu {prod} của {comp}{edgeParen}:\n{hooks}\n\nAnh/Chị có tiện nhận catalog và báo giá FOB/CIF tham khảo theo thông số yêu cầu không ạ? Rất mong trao đổi nhanh qua Zalo/WhatsApp.\n\nTrân trọng,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: Thông số kỹ thuật & báo giá {prod} — {comp}",
        body: "Kính gửi {contact},\n\nEm xin nhắn lại về email trước liên quan đến {prod}. Nếu {comp} đang có danh mục (BOQ) hoặc thông số dự kiến, bên em sẵn sàng báo giá FOB/CIF chi tiết và xác nhận hồ sơ xuất khẩu phù hợp về {country}.{coFollowVi}\n\nAnh/Chị chỉ cần gửi thông số hoặc số lượng dự kiến để bên em hỗ trợ sớm nhé ạ.\n\nTrân trọng,\n{sender}\n{phone}"
      },
      wa: {
        sub: "（Zalo / WhatsApp 简短打招呼）",
        body: "Chào Anh/Chị {contact}, em là {sender} từ FriesGo Global. Bên em cung cấp {prod} từ Trung Quốc{edgeParen}. Em gửi catalog cho {comp} tham khảo nhé?"
      }
    },
    id: {
      first: {
        sub: "Penawaran {prod} dari Tiongkok untuk {comp} | FriesGo Global",
        body: "Yth. Bapak/Ibu {contact},\n\nKami dari FriesGo Global — pemasok peralatan industri dari Tiongkok (valve, pompa, kabel, mesin industri, dan perkakas).\n\nUntuk kebutuhan {prod} di {comp}{edgeParen}:\n{hooks}\n\nBolehkah kami kirimkan katalog dan estimasi harga FOB/CIF sesuai spesifikasi {comp}?\n\nHormat kami,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: Spesifikasi teknis & penawaran {prod} — {comp}",
        body: "Yth. Bapak/Ibu {contact},\n\nMenindaklanjuti email saya sebelumnya soal {prod}. Apabila tim {comp} memiliki spesifikasi atau BOQ yang sedang dievaluasi, kami siap menyiapkan penawaran FOB/CIF serta konfirmasi dokumen ekspor untuk {country}.{coFollowId}\n\nSilakan bagikan spesifikasi Anda agar kami bantu hitung.\n\nHormat kami,\n{sender}\n{phone}"
      },
      wa: {
        sub: "（WhatsApp 简短打招呼）",
        body: "Halo Bapak/Ibu {contact}, saya {sender} dari FriesGo Global. Kami memasok {prod} dari Tiongkok{edgeParen}. Boleh saya kirim katalog untuk {comp}?"
      }
    },
    th: {
      first: {
        sub: "แนะนำสินค้า {prod} จากประเทศจีนสำหรับ {comp} | FriesGo Global",
        body: "เรียนคุณ {contact},\n\nเราคือ FriesGo Global ผู้จัดจำหน่ายอุปกรณ์อุตสาหกรรมจากประเทศจีน (วาล์ว ปั๊มน้ำ สายไฟ เครื่องจักร และฮาร์ดแวร์อุตสาหกรรม)\n\nสำหรับความต้องการ {prod} ของ {comp}{edgeParen}:\n{hooks}\n\nขออนุญาตส่งแคตตาล็อกและราคาอ้างอิง FOB/CIF ตามสเปกที่ต้องการให้พิจารณาได้ไหมครับ สามารถติดต่อผ่าน LINE หรือ WhatsApp ได้เช่นกัน\n\nขอแสดงความนับถือ,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: ข้อมูลสเปกสินค้าและใบเสนอราคา {prod} — {comp}",
        body: "เรียนคุณ {contact},\n\nขอติดตามอีเมลก่อนหน้าเกี่ยวกับ {prod} หากทีมงาน {comp} มีรายการสเปกหรือ BOQ เรายินดีจัดทำใบเสนอราคา FOB/CIF และยืนยันเอกสารส่งออกที่เกี่ยวข้องสำหรับ {country}.{coFollowTh}\n\nสามารถส่งสเปกหรือปริมาณที่ต้องการให้เราประเมินได้เลยครับ\n\nขอแสดงความนับถือ,\n{sender}\n{phone}"
      },
      wa: {
        sub: "（LINE / WhatsApp 简短打招呼）",
        body: "สวัสดีครับคุณ {contact} ผม {sender} จาก FriesGo Global จำหน่าย {prod} จากจีน{edgeParen} ขออนุญาตส่งแคตตาล็อกให้ {comp} พิจารณานะครับ?"
      }
    },
    ar: {
      first: {
        sub: "توريد {prod} من الصين — عرض استرشادي لشركة {comp}",
        body: "السيد/السيدة {contact} المحترم(ة)،\n\nنحن شركة FriesGo Global، مورد معدات صناعية من الصين (الصمامات، المضخات، الكابلات، الآلات والمستلزمات الصناعية).\n\nلتلبية احتياجات شركة {comp} من {prod}{edgeParen}:\n{hooks}\n\nهل يمكننا إرسال الكتالوج وعرض السعر الاسترشادي (FOB/CIF) بناءً على مواصفاتكم؟ يسعدنا التواصل عبر واتساب.\n\nمع خالص التحية،\n{sender}\n{phone}"
      },
      followup: {
        sub: "متابعة: المواصفات الفنية وعرض السعر لـ {prod} — {comp}",
        body: "السيد/السيدة {contact} المحترم(ة)،\n\nمتابعة سريعة بخصوص {prod}. إذا كان لدى شركة {comp} جدول كميات (BOQ) أو مواصفات مطلوبة، يسعدنا إعداد عرض سعر FOB/CIF وتأكيد مستندات التصدير المطلوبة لوجهة {country}.{coFollowEn}\n\nأرسلوا لنا المواصفات وسنوافيكم بالتفاصيل.\n\nمع التحية،\n{sender}\n{phone}"
      },
      wa: {
        sub: "（WhatsApp 简短打招呼）",
        body: "مرحباً {contact}، معك {sender} من FriesGo Global. نقوم بتوريد {prod} من الصين{edgeParen}. هل يمكنني إرسال الكتالوج لشركة {comp}؟"
      }
    },
    es: {
      first: {
        sub: "Suministro de {prod} desde China para {comp} | FriesGo Global",
        body: "Estimado/a {contact},\n\nSomos FriesGo Global, proveedor de equipos industriales en China (válvulas, bombas, cables, maquinaria y ferretería industrial).\n\nPara las necesidades de {prod} de {comp}{edgeParen}:\n{hooks}\n\n¿Me permitiría enviarle nuestro catálogo y una cotización referencial FOB/CIF según sus especificaciones? También podemos conversar por WhatsApp.\n\nSaludos cordiales,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: Especificaciones técnicas y cotización para {prod} — {comp}",
        body: "Estimado/a {contact},\n\nHago un breve seguimiento sobre {prod}. Si {comp} cuenta con una lista de cantidades (BOQ) o especificaciones técnicas, con gusto preparamos una cotización FOB/CIF y confirmamos la documentación de exportación aplicable para {country}.{coFollowEs}\n\nQuedo atento a sus requerimientos.\n\nSaludos,\n{sender}\n{phone}"
      },
      wa: {
        sub: "（WhatsApp 简短打招呼）",
        body: "Hola {contact}, soy {sender} de FriesGo Global. Suministramos {prod} desde China{edgeParen}. ¿Le envío nuestro catálogo referencial para {comp}?"
      }
    },
    pt: {
      first: {
        sub: "Fornecimento de {prod} da China para {comp} | FriesGo Global",
        body: "Prezado(a) {contact},\n\nSomos a FriesGo Global, fornecedora de equipamentos industriais na China (válvulas, bombas, cabos, máquinas e ferragens).\n\nPara sua demanda de {prod} na {comp}{edgeParen}:\n{hooks}\n\nPosso enviar nosso catálogo e uma cotação referencial FOB/CIF conforme suas especificações?\n\nAtenciosamente,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: Especificações técnicas e documentação de exportação para {prod} — {comp}",
        body: "Prezado(a) {contact},\n\nFaço um breve acompanhamento sobre {prod}. Caso a {comp} tenha uma lista de especificações ou BOQ, podemos preparar uma cotação FOB/CIF e confirmar a documentação de exportação aplicável para {country}.\n\nFico à disposição.\n\nAtenciosamente,\n{sender}\n{phone}"
      },
      wa: {
        sub: "（WhatsApp 简短打招呼）",
        body: "Olá {contact}, aqui é {sender} da FriesGo Global. Fornecemos {prod} da China{edgeParen}. Posso enviar nosso catálogo para a {comp}?"
      }
    },
    fr: {
      first: {
        sub: "Fourniture de {prod} depuis la Chine pour {comp} | FriesGo Global",
        body: "Bonjour {contact},\n\nNous sommes FriesGo Global, fournisseur chinois d'équipements industriels (vannes, pompes, câbles, machines et quincaillerie).\n\nPour vos besoins en {prod} chez {comp}{edgeParen} :\n{hooks}\n\nPuis-je vous transmettre notre catalogue et une offre FOB/CIF sur la base de votre cahier des charges ?\n\nCordialement,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re : Spécifications techniques & devis — {prod} pour {comp}",
        body: "Bonjour {contact},\n\nJe reviens vers vous concernant {prod}. Si {comp} dispose d'un cahier des charges ou d'un quantitatif, nous serions ravis de préparer une offre FOB/CIF et de confirmer la documentation export requise pour {country}.\n\nCordialement,\n{sender}\n{phone}"
      },
      wa: {
        sub: "（WhatsApp 简短打招呼）",
        body: "Bonjour {contact}, je suis {sender} de FriesGo Global. Nous fournissons {prod} depuis la Chine{edgeParen}. Puis-je vous envoyer notre catalogue pour {comp} ?"
      }
    },
    de: {
      first: {
        sub: "Lieferung von {prod} aus China für {comp} | FriesGo Global",
        body: "Sehr geehrte(r) {contact},\n\nwir sind FriesGo Global, Anbieter für Industriebedarf aus China (Ventile, Pumpen, Kabel, Maschinen und Werkzeuge).\n\nFür Ihren Bedarf an {prod} bei {comp}{edgeParen}:\n{hooks}\n\nDarf ich Ihnen unseren Katalog und ein unverbindliches FOB/CIF-Angebot auf Basis Ihrer Spezifikation zusenden?\n\nMit freundlichen Grüßen,\n{sender}\n{phone}"
      },
      followup: {
        sub: "AW: Technische Spezifikation & Angebot für {prod} – {comp}",
        body: "Sehr geehrte(r) {contact},\n\nkurze Nachfrage zu {prod}. Senden Sie uns gerne Ihre Spezifikation oder Stückliste für {comp}, damit wir ein passendes FOB/CIF-Angebot erstellen und die erforderlichen Exportdokumente für {country} abstimmen können.\n\nMit freundlichen Grüßen,\n{sender}\n{phone}"
      },
      wa: {
        sub: "（WhatsApp 简短打招呼）",
        body: "Hallo {contact}, hier ist {sender} von FriesGo Global. Wir liefern {prod} aus China{edgeParen}. Darf ich unseren Katalog für {comp} zusenden?"
      }
    },
    ru: {
      first: {
        sub: "Поставки {prod} из Китая для {comp} | FriesGo Global",
        body: "Здравствуйте, {contact}!\n\nКомпания FriesGo Global — поставщик промышленного оборудования из Китая (клапаны, насосы, кабель, станки и метизы).\n\nДля задач {comp} по {prod}{edgeParen}:\n{hooks}\n\nМогу ли я направить каталог и подготовить расчёт FOB/CIF по вашей спецификации?\n\nС уважением,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: Спецификация и коммерческое предложение на {prod} для {comp}",
        body: "Здравствуйте, {contact}!\n\nНапоминаю о письме по {prod}. Пришлите, пожалуйста, спецификацию или перечень позиций для {comp} — подготовим расчёт FOB/CIF и уточним комплект экспортных документов для {country}.\n\nС уважением,\n{sender}\n{phone}"
      },
      wa: {
        sub: "（Telegram / WhatsApp 简短打招呼）",
        body: "Здравствуйте, {contact}! Меня зовут {sender}, FriesGo Global. Поставляем {prod} из Китая{edgeParen}. Направить вам каталог для {comp}?"
      }
    }
  };

  function copyTxt(txt, label){
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(txt).then(function(){ showToast("已复制"+label); });
    } else {
      var ta = document.createElement("textarea"); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta);
      showToast("已复制"+label);
    }
  }

  var EXTRA_CADENCE = {
    case: {
      en: {
        sub: "Coordinating multi-SKU industrial sourcing for {prod} in {country}",
        body: "Dear {contact},\n\nHope your week is going well.\n\nIndustrial buyers in {country} often tell us their biggest challenge is managing consistent quality and shipment schedules across separate small factories.\n\nAt FriesGo Global, we coordinate sourcing and export inspection for {prod}{edgeParen} under one supplier contact so your team spends less time chasing multiple vendors.\n\nWould it be helpful if I shared our product overview and prepared a reference quotation for {comp}?\n\nBest regards,\n{sender}\n{phone}"
      },
      es: {
        sub: "Coordinación de compras industriales de {prod} para {country}",
        body: "Estimado/a {contact},\n\nMuchos compradores industriales en {country} nos comentan que su mayor reto es coordinar calidad y entregas entre varias fábricas.\n\nEn FriesGo Global centralizamos el suministro de {prod}{edgeParen} bajo un solo punto de contacto.\n\n¿Le gustaría recibir nuestro catálogo referencial y evaluar una cotización para {comp}?\n\nSaludos,\n{sender}\n{phone}"
      },
      vi: {
        sub: "Giải pháp tối ưu tiến độ & đầu mối thu mua {prod}",
        body: "Kính gửi {contact},\n\nNhiều doanh nghiệp tại {country} gặp khó khi phải làm việc với nhiều xưởng nhỏ lẻ. FriesGo Global hỗ trợ cung ứng đồng bộ {prod}{edgeParen} qua một đầu mối xuất khẩu duy nhất.\n\nEm gửi Anh/Chị catalog và bảng giá tham khảo cho {comp} nhé?\n\nTrân trọng,\n{sender}\n{phone}"
      },
      id: {
        sub: "Solusi koordinasi pengadaan {prod} untuk {comp}",
        body: "Yth. Bapak/Ibu {contact},\n\nBanyak pembeli industri menghadapi kendala koordinasi saat membeli dari banyak pabrik terpisah. FriesGo Global membantu pasokan {prod}{edgeParen} melalui satu kontak terpadu.\n\nBolehkah saya kirimkan katalog dan estimasi harga untuk {comp}?\n\nHormat kami,\n{sender}\n{phone}"
      },
      pt: {
        sub: "Coordenação de compras industriais de {prod} para {country}",
        body: "Prezado(a) {contact},\n\nMuitos importadores industriais em {country} enfrentam atrasos ao lidar com várias fábricas separadas. Na FriesGo Global centralizamos o fornecimento de {prod}{edgeParen} com um único ponto de contato.\n\nPosso enviar nosso catálogo e preços referenciais para a {comp}?\n\nAtenciosamente,\n{sender}\n{phone}"
      },
      th: {
        sub: "ลดความยุ่งยากในการจัดซื้อ {prod} จากหลายโรงงาน",
        body: "เรียนคุณ {contact},\n\nผู้ซื้ออุตสาหกรรมมักพบความยุ่งยากเมื่อต้องประสานงานหลายโรงงานย่อย FriesGo Global ช่วยดูแลการจัดหา {prod}{edgeParen} ผ่านผู้ติดต่อรายเดียว\n\nสะดวกให้ผมส่งแคตตาล็อกและราคาอ้างอิงให้ {comp} พิจารณาไหมครับ?\n\nขอแสดงความนับถือ,\n{sender}\n{phone}"
      },
      ar: {
        sub: "تبسيط توريد {prod} لشركة {comp} عبر مورد موحد",
        body: "السادة {contact} المحترمون،\n\nيواجه كثير من مشتري المعدات الصناعية في {country} صعوبة في تنسيق التوريد بين عدة مصانع متفرقة. في FriesGo Global نوفر لكم {prod}{edgeParen} عبر نقطة تواصل واحدة.\n\nهل يناسبكم إرسال الكتالوج وعرض سعر استرشادي؟\n\nمع خالص التحية،\n{sender}\n{phone}"
      }
    },
    logistics: {
      en: {
        sub: "Mixed-container consolidation option for {comp}: {prod}",
        body: "Dear {contact},\n\nQuick note from a logistics angle: if {comp} imports multiple industrial SKUs (such as {prod} along with fittings, cables or hardware) in smaller batches, separate LCL shipments can increase freight and port handling costs.\n\nWe can discuss consolidating eligible items into a single 20'GP or 40'HQ shipment under one set of shipping documents.{coFollowEn}\n\nHappy to calculate a reference FOB/CIF estimate if you share a rough item list.\n\nBest regards,\n{sender}\n{phone}"
      },
      es: {
        sub: "Opción de contenedor consolidado para {comp}: {prod}",
        body: "Estimado/a {contact},\n\nSi {comp} importa varios artículos industriales en lotes pequeños, el flete LCL por separado suele elevar los costos de transporte y puerto. Podemos evaluar consolidar {prod} junto con accesorios relacionados en un solo contenedor (20'GP/40'HQ) con un único B/L.{coFollowEs}\n\nSi me comparte una lista tentativa, le preparo un estimado FOB/CIF.\n\nSaludos,\n{sender}\n{phone}"
      },
      vi: {
        sub: "Giải pháp ghép container nhiều mã hàng cho {comp}: {prod}",
        body: "Kính gửi {contact},\n\nNếu {comp} nhập nhiều mã vật tư công nghiệp (như {prod} cùng phụ kiện liên quan) với số lượng vừa phải, đi hàng lẻ LCL riêng lẻ thường tăng chi phí cước & phí cảng.\n\nFriesGo Global có thể trao đổi phương án gom hàng vào 1 container 20'GP/40'HQ với một bộ chứng từ vận đơn B/L.{coFollowVi}\n\nAnh/Chị gửi danh mục dự kiến để em tính nhanh báo giá FOB/CIF nhé!\n\nTrân trọng,\n{sender}\n{phone}"
      },
      id: {
        sub: "Opsi konsolidasi kontainer untuk {comp}: {prod}",
        body: "Yth. Bapak/Ibu {contact},\n\nJika {comp} mengimpor beberapa jenis produk industri dalam jumlah campuran, pengiriman LCL terpisah biasanya menambah biaya logistik. Kami dapat membantu evaluasi konsolidasi pesanan {prod} ke dalam satu kontainer 20'GP/40'HQ dengan satu B/L.{coFollowId}\n\nKirimkan daftar perkiraan item Anda agar kami hitungkan estimasi FOB/CIF.\n\nHormat kami,\n{sender}\n{phone}"
      },
      pt: {
        sub: "Opção de contêiner consolidado para {comp}: {prod}",
        body: "Prezado(a) {contact},\n\nSe a {comp} importa vários itens industriais em lotes menores, o frete LCL de fábricas separadas costuma elevar o custo logístico. Podemos avaliar a consolidação de {prod} e itens complementares em um único contêiner 20'GP ou 40'HQ com apenas um B/L.\n\nPosso preparar uma estimativa rápida FOB/CIF se compartilhar uma lista inicial.\n\nAtenciosamente,\n{sender}\n{phone}"
      },
      th: {
        sub: "ทางเลือกรวมตู้คอนเทนเนอร์สำหรับ {comp}: {prod}",
        body: "เรียนคุณ {contact},\n\nหาก {comp} นำเข้าสินค้าอุตสาหกรรมหลายรายการในปริมาณไม่เต็มตู้ต่อรายการ การส่งแบบ LCL แยกโรงงานมักเพิ่มค่าขนส่งและค่าท่าเรือ เราสามารถพิจารณารวมสินค้า {prod} และรายการที่เกี่ยวข้องในตู้ 20'GP หรือ 40'HQ ด้วย B/L ใบเดียว.{coFollowTh}\n\nส่งรายการคร่าวๆ มาให้เราประเมินราคา FOB/CIF ได้เลยครับ\n\nขอแสดงความนับถือ,\n{sender}\n{phone}"
      },
      ar: {
        sub: "خيار دمج الحاويات لشركة {comp}: {prod}",
        body: "السادة {contact} المحترمون،\n\nإذا كانت {comp} تستورد عدة أصناف صناعية بكميات متنوعة، فإن الشحن الجزئي LCL من مصانع متفرقة يرفع تكلفة الشحن والتخليص. يمكننا دراسة تجميع طلبات {prod} والأصناف المكملة في حاوية واحدة 20'GP أو 40'HQ ببوليصة شحن واحدة (B/L).\n\nيسعدنا إعداد تقدير سريع بأسعار FOB/CIF فور مشاركة قائمة أولية.\n\nمع خالص التحية،\n{sender}\n{phone}"
      }
    },
    breakup: {
      en: {
        sub: "Should I close your file for {prod}?",
        body: "Dear {contact},\n\nI haven't heard back, so I assume {prod} sourcing isn't an active priority for {comp} right now—which is completely fine.\n\nShould I close your file for this quarter, or would you like me to keep our catalog on hand and check back later in the year?\n\nEither way, wishing {comp} continued success in {country}.\n\nBest regards,\n{sender}\n{phone}"
      },
      es: {
        sub: "¿Cierro por ahora su solicitud sobre {prod}?",
        body: "Estimado/a {contact},\n\nAl no recibir respuesta, entiendo que por ahora {prod} no es prioridad para {comp}. ¿Prefiere que cierre este seguimiento por este trimestre o le escribo más adelante?\n\nLe deseo mucho éxito a {comp}.\n\nSaludos,\n{sender}\n{phone}"
      },
      vi: {
        sub: "Em xin phép đóng hồ sơ báo giá {prod} nhé ạ?",
        body: "Kính gửi {contact},\n\nVì chưa thấy Anh/Chị phản hồi nên em hiểu hiện tại {comp} chưa có kế hoạch nhập {prod}. Anh/Chị có muốn em tạm đóng hồ sơ quý này, hay lưu lại để trao đổi khi có dự án mới không ạ?\n\nChúc {comp} ngày càng phát triển.\n\nTrân trọng,\n{sender}\n{phone}"
      },
      id: {
        sub: "Apakah saya tutup sementara berkas penawaran {prod} untuk {comp}?",
        body: "Yth. Bapak/Ibu {contact},\n\nKarena belum ada balasan, saya berasumsi pengadaan {prod} belum menjadi prioritas {comp} saat ini. Apakah sebaiknya saya tutup dulu follow-up kuartal ini, atau tetap simpan katalog kami untuk proyek mendatang?\n\nSemoga {comp} semakin sukses.\n\nHormat kami,\n{sender}\n{phone}"
      },
      pt: {
        sub: "Posso encerrar por enquanto seu atendimento sobre {prod}?",
        body: "Prezado(a) {contact},\n\nComo não tive retorno, entendo que {prod} não é prioridade para a {comp} neste momento. Prefere que eu encerre este acompanhamento neste trimestre ou mantenha nosso catálogo salvo para projetos futuros?\n\nDesejo muito sucesso à {comp}.\n\nAtenciosamente,\n{sender}\n{phone}"
      },
      th: {
        sub: "ขออนุญาตปิดเรื่องใบเสนอราคา {prod} ชั่วคราวก่อนนะครับ?",
        body: "เรียนคุณ {contact},\n\nเนื่องจากยังไม่ได้รับการตอบกลับ ผมขอเข้าใจว่าช่วงนี้ {comp} ยังไม่ได้เร่งจัดซื้อ {prod} ครับ ไม่ทราบว่าให้ผมปิดการติดตามสำหรับไตรมาสนี้ก่อน หรือเก็บแคตตาล็อกไว้ติดต่อใหม่เมื่อมีโปรเจกต์ถัดไปดีครับ?\n\nขอให้ {comp} ประสบความสำเร็จยิ่งๆ ขึ้นไปครับ\n\nขอแสดงความนับถือ,\n{sender}\n{phone}"
      },
      ar: {
        sub: "هل أغلق ملف تسعير {prod} مؤقتاً لشركة {comp}؟",
        body: "السادة {contact} المحترمون،\n\nنظراً لعدم تلقّي رد، أفترض أن توريد {prod} ليس ضمن أولويات {comp} حالياً. هل تفضلون إغلاق المتابعة لهذا الربع مؤقتاً، أم الاحتفاظ بكتالوجنا للتواصل لاحقاً عند بدء مشروع جديد؟\n\nنتمنى لشركة {comp} دوام التوفيق والنجاح.\n\nمع خالص التحية،\n{sender}\n{phone}"
      }
    }
  };

  /* Restore persisted rep sender & phone profile */
  (function(){
    try {
      var prof = JSON.parse(localStorage.getItem("friesgo_profile") || "null");
      if(prof){
        if(prof.sender) document.getElementById("emSender").value = prof.sender;
        if(prof.phone) document.getElementById("emPhone").value = prof.phone;
      }
    } catch(e){}
  })();
  function saveRepProfile(){
    try {
      localStorage.setItem("friesgo_profile", JSON.stringify({
        sender: document.getElementById("emSender").value.trim(),
        phone: document.getElementById("emPhone").value.trim()
      }));
    } catch(e){}
    if(typeof window.refreshFormalRfq === "function") window.refreshFormalRfq();
    if(typeof window.refreshRadarPitches === "function") window.refreshRadarPitches();
  }

  function syncEmailStageLabels(lang){
    var sel = document.getElementById("emType");
    if(!sel) return;
    Array.prototype.forEach.call(sel.options, function(opt){
      var base = opt.getAttribute("data-base") || opt.textContent.replace(/（暂用英文版）$/, "");
      var k = opt.value;
      var willFallback = false;
      if(lang !== "en"){
        var hasCatalogTpl = !!(window.FG_I18N_CATALOG && typeof window.FG_I18N_CATALOG.getEmailTemplate === "function" && window.FG_I18N_CATALOG.getEmailTemplate(lang, k));
        if(EXTRA_CADENCE[k]) willFallback = !(EXTRA_CADENCE[k][lang] || hasCatalogTpl);
        else willFallback = !((TEMPLATES[lang] && TEMPLATES[lang][k]) || hasCatalogTpl);
      }
      opt.textContent = base + (willFallback ? "（暂用英文版）" : "");
    });
  }

  function updateEmail(){
    var c = emSel.value, lang = document.getElementById("emLang").value, type = document.getElementById("emType").value;
    syncEmailStageLabels(lang);
    var ftaOk = hasChinaFta(c);
    var coCb = document.getElementById("emCoHookCb");
    var coLbl = document.getElementById("emCoHookLabel");
    var coHint = document.getElementById("emCoFtaHint");
    if(coCb){
      if(!ftaOk){
        coCb.checked = false;
        coCb.disabled = true;
        if(coLbl) coLbl.style.opacity = "0.52";
        if(coHint) coHint.textContent = "原产地证提示：" + (CN[c]||c) + " 暂未查到对华优惠自贸协定，已自动禁用优惠原产地证勾选，避免误承诺降税。";
      } else {
        coCb.disabled = false;
        if(coLbl) coLbl.style.opacity = "";
        var ftaTxt = (DETAILS[c] && DETAILS[c].fta) ? ("（" + DETAILS[c].fta + "）") : "";
        if(coHint) coHint.textContent = "原产地证提示：" + (CN[c]||c) + " 享对华自贸协定" + ftaTxt + "，请核实具体商品 HS 编码满足原产地规则后再勾选。";
      }
    }

    var usedFallback = false, tpl = null;
    var catTpl = (window.FG_I18N_CATALOG && typeof window.FG_I18N_CATALOG.getEmailTemplate === "function")
      ? window.FG_I18N_CATALOG.getEmailTemplate(lang, type)
      : null;
    if(EXTRA_CADENCE[type]){
      if(EXTRA_CADENCE[type][lang]) tpl = EXTRA_CADENCE[type][lang];
      else if(catTpl) tpl = catTpl;
      else { tpl = EXTRA_CADENCE[type].en; if(lang !== "en") usedFallback = true; }
    } else {
      if(TEMPLATES[lang] && TEMPLATES[lang][type]) tpl = TEMPLATES[lang][type];
      else if(catTpl) tpl = catTpl;
      else { tpl = TEMPLATES.en[type] || TEMPLATES.en.first; if(lang !== "en") usedFallback = true; }
    }
    var fbEl = document.getElementById("emFallbackNote");
    if(fbEl) fbEl.textContent = usedFallback ? "ℹ️ 该语种此阶段暂用国际商务英语通用版" : "";
    var hMap = HOOK_TEXT[lang] || HOOK_TEXT.en;
    var checkedHooks = [];
    var coChecked = false;
    document.querySelectorAll("#trustHooks input:checked").forEach(function(cb){
      if(cb.value === "co" && !ftaOk) return;
      if(cb.value === "co") coChecked = true;
      if(hMap[cb.value]) checkedHooks.push("• " + hMap[cb.value]);
    });
    var rawEdge = document.getElementById("emEdge").value.trim();
    var defaultNeutralHook = {
      en: "• Product catalog, specifications & quotation tailored to your inquiry",
      vi: "• Cung cấp catalog, thông số kỹ thuật và báo giá theo yêu cầu cụ thể của Quý công ty",
      id: "• Katalog produk, spesifikasi teknis, dan penawaran sesuai kebutuhan Anda",
      th: "• แคตตาล็อก ข้อมูลสินค้า และใบเสนอราคาตามสเปกที่ท่านต้องการ",
      ar: "• إرسال الكتالوج والمواصفات وعرض السعر وفق متطلباتكم الفعلية",
      es: "• Catálogo de productos, especificaciones y cotización según sus requerimientos",
      pt: "• Catálogo, especificações técnicas e cotação conforme a sua demanda",
      fr: "• Catalogue produit, spécifications et devis adaptés à votre demande",
      de: "• Produktkatalog, Spezifikationen und Angebot passend zu Ihrer Anfrage",
      ru: "• Каталог продукции, спецификации и расчёт цены по вашему запросу"
    };
    var catDefaultHook = (window.FG_I18N_CATALOG && typeof window.FG_I18N_CATALOG.getDefaultHook === "function")
      ? window.FG_I18N_CATALOG.getDefaultHook(lang)
      : "";
    var cClean = window.FG_GEO ? window.FG_GEO.cleanCountryForPitch(c) : c;
    var baseProdEn = window.FG_GEO ? window.FG_GEO.ensureEnglishProd(document.getElementById("emProduct").value) : (document.getElementById("emProduct").value.trim() || "industrial equipment");
    var prodLocalized = (window.FG_CORE && typeof window.FG_CORE.localizeProductForLang === "function")
      ? window.FG_CORE.localizeProductForLang(baseProdEn, lang)
      : baseProdEn;
    var compVal = document.getElementById("emCompany").value.trim() || "your company";
    var vars = {
      country: cClean,
      comp: compVal,
      contact: document.getElementById("emContact").value.trim() || "Procurement Team",
      prod: prodLocalized,
      edge: rawEdge,
      edgeParen: rawEdge ? (" (" + rawEdge + ")") : "",
      hooks: checkedHooks.length ? checkedHooks.join("\n") : (defaultNeutralHook[lang] || catDefaultHook || defaultNeutralHook.en),
      coFollowEn: (ftaOk && coChecked) ? ("\n• Preferential Certificate of Origin (Form E / RCEP / FTA) subject to final HS code verification for " + cClean) : "",
      coFollowEs: (ftaOk && coChecked) ? ("\n• Certificado de Origen preferencial (según verificación del código HS para " + cClean + ")") : "",
      coFollowVi: (ftaOk && coChecked) ? ("\n• Hỗ trợ C/O ưu đãi (Form E / RCEP) theo mã HS thực tế về " + cClean) : "",
      coFollowId: (ftaOk && coChecked) ? ("\n• Dukungan C/O preferensial (Form E / RCEP) sesuai verifikasi kode HS untuk " + cClean) : "",
      coFollowTh: (ftaOk && coChecked) ? ("\n• เอกสารสิทธิพิเศษทางภาษี (Form E / RCEP) ขึ้นอยู่กับการตรวจสอบพิกัด HS สำหรับ " + cClean) : "",
      sender: document.getElementById("emSender").value.trim() || "FriesGo Global Export Team",
      phone: document.getElementById("emPhone").value.trim() ? ("WhatsApp / Tel: " + document.getElementById("emPhone").value.trim()) : ""
    };
    function fill(s){ return s.replace(/\{(\w+)\}/g, function(_,k){ return vars[k]||""; }).replace(/\n+$/,""); }
    var sub = fill(tpl.sub), body = fill(tpl.body);

    var isLinkedin = (type === "linkedin_conn" || type === "linkedin_dm");
    var liMeta = null;
    if(isLinkedin && window.FG_CORE && typeof window.FG_CORE.buildLinkedInOutreach === "function"){
      liMeta = window.FG_CORE.buildLinkedInOutreach(type, vars, lang);
      body = liMeta.text;
    }

    var sigKey = (document.getElementById("emSignal") || {}).value || "general";
    var sigNote = ((document.getElementById("emSignalNote") || {}).value || "").trim();
    var awCtx = window._emAwardContext;
    if(awCtx && awCtx.company && compVal.toLowerCase() === awCtx.company.toLowerCase() && (type === "first" || type === "wa")){
      var projShort = String(awCtx.projectTitle || "the recent project").slice(0, 90);
      var amtNote = awCtx.contractPrice ? (" (" + awCtx.contractPrice + ")") : "";
      var awMap = {
        en: "Congratulations to " + compVal + " on winning the contract award for \"" + projShort + "\"" + amtNote + ".",
        es: "Felicitaciones a " + compVal + " por la adjudicación del contrato \"" + projShort + "\"" + amtNote + ".",
        pt: "Parabéns à " + compVal + " pela adjudicação do contrato \"" + projShort + "\"" + amtNote + ".",
        fr: "Félicitations à " + compVal + " pour l'attribution du marché \"" + projShort + "\"" + amtNote + ".",
        ar: "نهنئ شركة " + compVal + " على الفوز بعقد مشروع \"" + projShort + "\"" + amtNote + ".",
        vi: "Xin chúc mừng " + compVal + " vừa trúng thầu gói dự án \"" + projShort + "\"" + amtNote + ".",
        id: "Selamat kepada " + compVal + " atas pemenangan kontrak proyek \"" + projShort + "\"" + amtNote + "."
      };
      var catAward = (window.FG_I18N_CATALOG && typeof window.FG_I18N_CATALOG.getAwardCongrats === "function")
        ? window.FG_I18N_CATALOG.getAwardCongrats(lang, compVal, projShort, amtNote)
        : "";
      var awLine = awMap[lang] || catAward || awMap.en;
      if(type === "first"){
        var nlIdx = body.indexOf("\n\n");
        body = nlIdx > 0 ? (body.slice(0, nlIdx + 2) + awLine + "\n\n" + body.slice(nlIdx + 2)) : (awLine + "\n\n" + body);
        if(lang === "en") sub = "Sub-supply support for " + compVal + " – " + prodLocalized;
      } else {
        body = awLine + " " + body;
      }
    } else if(sigKey !== "general" && (type === "first" || type === "wa") && window.FG_CORE && typeof window.FG_CORE.buildSignalIcebreaker === "function"){
      var sigLine = window.FG_CORE.buildSignalIcebreaker(sigKey, {
        comp: compVal, country: cClean, prod: prodLocalized, signalNote: sigNote
      }, lang);
      if(sigLine){
        if(type === "first"){
          var nlIdx2 = body.indexOf("\n\n");
          body = nlIdx2 > 0 ? (body.slice(0, nlIdx2 + 2) + sigLine + "\n\n" + body.slice(nlIdx2 + 2)) : (sigLine + "\n\n" + body);
        } else {
          body = sigLine + " " + body;
        }
      }
    }

    var isNoSubjectChannel = (type === "wa" || isLinkedin);
    var softOptEl = document.getElementById("emSoftOptOutCb");
    if(softOptEl && softOptEl.checked && !isNoSubjectChannel){
      var optMap = {
        en: "P.S. If industrial sourcing isn't under your scope, just reply \"no\" and I won't follow up.",
        es: "PD: Si esta línea no corresponde a su área, respóndame \"no\" y no volveré a escribirle.",
        pt: "P.S.: Caso esta linha não faça parte do seu escopo, basta responder \"não\" e encerrarei o contato.",
        fr: "P.S. : Si ce sujet ne relève pas de votre périmètre, répondez simplement « non » et je ne relancerai pas.",
        de: "P.S.: Falls dieser Bereich nicht in Ihre Zuständigkeit fällt, genügt ein kurzes „Nein“.",
        ru: "P.S. Если данное направление не относится к вашим задачам, просто ответьте «нет», и я не буду беспокоить.",
        ar: "ملاحظة: إذا لم يكن هذا النطاق ضمن اختصاصكم، يكفي الرد بكلمة \"لا\" ولن نعاود المتابعة.",
        vi: "Tái bút: Nếu mảng này không thuộc phụ trách của Anh/Chị, xin cứ nhắn \"không\" để em ngừng làm phiền ạ.",
        id: "Catatan: Jika pengadaan ini di luar lingkup Bapak/Ibu, cukup balas \"tidak\" agar kami tidak menindaklanjuti.",
        th: "ป.ล. หากสินค้ากลุ่มนี้ไม่ได้อยู่ในความรับผิดชอบของท่าน สามารถตอบกลับว่า \"ไม่\" เพื่อยุติการติดตามได้ครับ"
      };
      var catOpt = (window.FG_I18N_CATALOG && typeof window.FG_I18N_CATALOG.getSoftOptOut === "function")
        ? window.FG_I18N_CATALOG.getSoftOptOut(lang)
        : "";
      body = body + "\n\n" + (optMap[lang] || catOpt || optMap.en);
    }

    var tmBar = document.getElementById("emTradeTimingBar");
    if(tmBar && window.FG_CORE && typeof window.FG_CORE.evaluateCountryContactTiming === "function"){
      var tmE = window.FG_CORE.evaluateCountryContactTiming(c);
      var lvCls = tmE.level === "red" ? "lv-red" : (tmE.level === "yellow" ? "lv-yellow" : "lv-green");
      tmBar.className = "v2-guard-bar " + lvCls;
      var holWarnHtml = tmE.upcomingHoliday
        ? (' <span>｜ 🗓️ 近期大假：<b>' + esc(tmE.upcomingHoliday.nameCn) + '</b>（' + tmE.upcomingHoliday.daysAway + '天后）</span>')
        : '';
      var spE = tmE.spec || {};
      var emProdRaw = ((document.getElementById("emProduct")||{}).value || "").trim();
      var emProfId = ((document.getElementById("globalProdProfile")||{}).value || "all");
      var relE = (typeof window.FG_CORE.classifyProductSpecRelevance === "function")
        ? window.FG_CORE.classifyProductSpecRelevance(emProdRaw, emProfId)
        : { kind: "motor_electric", motorSensitive: true, showPipeStd: true };
      var hzTag = (spE.is60Hz && relE.motorSensitive)
        ? ('<b style="color:var(--danger)">⚡ ' + esc(spE.voltage) + ' (60Hz电机防错!)</b>')
        : (relE.kind === "manual_mechanical_pipe"
          ? ('<span>机械/手动件（无电机频压警报）</span>')
          : (relE.kind === "electrical_non_motor"
            ? ('<b>🔌 电网参考 ' + esc(spE.voltage || "") + '（核对电压绝缘）</b>')
            : ('<b>' + esc(spE.voltage || "") + '</b>')));
      tmBar.innerHTML = '<span>' + tmE.dot + ' <b>' + esc(CN[c]||c) + '</b>：<b>' + esc(tmE.statusLabel) + '</b> — ' + esc(tmE.actionAdvice) + '</span>'
        + holWarnHtml
        + '<span>｜ 标准参考：' + hzTag + (relE.showPipeStd ? (' · ' + esc(spE.pipeStd || "")) : '') + ' · 准入参考 ' + esc(spE.cert || "") + '</span>'
        + '<span class="src-ok" style="white-space:normal">（目的国通用参考，正式排产/报价请以具体产品适用性及客户图纸/合同为准）</span>';
    }

    var emAdvHint = document.getElementById("emAdvSummaryHint");
    if(emAdvHint){
      emAdvHint.textContent = "署名：" + vars.sender.slice(0, 18) + " · 已勾选 " + checkedHooks.length + " 项背书";
    }

    var spmBar = document.getElementById("emSpamCheckBar");
    if(spmBar && window.FG_CORE && typeof window.FG_CORE.auditColdEmailDeliverability === "function"){
      var aud = window.FG_CORE.auditColdEmailDeliverability(sub, body, { noSubject: isNoSubjectChannel });
      var spmCls = aud.level === "red" ? "lv-red" : (aud.level === "yellow" ? "lv-yellow" : "lv-green");
      spmBar.className = "v2-guard-bar " + spmCls;
      var dIcon = aud.level === "red" ? "🔴 垃圾箱高危词预警" : (aud.level === "yellow" ? "🟡 送达率优化提示" : ("🟢 反垃圾健康度 " + aud.score + "/100"));
      var issTxt = (aud.issues && aud.issues.length) ? ("：" + aud.issues.join("；")) : ("（约 " + aud.words + " 词 · 无高危促销词/全大写/感叹号轰炸）");
      spmBar.innerHTML = '<span><b>' + dIcon + '</b>' + esc(issTxt) + '</span>';
    }

    var subBtn = document.getElementById("btnCopySub");
    var allBtn = document.getElementById("btnCopyAll");
    var mailBtn = document.getElementById("btnMailto");
    var charBadge = document.getElementById("emCharBadge");
    if(subBtn) subBtn.hidden = isNoSubjectChannel;
    if(mailBtn) mailBtn.style.display = isNoSubjectChannel ? "none" : "";
    if(allBtn){
      allBtn.textContent = type === "wa"
        ? "📋 复制 WhatsApp 打招呼消息"
        : (type === "linkedin_conn" ? "📋 复制 LinkedIn 加好友附言" : (type === "linkedin_dm" ? "📋 复制 LinkedIn 私信" : "📋 复制主题+正文"));
    }
    if(charBadge){
      if(type === "linkedin_conn" && liMeta){
        charBadge.hidden = false;
        charBadge.textContent = "LinkedIn 附言字数：" + liMeta.charCount + " / " + liMeta.maxChars + "（安全防截断）";
      } else {
        charBadge.hidden = true;
      }
    }

    document.getElementById("emSubOut").textContent = isNoSubjectChannel
      ? (isLinkedin ? "（LinkedIn 站内邀请/私信无邮件主题 · 复制按钮仅复制下方纯外文内容）" : "（即时通讯无邮件主题 · 点击下方复制按钮仅复制纯外文打招呼消息）")
      : sub;
    document.getElementById("emBodyOut").textContent = body;
    var toEmail = (document.getElementById("emToEmail") ? document.getElementById("emToEmail").value.trim() : "");
    var btnMl = document.getElementById("btnMailto");
    if(btnMl){
      btnMl.href = window.FG_PLAYBOOKS_V6
        ? window.FG_PLAYBOOKS_V6.buildChromeWebmailUrl(null, { to: toEmail, subject: sub, body: body })
        : ("https://mail.google.com/mail/?view=cm&fs=1&to=" + encodeURIComponent(toEmail) + "&su=" + encodeURIComponent(sub) + "&body=" + encodeURIComponent(body));
      btnMl.target = "_blank";
      btnMl.rel = "noopener noreferrer";
    }
  }
  ["emCountry","emLang","emType","emCompany","emContact","emToEmail","emProduct","emSignal","emSignalNote","emEdge","emSender","emPhone"].forEach(function(id){
    var el = document.getElementById(id);
    if(el){
      el.addEventListener("input", function(){
        if(id==="emCompany" && window._emAwardContext && el.value.trim().toLowerCase() !== String(window._emAwardContext.company||"").toLowerCase()){
          window._emAwardContext = null;
        }
        if(id==="emSender"||id==="emPhone") saveRepProfile();
        updateEmail();
      });
      el.addEventListener("change", function(){ if(id==="emSender"||id==="emPhone") saveRepProfile(); updateEmail(); });
    }
  });
  var emSoftOptCb = document.getElementById("emSoftOptOutCb");
  if(emSoftOptCb) emSoftOptCb.addEventListener("change", updateEmail);
  document.getElementById("trustHooks").addEventListener("change", updateEmail);
  emSel.addEventListener("change", function(){ document.getElementById("emLang").value = guessLang(this.value); updateEmail(); });
  function isNoSubjectEmType(){
    var v = document.getElementById("emType").value;
    return v === "wa" || v === "linkedin_conn" || v === "linkedin_dm";
  }
  document.getElementById("btnCopySub").addEventListener("click", function(){
    if(isNoSubjectEmType()){
      copyTxt(document.getElementById("emBodyOut").textContent, "外文打招呼消息");
      return;
    }
    copyTxt(document.getElementById("emSubOut").textContent, "邮件主题");
  });
  document.getElementById("btnCopyBody").addEventListener("click", function(){ copyTxt(document.getElementById("emBodyOut").textContent, "正文内容"); });
  document.getElementById("btnCopyAll").addEventListener("click", function(){
    if(isNoSubjectEmType()){
      copyTxt(document.getElementById("emBodyOut").textContent, "外文打招呼消息");
      return;
    }
    copyTxt("Subject: "+document.getElementById("emSubOut").textContent+"\n\n"+document.getElementById("emBodyOut").textContent, "完整开发信");
  });
  var btnMarkSent = document.getElementById("btnMarkEmailSent");
  if(btnMarkSent){
    btnMarkSent.addEventListener("click", function(){
      var comp = (document.getElementById("emCompany").value || "").trim();
      var country = emSel.value || "Vietnam";
      var toEm = (document.getElementById("emToEmail").value || "").trim();
      var stepKey = document.getElementById("emType").value || "first";
      if(!comp || comp === "ABC Industrial Co."){
        showToast("请先填写实际客户公司名称（或在客户跟进中点「写信」带入）");
        document.getElementById("emCompany").focus();
        return;
      }
      var sched = window.FG_CORE.nextCadenceSchedule(stepKey, localDateStr(), country);
      var lead = window.addCustomerToCrm({
        company: comp,
        country: country,
        email: toEm,
        contact: (document.getElementById("emContact").value || "").trim(),
        product: (document.getElementById("emProduct").value || "").trim(),
        nextDate: sched.nextDate,
        source: "开发信跟进"
      });
      if(lead && typeof window.advanceLeadCadence === "function"){
        window.advanceLeadCadence(lead.id, stepKey);
      }
    });
  }
  updateEmail();

  window.loadIntoEmailGen = function(country, lang, prod, comp, toEmail, opts){
    var isCloudOrigin = Boolean((opts && opts.isCloud) || (opts && opts.clientId && String(opts.clientId).indexOf("cloud:") === 0));
    window._emAwardContext = (opts && opts.awardProject) ? {
      company: comp ? String(comp).trim() : "",
      projectTitle: String(opts.awardProject || "").trim(),
      contractPrice: String(opts.contractPrice || "").trim()
    } : null;
    navigateTo("email-gen");
    var cRes = window.FG_GEO ? window.FG_GEO.selectOrAppendCountry(emSel, country, true) : {ok:false, generic:true};
    if(cRes.ok && window.FG_GEO) window.FG_GEO.selectOrAppendCountry(lfSel, cRes.value, false);
    document.getElementById("emLang").value = lang || (cRes.ok ? guessLang(cRes.value) : "en");
    if(opts && opts.emType) document.getElementById("emType").value = opts.emType;
    var sigEl = document.getElementById("emSignal");
    if(sigEl) sigEl.value = (opts && opts.emSignal) ? opts.emSignal : "general";
    var sigNoteEl = document.getElementById("emSignalNote");
    if(sigNoteEl) sigNoteEl.value = (opts && opts.signalNote) ? String(opts.signalNote).trim() : "";
    var prodEl = document.getElementById("emProduct");
    var compEl = document.getElementById("emCompany");
    var ctEl = document.getElementById("emContact");
    var toEl = document.getElementById("emToEmail");
    if(prodEl) prodEl.value = prod ? (window.FG_GEO ? window.FG_GEO.ensureEnglishProd(prod) : prod) : "industrial equipment";
    if(compEl) compEl.value = comp ? String(comp).trim() : "";
    if(ctEl) ctEl.value = (opts && opts.contact) ? String(opts.contact).trim() : "";
    if(toEl) toEl.value = toEmail ? String(toEmail).trim() : "";
    [prodEl, compEl, ctEl, toEl, sigNoteEl].forEach(function(el){
      if(!el) return;
      if(isCloudOrigin) el.dataset.fgCloudSource = "1";
      else delete el.dataset.fgCloudSource;
    });
    if(comp && String(comp).trim() && typeof window.setActiveClientContext === "function"){
      window.setActiveClientContext({
        id: (opts && opts.clientId) || "",
        isCloud: isCloudOrigin,
        company: String(comp).trim(),
        country: cRes.ok ? cRes.value : (country || "Vietnam"),
        contact: (opts && opts.contact) ? String(opts.contact).trim() : "",
        email: toEmail ? String(toEmail).trim() : "",
        product: prod || ""
      });
    }
    updateEmail(); updateLF();
    var suffix = cRes.generic ? "（该线索未指定单一国家，已设为通用区域，可按需选择具体国家）" : "";
    showToast("已载入「"+(comp || cRes.cn || CN[country] || country || "开发信")+"」到写开发信" + suffix);
  };
  window._resetCloudEmailForm = function(){
    var ids = ["emCompany", "emContact", "emToEmail", "emSignalNote", "emProduct"];
    var hadCloud = ids.some(function(id){ var el = document.getElementById(id); return el && el.dataset.fgCloudSource === "1"; });
    if(!hadCloud) return;
    ["emCompany", "emContact", "emToEmail", "emSignalNote"].forEach(function(id){
      var el = document.getElementById(id);
      if(el){ el.value = ""; delete el.dataset.fgCloudSource; }
    });
    var prodEl = document.getElementById("emProduct");
    if(prodEl){ prodEl.value = "industrial equipment"; delete prodEl.dataset.fgCloudSource; }
    window._emAwardContext = null;
    updateEmail();
  };

  document.getElementById("actions").addEventListener("click", function(e){
    var b1 = e.target.closest("button[data-load-em]");
    if(b1){ loadIntoEmailGen(b1.getAttribute("data-load-em"), b1.getAttribute("data-lang"), b1.getAttribute("data-prod")); return; }
    var b2 = e.target.closest("button[data-jump-country]");
    if(b2){ jumpToCountry(b2.getAttribute("data-jump-country")); return; }
  });
  document.getElementById("bundles").addEventListener("click", function(e){
    var b = e.target.closest("button[data-bundle-em]");
    if(b) loadIntoEmailGen(b.getAttribute("data-bundle-em"), b.getAttribute("data-bundle-lang"), b.getAttribute("data-bundle-prod"));
  });
});

/* ===== Email Guesser + Live SPF/DMARC Check + Container Calculator + Objection Playbook + HS6 Ref ===== */
window.FG_CORE.safeInit("EmailSpfCtn", function(){
  function quickCopy(txt, lbl){
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function(){ showToast("已复制"+lbl); });
    else { var ta=document.createElement("textarea"); ta.value=txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta); showToast("已复制"+lbl); }
  }

  /* 1. Email Pattern Guesser (Unicode Diacritic & Accent Safe) */
  var curEmails = [];
  function updateEmailGuess(){
    var d = window.FG_CORE.extractCleanDomain(document.getElementById("egDom").value);
    if(!d){
      document.getElementById("egList").innerHTML = '<span class="src-ok">请输入合法的公司官网域名（如 company.com）</span>';
      curEmails = [];
      return;
    }
    curEmails = window.FG_CORE.guessCorporateEmails(
      document.getElementById("egFirst").value,
      document.getElementById("egLast").value,
      d
    );
    document.getElementById("egList").innerHTML = curEmails.map(function(em){
      return '<button type="button" class="pill" data-cp-em="'+esc(em)+'" style="min-height:30px;padding:3px 10px;font-size:12px">'+esc(em)+'</button>';
    }).join("");
    var qG = curEmails.slice(0,3).map(function(x){ return '"'+x+'"'; }).join(" OR ");
    document.getElementById("egGoogleVerify").href = "https://www.google.com/search?q="+encodeURIComponent(qG);
  }
  ["egFirst","egLast","egDom"].forEach(function(id){ document.getElementById(id).addEventListener("input", updateEmailGuess); });
  document.getElementById("egList").addEventListener("click", function(e){
    var b = e.target.closest("[data-cp-em]"); if(b) quickCopy(b.getAttribute("data-cp-em"), "邮箱 "+b.getAttribute("data-cp-em"));
  });
  document.getElementById("btnCopyEmails").addEventListener("click", function(){ quickCopy(curEmails.join("\n"), "全部候选邮箱"); });
  updateEmailGuess();

  /* 2. Live SPF & DMARC Deliverability Checker (XSS-Hardened + Sequence Guard) */
  var spfReqSeq = 0;
  document.getElementById("btnCheckSpf").addEventListener("click", function(){
    var rawInput = (document.getElementById("spfDom").value || "").trim();
    var box = document.getElementById("spfResult");
    if(!rawInput){
      spfReqSeq++;
      box.style.color = "var(--muted)";
      box.textContent = "请先输入发开发信用的企业域名（如 friesgoglobal.com）后再点检测。";
      showToast("请先输入你发开发信的域名");
      return;
    }
    var dom = window.FG_CORE.extractCleanDomain(rawInput);
    if(!dom){
      spfReqSeq++;
      box.style.color = "var(--danger)";
      box.textContent = "域名格式无效（" + rawInput.slice(0, 64) + "），请输入合法企业域名，例如 friesgo.com";
      showToast("域名格式不合法，已拦截查询");
      return;
    }
    var mySeq = ++spfReqSeq;
    document.getElementById("btnMxTool").href = "https://mxtoolbox.com/SuperTool.aspx?action=dmarc%3a" + encodeURIComponent(dom);
    box.style.color = "var(--ink)";
    var st = [
      "正在检测 " + esc(dom) + " 的 SPF 记录…",
      "正在检测 _dmarc." + esc(dom) + " 的 DMARC 策略…"
    ];
    function show(){
      if(mySeq !== spfReqSeq) return;
      box.innerHTML = st.join("\n");
    }
    show();
    if(typeof fetch !== "function"){
      st = ["<i class='sd-n'></i>当前环境不支持在线查询，请点下方 MXToolbox 手动查看。"];
      show();
      return;
    }
    window.queryDoh(dom, "TXT", 5000, function(j){
      return (j.Answer||[]).some(function(a){ return (a.data||"").toLowerCase().indexOf("v=spf1")>=0; });
    })
      .then(function(j){
        if(mySeq !== spfReqSeq) return;
        var recs = (j.Answer||[]).map(function(a){ return a.data||""; }).filter(function(s){ return s.toLowerCase().indexOf("v=spf1")>=0; });
        st[0] = recs.length
          ? ("<i class='sd-g'></i>SPF 已配置：" + esc(recs[0]))
          : "<i class='sd-r'></i>未检测到 SPF 记录（v=spf1）— 发往 Gmail/Outlook 极易进垃圾箱，请在域名 DNS 添加 TXT 记录。";
        show();
      }).catch(function(){
        if(mySeq !== spfReqSeq) return;
        st[0] = "<i class='sd-n'></i>SPF 在线检测超时/受限（3 条 DNS 线路均未连通），请直接点下方 MXToolbox 查验。";
        show();
      });
    window.queryDoh("_dmarc." + dom, "TXT", 5000, function(j){
      return (j.Answer||[]).some(function(a){ return (a.data||"").toLowerCase().indexOf("v=dmarc1")>=0; });
    })
      .then(function(j){
        if(mySeq !== spfReqSeq) return;
        var recs = (j.Answer||[]).map(function(a){ return a.data||""; }).filter(function(s){ return s.toLowerCase().indexOf("v=dmarc1")>=0; });
        if(recs.length){
          var isStrict = recs[0].indexOf("p=quarantine")>=0 || recs[0].indexOf("p=reject")>=0;
          st[1] = (isStrict ? "<i class='sd-g'></i>DMARC 严格模式已开启：" : "<i class='sd-y'></i>DMARC 已配置但仍为监控模式（p=none，建议稳定后改为 p=quarantine）：") + esc(recs[0]);
        } else {
          st[1] = "<i class='sd-r'></i>未检测到 DMARC 记录（_dmarc." + esc(dom) + "）— 主流企业邮箱会大幅降权或拒收。";
        }
        show();
      }).catch(function(){
        if(mySeq !== spfReqSeq) return;
        st[1] = "<i class='sd-n'></i>DMARC 在线检测超时/受限（3 条 DNS 线路均未连通），请直接点下方 MXToolbox 查验。";
        show();
      });
  });

  /* 3. Multi-SKU Container Load Calculator (Indivisible Package Units, 40GP vs 40HQ, Overweight Hard-Block, noStack/noRotate) */
  var DEFAULT_CTN = [
    {name:"工业阀门（木箱）", l:110, w:90, h:85, kg:420, qty:24, noStack:false, noRotate:false},
    {name:"离心水泵（托盘）", l:120, w:100, h:95, kg:310, qty:18, noStack:false, noRotate:false}
  ];
  var ctnRows = DEFAULT_CTN.map(function(x){ return Object.assign({}, x); });
  try {
    var savedCtn = JSON.parse(localStorage.getItem("friesgo_ctn") || "null");
    if(Array.isArray(savedCtn) && savedCtn.length){
      ctnRows = savedCtn.map(function(x){
        return Object.assign({noStack:false, noRotate:false}, x);
      });
    }
  } catch(e){}
  function saveCtn(){ try { localStorage.setItem("friesgo_ctn", JSON.stringify(ctnRows)); } catch(e){} }
  function validateCtnRow(r, idx){
    return window.FG_CORE.validateContainerRow(r, idx);
  }
  function drawCtn(){
    var tb = document.getElementById("ctnTbody");
    tb.innerHTML = ctnRows.map(function(r, i){
      var vr = validateCtnRow(r, i);
      var cbm = vr.ok ? (r.l*r.w*r.h/1000000)*r.qty : 0;
      var ton = vr.ok ? (r.kg*r.qty)/1000 : 0;
      var subTxt = vr.ok ? (cbm.toFixed(2)+' CBM / '+ton.toFixed(2)+' t') : '<span style="color:var(--danger);font-weight:700">输入无效</span>';
      return '<tr>'
        + '<td><input type="text" aria-label="第'+(i+1)+'行货物品名" data-ci="'+i+'" data-ck="name" value="'+esc(r.name)+'" style="width:124px;min-height:32px;padding:3px 6px;border:1px solid var(--line);border-radius:6px;background:var(--surface);color:var(--ink)"></td>'
        + '<td><input type="number" aria-label="第'+(i+1)+'行外箱长厘米" data-ci="'+i+'" data-ck="l" value="'+r.l+'" min="1" style="width:62px;min-height:32px;padding:3px 6px;border:1px solid '+(vr.badFields.l?'var(--danger)':'var(--line)')+';border-radius:6px;background:var(--surface);color:var(--ink)"></td>'
        + '<td><input type="number" aria-label="第'+(i+1)+'行外箱宽厘米" data-ci="'+i+'" data-ck="w" value="'+r.w+'" min="1" style="width:62px;min-height:32px;padding:3px 6px;border:1px solid '+(vr.badFields.w?'var(--danger)':'var(--line)')+';border-radius:6px;background:var(--surface);color:var(--ink)"></td>'
        + '<td><input type="number" aria-label="第'+(i+1)+'行外箱高厘米" data-ci="'+i+'" data-ck="h" value="'+r.h+'" min="1" style="width:62px;min-height:32px;padding:3px 6px;border:1px solid '+(vr.badFields.h?'var(--danger)':'var(--line)')+';border-radius:6px;background:var(--surface);color:var(--ink)"></td>'
        + '<td><input type="number" aria-label="第'+(i+1)+'行单件毛重公斤" data-ci="'+i+'" data-ck="kg" value="'+r.kg+'" min="1" style="width:72px;min-height:32px;padding:3px 6px;border:1px solid '+(vr.badFields.kg?'var(--danger)':'var(--line)')+';border-radius:6px;background:var(--surface);color:var(--ink)"></td>'
        + '<td><input type="number" aria-label="第'+(i+1)+'行装柜件数" data-ci="'+i+'" data-ck="qty" value="'+r.qty+'" min="1" step="1" style="width:60px;min-height:32px;padding:3px 6px;border:1px solid '+(vr.badFields.qty?'var(--danger)':'var(--line)')+';border-radius:6px;background:var(--surface);color:var(--ink)"></td>'
        + '<td style="white-space:nowrap;font-size:11.5px">'
        + '<label style="display:inline-flex;align-items:center;gap:3px;margin-right:6px;cursor:pointer" title="顶部不可压货，按集装箱底面积（20GP≈13m² / 40尺≈27m²）校核"><input type="checkbox" data-ci="'+i+'" data-ck="noStack"'+(r.noStack?' checked':'')+'>不可叠放</label>'
        + '<label style="display:inline-flex;align-items:center;gap:3px;cursor:pointer" title="必须按长×宽方向直推入柜，宽边不得超过柜门净宽 234cm"><input type="checkbox" data-ci="'+i+'" data-ck="noRotate"'+(r.noRotate?' checked':'')+'>不可旋转</label>'
        + '</td>'
        + '<td class="num" data-ctn-sub="'+i+'">'+subTxt+'</td>'
        + '<td><button type="button" class="pill" data-cdel="'+i+'" style="min-height:30px;padding:2px 8px;font-size:12px">删</button></td></tr>';
    }).join("");
    calcCtnTotals();
  }
  function calcCtnTotals(){
    var routeMode = (document.getElementById("ctnRouteLimit")||{}).value || "std";
    var rawPackMode = (document.getElementById("ctnPackMode")||{}).value || "crate";
    var packMode = rawPackMode === "crate" ? "crate" : "carton";
    var res = window.FG_CORE.computeContainerLoad(ctnRows, {routeMode: routeMode, packMode: packMode});

    var valBox = document.getElementById("ctnValWarn");
    var oogBox = document.getElementById("ctnOogWarn");
    if(!res.ok){
      if(valBox){
        valBox.hidden = false;
        valBox.textContent = "参数校验未通过，已停止装柜核算且不会带入正式报价：" + res.valErrs.join("；") + "。";
      }
      if(oogBox){
        oogBox.hidden = true;
        oogBox.textContent = "";
      }
      document.getElementById("ctnCbmOut").textContent = "—";
      document.getElementById("ctnWtOut").textContent = "—";
      document.getElementById("ctnRecOut").textContent = "输入无效，已停止推荐";
      document.getElementById("ctnDensityOut").textContent = "请修正标红字段（件数须为正整数，尺寸与单件毛重须 > 0）";
      document.getElementById("ctnTypeOut").textContent = "参数异常";
      document.getElementById("ctnWarnOut").textContent = "修正后自动恢复核算";
      window._ctnSummaryEn = "";
      if(typeof window.refreshFormalRfq === "function") window.refreshFormalRfq();
      return;
    }
    if(valBox){
      valBox.hidden = true;
      valBox.textContent = "";
    }

    var allAlerts = (res.oogMsgs || []).concat(res.pointLoadMsgs || []);
    if(oogBox){
      if(allAlerts.length){
        oogBox.hidden = false;
        oogBox.innerHTML = "🚨 <b>单件尺寸 / 单柜超重 / 柜底载荷校核预警：</b>" + allAlerts.map(esc).join(" ｜ ");
      } else {
        oogBox.hidden = true;
        oogBox.textContent = "";
      }
    }

    var volNoteEl = document.getElementById("ctnVolNote"), wtNoteEl = document.getElementById("ctnWtNote");
    if(volNoteEl) volNoteEl.textContent = (packMode==="crate" ? "木箱/托盘实装：20'GP≈24.5 · 40'GP≈52 · 40'HQ≈60 CBM" : "纸箱/散装：20'GP≈28 · 40'GP≈58 · 40'HQ≈67 CBM") + (res.noStackAreaM2 > 0 ? (" · 不可叠占底 " + res.noStackAreaM2.toFixed(1) + "m²") : "");
    if(wtNoteEl) wtNoteEl.textContent = (routeMode==="useu" ? "欧美公路严控：20'GP≤19t · 40'柜≤22t（单件严禁超限）" : "常规海运限重：26 吨/柜（单件严禁超限）");

    document.getElementById("ctnCbmOut").textContent = res.totCbm.toFixed(2) + " CBM";
    document.getElementById("ctnWtOut").textContent = res.totTon.toFixed(2) + " 吨";
    document.getElementById("ctnRecOut").textContent = res.rec;
    document.getElementById("ctnDensityOut").textContent = "共 " + res.totQty + " 件独立包装 · 平均密度 " + Math.round(res.dens) + " kg/CBM";
    document.getElementById("ctnTypeOut").textContent = res.tp;
    document.getElementById("ctnWarnOut").textContent = res.warn;
    window._ctnSummaryEn = res.summaryEn;
    if(typeof window.refreshFormalRfq === "function") window.refreshFormalRfq();
  }
  ["ctnRouteLimit","ctnPackMode"].forEach(function(id){
    var el = document.getElementById(id);
    if(el) el.addEventListener("change", calcCtnTotals);
  });
  function onCtnRowInput(e){
    var i = e.target.getAttribute("data-ci"), k = e.target.getAttribute("data-ck");
    if(i==null || !k) return;
    if(k === "noStack" || k === "noRotate"){
      ctnRows[+i][k] = !!e.target.checked;
      saveCtn();
      calcCtnTotals();
      return;
    }
    var numVal = parseFloat(e.target.value);
    ctnRows[+i][k] = k==="name" ? e.target.value : (isNaN(numVal) ? NaN : numVal);
    var r = ctnRows[+i], vr = validateCtnRow(r, +i);
    if(k !== "name") e.target.style.borderColor = vr.badFields[k] ? "var(--danger)" : "var(--line)";
    var tr = e.target.closest("tr");
    var subCell = tr ? tr.querySelector("[data-ctn-sub]") : null;
    if(subCell){
      if(vr.ok){
        var cbm=(r.l*r.w*r.h/1000000)*r.qty, ton=(r.kg*r.qty)/1000;
        subCell.textContent = cbm.toFixed(2)+" CBM / "+ton.toFixed(2)+" t";
      } else {
        subCell.innerHTML = '<span style="color:var(--danger);font-weight:700">输入无效</span>';
      }
    }
    if(vr.ok) saveCtn();
    calcCtnTotals();
  }
  document.getElementById("ctnTbody").addEventListener("input", onCtnRowInput);
  document.getElementById("ctnTbody").addEventListener("change", function(e){
    var k = e.target.getAttribute("data-ck");
    if(k === "noStack" || k === "noRotate") onCtnRowInput(e);
  });
  document.getElementById("ctnTbody").addEventListener("click", function(e){
    var d = e.target.closest("[data-cdel]"); if(!d) return;
    ctnRows.splice(+d.getAttribute("data-cdel"), 1); saveCtn(); drawCtn();
  });
  document.getElementById("btnAddCtnRow").addEventListener("click", function(){
    ctnRows.push({name:"配套管件/电缆", l:100, w:80, h:80, kg:180, qty:10, noStack:false, noRotate:false}); saveCtn(); drawCtn();
  });
  document.getElementById("btnResetCtn").addEventListener("click", function(){
    ctnRows = DEFAULT_CTN.map(function(x){ return Object.assign({}, x); }); saveCtn(); drawCtn();
  });
  drawCtn();

  /* 4. 10 High-Frequency Industrial Objection Handling & Deal-Rescue Scripts */
  var OBJECTIONS = [
    {
      title:"🏭 1. 质疑：「你们是贸易公司还是工厂？」（全品类最高频！）",
      tip:"策略：坦诚不遮掩，把“单一工厂只能卖单件、跨厂沟通累”反打成“一站式工程配套 + 跨厂统一品控 + 拼柜省运费”的优势（发信前请核实具体质检标准）。",
      script:"Great question—we operate as an integrated industrial supply partner with long-term audited partner factories across valves, pumps, cables, and hardware. While a single factory only supplies one item and forces you to manage 5 separate shipments and LCL fees, we consolidate your full BOQ under one confirmed QC standard ([specify agreed inspection plan / AQL level]), one B/L, and one warranty contact—with competitive direct-supply pricing. We can coordinate a live video inspection with our partner workshop upon scheduling."
    },
    {
      title:"💰 2. 砍价：「你们报价比另一家中国供应商贵 10–15%」",
      tip:"策略：绝不直接降价！拆解材质壁厚、密封件/电机铜线等级和售后风险，再反问对方目标价与能否调规格（发信前请填入当批实际检验标准）。",
      script:"I completely understand budget is a top priority. To be transparent, lower quotes in this category often come from thinner casting walls, recycled materials, or aluminum-wound motors that risk early failure on-site. Our quote uses full-spec certified materials with agreed pre-shipment inspection/testing ([specify confirmed test items, e.g., hydro/load test]) before dispatch. If you have a strict target price, could you share your budget and exact operating pressure/duty cycle so our engineers can see if an alternative spec fits without compromising safety?"
    },
    {
      title:"📦 3. 嫌起订量高：「MOQ（起订量）太高了，我们想先小批量试单」",
      tip:"策略：守住产线开机成本底线，同时抛出「顺搭排产（需先核实工厂排期）/ 现货 / 全品类混批凑单」三个台阶。",
      script:"We fully respect wanting to test quality before scaling up. While custom casting/production requires a minimum batch setup, we can explore supporting your trial order in two ways: (1) check whether your smaller quantity can be combined with an upcoming scheduled production batch ([confirm exact schedule with factory first]), or (2) let you mix multiple industrial SKUs (e.g., valves + pumps + fittings) to meet the order value together. Which trial quantity did you have in mind?"
    },
    {
      title:"⏱️ 4. 嫌交期长：「你们 25 天太久了，别的厂说 10 天就能交」",
      tip:"策略：用严谨质检/试压工序建立专业感，并用「先打定金锁排期」推进确认（提前天数必须先向产线核实再填）。",
      script:"We never cut corners on testing—our standard lead time includes the agreed pre-shipment testing and inspection ([specify confirmed QC items]) so nothing fails at your client's site. That said, if your project timeline is urgent and we can confirm the PI and deposit by [Confirmed Cutoff Date], I will check with our production manager right away on prioritizing your batch and shortening delivery by [X days — confirm with production before promising]."
    },
    {
      title:"💳 5. 新客要赊账：「我们只做 OA 60 天（账期）」",
      tip:"策略：礼貌坚定拒绝新客赊账，用公司风控政策做挡箭牌，给出「首单定金 + 见提单/L/C（按财务核准条款填写）」的阶梯方案。",
      script:"We truly appreciate your interest in a long-term partnership. Under our company credit-control policy, open-account (OA) terms are generally considered only after [e.g., 2–3] smooth orders and formal credit approval ([confirm whether export credit insurance applies]). For our first order, we typically work on [e.g., 30% T/T deposit + 70% against copy of B/L, or an Irrevocable L/C at sight — confirm terms with finance], and third-party pre-shipment inspection ([e.g., SGS/BV under agreed terms]) is welcome to protect your side. Once we establish a track record, we can review credit-term options together."
    },
    {
      title:"👻 6. 报完价后没回音：温和提醒跟进",
      tip:"策略：别问“Did you receive my email?”（太廉价），用「项目进度 / 规格调整 / 换配置方案」自然切入。",
      script:"Hi [Name], hope all is well. Just checking in on the quotation we sent for [Product]—did the specs or pricing align with your project budget, or did your client adjust the technical requirements? Let me know if you need any supporting technical datasheets or an alternative configuration to help your review."
    },
    {
      title:"🔍 7. 报价后沉默先问原因（不盲目降价）",
      tip:"策略：不要默认就是“太贵了”，更不要主动自降身价。先确认邮件送达正确决策人，用 3 个选择题低阻力问出真实卡点（评审中 / 规格变动 / 预算调整）。",
      script:"Hi [Name],\n\nFollowing up briefly on Quotation [Ref No.] sent on [Date] for [Product]. To make sure I support your team properly without spamming your inbox, could you let me know which status fits best right now?\n\nA) Still under internal / technical review — let me know if CAD drawings, test reports, or C/O details would help;\nB) Specs, quantity, or target delivery window have changed — happy to revise the option accordingly;\nC) Project is currently on hold — just let me know when would be a better time to check back.\n\nEven a single letter (A / B / C) is super helpful. Thanks in advance!"
    },
    {
      title:"🧪 8. 寄样签收后没回音（核实测试人与进度）",
      tip:"策略：快递签收≠测试工程师拿到手！先核实样品是否已转交测试负责人，再主动提供测试参数支持并约复盘节点，避免“寄完样石沉大海”。",
      script:"Hi [Name],\n\nTracking shows the [Product] sample (Ref: [Sample Version/Model], AWB: [Tracking No.]) was signed for on [Date]. I wanted to check if it has reached your technical/testing engineer safely.\n\nIf your team is running bench or field tests this week, please feel free to share your test criteria or let me know if our engineer should send over the datasheet / installation notes to speed up validation. When would be a good time next week to review the test feedback together?"
    },
    {
      title:"📈 9. 原材料/汇率波动调价沟通函（有据调价）",
      tip:"策略：严格区分「已接订单（按原约履行）」与「新报价/超期报价」；附上客观成本依据与明确新价生效日，同时给出合理锁价窗口或规格替代选项，绝不编造理由。",
      script:"Dear [Name],\n\nWe are writing to give you advance notice regarding pricing for new orders of [Product]. Due to recent documented increases in [raw steel / copper / foundry input / USD-RMB exchange rate], our updated unit pricing for new quotations issued after [Effective Date] will be adjusted to $[New Price] (FOB [Port], valid until [Expiry Date]).\n\nPlease note that any confirmed order already under deposit remains unchanged at the agreed contract price. If you have a near-term replenishment plan, we can honor our previous quotation [Ref No.] for orders confirmed with deposit before [Cutoff Date], or review alternative standard specs to help keep your landed budget on target."
    },
    {
      title:"⏳ 10. 预计交期延误提前预警与补救方案",
      tip:"策略：发现交期风险绝不拖到船期当天才说，也绝不编假理由！如实告知受影响节点、已采取的追赶措施、可行的分批/补救方案以及下次书面更新的准确时间。",
      script:"Dear [Name],\n\nI want to update you transparently and ahead of schedule regarding PO [PO No.] for [Product]. Due to [factual production/component bottleneck], our realistic ex-factory completion date is now projected for [Revised Date] instead of [Original Date].\n\nTo minimize impact on your site schedule, we have already [e.g., allocated priority shift / pre-booked inspection] and can offer two options if parts of the order are urgent:\n1) Split shipment — dispatch the ready [X%] batch by [Earlier Date] and ship the remaining balance on [Revised Date]; or\n2) Consolidate the full batch on [Revised Date] with priority QC release.\n\nPlease let us know which arrangement works best for your schedule. I will send you the next production progress update with photos by [Next Update Date/Time]."
    }
  ];
  document.getElementById("objGrid").innerHTML = OBJECTIONS.map(function(o, i){
    return '<div class="card"><h3>'+o.title+'</h3><p style="font-size:12.5px"><b>💡 '+o.tip+'</b></p>'
      + '<div class="email-box" style="font-size:12.5px">'+esc(o.script)+'</div>'
      + '<div class="pills" style="margin-top:8px"><button type="button" class="pill primary" data-cp-obj="'+i+'">📋 复制这段英文回复</button></div></div>';
  }).join("");
  document.getElementById("objGrid").addEventListener("click", function(e){
    var b = e.target.closest("[data-cp-obj]"); if(!b) return;
    quickCopy(OBJECTIONS[+b.getAttribute("data-cp-obj")].script, "异议与救场话术");
  });

  /* 5. High-Frequency Industrial HS6 Quick Reference Table (Tab 3) */
  var HS_REF = [
    ["钢结构 / 预制钢构厂房","730890","Steel structures & prefabricated steel buildings","核实最新退税"],
    ["工业阀门（闸/球/蝶阀等）","848180","Industrial valves (gate/ball/butterfly)","13%（参考）"],
    ["离心水泵 / 液体泵","841370","Centrifugal pumps for liquids","13%（参考）"],
    ["空气压缩机（螺杆/活塞）","841480","Air compressors (screw / piston)","13%（参考）"],
    ["工业风机","841459","Industrial fans & blowers","13%（参考）"],
    ["电力与控制电缆（≤1000V）","854449","Electric conductors / power cables","13%（参考）"],
    ["多相交流工业电机","850152","AC multi-phase electric motors","13%（参考）"],
    ["配电变压器","850421","Liquid dielectric transformers","13%（参考）"],
    ["低压断路器 / 开关控制柜","853620 / 853710","Circuit breakers / electrical panels","13%（参考）"],
    ["柴油发电机组","850211","Diesel generating sets","13%（参考）"],
    ["螺栓/螺母/紧固件","731815","Threaded bolts, screws & fasteners","13%（参考）"],
    ["无缝 / 焊接工业钢管","730419 / 730630","Seamless / welded steel pipes","核实最新退税"],
    ["农用拖拉机","870193","Agricultural tractors","13%（参考）"],
    ["收割机 / 整地农机","843351 / 843210","Harvesting / soil-prep machinery","13%（参考）"]
  ];
  document.getElementById("hsRefTbody").innerHTML = HS_REF.map(function(r){
    var hsFirst = r[1].split(" ")[0];
    return '<tr><td><b>'+r[0]+'</b></td><td class="num">'+r[1]+'</td><td style="font-size:12.5px;color:var(--muted)">'+r[2]+'</td>'
      + '<td><span class="src-ok">'+r[3]+'</span></td>'
      + '<td><a class="pill" style="min-height:28px;padding:3px 9px;font-size:11.5px" target="_blank" rel="noopener" href="https://www.macmap.org/">查 MacMap 关税</a> '
      + '<a class="pill" style="min-height:28px;padding:3px 9px;font-size:11.5px" target="_blank" rel="noopener" href="https://wits.worldbank.org/trade/comtrade/en/country/ALL/year/2025/tradeflow/Imports/partner/WLD/product/'+hsFirst+'">查 WITS 进口国</a></td></tr>';
  }).join("");
});

/* ===== Products Tab: Sortable Heatmap Matrix (Dynamic Max Bounds) + Growth/High Lists ===== */
(function(){
  var top20Base = DATA.filter(function(d){return d.imp!=null;}).slice().sort(function(a,b){ return (effImpM(b)||0)-(effImpM(a)||0); }).slice(0,20);
  var mxSortKey = "imp84";
  function mxVal(d, key){ if(key==="imp84") return d.imp84; if(key==="imp85") return d.imp85; var pr = PROD[d.country]; return pr ? pr[key] : null; }
  function colMax(key, fallback){
    var m = 0;
    top20Base.forEach(function(d){ var v = mxVal(d, key); if(v && v > m) m = v; });
    return m || fallback;
  }
  function mxCell(v, max){
    if(v==null) return '<span class="src-ok">—</span>';
    var t = Math.min(1, Math.log10(v+1)/Math.log10(max+1));
    return '<span class="mx-cell" style="background:rgba(230,115,18,'+(0.12+t*0.64).toFixed(2)+')">'+(v/1000).toFixed(1)+'</span>';
  }
  function drawMatrix(){
    var m84 = colMax("imp84", 665120), m85 = colMax("imp85", 626970);
    var m73 = colMax("hs73i", 55000), m82 = colMax("hs82i", 12000), m83 = colMax("hs83i", 17000);
    var mv = colMax("v", 19000), mp13 = colMax("p13", 14000), mp14 = colMax("p14", 18000), mf = colMax("farm", 7000);
    var list = top20Base.slice().sort(function(a,b){ var av=mxVal(a,mxSortKey), bv=mxVal(b,mxSortKey); return (bv==null?-1:bv)-(av==null?-1:av); });
    document.getElementById("matrixTbody").innerHTML = list.map(function(d){
      var pr = PROD[d.country] || {};
      return '<tr><td style="text-align:left"><span class="cname cname-link" data-mx-jump="'+esc(d.country)+'">'+esc(CN[d.country]||d.country)+'</span>'+compTag(d.country)+'</td>'
        + '<td>'+mxCell(d.imp84, m84)+'</td><td>'+mxCell(d.imp85, m85)+'</td>'
        + '<td>'+mxCell(pr.hs73i, m73)+'</td><td>'+mxCell(pr.hs82i, m82)+'</td><td>'+mxCell(pr.hs83i, m83)+'</td>'
        + '<td>'+mxCell(pr.v, mv)+'</td><td>'+mxCell(pr.p13, mp13)+'</td><td>'+mxCell(pr.p14, mp14)+'</td>'
        + '<td>'+mxCell(pr.farm, mf)+'</td></tr>';
    }).join("");
  }
  document.querySelectorAll("th[data-mxsort]").forEach(function(th){
    th.addEventListener("click", function(){ mxSortKey = this.getAttribute("data-mxsort"); drawMatrix(); showToast("已按「"+this.textContent.replace("↕","").trim()+"」从高到低排序"); });
  });
  document.getElementById("matrixTbody").addEventListener("click", function(e){
    var el = e.target.closest("[data-mx-jump]"); if(el) jumpToCountry(el.getAttribute("data-mx-jump"));
  });
  drawMatrix();

  var byGrowth = DATA.filter(function(d){return d.growth!=null && (d.imp||0)>=2000;}).slice().sort(function(a,b){return b.growth-a.growth;}).slice(0,8);
  document.getElementById("growth-list").innerHTML = byGrowth.map(function(d,i){
    return '<li><span class="rank-no">'+(i+1)+'</span><span><b class="cname-link" data-jump="'+esc(d.country)+'">'+esc(CN[d.country]||d.country)+'</b>'+compTag(d.country)+' <span class="src-ok">'+(d.gWin||"22→24")+'</span></span><span class="rv growth-up">+'+d.growth.toFixed(1)+'%</span></li>';
  }).join("");
  var highs = DATA.filter(function(d){return d.potential==="High";}).slice().sort(function(a,b){
    var ea = effImpM(a), eb = effImpM(b);
    if(ea == null && eb == null) return (b.imp || 0) - (a.imp || 0);
    if(ea == null) return 1;
    if(eb == null) return -1;
    return eb - ea;
  }).slice(0,8);
  document.getElementById("high-list").innerHTML = highs.map(function(d,i){
    var ei = effImpM(d);
    var impTxt = ei != null ? fmt(ei) : ("暂缺工业品口径（全口径参考 " + fmt(d.imp) + "）");
    return '<li><span class="rank-no">'+(i+1)+'</span><span><b class="cname-link" data-jump="'+esc(d.country)+'">'+esc(CN[d.country]||d.country)+'</b>'+compTag(d.country)+' · 进口 '+impTxt+'<br><span style="color:var(--muted);font-size:12.5px">'+esc(d.reason.split("；")[0])+'</span></span></li>';
  }).join("");
  document.getElementById("growth").addEventListener("click", function(e){
    var el = e.target.closest("[data-jump]"); if(el) jumpToCountry(el.getAttribute("data-jump"));
  });
})();

/* ===== Deep Data Tab ===== */
(function(){
  /* 2026 Latest Monthly Official YTD Table (Per-Country Exact Cutoff Month + Same-Period YoY) */
  if(typeof YTD2026 === "object" && YTD2026){
    var ytdKeys = Object.keys(YTD2026).sort(function(a,b){ return (YTD2026[b].tot||0) - (YTD2026[a].tot||0); });
    var ytdShowAll = false;
    var ytdTb = document.getElementById("ytd2026Tbody");
    var ytdNote = document.getElementById("ytd2026SummaryNote");
    var m09 = 0, m08 = 0, m07 = 0, maxTo = "";
    ytdKeys.forEach(function(c){
      var t = YTD2026[c].to || "";
      if(t > maxTo) maxTo = t;
      if(t >= "2026-09") m09++;
      else if(t === "2026-08") m08++;
      else if(t === "2026-07") m07++;
    });
    var ytdCutBadge = document.getElementById("ytdCutoffBadge");
    if(ytdCutBadge && maxTo){
      var ytdRefDate = "2026-11-25";
      var ytdAgeDays = window.FG_FRESH ? window.FG_FRESH.daysBetween(ytdRefDate, window.FG_FRESH.todayCn()) : 0;
      if(ytdAgeDays > 90){
        ytdCutBadge.textContent = "⚠️ 月度数据待更新（各国最新至 " + maxTo + " · 核查于 " + ytdRefDate + "）";
        ytdCutBadge.style.cssText = "font-size:11.5px;background:#fff4e5;color:#8a4b00;border-color:#f5c07a;font-weight:800";
      } else {
        ytdCutBadge.textContent = "UN Comtrade 月度截至 " + maxTo + "（海关总署至 2026-10 · 核查于 " + ytdRefDate + "）";
      }
    }
    function renderYtd(){
      if(!ytdTb) return;
      var shown = ytdShowAll ? ytdKeys : ytdKeys.slice(0, 30);
      ytdTb.innerHTML = shown.map(function(c){
        var y = YTD2026[c];
        var endM = parseInt((y.to || "2026-01").split("-")[1], 10) || y.m;
        var periodLbl = (y.m === endM)
          ? ("2026.01–" + (y.to||"").slice(5) + "（" + y.m + "个月）")
          : ("至 " + y.to + "（已报 " + y.m + " 个月）");
        var yoyHtml = y.yoy == null
          ? '<span class="src-ok">—</span>'
          : '<span class="'+(y.yoy>=0?"growth-up":"growth-dn")+'">'+(y.yoy>=0?"+":"")+y.yoy.toFixed(1)+'%</span>';
        return '<tr><td><span class="cname cname-link" data-jump="'+esc(c)+'">'+esc(CN[c]||c)+'</span>'+compTag(c)+'<span class="cname"><span class="en">'+esc(c)+'</span></span></td>'
          + '<td><span class="meta-pill" style="padding:1px 8px">'+esc(periodLbl)+'</span></td>'
          + '<td class="num">'+fmt(y.i84)+'</td><td class="num">'+fmt(y.i85)+'</td><td class="num"><b>'+fmt(y.tot)+'</b></td>'
          + '<td>'+yoyHtml+'</td><td><span class="src-ok">UN Comtrade 月报</span></td></tr>';
      }).join("");
      if(ytdNote){
        ytdNote.innerHTML = '共收录 <b>'+ytdKeys.length+' 个国家/地区</b> 2026 官方月度数据（其中已更新至 2026-09 占 '+m09+' 国、至 2026-08 占 '+m08+' 国、至 2026-07 占 '+m07+' 国，其余按各国已报最新月份列示；同比严格按 2025 相同月份计算，绝不跨月错比）。 '
          + (ytdKeys.length > 30 ? ('<button type="button" class="pill" id="btnYtdToggle" style="min-height:28px;padding:2px 10px;font-size:12px;margin-left:6px">'+(ytdShowAll ? '收起至前 30 大市场' : ('展开全部 '+ytdKeys.length+' 国 2026 月报'))+'</button>') : '');
        var tog = document.getElementById("btnYtdToggle");
        if(tog) tog.addEventListener("click", function(){ ytdShowAll = !ytdShowAll; renderYtd(); });
      }
    }
    renderYtd();
  }

  var order = Object.keys(CHINA).slice().sort(function(a,b){ return CHINA[b].tot-CHINA[a].tot; });
  document.getElementById("chinaTbody").innerHTML = order.map(function(c){
    var ch = CHINA[c];
    var shareHtml = ch.share==null ? "不适用" : ((ch.share>=20&&ch.share<=50 && !ch.shareTxt) ? '<span class="share-best">'+ch.share.toFixed(1)+'%</span>' : '<span class="num">'+(ch.shareTxt||(ch.share.toFixed(1)+"%"))+'</span>');
    return '<tr><td><span class="cname cname-link" data-jump="'+esc(c)+'">'+esc(CN[c]||c)+'</span>'+compTag(c)+'<span class="cname"><span class="en">'+esc(c)+'</span></span></td>'
      + '<td class="num">'+fmt(ch.tot)+'</td><td class="num">'+fmt(ch.fc84)+'</td><td class="num">'+fmt(ch.fc85)+'</td><td class="num">'+fmt(ch.fc)+'</td>'
      + '<td>'+shareHtml+'</td>'
      + '<td>'+(ch.cagr==null?'—':'<span class="'+(ch.cagr>=0?"growth-up":"growth-dn")+'">'+(ch.cagr>=0?"+":"")+ch.cagr.toFixed(1)+'%</span>')+'</td>'
      + '<td class="num">'+(ch.fc==null?'—':fmt(Math.max(0, ch.tot-ch.fc)))+'</td><td><span class="src-ok">'+esc(ch.note||"")+'</span></td></tr>';
  }).join("");

  var orderS = Object.keys(SUP).slice().sort(function(a,b){ return SUP[b].tot-SUP[a].tot; });
  function supCell(x){ return '<span class="num">'+esc(supName(x[0]))+' $'+x[1].toFixed(1)+'bn</span><br><span class="src-ok">'+x[2].toFixed(1)+'%</span>'; }
  document.getElementById("supTbody").innerHTML = orderS.map(function(c){ var s=SUP[c];
    return '<tr><td><span class="cname cname-link" data-jump="'+esc(c)+'">'+esc(CN[c]||c)+'</span><span class="cname"><span class="en">'+esc(c)+'</span></span></td>'
      + '<td class="num">$'+s.tot.toFixed(1)+'bn</td><td>'+supCell(s.s[0])+'</td><td>'+supCell(s.s[1])+'</td><td>'+supCell(s.s[2])+'</td>'
      + '<td>'+(s.co? esc(s.co) : '<span class="src-ok">与原始口径相同</span>')+(s.note? '<br><span class="src-ok">'+esc(s.note)+'</span>' : '')+'</td>'
      + '<td><span class="src-ok">'+esc(s.src)+'</span></td></tr>';
  }).join("");
  var top10=["United States","China","Hong Kong SAR","Germany","Mexico","Singapore","South Korea","Taiwan (Other Asia nes)","Japan","United Kingdom"];
  document.getElementById("supSplitTbody").innerHTML = top10.map(function(c){ var s=SUP[c];
    return '<tr><td><span class="cname">'+esc(CN[c]||c)+'</span></td><td>'+(s.s84? esc(s.s84) : '<span class="src-ok">未取到</span>')+'</td><td>'+(s.s85? esc(s.s85) : '<span class="src-ok">未取到</span>')+'</td></tr>';
  }).join("");

  var SCOPE = Object.keys(MARKET).filter(function(c){ return !!(IND[c] && IND[c].full != null); }).map(function(c){
    var t=IND[c];
    return {c:c, full:t.full, ind:t.ind, share:t.share, basis:(t.basis||"工业品口径") + (t.yr===2025 ? " · 2025" : " · 2024*")};
  });
  var fullRank={}, indRank={};
  SCOPE.slice().sort(function(a,b){return (b.full||0)-(a.full||0);}).forEach(function(r,i){ fullRank[r.c]=i+1; });
  SCOPE.filter(function(r){return r.ind!=null;}).slice().sort(function(a,b){return b.ind-a.ind;}).forEach(function(r,i){ indRank[r.c]=i+1; });
  SCOPE.forEach(function(r){ r.chg = fullRank[r.c]+" → "+(indRank[r.c]!=null ? indRank[r.c] : "暂缺"); });
  var scopeMode = "ind";
  function drawScope(){
    var rows = SCOPE.slice().sort(function(a,b){
      if(scopeMode==="full") return (b.full||0)-(a.full||0);
      if(a.ind==null && b.ind==null) return (b.full||0)-(a.full||0);
      if(a.ind==null) return 1;
      if(b.ind==null) return -1;
      return b.ind-a.ind;
    });
    document.getElementById("scopeColRank").textContent = scopeMode==="full" ? "全口径排名" : "工业品口径排名";
    document.getElementById("scopeColVal").textContent = scopeMode==="full" ? "全口径进口额" : "工业品口径进口额";
    document.getElementById("scopeTbody").innerHTML = rows.map(function(r,i){
      var val = scopeMode==="full"
        ? (r.full!=null ? ("$"+r.full.toFixed(1)+"bn") : "—")
        : (r.ind!=null ? ("$"+r.ind.toFixed(1)+"bn") : "暂缺工业品口径");
      var shTxt = r.share!=null ? (r.share.toFixed(1)+"%") : "—";
      var rkTxt = (scopeMode==="ind" && r.ind==null) ? "—" : String(i+1);
      return '<tr><td><span class="cname cname-link" data-jump="'+esc(r.c)+'">'+esc(CN[r.c]||r.c)+'</span></td>'
        + '<td class="num">'+rkTxt+'</td><td class="num">'+val+'</td><td class="num">'+(r.full!=null?("$"+r.full.toFixed(1)+"bn"):"—")+'</td>'
        + '<td class="num">'+shTxt+'</td><td><span class="src-ok">'+esc(r.basis)+'</span></td><td>'+esc(r.chg)+'</td></tr>';
    }).join("");
    document.getElementById("scopeFull").setAttribute("aria-pressed", scopeMode==="full"?"true":"false");
    document.getElementById("scopeInd").setAttribute("aria-pressed", scopeMode==="ind"?"true":"false");
  }
  window.renderScope = drawScope;
  document.getElementById("scopeFull").addEventListener("click", function(){ scopeMode="full"; drawScope(); });
  document.getElementById("scopeInd").addEventListener("click", function(){ scopeMode="ind"; drawScope(); });
  drawScope();

  function trendSrcFor(t, year){
    if(t.c==="Vietnam") return year<=2023 ? "UN Comtrade" : "TradeImex";
    if(t.c==="Taiwan (Other Asia nes)" && year===2025) return "无数据";
    return "UN Comtrade";
  }
  function bn(v){ return v==null ? "—" : "$"+v.toFixed(1)+"bn"; }
  document.getElementById("trendTbody").innerHTML = TREND.map(function(t){
    function g(i, idx){ var r=t.rows.filter(function(x){return x[0]===[2022,2023,2024,2025][i];})[0]; return r? r[idx] : null; }
    var i22=g(0,3), i25=g(3,3), chg=(i22!=null&&i25!=null)?((i25/i22-1)*100):null;
    var srcHtml = t.c==="Vietnam" ? '<span class="src-flag">Comtrade+TradeImex</span>' : t.c==="Taiwan (Other Asia nes)" ? '<span class="src-flag">2025 无数据</span>' : '<span class="src-ok">UN Comtrade</span>';
    return '<tr><td><span class="cname cname-link" data-jump="'+esc(t.c)+'">'+esc(CN[t.c]||t.c)+'</span></td>'
      + [0,1,2,3].map(function(i){ return '<td class="num">'+bn(g(i,3))+'</td>'; }).join("")
      + '<td>'+(chg==null?'—':'<span class="'+(chg>=0?"growth-up":"growth-dn")+'">'+(chg>=0?"+":"")+chg.toFixed(1)+'%</span>')+'</td>'
      + [0,1,2,3].map(function(i){ return '<td class="num">'+bn(g(i,4))+'</td>'; }).join("")
      + '<td>'+srcHtml+'</td></tr>';
  }).join("");
  var sh="";
  TREND.forEach(function(t){ t.rows.forEach(function(r){
    sh += '<tr><td>'+esc(CN[t.c]||t.c)+'</td><td>'+r[0]+'</td><td class="num">'+bn(r[1])+'</td><td class="num">'+bn(r[2])+'</td><td class="num">'+bn(r[3])+'</td><td class="num">'+bn(r[4])+'</td><td>'+esc(trendSrcFor(t,r[0]))+'</td><td>'+esc(t.notes[r[0]]||"")+'</td></tr>';
  });});
  document.getElementById("trendSplitTbody").innerHTML = sh;

  var COLORS = ["#d95f06","#1b7837","#2166ac","#b2182b","#8c6d1f","#0e7490","#be185d","#475569","#4d7c0f","#7c2d12"];
  var metric = "imp", selected = ["United States","China","Germany","Mexico","Vietnam","India"];
  var box = document.getElementById("trendCountries");
  TREND.forEach(function(t, i){
    var b = document.createElement("button"); b.className="pill"; b.type="button";
    b.setAttribute("aria-pressed", selected.indexOf(t.c)>=0 ? "true" : "false");
    b.innerHTML = '<span class="tdot" style="background:'+COLORS[i%COLORS.length]+'"></span>'+esc(CN[t.c]||t.c);
    b.addEventListener("click", function(){
      var ix = selected.indexOf(t.c);
      if(ix>=0) selected.splice(ix,1);
      else { if(selected.length>=8){ showToast("最多同时对比 8 条曲线，请先取消一条"); return; } selected.push(t.c); }
      b.setAttribute("aria-pressed", selected.indexOf(t.c)>=0 ? "true" : "false");
      drawTrend();
    });
    box.appendChild(b);
  });
  function colorFor(c){ var i = TREND.map(function(t){return t.c;}).indexOf(c); return COLORS[i%COLORS.length]; }
  function drawTrend(){
    var idx = metric==="imp" ? 3 : 4;
    var svg = document.getElementById("trendChart"), NS = "http://www.w3.org/2000/svg";
    while(svg.firstChild) svg.removeChild(svg.firstChild);
    var W=720, H=370, L=58, R=126, T=16, B=36, pw=W-L-R, ph=H-T-B, max=0;
    selected.forEach(function(c){ var t=TREND.filter(function(x){return x.c===c;})[0]; t.rows.forEach(function(r){ if(r[idx]!=null&&r[idx]>max) max=r[idx]; }); });
    if(max<=0) max=100;
    var step = max>1000?400:max>500?200:max>250?100:50, ymax=Math.ceil(max/step)*step;
    function X(y){ return L+(y-2022)/3*pw; }
    function Y(v){ return T+ph-(v/ymax)*ph; }
    function el(n,a,txt){ var e=document.createElementNS(NS,n); for(var k in a) e.setAttribute(k,a[k]); if(txt!=null) e.textContent=txt; svg.appendChild(e); return e; }
    for(var gv=0; gv<=ymax; gv+=step){
      el("line",{x1:L,y1:Y(gv),x2:L+pw,y2:Y(gv),stroke:"var(--line)","stroke-width":gv===0?1.4:1});
      el("text",{x:L-8,y:Y(gv)+4,"text-anchor":"end","font-size":11,fill:"var(--muted)"},"$"+gv+"bn");
    }
    [2022,2023,2024,2025].forEach(function(y){ el("text",{x:X(y),y:H-12,"text-anchor":"middle","font-size":12,fill:"var(--muted)"}, String(y)); });
    el("text",{x:L,y:12,"font-size":11,fill:"var(--muted)"}, metric==="imp"?"HS 84+85 合计进口（十亿美元）":"HS 84+85 合计出口（十亿美元）");
    selected.forEach(function(c){
      var t=TREND.filter(function(x){return x.c===c;})[0], col=colorFor(c), pts=t.rows.filter(function(r){return r[idx]!=null;});
      for(var i=0;i<pts.length;i++){
        if(i>0 && pts[i][0]-pts[i-1][0]===1) el("line",{x1:X(pts[i-1][0]),y1:Y(pts[i-1][idx]),x2:X(pts[i][0]),y2:Y(pts[i][idx]),stroke:col,"stroke-width":2.4,"stroke-linecap":"round"});
        var circ=el("circle",{cx:X(pts[i][0]),cy:Y(pts[i][idx]),r:3.8,fill:col,stroke:"#fff","stroke-width":1.2});
        var tt=document.createElementNS(NS,"title"); tt.textContent=(CN[c]||c)+" "+pts[i][0]+"：$"+pts[i][idx].toFixed(2)+"bn（"+trendSrcFor(t,pts[i][0])+"）"; circ.appendChild(tt);
      }
      if(pts.length){
        var last=pts[pts.length-1], lbl=(CN[c]||c)+" $"+last[idx].toFixed(0)+"bn"+(last[0]<2025?"("+last[0]+")":"");
        el("text",{x:L+pw+8,y:Y(last[idx])+4,"font-size":12,"font-weight":700,fill:col}, lbl);
      }
    });
    document.getElementById("trendNote").textContent = "75/80 个数据点直读联合国 UN Comtrade（含印度已升级官方直读）；越南 24–25 用 TradeImex；缺失年份不外推。";
  }
  document.getElementById("trendImp").addEventListener("click", function(){ metric="imp"; this.setAttribute("aria-pressed","true"); document.getElementById("trendExp").setAttribute("aria-pressed","false"); drawTrend(); });
  document.getElementById("trendExp").addEventListener("click", function(){ metric="exp"; this.setAttribute("aria-pressed","true"); document.getElementById("trendImp").setAttribute("aria-pressed","false"); drawTrend(); });
  drawTrend();

  function indVal(c, d){ var t=IND[c]; return t? t.ind*1000 : (d? d.imp : null); }
  var mOrder = Object.keys(MARKET).slice().sort(function(a,b){
    var da=DATA.filter(function(x){return x.country===a;})[0], db=DATA.filter(function(x){return x.country===b;})[0];
    return (indVal(b,db)||0)-(indVal(a,da)||0);
  });
  document.getElementById("marketTbody").innerHTML = mOrder.map(function(c){
    var m=MARKET[c];
    return '<tr><td><span class="cname cname-link" data-jump="'+esc(c)+'">'+esc(CN[c]||c)+'</span></td>'
      + '<td class="num">$'+m.gdp.toLocaleString()+'bn'+(m.star?" *":"")+'</td>'
      + '<td class="num">$'+m.pc.toLocaleString()+(m.star?" *":"")+'</td>'
      + '<td class="num">'+m.pop+' 百万</td>'
      + '<td>'+(m.hh? esc(m.hh) : '<span class="src-ok">—</span>')+'</td>'
      + '<td class="num">'+m.lpi.toFixed(1)+'</td>'
      + '<td>'+(m.tc==null? '<span class="src-ok">—</span>' : '<span class="num">'+m.tc+'%</span>')+'</td></tr>';
  }).join("");

  var scoreExclude = false;
  var rowsM = mOrder.map(function(c){ return {c:c, d:DATA.filter(function(x){return x.country===c;})[0], m:MARKET[c]}; });
  var imps = rowsM.map(function(r){return Math.log(indVal(r.c, r.d)||1);});
  var impMin=Math.min.apply(null,imps), impMax=Math.max.apply(null,imps);
  function norm(v,a,b){ return b===a?50:(v-a)/(b-a)*100; }
  function parts(r){
    return {
      imp: indVal(r.c, r.d)==null?null:norm(Math.log(indVal(r.c, r.d)), impMin, impMax),
      gro: r.d.growth==null?null:Math.max(0,Math.min(100,(r.d.growth+20)/80*100)),
      lpi: r.m.lpi==null?null:(r.m.lpi-2.9)/(4.3-2.9)*100,
      tc: r.m.tc==null?null:(188.9-r.m.tc)/(188.9-22.2)*100
    };
  }
  function drawScore(){
    var w={imp:+document.getElementById("wImp").value, gro:+document.getElementById("wGro").value, lpi:+document.getElementById("wLpi").value, tc:+document.getElementById("wTc").value};
    document.getElementById("wImpV").textContent=w.imp; document.getElementById("wGroV").textContent=w.gro;
    document.getElementById("wLpiV").textContent=w.lpi; document.getElementById("wTcV").textContent=w.tc;
    var scored = rowsM.filter(function(r){ return !(scoreExclude && COMP[r.c]); }).map(function(r){
      var p=parts(r), sum=0, wsum=0, missing=[];
      [["imp","进口规模"],["gro","增长"],["lpi","LPI"],["tc","贸易成本"]].forEach(function(k){
        if(p[k[0]]==null) missing.push(k[1]); else { sum+=p[k[0]]*w[k[0]]; wsum+=w[k[0]]; }
      });
      return {r:r, score: wsum? sum/wsum : 0, missing:missing};
    }).sort(function(a,b){return b.score-a.score;});
    document.getElementById("scoreList").innerHTML = scored.map(function(x,i){
      return '<div class="score-row"><span class="rank-no">'+(i+1)+'</span><span style="flex:0 0 135px"><b class="cname-link" data-jump="'+esc(x.r.c)+'">'+esc(CN[x.r.c]||x.r.c)+'</b>'+compTag(x.r.c)+'</span>'
        + '<span class="score-bar"><i style="width:'+x.score.toFixed(0)+'%"></i></span>'
        + '<span class="score-val">'+x.score.toFixed(0)+'</span>'
        + '<span style="flex:0 0 auto;font-size:12px;color:var(--muted)">工业品进口 '+fmt(indVal(x.r.c, x.r.d))+' · 增速 '+(x.r.d.growth==null?"—":(x.r.d.growth>=0?"+":"")+x.r.d.growth.toFixed(1)+"%")+' · LPI '+x.r.m.lpi.toFixed(1)+(x.missing.length?' · <span class="tag-gap">缺：'+x.missing.join("、")+'</span>':'')+'</span></div>';
    }).join("");
  }
  ["wImp","wGro","wLpi","wTc"].forEach(function(id){ document.getElementById(id).addEventListener("input", drawScore); });
  document.getElementById("scoreExcludeComp").addEventListener("click", function(){ scoreExclude=!scoreExclude; this.setAttribute("aria-pressed", scoreExclude?"true":"false"); drawScore(); });
  drawScore();

  document.getElementById("panel-deep").addEventListener("click", function(e){
    var el = e.target.closest("[data-jump]"); if(el) jumpToCountry(el.getAttribute("data-jump"));
  });
})();

/* ===== Overseas Company Background Check / Due Diligence Workbench ===== */
(function(){
  var ddSel = document.getElementById("ddCountry");
  window.FG_GEO.populateCountrySelect(ddSel, "Vietnam");
  window.FG_GEO.attachQuickFilter(ddSel);

  function cleanDomain(raw){
    return String(raw||"").trim().toLowerCase().replace(/^https?:\/\//,"").replace(/^www\./,"").split("/")[0].split("?")[0];
  }
  var FREE_MAIL = {"gmail.com":1,"yahoo.com":1,"hotmail.com":1,"outlook.com":1,"live.com":1,"icloud.com":1,"aol.com":1,"protonmail.com":1,"proton.me":1,"mail.ru":1,"yandex.ru":1,"qq.com":1,"163.com":1,"126.com":1,"sina.com":1,"gmx.com":1,"zoho.com":1};

  function renderPortals(){
    var comp = document.getElementById("ddCompany").value.trim() || "Siemens Energy";
    var dom = cleanDomain(document.getElementById("ddDomain").value);
    var email = document.getElementById("ddEmail").value.trim().toLowerCase();
    if(!dom && email.indexOf("@")>0){
      var ed = email.split("@")[1];
      if(ed && !FREE_MAIL[ed]) dom = ed;
    }
    var country = ddSel.value;
    var qC = encodeURIComponent(comp);
    var qCC = encodeURIComponent(comp + " " + country);
    var qD = encodeURIComponent(dom || comp);
    var qNeg = encodeURIComponent('"' + comp + '" (scam OR fraud OR lawsuit OR bankruptcy OR unpaid OR complaint OR blacklist)');

    var groups = [
      {title:"① 工商注册与真实身份", links:[
        {t:"🏛️ OpenCorporates（全球 100+ 国工商库）", u:"https://opencorporates.com/companies?q="+qC},
        {t:"🆔 GLEIF（全球法人编码 LEI 查询）", u:"https://search.gleif.org/#/search/fulltextFilterId=LEIREC_FULLTEXT&simpleFilters%5Bentity.names%5D="+qC},
        {t:"🇪🇺 欧盟 VIES 税号核验（欧洲客户必查）", u:"https://ec.europa.eu/taxation_customs/vies/#/vat-validation"},
        {t:"🏢 LinkedIn 公司页（查团队人数与活人）", u:"https://www.google.com/search?q="+encodeURIComponent('site:linkedin.com/company "'+comp+'"')}
      ]},
      {title:"② 贸易实力与实地核验", links:[
        {t:"🚢 ImportYeti（免费查美国海运提单）", u:"https://www.importyeti.com/search?q="+qC},
        {t:"🗺️ Google Maps 街景核验（看真厂房还是居民楼）", u:"https://www.google.com/maps/search/"+qCC}
      ]},
      {title:"③ 域名年龄与建站历史（防皮包/钓鱼）", links:[
        {t:"📅 ICANN WHOIS 查域名注册日期", u:"https://lookup.icann.org/en/lookup?name="+(dom?encodeURIComponent(dom):"")},
        {t:"⏳ Wayback 时光机（查官网历年快照）", u:"https://web.archive.org/web/*/"+(dom?encodeURIComponent(dom):qD)}
      ]},
      {title:"④ 制裁黑名单与负面欠款舆情", links:[
        {t:"🛡️ OpenSanctions（全球制裁与政要黑名单）", u:"https://www.opensanctions.org/search/?q="+qC},
        {t:"🇺🇸 美国 OFAC 制裁名单（SDN）", u:"https://sanctionssearch.ofac.treas.gov/"},
        {t:"🇺🇸 美国 CSL 综合筛查名单（含 BIS 实体清单）", u:"https://www.trade.gov/data-visualization/csl-search"},
        {t:"⚖️ Google 查诈骗/诉讼/欠款负面记录", u:"https://www.google.com/search?q="+qNeg}
      ]}
    ];

    document.getElementById("ddPortals").innerHTML = groups.map(function(g){
      return '<div><h4 style="margin-bottom:6px;color:var(--brown)">'+g.title+'</h4><div style="display:flex;flex-direction:column;gap:6px">'
        + g.links.map(function(l){ return '<a class="pill" style="justify-content:flex-start;min-height:32px;padding:5px 11px;font-size:12.5px" target="_blank" rel="noopener" href="'+l.u+'">'+l.t+'</a>'; }).join("")
        + '</div></div>';
    }).join("");
  }

  var ddReqSeq = 0;
  var ddAbortCtrl = null;
  function cancelPendingDd(){
    ddReqSeq++;
    if(ddAbortCtrl){
      try { ddAbortCtrl.abort(); } catch(e){}
      ddAbortCtrl = null;
    }
  }

  function fetchTimeout(url, ms, extSignal){
    if(extSignal && extSignal.aborted){
      var ae = new Error("Aborted"); ae.name = "AbortError"; return Promise.reject(ae);
    }
    if(typeof AbortController !== "undefined"){
      var ctrl = new AbortController();
      var timer = setTimeout(function(){ ctrl.abort(); }, ms || 6500);
      function onExt(){ try { ctrl.abort(); } catch(e){} }
      if(extSignal) extSignal.addEventListener("abort", onExt, {once:true});
      return fetch(url, {signal: ctrl.signal}).finally(function(){
        clearTimeout(timer);
        if(extSignal) extSignal.removeEventListener("abort", onExt);
      });
    }
    return fetch(url);
  }

  function runAutoDd(){
    var comp = document.getElementById("ddCompany").value.trim();
    var dom = cleanDomain(document.getElementById("ddDomain").value);
    var email = document.getElementById("ddEmail").value.trim().toLowerCase();
    var country = ddSel.value;
    if(!comp && !dom && !email){ showToast("请至少填写公司名、官网域名或邮箱"); return; }

    cancelPendingDd();
    var mySeq = ++ddReqSeq;
    var myCtrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
    ddAbortCtrl = myCtrl;
    var mySig = myCtrl ? myCtrl.signal : null;
    var myTargetKey = getDdTargetKey();
    function isStale(){ return mySeq !== ddReqSeq || getDdTargetKey() !== myTargetKey; }

    var emailDom = email.indexOf("@")>0 ? email.split("@")[1] : "";
    if(!dom && emailDom && !FREE_MAIL[emailDom]) dom = emailDom;
    renderPortals();

    var lines = [];
    /* 1. Local anti-phishing, homoglyph lookalike & country risk rules (P1-2) */
    var HIGH_RISK_TLD_RE = /\.(xyz|top|icu|buzz|click|loan|work|gq|tk|ml|cf|ga|zip|mov|xin|cfd|sbs|rest)$/i;
    var PHISH_LURE_RE = /(secure[-_.]?login|account[-_.]?verify|payment[-_.]?(update|verify)|bank[-_.]?confirm|wire[-_.]?(change|update)|invoice[-_.]?verify|paypa[1i]|micros[0o]ft|g[0o]{2}gle|amaz[0o]n|siem[3e]ns|ma[e3]rsk)/i;
    function analyzePhishingDomain(dStr){
      var dLow = String(dStr || "").toLowerCase().trim();
      if(!dLow) return { risky: false, reasons: [] };
      var reasons = [];
      if(HIGH_RISK_TLD_RE.test(dLow)) reasons.push("高风险廉价/一次性后缀（" + dLow.slice(dLow.lastIndexOf(".")) + "）");
      if(/^xn--|\.xn--/.test(dLow)) reasons.push("含 Punycode 国际化字符（严防视觉同形字仿冒）");
      var sld = dLow.split(".")[0] || "";
      if(PHISH_LURE_RE.test(dLow)) reasons.push("含典型仿冒/钓鱼诱饵特征（如品牌拼写变形或 secure-login）");
      else if(/[a-z][0135][a-z]/.test(sld) || /(?:paypa|micros|goog|amaz|dhl|fedex|maersk|siemen).*(?:0|1|rn|vv)/i.test(sld)){
        reasons.push("主域名存在字形替换仿冒嫌疑（如 l→1 / o→0 / rn→m）");
      }
      return { risky: reasons.length > 0, reasons: reasons };
    }
    var domRisk = analyzePhishingDomain(dom || emailDom);
    var emailDomRisk = (emailDom && emailDom !== dom) ? analyzePhishingDomain(emailDom) : { risky: false, reasons: [] };
    if(domRisk.risky || emailDomRisk.risky){
      var allReasons = domRisk.reasons.concat(emailDomRisk.reasons).filter(function(v, i, a){ return a.indexOf(v) === i; });
      lines.push('🔴 <b>高危仿冒/钓鱼域名红灯：</b>检测到 <code>'+esc(dom || emailDom)+'</code> 存在 <b>'+esc(allReasons.join("；"))+'</b>！严禁仅凭邮件付款或改账，请立即通过官网独立渠道与工商库核实！');
    }
    if(email){
      if(FREE_MAIL[emailDom]){
        lines.push('🟡 <b>邮箱提醒：</b>对方使用免费公共邮箱（<code>'+esc(emailDom)+'</code>），发正式报价 / PI（形式发票）前建议核实企业邮箱、官网电话或视频验厂。');
      } else if(dom && emailDom && emailDom !== dom && emailDom.indexOf("."+dom)<0 && dom.indexOf("."+emailDom)<0){
        lines.push('🔴 <b>高危防钓鱼预警：</b>联系邮箱后缀（<code>'+esc(emailDom)+'</code>）与官网域名（<code>'+esc(dom)+'</code>）<b>不一致</b>！严防仿冒域名诈骗（BEC），务必通过官网独立电话二次核实收款账号。');
      } else if(emailDom){
        if(domRisk.risky || emailDomRisk.risky){
          lines.push('🔴 <b>可疑域名同源警告：</b>虽邮箱与所填域名一致（<code>'+esc(emailDom)+'</code>），但该域名本身触发仿冒/高危后缀红灯，<b>不可视为安全企业邮箱</b>！');
        } else {
          lines.push('🟢 <b>企业邮箱匹配：</b>邮箱域名与官网域名一致（<code>'+esc(emailDom)+'</code>）。');
        }
      }
    }
    var isUnlisted = !DATA.some(function(d){ return d.country === country; });
    var cp = COMP[country];
    if(cp){
      lines.push((cp.cls==="comp-red"?"🔴":"🟠")+' <b>国家合规预警（'+esc(CN[country]||country)+'）：</b>'+cp.label+' — '+esc(cp.why)+'。');
    } else if(isUnlisted){
      lines.push('🟡 <b>国家待确认（'+esc(CN[country]||country)+'）：</b>该国家/地区未收录于 146 国宏观库，请务必通过下方 OFAC / 欧盟制裁入口手动核查制裁与外汇管制情况。');
    } else {
      var det = DETAILS[country];
      var payTxt = det ? det.pay : "请查看总表风险提示";
      var payHigh = payTxt.indexOf("高")>=0;
      lines.push((payHigh?"🟠":"🟢")+' <b>国家付款环境（'+esc(CN[country]||country)+'）：</b>付款风险「'+esc(payTxt)+'」'+(hasChinaFta(country)?' ｜ 享对华自贸协定优惠':'')+'。');
    }

    var staleBox = document.getElementById("ddStaleNote");
    if(staleBox) staleBox.hidden = true;
    ddLastTargetKey = myTargetKey;
    ddHasRunAuto = true;

    var resBox = document.getElementById("ddAutoResult");
    function paint(extra){
      if(isStale()) return;
      resBox.innerHTML = lines.concat(extra).map(function(x){ return '<div style="margin:5px 0">'+x+'</div>'; }).join("");
    }
    var live = [
      dom ? '⏳ <b>域名注册年限（RDAP）：</b>正在查询 <code>'+esc(dom)+'</code>…' : '⚪ <b>域名体检：</b>未填企业官网域名，跳过建站年限检测。',
      dom ? '⏳ <b>企业邮局（MX）：</b>正在检查…' : '',
      comp ? '⏳ <b>全球法人编码（GLEIF 官方库）：</b>正在检索「'+esc(comp)+'」…' : ''
    ].filter(Boolean);
    paint(live);

    /* 2. Live RDAP Domain Age Check */
    if(dom && typeof fetch === "function"){
      fetchTimeout("https://rdap.org/domain/"+encodeURIComponent(dom), 6500, mySig)
        .then(function(r){ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); })
        .then(function(j){
          if(isStale()) return;
          var regEvt = (j.events||[]).filter(function(ev){ return ev.eventAction==="registration"; })[0];
          if(regEvt && regEvt.eventDate){
            var d0 = new Date(regEvt.eventDate);
            var yrs = (Date.now() - d0.getTime()) / (365.25*24*3600*1000);
            var flag = yrs < 1 ? '<i class="sd-r"></i><b>新注册域名提醒：</b>' : (yrs < 3 ? '<i class="sd-y"></i><b>域名较新：</b>' : '<i class="sd-g"></i><b>老牌域名：</b>');
            live[0] = flag + '<code>'+esc(dom)+'</code> 注册于 <b>'+regEvt.eventDate.slice(0,10)+'</b>（约 '+yrs.toFixed(1)+' 年）'+(yrs<1?' — 若对方自称多年老牌大厂须重点核实。':'');
          } else {
            live[0] = '<i class="sd-n"></i><b>RDAP 域名信息：</b>查到记录但未公开注册日期，建议点下方 ICANN WHOIS 或 Wayback 时光机复核。';
          }
          paint(live);
        }).catch(function(){
          if(isStale()) return;
          live[0] = '<i class="sd-n"></i><b>RDAP 域名自动查询未连通</b>（部分国家后缀或网络限制），请直接点下方 ICANN WHOIS 和 Wayback 时光机手动查看。';
          paint(live);
        });

      /* 3. Live DNS MX Record Check (strict type===15 & non-Null MX) */
      window.queryDoh(dom, "MX", 5000, null, mySig)
        .then(function(j){
          if(isStale()) return;
          var validMx = window.extractValidMxRecords ? window.extractValidMxRecords(j) : [];
          if(validMx.length){
            live[1] = '<i class="sd-g"></i><b>域名可收信（企业邮局 MX 正常）：</b>已解析到 '+validMx.length+' 条有效邮件服务器记录（如 <code>'+esc(validMx[0].data)+'</code>）。';
          } else if(emailDom && (emailDom === dom || emailDom.indexOf("."+dom) >= 0)){
            live[1] = '🔴 <b>高危钓鱼警报（该域名无法收信却发来邮件）：</b><code>'+esc(dom)+'</code> 未配置有效企业邮局（MX）或已拒收邮件，高度疑似伪造发件人/一次性钓鱼域！';
          } else {
            live[1] = '<i class="sd-y"></i><b>未查到有效企业邮局（MX 记录）：</b>该域名可能未开通正规企业邮箱或已设置拒收邮件。';
          }
          paint(live);
        }).catch(function(){
          if(isStale()) return;
          live[1] = '<i class="sd-n"></i><b>企业邮局（MX）实时查询暂时失败</b>（网络超时，可稍后重试，不影响下方查背景入口使用）。';
          paint(live);
        });
    }

    /* 4. Live GLEIF Global Legal Entity Identifier API (Country-Filtered & Active-Entity Ranked) */
    if(comp && typeof fetch === "function"){
      var idxG = live.length - 1;
      var targetIso2 = (window.FG_CORE && typeof window.FG_CORE.resolveCountryIso2 === "function") ? window.FG_CORE.resolveCountryIso2(country) : "";
      var gleifUrl = "https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=" + encodeURIComponent(comp)
        + (targetIso2 ? ("&filter[entity.legalAddress.country]=" + encodeURIComponent(targetIso2)) : "")
        + "&page[size]=10";
      fetchTimeout(gleifUrl, 6500, mySig)
        .then(function(r){ if(!r.ok) throw new Error("HTTP "+r.status); return r.json(); })
        .then(function(j){
          if(isStale()) return;
          var rawItems = j.data || [];
          var matched = (window.FG_CORE && typeof window.FG_CORE.scoreGleifRecords === "function")
            ? window.FG_CORE.scoreGleifRecords(rawItems, comp, targetIso2 || country)
            : [];
          if(matched.length){
            var summary = matched.map(function(m){
              return '<b>'+esc(m.name)+'</b>（LEI: '+esc(m.id)+' · '+esc(m.countryIso2||"—")+' · '+esc(m.entityStatus)+'）';
            }).join("； ");
            live[idxG] = '🟢 <b>GLEIF 全球法人库同国有效匹配 '+matched.length+' 条：</b>'+summary;
          } else {
            var cLabel = esc(CN[country] || country || "目标国");
            live[idxG] = '⚪ <b>GLEIF 国际法人库未查到「'+cLabel+'」同名有效持码法人</b>（已自动排除异国注销基金与地址重名干扰；中小型实业买家未申办金融 LEI 属正常现象，请点下方当地官方工商局或 OpenCorporates 核查）。';
          }
          paint(live);
        }).catch(function(){
          if(isStale()) return;
          live[idxG] = '⚪ <b>GLEIF 自动查询超时或受限</b>，请直接点下方 GLEIF 或 OpenCorporates 按钮查询。';
          paint(live);
        });
    }
  }

  window.extractValidMxRecords = function(j){
    var ans = (j && Array.isArray(j.Answer)) ? j.Answer : [];
    return ans.filter(function(a){
      if(!a) return false;
      var t = a.type;
      if(t !== undefined && t !== 15 && String(t).toUpperCase() !== "MX") return false;
      var d = String(a.data || "").trim();
      if(!d || /^0\s+\.?$/.test(d)) return false;
      return true;
    });
  };

  function getDdTargetKey(){
    return [
      (document.getElementById("ddCompany").value||"").trim().toLowerCase(),
      cleanDomain(document.getElementById("ddDomain").value),
      (document.getElementById("ddEmail").value||"").trim().toLowerCase(),
      ddSel.value || ""
    ].join("|");
  }
  var ddLastTargetKey = getDdTargetKey();
  var ddHasRunAuto = false;

  function selectDdCountry(rawCountry){
    ddSel.querySelectorAll("option[data-unlisted='1']").forEach(function(o){ o.remove(); });
    var raw = String(rawCountry || "").trim();
    if(!raw || window.FG_GEO.isGenericRegion(raw)){
      var optEmpty = document.createElement("option");
      optEmpty.value = "待确认";
      optEmpty.textContent = "待确认（未指定具体国家）";
      optEmpty.setAttribute("data-unlisted", "1");
      ddSel.insertBefore(optEmpty, ddSel.firstChild);
      ddSel.value = "待确认";
      return;
    }
    window.FG_GEO.selectOrAppendCountry(ddSel, raw, false);
  }

  function resetDdState(showNotice){
    cancelPendingDd();
    var hadChecked = document.querySelectorAll("#ddVerdictChecks input:checked").length > 0;
    var decEl = document.getElementById("ddDecision");
    var hadDec = decEl && decEl.value !== "pending";
    document.querySelectorAll("#ddVerdictChecks input").forEach(function(cb){ cb.checked = false; });
    if(decEl) decEl.value = "pending";
    var evEl = document.getElementById("ddEvidence");
    if(evEl) evEl.value = "";
    if(ddHasRunAuto || hadChecked || hadDec){
      document.getElementById("ddAutoResult").textContent = "客户信息已变更，上一家客户的体检、核查勾选及风控结论已自动清空，请重新点击「开始自动体检」并独立判定结论。";
      var sb = document.getElementById("ddStaleNote");
      if(sb && showNotice){
        sb.hidden = false;
        sb.textContent = "提示：检测到客户名称、域名、邮箱或国家已变更，已自动重置之前的背景核查勾选与结论，严防跨客户混用。";
      }
      ddHasRunAuto = false;
    }
    ddLastTargetKey = getDdTargetKey();
    updateVerdict();
  }

  function evaluateDdVerdict(){
    var cbs = document.querySelectorAll("#ddVerdictChecks input");
    var n = 0, regOk = false, sancOk = false;
    cbs.forEach(function(cb){
      if(cb.checked){
        n++;
        if(cb.value === "reg") regOk = true;
        if(cb.value === "sanc") sancOk = true;
      }
    });
    var rawDec = ((document.getElementById("ddDecision")||{}).value) || "pending";
    var missingReq = [];
    if(!regOk) missingReq.push("工商注册存续");
    if(!sancOk) missingReq.push("OFAC/制裁黑名单核查");

    // 1. Blocked / Prohibited always takes highest priority regardless of check count
    if(rawDec === "blocked"){
      return {
        n: n, regOk: regOk, sancOk: sancOk, complete: n >= 5,
        decision: "blocked",
        level: "blocked",
        label: "🔴 禁止交易（已完成 " + n + "/6 项核查 · 硬拦截报价签约）",
        html: '<span class="comp-tag comp-red" style="margin:0">🔴 风控结论：禁止交易（核查进度 '+n+'/6 项）— 已硬拦截该客户正式对外报价与归档</span>'
      };
    }

    // 2. Suspicious / Hold for Review locks formal quote
    if(rawDec === "review"){
      return {
        n: n, regOk: regOk, sancOk: sancOk, complete: false,
        decision: "review",
        level: "review",
        label: "🟡 存疑待审核（已完成 " + n + "/6 项核查 · 暂停正式报价）",
        html: '<span class="comp-tag comp-org" style="margin:0">🟡 风控结论：存疑待审核（核查进度 '+n+'/6 项）— 复核通过前已暂停正式报价单发送</span>'
      };
    }

    // 3. User selected "approved", MUST verify mandatory checks (reg + sanc) are checked!
    if(rawDec === "approved"){
      if(missingReq.length){
        return {
          n: n, regOk: regOk, sancOk: sancOk, complete: false,
          decision: "pending",
          invalidApprove: true,
          level: "incomplete",
          label: "必查项未完成（缺：" + missingReq.join("、") + "），不能设为审核通过",
          html: '<span class="comp-tag comp-red" style="margin:0">⚠️ 必查项未勾选（缺：'+esc(missingReq.join("、"))+'）— 完成必查前不可设为「审核通过」！</span>'
        };
      }
      return {
        n: n, regOk: true, sancOk: true, complete: n >= 5,
        decision: "approved",
        level: "approved",
        label: "🟢 审核通过（核查进度 " + n + "/6 项，含主体与制裁必查）",
        html: '<span class="share-best">🟢 风控结论：审核通过（核查完成度 '+n+'/6 项，含主体与制裁必查）— 准予推进正式报价与签约</span>'
      };
    }

    // 4. Default "pending": NEVER auto-grant green pass even if 6/6 checkboxes are ticked! (BUG-14 Fix)
    if(missingReq.length){
      return {
        n: n, regOk: regOk, sancOk: sancOk, complete: false,
        decision: "pending",
        level: "incomplete",
        label: "⚪ 待风控审核（核查进度 " + n + "/6 项，缺必查：" + missingReq.join("、") + "）",
        html: '<span class="comp-tag comp-org" style="margin:0">⚪ 核查进度 '+n+'/6 项（缺必查：'+esc(missingReq.join("、"))+'）｜ 风控结论：待审核</span>'
      };
    }
    return {
      n: n, regOk: true, sancOk: true, complete: n >= 5,
      decision: "pending",
      level: "pending",
      label: "⚪ 待风控审核（已完成 " + n + "/6 项核查，尚未下达审核结论）",
      html: '<span class="badge b-Medium">⚪ 核查完成度 '+n+'/6 项（含必查）｜ 请在上方选择【风控审核结论】（不能仅凭勾选数自动放行）</span>'
    };
  }

  function updateVerdict(){
    var v = evaluateDdVerdict();
    var badge = document.getElementById("ddScoreBadge");
    if(badge) badge.innerHTML = v.html;
    return v.n;
  }

  function onDdIdentityChanged(){
    var k = getDdTargetKey();
    if(k !== ddLastTargetKey){
      resetDdState(true);
    }
    renderPortals();
  }
  ["ddCompany","ddDomain","ddEmail","ddCountry"].forEach(function(id){
    var el = document.getElementById(id);
    if(el){ el.addEventListener("input", onDdIdentityChanged); el.addEventListener("change", onDdIdentityChanged); }
  });
  ["ddDecision","ddReviewer","ddEvidence"].forEach(function(id){
    var el = document.getElementById(id);
    if(el){ el.addEventListener("change", updateVerdict); el.addEventListener("input", updateVerdict); }
  });
  var btnDdSmart = document.getElementById("btnDdSmartPaste");
  var inpDdSmart = document.getElementById("ddSmartPasteInp");
  function applyDdSmartPaste(){
    if(!inpDdSmart || !window.FG_CORE || typeof window.FG_CORE.parseSmartBusinessCard !== "function") return;
    var raw = (inpDdSmart.value || "").trim();
    if(!raw){ showToast("请先粘贴客户邮件落款、名片或 WhatsApp 文本"); inpDdSmart.focus(); return; }
    var p = window.FG_CORE.parseSmartBusinessCard(raw);
    if(!p.company && !p.email && !p.website && !p.phone && !p.contact){
      showToast("未识别出有效的公司、邮箱或网址，请补充粘贴完整落款");
      return;
    }
    /* P1-1: 先清空所有可被拆解字段，杜绝上一位客户资料串入新客户 */
    cancelPendingDd();
    document.getElementById("ddCompany").value = p.company || "";
    document.getElementById("ddDomain").value = p.website || "";
    document.getElementById("ddEmail").value = p.email || "";
    var decEl = document.getElementById("ddDecision"); if(decEl) decEl.value = "pending";
    var evEl = document.getElementById("ddEvidence"); if(evEl) evEl.value = "";
    document.querySelectorAll("#ddVerdictChecks input").forEach(function(cb){ cb.checked = false; });
    if(p.country){
      selectDdCountry(p.country);
    } else {
      ddSel.querySelectorAll("option[data-unlisted='1']").forEach(function(o){ o.remove(); });
      ddSel.value = "Vietnam";
    }
    resetDdState(false);
    renderPortals();
    document.getElementById("ddAutoResult").textContent = "已清空旧记录并智能拆解填入新客户主体信息（可点击「开始自动体检」一键核验域名与邮局）。";
    if(typeof window.setActiveClientContext === "function"){
      var newLabel = p.company || p.website || p.contact || p.email || p.phone || "";
      if(newLabel){
        window.setActiveClientContext({
          company: newLabel,
          country: p.country || ddSel.value || "Vietnam",
          contact: p.contact || "",
          email: p.email || "",
          phone: p.phone || "",
          website: p.website || ""
        });
      } else {
        window.setActiveClientContext(null);
      }
    }
    inpDdSmart.value = "";
    showToast("⚡ 已拆解填入：「" + (p.company || p.website || p.contact || p.email || p.phone) + "」" + (p.country ? ("（识别目的国：" + (CN[p.country]||p.country) + "）") : ""));
  }
  if(btnDdSmart) btnDdSmart.addEventListener("click", applyDdSmartPaste);
  if(inpDdSmart) inpDdSmart.addEventListener("keydown", function(ev){
    if(ev.key === "Enter"){ ev.preventDefault(); applyDdSmartPaste(); }
  });

  document.getElementById("btnRunDd").addEventListener("click", runAutoDd);
  document.getElementById("btnDdDemo").addEventListener("click", function(){
    document.getElementById("ddCompany").value = "Siemens Energy";
    document.getElementById("ddDomain").value = "siemens-energy.com";
    document.getElementById("ddEmail").value = "procurement@siemens-energy.com";
    selectDdCountry("Germany");
    resetDdState(false);
    renderPortals(); runAutoDd();
  });
  document.getElementById("btnDdClear").addEventListener("click", function(){
    cancelPendingDd();
    document.getElementById("ddCompany").value = "";
    document.getElementById("ddDomain").value = "";
    document.getElementById("ddEmail").value = "";
    var decEl = document.getElementById("ddDecision"); if(decEl) decEl.value = "pending";
    var evEl = document.getElementById("ddEvidence"); if(evEl) evEl.value = "";
    ddSel.querySelectorAll("option[data-unlisted='1']").forEach(function(o){ o.remove(); });
    ddSel.value = "Vietnam";
    var sb = document.getElementById("ddStaleNote"); if(sb) sb.hidden = true;
    document.getElementById("ddAutoResult").textContent = "已清空，请填写新的客户信息后点击「开始自动体检」。";
    document.querySelectorAll("#ddVerdictChecks input").forEach(function(cb){ cb.checked = false; });
    ddHasRunAuto = false;
    ddLastTargetKey = getDdTargetKey();
    updateVerdict(); renderPortals();
  });
  document.getElementById("ddVerdictChecks").addEventListener("change", updateVerdict);

  function buildDdRecord(){
    var comp = document.getElementById("ddCompany").value.trim() || "未命名客户";
    var dom = cleanDomain(document.getElementById("ddDomain").value) || "未填官网";
    var em = (document.getElementById("ddEmail").value || "").trim().toLowerCase();
    var reviewer = ((document.getElementById("ddReviewer")||{}).value || defaultOwner || "").trim();
    var evidence = ((document.getElementById("ddEvidence")||{}).value || "").trim();
    var c = ddSel.value || "待确认";
    var v = evaluateDdVerdict();
    var ts = localDateTimeStr();
    var summary = "[背景核查 " + ts + "] " + comp + " (" + dom + ")｜" + (CN[c]||c)
      + "｜" + v.label
      + (reviewer ? ("｜核查人：" + reviewer) : "")
      + (evidence ? ("｜证据：" + evidence) : "");
    return {
      checkedAt: ts,
      company: comp,
      country: c,
      domain: dom === "未填官网" ? "" : dom,
      email: em,
      score: v.n,
      total: 6,
      regChecked: v.regOk,
      sancChecked: v.sancOk,
      decision: v.decision,
      invalidApprove: !!v.invalidApprove,
      reviewer: reviewer,
      evidence: evidence,
      level: v.level,
      label: v.label,
      summary: summary
    };
  }
  function buildDdSummary(){
    return buildDdRecord().summary;
  }
  document.getElementById("btnDdSaveCrm").addEventListener("click", function(){
    var rec = buildDdRecord();
    if(rec.invalidApprove){
      showToast("保存拦截：请先勾选「工商注册存续」与「无制裁黑名单」两项必查后再设为审核通过！");
      return;
    }
    if(rec.decision === "approved" && !rec.reviewer){
      showToast("设为「审核通过」时请填写核查/审核人姓名！");
      var rInp = document.getElementById("ddReviewer");
      if(rInp) rInp.focus();
      return;
    }
    var c = ddSel.value || "待确认";
    var comp = document.getElementById("ddCompany").value.trim() || ((CN[c]||c) + " 待核验客户");
    var dom = cleanDomain(document.getElementById("ddDomain").value);
    var em = document.getElementById("ddEmail").value.trim();

    // D09/S01: If jumped from a Cloud Company Pool record while logged in, sync compliance_status directly to Cloud D1!
    if(window._activeCloudDdCompany && window.FG_CLOUD && window.FG_CLOUD.getState().loggedIn){
      var targetCloud = window._activeCloudDdCompany;
      var mappedStatus = ["approved","review","blocked"].indexOf(rec.decision) >= 0 ? rec.decision : "unchecked";
      window.FG_CLOUD.getCompany(targetCloud.id).then(function(gr){
        if(!gr.ok || !gr.data || !gr.data.company){
          showToast("❌ 云端同步背景核查失败：" + ((gr.data && gr.data.error) || "企业不存在"));
          return;
        }
        var prevNote = String(gr.data.company.note || "").trim();
        var mergedNote = prevNote && prevNote.indexOf(rec.summary) === -1 ? (prevNote + "\n" + rec.summary) : (prevNote || rec.summary);
        return window.FG_CLOUD.updateCompany(targetCloud.id, {
          expected_version: gr.data.company.version,
          compliance_status: mappedStatus,
          dd_json: rec,
          note: mergedNote
        }).then(function(ur){
          if(!ur.ok){
            showToast("❌ 保存背景核查结论失败：" + ((ur.data && ur.data.error) || "请刷新重试"));
            return;
          }
          var statusCnMap = { approved: "审核通过", review: "存疑待审", blocked: "禁止交易", unchecked: "待审核" };
          showToast("☁️ 已将背景核查结论（「" + (statusCnMap[mappedStatus] || mappedStatus) + "」）同步至团队客户库「" + gr.data.company.canonical_name + "」（全团队生效）");
          if(window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.fetchCloudCompaniesForBinding === "function"){
            window.FG_CLOUD_UI.fetchCloudCompaniesForBinding(true);
          }
          if(window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.loadCloudActiveTab === "function"){
            window.FG_CLOUD_UI.loadCloudActiveTab();
          }
        });
      });
      return;
    }

    var stageByDec = rec.decision === "blocked" ? "暂缓/淘汰" : (rec.decision === "review" ? "核查复核中" : "重点跟进");
    if(typeof window.addCustomerToCrm === "function"){
      var savedLead = window.addCustomerToCrm({
        company: comp,
        country: c,
        email: em,
        website: dom ? ("https://" + dom) : "",
        stage: stageByDec,
        source: "背景核查",
        note: rec.summary,
        ddRecord: rec
      });
      if(savedLead){
        appendTimelineEntry(savedLead, {
          channel: "背景核查",
          owner: rec.reviewer || defaultOwner || "",
          result: rec.summary
        });
        saveLeadsLocal();
        if(typeof window.setActiveClientContext === "function") window.setActiveClientContext(savedLead);
      }
      if(typeof window.refreshQuoteClientSelect === "function") window.refreshQuoteClientSelect();
      if(typeof window.refreshQuoteDdGate === "function") window.refreshQuoteDdGate();
    }
  });
  document.getElementById("btnDdCopyReport").addEventListener("click", function(){
    var txt = buildDdSummary();
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function(){ showToast("已复制背景核查摘要"); });
    else { var ta=document.createElement("textarea"); ta.value=txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta); showToast("已复制背景核查摘要"); }
  });

  window.loadIntoDd = function(country, company, domain, email, cloudComp){
    var isCloudOrigin = Boolean(cloudComp && cloudComp.id);
    window._activeCloudDdCompany = cloudComp || null;
    navigateTo("duediligence");
    selectDdCountry(country);
    var cEl = document.getElementById("ddCompany"); if(cEl) cEl.value = company || "";
    var dEl = document.getElementById("ddDomain"); if(dEl) dEl.value = domain || "";
    var eEl = document.getElementById("ddEmail"); if(eEl) eEl.value = email || "";
    [cEl, dEl, eEl].forEach(function(el){
      if(!el) return;
      if(isCloudOrigin) el.dataset.fgCloudSource = "1";
      else delete el.dataset.fgCloudSource;
    });
    resetDdState(false);
    document.getElementById("ddAutoResult").textContent = "已载入新客户信息（已重置旧核查项与结论），请点击「开始自动体检」并逐项核查。";
    var sb = document.getElementById("ddStaleNote"); if(sb) sb.hidden = true;
    renderPortals();
    if(company && String(company).trim() && typeof window.setActiveClientContext === "function"){
      var prevCtx = window._activeClientCtx;
      var sameComp = prevCtx && prevCtx.company && prevCtx.company.toLowerCase() === String(company).trim().toLowerCase();
      window.setActiveClientContext({
        id: isCloudOrigin ? ("cloud:" + cloudComp.id) : (sameComp ? (prevCtx.id || "") : ""),
        isCloud: isCloudOrigin,
        company: String(company).trim(),
        country: ddSel.value || country || "Vietnam",
        contact: sameComp ? (prevCtx.contact || "") : "",
        email: email || (sameComp ? prevCtx.email : "") || "",
        website: domain || (sameComp ? prevCtx.website : "") || "",
        product: sameComp ? (prevCtx.product || "") : ""
      });
    }
    showToast("已载入查公司背景：" + (company || CN[country] || country || "客户核验"));
  };
  window._resetCloudDdForm = function(){
    var cEl = document.getElementById("ddCompany");
    var dEl = document.getElementById("ddDomain");
    var eEl = document.getElementById("ddEmail");
    var hadCloud = Boolean(window._activeCloudDdCompany || [cEl, dEl, eEl].some(function(el){ return el && el.dataset.fgCloudSource === "1"; }));
    window._activeCloudDdCompany = null;
    if(!hadCloud) return;
    [cEl, dEl, eEl].forEach(function(el){
      if(el){ el.value = ""; delete el.dataset.fgCloudSource; }
    });
    resetDdState(false);
    var ar = document.getElementById("ddAutoResult");
    if(ar) ar.textContent = "已清除带入的客户背景信息。";
    var sb = document.getElementById("ddStaleNote");
    if(sb) sb.hidden = true;
  };

  renderPortals();
  updateVerdict();
})();

/* ===== Tab 6: Opportunity Radars & Commission-Only Overseas Partner Workbench ===== */
(function(){
  function cpTxt(txt, lbl){
    if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function(){ showToast("已复制"+lbl); });
    else { var ta=document.createElement("textarea"); ta.value=txt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta); showToast("已复制"+lbl); }
  }
  function repSig(){
    return (typeof window.getRepSignature === "function") ? window.getRepSignature() : "FriesGo Global Export Team";
  }

  /* Populate 3 country selects (rdCountry, rjCountry, raCountry) */
  var rdSel = document.getElementById("rdCountry"), rjSel = document.getElementById("rjCountry"), raSel = document.getElementById("raCountry");
  [rdSel, rjSel, raSel].forEach(function(sel){
    window.FG_GEO.populateCountrySelect(sel, "Vietnam");
    window.FG_GEO.attachQuickFilter(sel);
  });

  /* Local Job Boards per Country */
  var JOB_BOARDS = {
    "Vietnam": {name:"VietnamWorks", dom:"vietnamworks.com", url:"https://www.vietnamworks.com/"},
    "Indonesia": {name:"JobStreet 印尼", dom:"id.jobstreet.com", url:"https://id.jobstreet.com/"},
    "Malaysia": {name:"JobStreet 马来", dom:"my.jobstreet.com", url:"https://my.jobstreet.com/"},
    "Philippines": {name:"JobStreet 菲律宾", dom:"ph.jobstreet.com", url:"https://ph.jobstreet.com/"},
    "Singapore": {name:"JobStreet 新加坡", dom:"sg.jobstreet.com", url:"https://sg.jobstreet.com/"},
    "Thailand": {name:"JobsDB 泰国", dom:"th.jobsdb.com", url:"https://th.jobsdb.com/"},
    "Saudi Arabia": {name:"Bayt 中东招聘", dom:"bayt.com", url:"https://www.bayt.com/en/saudi-arabia/jobs/"},
    "United Arab Emirates": {name:"Bayt / Naukrigulf", dom:"bayt.com", url:"https://www.bayt.com/en/uae/jobs/"},
    "Mexico": {name:"OCCMundial 墨西哥", dom:"occ.com.mx", url:"https://www.occ.com.mx/"},
    "Brazil": {name:"InfoJobs 巴西", dom:"infojobs.com.br", url:"https://www.infojobs.com.br/"},
    "Chile": {name:"Trabajando 智利", dom:"trabajando.cl", url:"https://www.trabajando.cl/"},
    "Nigeria": {name:"Jobberman 尼日利亚", dom:"jobberman.com", url:"https://www.jobberman.com/"},
    "South Africa": {name:"Careers24 南非", dom:"careers24.com", url:"https://www.careers24.com/"},
    "India": {name:"Naukri 印度", dom:"naukri.com", url:"https://www.naukri.com/"},
    "Germany": {name:"StepStone 德国", dom:"stepstone.de", url:"https://www.stepstone.de/"},
    "Turkey (Türkiye)": {name:"Kariyer 土耳其", dom:"kariyer.net", url:"https://www.kariyer.net/"},
    "Peru": {name:"Computrabajo 秘鲁", dom:"pe.computrabajo.com", url:"https://pe.computrabajo.com/"},
    "Colombia": {name:"Computrabajo 哥伦比亚", dom:"co.computrabajo.com", url:"https://co.computrabajo.com/"},
    "Kenya": {name:"BrighterMonday 肯尼亚", dom:"brightermonday.co.ke", url:"https://www.brightermonday.co.ke/"},
    "Egypt": {name:"Wuzzuf 埃及", dom:"wuzzuf.net", url:"https://wuzzuf.net/"}
  };

  /* 1. Bank Loan / EIA / CAPEX / Chinese EPC Radar */
  var SECTORS = {
    steel: {kw:'"steel structure" OR "factory" OR "warehouse" OR "industrial park" OR "plant"', cn:'钢结构、预制厂房与工业配套', prodEn:'prefabricated steel structures, structural fasteners & factory MEP supplies'},
    power: {kw:'"power plant" OR "solar" OR "substation" OR "grid" OR "renewable energy"', cn:'电力电缆、变压器与开关柜', prodEn:'power cables, distribution transformers, switchgear & backup generators'},
    mining: {kw:'"mining" OR "smelter" OR "nickel" OR "copper" OR "mineral processing"', cn:'矿用渣浆泵、高压阀门与耐磨管件', prodEn:'heavy-duty mining slurry pumps, high-pressure valves & wear-resistant piping'},
    water: {kw:'"water treatment" OR "desalination" OR "pipeline" OR "sewage"', cn:'市政供水阀门、离心水泵与管件', prodEn:'waterworks valves, centrifugal pumps, pipe fittings & control panels'},
    agri: {kw:'"agribusiness" OR "food processing" OR "cold storage" OR "irrigation"', cn:'农业机械、灌溉水泵与钢构冷库', prodEn:'agricultural machinery, irrigation pumps, cold-storage steel structures & generators'},
    infra: {kw:'"port" OR "infrastructure" OR "logistics hub" OR "industrial zone"', cn:'综合基建钢构、泵阀电缆与五金', prodEn:'steel structures, industrial valves/pumps, cables & construction hardware'}
  };
  function updateMoneyRadar(){
    var c = rdSel.value, cClean = window.FG_GEO.cleanCountryForPitch(c), cn = CN[c]||c, s = SECTORS[document.getElementById("rdSector").value] || SECTORS.steel;
    var bank = document.getElementById("rdBankName").value.trim() || "IFC / ADB / development bank";
    var qLoan = encodeURIComponent('("secured loan" OR "project financing" OR "credit facility" OR "loan approved" OR "IFC" OR "ADB") "'+cClean+'" ('+s.kw+') ("million" OR "billion")');
    var qEia = encodeURIComponent('("breaks ground" OR "new factory" OR "environmental impact assessment" OR "EIA" OR "building permit") "'+cClean+'" ('+s.kw+')');
    var qCapex = encodeURIComponent('("CAPEX" OR "capital expenditure" OR "capacity expansion" OR "plant expansion") "'+cClean+'" ('+s.kw+')');
    var qCnEpc = encodeURIComponent('("中标" OR "签约" OR "建厂" OR "开工" OR "EPC") "'+cn+'" ("钢结构" OR "厂房" OR "电站" OR "工业园" OR "矿山" OR "水务")');
    var qShort = encodeURIComponent('("lead time" OR "price increase" OR "supply shortage" OR "plant closure") ('+s.kw+')');
    var btns = [
      {l:"💸 搜近 30 天大额银行放款/融资", u:"https://www.google.com/search?q="+qLoan+"&tbs=qdr:m", p:true},
      {l:"🏗️ 搜近 90 天环评(EIA)/新建厂房", u:"https://www.google.com/search?q="+qEia+"&tbs=qdr:m3", p:true},
      {l:"🇨🇳 搜中资央国企/民企当地中标顺风车", u:"https://www.google.com/search?q="+qCnEpc+"&tbs=qdr:m3", p:true},
      {l:"📈 搜上市公司 CAPEX 扩产公告", u:"https://www.google.com/search?q="+qCapex+"&tbs=qdr:y", p:false},
      {l:"🚨 搜竞品涨价/交期拉长捡漏机会", u:"https://www.google.com/search?q="+qShort+"&tbs=qdr:m3", p:false}
    ];
    document.getElementById("rdQueryBtns").innerHTML = btns.map(function(b){
      return '<a class="pill '+(b.p?'primary':'')+'" target="_blank" rel="noopener" href="'+b.u+'">'+b.l+'</a>';
    }).join("");
    document.getElementById("rdPitchOut").textContent =
      "Subject: Compliant " + s.prodEn + " supply for your newly financed project in " + cClean + " | FriesGo Global\n\n"
      + "Dear Project / Procurement Director,\n\n"
      + "Congratulations on your recent project financing supported by " + bank + " in " + cClean + ".\n\n"
      + "We work closely with project owners and EPC contractors on DFI-backed expansions, supplying full-category industrial packages (" + s.prodEn + ") directly from audited Chinese factories.\n\n"
      + "• Full ISO / CE / energy-efficiency & material traceability docs to support lender ESG/compliance audits\n"
      + "• One-stop multi-category consolidation into full containers to simplify your EPC site scheduling\n"
      + "• Third-party SGS / BV pre-shipment inspection & fast FOB/CIF quotation within 24 hours\n\n"
      + "Could we be added to your vendor shortlist or share a reference package for your upcoming BOQ?\n\n"
      + "Best regards,\n" + repSig();
  }
  ["rdCountry","rdSector","rdBankName"].forEach(function(id){
    var el = document.getElementById(id);
    if(el){ el.addEventListener("change", updateMoneyRadar); el.addEventListener("input", updateMoneyRadar); }
  });
  document.getElementById("btnCopyRdPitch").addEventListener("click", function(){ cpTxt(document.getElementById("rdPitchOut").textContent, "融资触发开发信"); });
  updateMoneyRadar();

  /* 2. Job-Posting Reverse-Engineering Intent Radar */
  var JOB_SIGNALS = {
    steel: {kw:'("steel structure engineer" OR "warehouse construction" OR "civil site engineer" OR "plant construction manager")', note:"正在建新厂房/新物流仓 → 立刻切入推钢结构、彩钢板、紧固件与厂房电缆"},
    import: {kw:'("import purchasing" OR "China sourcing" OR "import specialist" OR "customs clearance")', note:"准备绕过本地贸易商直接从中国进口 → 立刻给工厂直供价 + 拼柜清单"},
    plant: {kw:'("commissioning engineer" OR "plant maintenance manager" OR "utilities engineer" OR "factory manager")', note:"新产线快装机投产或大规模扩产 → 推空压机、水泵、阀门、管道法兰与五金工具"},
    epc: {kw:'("solar EPC" OR "substation engineer" OR "mining piping" OR "desalination project manager")', note:"刚拿到大工程订单正整理采购清单(BOQ) → 推对应场景成套打包方案"},
    tech: {kw:'("hydraulic technician" OR "pump technician" OR "generator technician" OR "agricultural machinery mechanic")', note:"当地该设备保有量暴增进入维修替换期 → 推替换整机、易损件与维修工具"}
  };
  function updateJobRadar(){
    var c = rjSel.value, cClean = window.FG_GEO.cleanCountryForPitch(c), sig = JOB_SIGNALS[document.getElementById("rjSignal").value] || JOB_SIGNALS.steel;
    var jb = JOB_BOARDS[c];
    var qLi = encodeURIComponent('site:linkedin.com/jobs '+sig.kw+' "'+cClean+'"');
    var qInd = encodeURIComponent('site:indeed.com '+sig.kw+' "'+cClean+'"');
    var btns = [
      {l:"👔 扫 LinkedIn 近 30 天高意图招聘企业", u:"https://www.google.com/search?q="+qLi+"&tbs=qdr:m", p:true}
    ];
    if(jb){
      var qLoc = encodeURIComponent('site:'+jb.dom+' '+sig.kw);
      btns.push({l:"🎯 扫 "+jb.name+" 近 30 天发帖企业", u:"https://www.google.com/search?q="+qLoc+"&tbs=qdr:m", p:true});
      btns.push({l:"🌐 直达 "+jb.name+" 官网", u:jb.url, p:false});
    } else {
      btns.push({l:"🌐 扫 Indeed 近 30 天招聘企业", u:"https://www.google.com/search?q="+qInd+"&tbs=qdr:m", p:true});
    }
    var qGen = encodeURIComponent(sig.kw+' "'+cClean+'" ("apply now" OR "job description" OR "hiring")');
    btns.push({l:"🔍 全网扫该国招聘启事（近 30 天）", u:"https://www.google.com/search?q="+qGen+"&tbs=qdr:m", p:false});
    document.getElementById("rjBtns").innerHTML = btns.map(function(b){
      return '<a class="pill '+(b.p?'primary':'')+'" target="_blank" rel="noopener" href="'+b.u+'">'+b.l+'</a>';
    }).join("");
    document.getElementById("rjHint").textContent = "💡 信号解读：" + sig.note + "。查到正在招人的公司名后，直接复制去「客户管理 → 查公司背景」查官网和采购负责人！";
  }
  rjSel.addEventListener("change", updateJobRadar);
  document.getElementById("rjSignal").addEventListener("change", updateJobRadar);
  updateJobRadar();

  /* 3. Global Sudden-Demand & Pre-Stocking Calendar Workbench + 6-Mode Scenario Pitch */
  function updateWeatherPitch(){
    var regRaw = document.getElementById("wtRegion").value.trim() || "your region";
    var reg = (/^global$/i.test(regRaw)) ? "your region" : ((/\(/.test(regRaw) || /^(Hong Kong SAR|Kyrgyz Republic|Congo Republic|Macao)$/.test(regRaw)) ? window.FG_GEO.cleanCountryForPitch(regRaw) : regRaw);
    var lang = document.getElementById("wtLang").value;
    var mode = document.getElementById("wtMode").value;
    var sig = repSig();
    var map = {
      en: {
        pre: "Subject: Wind-resistant steel structures & storm-season readiness stock for " + reg + " | FriesGo Global\n\nDear Operations / Engineering Team,\n\nWith the upcoming storm / heavy-rain season approaching " + reg + ", industrial parks and warehouses often reinforce roofing, steel frames, drainage and backup power ahead of peak weather.\n\nFriesGo Global keeps ready-to-ship inventory in China for fast dispatch (7–15 days):\n• High-wind-load steel structures, corrugated steel roofing sheets & high-strength fasteners\n• Heavy-duty drainage / dewatering pumps & industrial valves\n• Emergency diesel generator sets, waterproof power cables & distribution boxes\n\nWould you like our quick-dispatch stock sheet & wind-load spec summary so your team has a reliable backup supplier ready?\n\nBest regards,\n" + sig,
        post: "Subject: Fast-track recovery supply (7–15 days): Steel structures, drainage pumps & generators for " + reg + "\n\nDear Facility / Project Manager,\n\nWe hope your team and facilities in " + reg + " are safe following the recent severe weather.\n\nTo support fast warehouse/factory repairs and minimize downtime, FriesGo Global has allocated fast-track export stock ready for 7–15 day shipment from China:\n• Replacement steel structure frames, purlins, metal roofing panels & structural bolts\n• High-flow dewatering pumps, industrial valves & pipe fittings\n• Backup diesel generators & emergency power cables\n\nIf you or your contracting partners need urgent FOB/CIF pricing or consolidated emergency container shipping, send us your rough BOQ and we will quote within 12 hours.\n\nBest regards,\n" + sig,
        quake: "Subject: Fast-track seismic rebuild supply: Prefab steel structures, seismic anchors & water-pipe repair kits for " + reg + "\n\nDear Reconstruction / Procurement Team,\n\nWe hope your team and partners in " + reg + " are safe following the recent earthquake.\n\nTo support rapid warehouse, shelter and municipal infrastructure restoration, FriesGo Global has reserved priority export capacity from China (7–15 days dispatch):\n• Quick-erect prefabricated steel structures, C/Z purlins, sandwich panels & Grade 8.8/10.9 seismic anchor bolts\n• Ductile-iron / HDPE water-supply pipe repair couplings, gate/check valves & booster pumps\n• Portable diesel generators, lighting towers, armoured cables & compact construction machinery\n\nIf your contracting or distribution team needs urgent consolidated container quotes (FOB/CIF), share your rough BOQ and we will reply within 12 hours.\n\nBest regards,\n" + sig,
        drought: "Subject: Fast-dispatch irrigation pumps, deep-well solar/diesel pumps & water storage tanks for " + reg + " | FriesGo Global\n\nDear Operations / Procurement Team,\n\nWith ongoing dry conditions and water-supply pressure across " + reg + ", farms, municipalities and water-engineering contractors are accelerating borehole pumping and water-transfer upgrades.\n\nFriesGo Global supplies ready-to-ship drought-resilience packages directly from China (7–15 days dispatch):\n• High-head deep-well submersible pumps, solar-powered & diesel irrigation pump sets\n• HDPE / ductile-iron water-transfer pipes, gate/check/air-release valves & fittings\n• Modular galvanized bolted steel water-storage tanks & backup generator sets\n\nShare your required flow rate (m³/h), head (m), or BOQ and we will send a tailored FOB/CIF quotation within 12 hours.\n\nBest regards,\n" + sig,
        power: "Subject: Backup power & grid-resilience supply: Cables, switchgear, transformers & solar/diesel gensets for " + reg + "\n\nDear Engineering / Procurement Manager,\n\nWith ongoing grid instability and load-shedding pressure in " + reg + ", industrial plants, commercial parks and electrical distributors are rapidly stocking backup power and grid-upgrade gear.\n\nFriesGo Global supplies factory-direct power & electrical packages from China with reliable lead times:\n• Armoured XLPE power cables, control cables, LV/MV switchgear, ATS panels & voltage stabilizers\n• Industrial diesel generator sets (30–1000 kVA), solar PV mounting steel structures & hybrid inverter/storage systems\n• Distribution transformers, circuit breakers & industrial electrical hardware\n\nSend us your kVA/voltage spec or distributor stock list and we will provide a competitive FOB/CIF quotation within 12 hours.\n\nBest regards,\n" + sig,
        budget: "Subject: Advance stock & production slot booking (60–90 days ahead) for " + reg + " | FriesGo Global\n\nDear Procurement / Supply Chain Manager,\n\nAhead of the upcoming peak construction / fiscal-budget procurement window in " + reg + ", many importers and EPC contractors are locking China production slots and ocean-freight schedules 2–3 months in advance to avoid peak-season price hikes and port congestion.\n\nFriesGo Global offers factory-direct consolidated supply across:\n• Prefab steel structures, galvanized coils/sheets, structural bolts & industrial hardware\n• Industrial valves, water/slurry pumps, pipes & flanges\n• Power cables, transformers, switchgear, backup generators & engineering/agricultural machinery\n\nIf you are planning Q-ahead replenishment or tender BOQ pricing, share your target delivery month and product list—we will send a landed-cost benchmark and production schedule within 24 hours.\n\nBest regards,\n" + sig
      },
      vi: {
        pre: "Chủ đề: Giải pháp kết cấu thép chịu gió bão & thiết bị dự phòng mùa mưa bão tại " + reg + " | FriesGo Global\n\nKính gửi Anh/Chị,\n\nTrước mùa mưa bão sắp tới tại " + reg + ", nhiều nhà xưởng và kho bãi đang gia cố mái tôn, khung thép và chuẩn bị hệ thống thoát nước/điện dự phòng.\n\nFriesGo Global luôn có sẵn hàng xuất nhanh (7–15 ngày từ Trung Quốc, có C/O Form E giảm thuế):\n• Kết cấu thép chịu gió cao, tôn lợp, xà gồ & bu-lông cường độ cao\n• Máy bơm thoát nước lưu lượng lớn & van công nghiệp\n• Máy phát điện dự phòng & cáp điện chống nước\n\nEm gửi Anh/Chị danh mục hàng sẵn kho và báo giá tham khảo nhé?\n\nTrân trọng,\n" + sig,
        post: "Chủ đề: Cung ứng nhanh (7–15 ngày) kết cấu thép, bơm thoát nước & máy phát khắc phục sau bão tại " + reg + "\n\nKính gửi Anh/Chị,\n\nMong rằng đội ngũ và nhà xưởng của Quý công ty tại " + reg + " đều an toàn sau đợt bão vừa qua.\n\nĐể hỗ trợ sửa chữa nhà xưởng và khôi phục sản xuất nhanh nhất, FriesGo Global ưu tiên nguồn hàng sẵn kho xuất nhanh 7–15 ngày (kèm C/O Form E):\n• Khung kết cấu thép, tôn mái, xà gồ & bu-lông thay thế\n• Máy bơm thoát nước công suất lớn, van & phụ kiện đường ống\n• Máy phát điện diesel & cáp điện khẩn cấp\n\nQuý công ty chỉ cần gửi danh mục khối lượng (BOQ), chúng tôi báo giá FOB/CIF trong vòng 12 giờ.\n\nTrân trọng,\n" + sig,
        drought: "Chủ đề: Cung ứng nhanh bơm giếng sâu, bơm tưới tiêu năng lượng mặt trời/diesel & bồn chứa nước tại " + reg + " | FriesGo Global\n\nKính gửi Anh/Chị,\n\nTrước tình hình hạn hán và nhu cầu cấp nước tăng cao tại " + reg + ", FriesGo Global có sẵn hàng xuất nhanh (7–15 ngày, kèm C/O Form E giảm thuế):\n• Bơm chìm giếng khoan cột áp cao, bộ bơm tưới diesel & năng lượng mặt trời\n• Van công nghiệp (van cổng, van một chiều, van xả khí) & ống dẫn nước chịu áp\n• Bồn chứa nước thép mạ kẽm lắp ghép & máy phát điện dự phòng\n\nAnh/Chị chỉ cần gửi lưu lượng (m³/h) và cột áp cần dùng, bên em báo giá FOB/CIF trong 12 giờ.\n\nTrân trọng,\n" + sig,
        power: "Chủ đề: Giải pháp cáp điện, tủ phân phối & máy phát điện dự phòng mùa cao điểm điện tại " + reg + " | FriesGo Global\n\nKính gửi Anh/Chị,\n\nTrước áp lực phụ tải điện tăng cao tại " + reg + ", nhiều nhà máy và nhà phân phối thiết bị điện đang bổ sung hàng dự phòng sớm (kèm C/O Form E giảm thuế):\n• Cáp điện XLPE bọc giáp, tủ điện hạ thế/ATS & thiết bị ổn áp\n• Máy phát điện diesel công nghiệp & khung giàn thép điện mặt trời\n• Máy biến áp phân phối & phụ kiện đóng cắt\n\nAnh/Chị gửi công suất (kVA) hoặc danh mục cần nhập, bên em báo giá FOB/CIF trong 12 giờ.\n\nTrân trọng,\n" + sig,
        budget: "Chủ đề: Đặt lịch sản xuất & chốt giá sớm (trước 60–90 ngày) cho mùa cao điểm tại " + reg + " | FriesGo Global\n\nKính gửi Anh/Chị,\n\nĐể tránh biến động giá thép và kẹt tàu trước mùa thi công cao điểm tại " + reg + ", FriesGo Global hỗ trợ chốt lịch nhà máy sớm (kèm C/O Form E) cho kết cấu thép, van bơm công nghiệp, cáp điện và máy móc.\n\nAnh/Chị chia sẻ tháng nhận hàng dự kiến & danh mục (BOQ), bên em gửi báo giá FOB/CIF tối ưu trong 24 giờ.\n\nTrân trọng,\n" + sig
      },
      id: {
        pre: "Subjek: Stok cepat struktur baja tahan angin & peralatan siap musim hujan untuk " + reg + " | FriesGo Global\n\nYth. Tim Proyek / Pengadaan,\n\nMenjelang musim hujan & angin kencang di " + reg + ", kami menyediakan stok siap kirim cepat (7–15 hari, tersedia Form E):\n• Struktur baja, atap baja & baut kekuatan tinggi\n• Pompa drainase kapasitas besar & katup industri\n• Genset diesel darurat & kabel listrik\n\nBolehkah kami kirimkan daftar stok siap kirim & estimasi harga?\n\nHormat kami,\n" + sig,
        post: "Subjek: Pasokan cepat (7–15 hari) struktur baja, pompa & genset untuk pemulihan pabrik di " + reg + "\n\nYth. Tim Proyek / Pengadaan,\n\nSemoga tim dan fasilitas Anda di " + reg + " dalam keadaan aman. Untuk mendukung perbaikan cepat gudang/pabrik, FriesGo Global menyediakan jalur pengiriman cepat (7–15 hari + Form E) untuk struktur baja, atap logam, pompa drainase, genset dan kabel listrik.\n\nSilakan kirim BOQ Anda untuk penawaran FOB/CIF dalam 12 jam.\n\nHormat kami,\n" + sig,
        drought: "Subjek: Pasokan cepat pompa sumur dalam, pompa irigasi tenaga surya/diesel & tangki air untuk " + reg + " | FriesGo Global\n\nYth. Tim Proyek / Pengadaan,\n\nUntuk mendukung proyek irigasi dan ketahanan air selama musim kemarau di " + reg + ", FriesGo Global menyediakan pengiriman cepat (7–15 hari + Form E):\n• Pompa submersible sumur dalam head tinggi, pompa irigasi diesel & tenaga surya\n• Katup distribusi air (gate/check/air valve) & pipa/fitting industri\n• Tangki penyimpanan air baja galvanis modular & genset cadangan\n\nSilakan kirim kapasitas aliran (m³/jam), head (m), atau BOQ Anda untuk penawaran FOB/CIF dalam 12 jam.\n\nHormat kami,\n" + sig,
        quake: "Subjek: Pasokan cepat rekonstruksi gempa: struktur baja prefabrikasi, baut angkur & katup pipa air untuk " + reg + "\n\nYth. Tim Proyek / Pengadaan,\n\nSemoga tim Anda di " + reg + " dalam keadaan aman. Untuk mendukung pemulihan gudang dan infrastruktur, kami menyediakan pengiriman prioritas (7–15 hari + Form E) untuk struktur baja rakitan cepat, baut angkur tahan gempa, katup pipa air, pompa dan genset.\n\nSilakan kirim BOQ Anda untuk penawaran FOB/CIF dalam 12 jam.\n\nHormat kami,\n" + sig,
        budget: "Subjek: Pemesanan jadwal produksi & stok awal (60–90 hari sebelumnya) untuk " + reg + " | FriesGo Global\n\nYth. Tim Pengadaan,\n\nMenjelang musim proyek puncak di " + reg + ", kami membantu importir & kontraktor EPC mengamankan slot produksi pabrik China lebih awal (tersedia Form E) untuk struktur baja, pompa/katup, kabel listrik, dan mesin industri.\n\nBagikan bulan target pengiriman & daftar barang Anda untuk penawaran FOB/CIF dalam 24 jam.\n\nHormat kami,\n" + sig
      },
      es: {
        pre: "Asunto: Estructuras de acero resistentes a huracanes y equipos de respaldo para " + reg + " | FriesGo Global\n\nEstimado equipo de Proyectos / Compras,\n\nAnte la temporada de huracanes y lluvias en " + reg + ", disponemos de despacho rápido (7–15 días desde China) para:\n• Estructuras metálicas de alta resistencia al viento, láminas y tornillería estructural\n• Bombas de drenaje de alto caudal y válvulas industriales\n• Generadores diésel de emergencia y cables eléctricos\n\n¿Le enviamos nuestra lista de stock rápido y precios referenciales FOB/CIF?\n\nSaludos cordiales,\n" + sig,
        post: "Asunto: Suministro urgente (7–15 días): estructuras de acero, bombas y generadores para " + reg + "\n\nEstimado equipo,\n\nEsperamos que su equipo e instalaciones en " + reg + " se encuentren bien tras el reciente temporal. Para apoyar la reparación rápida de naves industriales, contamos con envío prioritario (7–15 días) de estructuras metálicas, cubiertas, bombas de achique, generadores y cableado.\n\nEnvíenos su lista de materiales (BOQ) y cotizamos FOB/CIF en 12 horas.\n\nSaludos cordiales,\n" + sig,
        quake: "Asunto: Suministro prioritario para reconstrucción sísmica: estructuras de acero, pernos y válvulas para " + reg + "\n\nEstimado equipo de Ingeniería / Compras,\n\nEsperamos que su equipo en " + reg + " esté a salvo. Disponemos de despacho prioritario (7–15 días desde China) para estructuras metálicas prefabricadas, pernos de anclaje sísmico, válvulas/tuberías de agua y generadores de respaldo.\n\nEnvíenos su BOQ para cotizar FOB/CIF en 12 horas.\n\nSaludos cordiales,\n" + sig,
        drought: "Asunto: Bombas de pozo profundo, riego solar/diésel y tanques de agua con despacho rápido para " + reg + " | FriesGo Global\n\nEstimado equipo de Compras / Proyectos,\n\nAnte la temporada seca y los proyectos de abastecimiento hídrico en " + reg + ", FriesGo Global ofrece despacho rápido desde China (7–15 días):\n• Bombas sumergibles de pozo profundo de alta carga y motobombas solares/diésel de riego\n• Válvulas hidráulicas (compuerta, retención, ventosa) y tuberías/conexiones de conducción\n• Tanques modulares de acero galvanizado para almacenamiento de agua y generadores\n\nCompártanos su caudal (m³/h), altura manométrica o BOQ y cotizamos FOB/CIF en 12 horas.\n\nSaludos cordiales,\n" + sig,
        power: "Asunto: Soluciones de respaldo eléctrico: cables, tableros, transformadores y generadores para " + reg + "\n\nEstimado equipo de Compras / Ingeniería,\n\nAnte la presión eléctrica y cortes de energía en " + reg + ", suministramos directo de fábrica en China: cables de potencia XLPE, tableros ATS/estabilizadores, transformadores y grupos electrógenos diésel/solares.\n\nCompártanos sus especificaciones (kVA/voltaje) o lista de stock y cotizamos FOB/CIF en 12 horas.\n\nSaludos cordiales,\n" + sig,
        budget: "Asunto: Reserva anticipada de producción y embarque (60–90 días) para " + reg + " | FriesGo Global\n\nEstimado equipo de Compras,\n\nDe cara a la próxima ventana presupuestaria y temporada alta en " + reg + ", apoyamos a importadores y contratistas EPC a asegurar cupo de fábrica y flete marítimo con anticipación en estructuras metálicas, bombas/válvulas, cables eléctricos y maquinaria.\n\nIndíquenos su mes objetivo de llegada y lista BOQ para enviar cotización FOB/CIF en 24 horas.\n\nSaludos cordiales,\n" + sig
      },
      pt: {
        pre: "Assunto: Estruturas metálicas reforçadas e bombas de drenagem para temporada de chuvas em " + reg + " | FriesGo Global\n\nPrezada equipe de Engenharia / Compras,\n\nPara reforço de galpões e prevenção contra temporais em " + reg + ", contamos com estoque para embarque rápido (7–15 dias da China):\n• Estruturas de aço de alta resistência ao vento, telhas metálicas e fixadores estruturais\n• Bombas de drenagem de alta vazão e válvulas industriais\n• Grupos geradores diesel de emergência e cabos elétricos\n\nPodemos enviar nossa lista de embarque rápido e referência FOB/CIF?\n\nAtenciosamente,\n" + sig,
        post: "Assunto: Fornecimento rápido (7–15 dias): estruturas metálicas, bombas e geradores para " + reg + "\n\nPrezada equipe,\n\nEsperamos que sua equipe e instalações em " + reg + " estejam seguras. Para acelerar reparos industriais e reduzir paradas, temos embarque prioritário (7–15 dias) de estruturas metálicas, coberturas, bombas de drenagem, válvulas, geradores e cabos.\n\nEnvie sua lista de materiais (BOQ) para cotação FOB/CIF em até 12 horas.\n\nAtenciosamente,\n" + sig,
        drought: "Assunto: Bombas de poço profundo, irrigação solar/diesel e reservatórios metálicos com envio rápido para " + reg + " | FriesGo Global\n\nPrezada equipe de Compras / Projetos,\n\nDiante do período seco e da expansão de projetos de irrigação e captação hídrica em " + reg + ", a FriesGo Global oferece despacho rápido da China (7–15 dias):\n• Bombas submersas de alta pressão para poço profundo e conjuntos de irrigação solar/diesel\n• Válvulas industriais (gaveta, retenção, ventosa) e conexões para adutoras\n• Reservatórios modulares em aço galvanizado e grupos geradores\n\nEnvie a vazão (m³/h), altura manométrica (mca) ou BOQ e respondemos com cotação FOB/CIF em 12 horas.\n\nAtenciosamente,\n" + sig,
        power: "Assunto: Cabos elétricos, quadros de distribuição e geradores de respaldo para " + reg + " | FriesGo Global\n\nPrezada equipe,\n\nOferecemos fornecimento direto de fábrica na China para cabos XLPE, painéis ATS/estabilizadores, transformadores e grupos geradores diesel/solares.\n\nEnvie sua especificação (kVA/tensão) ou lista de reposição para cotação FOB/CIF em 12 horas.\n\nAtenciosamente,\n" + sig,
        budget: "Assunto: Programação antecipada de fábrica e embarque (60–90 dias) para " + reg + " | FriesGo Global\n\nPrezada equipe de Compras,\n\nPara garantir prazo de produção e frete marítimo antes da alta temporada em " + reg + ", fornecemos direto da China estruturas metálicas, bombas/válvulas, cabos elétricos e máquinas industriais/agrícolas.\n\nInforme o mês desejado de chegada e sua lista BOQ para cotação FOB/CIF em 24 horas.\n\nAtenciosamente,\n" + sig
      }
    };
    var langPack = map[lang] || map.en;
    document.getElementById("wtPitchOut").textContent = langPack[mode] || map.en[mode] || map.en.post;
  }
  ["wtRegion","wtLang","wtMode"].forEach(function(id){
    var el = document.getElementById(id);
    if(el){ el.addEventListener("input", updateWeatherPitch); el.addEventListener("change", updateWeatherPitch); }
  });
  document.getElementById("btnCopyWtPitch").addEventListener("click", function(){ cpTxt(document.getElementById("wtPitchOut").textContent, "场景开发信"); });
  updateWeatherPitch();

  /* Helper: 1-click jump to Map Scraper with country + keyword prefilled */
  window.loadIntoMapScraper = function(countryEn, keyword){
    var sel = document.getElementById("msCountry");
    var kw = document.getElementById("msKeyword");
    var target = (countryEn || "").trim();
    var res = {ok:false, generic:true, value:""};
    if(sel && target){
      res = window.FG_GEO.selectOrAppendCountry(sel, target, false);
    }
    if(typeof window._syncMapCityChips === "function") window._syncMapCityChips();
    if(kw && keyword){ kw.value = keyword; }
    navigateTo("map-scraper");
    if(target && res.generic){
      showToast("该线索为区域性情报，请先在下拉框选择具体目标国家后再点抓取");
    } else {
      var shownC = res.ok ? (res.cn || res.value) : (CN[sel.value] || sel.value);
      showToast("已载入地图找客：" + shownC + "（" + (document.getElementById("msCity").value || "") + "）· " + (keyword || "工业批发商"));
    }
  };

  /* Dual-view Sudden-Demand & 12-Month Pre-Stocking Calendar Workbench */
  var SEASONAL_CALENDAR = [
    {
      months:[1,2], regionCn:"🇿🇦 南非 / 🇮🇳 印度（4–3月财年 Q4 突击花预算）", countryEn:"South Africa", lang:"en",
      lines:["steel","pump","power","mach"],
      title:"4月–次年3月财年 Q4 预算清零突击 + 矿业/市政补库",
      windowLabel:"⏰ 1–2月下单/锁库存，3月底前完成财年决算付款",
      productsCn:"市政水泵阀门、矿用渣浆泵、配电开关柜/电缆、工业五金与钢构备件",
      angleCn:"南非、印度、日本等 4–3 月财年国家在 1–3 月迎来政府与国企预算清零期，主推现货快发或 15–30 天交期标准品，直攻当地中标工程商与市政批发商。",
      mapQuery:"industrial valve pump electrical switchgear distributor", pitchMode:"budget"
    },
    {
      months:[1,2], regionCn:"🇸🇦 沙特 / 🇦🇪 阿联酋 / 🇮🇩 印尼（斋月前 2 个月锁货）", countryEn:"Saudi Arabia", lang:"en",
      lines:["steel","pump","power","mach"],
      title:"斋月前 60 天锁生产与海运舱位 + 中东凉季黄金施工",
      windowLabel:"⏰ 提前 60–75 天出货，避开斋月工期放缓与港口拥堵",
      productsCn:"钢结构厂房/彩钢板、耐高温电缆/配电箱、建筑机械与给排水阀门",
      angleCn:"中东与印尼斋月期间决策与清关变慢，需提前 2 个月提醒当地工程商与批发商锁定春节前后排产及海运舱位。",
      mapQuery:"steel structure building materials electrical distributor", pitchMode:"budget"
    },
    {
      months:[2,3,4], regionCn:"🇻🇳 越南 / 🇹🇭 泰国 / 🇵🇭 菲律宾（雨季前防涝与钢构加固）", countryEn:"Vietnam", lang:"vi",
      lines:["steel","pump","power"],
      title:"东南亚雨季/台风季前 2–3 个月：排水泵 + 抗风钢构集中备货",
      windowLabel:"⏰ 提前 60–90 天下单（海运 7–15 天 + 生产 30 天）",
      productsCn:"大流量防涝排水泵、工业闸阀/止回阀、抗风钢结构/彩钢瓦、应急柴油发电机",
      angleCn:"东南亚 5–10 月进入雨季与台风季，2–4 月正是当地工业园工程商与建材机电批发商集中备货窗口，可主打中国原产地证 Form E 降税优势。",
      mapQuery:"water pump industrial valve steel structure distributor", pitchMode:"pre"
    },
    {
      months:[3,4,5], regionCn:"🇮🇳 印度 / 🇵🇰 巴基斯坦 / 🇻🇳 越南（夏季高温限电前备电）", countryEn:"India", lang:"en",
      lines:["power","pump"],
      title:"南亚/东南亚夏季高温限电高峰前：备电与制冷水泵提前备货",
      windowLabel:"⏰ 提前 60 天发运，赶在 5–7 月用电尖峰前到港",
      productsCn:"柴油发电机组、XLPE 电力电缆、稳压器/ATS 双电源切换柜、冷却循环水泵",
      angleCn:"4–7 月南亚与东南亚工业区高温限电频发，提前 2 个月切入当地机电分销商与工业园配套商，推备电成套与大流量循环泵。",
      mapQuery:"diesel generator power cable switchgear distributor", pitchMode:"power"
    },
    {
      months:[4,5], regionCn:"🇿🇦 南非 / 🇮🇳 印度（新财年 4 月启动首轮大标）", countryEn:"India", lang:"en",
      lines:["steel","pump","power","mach"],
      title:"新财年 4 月预算批复首波基建/电力招标启动",
      windowLabel:"⏰ 4–5 月正是新财年 BOQ 询价与供应商入围高峰",
      productsCn:"输变电电缆与变压器、工业泵阀成套、钢结构厂房、施工与矿用机械",
      angleCn:"4 月 1 日新财年预算落地后，EPC 总包集中整理年度 BOQ 清单，此时切入提供 FOB/CIF 基准报价最容易进入全年短名单。",
      mapQuery:"EPC contractor industrial equipment distributor", pitchMode:"budget"
    },
    {
      months:[5,6], regionCn:"🇧🇷 巴西 / 🇦🇷 阿根廷 / 🇨🇱 智利（南美旱季矿业检修 & 农机备货）", countryEn:"Brazil", lang:"pt",
      lines:["mach","pump","farm","steel"],
      title:"南美旱季施工黄金期 + 矿山停机检修备件集中采购",
      windowLabel:"⏰ 海运 35–50 天，5–6 月下单赶上 7–9 月旱季开工与检修",
      productsCn:"矿用渣浆泵/高压阀门、农机具与深井灌溉泵、钢结构粮仓/厂房",
      angleCn:"南美海运周期长（35–50 天），5–6 月必须锁定 7–9 月旱季基建、矿山大修与农场灌溉设备发运。",
      mapQuery:"mining pump industrial valve agricultural machinery distributor", pitchMode:"budget"
    },
    {
      months:[6,7], regionCn:"🇲🇽 墨西哥 / 🇺🇸 美国南部（大西洋飓风季前应急备库）", countryEn:"Mexico", lang:"es",
      lines:["steel","pump","power"],
      title:"大西洋飓风季（8–10 月高峰）前 60 天批发商备库",
      windowLabel:"⏰ 提前 60 天订舱（美墨海运 20–35 天），赶在飓风季前入仓",
      productsCn:"重型防涝水泵、抗风钢结构彩钢瓦与高强紧固件、备用发电机与防水电缆",
      angleCn:"切入墨西哥蒙特雷/韦拉克鲁斯与美墨边境大型机电五金批发商，推 15–30 天快交期防汛备电与屋面修缮标准件。",
      mapQuery:"industrial hardware water pump generator wholesaler", pitchMode:"pre"
    },
    {
      months:[7,8,9], regionCn:"🇸🇦 沙特 / 🇦🇪 阿联酋 / 🇶🇦 卡塔尔（中东 10 月凉季开工备货）", countryEn:"United Arab Emirates", lang:"en",
      lines:["steel","pump","power","mach"],
      title:"中东 10 月–次年 4 月黄金施工季前 60–90 天集中下单",
      windowLabel:"⏰ 7–9 月下单（生产 30–45 天 + 海运 20–30 天），10 月准时到工地",
      productsCn:"钢结构与镀锌板卷、高压电缆/配电箱、建筑机械与给排水泵阀",
      angleCn:"中东夏季酷热限工，10 月天气转凉后工地全面提速，7–9 月是迪拜/达曼/利雅得建材与机电总包商集中下大单的黄金期。",
      mapQuery:"steel structure MEP contractor building materials supplier", pitchMode:"budget"
    },
    {
      months:[8,9], regionCn:"🇹🇭 泰国 / 🇮🇩 印尼 / 🇲🇾 马来西亚（东盟新财年与旱季前备货）", countryEn:"Thailand", lang:"en",
      lines:["steel","pump","power","farm"],
      title:"泰国 10 月新财年启动 + 东南亚 11 月旱季基建/农机前哨采购",
      windowLabel:"⏰ 8–9 月递交方案报价，锁定 10–12 月首批发运",
      productsCn:"工业厂房钢构、农用灌溉泵与农机具、配电与工业阀门",
      angleCn:"泰国政府财年自 10 月 1 日起，同时东南亚 11 月起转入旱季施工旺季，8–9 月适合集中跟进当地工程商与农机/机电代理。",
      mapQuery:"steel structure construction machinery distributor", pitchMode:"budget"
    },
    {
      months:[9,10], regionCn:"🌍 欧美 / 拉美 / 非洲（圣诞与年底假期前 60 天锁舱）", countryEn:"Chile", lang:"es",
      lines:["steel","pump","power","mach","farm"],
      title:"圣诞/新年假期前最后海运截单期 + Q4 预算冲刺",
      windowLabel:"⏰ 9–10 月必须出运，避开 12 月欧美拉美放假与清关停滞",
      productsCn:"全品类工业备件、泵阀标准件、钢构五金、电力电缆与机械整机",
      angleCn:"欧美与拉美 12 月中旬起陆续放假，且 Q4 为企业年度预算结算冲刺期，提醒客户在 10 月底前锁单出运以确保年底前到港验收。",
      mapQuery:"industrial machinery valve steel distributor", pitchMode:"budget"
    },
    {
      months:[10,11], regionCn:"🇳🇬 尼日利亚 / 🇰🇪 肯尼亚 / 🇬🇭 加纳（西非/东非旱季施工与光伏备电）", countryEn:"Nigeria", lang:"en",
      lines:["steel","pump","power","farm"],
      title:"非洲旱季（11–3 月）黄金施工期 + 光伏/柴油备电与深井泵旺季",
      windowLabel:"⏰ 海运 35–50 天，10–11 月下单抢占旱季施工与抗旱提水窗口",
      productsCn:"光伏/柴油深井水泵、柴油发电机与电缆、钢结构仓库、农机具",
      angleCn:"西非 11 月起进入旱季，工地开工率飙升且电力与提水刚需放大，主推高性价比耐用款备电设备、光伏提水泵与快装钢构。",
      mapQuery:"solar water pump generator steel distributor", pitchMode:"power"
    },
    {
      months:[11,12], regionCn:"🌏 全球核心买方（中国春节前 60 天集中锁产能/防断供）", countryEn:"Vietnam", lang:"en",
      lines:["steel","pump","power","mach","farm"],
      title:"中国春节（CNY）前 60 天安全库存备货 + 巴西狂欢节前出运",
      windowLabel:"⏰ 11–12 月是全年最大促单钩子：晚订将排产至明年 3 月后",
      productsCn:"常规复购钢构五金、泵阀耗材、电缆配电件、机械易损件与农机整机",
      angleCn:"中国工厂春节前后停工 3–4 周叠加甩柜涨价，11–12 月用「春节前最后排产窗口 + 60 天安全库存」话术最易推动犹豫客户当月下定金。",
      mapQuery:"industrial distributor hardware machinery importer", pitchMode:"budget"
    }
  ];

  var wbView = "live";
  var wbHaz = "all";
  var wbMonth = new Date().getMonth() + 1;
  var wbLine = "all";

  function renderMonthPills(){
    var box = document.getElementById("wbMonthPills");
    if(!box) return;
    var curM = new Date().getMonth() + 1;
    var html = "";
    for(var m = 1; m <= 12; m++){
      var isNow = (m === curM);
      html += '<button class="pill '+(m === wbMonth ? "primary" : "")+'" type="button" data-wbm="'+m+'" aria-pressed="'+(m === wbMonth ? "true" : "false")+'">'+m+'月'+(isNow ? '（本月）' : '')+'</button>';
    }
    box.innerHTML = html;
  }

  function openPitchFromHazard(countryEn, lang, mode, labelCn){
    var wr = document.getElementById("wtRegion"), wl = document.getElementById("wtLang"), wm = document.getElementById("wtMode");
    var cleanRegion = (countryEn && countryEn !== "Global") ? countryEn : "your region";
    if(wr) wr.value = cleanRegion;
    if(wl) wl.value = (lang==="vi"||lang==="id"||lang==="es"||lang==="pt") ? lang : "en";
    if(wm) wm.value = mode || "post";
    if(wm) wm.dispatchEvent(new Event("change"));
    if(wr) wr.dispatchEvent(new Event("input"));
    if(wr) wr.scrollIntoView({behavior:"smooth", block:"center"});
    showToast("已载入「" + cleanRegion + "」→ " + (labelCn || "场景开发信"));
  }

  window.renderWeatherBoard = function(){
    /* 1. Render Live Sudden-Demand Grid */
    var liveGrid = document.getElementById("wbLiveGrid");
    if(liveGrid){
      var allItems = (window._liveRadarItems || []).filter(function(x){ return x.cat === "weather"; });
      var cnt = {all:allItems.length, TC:0, FL:0, EQ:0, DR:0, PW:0};
      allItems.forEach(function(x){
        var ht = x.hazardType || "TC";
        if(cnt[ht] !== undefined) cnt[ht]++;
      });
      ["All","TC","FL","EQ","DR","PW"].forEach(function(k){
        var el = document.getElementById("wbCnt" + k);
        if(el) el.textContent = cnt[k === "All" ? "all" : k] || 0;
      });
      var filtered = allItems.filter(function(x){
        if(wbHaz === "all") return true;
        return (x.hazardType || "TC") === wbHaz;
      });
      if(!filtered.length){
        liveGrid.innerHTML = '<div style="grid-column:1/-1;color:var(--muted);padding:16px;text-align:center">当前分类暂无实时触发事件。可切换「全部突发」或点击上方「📅 本月提前备货日历」做前置开发。</div>';
        liveGrid._shown = [];
      } else {
        liveGrid.innerHTML = filtered.map(function(x, idx){
          var cls = "radar-card" + ((x.severity === "Red" || x.severity === "Orange") ? " rc-red" : "");
          var sevBadge = '<span class="'+(x.severity==="Red"?"comp-tag comp-red":"action-tag")+'" style="margin-left:0">'+esc(x.severityLabel || x.catLabel)+'</span>';
          var winLine = x.windowLabel ? ('<div style="font-size:12px;color:var(--brown);font-weight:700;margin-bottom:4px">'+esc(x.windowLabel)+'</div>') : '';
          var dateMeta = (x.ongoing && x.startDate && x.lastSeenDate) ? ("持续至 " + x.lastSeenDate) : (x.date || "");
          return '<div class="'+cls+'">'
            + '<div class="radar-card-head">'+sevBadge+'<span class="meta-pill" style="padding:1px 8px">'+esc(x.countryCn||x.country)+'</span><span class="src-ok">'+esc(dateMeta)+' · '+esc(x.source||"")+'</span></div>'
            + '<h3>'+esc(radarTitle(x, {dropSev:true, dropCountry:true}))+'</h3>'
            + '<div class="rc-meta">'+winLine+'<div><b>建议主推：</b>'+esc(x.productsCn||"")+'</div></div>'
            + '<div class="rc-angle">'+esc(x.angleCn||"")+'</div>'
            + '<div class="rc-acts">'
            + '<button class="pill primary" type="button" data-wbl-map="'+idx+'">🗺️ 地图搜当地批发商/工程商</button>'
            + '<button class="pill good-btn" type="button" data-wbl-em="'+idx+'">✉️ 生成场景开发信</button>'
            + (window.FG_CORE.safeHttpUrl(x.url) ? ('<a class="pill" target="_blank" rel="noopener noreferrer" href="'+esc(window.FG_CORE.safeHttpUrl(x.url))+'">查看原文</a>') : '')
            + '</div></div>';
        }).join("");
        liveGrid._shown = filtered;
      }
    }

    /* 2. Render 12-Month Pre-Stocking Calendar Grid */
    var calGrid = document.getElementById("wbCalGrid");
    if(calGrid){
      renderMonthPills();
      var curM = new Date().getMonth() + 1;
      var tipEl = document.getElementById("wbCalNowTip");
      if(tipEl){
        tipEl.innerHTML = '🔥 <b>当前查看：'+wbMonth+' 月备货窗口'+(wbMonth === curM ? '（本月重点卡位）' : '')+'</b> — 已按「生产 30–60 天 + 海运 15–50 天」倒推，点卡片可一键跳转地图挖当地批发商/工程商，或生成前置备货开发信。';
      }
      var cList = SEASONAL_CALENDAR.filter(function(item){
        if(item.months.indexOf(wbMonth) < 0) return false;
        if(wbLine !== "all" && item.lines.indexOf(wbLine) < 0) return false;
        return true;
      });
      if(!cList.length){
        calGrid.innerHTML = '<div style="grid-column:1/-1;color:var(--muted);padding:16px;text-align:center">'+wbMonth+' 月在该品类下暂无专项大窗口，建议点「全部品类」或切换相邻月份。</div>';
        calGrid._shown = [];
      } else {
        calGrid.innerHTML = cList.map(function(item, idx){
          return '<div class="radar-card rc-loan">'
            + '<div class="radar-card-head"><span class="fta-tag" style="margin-left:0">📅 '+wbMonth+'月提前卡位</span><span class="meta-pill" style="padding:1px 8px">'+esc(item.regionCn)+'</span></div>'
            + '<h3>'+esc(item.title)+'</h3>'
            + '<div class="rc-meta"><div style="font-size:12px;color:var(--brown);font-weight:700;margin-bottom:4px">'+esc(item.windowLabel)+'</div><div><b>建议主推：</b>'+esc(item.productsCn)+'</div></div>'
            + '<div class="rc-angle">'+esc(item.angleCn)+'</div>'
            + '<div class="rc-acts">'
            + '<button class="pill primary" type="button" data-wbc-map="'+idx+'">🗺️ 地图搜当地批发商/工程商</button>'
            + '<button class="pill good-btn" type="button" data-wbc-em="'+idx+'">✉️ 生成前置备货信</button>'
            + '</div></div>';
        }).join("");
        calGrid._shown = cList;
      }
    }
  };

  /* Workbench Event Handlers */
  var wbViewPills = document.getElementById("wbViewPills");
  if(wbViewPills){
    wbViewPills.addEventListener("click", function(e){
      var b = e.target.closest("button[data-wbview]"); if(!b) return;
      wbView = b.getAttribute("data-wbview");
      this.querySelectorAll("button").forEach(function(x){
        var active = (x === b);
        x.setAttribute("aria-pressed", active ? "true" : "false");
        x.classList.toggle("primary", active);
      });
      document.getElementById("wbLivePane").hidden = (wbView !== "live");
      document.getElementById("wbCalPane").hidden = (wbView !== "calendar");
      window.renderWeatherBoard();
    });
  }
  var wbHazPills = document.getElementById("wbHazPills");
  if(wbHazPills){
    wbHazPills.addEventListener("click", function(e){
      var b = e.target.closest("button[data-wbhaz]"); if(!b) return;
      wbHaz = b.getAttribute("data-wbhaz");
      this.querySelectorAll("button").forEach(function(x){ x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      window.renderWeatherBoard();
    });
  }
  var wbMonthPills = document.getElementById("wbMonthPills");
  if(wbMonthPills){
    wbMonthPills.addEventListener("click", function(e){
      var b = e.target.closest("button[data-wbm]"); if(!b) return;
      wbMonth = parseInt(b.getAttribute("data-wbm"), 10) || wbMonth;
      window.renderWeatherBoard();
    });
  }
  var wbLinePills = document.getElementById("wbLinePills");
  if(wbLinePills){
    wbLinePills.addEventListener("click", function(e){
      var b = e.target.closest("button[data-wbline]"); if(!b) return;
      wbLine = b.getAttribute("data-wbline");
      this.querySelectorAll("button").forEach(function(x){ x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      window.renderWeatherBoard();
    });
  }
  var wbLiveGrid = document.getElementById("wbLiveGrid");
  if(wbLiveGrid){
    wbLiveGrid.addEventListener("click", function(e){
      var list = this._shown || [];
      var bMap = e.target.closest("button[data-wbl-map]");
      if(bMap){
        var it = list[+bMap.getAttribute("data-wbl-map")]; if(!it) return;
        window.loadIntoMapScraper(it.country, it.mapQuery || "steel structure water pump distributor");
        return;
      }
      var bEm = e.target.closest("button[data-wbl-em]");
      if(bEm){
        var it2 = list[+bEm.getAttribute("data-wbl-em")]; if(!it2) return;
        var ht = it2.hazardType || "TC";
        var mode = ht === "EQ" ? "quake" : (ht === "PW" ? "power" : (ht === "DR" ? "drought" : (ht === "TC" ? "pre" : "post")));
        var lbl = ht === "EQ" ? "强震重建话术" : (ht === "PW" ? "限电备电话术" : (ht === "DR" ? "干旱灌溉话术" : "防汛/灾后抢修话术"));
        openPitchFromHazard(it2.country, it2.lang || "en", mode, lbl);
      }
    });
  }
  var wbCalGrid = document.getElementById("wbCalGrid");
  if(wbCalGrid){
    wbCalGrid.addEventListener("click", function(e){
      var list = this._shown || [];
      var bMap = e.target.closest("button[data-wbc-map]");
      if(bMap){
        var it = list[+bMap.getAttribute("data-wbc-map")]; if(!it) return;
        window.loadIntoMapScraper(it.countryEn, it.mapQuery);
        return;
      }
      var bEm = e.target.closest("button[data-wbc-em]");
      if(bEm){
        var it2 = list[+bEm.getAttribute("data-wbc-em")]; if(!it2) return;
        openPitchFromHazard(it2.countryEn, it2.lang || "en", it2.pitchMode || "budget", "前置备货开发信");
      }
    });
  }
  window.renderWeatherBoard();

  /* 4. 10 Global Trade Show Exhibitor Directory Wall + Pre-Show Countdown (with accurate biennial odd/even parity) */
  var EXPOS = [
    ["Big 5 Global（迪拜五大行业展）","🇦🇪 阿联酋 · 迪拜","钢结构、建材五金、水暖泵阀、施工机械","https://www.big5global.com/","Big 5 Global","11-23",4,"每年 11 月下旬","annual"],
    ["Manufacturing Indonesia（印尼工业制造展）","🇮🇩 印尼 · 雅加达","机床机械、空压机、泵阀、自动化、五金工具","https://www.manufacturingindonesia.com/","Manufacturing Indonesia","12-02",4,"每年 12 月初","annual"],
    ["Middle East Energy（中东电力展）","🇦🇪 阿联酋 · 迪拜","电力电缆、变压器、开关柜、柴油发电机、光伏","https://www.middleeast-energy.com/","Middle East Energy","04-07",3,"每年 4 月上旬","annual"],
    ["EXPOMIN（智利拉美第一矿业展）","🇨🇱 智利 · 圣地亚哥","矿用渣浆泵、高压阀门、矿用电缆、选矿机械","https://www.expomin.cl/en/","EXPOMIN","04-20",4,"两年一届 · 奇数年 4 月","odd"],
    ["Agrishow（巴西拉美最大农机展）","🇧🇷 巴西 · 圣保罗州","拖拉机、农机具、灌溉水泵、农场钢构粮仓","https://www.agrishow.com.br/en/home.html","Agrishow","04-26",5,"每年 4 月底","annual"],
    ["FEIMEC（巴西国际工业机械展）","🇧🇷 巴西 · 圣保罗","工业机械、阀门、水泵、电机、自动化设备","https://www.feimec.com.br/en/home.html","FEIMEC","05-05",5,"两年一届 · 偶数年 5 月","even"],
    ["FABTECH Mexico（墨西哥金属制造展）","🇲🇽 墨西哥 · 蒙特雷","钢结构焊接、机床配件、空压机、工业工具","https://mexico.fabtechexpo.com/","FABTECH Mexico","05-12",3,"每年 5 月中旬","annual"],
    ["Electra Mining Africa（南非矿业电力展）","🇿🇦 南非 · 约翰内斯堡","矿业机械、泵阀、电力设备、工业五金与钢构","https://www.electramining.co.za/","Electra Mining Africa","09-07",5,"两年一届 · 偶数年 9 月","even"],
    ["ADIPEC（阿布扎比油气展）","🇦🇪 阿联酋 · 阿布扎比","油气高压阀门、工业泵、钢管法兰、防爆电气","https://www.adipec.com/","ADIPEC","11-02",4,"每年 11 月初","annual"],
    ["METALEX（泰国/越南机床金属展）","🇹🇭 曼谷 / 🇻🇳 胡志明","金属加工机械、钢构加工、工业电机、紧固件","https://www.metalex.co.th/","METALEX","11-18",4,"每年 11 月中下旬","annual"]
  ];
  (function renderExposWithCountdown(){
    var nowD = new Date(Date.now() + 8 * 3600e3);
    var curYr = nowD.getUTCFullYear();
    var todayStr = nowD.toISOString().slice(0, 10);
    var todayMs = Date.parse(todayStr + "T00:00:00Z");
    function matchesParity(yr, parity){
      if(parity === "even") return yr % 2 === 0;
      if(parity === "odd") return yr % 2 === 1;
      return true;
    }
    var enriched = EXPOS.map(function(e){
      var mmdd = e[5] || "06-01";
      var dur = e[6] || 4;
      var parity = e[8] || "annual";
      var startYr = curYr;
      while(!matchesParity(startYr, parity)) startYr++;
      var startMs = Date.parse(startYr + "-" + mmdd + "T00:00:00Z");
      var endMs = startMs + (dur - 1) * 86400000;
      if(endMs < todayMs){
        startYr++;
        while(!matchesParity(startYr, parity)) startYr++;
        startMs = Date.parse(startYr + "-" + mmdd + "T00:00:00Z");
        endMs = startMs + (dur - 1) * 86400000;
      }
      var diffDays = Math.round((startMs - todayMs) / 86400000);
      var startIso = new Date(startMs).toISOString().slice(0, 10);
      return { raw: e, diffDays: diffDays, startIso: startIso, cycle: e[7] || "" };
    }).sort(function(a, b){ return a.diffDays - b.diffDays; });

    document.getElementById("expoTbody").innerHTML = enriched.map(function(item){
      var e = item.raw;
      var qDir = encodeURIComponent('"'+e[4]+'" ("exhibitor list" OR "exhibitor directory" OR "exhibitors")');
      var qLi = encodeURIComponent('site:linkedin.com/posts "'+e[4]+'" ("attending" OR "visiting" OR "procurement" OR "distributor")');
      var winBadge = "";
      if(item.diffDays <= 0){
        winBadge = '<span class="comp-tag comp-red" style="margin:0">🔥 正在开展中·速抓现场采购人</span>';
      } else if(item.diffDays <= 60){
        winBadge = '<span class="mx-ok">🔥 距开展 '+item.diffDays+' 天（展前提前联系期）</span>';
      } else if(item.diffDays <= 105){
        winBadge = '<span class="fta-tag" style="margin:0">⏳ 距开展 '+item.diffDays+' 天（可提前建联）</span>';
      } else {
        winBadge = '<span class="meta-pill" style="padding:1px 7px">距下届约 '+item.diffDays+' 天</span>';
      }
      var dateCell = '<div><b>'+esc(item.startIso)+'</b> <span class="src-ok">（'+esc(item.cycle)+'）</span></div><div style="margin-top:3px">'+winBadge+'</div>';
      return '<tr><td><b>'+e[0]+'</b></td><td>'+e[1]+'</td><td>'+dateCell+'</td><td style="font-size:12.5px;color:var(--muted)">'+e[2]+'</td>'
        + '<td><a class="pill primary" style="min-height:28px;padding:3px 9px;font-size:11.5px" target="_blank" rel="noopener" href="https://www.google.com/search?q='+qDir+'">📋 搜参展商名录</a> '
        + '<a class="pill" style="min-height:28px;padding:3px 9px;font-size:11.5px" target="_blank" rel="noopener" href="https://www.google.com/search?q='+qLi+'">👔 去 LinkedIn 找参展采购人</a> '
        + '<a class="pill" style="min-height:28px;padding:3px 9px;font-size:11.5px" target="_blank" rel="noopener" href="'+e[3]+'">🌐 官网</a></td></tr>';
    }).join("");
  })();

  /* 5. Commission-Only Overseas Local Sales Partner Recruitment Workbench (NO hardcoded commission %!) */
  function updateAgentFinder(){
    var c = raSel.value, cClean = window.FG_GEO.cleanCountryForPitch(c), jb = JOB_BOARDS[c];
    var qRep = encodeURIComponent('site:linkedin.com/in ("Independent Sales Agent" OR "Manufacturers Representative" OR "Sales Representative" OR "Business Development") ("industrial" OR "construction" OR "steel" OR "machinery" OR "EPC") "'+cClean+'"');
    var qOpen = encodeURIComponent('site:linkedin.com/in ("open to work" OR "freelance" OR "consultant") ("industrial sales" OR "machinery sales" OR "steel" OR "engineering sales") "'+cClean+'"');
    var btns = [
      {l:"👔 LinkedIn 挖当地独立工业代理 / 厂商代表", u:"https://www.google.com/search?q="+qRep, p:true},
      {l:"🔥 LinkedIn 找求职中/自由工业销售", u:"https://www.google.com/search?q="+qOpen, p:true}
    ];
    if(jb){
      btns.push({l:"💼 直达 "+jb.name+" 找本地工业销售人才", u:jb.url, p:true});
    } else {
      btns.push({l:"💼 搜 "+(CN[c]||cClean)+" 当地招聘网工业销售", u:"https://www.google.com/search?q="+encodeURIComponent('"industrial sales" jobs "'+cClean+'"'), p:false});
    }
    document.getElementById("raFindBtns").innerHTML = btns.map(function(b){
      return '<a class="pill '+(b.p?'primary':'')+'" target="_blank" rel="noopener" href="'+b.u+'">'+b.l+'</a>';
    }).join("");
    document.getElementById("raLang").value = guessLang(c) === "fr" || guessLang(c) === "de" || guessLang(c) === "ru" ? "en" : guessLang(c);
    updateAgentPitch();
  }

  function updateAgentPitch(){
    var cRaw = raSel.value, c = window.FG_GEO.cleanCountryForPitch(cRaw), cat = document.getElementById("raCat").value, lang = document.getElementById("raLang").value;
    var ch = document.getElementById("raChannel").value;
    var nmRaw = document.getElementById("raTargetName").value.trim();
    // 未填称呼时：英文用 "there"，其他语种直接省略称呼，避免出现 "Chào Anh/Chị there" 这类中英混杂
    var nm = nmRaw || (lang === "en" ? "there" : "");
    var ptLoc = ({Brazil:"no Brasil", Portugal:"em Portugal", Angola:"em Angola", Mozambique:"em Moçambique"})[cRaw] || ("em " + c);
    var sig = repSig();
    var P = {
      en: {
        short: "Hi " + nm + ", I saw your strong background in industrial/engineering sales in " + c + ". We are FriesGo Global (full-category Chinese industrial supplier covering " + cat + "). We're looking for independent local commission-based partners in " + c + "—zero fixed hours, keep your current work/network, uncapped tiered commission paid upon order completion. Open to a quick chat?",
        detail: "Subject: Independent Commission-Based B2B Partner Opportunity in " + c + " | FriesGo Global\n\nHi " + nm + ",\n\nI came across your profile and experience in " + c + "'s industrial sector.\n\nWe are FriesGo Global, an integrated industrial equipment exporter in China supplying " + cat + ". We are expanding in " + c + " through independent, commission-only local sales partners (not full-time employment—you work flexibly with zero inventory risk).\n\nHow the partnership works:\n• Monetize your existing factory, EPC, contractor or distributor contacts in " + c + "\n• Competitive, uncapped tiered commission tailored to product category & order volume (discussed transparently once we connect)\n• Full technical & commercial backing from our China team: 24-hour FOB/CIF quoting, CAD specs, mixed-container consolidation & SGS/BV inspection\n• Clear Independent Agency Agreement protecting your registered clients, with commission paid promptly upon receipt of buyer payment\n\nIf you have active industrial contacts in " + c + " and want an extra high-ticket income stream, reply here or share your WhatsApp and I will send our 1-page partner brief.\n\nBest regards,\n" + sig
      },
      vi: {
        short: "Chào Anh/Chị " + nm + ", thấy Anh/Chị có kinh nghiệm mảng công nghiệp/kỹ thuật tại Việt Nam. Bên em là FriesGo Global (nhà cung cấp thiết bị công nghiệp đa ngành từ Trung Quốc: " + cat + "), đang tìm đối tác kinh doanh cộng tác hoa hồng không giới hạn tại Việt Nam (không ràng buộc thời gian, không cần vốn). Anh/Chị có tiện trao đổi nhanh không ạ?",
        detail: "Chủ đề: Hợp tác đối tác kinh doanh hưởng hoa hồng (B2B công nghiệp) tại Việt Nam | FriesGo Global\n\nKính gửi Anh/Chị " + nm + ",\n\nFriesGo Global chuyên cung cấp " + cat + " trực tiếp từ Trung Quốc (hỗ trợ C/O Form E giảm thuế). Chúng tôi đang tìm đối tác cộng tác độc lập (hưởng hoa hồng theo đơn hàng, không lương cứng, không ràng buộc giờ giấc):\n• Tận dụng sẵn mối quan hệ với nhà xưởng, nhà thầu EPC, đại lý tại Việt Nam\n• Hoa hồng lũy tiến cạnh tranh theo ngành hàng & giá trị đơn (trao đổi cụ thể khi làm việc), thanh toán nhanh ngay sau khi khách thanh toán đủ\n• Đội ngũ tại Trung Quốc hỗ trợ báo giá FOB/CIF trong 24h, tài liệu kỹ thuật & gom container\n• Ký thỏa thuận bảo vệ danh sách khách hàng đã đăng ký của đối tác\n\nNếu Anh/Chị quan tâm, nhắn lại Zalo/WhatsApp để em gửi tài liệu hợp tác 1 trang nhé!\n\nTrân trọng,\n" + sig
      },
      id: {
        short: "Halo Bapak/Ibu " + nm + ", saya melihat pengalaman Anda di bidang industri di Indonesia. Kami dari FriesGo Global (pemasok " + cat + " dari Tiongkok) mencari mitra penjualan independen berbasis komisi (tanpa jam kerja tetap, tanpa modal stok). Boleh diskusi singkat lewat WhatsApp?",
        detail: "Subjek: Peluang Mitra Penjualan B2B Berbasis Komisi di Indonesia | FriesGo Global\n\nYth. Bapak/Ibu " + nm + ",\n\nFriesGo Global adalah pemasok peralatan industri lengkap dari Tiongkok (" + cat + ", mendukung Form E). Kami membuka kerja sama mitra penjualan independen (komisi murni tanpa gaji pokok, fleksibel tanpa mengganggu pekerjaan utama):\n• Maksimalkan jaringan pabrik, kontraktor EPC & distributor Anda di Indonesia\n• Skema komisi berjenjang yang kompetitif sesuai kategori & nilai proyek (dibahas transparan)\n• Dukungan penuh tim Tiongkok: penawaran FOB/CIF 24 jam, spesifikasi teknis & konsolidasi kontainer\n• Perjanjian keagenan independen untuk melindungi daftar klien yang Anda daftarkan\n\nSilakan balas atau kirim nomor WhatsApp Anda jika tertarik.\n\nHormat kami,\n" + sig
      },
      th: {
        short: "สวัสดีครับคุณ " + nm + " เห็นประสบการณ์ด้านอุตสาหกรรมในไทยของคุณครับ เราคือ FriesGo Global ผู้ส่งออก " + cat + " จากจีน กำลังมองหาพาร์ทเนอร์ขายอิสระแบบรับค่าคอมมิชชั่นไม่จำกัดเพดาน (ไม่ฟิกซ์เวลา ไม่ต้องสต๊อกสินค้า) สะดวกคุยรายละเอียดสั้นๆ ไหมครับ?",
        detail: "หัวข้อ: โอกาสพาร์ทเนอร์ขายอิสระ B2B รับค่าคอมมิชชั่นในประเทศไทย | FriesGo Global\n\nเรียนคุณ " + nm + ",\n\nFriesGo Global เป็นผู้จัดจำหน่าย " + cat + " จากประเทศจีน (ออก Form E ได้) เรากำลังขยายตลาดในไทยผ่านพาร์ทเนอร์ขายอิสระแบบค่าคอมมิชชั่น (ไม่ใช่พนักงานประจำ ไม่มีเงินเดือนประจำ แต่รับค่าคอมมิชชั่นแบบขั้นบันไดตามยอดขาย):\n• ต่อยอดคอนเนกชันโรงงาน ผู้รับเหมา EPC และตัวแทนจำหน่ายที่คุณมีอยู่แล้ว\n• ทีมงานจีนซัพพอร์ตใบเสนอราคา FOB/CIF ภายใน 24 ชม. พร้อมเอกสารสเปกครบถ้วน\n• มีสัญญาคุ้มครองรายชื่อลูกค้าที่คุณลงทะเบียน และจ่ายค่าคอมมิชชั่นทันทีหลังได้รับชำระเงินครบ\n\nหากสนใจตอบกลับหรือแจ้ง LINE/WhatsApp ได้เลยครับ\n\nขอแสดงความนับถือ,\n" + sig
      },
      es: {
        short: "Hola " + nm + ", vi tu experiencia en ventas industriales en " + c + ". En FriesGo Global (proveedor integral desde China de " + cat + ") buscamos representantes comerciales independientes a comisión (sin horario fijo, sin inversión en inventario, comisiones competitivas sin tope). ¿Conversamos brevemente?",
        detail: "Asunto: Oportunidad de Representante Comercial Independiente (Comisión B2B) en " + c + " | FriesGo Global\n\nHola " + nm + ",\n\nSomos FriesGo Global, proveedor industrial en China especializado en " + cat + ". Buscamos socios comerciales independientes en " + c + " bajo esquema 100% comisión (sin salario base ni horario fijo, ideal para monetizar tu red actual de fábricas, contratistas EPC y distribuidores):\n• Comisión escalonada competitiva según categoría y volumen (sin tope, a definir según línea)\n• Respaldo total desde China: cotizaciones FOB/CIF en 24h, fichas técnicas y consolidación en contenedor\n• Acuerdo de agencia independiente con registro y protección de tus clientes; pago ágil de comisión al cobrarse la orden\n\nSi te interesa, respóndeme o compárteme tu WhatsApp para enviarte nuestro resumen de 1 página.\n\nSaludos,\n" + sig
      },
      pt: {
        short: "Olá " + nm + ", vi sua experiência em vendas industriais " + ptLoc + ". Somos a FriesGo Global (fornecedora da China de " + cat + ") e buscamos representantes comerciais independentes sob comissão (horário livre, sem estoque, comissão escalonada sem teto). Topa uma conversa rápida?",
        detail: "Assunto: Parceria Comercial Independente (Comissão B2B) " + ptLoc + " | FriesGo Global\n\nOlá " + nm + ",\n\nA FriesGo Global fornece " + cat + " diretamente da China. Estamos expandindo " + ptLoc + " com representantes comerciais independentes 100% comissionados (sem vínculo empregatício, ideal para rentabilizar sua carteira atual de indústrias, construtoras e distribuidores):\n• Comissão escalonada competitiva conforme categoria e volume (definida de forma transparente)\n• Suporte completo da equipe na China: cotações FOB/CIF em 24h, catálogos técnicos e consolidação de carga\n• Contrato de representação independente protegendo seus clientes cadastrados, com pagamento após liquidação do pedido\n\nSe tiver interesse, envie seu WhatsApp para receber nosso resumo.\n\nAtenciosamente,\n" + sig
      },
      ar: {
        short: "مرحباً " + nm + "، اطلعت على خبرتك في المبيعات الصناعية في " + c + ". نحن شركة FriesGo Global (مورد معدات صناعية متكاملة من الصين: " + cat + ") ونبحث عن شركاء مبيعات مستقلين بنظام العمولة فقط بدون دوام ثابت أو مخزون. هل يناسبك حديث قصير؟",
        detail: "الموضوع: فرصة شراكة تجارية مستقلة بنظام العمولة في " + c + " | FriesGo Global\n\nالأستاذ/الأستاذة " + nm + "،\n\nشركة FriesGo Global متخصصة في توريد " + cat + " مباشرة من الصين. نبحث عن وكلاء وشركاء مبيعات مستقلين في " + c + " بنظام العمولة التنافسية (بدون راتب ثابت وبدون التزام بدوام):\n• استثمر شبكة علاقاتك مع المصانع والمقاولين وشركات EPC في " + c + "\n• عمولات تصاعدية مجزية حسب الفئة وحجم الطلب (تُحدد بشفافية عند التواصل)\n• دعم فني وتسعير FOB/CIF خلال 24 ساعة من فريقنا في الصين\n• اتفاقية وكالة مستقلة تحمي عملاءك المسجلين، مع صرف العمولة فور تحصيل كامل قيمة الطلب\n\nإذا كنت مهتماً، أرسل رقم واتساب الخاص بك لنرسل لك ملخص الشراكة.\n\nتحياتنا،\n" + sig
      }
    };
    var pitch = (P[lang] || P.en)[ch];
    if(!nm) pitch = pitch.replace(/ +([,，،])/g, "$1").replace(/ {2,}/g, " ");
    document.getElementById("raPitchOut").textContent = pitch;
  }
  raSel.addEventListener("change", updateAgentFinder);
  ["raCat","raLang","raChannel","raTargetName"].forEach(function(id){
    var el = document.getElementById(id);
    if(el){ el.addEventListener("change", updateAgentPitch); el.addEventListener("input", updateAgentPitch); }
  });
  document.getElementById("btnCopyRaPitch").addEventListener("click", function(){ cpTxt(document.getElementById("raPitchOut").textContent, "当地销售代理邀约话术"); });
  var btnSaveAg = document.getElementById("btnSaveAgentCrm");
  if(btnSaveAg){
    btnSaveAg.addEventListener("click", function(){
      var c = raSel.value;
      var nm = document.getElementById("raTargetName").value.trim();
      var catLbl = document.getElementById("raCat").options[document.getElementById("raCat").selectedIndex].text;
      var comp = nm ? (nm + "（" + (CN[c]||c) + "当地代理）") : ((CN[c]||c) + " 待跟进销售代理");
      if(typeof window.addCustomerToCrm === "function"){
        var saved = window.addCustomerToCrm({
          company: comp,
          country: c,
          contact: nm,
          product: catLbl,
          leadType: "渠道代理",
          stage: "已发首信",
          source: "海外渠道代理拓展",
          note: "纯佣金当地销售代理线索（方向：" + catLbl + "）"
        });
        if(saved){
          navigateTo("client-list");
          if(typeof window.openClientDetail === "function") window.openClientDetail(saved.id);
        }
      }
    });
  }
  updateAgentFinder();

  window.refreshRadarPitches = function(){
    updateMoneyRadar();
    updateWeatherPitch();
    updateAgentPitch();
  };

  window.loadIntoRadar = function(country){
    navigateTo("project-hunt");
    if(country){
      [rdSel, rjSel, raSel].forEach(function(s){ window.FG_GEO.selectOrAppendCountry(s, country, false); });
      updateMoneyRadar();
      updateJobRadar();
      updateAgentFinder();
    }
    showToast("已载入「"+(CN[country]||country)+"」到新建厂与大项目挖掘");
  };
})();

/* ===== Order-Bound 6-Step Pre-Shipment Export Compliance Workbench (T06) ===== */
window.FG_CORE.safeInit("PrecheckOrderBound", function(){
  var box = document.getElementById("complianceChecklist");
  var allCbs = box.querySelectorAll("input[type='checkbox']");
  var pcCountryEl = document.getElementById("pcCountry");
  var pcBindEl = document.getElementById("pcBindClient");
  if(pcCountryEl && window.FG_GEO){
    window.FG_GEO.populateCountrySelect(pcCountryEl, "Saudi Arabia");
    window.FG_GEO.attachQuickFilter(pcCountryEl);
  }

  window.refreshPrecheckClientSelect = function(){
    if(!pcBindEl) return;
    var prev = pcBindEl.value;
    var all = crmLeads || [];
    var slice = all.length > 300 ? all.slice(0, 300) : all;
    if(prev && all.length > 300 && !slice.some(function(l){ return l.id === prev; })){
      var foundPrev = findLeadById(prev);
      if(foundPrev) slice = [foundPrev].concat(slice);
    }
    var cloudList = (window.FG_CLOUD && window.FG_CLOUD.getState().loggedIn && window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.getCachedCloudCompanies === "function")
      ? window.FG_CLOUD_UI.getCachedCloudCompanies()
      : [];
    var html = '<option value="">— 选择已建档客户自动带入'+(all.length>300?('（本机最近 300 / 共 '+all.length+' 家）'):'（团队客户库或本机客户，亦可手动填）')+' —</option>';
    if(cloudList.length){
      html += '<optgroup label="☁️ 团队客户库（全成员实时同步）">';
      cloudList.forEach(function(c){
        html += '<option value="cloud:'+esc(c.id)+'">☁️ '+esc(c.canonical_name)+' ('+esc(CN[c.country_en]||c.country_en)+')</option>';
      });
      html += '</optgroup>';
    }
    if(slice.length){
      if(cloudList.length) html += '<optgroup label="💾 本机暂存客户">';
      slice.forEach(function(l){
        html += '<option value="'+esc(l.id)+'">'+esc(l.company)+' ('+esc(CN[l.country]||l.country)+')</option>';
      });
      if(cloudList.length) html += '</optgroup>';
    }
    pcBindEl.innerHTML = html;
    var validCloudPrev = prev && prev.indexOf("cloud:") === 0 && cloudList.some(function(c){ return ("cloud:" + c.id) === prev; });
    if(validCloudPrev || (prev && slice.some(function(l){ return l.id === prev; }))) pcBindEl.value = prev;
  };

  var pcDecEl = document.getElementById("pcDecision");
  var DEC_LABELS = {
    pending: "⚪ 待风控审核（未放行）",
    approved: "🟢 审核放行",
    rework: "🟡 退回补证",
    rejected: "🔴 高危拦截（禁止出运）"
  };
  function isHighRiskPrecheckCountry(c){
    if(!c) return false;
    if(typeof COMP === "object" && COMP && COMP[c]) return true;
    return /Russia|Iran|Belarus|Syria|North Korea|Cuba|United Arab Emirates|UAE|Turkey|Kazakhstan|Kyrgyzstan|Armenia|Uzbekistan|Serbia|Hong Kong/i.test(c);
  }

  function resetChecklistBoxes(){
    allCbs.forEach(function(cb){ cb.checked = false; });
    if(pcDecEl) pcDecEl.value = "pending";
    updateChk();
  }

  if(pcBindEl){
    pcBindEl.addEventListener("change", function(){
      var cid = pcBindEl.value;
      // Switching client/order ALWAYS resets orderRef, evidence, endUser, decision, and checkmarks!
      ["pcOrderRef","pcEndUser","pcEvidence"].forEach(function(id){
        var el = document.getElementById(id); if(el){ el.value = ""; delete el.dataset.fgCloudSource; }
      });
      resetChecklistBoxes();
      if(cid && cid.indexOf("cloud:") === 0){
        pcBindEl.dataset.fgCloudSource = "1";
        var cList = (window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.getCachedCloudCompanies === "function") ? window.FG_CLOUD_UI.getCachedCloudCompanies() : [];
        var cComp = cList.filter(function(x){ return x && ("cloud:" + x.id) === cid; })[0];
        if(cComp){
          var nmElC = document.getElementById("pcClientName");
          var hsElC = document.getElementById("pcProductHs");
          var revElC = document.getElementById("pcReviewer");
          if(nmElC){ nmElC.value = cComp.canonical_name || ""; nmElC.dataset.fgCloudSource = "1"; }
          if(pcCountryEl && window.FG_GEO) window.FG_GEO.selectOrAppendCountry(pcCountryEl, cComp.country_en || "Saudi Arabia", false);
          if(hsElC){
            if(cComp.product_summary) hsElC.value = cComp.product_summary;
            hsElC.dataset.fgCloudSource = "1";
          }
          var cst = window.FG_CLOUD && window.FG_CLOUD.getState();
          if(revElC && (!revElC.value || revElC.dataset.fgCloudSource === "1")){
            revElC.value = (cst && cst.employee && cst.employee.display_name) || defaultOwner || "";
            revElC.dataset.fgCloudSource = "1";
          }
        }
        updateChk();
        return;
      }
      delete pcBindEl.dataset.fgCloudSource;
      ["pcClientName","pcProductHs","pcReviewer"].forEach(function(id){
        var el = document.getElementById(id);
        if(el) delete el.dataset.fgCloudSource;
      });
      var l = cid ? findLeadById(cid) : null;
      if(l){
        var nmEl = document.getElementById("pcClientName");
        var hsEl = document.getElementById("pcProductHs");
        var revEl = document.getElementById("pcReviewer");
        if(nmEl) nmEl.value = l.company || "";
        if(pcCountryEl && window.FG_GEO) window.FG_GEO.selectOrAppendCountry(pcCountryEl, l.country || "Saudi Arabia", false);
        if(hsEl && l.product) hsEl.value = l.product;
        if(revEl && !revEl.value) revEl.value = l.owner || defaultOwner || "";
      }
      updateChk();
    });
  }

  function updateChk(){
    var done = 0;
    allCbs.forEach(function(cb){
      var row = cb.closest(".chk-row");
      if(cb.checked){ done++; if(row) row.classList.add("done"); } else { if(row) row.classList.remove("done"); }
    });
    var dec = (pcDecEl && pcDecEl.value) || "pending";
    var decTxt = DEC_LABELS[dec] || DEC_LABELS.pending;
    var ctry = pcCountryEl ? pcCountryEl.value : "";
    var hrHint = isHighRiskPrecheckCountry(ctry) ? " ｜ ⚠️ 高风险/转口关注国：必须填写最终用户用途及佐证编号" : "";
    if(done === allCbs.length){
      document.getElementById("chkProgress").textContent = dec === "approved"
        ? ("🟢 核查勾选完成度：" + done + " / " + allCbs.length + " 项 ｜ 审核结论：" + decTxt + " — 请核实订单号、最终用途与佐证完整后点击「保存本单合规归档」" + hrHint)
        : ("📋 当前订单核查勾选进度：" + done + " / " + allCbs.length + " 项已勾选 ｜ 当前审核结论：" + decTxt + "（6/6 勾选不直接等同于放行，须人工显式选择结论后归档）" + hrHint);
    } else {
      document.getElementById("chkProgress").textContent = "当前订单核查勾选进度：" + done + " / " + allCbs.length + " 项 ｜ 当前审核结论：" + decTxt + "（按订单号独立建档，严禁跨单沿用）" + hrHint;
    }
  }
  box.addEventListener("change", updateChk);
  if(pcDecEl) pcDecEl.addEventListener("change", updateChk);
  if(pcCountryEl) pcCountryEl.addEventListener("change", updateChk);

  document.getElementById("btnResetChk").addEventListener("click", function(){
    if(pcBindEl){ pcBindEl.value = ""; delete pcBindEl.dataset.fgCloudSource; }
    ["pcOrderRef","pcClientName","pcProductHs","pcEndUser","pcEvidence"].forEach(function(id){
      var el = document.getElementById(id); if(el){ el.value = ""; delete el.dataset.fgCloudSource; }
    });
    resetChecklistBoxes();
    showToast("已开启新订单合规自查（上一单订单号、结论与勾选已清空）");
  });

  var btnSaveOrderChk = document.getElementById("btnSavePrecheckOrder");
  if(btnSaveOrderChk){
    btnSaveOrderChk.addEventListener("click", function(){
      var orderRef = ((document.getElementById("pcOrderRef")||{}).value || "").trim();
      var clientName = ((document.getElementById("pcClientName")||{}).value || "").trim();
      var productHs = ((document.getElementById("pcProductHs")||{}).value || "").trim();
      var endUser = ((document.getElementById("pcEndUser")||{}).value || "").trim();
      var evidence = ((document.getElementById("pcEvidence")||{}).value || "").trim();
      var reviewer = ((document.getElementById("pcReviewer")||{}).value || defaultOwner || "").trim();
      var decision = (pcDecEl && pcDecEl.value) || "pending";
      var country = pcCountryEl ? pcCountryEl.value : "";
      if(!orderRef){
        showToast("请先填写本单「订单 / PI（形式发票）/ 合同编号」（用于区分同一客户的不同交易订单）");
        var ordEl = document.getElementById("pcOrderRef");
        if(ordEl) ordEl.focus();
        return;
      }
      if(!clientName || !productHs){
        showToast("请先填写本单「客户名称」与「产品及 HS 编码」后再归档合规记录");
        var focusEl = !clientName ? document.getElementById("pcClientName") : document.getElementById("pcProductHs");
        if(focusEl) focusEl.focus();
        return;
      }
      if(!reviewer){
        showToast("请填写「合规核查责任人」姓名以完成合规留痕");
        var revF = document.getElementById("pcReviewer");
        if(revF) revF.focus();
        return;
      }
      var checks = [];
      var done = 0;
      allCbs.forEach(function(cb){
        var c = !!cb.checked;
        checks.push(c);
        if(c) done++;
      });
      var highRisk = isHighRiskPrecheckCountry(country);
      if(decision === "approved"){
        if(done < allCbs.length){
          showToast("合规阻断：尚未完成全部 6/6 项核查（当前 " + done + "/6），不得将审核结论设为「审核放行」！");
          return;
        }
        if(!endUser || !evidence){
          showToast("合规阻断：设为「审核放行」前，必须完整填写「最终用户与具体用途」及「核查佐证来源 / 终端声明编号」！");
          var fApp = !endUser ? document.getElementById("pcEndUser") : document.getElementById("pcEvidence");
          if(fApp) fApp.focus();
          return;
        }
      }
      if(highRisk && decision !== "rejected" && (!endUser || !evidence)){
        showToast("高风险交易阻断：目的国「" + (CN[country]||country) + "」涉制裁/转口/救济高风险，必须确认并填写「最终用户用途」与「佐证编号」（若拦截请选高危拦截）！");
        var fHr = !endUser ? document.getElementById("pcEndUser") : document.getElementById("pcEvidence");
        if(fHr) fHr.focus();
        return;
      }
      var rec = {
        logId: window.FG_CORE.genStableId("chk"),
        orderRef: orderRef,
        savedAt: localDateTimeStr(),
        clientId: pcBindEl ? pcBindEl.value : "",
        clientName: clientName,
        country: country,
        highRiskCountry: highRisk,
        productHs: productHs,
        endUserPurpose: endUser || "待补（尚未放行）",
        evidence: evidence || "待补佐证",
        reviewer: reviewer,
        decision: decision,
        checks: checks,
        doneCount: done,
        totalCount: allCbs.length,
        checksComplete: done === allCbs.length,
        allPassed: decision === "approved" && done === allCbs.length
      };

      // D09/S01/R07: When bound to a Cloud Company Pool enterprise, save strictly to Cloud D1 (NEVER mirror private cloud records into unauthenticated local IndexedDB!)
      if(rec.clientId && rec.clientId.indexOf("cloud:") === 0 && window.FG_CLOUD && window.FG_CLOUD.getState().loggedIn){
        var cloudCompId = rec.clientId.slice(6);
        window.FG_CLOUD.saveComplianceLog(cloudCompId, {
          log_id: rec.logId,
          order_ref: rec.orderRef,
          decision: rec.decision,
          reviewer: rec.reviewer,
          saved_at: new Date().toISOString(),
          checks: {
            items: rec.checks,
            doneCount: rec.doneCount,
            totalCount: rec.totalCount,
            productHs: rec.productHs,
            endUserPurpose: rec.endUserPurpose,
            evidence: rec.evidence,
            country: rec.country
          }
        }).then(function(res){
          if(!res.ok){
            showToast("❌ 云端合规归档被拒绝：" + ((res.data && res.data.error) || ("HTTP " + res.status)));
            return;
          }
          showToast("☁️ 已将订单 [" + orderRef + "] 合规台账归档至公司云端（" + (DEC_LABELS[decision] || decision) + " · 全团队可查）");
        });
        return;
      }

      if(window.FG_STORE){
        window.FG_STORE.saveComplianceLog(rec).then(function(){
          var boundLead = rec.clientId ? findLeadById(rec.clientId) : null;
          if(boundLead){
            appendTimelineEntry(boundLead, {
              channel: "发货前合规台账",
              owner: reviewer,
              result: "订单 [" + orderRef + "] 合规归档｜结论：" + (DEC_LABELS[decision] || decision) + "（核查完成度 " + done + "/" + allCbs.length + " 项）：产品/HS「" + productHs + "」→ 目的国「" + (CN[country]||country) + "」｜最终用途：" + rec.endUserPurpose + "｜佐证：" + rec.evidence
            });
            return saveSingleLead(boundLead).then(function(){ return reloadCrmFromStore(); });
          }
          return reloadCrmFromStore();
        }).then(function(){
          showToast("已归档订单 [" + orderRef + "] 合规台账（" + (DEC_LABELS[decision] || decision) + " · " + done + "/6 项）");
        }).catch(function(err){
          showStorageError(err && err.message ? err.message : "合规记录保存失败");
        });
      }
    });
  }

  // D09/S01/S05: Cross-module refresh & 1-click workflow jump hooks for FG_CLOUD_UI
  window._refreshCloudBoundModules = function(){
    if(typeof window.refreshQuoteClientSelect === "function") window.refreshQuoteClientSelect();
    if(typeof window.refreshPrecheckClientSelect === "function") window.refreshPrecheckClientSelect();
    if(typeof renderHomeWorkspace === "function") renderHomeWorkspace();
  };

  // R07: Clear all cloud-context-prefilled fields across Precheck, Quote, Email, Due Diligence & Active Client Banner on logout / revoke / account switch
  window._clearCloudDerivedUiState = function(){
    var pcWasCloud = Boolean(
      (pcBindEl && (pcBindEl.dataset.fgCloudSource === "1" || (pcBindEl.value && pcBindEl.value.indexOf("cloud:") === 0)))
      || ["pcClientName", "pcProductHs", "pcReviewer"].some(function(id){
        var el = document.getElementById(id);
        return el && el.dataset.fgCloudSource === "1";
      })
    );
    if(pcWasCloud){
      if(pcBindEl){ pcBindEl.value = ""; delete pcBindEl.dataset.fgCloudSource; }
      ["pcOrderRef", "pcClientName", "pcProductHs", "pcEndUser", "pcEvidence", "pcReviewer"].forEach(function(id){
        var el = document.getElementById(id);
        if(el){ el.value = ""; delete el.dataset.fgCloudSource; }
      });
      resetChecklistBoxes();
    }
    if(typeof window._resetCloudQuoteForm === "function") window._resetCloudQuoteForm();
    if(typeof window._resetCloudEmailForm === "function") window._resetCloudEmailForm();
    if(typeof window._resetCloudDdForm === "function") window._resetCloudDdForm();
    if(window._activeClientCtx && (window._activeClientCtx.isCloud || (window._activeClientCtx.id && String(window._activeClientCtx.id).indexOf("cloud:") === 0))){
      if(typeof window.setActiveClientContext === "function") window.setActiveClientContext(null);
    }
  };

  window._jumpFromCloudCompany = function(c, contacts, targetTool){
    if(!c || !c.id) return;
    var firstCt = (Array.isArray(contacts) && contacts[0]) || {};
    var bindVal = "cloud:" + c.id;
    if(targetTool === "email-gen" && typeof window.loadIntoEmailGen === "function"){
      window.loadIntoEmailGen(c.country_en, guessLang(c.country_en), c.product_summary || "", c.canonical_name, firstCt.email || "", { emType: "first", isCloud: true, clientId: bindVal });
      showToast("✉️ 已带入云端企业「" + c.canonical_name + "」信息到开发信生成器");
    } else if(targetTool === "quote-calc" && typeof window.loadIntoCalc === "function"){
      window.loadIntoCalc(c.country_en, c.product_summary || "", bindVal);
      showToast("🧮 已关联云端企业「" + c.canonical_name + "」到报价计算器（归档将直存公司云端）");
    } else if((targetTool === "due-diligence" || targetTool === "duediligence") && typeof window.loadIntoDd === "function"){
      window.loadIntoDd(c.country_en, c.canonical_name, c.website || c.website_domain || "", firstCt.email || "", c);
      showToast("🛡️ 已带入团队客户「" + c.canonical_name + "」查背景（保存后全团队生效）");
    } else if(targetTool === "precheck"){
      navigateTo("precheck");
      if(typeof window.refreshPrecheckClientSelect === "function") window.refreshPrecheckClientSelect();
      if(pcBindEl){
        pcBindEl.value = bindVal;
        pcBindEl.dispatchEvent(new Event("change"));
      }
      showToast("📦 已关联云端企业「" + c.canonical_name + "」到发货前 6 步合规自查（归档将直存公司云端）");
    }
  };

  window.renderPrecheckHistory = function(){
    var hBox = document.getElementById("pcHistoryBox");
    if(!hBox) return;
    var logs = complianceLogs || [];
    if(!logs.length){
      hBox.innerHTML = '<div style="font-size:12.5px;color:var(--muted)">尚无已归档的订单发货前合规核查台账。每笔出运订单请在上方填写订单号、客户、产品 HS 编码、最终用途与佐证来源，并显式判定审核结论后保存留痕。</div>';
      return;
    }
    hBox.innerHTML = logs.slice(0, 50).map(function(lg){
      var dec = lg.decision || (lg.allPassed ? "approved" : "pending");
      var decBadge = dec === "approved"
        ? '<span class="mx-ok">🟢 审核放行</span>'
        : (dec === "rejected"
          ? '<span class="mx-bad">🔴 高危拦截</span>'
          : (dec === "rework"
            ? '<span class="mx-warn">🟡 退回补证</span>'
            : '<span class="meta-pill" style="padding:1px 7px">⚪ 待风控审核</span>'));
      var progBadge = '<span class="meta-pill" style="padding:1px 7px">勾选 ' + Number(lg.doneCount||0) + '/' + Number(lg.totalCount||6) + '</span>';
      var ordTxt = lg.orderRef ? ('<span class="action-tag" style="margin-left:0;margin-right:6px">订单 ' + esc(lg.orderRef) + '</span>') : '';
      return '<div class="due-item" style="padding:8px 10px;margin-top:6px;align-items:flex-start">'
        + '<div>' + ordTxt + '<b>'+esc(lg.clientName)+'</b> · <span class="meta-pill" style="padding:1px 7px">'+esc(CN[lg.country]||lg.country||"")+'</span> '+decBadge+' '+progBadge
        + '<div class="src-ok" style="margin-top:3px">产品/HS：<b>'+esc(lg.productHs)+'</b> ｜ 最终用途：'+esc(lg.endUserPurpose||"—")+' ｜ 佐证：'+esc(lg.evidence||"—")+' ｜ 核查人：'+esc(lg.reviewer||"—")+' ｜ 时间：'+esc(lg.savedAt||"")+'</div></div>'
        + '<button type="button" class="pill" data-del-pclog="'+esc(lg.logId)+'" style="min-height:26px;padding:2px 8px;font-size:11.5px">删除</button>'
        + '</div>';
    }).join("");
  };

  var hBoxEl = document.getElementById("pcHistoryBox");
  if(hBoxEl){
    hBoxEl.addEventListener("click", function(e){
      var b = e.target.closest("button[data-del-pclog]");
      if(!b || !window.FG_STORE) return;
      var id = b.getAttribute("data-del-pclog");
      if(id && confirm("确定删除该条历史合规核查记录吗？")){
        window.FG_STORE.deleteComplianceLog(id).then(function(){
          return reloadCrmFromStore();
        }).then(function(){
          showToast("已删除该条合规核查记录");
        });
      }
    });
  }

  updateChk();
  window.refreshPrecheckClientSelect();
  window.renderPrecheckHistory();
});

/* ===== Compare + Customer-Level Mini CRM + CSV & JSON Backup ===== */
(function(){
  var cSel = document.getElementById("crmNewCountry");
  if(cSel){
    window.FG_GEO.populateCountrySelect(cSel, "Vietnam");
  }
  var stSel = document.getElementById("crmStageFilter");
  if(stSel){
    STATUS_OPTS.forEach(function(st){
      var o = document.createElement("option"); o.value = st; o.textContent = st;
      stSel.appendChild(o);
    });
  }
})();

window.addCustomerToCrm = function(p){
  if(!p || !p.company) return null;
  var comp = String(p.company).trim();
  if(!comp) return null;
  var cEn = resolveCountryEn(p.country || "Vietnam") || String(p.country || "Vietnam").trim();
  var em = String(p.email || "").trim();
  var ph = String(p.phone || "").trim();
  var web = String(p.website || "").trim();
  var cont = String(p.contact || "").trim();
  var prod = String(p.product || "").trim();
  var note = String(p.note || "").trim();
  var lType = (p.leadType === "渠道代理") ? "渠道代理" : "客户";
  var today = localDateStr();

  // Deduplicate by exact (company, country) or non-empty email within same country
  var existing = null;
  for(var i=0; i<crmLeads.length; i++){
    var cur = crmLeads[i];
    if(em && cur.email && cur.email.toLowerCase() === em.toLowerCase() && cur.country === cEn){ existing = cur; break; }
    if(cur.company.toLowerCase() === comp.toLowerCase() && cur.country === cEn){ existing = cur; break; }
  }
  if(existing){
    if(em && !existing.email) existing.email = em;
    if(ph && !existing.phone) existing.phone = ph;
    if(web && !existing.website) existing.website = web;
    if(cont && !existing.contact) existing.contact = cont;
    if(prod && !existing.product) existing.product = prod;
    if(p.leadType) existing.leadType = lType;
    if(p.nextDate && !existing.nextDate) existing.nextDate = p.nextDate;
    if(p.ddRecord) existing.ddRecord = p.ddRecord;
    if(note && (existing.note||"").indexOf(note) < 0) existing.note = existing.note ? (existing.note + "； " + note) : note;
    existing.updated = today;
    existing.updatedAt = Date.now();
    saveSingleLead(existing);
    if(typeof window.refreshQuoteClientSelect === "function") window.refreshQuoteClientSelect();
    if(typeof window.refreshPrecheckClientSelect === "function") window.refreshPrecheckClientSelect();
    renderTools(); render();
    showToast("已更新客户档案：「" + existing.company + "」");
    return existing;
  }

  var explicitNext = (p.nextDate !== undefined && p.nextDate !== null && String(p.nextDate).trim() !== "") ? String(p.nextDate).trim() : "";
  var autoNext = explicitNext || ((window.FG_CORE && typeof window.FG_CORE.computeDefaultNextFollowDate === "function")
    ? window.FG_CORE.computeDefaultNextFollowDate(today, 3, cEn)
    : localDateOffsetStr(3));

  var lead = window.FG_CORE.normalizeLeadForStore({
    id: (typeof p.id === "string" && p.id) ? p.id : makeLeadId(),
    company: comp,
    country: cEn,
    leadType: lType,
    contact: cont,
    email: em,
    phone: ph,
    website: web,
    product: prod,
    stage: p.stage || "重点跟进",
    nextDate: autoNext,
    cadenceStep: p.cadenceStep || "first",
    cadenceLabel: p.cadenceLabel || (explicitNext ? "" : "新建档·待首轮触达"),
    owner: p.owner || defaultOwner || "",
    source: p.source || "手动建档",
    note: note,
    ddRecord: p.ddRecord || null,
    timeline: Array.isArray(p.timeline) ? p.timeline : [],
    quotes: Array.isArray(p.quotes) ? p.quotes : [],
    createdAt: new Date().toISOString(),
    updated: today,
    updatedAt: Date.now()
  });
  crmLeads.unshift(lead);
  saveSingleLead(lead, { allowResurrect: true });
  if(typeof window.refreshQuoteClientSelect === "function") window.refreshQuoteClientSelect();
  if(typeof window.refreshPrecheckClientSelect === "function") window.refreshPrecheckClientSelect();
  renderTools(); render();
  showToast("已建档：「" + lead.company + "」（" + (CN[cEn]||cEn) + " · 默认提醒 " + autoNext + "）");
  return lead;
};

window.advanceLeadCadence = function(leadId, sentStepKey){
  var l = findLeadById(leadId);
  if(!l || !window.FG_CORE || typeof window.FG_CORE.nextCadenceSchedule !== "function") return null;
  var sched = window.FG_CORE.nextCadenceSchedule(sentStepKey, localDateStr(), l.country);
  l.nextDate = sched.nextDate;
  l.cadenceStep = sched.nextStep;
  l.cadenceLabel = sched.nextLabel;
  if(l.stage === "新建" || !l.stage) l.stage = "重点跟进";
  appendTimelineEntry(l, {
    channel: sentStepKey === "wa" ? "WhatsApp" : "开发信节奏",
    result: sched.sentLabel,
    nextAction: sched.nextLabel,
    nextDate: sched.nextDate
  });
  saveSingleLead(l);
  renderTools(); render();
  showToast("已记录「" + sched.sentLabel + "」，下次提醒已排至 " + sched.nextDate + "（" + sched.nextLabel + " · 已避开当地公休）");
  return sched;
};

var activeCrmTypeFilter = "all";
var selectedClientId = null;
var selectedClientTab = "info";

function normHost(raw){
  var s = String(raw || "").trim().toLowerCase();
  if(!s) return "";
  if(s.indexOf("@") > 0) s = s.split("@")[1];
  return s.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[\/?#]/)[0];
}
function isDdRecordStale(l){
  if(!l || !l.ddRecord) return null;
  var dd = l.ddRecord;
  var reasons = [];
  var curComp = String(l.company || "").trim().toLowerCase();
  var ddComp = String(dd.company || "").trim().toLowerCase();
  if(ddComp && curComp && curComp !== ddComp) reasons.push("公司名称");
  var curDom = normHost(l.website) || normHost(l.email);
  var ddDom = normHost(dd.domain);
  if(ddDom && curDom && curDom !== ddDom) reasons.push("官网/邮箱域名");
  var curC = resolveCountryEn(l.country || "");
  var ddC = resolveCountryEn(dd.country || "");
  if(ddC && ddC !== "待确认" && curC && curC !== ddC) reasons.push("国家/地区");
  return {
    stale: reasons.length > 0,
    reasons: reasons,
    origCompany: dd.company || "",
    origDomain: dd.domain || "",
    origCountry: dd.country || ""
  };
}
window.isDdRecordStale = isDdRecordStale;

function renderClientDetailPanel(){
  var panel = document.getElementById("crmDetailPanel");
  if(!panel) return;
  var splitWrap = document.getElementById("crmSplitWrap");
  var l = selectedClientId ? findLeadById(selectedClientId) : null;
  if(!l){
    panel.hidden = true;
    panel.innerHTML = "";
    if(splitWrap) splitWrap.classList.remove("has-detail");
    return;
  }
  panel.hidden = false;
  if(splitWrap) splitWrap.classList.add("has-detail");
  if(typeof window.setActiveClientContext === "function") window.setActiveClientContext(l);
  var due = followDueInfo(l.nextDate);
  var dueHtml = due.label ? (' <span class="'+due.cls+'">'+esc(due.label)+'</span>') : '';
  var typeTag = (l.leadType === "渠道代理") ? '<span class="action-tag" style="margin-left:0">渠道代理</span>' : '<span class="meta-pill" style="padding:1px 8px">海外客户</span>';
  var phInfo = analyzePhone(l.phone, l.country);
  var waDigits = phInfo.digits;
  var waUrl = waDigits.length >= 7 ? ("https://wa.me/" + waDigits) : "";
  var ddStale = isDdRecordStale(l);
  var ddStaleTag = (ddStale && ddStale.stale) ? ' <span class="comp-tag comp-red" style="margin:0">核查失效 · 主体已变更</span>' : '';
  var tlList = Array.isArray(l.timeline) ? l.timeline : [];
  var qList = Array.isArray(l.quotes) ? l.quotes : [];

  var tabBtns = [
    ["info", "基本资料"],
    ["follow", "跟进时间线" + (tlList.length ? (" (" + tlList.length + ")") : "")],
    ["dd", "背景核查" + (ddStale && ddStale.stale ? "（需复核）" : "")],
    ["email", "邮件 / WhatsApp"],
    ["quote", "报价版本" + (qList.length ? (" (" + qList.length + ")") : "")]
  ].map(function(t){
    return '<button type="button" class="crm-detail-tab'+(selectedClientTab===t[0]?' active':'')+'" data-cd-tab="'+t[0]+'">'+t[1]+'</button>';
  }).join("");

  var bodyHtml = "";
  if(selectedClientTab === "info"){
    var safeInfoWeb = l.website ? window.FG_CORE.safeHttpUrl(l.website.indexOf("http")===0 ? l.website : ("https://" + l.website)) : "";
    var ctArr = Array.isArray(l.contacts) ? l.contacts : [];
    var ctRowsHtml = ctArr.length
      ? ('<div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">' + ctArr.map(function(cItem, cIdx){
          return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 10px;border-radius:8px;background:var(--surface);border:1px solid var(--line);font-size:12.5px">'
            + '<div><b>'+esc(cItem.name||"联系人")+'</b> <span class="meta-pill" style="padding:1px 7px">'+esc(cItem.role||"采购/技术")+'</span>'
            + (cItem.email ? (' · <a target="_blank" rel="noopener noreferrer" href="'+esc(window.FG_PLAYBOOKS_V6 ? window.FG_PLAYBOOKS_V6.buildChromeWebmailUrl(null, { to: cItem.email }) : ("https://mail.google.com/mail/?view=cm&fs=1&to="+encodeURIComponent(cItem.email)))+'">'+esc(cItem.email)+' ↗</a>') : '')
            + (cItem.phone ? (' · '+esc(cItem.phone)) : '')
            + '</div>'
            + '<div style="display:flex;gap:6px">'
            + (cItem.email ? ('<button type="button" class="pill" data-cd-ct-em="'+cIdx+'" style="min-height:26px;padding:2px 8px;font-size:11.5px">写信给TA</button>') : '')
            + '<button type="button" class="pill danger" data-cd-ct-del="'+cIdx+'" style="min-height:26px;padding:2px 8px;font-size:11.5px">移除</button>'
            + '</div></div>';
        }).join("") + '</div>')
      : '<div class="src-ok" style="margin-top:6px;white-space:normal">尚未登记其他决策人（大单常需同时跟进「采购询价 + 技术审图 + 老板拍板」，可在下方追加不覆盖主联系人）。</div>';

    bodyHtml = '<div class="form-grid-4" style="gap:8px">'
      + '<div><label>公司 / 代理名称</label><input type="text" data-cd-f="company" value="'+esc(l.company||"")+'"></div>'
      + '<div><label>档案类型</label><select data-cd-f="leadType"><option value="客户"'+((l.leadType||"客户")==="客户"?' selected':'')+'>海外客户</option><option value="渠道代理"'+(l.leadType==="渠道代理"?' selected':'')+'>渠道代理</option></select></div>'
      + '<div><label>主联系人</label><input type="text" data-cd-f="contact" value="'+esc(l.contact||"")+'" placeholder="姓名 / 职位"></div>'
      + '<div><label>负责人</label><input type="text" data-cd-f="owner" value="'+esc(l.owner||"")+'" placeholder="业务员"></div>'
      + '<div><label>主联系邮箱</label><input type="email" data-cd-f="email" value="'+esc(l.email||"")+'" placeholder="buyer@company.com"></div>'
      + '<div><label>电话 / WhatsApp</label><input type="text" data-cd-f="phone" value="'+esc(l.phone||"")+'" placeholder="+84 ..."></div>'
      + '<div><label>公司官网 '+(safeInfoWeb ? ('<a target="_blank" rel="noopener noreferrer" href="'+esc(safeInfoWeb)+'" style="font-size:11px">↗打开</a>') : '')+'</label><input type="text" data-cd-f="website" value="'+esc(l.website||"")+'" placeholder="https://..."></div>'
      + '<div><label>意向产品</label><input type="text" data-cd-f="product" value="'+esc(l.product||"")+'" placeholder="如 阀门/钢构/电缆"></div>'
      + '</div>'
      + '<div class="detail-box" style="margin-top:10px">'
      + '<div style="font-size:12.5px;font-weight:800;color:var(--brown)">👥 多角色决策链联系人（采购 / 工程技术 / 高管财务，跨端同步不丢失）</div>'
      + '<div class="form-grid-4" style="gap:8px;margin-top:6px">'
      + '<div><input id="cdCtName" type="text" placeholder="姓名（如 Carlos）"></div>'
      + '<div><select id="cdCtRole"><option value="采购负责人">采购负责人 (Procurement)</option><option value="工程/技术总工">工程/技术总工 (Engineering)</option><option value="项目经理">项目经理 (Project Mgr)</option><option value="老板/总经理">老板/总经理 (MD/Owner)</option><option value="单证/财务">单证/财务 (Finance/Logistics)</option></select></div>'
      + '<div><input id="cdCtEmail" type="email" placeholder="邮箱（选填）"></div>'
      + '<div style="display:flex;gap:6px"><input id="cdCtPhone" type="text" placeholder="电话/WhatsApp（选填）" style="flex:1"><button type="button" class="pill primary" data-cd-action="add-contact" style="white-space:nowrap">＋ 添加</button></div>'
      + '</div>'
      + ctRowsHtml
      + '</div>'
      + '<div class="fg-form-footer">'
      + '<button type="button" class="pill" data-cd-action="close">取消</button>'
      + '<button type="button" class="pill primary" data-cd-action="save-info">保存</button>'
      + '</div>';
  } else if(selectedClientTab === "follow"){
    var defNext3 = (window.FG_CORE && typeof window.FG_CORE.computeDefaultNextFollowDate === "function")
      ? window.FG_CORE.computeDefaultNextFollowDate(localDateStr(), 3, l.country)
      : localDateOffsetStr(3);
    var curCadBadge = l.cadenceLabel ? (' <span class="fta-tag" style="margin-left:6px">'+esc(l.cadenceLabel)+'</span>') : '';
    var lossOpts = ["", "价格高于目标价", "交期无法满足", "缺目的国强制认证", "付款条件分歧(赊账/LC)", "客户项目延期或取消", "被当地现货/同行截单", "多轮跟进未回复"];
    var cadBarHtml = '<div class="detail-box" style="margin-top:10px;border-left:3px solid var(--orange)">'
      + '<div style="font-size:12.5px;font-weight:800;color:var(--brown);margin-bottom:6px">⚡ 21 天 5 步开发信打卡（一键记时间线并自动避开目的国周末与停工大假）'+curCadBadge+'</div>'
      + '<div class="pills" style="margin:0">'
      + '<button type="button" class="pill" data-cd-cadence="first" style="min-height:28px;padding:3px 9px;font-size:12px">✓ 已发第1封 → +3天排Day4</button>'
      + '<button type="button" class="pill" data-cd-cadence="followup" style="min-height:28px;padding:3px 9px;font-size:12px">✓ 已发第2封 → +4天排Day8</button>'
      + '<button type="button" class="pill" data-cd-cadence="case" style="min-height:28px;padding:3px 9px;font-size:12px">✓ 已发第3封 → +4天排Day12</button>'
      + '<button type="button" class="pill" data-cd-cadence="logistics" style="min-height:28px;padding:3px 9px;font-size:12px">✓ 已发第4封 → +6天排Day18</button>'
      + '<button type="button" class="pill" data-cd-cadence="breakup" style="min-height:28px;padding:3px 9px;font-size:12px">✓ 已发第5封 → 完成轮次</button>'
      + '</div></div>';
    var tlHtml = tlList.length
      ? ('<div class="tl-list">' + tlList.map(function(t){
          return '<div class="tl-item">'
            + '<div class="tl-head"><span class="meta-pill" style="padding:1px 7px">'+esc(t.channel||"跟进")+'</span><span>'+esc(t.at||t.ts||"")+'</span>'+(t.owner?('<span>· '+esc(t.owner)+'</span>'):'')+'</div>'
            + '<div class="tl-body">'+esc(t.result||t.txt||"")+'</div>'
            + ((t.nextAction || t.nextDate) ? ('<div class="tl-next">下一步：'+esc(t.nextAction||"继续跟进")+(t.nextDate?('（提醒日期：'+esc(t.nextDate)+'）'):'')+'</div>') : '')
            + '</div>';
        }).join("") + '</div>')
      : '<p style="color:var(--muted);font-size:12.5px;margin:8px 0">暂无时间线记录。在上方追加每次联系结果，历史记录将永久按时间顺序留档，不会覆盖。</p>';
    bodyHtml = '<div class="form-grid-4" style="gap:8px">'
      + '<div><label>当前阶段</label><select data-cd-f="stage">'+STATUS_OPTS.map(function(st){ return '<option value="'+st+'"'+(l.stage===st?' selected':'')+'>'+st+'</option>'; }).join("")+'</select></div>'
      + '<div><label>下次跟进日期</label><input type="date" data-cd-f="nextDate" value="'+esc(l.nextDate||"")+'"></div>'
      + '<div><label>线索来源</label><input type="text" data-cd-f="source" value="'+esc(l.source||"")+'"></div>'
      + '<div><label>丢单/搁置原因（复盘统计用）</label><select data-cd-f="lossReason">'+lossOpts.map(function(op){ return '<option value="'+esc(op)+'"'+((l.lossReason||"")===op?' selected':'')+'>'+(op||"— 未丢单 / 正常推进 —")+'</option>'; }).join("")+'</select></div>'
      + '</div>'
      + cadBarHtml
      + '<div class="detail-box" style="margin-top:10px">'
      + '<div style="font-size:12.5px;font-weight:700;color:var(--brown);margin-bottom:6px">追加一条跟进记录（不覆盖历史）</div>'
      + '<div class="form-grid-4" style="gap:8px">'
      + '<div><label>联系渠道</label><select id="cdTlChannel"><option value="邮件">邮件</option><option value="WhatsApp">WhatsApp</option><option value="电话">电话</option><option value="会议/拜访">会议/拜访</option><option value="社媒">社媒</option><option value="展会">展会</option></select></div>'
      + '<div><label>本次联系结果</label><input id="cdTlResult" type="text" placeholder="如：已发正式报价，客户评估交期"></div>'
      + '<div><label>下一步动作</label><input id="cdTlNextAction" type="text" placeholder="如：周四追问技术图纸确认"></div>'
      + '<div><label>更新下次跟进日期</label><input id="cdTlNextDate" type="date" value="'+esc(defNext3)+'"></div>'
      + '</div>'
      + '<div class="pills" style="margin-top:8px"><button type="button" class="pill primary" data-cd-action="add-tl">＋ 追加到跟进时间线</button></div>'
      + '</div>'
      + tlHtml
      + '<div style="margin-top:10px"><label style="display:block;font-size:12px;font-weight:700;color:var(--muted);margin-bottom:4px">置顶摘要备注（客户画像 / 固定偏好，兼容旧数据）</label>'
      + '<textarea data-cd-f="note" style="width:100%;min-height:64px;border:1px solid var(--line);border-radius:10px;padding:8px 10px;background:var(--surface2);color:var(--ink);font-size:13px">'+esc(l.note||"")+'</textarea></div>';
  } else if(selectedClientTab === "dd"){
    var dd = l.ddRecord;
    if(dd){
      var decMap = {
        approved: '<span class="mx-ok">🟢 审核通过（准予报价签约）</span>',
        review: '<span class="mx-warn">🟡 存疑待审核（已锁正式报价）</span>',
        blocked: '<span class="mx-bad">🔴 禁止交易（已硬拦截报价）</span>',
        pending: '<span class="src-ok">⚪ 待风控审核</span>'
      };
      var decBadge = decMap[dd.decision || "pending"] || decMap.pending;
      if(ddStale && ddStale.stale){
        bodyHtml = '<div class="storage-warn-banner" style="margin:0 0 10px">'
          + '<b>主体已变更，需重新核查：</b>当前档案的「' + esc(ddStale.reasons.join("、")) + '」与上次核查主体「' + esc(dd.company||"—") + '」不一致，原核查结论已失效，请勿直接沿用于当前主体报价或签约。'
          + '</div>'
          + '<div class="detail-box" style="margin-top:0;opacity:.85">'
          + '<div style="font-size:12.5px;color:var(--muted);margin-bottom:6px"><b>历史背景核查记录（已失效，仅供追溯）</b> · 核查时间：'+esc(dd.checkedAt||"—")+' ｜ 原主体：'+esc(dd.company||"—")+(dd.domain?(' ('+esc(dd.domain)+')'):'')+'</div>'
          + '<div class="email-box" style="margin-top:0">'+esc(dd.summary||"")+'</div>'
          + '</div>';
      } else {
        bodyHtml = '<div class="detail-box" style="margin-top:0">'
          + '<div style="font-size:13px;margin-bottom:6px"><b>风控审核结论：</b>'+decBadge+' ｜ <b>核查完成度：</b>'+Number(dd.score||0)+'/6 项 ｜ <b>最近时间：</b>'+esc(dd.checkedAt||"—")+'</div>'
          + '<div style="font-size:12.5px;color:var(--muted);margin-bottom:6px">审核/核查人：<b>'+esc(dd.reviewer||"未登记")+'</b> ｜ 证据来源：'+esc(dd.evidence||"未填写")+'</div>'
          + '<div style="font-size:12.5px;color:var(--muted);margin-bottom:8px">核查主体快照：'+esc(dd.company||"—")+(dd.domain?(' ('+esc(dd.domain)+')'):'')+' ｜ 工商注册 '+(dd.regChecked?'<i class="sd-g"></i>已核查':'<i class="sd-n"></i>未核查')+' ｜ OFAC/制裁名单 '+(dd.sancChecked?'<i class="sd-g"></i>已核查':'<i class="sd-n"></i>未核查')+'</div>'
          + '<div class="email-box" style="margin-top:0">'+esc(dd.summary||"")+'</div>'
          + '</div>';
      }
    } else {
      bodyHtml = '<p style="color:var(--muted);font-size:13px;margin:4px 0 8px">该客户尚未保存背景核查记录。点击下方按钮自动带入公司名、官网与邮箱进入「查公司背景」。</p>';
    }
    bodyHtml += '<div class="pills" style="margin-top:8px"><button type="button" class="pill primary" data-cd-action="dd">'+(ddStale && ddStale.stale ? '重新查公司背景' : '去查公司背景')+'</button></div>';
  } else if(selectedClientTab === "email"){
    var phPreview = "";
    if(waUrl){
      phPreview = phInfo.autoAddedCc
        ? ('<div class="flag-note" style="margin:6px 0 0">号码识别：<code>'+esc(phInfo.raw)+'</code> → <b>'+esc(phInfo.formatted)+'</b>（已按 '+esc(CN[l.country]||l.country)+' 补国际区号'+(phInfo.needsConfirm?'，请人工确认':'')+'）</div>')
        : (phInfo.needsConfirm ? ('<div class="flag-note" style="margin:6px 0 0;color:var(--high)">⚠️ 国际号码 <code>'+esc(phInfo.formatted)+'</code> 位数与常规格式不符，打开前请核对区号</div>') : '');
    }
    var clLang = guessLang(l.country) === "es" ? "es" : "en";
    var initClar = (window.FG_CORE && typeof window.FG_CORE.buildInquiryClarification === "function")
      ? window.FG_CORE.buildInquiryClarification({ company: l.company, contact: l.contact || "Procurement Team", prod: l.product || "industrial equipment", missingItems: ["spec","qty","incoterm"], lang: clLang })
      : { tierLabel: "", text: "" };
    bodyHtml = '<p style="color:var(--muted);font-size:13px;margin:4px 0 8px">一键将「'+esc(l.company)+'」的国家、产品与收件邮箱带入开发信生成器，或针对收到的宽泛询盘快速生成专业澄清回复。</p>'
      + '<div class="pills" style="margin-top:4px">'
      + '<button type="button" class="pill primary" data-cd-action="email">带入写开发信</button>'
      + (waUrl ? ('<a class="pill good-btn" target="_blank" rel="noopener" href="'+waUrl+'">打开 WhatsApp ('+esc(phInfo.formatted)+')</a>') : '<span class="src-ok">填写电话后可一键打开 WhatsApp</span>')
      + '</div>' + phPreview
      + '<div class="detail-box" style="margin-top:12px">'
      + '<div style="font-size:12.5px;font-weight:800;color:var(--brown);margin-bottom:6px">⚡ 收到询盘 15 分钟快速分级（A/B/C）与缺项澄清清单生成</div>'
      + '<div class="check-grid" id="cdClarifyChecks">'
      + '<label class="check-pill"><input type="checkbox" value="spec" checked> 缺规格参数/材质/图纸</label>'
      + '<label class="check-pill"><input type="checkbox" value="qty" checked> 缺采购数量/试单或整柜</label>'
      + '<label class="check-pill"><input type="checkbox" value="incoterm" checked> 缺FOB/CIF条款或目的港</label>'
      + '<label class="check-pill"><input type="checkbox" value="cert"> 缺目的国认证/电压频率</label>'
      + '<label class="check-pill"><input type="checkbox" value="enduse"> 缺工况介质/期望交期</label>'
      + '</div>'
      + '<div id="cdClarifyTier" style="margin-top:8px;font-size:12.5px;font-weight:800;color:var(--brown)">'+esc(initClar.tierLabel)+'</div>'
      + '<div class="email-box" id="cdClarifyOut" style="font-size:12.5px;margin-top:6px">'+esc(initClar.text)+'</div>'
      + '<div class="pills" style="margin-top:8px"><button type="button" class="pill primary" data-cd-action="copy-clarify">📋 复制外文澄清确认函</button></div>'
      + '</div>';
  } else if(selectedClientTab === "quote"){
    var todayStr = localDateStr();
    var qHtml = qList.length
      ? ('<div style="margin-top:10px">' + qList.map(function(q, qIdx){
          var expDate = "";
          var isExp = false;
          if(q.date && q.validDays){
            var d0 = new Date(q.date + "T00:00:00");
            if(!isNaN(d0.getTime())){
              d0.setDate(d0.getDate() + (parseInt(q.validDays, 10) || 15));
              expDate = localDateStr(d0);
              isExp = expDate < todayStr;
            }
          }
          var stBadge = expDate
            ? (isExp ? ('<span class="mx-bad">已过期 ('+esc(expDate)+')</span>') : ('<span class="mx-ok">有效至 '+esc(expDate)+'</span>'))
            : ('<span class="src-ok">有效期 '+esc(q.validDays||15)+' 天</span>');
          return '<div class="qv-card">'
            + '<div class="qv-head">'
            + '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span class="action-tag" style="margin:0">'+esc(q.ver||("V"+(qList.length-qIdx)))+'</span><b>'+esc(q.prod||"")+'</b><span class="src-ok">× '+esc(q.qty)+' '+esc(q.unitPlural||"units")+'</span> '+stBadge+'</div>'
            + '<button type="button" class="pill" data-cd-load-q="'+qIdx+'" style="min-height:28px;padding:2px 10px;font-size:12px">载入到报价器</button>'
            + '</div>'
            + '<div class="qv-meta">FOB '+esc(q.port||"")+'：<b>'+esc(q.fobStr||("$"+Number(q.fobUsd||0).toFixed(2)))+'</b>（单价 $'+Number(q.unitFobUsd||0).toFixed(2)+'） ｜ CIF '+esc(q.destPort||q.country||"")+'：<b>'+esc(q.cifStr||("$"+Number(q.cifUsd||0).toFixed(2)))+'</b>（单价 $'+Number(q.unitCifUsd||0).toFixed(2)+'）</div>'
            + '<div class="qv-meta">报价时间：'+esc(q.savedAt||q.date||"—")+' ｜ 汇率：'+esc(q.fx)+' ｜ 毛利：'+esc(q.marginPct)+'% ｜ 核算成本：¥'+Number(q.costRmb||0).toLocaleString("zh-CN")+(q.freightNote?(' ｜ 运费依据：'+esc(q.freightNote)):'')+'</div>'
            + '</div>';
        }).join("") + '</div>')
      : '<p style="color:var(--muted);font-size:12.5px;margin:8px 0">该客户尚无归档报价版本。点击下方「新建 / 归档报价」进入报价器，算完后点「保存报价版本」即可保留 V1/V2/V3 完整快照。</p>';
    bodyHtml = '<div class="pills" style="margin-top:4px">'
      + '<button type="button" class="pill primary" data-cd-action="quote">新建 / 归档报价（自动绑定该客户）</button>'
      + '<button type="button" class="pill" data-cd-action="market">查看该国市场资料</button>'
      + '</div>' + qHtml;
  }

  var qIds = window._lastCrmFilteredIds || [];
  var qPos = qIds.indexOf(l.id);
  var navQueueHtml = qIds.length > 1
    ? ('<button type="button" class="pill" data-cd-nav="prev" style="min-height:30px;padding:3px 9px;font-size:12px" title="切换到列表上一家客户">← 上一家</button>'
      + '<span class="src-ok" style="align-self:center">' + (qPos >= 0 ? (qPos + 1) : 1) + '/' + qIds.length + '</span>'
      + '<button type="button" class="pill" data-cd-nav="next" style="min-height:30px;padding:3px 9px;font-size:12px" title="切换到列表下一家客户">下一家 →</button>')
    : '';
  var tmStripHtml = "";
  if(window.FG_CORE && typeof window.FG_CORE.evaluateCountryContactTiming === "function"){
    var tmC = window.FG_CORE.evaluateCountryContactTiming(l.country);
    var spC = tmC.spec || {};
    var lvC = tmC.level === "red" ? "lv-red" : (tmC.level === "yellow" ? "lv-yellow" : "lv-green");
    tmStripHtml = '<div class="v2-guard-bar ' + lvC + '" style="margin:6px 0 8px;padding:6px 10px">'
      + '<span>' + tmC.dot + ' <b>' + esc(tmC.statusLabel) + '</b>（' + esc(tmC.actionAdvice) + '）</span>'
      + '<span>｜ 机电：<b>' + esc(spC.voltage || "") + '</b> · ' + esc(spC.pipeStd || "") + ' · ' + esc(spC.cert || "") + '</span>'
      + '<span class="src-ok" style="white-space:normal">（目的国通用参考，正式排产/报价请以具体产品适用性及客户图纸/合同为准）</span>'
      + '</div>';
  }

  panel.innerHTML = '<div class="crm-detail-head">'
    + '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">'
    + '<b style="font-size:16px;color:var(--brown)">'+esc(l.company)+'</b>'
    + typeTag
    + '<span class="meta-pill" style="padding:1px 8px">'+esc(CN[l.country]||l.country)+'</span>'
    + dueHtml
    + ddStaleTag
    + '<span class="src-ok">更新：'+esc(l.updated||"—")+'</span>'
    + '</div>'
    + '<div style="display:flex;gap:6px;flex-wrap:wrap">'
    + navQueueHtml
    + '<button type="button" class="pill danger" data-cd-action="delete" style="min-height:30px;padding:3px 10px;font-size:12px">删除档案</button>'
    + '<button type="button" class="pill" data-cd-action="close" style="min-height:30px;padding:3px 10px;font-size:12px">收起详情</button>'
    + '</div></div>'
    + tmStripHtml
    + '<div class="crm-detail-tabs">'+tabBtns+'</div>'
    + bodyHtml;
}

window.openClientDetail = function(id, tabName){
  selectedClientId = id;
  if(tabName) selectedClientTab = tabName;
  renderTools();
  var p = document.getElementById("crmDetailPanel");
  if(p && !p.hidden) setTimeout(function(){ p.scrollIntoView({behavior:"smooth", block:"nearest"}); }, 40);
};

function renderTools(){
  if(currentToolId === "home-workspace" && typeof renderHomeWorkspace === "function") renderHomeWorkspace();
  var cb = document.getElementById("compareBody");
  if(cb){
    if(!compareList.length){
      cb.innerHTML = '<p style="color:var(--muted)">还没有选择对比国家。前往「市场资料 → 146 国市场总表」点开任意国家并点击「加入对比」，最多放 4 个国家并排看。</p>';
    } else {
      var rows = [
        ["进口 · 工业品口径（默认）","indImp","ind"],["进口 HS84+85 全口径","imp","fmt"],["出口 HS84+85","exp","fmt"],
        ["工业品两年增速","growth","g"],["前三大供应国","sup","sup"],["从中国进口","chinaFc","cf"],["中国占比","chinaShare","cs"],
        ["钢材进口（HS72+73）","steel","st"],["钢材自中国占比","steelcs","stcs"],
        ["合规标签","comp","comp"],["未来潜力","potential","pot"],
        ["关税（HS84/85 参考）","tariff"],["与中国自贸协定","fta"],["认证要求","cert"],["付款风险","pay"],["货币 / 语言","curlang","cl"],["主要港口","ports"],
        ["GDP 2024（十亿美元）","gdp"],["物流评分 LPI 2023","lpi"],["平均贸易成本 %","tc"]
      ];
      var h = '<div class="mini-scroll"><table><thead><tr><th>维度</th>'+compareList.map(function(c){
        return '<th>'+esc(CN[c]||c)+' <button class="pill" style="min-height:26px;padding:2px 8px;font-size:11.5px;margin-left:4px" data-act="uncmp" data-c="'+esc(c)+'">移除</button></th>';
      }).join("")+'</tr></thead><tbody>';
      rows.forEach(function(r){
        h += '<tr><td><b>'+r[0]+'</b></td>' + compareList.map(function(c){
          var d = DATA.filter(function(x){return x.country===c;})[0] || {}, t = DETAILS[c] || {}, v = "";
          if(r[2]==="fmt") v = fmt(d[r[1]]) + (d.yr ? (' ('+(d.yr===2025?'2025':'2024*')+')') : '');
          else if(r[2]==="g") v = d.growth==null ? "—" : (d.growth>=0?"+":"")+d.growth.toFixed(1)+"%" + (d.gWin ? " ("+d.gWin+(d.gb==="84"?" · HS84":"")+")" : "");
          else if(r[2]==="pot") v = POT_CN[d.potential]||d.potential||"—";
          else if(r[2]==="comp") v = COMP[c] ? '<span class="comp-tag '+COMP[c].cls+'">'+COMP[c].label+'</span>' : "无制裁/转口标签";
          else if(r[2]==="ind"){ var ii=IND[c]; v = (ii && ii.ind!=null) ? ("$"+ii.ind.toFixed(1)+"bn（"+ii.basis+"·"+(ii.yr===2025?"2025":"2024*")+"）") : ("暂缺工业品口径（全口径参考 "+fmt(d.imp)+"）"); }
          else if(r[2]==="st"){ var sx=STEEL[c]; v = sx ? (fmt(sx.t)+" ("+(sx.y===2025?"2025":sx.y+"*")+")"+(sx.g!=null?" · 两年 "+(sx.g>=0?"+":"")+sx.g.toFixed(1)+"%":"")) : "—"; }
          else if(r[2]==="stcs"){ var sy=STEEL[c]; v = sy&&sy.cs!=null ? sy.cs.toFixed(1)+"%" : "—"; }
          else if(r[2]==="sup") v = SUP[c] ? esc(supText(c)) : "—";
          else if(r[2]==="cf"){ var cc=CHINA[c]; v = cc&&cc.fc!=null ? fmt(cc.fc) : "—"; }
          else if(r[2]==="cs"){ var cc2=CHINA[c]; v = cc2&&cc2.share!=null ? (cc2.shareTxt||(cc2.share.toFixed(1)+"%")) : "—"; }
          else if(r[2]==="cl") v = t.cur ? esc(t.cur+" · "+(t.lang||"")) : "—";
          else if(r[1]==="gdp"||r[1]==="lpi"||r[1]==="tc"){ var mm=MARKET[c]; v = mm&&mm[r[1]]!=null ? String(mm[r[1]]) : "—"; }
          else v = esc(t[r[1]] || "—");
          return '<td>'+v+'</td>';
        }).join("") + '</tr>';
      });
      cb.innerHTML = h + '</tbody></table></div>';
    }
  }

  var fb2 = document.getElementById("followBody");
  var sumEl = document.getElementById("crmCountSummary");
  var q = ((document.getElementById("crmSearch") || {}).value || "").trim().toLowerCase();
  var stf = ((document.getElementById("crmStageFilter") || {}).value || "");

  var totalDue = 0;
  crmLeads.forEach(function(l){ if(followDueInfo(l.nextDate).prio <= 1) totalDue++; });

  var list = crmLeads.filter(function(l){
    var lt = l.leadType || "客户";
    if(activeCrmTypeFilter === "__due__"){
      if(followDueInfo(l.nextDate).prio > 1) return false;
    } else if(activeCrmTypeFilter !== "all" && lt !== activeCrmTypeFilter){
      return false;
    }
    if(stf === "__due__"){
      if(followDueInfo(l.nextDate).prio > 1) return false;
    } else if(stf && l.stage !== stf){
      return false;
    }
    if(q){
      var hay = [l.company, l.country, CN[l.country]||"", l.contact, l.email, l.phone, l.product, l.owner, l.source, l.note, lt].join(" ").toLowerCase();
      if(hay.indexOf(q) < 0) return false;
    }
    return true;
  });

  if(sumEl){
    sumEl.textContent = crmLeads.length
      ? ("显示 " + list.length + " / 共 " + crmLeads.length + " 条" + (totalDue ? (" ｜ 今日/已逾期 " + totalDue + " 条") : ""))
      : "暂无客户档案";
  }

  if(!crmLeads.length){
    window._lastCrmFilteredIds = [];
    fb2.innerHTML = '<p style="color:var(--muted)">还没有客户档案。点上方「＋ 新增客户」，或在招投标商机、地图找客、导表查邮箱、找海外代理中一键存入。</p>';
    selectedClientId = null;
    renderClientDetailPanel();
    return;
  }
  if(!list.length){
    window._lastCrmFilteredIds = [];
    fb2.innerHTML = '<p style="color:var(--muted)">当前筛选条件下无匹配客户，请清空搜索词或切回「全部」。</p>';
    renderClientDetailPanel();
    return;
  }

  var keyedList = list.map(function(l){
    var d = followDueInfo(l.nextDate);
    return { l: l, p: d.prio, nd: l.nextDate || "9999-99-99", upd: l.updated || "" };
  });
  keyedList.sort(function(a, b){
    if(a.p !== b.p) return a.p - b.p;
    if(a.nd !== b.nd) return a.nd < b.nd ? -1 : 1;
    return a.upd === b.upd ? 0 : (b.upd < a.upd ? -1 : 1);
  });
  list = keyedList.map(function(x){ return x.l; });
  window._lastCrmFilteredIds = list.map(function(x){ return x.id; });

  var lim = window._crmShowLimit || 200;
  var displayList = list.length > lim ? list.slice(0, lim) : list;
  var moreTrHtml = list.length > lim
    ? ('<tr class="crm-more-tr"><td colspan="6" style="text-align:center;padding:12px;background:var(--surface2)">当前极速显示前 <b>'+lim+'</b> / 共 <b>'+list.length+'</b> 条匹配档案（上方搜索框实时检索全量 '+crmLeads.length+' 条） '
      + '<button type="button" class="pill" data-crm-more="500" style="min-height:28px;padding:3px 10px;font-size:12px;margin-left:6px">再加载 500 条</button> '
      + '<button type="button" class="pill" data-crm-more="all" style="min-height:28px;padding:3px 10px;font-size:12px">展开全部</button></td></tr>')
    : '';

  var rowsHtml = displayList.map(function(l){
    var due = followDueInfo(l.nextDate);
    var cadSub = l.cadenceLabel ? ('<div class="src-ok" style="margin-top:2px">'+esc(l.cadenceLabel)+'</div>') : '';
    var dueCell = (due.label ? ('<span class="'+due.cls+'">'+esc(due.label)+'</span>') : '<span class="src-ok">未设提醒</span>') + cadSub;
    var typeTag = (l.leadType === "渠道代理") ? ' <span class="action-tag" style="margin-left:4px">代理</span>' : '';
    var isSel = selectedClientId === l.id;
    return '<tr class="crm-row-tr'+(isSel?' selected':'')+'" data-crm-open="'+esc(l.id)+'">'
      + '<td><b>'+esc(l.company)+'</b>'+typeTag+(l.product ? ('<div class="src-ok">'+esc(l.product.slice(0,28))+'</div>') : '')+'</td>'
      + '<td>'+esc(CN[l.country]||l.country)+'</td>'
      + '<td><span class="meta-pill" style="padding:1px 8px">'+esc(l.stage||"跟进中")+'</span></td>'
      + '<td>'+dueCell+'</td>'
      + '<td>'+esc(l.owner||"—")+'</td>'
      + '<td style="white-space:nowrap">'
      + '<button class="pill" type="button" data-crm-open="'+esc(l.id)+'" style="min-height:28px;padding:2px 9px;font-size:12px">'+(isSel?'详情已开':'查看详情')+'</button> '
      + '<button class="pill" type="button" data-crm-em="'+esc(l.id)+'" style="min-height:28px;padding:2px 9px;font-size:12px">写信</button> '
      + '<button class="pill" type="button" data-crm-dd="'+esc(l.id)+'" style="min-height:28px;padding:2px 9px;font-size:12px">查背景</button>'
      + '</td></tr>';
  }).join("") + moreTrHtml;

  fb2.innerHTML = '<div class="crm-table-wrap"><table>'
    + '<thead><tr><th>公司名称</th><th>国家</th><th>阶段</th><th>下次跟进</th><th>负责人</th><th>操作</th></tr></thead>'
    + '<tbody>'+rowsHtml+'</tbody></table></div>';
  renderClientDetailPanel();
  if(typeof window._fgV6OnToolsRendered === "function"){
    try { window._fgV6OnToolsRendered(crmLeads); } catch(_v6e){}
  }
}

window._fgV6GetLocalLeads = function(){ return crmLeads || []; };
window._fgV6QuickTriageLocal = function(leadId, action, reason){
  var l = findLeadById(leadId);
  if(!l) return false;
  var map = {
    follow_up: { stage: "待开发", days: 2 },
    contacted: { stage: "已建联", days: 3 },
    interested: { stage: "有意向", days: 2 },
    in_progress: { stage: "推进中", days: 3 },
    quoted: { stage: "已报价", days: 4 },
    won: { stage: "已成交", days: 14 },
    no_intent: { stage: "无意向", days: 0 },
    plan_b: { stage: "Plan B 备选", days: 90, planB: true },
    direct_peer: { stage: "同行过滤", days: 0, peerClass: "direct_peer" },
    potential_partner: { stage: "潜在合作方", days: 14, peerClass: "potential_partner" }
  };
  var sp = map[action];
  if(!sp) return false;
  l.stage = sp.stage;
  l._v6Meta = Object.assign({}, l._v6Meta || {});
  if(sp.peerClass) l._v6Meta.peer_class = sp.peerClass;
  if(sp.planB){
    var wake = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
    l._v6Meta.plan_b_wake_at = wake;
    l.nextDate = wake;
  } else if(sp.days > 0){
    l.nextDate = new Date(Date.now() + sp.days * 86400000).toISOString().slice(0, 10);
    if(action === "interested" || action === "in_progress" || action === "quoted" || action === "won") l._v6Meta.plan_b_wake_at = "";
  } else {
    l.nextDate = "";
  }
  if(reason){
    l._v6Meta.triage_reason = reason;
    l.note = [l.note || "", "[" + new Date().toISOString().slice(0, 10) + " · " + sp.stage + "] " + reason].filter(Boolean).join("\n").slice(-1500);
  }
  if(typeof appendTimelineEntry === "function"){
    appendTimelineEntry(l, { channel: "一键分流", owner: l.owner || "业务员", result: "标记为「" + sp.stage + "」" + (reason ? (" — " + reason) : "") });
  }
  if(typeof saveSingleLead === "function"){
    saveSingleLead(l).then(function(){ renderTools(); if(typeof renderHomeWorkspace === "function") renderHomeWorkspace(); });
  } else {
    renderTools();
  }
  return true;
};

function findLeadById(id){
  for(var i=0; i<crmLeads.length; i++){ if(crmLeads[i].id === id) return crmLeads[i]; }
  return null;
}

var _crmSmartExtra = null;
var btnToggleAdd = document.getElementById("btnToggleAddClient");
if(btnToggleAdd){
  btnToggleAdd.addEventListener("click", function(){
    var box = document.getElementById("crmAddBox");
    if(!box) return;
    box.hidden = !box.hidden;
    if(!box.hidden){ var inp = document.getElementById("crmNewComp"); if(inp) inp.focus(); }
  });
}
var btnCrmCancel = document.getElementById("btnCrmAddCancel");
if(btnCrmCancel){
  btnCrmCancel.addEventListener("click", function(){
    var box = document.getElementById("crmAddBox");
    if(box) box.hidden = true;
    _crmSmartExtra = null;
  });
}
var btnCrmSmart = document.getElementById("btnCrmSmartPaste");
var inpCrmSmart = document.getElementById("crmSmartPasteInp");
function applyCrmSmartPaste(){
  if(!inpCrmSmart || !window.FG_CORE || typeof window.FG_CORE.parseSmartBusinessCard !== "function") return;
  var raw = (inpCrmSmart.value || "").trim();
  if(!raw){ showToast("请先粘贴客户签名、名片或 WhatsApp 文本"); inpCrmSmart.focus(); return; }
  var p = window.FG_CORE.parseSmartBusinessCard(raw);
  if(!p.company && !p.email && !p.phone && !p.contact){
    showToast("未识别出有效的公司、邮箱或电话，请补充粘贴完整信息");
    return;
  }
  /* P1-1: 先清空旧表单字段再写入本次拆解结果，防止客户资料串行 */
  document.getElementById("crmNewComp").value = p.company || "";
  document.getElementById("crmNewContact").value = p.contact || p.email || p.phone || "";
  var prClear = document.getElementById("crmNewProd");
  if(prClear) prClear.value = "";
  if(p.country && window.FG_GEO) window.FG_GEO.selectOrAppendCountry(document.getElementById("crmNewCountry"), p.country, false);
  _crmSmartExtra = {
    company: p.company || "",
    contact: p.contact || "",
    email: p.email || "",
    phone: p.phone || "",
    website: p.website || ""
  };
  inpCrmSmart.value = "";
  showToast("⚡ 已清空旧值并拆解名片：「" + (p.company || p.contact || p.email || p.phone) + "」，确认无误点击「保存建档」即可");
}
if(btnCrmSmart) btnCrmSmart.addEventListener("click", applyCrmSmartPaste);
if(inpCrmSmart) inpCrmSmart.addEventListener("keydown", function(ev){
  if(ev.key === "Enter"){ ev.preventDefault(); applyCrmSmartPaste(); }
});

document.getElementById("btnCrmAdd").addEventListener("click", function(){
  var compEl = document.getElementById("crmNewComp");
  var cEl = document.getElementById("crmNewCountry");
  var ctEl = document.getElementById("crmNewContact");
  var prEl = document.getElementById("crmNewProd");
  var tpEl = document.getElementById("crmNewType");
  var comp = (compEl.value || "").trim();
  if(!comp){ showToast("请先填写公司名或代理姓名"); compEl.focus(); return; }
  var rawCt = (ctEl.value || "").trim();
  var em = (_crmSmartExtra && _crmSmartExtra.email) || "";
  var ph = (_crmSmartExtra && _crmSmartExtra.phone) || "";
  var web = (_crmSmartExtra && _crmSmartExtra.website) || "";
  var cont = (_crmSmartExtra && _crmSmartExtra.contact) || "";
  if(rawCt){
    if(rawCt.indexOf("@") > 0) em = rawCt;
    else if(rawCt.replace(/[^\d]/g,"").length >= 7) ph = rawCt;
    else cont = rawCt;
  }
  var created = window.addCustomerToCrm({
    company: comp,
    country: cEl.value || "Vietnam",
    leadType: tpEl ? tpEl.value : "客户",
    contact: cont, email: em, phone: ph, website: web,
    product: (prEl.value || "").trim(),
    source: "手动建档"
  });
  _crmSmartExtra = null;
  compEl.value = ""; ctEl.value = ""; prEl.value = "";
  var addBox = document.getElementById("crmAddBox");
  if(addBox) addBox.hidden = true;
  if(created){ selectedClientId = created.id; selectedClientTab = "info"; renderTools(); }
});

var crmTypePills = document.getElementById("crmTypePills");
if(crmTypePills){
  crmTypePills.addEventListener("click", function(e){
    var b = e.target.closest("button[data-crmtype]"); if(!b) return;
    activeCrmTypeFilter = b.getAttribute("data-crmtype");
    window._crmShowLimit = 200;
    crmTypePills.querySelectorAll("button").forEach(function(x){ x.setAttribute("aria-pressed", x===b ? "true" : "false"); });
    renderTools();
  });
}
["crmSearch","crmStageFilter"].forEach(function(id){
  var el = document.getElementById(id);
  if(el){
    el.addEventListener("input", function(){ window._crmShowLimit = 200; renderTools(); });
    el.addEventListener("change", function(){ window._crmShowLimit = 200; renderTools(); });
  }
});
var btnCrmSearchGo = document.getElementById("btnCrmSearchGo");
if(btnCrmSearchGo){
  btnCrmSearchGo.addEventListener("click", function(){
    window._crmShowLimit = 200;
    renderTools();
    var sumTxt = (document.getElementById("crmCountSummary") || {}).textContent || "";
    showToast(sumTxt ? ("查询完成：" + sumTxt) : "已更新客户列表");
  });
}
var btnCrmSearchReset = document.getElementById("btnCrmSearchReset");
if(btnCrmSearchReset){
  btnCrmSearchReset.addEventListener("click", function(){
    var sInp = document.getElementById("crmSearch");
    var stSel = document.getElementById("crmStageFilter");
    if(sInp) sInp.value = "";
    if(stSel) stSel.value = "";
    activeCrmTypeFilter = "all";
    window._crmShowLimit = 200;
    if(crmTypePills){
      crmTypePills.querySelectorAll("button").forEach(function(x){
        x.setAttribute("aria-pressed", x.getAttribute("data-crmtype") === "all" ? "true" : "false");
      });
    }
    renderTools();
    showToast("已重置客户筛选条件");
  });
}

document.getElementById("compareBody").addEventListener("click", function(e){
  var b = e.target.closest("button[data-act='uncmp']"); if(!b) return;
  var c = b.getAttribute("data-c");
  compareList = compareList.filter(function(x){ return x!==c; });
  saveCompareOnly(); renderTools(); showToast("已从对比中移除「"+(CN[c]||c)+"」");
});
document.getElementById("followBody").addEventListener("click", function(e){
  var moreB = e.target.closest("button[data-crm-more]");
  if(moreB){
    var mv = moreB.getAttribute("data-crm-more");
    window._crmShowLimit = mv === "all" ? 1000000 : ((window._crmShowLimit || 200) + (parseInt(mv, 10) || 500));
    renderTools();
    return;
  }
  var emB = e.target.closest("button[data-crm-em]");
  if(emB){
    var l1 = findLeadById(emB.getAttribute("data-crm-em"));
    if(l1 && typeof window.loadIntoEmailGen === "function"){
      var nextStepOpt = (l1.cadenceStep && l1.cadenceStep !== "done") ? l1.cadenceStep : "first";
      window.loadIntoEmailGen(l1.country, guessLang(l1.country), l1.product || "", l1.company, l1.email || "", { emType: nextStepOpt, clientId: l1.id, contact: l1.contact || "" });
    }
    return;
  }
  var ddB = e.target.closest("button[data-crm-dd]");
  if(ddB){
    var l2 = findLeadById(ddB.getAttribute("data-crm-dd"));
    if(l2 && typeof window.loadIntoDd === "function"){
      if(typeof window.setActiveClientContext === "function") window.setActiveClientContext(l2);
      window.loadIntoDd(l2.country, l2.company, l2.website || "", l2.email || "");
    }
    return;
  }
  var op = e.target.closest("[data-crm-open]");
  if(op){
    var id = op.getAttribute("data-crm-open");
    selectedClientId = (selectedClientId === id && op.tagName === "BUTTON") ? null : id;
    renderTools();
  }
});

var cdPanel = document.getElementById("crmDetailPanel");
if(cdPanel){
  cdPanel.addEventListener("click", function(e){
    var navBtn = e.target.closest("[data-cd-nav]");
    if(navBtn && selectedClientId){
      var qIds2 = window._lastCrmFilteredIds || [];
      var curPos = qIds2.indexOf(selectedClientId);
      if(curPos >= 0 && qIds2.length > 1){
        var dir = navBtn.getAttribute("data-cd-nav") === "prev" ? -1 : 1;
        var nxtIdx = (curPos + dir + qIds2.length) % qIds2.length;
        selectedClientId = qIds2[nxtIdx];
        renderTools();
      }
      return;
    }
    var tb = e.target.closest("[data-cd-tab]");
    if(tb){ selectedClientTab = tb.getAttribute("data-cd-tab"); renderClientDetailPanel(); return; }
    var cadBtn = e.target.closest("[data-cd-cadence]");
    if(cadBtn && selectedClientId && typeof window.advanceLeadCadence === "function"){
      window.advanceLeadCadence(selectedClientId, cadBtn.getAttribute("data-cd-cadence"));
      return;
    }
    var ctEmBtn = e.target.closest("[data-cd-ct-em]");
    if(ctEmBtn && selectedClientId){
      var lCtE = findLeadById(selectedClientId);
      var ctItemE = lCtE && Array.isArray(lCtE.contacts) ? lCtE.contacts[+ctEmBtn.getAttribute("data-cd-ct-em")] : null;
      if(lCtE && ctItemE && typeof window.loadIntoEmailGen === "function"){
        window.loadIntoEmailGen(lCtE.country, guessLang(lCtE.country), lCtE.product || "", lCtE.company, ctItemE.email || "", { clientId: lCtE.id, contact: ctItemE.name || "" });
      }
      return;
    }
    var ctDelBtn = e.target.closest("[data-cd-ct-del]");
    if(ctDelBtn && selectedClientId){
      var lCtD = findLeadById(selectedClientId);
      var delIdx = +ctDelBtn.getAttribute("data-cd-ct-del");
      if(lCtD && Array.isArray(lCtD.contacts) && lCtD.contacts[delIdx]){
        lCtD.contacts.splice(delIdx, 1);
        lCtD.updated = localDateStr();
        lCtD.updatedAt = Date.now();
        saveSingleLead(lCtD);
        renderClientDetailPanel();
      }
      return;
    }
    var lq = e.target.closest("[data-cd-load-q]");
    if(lq){
      var l0 = selectedClientId ? findLeadById(selectedClientId) : null;
      var qIdx = parseInt(lq.getAttribute("data-cd-load-q"), 10);
      if(l0 && Array.isArray(l0.quotes) && l0.quotes[qIdx] && typeof window.loadIntoCalc === "function"){
        window.loadIntoCalc(l0.country, l0.quotes[qIdx].prod || l0.product || "", l0.id, l0.quotes[qIdx]);
      }
      return;
    }
    var act = e.target.closest("[data-cd-action]");
    if(!act) return;
    var a = act.getAttribute("data-cd-action");
    var l = selectedClientId ? findLeadById(selectedClientId) : null;
    if(a === "close"){ selectedClientId = null; renderTools(); return; }
    if(!l) return;
    if(a === "save-info"){
      if(cdPanel){
        cdPanel.querySelectorAll("[data-cd-f]").forEach(function(inp){
          var f = inp.getAttribute("data-cd-f");
          if(f) l[f] = inp.value;
        });
      }
      l.updated = localDateStr();
      l.updatedAt = Date.now();
      saveSingleLead(l).then(function(){
        renderTools();
        if(typeof renderHomeWorkspace === "function") renderHomeWorkspace();
        showToast("✅ 已保存客户「" + (l.company || "") + "」资料");
      });
      return;
    }
    if(a === "add-contact"){
      var nm = ((document.getElementById("cdCtName") || {}).value || "").trim();
      var rl = ((document.getElementById("cdCtRole") || {}).value || "采购负责人").trim();
      var em = ((document.getElementById("cdCtEmail") || {}).value || "").trim();
      var ph = ((document.getElementById("cdCtPhone") || {}).value || "").trim();
      if(!nm && !em && !ph){ showToast("请至少填写联系人姓名、邮箱或电话中的一项"); return; }
      if(!Array.isArray(l.contacts)) l.contacts = [];
      l.contacts.push({
        ctId: window.FG_CORE.genStableId("ct"),
        name: nm || (em ? em.split("@")[0] : "联系人"),
        role: rl,
        email: em,
        phone: ph
      });
      l.updated = localDateStr();
      l.updatedAt = Date.now();
      saveSingleLead(l);
      renderClientDetailPanel();
      showToast("已添加决策链联系人：「" + (nm || em) + "」");
      return;
    }
    if(a === "copy-clarify"){
      var clTxt = (document.getElementById("cdClarifyOut") || {}).textContent || "";
      if(clTxt && navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(clTxt).then(function(){ showToast("已复制外文询盘澄清确认函"); });
      } else if(clTxt){
        var ta = document.createElement("textarea"); ta.value = clTxt; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta);
        showToast("已复制外文询盘澄清确认函");
      }
      return;
    }
    if(a === "add-tl"){
      var ch = (document.getElementById("cdTlChannel") || {}).value || "跟进";
      var res = ((document.getElementById("cdTlResult") || {}).value || "").trim();
      var nxtA = ((document.getElementById("cdTlNextAction") || {}).value || "").trim();
      var nxtD = ((document.getElementById("cdTlNextDate") || {}).value || "").trim();
      if(!res){ showToast("请先填写本次联系结果"); var rEl = document.getElementById("cdTlResult"); if(rEl) rEl.focus(); return; }
      if(nxtD) l.nextDate = nxtD;
      appendTimelineEntry(l, {channel:ch, result:res, nextAction:nxtA, nextDate:nxtD});
      saveSingleLead(l); renderTools(); render();
      showToast("已追加跟进记录到「" + l.company + "」时间线");
      return;
    }
    if(a === "dd" && typeof window.loadIntoDd === "function"){ window.loadIntoDd(l.country, l.company, l.website||"", l.email||""); return; }
    if(a === "email" && typeof window.loadIntoEmailGen === "function"){
      var nextStepOpt2 = (l.cadenceStep && l.cadenceStep !== "done") ? l.cadenceStep : "first";
      window.loadIntoEmailGen(l.country, guessLang(l.country), l.product||"", l.company, l.email||"", { emType: nextStepOpt2 });
      return;
    }
    if(a === "quote" && typeof window.loadIntoCalc === "function"){ window.loadIntoCalc(l.country, l.product||"", l.id); return; }
    if(a === "market"){ jumpToCountry(l.country); return; }
    if(a === "delete"){
      if(confirm("确定将档案「" + l.company + "」移入回收站吗？（支持完整软删除与随时恢复，不截断历史记录）")){
        var delLead = JSON.parse(JSON.stringify(l));
        crmLeads = crmLeads.filter(function(x){ return x.id !== l.id; });
        selectedClientId = null;
        moveLeadToTrash(delLead, "客户详情手动移入回收站");
        renderTools(); render();
        if(typeof renderTrashPanel === "function") renderTrashPanel();
        showToast("已移入回收站：「" + delLead.company + "」", {
          label: "撤销恢复",
          onClick: function(){ restoreLeadFromTrashById(delLead.id); }
        });
      }
    }
  });
  function onCdFieldChange(e){
    if(e.target && e.target.closest("#cdClarifyChecks") && selectedClientId && window.FG_CORE && typeof window.FG_CORE.buildInquiryClarification === "function"){
      var lCl = findLeadById(selectedClientId);
      if(lCl){
        var checkedMissing = Array.from(document.querySelectorAll("#cdClarifyChecks input:checked")).map(function(cb){ return cb.value; });
        var clRes = window.FG_CORE.buildInquiryClarification({
          company: lCl.company,
          contact: lCl.contact || "Procurement Team",
          prod: lCl.product || "industrial equipment",
          missingItems: checkedMissing,
          lang: guessLang(lCl.country) === "es" ? "es" : "en"
        });
        var tEl = document.getElementById("cdClarifyTier");
        var oEl = document.getElementById("cdClarifyOut");
        if(tEl) tEl.textContent = clRes.tierLabel;
        if(oEl) oEl.textContent = clRes.text;
        lCl.inquiryTier = clRes.tier;
        saveSingleLead(lCl);
      }
      return;
    }
    var field = e.target.getAttribute("data-cd-f");
    if(!field || !selectedClientId) return;
    var l = findLeadById(selectedClientId);
    if(!l) return;
    l[field] = e.target.value;
    l.updated = localDateStr();
    l.updatedAt = Date.now();
    saveSingleLead(l);
    if(e.type === "change"){
      var stInfo = isDdRecordStale(l);
      if(stInfo && stInfo.stale && /^(company|website|email|country)$/.test(field)){
        showToast("主体信息已变更，原背景核查结论已失效，请重新核查");
      }
      if(typeof window.refreshQuoteDdGate === "function") window.refreshQuoteDdGate();
      renderTools(); render();
    }
  }
  cdPanel.addEventListener("input", onCdFieldChange);
  cdPanel.addEventListener("change", onCdFieldChange);
}

var trashPage = 1;
function renderTrashPanel(){
  var box = document.getElementById("crmTrashBox");
  var tc = document.getElementById("crmTrashCount");
  if(tc) tc.textContent = String(crmTrash.length);
  if(!box || box.hidden) return;
  if(!crmTrash.length){
    box.innerHTML = '<div style="font-size:12.5px;color:var(--muted)">回收站为空。删除客户档案后将在此完整保留软删除记录（含删除时间、操作人与原因，无 50 条截断限制），随时可无损恢复。</div>';
    return;
  }
  var pageSize = 50;
  var totalPages = Math.max(1, Math.ceil(crmTrash.length / pageSize));
  if(trashPage > totalPages) trashPage = totalPages;
  if(trashPage < 1) trashPage = 1;
  var startIdx = (trashPage - 1) * pageSize;
  var pageItems = crmTrash.slice(startIdx, startIdx + pageSize);

  var pagerHtml = totalPages > 1
    ? ('<div style="display:flex;align-items:center;gap:8px;margin-top:8px;font-size:12px">'
      + '<button type="button" class="pill" data-trash-page="'+(trashPage-1)+'"'+(trashPage<=1?' disabled':'')+' style="min-height:26px;padding:2px 8px">上一页</button>'
      + '<span>第 '+trashPage+' / '+totalPages+' 页（共 '+crmTrash.length+' 条软删除记录）</span>'
      + '<button type="button" class="pill" data-trash-page="'+(trashPage+1)+'"'+(trashPage>=totalPages?' disabled':'')+' style="min-height:26px;padding:2px 8px">下一页</button>'
      + '</div>')
    : '';

  box.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">'
    + '<b style="font-size:13px;color:var(--brown)">回收站（完整软删除留痕 · 共 '+crmTrash.length+' 条）</b>'
    + '<button type="button" class="pill danger" data-trash-empty="1" style="min-height:26px;padding:2px 9px;font-size:11.5px">彻底清空回收站</button>'
    + '</div>'
    + pageItems.map(function(item){
        var ld = item.lead || item || {};
        var lid = ld.id || "";
        return '<div class="due-item" style="padding:7px 10px;margin-top:6px">'
          + '<div><b>'+esc(ld.company||"")+'</b> <span class="src-ok">('+esc(CN[ld.country]||ld.country||"")+') · 删除于 '+esc(item.deletedAtStr||ld.deletedAtStr||"")+(item.deletedBy||ld.deletedBy?(' · 操作人：'+esc(item.deletedBy||ld.deletedBy)):'')+(item.deleteReason||ld.deleteReason?(' · '+esc(item.deleteReason||ld.deleteReason)):'')+'</span></div>'
          + '<div style="display:flex;gap:6px"><button type="button" class="pill primary" data-trash-restore-id="'+esc(lid)+'" style="min-height:26px;padding:2px 9px;font-size:11.5px">恢复档案</button>'
          + '<button type="button" class="pill" data-trash-purge-id="'+esc(lid)+'" style="min-height:26px;padding:2px 8px;font-size:11.5px">彻底删除</button></div>'
          + '</div>';
      }).join("")
    + pagerHtml;
}
window.renderTrashPanel = renderTrashPanel;

function renderSnapshotPanel(){
  var box = document.getElementById("crmSnapBox");
  var sc = document.getElementById("crmSnapCount");
  if(sc) sc.textContent = String((crmSnapshots || []).length);
  if(!box || box.hidden) return;
  var header = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">'
    + '<b style="font-size:13px;color:var(--brown)">本地事务保护快照（含有效客户、回收站与合规台账，支持一键无损回滚）</b>'
    + '<button type="button" class="pill primary" data-snap-create="1" style="min-height:26px;padding:2px 10px;font-size:11.5px">＋ 立即创建手动快照</button>'
    + '</div>';
  if(!crmSnapshots || !crmSnapshots.length){
    box.innerHTML = header + '<div style="font-size:12.5px;color:var(--muted)">暂无历史快照。在执行「清空客户列表」或「从备份文件恢复」前，系统会自动先保存一份保护快照；您也可随时点击右上角手动创建快照。</div>';
    return;
  }
  box.innerHTML = header + crmSnapshots.map(function(sn){
    return '<div class="due-item" style="padding:7px 10px;margin-top:6px">'
      + '<div><b>'+esc(sn.reason||"保护快照")+'</b> <span class="src-ok">· 创建时间：'+esc(sn.createdAtStr||"")+' · 有效客户 '+Number(sn.activeCount||0)+' 条 / 回收站 '+Number(sn.deletedCount||0)+' 条 / 合规台账 '+Number(sn.complianceCount||0)+' 条</span></div>'
      + '<div style="display:flex;gap:6px"><button type="button" class="pill good-btn" data-snap-restore="'+esc(sn.snapId)+'" style="min-height:26px;padding:2px 10px;font-size:11.5px">↺ 一键回滚到此快照</button></div>'
      + '</div>';
  }).join("");
}
window.renderSnapshotPanel = renderSnapshotPanel;

var btnToggleTrash = document.getElementById("btnToggleTrash");
if(btnToggleTrash){
  btnToggleTrash.addEventListener("click", function(){
    var box = document.getElementById("crmTrashBox");
    if(!box) return;
    box.hidden = !box.hidden;
    renderTrashPanel();
  });
}
var btnToggleSnap = document.getElementById("btnToggleSnap");
if(btnToggleSnap){
  btnToggleSnap.addEventListener("click", function(){
    var box = document.getElementById("crmSnapBox");
    if(!box) return;
    box.hidden = !box.hidden;
    renderSnapshotPanel();
  });
}

var trashBoxEl = document.getElementById("crmTrashBox");
if(trashBoxEl){
  trashBoxEl.addEventListener("click", function(e){
    var bPg = e.target.closest("button[data-trash-page]");
    if(bPg){
      trashPage = parseInt(bPg.getAttribute("data-trash-page"), 10) || 1;
      renderTrashPanel();
      return;
    }
    var bR = e.target.closest("button[data-trash-restore-id]");
    if(bR){ restoreLeadFromTrashById(bR.getAttribute("data-trash-restore-id")); return; }
    var bP = e.target.closest("button[data-trash-purge-id]");
    if(bP){
      var pid = bP.getAttribute("data-trash-purge-id");
      if(pid && window.FG_STORE){
        window.FG_STORE.purgeSoftDeletedLead(pid).then(function(){
          return reloadCrmFromStore();
        }).then(function(){
          showToast("已从本地库彻底清除该条记录");
        }).catch(function(err){
          showStorageError(err && err.message ? err.message : "彻底删除失败");
        });
      }
      return;
    }
    var bE = e.target.closest("button[data-trash-empty]");
    if(bE && confirm("确定彻底清空回收站中的 " + crmTrash.length + " 条记录吗？系统将先自动创建一份安全快照，随后清除回收站记录。")){
      window.FG_STORE.createSnapshot("彻底清空回收站前保护快照").then(function(){
        return window.FG_STORE.emptyTrash();
      }).then(function(){
        return reloadCrmFromStore();
      }).then(function(){
        showToast("已清空回收站（如需紧急找回可在「快照回滚」恢复）");
      }).catch(function(err){
        showStorageError(err && err.message ? err.message : "清空回收站失败");
      });
    }
  });
}

var snapBoxEl = document.getElementById("crmSnapBox");
if(snapBoxEl){
  snapBoxEl.addEventListener("click", function(e){
    var bCreate = e.target.closest("button[data-snap-create]");
    if(bCreate){
      window.FG_STORE.createSnapshot("手动备份快照（" + crmLeads.length + " 条客户 / " + complianceLogs.length + " 条合规）").then(function(){
        return reloadCrmFromStore();
      }).then(function(){
        updateSaveBackupStatus(true);
        showToast("已创建本地事务快照（含客户、回收站与合规台账）");
      }).catch(function(err){
        showStorageError(err && err.message ? err.message : "创建快照失败");
      });
      return;
    }
    var bRest = e.target.closest("button[data-snap-restore]");
    if(bRest){
      var sid = bRest.getAttribute("data-snap-restore");
      if(!sid) return;
      if(!confirm("确定回滚至该时间点的完整快照吗？回滚前会自动保存当前状态快照，确保双向可逆。")) return;
      window.FG_STORE.createSnapshot("执行快照回滚前自动备份").then(function(){
        return window.FG_STORE.restoreSnapshot(sid);
      }).then(function(res){
        selectedClientId = null;
        return reloadCrmFromStore().then(function(){ return res; });
      }).then(function(res){
        updateSaveBackupStatus(true);
        showToast("已成功回滚至快照：恢复有效客户 " + res.restoredActive + " 条 / 回收站 " + Number(res.restoredTrash || 0) + " 条 / 合规台账 " + Number(res.restoredCompliance || 0) + " 条");
      }).catch(function(err){
        showStorageError(err && err.message ? err.message : "快照回滚失败");
      });
    }
  });
}

function downloadFile(name, text, mime){
  var blob = new Blob([text], {type:mime});
  var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 2000);
}
function qCsv(s){
  var str = String(s == null ? "" : s);
  if(/^[=+\-@\t\r]/.test(str)) str = "'" + str;
  return '"' + str.replace(/"/g, '""') + '"';
}
window.qCsv = qCsv;
function exportFiltered(){
  var rows = filtered();
  var lines = ["国家,英文,地区,数据年份,进口工业品口径_百万美元,计价基础,进口全口径_百万美元,出口HS84+85_百万美元,工业品两年增速%,从中国进口_百万美元,中国占比%,从中国CAGR%,钢材进口HS72+73_百万美元,钢材数据年份,钢材两年增速%,钢材自中国_百万美元,钢材中国占比%,合规标签,潜力,关税参考,与中国自贸协定,认证要求,付款风险,货币,语言,主要港口,跟进客户数,最近跟进日期,客户汇总"];
  rows.forEach(function(d){
    var t=DETAILS[d.country]||{}, ch=CHINA[d.country]||{}, cp=COMP[d.country], idr=IND[d.country], cL=leadsForCountry(d.country);
    var nextDt = cL.map(function(x){ return x.nextDate; }).filter(Boolean).sort()[0] || "";
    var summary = cL.map(function(x){ return x.company + "(" + x.stage + ")"; }).join("; ");
    lines.push([
      qCsv(CN[d.country]||d.country), qCsv(d.country), qCsv(REGION_CN[d.region]||d.region), d.yr||2024,
      idr?Math.round(idr.ind*1000):"", idr?idr.basis:"", d.imp==null?"":d.imp, d.exp==null?"":d.exp, d.growth==null?"":d.growth,
      ch.fc==null?"":ch.fc, ch.share==null?"":ch.share, ch.cagr==null?"":ch.cagr,
      (function(x){ return x ? [x.t, x.y, x.g==null?"":x.g, x.cn==null?"":x.cn, x.cs==null?"":x.cs].join(",") : ",,,,"; })(STEEL[d.country]),
      qCsv(cp?cp.label:""), qCsv(POT_CN[d.potential]||d.potential),
      qCsv(t.tariff||""), qCsv(t.fta||""), qCsv(t.cert||""), qCsv(t.pay||""), qCsv(t.cur||""), qCsv(t.lang||""), qCsv(t.ports||""),
      cL.length || "", qCsv(nextDt), qCsv(summary)
    ].join(","));
  });
  downloadFile("friesgo-国家筛选表.csv", "\ufeff"+lines.join("\n"), "text/csv;charset=utf-8");
  showToast("已触发 "+rows.length+" 个国家 CSV 下载（请在浏览器下载栏确认保存）");
}
function exportFollow(){
  if(!crmLeads.length){ showToast("客户列表为空，请先建档或导入客户"); return; }
  var lines = ["客户公司,档案类型,国家,英文国家,跟进阶段,下次跟进日期,提醒状态,负责人,意向产品,联系人,邮箱,电话_WhatsApp,官网,来源,备注,更新日期"];
  crmLeads.forEach(function(l){
    var due = followDueInfo(l.nextDate);
    lines.push([
      qCsv(l.company), qCsv(l.leadType||"客户"), qCsv(CN[l.country]||l.country), qCsv(l.country), qCsv(l.stage),
      qCsv(l.nextDate||""), qCsv(due.label||""), qCsv(l.owner||""), qCsv(l.product||""),
      qCsv(l.contact||""), qCsv(l.email||""), qCsv(l.phone||""), qCsv(l.website||""),
      qCsv(l.source||""), qCsv(l.note||""), qCsv(l.updated||"")
    ].join(","));
  });
  downloadFile("friesgo-客户跟进-"+localDateStr()+".csv", "\ufeff"+lines.join("\n"), "text/csv;charset=utf-8");
  showToast("已触发 "+crmLeads.length+" 条客户跟进 CSV 下载（请在浏览器下载栏确认保存）");
}
document.getElementById("btnExport").addEventListener("click", exportFiltered);
document.getElementById("btnExportTop").addEventListener("click", exportFiltered);
document.getElementById("btnFollowExport").addEventListener("click", exportFollow);
document.getElementById("btnClearCmp").addEventListener("click", function(){ compareList=[]; saveCompareOnly(); renderTools(); showToast("已清空对比"); });
document.getElementById("btnClearFollow").addEventListener("click", function(){
  if(!crmLeads.length) return;
  if(confirm("确定要清空当前 " + crmLeads.length + " 条客户列表吗？\n系统将先自动保存一份保护快照并将全部记录无损移入回收站（可一键恢复）。")){
    setSavingPendingUI();
    window.FG_STORE.clearAllActiveWithSnapshot({
      reason: "批量清空客户列表前自动保护快照（共 " + crmLeads.length + " 条）",
      deletedBy: defaultOwner || "当前业务员",
      deletedAtStr: localDateTimeStr()
    }).then(function(res){
      followMap = {};
      selectedClientId = null;
      return reloadCrmFromStore().then(function(){ return res; });
    }).then(function(res){
      clearStorageError();
      updateSaveBackupStatus(true);
      showToast("已安全清空 " + res.movedToTrash + " 条客户（已生成快照并完整移入回收站）", {
        label: "一键回滚恢复",
        onClick: function(){
          window.FG_STORE.restoreSnapshot(res.snapId).then(function(){
            return reloadCrmFromStore();
          }).then(function(){
            updateSaveBackupStatus(true);
            showToast("已从事务快照无损恢复全部客户档案！");
          });
        }
      });
    }).catch(function(err){
      showStorageError("自动快照未完成，已取消清空操作以保护客户资产：" + (err && err.message ? err.message : ""));
    });
  }
});

function parseBackupBundleObject(obj){
  if(!obj || typeof obj !== "object") throw new Error("无效 JSON 备份对象");
  var hasModern = Array.isArray(obj.crmLeads) || Array.isArray(obj.crmTrash) || Array.isArray(obj.complianceLogs);
  var hasLegacyFollow = !!(obj.followMap && typeof obj.followMap === "object");
  if(!hasModern && !hasLegacyFollow){
    throw new Error("备份中未包含有效的 crmLeads / crmTrash / complianceLogs / followMap 业务字段");
  }
  var incomingActive = [];
  if(Array.isArray(obj.crmLeads)){
    incomingActive = obj.crmLeads.filter(function(x){ return x && typeof x === "object" && typeof x.company === "string" && x.company.trim(); }).map(function(x){
      return window.FG_CORE.normalizeLeadForStore({
        id: typeof x.id === "string" && x.id ? x.id : makeLeadId(),
        company: x.company.trim(),
        country: String(x.country || "Vietnam"),
        leadType: x.leadType === "渠道代理" ? "渠道代理" : "客户",
        contact: String(x.contact || ""),
        email: String(x.email || ""),
        phone: String(x.phone || ""),
        website: String(x.website || ""),
        product: String(x.product || ""),
        stage: String(x.stage || "重点跟进"),
        nextDate: String(x.nextDate || ""),
        cadenceStep: String(x.cadenceStep || ""),
        cadenceLabel: String(x.cadenceLabel || ""),
        lossReason: String(x.lossReason || ""),
        inquiryTier: String(x.inquiryTier || ""),
        owner: String(x.owner || defaultOwner || ""),
        source: String(x.source || "备份恢复"),
        note: String(x.note || ""),
        ddRecord: (x.ddRecord && typeof x.ddRecord === "object") ? x.ddRecord : null,
        timeline: Array.isArray(x.timeline) ? x.timeline : [],
        quotes: Array.isArray(x.quotes) ? x.quotes : [],
        contacts: Array.isArray(x.contacts) ? x.contacts : [],
        createdAt: x.createdAt || new Date().toISOString(),
        updated: String(x.updated || localDateStr()),
        updatedAt: x.updatedAt || Date.now(),
        _rev: x._rev || 1
      });
    });
  } else if(hasLegacyFollow){
    incomingActive = Object.keys(obj.followMap).map(function(c){
      var f = obj.followMap[c] || {};
      return window.FG_CORE.normalizeLeadForStore({
        id: makeLeadId(), company: (CN[c]||c)+" 市场跟进（备份恢复）", country: c, leadType: "客户",
        contact:"", email:"", phone:"", website:"", product:"",
        stage: f.status || "重点跟进", nextDate: f.nextDate || "",
        owner: f.owner || defaultOwner, source: "备份恢复", note: f.note || "", ddRecord: null, timeline: [], quotes: [], updated: f.updated || localDateStr(), updatedAt: Date.now()
      });
    });
  }
  var incomingTrash = Array.isArray(obj.crmTrash) ? obj.crmTrash : (Array.isArray(obj.deletedLeads) ? obj.deletedLeads : []);
  var incomingComp = Array.isArray(obj.complianceLogs) ? obj.complianceLogs : [];
  return {
    crmLeads: incomingActive,
    crmTrash: incomingTrash,
    complianceLogs: incomingComp
  };
}

window.buildFullBackupPayload = function(){
  return {
    schemaVersion: 2,
    version: 5,
    exportedAt: localDateTimeStr(),
    deviceTag: (window.FG_STORE && typeof window.FG_STORE.getDeviceTag === "function") ? window.FG_STORE.getDeviceTag() : "",
    compareList: Array.isArray(compareList) ? compareList.slice(0, 4) : [],
    defaultOwner: defaultOwner || "",
    crmLeads: Array.isArray(crmLeads) ? crmLeads : [],
    crmTrash: Array.isArray(crmTrash) ? crmTrash : [],
    complianceLogs: Array.isArray(complianceLogs) ? complianceLogs : []
  };
};

window.restoreFullBackupPayload = function(obj, opts){
  opts = opts || {};
  var mode = opts.mode === "overwrite" ? "overwrite" : "merge";
  var parsed = parseBackupBundleObject(obj);
  if(Array.isArray(obj.compareList)){
    compareList = obj.compareList.filter(function(c){ return DATA.some(function(d){ return d.country === c; }); }).slice(0, 4);
    saveCompareOnly();
  }
  if(typeof obj.defaultOwner === "string"){
    defaultOwner = obj.defaultOwner;
    if(defOwnerEl) defOwnerEl.value = defaultOwner;
    saveOwnerOnly();
  }
  setSavingPendingUI();
  return window.FG_STORE.restoreBackupBundle(parsed, {
    mode: mode,
    reason: opts.reason || ("覆盖恢复完整备份前自动保护快照（原客户 " + crmLeads.length + " 条 / 回收站 " + crmTrash.length + " 条 / 合规 " + complianceLogs.length + " 条）")
  }).then(function(res){
    if(mode === "overwrite") selectedClientId = null;
    return reloadCrmFromStore().then(function(){
      clearStorageError();
      updateSaveBackupStatus(true);
      return res;
    });
  });
};

document.getElementById("btnBackupJson").addEventListener("click", function(){
  var payload = window.buildFullBackupPayload();
  downloadFile("friesgo-full-backup-"+localDateStr()+".json", JSON.stringify(payload, null, 2), "application/json");
  lastBackupTs = Date.now();
  try { localStorage.setItem("friesgo_last_backup", String(lastBackupTs)); } catch(e){}
  updateSaveBackupStatus(false);
  showToast("已开始下载完整数据备份（有效客户 " + payload.crmLeads.length + " 条 / 回收站 " + payload.crmTrash.length + " 条 / 合规记录 " + payload.complianceLogs.length + " 条）——请在浏览器下载栏确认文件已保存！");
});
document.getElementById("btnRestoreJson").addEventListener("click", function(){ document.getElementById("restoreFile").click(); });
document.getElementById("restoreFile").addEventListener("change", function(e){
  var file = e.target.files[0]; if(!file) return;
  var rd = new FileReader();
  rd.onload = function(){
    try {
      var obj = JSON.parse(rd.result);
      var parsed = parseBackupBundleObject(obj);
      var previewMsg = "检测到完整业务备份：有效客户 " + parsed.crmLeads.length + " 条、回收站 " + parsed.crmTrash.length + " 条、合规台账 " + parsed.complianceLogs.length + " 条。\n\n• 点「确定」将执行【无损智能合并】（合并有效客户、软删除回收站、跟进时间线、报价版本及合规台账）；\n• 点「取消」可选择【创建保护快照后全量覆盖】或放弃。";
      var doMerge = confirm(previewMsg);
      if(doMerge){
        window.restoreFullBackupPayload(obj, { mode: "merge" }).then(function(res){
          showToast("无损合并完成：新增客户 " + res.added + " 条 / 合并 " + res.merged + " 条 / 回收站 +" + Number(res.trashRestored || 0) + " 条 / 合规台账 +" + Number(res.complianceRestored || 0) + " 条");
        }).catch(function(err){
          showStorageError(err && err.message ? err.message : "合并导入失败");
        });
      } else {
        if(!confirm("是否先自动生成【本地保护快照】，再以备份中的完整数据（客户 " + parsed.crmLeads.length + " / 回收站 " + parsed.crmTrash.length + " / 合规 " + parsed.complianceLogs.length + "）全量覆盖当前工作区？点「取消」放弃恢复。")){
          updateSaveBackupStatus(false);
          return;
        }
        window.restoreFullBackupPayload(obj, { mode: "overwrite" }).then(function(res){
          showToast("已全量恢复：有效客户 " + res.imported + " 条 / 回收站 " + Number(res.trashRestored || 0) + " 条 / 合规台账 " + Number(res.complianceRestored || 0) + " 条（旧状态已存入快照回滚）");
        }).catch(function(err){
          showStorageError("保护快照未完成，已中止覆盖恢复：" + (err && err.message ? err.message : ""));
        });
      }
    } catch(err){ showToast("备份文件校验失败：" + (err && err.message ? err.message : "格式不正确")); }
  };
  rd.readAsText(file);
  e.target.value = "";
});

/* ===== 2.0 MODULE A: Live Daily Global Opportunity Radar Feed ===== */
window.FG_CORE.safeInit("RadarFeed", function(){
  var feedData = (typeof window.RADAR_FEED_INLINE === "object" && window.RADAR_FEED_INLINE) ? window.RADAR_FEED_INLINE : null;
  var rfCat = "all", rfProd = "all", rfQuery = "", rfShowAll = false;
  var RF_PROD_RE = {
    valves: /阀|valve|水泵|pump|给排水|水务|water/i,
    pe_pipes: /pe|hdpe|管材|管道|pipe|管网|供水|灌溉|irrigation|water/i,
    cables: /电缆|线缆|电力|电网|光伏|电站|cable|power|grid|solar|substation|electrical/i,
    steel_structure: /钢构|钢结构|厂房|桥梁|基建|steel|warehouse|factory|industrial park|construction|port|bridge/i
  };
  var activeHighlightId = "";
  var pendingDeepLinkId = "";
  window._radarLoadState = (feedData && Array.isArray(feedData.items) && feedData.items.length) ? "ok" : "loading";

  function renderSourceHealth(st){
    var el = document.getElementById("rfSourceHealth");
    if(!el) return;
    if(!st || typeof st !== "object"){
      el.textContent = "数据源状态：已加载本地缓存";
      return;
    }
    var labels = [["gdacs","GDACS灾害"], ["worldbank","世行招标"], ["gnews","行业快讯"]];
    var parts = [], anyWarn = false;
    labels.forEach(function(pair){
      var s = st[pair[0]];
      if(!s) return;
      if(s.ok){
        parts.push(pair[1] + " 正常(" + (s.count||0) + ")");
      } else if(s.staleFallback){
        anyWarn = true;
        parts.push(pair[1] + " 沿用上次缓存(" + (s.count||0) + ")");
      } else {
        anyWarn = true;
        parts.push(pair[1] + " 抓取异常");
      }
    });
    el.innerHTML = '<i class="'+(anyWarn ? 'sd-y' : 'sd-g')+'"></i>' + esc(parts.length ? parts.join(" · ") : "数据源正常");
    el.style.color = anyWarn ? "var(--med)" : "var(--good)";
  }

  function renderFeed(){
    var grid = document.getElementById("radarFeedGrid");
    var moreBtn = document.getElementById("btnRfMore");
    var bannerWrap = document.getElementById("rfStaleBannerWrap");
    if(!grid) return;
    if(feedData && window.FG_FRESH) window.FG_FRESH.prepareFeed(feedData);
    if(window.FG_FRESH) window.FG_FRESH.renderStaleBanner(feedData, bannerWrap);
    if(!feedData || !Array.isArray(feedData.items) || !feedData.items.length){
      var stNow = window._radarLoadState || "empty";
      document.getElementById("rfUpdatedBadge").textContent = stNow === "loading" ? "正在拉取最新商机…" : (stNow === "error" ? "商机接口拉取异常" : "暂无有效商机（0 条）");
      renderSourceHealth(feedData && feedData.sourcesStatus);
      grid.innerHTML = '<div style="grid-column:1/-1;color:var(--muted);padding:14px;text-align:center">'
        + (stNow === "loading" ? "正在加载全球商机情报…" : (stNow === "error" ? "⚠️ 商机接口暂时拉取失败，请检查网络后点击右上角「刷新最新情报」。" : "当前暂无有效商机（0 条），请点击右上角「刷新最新情报」。"))
        + '</div>';
      if(moreBtn) moreBtn.hidden = true;
      window._liveRadarItems = [];
      if(typeof renderHomeWorkspace === "function") renderHomeWorkspace();
      if(typeof window.renderWeatherBoard === "function") window.renderWeatherBoard();
      return;
    }
    var items = sortRadarForAction(feedData.items);
    window._liveRadarItems = items;
    if(!window._radarLoadState || window._radarLoadState === "loading") window._radarLoadState = "ok";
    document.getElementById("rfUpdatedBadge").textContent = "更新：" + (feedData.updatedCn || feedData.updatedDate || "刚刚");
    document.getElementById("rfAiBadge").textContent = feedData.aiEnriched ? "Gemini 中文研判（AI生成）" : "原文标题 · 未经 AI 翻译";
    renderSourceHealth(feedData.sourcesStatus);
    var cA = 0, cD = 0, cW = 0, cL = 0, cN = 0;
    items.forEach(function(x){
      if(x.cat==="award") cA++;
      else if(x.cat==="design") cD++;
      else if(x.cat==="weather") cW++;
      else if(x.cat==="loan") cL++;
      else cN++;
    });
    document.getElementById("rfCntAll").textContent = items.length;
    var elCntA = document.getElementById("rfCntA");
    if(elCntA) elCntA.textContent = cA;
    var elCntD = document.getElementById("rfCntD");
    if(elCntD) elCntD.textContent = cD;
    document.getElementById("rfCntW").textContent = cW;
    document.getElementById("rfCntL").textContent = cL;
    document.getElementById("rfCntN").textContent = cN;

    var q = rfQuery.trim().toLowerCase();
    var prodRe = rfProd !== "all" ? RF_PROD_RE[rfProd] : null;
    var list = items.filter(function(x){
      if(rfCat !== "all" && x.cat !== rfCat) return false;
      if(prodRe){
        var prodHay = (x.productsCn||"")+" "+(x.productsEn||"")+" "+(x.titleCn||"")+" "+(x.title||"")+" "+(x.summary||"");
        if(!prodRe.test(prodHay)) return false;
      }
      if(q){
        var hay = (x.countryCn+" "+x.country+" "+x.region+" "+x.titleCn+" "+x.title+" "+x.productsCn+" "+(x.contractor||"")+" "+(x.contractPrice||"")+" "+x.entity+" "+x.summary+" "+(x.contactEmail||"")).toLowerCase();
        if(hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    if(!list.length){
      grid.innerHTML = '<div style="grid-column:1/-1;color:var(--muted);padding:14px;text-align:center">当前筛选条件下暂无匹配商机，请清空搜索词或切换分类。</div>';
      if(moreBtn) moreBtn.hidden = true;
      if(typeof window.renderWeatherBoard === "function") window.renderWeatherBoard();
      return;
    }
    if(activeHighlightId){
      var pinIdx = -1;
      for(var pi = 0; pi < list.length; pi++){
        if(list[pi] && String(list[pi].id || "") === activeHighlightId){ pinIdx = pi; break; }
      }
      if(pinIdx > 0){
        list = [list[pinIdx]].concat(list.slice(0, pinIdx), list.slice(pinIdx + 1));
      }
    }
    var visible = rfShowAll ? list : list.slice(0, 10);
    grid.innerHTML = visible.map(function(x, idx){
      var cls = "radar-card";
      if(x.cat === "weather" && (x.severity === "Red" || x.severity === "Orange")) cls += " rc-red";
      else if(x.cat === "loan" || x.cat === "award" || x.cat === "design") cls += " rc-loan";
      var isDeepTarget = Boolean(activeHighlightId && x.id === activeHighlightId);
      if(isDeepTarget) cls += " rc-highlight";
      var deepBadge = isDeepTarget ? '<span class="action-tag" style="margin-left:0;background:var(--orange);color:#fff">🎯 早报直达</span>' : '';
      var sevBadge = deepBadge + '<span class="'+(x.severity==="Red"?"comp-tag comp-red":((x.cat==="loan"||x.cat==="award"||x.cat==="design")?"fta-tag":"action-tag"))+'" style="margin-left:0">'+esc(radarKindLabel(x))+'</span>';
      var cwBadge = ((x.cat === "loan" || x.cat === "award") && x.procGroup === "CW") ? '<span class="meta-pill" style="padding:1px 7px">土建总包</span>' : '';
      var repBadge = radarRepostedTag(x);
      var dlBadge = window.FG_FRESH ? window.FG_FRESH.deadlineTag(x) : "";
      var aiBadge = window.FG_FRESH ? window.FG_FRESH.aiTag(x) : "";
      var ageStr = window.FG_FRESH ? window.FG_FRESH.ageLabel(x) : "";
      var chObj = (window.FG_CHANNELS && typeof window.FG_CHANNELS.getCountryChannel === "function") ? window.FG_CHANNELS.getCountryChannel(x.country, x.region) : null;
      var chQ = (chObj && chObj.countryCn) ? chObj.countryCn : (x.countryCn && !/全球|地区/.test(x.countryCn) ? x.countryCn : (x.region || ""));
      var chBadge = chObj ? ('<button type="button" class="meta-pill" data-rf-ch="'+esc(chQ)+'" style="padding:1px 7px;cursor:pointer;border:1px solid var(--line)" title="'+esc("点击查全套社媒与官方找客入口｜触达语种："+chObj.outreachLang+"｜"+chObj.pitchTip)+'">💬 '+esc(chObj.primaryIm)+'</button>') : '';
      var awardLine = ((x.cat === "award" || x.cat === "design") && x.contractor)
        ? ('<div><b>'+(x.cat==="design"?"中标工程咨询/顾问方：":"中标承包商（现成买家）：")+'</b><span style="color:var(--good);font-weight:800">'+esc(x.contractor)+'</span>'
          + (x.contractPrice ? (' · <b>合同额：</b><span class="mx-ok">'+esc(formatRadarPrice(x.contractPrice))+'</span>') : '')
          + (x.awardDate ? (' · 授标日 '+esc(x.awardDate)) : '')
          + (x.contractorCountry ? ('（'+esc(x.contractorCountry)+'）') : '')
          + '</div>')
        : '';
      var entLine = (x.entity && x.entity !== x.contractor) ? ('<div><b>采购/业主机构：</b>'+esc(x.entity)+'</div>') : (x.entity && x.cat !== "award" && x.cat !== "design" ? ('<div><b>采购/执行机构：</b>'+esc(x.entity)+'</div>') : '');
      var procLine = x.procGroup ? ('<div><b>采购类别：</b>'+esc(({CW:"土建工程（可联系总包二级供货）",GO:"货物设备采购",CS:"工程设计/前期咨询（提前推规格入围）",NC:"非咨询服务"})[x.procGroup] || x.procGroup)+'</div>') : '';
      var winLine = (x.cat === "weather" && x.windowLabel) ? ('<div style="color:var(--brown);font-weight:700">'+esc(x.windowLabel)+'</div>') : '';
      var contactLine = (x.contactEmail || x.deadline)
        ? ('<div style="display:flex;gap:10px;flex-wrap:wrap">'
          + (x.contactEmail ? ('<span><b>官方邮箱：</b><a target="_blank" rel="noopener noreferrer" href="'+esc(window.FG_PLAYBOOKS_V6 ? window.FG_PLAYBOOKS_V6.buildChromeWebmailUrl(null, { to: x.contactEmail, subject: x.title || "Supply Inquiry" }) : ("https://mail.google.com/mail/?view=cm&fs=1&to="+encodeURIComponent(x.contactEmail)))+'">'+esc(x.contactEmail)+' ↗</a></span>') : '')
          + (x.deadline ? ('<span><b>截标日：</b><span class="mx-warn">'+esc(x.deadline)+'</span></span>') : '')
          + '</div>')
        : '';
      var origLine = (x.title && x.title !== x.titleCn && x.titleCn && radarTitle(x,{dropSev:true,dropCountry:true}) !== radarCleanText(x.title)) ? ('<div style="font-size:11.5px;color:var(--muted);margin-top:2px">'+esc(radarCleanText(x.title))+'</div>') : '';
      var ht = x.hazardType || "";
      var isDrought = ht === "DR" || /drought|干旱/i.test((x.title||"")+" "+(x.titleCn||""));
      var dateMeta = (x.ongoing && x.startDate && x.lastSeenDate)
        ? ("起于 " + x.startDate + " · 持续至 " + x.lastSeenDate)
        : (ageStr ? (ageStr + " · " + (x.date || "")) : (x.date || ""));
      var emBtnLbl = x.cat === "award"
        ? "✉️ 写祝贺中标信"
        : (x.cat === "design"
            ? "📐 写工程顾问入围信"
            : (x.cat === "weather"
                ? (ht === "EQ" ? "强震重建话术" : (ht === "PW" ? "限电备电话术" : (isDrought ? "抗旱灌溉话术" : "抢修话术")))
                : "载入开发信"));
      var targetEntity = ((x.cat === "award" || x.cat === "design") && x.contractor) ? x.contractor : (x.entity || "");
      var hasEntity = !!(targetEntity && String(targetEntity).trim());
      var canSaveCrm = (x.cat === "award" || x.cat === "design" || x.cat === "loan" || hasEntity);
      var liBuyerBtn = "";
      if((x.cat === "award" || x.cat === "design") && x.contractor){
        var liQ = encodeURIComponent('site:linkedin.com/in/ "' + x.contractor + '" ("Procurement" OR "Purchasing" OR "Project Manager" OR "Chief Engineer" OR "Design")');
        liBuyerBtn = '<a class="pill primary" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q='+liQ+'">'+(x.cat==="design"?"👔 挖咨询公司总工":"👔 挖总包采购人")+'</a>';
      }
      var actionBtn = x.cat === "weather"
        ? ('<button class="pill primary" type="button" data-rf-map="'+idx+'">🗺️ 地图搜当地批发商/工程商</button>')
        : ((hasEntity || x.contactEmail)
            ? ('<button class="pill" type="button" data-rf-dd="'+idx+'">'+(x.cat==="award"?"查总包背景":(x.cat==="design"?"查咨询公司背景":"查业主背景"))+'</button>')
            : (!window.FG_GEO.isGenericRegion(x.country) ? ('<button class="pill primary" type="button" data-rf-map="'+idx+'">🗺️ 地图搜当地采购商</button>') : ''));
      var crmBtn = canSaveCrm ? ('<button class="pill" type="button" data-rf-crm="'+idx+'">存入客户</button>') : '';
      var v3Btn = '<button class="pill" type="button" data-rf-v3="'+idx+'">🤝 转入代理协同</button>';
      var safeItemUrl = window.FG_CORE.safeHttpUrl(x.url);
      var linkBtn = safeItemUrl ? ('<a class="pill" target="_blank" rel="noopener noreferrer" href="'+esc(safeItemUrl)+'">查看原文</a>') : '';
      var sancBadge = radarSanctionBadge(x);
      return '<div class="'+cls+'" data-radar-id="'+esc(x.id||"")+'">'
        + '<div class="radar-card-head">'+sevBadge+sancBadge+cwBadge+'<span class="meta-pill" style="padding:1px 8px">'+esc(formatRadarCountryCn(x))+'</span>'+chBadge+dlBadge+repBadge+aiBadge+'<span class="src-ok">'+esc(dateMeta)+' · '+esc(x.source||"")+'</span></div>'
        + '<h3>'+esc(radarTitle(x, {dropSev:true, dropCountry:true}))+'</h3>'
        + origLine
        + '<div class="rc-meta">'+winLine+awardLine+entLine+procLine+contactLine+'<div><b>建议主推：</b>'+esc(x.productsCn||"")+'</div></div>'
        + '<div class="rc-angle">'+esc(radarAngle(x))+'</div>'
        + '<div class="rc-acts">'
        + linkBtn
        + liBuyerBtn
        + actionBtn
        + crmBtn
        + v3Btn
        + '<button class="pill good-btn" type="button" data-rf-em="'+idx+'">'+emBtnLbl+'</button>'
        + '</div></div>';
    }).join("");
    grid._shown = visible;
    if(moreBtn){
      if(list.length > 10){
        moreBtn.hidden = false;
        moreBtn.textContent = rfShowAll ? "收起部分商机" : ("展开查看全部 " + list.length + " 条商机");
      } else moreBtn.hidden = true;
    }
    if(typeof renderHomeWorkspace === "function") renderHomeWorkspace();
    if(typeof window.renderWeatherBoard === "function") window.renderWeatherBoard();
  }
  window._setRadarFeedData = function(j, loadState){
    feedData = j;
    if(loadState){
      window._radarLoadState = loadState;
    } else {
      window._radarLoadState = (j && Array.isArray(j.items) && j.items.length) ? "ok" : "empty";
    }
    renderFeed();
  };
  window._setRadarLoadState = function(st){
    window._radarLoadState = st;
    renderFeed();
  };

  window.openRadarDeepLink = function(radarId){
    var rid = String(radarId || "").trim();
    if(!rid) return false;
    var dlBanner = document.getElementById("rfDeepLinkBanner");
    var linkEdition = "";
    var linkSlot = "";
    var linkRev = "";
    try {
      var sp = new URLSearchParams(window.location.search || "");
      linkEdition = String(sp.get("edition") || "").trim();
      linkSlot = String(sp.get("slot") || "").trim();
      linkRev = String(sp.get("rev") || "").trim();
    } catch(_){}
    var editionDate = linkEdition ? linkEdition.split(":")[0] : "";
    var liveDate = String((feedData && feedData.updatedDate) || "").trim();
    var editionDiffers = Boolean(editionDate && liveDate && editionDate !== liveDate);
    var revTag = linkEdition ? ('（早报版次 <code>' + esc(linkEdition) + (linkRev ? ('#r' + esc(linkRev)) : '') + '</code>）') : '';

    navigateTo("radar-live", { skipScroll: true });
    var items = (feedData && Array.isArray(feedData.items)) ? sortRadarForAction(feedData.items) : [];
    var foundIdx = -1;
    for(var i = 0; i < items.length; i++){
      if(items[i] && String(items[i].id || "") === rid){ foundIdx = i; break; }
    }
    if(foundIdx < 0){
      activeHighlightId = "";
      pendingDeepLinkId = rid;
      renderFeed();
      if(dlBanner){
        dlBanner.hidden = false;
        dlBanner.innerHTML = '⚠️ <b>早报商机已过时或更新下架' + revTag + '：</b>未在当前最新商机流（' + esc(liveDate || "最新快照") + '）中找到编号 <code>' + esc(rid) + '</code>，已为您定位到当前最新有效商机情报。';
      }
      showToast("该条早报商机已过时下架，已为您展示最新商机列表");
      return false;
    }
    pendingDeepLinkId = "";
    if(dlBanner){
      if(editionDiffers || (linkRev && Number(linkRev) > 1)){
        dlBanner.hidden = false;
        dlBanner.innerHTML = 'ℹ️ <b>早报版次差异提示' + revTag + '：</b>已定位到对应商机 <code>' + esc(rid) + '</code>；当前页面展示的是最新线上快照（<b>' + esc(liveDate || "最新") + '</b>），内容或状态可能较早报发出时刻已有更新。';
      } else {
        dlBanner.hidden = true;
        dlBanner.innerHTML = "";
      }
    }
    rfCat = "all";
    rfProd = "all";
    rfQuery = "";
    var qInp = document.getElementById("rfSearch");
    if(qInp) qInp.value = "";
    var catWrap = document.getElementById("rfCatPills");
    if(catWrap){
      catWrap.querySelectorAll("button[data-rfcat]").forEach(function(b){
        b.setAttribute("aria-pressed", b.getAttribute("data-rfcat") === "all" ? "true" : "false");
      });
    }
    var prodWrap = document.getElementById("rfProdPills");
    if(prodWrap){
      prodWrap.querySelectorAll("button[data-rfprod]").forEach(function(b){
        b.setAttribute("aria-pressed", b.getAttribute("data-rfprod") === "all" ? "true" : "false");
      });
    }
    if(foundIdx >= 10) rfShowAll = true;
    activeHighlightId = rid;
    window._fgDeepLinkOpenedAt = Date.now();
    renderFeed();
    function scrollDeepCardIntoView(targetId, forceNow){
      var grid = document.getElementById("radarFeedGrid");
      var card = null;
      if(grid){
        var cards = grid.querySelectorAll(".radar-card[data-radar-id]");
        for(var k = 0; k < cards.length; k++){
          if(cards[k].getAttribute("data-radar-id") === targetId){ card = cards[k]; break; }
        }
      }
      if(!card) return;
      var rect = card.getBoundingClientRect();
      var topPad = window.innerWidth <= 900 ? 116 : 92;
      if(!forceNow && rect.top >= topPad - 12 && rect.top <= Math.max(topPad + 80, window.innerHeight * 0.45)){
        return;
      }
      var targetY = Math.max(0, Math.round(rect.top + window.scrollY - topPad));
      if(typeof window.scrollTo === "function"){
        window.scrollTo({ top: targetY, behavior: "auto" });
      } else if(typeof card.scrollIntoView === "function"){
        card.scrollIntoView({ behavior: "auto", block: "start" });
      }
    }
    window._scrollRadarDeepCard = scrollDeepCardIntoView;
    if(typeof requestAnimationFrame === "function"){
      requestAnimationFrame(function(){ scrollDeepCardIntoView(rid, true); });
    }
    setTimeout(function(){ scrollDeepCardIntoView(rid, false); }, 180);
    setTimeout(function(){ scrollDeepCardIntoView(rid, false); }, 520);
    showToast("已直达早报推荐商机卡片");
    return true;
  };

  function fetchLiveFeed(notify){
    if(typeof fetch !== "function"){
      window._radarLoadState = (feedData && Array.isArray(feedData.items) && feedData.items.length) ? "ok" : "empty";
      renderFeed();
      return;
    }
    if(!feedData || !Array.isArray(feedData.items) || !feedData.items.length){
      window._radarLoadState = "loading";
      if(typeof renderHomeWorkspace === "function") renderHomeWorkspace();
    }
    fetch("data/radar_feed.json?t=" + Date.now())
      .then(function(r){ if(!r.ok) throw new Error(r.status); return r.json(); })
      .then(function(j){
        if(j && Array.isArray(j.items)){
          feedData = j;
          if(j.fxRates && typeof window.friesgoApplySameOriginFx === "function"){
            window.friesgoApplySameOriginFx(j.fxRates, j.fxDate || j.updatedDate || "今日同源");
          }
          window._radarLoadState = j.items.length ? "ok" : "empty";
          renderFeed();
          if(pendingDeepLinkId && typeof window.openRadarDeepLink === "function"){
            var retryId = pendingDeepLinkId;
            pendingDeepLinkId = "";
            window.openRadarDeepLink(retryId);
          } else if(activeHighlightId && window._fgDeepLinkOpenedAt && (Date.now() - window._fgDeepLinkOpenedAt) < 8000 && typeof window._scrollRadarDeepCard === "function"){
            window._scrollRadarDeepCard(activeHighlightId, false);
          }
          if(notify) showToast("已刷新最新商机情报（共 " + feedData.items.length + " 条有效商机）");
        } else {
          throw new Error("invalid feed json");
        }
      })
      .catch(function(){
        var hasCached = !!(feedData && Array.isArray(feedData.items) && feedData.items.length);
        window._radarLoadState = hasCached ? "cached_warn" : "error";
        renderFeed();
        if(notify) showToast(hasCached ? "最新商机接口异常，当前沿用本地缓存数据" : "最新商机接口拉取失败，请检查网络后重试");
      });
  }

  function clearDeepLinkBanner(){
    var dlBanner = document.getElementById("rfDeepLinkBanner");
    if(dlBanner && !dlBanner.hidden){ dlBanner.hidden = true; dlBanner.innerHTML = ""; }
    pendingDeepLinkId = "";
    activeHighlightId = "";
  }
  document.getElementById("rfCatPills").addEventListener("click", function(e){
    var b = e.target.closest("button[data-rfcat]"); if(!b) return;
    clearDeepLinkBanner();
    rfCat = b.getAttribute("data-rfcat");
    rfShowAll = false;
    this.querySelectorAll("button").forEach(function(x){
      x.setAttribute("aria-pressed", x === b ? "true" : "false");
    });
    renderFeed();
  });
  var rfProdEl = document.getElementById("rfProdPills");
  if(rfProdEl){
    rfProdEl.addEventListener("click", function(e){
      var b = e.target.closest("button[data-rfprod]"); if(!b) return;
      clearDeepLinkBanner();
      rfProd = b.getAttribute("data-rfprod") || "all";
      rfShowAll = false;
      this.querySelectorAll("button").forEach(function(x){
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
      renderFeed();
    });
  }
  document.getElementById("rfSearch").addEventListener("input", function(){ clearDeepLinkBanner(); rfQuery = this.value; rfShowAll = false; renderFeed(); });
  var btnRfGo = document.getElementById("btnRfSearchGo");
  if(btnRfGo) btnRfGo.addEventListener("click", function(){
    clearDeepLinkBanner();
    rfQuery = (document.getElementById("rfSearch") || {}).value || "";
    rfShowAll = false;
    renderFeed();
    showToast("已更新商机查询结果");
  });
  var btnRfReset = document.getElementById("btnRfSearchReset");
  if(btnRfReset) btnRfReset.addEventListener("click", function(){
    clearDeepLinkBanner();
    var inp = document.getElementById("rfSearch");
    if(inp) inp.value = "";
    rfQuery = "";
    rfCat = "all";
    rfProd = "all";
    rfShowAll = false;
    document.querySelectorAll("#rfCatPills button").forEach(function(x){
      x.setAttribute("aria-pressed", x.getAttribute("data-rfcat") === "all" ? "true" : "false");
    });
    document.querySelectorAll("#rfProdPills button").forEach(function(x){
      x.setAttribute("aria-pressed", x.getAttribute("data-rfprod") === "all" ? "true" : "false");
    });
    renderFeed();
    showToast("已重置商机筛选条件");
  });
  document.getElementById("btnRfMore").addEventListener("click", function(){ rfShowAll = !rfShowAll; renderFeed(); });
  document.getElementById("btnRefreshFeed").addEventListener("click", function(){ fetchLiveFeed(true); });

  document.getElementById("radarFeedGrid").addEventListener("click", function(e){
    var grid = document.getElementById("radarFeedGrid");
    var list = grid._shown || [];
    var bV3 = e.target.closest("button[data-rf-v3]");
    if(bV3){
      var itV = list[+bV3.getAttribute("data-rf-v3")]; if(!itV) return;
      if(!window.FG_V3 || typeof window.FG_V3.promoteRadarToSignal !== "function"){
        showToast("代理与合作模块未加载，请刷新页面重试");
        return;
      }
      if(bV3.disabled) return;
      bV3.disabled = true;
      (async function(){
        try {
          var st = window.FG_V3.getState();
          if(!st || !st.activeContext){
            await window.FG_V3.loadContexts();
            st = window.FG_V3.getState();
          }
          if(!st || !st.activeContext){
            showToast("请先登录团队账号并选择团队空间，再转入代理协同");
            return;
          }
          var res = await window.FG_V3.promoteRadarToSignal({
            radar_id: itV.id || ("radar_" + Date.now()),
            cat: itV.cat || "other",
            country: itV.country || itV.countryCn || "",
            title: itV.titleCn || itV.title || "",
            products: itV.productsCn || itV.productsEn || "",
            contractor: itV.contractor || "",
            entity: itV.entity || "",
            contact_email: itV.contactEmail || "",
            source_url: itV.url || "",
            published_at: itV.date || null,
            contract_price: itV.contractPrice || "",
            deadline: itV.deadline || "",
            source: itV.source || ""
          });
          if(res && res.ok){
            bV3.textContent = res.alreadyPromoted ? "✓ 已在代理协同" : "✓ 已转入代理协同";
            showToast(res.alreadyPromoted ? "该商机已在代理协同池中（未重复创建）" : "已转入代理协同池（待核实）");
          } else {
            showToast("转入失败：" + ((res && (res.error || res.code)) || "请先登录"));
          }
        } finally {
          bV3.disabled = false;
        }
      })();
      return;
    }
    var bMap = e.target.closest("button[data-rf-map]");
    if(bMap){
      var itM = list[+bMap.getAttribute("data-rf-map")]; if(!itM) return;
      if(typeof window.loadIntoMapScraper === "function"){
        var mapKw = itM.mapQuery || (window.FG_GEO.ensureEnglishProd(itM.productsEn || itM.productsCn || "").split(/[,&]/)[0].trim() + " distributor");
        window.loadIntoMapScraper(itM.country, mapKw);
      }
      return;
    }
    var bCh = e.target.closest("button[data-rf-ch]");
    if(bCh){
      var chQ = bCh.getAttribute("data-rf-ch") || "";
      if(window.FG_INTEL_UI && typeof window.FG_INTEL_UI.open === "function"){
        window.FG_INTEL_UI.open("channels", chQ);
      }
      return;
    }
    var bCrm = e.target.closest("button[data-rf-crm]");
    if(bCrm){
      var it0 = list[+bCrm.getAttribute("data-rf-crm")]; if(!it0) return;
      if(typeof window.addCustomerToCrm === "function"){
        var isAwOrDs = (it0.cat === "award" || it0.cat === "design");
        var compName = (isAwOrDs && it0.contractor) ? it0.contractor : (it0.entity || ((it0.countryCn||it0.country) + " " + (it0.titleCn || it0.title || "").slice(0, 32)));
        var noteParts = [];
        if(isAwOrDs){
          if(it0.contractPrice) noteParts.push("中标合同额 " + it0.contractPrice);
          if(it0.awardDate) noteParts.push("授标日 " + it0.awardDate);
        } else if(it0.deadline){
          noteParts.push("截标日 " + it0.deadline);
        }
        noteParts.push(it0.titleCn || it0.title || "");
        window.addCustomerToCrm({
          company: compName,
          country: it0.country || "Vietnam",
          email: it0.contactEmail || "",
          product: it0.productsCn || "",
          source: it0.cat === "award" ? "世行中标总包商" : (it0.cat === "design" ? "世行工程咨询/顾问" : (it0.source || "今日商机情报")),
          note: noteParts.filter(Boolean).join("｜")
        });
      }
      return;
    }
    var bDd = e.target.closest("button[data-rf-dd]");
    if(bDd){
      var it = list[+bDd.getAttribute("data-rf-dd")]; if(!it) return;
      if(typeof window.loadIntoDd === "function"){
        var ent = (((it.cat === "award" || it.cat === "design") && it.contractor) ? it.contractor : (it.entity || "")).trim();
        var domFromEmail = (it.contactEmail && it.contactEmail.indexOf("@") > 0) ? it.contactEmail.split("@")[1] : "";
        window.loadIntoDd(it.country, ent, domFromEmail, it.contactEmail || "");
        if(!ent) showToast("该情报未标明具体企业名，已载入国家「" + (it.countryCn||it.country) + "」，请参考原文填入公司名");
      }
      return;
    }
    var bEm = e.target.closest("button[data-rf-em]");
    if(bEm){
      var it2 = list[+bEm.getAttribute("data-rf-em")]; if(!it2) return;
      if(it2.cat === "weather"){
        var wr = document.getElementById("wtRegion"), wl = document.getElementById("wtLang"), wm = document.getElementById("wtMode");
        var cleanRegion = window.FG_GEO.cleanCountryForPitch(it2.country);
        if(wr) wr.value = cleanRegion;
        if(wl) wl.value = (it2.lang==="vi"||it2.lang==="id"||it2.lang==="es"||it2.lang==="pt") ? it2.lang : "en";
        var ht2 = it2.hazardType || "";
        var isDrought = ht2 === "DR" || /drought|干旱/i.test((it2.title||"")+" "+(it2.titleCn||""));
        var mode2 = ht2 === "EQ" ? "quake" : (ht2 === "PW" ? "power" : (isDrought ? "drought" : (ht2 === "TC" ? "pre" : "post")));
        var modeLbl = ht2 === "EQ" ? "强震重建话术" : (ht2 === "PW" ? "限电备电话术" : (isDrought ? "干旱灌溉话术" : "灾后抢修话术"));
        if(wm) wm.value = mode2;
        if(wm) wm.dispatchEvent(new Event("change"));
        if(wr) wr.dispatchEvent(new Event("input"));
        navigateTo("project-hunt", {innerId:"radar-weather"});
        showToast("已载入「" + cleanRegion + "」到" + modeLbl);
      } else if(typeof window.loadIntoEmailGen === "function"){
        var isAwOrDs2 = (it2.cat === "award" || it2.cat === "design");
        var targetComp = (isAwOrDs2 && it2.contractor) ? it2.contractor : (it2.entity || "");
        var emOpts = isAwOrDs2 ? { awardProject: it2.title || it2.titleCn || "", contractPrice: it2.contractPrice || "", emType: "first" } : undefined;
        window.loadIntoEmailGen(it2.country, it2.lang || "en", it2.productsEn || it2.productsCn || "industrial equipment", targetComp, it2.contactEmail || "", emOpts);
      }
    }
  });

  renderFeed();
  if(!feedData || !Array.isArray(feedData.items) || !feedData.items.length){
    fetchLiveFeed(false);
  }
});

/* ===== 2.0 MODULE B & C: Dual-Engine Web Map Scraper + Batch CSV Cleaner & MX Verifier ===== */
window.FG_CORE.safeInit("MapAndCsv", function(){
  var msEngine = "osm";
  var mapLeads = [];
  var mapResultSource = ""; // "osm" | "gmaps" | ""
  var gmapsNextToken = "";
  var gmapsLastQuery = "";
  var osmLastState = null; // { country, city, coord, radius, kw, round }
  var osmLastReqAt = 0;
  var osmCooldownUntil = 0;
  var osmReqSeq = 0;
  var csvLeads = [];
  var csvFilter = "all";

  var FREE_DOMAINS = {"gmail.com":1,"yahoo.com":1,"hotmail.com":1,"outlook.com":1,"live.com":1,"icloud.com":1,"qq.com":1,"163.com":1,"126.com":1,"aol.com":1,"proton.me":1,"protonmail.com":1,"yandex.ru":1,"mail.ru":1};

  /* Populate Map Scraper country dropdown (grouped + quick-search + 165-country industrial hubs) */
  var msCountry = document.getElementById("msCountry");
  var msCityInp = document.getElementById("msCity");
  var msCityChips = document.getElementById("msCityChips");
  var msCityDatalist = document.getElementById("msCityDatalist");
  var msBuyerType = document.getElementById("msBuyerType");
  window.FG_GEO.populateCountrySelect(msCountry, "Vietnam");
  window.FG_GEO.attachQuickFilter(msCountry);

  function syncCityChipHighlight(){
    if(!msCityChips || !msCityInp) return;
    var curLow = msCityInp.value.trim().toLowerCase();
    msCityChips.querySelectorAll("button[data-ms-city]").forEach(function(b){
      var en = (b.getAttribute("data-ms-city") || "").toLowerCase();
      var cn = (b.getAttribute("data-ms-city-cn") || "").toLowerCase();
      b.classList.toggle("active", !!curLow && (curLow === en || curLow === cn));
    });
  }

  function renderCityChips(countryEn){
    if(!msCityChips) return;
    var cities = (window.FG_CORE && typeof window.FG_CORE.getCountryCities === "function")
      ? window.FG_CORE.getCountryCities(countryEn)
      : [];
    if(msCityDatalist){
      msCityDatalist.innerHTML = cities.map(function(c){
        return '<option value="'+esc(c.en)+'" label="'+esc(c.cn + ' (' + c.en + ')')+'"></option>';
      }).join("");
    }
    if(cities.length){
      msCityChips.innerHTML = '<span class="src-ok" style="white-space:nowrap">重点工业/港口城市：</span>'
        + cities.map(function(c){
            return '<button type="button" class="ms-city-chip" data-ms-city="'+esc(c.en)+'" data-ms-city-cn="'+esc(c.cn)+'" title="'+esc(c.en)+'">'+esc(c.cn)+' <span style="opacity:.7;font-weight:500">'+esc(c.en)+'</span></button>';
          }).join("");
    } else {
      var hub = window.FG_GEO.hubCity(countryEn);
      msCityChips.innerHTML = '<span class="src-ok">常用城市：</span>'
        + '<button type="button" class="ms-city-chip" data-ms-city="'+esc(hub)+'">'+esc(hub)+'</button>'
        + '<span class="src-ok" style="white-space:normal">（支持直接输入任意城市英文或常见中文名）</span>';
    }
    syncCityChipHighlight();
  }

  if(msCityChips){
    msCityChips.addEventListener("click", function(e){
      var b = e.target.closest("button[data-ms-city]");
      if(!b || !msCityInp) return;
      msCityInp.value = b.getAttribute("data-ms-city") || "";
      syncCityChipHighlight();
    });
  }
  if(msCityInp){
    msCityInp.addEventListener("input", syncCityChipHighlight);
  }
  msCountry.addEventListener("change", function(){
    var cities = (window.FG_CORE && typeof window.FG_CORE.getCountryCities === "function")
      ? window.FG_CORE.getCountryCities(this.value)
      : [];
    msCityInp.value = (cities.length ? cities[0].en : window.FG_GEO.hubCity(this.value));
    renderCityChips(this.value);
  });
  msCityInp.value = window.FG_GEO.hubCity(msCountry.value);
  renderCityChips(msCountry.value);

  /* Load & save Google Maps config (strictly localStorage only) */
  var gCfgIds = ["msProxyUrl","msProxyPass","msGmapsKey"];
  try {
    var savedG = JSON.parse(localStorage.getItem("friesgo_gmaps_cfg") || "{}");
    gCfgIds.forEach(function(id){ if(savedG[id]) document.getElementById(id).value = savedG[id]; });
  } catch(e){}
  function saveGmapsCfg(){
    var obj = {};
    gCfgIds.forEach(function(id){ obj[id] = document.getElementById(id).value.trim(); });
    try { localStorage.setItem("friesgo_gmaps_cfg", JSON.stringify(obj)); } catch(e){}
  }
  gCfgIds.forEach(function(id){ document.getElementById(id).addEventListener("input", saveGmapsCfg); });

  function getQuotaKey(){ return "friesgo_gmaps_cnt_" + localDateStr().slice(0,7); }
  function getQuotaCount(){ try { return parseInt(localStorage.getItem(getQuotaKey())||"0", 10) || 0; } catch(e){ return 0; } }
  function incQuotaCount(serverUsed, serverCap){
    var n = (typeof serverUsed === "number" && serverUsed >= 0) ? serverUsed : (getQuotaCount() + 1);
    try { localStorage.setItem(getQuotaKey(), String(n)); } catch(e){}
    updateQuotaUI(n, serverCap);
  }
  function updateQuotaUI(cnt, capOverride, cloudMeta){
    var el = document.getElementById("msQuotaInfo");
    if(!el) return;
    if(cloudMeta && typeof cloudMeta === "object"){
      var eUsed = Number(cloudMeta.empUsed || 0);
      var eCap = Number(cloudMeta.empCap || 0);
      var tUsed = Number(cloudMeta.teamUsed || 0);
      var tCap = Number(cloudMeta.teamCap || 950);
      var keyOk = Boolean(cloudMeta.apiKeyConfigured);
      var cNote = "";
      if(eCap <= 0){
        cNote = "⛔ 个人额度已关闭（0 次/月）：管理员已为您关闭谷歌地图查询权限，请改用免费地图。";
      } else if(!keyOk){
        cNote = "ℹ️ 公司谷歌地图额度：本月个人已用 " + eUsed + " / " + eCap + " 次 · 团队已用 " + tUsed + " / " + tCap + " 次（管理员尚未配置谷歌地图密钥，当前为 0 成本状态）。";
      } else if(tUsed >= tCap || eUsed >= eCap){
        cNote = "⛔ 本月额度已用完：本月个人 " + eUsed + " / " + eCap + " 次 · 团队 " + tUsed + " / " + tCap + " 次（已自动暂停以防超额扣费）。";
      } else if(tUsed >= 900){
        cNote = "⚠️ 额度即将用完：本月个人 " + eUsed + " / " + eCap + " 次 · 团队 " + tUsed + " / " + tCap + " 次（满 " + tCap + " 次自动暂停）。";
      } else {
        cNote = "🟢 公司谷歌地图额度：本月个人已用 " + eUsed + " / " + eCap + " 次 · 团队已用 " + tUsed + " / " + tCap + " 次（满 " + tCap + " 次自动停用）。";
      }
      el.textContent = cNote + " 结果仅限页面实时查看与人工核实（Powered by Google）。";
      return;
    }
    var n = typeof cnt === "number" ? cnt : getQuotaCount();
    var cap = (typeof capOverride === "number" && capOverride > 0) ? capOverride : 950;
    var tierNote = "";
    if(n >= cap){
      tierNote = "⛔ 已达本月上限：本机本月已查 " + n + " / " + cap + " 次，已自动暂停查询。";
    } else if(n >= 900){
      tierNote = "⚠️ 额度即将用完：本机本月已查 " + n + " / " + cap + " 次（满 " + cap + " 次自动暂停）。";
    } else if(n >= 700){
      tierNote = "ℹ️ 用量提醒：本机本月已查 " + n + " / " + cap + " 次。";
    } else {
      tierNote = "本月已查：" + n + " / " + cap + " 次（未登录时仅统计本机；登录团队账号后自动显示个人与团队剩余查询额度）。";
    }
    el.textContent = tierNote + " 结果仅限页面实时查看与人工核实（Powered by Google）。";
  }

  window._refreshCloudGmapsQuota = function(){
    if(!window.FG_CLOUD || !window.FG_CLOUD.getState().loggedIn || window.FG_CLOUD.getState().requireTotpSetup){
      updateQuotaUI();
      return;
    }
    if(typeof window.FG_CLOUD.getGmapsQuota !== "function") return;
    var verifyP = typeof window.FG_CLOUD.ensureSessionVerified === "function"
      ? window.FG_CLOUD.ensureSessionVerified()
      : Promise.resolve({ ok: true, loggedIn: true });
    verifyP.then(function(st){
      if(!st || !st.loggedIn) { updateQuotaUI(); return; }
      window.FG_CLOUD.getGmapsQuota().then(function(r){
        if(r.ok && r.data){
          updateQuotaUI(r.data.teamUsed, r.data.teamCap, r.data);
        }
      });
    });
  };
  updateQuotaUI();

  /* Switch OSM vs Google Maps engine */
  function setMsEngine(eng){
    msEngine = eng === "gmaps" ? "gmaps" : "osm";
    var pills = document.getElementById("msEnginePills");
    if(pills){
      pills.querySelectorAll("button[data-ms-eng]").forEach(function(x){
        var on = x.getAttribute("data-ms-eng") === msEngine;
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    document.getElementById("gmapsCfgBox").hidden = (msEngine !== "gmaps");
    if(msEngine === "gmaps" && typeof window._refreshCloudGmapsQuota === "function"){
      window._refreshCloudGmapsQuota();
    }
    document.getElementById("btnMapNextPage").hidden = true;
    var osmMoreBtn = document.getElementById("btnOsmMore");
    if(osmMoreBtn && msEngine !== "osm") osmMoreBtn.hidden = true;
  }
  document.getElementById("msEnginePills").addEventListener("click", function(e){
    var b = e.target.closest("button[data-ms-eng]"); if(!b) return;
    setMsEngine(b.getAttribute("data-ms-eng"));
  });

  if(document.getElementById("msProxyUrl").value.trim() || document.getElementById("msGmapsKey").value.trim()){
    setMsEngine("gmaps");
  }

  var msHideNonBuyerEl = document.getElementById("msHideNonBuyer");
  if(msHideNonBuyerEl) msHideNonBuyerEl.addEventListener("change", renderMapResults);
  var msLowRatingOnlyEl = document.getElementById("msLowRatingOnly");
  var msLowRatingLabelEl = document.getElementById("msLowRatingLabel");
  if(msLowRatingOnlyEl) msLowRatingOnlyEl.addEventListener("change", renderMapResults);

  function openCleanManualCrmEntry(){
    navigateTo("client-list");
    var box = document.getElementById("crmAddBox");
    if(box) box.hidden = false;
    ["crmSmartPasteInp","crmNewComp","crmNewContact","crmNewProd"].forEach(function(id){
      var el = document.getElementById(id);
      if(el) el.value = "";
    });
    var compInp = document.getElementById("crmNewComp");
    if(compInp) setTimeout(function(){ compInp.focus(); }, 60);
    showToast("按 Google Maps 条款：已打开空白建档表单，请核实官网有效信息后手动填写");
  }

  function renderMapResults(){
    var wrap = document.getElementById("msResultWrap");
    var termsBanner = document.getElementById("gmapsTermsBanner");
    var btnPush = document.getElementById("btnPushToCsv");
    var btnExp = document.getElementById("btnExportMapCsv");
    var isGmapsResults = mapLeads.length > 0 && (mapResultSource === "gmaps" || mapLeads.some(function(x){ return x && x._source === "gmaps"; }));
    var companyLeadsCount = mapLeads.filter(function(x){ return x && x._entityKind !== "zone"; }).length;

    // Strict Google Maps Platform Terms compliance isolation: NEVER enable CSV export or bulk CSV push for Google results
    if(btnPush) btnPush.hidden = (!companyLeadsCount || isGmapsResults);
    if(btnExp) btnExp.hidden = (!companyLeadsCount || isGmapsResults);
    if(termsBanner) termsBanner.hidden = !isGmapsResults;
    if(msLowRatingLabelEl) msLowRatingLabelEl.hidden = !isGmapsResults;
    if(!isGmapsResults && msLowRatingOnlyEl) msLowRatingOnlyEl.checked = false;
    if(!mapLeads.length){ wrap.innerHTML = ""; return; }

    var hideSus = !!(msHideNonBuyerEl && msHideNonBuyerEl.checked);
    var lowRatingOnly = !!(msLowRatingOnlyEl && msLowRatingOnlyEl.checked && isGmapsResults);
    var suspectTotal = 0;
    var zoneTotal = 0;
    var lowRatingTotal = 0;
    var indexed = mapLeads.map(function(r, idx){
      var isZone = r && r._entityKind === "zone";
      if(isZone) zoneTotal++;
      var rk = (!isZone && window.FG_FRESH) ? window.FG_FRESH.detectLeadRisk(r) : {suspect:"", suspectLabel:""};
      if(rk.suspect) suspectTotal++;
      var ratingNum = Number((r && r.rating) || 0);
      var ratingCnt = Number((r && r.ratingCount) || 0);
      var isLowRatingTarget = !isZone && isGmapsResults && ratingNum > 0 && ratingNum <= 4.0 && ratingCnt >= 3;
      if(isLowRatingTarget) lowRatingTotal++;
      return {r:r, idx:idx, rk:rk, isZone:isZone, isLowRatingTarget:isLowRatingTarget, ratingNum:ratingNum, ratingCnt:ratingCnt};
    }).filter(function(o){
      if(hideSus && (o.rk.suspect || o.isZone)) return false;
      if(lowRatingOnly && !o.isLowRatingTarget) return false;
      return true;
    });
    if(lowRatingOnly){
      indexed.sort(function(a, b){
        if(a.ratingNum !== b.ratingNum) return a.ratingNum - b.ratingNum;
        return b.ratingCnt - a.ratingCnt;
      });
    }

    var shownSlice = indexed.slice(0, 80);
    var rowsHtml = shownSlice.map(function(o){
      var r = o.r, idx = o.idx, rk = o.rk, isZone = o.isZone, isLowRatingTarget = o.isLowRatingTarget;
      var isG = (r._source === "gmaps") || isGmapsResults;
      var safeMapHref = r.mapsUrl ? window.FG_CORE.safeHttpUrl(r.mapsUrl) : "";
      var safeWebHref = r.website ? window.FG_CORE.safeHttpUrl(r.website.indexOf("http")===0 ? r.website : ("https://" + r.website)) : "";
      var mapA = safeMapHref ? '<a target="_blank" rel="noopener noreferrer" href="'+esc(safeMapHref)+'">🗺️</a> ' : '';
      var webA = safeWebHref ? '<a target="_blank" rel="noopener noreferrer" href="'+esc(safeWebHref)+'">'+esc(r.website.replace(/^https?:\/\/(www\.)?/,"").slice(0,26))+'</a>' : '<span class="src-ok">—</span>';
      var lowRatingBadge = isLowRatingTarget
        ? ' <span class="mx-warn" style="font-size:11px">🔥 差评同行（★'+esc(o.ratingNum)+' / '+esc(o.ratingCnt)+'评）</span>'
        : '';
      var susHtml = (isZone
        ? ' <span class="mx-warn" style="font-size:11px">📍 工业园区/地理线索（非单一企业）</span>'
        : (rk.suspect ? (' <span class="mx-warn" style="font-size:11px">'+esc(rk.suspectLabel)+'</span>') : '')) + lowRatingBadge;
      var distHtml = (r._distKm != null && r._distKm !== "") ? (' · 距中心约 ' + esc(r._distKm) + 'km') : '';
      var qGoogle = encodeURIComponent('"' + r.company + '" ' + (r.city || window.FG_GEO.cleanCountryForPitch(r.country) || '') + (isZone ? ' companies directory factories' : ' (website OR email OR contact)'));
      var osmWaBtn = (!isG && !isZone && r.phone && window.FG_I18N_CATALOG && typeof window.FG_I18N_CATALOG.buildWhatsAppDirectLink === "function")
        ? (function(){
            var wi = window.FG_I18N_CATALOG.buildWhatsAppDirectLink(r.phone, r.country, { company: r.company, product: ((document.getElementById("msKeyword")||{}).value || "industrial equipment") });
            return (wi && wi.ok) ? ('<a class="pill good-btn" target="_blank" rel="noopener noreferrer" href="'+esc(wi.waUrl)+'" title="'+esc("发 WhatsApp（"+wi.langNameCn+" · "+wi.formatted+"）")+'" style="min-height:26px;padding:2px 7px;font-size:11.5px">💬 WhatsApp</a> ') : "";
          })()
        : "";
      var actCell = isG
        ? ((safeWebHref
            ? '<a class="pill" target="_blank" rel="noopener noreferrer" href="'+esc(safeWebHref)+'" style="min-height:26px;padding:2px 7px;font-size:11.5px">打开官网</a> '
            : '<a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q='+qGoogle+'" style="min-height:26px;padding:2px 7px;font-size:11.5px">搜官网</a> ')
          + (safeMapHref ? '<a class="pill" target="_blank" rel="noopener noreferrer" href="'+esc(safeMapHref)+'" style="min-height:26px;padding:2px 7px;font-size:11.5px">'+(isLowRatingTarget?'💬 直达差评区':'谷歌原页')+'</a> ' : '')
          + '<button class="pill primary" type="button" data-map-manual-crm="1" style="min-height:26px;padding:2px 8px;font-size:11.5px">新建客户</button>')
        : (isZone
          ? ('<a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q='+qGoogle+'" style="min-height:26px;padding:2px 7px;font-size:11.5px">搜园区企业</a> '
            + (safeMapHref ? '<a class="pill" target="_blank" rel="noopener noreferrer" href="'+esc(safeMapHref)+'" style="min-height:26px;padding:2px 7px;font-size:11.5px">看地图</a>' : ''))
          : (osmWaBtn
            + '<a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q='+qGoogle+'" style="min-height:26px;padding:2px 7px;font-size:11.5px">搜官网</a> '
            + '<button class="pill" type="button" data-map-dd="'+idx+'" style="min-height:26px;padding:2px 7px;font-size:11.5px">查背景</button> '
            + '<button class="pill primary" type="button" data-map-crm="'+idx+'" style="min-height:26px;padding:2px 8px;font-size:11.5px">存为客户</button>'));

      return '<tr'+((rk.suspect || isZone)?' style="opacity:.82"':'')+'><td><b>'+mapA+esc(r.company)+'</b>'+susHtml+'<br><span class="src-ok">'+esc(r.category||"")+distHtml+'</span></td>'
        + '<td style="font-size:12px">'+esc(r.phone||"—")+'</td>'
        + '<td style="font-size:12px">'+esc(r.email||"—")+'</td>'
        + '<td style="font-size:12px">'+webA+'</td>'
        + '<td style="font-size:11.5px;color:var(--muted)">'+esc((r.address||"").slice(0,52))+'</td>'
        + '<td style="white-space:nowrap">' + actCell + '</td></tr>';
    }).join("");

    // Mobile (<=768px) vertical customer card stream (0px horizontal overflow, thumb-friendly action bar)
    var cardsHtml = shownSlice.map(function(o){
      var r = o.r, idx = o.idx, rk = o.rk, isZone = o.isZone, isLowRatingTarget = o.isLowRatingTarget;
      var isG = (r._source === "gmaps") || isGmapsResults;
      var safeMapHref = r.mapsUrl ? window.FG_CORE.safeHttpUrl(r.mapsUrl) : "";
      var safeWebHref = r.website ? window.FG_CORE.safeHttpUrl(r.website.indexOf("http")===0 ? r.website : ("https://" + r.website)) : "";
      var qGoogle = encodeURIComponent('"' + r.company + '" ' + (r.city || window.FG_GEO.cleanCountryForPitch(r.country) || '') + (isZone ? ' companies directory factories' : ' (website OR email OR contact)'));
      var srcTag = isG
        ? '<span class="meta-pill" style="padding:1px 7px;font-size:11px">谷歌地图</span>'
        : (isZone ? '<span class="meta-pill" style="padding:1px 7px;font-size:11px">园区线索</span>' : '<span class="meta-pill" style="padding:1px 7px;font-size:11px">免费地图</span>');
      var lowRatingBadge = isLowRatingTarget
        ? ' <span class="mx-warn" style="font-size:11px">🔥 差评同行（★'+esc(o.ratingNum)+' / '+esc(o.ratingCnt)+'评）</span>'
        : '';
      var susHtml = (isZone
        ? ' <span class="mx-warn" style="font-size:11px">📍 工业园区/地理线索（非单一企业）</span>'
        : (rk.suspect ? (' <span class="mx-warn" style="font-size:11px">'+esc(rk.suspectLabel)+'</span>') : '')) + lowRatingBadge;
      var metaLines = [];
      if(r.category) metaLines.push('<div><b>类型：</b>'+esc(r.category)+(r._distKm != null && r._distKm !== "" ? (' · 约 '+esc(r._distKm)+'km') : '')+'</div>');
      if(r.phone) metaLines.push('<div><b>电话：</b>'+esc(r.phone)+'</div>');
      if(r.email) metaLines.push('<div><b>邮箱：</b>'+esc(r.email)+'</div>');
      if(safeWebHref) metaLines.push('<div><b>官网：</b><a target="_blank" rel="noopener noreferrer" href="'+esc(safeWebHref)+'">'+esc(r.website.replace(/^https?:\/\/(www\.)?/,"").slice(0,32))+'</a></div>');
      if(r.address) metaLines.push('<div><b>地址：</b>'+esc(r.address.slice(0,72))+'</div>');
      if(isZone) metaLines.push('<div class="src-ok" style="white-space:normal">此项为地理园区/片区标记，不计入企业数且禁止直接建档；可点「搜园区企业」查找入驻工厂。</div>');

      var cardOsmWa = (!isG && !isZone && r.phone && window.FG_I18N_CATALOG && typeof window.FG_I18N_CATALOG.buildWhatsAppDirectLink === "function")
        ? (function(){
            var wi = window.FG_I18N_CATALOG.buildWhatsAppDirectLink(r.phone, r.country, { company: r.company, product: ((document.getElementById("msKeyword")||{}).value || "industrial equipment") });
            return (wi && wi.ok) ? ('<a class="pill good-btn" target="_blank" rel="noopener noreferrer" href="'+esc(wi.waUrl)+'">💬 发 WhatsApp（当地语）</a>') : "";
          })()
        : "";
      var cardActs = isG
        ? ((safeWebHref
            ? '<a class="pill" target="_blank" rel="noopener noreferrer" href="'+esc(safeWebHref)+'">🌐 打开官网</a>'
            : '<a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q='+qGoogle+'">🔍 搜官网</a>')
          + (safeMapHref
            ? '<a class="pill" target="_blank" rel="noopener noreferrer" href="'+esc(safeMapHref)+'">'+(isLowRatingTarget?'💬 直达差评区':'🗺️ 原页')+'</a>'
            : '<a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q='+qGoogle+'">🔍 核实</a>')
          + '<button class="pill primary" type="button" data-map-manual-crm="1">✍️ 新建客户</button>')
        : (isZone
          ? ('<a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q='+qGoogle+'">🔍 搜园区企业</a>'
            + (safeMapHref ? '<a class="pill" target="_blank" rel="noopener noreferrer" href="'+esc(safeMapHref)+'">🗺️ 看地图</a>' : ''))
          : (cardOsmWa
            + '<a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q='+qGoogle+'">🔍 搜官网</a>'
            + '<button class="pill" type="button" data-map-dd="'+idx+'">🛡️ 查背景</button>'
            + '<button class="pill primary" type="button" data-map-crm="'+idx+'">＋ 存为客户</button>'));

      return '<div class="ms-card'+((rk.suspect || isZone)?' is-suspect':'')+'" data-entity-kind="'+(isZone?'zone':'company')+'">'
        + '<div class="ms-card-head"><div class="ms-card-title">'+esc(r.company)+susHtml+'</div>'+srcTag+'</div>'
        + '<div class="ms-card-meta">'+(metaLines.length ? metaLines.join("") : '<div>暂无公开电话/官网，建议点「搜官网」补全</div>')+'</div>'
        + '<div class="ms-card-acts">'+cardActs+'</div>'
        + '</div>';
    }).join("");

    var footerAttr = isGmapsResults
      ? '<p class="flag-note">数据来源：Google Maps（Powered by Google），仅限页面实时查看与跳转官网核实，不导出/不批量复制进本地库。详见 <a href="./terms.html" target="_blank" rel="noopener">服务条款</a> · <a href="./privacy.html" target="_blank" rel="noopener">隐私政策</a>。</p>'
      : '<p class="flag-note">数据来源：免费地图（© OpenStreetMap contributors），内部建档或导出请保留署名说明。</p>';

    var topNotices = [];
    if(isGmapsResults && lowRatingTotal > 0){
      topNotices.push('<p class="flag-note" style="margin:0 0 6px;color:var(--brown);font-weight:700">🔥 已发现 '+lowRatingTotal+' 家差评较多的同行/批发商（≤4.0★ 且 ≥3 评），勾选上方「🔥 专找差评同行」可按评分从低到高排序，点「💬 直达差评区」联系不满交期/缺货的当地工程客户。</p>');
    }
    if(suspectTotal){
      topNotices.push('<p class="flag-note" style="margin:0 0 6px;color:var(--med);font-weight:700">提示：共识别出 '+suspectTotal+' 家疑似货代/物流或非工业主体'+(hideSus?'（已隐藏）':'（已标黄，可勾选上方「隐藏疑似货代/非工业主体」过滤）')+'。</p>');
    }
    if(zoneTotal){
      topNotices.push('<p class="flag-note" style="margin:0 0 6px;color:var(--muted);font-weight:700">📍 已自动区分 '+zoneTotal+' 处工业园区/地理片区线索（不计入企业数、不导出 CSV、不支持直接建档，仅用于反查园区入驻企业）。</p>');
    }

    wrap.innerHTML = topNotices.join("")
      + (lowRatingOnly && indexed.length === 0
        ? '<p class="flag-note" style="padding:12px;border:1px dashed var(--line);border-radius:8px;color:var(--muted)">当前这批 Google 商户中暂无评分 ≤ 4.0★ 且评论 ≥ 3 条的低分竞品，可取消勾选或点击「加载下一页」继续排查。</p>'
        : '<div class="ms-table-view"><table><thead><tr><th>企业/商家名</th><th>电话</th><th>邮箱</th><th>官网</th><th>地址</th><th>操作</th></tr></thead><tbody>'+rowsHtml+'</tbody></table></div>'
          + '<div class="ms-card-list" aria-label="手机端客户卡片流">'+cardsHtml+'</div>')
      + (indexed.length > 80 ? '<p class="flag-note">预览前 80 条（当前共 '+indexed.length+' 条'+(isGmapsResults?'':'，可导出表格或送入「导表查邮箱」处理全部企业')+'）。</p>' : '')
      + footerAttr;

    if(window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.onMapResultsRendered === "function"){
      window.FG_CLOUD_UI.onMapResultsRendered(
        isGmapsResults ? "gmaps" : "osm",
        shownSlice.filter(function(o){ return !o.isZone; }).map(function(o){ return o.r; }),
        {
          country: msCountry ? msCountry.value : "",
          city: msCityInp ? msCityInp.value.trim() : "",
          radiusKm: Math.round((parseInt((document.getElementById("msRadius")||{}).value, 10) || 30000) / 1000),
          keyword: (document.getElementById("msKeyword")||{}).value || ""
        }
      );
    }
  }

  document.getElementById("msResultWrap").addEventListener("click", function(e){
    var bManual = e.target.closest("button[data-map-manual-crm]");
    if(bManual){
      openCleanManualCrmEntry();
      return;
    }
    var bDd = e.target.closest("button[data-map-dd]");
    if(bDd){
      var rDd = mapLeads[+bDd.getAttribute("data-map-dd")]; if(!rDd) return;
      if(rDd._entityKind === "zone"){
        showToast("工业园区/地理片区线索非单一企业主体，请点「搜园区企业」核查入驻工厂后再建档");
        return;
      }
      if(rDd._source === "gmaps"){
        openCleanManualCrmEntry();
        return;
      }
      if(typeof window.loadIntoDd === "function"){
        window.loadIntoDd(rDd.country, rDd.company, rDd.website || "", rDd.email || "");
      }
      return;
    }
    var b = e.target.closest("button[data-map-crm]"); if(!b) return;
    var r = mapLeads[+b.getAttribute("data-map-crm")]; if(!r) return;
    if(r._entityKind === "zone"){
      showToast("工业园区/地理片区线索不可直接存为客户，请先查明具体入驻企业主体");
      return;
    }
    if(r._source === "gmaps"){
      openCleanManualCrmEntry();
      return;
    }
    var mCloudSt = (window.FG_CLOUD && typeof window.FG_CLOUD.getState === "function") ? window.FG_CLOUD.getState() : null;
    if(mCloudSt && mCloudSt.loggedIn && !mCloudSt.requireTotpSetup && window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.saveMapLeadToCloud === "function"){
      window.FG_CLOUD_UI.saveMapLeadToCloud({
        company: r.company, country: r.country, city: r.city || "", address: r.address || "",
        email: r.email || "", phone: r.phone || "", website: r.website || "",
        product: document.getElementById("msKeyword").value.trim(),
        note: r.address || r.category || "", source: "osm"
      });
      return;
    }
    if(typeof window.addCustomerToCrm === "function"){
      window.addCustomerToCrm({
        company: r.company, country: r.country, email: r.email || "", phone: r.phone || "",
        website: r.website || "", product: document.getElementById("msKeyword").value.trim(),
        source: "免费地图找客", note: r.address || r.category || ""
      });
    }
  });

  var osmAbortCtrl = null;
  var osmTimeoutId = null;
  var btnCancelOsm = document.getElementById("btnCancelOsm");
  var btnOsmMore = document.getElementById("btnOsmMore");
  function endOsmPending(){
    if(osmTimeoutId){ clearTimeout(osmTimeoutId); osmTimeoutId = null; }
    osmAbortCtrl = null;
    var runBtn = document.getElementById("btnRunMapScrape");
    if(runBtn && !gmapsInFlight) runBtn.disabled = false;
    if(btnOsmMore) btnOsmMore.disabled = false;
    if(btnCancelOsm && !gmapsAbortCtrl) btnCancelOsm.hidden = true;
  }
  if(btnCancelOsm){
    btnCancelOsm.addEventListener("click", function(){
      if(osmAbortCtrl){
        osmReqSeq++;
        try { osmAbortCtrl.abort(); } catch(e){}
        endOsmPending();
        document.getElementById("msStatus").textContent = "已取消本次免费地图搜索。可缩小半径至 15km 或切换城市后重新点击「搜索」。";
      }
      if(gmapsAbortCtrl){
        gmapsReqSeq++;
        try { gmapsAbortCtrl.abort(); } catch(e){}
        endGmapsPending();
        document.getElementById("msStatus").textContent = "已取消本次 Google Maps 检索请求。";
      }
    });
  }

  var NON_BUYER_NOISE_RE = /\b(mckinsey|deloitte|pwc|pricewaterhouse|kpmg|ernst\s*&\s*young|bcg|boston\s+consulting|bain\s*&\s*company|accenture|capgemini|marsh|aon|mercer|regus|wework|coworking|law\s*firm|abogados|bufete|notar[ií]a|real\s*estate|inmobiliaria|bienes\s*ra[ií]ces|insurance|seguros|marketing\s*agency|advertising|publicidad|travel\s*agency|peluquer[ií]a|barber|salon|privada|avenida|calle|boulevard|vinaphone|mobifone|viettel\s*store|vinamilk|supermarket|minimart|convenience\s*store|pharmacy)\b|(?:siêu\s*thị|nhà\s*thuốc|bệnh\s*viện|cửa\s*hàng\s*tiện\s*lợi)|\s*:v\b|^industrial$/i;
  var INDUSTRIAL_ZONE_NAME_RE = /\b(industrial\s+(zone|area|park|estate|city|district|complex|corridor|cluster|hub)|free\s+zone|export\s+processing\s+zone|special\s+economic\s+zone|business\s+park|tech\s+park|logistics\s+park)\b|\b(zona|parque|area|pol[ií]gono|sector|distrito|corredor)\s+industrial\b|(المدينة\s*الصناعية|مدينة\s*صناعية|المنطقة\s*الصناعية|منطقة\s*صناعية|工业园|工业园区|工业区|工业城|产业园|开发区|保税区|промзона|индустриальный\s+парк|kawasan\s+industri|khu\s+công\s+nghiệp|organize\s+sanayi)/i;

  function haversineMeters(lat1, lon1, lat2, lon2){
    var R = 6371000;
    var toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad;
    var dLon = (lon2 - lon1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
      + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function parseOsmElementsToLeads(els, country, city, kwTokens, centerCoord, maxMeters){
    var seen = {}, res = [];
    (els || []).forEach(function(el){
      var t = el.tags || {};
      var nm = (t.name || t["name:en"] || "").trim();
      if(!nm || seen[nm.toLowerCase()] || NON_BUYER_NOISE_RE.test(nm)) return;
      if(t.amenity && /restaurant|cafe|bar|fast_food|school|hospital|pharmacy|bank|atm|place_of_worship|parking|fuel|hotel/i.test(t.amenity)) return;
      var lat = el.lat != null ? parseFloat(el.lat) : (el.center && el.center.lat != null ? parseFloat(el.center.lat) : NaN);
      var lon = el.lon != null ? parseFloat(el.lon) : (el.center && el.center.lon != null ? parseFloat(el.center.lon) : NaN);
      var distKm = "";
      if(centerCoord && isFinite(lat) && isFinite(lon) && isFinite(centerCoord.lat) && isFinite(centerCoord.lon)){
        var distM = haversineMeters(centerCoord.lat, centerCoord.lon, lat, lon);
        if(maxMeters && maxMeters > 0 && distM > maxMeters) return;
        distKm = (distM / 1000).toFixed(1);
      }
      seen[nm.toLowerCase()] = 1;
      var phone = t.phone || t["contact:phone"] || t["contact:mobile"] || t.mobile || "";
      var web = t.website || t["contact:website"] || t.url || "";
      var em = t.email || t["contact:email"] || "";
      var addr = [t["addr:street"], t["addr:housenumber"], t["addr:city"] || city].filter(Boolean).join(", ");
      var hasDirectBizContact = !!(phone || web || em);
      var isLanduseOnly = !!(t._osmKey === "landuse" || (t.landuse && !t.shop && !t.office && !t.craft && !t.man_made));
      var isZoneEntity = (isLanduseOnly && !hasDirectBizContact) || (INDUSTRIAL_ZONE_NAME_RE.test(nm) && !hasDirectBizContact);
      var cat = isZoneEntity
        ? "工业园区/地理片区"
        : (t.industrial || t.shop || t.craft || t.office || (t.man_made==="works"?"factory":"industrial"));
      var hay = (nm + " " + cat + " " + (t.description || "")).toLowerCase();
      var kwHits = 0;
      (kwTokens || []).forEach(function(tok){ if(hay.indexOf(tok) >= 0) kwHits++; });
      res.push({
        _source: "osm",
        _entityKind: isZoneEntity ? "zone" : "company",
        _distKm: distKm,
        company: nm, country: country, city: city, category: cat + (!isZoneEntity && kwHits ? " · 关键词匹配" : ""),
        phone: phone, email: em, website: web, address: addr, _kwHits: kwHits,
        mapsUrl: (isFinite(lat) && isFinite(lon)) ? ("https://www.openstreetmap.org/?mlat="+lat+"&mlon="+lon+"#map=16/"+lat+"/"+lon) : ""
      });
    });
    res.sort(function(a,b){
      if(a._entityKind !== b._entityKind) return a._entityKind === "zone" ? 1 : -1;
      var sa = (a._kwHits*6)+(a.email?4:0)+(a.website?2:0)+(a.phone?2:0);
      var sb = (b._kwHits*6)+(b.email?4:0)+(b.website?2:0)+(b.phone?2:0);
      return sb - sa;
    });
    return res;
  }

  function parseRetryAfterSec(resp, fallbackSec){
    var def = fallbackSec || 15;
    try {
      var raw = resp && resp.headers && typeof resp.headers.get === "function" ? resp.headers.get("Retry-After") : "";
      var n = parseInt(raw, 10);
      if(isFinite(n) && n > 0) return Math.min(Math.max(n, 5), 120);
    } catch(_){}
    return def;
  }

  function runOsmScrape(country, city, radius, kw, isExpandMore){
    var st = document.getElementById("msStatus");
    var nowMs = Date.now();
    // F05: Unified rate-limit cooldown + 2s polite throttle across ALL rounds (including isExpandMore)
    if(osmCooldownUntil && nowMs < osmCooldownUntil){
      var waitCool = Math.ceil((osmCooldownUntil - nowMs) / 1000);
      st.textContent = "⏳ 免费地图通道正在冷却（请等 " + waitCool + " 秒后再查，避免请求过快）。" + (mapLeads.length ? "（下方保留上次查询结果供参考）" : "");
      showToast("免费地图冷却中，请 " + waitCool + " 秒后再试");
      return;
    }
    if(osmLastReqAt && (nowMs - osmLastReqAt) < 2000){
      var waitThrottle = Math.max(1, Math.ceil((2000 - (nowMs - osmLastReqAt)) / 1000));
      showToast("请稍等 " + waitThrottle + " 秒再发起下一次免费地图查询");
      return;
    }
    osmLastReqAt = nowMs;

    if(osmAbortCtrl){ try { osmAbortCtrl.abort(); } catch(e){} }
    endOsmPending();
    var mySeq = ++osmReqSeq;
    var t0 = Date.now();
    var ctrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
    osmAbortCtrl = ctrl;
    var timedOut = false;
    var runBtn = document.getElementById("btnRunMapScrape");
    if(runBtn) runBtn.disabled = true;
    if(btnOsmMore) btnOsmMore.disabled = true;
    if(btnCancelOsm) btnCancelOsm.hidden = false;
    if(ctrl){
      osmTimeoutId = setTimeout(function(){
        timedOut = true;
        try { ctrl.abort(); } catch(e){}
      }, 24000);
    }

    function isStaleOrAborted(){
      return mySeq !== osmReqSeq || !!(ctrl && ctrl.signal.aborted);
    }

    function fetchWithStepTimeout(url, opts, ms){
      if(isStaleOrAborted()){
        return Promise.reject(new DOMException("Aborted", "AbortError"));
      }
      var stepCtrl = (typeof AbortController !== "undefined") ? new AbortController() : null;
      var stepTimedOut = false;
      var t = stepCtrl ? setTimeout(function(){ stepTimedOut = true; try { stepCtrl.abort(); } catch(e){} }, ms) : null;
      function onParentAbort(){ if(stepCtrl) try { stepCtrl.abort(); } catch(e){} }
      if(ctrl && ctrl.signal) ctrl.signal.addEventListener("abort", onParentAbort, {once:true});
      var fOpts = Object.assign({}, opts || {});
      if(stepCtrl) fOpts.signal = stepCtrl.signal;
      return fetch(url, fOpts).catch(function(err){
        if(stepTimedOut && !(ctrl && ctrl.signal.aborted)){
          var te = new Error("STEP_TIMEOUT");
          te.code = "STEP_TIMEOUT";
          throw te;
        }
        throw err;
      }).finally(function(){
        if(t) clearTimeout(t);
        if(ctrl && ctrl.signal) ctrl.signal.removeEventListener("abort", onParentAbort);
      });
    }

    var countryClean = window.FG_GEO.cleanCountryForPitch(country);
    var kwClean = String(kw || "industrial distributor").trim();
    var kwLow = kwClean.toLowerCase();
    var kwTokens = kwLow.split(/[^a-z0-9]+/).filter(function(w){
      return w.length >= 3 && !/^(the|and|for|with|supplier|distributor|wholesaler|company|corp|ltd|inc|industrial)$/.test(w);
    });
    // F08: True circular radius honoring 15km / 30km / 60km, and compute expanded effective radius up-front
    var radEff = Math.min(Math.max(Number(radius) || 30000, 5000), 60000);
    var nextRound = isExpandMore && osmLastState ? ((osmLastState.round || 0) + 1) : 0;
    var effectiveMeters = isExpandMore ? Math.min(Math.round(radEff * (1 + nextRound * 0.2)), 70000) : radEff;
    var effectiveKm = Math.round(effectiveMeters / 1000);

    function buildBbox(lat, lon, meters){
      var dLat = meters / 111320;
      var cosLat = Math.max(0.2, Math.cos(lat * Math.PI / 180));
      var dLon = meters / (111320 * cosLat);
      var sLat = (lat - dLat).toFixed(4), wLon = (lon - dLon).toFixed(4), nLat = (lat + dLat).toFixed(4), eLon = (lon + dLon).toFixed(4);
      return { bb: sLat + "," + wLon + "," + nLat + "," + eLon, bbPhoton: wLon + "," + sLat + "," + eLon + "," + nLat };
    }

    function geocodeCity(){
      if(isExpandMore && osmLastState && osmLastState.coord){
        return Promise.resolve(osmLastState.coord);
      }
      var qStr = city + ", " + countryClean;
      var photonGeo = "https://photon.komoot.io/api/?limit=1&q=" + encodeURIComponent(qStr);
      var nomGeo = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + encodeURIComponent(qStr);
      return fetchWithStepTimeout(photonGeo, {headers:{"Accept":"application/json"}}, 4500)
        .then(function(r){
          if(r.status === 429){
            var ra = parseRetryAfterSec(r, 15);
            osmCooldownUntil = Date.now() + ra * 1000;
            var e429 = new Error("HTTP 429"); e429.code = "RATE_LIMITED"; e429.retryAfterSec = ra; throw e429;
          }
          if(!r.ok) throw new Error("HTTP "+r.status);
          return r.json();
        })
        .then(function(j){
          var feat = j && j.features && j.features[0];
          if(feat && feat.geometry && feat.geometry.coordinates && feat.geometry.coordinates.length >= 2){
            return { lon: parseFloat(feat.geometry.coordinates[0]), lat: parseFloat(feat.geometry.coordinates[1]) };
          }
          throw new Error("photon_empty");
        })
        .catch(function(err){
          if(isStaleOrAborted() || (err && err.code === "RATE_LIMITED")) throw err;
          return fetchWithStepTimeout(nomGeo, {headers:{"Accept":"application/json"}}, 5000)
            .then(function(r){
              if(r.status === 429){
                var ra2 = parseRetryAfterSec(r, 15);
                osmCooldownUntil = Date.now() + ra2 * 1000;
                var e429b = new Error("HTTP 429"); e429b.code = "RATE_LIMITED"; e429b.retryAfterSec = ra2; throw e429b;
              }
              if(!r.ok) throw new Error("HTTP "+r.status);
              return r.json();
            })
            .then(function(arr){
              if(!arr || !arr.length) throw new Error("未找到城市「" + city + "」，请点击上方重点城市标签或改用标准英文城市名");
              return { lat: parseFloat(arr[0].lat), lon: parseFloat(arr[0].lon) };
            });
        });
    }

    // F01/F04/F05: Controlled batch concurrency (max 2), strict Abort propagation, per-request outcome tracking, 429 immediate stop
    function queryPhotonTerms(lat, lon, bbPhoton, customTerms, viaLabel, degraded, overpassConfirmedEmpty){
      var base = "https://photon.komoot.io/api/?limit=25&lat=" + lat.toFixed(4) + "&lon=" + lon.toFixed(4) + "&bbox=" + bbPhoton;
      var qTerms = (customTerms && customTerms.length)
        ? customTerms.slice(0, 6)
        : (window.FG_CORE && typeof window.FG_CORE.getOsmExpansionTerms === "function"
            ? window.FG_CORE.getOsmExpansionTerms(country, kwClean, 1)
            : ["hardware", "steel", "metal", "engineering", "machinery"]);
      var urls = qTerms.map(function(t){ return base + "&q=" + encodeURIComponent(t); });
      var outcomes = [];
      var rateLimitedErr = null;

      function runBatch(startIdx){
        if(isStaleOrAborted()){
          return Promise.reject(new DOMException("Aborted", "AbortError"));
        }
        if(rateLimitedErr) return Promise.reject(rateLimitedErr);
        if(startIdx >= urls.length) return Promise.resolve();
        var slice = urls.slice(startIdx, startIdx + 2);
        return Promise.all(slice.map(function(u){
          return fetchWithStepTimeout(u, {headers:{"Accept":"application/json"}}, 5000)
            .then(function(r){
              if(isStaleOrAborted()) throw new DOMException("Aborted", "AbortError");
              if(r.status === 429){
                var ra = parseRetryAfterSec(r, 15);
                osmCooldownUntil = Date.now() + ra * 1000;
                var e429 = new Error("Photon 公共节点触发限流 (HTTP 429)");
                e429.code = "RATE_LIMITED";
                e429.retryAfterSec = ra;
                rateLimitedErr = e429;
                return { status: "rate_limited", features: [] };
              }
              if(!r.ok) return { status: "error", httpStatus: r.status, features: [] };
              return r.json().then(function(j){
                return { status: "ok", features: (j && Array.isArray(j.features)) ? j.features : [] };
              }).catch(function(){
                return { status: "error", features: [] };
              });
            })
            .catch(function(err){
              if(isStaleOrAborted() || (err && err.name === "AbortError" && ctrl && ctrl.signal.aborted)){
                throw err;
              }
              if(err && err.code === "RATE_LIMITED"){
                rateLimitedErr = err;
                return { status: "rate_limited", features: [] };
              }
              if(err && err.code === "STEP_TIMEOUT"){
                return { status: "timeout", features: [] };
              }
              return { status: "error", features: [] };
            });
        })).then(function(batchRes){
          if(isStaleOrAborted()) throw new DOMException("Aborted", "AbortError");
          batchRes.forEach(function(o){ outcomes.push(o); });
          if(rateLimitedErr) throw rateLimitedErr;
          return runBatch(startIdx + 2);
        });
      }

      return runBatch(0).then(function(){
        if(isStaleOrAborted()) throw new DOMException("Aborted", "AbortError");
        var okCount = 0, errCount = 0, toCount = 0;
        var els = [];
        var okShop = /^(hardware|trade|wholesale|building_materials|electrical|energy|machine|agrarian|doityourself|industrial|yes)$/i;
        var badOffice = /^(lawyer|accountant|estate_agent|insurance|consulting|advertising|coworking|notary|financial|tax_advisor|travel_agent|government|political_party|religion|ngo)$/i;
        outcomes.forEach(function(out){
          if(out.status === "ok") okCount++;
          else if(out.status === "timeout") toCount++;
          else errCount++;
          (out.features || []).forEach(function(f){
            var p = f.properties || {};
            var nm = (p.name || "").replace(/\s*:v\b/gi, "").trim();
            if(!nm || nm.toLowerCase() === city.toLowerCase() || nm.toLowerCase() === countryClean.toLowerCase()) return;
            if(NON_BUYER_NOISE_RE.test(nm)) return;
            var k = p.osm_key || "", v = p.osm_value || "";
            var valid = (k === "industrial" || k === "man_made" || k === "craft")
              || (k === "shop" && okShop.test(v))
              || (k === "office" && !badOffice.test(v))
              || (k === "building" && /^(industrial|warehouse|manufacture|factory)$/i.test(v))
              || (k === "landuse" && v === "industrial")
              || (k === "landuse" && v === "commercial" && INDUSTRIAL_ZONE_NAME_RE.test(nm));
            if(!valid) return;
            var coords = (f.geometry && f.geometry.coordinates) || [];
            els.push({
              lat: coords[1], lon: coords[0],
              tags: {
                _osmKey: k,
                name: nm,
                industrial: (v && v !== "yes") ? v : (k || "industrial"),
                "addr:street": p.street || p.district || "",
                "addr:city": p.city || city
              }
            });
          });
        });
        // F01: NEVER turn all-failed / all-timeout requests into false "真实零条结果"
        if(okCount === 0){
          var failErr = new Error("免费地图主通道与备用通道均请求失败或超时（成功 0/" + urls.length + "），无法判定该区域无企业");
          failErr.code = toCount > 0 && errCount === 0 ? "ALL_TIMEOUT" : "ALL_FAILED";
          throw failErr;
        }
        var hasPartialFailures = (errCount + toCount) > 0;
        var isDegradedFinal = !!degraded || hasPartialFailures;
        var partialMsg = hasPartialFailures
          ? ("部分子查询失败/超时（成功 " + okCount + "/" + urls.length + "）")
          : (degraded ? "主通道超时或异常已自动退化至备用通道" : "");
        return {
          elements: els,
          _via: viaLabel || "免费地图备用通道",
          _degraded: isDegradedFinal,
          _partialReason: partialMsg,
          _verifiedZeroEligible: (!hasPartialFailures && (!degraded || overpassConfirmedEmpty || okCount === urls.length))
        };
      });
    }

    st.textContent = isExpandMore
      ? ("正在执行第 " + nextRound + " 轮多语种扩词检索「" + city + ", " + countryClean + "」（半径 " + effectiveKm + " km）…")
      : ("第 1/2 步：正在定位「" + city + ", " + countryClean + "」坐标（半径 " + effectiveKm + " km）…");

    var geoCoord = null;
    geocodeCity()
      .then(function(coord){
        if(isStaleOrAborted()) throw new DOMException("Aborted", "AbortError");
        geoCoord = coord;
        var lat = coord.lat, lon = coord.lon;
        var boxes = buildBbox(lat, lon, effectiveMeters);

        if(isExpandMore){
          var expTerms = (window.FG_CORE && typeof window.FG_CORE.getOsmExpansionTerms === "function")
            ? window.FG_CORE.getOsmExpansionTerms(country, kwClean, nextRound)
            : ["engineering", "machinery", "piping", "contractor", "wholesale"];
          return queryPhotonTerms(lat, lon, boxes.bbPhoton, expTerms, "免费地图扩词补全（第 " + nextRound + " 轮）", false, false);
        }

        st.textContent = "第 2/2 步：已定位 (" + lat.toFixed(2) + ", " + lon.toFixed(2) + ")，正在通过免费地图主通道按半径 " + effectiveKm + " km 检索「" + kwClean + "」…";

        var clauses = [
          'node["man_made"="works"]["name"];way["man_made"="works"]["name"];',
          'node["industrial"]["name"];way["industrial"]["name"];',
          'node["office"~"industrial|engineering|construction|energy|water_utility|mining"]["name"];way["office"~"industrial|engineering|construction|energy|water_utility|mining"]["name"];'
        ];
        if(/steel|metal|structure|construction|weld|pipe|hardware|fastener/i.test(kwLow)){
          clauses.push('node["craft"~"metal_construction|welding|steel|blacksmith"]["name"];way["craft"~"metal_construction|welding|steel|blacksmith"]["name"];');
          clauses.push('node["shop"~"trade|hardware|wholesale|building_materials"]["name"];way["shop"~"trade|hardware|wholesale|building_materials"]["name"];');
        } else if(/valve|pump|water|hvac|piping|hydraul|compress/i.test(kwLow)){
          clauses.push('node["craft"~"hvac|heating_engineer|metal_construction"]["name"];way["craft"~"hvac|heating_engineer|metal_construction"]["name"];');
          clauses.push('node["shop"~"trade|wholesale|hardware|machine"]["name"];way["shop"~"trade|wholesale|hardware|machine"]["name"];');
        } else if(/cable|electr|power|solar|energy|generat|transform/i.test(kwLow)){
          clauses.push('node["shop"~"electrical|energy|trade|wholesale"]["name"];way["shop"~"electrical|energy|trade|wholesale"]["name"];');
          clauses.push('node["craft"~"electronics_repair|hvac|metal_construction"]["name"];');
        } else if(/agri|farm|tractor|irrigat/i.test(kwLow)){
          clauses.push('node["shop"~"agrarian|farm|machine|trade|wholesale"]["name"];way["shop"~"agrarian|farm|machine|trade|wholesale"]["name"];');
          clauses.push('node["craft"~"agricultural_engines|metal_construction"]["name"];');
        } else {
          clauses.push('node["shop"~"trade|wholesale|machine|electrical|agrarian|hardware"]["name"];way["shop"~"trade|wholesale|machine|electrical|agrarian|hardware"]["name"];');
          clauses.push('node["craft"~"metal_construction|welding|steel|hvac|agricultural_engines"]["name"];');
        }
        // Single polite Overpass official endpoint with 7s timeout (NO mirror rotation to evade rate limits)
        var q = '[out:json][timeout:7][bbox:' + boxes.bb + '];(' + clauses.join("") + ');out center 150;';
        var overpassConfirmedEmpty = false;
        return fetchWithStepTimeout("https://overpass-api.de/api/interpreter", {
          method:"POST",
          body:"data="+encodeURIComponent(q),
          headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json, */*"}
        }, 7000)
          .then(function(r){
            if(r.status === 429){
              var ra = parseRetryAfterSec(r, 15);
              osmCooldownUntil = Date.now() + ra * 1000;
              var e429 = new Error("OSM Overpass 节点触发限流 (HTTP 429)");
              e429.code = "RATE_LIMITED";
              e429.retryAfterSec = ra;
              throw e429;
            }
            if(!r.ok) throw new Error("HTTP "+r.status);
            return r.json();
          })
          .then(function(j){
            var remarkStr = String((j && j.remark) || "").trim();
            var hasRuntimeRemark = /runtime error|timed out|timeout|memory|exhausted/i.test(remarkStr);
            var hasEls = !!(j && Array.isArray(j.elements) && j.elements.length > 0);
            if(hasEls){
              // F06: Overpass HTTP 200 with timeout/runtime remark MUST be marked partial/degraded, never complete!
              if(hasRuntimeRemark){
                j._via = "免费地图主通道（超时 · 部分结果）";
                j._degraded = true;
                j._partialReason = "主通道查询超时，仅返回部分结果";
              } else {
                j._via = "免费地图主通道";
                j._degraded = false;
              }
              return j;
            }
            if(!hasRuntimeRemark){
              overpassConfirmedEmpty = true;
            }
            throw new Error(hasRuntimeRemark ? ("overpass_remark_empty:" + remarkStr) : "empty_overpass");
          })
          .catch(function(err){
            // F04 & F05: Never swallow user abort or 429 rate-limit into Photon fallback storm!
            if(isStaleOrAborted() || (err && err.code === "RATE_LIMITED")) throw err;
            st.textContent = "⚠️ 免费地图主通道超时或空响应，正在自动切换备用通道检索「" + city + "」（部分结果模式 · 半径 " + effectiveKm + " km）…";
            var fallbackTerms = kwTokens.slice(0, 2).concat(
              (window.FG_CORE && typeof window.FG_CORE.getOsmExpansionTerms === "function")
                ? window.FG_CORE.getOsmExpansionTerms(country, kwClean, 1)
                : ["hardware", "steel", "metal", "engineering"]
            );
            var uniqTerms = [];
            fallbackTerms.forEach(function(x){ if(x && uniqTerms.indexOf(x) < 0 && uniqTerms.length < 6) uniqTerms.push(x); });
            return queryPhotonTerms(lat, lon, boxes.bbPhoton, uniqTerms, "免费地图备用通道（退化 · 部分结果）", true, overpassConfirmedEmpty);
          });
      })
      .then(function(json){
        if(mySeq !== osmReqSeq) return;
        endOsmPending();
        var elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
        var parsed = parseOsmElementsToLeads((json && json.elements) || [], country, city, kwTokens, geoCoord, effectiveMeters);
        mapResultSource = "osm";
        var addedCompanies = 0;
        var addedZones = 0;
        if(isExpandMore){
          var existingNames = Object.create(null);
          mapLeads.forEach(function(x){ if(x && x.company) existingNames[x.company.toLowerCase()] = 1; });
          parsed.forEach(function(item){
            var k = item.company.toLowerCase();
            if(!existingNames[k]){
              existingNames[k] = 1;
              mapLeads.push(item);
              if(item._entityKind === "zone") addedZones++;
              else addedCompanies++;
            }
          });
          osmLastState = { country: country, city: city, coord: geoCoord, radius: radEff, effectiveMeters: effectiveMeters, kw: kwClean, round: nextRound };
        } else {
          mapLeads = parsed;
          addedCompanies = parsed.filter(function(x){ return x._entityKind !== "zone"; }).length;
          addedZones = parsed.filter(function(x){ return x._entityKind === "zone"; }).length;
          osmLastState = { country: country, city: city, coord: geoCoord, radius: radEff, effectiveMeters: effectiveMeters, kw: kwClean, round: 0 };
        }
        var totalCompanies = mapLeads.filter(function(x){ return x._entityKind !== "zone"; }).length;
        var totalZones = mapLeads.filter(function(x){ return x._entityKind === "zone"; }).length;
        var zoneSuffix = totalZones > 0 ? ("（另识别 " + totalZones + " 处工业园区/地理线索，已与企业分开统计）") : "";
        var curRound = osmLastState ? osmLastState.round : 0;
        if(btnOsmMore){
          btnOsmMore.hidden = (msEngine !== "osm" || !geoCoord || curRound >= 3);
          btnOsmMore.textContent = curRound > 0 ? ("继续搜索更多（第 " + (curRound + 1) + "/3 轮）") : "继续搜索更多（换词/扩圈）";
        }
        var viaTxt = (json && json._via) ? json._via : "免费地图";
        if(isExpandMore){
          st.textContent = addedCompanies > 0
            ? ("扩搜完成（" + viaTxt + " · 半径 " + effectiveKm + " km · " + elapsedSec + "s）：本次新增 " + addedCompanies + " 家，累计 " + totalCompanies + " 家去重工业企业候选（联系信息待核实）" + zoneSuffix + "。")
            : ("本轮扩搜未发现更多新增候选（" + viaTxt + " · 半径 " + effectiveKm + " km · " + elapsedSec + "s，当前累计 " + totalCompanies + " 家工业企业候选" + zoneSuffix + "），建议点击上方其他工业城市或更换关键词。");
        } else if(totalCompanies > 0){
          var prefix = (json && json._degraded)
            ? ("⚠️ " + (json._partialReason ? ("主通道超时（部分结果）：" + json._partialReason) : "主通道超时已退化（部分结果）") + " ｜ ")
            : "检索完成 ｜ ";
          st.textContent = prefix
            + "来源：" + viaTxt + " · 半径 " + effectiveKm + " km · 耗时 " + elapsedSec + "s ｜ 按「" + kwClean + "」找到 " + totalCompanies + " 家工业企业候选（联系信息待核实）" + zoneSuffix + "（可点「继续搜更多」换词补全，或「送入查邮箱」）。";
        } else if(totalZones > 0){
          st.textContent = "检索完成（" + viaTxt + " · 圆形半径 " + effectiveKm + " km · " + elapsedSec + "s）：当前找到 0 家具体工业企业，但识别到 " + totalZones + " 处工业园区/地理片区线索（不可直接建档，可点卡片「搜园区企业」反查入驻工厂）。";
        } else if(json && json._degraded && !json._verifiedZeroEligible){
          st.textContent = "⚠️ 检索未完整完成（" + viaTxt + " · " + (json._partialReason || "部分子查询异常") + " · 圆形半径 " + effectiveKm + " km · " + elapsedSec + "s）：当前 0 条结果不代表该区域无企业，请稍后重试或切换城市。";
        } else {
          st.textContent = "真实零条结果（" + viaTxt + " · 圆形半径 " + effectiveKm + " km · " + elapsedSec + "s）：全部查询已成功完成但该区域免费地图标记较少，可点「继续搜更多」换词尝试，或切换其他城市 / 谷歌地图。";
        }
        renderMapResults();
      })
      .catch(function(err){
        if(mySeq !== osmReqSeq) return;
        var userCancelled = !!(ctrl && ctrl.signal.aborted && !timedOut);
        var isRateLimited = !!(err && err.code === "RATE_LIMITED");
        var isAllFailed = !!(err && (err.code === "ALL_FAILED" || err.code === "ALL_TIMEOUT"));
        var isTimeout = timedOut || (err && (err.name === "AbortError" || err.code === "STEP_TIMEOUT" || err.code === "ALL_TIMEOUT"));
        endOsmPending();
        var cacheNote = mapLeads.length ? "（下方保留上次缓存结果供参考）" : "";
        if(userCancelled){
          st.textContent = "已取消本次免费地图搜索。";
        } else if(isRateLimited){
          var sec = (err && err.retryAfterSec) || 15;
          st.textContent = "⚠️ 免费地图访问过于频繁（429），已自动暂停请求并进入 " + sec + " 秒冷却，请稍后再试。" + cacheNote;
        } else if(isAllFailed){
          st.textContent = "⚠️ 检索失败（接口/网络异常）：" + err.message + "，请检查网络后重试或切换谷歌地图。" + cacheNote;
        } else if(isTimeout){
          st.textContent = "⚠️ 免费地图公共接口响应超时（当前网络受限，无法判定无企业）。建议缩小半径至 15km 后重试，或切换谷歌地图。" + cacheNote;
        } else {
          st.textContent = "⚠️ 抓取失败（非零条结果）：" + (err && err.message ? err.message : "请稍后重试或检查网络") + "。" + cacheNote;
        }
      });
  }

  var gmapsInFlight = false;
  var gmapsReqSeq = 0;
  var gmapsAbortCtrl = null;
  var gmapsTimeoutId = null;
  function endGmapsPending(){
    gmapsInFlight = false;
    if(gmapsTimeoutId){ clearTimeout(gmapsTimeoutId); gmapsTimeoutId = null; }
    gmapsAbortCtrl = null;
    var runBtn = document.getElementById("btnRunMapScrape");
    var nextBtn = document.getElementById("btnMapNextPage");
    if(runBtn) runBtn.disabled = false;
    if(nextBtn) nextBtn.disabled = false;
    if(btnCancelOsm && !osmAbortCtrl) btnCancelOsm.hidden = true;
  }

  function runGmapsScrape(country, city, kw, appendPage){
    var st = document.getElementById("msStatus");
    if(gmapsInFlight){
      showToast("正在检索 Google Maps，请勿重复连点（可点击「取消抓取」中断）");
      return;
    }
    if(getQuotaCount() >= 950){
      st.textContent = "本月谷歌地图已查满 950 次上限，已自动暂停。请联系管理员核对团队剩余查询额度。";
      updateQuotaUI(getQuotaCount());
      return;
    }
    var proxyUrl = document.getElementById("msProxyUrl").value.trim();
    var proxyPass = document.getElementById("msProxyPass").value.trim();
    var directKey = document.getElementById("msGmapsKey").value.trim();
    var cloudSt = (window.FG_CLOUD && typeof window.FG_CLOUD.getState === "function") ? window.FG_CLOUD.getState() : null;
    var useCloudAuthProxy = !proxyUrl && !directKey && !!(cloudSt && cloudSt.loggedIn && !cloudSt.requireTotpSetup);
    if(!proxyUrl && !directKey && !useCloudAuthProxy){
      st.textContent = "请先点击右上角「成员登录」使用公司谷歌地图额度（或展开下方「⚙️ 管理员高级设置」填写自定义代理）。";
      document.getElementById("gmapsCfgBox").hidden = false;
      return;
    }
    if(proxyUrl && !window.FG_CORE.safeHttpUrl(proxyUrl)){
      st.textContent = "代理接口网址格式无效，请填写以 https:// 开头的完整网址。";
      return;
    }

    var useLocalLang = !!((document.getElementById("msUseLocalLang") || {}).checked);
    var gmapsLangCode = "";
    var textQuery;
    if(appendPage){
      textQuery = gmapsLastQuery;
      gmapsLangCode = window._gmapsLastLangCode || "";
    } else if(useLocalLang && window.FG_I18N_CATALOG && typeof window.FG_I18N_CATALOG.buildMapsLocalQuery === "function"){
      var locQ = window.FG_I18N_CATALOG.buildMapsLocalQuery(country, city, kw, true);
      textQuery = locQ.textQuery;
      gmapsLangCode = locQ.languageCode || "";
      if(locQ.usedLocal) showToast("已启用当地母语检索（" + locQ.langNameCn + "）：" + locQ.localizedKw);
    } else {
      textQuery = (kw + " " + city + " " + country).trim();
    }
    gmapsLastQuery = textQuery;
    window._gmapsLastLangCode = gmapsLangCode;
    var mySeq = ++gmapsReqSeq;
    gmapsInFlight = true;
    var t0 = Date.now();
    var timedOut = false;
    if(typeof AbortController !== "undefined"){
      gmapsAbortCtrl = new AbortController();
      gmapsTimeoutId = setTimeout(function(){
        timedOut = true;
        if(gmapsAbortCtrl){ try { gmapsAbortCtrl.abort(); } catch(e){} }
      }, 15000);
    }
    var runBtn = document.getElementById("btnRunMapScrape");
    var nextBtn = document.getElementById("btnMapNextPage");
    if(runBtn) runBtn.disabled = true;
    if(nextBtn) nextBtn.disabled = true;
    if(btnOsmMore) btnOsmMore.hidden = true;
    osmLastState = null;
    if(btnCancelOsm) btnCancelOsm.hidden = false;
    st.textContent = "正在调用 Google Places 接口检索「" + textQuery + "」" + (gmapsLangCode ? ("（母语 languageCode=" + gmapsLangCode + "）") : "") + "…";

    var sig = gmapsAbortCtrl ? gmapsAbortCtrl.signal : undefined;
    var reqPromise;
    if(useCloudAuthProxy){
      reqPromise = window.FG_CLOUD.searchGmaps(textQuery, 20, appendPage ? gmapsNextToken : "", gmapsLangCode);
    } else if(proxyUrl){
      var hdr = {"Content-Type":"application/json"};
      if(proxyPass) hdr["X-Team-Pass"] = proxyPass;
      var proxyBody = {textQuery:textQuery, pageSize:20, pageToken: appendPage ? gmapsNextToken : ""};
      if(gmapsLangCode) proxyBody.languageCode = gmapsLangCode;
      reqPromise = fetch(proxyUrl, {
        method:"POST", headers:hdr, signal:sig,
        body: JSON.stringify(proxyBody)
      }).then(function(r){ return r.json().then(function(j){ return {ok:r.ok, status:r.status, data:j}; }); });
    } else {
      var body = {textQuery:textQuery, pageSize:20};
      if(appendPage && gmapsNextToken) body.pageToken = gmapsNextToken;
      if(gmapsLangCode) body.languageCode = gmapsLangCode;
      var mask = "places.id,places.displayName,places.formattedAddress,places.internationalPhoneNumber,places.websiteUri,places.rating,places.userRatingCount,places.googleMapsUri,places.primaryTypeDisplayName,nextPageToken";
      reqPromise = fetch("https://places.googleapis.com/v1/places:searchText", {
        method:"POST", signal:sig,
        headers:{"Content-Type":"application/json","X-Goog-Api-Key":directKey,"X-Goog-FieldMask":mask},
        body: JSON.stringify(body)
      }).then(function(r){ return r.json().then(function(j){ return {ok:r.ok, status:r.status, data:j}; }); });
    }

    reqPromise.then(function(res){
      if(mySeq !== gmapsReqSeq) return;
      endGmapsPending();
      var elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
      var d = res.data || {};
      if(typeof d.quotaUsed === "number") incQuotaCount(d.quotaUsed, d.quotaCap);
      if(!res.ok || (d.error && typeof d.error === "string") || (d.error && d.error.message)){
        throw new Error(typeof d.error === "string" ? d.error : (d.error && d.error.message) || ("Google Places API 返回错误 HTTP " + res.status));
      }
      if(typeof d.quotaUsed !== "number") incQuotaCount();
      var places = d.places || [];
      gmapsNextToken = d.nextPageToken || "";
      document.getElementById("btnMapNextPage").hidden = !gmapsNextToken;
      var mapped = places.map(function(p){
        var nm = (p.displayName && p.displayName.text) || "";
        var cat = (p.primaryTypeDisplayName && p.primaryTypeDisplayName.text) || "";
        var rt = p.rating ? (" ★"+p.rating+"("+(p.userRatingCount||0)+")") : "";
        return {
          _source: "gmaps",
          placeId: p.id || "",
          company: nm, country: country, city: city, category: cat + rt,
          rating: typeof p.rating === "number" ? p.rating : (parseFloat(p.rating) || 0),
          ratingCount: typeof p.userRatingCount === "number" ? p.userRatingCount : (parseInt(p.userRatingCount, 10) || 0),
          phone: p.internationalPhoneNumber || "", email: "", website: p.websiteUri || "",
          address: p.formattedAddress || "", mapsUrl: p.googleMapsUri || ""
        };
      });
      mapResultSource = "gmaps";
      if(appendPage) mapLeads = mapLeads.concat(mapped);
      else mapLeads = mapped;
      var qMsg = d.quotaNotice ? (" ｜ " + d.quotaNotice) : "";
      st.textContent = "Google Places 实时检索完成（" + elapsedSec + "s）：当前展示 " + mapLeads.length + " 家商户（仅实时浏览与跳转官网核实，已按条款关闭批量导出）" + (gmapsNextToken ? "，可点击「加载下一页」继续。" : "。") + qMsg;
      renderMapResults();
    }).catch(function(err){
      if(mySeq !== gmapsReqSeq) return;
      var wasAborted = !!(err && err.name === "AbortError");
      endGmapsPending();
      if(wasAborted && !timedOut){
        st.textContent = "已取消本次 Google Maps 检索请求。";
      } else if(timedOut){
        st.textContent = "Google Places 请求超时（15 秒未响应），请稍后重试或检查代理网络。";
      } else {
        st.textContent = "Google Places 请求失败：" + (err && err.message ? err.message : "请检查代理地址、团队口令或 API Key 配置");
      }
    });
  }

  function resolveSearchInputs(){
    var c = msCountry.value;
    var rawCity = (msCityInp && msCityInp.value.trim()) || c;
    var resolved = (window.FG_CORE && typeof window.FG_CORE.resolveCityInput === "function")
      ? window.FG_CORE.resolveCityInput(rawCity, c)
      : { queryCity: rawCity, translated: false };
    var city = resolved.queryCity || rawCity;
    if(resolved.translated && msCityInp){
      showToast("已自动识别中文城市「" + rawCity + "」→ " + city);
    }
    var rawKw = document.getElementById("msKeyword").value.trim() || "industrial distributor";
    var bType = (msBuyerType && msBuyerType.value) || "all";
    var kw = (window.FG_CORE && typeof window.FG_CORE.composeMapSearchKeyword === "function")
      ? window.FG_CORE.composeMapSearchKeyword(rawKw, bType)
      : rawKw;
    var rad = parseInt(document.getElementById("msRadius").value, 10) || 30000;
    return { country: c, city: city, kw: kw, radius: rad };
  }

  document.getElementById("btnRunMapScrape").addEventListener("click", function(){
    var p = resolveSearchInputs();
    gmapsNextToken = "";
    document.getElementById("btnMapNextPage").hidden = true;
    if(btnOsmMore) btnOsmMore.hidden = true;
    if(msEngine === "osm") runOsmScrape(p.country, p.city, p.radius, p.kw, false);
    else runGmapsScrape(p.country, p.city, p.kw, false);
  });
  var btnResetMap = document.getElementById("btnResetMapScrape");
  if(btnResetMap){
    btnResetMap.addEventListener("click", function(){
      if(msBuyerType) msBuyerType.value = "all";
      var radEl = document.getElementById("msRadius");
      if(radEl) radEl.value = "30000";
      var hideEl = document.getElementById("msHideNonBuyer");
      if(hideEl) hideEl.checked = false;
      var lowEl = document.getElementById("msLowRatingOnly");
      if(lowEl) lowEl.checked = false;
      var locEl = document.getElementById("msUseLocalLang");
      if(locEl) locEl.checked = false;
      mapLeads = [];
      gmapsNextToken = "";
      osmLastState = null;
      ["btnMapNextPage","btnOsmMore","btnPushToCsv","btnExportMapCsv","btnIngestOsmCloud","gmapsTermsBanner"].forEach(function(id){
        var el = document.getElementById(id);
        if(el) el.hidden = true;
      });
      var wrapEl = document.getElementById("msResultWrap");
      if(wrapEl) wrapEl.innerHTML = "";
      var stEl = document.getElementById("msStatus");
      if(stEl) stEl.textContent = "已重置条件，选好国家、城市与关键词后点击「搜索」。";
      showToast("已重置地图找客条件");
    });
  }
  if(btnOsmMore){
    btnOsmMore.addEventListener("click", function(){
      if(msEngine !== "osm" || mapResultSource !== "osm" || !osmLastState) return;
      runOsmScrape(osmLastState.country, osmLastState.city, osmLastState.radius, osmLastState.kw, true);
    });
  }
  document.getElementById("btnMapNextPage").addEventListener("click", function(){
    var p = resolveSearchInputs();
    runGmapsScrape(p.country, p.city, p.kw, true);
  });
  document.getElementById("btnExportMapCsv").addEventListener("click", function(){
    if(!mapLeads.length) return;
    if(mapResultSource === "gmaps" || mapLeads.some(function(x){ return x && x._source === "gmaps"; })){
      showToast("按 Google Maps Platform 条款，Google 检索结果禁止导出 CSV");
      return;
    }
    var exportable = mapLeads.filter(function(r){ return r && r._entityKind !== "zone"; });
    if(!exportable.length){
      showToast("当前结果均为工业园区/地理片区线索，无单一企业可导出 CSV");
      return;
    }
    var lines = ["# Source: OpenStreetMap contributors (ODbL)","Company,Country,City,Category,Phone,Email,Website,Address,MapLink"];
    exportable.forEach(function(r){
      lines.push([qCsv(r.company),qCsv(r.country),qCsv(r.city),qCsv(r.category),qCsv(r.phone),qCsv(r.email),qCsv(r.website),qCsv(r.address),qCsv(r.mapsUrl)].join(","));
    });
    downloadFile("friesgo-osm-leads-"+localDateStr()+".csv", "\ufeff"+lines.join("\n"), "text/csv;charset=utf-8");
    showToast("已导出 " + exportable.length + " 家免费地图企业名单（CSV）");
  });

  window._resetOsmThrottle = function(){ osmLastReqAt = 0; osmCooldownUntil = 0; };
  window._syncMapCityChips = function(){ renderCityChips(msCountry.value); };

  /* ===== MODULE C: CSV Cleaner + MX Verifier + WhatsApp/Email Outreach ===== */
  function extractDom(str){
    if(!str) return "";
    str = String(str).trim().toLowerCase();
    if(str.indexOf("@") >= 0) return str.split("@")[1].split(/\s/)[0];
    return str.replace(/^https?:\/\//,"").replace(/^www\./,"").split("/")[0].split("?")[0];
  }
  function cleanPhone(p, country){ return cleanPhoneDigits(p, country); }
  function buildWaMsg(r){
    var cEn = resolveCountryEn(r.country || "");
    var lang = guessLang(cEn);
    var comp = r.company || "your team";
    var rawProd = ((document.getElementById("csvWaProd") || {}).value || "").trim();
    var customProd = rawProd ? window.FG_GEO.ensureEnglishProd(rawProd) : "steel structures, valves, pumps, cables & industrial machinery";
    if(lang==="vi") return "Chào Anh/Chị "+comp+", em từ FriesGo Global (nhà cung cấp "+customProd+" trực tiếp từ Trung Quốc, hỗ trợ C/O Form E giảm thuế). Em gửi bảng giá & tài liệu tham khảo nhé?";
    if(lang==="id") return "Halo "+comp+", saya dari FriesGo Global (pemasok "+customProd+" langsung dari Tiongkok, tersedia C/O Form E). Boleh kirim katalog & estimasi harga FOB/CIF?";
    if(lang==="es") return "Hola "+comp+", somos FriesGo Global (proveedor directo desde China de "+customProd+"). ¿Podemos enviarle nuestro catálogo técnico y precios FOB/CIF?";
    if(lang==="pt") return "Olá "+comp+", somos a FriesGo Global (fornecedora direta da China de "+customProd+"). Podemos enviar nosso catálogo técnico e cotação FOB/CIF?";
    if(lang==="ar") return "مرحباً "+comp+"، نحن FriesGo Global (مورد "+customProd+" مباشرة من الصين). هل يمكننا إرسال الكتالوج الفني وعرض السعر FOB/CIF؟";
    if(lang==="th") return "สวัสดีครับ "+comp+" เราคือ FriesGo Global ผู้ส่งออก "+customProd+" ตรงจากจีน (ออก Form E ได้) ขออนุญาตส่งแคตตาล็อกและราคา FOB/CIF นะครับ?";
    if(window.FG_I18N_CATALOG && typeof window.FG_I18N_CATALOG.buildWhatsAppDirectLink === "function"){
      var built = window.FG_I18N_CATALOG.buildWhatsAppDirectLink("", cEn, { company: comp, product: customProd, lang: lang });
      if(built && built.msg) return built.msg;
    }
    return "Hello "+comp+", this is FriesGo Global (factory-direct industrial supplier in China: "+customProd+"). May I share our 1-page spec sheet & FOB/CIF quote?";
  }

  function parseCsvText(raw){
    raw = String(raw || "").replace(/^\ufeff/, "").trim();
    if(!raw) return [];
    // Auto-detect delimiter (tab vs semicolon vs comma)
    var firstLine = raw.split(/\r?\n/)[0] || "";
    var sep = (firstLine.indexOf("\t") >= 0) ? "\t" : ((firstLine.split(";").length > firstLine.split(",").length) ? ";" : ",");
    var rows = [], cur = [], val = "", inQ = false;
    for(var i=0; i<raw.length; i++){
      var ch = raw[i], nxt = raw[i+1];
      if(inQ){
        if(ch === '"' && nxt === '"'){ val += '"'; i++; }
        else if(ch === '"'){ inQ = false; }
        else val += ch;
      } else {
        if(ch === '"'){ inQ = true; }
        else if(ch === sep){ cur.push(val.trim()); val = ""; }
        else if(ch === "\n" || (ch === "\r" && nxt === "\n")){
          if(ch === "\r") i++;
          cur.push(val.trim());
          if(cur.some(function(x){ return x!==""; })) rows.push(cur);
          cur = []; val = "";
        } else if(ch !== "\r"){ val += ch; }
      }
    }
    if(val.length || cur.length){ cur.push(val.trim()); if(cur.some(function(x){ return x!==""; })) rows.push(cur); }
    if(!rows.length) return [];

    // Strict header detection: never drop a single-row paste, and never treat rows containing emails/URLs/phones as headers
    var h0 = rows[0].map(function(x){ return x.toLowerCase().trim(); });
    var looksLikeData = h0.some(function(x){
      return /@/.test(x) || /^https?:\/\/|^www\./i.test(x) || x.replace(/[^\d]/g,"").length >= 7;
    });
    var headerHits = 0;
    var headerRe = /^(company|company\s*name|business|business\s*name|consignee|importer|buyer|name|client|customer|country|nation|region|email|e-mail|mail|phone|tel|telephone|mobile|whatsapp|web|website|site|domain|url|address|category|notes?|hs|hs\s*code|hscode|shipments?|shipment\s*count|containers?|teu|arrival|last\s*arrival|shipment\s*date|supplier|shipper|exporter|公司|公司名|公司名称|收货人|进口商|名称|客户|客户名|国家|邮箱|电邮|电话|手机|官网|网站|地址|海关编码|hs编码|税号|票数|柜数|提单数|最近到港|提单日期|原供应商|发货人)$/;
    h0.forEach(function(x){ if(headerRe.test(x)) headerHits++; });
    var hasHeader = (rows.length >= 2) && !looksLikeData && (headerHits >= 2 || (h0.length === 1 && headerHits === 1));
    var start = hasHeader ? 1 : 0;
    function findCol(re, fallback){
      if(!hasHeader) return fallback;
      for(var k=0; k<h0.length; k++){ if(re.test(h0[k])) return k; }
      return -1;
    }
    var iComp = findCol(/company|business|consignee|importer|buyer|title|name|公司|收货人|进口商|名称|客户/, 0);
    var iCountry = findCol(/country|nation|国家/, 1);
    var iEmail = findCol(/email|e-mail|mail|邮箱/, 2);
    var iPhone = findCol(/phone|tel|mobile|whatsapp|电话|手机/, 3);
    var iWeb = findCol(/web|site|domain|url|官网|网站/, 4);
    var iHs = findCol(/hs\s*code|hscode|^hs$|hs编码|海关编码|税号/, -1);
    var iShip = findCol(/shipments?|containers?|teu|票数|柜数|提单数/, -1);
    var iArr = findCol(/last\s*arrival|arrival|shipment\s*date|最近到港|提单日/, -1);
    var iSup = findCol(/supplier|shipper|exporter|原供应商|发货人/, -1);

    var out = [];
    for(var r=start; r<rows.length; r++){
      var row = rows[r];
      var comp = iComp>=0 ? (row[iComp]||"") : (row[0]||"");
      var country = iCountry>=0 ? (row[iCountry]||"") : "";
      var email = iEmail>=0 ? (row[iEmail]||"") : "";
      var phone = iPhone>=0 ? (row[iPhone]||"") : "";
      var web = iWeb>=0 ? (row[iWeb]||"") : "";
      // Smart scan cells if email/website ended up in another column
      row.forEach(function(cell){
        if(!email && /@/.test(cell) && /\./.test(cell)) email = cell;
        if(!web && /^https?:\/\/|^www\./i.test(cell)) web = cell;
      });
      if(!comp && !email && !phone && !web) continue;
      var blParts = [];
      if(iHs>=0 && row[iHs]) blParts.push("HS " + row[iHs]);
      if(iShip>=0 && row[iShip]) blParts.push(/^\d+$/.test(row[iShip]) ? (row[iShip] + "票提单") : row[iShip]);
      if(iArr>=0 && row[iArr]) blParts.push("到港 " + row[iArr]);
      if(iSup>=0 && row[iSup]) blParts.push("原供 " + String(row[iSup]).slice(0, 26));
      out.push({
        company:comp || extractDom(email||web) || "未命名客户",
        country:resolveCountryEn(country) || country,
        email:email,
        phone:phone,
        website:web,
        customsInfo:blParts.join(" · ")
      });
    }
    return out;
  }

  var csvShowAll = false;
  function ingestLeads(list, replaceMode){
    var merged = replaceMode ? [] : csvLeads.slice();
    if(replaceMode) csvShowAll = false;
    var seen = Object.create(null);
    merged.forEach(function(x){
      var cEx = resolveCountryEn(x.country || "") || x.country || "";
      var k = window.FG_CORE.buildLeadDedupeKey({
        company: x.company, country: cEx, email: x.email, phone: x.phone, website: x.website
      }, COUNTRY_DIAL);
      if(k) seen[k] = 1;
    });
    var added = 0, dup = 0, susAdded = 0;
    list.forEach(function(raw){
      var cNorm = resolveCountryEn(raw.country || "") || raw.country || "";
      var dom = extractDom(raw.email || raw.website);
      var isFree = !!(dom && FREE_DOMAINS[dom]);
      var key = window.FG_CORE.buildLeadDedupeKey({
        company: raw.company, country: cNorm, email: raw.email, phone: raw.phone, website: raw.website
      }, COUNTRY_DIAL);
      if(key && seen[key]){ dup++; return; }
      if(key) seen[key] = 1;
      var rk = window.FG_FRESH ? window.FG_FRESH.detectLeadRisk(raw) : {suspect:"", suspectLabel:"", isRoleEmail:false};
      if(rk.suspect) susAdded++;
      var phParsed = analyzePhone(raw.phone || "", cNorm);
      merged.push({
        company: raw.company || dom || "未知企业",
        country: cNorm,
        email: raw.email || "",
        phone: raw.phone || "",
        website: raw.website || "",
        category: raw.category || "",
        customsInfo: raw.customsInfo || "",
        domain: dom,
        isFree: isFree,
        suspect: rk.suspect,
        suspectLabel: rk.suspectLabel,
        isRoleEmail: rk.isRoleEmail,
        _phInfo: phParsed,
        mxStatus: isFree ? "free" : (dom ? "pending" : "none"),
        mxDetail: isFree ? "免费邮箱" : (dom ? "未验证" : "无域名")
      });
      added++;
    });
    csvLeads = merged;
    renderCsvTable();
    showToast("已导入 " + added + " 条客户" + (dup ? "（去重 " + dup + " 条）" : "") + (susAdded ? ("｜发现 " + susAdded + " 条疑似货代/非工业主体") : ""));
  }
  window.getCsvLeadsCount = function(){ return csvLeads.length; };

  var csvFilterRunSeq = 0;
  var csvFilterTimer = null;
  var csvLastCommittedFilter = "all";

  function syncCsvFilterPillsUi(activeVal){
    var pills = document.getElementById("csvFilterPills");
    if(!pills) return;
    pills.querySelectorAll("button[data-csvf]").forEach(function(x){
      x.setAttribute("aria-pressed", x.getAttribute("data-csvf") === activeVal ? "true" : "false");
    });
  }

  function hideCsvFilterProgress(){
    var wrap = document.getElementById("csvFilterProgressWrap");
    if(wrap){
      wrap.hidden = true;
      wrap.removeAttribute("data-csv-filtering");
    }
  }

  function cancelActiveCsvFilter(restorePrev){
    csvFilterRunSeq++;
    if(csvFilterTimer){ clearTimeout(csvFilterTimer); csvFilterTimer = null; }
    hideCsvFilterProgress();
    if(restorePrev){
      csvFilter = csvLastCommittedFilter;
      syncCsvFilterPillsUi(csvFilter);
    }
  }

  function matchesCsvFilter(r, flt){
    if(flt === "clean") return !r.suspect;
    if(flt === "suspect") return !!r.suspect;
    if(flt === "corp") return !r.isFree && !r.suspect && r.mxStatus === "ok";
    if(flt === "wa"){ var ph = r._phInfo || analyzePhone(r.phone, r.country); return ph.digits.length >= 7; }
    if(flt === "free") return r.isFree;
    return true;
  }

  function renderCsvSliceDom(shown, tot, activeFlt){
    var tb = document.getElementById("csvTbody");
    if(!tb) return;
    if(!shown.length){
      tb.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:18px">' + (activeFlt === "corp" && tot ? "暂无已通过邮箱检查的非货代企业，请先点击「批量查邮箱能否收信（MX）」。" : "当前筛选条件下无客户记录。") + '</td></tr>';
      return;
    }
    var maxPreview = (typeof window !== "undefined" && window.innerWidth <= 640 && tot > 2000) ? 200 : 500;
    var limit = csvShowAll ? shown.length : Math.min(shown.length, maxPreview);
    var renderSlice = shown.slice(0, limit);
    var moreRowHtml = shown.length > limit
      ? ('<tr class="csv-more-row"><td colspan="6" style="text-align:center;padding:12px;background:var(--surface2)">当前极速预览前 <b>'+limit+'</b> / <b>'+shown.length+'</b> 条（全部 '+tot+' 条均已纳入去重统计与 CSV 导出） <button type="button" class="pill" data-csv-showall="1" style="min-height:28px;padding:3px 10px;font-size:12px;margin-left:8px">展开全部 '+shown.length+' 条</button></td></tr>')
      : '';

    // Cache evaluateCountryContactTiming per country per render pass (avoids 500x repeated Intl.DateTimeFormat calls!)
    var timingCache = Object.create(null);
    var hasTimingFn = Boolean(window.FG_CORE && typeof window.FG_CORE.evaluateCountryContactTiming === "function");

    tb.innerHTML = renderSlice.map(function(o){
      var r = o.r, i = o.i;
      var badge = "";
      if(r.mxStatus === "ok") badge = '<span class="mx-ok" title="'+esc(r.mxDetail||"")+'"><i class="sd-g"></i>域名可收信</span>';
      else if(r.mxStatus === "bad") badge = '<span class="mx-bad" title="'+esc(r.mxDetail||"")+'"><i class="sd-r"></i>明确不可收信</span>';
      else if(r.mxStatus === "error") badge = '<span class="mx-warn" title="DNS 线路暂时超时，可再次点击批量核验重试"><i class="sd-n"></i>暂时失败·可重试</span>';
      else if(r.mxStatus === "free") badge = '<span class="mx-warn"><i class="sd-y"></i>免费邮箱</span>';
      else if(r.mxStatus === "pending") badge = '<span class="src-ok"><i class="sd-n"></i>未验证 ('+esc(r.domain)+')</span>';
      else badge = '<span class="src-ok">— 无邮箱/域名</span>';
      if(r.isRoleEmail) badge += ' <span class="src-ok" title="info@/sales@ 等公共泛邮箱，建议配合猜邮箱工具找采购负责人直邮">· 泛邮箱</span>';

      var phInfo = r._phInfo || analyzePhone(r.phone, r.country);
      var digits = phInfo.digits;
      var tmWa = null;
      if(digits.length >= 7 && r.country && hasTimingFn){
        if(!Object.prototype.hasOwnProperty.call(timingCache, r.country)){
          timingCache[r.country] = window.FG_CORE.evaluateCountryContactTiming(r.country);
        }
        tmWa = timingCache[r.country];
      }
      var waDot = tmWa ? (tmWa.dot + " ") : "💬 ";
      var waTimeTip = tmWa ? ("｜" + tmWa.statusLabel + " · " + tmWa.actionAdvice) : "";
      var waRedWarn = (tmWa && tmWa.level === "red") ? '<div style="font-size:11px;color:var(--danger);font-weight:700;margin-top:2px">🌙 当地休假/深夜，建议暂缓秒发防拉黑</div>' : '';
      var waHtml = digits.length >= 7
        ? ('<a class="pill good-btn" style="min-height:26px;padding:2px 8px;font-size:11.5px" target="_blank" rel="noopener noreferrer" title="WhatsApp 链接：'+esc(phInfo.formatted)+(phInfo.autoAddedCc?'（已按目的国补国际区号，请确认后发送）':'')+esc(waTimeTip)+'" href="https://wa.me/'+digits+'?text='+encodeURIComponent(buildWaMsg(r))+'">'+waDot+esc(phInfo.formatted)+'</a>'
          + waRedWarn
          + (phInfo.autoAddedCc ? ('<div class="src-ok" style="margin-top:2px">'+esc(phInfo.raw)+' → '+esc(phInfo.formatted)+'</div>') : '')
          + (phInfo.needsConfirm ? ('<div style="font-size:11px;color:var(--high);font-weight:700;margin-top:2px">⚠️ 请核对区号</div>') : ''))
        : '<span class="src-ok">—</span>';
      var safeWebHref = r.website ? window.FG_CORE.safeHttpUrl(r.website.indexOf("http")===0 ? r.website : ("https://" + r.website)) : "";
      var webHtml = safeWebHref
        ? ('<a target="_blank" rel="noopener noreferrer" href="'+esc(safeWebHref)+'">'+esc(extractDom(r.website))+'</a>')
        : '<span class="src-ok">—</span>';
      var blBadge = r.customsInfo ? ('<div style="margin-top:3px"><span class="fta-tag" style="margin-left:0">🚢 提单买家：'+esc(r.customsInfo)+'</span></div>') : '';
      var susBadge = r.suspect ? ('<div style="margin-top:3px"><span class="mx-warn" style="font-size:11px">'+esc(r.suspectLabel)+'（提单常见代收货人，建议核实或剔除）</span></div>') : '';

      return '<tr'+(r.suspect?' style="background:color-mix(in srgb,var(--med-bg) 45%,transparent)"':'')+'>'
        + '<td><b>'+esc(r.company)+'</b>'+blBadge+susBadge+'</td>'
        + '<td>'+esc(CN[r.country]||r.country||"—")+'</td>'
        + '<td>'+(r.email ? ('<div style="font-size:12px">'+esc(r.email)+'</div>') : '')+badge+'</td>'
        + '<td>'+waHtml+'</td>'
        + '<td style="font-size:12px">'+webHtml+'</td>'
        + '<td style="white-space:nowrap"><button class="pill" type="button" data-csv-em="'+i+'" style="min-height:26px;padding:2px 8px;font-size:11.5px">写信</button> '
        + '<button class="pill" type="button" data-csv-crm="'+i+'" style="min-height:26px;padding:2px 8px;font-size:11.5px">存入客户</button> '
        + '<button class="pill" type="button" data-csv-dd="'+i+'" style="min-height:26px;padding:2px 8px;font-size:11.5px">查背景</button></td></tr>';
    }).join("") + moreRowHtml;
  }

  function renderCsvTable(opts){
    cancelActiveCsvFilter(false);
    var tot = csvLeads.length;
    var nOk = 0, nWa = 0, nFree = 0, nBad = 0, nErr = 0, nPend = 0, nSus = 0, nRole = 0;
    var uniqCompMap = Object.create(null);
    var uniqueCompanies = 0;
    for(var sIdx = 0; sIdx < tot; sIdx++){
      var r = csvLeads[sIdx];
      var cKey = String(r.company || "").trim().toLowerCase().replace(/\s+/g, " ");
      if(cKey && !uniqCompMap[cKey]){ uniqCompMap[cKey] = 1; uniqueCompanies++; }
      if(r.mxStatus==="ok") nOk++;
      else if(r.mxStatus==="bad") nBad++;
      else if(r.mxStatus==="error") nErr++;
      else if(r.mxStatus==="pending") nPend++;
      if(r.isFree) nFree++;
      if(r.suspect) nSus++;
      if(r.isRoleEmail) nRole++;
      var ph = r._phInfo || (r._phInfo = analyzePhone(r.phone, r.country));
      if(ph.digits.length >= 7) nWa++;
    }
    var susCntEl = document.getElementById("csvSuspectCnt");
    if(susCntEl) susCntEl.textContent = String(nSus);
    var purgeBtn = document.getElementById("btnPurgeSuspect");
    if(purgeBtn) purgeBtn.hidden = !nSus;

    var countHeadline = (uniqueCompanies > 0 && uniqueCompanies !== tot)
      ? ("共 " + tot + " 条联系记录（" + uniqueCompanies + " 家企业）")
      : ("共 " + tot + " 家去重企业记录");
    document.getElementById("csvStats").textContent = tot
      ? (countHeadline + " ｜ 域名可收信 " + nOk + (nPend ? (" ｜ 未检查 " + nPend) : "") + " ｜ 有 WhatsApp " + nWa + (nSus ? (" ｜ 疑似货代/非终端 " + nSus) : "") + (nRole ? (" ｜ 公共邮箱前缀 " + nRole) : "") + " ｜ 免费邮箱 " + nFree + (nBad ? (" ｜ 明确不可收信 " + nBad) : "") + (nErr ? (" ｜ 暂时失败 " + nErr) : ""))
      : "尚未导入名单";

    var targetFlt = csvFilter;
    var useChunked = Boolean(opts && opts.asyncChunked && (tot > 1500 || window._fgCsvForceChunkSize));
    if(!useChunked){
      var shownSync = [];
      for(var idx = 0; idx < tot; idx++){
        if(matchesCsvFilter(csvLeads[idx], targetFlt)) shownSync.push({ r: csvLeads[idx], i: idx });
      }
      csvLastCommittedFilter = targetFlt;
      renderCsvSliceDom(shownSync, tot, targetFlt);
      return;
    }

    // Chunked async filter pass with live progress indicator and explicit Cancel support
    var myRun = ++csvFilterRunSeq;
    var chunkSize = Math.max(100, Number(window._fgCsvForceChunkSize) || 2500);
    var wrap = document.getElementById("csvFilterProgressWrap");
    var txtEl = document.getElementById("csvFilterProgressText");
    var barEl = document.getElementById("csvFilterProgressBar");
    if(wrap){ wrap.hidden = false; wrap.setAttribute("data-csv-filtering", "1"); }
    if(txtEl) txtEl.textContent = "⏳ 正在分块筛选 " + tot + " 条名单（0%）…";
    if(barEl) barEl.style.width = "0%";

    var shownAsync = [];
    var cursor = 0;
    function runChunk(){
      if(myRun !== csvFilterRunSeq) return;
      var end = Math.min(tot, cursor + chunkSize);
      for(var i = cursor; i < end; i++){
        if(matchesCsvFilter(csvLeads[i], targetFlt)) shownAsync.push({ r: csvLeads[i], i: i });
      }
      cursor = end;
      var pct = tot ? Math.round((cursor / tot) * 100) : 100;
      if(txtEl) txtEl.textContent = "⏳ 正在分块筛选 " + tot + " 条名单（" + pct + "% · 已匹配 " + shownAsync.length + " 条）…";
      if(barEl) barEl.style.width = pct + "%";
      if(cursor < tot){
        csvFilterTimer = setTimeout(runChunk, 0);
      } else {
        csvFilterTimer = null;
        csvLastCommittedFilter = targetFlt;
        hideCsvFilterProgress();
        renderCsvSliceDom(shownAsync, tot, targetFlt);
      }
    }
    csvFilterTimer = setTimeout(runChunk, 0);
  }

  var btnCancelCsvFilter = document.getElementById("btnCancelCsvFilter");
  if(btnCancelCsvFilter){
    btnCancelCsvFilter.addEventListener("click", function(){
      cancelActiveCsvFilter(true);
      showToast("已取消本次筛选，保持上一视图");
    });
  }

  var btnPurgeSuspect = document.getElementById("btnPurgeSuspect");
  if(btnPurgeSuspect){
    btnPurgeSuspect.addEventListener("click", function(){
      var before = csvLeads.length;
      csvLeads = csvLeads.filter(function(r){ return !r.suspect; });
      var removed = before - csvLeads.length;
      if(csvFilter === "suspect"){ csvFilter = "all"; syncCsvFilterPillsUi("all"); }
      renderCsvTable();
      showToast("已一键剔除 " + removed + " 条疑似货代/物流及非工业主体");
    });
  }

  document.getElementById("btnPushToCsv").addEventListener("click", function(){
    if(!mapLeads.length) return;
    if(mapResultSource === "gmaps" || mapLeads.some(function(x){ return x && x._source === "gmaps"; })){
      showToast("按 Google Maps 条款，谷歌地图搜索结果不可送入批量查邮箱");
      return;
    }
    var pushable = mapLeads.filter(function(r){ return r && r._entityKind !== "zone"; });
    if(!pushable.length){
      showToast("当前结果均为工业园区/地理片区线索，无单一企业可送入查邮箱");
      return;
    }
    ingestLeads(pushable, false);
    navigateTo("csv-workbench");
  });
  document.getElementById("btnUploadCsv").addEventListener("click", function(){ document.getElementById("csvFileInput").click(); });
  document.getElementById("csvFileInput").addEventListener("change", function(e){
    var f = e.target.files[0]; if(!f) return;
    var rd = new FileReader();
    rd.onload = function(){
      var parsed = parseCsvText(rd.result);
      if(!parsed.length){ showToast("未在文件中识别到有效客户行"); return; }
      var isAppend = Boolean(document.getElementById("csvAppendMode") && document.getElementById("csvAppendMode").checked);
      ingestLeads(parsed, !isAppend);
    };
    rd.readAsText(f);
    e.target.value = "";
  });
  document.getElementById("btnParseCsv").addEventListener("click", function(){
    var txt = document.getElementById("csvPasteInput").value;
    var parsed = parseCsvText(txt);
    if(!parsed.length){ showToast("请先粘贴客户名单内容"); return; }
    var isAppend = Boolean(document.getElementById("csvAppendMode") && document.getElementById("csvAppendMode").checked);
    ingestLeads(parsed, !isAppend);
  });
  document.getElementById("btnLoadSampleCsv").addEventListener("click", function(){
    var sample = [
      {company:"Saigon Industrial Valve & Pump JSC", country:"Vietnam", email:"procurement@saigonvalve.vn", phone:"0903 899 112", website:"https://saigonvalve.vn"},
      {company:"Monterrey Acero y Estructuras S.A.", country:"Mexico", email:"compras@monterreyacero.mx", phone:"+52 81 8345 6789", website:"https://monterreyacero.mx"},
      {company:"Al-Dammam Gulf Piping & Valves", country:"Saudi Arabia", email:"info@gulfpiping.sa", phone:"+966 13 842 9900", website:"https://gulfpiping.sa"},
      {company:"Global Sea & Air Freight Forwarding LLC", country:"United States", email:"sales@globalseafreight-example.com", phone:"+1 310 555 0199", website:"https://globalseafreight-example.com"},
      {company:"PT Nusantara Mining Supply", country:"Indonesia", email:"nusantara.buyer@gmail.com", phone:"0812-5588-7766", website:""},
      {company:"Fake Shell Test Trading Ltd", country:"Nigeria", email:"ceo@nonexistent-domain-xyz9988.com", phone:"", website:"nonexistent-domain-xyz9988.com"}
    ];
    ingestLeads(sample, true);
  });

  var mxRunSeq = 0;
  var mxRunning = false;
  var btnVerifyMxEl = document.getElementById("btnVerifyAllMx");
  var btnStopMxEl = document.getElementById("btnStopMx");
  function finishMxRun(lbl){
    mxRunning = false;
    if(btnVerifyMxEl){
      btnVerifyMxEl.disabled = false;
      btnVerifyMxEl.textContent = lbl || "⚡ 批量查邮箱能否收信（MX）";
    }
    if(btnStopMxEl) btnStopMxEl.hidden = true;
  }
  if(btnStopMxEl){
    btnStopMxEl.addEventListener("click", function(){
      mxRunSeq++;
      finishMxRun();
      renderCsvTable();
      showToast("已停止批量检查邮箱（MX）");
    });
  }

  document.getElementById("btnClearCsv").addEventListener("click", function(){
    mxRunSeq++;
    finishMxRun();
    cancelActiveCsvFilter(false);
    csvLeads = [];
    csvShowAll = false;
    csvFilter = "all";
    csvLastCommittedFilter = "all";
    syncCsvFilterPillsUi("all");
    document.getElementById("csvPasteInput").value = "";
    renderCsvTable();
    showToast("已清空名单");
  });
  var waProdEl = document.getElementById("csvWaProd");
  if(waProdEl){
    var waDebounce = null;
    waProdEl.addEventListener("input", function(){
      clearTimeout(waDebounce);
      waDebounce = setTimeout(function(){ renderCsvTable({ asyncChunked: true }); }, 200);
    });
  }
  document.getElementById("csvFilterPills").addEventListener("click", function(e){
    var b = e.target.closest("button[data-csvf]"); if(!b) return;
    csvFilter = b.getAttribute("data-csvf");
    syncCsvFilterPillsUi(csvFilter);
    if(csvLeads.length > 2000 && window.innerWidth <= 640){
      showToast("📱 当前名单较大（" + csvLeads.length + " 条），仅渲染前 200 条预览以保持手机流畅");
    }
    renderCsvTable({ asyncChunked: true });
  });

  btnVerifyMxEl.addEventListener("click", function(){
    if(mxRunning){
      showToast("批量邮箱检查正在运行中，可点击「停止检查」中断");
      return;
    }
    var targets = csvLeads.filter(function(r){ return !r.isFree && r.domain && (r.mxStatus === "pending" || r.mxStatus === "error"); });
    if(!targets.length){ showToast("没有待检查的企业邮箱域名（已完成或暂无域名）"); return; }
    if(typeof fetch !== "function"){ showToast("当前环境不支持在线邮箱检查"); return; }
    var mySeq = ++mxRunSeq;
    mxRunning = true;
    var done = 0, total = targets.length;
    btnVerifyMxEl.disabled = true;
    btnVerifyMxEl.textContent = "检查中 (0/" + total + ")…";
    if(btnStopMxEl) btnStopMxEl.hidden = false;
    showToast("开始检查 " + total + " 个企业邮箱能否收信（MX）…");
    var cache = {};
    function checkOne(row){
      var dom = window.FG_CORE.extractCleanDomain(row.domain);
      if(!dom){
        row.mxStatus = "bad";
        row.mxDetail = "域名格式非法";
        return Promise.resolve();
      }
      if(!cache[dom]){
        cache[dom] = window.queryDoh(dom, "MX", 4500)
          .then(function(j){
            var validMx = window.extractValidMxRecords ? window.extractValidMxRecords(j) : [];
            var hasMx = validMx.length > 0;
            return {status: hasMx ? "ok" : "bad", detail: hasMx ? ("域名可收信: " + validMx[0].data) : "未查到有效企业邮局（不可收信）"};
          })
          .catch(function(){
            return {status: "error", detail: "暂时失败·可重试"};
          });
      }
      return cache[dom].then(function(res){
        if(mySeq !== mxRunSeq) return;
        row.mxStatus = res.status;
        row.mxDetail = res.detail;
      });
    }
    var idx = 0;
    function nextBatch(){
      if(mySeq !== mxRunSeq) return;
      var slice = targets.slice(idx, idx + 5);
      idx += 5;
      if(!slice.length){
        finishMxRun();
        renderCsvTable();
        showToast("已完成 " + total + " 个企业邮箱收信检查（MX）");
        return;
      }
      Promise.all(slice.map(checkOne)).then(function(){
        if(mySeq !== mxRunSeq) return;
        done += slice.length;
        if(btnVerifyMxEl) btnVerifyMxEl.textContent = "核验中 (" + Math.min(done, total) + "/" + total + ")…";
        renderCsvTable();
        setTimeout(nextBatch, 120);
      });
    }
    nextBatch();
  });

  document.getElementById("btnExportCleanCsv").addEventListener("click", function(){
    if(!csvLeads.length){ showToast("请先导入名单"); return; }
    var exportRows = csvFilter === "clean" ? csvLeads.filter(function(r){ return !r.suspect; }) : csvLeads;
    var lines = ["Company,Country,Lead_Clean_Flag,Email,Role_Email,Domain,MX_Status,Phone,WhatsApp_Link,Website,Customs_BL_Info"];
    exportRows.forEach(function(r){
      var d = cleanPhone(r.phone, r.country);
      var wa = d.length >= 7 ? ("https://wa.me/" + d) : "";
      lines.push([qCsv(r.company),qCsv(r.country),qCsv(r.suspectLabel||"正常工业/贸易主体"),qCsv(r.email),qCsv(r.isRoleEmail?"泛邮箱":"直邮/普通"),qCsv(r.domain),qCsv(r.mxStatus),qCsv(r.phone),qCsv(wa),qCsv(r.website),qCsv(r.customsInfo||"")].join(","));
    });
    downloadFile("friesgo-cleaned-leads-"+localDateStr()+".csv", "\ufeff"+lines.join("\n"), "text/csv;charset=utf-8");
    showToast("已导出清洗后名单（" + exportRows.length + " 条 CSV）");
  });

  document.getElementById("csvTbody").addEventListener("click", function(e){
    var bShowAll = e.target.closest("button[data-csv-showall]");
    if(bShowAll){
      csvShowAll = true;
      renderCsvTable();
      return;
    }
    var bEm = e.target.closest("button[data-csv-em]");
    if(bEm){
      var r = csvLeads[+bEm.getAttribute("data-csv-em")]; if(!r) return;
      var rawEm = String(r.email || "").trim();
      var isValidEm = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEm);
      if(typeof window.loadIntoEmailGen === "function"){
        var emOpts = r.customsInfo ? { emType: "first", emSignal: "import", signalNote: r.customsInfo } : undefined;
        window.loadIntoEmailGen(r.country || "Vietnam", guessLang(r.country||""), ((document.getElementById("csvWaProd")||{}).value||"").trim(), r.company, isValidEm ? rawEm : "", emOpts);
      }
      if(rawEm && !isValidEm){
        showToast("⚠️ 该条邮箱格式无效（" + rawEm + "），已打开写信器但未填入无效邮箱，请修正后再发信");
      } else if(!rawEm){
        showToast("ℹ️ 该条暂无邮箱，已打开写信器，请先补全收件人邮箱");
      }
      return;
    }
    var bCrm = e.target.closest("button[data-csv-crm]");
    if(bCrm){
      var rC = csvLeads[+bCrm.getAttribute("data-csv-crm")]; if(!rC) return;
      var csvNote = (rC.customsInfo ? ("提单记录：" + rC.customsInfo + "｜") : "") + (rC.suspectLabel ? (rC.suspectLabel + "｜") : "") + (rC.mxDetail ? ("邮局状态：" + rC.mxDetail) : "");
      var csvProd = ((document.getElementById("csvWaProd")||{}).value||"").trim();
      var cCloudSt = (window.FG_CLOUD && typeof window.FG_CLOUD.getState === "function") ? window.FG_CLOUD.getState() : null;
      if(cCloudSt && cCloudSt.loggedIn && !cCloudSt.requireTotpSetup && window.FG_CLOUD_UI && typeof window.FG_CLOUD_UI.saveMapLeadToCloud === "function"){
        window.FG_CLOUD_UI.saveMapLeadToCloud({
          company: rC.company, country: rC.country || "Vietnam", email: rC.email || "",
          phone: rC.phone || "", website: rC.website || "", product: csvProd,
          note: csvNote, source: "customs_csv"
        });
        return;
      }
      if(typeof window.addCustomerToCrm === "function"){
        window.addCustomerToCrm({
          company: rC.company, country: rC.country || "Vietnam", email: rC.email || "",
          phone: rC.phone || "", website: rC.website || "",
          product: csvProd,
          source: rC.customsInfo ? "海关提单导入" : "导表查邮箱",
          note: csvNote
        });
      }
      return;
    }
    var bDd = e.target.closest("button[data-csv-dd]");
    if(bDd){
      var r2 = csvLeads[+bDd.getAttribute("data-csv-dd")]; if(!r2) return;
      if(typeof window.loadIntoDd === "function") window.loadIntoDd(r2.country || "Vietnam", r2.company, r2.website || r2.domain, r2.email);
    }
  });
});

/* ===== V2.1 M1/M2-A: Lightweight In-App Team Feedback & Co-Creation Modal ===== */
window.FG_BUILD_META = { version: "v2.1-m2a", schemaVersion: 3, buildDate: "2026-11-28" };
window.FG_CORE.safeInit("FeedbackModal", function(){
  var FB_STORAGE_KEY = "friesgo_m1_feedback_v1";
  var APP_VER = window.FG_BUILD_META.version;
  var lastSanitizedErr = "";

  function captureSanitizedErr(raw){
    var s = String(raw || "").trim();
    if(!s) return;
    if(window.FG_CORE && typeof window.FG_CORE.redactPii === "function"){
      s = window.FG_CORE.redactPii(s);
    }
    lastSanitizedErr = s.slice(0, 140);
  }
  window.addEventListener("error", function(ev){
    if(ev && ev.message) captureSanitizedErr(ev.message);
  });
  window.addEventListener("unhandledrejection", function(ev){
    var r = ev && ev.reason;
    if(r) captureSanitizedErr(typeof r === "string" ? r : (r.message || "Promise rejection"));
  });

  var modal = document.getElementById("feedbackModal");
  if(!modal) return;
  var catEl = document.getElementById("fbCategory");
  var msgEl = document.getElementById("fbMessage");
  var ctxBox = document.getElementById("fbContextPreview");
  var warnBox = document.getElementById("fbSensitiveWarn");
  var checkWrap = document.getElementById("fbManualCheckWrap");
  var checkOk = document.getElementById("fbManualCheckOk");
  var cntEl = document.getElementById("fbLocalCount");
  var listEl = document.getElementById("fbLocalList");
  var clearBtn = document.getElementById("btnFbClearLocal");

  function loadSavedFeedback(){
    try {
      var arr = JSON.parse(localStorage.getItem(FB_STORAGE_KEY) || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch(e){ return []; }
  }
  function saveFeedbackList(arr){
    try { localStorage.setItem(FB_STORAGE_KEY, JSON.stringify((arr || []).slice(0, 100))); } catch(e){}
  }

  function detectActiveCountry(){
    var selIds = ["msCountry","qcCountry","emCountry","ddCountry","lfCountry"];
    for(var i = 0; i < selIds.length; i++){
      var el = document.getElementById(selIds[i]);
      if(el && el.value && el.closest("section.block.fg-active")) return el.value;
    }
    return "未选定";
  }

  function buildCurrentFeedback(){
    var toolLabel = (TOOL_META[currentToolId] && TOOL_META[currentToolId].tool)
      ? (TOOL_META[currentToolId].tool.label + " (" + (currentInnerId || currentToolId) + ")")
      : (currentToolId || "home-workspace");
    var profSel = document.getElementById("globalProdProfile");
    var profText = (profSel && profSel.selectedOptions && profSel.selectedOptions[0]) ? profSel.selectedOptions[0].textContent : "all";
    var ua = String((navigator && navigator.userAgent) || "");
    var isWx = /MicroMessenger/i.test(ua);
    var envLabel = /iPhone|iPad/i.test(ua) ? "iOS Safari/浏览器" : (/Android/i.test(ua) ? "Android 浏览器" : "桌面浏览器");
    var vp = (window.innerWidth || 0) + "x" + (window.innerHeight || 0);
    return window.FG_CORE.buildSanitizedFeedbackCard({
      category: catEl ? catEl.value : "新功能建议",
      message: msgEl ? msgEl.value : "",
      activeTool: toolLabel,
      activeCountry: detectActiveCountry(),
      prodProfile: profText,
      viewport: vp,
      isWeChat: isWx,
      envLabel: envLabel,
      appVersion: APP_VER,
      lastError: lastSanitizedErr
    });
  }

  function refreshPreview(){
    var built = buildCurrentFeedback();
    if(ctxBox) ctxBox.textContent = built.cardText;
    var risks = built.sensitiveRisks || { hasRisk: false, requiresManualReview: false, reasons: [] };
    if(warnBox){
      if(risks.hasRisk){
        warnBox.hidden = false;
        warnBox.className = "v2-guard-bar " + (risks.requiresManualReview ? "lv-red" : "lv-yellow");
        warnBox.textContent = "⚠️ 敏感内容提醒：" + risks.reasons.join("；") + "。";
      } else {
        warnBox.hidden = true;
        warnBox.textContent = "";
      }
    }
    if(checkWrap){
      checkWrap.hidden = !risks.requiresManualReview;
      if(!risks.requiresManualReview && checkOk) checkOk.checked = false;
    }
    return built;
  }

  function verifyPrivacyGuardOrWarn(built){
    var risks = (built && built.sensitiveRisks) || { requiresManualReview: false };
    if(risks.requiresManualReview && !(checkOk && checkOk.checked)){
      showToast("检测到疑似客户姓名或公司名：请先删改自由文本，或勾选「已人工核查确认脱敏」后再继续");
      if(msgEl) msgEl.focus();
      return false;
    }
    return true;
  }
  window._checkFeedbackPrivacyGuard = function(){
    var built = refreshPreview();
    return verifyPrivacyGuardOrWarn(built);
  };

  function renderLocalFeedbackList(){
    var items = loadSavedFeedback();
    if(cntEl) cntEl.textContent = String(items.length);
    if(clearBtn) clearBtn.hidden = !items.length;
    if(!listEl) return;
    if(!items.length){
      listEl.innerHTML = '<div class="src-ok" style="white-space:normal">暂无本机暂存记录。可先填一句话点「复制反馈卡片发群」或「存入本机试用记录」。</div>';
      return;
    }
    listEl.innerHTML = items.slice(0, 20).map(function(it){
      return '<div class="fb-log-item">'
        + '<div><b>[' + esc(it.category || "反馈") + ']</b> ' + esc(it.message || "（无正文）") + '</div>'
        + '<div class="src-ok" style="margin-top:2px;white-space:normal">' + esc((it.context && it.context.timestamp) || "") + ' · ' + esc((it.context && it.context.activeTool) || "") + ' · ' + esc((it.context && it.context.viewport) || "") + '</div>'
        + '</div>';
    }).join("");
  }

  function openModal(){
    modal.hidden = false;
    if(checkOk) checkOk.checked = false;
    refreshPreview();
    renderLocalFeedbackList();
    if(msgEl) setTimeout(function(){ msgEl.focus(); }, 40);
  }
  function closeModal(){
    modal.hidden = true;
  }

  ["btnOpenFeedback","btnFooterFeedback","btnMobileFeedback"].forEach(function(id){
    var b = document.getElementById(id);
    if(b) b.addEventListener("click", openModal);
  });
  ["btnCloseFeedback","btnFbCancelFooter"].forEach(function(id){
    var bc = document.getElementById(id);
    if(bc) bc.addEventListener("click", closeModal);
  });
  modal.addEventListener("click", function(e){ if(e.target === modal) closeModal(); });
  document.addEventListener("keydown", function(e){
    if(e.key === "Escape" && !modal.hidden) closeModal();
  });
  if(catEl) catEl.addEventListener("change", refreshPreview);
  if(msgEl) msgEl.addEventListener("input", function(){
    if(checkOk) checkOk.checked = false;
    refreshPreview();
  });

  var btnCopy = document.getElementById("btnFbCopyCard");
  if(btnCopy){
    btnCopy.addEventListener("click", function(){
      var built = refreshPreview();
      if(!verifyPrivacyGuardOrWarn(built)) return;
      window._lastFeedbackCardText = built.cardText;
      if(navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(built.cardText)
          .then(function(){ showToast("已复制反馈卡片（请发群前再次确认无敏感词）"); })
          .catch(function(){ showToast("已生成反馈卡片（请在上方预览框手动复制）"); });
      } else {
        showToast("已生成反馈卡片（请在上方预览框手动复制）");
      }
    });
  }

  var btnSave = document.getElementById("btnFbSaveLocal");
  if(btnSave){
    btnSave.addEventListener("click", function(){
      var rawMsg = (msgEl ? msgEl.value : "").trim();
      if(!rawMsg){
        showToast("请先用一句话填写遇到的问题或改进建议");
        if(msgEl) msgEl.focus();
        return;
      }
      var built = refreshPreview();
      if(!verifyPrivacyGuardOrWarn(built)) return;
      var list = loadSavedFeedback();
      list.unshift(built);
      saveFeedbackList(list);
      if(msgEl) msgEl.value = "";
      if(checkOk) checkOk.checked = false;
      refreshPreview();
      renderLocalFeedbackList();
      showToast("已存入本机试用反馈记录（共 " + list.length + " 条）");
    });
  }

  var btnExport = document.getElementById("btnFbExportAll");
  if(btnExport){
    btnExport.addEventListener("click", function(){
      var list = loadSavedFeedback();
      var txt = list.length
        ? list.map(function(it, idx){ return "=== 反馈 #" + (idx + 1) + " ===\n" + it.cardText; }).join("\n\n")
        : refreshPreview().cardText;
      downloadFile("friesgo-m1-feedback-" + localDateStr() + ".txt", txt, "text/plain;charset=utf-8");
      showToast("已导出 " + (list.length || 1) + " 条脱敏反馈记录");
    });
  }

  if(clearBtn){
    clearBtn.addEventListener("click", function(){
      saveFeedbackList([]);
      renderLocalFeedbackList();
      showToast("已清空本机试用反馈记录");
    });
  }
});

updateFollowBadge();
updateSaveBackupStatus(false);
if(typeof window.refreshQuoteClientSelect === "function") window.refreshQuoteClientSelect();
if(window.FG_FRESH){
  window.FG_FRESH.syncTradeBadges();
  window.FG_FRESH.markPolicies();
}
renderTools();
render();
renderHomeWorkspace();
if(window.FG_STORE){
  window._fgStoreReadyPromise = window.FG_STORE.init({ cnMap: CN, defaultOwner: defaultOwner })
    .then(function(st){
      applyStoreStateToMemory(st);
      updateSaveBackupStatus(false);
      if(window.FG_STORE.isReadOnlyHigherSchema()){
        var wb = document.getElementById("storageWarnBanner");
        if(wb){
          wb.hidden = false;
          wb.textContent = "🔒 数据版本保护提醒：当前浏览器本地数据为更高版本，已自动开启只读保护防止误覆盖，请刷新至最新版本使用。";
        }
      }
      return st;
    })
    .catch(function(err){
      showStorageError(err && err.message ? err.message : "本机存储初始化失败");
    });
}
(function(){
  var radarDeepId = "";
  try {
    if(typeof URLSearchParams === "function"){
      radarDeepId = (new URLSearchParams(location.search).get("radar") || "").trim();
    }
  } catch(e){}
  if(radarDeepId && typeof window.openRadarDeepLink === "function"){
    window.openRadarDeepLink(radarDeepId);
  } else {
    var rawHash = (location.hash || "").replace(/^#/, "").trim();
    if(rawHash){
      navigateTo(rawHash, {skipScroll:true, replaceHash:true});
    } else {
      try { if("scrollRestoration" in history) history.scrollRestoration = "manual"; } catch(e){}
      navigateTo("home-workspace", {skipScroll:true, skipHash:true});
      try { window.scrollTo(0, 0); } catch(e){}
    }
  }
  function syncFromHistory(ev){
    var stNav = ev && ev.state && ev.state.fgNav;
    var h = stNav || (location.hash || "").replace(/^#/, "").trim() || "home-workspace";
    if((currentInnerId || currentToolId) !== h){
      navigateTo(h, {skipScroll:true, skipHash:true, innerId: (ev && ev.state && ev.state.innerId) || undefined});
    }
  }
  window.addEventListener("popstate", syncFromHistory);
  window.addEventListener("hashchange", syncFromHistory);
})();
/* 「云端重跑任务」自动指向当前部署所在仓库（fork 部署时不再跳到原作者仓库） */
(function(){
  try {
    var h = location.hostname, m = h.match(/^([a-z0-9-]+)\.github\.io$/i);
    var seg = location.pathname.split("/").filter(Boolean)[0];
    var a = document.getElementById("lnkCloudRerun");
    if(a && m && seg) a.href = "https://github.com/" + m[1] + "/" + seg + "/actions";
  } catch(e){}
  var mBtn = document.getElementById("btnMobileMoreNav");
  var mDrw = document.getElementById("mobileMoreDrawer");
  if(mBtn && mDrw){
    mBtn.addEventListener("click", function(ev){
      ev.stopPropagation();
      var nextOpen = mDrw.hidden;
      mDrw.hidden = !nextOpen;
      mBtn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
    });
    document.addEventListener("click", function(ev){
      if(!mDrw.hidden && !mDrw.contains(ev.target) && ev.target !== mBtn){
        mDrw.hidden = true;
        mBtn.setAttribute("aria-expanded", "false");
      }
    });
    mDrw.addEventListener("click", function(ev){
      if(ev.target.closest("button,a")){
        mDrw.hidden = true;
        mBtn.setAttribute("aria-expanded", "false");
      }
    });
  }
})();

/* ===== V5.4 30-Day Local Tool Usage Telemetry (Data-Driven Pruning Support) ===== */
(function(w){
  var USAGE_KEY = "friesgo_tool_usage_v1";
  function load(){
    try { return JSON.parse(localStorage.getItem(USAGE_KEY) || "{}"); } catch(e){ return {}; }
  }
  function save(obj){
    try { localStorage.setItem(USAGE_KEY, JSON.stringify(obj)); } catch(e){}
  }
  function track(toolKey){
    if(!toolKey) return;
    var now = Date.now();
    var cutoff = now - 30 * 86400000;
    var db = load();
    var rec = db[toolKey] || { count: 0, lastAt: 0, days: {} };
    var day = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
    rec.count = Number(rec.count || 0) + 1;
    rec.lastAt = now;
    rec.days = rec.days || {};
    rec.days[day] = Number(rec.days[day] || 0) + 1;
    // Prune days older than 30d
    Object.keys(rec.days).forEach(function(d){ if(Date.parse(d) < cutoff) delete rec.days[d]; });
    db[toolKey] = rec;
    save(db);
  }
  function getReport(){
    var db = load();
    return Object.keys(db).map(function(k){
      var r = db[k] || {};
      var sum30 = Object.keys(r.days || {}).reduce(function(s, d){ return s + Number(r.days[d] || 0); }, 0);
      return { toolId: k, hits30d: sum30 || Number(r.count || 0), totalHits: Number(r.count || 0), lastAt: r.lastAt || 0 };
    }).sort(function(a, b){ return b.hits30d - a.hits30d; });
  }
  w.FG_TOOL_USAGE = { VERSION: "5.4.0", track: track, getReport: getReport };
})(window);

/* ===== V5.4 PWA Service Worker Registration (Offline Trade-Show Ready) ===== */
(function(){
  if(!("serviceWorker" in navigator)) return;
  if(/[?&]nosw=1(?:&|$)/i.test(location.search || "")) return;
  var proto = location.protocol;
  if(proto !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") return;
  window.addEventListener("load", function(){
    navigator.serviceWorker.register("./sw.js").catch(function(){});
  });
})();
