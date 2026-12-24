#!/usr/bin/env python3
"""Permanently delete all messages in Gmail Spam via IMAP."""
import imaplib
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from unsubscribe import load_env, ENV_PATH

env = load_env(ENV_PATH)
user = env["GMAIL_USER"]
password = env["GMAIL_APP_PASSWORD"].replace(" ", "")

imap = imaplib.IMAP4_SSL("imap.gmail.com")
imap.login(user, password)
imap.select("[Gmail]/Spam")
typ, data = imap.search(None, "ALL")
ids = data[0].split()
count = len(ids)
if count:
    imap.store(b",".join(ids), "+FLAGS", "\\Deleted")
    imap.expunge()
imap.logout()
print(f"Deleted {count} spam messages.")
