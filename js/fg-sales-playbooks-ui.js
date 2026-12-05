/* FriesGo Global V6.0 — Universal 3-Track Outreach, 8 Live-Reply Playbooks,
 * 4 Zero-Please Project Templates, 6-Layer Acquisition Strategy Card,
 * Interactive HBBV Cross-Reference Tool, Landed-Cost & CBM Gate, Personal Sender Card & Boss 6-KPI Board.
 */
(function (global) {
  "use strict";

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

  function copyText(txt, label) {
    try {
      if (global.navigator && global.navigator.clipboard) {
        global.navigator.clipboard.writeText(txt).then(function () {
          toast("📋 已复制" + (label || "纯外文内容") + "到剪贴板");
        });
        return;
      }
    } catch (_e) {}
    var ta = document.createElement("textarea");
    ta.value = txt;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); toast("📋 已复制" + (label || "纯外文内容")); } catch (_e2) {}
    document.body.removeChild(ta);
  }

  function getActiveProfileKey() {
    var sel = document.getElementById("globalProdProfile");
    var val = (sel && sel.value) || "";
    if (!val || (val === "all" && (!sel || !sel.dataset.fgUserChanged))) {
      try {
        var saved = localStorage.getItem("friesgo_prod_profile_v1");
        if (saved) return saved;
      } catch (_e) {}
    }
    return val || "all";
  }

  // ===== Universal 3-Track Outreach Templates (Zero Please / Zero Filler / Zero Price in Round 1 / Zero Telegram in Email) =====
  function generateThreeTrackScript(opts) {
    var pbApi = global.FG_PLAYBOOKS_V6;
    var pb = pbApi.getPlaybook(opts.profileKey);
    var card = pbApi.getSenderCard();
    var senderName = card.name || "Export Team";
    var senderCo = card.company || "FriesGo Industrial Supply";
    var senderWa = card.whatsapp || "";
    var comp = (opts.company || "").trim() || "your team";
    var contact = (opts.contact || "").trim();
    var ctry = (opts.country || "").trim() || "Kazakhstan";
    var refItem = (opts.refSpec || "").trim();
    var lang = opts.lang || "en";
    var track = opts.track || "track1";
    var isGulf = /saudi|uae|united arab emirates|qatar|kuwait|oman|bahrain|egypt|jordan|iraq/i.test(ctry);
    var shortForeign = pb.shortEn || "Industrial Equipment & Supply";
    var prodEn = pb.key === "valve_balance"
      ? (refItem || "flanged balancing & differential pressure valves (DN32–DN700, PN16/PN25, EN 558-1 / GOST 33259)")
      : pb.key === "xps_board"
        ? (refItem || "high-compressive XPS insulation boards (300–500 kPa, 40HQ container loads)")
        : (refItem || shortForeign.toLowerCase() + " for industrial projects");
    var prodRu = pb.key === "valve_balance"
      ? (refItem || "фланцевые балансировочные клапаны и регуляторы перепада давления (Ду32–Ду700, Ру16/25, ГОСТ 33259 / EN 558-1)")
      : pb.key === "xps_board"
        ? (refItem || "экструдированный пенополистирол XPS высокой прочности (300–500 кПа, контейнерные поставки 40HQ)")
        : (refItem || "промышленное оборудование и комплектующие (" + shortForeign + ")");

    var greetingEn = isGulf ? ("Assalamu Alaikum" + (contact ? (" " + contact) : "") + ",") : ("Hello" + (contact ? (" " + contact) : "") + ",");
    var greetingRu = "Добрый день" + (contact ? (", " + contact) : "") + "!";
    var greetingAr = "السلام عليكم" + (contact ? (" " + contact) : "") + "،";
    var greetingEs = "Hola" + (contact ? (" " + contact) : "") + ",";
    var greetingVi = "Chào " + (contact || "anh/chị") + ",";

    var sigEmail = "\n\nBest regards,\n" + senderName + (card.title ? (" | " + card.title) : "") + "\n" + senderCo + (senderWa ? ("\nWhatsApp: " + senderWa) : "");
    var sigEmailRu = "\n\nС уважением,\n" + senderName + "\n" + senderCo + (senderWa ? ("\nWhatsApp: " + senderWa) : "");

    var subject = "";
    var foreign = "";
    var zh = "";

    if (lang === "ru") {
      if (track === "track1") {
        subject = "Прямые поставки для проектов " + comp + " — " + (pb.key === "valve_balance" ? "HBBV (Ду32–700)" : shortForeign);
        foreign = greetingRu + "\n\nУвидели проекты " + comp + " в " + ctry + ". Мы напрямую поставляем " + prodRu + " с завода (100% опрессовка, фланцы ГОСТ 33259 / EN 1092-2, стабильные сроки без 12-недельных задержек).\n\nЕсли на ближайшие объекты потребуется резервный вариант или расчёт по спецификации (BOQ) за 24 часа — напишите, с кем в отделе закупок или ПТО удобнее держать связь?" + sigEmailRu;
        zh = "【中文 1:1 对照 · 俄语轨道一】\n您好" + (contact ? ("，" + contact) : "") + "！\n\n看到贵司 " + comp + " 在 " + ctry + " 的工程项目。我们直供 " + prodRu + "（出厂 100% 实测，支持俄标 ГОСТ 33259 / 欧标 EN 1092-2，交期稳定，避开 12 周长等待）。\n\n如果近期标段需要备选方案或 24 小时按清单核型，请问对接贵司采购部还是技术部哪位负责人最方便？";
      } else if (track === "track2") {
        subject = "Вопрос по срокам и замене — " + comp;
        foreign = greetingRu + "\n\nКороткий технический вопрос для вашего инженерного отдела: на текущих объектах в " + ctry + " чаще возникают задержки по срокам на крупные диаметры или по совместимости стандартов (ГОСТ / EN)?\n\nМы подготовили компактную таблицу 1:1 подбора по размерам и характеристикам — могу отправить её после вашего ответа, без лишних больших файлов." + sigEmailRu;
        zh = "【中文 1:1 对照 · 俄语轨道二（零推销痛点提问）】\n您好！\n\n向贵司技术部请教一个简短问题：近期在 " + ctry + " 的项目里，卡脖子更多是大口径交期，还是 ГОСТ/EN 接口标准匹配？\n\n我们整理了一份精简 1:1 选型对照表，您回复后我再发给您，不发占内存的大文件。";
      } else {
        subject = "Короткий вопрос — " + comp;
        foreign = greetingRu + "\n\nПодскажите, " + comp + " сейчас комплектует объекты по направлению «" + prodRu + "», или этот запрос лучше направить другому специалисту?" + sigEmailRu;
        zh = "【中文 1:1 对照 · 俄语轨道三（一句话快筛）】\n您好！请问 " + comp + " 目前是否仍在承接「" + prodRu + "」相关项目配货，还是该对接贵司另一位同事？";
      }
    } else if (lang === "ar") {
      if (track === "track1") {
        subject = "Direct Factory Supply for " + comp + " — " + shortForeign;
        foreign = greetingAr + "\n\nاطلعنا على مشاريع " + comp + " في " + ctry + ". نوفر مباشرة من المصنع " + prodEn + " باختبار هيدروستاتيكي 100% ومطابقة كاملة لمعايير المشروع مع سرعة التسليم للأقطار الكبيرة.\n\nهل أنتم الجهة المناسبة لاستلام جدول المطابقة الفنية للمشاريع القادمة، أم ننسق مع مهندس المشتريات المختص؟" + sigEmail;
        zh = "【中文 1:1 对照 · 阿拉伯语轨道一（含海湾标准问候 Assalamu Alaikum）】\n您好！看到贵司 " + comp + " 在 " + ctry + " 的工程。我们源头直供 " + prodEn + "，100% 实测并解决大口径长交期。请问由您对接后续项目技术对照表，还是转接贵司采购工程师？";
      } else if (track === "track2") {
        subject = "Quick Technical Question — " + comp;
        foreign = greetingAr + "\n\nسؤال فني سريع لفريق المشاريع في " + comp + ": هل التحدي الأكبر حالياً في مشاريع " + ctry + " هو مدة توريد المقاسات الكبيرة أم مطابقة المواصفات الفنية (EN / ISO)؟\n\nلدينا جدول مقارنة فنية 1:1 جاهز للإرسال فور تأكيدكم دون إرفاق ملفات ثقيلة." + sigEmail;
        zh = "【中文 1:1 对照 · 阿拉伯语轨道二】\n您好！向贵司项目团队请教一个技术问题：当前在 " + ctry + " 的项目里，最大痛点是大规格交期还是 EN/ISO 技术规范匹配？我们有现成 1:1 对照表，您确认后再发送，不发大附件。";
      } else {
        subject = "Quick Check — " + comp;
        foreign = greetingAr + "\n\nهل لا تزال " + comp + " تعمل على توريد أو تنفيذ مشاريع تشمل " + prodEn + " هذا الربع؟" + sigEmail;
        zh = "【中文 1:1 对照 · 阿拉伯语轨道三】\n您好！快速确认一下：贵司 " + comp + " 本季度是否仍在推进涉及 " + prodEn + " 的工程供货？";
      }
    } else if (lang === "es") {
      subject = "Suministro directo de fábrica para " + comp + " — " + shortForeign;
      foreign = greetingEs + "\n\nVimos los proyectos de " + comp + " en " + ctry + ". Suministramos directamente " + prodEn + " con pruebas 100% en fábrica y tiempos de entrega cortos para proyectos EPC.\n\n¿Es usted la persona indicada para revisar una tabla técnica de equivalencia (BOQ en 24h) para sus próximas licitaciones?" + sigEmail;
      zh = "【中文 1:1 对照 · 西班牙语】\n您好！看到贵司 " + comp + " 在 " + ctry + " 的项目。我们工厂直供 " + prodEn + "，100% 出厂检测、短交期适配 EPC 标段。请问由您来对接 24 小时 BOQ 选型对照表吗？";
    } else if (lang === "vi") {
      subject = "Nguồn cung trực tiếp nhà máy cho " + comp + " — " + shortForeign;
      foreign = greetingVi + "\n\nChúng tôi thấy các dự án của " + comp + " tại " + ctry + ". Bên em cung cấp trực tiếp từ nhà máy " + prodEn + " với tiến độ giao hàng nhanh và hỗ trợ đối chiếu kỹ thuật BOQ trong 24h.\n\nAnh/chị có phải người phụ trách mảng vật tư dự án này không, hay em liên hệ với bộ phận kỹ thuật nào ạ?" + sigEmail;
      zh = "【中文 1:1 对照 · 越南语】\n您好！看到贵司 " + comp + " 在 " + ctry + " 的项目。我们工厂直供 " + prodEn + "，交期快并支持 24 小时 BOQ 选型核对。请问是您负责该板块采购，还是对接贵司技术部同事？";
    } else {
      // English default — strictly ZERO "Please", ZERO "I hope this email finds you well", ZERO "kindly", ZERO "just reply Catalog"
      if (track === "track1") {
        subject = (pb.key === "valve_balance" ? "Direct HBBV Balancing Valve Supply (DN32–DN700) — " : "Direct Industrial Supply (" + shortForeign + ") — ") + comp;
        foreign = greetingEn + "\n\nWe reviewed " + comp + "'s engineering projects in " + ctry + ". We supply " + prodEn + " directly from the factory with 100% pressure/QC testing and fast lead times—especially where European OEMs take 12–20 weeks.\n\nWho on your procurement or engineering team handles technical cross-checks when a backup source is needed for upcoming BOQs?" + sigEmail;
        zh = "【中文 1:1 对照 · 英语轨道一（0 个 Please · 0 废话 · 首轮不报价）】\n" + (isGulf ? "愿主赐你平安（海湾标准问候）" : "您好") + (contact ? ("，" + contact) : "") + "，\n\n看到贵司 " + comp + " 在 " + ctry + " 的工程项目。我们工厂直供 " + prodEn + "，出厂 100% 实测并解决欧美品牌 12–20 周长交期痛点。\n\n请问贵司后续项目清单需要备选方案做技术对照时，对接采购部还是工程部哪位负责人最合适？";
      } else if (track === "track2") {
        subject = "Quick engineering check — " + comp + " (" + ctry + ")";
        foreign = greetingEn + "\n\nQuick technical question for your project team in " + ctry + ": on current tenders involving " + prodEn + ", is the bigger bottleneck large-size lead time or standard compatibility (EN / GOST / ANSI)?\n\nWe keep a 1-page 1:1 cross-reference sheet ready—happy to share it only if relevant, without clogging your inbox with heavy PDFs." + sigEmail;
        zh = "【中文 1:1 对照 · 英语轨道二（零推销技术痛点提问）】\n您好，\n\n向贵司 " + ctry + " 项目团队请教一个简短技术问题：近期涉及 " + prodEn + " 的标段里，更大的瓶颈是大规格交期，还是 EN/GOST/ANSI 接口标准匹配？\n\n我们备有一页精简 1:1 对照表，您觉得有用我再发，绝不塞大体积 PDF 占邮箱。";
      } else {
        subject = "Quick question — " + comp;
        foreign = greetingEn + "\n\nAre you still handling project sourcing for " + prodEn + " at " + comp + ", or should this go to another colleague?" + sigEmail;
        zh = "【中文 1:1 对照 · 英语轨道三（一句话 Yes/No 快筛）】\n您好，请问您目前仍负责 " + comp + " 的 " + prodEn + " 项目采购吗，还是应该联系另一位同事？";
      }
    }

    var cleanEmailForeign = pbApi.sanitizeFormalEmailBody(foreign);
    var hasPlease = /\b(?:please|kindly)\b|i hope this (?:email|message) finds you|just reply ["']?catalog/i.test(cleanEmailForeign);
    var compCheck = pbApi.checkComplianceV6(ctry, comp + " " + refItem, "");

    return {
      subject: subject,
      foreign: cleanEmailForeign,
      zh: zh,
      hasViolation: hasPlease,
      compliance: compCheck,
      isGulf: isGulf,
    };
  }

  // ===== 8 Live-Reply Playbooks + 4 Zero-Please Project Templates =====
  var LIVE_REPLY_PLAYBOOKS = [
    {
      id: "sc1_email_drop",
      group: "8大常见回复处理",
      title: "场景1 · 对方秒甩邮箱（含 mail.ru 防进垃圾箱回执）",
      rule: "⚠️ 严禁群发式大段推销！发完纯文本精简信后，在原 WhatsApp / Telegram 立刻发 1 句简短提醒查收（特别是 @mail.ru / @yandex.ru 极易进垃圾箱）。",
      en: "Sent the 1-page cross-reference to your email just now (Subject: Technical Cross-Reference & Supply Option).\nBecause some corporate / mail.ru filters route first-time messages to Spam, let me know here if it didn't land in Inbox—happy to drop the summary directly on WhatsApp.",
      ru: "Отправил краткую таблицу подбора на вашу почту (тема: Техническая таблица и поставка).\nПоскольку mail.ru / корпоративные фильтры иногда отправляют первое письмо в «Спам», напишите сюда, если письмо не пришло — продублирую кратко прямо в WhatsApp.",
      zh: "【中文对照】刚已把 1 页精简对照表发到您邮箱（主题：技术对照与供货方案）。由于部分企业邮箱 / mail.ru 容易将首次邮件归入垃圾箱，如收件箱未见，在这边告诉我一声，我直接在 WhatsApp 发简版给您。",
    },
    {
      id: "sc2_crm_auto",
      group: "8大常见回复处理",
      title: "场景2 · 命中对方销售部自动回复（把你当成买货的）",
      rule: "💡 官网手机号常是卖货前台。立刻礼貌澄清身份，只求 1 个采购部/技术部联系方式，绝不跟前台硬推产品。",
      en: "Thanks for the quick reply—to clarify, we are not looking to buy retail; we are an upstream factory supplying engineering contractors & OEM assemblers.\nCould you share the direct email or contact of your Procurement / Purchasing Manager so we don't take up your sales desk's time?",
      ru: "Спасибо за быстрый ответ! Уточню: мы не розничный покупатель, а прямой завод-производитель для подрядчиков и сборщиков.\nПодскажите, пожалуйста, прямой контакт или почту вашего отдела закупок / снабжения, чтобы не отвлекать отдел продаж?",
      zh: "【中文对照】感谢快速回复！澄清一下，我们不是来买零售货的，而是面向工程总包和成套厂的上游源头工厂。方便提供贵司采购部/供应部的直连邮箱或联系人吗？免得占用您销售前台的时间。",
    },
    {
      id: "sc3_wa_double_grey",
      group: "8大常见回复处理",
      title: "场景3 · 🛑 WhatsApp 深夜自动欢迎语 + 双灰勾未读（先别发第二条）",
      rule: "🛑 铁律红灯：对方自动欢迎语发出且原消息仍为双灰勾未读时，代表真人根本没看！此时**严禁立刻补发第二条**（极易被判骚扰拉黑），必须等对方当地工作日上午 10:00 后再视已读状态跟进。",
      en: "[STOP — DO NOT SEND IMMEDIATELY]\nWait until local business hours (10:00 AM next working day) after blue ticks appear. Only if still unread after 48h, send one ultra-short check-in:\n\nHi — checking in during business hours in case my earlier note was buried by auto-replies. Happy to share a 1-page spec match whenever relevant.",
      ru: "[СТОП — НЕ ОТПРАВЛЯЙТЕ СРАЗУ!]\nДождитесь рабочего времени (10:00 местного времени). Только если спустя 48 часов нет ответа:\n\nДобрый день! Напомню о себе в рабочее время, чтобы сообщение не потерялось за автоответом. Если актуален подбор по вашим объектам — готов выслать краткую таблицу.",
      zh: "【🛑 停手铁律】双灰勾未读 + 自动欢迎语 = 真人还没看！此时立刻补发 = 直接拉黑。务必等到次日当地时间 10:00 后，满 48 小时无回再发 1 句轻提醒。",
    },
    {
      id: "sc4_read_no_reply",
      group: "8大常见回复处理",
      title: "场景4 · 已读不回 / 周五暖场（中东周五问候 / 独联体跟进）",
      rule: "🕌 中东市场周五可发 Jumu'ah Mubarak 暖场，严禁写 `just reply \"Catalog\"` 等廉价指令；独联体市场用简短工程备货节奏开场。",
      en: "Jumu'ah Mubarak! Keeping this ultra-brief—no rush at all on my earlier note.\nWhenever a tight-lead-time project BOQ comes across your desk next week, we can turn around a 1:1 spec & sizing check within 24 hours.",
      ru: "Добрый день! Не тороплю с ответом — просто оставлю контакт под рукой.\nКак только в работе появится спецификация со сжатыми сроками поставки, сделаем 1:1 технический подбор за 24 часа.",
      zh: "【中文对照】周五安好（海湾可用 Jumu'ah Mubarak）！完全不催您，只留个方便联系的窗口。下周您手头一有工期紧的项目清单，我们随时 24 小时帮您出 1:1 选型核对。",
    },
    {
      id: "sc5_plan_b_exit",
      group: "8大常见回复处理",
      title: "场景5 · 客户直接拒绝（礼貌留退路 + 90天后再跟）",
      rule: "📌 绝不硬怼、不限定窄口径！通用留退路话术适用于全部产品线，发完后立刻点行尾【📌 90天后再跟】加入季度提醒。",
      en: "Understood—appreciate the straight answer, and I won't crowd your inbox.\nIf your current supplier ever hits a long lead time or stockout on an urgent project batch, keep us as your backup supplier. Wishing your team smooth projects ahead.",
      ru: "Понял вас, спасибо за прямой ответ — не буду отвлекать.\nЕсли у текущих поставщиков вдруг возникнет дефицит или задержка по срокам на срочном объекте, будем рады помочь как резервный вариант. Успешных проектов!",
      zh: "【中文对照 · 礼貌留退路】明白，感谢您坦诚告知，不再打扰。若今后现有供应商遇到急单缺货或长交期，随时把我们当作您的备选供应商。祝贵司项目顺利！（发完立刻在客户池点「📌 90天后再跟」）",
    },
    {
      id: "sc6_low_price",
      group: "8大常见回复处理",
      title: "场景6 · 客户拿“同行超低价”逼单（4步稳价心法）",
      rule: "⚖️ 严禁贬低同行！按 4 步拆解：① 肯定对方比价专业 → ② 核对核心材质/压力/检测标准是否同标 → ③ 算出故障返工与工期延误隐性成本 → ④ 给分档/装柜优化方案。",
      en: "Fair point—comparing quotes is good practice, and we never speak poorly of other suppliers.\nTo make sure we are comparing apples to apples, could you confirm whether that quote uses the exact same body material, pressure rating, and 100% factory test certificate? If you share the target price gap, we can check container loading or spec optimization without cutting safety margins.",
      ru: "Справедливый вопрос — сравнивать предложения правильно, и мы никогда не критикуем коллег.\nЧтобы сравнение было корректным, уточните, совпадают ли в том расчёте материал корпуса, рабочее давление и 100% заводская опрессовка? Подскажите ориентир разницы — посмотрим оптимизацию логистики без ущерба надёжности.",
      zh: "【中文对照 · 4步反杀超低价】您货比三家非常专业，我们也从不贬低同行。为了确保是同标准对比，麻烦核对一下对方报价的材质、承压等级和 100% 出厂检测证书是否完全一致？告知我们目标价差，我们在不降质量底线的前提下帮您从装柜或规格配比上优化成本。",
    },
    {
      id: "sc7_dm_confirmed",
      group: "8大常见回复处理",
      title: "场景7 · 决策人友善秒回确认身份（发大 PDF 前先征询）",
      rule: "✅ 严禁一激动就把 20MB 英文画册砸过去！先确认对方现阶段最需要什么（1页对照表 / 某个口径规格 / 还是直接发精简画册）。",
      en: "Great connecting with you! To respect your time and bandwidth, would you prefer a 1-page quick cross-reference sheet first, or the full technical catalog PDF (~6 MB)?\nAlso, if you have an active project list, sending just the key sizes/specs is enough for a 24-hour check.",
      ru: "Рад знакомству! Чтобы не перегружать чат, прислать сначала 1-страничную таблицу соответствия или полный технический каталог PDF?\nЕсли сейчас в работе есть объект — достаточно пары ключевых позиций для быстрого подбора за 24 часа.",
      zh: "【中文对照 · 先问再发大文件】很高兴与您对接！为了不占您流量和时间，您希望我先发 1 页精简对照表，还是发完整技术样本 PDF？如果您手头正好有在谈项目，发几个核心规格我们 24 小时内即可出核对结果。",
    },
    {
      id: "sc8_digital_tool",
      group: "8大常见回复处理",
      title: "场景8 · 数字化 3D / 选型工具同频发法（工程师平视口吻）",
      rule: "🧰 用总工对总工的平视口吻发工具链接，绝不写成推销广告，让对方自己点开体验产生技术信任。",
      en: "Sharing something our engineering team built for system designers & TAB engineers—an interactive 3D valve & hydronic system selector showing cross-sections from plant room to risers.\nNo login needed—if your engineers ever review plant schematics, curious to hear your feedback on it.",
      ru: "Делюсь инструментом, который наша инженерная команда сделала для проектировщиков и наладчиков: интерактивный 3D-разрез и подбор узлов от теплового пункта до стояков.\nРегистрация не нужна — интересно мнение ваших инженеров, насколько удобно в работе.",
      zh: "【中文对照 · 技术平视口吻】分享一个我们工程团队为工程咨询/顾问和调试工程师做的 3D 剖面与水系统选型小工具，免登录即可看从机房到立管的完整剖面。欢迎贵司总工体验提意见。",
    },
    {
      id: "proj_a_boq",
      group: "4套简洁专业项目推进模板",
      title: "项目 A · 催图纸 / BOQ / 核心工况（0 个 Please）",
      rule: "✨ 删光 Please / Kindly！用事实推进与明确时间锚点，反而显专业尊重。",
      en: "To finalize your technical sizing and landed estimate within 24 hours, share the BOQ sizes, working pressure/temperature, and target destination port/city.\nOnce received, I will send back the matched spec table and delivery schedule.",
      ru: "Чтобы завершить подбор и расчёт доставки за 24 часа, направьте, спецификацию с диаметрами, рабочим давлением/температурой и городом назначения.\nСразу после получения вышлю таблицу соответствия и график поставки.",
      zh: "【0 个 Please · 催 BOQ】为了在 24 小时内给您出精确选型与落地预算，发我清单口径、工作压力/温度及目的港/城市即可。收到后立即回传对照表与交期计划。",
    },
    {
      id: "proj_b_flange",
      group: "4套简洁专业项目推进模板",
      title: "项目 B · 法兰 / 接口标准与改造尺寸核对（0 个 Please）",
      rule: "⚠️ 主动提醒 DN200 紧凑长度（495mm vs 600mm）与 GB / ГОСТ 33259 / EN 1092-2 法兰标准，零返工！",
      en: "Before releasing the drawing to production, let's lock two interface details:\n1) Flange drilling standard: EN 1092-2, GOST 33259, or ANSI?\n2) For any DN200 retrofit positions, note our compact face-to-face length is 495 mm (DN32–DN150 are exact 1:1 EN 558-1 Series 1).\nConfirming both today keeps production on schedule.",
      ru: "Перед запуском в производство зафиксируем два технических параметра:\n1) Стандарт сверловки фланцев: ГОСТ 33259 или EN 1092-2?\n2) Для замены Ду200: наша компактная строительная длина 495 мм (Ду32–Ду150 полностью 1:1 по EN 558-1).\nПодтверждение сегодня сохранит плановый срок отгрузки.",
      zh: "【0 个 Please · 接口与长度红线】下发排产前先锁定两项接口细节：1）法兰钻孔标准选 ГОСТ 33259 还是 EN 1092-2？2）如涉 DN200 旧管改造，特此确认我司紧凑结构长度为 495mm（DN32–DN150 为 1:1 EN 558-1 原位替换）。今日确认即可保住排产交期。",
    },
    {
      id: "proj_c_qc_ship",
      group: "4套简洁专业项目推进模板",
      title: "项目 C · 生产进度 / 100% 测试与出货前确认（0 个 Please）",
      rule: "📦 用照片/检测报告节点推动尾款与订舱，干脆利落。",
      en: "Production for your order is complete and all units passed 100% hydrostatic testing.\nTest certificates and crate packing photos are attached. Confirm shipping marks and consignee details by Thursday so we lock this week's booking slot.",
      ru: "Производство по вашему заказу завершено, вся партия прошла 100% гидравлические испытания.\nПротоколы испытаний и фото упаковки готовы. Подтвердите маркировку и данные получателя до четверга, чтобы зафиксировать ближайшую отгрузку.",
      zh: "【0 个 Please · 质检与订舱确认】贵司订单已完工并全部通过 100% 压力测试，检测报告和木箱照片已备妥。周四前确认唛头和收货人信息，我们即可锁定本周舱位/发运计划。",
    },
    {
      id: "proj_d_quote_clarity",
      group: "4套简洁专业项目推进模板",
      title: "项目 D · 报价单澄清与有效期锁定（0 个 Please）",
      rule: "💰 不卑不亢，给明确 Incoterms（中亚/蒙古 DAP；中东/东南亚 CIF）与价格有效期。",
      en: "Attached is the itemized quotation based on your BOQ under [DAP / CIF] terms, valid for 15 days.\nLead time is [X] weeks from deposit confirmation, with neutral/OEM packing included. Flag any line item you want adjusted for alternate pressure rating or loading optimization.",
      ru: "Направляем детализированный расчёт по вашей спецификации на условиях [DAP / CIF], предложение действительно 15 дней.\nСрок производства — [X] недель с момента предоплаты, нейтральная/OEM упаковка включена. Напишите, какие позиции скорректировать по давлению или загрузке.",
      zh: "【0 个 Please · 报价澄清】附上按贵司清单核算的 [DAP/CIF] 分项报价，有效期 15 天，定金确认后 [X] 周交付，含中性/OEM 包装。如有需要调整压力等级或装柜配比的条目直接标出即可。",
    },
  ];

  // ===== Mount 1: Consolidated Email Extras + Objections Merge + Finder Strategy Guide + Valve Xref =====
  function isValvePipeProfile(k) {
    return k === "valve_pump" || k === "valve_balance";
  }

  function mountOutreachAndPlaybookSuite() {
    var sec = document.getElementById("email-gen");
    if (!sec || document.getElementById("v6SalesSuiteWrap")) return;
    var pbApi = global.FG_PLAYBOOKS_V6;
    if (!pbApi) return;

    var wrap = document.createElement("div");
    wrap.id = "v6SalesSuiteWrap";
    wrap.style.cssText = "margin-top:14px;max-width:100%;min-width:0;box-sizing:border-box";
    wrap.innerHTML =
      // 1. Personal Sender Card (folded & synced with #emSender / #emPhone)
      '<details class="adv-drawer" id="v6SenderCardDrawer" style="margin-bottom:10px;border:1px solid var(--line);border-radius:12px;background:var(--surface);max-width:100%;min-width:0;box-sizing:border-box">'
      + '  <summary style="padding:10px 14px;font-weight:800;font-size:13.5px;color:var(--brown);cursor:pointer">🪪 个人发信名片与网页邮箱设置（与上方发件人自动同步）</summary>'
      + '  <div style="padding:12px 14px;border-top:1px dashed var(--line)">'
      + '    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">'
      + '      <span class="src-ok">支持 QQ 邮箱 / 网易企业邮 / 阿里企业邮 / Gmail / Outlook 网页直达（邮件自动不含 Telegram）</span>'
      + '    </div>'
      + '    <div class="form-grid-4" style="gap:8px">'
      + '      <input id="v6CardName" type="text" placeholder="你的英文名（如 Alex / Yusef / David）" style="width:100%;min-width:0;box-sizing:border-box;min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '      <input id="v6CardCompany" type="text" placeholder="公司英文署名（如 FriesGo Global）" style="width:100%;min-width:0;box-sizing:border-box;min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '      <input id="v6CardWa" type="text" placeholder="你的 WhatsApp（如 +86 138 xxxx xxxx）" style="width:100%;min-width:0;box-sizing:border-box;min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '      <select id="v6CardWebmail" style="width:100%;min-width:0;max-width:100%;box-sizing:border-box;min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '        <option value="copy_only">📋 仅一键复制（默认 · 不跳转网页邮箱）</option>'
      + '        <option value="qqmail">🇨🇳 QQ 邮箱 (mail.qq.com · 自动复制正文)</option>'
      + '        <option value="qqexmail">🇨🇳 腾讯企业邮 (自动复制正文)</option>'
      + '        <option value="netease163">🇨🇳 网易 163 邮箱 (mail.163.com · 自动复制)</option>'
      + '        <option value="netease">🇨🇳 网易企业邮 (自动复制正文)</option>'
      + '        <option value="alimail">🇨🇳 阿里企业邮 (自动复制正文)</option>'
      + '        <option value="gmail">🌐 Gmail 网页版</option>'
      + '        <option value="outlook">🌐 Outlook 网页版</option>'
      + '        <option value="office365">🌐 Office 365 企业邮</option>'
      + '        <option value="zoho">🌐 Zoho Mail 网页版</option>'
      + '        <option value="yahoo">🌐 Yahoo Mail 网页版</option>'
      + '      </select>'
      + '    </div>'
      + '    <div class="pills" style="margin-top:8px;align-items:center">'
      + '      <button type="button" class="pill primary" id="btnV6SaveSenderCard" style="min-height:28px;padding:2px 12px;font-size:12px">💾 保存我的发信名片</button>'
      + '      <span class="src-ok" id="v6CardSavedHint">名片仅存在当前浏览器本机，团队成员各自维护互不冲突。</span>'
      + '    </div>'
      + '  </div>'
      + '</details>'

      // 2. Universal 3-Track Outreach Generator (collapsed secondary templates)
      + '<details class="adv-drawer" id="v6ThreeTrackDrawer" style="margin-bottom:10px;border:1px solid var(--line);border-radius:12px;background:var(--surface);max-width:100%;min-width:0;box-sizing:border-box">'
      + '  <summary style="padding:10px 14px;font-weight:800;font-size:13.5px;color:var(--brown);cursor:pointer">🎯 更多开发信场景：3 套极简短开发信（随顶部主推产品自动切换）</summary>'
      + '  <div style="padding:12px 14px;border-top:1px dashed var(--line)">'
      + '    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">'
      + '      <div class="pills" id="v6TrackPills" style="margin:0;gap:6px">'
      + '        <button type="button" class="pill" data-v6-track="track1" aria-pressed="true" style="min-height:30px;padding:3px 10px;font-size:12px">🚀 场景1 · 直连采购/老板</button>'
      + '        <button type="button" class="pill" data-v6-track="track2" aria-pressed="false" style="min-height:30px;padding:3px 10px;font-size:12px">🔧 场景2 · 纯技术问题开场</button>'
      + '        <button type="button" class="pill" data-v6-track="track3" aria-pressed="false" style="min-height:30px;padding:3px 10px;font-size:12px">⚡ 场景3 · 一句话快速确认</button>'
      + '      </div>'
      + '      <span class="meta-pill" id="v6TrackProdBadge" style="padding:2px 8px;font-size:11.5px">全品类通用</span>'
      + '    </div>'
      + '    <div class="form-grid-4" style="gap:8px;margin-bottom:8px">'
      + '      <input id="v6TrCompany" type="text" placeholder="目标公司名（如 KazTeploStroy）" style="width:100%;min-width:0;box-sizing:border-box;min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '      <input id="v6TrCountry" type="text" placeholder="目标国家（如 Kazakhstan / UAE / Belarus）" value="Kazakhstan" style="width:100%;min-width:0;box-sizing:border-box;min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '      <input id="v6TrEmail" type="text" placeholder="收件人邮箱或 WhatsApp 号（选填）" style="width:100%;min-width:0;box-sizing:border-box;min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '      <select id="v6TrLang" style="width:100%;min-width:0;max-width:100%;box-sizing:border-box;min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '        <option value="en">🇬🇧 English（通用/海湾自动 Assalamu Alaikum）</option>'
      + '        <option value="ru">🇷🇺 Русский（中亚/白俄/独联体）</option>'
      + '        <option value="ar">🇸🇦 العربية（沙特/阿联酋/埃及）</option>'
      + '        <option value="es">🇪🇸 Español（拉美/墨西哥/秘鲁）</option>'
      + '        <option value="vi">🇻🇳 Tiếng Việt（越南工程）</option>'
      + '      </select>'
      + '    </div>'
      + '    <input id="v6TrSpec" type="text" placeholder="具体型号/竞品或场景钩子（选填，例如：Danfoss MSV-F2 DN150 / 300kPa 冷库 XPS / ASTM A325 高强螺栓）" style="width:100%;min-width:0;box-sizing:border-box;min-height:34px;padding:4px 9px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px;margin-bottom:8px">'
      + '    <div id="v6TrGuardLine" class="v2-guard-bar lv-green" style="margin-bottom:8px;font-size:12px"></div>'
      + '    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;max-width:100%">'
      + '      <div style="min-width:0">'
      + '        <div style="font-size:12px;font-weight:800;color:var(--brown);margin-bottom:4px">📋 纯外文发送内容（简洁直接 · 首轮不乱报价 · 邮件不含 Telegram）</div>'
      + '        <pre id="v6TrForeignOut" style="margin:0;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;max-width:100%;box-sizing:border-box;font-family:inherit;min-height:110px"></pre>'
      + '      </div>'
      + '      <div style="min-width:0">'
      + '        <div style="font-size:12px;font-weight:800;color:var(--muted);margin-bottom:4px">🇨🇳 1:1 逐句中文对照（仅供内部审核理解，发送时不复制）</div>'
      + '        <pre id="v6TrZhOut" style="margin:0;padding:10px;border:1px dashed var(--line);border-radius:8px;background:var(--surface);color:var(--muted);font-size:12.5px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;max-width:100%;box-sizing:border-box;font-family:inherit;min-height:110px"></pre>'
      + '      </div>'
      + '    </div>'
      + '    <div class="pills" style="margin-top:8px;gap:6px">'
      + '      <button type="button" class="pill primary" id="btnV6CopyForeign" style="min-height:30px;padding:3px 12px;font-size:12px">📋 复制纯外文</button>'
      + '      <button type="button" class="pill good-btn" id="btnV6OpenWebmail" style="min-height:30px;padding:3px 12px;font-size:12px">🌐 用网页邮箱发送</button>'
      + '      <button type="button" class="pill" id="btnV6OpenWa" style="min-height:30px;padding:3px 12px;font-size:12px">💬 发 WhatsApp</button>'
      + '    </div>'
      + '  </div>'
      + '</details>'

      // 3. Interactive HBBV <-> Danfoss / IMI TA Cross-Reference (auto-shown for Valve/PE Pipe profiles)
      + '<details class="adv-drawer" id="v6CrossRefDrawer" style="margin-bottom:10px;border:1px solid var(--line);border-radius:12px;background:var(--surface);max-width:100%;min-width:0;box-sizing:border-box">'
      + '  <summary style="padding:10px 14px;font-weight:800;font-size:13.5px;color:var(--brown);cursor:pointer">📐 阀门精密型号对照与选型工具 · HBBV (1992) ↔ Danfoss / IMI TA + EN 558-1 结构长度 & Kv 速查</summary>'
      + '  <div style="padding:12px 14px;border-top:1px dashed var(--line);max-width:100%;min-width:0;box-sizing:border-box">'
      + '    <div class="flag-note" style="margin:0 0 8px">严格源自 2026 版 HBBV 官方技术手册（ISO 9001:2015 <code>99225Q00464R0S</code> · B 级许可 <code>TS2713120-2029</code> · 清华设计流量压差实验台 100% 实测）。输入任意竞品型号（如 <code>MSV-F2</code>、<code>STAF</code>、<code>AFP</code>、<code>DA 516</code>）或口径（如 <code>DN150</code>、<code>DN200</code>）即时核对；其他品类支持扩展但不虚构任何参数。</div>'
      + '    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">'
      + '      <input id="v6XrefQuery" type="search" placeholder="搜竞品或 HBBV 型号/口径（如 MSV-F2 / STAF / AFP / DAL 516 / DN200）…" style="flex:1;min-width:180px;max-width:100%;box-sizing:border-box;min-height:34px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px">'
      + '      <select id="v6XrefDn" style="min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px;max-width:100%">'
      + '        <option value="50">DN50</option><option value="65">DN65</option><option value="80">DN80</option><option value="100" selected>DN100</option><option value="125">DN125</option><option value="150">DN150</option><option value="200">DN200 (⚠️紧凑495mm)</option>'
      + '      </select>'
      + '      <button type="button" class="pill primary" id="btnV6CopyBoq" style="min-height:34px;padding:3px 12px;font-size:12px">📋 复制 BOQ（采购清单）选型简报</button>'
      + '    </div>'
      + '    <div id="v6XrefResults" style="max-width:100%;overflow-x:auto"></div>'
      + '  </div>'
      + '</details>';

    sec.appendChild(wrap);

    // Mount 8 Live-Reply Playbooks + 4 Project Templates inside #objections (谈判话术) above #objGrid!
    var objSec = document.getElementById("objections");
    var objGrid = document.getElementById("objGrid");
    if (objSec && !document.getElementById("v6PlaybookCard")) {
      var pbCard = document.createElement("div");
      pbCard.id = "v6PlaybookCard";
      pbCard.className = "card";
      pbCard.style.cssText = "margin-bottom:14px;max-width:100%;min-width:0;box-sizing:border-box";
      pbCard.innerHTML =
        '  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">'
        + '    <h3 style="margin:0;font-size:15px;color:var(--brown)">🎭 8 种常见客户回复参考话术 & 4 套项目推进模板</h3>'
        + '    <select id="v6PlaybookLang" style="min-height:30px;padding:2px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12px;max-width:100%">'
        + '      <option value="en">🇬🇧 English 话术</option><option value="ru">🇷🇺 Русский 话术</option>'
        + '    </select>'
        + '  </div>'
        + '  <select id="v6PlaybookSel" style="width:100%;min-width:0;max-width:100%;box-sizing:border-box;min-height:36px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:13px;font-weight:700;margin-bottom:8px"></select>'
        + '  <div id="v6PlaybookRule" class="v2-guard-bar lv-yellow" style="margin-bottom:8px;font-size:12.5px"></div>'
        + '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;max-width:100%">'
        + '    <pre id="v6PlaybookForeign" style="margin:0;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink);font-size:12.5px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;min-width:0;max-width:100%;box-sizing:border-box;font-family:inherit"></pre>'
        + '    <pre id="v6PlaybookZh" style="margin:0;padding:10px;border:1px dashed var(--line);border-radius:8px;background:var(--surface);color:var(--muted);font-size:12.5px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;min-width:0;max-width:100%;box-sizing:border-box;font-family:inherit"></pre>'
        + '  </div>'
        + '  <div class="pills" style="margin-top:8px">'
        + '    <button type="button" class="pill primary" id="btnV6CopyPlaybook" style="min-height:28px;padding:2px 12px;font-size:12px">📋 复制场景纯外文</button>'
        + '    <button type="button" class="pill" id="btnV6MailPlaybook" style="min-height:28px;padding:2px 12px;font-size:12px">🌐 网页邮箱发送此回复</button>'
        + '  </div>';
      if (objGrid && objGrid.parentNode === objSec) {
        objSec.insertBefore(pbCard, objGrid);
      } else {
        objSec.appendChild(pbCard);
      }
    }

    // Mount 6-Layer Acquisition Strategy Matrix inside #lead-finder (找客户 -> 搜客工具)
    var lfSec = document.getElementById("lead-finder");
    if (lfSec && !document.getElementById("v6SixLayerDrawer")) {
      var sixBox = document.createElement("details");
      sixBox.id = "v6SixLayerDrawer";
      sixBox.className = "adv-drawer";
      sixBox.style.cssText = "margin-top:12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);max-width:100%;min-width:0;box-sizing:border-box";
      sixBox.innerHTML =
        '  <summary style="padding:10px 14px;font-weight:800;font-size:14px;color:var(--brown);cursor:pointer">🧭 按品类找大客户实操指南（下游成套厂 · 工程咨询/顾问 · 同行型号反查 · 工地标签）</summary>'
        + '  <div id="v6SixLayerBody" style="padding:12px 14px;border-top:1px dashed var(--line);max-width:100%;min-width:0;box-sizing:border-box"></div>';
      lfSec.appendChild(sixBox);
    }

    // Load personal sender card & sync bidirectionally with #emSender / #emPhone
    var initCard = pbApi.getSenderCard();
    var cName = document.getElementById("v6CardName");
    var cCo = document.getElementById("v6CardCompany");
    var cWa = document.getElementById("v6CardWa");
    var cWm = document.getElementById("v6CardWebmail");
    var emSender = document.getElementById("emSender");
    var emPhone = document.getElementById("emPhone");
    var isSyncingCard = false;
    if (cName) cName.value = initCard.name || (emSender && emSender.value) || "";
    if (cCo) cCo.value = initCard.company || "";
    if (cWa) cWa.value = initCard.whatsapp || (emPhone && emPhone.value) || "";
    if (cWm) cWm.value = initCard.webmailProvider || "copy_only";
    if (emSender && !emSender.value && initCard.name) emSender.value = initCard.name;
    if (emPhone && !emPhone.value && initCard.whatsapp) emPhone.value = initCard.whatsapp;

    function pushCardToMainEmail() {
      if (isSyncingCard) return;
      isSyncingCard = true;
      try {
        pbApi.saveSenderCard({
          name: cName ? cName.value : "",
          company: cCo ? cCo.value : "",
          whatsapp: cWa ? cWa.value : "",
          webmailProvider: cWm ? cWm.value : "copy_only",
        });
        if (emSender && cName && cName.value.trim()) {
          emSender.value = cName.value.trim() + (cCo && cCo.value.trim() ? (" · " + cCo.value.trim()) : "");
          emSender.dispatchEvent(new Event("input", { bubbles: true }));
        }
        if (emPhone && cWa && cWa.value.trim()) {
          emPhone.value = cWa.value.trim();
          emPhone.dispatchEvent(new Event("input", { bubbles: true }));
        }
      } finally {
        isSyncingCard = false;
      }
    }

    if (emSender) {
      emSender.addEventListener("input", function () {
        if (isSyncingCard) return;
        isSyncingCard = true;
        try {
          var rawS = (emSender.value || "").trim();
          var partsS = rawS.split(/\s*·\s*/);
          if (cName) cName.value = partsS[0] || "";
          if (cCo && partsS.length > 1) cCo.value = partsS.slice(1).join(" · ");
          pbApi.saveSenderCard({
            name: cName ? cName.value : "",
            company: cCo ? cCo.value : "",
            whatsapp: cWa ? cWa.value : "",
            webmailProvider: cWm ? cWm.value : "copy_only",
          });
          renderThreeTrack();
        } finally {
          isSyncingCard = false;
        }
      });
    }
    if (emPhone) {
      emPhone.addEventListener("input", function () {
        if (isSyncingCard) return;
        isSyncingCard = true;
        try {
          if (cWa) cWa.value = (emPhone.value || "").trim();
          pbApi.saveSenderCard({
            name: cName ? cName.value : "",
            company: cCo ? cCo.value : "",
            whatsapp: cWa ? cWa.value : "",
            webmailProvider: cWm ? cWm.value : "copy_only",
          });
          renderThreeTrack();
        } finally {
          isSyncingCard = false;
        }
      });
    }

    var btnSaveCard = document.getElementById("btnV6SaveSenderCard");
    if (btnSaveCard) {
      btnSaveCard.addEventListener("click", function () {
        pushCardToMainEmail();
        toast("✅ 已保存你的个人发信名片与网页邮箱设置，并同步到上方签名！");
        renderThreeTrack();
      });
    }

    // 3-Track state & wiring
    var activeTrack = "track1";
    var lastScript = null;
    function renderThreeTrack() {
      var profKey = getActiveProfileKey();
      var pb = pbApi.getPlaybook(profKey);
      var badge = document.getElementById("v6TrackProdBadge");
      if (badge) badge.textContent = pb.shortLabel;

      lastScript = generateThreeTrackScript({
        profileKey: profKey,
        track: activeTrack,
        company: (document.getElementById("v6TrCompany") || {}).value,
        country: (document.getElementById("v6TrCountry") || {}).value,
        lang: (document.getElementById("v6TrLang") || {}).value,
        refSpec: (document.getElementById("v6TrSpec") || {}).value,
      });

      var fOut = document.getElementById("v6TrForeignOut");
      var zOut = document.getElementById("v6TrZhOut");
      var gLine = document.getElementById("v6TrGuardLine");
      if (fOut) fOut.textContent = "Subject: " + lastScript.subject + "\n\n" + lastScript.foreign;
      if (zOut) zOut.textContent = lastScript.zh;
      if (gLine) {
        var cLevel = lastScript.compliance.level;
        gLine.className = "v2-guard-bar " + (cLevel === "red" ? "lv-red" : (cLevel === "amber" ? "lv-yellow" : "lv-green"));
        gLine.innerHTML = "<b>" + esc(lastScript.compliance.label) + "</b> · "
          + (lastScript.hasViolation ? "⚠️ 检测到空洞客套词，建议精简" : "✅ 写信防踩坑检查通过（简洁直接 · 首轮不乱报价 · 邮件不含 Telegram" + (lastScript.isGulf ? " · 已自动加海湾问候语" : "") + "）")
          + (cLevel !== "clear" ? ("<br>" + esc(lastScript.compliance.guidance)) : "");
      }
    }

    document.querySelectorAll("#v6TrackPills button[data-v6-track]").forEach(function (b) {
      b.addEventListener("click", function () {
        activeTrack = b.getAttribute("data-v6-track");
        document.querySelectorAll("#v6TrackPills button[data-v6-track]").forEach(function (x) {
          x.setAttribute("aria-pressed", x === b ? "true" : "false");
        });
        renderThreeTrack();
      });
    });
    ["v6TrCompany", "v6TrCountry", "v6TrLang", "v6TrSpec"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.addEventListener("input", renderThreeTrack);
        el.addEventListener("change", renderThreeTrack);
      }
    });

    var btnCopyF = document.getElementById("btnV6CopyForeign");
    if (btnCopyF) btnCopyF.addEventListener("click", function () { if (lastScript) copyText(lastScript.foreign, "3轨道纯外文"); });
    var btnOpenWm = document.getElementById("btnV6OpenWebmail");
    if (btnOpenWm) {
      btnOpenWm.addEventListener("click", function () {
        if (!lastScript) return;
        if (lastScript.compliance.level === "red") { toast("⛔ 制裁/高危国家红灯阻断，严禁外联！"); return; }
        var toRaw = ((document.getElementById("v6TrEmail") || {}).value || "").trim();
        var toEmail = toRaw.indexOf("@") > 0 ? toRaw : "";
        pbApi.openChromeWebmail({ to: toEmail, subject: lastScript.subject, body: lastScript.foreign });
      });
    }
    var btnOpenWa = document.getElementById("btnV6OpenWa");
    if (btnOpenWa) {
      btnOpenWa.addEventListener("click", function () {
        if (!lastScript) return;
        if (lastScript.compliance.level === "red") { toast("⛔ 制裁/高危国家红灯阻断，严禁外联！"); return; }
        var raw = ((document.getElementById("v6TrEmail") || {}).value || "").replace(/\D+/g, "");
        var url = raw.length >= 8
          ? ("https://wa.me/" + raw + "?text=" + encodeURIComponent(lastScript.foreign))
          : ("https://api.whatsapp.com/send?text=" + encodeURIComponent(lastScript.foreign));
        global.open(url, "_blank", "noopener,noreferrer");
      });
    }

    // 8 Live-Reply Playbooks + 4 Zero-Please Project Templates wiring
    var pbSel = document.getElementById("v6PlaybookSel");
    var pbLang = document.getElementById("v6PlaybookLang");
    if (pbSel) {
      pbSel.innerHTML = LIVE_REPLY_PLAYBOOKS.map(function (p) {
        return '<option value="' + esc(p.id) + '">[' + esc(p.group) + '] ' + esc(p.title) + '</option>';
      }).join("");
    }
    function renderPlaybookCard() {
      var pid = pbSel ? pbSel.value : LIVE_REPLY_PLAYBOOKS[0].id;
      var plang = pbLang ? pbLang.value : "en";
      var item = LIVE_REPLY_PLAYBOOKS.filter(function (x) { return x.id === pid; })[0] || LIVE_REPLY_PLAYBOOKS[0];
      var rEl = document.getElementById("v6PlaybookRule");
      var fEl = document.getElementById("v6PlaybookForeign");
      var zEl = document.getElementById("v6PlaybookZh");
      if (rEl) rEl.textContent = item.rule;
      if (fEl) fEl.textContent = item[plang] || item.en;
      if (zEl) zEl.textContent = item.zh;
    }
    if (pbSel) pbSel.addEventListener("change", renderPlaybookCard);
    if (pbLang) pbLang.addEventListener("change", renderPlaybookCard);
    var btnCopyPb = document.getElementById("btnV6CopyPlaybook");
    if (btnCopyPb) btnCopyPb.addEventListener("click", function () {
      var fEl = document.getElementById("v6PlaybookForeign");
      if (fEl) copyText(fEl.textContent, "实战回复纯外文");
    });
    var btnMailPb = document.getElementById("btnV6MailPlaybook");
    if (btnMailPb) btnMailPb.addEventListener("click", function () {
      var fEl = document.getElementById("v6PlaybookForeign");
      if (fEl) pbApi.openChromeWebmail({ to: "", subject: "Follow-up — Technical Supply", body: fEl.textContent });
    });

    // 6-Layer Universal Acquisition Strategy Card (updates with #globalProdProfile!)
    function renderSixLayerStrategy() {
      var box = document.getElementById("v6SixLayerBody");
      if (!box) return;
      var pb = pbApi.getPlaybook(getActiveProfileKey());
      var dorkLinks = pb.competitorSkus.map(function (q) {
        return '<a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.google.com/search?q=' + encodeURIComponent(q) + '" style="min-height:26px;padding:2px 9px;font-size:11.5px;max-width:100%;white-space:normal;overflow-wrap:anywhere">🔎 ' + esc(q) + '</a>';
      }).join(" ");
      var hashTags = pb.siteHashtags.map(function (h) {
        var clean = h.replace(/^#/, "");
        return '<a class="pill" target="_blank" rel="noopener noreferrer" href="https://www.instagram.com/explore/tags/' + encodeURIComponent(clean) + '/" style="min-height:26px;padding:2px 8px;font-size:11.5px">' + esc(h) + '</a>';
      }).join(" ");
      box.innerHTML =
        '<div style="font-size:13px;font-weight:800;color:var(--brown);margin-bottom:8px;overflow-wrap:anywhere">' + esc(pb.label) + ' <span class="meta-pill" style="padding:1px 7px;font-size:11px">' + (pb.logisticsMode === "cbm" ? "📦 轻泡货按方数（CBM）算运费" : "⚖️ 重货按吨/限重算运费") + '</span></div>'
        + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;font-size:12.5px">'
        + '  <div class="fb-log-item" style="min-width:0;overflow-wrap:anywhere;word-break:break-word;white-space:normal"><b>1. 下游成套厂（无竞争冲突，最易合作）：</b><ul style="margin:5px 0 0 16px;padding:0">' + pb.hostFactories.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + '</ul></div>'
        + '  <div class="fb-log-item" style="min-width:0;overflow-wrap:anywhere;word-break:break-word;white-space:normal"><b>2. 工程咨询/顾问、业主与招标入口：</b><ul style="margin:5px 0 0 16px;padding:0">' + pb.specifiers.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + '</ul><div class="src-ok" style="margin-top:5px;white-space:normal;overflow-wrap:anywhere">招标网站：' + esc(pb.tenderPortals.join(" · ")) + '</div></div>'
        + '  <div class="fb-log-item" style="min-width:0;overflow-wrap:anywhere;word-break:break-word;white-space:normal"><b>3. 快速辨别真工厂与零售杂货店：</b><div style="margin-top:4px">' + esc(pb.physicalGate.brandLitmus) + '</div><div class="src-ok" style="margin-top:4px;white-space:normal;overflow-wrap:anywhere">看图判断：' + esc(pb.physicalGate.visualCheck) + '</div></div>'
        + '  <div class="fb-log-item" style="min-width:0;overflow-wrap:anywhere;word-break:break-word;white-space:normal"><b>4. 技术切入点与实事求是底线：</b><div style="margin-top:4px">' + esc(pb.engineeringHook) + '</div><div class="src-ok" style="margin-top:4px;white-space:normal;overflow-wrap:anywhere">📌 ' + esc(pb.factoryFactsNote) + '</div></div>'
        + '</div>'
        + '<div style="margin-top:10px"><div style="font-size:12px;font-weight:800;color:var(--brown);margin-bottom:5px">🎯 按同行工程型号一键反查客户（避开民用零售店）：</div><div class="pills" style="gap:5px">' + dorkLinks + '</div></div>'
        + '<div style="margin-top:8px"><div style="font-size:12px;font-weight:800;color:var(--brown);margin-bottom:5px">📸 工地实拍社媒标签找客户（Instagram / TikTok）：</div><div class="pills" style="gap:5px">' + hashTags + '</div></div>';
    }

    // Interactive HBBV Cross-Ref & EN 558-1 Selector
    function renderCrossRef() {
      var q = ((document.getElementById("v6XrefQuery") || {}).value || "").trim();
      var res = pbApi.lookupValveCrossRef(q);
      var out = document.getElementById("v6XrefResults");
      if (!out) return;
      var seriesHtml = res.series.length
        ? '<div class="crm-table-wrap"><table style="font-size:12px"><thead><tr><th>HBBV 型号</th><th>类型与核心规格</th><th>Danfoss 对应</th><th>IMI TA 对应</th><th>核心卖点</th></tr></thead><tbody>'
          + res.series.map(function (s) {
              return '<tr><td><b>' + esc(s.hbbv) + '</b><div class="src-ok">' + esc(s.manualPage) + '</div></td>'
                + '<td><b>' + esc(s.typeCn) + '</b><div class="src-ok">' + esc(s.specs) + '</div></td>'
                + '<td><code>' + esc(s.danfoss.join(" / ")) + '</code></td>'
                + '<td><code>' + esc(s.imita.join(" / ")) + '</code></td>'
                + '<td>' + esc(s.highlight) + '</td></tr>';
            }).join("")
          + '</tbody></table></div>'
        : '<div class="v2-guard-bar lv-yellow">未匹配到 HBBV 型号，试试搜 <code>MSV-F2</code>、<code>STAF</code>、<code>AFP</code>、<code>AVPQ</code>、<code>ZL-4M</code> 或 <code>DN200</code>。</div>';

      var dnSelVal = parseInt(((document.getElementById("v6XrefDn") || {}).value || "100"), 10) || 100;
      var dnShow = res.dn || dnSelVal;
      var lRow = pbApi.HBBV_CROSSREF.en558LengthTable.filter(function (r) { return r.dn === dnShow; })[0];
      var kvRow = pbApi.HBBV_CROSSREF.kvFlowTable.filter(function (r) { return r.dn === dnShow; })[0];
      var dnCard = (lRow || kvRow)
        ? '<div class="v2-guard-bar ' + (lRow && !lRow.dropIn ? "lv-yellow" : "lv-green") + '" style="margin-top:8px;font-size:12.5px">'
          + '<b>DN' + dnShow + ' 实测速查：</b>'
          + (lRow ? ('SPF45 结构长度 L = <b>' + lRow.hbbv + ' mm</b>（Danfoss/IMI TA = ' + lRow.danfoss + ' mm → ' + esc(lRow.note) + '）') : '')
          + (kvRow ? (' ｜ ZTY47/ZYD47 Kv = <b>' + esc(kvRow.kvRange) + ' m³/h</b> ｜ ZL-4M 恒流 = <b>' + esc(kvRow.flowRange) + ' m³/h</b>') : '')
          + '</div>'
        : '';
      out.innerHTML = seriesHtml + dnCard;
    }

    var xq = document.getElementById("v6XrefQuery");
    var xdn = document.getElementById("v6XrefDn");
    if (xq) xq.addEventListener("input", renderCrossRef);
    if (xdn) xdn.addEventListener("change", renderCrossRef);
    var btnBoq = document.getElementById("btnV6CopyBoq");
    if (btnBoq) {
      btnBoq.addEventListener("click", function () {
        var q = ((document.getElementById("v6XrefQuery") || {}).value || "").trim();
        var hit = pbApi.lookupValveCrossRef(q);
        var sKey = (hit.series[0] && hit.series[0].hbbv) || "SPF45";
        var dnNum = hit.dn || parseInt((xdn && xdn.value) || "100", 10) || 100;
        copyText(pbApi.exportValveBoqText(sKey, dnNum, "EN 1092-2 / GOST 33259"), "24h BOQ 技术选型简报");
      });
    }

    // Re-sync when global product profile changes & auto-toggle Valve Xref visibility
    function syncValveXrefVisibility() {
      var xref = document.getElementById("v6CrossRefDrawer");
      if (xref) xref.hidden = !isValvePipeProfile(getActiveProfileKey());
    }
    var globProd = document.getElementById("globalProdProfile");
    if (globProd) {
      globProd.addEventListener("change", function () {
        globProd.dataset.fgUserChanged = "1";
        renderThreeTrack();
        renderSixLayerStrategy();
        syncValveXrefVisibility();
      });
    }
    global.addEventListener("fg:profile-changed", function () {
      renderThreeTrack();
      renderSixLayerStrategy();
      syncValveXrefVisibility();
    });
    syncValveXrefVisibility();

    renderThreeTrack();
    renderPlaybookCard();
    renderSixLayerStrategy();
    renderCrossRef();
  }

  // ===== Mount 2: Quote Calc V6.0 Landed-Cost vs Competitor Gate & CBM Mode =====
  function mountQuoteLandedCostGate() {
    var sec = document.getElementById("quote-calc");
    if (!sec || document.getElementById("v6LandedCostCard")) return;
    var pbApi = global.FG_PLAYBOOKS_V6;
    if (!pbApi) return;

    var card = document.createElement("details");
    card.id = "v6LandedCostCard";
    card.className = "adv-drawer";
    card.open = true;
    card.style.cssText = "margin-top:12px;border:1.5px solid var(--orange);border-radius:12px;background:var(--surface)";
    card.innerHTML =
      '<summary style="padding:10px 14px;font-weight:800;font-size:14px;color:var(--brown);cursor:pointer">⚖️ 对比当地同行落地价 & 轻泡货整柜（CBM 方数）算价器（DAP / CIF 指引）</summary>'
      + '<div style="padding:12px 14px;border-top:1px dashed var(--line)">'
      + '  <div id="v6IncotermHint" class="v2-guard-bar lv-green" style="margin-bottom:10px;font-size:12.5px"></div>'
      + '  <div class="form-grid-4" style="gap:8px;margin-bottom:8px">'
      + '    <div><label style="font-size:11.5px;font-weight:700;color:var(--muted)">我方预计落地单价 (USD)</label><input id="v6LcLanded" type="number" step="0.01" min="0" value="42" style="width:100%;min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)"></div>'
      + '    <div><label style="font-size:11.5px;font-weight:700;color:var(--muted)">经销商合理毛利 (%)</label><input id="v6LcMargin" type="number" step="1" min="0" value="25" style="width:100%;min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)"></div>'
      + '    <div><label style="font-size:11.5px;font-weight:700;color:var(--muted)">当地同行市场价 (USD)</label><input id="v6LcComp" type="number" step="0.01" min="0" value="65" style="width:100%;min-height:34px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)"></div>'
      + '    <div style="display:flex;align-items:flex-end"><button type="button" class="pill primary" id="btnV6CheckLanded" style="width:100%;min-height:34px;font-size:12.5px">⚡ 算算有没有价格优势</button></div>'
      + '  </div>'
      + '  <div id="v6LcVerdict" style="margin-bottom:10px"></div>'
      + '  <div style="padding-top:10px;border-top:1px dashed var(--line)">'
      + '    <div style="font-size:12.5px;font-weight:800;color:var(--brown);margin-bottom:6px">📦 轻泡货按方数（CBM）整柜运费分摊速算（保温板 / 滴灌带 / 轻抛件）</div>'
      + '    <div class="form-grid-4" style="gap:8px">'
      + '      <div><label style="font-size:11.5px;color:var(--muted)">单件/单包体积 (CBM 方)</label><input id="v6CbmUnit" type="number" step="0.001" min="0.001" value="0.036" style="width:100%;min-height:32px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)"></div>'
      + '      <div><label style="font-size:11.5px;color:var(--muted)">40\'HQ 有效装载方数 (CBM)</label><input id="v6CbmCap" type="number" step="1" min="10" value="68" style="width:100%;min-height:32px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)"></div>'
      + '      <div><label style="font-size:11.5px;color:var(--muted)">整柜海运/陆运总运费 (USD)</label><input id="v6CbmFreight" type="number" step="50" min="0" value="3200" style="width:100%;min-height:32px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--surface2);color:var(--ink)"></div>'
      + '      <div id="v6CbmOut" style="font-size:12px;font-weight:700;color:var(--ink);display:flex;align-items:center"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    sec.appendChild(card);

    function refreshQuoteV6() {
      var cEl = document.getElementById("qcCountry");
      var ctry = (cEl && cEl.value) || "Kazakhstan";
      var adv = pbApi.getIncotermsAdvice(ctry);
      var hint = document.getElementById("v6IncotermHint");
      if (hint) {
        hint.innerHTML = "🧭 当前目的国（<b>" + esc(ctry) + "</b>）推荐条款：<b>" + esc(adv.term) + "</b> — " + esc(adv.reason);
      }
      var lc = pbApi.evaluateLandedCostCheck({
        landedUsd: (document.getElementById("v6LcLanded") || {}).value,
        distributorMarginPct: (document.getElementById("v6LcMargin") || {}).value,
        competitorLocalUsd: (document.getElementById("v6LcComp") || {}).value,
      });
      var vEl = document.getElementById("v6LcVerdict");
      if (vEl && lc.valid) {
        vEl.innerHTML = '<div class="v2-guard-bar ' + (lc.pass ? "lv-green" : "lv-red") + '" style="font-size:12.5px">' + esc(lc.message) + '</div>';
      }
      var uCbm = Number((document.getElementById("v6CbmUnit") || {}).value) || 0.036;
      var cap = Number((document.getElementById("v6CbmCap") || {}).value) || 68;
      var frt = Number((document.getElementById("v6CbmFreight") || {}).value) || 0;
      var pcs = Math.floor(cap / uCbm);
      var perCbm = cap > 0 ? (frt / cap) : 0;
      var perPc = pcs > 0 ? (frt / pcs) : 0;
      var cOut = document.getElementById("v6CbmOut");
      if (cOut) {
        cOut.innerHTML = "满柜约 <b>" + pcs + " 件/包</b> · 每方运费 <b>$" + perCbm.toFixed(1) + "</b> · 单件摊销 <b>$" + perPc.toFixed(2) + "</b>";
      }
    }

    var qcCtry = document.getElementById("qcCountry");
    if (qcCtry) qcCtry.addEventListener("change", refreshQuoteV6);
    ["v6LcLanded", "v6LcMargin", "v6LcComp", "v6CbmUnit", "v6CbmCap", "v6CbmFreight"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("input", refreshQuoteV6);
    });
    var btnChk = document.getElementById("btnV6CheckLanded");
    if (btnChk) btnChk.addEventListener("click", refreshQuoteV6);
    refreshQuoteV6();
  }

  // ===== Mount 3: Boss Weekly 6-KPI Board inside #ai-ops-page (数据复盘统一收口) =====
  function renderBossKpiBoard() {
    var aiOpsSec = document.getElementById("ai-ops-page");
    var toolsSec = document.getElementById("tools");
    var hostSec = aiOpsSec || toolsSec;
    var pbApi = global.FG_PLAYBOOKS_V6;
    if (!hostSec || !pbApi) return;

    var box = document.getElementById("v6BossKpiCard");
    if (!box) {
      box = document.createElement("details");
      box.id = "v6BossKpiCard";
      box.className = "adv-drawer";
      box.style.cssText = "margin-top:14px;border:1px solid var(--line);border-radius:12px;background:var(--surface)";
      box.innerHTML =
        '<summary style="padding:10px 14px;font-weight:800;font-size:13.5px;color:var(--brown);cursor:pointer">📊 团队每周跟进汇总（按市场 × 产品 · 同行比例 &gt; 5% 自动提醒）</summary>'
        + '<div id="v6BossKpiBody" style="padding:12px 14px;border-top:1px dashed var(--line)"></div>';
      hostSec.appendChild(box);
    } else if (aiOpsSec && box.parentNode !== aiOpsSec) {
      aiOpsSec.appendChild(box);
    }

    var cloudState = global.FG_CLOUD && global.FG_CLOUD.getState();
    var items = (cloudState && cloudState.loggedIn && global._fgV6CloudBridge && global._fgV6CloudBridge.getItems().length)
      ? global._fgV6CloudBridge.getItems()
      : (typeof global._fgV6GetLocalLeads === "function" ? global._fgV6GetLocalLeads() : []);

    var kpi = pbApi.computeBossSixKpis(items);
    var body = document.getElementById("v6BossKpiBody");
    if (!body) return;

    body.innerHTML =
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-bottom:10px">'
      + '  <div class="fb-log-item" style="text-align:center"><div class="src-ok">有效回复率</div><div style="font-size:20px;font-weight:900;color:var(--ink)">' + kpi.replyRate + '%</div><div class="src-ok">' + kpi.replied + ' / ' + kpi.contacted + ' 已联</div></div>'
      + '  <div class="fb-log-item" style="text-align:center"><div class="src-ok">有效询盘率</div><div style="font-size:20px;font-weight:900;color:var(--good)">' + kpi.qualifiedRate + '%</div><div class="src-ok">' + kpi.qualified + ' 家意向</div></div>'
      + '  <div class="fb-log-item" style="text-align:center"><div class="src-ok">报价数</div><div style="font-size:20px;font-weight:900;color:var(--orange)">' + kpi.quoted + '</div><div class="src-ok">已输出正式/参考价</div></div>'
      + '  <div class="fb-log-item" style="text-align:center"><div class="src-ok">寄样 / 核型</div><div style="font-size:20px;font-weight:900;color:var(--ink)">' + kpi.sampleOrSizing + '</div><div class="src-ok">BOQ（采购清单）/ 图纸推进</div></div>'
      + '  <div class="fb-log-item" style="text-align:center"><div class="src-ok">成交数</div><div style="font-size:20px;font-weight:900;color:var(--good)">' + kpi.won + '</div><div class="src-ok">后续备选 ' + kpi.planBCount + ' 家</div></div>'
      + '  <div class="fb-log-item" style="text-align:center;' + (kpi.peerAlert ? "border-color:var(--danger);background:var(--danger-bg)" : "") + '"><div class="src-ok">同行率 (警戒 ≤5%)</div><div style="font-size:20px;font-weight:900;color:' + (kpi.peerAlert ? "var(--danger)" : "var(--ink)") + '">' + kpi.peerRate + '%</div><div class="src-ok">' + (kpi.peerAlert ? "⚠️ 超 5% 预警！" : (kpi.peerCount + " 家已过滤")) + '</div></div>'
      + '</div>'
      + '<div class="v2-guard-bar ' + (kpi.peerAlert ? "lv-yellow" : "lv-green") + '" style="margin-bottom:10px;font-size:12.5px">'
      + kpi.diagnostics.map(function (d) { return "<div>" + esc(d) + "</div>"; }).join("")
      + '</div>'
      + (kpi.matrix.length
        ? '<div class="crm-table-wrap"><table style="font-size:12px"><thead><tr><th>市场 × 产品线</th><th>总数</th><th>已联系</th><th>有效意向</th><th>已报价</th><th>成交</th><th>同行</th></tr></thead><tbody>'
          + kpi.matrix.map(function (m) {
              return '<tr><td><b>' + esc(m.key) + '</b></td><td>' + m.total + '</td><td>' + m.contacted + '</td><td>' + m.qualified + '</td><td>' + m.quoted + '</td><td>' + m.won + '</td><td>' + m.peers + '</td></tr>';
            }).join("")
          + '</tbody></table></div>'
        : '<div class="src-ok">当前客户库暂无统计记录，汇入线索并开始状态分流后自动生成「市场 × 产品」周报矩阵。</div>');
  }

  global._fgV6RenderBossKpiBoard = renderBossKpiBoard;
  global.FG_SALES_PLAYBOOKS_V6 = {
    generateThreeTrackScript: generateThreeTrackScript,
    LIVE_REPLY_PLAYBOOKS: LIVE_REPLY_PLAYBOOKS,
    renderBossKpiBoard: renderBossKpiBoard,
  };

  function initAll() {
    mountOutreachAndPlaybookSuite();
    mountQuoteLandedCostGate();
    renderBossKpiBoard();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAll);
  } else {
    initAll();
  }
})(typeof window !== "undefined" ? window : globalThis);
