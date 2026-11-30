// FriesGo Global V3.1 (Part 1A) - Deterministic Social Media Assisted Workflow Helpers
// Implements:
//   - V31-05: Strict observed vs inferred separation, NO country guess from language alone,
//             NO auto-hiding suspected seller/irony items, defaultSelected=false,
//             and strictly catalog-grounded multi-language draft templates (zero fabricated certs/stock).
//   - V31-06: Pure-text sanitization, spreadsheet formula neutralization, and deterministic content fingerprints.

import { sha256Hex } from "./crypto.js";

export const VALID_WATCHLIST_PLATFORMS = new Set(["facebook", "instagram", "linkedin", "youtube", "other"]);
export const VALID_WATCHLIST_STATUSES = new Set(["active", "paused", "archived"]);
export const VALID_DRAFT_LANGS = new Set(["en", "es", "ar", "pt", "ru", "fr", "zh"]);
export const VALID_CHANNEL_STYLES = new Set(["public_comment_hook", "direct_message_intro", "followup_72h"]);

/**
 * Strip HTML tags & unsafe control chars while preserving human-readable Unicode & line breaks.
 */
export function sanitizePureText(raw, maxLen = 2000) {
  let s = String(raw === undefined || raw === null ? "" : raw);
  // Remove <script>...</script> and <style>...</style> blocks completely
  s = s.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ");
  // Strip any remaining HTML tags
  s = s.replace(/<\/?[a-z][^>]*>/gi, " ");
  // Strip NUL and C0/DEL control chars except \n and \t
  s = s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "");
  // Collapse excessive horizontal spaces
  s = s.replace(/[ \t]+/g, " ").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (s.length > maxLen) s = s.slice(0, maxLen).trim();
  return s;
}

/**
 * Neutralize spreadsheet/CSV/Markdown formula injection payloads (=CMD|..., @SUM(...), +cmd|..., -2+3, leading tab/CR).
 * Allows genuine E.164 phone numbers like "+971 50 123 4567" when allowPhonePlus=true.
 */
export function neutralizeFormulaInjection(raw, { allowPhonePlus = false } = {}) {
  const s = String(raw === undefined || raw === null ? "" : raw);
  if (!s) return "";
  const trimmed = s.trimStart();
  if (!trimmed) return "";
  const first = trimmed[0];
  if (first === "=" || first === "@" || first === "\t" || first === "\r") {
    return `'${trimmed}`;
  }
  if (first === "+" || first === "-") {
    if (allowPhonePlus && first === "+" && /^\+\d[\d\s\-()]{5,24}$/.test(trimmed)) {
      return trimmed;
    }
    // Neutralize formula-like expressions starting with + or - (e.g. +CMD|, -1+1, +HYPERLINK(...) )
    if (/^[+-]\s*[a-zA-Z(=@]/.test(trimmed) || /[|!*^]/.test(trimmed) || /^[+-]\d+\s*[+\-*/]/.test(trimmed)) {
      return `'${trimmed}`;
    }
  }
  return trimmed;
}

/**
 * Validate optional http/https URL strictly (rejects javascript:, data:, file:, etc.).
 */
export function sanitizeSafeHttpUrl(raw, maxLen = 500) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.toString().slice(0, maxLen);
  } catch {
    return "";
  }
}

/**
 * Normalize text for deterministic missing-external_id content fingerprinting (V31-06).
 */
export function normalizeForFingerprint(raw) {
  return sanitizePureText(raw, 2000)
    .toLowerCase()
    .replace(/[\s\u00a0]+/g, " ")
    .replace(/[`~!@#$%^&*()\-_=+\[\]{};:'",.<>/?\\|，。！？、；：“”‘’（）【】《》]/g, "")
    .trim();
}

export async function computeContentFingerprint(sourcePlatform, rawText) {
  const norm = normalizeForFingerprint(rawText);
  if (!norm) return "";
  return sha256Hex(`${String(sourcePlatform || "other").toLowerCase()}|${norm}`);
}

/**
 * Normalize contact channel string for same-contact detection & opt-out matching.
 */
export function normalizeContactKey(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return "";
  const emailM = s.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/);
  if (emailM) return `email:${emailM[0]}`;
  const digits = s.replace(/[^\d+]/g, "");
  if (digits.replace(/\+/g, "").length >= 7) {
    return `phone:${digits.replace(/^00/, "+")}`;
  }
  const handleM = s.match(/@[a-z0-9._-]{2,40}/);
  if (handleM) return `handle:${handleM[0]}`;
  return `raw:${s.replace(/\s+/g, " ").slice(0, 120)}`;
}

// Explicit country/city/calling-code patterns ONLY — NEVER infers country from language alone! (V31-05)
const EXPLICIT_COUNTRY_RULES = [
  { country: "United Arab Emirates", re: /\b(uae|u\.a\.e|dubai|abu dhabi|sharjah|jebel ali|united arab emirates)\b|\+971\b|阿联酋|迪拜|الإمارات|الامارات|دبي|أبوظبي|ابوظبي|الشارقة/i },
  { country: "Saudi Arabia", re: /\b(saudi|ksa|riyadh|jeddah|dammam|jubail|neom|saudi arabia)\b|\+966\b|沙特|السعودية|الرياض|جدة|الدمام|الجبيل/i },
  { country: "Qatar", re: /\b(qatar|doha)\b|\+974\b|卡塔尔|قطر|الدوحة/i },
  { country: "Oman", re: /\b(oman|muscat|sohar)\b|\+968\b|阿曼|عمان|مسقط|صحار/i },
  { country: "Kuwait", re: /\b(kuwait)\b|\+965\b|科威特|الكويت/i },
  { country: "Iraq", re: /\b(iraq|baghdad|basra|erbil)\b|\+964\b|伊拉克|العراق|بغداد|البصرة|أربيل/i },
  { country: "Egypt", re: /\b(egypt|cairo|alexandria)\b|\+20\b|埃及|مصر|القاهرة|الإسكندرية/i },
  { country: "Morocco", re: /\b(morocco|casablanca|tangier|maroc)\b|\+212\b|摩洛哥|المغرب|الدار البيضاء/i },
  { country: "Algeria", re: /\b(algeria|algiers|alg[eé]rie)\b|\+213\b|阿尔及利亚|الجزائر/i },
  { country: "Nigeria", re: /\b(nigeria|lagos|abuja)\b|\+234\b|尼日利亚/i },
  { country: "Kenya", re: /\b(kenya|nairobi|mombasa)\b|\+254\b|肯尼亚/i },
  { country: "South Africa", re: /\b(south africa|johannesburg|cape town|durban)\b|\+27\b|南非/i },
  { country: "Vietnam", re: /\b(vietnam|viet nam|hcmc|ho chi minh|hanoi|haiphong)\b|\+84\b|越南/i },
  { country: "Indonesia", re: /\b(indonesia|jakarta|surabaya|bandung)\b|\+62\b|印尼|印度尼西亚/i },
  { country: "Malaysia", re: /\b(malaysia|kuala lumpur|penang|johor)\b|\+60\b|马来西亚/i },
  { country: "Thailand", re: /\b(thailand|bangkok|rayong)\b|\+66\b|泰国/i },
  { country: "Philippines", re: /\b(philippines|manila|cebu)\b|\+63\b|菲律宾/i },
  { country: "India", re: /\b(india|mumbai|delhi|chennai|gujarat)\b|\+91\b|印度/i },
  { country: "Mexico", re: /\b(mexico|m[eé]xico|monterrey|guadalajara|cdmx|quer[eé]taro)\b|\+52\b|墨西哥/i },
  { country: "Chile", re: /\b(chile|santiago|antofagasta|valpara[ií]so)\b|\+56\b|智利/i },
  { country: "Peru", re: /\b(peru|per[uú]|lima|arequipa)\b|\+51\b|秘鲁/i },
  { country: "Colombia", re: /\b(colombia|bogot[aá]|medell[ií]n|barranquilla)\b|\+57\b|哥伦比亚/i },
  { country: "Brazil", re: /\b(brazil|brasil|s[aã]o paulo|rio de janeiro|curitiba|belo horizonte)\b|\+55\b|巴西/i },
  { country: "Argentina", re: /\b(argentina|buenos aires|mendoza)\b|\+54\b|阿根廷/i },
  { country: "Kazakhstan", re: /\b(kazakhstan|almaty|astana|atyrau|казахстан|алматы|астана)\b|\+77\d\b|哈萨克斯坦/i },
  { country: "Uzbekistan", re: /\b(uzbekistan|tashkent|узбекистан|ташкент)\b|\+998\b|乌兹别克斯坦/i },
  { country: "Russia", re: /\b(russia|moscow|россия|москва)\b|俄罗斯/i },
  { country: "Turkey", re: /\b(turkey|t[uü]rkiye|istanbul|ankara|izmir)\b|\+90\b|土耳其/i },
  { country: "Poland", re: /\b(poland|warsaw|gdansk)\b|\+48\b|波兰/i },
  { country: "Germany", re: /\b(germany|hamburg|munich|deutschland)\b|\+49\b|德国/i },
  { country: "France", re: /\b(france|paris|lyon|marseille)\b|\+33\b|法国/i },
  { country: "United States", re: /\b(usa|u\.s\.a|united states|houston|texas|california)\b|美国/i },
];

function detectLanguageDeterministic(text) {
  if (/[\u0600-\u06FF]/.test(text)) return "ar";
  if (/[\u0400-\u04FF]/.test(text)) return "ru";
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh";
  const low = text.toLowerCase();
  if (/\b(preciso|or[cç]amento|pre[cç]o|tubo|fornecedor|v[aá]lvula|cabo|obrigado|voc[eê]s|enviam|brasil)\b/.test(low)) return "pt";
  if (/\b(necesito|cotizaci[oó]n|precio|proveedor|v[aá]lvulas|tuber[ií]a|proyecto|env[ií]an|catalogo|presupuesto|hola|buenos)\b/.test(low)) return "es";
  if (/\b(bonjour|besoin|devis|fournisseur|tuyau|vanne|c[aâ]ble|prix|chantier|merci)\b/.test(low)) return "fr";
  if (/[a-zA-Z]{3,}/.test(text)) return "en";
  return "unknown";
}

function detectExplicitCountry(text) {
  for (const rule of EXPLICIT_COUNTRY_RULES) {
    const m = text.match(rule.re);
    if (m) return { country: rule.country, matchedToken: m[0] };
  }
  return { country: "", matchedToken: "" };
}

function detectProductLine(text) {
  const low = text.toLowerCase();
  const hits = [];
  if (/(valve|valves|gate valve|ball valve|butterfly valve|check valve|v[aá]lvula|vanne|клапан|задвижк|صمام|阀门|球阀|闸阀|蝶阀)/i.test(low)) {
    hits.push("valves");
  }
  if (/(hdpe|pe100|pe\s*pipe|polyethylene pipe|sdr\d+|electrofusion|butt fusion|tuber[ií]a|tubo pe|tuyau|пнд|труб|أنابيب|pe管|管道|管材)/i.test(low)) {
    hits.push("pe_pipes");
  }
  if (/(cable|cables|xlpe|armored cable|power cable|swa cable|mv cable|lv cable|cabo|c[aâ]ble|кабел|كابل|电缆|线缆)/i.test(low)) {
    hits.push("cables");
  }
  if (/(steel structure|h-beam|peb|warehouse frame|prefab steel|structural steel|estructura met[aá]lica|estrutura met[aá]lica|charpente|металлоконструкц|هيكل فولاذي|钢构|钢结构)/i.test(low)) {
    hits.push("steel_structure");
  }
  return hits.length === 1 ? hits[0] : hits.length > 1 ? hits[0] : "";
}

function detectBuyerRole(text) {
  const low = text.toLowerCase();
  if (/\b(epc|general contractor|main contractor|contratista|empreiteira|генподрядчик)\b|总包/i.test(low)) return "epc";
  if (/\b(subcontractor|installer|plumbing contractor|subcontratista)\b|分包|安装队/i.test(low)) return "subcontractor";
  if (/\b(distributor|dealer|stockist|distribuidor|distributeur|дистрибьютор)\b|经销商|代理商/i.test(low)) return "distributor";
  if (/\b(importer|trading company|wholesaler|importador|importateur|импортер)\b|进口商|批发商/i.test(low)) return "importer";
  if (/\b(municipality|utility|water authority|project owner|developer)\b|业主|水务局/i.test(low)) return "owner";
  if (/\b(procurement|purchasing|buyer|compras|achats|закупк)\b|采购/i.test(low)) return "buyer";
  return "unknown";
}

function extractObservedArtifacts(blockText) {
  const emails = Array.from(new Set((blockText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || []).map((e) => e.toLowerCase())));
  const rawPhones = blockText.match(/(?:\+|00)\d{1,3}[\s\-()]*\d[\d\s\-()]{5,16}\d/g) || [];
  const phones = Array.from(new Set(rawPhones.map((p) => p.trim())));
  const waLinks = Array.from(new Set(blockText.match(/https?:\/\/(?:wa\.me|api\.whatsapp\.com)\/[^\s)>]+/gi) || []));
  const urls = Array.from(new Set(blockText.match(/https?:\/\/[^\s)>]+/gi) || [])).filter((u) => !waLinks.includes(u));
  const specMatches = blockText.match(/\b(?:DN\s*\d+|PN\s*\d+|SDR\s*\d+(?:\.\d+)?|PE\s*100|HDPE|XLPE|SWA|API\s*6\w*|ANSI\s*\d+|Class\s*\d+|ISO\s*\d+|ASTM\s*[A-Z]\d+|\d+(?:\.\d+)?\s*(?:kV|mm2|mm²|mm|inch|in|tons?|mt|meters?|m\b|km|pcs|sets|units))\b/gi) || [];
  const extractedSpecs = Array.from(new Set(specMatches.map((s) => s.trim())));

  // Check if block starts with an explicit author handle/name line like "@ahmed_epc: ..." or "Ahmed Ali · 2h\n..."
  let rawAuthorHint = "";
  let bodyText = blockText;
  const colonPrefix = blockText.match(/^(@?[A-Za-z0-9\u4e00-\u9fff\u0600-\u06ff\u0400-\u04ff._\- ]{2,40})\s*(?:·\s*\d+[smhdw]\s*)?[:：]\s+([\s\S]+)$/);
  if (colonPrefix && !/^(https?|mailto|price|qty|quantity|note|comment|post|re|fw|subject)$/i.test(colonPrefix[1].trim())) {
    rawAuthorHint = colonPrefix[1].trim();
    bodyText = colonPrefix[2].trim();
  } else {
    const lines = blockText.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 2 && lines[0].length <= 48 && (/^@/.test(lines[0]) || /\s[·•|-]\s*\d+\s*[smhdw]/i.test(lines[0]))) {
      rawAuthorHint = lines[0].replace(/\s[·•|-]\s*\d+\s*[smhdw].*$/i, "").trim();
      bodyText = lines.slice(1).join("\n").trim();
    }
  }

  return {
    rawAuthorHint,
    bodyText: bodyText || blockText,
    extractedContacts: { emails, phones, whatsapp_links: waLinks, urls },
    extractedSpecs,
  };
}

function splitRawPasteIntoBlocks(rawText) {
  const normalized = String(rawText || "").replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  // First try explicit separator lines (--- / ===) or blank lines
  let chunks = normalized
    .split(/\n\s*(?:---+|\*\*\*+|===+)\s*\n|\n\s*\n+/)
    .map((c) => c.trim())
    .filter(Boolean);
  // If user pasted multiple single-line comments without blank lines (each starting with @handle: or "Name: " or "1. "), split line-by-line
  if (chunks.length === 1) {
    const lines = normalized.split("\n").map((l) => l.trim()).filter(Boolean);
    const looksLikeLineList =
      lines.length >= 2 &&
      lines.filter((l) => /^(@[\w.-]+|[A-Za-z\u4e00-\u9fff\u0600-\u06ff\u0400-\u04ff][\w\s.-]{1,30})\s*[:：]\s+\S/.test(l) || /^\d+[.)]\s+\S/.test(l)).length >= 2;
    if (looksLikeLineList) {
      chunks = lines.map((l) => l.replace(/^\d+[.)]\s+/, "").trim()).filter(Boolean);
    }
  }
  return chunks;
}

/**
 * V31-05: Deterministic Smart Paste Parser (works 100% offline/without AI).
 * Strictly separates observed vs inferred fields, sets defaultSelected=false, NEVER auto-hides sellers/irony,
 * and NEVER guesses country from language alone!
 */
export async function parseSmartPasteBlocks({ rawText, sourcePlatform = "facebook", defaultSourceUrl = "", maxBlocks = 25 }) {
  const cleanedFull = sanitizePureText(rawText, 30000);
  const rawBlocks = splitRawPasteIntoBlocks(cleanedFull);
  const totalDetected = rawBlocks.length;
  const sliced = rawBlocks.slice(0, maxBlocks);
  const safeDefaultUrl = sanitizeSafeHttpUrl(defaultSourceUrl);

  const sellerRe = /(we supply|we are a? ?(?:direct )?(?:manufacturer|factory|supplier)|factory direct|wholesale supplier|dm us for (?:price|catalog)|whatsapp us for (?:price|catalog)|our factory in china|exporting worldwide|somos fabricantes|venda direta da f[aá]brica|厂家直销|源头工厂|一手货源|专业生产|承接定制)/i;
  const ironyOrNoiseRe = /(\bscam\b|\bfake\b|don'?t buy|do not buy|never buy|bad quality|terrible quality|waste of money|just curious|school project|homework|thesis|estafa|fraude|mentira|骗子|垃圾质量|太假了|just joking|lol jk|not buying)/i;
  const buyerRe = /(looking for|need (?:a )?(?:supplier|quote|quotation|price|manufacturer|distributor|valves|pipes|cables|steel)|rfq|request for quotation|how much|send (?:me )?(?:price|catalog|catalogue|quotation|quote)|dm me|whatsapp me|price please|price\?|interested|pm price|need \d+|cotizaci[oó]n|necesito|precio|cu[aá]nto cuesta|busco proveedor|preciso|or[cç]amento|pre[cç]o|quanto custa|нужен|цена|прайс|куплю|devis|prix|besoin de|السعر|عرض سعر|بكم|مطلوب|求购|询价|报价|怎么卖|发个价格)/i;

  const candidates = [];
  let hasOversizedBlocks = false;
  for (let i = 0; i < sliced.length; i++) {
    const rawBlock = sliced[i];
    const originalCharLength = String(rawBlock || "").length;
    const exceedsLimit = originalCharLength > 2000;
    if (exceedsLimit) hasOversizedBlocks = true;
    const cleanBlock = sanitizePureText(rawBlock, 2000);
    const obs = extractObservedArtifacts(cleanBlock);
    const observedText = neutralizeFormulaInjection(obs.bodyText);
    const lang = detectLanguageDeterministic(observedText);
    const explicitCountry = detectExplicitCountry(observedText);
    const productLine = detectProductLine(observedText);
    const buyerRole = detectBuyerRole(observedText);

    const hasSeller = sellerRe.test(observedText);
    const hasIrony = ironyOrNoiseRe.test(observedText);
    const hasBuyer = buyerRe.test(observedText);
    const hasSpecs = obs.extractedSpecs.length > 0;
    const hasQty = /\b\d+(?:[.,]\d+)?\s*(?:pcs|pieces|sets|tons?|mt|meters?|m\b|km|units|containers?|fcl|箱|吨|米|台|套)\b/i.test(observedText);

    let intentClass = "unclear_needs_manual_review";
    let suggestedTier = "potential_demand";
    const reasons = [];

    if (exceedsLimit) {
      reasons.push(`单条原文超长（原长 ${originalCharLength} 字 > 2000 字上限），已诚实截断前 2000 字供解析预览，导入前请人工核对原帖完整内容`);
    }

    if (hasIrony) {
      intentClass = "suspected_irony_or_noise";
      suggestedTier = "market_event";
      reasons.push("检测到负面评价/质疑/非采购语境关键词（保留展示供人工复核，未自动隐藏）");
    } else if (hasSeller && !hasBuyer) {
      intentClass = "suspected_seller_ad";
      suggestedTier = "market_event";
      reasons.push("检测到卖方推销/工厂招徕表述且无买方求购意图（保留展示并标黄预警，未自动隐藏）");
    } else if (hasBuyer && (hasSpecs || hasQty)) {
      intentClass = "high_specificity_buyer_inquiry";
      suggestedTier = "verified_opportunity";
      reasons.push("包含明确求购/询价意图词，且原文出现具体规格或数量线索");
    } else if (hasBuyer) {
      intentClass = "potential_buyer_inquiry";
      suggestedTier = "potential_demand";
      reasons.push("包含买方询价/求购意图词，但缺少完整规格或数量，导入后需人工复核澄清");
    } else {
      reasons.push("未匹配明确采购意图词，标为待人工判断语境");
    }

    if (explicitCountry.country) {
      reasons.push(`原文显式出现地域/区号线索「${explicitCountry.matchedToken}」→ 建议国家 ${explicitCountry.country}`);
    } else if (lang !== "unknown") {
      reasons.push(`仅识别到语种(${lang})，原文未出现明确国家/城市/区号线索，国家字段保持留空（严禁按语种猜国家）`);
    }

    const directContact =
      obs.extractedContacts.emails[0] ||
      obs.extractedContacts.phones[0] ||
      obs.extractedContacts.whatsapp_links[0] ||
      "";

    const missingInfo = [];
    if (!explicitCountry.country) missingInfo.push("country_en");
    if (!productLine) missingInfo.push("product_line");
    if (buyerRole === "unknown") missingInfo.push("buyer_role");
    if (!directContact) missingInfo.push("contact_channel");
    if (!hasSpecs && !hasQty) missingInfo.push("quantity_or_spec_numbers");
    missingInfo.push("published_at");

    const fingerprint = await computeContentFingerprint(sourcePlatform, observedText);
    const contactNameSafe = neutralizeFormulaInjection(obs.rawAuthorHint.slice(0, 100));
    const firstContact = directContact;

    candidates.push({
      index: i,
      // V31-05 HARD UX CONTRACT: NEVER auto-selected, NEVER auto-hidden!
      defaultSelected: false,
      hidden: false,
      content_fingerprint: fingerprint,
      observed: {
        observed_text: observedText,
        raw_author_hint: contactNameSafe,
        extracted_contacts: obs.extractedContacts,
        extracted_specs: obs.extractedSpecs,
        exceeds_limit: exceedsLimit,
        original_char_length: originalCharLength,
        truncated_to_chars: exceedsLimit ? 2000 : originalCharLength,
      },
      inferred: {
        language: lang,
        country_en: explicitCountry.country,
        country_matched_token: explicitCountry.matchedToken || null,
        product_line: productLine,
        buyer_role: buyerRole,
        intent_classification: intentClass,
        suggested_signal_tier: suggestedTier,
        suggested_contact_channel: neutralizeFormulaInjection(firstContact, { allowPhonePlus: true }).slice(0, 160),
        suggested_source_url: obs.extractedContacts.urls[0] || safeDefaultUrl,
        missing_info: missingInfo,
        explainable_reasons: reasons,
        ai_used: false,
      },
    });
  }

  return {
    totalDetected,
    returnedCount: candidates.length,
    truncated: totalDetected > maxBlocks,
    hasOversizedBlocks,
    maxBlocks,
    candidates,
  };
}

/**
 * V21-P07 / V22-Q07: Normalize & validate structured certification entries without mutating old `verified_certs` string[].
 */
export function normalizeStructuredCertDetails(rawList) {
  if (!Array.isArray(rawList)) return [];
  const out = [];
  for (const item of rawList.slice(0, 30)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const certName = sanitizePureText(item.cert_name || item.name || "", 80);
    if (!certName) continue;
    const certNo = sanitizePureText(item.cert_no || "", 80);
    const issuer = sanitizePureText(item.issuer || "", 120);
    const scopeProducts = Array.isArray(item.scope_products)
      ? item.scope_products.map((s) => sanitizePureText(s, 60).toLowerCase()).filter(Boolean).slice(0, 20)
      : [];
    const validUntil = String(item.valid_until || "").trim().slice(0, 32);
    const reviewStatusRaw = String(item.review_status || "approved").trim().toLowerCase();
    const reviewStatus = ["approved", "pending", "revoked", "expired"].includes(reviewStatusRaw) ? reviewStatusRaw : "pending";
    out.push({
      cert_name: certName,
      cert_no: certNo,
      issuer,
      scope_products: scopeProducts,
      valid_until: validUntil,
      review_status: reviewStatus,
    });
  }
  return out;
}

function isCertValidForDate(validUntilStr, nowIsoStr) {
  const s = String(validUntilStr || "").trim();
  if (!s) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return s >= nowIsoStr.slice(0, 10);
  }
  const ms = Date.parse(s);
  const nowMs = Date.parse(nowIsoStr);
  return Number.isFinite(ms) && Number.isFinite(nowMs) && ms > nowMs;
}

/**
 * V31-05 / V21-P07 / V22-Q07: Fact-grounded multi-language reply draft generator.
 * STRICT RULES:
 * 1. ONLY cites specs/MOQ/certs from an approved, non-expired `direct_supply` row in `product_catalog_approvals`.
 * 2. On V6 schema (`cert_details_json !== undefined`), validates EVERY structured cert for `review_status === 'approved'`,
 *    non-expired `valid_until > now`, AND matching `scope_products`! Expired/mismatched certs are strictly EXCLUDED,
 *    and legacy plain strings without expiry dates are flagged in `pendingReviewCerts` (NEVER cited as definite certified claims!).
 * 3. NEVER leaks internal notes (`support_requests.internal_note`) or unverified metadata.
 */
export function buildFactGroundedMultiLangDraft({
  signal,
  approvedCat,
  langRaw,
  channelStyleRaw,
  rfqGuideUrl,
  optOutBlocked,
  nowIsoOverride = "",
}) {
  const nowIsoStr = nowIsoOverride || new Date().toISOString();
  const langNorm = String(langRaw || signal.language || "en").trim().toLowerCase().slice(0, 2);
  const lang = VALID_DRAFT_LANGS.has(langNorm) ? langNorm : "en";
  const channelStyle = VALID_CHANNEL_STYLES.has(channelStyleRaw) ? channelStyleRaw : "direct_message_intro";

  if (optOutBlocked) {
    return {
      lang,
      channel_style: channelStyle,
      approvedCatalogUsed: false,
      verifiedFactsIncluded: [],
      excludedCerts: [],
      pendingReviewCerts: [],
      factsStale: false,
      factGroundingNotice: "该信号或关联企业处于退订/合规阻断锁定状态，禁止联系。",
      draftText: "[禁止联系 / DO NOT CONTACT] 该客户/信号已标记退订或阻断状态，请立即停止一切主动开发动作。",
    };
  }

  const catValid = Boolean(approvedCat && approvedCat.supply_status === "direct_supply");
  let verifiedCerts = [];
  const excludedCerts = [];
  const pendingReviewCerts = [];
  let verifiedSpecs = [];
  let verifiedMoq = "";
  let factsStale = false;

  if (catValid) {
    // Check optional V6 fact_freshness_json expiry
    if (approvedCat.fact_freshness_json !== undefined) {
      try {
        const ff = JSON.parse(approvedCat.fact_freshness_json || "{}");
        if (ff && typeof ff === "object" && ff.next_review_due_at && !isCertValidForDate(ff.next_review_due_at, nowIsoStr)) {
          factsStale = true;
        }
      } catch {}
    }

    const hasV6CertSchema = approvedCat.cert_details_json !== undefined;
    const targetProduct = String((signal && signal.product_line) || (approvedCat && approvedCat.category_key) || "").trim().toLowerCase();

    if (hasV6CertSchema) {
      let details = [];
      try {
        const parsed = JSON.parse(approvedCat.cert_details_json || "[]");
        if (Array.isArray(parsed)) details = normalizeStructuredCertDetails(parsed);
      } catch {}

      if (details.length > 0) {
        for (const c of details) {
          if (c.review_status !== "approved") {
            excludedCerts.push({ cert_name: c.cert_name, reason: `status_${c.review_status}` });
            continue;
          }
          if (!isCertValidForDate(c.valid_until, nowIsoStr)) {
            excludedCerts.push({ cert_name: c.cert_name, reason: "expired_or_missing_valid_until", valid_until: c.valid_until });
            continue;
          }
          if (c.scope_products.length > 0 && targetProduct && !c.scope_products.includes(targetProduct)) {
            excludedCerts.push({ cert_name: c.cert_name, reason: "product_scope_mismatch", scope_products: c.scope_products });
            continue;
          }
          verifiedCerts.push(c.cert_name);
        }
      } else {
        // V22-Q07: On V6 DB, legacy plain-string verified_certs without structured valid_until are NOT cited as definite certs!
        try {
          const legacy = JSON.parse(approvedCat.verified_certs_json || "[]");
          if (Array.isArray(legacy)) {
            for (const x of legacy) {
              const s = String(x || "").trim();
              if (s) pendingReviewCerts.push(s);
            }
          }
        } catch {}
      }
    } else {
      // V4/V5 backward compatibility when 0006 migration has not yet been applied
      try {
        const c = JSON.parse(approvedCat.verified_certs_json || "[]");
        if (Array.isArray(c)) verifiedCerts = c.map((x) => String(x || "").trim()).filter(Boolean);
      } catch {}
    }

    if (!factsStale) {
      try {
        const sp = JSON.parse(approvedCat.approved_specs_json || "[]");
        if (Array.isArray(sp)) verifiedSpecs = sp.map((x) => String(x || "").trim()).filter(Boolean);
        else if (sp && typeof sp === "object") {
          verifiedSpecs = Object.entries(sp)
            .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "")
            .map(([k, v]) => `${k}: ${String(v).trim()}`);
        }
      } catch {}
      verifiedMoq = String(approvedCat.moq_note || "").trim();
    }
  }

  const verifiedFactsIncluded = [];
  if (verifiedCerts.length) verifiedFactsIncluded.push(`certs:${verifiedCerts.join(",")}`);
  if (verifiedSpecs.length) verifiedFactsIncluded.push(`specs:${verifiedSpecs.slice(0, 3).join("; ")}`);
  if (verifiedMoq) verifiedFactsIncluded.push(`moq:${verifiedMoq}`);

  const prodEn = catValid ? approvedCat.title_en : (signal.product_line || "industrial supplies");
  const prodCn = catValid ? approvedCat.title_cn : (signal.product_line || "工业产品");

  const factLineByLang = (l) => {
    if (!verifiedFactsIncluded.length) {
      return {
        en: "Exact technical specs, certifications, and delivery schedules can be confirmed by our export engineering desk once we review your requirements.",
        es: "Nuestro equipo técnico de exportación confirmará las especificaciones, certificaciones y plazos exactos una vez revisemos sus requisitos.",
        ar: "يمكن لفريق الهندسة والتصدير لدينا تأكيد المواصفات الفنية والشهادات ومواعيد التسليم بدقة بعد مراجعة متطلباتكم.",
        pt: "Nossa equipe técnica de exportação confirmará especificações, certificações e prazos exatos assim que revisarmos seus requisitos.",
        ru: "Наш экспортный инженерный отдел подтвердит точные технические характеристики, сертификаты и сроки после изучения вашего запроса.",
        fr: "Notre équipe technique export confirmera les spécifications, certifications et délais exacts dès réception de votre besoin.",
        zh: "具体技术规格、认证文件与交期安排将由我们的出口技术团队在核对您的需求后正式书面确认。",
      }[l];
    }
    const parts = [];
    if (verifiedCerts.length) parts.push(verifiedCerts.join(", "));
    if (verifiedSpecs.length) parts.push(verifiedSpecs.slice(0, 2).join(" / "));
    if (verifiedMoq) parts.push(`MOQ: ${verifiedMoq}`);
    const joined = parts.join(" | ");
    return {
      en: `Verified catalog reference on file: ${joined}.`,
      es: `Referencia verificada en nuestro catálogo aprobado: ${joined}.`,
      ar: `المرجع المعتمد في كتالوجنا الرسمي: ${joined}.`,
      pt: `Referência verificada em nosso catálogo aprovado: ${joined}.`,
      ru: `Подтвержденные данные из утвержденного каталога: ${joined}.`,
      fr: `Référence vérifiée dans notre catalogue approuvé : ${joined}.`,
      zh: `已核验直供目录参考：${joined}。`,
    }[l];
  };

  const factLine = factLineByLang(lang);
  let draftText = "";

  if (channelStyle === "public_comment_hook") {
    draftText = {
      en: `Hi, we supply export-grade ${prodEn} at FriesGo Global. ${factLine} If you share your target size/standard and destination port via DM, our engineers can prepare a formal quotation.`,
      es: `Hola, en FriesGo Global trabajamos con ${prodEn} para exportación. ${factLine} Si nos comparte por mensaje directo las medidas/norma y puerto de destino, preparamos una cotización formal.`,
      ar: `مرحباً، نعمل في FriesGo Global على توريد ${prodEn} للتصدير. ${factLine} إذا أمكنكم مشاركة المقاسات والميناء عبر رسالة خاصة، يسعدنا إعداد عرض سعر رسمي.`,
      pt: `Olá, na FriesGo Global fornecemos ${prodEn} para exportação. ${factLine} Se puder compartilhar as medidas/norma e o porto de destino por mensagem direta, preparamos uma cotação formal.`,
      ru: `Здравствуйте! FriesGo Global занимается экспортными поставками ${prodEn}. ${factLine} Напишите в личные сообщения требуемые параметры и порт назначения — подготовим официальное КП.`,
      fr: `Bonjour, FriesGo Global accompagne l'export de ${prodEn}. ${factLine} Partagez vos dimensions/normes et le port de destination par message privé pour recevoir un devis officiel.`,
      zh: `您好，FriesGo Global 专注 ${prodCn} 出口供货。${factLine} 方便私信发一下目标规格/标准与目的港吗？我们可请工程师核对后出具正式报价。`,
    }[lang];
  } else if (channelStyle === "followup_72h") {
    draftText = {
      en: `Hello again, just following up briefly on your ${prodEn} requirement. ${factLine} Whenever convenient, please let us know your estimated quantity and destination country/port — or submit via ${rfqGuideUrl} so our export desk can assist.`,
      es: `Hola de nuevo, hacemos un breve seguimiento sobre su requerimiento de ${prodEn}. ${factLine} Cuando le resulte conveniente, indíquenos cantidad estimada y país/puerto de destino, o compártalo en ${rfqGuideUrl}.`,
      ar: `مرحباً مجدداً، نتابع معكم بخصوص طلب ${prodEn}. ${factLine} متى ما كان ذلك مناسباً، يرجى تزويدنا بالكمية التقديرية وبلد/ميناء الوصول أو عبر الرابط: ${rfqGuideUrl}.`,
      pt: `Olá novamente, apenas um breve retorno sobre sua demanda de ${prodEn}. ${factLine} Quando puder, informe a quantidade estimada e o país/porto de destino, ou envie via ${rfqGuideUrl}.`,
      ru: `Здравствуйте еще раз, кратко уточняем актуальность запроса по ${prodEn}. ${factLine} Если удобно, сообщите ориентировочный объем и страну/порт доставки или заполните форму: ${rfqGuideUrl}.`,
      fr: `Bonjour, nous revenons brièvement vers vous concernant votre besoin en ${prodEn}. ${factLine} Dès que possible, indiquez-nous la quantité estimée et le port de destination, ou utilisez : ${rfqGuideUrl}.`,
      zh: `您好，简单跟进一下之前聊到的 ${prodCn} 需求。${factLine} 如项目仍在推进，欢迎告知预估采购量与目的港，或通过此页补充需求：${rfqGuideUrl}。`,
    }[lang];
  } else {
    draftText = {
      en: `Hello, we noticed your discussion regarding ${prodEn}. ${factLine} To prepare an accurate official quotation from FriesGo Global, could you share your target specifications, estimated quantity, and destination country/port (if any specs are still open, our engineers can help confirm)? You may also share details directly via our inquiry form: ${rfqGuideUrl}`,
      es: `Hola, vimos su consulta sobre ${prodEn}. ${factLine} Para preparar una cotización oficial de FriesGo Global, ¿podría compartirnos las especificaciones objetivo, cantidad estimada y país/puerto de destino (si algún dato técnico sigue abierto, nuestros ingenieros ayudan a confirmarlo)? También puede enviar los detalles aquí: ${rfqGuideUrl}`,
      ar: `مرحباً، لاحظنا استفساركم بخصوص ${prodEn}. ${factLine} لإعداد عرض سعر رسمي دقيق من FriesGo Global، هل يمكنكم مشاركة المواصفات المطلوبة والكمية التقديرية وبلد/ميناء التسليم؟ يمكنكم أيضاً إرسال التفاصيل مباشرة عبر نموذج الطلب: ${rfqGuideUrl}`,
      pt: `Olá, vimos sua discussão sobre ${prodEn}. ${factLine} Para prepararmos uma cotação oficial da FriesGo Global, poderia informar as especificações desejadas, quantidade estimada e país/porto de destino (caso algum detalhe técnico ainda esteja aberto, nossa engenharia auxilia na confirmação)? Também pode enviar por este formulário: ${rfqGuideUrl}`,
      ru: `Здравствуйте! Мы увидели ваш запрос по ${prodEn}. ${factLine} Чтобы подготовить официальное коммерческое предложение от FriesGo Global, подскажите, пожалуйста, требуемые спецификации, ориентировочный объем и страну/порт назначения. Также можно отправить детали через форму: ${rfqGuideUrl}`,
      fr: `Bonjour, nous avons remarqué votre demande concernant ${prodEn}. ${factLine} Pour établir un devis officiel FriesGo Global, pourriez-vous nous indiquer les spécifications souhaitées, la quantité estimée et le pays/port de destination ? Vous pouvez aussi utiliser notre formulaire : ${rfqGuideUrl}`,
      zh: `您好，关注到贵方关于「${prodCn}」的采购讨论。我们是 FriesGo Global 官方出口团队，${factLine} 为方便准确报价，如方便可告知预估数量、项目所在国及交付港（部分规格未确定可由工程师协助确认）。您也可以通过此询价页补充信息：${rfqGuideUrl}`,
    }[lang];
  }

  let notice = catValid
    ? "仅引用了当前组织内已审批且未过期的直供目录（direct_supply）事实。"
    : "未匹配到已审批直供目录（direct_supply），已采用严格保守话术，未编造任何认证、库存或交期承诺。";
  if (factsStale) {
    notice = "该品类事实保鲜期已过（fact_freshness 过期），已暂停引用规格与 MOQ，请先复核更新目录。";
  } else if (excludedCerts.length) {
    notice += ` 已自动排除 ${excludedCerts.length} 项过期或超出产品范围的证书。`;
  } else if (pendingReviewCerts.length) {
    notice += ` 检测到 ${pendingReviewCerts.length} 项旧纯文本证书缺乏有效期与适用范围，未作为对外确定认证输出，请补全结构化证书信息。`;
  }

  return {
    lang,
    channel_style: channelStyle,
    approvedCatalogUsed: catValid && !factsStale,
    verifiedFactsIncluded,
    excludedCerts,
    pendingReviewCerts,
    factsStale,
    factGroundingNotice: notice,
    draftText,
  };
}
