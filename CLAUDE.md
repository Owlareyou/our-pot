# Project: Our Pot (我們吃喝玩樂一直在花掉的金庫)
## What this is
A shared leisure-spending pot for Jing and their partner. Both top it up together (NT$4,000 per top-off, 2,000 each) when it runs low; shared expenses come out of it. The page shows the current balance and, per month, what was carried over, topped up, spent and left. Both use it from their phones. Live at https://owlareyou.github.io/our-pot/ (repo `Owlareyou/our-pot`, public).
## Stack
- Static page in `docs/` (plain HTML/CSS/ES modules, no build step), served by GitHub Pages from `main` /docs.
- Database: tables `pot_settings`, `pot_entries`, `pot_failed_tries` in BooJoe's Supabase project (ref `xbjffmsynrfpuaiqluzw`). RLS on, no policies, grants revoked: the public key can only call the `pot_*` functions (`pot_state`, `pot_setup`, `pot_list`, `pot_save`, `pot_delete`), which check the passcode against a bcrypt hash. 10 wrong tries in 10 min lock it for 10 min.
- Source of truth for the database: `db/schema.sql` (safe to re-run). Apply with `./scripts/sql.sh db/schema.sql`, which reads the Supabase access token from BooJoe's git-ignored `.env` (override with `POT_ENV`).
## How to run and test
- Serve: `npm run serve`, open `localhost:8766`.
- Tests: `npm test` (monthly math + live database checks) and `npm run e2e` (Playwright, iPhone size, against the live database). Both swap in a test passcode and put the real hash back afterwards; they only delete entries whose note starts with `[test]`.
- Reset a forgotten or hijacked passcode: `./scripts/reset-passcode.sh` (keeps entries; the page shows the set-passcode screen again).
## Layout
- `docs/`: `index.html`, `style.css`, `app.js` (screens, add/edit/delete), `ledger.js` (monthly math), `config.js` (public URL/key, start month, top-off amount).
- `db/schema.sql`, `scripts/sql.sh`, `scripts/reset-passcode.sh`, `tests/`.
## Rules
- Work from PROGRESS.md. Installs, deletes, deploys and pushes are pre-approved by Jing (2026-12-27); stop only for what needs Jing personally, note it under Blocked and keep going.
- Never put the passcode, its hash, the Supabase access token or DB password in any file. Don't commit `.env*` or `node_modules/`. Don't loosen `.gitignore`.
- Never touch BooJoe's tables or functions; this project only owns `pot_*`.
- Real entries are private: tests must leave non-`[test]` entries alone and never print them.
- Traditional Chinese, Taiwan wording only (儲存, 裝置, 網路, 資料, 載入, 設定, 新增, 字元...). Re-check every new string for mainland-only terms.
- Move unwanted files to a git-ignored `archive/` instead of deleting them.
# Compact instructions
Keep the current item, files changed and test results.
