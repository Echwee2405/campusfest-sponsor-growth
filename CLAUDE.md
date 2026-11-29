# Challenge B submission: standing rules

- Purpose: RISA Growth APM assignment, **Challenge B (Sponsorship Growth)**. Built from blank; do not copy code from `../Submission` (Challenge A v1).
- Sources of truth: `../IIT Bombay - RISA Labs Growth APM Assignment.pdf` and `data/original/Sponsor Dataset.xlsx`. Never modify the original; verify against `data/original/SHA256SUMS`.
- Plan: `PLAN.md`. Update it when decisions change.
- Every number in slides, README and app is tagged Sourced / Assumed / Simulated. Reported partnership value is not cash.
- Data rules: dedupe on stable IDs; snapshot = end of day Asia/Kolkata; latest version per entity; no future leakage; keep populations distinct.
- Copilot: LLM never does arithmetic; numbers come from deterministic tools over live data. Tasks need user confirmation.
- Reviewer ease: must work via hosted link, one-command local run on Windows/macOS/Linux, and video.
- Author is **Himavarsha** everywhere (slides, README, app, video, commits). Before touching any account (git, GitHub, Vercel, Supabase, AI Studio), ask the user first so they can switch login.
- AI-coding disclosure (user, 2026-11-29): the README discloses AI-assisted development. Every mention of AI coding help, anywhere in this folder, carries a `[]` marker beside it, and each new or changed location is listed in the reply to the user.
- Stack follows the brief's suggestions: Next.js on Vercel, Supabase, Gemini (key from env only, never committed).
- Critique methods and assumptions; verify every claim against the data before shipping.
