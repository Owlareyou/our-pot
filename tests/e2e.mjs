// Phone-size run of the page against the live database. Like db.test.mjs, it
// swaps in a test passcode and puts everything back afterwards.
import { chromium, devices } from 'playwright';
import { execFileSync, spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const sql = (q) => JSON.parse(execFileSync('./scripts/sql.sh', ['-c', q], { encoding: 'utf8' }));
const PORT = 8766, URL = `http://localhost:${PORT}/`;
const CODE = 'e2e-' + Math.random().toString(36).slice(2, 8);
const shots = process.env.SHOTS || '';

const saved = sql('select passcode_hash from public.pot_settings where id = 1')[0].passcode_hash;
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
  assert.equal(await text(p, '#balance'), 'NT$0');
  assert.ok(await p.locator('details[data-month="2026-12"]').count());

  // Top-up opens with NT$4,000 filled in.
  await p.click('#add-topup');
  assert.equal(await p.inputValue('#f-amount'), '4000');
  assert.equal(await p.locator('input[name=kind][value=topup]').isChecked(), true);
  await p.click('#f-cancel');

  await add(p, 'topup', 4000, '2026-12-02', '[test] 存入');
  await add(p, 'expense', 1200, '2026-12-15', '[test] 電影');
  await add(p, 'expense', 300, '2027-01-03', '[test] 咖啡');
  assert.equal(await text(p, '#balance'), 'NT$2,500');
  const jan = p.locator('details[data-month="2027-01"]');
  assert.match(await jan.innerText(), /上月結餘\s*NT\$2,800/);
  assert.match(await jan.innerText(), /剩 NT\$2,500/);
  if (shots) await p.screenshot({ path: `${shots}/main.png`, fullPage: true });

  // Edit: change the movie to NT$1,500.
  await p.locator('details[data-month="2026-12"] .items button', { hasText: '[test] 電影' }).click();
  assert.equal(await text(p, '#sheet-title'), '編輯');
  assert.equal(await p.inputValue('#f-amount'), '1200');
  await p.fill('#f-amount', '1500');
  if (shots) await p.screenshot({ path: `${shots}/edit.png` });
  await p.click('#f-save');
  await p.waitForSelector('#sheet', { state: 'hidden' });
  assert.equal(await text(p, '#balance'), 'NT$2,200');

  // Delete the coffee, with the confirm step.
  await p.locator('.items button', { hasText: '[test] 咖啡' }).click();
  await p.click('#f-delete');
  await p.click('#f-delete-no');
  assert.equal(await p.isVisible('#f-delete-yes'), false);
  await p.click('#f-delete'); await p.click('#f-delete-yes');
  await p.waitForSelector('#sheet', { state: 'hidden' });
  assert.equal(await text(p, '#balance'), 'NT$2,500');
  assert.equal(await p.locator('.items button', { hasText: '[test] 咖啡' }).count(), 0);

  // Reload: remembered on this phone.
  await p.reload();
  await p.waitForSelector('#main:not([hidden])');
  assert.equal(await text(p, '#balance'), 'NT$2,500');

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
  assert.equal(await text(q, '#balance'), 'NT$2,500');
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
  sql(`update public.pot_settings set passcode_hash = ${h} where id = 1; delete from public.pot_failed_tries; delete from public.pot_entries where note like '[test]%';`);
  if (!ok && errors.length) console.error('console errors:', errors);
}
