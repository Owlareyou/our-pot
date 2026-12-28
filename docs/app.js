import { SUPABASE_URL, SUPABASE_KEY, START_MONTH, TOPUP_AMOUNT } from './config.js';
import { buildMonths, balance, money, monthLabel, todayTaipei, addMonths } from './ledger.js';

const KEY = 'ourpot.passcode';
const $ = (id) => document.getElementById(id);
let code = localStorage.getItem(KEY);
let entries = [];
let editing = null; // entry being edited, or null for a new one

const MESSAGES = {
  bad: '密碼不對，請再試一次。',
  locked: '密碼錯太多次，請 10 分鐘後再試。',
  too_short: '密碼至少要 4 個字元。',
  already_set: '密碼已經設定過了，請輸入密碼。',
  invalid: '請確認金額和日期。',
  not_found: '這筆資料已經被刪除了。',
  network: '連線失敗，請檢查網路後再試一次。',
};

async function rpc(fn, body = {}) {
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch { return { error: 'network' }; }
  if (!r.ok) return { error: 'network' };
  return r.json();
}

function show(id) {
  for (const s of ['loading', 'gate', 'main']) $(s).hidden = s !== id;
}

// ---------- passcode screens ----------
let gateMode = 'unlock';
function showGate(mode, err = '') {
  gateMode = mode;
  const setup = mode === 'setup';
  $('gate-intro').textContent = setup
    ? '第一次使用：請設定一組共用密碼。之後每支手機第一次打開時輸入一次，就會記住。'
    : '請輸入密碼。這台裝置之後會記住，不用每次輸入。';
  $('code2-wrap').hidden = !setup;
  $('code2').required = setup;
  $('code1').autocomplete = setup ? 'new-password' : 'current-password';
  $('gate-btn').textContent = setup ? '設定密碼' : '開啟';
  $('gate-error').textContent = err;
  $('code1').value = ''; $('code2').value = '';
  show('gate');
}

$('gate-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const c1 = $('code1').value;
  if (gateMode === 'setup' && c1 !== $('code2').value) {
    $('gate-error').textContent = '兩次輸入的密碼不一樣。';
    return;
  }
  $('gate-btn').disabled = true;
  const res = await rpc(gateMode === 'setup' ? 'pot_setup' : 'pot_list', { p: c1 });
  $('gate-btn').disabled = false;
  if (res.error === 'already_set') return showGate('unlock', MESSAGES.already_set);
  if (res.error) { $('gate-error').textContent = MESSAGES[res.error] || MESSAGES.network; return; }
  code = c1;
  localStorage.setItem(KEY, code);
  entries = res.entries;
  render();
});

$('logout').addEventListener('click', () => {
  localStorage.removeItem(KEY);
  code = null; entries = [];
  showGate('unlock');
});

// ---------- main view ----------
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function render() {
  const total = balance(entries);
  $('balance').textContent = money(total);
  $('balance').classList.toggle('neg', total < 0);
  $('main-error').textContent = '';
  const today = todayTaipei();
  const months = buildMonths(entries, START_MONTH, today.slice(0, 7)).reverse();
  const box = $('months');
  box.replaceChildren();
  const recent = addMonths(today.slice(0, 7), -1);
  for (const m of months) {
    const card = el('details', 'month');
    card.open = m.month >= recent;
    card.dataset.month = m.month;
    const sum = el('summary');
    const h = el('h2');
    h.append(el('span', '', monthLabel(m.month)), el('span', 'left', '剩 ' + money(m.left)));
    sum.append(h);
    const dl = el('dl', 'sum');
    for (const [k, v] of [['上月結餘', money(m.carried)], ['存入', money(m.topups)], ['支出', money(m.expenses)]]) {
      const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); dl.append(d);
    }
    sum.append(dl);
    card.append(sum);
    if (!m.items.length) card.append(el('p', 'empty', '這個月沒有紀錄。'));
    const ul = el('ul', 'items');
    for (const it of m.items) {
      const li = el('li', it.kind === 'topup' ? 'in' : 'out');
      const b = el('button');
      b.type = 'button';
      const [, mm, dd] = it.date.split('-');
      b.append(
        el('span', 'd', `${+mm}/${+dd}`),
        el('span', 'n', it.note || (it.kind === 'topup' ? '存入' : '支出')),
        el('span', 'a', (it.kind === 'topup' ? '+' : '−') + money(it.amount)),
      );
      b.addEventListener('click', () => openSheet(it));
      li.append(b); ul.append(li);
    }
    card.append(ul);
    box.append(card);
  }
  show('main');
}

// ---------- add / edit sheet ----------
function setKind(kind) {
  document.querySelector(`input[name=kind][value=${kind}]`).checked = true;
}

function openSheet(entry, kind = 'expense') {
  editing = entry;
  $('sheet-title').textContent = entry ? '編輯' : kind === 'topup' ? '新增存入' : '新增支出';
  setKind(entry ? entry.kind : kind);
  $('f-amount').value = entry ? entry.amount : kind === 'topup' ? TOPUP_AMOUNT : '';
  $('f-date').value = entry ? entry.date : todayTaipei();
  $('f-note').value = entry ? entry.note : kind === 'topup' ? '一人 2,000' : '';
  $('sheet-error').textContent = '';
  $('delete-zone').hidden = !entry;
  $('f-delete').hidden = false;
  $('confirm-delete').hidden = true;
  $('sheet').hidden = false;
  if (!entry && kind === 'expense') $('f-amount').focus();
}
function closeSheet() { $('sheet').hidden = true; editing = null; }

$('add-expense').addEventListener('click', () => openSheet(null, 'expense'));
$('add-topup').addEventListener('click', () => openSheet(null, 'topup'));
$('f-cancel').addEventListener('click', closeSheet);
$('sheet').addEventListener('click', (ev) => { if (ev.target === $('sheet')) closeSheet(); });
document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('sheet').hidden) closeSheet(); });
$('f-delete').addEventListener('click', () => { $('f-delete').hidden = true; $('confirm-delete').hidden = false; });
$('f-delete-no').addEventListener('click', () => { $('f-delete').hidden = false; $('confirm-delete').hidden = true; });

async function afterWrite(res) {
  if (res.error === 'bad' || res.error === 'unset') {
    closeSheet(); localStorage.removeItem(KEY);
    return showGate(res.error === 'unset' ? 'setup' : 'unlock', res.error === 'bad' ? '密碼已經變更，請重新輸入。' : '');
  }
  if (res.error) { $('sheet-error').textContent = MESSAGES[res.error] || MESSAGES.network; return; }
  entries = res.entries;
  closeSheet();
  render();
}

$('entry-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const amount = Math.round(Number($('f-amount').value));
  const date = $('f-date').value;
  if (!(amount > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { $('sheet-error').textContent = MESSAGES.invalid; return; }
  $('f-save').disabled = true;
  const res = await rpc('pot_save', {
    p: code, entry_id: editing ? editing.id : null,
    kind: document.querySelector('input[name=kind]:checked').value,
    amount, entry_date: date, note: $('f-note').value.trim(),
  });
  $('f-save').disabled = false;
  afterWrite(res);
});

$('f-delete-yes').addEventListener('click', async () => {
  $('f-delete-yes').disabled = true;
  const res = await rpc('pot_delete', { p: code, entry_id: editing.id });
  $('f-delete-yes').disabled = false;
  afterWrite(res);
});

// Refresh when coming back to the page, so each phone sees the other's changes.
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !code || $('main').hidden || !$('sheet').hidden) return;
  const res = await rpc('pot_list', { p: code });
  if (res.entries) { entries = res.entries; render(); }
});

// ---------- start ----------
(async function start() {
  if (code) {
    const res = await rpc('pot_list', { p: code });
    if (res.entries) { entries = res.entries; return render(); }
    if (res.error === 'network' || res.error === 'locked') { show('gate'); showGate('unlock', MESSAGES[res.error]); return; }
    localStorage.removeItem(KEY); code = null;
  }
  const st = await rpc('pot_state');
  if (st.error) return showGate('unlock', MESSAGES.network);
  showGate(st.set ? 'unlock' : 'setup');
})();
