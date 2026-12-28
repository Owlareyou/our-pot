// Live database checks with the public key, like the page would call.
// Keeps whatever passcode is set: it swaps in a test passcode, then puts the
// real hash back and removes only the entries it made (notes start "[test]").
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { SUPABASE_URL, SUPABASE_KEY } from '../docs/config.js';

const sql = (q) => JSON.parse(execFileSync('./scripts/sql.sh', ['-c', q], { encoding: 'utf8' }));
const H = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
const rpc = async (fn, body = {}) => {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: H, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const CODE = 'test-' + Math.random().toString(36).slice(2);
let savedHash = null, savedAt = null;

before(() => {
  const row = sql('select passcode_hash, set_at from public.pot_settings where id = 1')[0];
  savedHash = row.passcode_hash; savedAt = row.set_at;
  sql('update public.pot_settings set passcode_hash = null where id = 1; delete from public.pot_failed_tries;');
});
after(() => {
  const h = savedHash === null ? 'null' : `'${savedHash.replace(/'/g, "''")}'`;
  sql(`update public.pot_settings set passcode_hash = ${h}, set_at = ${savedAt === null ? 'null' : `'${savedAt}'`} where id = 1; delete from public.pot_failed_tries; delete from public.pot_entries where note like '[test]%';`);
});

test('tables are closed to the public key', async () => {
  for (const t of ['pot_entries', 'pot_settings', 'pot_failed_tries']) {
    const r = await fetch(`${SUPABASE_URL}/rest/v1/${t}?select=*`, { headers: H });
    assert.ok(r.status >= 400, `${t} answered ${r.status}`);
  }
  const c = await rpc('pot_check', { p: 'x' });
  assert.ok(c.status >= 400, 'pot_check must not be callable');
});

test('first run sets the passcode once', async () => {
  assert.deepEqual((await rpc('pot_state')).body, { set: false });
  assert.equal((await rpc('pot_list', { p: CODE })).body.error, 'unset');
  assert.equal((await rpc('pot_setup', { p: 'abc' })).body.error, 'too_short');
  assert.ok(Array.isArray((await rpc('pot_setup', { p: CODE })).body.entries));
  assert.deepEqual((await rpc('pot_state')).body, { set: true });
  assert.equal((await rpc('pot_setup', { p: 'another-one' })).body.error, 'already_set');
  const h = sql('select passcode_hash from public.pot_settings')[0].passcode_hash;
  assert.ok(h.startsWith('$2') && !h.includes(CODE), 'stored as a bcrypt hash');
});

test('add, edit and delete need the passcode', async () => {
  const bad = await rpc('pot_save', { p: 'wrong', entry_id: null, kind: 'expense', amount: 1, entry_date: '2026-12-01', note: '[test] x' });
  assert.equal(bad.body.error, 'bad');
  let r = await rpc('pot_save', { p: CODE, entry_id: null, kind: 'topup', amount: 4000, entry_date: '2026-12-02', note: '[test] 存入' });
  const mine = () => r.body.entries.filter((e) => e.note.startsWith('[test]'));
  assert.equal(mine().length, 1);
  r = await rpc('pot_save', { p: CODE, entry_id: null, kind: 'expense', amount: 350, entry_date: '2026-12-03', note: '[test] 電影' });
  const exp = mine().find((e) => e.kind === 'expense');
  assert.deepEqual({ ...exp, id: 0 }, { id: 0, kind: 'expense', amount: 350, date: '2026-12-03', note: '[test] 電影' });
  r = await rpc('pot_save', { p: CODE, entry_id: exp.id, kind: 'expense', amount: 420, entry_date: '2027-01-05', note: '[test] 電影 x2' });
  assert.equal(mine().find((e) => e.id === exp.id).amount, 420);
  assert.equal(mine().find((e) => e.id === exp.id).date, '2027-01-05');
  assert.equal((await rpc('pot_save', { p: CODE, entry_id: null, kind: 'gift', amount: 1, entry_date: '2026-12-01', note: '[test]' })).body.error, 'invalid');
  assert.equal((await rpc('pot_save', { p: CODE, entry_id: null, kind: 'expense', amount: 0, entry_date: '2026-12-01', note: '[test]' })).body.error, 'invalid');
  assert.equal((await rpc('pot_delete', { p: 'wrong', entry_id: exp.id })).body.error, 'bad');
  r = await rpc('pot_delete', { p: CODE, entry_id: exp.id });
  assert.equal(mine().length, 1);
  assert.equal((await rpc('pot_list', { p: CODE })).body.entries.filter((e) => e.note.startsWith('[test]')).length, 1);
});

test('ten wrong tries lock it for a while', async () => {
  sql('delete from public.pot_failed_tries');
  for (let i = 0; i < 10; i++) assert.equal((await rpc('pot_list', { p: 'nope' + i })).body.error, 'bad');
  assert.equal((await rpc('pot_list', { p: CODE })).body.error, 'locked');
  sql('delete from public.pot_failed_tries');
  assert.ok((await rpc('pot_list', { p: CODE })).body.entries);
});
