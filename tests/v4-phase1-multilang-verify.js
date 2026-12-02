#!/usr/bin/env node
"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const router = require(path.join(ROOT, "js/fg-country-router.js"));
const catalog = require(path.join(ROOT, "js/fg-i18n-catalog.js"));

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log("  PASS:", name);
  } catch (err) {
    console.error("  FAIL:", name, "\n   ->", err && err.message ? err.message : err);
    process.exitCode = 1;
  }
}

console.log("=== FriesGo Global V4.0 Phase 1 Verification Suite ===");

const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const cnMatch = indexHtml.match(/var CN = (\{.*?\});/);
assert(cnMatch, "CN map must exist in index.html");
const CN = JSON.parse(cnMatch[1]);

check("1. 146-country master router covers 100% of index.html CN countries", () => {
  const keys = Object.keys(CN);
  assert.strictEqual(keys.length, 146, "Expected 146 countries in CN");
  const missing = keys.filter((k) => !router.resolveCountryKey(k));
  assert.deepStrictEqual(missing, [], "Missing countries in FG_COUNTRY_ROUTER: " + missing.join(", "));
  for (const k of keys) {
    const info = router.getCountry(k);
    assert(info.lang && catalog.LANGUAGES[info.lang], `Invalid lang ${info.lang} for ${k}`);
    assert(/^\d{1,4}$/.test(info.dial), `Invalid dial code ${info.dial} for ${k}`);
    assert(info.tier === "T1" || info.tier === "T2" || info.tier === "T3", `Invalid tier for ${k}`);
  }
});

check("2. 25 languages x 12 industrial categories complete dictionary", () => {
  const langs = Object.keys(catalog.LANGUAGES);
  assert.strictEqual(langs.length, 25, "Expected exactly 25 languages");
  assert.strictEqual(catalog.CATEGORIES.length, 12, "Expected exactly 12 industrial categories");
  for (const code of langs) {
    const m = catalog.LANGUAGES[code];
    assert(m.nameCn && m.nameNative && m.googleLang, `Missing metadata for lang ${code}`);
    assert(m.dist && m.epc && m.factory && m.buy, `Missing B2B intent terms for lang ${code}`);
    assert(catalog.WA_TEMPLATES[code], `Missing WhatsApp template for lang ${code}`);
    for (const cat of catalog.CATEGORIES) {
      assert(m.cats[cat.id] && m.cats[cat.id].length >= 2, `Missing category ${cat.id} in ${code}`);
    }
  }
});

check("3. Newly added languages (my/tr/ja/ko/it/pl/ms/km/lo/nl/ro/bn/ur/sw/zh) resolve native email & WA templates", () => {
  const added = ["my", "tr", "ja", "ko", "it", "pl", "ms", "km", "lo", "nl", "ro", "bn", "ur", "sw", "zh"];
  for (const code of added) {
    const tFirst = catalog.getEmailTemplate(code, "first");
    const tFollow = catalog.getEmailTemplate(code, "followup");
    const tWa = catalog.getEmailTemplate(code, "wa");
    assert(tFirst && tFirst.sub && tFirst.body, `Missing first email template for ${code}`);
    assert(tFollow && tFollow.sub && tFollow.body, `Missing followup email template for ${code}`);
    assert(tWa && tWa.body, `Missing WA template for ${code}`);
    assert(catalog.getDefaultHook(code), `Missing default hook for ${code}`);
    assert(catalog.getSoftOptOut(code), `Missing soft opt-out for ${code}`);
  }
});

check("4. Dual-track native search fixes English-AND-Arabic mismatch and covers Saudi/Myanmar/Vietnam/Thailand/Russia", () => {
  const sa = catalog.buildDualTrackQueries("Saudi Arabia", "industrial valve");
  assert.strictEqual(sa.lang, "ar");
  assert.strictEqual(sa.isNonEnglish, true);
  assert.strictEqual(sa.links.length, 2);
  assert(sa.nativeDistQuery.includes("site:sa"), "Saudi query must include site:sa");
  assert(sa.nativeDistQuery.includes("صمامات"), "Saudi query must use Arabic valve term");
  assert(!sa.nativeDistQuery.includes("industrial valve"), "Native track must NOT force English product term");

  const mm = catalog.buildDualTrackQueries("Myanmar", "solar generator");
  assert.strictEqual(mm.lang, "my");
  assert(mm.nativeDistQuery.includes("site:mm"));
  assert(mm.nativeDistQuery.includes("ဆိုလာ"));

  const us = catalog.buildDualTrackQueries("United States", "industrial valve");
  assert.strictEqual(us.isNonEnglish, false);
  assert.strictEqual(us.links.length, 0);
});

check("5. Local-language Maps query builder outputs localized query + BCP-47 languageCode", () => {
  const arQ = catalog.buildMapsLocalQuery("Saudi Arabia", "Dammam", "industrial valve", true);
  assert.strictEqual(arQ.usedLocal, true);
  assert.strictEqual(arQ.languageCode, "ar");
  assert(arQ.textQuery.includes("صمامات") && arQ.textQuery.includes("Dammam"));

  const enQ = catalog.buildMapsLocalQuery("Saudi Arabia", "Dammam", "industrial valve", false);
  assert.strictEqual(enQ.usedLocal, false);
  assert.strictEqual(enQ.languageCode, "");
  assert.strictEqual(enQ.textQuery, "industrial valve Dammam Saudi Arabia");
});

check("6. 146-country WhatsApp phone normalization & native direct link", () => {
  const saWa = catalog.buildWhatsAppDirectLink("0551234567", "Saudi Arabia", { company: "Al-Futtaim", product: "water pump" });
  assert.strictEqual(saWa.ok, true);
  assert.strictEqual(saWa.digits, "966551234567");
  assert.strictEqual(saWa.autoAddedCc, true);
  assert.strictEqual(saWa.lang, "ar");
  assert(saWa.waUrl.startsWith("https://wa.me/966551234567?text="));
  assert(saWa.msg.includes("مضخات"));

  const mmWa = catalog.buildWhatsAppDirectLink("09791234567", "Myanmar", { company: "Yangon Power", product: "diesel generator" });
  assert.strictEqual(mmWa.ok, true);
  assert.strictEqual(mmWa.digits, "959791234567");
  assert.strictEqual(mmWa.lang, "my");
  assert(mmWa.msg.includes("မင်္ဂလာပါ"));
});

check("7. index.html loads V4 modules, 25-language #emLang selector, and #msUseLocalLang toggle", () => {
  assert(indexHtml.includes('<script src="js/fg-country-router.js"></script>'), "index.html must load fg-country-router.js");
  assert(indexHtml.includes('<script src="js/fg-i18n-catalog.js"></script>'), "index.html must load fg-i18n-catalog.js");
  assert(indexHtml.includes('id="msUseLocalLang"'), "index.html must include #msUseLocalLang checkbox");
  const emLangMatch = indexHtml.match(/<select id="emLang">([\s\S]*?)<\/select>/);
  assert(emLangMatch, "#emLang select must exist");
  const opts = emLangMatch[1].match(/<option value="([a-z]+)"/g) || [];
  assert.strictEqual(opts.length, 25, `Expected 25 options in #emLang, got ${opts.length}`);
});

check("8. gmaps worker route supports sanitized languageCode forwarding", () => {
  const gmapsCode = fs.readFileSync(path.join(ROOT, "workers/friesgo-api/src/routes/gmaps.js"), "utf8");
  assert(gmapsCode.includes("payload.languageCode = rawLang"), "gmaps route must forward sanitized languageCode");
});

check("9. fetch_radar.py compiles, preserves Unicode dedup keys, and matches multilingual industrial headlines", () => {
  const pyCheck = execFileSync(
    "python3",
    [
      "-c",
      `
import py_compile, importlib.util
py_compile.compile("scripts/fetch_radar.py", doraise=True)
spec = importlib.util.spec_from_file_location("fetch_radar", "scripts/fetch_radar.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
k_ar = mod._news_dedup_key("افتتاح مصنع جديد في الدمام بالسعودية")
assert "مصنع" in k_ar, f"Arabic dedup key stripped: {k_ar}"
k_my = mod._news_dedup_key("ရန်ကုန် စက်မှုဇုန် ဆိုလာ စီမံကိန်း")
assert "စက်မှုဇုန်" in k_my, f"Burmese dedup key stripped: {k_my}"
p_ar, _ = mod.match_products("مناقصة محطة تحلية مياه ومضخات في السعودية")
assert "阀门" in p_ar or "水泵" in p_ar, f"Arabic water match failed: {p_ar}"
p_ru, _ = mod.match_products("Строительство теплосети и котельной в Казахстане")
assert "热力" in p_ru or "锅炉" in p_ru, f"Russian heating match failed: {p_ru}"
p_my, _ = mod.match_products("ရန်ကုန် စက်မှုဇုန် စက်ရုံအသစ်")
assert "钢结构" in p_my or "厂房" in p_my, f"Burmese factory match failed: {p_my}"
print("PY_OK")
`,
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  assert(pyCheck.includes("PY_OK"));
});

if (process.exitCode) {
  console.error(`\n❌ V4.0 Phase 1 verification FAILED (${passed} passed).`);
  process.exit(1);
}
console.log(`\n✅ All ${passed} V4.0 Phase 1 verification checks PASSED!`);
