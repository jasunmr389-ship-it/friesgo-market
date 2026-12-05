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
import email.utils
import hashlib
import html
import json
import os
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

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
    r"(?:subscribe\s+to\s+my\s+channel|check\s+out\s+my\s+channel|"
    r"we\s+are\s+(?:a\s+|an\s+)?(?:[\w-]+\s+){0,5}(?:manufacturer|exporter)\b|"
    r"we\s+are\s+a?\s*factory\b|"
    r"(?:send|email|forward)\s+(?:us\s+)?(?:your\s+)?(?:requirements|inquiry|inquiries|rfq)\s+to\b|"
    r"contact\s+us\s+for\s+best\s+price|made-in-china\.com|alibaba\.com|"
    r"\b(?:quran\s+tuition|online\s+tuition|tutoring\s+is\s+available|spell\s+caster|loan\s+offer)\b|"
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
    ("صمامات صناعية مورد", "ar", "valve_pipe", "Saudi Arabia"),
    ("مواسير HDPE مشاريع", "ar", "valve_pipe", "Saudi Arabia"),
    ("distributor pipa HDPE proyek", "id", "valve_pipe", "Indonesia"),
    ("báo giá ống HDPE công trình", "vi", "valve_pipe", "Vietnam"),
    ("монтаж ИТП БТП клапаны", "ru", "valve_pipe", "Kazakhstan"),
    ("балансировочный клапан Danfoss монтаж", "ru", "valve_pipe", "Kazakhstan"),
    ("distribuidor tubería HDPE válvulas", "es", "valve_pipe", "Mexico"),
    ("ท่อ HDPE งานโครงการ", "th", "valve_pipe", "Thailand"),
    ("district cooling balancing valve", "en", "valve_pipe", "United Arab Emirates"),
    ("DN150 PN16 flange valve", "en", "valve_pipe", "Nigeria"),
]

# Viral B2B TikTok hashtags focused on field installations & contractor projects (avoiding China factory spam)
TIKTOK_HASHTAG_SEEDS = [
    (["districtcooling", "mepcontractor"], "en", "valve_pipe", "United Arab Emirates"),
    (["монтажитп", "котельная"], "ru", "valve_pipe", "Kazakhstan"),
    (["proyekpipa", "pipahdpe"], "id", "valve_pipe", "Indonesia"),
    (["buttfusion", "hdpewelding"], "en", "valve_pipe", "Saudi Arabia"),
    (["industrialvalve", "pn16"], "en", "valve_pipe", "Nigeria"),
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
    ("building_materials", r"\bxps\b|extruded\s+polystyrene|tile\s+backer|wedi|sandwich\s+panel|thermal\s+insulation|пеноплэкс|утеплител|теплоизоляц|عزل\s*حراري"),
]

# Approximate Apify pay-per-result unit cost (USD per 1,000 results) for conservative budget accounting
APIFY_COST_PER_1K = {
    "tiktok": 1.00,
    "tiktok_posts": 4.00,
    "facebook": 2.20,
    "facebook_posts": 2.50,
    "facebook_ads": 5.00,
    "instagram": 1.80,
    "instagram_posts": 2.30,
    "linkedin": 2.00,
    "youtube": 0.60,
}

APIFY_ACTORS = {
    "tiktok": "clockworks~tiktok-comments-scraper",
    "tiktok_posts": "clockworks~tiktok-scraper",
    "facebook": "apify~facebook-comments-scraper",
    "facebook_posts": "apify~facebook-posts-scraper",
    "facebook_ads": "apify~facebook-ads-scraper",
    "instagram": "apify~instagram-scraper",
    "instagram_posts": "apify~instagram-scraper",
    "instagram_hashtag": "apify~instagram-hashtag-scraper",
    "linkedin_posts": "harvestapi~linkedin-post-search",
}

# V6.0 Universal Multi-Product Physical-Grade Gate & Short-Video Inquiry Booster
V6_INDUSTRIAL_SPEC_RE = re.compile(
    r"(?:\b(?:pn\s*1[06]|pn\s*25|pn\s*40|dn\s*[5-9]\d|dn\s*[1-9]\d{2,3}|pe\s*100|sdr\s*1[17]|hdpe|flang(?:e|ed)|"
    r"msv-?f2|staf-?sg|afp|vfg2|da\s*516|dpcv|balancing\s+valve|district\s+cooling|chiller\s+plant|tab\s+hvac|"
    r"xps\s+(?:board|insulation)|wedi|tile\s+backer|sandwich\s+panel|underfloor\s+heating|"
    r"11\s*kv|33\s*kv|xlpe|swa\s+cable|switchgear|transformer|rotary\s+screw|\d{2,3}\s*kw|"
    r"slurry\s+pump|cr27|tailings|warman|peb\s+steel|h-?beam|astm\s+a325|center\s+pivot|solar\s+borehole)\b|"
    r"бтп|итп|цтп|бмк|пто|ру\s*16|ру\s*25|ду\s*\d{2,3}|гост\s*33259|теплосет|сэндвич-?панел|пеноплэкс)",
    re.I,
)
V6_RETAIL_HARDWARE_RE = re.compile(
    r"(?:\b(?:(?:home|kitchen|bathroom)\s+(?:faucet|sink|tap|shower|plumbing)|shower\s+head|garden\s+hose|aquarium\s+pump|fish\s+tank|car\s+wash\s+pump|"
    r"household\s+wire|diy\s+home|valtec|stout|itap|wall-?hung\s+boiler)\b|"
    r"сантехник[аи]|для\s+дома\s+и\s+дачи|радиатор(?:ы|ов)\s+в\s+квартиру|электрический\s+тёплый\s+пол)",
    re.I,
)
V6_SHORT_VIDEO_INQUIRY_RE = re.compile(
    r"(?:\b(?:price|prices|cost|how\s+much|quote|quotation|catalog|catalogue|brochure|whatsapp|wa\b|dm\b|pm\b|inbox|"
    r"contact|supplier|factory|manufacturer|distributor|wholesale|order|buy|shipping|export|"
    r"harga|berapa|kirim|pesan|beli|grosir|pabrik|precio|cuanto|cuánto|cotización|proveedor|fábrica|"
    r"bao\s+nhiêu|giá|liên\s+hệ|nhà\s+máy|báo\s+giá|цена|прайс|сколько\s+стоит|оптом|поставщик)\b|"
    r"كم\s*السعر|بكام|السعر|كتالوج|واتساب|مورد|مصنع)",
    re.I,
)
IG_INDUSTRIAL_HASHTAGS = [
    ("монтажитп", "ru", "valve_pipe", "Kazakhstan"),
    ("бтпастана", "ru", "valve_pipe", "Kazakhstan"),
    ("котельнаяалматы", "ru", "valve_pipe", "Kazakhstan"),
    ("districtcooling", "en", "valve_pipe", "United Arab Emirates"),
    ("tabhvac", "en", "valve_pipe", "United Arab Emirates"),
    ("hdpepipe", "en", "valve_pipe", "Indonesia"),
    ("industrialvalve", "en", "valve_pipe", "Saudi Arabia"),
    ("xpsinsulation", "en", "building_materials", "Kazakhstan"),
    ("steelstructure", "en", "steel_fastener", "Saudi Arabia"),
    ("slurrypump", "en", "mining", "Chile"),
]

COUNTRY_TO_ISO2 = {v: k for k, v in ISO2_TO_COUNTRY.items()}

REPLY_VARIANTS = {
    "spec_expert": {
        "labelZh": "参数切入型",
        "promptHint": "Lead with engineering/technical specs (DN/PN/SDR/PE100/pressure rating & drawing/datasheet readiness), then invite WhatsApp/email.",
    },
    "factory_direct": {
        "labelZh": "工厂直发报价型",
        "promptHint": "Lead with China direct-factory FOB/CIF competitive quotation and bulk/container supply capability, then invite WhatsApp/email.",
    },
    "pain_switcher": {
        "labelZh": "痛点替代型",
        "promptHint": "Lead with reliable backup supply, fast production lead-time & strict 100% pressure-test quality guarantee to solve delays/leaks, then invite WhatsApp/email.",
    },
}

# Safely bridge Phase 3 SSRF-safe website crawler & DoH MX verifier (works whether run as script or module)
try:
    from scripts.enrich_contacts import crawl_domain_contacts as _crawl_domain_contacts, verify_email_mx as _verify_email_mx
except Exception:
    try:
        from enrich_contacts import crawl_domain_contacts as _crawl_domain_contacts, verify_email_mx as _verify_email_mx
    except Exception:
        _crawl_domain_contacts = None
        _verify_email_mx = None


def now_iso():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def select_bandit_arms(arms, platform, total_slots=10, primary_category="valve_pipe", min_primary_share=0.75, slot_idx=0):
    """80/20 UCB1 Bandit arm selector enforcing category anchor (>=75% valve_pipe) and language diversity."""
    pool = [a for a in (arms or []) if str(a.get("platform") or "").lower() == platform and str(a.get("status") or "active") != "retired"]
    if not pool:
        return []
    pri_pool = [a for a in pool if str(a.get("product_category") or "") == primary_category]
    oth_pool = [a for a in pool if str(a.get("product_category") or "") != primary_category]
    pri_target = min(len(pri_pool), max(1, int(round(total_slots * min_primary_share)))) if pri_pool else 0
    if total_slots == 10 and min_primary_share >= 0.75 and len(pri_pool) >= 8:
        pri_target = 8
    oth_target = min(len(oth_pool), max(0, total_slots - pri_target))

    def _pick_80_20(candidates, k_slots):
        if k_slots <= 0 or not candidates:
            return []
        pinned = [a for a in candidates if a.get("status") == "pinned"]
        probation = [a for a in candidates if a.get("status") == "probation"]
        active = [a for a in candidates if a.get("status") == "active"]
        pinned.sort(key=lambda a: -float(a.get("bandit_score") or 1.0))
        probation.sort(key=lambda a: (int(a.get("runs_count") or 0), -float(a.get("bandit_score") or 1.0)))
        active.sort(key=lambda a: (-float(a.get("bandit_score") or 1.0), int(a.get("runs_count") or 0)))

        # Reserve 20% exploration slots (at least 1 when k_slots >= 4)
        explore_k = max(1, k_slots // 5) if k_slots >= 4 else 0
        exploit_k = k_slots - explore_k
        chosen = []
        chosen_ids = set()

        # 1. Pinned arms first (human override)
        for a in pinned:
            if len(chosen) >= exploit_k:
                break
            chosen.append(a)
            chosen_ids.add(a["arm_id"])

        # 2. High-Bandit active arms with language diversity + subtle slot rotation among tied/top arms
        lang_seen = {a.get("lang") for a in chosen}
        ranked_active = active[:]
        if len(ranked_active) > exploit_k and exploit_k > 0:
            # Keep top-scoring proven winners at front while rotating equal-score cold-start arms cleanly
            top_tier = [a for a in ranked_active if float(a.get("bandit_score") or 0) > 2.6]
            mid_tier = [a for a in ranked_active if float(a.get("bandit_score") or 0) <= 2.6]
            if mid_tier:
                rot = (slot_idx * max(1, exploit_k)) % len(mid_tier)
                mid_tier = mid_tier[rot:] + mid_tier[:rot]
            ranked_active = top_tier + mid_tier

        # Pass A: maximize distinct languages
        for a in ranked_active:
            if len(chosen) >= exploit_k:
                break
            if a["arm_id"] in chosen_ids:
                continue
            if a.get("lang") not in lang_seen:
                chosen.append(a)
                chosen_ids.add(a["arm_id"])
                lang_seen.add(a.get("lang"))
        # Pass B: fill remaining exploit slots
        for a in ranked_active:
            if len(chosen) >= exploit_k:
                break
            if a["arm_id"] not in chosen_ids:
                chosen.append(a)
                chosen_ids.add(a["arm_id"])

        # 3. 20% Exploration slots: probation AI mutants first, then least-run active arms
        explore_pool = [a for a in probation if a["arm_id"] not in chosen_ids]
        least_run = sorted([a for a in active if a["arm_id"] not in chosen_ids], key=lambda a: (int(a.get("runs_count") or 0), -float(a.get("bandit_score") or 1.0)))
        explore_pool.extend(least_run)
        for a in explore_pool:
            if len(chosen) >= k_slots:
                break
            if a["arm_id"] not in chosen_ids:
                chosen.append(a)
                chosen_ids.add(a["arm_id"])
        return chosen[:k_slots]

    selected = _pick_80_20(pri_pool, pri_target) + _pick_80_20(oth_pool, oth_target)
    return selected[:total_slots]


def match_dynamic_negative_rules(text, negative_rules, scope="both", hit_counter=None):
    """Check text against live D1 self-evolving negative noise rules; return matched rule_id or empty string."""
    s = str(text or "").strip().lower()
    if not s or not negative_rules:
        return ""
    for r in negative_rules:
        r_scope = str(r.get("scope") or "both").lower()
        if r_scope != "both" and r_scope != scope:
            continue
        pat = str(r.get("pattern") or "").strip().lower()
        if len(pat) < 2:
            continue
        matched = False
        if "|" in pat:
            parts = [p.strip() for p in pat.split("|") if len(p.strip()) >= 2]
            matched = any(p in s for p in parts)
        else:
            matched = pat in s
        if matched:
            rid = str(r.get("rule_id") or "")
            if hit_counter is not None and rid:
                hit_counter[rid] = hit_counter.get(rid, 0) + 1
            return rid
    return ""


def choose_reply_variant(lang, signal_kind, variant_stats, idx_seed=0):
    """80/20 weighted opening-script variant selection (spec_expert / factory_direct / pain_switcher)."""
    if signal_kind == "pain_point":
        return "pain_switcher"
    all_keys = ["spec_expert", "factory_direct", "pain_switcher"]
    lang_rows = {
        str(r.get("variant_key") or ""): float(r.get("win_score") or 1.0)
        for r in (variant_stats or [])
        if str(r.get("lang") or "").lower() == str(lang or "en").lower()
    }
    # 20% deterministic exploration across variants; 80% best-performing variant for this language
    if idx_seed % 5 == 0 or not lang_rows:
        return all_keys[idx_seed % len(all_keys)]
    return max(all_keys, key=lambda k: lang_rows.get(k, 1.0))


def auto_enrich_grade_a_websites(candidates, allow_network=True, max_sites=8):
    """Phase 5B: Auto-chain Phase 3 SSRF-safe website crawl & DoH MX verification on Grade-A social leads."""
    if not allow_network or not candidates or (_crawl_domain_contacts is None and _verify_email_mx is None):
        return candidates
    crawled = 0
    mx_checked = 0
    for c in candidates:
        if c.get("intentGrade") != "A":
            continue
        web = str(c.get("contactWebsite") or "").strip()
        if web and _crawl_domain_contacts and crawled < max_sites and (not c.get("contactEmail") or not c.get("contactWhatsapp")):
            try:
                res = _crawl_domain_contacts(web, timeout=7)
                crawled += 1
                if res.get("ok"):
                    added = False
                    if not c.get("contactEmail") and res.get("emails"):
                        c["contactEmail"] = res["emails"][0]
                        added = True
                    if not c.get("contactWhatsapp") and res.get("whatsapps"):
                        c["contactWhatsapp"] = res["whatsapps"][0]
                        added = True
                    if not c.get("contactPhone") and res.get("phones"):
                        c["contactPhone"] = res["phones"][0]
                        added = True
                    if added:
                        c["websiteEnriched"] = True
                        c["intentScore"] = min(100, int(c.get("intentScore") or 85) + 5)
            except Exception as e:
                print(f"[WARN] Auto website enrich skipped ({web[:50]}): {e}")

        em = str(c.get("contactEmail") or "").strip()
        if em and _verify_email_mx and mx_checked < 12:
            try:
                mx_res = _verify_email_mx(em, timeout=6)
                mx_checked += 1
                c["emailMxStatus"] = str(mx_res.get("status") or "unknown")
                c["emailMxValid"] = bool(mx_res.get("deliverable"))
            except Exception:
                pass
    if crawled or mx_checked:
        print(f"[INFO] Phase 5B auto-enrichment: crawled {crawled} buyer website(s), MX-verified {mx_checked} email(s)")
    return candidates


def discover_competitors_from_leads(candidates, existing_watchlists):
    """Phase 5A: Autonomously discover high-buyer-density competitor channels/accounts from Grade A/B leads."""
    existing_urls = {str(w.get("profile_url") or "").strip().lower().rstrip("/") for w in (existing_watchlists or [])}
    buckets = {}
    for c in candidates or []:
        if c.get("intentGrade") not in ("A", "B"):
            continue
        plat = str(c.get("platform") or "").lower()
        profile_url = ""
        handle_name = ""
        if plat == "youtube":
            src_cid = str(c.get("sourceChannelId") or "").strip()
            src_title = str(c.get("sourceChannelTitle") or "").strip()
            if src_cid and src_cid.startswith("UC"):
                profile_url = f"https://www.youtube.com/channel/{src_cid}"
                handle_name = src_title or src_cid
        elif plat == "tiktok":
            creator = str(c.get("sourceCreatorHandle") or "").strip().lstrip("@")
            if creator:
                profile_url = f"https://www.tiktok.com/@{creator}"
                handle_name = f"@{creator}"
        elif plat == "facebook":
            page_url = str(c.get("sourcePageUrl") or "").strip()
            page_name = str(c.get("sourcePageName") or "").strip()
            if page_url.startswith("http"):
                profile_url = page_url
                handle_name = page_name or page_url[:60]

        if not profile_url or profile_url.lower().rstrip("/") in existing_urls:
            continue
        key = profile_url.lower().rstrip("/")
        b = buckets.setdefault(
            key,
            {
                "platform": plat,
                "handleOrName": handle_name[:110],
                "profileUrl": profile_url,
                "countryHint": c.get("countryEn") or "Saudi Arabia",
                "productCategory": c.get("productCategory") or "valve_pipe",
                "aCount": 0,
                "abCount": 0,
            },
        )
        b["abCount"] += 1
        if c.get("intentGrade") == "A":
            b["aCount"] += 1

    discovered = []
    for b in buckets.values():
        # Promote when a channel produces >=1 Grade-A buyer inquiry OR >=2 A/B buyer inquiries (prioritizing valve_pipe)
        if b["aCount"] >= 1 or b["abCount"] >= 2:
            discovered.append({
                "platform": b["platform"],
                "handleOrName": b["handleOrName"],
                "profileUrl": b["profileUrl"],
                "countryHint": b["countryHint"],
                "productCategory": b["productCategory"],
                "notes": f"V5.0自动发现（命中 {b['aCount']}A/{b['abCount']}AB 真实询盘）",
            })
    return discovered[:10]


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
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, (json.loads(raw) if raw.strip() else {})
    except urllib.error.HTTPError as e:
        body_snip = ""
        try:
            body_snip = e.read().decode("utf-8", errors="replace").strip().replace("\n", " ")[:240]
            body_snip = re.sub(r"(token|key)=[^&\s\"']+", r"\1=***", body_snip, flags=re.I)
        except Exception:
            pass
        raise RuntimeError(f"HTTP Error {e.code}: {e.reason}" + (f" | {body_snip}" if body_snip else "")) from None


def http_text(url, headers=None, timeout=15):
    hdrs = {"User-Agent": "Mozilla/5.0 (compatible; FriesGoBot/6.1)", "Accept": "text/html,application/xml,application/xhtml+xml,*/*"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs, method="GET")
    ctx = ssl.create_default_context()
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        return resp.read().decode("utf-8", errors="replace")


CHINA_BRAND_PEER_RE = re.compile(
    r"(?:"
    r"\b(?:covna|neway\s*valve|sufa|xinhai\s*valve|xinhaivalve|yuanda\s*valve|dazhong\s*valve|weidouli|dombor|"
    r"zgv\s*valve|kdv\s*valve|tanghai\s*valve|pov\s*valve|heark\s*valve|baltic\s*valve|"
    r"muyuan\s*(?:pump|slurry)?|naipu\s*mining|lesso|era\s*pipe|rifeng|kangtai\s*pipe|junxing\s*pipe|huasheng\s*pipe|jwell)\b|"
    r"\b[a-z0-9][a-z0-9\s._-]{1,32}co\.?,?\s*ltd\b|"
    r"\b(?:made\s+in\s+china|alibaba\.com|1688\.com)\b|\bwechat\s*[:：]|中国工厂|源头厂家"
    r")",
    re.I,
)
CHINA_FACTORY_PEER_RE = re.compile(
    r"(?:\b(?:made\s+in\s+china|china\s+(?:valve|pipe|factory|manufacturer|supplier)|chinese\s+(?:factory|manufacturer)|"
    r"wenzhou|taizhou|zhejiang|shandong|hebei|ningbo|guangzhou|shenzhen|foshan|suzhou|tianjin|yongjia|"
    r"shijiazhuang|dongguan|qingdao|wuxi|changzhou|dalian|xiamen|quanzhou|yuhuan|cangzhou|botou)\b|"
    r"\b[a-z0-9\s-]{2,30}\s+co\.?,?\s*ltd\b|alibaba\.com|1688\.com|\bwechat\s*[:：]|中国工厂|源头厂家|温州|浙江|山东|河北)",
    re.I,
)
LOCAL_BUYER_CUE_RE = re.compile(
    r"\b(?:rfq|boq|looking\s+for\s+(?:supplier|manufacturer|quote)|need\s+quote|tender|project\s+in|contractor|distributor|importer)\b|"
    r"куплю|ищем\s+поставщика|тендер|монтаж\s+итп|مطلوب|مناقص",
    re.I,
)
PEER_SWITCH_INTENT_RE = re.compile(r"\b(?:alternative\s+to|replace|instead\s+of)\b", re.I)


def is_chinese_factory_peer(text, handle=""):
    h = str(handle or "").strip()
    t = str(text or "").strip()
    combined = f"{h} {t}".strip()
    if not combined:
        return False
    # Handle / author identity matching a Chinese peer brand or factory must be vetoed unconditionally
    if h and (CHINA_BRAND_PEER_RE.search(h) or CHINA_FACTORY_PEER_RE.search(h)):
        return True
    if CHINA_BRAND_PEER_RE.search(combined) and not PEER_SWITCH_INTENT_RE.search(t):
        return True
    if CHINA_FACTORY_PEER_RE.search(combined) and not LOCAL_BUYER_CUE_RE.search(t):
        return True
    return False


HR_RECRUITING_NOISE_RE = re.compile(
    r"(?:"
    r"\b(?:hr\s+(?:executive|manager|officer|specialist|coordinator|generalist|partner)|"
    r"human\s+resources\s+(?:executive|manager|officer)|talent\s+acquisition|"
    r"overseas\s+recruit(?:ment|er)|manpower\s+(?:consultanc|agency|supply|recruitment)|staffing\s+agency|recruiter\s+at)\b|"
    r"\b(?:urgent(?:ly)?\s+(?:hiring|recruiting|vacanc(?:y|ies))|we\s+are\s+(?:hiring|recruiting)|now\s+hiring|"
    r"open\s+positions?|job\s+openings?|career\s+opportunit(?:y|ies)|apply\s+now|"
    r"(?:send|share|drop)\s+(?:your\s+)?(?:cv|resume)|walk-?in\s+interview|"
    r"free\s+(?:accommodation|food|visa|ticket)|food\s+provided|salary\s*[:：]|monthly\s+salary|"
    r"iti\s*/\s*vocational|foreman\s*[–\-]\s*(?:usd|qar|aed|sar)|irrigation\s+plumber)\b|"
    r"#(?:hiring|jobs|omanjobs|qatarjobs|uaejobs|saudijobs|dubaijobs|oilandgasjobs|plumberjobs|careers|jobsearch|recruitment)\b"
    r")",
    re.I,
)


def is_hr_recruiting_post(text, handle=""):
    combined = f"{handle} {text}".strip()
    return bool(combined and HR_RECRUITING_NOISE_RE.search(combined))


LINKEDIN_STRICT_BUYER_INTENT_RE = re.compile(
    r"(?:"
    r"\b(?:rfq|rfi|rfp|boq|bom|request\s+for\s+(?:quotation|quote|proposal)|invitation\s+to\s+bid|"
    r"looking\s+for\s+(?:a\s+|an\s+|reliable\s+)?(?:supplier|suppliers|manufacturer|manufacturers|vendor|vendors|distributor|quote|quotation)|"
    r"seeking\s+(?:a\s+|an\s+)?(?:supplier|suppliers|manufacturer|vendor|distributor|quote|quotation)|"
    r"need\s+(?:urgent\s+)?(?:supplier|suppliers|manufacturer|vendor|quote|quotation)|"
    r"urgently\s+(?:need|require|sourcing)\s+(?:valves?|pipes?|hdpe|pe100|xps|pump|pumps|cable|flange|flanges)|"
    r"sourcing\s+(?:for|valves?|pipes?|hdpe|pe100|xps|pump|pumps|cable|switchgear)|"
    r"(?:send|share)\s+(?:us\s+)?your\s+(?:quote|quotation|catalog|catalogue|price\s+list)|"
    r"invite\s+(?:suppliers|vendors|bids|quotations)|"
    r"procurement\s+(?:requirement|inquiry|rfq|tender)|"
    r"tender\s+(?:notice|inquiry|for\s+supply)|"
    r"(?:want|need|looking)\s+to\s+(?:buy|purchase|procure|source)|"
    r"vendor\s+registration|approved\s+vendor\s+list)\b|"
    r"مطلوب\s*(?:مورد|عرض\s*سعر)|مناقصة\s*توريد|"
    r"куплю|ищем\s+поставщика|запрос\s+кп|тендер\s+на\s+поставку"
    r")",
    re.I,
)

SUPPLIER_SELF_PROMO_RE = re.compile(
    r"(?:"
    r"\b(?:we\s+(?:supplied|supply|manufacture|produce|export)|project\s+spotlight|qualified\s+supplier\s+for|"
    r"senior\s+sales\s+manager|dealer\s+network\s+development|channel\s+management|"
    r"self-cleaning\s+design|full\s+bore,\s*low|contact\s+us\s+(?:today|now|for\s+a?\s*quote)|"
    r"dm\s+us\s+for\s+(?:catalog|quote)|our\s+factory|buyers?\s+guide|rfq\s+checklist)\b"
    r")",
    re.I,
)

LINKEDIN_EDU_CV_RE = re.compile(
    r"(?:"
    r"\b(?:crac\s+vs\s+crah|how\s+they\s+work|how\s+to\s+engineer|a\s+breakdown|"
    r"full\s+chiller\s+system\s+and\s+its\s+main\s+components|commissioning\s+checklist)\b|"
    r"##\s*experience"
    r")",
    re.I,
)


def is_supplier_self_promo(text, handle="", platform=""):
    combined = f"{handle} {text}".strip()
    if not combined:
        return False
    t = str(text or "")
    if LINKEDIN_STRICT_BUYER_INTENT_RE.search(t):
        return False
    if SUPPLIER_SELF_PROMO_RE.search(combined):
        return True
    if str(platform or "").lower() == "linkedin" and LINKEDIN_EDU_CV_RE.search(combined):
        return True
    return False


def is_linkedin_post_url(url):
    u = str(url or "").strip().lower()
    if "linkedin.com" not in u:
        return False
    return ("/posts/" in u) or ("/feed/update/" in u) or ("/pulse/" in u)


def fetch_apify_real_monthly_usage(token):
    """Query Apify official monthly usage endpoint to enforce accurate budget fuse including compute units."""
    tok = str(token or "").strip()
    if not tok:
        return None
    try:
        ep = f"https://api.apify.com/v2/users/me/usage/monthly?token={urllib.parse.quote(tok)}"
        _, resp = http_json(ep, timeout=10)
        data = (resp.get("data") if isinstance(resp, dict) and isinstance(resp.get("data"), dict) else resp) or {}
        for key in ("totalUsageCreditsUsdAfterVolumeDiscount", "totalUsageCreditsUsd", "totalUsageUsd"):
            val = data.get(key)
            if val is not None:
                return max(0.0, float(val))
    except Exception as e:
        print(f"[INFO] Apify real usage endpoint check skipped: {e}")
    return None


def fetch_youtube_channel_videos_zero_quota(channel_id, api_key="", max_results=5):
    """Discover latest videos for a YouTube channel at 0 quota via Atom RSS, falling back to 1-unit playlistItems (never 100-unit search.list)."""
    cid = str(channel_id or "").strip()
    if not cid:
        return []
    videos = []
    try:
        xml_txt = http_text(f"https://www.youtube.com/feeds/videos.xml?channel_id={urllib.parse.quote(cid)}", timeout=12)
        root = ET.fromstring(xml_txt)
        ns = {
            "atom": "http://www.w3.org/2005/Atom",
            "yt": "http://www.youtube.com/xml/schemas/2015",
        }
        ch_author = html.unescape(str(root.findtext("atom:author/atom:name", default="", namespaces=ns) or "")).strip()
        for entry in root.findall("atom:entry", ns)[:max_results]:
            vid = str(entry.findtext("yt:videoId", default="", namespaces=ns) or "").strip()
            vtitle = html.unescape(str(entry.findtext("atom:title", default="", namespaces=ns) or "")).strip()
            if vid:
                videos.append({"videoId": vid, "postTitle": vtitle, "channelTitle": ch_author})
        if videos:
            return videos
    except Exception:
        pass

    if api_key and cid.startswith("UC") and len(cid) > 4:
        uploads_id = "UU" + cid[2:]
        try:
            pqs = urllib.parse.urlencode({
                "part": "snippet",
                "playlistId": uploads_id,
                "maxResults": max_results,
                "key": api_key,
            })
            _, pdata = http_json(f"https://www.googleapis.com/youtube/v3/playlistItems?{pqs}", timeout=12)
            for it in pdata.get("items") or []:
                snip = it.get("snippet") or {}
                res_id = snip.get("resourceId") or {}
                vid = str(res_id.get("videoId") or "").strip()
                if vid:
                    videos.append({
                        "videoId": vid,
                        "postTitle": html.unescape(str(snip.get("title") or "")),
                        "channelTitle": html.unescape(str(snip.get("channelTitle") or "")),
                    })
        except Exception as e:
            print(f"[WARN] YouTube uploads playlist fetch failed ({cid}): {e}")
    return videos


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


def fallback_translate_zh(text, timeout=8):
    """3-tier guaranteed Chinese translator (Gemini -> Google GTX -> MyMemory) so ZERO untranslated items ever reach D1/WeChat."""
    s = str(text or "").strip()
    if not s:
        return "", ""
    # Skip if already predominantly Chinese
    if len(re.findall(r"[\u4E00-\u9FFF]", s)) >= max(3, len(s) // 4):
        return s[:400], "zh"

    # Tier 1: Gemini Flash Lite direct translation (immune to GTX 429)
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if api_key:
        try:
            _, gdata = http_json(
                "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent",
                method="POST",
                headers={"x-goog-api-key": api_key},
                payload={
                    "contents": [{"parts": [{"text": f'Translate this text accurately into concise Simplified Chinese. Return ONLY JSON {{"zh": "...", "lang": "2-letter ISO code"}}:\n{s[:400]}'}]}],
                    "generationConfig": {"temperature": 0.0},
                },
                timeout=12,
            )
            raw_t = gdata["candidates"][0]["content"]["parts"][0]["text"].strip()
            raw_t = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_t, flags=re.S).strip()
            parsed = json.loads(raw_t)
            if isinstance(parsed, dict) and parsed.get("zh"):
                return str(parsed["zh"]).strip()[:400], str(parsed.get("lang") or "").strip().lower()[:2]
        except Exception:
            pass

    # Tier 2: Free Google Translate GTX
    try:
        q = urllib.parse.quote(s[:450])
        url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q={q}"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        ctx = ssl.create_default_context()
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
        zh = "".join(str(seg[0]) for seg in (data[0] or []) if isinstance(seg, list) and seg and seg[0]).strip()
        det_lang = str(data[2]).strip().lower()[:2] if isinstance(data, list) and len(data) > 2 and data[2] else ""
        if zh:
            return zh[:400], det_lang
    except Exception:
        pass

    # Tier 3: Free MyMemory translation fallback
    try:
        q = urllib.parse.quote(s[:400])
        url = f"https://api.mymemory.translated.net/get?q={q}&langpair=autodetect|zh-CN"
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        ctx = ssl.create_default_context()
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            mdata = json.loads(resp.read().decode("utf-8", errors="replace"))
        zh = str(((mdata.get("responseData") or {}).get("translatedText")) or "").strip()
        if zh and "MYMEMORY WARNING" not in zh.upper():
            return zh[:400], ""
    except Exception:
        pass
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


def rule_score_comment(raw_item, max_age_days=0, negative_rules=None, rule_hits=None, reply_variant_stats=None, idx_seed=0):
    """Deterministic L0 pre-filter & B2B/pain-point/retail scorer with V6.0 physical-grade gate & short-video booster."""
    text = str(raw_item.get("commentText") or "").strip()
    plat_lower = str(raw_item.get("platform") or "youtube").lower()
    source_mode = str(raw_item.get("sourceMode") or "keyword_discovery").lower()
    meaningful_chars = re.sub(r"[^A-Za-z0-9\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u0900-\u09FF\u0E00-\u0E7F\u1000-\u109F\u1780-\u17FF\u4E00-\u9FFF]+", "", text)
    min_len = 2 if plat_lower in ("tiktok", "instagram", "facebook", "telegram") else 4
    if len(text) < min_len or len(meaningful_chars) < min_len:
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
    post_title_s = str(raw_item.get("postTitle") or "")
    combined_ctx = f"{text} {post_title_s}"
    author_ctx = f"{raw_item.get('authorHandle') or ''} {raw_item.get('authorName') or ''}".strip()
    if is_chinese_factory_peer(combined_ctx, author_ctx):
        return {
            "intentGrade": "C",
            "intentScore": 8,
            "commentZh": f"[疑似中国工厂/贸易同行] {text[:160]}",
        }
    if is_hr_recruiting_post(combined_ctx, author_ctx):
        return {
            "intentGrade": "C",
            "intentScore": 5,
            "commentZh": f"[HR招聘/猎头过滤] {text[:160]}",
        }
    if is_supplier_self_promo(combined_ctx, author_ctx, platform=plat_lower):
        return {
            "intentGrade": "C",
            "intentScore": 8,
            "commentZh": f"[同行/供应商自宣过滤] {text[:160]}",
        }
    if negative_rules:
        if match_dynamic_negative_rules(post_title_s, negative_rules, scope="video_title", hit_counter=rule_hits) or match_dynamic_negative_rules(
            text, negative_rules, scope="comment", hit_counter=rule_hits
        ):
            return {
                "intentGrade": "C",
                "intentScore": 5,
                "commentZh": f"[动态黑名单拦截] {text[:160]}",
            }
    has_ind_spec = bool(V6_INDUSTRIAL_SPEC_RE.search(combined_ctx))
    # V6.0 Physical-Grade Gate: drop consumer/DIY home hardware noise unless heavy industrial specs are present
    if V6_RETAIL_HARDWARE_RE.search(combined_ctx) and not has_ind_spec:
        return {
            "intentGrade": "C",
            "intentScore": 8,
            "commentZh": f"[物理分级剔除·民用五金/家装] {text[:160]}",
        }
    c_en, c_cn = detect_country(combined_ctx, raw_item.get("countryHint") or "")
    contacts = extract_contacts(text, c_en)
    has_ct = bool(contacts["contactEmail"] or contacts["contactPhone"] or contacts["contactWhatsapp"])
    has_hi = bool(HIGH_INTENT_RE.search(text))
    has_med = bool(MEDIUM_INTENT_RE.search(text))
    has_pain = bool(PAIN_POINT_RE.search(text))
    has_b2b = bool(B2B_BULK_RE.search(text)) or has_ind_spec
    has_short_inq = bool(V6_SHORT_VIDEO_INQUIRY_RE.search(text))
    is_retail = bool(RETAIL_NOISE_RE.search(text)) and not has_b2b
    reply_count = raw_item.get("replyCount")
    unreplied = reply_count == 0
    lang = detect_script_lang(text, raw_item.get("langHint") or (COUNTRY_META.get(c_en) or ("", "en", ""))[1])
    prod_cat = detect_product_category(combined_ctx, raw_item.get("productCategory") or "chemical_env")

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
    elif source_mode in ("ig_contractor_profile", "fb_advertiser_page"):
        grade, score = ("A", 84) if (has_ct or (has_b2b and has_ind_spec)) else ("B", 74)
        signal_kind = "b2b_entity_profile"
    elif source_mode in ("telegram_public_channel", "linkedin_public_rfq", "eng_forum_rfq"):
        grade, score = ("A", 86 if has_ct else 82) if (has_b2b or has_ct or has_med) else ("B", 70)
        signal_kind = "public_rfq_channel"
    elif has_ct and (has_med or has_short_inq):
        grade, score = "A", 82
    elif plat_lower in ("tiktok", "instagram", "facebook") and has_short_inq and not is_retail:
        # V6.0: TikTok/IG/FB buyers routinely leave short inquiry comments ("price?", "berapa?", "كم السعر", "DM") under industrial videos
        grade, score = ("A", 82) if has_b2b else ("B", 72)
        signal_kind = "short_video_inquiry"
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

    reply_variant = choose_reply_variant(lang, signal_kind, reply_variant_stats, idx_seed=idx_seed)

    return {
        "platform": str(raw_item.get("platform") or "youtube").lower(),
        "sourceMode": raw_item.get("sourceMode") or "keyword_discovery",
        "watchlistHandle": raw_item.get("watchlistHandle") or "",
        "watchlistId": str(raw_item.get("watchlistId") or "")[:64],
        "seedArmId": str(raw_item.get("seedArmId") or "")[:64],
        "sourceChannelId": str(raw_item.get("sourceChannelId") or "")[:80],
        "sourceChannelTitle": str(raw_item.get("sourceChannelTitle") or "")[:120],
        "sourceCreatorHandle": str(raw_item.get("sourceCreatorHandle") or "")[:120],
        "sourcePageUrl": str(raw_item.get("sourcePageUrl") or "")[:300],
        "sourcePageName": str(raw_item.get("sourcePageName") or "")[:120],
        "externalCommentId": raw_item.get("externalCommentId") or "",
        "authorChannelId": str(raw_item.get("authorChannelId") or "")[:80],
        "replyCount": reply_count,
        "bioEnriched": False,
        "websiteEnriched": False,
        "emailMxValid": None,
        "replyVariant": reply_variant,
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
        "postTitle": post_title_s[:240],
        "postTitleZh": "",
        "postUrl": str(raw_item.get("postUrl") or "")[:400],
        "publishedAt": pub_raw[:32] if pub_raw else now_iso()[:19] + "Z",
        "suggestedReply": default_native_reply(lang, raw_item.get("authorName"), prod_cat),
        **contacts,
    }


def enrich_with_gemini_batch(candidates, few_shot_examples=None):
    """Classify A/B/C B2B intent with live Few-Shot team feedback, translate to Chinese, and draft variant-guided reply."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or not candidates:
        return candidates

    # Only send A/B candidates (skip pure C noise to save tokens), chunked in 10-item batches for fast reliable responses
    idx_all = [i for i, c in enumerate(candidates) if c.get("intentGrade") in ("A", "B")][:40]
    if not idx_all:
        return candidates

    # Build Dynamic Few-Shot Calibration block from real team valid/noise clicks in D1
    few_shot_block = ""
    if isinstance(few_shot_examples, dict):
        pos_list = (few_shot_examples.get("positives") or [])[:5]
        neg_list = (few_shot_examples.get("negatives") or [])[:5]
        lines = []
        if pos_list:
            lines.append("Confirmed REAL B2B buyers approved by our sales team (learn from these -> grade A):")
            for ex in pos_list:
                lines.append(f"  + [{ex.get('product_category','')}] video='{str(ex.get('post_title') or '')[:60]}' comment='{str(ex.get('comment_text') or '')[:100]}'")
        if neg_list:
            lines.append("Confirmed NOISE/REJECTED items flagged by our sales team (learn from these -> grade C):")
            for ex in neg_list:
                lines.append(f"  - [{ex.get('feedback_status','')}] video='{str(ex.get('post_title') or '')[:60]}' comment='{str(ex.get('comment_text') or '')[:100]}'")
        if lines:
            few_shot_block = "\nTeam Calibration Examples (HIGHEST AUTHORITY):\n" + "\n".join(lines) + "\n"

    endpoints = [
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent",
    ]

    for start in range(0, len(idx_all), 6):
        idx_chunk = idx_all[start : start + 6]
        payload_items = [
            {
                "i": local_i,
                "platform": candidates[idx]["platform"],
                "countryHint": candidates[idx]["countryEn"],
                "postTitle": candidates[idx]["postTitle"][:100],
                "comment": candidates[idx]["commentText"][:260],
                "hasContact": bool(candidates[idx].get("contactPhone") or candidates[idx].get("contactEmail")),
                "replyAngle": REPLY_VARIANTS.get(candidates[idx].get("replyVariant") or "factory_direct", {}).get("promptHint", ""),
            }
            for local_i, idx in enumerate(idx_chunk)
        ]

        prompt = (
            "You are a B2B industrial export sales analyst for FriesGo Global (China factory-direct supplier whose #1 flagship focus is Industrial Valves — gate/butterfly/ball/check valves, flanges — and PE/HDPE/PE100 Pipes, Fittings & Butt/Electrofusion Welding Machines, plus industrial pumps & equipment).\n"
            "Analyze these social media comments. Return ONLY a raw JSON array with exact keys for each item:\n"
            '  {"i": int, "grade": "A"|"B"|"C", "score": 0-100, "countryEn": string, "lang": 2-letter code, '
            '"postTitleZh": "concise Chinese name of the video/product (<=32 chars)", '
            '"commentZh": "accurate concise Chinese translation of the comment (<=80 chars)", '
            '"suggestedReply": "natural, non-spammy 1-sentence B2B reply in the buyer\'s exact language following each item\'s replyAngle and referencing the specific valve/PE-pipe/equipment product (NO URLs)"}\n'
            "Strict B2B Grading Rules:\n"
            "- A (80-100): Real commercial/industrial/engineering buyer explicitly asking price/quote/wholesale/agent/delivery (especially for valves or PE/HDPE pipes/fittings/fusion machines), OR expressing pain/replacement need, OR leaving phone/WhatsApp/email.\n"
            "- B (45-79): Technical spec question (DN/PN/SDR/PE100/material), spare parts inquiry, OR small consumer/home-use price question (downgrade home-use/1-2HP retail shoppers to B).\n"
            "- C (0-44): Consumer home-appliance/automotive/medical repair (washing machine valve, toilet flush, kitchen faucet, car engine valve, heart valve), HR/recruitment/manpower job ads (URGENT HIRING, Foreman, Plumber, Salary, HR Executive, Open Positions, CV), supplier/factory/exporter self-promotion or project spotlights/brochures (we supplied, from COVNA, qualified supplier, sales manager spotlight), pure technical explainers/diagrams/resumes without buying intent, political/general chatter, joke, compliment, or irrelevant to buying industrial equipment (classify HR/self-promo/explainers as C with score 0-30).\n"
            f"{few_shot_block}"
            "Never fabricate certifications or stock. Output ONLY raw JSON array.\n"
            f"Input:\n{json.dumps(payload_items, ensure_ascii=False)}"
        )

        for ep in endpoints:
            try:
                _, data = http_json(
                    ep,
                    method="POST",
                    headers={"x-goog-api-key": api_key},
                    payload={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {
                            "temperature": 0.1,
                            "maxOutputTokens": 4096,
                            "responseMimeType": "application/json",
                        },
                    },
                    timeout=40,
                )
                txt = data["candidates"][0]["content"]["parts"][0]["text"].strip()
                txt = re.sub(r"^```(?:json)?\s*|\s*```$", "", txt, flags=re.S).strip()
                if not txt.startswith("[") and "[" in txt and "]" in txt:
                    txt = txt[txt.find("[") : txt.rfind("]") + 1]
                parsed = json.loads(txt)
                if isinstance(parsed, dict):
                    parsed = [parsed]
                if isinstance(parsed, list):
                    for enum_i, row in enumerate(parsed):
                        if not isinstance(row, dict):
                            continue
                        raw_i = row.get("i")
                        if isinstance(raw_i, int) and 0 <= raw_i < len(idx_chunk):
                            pos = idx_chunk[raw_i]
                        elif enum_i < len(idx_chunk):
                            pos = idx_chunk[enum_i]
                        else:
                            continue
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


def harvest_youtube_free(
    t1_countries,
    watchlists,
    max_comments=250,
    max_age_days=DEFAULT_MAX_AGE_DAYS,
    seed_arms=None,
    negative_rules=None,
    rule_hits=None,
    arm_metrics=None,
    category_anchor=None,
    trigger_source="cron",
):
    """Harvest strictly fresh (<= max_age_days) comments using FREE YouTube Data API v3 with V5.0 Bandit arm selection."""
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

    hour_slot = datetime.datetime.now(datetime.timezone.utc).hour // 6
    day_num = datetime.datetime.now(datetime.timezone.utc).timetuple().tm_yday
    slot_idx = day_num * 4 + hour_slot

    # V5.0: Prefer D1 Bandit-scored seed arms (80% top winners + 20% exploration, >=75% valve_pipe anchor)
    # V6.1: Cap at 6 slots and run keyword search.list only on slots 0/2 (or manual dispatch) to protect daily quota!
    anchor_cat = (category_anchor or {}).get("primaryCategory", "valve_pipe")
    anchor_share = float((category_anchor or {}).get("minShare", 0.75) or 0.75)
    run_kw_search = (hour_slot in (0, 2)) or (trigger_source == "workflow_dispatch")
    bandit_yt = select_bandit_arms(seed_arms, "youtube", total_slots=6, primary_category=anchor_cat, min_primary_share=anchor_share, slot_idx=slot_idx) if run_kw_search else []
    if not run_kw_search:
        selected_seeds = []
    elif bandit_yt:
        selected_seeds = [
            (
                str(a.get("lang") or "en"),
                str(a.get("query_text") or ""),
                str(a.get("product_category") or "valve_pipe"),
                str(a.get("country_hint") or "Saudi Arabia"),
                str(a.get("arm_id") or ""),
            )
            for a in bandit_yt
            if a.get("query_text")
        ]
    else:
        # Fallback to built-in round-robin seeds if offline or migration 0011 not yet applied
        priority_by_lang = []
        other_seeds = []
        for lang in sorted(active_langs):
            lang_pri = []
            for q, cat, c_hint in YT_LANG_SEEDS.get(lang, []):
                if cat == "valve_pipe":
                    lang_pri.append((lang, q, cat, c_hint, ""))
                else:
                    other_seeds.append((lang, q, cat, c_hint, ""))
            if lang_pri:
                priority_by_lang.append(lang_pri)
        priority_seeds = []
        max_depth = max((len(x) for x in priority_by_lang), default=0)
        for depth in range(max_depth):
            for grp in priority_by_lang:
                if depth < len(grp):
                    priority_seeds.append(grp[depth])
        pri_cnt = min(5, len(priority_seeds))
        oth_cnt = min(1, len(other_seeds))
        selected_seeds = [priority_seeds[(slot_idx * 5 + k) % len(priority_seeds)] for k in range(pri_cnt)] if priority_seeds else []
        selected_seeds += [other_seeds[(slot_idx + k) % len(other_seeds)] for k in range(oth_cnt)] if other_seeds else []

    if arm_metrics is not None:
        for _, _, _, _, aid in selected_seeds:
            if aid:
                arm_metrics.setdefault(aid, {"armId": aid, "freshComments": 0, "abLeads": 0, "costUsd": 0.0})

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
                "productCategory": wl.get("product_category") or "valve_pipe",
                "sourceMode": "competitor_watchlist",
                "watchlistHandle": wl.get("handle_or_name") or "",
                "watchlistId": str(wl.get("id") or ""),
                "seedArmId": "",
                "sourceChannelId": "",
                "sourceChannelTitle": wl.get("handle_or_name") or "",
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
            ch_videos = fetch_youtube_channel_videos_zero_quota(channel_id, api_key=api_key, max_results=5)
            for ch_v in ch_videos:
                vid = ch_v.get("videoId") or ""
                if not vid or vid in seen_videos:
                    continue
                seen_videos.add(vid)
                video_queue.append({
                    "videoId": vid,
                    "postTitle": ch_v.get("postTitle") or wl.get("handle_or_name") or "",
                    "countryHint": wl.get("country_hint") or "",
                    "langHint": "",
                    "productCategory": wl.get("product_category") or "valve_pipe",
                    "sourceMode": "competitor_watchlist",
                    "watchlistHandle": wl.get("handle_or_name") or "",
                    "watchlistId": str(wl.get("id") or ""),
                    "seedArmId": "",
                    "sourceChannelId": channel_id,
                    "sourceChannelTitle": ch_v.get("channelTitle") or wl.get("handle_or_name") or "",
                    "tier": wl.get("tier") or "T1",
                })

    # 2. Keyword video discovery: mix evergreen top-ranked relevance + 365d viewCount
    for s_idx, (lang, query, prod_cat, c_hint, arm_id) in enumerate(selected_seeds):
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
                if negative_rules and match_dynamic_negative_rules(v_title, negative_rules, scope="video_title", hit_counter=rule_hits):
                    continue
                video_queue.append({
                    "videoId": vid,
                    "postTitle": v_title,
                    "countryHint": c_hint,
                    "langHint": lang,
                    "productCategory": prod_cat,
                    "sourceMode": "keyword_discovery",
                    "watchlistHandle": "",
                    "watchlistId": "",
                    "seedArmId": arm_id,
                    "sourceChannelId": str(snip.get("channelId") or "").strip(),
                    "sourceChannelTitle": html.unescape(str(snip.get("channelTitle") or "")),
                    "tier": "T1",
                })
        except Exception as e:
            msg_e = str(e)
            if "429" in msg_e or "quotaExceeded" in msg_e:
                print(f"[WARN] YouTube search quota exhausted (429); stopping keyword search loop early and keeping zero-quota watchlist RSS.")
                break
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
        f"[INFO] YouTube queued {len(video_queue)} active commented videos (filtered from {raw_v_cnt} found across {len(selected_seeds)} "
        f"{'Bandit' if bandit_yt else 'builtin'} seeds; strict comment freshness <= {max_age_days}d)"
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
                    break
                txt = str(sn.get("textDisplay") or "").strip()
                if not txt:
                    continue
                author_ch_id = str(((sn.get("authorChannelId") or {}).get("value")) or "").strip()
                reply_count = int(th_snip.get("totalReplyCount") or 0)
                if arm_metrics is not None and v.get("seedArmId") and v["seedArmId"] in arm_metrics:
                    arm_metrics[v["seedArmId"]]["freshComments"] += 1
                raw_items.append({
                    "platform": "youtube",
                    "sourceMode": v["sourceMode"],
                    "watchlistHandle": v["watchlistHandle"],
                    "watchlistId": v.get("watchlistId") or "",
                    "seedArmId": v.get("seedArmId") or "",
                    "sourceChannelId": v.get("sourceChannelId") or "",
                    "sourceChannelTitle": v.get("sourceChannelTitle") or "",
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


def harvest_apify_platforms(
    enabled_platforms,
    watchlists,
    remaining_usd,
    max_comments=250,
    max_age_days=DEFAULT_MAX_AGE_DAYS,
    trigger_source="cron",
    seed_arms=None,
    negative_rules=None,
    rule_hits=None,
    arm_metrics=None,
):
    """Harvest fresh (<= max_age_days) TikTok / Facebook / Facebook Ad Library / Instagram comments via Apify with strict budget fuse."""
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

    hour_slot = datetime.datetime.now(datetime.timezone.utc).hour // 6
    day_slot = datetime.datetime.now(datetime.timezone.utc).timetuple().tm_yday * 2 + (hour_slot // 2)

    def _rotate_pick(lst, count, offset):
        if len(lst) <= count:
            return list(lst)
        start = offset % len(lst)
        return [lst[(start + i) % len(lst)] for i in range(count)]

    # 1. Watchlist-targeted scraping (highest precision; supports BOTH direct post URLs AND brand profile/page URLs!)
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

        # Rotate through watchlists across runs so all 24+ Valve/PE competitors get scanned without blowing budget
        picked_items = _rotate_pick(items, 3, day_slot)
        wl_lookup = {str(w["profile_url"]).rstrip("/").lower(): w for w in items}
        post_to_wl = {}
        direct_post_urls = []
        profile_items = []

        for w in picked_items:
            u = str(w.get("profile_url") or "").strip()
            if not u:
                continue
            ul = u.lower()
            if plat == "tiktok":
                if "/video/" in ul:
                    direct_post_urls.append(u)
                    post_to_wl[u.split("?")[0].rstrip("/").lower()] = w
                else:
                    profile_items.append(w)
            elif plat == "facebook":
                if any(tok in ul for tok in ("/posts/", "/videos/", "/reel/", "/photo", "/permalink", "/share/p/", "story_fbid")):
                    direct_post_urls.append(u)
                    post_to_wl[u.split("?")[0].rstrip("/").lower()] = w
                else:
                    profile_items.append(w)
            else:  # instagram
                if any(tok in ul for tok in ("/p/", "/reel/", "/tv/")):
                    direct_post_urls.append(u)
                    post_to_wl[u.split("?")[0].rstrip("/").lower()] = w
                else:
                    profile_items.append(w)

        # Step 1a: Resolve brand profile/page watchlists into fresh commented post URLs
        if profile_items and (remaining_usd - est_usd) >= 0.12:
            try:
                if plat == "tiktok":
                    handles = []
                    handle_map = {}
                    for w in profile_items[:2]:
                        m_h = re.search(r"/@([A-Za-z0-9._-]+)", str(w.get("profile_url") or ""))
                        if m_h:
                            h_clean = m_h.group(1)
                            handles.append(h_clean)
                            handle_map[h_clean.lower()] = w
                    if handles:
                        ep_p = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['tiktok_posts']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=65"
                        _, p_rows = http_json(
                            ep_p,
                            method="POST",
                            payload={
                                "profiles": handles,
                                "resultsPerPage": 4,
                                "oldestPostDateUnified": f"{max(max_age_days, 14)} days",
                                "shouldDownloadVideos": False,
                                "shouldDownloadCovers": False,
                            },
                            timeout=75,
                        )
                        if isinstance(p_rows, list):
                            est_usd += (len(p_rows) / 1000.0) * APIFY_COST_PER_1K["tiktok_posts"]
                            for pr in p_rows:
                                if not isinstance(pr, dict):
                                    continue
                                vurl = str(pr.get("webVideoUrl") or pr.get("url") or "").strip().split("?")[0]
                                ccnt = int(pr.get("commentCount") or 0)
                                if vurl and "/video/" in vurl and ccnt > 0 and len(direct_post_urls) < 4:
                                    direct_post_urls.append(vurl)
                                    ah = str(((pr.get("authorMeta") or {}).get("name")) or "").lower()
                                    post_to_wl[vurl.rstrip("/").lower()] = handle_map.get(ah, profile_items[0])
                elif plat == "facebook":
                    fb_pages = [w["profile_url"] for w in profile_items[:2]]
                    ep_p = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['facebook_posts']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=65"
                    _, p_rows = http_json(
                        ep_p,
                        method="POST",
                        payload={
                            "startUrls": [{"url": u} for u in fb_pages],
                            "resultsLimit": 6,
                            "onlyPostsNewerThan": f"{max(max_age_days, 30)} days",
                        },
                        timeout=75,
                    )
                    if isinstance(p_rows, list):
                        est_usd += (len(p_rows) / 1000.0) * APIFY_COST_PER_1K["facebook_posts"]
                        for pr in p_rows:
                            if not isinstance(pr, dict):
                                continue
                            purl = str(pr.get("url") or pr.get("topLevelUrl") or pr.get("postUrl") or "").strip()
                            ccnt = int(pr.get("comments") or pr.get("commentsCount") or 0)
                            if purl.startswith("http") and ccnt > 0 and len(direct_post_urls) < 4:
                                direct_post_urls.append(purl)
                                page_src = str(pr.get("pageUrl") or pr.get("facebookUrl") or "").rstrip("/").lower()
                                post_to_wl[purl.split("?")[0].rstrip("/").lower()] = wl_lookup.get(page_src, profile_items[0])
                elif plat == "instagram":
                    ig_profiles = [w["profile_url"] for w in profile_items[:2]]
                    ep_p = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['instagram_posts']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=65"
                    _, p_rows = http_json(
                        ep_p,
                        method="POST",
                        payload={
                            "directUrls": ig_profiles,
                            "resultsType": "posts",
                            "resultsLimit": 4,
                        },
                        timeout=75,
                    )
                    if isinstance(p_rows, list):
                        est_usd += (len(p_rows) / 1000.0) * APIFY_COST_PER_1K["instagram_posts"]
                        ig_embedded = 0
                        for pr in p_rows:
                            if not isinstance(pr, dict):
                                continue
                            purl = str(pr.get("url") or "").strip()
                            owner = str(pr.get("ownerUsername") or "").strip().lower()
                            wl_ref = wl_lookup.get(f"https://www.instagram.com/{owner}", profile_items[0])
                            caption = str(pr.get("caption") or wl_ref.get("handle_or_name") or "Instagram Post")[:160]
                            # Extract embedded latestComments immediately at ZERO extra actor cost!
                            for cm in (pr.get("latestComments") or []):
                                if not isinstance(cm, dict) or len(raw_items) >= max_comments:
                                    continue
                                c_ts = str(cm.get("timestamp") or pr.get("timestamp") or "").strip()
                                if c_ts and not is_within_max_age(c_ts, max_age_days):
                                    continue
                                c_txt = str(cm.get("text") or "").strip()
                                if not c_txt:
                                    continue
                                c_author = str(cm.get("ownerUsername") or "Instagram User")
                                raw_items.append({
                                    "platform": "instagram",
                                    "sourceMode": "competitor_watchlist",
                                    "watchlistHandle": wl_ref.get("handle_or_name") or owner,
                                    "watchlistId": str(wl_ref.get("id") or ""),
                                    "seedArmId": "",
                                    "externalCommentId": str(cm.get("id") or ""),
                                    "replyCount": int(cm.get("repliesCount") or 0) if "repliesCount" in cm else None,
                                    "countryHint": wl_ref.get("country_hint") or "",
                                    "langHint": "",
                                    "tier": wl_ref.get("tier") or "T1",
                                    "productCategory": wl_ref.get("product_category") or "valve_pipe",
                                    "authorName": c_author,
                                    "authorHandle": c_author,
                                    "authorProfileUrl": f"https://www.instagram.com/{c_author}/" if c_author else "",
                                    "commentText": c_txt,
                                    "postTitle": caption,
                                    "postUrl": purl or wl_ref.get("profile_url") or "",
                                    "publishedAt": c_ts or now_iso(),
                                })
                                ig_embedded += 1
                            ccnt = int(pr.get("commentsCount") or 0)
                            if purl and any(tok in purl.lower() for tok in ("/p/", "/reel/")) and ccnt > len(pr.get("latestComments") or []) and len(direct_post_urls) < 3:
                                direct_post_urls.append(purl)
                                post_to_wl[purl.split("?")[0].rstrip("/").lower()] = wl_ref
                        if ig_embedded:
                            print(f"[INFO] Apify Instagram watchlist posts embedded {ig_embedded} fresh comment(s) (<= {max_age_days}d)")
            except Exception as e:
                print(f"[WARN] Apify {plat} watchlist post-discovery error: {e}")

        if not direct_post_urls or len(raw_items) >= max_comments:
            continue

        actor = APIFY_ACTORS[plat]
        if plat == "tiktok":
            actor_input = {"postURLs": direct_post_urls[:4], "commentsPerPost": min(20, cap_comments)}
        elif plat == "facebook":
            actor_input = {"startUrls": [{"url": u} for u in direct_post_urls[:4]], "resultsLimit": cap_comments}
        else:
            actor_input = {"directUrls": direct_post_urls[:4], "resultsType": "comments", "resultsLimit": cap_comments}

        try:
            endpoint = f"https://api.apify.com/v2/acts/{actor}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=90"
            _, rows = http_json(endpoint, method="POST", payload=actor_input, timeout=100)
            if isinstance(rows, list):
                est_usd += (len(rows) / 1000.0) * unit_cost
                for r in rows[:cap_comments]:
                    if not isinstance(r, dict):
                        continue
                    pub_ts = str(r.get("createTimeISO") or r.get("date") or r.get("timestamp") or "").strip()
                    if pub_ts and not is_within_max_age(pub_ts, max_age_days):
                        continue
                    txt = str(r.get("text") or r.get("comment") or r.get("message") or "").strip()
                    if not txt:
                        continue
                    post_url = str(r.get("postUrl") or r.get("facebookUrl") or r.get("videoWebUrl") or r.get("inputUrl") or direct_post_urls[0])
                    pk = post_url.split("?")[0].rstrip("/").lower()
                    wl_ref = post_to_wl.get(pk) or wl_lookup.get(pk) or picked_items[0]
                    author = str(r.get("uniqueId") or r.get("profileName") or r.get("ownerUsername") or r.get("author") or "Social User")
                    raw_items.append({
                        "platform": plat,
                        "sourceMode": "competitor_watchlist",
                        "watchlistHandle": wl_ref.get("handle_or_name") or "",
                        "watchlistId": str(wl_ref.get("id") or ""),
                        "seedArmId": "",
                        "externalCommentId": str(r.get("cid") or r.get("id") or r.get("commentId") or ""),
                        "replyCount": int(r.get("replyCommentTotal") or 0) if "replyCommentTotal" in r else None,
                        "countryHint": wl_ref.get("country_hint") or "",
                        "langHint": "",
                        "tier": wl_ref.get("tier") or "T1",
                        "productCategory": wl_ref.get("product_category") or "valve_pipe",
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

    # 2. Bandit-driven TikTok 7-day hashtag/keyword discovery (slots 0/2 or manual dispatch; ~$0.05/run)
    should_run_tt_kw = (
        "tiktok" in enabled_platforms
        and (remaining_usd - est_usd) >= 0.30
        and (hour_slot in (0, 2) or trigger_source == "workflow_dispatch")
    )
    if should_run_tt_kw:
        candidate_tt_runs = []
        bandit_tt = select_bandit_arms(seed_arms, "tiktok", total_slots=2, primary_category="valve_pipe", min_primary_share=1.0, slot_idx=day_slot)
        if bandit_tt:
            for a in bandit_tt:
                atype = str(a.get("arm_type") or "keyword").lower()
                qraw = str(a.get("query_text") or "").strip()
                if not qraw:
                    continue
                if atype == "hashtag":
                    tags = [t.strip().lstrip("#") for t in qraw.split(",") if t.strip()]
                    candidate_tt_runs.append(("hashtag", tags, "#" + "/#".join(tags), str(a.get("lang") or "en"), str(a.get("product_category") or "valve_pipe"), str(a.get("country_hint") or "Saudi Arabia"), str(a.get("arm_id") or "")))
                else:
                    candidate_tt_runs.append(("keyword", [qraw], qraw, str(a.get("lang") or "en"), str(a.get("product_category") or "valve_pipe"), str(a.get("country_hint") or "Saudi Arabia"), str(a.get("arm_id") or "")))
        else:
            if TIKTOK_HASHTAG_SEEDS:
                tags, tt_lang, tt_cat, tt_country = TIKTOK_HASHTAG_SEEDS[day_slot % len(TIKTOK_HASHTAG_SEEDS)]
                candidate_tt_runs.append(("hashtag", tags, "#" + "/#".join(tags), tt_lang, tt_cat, tt_country, ""))
            if TIKTOK_KEYWORD_SEEDS:
                kw, tt_lang, tt_cat, tt_country = TIKTOK_KEYWORD_SEEDS[day_slot % len(TIKTOK_KEYWORD_SEEDS)]
                candidate_tt_runs.append(("keyword", [kw], kw, tt_lang, tt_cat, tt_country, ""))

        for tt_mode, tt_terms, tt_query, tt_lang, tt_cat, tt_country, tt_arm_id in candidate_tt_runs:
            if (remaining_usd - est_usd) < 0.30:
                break
            arm_cost = 0.0
            if arm_metrics is not None and tt_arm_id:
                arm_metrics.setdefault(tt_arm_id, {"armId": tt_arm_id, "freshComments": 0, "abLeads": 0, "costUsd": 0.0})
            try:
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
                _, vids = http_json(ep_search, method="POST", payload=search_payload, timeout=85)
                est_usd += 0.03
                arm_cost += 0.03
                video_meta = {}
                if isinstance(vids, list):
                    c_add = (len(vids) / 1000.0) * 4.0
                    est_usd += c_add
                    arm_cost += c_add
                    ranked_vids = []
                    for v in vids:
                        if not isinstance(v, dict):
                            continue
                        vurl = str(v.get("webVideoUrl") or v.get("url") or "").strip().split("?")[0]
                        ccnt = int(v.get("commentCount") or 0)
                        vtext = str(v.get("text") or tt_query)[:180]
                        creator_h = str(((v.get("authorMeta") or {}).get("name")) or "").strip()
                        if not vurl or "/video/" not in vurl or ccnt <= 0 or VIDEO_NOISE_RE.search(vtext):
                            continue
                        if is_chinese_factory_peer(vtext, creator_h):
                            continue
                        if negative_rules and match_dynamic_negative_rules(vtext, negative_rules, scope="video_title", hit_counter=rule_hits):
                            continue
                        ranked_vids.append((ccnt, vurl, vtext, creator_h))
                    ranked_vids.sort(key=lambda x: -x[0])
                    for _, vurl, vtitle, creator_h in ranked_vids[:3]:
                        video_meta[vurl.lower()] = {"url": vurl, "title": vtitle, "creator": creator_h}
                if not video_meta:
                    if arm_metrics is not None and tt_arm_id in arm_metrics:
                        arm_metrics[tt_arm_id]["costUsd"] += arm_cost
                    print(f"[INFO] Apify TikTok {tt_mode} '{tt_query}' returned 0 commented videos in last {max_age_days}d; checking backup Valve/PE seed")
                    continue
                ep_cm = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['tiktok']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=75"
                _, crows = http_json(
                    ep_cm,
                    method="POST",
                    payload={"postURLs": [m["url"] for m in video_meta.values()], "commentsPerPost": 15},
                    timeout=85,
                )
                if isinstance(crows, list):
                    c_add = (len(crows) / 1000.0) * APIFY_COST_PER_1K["tiktok"]
                    est_usd += c_add
                    arm_cost += c_add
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
                        purl = str(r.get("videoWebUrl") or r.get("submittedVideoUrl") or list(video_meta.values())[0]["url"]).split("?")[0]
                        vm = video_meta.get(purl.lower()) or {}
                        vtitle = vm.get("title") or tt_query
                        creator_h = vm.get("creator") or ""
                        author = str(r.get("uniqueId") or r.get("userName") or "TikTok User")
                        raw_items.append({
                            "platform": "tiktok",
                            "sourceMode": "keyword_discovery",
                            "watchlistHandle": "",
                            "watchlistId": "",
                            "seedArmId": tt_arm_id,
                            "sourceCreatorHandle": creator_h,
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
                    if arm_metrics is not None and tt_arm_id in arm_metrics:
                        arm_metrics[tt_arm_id]["freshComments"] += tt_fresh
                        arm_metrics[tt_arm_id]["costUsd"] += arm_cost
                    print(f"[INFO] Apify TikTok {tt_mode} '{tt_query}' returned {tt_fresh} fresh comments (<= {max_age_days}d), est=${est_usd:.4f}")
                break
            except Exception as e:
                print(f"[WARN] Apify TikTok {tt_mode} discovery skipped ({tt_query}): {e}")

    # 3. Phase 5B: Facebook Ad Library paid-ad competitor comment interception (runs on slots 1/3 or manual dispatch; strictly budget-gated)
    should_run_fb_ads = (
        "facebook" in enabled_platforms
        and (remaining_usd - est_usd) >= 0.40
        and (hour_slot in (1, 3) or trigger_source == "workflow_dispatch")
    )
    if should_run_fb_ads:
        fb_arms = select_bandit_arms(seed_arms, "facebook_ads", total_slots=1, primary_category="valve_pipe", min_primary_share=1.0, slot_idx=day_slot)
        if fb_arms:
            fa = fb_arms[0]
            fb_q = str(fa.get("query_text") or "HDPE pipe")
            fb_lang = str(fa.get("lang") or "en")
            fb_country = str(fa.get("country_hint") or "Saudi Arabia")
            fb_cat = str(fa.get("product_category") or "valve_pipe")
            fb_arm_id = str(fa.get("arm_id") or "")
            iso2 = COUNTRY_TO_ISO2.get(fb_country, "ALL")
            fb_arm_cost = 0.0
            if arm_metrics is not None and fb_arm_id:
                arm_metrics.setdefault(fb_arm_id, {"armId": fb_arm_id, "freshComments": 0, "abLeads": 0, "costUsd": 0.0})
            try:
                ad_lib_url = (
                    f"https://www.facebook.com/ads/library/?active_status=active&ad_type=all"
                    f"&country={urllib.parse.quote(iso2)}&is_targeted_country=false&media_type=all"
                    f"&q={urllib.parse.quote(fb_q)}&search_type=keyword_unordered"
                )
                ep_ads = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['facebook_ads']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=75"
                # apify~facebook-ads-scraper requires `startUrls` (array of {url}) + `resultsLimit`
                _, ads = http_json(
                    ep_ads,
                    method="POST",
                    payload={"startUrls": [{"url": ad_lib_url}], "resultsLimit": 6},
                    timeout=85,
                )
                est_usd += 0.03
                fb_arm_cost += 0.03
                ad_targets = {}
                fb_ad_entities = 0
                if isinstance(ads, list):
                    c_add = (len(ads) / 1000.0) * APIFY_COST_PER_1K["facebook_ads"]
                    est_usd += c_add
                    fb_arm_cost += c_add
                    for ad in ads:
                        if not isinstance(ad, dict):
                            continue
                        snap = ad.get("snapshot") if isinstance(ad.get("snapshot"), dict) else {}
                        page_url = str(ad.get("pageProfileUri") or snap.get("page_profile_uri") or ad.get("pageUrl") or "").strip()
                        page_name = str(ad.get("pageName") or snap.get("page_name") or fb_q).strip()
                        ad_body = str(((snap.get("body") or {}).get("text") if isinstance(snap.get("body"), dict) else snap.get("body")) or ad.get("adText") or ad.get("title") or "").strip()
                        link_url = str(snap.get("link_url") or ad.get("linkUrl") or "").strip()
                        ad_id = str(ad.get("adArchiveID") or ad.get("adArchiveId") or ad.get("pageID") or page_url or page_name).strip()
                        if page_url.startswith("http") and "facebook.com" in page_url.lower() and not is_chinese_factory_peer(f"{ad_body} {page_name}", page_name):
                            if len(ad_targets) < 3:
                                ad_targets[page_url.rstrip("/").lower()] = {"url": page_url, "name": page_name[:120]}
                            if fb_ad_entities < 4:
                                raw_items.append({
                                    "platform": "facebook",
                                    "sourceMode": "fb_advertiser_page",
                                    "watchlistHandle": page_name[:80],
                                    "watchlistId": "",
                                    "seedArmId": fb_arm_id,
                                    "externalCommentId": f"fb_ad_{hashlib.sha1(ad_id.encode('utf-8')).hexdigest()[:14]}",
                                    "replyCount": None,
                                    "countryHint": fb_country,
                                    "langHint": fb_lang,
                                    "tier": "T1",
                                    "productCategory": fb_cat,
                                    "authorName": page_name[:120],
                                    "authorHandle": page_name[:120],
                                    "authorProfileUrl": page_url,
                                    "commentText": f"[FB活跃投放本地分销商/工程商 · {fb_q}] {ad_body[:320]} {link_url}".strip(),
                                    "postTitle": f"[FB广告主主体] {page_name[:90]} - {fb_q}",
                                    "postUrl": page_url,
                                    "publishedAt": now_iso(),
                                })
                                fb_ad_entities += 1
                fb_post_targets = {}
                if ad_targets and (remaining_usd - est_usd) >= 0.25:
                    # Step 1: Discover active commented post URLs from advertiser pages (facebook-comments-scraper requires Post URLs, not Page URLs)
                    ep_fb_posts = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['facebook_posts']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=65"
                    _, ad_posts = http_json(
                        ep_fb_posts,
                        method="POST",
                        payload={
                            "startUrls": [{"url": m["url"]} for m in list(ad_targets.values())[:2]],
                            "resultsLimit": 5,
                            "onlyPostsNewerThan": f"{max(max_age_days, 30)} days",
                        },
                        timeout=75,
                    )
                    if isinstance(ad_posts, list):
                        c_add = (len(ad_posts) / 1000.0) * APIFY_COST_PER_1K["facebook_posts"]
                        est_usd += c_add
                        fb_arm_cost += c_add
                        for ap in ad_posts:
                            if not isinstance(ap, dict):
                                continue
                            purl = str(ap.get("url") or ap.get("topLevelUrl") or ap.get("postUrl") or "").strip()
                            ccnt = int(ap.get("comments") or ap.get("commentsCount") or 0)
                            if purl.startswith("http") and ccnt > 0 and len(fb_post_targets) < 4:
                                psrc = str(ap.get("pageUrl") or ap.get("facebookUrl") or "").rstrip("/").lower()
                                tmeta = ad_targets.get(psrc) or list(ad_targets.values())[0]
                                fb_post_targets[purl.split("?")[0].rstrip("/").lower()] = {"postUrl": purl, "pageUrl": tmeta["url"], "name": tmeta["name"]}
                if fb_post_targets and (remaining_usd - est_usd) >= 0.20:
                    ep_fb_cm = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['facebook']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=75"
                    _, fb_rows = http_json(
                        ep_fb_cm,
                        method="POST",
                        payload={"startUrls": [{"url": m["postUrl"]} for m in fb_post_targets.values()], "resultsLimit": 15},
                        timeout=85,
                    )
                    fb_fresh = 0
                    if isinstance(fb_rows, list):
                        c_add = (len(fb_rows) / 1000.0) * APIFY_COST_PER_1K["facebook"]
                        est_usd += c_add
                        fb_arm_cost += c_add
                        for r in fb_rows:
                            if not isinstance(r, dict):
                                continue
                            pub_ts = str(r.get("date") or r.get("timestamp") or "").strip()
                            if pub_ts and not is_within_max_age(pub_ts, max_age_days):
                                continue
                            txt = str(r.get("text") or r.get("comment") or r.get("message") or "").strip()
                            if not txt:
                                continue
                            purl = str(r.get("facebookUrl") or r.get("inputUrl") or list(fb_post_targets.values())[0]["postUrl"])
                            tmeta = fb_post_targets.get(purl.split("?")[0].rstrip("/").lower()) or list(fb_post_targets.values())[0]
                            author = str(r.get("profileName") or r.get("author") or "Facebook Buyer")
                            raw_items.append({
                                "platform": "facebook",
                                "sourceMode": "fb_ad_library",
                                "watchlistHandle": tmeta["name"],
                                "watchlistId": "",
                                "seedArmId": fb_arm_id,
                                "sourcePageUrl": tmeta["pageUrl"],
                                "sourcePageName": tmeta["name"],
                                "externalCommentId": str(r.get("id") or r.get("commentId") or ""),
                                "replyCount": int(r.get("commentsCount") or 0) if "commentsCount" in r else None,
                                "countryHint": fb_country,
                                "langHint": fb_lang,
                                "tier": "T1",
                                "productCategory": fb_cat,
                                "authorName": author,
                                "authorHandle": author,
                                "authorProfileUrl": str(r.get("profileUrl") or ""),
                                "commentText": txt,
                                "postTitle": f"[FB竞品广告] {tmeta['name']} - {fb_q}",
                                "postUrl": purl,
                                "publishedAt": pub_ts or now_iso(),
                            })
                            fb_fresh += 1
                    if arm_metrics is not None and fb_arm_id in arm_metrics:
                        arm_metrics[fb_arm_id]["freshComments"] += fb_fresh
                        arm_metrics[fb_arm_id]["costUsd"] += fb_arm_cost
                    print(f"[INFO] Apify FB Ad Library '{fb_q}' ({iso2}) scanned {len(ad_targets)} advertiser pages / {len(fb_post_targets)} active posts -> {fb_fresh} fresh comments (<= {max_age_days}d), est=${est_usd:.4f}")
                else:
                    if arm_metrics is not None and fb_arm_id in arm_metrics:
                        arm_metrics[fb_arm_id]["costUsd"] += fb_arm_cost
                    print(f"[INFO] Apify FB Ad Library '{fb_q}' ({iso2}) found {len(ad_targets)} active advertiser page(s), {len(fb_post_targets)} commented post(s)")
            except Exception as e:
                print(f"[WARN] Apify FB Ad Library interception skipped ({fb_q}): {e}")

    # 4. V6.0 Instagram Field-Site Industrial Hashtag Discovery (CIS heating/boiler sites + Gulf District Cooling/TAB + multi-product)
    should_run_ig_tags = (
        "instagram" in enabled_platforms
        and (remaining_usd - est_usd) >= 0.35
        and (hour_slot in (1, 3) or trigger_source == "workflow_dispatch")
        and bool(IG_INDUSTRIAL_HASHTAGS)
    )
    if should_run_ig_tags:
        ig_tag, ig_lang, ig_cat, ig_country = IG_INDUSTRIAL_HASHTAGS[day_slot % len(IG_INDUSTRIAL_HASHTAGS)]
        try:
            ep_ig_tag = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['instagram_hashtag']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=75"
            _, ig_posts = http_json(
                ep_ig_tag,
                method="POST",
                payload={"hashtags": [ig_tag], "resultsLimit": 8},
                timeout=85,
            )
            est_usd += 0.03
            ig_found = 0
            ig_profiles_found = 0
            seen_ig_owners = set()
            if isinstance(ig_posts, list):
                est_usd += (len(ig_posts) / 1000.0) * APIFY_COST_PER_1K["instagram_posts"]
                for ip in ig_posts:
                    if not isinstance(ip, dict):
                        continue
                    purl = str(ip.get("url") or "").strip()
                    caption = str(ip.get("caption") or f"#{ig_tag}")[:360]
                    post_ts = str(ip.get("timestamp") or "").strip()
                    owner_u = str(ip.get("ownerUsername") or "").strip().lstrip("@")
                    owner_fn = str(ip.get("ownerFullName") or owner_u).strip()
                    post_id = str(ip.get("id") or ip.get("shortCode") or purl).strip()
                    # V6.1: Extract local field contractor / EPC poster profile directly (not just comments!)
                    if (
                        owner_u
                        and owner_u.lower() not in seen_ig_owners
                        and ig_profiles_found < 5
                        and (not post_ts or is_within_max_age(post_ts, max(max_age_days, 30)))
                        and not is_chinese_factory_peer(caption, f"{owner_u} {owner_fn}")
                        and not is_hr_recruiting_post(caption, owner_fn)
                        and not is_supplier_self_promo(caption, owner_fn, platform="instagram")
                        and (not V6_RETAIL_HARDWARE_RE.search(caption) or V6_INDUSTRIAL_SPEC_RE.search(caption))
                    ):
                        seen_ig_owners.add(owner_u.lower())
                        raw_items.append({
                            "platform": "instagram",
                            "sourceMode": "ig_contractor_profile",
                            "watchlistHandle": f"#{ig_tag}",
                            "watchlistId": "",
                            "seedArmId": "",
                            "externalCommentId": f"ig_post_{post_id}",
                            "replyCount": None,
                            "countryHint": ig_country,
                            "langHint": ig_lang,
                            "tier": "T1",
                            "productCategory": ig_cat,
                            "authorName": owner_fn[:120],
                            "authorHandle": owner_u[:120],
                            "authorProfileUrl": f"https://www.instagram.com/{owner_u}/",
                            "commentText": f"[IG工地工程商/发帖主体 #{ig_tag}] {caption}",
                            "postTitle": f"[IG工地实拍 #{ig_tag}] {caption[:140]}",
                            "postUrl": purl or f"https://www.instagram.com/{owner_u}/",
                            "publishedAt": post_ts or now_iso(),
                        })
                        ig_profiles_found += 1
                    for lc in (ip.get("latestComments") or []):
                        if not isinstance(lc, dict):
                            continue
                        ctext = str(lc.get("text") or "").strip()
                        pts = str(lc.get("timestamp") or post_ts).strip()
                        if not ctext or (pts and not is_within_max_age(pts, max_age_days)):
                            continue
                        cauth = str(lc.get("ownerUsername") or "IG Buyer").strip()
                        raw_items.append({
                            "platform": "instagram",
                            "sourceMode": "hashtag_discovery",
                            "watchlistHandle": f"#{ig_tag}",
                            "watchlistId": "",
                            "seedArmId": "",
                            "externalCommentId": str(lc.get("id") or ""),
                            "replyCount": None,
                            "countryHint": ig_country,
                            "langHint": ig_lang,
                            "tier": "T1",
                            "productCategory": ig_cat,
                            "authorName": cauth,
                            "authorHandle": cauth,
                            "authorProfileUrl": f"https://www.instagram.com/{cauth}/" if cauth else "",
                            "commentText": ctext,
                            "postTitle": caption[:200],
                            "postUrl": purl,
                            "publishedAt": pts or now_iso(),
                        })
                        ig_found += 1
            # V6.2: Batch-enrich contractor profile Bio / externalUrl / email / phone so IG leads carry real contact points
            if seen_ig_owners and (remaining_usd - est_usd) >= 0.15:
                try:
                    ep_ig_det = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['instagram']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=55"
                    _, det_rows = http_json(
                        ep_ig_det,
                        method="POST",
                        payload={
                            "directUrls": [f"https://www.instagram.com/{u}/" for u in list(seen_ig_owners)[:3]],
                            "resultsType": "details",
                            "resultsLimit": 3,
                        },
                        timeout=65,
                    )
                    est_usd += 0.03
                    if isinstance(det_rows, list):
                        est_usd += (len(det_rows) / 1000.0) * APIFY_COST_PER_1K["instagram"]
                        bio_by_user = {}
                        for dr in det_rows:
                            if not isinstance(dr, dict):
                                continue
                            uname = str(dr.get("username") or "").strip().lstrip("@").lower()
                            if not uname:
                                continue
                            parts = [
                                str(dr.get("fullName") or "").strip(),
                                str(dr.get("biography") or "").strip(),
                                str(dr.get("externalUrl") or "").strip(),
                                str(dr.get("businessEmail") or "").strip(),
                                str(dr.get("businessPhoneNumber") or "").strip(),
                            ]
                            bio_txt = " | ".join([p for p in parts if p])
                            if bio_txt:
                                bio_by_user[uname] = bio_txt
                        if bio_by_user:
                            for r_it in raw_items:
                                if r_it.get("platform") == "instagram" and r_it.get("sourceMode") == "ig_contractor_profile":
                                    uh = str(r_it.get("authorHandle") or "").lower()
                                    if uh in bio_by_user:
                                        r_it["commentText"] = f"{r_it['commentText']} || Bio: {bio_by_user[uh]}"[:1100]
                except Exception as e_det:
                    print(f"[INFO] Instagram contractor Bio enrichment skipped: {e_det}")
            print(f"[INFO] Apify Instagram hashtag '#{ig_tag}' returned {ig_found} fresh comments + {ig_profiles_found} contractor profile(s), est=${est_usd:.4f}")
        except Exception as e_ig:
            print(f"[WARN] Apify Instagram hashtag '#{ig_tag}' skipped: {e_ig}")

    # 5. V6.3 Apify Cookie-Free LinkedIn Post Search ($0.002/post, strict budget & slot guard)
    should_run_li_apify = (
        ("linkedin" in enabled_platforms or "youtube" in enabled_platforms)
        and (remaining_usd - est_usd) >= 0.35
        and (hour_slot in (1, 3) or trigger_source == "workflow_dispatch")
        and bool(LINKEDIN_NATIVE_RFQ_QUERIES)
    )
    if should_run_li_apify:
        picked_li = [
            LINKEDIN_NATIVE_RFQ_QUERIES[(day_slot + i) % len(LINKEDIN_NATIVE_RFQ_QUERIES)]
            for i in range(min(2, len(LINKEDIN_NATIVE_RFQ_QUERIES)))
        ]
        try:
            ep_li = f"https://api.apify.com/v2/acts/{APIFY_ACTORS['linkedin_posts']}/run-sync-get-dataset-items?token={urllib.parse.quote(token)}&timeout=75"
            _, li_posts = http_json(
                ep_li,
                method="POST",
                payload={
                    "searchQueries": [q for q, _ in picked_li],
                    "maxPosts": 8,
                    "postedLimit": "week" if max_age_days <= 7 else "month",
                    "sortBy": "date",
                },
                timeout=85,
            )
            est_usd += 0.03
            li_found = 0
            seen_li_urls = set()
            if isinstance(li_posts, list):
                est_usd += (len(li_posts) / 1000.0) * APIFY_COST_PER_1K["linkedin"]
                for lp in li_posts:
                    if not isinstance(lp, dict):
                        continue
                    txt = str(lp.get("content") or lp.get("text") or lp.get("postContent") or lp.get("commentary") or "").strip()
                    if len(txt) < 16:
                        continue
                    purl = str(lp.get("linkedinUrl") or lp.get("url") or lp.get("postUrl") or "").split("?")[0].strip()
                    if purl and purl.lower() in seen_li_urls:
                        continue
                    posted_raw = lp.get("postedAt")
                    pub_ts = ""
                    if isinstance(posted_raw, dict):
                        pub_ts = str(posted_raw.get("date") or posted_raw.get("timestamp") or "").strip()
                    elif posted_raw:
                        pub_ts = str(posted_raw).strip()
                    if pub_ts and not is_within_max_age(pub_ts, max_age_days):
                        continue
                    auth_obj = lp.get("author") if isinstance(lp.get("author"), dict) else {}
                    auth_name = str(auth_obj.get("name") or lp.get("authorName") or "LinkedIn Buyer").strip()
                    auth_info = str(auth_obj.get("info") or auth_obj.get("headline") or auth_obj.get("occupation") or "").strip()
                    auth_url = str(auth_obj.get("linkedinUrl") or auth_obj.get("url") or lp.get("authorUrl") or purl).split("?")[0].strip()
                    auth_meta = f"{auth_name} {auth_info}".strip()
                    combined = f"{auth_name} {auth_info} {txt}".strip()
                    if is_chinese_factory_peer(combined, auth_meta):
                        continue
                    if is_hr_recruiting_post(combined, auth_meta):
                        continue
                    if is_supplier_self_promo(combined, auth_meta, platform="linkedin"):
                        continue
                    if V6_RETAIL_HARDWARE_RE.search(combined) and not V6_INDUSTRIAL_SPEC_RE.search(combined):
                        continue
                    if not (REDDIT_VALVE_PIPE_RE.search(combined) or V6_INDUSTRIAL_SPEC_RE.search(combined)):
                        continue
                    if not LINKEDIN_STRICT_BUYER_INTENT_RE.search(combined):
                        continue
                    if negative_rules and match_dynamic_negative_rules(combined, negative_rules, scope="comment", hit_counter=rule_hits):
                        continue
                    if purl:
                        seen_li_urls.add(purl.lower())
                    ext_id = str(lp.get("id") or lp.get("urn") or hashlib.sha1((purl or txt[:80]).encode("utf-8")).hexdigest()[:12])
                    auto_country, _ = detect_country(combined, "Global")
                    auto_cat = detect_product_category(combined, picked_li[0][1])
                    headline_tag = f" · {auth_info[:60]}" if auth_info else ""
                    raw_items.append({
                        "platform": "linkedin",
                        "sourceMode": "linkedin_public_rfq",
                        "watchlistHandle": "apify_linkedin",
                        "watchlistId": "",
                        "seedArmId": "",
                        "externalCommentId": f"li_ap_{ext_id}",
                        "replyCount": None,
                        "countryHint": auto_country,
                        "langHint": detect_script_lang(txt, "en"),
                        "tier": "T1",
                        "productCategory": auto_cat,
                        "authorName": auth_name[:120],
                        "authorHandle": auth_name[:120],
                        "authorProfileUrl": auth_url or "https://www.linkedin.com/",
                        "commentText": f"[LinkedIn采购/工程动态{headline_tag}] {txt}"[:1100],
                        "postTitle": f"[LinkedIn RFQ] {auth_name[:50]}{headline_tag}: {txt[:90]}",
                        "postUrl": purl or auth_url or "https://www.linkedin.com/",
                        "publishedAt": pub_ts or now_iso(),
                    })
                    li_found += 1
            print(f"[INFO] Apify LinkedIn post search returned {li_found} fresh RFQ post(s) (<= {max_age_days}d), est=${est_usd:.4f}")
        except Exception as e_li:
            print(f"[WARN] Apify LinkedIn post search skipped: {e_li}")

    return raw_items, round(est_usd, 4), fused


REDDIT_INDUSTRIAL_SUB_LIST = [
    "CommercialHVAC",
    "HVAC",
    "MEPEngineering",
    "ProcessEngineering",
    "ChemicalEngineering",
    "WaterTreatment",
    "IndustrialMaintenance",
    "buildingscience",
    "CivilEngineering",
    "oilandgasworkers",
    "irrigation",
    "Manufacturing",
]
REDDIT_VALVE_PIPE_RE = re.compile(
    CATEGORY_PATTERNS[0][1]
    + r"|\b(?:xps\s+insulation|extruded\s+polystyrene|underfloor\s+heating|tile\s+backer|sandwich\s+panel|"
    + r"steel\s+structure|prefab\s+warehouse|xlpe\s+cable|switchgear|transformer|"
    + r"screw\s+air\s+compressor|slurry\s+pump|solar\s+borehole\s+pump|balancing\s+valve|dpcv|district\s+cooling)\b",
    re.I,
)
REDDIT_GNEWS_QUERIES = [
    ("site:reddit.com (\"HDPE pipe\" OR \"PE100\" OR \"butt fusion\" OR \"electrofusion\")", "valve_pipe"),
    ("site:reddit.com (\"gate valve\" OR \"butterfly valve\" OR \"ball valve\" OR \"industrial flange\")", "valve_pipe"),
    ("site:reddit.com (\"pipe supplier\" OR \"valve supplier\" OR \"ductile iron\" OR \"PN16\" OR \"Class 150\")", "valve_pipe"),
    ("site:reddit.com (\"balancing valve\" OR \"chiller plant\" OR \"district cooling\" OR \"DPCV\" OR \"Danfoss\")", "valve_pipe"),
    ("site:reddit.com (\"XPS insulation\" OR \"extruded polystyrene\" OR \"slurry pump\" OR \"XLPE cable\" OR \"switchgear\")", "building_materials"),
]


def harvest_reddit_public(max_items=60, max_age_days=DEFAULT_MAX_AGE_DAYS, negative_rules=None, rule_hits=None):
    """V5.2.1 Cloud-IP-resilient ZERO-COST Reddit engineering buyer harvester (Tier 1: Arctic Shift API, Tier 2: Google News RSS)."""
    raw_items = []
    seen_ids = set()
    age_days = max(1, int(max_age_days or DEFAULT_MAX_AGE_DAYS))
    now_dt = datetime.datetime.now(datetime.timezone.utc)
    cutoff_ts = now_dt.timestamp() - age_days * 86400
    day_slot = now_dt.timetuple().tm_yday * 4 + (now_dt.hour // 6)

    def _keep_post(pid, title, body, author, sub, post_url, pub_iso, num_comments, prod_cat, source_mode):
        if not pid or pid in seen_ids or len(raw_items) >= max_items:
            return
        combined = f"{title}\n{body}".strip() if body else title
        if len(combined) < 12:
            return
        if not REDDIT_VALVE_PIPE_RE.search(combined):
            return
        if negative_rules and (
            match_dynamic_negative_rules(title, negative_rules, scope="video_title", hit_counter=rule_hits)
            or match_dynamic_negative_rules(combined, negative_rules, scope="comment", hit_counter=rule_hits)
        ):
            return
        if not (HIGH_INTENT_RE.search(combined) or PAIN_POINT_RE.search(combined) or B2B_BULK_RE.search(combined)):
            return
        if str(author or "").lower() in ("[deleted]", "automoderator"):
            return
        seen_ids.add(pid)
        clean_author = str(author or "Reddit Engineer").strip()
        auto_country, _ = detect_country(combined, "Global")
        auto_cat = detect_product_category(combined, prod_cat or "valve_pipe")
        raw_items.append({
            "platform": "reddit",
            "sourceMode": source_mode,
            "watchlistHandle": f"r/{sub}",
            "watchlistId": "",
            "seedArmId": "",
            "externalCommentId": f"rd_{pid}",
            "replyCount": int(num_comments or 0),
            "countryHint": auto_country,
            "langHint": "en",
            "tier": "T1",
            "productCategory": auto_cat,
            "authorName": f"u/{clean_author}" if not clean_author.startswith("u/") else clean_author,
            "authorHandle": clean_author.lstrip("u/"),
            "authorProfileUrl": f"https://www.reddit.com/user/{clean_author.lstrip('u/')}" if clean_author != "Reddit Engineer" else post_url,
            "commentText": combined[:1000],
            "postTitle": f"[r/{sub}] {title[:180]}",
            "postUrl": post_url,
            "publishedAt": pub_iso or now_iso(),
        })

    # Tier 1: Arctic Shift public Reddit mirror (polite 1.0s spacing prevents 422 timeouts)
    picked_subs = [REDDIT_INDUSTRIAL_SUB_LIST[(day_slot + i) % len(REDDIT_INDUSTRIAL_SUB_LIST)] for i in range(6)]
    for sub_idx, sub in enumerate(picked_subs):
        if len(raw_items) >= max_items:
            break
        if sub_idx > 0:
            time.sleep(1.0)
        try:
            qs = urllib.parse.urlencode({
                "subreddit": sub,
                "after": int(cutoff_ts),
                "limit": 15,
            })
            url = f"https://arctic-shift.photon-reddit.com/api/posts/search?{qs}"
            _, data = http_json(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"}, timeout=10)
            for post in (data or {}).get("data") or []:
                if not isinstance(post, dict):
                    continue
                created_utc = float(post.get("created_utc") or 0)
                if created_utc and created_utc < cutoff_ts:
                    continue
                pid = str(post.get("id") or "").strip()
                permalink = str(post.get("permalink") or "").strip()
                post_url = f"https://www.reddit.com{permalink}" if permalink.startswith("/") else f"https://www.reddit.com/comments/{pid}"
                pub_iso = (
                    datetime.datetime.fromtimestamp(created_utc, tz=datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                    if created_utc
                    else now_iso()
                )
                _keep_post(
                    pid,
                    str(post.get("title") or "").strip(),
                    str(post.get("selftext") or "").strip(),
                    str(post.get("author") or "Reddit Engineer").strip(),
                    str(post.get("subreddit") or sub).strip(),
                    post_url,
                    pub_iso,
                    post.get("num_comments") or 0,
                    "valve_pipe",
                    "reddit_arctic_shift",
                )
        except Exception as e:
            print(f"[INFO] Reddit Arctic Shift r/{sub} skipped: {e}")

    # Tier 2: Google News RSS site:reddit.com fallback (polite 1.0s spacing avoids 429 Too Many Requests)
    for q_idx, (q_text, prod_cat) in enumerate(REDDIT_GNEWS_QUERIES):
        if len(raw_items) >= max_items:
            break
        if q_idx > 0:
            time.sleep(1.0)
        try:
            qs = urllib.parse.urlencode({"q": f"{q_text} when:{age_days}d", "hl": "en-US", "gl": "US", "ceid": "US:en"})
            rss_url = f"https://news.google.com/rss/search?{qs}"
            req = urllib.request.Request(rss_url, headers={"User-Agent": "Mozilla/5.0 (compatible; FriesGoBot/5.2)"})
            with urllib.request.urlopen(req, timeout=12) as resp:
                xml_txt = resp.read().decode("utf-8", errors="ignore")
            root = ET.fromstring(xml_txt)
            for item in root.findall(".//item")[:12]:
                raw_title = html.unescape(str(item.findtext("title") or "")).strip()
                link = str(item.findtext("link") or "").strip()
                pub_raw = str(item.findtext("pubDate") or "").strip()
                desc = re.sub(r"<[^>]+>", " ", html.unescape(str(item.findtext("description") or ""))).strip()
                pub_iso = now_iso()
                if pub_raw:
                    try:
                        pdt = email.utils.parsedate_to_datetime(pub_raw)
                        if pdt.tzinfo is None:
                            pdt = pdt.replace(tzinfo=datetime.timezone.utc)
                        if pdt.timestamp() < cutoff_ts:
                            continue
                        pub_iso = pdt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                    except Exception:
                        pass
                clean_title = re.sub(r"\s*[-–|]\s*Reddit\s*$", "", raw_title, flags=re.I).strip()
                m_sub = re.search(r"r/([A-Za-z0-9_]+)", raw_title + " " + desc)
                sub = m_sub.group(1) if m_sub else "engineering"
                pid = hashlib.sha1(f"{clean_title}|{link}".encode("utf-8")).hexdigest()[:12]
                _keep_post(pid, clean_title, desc[:500], "Reddit Engineer", sub, link or "https://www.reddit.com/", pub_iso, 0, prod_cat, "reddit_rss_search")
        except Exception as e:
            print(f"[INFO] Reddit RSS query skipped ({q_text[:36]}): {e}")

    print(f"[INFO] Reddit FREE industrial engineering harvest collected {len(raw_items)} fresh inquiry post(s) (<= {age_days}d)")
    return raw_items


TELEGRAM_INDUSTRIAL_CHANNELS = [
    ("zakupki_kz", "Kazakhstan", "ru", "valve_pipe"),
    ("goszakup_kz", "Kazakhstan", "ru", "valve_pipe"),
]
TG_BUYER_INTENT_RE = re.compile(
    r"(?:\b(?:rfq|boq|looking\s+for\s+(?:supplier|manufacturer|quote)|need\s+(?:quote|supplier)|tender)\b|"
    r"куплю|закуп|запрос\s+кп|требуется|тендер|ищем\s+поставщика|нужны|поставка|оптом|смет[аы]|спецификац)",
    re.I,
)


def harvest_telegram_public(watchlists=None, max_items=40, max_age_days=DEFAULT_MAX_AGE_DAYS, negative_rules=None, rule_hits=None):
    """V6.1 Zero-cost CIS/Global Telegram public channel procurement & tender harvester via t.me/s/<channel>."""
    channels = []
    seen_handles = set()
    for wl in watchlists or []:
        if str(wl.get("platform") or "").lower() != "telegram":
            continue
        m = re.search(r"t\.me/(?:s/)?([A-Za-z0-9_]{4,})", str(wl.get("profile_url") or ""))
        if m and m.group(1).lower() not in seen_handles:
            h = m.group(1)
            seen_handles.add(h.lower())
            channels.append((h, wl.get("country_hint") or "Kazakhstan", "ru", wl.get("product_category") or "valve_pipe"))
    for h, c_hint, lg, cat in TELEGRAM_INDUSTRIAL_CHANNELS:
        if h.lower() not in seen_handles:
            seen_handles.add(h.lower())
            channels.append((h, c_hint, lg, cat))

    raw_items = []
    seen_posts = set()
    age_days = max(1, int(max_age_days or DEFAULT_MAX_AGE_DAYS))
    for ch_idx, (handle, c_hint, lg_hint, cat_hint) in enumerate(channels[:6]):
        if len(raw_items) >= max_items:
            break
        if ch_idx > 0:
            time.sleep(0.8)
        try:
            page_html = http_text(f"https://t.me/s/{urllib.parse.quote(handle)}", timeout=12)
            blocks = re.split(r'<div[^>]+class="[^"]*tgme_widget_message_wrap[^"]*"', page_html)[1:]
            for blk in blocks:
                if len(raw_items) >= max_items:
                    break
                m_post = re.search(r'data-post="([^"]+)"', blk)
                m_time = re.search(r'<time[^>]+datetime="([^"]+)"', blk)
                m_txt = re.search(r'<div[^>]+class="[^"]*tgme_widget_message_text[^"]*"[^>]*>(.*?)</div>', blk, re.S)
                if not m_txt:
                    continue
                post_ref = m_post.group(1) if m_post else ""
                pub_iso = m_time.group(1).strip() if m_time else ""
                if pub_iso and not is_within_max_age(pub_iso, age_days):
                    continue
                clean_txt = re.sub(r"<br\s*/?>", "\n", m_txt.group(1), flags=re.I)
                clean_txt = html.unescape(re.sub(r"<[^>]+>", " ", clean_txt))
                clean_txt = re.sub(r"\s+", " ", clean_txt).strip()
                if len(clean_txt) < 16:
                    continue
                if not (REDDIT_VALVE_PIPE_RE.search(clean_txt) or V6_INDUSTRIAL_SPEC_RE.search(clean_txt)):
                    continue
                if not (TG_BUYER_INTENT_RE.search(clean_txt) or HIGH_INTENT_RE.search(clean_txt)):
                    continue
                if is_chinese_factory_peer(clean_txt, handle):
                    continue
                if negative_rules and match_dynamic_negative_rules(clean_txt, negative_rules, scope="comment", hit_counter=rule_hits):
                    continue
                uid_key = post_ref or hashlib.sha1(f"{handle}|{clean_txt[:100]}".encode("utf-8")).hexdigest()[:12]
                if uid_key in seen_posts:
                    continue
                seen_posts.add(uid_key)
                auto_country, _ = detect_country(clean_txt, c_hint)
                auto_cat = detect_product_category(clean_txt, cat_hint)
                post_url = f"https://t.me/{post_ref}" if "/" in post_ref else f"https://t.me/s/{handle}"
                raw_items.append({
                    "platform": "telegram",
                    "sourceMode": "telegram_public_channel",
                    "watchlistHandle": f"@{handle}",
                    "watchlistId": "",
                    "seedArmId": "",
                    "externalCommentId": f"tg_{uid_key.replace('/', '_')}",
                    "replyCount": None,
                    "countryHint": auto_country,
                    "langHint": detect_script_lang(clean_txt, lg_hint),
                    "tier": "T1",
                    "productCategory": auto_cat,
                    "authorName": f"TG @{handle}",
                    "authorHandle": handle,
                    "authorProfileUrl": f"https://t.me/{handle}",
                    "commentText": clean_txt[:1000],
                    "postTitle": f"[TG采购频道 @{handle}] {clean_txt[:110]}",
                    "postUrl": post_url,
                    "publishedAt": pub_iso or now_iso(),
                })
        except Exception as e:
            print(f"[INFO] Telegram public channel @{handle} skipped: {e}")
    print(f"[INFO] Telegram FREE public procurement harvest collected {len(raw_items)} fresh post(s) (<= {age_days}d)")
    return raw_items


LINKEDIN_NATIVE_RFQ_QUERIES = [
    ('"balancing valve" OR "DN150" OR "PN16" ("RFQ" OR "BOQ" OR "looking for supplier" OR "request for quotation") -hiring -recruiting -salary -jobs', "valve_pipe"),
    ('"HDPE pipe" OR "PE100" OR "gate valve" ("RFQ" OR "looking for supplier" OR "request for quotation" OR "tender notice") -hiring -recruiting -salary -jobs', "valve_pipe"),
    ('"XPS insulation" OR "extruded polystyrene" OR "sandwich panel" ("RFQ" OR "looking for supplier" OR "need supplier" OR "BOQ") -hiring -recruiting -salary -jobs', "building_materials"),
    ('"district cooling" OR "chiller plant" OR "heat substation" ("RFQ" OR "looking for supplier" OR "BOQ" OR "tender") -hiring -recruiting -salary -jobs', "valve_pipe"),
    ('"slurry pump" OR "XLPE cable" OR "switchgear" ("RFQ" OR "tender notice" OR "looking for supplier" OR "request for quotation") -hiring -recruiting -salary -jobs', "pump_hydraulic"),
]

LINKEDIN_PUBLIC_RFQ_QUERIES = [
    ('site:linkedin.com/posts ("RFQ" OR "BOQ" OR "looking for supplier" OR "sourcing") ("HDPE pipe" OR "PE100" OR "balancing valve" OR "gate valve")', "valve_pipe"),
    ('site:linkedin.com/posts ("RFQ" OR "tender" OR "need supplier" OR "distributor") ("XPS insulation" OR "sandwich panel" OR "slurry pump" OR "XLPE cable")', "building_materials"),
    ('site:linkedin.com/posts ("district cooling" OR "MEP contractor" OR "heat substation") ("valve" OR "DN150" OR "PN16" OR "flange")', "valve_pipe"),
]


def harvest_linkedin_public_rfq(max_items=25, max_age_days=DEFAULT_MAX_AGE_DAYS, negative_rules=None, rule_hits=None):
    """V6.3 Unified FREE LinkedIn public RFQ harvester (Tavily + Serper.dev + Brave Search + Google News RSS) with cross-source dedup."""
    raw_items = []
    seen = set()
    counts = {"tavily": 0, "serper": 0, "brave": 0, "rss": 0}
    age_days = max(1, int(max_age_days or DEFAULT_MAX_AGE_DAYS))
    now_dt = datetime.datetime.now(datetime.timezone.utc)
    cutoff_ts = now_dt.timestamp() - age_days * 86400
    day_slot = now_dt.timetuple().tm_yday * 4 + (now_dt.hour // 6)

    def _norm_li_url(u):
        s = str(u or "").split("?")[0].strip().rstrip("/")
        return s.lower() if "linkedin.com" in s.lower() else ""

    def _emit_li(title, body, link, author, pub_iso, default_cat, source_tag, count_key):
        if len(raw_items) >= max_items:
            return
        if not is_linkedin_post_url(link):
            return
        combined = f"{title} {body}".strip()
        if len(combined) < 16 or is_chinese_factory_peer(combined, author):
            return
        if is_hr_recruiting_post(combined, author):
            return
        if is_supplier_self_promo(combined, author, platform="linkedin"):
            return
        if V6_RETAIL_HARDWARE_RE.search(combined) and not V6_INDUSTRIAL_SPEC_RE.search(combined):
            return
        if not (REDDIT_VALVE_PIPE_RE.search(combined) or V6_INDUSTRIAL_SPEC_RE.search(combined)):
            return
        if not LINKEDIN_STRICT_BUYER_INTENT_RE.search(combined):
            return
        if negative_rules and match_dynamic_negative_rules(combined, negative_rules, scope="comment", hit_counter=rule_hits):
            return
        norm_u = _norm_li_url(link)
        pid = hashlib.sha1((norm_u or f"{title}|{link}").encode("utf-8")).hexdigest()[:12]
        if pid in seen or (norm_u and norm_u in seen):
            return
        seen.add(pid)
        if norm_u:
            seen.add(norm_u)
        clean_author = re.sub(r"\s*[-–|].*$", "", str(author or title)).strip()[:90] or "LinkedIn Buyer"
        auto_country, _ = detect_country(combined, "Global")
        auto_cat = detect_product_category(combined, default_cat)
        clean_link = str(link or "").split("?")[0].strip() or "https://www.linkedin.com/"
        raw_items.append({
            "platform": "linkedin",
            "sourceMode": "linkedin_public_rfq",
            "watchlistHandle": source_tag,
            "watchlistId": "",
            "seedArmId": "",
            "externalCommentId": f"li_{pid}",
            "replyCount": None,
            "countryHint": auto_country,
            "langHint": detect_script_lang(combined, "en"),
            "tier": "T1",
            "productCategory": auto_cat,
            "authorName": clean_author,
            "authorHandle": clean_author,
            "authorProfileUrl": clean_link,
            "commentText": combined[:1000],
            "postTitle": f"[LinkedIn RFQ] {str(title or clean_author)[:160]}",
            "postUrl": clean_link,
            "publishedAt": pub_iso or now_iso(),
        })
        counts[count_key] += 1

    # Rotate 2 native queries for Tavily / Serper / Brave to maximize free monthly quota longevity
    picked_native = [LINKEDIN_NATIVE_RFQ_QUERIES[(day_slot + i) % len(LINKEDIN_NATIVE_RFQ_QUERIES)] for i in range(min(2, len(LINKEDIN_NATIVE_RFQ_QUERIES)))]

    # Source A: Tavily Search API (1,000 free/mo, auto-renews)
    tavily_key = os.environ.get("TAVILY_API_KEY", "").strip()
    if tavily_key and len(raw_items) < max_items:
        for q_text, default_cat in picked_native:
            try:
                _, tv = http_json(
                    "https://api.tavily.com/search",
                    method="POST",
                    payload={
                        "api_key": tavily_key,
                        "query": q_text,
                        "include_domains": ["linkedin.com/posts", "linkedin.com/feed/update"],
                        "days": age_days,
                        "max_results": 8,
                        "search_depth": "basic",
                    },
                    timeout=18,
                )
                for res in (tv or {}).get("results") or []:
                    if not isinstance(res, dict):
                        continue
                    r_url = str(res.get("url") or "").strip()
                    if "linkedin.com" not in r_url.lower():
                        continue
                    _emit_li(res.get("title") or "", res.get("content") or "", r_url, "", res.get("published_date") or now_iso(), default_cat, "tavily_linkedin", "tavily")
            except Exception as e:
                print(f"[INFO] LinkedIn Tavily query skipped: {e}")

    # Source B: Serper.dev Google SERP API (2,500 free starter credits)
    serper_key = os.environ.get("SERPER_API_KEY", "").strip()
    if serper_key and len(raw_items) < max_items:
        tbs_val = "qdr:w" if age_days <= 7 else "qdr:m"
        for q_text, default_cat in picked_native:
            try:
                _, sp = http_json(
                    "https://google.serper.dev/search",
                    method="POST",
                    headers={"X-API-KEY": serper_key},
                    payload={"q": f"site:linkedin.com/posts {q_text}", "num": 10, "tbs": tbs_val},
                    timeout=15,
                )
                for res in (sp or {}).get("organic") or []:
                    if not isinstance(res, dict):
                        continue
                    r_url = str(res.get("link") or "").strip()
                    if "linkedin.com" not in r_url.lower():
                        continue
                    _emit_li(res.get("title") or "", res.get("snippet") or "", r_url, "", now_iso(), default_cat, "serper_linkedin", "serper")
            except Exception as e:
                print(f"[INFO] LinkedIn Serper query skipped: {e}")

    # Source C: Brave Search API ($5/mo free credits)
    brave_key = os.environ.get("BRAVE_API_KEY", "").strip()
    if brave_key and len(raw_items) < max_items:
        fresh_val = "pw" if age_days <= 7 else "pm"
        for q_text, default_cat in picked_native:
            try:
                bqs = urllib.parse.urlencode({"q": f"site:linkedin.com/posts {q_text}", "count": 10, "freshness": fresh_val})
                _, br = http_json(
                    f"https://api.search.brave.com/res/v1/web/search?{bqs}",
                    headers={"X-Subscription-Token": brave_key, "Accept": "application/json"},
                    timeout=15,
                )
                for res in ((br or {}).get("web") or {}).get("results") or []:
                    if not isinstance(res, dict):
                        continue
                    r_url = str(res.get("url") or "").strip()
                    if "linkedin.com" not in r_url.lower():
                        continue
                    _emit_li(res.get("title") or "", res.get("description") or "", r_url, "", now_iso(), default_cat, "brave_linkedin", "brave")
            except Exception as e:
                print(f"[INFO] LinkedIn Brave query skipped: {e}")

    # Source D: Zero-cost Google News RSS fallback
    for q_idx, (q_text, default_cat) in enumerate(LINKEDIN_PUBLIC_RFQ_QUERIES):
        if len(raw_items) >= max_items:
            break
        if q_idx > 0:
            time.sleep(0.9)
        try:
            qs = urllib.parse.urlencode({"q": f"{q_text} when:{age_days}d", "hl": "en-US", "gl": "US", "ceid": "US:en"})
            xml_txt = http_text(f"https://news.google.com/rss/search?{qs}", timeout=12)
            root = ET.fromstring(xml_txt)
            for item in root.findall(".//item")[:10]:
                raw_title = html.unescape(str(item.findtext("title") or "")).strip()
                link = str(item.findtext("link") or "").strip()
                pub_raw = str(item.findtext("pubDate") or "").strip()
                desc = re.sub(r"<[^>]+>", " ", html.unescape(str(item.findtext("description") or ""))).strip()
                pub_iso = now_iso()
                if pub_raw:
                    try:
                        pdt = email.utils.parsedate_to_datetime(pub_raw)
                        if pdt.tzinfo is None:
                            pdt = pdt.replace(tzinfo=datetime.timezone.utc)
                        if pdt.timestamp() < cutoff_ts:
                            continue
                        pub_iso = pdt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                    except Exception:
                        pass
                _emit_li(raw_title, desc, link, raw_title, pub_iso, default_cat, "rss_linkedin", "rss")
        except Exception as e:
            print(f"[INFO] LinkedIn RSS RFQ query skipped: {e}")

    print(
        f"[INFO] LinkedIn FREE search harvest (tavily={counts['tavily']}, serper={counts['serper']}, "
        f"brave={counts['brave']}, rss={counts['rss']}) collected {len(raw_items)} fresh post(s) (<= {age_days}d)"
    )
    return raw_items


ENG_FORUM_DOMAINS = ("eng-tips.com", "control.com", "practicalmachinist.com")
ENG_FORUM_SEARCH_QUERIES = [
    ('("replacement" OR "alternative" OR "supplier" OR "lead time") ("valve" OR "actuator" OR "pump" OR "flange")', "valve_pipe"),
    ('("replacement" OR "supplier" OR "alternative" OR "recommend") ("transformer" OR "switchgear" OR "XLPE" OR "slurry pump")', "building_materials"),
]


def is_eng_forum_url(url_val):
    low = str(url_val or "").lower()
    return any(dom in low for dom in ENG_FORUM_DOMAINS)


def harvest_engineering_forum_rfq(max_items=15, max_age_days=DEFAULT_MAX_AGE_DAYS, negative_rules=None, rule_hits=None):
    """GI-008 Search-indexed engineering forum harvester (Eng-Tips / Control.com / Practical Machinist) via Tavily/Serper/Brave/RSS."""
    raw_items = []
    seen = set()
    counts = {"tavily": 0, "serper": 0, "brave": 0, "rss": 0}
    age_days = max(1, int(max_age_days or DEFAULT_MAX_AGE_DAYS))
    now_dt = datetime.datetime.now(datetime.timezone.utc)
    cutoff_ts = now_dt.timestamp() - age_days * 86400
    day_slot = now_dt.timetuple().tm_yday * 4 + (now_dt.hour // 6)

    def _emit_ef(title, body, link, pub_iso, default_cat, source_tag, count_key):
        if len(raw_items) >= max_items:
            return
        if not is_eng_forum_url(link):
            return
        combined = f"{title} {body}".strip()
        if len(combined) < 16 or is_chinese_factory_peer(combined, title):
            return
        if is_hr_recruiting_post(combined, title):
            return
        if V6_RETAIL_HARDWARE_RE.search(combined) and not V6_INDUSTRIAL_SPEC_RE.search(combined):
            return
        if not (REDDIT_VALVE_PIPE_RE.search(combined) or V6_INDUSTRIAL_SPEC_RE.search(combined)):
            return
        if negative_rules and match_dynamic_negative_rules(combined, negative_rules, scope="comment", hit_counter=rule_hits):
            return
        norm_u = str(link or "").split("?")[0].strip().rstrip("/").lower()
        pid = hashlib.sha1((norm_u or f"{title}|{link}").encode("utf-8")).hexdigest()[:12]
        if pid in seen or (norm_u and norm_u in seen):
            return
        seen.add(pid)
        if norm_u:
            seen.add(norm_u)
        auto_country, _ = detect_country(combined, "Global")
        auto_cat = detect_product_category(combined, default_cat)
        clean_link = str(link or "").split("?")[0].strip()
        raw_items.append({
            "platform": "reddit",
            "sourceMode": "eng_forum_rfq",
            "watchlistHandle": source_tag,
            "watchlistId": "",
            "seedArmId": "",
            "externalCommentId": f"ef_{pid}",
            "replyCount": None,
            "countryHint": auto_country,
            "langHint": detect_script_lang(combined, "en"),
            "tier": "T1",
            "productCategory": auto_cat,
            "authorName": "Forum Engineer",
            "authorHandle": source_tag,
            "authorProfileUrl": clean_link,
            "commentText": combined[:1000],
            "postTitle": f"[EngForum] {str(title or 'Engineering Inquiry')[:160]}",
            "postUrl": clean_link,
            "publishedAt": pub_iso or now_iso(),
        })
        counts[count_key] += 1

    picked_ef = [ENG_FORUM_SEARCH_QUERIES[(day_slot + i) % len(ENG_FORUM_SEARCH_QUERIES)] for i in range(len(ENG_FORUM_SEARCH_QUERIES))]
    site_clause = "(site:eng-tips.com OR site:control.com OR site:practicalmachinist.com)"

    tavily_key = os.environ.get("TAVILY_API_KEY", "").strip()
    if tavily_key and len(raw_items) < max_items:
        for q_text, default_cat in picked_ef:
            try:
                _, tv = http_json(
                    "https://api.tavily.com/search",
                    method="POST",
                    payload={
                        "api_key": tavily_key,
                        "query": q_text,
                        "include_domains": list(ENG_FORUM_DOMAINS),
                        "days": age_days,
                        "max_results": 8,
                        "search_depth": "basic",
                    },
                    timeout=18,
                )
                for res in (tv or {}).get("results") or []:
                    if not isinstance(res, dict):
                        continue
                    _emit_ef(res.get("title") or "", res.get("content") or "", res.get("url") or "", res.get("published_date") or now_iso(), default_cat, "tavily_eng_forum", "tavily")
            except Exception as e:
                print(f"[INFO] EngForum Tavily query skipped: {e}")

    serper_key = os.environ.get("SERPER_API_KEY", "").strip()
    if serper_key and len(raw_items) < max_items:
        tbs_val = "qdr:w" if age_days <= 7 else "qdr:m"
        for q_text, default_cat in picked_ef:
            try:
                _, sp = http_json(
                    "https://google.serper.dev/search",
                    method="POST",
                    headers={"X-API-KEY": serper_key},
                    payload={"q": f"{site_clause} {q_text}", "num": 10, "tbs": tbs_val},
                    timeout=15,
                )
                for res in (sp or {}).get("organic") or []:
                    if not isinstance(res, dict):
                        continue
                    _emit_ef(res.get("title") or "", res.get("snippet") or "", res.get("link") or "", now_iso(), default_cat, "serper_eng_forum", "serper")
            except Exception as e:
                print(f"[INFO] EngForum Serper query skipped: {e}")

    brave_key = os.environ.get("BRAVE_API_KEY", "").strip()
    if brave_key and len(raw_items) < max_items:
        fresh_val = "pw" if age_days <= 7 else "pm"
        for q_text, default_cat in picked_ef:
            try:
                bqs = urllib.parse.urlencode({"q": f"{site_clause} {q_text}", "count": 10, "freshness": fresh_val})
                _, br = http_json(
                    f"https://api.search.brave.com/res/v1/web/search?{bqs}",
                    headers={"X-Subscription-Token": brave_key, "Accept": "application/json"},
                    timeout=15,
                )
                for res in ((br or {}).get("web") or {}).get("results") or []:
                    if not isinstance(res, dict):
                        continue
                    _emit_ef(res.get("title") or "", res.get("description") or "", res.get("url") or "", now_iso(), default_cat, "brave_eng_forum", "brave")
            except Exception as e:
                print(f"[INFO] EngForum Brave query skipped: {e}")

    for q_idx, (q_text, default_cat) in enumerate(picked_ef):
        if len(raw_items) >= max_items:
            break
        if q_idx > 0:
            time.sleep(0.8)
        try:
            qs = urllib.parse.urlencode({"q": f"{site_clause} {q_text} when:{age_days}d", "hl": "en-US", "gl": "US", "ceid": "US:en"})
            xml_txt = http_text(f"https://news.google.com/rss/search?{qs}", timeout=12)
            root = ET.fromstring(xml_txt)
            for item in root.findall(".//item")[:10]:
                raw_title = html.unescape(str(item.findtext("title") or "")).strip()
                link = str(item.findtext("link") or "").strip()
                pub_raw = str(item.findtext("pubDate") or "").strip()
                desc = re.sub(r"<[^>]+>", " ", html.unescape(str(item.findtext("description") or ""))).strip()
                pub_iso = now_iso()
                if pub_raw:
                    try:
                        pdt = email.utils.parsedate_to_datetime(pub_raw)
                        if pdt.tzinfo is None:
                            pdt = pdt.replace(tzinfo=datetime.timezone.utc)
                        if pdt.timestamp() < cutoff_ts:
                            continue
                        pub_iso = pdt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                    except Exception:
                        pass
                _emit_ef(raw_title, desc, link, pub_iso, default_cat, "rss_eng_forum", "rss")
        except Exception as e:
            print(f"[INFO] EngForum RSS query skipped: {e}")

    print(
        f"[INFO] EngForum search harvest (tavily={counts['tavily']}, serper={counts['serper']}, "
        f"brave={counts['brave']}, rss={counts['rss']}) collected {len(raw_items)} fresh post(s) (<= {age_days}d)"
    )
    return raw_items


SCRAPECREATORS_TIKTOK_QUERIES = [
    ("industrial valve factory", "valve_pipe"),
    ("water pump supplier factory", "valve_pipe"),
    ("HDPE pipe flange supplier", "valve_pipe"),
    ("slurry pump power transformer factory", "building_materials"),
]


def harvest_tiktok_scrapecreators(max_items=35, max_age_days=DEFAULT_MAX_AGE_DAYS, negative_rules=None, rule_hits=None):
    """GI-006 ScrapeCreators TikTok comment-mining harvester (<=10 req/run budget cap, comment_count>=5 pre-filter, 45s retry)."""
    api_key = os.environ.get("SCRAPECREATORS_API_KEY", "").strip()
    if not api_key:
        print("[INFO] SCRAPECREATORS_API_KEY not configured; skipping ScrapeCreators TikTok harvester.")
        return []

    raw_items = []
    seen_cids = set()
    try:
        max_requests = max(1, min(10, int(os.environ.get("SCRAPECREATORS_MAX_REQ", "10") or 10)))
    except Exception:
        max_requests = 10
    req_count = 0
    age_days = max(1, int(max_age_days or DEFAULT_MAX_AGE_DAYS))
    now_dt = datetime.datetime.now(datetime.timezone.utc)
    day_slot = now_dt.timetuple().tm_yday * 4 + (now_dt.hour // 6)
    query_txt, default_cat = SCRAPECREATORS_TIKTOK_QUERIES[day_slot % len(SCRAPECREATORS_TIKTOK_QUERIES)]

    def _sc_call(path, params):
        nonlocal req_count
        if req_count >= max_requests:
            return None
        req_count += 1
        qs = urllib.parse.urlencode(params)
        url = f"https://api.scrapecreators.com{path}?{qs}"
        for attempt in range(2):
            try:
                _, data = http_json(url, headers={"x-api-key": api_key}, timeout=45)
                return data if isinstance(data, dict) else {}
            except Exception as err:
                if attempt == 0:
                    time.sleep(1.0)
                    continue
                print(f"[INFO] ScrapeCreators {path} skipped: {err}")
                return None
        return None

    search_data = _sc_call("/v1/tiktok/search/top", {"query": query_txt})
    if not search_data:
        return []

    candidates = (
        search_data.get("items")
        or search_data.get("search_item_list")
        or search_data.get("aweme_list")
        or search_data.get("videos")
        or []
    )
    videos = []
    seen_vurls = set()
    for item in candidates:
        if not isinstance(item, dict):
            continue
        aw = item.get("aweme_info") if isinstance(item.get("aweme_info"), dict) else item
        vid = str(aw.get("aweme_id") or aw.get("id") or "").strip()
        author_obj = aw.get("author") if isinstance(aw.get("author"), dict) else {}
        author_uid = str(author_obj.get("unique_id") or author_obj.get("uniqueId") or "").strip()
        vurl = str(aw.get("url") or aw.get("share_url") or (f"https://www.tiktok.com/@{author_uid}/video/{vid}" if (author_uid and vid) else "")).strip()
        stats = aw.get("statistics") or aw.get("stats") or {}
        try:
            cc = int(stats.get("comment_count") or stats.get("commentCount") or 0)
        except Exception:
            cc = 0
        if not vurl or vurl in seen_vurls or cc < 5:
            continue
        seen_vurls.add(vurl)
        videos.append({
            "url": vurl,
            "title": str(aw.get("desc") or aw.get("title") or "TikTok Industrial Video")[:180],
            "comment_count": cc,
        })

    videos.sort(key=lambda x: x["comment_count"], reverse=True)
    for v in videos:
        if req_count >= max_requests or len(raw_items) >= max_items:
            break
        cdata = _sc_call("/v1/tiktok/video/comments", {"url": v["url"]})
        if not cdata:
            continue
        comments = cdata.get("comments") or cdata.get("items") or cdata.get("data") or []
        for idx, c in enumerate(comments):
            if not isinstance(c, dict) or len(raw_items) >= max_items:
                break
            txt = str(c.get("text") or c.get("content") or "").strip()
            if not txt:
                continue
            user_obj = c.get("user") if isinstance(c.get("user"), dict) else {}
            author_name = str(user_obj.get("unique_id") or user_obj.get("nickname") or c.get("author") or "TikTok User").strip()[:80]
            cid = str(c.get("cid") or c.get("id") or hashlib.sha1(f"{v['url']}|{author_name}|{txt[:60]}".encode("utf-8", errors="ignore")).hexdigest()[:12])
            if cid in seen_cids:
                continue
            if SPAM_OR_COMPETITOR_RE.search(txt) or is_chinese_factory_peer(txt, author_name) or is_hr_recruiting_post(txt, author_name) or is_supplier_self_promo(txt, author_name, platform="tiktok"):
                continue
            if negative_rules and match_dynamic_negative_rules(txt, negative_rules, scope="comment", hit_counter=rule_hits):
                continue
            seen_cids.add(cid)

            pub_iso = now_iso()
            ct_raw = c.get("create_time") or c.get("publishedAt") or ""
            if isinstance(ct_raw, (int, float)) or (isinstance(ct_raw, str) and ct_raw.strip().isdigit()):
                try:
                    pub_iso = datetime.datetime.fromtimestamp(float(ct_raw), tz=datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                except Exception:
                    pub_iso = now_iso()
            elif isinstance(ct_raw, str) and ct_raw.strip():
                pub_iso = ct_raw.strip()

            if max_age_days and not is_within_max_age(pub_iso, age_days):
                continue

            combined_ctx = f"{txt} {v['title']}"
            auto_country, _ = detect_country(combined_ctx, "Global")
            auto_cat = detect_product_category(combined_ctx, default_cat)
            try:
                rc = int(c.get("reply_comment_total") or c.get("replyCount") or 0)
            except Exception:
                rc = 0
            raw_items.append({
                "platform": "tiktok",
                "sourceMode": "scrapecreators_tiktok",
                "watchlistHandle": "scrapecreators_tiktok",
                "watchlistId": "",
                "seedArmId": "",
                "externalCommentId": f"sc_tt_{cid}",
                "replyCount": rc,
                "countryHint": auto_country,
                "langHint": detect_script_lang(txt, "en"),
                "tier": "T1",
                "productCategory": auto_cat,
                "authorName": author_name,
                "authorHandle": author_name,
                "authorProfileUrl": v["url"],
                "commentText": txt[:1000],
                "postTitle": v["title"],
                "postUrl": v["url"],
                "publishedAt": pub_iso,
            })

    print(
        f"[INFO] ScrapeCreators TikTok harvest (query={query_txt!r}, reqs={req_count}/{max_requests}, "
        f"videos={len(videos)}) collected {len(raw_items)} comment(s) (<= {age_days}d)"
    )
    return raw_items


def build_tracked_rfq_link(public_url, ld):
    """Build buyer-specific 12-language tracked rfq.html reverse-funnel URL (triggers >=10s dwell WeChat radar)."""
    base = str(public_url or "https://jasunmr389-ship-it.github.io/friesgo-market").rstrip("/")
    uid = str(ld.get("leadUid") or ld.get("externalCommentId") or "")[:32]
    if not uid:
        seed = f"{ld.get('platform', '')}|{ld.get('authorName', '')}|{ld.get('commentText', '')[:60]}"
        uid = hashlib.sha256(seed.encode("utf-8", errors="ignore")).hexdigest()[:12]
    lang = str(ld.get("lang") or "en").lower()[:2]
    if lang not in ("en", "zh", "ar", "es", "pt", "ru", "fr", "vi", "th", "id", "my", "tr"):
        lang = "en"
    prod = "valves" if ld.get("productCategory") == "valve_pipe" else "unspecified"
    qs_dict = {"ref": f"soc_{uid}", "lead": f"soc_{uid}", "src": str(ld.get("platform") or "social"), "lang": lang, "prod": prod}
    c_en = str(ld.get("countryEn") or "").strip()
    if c_en and c_en != "Global":
        qs_dict["country"] = c_en
    return f"{base}/rfq.html?{urllib.parse.urlencode(qs_dict)}"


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
        if ld.get("websiteEnriched"):
            badges.append("<span style='background:#ede9fe;color:#5b21b6;padding:1px 6px;border-radius:4px;font-size:11px'>🌐 官网已背调</span>")
        if ld.get("emailMxValid"):
            badges.append("<span style='background:#dcfce7;color:#166534;padding:1px 6px;border-radius:4px;font-size:11px'>✅ 邮箱MX验活</span>")
        rv_meta = REPLY_VARIANTS.get(str(ld.get("replyVariant") or ""))
        if rv_meta:
            badges.append(f"<span style='background:#f3f4f6;color:#374151;padding:1px 6px;border-radius:4px;font-size:11px'>🧪 {html.escape(rv_meta['labelZh'])}</span>")

        wa_raw = str(ld.get("contactWhatsapp") or ld.get("contactPhone") or "").strip()
        wa_digits = re.sub(r"[^\d]", "", wa_raw)
        reply = str(ld.get("suggestedReply") or "")
        rfq_track = str(ld.get("trackedRfqUrl") or build_tracked_rfq_link(public_url, ld))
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
        post_html = f'<p style="margin:4px 0">🔗 <a href="{html.escape(post_url)}">查看原帖评论区</a> ｜ 🎯 <a href="{html.escape(rfq_track)}">专属追踪报价页</a></p>' if post_url else ""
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
        f"<h3>🤖 FriesGo V5.0 自进化社媒截流 · 7天内 S 级热盘</h3>"
        f"<p>本轮共发现 <b>{len(new_s_leads)}</b> 条 7 天内 B2B 明确询价/痛点线索（已滤除旧帖、非工业噪声与个人散户），请抢占黄金空窗期：</p>"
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

    # V5.0 Dynamic Evolution Context (Bandit arms, dynamic noise rules, Few-Shot team feedback, reply A/B stats)
    seed_arms = []
    negative_rules = []
    few_shot_examples = {"positives": [], "negatives": []}
    reply_variant_stats = []
    category_anchor = {"primaryCategory": "valve_pipe", "minShare": 0.75}
    arm_metrics = {}
    rule_hits = {}

    # 1. Fetch live team config, watchlists & V5.0 evolution context from Cloudflare API when configured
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

        try:
            _, evo_resp = http_json(
                f"{api_base}/api/internal/social-evolution/context",
                headers={"X-OPS-Service-Token": ops_token, "X-OPS-Env": ops_env},
                timeout=15,
            )
            if evo_resp.get("ok"):
                seed_arms = evo_resp.get("seedArms") or []
                negative_rules = evo_resp.get("negativeRules") or []
                few_shot_examples = evo_resp.get("fewShotExamples") or few_shot_examples
                reply_variant_stats = evo_resp.get("replyVariantStats") or []
                category_anchor = evo_resp.get("categoryAnchor") or category_anchor
                print(
                    f"[INFO] Loaded V5.0 evolution context: seedArms={len(seed_arms)} negRules={len(negative_rules)} "
                    f"fewShot=+{len(few_shot_examples.get('positives') or [])}/-{len(few_shot_examples.get('negatives') or [])} "
                    f"replyStats={len(reply_variant_stats)}"
                )
        except Exception as e:
            print(f"[INFO] V5.0 evolution context unavailable (graceful V4 fallback): {e}")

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
        apify_tok = os.environ.get("APIFY_API_TOKEN", "").strip()
        if apify_tok:
            real_spend = fetch_apify_real_monthly_usage(apify_tok)
            if real_spend is not None:
                budget_cap = float(config.get("monthlyApifyBudgetUsd") or 15.0)
                real_remaining = max(0.0, budget_cap - real_spend)
                remaining_usd = min(remaining_usd, real_remaining)
                print(f"[INFO] Apify real monthly spend=${real_spend:.2f} (budget=${budget_cap:.2f}) -> effectiveRemaining=${remaining_usd:.2f}")
        if "youtube" in enabled_plats:
            yt_rows = harvest_youtube_free(
                config.get("t1Countries") or DEFAULT_T1_COUNTRIES,
                watchlists,
                max_comments=max_c // 2,
                max_age_days=max_age_days,
                seed_arms=seed_arms,
                negative_rules=negative_rules,
                rule_hits=rule_hits,
                arm_metrics=arm_metrics,
                category_anchor=category_anchor,
                trigger_source=args.trigger or "cron",
            )
            raw_items.extend(yt_rows)
            if yt_rows:
                used_platforms.append("youtube")
        if "reddit" in enabled_plats or "youtube" in enabled_plats:
            rd_rows = harvest_reddit_public(
                max_items=min(60, max(20, max_c // 6)),
                max_age_days=max_age_days,
                negative_rules=negative_rules,
                rule_hits=rule_hits,
            )
            raw_items.extend(rd_rows)
            if rd_rows:
                used_platforms.append("reddit")
        if "telegram" in enabled_plats or "youtube" in enabled_plats:
            tg_rows = harvest_telegram_public(
                watchlists=watchlists,
                max_items=40,
                max_age_days=max_age_days,
                negative_rules=negative_rules,
                rule_hits=rule_hits,
            )
            raw_items.extend(tg_rows)
            if tg_rows:
                used_platforms.append("telegram")
        if "linkedin" in enabled_plats or "youtube" in enabled_plats:
            li_rows = harvest_linkedin_public_rfq(
                max_items=25,
                max_age_days=max_age_days,
                negative_rules=negative_rules,
                rule_hits=rule_hits,
            )
            raw_items.extend(li_rows)
            if li_rows:
                used_platforms.append("linkedin")
        if "reddit" in enabled_plats or "youtube" in enabled_plats:
            ef_rows = harvest_engineering_forum_rfq(
                max_items=15,
                max_age_days=max_age_days,
                negative_rules=negative_rules,
                rule_hits=rule_hits,
            )
            raw_items.extend(ef_rows)
            if ef_rows and "reddit" not in used_platforms:
                used_platforms.append("reddit")
        sc_rows = []
        if "tiktok" in enabled_plats or "youtube" in enabled_plats:
            sc_rows = harvest_tiktok_scrapecreators(
                max_items=35,
                max_age_days=max_age_days,
                negative_rules=negative_rules,
                rule_hits=rule_hits,
            )
            raw_items.extend(sc_rows)
            if sc_rows and "tiktok" not in used_platforms:
                used_platforms.append("tiktok")
        apify_rows, est_usd, budget_fused = harvest_apify_platforms(
            enabled_plats,
            watchlists,
            remaining_usd,
            max_comments=max_c // 2,
            max_age_days=max_age_days,
            trigger_source=args.trigger or "cron",
            seed_arms=seed_arms,
            negative_rules=negative_rules,
            rule_hits=rule_hits,
            arm_metrics=arm_metrics,
        )
        # Deduplicate LinkedIn posts & ScrapeCreators TikTok comments against Apify rows
        seen_li_post_urls = {
            str(x.get("postUrl") or "").split("?")[0].rstrip("/").lower()
            for x in raw_items
            if x.get("platform") == "linkedin" and x.get("postUrl")
        }
        seen_sc_tt = {
            (str(x.get("authorHandle") or "").strip().lower(), str(x.get("commentText") or "").strip()[:80].lower())
            for x in sc_rows
        }
        for ar in apify_rows:
            if ar.get("platform") == "linkedin":
                u_key = str(ar.get("postUrl") or "").split("?")[0].rstrip("/").lower()
                if u_key and u_key in seen_li_post_urls:
                    continue
                if u_key:
                    seen_li_post_urls.add(u_key)
            if ar.get("platform") == "tiktok":
                tt_key = (str(ar.get("authorHandle") or "").strip().lower(), str(ar.get("commentText") or "").strip()[:80].lower())
                if tt_key in seen_sc_tt:
                    continue
            raw_items.append(ar)
        for pl in ("tiktok", "facebook", "instagram", "linkedin"):
            if any(r.get("platform") == pl for r in apify_rows) and pl not in used_platforms:
                used_platforms.append(pl)

    # 3. Rule-based L0 filter + V5.0 dynamic noise shield + A/B reply variant assignment
    eff_age_gate = 0 if args.mock_file else max_age_days
    candidates = []
    for raw_idx, raw in enumerate(raw_items):
        scored = rule_score_comment(
            raw,
            max_age_days=eff_age_gate,
            negative_rules=negative_rules,
            rule_hits=rule_hits,
            reply_variant_stats=reply_variant_stats,
            idx_seed=raw_idx,
        )
        if scored:
            candidates.append(scored)

    # 4. FREE YouTube author Bio contact & country enrichment (1 quota unit / 50 buyers)
    if not args.mock_file:
        candidates = enrich_youtube_author_bios(candidates)

    # 5. AI B2B intent grading (with live team Few-Shot calibration) + Chinese translation + variant-guided native reply
    candidates = enrich_with_gemini_batch(candidates, few_shot_examples=few_shot_examples)

    # 6. Guaranteed 100% Chinese translation fallback (GTX) so ZERO "[XX原评待AI译]" ever reach D1 or WeChat!
    candidates = ensure_all_translated_zh(candidates, allow_network=(not args.mock_file))

    # 6b. Phase 5B: Auto-chain Phase 3 website contact crawl & DoH MX verification on Grade-A leads
    candidates = auto_enrich_grade_a_websites(candidates, allow_network=(not args.mock_file))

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

    # Tally A/B yields per Bandit arm, per watchlist, per opening-script variant & attach tracked RFQ link
    wl_ab_counts = {}
    reply_imp_counts = {}
    for ld in final_leads:
        ld["trackedRfqUrl"] = build_tracked_rfq_link(public_url, ld)
        aid = str(ld.get("seedArmId") or "")
        if aid and aid in arm_metrics:
            arm_metrics[aid]["abLeads"] += 1
        wid = str(ld.get("watchlistId") or "")
        if wid:
            wl_ab_counts[wid] = wl_ab_counts.get(wid, 0) + 1
        vk = str(ld.get("replyVariant") or "")
        lg = str(ld.get("lang") or "en")
        if vk:
            reply_imp_counts[(lg, vk)] = reply_imp_counts.get((lg, vk), 0) + 1

    # Autonomous competitor discovery from real Grade A/B buyer inquiries
    discovered_watchlists = discover_competitors_from_leads(final_leads, watchlists)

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
            # Re-attach transient V5 enrichment flags onto returned S-tier leads for PushPlus badges
            local_by_comment = {(c.get("postUrl") or "", c.get("commentText") or ""): c for c in final_leads}
            for sld in new_s_leads:
                ref = local_by_comment.get((sld.get("postUrl") or "", sld.get("commentText") or ""))
                if ref:
                    sld["websiteEnriched"] = bool(ref.get("websiteEnriched"))
                    sld["emailMxValid"] = ref.get("emailMxValid")
                    sld["replyVariant"] = ref.get("replyVariant") or ""
            print(f"[OK] Ingested into D1: {ingest_result.get('counts')} (filtered C-noise={filtered_c_count})")
        except Exception as e:
            print(f"[ERROR] Failed to ingest leads to {api_base}: {e}")
            raise SystemExit(1)

        # 8. Report V5.0 Bandit arm scorecards, rule hits, reply impressions & auto-discovered watchlists back to D1
        evo_report_payload = {
            "armUpdates": list(arm_metrics.values()),
            "negativeRuleHits": [{"ruleId": k, "hits": v} for k, v in rule_hits.items()],
            "replyImpressions": [{"lang": lg, "variantKey": vk, "count": cnt} for (lg, vk), cnt in reply_imp_counts.items()],
            "watchlistUpdates": [{"id": wid, "abLeads": cnt} for wid, cnt in wl_ab_counts.items()],
            "discoveredWatchlists": discovered_watchlists,
        }
        if any(evo_report_payload.values()):
            try:
                _, evo_rep = http_json(
                    f"{api_base}/api/internal/social-evolution/report-run",
                    method="POST",
                    headers={"X-OPS-Service-Token": ops_token, "X-OPS-Env": ops_env},
                    payload=evo_report_payload,
                    timeout=20,
                )
                print(
                    f"[OK] V5.0 evolution telemetry reported: arms={evo_rep.get('updatedArms', 0)} "
                    f"negHits={sum(rule_hits.values())} autoWatchlists={len(evo_rep.get('autoDiscoveredWatchlists') or [])}"
                )
            except Exception as e:
                print(f"[WARN] V5.0 evolution report skipped: {e}")

    notified = 0
    if config.get("pushplusSTierEnabled", True) and new_s_leads:
        notified = send_pushplus_s_tier(new_s_leads, public_url, dry_run=args.dry_run)

    summary = {
        "ok": True,
        "engineVersion": "v5.0",
        "maxAgeDays": max_age_days,
        "scanned": len(raw_items),
        "candidates": len(candidates),
        "kept": len(final_leads),
        "gradeA": sum(1 for x in final_leads if x["intentGrade"] == "A"),
        "gradeB": sum(1 for x in final_leads if x["intentGrade"] == "B"),
        "gradeC": filtered_c_count,
        "bioEnriched": sum(1 for x in final_leads if x.get("bioEnriched")),
        "websiteEnriched": sum(1 for x in final_leads if x.get("websiteEnriched")),
        "dynamicNoiseBlocked": sum(rule_hits.values()),
        "autoDiscoveredWatchlists": len(discovered_watchlists),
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
