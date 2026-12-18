// 信封理財 — 支付方式與信用卡帳單（不碰畫面，瀏覽器與 Node 共用）
(function (root) {
  'use strict';
  // { id, name, kind, at, close, due, link, hidden }：kind 是 cash（現金、轉帳）／card（信用卡）／wallet（行動支付）
  // close 結帳日、due 扣款日（信用卡才有）；link 行動支付扣哪張卡；at 最後修改時間，兩台都改過時用比較新的
  const DEFAULTS = [
    { id: 'p1', name: '現金', kind: 'cash', at: 0 }, { id: 'p2', name: 'LINE Pay', kind: 'wallet', at: 0 },
    { id: 'p3', name: 'Google Pay', kind: 'wallet', at: 0 }, { id: 'p4', name: '轉帳', kind: 'cash', at: 0 },
  ];
  const day = n => { n = Math.floor(+n); return n >= 1 && n <= 31 ? n : 0; };
  const rank = p => p.id === 'p1' ? 0 : p.kind === 'card' ? 1 : p.kind === 'wallet' ? 2 : 3;
  // 合併兩份：同一個 id 用比較新的；一律照同樣的格式和順序，比對才不會一直不一樣
  function mergePays(a, b) {
    const m = new Map(DEFAULTS.map(p => [p.id, p]));
    for (const p of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
      if (!p || !/^(p[1-4]|y[a-z0-9]+)$/i.test(p.id)) continue;
      const old = m.get(p.id), at = +p.at || 0;
      if (old && at <= old.at) continue;
      const kind = ['card', 'wallet'].includes(p.kind) ? p.kind : 'cash';
      m.set(p.id, { id: p.id, name: String(p.name || '支付'), kind, at, ...(kind === 'card' ? { close: day(p.close), due: day(p.due) } : {}), ...(kind === 'wallet' && p.link ? { link: String(p.link) } : {}), ...(p.hidden ? { hidden: true } : {}) });
    }
    return [...m.values()].sort((x, y) => rank(x) - rank(y) || (x.id < y.id ? -1 : 1));
  }
  const normPays = list => mergePays(list);

  // ---------- 信用卡帳單（日期都是 'YYYY-MM-DD'） ----------
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  // 某月（m 從 0 起，可以超出範圍）的第 n 天；沒有那一天就用月底
  const dayIn = (y, m, n) => ymd(new Date(y, m, Math.min(n, new Date(y, m + 1, 0).getDate())));
  // 在 y 年 m 月結帳的那一期：{ start, end, due }；扣款日的數字比結帳日大就是同一個月，不然是下個月
  function cycle(card, y, m) {
    const prev = dayIn(y, m - 1, card.close).split('-').map(Number);
    return { start: ymd(new Date(prev[0], prev[1] - 1, prev[2] + 1)), end: dayIn(y, m, card.close), due: dayIn(y, card.due > card.close ? m : m + 1, card.due) };
  }
  // 還沒扣款的每一期（已結帳的在前，最後一期是正在刷的）：{ start, end, due, open, sum, tx }
  function bills(card, pays, tx, today) {
    if (!card.close || !card.due) return [];
    const ids = new Set(pays.filter(p => p.id === card.id || p.link === card.id).map(p => p.id));
    const mine = tx.filter(t => ids.has(t.pay)), [y, m] = today.split('-').map(Number), out = [];
    for (let i = -2; i <= 1; i++) {
      const c = cycle(card, y, m - 1 + i);
      if (c.due < today || c.start > today) continue;
      const list = mine.filter(t => t.date >= c.start && t.date <= c.end);
      out.push({ ...c, open: c.end >= today, tx: list, sum: list.reduce((s, t) => s + t.amount, 0) });
    }
    return out;
  }
  const api = { DEFAULTS, normPays, mergePays, cycle, bills };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EnvelopePay = api;
})(this);
