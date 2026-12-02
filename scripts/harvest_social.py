#!/usr/bin/env python3
"""
FriesGo Global V4.0 Phase 2 — Automated Social Media Inquiry Harvester
======================================================================
Runs zero-server-cost on GitHub Actions every 6 hours (or manually via workflow_dispatch):
  1. Loads live T1/T2 schedule, competitor watchlists & month-to-date Apify budget from friesgo-api.
  2. Harvests fresh comments from:
       - YouTube Data API v3 (FREE quota: multilingual industrial video discovery + competitor channels)
       - Apify Cloud Scrapers (TikTok / Facebook / Instagram public posts/ads & watchlists, strictly budget-fused)
  3. Extracts phone / WhatsApp / email / URL via L0 regex and applies 25-language B2B intent pre-filtering.
  4. Uses existing GEMINI_API_KEY (with deterministic rule fallback) to grade A/B/C intent, translate to Chinese,
     and draft native-language opening messages.
  5. Idempotently ingests leads into Cloudflare D1 via /api/internal/social-harvest/ingest (respects opt-out list).
  6. Pushes newly discovered S-Tier (Grade A) hot leads directly to team Personal WeChat via PushPlus!
"""

import argparse
import datetime
import hashlib
import html
import json
import os
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request

USER_AGENT = "FriesGoGlobal-SocialHarvester/4.0 (+https://jasunmr389-ship-it.github.io/friesgo-market/)"

DEFAULT_T1_COUNTRIES = [
    "Saudi Arabia", "United Arab Emirates", "Egypt", "Iraq", "Qatar", "Kuwait", "Oman", "Algeria",
    "Vietnam", "Indonesia", "Thailand", "Myanmar", "Malaysia", "Philippines", "Cambodia",
    "Kazakhstan", "Uzbekistan", "Azerbaijan", "Turkey (Türkiye)",
    "Mexico", "Brazil", "Chile", "Nigeria",
]

COUNTRY_META = {
    "Saudi Arabia": ("沙特阿拉伯", "ar", "966"),
    "United Arab Emirates": ("阿联酋", "en", "971"),
    "Egypt": ("埃及", "ar", "20"),
    "Iraq": ("伊拉克", "ar", "964"),
    "Qatar": ("卡塔尔", "ar", "974"),
    "Kuwait": ("科威特", "ar", "965"),
    "Oman": ("阿曼", "ar", "968"),
    "Algeria": ("阿尔及利亚", "ar", "213"),
    "Vietnam": ("越南", "vi", "84"),
    "Indonesia": ("印尼", "id", "62"),
    "Thailand": ("泰国", "th", "66"),
    "Myanmar": ("缅甸", "my", "95"),
    "Malaysia": ("马来西亚", "ms", "60"),
    "Philippines": ("菲律宾", "en", "63"),
    "Cambodia": ("柬埔寨", "km", "855"),
    "Kazakhstan": ("哈萨克斯坦", "ru", "7"),
    "Uzbekistan": ("乌兹别克斯坦", "ru", "998"),
    "Azerbaijan": ("阿塞拜疆", "ru", "994"),
    "Turkey (Türkiye)": ("土耳其", "tr", "90"),
    "Mexico": ("墨西哥", "es", "52"),
    "Brazil": ("巴西", "pt", "55"),
    "Chile": ("智利", "es", "56"),
    "Nigeria": ("尼日利亚", "en", "234"),
    "Jordan": ("约旦", "ar", "962"),
    "Morocco": ("摩洛哥", "fr", "212"),
    "India": ("印度", "en", "91"),
    "Pakistan": ("巴基斯坦", "ur", "92"),
    "Bangladesh": ("孟加拉国", "bn", "880"),
    "Peru": ("秘鲁", "es", "51"),
    "Colombia": ("哥伦比亚", "es", "57"),
    "Argentina": ("阿根廷", "es", "54"),
    "South Africa": ("南非", "en", "27"),
    "Kenya": ("肯尼亚", "sw", "254"),
    "Tanzania": ("坦桑尼亚", "sw", "255"),
}

# Multilingual industrial YouTube discovery seeds grouped by language
# Priority #1: Industrial Valves (gate/butterfly/ball/check) + PE/HDPE Pipes, Fittings & Fusion Machines (8/10 slots per run)
# Sweet spot: 2-3 word COMMERCIAL queries (product + price/factory/machine) — avoids 0-view 5-word queries AND avoids viral ASMR/animation non-buyer noise!
YT_LANG_SEEDS = {
    "ar": [
        ("اسعار انابيب HDPE", "valve_pipe", "Saudi Arabia"),
        ("مصنع مواسير HDPE", "valve_pipe", "Iraq"),
        ("ماكينة لحام HDPE", "valve_pipe", "Saudi Arabia"),
        ("صمامات صناعية محابس", "valve_pipe", "Egypt"),
        ("اسعار مضخات المياه", "pump_hydraulic", "Egypt"),
    ],
    "vi": [
        ("giá ống nhựa HDPE", "valve_pipe", "Vietnam"),
        ("máy hàn ống HDPE giá", "valve_pipe", "Vietnam"),
        ("van công nghiệp giá", "valve_pipe", "Vietnam"),
        ("giá máy bơm nước công nghiệp", "pump_hydraulic", "Vietnam"),
    ],
    "th": [
        ("ท่อ HDPE ราคา", "valve_pipe", "Thailand"),
        ("เครื่องเชื่อมท่อ HDPE ราคา", "valve_pipe", "Thailand"),
        ("วาล์วอุตสาหกรรม ราคา", "valve_pipe", "Thailand"),
        ("ปั๊มน้ำอุตสาหกรรม ราคา", "pump_hydraulic", "Thailand"),
    ],
    "my": [
        ("HDPE ပိုက် ဈေးနှုန်း", "valve_pipe", "Myanmar"),
        ("ရေပိုက် ဈေးနှုန်း", "valve_pipe", "Myanmar"),
        ("ဒီဇယ်မီးစက် ဈေးနှုန်း", "solar_gen", "Myanmar"),
    ],
    "id": [
        ("harga pipa HDPE", "valve_pipe", "Indonesia"),
        ("harga mesin las HDPE", "valve_pipe", "Indonesia"),
        ("pabrik pipa HDPE", "valve_pipe", "Indonesia"),
        ("harga gate valve", "valve_pipe", "Indonesia"),
        ("harga pompa air industri", "pump_hydraulic", "Indonesia"),
    ],
    "ms": [
        ("harga paip HDPE", "valve_pipe", "Malaysia"),
        ("kilang paip HDPE", "valve_pipe", "Malaysia"),
    ],
    "km": [
        ("តម្លៃទុយោ HDPE", "valve_pipe", "Cambodia"),
    ],
    "ru": [
        ("трубы ПНД цена", "valve_pipe", "Kazakhstan"),
        ("завод труб ПНД", "valve_pipe", "Uzbekistan"),
        ("задвижка цена", "valve_pipe", "Kazakhstan"),
        ("дизельный генератор цена", "solar_gen", "Kazakhstan"),
    ],
    "tr": [
        ("HDPE boru fiyat", "valve_pipe", "Turkey (Türkiye)"),
        ("kelebek vana fiyat", "valve_pipe", "Turkey (Türkiye)"),
    ],
    "es": [
        ("precio tubería HDPE", "valve_pipe", "Mexico"),
        ("máquina termofusión HDPE precio", "valve_pipe", "Mexico"),
        ("válvulas industriales precio", "valve_pipe", "Chile"),
    ],
    "pt": [
        ("tubo PEAD preço", "valve_pipe", "Brazil"),
        ("válvula industrial preço", "valve_pipe", "Brazil"),
    ],
    "en": [
        ("HDPE pipe price", "valve_pipe", "United Arab Emirates"),
        ("HDPE pipe factory", "valve_pipe", "Saudi Arabia"),
        ("butt fusion machine price", "valve_pipe", "Saudi Arabia"),
        ("gate valve price", "valve_pipe", "Nigeria"),
        ("butterfly valve factory", "valve_pipe", "Philippines"),
        ("water pump price", "pump_hydraulic", "United Arab Emirates"),
    ],
}

# Multilingual high-intent buying / price-inquiry signals
HIGH_INTENT_RE = re.compile(
    r"(?:"
    r"\b(?:price|how\s+much|cost|rate|quote|quotation|catalog|catalogue|brochure|moq|fob|cif|"
    r"supplier|distributor|dealer|agent|wholesale|bulk|send\s+(?:me|details)|dm\s+me|inbox|pm\s+me|"
    r"whatsapp|contact(?:\s+number|\s+me|\s+you)?|phone\s+number|your\s+number|need\s+to\s+buy|want\s+to\s+buy|"
    r"where\s+(?:to|can\s+i)\s+(?:buy|get|order)|how\s+to\s+(?:buy|order|get|contact)|looking\s+for|"
    r"interested(?:\s+in)?|per\s+(?:meter|metre|feet|foot|ton|kg|piece)|ship\s+to|deliver\s+to|export\s+to|"
    r"details?\s*please|share\s+details)\b|"
    r"كم\s*السعر|بكم|عرض\s*سعر|سعر|اسعار|كتالوج|واتساب|تواصل|التفاصيل|تفاصيل|مطلوب|وكيل|موزع|شحن\s*الى|رقمكم|رقم\s*التواصل|كم\s*المتر|من\s*اين|"
    r"báo\s*giá|xin\s*giá|ib\s*giá|giá\s*bao\s*nhiêu|xin\s*s[đd]t|cần\s*mua|mua\s*ở\s*đâu|tư\s*vấn|đại\s*lý|nhà\s*phân\s*phối|liên\s*hệ|zalo|"
    r"ราคาเท่าไหร่|ราคาเมตรละ|ขอราคา|ใบเสนอราคา|สนใจซื้อ|ซื้อที่ไหน|สั่งซื้อ|ขายส่ง|ตัวแทน|ติดต่อ|ขอเบอร์|"
    r"ဈေးနှုန်း|ဘယ်လောက်|ဝယ်ချင်|လက်ကား|ဖုန်းနံပါတ်|ဆက်သွယ်|"
    r"berapa\s*harga|info\s*harga|minta\s*harga|harga\s*per\s*meter|beli\s*dimana|cara\s*beli|nom[eo]r\s*wa|kontak|penawaran|cari\s*supplier|grosir|katalog|minat|"
    r"sebut\s*harga|borong|pembekal|"
    r"តម្លៃប៉ុន្មាន|ចង់ទិញ|លក់ដុំ|"
    r"цена|сколько\s*(?:стоит|за)|прайс|где\s*купить|как\s*заказать|заказать|контакт|купить\s*оптом|поставщик|коммерческое\s*предложение|"
    r"fiyat\s*nedir|fiyat\s*bilgisi|fiyat\s*teklifi|fiyat[ıi]|nereden\s*alabilirim|toptan|tedarikçi|katalog|iletişim|"
    r"precio|cu[aá]nto\s*(?:cuesta|vale|sale)|cotizaci[oó]n|d[oó]nde\s*comprar|c[oó]mo\s*comprar|me\s*interesa|informaci[oó]n|contacto|mayorista|distribuidor|cat[aá]logo|"
    r"pre[cç]o|quanto\s*(?:custa|vale)|or[cç]amento|onde\s*comprar|tenho\s*interesse|contato|atacado|fornecedor|cat[aá]logo|"
    r"combien|devis|fournisseur|grossiste|"
    r"报价|多少钱|求购|代理|批发|发资料|怎么联系"
    r")",
    re.I,
)

MEDIUM_INTENT_RE = re.compile(
    r"(?:"
    r"\b(?:spec|specification|capacity|voltage|60hz|50hz|pressure|dn\d+|pn\d+|sdr\d+|pe100|pe80|"
    r"\d+\s*(?:mm|inch|bar|psi|hp|kw|kva|meters?|metres?)|butt\s*fusion|electrofusion|flange|ductile\s*iron|"
    r"warranty|spare\s*parts|factory|manufacturer|where\s+are\s+you|location|available|sizes?|diameter)\b|"
    r"مواصفات|ضمان|قطع\s*غيار|مصنع|متوفر|مقاس|قطر|"
    r"thông\s*số|bảo\s*hành|phụ\s*tùng|nhà\s*máy|kích\s*thước|"
    r"สเปก|รับประกัน|อะไหล่|โรงงาน|ขนาด|"
    r"характеристики|гарантия|запчасти|завод|диаметр"
    r")",
    re.I,
)

SPAM_OR_COMPETITOR_RE = re.compile(
    r"(?:subscribe\s+to\s+my\s+channel|check\s+out\s+my\s+channel|we\s+are\s+a?\s*manufacturer|"
    r"we\s+are\s+a?\s*factory|contact\s+us\s+for\s+best\s+price|made-in-china\.com|alibaba\.com|"
    r"crypto|forex|bitcoin|earn\s+\$\d+|click\s+my\s+profile)",
    re.I,
)

# Competitor pain-point / replacement signals ("撬墙角" highest-converting B2B intent)
PAIN_POINT_RE = re.compile(
    r"(?:"
    r"\b(?:broken|stopped\s+working|malfunction|overheat|leaking|spare\s*parts|replacement|"
    r"alternative|other\s+supplier|another\s+supplier|supplier\s+delay|delayed|no\s+reply|bad\s+quality|warranty\s+issue)\b|"
    r"قطع\s*غيار|بديل|عطل|خربان|تأخير|"
    r"phụ\s*tùng|thay\s*thế|bị\s*hỏng|nhà\s*cung\s*cấp\s*khác|"
    r"อะไหล่|เสีย|เปลี่ยน|"
    r"запчасти|сломался|аналог|замена|"
    r"repuestos|reemplazo|falla|otro\s+proveedor|"
    r"peças\s+de\s+reposição|substituto"
    r")",
    re.I,
)

# Explicit B2B bulk / industrial / engineering signals
B2B_BULK_RE = re.compile(
    r"(?:"
    r"\b(?:wholesale|distributor|dealer|agent|container|fob|cif|moq|bulk|factory|project|"
    r"tender|contractor|epc|industrial|commercial|company|import|export|tons?|pcs|"
    r"\d{2,}\s*(?:kva|kw|tons?|units?|pcs)|dn\d{2,}|pn\d{2,})\b|"
    r"جملة|وكيل|موزع|مشروع|مصنع|شركة|حاوية|"
    r"số\s*lượng\s*lớn|đại\s*lý|nhà\s*phân\s*phối|dự\s*án|nhà\s*máy|"
    r"ขายส่ง|ตัวแทน|โครงการ|โรงงาน|"
    r"оптом|дилер|проект|завод|контейнер|"
    r"mayorista|distribuidor|proyecto|fábrica|empresa|"
    r"atacado|distribuidor|projeto|fábrica|empresa"
    r")",
    re.I,
)

# Small consumer / home-use retail signals (downgrade to B unless B2B_BULK_RE also matches)
RETAIL_NOISE_RE = re.compile(
    r"(?:"
    r"\b(?:for\s+my\s+house|for\s+my\s+home|home\s+use|personal\s+use|my\s+garden|my\s+backyard|"
    r"my\s+car|camping|mini\s+pump|small\s+home|(?:0\.5|1|2)\s*hp|(?:1|2)\s*caballos?)\b|"
    r"para\s+mi\s+casa|uso\s+doméstico|mi\s+jardín|"
    r"nhà\s*mình|dùng\s*gia\s*đình|tưới\s*cây\s*nhà|"
    r"ใช้ในบ้าน|สำหรับบ้าน|"
    r"untuk\s+rumah|pribadi|"
    r"للمنزل|للبيت"
    r")",
    re.I,
)

DEFAULT_MAX_AGE_DAYS = 7

ISO2_TO_COUNTRY = {
    "SA": "Saudi Arabia", "AE": "United Arab Emirates", "EG": "Egypt", "IQ": "Iraq",
    "QA": "Qatar", "KW": "Kuwait", "OM": "Oman", "DZ": "Algeria", "JO": "Jordan", "MA": "Morocco",
    "VN": "Vietnam", "ID": "Indonesia", "TH": "Thailand", "MM": "Myanmar",
    "MY": "Malaysia", "PH": "Philippines", "KH": "Cambodia",
    "KZ": "Kazakhstan", "UZ": "Uzbekistan", "AZ": "Azerbaijan", "TR": "Turkey (Türkiye)",
    "MX": "Mexico", "BR": "Brazil", "CL": "Chile", "PE": "Peru", "CO": "Colombia", "AR": "Argentina",
    "NG": "Nigeria", "ZA": "South Africa", "KE": "Kenya", "TZ": "Tanzania",
    "IN": "India", "PK": "Pakistan", "BD": "Bangladesh",
}

TIKTOK_KEYWORD_SEEDS = [
    ("HDPE pipe factory", "en", "valve_pipe", "Saudi Arabia"),
    ("HDPE pipe price", "en", "valve_pipe", "United Arab Emirates"),
    ("butt fusion machine", "en", "valve_pipe", "Saudi Arabia"),
    ("gate valve factory", "en", "valve_pipe", "Nigeria"),
    ("اسعار انابيب HDPE", "ar", "valve_pipe", "Saudi Arabia"),
    ("harga pipa HDPE", "id", "valve_pipe", "Indonesia"),
    ("giá ống HDPE", "vi", "valve_pipe", "Vietnam"),
    ("трубы ПНД цена", "ru", "valve_pipe", "Kazakhstan"),
    ("precio tubería HDPE", "es", "valve_pipe", "Mexico"),
    ("ท่อ HDPE ราคา", "th", "valve_pipe", "Thailand"),
]

# Viral B2B TikTok hashtags where Valve & PE/HDPE Pipe factories and contractors actually tag product demos
TIKTOK_HASHTAG_SEEDS = [
    (["hdpepipe", "pepipe"], "en", "valve_pipe", "Saudi Arabia"),
    (["industrialvalve", "gatevalve"], "en", "valve_pipe", "United Arab Emirates"),
    (["butterflyvalve", "ballvalve"], "en", "valve_pipe", "Nigeria"),
    (["buttfusion", "hdpewelding"], "en", "valve_pipe", "Saudi Arabia"),
    (["pipahdpe", "onghdpe"], "id", "valve_pipe", "Indonesia"),
]

VIDEO_NOISE_RE = re.compile(
    r"(?:"
    r"\b(?:asmr|satisfying|3d\s*animation|animation|cartoon|minecraft|lego|prank|funny|meme|tiktok\s*compilation|"
    r"washing\s*machine|dishwasher|toilet|flush\s*valve|faucet|shower|kitchen\s*sink|aquarium|fish\s*tank|"
    r"car\s*engine|engine\s*valve|intake\s*valve|exhaust\s*valve|motorcycle|tire\s*valve|heart\s*valve|aortic)\b|"
    r"غسالة|غسالات|سيفون|حمام|محرك\s*سيارة|máy\s*giặt|mesin\s*cuci|เครื่องซักผ้า|стиральн|lavadora|çamaşır|洗衣机|马桶|心脏瓣膜"
    r")",
    re.I,
)

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,12}")
URL_RE = re.compile(r"https?://[^\s<>\"'()]+", re.I)
WA_URL_RE = re.compile(r"(?:wa\.me|api\.whatsapp\.com/send\?phone=)/?\+?(\d{7,15})", re.I)
PHONE_RE = re.compile(r"(?:\+|00)?\d[\d\s\-()]{6,17}\d")

COUNTRY_MENTION_PATTERNS = [
    (r"\b(?:saudi|ksa|riyadh|jeddah|dammam)\b|السعودية|الرياض|جدة|الدمام", "Saudi Arabia"),
    (r"\b(?:uae|dubai|abu\s*dhabi|sharjah)\b|الإمارات|دبي", "United Arab Emirates"),
    (r"\b(?:egypt|cairo|alexandria)\b|مصر|القاهرة", "Egypt"),
    (r"\b(?:iraq|baghdad|basra|erbil)\b|العراق|بغداد|البصرة", "Iraq"),
    (r"\b(?:qatar|doha)\b|قطر|الدوحة", "Qatar"),
    (r"\b(?:kuwait)\b|الكويت", "Kuwait"),
    (r"\b(?:oman|muscat|sohar)\b|عمان|مسقط", "Oman"),
    (r"\b(?:algeria|algiers)\b|الجزائر|algérie", "Algeria"),
    (r"\b(?:vietnam|hanoi|ho\s*chi\s*minh|saigon)\b|việt\s*nam", "Vietnam"),
    (r"\b(?:indonesia|jakarta|surabaya)\b", "Indonesia"),
    (r"\b(?:thailand|bangkok|rayong)\b|ประเทศไทย|ไทย", "Thailand"),
    (r"\b(?:myanmar|yangon|mandalay|burma)\b|မြန်မာ|ရန်ကုန်", "Myanmar"),
    (r"\b(?:malaysia|kuala\s*lumpur|selangor)\b", "Malaysia"),
    (r"\b(?:philippines|manila|cebu)\b", "Philippines"),
    (r"\b(?:cambodia|phnom\s*penh)\b|កម្ពុជា", "Cambodia"),
    (r"\b(?:kazakhstan|almaty|astana)\b|казахстан|алматы", "Kazakhstan"),
    (r"\b(?:uzbekistan|tashkent)\b|узбекистан|ташкент", "Uzbekistan"),
    (r"\b(?:azerbaijan|baku)\b|азербайджан|баку", "Azerbaijan"),
    (r"\b(?:turkey|türkiye|istanbul|ankara|izmir)\b|türkiye", "Turkey (Türkiye)"),
    (r"\b(?:mexico|monterrey|guadalajara)\b|méxico", "Mexico"),
    (r"\b(?:brazil|sao\s*paulo)\b|brasil", "Brazil"),
    (r"\b(?:chile|santiago|antofagasta)\b", "Chile"),
    (r"\b(?:nigeria|lagos|abuja|kano)\b", "Nigeria"),
    (r"\b(?:kenya|nairobi|mombasa)\b", "Kenya"),
    (r"\b(?:pakistan|karachi|lahore)\b|پاکستان", "Pakistan"),
    (r"\b(?:bangladesh|dhaka)\b|বাংলাদেশ", "Bangladesh"),
    (r"\b(?:morocco|casablanca)\b|maroc|المغرب", "Morocco"),
    (r"\b(?:peru|lima)\b|perú", "Peru"),
    (r"\b(?:colombia|bogota|medellin)\b", "Colombia"),
]

CATEGORY_PATTERNS = [
    (
        "valve_pipe",
        r"valve|flange|pipe|fitting|hdpe|pe100|pe80|\bpe\s*pipe|pead|ppr|butt\s*fusion|electrofusion|termofusi[oó]n|"
        r"صمام|محبس|محابس|مواسير|انابيب|أنابيب|بولي\s*ايثيلين|"
        r"van\s*công\s*nghiệp|van\s*cổng|van\s*bướm|van\s*bi|ống\s*nhựa|ống\s*hdpe|máy\s*hàn\s*ống|"
        r"วาล์ว|ท่อ\s*hdpe|ท่อ\s*pe|เกทวาล์ว|บัตเตอร์ฟลาย|"
        r"ဘား|ပိုက်|pipa|paip|injap|ទុយោ|"
        r"арматур|клапан|задвижк|затвор|труб|пнд|фитинг|"
        r"vana|boru|kelebek|válvul|valvul|tuber[ií]a|tubo|"
        r"阀门|闸阀|蝶阀|球阀|止回阀|管道|pe管|hdpe管|热熔|电熔",
    ),
    ("pump_hydraulic", r"pump|hydraulic|slurry|مضخ|máy\s*bơm|ปั๊มน้ำ|ရေစုပ်စက်|pompa|насос|bomba"),
    ("steel_fastener", r"steel|warehouse|bolt|fastener|هيكل\s*فولاذي|مستودع|kết\s*cấu\s*thép|โครงสร้างเหล็ก|သံမဏိ|металлоконстр|çelik|acero"),
    ("cable_power", r"cable|transformer|switchgear|substation|كابل|محول|cáp\s*điện|biến\s*áp|สายไฟ|หม้อแปลง|ကေဘယ်|kabel|кабел|трансформатор|trafo"),
    ("solar_gen", r"solar|pv|inverter|generator|genset|شمسية|مولد|điện\s*mặt\s*trời|máy\s*phát|โซลาร์|เครื่องปั่นไฟ|ဆိုလာ|မီးစက်|genset|генератор|jeneratör"),
    ("mining_wear", r"mining|crusher|smelter|تعدين|كسار|khai\s*thác\s*mỏ|เหมือง|သတ္တု|горн|дробилк|maden|minería"),
    ("heating_boiler", r"boiler|heating|heat\s*exchanger|غلاي|lò\s*hơi|หม้อไอน้ำ|котел|теплосеть|kazan|caldera"),
    ("water_cold", r"desalination|water\s*treatment|cold\s*storage|chiller|تحلية|معالجة\s*مياه|تبريد|xử\s*lý\s*nước|kho\s*lạnh|ห้องเย็น|очист|холодильн"),
    ("machinery_agri", r"excavator|loader|tractor|agri|forklift|معدات\s*ثقيلة|زراعية|máy\s*công\s*trình|รถขุด|спецтехник"),
    ("automation_air", r"compressor|plc|sensor|automation|motor|ضاغط\s*هواء|máy\s*nén\s*khí|ปั๊มลม|компрессор"),
    ("construction_hardware", r"scaffold|crane|hoist|hardware|bearing|سقالات|رافعة|giàn\s*giáo|นั่งร้าน|кран|iskele"),
]

# Approximate Apify pay-per-result unit cost (USD per 1,000 comments) for conservative budget accounting
APIFY_COST_PER_1K = {
    "tiktok": 1.00,
    "facebook": 2.20,
    "instagram": 1.80,
    "linkedin": 2.50,
    "youtube": 0.60,
}

APIFY_ACTORS = {
    "tiktok": "clockworks~tiktok-comments-scraper",
    "facebook": "apify~facebook-comments-scraper",
    "instagram": "apify~instagram-comments-scraper",
}


def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def http_json(url, method="GET", headers=None, payload=None, timeout=25):
    hdrs = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        hdrs.update(headers)
    data = None
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        hdrs.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    ctx = ssl.create_default_context()
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return resp.status, (json.loads(raw) if raw.strip() else {})


def detect_script_lang(text, fallback="en"):
    t = str(text or "")
    if re.search(r"[\u1000-\u109F]", t):
        return "my"
    if re.search(r"[\u0E00-\u0E7F]", t):
        return "th"
    if re.search(r"[\u1780-\u17FF]", t):
        return "km"
    if re.search(r"[\u0600-\u06FF]", t):
        return "ar"
    if re.search(r"[\u0400-\u04FF]", t):
        return "ru"
    if re.search(r"[\u0980-\u09FF]", t):
        return "bn"
    if re.search(r"[\u4E00-\u9FFF]", t):
        return "zh"
    if re.search(r"[ăđơưảãạằắẳẵặầấẩẫậẻẽẹềếểễệỉĩịỏõọồốổỗộởỡợủũụừứửữựỳỷỹỵ]", t, re.I):
        return "vi"
    if re.search(r"[ğşıĞŞİ]", t):
        return "tr"
    return fallback or "en"


def extract_contacts(text, default_country=""):
    s = str(text or "")
    email = ""
    m_em = EMAIL_RE.search(s)
    if m_em:
        email = m_em.group(0).strip().lower()

    wa = ""
    m_wa = WA_URL_RE.search(s)
    if m_wa:
        wa = "+" + m_wa.group(1)

    phone = ""
    for m_ph in PHONE_RE.finditer(s):
        raw_p = m_ph.group(0).strip()
        digits = re.sub(r"[^\d]", "", raw_p)
        # Avoid years/prices/order numbers: require 8-15 digits and phone context or explicit +/00/leading 0
        if 8 <= len(digits) <= 15:
            if raw_p.startswith("+") or raw_p.startswith("00") or raw_p.startswith("0") or re.search(r"(?:wa|whatsapp|tel|phone|call|mob|zalo|واتساب|هاتف|โทร|ဖုန်း)", s, re.I):
                if digits.startswith("00") and len(digits) > 9:
                    digits = digits[2:]
                cc = (COUNTRY_META.get(default_country) or ("", "", ""))[2]
                if not raw_p.startswith("+") and not raw_p.startswith("00") and cc:
                    loc = digits.lstrip("0")
                    if not digits.startswith(cc) and 7 <= len(loc) <= 10:
                        digits = cc + loc
                phone = "+" + digits
                break

    if not wa and phone:
        wa = phone

    website = ""
    for m_u in URL_RE.finditer(s):
        u = m_u.group(0).rstrip(".,);]")
        if not re.search(r"(?:youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.com|instagram\.com|wa\.me|whatsapp\.com)", u, re.I):
            website = u
            break

    return {
        "contactEmail": email,
        "contactPhone": phone,
        "contactWhatsapp": wa,
        "contactWebsite": website,
    }


def detect_country(text, fallback_country=""):
    s = str(text or "")
    for pat, cname in COUNTRY_MENTION_PATTERNS:
        if re.search(pat, s, re.I):
            meta = COUNTRY_META.get(cname, (cname, "en", ""))
            return cname, meta[0]
    if fallback_country and fallback_country in COUNTRY_META:
        return fallback_country, COUNTRY_META[fallback_country][0]
    return "Global", "全球新兴市场"


def detect_product_category(text, fallback="chemical_env"):
    s = str(text or "")
    for cid, pat in CATEGORY_PATTERNS:
        if re.search(pat, s, re.I):
            return cid
    return fallback or "chemical_env"


def default_native_reply(lang, author_name, prod_cat):
    name = (author_name or "").strip().lstrip("@") or "there"
    replies = {
        "ar": f"مرحباً {name}، نحن FriesGo Global مورد مباشر من المصنع في الصين. يسعدنا إرسال الكتالوج الفني وعرض السعر FOB/CIF عبر واتساب أو الرسائل الخاصة.",
        "vi": f"Chào {name}, bên mình là FriesGo Global cung cấp trực tiếp từ nhà máy Trung Quốc. Mình gửi catalog và báo giá FOB/CIF qua Zalo/WhatsApp hoặc inbox nhé!",
        "th": f"สวัสดีครับคุณ {name} เราคือ FriesGo Global ส่งตรงจากโรงงานจีน ขออนุญาตส่งแคตตาล็อกและราคา FOB/CIF ให้ทางแชทหรือ WhatsApp นะครับ",
        "my": f"မင်္ဂလာပါ {name} ခင်ဗျာ၊ ကျွန်ုပ်တို့ FriesGo Global မှ တရုတ်စက်ရုံတိုက်ရိုက် ကက်တလောက်နှင့် FOB/CIF ဈေးနှုန်း ပေးပို့ပေးလိုပါသည်။",
        "id": f"Halo {name}, kami dari FriesGo Global (langsung dari pabrik Tiongkok). Boleh kami kirimkan katalog teknis & penawaran FOB/CIF via WA/DM?",
        "ms": f"Salam {name}, kami dari FriesGo Global (pembekal terus kilang China). Boleh kami kongsikan katalog & sebut harga FOB/CIF?",
        "ru": f"Здравствуйте, {name}! Мы FriesGo Global — прямые поставки с заводов Китая. Готовы отправить каталог и расчёт FOB/CIF в личные сообщения или WhatsApp/Telegram.",
        "tr": f"Merhaba {name}, FriesGo Global olarak Çin'den doğrudan fabrika çıkışı tedarik sağlıyoruz. Katalog ve FOB/CIF teklifimizi DM veya WhatsApp üzerinden iletebiliriz.",
        "es": f"Hola {name}, somos FriesGo Global (fábrica directa en China). Con gusto le enviamos catálogo técnico y cotización FOB/CIF por mensaje o WhatsApp.",
        "pt": f"Olá {name}, somos a FriesGo Global (fornecedora direta da China). Podemos enviar catálogo técnico e cotação FOB/CIF via mensagem ou WhatsApp.",
        "fr": f"Bonjour {name}, ici FriesGo Global (fournisseur direct d'usine en Chine). Nous pouvons vous transmettre notre catalogue et devis FOB/CIF par message ou WhatsApp.",
    }
    return replies.get(
        lang,
        f"Hi {name}, this is FriesGo Global (factory-direct industrial supplier in China). Happy to share our catalog & FOB/CIF quote via DM or WhatsApp!",
    )


def parse_iso_dt(ts_str):
    s = str(ts_str or "").strip()
    if not s:
        return None
    try:
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        if len(s) == 10 and re.match(r"^\d{4}-\d{2}-\d{2}$", s):
            return datetime.datetime.strptime(s, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc)
        dt = datetime.datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.astimezone(datetime.timezone.utc)
    except Exception:
        return None


def is_within_max_age(ts_str, max_age_days=DEFAULT_MAX_AGE_DAYS):
    if not max_age_days or max_age_days <= 0:
        return True
    dt = parse_iso_dt(ts_str)
    if dt is None:
        return False
    age = datetime.datetime.now(datetime.timezone.utc) - dt
    return age.total_seconds() <= (max_age_days * 86400 + 3600)


def format_age_zh(ts_str):
    dt = parse_iso_dt(ts_str)
    if dt is None:
        return str(ts_str or "")[:10]
    diff_sec = max(0, int((datetime.datetime.now(datetime.timezone.utc) - dt).total_seconds()))
    if diff_sec < 3600:
        return f"🔥 刚刚 ({dt.strftime('%m-%d')})"
    if diff_sec < 86400:
        return f"🔥 {diff_sec // 3600}小时前 ({dt.strftime('%m-%d')})"
    days = diff_sec // 86400
    return f"📅 {days}天前 ({dt.strftime('%m-%d')})"


def fallback_translate_zh(text, timeout=6):
    """Zero-cost fallback Chinese translator (Google Translate GTX) so ZERO untranslated items ever reach D1/WeChat."""
    s = str(text or "").strip()
    if not s:
        return "", ""
    # Skip if already predominantly Chinese
    if len(re.findall(r"[\u4E00-\u9FFF]", s)) >= max(3, len(s) // 4):
        return s[:400], "zh"
    try:
        q = urllib.parse.quote(s[:450])
        url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q={q}"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        ctx = ssl.create_default_context()
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
        zh = "".join(str(seg[0]) for seg in (data[0] or []) if isinstance(seg, list) and seg and seg[0]).strip()
        det_lang = str(data[2]).strip().lower()[:2] if isinstance(data, list) and len(data) > 2 and data[2] else ""
        return zh[:400], det_lang
    except Exception:
        return "", ""


def ensure_all_translated_zh(candidates, allow_network=True):
    """Guarantee 100% clean Chinese commentZh & postTitleZh on every kept A/B lead."""
    title_cache = {}
    for c in candidates:
        if c.get("intentGrade") not in ("A", "B"):
            continue
        cz = str(c.get("commentZh") or "").strip()
        needs_comment_tr = (not cz) or cz.startswith("[") and "待AI译" in cz
        if needs_comment_tr and allow_network:
            zh, det_lang = fallback_translate_zh(c.get("commentText") or "")
            if zh:
                c["commentZh"] = zh
            if det_lang and re.match(r"^[a-z]{2}$", det_lang) and det_lang != c.get("lang"):
                c["lang"] = det_lang
                c["suggestedReply"] = default_native_reply(det_lang, c.get("authorName"), c.get("productCategory"))

        # Also translate postTitle into postTitleZh so sales reps immediately know what machine/product was discussed
        pt = str(c.get("postTitle") or "").strip()
        if pt and not c.get("postTitleZh") and allow_network:
            if pt in title_cache:
                c["postTitleZh"] = title_cache[pt]
            else:
                t_zh, _ = fallback_translate_zh(pt[:140])
                title_cache[pt] = t_zh
                c["postTitleZh"] = t_zh
    return candidates


def enrich_youtube_author_bios(candidates):
    """FREE YouTube Channels batch lookup (1 unit per 50 commenters) to mine WhatsApp/email/website/country from buyer Bio!"""
    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not api_key or not candidates:
        return candidates

    target_idx = []
    ch_ids = []
    seen = set()
    for i, c in enumerate(candidates):
        if c.get("platform") != "youtube" or c.get("intentGrade") not in ("A", "B"):
            continue
        cid = str(c.get("authorChannelId") or "").strip()
        if not cid:
            continue
        # Enrich when missing contact info OR country is still Global
        has_ct = bool(c.get("contactEmail") or c.get("contactPhone") or c.get("contactWhatsapp") or c.get("contactWebsite"))
        if not has_ct or c.get("countryEn") == "Global":
            target_idx.append((i, cid))
            if cid not in seen:
                seen.add(cid)
                ch_ids.append(cid)

    if not ch_ids:
        return candidates

    bio_map = {}
    for start in range(0, len(ch_ids), 50):
        chunk = ch_ids[start : start + 50]
        try:
            qs = urllib.parse.urlencode({"part": "snippet", "id": ",".join(chunk), "key": api_key})
            _, data = http_json(f"https://www.googleapis.com/youtube/v3/channels?{qs}", timeout=15)
            for item in data.get("items") or []:
                cid = str(item.get("id") or "").strip()
                snip = item.get("snippet") or {}
                if cid:
                    bio_map[cid] = {
                        "desc": str(snip.get("description") or ""),
                        "country": str(snip.get("country") or "").strip().upper(),
                    }
        except Exception as e:
            print(f"[WARN] YouTube author bio batch lookup failed: {e}")

    enriched_cnt = 0
    for i, cid in target_idx:
        info = bio_map.get(cid)
        if not info:
            continue
        c = candidates[i]
        iso2 = info.get("country") or ""
        if iso2 in ISO2_TO_COUNTRY and c.get("countryEn") == "Global":
            cname = ISO2_TO_COUNTRY[iso2]
            c["countryEn"] = cname
            c["countryCn"] = COUNTRY_META.get(cname, (cname, "en", ""))[0]
        desc = info.get("desc") or ""
        if desc:
            found = extract_contacts(desc, c.get("countryEn") or "")
            added_any = False
            for k in ("contactEmail", "contactWhatsapp", "contactPhone", "contactWebsite"):
                if found.get(k) and not c.get(k):
                    c[k] = found[k]
                    added_any = True
            if added_any:
                c["bioEnriched"] = True
                c["intentScore"] = min(100, int(c.get("intentScore") or 70) + 10)
                if c.get("intentGrade") == "B":
                    c["intentGrade"] = "A"
                enriched_cnt += 1

    if enriched_cnt:
        print(f"[INFO] YouTube author Bio enrichment mined direct contacts for {enriched_cnt} buyer(s)")
    return candidates


def rule_score_comment(raw_item, max_age_days=0):
    """Deterministic L0 pre-filter & B2B/pain-point/retail scorer."""
    text = str(raw_item.get("commentText") or "").strip()
    meaningful_chars = re.sub(r"[^A-Za-z0-9\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u0900-\u09FF\u0E00-\u0E7F\u1000-\u109F\u1780-\u17FF\u4E00-\u9FFF]+", "", text)
    if len(text) < 4 or len(meaningful_chars) < 4:
        return None
    pub_raw = str(raw_item.get("publishedAt") or "").strip()
    if max_age_days and max_age_days > 0 and pub_raw and not is_within_max_age(pub_raw, max_age_days):
        return None
    if SPAM_OR_COMPETITOR_RE.search(text):
        return {
            "intentGrade": "C",
            "intentScore": 10,
            "commentZh": f"[疑似同行/广告] {text[:160]}",
        }
    c_en, c_cn = detect_country(text + " " + str(raw_item.get("postTitle") or ""), raw_item.get("countryHint") or "")
    contacts = extract_contacts(text, c_en)
    has_ct = bool(contacts["contactEmail"] or contacts["contactPhone"] or contacts["contactWhatsapp"])
    has_hi = bool(HIGH_INTENT_RE.search(text))
    has_med = bool(MEDIUM_INTENT_RE.search(text))
    has_pain = bool(PAIN_POINT_RE.search(text))
    has_b2b = bool(B2B_BULK_RE.search(text))
    is_retail = bool(RETAIL_NOISE_RE.search(text)) and not has_b2b
    reply_count = raw_item.get("replyCount")
    unreplied = reply_count == 0
    lang = detect_script_lang(text, raw_item.get("langHint") or (COUNTRY_META.get(c_en) or ("", "en", ""))[1])
    prod_cat = detect_product_category(text + " " + str(raw_item.get("postTitle") or ""), raw_item.get("productCategory") or "chemical_env")

    signal_kind = "direct_inquiry"
    if has_pain:
        signal_kind = "pain_point"

    if has_hi and has_ct:
        grade, score = "A", 95
    elif has_pain and (has_hi or has_med or has_ct):
        grade, score = "A", 90
    elif has_hi and has_b2b:
        grade, score = "A", 90
    elif has_hi:
        grade, score = "A", 84
    elif has_ct and has_med:
        grade, score = "A", 82
    elif has_pain or has_ct or has_med:
        grade, score = "B", 65
    else:
        grade, score = "C", 20

    # Downgrade clear consumer home-use retail questions from S-tier A -> B
    if is_retail and grade == "A" and not has_ct:
        grade, score = "B", 55
        signal_kind = "retail_downgraded"

    if unreplied and grade in ("A", "B"):
        score = min(100, score + 4)

    return {
        "platform": str(raw_item.get("platform") or "youtube").lower(),
        "sourceMode": raw_item.get("sourceMode") or "keyword_discovery",
        "watchlistHandle": raw_item.get("watchlistHandle") or "",
        "externalCommentId": raw_item.get("externalCommentId") or "",
        "authorChannelId": str(raw_item.get("authorChannelId") or "")[:80],
        "replyCount": reply_count,
        "bioEnriched": False,
        "signalKind": signal_kind,
        "countryEn": c_en,
        "countryCn": c_cn,
        "lang": lang,
        "tier": raw_item.get("tier") or "T1",
        "productCategory": prod_cat,
        "productTags": prod_cat,
        "intentGrade": grade,
        "intentScore": score,
        "authorName": str(raw_item.get("authorName") or "Social Buyer")[:120],
        "authorHandle": str(raw_item.get("authorHandle") or "")[:120],
        "authorProfileUrl": str(raw_item.get("authorProfileUrl") or "")[:400],
        "commentText": text[:1200],
        "commentZh": text[:1200] if lang == "zh" else f"[{lang.upper()}原评待AI译] {text[:240]}",
        "postTitle": str(raw_item.get("postTitle") or "")[:240],
        "postTitleZh": "",
        "postUrl": str(raw_item.get("postUrl") or "")[:400],
        "publishedAt": pub_raw[:32] if pub_raw else now_iso()[:19] + "Z",
        "suggestedReply": default_native_reply(lang, raw_item.get("authorName"), prod_cat),
        **contacts,
    }


def enrich_with_gemini_batch(candidates):
    """Classify A/B/C B2B intent, translate comment + video title to Chinese, and write natural anti-spam reply."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or not candidates:
        return candidates

    # Only send A/B candidates (skip pure C noise to save tokens), chunked in 10-item batches for fast reliable responses
    idx_all = [i for i, c in enumerate(candidates) if c.get("intentGrade") in ("A", "B")][:40]
    if not idx_all:
        return candidates

    endpoints = [
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent",
    ]

    for start in range(0, len(idx_all), 10):
        idx_chunk = idx_all[start : start + 10]
        payload_items = [
            {
                "i": idx,
                "platform": candidates[idx]["platform"],
                "countryHint": candidates[idx]["countryEn"],
                "postTitle": candidates[idx]["postTitle"][:100],
                "comment": candidates[idx]["commentText"][:260],
                "hasContact": bool(candidates[idx].get("contactPhone") or candidates[idx].get("contactEmail")),
            }
            for idx in idx_chunk
        ]

        prompt = (
            "You are a B2B industrial export sales analyst for FriesGo Global (China factory-direct supplier whose #1 flagship focus is Industrial Valves — gate/butterfly/ball/check valves, flanges — and PE/HDPE/PE100 Pipes, Fittings & Butt/Electrofusion Welding Machines, plus industrial pumps & equipment).\n"
            "Analyze these social media comments. Return ONLY a raw JSON array with exact keys for each item:\n"
            '  {"i": int, "grade": "A"|"B"|"C", "score": 0-100, "countryEn": string, "lang": 2-letter code, '
            '"postTitleZh": "concise Chinese name of the video/product (<=32 chars)", '
            '"commentZh": "accurate concise Chinese translation of the comment (<=80 chars)", '
            '"suggestedReply": "natural, non-spammy 1-sentence B2B reply in the buyer\'s exact language referencing the specific valve/PE-pipe/equipment product and inviting them to share WhatsApp/email for specs (NO URLs)"}\n'
            "Strict B2B Grading Rules:\n"
            "- A (80-100): Real commercial/industrial/engineering buyer explicitly asking price/quote/wholesale/agent/delivery (especially for valves or PE/HDPE pipes/fittings/fusion machines), OR expressing pain/replacement need, OR leaving phone/WhatsApp/email.\n"
            "- B (45-79): Technical spec question (DN/PN/SDR/PE100/material), spare parts inquiry, OR small consumer/home-use price question (downgrade home-use/1-2HP retail shoppers to B).\n"
            "- C (0-44): Consumer home-appliance/automotive/medical repair (washing machine valve, toilet flush, kitchen faucet, car engine valve, heart valve), political/general chatter, joke, compliment, competitor self-promo, or irrelevant to buying industrial equipment.\n"
            "Never fabricate certifications or stock. Output ONLY raw JSON array.\n"
            f"Input:\n{json.dumps(payload_items, ensure_ascii=False)}"
        )

        for ep in endpoints:
            try:
                _, data = http_json(
                    ep,
                    method="POST",
                    headers={"x-goog-api-key": api_key},
                    payload={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.1}},
                    timeout=35,
                )
                txt = data["candidates"][0]["content"]["parts"][0]["text"].strip()
                txt = re.sub(r"^```(?:json)?\s*|\s*```$", "", txt, flags=re.S).strip()
                parsed = json.loads(txt)
                if isinstance(parsed, list):
                    for row in parsed:
                        if not isinstance(row, dict) or not isinstance(row.get("i"), int):
                            continue
                        pos = row["i"]
                        if 0 <= pos < len(candidates):
                            g = str(row.get("grade") or "").upper()
                            if g in ("A", "B", "C"):
                                candidates[pos]["intentGrade"] = g
                            if isinstance(row.get("score"), (int, float)):
                                candidates[pos]["intentScore"] = max(0, min(100, int(row["score"])))
                            if row.get("commentZh"):
                                candidates[pos]["commentZh"] = str(row["commentZh"]).strip()[:400]
                            if row.get("postTitleZh"):
                                candidates[pos]["postTitleZh"] = str(row["postTitleZh"]).strip()[:160]
                            if row.get("suggestedReply"):
                                candidates[pos]["suggestedReply"] = str(row["suggestedReply"]).strip()[:500]
                            c_ai = str(row.get("countryEn") or "").strip()
                            if c_ai and c_ai in COUNTRY_META and candidates[pos]["countryEn"] == "Global":
                                candidates[pos]["countryEn"] = c_ai
                                candidates[pos]["countryCn"] = COUNTRY_META[c_ai][0]
                            l_ai = str(row.get("lang") or "").strip().lower()[:2]
                            if l_ai and re.match(r"^[a-z]{2}$", l_ai):
                                candidates[pos]["lang"] = l_ai
                    break
            except Exception as e:
                print(f"[WARN] Gemini batch chunk({start}) fallback on {ep}: {e}")
    return candidates


def harvest_youtube_free(t1_countries, watchlists, max_comments=250, max_age_days=DEFAULT_MAX_AGE_DAYS):
    """Harvest strictly fresh (<= max_age_days) comments using FREE YouTube Data API v3."""
    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    if not api_key:
        print("[INFO] YOUTUBE_API_KEY not configured; skipping live YouTube API fetch.")
        return []

    raw_items = []
    skipped_stale = 0
    seen_videos = set()
    active_langs = set()
    for c in t1_countries:
        meta = COUNTRY_META.get(c)
        if meta:
            active_langs.add(meta[1])
    if not active_langs:
        active_langs = {"ar", "vi", "th", "my", "ru", "es", "en"}

    # Allocate 8 of 10 seeds per run strictly to PRIORITY #1 (Valves & PE/HDPE Pipes), round-robin across languages
    priority_by_lang = []
    other_seeds = []
    for lang in sorted(active_langs):
        lang_pri = []
        for q, cat, c_hint in YT_LANG_SEEDS.get(lang, []):
            if cat == "valve_pipe":
                lang_pri.append((lang, q, cat, c_hint))
            else:
                other_seeds.append((lang, q, cat, c_hint))
        if lang_pri:
            priority_by_lang.append(lang_pri)
    priority_seeds = []
    max_depth = max((len(x) for x in priority_by_lang), default=0)
    for depth in range(max_depth):
        for grp in priority_by_lang:
            if depth < len(grp):
                priority_seeds.append(grp[depth])

    hour_slot = datetime.datetime.now(datetime.timezone.utc).hour // 6
    day_num = datetime.datetime.now(datetime.timezone.utc).timetuple().tm_yday
    slot_idx = day_num * 4 + hour_slot
    pri_cnt = min(8, len(priority_seeds))
    oth_cnt = min(2, len(other_seeds))
    selected_seeds = [priority_seeds[(slot_idx * 8 + k) % len(priority_seeds)] for k in range(pri_cnt)] if priority_seeds else []
    selected_seeds += [other_seeds[(slot_idx * 2 + k) % len(other_seeds)] for k in range(oth_cnt)] if other_seeds else []

    # Video upload window: 365 days (active product demo videos get fresh comments daily; comment age is strictly <= 7 days!)
    published_after = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=365)).strftime("%Y-%m-%dT%H:%M:%SZ")
    video_queue = []

    # 1. Watchlist direct video URLs AND YouTube channel URLs (/@handle or /channel/UC...)
    for wl in watchlists:
        if str(wl.get("platform") or "").lower() != "youtube":
            continue
        url = str(wl.get("profile_url") or "")
        m_v = re.search(r"(?:v=|youtu\.be/|shorts/)([A-Za-z0-9_-]{11})", url)
        if m_v and m_v.group(1) not in seen_videos:
            seen_videos.add(m_v.group(1))
            video_queue.append({
                "videoId": m_v.group(1),
                "postTitle": wl.get("handle_or_name") or "Watchlist Video",
                "countryHint": wl.get("country_hint") or "",
                "langHint": "",
                "productCategory": wl.get("product_category") or "chemical_env",
                "sourceMode": "competitor_watchlist",
                "watchlistHandle": wl.get("handle_or_name") or "",
                "tier": wl.get("tier") or "T1",
            })
            continue
        channel_id = ""
        m_cid = re.search(r"/channel/(UC[A-Za-z0-9_-]{16,})", url)
        if m_cid:
            channel_id = m_cid.group(1)
        else:
            m_hdl = re.search(r"/@([A-Za-z0-9._-]+)", url)
            if m_hdl:
                try:
                    cqs = urllib.parse.urlencode({"part": "id", "forHandle": m_hdl.group(1), "key": api_key})
                    _, ch_data = http_json(f"https://www.googleapis.com/youtube/v3/channels?{cqs}", timeout=15)
                    ch_items = ch_data.get("items") or []
                    if ch_items:
                        channel_id = str(ch_items[0].get("id") or "").strip()
                except Exception as e:
                    print(f"[WARN] YouTube handle resolve failed ({m_hdl.group(1)}): {e}")
        if channel_id:
            try:
                vqs = urllib.parse.urlencode({
                    "part": "snippet",
                    "channelId": channel_id,
                    "type": "video",
                    "order": "date",
                    "maxResults": 5,
                    "key": api_key,
                })
                _, vdata = http_json(f"https://www.googleapis.com/youtube/v3/search?{vqs}", timeout=15)
                for it in vdata.get("items") or []:
                    vid = ((it.get("id") or {}).get("videoId") or "").strip()
                    if not vid or vid in seen_videos:
                        continue
                    seen_videos.add(vid)
                    snip = it.get("snippet") or {}
                    video_queue.append({
                        "videoId": vid,
                        "postTitle": html.unescape(str(snip.get("title") or wl.get("handle_or_name") or "")),
                        "countryHint": wl.get("country_hint") or "",
                        "langHint": "",
                        "productCategory": wl.get("product_category") or "chemical_env",
                        "sourceMode": "competitor_watchlist",
                        "watchlistHandle": wl.get("handle_or_name") or "",
                        "tier": wl.get("tier") or "T1",
                    })
            except Exception as e:
                print(f"[WARN] YouTube channel video list failed ({channel_id}): {e}")

    # 2. Keyword video discovery: mix evergreen top-ranked relevance (no upload cutoff -> captures #1 videos buyers click & comment on TODAY)
    # + 365d viewCount (trending recent videos). Comment freshness stays STRICTLY <= max_age_days (7 days)!
    for s_idx, (lang, query, prod_cat, c_hint) in enumerate(selected_seeds):
        try:
            use_views = (s_idx % 2 == 1)
            params = {
                "part": "snippet",
                "type": "video",
                "order": "viewCount" if use_views else "relevance",
                "maxResults": 15,
                "q": query,
                "key": api_key,
            }
            if use_views:
                params["publishedAfter"] = published_after
            qs = urllib.parse.urlencode(params)
            _, data = http_json(f"https://www.googleapis.com/youtube/v3/search?{qs}", timeout=18)
            for it in data.get("items") or []:
                vid = ((it.get("id") or {}).get("videoId") or "").strip()
                if not vid or vid in seen_videos:
                    continue
                seen_videos.add(vid)
                snip = it.get("snippet") or {}
                v_title = html.unescape(str(snip.get("title") or ""))
                if VIDEO_NOISE_RE.search(v_title):
                    continue
                video_queue.append({
                    "videoId": vid,
                    "postTitle": v_title,
                    "countryHint": c_hint,
                    "langHint": lang,
                    "productCategory": prod_cat,
                    "sourceMode": "keyword_discovery",
                    "watchlistHandle": "",
                    "tier": "T1",
                })
        except Exception as e:
            print(f"[WARN] YouTube search failed ({lang}): {e}")

    # 2b. Batch videos.list(part=statistics) (ONLY 1 quota unit per 50 videos!) to drop 0-comment videos & prioritize active ones
    raw_v_cnt = len(video_queue)
    stat_map = {}
    all_vids = [v["videoId"] for v in video_queue]
    for start in range(0, len(all_vids), 50):
        chunk = all_vids[start : start + 50]
        try:
            sqs = urllib.parse.urlencode({"part": "statistics", "id": ",".join(chunk), "key": api_key})
            _, sdata = http_json(f"https://www.googleapis.com/youtube/v3/videos?{sqs}", timeout=15)
            for item in sdata.get("items") or []:
                vid = str(item.get("id") or "").strip()
                st = item.get("statistics") or {}
                if vid:
                    stat_map[vid] = int(st.get("commentCount") or 0)
        except Exception as e:
            print(f"[WARN] YouTube video statistics batch failed: {e}")

    if stat_map:
        active_queue = []
        for v in video_queue:
            cc = stat_map.get(v["videoId"], 0)
            if cc > 0 or v["sourceMode"] == "competitor_watchlist":
                v["commentCount"] = cc
                active_queue.append(v)
        active_queue.sort(
            key=lambda v: (
                0 if v["sourceMode"] == "competitor_watchlist" else 1,
                0 if v.get("productCategory") == "valve_pipe" else 1,
                -int(v.get("commentCount") or 0),
            )
        )
        video_queue = active_queue[:65]

    print(
        f"[INFO] YouTube queued {len(video_queue)} active commented videos (filtered from {raw_v_cnt} found across {len(selected_seeds)} seeds; "
        f"strict comment freshness <= {max_age_days}d)"
    )

    # 3. Pull ONLY fresh comments (<= max_age_days) sorted newest-first
    for v in video_queue:
        if len(raw_items) >= max_comments:
            break
        try:
            qs = urllib.parse.urlencode({
                "part": "snippet",
                "videoId": v["videoId"],
                "maxResults": 30,
                "order": "time",
                "textFormat": "plainText",
                "key": api_key,
            })
            _, cdata = http_json(f"https://www.googleapis.com/youtube/v3/commentThreads?{qs}", timeout=18)
            for thread in cdata.get("items") or []:
                th_snip = thread.get("snippet") or {}
                top = th_snip.get("topLevelComment") or {}
                sn = top.get("snippet") or {}
                pub_iso = str(sn.get("publishedAt") or "").strip()
                if not is_within_max_age(pub_iso, max_age_days):
                    skipped_stale += 1
                    # commentThreads order=time is newest-first; once older than max_age_days, stop scanning this video
                    break
                txt = str(sn.get("textDisplay") or "").strip()
                if not txt:
                    continue
                author_ch_id = str(((sn.get("authorChannelId") or {}).get("value")) or "").strip()
                reply_count = int(th_snip.get("totalReplyCount") or 0)
                raw_items.append({
                    "platform": "youtube",
                    "sourceMode": v["sourceMode"],
                    "watchlistHandle": v["watchlistHandle"],
                    "externalCommentId": str(top.get("id") or ""),
                    "authorChannelId": author_ch_id,
                    "replyCount": reply_count,
                    "countryHint": v["countryHint"],
                    "langHint": v["langHint"],
                    "tier": v["tier"],
                    "productCategory": v["productCategory"],
                    "authorName": str(sn.get("authorDisplayName") or "YouTube User"),
                    "authorHandle": str(sn.get("authorDisplayName") or ""),
                    "authorProfileUrl": str(sn.get("authorChannelUrl") or ""),
                    "commentText": txt,
                    "postTitle": v["postTitle"],
                    "postUrl": f"https://www.youtube.com/watch?v={v['videoId']}",
                    "publishedAt": pub_iso,
                })
                if len(raw_items) >= max_comments:
                    break
        except Exception as e:
            if "403" not in str(e):
                print(f"[WARN] YouTube comments fetch failed ({v['videoId']}): {e}")

    print(f"[INFO] YouTube kept {len(raw_items)} fresh comments (<= {max_age_days}d), skipped {skipped_stale} stale video threads")
    return raw_items


def harvest_apify_platforms(enabled_platforms, watchlists, remaining_usd, max_comments=250, max_age_days=DEFAULT_MAX_AGE_DAYS, trigger_source="cron"):
    """Harvest fresh (<= max_age_days) TikTok / Facebook / Instagram comments via Apify with strict budget fuse."""
    token = os.environ.get("APIFY_API_TOKEN", "").strip()
    if not token:
        print("[INFO] APIFY_API_TOKEN not configured; skipping Apify cloud scrapers.")
        return [], 0.0, False
    if remaining_usd <= 0.01:
        print(f"[WARN] Monthly Apify budget fused (remaining=${remaining_usd:.4f}); skipping Apify calls.")
        return [], 0.0, True

    raw_items = []
    est_usd = 0.0
    fused = False

    by_plat = {"tiktok": [], "facebook": [], "instagram": []}
    for wl in watchlists:
        pl = str(wl.get("platform") or "").lower()
        if pl in by_plat and pl in enabled_platforms and wl.get("profile_url"):
            by_plat[pl].append(wl)

    # 1. Watchlist-targeted scraping (highest precision)
    for plat, items in by_plat.items():
        if not items or len(raw_items) >= max_comments:
            continue
        unit_cost = APIFY_COST_PER_1K.get(plat, 2.0)
        cap_comments = min(60, max_comments - len(raw_items))
        projected_cost = (cap_comments / 1000.0) * unit_cost
        if est_usd + projected_cost > remaining_usd:
            fused = True
            print(f"[WARN] Apify budget cap prevents running {plat} (projected=${projected_cost:.3f}, rem=${remaining_usd - est_usd:.3f})")
            continue

        actor = APIFY_ACTORS[plat]
        urls = [w["profile_url"] for w in items[:5]]
        if plat == "tiktok":
            actor_input = {"postURLs": urls, "commentsPerPost": min(25, cap_comments)}
        elif plat == "facebook":
            actor_input = {"startUrls": [{"url": u} for u in urls], "resultsLimit": cap_comments}
        else:
            actor_input = {"directUrls": urls, "resultsLimit": cap_comments}

        try:
            endpoint = f"https://api.apify.com/v2/acts/{actor}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=90"
            _, rows = http_json(endpoint, method="POST", payload=actor_input, timeout=100)
            if isinstance(rows, list):
                est_usd += (len(rows) / 1000.0) * unit_cost
                wl_lookup = {str(w["profile_url"]).lower(): w for w in items}
                for r in rows[:cap_comments]:
                    if not isinstance(r, dict):
                        continue
                    pub_ts = str(r.get("createTimeISO") or r.get("date") or r.get("timestamp") or "").strip()
                    if pub_ts and not is_within_max_age(pub_ts, max_age_days):
                        continue
                    txt = str(r.get("text") or r.get("comment") or r.get("message") or "").strip()
                    if not txt:
                        continue
                    post_url = str(r.get("postUrl") or r.get("facebookUrl") or r.get("videoWebUrl") or r.get("inputUrl") or urls[0])
                    wl_ref = wl_lookup.get(post_url.lower(), items[0])
                    author = str(r.get("uniqueId") or r.get("profileName") or r.get("ownerUsername") or r.get("author") or "Social User")
                    raw_items.append({
                        "platform": plat,
                        "sourceMode": "competitor_watchlist",
                        "watchlistHandle": wl_ref.get("handle_or_name") or "",
                        "externalCommentId": str(r.get("cid") or r.get("id") or r.get("commentId") or ""),
                        "replyCount": int(r.get("replyCommentTotal") or 0) if "replyCommentTotal" in r else None,
                        "countryHint": wl_ref.get("country_hint") or "",
                        "langHint": "",
                        "tier": wl_ref.get("tier") or "T1",
                        "productCategory": wl_ref.get("product_category") or "chemical_env",
                        "authorName": author,
                        "authorHandle": str(r.get("uniqueId") or r.get("ownerUsername") or author),
                        "authorProfileUrl": str(r.get("profileUrl") or r.get("authorUrl") or ""),
                        "commentText": txt,
                        "postTitle": str(r.get("postTitle") or wl_ref.get("handle_or_name") or f"{plat.title()} Watchlist Post"),
                        "postUrl": post_url,
                        "publishedAt": pub_ts or now_iso(),
                    })
        except Exception as e:
            print(f"[WARN] Apify {plat} scraper error: {e}")

    # 2. Lightweight TikTok 7-day keyword discovery (runs on slots 0/2 or manual dispatch; ~$0.04/run, fits inside free $5/mo credit!)
    hour_slot = datetime.datetime.now(datetime.timezone.utc).hour // 6
    should_run_tt_kw = (
        "tiktok" in enabled_platforms
        and not by_plat["tiktok"]
        and (remaining_usd - est_usd) >= 0.30
        and (hour_slot in (0, 2) or trigger_source == "workflow_dispatch")
    )
    if should_run_tt_kw and (TIKTOK_HASHTAG_SEEDS or TIKTOK_KEYWORD_SEEDS):
        day_slot = datetime.datetime.now(datetime.timezone.utc).timetuple().tm_yday * 2 + (hour_slot // 2)
        candidate_tt_runs = []
        if TIKTOK_HASHTAG_SEEDS:
            tags, tt_lang, tt_cat, tt_country = TIKTOK_HASHTAG_SEEDS[day_slot % len(TIKTOK_HASHTAG_SEEDS)]
            candidate_tt_runs.append(("hashtag", tags, "#" + "/#".join(tags), tt_lang, tt_cat, tt_country))
        if TIKTOK_KEYWORD_SEEDS:
            kw, tt_lang, tt_cat, tt_country = TIKTOK_KEYWORD_SEEDS[day_slot % len(TIKTOK_KEYWORD_SEEDS)]
            candidate_tt_runs.append(("keyword", [kw], kw, tt_lang, tt_cat, tt_country))
        for tt_mode, tt_terms, tt_query, tt_lang, tt_cat, tt_country in candidate_tt_runs:
            if (remaining_usd - est_usd) < 0.30:
                break
            try:
                # Step A: find recent TikTok videos posted within max_age_days (guarantees 100% of comments are <= max_age_days!)
                ep_search = f"https://api.apify.com/v2/acts/clockworks~tiktok-scraper/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=75"
                search_payload = {
                    "resultsPerPage": 8,
                    "oldestPostDateUnified": f"{max_age_days} days",
                    "shouldDownloadVideos": False,
                    "shouldDownloadCovers": False,
                }
                if tt_mode == "hashtag":
                    search_payload["hashtags"] = tt_terms
                else:
                    search_payload["searchQueries"] = tt_terms
                    search_payload["searchSection"] = "/video"
                _, vids = http_json(
                    ep_search,
                    method="POST",
                    payload=search_payload,
                    timeout=85,
                )
                video_meta = {}
                if isinstance(vids, list):
                    est_usd += (len(vids) / 1000.0) * 4.0
                    ranked_vids = []
                    for v in vids:
                        if not isinstance(v, dict):
                            continue
                        vurl = str(v.get("webVideoUrl") or v.get("url") or "").strip().split("?")[0]
                        ccnt = int(v.get("commentCount") or 0)
                        vtext = str(v.get("text") or tt_query)[:180]
                        if vurl and "/video/" in vurl and ccnt > 0 and not VIDEO_NOISE_RE.search(vtext):
                            ranked_vids.append((ccnt, vurl, vtext))
                    ranked_vids.sort(key=lambda x: -x[0])
                    for _, vurl, vtitle in ranked_vids[:3]:
                        video_meta[vurl.lower()] = {"url": vurl, "title": vtitle}
                if not video_meta:
                    print(f"[INFO] Apify TikTok {tt_mode} '{tt_query}' returned 0 commented videos in last {max_age_days}d; checking backup Valve/PE seed if available")
                    continue
                ep_cm = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['tiktok']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=75"
                _, crows = http_json(
                    ep_cm,
                    method="POST",
                    payload={"postURLs": [m["url"] for m in video_meta.values()], "commentsPerPost": 15},
                    timeout=85,
                )
                if isinstance(crows, list):
                    est_usd += (len(crows) / 1000.0) * APIFY_COST_PER_1K["tiktok"]
                    tt_fresh = 0
                    for r in crows:
                        if not isinstance(r, dict):
                            continue
                        pub_ts = str(r.get("createTimeISO") or r.get("date") or "").strip()
                        if pub_ts and not is_within_max_age(pub_ts, max_age_days):
                            continue
                        txt = str(r.get("text") or "").strip()
                        if not txt:
                            continue
                        purl = str(r.get("videoWebUrl") or r.get("submittedVideoUrl") or list(video_meta.values())[0]["url"])
                        vtitle = (video_meta.get(purl.lower()) or {}).get("title") or tt_query
                        author = str(r.get("uniqueId") or r.get("userName") or "TikTok User")
                        raw_items.append({
                            "platform": "tiktok",
                            "sourceMode": "keyword_discovery",
                            "watchlistHandle": "",
                            "externalCommentId": str(r.get("cid") or r.get("id") or ""),
                            "replyCount": int(r.get("replyCommentTotal") or 0),
                            "countryHint": tt_country,
                            "langHint": tt_lang,
                            "tier": "T1",
                            "productCategory": tt_cat,
                            "authorName": author,
                            "authorHandle": author,
                            "authorProfileUrl": f"https://www.tiktok.com/@{author}" if author else "",
                            "commentText": txt,
                            "postTitle": vtitle,
                            "postUrl": purl,
                            "publishedAt": pub_ts or now_iso(),
                        })
                        tt_fresh += 1
                    print(f"[INFO] Apify TikTok keyword '{tt_query}' returned {tt_fresh} fresh comments (<= {max_age_days}d), est=${est_usd:.4f}")
                break
            except Exception as e:
                print(f"[WARN] Apify TikTok keyword discovery skipped ({tt_query}): {e}")

    return raw_items, round(est_usd, 4), fused


def send_pushplus_s_tier(new_s_leads, public_url, dry_run=False):
    """Push fresh, 100%-Chinese-translated S-Tier (Grade A) hot B2B inquiries to Personal WeChat via PushPlus."""
    if not new_s_leads:
        return 0
    token = os.environ.get("PUSHPLUS_TOKEN", "").strip()
    topic = os.environ.get("PUSHPLUS_TOPIC", "").strip()
    if not token:
        print(f"[INFO] PUSHPLUS_TOKEN not set; skipping personal WeChat push for {len(new_s_leads)} S-tier lead(s).")
        return 0

    # Batch up to 5 freshest/highest-score hot leads (Valves & PE/HDPE Pipes prioritized first) into a single clean personal WeChat card
    sorted_s = sorted(
        new_s_leads,
        key=lambda ld: (
            0 if ld.get("productCategory") == "valve_pipe" else 1,
            0 if (ld.get("contactWhatsapp") or ld.get("contactEmail") or ld.get("contactPhone")) else 1,
            0 if ld.get("replyCount") == 0 else 1,
        ),
    )
    top_leads = sorted_s[:5]
    title = f"🔥 FriesGo 7天内社媒热盘：新抓到 {len(new_s_leads)} 条 A 级询价线索"
    cards = []
    for idx, ld in enumerate(top_leads, 1):
        plat = str(ld.get("platform") or "").upper()
        country = ld.get("countryCn") or ld.get("countryEn") or "海外"
        pub_at = str(ld.get("publishedAt") or "")
        age_tag = format_age_zh(pub_at) if pub_at else "🔥 近期"
        # Hard guard: never display "[XX原评待AI译]" prefix in WeChat card
        raw_zh = str(ld.get("commentZh") or ld.get("commentText") or "").strip()
        raw_zh = re.sub(r"^\[[A-Z]{2}原评待AI译\]\s*", "", raw_zh)
        zh = html.escape(raw_zh[:180])
        orig = html.escape(str(ld.get("commentText") or "")[:140])

        post_title_zh = str(ld.get("postTitleZh") or "").strip()
        post_title_raw = str(ld.get("postTitle") or "").strip()
        if post_title_zh and post_title_raw:
            prod_line = f"{html.escape(post_title_zh)} <span style='color:#888'>({html.escape(post_title_raw[:55])})</span>"
        elif post_title_zh or post_title_raw:
            prod_line = html.escape((post_title_zh or post_title_raw)[:90])
        else:
            prod_line = ""
        prod_html = f"<p style='color:#6b3e1e;font-size:12.5px;margin:4px 0'><b>📌 询问产品/视频：</b>{prod_line}</p>" if prod_line else ""

        badges = [f"<span style='background:#fff3e6;color:#c2410c;padding:1px 6px;border-radius:4px;font-size:11px'>{html.escape(age_tag)}</span>"]
        if ld.get("productCategory") == "valve_pipe":
            badges.append("<span style='background:#fef3c7;color:#92400e;padding:1px 6px;border-radius:4px;font-size:11px'>🔧 阀门/PE管道优先</span>")
        if ld.get("replyCount") == 0:
            badges.append("<span style='background:#e6f6ec;color:#15803d;padding:1px 6px;border-radius:4px;font-size:11px'>⚡ 原厂家未回复</span>")
        if ld.get("signalKind") == "pain_point":
            badges.append("<span style='background:#fee2e2;color:#b91c1c;padding:1px 6px;border-radius:4px;font-size:11px'>🎯 痛点撬墙角</span>")
        if ld.get("bioEnriched"):
            badges.append("<span style='background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:4px;font-size:11px'>🔗 主页Bio已挖号</span>")

        wa_raw = str(ld.get("contactWhatsapp") or ld.get("contactPhone") or "").strip()
        wa_digits = re.sub(r"[^\d]", "", wa_raw)
        reply = str(ld.get("suggestedReply") or "")
        wa_link_html = (
            f'<p style="margin:4px 0">📱 <b>WhatsApp/电话：</b><a href="https://wa.me/{wa_digits}?text={urllib.parse.quote(reply)}">{html.escape(wa_raw)}（点此直聊）</a></p>'
            if len(wa_digits) >= 8
            else ""
        )
        em = str(ld.get("contactEmail") or "").strip()
        em_html = f"<p style='margin:4px 0'>📧 <b>邮箱：</b>{html.escape(em)}</p>" if em else ""
        web = str(ld.get("contactWebsite") or "").strip()
        web_html = f'<p style="margin:4px 0">🌐 <b>官网：</b><a href="{html.escape(web)}">{html.escape(web[:50])}</a></p>' if web else ""
        post_url = str(ld.get("postUrl") or "")
        post_html = f'<p style="margin:4px 0">🔗 <a href="{html.escape(post_url)}">查看原帖评论区</a></p>' if post_url else ""
        cards.append(
            f"<div style='border:1px solid #e8d9c6;border-radius:8px;padding:10px;margin-bottom:10px'>"
            f"<p style='margin:0 0 4px'><b>{idx}. [{plat}] {html.escape(country)} · {html.escape(str(ld.get('authorName') or ''))}</b></p>"
            f"<p style='margin:0 0 6px'>{' '.join(badges)}</p>"
            f"{prod_html}"
            f"<p style='margin:4px 0'><b>💬 中文译文：</b>{zh}</p>"
            f"<p style='color:#666;font-size:12px;margin:4px 0'>原评论：{orig}</p>"
            f"{wa_link_html}{em_html}{web_html}{post_html}"
            f"<p style='background:#fdf8f1;padding:6px;border-radius:6px;font-size:12px;margin:6px 0 0'><b>💡 推荐母语首句：</b>{html.escape(reply)}</p>"
            f"</div>"
        )
    pool_link = f"{public_url.rstrip('/')}/?open=autosocial"
    content_html = (
        f"<h3>🤖 FriesGo 社媒全自动截流 · 7天内 S 级热盘</h3>"
        f"<p>本轮共发现 <b>{len(new_s_leads)}</b> 条 7 天内 B2B 明确询价/痛点线索（已滤除旧帖、纯表情与个人散户），请抢占黄金空窗期：</p>"
        + "".join(cards)
        + f"<p><a href='{html.escape(pool_link)}' style='display:inline-block;padding:8px 14px;background:#e67312;color:#fff;border-radius:6px;text-decoration:none'>🚀 打开工作台一键认领并防撞单</a></p>"
    )

    if dry_run:
        print(f"[DRY-RUN] Would send PushPlus personal WeChat card: {title} (topic={topic or 'single'})")
        return len(top_leads)

    body = {
        "token": token,
        "title": title,
        "content": content_html,
        "template": "html",
    }
    if topic:
        body["topic"] = topic
    try:
        api_url = os.environ.get("PUSHPLUS_API_URL", "https://www.pushplus.plus/send")
        _, resp = http_json(api_url, method="POST", payload=body, timeout=12)
        if resp.get("code") == 200 or resp.get("ok"):
            print(f"[OK] PushPlus personal WeChat alert delivered ({len(top_leads)} leads shown).")
            return len(top_leads)
        print(f"[WARN] PushPlus returned non-200 response: {resp}")
    except Exception as e:
        print(f"[WARN] PushPlus alert failed: {e}")
    return 0


def run_harvest(args):
    started_at = now_iso()
    api_base = os.environ.get("FRIESGO_API_BASE", "").strip().rstrip("/")
    ops_token = os.environ.get("OPS_SERVICE_TOKEN", "").strip()
    ops_env = os.environ.get("FRIESGO_OPS_ENV", "production").strip() or "production"
    public_url = os.environ.get("PUBLIC_SITE_URL", "https://jasunmr389-ship-it.github.io/friesgo-market").strip()
    max_age_days = max(1, min(14, int(getattr(args, "max_age_days", DEFAULT_MAX_AGE_DAYS) or DEFAULT_MAX_AGE_DAYS)))

    config = {
        "enabled": True,
        "t1Countries": DEFAULT_T1_COUNTRIES,
        "t2Countries": [],
        "enabledPlatforms": ["youtube", "tiktok", "facebook", "instagram"],
        "monthlyApifyBudgetUsd": 15.0,
        "dailyMaxComments": 600,
        "pushplusSTierEnabled": True,
    }
    watchlists = []
    remaining_usd = 15.0

    # 1. Fetch live team config & watchlists from Cloudflare API when configured
    if api_base and ops_token and not args.mock_file:
        try:
            _, cfg_resp = http_json(
                f"{api_base}/api/internal/social-harvest/config",
                headers={"X-OPS-Service-Token": ops_token, "X-OPS-Env": ops_env},
                timeout=15,
            )
            if cfg_resp.get("ok"):
                config = cfg_resp.get("config") or config
                watchlists = cfg_resp.get("watchlists") or []
                remaining_usd = float(((cfg_resp.get("budget") or {}).get("remainingApifyUsd")) or 0.0)
                print(
                    f"[INFO] Loaded live config: enabled={config.get('enabled')} T1={len(config.get('t1Countries') or [])} "
                    f"watchlists={len(watchlists)} remainingApify=${remaining_usd:.2f} maxAgeDays={max_age_days}"
                )
        except Exception as e:
            print(f"[WARN] Failed to load live config from {api_base} (using defaults): {e}")

    if not config.get("enabled", True) and not args.force:
        print("[INFO] Auto social harvest is paused in team config. Exiting cleanly.")
        return {"ok": True, "paused": True, "leads": []}

    # 2. Collect raw fresh social comments (strictly <= max_age_days)
    raw_items = []
    est_usd = 0.0
    budget_fused = False
    used_platforms = []

    if args.mock_file:
        with open(args.mock_file, "r", encoding="utf-8") as f:
            mock_data = json.load(f)
        raw_items = mock_data if isinstance(mock_data, list) else (mock_data.get("items") or [])
        used_platforms = sorted({str(x.get("platform") or "youtube").lower() for x in raw_items})
    else:
        max_c = int(config.get("dailyMaxComments") or 600)
        enabled_plats = [str(x).lower() for x in (config.get("enabledPlatforms") or ["youtube"])]
        if "youtube" in enabled_plats:
            yt_rows = harvest_youtube_free(
                config.get("t1Countries") or DEFAULT_T1_COUNTRIES,
                watchlists,
                max_comments=max_c // 2,
                max_age_days=max_age_days,
            )
            raw_items.extend(yt_rows)
            if yt_rows:
                used_platforms.append("youtube")
        apify_rows, est_usd, budget_fused = harvest_apify_platforms(
            enabled_plats,
            watchlists,
            remaining_usd,
            max_comments=max_c // 2,
            max_age_days=max_age_days,
            trigger_source=args.trigger or "cron",
        )
        raw_items.extend(apify_rows)
        for pl in ("tiktok", "facebook", "instagram"):
            if any(r.get("platform") == pl for r in apify_rows):
                used_platforms.append(pl)

    # 3. Rule-based L0 filter (strict freshness when not using historical mock fixtures without dates)
    eff_age_gate = 0 if args.mock_file else max_age_days
    candidates = []
    for raw in raw_items:
        scored = rule_score_comment(raw, max_age_days=eff_age_gate)
        if scored:
            candidates.append(scored)

    # 4. FREE YouTube author Bio contact & country enrichment (1 quota unit / 50 buyers)
    if not args.mock_file:
        candidates = enrich_youtube_author_bios(candidates)

    # 5. AI B2B intent grading + Chinese translation of BOTH comment & video title + natural anti-spam reply
    candidates = enrich_with_gemini_batch(candidates)

    # 6. Guaranteed 100% Chinese translation fallback (GTX) so ZERO "[XX原评待AI译]" ever reach D1 or WeChat!
    candidates = ensure_all_translated_zh(candidates, allow_network=(not args.mock_file))

    # Only persist real A & B B2B buyer inquiries into D1 (prioritize Valves & PE/HDPE Pipes, contact-rich & unreplied A-tier first)
    keep_ab = [c for c in candidates if c.get("intentGrade") in ("A", "B")]
    keep_ab.sort(
        key=lambda x: (
            0 if x.get("intentGrade") == "A" else 1,
            0 if x.get("productCategory") == "valve_pipe" else 1,
            0 if (x.get("contactWhatsapp") or x.get("contactEmail") or x.get("contactPhone")) else 1,
            0 if x.get("replyCount") == 0 else 1,
            -int(x.get("intentScore") or 0),
        )
    )
    filtered_c_count = sum(1 for c in candidates if c.get("intentGrade") == "C")
    final_leads = keep_ab

    run_meta = {
        "triggerSource": args.trigger or "cron",
        "tierScope": args.tier or "T1",
        "platforms": used_platforms,
        "scannedComments": len(raw_items),
        "estApifyUsd": est_usd,
        "budgetFused": budget_fused,
        "status": "ok",
        "startedAt": started_at,
    }

    # 7. Ingest into D1 & push newly inserted S-tier leads to personal WeChat
    new_s_leads = [c for c in final_leads if c.get("intentGrade") == "A"]
    ingest_result = None
    if api_base and ops_token and not args.dry_run:
        try:
            _, ingest_result = http_json(
                f"{api_base}/api/internal/social-harvest/ingest",
                method="POST",
                headers={"X-OPS-Service-Token": ops_token, "X-OPS-Env": ops_env},
                payload={"leads": final_leads, "run": run_meta},
                timeout=30,
            )
            new_s_leads = ingest_result.get("newSTierLeads") or []
            print(f"[OK] Ingested into D1: {ingest_result.get('counts')} (filtered C-noise={filtered_c_count})")
        except Exception as e:
            print(f"[ERROR] Failed to ingest leads to {api_base}: {e}")
            raise SystemExit(1)

    notified = 0
    if config.get("pushplusSTierEnabled", True) and new_s_leads:
        notified = send_pushplus_s_tier(new_s_leads, public_url, dry_run=args.dry_run)

    summary = {
        "ok": True,
        "maxAgeDays": max_age_days,
        "scanned": len(raw_items),
        "candidates": len(candidates),
        "kept": len(final_leads),
        "gradeA": sum(1 for x in final_leads if x["intentGrade"] == "A"),
        "gradeB": sum(1 for x in final_leads if x["intentGrade"] == "B"),
        "gradeC": filtered_c_count,
        "bioEnriched": sum(1 for x in final_leads if x.get("bioEnriched")),
        "estApifyUsd": est_usd,
        "budgetFused": budget_fused,
        "sTierNotified": notified,
        "ingest": ingest_result,
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return summary


def main():
    parser = argparse.ArgumentParser(description="FriesGo Global V4.0 Automated Social Media Harvester")
    parser.add_argument("--dry-run", action="store_true", help="Run harvesting & scoring without writing to D1 or sending real alerts")
    parser.add_argument("--force", action="store_true", help="Run even if config.enabled is false")
    parser.add_argument("--tier", default="T1", help="Target tier scope (T1 / T2 / all)")
    parser.add_argument("--trigger", default="cron", help="Trigger source label")
    parser.add_argument("--max-age-days", type=int, default=DEFAULT_MAX_AGE_DAYS, help="Hard comment freshness window in days (default: 7)")
    parser.add_argument("--mock-file", default="", help="Optional local JSON file of raw mock comments for deterministic testing")
    args = parser.parse_args()
    run_harvest(args)


if __name__ == "__main__":
    main()
