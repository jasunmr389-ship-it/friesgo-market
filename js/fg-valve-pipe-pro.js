/* FriesGo Global V5.2 — Valve & PE/HDPE Pipe Order-Closing Pro Suite
 * Modular companion providing:
 *   1. Formal Corporate A4 PDF Quotation / Proforma Invoice (PI) Generator (mounts in #quote-calc)
 *   2. ISO 4427 PE100 HDPE Pipe Nesting (大管套小管) Container Load Optimizer & Valve DN/PN/Class Converter (mounts in #container-calc)
 *   3. WhatsApp Daily Anti-Ban Safety Guardrail & Multilingual Spintax Anti-Duplicate Rewriter (window.FG_WA_GUARD)
 */
(function (w, d) {
  "use strict";

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function utc8DateStr() {
    var dt = new Date(Date.now() + 8 * 3600 * 1000);
    return dt.toISOString().slice(0, 10);
  }

  /* ==================== 1. WhatsApp Anti-Ban Safety Guard & Spintax Rewriter ==================== */
  var WA_GUARD_KEY = "friesgo_wa_daily_guard_v1";
  var WA_SAFE_DAILY_LIMIT = 15;

  function loadWaGuardRaw() {
    var today = utc8DateStr();
    try {
      var raw = JSON.parse(localStorage.getItem(WA_GUARD_KEY) || "{}");
      if (raw && raw.date === today && typeof raw.count === "number") return raw;
    } catch (e) {}
    return { date: today, count: 0, lastAt: 0 };
  }

  function getWaDailyStats() {
    var st = loadWaGuardRaw();
    var c = st.count || 0;
    var level = c >= 19 ? "red" : c >= 13 ? "yellow" : "green";
    var badgeText =
      level === "red"
        ? "🔴 今日 WhatsApp 已联 " + c + "/" + WA_SAFE_DAILY_LIMIT + " 人（高风险，建议换号或发 RFQ（询价单）链接）"
        : level === "yellow"
        ? "🟡 今日 WhatsApp 已联 " + c + "/" + WA_SAFE_DAILY_LIMIT + " 人（快到新号上限，请间隔≥5分钟）"
        : "🟢 今日 WhatsApp 已联 " + c + "/" + WA_SAFE_DAILY_LIMIT + " 人（防封号）";
    return { date: st.date, count: c, limit: WA_SAFE_DAILY_LIMIT, level: level, badgeText: badgeText };
  }

  function recordWaSend() {
    var st = loadWaGuardRaw();
    st.count = (st.count || 0) + 1;
    st.lastAt = Date.now();
    try {
      localStorage.setItem(WA_GUARD_KEY, JSON.stringify(st));
    } catch (e) {}
    return getWaDailyStats();
  }

  var SPINTAX_OPENERS = {
    en: ["Hello", "Hi there", "Greetings", "Good day"],
    ar: ["مرحباً", "أهلاً بك", "السلام عليكم", "تحية طيبة"],
    es: ["Hola", "Saludos", "Buenos días", "Un gusto saludarle"],
    pt: ["Olá", "Saudações", "Bom dia", "Tudo bem"],
    ru: ["Здравствуйте", "Добрый день", "Приветствую"],
    vi: ["Xin chào", "Chào anh/chị", "Rất vui được kết nối"],
    id: ["Halo", "Selamat siang", "Salam hangat"],
    ms: ["Hai", "Salam sejahtera", "Selamat hari"],
    th: ["สวัสดีครับ", "ยินดีที่ได้ติดต่อครับ"],
    fr: ["Bonjour", "Salutations", "Ravi de vous contacter"],
    tr: ["Merhaba", "İyi günler", "Selamlar"],
    zh: ["您好", "你好", "很高兴联系您"],
  };

  var SPINTAX_CLOSERS = {
    en: [
      "Happy to share factory FOB/CIF pricing & test certificates.",
      "Let me know your DN size & PN rating for a fast factory quote.",
      "Can send our spec sheet & 40HQ loading estimate right away.",
    ],
    ar: [
      "يسعدنا إرسال قائمة الأسعار وشهادات الفحص من المصنع مباشرة.",
      "يرجى مشاركة المقاس والضغط المطلوب لإعداد عرض سعر سريع.",
    ],
    es: [
      "Con gusto enviamos cotización directa de fábrica y fichas técnicas.",
      "Indíquenos diámetro DN y presión PN para cotizar hoy mismo.",
    ],
    pt: [
      "Podemos enviar cotação direta de fábrica e certificados de teste.",
      "Informe o diâmetro DN e pressão PN para orçamento rápido.",
    ],
    ru: [
      "Готовы оперативно направить заводской прайс и сертификаты испытаний.",
      "Уточните DN и PN — подготовим расчёт FOB/CIF сегодня.",
    ],
    vi: [
      "Rất sẵn lòng gửi báo giá xuất xưởng và chứng chỉ kiểm định ngay.",
      "Anh/chị cho xin quy cách DN/PN để nhà máy báo giá nhanh nhất.",
    ],
    id: [
      "Kami siap kirim harga langsung pabrik & sertifikat uji hidrostatis.",
      "Infokan ukuran DN/SDR agar kami hitung estimasi kontainer 40HQ.",
    ],
    ms: [
      "Kami sedia kongsi harga terus kilang dan sijil ujian tekanan.",
      "Kongsikan saiz DN & SDR untuk sebut harga segera.",
    ],
  };

  var _spinStep = 0;
  function rewriteOpeningSpintax(text, lang) {
    var s = String(text || "").trim();
    if (!s) return "";
    var lg = String(lang || "en").toLowerCase().slice(0, 2);
    var openers = SPINTAX_OPENERS[lg] || SPINTAX_OPENERS.en;
    var closers = SPINTAX_CLOSERS[lg] || SPINTAX_CLOSERS.en;
    _spinStep = (_spinStep + 1) % 997;
    var chosenOpen = openers[_spinStep % openers.length];
    var chosenClose = closers[_spinStep % closers.length];

    // Replace existing leading greeting if recognized, otherwise prepend naturally
    var replaced = s;
    var allOpenRe = new RegExp("^(" + openers.map(function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + ")([,，!！\\s]+)", "i");
    if (allOpenRe.test(replaced)) {
      replaced = replaced.replace(allOpenRe, chosenOpen + "$2");
    } else {
      replaced = chosenOpen + ", " + replaced;
    }

    // Rotate trailing CTA variation cleanly without duplicating
    closers.forEach(function (cl) {
      if (replaced.indexOf(cl) >= 0) replaced = replaced.replace(cl, "").trim();
    });
    return (replaced.replace(/\s+$/g, "") + " " + chosenClose).trim();
  }

  w.FG_WA_GUARD = {
    VERSION: "5.2.0",
    getDailyStats: getWaDailyStats,
    recordSend: recordWaSend,
    rewriteOpeningSpintax: rewriteOpeningSpintax,
  };

  /* ==================== 2. ISO 4427 PE100 HDPE Pipe Nesting & Valve Engineering Data ==================== */
  var PE_STD_ODS = [63, 75, 90, 110, 125, 140, 160, 180, 200, 225, 250, 280, 315, 355, 400, 450, 500, 560, 630];
  var PE_SDR_MAP = {
    "11": { sdr: 11, pn: "PN16 (1.6 MPa)" },
    "13.6": { sdr: 13.6, pn: "PN12.5 (1.25 MPa)" },
    "17": { sdr: 17, pn: "PN10 (1.0 MPa)" },
    "21": { sdr: 21, pn: "PN8 (0.8 MPa)" },
  };
  var CONTAINER_SPECS = {
    "40HQ": { label: "40'HQ 高柜 (11.8m 管长)", wMm: 2340, hMm: 2580, lenM: 11.8, maxKg: 26500 },
    "40HQ_USEU": { label: "40'HQ 欧美严控限重 (11.8m · 限22吨)", wMm: 2340, hMm: 2580, lenM: 11.8, maxKg: 22000 },
    "20GP": { label: "20'GP 小柜 (5.8m 管长)", wMm: 2340, hMm: 2280, lenM: 5.8, maxKg: 24000 },
  };

  function calcPePipeMetrics(odMm, sdrNum) {
    var wall = Math.max(2.0, Number((odMm / sdrNum).toFixed(1)));
    var idMm = Number((odMm - 2 * wall).toFixed(1));
    // PE100 density 0.955 g/cm3 * 1.03 ISO wall tolerance factor
    var kgPerM = Number((Math.PI * (odMm - wall) * wall * 0.000955 * 1.03).toFixed(3));
    return { odMm: odMm, sdr: sdrNum, wallMm: wall, idMm: idMm, kgPerM: kgPerM };
  }

  function calcHexPackCount(wMm, hMm, odMm) {
    var d = odMm * 1.02; // 2% handling tolerance
    if (d > wMm || d > hMm) return 0;
    var rowStep = d * 0.866;
    var rows = 1 + Math.floor((hMm - d) / rowStep);
    var total = 0;
    for (var r = 0; r < rows; r++) {
      if (r % 2 === 0) total += Math.floor(wMm / d);
      else total += Math.floor((wMm - d * 0.5) / d);
    }
    return total;
  }

  function computePeNestingPlan(outerOdMm, sdrKey, ctnKey, clearanceMm) {
    var sdrInfo = PE_SDR_MAP[String(sdrKey)] || PE_SDR_MAP["17"];
    var ctn = CONTAINER_SPECS[ctnKey] || CONTAINER_SPECS["40HQ"];
    var clr = Math.max(10, Number(clearanceMm) || 18);
    var outer = calcPePipeMetrics(Number(outerOdMm) || 315, sdrInfo.sdr);
    var spaceCnt = calcHexPackCount(ctn.wMm, ctn.hMm, outer.odMm);
    var singlePipeKg = outer.kgPerM * ctn.lenM;
    var maxByWeight = singlePipeKg > 0 ? Math.floor(ctn.maxKg / singlePipeKg) : 0;
    var basePipes = Math.min(spaceCnt, maxByWeight);
    var baseMeters = Number((basePipes * ctn.lenM).toFixed(1));
    var baseTons = Number(((basePipes * singlePipeKg) / 1000).toFixed(2));

    var layers = [
      {
        level: 1,
        role: "外层主管",
        odMm: outer.odMm,
        wallMm: outer.wallMm,
        idMm: outer.idMm,
        kgPerM: outer.kgPerM,
        pipes: basePipes,
        meters: baseMeters,
        tons: baseTons,
      },
    ];

    var remainingKg = Math.max(0, ctn.maxKg - basePipes * singlePipeKg);
    var curId = outer.idMm;
    var level = 2;
    while (level <= 4 && basePipes > 0) {
      var targetMaxOd = curId - clr;
      var bestInnerOd = 0;
      for (var i = PE_STD_ODS.length - 1; i >= 0; i--) {
        if (PE_STD_ODS[i] <= targetMaxOd) {
          bestInnerOd = PE_STD_ODS[i];
          break;
        }
      }
      if (!bestInnerOd) break;
      var inner = calcPePipeMetrics(bestInnerOd, sdrInfo.sdr);
      var innerPipeKg = inner.kgPerM * ctn.lenM;
      var affordablePipes = innerPipeKg > 0 ? Math.min(basePipes, Math.floor(remainingKg / innerPipeKg)) : 0;
      if (affordablePipes <= 0) break;
      var lMeters = Number((affordablePipes * ctn.lenM).toFixed(1));
      var lTons = Number(((affordablePipes * innerPipeKg) / 1000).toFixed(2));
      layers.push({
        level: level,
        role: "第 " + (level - 1) + " 层内套管",
        odMm: inner.odMm,
        wallMm: inner.wallMm,
        idMm: inner.idMm,
        kgPerM: inner.kgPerM,
        pipes: affordablePipes,
        meters: lMeters,
        tons: lTons,
      });
      remainingKg = Math.max(0, remainingKg - affordablePipes * innerPipeKg);
      curId = inner.idMm;
      level++;
    }

    var totalMeters = Number(layers.reduce(function (s, l) { return s + l.meters; }, 0).toFixed(1));
    var totalTons = Number(layers.reduce(function (s, l) { return s + l.tons; }, 0).toFixed(2));
    var extraMeters = Number((totalMeters - baseMeters).toFixed(1));
    var freightSavedPct = totalMeters > baseMeters && totalMeters > 0 ? Number((((totalMeters - baseMeters) / totalMeters) * 100).toFixed(1)) : 0;

    return {
      container: ctn,
      sdr: sdrInfo,
      outer: outer,
      basePipes: basePipes,
      baseMeters: baseMeters,
      baseTons: baseTons,
      layers: layers,
      totalMeters: totalMeters,
      totalTons: totalTons,
      extraMeters: extraMeters,
      freightSavedPct: freightSavedPct,
      weightUtilPct: Number(((totalTons * 1000 / ctn.maxKg) * 100).toFixed(1)),
    };
  }

  var VALVE_DN_TABLE = [
    { dn: 15, inch: '1/2"', peOd: 20, flEnPn16: "95 mm (4xM12)", flAnsi150: "89 mm (4x1/2\")" },
    { dn: 20, inch: '3/4"', peOd: 25, flEnPn16: "105 mm (4xM12)", flAnsi150: "98 mm (4x1/2\")" },
    { dn: 25, inch: '1"', peOd: 32, flEnPn16: "115 mm (4xM12)", flAnsi150: "108 mm (4x1/2\")" },
    { dn: 40, inch: '1-1/2"', peOd: 50, flEnPn16: "150 mm (4xM16)", flAnsi150: "127 mm (4x1/2\")" },
    { dn: 50, inch: '2"', peOd: 63, flEnPn16: "165 mm (4xM16)", flAnsi150: "152 mm (4x5/8\")" },
    { dn: 65, inch: '2-1/2"', peOd: 75, flEnPn16: "185 mm (4xM16)", flAnsi150: "178 mm (4x5/8\")" },
    { dn: 80, inch: '3"', peOd: 90, flEnPn16: "200 mm (8xM16)", flAnsi150: "191 mm (4x5/8\")" },
    { dn: 100, inch: '4"', peOd: 110, flEnPn16: "220 mm (8xM16)", flAnsi150: "229 mm (8x5/8\")" },
    { dn: 125, inch: '5"', peOd: 140, flEnPn16: "250 mm (8xM16)", flAnsi150: "254 mm (8x3/4\")" },
    { dn: 150, inch: '6"', peOd: 160, flEnPn16: "285 mm (8xM20)", flAnsi150: "279 mm (8x3/4\")" },
    { dn: 200, inch: '8"', peOd: 225, flEnPn16: "340 mm (12xM20)", flAnsi150: "343 mm (8x3/4\")" },
    { dn: 250, inch: '10"', peOd: 280, flEnPn16: "405 mm (12xM24)", flAnsi150: "406 mm (12x7/8\")" },
    { dn: 300, inch: '12"', peOd: 315, flEnPn16: "460 mm (12xM24)", flAnsi150: "483 mm (12x7/8\")" },
    { dn: 350, inch: '14"', peOd: 355, flEnPn16: "520 mm (16xM24)", flAnsi150: "533 mm (12x1\")" },
    { dn: 400, inch: '16"', peOd: 400, flEnPn16: "580 mm (16xM27)", flAnsi150: "597 mm (16x1\")" },
    { dn: 500, inch: '20"', peOd: 500, flEnPn16: "715 mm (20xM30)", flAnsi150: "699 mm (20x1-1/8\")" },
    { dn: 600, inch: '24"', peOd: 630, flEnPn16: "840 mm (20xM33)", flAnsi150: "813 mm (20x1-1/4\")" },
    { dn: 800, inch: '32"', peOd: 800, flEnPn16: "1025 mm (24xM36)", flAnsi150: "1060 mm (28x1-1/2\")" },
    { dn: 1000, inch: '40"', peOd: 1000, flEnPn16: "1255 mm (28xM39)", flAnsi150: "1289 mm (36x1-1/2\")" },
    { dn: 1200, inch: '48"', peOd: 1200, flEnPn16: "1485 mm (32xM45)", flAnsi150: "1511 mm (44x1-1/2\")" },
  ];

  var VALVE_PN_TABLE = [
    { pn: "PN10", bar: "10 bar", mpa: "1.0 MPa", psi: "145 PSI", ansi: "Class 125 / 150", jis: "10K", peSdr: "PE100 SDR17" },
    { pn: "PN16", bar: "16 bar", mpa: "1.6 MPa", psi: "232 PSI", ansi: "Class 150", jis: "10K / 16K", peSdr: "PE100 SDR11" },
    { pn: "PN25", bar: "25 bar", mpa: "2.5 MPa", psi: "362 PSI", ansi: "Class 150–300", jis: "20K", peSdr: "PE100 SDR7.4" },
    { pn: "PN40", bar: "40 bar", mpa: "4.0 MPa", psi: "580 PSI", ansi: "Class 300", jis: "30K", peSdr: "钢制/球铁阀" },
    { pn: "PN64", bar: "64 bar", mpa: "6.4 MPa", psi: "928 PSI", ansi: "Class 400", jis: "40K", peSdr: "高压锻钢阀" },
    { pn: "PN100", bar: "100 bar", mpa: "10.0 MPa", psi: "1450 PSI", ansi: "Class 600", jis: "63K", peSdr: "API 600 锻钢" },
  ];

  /* ==================== 3. Formal Corporate A4 PDF Quotation / PI Generator ==================== */
  var DOC_I18N = {
    en: { qt: "COMMERCIAL QUOTATION", pi: "PROFORMA INVOICE (PI)", buyer: "BUYER / CONSIGNEE", meta: "QUOTATION DETAILS", item: "Product & Technical Specification", qty: "Qty", unit: "Unit", price: "Unit Price", amt: "Amount", terms: "COMMERCIAL TERMS & QUALITY ASSURANCE" },
    zh: { qt: "COMMERCIAL QUOTATION 正式商业报价单", pi: "PROFORMA INVOICE 形式发票 (PI)", buyer: "买方 / 收货人 BUYER", meta: "报价单信息 DETAILS", item: "产品品名与技术规格 Description & Specs", qty: "数量 Qty", unit: "单位", price: "单价 Unit Price", amt: "总金额 Amount", terms: "贸易条款与出厂质保 COMMERCIAL TERMS & QC" },
    es: { qt: "COTIZACIÓN COMERCIAL / QUOTATION", pi: "FACTURA PROFORMA (PI)", buyer: "COMPRADOR / BUYER", meta: "DETALLES / DETAILS", item: "Descripción y Especificación Técnica", qty: "Cant.", unit: "Und.", price: "Precio Unit.", amt: "Subtotal", terms: "TÉRMINOS COMERCIALES Y GARANTÍA DE CALIDAD" },
    ar: { qt: "عرض سعر رسمي · COMMERCIAL QUOTATION", pi: "فاتورة مبدئية · PROFORMA INVOICE", buyer: "المشتري / BUYER", meta: "بيانات العرض / DETAILS", item: "المنتج والمواصفات الفنية / Description", qty: "الكمية", unit: "الوحدة", price: "سعر الوحدة", amt: "الإجمالي", terms: "الشروط التجارية وضمان الجودة / TERMS & QC" },
    ru: { qt: "КОММЕРЧЕСКОЕ ПРЕДЛОЖЕНИЕ / QUOTATION", pi: "ПРОФОРМА-ИНВОЙС / PROFORMA INVOICE", buyer: "ПОКУПАТЕЛЬ / BUYER", meta: "ДЕТАЛИ / DETAILS", item: "Наименование и спецификация", qty: "Кол-во", unit: "Ед.", price: "Цена", amt: "Сумма", terms: "КОММЕРЧЕСКИЕ УСЛОВИЯ И КОНТРОЛЬ КАЧЕСТВА" },
  };

  function copyTextSafe(txt, onOk) {
    var s = String(txt || "");
    if (!s) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(s).then(function () {
        if (onOk) onOk();
      }).catch(function () {
        fallbackCopy(s, onOk);
      });
      return;
    }
    fallbackCopy(s, onOk);
  }

  function fallbackCopy(s, onOk) {
    try {
      var ta = d.createElement("textarea");
      ta.value = s;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0";
      d.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, s.length);
      var ok = d.execCommand("copy");
      ta.remove();
      if (ok && onOk) onOk();
    } catch (e) {}
  }

  function injectProStyles() {
    if (d.getElementById("fgValvePipeProStyles")) return;
    var st = d.createElement("style");
    st.id = "fgValvePipeProStyles";
    st.textContent =
      "#fgPdfQuoteModal .fg-modal-dialog{overflow-x:hidden;max-height:92vh;overflow-y:auto;max-width:760px;width:96vw}" +
      "#fgPdfQuoteModal .fg-modal-head{display:flex;align-items:center;justify-content:space-between;gap:10px}" +
      "#fgPdfQuoteModal #btnClosePdfQuoteModal{white-space:nowrap;flex-shrink:0}" +
      ".fg-pdf-items-head{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1.6fr) 70px 62px 86px 32px;gap:6px;font-size:11px;font-weight:700;color:var(--muted);padding:0 2px 4px}" +
      ".pdf-item-row{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1.6fr) 70px 62px 86px 32px;gap:6px;align-items:center}" +
      ".pdf-item-row input{width:100%;min-width:0;min-height:34px;padding:5px 8px;font-size:12.5px;border:1px solid var(--line);border-radius:8px;background:var(--surface);color:var(--ink);font-family:inherit;box-sizing:border-box}" +
      ".pdf-item-row input:focus{outline:none;border-color:var(--orange)}" +
      ".pdf-item-row .pdf-del-btn{min-height:32px;padding:2px 6px;font-size:13px;justify-content:center;width:100%}" +
      ".fg-pdf-live-tot{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 11px;border-radius:9px;background:var(--orange-soft);border:1px solid color-mix(in srgb,var(--orange) 30%,var(--line));font-size:12.5px;margin-bottom:10px;color:var(--ink)}" +
      ".fg-pdf-live-tot b{color:var(--orange);font-size:14.5px}" +
      "@media(max-width:640px){" +
      "  .fg-pdf-items-head{display:none}" +
      "  .pdf-item-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) 34px;padding:8px;border:1px solid var(--line);border-radius:9px;background:var(--surface)}" +
      "  .pdf-item-row [data-pi='desc']{grid-column:1/-1}" +
      "  .pdf-item-row [data-pi='spec']{grid-column:1/-1}" +
      "  #fgPdfQuoteModal .fg-pdf-bottom-grid{grid-template-columns:1fr!important}" +
      "}";
    d.head.appendChild(st);
  }

  function buildCorporateQuoteHtml(cfg) {
    var langKey = DOC_I18N[cfg.lang] ? cfg.lang : "en";
    var isRtl = langKey === "ar";
    var t = DOC_I18N[langKey] || DOC_I18N.en;
    var docTitle = cfg.docType === "pi" ? t.pi : t.qt;
    var cur = cfg.currency || "USD";
    var items = Array.isArray(cfg.items) && cfg.items.length ? cfg.items : [{ desc: cfg.product || "Industrial Gate Valve DN150 PN16", spec: cfg.spec || "API 600 / EN 593", qty: 100, unit: "PCS", unitPrice: 120 }];
    var subtotal = 0;
    var rowsHtml = items
      .map(function (it, idx) {
        var q = Math.max(0, Number(it.qty) || 0);
        var up = Math.max(0, Number(it.unitPrice) || 0);
        var amt = q * up;
        subtotal += amt;
        return (
          "<tr>" +
          '<td style="text-align:center">' + (idx + 1) + "</td>" +
          "<td><b>" + esc(it.desc) + "</b>" + (it.spec ? '<div style="font-size:11.5px;color:#475569;margin-top:2px">' + esc(it.spec) + "</div>" : "") + "</td>" +
          '<td style="text-align:end;direction:ltr">' + esc(q.toLocaleString()) + "</td>" +
          '<td style="text-align:center">' + esc(it.unit || "PCS") + "</td>" +
          '<td style="text-align:end;direction:ltr">' + esc(cur) + " " + up.toFixed(2) + "</td>" +
          '<td style="text-align:end;font-weight:700;direction:ltr">' + esc(cur) + " " + amt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "</td>" +
          "</tr>"
        );
      })
      .join("");
    var freight = Math.max(0, Number(cfg.freight) || 0);
    var grandTotal = subtotal + freight;

    return (
      '<!doctype html><html lang="' + esc(langKey) + '"' + (isRtl ? ' dir="rtl"' : "") + '><head><meta charset="utf-8">' +
      "<title>" + esc(cfg.quoteNo) + " - FriesGo Global</title>" +
      "<style>" +
      "@page{size:A4;margin:14mm}" +
      "*{box-sizing:border-box}body{margin:0;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Noto Sans SC',sans-serif;color:#0f172a;background:#fff;font-size:13px;line-height:1.55}" +
      ".bar-print{display:flex;justify-content:flex-end;gap:10px;margin-bottom:16px;padding-bottom:12px;border-bottom:1px dashed #cbd5e1}" +
      ".btn-p{background:#ea580c;color:#fff;border:none;border-radius:8px;padding:8px 16px;font-weight:700;cursor:pointer;font-size:13px}" +
      ".btn-s{background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer;font-size:13px}" +
      "@media print{.bar-print{display:none!important}body{padding:0}}" +
      ".sheet{max-width:820px;margin:0 auto}" +
      ".hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #ea580c;padding-bottom:14px;margin-bottom:16px;gap:16px}" +
      ".brand-t{font-size:22px;font-weight:900;color:#0f172a;letter-spacing:-.3px}.brand-s{font-size:12px;color:#475569;margin-top:2px}" +
      ".doc-t{font-size:18px;font-weight:900;color:#ea580c;text-align:end}.doc-no{font-size:12px;color:#334155;text-align:end;margin-top:4px}" +
      ".meta-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:16px}" +
      ".box{border:1px solid #e2e8f0;border-radius:8px;padding:11px 13px;background:#f8fafc}" +
      ".box h4{margin:0 0 6px;font-size:11px;color:#64748b;letter-spacing:.6px}" +
      "table{width:100%;border-collapse:collapse;margin-bottom:14px}" +
      "th{background:#0f172a;color:#fff;padding:8px 9px;font-size:12px;text-align:start}" +
      "td{border-bottom:1px solid #e2e8f0;padding:8px 9px;vertical-align:top}" +
      ".tot-box{margin-inline-start:auto;width:300px;border:1px solid #e2e8f0;border-radius:8px;padding:10px 14px;background:#fff7ed;margin-bottom:16px}" +
      ".tot-row{display:flex;justify-content:space-between;padding:3px 0;font-size:13px}" +
      ".tot-row.grand{border-top:1px solid #fdba74;margin-top:5px;padding-top:7px;font-size:15.5px;font-weight:900;color:#c2410c}" +
      ".terms{border:1px solid #e2e8f0;border-radius:8px;padding:12px 14px;font-size:12px;color:#334155;margin-bottom:20px}" +
      ".terms h4{margin:0 0 6px;font-size:11.5px;color:#0f172a;letter-spacing:.5px}" +
      ".terms ul{margin:0;padding-inline-start:18px}.terms li{margin:3px 0}" +
      ".sig-grid{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:26px;font-size:12px;color:#475569}" +
      ".sig-line{border-top:1px solid #94a3b8;margin-top:42px;padding-top:6px;font-weight:700;color:#0f172a}" +
      "</style></head><body>" +
      '<div class="sheet">' +
      '  <div class="bar-print"><button class="btn-s" onclick="window.close()">关闭预览</button><button class="btn-p" onclick="window.print()">🖨️ 打印 / 另存为正式 PDF</button></div>' +
      '  <div class="hdr">' +
      '    <div><div class="brand-t">FRIESGO GLOBAL</div><div class="brand-s">Industrial Valves · PE100 HDPE Piping Systems · Export Engineering Desk</div><div class="brand-s">ISO 9001:2015 · CE / PED · API 600 / EN 593 · ISO 4427 · EN 12266 Pressure Tested</div></div>' +
      '    <div><div class="doc-t">' + esc(docTitle) + '</div><div class="doc-no">No.: <b>' + esc(cfg.quoteNo) + "</b><br>Date: " + esc(cfg.date) + " · Valid: " + esc(cfg.validityDays || 15) + " Days</div></div>" +
      "  </div>" +
      '  <div class="meta-grid">' +
      '    <div class="box"><h4>' + esc(t.buyer) + "</h4>" +
      "      <div><b>" + esc(cfg.buyerCompany || "Valued Industrial Buyer") + "</b></div>" +
      (cfg.buyerContact ? "<div>Attn: " + esc(cfg.buyerContact) + "</div>" : "") +
      "      <div>Destination: " + esc(cfg.country || "International") + (cfg.destPort ? " · Port: " + esc(cfg.destPort) : "") + "</div>" +
      (cfg.buyerEmail ? "<div>Contact: " + esc(cfg.buyerEmail) + "</div>" : "") +
      "    </div>" +
      '    <div class="box"><h4>' + esc(t.meta) + "</h4>" +
      "      <div>Trade Term: <b>" + esc(cfg.incoterm || "FOB") + " " + esc(cfg.pol || "Ningbo / Shanghai, China") + "</b></div>" +
      "      <div>Currency: <b>" + esc(cur) + "</b> · Lead Time: <b>" + esc(cfg.leadTime || "15–25 Days") + "</b></div>" +
      "      <div>Payment: " + esc(cfg.payTerms || "30% T/T deposit, 70% balance against B/L copy") + "</div>" +
      "    </div>" +
      "  </div>" +
      "  <table><thead><tr><th style='width:42px;text-align:center'>#</th><th>" + esc(t.item) + "</th><th style='width:72px;text-align:end'>" + esc(t.qty) + "</th><th style='width:58px;text-align:center'>" + esc(t.unit) + "</th><th style='width:105px;text-align:end'>" + esc(t.price) + "</th><th style='width:120px;text-align:end'>" + esc(t.amt) + "</th></tr></thead><tbody>" +
      rowsHtml +
      "  </tbody></table>" +
      '  <div class="tot-box">' +
      '    <div class="tot-row"><span>Subtotal (' + esc(cfg.incoterm || "FOB") + "):</span><b style='direction:ltr'>" + esc(cur) + " " + subtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "</b></div>" +
      (freight > 0 ? '<div class="tot-row"><span>Ocean Freight &amp; Insurance:</span><b style="direction:ltr">' + esc(cur) + " " + freight.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "</b></div>" : "") +
      '    <div class="tot-row grand"><span>GRAND TOTAL:</span><span style="direction:ltr">' + esc(cur) + " " + grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "</span></div>" +
      "  </div>" +
      '  <div class="terms"><h4>' + esc(t.terms) + "</h4><ul>" +
      "    <li><b>Inspection &amp; QA:</b> " + esc(cfg.inspTerms || "100% Hydrostatic & Shell Pressure Tested per EN 12266 / API 598; SGS / BV / TUV third-party inspection supported.") + "</li>" +
      "    <li><b>Technical Documents:</b> " + esc(cfg.docTerms || "Commercial Invoice, Packing List, B/L, Mill Test Certificate (EN 10204 3.1), Hydrostatic Test Report & Certificate of Origin.") + "</li>" +
      "    <li><b>Export Packing:</b> Standard seaworthy plywood crates / steel-strapped pipe bundles (nesting loading optimization available for PE/HDPE pipes).</li>" +
      (cfg.remarks ? "<li><b>Remarks:</b> " + esc(cfg.remarks) + "</li>" : "") +
      "  </ul></div>" +
      '  <div class="sig-grid">' +
      '    <div>Seller Authorized Signature &amp; Stamp<div class="sig-line">FriesGo Global Export Desk</div></div>' +
      '    <div>Buyer Confirmation &amp; Chop<div class="sig-line">' + esc(cfg.buyerCompany || "Buyer Authorized Representative") + "</div></div>" +
      "  </div>" +
      "</div></body></html>"
    );
  }

  function parseNumericFromText(txt) {
    var m = String(txt || "").replace(/,/g, "").match(/([0-9]+(?:\.[0-9]+)?)/);
    return m ? Number(m[1]) : 0;
  }

  function mountPdfQuoteGenerator() {
    injectProStyles();
    var showRfqBtn = d.getElementById("btnShowRfq");
    if (!showRfqBtn || d.getElementById("btnOpenPdfQuote")) return;

    var pdfBtn = d.createElement("button");
    pdfBtn.type = "button";
    pdfBtn.id = "btnOpenPdfQuote";
    pdfBtn.className = "pill good-btn";
    pdfBtn.textContent = "📄 导出正式 PDF 报价单 / PI（形式发票）";
    showRfqBtn.insertAdjacentElement("afterend", pdfBtn);

    function refreshPdfLiveTotal() {
      var bar = d.getElementById("pdfLiveTotalBar");
      if (!bar) return;
      var cfg = collectPdfFormConfig();
      var sub = cfg.items.reduce(function (s, it) {
        return s + Math.max(0, Number(it.qty) || 0) * Math.max(0, Number(it.unitPrice) || 0);
      }, 0);
      var fr = Math.max(0, Number(cfg.freight) || 0);
      var grand = sub + fr;
      var fmt = function (n) { return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
      bar.innerHTML =
        "<span>明细小计：" + esc(cfg.currency) + " " + esc(fmt(sub)) +
        (fr > 0 ? " ＋ 海运费：" + esc(cfg.currency) + " " + esc(fmt(fr)) : "") +
        "</span><span>整单总额：<b>" + esc(cfg.currency) + " " + esc(fmt(grand)) + "</b></span>";
    }

    function openPdfModal() {
      var modal = d.getElementById("fgPdfQuoteModal");
      if (!modal) {
        var html =
          '<div id="fgPdfQuoteModal" class="fg-modal-backdrop" role="dialog" aria-modal="true" aria-label="正式多语种 PDF 报价单与 PI 生成器" hidden>' +
          '  <div class="fg-modal-dialog">' +
          '    <div class="fg-modal-head">' +
          '      <h3 style="margin:0;font-size:15.5px;line-height:1.35">📄 正式英文报价单 / PI（形式发票）导出</h3>' +
          '      <button type="button" class="pill" id="btnClosePdfQuoteModal" style="min-height:30px;padding:3px 12px;font-size:12px">✕ 关闭</button>' +
          "    </div>" +
          '    <div class="form-grid" style="margin-bottom:10px">' +
          '      <div><label>单据类型</label><select id="pdfDocType"><option value="qt">Formal Quotation（正式报价单）</option><option value="pi">Proforma Invoice（形式发票 PI）</option></select></div>' +
          '      <div><label>单据语言</label><select id="pdfDocLang"><option value="en">English（国际标准英文）</option><option value="zh">中英双语（EN + 中文）</option><option value="es">西英双语（EN + Español）</option><option value="ar">阿英双语（RTL · العربية）</option><option value="ru">俄英双语（EN + Русский）</option></select></div>' +
          '      <div><label>贸易术语与币种</label><div style="display:flex;gap:6px"><select id="pdfIncoterm"><option value="FOB">FOB</option><option value="CIF">CIF</option><option value="EXW">EXW</option></select><select id="pdfCurrency"><option value="USD">USD</option><option value="EUR">EUR</option><option value="CNY">CNY</option></select></div></div>' +
          '      <div><label>客户公司名</label><input id="pdfBuyerComp" type="text" placeholder="如：Riyadh Piping & Valves Co."></div>' +
          '      <div><label>目的国 / 目的港</label><input id="pdfDestCountry" type="text" placeholder="如：Saudi Arabia · Dammam Port"></div>' +
          '      <div><label>交期与报价有效期</label><input id="pdfLeadTime" type="text" value="15–25 Days · Valid 15 Days"></div>' +
          "    </div>" +
          '    <div style="border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--surface2);margin-bottom:10px">' +
          '      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px"><b style="font-size:12.5px">报价明细项（支持阀门 / PE 管多规格行）</b><button type="button" class="pill" id="btnPdfAddItem" style="min-height:26px;padding:2px 9px;font-size:11.5px">＋ 加一行规格</button></div>' +
          '      <div class="fg-pdf-items-head"><span>产品品名</span><span>技术规格 / 标准</span><span>数量</span><span>单位</span><span>单价</span><span></span></div>' +
          '      <div id="pdfItemsWrap" style="display:grid;gap:8px"></div>' +
          "    </div>" +
          '    <div class="form-grid fg-pdf-bottom-grid" style="grid-template-columns:1fr 2fr;margin-bottom:10px">' +
          '      <div><label>海运费/保险附加（CIF 选填）</label><input id="pdfFreightAmt" type="number" min="0" step="10" value="0"></div>' +
          '      <div><label>备注与检验标准（如 API 600 / ISO 4427 / 40HQ 套管）</label><input id="pdfRemarks" type="text" value="All valves 100% hydrostatic pressure tested per EN 12266; MTC EN 10204 3.1 included."></div>' +
          "    </div>" +
          '    <div class="fg-pdf-live-tot" id="pdfLiveTotalBar"></div>' +
          '    <div class="pills" style="justify-content:flex-end;gap:8px">' +
          '      <button type="button" class="pill" id="btnPdfCancel">取消</button>' +
          '      <button type="button" class="pill primary" id="btnPdfExportNow">🖨️ 生成 A4 正式报价单 / 另存 PDF</button>' +
          "    </div>" +
          "  </div>" +
          "</div>";
        d.body.insertAdjacentHTML("beforeend", html);
        modal = d.getElementById("fgPdfQuoteModal");
        var closeModal = function () { modal.hidden = true; };
        d.getElementById("btnClosePdfQuoteModal").addEventListener("click", closeModal);
        d.getElementById("btnPdfCancel").addEventListener("click", closeModal);
        modal.addEventListener("click", function (ev) { if (ev.target === modal) closeModal(); });
        d.addEventListener("keydown", function (ev) {
          if (ev.key === "Escape" && modal && !modal.hidden) closeModal();
        });
        ["pdfCurrency", "pdfFreightAmt"].forEach(function (id) {
          var el = d.getElementById(id);
          if (el) {
            el.addEventListener("input", refreshPdfLiveTotal);
            el.addEventListener("change", refreshPdfLiveTotal);
          }
        });
        d.getElementById("btnPdfAddItem").addEventListener("click", function () {
          appendPdfItemRow({ desc: "", spec: "DN150 PN16 / ISO 4427 PE100", qty: 100, unit: "PCS", unitPrice: 0 });
          refreshPdfLiveTotal();
        });
        d.getElementById("btnPdfExportNow").addEventListener("click", function () {
          var cfg = collectPdfFormConfig();
          var docHtml = buildCorporateQuoteHtml(cfg);
          var win = null;
          try { win = w.open("", "_blank", "width=920,height=780"); } catch (e) {}
          if (win && win.document) {
            win.document.open();
            win.document.write(docHtml);
            win.document.close();
            if (w.showToast) w.showToast("✅ 已生成正式 A4 报价单预览，点右上角「打印 / 另存为 PDF」即可发送客户");
          } else {
            // Popup-blocked fallback (WeChat / mobile Safari): render inside hidden print iframe
            var oldFrame = d.getElementById("fgPdfPrintFrame");
            if (oldFrame) oldFrame.remove();
            var iframe = d.createElement("iframe");
            iframe.id = "fgPdfPrintFrame";
            iframe.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
            d.body.appendChild(iframe);
            var idoc = iframe.contentWindow && iframe.contentWindow.document;
            if (idoc) {
              idoc.open();
              idoc.write(docHtml);
              idoc.close();
              setTimeout(function () {
                try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) {}
              }, 220);
              if (w.showToast) w.showToast("✅ 已调起本页正式 A4 报价单打印 / 另存 PDF 面板");
            }
          }
        });
      }

      // Auto-populate from #quote-calc + active client context
      var ctx = w._activeClientCtx || {};
      var prodName = ((d.getElementById("qcProdName") || {}).value || "").trim() || "Industrial Gate Valve / PE100 HDPE Pipe";
      var qtyVal = Number((d.getElementById("qcQty") || {}).value || 100) || 100;
      var fobTotal = parseNumericFromText((d.getElementById("qcFobOut") || {}).textContent || "");
      var unitPrice = fobTotal > 0 && qtyVal > 0 ? Number((fobTotal / qtyVal).toFixed(2)) : 85.0;
      var cSel = d.getElementById("qcCountry");
      var countryVal = ctx.country || (cSel ? cSel.value : "Saudi Arabia");

      d.getElementById("pdfBuyerComp").value = ctx.company || "";
      d.getElementById("pdfDestCountry").value = countryVal || "";
      var wrap = d.getElementById("pdfItemsWrap");
      wrap.innerHTML = "";
      appendPdfItemRow({
        desc: prodName,
        spec: "API 600 / EN 593 / ISO 4427 PE100 · MTC 3.1 Included",
        qty: qtyVal,
        unit: "PCS",
        unitPrice: unitPrice,
      });
      refreshPdfLiveTotal();
      modal.hidden = false;
    }

    function appendPdfItemRow(item) {
      var wrap = d.getElementById("pdfItemsWrap");
      if (!wrap) return;
      var row = d.createElement("div");
      row.className = "pdf-item-row";
      row.innerHTML =
        '<input type="text" data-pi="desc" placeholder="产品品名（如 Gate Valve DN150）" value="' + esc(item.desc) + '">' +
        '<input type="text" data-pi="spec" placeholder="技术标准 / 口径 / 压力" value="' + esc(item.spec) + '">' +
        '<input type="number" data-pi="qty" min="1" placeholder="数量" value="' + esc(item.qty) + '">' +
        '<input type="text" data-pi="unit" placeholder="单位" value="' + esc(item.unit || "PCS") + '">' +
        '<input type="number" data-pi="price" min="0" step="0.01" placeholder="单价" value="' + esc(item.unitPrice) + '">' +
        '<button type="button" class="pill pdf-del-btn" data-pi-del="1" aria-label="删除此行">×</button>';
      row.querySelectorAll("input").forEach(function (inp) {
        inp.addEventListener("input", refreshPdfLiveTotal);
      });
      row.querySelector("button[data-pi-del]").addEventListener("click", function () {
        if (wrap.querySelectorAll(".pdf-item-row").length > 1) {
          row.remove();
          refreshPdfLiveTotal();
        }
      });
      wrap.appendChild(row);
    }

    function collectPdfFormConfig() {
      var rows = Array.prototype.slice.call(d.querySelectorAll("#pdfItemsWrap .pdf-item-row")).map(function (r) {
        return {
          desc: (r.querySelector('[data-pi="desc"]') || {}).value || "",
          spec: (r.querySelector('[data-pi="spec"]') || {}).value || "",
          qty: Number((r.querySelector('[data-pi="qty"]') || {}).value || 0),
          unit: (r.querySelector('[data-pi="unit"]') || {}).value || "PCS",
          unitPrice: Number((r.querySelector('[data-pi="price"]') || {}).value || 0),
        };
      });
      var dtStr = utc8DateStr();
      var seq = String(Math.floor(100 + Math.random() * 899));
      var ctx = w._activeClientCtx || {};
      return {
        quoteNo: "FG-QT-" + dtStr.replace(/-/g, "") + "-" + seq,
        date: dtStr,
        docType: (d.getElementById("pdfDocType") || {}).value || "qt",
        lang: (d.getElementById("pdfDocLang") || {}).value || "en",
        incoterm: (d.getElementById("pdfIncoterm") || {}).value || "FOB",
        currency: (d.getElementById("pdfCurrency") || {}).value || "USD",
        buyerCompany: (d.getElementById("pdfBuyerComp") || {}).value || "",
        buyerContact: ctx.contact || "",
        buyerEmail: ctx.email || ctx.phone || "",
        country: (d.getElementById("pdfDestCountry") || {}).value || "",
        pol: (d.getElementById("qcPort") || {}).value || "Ningbo / Shanghai, China",
        leadTime: (d.getElementById("pdfLeadTime") || {}).value || "15–25 Days",
        payTerms: (d.getElementById("qcPayTerms") || {}).value || "30% T/T deposit, 70% against B/L copy",
        inspTerms: (d.getElementById("qcInspTerms") || {}).value || "",
        docTerms: (d.getElementById("qcDocTerms") || {}).value || "",
        freight: Number((d.getElementById("pdfFreightAmt") || {}).value || 0),
        remarks: (d.getElementById("pdfRemarks") || {}).value || "",
        items: rows,
      };
    }

    pdfBtn.addEventListener("click", openPdfModal);
  }

  /* ==================== 4. Mount PE Pipe Nesting & Valve Converter Card inside #container-calc ==================== */
  function mountValvePipeProTools() {
    injectProStyles();
    var sec = d.getElementById("container-calc");
    if (!sec || d.getElementById("fgValvePipeProCard")) return;

    var card = d.createElement("div");
    card.id = "fgValvePipeProCard";
    card.className = "card";
    card.style.marginTop = "14px";
    card.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px">' +
      '  <div><h3 style="margin:0">🔧 阀门 / PE管道外贸专业工具（大管套小管装柜 · DN/PN/Class 换算）</h3>' +
      '  <div style="font-size:12.5px;color:var(--muted);margin-top:2px">帮客户解决 PE/HDPE 管占空间、海运费贵的问题（套管可省 35%–75% 单米运费），附阀门多国标准速查</div></div>' +
      '  <div class="fg-seg-group">' +
      '    <button type="button" class="fg-seg-btn active" data-vp-tab="nesting">🚰 PE 管套管装柜试算</button>' +
      '    <button type="button" class="fg-seg-btn" data-vp-tab="valve">⚙️ 阀门 DN/Inch/PN 换算</button>' +
      "  </div>" +
      "</div>" +

      '<div id="fgVpNestingPane">' +
      '  <div class="form-grid-4" style="margin-bottom:10px">' +
      '    <div><label for="peNestOd">外层主管口径 (ISO 4427 OD)</label><select id="peNestOd">' +
      PE_STD_ODS.filter(function (x) { return x >= 110; }).map(function (od) {
        return '<option value="' + od + '"' + (od === 315 ? " selected" : "") + ">DN" + od + " (" + od + " mm)</option>";
      }).join("") +
      "    </select></div>" +
      '    <div><label for="peNestSdr">管材压力等级 (PE100 SDR)</label><select id="peNestSdr">' +
      '      <option value="11">SDR11 · PN16 (1.6 MPa)</option>' +
      '      <option value="13.6">SDR13.6 · PN12.5 (1.25 MPa)</option>' +
      '      <option value="17" selected>SDR17 · PN10 (1.0 MPa)</option>' +
      '      <option value="21">SDR21 · PN8 (0.8 MPa)</option>' +
      "    </select></div>" +
      '    <div><label for="peNestCtn">集装箱柜型与管长</label><select id="peNestCtn">' +
      '      <option value="40HQ" selected>40\'HQ 高柜 (11.8m · 限重26.5T)</option>' +
      '      <option value="40HQ_USEU">40\'HQ 欧美限重 (11.8m · 限重22T)</option>' +
      '      <option value="20GP">20\'GP 小柜 (5.8m · 限重24T)</option>' +
      "    </select></div>" +
      '    <div><label for="peNestClr">套管安全余量 (mm)</label><input id="peNestClr" type="number" min="10" max="50" value="18"></div>' +
      "  </div>" +
      '  <div id="peNestResult"></div>' +
      "</div>" +

      '<div id="fgVpValvePane" hidden>' +
      '  <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px">' +
      '    <label style="font-size:12.5px;font-weight:700;color:var(--muted)">快速查口径：<select id="vpQuickDn" style="min-height:32px;padding:3px 8px;margin-left:4px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)">' +
      VALVE_DN_TABLE.map(function (r) {
        return '<option value="' + r.dn + '"' + (r.dn === 150 ? " selected" : "") + ">DN" + r.dn + " (" + r.inch + ")</option>";
      }).join("") +
      "    </select></label>" +
      '    <div id="vpQuickDnOut" style="font-size:13px;font-weight:700;color:var(--ink)"></div>' +
      "  </div>" +
      '  <div class="mini-scroll" style="margin-bottom:10px"><table><thead><tr><th>公称压力 PN</th><th>Bar / MPa</th><th>美标 PSI</th><th>等效 ANSI Class</th><th>日标 JIS</th><th>典型匹配管材/阀体</th></tr></thead><tbody>' +
      VALVE_PN_TABLE.map(function (p) {
        return "<tr><td><b>" + esc(p.pn) + "</b></td><td>" + esc(p.bar) + " / " + esc(p.mpa) + "</td><td>" + esc(p.psi) + "</td><td><b>" + esc(p.ansi) + "</b></td><td>" + esc(p.jis) + "</td><td>" + esc(p.peSdr) + "</td></tr>";
      }).join("") +
      "  </tbody></table></div>" +
      '  <div style="font-size:12px;color:var(--muted)">选型速记：<b>市政给排水</b>常用球墨铸铁 GGG40 + EPDM 软密封（PN10/PN16）；<b>油气/蒸汽</b>常用碳钢 WCB + 硬密封（Class 150/300 API 600）；<b>化工酸碱</b>常用不锈钢 CF8M (316) + PTFE 阀座。</div>' +
      "</div>";

    sec.appendChild(card);

    function renderNesting() {
      var od = Number((d.getElementById("peNestOd") || {}).value || 315);
      var sdr = (d.getElementById("peNestSdr") || {}).value || "17";
      var ctn = (d.getElementById("peNestCtn") || {}).value || "40HQ";
      var clr = Number((d.getElementById("peNestClr") || {}).value || 18);
      var plan = computePeNestingPlan(od, sdr, ctn, clr);
      var out = d.getElementById("peNestResult");
      if (!out) return;

      var summaryEn =
        "PE100 HDPE Pipe Nesting Loading Proposal (" +
        plan.container.label.split(" ")[0] +
        ", " +
        plan.sdr.pn +
        " SDR" +
        plan.sdr.sdr +
        ", " +
        plan.container.lenM +
        "m/pc): " +
        plan.layers.map(function (l) { return "DN" + l.odMm + " x " + l.pipes + " pcs (" + l.meters + "m)"; }).join(" + ") +
        " = Total " + plan.totalMeters + "m (" + plan.totalTons + " MT), saving ~" + plan.freightSavedPct + "% ocean freight per meter vs single-size loading.";

      out.innerHTML =
        '<div class="fg-kpi-strip" style="margin-bottom:10px">' +
        '  <div class="fg-kpi-card"><div class="k">单规格直装总米数</div><div class="v">' + esc(plan.baseMeters) + ' m</div><div class="d">DN' + esc(plan.outer.odMm) + " 共 " + esc(plan.basePipes) + " 根 · " + esc(plan.baseTons) + " 吨</div></div>" +
        '  <div class="fg-kpi-card"><div class="k">套管后总米数</div><div class="v hi">' + esc(plan.totalMeters) + ' m</div><div class="d">多装 +' + esc(plan.extraMeters) + " 米（共 " + esc(plan.layers.length) + " 层套管）</div></div>" +
        '  <div class="fg-kpi-card"><div class="k">单米海运费立省约</div><div class="v ok">' + esc(plan.freightSavedPct) + '%</div><div class="d">整柜总重 ' + esc(plan.totalTons) + " T（载重利用率 " + esc(plan.weightUtilPct) + "%）</div></div>" +
        "</div>" +
        '<div class="mini-scroll"><table><thead><tr><th>层级</th><th>PE100 规格</th><th>壁厚 / 内径 (mm)</th><th>米重 (kg/m)</th><th>装柜根数</th><th>装柜米数 (m)</th><th>小计毛重 (吨)</th></tr></thead><tbody>' +
        plan.layers.map(function (l) {
          return (
            "<tr><td><b>" + esc(l.role) + "</b></td><td><b>DN" + esc(l.odMm) + "</b> (SDR" + esc(plan.sdr.sdr) + ")</td><td>" +
            esc(l.wallMm) + " / " + esc(l.idMm) + " mm</td><td>" + esc(l.kgPerM) + "</td><td><b>" + esc(l.pipes) + " 根</b></td><td><b>" + esc(l.meters) + " m</b></td><td>" + esc(l.tons) + " T</td></tr>"
          );
        }).join("") +
        "</tbody></table></div>" +
        '<div class="pills" style="margin-top:8px"><button type="button" class="pill primary" id="btnCopyPeNestPlan" style="min-height:30px;padding:3px 12px;font-size:12px">📋 复制英文套管降运费方案（发客户）</button></div>';

      var cpBtn = d.getElementById("btnCopyPeNestPlan");
      if (cpBtn) {
        cpBtn.addEventListener("click", function () {
          copyTextSafe(summaryEn, function () {
            if (w.showToast) w.showToast("✅ 已复制英文 PE 管套管装柜降运费方案");
          });
        });
      }
    }

    function renderQuickDn() {
      var dn = Number((d.getElementById("vpQuickDn") || {}).value || 150);
      var r = VALVE_DN_TABLE.find(function (x) { return x.dn === dn; }) || VALVE_DN_TABLE[9];
      var el = d.getElementById("vpQuickDnOut");
      if (el) {
        el.innerHTML =
          '公称 <b>DN' + r.dn + " = " + esc(r.inch) + "</b> ｜ 对应 PE 管外径 <b>OD " + r.peOd + " mm</b> ｜ 欧标 EN1092 PN16 法兰外径 <b>" + esc(r.flEnPn16) + "</b> ｜ 美标 ASME 150# <b>" + esc(r.flAnsi150) + "</b>";
      }
    }

    card.querySelectorAll("button[data-vp-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tab = btn.getAttribute("data-vp-tab");
        card.querySelectorAll("button[data-vp-tab]").forEach(function (b) { b.classList.toggle("active", b === btn); });
        d.getElementById("fgVpNestingPane").hidden = tab !== "nesting";
        d.getElementById("fgVpValvePane").hidden = tab !== "valve";
      });
    });
    ["peNestOd", "peNestSdr", "peNestCtn", "peNestClr"].forEach(function (id) {
      var el = d.getElementById(id);
      if (el) {
        el.addEventListener("change", renderNesting);
        if (id === "peNestClr") el.addEventListener("input", renderNesting);
      }
    });
    var qDn = d.getElementById("vpQuickDn");
    if (qDn) qDn.addEventListener("change", renderQuickDn);

    renderNesting();
    renderQuickDn();

    // V7.1: Auto show for Valve/PE Pipe profiles, tidy collapsed hint for general/other profiles
    var hintBar = d.getElementById("fgValvePipeProCollapsedHint");
    if (!hintBar) {
      hintBar = d.createElement("div");
      hintBar.id = "fgValvePipeProCollapsedHint";
      hintBar.className = "v2-guard-bar";
      hintBar.style.cssText = "margin-top:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap";
      hintBar.innerHTML =
        '<span>🔧 当前主推档位未选阀门/管道，已自动收起「阀门 / PE管道套管装柜与 DN/PN 换算」（不影响使用）</span>' +
        '<button type="button" class="pill" id="btnShowValvePipePro" style="min-height:28px;padding:2px 10px;font-size:12px">展开查看阀门/管道装柜工具</button>';
      sec.insertBefore(hintBar, card);
      var showBtn = d.getElementById("btnShowValvePipePro");
      if (showBtn) {
        showBtn.addEventListener("click", function () {
          card.hidden = false;
          hintBar.hidden = true;
        });
      }
    }
    function syncValvePipeVisibility() {
      var sel = d.getElementById("globalProdProfile");
      var k = (sel && sel.value) || "";
      if (!k || (k === "all" && (!sel || !sel.dataset.fgUserChanged))) {
        try {
          var saved = localStorage.getItem("friesgo_prod_profile_v1");
          if (saved) k = saved;
        } catch (_e) {}
      }
      if (!k) k = "all";
      var isVp = k === "valve_pump" || k === "valve_balance";
      card.hidden = !isVp;
      hintBar.hidden = isVp;
    }
    var gSel = d.getElementById("globalProdProfile");
    if (gSel) {
      gSel.addEventListener("change", function () {
        gSel.dataset.fgUserChanged = "1";
        syncValvePipeVisibility();
      });
    }
    w.addEventListener("fg:profile-changed", syncValvePipeVisibility);
    syncValvePipeVisibility();
  }

  function initAll() {
    mountPdfQuoteGenerator();
    mountValvePipeProTools();
  }

  w.FG_VALVE_PIPE_PRO = {
    VERSION: "5.2.2",
    computePeNestingPlan: computePeNestingPlan,
    buildCorporateQuoteHtml: buildCorporateQuoteHtml,
    copyTextSafe: copyTextSafe,
    VALVE_DN_TABLE: VALVE_DN_TABLE,
    VALVE_PN_TABLE: VALVE_PN_TABLE,
  };

  if (d.readyState === "loading") {
    d.addEventListener("DOMContentLoaded", initAll);
  } else {
    initAll();
  }
})(window, document);
