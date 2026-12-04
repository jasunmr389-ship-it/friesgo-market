#!/usr/bin/env python3
"""
V31-01 & V31-03: Decoupled Post-Publish Notification Dispatcher with Per-Recipient Delivery Ledger.

Core guarantees:
1. PUBLISH-BEFORE-NOTIFY: Verifies live published `.build-manifest.json` (or `data/radar_feed.json`)
   matches expected `contentSha256` / `commitSha` BEFORE dispatching any notification.
   Never sends links pointing to stale un-deployed pages!
2. EXPLICIT ALLOWLIST: Requires explicit `WX_OPENIDS` unless `WX_ALLOW_ALL_FOLLOWERS=1` is opted in.
   Never blindly assumes every follower of a WeChat Test Account is an authorized colleague.
3. PERSISTENT PER-RECIPIENT LEDGER: Keyed by `(businessDate, contentSha256, channel, recipientHash)`
   with strict states:
     - `accepted`: Channel API explicitly confirmed acceptance (`errcode == 0`). (Not claimed as device read!)
     - `failed`: Pre-send or API rejection -> safe for automatic retry; already-`accepted` recipients are SKIPPED!
     - `unknown`: Read timeout / ambiguous transport failure AFTER POST -> NEVER falsely marked `accepted`,
                  and NEVER blindly auto-retried without explicit `--retry-unknown` to avoid duplicate spam.
4. HONEST EXIT CODE & INDEPENDENT FALLBACK ALERT:
   - Notification failure NEVER rolls back already-published Pages/data.
   - Exits non-zero if ANY recipient ends in `failed` or `unknown` (including `6/7` partial failure!).
   - Sends independent non-WeChat alert (Feishu / DingTalk / WeCom if configured) on partial/total failure.
5. EXPLICIT MODES:
   - `--refresh-only`: Strictly sends 0 messages and exits 0.
   - `--force-resend --resend-reason "..."`: Requires non-empty audit reason; does NOT forge version hashes.
"""
import argparse
import datetime
import gzip
import hashlib
import http.client
import json
import os
import re
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request


def utc_now_iso() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def compute_feed_sha256(feed: dict) -> str:
    if isinstance(feed, dict) and feed.get("contentSha256"):
        return str(feed["contentSha256"])
    core = json.dumps(
        {
            "updatedDate": feed.get("updatedDate", ""),
            "sourcesStatus": feed.get("sourcesStatus", {}),
            "stats": feed.get("stats", {}),
            "items": feed.get("items", []),
        },
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(core).hexdigest()


def compute_file_sha256(path: str) -> str:
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def http_get_raw(url: str, timeout: float = 25.0):
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "FriesGo-Notify-Dispatcher/3.1",
            "Cache-Control": "no-cache",
            "Accept-Encoding": "gzip",
        },
    )
    last_exc = None
    for attempt in range(2):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read()
                if str(resp.headers.get("Content-Encoding", "")).lower().strip() == "gzip":
                    raw = gzip.decompress(raw)
                return raw, hashlib.sha256(raw).hexdigest()
        except (http.client.IncompleteRead, socket.timeout, TimeoutError) as exc:
            last_exc = exc
            if attempt == 0:
                time.sleep(0.4)
                continue
            # Fallback to HTTP/2 curl --compressed on large chunked CDN IncompleteRead
            if url.startswith("https://") or url.startswith("http://"):
                try:
                    proc = subprocess.run(
                        [
                            "curl",
                            "-fsSL",
                            "--compressed",
                            "--max-time",
                            str(max(5, int(timeout))),
                            "-H",
                            "User-Agent: FriesGo-Notify-Dispatcher/3.1",
                            "-H",
                            "Cache-Control: no-cache",
                            url,
                        ],
                        stdout=subprocess.PIPE,
                        stderr=subprocess.PIPE,
                        check=False,
                    )
                    if proc.returncode == 0 and proc.stdout:
                        return proc.stdout, hashlib.sha256(proc.stdout).hexdigest()
                except Exception:
                    pass
            raise last_exc


def http_get_json(url: str, timeout: float = 25.0):
    raw, digest = http_get_raw(url, timeout=timeout)
    return json.loads(raw.decode("utf-8")), digest


def http_post_json(url: str, payload: dict, timeout: float = 12.0, extra_headers=None):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {"Content-Type": "application/json; charset=utf-8", "User-Agent": "FriesGo-Notify-Dispatcher/3.1"}
    if extra_headers:
        headers.update(extra_headers)
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def canonical_sha256_obj(obj) -> str:
    raw = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def parse_inline_radar_js(js_text: str):
    m = re.match(r"^window\.RADAR_FEED_INLINE\s*=\s*([\s\S]+?)\s*;?\s*$", js_text.strip())
    if not m:
        raise ValueError("radar_feed.js missing window.RADAR_FEED_INLINE assignment")
    return json.loads(m.group(1))


def verify_public_deployment(
    public_url: str,
    expected_commit: str,
    expected_content_sha: str,
    expected_file_sha: str,
    retries: int = 3,
    delay_s: float = 3.0,
    timeout: float = 10.0,
    expected_js_sha: str = "",
    expected_index_sha: str = "",
):
    """V21-P01 Dual-Source Public Verification:
    Verifies BOTH `.build-manifest.json` AND actual live `/data/radar_feed.json`,
    live `/data/radar_feed.js` canonical parity, and `/index.html` script reference integrity.
    A spoofed manifest with stale radar_feed.json or mismatched radar_feed.js MUST FAIL!
    """
    base = public_url.rstrip("/")
    last_err = ""
    for attempt in range(1, max(1, retries) + 1):
        errors = []
        ts = int(time.time())
        manifest = None
        pub_feed = None
        pub_raw_sha = ""
        pub_csha = ""
        pub_js_sha = ""
        pub_idx_sha = ""
        try:
            manifest, _ = http_get_json(f"{base}/.build-manifest.json?t={ts}", timeout=timeout)
        except Exception as exc:
            errors.append(f"manifest fetch error: {exc}")

        try:
            pub_feed, pub_raw_sha = http_get_json(f"{base}/data/radar_feed.json?t={ts}", timeout=timeout)
            pub_csha = compute_feed_sha256(pub_feed)
        except Exception as exc:
            errors.append(f"radar_feed.json fetch error: {exc}")

        try:
            js_raw, pub_js_sha = http_get_raw(f"{base}/data/radar_feed.js?t={ts}", timeout=timeout)
            js_obj = parse_inline_radar_js(js_raw.decode("utf-8"))
            if pub_feed is not None and canonical_sha256_obj(pub_feed) != canonical_sha256_obj(js_obj):
                errors.append("DUAL_SOURCE_MISMATCH: live radar_feed.js canonical content does not match radar_feed.json")
        except Exception as exc:
            errors.append(f"radar_feed.js verify error: {exc}")

        try:
            idx_raw, pub_idx_sha = http_get_raw(f"{base}/index.html?t={ts}", timeout=timeout)
            idx_text = idx_raw.decode("utf-8", errors="replace")
            if "data/radar_feed.js" not in idx_text:
                errors.append("index.html missing data/radar_feed.js reference")
        except Exception as exc:
            errors.append(f"index.html verify error: {exc}")

        if manifest is not None:
            pub_commit = str(manifest.get("commitSha") or "")
            pub_file_sha = str(manifest.get("radarFeedSha256") or "")
            pub_content_sha = str(manifest.get("radarContentSha256") or "")
            pub_manifest_js_sha = str(manifest.get("radarFeedJsSha256") or "")
            pub_manifest_idx_sha = str(manifest.get("indexHtmlSha256") or "")
            if expected_commit and pub_commit != expected_commit:
                errors.append(f"manifest commit mismatch (expected {expected_commit[:8]}, got {pub_commit[:8]})")
            if pub_content_sha != expected_content_sha:
                errors.append(f"manifest contentSha mismatch (expected {expected_content_sha[:12]}, got {pub_content_sha[:12]})")
            if pub_csha and pub_content_sha != pub_csha:
                errors.append("DUAL_SOURCE_MISMATCH: manifest radarContentSha256 != live radar_feed.json contentSha256")
            if pub_file_sha and pub_raw_sha and pub_file_sha != pub_raw_sha:
                errors.append("DUAL_SOURCE_MISMATCH: manifest radarFeedSha256 != live radar_feed.json bytes")
            if pub_manifest_js_sha and pub_js_sha and pub_manifest_js_sha != pub_js_sha:
                errors.append("DUAL_SOURCE_MISMATCH: manifest radarFeedJsSha256 != live radar_feed.js bytes")
            if pub_manifest_idx_sha and pub_idx_sha and pub_manifest_idx_sha != pub_idx_sha:
                errors.append("DUAL_SOURCE_MISMATCH: manifest indexHtmlSha256 != live index.html bytes")

        if pub_csha and pub_csha != expected_content_sha:
            errors.append(f"live radar_feed.json contentSha mismatch (got {pub_csha[:12]}, expected {expected_content_sha[:12]})")
        if expected_file_sha and pub_raw_sha and pub_raw_sha != expected_file_sha:
            errors.append("live radar_feed.json raw SHA mismatch")
        if expected_js_sha and pub_js_sha and pub_js_sha != expected_js_sha:
            errors.append("live radar_feed.js raw SHA mismatch")
        if expected_index_sha and pub_idx_sha and pub_idx_sha != expected_index_sha:
            errors.append("live index.html raw SHA mismatch")

        if not errors:
            return {
                "ok": True,
                "source": "dual-source-verified",
                "attempt": attempt,
                "verifiedAt": utc_now_iso(),
                "publicCommitSha": str((manifest or {}).get("commitSha") or ""),
                "publicRadarSha256": pub_raw_sha,
                "publicContentSha256": pub_csha,
                "publicRadarJsSha256": pub_js_sha,
                "publicIndexHtmlSha256": pub_idx_sha,
            }
        last_err = "; ".join(errors)
        if attempt < retries:
            time.sleep(delay_s)
    return {"ok": False, "error": last_err, "verifiedAt": utc_now_iso()}


def load_ledger(path: str) -> dict:
    if path and os.path.isfile(path):
        try:
            data = json.load(open(path, encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("entries"), dict):
                return data
        except Exception:
            pass
    return {"schemaVersion": 1, "entries": {}, "runs": []}


def save_ledger(path: str, ledger: dict):
    if not path:
        return
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(ledger, f, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def strip_emoji(s: str) -> str:
    return re.sub(r"[^\u4e00-\u9fffA-Za-z0-9\s\-\.\$\(\)（）：:、/|，,]", "", str(s or "")).strip()


def build_wechat_template_data(
    feed: dict,
    public_url: str,
    edition_id: str = "",
    slot: str = "morning_0725",
    edition_revision: int = 1,
    exclude_ids=None,
    exclude_headlines=None,
) -> tuple:
    items = feed.get("items") or []
    stats = feed.get("stats") or {"total": len(items), "award": 0, "loan": 0, "news": 0, "weather": 0}
    today_bjt = str(feed.get("updatedDate") or (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=8)).strftime("%Y-%m-%d"))
    ex_ids = {str(x) for x in (exclude_ids or []) if x}
    ex_heads = [str(x).lower() for x in (exclude_headlines or []) if x]

    def _was_featured(item: dict) -> bool:
        if not item:
            return False
        if item.get("id") and str(item.get("id")) in ex_ids:
            return True
        ctr = strip_emoji(item.get("contractor") or item.get("awardedContractor") or "")[:16].lower()
        if len(ctr) >= 4 and any(ctr in h for h in ex_heads):
            return True
        raw_t = re.sub(r"^【([^】]+)】\s*", r"\1：", str(item.get("titleCn") or item.get("title") or ""))
        t_short = re.sub(r"\s+", " ", strip_emoji(raw_t)).strip()[:16].lower()
        if len(t_short) >= 4 and any(t_short in h for h in ex_heads):
            return True
        return False

    def _prioritize_fresh(arr: list[dict]) -> list[dict]:
        if not ex_ids and not ex_heads:
            return arr
        return [x for x in arr if not _was_featured(x)] + [x for x in arr if _was_featured(x)]

    awards = _prioritize_fresh(sorted(
        [x for x in items if x.get("cat") == "award"],
        key=lambda x: (str(x.get("awardDate") or x.get("date") or ""), str(x.get("id") or "")),
        reverse=True,
    ))
    loans = _prioritize_fresh(sorted(
        [x for x in items if x.get("cat") == "loan" and (not x.get("deadline") or str(x.get("deadline"))[:10] >= today_bjt)],
        key=lambda x: (0 if x.get("deadline") else 1, str(x.get("deadline") or "9999-99-99"), str(x.get("id") or "")),
    ))
    news = _prioritize_fresh(sorted(
        [x for x in items if x.get("cat") == "news"],
        key=lambda x: (str(x.get("date") or ""), str(x.get("id") or "")),
        reverse=True,
    ))
    weathers = [x for x in items if x.get("cat") == "weather"]
    ordered = awards + loans + news + weathers
    primary_id = ordered[0].get("id", "") if ordered else (items[0].get("id", "") if items else "")
    base = public_url.rstrip("/")
    bdate = str(feed.get("updatedDate") or utc_now_iso()[:10])
    ed_id = edition_id or f"{bdate}:{slot}"
    qs_parts = []
    if primary_id:
        qs_parts.append(f"radar={urllib.parse.quote(str(primary_id))}")
    qs_parts.append(f"edition={urllib.parse.quote(ed_id)}")
    qs_parts.append(f"slot={urllib.parse.quote(slot)}")
    qs_parts.append(f"rev={int(edition_revision)}")
    deep_url = f"{base}/?{'&'.join(qs_parts)}#radar"

    degraded = [k for k, v in (feed.get("sourcesStatus") or {}).items() if (not v.get("ok")) or v.get("staleFallback")]
    degraded_note = f"（注:{'/'.join(degraded)}沿用上期）" if degraded else ""

    w_countries = []
    for x in weathers[:4]:
        cn = x.get("countryCn") or x.get("country") or ""
        if cn and cn not in w_countries:
            w_countries.append(cn)
    w_txt = f"{'/'.join(w_countries[:3])}等{len(weathers)}条预警（点详情查商机）" if w_countries else "今日全球主要市场无红橙级别灾害预警"

    lead_items = []
    for a in awards[:1]:
        cn_a = a.get("countryCn") or a.get("country") or ""
        ctr_a = strip_emoji(a.get("contractor") or a.get("awardedContractor") or "")[:16]
        if ctr_a:
            lead_items.append(f"中标商[{cn_a}]{ctr_a}")
    for x in loans[: (1 if lead_items else 2)]:
        raw_t = re.sub(r"^【([^】]+)】\s*", r"\1：", str(x.get("titleCn") or x.get("title") or ""))
        t_clean = re.sub(r"\s+", " ", strip_emoji(raw_t)).strip()[:22]
        if t_clean:
            lead_items.append(t_clean)
    l_txt = "；".join(lead_items) if lead_items else "点下方详情查看今日全部商机"

    design_cnt = int(stats.get("design") or 0)
    design_seg = f"｜设计院{design_cnt}" if design_cnt > 0 else ""
    data = {
        "date": {"value": f"{feed.get('updatedCn') or feed.get('updatedDate', '')}{degraded_note}"},
        "stats": {"value": f"共{stats.get('total', 0)}条（中标{stats.get('award', 0)}{design_seg}｜招标{stats.get('loan', 0)}｜扩产{stats.get('news', 0)}｜灾害{stats.get('weather', 0)}）"},
        "weather": {"value": w_txt},
        "leads": {"value": l_txt},
    }
    return deep_url, data


def send_independent_alert(title: str, detail: str):
    """Send failure alert strictly through independent non-test-account channels so a broken WeChat test account never hides its own failure."""
    feishu = os.environ.get("FEISHU_WEBHOOK", "").strip()
    ding = os.environ.get("DINGTALK_WEBHOOK", "").strip()
    wecom = os.environ.get("WECOM_WEBHOOK", "").strip()
    pushplus = os.environ.get("PUSHPLUS_TOKEN", "").strip()
    pushplus_topic = os.environ.get("PUSHPLUS_TOPIC", "").strip()
    sent = []
    if feishu:
        try:
            http_post_json(feishu, {"msg_type": "text", "content": {"text": f"{title}\n{detail}"}}, timeout=8.0)
            sent.append("feishu")
        except Exception:
            pass
    if ding:
        try:
            http_post_json(ding, {"msgtype": "text", "text": {"content": f"{title}\n{detail}"}}, timeout=8.0)
            sent.append("dingtalk")
        except Exception:
            pass
    if wecom:
        try:
            http_post_json(wecom, {"msgtype": "text", "text": {"content": f"{title}\n{detail}"}}, timeout=8.0)
            sent.append("wecom")
        except Exception:
            pass
    if pushplus:
        try:
            pp_body = {
                "token": pushplus,
                "title": str(title)[:80],
                "content": f"{title}<br>{detail}".replace("\n", "<br>"),
                "template": "html",
            }
            if pushplus_topic:
                pp_body["topic"] = pushplus_topic
            pp_resp = http_post_json(os.environ.get("PUSHPLUS_API_URL", "https://www.pushplus.plus/send"), pp_body, timeout=10.0)
            if isinstance(pp_resp, dict) and pp_resp.get("code") in (None, 200):
                sent.append("pushplus")
        except Exception:
            pass
    return sent


def main():
    parser = argparse.ArgumentParser(description="Post-publish radar verifier, OPS_DB edition preparer, and emergency fallback dispatcher")
    parser.add_argument("--mode", choices=["legacy-send", "prepare-ops-edition"], default="legacy-send")
    parser.add_argument("--feed-path", default="data/radar_feed.json")
    parser.add_argument("--public-url", default=os.environ.get("PUBLIC_SITE_URL", "https://jasunmr389-ship-it.github.io/friesgo-market/"))
    parser.add_argument("--expected-commit", default=os.environ.get("EXPECTED_COMMIT_SHA", ""))
    parser.add_argument("--ops-api-url", default=os.environ.get("OPS_API_URL", ""))
    parser.add_argument("--ops-env", default=os.environ.get("OPS_ENV", "production"))
    parser.add_argument("--slot", default="morning_0725")
    parser.add_argument("--create-new-revision", action="store_true")
    parser.add_argument("--ledger-file", default=os.environ.get("NOTIFY_LEDGER_FILE", "/tmp/friesgo-notify-ledger.json"))
    parser.add_argument("--wx-api-base", default=os.environ.get("WX_API_BASE", "https://api.weixin.qq.com"))
    parser.add_argument("--refresh-only", action="store_true", help="Send 0 notifications and exit 0")
    parser.add_argument("--force-resend", action="store_true", help="Explicitly re-send even if recipient already accepted")
    parser.add_argument("--resend-reason", default="", help="Required audit reason when --force-resend or --create-new-revision is set")
    parser.add_argument("--retry-unknown", action="store_true", help="Explicitly retry entries previously stuck in unknown timeout state")
    parser.add_argument("--verify-retries", type=int, default=4)
    parser.add_argument("--verify-delay", type=float, default=3.0)
    parser.add_argument("--http-timeout", type=float, default=25.0)
    parser.add_argument("--skip-public-check", action="store_true", help="Only for isolated unit testing without public HTTP")
    parser.add_argument("--json", action="store_true", dest="as_json")
    args = parser.parse_args()

    started_at = utc_now_iso()
    if (args.force_resend or args.create_new_revision) and len(args.resend_reason.strip()) < 3:
        print(json.dumps({"ok": False, "code": "RESEND_REASON_REQUIRED", "error": "--force-resend / --create-new-revision requires --resend-reason (>=3 chars)"}))
        sys.exit(2)

    feed = json.load(open(args.feed_path, encoding="utf-8"))
    content_sha = compute_feed_sha256(feed)
    file_sha = compute_file_sha256(args.feed_path)
    business_date = str(feed.get("updatedDate") or utc_now_iso()[:10])
    ledger = load_ledger(args.ledger_file)

    run_summary = {
        "startedAt": started_at,
        "mode": args.mode,
        "businessDate": business_date,
        "expectedCommit": args.expected_commit or None,
        "contentSha256": content_sha,
        "refreshOnly": bool(args.refresh_only),
        "forceResend": bool(args.force_resend),
        "resendReason": args.resend_reason.strip() if (args.force_resend or args.create_new_revision) else "",
        "publicVerify": None,
        "opsEdition": None,
        "channel": "ops_edition_prepare" if args.mode == "prepare-ops-edition" else "wechat_template",
        "counts": {"accepted": 0, "skipped_duplicate": 0, "failed": 0, "unknown": 0, "skipped_unknown": 0},
        "recipients": [],
        "fallbackAlertsSent": [],
        "errors": [],
    }

    if args.refresh_only:
        run_summary["ok"] = True
        run_summary["finishedAt"] = utc_now_iso()
        ledger["runs"].append({k: run_summary[k] for k in ("startedAt", "finishedAt", "businessDate", "contentSha256", "refreshOnly", "counts", "ok")})
        save_ledger(args.ledger_file, ledger)
        print(json.dumps(run_summary, ensure_ascii=False, indent=2))
        sys.exit(0)

    # Gate 1: Dual-source verification of live public site BEFORE registering edition or sending!
    ver = None
    if not args.skip_public_check:
        ver = verify_public_deployment(
            args.public_url,
            args.expected_commit,
            content_sha,
            file_sha,
            retries=args.verify_retries,
            delay_s=args.verify_delay,
            timeout=args.http_timeout,
        )
        run_summary["publicVerify"] = ver
        if not ver.get("ok"):
            err_msg = f"Public dual-source verification failed; refusing to prepare/notify stale link: {ver.get('error')}"
            run_summary["ok"] = False
            run_summary["errors"].append(err_msg)
            run_summary["fallbackAlertsSent"] = send_independent_alert("⚠️ FriesGo 早报公网双源核验未通过（已拦截）", err_msg)
            run_summary["finishedAt"] = utc_now_iso()
            ledger["runs"].append({k: run_summary[k] for k in ("startedAt", "finishedAt", "businessDate", "contentSha256", "counts", "ok", "errors")})
            save_ledger(args.ledger_file, ledger)
            print(json.dumps(run_summary, ensure_ascii=False, indent=2))
            sys.exit(1)

    # Architecture A1 / V22-Q04: Register verified edition in OPS_DB & exit 0 with ZERO direct WeChat sends!
    if args.mode == "prepare-ops-edition":
        ops_url = args.ops_api_url.rstrip("/")
        ops_token = os.environ.get("OPS_SERVICE_TOKEN", "").strip()
        if not ops_url or not ops_token:
            run_summary["ok"] = False
            run_summary["errors"].append("OPS_API_URL and OPS_SERVICE_TOKEN are required in --mode prepare-ops-edition")
            run_summary["finishedAt"] = utc_now_iso()
            print(json.dumps(run_summary, ensure_ascii=False, indent=2))
            sys.exit(1)
        req_id = f"prep_{business_date}_{int(time.time())}"
        payload = {
            "business_date": business_date,
            "slot": args.slot,
            "commit_sha": args.expected_commit or (ver or {}).get("publicCommitSha") or "",
            "payload_sha256": content_sha,
            "radar_feed_sha256": (ver or {}).get("publicRadarSha256") or file_sha,
            "radar_feed_js_sha256": (ver or {}).get("publicRadarJsSha256") or "",
            "index_html_sha256": (ver or {}).get("publicIndexHtmlSha256") or "",
            "public_url": args.public_url,
            "feed": feed,
            "published_verified": True,
            "create_new_revision": bool(args.create_new_revision),
            "resend_reason": args.resend_reason.strip(),
        }
        try:
            prep_res = http_post_json(
                f"{ops_url}/api/internal/ops/editions/prepare",
                payload,
                timeout=args.http_timeout,
                extra_headers={
                    "X-OPS-Service-Token": ops_token,
                    "X-OPS-Env": args.ops_env,
                    "X-Request-Id": req_id,
                    "X-OPS-Actor": "github-actions:daily-radar",
                },
            )
            run_summary["opsEdition"] = prep_res
            run_summary["ok"] = bool(prep_res.get("ok"))
            # V3.2 Zero-Waste Data Flywheel: automatically deposit every fetched item & buyer into permanent D1 intel warehouse
            try:
                ingest_res = http_post_json(
                    f"{ops_url}/api/internal/intel/ingest",
                    {"feed": feed},
                    timeout=max(20.0, float(args.http_timeout)),
                    extra_headers={
                        "X-OPS-Service-Token": ops_token,
                        "X-OPS-Env": args.ops_env,
                        "X-Request-Id": f"ingest_{req_id}",
                    },
                )
                run_summary["intelWarehouse"] = ingest_res
            except Exception as ing_exc:
                # Non-blocking: never break 07:25 morning brief preparation if warehouse ingest hits a transient error
                run_summary["intelWarehouse"] = {"ok": False, "error": str(ing_exc)[:240]}
        except Exception as exc:
            run_summary["ok"] = False
            run_summary["errors"].append(f"OPS edition prepare failed: {exc}")
            run_summary["fallbackAlertsSent"] = send_independent_alert("⚠️ FriesGo 早报版次写入 OPS_DB 失败", str(exc))
        run_summary["finishedAt"] = utc_now_iso()
        print(json.dumps(run_summary, ensure_ascii=False, indent=2))
        sys.exit(0 if run_summary["ok"] else 1)

    wx_appid = os.environ.get("WX_APP_ID", "").strip()
    wx_secret = os.environ.get("WX_APP_SECRET", "").strip()
    wx_tpl = os.environ.get("WX_TEMPLATE_ID", "").strip()
    if not (wx_appid and wx_secret and wx_tpl):
        run_summary["ok"] = False
        run_summary["errors"].append("WeChat credentials incomplete (WX_APP_ID / WX_APP_SECRET / WX_TEMPLATE_ID required)")
        run_summary["finishedAt"] = utc_now_iso()
        print(json.dumps(run_summary, ensure_ascii=False, indent=2))
        sys.exit(1)

    wx_base = args.wx_api_base.rstrip("/")
    try:
        tok_url = f"{wx_base}/cgi-bin/token?grant_type=client_credential&appid={urllib.parse.quote(wx_appid)}&secret={urllib.parse.quote(wx_secret)}"
        tok_data, _ = http_get_json(tok_url, timeout=args.http_timeout)
        access_token = str(tok_data.get("access_token") or "")
        if not access_token:
            raise RuntimeError(f"WeChat token rejected: {tok_data}")
    except Exception as exc:
        err_msg = f"WeChat token fetch failed: {exc}"
        run_summary["ok"] = False
        run_summary["errors"].append(err_msg)
        run_summary["fallbackAlertsSent"] = send_independent_alert("⚠️ FriesGo 微信早报 Token 获取失败", err_msg)
        run_summary["finishedAt"] = utc_now_iso()
        save_ledger(args.ledger_file, ledger)
        print(json.dumps(run_summary, ensure_ascii=False, indent=2))
        sys.exit(1)

    # Gate 2: Explicit recipient allowlist (never blindly broadcast to all followers unless explicitly opted in!)
    raw_openids = os.environ.get("WX_OPENIDS", "").strip()
    allow_all = os.environ.get("WX_ALLOW_ALL_FOLLOWERS", "").strip().lower() in ("1", "true", "yes")
    if raw_openids:
        openids = list(dict.fromkeys([o.strip() for o in raw_openids.split(",") if o.strip()]))
        recipient_source = "explicit_allowlist"
    elif allow_all:
        try:
            usr_url = f"{wx_base}/cgi-bin/user/get?access_token={urllib.parse.quote(access_token)}"
            usr_data, _ = http_get_json(usr_url, timeout=args.http_timeout)
            openids = list(dict.fromkeys((usr_data.get("data") or {}).get("openid") or []))
            recipient_source = "explicit_all_followers_opt_in"
        except Exception as exc:
            err_msg = f"WeChat follower list fetch failed: {exc}"
            run_summary["ok"] = False
            run_summary["errors"].append(err_msg)
            run_summary["finishedAt"] = utc_now_iso()
            print(json.dumps(run_summary, ensure_ascii=False, indent=2))
            sys.exit(1)
    else:
        err_msg = "WX_OPENIDS allowlist is empty and WX_ALLOW_ALL_FOLLOWERS!=1; refusing blind broadcast to all test-account followers"
        run_summary["ok"] = False
        run_summary["errors"].append(err_msg)
        run_summary["finishedAt"] = utc_now_iso()
        print(json.dumps(run_summary, ensure_ascii=False, indent=2))
        sys.exit(1)

    if not openids:
        err_msg = "Recipient list resolved to 0 openids"
        run_summary["ok"] = False
        run_summary["errors"].append(err_msg)
        run_summary["finishedAt"] = utc_now_iso()
        print(json.dumps(run_summary, ensure_ascii=False, indent=2))
        sys.exit(1)

    run_summary["recipientSource"] = recipient_source
    deep_url, tpl_data = build_wechat_template_data(feed, args.public_url)
    send_url = f"{wx_base}/cgi-bin/message/template/send?access_token={urllib.parse.quote(access_token)}"

    for oid in openids:
        rcpt_hash = sha256_text(oid)[:16]
        entry_key = f"{business_date}:{content_sha[:16]}:wechat_template:{rcpt_hash}"
        prev = ledger["entries"].get(entry_key)

        if prev and prev.get("status") == "accepted" and not args.force_resend:
            run_summary["counts"]["skipped_duplicate"] += 1
            run_summary["recipients"].append({
                "recipientHash": rcpt_hash,
                "status": "skipped_duplicate",
                "priorAcceptedAt": prev.get("acceptedAt"),
            })
            continue

        if prev and prev.get("status") == "unknown" and not (args.retry_unknown or args.force_resend):
            run_summary["counts"]["skipped_unknown"] += 1
            run_summary["recipients"].append({
                "recipientHash": rcpt_hash,
                "status": "unknown",
                "note": "previous attempt timed out; requires explicit --retry-unknown or manual verification",
            })
            continue

        attempts = int((prev or {}).get("attempts") or 0) + 1
        attempt_ts = utc_now_iso()
        payload = {
            "touser": oid,
            "template_id": wx_tpl,
            "url": deep_url,
            "data": tpl_data,
        }
        status = "failed"
        api_code = None
        err_detail = ""
        try:
            res_j = http_post_json(send_url, payload, timeout=args.http_timeout)
            api_code = res_j.get("errcode")
            if api_code == 0:
                status = "accepted"
            else:
                status = "failed"
                err_detail = str(res_j.get("errmsg") or res_j)[:200]
        except (socket.timeout, TimeoutError) as exc:
            # Ambiguous post-send timeout -> NEVER falsely mark accepted, NEVER silently treat as safe to auto-retry!
            status = "unknown"
            err_detail = f"timeout_ambiguous: {exc}"
        except urllib.error.URLError as exc:
            if isinstance(exc.reason, (socket.timeout, TimeoutError)) or "timed out" in str(exc).lower():
                status = "unknown"
                err_detail = f"timeout_ambiguous: {exc}"
            else:
                status = "failed"
                err_detail = str(exc)[:200]
        except Exception as exc:
            status = "failed"
            err_detail = str(exc)[:200]

        ledger["entries"][entry_key] = {
            "businessDate": business_date,
            "contentSha256": content_sha,
            "channel": "wechat_template",
            "recipientHash": rcpt_hash,
            "status": status,
            "deliveryClaim": "api_accepted_not_device_read" if status == "accepted" else status,
            "attempts": attempts,
            "lastAttemptAt": attempt_ts,
            "acceptedAt": attempt_ts if status == "accepted" else (prev or {}).get("acceptedAt"),
            "apiCode": api_code,
            "error": err_detail,
            "forceResendReason": args.resend_reason.strip() if args.force_resend else "",
        }
        # Persist after EVERY recipient so mid-run process crash never loses prior accepted records!
        save_ledger(args.ledger_file, ledger)

        run_summary["counts"][status] += 1
        run_summary["recipients"].append({
            "recipientHash": rcpt_hash,
            "status": status,
            "attempts": attempts,
            "apiCode": api_code,
            "error": err_detail,
        })

    has_unresolved = (
        run_summary["counts"]["failed"] > 0
        or run_summary["counts"]["unknown"] > 0
        or run_summary["counts"]["skipped_unknown"] > 0
    )
    run_summary["ok"] = not has_unresolved
    run_summary["finishedAt"] = utc_now_iso()
    if has_unresolved:
        msg = (
            f"date={business_date} sha={content_sha[:12]} "
            f"accepted={run_summary['counts']['accepted']} skipped_dup={run_summary['counts']['skipped_duplicate']} "
            f"failed={run_summary['counts']['failed']} unknown={run_summary['counts']['unknown'] + run_summary['counts']['skipped_unknown']}"
        )
        run_summary["errors"].append("Partial or total notification failure: " + msg)
        run_summary["fallbackAlertsSent"] = send_independent_alert("⚠️ FriesGo 微信早报部分/全部发送未确认", msg)

    ledger["runs"].append({
        "startedAt": run_summary["startedAt"],
        "finishedAt": run_summary["finishedAt"],
        "businessDate": business_date,
        "contentSha256": content_sha,
        "counts": run_summary["counts"],
        "ok": run_summary["ok"],
    })
    save_ledger(args.ledger_file, ledger)
    print(json.dumps(run_summary, ensure_ascii=False, indent=2))
    sys.exit(0 if run_summary["ok"] else 1)


if __name__ == "__main__":
    main()
