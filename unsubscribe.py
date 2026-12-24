#!/usr/bin/env python3
"""
Gmail bulk-unsubscribe scanner.

Scans your inbox for List-Unsubscribe headers and unsubscribe links in
message bodies, dedupes by sender, then unsubscribes via:

  1. List-Unsubscribe HTTP(S) endpoints (GET/POST, follows RFC 8058 one-click)
  2. mailto: unsubscribe addresses (sends a short unsubscribe email)
  3. Body links containing 'unsubscribe' (fetches the page)

Usage:
    python3 unsubscribe.py --dry-run     # scan + report, change nothing (default)
    python3 unsubscribe.py --go          # actually unsubscribe
    python3 unsubscribe.py --days 365    # only scan mail from last N days (default: 365)
    python3 unsubscribe.py --max 500     # cap messages scanned (default: 2000)
"""

import argparse
import imaplib
import os
import re
import smtplib
import sys
import time
import urllib.request
import urllib.error
from email import message_from_bytes
from email.header import decode_header
from email.message import EmailMessage
from email.utils import parseaddr

ENV_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")

BODY_LINK_RE = re.compile(
    r'https?://[^\s"\'<>\)\]]*(?:unsub|opt[-_ ]?out|remove|preferences|manage)[^\s"\'<>\)\]]*',
    re.IGNORECASE,
)


def load_env(path):
    env = {}
    if os.path.exists(path):
        for line in open(path):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip()
    return env


def decode_hdr(value):
    if not value:
        return ""
    parts = decode_header(value)
    out = []
    for chunk, enc in parts:
        if isinstance(chunk, bytes):
            try:
                out.append(chunk.decode(enc or "utf-8", errors="replace"))
            except (LookupError, TypeError):
                out.append(chunk.decode("utf-8", errors="replace"))
        else:
            out.append(chunk)
    return "".join(out)


def body_text(msg):
    """Best-effort plain/html body extraction."""
    texts = []
    if msg.is_multipart():
        for part in msg.walk():
            ct = part.get_content_type()
            if ct in ("text/plain", "text/html") and "attachment" not in str(
                part.get("Content-Disposition", "")
            ):
                try:
                    payload = part.get_payload(decode=True)
                    if payload:
                        charset = part.get_content_charset() or "utf-8"
                        texts.append(payload.decode(charset, errors="replace"))
                except Exception:
                    pass
    else:
        try:
            payload = msg.get_payload(decode=True)
            if payload:
                charset = msg.get_content_charset() or "utf-8"
                texts.append(payload.decode(charset, errors="replace"))
        except Exception:
            pass
    return "\n".join(texts)


def parse_list_unsubscribe(value):
    """Return (http_urls, mailtos) from a List-Unsubscribe header."""
    urls, mailtos = [], []
    if not value:
        return urls, mailtos
    for item in value.split(","):
        item = item.strip().strip("<>")
        if item.lower().startswith("https://") or item.lower().startswith(
            "http://"
        ):
            urls.append(item)
        elif item.lower().startswith("mailto:"):
            mailtos.append(item[7:])
    return urls, mailtos


def fetch(url, data=None, timeout=15):
    """GET (or POST if data given). Returns (status, body_bytes)."""
    req = urllib.request.Request(url, data=data, method="POST" if data else "GET")
    req.add_header("User-Agent", "Mozilla/5.0 (unsub-cleaner)")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(200_000)
    except urllib.error.HTTPError as e:
        return e.code, b""
    except Exception as e:
        return f"ERR:{e}", b""


def unsubscribe_http(url):
    """Try RFC 8058 one-click POST first if List-Unsubscribe-Post exists is
    handled by caller; here: GET, and if the body offers a one-click form we
    can't reliably POST it, so GET suffices for most ESPs."""
    status, body = fetch(url)
    return status


def unsubscribe_mailto(addr, user, password):
    """Send unsubscribe email. Preserves ?subject= / ?body= params — many ESPs
    (customer.io, moengage, mailchimp) require the exact token in subject/body."""
    from urllib.parse import parse_qs, unquote, urlparse

    parsed = urlparse(addr if "?" in addr else "mailto:" + addr)
    to = parsed.path.strip()
    qs = parse_qs(parsed.query)
    subject = unquote(qs.get("subject", ["Unsubscribe"])[0])
    body = unquote(qs.get("body", [
        "Please unsubscribe this email address from all mailing lists "
        "and marketing emails.\n"
    ])[0])
    try:
        msg = EmailMessage()
        msg["From"] = user
        msg["To"] = to
        msg["Subject"] = subject
        msg.set_content(body)
        with smtplib.SMTP_SSL("smtp.gmail.com", 465) as s:
            s.login(user, password)
            s.send_message(msg)
        return "sent"
    except Exception as e:
        return f"ERR:{e}"


def extract_body_links(text):
    return sorted(set(BODY_LINK_RE.findall(text or "")))[:5]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true", default=True)
    ap.add_argument("--go", action="store_true", help="actually unsubscribe")
    ap.add_argument("--days", type=int, default=365)
    ap.add_argument("--max", type=int, default=2000)
    args = ap.parse_args()
    dry_run = not args.go

    env = load_env(ENV_PATH)
    user = env.get("GMAIL_USER", "")
    password = env.get("GMAIL_APP_PASSWORD", "").replace(" ", "")
    if not user or password in ("", "paste-app-password-here"):
        sys.exit(
            "Fill in /Users/olebogeng/email-cleaner/.env with your Gmail "
            "address and app password first."
        )

    print(f"Connecting to Gmail as {user} ...")
    imap = imaplib.IMAP4_SSL("imap.gmail.com")
    imap.login(user, password)
    imap.select("INBOX")

    since = time.strftime("%d-%b-%Y", time.gmtime(time.time() - args.days * 86400))
    typ, data = imap.search(None, "SINCE", since)
    ids = data[0].split()[-args.max :]
    print(f"Scanning up to {len(ids)} messages since {since} ...\n")

    # sender -> {"lu_urls": [...], "lu_mailtos": [...], "body_links": [...]}
    targets = {}

    for i, num in enumerate(ids, 1):
        typ, msg_data = imap.fetch(num, "(RFC822)")
        if typ != "OK" or not msg_data or not msg_data[0]:
            continue
        raw = msg_data[0][1]
        msg = message_from_bytes(raw)
        sender = parseaddr(decode_hdr(msg.get("From", "")))[1].lower()
        if not sender or sender == user.lower():
            continue
        domain = sender.split("@")[-1]

        lu = msg.get("List-Unsubscribe", "")
        http_urls, mailtos = parse_list_unsubscribe(decode_hdr(lu))
        body = body_text(msg) if not (http_urls or mailtos) else ""
        body_links = extract_body_links(body)

        key = sender
        if key not in targets:
            targets[key] = {"http": [], "mailto": [], "body": []}
        targets[key]["http"].extend(http_urls)
        targets[key]["mailto"].extend(mailtos)
        targets[key]["body"].extend(body_links)

        if i % 200 == 0:
            print(f"  ...{i}/{len(ids)}")

    imap.logout()

    # dedupe urls/mailtos per sender
    for v in targets.values():
        v["http"] = sorted(set(v["http"]))
        v["mailto"] = sorted(set(v["mailto"]))
        v["body"] = sorted(set(v["body"]))

    # Heuristic: throwaway/free-mail-suspicious domains where unsubscribing
    # likely just confirms a live address — recommend marking as spam instead.
    SPAMMY_TLDS = (".ru", ".biz", ".top", ".xyz", ".icu", ".click", ".link")
    suspicious = [s for s in targets if s.split("@")[-1].endswith(SPAMMY_TLDS)]
    if suspicious:
        print("\n!! SUSPICIOUS SENDERS (likely spam — consider marking as spam "
              "instead of unsubscribing):")
        for s in suspicious:
            print(f"   {s}")

    results = {"http_ok": [], "http_fail": [], "mailto_ok": [], "mailto_fail": [], "body": []}

    print(f"\nFound {len(targets)} unique senders with unsubscribe mechanisms.\n")

    for sender, v in sorted(targets.items()):
        if sender in suspicious:
            continue  # don't poke spam senders
        # 1) List-Unsubscribe HTTP
        if v["http"]:
            url = v["http"][0]
            if dry_run:
                print(f"[DRY] {sender}: would GET {url[:90]}")
                results["http_ok"].append(sender)
            else:
                status = unsubscribe_http(url)
                ok = isinstance(status, int) and status < 400
                (results["http_ok"] if ok else results["http_fail"]).append(
                    (sender, url, status)
                )
                print(f"[HTTP {status}] {sender}")
                time.sleep(0.5)
        # 2) mailto
        for addr in v["mailto"][:1]:
            if dry_run:
                print(f"[DRY] {sender}: would mailto {addr}")
                results["mailto_ok"].append(sender)
            else:
                res = unsubscribe_mailto(addr, user, password)
                ok = res == "sent"
                (results["mailto_ok"] if ok else results["mailto_fail"]).append(
                    (sender, addr, res)
                )
                print(f"[MAILTO {res}] {sender} -> {addr}")
                time.sleep(0.5)
        # 3) body links — report only, user reviews (pages may have side effects)
        for link in v["body"]:
            results["body"].append((sender, link))

    print("\n===== SUMMARY =====")
    print(f"HTTP unsubscribed:  {len(results['http_ok'])}")
    if results["http_fail"]:
        print(f"HTTP failed:        {len(results['http_fail'])}")
        for s, u, st in results["http_fail"][:20]:
            print(f"   {s} ({st}) {u[:80]}")
    print(f"mailto sent:        {len(results['mailto_ok'])}")
    if results["mailto_fail"]:
        print(f"mailto failed:      {len(results['mailto_fail'])}")
        for s, a, r in results["mailto_fail"][:20]:
            print(f"   {s} {a} {r}")
    print(f"Body-link candidates (manual review): {len(results['body'])}")
    for s, l in results["body"][:30]:
        print(f"   {s}: {l[:100]}")

    if dry_run:
        print("\n(dry run — nothing was changed. Re-run with --go to unsubscribe.)")


if __name__ == "__main__":
    main()
