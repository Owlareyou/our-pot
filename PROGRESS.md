# Our Pot (我們吃喝玩樂一直在花掉的金庫): progress

A shared leisure-spending pot for Jing and their partner. Both top it up together (NT$2,000 each, NT$4,000 per top-off) when it runs low; shared expenses come out of it. Static page on GitHub Pages (repo `Owlareyou/our-pot`, public) + tables in BooJoe's Supabase project (ref `xbjffmsynrfpuaiqluzw`).

## Decisions
From the brief (Jing, 2026-12-28):
- **Entries:** two kinds, 存入 (top-off, default NT$4,000, editable) and 支出 (expense). Each has only amount, date and note.
- **Monthly view:** per month: carried over from last month, top-offs, expenses, what's left (carried into the next month). Current balance on top.
- **Access:** both phones can view, add, edit and delete. One shared passcode. First run: Jing types the passcode once to set it; only a bcrypt hash is stored (in the database, never in files). Each new device asks for it once, then remembers it.
- **Security:** basic is fine. The tables can't be read with the public key; every read/write goes through database functions that check the passcode. 10 wrong tries in 10 minutes lock everyone out for 10 minutes.
- **Language:** Traditional Chinese, Taiwan wording only (儲存, 預設, 裝置, 帳, 資料...). Re-check every string before finishing.
- **Hosting:** owlareyou.github.io/our-pot, pushed live once tests pass.

From the planning questions (Jing, 2026-12-28):
1. **Start:** empty (NT$0) in December 2026.
2. **Name:** address `/our-pot`, title 我們的小金庫.
3. **Low-balance warning:** none; just show the balance.
4. **Who added an entry:** not tracked; amount, date and note only.
5. **Renamed** (Jing, 2026-12-28): title, header, tab and Home Screen name are now 我們吃喝玩樂一直在花掉的金庫; the address stays `/our-pot`.

## Items
- [x] 1. Database: `pot_` tables + passcode-checked functions, applied to Supabase. Done when: the public key can't read the tables directly, and the functions work only with the right passcode (tests/db.test.mjs).
- [x] 2. Monthly math (`docs/ledger.js`). Done when: unit tests cover carry-over, empty months, edits across months.
- [x] 3. Page: first-run set passcode, unlock, balance, month cards, add/edit/delete. Done when: the Playwright run on a phone-size screen passes (tests/e2e.mjs).
- [x] 4. Taiwan-wording check of every string.
- [x] 5. Push live; reset the database to empty with no passcode set; check the live page loads.

## Blocked
(none)

## Left for Jing
- Open the page and set the passcode (first-run screen). Until then, anyone who finds the address could set it first; if that happens, tell Claude to reset it (`scripts/reset-passcode.sh`).
