#!/usr/bin/env node
"use strict";
// FriesGo Global V6.7 Growth Intel Verification Suite:
// 1. GI-007: Google Maps zero-cost low-rating distributor filter (<=4.0★ & >=3 reviews), zero reviews SKU upgrade, Terms isolation
// 2. GI-008: Singapore BCA official directory portal, Engineering Forum 1-click Dork button & search-indexed harvester
// 3. GI-006: ScrapeCreators TikTok harvester (budget cap, comment_count>=5 pre-filter, 45s retry, graceful skip without key) + L3 noise filter hardening

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..");

function main() {
  console.log("=== FriesGo Global V6.7 Growth Intel Verification Suite ===");

  // 1. GI-007 & Cache-busting UI checks
  const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const swJs = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const appJs = fs.readFileSync(path.join(ROOT, "js/fg-workbench-app.js"), "utf8");
  const gmapsJs = fs.readFileSync(path.join(ROOT, "workers/friesgo-api/src/routes/gmaps.js"), "utf8");

  assert.ok(indexHtml.includes('id="msLowRatingLabel"') && indexHtml.includes('id="msLowRatingOnly"'), "GI-007: index.html must define low-rating toggle controls");
  assert.ok(indexHtml.includes("≤4.0★") && indexHtml.includes("≥3评"), "GI-007: index.html must use <=4.0★ & >=3 reviews threshold");
  assert.ok(indexHtml.includes('src="js/fg-channels.js?v=7.0.0"') && indexHtml.includes('src="js/fg-workbench-app.js?v=7.0.0"'), "index.html must cache-bust fg-channels.js and fg-workbench-app.js to v7.0.0");
  assert.ok(indexHtml.includes(".ws-group-label,.ws-nav,.sb-sub-wrap{display:none!important}"), "V6.8+: tablet/mobile <=960px must hide .ws-group-label cleanly");
  assert.ok(indexHtml.includes("lf-tile-grid") && indexHtml.includes("ms-seg-tabs"), "V6.8+: index.html must include modern lead-finder grid and map segmented tabs");
  assert.ok(indexHtml.includes('id="btnTopOpenIntelWarehouse"') && indexHtml.includes("全球线索库") && indexHtml.includes("代理与合作"), "V6.9: index.html must expose independent sidebar items 全球线索库 and 代理与合作");
  assert.ok(indexHtml.includes('id="btnResetMapScrape"') && indexHtml.includes('id="btnCloudPoolReset"') && indexHtml.includes('id="btnCrmSearchReset"'), "V6.9: index.html must expose explicit Chinese search/reset closures");

  assert.ok(swJs.includes("friesgo-shell-v7.0.0"), "sw.js must bump CACHE_NAME to friesgo-shell-v7.0.0");
  assert.ok(swJs.includes("./js/fg-channels.js?v=7.0.0") && swJs.includes("./js/fg-workbench-app.js?v=7.0.0"), "sw.js must precache versioned V7.0 JS assets");

  assert.ok(!appJs.includes("places.reviews") && !gmapsJs.includes("places.reviews"), "GI-007 cost guard: must NOT request places.reviews SKU");
  assert.ok(appJs.includes("ratingNum <= 4.0 && ratingCnt >= 3"), "GI-007: fg-workbench-app.js must filter ratingNum <= 4.0 && ratingCnt >= 3");
  assert.ok(appJs.includes("💬 直达差评区"), "GI-007: fg-workbench-app.js must surface review jump CTA");
  assert.ok(appJs.includes("if(btnPush) btnPush.hidden = (!companyLeadsCount || isGmapsResults);") && appJs.includes("if(btnExp) btnExp.hidden = (!companyLeadsCount || isGmapsResults);"), "GI-007: Google Maps Terms isolation must remain intact");
  console.log("  PASS V6.7-1: GI-007 Google Maps zero-cost low-rating filter, compliance isolation & cache-busting verified");

  // 2. GI-008 Singapore BCA portal & Engineering Forum 1-click Dork
  const chCtx = { window: {} };
  vm.createContext(chCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "js/fg-channels.js"), "utf8"), chCtx);
  const ch = chCtx.window.FG_CHANNELS;
  assert.ok(ch && ch.PORTALS && ch.PORTALS.bcaSg && ch.PORTALS.bcaSg.url === "https://www.bca.gov.sg/eBACS/BCA_DIRECTORY", "GI-008: PORTALS.bcaSg must point to Singapore BCA directory");
  const sgProf = ch.getCountryChannel("Singapore");
  assert.ok(sgProf && Array.isArray(sgProf.portals) && sgProf.portals.some((p) => p.url.includes("bca.gov.sg")), "GI-008: Singapore channel profile must expose BCA portal");

  assert.ok(appJs.includes("🔧 硬核工程论坛找替代件/求购帖"), "GI-008: buildLeadUrls must expose engineering forum search CTA");
  assert.ok(appJs.includes("site:eng-tips.com OR site:control.com OR site:practicalmachinist.com"), "GI-008: buildLeadUrls must target Eng-Tips/Control.com/PracticalMachinist");
  console.log("  PASS V6.7-2: GI-008 Singapore BCA official contractor portal & engineering forum Dork verified");

  // 3. GI-008 + GI-006 + Noise Hardening Python Harvester checks + Workflow wiring
  const workflowYml = fs.readFileSync(path.join(ROOT, ".github/workflows/social-auto-harvest.yml"), "utf8");
  assert.ok(workflowYml.includes("SCRAPECREATORS_API_KEY: ${{ secrets.SCRAPECREATORS_API_KEY }}"), "GI-006: social-auto-harvest.yml must pass SCRAPECREATORS_API_KEY secret");

  const pyScript = `
import os, sys, json
sys.path.insert(0, ${JSON.stringify(path.join(ROOT, "scripts"))})
import harvest_social as hs

# A. Graceful skip when SCRAPECREATORS_API_KEY is missing
old_sc = os.environ.pop("SCRAPECREATORS_API_KEY", None)
assert hs.harvest_tiktok_scrapecreators() == [], "Expected [] when SCRAPECREATORS_API_KEY missing"

# B. Hardened L3 noise filters reject competitor self-promo & unrelated tuition spam, while keeping real buyer leads
noise_samples = [
    ("We are smart valve positioner manufacturer in China", "torleo.valve.positioner", "tiktok"),
    ("Which valve size, end connection and actuation do you need? Send your requirements to sale@zgvalveindustry.com.", "@ZGVALVE", "youtube"),
    ("online Quran tuition is available", "jamiabilalmasjid", "tiktok"),
]
for txt, author, plat in noise_samples:
    res = hs.rule_score_comment({
        "platform": plat,
        "commentText": txt,
        "authorName": author,
        "authorHandle": author,
        "postTitle": "Industrial Valve",
        "publishedAt": "",
    }, max_age_days=0)
    assert res and res["intentGrade"] == "C", f"Expected Grade C for noise {txt!r}, got {res}"

buyer_samples = [
    ("tư vấn làm đại lý", "tam.nguyen37923", "tiktok", "A"),
    ("Contact details please", "panag1972", "tiktok", "A"),
    ("How much is the pressure to be opened and closed?", "eng.abbas42", "tiktok", "A"),
]
for txt, author, plat, exp_grade in buyer_samples:
    res = hs.rule_score_comment({
        "platform": plat,
        "commentText": txt,
        "authorName": author,
        "authorHandle": author,
        "postTitle": "Valves factory",
        "publishedAt": "",
    }, max_age_days=0)
    assert res and res["intentGrade"] == exp_grade, f"Expected {exp_grade} for buyer {txt!r}, got {res}"

# C. Mocked EngForum harvester
orig_http_json = hs.http_json
orig_http_text = hs.http_text
old_serper = os.environ.get("SERPER_API_KEY")
os.environ["SERPER_API_KEY"] = "test-serper"
os.environ["SCRAPECREATORS_API_KEY"] = "test-sc"
os.environ["SCRAPECREATORS_MAX_REQ"] = "2"

called_urls = []
def mock_http_json(url, method="GET", headers=None, payload=None, timeout=25):
    called_urls.append(url)
    if "serper.dev" in url:
        return 200, {"organic": [
            {"title": "Need alternative for DN150 gate valve actuator", "snippet": "Looking for reliable supplier with 4-week lead time.", "link": "https://www.eng-tips.com/viewthread.cfm?qid=999"},
            {"title": "Valve factory China", "snippet": "We are valve factory OEM supplier.", "link": "https://control.com/forums/threads/111/"},
            {"title": "Noise site", "snippet": "valve blog", "link": "https://example.com/valve"},
        ]}
    if "/v1/tiktok/search/top" in url:
        return 200, {"items": [
            {"aweme_id": "v_low", "desc": "low comments", "author": {"unique_id": "a1"}, "statistics": {"comment_count": 2}},
            {"aweme_id": "v_high_1", "desc": "Industrial gate valve factory", "author": {"unique_id": "valves1"}, "statistics": {"comment_count": 25}},
            {"aweme_id": "v_high_2", "desc": "Water pump factory", "author": {"unique_id": "pumps2"}, "statistics": {"comment_count": 15}},
        ]}
    if "/v1/tiktok/video/comments" in url:
        return 200, {"comments": [
            {"cid": "c1", "text": "tư vấn làm đại lý", "user": {"unique_id": "vn_buyer"}, "reply_comment_total": 0},
            {"cid": "c2", "text": "We are smart valve positioner manufacturer in China", "user": {"unique_id": "peer1"}, "reply_comment_total": 0},
            {"cid": "c3", "text": "online Quran tuition is available", "user": {"unique_id": "spam1"}, "reply_comment_total": 0},
        ]}
    return 200, {}

def mock_http_text(url, timeout=12):
    return "<rss><channel></channel></rss>"

try:
    hs.http_json = mock_http_json
    hs.http_text = mock_http_text

    ef_rows = hs.harvest_engineering_forum_rfq(max_items=10, max_age_days=14)
    assert len(ef_rows) == 1 and ef_rows[0]["platform"] == "reddit" and ef_rows[0]["sourceMode"] == "eng_forum_rfq"
    ef_scored = hs.rule_score_comment(ef_rows[0])
    assert ef_scored and ef_scored["intentGrade"] in ("A", "B")

    called_urls.clear()
    sc_rows = hs.harvest_tiktok_scrapecreators(max_items=20, max_age_days=7)
    # Budget cap = 2 (1 search + 1 top video comments), skipped v_low (cc<5) and stopped at v_high_2
    assert len(called_urls) == 2, f"Expected 2 SC requests under cap=2, got {len(called_urls)}"
    assert "v_high_1" in called_urls[1] and "v_low" not in called_urls[1], f"Unexpected video pick: {called_urls}"
    assert len(sc_rows) == 1 and sc_rows[0]["authorHandle"] == "vn_buyer" and sc_rows[0]["sourceMode"] == "scrapecreators_tiktok"
finally:
    hs.http_json = orig_http_json
    hs.http_text = orig_http_text
    if old_serper is None: os.environ.pop("SERPER_API_KEY", None)
    else: os.environ["SERPER_API_KEY"] = old_serper
    os.environ.pop("SCRAPECREATORS_API_KEY", None)
    os.environ.pop("SCRAPECREATORS_MAX_REQ", None)
    if old_sc is not None: os.environ["SCRAPECREATORS_API_KEY"] = old_sc

print("PY_V67_OK")
`;

  const pyOut = execFileSync("python3", ["-c", pyScript], { encoding: "utf8" });
  assert.ok(pyOut.includes("PY_V67_OK"), "Python V6.7 verification script must pass");
  console.log("  PASS V6.7-3: GI-006 ScrapeCreators budget cap/pre-filter, GI-008 EngForum harvester & L3 noise hardening verified");
  console.log("\n✅ ALL V6.7 GROWTH INTEL GATES PASSED!");
}

main();
