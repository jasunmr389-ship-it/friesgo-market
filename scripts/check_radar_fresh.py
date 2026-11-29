#!/usr/bin/env python3
"""
V31-07: Per-source freshness honesty & JSON/JS companion parity validator.

Verifies:
1. data/radar_feed.json exists, is valid JSON, and its companion data/radar_feed.js
   (`window.RADAR_FEED_INLINE = ...;`) parses to the EXACT same canonical SHA-256.
2. Freshness age of `updatedIso` <= limit_h hours.
3. Per-source `sourcesStatus` inspection: distinguishes `ok`, `staleFallback`, `lastOk`,
   and `error` per source — a fresh top-level `updatedDate` NEVER masks a degraded/stale source!
   - When `--strict-sources` is set, ANY source with `ok != True` or `staleFallback == True` exits non-zero.
   - Even without `--strict-sources`, ALL sources failing or ANY JSON/JS corruption/mismatch exits non-zero.
4. Optional `--check-trade <path>` validates `trade_data.json` & companion `trade_data.js`
   (`window.TRADE_DATA_INLINE = ...;`) canonical parity and country coverage.
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import sys


def canonical_sha256(obj) -> str:
    raw = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def parse_inline_js(js_path: str, expected_global: str):
    if not os.path.isfile(js_path):
        raise ValueError(f"Missing companion JS file: {js_path}")
    text = open(js_path, encoding="utf-8").read().strip()
    prefix = f"window.{expected_global}"
    m = re.match(rf"^window\.{re.escape(expected_global)}\s*=\s*([\s\S]+?)\s*;?\s*$", text)
    if not m:
        raise ValueError(f"Companion JS {js_path} does not assign {prefix} = <JSON>;")
    return json.loads(m.group(1))


def validate_pair(json_path: str, global_name: str):
    if not os.path.isfile(json_path):
        raise ValueError(f"Missing JSON file: {json_path}")
    js_path = re.sub(r"\.json$", ".js", json_path)
    j_obj = json.load(open(json_path, encoding="utf-8"))
    js_obj = parse_inline_js(js_path, global_name)
    j_hash = canonical_sha256(j_obj)
    js_hash = canonical_sha256(js_obj)
    if j_hash != js_hash:
        raise ValueError(f"JSON/JS content mismatch between {json_path} ({j_hash[:12]}) and {js_path} ({js_hash[:12]})")
    return j_obj, j_hash


def main():
    parser = argparse.ArgumentParser(description="Validate radar (and optional trade) freshness & JSON/JS parity")
    parser.add_argument("path", nargs="?", default="data/radar_feed.json")
    parser.add_argument("limit_h", nargs="?", type=float, default=36.0)
    parser.add_argument("--strict-sources", action="store_true", help="Exit non-zero if ANY source is degraded or staleFallback")
    parser.add_argument("--check-trade", nargs="?", const="data/trade_data.json", default="", help="Optional path to data/trade_data.json for pair validation")
    parser.add_argument("--json", action="store_true", dest="as_json", help="Print structured JSON summary")
    args = parser.parse_args()

    errors = []
    warnings = []
    radar_hash = ""
    trade_hash = ""
    feed = None

    try:
        feed, radar_hash = validate_pair(args.path, "RADAR_FEED_INLINE")
    except Exception as exc:
        errors.append(f"radar pair invalid: {exc}")

    age_h = None
    degraded_sources = []
    healthy_sources = []
    empty_valid_sources = []
    sources_detail = {}

    if isinstance(feed, dict):
        updated_iso = str(feed.get("updatedIso") or "").strip()
        if not updated_iso:
            errors.append("radar_feed.json missing updatedIso")
        else:
            try:
                ts = datetime.datetime.strptime(updated_iso, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.timezone.utc)
                age_h = (datetime.datetime.now(datetime.timezone.utc) - ts).total_seconds() / 3600.0
                if age_h > args.limit_h:
                    errors.append(f"radar_feed.json age {age_h:.1f}h exceeds limit {args.limit_h:.1f}h")
            except Exception as exc:
                errors.append(f"invalid updatedIso '{updated_iso}': {exc}")

        src_map = feed.get("sourcesStatus")
        if not isinstance(src_map, dict) or not src_map:
            errors.append("radar_feed.json missing sourcesStatus")
        else:
            for k, v in src_map.items():
                v = v if isinstance(v, dict) else {}
                ok = bool(v.get("ok"))
                stale_fb = bool(v.get("staleFallback"))
                cnt = int(v.get("count") or 0)
                if stale_fb:
                    src_state = "stale_fallback"
                elif not ok:
                    src_state = "source_error"
                elif cnt == 0:
                    src_state = "empty_valid"
                else:
                    src_state = "ok_nonempty"
                sources_detail[k] = {
                    "ok": ok,
                    "staleFallback": stale_fb,
                    "sourceState": src_state,
                    "count": cnt,
                    "lastOk": v.get("lastOk") or "",
                    "error": v.get("error") or "",
                }
                if (not ok) or stale_fb:
                    degraded_sources.append(k)
                    warnings.append(f"source '{k}' degraded (state={src_state}, ok={ok}, staleFallback={stale_fb}, lastOk={v.get('lastOk') or 'unknown'})")
                else:
                    healthy_sources.append(k)
                    if src_state == "empty_valid":
                        empty_valid_sources.append(k)

            if not healthy_sources:
                errors.append("all upstream radar sources failed or are staleFallback")
            elif degraded_sources and args.strict_sources:
                errors.append(f"strict-sources mode rejected degraded sources: {', '.join(degraded_sources)}")

    trade_summary = None
    if args.check_trade:
        try:
            trade_obj, trade_hash = validate_pair(args.check_trade, "TRADE_DATA_INLINE")
            countries = trade_obj.get("countries") if isinstance(trade_obj, dict) else None
            c_count = len(countries) if isinstance(countries, (dict, list)) else 0
            if c_count < 1:
                errors.append(f"trade_data.json has 0 countries")
            trade_summary = {
                "path": args.check_trade,
                "sha256": trade_hash,
                "generatedAt": (trade_obj.get("meta") or {}).get("generatedAt") if isinstance(trade_obj, dict) else None,
                "countries": c_count,
            }
        except Exception as exc:
            errors.append(f"trade pair invalid: {exc}")

    overall_status = "error" if errors else ("degraded" if degraded_sources else "healthy")
    report = {
        "status": overall_status,
        "radarPath": args.path,
        "radarSha256": radar_hash,
        "updatedIso": feed.get("updatedIso") if isinstance(feed, dict) else None,
        "updatedCn": feed.get("updatedCn") if isinstance(feed, dict) else None,
        "ageHours": round(age_h, 2) if age_h is not None else None,
        "aiEnriched": bool(feed.get("aiEnriched")) if isinstance(feed, dict) else False,
        "healthySources": healthy_sources,
        "emptyValidSources": empty_valid_sources,
        "degradedSources": degraded_sources,
        "sourcesStatus": sources_detail,
        "trade": trade_summary,
        "warnings": warnings,
        "errors": errors,
    }

    if args.as_json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(
            f"[{overall_status.upper()}] 商机数据最后更新：{report['updatedCn']}（距今 {report['ageHours']} 小时）｜"
            f"SHA-256：{radar_hash[:12]}｜"
            f"健康来源：{healthy_sources or '无'}｜"
            f"降级/回退来源：{degraded_sources or '无'}"
        )
        for w in warnings:
            print(f"[WARN] {w}")
        for e in errors:
            print(f"[ERROR] {e}")

    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
