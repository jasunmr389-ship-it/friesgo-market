#!/usr/bin/env python3
"""
FriesGo Global V6.5 — Automated Chinese Company Profiler & Public Website Enricher
==================================================================================
Zero-incremental-cost pipeline reusing SERPER_API_KEY, TAVILY_API_KEY & GEMINI_API_KEY:
  1. Pulls active companies lacking V6.5 Chinese profiles (`profile_v`) or flagged for refresh
     from GET /api/internal/companies/profile-queue.
  2. Looks up each company via Serper.dev (fallback Tavily) to find official corporate website
     and real public business description; ignores directories/social aggregators.
  3. Reuses scripts/enrich_contacts.py SSRF-safe crawler & DoH MX verifier on newly found domains.
  4. Batches companies into Gemini to synthesize structured Chinese sales profiles
     (summary_zh, buyer_type_code/zh, industry_zh, products_zh, pitch_angle_zh, scale_hint_zh, is_target_buyer).
  5. Pushes updates back to POST /api/internal/companies/profile-apply (safe dd_json merge).
"""

import argparse
import datetime
import json
import os
import re
import ssl
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

try:
    from scripts.enrich_contacts import crawl_domain_contacts, verify_email_mx
except Exception:
    try:
        from enrich_contacts import crawl_domain_contacts, verify_email_mx
    except Exception:
        crawl_domain_contacts = None
        verify_email_mx = None

USER_AGENT = "FriesGo-Profile-Enricher/6.5 (+https://jasunmr389-ship-it.github.io/friesgo-market/)"

AGGREGATOR_DOMAINS = {
    "linkedin.com", "facebook.com", "fb.com", "instagram.com", "tiktok.com", "youtube.com", "youtu.be",
    "twitter.com", "x.com", "wikipedia.org", "wikidata.org", "bloomberg.com", "reuters.com", "dnb.com",
    "zoominfo.com", "apollo.io", "crunchbase.com", "pitchbook.com", "rocketreach.co", "signalhire.com",
    "opencorporates.com", "kompass.com", "europages.com", "tradeindia.com", "indiamart.com",
    "alibaba.com", "made-in-china.com", "globalsources.com", "yellowpages.com", "devex.com",
    "worldbank.org", "projects.worldbank.org", "tenderdetail.com", "biddetail.com", "tendersinfo.com",
    "globaltenders.com", "dgmarket.com", "importgenius.com", "panjiva.com", "volza.com",
}

NON_INDUSTRIAL_HINT_RE = re.compile(
    r"(?:\bbein\s*media\b|sports\s+broadcast|television\s+network|转播权|超级联赛|football\s+league|"
    r"\bbanobras\b|development\s+bank|central\s+bank|banking\s+group|insurance\s+company|"
    r"\bcfao\s+mobility\b|automobile\s+dealer|car\s+dealership|passenger\s+car)",
    re.I,
)
INDUSTRIAL_RESCUE_RE = re.compile(
    r"\b(?:valve|pipe|hdpe|pe100|flange|pump|slurry|solar|photovoltaic|pv|chiller|hvac|district\s+cooling|"
    r"boiler|xps|switchgear|substation|cable|irrigation|water\s+supply|engineering|construction|contractor|epc)\b|"
    r"阀门|管道|泵|光伏|暖通|供水|灌溉|电缆|工程|总包",
    re.I,
)

BUYER_TYPES = {
    "epc_contractor": "EPC总包商",
    "mep_subcontractor": "机电/管道分包商",
    "utility_owner": "市政/能源业主",
    "distributor_importer": "工程分销商/进口商",
    "industrial_end_user": "工业终端工厂",
    "non_target": "非目标主体",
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
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, (json.loads(raw) if raw.strip() else {})
    except urllib.error.HTTPError as e:
        body_snip = ""
        try:
            body_snip = e.read().decode("utf-8", errors="replace").strip().replace("\n", " ")[:220]
        except Exception:
            pass
        raise RuntimeError(f"HTTP {e.code} {e.reason}" + (f" | {body_snip}" if body_snip else "")) from None


def extract_domain(url):
    u = str(url or "").strip().lower()
    if not u:
        return ""
    if "://" not in u:
        u = "https://" + u
    try:
        host = urllib.parse.urlparse(u).hostname or ""
    except Exception:
        return ""
    host = host.lstrip(".")
    if host.startswith("www."):
        host = host[4:]
    return host


def is_corporate_domain(domain):
    d = str(domain or "").lower().strip()
    if not d or "." not in d:
        return False
    for bad in AGGREGATOR_DOMAINS:
        if d == bad or d.endswith("." + bad):
            return False
    return True


def pick_best_official_site(company_name, results):
    tokens = [t for t in re.split(r"[^a-z0-9]+", str(company_name or "").lower()) if len(t) >= 3 and t not in ("ltd", "llc", "plc", "sarl", "inc", "corp", "company", "engineering", "construction", "group", "international", "global")]
    best_url = ""
    best_score = -1
    for r in results or []:
        u = str(r.get("url") or "").strip()
        dom = extract_domain(u)
        if not is_corporate_domain(dom):
            continue
        score = 1
        dom_root = dom.split(".")[0]
        for tk in tokens[:4]:
            if tk in dom_root:
                score += 4
            elif tk in dom:
                score += 2
        title_low = str(r.get("title") or "").lower()
        if any(w in title_low for w in ("official", "home", "about", "welcome")):
            score += 1
        # Strongly prefer root/short URLs over deep news articles
        path = urllib.parse.urlparse(u).path or "/"
        if path in ("", "/") or len(path) < 18:
            score += 2
        if score > best_score:
            best_score = score
            parsed = urllib.parse.urlparse(u)
            best_url = f"{parsed.scheme or 'https'}://{parsed.netloc}/"
    # Require token match (>=3) OR clean short corporate homepage unless nothing else exists
    return best_url if best_score >= 3 else ""


def search_company_web(company_name, country_en):
    """Lookup real corporate profile & official site via Serper (primary) -> Tavily (fallback)."""
    clean_name = re.sub(r"\s*\((?:LINKEDIN|INSTAGRAM|TIKTOK|FACEBOOK|YOUTUBE|REDDIT|TELEGRAM)\)\s*$", "", str(company_name or ""), flags=re.I).strip()
    if not clean_name:
        return [], ""

    q = f'"{clean_name}" {country_en or ""} company'.strip()
    results = []

    serper_key = os.environ.get("SERPER_API_KEY", "").strip()
    if serper_key:
        try:
            _, data = http_json(
                "https://google.serper.dev/search",
                method="POST",
                headers={"X-API-KEY": serper_key},
                payload={"q": q, "num": 5},
                timeout=15,
            )
            kg = (data or {}).get("knowledgeGraph") or {}
            if kg.get("website") or kg.get("description"):
                results.append({
                    "title": str(kg.get("title") or clean_name),
                    "url": str(kg.get("website") or ""),
                    "snippet": f"[{kg.get('type') or 'Entity'}] {kg.get('description') or ''}".strip(),
                })
            for org in (data or {}).get("organic") or []:
                if isinstance(org, dict) and org.get("link"):
                    results.append({
                        "title": str(org.get("title") or ""),
                        "url": str(org.get("link") or ""),
                        "snippet": str(org.get("snippet") or ""),
                    })
        except Exception as e:
            print(f"[INFO] Serper search skipped for '{clean_name[:36]}': {e}")

    tavily_key = os.environ.get("TAVILY_API_KEY", "").strip()
    if not results and tavily_key:
        try:
            _, tv = http_json(
                "https://api.tavily.com/search",
                method="POST",
                payload={"api_key": tavily_key, "query": q, "max_results": 5, "search_depth": "basic"},
                timeout=18,
            )
            for res in (tv or {}).get("results") or []:
                if isinstance(res, dict) and res.get("url"):
                    results.append({
                        "title": str(res.get("title") or ""),
                        "url": str(res.get("url") or ""),
                        "snippet": str(res.get("content") or "")[:320],
                    })
        except Exception as e:
            print(f"[INFO] Tavily search skipped for '{clean_name[:36]}': {e}")

    official = pick_best_official_site(clean_name, results)
    return results[:5], official


def fallback_profile_item(item, search_results, official_site):
    """Deterministic fallback profiler when Gemini is unavailable or rate-limited."""
    name = str(item.get("canonical_name") or "").strip()
    country = str(item.get("country_en") or "海外").strip()
    note = str(item.get("note") or "").strip()
    combined = f"{name} {note} " + " ".join([f"{r.get('title','')} {r.get('snippet','')}" for r in (search_results or [])])

    is_non_target = bool(NON_INDUSTRIAL_HINT_RE.search(combined) and not INDUSTRIAL_RESCUE_RE.search(combined))
    role_raw = str(item.get("buyer_type") or "").strip()

    if is_non_target:
        b_code, b_zh = "non_target", BUYER_TYPES["non_target"]
    elif "分包" in role_raw or "mep" in combined.lower() or "hvac" in combined.lower():
        b_code, b_zh = "mep_subcontractor", BUYER_TYPES["mep_subcontractor"]
    elif "业主" in role_raw or "owner" in role_raw or "ministry" in combined.lower() or "utility" in combined.lower():
        b_code, b_zh = "utility_owner", BUYER_TYPES["utility_owner"]
    elif "distributor" in combined.lower() or "importer" in combined.lower() or "trading" in combined.lower():
        b_code, b_zh = "distributor_importer", BUYER_TYPES["distributor_importer"]
    elif "factory" in combined.lower() or "plant" in combined.lower() or "manufacturing" in combined.lower():
        b_code, b_zh = "industrial_end_user", BUYER_TYPES["industrial_end_user"]
    else:
        b_code, b_zh = "epc_contractor", BUYER_TYPES["epc_contractor"]

    ind_zh = str(item.get("industry_type") or "综合工业工程").strip()
    if ind_zh in ("非洲", "拉美", "中东/北非", "东南亚", "南亚", "中亚", "欧亚", "全球", ""):
        ind_zh = "市政供水与排水工程" if re.search(r"water|pipe|drain|irrigation|供水|排水|滴灌", combined, re.I) else (
            "光伏与电力能源" if re.search(r"solar|pv|power|cable|光伏|电站|电力", combined, re.I) else "综合工业工程"
        )
    prod_zh = str(item.get("product_summary") or "工业阀门 · HDPE管道 · 工业泵").strip()
    summary_zh = f"{name} 位于 {country}，属于{ind_zh}领域的{b_zh}。" + (f" 已关联项目背景：{note[:95]}" if note else "")

    return {
        "summary_zh": summary_zh[:400],
        "buyer_type_code": b_code,
        "buyer_type_zh": b_zh,
        "industry_zh": ind_zh[:60],
        "products_zh": prod_zh[:160],
        "fit_reason_zh": f"业务涉及{ind_zh}，存在工业阀门/管网或配套机电采购需求。" if not is_non_target else "",
        "pitch_angle_zh": "可结合其近期工程项目切入，提供工厂直供规格书与 FOB/CIF 报价方案。" if not is_non_target else "",
        "scale_hint_zh": "商机总库中标企业" if "中标" in note else "公海核实买家",
        "city": str(item.get("city") or "").strip(),
        "official_website": official_site or str(item.get("website") or ""),
        "is_target_buyer": not is_non_target,
        "reject_reason_zh": "非工业/基建采购主体（如金融、媒体或乘用车销售）" if is_non_target else "",
    }


def synthesize_profiles_gemini(batch_payload):
    """Use Gemini to generate high-density Chinese business intelligence profiles in batches of 5."""
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key or not batch_payload:
        return {}

    prompt = (
        "You are an industrial B2B intelligence analyst for FriesGo Global (China factory-direct supplier of Industrial Valves, PE/HDPE Pipes & Fittings, Slurry/Water Pumps, District Cooling/HVAC valves, Solar/Power Cables & XPS insulation).\n"
        "Analyze each company with its country, project note, and real web search snippets. Return ONLY a raw JSON array matching each `idx`:\n"
        "{\n"
        '  "idx": int,\n'
        '  "summary_zh": "70-150字通顺详实的中文企业简介（说明总部/所在地、真实主营业务、核心工程/商业背景，不要照抄模板，必须信息明确）",\n'
        '  "buyer_type_code": "epc_contractor" | "mep_subcontractor" | "utility_owner" | "distributor_importer" | "industrial_end_user" | "non_target",\n'
        '  "buyer_type_zh": "EPC总包商" | "机电/管道分包商" | "市政/能源业主" | "工程分销商/进口商" | "工业终端工厂" | "非目标主体",\n'
        '  "industry_zh": "精确中文细分行业（如：市政供水与排水工程 / 光伏与电力能源 / 暖通与区域供冷 / 农业灌溉与水利 / 矿山与工业流体 / 市政交通基建）",\n'
        '  "products_zh": "最匹配的中文主推产品（用 · 分隔，最多4项，如：工业阀门 · HDPE管道 · 供水泵）",\n'
        '  "fit_reason_zh": "1句中文说明为什么适合我司工业产品切入",\n'
        '  "pitch_angle_zh": "1句具体可落地的中文跟进话术切入点（尽量结合其近期中标或工程项目）",\n'
        '  "scale_hint_zh": "简短规模/资质标签（如：世行中标总包 / 当地大型工程商 / 上市能源企业 / 区域分销商）",\n'
        '  "city": "城市名（若搜索结果/备注能确认则填英文城市名，不确定留空字符串）",\n'
        '  "official_website": "仅从输入 searchResults 中挑选真实企业官网URL，严禁编造；找不到则留空字符串",\n'
        '  "is_target_buyer": true 或 false（仅当确定为纯体育转播/媒体、开发银行/金融机构、乘用车销售、纯IT软件咨询等与工业/基建/水务/能源采购无关的主体时标 false）,\n'
        '  "reject_reason_zh": "若 is_target_buyer=false，写出中文剔除原因，否则留空"\n'
        "}\n"
        f"Input:\n{json.dumps(batch_payload, ensure_ascii=False)}"
    )

    endpoints = [
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent",
    ]

    for ep in endpoints:
        try:
            _, data = http_json(
                ep,
                method="POST",
                headers={"x-goog-api-key": api_key},
                payload={
                    "contents": [{"parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.1, "maxOutputTokens": 4096, "responseMimeType": "application/json"},
                },
                timeout=45,
            )
            txt = data["candidates"][0]["content"]["parts"][0]["text"].strip()
            txt = re.sub(r"^```(?:json)?\s*|\s*```$", "", txt, flags=re.S).strip()
            if not txt.startswith("[") and "[" in txt and "]" in txt:
                txt = txt[txt.find("[") : txt.rfind("]") + 1]
            parsed = json.loads(txt)
            if isinstance(parsed, dict):
                parsed = [parsed]
            if isinstance(parsed, list):
                out = {}
                for row in parsed:
                    if isinstance(row, dict) and isinstance(row.get("idx"), int):
                        out[row["idx"]] = row
                if out:
                    return out
        except Exception as e:
            print(f"[INFO] Gemini profiler endpoint failed ({ep.split('/')[-1].split(':')[0]}): {e}")
    return {}


def main():
    parser = argparse.ArgumentParser(description="Enrich CRM pool companies with Chinese profiles & corporate websites.")
    parser.add_argument("--api-base", default=os.environ.get("FRIESGO_API_BASE") or os.environ.get("OPS_API_URL") or "https://friesgo-api.ntigravity-project.workers.dev")
    parser.add_argument("--limit", type=int, default=20)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--no-web-search", action="store_true")
    parser.add_argument("--soft-delete-non-target", action="store_true")
    args = parser.parse_args()

    api_base = args.api_base.rstrip("/")
    ops_token = os.environ.get("OPS_SERVICE_TOKEN", "").strip()
    if not ops_token:
        print("[ERROR] OPS_SERVICE_TOKEN is required.")
        return 1

    _, q_resp = http_json(
        f"{api_base}/api/internal/companies/profile-queue?limit={max(1, min(100, args.limit))}&force={1 if args.force else 0}",
        headers={"X-OPS-Service-Token": ops_token},
        timeout=25,
    )
    items = (q_resp or {}).get("items") or []
    print(f"[INFO] Fetched profile queue: {len(items)} company(ies) to enrich (total_pending={(q_resp or {}).get('total_pending', len(items))})")
    if not items:
        return 0

    enriched_ctx = []
    for idx, it in enumerate(items):
        search_results = []
        official_site = ""
        if not args.no_web_search:
            if idx > 0:
                time.sleep(0.25)
            search_results, official_site = search_company_web(it.get("canonical_name"), it.get("country_en"))
        if not official_site and is_corporate_domain(it.get("website_domain") or extract_domain(it.get("website"))):
            official_site = str(it.get("website") or "")

        discovered_contacts = []
        has_existing_ct = any(
            (ct.get("email") or ct.get("phone_e164")) for ct in (it.get("existing_contacts") or [])
        )
        if official_site and not has_existing_ct and crawl_domain_contacts:
            try:
                cr = crawl_domain_contacts(official_site, timeout=6)
                if cr.get("ok"):
                    em = (cr.get("emails") or [""])[0]
                    wa = (cr.get("whatsapps") or [""])[0]
                    ph = wa or (cr.get("phones") or [""])[0]
                    v_lvl = "guessed"
                    if em and verify_email_mx:
                        mx = verify_email_mx(em, timeout=5)
                        if mx.get("deliverable"):
                            v_lvl = "mx_ok"
                    if em or ph:
                        discovered_contacts.append({
                            "name": "",
                            "role": "官网公开联系",
                            "email": em,
                            "email_verify_level": v_lvl,
                            "phone": ph,
                            "whatsapp_ok": bool(wa),
                        })
            except Exception:
                pass

        enriched_ctx.append({
            "idx": idx,
            "item": it,
            "search_results": search_results,
            "official_site": official_site,
            "contacts": discovered_contacts,
        })

    updates = []
    for start in range(0, len(enriched_ctx), 5):
        chunk = enriched_ctx[start : start + 5]
        batch_input = [
            {
                "idx": c["idx"],
                "name": c["item"].get("canonical_name"),
                "country": c["item"].get("country_en"),
                "existingBuyerType": c["item"].get("buyer_type"),
                "existingIndustry": c["item"].get("industry_type"),
                "existingProducts": c["item"].get("product_summary"),
                "note": str(c["item"].get("note") or "")[:280],
                "knownWebsite": c["official_site"],
                "searchResults": c["search_results"][:4],
            }
            for c in chunk
        ]
        ai_map = synthesize_profiles_gemini(batch_input)
        for c in chunk:
            it = c["item"]
            ai_row = ai_map.get(c["idx"]) or fallback_profile_item(it, c["search_results"], c["official_site"])
            b_code = str(ai_row.get("buyer_type_code") or "epc_contractor").strip()
            if b_code not in BUYER_TYPES:
                b_code = "epc_contractor"
            b_zh = BUYER_TYPES.get(b_code) or str(ai_row.get("buyer_type_zh") or "EPC总包商").strip()
            is_target = ai_row.get("is_target_buyer") is not False and b_code != "non_target"

            web_cand = str(ai_row.get("official_website") or c["official_site"] or "").strip()
            if not is_corporate_domain(extract_domain(web_cand)):
                web_cand = c["official_site"] if is_corporate_domain(extract_domain(c["official_site"])) else ""

            src_urls = [r.get("url") for r in c["search_results"] if r.get("url")][:4]
            updates.append({
                "id": it["id"],
                "industry_type": str(ai_row.get("industry_zh") or it.get("industry_type") or "综合工业工程").strip()[:60],
                "buyer_type": b_zh[:60],
                "product_summary": str(ai_row.get("products_zh") or it.get("product_summary") or "工业阀门 · HDPE管道").strip()[:160],
                "city": str(ai_row.get("city") or it.get("city") or "").strip()[:80],
                "website": web_cand[:260],
                "is_target_buyer": is_target,
                "contacts": c["contacts"],
                "profile": {
                    "profile_v": 1,
                    "summary_zh": str(ai_row.get("summary_zh") or "").strip()[:480],
                    "buyer_type_code": b_code,
                    "buyer_type_zh": b_zh,
                    "industry_zh": str(ai_row.get("industry_zh") or "综合工业工程").strip()[:60],
                    "products_zh": str(ai_row.get("products_zh") or "").strip()[:160],
                    "fit_reason_zh": str(ai_row.get("fit_reason_zh") or "").strip()[:240],
                    "pitch_angle_zh": str(ai_row.get("pitch_angle_zh") or "").strip()[:240],
                    "scale_hint_zh": str(ai_row.get("scale_hint_zh") or "").strip()[:80],
                    "is_target_buyer": is_target,
                    "reject_reason_zh": str(ai_row.get("reject_reason_zh") or "").strip()[:180],
                    "source_urls": src_urls,
                    "enriched_at": now_iso(),
                },
            })

    if args.dry_run:
        print(f"[DRY-RUN] Prepared {len(updates)} enriched company profile(s):")
        for u in updates[:5]:
            print(f"  - {u['id']}: [{u['buyer_type']} | {u['industry_type']}] web={u['website']} target={u['is_target_buyer']} summary={u['profile']['summary_zh'][:80]}")
        return 0

    total_updated = 0
    total_contacts = 0
    total_deleted = 0
    for start in range(0, len(updates), 10):
        part = updates[start : start + 10]
        _, ap_res = http_json(
            f"{api_base}/api/internal/companies/profile-apply",
            method="POST",
            headers={"X-OPS-Service-Token": ops_token},
            payload={"updates": part, "soft_delete_non_target": bool(args.soft_delete_non_target)},
            timeout=30,
        )
        total_updated += int((ap_res or {}).get("updated") or 0)
        total_contacts += int((ap_res or {}).get("contacts_added") or 0)
        total_deleted += int((ap_res or {}).get("soft_deleted") or 0)

    print(
        f"[OK] Profile enrichment applied: updated={total_updated}, "
        f"contacts_added={total_contacts}, soft_deleted_non_target={total_deleted}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
