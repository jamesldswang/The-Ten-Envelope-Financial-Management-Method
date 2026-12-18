// 支付方式與信用卡帳單測試：node test/pay.test.js
const P = require('../pay.js'), assert = require('assert');
const A = { id: 'ya', name: '玉山', kind: 'card', close: 15, due: 5, at: 1 }, B = { id: 'yb', name: '國泰', kind: 'card', close: 5, due: 20, at: 1 }, Z = { id: 'yz', name: '月底', kind: 'card', close: 31, due: 15, at: 1 };
// 結帳日和扣款日：下個月扣、同一個月扣、月底結帳、跨年
assert.deepEqual(P.cycle(A, 2026, 11), { start: '2026-11-16', end: '2026-12-15', due: '2027-01-05' });
assert.deepEqual(P.cycle(B, 2026, 11), { start: '2026-11-06', end: '2026-12-05', due: '2026-12-20' });
assert.deepEqual(P.cycle(Z, 2026, 1), { start: '2026-02-01', end: '2026-02-28', due: '2026-03-15' });
assert.deepEqual(P.cycle(Z, 2026, 0), { start: '2026-01-01', end: '2026-01-31', due: '2026-02-15' });
assert.deepEqual(P.cycle({ ...A, close: 30 }, 2026, 2), { start: '2026-03-01', end: '2026-03-30', due: '2026-04-05' });
// 每一天都剛好屬於一期
for (const c of [A, B, Z, { ...A, close: 30, due: 30 }]) for (let m = 0; m < 24; m++) {
  const x = P.cycle(c, 2026, m), n = P.cycle(c, 2026, m + 1), d = new Date(x.end + 'T12:00'); d.setDate(d.getDate() + 1);
  assert.equal(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, 0)}-${String(d.getDate()).padStart(2, 0)}`, n.start); assert(x.due >= x.end);
}
// 帳單：結帳日當天算這一期、行動支付綁卡也算、現金不算、扣過的不列
const pays = P.normPays([A, B, { id: 'p2', name: 'LINE Pay', kind: 'wallet', link: 'ya', at: 2 }]);
const tx = [['ya', '2026-11-15', 1], ['ya', '2026-11-16', 10], ['p2', '2026-12-15', 100], ['ya', '2026-12-16', 1000], ['p1', '2026-12-16', 5], ['yb', '2026-12-16', 7]].map(([pay, date, amount]) => ({ pay, date, amount }));
const b = d => P.bills(pays.find(p => p.id === 'ya'), pays, tx, d).map(x => [x.due, x.sum, x.open]);
assert.deepEqual(b('2026-12-18'), [['2027-01-05', 110, false], ['2027-02-05', 1000, true]]);
assert.deepEqual(b('2026-12-05'), [['2026-12-05', 1, false], ['2027-01-05', 110, true]]); // 扣款當天還列著
assert.deepEqual(b('2026-12-15'), [['2027-01-05', 110, true]]);
assert.deepEqual(P.bills({ ...A, close: 0 }, pays, tx, '2026-12-18'), []);
// 合併：比較新的贏、順序固定、亂資料不收
assert.deepEqual(P.mergePays([{ ...A, name: '新', at: 9 }], [A]), P.mergePays([A], [{ ...A, name: '新', at: 9 }]));
assert.equal(P.mergePays([{ ...A, name: '新', at: 9 }], [A]).find(p => p.id === 'ya').name, '新');
assert.deepEqual(P.normPays([null, { id: '<x>' }, 5]).map(p => p.name), ['現金', 'LINE Pay', 'Google Pay', '轉帳']);
assert.deepEqual(P.normPays(pays), pays);
console.log('PAY OK');
