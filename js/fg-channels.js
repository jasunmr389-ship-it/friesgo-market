/* FriesGo Global V3.2 Step 2: Global Country Social / IM & Local B2B Channel Router
 * Provides country-specific primary/secondary IM apps, social networks, local industrial directories,
 * government contractor/procurement portals, workweek & B2B outreach tips for all 146+ markets.
 */
(function (w) {
  "use strict";

  var PORTALS = {
    gis2: { name: "2GIS 俄语/中亚商业地图", url: "https://2gis.kz/" },
    yandex: { name: "Yandex Maps 工厂检索", url: "https://yandex.com/maps/" },
    goszakup: { name: "哈萨克国家采购 Goszakup", url: "https://www.goszakup.gov.kz/" },
    xarid: { name: "乌兹别克国家采购 xarid.uz", url: "https://xarid.uz/" },
    ebrd: { name: "EBRD 欧开行热力/基建招采 ECEPP", url: "https://ecepp.ebrd.com/" },
    adb: { name: "ADB 亚洲开发银行项目库", url: "https://www.adb.org/projects" },
    afdb: { name: "AfDB 非洲开发银行项目库", url: "https://www.afdb.org/en/projects-and-operations" },
    idb: { name: "IDB 美洲开发银行项目库", url: "https://www.iadb.org/en/projects" },
    wb: { name: "世界银行招采与中标库", url: "https://projects.worldbank.org/en/projects-operations/procurement" },
    fidic: { name: "FIDIC 国际注册设计院名录", url: "https://fidic.org/membership" },
    boiTh: { name: "泰国 BOI 批复新厂名录", url: "https://www.boi.go.th/" },
    cidbMy: { name: "马来 CIDB 注册承包商库", url: "https://cims.cidb.gov.my/" },
    lpjkId: { name: "印尼 LPJK 持证工程商库", url: "https://lpjk.pu.go.id/" },
    ypVn: { name: "越南 YellowPages 企业库", url: "https://www.yellowpages.vn/" },
    modonSa: { name: "沙特 MODON 工业城名录", url: "https://modon.gov.sa/" },
    dewaAe: { name: "阿联酋 DEWA 认证商门户", url: "https://www.dewa.gov.ae/" },
    indiamart: { name: "IndiaMART 印度工业目录", url: "https://www.indiamart.com/" },
    tedEu: { name: "EU TED 欧盟官方公共采购", url: "https://ted.europa.eu/" },
    europages: { name: "Europages 欧洲工业黄页", url: "https://www.europages.co.uk/" },
    wlwDe: { name: "WLW 德语区工业供应商库", url: "https://www.wlw.de/" },
    thomasnet: { name: "Thomasnet 北美工业目录", url: "https://www.thomasnet.com/" },
    mercadolibre: { name: "MercadoLibre 拉美工业大卖家", url: "https://www.mercadolibre.com/" },
  };

  var COUNTRY_PROFILES = {
    "Kazakhstan": {
      primaryIm: "Telegram",
      secondaryIm: "WhatsApp",
      social: ["Telegram 工程/采购群", "Instagram", "LinkedIn"],
      portals: [PORTALS.gis2, PORTALS.goszakup, PORTALS.ebrd, PORTALS.yandex],
      workWeek: "周一–周五",
      outreachLang: "俄语 / 英文",
      pitchTip: "中亚热力管网、泵阀、电缆与钢构极活跃；用俄语短句+参数表直发 Telegram，回复率远高于英文邮件。",
    },
    "Uzbekistan": {
      primaryIm: "Telegram",
      secondaryIm: "WhatsApp",
      social: ["Telegram 行业频道/群", "Instagram", "Facebook"],
      portals: [PORTALS.xarid, PORTALS.ebrd, PORTALS.yandex, PORTALS.adb],
      workWeek: "周一–周五",
      outreachLang: "俄语 / 英文",
      pitchTip: "乌兹别克几乎全民办公用 Telegram；优先围绕电力光伏、市政供热与工业园新建厂切入。",
    },
    "Kyrgyz Republic": {
      primaryIm: "Telegram",
      secondaryIm: "WhatsApp",
      social: ["Telegram", "Instagram"],
      portals: [PORTALS.gis2, PORTALS.ebrd, PORTALS.adb, PORTALS.wb],
      workWeek: "周一–周五",
      outreachLang: "俄语 / 英文",
      pitchTip: "重点跟踪 EBRD/ADB/世行水利防洪与冬季热力改造项目，直接用俄语联系承包商 Telegram/WhatsApp。",
    },
    "Vietnam": {
      primaryIm: "Zalo",
      secondaryIm: "WhatsApp",
      social: ["Facebook 工业/工程群", "Zalo", "LinkedIn"],
      portals: [PORTALS.ypVn, PORTALS.adb, PORTALS.wb, PORTALS.fidic],
      workWeek: "周一–周六上午",
      outreachLang: "越南语 / 英文",
      pitchTip: "拿到越南手机号先搜 Zalo；结合 Form E / RCEP 零关税优势，发越英双语简短报价与交期。",
    },
    "Thailand": {
      primaryIm: "LINE",
      secondaryIm: "WhatsApp / 邮件",
      social: ["LINE", "Facebook", "LinkedIn"],
      portals: [PORTALS.boiTh, PORTALS.adb, PORTALS.fidic],
      workWeek: "周一–周五",
      outreachLang: "泰语 / 英文",
      pitchTip: "追踪泰国 BOI 批复新建厂名单，加 LINE 发礼貌开场+产品目录 PDF，重视 TIS 标准与售后响应。",
    },
    "Indonesia": {
      primaryIm: "WhatsApp",
      secondaryIm: "邮件",
      social: ["WhatsApp", "LinkedIn", "Instagram", "Facebook"],
      portals: [PORTALS.lpjkId, PORTALS.adb, PORTALS.wb],
      workWeek: "周一–周五",
      outreachLang: "英文 / 印尼语",
      pitchTip: "印尼工厂/总包极高频用 WhatsApp；首条消息简短说明工厂现货/SNI认证配合能力+附实拍短图。",
    },
    "Malaysia": {
      primaryIm: "WhatsApp",
      secondaryIm: "邮件",
      social: ["WhatsApp", "LinkedIn", "Facebook"],
      portals: [PORTALS.cidbMy, PORTALS.adb, PORTALS.fidic],
      workWeek: "周一–周五",
      outreachLang: "英文 / 中文（华人工程商多）",
      pitchTip: "马来大量工程总包与五金批发商为华人背景，CIDB 注册承包商名录精准度极高，可直接 WA 沟通。",
    },
    "Philippines": {
      primaryIm: "WhatsApp / Viber",
      secondaryIm: "Facebook Messenger",
      social: ["Facebook", "LinkedIn", "Viber"],
      portals: [PORTALS.adb, PORTALS.wb, PORTALS.fidic],
      workWeek: "周一–周五",
      outreachLang: "英文",
      pitchTip: "菲律宾商业英语普及度高，Facebook 专页与 Viber/WhatsApp 均活跃，台风灾后建材与电力抢修需求频繁。",
    },
    "Saudi Arabia": {
      primaryIm: "WhatsApp",
      secondaryIm: "LinkedIn",
      social: ["WhatsApp", "LinkedIn", "Instagram"],
      portals: [PORTALS.modonSa, PORTALS.fidic, PORTALS.wb],
      workWeek: "周日–周四（避开周五/周六）",
      outreachLang: "英文 / 阿拉伯语",
      pitchTip: "沙特采购节奏重信任与资质（SABER/SASO/Aramco 规范），周日上午发 WhatsApp 问候+工厂视频最易破冰。",
    },
    "United Arab Emirates": {
      primaryIm: "WhatsApp",
      secondaryIm: "LinkedIn",
      social: ["LinkedIn", "WhatsApp", "Instagram"],
      portals: [PORTALS.dewaAe, PORTALS.fidic, PORTALS.wb],
      workWeek: "周一–周五（周五半天）",
      outreachLang: "英文",
      pitchTip: "迪拜/阿布扎比聚集大量中东+非洲转口总包商与贸易大户，LinkedIn 找采购经理 + WhatsApp 快速跟单。",
    },
    "Turkey (Türkiye)": {
      primaryIm: "WhatsApp",
      secondaryIm: "邮件 / LinkedIn",
      social: ["LinkedIn", "WhatsApp", "Instagram"],
      portals: [PORTALS.ebrd, PORTALS.europages, PORTALS.wb],
      workWeek: "周一–周五",
      outreachLang: "英文 / 土耳其语",
      pitchTip: "土耳其 EPC 总包商承接大量中东/非洲/中亚工程，重点盯世行/EBRD 土耳其中标承包商做二级配套。",
    },
    "Egypt": {
      primaryIm: "WhatsApp",
      secondaryIm: "LinkedIn",
      social: ["WhatsApp", "Facebook", "LinkedIn"],
      portals: [PORTALS.ebrd, PORTALS.afdb, PORTALS.wb],
      workWeek: "周日–周四",
      outreachLang: "英文 / 阿拉伯语",
      pitchTip: "埃及电力限电与水务基建刚需强，WA 沟通直接；注意外汇管制，坚持高比例前 T/T 或保兑信用证。",
    },
    "India": {
      primaryIm: "WhatsApp",
      secondaryIm: "邮件 / 电话",
      social: ["WhatsApp", "LinkedIn", "IndiaMART"],
      portals: [PORTALS.indiamart, PORTALS.adb, PORTALS.wb],
      workWeek: "周一–周六",
      outreachLang: "英文",
      pitchTip: "印度采购极重价格与技术规格对比，WhatsApp 回复快；建议提供清晰参数表与 BIS 合规说明。",
    },
    "Mexico": {
      primaryIm: "WhatsApp",
      secondaryIm: "邮件 / LinkedIn",
      social: ["WhatsApp", "LinkedIn", "Facebook"],
      portals: [PORTALS.mercadolibre, PORTALS.idb, PORTALS.wb],
      workWeek: "周一–周五",
      outreachLang: "西班牙语 / 英文",
      pitchTip: "墨西哥近岸建厂热潮（蒙特雷/蒂华纳工业园）需求旺；西语短句发 WhatsApp，提醒核对最新税号关税。",
    },
    "Brazil": {
      primaryIm: "WhatsApp",
      secondaryIm: "LinkedIn",
      social: ["WhatsApp", "Instagram", "LinkedIn"],
      portals: [PORTALS.mercadolibre, PORTALS.idb, PORTALS.wb],
      workWeek: "周一–周五",
      outreachLang: "葡萄牙语 / 英文",
      pitchTip: "巴西商业几乎全靠 WhatsApp，葡语开场回复率翻倍；注意清关与 NCM 税则提前核算。",
    },
    "Nigeria": {
      primaryIm: "WhatsApp",
      secondaryIm: "电话 / 邮件",
      social: ["WhatsApp", "Facebook", "LinkedIn"],
      portals: [PORTALS.afdb, PORTALS.wb, PORTALS.fidic],
      workWeek: "周一–周五",
      outreachLang: "英文",
      pitchTip: "尼日利亚发电/光伏/水务与建材需求旺盛，优先对接世行中标总包商，注意 SONCAP 认证与收汇安全。",
    },
    "South Africa": {
      primaryIm: "WhatsApp",
      secondaryIm: "邮件 / LinkedIn",
      social: ["LinkedIn", "WhatsApp", "Facebook"],
      portals: [PORTALS.afdb, PORTALS.wb, PORTALS.fidic],
      workWeek: "周一–周五",
      outreachLang: "英文",
      pitchTip: "南非限电与矿业机电备件需求持续，LinkedIn 找矿业/EPC 采购 + WhatsApp 跟进，避开 12 月中–1 月中夏休。",
    },
    "Germany": {
      primaryIm: "官网邮件 + LinkedIn",
      secondaryIm: "电话",
      social: ["LinkedIn", "XING"],
      portals: [PORTALS.wlwDe, PORTALS.tedEu, PORTALS.europages],
      workWeek: "周一–周五",
      outreachLang: "英文 / 德语",
      pitchTip: "德语区买家偏好专业官网邮件+DIN/CE 标准与图纸能力展示，不建议贸然发个人聊天软件。",
    },
    "United States": {
      primaryIm: "官网邮件 + LinkedIn",
      secondaryIm: "电话",
      social: ["LinkedIn", "Thomasnet"],
      portals: [PORTALS.thomasnet, PORTALS.fidic],
      workWeek: "周一–周五",
      outreachLang: "英文",
      pitchTip: "北美买家重视 UL/ASME/ANSI 标准与稳定交期，LinkedIn+精准冷邮件最有效；出运前务必核对 232/301 关税。",
    },
    "Japan": {
      primaryIm: "官网邮件",
      secondaryIm: "LINE（熟客）",
      social: ["LinkedIn", "LINE"],
      portals: [PORTALS.fidic],
      workWeek: "周一–周五",
      outreachLang: "日语 / 英文",
      pitchTip: "日本客户重品质一致性与 JIS 标准，首轮以正式邮件+详细质检/工厂介绍切入。",
    },
    "South Korea": {
      primaryIm: "KakaoTalk / 邮件",
      secondaryIm: "LinkedIn",
      social: ["KakaoTalk", "LinkedIn"],
      portals: [PORTALS.fidic, PORTALS.adb],
      workWeek: "周一–周五",
      outreachLang: "英文 / 韩语",
      pitchTip: "韩国大型 EPC 承包大量中东/东南亚项目，适合邮件切入海外项目部采购团队。",
    },
  };

  var REGION_DEFAULTS = {
    "中亚": {
      primaryIm: "Telegram",
      secondaryIm: "WhatsApp",
      social: ["Telegram 行业群", "Instagram", "Yandex"],
      portals: [PORTALS.gis2, PORTALS.yandex, PORTALS.ebrd, PORTALS.adb],
      workWeek: "周一–周五",
      outreachLang: "俄语 / 英文",
      pitchTip: "中亚及俄语区首选 Telegram + 俄语简短报价，重点关注冬季供热、水务、矿业与电网改造。",
    },
    "东南亚": {
      primaryIm: "WhatsApp（越南 Zalo / 泰国 LINE）",
      secondaryIm: "Facebook Messenger",
      social: ["Facebook", "WhatsApp", "LinkedIn"],
      portals: [PORTALS.adb, PORTALS.wb, PORTALS.fidic],
      workWeek: "周一–周五",
      outreachLang: "英文 / 当地语",
      pitchTip: "东南亚工厂扩产与基建活跃，善用 RCEP/东盟原产地证关税优势，即时通讯短消息破冰最快。",
    },
    "中东": {
      primaryIm: "WhatsApp",
      secondaryIm: "LinkedIn",
      social: ["WhatsApp", "LinkedIn", "Instagram"],
      portals: [PORTALS.modonSa, PORTALS.dewaAe, PORTALS.fidic, PORTALS.wb],
      workWeek: "周日–周四（避开周五/周六）",
      outreachLang: "英文 / 阿拉伯语",
      pitchTip: "中东买家重资质认证与现货能力，周日上班时段 WhatsApp 发实拍厂房与工程案例最有效。",
    },
    "中东/北非": {
      primaryIm: "WhatsApp",
      secondaryIm: "LinkedIn",
      social: ["WhatsApp", "Facebook", "LinkedIn"],
      portals: [PORTALS.ebrd, PORTALS.afdb, PORTALS.wb],
      workWeek: "周日–周四",
      outreachLang: "英文 / 法语 / 阿拉伯语",
      pitchTip: "北非多用法语/英语沟通，WhatsApp 最普遍，注意外汇与保兑信用证风控。",
    },
    "非洲": {
      primaryIm: "WhatsApp",
      secondaryIm: "电话 / 邮件",
      social: ["WhatsApp", "Facebook", "LinkedIn"],
      portals: [PORTALS.afdb, PORTALS.wb, PORTALS.fidic],
      workWeek: "周一–周五",
      outreachLang: "英文 / 法语（西非）",
      pitchTip: "非洲基建与电力/水务多由世行/非行资助，优先跟进刚中标总包商，用 WhatsApp 直接沟通交期与付款。",
    },
    "拉美": {
      primaryIm: "WhatsApp",
      secondaryIm: "邮件 / LinkedIn",
      social: ["WhatsApp", "LinkedIn", "Facebook", "Instagram"],
      portals: [PORTALS.mercadolibre, PORTALS.idb, PORTALS.wb],
      workWeek: "周一–周五",
      outreachLang: "西班牙语 / 葡萄牙语（巴西）",
      pitchTip: "拉美 WhatsApp 覆盖率极高，西语/葡语短句破冰效果远超纯英文长邮件。",
    },
    "南亚": {
      primaryIm: "WhatsApp",
      secondaryIm: "邮件",
      social: ["WhatsApp", "LinkedIn", "Facebook"],
      portals: [PORTALS.indiamart, PORTALS.adb, PORTALS.wb],
      workWeek: "周一–周六",
      outreachLang: "英文",
      pitchTip: "南亚电力/水务/基建项目密集，WhatsApp 发清晰参数与有竞争力报价梯度，注意信用证审单。",
    },
    "欧洲": {
      primaryIm: "官网邮件 + LinkedIn",
      secondaryIm: "WhatsApp（南欧/东欧）",
      social: ["LinkedIn", "Europages"],
      portals: [PORTALS.tedEu, PORTALS.europages, PORTALS.ebrd],
      workWeek: "周一–周五",
      outreachLang: "英文 / 当地语",
      pitchTip: "欧洲采购重视 CE/EN 标准、CBAM 碳数据与合规文档，邮件+LinkedIn 最专业。",
    },
    "欧亚": {
      primaryIm: "WhatsApp / Telegram",
      secondaryIm: "LinkedIn / 邮件",
      social: ["LinkedIn", "WhatsApp", "Telegram"],
      portals: [PORTALS.ebrd, PORTALS.europages, PORTALS.wb],
      workWeek: "周一–周五",
      outreachLang: "英文 / 俄语 / 土耳其语",
      pitchTip: "欧亚交界区（土耳其/格鲁吉亚等）大量工程商承接区域总包，EBRD 招采库与 WA 沟通效率高。",
    },
    "北美": {
      primaryIm: "官网邮件 + LinkedIn",
      secondaryIm: "电话",
      social: ["LinkedIn", "Thomasnet"],
      portals: [PORTALS.thomasnet, PORTALS.fidic],
      workWeek: "周一–周五",
      outreachLang: "英文",
      pitchTip: "北美重标准认证（UL/ANSI/ASME）与供应链稳定性，邮件+LinkedIn 精准触达采购负责人。",
    },
  };

  var GLOBAL_DEFAULT = {
    primaryIm: "WhatsApp / 邮件",
    secondaryIm: "LinkedIn",
    social: ["LinkedIn", "WhatsApp", "Facebook"],
    portals: [PORTALS.wb, PORTALS.ebrd, PORTALS.adb, PORTALS.fidic],
    workWeek: "周一–周五",
    outreachLang: "英文",
    pitchTip: "先核对目的国主流即时通讯工具与当地语种，结合世行/EBRD/ADB 在建项目做精准切入。",
  };

  function getCountryChannel(countryEn, regionCn) {
    var key = String(countryEn || "").trim();
    if (key && COUNTRY_PROFILES[key]) return COUNTRY_PROFILES[key];
    // Fuzzy alias match
    var low = key.toLowerCase();
    for (var k in COUNTRY_PROFILES) {
      if (Object.prototype.hasOwnProperty.call(COUNTRY_PROFILES, k)) {
        if (k.toLowerCase() === low || low.indexOf(k.toLowerCase()) >= 0) return COUNTRY_PROFILES[k];
      }
    }
    var reg = String(regionCn || "").trim();
    if (reg && REGION_DEFAULTS[reg]) return REGION_DEFAULTS[reg];
    return GLOBAL_DEFAULT;
  }

  function listAllPortals() {
    return Object.keys(PORTALS).map(function (k) {
      return { key: k, name: PORTALS[k].name, url: PORTALS[k].url };
    });
  }

  w.FG_CHANNELS = {
    PORTALS: PORTALS,
    COUNTRY_PROFILES: COUNTRY_PROFILES,
    REGION_DEFAULTS: REGION_DEFAULTS,
    getCountryChannel: getCountryChannel,
    listAllPortals: listAllPortals,
  };
})(window);
