/* FriesGo Global V4.0 — 146-Country Master Router (Language, TLD, GL, Dial Code, WorkWeek, IM, Industrial Hub, Tier)
 * Zero external dependencies; browser (window.FG_COUNTRY_ROUTER) & Node.js (module.exports) compatible.
 */
(function (root) {
  "use strict";

  // Compact schema per country:
  // [lang, bizLang, tld, gl, dial, workWeek, primaryIm, hub, tier]
  // workWeek: "sun-thu" | "mon-fri"
  // tier: "T1" (core daily auto-harvest) | "T2" (weekly rotation) | "T3" (on-demand)
  var RAW = {
    // ===== Top Core & High-Opportunity Industrial Markets =====
    "Saudi Arabia": ["ar", "en", "sa", "sa", "966", "sun-thu", "WhatsApp", "Dammam 2nd Industrial City", "T1"],
    "United Arab Emirates": ["en", "ar", "ae", "ae", "971", "mon-fri", "WhatsApp", "Dubai Jebel Ali Industrial Area", "T1"],
    "Egypt": ["ar", "en", "eg", "eg", "20", "sun-thu", "WhatsApp", "10th of Ramadan Industrial City", "T1"],
    "Iraq": ["ar", "en", "iq", "iq", "964", "sun-thu", "WhatsApp", "Basra Baghdad Industrial Zone", "T1"],
    "Qatar": ["ar", "en", "qa", "qa", "974", "sun-thu", "WhatsApp", "Doha Industrial Area", "T1"],
    "Kuwait": ["ar", "en", "kw", "kw", "965", "sun-thu", "WhatsApp", "Shuwaikh Industrial Area", "T1"],
    "Oman": ["ar", "en", "om", "om", "968", "sun-thu", "WhatsApp", "Sohar Rusayl Industrial Estate", "T1"],
    "Bahrain": ["ar", "en", "bh", "bh", "973", "sun-thu", "WhatsApp", "Hidd Industrial Area", "T3"],
    "Jordan": ["ar", "en", "jo", "jo", "962", "sun-thu", "WhatsApp", "Amman Sahab Industrial Estate", "T2"],
    "Lebanon": ["ar", "fr", "lb", "lb", "961", "mon-fri", "WhatsApp", "Beirut Industrial Zone", "T3"],
    "Yemen": ["ar", "en", "ye", "ye", "967", "sun-thu", "WhatsApp", "Aden Industrial Area", "T3"],
    "Algeria": ["ar", "fr", "dz", "dz", "213", "sun-thu", "WhatsApp", "Algiers Rouiba Industrial Zone", "T1"],
    "Morocco": ["fr", "ar", "ma", "ma", "212", "mon-fri", "WhatsApp", "Casablanca Tanger Free Zone", "T2"],
    "Tunisia": ["fr", "ar", "tn", "tn", "216", "mon-fri", "WhatsApp", "Tunis Ben Arous Industrial Zone", "T3"],
    "Mauritania": ["ar", "fr", "mr", "mr", "222", "sun-thu", "WhatsApp", "Nouakchott Industrial Zone", "T3"],
    "Israel": ["en", "en", "co.il", "il", "972", "sun-thu", "WhatsApp", "Haifa Tel Aviv Industrial Park", "T3"],
    "Iran": ["ar", "en", "ir", "ir", "98", "sun-thu", "WhatsApp", "Tehran Industrial Town", "T3"],

    // ===== Southeast Asia =====
    "Vietnam": ["vi", "en", "vn", "vn", "84", "mon-fri", "Zalo", "Ho Chi Minh City Industrial Park", "T1"],
    "Indonesia": ["id", "en", "id", "id", "62", "mon-fri", "WhatsApp", "Jakarta Cikarang Industrial Estate", "T1"],
    "Thailand": ["th", "en", "th", "th", "66", "mon-fri", "LINE", "Rayong Amata City Industrial Estate", "T1"],
    "Myanmar": ["my", "en", "mm", "mm", "95", "mon-fri", "WhatsApp", "Yangon Hlaing Tharyar Industrial Zone", "T1"],
    "Malaysia": ["ms", "en", "my", "my", "60", "mon-fri", "WhatsApp", "Shah Alam Klang Industrial Park", "T1"],
    "Philippines": ["en", "en", "ph", "ph", "63", "mon-fri", "WhatsApp", "Manila Cavite Industrial Park", "T1"],
    "Singapore": ["en", "zh", "sg", "sg", "65", "mon-fri", "WhatsApp", "Jurong Tuas Industrial Estate", "T2"],
    "Cambodia": ["km", "en", "kh", "kh", "855", "mon-fri", "Telegram", "Phnom Penh Special Economic Zone", "T1"],
    "Laos": ["lo", "en", "la", "la", "856", "mon-fri", "WhatsApp", "Vientiane Industrial Park", "T3"],
    "Brunei": ["ms", "en", "bn", "bn", "673", "mon-fri", "WhatsApp", "Bandar Seri Begawan Industrial Park", "T3"],

    // ===== South Asia & East Asia =====
    "India": ["en", "en", "in", "in", "91", "mon-fri", "WhatsApp", "Pune Pimpri Chinchwad MIDC", "T2"],
    "Pakistan": ["ur", "en", "pk", "pk", "92", "mon-fri", "WhatsApp", "Karachi SITE Industrial Area", "T2"],
    "Bangladesh": ["bn", "en", "bd", "bd", "880", "sun-thu", "WhatsApp", "Dhaka Gazipur Industrial Area", "T2"],
    "Sri Lanka": ["en", "en", "lk", "lk", "94", "mon-fri", "WhatsApp", "Colombo Biyagama Export Zone", "T3"],
    "Nepal": ["en", "en", "np", "np", "977", "sun-thu", "WhatsApp", "Kathmandu Birgunj Industrial Corridor", "T3"],
    "Maldives": ["en", "en", "mv", "mv", "960", "sun-thu", "WhatsApp", "Male Hulhumale Industrial Zone", "T3"],
    "Japan": ["ja", "en", "jp", "jp", "81", "mon-fri", "Email/LinkedIn", "Osaka Higashiosaka Industrial", "T2"],
    "South Korea": ["ko", "en", "kr", "kr", "82", "mon-fri", "KakaoTalk", "Busan Incheon Industrial Complex", "T2"],
    "China": ["zh", "en", "cn", "cn", "86", "mon-fri", "WhatsApp", "Shanghai Suzhou Industrial Park", "T3"],
    "Hong Kong SAR": ["zh", "en", "hk", "hk", "852", "mon-fri", "WhatsApp", "Hong Kong Industrial Trading", "T3"],
    "Macao": ["zh", "en", "mo", "mo", "853", "mon-fri", "WhatsApp", "Macao Industrial Zone", "T3"],
    "Taiwan (Other Asia nes)": ["zh", "en", "tw", "tw", "886", "mon-fri", "LINE", "Taichung Kaohsiung Industrial Park", "T3"],

    // ===== Latin America & Caribbean =====
    "Mexico": ["es", "en", "mx", "mx", "52", "mon-fri", "WhatsApp", "Monterrey Parque Industrial", "T1"],
    "Brazil": ["pt", "en", "br", "br", "55", "mon-fri", "WhatsApp", "Sao Paulo Guarulhos Industrial", "T1"],
    "Chile": ["es", "en", "cl", "cl", "56", "mon-fri", "WhatsApp", "Santiago Antofagasta Industrial", "T1"],
    "Peru": ["es", "en", "pe", "pe", "51", "mon-fri", "WhatsApp", "Lima Callao Zona Industrial", "T2"],
    "Colombia": ["es", "en", "co", "co", "57", "mon-fri", "WhatsApp", "Bogota Medellin Zona Industrial", "T2"],
    "Argentina": ["es", "en", "ar", "ar", "54", "mon-fri", "WhatsApp", "Buenos Aires Parque Industrial", "T2"],
    "Ecuador": ["es", "en", "ec", "ec", "593", "mon-fri", "WhatsApp", "Guayaquil Quito Parque Industrial", "T2"],
    "Dominican Republic": ["es", "en", "do", "do", "1", "mon-fri", "WhatsApp", "Santo Domingo Zona Franca Industrial", "T3"],
    "Guatemala": ["es", "en", "gt", "gt", "502", "mon-fri", "WhatsApp", "Guatemala City Zona Industrial", "T3"],
    "Costa Rica": ["es", "en", "cr", "cr", "506", "mon-fri", "WhatsApp", "San Jose Zona Franca Industrial", "T3"],
    "Panama": ["es", "en", "pa", "pa", "507", "mon-fri", "WhatsApp", "Panama Colon Free Zone", "T2"],
    "Uruguay": ["es", "en", "uy", "uy", "598", "mon-fri", "WhatsApp", "Montevideo Parque Industrial", "T3"],
    "El Salvador": ["es", "en", "sv", "sv", "503", "mon-fri", "WhatsApp", "San Salvador Zona Industrial", "T3"],
    "Honduras": ["es", "en", "hn", "hn", "504", "mon-fri", "WhatsApp", "San Pedro Sula Zona Industrial", "T3"],
    "Nicaragua": ["es", "en", "ni", "ni", "505", "mon-fri", "WhatsApp", "Managua Zona Industrial", "T3"],
    "Paraguay": ["es", "en", "py", "py", "595", "mon-fri", "WhatsApp", "Asuncion Parque Industrial", "T3"],
    "Bolivia": ["es", "en", "bo", "bo", "591", "mon-fri", "WhatsApp", "Santa Cruz Parque Industrial", "T3"],
    "Guyana": ["en", "en", "gy", "gy", "592", "mon-fri", "WhatsApp", "Georgetown Industrial Estate", "T3"],
    "Suriname": ["nl", "en", "sr", "sr", "597", "mon-fri", "WhatsApp", "Paramaribo Industrial Area", "T3"],
    "Trinidad and Tobago": ["en", "en", "tt", "tt", "1", "mon-fri", "WhatsApp", "Point Lisas Industrial Estate", "T3"],
    "Jamaica": ["en", "en", "jm", "jm", "1", "mon-fri", "WhatsApp", "Kingston Industrial Estate", "T3"],
    "Bahamas": ["en", "en", "bs", "bs", "1", "mon-fri", "WhatsApp", "Freeport Industrial Park", "T3"],
    "Barbados": ["en", "en", "bb", "bb", "1", "mon-fri", "WhatsApp", "Bridgetown Industrial Park", "T3"],
    "Belize": ["en", "es", "bz", "bz", "501", "mon-fri", "WhatsApp", "Belize City Industrial Park", "T3"],
    "Bermuda": ["en", "en", "bm", "bm", "1", "mon-fri", "Email/LinkedIn", "Hamilton Commercial District", "T3"],
    "Cayman Islands": ["en", "en", "ky", "ky", "1", "mon-fri", "Email/LinkedIn", "George Town Industrial Park", "T3"],
    "Antigua and Barbuda": ["en", "en", "ag", "ag", "1", "mon-fri", "WhatsApp", "St Johns Industrial Area", "T3"],
    "Grenada": ["en", "en", "gd", "gd", "1", "mon-fri", "WhatsApp", "St Georges Industrial Estate", "T3"],
    "Montserrat": ["en", "en", "ms", "ms", "1", "mon-fri", "Email/LinkedIn", "Brades Commercial Area", "T3"],

    // ===== CIS / Central Asia / Eurasia =====
    "Kazakhstan": ["ru", "en", "kz", "kz", "7", "mon-fri", "Telegram", "Almaty Astana Industrial Zone", "T1"],
    "Uzbekistan": ["ru", "en", "uz", "uz", "998", "mon-fri", "Telegram", "Tashkent Navoi Industrial Zone", "T1"],
    "Kyrgyz Republic": ["ru", "en", "kg", "kg", "996", "mon-fri", "Telegram", "Bishkek Industrial Zone", "T3"],
    "Russia": ["ru", "en", "ru", "ru", "7", "mon-fri", "Telegram", "Moscow Yekaterinburg Industrial Zone", "T3"],
    "Belarus": ["ru", "en", "by", "by", "375", "mon-fri", "Telegram", "Minsk Industrial Park", "T3"],
    "Azerbaijan": ["ru", "tr", "az", "az", "994", "mon-fri", "WhatsApp", "Baku Sumgayit Industrial Park", "T1"],
    "Armenia": ["ru", "en", "am", "am", "374", "mon-fri", "Telegram", "Yerevan Industrial Zone", "T3"],
    "Georgia": ["ru", "en", "ge", "ge", "995", "mon-fri", "WhatsApp", "Tbilisi Poti Industrial Zone", "T3"],
    "Ukraine": ["ru", "en", "ua", "ua", "380", "mon-fri", "Telegram", "Kyiv Lviv Industrial Park", "T3"],
    "Moldova": ["ro", "ru", "md", "md", "373", "mon-fri", "Telegram", "Chisinau Industrial Park", "T3"],

    // ===== Europe =====
    "Turkey (Türkiye)": ["tr", "en", "tr", "tr", "90", "mon-fri", "WhatsApp", "Istanbul Tuzla OSB", "T1"],
    "Germany": ["de", "en", "de", "de", "49", "mon-fri", "Email/LinkedIn", "Hamburg Ruhr Industriegebiet", "T2"],
    "United Kingdom": ["en", "en", "co.uk", "gb", "44", "mon-fri", "Email/LinkedIn", "Birmingham Midlands Industrial Estate", "T2"],
    "France": ["fr", "en", "fr", "fr", "33", "mon-fri", "Email/LinkedIn", "Lyon Marseille Zone Industrielle", "T2"],
    "Italy": ["it", "en", "it", "it", "39", "mon-fri", "Email/LinkedIn", "Milan Brescia Zona Industriale", "T2"],
    "Spain": ["es", "en", "es", "es", "34", "mon-fri", "Email/LinkedIn", "Barcelona Bilbao Poligono Industrial", "T2"],
    "Poland": ["pl", "en", "pl", "pl", "48", "mon-fri", "Email/LinkedIn", "Warsaw Katowice Industrial Zone", "T2"],
    "Netherlands": ["nl", "en", "nl", "nl", "31", "mon-fri", "Email/LinkedIn", "Rotterdam Eindhoven Industrial Park", "T2"],
    "Belgium": ["fr", "nl", "be", "be", "32", "mon-fri", "Email/LinkedIn", "Antwerp Ghent Industrial Zone", "T3"],
    "Portugal": ["pt", "en", "pt", "pt", "351", "mon-fri", "Email/LinkedIn", "Porto Lisbon Zona Industrial", "T3"],
    "Austria": ["de", "en", "at", "at", "43", "mon-fri", "Email/LinkedIn", "Vienna Linz Industriegebiet", "T3"],
    "Switzerland": ["de", "fr", "ch", "ch", "41", "mon-fri", "Email/LinkedIn", "Zurich Basel Industrial Park", "T3"],
    "Czechia": ["en", "de", "cz", "cz", "420", "mon-fri", "Email/LinkedIn", "Prague Ostrava Industrial Zone", "T3"],
    "Slovakia": ["en", "de", "sk", "sk", "421", "mon-fri", "Email/LinkedIn", "Bratislava Kosice Industrial Park", "T3"],
    "Hungary": ["en", "de", "hu", "hu", "36", "mon-fri", "Email/LinkedIn", "Budapest Gyor Industrial Park", "T3"],
    "Romania": ["ro", "en", "ro", "ro", "40", "mon-fri", "Email/LinkedIn", "Bucharest Timisoara Industrial Park", "T2"],
    "Bulgaria": ["en", "ru", "bg", "bg", "359", "mon-fri", "Email/LinkedIn", "Sofia Plovdiv Industrial Zone", "T3"],
    "Greece": ["en", "en", "gr", "gr", "30", "mon-fri", "Email/LinkedIn", "Athens Thessaloniki Industrial Area", "T3"],
    "Sweden": ["en", "en", "se", "se", "46", "mon-fri", "Email/LinkedIn", "Gothenburg Stockholm Industrial Park", "T3"],
    "Norway": ["en", "en", "no", "no", "47", "mon-fri", "Email/LinkedIn", "Stavanger Oslo Industrial Park", "T3"],
    "Denmark": ["en", "en", "dk", "dk", "45", "mon-fri", "Email/LinkedIn", "Copenhagen Aarhus Industrial Park", "T3"],
    "Finland": ["en", "en", "fi", "fi", "358", "mon-fri", "Email/LinkedIn", "Helsinki Tampere Industrial Area", "T3"],
    "Ireland": ["en", "en", "ie", "ie", "353", "mon-fri", "Email/LinkedIn", "Dublin Cork Industrial Estate", "T3"],
    "Luxembourg": ["fr", "de", "lu", "lu", "352", "mon-fri", "Email/LinkedIn", "Luxembourg Industrial Zone", "T3"],
    "Estonia": ["en", "ru", "ee", "ee", "372", "mon-fri", "Email/LinkedIn", "Tallinn Industrial Park", "T3"],
    "Latvia": ["en", "ru", "lv", "lv", "371", "mon-fri", "Email/LinkedIn", "Riga Industrial Park", "T3"],
    "Lithuania": ["en", "ru", "lt", "lt", "370", "mon-fri", "Email/LinkedIn", "Vilnius Klaipeda Free Economic Zone", "T3"],
    "Slovenia": ["en", "de", "si", "si", "386", "mon-fri", "Email/LinkedIn", "Ljubljana Maribor Industrial Zone", "T3"],
    "Croatia": ["en", "de", "hr", "hr", "385", "mon-fri", "Email/LinkedIn", "Zagreb Rijeka Industrial Zone", "T3"],
    "Serbia": ["en", "ru", "rs", "rs", "381", "mon-fri", "WhatsApp", "Belgrade Novi Sad Industrial Zone", "T2"],
    "Bosnia and Herzegovina": ["en", "de", "ba", "ba", "387", "mon-fri", "WhatsApp", "Sarajevo Industrial Zone", "T3"],
    "North Macedonia": ["en", "en", "mk", "mk", "389", "mon-fri", "WhatsApp", "Skopje Industrial Zone", "T3"],
    "Albania": ["en", "it", "al", "al", "355", "mon-fri", "WhatsApp", "Tirana Durres Industrial Park", "T3"],
    "Montenegro": ["en", "ru", "me", "me", "382", "mon-fri", "WhatsApp", "Podgorica Industrial Zone", "T3"],
    "Cyprus": ["en", "en", "cy", "cy", "357", "mon-fri", "WhatsApp", "Limassol Nicosia Industrial Area", "T3"],
    "Malta": ["en", "it", "mt", "mt", "356", "mon-fri", "Email/LinkedIn", "Marsa Hal Far Industrial Estate", "T3"],
    "Iceland": ["en", "en", "is", "is", "354", "mon-fri", "Email/LinkedIn", "Reykjavik Industrial Area", "T3"],
    "Andorra": ["es", "fr", "ad", "ad", "376", "mon-fri", "Email/LinkedIn", "Andorra Commercial Zone", "T3"],

    // ===== Sub-Saharan Africa =====
    "Nigeria": ["en", "en", "ng", "ng", "234", "mon-fri", "WhatsApp", "Lagos Ikeja Industrial Estate", "T1"],
    "South Africa": ["en", "en", "co.za", "za", "27", "mon-fri", "WhatsApp", "Johannesburg Germiston Industrial", "T2"],
    "Kenya": ["sw", "en", "co.ke", "ke", "254", "mon-fri", "WhatsApp", "Nairobi Mombasa Industrial Area", "T2"],
    "Tanzania": ["sw", "en", "co.tz", "tz", "255", "mon-fri", "WhatsApp", "Dar es Salaam Industrial Area", "T2"],
    "Ethiopia": ["en", "en", "et", "et", "251", "mon-fri", "WhatsApp", "Addis Ababa Hawassa Industrial Park", "T2"],
    "Ghana": ["en", "en", "gh", "gh", "233", "mon-fri", "WhatsApp", "Accra Tema Industrial Area", "T2"],
    "Angola": ["pt", "en", "ao", "ao", "244", "mon-fri", "WhatsApp", "Luanda Viana Industrial Park", "T2"],
    "Mozambique": ["pt", "en", "mz", "mz", "258", "mon-fri", "WhatsApp", "Maputo Beluluane Industrial Park", "T3"],
    "Uganda": ["sw", "en", "ug", "ug", "256", "mon-fri", "WhatsApp", "Kampala Namanve Industrial Park", "T3"],
    "Rwanda": ["en", "fr", "rw", "rw", "250", "mon-fri", "WhatsApp", "Kigali Special Economic Zone", "T3"],
    "Zambia": ["en", "en", "zm", "zm", "260", "mon-fri", "WhatsApp", "Lusaka Copperbelt Industrial Area", "T3"],
    "Senegal": ["fr", "en", "sn", "sn", "221", "mon-fri", "WhatsApp", "Dakar Diamniadio Industrial Park", "T2"],
    "Cote d'Ivoire": ["fr", "en", "ci", "ci", "225", "mon-fri", "WhatsApp", "Abidjan Yopougon Industrial Zone", "T2"],
    "Cameroon": ["fr", "en", "cm", "cm", "237", "mon-fri", "WhatsApp", "Douala Industrial Zone", "T3"],
    "Congo Republic": ["fr", "en", "cg", "cg", "242", "mon-fri", "WhatsApp", "Pointe Noire Brazzaville Industrial Zone", "T3"],
    "Mali": ["fr", "en", "ml", "ml", "223", "mon-fri", "WhatsApp", "Bamako Industrial Zone", "T3"],
    "Burkina Faso": ["fr", "en", "bf", "bf", "226", "mon-fri", "WhatsApp", "Ouagadougou Industrial Zone", "T3"],
    "Niger": ["fr", "en", "ne", "ne", "227", "mon-fri", "WhatsApp", "Niamey Industrial Zone", "T3"],
    "Togo": ["fr", "en", "tg", "tg", "228", "mon-fri", "WhatsApp", "Lome Adetikope Industrial Platform", "T3"],
    "Madagascar": ["fr", "en", "mg", "mg", "261", "mon-fri", "WhatsApp", "Antananarivo Industrial Zone", "T3"],
    "Central African Republic": ["fr", "en", "cf", "cf", "236", "mon-fri", "WhatsApp", "Bangui Commercial Area", "T3"],
    "Comoros": ["fr", "ar", "km", "km", "269", "mon-fri", "WhatsApp", "Moroni Commercial Area", "T3"],
    "Namibia": ["en", "en", "na", "na", "264", "mon-fri", "WhatsApp", "Windhoek Walvis Bay Industrial Area", "T3"],
    "Botswana": ["en", "en", "bw", "bw", "267", "mon-fri", "WhatsApp", "Gaborone Industrial Area", "T3"],
    "Mauritius": ["en", "fr", "mu", "mu", "230", "mon-fri", "WhatsApp", "Port Louis Industrial Zone", "T3"],
    "Malawi": ["en", "en", "mw", "mw", "265", "mon-fri", "WhatsApp", "Lilongwe Blantyre Industrial Area", "T3"],
    "Lesotho": ["en", "en", "ls", "ls", "266", "mon-fri", "WhatsApp", "Maseru Industrial Estate", "T3"],
    "Liberia": ["en", "en", "lr", "lr", "231", "mon-fri", "WhatsApp", "Monrovia Industrial Park", "T3"],
    "Gambia": ["en", "en", "gm", "gm", "220", "mon-fri", "WhatsApp", "Banjul Industrial Area", "T3"],
    "Seychelles": ["en", "fr", "sc", "sc", "248", "mon-fri", "WhatsApp", "Victoria Providence Industrial Estate", "T3"],
    "Cabo Verde": ["pt", "en", "cv", "cv", "238", "mon-fri", "WhatsApp", "Praia Mindelo Industrial Park", "T3"],
    "Sao Tome and Principe": ["pt", "en", "st", "st", "239", "mon-fri", "WhatsApp", "Sao Tome Commercial Zone", "T3"],

    // ===== North America & Oceania =====
    "United States": ["en", "es", "com", "us", "1", "mon-fri", "Email/LinkedIn", "Houston Chicago Industrial Corridor", "T2"],
    "Canada": ["en", "fr", "ca", "ca", "1", "mon-fri", "Email/LinkedIn", "Toronto Mississauga Industrial", "T2"],
    "Australia": ["en", "en", "com.au", "au", "61", "mon-fri", "Email/LinkedIn", "Perth Welshpool Melbourne Industrial", "T2"],
    "New Zealand": ["en", "en", "co.nz", "nz", "64", "mon-fri", "Email/LinkedIn", "Auckland Penrose Industrial", "T3"],
    "Papua New Guinea": ["en", "en", "pg", "pg", "675", "mon-fri", "WhatsApp", "Port Moresby Lae Industrial Area", "T3"],
    "Fiji": ["en", "en", "fj", "fj", "679", "mon-fri", "WhatsApp", "Suva Lautoka Industrial Area", "T3"],
    "French Polynesia": ["fr", "en", "pf", "pf", "689", "mon-fri", "WhatsApp", "Papeete Industrial Zone", "T3"],
    "Samoa": ["en", "en", "ws", "ws", "685", "mon-fri", "WhatsApp", "Apia Industrial Zone", "T3"]
  };

  var ALIASES = {
    "uae": "United Arab Emirates",
    "uk": "United Kingdom",
    "usa": "United States",
    "us": "United States",
    "turkey": "Turkey (Türkiye)",
    "turkiye": "Turkey (Türkiye)",
    "türkiye": "Turkey (Türkiye)",
    "kyrgyzstan": "Kyrgyz Republic",
    "viet nam": "Vietnam",
    "korea": "South Korea",
    "republic of korea": "South Korea",
    "czech republic": "Czechia",
    "burma": "Myanmar",
    "hong kong": "Hong Kong SAR",
    "taiwan": "Taiwan (Other Asia nes)",
    "ivory coast": "Cote d'Ivoire",
    "congo": "Congo Republic",
    "沙特": "Saudi Arabia",
    "沙特阿拉伯": "Saudi Arabia",
    "阿联酋": "United Arab Emirates",
    "迪拜": "United Arab Emirates",
    "埃及": "Egypt",
    "伊拉克": "Iraq",
    "卡塔尔": "Qatar",
    "科威特": "Kuwait",
    "阿曼": "Oman",
    "约旦": "Jordan",
    "阿尔及利亚": "Algeria",
    "摩洛哥": "Morocco",
    "越南": "Vietnam",
    "印尼": "Indonesia",
    "印度尼西亚": "Indonesia",
    "泰国": "Thailand",
    "缅甸": "Myanmar",
    "马来西亚": "Malaysia",
    "菲律宾": "Philippines",
    "柬埔寨": "Cambodia",
    "老挝": "Laos",
    "墨西哥": "Mexico",
    "巴西": "Brazil",
    "智利": "Chile",
    "秘鲁": "Peru",
    "哥伦比亚": "Colombia",
    "阿根廷": "Argentina",
    "哈萨克斯坦": "Kazakhstan",
    "乌兹别克斯坦": "Uzbekistan",
    "俄罗斯": "Russia",
    "土耳其": "Turkey (Türkiye)",
    "尼日利亚": "Nigeria",
    "南非": "South Africa",
    "肯尼亚": "Kenya",
    "坦桑尼亚": "Tanzania",
    "安哥拉": "Angola",
    "印度": "India",
    "巴基斯坦": "Pakistan",
    "孟加拉国": "Bangladesh",
    "日本": "Japan",
    "韩国": "South Korea",
    "德国": "Germany",
    "法国": "France",
    "意大利": "Italy",
    "西班牙": "Spain",
    "波兰": "Poland",
    "英国": "United Kingdom",
    "美国": "United States"
  };

  // Build normalized lookup object
  var COUNTRIES = Object.create(null);
  var LOWER_INDEX = Object.create(null);
  var ALL_KEYS = Object.keys(RAW);
  for (var i = 0; i < ALL_KEYS.length; i++) {
    var k = ALL_KEYS[i];
    var row = RAW[k];
    COUNTRIES[k] = {
      country: k,
      lang: row[0],
      bizLang: row[1],
      tld: row[2],
      gl: row[3],
      dial: row[4],
      workWeek: row[5],
      primaryIm: row[6],
      hub: row[7],
      tier: row[8]
    };
    LOWER_INDEX[k.toLowerCase()] = k;
  }

  function resolveCountryKey(input) {
    var s = String(input || "").trim();
    if (!s) return "";
    if (COUNTRIES[s]) return s;
    var low = s.toLowerCase();
    if (LOWER_INDEX[low]) return LOWER_INDEX[low];
    if (ALIASES[low]) return ALIASES[low];
    if (ALIASES[s]) return ALIASES[s];
    // Strip parenthetical note e.g. "Saudi Arabia (KSA)"
    var stripped = s.replace(/\s*\([^)]*\)/g, "").trim().toLowerCase();
    if (LOWER_INDEX[stripped]) return LOWER_INDEX[stripped];
    if (ALIASES[stripped]) return ALIASES[stripped];
    // Optional fallback via window.CN if available in browser
    if (root && root.CN) {
      var cnKeys = Object.keys(root.CN);
      for (var j = 0; j < cnKeys.length; j++) {
        if (root.CN[cnKeys[j]] === s && COUNTRIES[cnKeys[j]]) return cnKeys[j];
      }
    }
    return "";
  }

  function getCountry(input) {
    var key = resolveCountryKey(input);
    if (key && COUNTRIES[key]) return COUNTRIES[key];
    var clean = String(input || "").replace(/\s*\([^)]*\)/g, "").trim();
    return {
      country: clean || "Global",
      lang: "en",
      bizLang: "en",
      tld: "",
      gl: "",
      dial: "",
      workWeek: "mon-fri",
      primaryIm: "WhatsApp",
      hub: (clean || "Industrial") + " industrial area",
      tier: "T3",
      isFallback: true
    };
  }

  function getLang(input) {
    return getCountry(input).lang || "en";
  }

  function getDial(input) {
    return getCountry(input).dial || "";
  }

  function normalizePhoneForWhatsApp(rawPhone, countryInput) {
    var raw = String(rawPhone || "").trim();
    if (!raw) return { ok: false, digits: "", formatted: "", autoAddedCc: false, waUrl: "" };
    // Take first phone number if separated by / ; , |
    var first = raw.split(/[/;|,]/)[0].trim();
    var hasExplicitIntl = /^\+|^00/.test(first);
    var digits = first.replace(/[^\d]/g, "");
    if (digits.indexOf("00") === 0 && digits.length > 8) {
      digits = digits.slice(2);
      hasExplicitIntl = true;
    }
    if (digits.length < 7 || digits.length > 16) {
      return { ok: false, digits: "", formatted: "", autoAddedCc: false, waUrl: "" };
    }
    var cc = getDial(countryInput);
    var autoAddedCc = false;
    if (!hasExplicitIntl && cc) {
      var localDigits = digits.replace(/^0+/, "");
      var alreadyHasCc = digits.indexOf(cc) === 0 && digits.length >= cc.length + 7;
      if (!alreadyHasCc && localDigits.length >= 7 && localDigits.length <= 11) {
        digits = cc + localDigits;
        autoAddedCc = true;
      }
    }
    if (digits.length < 8 || digits.length > 15) {
      return { ok: false, digits: "", formatted: "", autoAddedCc: false, waUrl: "" };
    }
    return {
      ok: true,
      digits: digits,
      formatted: "+" + digits,
      autoAddedCc: autoAddedCc,
      waUrl: "https://wa.me/" + digits
    };
  }

  function listAllCountries() {
    return ALL_KEYS.map(function (k) { return COUNTRIES[k]; });
  }

  function listByTier(tier) {
    var t = String(tier || "").toUpperCase();
    return listAllCountries().filter(function (c) { return c.tier === t; });
  }

  var langSet = Object.create(null);
  ALL_KEYS.forEach(function (k) { langSet[COUNTRIES[k].lang] = 1; });

  var api = {
    VERSION: "4.0.0-phase1",
    COUNTRIES: COUNTRIES,
    STATS: {
      totalCountries: ALL_KEYS.length,
      totalLanguages: Object.keys(langSet).length,
      t1Count: listByTier("T1").length,
      t2Count: listByTier("T2").length,
      t3Count: listByTier("T3").length
    },
    resolveCountryKey: resolveCountryKey,
    getCountry: getCountry,
    getLang: getLang,
    getDial: getDial,
    normalizePhoneForWhatsApp: normalizePhoneForWhatsApp,
    listAllCountries: listAllCountries,
    listByTier: listByTier
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.FG_COUNTRY_ROUTER = api;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
