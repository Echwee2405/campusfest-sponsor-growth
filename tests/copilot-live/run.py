"""Live copilot check against a running app (uses the real Gemini key; costs a few cents).

Usage: python tests/copilot-live/run.py [base_url]
Sends a scripted conversation, prints each answer with the tools used, and saves a transcript.
Expected facts are checked loosely (substring), because wording varies between runs.
"""
import json
import sys
import time
import urllib.request
from http.cookiejar import CookieJar
from pathlib import Path

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3100"
OUT = Path(__file__).with_name("transcript.md")

# (question, as_of, substrings that should appear in the answer, case-insensitive; any-of groups)
SCRIPT = [
    ("How are we tracking against the partnership target?", None, [["24"], ["28"]]),
    ("Which campaigns should we scale, change or stop? Give reasons.", None, [["referral", "introduction", "inbound"], ["email", "linkedin"]]),
    ("What about Brand Leader LinkedIn specifically?", None, [["12"], ["0 confirmed", "no confirmed", "zero", "none", "0 deals"]]),
    ("How much sponsorship cash have we actually collected in the bank?", None, [["not", "no "], ["receipt", "received", "collected", "bank"]]),
    ("What was the weather like on festival day?", None, [["not", "no "]]),
    ("How many partnerships were confirmed as of 1 March 2025, and how many more by 20 April?", None, [["2025-03-01", "1 march", "march 1"]]),
    ("Tell me about Cobalt Learning.", None, [["withdraw"], ["80,000", "80000", "0.8l", "₹80k", "80k"]]),
    ("In the next-edition plan, what if renewals are only 25%? Compare with the base case.", None, [["assum"], ["25"]]),
    ("Which open deals are stalled, and who owns the most of them? Include the value they own.", None, [["26"], ["riya"], ["6,00,000", "6.0l", "600000", "6 lakh", "₹6l", "6.00l"]]),
    ("Create a task for the owner with the most stalled deals to re-engage or close them out this week.", None, [["confirm", "review", "draft", "proposed"]]),
]


def post(opener, payload):
    req = urllib.request.Request(BASE + "/api/copilot", data=json.dumps(payload).encode(), headers={"content-type": "application/json"})
    with opener.open(req, timeout=120) as r:
        return json.loads(r.read())


def main():
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))
    history, lines, fails = [], ["# Copilot live transcript\n"], 0
    for q, as_of, expect in SCRIPT:
        t0 = time.time()
        res = post(opener, {"question": q, "history": history, **({"asOf": as_of} if as_of else {})})
        dt = time.time() - t0
        ans = res.get("answer", res.get("error", ""))
        tools = [s["tool"] + ("" if s["ok"] else "(err)") for s in res.get("steps", [])]
        low = ans.lower()
        ok = all(any(s.lower() in low for s in group) for group in expect)
        fails += not ok
        props = res.get("proposals", [])
        print(f"\n{'PASS' if ok else 'CHECK'} [{dt:.1f}s] {res.get('engine')} tools={tools} proposals={len(props)}\nQ: {q}\nA: {ans[:700]}")
        lines += [f"## Q: {q}", f"_{res.get('engine')} · {dt:.1f}s · tools: {', '.join(tools) or 'none'} · {'pass' if ok else 'check'}_", "", ans, ""]
        if props:
            lines += ["Proposed task (not saved): " + json.dumps(props, ensure_ascii=False), ""]
        history += [{"role": "user", "text": q}, {"role": "assistant", "text": ans}]
    OUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"\n{len(SCRIPT) - fails}/{len(SCRIPT)} passed loose checks. Transcript: {OUT}")


if __name__ == "__main__":
    main()
