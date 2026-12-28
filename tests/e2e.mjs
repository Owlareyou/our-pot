// Phone-size run of the page against the live database. Like db.test.mjs, it
// swaps in a test passcode and puts everything back afterwards.
import { chromium, devices } from 'playwright';
import { execFileSync, spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const sql = (q) => JSON.parse(execFileSync('./scripts/sql.sh', ['-c', q], { encoding: 'utf8' }));
const PORT = 8766, URL = `http://localhost:${PORT}/`;
const CODE = 'e2e-' + Math.random().toString(36).slice(2, 8);
const shots = process.env.SHOTS || '';

const { passcode_hash: saved, set_at: savedAt } = sql('select passcode_hash, set_at from public.pot_settings where id = 1')[0];
sql('update public.pot_settings set passcode_hash = null where id = 1; delete from public.pot_failed_tries;');
const server = spawn('python3', ['-m', 'http.server', String(PORT), '-d', 'docs'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch();
const errors = [];
let ok = false;

async function phone() {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL);
  return { ctx, page };
}
const text = (page, sel) => page.locator(sel).innerText();
const nt = (s) => Number(s.replace(/[^\d-]/g, '')); // 'NT$2,500' -> 2500
const fmt = (n) => (n < 0 ? '-' : '') + 'NT$' + Math.abs(n).toLocaleString('en-US');
let base = 0; // balance before the test's own entries (real entries may exist)
async function add(page, kind, amount, date, note) {
  await page.click(kind === 'topup' ? '#add-topup' : '#add-expense');
  await page.fill('#f-amount', String(amount));
  await page.fill('#f-date', date);
  await page.fill('#f-note', note);
  await page.click('#f-save');
  await page.waitForSelector('#sheet', { state: 'hidden' });
}

try {
  // First device: first-run setup.
  const a = await phone();
  let p = a.page;
  await p.waitForSelector('#gate:not([hidden])');
  assert.equal(await p.textContent('#gate-btn'), '設定密碼');
  await p.fill('#code1', CODE); await p.fill('#code2', CODE + 'x'); await p.click('#gate-btn');
  assert.equal(await text(p, '#gate-error'), '兩次輸入的密碼不一樣。');
  await p.fill('#code1', CODE); await p.fill('#code2', CODE); await p.click('#gate-btn');
  await p.waitForSelector('#main:not([hidden])');
  base = nt(await text(p, '#balance'));
  const NAME = '我們吃喝玩樂一直在花掉的金庫';
  assert.equal(await p.title(), NAME);
  assert.equal(await p.getAttribute('meta[name=apple-mobile-web-app-title]', 'content'), NAME);
  assert.equal(await text(p, '#main h1'), NAME);
  // The long name must fit without sideways scrolling, even on a 320px-wide phone.
  for (const width of [390, 320]) {
    await p.setViewportSize({ width, height: 700 });
    const fit = await p.evaluate(() => {
      const h = document.querySelector('#main h1').getBoundingClientRect();
      return { overflow: document.documentElement.scrollWidth - innerWidth, left: h.left, right: h.right, lines: Math.round(h.height / parseFloat(getComputedStyle(document.querySelector('#main h1')).lineHeight)) };
    });
    assert.ok(fit.overflow <= 0 && fit.left >= 0 && fit.right <= width, `header overflows at ${width}px`);
    assert.ok(fit.lines <= 2, `header takes ${fit.lines} lines at ${width}px`);
    if (shots) await p.screenshot({ path: `${shots}/header-${width}.png`, clip: { x: 0, y: 0, width, height: 320 } });
  }
  await p.setViewportSize(devices['iPhone 13'].viewport);
  assert.ok(await p.locator('details[data-month="2026-12"]').count());

  // Top-up opens with NT$4,000 filled in.
  await p.click('#add-topup');
  assert.equal(await p.inputValue('#f-amount'), '4000');
  assert.equal(await p.locator('input[name=kind][value=topup]').isChecked(), true);
  await p.click('#f-cancel');

  await add(p, 'topup', 4000, '2026-12-02', '[test] 存入');
  await add(p, 'expense', 1200, '2026-12-15', '[test] 電影');
  await add(p, 'expense', 300, '2027-01-03', '[test] 咖啡');
  assert.equal(await text(p, '#balance'), fmt(base + 2500));
  // January carries over December's leftover; it's the latest month, so its leftover is the balance.
  const decLeft = await p.locator('details[data-month="2026-12"] .left').innerText();
  const jan = p.locator('details[data-month="2027-01"]');
  assert.match(await jan.innerText(), new RegExp('上月結餘\\s*' + decLeft.replace('剩 ', '').replace(/\$/g, '\\$')));
  assert.equal(await jan.locator('.left').innerText(), '剩 ' + fmt(base + 2500));

  // Edit: change the movie to NT$1,500.
  await p.locator('details[data-month="2026-12"] .items button', { hasText: '[test] 電影' }).click();
  assert.equal(await text(p, '#sheet-title'), '編輯');
  assert.equal(await p.inputValue('#f-amount'), '1200');
  await p.fill('#f-amount', '1500');
  if (shots) await p.screenshot({ path: `${shots}/edit.png` });
  await p.click('#f-save');
  await p.waitForSelector('#sheet', { state: 'hidden' });
  assert.equal(await text(p, '#balance'), fmt(base + 2200));

  // Delete the coffee, with the confirm step.
  await p.locator('.items button', { hasText: '[test] 咖啡' }).click();
  await p.click('#f-delete');
  await p.click('#f-delete-no');
  assert.equal(await p.isVisible('#f-delete-yes'), false);
  await p.click('#f-delete'); await p.click('#f-delete-yes');
  await p.waitForSelector('#sheet', { state: 'hidden' });
  assert.equal(await text(p, '#balance'), fmt(base + 2500));
  assert.equal(await p.locator('.items button', { hasText: '[test] 咖啡' }).count(), 0);

  // Reload: remembered on this phone.
  await p.reload();
  await p.waitForSelector('#main:not([hidden])');
  assert.equal(await text(p, '#balance'), fmt(base + 2500));

  // Second device: asks for the passcode once.
  const b = await phone();
  const q = b.page;
  await q.waitForSelector('#gate:not([hidden])');
  assert.equal(await q.textContent('#gate-btn'), '開啟');
  await q.fill('#code1', 'wrong-one'); await q.click('#gate-btn');
  await q.waitForFunction(() => document.getElementById('gate-error').textContent);
  assert.equal(await text(q, '#gate-error'), '密碼不對，請再試一次。');
  if (shots) await q.screenshot({ path: `${shots}/unlock.png` });
  await q.fill('#code1', CODE); await q.click('#gate-btn');
  await q.waitForSelector('#main:not([hidden])');
  assert.equal(await text(q, '#balance'), fmt(base + 2500));
  await q.click('#logout');
  await q.waitForSelector('#gate:not([hidden])');

  assert.deepEqual(errors, []);
  ok = true;
  console.log('e2e: all checks passed');
} catch (e) {
  console.error('e2e failed:', e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
  const h = saved === null ? 'null' : `'${saved.replace(/'/g, "''")}'`;
  sql(`update public.pot_settings set passcode_hash = ${h}, set_at = ${savedAt === null ? 'null' : `'${savedAt}'`} where id = 1; delete from public.pot_failed_tries; delete from public.pot_entries where note like '[test]%';`);
  if (!ok && errors.length) console.error('console errors:', errors);
}
