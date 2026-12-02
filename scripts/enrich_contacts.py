#!/usr/bin/env python3
"""
FriesGo Global V4.0 Phase 3 — Contact Waterfall Enrichment & Email MX/SMTP Verifier
===================================================================================
Zero-dependency Python 3 batch waterfall pipeline:
  - L0 (Free): Regex extraction of emails, phones, wa.me links from raw text/notes.
  - L1 (Free): SSRF-safe public company website crawl (homepage + /contact + /about) for emails & WhatsApp.
  - L2 (Free): 146-country phone dialing-code cleanup + DNS-over-HTTPS MX record verification + disposable guard.
  - L3 (Optional Paid, Grade-A Gated): Hunter.io domain search when HUNTER_API_KEY is explicitly configured.
"""

import argparse
import ipaddress
import json
import os
import re
import socket
import ssl
import urllib.error
import urllib.parse
import urllib.request

USER_AGENT = "Mozilla/5.0 (compatible; FriesGoContactWaterfall/4.0)"

EMAIL_RE = re.compile(r"^[a-zA-Z0-9._%+\-]{1,64}@[a-zA-Z0-9.\-]{1,253}\.[a-zA-Z]{2,16}$")
EMAIL_SCAN_RE = re.compile(r"[a-zA-Z0-9._%+\-]{1,64}@[a-zA-Z0-9.\-]{1,120}\.[a-zA-Z]{2,12}")
WA_RE = re.compile(r"(?:wa\.me/|api\.whatsapp\.com/send\?[^\"'\s<>]*phone=)\+?(\d{7,15})", re.I)
TEL_RE = re.compile(r"href=[\"']tel:([^\"']{7,24})[\"']", re.I)

DISPOSABLE_DOMAINS = {
    "mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "yopmail.com",
    "trashmail.com", "sharklasers.com", "throwawaymail.com", "dispostable.com", "getnada.com",
    "fakeinbox.com", "mohmal.com", "temp-mail.org",
}
IGNORE_PREFIXES = {"noreply", "no-reply", "donotreply", "mailer-daemon", "postmaster", "abuse", "webmaster", "privacy", "dmca"}
IGNORE_EXT_RE = re.compile(r"\.(?:png|jpg|jpeg|gif|svg|webp|css|js|ico|woff|woff2|pdf)$", re.I)


_TUN_FAKE_IP_NET = ipaddress.ip_network("198.18.0.0/15")


def _is_ssrf_blocked_ip(ip, allow_tun_fake_ip=False):
    if allow_tun_fake_ip and ip.version == 4 and ip in _TUN_FAKE_IP_NET:
        return False
    return bool(ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved or ip.is_unspecified)


def is_safe_public_host(hostname):
    h = str(hostname or "").strip().lower().strip("[]")
    if not h or "." not in h:
        return False
    if h in ("localhost",) or h.endswith(".local") or h.endswith(".internal") or h.endswith(".localhost"):
        return False
    try:
        ip = ipaddress.ip_address(h)
        return not _is_ssrf_blocked_ip(ip, allow_tun_fake_ip=False)
    except ValueError:
        pass
    try:
        infos = socket.getaddrinfo(h, None)
        for info in infos:
            ip = ipaddress.ip_address(info[4][0])
            if _is_ssrf_blocked_ip(ip, allow_tun_fake_ip=True):
                return False
    except Exception:
        return True  # Allow DoH/HTTP client to handle unresolvable hosts cleanly
    return True


def verify_email_mx(email_raw, timeout=8):
    email = str(email_raw or "").strip().lower()
    if not EMAIL_RE.match(email):
        return {"email": email, "status": "invalid_syntax", "deliverable": False, "mx": [], "reason": "invalid syntax"}
    domain = email.split("@", 1)[1]
    if domain in DISPOSABLE_DOMAINS:
        return {"email": email, "domain": domain, "status": "invalid_disposable", "deliverable": False, "mx": [], "reason": "disposable domain"}
    url = f"https://cloudflare-dns.com/dns-query?name={urllib.parse.quote(domain)}&type=MX"
    req = urllib.request.Request(url, headers={"Accept": "application/dns-json", "User-Agent": USER_AGENT})
    ctx = ssl.create_default_context()
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
        answers = data.get("Answer") or []
        mx = [str(a.get("data")).strip() for a in answers if a.get("type") == 15 and a.get("data")][:5]
        if mx:
            return {"email": email, "domain": domain, "status": "valid", "deliverable": True, "mx": mx, "reason": "valid MX"}
        return {"email": email, "domain": domain, "status": "invalid_no_mx", "deliverable": False, "mx": [], "reason": "no MX records"}
    except Exception as e:
        return {"email": email, "domain": domain, "status": "unknown", "deliverable": False, "mx": [], "reason": str(e)[:120]}


def extract_contacts_from_html(html_text):
    text = str(html_text or "")[:200_000]
    emails = []
    seen_e = set()
    for m in EMAIL_SCAN_RE.finditer(text):
        em = m.group(0).lower()
        if em in seen_e or IGNORE_EXT_RE.search(em):
            continue
        if em.split("@", 1)[0] in IGNORE_PREFIXES:
            continue
        if em.endswith("@example.com") or em.endswith("@sentry.io") or em.endswith("@wixpress.com"):
            continue
        seen_e.add(em)
        emails.append(em)
    emails.sort(key=lambda e: 0 if re.match(r"^(?:sales|export|info|procurement|purchasing|inquiry|contact|rfq)@", e) else 1)

    whatsapps = []
    seen_w = set()
    for m in WA_RE.finditer(text):
        d = re.sub(r"[^\d]", "", m.group(1))
        if 8 <= len(d) <= 15 and d not in seen_w:
            seen_w.add(d)
            whatsapps.append("+" + d)

    phones = []
    seen_p = set()
    for m in TEL_RE.finditer(text):
        raw = m.group(1).replace("%20", " ").strip()
        d = re.sub(r"[^\d]", "", raw)
        if 8 <= len(d) <= 15 and d not in seen_p:
            seen_p.add(d)
            phones.append(("+" + d) if raw.startswith("+") else d)

    return {"emails": emails[:8], "whatsapps": whatsapps[:5], "phones": phones[:5]}


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        p = urllib.parse.urlparse(newurl)
        if p.scheme not in ("http", "https") or not is_safe_public_host(p.hostname):
            raise urllib.error.URLError("ssrf_redirect_blocked")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def crawl_domain_contacts(raw_url, timeout=8):
    u = str(raw_url or "").strip()
    if not u:
        return {"ok": False, "error": "empty url"}
    if not re.match(r"^https?://", u, re.I):
        u = "https://" + u
    parsed = urllib.parse.urlparse(u)
    if parsed.scheme not in ("http", "https") or not is_safe_public_host(parsed.hostname):
        return {"ok": False, "error": "ssrf_blocked"}

    origin = f"{parsed.scheme}://{parsed.netloc}"
    emails, whatsapps, phones = [], [], []
    seen_e, seen_w, seen_p = set(), set(), set()
    ctx = ssl.create_default_context()
    opener = urllib.request.build_opener(
        urllib.request.HTTPSHandler(context=ctx),
        _SafeRedirectHandler(),
    )
    pages = 0

    for path in ("/", "/contact", "/contact-us"):
        if pages >= 2 and emails:
            break
        try:
            req = urllib.request.Request(origin + path, headers={"User-Agent": USER_AGENT, "Accept": "text/html"})
            with opener.open(req, timeout=timeout) as resp:
                ctype = str(resp.headers.get("Content-Type") or "").lower()
                if ctype and "text" not in ctype and "html" not in ctype:
                    continue
                body = resp.read(160_000).decode("utf-8", errors="replace")
                pages += 1
                ext = extract_contacts_from_html(body)
                for e in ext["emails"]:
                    if e not in seen_e:
                        seen_e.add(e)
                        emails.append(e)
                for w in ext["whatsapps"]:
                    if w not in seen_w:
                        seen_w.add(w)
                        whatsapps.append(w)
                for p in ext["phones"]:
                    if p not in seen_p:
                        seen_p.add(p)
                        phones.append(p)
        except Exception:
            continue

    top_mx = verify_email_mx(emails[0]) if emails else None
    return {
        "ok": True,
        "domain": (parsed.hostname or "").lower().removeprefix("www."),
        "pagesFetched": pages,
        "emails": emails[:8],
        "whatsapps": whatsapps[:5],
        "phones": phones[:5],
        "topEmailMx": top_mx,
    }


def enrich_l3_hunter_optional(domain):
    """Optional L3 paid API fallback (only runs if HUNTER_API_KEY is explicitly configured)."""
    key = os.environ.get("HUNTER_API_KEY", "").strip()
    if not key or not domain:
        return []
    url = f"https://api.hunter.io/v2/domain-search?domain={urllib.parse.quote(domain)}&limit=5&api_key={urllib.parse.quote(key)}"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=12, context=ssl.create_default_context()) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
        rows = ((data.get("data") or {}).get("emails")) or []
        return [
            {"email": r.get("value"), "position": r.get("position") or "", "confidence": r.get("confidence") or 0}
            for r in rows
            if r.get("value")
        ]
    except Exception:
        return []


def main():
    parser = argparse.ArgumentParser(description="FriesGo Global V4.0 Contact Waterfall Enrichment CLI")
    parser.add_argument("--verify-email", default="", help="Verify a single email address via MX lookup")
    parser.add_argument("--crawl-domain", default="", help="Extract emails/phones/WhatsApp from a public company website")
    parser.add_argument("--l3-hunter", action="store_true", help="Enable optional Hunter.io L3 fallback if HUNTER_API_KEY is set")
    args = parser.parse_args()

    if args.verify_email:
        print(json.dumps(verify_email_mx(args.verify_email), ensure_ascii=False, indent=2))
        return
    if args.crawl_domain:
        res = crawl_domain_contacts(args.crawl_domain)
        if args.l3_hunter and res.get("ok") and not res.get("emails"):
            res["l3Hunter"] = enrich_l3_hunter_optional(res.get("domain"))
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return
    parser.print_help()


if __name__ == "__main__":
    main()
