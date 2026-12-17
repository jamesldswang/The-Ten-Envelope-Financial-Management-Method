// 信封理財 — 十個信封理財法
(function () {
  'use strict';
  const VERSION = '0.7.0';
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
    e10: '存款、定存、儲蓄、存錢、投資、定期定額、ETF、基金、股票、債券、退休金',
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
      deleted: Array.isArray(b.deleted) ? b.deleted.filter(x => typeof x === 'string') : [], // 刪掉的紀錄 id（合併匯入時不會從另一台又冒出來）
      setupAt: +b.setupAt || 0, // 最後一次儲存分配的時間（合併匯入時用比較新的設定）
    };
  }
  let data;
  try { data = normBudget(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { data = normBudget(null); }
  let xlHandle = null, xlTimer, xlState = '', xlFailed = false; // 連結的 Excel 檔（見「設定：Excel 報表」）
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { toast('儲存失敗：' + e.message); }
    renderAll();
    scheduleExcel();
    scheduleSync();
  }
  const envName = id => (data.envelopes.find(e => e.id === id) || {}).name || id;

  // 品項自動歸類：記過的完全相同 → 內建完全相同 → 名稱包含的關鍵字（記過的、內建的，取最長的）
  const itemKey = s => String(s || '').trim().toLowerCase();
  function guessEnv(item, items) {
    const k = itemKey(item);
    if (!k) return null;
    const learned = Object.entries(items || data.items).map(([n, id]) => [itemKey(n), id]);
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
    $('#headSum').innerHTML = (bud ? `本月還能花 <b class="${used > bud ? 'over' : ''}">${money(bud - used)}</b>` + (overs ? `<br><b class="over">${overs} 個信封超支</b>` : '') : '') +
      (xlHandle && xlFailed ? `<br><button class="linkish" id="xlWarn">⚠ Excel 未更新</button>` : '') +
      (syncCfg && syncState.ok === false ? `<br><button class="linkish" id="syWarn">⚠ 未同步（點我重試）</button>` : '');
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
      if (t) withUndo(`已刪除 ${envName(t.env)} ${money(t.amount)}`, () => { data.tx = data.tx.filter(x => x !== t); data.deleted.push(t.id); });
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
      data.setupAt = Date.now();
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
  // 合併匯入：記帳紀錄取聯集（同一筆不重複，任一邊刪掉的就刪掉）；分配設定用比較新儲存的那邊；記住的品項合在一起（備份的優先）
  function mergeBudget(local, inc) {
    const out = JSON.parse(JSON.stringify(local));
    const deleted = new Set([...local.deleted, ...inc.deleted]);
    const ids = new Set(local.tx.map(t => t.id));
    let added = 0;
    for (const t of inc.tx) if (!ids.has(t.id)) { ids.add(t.id); out.tx.push(t); if (!deleted.has(t.id)) added++; }
    const removed = local.tx.filter(t => deleted.has(t.id)).length;
    out.tx = out.tx.filter(t => !deleted.has(t.id));
    out.deleted = [...deleted];
    const useInc = inc.setupAt >= local.setupAt;
    if (useInc) {
      out.income = inc.income; out.incomes = inc.incomes; out.envelopes = inc.envelopes; out.setupAt = inc.setupAt;
    }
    for (const k of new Set([...Object.keys(local.months), ...Object.keys(inc.months)])) {
      const a = local.months[k], b = inc.months[k];
      out.months[k] = JSON.parse(JSON.stringify(a && b ? (useInc ? b : a) : a || b));
    }
    out.items = { ...local.items, ...inc.items };
    return { out, added, removed, useInc };
  }
  let importMode = 'merge';
  $('#importBtn').addEventListener('click', () => { importMode = 'merge'; $('#importFile').click(); });
  $('#replaceBtn').addEventListener('click', () => { importMode = 'replace'; $('#importFile').click(); });
  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!Array.isArray(d.envelopes) || !Array.isArray(d.tx)) throw new Error('不是信封理財的備份檔');
      setupDirty = false;
      if (importMode === 'replace') {
        if (!confirm(`匯入 ${d.tx.length} 筆紀錄？目前的資料會被整個取代。`)) return;
        withUndo('已匯入（取代）', () => { data = normBudget(d); });
        return;
      }
      const r = mergeBudget(data, normBudget(d));
      withUndo(`合併完成：新增 ${r.added} 筆` + (r.removed ? `、刪除 ${r.removed} 筆` : '') + `，分配設定${r.useInc ? '用備份的' : '保留這裡的（比較新）'}`, () => { data = r.out; });
    } catch (err) { toast('匯入失敗：' + err.message); }
  });
  $('#wipeBtn').addEventListener('click', () => {
    if (!confirm(`清空全部 ${data.tx.length} 筆紀錄和信封設定？` + (syncCfg ? '\n已連 Google 試算表：試算表裡的紀錄也會一起刪掉。' : ''))) return;
    setupDirty = false;
    withUndo('已清空', () => { data = normBudget(null); });
  });

  // ---------- Google 試算表同步（apps-script.gs） ----------
  // 手機和電腦都讀寫同一份試算表。做法：base 是上次同步後試算表的狀態，把目前資料和 base 比對出變更（新增、修改、刪除、設定），
  // 送給 Apps Script 套用後，拿回試算表的最新完整狀態。記帳、刪除、復原、匯入都不用個別處理；沒網路時變更留著，連上再補傳。
  const SYNC_KEY = 'envelope-budget-sync', BASE_KEY = 'envelope-budget-base'; // 網址和密碼只存在這台，不會進備份檔
  const EMPTY_STATE = () => ({ settings: null, months: {}, items: {}, tx: [] });
  const clone = o => JSON.parse(JSON.stringify(o));
  const stable = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, x) => (a[x] = v[x], a), {}) : v);
  const canonTx = t => ({ id: String(t.id), date: String(t.date || ''), note: String(t.note || ''), env: String(t.env || ''), amount: +t.amount || 0 });
  const canonSettings = s => s ? {
    income: +s.income || 0,
    incomes: (s.incomes || []).map(x => ({ name: String(x.name || ''), amount: +x.amount || 0 })),
    envelopes: (s.envelopes || []).map(e => ({ id: String(e.id), name: String(e.name || ''), amount: +e.amount || 0 })),
    setupAt: +s.setupAt || 0,
  } : null;
  const canonState = S => ({ settings: canonSettings(S && S.settings), months: (S && S.months) || {}, items: (S && S.items) || {}, tx: ((S && S.tx) || []).map(canonTx) });
  const toShape = d => canonState({ settings: d, months: d.months, items: d.items, tx: d.tx });
  // 試算表的狀態 → App 的資料；在試算表補記、信封名稱對不上的，用品項自動歸類（之後同步會把歸好的信封寫回去）
  const fromShape = S => normBudget({
    ...(S.settings || {}), months: clone(S.months), items: clone(S.items),
    tx: S.tx.map(t => ({ ...t, env: ENV_IDS.includes(t.env) ? t.env : guessEnv(t.note, S.items) || 'e9' })),
  });
  function diffOps(base, cur) {
    const ops = [], old = new Map(base.tx.map(t => [t.id, t])), now = new Set();
    for (const t of cur.tx) { now.add(t.id); if (!old.has(t.id) || stable(old.get(t.id)) !== stable(t)) ops.push({ op: 'put', tx: t }); }
    for (const t of base.tx) if (!now.has(t.id)) ops.push({ op: 'del', id: t.id });
    if (stable(base.settings) !== stable(cur.settings)) ops.push({ op: 'settings', settings: cur.settings });
    const months = {};
    for (const k of Object.keys(cur.months)) if (stable(base.months[k]) !== stable(cur.months[k])) months[k] = cur.months[k];
    if (Object.keys(months).length) ops.push({ op: 'months', months, setupAt: cur.settings ? cur.settings.setupAt : 0 });
    for (const [n, id] of Object.entries(cur.items)) if (base.items[n] !== id) ops.push({ op: 'item', name: n, env: id });
    for (const n of Object.keys(base.items)) if (!(n in cur.items)) ops.push({ op: 'unitem', name: n });
    return ops;
  }
  // 和 apps-script.gs 的 applyOps_ 相同規則（同步途中又有變更時，在本機先疊上去）
  function applyOpsLocal(st, ops) {
    for (const op of ops) {
      if (op.op === 'put') { const i = st.tx.findIndex(x => x.id === op.tx.id); if (i >= 0) st.tx[i] = op.tx; else st.tx.push(op.tx); }
      else if (op.op === 'del') st.tx = st.tx.filter(x => x.id !== op.id);
      else if (op.op === 'settings') { if (!st.settings || op.settings.setupAt >= st.settings.setupAt) st.settings = op.settings; }
      else if (op.op === 'months') for (const k of Object.keys(op.months)) { if (!st.months[k] || op.setupAt >= (st.settings ? st.settings.setupAt : 0)) st.months[k] = op.months[k]; }
      else if (op.op === 'item') st.items[op.name] = op.env;
      else if (op.op === 'unitem') delete st.items[op.name];
    }
    return st;
  }

  let syncCfg = null, base = EMPTY_STATE();
  try { syncCfg = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); } catch {}
  try { base = canonState(JSON.parse(localStorage.getItem(BASE_KEY) || 'null')); } catch {}
  let syncing = false, syncAgain = false, syncTimer, syncState = { ok: null, msg: '' };
  const pendingOps = () => syncCfg ? diffOps(base, toShape(data)).length : 0;
  function scheduleSync(ms) {
    if (!syncCfg) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncNow(false), ms === undefined ? 800 : ms);
  }
  async function syncNow(interactive) {
    if (!syncCfg) return;
    if (syncing) { syncAgain = true; return; }
    syncing = true;
    renderSync();
    const sent = toShape(data), ops = diffOps(base, sent);
    try {
      let res;
      try { res = await fetch(syncCfg.url, { method: 'POST', body: JSON.stringify({ key: syncCfg.key, ops }) }); }
      catch { throw new Error('連不上試算表（沒有網路，或網址不對、部署時存取權沒選「所有人」）'); }
      let j;
      try { j = await res.json(); } catch { throw new Error('試算表回應看不懂（網址要是 Apps Script 部署的 …/exec）'); }
      if (!j.ok) throw new Error(j.error || '同步失敗');
      const S = canonState(j.state), nowShape = toShape(data);
      let next;
      if (stable(nowShape) !== stable(sent)) { next = fromShape(applyOpsLocal(clone(S), diffOps(sent, nowShape))); syncAgain = true; }
      else next = fromShape(S);
      base = S;
      if (diffOps(base, toShape(next)).length) syncAgain = true; // 在試算表補記的列歸好信封了，要寫回去
      const incoming = stable(toShape(next)) !== stable(nowShape);
      if (incoming) { data = next; undoFn = null; $('#toastUndo').hidden = true; } // 別台的變更進來了：舊的「復原」不能再用
      try { localStorage.setItem(KEY, JSON.stringify(data)); localStorage.setItem(BASE_KEY, JSON.stringify(base)); } catch {}
      syncState = { ok: true, msg: '已同步（' + new Date().toLocaleTimeString('zh-TW', { hour12: false }) + '）' };
      if (incoming) { renderAll(); scheduleExcel(); }
      if (interactive) toast(`已同步：上傳 ${ops.length} 項變更` + (incoming ? '，也收到試算表的更新' : ''));
    } catch (e) {
      syncState = { ok: false, msg: e.message };
      if (interactive) toast('同步失敗：' + e.message);
    } finally {
      syncing = false;
      renderSync();
      renderHead();
      if (syncAgain) { syncAgain = false; scheduleSync(300); }
    }
  }
  function renderSync() {
    const on = !!syncCfg;
    $('#syConnect').textContent = on ? '重新連線' : '連線';
    $('#syNow').hidden = $('#syOff').hidden = !on;
    if (on && document.activeElement !== $('#syUrl')) $('#syUrl').value = syncCfg.url;
    const st = $('#syStatus'), n = pendingOps();
    st.className = on && syncState.ok === false ? 'warnline' : 'muted';
    st.textContent = !on ? '還沒連線：資料只存在這台。'
      : syncing ? '同步中…'
      : syncState.ok === false ? `同步失敗：${syncState.msg}` + (n ? `。還有 ${n} 項變更存在這台，連上後會自動補傳。` : '')
      : (syncState.msg || '已連線') + (n ? `，還有 ${n} 項變更待上傳` : '');
  }
  $('#syConnect').addEventListener('click', () => {
    const url = $('#syUrl').value.trim(), key = $('#syKey').value;
    if (!/^https:\/\/\S+$/.test(url)) { toast('請貼上 Apps Script 部署的網址（https://script.google.com/macros/s/…/exec）'); $('#syUrl').focus(); return; }
    if (!key && !(syncCfg && syncCfg.url === url)) { toast('請輸入 Apps Script 裡設定的密碼'); $('#syKey').focus(); return; }
    // 換了網址（另一份試算表）就從頭比對：這台的資料全部上傳、合併
    if (!syncCfg || syncCfg.url !== url) base = EMPTY_STATE();
    syncCfg = { url, key: key || syncCfg.key };
    $('#syKey').value = '';
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(syncCfg)); localStorage.setItem(BASE_KEY, JSON.stringify(base)); } catch {}
    syncState = { ok: null, msg: '' };
    syncNow(true);
  });
  $('#syNow').addEventListener('click', () => syncNow(true));
  $('#syOff').addEventListener('click', () => {
    if (!confirm('中斷和試算表的同步？這台的資料會留著，試算表也不會被改。')) return;
    syncCfg = null; base = EMPTY_STATE(); syncState = { ok: null, msg: '' };
    try { localStorage.removeItem(SYNC_KEY); localStorage.removeItem(BASE_KEY); } catch {}
    renderSync(); renderHead();
    toast('已中斷同步');
  });
  $('#headSum').addEventListener('click', e => { if (e.target.closest('#syWarn')) syncNow(true); });
  window.addEventListener('online', () => scheduleSync(0));
  window.addEventListener('focus', () => scheduleSync(100));
  setInterval(() => { if (!document.hidden) scheduleSync(0); }, 120000);

  // ---------- 設定：Excel 報表（電腦 Chrome／Edge） ----------
  // 連結一個 .xlsx 檔後，每次資料變動就把整份報表重寫進去（App 是唯一記帳的地方，Excel 只拿來看）
  const fsSupported = typeof window.showSaveFilePicker === 'function' && typeof window.makeXlsx === 'function';
  const idb = (mode, fn) => new Promise((res, rej) => {
    const open = indexedDB.open('envelope-budget-fs', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', mode), req = fn(tx.objectStore('kv'));
      tx.oncomplete = () => { open.result.close(); res(req && req.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); rej(tx.error); };
    };
  });
  const SMOKE = /[?&]smoke/.test(location.search);
  const saveHandle = h => SMOKE ? Promise.resolve() : idb('readwrite', s => h ? s.put(h, 'excel') : s.delete('excel')).catch(() => {});

  function buildReport() {
    const S = window.XLSX_STYLE, cur = thisYm(), stamp = new Date().toLocaleString('zh-TW', { hour12: false });
    const years = new Set([cur.slice(0, 4)]);
    data.tx.forEach(t => years.add(t.date.slice(0, 4)));
    Object.keys(data.months).forEach(k => years.add(k.slice(0, 4)));
    const LABEL = 6, M0 = 7, TOTAL = 19; // F 欄標題、G~R 是 1~12 月、S 全年
    return [...years].sort().map(y => {
      const cells = [], put = (r, c, v, s) => cells.push([r, c, v, s]);
      put(1, 1, `${y} 年 信封理財`, S.title);
      put(1, 3, `App 自動產生的報表（更新：${stamp}）。每次記帳都會整份重寫，請在 App 記帳，不要在這裡改。`, S.note);

      // 左邊：記帳明細
      ['日期', '品項', '信封', '金額'].forEach((t, i) => put(3, 1 + i, t, S.head));
      data.tx.filter(t => t.date.startsWith(y)).sort((a, b) => a.date.localeCompare(b.date)).forEach((t, i) => {
        const [yy, mm, dd] = t.date.split('-').map(Number);
        put(4 + i, 1, new Date(yy, mm - 1, dd), S.date);
        put(4 + i, 2, t.note || '', S.text);
        put(4 + i, 3, envName(t.env), S.text);
        put(4 + i, 4, t.amount, S.money);
      });

      // 右邊：月份總表（只填已經開始用的月份）
      const months = Array.from({ length: 12 }, (_, i) => {
        const ym = `${y}-${pad(i + 1)}`;
        const used = ym <= cur && (data.months[ym] || ym === cur || data.tx.some(t => t.date.startsWith(ym)));
        return used ? monthStats(ym) : null;
      });
      const header = (r, title) => {
        put(r, LABEL, title, S.head);
        for (let i = 0; i < 12; i++) put(r, M0 + i, `${i + 1}月`, S.head);
        put(r, TOTAL, '全年', S.head);
      };
      const line = (r, label, valueOf, sub, redIfNeg) => {
        put(r, LABEL, label, sub ? S.subLabel : S.text);
        let total = 0;
        months.forEach((m, i) => {
          const v = m ? valueOf(m) : null;
          if (v !== null) total += v;
          put(r, M0 + i, v, sub ? S.subMoney : redIfNeg && v < 0 ? S.overMoney : S.money);
        });
        put(r, TOTAL, total, redIfNeg && total < 0 ? S.overMoney : S.subMoney);
      };
      let r = 3;
      header(r++, '收入');
      const incomeNames = [];
      months.forEach(m => m && (m.plan.incomes || []).forEach(x => { const n = x.name || '收入'; if (!incomeNames.includes(n)) incomeNames.push(n); }));
      incomeNames.forEach(n => line(r++, n, m => (m.plan.incomes || []).filter(x => (x.name || '收入') === n).reduce((s, x) => s + x.amount, 0)));
      line(r++, '收入合計', m => m.plan.income || 0, true);
      r++;
      header(r++, '預算');
      data.envelopes.forEach(e => line(r++, e.name, m => m.plan.alloc[e.id] || 0));
      line(r++, '可花預算（不含儲蓄）', m => spendIds.reduce((s, id) => s + (m.plan.alloc[id] || 0), 0), true);
      r++;
      header(r++, '花費（儲蓄＝已存）');
      data.envelopes.forEach(e => line(r++, e.name, m => m.spent[e.id]));
      line(r++, '花費合計（不含儲蓄）', m => spendIds.reduce((s, id) => s + m.spent[id], 0), true);
      r++;
      header(r++, '剩餘（紅色＝超支）');
      data.envelopes.forEach(e => e.id === SAVE_ENV
        ? line(r++, e.name + '（還差）', m => (m.plan.alloc[e.id] || 0) - m.spent[e.id])
        : line(r++, e.name, m => (m.plan.alloc[e.id] || 0) - m.spent[e.id], false, true));
      line(r++, '本月還能花', m => spendIds.reduce((s, id) => s + (m.plan.alloc[id] || 0) - m.spent[id], 0), true);
      put(r, LABEL, '儲蓄那一列：預算是目標，花費是已存，剩餘是還差多少（0 或負數＝達標）。', S.note);

      return { name: y, freezeRows: 3, cols: [11, 18, 11, 10, 3, 22, ...Array(12).fill(10), 11], cells };
    });
  }

  async function writeExcel(interactive) {
    if (!xlHandle) return;
    try {
      let perm = xlHandle.queryPermission ? await xlHandle.queryPermission({ mode: 'readwrite' }) : 'granted';
      if (perm !== 'granted' && xlHandle.requestPermission) perm = await xlHandle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') throw new Error('還沒允許編輯這個檔案，請按「立即更新」並選「允許」');
      const w = await xlHandle.createWritable();
      await w.write(window.makeXlsx(buildReport()));
      await w.close();
      xlFailed = false;
      xlState = `上次寫入：${new Date().toLocaleTimeString('zh-TW', { hour12: false })}`;
      if (interactive) toast('已更新 Excel：' + xlHandle.name);
    } catch (e) {
      const locked = e && (e.name === 'NoModificationAllowedError' || e.name === 'InvalidStateError' || /lock|in use|使用中/i.test(e.message));
      xlState = locked || !e.message ? '寫不進去：檔案可能正被 OpenOffice／Excel 開著，關掉後按「立即更新」或下次記帳會自動補寫'
        : e.name === 'SecurityError' || e.name === 'NotAllowedError' ? '還沒允許編輯這個檔案，請按「立即更新」並選「允許」'
        : '寫入失敗：' + e.message;
      // 自動寫入失敗不跳提示（會蓋掉「復原」），改在標題列顯示「Excel 未更新」
      if (interactive) toast('Excel ' + xlState);
      xlFailed = true;
    }
    renderExcel();
    renderHead();
  }
  function scheduleExcel() {
    if (!xlHandle) return;
    clearTimeout(xlTimer);
    xlTimer = setTimeout(() => writeExcel(false), 600);
  }
  function renderExcel() {
    $('#xlCard').hidden = false;
    $('#xlUnsupported').hidden = fsSupported;
    $('#xlControls').hidden = !fsSupported;
    if (!fsSupported) return;
    $('#xlLink').textContent = xlHandle ? '換一個檔案' : '連結 Excel 檔';
    $('#xlNow').hidden = $('#xlUnlink').hidden = !xlHandle;
    const st = $('#xlStatus');
    st.className = xlFailed ? 'warnline' : 'muted';
    st.textContent = xlHandle ? `已連結：${xlHandle.name}${xlState ? '。' + xlState : ''}` : '還沒連結。';
  }
  $('#xlLink').addEventListener('click', async () => {
    try {
      const h = await window.showSaveFilePicker({ suggestedName: '信封理財-App報表.xlsx', types: [{ description: 'Excel 活頁簿', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] });
      xlHandle = h; xlState = ''; xlFailed = false;
      await saveHandle(h);
      await writeExcel(true);
    } catch (e) { if (e.name !== 'AbortError') toast('連結失敗：' + e.message); }
  });
  $('#xlNow').addEventListener('click', () => writeExcel(true));
  // 標題列的「Excel 未更新」：按了就再寫一次
  $('#headSum').addEventListener('click', e => { if (e.target.closest('#xlWarn')) writeExcel(true); });
  $('#xlUnlink').addEventListener('click', async () => {
    xlHandle = null; xlState = ''; xlFailed = false;
    await saveHandle(null);
    renderExcel();
    toast('已取消連結（檔案還在，只是不再自動更新）');
  });
  if (fsSupported && !SMOKE) idb('readonly', s => s.get('excel')).then(h => { if (h) { xlHandle = h; renderExcel(); } }).catch(() => {});

  // ---------- 啟動 ----------
  if ('serviceWorker' in navigator && !/[?&]smoke/.test(location.search)) {
    // 新版 service worker 接手時自動重新載入一次（第一次安裝不重載）
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkNewDay(); renderAll(); scheduleSync(0); } });
  resetDate();
  renderAll();
  renderExcel();
  renderSync();
  if (syncCfg) syncNow(false);
  // 還沒設定收入 → 先到「分配」
  if (!data.income && !data.tx.length) showPage('pageSetup');
  if (location.hash === '#setup') showPage('pageSetup');
})();
