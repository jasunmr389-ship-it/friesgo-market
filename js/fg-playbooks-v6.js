/* FriesGo Global V6.0 — Universal Multi-Product Precision Acquisition Playbook Engine
 * Generalized across ALL 9 FriesGo product lines (never hardcoded to 1-2 products):
 *   - 6-Layer Acquisition Matrix: Host Factories, Specifiers, Competitor SKU Hijack,
 *     Site-Construction Hashtags, Tender Reverse-Lookup, Physical-Grade Veto Gate
 *   - 3-Class Peer Filter (Direct Peer / Potential Partner / Suspect Peer)
 *   - Russia Re-export Red Guard & Belarus Local-Currency Compliance Amber Tag
 *   - Programmatic Domain + Phone-Last9 Deduplication
 *   - Chrome Webmail Compose Launcher (Replaces mailto:, Zero Telegram in Formal Emails)
 *   - Verified HBBV (1992) <-> Danfoss / IMI TA Exact Cross-Reference & EN 558-1 / Kv Table
 *   - Regional Incoterms (DAP vs CIF), Landed-Cost Viability Gate & Boss 6-KPI Analytics
 */
(function (global) {
  "use strict";

  var SENDER_CARD_KEY = "friesgo_sender_card_v6";

  var DEFAULT_SENDER_CARD = {
    name: "",
    title: "Export Engineering & Supply",
    company: "FriesGo Global Industrial Supply",
    whatsapp: "",
    email: "",
    telegram: "",
    webmailProvider: "copy_only",
    customWebmailUrl: "",
  };

  var SANCTION_RED_COUNTRIES = {
    russia: true,
    "russian federation": true,
    iran: true,
    syria: true,
    "north korea": true,
    dprk: true,
    afghanistan: true,
    venezuela: true,
  };

  var RU_REEXPORT_RE = /(?:@[\w.-]+\.ru\b|https?:\/\/[^\s/]+\.ru(?:\/|$|\s)|\b[a-z0-9-]+\.ru\b|\+7\s?\(?(?:495|499|812|9\d{2})\b)/i;

  var DAP_LANDLOCKED_COUNTRIES = {
    Kazakhstan: { term: "DAP（霍尔果斯/阿拉山口口岸汽运或中欧班列铁路直达）", reason: "中亚内陆市场，重点对比清关后到岸价与本地库存差价" },
    Uzbekistan: { term: "DAP 塔什干 / 汽运直达（中吉乌走廊）", reason: "内陆市场，买家最看重门到门总落地成本与免税单证" },
    "Kyrgyz Republic": { term: "DAP 比什凯克（吐尔尕特/伊尔克什坦口岸汽运）", reason: "陆运周期短，适合整车/拼箱高频补货" },
    Belarus: { term: "DAP 明斯克（中欧班列铁路 / 合规本币收款）", reason: "欧洲品牌退出后的高替代需求，签约前须核实合规本币收款与最终用途" },
    Mongolia: { term: "DAP 乌兰巴托（二连浩特口岸汽运/铁路直达）", reason: "季节性极强（4–9月施工旺季），需提前 45 天锁定发运" },
  };

  // Verified HBBV 2026 Manual Facts (Zero Fabrication — strictly from HBBV 2026 Russian Manual)
  var HBBV_CROSSREF = {
    factory: {
      nameCn: "河北平衡阀门股份有限公司 (HBBV)",
      nameEn: "Hebei Balance Valve Co., Ltd. (HBBV)",
      founded: 1992,
      years: 35,
      iso9001: "ISO 9001:2015 (No. 99225Q00464R0S, valid to 13.07.2028)",
      pressureLicense: "特种设备生产许可证 金属阀门 B 级 (TS2713120-2029, valid to 01.04.2029)",
      testRig: "清华大学设计大型流量/压差实验台（2000年起运行）+ 出厂 100% 水压测试",
      flanges: "默认 GB 法兰；按需定制俄标 ГОСТ 33259 与欧标 EN 1092-2；支持 OEM / 中性包装",
      projects: "北京奥运鸟巢/水立方、北京冬奥会、上海浦东/广州白云/深圳宝安机场、95%万达广场(204座)、15家省会热力公司、老挝万象亚欧峰会酒店",
      digitalTool: "FriesGo 3D 数字化阀门剖面与建筑水系统选型工具",
    },
    series: [
      {
        hbbv: "SPF45",
        typeCn: "法兰静态平衡阀",
        typeEn: "Flanged Static Balancing Valve",
        specs: "DN32–DN600（定制至 DN1400）· PN16/PN25 · 0–150°C · 球墨铸铁/铸钢",
        features: "0.1 圈数字开度指示、锁闭记忆功能、2 个测压嘴、暗杆、PTFE 密封",
        danfoss: ["MSV-F2", "MSV-F", "USV-F"],
        imita: ["STAF", "STAF-SG"],
        manualPage: "P.10–11",
        highlight: "DN32–DN150 结构长度 1:1 符合 EN 558-1 Series 1；大口径覆盖至 DN600/定制 DN1400，避开欧牌 12–20 周长交期",
      },
      {
        hbbv: "SPF15",
        aliases: ["SPF15-16", "SPF15T-16"],
        typeCn: "内螺纹 (Rp) 静态平衡阀",
        typeEn: "Threaded (Rp) Static Balancing Valve",
        specs: "DN15–DN40 · PN16 · ≤150°C · 不锈钢",
        features: "斜杆暗杆、2 个测压嘴，用于立管/支管/商用末端",
        danfoss: ["LENO MSV-B", "MSV-B", "MSV-BD", "MSV-S"],
        imita: ["STAD"],
        manualPage: "P.12",
        highlight: "商用冷水机-风机盘管（Chiller-FCU）支管与立管标配",
      },
      {
        hbbv: "ZTY47",
        typeCn: "自力式压差控制阀 (DPCV)",
        typeEn: "Self-Acting Differential Pressure Control Valve (DPCV)",
        specs: "DN20–DN700 · PN16/PN25 · 0–150°C · 精度 ±7.5% · 设定 5–80 / 10–200 kPa",
        features: "无需电源与控制线，H 型装回水管，灰铸铁/球铁/铸钢/不锈钢可选",
        danfoss: ["ASV-PV", "AVP", "AFP + VFG2", "AFP + VFG21", "AFP", "VFG2"],
        imita: ["STAP", "DA 516", "DAF 516"],
        manualPage: "P.13–14",
        highlight: "热力站 БТП/ИТП 与区域供冷 ETS 主干管王牌，DN250–DN700 大口径压差控制稀缺供应",
      },
      {
        hbbv: "ZTY(C)47",
        typeCn: "旁通自力式压差控制阀",
        typeEn: "Bypass Differential Pressure Relief Valve",
        specs: "DN32–DN400 · PN16/PN25 · 0–150°C · 设定 50–400 kPa · 球墨铸铁法兰",
        features: "常闭型，装于分/集水器旁通管，保护冷水机/锅炉最小流量防冻管",
        danfoss: ["AVPA", "AFPA", "AVDO"],
        imita: ["BPV", "Hydrolux"],
        manualPage: "P.15",
        highlight: "中东/东南亚大型冷水机房与中亚锅炉房必备保护阀",
      },
      {
        hbbv: "ZYD47",
        typeCn: "多功能自力式压差控制阀（带限流）",
        typeEn: "Multi-Function DPCV with Max Flow Limit",
        specs: "DN20–DN700 · PN16/PN25 · 0–150°C · 球墨铸铁/不锈钢",
        features: "带最大开度限制，同时适配热源变频变流量 + 末端变流量双工况",
        danfoss: ["AVPQ", "AFPQ"],
        imita: ["DAL 516"],
        manualPage: "P.16–17",
        highlight: "变频水泵与二级泵站热网改造首选",
      },
      {
        hbbv: "ZL-4M",
        aliases: ["ZL47F", "ZL47-25"],
        typeCn: "自力式恒流量控制阀",
        typeEn: "Self-Acting Constant Flow Control Valve",
        specs: "DN20–DN700 · PN16/PN25 · 0–150°C · 精度 ±5% · 工作压差 20–600 kPa",
        features: "钥匙锁定，自动消除管网多余资用压头，彻底解决近端过流/远端不热",
        danfoss: ["AVQ", "AFQ + VFG2", "AFQ"],
        imita: ["DAL 516", "TA-COMPACT-P"],
        manualPage: "P.18–19",
        highlight: "中亚集中供热 PN25 高压管网刚需爆品（регулятор расхода Ру25）",
      },
    ],
    en558LengthTable: [
      { dn: 32, hbbv: 180, danfoss: 180, imita: 180, dropIn: true, note: "1:1 原位替换 (EN 558-1 Series 1)" },
      { dn: 40, hbbv: 200, danfoss: 200, imita: 200, dropIn: true, note: "1:1 原位替换 (EN 558-1 Series 1)" },
      { dn: 50, hbbv: 230, danfoss: 230, imita: 230, dropIn: true, note: "1:1 原位替换 (EN 558-1 Series 1)" },
      { dn: 65, hbbv: 290, danfoss: 290, imita: 290, dropIn: true, note: "1:1 原位替换 (EN 558-1 Series 1)" },
      { dn: 80, hbbv: 310, danfoss: 310, imita: 310, dropIn: true, note: "1:1 原位替换 (EN 558-1 Series 1)" },
      { dn: 100, hbbv: 350, danfoss: 350, imita: 350, dropIn: true, note: "1:1 原位替换 (EN 558-1 Series 1)" },
      { dn: 125, hbbv: 400, danfoss: 400, imita: 400, dropIn: true, note: "1:1 原位替换 (EN 558-1 Series 1)" },
      { dn: 150, hbbv: 480, danfoss: 480, imita: 480, dropIn: true, note: "1:1 原位替换 (EN 558-1 Series 1)" },
      { dn: 200, hbbv: 495, danfoss: 600, imita: 600, dropIn: false, note: "⚠️ 紧凑型（短 105 mm）：旧管改造须提前核对安装空间，新建站更省空间" },
    ],
    kvFlowTable: [
      { dn: 20, ztyL: "90 / 100", kvRange: "0.07 – 5.4", zlL: "110", flowRange: "0.1 – 1.5" },
      { dn: 25, ztyL: "110 / 120", kvRange: "0.1 – 8.5", zlL: "125", flowRange: "0.2 – 2.0" },
      { dn: 32, ztyL: "180", kvRange: "0.3 – 13.2", zlL: "180", flowRange: "0.5 – 4.0" },
      { dn: 40, ztyL: "200", kvRange: "0.5 – 25.0", zlL: "200", flowRange: "1.0 – 6.0" },
      { dn: 50, ztyL: "230", kvRange: "0.7 – 39.0", zlL: "230", flowRange: "2.0 – 10.0" },
      { dn: 65, ztyL: "290", kvRange: "1.2 – 58.4", zlL: "290", flowRange: "3.0 – 15.0" },
      { dn: 80, ztyL: "310", kvRange: "1.8 – 80.4", zlL: "310", flowRange: "5.0 – 25.0" },
      { dn: 100, ztyL: "350", kvRange: "3.0 – 118", zlL: "350", flowRange: "10 – 35" },
      { dn: 125, ztyL: "400", kvRange: "5.0 – 214", zlL: "400", flowRange: "15 – 50" },
      { dn: 150, ztyL: "480", kvRange: "8.0 – 285", zlL: "480", flowRange: "20 – 80" },
      { dn: 200, ztyL: "495", kvRange: "10 – 603", zlL: "495", flowRange: "40 – 160" },
    ],
  };

  // Universal 9-Line Product Acquisition Playbooks
  var PRODUCT_PLAYBOOKS = {
    all: {
      key: "all",
      label: "🌐 全品类通用工业获客方向（下游买家 + 配套设备厂商）",
      shortLabel: "全品类通用",
      shortEn: "Industrial Equipment & Supply",
      logisticsMode: "weight",
      logisticsNote: "按产品密度自动区分重货（按吨/20GP）与泡货（按 CBM/40HQ）核算落地价",
      hostFactories: [
        "撬装/成套设备 OEM 厂（不自产配套件但整机必配交付，零竞争冲突）",
        "市政/工业 EPC 总包与施工安装商（按项目 BOQ 现采，无老品牌库存包袱）",
        "区域大型批发与工程配送商（具备清关进口资质，年采多批次）",
      ],
      specifiers: ["工程咨询/顾问与暖通工艺总工 (Chief Engineer)", "EPC 投标技术部 (Estimation / Tendering)", "现场调试与节能改造商 (TAB / Retrofit)"],
      competitorSkus: ["European OEM lead-time 12–20w", "EN / ISO / GOST / ASTM standard drop-in"],
      siteHashtags: ["#epcproject", "#industrialinstallation", "#mechanicalengineering", "#mepcontractor", "#строительство"],
      tenderPortals: ["World Bank Contract Awards", "EBRD / ADB Tenders", "goszakup.gov.kz", "etender.uzex.uz", "icetrade.by", "tender.gov.mn"],
      physicalGate: {
        acceptRe: /\b(?:dn\s?\d{2,4}|pn\s?(?:16|25|40)|iso\s?9001|en\s?1092|gost|гост|epc|boq|rfq|tender|wholesale|container|40hq|20gp|fcl|oem|substation|chiller|boiler|pipeline|hdpe|xps|transformer|switchgear|slurry|crusher)\b|工程|项目|招标|成套|总包|法兰|承压|整柜|批发/i,
        rejectRe: /\b(?:garden\s+hose|kitchen\s+faucet|bathroom\s+sink|shower\s+head|home\s+diy|amazon|aliexpress|single\s+piece|for\s+my\s+house|toilet|bathtub)\b|家装|卫浴|水龙头|花洒|家用小件|零售单件/i,
        brandLitmus: "查看官网/案例是否出现工程级国际品牌、技术图纸、承压/荷载标准或大宗集装箱交付案例",
        visualCheck: "照片应为施工现场、工厂成套车间、重型设备或仓库托盘，而非零售货架/家装展厅",
      },
      peerRules: {
        directPeerRe: /\b(?:export(?:er)?\s+from\s+china|chinese\s+manufacturer|we\s+are\s+a\s+factory\s+in\s+china|factory\s+direct\s+sales|alibaba\s+gold\s+supplier)\b|同行工厂|纯外贸同行|我们也是厂家/i,
        partnerRe: /\b(?:contractor|epc|installer|skid\s+builder|oem\s+assembler|system\s+integrator|distributor|importer|wholesaler|engineering\s+company)\b|成套厂|安装商|工程公司|进口商|区域总代/i,
        suspectRe: /\b(?:trading\s+company|agent|broker|sourcing\s+office|procurement\s+service)\b|贸易中介|代采/i,
      },
      engineeringHook: "提供清晰规格对照 + 24小时项目清单一对一选型核对，绝不首轮盲目报价",
      factoryFactsNote: "请在【个人名片与工厂档案】填入当前推广品类的实证认证、交期与案例，严禁编造未经核实的工厂参数。",
      outreachAngles: {
        track1: {
          title: "轨道一 · 直连采购 / 老板（WhatsApp 短消息：30秒打招呼不推销）",
          focus: "直接针对目标公司主营项目或成套设备切入，强调短交期与 BOM 降本，不附大文件、不首轮报价",
        },
        track2: {
          title: "轨道二 · 零推销技术痛点提问（两步法：先问痛点再给对照表）",
          focus: "向总工/技术负责人请教一个真实工程痛点（交期/标准接口/大口径缺货），对方回复后再发选型对照表",
        },
        track3: {
          title: "轨道三 · 一句话 Yes/No 极简快筛（专攻冷淡/高管账号）",
          focus: "单句确认是否仍承接目标品类项目或需要替代方案，降低回复门槛",
        },
      },
    },

    valve_balance: {
      key: "valve_balance",
      label: "⚖️ 重型水力平衡阀 & 压差/恒流阀（HBBV 35年标杆打法）",
      shortLabel: "平衡阀·HBBV",
      shortEn: "HBBV Balancing Valves",
      logisticsMode: "weight",
      logisticsNote: "铸铁/球铁重型法兰阀门属重货（按吨/木箱包装核算海运或中欧班列/霍尔果斯汽运 DAP）",
      hostFactories: [
        "重点配套厂商：工业板式换热器厂 (ПТО) & 工业泵站成套厂（自产主设备但不造平衡阀，零竞争冲突）",
        "T0 组装厂：БТП / ИТП 撬装热力站厂 & 兆瓦级撬装锅炉房厂 (БМК)（每台撬块必配整套法兰平衡阀）",
        "T0 区域供冷：中东 ETS 能源转换站 / 冷冻水管网 MEP 总包（主干管 DN200–700 + 冷水机旁通保护）",
      ],
      specifiers: [
        "T1 水力平衡调试与节能改造商 (TAB / Hydronic Balancing) — 专治 Delta-T 异常",
        "暖通工程咨询/顾问与总工 (Главный инженер / MEP Designer) — 认可 EN 558-1 原位替换与 3D 选型工具",
        "商用冷水机-风机盘管 (Чиллер-Фанкойл) 工程商 & 中国出海 EPC",
      ],
      competitorSkus: [
        '"MSV-F2" site:.kz / .uz / .by / .ae',
        '"STAF-SG" "DN100" OR "DN150"',
        '"AFP" "VFG2" OR "ASV-PV" "PN16"',
        '"регулятор расхода" "Ру25" (直抓 ZL47-25 高压大户)',
        '"DA 516" OR "DAL 516" OR "STAP" "DN80"',
      ],
      siteHashtags: [
        "#монтажитп", "#бтпастана", "#котельнаяалматы", "#отоплениеташкент",
        "#чиллерфанкойл", "#districtcooling", "#tabhvac", "#hydronicbalancing",
      ],
      tenderPortals: [
        "goszakup.gov.kz (哈萨克斯坦中标72h总包)",
        "etender.uzex.uz (乌兹别克斯坦招标)",
        "icetrade.by (白俄罗斯热网/锅炉招标)",
        "tender.gov.mn (蒙古供热季节招标)",
        "EBRD / ADB District Heating Contract Awards",
      ],
      physicalGate: {
        acceptRe: /\b(?:dn\s?(?:3[2-9]|[4-9]\d|[1-9]\d{2,3})|ду\s?(?:3[2-9]|[4-9]\d|[1-9]\d{2,3})|pn\s?(?:16|25)|ру\s?(?:16|25)|flang(?:ed|e)|фланцев|итп|цтп|бтп|бмк|пто|тепловые\s+сети|district\s+(?:heating|cooling)|ets\s+room|chiller\s+plant|tab\s+hvac|hydronic|msv-f2|staf|stap|afp|vfg2|afq|dpcv|平衡阀|压差阀|热力站|换热站|冷冻站)\b/i,
        rejectRe: /\b(?:сантехника|для\s+дома\s+и\s+дачи|радиаторы|valtec|stout|itap|ppr|pex|brass\s+ball\s+valve|garden\s+hose|faucet|shower|kitchen\s+tap|1\/2"|3\/4")\b|民用五金|地暖|壁挂炉|卫浴水暖|塑料管件/i,
        brandLitmus: "✅ 出现 Danfoss MSV-F2/AFP/AFQ、IMI TA STAF/STAP/DA 516、Broen、ARI、Alfa Laval/Ридан/Sondex；❌ 只卖 Valtec/Stout/Itap 民用黄铜丝扣",
        visualCheck: "看图秒判：✅ 焊接黑铁无缝钢管、法兰螺栓、保温铝皮、离心泵、板式换热器撬块；❌ 白色塑料管、家装壁挂炉、满墙小黄铜丝扣件",
      },
      peerRules: {
        directPeerRe: /\b(?:balancing\s+valve\s+manufacturer|valve\s+factory\s+in\s+china|control\s+valve\s+oem\s+china|produced\s+in\s+china\s+valve)\b|平衡阀生产厂家|阀门制造同行/i,
        partnerRe: /\b(?:итп|бтп|бмк|пто|теплообменник|котельн|chiller|district\s+cooling|ets|tab\s+commissioning|mep\s+contractor|hvac\s+engineering|hydronic)\b|换热器厂|撬装锅炉|热力站组装|调试商|暖通总包/i,
        suspectRe: /\b(?:сантех|арматур|valve\s+trading|plumbing\s+shop|sanitary)\b|纯阀门贸易|水暖五金店/i,
      },
      engineeringHook: "EN 558-1 DN32–DN150 1:1 结构长度对照（DN200=495mm 主动坦诚提示）+ 清华设计实验台 100% 实测 + FriesGo 3D 剖面选型工具 + GB/ГОСТ 33259/EN 1092-2 法兰定制",
      factoryFactsNote: "已内置 HBBV 2026 手册 100% 核实数据（1992 年建厂 / ISO 9001:2015 / TS2713120-2029 / DN32–DN700 6 大主力系列对照表）。",
      outreachAngles: {
        track1: {
          title: "轨道一 · 直连成套厂/总包采购（主打 BOM 降本 + DN200–700 大口径现货/短交期）",
          focus: "切入 БТП/ИТП/ПТО/ETS 撬块必配平衡阀与压差阀，强调 35 年源头厂直供 + ГОСТ 33259 / EN 1092-2 法兰",
        },
        track2: {
          title: "轨道二 · 零推销技术问询（向总工请教 Danfoss/IMI TA 交期与 DN200+ 替代痛点）",
          focus: "只问一个工程问题（如 DN150–400 交期或压差波动），对方回复后发 1:1 EN 558-1 替换对照表 + 3D 剖面链接",
        },
        track3: {
          title: "轨道三 · 一句话 Yes/No 快筛（热网/冷站中标方 72h 极速跟进）",
          focus: "单句核实即将施工的供热/供冷标段是否需要 DN32–700 平衡阀与压差阀 24h 选型核价",
        },
      },
    },

    valve_pump: {
      key: "valve_pump",
      label: "🔧 工业通用阀门 / 水泵 / HDPE 管件",
      shortLabel: "泵阀管件",
      shortEn: "Industrial Valves, Pumps & HDPE Pipes",
      logisticsMode: "weight",
      logisticsNote: "通用闸/蝶/球阀、离心泵、渣浆泵属重货（20GP 限重核算）；大口径 HDPE/球铁管需兼顾体积与套管装柜优化",
      hostFactories: [
        "成套水处理 / 反渗透 / 污水一体化设备厂 (WTP / WWTP Skid OEM)",
        "消防泵组 / 变频供水成套厂 & 农业滴灌/泵站集成商",
        "市政供排水总包 & 工业石化/电厂维保总包 (MRO EPC)",
      ],
      specifiers: ["水务局/市政给排水工程顾问", "EPC 管道与机电采购部 (Piping / Mechanical)", "泵站/管网运维经理"],
      competitorSkus: [
        '"AVK" "gate valve" "DN200" OR "DN300"',
        '"KSB" OR "Grundfos" "pump" "tender" OR "BOQ"',
        '"HDPE pipe" "PE100" "PN16" "SDR11" "DN200"',
        '"butterfly valve" "PN16" "ductile iron" "EN 593"',
      ],
      siteHashtags: ["#hdpepipe", "#watertreatment", "#industrialvalve", "#pumpingstation", "#pipelineconstruction", "#водоканал"],
      tenderPortals: ["World Bank Water & Sanitation Awards", "ADB Municipal Water Tenders", "goszakup.gov.kz", "etender.uzex.uz", "tenderned / regional water utilities"],
      physicalGate: {
        acceptRe: /\b(?:dn\s?\d{2,4}|pn\s?(?:10|16|25|40)|pe100|sdr11|sdr17|hdpe|ductile\s+iron|en\s?593|api\s?600|gate\s+valve|butterfly\s+valve|check\s+valve|centrifugal\s+pump|submersible\s+pump|slurry\s+pump|water\s+treatment|wwtp|pump\s+station)\b|球墨铸铁|闸阀|蝶阀|PE100|水厂|污水厂|泵站/i,
        rejectRe: /\b(?:garden\s+hose|aquarium\s+pump|pool\s+pump|kitchen\s+faucet|home\s+pvc|shower|toilet)\b|鱼缸泵|泳池泵|浇花水管|家用水龙头/i,
        brandLitmus: "✅ 出现 AVK、Hawle、KSB、Grundfos、Wilo、Georg Fischer、PE100 SDR11；❌ 仅售家用 PVC 排水管或农贸散装小水泵",
        visualCheck: "照片应为沟槽铺管、焊机对接 PE100、泵房成套管道、大口径铸铁法兰阀，而非五金零售架",
      },
      peerRules: {
        directPeerRe: /\b(?:valve\s+factory|pump\s+manufacturer\s+china|pipe\s+extrusion\s+factory\s+china)\b|阀门生产厂|水泵源头厂|管材挤压厂/i,
        partnerRe: /\b(?:water\s+utility|mep\s+contractor|irrigation\s+epc|wtp|wwtp|fire\s+fighting\s+contractor|piping\s+contractor|distributor)\b|水务工程|消防安装|管网总包|水处理成套/i,
        suspectRe: /\b(?:hardware\s+store|plumbing\s+retail|sanitary\s+ware)\b|五金零售|卫浴店/i,
      },
      engineeringHook: "支持按管道介质/压力等级/法兰标准（EN/ANSI/ГОСТ）24 小时核对全套泵+阀+管件打包清关清单",
      factoryFactsNote: "请在【个人名片与工厂档案】补充当前合作泵阀/PE100 工厂的 WRAS/NSF/CE/API 实证编号，严禁编造。",
      outreachAngles: {
        track1: { title: "轨道一 · 直连水务/管网工程采购（打包供货 + 稳定交期）", focus: "切入市政供排水/泵站 BOQ 的阀+泵+管件一站式配齐，降低多供应商催货与接口不匹配风险" },
        track2: { title: "轨道二 · 零推销工况核对提问（先问介质/压力/法兰标准）", focus: "向工程师确认介质、工作压力与连接标准，避免盲发报价表，回复后给精确选型" },
        track3: { title: "轨道三 · 一句话快筛（中标供水/污水标段跟进）", focus: "单句核实项目是否进入管道阀门/泵组采购窗口，是否需要 24h 备选核价" },
      },
    },

    xps_board: {
      key: "xps_board",
      label: "🧱 XPS 挤塑板 / 工业绝热保温板（泡货 CBM 模型）",
      shortLabel: "保温板·XPS",
      shortEn: "XPS Thermal Insulation Boards",
      logisticsMode: "cbm",
      logisticsNote: "⚠️ 典型泡货（按体积 CBM 计费）：必须优先算满 40HQ (约 68 CBM) 落地总价，且与本地竞品（如 Penoplex/TechnoNICOL）做落地价 vs 利润率红线校验！",
      hostFactories: [
        "T0 冷库/洁净室工程总包 & 制冷成套商（高密度抗压 XPS/PIR 刚需，单项目即整柜）",
        "T0 预制装配式建筑 / 钢结构彩钢夹芯板厂 & 屋面防水保温总包",
        "T0 建材大型进口批发连锁（具备 40HQ 整柜清关与本地仓储分销能力）",
      ],
      specifiers: ["建筑节能与暖通工程咨询顾问（要求导热系数 λ / 抗压强度 kPa / 防火等级 B1/E 报告）", "大型商业/物流园屋面总包技术部"],
      competitorSkus: [
        '"Penoplex" OR "Пеноплэкс" "50mm" OR "100mm" site:.kz / .uz / .mn',
        '"TechnoNICOL" "XPS" "Carbon" OR "Prof"',
        '"Styrofoam" OR "extruded polystyrene" "300 kPa" "cold room"',
        '"XPS insulation board" "40HQ" OR "wholesale" site:.ae / .sa / .vn',
      ],
      siteHashtags: ["#xpsinsulation", "#coldstorageconstruction", "#утеплениефасада", "#теплоизоляция", "#пеноплэкс", "#roofingcontractor"],
      tenderPortals: ["Regional Cold Chain & Agro-Logistics Projects", "goszakup.gov.kz (学校/医院建筑节能改造)", "tender.gov.mn (高寒建筑保温标段)", "Gulf Warehouse / Cold-Room MEP Tenders"],
      physicalGate: {
        acceptRe: /\b(?:xps|extruded\s+polystyrene|pir|pur|rockwool|cold\s+(?:room|storage)|thermal\s+insulation|300\s?kpa|500\s?kpa|40hq|container|roof\s+insulation|underfloor|утеплител|пеноплэкс|экструдированный|теплоизоляц|холодильн)\b|挤塑板|冷库保温|屋面保温|地暖高抗压|整柜/i,
        rejectRe: /\b(?:craft\s+foam|cosplay|aquarium|diy\s+model|single\s+sheet|small\s+parcel|home\s+wall\s+sticker)\b|手工泡沫|模型板|零售几张|墙贴/i,
        brandLitmus: "✅ 出现 Penoplex/Пеноплэкс、TechnoNICOL、Dow Styrofoam、Kingspan、300–500 kPa 高抗压冷库板；❌ 普通家庭零散装潢建材零售店",
        visualCheck: "照片应为大型屋面满铺、冷库地坪/围护施工、成垛托盘货场或卡车整车卸货",
      },
      peerRules: {
        directPeerRe: /\b(?:xps\s+production\s+line|extrusion\s+factory|insulation\s+manufacturer\s+in\s+china|foam\s+board\s+factory)\b|挤塑板生产厂家|保温材料制造同行/i,
        partnerRe: /\b(?:cold\s+storage|refrigeration\s+contractor|roofing\s+contractor|facade\s+contractor|building\s+materials\s+importer|wholesale\s+depot|construction\s+company)\b|冷库总包|屋面施工|外墙保温总包|建材进口批发/i,
        suspectRe: /\b(?:small\s+hardware|retail\s+shop|interior\s+decoration\s+studio)\b|家装门店|零散建材店/i,
      },
      engineeringHook: "先核算 40HQ 装柜优化方案（厚度配比降单方运费）+ 实测抗压强度/导热系数/防火等级 + 落地价对比本地品牌毛利空间",
      factoryFactsNote: "请在【报价计算器】切换到「泡货 CBM 整柜模式」核验：(落地价 × (1 + 经销商毛利%)) ≤ 本地竞品价，通过后再启动规模化开发！",
      outreachAngles: {
        track1: { title: "轨道一 · 直连冷库/屋面总包 & 建材进口商（40HQ 落地价差 + 高抗压定制）", focus: "直击冷库 300–500kPa 抗压或屋面大宗采购，按 40HQ 装柜利用率优化单方落地成本" },
        track2: { title: "轨道二 · 零推销规格核对（先问厚度/抗压 kPa/防火等级与本地对标品牌）", focus: "先确认项目所需厚度、抗压等级及目标港/口岸，再给出精确装柜方量与落地对比" },
        track3: { title: "轨道三 · 一句话快筛（旺季备货与高寒区施工窗口）", focus: "单句核实本季屋面/冷库项目是否需要 40HQ 整柜 XPS/保温板备选方案" },
      },
    },

    steel_fastener: {
      key: "steel_fastener",
      label: "🏗️ 钢结构 / 紧固件 / 工程建材",
      shortLabel: "钢构紧固件",
      shortEn: "Steel Structures & Fasteners",
      logisticsMode: "weight",
      logisticsNote: "高强螺栓/钢构构件属典型重货（严格控重 20GP ≤ 26–28 吨），需核对防锈等级（热镀锌 HDG / 达克罗）与质保书 MTC EN 10204 3.1",
      hostFactories: [
        "T0 钢结构厂房/物流园/矿山选厂总包（PEB / Structural Steel Fabricator）",
        "T0 光伏支架厂 / 电力铁塔厂 / 桥梁钢构制造厂（高强螺栓 8.8/10.9/A325/A490 稳定刚需）",
        "T1 工业紧固件大宗进口批发商（按吨采购，重视 EN 14399 / ASTM A325 / DIN 933 认证）",
      ],
      specifiers: ["钢结构深化咨询工程师 (Tekla / Structural Engineer)", "EPC 采购部（严审 3.1 材质报告与抗滑移/扭矩试验）"],
      competitorSkus: [
        '"ASTM A325" OR "ASTM A490" "heavy hex" "HDG"',
        '"EN 14399" "HV" OR "HR" "10.9" "structural bolt"',
        '"PEB steel warehouse" "contractor" site:.sa / .ae / .kz / .mx',
        '"DIN 933" "8.8" "wholesale" OR "importer"',
      ],
      siteHashtags: ["#steelstructure", "#pebbuilding", "#structuralsteel", "#fasteners", "#металлоконструкции", "#boltandnut"],
      tenderPortals: ["Industrial Park / Logistics Hub EPC Tenders", "World Bank Bridges & Civil Works", "goszakup.gov.kz", "Saudi/UAE NEOM & Industrial City Subcontractors"],
      physicalGate: {
        acceptRe: /\b(?:astm\s?a325|a490|en\s?14399|din\s?93[13]|din\s?6914|grade\s?8\.8|10\.9|hdg|hot\s+dip\s+galvanized|peb|steel\s+structure|anchor\s+bolt|stud\s+bolt|mtc\s?3\.1|металлоконструкц|высокопрочн)\b|钢结构|高强螺栓|热镀锌|地脚螺栓|厂房总包/i,
        rejectRe: /\b(?:furniture\s+screw|wood\s+screw|diy\s+kit|small\s+box\s+50\s+pcs|home\s+repair)\b|家具螺丝|木工螺丝|家用小盒/i,
        brandLitmus: "✅ 提及 ASTM A325/A490、EN 14399、ISO 898-1、Hilti/Würth 工程级、PEB 钢构加工车间；❌ 家装五金零售柜台",
        visualCheck: "照片应为 H 型钢焊接车间、行车吊装钢构厂房、托盘装铁桶/木箱螺栓，而非零售五金墙",
      },
      peerRules: {
        directPeerRe: /\b(?:fastener\s+factory\s+china|bolt\s+manufacturer\s+yongnian|steel\s+mill\s+china)\b|紧固件厂家|永年标准件厂|钢构同行/i,
        partnerRe: /\b(?:steel\s+fabricator|peb\s+contractor|tower\s+manufacturer|solar\s+mounting|bridge\s+contractor|industrial\s+fastener\s+importer)\b|钢构加工厂|铁塔厂|光伏支架厂|工程总包/i,
        suspectRe: /\b(?:hardware\s+retail|tool\s+shop)\b|零售五金店/i,
      },
      engineeringHook: "提供 EN 10204 3.1 材质证明 + 扭矩/拉力/镀锌层厚度第三方检验证书 + 20GP 满载吨位装箱方案",
      factoryFactsNote: "请在【个人名片与工厂档案】填写合作品牌/工厂的 ISO/CE/EN 14399 证书号与起订吨位，严禁虚构。",
      outreachAngles: {
        track1: { title: "轨道一 · 直连钢构厂/光伏支架厂采购（按吨集采 + 3.1 质保书齐备）", focus: "直击钢结构项目高强螺栓/地脚螺栓批次交期与镀锌防锈验收痛点" },
        track2: { title: "轨道二 · 零推销技术确认（先问标准体系 DIN/ASTM/EN 及镀锌要求）", focus: "先确认标准与防腐工艺，避免错报普通碳钢价，回复后出精确吨价与装箱方案" },
        track3: { title: "轨道三 · 一句话快筛（在建厂房/桥梁项目清单一键核价）", focus: "单句核实近期钢构项目是否需要高强螺栓/预埋件 24h 核价备份" },
      },
    },

    cable_power: {
      key: "cable_power",
      label: "⚡ 电力电缆 / 变压器 / 开关柜 / 光储配电",
      shortLabel: "电力电缆光储",
      shortEn: "Power Cables & Electrical Equipment",
      logisticsMode: "weight",
      logisticsNote: "铜/铝铠装电缆盘与油浸/干式变压器属超重或超高件（需核算木盘尺寸、20GP 限重或 40OT/FR 框架柜）",
      hostFactories: [
        "T0 变电站 / 光伏电站 / 储能系统 EPC 总包（光伏电缆 PV1-F、中压 XLPE、箱变刚需）",
        "T0 电气成套开关柜厂 (Switchgear Panel Builder) & 柴油发电机组厂",
        "T1 电力局入网资质分包商 & 区域电气工程批发商",
      ],
      specifiers: ["电力工程咨询/电网并网顾问（严审 IEC 60502 / IEC 60076 / KEMA / TUV / UL 报告）", "新能源 EPC 电气总工"],
      competitorSkus: [
        '"IEC 60502" "XLPE" "SWA" "11kV" OR "33kV" "tender"',
        '"oil immersed transformer" "1000kVA" OR "2500kVA" "IEC 60076"',
        '"solar cable" "H1Z2Z2-K" "TUV" "EPC"',
        '"RMU switchgear" "11kV" OR "24kV" "substation"',
      ],
      siteHashtags: ["#substation", "#solarepc", "#powercable", "#switchgear", "#electricalcontractor", "#электромонтаж"],
      tenderPortals: ["World Bank Energy & Grid Projects", "ADB Solar/Transmission Tenders", "SEC / DEWA / KAHRAMAA Approved Vendors", "goszakup.gov.kz (电网改造)"],
      physicalGate: {
        acceptRe: /\b(?:xlpe|swa|iec\s?60502|iec\s?60076|h1z2z2-k|pv1-f|11kv|20kv|33kv|kva|mva|substation|switchgear|rmu|transformer|bess|solar\s+epc|armoured\s+cable|трансформатор|подстанц|кабель\s+вбшв)\b|中压电缆|铠装电缆|变电站|箱变|开关柜|光伏电站/i,
        rejectRe: /\b(?:usb\s+cable|phone\s+charger|extension\s+cord|home\s+lamp|led\s+bulb|house\s+wiring\s+roll)\b|数据线|插线板|家用灯泡|家装零散电线/i,
        brandLitmus: "✅ 出现 ABB、Schneider、Siemens、Nexans、Prysmian、IEC 60502/60076、中压/光伏项目案例；❌ 民用灯具插座零售商",
        visualCheck: "照片应为大型电缆盘吊装、变电站母排/变压器安装、光伏阵列或成套配电柜车间",
      },
      peerRules: {
        directPeerRe: /\b(?:cable\s+factory\s+china|transformer\s+manufacturer\s+china|switchgear\s+factory\s+china)\b|电缆厂同行|变压器厂家/i,
        partnerRe: /\b(?:solar\s+epc|electrical\s+contractor|panel\s+builder|grid\s+contractor|power\s+utility\s+supplier|substation\s+epc)\b|电力总包|成套开关柜厂|光伏总包/i,
        suspectRe: /\b(?:lighting\s+shop|electrical\s+retail)\b|灯具五金店/i,
      },
      engineeringHook: "核对 IEC/TUV/KEMA 型式试验报告 + 铜/铝导体截面积与电压等级 + 盘长/运输限重方案，规避并网验收退货风险",
      factoryFactsNote: "请在【个人名片与工厂档案】登记真实可用的 IEC/TUV/CE/型式试验报告范围，切勿无证承诺入网资质。",
      outreachAngles: {
        track1: { title: "轨道一 · 直连新能源/电网 EPC 采购（长交期替代 + 严格按 IEC 核算）", focus: "切入欧牌变压器/中压电缆交期 6–12 个月的痛点，主打合规试验报告与稳健排产" },
        track2: { title: "轨道二 · 零推销技术核对（先问电压等级/导体材质/当地电网标准）", focus: "先与电气总工核对电压等级、短路阻抗或铠装标准，回复后再出技术偏离表" },
        track3: { title: "轨道三 · 一句话快筛（新批电网/光伏标段窗口）", focus: "单句核实近期变电站/光储项目是否需要中压电缆/箱变备选技术报价" },
      },
    },

    machinery: {
      key: "machinery",
      label: "🚜 工程机械 / 通用工业设备及备件",
      shortLabel: "工程机械备件",
      shortEn: "Heavy Machinery & OEM Spare Parts",
      logisticsMode: "weight",
      logisticsNote: "整机常用 40FR/40HQ 拆装或滚装 Ro-Ro；耐磨件/液压备件属重货，可空运急件 + 海运补库组合",
      hostFactories: [
        "T0 工程机械租赁车队与路桥土方施工总包（Fleet Owners & Civil Contractors — 停机损失高，备件复购强）",
        "T0 混凝土搅拌站 / 破碎站 / 港口码头运维公司",
        "T1 区域工程机械维修中心与配件总经销（熟知原厂件号，追求高性价比 OEM 替代）",
      ],
      specifiers: ["车队机务总监 / 设备运维经理 (Fleet Maintenance Manager)", "施工总包设备采购部"],
      competitorSkus: [
        '"excavator" "hydraulic pump" OR "undercarriage" "OEM"',
        '"batching plant" OR "asphalt plant" "contractor"',
        '"forklift" OR "wheel loader" "rental fleet"',
        '"spare parts" "CAT" OR "Komatsu" OR "Volvo" "distributor"',
      ],
      siteHashtags: ["#heavyequipment", "#earthmoving", "#excavatorrepair", "#fleetmaintenance", "#спецтехника", "#roadconstruction"],
      tenderPortals: ["World Bank Roads & Bridges Awards", "Regional Ministry of Transport / Public Works", "Port Authority Equipment Tenders"],
      physicalGate: {
        acceptRe: /\b(?:excavator|wheel\s+loader|bulldozer|crane|forklift|batching\s+plant|hydraulic\s+pump|undercarriage|track\s+link|fleet\s+maintenance|civil\s+works|road\s+contractor|спецтехник|экскаватор|погрузчик)\b|挖机|装载机|搅拌站|底盘件|液压泵|机务车队|路桥施工/i,
        rejectRe: /\b(?:rc\s+excavator|toy\s+truck|scale\s+model|mini\s+home\s+drill|lawn\s+mower)\b|遥控玩具|模型|家用电钻|割草机/i,
        brandLitmus: "✅ 车队含 CAT、Komatsu、Volvo、Hitachi、SANY、XCMG 或自有大型维修车间与原厂件号表；❌ 玩具模型或家用电动工具",
        visualCheck: "照片应为工地大型设备作业、维修厂拆装液压/底盘件或整排租赁车队",
      },
      peerRules: {
        directPeerRe: /\b(?:machinery\s+factory\s+china|parts\s+manufacturer\s+china|export\s+used\s+excavator\s+china)\b|机械生产厂|中国二手挖机同行/i,
        partnerRe: /\b(?:equipment\s+rental|civil\s+contractor|fleet\s+owner|repair\s+workshop|parts\s+importer|port\s+operator)\b|租赁车队|土方总包|维修中心|配件进口商/i,
        suspectRe: /\b(?:used\s+car\s+dealer|auto\s+broker)\b|二手车中介/i,
      },
      engineeringHook: "支持按原厂件号 (Part Number) 1:1 精确核对材质硬度/安装尺寸 + 急件空运/常规海运双轨交付方案",
      factoryFactsNote: "所有替代件必须标明兼容件号与质保周期，严禁冒充原厂正品（严格合规标注 OEM Replacement）。",
      outreachAngles: {
        track1: { title: "轨道一 · 直连车队机务/配件进口商（按件号直查 + 急件快发）", focus: "直击车队停机损失与原厂件高价长交期，提供件号对照与耐磨实测寿命" },
        track2: { title: "轨道二 · 零推销故障痛点问询（先问主力机型与最高频易损件）", focus: "先了解车队主力机型和停机痛点，回复后再给对应清单对照" },
        track3: { title: "轨道三 · 一句话快筛（新中标路桥/矿建标段设备窗口）", focus: "单句核实新标段是否需要配套设备/高耐磨备件 24h 备选核价" },
      },
    },

    mining: {
      key: "mining",
      label: "⛏️ 矿山机械 / 选矿 / 油气石化装备与耐磨件",
      shortLabel: "矿山油气",
      shortEn: "Mining & Slurry Equipment",
      logisticsMode: "weight",
      logisticsNote: "破碎机衬板、渣浆泵、矿用筛网、油气高压阀属超高密度重货（严格控重 20GP + 熏蒸钢木箱防潮包装）",
      hostFactories: [
        "T0 矿业运营公司 / 选矿厂 / 冶炼厂运维部（Mine Operator & Processing Plant — 消耗件复购极稳）",
        "T0 矿建 EPCM 工程公司 & 油气田技术服务商（Oilfield Service / EPCM）",
        "T1 矿区本地备件保税仓/技术服务代理（已有矿山入网账号，急需稳定源头替补）",
      ],
      specifiers: ["选矿总工 / 矿山机务经理 (Plant Metallurgist / Maintenance Supt)", "油气管道工程师（严审 API / NACE / ATEX 规范）"],
      competitorSkus: [
        '"Warman" "slurry pump" "liner" OR "impeller"',
        '"Metso" OR "Sandvik" "cone crusher" "mantle" OR "concave"',
        '"API 6D" OR "API 600" "gate valve" "oilfield"',
        '"mining contractor" OR "gold mine" "processing plant" site:.pe / .cl / .za / .kz / .mn',
      ],
      siteHashtags: ["#miningengineering", "#mineralprocessing", "#slurrypump", "#crushingplant", "#oilfieldservices", "#горнодобывающая"],
      tenderPortals: ["Mining EPCM Awards (Peru/Chile/South Africa/Kazakhstan/Mongolia)", "National Oil & Gas Vendor Portals", "IFC / EBRD Extractive Projects"],
      physicalGate: {
        acceptRe: /\b(?:slurry\s+pump|cone\s+crusher|jaw\s+crusher|ball\s+mill|flotation|hydrocyclone|wear\s+liner|mn18|cr27|api\s?6d|api\s?600|nace|mining\s+plant|refinery|petrochemical|гок|дробилк|шламов|рудник)\b|选矿厂|渣浆泵|破碎机衬板|球磨机|高铬|高锰|油气田|炼厂/i,
        rejectRe: /\b(?:crypto\s+mining|bitcoin\s+miner|asic\s+miner|gold\s+detector\s+toy|gemstone\s+jewelry)\b|比特币矿机|加密货币|首饰|手持探测玩具/i,
        brandLitmus: "✅ 出现 Warman、Metso、Sandvik、Weir、FLSmidth、API 6D/600、选矿流程图；❌ 虚拟货币矿机或珠宝店",
        visualCheck: "照片应为露天矿场、选矿车间球磨/破碎机、重型泵管或油气集输站",
      },
      peerRules: {
        directPeerRe: /\b(?:foundry\s+china|wear\s+parts\s+factory\s+china|mining\s+machinery\s+manufacturer\s+china)\b|铸造厂同行|选矿设备厂家/i,
        partnerRe: /\b(?:mining\s+company|epcm|quarry\s+operator|processing\s+plant|oilfield\s+service|mining\s+supply\s+warehouse)\b|矿业公司|采石场|选矿厂|矿区服务商/i,
        suspectRe: /\b(?:commodity\s+trader|ore\s+broker)\b|矿石贸易中介/i,
      },
      engineeringHook: "提供高锰(Mn18Cr2)/高铬(A05/Cr27)光谱成分报告 + 硬度检测 + 互换图纸确认，严禁未经核图直接报价",
      factoryFactsNote: "请在【个人名片与工厂档案】登记真实铸造/API 合作工厂实绩，涉及油气高压严守 API/NACE 合规边界。",
      outreachAngles: {
        track1: { title: "轨道一 · 直连选矿厂/矿区服务商（易损耐磨件周期备库 + 图纸1:1互换）", focus: "切入渣浆泵过流件/破碎机衬板高消耗痛点，用光谱成分与交付稳定性赢复购" },
        track2: { title: "轨道二 · 零推销工况确认（先问矿石硬度/浆体磨蚀度与现用合金牌号）", focus: "与矿山总工讨论磨蚀寿命，索取工况参数或旧件图号后再出精确方案" },
        track3: { title: "轨道三 · 一句话快筛（季度大修备件窗口）", focus: "单句核实下一轮选矿厂停机大修是否需要衬板/渣浆泵备件备选方案" },
      },
    },

    agri: {
      key: "agri",
      label: "🌾 农业灌溉 / 冷链粮仓 / 农机设施",
      shortLabel: "农灌冷链粮仓",
      shortEn: "Irrigation & Cold Chain Systems",
      logisticsMode: "cbm",
      logisticsNote: "滴灌带/温室骨架/冷库板偏泡货（按 40HQ 满载配货）；粮仓钢板/水泵偏重货，常需混装优化整柜利用率",
      hostFactories: [
        "T0 农业节水灌溉工程商 & 现代温室 EPC 总包（滴灌/喷灌/水肥一体化/泵站）",
        "T0 粮食筒仓 / 烘干塔 / 农产冷链园区建设总包（Grain Silo & Cold Chain EPC）",
        "T1 区域农资与灌溉设备进口批发商（季节性极强，需提前 60–90 天锁仓）",
      ],
      specifiers: ["农业项目顾问 / 世行农灌项目实施单位 (PIU)", "农场主技术总监 (Agronomist / Farm Operations)"],
      competitorSkus: [
        '"Netafim" OR "Rivulis" "drip irrigation" "project"',
        '"center pivot" "irrigation" "contractor" site:.eg / .sa / .kz / .uz / .br',
        '"grain silo" "5000 ton" OR "10000 ton" "turnkey"',
        '"greenhouse" "turnkey" "hydroponic" "EPC"',
      ],
      siteHashtags: ["#dripirrigation", "#grainsilo", "#agritech", "#coldchain", "#greenhouseconstruction", "#капельноеорошение"],
      tenderPortals: ["World Bank / IFAD Agriculture & Irrigation Awards", "ADB Rural Water & Food Security", "Regional Ministry of Agriculture Tenders"],
      physicalGate: {
        acceptRe: /\b(?:drip\s+irrigation|center\s+pivot|sprinkler\s+system|fertigation|grain\s+silo|greenhouse\s+epc|cold\s+chain|farm\s+project|hectare|hdpe\s+submain|капельн|зернохранилищ|теплиц)\b|节水灌溉|滴灌工程|粮食筒仓|现代温室|冷链园区|公顷农场/i,
        rejectRe: /\b(?:balcony\s+garden|flower\s+pot|backyard\s+hose|houseplant|indoor\s+herb|pet\s+food)\b|阳台种菜|花盆|庭院浇花|家用小喷壶/i,
        brandLitmus: "✅ 出现 Netafim、Rivulis、Valley/Lindsay 指针喷灌、GSI/Sukup 粮仓、百公顷级农场工程；❌ 家庭园艺花盆零售店",
        visualCheck: "照片应为成片农田管道铺设、大型连栋温室、金属粮仓群或农产冷库建设现场",
      },
      peerRules: {
        directPeerRe: /\b(?:irrigation\s+factory\s+china|greenhouse\s+manufacturer\s+china|silo\s+factory\s+china)\b|滴灌带厂同行|温室生产厂/i,
        partnerRe: /\b(?:irrigation\s+contractor|agribusiness|farm\s+project|silo\s+epc|agro\s+importer|greenhouse\s+builder)\b|农灌总包|现代农场|农资进口商|粮仓建设方/i,
        suspectRe: /\b(?:garden\s+center|florist|nursery\s+retail)\b|花鸟市场|园艺门店/i,
      },
      engineeringHook: "按耕地面积/作物需水/坡度或储粮吨位提供 40HQ 混装方案（重货管件+泡货滴灌/保温板搭配降运费）",
      factoryFactsNote: "请在【个人名片与工厂档案】登记真实滴灌/粮仓/冷链合作工厂实绩与抗紫外/防腐寿命测试标准。",
      outreachAngles: {
        track1: { title: "轨道一 · 直连农灌/温室/粮仓总包（40HQ 混装降运费 + 农时交期保障）", focus: "切入播种/收获前农时死线，提供泵+管+滴灌/粮仓一体化装柜方案" },
        track2: { title: "轨道二 · 零推销项目参数确认（先问面积公顷数/水源条件/储量吨位）", focus: "先向农场或工程商确认面积与水源条件，再出配货与落地预算" },
        track3: { title: "轨道三 · 一句话快筛（世行/政府农灌补贴项目窗口）", focus: "单句核实本季农灌/冷链扩建项目是否进入设备采购窗口" },
      },
    },
  };

  function getPlaybook(profileKey) {
    return PRODUCT_PLAYBOOKS[profileKey] || PRODUCT_PLAYBOOKS.all;
  }

  function listPlaybooks() {
    return Object.keys(PRODUCT_PLAYBOOKS).map(function (k) {
      return PRODUCT_PLAYBOOKS[k];
    });
  }

  function extractPhoneLast9(raw) {
    var d = String(raw || "").replace(/\D+/g, "");
    return d.length >= 9 ? d.slice(-9) : "";
  }

  function normalizeDomainClean(raw) {
    var s = String(raw || "").trim().toLowerCase();
    if (!s) return "";
    if (s.indexOf("@") >= 0) s = s.split("@").pop() || "";
    s = s.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#:\s]/)[0];
    if (!s || s.indexOf(".") < 0) return "";
    var pub = {
      "gmail.com": 1, "yahoo.com": 1, "hotmail.com": 1, "outlook.com": 1, "live.com": 1,
      "icloud.com": 1, "mail.ru": 1, "yandex.ru": 1, "bk.ru": 1, "inbox.ru": 1, "list.ru": 1,
      "qq.com": 1, "163.com": 1, "126.com": 1, "facebook.com": 1, "instagram.com": 1,
      "youtube.com": 1, "tiktok.com": 1, "linkedin.com": 1, "t.me": 1, "wa.me": 1, "2gis.kz": 1,
    };
    return pub[s] ? "" : s;
  }

  function normalizeNameClean(raw) {
    return String(raw || "")
      .toLowerCase()
      .replace(/\b(?:llc|ltd|limited|inc|corp|co|gmbh|ooo|too|тоо|ооо|зао|ао|ип|jsc|pjsc|fze|fzco|trading|general|est)\b/g, " ")
      .replace(/[^a-z0-9\u0400-\u04ff\u4e00-\u9fff]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function evaluatePhysicalGate(text, profileKey) {
    var pb = getPlaybook(profileKey);
    var hay = String(text || "");
    if (!hay.trim()) {
      return { grade: "unverified", label: "⚪ 待核实客户规模", color: "muted", summary: pb.physicalGate.brandLitmus };
    }
    var hasAccept = pb.physicalGate.acceptRe.test(hay);
    var hasReject = pb.physicalGate.rejectRe.test(hay);
    if (hasReject && !hasAccept) {
      return {
        grade: "retail_reject",
        label: "❌ 疑似民用零售散户（建议剔除）",
        color: "danger",
        summary: "命中民用/零售词且未见工业承压或工程规格，建议直接跳过，避免浪费精力。",
      };
    }
    if (hasAccept) {
      return {
        grade: "industrial",
        label: "✅ 工业/工程真实买家",
        color: "good",
        summary: "命中工业规格或工程场景关键词，符合 " + pb.shortLabel + " 目标买家门槛。",
      };
    }
    return {
      grade: "unverified",
      label: "🟡 待人工看图/查案例确认",
      color: "warn",
      summary: pb.physicalGate.visualCheck,
    };
  }

  function classifyPeer(text, website, profileKey) {
    var pb = getPlaybook(profileKey);
    var hay = String(text || "") + " " + String(website || "");
    if (!hay.trim()) {
      return { peerClass: "buyer", label: "🎯 潜在买家", badgeColor: "good", reason: "默认归类买家，建议补齐官网与社媒证据" };
    }
    if (pb.peerRules.directPeerRe.test(hay)) {
      return {
        peerClass: "direct_peer",
        label: "🚫 直接同行（建议跳过）",
        badgeColor: "danger",
        reason: "命中同品类制造厂或出口同行特征，避免误开发",
      };
    }
    if (pb.peerRules.partnerRe.test(hay)) {
      return {
        peerClass: "buyer",
        label: "🏆 下游成套厂 / 工程真实买家",
        badgeColor: "good",
        reason: "命中下游成套厂、施工总包或大宗进口商特征，无竞争冲突",
      };
    }
    if (pb.peerRules.suspectRe.test(hay)) {
      return {
        peerClass: "suspect_peer",
        label: "🔍 疑似中间商/待查库存",
        badgeColor: "warn",
        reason: "疑似纯贸易商或小型五金渠道，建议先查官网案例与品牌代理，判断是否可转为潜在合作方",
      };
    }
    return { peerClass: "buyer", label: "🎯 潜在买家", badgeColor: "good", reason: "未触发同行特征" };
  }

  function checkComplianceV6(countryEn, text, url) {
    var c = String(countryEn || "").trim();
    var cLow = c.toLowerCase();
    var hay = String(text || "") + " " + String(url || "");
    if (SANCTION_RED_COUNTRIES[cLow]) {
      return {
        level: "red",
        russiaReexportRisk: "blocked",
        label: "⛔ 红灯制裁国阻断",
        guidance: "高危受限/全面制裁司法辖区（" + c + "），严禁报价、签约或任何形式转口交易。",
      };
    }
    if (RU_REEXPORT_RE.test(hay)) {
      return {
        level: "red",
        russiaReexportRisk: "suspect",
        label: "🔴 疑似涉俄转口红警",
        guidance: "检测到 .ru 域名/邮箱或俄罗斯电话区号，禁止自动推进；须严格核实最终用户与合规边界。",
      };
    }
    if (cLow === "belarus") {
      return {
        level: "amber",
        russiaReexportRisk: "clear",
        label: "🟡 需核实合规本币收款路径",
        guidance: "白俄罗斯欧洲品牌退出后替代需求极强，但签约与发运前必须核实合规本币结算银行通道及最终用途声明。",
      };
    }
    return {
      level: "clear",
      russiaReexportRisk: "clear",
      label: "🟢 常规合规放行",
      guidance: "常规贸易国家，出正式报价前仍按流程完成公司背景核查与收款银行核验。",
    };
  }

  function programmaticDedupe(candidates, existingList) {
    var domMap = {};
    var p9Map = {};
    var nameMap = {};
    (existingList || []).forEach(function (e) {
      if (!e) return;
      var id = e.id || e.canonical_name || e.company || "existing";
      var dom = normalizeDomainClean(e.website_domain || e.website || e.email || "");
      var p9 = extractPhoneLast9(e.phone || e.phone_e164 || e.whatsapp || (e.primary_contact && e.primary_contact.phone_e164) || "");
      var nm = normalizeNameClean(e.canonical_name || e.company || e.name || "");
      var ctry = String(e.country_en || e.country || "").trim().toLowerCase();
      if (dom && !domMap[dom]) domMap[dom] = { id: id, name: e.canonical_name || e.company || dom };
      if (p9 && !p9Map[p9]) p9Map[p9] = { id: id, name: e.canonical_name || e.company || p9 };
      if (nm && !nameMap[nm + "|" + ctry]) nameMap[nm + "|" + ctry] = { id: id, name: e.canonical_name || e.company || nm };
    });

    var seenDom = {};
    var seenP9 = {};
    var seenName = {};
    return (candidates || []).map(function (c, idx) {
      var dom = normalizeDomainClean((c && (c.website_domain || c.website || c.email)) || "");
      var p9 = extractPhoneLast9((c && (c.phone || c.phone_e164 || c.whatsapp)) || "");
      var nm = normalizeNameClean((c && (c.canonical_name || c.company || c.name)) || "");
      var ctry = String((c && (c.country_en || c.country)) || "").trim().toLowerCase();
      var nk = nm ? nm + "|" + ctry : "";

      if (dom && domMap[dom]) return { index: idx, duplicate: true, reason: "与库内已有官网域名重复 (" + dom + " → " + domMap[dom].name + ")", match: domMap[dom] };
      if (p9 && p9Map[p9]) return { index: idx, duplicate: true, reason: "与库内已有手机号后9位重复 (…" + p9 + " → " + p9Map[p9].name + ")", match: p9Map[p9] };
      if (nk && nameMap[nk]) return { index: idx, duplicate: true, reason: "与库内同国家公司名重复 (" + nameMap[nk].name + ")", match: nameMap[nk] };

      if (dom && seenDom[dom]) return { index: idx, duplicate: true, reason: "当前批次内部域名重复 (" + dom + ")", batchDuplicate: true };
      if (p9 && seenP9[p9]) return { index: idx, duplicate: true, reason: "当前批次内部手机号后9位重复 (…" + p9 + "，疑似同集团多网站共用电话)", batchDuplicate: true };
      if (nk && seenName[nk]) return { index: idx, duplicate: true, reason: "当前批次内部公司名重复", batchDuplicate: true };

      if (dom) seenDom[dom] = true;
      if (p9) seenP9[p9] = true;
      if (nk) seenName[nk] = true;
      return { index: idx, duplicate: false, reason: "零重复通过", phoneLast9: p9, domain: dom };
    });
  }

  function getSenderCard() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(SENDER_CARD_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        return Object.assign({}, DEFAULT_SENDER_CARD, parsed || {});
      }
    } catch (_e) {}
    return Object.assign({}, DEFAULT_SENDER_CARD);
  }

  var WEBMAIL_ALLOWLIST = ["copy_only", "qqmail", "qqexmail", "netease163", "netease", "alimail", "gmail", "outlook", "office365", "yahoo", "zoho"];
  var WEBMAIL_PROVIDER_LABELS = {
    copy_only: "仅复制",
    qqmail: "QQ邮箱",
    qqexmail: "腾讯企业邮",
    netease163: "网易163",
    netease: "网易企业邮",
    alimail: "阿里企业邮",
    gmail: "Gmail 网页版",
    outlook: "Outlook 网页版",
    office365: "Office 365 企业邮",
    yahoo: "Yahoo Mail",
    zoho: "Zoho Mail",
  };

  function getWebmailProviderLabel(provider) {
    var p = String(provider || getSenderCard().webmailProvider || "copy_only").toLowerCase();
    return WEBMAIL_PROVIDER_LABELS[p] || WEBMAIL_PROVIDER_LABELS.copy_only;
  }

  function saveSenderCard(card) {
    var merged = Object.assign({}, DEFAULT_SENDER_CARD, card || {});
    merged.name = String(merged.name || "").trim().slice(0, 60);
    merged.title = String(merged.title || "").trim().slice(0, 80);
    merged.company = String(merged.company || "").trim().slice(0, 100);
    merged.whatsapp = String(merged.whatsapp || "").trim().slice(0, 32);
    merged.email = String(merged.email || "").trim().slice(0, 120);
    merged.telegram = String(merged.telegram || "").trim().slice(0, 60);
    merged.webmailProvider = WEBMAIL_ALLOWLIST.indexOf(merged.webmailProvider) >= 0
      ? merged.webmailProvider
      : "copy_only";
    try {
      if (global.localStorage) global.localStorage.setItem(SENDER_CARD_KEY, JSON.stringify(merged));
    } catch (_e) {}
    return merged;
  }

  // Rule 4: Formal emails NEVER include Telegram handles/links
  function sanitizeFormalEmailBody(text) {
    return String(text || "")
      .replace(/^[^\n]*\btelegram\b[^\n]*$/gim, "")
      .replace(/https?:\/\/t\.me\/[^\s]+/gi, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  // Rule 5: Copy-first + domestic/overseas Webmail Compose URLs (NEVER returns mailto:)
  function buildChromeWebmailUrl(provider, opts) {
    var o = opts || {};
    var to = String(o.to || "").trim();
    var subject = String(o.subject || "").trim();
    var body = sanitizeFormalEmailBody(o.body || "");
    var p = String(provider || getSenderCard().webmailProvider || "copy_only").toLowerCase();
    var enc = encodeURIComponent;
    if (p === "copy_only") return "";
    if (p === "qqmail") return "https://mail.qq.com/";
    if (p === "qqexmail") return "https://exmail.qq.com/login";
    if (p === "netease163") return "https://mail.163.com/";
    if (p === "netease") return "https://qiye.163.com/login/";
    if (p === "alimail") return "https://qiye.aliyun.com/";
    if (p === "outlook") {
      return "https://outlook.live.com/mail/0/deeplink/compose?to=" + enc(to) + "&subject=" + enc(subject) + "&body=" + enc(body);
    }
    if (p === "office365") {
      return "https://outlook.office.com/mail/0/deeplink/compose?to=" + enc(to) + "&subject=" + enc(subject) + "&body=" + enc(body);
    }
    if (p === "yahoo") {
      return "https://compose.mail.yahoo.com/?to=" + enc(to) + "&subject=" + enc(subject) + "&body=" + enc(body);
    }
    if (p === "zoho") {
      return "https://mail.zoho.com/zm/#compose?to=" + enc(to) + "&subject=" + enc(subject) + "&body=" + enc(body);
    }
    // Gmail Web Compose in Chrome
    return "https://mail.google.com/mail/?view=cm&fs=1&to=" + enc(to) + "&su=" + enc(subject) + "&body=" + enc(body);
  }

  function copyClipText(txt) {
    if (!txt) return;
    try {
      if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === "function") {
        global.navigator.clipboard.writeText(txt).catch(function () {});
        return;
      }
    } catch (_e) {}
    try {
      if (global.document && typeof global.document.createElement === "function") {
        var ta = global.document.createElement("textarea");
        ta.value = txt;
        ta.setAttribute("readonly", "readonly");
        ta.style.cssText = "position:fixed;left:-9999px;top:0";
        global.document.body.appendChild(ta);
        ta.select();
        global.document.execCommand("copy");
        global.document.body.removeChild(ta);
      }
    } catch (_e2) {}
  }

  function openChromeWebmail(opts) {
    var o = opts || {};
    var card = getSenderCard();
    var provider = o.provider || card.webmailProvider || "copy_only";
    var cleanBody = sanitizeFormalEmailBody(o.body || "");
    var url = buildChromeWebmailUrl(provider, { to: o.to || "", subject: o.subject || "", body: cleanBody });
    var clip = (o.to ? "To: " + o.to + "\n" : "") + (o.subject ? "Subject: " + o.subject + "\n\n" : "") + cleanBody;
    copyClipText(clip);
    if (provider === "copy_only" || !url) {
      if (typeof global.toast === "function") {
        global.toast("📋 已一键复制收件人与开发信内容（不含 Telegram），可直接粘贴至任意邮箱发送");
      }
      return "";
    }
    if (typeof global.open === "function") {
      global.open(url, "_blank", "noopener,noreferrer");
    }
    if (typeof global.toast === "function") {
      global.toast("🌐 已复制邮件内容并打开 " + getWebmailProviderLabel(provider) + "（已自动移除 Telegram）");
    }
    return url;
  }

  function lookupValveCrossRef(query) {
    var q = String(query || "").trim().toLowerCase();
    var dnMatch = q.match(/(?:dn|ду)\s*(\d{2,3})\b/);
    var dnNum = dnMatch ? parseInt(dnMatch[1], 10) : null;
    var modelQ = q.replace(/(?:dn|ду)\s*\d{2,3}\b/g, " ").replace(/\s+/g, " ").trim();
    var tokens = modelQ ? modelQ.split(/\s+/).filter(Boolean) : [];
    var matchedSeries = HBBV_CROSSREF.series.filter(function (s) {
      if (!tokens.length) return true;
      var hay = [s.hbbv, (s.aliases || []).join(" "), s.typeCn, s.typeEn, s.specs, s.danfoss.join(" "), s.imita.join(" "), s.highlight]
        .join(" ")
        .toLowerCase();
      return tokens.every(function (t) { return hay.indexOf(t) >= 0; });
    });
    var lengthRow = dnNum
      ? HBBV_CROSSREF.en558LengthTable.filter(function (r) { return r.dn === dnNum; })[0] || null
      : null;
    var kvRow = dnNum
      ? HBBV_CROSSREF.kvFlowTable.filter(function (r) { return r.dn === dnNum; })[0] || null
      : null;
    return {
      query: query,
      series: matchedSeries,
      dn: dnNum,
      lengthRow: lengthRow,
      kvRow: kvRow,
    };
  }

  function exportValveBoqText(seriesKey, dnNum, flangeStd) {
    var s = HBBV_CROSSREF.series.filter(function (x) { return x.hbbv === seriesKey; })[0] || HBBV_CROSSREF.series[0];
    var dn = parseInt(dnNum, 10) || 100;
    var lRow = HBBV_CROSSREF.en558LengthTable.filter(function (r) { return r.dn === dn; })[0];
    var kvRow = HBBV_CROSSREF.kvFlowTable.filter(function (r) { return r.dn === dn; })[0];
    var flange = flangeStd || "EN 1092-2 / GOST 33259";
    var lines = [
      "HBBV Technical Selection Summary (24h BOQ Response)",
      "Model: HBBV " + s.hbbv + " (" + s.typeEn + ")",
      "Cross-Ref: Danfoss " + s.danfoss.slice(0, 2).join(" / ") + " | IMI TA " + s.imita.join(" / "),
      "Size: DN" + dn + " | Specs: " + s.specs,
      "Flange Standard: " + flange + " (100% hydrostatic tested before dispatch)",
    ];
    if (lRow) {
      lines.push(
        "Face-to-Face L: " + lRow.hbbv + " mm (Danfoss/IMI TA: " + lRow.danfoss + " mm — " +
        (lRow.dropIn ? "1:1 EN 558-1 Series 1 drop-in" : "Compact body -105 mm vs 600 mm, confirm pipe gap for retrofit") + ")"
      );
    }
    if (kvRow) {
      lines.push("Reference Data (DN" + dn + "): ZTY47/ZYD47 Kv = " + kvRow.kvRange + " m3/h | ZL-4M Constant Flow = " + kvRow.flowRange + " m3/h");
    }
    lines.push("Factory: Hebei Balance Valve Co., Ltd. (Est. 1992, ISO 9001:2015 No. 99225Q00464R0S)");
    return lines.join("\n");
  }

  function getIncotermsAdvice(countryEn) {
    var c = String(countryEn || "").trim();
    if (DAP_LANDLOCKED_COUNTRIES[c]) {
      return Object.assign({ mode: "DAP" }, DAP_LANDLOCKED_COUNTRIES[c]);
    }
    return {
      mode: "CIF",
      term: "CIF 目的港（或 FOB 中国起运港 + 目的港清关估算）",
      reason: "海运沿海市场（中东/东南亚/非洲/拉美），优先对比 CIF 目的港含运费价",
    };
  }

  function evaluateLandedCostCheck(opts) {
    var o = opts || {};
    var landed = Number(o.landedUsd) || 0;
    var marginPct = Number(o.distributorMarginPct);
    if (!Number.isFinite(marginPct) || marginPct < 0) marginPct = 20;
    var comp = Number(o.competitorLocalUsd) || 0;
    if (landed <= 0 || comp <= 0) {
      return { valid: false, verdict: "pending", message: "请输入我方落地单价与当地竞品价" };
    }
    var targetSell = landed * (1 + marginPct / 100);
    var gapPct = ((comp - targetSell) / comp) * 100;
    var ok = targetSell <= comp;
    return {
      valid: true,
      pass: ok,
      targetSellUsd: Number(targetSell.toFixed(2)),
      competitorUsd: Number(comp.toFixed(2)),
      advantagePct: Number(gapPct.toFixed(1)),
      verdict: ok ? (gapPct >= 15 ? "strong_go" : "go") : "no_go",
      message: ok
        ? "✅ 落地校验通过：含经销商 " + marginPct + "% 毛利后的预期售价 $" + targetSell.toFixed(2) + " ≤ 当地竞品价 $" + comp.toFixed(2) + "（具备 " + gapPct.toFixed(1) + "% 价格优势，可规模开发）"
        : "⛔ 落地红线预警：含 " + marginPct + "% 毛利后的预期售价 $" + targetSell.toFixed(2) + " 高于当地竞品价 $" + comp.toFixed(2) + "（高出 " + Math.abs(gapPct).toFixed(1) + "%），建议先优化装柜/规格或切换大口径高毛利型号！",
    };
  }

  // Boss Weekly 6 KPI Board (Market x Product Funnel)
  function computeBossSixKpis(items) {
    var list = Array.isArray(items) ? items : [];
    var total = list.length;
    var contacted = 0;
    var replied = 0;
    var qualified = 0;
    var quoted = 0;
    var sampleOrSizing = 0;
    var won = 0;
    var peerCount = 0;
    var planBCount = 0;
    var byBucket = {};

    list.forEach(function (it) {
      if (!it) return;
      var stage = String(it.stage || "").trim();
      var dStatus = String(it.derived_contact_status || "").trim();
      var meta = it.pool_meta || it._v6Meta || {};
      var peerClass = String(meta.peer_class || it.peer_class || "buyer");
      var isPeer = peerClass === "direct_peer" || stage === "同行过滤";
      var isPlanB = Boolean(meta.plan_b_wake_at || it.plan_b_wake_at || stage === "Plan B 备选");
      if (isPeer) peerCount++;
      if (isPlanB) planBCount++;

      var isContacted =
        stage === "已建联" || stage === "已联系" || stage === "有意向" || stage === "推进中" ||
        stage === "已报价" || stage === "寄样/核型" || stage === "已成交" || stage === "无意向" ||
        stage === "Plan B 备选" ||
        dStatus === "contacted_no_reply" || dStatus === "following_up" || dStatus === "inquired" || dStatus === "quoted";
      var isReplied =
        stage === "有意向" || stage === "推进中" || stage === "已报价" || stage === "寄样/核型" ||
        stage === "已成交" || stage === "Plan B 备选" ||
        dStatus === "following_up" || dStatus === "inquired" || dStatus === "quoted";
      var isQualified =
        stage === "有意向" || stage === "推进中" || stage === "已报价" || stage === "寄样/核型" || stage === "已成交" ||
        dStatus === "inquired" || dStatus === "quoted";
      var isQuoted = stage === "已报价" || stage === "已成交" || dStatus === "quoted";
      var isSample = stage === "寄样/核型" || stage === "推进中" || /寄样|选型|图纸|boq|sizing|sample/i.test(String(it.note || ""));
      var isWon = stage === "已成交" || stage === "成交";

      if (isContacted) contacted++;
      if (isReplied) replied++;
      if (isQualified) qualified++;
      if (isQuoted) quoted++;
      if (isSample) sampleOrSizing++;
      if (isWon) won++;

      var ctry = String(it.country_en || it.country || "未分国别");
      var prod = String(meta.product_line || it.product_line || it.product || "通用").slice(0, 24);
      var key = ctry + " × " + prod;
      if (!byBucket[key]) byBucket[key] = { key: key, country: ctry, product: prod, total: 0, contacted: 0, replied: 0, qualified: 0, quoted: 0, won: 0, peers: 0 };
      byBucket[key].total++;
      if (isContacted) byBucket[key].contacted++;
      if (isReplied) byBucket[key].replied++;
      if (isQualified) byBucket[key].qualified++;
      if (isQuoted) byBucket[key].quoted++;
      if (isWon) byBucket[key].won++;
      if (isPeer) byBucket[key].peers++;
    });

    var denom = contacted || 1;
    var replyRate = contacted ? Number(((replied / denom) * 100).toFixed(1)) : 0;
    var qualifiedRate = contacted ? Number(((qualified / denom) * 100).toFixed(1)) : 0;
    var peerRate = total ? Number(((peerCount / total) * 100).toFixed(1)) : 0;
    var diagnostics = [];
    if (peerRate > 5) {
      diagnostics.push("🟡 同行比例 " + peerRate + "% 超过 5% 提醒线：建议启用入库前筛查，并用同行工程型号精准反查，减少抓到五金零售或同行！");
    }
    if (contacted >= 10 && replyRate < 10) {
      diagnostics.push("🟡 有效回复率偏低（" + replyRate + "%）：建议停用群发式推销信，改用「场景2 · 纯技术问题开场」或「场景3 · 一句话快速确认」，首轮不乱报价。");
    }
    if (qualified >= 3 && quoted === 0) {
      diagnostics.push("💡 已有 " + qualified + " 家有效询盘尚未转报价：请用「型号对照表 + 当地落地价对比」加速出第一版报价。");
    }
    if (!diagnostics.length) {
      diagnostics.push("✅ 当前跟进节奏健康：继续保持「先找下游成套厂与中标总包 → 入库前筛查 → 精准联系 → 90天后备选跟进」。");
    }

    var matrix = Object.keys(byBucket)
      .map(function (k) { return byBucket[k]; })
      .sort(function (a, b) { return b.total - a.total; })
      .slice(0, 12);

    return {
      total: total,
      contacted: contacted,
      replied: replied,
      qualified: qualified,
      quoted: quoted,
      sampleOrSizing: sampleOrSizing,
      won: won,
      peerCount: peerCount,
      planBCount: planBCount,
      replyRate: replyRate,
      qualifiedRate: qualifiedRate,
      peerRate: peerRate,
      peerAlert: peerRate > 5,
      diagnostics: diagnostics,
      matrix: matrix,
    };
  }

  global.FG_PLAYBOOKS_V6 = {
    VERSION: "6.0.0",
    PRODUCT_PLAYBOOKS: PRODUCT_PLAYBOOKS,
    HBBV_CROSSREF: HBBV_CROSSREF,
    getPlaybook: getPlaybook,
    listPlaybooks: listPlaybooks,
    extractPhoneLast9: extractPhoneLast9,
    normalizeDomainClean: normalizeDomainClean,
    normalizeNameClean: normalizeNameClean,
    evaluatePhysicalGate: evaluatePhysicalGate,
    classifyPeer: classifyPeer,
    checkComplianceV6: checkComplianceV6,
    programmaticDedupe: programmaticDedupe,
    getSenderCard: getSenderCard,
    saveSenderCard: saveSenderCard,
    sanitizeFormalEmailBody: sanitizeFormalEmailBody,
    getWebmailProviderLabel: getWebmailProviderLabel,
    buildChromeWebmailUrl: buildChromeWebmailUrl,
    openChromeWebmail: openChromeWebmail,
    lookupValveCrossRef: lookupValveCrossRef,
    exportValveBoqText: exportValveBoqText,
    getIncotermsAdvice: getIncotermsAdvice,
    evaluateLandedCostCheck: evaluateLandedCostCheck,
    computeBossSixKpis: computeBossSixKpis,
  };
})(typeof window !== "undefined" ? window : globalThis);
