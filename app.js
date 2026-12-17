// 信封理財 — 十個信封理財法
(function () {
  'use strict';
  const VERSION = '0.4.1';
  const KEY = 'envelope-budget';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => fmt(new Date());
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const money = n => '$' + Math.round(n).toLocaleString('zh-TW');
  const thisYm = () => today().slice(0, 7);
  const shiftYm = (ym, n) => { const [y, m] = ym.split('-').map(Number); return fmt(new Date(y, m - 1 + n, 1)).slice(0, 7); };
  const ymLabel = ym => `${+ym.slice(0, 4)} 年 ${+ym.slice(5)} 月`;
  const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return fmt(new Date(y, m, 0)); };

  // 十個信封：[預設名稱, 建議比例 %, 說明]；第 10 個是儲蓄（記的是「存入」，不算花費）
  const ENVS = [
    ['食物', 20, '買菜、外食、咖啡飲料'], ['交通', 8, '通勤、油資、停車'], ['水電帳單', 7, '電費、水費、瓦斯、網路'],
    ['居住', 25, '房租或房貸'], ['娛樂社交', 5, '聚餐、電影、休閒'], ['治裝日用', 5, '衣物、保養、日用品'],
    ['教育進修', 5, '課程、書籍、子女教育'], ['醫療保險', 5, '看診、藥品、保費'], ['雜支稅金', 5, '紅包、突發開銷、稅費'],
    ['儲蓄', 15, '每月固定存下的緊急預備金'],
  ];
  const ENV_IDS = ENVS.map((_, i) => 'e' + (i + 1));
  const SAVE_ENV = 'e10';

  // 內建常見品項 → 信封；品項名稱包含這些字就自動歸類（使用者記過的優先）
  const DEFAULT_ITEMS = {
    e1: '早餐、午餐、晚餐、宵夜、便當、外食、外送、Uber Eats、foodpanda、咖啡、飲料、手搖、買菜、菜市場、超市、全聯、水果、零食、麵包、米、肉、牛奶',
    e2: '捷運、公車、高鐵、台鐵、火車、計程車、Uber、加油、油錢、停車、過路費、eTag、悠遊卡、機車、保養車、洗車',
    e3: '電費、水費、瓦斯、網路、電話費、手機費、月租費、第四台',
    e4: '房租、房貸、管理費、修繕、家具、家電',
    e5: '電影、聚餐、唱歌、KTV、旅遊、旅行、住宿、遊戲、訂閱、Netflix、Spotify、門票',
    e6: '衣服、褲子、鞋、包包、保養品、化妝品、衛生紙、洗髮精、沐浴乳、洗衣精、日用品、剪髮、美髮',
    e7: '書、課程、學費、補習、文具、講座',
    e8: '看診、掛號、診所、醫院、藥、保費、保險、牙醫、健檢、眼鏡',
    e9: '紅包、禮金、禮物、稅、罰單、捐款、奉獻、什一、手續費',
    e10: '存款、定存、儲蓄、存錢',
  };
  const BUILTIN_ITEMS = Object.entries(DEFAULT_ITEMS).flatMap(([id, s]) => s.split('、').map(k => [k, id]));

  // ---------- 資料 ----------
  // { income, incomes: [{ name, amount }], envelopes: [{ id, name, amount }], months: { 'YYYY-MM': { income, incomes, alloc: { e1: 金額 } } },
  //   tx: [{ id, date, env, amount, note }]（note 就是品項名稱）, items: { 品項: 信封 id }（記過的品項自動歸類） }
  // income 是 incomes 的加總；舊資料只有 income 時當成一筆「收入」
  function normIncomes(list, income) {
    const a = Array.isArray(list) ? list.map(x => ({ name: String((x && x.name) || '').trim(), amount: +(x && x.amount) || 0 })).filter(x => x.amount > 0) : [];
    return a.length || !(+income > 0) ? a : [{ name: '收入', amount: +income }];
  }
  const sumIncomes = list => list.reduce((s, x) => s + x.amount, 0);
  function normBudget(b) {
    b = b && typeof b === 'object' ? b : {};
    const old = Array.isArray(b.envelopes) ? b.envelopes : [];
    const incomes = normIncomes(b.incomes, b.income);
    const months = b.months && typeof b.months === 'object' ? b.months : {};
    Object.values(months).forEach(m => { if (m && typeof m === 'object') { m.incomes = normIncomes(m.incomes, m.income); m.income = sumIncomes(m.incomes); } });
    return {
      income: sumIncomes(incomes),
      incomes,
      envelopes: ENV_IDS.map((id, i) => { const o = old.find(e => e.id === id) || {}; return { id, name: o.name || ENVS[i][0], amount: +o.amount || 0 }; }),
      months,
      tx: Array.isArray(b.tx) ? b.tx : [],
      items: b.items && typeof b.items === 'object' ? Object.fromEntries(Object.entries(b.items).filter(([, id]) => ENV_IDS.includes(id))) : {},
    };
  }
  let data;
  try { data = normBudget(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { data = normBudget(null); }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { toast('儲存失敗：' + e.message); }
    renderAll();
  }
  const envName = id => (data.envelopes.find(e => e.id === id) || {}).name || id;

  // 品項自動歸類：記過的完全相同 → 內建完全相同 → 名稱包含的關鍵字（記過的、內建的，取最長的）
  const itemKey = s => String(s || '').trim().toLowerCase();
  function guessEnv(item) {
    const k = itemKey(item);
    if (!k) return null;
    const learned = Object.entries(data.items).map(([n, id]) => [itemKey(n), id]);
    const all = [...learned, ...BUILTIN_ITEMS.map(([n, id]) => [itemKey(n), id])];
    const exact = all.find(([n]) => n === k);
    if (exact) return exact[1];
    let best = null;
    for (const [n, id] of all) if (n && k.includes(n) && (!best || n.length > best[0].length)) best = [n, id];
    return best && best[1];
  }

  // ---------- 提示 / 復原 ----------
  let toastTimer, undoFn = null;
  function toast(msg, undo) {
    $('#toastMsg').textContent = msg;
    undoFn = undo || null;
    $('#toastUndo').hidden = !undo;
    $('#toast').classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('#toast').classList.remove('show'); undoFn = null; }, undo ? 5000 : 2500);
  }
  $('#toastUndo').addEventListener('click', () => { if (undoFn) undoFn(); undoFn = null; $('#toast').classList.remove('show'); });
  function withUndo(msg, fn) {
    const before = JSON.stringify(data);
    fn();
    save();
    toast(msg, () => { data = JSON.parse(before); setupDirty = false; save(); toast('已復原'); });
  }

  // ---------- 頁面切換 ----------
  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => showPage(b.dataset.page)));
  function showPage(id) {
    document.querySelectorAll('main > section').forEach(s => { s.hidden = s.id !== id; });
    document.querySelectorAll('nav button').forEach(b => {
      if (b.dataset.page === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
  }

  // ---------- 月份與統計 ----------
  let viewYm = thisYm(), openEnv = null, setupDirty = false;

  // 某月的預算：有快照用快照，沒有就用目前的設定
  function monthPlan(ym) {
    const s = data.months[ym];
    if (s) return s;
    return { income: data.income, incomes: data.incomes, alloc: Object.fromEntries(data.envelopes.map(e => [e.id, e.amount])) };
  }
  function pinMonth(ym) { if (!data.months[ym]) data.months[ym] = JSON.parse(JSON.stringify(monthPlan(ym))); }
  function monthStats(ym) {
    const plan = monthPlan(ym), tx = data.tx.filter(t => t.date.slice(0, 7) === ym);
    const spent = Object.fromEntries(ENV_IDS.map(id => [id, 0]));
    tx.forEach(t => { if (t.env in spent) spent[t.env] += t.amount; });
    return { plan, tx, spent };
  }
  // 這個月已經過了多少（0~1），用來畫進度線、判斷花太快
  function monthElapsed(ym) {
    const cur = thisYm();
    if (ym < cur) return 1;
    if (ym > cur) return 0;
    return new Date().getDate() / +lastDay(ym).slice(8);
  }
  function envState(id, budget, spent, elapsed) {
    if (id === SAVE_ENV) return 'save';
    if (spent > budget) return 'over';
    if (budget > 0 && (spent >= budget * 0.9 || (elapsed < 1 && spent / budget > elapsed + 0.15))) return 'warn';
    return '';
  }
  const spendIds = ENV_IDS.filter(id => id !== SAVE_ENV);

  // ---------- 畫面 ----------
  function renderHead() {
    const { plan, spent } = monthStats(thisYm());
    const bud = spendIds.reduce((s, id) => s + (plan.alloc[id] || 0), 0), used = spendIds.reduce((s, id) => s + spent[id], 0);
    const overs = spendIds.filter(id => spent[id] > (plan.alloc[id] || 0)).length;
    $('#headSum').innerHTML = bud ? `本月還能花 <b class="${used > bud ? 'over' : ''}">${money(bud - used)}</b>` + (overs ? `<br><b class="over">${overs} 個信封超支</b>` : '') : '';
  }

  function renderBudget() {
    const ym = viewYm, { plan, spent } = monthStats(ym), el = monthElapsed(ym);
    $('#bMonth').textContent = ymLabel(ym) + (ym === thisYm() ? '' : ym < thisYm() ? '（已過）' : '（未來）');
    const alloc = ENV_IDS.reduce((s, id) => s + (plan.alloc[id] || 0), 0);
    const used = spendIds.reduce((s, id) => s + spent[id], 0);
    const budgetSpend = spendIds.reduce((s, id) => s + (plan.alloc[id] || 0), 0);
    $('#bSum').innerHTML = plan.income || alloc
      ? `<span>收入 <b>${money(plan.income)}</b></span><span>花費 <b>${money(used)}</b> / ${money(budgetSpend)}</span><span>已存 <b>${money(spent[SAVE_ENV])}</b></span>` +
        (plan.income > alloc ? `<span>未分配 <b>${money(plan.income - alloc)}</b></span>` : '')
      : '<span>還沒設定收入，先到「分配」把收入分進 10 個信封</span>';

    $('#bEnvs').innerHTML = '<h2>信封</h2>' + data.envelopes.map((e, i) => {
      const bud = plan.alloc[e.id] || 0, sp = spent[e.id], st = envState(e.id, bud, sp, el);
      const pct = bud > 0 ? Math.min(100, sp / bud * 100) : (sp > 0 ? 100 : 0);
      let right;
      if (e.id === SAVE_ENV) right = `已存 ${money(sp)} / ${money(bud)}`;
      else if (sp > bud) right = `超支 ${money(sp - bud)}`;
      else right = `剩 ${money(bud - sp)} / ${money(bud)}`;
      const txs = openEnv === e.id ? monthStats(ym).tx.filter(t => t.env === e.id).sort((a, b) => b.date.localeCompare(a.date)) : null;
      return `<div class="env" data-env="${e.id}">
        <div class="top"><span class="grow"><b>${esc(e.name)}</b> <span class="muted" style="font-size:12px">${esc(ENVS[i][2])}</span></span>
          <span class="money ${st}">${right}</span></div>
        <div class="bar ${st}"><i style="width:${pct}%"></i>${el > 0 && el < 1 && e.id !== SAVE_ENV && bud > 0 ? `<b style="left:${el * 100}%" title="本月已過 ${Math.round(el * 100)}%"></b>` : ''}</div>
        ${txs ? `<ul class="txs">${txs.length ? txs.map(t => `<li><span class="muted">${t.date.slice(5).replace('-', '/')}</span><span class="grow">${esc(t.note || '')}</span><span>${money(t.amount)}</span><button data-del="${t.id}" aria-label="刪除這筆">刪除</button></li>`).join('') : '<li class="muted">這個月還沒有紀錄</li>'}</ul>` : ''}
      </div>`;
    }).join('');

    renderReview();
    renderWarn();
  }

  // 月底檢討：看已過的月份就檢討那個月；看本月時檢討上個月
  function renderReview() {
    const ym = viewYm < thisYm() ? viewYm : shiftYm(viewYm, -1);
    const { plan, tx, spent } = monthStats(ym);
    const box = $('#bReview');
    if (!tx.length) { box.hidden = true; return; }
    const lines = [], idle = [];
    let over = 0;
    for (const e of data.envelopes) {
      const bud = plan.alloc[e.id] || 0, sp = spent[e.id];
      if (e.id === SAVE_ENV) {
        if (bud > 0) lines.push(sp >= bud ? `✅ <b>${esc(e.name)}</b> 達標，存了 ${money(sp)}` : `⚠️ <b>${esc(e.name)}</b> 存了 ${money(sp)}，差 ${money(bud - sp)} 達標`);
        continue;
      }
      if (!sp) { if (bud > 0) idle.push(esc(e.name)); continue; }
      if (sp > bud) { over++; lines.push(`🔺 <b>${esc(e.name)}</b> 超支 ${money(sp - bud)}（預算 ${money(bud)}）→ 下月調高，或從剩比較多的信封移過來`); }
      else if (bud > 0 && bud - sp >= bud * 0.3) lines.push(`🔻 <b>${esc(e.name)}</b> 剩 ${money(bud - sp)}（只用了 ${Math.round(sp / bud * 100)}%）→ 下月可調低，多的放進儲蓄`);
    }
    if (idle.length) lines.push(`⚪ 沒有記帳：${idle.join('、')}（沒用到就可以調低，或記得補記）`);
    if (!over) lines.unshift('👍 沒有信封超支');
    box.hidden = false;
    box.innerHTML = `<h2>${ymLabel(ym)} 檢討</h2><ul style="padding-left:18px;margin:0;line-height:1.7">${lines.map(l => `<li>${l}</li>`).join('')}</ul>
      <p class="muted" style="margin-bottom:0">到「分配」調整金額，從這個月起生效。</p>`;
  }

  // 記帳區：選信封、打金額時即時提示還剩多少
  function renderWarn() {
    const id = $('#bEnv').value, date = $('#bDate').value || today(), ym = date.slice(0, 7);
    if (!id) return;
    const { plan, spent } = monthStats(ym), bud = plan.alloc[id] || 0, sp = spent[id];
    const amt = parseFloat($('#bAmt').value) || 0, name = envName(id), w = $('#bWarn');
    w.className = 'grow muted';
    if (id === SAVE_ENV) { w.textContent = `${name}已存 ${money(sp)} / 目標 ${money(bud)}`; return; }
    if (sp + amt > bud) { w.className = 'grow warnline'; w.textContent = sp > bud ? `${name}已經超支 ${money(sp - bud)}，這個月先停手` : `記完會超支 ${money(sp + amt - bud)}，信封空了就先停`; }
    else w.textContent = `${name}這個月還剩 ${money(bud - sp)}` + (amt ? `，記完剩 ${money(bud - sp - amt)}` : '');
  }

  function renderAll() {
    [...$('#bEnv').options].forEach(o => { o.textContent = envName(o.value); });
    renderHead();
    renderBudget();
    renderItems();
    if (!setupDirty) renderSetup();
  }

  // ---------- 記帳 ----------
  $('#bEnv').innerHTML = ENV_IDS.map(id => `<option value="${id}"></option>`).join('');
  // autoDate：自動填的日期（使用者沒改過就跟著換日更新）；shownYm：上次看到的「本月」
  let autoDate = '', shownYm = thisYm();
  function resetDate() { $('#bDate').value = autoDate = viewYm === thisYm() ? today() : viewYm < thisYm() ? lastDay(viewYm) : viewYm + '-01'; }
  // 分頁開著過了午夜：正在看本月就跟著換到新的月份；日期沒手動改過就換成今天
  function checkNewDay() {
    const cur = thisYm();
    let changed = false;
    if (cur !== shownYm) { if (viewYm === shownYm) { viewYm = cur; openEnv = null; } shownYm = cur; changed = true; }
    if ($('#bDate').value === autoDate) {
      const before = autoDate;
      resetDate();
      if (autoDate !== before) changed = true;
    }
    if (changed) renderAll();
  }
  setInterval(checkNewDay, 60000);
  window.addEventListener('focus', checkNewDay);
  function goMonth(n) { viewYm = shiftYm(viewYm, n); openEnv = null; setupDirty = false; resetDate(); renderAll(); }
  ['#bEnv', '#bAmt', '#bDate'].forEach(s => $(s).addEventListener('input', renderWarn));
  // 打品項 → 自動選信封（手動改過信封就不再自動蓋掉，直到品項清空）
  let envPicked = false;
  $('#bEnv').addEventListener('input', () => { envPicked = true; $('#bAuto').textContent = ''; });
  $('#bNote').addEventListener('input', () => {
    const item = $('#bNote').value;
    if (!item.trim()) { envPicked = false; $('#bAuto').textContent = ''; return; }
    if (envPicked) return;
    const id = guessEnv(item);
    if (id) { $('#bEnv').value = id; $('#bAuto').textContent = '自動歸到「' + envName(id) + '」，不對可以改'; }
    else $('#bAuto').textContent = '新品項，請選信封，下次會自動歸類';
    renderWarn();
  });
  $('#bPrev').addEventListener('click', () => goMonth(-1));
  $('#bNext').addEventListener('click', () => goMonth(1));
  $('#bAdd').addEventListener('click', () => {
    const id = $('#bEnv').value, amt = parseFloat($('#bAmt').value), date = $('#bDate').value || today();
    if (!(amt > 0)) { toast('請輸入金額'); $('#bAmt').focus(); return; }
    const ym = date.slice(0, 7), name = envName(id);
    const { plan, spent } = monthStats(ym), after = spent[id] + amt, bud = plan.alloc[id] || 0;
    const msg = `${name} 記了 ${money(amt)}` + (id !== SAVE_ENV && after > bud ? `，超支 ${money(after - bud)}，這個月先停手` : '');
    const item = $('#bNote').value.trim();
    withUndo(msg, () => {
      pinMonth(ym);
      data.tx.push({ id: uid(), date, env: id, amount: amt, note: item });
      if (item) data.items[item] = id; // 記住這個品項歸在哪個信封
    });
    $('#bAmt').value = ''; $('#bNote').value = ''; $('#bAuto').textContent = ''; envPicked = false;
    renderWarn();
  });
  $('#bEnvs').addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      const t = data.tx.find(x => x.id === del.dataset.del);
      if (t) withUndo(`已刪除 ${envName(t.env)} ${money(t.amount)}`, () => { data.tx = data.tx.filter(x => x !== t); });
      return;
    }
    const row = e.target.closest('.env');
    if (!row) return;
    openEnv = openEnv === row.dataset.env ? null : row.dataset.env;
    $('#bEnv').value = row.dataset.env;
    renderBudget();
  });

  // ---------- 分配 ----------
  function renderSetup() {
    const plan = monthPlan(viewYm);
    $('#setupTitle').textContent = `收入與信封分配（${ymLabel(viewYm)}起）`;
    const list = plan.incomes && plan.incomes.length ? plan.incomes : [{ name: '薪水', amount: '' }];
    $('#bIncomes').innerHTML = '';
    list.forEach(x => addIncomeRow(x.name, x.amount));
    $('#bSetupTable').innerHTML = '<tr><th>信封</th><th class="num">金額</th><th class="num">比例</th></tr>' +
      data.envelopes.map(e => `<tr><td><input data-name="${e.id}" value="${esc(e.name)}" aria-label="信封名稱"></td>
        <td><input data-amt="${e.id}" type="number" inputmode="numeric" min="0" step="any" value="${plan.alloc[e.id] || ''}" aria-label="${esc(e.name)} 金額" style="text-align:right"></td>
        <td class="num" data-pct="${e.id}"></td></tr>`).join('');
    updateAllocMsg();
  }
  function addIncomeRow(name, amount) {
    const row = document.createElement('div');
    row.className = 'row income';
    row.innerHTML = `<input data-iname class="grow" value="${esc(name)}" placeholder="來源（薪水、獎金、兼職…）" aria-label="收入來源">
      <input data-iamt type="number" inputmode="numeric" min="0" step="any" value="${amount || ''}" placeholder="金額" aria-label="收入金額" style="width:120px;text-align:right">
      <button data-idel aria-label="刪除這筆收入">✕</button>`;
    $('#bIncomes').appendChild(row);
    return row;
  }
  function incomeValues() {
    return [...document.querySelectorAll('#bIncomes .income')]
      .map(r => ({ name: r.querySelector('[data-iname]').value.trim(), amount: parseFloat(r.querySelector('[data-iamt]').value) || 0 }))
      .filter(x => x.amount > 0);
  }
  function setupValues() {
    const incomes = incomeValues(), income = sumIncomes(incomes);
    const alloc = Object.fromEntries(ENV_IDS.map(id => [id, parseFloat($(`[data-amt="${id}"]`).value) || 0]));
    return { income, incomes, alloc };
  }
  function updateAllocMsg() {
    const { income, alloc } = setupValues(), total = Object.values(alloc).reduce((a, b) => a + b, 0);
    ENV_IDS.forEach(id => { $(`[data-pct="${id}"]`).textContent = income ? Math.round(alloc[id] / income * 100) + '%' : ''; });
    $('#bIncomeTotal').textContent = money(income);
    const m = $('#bAllocMsg');
    m.className = 'muted';
    if (!income) m.textContent = `已分配 ${money(total)}`;
    else if (total > income) { m.className = 'warnline'; m.textContent = `分配 ${money(total)}，超出收入 ${money(total - income)}`; }
    else if (total < income) m.textContent = `已分配 ${money(total)}，還有 ${money(income - total)} 沒分配`;
    else m.textContent = `剛好分完 ${money(total)} 👍`;
  }
  $('#pageSetup').addEventListener('input', () => { setupDirty = true; updateAllocMsg(); });
  $('#bAddIncome').addEventListener('click', () => {
    setupDirty = true;
    addIncomeRow('', '').querySelector('[data-iname]').focus();
  });
  $('#bIncomes').addEventListener('click', e => {
    const del = e.target.closest('[data-idel]');
    if (!del) return;
    del.closest('.income').remove();
    if (!$('#bIncomes .income')) addIncomeRow('', '');
    setupDirty = true;
    updateAllocMsg();
  });
  $('#bSuggest').addEventListener('click', () => {
    const { income } = setupValues();
    if (!income) { toast('先填每月可用收入'); $('#bIncomes [data-iamt]').focus(); return; }
    let rest = income;
    ENV_IDS.forEach((id, i) => {
      // 取整到百元，零頭全部放進儲蓄
      const v = id === SAVE_ENV ? rest : Math.floor(income * ENVS[i][1] / 100 / 100) * 100;
      rest -= v;
      $(`[data-amt="${id}"]`).value = v;
    });
    setupDirty = true;
    updateAllocMsg();
  });
  $('#bSaveSetup').addEventListener('click', () => {
    const { income, incomes, alloc } = setupValues();
    setupDirty = false;
    withUndo('已儲存信封分配', () => {
      data.income = income;
      data.incomes = incomes;
      data.envelopes.forEach(e => { e.name = $(`[data-name="${e.id}"]`).value.trim() || e.name; e.amount = alloc[e.id]; });
      // 套用到正在看的月份，以及之後已建立的月份；之前的月份保留原本預算
      data.months[viewYm] = { income, incomes, alloc };
      Object.keys(data.months).forEach(k => { if (k > viewYm) data.months[k] = { income, incomes: incomes.map(x => ({ ...x })), alloc: { ...alloc } }; });
    });
  });

  // ---------- 設定：記住的品項 ----------
  function renderItems() {
    const names = Object.keys(data.items).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
    $('#itemList').innerHTML = names.length
      ? ENV_IDS.map(id => {
        const list = names.filter(n => data.items[n] === id);
        return list.length ? `<div class="items"><b>${esc(envName(id))}</b>${list.map(n => `<span class="chip">${esc(n)}<button data-forget="${esc(n)}" aria-label="忘記 ${esc(n)}">✕</button></span>`).join('')}</div>` : '';
      }).join('')
      : '<p class="muted" style="margin:0">還沒有。記帳時打品項名稱，就會記住它歸在哪個信封。</p>';
    $('#itemOptions').innerHTML = [...new Set([...names, ...BUILTIN_ITEMS.map(x => x[0])])].map(n => `<option value="${esc(n)}">`).join('');
  }
  $('#itemList').addEventListener('click', e => {
    const b = e.target.closest('[data-forget]');
    if (!b) return;
    const n = b.dataset.forget;
    withUndo(`已忘記「${n}」`, () => { delete data.items[n]; });
  });

  // ---------- 設定：備份 ----------
  $('#version').textContent = '信封理財 v' + VERSION;
  $('#headVer').textContent = 'v' + VERSION;
  const backupJson = () => JSON.stringify({ app: 'envelope-budget', version: VERSION, exportedAt: new Date().toISOString(), ...data }, null, 2);
  const backupName = () => `信封理財-${today()}.json`;
  function downloadBackup() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([backupJson()], { type: 'application/json' }));
    a.download = backupName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('#exportBtn').addEventListener('click', downloadBackup);
  // 選位置存：電腦 Chrome／Edge 跳出「另存新檔」；手機跳出分享選單（Google 雲端硬碟、LINE、Email…）；都不支援就直接下載
  $('#saveBtn').addEventListener('click', async () => {
    const json = backupJson(), name = backupName();
    if (window.showSaveFilePicker) {
      try {
        const h = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: '信封理財備份', accept: { 'application/json': ['.json'] } }] });
        const w = await h.createWritable();
        await w.write(json);
        await w.close();
        toast('已儲存備份：' + h.name);
        return;
      } catch (e) { if (e.name === 'AbortError') return; }
    }
    const file = new File([json], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    downloadBackup();
    toast('這個瀏覽器不能選位置，已存到「下載」資料夾');
  });
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!Array.isArray(d.envelopes) || !Array.isArray(d.tx)) throw new Error('不是信封理財的備份檔');
      if (!confirm(`匯入 ${d.tx.length} 筆紀錄？目前的資料會被取代。`)) return;
      setupDirty = false;
      withUndo('已匯入', () => { data = normBudget(d); });
    } catch (err) { toast('匯入失敗：' + err.message); }
  });
  $('#wipeBtn').addEventListener('click', () => {
    if (!confirm(`清空全部 ${data.tx.length} 筆紀錄和信封設定？`)) return;
    setupDirty = false;
    withUndo('已清空', () => { data = normBudget(null); });
  });

  // ---------- 啟動 ----------
  if ('serviceWorker' in navigator && !/[?&]smoke/.test(location.search)) {
    // 新版 service worker 接手時自動重新載入一次（第一次安裝不重載）
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkNewDay(); renderAll(); } });
  resetDate();
  renderAll();
  // 還沒設定收入 → 先到「分配」
  if (!data.income && !data.tx.length) showPage('pageSetup');
  if (location.hash === '#setup') showPage('pageSetup');
})();
