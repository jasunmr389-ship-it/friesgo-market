/* FriesGo Global V4.0 — 25-Language x 12-Category Industrial Catalog, Dual-Track Search & Native Outreach Engine
 * Compatible with browser (window.FG_I18N_CATALOG) & Node.js (module.exports).
 */
(function (root) {
  "use strict";

  var router =
    (root && root.FG_COUNTRY_ROUTER) ||
    (typeof require === "function" ? (function () { try { return require("./fg-country-router.js"); } catch (e) { return null; } })() : null);

  var CATEGORIES = [
    { id: "valve_pipe", cn: "阀门·管件·法兰", en: "industrial valves & pipe fittings", pat: /valve|flange|pipe|fitting|gasket|阀|管件|法兰|管道/i },
    { id: "pump_hydraulic", cn: "工业水泵·液压流体", en: "industrial pumps & hydraulic equipment", pat: /pump|hydraulic|slurry|centrifugal|泵|液压|渣浆/i },
    { id: "steel_fastener", cn: "钢结构·紧固件·五金", en: "steel structures & industrial fasteners", pat: /steel|structure|warehouse|bolt|nut|fastener|rebar|钢构|钢结构|厂房|紧固|螺栓|五金/i },
    { id: "cable_power", cn: "电力电缆·变压器·配电", en: "power cables, transformers & switchgear", pat: /cable|wire|transformer|switchgear|substation|grid|电缆|变压器|开关柜|配电|电力/i },
    { id: "solar_gen", cn: "光伏·储能·柴油发电机", en: "solar power & diesel generators", pat: /solar|pv|inverter|battery|generator|genset|光伏|储能|发电机|逆变/i },
    { id: "mining_wear", cn: "矿山选矿·冶炼耐磨件", en: "mining machinery & wear parts", pat: /mining|crusher|smelter|mill|conveyor|mineral|矿山|选矿|破碎|冶炼|耐磨/i },
    { id: "heating_boiler", cn: "热力锅炉·换热器·保温管", en: "industrial boilers & district heating pipes", pat: /boiler|heating|heat\s*exchanger|insulated\s*pipe|hvac|锅炉|热力|供热|换热|保温管/i },
    { id: "water_cold", cn: "水处理·海水淡化·冷库制冷", en: "water treatment & cold storage systems", pat: /water\s*treatment|desalination|ro\s*plant|sewage|cold\s*storage|chiller|水处理|淡化|污水|冷库|制冷/i },
    { id: "machinery_agri", cn: "工程机械·农机·整机配件", en: "construction & agricultural machinery parts", pat: /excavator|loader|tractor|agri|harvester|irrigation|forklift|工程机械|挖掘|农机|拖拉机|灌溉|叉车/i },
    { id: "automation_air", cn: "工业自动化·仪表·空压机", en: "air compressors & industrial automation", pat: /compressor|plc|sensor|meter|gauge|automation|motor|空压机|压缩机|自动化|仪表|电机/i },
    { id: "construction_hardware", cn: "建材脚手架·起重·安全五金", en: "scaffolding, lifting cranes & hardware", pat: /scaffold|crane|hoist|hardware|bearing|tool|building\s*material|脚手架|起重|行车|轴承|建材|工具/i },
    { id: "chemical_env", cn: "化工容器·环保除尘·通用机电", en: "industrial machinery & process equipment", pat: /chemical|tank|vessel|dust|filter|industrial|equipment|machinery|化工|容器|除尘|环保|机电|设备/i }
  ];

  // 25 Languages complete metadata + B2B intent terms + 12 category translations
  var LANGUAGES = {
    en: {
      nameCn: "英文（全球通用）", nameNative: "English", rtl: false, googleLang: "en",
      dist: '"distributor" OR "wholesaler" OR "industrial supplier" OR "importer"',
      epc: '"EPC" OR "engineering contractor" OR "tender" OR "RFP"',
      factory: '"factory" OR "manufacturing plant" OR "industrial park"',
      buy: '"price" OR "quotation" OR "how much" OR "supplier" OR "catalog"',
      cats: {
        valve_pipe: "industrial valves & pipe fittings",
        pump_hydraulic: "industrial water pumps & hydraulic systems",
        steel_fastener: "steel structures & industrial fasteners",
        cable_power: "power cables, transformers & switchgear",
        solar_gen: "solar systems & diesel generators",
        mining_wear: "mining machinery & wear parts",
        heating_boiler: "industrial boilers & district heating pipes",
        water_cold: "water treatment & cold storage equipment",
        machinery_agri: "construction & agricultural machinery",
        automation_air: "air compressors & industrial automation",
        construction_hardware: "scaffolding, lifting equipment & industrial hardware",
        chemical_env: "industrial machinery & process equipment"
      }
    },
    ar: {
      nameCn: "阿拉伯语（沙特/埃及/伊拉克/中东）", nameNative: "العربية", rtl: true, googleLang: "ar",
      dist: '"مورد" OR "موزع" OR "توريدات صناعية" OR "تجارة معدات"',
      epc: '"مناقصة" OR "مقاولات" OR "مشروع" OR "عطاء"',
      factory: '"مصنع" OR "مدينة صناعية" OR "منطقة صناعية"',
      buy: '"كم السعر" OR "عرض سعر" OR "مطلوب مورد" OR "كتالوج" OR "واتساب"',
      cats: {
        valve_pipe: "صمامات صناعية ومستلزمات المواسير",
        pump_hydraulic: "مضخات مياه صناعية ومعدات هيدروليك",
        steel_fastener: "هياكل فولاذية ومستودعات ومثبتات صناعية",
        cable_power: "كابلات كهربائية ومحولات ولوحات توزيع",
        solar_gen: "ألواح طاقة شمسية ومولدات كهرباء ديزل",
        mining_wear: "معدات تعدين وكسارات وقطع غيار",
        heating_boiler: "غلايات صناعية ومبادلات حرارية ومواسير معزولة",
        water_cold: "محطات تحلية ومعالجة المياه وغرف التبريد",
        machinery_agri: "معدات ثقيلة وآلات زراعية وقطع غيار",
        automation_air: "ضواغط هواء وأجهزة تحكم وأتمتة صناعية",
        construction_hardware: "سقالات ورافعات ومعدات بناء وخردوات صناعية",
        chemical_env: "معدات وآلات صناعية وتجهيزات مصانع"
      }
    },
    vi: {
      nameCn: "越南语（Vietnam）", nameNative: "Tiếng Việt", rtl: false, googleLang: "vi",
      dist: '"nhà phân phối" OR "đại lý" OR "cung cấp thiết bị công nghiệp" OR "nhập khẩu"',
      epc: '"đấu thầu" OR "nhà thầu" OR "dự án" OR "tổng thầu EPC"',
      factory: '"nhà máy" OR "khu công nghiệp" OR "xưởng sản xuất"',
      buy: '"báo giá" OR "giá bao nhiêu" OR "cần mua" OR "tìm nhà cung cấp" OR "inbox"',
      cats: {
        valve_pipe: "van công nghiệp và phụ kiện đường ống",
        pump_hydraulic: "máy bơm công nghiệp và thiết bị thủy lực",
        steel_fastener: "kết cấu thép nhà xưởng và bulong ốc vít",
        cable_power: "cáp điện công nghiệp, máy biến áp và tủ điện",
        solar_gen: "điện mặt trời và máy phát điện diesel",
        mining_wear: "máy khai thác mỏ và phụ tùng chịu mài mòn",
        heating_boiler: "lò hơi công nghiệp và ống cách nhiệt",
        water_cold: "hệ thống xử lý nước và kho lạnh công nghiệp",
        machinery_agri: "máy công trình, máy nông nghiệp và phụ tùng",
        automation_air: "máy nén khí và thiết bị tự động hóa",
        construction_hardware: "giàn giáo, cầu trục và vật tư công nghiệp",
        chemical_env: "máy móc và thiết bị công nghiệp"
      }
    },
    id: {
      nameCn: "印尼语（Indonesia）", nameNative: "Bahasa Indonesia", rtl: false, googleLang: "id",
      dist: '"distributor industri" OR "supplier pabrik" OR "grosir teknik" OR "importir"',
      epc: '"tender" OR "kontraktor EPC" OR "proyek industri" OR "pengadaan"',
      factory: '"pabrik" OR "kawasan industri" OR "manufaktur"',
      buy: '"harga" OR "minta penawaran" OR "cari supplier" OR "WA" OR "katalog"',
      cats: {
        valve_pipe: "katup industri, valve dan pipa fitting",
        pump_hydraulic: "pompa air industri dan peralatan hidrolik",
        steel_fastener: "struktur baja, gudang dan baut industri",
        cable_power: "kabel listrik, trafo dan panel switchgear",
        solar_gen: "panel surya dan genset diesel industri",
        mining_wear: "mesin pertambangan dan suku cadang crusher",
        heating_boiler: "boiler industri dan pipa pemanas",
        water_cold: "instalasi pengolahan air dan cold storage",
        machinery_agri: "alat berat, mesin pertanian dan sparepart",
        automation_air: "kompresor udara dan otomasi industri",
        construction_hardware: "scaffolding, crane dan perkakas teknik",
        chemical_env: "mesin dan peralatan teknik industri"
      }
    },
    th: {
      nameCn: "泰语（Thailand）", nameNative: "ภาษาไทย", rtl: false, googleLang: "th",
      dist: '"ผู้จัดจำหน่าย" OR "ตัวแทนจำหน่าย" OR "ขายส่งอุปกรณ์อุตสาหกรรม" OR "ผู้นำเข้า"',
      epc: '"ประกวดราคา" OR "ผู้รับเหมาก่อสร้าง" OR "โครงการ" OR "ประมูลงาน"',
      factory: '"โรงงาน" OR "นิคมอุตสาหกรรม" OR "คลังสินค้า"',
      buy: '"ขอใบเสนอราคา" OR "ราคาเท่าไหร่" OR "สนใจซื้อ" OR "ขายส่ง" OR "ทักแชท"',
      cats: {
        valve_pipe: "วาล์วอุตสาหกรรมและข้อต่อท่อ",
        pump_hydraulic: "ปั๊มน้ำอุตสาหกรรมและอุปกรณ์ไฮดรอลิก",
        steel_fastener: "โครงสร้างเหล็กโรงงานและน็อตสกรู",
        cable_power: "สายไฟฟ้าอุตสาหกรรม หม้อแปลง และตู้สวิตช์บอร์ด",
        solar_gen: "ระบบโซลาร์เซลล์และเครื่องปั่นไฟดีเซล",
        mining_wear: "เครื่องจักรเหมืองแร่และอะไหล่ทนสึกหรอ",
        heating_boiler: "หม้อไอน้ำอุตสาหกรรมและท่อหุ้มฉนวน",
        water_cold: "ระบบบำบัดน้ำและห้องเย็นอุตสาหกรรม",
        machinery_agri: "เครื่องจักรกลหนัก เครื่องจักรเกษตร และอะไหล่",
        automation_air: "ปั๊มลมอุตสาหกรรมและระบบอัตโนมัติ",
        construction_hardware: "นั่งร้าน เครนยกของ และฮาร์ดแวร์โรงงาน",
        chemical_env: "เครื่องจักรและอุปกรณ์อุตสาหกรรม"
      }
    },
    my: {
      nameCn: "缅甸语（Myanmar）", nameNative: "မြန်မာဘာသာ", rtl: false, googleLang: "my",
      dist: '"လက်ကား" OR "ဖြန့်ဖြူးရေး" OR "စက်ပစ္စည်းရောင်းဝယ်ရေး" OR "တင်သွင်းသူ"',
      epc: '"တင်ဒါ" OR "ကန်ထရိုက်တာ" OR "စီမံကိန်း" OR "ဆောက်လုပ်ရေး"',
      factory: '"စက်ရုံ" OR "စက်မှုဇုန်" OR "ဂိုဒေါင်"',
      buy: '"ဈေးနှုန်း" OR "ဘယ်လောက်လဲ" OR "ဝယ်ချင်ပါတယ်" OR "လက်ကားဈေး" OR "ဖုန်းနံပါတ်"',
      cats: {
        valve_pipe: "စက်မှုဘားများနှင့် ပိုက်ဆက်ပစ္စည်းများ",
        pump_hydraulic: "စက်မှုရေစုပ်စက်များနှင့် ဟိုက်ဒရောလစ်ပစ္စည်းများ",
        steel_fastener: "သံမဏိအဆောက်အဦနှင့် စက်မှုမူလီနပ်များ",
        cable_power: "လျှပ်စစ်ကေဘယ်ကြိုး၊ ထရန်စဖော်မာနှင့် မီးဖြန့်ဖြူးရေးပစ္စည်းများ",
        solar_gen: "ဆိုလာစနစ်နှင့် ဒီဇယ်မီးစက်များ",
        mining_wear: "သတ္တုတူးဖော်ရေးစက်နှင့် အပိုပစ္စည်းများ",
        heating_boiler: "စက်မှုဘွိုင်လာနှင့် အပူပေးပိုက်လိုင်းများ",
        water_cold: "ရေသန့်စင်စနစ်နှင့် အအေးခန်းစက်ပစ္စည်းများ",
        machinery_agri: "ဆောက်လုပ်ရေးစက်နှင့် စိုက်ပျိုးရေးစက်ပစ္စည်းများ",
        automation_air: "လေဖိအားစက်နှင့် စက်မှုအလိုအလျောက်စနစ်များ",
        construction_hardware: "ငြမ်းစင်၊ ကရိန်းနှင့် ဆောက်လုပ်ရေးဟာ့ဒ်ဝဲပစ္စည်းများ",
        chemical_env: "စက်မှုလုပ်ငန်းသုံး စက်ပစ္စည်းကိရိယာများ"
      }
    },
    ms: {
      nameCn: "马来语（Malaysia/Brunei）", nameNative: "Bahasa Melayu", rtl: false, googleLang: "ms",
      dist: '"pembekal industri" OR "pengedar" OR "pemborong kejuruteraan" OR "Sdn Bhd"',
      epc: '"tender" OR "kontraktor kejuruteraan" OR "projek" OR "EPC"',
      factory: '"kilang" OR "taman perindustrian" OR "gudang"',
      buy: '"sebut harga" OR "berapa harga" OR "cari pembekal" OR "borong"',
      cats: {
        valve_pipe: "injap industri dan kelengkapan paip",
        pump_hydraulic: "pam air industri dan peralatan hidraulik",
        steel_fastener: "struktur keluli dan pengikat industri",
        cable_power: "kabel kuasa, pengubah dan suisgear",
        solar_gen: "sistem solar dan penjana diesel",
        mining_wear: "jentera perlombongan dan alat ganti",
        heating_boiler: "dandang industri dan paip penebat haba",
        water_cold: "rawatan air dan bilik sejuk industri",
        machinery_agri: "jentera pembinaan, pertanian dan alat ganti",
        automation_air: "pemampat udara dan automasi industri",
        construction_hardware: "perancah, kren dan perkakasan industri",
        chemical_env: "jentera dan peralatan industri"
      }
    },
    km: {
      nameCn: "高棉语（Cambodia）", nameNative: "ភាសាខ្មែរ", rtl: false, googleLang: "km",
      dist: '"អ្នកផ្គត់ផ្គង់" OR "ចែកចាយ" OR "លក់ដុំគ្រឿងម៉ាស៊ីន"',
      epc: '"ដេញថ្លៃ" OR "អ្នកម៉ៅការសំណង់" OR "គម្រោង"',
      factory: '"រោងចក្រ" OR "តំបន់សេដ្ឋកិច្ចពិសេស"',
      buy: '"តម្លៃប៉ុន្មាន" OR "សុំតារាងតម្លៃ" OR "ចង់ទិញ" OR "លក់ដុំ"',
      cats: {
        valve_pipe: "វ៉ាល់ឧស្សាហកម្ម និងគ្រឿងបំពង់",
        pump_hydraulic: "ម៉ាស៊ីនបូមទឹកឧស្សាហកម្ម",
        steel_fastener: "គ្រោងដែករោងចក្រ និងប៊ូឡុង",
        cable_power: "ខ្សែភ្លើងឧស្សាហកម្ម និងត្រង់ស្វូ",
        solar_gen: "ប្រព័ន្ធសូឡា និងម៉ាស៊ីនភ្លើងម៉ាស៊ូត",
        mining_wear: "គ្រឿងចក្ររ៉ែ និងគ្រឿងបន្លាស់",
        heating_boiler: "ឡចំហាយឧស្សាហកម្ម",
        water_cold: "ប្រព័ន្ធចម្រោះទឹក និងបន្ទប់ត្រជាក់",
        machinery_agri: "គ្រឿងចក្រសំណង់ និងកសិកម្ម",
        automation_air: "ម៉ាស៊ីនបង្ហាប់ខ្យល់ និងស្វ័យប្រវត្តិកម្ម",
        construction_hardware: "រន្ទាសំណង់ និងសម្ភារៈឧស្សាហកម្ម",
        chemical_env: "គ្រឿងម៉ាស៊ីន និងឧបករណ៍ឧស្សាហកម្ម"
      }
    },
    lo: {
      nameCn: "老挝语（Laos）", nameNative: "ພາສາລາວ", rtl: false, googleLang: "lo",
      dist: '"ຜູ້ສະໜອງ" OR "ຕົວແທນຈຳໜ່າຍ" OR "ຂາຍສົ່ງເຄື່ອງຈັກ"',
      epc: '"ປະມູນ" OR "ຜູ້ຮັບເໝົາກໍ່ສ້າງ" OR "ໂຄງການ"',
      factory: '"ໂຮງງານ" OR "ເຂດອຸດສາຫະກຳ"',
      buy: '"ລາຄາເທົ່າໃດ" OR "ຂໍໃບສະເໜີລາຄາ" OR "ຕ້ອງການຊື້"',
      cats: {
        valve_pipe: "ວາວອຸດສາຫະກຳ ແລະ ອຸປະກອນທໍ່",
        pump_hydraulic: "ປ້ຳນ້ຳອຸດສາຫະກຳ",
        steel_fastener: "ໂຄງສ້າງເຫຼັກ ແລະ ນ໋ອດສະກູ",
        cable_power: "ສາຍໄຟຟ້າ ແລະ ໝໍ້ແປງໄຟ",
        solar_gen: "ລະບົບໂຊລາເຊວ ແລະ ເຄື່ອງປັ່ນໄຟ",
        mining_wear: "ເຄື່ອງຈັກຂຸດຄົ້ນບໍ່ແຮ່",
        heating_boiler: "ໝໍ້ໄອນ້ຳອຸດສາຫະກຳ",
        water_cold: "ລະບົບບຳບັດນ້ຳ ແລະ ຫ້ອງເຢັນ",
        machinery_agri: "ເຄື່ອງຈັກກໍ່ສ້າງ ແລະ ກະສິກຳ",
        automation_air: "ເຄື່ອງອັດລົມອຸດສາຫະກຳ",
        construction_hardware: "ອຸປະກອນກໍ່ສ້າງ ແລະ ຮາດແວ",
        chemical_env: "ເຄື່ອງຈັກ ແລະ ອຸປະກອນອຸດສາຫະກຳ"
      }
    },
    es: {
      nameCn: "西班牙语（墨西哥/智利/拉美/西班牙）", nameNative: "Español", rtl: false, googleLang: "es",
      dist: '"distribuidor industrial" OR "mayorista" OR "ferretería industrial" OR "importador"',
      epc: '"licitación" OR "contratista EPC" OR "proyecto industrial" OR "ingeniería"',
      factory: '"fábrica" OR "parque industrial" OR "planta industrial"',
      buy: '"cotización" OR "precio" OR "busco proveedor" OR "catálogo" OR "WhatsApp"',
      cats: {
        valve_pipe: "válvulas industriales y conexiones de tubería",
        pump_hydraulic: "bombas industriales y equipos hidráulicos",
        steel_fastener: "estructuras metálicas de acero y tornillería",
        cable_power: "cables eléctricos, transformadores y tableros",
        solar_gen: "paneles solares y generadores diésel",
        mining_wear: "maquinaria minera y repuestos de desgaste",
        heating_boiler: "calderas industriales y tubería preaislada",
        water_cold: "tratamiento de agua y cuartos fríos industriales",
        machinery_agri: "maquinaria pesada, agrícola y repuestos",
        automation_air: "compresores de aire y automatización industrial",
        construction_hardware: "andamios, grúas y ferretería industrial",
        chemical_env: "maquinaria y suministros industriales"
      }
    },
    pt: {
      nameCn: "葡萄牙语（巴西/葡萄牙/安哥拉）", nameNative: "Português", rtl: false, googleLang: "pt",
      dist: '"distribuidor industrial" OR "atacadista" OR "fornecedor industrial" OR "importador"',
      epc: '"licitação" OR "empreiteira" OR "projeto industrial" OR "engenharia EPC"',
      factory: '"fábrica" OR "distrito industrial" OR "parque industrial"',
      buy: '"orçamento" OR "preço" OR "cotação" OR "fornecedor" OR "catálogo"',
      cats: {
        valve_pipe: "válvulas industriais e conexões de tubulação",
        pump_hydraulic: "bombas industriais e sistemas hidráulicos",
        steel_fastener: "estruturas metálicas e fixadores industriais",
        cable_power: "cabos elétricos, transformadores e painéis",
        solar_gen: "energia solar e geradores diesel",
        mining_wear: "equipamentos de mineração e peças de desgaste",
        heating_boiler: "caldeiras industriais e tubulação térmica",
        water_cold: "tratamento de água e câmaras frigoríficas",
        machinery_agri: "máquinas pesadas, agrícolas e peças",
        automation_air: "compressores de ar e automação industrial",
        construction_hardware: "andaimes, guindastes e ferragens industriais",
        chemical_env: "máquinas e equipamentos industriais"
      }
    },
    fr: {
      nameCn: "法语（法国/摩洛哥/北非/西非）", nameNative: "Français", rtl: false, googleLang: "fr",
      dist: '"distributeur industriel" OR "fournitures industrielles" OR "grossiste" OR "importateur"',
      epc: '"appel d\'offres" OR "entrepreneur EPC" OR "marché public" OR "projet industriel"',
      factory: '"usine" OR "zone industrielle" OR "parc industriel"',
      buy: '"devis" OR "prix" OR "fournisseur" OR "catalogue" OR "commande"',
      cats: {
        valve_pipe: "vannes industrielles et raccords de tuyauterie",
        pump_hydraulic: "pompes industrielles et équipements hydrauliques",
        steel_fastener: "charpentes métalliques et boulonnerie industrielle",
        cable_power: "câbles électriques, transformateurs et tableaux",
        solar_gen: "systèmes solaires et groupes électrogènes diesel",
        mining_wear: "équipements miniers et pièces d'usure",
        heating_boiler: "chaudières industrielles et tuyaux pré-isolés",
        water_cold: "traitement de l'eau et chambres froides industrielles",
        machinery_agri: "engins de chantier, machines agricoles et pièces",
        automation_air: "compresseurs d'air et automatisme industriel",
        construction_hardware: "échafaudages, levage et quincaillerie industrielle",
        chemical_env: "machines et équipements industriels"
      }
    },
    de: {
      nameCn: "德语（德国/奥地利/瑞士）", nameNative: "Deutsch", rtl: false, googleLang: "de",
      dist: '"Großhändler" OR "Industriebedarf" OR "Industrievertretung" OR "Importeur"',
      epc: '"Ausschreibung" OR "Anlagenbau" OR "Generalunternehmer" OR "Industrieprojekt"',
      factory: '"Werk" OR "Industriegebiet" OR "Gewerbepark"',
      buy: '"Angebot" OR "Preis" OR "Lieferant" OR "Katalog"',
      cats: {
        valve_pipe: "Industriearmaturen, Ventile und Rohrleitungszubehör",
        pump_hydraulic: "Industriepumpen und Hydraulikkomponenten",
        steel_fastener: "Stahlbau, Hallenbau und Verbindungselemente",
        cable_power: "Energiekabel, Transformatoren und Schaltanlagen",
        solar_gen: "Solarsysteme und Dieselgeneratoren",
        mining_wear: "Bergbaumaschinen und Verschleißteile",
        heating_boiler: "Industriekessel und Fernwärmerohre",
        water_cold: "Wasseraufbereitung und industrielle Kältetechnik",
        machinery_agri: "Baumaschinen, Landmaschinen und Ersatzteile",
        automation_air: "Druckluftkompressoren und Industrieautomation",
        construction_hardware: "Gerüste, Hebetechnik und Industriebedarf",
        chemical_env: "Industriemaschinen und Anlagentechnik"
      }
    },
    ru: {
      nameCn: "俄语（哈萨克/乌兹别克/独联体）", nameNative: "Русский", rtl: false, googleLang: "ru",
      dist: '"поставщик" OR "дистрибьютор" OR "промышленное оборудование оптом" OR "импортер"',
      epc: '"тендер" OR "закупка" OR "генподрядчик" OR "строительство завода"',
      factory: '"завод" OR "промышленная зона" OR "индустриальный парк"',
      buy: '"цена" OR "коммерческое предложение" OR "купить оптом" OR "прайс" OR "каталог"',
      cats: {
        valve_pipe: "промышленная запорная арматура, клапаны и фланцы",
        pump_hydraulic: "промышленные насосы и гидравлическое оборудование",
        steel_fastener: "металлоконструкции, ангары и промышленный крепеж",
        cable_power: "силовые кабели, трансформаторы и электрощиты",
        solar_gen: "солнечные электростанции и дизельные генераторы",
        mining_wear: "горно-шахтное оборудование, дробилки и запчасти",
        heating_boiler: "промышленные котлы, теплообменники и ППУ трубы",
        water_cold: "водоподготовка, очистные сооружения и холодильные камеры",
        machinery_agri: "спецтехника, сельхозтехника и запчасти",
        automation_air: "воздушные компрессоры и промышленная автоматика",
        construction_hardware: "строительные леса, краны и промышленный инструмент",
        chemical_env: "промышленное оборудование и комплектующие"
      }
    },
    tr: {
      nameCn: "土耳其语（Turkey）", nameNative: "Türkçe", rtl: false, googleLang: "tr",
      dist: '"endüstriyel tedarik" OR "distribütör" OR "toptancı" OR "ithalatçı"',
      epc: '"ihale" OR "müteahhit" OR "EPC proje" OR "fabrika yatırımı"',
      factory: '"fabrika" OR "organize sanayi bölgesi" OR "OSB"',
      buy: '"fiyat teklifi" OR "fiyat nedir" OR "tedarikçi" OR "katalog" OR "toptan"',
      cats: {
        valve_pipe: "endüstriyel vanalar ve boru bağlantı elemanları",
        pump_hydraulic: "endüstriyel pompalar ve hidrolik sistemler",
        steel_fastener: "çelik konstrüksiyon ve bağlantı elemanları",
        cable_power: "enerji kabloları, trafolar ve şalt malzemeleri",
        solar_gen: "güneş enerjisi sistemleri ve dizel jeneratörler",
        mining_wear: "maden makineleri ve aşınma parçaları",
        heating_boiler: "endüstriyel kazanlar ve ön izoleli borular",
        water_cold: "su arıtma sistemleri ve soğuk hava depoları",
        machinery_agri: "iş makineleri, tarım makineleri ve yedek parça",
        automation_air: "hava kompresörleri ve endüstriyel otomasyon",
        construction_hardware: "iskele, vinç sistemleri ve hırdavat",
        chemical_env: "endüstriyel makineler ve tesis ekipmanları"
      }
    },
    it: {
      nameCn: "意大利语（Italy）", nameNative: "Italiano", rtl: false, googleLang: "it",
      dist: '"distributore industriale" OR "forniture industriali" OR "grossista" OR "importatore"',
      epc: '"gara d\'appalto" OR "appaltatore EPC" OR "progetto industriale"',
      factory: '"fabbrica" OR "zona industriale" OR "stabilimento"',
      buy: '"preventivo" OR "prezzo" OR "fornitore" OR "catalogo"',
      cats: {
        valve_pipe: "valvole industriali e raccordi per tubazioni",
        pump_hydraulic: "pompe industriali e componenti idraulici",
        steel_fastener: "strutture in acciaio e viteria industriale",
        cable_power: "cavi elettrici, trasformatori e quadri elettrici",
        solar_gen: "impianti fotovoltaici e generatori diesel",
        mining_wear: "macchinari minerari e ricambi antiusura",
        heating_boiler: "caldaie industriali e tubazioni preisolate",
        water_cold: "trattamento acque e celle frigorifere industriali",
        machinery_agri: "macchine movimento terra, agricole e ricambi",
        automation_air: "compressori d'aria e automazione industriale",
        construction_hardware: "ponteggi, gru e ferramenta industriale",
        chemical_env: "macchinari e forniture industriali"
      }
    },
    pl: {
      nameCn: "波兰语（Poland）", nameNative: "Polski", rtl: false, googleLang: "pl",
      dist: '"dystrybutor przemysłowy" OR "hurtownia techniczna" OR "importer"',
      epc: '"przetarg" OR "generalny wykonawca" OR "inwestycja przemysłowa"',
      factory: '"fabryka" OR "strefa przemysłowa" OR "park przemysłowy"',
      buy: '"wycena" OR "cena" OR "dostawca" OR "katalog" OR "hurt"',
      cats: {
        valve_pipe: "armatura przemysłowa, zawory i kołnierze",
        pump_hydraulic: "pompy przemysłowe i hydraulika siłowa",
        steel_fastener: "konstrukcje stalowe i elementy złączne",
        cable_power: "kable energetyczne, transformatory i rozdzielnice",
        solar_gen: "fotowoltaika i agregaty prądotwórcze diesel",
        mining_wear: "maszyny górnicze i części eksploatacyjne",
        heating_boiler: "kotły przemysłowe i rury preizolowane",
        water_cold: "uzdatnianie wody i chłodnie przemysłowe",
        machinery_agri: "maszyny budowlane, rolnicze i części",
        automation_air: "sprężarki powietrza i automatyka przemysłowa",
        construction_hardware: "rusztowania, suwnice i artykuły techniczne",
        chemical_env: "maszyny i urządzenia przemysłowe"
      }
    },
    nl: {
      nameCn: "荷兰语（Netherlands/Belgium）", nameNative: "Nederlands", rtl: false, googleLang: "nl",
      dist: '"industriële groothandel" OR "distributeur" OR "technische groothandel"',
      epc: '"aanbesteding" OR "aannemer" OR "industrieel project"',
      factory: '"fabriek" OR "industrieterrein" OR "bedrijventerrein"',
      buy: '"offerte" OR "prijs" OR "leverancier" OR "catalogus"',
      cats: {
        valve_pipe: "industriële afsluiters en leidingfittingen",
        pump_hydraulic: "industriële pompen en hydrauliek",
        steel_fastener: "staalconstructies en bevestigingsmaterialen",
        cable_power: "stroomkabels, transformatoren en schakelkasten",
        solar_gen: "zonne-energiesystemen en dieselgeneratoren",
        mining_wear: "mijnbouwmachines en slijtdelen",
        heating_boiler: "industriële ketels en stadsverwarmingsbuizen",
        water_cold: "waterbehandeling en koelcellen",
        machinery_agri: "bouw- en landbouwmachines",
        automation_air: "luchtcompressoren en industriële automatisering",
        construction_hardware: "steigers, hijsmiddelen en technische hardware",
        chemical_env: "industriële machines en procesapparatuur"
      }
    },
    ro: {
      nameCn: "罗马尼亚语（Romania/Moldova）", nameNative: "Română", rtl: false, googleLang: "ro",
      dist: '"distribuitor industrial" OR "furnizor echipamente" OR "importator"',
      epc: '"licitație" OR "antreprenor general" OR "proiect industrial"',
      factory: '"fabrică" OR "parc industrial" OR "zonă industrială"',
      buy: '"ofertă de preț" OR "preț" OR "furnizor" OR "catalog"',
      cats: {
        valve_pipe: "robinete industriale și fitinguri pentru țevi",
        pump_hydraulic: "pompe industriale și echipamente hidraulice",
        steel_fastener: "structuri metalice și organe de asamblare",
        cable_power: "cabluri electrice, transformatoare și tablouri",
        solar_gen: "sisteme fotovoltaice și generatoare diesel",
        mining_wear: "utilaje miniere și piese de uzură",
        heating_boiler: "cazane industriale și țevi preizolate",
        water_cold: "tratarea apei și camere frigorifice",
        machinery_agri: "utilaje de construcții, agricole și piese",
        automation_air: "compresoare de aer și automatizări industriale",
        construction_hardware: "schele, macarale și feronerie industrială",
        chemical_env: "utilaje și echipamente industriale"
      }
    },
    ja: {
      nameCn: "日语（Japan）", nameNative: "日本語", rtl: false, googleLang: "ja",
      dist: '"産業機械 商社" OR "工業資材 卸" OR "代理店" OR "輸入商社"',
      epc: '"入札" OR "プラント建設" OR "EPC" OR "工場新設"',
      factory: '"工場" OR "工業団地" OR "製造拠点"',
      buy: '"見積もり" OR "価格" OR "仕入れ" OR "カタログ"',
      cats: {
        valve_pipe: "工業用バルブ・配管継手・フランジ",
        pump_hydraulic: "工業用ポンプ・油圧機器",
        steel_fastener: "鉄骨構造・産業用ファスナー",
        cable_power: "電力ケーブル・変圧器・配電盤",
        solar_gen: "太陽光発電設備・ディーゼル発電機",
        mining_wear: "鉱山機械・耐摩耗部品",
        heating_boiler: "産業用ボイラー・熱交換器・断熱配管",
        water_cold: "水処理設備・産業用冷凍冷蔵設備",
        machinery_agri: "建設機械・農業機械・交換部品",
        automation_air: "エアコンプレッサー・産業用自動化機器",
        construction_hardware: "足場資材・クレーン・工業用金物",
        chemical_env: "産業機械・工場設備"
      }
    },
    ko: {
      nameCn: "韩语（South Korea）", nameNative: "한국어", rtl: false, googleLang: "ko",
      dist: '"산업기계 유통" OR "대리점" OR "산업자재 도매" OR "수입업체"',
      epc: '"입찰" OR "플랜트 시공" OR "EPC" OR "공장 신설"',
      factory: '"공장" OR "산업단지" OR "공단"',
      buy: '"견적" OR "단가" OR "공급업체" OR "카탈로그"',
      cats: {
        valve_pipe: "산업용 밸브 및 배관 피팅·플랜지",
        pump_hydraulic: "산업용 펌프 및 유압 장비",
        steel_fastener: "철골 구조물 및 산업용 볼트·파스너",
        cable_power: "전력 케이블, 변압기 및 배전반",
        solar_gen: "태양광 설비 및 디젤 발전기",
        mining_wear: "광산 기계 및 내마모 부품",
        heating_boiler: "산업용 보일러 및 열교환기·보온배관",
        water_cold: "수처리 설비 및 산업용 냉동창고",
        machinery_agri: "건설기계, 농기계 및 부품",
        automation_air: "공기압축기 및 산업 자동화 장비",
        construction_hardware: "비계, 크레인 및 산업용 철물",
        chemical_env: "산업기계 및 플랜트 설비"
      }
    },
    bn: {
      nameCn: "孟加拉语（Bangladesh）", nameNative: "বাংলা", rtl: false, googleLang: "bn",
      dist: '"পাইকারি" OR "ডিস্ট্রিবিউটর" OR "ইন্ডাস্ট্রিয়াল সাপ্লায়ার" OR "আমদানিকারক"',
      epc: '"টেন্ডার" OR "ঠিকাদার" OR "প্রকল্প"',
      factory: '"কারখানা" OR "শিল্প এলাকা" OR "ফ্যাক্টরি"',
      buy: '"দাম কত" OR "কোটেশন" OR "পাইকারি দাম" OR "কিনতে চাই"',
      cats: {
        valve_pipe: "ইন্ডাস্ট্রিয়াল ভালভ এবং পাইপ ফিটিংস",
        pump_hydraulic: "ইন্ডাস্ট্রিয়াল ওয়াটার পাম্প ও হাইড্রোলিক",
        steel_fastener: "স্টিল স্ট্রাকচার এবং নাট-বোল্ট",
        cable_power: "পাওয়ার ক্যাবল, ট্রান্সফরমার ও সুইচগিয়ার",
        solar_gen: "সোলার সিস্টেম ও ডিজেল জেনারেটর",
        mining_wear: "মাইনিং মেশিনারি ও স্পেয়ার পার্টস",
        heating_boiler: "ইন্ডাস্ট্রিয়াল বয়লার ও হিট এক্সচেঞ্জার",
        water_cold: "ওয়াটার ট্রিটমেন্ট ও কোল্ড স্টোরেজ",
        machinery_agri: "কনস্ট্রাকশন ও কৃষি মেশিনারি",
        automation_air: "এয়ার কম্প্রেসার ও ইন্ডাস্ট্রিয়াল অটোমেশন",
        construction_hardware: "স্ক্যাফোল্ডিং, ক্রেন ও হার্ডওয়্যার",
        chemical_env: "ইন্ডাস্ট্রিয়াল মেশিনারি ও যন্ত্রপাতি"
      }
    },
    ur: {
      nameCn: "乌尔都语（Pakistan）", nameNative: "اردو", rtl: true, googleLang: "ur",
      dist: '"ڈسٹری بیوٹر" OR "ہول سیل" OR "سپلائر" OR "امپورٹر"',
      epc: '"ٹینڈر" OR "ٹھیکیدار" OR "منصوبہ"',
      factory: '"فیکٹری" OR "انڈسٹریل ایریا"',
      buy: '"قیمت" OR "ریٹ" OR "کوٹیشن" OR "خریدنا ہے"',
      cats: {
        valve_pipe: "انڈسٹریل والوز اور پائپ فٹنگز",
        pump_hydraulic: "انڈسٹریل واٹر پمپس اور ہائیڈرولک مشینری",
        steel_fastener: "اسٹیل اسٹرکچر اور انڈسٹریل نٹ بولٹ",
        cable_power: "پاور کیبلز، ٹرانسفارمر اور سوئچ گیئر",
        solar_gen: "سولر سسٹم اور ڈیزل جنریٹرز",
        mining_wear: "مائننگ مشینری اور اسپیئر پارٹس",
        heating_boiler: "انڈسٹریل بوائلر اور ہیٹنگ پائپ",
        water_cold: "واٹر ٹریٹمنٹ پلانٹ اور کولڈ اسٹوریج",
        machinery_agri: "تعمیراتی اور زرعی مشینری",
        automation_air: "ایئر کمپریسر اور آٹومیشن آلات",
        construction_hardware: "اسکیفولڈنگ، کرین اور ہارڈویئر",
        chemical_env: "انڈسٹریل مشینری اور آلات"
      }
    },
    sw: {
      nameCn: "斯瓦希里语（Kenya/Tanzania/Uganda）", nameNative: "Kiswahili", rtl: false, googleLang: "sw",
      dist: '"msambazaji" OR "muuzaji wa jumla" OR "vifaa vya viwanda"',
      epc: '"zabuni" OR "mkandarasi" OR "mradi wa ujenzi"',
      factory: '"kiwanda" OR "eneo la viwanda"',
      buy: '"bei gani" OR "nukuu ya bei" OR "nahitaji kununua" OR "jumla"',
      cats: {
        valve_pipe: "vali za viwandani na mabomba",
        pump_hydraulic: "pampu za maji za viwandani",
        steel_fastener: "miundo ya chuma na bolti za viwandani",
        cable_power: "nyaya za umeme na transfoma",
        solar_gen: "mifumo ya jua na jenereta za dizeli",
        mining_wear: "mashine za uchimbaji madini na vipuri",
        heating_boiler: "boila za viwandani na mabomba ya joto",
        water_cold: "mitambo ya kusafisha maji na vyumba baridi",
        machinery_agri: "mashine za ujenzi na kilimo",
        automation_air: "kompresa za hewa na vifaa vya kiwandani",
        construction_hardware: "vifaa vya ujenzi na krini",
        chemical_env: "mashine na vifaa vya viwandani"
      }
    },
    zh: {
      nameCn: "中文（华语/海外中资EPC）", nameNative: "中文", rtl: false, googleLang: "zh-CN",
      dist: '"经销商" OR "代理商" OR "工业品批发" OR "设备供应商"',
      epc: '"中标" OR "总包" OR "EPC" OR "招标"',
      factory: '"工业园" OR "新建厂房" OR "制造基地"',
      buy: '"报价" OR "求购" OR "找厂家" OR "目录"',
      cats: {
        valve_pipe: "工业阀门与管道法兰管件",
        pump_hydraulic: "工业水泵与液压设备",
        steel_fastener: "钢结构厂房与紧固件五金",
        cable_power: "电力电缆、变压器与开关柜",
        solar_gen: "光伏储能与柴油发电机组",
        mining_wear: "矿山选矿设备与耐磨备件",
        heating_boiler: "工业锅炉与供热保温管网",
        water_cold: "水处理设备与冷库制冷成套",
        machinery_agri: "工程机械、农机与配件",
        automation_air: "空压机与工业自动化仪表",
        construction_hardware: "脚手架、起重设备与工业五金",
        chemical_env: "全品类工业机械与成套设备"
      }
    }
  };

  // Native outreach templates for the 15 languages extending index.html's built-in 10 languages
  // (plus universal WhatsApp templates across all 25 languages)
  var EXTRA_EMAIL_TPL = {
    my: {
      first: {
        sub: "{comp} အတွက် {prod} စက်ရုံတိုက်ရိုက် ပံ့ပိုးမှု | FriesGo Global",
        body: "မင်္ဂလာပါ {contact} ခင်ဗျာ၊\n\n{country} ရှိ {comp} လုပ်ငန်းအတွက် ကျွန်ုပ်တို့ FriesGo Global မှ {prod}{edgeParen} များကို တရုတ်နိုင်ငံ စက်ရုံတိုက်ရိုက် ဈေးနှုန်းဖြင့် ပံ့ပိုးပေးနေပါသည်။\n\n{hooks}\n\nလိုအပ်သော ပစ္စည်းအမျိုးအစားနှင့် အရေအတွက်ကို ပေးပို့ပေးပါက ၂၄ နာရီအတွင်း FOB/CIF ဈေးနှုန်းနှင့် ကက်တလောက် ပေးပို့ပေးပါမည်။\n\nလေးစားစွာဖြင့်၊\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – {prod} ကက်တလောက်နှင့် ဈေးနှုန်းစုံစမ်းခြင်း",
        body: "မင်္ဂလာပါ {contact} ခင်ဗျာ၊\n\n{prod} အတွက် ယခင်မေးလ်ကို ထပ်မံသတိပေးအပ်ပါသည်။ {country} ဈေးကွက်အတွက် စက်ရုံတိုက်ရိုက် ဈေးနှုန်းနှင့် ပို့ဆောင်ချိန်အသေးစိတ်ကို ပေးပို့ပေးလိုပါသည်။\n\nစိတ်ဝင်စားပါက WhatsApp သို့မဟုတ် အီးမေးလ်ဖြင့် အကြောင်းပြန်ပေးပါခင်ဗျာ။\n\n{sender}\n{phone}"
      },
      hook: "• လိုအပ်ချက်အလိုက် ကက်တလောက်၊ နည်းပညာအချက်အလက်နှင့် FOB/CIF ဈေးနှုန်း ပေးပို့ပေးခြင်း",
      optOut: "မှတ်ချက် - ဤပစ္စည်းအုပ်စုသည် လူကြီးမင်း၏ တာဝန်နယ်ပယ်နှင့် မသက်ဆိုင်ပါက \"no\" ဟု ပြန်ကြားပေးပါက ထပ်မံဆက်သွယ်မည်မဟုတ်ပါ။",
      award: "{comp} မှ \"{proj}\"{amt} စီမံကိန်း တင်ဒါအောင်မြင်မှုအတွက် ဂုဏ်ယူဝမ်းမြောက်ပါသည်။"
    },
    tr: {
      first: {
        sub: "{comp} için fabrika çıkışı {prod} tedariki | FriesGo Global",
        body: "Merhaba {contact},\n\n{country} pazarındaki {comp} projeleriniz ve tedarik ihtiyaçlarınız için Çin'den doğrudan fabrika çıkışı {prod}{edgeParen} tedarik ediyoruz.\n\n{hooks}\n\nGüncel teknik kataloğumuzu ve 24 saat içinde FOB/CIF fiyat teklifimizi paylaşmamı ister misiniz?\n\nSaygılarımla,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – {prod} teknik katalog ve FOB/CIF teklifi",
        body: "Merhaba {contact},\n\n{prod} tedariki konusundaki önceki mesajımı hatırlatmak istedim. {country} teslimatları için uygun termin ve rekabetçi fiyatlarla yedek tedarikçi olarak destek verebiliriz.\n\nTeknik şartnamenizi paylaşırsanız hızlıca fiyat çalışabiliriz.\n\n{sender}\n{phone}"
      },
      hook: "• Talebinize özel teknik katalog, şartname ve 24 saat içinde FOB/CIF teklif",
      optOut: "Not: Bu ürün grubu sorumluluk alanınızda değilse \"hayır\" yazmanız yeterlidir, tekrar rahatsız etmeyiz.",
      award: "{comp} firmasını \"{proj}\"{amt} proje ihalesindeki başarısından dolayı tebrik ederiz."
    },
    ms: {
      first: {
        sub: "Bekalan terus kilang {prod} untuk {comp} | FriesGo Global",
        body: "Salam sejahtera {contact},\n\nKami daripada FriesGo Global membekalkan {prod}{edgeParen} terus dari kilang di China untuk projek dan pengedaran {comp} di {country}.\n\n{hooks}\n\nBolehkah kami kongsikan katalog teknikal dan sebut harga FOB/CIF dalam tempoh 24 jam?\n\nSekian, terima kasih,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – Sebut harga & katalog {prod}",
        body: "Salam sejahtera {contact},\n\nSekadar susulan ringkas berkenaan bekalan {prod} untuk {country}. Jika pihak tuan mempunyai senarai spesifikasi atau BOQ, kami sedia menyediakan sebut harga FOB/CIF segera.\n\n{sender}\n{phone}"
      },
      hook: "• Katalog produk, spesifikasi teknikal dan sebut harga FOB/CIF mengikut keperluan",
      optOut: "Nota: Jika kategori ini di luar skop tuan/puan, balas \"tidak\" sahaja dan kami tidak akan membuat susulan lagi.",
      award: "Tahniah kepada {comp} atas penganugerahan kontrak projek \"{proj}\"{amt}."
    },
    km: {
      first: {
        sub: "ការផ្គត់ផ្គង់ {prod} ផ្ទាល់ពីរោងចក្រសម្រាប់ {comp} | FriesGo Global",
        body: "សួស្តី {contact},\n\nយើងខ្ញុំជា FriesGo Global អ្នកផ្គត់ផ្គង់ {prod}{edgeParen} ផ្ទាល់ពីរោងចក្រប្រទេសចិន សម្រាប់ {comp} នៅ {country}។\n\n{hooks}\n\nតើអាចអនុញ្ញាតឱ្យយើងខ្ញុំផ្ញើកាតាឡុក និងតារាងតម្លៃ FOB/CIF ជូនពិនិត្យបានទេ?\n\nសូមអរគុណ,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – កាតាឡុក និងតម្លៃ {prod}",
        body: "សួស្តី {contact},\n\nសូមរំលឹកអំពីការផ្គត់ផ្គង់ {prod} សម្រាប់គម្រោងរបស់ {comp} នៅ {country}។ បើមានតម្រូវការ សូមទាក់ទងមកតាមអ៊ីមែល ឬ WhatsApp បានគ្រប់ពេល។\n\n{sender}\n{phone}"
      },
      hook: "• ផ្តល់ជូនកាតាឡុក លក្ខណៈបច្ចេកទេស និងតម្លៃ FOB/CIF ក្នុងរយៈពេល ២៤ ម៉ោង",
      optOut: "ចំណាំ៖ ប្រសិនបើមិនពាក់ព័ន្ធនឹងផ្នែករបស់លោកអ្នកទេ សូមឆ្លើយតប \"no\" ដើម្បីឈប់ផ្ញើសារ។",
      award: "សូមអបអរសាទរ {comp} ដែលបានឈ្នះគម្រោង \"{proj}\"{amt}។"
    },
    lo: {
      first: {
        sub: "ການສະໜອງ {prod} ໂດຍກົງຈາກໂຮງງານສຳລັບ {comp} | FriesGo Global",
        body: "ສະບາຍດີ {contact},\n\nພວກເຮົາ FriesGo Global ເປັນຜູ້ສະໜອງ {prod}{edgeParen} ໂດຍກົງຈາກໂຮງງານປະເທດຈີນ ສຳລັບ {comp} ໃນ {country}.\n\n{hooks}\n\nຂໍອະນຸຍາດສົ່ງແຄັດຕາລັອກ ແລະ ໃບສະເໜີລາຄາ FOB/CIF ພາຍໃນ 24 ຊົ່ວໂມງ.\n\nຂໍຂອບໃຈ,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – ໃບສະເໜີລາຄາ {prod}",
        body: "ສະບາຍດີ {contact},\n\nຂໍຕິດຕາມເລື່ອງການສະໜອງ {prod} ສຳລັບ {comp}. ຖ້າທ່ານຕ້ອງການລາຄາອ້າງອີງ ສາມາດສົ່ງລາຍລະອຽດມາໄດ້ທຸກເວລາ.\n\n{sender}\n{phone}"
      },
      hook: "• ແຄັດຕາລັອກ, ຂໍ້ມູນເຕັກນິກ ແລະ ໃບສະເໜີລາຄາ FOB/CIF",
      optOut: "ໝາຍເຫດ: ຖ້າບໍ່ກ່ຽວຂ້ອງກັບໜ້າວຽກຂອງທ່ານ ກະລຸນາຕອບ \"no\".",
      award: "ຂໍສະແດງຄວາມຍິນດີກັບ {comp} ສຳລັບໂຄງການ \"{proj}\"{amt}."
    },
    it: {
      first: {
        sub: "Fornitura diretta dalla Cina di {prod} per {comp} | FriesGo Global",
        body: "Gentile {contact},\n\nSiamo FriesGo Global e forniamo {prod}{edgeParen} direttamente da stabilimenti certificati in Cina per distributori e progetti in {country}.\n\n{hooks}\n\nPossiamo inviarVi il nostro catalogo tecnico e una quotazione FOB/CIF entro 24 ore?\n\nCordiali saluti,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – Catalogo tecnico e quotazione {prod}",
        body: "Gentile {contact},\n\nUn breve promemoria riguardo alla fornitura di {prod} per {comp}. Se avete una distinta materiali o specifiche tecniche, prepariamo volentieri una quotazione comparativa.\n\n{sender}\n{phone}"
      },
      hook: "• Catalogo tecnico, schede prodotto e quotazione FOB/CIF entro 24 ore",
      optOut: "P.S.: Se questo settore non rientra nelle Sue competenze, risponda pure \"no\" e non la ricontatteremo.",
      award: "Complimenti a {comp} per l'aggiudicazione del progetto \"{proj}\"{amt}."
    },
    pl: {
      first: {
        sub: "Bezpośrednie dostawy {prod} z fabryk w Chinach dla {comp} | FriesGo Global",
        body: "Szanowni Państwo ({contact}),\n\nW FriesGo Global dostarczamy {prod}{edgeParen} bezpośrednio ze sprawdzonych fabryk w Chinach dla firm przemysłowych i dystrybutorów w {country}.\n\n{hooks}\n\nCzy możemy przesłać nasz katalog techniczny oraz wycenę FOB/CIF w ciągu 24 godzin?\n\nZ poważaniem,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – Katalog i wycena {prod}",
        body: "Szanowni Państwo ({contact}),\n\nNawiązując do mojej poprzedniej wiadomości w sprawie {prod} dla {comp}, chętnie przygotujemy szybką wycenę porównawczą na podstawie Państwa specyfikacji.\n\n{sender}\n{phone}"
      },
      hook: "• Katalog techniczny, karty produktów i wycena FOB/CIF w 24 godziny",
      optOut: "P.S.: Jeśli ta kategoria nie należy do Państwa zakresu, wystarczy odpowiedzieć \"nie\".",
      award: "Gratulujemy firmie {comp} zdobycia kontraktu na projekt \"{proj}\"{amt}."
    },
    nl: {
      first: {
        sub: "Fabrieksdirecte levering van {prod} voor {comp} | FriesGo Global",
        body: "Geachte {contact},\n\nFriesGo Global levert {prod}{edgeParen} rechtstreeks vanuit geselecteerde fabrieken in China aan industriële bedrijven en groothandels in {country}.\n\n{hooks}\n\nMogen wij onze technische catalogus en een FOB/CIF-richtprijs binnen 24 uur toesturen?\n\nMet vriendelijke groet,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – Catalogus en prijsopgave {prod}",
        body: "Geachte {contact},\n\nEen korte opvolging op ons bericht over {prod} voor {comp}. Op basis van uw specificaties maken wij graag een vrijblijvende FOB/CIF-offerte.\n\n{sender}\n{phone}"
      },
      hook: "• Technische catalogus, specificaties en FOB/CIF-offerte binnen 24 uur",
      optOut: "P.S.: Valt dit buiten uw inkoopgebied? Antwoord gerust \"nee\" en wij sturen geen vervolgberichten.",
      award: "Gefeliciteerd aan {comp} met de gunning van project \"{proj}\"{amt}."
    },
    ro: {
      first: {
        sub: "Furnizare direct din fabrică {prod} pentru {comp} | FriesGo Global",
        body: "Bună ziua {contact},\n\nSuntem FriesGo Global și furnizăm {prod}{edgeParen} direct din fabrici auditate din China pentru proiecte și distribuitori din {country}.\n\n{hooks}\n\nVă putem trimite catalogul tehnic și o ofertă FOB/CIF în 24 de ore?\n\nCu stimă,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – Catalog tehnic și ofertă {prod}",
        body: "Bună ziua {contact},\n\nRevin scurt cu privire la furnizarea de {prod} pentru {comp}. Dacă aveți specificații sau o listă BOQ, pregătim rapid o ofertă comparativă.\n\n{sender}\n{phone}"
      },
      hook: "• Catalog tehnic, fișe de specificații și ofertă FOB/CIF în 24 ore",
      optOut: "P.S.: Dacă această categorie nu intră în atribuțiile dvs., răspundeți cu \"nu\" și nu vom mai reveni.",
      award: "Felicitări companiei {comp} pentru câștigarea contractului \"{proj}\"{amt}."
    },
    ja: {
      first: {
        sub: "{comp}様向け {prod} 工場直送ご提案のご案内 | FriesGo Global",
        body: "{comp} {contact}様\n\n突然のご連絡失礼いたします。中国工業製品サプライヤーのFriesGo Globalと申します。\n{country}向け案件・お取引先様用に、{prod}{edgeParen}を審査済み工場より直接供給しております。\n\n{hooks}\n\nよろしければ製品カタログおよび24時間以内のFOB/CIF概算お見積りをお送りしてもよろしいでしょうか。\n\n何卒よろしくお願い申し上げます。\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp}様 – {prod} カタログ・お見積りのご案内",
        body: "{comp} {contact}様\n\n先般ご案内いたしました{prod}につきまして、ご検討状況はいかがでしょうか。仕様書をご共有いただければ迅速に比較お見積りを作成いたします。\n\n{sender}\n{phone}"
      },
      hook: "• ご要望に応じた製品カタログ・仕様書および24時間以内のFOB/CIFお見積り",
      optOut: "※本件がご担当範囲外の場合は、お手数ですが「不要」とご返信ください。",
      award: "{comp}様の「{proj}」{amt}ご受注、誠におめでとうございます。"
    },
    ko: {
      first: {
        sub: "{comp} 대상 {prod} 중국 공장 직공급 제안 | FriesGo Global",
        body: "안녕하세요 {contact} 담당자님,\n\n중국 산업자재 전문 공급사 FriesGo Global입니다. {country} 내 {comp}의 프로젝트 및 유통 수요에 맞춰 {prod}{edgeParen} 품목을 공장 직거래 조건으로 공급하고 있습니다.\n\n{hooks}\n\n제품 카탈로그와 24시간 내 FOB/CIF 견적서를 보내드려도 될까요?\n\n감사합니다.\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – {prod} 카탈로그 및 FOB/CIF 견적 안내",
        body: "안녕하세요 {contact} 담당자님,\n\n지난번 안내드린 {prod} 공급 관련하여 짧게 팔로업 드립니다. 사양서를 공유해 주시면 빠르게 비교 견적을 드리겠습니다.\n\n{sender}\n{phone}"
      },
      hook: "• 요청 사양 맞춤 카탈로그 및 24시간 내 FOB/CIF 견적 제공",
      optOut: "참고: 담당 품목이 아니실 경우 \"아니오\"라고 회신해 주시면 추가 연락을 드리지 않겠습니다.",
      award: "{comp}의 \"{proj}\"{amt} 수주를 진심으로 축하드립니다."
    },
    bn: {
      first: {
        sub: "{comp}-এর জন্য চীন থেকে সরাসরি {prod} সরবরাহ | FriesGo Global",
        body: "সম্মানিত {contact},\n\nআমরা FriesGo Global, {country}-এ {comp}-এর প্রজেক্ট ও ব্যবসার জন্য চীন থেকে সরাসরি ফ্যাক্টরি দামে {prod}{edgeParen} সরবরাহ করে থাকি।\n\n{hooks}\n\nআমরা কি আপনাকে ২৪ ঘণ্টার মধ্যে ক্যাটালগ এবং FOB/CIF কোটেশন পাঠাতে পারি?\n\nধন্যবাদান্তে,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – {prod} ক্যাটালগ ও কোটেশন",
        body: "সম্মানিত {contact},\n\n{prod} সরবরাহ বিষয়ে আমাদের পূর্ববর্তী ইমেইলটির কথা মনে করিয়ে দিচ্ছি। আপনার প্রয়োজনীয় স্পেসিফিকেশন পাঠালে দ্রুত FOB/CIF দরপত্র দিতে পারব।\n\n{sender}\n{phone}"
      },
      hook: "• চাহিদা অনুযায়ী ক্যাটালগ, স্পেসিফিকেশন ও ২৪ ঘণ্টার মধ্যে FOB/CIF কোটেশন",
      optOut: "বিঃদ্রঃ এই পণ্যটি আপনার বিভাগের আওতাভুক্ত না হলে \"no\" লিখে রিপ্লাই দিন।",
      award: "\"{proj}\"{amt} প্রকল্পের কাজ পাওয়ায় {comp}-কে আন্তরিক অভিনন্দন।"
    },
    ur: {
      first: {
        sub: "{comp} کے لیے چین سے براہِ راست {prod} کی سپلائی | FriesGo Global",
        body: "محترم {contact}،\n\nہم FriesGo Global کی جانب سے {country} میں {comp} کے منصوبوں اور کاروبار کے لیے چین کی فیکٹریوں سے براہِ راست {prod}{edgeParen} فراہم کرتے ہیں۔\n\n{hooks}\n\nکیا ہم آپ کو 24 گھنٹوں میں ٹیکنیکل کیٹلاگ اور FOB/CIF کوٹیشن ارسال کر سکتے ہیں؟\n\nنیک تمنائیں،\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – {prod} کیٹلاگ اور کوٹیشن",
        body: "محترم {contact}،\n\n{prod} کی فراہمی کے حوالے سے گزشتہ پیغام کی یاددہانی۔ اگر آپ تفصیلات شیئر کریں تو ہم فوری FOB/CIF ریٹ فراہم کر سکتے ہیں۔\n\n{sender}\n{phone}"
      },
      hook: "• تکنیکی کیٹلاگ، تفصیلات اور 24 گھنٹوں میں FOB/CIF کوٹیشن",
      optOut: "نوٹ: اگر یہ آپ کے شعبے سے متعلق نہیں ہے تو برائے کرم \"no\" لکھ کر جواب دیں۔",
      award: "\"{proj}\"{amt} کا کنٹریکٹ جیتنے پر {comp} کو دلی مبارکباد۔"
    },
    sw: {
      first: {
        sub: "Usambazaji wa moja kwa moja wa {prod} kwa {comp} | FriesGo Global",
        body: "Habari {contact},\n\nSisi ni FriesGo Global, wasambazaji wa moja kwa moja kutoka viwandani China wa {prod}{edgeParen} kwa miradi na biashara za {comp} nchini {country}.\n\n{hooks}\n\nJe, tunaweza kukutumia katalogi yetu na nukuu ya bei ya FOB/CIF ndani ya saa 24?\n\nAsante,\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – Katalogi na nukuu ya bei ya {prod}",
        body: "Habari {contact},\n\nUfuatiliaji mfupi kuhusu usambazaji wa {prod} kwa {comp}. Ukitutumia vipimo au mahitaji yako, tutakutumia bei ya FOB/CIF haraka.\n\n{sender}\n{phone}"
      },
      hook: "• Katalogi ya bidhaa, maelezo ya kiufundi na nukuu ya FOB/CIF ndani ya saa 24",
      optOut: "Kumbuka: Ikiwa bidhaa hizi haziko katika eneo lako la kazi, jibu \"hapana\" na hatutakusumbua tena.",
      award: "Hongera kwa {comp} kwa kushinda zabuni ya mradi wa \"{proj}\"{amt}."
    },
    zh: {
      first: {
        sub: "致 {comp}：{prod} 源头工厂直供与成套配套合作 | FriesGo Global",
        body: "{contact} 您好：\n\n我们是 FriesGo Global，专注于为 {country} 的工程项目与贸易伙伴提供源头工厂直供的 {prod}{edgeParen}。\n\n{hooks}\n\n如贵司近期有相关采购清单，可随时发送规格，我们可在 24 小时内提供 FOB/CIF 阶梯报价与选型目录。\n\n顺颂商祺！\n{sender}\n{phone}"
      },
      followup: {
        sub: "Re: {comp} – {prod} 目录与 FOB/CIF 报价跟进",
        body: "{contact} 您好：\n\n跟进此前关于 {prod} 的合作邮件。如贵司需要备选供应商核价或拼柜方案，欢迎随时通过邮件或 WhatsApp 联系。\n\n{sender}\n{phone}"
      },
      hook: "• 提供产品目录、技术参数表与 24 小时内 FOB/CIF 阶梯报价",
      optOut: "附：如该品类非您负责范围，直接回复“不需要”即可，我们不再打扰。",
      award: "祝贺 {comp} 成功中标「{proj}」{amt}项目！"
    }
  };

  // Universal WhatsApp opening messages across ALL 25 languages
  var WA_TEMPLATES = {
    en: "Hello {comp}, this is FriesGo Global (factory-direct industrial supplier in China: {prod}).{ctx} May I share our 1-page spec sheet & FOB/CIF quote?",
    ar: "مرحباً {comp}، نحن FriesGo Global (مورد {prod} مباشرة من المصنع في الصين).{ctx} هل يمكننا إرسال الكتالوج الفني وعرض السعر FOB/CIF؟",
    vi: "Chào Anh/Chị {comp}, em từ FriesGo Global (nhà cung cấp {prod} trực tiếp từ nhà máy Trung Quốc).{ctx} Em gửi catalog & báo giá FOB/CIF tham khảo nhé?",
    id: "Halo {comp}, saya dari FriesGo Global (pemasok {prod} langsung dari pabrik Tiongkok).{ctx} Boleh kirim katalog & penawaran harga FOB/CIF?",
    th: "สวัสดีครับ {comp} เราคือ FriesGo Global ผู้ส่งออก {prod} ตรงจากโรงงานจีน.{ctx} ขออนุญาตส่งแคตตาล็อกและใบเสนอราคา FOB/CIF นะครับ?",
    my: "မင်္ဂလာပါ {comp} ခင်ဗျာ၊ ကျွန်ုပ်တို့ FriesGo Global မှ {prod} များကို တရုတ်စက်ရုံတိုက်ရိုက် ပံ့ပိုးပေးနေပါသည်။{ctx} ကက်တလောက်နှင့် FOB/CIF ဈေးနှုန်း ပေးပို့ပေးရမလားခင်ဗျာ?",
    ms: "Salam sejahtera {comp}, kami daripada FriesGo Global (pembekal terus kilang {prod} dari China).{ctx} Boleh kami kongsikan katalog & sebut harga FOB/CIF?",
    km: "សួស្តី {comp}, យើងខ្ញុំពី FriesGo Global (អ្នកផ្គត់ផ្គង់ {prod} ផ្ទាល់ពីរោងចក្រចិន)។{ctx} តើអាចផ្ញើកាតាឡុក និងតម្លៃ FOB/CIF ជូនបានទេ?",
    lo: "ສະບາຍດີ {comp}, ພວກເຮົາ FriesGo Global (ຜູ້ສະໜອງ {prod} ໂດຍກົງຈາກໂຮງງານຈີນ).{ctx} ຂໍອະນຸຍາດສົ່ງແຄັດຕາລັອກ ແລະ ລາຄາ FOB/CIF ໄດ້ບໍ່?",
    es: "Hola {comp}, somos FriesGo Global (proveedor directo de fábrica en China de {prod}).{ctx} ¿Podemos enviarle nuestro catálogo técnico y precios FOB/CIF?",
    pt: "Olá {comp}, somos a FriesGo Global (fornecedora direta de fábrica na China de {prod}).{ctx} Podemos enviar nosso catálogo técnico e cotação FOB/CIF?",
    fr: "Bonjour {comp}, ici FriesGo Global (fournisseur direct d'usine en Chine de {prod}).{ctx} Puis-je vous partager notre catalogue technique et un devis FOB/CIF ?",
    de: "Hallo {comp}, hier ist FriesGo Global (Direktlieferant ab Werk aus China für {prod}).{ctx} Dürfen wir Ihnen unseren Katalog und ein FOB/CIF-Angebot senden?",
    ru: "Здравствуйте, {comp}! Это FriesGo Global (прямые поставки с заводов Китая: {prod}).{ctx} Можем отправить каталог и расчёт цен FOB/CIF?",
    tr: "Merhaba {comp}, FriesGo Global'den ulaşıyorum (Çin'den doğrudan fabrika çıkışı {prod} tedarikçisi).{ctx} Teknik kataloğumuzu ve FOB/CIF fiyat teklifimizi paylaşabilir miyim?",
    it: "Salve {comp}, siamo FriesGo Global (fornitore diretto dalla Cina di {prod}).{ctx} Possiamo inviarVi il catalogo tecnico e una quotazione FOB/CIF?",
    pl: "Dzień dobry {comp}, tu FriesGo Global (bezpośredni dostawca z fabryk w Chinach: {prod}).{ctx} Czy możemy przesłać katalog i wycenę FOB/CIF?",
    nl: "Hallo {comp}, dit is FriesGo Global (fabrieksdirecte leverancier uit China voor {prod}).{ctx} Mogen wij onze catalogus en FOB/CIF-prijsopgave delen?",
    ro: "Bună ziua {comp}, suntem FriesGo Global (furnizor direct din fabrică China pentru {prod}).{ctx} Vă putem trimite catalogul și oferta FOB/CIF?",
    ja: "{comp}様、中国工業品サプライヤーのFriesGo Globalです（{prod}工場直送）。{ctx}カタログとFOB/CIF概算見積りをお送りしてもよろしいでしょうか？",
    ko: "안녕하세요 {comp} 담당자님, 중국 공장 직공급 FriesGo Global입니다({prod}).{ctx} 카탈로그와 FOB/CIF 견적서를 보내드려도 될까요?",
    bn: "হ্যালো {comp}, আমরা FriesGo Global (চীন থেকে সরাসরি ফ্যাক্টরি দামে {prod} সরবরাহকারী)।{ctx} আপনাকে ক্যাটালগ ও FOB/CIF কোটেশন পাঠাতে পারি?",
    ur: "السلام علیکم {comp}، ہم FriesGo Global (چین سے براہِ راست فیکٹری {prod} سپلائر) ہیں۔{ctx} کیا ہم کیٹلاگ اور FOB/CIF کوٹیشن بھیج سکتے ہیں؟",
    sw: "Habari {comp}, sisi ni FriesGo Global (wasambazaji wa moja kwa moja kutoka China wa {prod}).{ctx} Je, tunaweza kukutumia katalogi na bei ya FOB/CIF?",
    zh: "{comp} 您好，我们是 FriesGo Global（中国源头工厂直供：{prod}）。{ctx}方便发一份产品目录和 FOB/CIF 报价给您参考吗？"
  };

  function getLangMeta(lang) {
    var code = String(lang || "en").trim().toLowerCase().split("-")[0];
    return LANGUAGES[code] || LANGUAGES.en;
  }

  function detectCategory(rawProd) {
    var s = String(rawProd || "").trim();
    if (!s) return CATEGORIES[CATEGORIES.length - 1];
    for (var i = 0; i < CATEGORIES.length; i++) {
      if (CATEGORIES[i].pat.test(s)) return CATEGORIES[i];
    }
    return CATEGORIES[CATEGORIES.length - 1];
  }

  function localizeProduct(rawProd, lang) {
    var code = String(lang || "en").trim().toLowerCase().split("-")[0];
    var raw = String(rawProd || "").trim();
    if (!code || code === "en") return raw || "industrial equipment";
    var meta = LANGUAGES[code];
    if (!meta || !meta.cats) return raw || "industrial equipment";
    var cat = detectCategory(raw);
    return meta.cats[cat.id] || raw || "industrial equipment";
  }

  function buildDualTrackQueries(countryInput, prodRaw) {
    var info = router ? router.getCountry(countryInput) : { country: String(countryInput || ""), lang: "en", tld: "", gl: "", hub: "" };
    var lang = info.lang || "en";
    var meta = getLangMeta(lang);
    var cClean = String(info.country || countryInput || "").replace(/\s*\([^)]*\)/g, "").trim();
    if (cClean === "Hong Kong SAR") cClean = "Hong Kong";
    var glParam = info.gl ? ("&gl=" + encodeURIComponent(info.gl)) : "";
    var hlParam = meta.googleLang ? ("&hl=" + encodeURIComponent(meta.googleLang)) : "";
    var cleanTld = String(info.tld || "").replace(/^\.+/, "");
    var prodClean = String(prodRaw || "industrial valve").split(/\s+OR\s+/i)[0].replace(/"/g, "").trim() || "industrial valve";
    var nativeProd = localizeProduct(prodClean, lang);
    var siteClause = (cleanTld && cleanTld !== "com") ? ("site:" + cleanTld + " ") : "";

    var nativeDistQ = siteClause + '"' + nativeProd + '" (' + meta.dist + ') -job -careers -alibaba -amazon';
    var nativeEpcQ = siteClause + '"' + nativeProd + '" (' + meta.epc + ') -job -careers';
    var nativeFactoryQ = siteClause + '"' + nativeProd + '" (' + meta.factory + ') (' + meta.buy + ') -job -careers';

    return {
      country: cClean,
      lang: lang,
      langNameCn: meta.nameCn,
      langNative: meta.nameNative,
      isNonEnglish: lang !== "en",
      tld: cleanTld,
      gl: info.gl || "",
      nativeProd: nativeProd,
      nativeDistQuery: nativeDistQ,
      nativeEpcQuery: nativeEpcQ,
      nativeFactoryQuery: nativeFactoryQ,
      links: lang !== "en" ? [
        {
          label: "🗣️ [" + meta.nameNative + "] 本土经销商与批发商深挖" + (cleanTld && cleanTld !== "com" ? " (." + cleanTld + ")" : ""),
          url: "https://www.google.com/search?q=" + encodeURIComponent(nativeDistQ) + glParam + hlParam,
          track: "native_dist"
        },
        {
          label: "🏛️ [" + meta.nameNative + "] 本土招标与工程承包商深挖",
          url: "https://www.google.com/search?q=" + encodeURIComponent(nativeEpcQ) + glParam + hlParam,
          track: "native_epc"
        }
      ] : []
    };
  }

  function buildMapsLocalQuery(countryInput, city, rawKw, useLocalLang) {
    var info = router ? router.getCountry(countryInput) : { country: String(countryInput || ""), lang: "en" };
    var cClean = String(info.country || countryInput || "").replace(/\s*\([^)]*\)/g, "").trim();
    var lang = info.lang || "en";
    var meta = getLangMeta(lang);
    var kw = String(rawKw || "industrial distributor").trim();
    var cityClean = String(city || "").trim();
    if (!useLocalLang || lang === "en") {
      return {
        textQuery: (kw + " " + cityClean + " " + cClean).trim(),
        languageCode: "",
        localizedKw: kw,
        lang: "en",
        usedLocal: false
      };
    }
    var nativeProd = localizeProduct(kw, lang);
    // Keep city + country clean so Google Places anchors geographically, while product query & languageCode use native script
    var textQuery = (nativeProd + " " + (cityClean || info.hub || cClean) + " " + cClean).replace(/\s+/g, " ").trim();
    return {
      textQuery: textQuery,
      languageCode: meta.googleLang || lang,
      localizedKw: nativeProd,
      lang: lang,
      langNameCn: meta.nameCn,
      usedLocal: true
    };
  }

  function buildWhatsAppDirectLink(rawPhone, countryInput, opts) {
    opts = opts || {};
    var ph = router
      ? router.normalizePhoneForWhatsApp(rawPhone, countryInput)
      : { ok: false, digits: "", formatted: "", autoAddedCc: false, waUrl: "" };
    var info = router ? router.getCountry(countryInput) : { country: String(countryInput || ""), lang: "en" };
    var lang = opts.lang || info.lang || "en";
    var meta = getLangMeta(lang);
    var comp = String(opts.company || "").trim() || "your team";
    var prod = localizeProduct(opts.product || "industrial valves, pumps & equipment", lang);
    var ctx = opts.projectTitle ? (" (" + String(opts.projectTitle).slice(0, 60) + ")") : "";
    var tpl = WA_TEMPLATES[lang] || WA_TEMPLATES.en;
    var msg = tpl
      .replace(/\{comp\}/g, comp)
      .replace(/\{prod\}/g, prod)
      .replace(/\{ctx\}/g, ctx);
    var waUrl = ph.ok ? ("https://wa.me/" + ph.digits + "?text=" + encodeURIComponent(msg)) : "";
    return {
      ok: ph.ok,
      digits: ph.digits,
      formatted: ph.formatted,
      autoAddedCc: ph.autoAddedCc,
      lang: lang,
      langNameCn: meta.nameCn,
      msg: msg,
      waUrl: waUrl
    };
  }

  function getEmailTemplate(lang, type) {
    var code = String(lang || "en").trim().toLowerCase().split("-")[0];
    var bucket = EXTRA_EMAIL_TPL[code];
    if (!bucket) return null;
    if (type === "first" && bucket.first) return bucket.first;
    if (type === "followup" && bucket.followup) return bucket.followup;
    if (type === "wa" && WA_TEMPLATES[code]) {
      return {
        sub: "",
        body: WA_TEMPLATES[code].replace(/\{ctx\}/g, "")
      };
    }
    return null;
  }

  function getDefaultHook(lang) {
    var code = String(lang || "en").trim().toLowerCase().split("-")[0];
    return (EXTRA_EMAIL_TPL[code] && EXTRA_EMAIL_TPL[code].hook) || "";
  }

  function getSoftOptOut(lang) {
    var code = String(lang || "en").trim().toLowerCase().split("-")[0];
    return (EXTRA_EMAIL_TPL[code] && EXTRA_EMAIL_TPL[code].optOut) || "";
  }

  function getAwardCongrats(lang, comp, projShort, amtNote) {
    var code = String(lang || "en").trim().toLowerCase().split("-")[0];
    var tpl = EXTRA_EMAIL_TPL[code] && EXTRA_EMAIL_TPL[code].award;
    if (!tpl) return "";
    return tpl
      .replace(/\{comp\}/g, comp || "your company")
      .replace(/\{proj\}/g, projShort || "the recent project")
      .replace(/\{amt\}/g, amtNote || "");
  }

  function listLanguageOptions() {
    return Object.keys(LANGUAGES).map(function (code) {
      return {
        code: code,
        nameCn: LANGUAGES[code].nameCn,
        nameNative: LANGUAGES[code].nameNative,
        rtl: LANGUAGES[code].rtl
      };
    });
  }

  var api = {
    VERSION: "4.0.0-phase1",
    CATEGORIES: CATEGORIES,
    LANGUAGES: LANGUAGES,
    WA_TEMPLATES: WA_TEMPLATES,
    STATS: {
      totalLanguages: Object.keys(LANGUAGES).length,
      totalCategories: CATEGORIES.length
    },
    getLangMeta: getLangMeta,
    detectCategory: detectCategory,
    localizeProduct: localizeProduct,
    buildDualTrackQueries: buildDualTrackQueries,
    buildMapsLocalQuery: buildMapsLocalQuery,
    buildWhatsAppDirectLink: buildWhatsAppDirectLink,
    getEmailTemplate: getEmailTemplate,
    getDefaultHook: getDefaultHook,
    getSoftOptOut: getSoftOptOut,
    getAwardCongrats: getAwardCongrats,
    listLanguageOptions: listLanguageOptions
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.FG_I18N_CATALOG = api;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
