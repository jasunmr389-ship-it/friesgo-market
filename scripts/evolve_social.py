#!/usr/bin/env python3
"""
FriesGo Global V5.0 — Weekly Autonomous Self-Evolution Engine & CEO Audit Brief
================================================================================
Runs zero-server-cost on GitHub Actions every Sunday 13:00 UTC (21:00 Beijing Time), or manually via workflow_dispatch:
  1. Loads full weekly telemetry from GET /api/internal/social-evolution/context?include_weekly=1.
  2. Promotes winning AI-mutant arms (probation -> active) & retires chronic 0-yield / high-noise arms (never retires pinned arms!).
  3. Pauses stale auto_discovered watchlists (>14 days with 0 new leads; never pauses human-added watchlists!).
  4. Uses Gemini (with deterministic Valve/PE-pipe backup) to:
       - Mutate up to 5 new multilingual Valve & PE/HDPE Pipe commercial queries / TikTok hashtags / FB Ad queries from real buyer wording.
       - Synthesize new ReDoS-safe negative noise patterns from human-rejected noise leads.
  5. Applies mutations atomically via POST /api/internal/social-evolution/apply-cycle (enforcing valve_pipe >= 75% anchor).
  6. Delivers a 1-screen Weekly CEO Evolution Audit Report directly to Personal WeChat via PushPlus!
"""

import argparse
import datetime
import html
import json
import os
import re
import ssl
import urllib.error
import urllib.parse
import urllib.request

USER_AGENT = "FriesGoGlobal-EvolutionEngine/5.0 (+https://jasunmr389-ship-it.github.io/friesgo-market/)"

# Protected industrial terms that AI negative-rule synthesis must NEVER block
PROTECTED_INDUSTRIAL_TERMS = {
    "hdpe", "pe100", "pe80", "pe pipe", "valve", "gate valve", "butterfly valve", "ball valve",
    "check valve", "flange", "pipe", "fitting", "butt fusion", "electrofusion", "sdr11", "sdr17",
    "pn16", "pn10", "dn100", "dn200", "pump", "generator", "صمام", "مواسير", "انابيب", "pipa", "ống", "ท่อ", "трубы", "пнд",
}

# Deterministic high-value Valve & PE/HDPE Pipe exploration pool when Gemini is offline or no recent leads exist yet
BACKUP_VALVE_PE_MUTANTS = [
    {"platform": "youtube", "armType": "keyword", "queryText": "PE100 SDR11 pipe price", "lang": "en", "countryHint": "Saudi Arabia", "productCategory": "valve_pipe"},
    {"platform": "youtube", "armType": "keyword", "queryText": "electrofusion fittings HDPE", "lang": "en", "countryHint": "United Arab Emirates", "productCategory": "valve_pipe"},
    {"platform": "youtube", "armType": "keyword", "queryText": "سعر متر انابيب HDPE", "lang": "ar", "countryHint": "Iraq", "productCategory": "valve_pipe"},
    {"platform": "youtube", "armType": "keyword", "queryText": "sambungan pipa HDPE", "lang": "id", "countryHint": "Indonesia", "productCategory": "valve_pipe"},
    {"platform": "youtube", "armType": "keyword", "queryText": "phụ kiện ống HDPE hàn nhiệt", "lang": "vi", "countryHint": "Vietnam", "productCategory": "valve_pipe"},
    {"platform": "youtube", "armType": "keyword", "queryText": "задвижка Ду150 цена", "lang": "ru", "countryHint": "Kazakhstan", "productCategory": "valve_pipe"},
    {"platform": "tiktok", "armType": "hashtag", "queryText": "pe100pipe,hdpefittings", "lang": "en", "countryHint": "Saudi Arabia", "productCategory": "valve_pipe"},
    {"platform": "tiktok", "armType": "hashtag", "queryText": "valvefactory,checkvalve", "lang": "en", "countryHint": "Nigeria", "productCategory": "valve_pipe"},
    {"platform": "facebook_ads", "armType": "ad_keyword", "queryText": "butterfly valve industrial", "lang": "en", "countryHint": "Saudi Arabia", "productCategory": "valve_pipe"},
    {"platform": "facebook_ads", "armType": "ad_keyword", "queryText": "PE100 HDPE pipe", "lang": "en", "countryHint": "Nigeria", "productCategory": "valve_pipe"},
]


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


def parse_iso_dt(ts_str):
    s = str(ts_str or "").strip()
    if not s:
        return None
    try:
        if s.endswith("Z"):
            s = s[:-1] + "+00:00"
        dt = datetime.datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return dt.astimezone(datetime.timezone.utc)
    except Exception:
        return None


def is_safe_neg_pattern(pat):
    s = str(pat or "").strip()
    if len(s) < 2 or len(s) > 80:
        return False
    low = s.lower()
    if low in PROTECTED_INDUSTRIAL_TERMS:
        return False
    if any(term == low or (len(term) >= 4 and term in low and len(low) <= len(term) + 3) for term in PROTECTED_INDUSTRIAL_TERMS):
        return False
    if re.search(r"(\+|\*|\{)\s*(\+|\*|\{)", s):
        return False
    if re.search(r"\([^)]*(\+|\*)[^)]*\)\s*(\+|\*|\{)", s):
        return False
    return True


def evaluate_arms(all_arms, primary_category="valve_pipe"):
    """Determine which probation arms to promote and which chronic dead/noisy arms to retire."""
    promote_ids = []
    retire_ids = []

    active_pri_cnt = sum(
        1
        for a in (all_arms or [])
        if a.get("product_category") == primary_category and a.get("status") in ("active", "pinned")
    )

    for a in all_arms or []:
        aid = str(a.get("arm_id") or "")
        status = str(a.get("status") or "active")
        valid = int(a.get("valid_leads") or 0)
        claimed = int(a.get("claimed_leads") or 0)
        ab = int(a.get("ab_leads") or 0)
        noise = int(a.get("noise_leads") or 0)
        streak = int(a.get("zero_yield_streak") or 0)
        is_pri = a.get("product_category") == primary_category

        if status == "probation" and (valid >= 1 or claimed >= 1 or ab >= 2):
            promote_ids.append(aid)
            if is_pri:
                active_pri_cnt += 1
            continue

        # Never auto-retire pinned or already-retired arms
        if status in ("pinned", "retired"):
            continue

        total_fb = noise + valid + claimed + ab
        high_noise = noise >= 3 and total_fb >= 4 and (noise / float(total_fb)) >= 0.75
        chronic_dead = streak >= 8 and valid == 0 and claimed == 0

        if high_noise or chronic_dead:
            # Keep a healthy floor of at least 12 active primary valve_pipe arms
            if is_pri and active_pri_cnt <= 12:
                continue
            retire_ids.append(aid)
            if is_pri:
                active_pri_cnt -= 1

    return promote_ids, retire_ids


def evaluate_watchlists(watchlists, stale_days=14):
    """Auto-cooldown auto_discovered watchlists that yielded 0 leads across stale_days (NEVER pauses human watchlists)."""
    now = datetime.datetime.now(datetime.timezone.utc)
    pause_ids = []
    for w in watchlists or []:
        if str(w.get("created_by") or "") != "auto_discovered":
            continue
        if str(w.get("status") or "") != "active":
            continue
        created_dt = parse_iso_dt(w.get("created_at"))
        last_dt = parse_iso_dt(w.get("last_harvested_at")) or created_dt
        if not created_dt:
            continue
        age_days = (now - created_dt).total_seconds() / 86400.0
        leads_found = int(w.get("total_leads_found") or 0)
        # Newly auto-added starts with total_leads_found=1; if 14+ days pass and it never grew beyond initial discovery, cool it down
        if age_days >= stale_days and leads_found <= 1 and last_dt and ((now - last_dt).total_seconds() / 86400.0) <= 30:
            pause_ids.append(str(w.get("id") or ""))
    return [x for x in pause_ids if x]


def synthesize_mutations_with_gemini(recent_good_leads, negative_leads, existing_arms, existing_rules, allow_network=True):
    """Use Gemini (with deterministic backup) to mutate 5 fresh Valve/PE-pipe seeds and distill new noise block rules."""
    existing_arm_keys = {
        (str(a.get("platform") or "").lower(), str(a.get("query_text") or "").strip().lower())
        for a in (existing_arms or [])
    }
    existing_rule_pats = {str(r.get("pattern") or "").strip().lower() for r in (existing_rules or [])}

    mutated = []
    new_rules = []

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if allow_network and api_key:
        good_samples = [
            {
                "lang": x.get("lang"),
                "country": x.get("country_en"),
                "title": str(x.get("post_title") or "")[:90],
                "comment": str(x.get("comment_text") or "")[:160],
            }
            for x in (recent_good_leads or [])[:12]
        ]
        bad_samples = [
            {
                "status": x.get("feedback_status"),
                "title": str(x.get("post_title") or "")[:90],
                "comment": str(x.get("comment_text") or "")[:160],
            }
            for x in (negative_leads or [])[:12]
        ]
        prompt = (
            "You are the V5.0 Self-Evolution Growth Engine for FriesGo Global (China factory-direct supplier prioritizing Industrial Valves — gate/butterfly/ball/check — and PE/HDPE/PE100 Pipes, Fittings & Butt/Electrofusion Welding Machines).\n"
            "Return ONLY a raw JSON object with two arrays:\n"
            '{\n'
            '  "mutatedArms": [\n'
            '    {"platform": "youtube"|"tiktok"|"facebook_ads", "armType": "keyword"|"hashtag"|"ad_keyword", '
            '"queryText": "2-3 word commercial buyer query or comma-separated 2 hashtags without #", '
            '"lang": "en"|"ar"|"vi"|"id"|"th"|"ru"|"es"|"pt"|"tr", "countryHint": "Saudi Arabia|Vietnam|Indonesia|Mexico|Iraq|Kazakhstan|Nigeria|Egypt|Thailand|Brazil", '
            '"productCategory": "valve_pipe"}\n'
            '  ],\n'
            '  "newNegativeRules": [\n'
            '    {"scope": "both"|"video_title"|"comment", "pattern": "exact short non-industrial noise phrase (2-40 chars, NO regex quantifiers)", "reason": "concise Chinese reason"}\n'
            '  ]\n'
            '}\n'
            "Strict Rules:\n"
            "- Generate up to 5 NEW mutatedArms (100% valve_pipe: HDPE/PE100 pipe, butt fusion, electrofusion, gate/butterfly/ball/check valve) using natural buyer phrasing inspired by goodSamples. Avoid duplicates.\n"
            "- Generate 0-3 newNegativeRules ONLY if badSamples show clear recurring non-industrial noise (e.g. home appliances, car engines, toys, spam). Never block industrial terms like hdpe, valve, pipe, flange.\n"
            f"goodSamples: {json.dumps(good_samples, ensure_ascii=False)}\n"
            f"badSamples: {json.dumps(bad_samples, ensure_ascii=False)}\n"
            "Output ONLY raw JSON."
        )
        endpoints = [
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent",
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent",
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent",
        ]
        for ep in endpoints:
            try:
                _, data = http_json(
                    ep,
                    method="POST",
                    headers={"x-goog-api-key": api_key},
                    payload={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.35}},
                    timeout=35,
                )
                txt = data["candidates"][0]["content"]["parts"][0]["text"].strip()
                txt = re.sub(r"^```(?:json)?\s*|\s*```$", "", txt, flags=re.S).strip()
                parsed = json.loads(txt)
                if isinstance(parsed, dict):
                    for m in parsed.get("mutatedArms") or []:
                        if not isinstance(m, dict):
                            continue
                        plat = str(m.get("platform") or "youtube").lower()
                        q = str(m.get("queryText") or "").strip()[:100]
                        if plat in ("youtube", "tiktok", "facebook_ads") and len(q) >= 3 and (plat, q.lower()) not in existing_arm_keys:
                            existing_arm_keys.add((plat, q.lower()))
                            mutated.append({
                                "platform": plat,
                                "armType": str(m.get("armType") or ("ad_keyword" if plat == "facebook_ads" else "keyword")).lower(),
                                "queryText": q,
                                "lang": str(m.get("lang") or "en").lower()[:2],
                                "countryHint": str(m.get("countryHint") or "Saudi Arabia")[:60],
                                "productCategory": "valve_pipe",
                            })
                    for nr in parsed.get("newNegativeRules") or []:
                        if not isinstance(nr, dict):
                            continue
                        pat = str(nr.get("pattern") or "").strip()
                        if is_safe_neg_pattern(pat) and pat.lower() not in existing_rule_pats:
                            existing_rule_pats.add(pat.lower())
                            new_rules.append({
                                "scope": str(nr.get("scope") or "both").lower(),
                                "pattern": pat,
                                "reason": str(nr.get("reason") or "AI周度噪声复盘自动拦截")[:180],
                            })
                    break
            except Exception as e:
                print(f"[WARN] Gemini weekly evolution fallback on {ep}: {e}")

    # Deterministic Valve/PE-pipe backup mutants if Gemini was skipped/unavailable or returned < 3 new mutants
    if len(mutated) < 3:
        for bm in BACKUP_VALVE_PE_MUTANTS:
            if len(mutated) >= 5:
                break
            k = (bm["platform"], bm["queryText"].lower())
            if k not in existing_arm_keys:
                existing_arm_keys.add(k)
                mutated.append(dict(bm))

    # Deterministic fallback noise extraction if human rejected obvious appliance/spam phrases without Gemini
    if not new_rules and negative_leads:
        common_noise_probes = [
            ("aquarium", "观赏鱼缸软管/小阀门非工业"),
            ("garden hose", "花园浇花软管零售噪声"),
            ("bicycle", "自行车气门嘴非工业阀门"),
            ("crypto", "加密币引流垃圾评论"),
        ]
        joined_neg = " ".join(
            f"{str(x.get('post_title') or '')} {str(x.get('comment_text') or '')}".lower()
            for x in negative_leads
        )
        for pat, reason in common_noise_probes:
            if pat in joined_neg and pat not in existing_rule_pats and is_safe_neg_pattern(pat):
                existing_rule_pats.add(pat)
                new_rules.append({"scope": "both", "pattern": pat, "reason": reason})

    return mutated[:5], new_rules[:3]


def send_pushplus_weekly_audit(weekly_stats, apply_resp, top_arms, public_url, dry_run=False):
    """Send 1-screen Weekly CEO Evolution Audit Brief to Personal WeChat via PushPlus."""
    token = os.environ.get("PUSHPLUS_TOKEN", "").strip()
    topic = os.environ.get("PUSHPLUS_TOPIC", "").strip()
    if not token:
        print("[INFO] PUSHPLUS_TOKEN not set; skipping weekly CEO evolution audit push.")
        return False

    ws = weekly_stats or {}
    ab_total = int(ws.get("insertedA") or 0) + int(ws.get("insertedB") or 0)
    spend = float(ws.get("spendUsd") or 0.0)
    cpvl = (spend / ab_total) if ab_total > 0 else 0.0

    promoted = apply_resp.get("promoted") or []
    retired = apply_resp.get("retired") or []
    mutants = apply_resp.get("addedMutants") or []
    rules = apply_resp.get("addedRules") or []
    paused_wl = apply_resp.get("pausedWatchlists") or []

    top_html = "".join(
        f"<li><b>[{html.escape(str(a.get('platform') or '').upper())}]</b> {html.escape(str(a.get('query_text') or ''))} "
        f"（权重 {html.escape(str(a.get('bandit_score') or ''))} · A/B={int(a.get('ab_leads') or 0)} · 有效={int(a.get('valid_leads') or 0)}）</li>"
        for a in (top_arms or [])[:5]
    ) or "<li>新周期冷启动积累中，下周将形成稳定词库梯队</li>"

    mut_html = "".join(
        f"<li>[{html.escape(m.get('platform','').upper())}] {html.escape(m.get('queryText',''))}</li>"
        for m in mutants
    ) or "<li>本周无新增试跑词</li>"

    rule_html = "".join(
        f"<li><code>{html.escape(r.get('pattern',''))}</code>（{html.escape(r.get('reason',''))}）</li>"
        for r in rules
    ) or "<li>本周无新增噪声屏蔽规则</li>"

    title = f"🧠 FriesGo V5.0 周度 AI 获客进化战报（本周 A/B 线索 {ab_total} 条）"
    pool_link = f"{public_url.rstrip('/')}/?open=autosocial"
    content_html = (
        f"<h3>🧠 FriesGo V5.0 社媒获客自进化周报</h3>"
        f"<p>📊 <b>过去 7 天战绩：</b>自动运行 <b>{int(ws.get('runs') or 0)}</b> 轮 · 扫描 7 天内新评 <b>{int(ws.get('scanned') or 0)}</b> 条 · "
        f"入库 <b>{int(ws.get('insertedA') or 0)}</b>A / <b>{int(ws.get('insertedB') or 0)}</b>B · Apify 花费 <b>${spend:.3f}</b>"
        + (f"（单条有效线索成本 <b>${cpvl:.3f}</b>）" if ab_total > 0 else "")
        + "</p>"
        f"<p>🏆 <b>当前高权重金牌词 Top 5（80% 配额自动倾斜）：</b></p><ul>{top_html}</ul>"
        f"<p>🔄 <b>本周优胜劣汰：</b>晋升试跑词 <b>{len(promoted)}</b> 个 · 淘汰零产出/高噪词 <b>{len(retired)}</b> 个 · 休眠沉寂竞品 <b>{len(paused_wl)}</b> 个</p>"
        f"<p>🧬 <b>下周 20% 探索新裂变词（锁定阀门/PE管道）：</b></p><ul>{mut_html}</ul>"
        f"<p>🛡️ <b>AI 新总结的动态去噪黑名单：</b></p><ul>{rule_html}</ul>"
        f"<p><a href='{html.escape(pool_link)}' style='display:inline-block;padding:8px 14px;background:#e67312;color:#fff;border-radius:6px;text-decoration:none'>🎛️ 打开工作台「AI 进化控制台」审计或一键干预</a></p>"
    )

    if dry_run:
        print(f"[DRY-RUN] Would send PushPlus weekly CEO audit brief: {title}")
        return True

    body = {"token": token, "title": title, "content": content_html, "template": "html"}
    if topic:
        body["topic"] = topic
    try:
        api_url = os.environ.get("PUSHPLUS_API_URL", "https://www.pushplus.plus/send")
        _, resp = http_json(api_url, method="POST", payload=body, timeout=12)
        if resp.get("code") == 200 or resp.get("ok"):
            print("[OK] Weekly CEO Evolution Audit Brief delivered to Personal WeChat via PushPlus.")
            return True
        print(f"[WARN] PushPlus weekly audit returned non-200: {resp}")
    except Exception as e:
        print(f"[WARN] PushPlus weekly audit failed: {e}")
    return False


def run_evolution(args):
    api_base = os.environ.get("FRIESGO_API_BASE", "").strip().rstrip("/")
    ops_token = os.environ.get("OPS_SERVICE_TOKEN", "").strip()
    ops_env = os.environ.get("FRIESGO_OPS_ENV", "production").strip() or "production"
    public_url = os.environ.get("PUBLIC_SITE_URL", "https://jasunmr389-ship-it.github.io/friesgo-market").strip()

    if args.mock_context:
        with open(args.mock_context, "r", encoding="utf-8") as f:
            ctx = json.load(f)
    else:
        if not api_base or not ops_token:
            print("[ERROR] FRIESGO_API_BASE and OPS_SERVICE_TOKEN are required when not using --mock-context.")
            raise SystemExit(1)
        _, ctx = http_json(
            f"{api_base}/api/internal/social-evolution/context?include_weekly=1",
            headers={"X-OPS-Service-Token": ops_token, "X-OPS-Env": ops_env},
            timeout=20,
        )

    all_arms = ctx.get("allArms") or ctx.get("seedArms") or []
    neg_rules = ctx.get("negativeRules") or []
    watchlists = ctx.get("watchlists") or []
    weekly_stats = ctx.get("weeklyStats") or {}
    recent_good = ctx.get("recentGoodLeads") or (ctx.get("fewShotExamples") or {}).get("positives") or []
    recent_bad = (ctx.get("fewShotExamples") or {}).get("negatives") or []
    primary_cat = (ctx.get("categoryAnchor") or {}).get("primaryCategory") or "valve_pipe"

    promote_ids, retire_ids = evaluate_arms(all_arms, primary_category=primary_cat)
    pause_wl_ids = evaluate_watchlists(watchlists, stale_days=14)
    mutated_arms, new_neg_rules = synthesize_mutations_with_gemini(
        recent_good,
        recent_bad,
        all_arms,
        neg_rules,
        allow_network=(not args.mock_context),
    )

    summary_md = (
        f"V5.0 周度自进化：晋升 {len(promote_ids)} 词、淘汰 {len(retire_ids)} 词、"
        f"AI裂变 {len(mutated_arms)} 新词、新增去噪规则 {len(new_neg_rules)} 条、休眠沉寂自动竞品 {len(pause_wl_ids)} 个。"
    )

    apply_resp = {
        "ok": True,
        "promoted": [{"armId": x} for x in promote_ids],
        "retired": [{"armId": x} for x in retire_ids],
        "addedMutants": mutated_arms,
        "addedRules": new_neg_rules,
        "pausedWatchlists": [{"id": x} for x in pause_wl_ids],
    }

    top_arms = sorted(
        [a for a in all_arms if a.get("status") in ("active", "pinned")],
        key=lambda a: -float(a.get("bandit_score") or 0.0),
    )[:5]

    push_ok = False
    if not args.dry_run and api_base and ops_token and not args.mock_context:
        _, apply_resp = http_json(
            f"{api_base}/api/internal/social-evolution/apply-cycle",
            method="POST",
            headers={"X-OPS-Service-Token": ops_token, "X-OPS-Env": ops_env},
            payload={
                "cycleType": args.cycle_type or "weekly",
                "promoteArmIds": promote_ids,
                "retireArmIds": retire_ids,
                "pauseWatchlistIds": pause_wl_ids,
                "mutatedArms": mutated_arms,
                "newNegativeRules": new_neg_rules,
                "summaryMd": summary_md,
                "pushplusSent": bool(os.environ.get("PUSHPLUS_TOKEN", "").strip()),
            },
            timeout=25,
        )
        print(f"[OK] Evolution cycle persisted: evoId={apply_resp.get('evoId')}")
        push_ok = send_pushplus_weekly_audit(weekly_stats, apply_resp, top_arms, public_url, dry_run=False)
    else:
        push_ok = send_pushplus_weekly_audit(weekly_stats, apply_resp, top_arms, public_url, dry_run=True)

    result = {
        "ok": True,
        "dryRun": bool(args.dry_run),
        "promotedCount": len(promote_ids),
        "retiredCount": len(retire_ids),
        "pausedWatchlistsCount": len(pause_wl_ids),
        "mutatedArmsCount": len(mutated_arms),
        "newNegativeRulesCount": len(new_neg_rules),
        "pushplusAudited": push_ok,
        "summary": summary_md,
        "apply": apply_resp,
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return result


def main():
    parser = argparse.ArgumentParser(description="FriesGo Global V5.0 Weekly Self-Evolution Engine")
    parser.add_argument("--dry-run", action="store_true", help="Compute evolution mutations without writing to D1 or sending real alerts")
    parser.add_argument("--cycle-type", default="weekly", help="Evolution cycle label (weekly / manual)")
    parser.add_argument("--mock-context", default="", help="Optional local JSON file for deterministic testing")
    args = parser.parse_args()
    run_evolution(args)


if __name__ == "__main__":
    main()
