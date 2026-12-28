// Monthly math. Entries: { id, kind: 'topup' | 'expense', amount, date: 'YYYY-MM-DD', note }.

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

// Today's date in Taiwan, as YYYY-MM-DD.
export function todayTaipei(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(now);
}

// One row per month, oldest first, from startMonth (or the earliest entry) to
// thisMonth (or the latest entry). Months with no entries still appear.
export function buildMonths(entries, startMonth, thisMonth) {
  const ms = entries.map((e) => e.date.slice(0, 7));
  let first = startMonth, last = thisMonth;
  for (const m of ms) { if (m < first) first = m; if (m > last) last = m; }
  const rows = [];
  let carry = 0;
  for (let m = first; m <= last; m = addMonths(m, 1)) {
    const items = entries
      .filter((e) => e.date.slice(0, 7) === m)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
    const topups = sum(items.filter((e) => e.kind === 'topup'));
    const expenses = sum(items.filter((e) => e.kind === 'expense'));
    const end = carry + topups - expenses;
    rows.push({ month: m, carried: carry, topups, expenses, left: end, items });
    carry = end;
  }
  return rows;
}

export function balance(entries) {
  return entries.reduce((b, e) => b + (e.kind === 'topup' ? e.amount : -e.amount), 0);
}

function sum(list) { return list.reduce((s, e) => s + e.amount, 0); }

export function money(n) {
  return (n < 0 ? '-' : '') + 'NT$' + Math.abs(n).toLocaleString('en-US');
}

export function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${y} 年 ${m} 月`;
}
