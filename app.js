// 信封理財 — 十個信封理財法
(function () {
  'use strict';
  const VERSION = '0.15.2';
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
  // 自己新增的信封：id 是 x 開頭，{ id, name, amount, type: 'save'（存錢型才有）, hidden: true（隱藏才有）}
  // 只會隱藏、不會真的刪掉：舊帳還要找得到信封，別台同步時也才知道是隱藏了，不是還沒收到
  const isCustom = e => /^x[a-z0-9]+$/i.test(e.id);
  // 預設多一個「什一奉獻」：和自己新增的信封一樣處理，不需要可以隱藏
  const TITHE = 'xtithe', isTithe = e => e.id === TITHE || (isCustom(e) && /奉獻|什一/.test(e.name));
  const normEnvs = list => {
    const old = (Array.isArray(list) ? list : []).filter(e => e && typeof e === 'object'), seen = new Set();
    const ten = ENV_IDS.map((id, i) => { const o = old.find(e => e.id === id) || {}; return { id, name: String(o.name || ENVS[i][0]), amount: +o.amount || 0 }; });
    const own = old.filter(e => isCustom(e) && !seen.has(e.id) && seen.add(e.id)).map(e => ({ id: e.id, name: String(e.name || '信封'), amount: e.hidden ? 0 : +e.amount || 0, ...(e.type === 'save' ? { type: 'save' } : {}), ...(e.hidden ? { hidden: true } : {}) }));
    // 順序：花費的（內建、自己新增）→ 儲蓄 → 自己新增的存錢型
    return [...ten.slice(0, 9), ...own.filter(e => e.type !== 'save'), ten[9], ...own.filter(e => e.type === 'save')];
  };
  // list 少了 other 裡自己新增的信封就補上（兩台各自新增時，不會因為用了其中一邊的分配就不見）
  const keepEnvs = (list, other) => normEnvs([...list, ...(other || []).filter(e => isCustom(e) && !list.some(x => x.id === e.id))]);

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
    e9: '紅包、禮金、禮物、稅、罰單、捐款、手續費',
    e10: '存款、定存、儲蓄、存錢、投資、定期定額、ETF、基金、股票、債券、退休金',
  };
  DEFAULT_ITEMS[TITHE] = '奉獻、什一奉獻、十一奉獻、什一';
  const BUILTIN_ITEMS = Object.entries(DEFAULT_ITEMS).flatMap(([id, s]) => s.split('、').map(k => [k, id]));

  // ---------- 資料 ----------
  // { income, incomes: [{ name, amount }], envelopes: [{ id, name, amount, type, hidden }], months: { 'YYYY-MM': { income, incomes, alloc: { e1: 金額 } } },
  //   pays: 支付方式（格式見 pay.js），tx: [{ id, date, env, amount, note, by, pay }]（note 就是品項名稱，by 是記帳人，可能沒有）, items: { 品項: 信封 id }（記過的品項自動歸類） }
  // income 是 incomes 的加總；舊資料只有 income 時當成一筆「收入」
  function normIncomes(list, income) {
    const a = Array.isArray(list) ? list.map(x => ({ name: String((x && x.name) || '').trim(), amount: +(x && x.amount) || 0 })).filter(x => x.amount > 0) : [];
    return a.length || !(+income > 0) ? a : [{ name: '收入', amount: +income }];
  }
  const sumIncomes = list => list.reduce((s, x) => s + x.amount, 0);
  function normBudget(b) {
    b = b && typeof b === 'object' ? b : {};
    const envelopes = normEnvs(b.envelopes), ids = envelopes.map(e => e.id);
    const incomes = normIncomes(b.incomes, b.income);
    const months = b.months && typeof b.months === 'object' ? b.months : {};
    Object.values(months).forEach(m => { if (m && typeof m === 'object') { m.incomes = normIncomes(m.incomes, m.income); m.income = sumIncomes(m.incomes); } });
    return {
      income: sumIncomes(incomes),
      incomes,
      envelopes,
      months,
      pays: EnvelopePay.normPays(b.pays),
      tx: Array.isArray(b.tx) ? b.tx : [],
      items: b.items && typeof b.items === 'object' ? Object.fromEntries(Object.entries(b.items).filter(([, id]) => ids.includes(id))) : {},
      deleted: Array.isArray(b.deleted) ? b.deleted.filter(x => typeof x === 'string') : [], // 刪掉的紀錄 id（合併匯入時不會從另一台又冒出來）
      setupAt: +b.setupAt || 0, // 最後一次儲存分配的時間（合併匯入時用比較新的設定）
    };
  }
  let data;
  try { data = normBudget(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { data = normBudget(null); }
  // 還沒有奉獻信封就加上（連著的試算表是舊版程式時先不加）；已經自己加過的不重複
  function addTithe(d) {
    if (d.envelopes.some(isTithe)) return;
    d.envelopes = normEnvs([...d.envelopes, { id: TITHE, name: '什一奉獻', amount: 0 }]);
    Object.keys(d.items).forEach(n => { if (d.items[n] === 'e9' && /^(什一|十一)?奉獻$|^什一$/.test(n.trim())) delete d.items[n]; }); // 以前歸在雜支的，改歸這裡
  }
  const ensureTithe = () => { if (!syncCfg || base.envs) addTithe(data); };
  function save() {
    ensureTithe();
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { toast('儲存失敗：' + e.message); }
    renderAll();
    scheduleSync();
  }
  const envName = id => (data.envelopes.find(e => e.id === id) || {}).name || id;
  const isSave = id => id === SAVE_ENV || data.envelopes.some(e => e.id === id && e.type === 'save'); // 存錢型：記的是存入，不算花費
  const shownEnvs = () => data.envelopes.filter(e => !e.hidden);
  const envOptions = () => shownEnvs().map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('');

  // 品項自動歸類：記過的完全相同 → 自己新增的信封名稱 → 內建完全相同 → 名稱包含的關鍵字（記過的、內建的，取最長的）→ voice.js 的補充品項（菜名、水果…）
  const itemKey = s => String(s || '').trim().toLowerCase();
  function guessEnv(item, items, envs) {
    const k = itemKey(item);
    if (!k) return null;
    const shown = (envs || data.envelopes).filter(e => !e.hidden);
    const learned = Object.entries(items || data.items).filter(([, id]) => shown.some(e => e.id === id)).map(([n, id]) => [itemKey(n), id]);
    const all = [...learned, ...shown.filter(isCustom).map(e => [itemKey(e.name), e.id]), ...BUILTIN_ITEMS.map(([n, id]) => [itemKey(n), id === TITHE ? (shown.find(isTithe) || { id: 'e9' }).id : id])];
    const exact = all.find(([n]) => n === k);
    if (exact) return exact[1];
    let best = null;
    for (const [n, id] of all) if (n && k.includes(n) && (!best || n.length > best[0].length)) best = [n, id];
    return best ? best[1] : EnvelopeVoice.extraEnv(k);
  }

  // ---------- 記帳人 ----------
  // 這台是誰在用：只存在這台，不同步、不進備份檔；記帳時寫進那一筆的 by
  const ME_KEY = 'envelope-budget-me';
  let me = '';
  try { me = localStorage.getItem(ME_KEY) || ''; } catch {}
  const byTag = t => t.by ? `<span class="by">${esc(t.by)}</span>` : '';
  function renderMe() {
    if (document.activeElement !== $('#meName')) $('#meName').value = me;
    $('#bMe').textContent = me ? `記帳人：${me}` : '填上名字，家人就知道是誰記的';
    renderMeSave();
  }
  // 和存好的一樣就顯示「已儲存」，改了才能按
  function renderMeSave() {
    const same = $('#meName').value.trim() === me;
    $('#meSave').disabled = same;
    $('#meSave').textContent = same && me ? '已儲存' : '儲存';
  }
  $('#meName').addEventListener('input', renderMeSave);
  $('#meSave').addEventListener('click', saveMe);
  $('#meName').addEventListener('change', saveMe); // 忘了按儲存，離開欄位或按 Enter 也會存
  function saveMe() {
    if ($('#meName').value.trim() === me) { renderMeSave(); return; }
    me = $('#meName').value = $('#meName').value.trim();
    try { localStorage.setItem(ME_KEY, me); } catch (e) { toast('儲存失敗：' + e.message); return; }
    renderMe(); renderSync();
    toast(me ? `已儲存，之後這台記的帳會標「${me}」` : '已儲存，之後這台記的帳不標名字');
  }
  $('#bMe').addEventListener('click', () => { showPage('pageSet'); $('#meName').focus(); });

  // ---------- 支付方式 ----------
  const payOf = id => data.pays.find(p => p.id === id);
  const shownPays = () => data.pays.filter(p => !p.hidden);
  const payTag = t => payOf(t.pay) ? `<span class="muted">・${esc(payOf(t.pay).name)}</span>` : '';
  let payPick = '', paySig = ''; // payPick：記一筆選的支付，每次記完清掉，下一筆再問
  const payChips = on => shownPays().map(p => `<button type="button" data-pay="${p.id}" aria-pressed="${p.id === on}">${esc(p.name)}</button>`).join('');
  const CARD_LINK = '<button type="button" class="linkish" data-paynew>＋ 加信用卡</button>';
  function renderPays() {
    if (!shownPays().some(p => p.id === payPick)) payPick = '';
    $('#bPay').innerHTML = '<b>怎麼付？</b>' + payChips(payPick) + (shownPays().some(p => p.kind === 'card') ? '' : CARD_LINK);
    $('#vPayChips').innerHTML = payChips('') + CARD_LINK;
    renderBatch();
    renderCards();
    const sig = JSON.stringify(data.pays);
    if (sig === paySig) return; // 設定頁正在改的欄位不要重畫
    paySig = sig;
    const cards = shownPays().filter(p => p.kind === 'card');
    $('#payList').innerHTML = shownPays().map(p => `<div class="payrow" data-id="${p.id}"><div class="row"><input data-p="name" class="grow" maxlength="12" value="${esc(p.name)}" aria-label="支付名稱"><button data-phide aria-label="隱藏 ${esc(p.name)}">✕</button></div>` +
      (p.kind === 'card' ? `<div class="row muted">每月 <input data-p="close" type="number" inputmode="numeric" min="1" max="31" value="${p.close || ''}" aria-label="${esc(p.name)} 結帳日"> 日結帳，<input data-p="due" type="number" inputmode="numeric" min="1" max="31" value="${p.due || ''}" aria-label="${esc(p.name)} 扣款日"> 日扣款</div>`
        : p.kind === 'wallet' ? `<div class="row muted">扣哪張卡 <select data-p="link" class="grow" aria-label="${esc(p.name)} 扣哪張卡"><option value="">不算進信用卡</option>${cards.map(c => `<option value="${c.id}"${c.id === p.link ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>` : '') + '</div>').join('');
    const hid = data.pays.filter(p => p.hidden);
    $('#payHidden').innerHTML = hid.length ? '已隱藏：' + hid.map(p => `<span class="chip">${esc(p.name)}<button data-pshow="${p.id}">恢復</button></span>`).join('') : '';
  }
  // 信用卡：還沒扣款的每一期
  const md = s => `${+s.slice(5, 7)}/${+s.slice(8)}`, openBills = new Set();
  function renderCards() {
    const cards = data.pays.filter(p => p.kind === 'card' && (!p.hidden || data.tx.some(t => t.pay === p.id)));
    const list = cards.map(c => ({ c, bills: EnvelopePay.bills(c, data.pays, data.tx, today()).filter(b => b.open || b.sum) }));
    $('#bCards').hidden = !cards.length;
    const owe = list.reduce((s, x) => s + x.bills.reduce((a, b) => a + b.sum, 0), 0);
    $('#bCards').innerHTML = `<h2>信用卡 <span class="muted" style="font-weight:normal">刷了還沒扣 ${money(owe)}</span></h2>` + list.map(({ c, bills }) => `<div class="cardbill"><b>${esc(c.name)}</b>` +
      (!c.close || !c.due ? ' <button class="linkish" data-payset>先填結帳日和扣款日</button>' : bills.map(b => {
        const k = c.id + b.end, tx = b.tx.slice().sort((x, y) => y.date.localeCompare(x.date));
        return `<details data-bill="${k}"${openBills.has(k) ? ' open' : ''}><summary><span class="row"><span class="grow">${md(b.due)} 扣款 <span class="muted">${b.open ? '還在累積' : '已結帳'}，${md(b.start)}–${md(b.end)}</span></span><b>${money(b.sum)}</b></span></summary>
          <ul class="txs">${tx.length ? tx.map(t => `<li><span class="muted">${md(t.date)}</span><span class="grow">${esc(t.note || '（沒填品項）')}${t.pay === c.id ? '' : payTag(t)}</span>${byTag(t)}<span>${money(t.amount)}</span></li>`).join('') : '<li class="muted">這期還沒有刷卡</li>'}</ul></details>`;
      }).join('')) + '</div>').join('') + '<p class="muted" style="margin:8px 0 0;font-size:13px">刷卡當天已經算進信封，扣款時不用再記。實際金額以帳單為準。</p>';
  }
  $('#bCards').addEventListener('toggle', e => { const k = e.target.dataset.bill; if (k) openBills[e.target.open ? 'add' : 'delete'](k); }, true);
  const goPays = () => { showPage('pageSet'); $('#payNew').scrollIntoView({ block: 'center' }); $('#payKind').value = 'card'; $('#payNew').focus(); };
  $('#bCards').addEventListener('click', e => { if (e.target.closest('[data-payset]')) { showPage('pageSet'); const i = $('#payList [data-p=close]'); i.scrollIntoView({ block: 'center' }); i.focus(); } });
  $('#bPay').addEventListener('click', e => {
    if (e.target.closest('[data-paynew]')) { goPays(); return; }
    const b = e.target.closest('[data-pay]');
    if (!b) return;
    payPick = b.dataset.pay;
    $('#bPay').classList.remove('need');
    $('#bPay').querySelectorAll('[data-pay]').forEach(x => x.setAttribute('aria-pressed', x === b));
  });
  const payTaken = (name, id) => data.pays.find(p => p.id !== id && itemKey(p.name) === itemKey(name)); // 試算表用名稱認，不能同名
  function editPay(id, msg, change, keep) {
    withUndo(msg, () => {
      data.pays = EnvelopePay.mergePays(data.pays, [{ ...payOf(id), ...change, at: Date.now() }]);
      if (keep) paySig = JSON.stringify(data.pays);
    });
  }
  $('#payList').addEventListener('change', e => {
    const f = e.target.dataset.p, p = payOf(e.target.closest('.payrow').dataset.id);
    let v = e.target.value.trim();
    if (f === 'name') {
      if (!v || payTaken(v, p.id)) { toast(v ? `已經有「${payTaken(v, p.id).name}」了` : '名稱不能空白'); e.target.value = p.name; return; }
    } else if (f !== 'link') {
      v = +v;
      if (!(Number.isInteger(v) && v >= 1 && v <= 31)) { toast('請填 1 到 31'); e.target.value = p[f] || ''; return; }
    }
    editPay(p.id, `已更新「${f === 'name' ? v : p.name}」`, { [f]: v }, f !== 'name' || p.kind !== 'card');
  });
  $('#payList').addEventListener('click', e => {
    if (!e.target.closest('[data-phide]')) return;
    const p = payOf(e.target.closest('.payrow').dataset.id);
    if (shownPays().length < 2) { toast('至少要留一種支付方式'); return; }
    editPay(p.id, `已隱藏「${p.name}」，以前的帳會留著`, { hidden: true });
  });
  $('#payHidden').addEventListener('click', e => { const b = e.target.closest('[data-pshow]'); if (b) editPay(b.dataset.pshow, `已恢復「${payOf(b.dataset.pshow).name}」`, { hidden: false }); });
  $('#payAdd').addEventListener('click', () => {
    const name = $('#payNew').value.trim(), kind = $('#payKind').value, old = payTaken(name);
    if (!name) { toast('先輸入名稱'); $('#payNew').focus(); return; }
    if (old) { toast(old.hidden ? `「${old.name}」已隱藏，按「恢復」就好` : `已經有「${old.name}」了`); return; }
    const id = 'y' + uid();
    withUndo(`已新增「${name}」` + (kind === 'card' ? '，請填結帳日和扣款日' : ''), () => { data.pays = EnvelopePay.mergePays(data.pays, [{ id, name, kind, at: Date.now() }]); });
    $('#payNew').value = '';
    const i = $(`#payList [data-id="${id}"] [data-p=close]`);
    if (i) i.focus();
  });

  // ---------- 提示 / 復原 ----------
  let toastTimer, undoFn = null;
  function toast(msg, undo) {
    $('#toastMsg').textContent = msg;
    $('#toastSync').hidden = true;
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
    toast(msg, () => {
      const at = data.setupAt, own = data.envelopes.filter(isCustom), pays = data.pays, now = Date.now();
      data = JSON.parse(before);
      // 復原支付方式也算新的變更；剛新增的改成隱藏，不然同步又會帶回來
      data.pays = EnvelopePay.normPays(pays.map(p => { const o = payOf(p.id); return !o ? { ...p, hidden: true, at: now } : stable(o) === stable(p) ? o : { ...o, at: now }; }));
      // 復原新增的信封：試算表可能已經有了，改成隱藏，不然同步又會帶回來
      if (syncCfg) data.envelopes = keepEnvs(data.envelopes, own.map(e => ({ ...e, hidden: true })));
      // 復原分配設定也算一次新的變更，不然試算表會認為它比較舊而不收
      if (syncCfg && data.setupAt < at) data.setupAt = Date.now();
      setupDirty = false;
      save();
      toast('已復原');
    });
  }

  // ---------- 頁面切換 ----------
  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => showPage(b.dataset.page)));
  function showPage(id) {
    document.querySelectorAll('main > section').forEach(s => { s.hidden = s.id !== id; });
    document.querySelectorAll('nav button').forEach(b => {
      if (b.dataset.page === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    if (id !== 'pageBudget') micStop();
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
    const spent = Object.fromEntries(data.envelopes.map(e => [e.id, 0]));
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
    if (isSave(id)) return 'save';
    if (spent > budget) return 'over';
    if (budget > 0 && (spent >= budget * 0.9 || (elapsed < 1 && spent / budget > elapsed + 0.15))) return 'warn';
    return '';
  }
  const spendIds = () => data.envelopes.filter(e => !isSave(e.id)).map(e => e.id);
  // 某個月要列出來的信封：隱藏的只有那個月有預算或有記帳才列
  const monthEnvs = (plan, spent) => data.envelopes.filter(e => !e.hidden || plan.alloc[e.id] || spent[e.id]);

  // ---------- 畫面 ----------
  function renderHead() {
    const { plan, spent } = monthStats(thisYm());
    const ids = spendIds(), bud = ids.reduce((s, id) => s + (plan.alloc[id] || 0), 0), used = ids.reduce((s, id) => s + spent[id], 0);
    const overs = ids.filter(id => spent[id] > (plan.alloc[id] || 0)).length;
    $('#headSum').innerHTML = (bud ? `本月還能花 <b class="${used > bud ? 'over' : ''}">${money(bud - used)}</b>` + (overs ? `<br><b class="over">${overs} 個信封超支</b>` : '') : '') +
      (syncCfg && syncState.ok === false ? `<br><button class="linkish" id="syWarn">⚠ 未同步（點我重試）</button>` : '');
  }

  const envHint = e => (isCustom(e) ? (e.id === TITHE ? '收入的十分之一' : e.type === 'save' ? '存錢，不算花費' : '') : ENVS[ENV_IDS.indexOf(e.id)][2]) + (e.hidden ? '（已隱藏）' : '');
  function renderBudget() {
    const ym = viewYm, { plan, spent } = monthStats(ym), el = monthElapsed(ym);
    $('#bMonth').textContent = ymLabel(ym) + (ym === thisYm() ? '' : ym < thisYm() ? '（已過）' : '（未來）');
    const alloc = data.envelopes.reduce((s, e) => s + (plan.alloc[e.id] || 0), 0);
    const ids = spendIds(), used = ids.reduce((s, id) => s + spent[id], 0);
    const budgetSpend = ids.reduce((s, id) => s + (plan.alloc[id] || 0), 0);
    $('#bSum').innerHTML = plan.income || alloc
      ? `<span>收入 <b>${money(plan.income)}</b></span><span>花費 <b>${money(used)}</b> / ${money(budgetSpend)}</span><span>已存 <b>${money(data.envelopes.reduce((s, e) => s + (isSave(e.id) ? spent[e.id] : 0), 0))}</b></span>` +
        (plan.income > alloc ? `<span>未分配 <b>${money(plan.income - alloc)}</b></span>` : '')
      : '<span>還沒設定收入，先到「分配」把收入分進信封</span>';

    $('#bEnvs').innerHTML = '<h2>信封 <span class="muted" style="font-weight:normal;font-size:13px">點一下看明細，長按看近 6 個月</span></h2>' + monthEnvs(plan, spent).map(e => {
      const bud = plan.alloc[e.id] || 0, sp = spent[e.id], st = envState(e.id, bud, sp, el);
      const pct = bud > 0 ? Math.min(100, sp / bud * 100) : (sp > 0 ? 100 : 0);
      let right;
      if (isSave(e.id)) right = `已存 ${money(sp)} / ${money(bud)}`;
      else if (sp > bud) right = `超支 ${money(sp - bud)}`;
      else right = `剩 ${money(bud - sp)} / ${money(bud)}`;
      const mine = monthStats(ym).tx.filter(t => t.env === e.id).sort((a, b) => b.date.localeCompare(a.date));
      const txs = openEnv === e.id ? mine : null;
      // 電腦滑鼠移過去：浮出這個信封本月的每一筆（展開明細時就不用）
      const tip = !txs && mine.length ? `<div class="tip" role="tooltip"><div class="tip-h">${esc(e.name)}：${mine.length} 筆，${isSave(e.id) ? '已存' : '花了'} ${money(sp)}</div>` +
        mine.slice(0, 12).map(t => `<div class="tip-r"><span class="muted">${t.date.slice(5).replace('-', '/')}</span><span class="grow">${esc(t.note || '（沒填品項）')}</span>${byTag(t)}<span>${money(t.amount)}</span></div>`).join('') +
        (mine.length > 12 ? `<div class="muted">還有 ${mine.length - 12} 筆，點一下展開全部</div>` : '') + '</div>' : '';
      return `<div class="env" data-env="${e.id}">${tip}
        <div class="top"><span class="grow"><b data-pie tabindex="0" role="button" aria-label="${esc(e.name)} 近 6 個月">${esc(e.name)}</b> <span class="muted" style="font-size:12px">${esc(envHint(e))}</span></span>
          <span class="money ${st}">${right}</span></div>
        <div class="bar ${st}"><i style="width:${pct}%"></i>${el > 0 && el < 1 && !isSave(e.id) && bud > 0 ? `<b style="left:${el * 100}%" title="本月已過 ${Math.round(el * 100)}%"></b>` : ''}</div>
        ${txs ? `<ul class="txs">${txs.length ? txs.map(t => `<li><span class="muted">${t.date.slice(5).replace('-', '/')}</span><span class="grow">${esc(t.note || '')}${payTag(t)}</span>${byTag(t)}<span>${money(t.amount)}</span><button data-del="${t.id}" aria-label="刪除這筆">刪除</button></li>`).join('') : '<li class="muted">這個月還沒有紀錄</li>'}</ul>` : ''}
      </div>`;
    }).join('');

    // 本月明細：這個月的每一筆（新的在上面）
    const all = monthStats(ym).tx.slice().sort((a, b) => b.date.localeCompare(a.date) || 0);
    const total = all.filter(t => !isSave(t.env)).reduce((s, t) => s + t.amount, 0);
    $('#bTxs').innerHTML = `<h2>本月明細 <span class="muted" style="font-weight:normal">${all.length} 筆，花費 ${money(total)}</span></h2>` +
      (all.length ? `<ul class="txs">${all.map(t => `<li><span class="muted">${t.date.slice(5).replace('-', '/')}</span><span class="grow">${esc(t.note || '（沒填品項）')}${payTag(t)}</span>${byTag(t)}<span class="chip-env">${esc(envName(t.env))}</span><span>${money(t.amount)}</span><button data-del="${t.id}" aria-label="刪除這筆">刪除</button></li>`).join('')}</ul>`
        : '<p class="muted" style="margin:0">這個月還沒有紀錄。</p>');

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
    for (const e of monthEnvs(plan, spent)) {
      const bud = plan.alloc[e.id] || 0, sp = spent[e.id];
      if (isSave(e.id)) {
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
    if (isSave(id)) { w.textContent = `${name}已存 ${money(sp)} / 目標 ${money(bud)}`; return; }
    if (sp + amt > bud) { w.className = 'grow warnline'; w.textContent = sp > bud ? `${name}已經超支 ${money(sp - bud)}，這個月先停手` : `記完會超支 ${money(sp + amt - bud)}，信封空了就先停`; }
    else w.textContent = `${name}這個月還剩 ${money(bud - sp)}` + (amt ? `，記完剩 ${money(bud - sp - amt)}` : '');
  }

  let envOpts = '';
  function renderAll() {
    ensureTithe();
    const opts = envOptions();
    if (opts !== envOpts) {
      envOpts = opts;
      const was = $('#bEnv').value;
      $('#bEnv').innerHTML = opts;
      $('#bEnv').value = shownEnvs().some(e => e.id === was) ? was : 'e1';
      if (vRows.length) vParse(); // 清單裡的信封選單也要換
    }
    renderHead();
    renderBudget();
    renderItems();
    renderSync();
    renderMe();
    renderPays();
    renderPie();
    if (!setupDirty) renderSetup();
  }

  // ---------- 記帳 ----------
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
    if (!payPick) { toast('先選怎麼付'); $('#bPay').classList.add('need'); $('#bPay').scrollIntoView({ block: 'center' }); $('#bPay [data-pay]').focus(); return; }
    const pay = payPick;
    payPick = '';
    const ym = date.slice(0, 7), name = envName(id);
    const { plan, spent } = monthStats(ym), after = spent[id] + amt, bud = plan.alloc[id] || 0;
    const msg = `${name} 記了 ${money(amt)}` + (!isSave(id) && after > bud ? `，超支 ${money(after - bud)}，這個月先停手` : '');
    const item = $('#bNote').value.trim();
    withUndo(msg, () => {
      pinMonth(ym);
      data.tx.push({ id: uid(), date, env: id, amount: amt, note: item, pay, ...(me ? { by: me } : {}) });
      if (item) data.items[item] = id; // 記住這個品項歸在哪個信封
    });
    $('#bAmt').value = ''; $('#bNote').value = ''; $('#bAuto').textContent = ''; envPicked = false;
    renderWarn();
    syncAdded();
  });

  // ---------- 用說的記帳（解析在 voice.js） ----------
  // 文字框是來源：麥克風辨識出來的字、手機鍵盤的麥克風、打字都進這裡，拆成幾筆後讓使用者確認再記
  let vPayAll = '', newCard = ''; // newCard：剛講到、還沒加過的信用卡，正在問要不要新增
  let vRows = [], vEdits = {}; // vEdits：使用者在清單改過的欄位，記在那一句話上，繼續說也不會被洗掉
  function vParse() {
    const seen = {};
    vRows = EnvelopeVoice.parse($('#vText').value, today(), shownPays()).map(it => {
      const n = seen[it.raw] = (seen[it.raw] || 0) + 1, key = it.raw + '#' + n;
      const env = it.income ? 'skip' : guessEnv(it.name) || '';
      return { key, income: it.income, note: it.name, amount: it.amount, env, pay: it.pay || vPayAll, date: it.date || $('#bDate').value || today(), ...vEdits[key] };
    });
    $('#vRows').innerHTML = vRows.map((r, i) => `<div class="vrow" data-i="${i}">
      <div class="row"><input data-f="note" class="grow" value="${esc(r.note)}" placeholder="品項" aria-label="第 ${i + 1} 筆品項">
        <input data-f="amount" type="number" inputmode="numeric" min="0" step="any" value="${r.amount ?? ''}" placeholder="金額" aria-label="第 ${i + 1} 筆金額" style="width:100px"></div>
      <div class="row"><select data-f="env" class="grow" aria-label="第 ${i + 1} 筆信封"><option value="">請選信封</option>${envOptions()}<option value="skip">不記這筆</option></select>
        <select data-f="pay" class="grow" aria-label="第 ${i + 1} 筆怎麼付"><option value="">怎麼付？</option>${shownPays().map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
        <input data-f="date" type="date" value="${r.date}" aria-label="第 ${i + 1} 筆日期" style="width:140px"></div>
      ${r.income ? '<div class="muted">收入不會記進信封，請到「分配」加。真的要記就選一個信封。</div>' : ''}</div>`).join('');
    $('#vRows').querySelectorAll('[data-f=env]').forEach((s, i) => { s.value = vRows[i].env; if (!s.value) vRows[i].env = ''; });
    $('#vRows').querySelectorAll('[data-f=pay]').forEach((s, i) => { s.value = vRows[i].pay; if (!s.value) vRows[i].pay = ''; });
    renderBatch();
    vSummary();
  }
  // 這一批都怎麼付：開始說之前先問；某一筆另外講了就照那一筆
  function renderBatch() {
    if (!shownPays().some(p => p.id === vPayAll)) vPayAll = '';
    $('#vBatch').innerHTML = '<b>這批怎麼付？</b>' + payChips(vPayAll) + (newCard ? `<button type="button" data-newcard="${esc(newCard)}">＋ 新增 ${esc(newCard)}信用卡</button>` : CARD_LINK);
    $('#vBatch').hidden = !vPayAll && vRows.length > 0; // 沒選又已經有清單：下面會問還沒說的
  }
  // 用說的或點一下就新增一張信用卡，這批就用它；以前隱藏過的就恢復
  function addCard(name) {
    const old = payTaken(name), id = old ? old.id : 'y' + uid(), ask = asking;
    newCard = '';
    if (!old || old.hidden) withUndo(`已新增「${name}」，結帳日和扣款日之後到設定填`, () => {
      data.pays = EnvelopePay.mergePays(data.pays, [{ ...(old || { id, name, kind: 'card' }), hidden: false, at: Date.now() }]);
    });
    vPayAll = id;
    vParse();
    if (ask) micBegin();
  }
  $('#vBatch').addEventListener('click', e => {
    if (e.target.closest('[data-paynew]')) { micEnd(); goPays(); return; }
    const c = e.target.closest('[data-newcard]');
    if (c) { addCard(c.dataset.newcard); return; }
    const b = e.target.closest('[data-pay]');
    if (!b) return;
    vPayAll = b.dataset.pay;
    vParse();
    if (asking) micBegin();
  });
  const vPicked = () => vRows.filter(r => r.env !== 'skip');
  // 這幾筆記下去會超支的信封
  function vOvers(rows) {
    const add = {};
    rows.forEach(r => { if (r.env && !isSave(r.env) && r.amount > 0) { const k = r.date.slice(0, 7) + r.env; add[k] = (add[k] || 0) + r.amount; } });
    return Object.entries(add).map(([k, sum]) => {
      const ym = k.slice(0, 7), id = k.slice(7), { plan, spent } = monthStats(ym);
      return { id, over: spent[id] + sum - (plan.alloc[id] || 0) };
    }).filter(x => x.over > 0).map(x => `${envName(x.id)}超支 ${money(x.over)}`);
  }
  function vSummary() {
    const rows = vPicked(), overs = vOvers(rows), box = $('#vSum');
    $('#vRows').querySelectorAll('.vrow').forEach((el, i) => {
      const r = vRows[i];
      el.classList.toggle('skip', r.env === 'skip');
      el.querySelector('[data-f=amount]').classList.toggle('need', r.env !== 'skip' && !(r.amount > 0));
      el.querySelector('[data-f=env]').classList.toggle('need', !r.env);
      el.querySelector('[data-f=pay]').classList.toggle('need', r.env !== 'skip' && !r.pay);
    });
    const ask = rows.filter(r => !r.pay).length;
    $('#vPay').hidden = !ask;
    $('#vPayAsk').textContent = `${ask === 1 && rows.length === 1 ? '這筆' : `還有 ${ask} 筆沒說`}怎麼付？點一個，或直接說「現金」`;
    box.className = 'grow ' + (overs.length ? 'warnline' : 'muted');
    box.textContent = rows.length ? `${rows.length} 筆，共 ${money(rows.reduce((s, r) => s + (r.amount || 0), 0))}` + (overs.length ? `；記完${overs.join('、')}` : '') : '';
    $('#vAdd').textContent = rows.length ? `記下 ${rows.length} 筆` : '記帳';
    $('#vAdd').disabled = !rows.length;
  }
  $('#vText').addEventListener('input', vParse);
  $('#vRows').addEventListener('focusin', e => {
    const f = e.target.dataset.f, i = e.target.closest('.vrow').dataset.i;
    if ((rec || talk) && micEnd()) { const x = $(`#vRows [data-i="${i}"] [data-f=${f}]`); if (x) x.focus(); } // 清單重畫了，回到剛點的那格
  }); // 開始改清單就停止聽，免得改到一半被重畫
  $('#vRows').addEventListener('input', e => {
    const f = e.target.dataset.f, el = e.target.closest('.vrow');
    if (!f || !el) return;
    const r = vRows[+el.dataset.i];
    r[f] = f === 'amount' ? parseFloat(e.target.value) || null : f === 'date' ? e.target.value || today() : e.target.value;
    vEdits[r.key] = { ...vEdits[r.key], [f]: r[f] };
    vSummary();
  });
  $('#vPay').addEventListener('click', e => {
    if (e.target.closest('[data-paynew]')) { micEnd(); goPays(); return; }
    const b = e.target.closest('[data-pay]');
    if (!b) return;
    vPicked().filter(r => !r.pay).forEach(r => { vEdits[r.key] = { ...vEdits[r.key], pay: b.dataset.pay }; });
    vParse();
  });
  $('#vAdd').addEventListener('click', () => {
    if (micEnd()) { toast('剛說的也加進來了，確認後再按一次'); return; }
    const rows = vPicked();
    if (!rows.length) return;
    const bad = vRows.findIndex(r => r.env !== 'skip' && (!(r.amount > 0) || !r.env || !r.pay));
    if (bad >= 0) {
      const f = !(vRows[bad].amount > 0) ? 'amount' : !vRows[bad].env ? 'env' : 'pay';
      toast(`第 ${bad + 1} 筆還沒有${{ env: '選信封', amount: '金額', pay: '選怎麼付' }[f]}`);
      $(`#vRows [data-i="${bad}"] [data-f=${f}]`).focus();
      return;
    }
    micStop();
    const overs = vOvers(rows);
    withUndo(`記了 ${rows.length} 筆，共 ${money(rows.reduce((s, r) => s + r.amount, 0))}` + (overs.length ? `；${overs.join('、')}，這個月先停手` : ''), () => {
      rows.forEach(r => {
        const item = r.note.trim();
        pinMonth(r.date.slice(0, 7));
        data.tx.push({ id: uid(), date: r.date, env: r.env, amount: r.amount, note: item, pay: r.pay, ...(me ? { by: me } : {}) });
        if (item) data.items[item] = r.env;
      });
    });
    vClear();
    syncAdded();
  });
  function vClear() { $('#vText').value = ''; vEdits = {}; vPayAll = ''; vParse(); }
  $('#vClear').addEventListener('click', () => { micStop(); vClear(); });
  function vOpen(on) {
    $('#vBox').hidden = !on;
    $('#oneBox').hidden = on;
    $('#vToggle').textContent = on ? '⌨ 一筆一筆打' : '🎤 用說的';
  }
  $('#vToggle').addEventListener('click', () => {
    const on = $('#vBox').hidden;
    vOpen(on);
    if (on) { vParse(); vStart(); } else micStop();
  });

  // 瀏覽器內建語音辨識（Chrome 用 Google、Edge 用 Microsoft，需要網路）
  let rec = null; // 正在聽的那一個；停止後它晚到的結果一律不收
  const MIC_DONE = /(說完了|完成|結束|好了)[。！!，,\s]*$/;
  let micRest = '', micGuard = 0, micFails = 0; // 聽到但還沒收的字、沒下文時重新聽的計時、連續斷網次數
  let talk = null; // 正在出聲說的那一句；說的時候不聽，免得聽到自己的聲音
  let asking = 0; // 正在問支付方式（第幾次問）；0 是在記帳
  let noTalk = false; // 出聲後開不了麥克風的瀏覽器：之後直接聽，不先問
  const ASK = '請問您的支付方式？';
  function speak(text, next) {
    const S = window.speechSynthesis, me = talk = {};
    const done = () => { if (talk !== me) return; clearTimeout(me.timer); talk = null; next(); };
    micUi('🔊 ' + text);
    if (!S || !window.SpeechSynthesisUtterance) { done(); return; }
    me.u = new SpeechSynthesisUtterance(text); // 留著參照，不然有的瀏覽器不會通知說完了
    me.u.lang = 'zh-TW';
    me.u.onend = me.u.onerror = done;
    me.timer = setTimeout(() => { S.cancel(); done(); }, 7000); // 沒有通知說完也要繼續
    S.speak(me.u);
  }
  // 一批的開頭：先問怎麼付，再說「開始記帳」；已經選好或接著說就直接聽
  function vStart() {
    if (vPayAll || noTalk || $('#vText').value.trim() || !(window.SpeechRecognition || window.webkitSpeechRecognition)) { micStart(); return; }
    askPay(1, ASK);
  }
  function askPay(n, text, card = '') {
    micStop();
    asking = n;
    newCard = card;
    renderBatch();
    speak(text, () => micStart(text));
  }
  function micBegin(missed) { // missed：問了還是不知道怎麼付
    micStop();
    newCard = '';
    renderBatch();
    speak((vPayAll ? payOf(vPayAll).name + '，' : missed ? '支付方式等一下再選，' : '') + '開始記帳', () => micStart('開始記帳，請說（說「完成」就停止）'));
  }
  // 回答支付方式；回傳 true 表示其實已經在說帳目，照常收下
  function vAnswer(t) {
    if (EnvelopeVoice.parse(t, today(), shownPays()).some(i => i.amount > 0)) { asking = 0; return true; }
    const id = EnvelopeVoice.payAnswer(t, shownPays());
    if (newCard && !(id && id !== 'card?' && id.card !== newCard)) { // 剛問「要新增嗎？」
      const card = newCard;
      if (/不|別|取消/.test(t)) { askPay(2, '請問要用哪一種支付方式？'); return false; }
      if ((id && id.card) || /要|好|對|是|可以|新增|嗯|恩|ok|yes/i.test(t)) { addCard(card); return false; }
    }
    if (id && id.card) { askPay(2, `還沒有${id.card}信用卡，要新增嗎？`, id.card); return false; }
    if (id && id !== 'card?') vPayAll = id;
    else if (id === null && MIC_DONE.test(t)) { micStop('已停止'); return false; }
    else if (id !== '' && asking < 2) { askPay(2, id ? '請問是哪一張信用卡？' : '沒聽清楚，請再說一次支付方式'); return false; }
    vParse(); // 問兩次還聽不出來就先記帳，清單會再問
    micBegin(id !== '' && !vPayAll);
    return false;
  }
  function micUi(msg) {
    $('#vMic').classList.toggle('on', !!(rec || talk));
    $('#vMic').textContent = rec || talk ? '■ 停止' : '🎤 開始說';
    $('#vStatus').textContent = msg || (rec ? '聆聽中…' : '');
  }
  function micStop(msg) {
    const r = rec;
    rec = null;
    asking = 0;
    micRest = '';
    micFails = 0;
    clearTimeout(micGuard);
    if (talk) { clearTimeout(talk.timer); talk = null; if (window.speechSynthesis) speechSynthesis.cancel(); }
    if (r) try { r.abort(); } catch {}
    micUi(msg);
  }
  function vAppend(t) {
    t = t.trim();
    if (!t) return;
    const box = $('#vText');
    box.value += (box.value && !/[，,。\n]\s*$/.test(box.value) ? '，' : '') + t;
    vParse();
  }
  function micStart(hint) { // hint：剛出聲說的話，還沒開口前留在畫面上
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { micUi('這個瀏覽器不支援語音辨識，請點文字框，用鍵盤上的麥克風說'); return; }
    const r = new SR();
    let used = 0; // 這一輪已經收進文字框的結果數
    r.lang = 'zh-TW';
    r.interimResults = true;
    r.continuous = !/Android/i.test(navigator.userAgent); // Android 連續模式會把同一句重複送出，改成一句一輪、自動接著聽
    // 收下一句；回傳 false 表示這一輪到此為止
    const take = t => {
      micRest = '';
      if (asking && !vAnswer(t)) return false;
      vAppend(t.replace(MIC_DONE, ''));
      if (MIC_DONE.test(t)) { micStop('說完了，確認後按「記下」'); return false; }
      return true;
    };
    // 語音服務有時聽到一半就沒下文（也不會通知）：聽到的先收下，換一個新的接著聽
    const watch = () => {
      clearTimeout(micGuard);
      micGuard = setTimeout(() => {
        if (rec !== r || (micRest && !take(micRest)) || rec !== r) return;
        rec = null;
        try { r.abort(); } catch {}
        micStart(asking ? hint : '');
      }, micRest ? 3000 : 15000);
    };
    r.onstart = () => { used = 0; };
    r.onresult = e => {
      if (rec !== r) return;
      let interim = '';
      micFails = 0;
      for (let i = used; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (!e.results[i].isFinal) { interim += t; continue; }
        used = i + 1;
        if (!take(t)) return;
      }
      if (interim !== micRest || !interim) { micRest = interim; watch(); }
      $('#vStatus').textContent = interim || (asking && hint) || '聆聽中…';
    };
    r.onerror = e => {
      if (rec !== r || e.error === 'no-speech' || e.error === 'aborted') return;
      if (e.error === 'network' && ++micFails <= 3) return; // 網路閃一下：等 onend 再接著聽
      if (hint && e.error === 'not-allowed') noTalk = true;
      micEnd({ 'not-allowed': '沒有麥克風權限，請在瀏覽器的網站設定允許麥克風' + (hint ? '；已經允許的話，再按一次「開始說」' : ''), 'service-not-allowed': '這裡不能用語音辨識，請點文字框，用鍵盤上的麥克風說',
        'audio-capture': '找不到麥克風', network: '語音辨識連不上網路，已說的都還在，再按一次繼續' }[e.error] || '語音辨識錯誤：' + e.error);
    };
    // 停頓久了會自己結束：還沒收的先收下，再接著聽
    r.onend = () => {
      if (rec !== r || (micRest && !take(micRest)) || rec !== r) return;
      const again = () => {
        if (rec !== r) return;
        try { r.start(); watch(); micUi(asking ? hint : ''); } catch { micStop('已停止，再按一次繼續說'); }
      };
      if (micFails) { clearTimeout(micGuard); micGuard = setTimeout(again, 600 * micFails); } else again();
    };
    rec = r;
    try { r.start(); watch(); micUi(hint); } catch (e) { micStop('無法啟動麥克風：' + e.message); }
  }
  // 使用者停止：剛聽到、還沒收的也收下。回傳有沒有多收
  function micEnd(msg) {
    const t = asking ? '' : micRest.replace(MIC_DONE, '').trim();
    micStop(msg);
    if (t) vAppend(t);
    return !!t;
  }
  $('#vMic').addEventListener('click', () => { if (rec || talk) micEnd(); else vStart(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) micEnd(); }); // 切到別的畫面就不再聽

  function deleteTx(id) {
    const t = data.tx.find(x => x.id === id);
    if (t) withUndo(`已刪除 ${t.note ? t.note + ' ' : ''}${money(t.amount)}`, () => { data.tx = data.tx.filter(x => x !== t); data.deleted.push(t.id); });
  }
  $('#bTxs').addEventListener('click', e => { const del = e.target.closest('[data-del]'); if (del) deleteTx(del.dataset.del); });
  $('#bEnvs').addEventListener('click', e => {
    const del = e.target.closest('[data-del]');
    if (del) { deleteTx(del.dataset.del); return; }
    const row = e.target.closest('.env');
    if (!row) return;
    openEnv = openEnv === row.dataset.env ? null : row.dataset.env;
    if (shownEnvs().some(e => e.id === row.dataset.env)) $('#bEnv').value = row.dataset.env;
    renderBudget();
  });

  // ---------- 圖表（長按信封名稱：近 6 個月和品項排行；長按月份：圓餅圖） ----------
  let pieOf = null; // 正在看的：{ ym, sel, env }，env 是空的就是整個月；sel 是信封圖裡點選的月份
  // 每一塊：{ k, name, icon, bud, v, color }；回傳 SVG。紅圈是預算：塊的寬度是預算佔比，往外的長度是用掉幾成，超出紅圈就是超支
  function pieSvg(parts, label) {
    const sum = parts.reduce((s, p) => s + p.bud, 0), CX = 180, CY = 145, RING = 84, CAP = 1.3; // 超過 130% 就畫到底，數字照寫
    const at = (a, r) => [CX + r * Math.sin(a), CY - r * Math.cos(a)], xy = (a, r) => at(a, r).map(n => n.toFixed(1)).join(' ');
    const wedge = (a, b, r) => b - a > 6.2825 ? `M${xy(0, r)}A${r} ${r} 0 1 1 ${xy(Math.PI, r)}A${r} ${r} 0 1 1 ${xy(0, r)}Z` : `M${CX} ${CY}L${xy(a, r)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${xy(b, r)}Z`;
    let a = 0;
    const ps = parts.map(p => {
      const b = a + p.bud / sum * 2 * Math.PI, use = Math.max(0, p.v / p.bud), r = +(RING * Math.min(CAP, use)).toFixed(1), m = b - a > 6.2825 ? Math.PI / 4 : (a + b) / 2;
      const size = Math.min(20, (b - a) * RING * 0.66 / 2.3); // 塊上放得下才寫數字，放不下的寫在引線下面
      const q = { ...p, a, b, use, r, m, size, inside: size >= 11, txt: pct(Math.max(0, p.v), p.bud) };
      a = b;
      return q;
    });
    const rooms = ps.map(p => `<path class="room" data-k="${p.k}" d="${wedge(p.a, p.b, RING)}" style="fill:${p.color}"/>`).join('');
    // 短的先畫，長的疊在上面
    const slices = ps.slice().sort((x, y) => x.r - y.r).map(p => {
      const d = wedge(p.a, p.b, p.r);
      return `<g class="slice" data-k="${p.k}" data-use="${p.use.toFixed(3)}" data-r="${p.r}" style="fill:${p.color}" filter="url(#pieSh)">` + (p.r ? `<path d="${d}" transform="translate(0 4)"/><path d="${d}" transform="translate(0 4)" style="fill:#000;opacity:.4"/><path d="${d}"/><path d="${d}" style="fill:url(#pieGr)"/>` : '') + '</g>';
    }).join('');
    const nums = ps.filter(p => p.inside).map(p => { const [x, y] = at((p.a + p.b) / 2, p.b - p.a > 6.2825 ? 0 : RING * 0.66); return `<text class="pv" data-k="${p.k}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" style="font-size:${p.size.toFixed(1)}px">${p.txt}</text>`; }).join('');
    // 引線：左右各一排，太擠就往下（或往上）推開
    const leads = [1, -1].map(side => {
      const list = ps.filter(p => (Math.sin(p.m) >= 0 ? 1 : -1) === side).map(p => ({ ...p, y: at(p.m, RING)[1] })).sort((x, y) => x.y - y.y), gap = Math.min(37, 250 / Math.max(1, list.length - 1));
      list.forEach((p, n) => { p.y = Math.max(p.y, n ? list[n - 1].y + gap : 22); });
      for (let n = list.length - 1, lim = 272; n >= 0; n--, lim -= gap) list[n].y = Math.min(list[n].y, lim);
      return list.map(p => {
        const [x, y] = at(p.m, Math.max(p.r, RING) * 0.9), nm = [...p.name], end = side > 0 ? 358 : 2, anchor = side > 0 ? 'end' : 'start';
        return `<g class="lead" data-k="${p.k}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3"/><polyline points="${x.toFixed(1)},${y.toFixed(1)} ${CX + side * 112},${p.y.toFixed(1)} ${end},${p.y.toFixed(1)}"/>` +
          `<text x="${end}" y="${(p.y - 5).toFixed(1)}" text-anchor="${anchor}">${p.icon} ${esc(nm.length > 4 ? nm.slice(0, 3).join('') + '…' : p.name)}</text>` +
          (p.inside ? '' : `<text class="use${p.use > 1 ? ' over' : ''}" x="${end}" y="${(p.y + 14).toFixed(1)}" text-anchor="${anchor}">${p.txt}</text>`) + '</g>';
      }).join('');
    }).join('');
    return `<svg viewBox="0 0 360 290" role="img" aria-label="${esc(label)}"><defs>
      <linearGradient id="pieGr" gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="250"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#000" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".24"/></linearGradient>
      <filter id="pieSh" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#000" flood-opacity=".4"/></filter></defs>${rooms}${slices}<circle class="ring0" cx="${CX}" cy="${CY}" r="${RING}"/><circle class="ring" cx="${CX}" cy="${CY}" r="${RING}"/>${nums}${leads}</svg>`;
  }
  const ICONS = ['🍚', '🚗', '💡', '🏠', '🎬', '👕', '📚', '🏥', '🧾', '🐷'];
  const envIcon = e => isTithe(e) ? '🙏' : isCustom(e) ? (isSave(e.id) ? '💰' : '✉️') : ICONS[ENV_IDS.indexOf(e.id)];

  const pct = (v, sum) => { const n = v / sum * 100; return n > 0 && n < 1 ? '不到 1%' : Math.round(n) + '%'; };
  // 單一信封：近 6 個月花費對照預算；點一個月，數字和品項排行就換成那個月
  const shortMoney = n => Math.abs(n) >= 100000 ? '$' + (n / 10000).toFixed(1).replace(/\.0$/, '') + '萬' : money(n);
  function envTrend(ym, sel, e) {
    const save = isSave(e.id), cur = thisYm(), word = save ? '已存' : '花費', goal = save ? '目標' : '預算';
    const list = [-5, -4, -3, -2, -1, 0].map(n => {
      const m = shiftYm(ym, n), { plan, tx, spent } = monthStats(m);
      const used = !!data.months[m] || tx.length > 0 || m === cur; // 還沒開始用的月份沒有預算可比
      return { m, used, bud: used ? plan.alloc[e.id] || 0 : 0, sp: spent[e.id], tx: tx.filter(t => t.env === e.id) };
    });
    const max = Math.max(1, ...list.map(x => Math.max(x.sp, x.bud))), h = v => (Math.max(0, v) / max * 100).toFixed(1);
    const labelAt = x => (x.bud >= x.sp && x.bud - x.sp < max * 0.17 ? x.bud : x.sp); // 金額會被預算線劃到時，移到線的上面
    const isOver = x => !save && x.sp > x.bud;
    const cols = list.map(x => `<button class="mcol" data-m="${x.m}" aria-pressed="${x.m === sel}" aria-label="${ymLabel(x.m)}，${x.used ? `${word} ${money(x.sp)}，${goal} ${money(x.bud)}${isOver(x) ? '，超支' : ''}` : '沒有記帳'}">
      <span class="plot"><i class="${save ? 'save' : isOver(x) ? 'over' : ''}" style="height:${h(x.sp)}%"></i><em style="bottom:${h(labelAt(x))}%">${x.used ? shortMoney(x.sp) : '–'}</em>${x.bud > 0 ? `<b style="bottom:${h(x.bud)}%"></b>` : ''}</span>
      <span class="mon">${+x.m.slice(5)}月</span></button>`).join('');
    // 已經過完的月份才算平均
    const done = list.filter(x => x.used && x.m < cur), overs = done.filter(isOver).length, hit = done.filter(x => x.bud > 0 && x.sp >= x.bud).length;
    const note = !done.length ? '記滿一個月後，這裡會算出每月平均。'
      : `已過的 ${done.length} 個月平均每月${save ? '存' : '花'} ${money(done.reduce((s, x) => s + x.sp, 0) / done.length)}，` + (save ? `${hit} 個月達標。` : overs ? `${overs} 個月超支。` : '都沒有超支。');
    const x = list.find(y => y.m === sel), left = x.bud - x.sp;
    const state = save ? (left > 0 ? `還差 <b>${money(left)}</b>` : x.bud ? '達標' : '') : left < 0 ? `超支 <b style="color:var(--danger)">${money(-left)}</b>` : `剩 <b>${money(left)}</b>`;
    // 品項排行：同名的加在一起，最多列 8 項
    const by = new Map();
    x.tx.forEach(t => { const k = itemKey(t.note), g = by.get(k) || { name: t.note || '（沒填品項）', v: 0, n: 0 }; g.v += t.amount; g.n++; by.set(k, g); });
    let items = [...by.values()].sort((a, b) => b.v - a.v);
    if (items.length > 8) { const rest = items.slice(7); items = [...items.slice(0, 7), { name: `其他 ${rest.length} 種`, v: rest.reduce((s, g) => s + g.v, 0), n: rest.reduce((s, g) => s + g.n, 0) }]; }
    const top = Math.max(1, ...items.map(g => g.v));
    return { title: `${e.name}：近 6 個月`, html: `<div class="mcols">${cols}</div>
      <p class="muted mkey"><span class="tick"></span>${goal}${save ? '' : '；紅色是超支'}。點一個月看明細。</p>
      <p style="margin:4px 0 12px">${note}</p>
      <h2>${ymLabel(sel)}</h2>
      <div class="bsum" style="justify-content:flex-start;margin:4px 0 8px"><span>${goal} <b>${money(x.bud)}</b></span><span>${word} <b>${money(x.sp)}</b></span><span>${state}</span></div>` +
      (items.length ? `<ol class="rank">${items.map(g => `<li><div class="row"><span class="grow">${esc(g.name)}${g.n > 1 ? ` <span class="muted">${g.n} 筆</span>` : ''}</span><b>${money(g.v)}</b></div><div class="rbar"><i class="${save ? 'save' : ''}" style="width:${(Math.max(0, g.v) / top * 100).toFixed(1)}%"></i></div></li>`).join('')}</ol>` : '<p class="muted" style="margin:0">這個月沒有紀錄。</p>') };
  }
  // 這個月用什麼付的（不含存錢）
  function payRank(ym) {
    const by = {};
    monthStats(ym).tx.forEach(t => { if (!isSave(t.env)) { const k = payOf(t.pay) ? t.pay : ''; by[k] = (by[k] || 0) + t.amount; } });
    const list = Object.entries(by).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    if (!list.some(([k]) => k)) return '';
    return `<h2 style="margin-top:14px">怎麼付的</h2><ol class="rank">${list.map(([k, v]) => `<li><div class="row"><span class="grow">${k ? esc(payOf(k).name) : '沒選支付'}</span><b>${money(v)}</b></div><div class="rbar"><i style="width:${(v / list[0][1] * 100).toFixed(1)}%"></i></div></li>`).join('')}</ol>`;
  }
  function monthPie(ym) {
    const { plan, spent } = monthStats(ym), ids = spendIds();
    const bud = ids.reduce((s, id) => s + (plan.alloc[id] || 0), 0), used = ids.reduce((s, id) => s + spent[id], 0);
    const saved = data.envelopes.reduce((s, e) => s + (isSave(e.id) ? spent[e.id] : 0), 0);
    // 有預算的信封才畫得出來。超過 8 個：留下超支的和預算大的，其他合成一塊，顏色不重複使用
    const all = ids.map((id, i) => ({ k: id, i, name: envName(id), bud: plan.alloc[id] || 0, v: spent[id] })).filter(p => p.bud > 0).sort((a, b) => (b.v > b.bud) - (a.v > a.bud) || b.bud - a.bud);
    const own = all.slice(0, all.length > 8 ? 7 : 8), rest = all.slice(own.length), taken = new Set();
    // 每個信封有固定的顏色，被佔用才換下一個
    own.slice().sort((a, b) => a.i - b.i).forEach(p => { let c = p.i % 8; while (taken.has(c)) c = (c + 1) % 8; taken.add(c); p.c = c; p.color = `var(--c${c + 1})`; });
    const parts = own.slice().sort((a, b) => a.c - b.c).map(p => ({ ...p, icon: envIcon(data.envelopes.find(e => e.id === p.k)) })); // 照顏色順序排，相鄰的最好分辨
    const total = k => rest.reduce((s, p) => s + p[k], 0);
    if (rest.length) parts.push({ k: 'rest', name: '其他', icon: '⋯', bud: total('bud'), v: total('v'), color: 'var(--muted)' });
    // 清單：每個信封的花費對照預算（沒花到的也列）；合進「其他」的用灰色
    const row = e => {
      const b = plan.alloc[e.id] || 0, sp = spent[e.id], save = isSave(e.id), o = own.find(p => p.k === e.id), r = rest.some(p => p.k === e.id), over = !save && sp > b;
      const state = save ? (sp < b ? `還差 ${money(b - sp)}` : b ? '達標' : '') : over ? `<span class="money over">超支 ${money(sp - b)}</span>` : b ? (sp === b ? '剛好用完' : `剩 ${money(b - sp)}`) : '沒有預算';
      return `<div class="mrow"${o || r ? ` data-k="${o ? e.id : 'rest'}"` : ''}><div class="row"><span class="grow">${save ? '' : `<span class="sw" style="background:${o ? o.color : r ? 'var(--muted)' : 'var(--line)'}"></span>`}${esc(e.name)}</span><span class="num"><b>${money(sp)}</b> / ${money(b)}</span></div>
        <div class="bar ${envState(e.id, b, sp, monthElapsed(ym))}"><i style="width:${b > 0 ? Math.min(100, Math.max(0, sp / b * 100)).toFixed(1) : sp > 0 ? 100 : 0}%"></i></div>
        <div class="row muted"><span class="grow">${b > 0 ? `${save ? '存了' : '用掉'} ${pct(sp, b)}` : ''}</span><span>${state}</span></div></div>`;
    };
    const list = monthEnvs(plan, spent), spends = list.filter(e => !isSave(e.id)).sort((a, b) => spent[b.id] - spent[a.id]), saves = list.filter(e => isSave(e.id));
    return { title: `${ymLabel(ym)}花費與預算`, html: `<div class="bsum"><span>預算 <b>${money(bud)}</b></span><span>花費 <b>${money(used)}</b></span><span>${used > bud ? `超支 <b style="color:var(--danger)">${money(used - bud)}</b>` : `剩 <b>${money(bud - used)}</b>`}</span></div>` +
      (parts.length ? pieSvg(parts, parts.map(p => `${p.name} 花 ${money(p.v)}，預算 ${money(p.bud)}`).join('、')) + '<p class="muted mkey" style="text-align:center"><b style="color:var(--danger)">紅圈是預算</b>：沒碰到是還有剩，超出去是超支。<br>% 是用掉幾成，塊越寬表示預算越多。</p>' : '<p class="muted">這個月還沒有分配預算，先到「分配」設定。</p>') +
      (used ? '' : '<p class="muted">這個月還沒有花費。</p>') +
      `<h2 style="margin-top:12px">花費 / 預算</h2>${spends.map(row).join('')}<h2 style="margin-top:14px">已存 / 目標 <span class="muted" style="font-weight:normal;font-size:13px">合計 ${money(saved)}，不算花費</span></h2>${saves.map(row).join('')}${payRank(ym)}` };
  }
  function renderPie() {
    if (!pieOf) return;
    const e = pieOf.env && data.envelopes.find(x => x.id === pieOf.env);
    if (pieOf.env && !e) { $('#pie').close(); return; }
    const { title, html } = e ? envTrend(pieOf.ym, pieOf.sel, e) : monthPie(pieOf.ym);
    $('#pie').innerHTML = `<div class="row"><h2 id="pieTitle" class="grow">${esc(title)}</h2><button id="pieClose">關閉</button></div>${html}`;
  }
  function openPie(env) { pieOf = { ym: viewYm, sel: viewYm, env }; renderPie(); if (!$('#pie').open) $('#pie').showModal(); }
  $('#pie').addEventListener('close', () => { pieOf = null; });
  // 按關閉，或點視窗外面（要在外面按下才算，長按放開手指時才不會馬上關掉）
  let pieOut = false;
  $('#pie').addEventListener('pointerdown', e => { const r = $('#pie').getBoundingClientRect(); pieOut = e.target.id === 'pie' && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); });
  $('#pie').addEventListener('click', e => { if (e.target.id === 'pieClose' || (e.target.id === 'pie' && pieOut)) $('#pie').close(); pieOut = false; });
  $('#pie').addEventListener('click', e => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    pieOf.sel = b.dataset.m;
    renderPie();
    $(`#pie [data-m="${pieOf.sel}"]`).focus({ preventScroll: true });
  });
  // 點（或滑鼠移到）一塊或清單的一列：其他的變淡
  const pieFocus = e => { const t = e.target.closest('[data-k]'), k = t && t.dataset.k; $('#pie').querySelectorAll('[data-k]').forEach(x => x.classList.toggle('dim', !!k && x.dataset.k !== k)); };
  $('#pie').addEventListener('pointerover', pieFocus);
  $('#pie').addEventListener('click', pieFocus);
  $('#pie').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') pieFocus({ target: $('#pie') }); });
  // 長按半秒；手指移動（捲動）就取消。開了圖以後，放開手指的那一下不算點擊
  function onLongPress(box, pick) {
    let timer, x, y, fired = false, touch = false;
    const stop = () => clearTimeout(timer);
    box.addEventListener('pointerdown', e => {
      stop(); fired = false; touch = e.pointerType !== 'mouse';
      const hit = e.button === 0 && pick(e.target);
      if (!hit) return;
      x = e.clientX; y = e.clientY;
      timer = setTimeout(() => { fired = true; openPie(hit.env); }, 500);
    });
    box.addEventListener('pointermove', e => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) stop(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(n => box.addEventListener(n, stop));
    box.addEventListener('contextmenu', e => { if (touch && pick(e.target)) e.preventDefault(); });
    box.addEventListener('click', e => { if (fired) { fired = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    box.addEventListener('keydown', e => { const hit = (e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-pie], #bMonth') && pick(e.target); if (hit) { e.preventDefault(); openPie(hit.env); } });
  }
  onLongPress($('#bMonth'), () => ({ env: null }));
  onLongPress($('#bEnvs'), t => { const row = t.closest('.top, .bar') && t.closest('.env'); return row && { env: row.dataset.env }; });

  // ---------- 分配 ----------
  let draftEnvs = []; // 分配頁正在編輯的信封，按「儲存」才寫進 data
  const envRow = (e, amount) => `<tr data-row="${e.id}"><td><input data-name="${e.id}" value="${esc(e.name)}" aria-label="信封名稱">${e.type === 'save' ? '<span class="muted">存錢，不算花費</span>' : ''}</td>
        <td><input data-amt="${e.id}" type="number" inputmode="numeric" min="0" step="any" value="${amount || ''}" aria-label="${esc(e.name)} 金額" style="text-align:right"></td>
        <td class="num"><span class="pct"><input data-pct="${e.id}" type="number" inputmode="decimal" min="0" max="100" step="any" aria-label="${esc(e.name)} 佔收入幾 %">%</span>${isCustom(e) ? `<button data-edel="${e.id}" aria-label="隱藏 ${esc(e.name)}">✕</button>` : ''}</td></tr>`;
  function renderHidden() {
    const list = draftEnvs.filter(e => e.hidden);
    $('#envHidden').innerHTML = list.length ? '已隱藏：' + list.map(e => `<span class="chip">${esc(e.name)}<button data-eshow="${e.id}">恢復</button></span>`).join('') : '';
  }
  // 把信封放回表格裡該在的位置（花費的在儲蓄前面，存錢的在最後）
  function showRow(e) {
    const html = envRow(e, e.amount);
    if (e.type === 'save') $('#bSetupTable tbody').insertAdjacentHTML('beforeend', html);
    else $(`[data-row="${SAVE_ENV}"]`).insertAdjacentHTML('beforebegin', html);
    setupDirty = true;
    renderHidden();
    updateAllocMsg();
    $(`[data-amt="${e.id}"]`).focus();
  }
  function renderSetup() {
    const plan = monthPlan(viewYm);
    $('#setupTitle').textContent = `收入與信封分配（${ymLabel(viewYm)}起）`;
    const list = plan.incomes && plan.incomes.length ? plan.incomes : [{ name: '薪水', amount: '' }];
    $('#bIncomes').innerHTML = '';
    list.forEach(x => addIncomeRow(x.name, x.amount));
    $('#bSetupTable').innerHTML = '<tr><th>信封</th><th class="num">金額</th><th class="num">比例</th></tr>' +
      shownEnvs().map(e => envRow(e, plan.alloc[e.id])).join('');
    draftEnvs = clone(data.envelopes);
    renderHidden();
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
    const alloc = Object.fromEntries(draftEnvs.filter(e => !e.hidden).map(e => [e.id, parseFloat($(`[data-amt="${e.id}"]`).value) || 0]));
    return { income, incomes, alloc };
  }
  const pct1 = (v, income) => Math.round(v / income * 1000) / 10; // 最多一位小數
  function updateAllocMsg(typing) { // typing：正在打的比例欄，不要蓋掉
    const { income, alloc } = setupValues(), total = Object.values(alloc).reduce((a, b) => a + b, 0);
    Object.keys(alloc).forEach(id => { const i = $(`[data-pct="${id}"]`); i.disabled = !income; if (i !== typing) i.value = income ? pct1(alloc[id], income) : ''; });
    $('#bIncomeTotal').textContent = money(income);
    const m = $('#bAllocMsg');
    m.className = 'muted';
    if (!income) m.textContent = `已分配 ${money(total)}`;
    else if (total > income) { m.className = 'warnline'; m.textContent = `分配 ${money(total)}，超出收入 ${money(total - income)}（${pct1(total - income, income)}%）`; }
    else if (total < income) m.textContent = `已分配 ${money(total)}，還有 ${money(income - total)}（${pct1(income - total, income)}%）沒分配`;
    else m.textContent = `剛好分完 ${money(total)} 👍`;
  }
  $('#pageSetup').addEventListener('input', e => {
    setupDirty = true;
    const id = e.target.dataset.pct;
    // 填比例 → 換算成金額（存的是金額）
    if (id) $(`[data-amt="${id}"]`).value = Math.round(setupValues().income * Math.max(0, parseFloat(e.target.value) || 0) / 100) || '';
    updateAllocMsg(id ? e.target : null);
  });
  $('#pageSetup').addEventListener('change', e => { if (e.target.dataset.pct) updateAllocMsg(); });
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
    const { income, alloc } = setupValues(), tithe = draftEnvs.find(e => e.id === TITHE && !e.hidden);
    if (!income) { toast('先填每月可用收入'); $('#bIncomes [data-iamt]').focus(); return; }
    // 什一奉獻還沒填就建議收入的 10%
    if (tithe && !alloc[TITHE]) $(`[data-amt="${TITHE}"]`).value = alloc[TITHE] = Math.round(income / 10);
    // 自己新增的信封沒有建議比例：金額照填的，剩下的再按比例分
    const avail = income - draftEnvs.filter(e => isCustom(e) && !e.hidden).reduce((s, e) => s + alloc[e.id], 0);
    if (avail <= 0) { toast('自己新增的信封已經把收入分完了，先把金額調低'); return; }
    let rest = avail;
    ENV_IDS.forEach((id, i) => {
      // 取整到百元，零頭全部放進儲蓄
      const v = id === SAVE_ENV ? rest : Math.floor(avail * ENVS[i][1] / 100 / 100) * 100;
      rest -= v;
      $(`[data-amt="${id}"]`).value = v;
    });
    setupDirty = true;
    updateAllocMsg();
  });
  const nameNow = e => { const i = $(`[data-name="${e.id}"]`); return (i && i.value.trim()) || e.name; };
  $('#envAdd').addEventListener('click', () => {
    const name = $('#envNew').value.trim(), save = $('#envType').value === 'save';
    if (!name) { toast('先輸入信封名稱'); $('#envNew').focus(); return; }
    if (syncCfg && !base.envs) { toast('要先更新試算表的 Apps Script，再到「設定」按立即同步，才能新增信封'); return; }
    let e = draftEnvs.find(x => itemKey(x.hidden ? x.name : nameNow(x)) === itemKey(name));
    if (e && !e.hidden) { toast(`已經有「${name}」了`); return; }
    if (e && (e.type === 'save') !== save) { toast(`有一個已隱藏的「${name}」，類型不一樣：請換個名稱，或按「恢復」`); return; }
    if (e) { delete e.hidden; toast(`「${name}」之前隱藏過，已經恢復，按「儲存」生效`); }
    else {
      e = { id: 'x' + uid(), name, amount: 0, ...(save ? { type: 'save' } : {}) };
      draftEnvs.push(e);
      toast(`已加上「${name}」，填好金額按「儲存」`);
    }
    $('#envNew').value = '';
    showRow(e);
  });
  $('#bSetupTable').addEventListener('click', ev => {
    const b = ev.target.closest('[data-edel]');
    if (!b) return;
    const e = draftEnvs.find(x => x.id === b.dataset.edel);
    if (data.envelopes.some(x => x.id === e.id)) { e.name = nameNow(e); e.amount = 0; e.hidden = true; toast(`隱藏「${e.name}」，按「儲存」生效；以前的帳會留著`); }
    else draftEnvs = draftEnvs.filter(x => x !== e); // 剛加、還沒儲存過的直接拿掉
    b.closest('tr').remove();
    setupDirty = true;
    renderHidden();
    updateAllocMsg();
  });
  $('#envHidden').addEventListener('click', ev => {
    const b = ev.target.closest('[data-eshow]');
    if (!b) return;
    const e = draftEnvs.find(x => x.id === b.dataset.eshow);
    delete e.hidden;
    showRow(e);
  });
  $('#bSaveSetup').addEventListener('click', () => {
    // 試算表的明細是用名稱認信封，所以不能同名
    const names = draftEnvs.map(e => itemKey(e.hidden ? e.name : nameNow(e)));
    const dup = draftEnvs.find((e, i) => !e.hidden && names.some((n, j) => j !== i && n === names[i]));
    if (dup) { toast(`「${nameNow(dup)}」和另一個信封同名，請改名`); $(`[data-name="${dup.id}"]`).focus(); return; }
    const { income, incomes, alloc } = setupValues();
    setupDirty = false;
    const plans = { [viewYm]: monthPlan(viewYm).alloc }, monthPlan0 = ym => (data.months[ym] || { alloc: plans[ym] || {} }).alloc;
    withUndo('已儲存信封分配', () => {
      data.income = income;
      data.setupAt = Date.now();
      data.incomes = incomes;
      const had = data.envelopes;
      data.envelopes = keepEnvs(draftEnvs.map(e => ({ ...e, name: e.hidden ? e.name : nameNow(e), amount: alloc[e.id] || 0 })), had); // 編輯途中別台新增的也留著
      data.envelopes.forEach(e => {
        if (!e.hidden && !(e.id in alloc)) alloc[e.id] = e.amount;
        // 新信封的名稱以前歸在別的信封：忘掉舊的，之後打這個名稱就歸到新信封
        if (!had.some(x => x.id === e.id)) Object.keys(data.items).forEach(n => { if (itemKey(n) === itemKey(e.name)) delete data.items[n]; });
      });
      // 隱藏的信封：那個月已經記過帳就留著當月預算，不然會變成超支
      const forMonth = ym => {
        const out = { ...alloc }, old = monthPlan0(ym);
        data.envelopes.forEach(e => { if (e.hidden && old[e.id] && data.tx.some(t => t.env === e.id && t.date.slice(0, 7) === ym)) out[e.id] = old[e.id]; });
        return out;
      };
      // 套用到正在看的月份，以及之後已建立的月份；之前的月份保留原本預算
      data.months[viewYm] = { income, incomes, alloc: forMonth(viewYm) };
      Object.keys(data.months).forEach(k => { if (k > viewYm) data.months[k] = { income, incomes: incomes.map(x => ({ ...x })), alloc: forMonth(k) }; });
    });
  });

  // ---------- 設定：記住的品項 ----------
  function renderItems() {
    const names = Object.keys(data.items).sort((a, b) => a.localeCompare(b, 'zh-Hant'));
    $('#itemList').innerHTML = names.length
      ? data.envelopes.map(({ id }) => {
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
    out.envelopes = keepEnvs(out.envelopes, (useInc ? local : inc).envelopes);
    for (const k of new Set([...Object.keys(local.months), ...Object.keys(inc.months)])) {
      const a = local.months[k], b = inc.months[k];
      out.months[k] = JSON.parse(JSON.stringify(a && b ? (useInc ? b : a) : a || b));
    }
    out.items = { ...local.items, ...inc.items };
    out.pays = EnvelopePay.mergePays(local.pays, inc.pays);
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
        if (!confirm(`匯入 ${d.tx.length} 筆紀錄？目前的資料會被整個取代。` + (syncCfg ? '\n已連 Google 試算表：試算表和家人裝置上的紀錄也會一起換掉。' : ''))) return;
        withUndo('已匯入（取代）', () => { data = normBudget(d); });
        return;
      }
      const r = mergeBudget(data, normBudget(d));
      withUndo(`合併完成：新增 ${r.added} 筆` + (r.removed ? `、刪除 ${r.removed} 筆` : '') + `，分配設定${r.useInc ? '用備份的' : '保留這裡的（比較新）'}`, () => { data = r.out; });
    } catch (err) { toast('匯入失敗：' + err.message); }
  });
  $('#wipeBtn').addEventListener('click', () => {
    if (syncCfg) { // 連著試算表：先選只清這台，還是連試算表（和家人的裝置）一起清
      $('#wipeMsg').textContent = `這台連著 Google 試算表，共 ${data.tx.length} 筆紀錄。要清哪裡？`;
      $('#wipeWord').value = ''; $('#wipeAll').disabled = true;
      $('#wipeBox').hidden = false;
      $('#wipeBox').scrollIntoView({ block: 'nearest' });
      return;
    }
    if (!confirm(`清空全部 ${data.tx.length} 筆紀錄和信封設定？`)) return;
    setupDirty = false;
    withUndo('已清空', () => { data = normBudget(null); });
  });
  $('#wipeNo').addEventListener('click', () => { $('#wipeBox').hidden = true; });
  $('#wipeSave').addEventListener('click', () => $('#saveBtn').click());
  $('#wipeWord').addEventListener('input', () => { $('#wipeAll').disabled = $('#wipeWord').value.trim() !== '清空'; });
  $('#wipeLocal').addEventListener('click', () => {
    if (!syncCfg || syncBusy()) return;
    const n = pendingOps();
    if (n && !confirm(`還有 ${n} 項變更沒傳到試算表，清掉這台就不見了。還是要清嗎？`)) return;
    disconnectSheet(); // 先中斷再清，試算表才不會跟著清
    setupDirty = false;
    withUndo('已清空這台並中斷同步，試算表沒有動', () => { data = normBudget(null); });
  });
  $('#wipeAll').addEventListener('click', () => {
    if (!syncCfg || $('#wipeWord').value.trim() !== '清空' || syncBusy()) return;
    $('#wipeBox').hidden = true;
    setupDirty = false;
    withUndo('已清空，試算表也會一起清', () => { data = normBudget(null); });
  });

  // ---------- Google 試算表同步（apps-script.gs） ----------
  // 手機和電腦都讀寫同一份試算表。做法：base 是上次同步後試算表的狀態，把目前資料和 base 比對出變更（新增、修改、刪除、設定），
  // 送給 Apps Script 套用後，拿回試算表的最新完整狀態。記帳、刪除、復原、匯入都不用個別處理；沒網路時變更留著，連上再補傳。
  const SYNC_KEY = 'envelope-budget-sync', BASE_KEY = 'envelope-budget-base'; // 網址和密碼只存在這台，不會進備份檔
  const EMPTY_STATE = () => ({ settings: null, months: {}, items: {}, pays: EnvelopePay.normPays(), tx: [] });
  const clone = o => JSON.parse(JSON.stringify(o));
  const stable = o => JSON.stringify(o, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, x) => (a[x] = v[x], a), {}) : v);
  const canonTx = t => ({ id: String(t.id), date: String(t.date || ''), note: String(t.note || ''), env: String(t.env || ''), amount: +t.amount || 0, by: String(t.by || ''), pay: String(t.pay || '') });
  const canonSettings = s => s ? {
    income: +s.income || 0,
    incomes: (s.incomes || []).map(x => ({ name: String(x.name || ''), amount: +x.amount || 0 })),
    envelopes: normEnvs(s.envelopes),
    setupAt: +s.setupAt || 0,
  } : null;
  // people：試算表的程式支不支援記帳人（舊版 apps-script.gs 會把 by 丟掉）
  // payOk：試算表的程式支不支援支付方式（v0.14.0 起）
  // envs：試算表的程式認不認得自己新增的信封（v0.10.0 起）
  const canonState = S => ({ people: !!(S && S.people), envs: !!(S && S.envs), payOk: !!(S && S.payOk), pays: EnvelopePay.normPays(S && S.pays), settings: canonSettings(S && S.settings), months: (S && S.months) || {}, items: (S && S.items) || {}, tx: ((S && S.tx) || []).map(canonTx) });
  const toShape = d => canonState({ settings: d, months: d.months, items: d.items, pays: d.pays, tx: d.tx });
  // 試算表的狀態 → App 的資料；在試算表補記、信封名稱對不上的，用品項自動歸類（之後同步會把歸好的信封寫回去）
  const fromShape = S => {
    const envs = normEnvs(S.settings && S.settings.envelopes);
    return normBudget({
      ...(S.settings || {}), months: clone(S.months), items: clone(S.items), pays: S.pays,
      tx: S.tx.map(t => ({ ...t, env: envs.some(e => e.id === t.env) ? t.env : guessEnv(t.note, S.items, envs) || 'e9' })),
    });
  };
  function diffOps(base, cur, all) { // all：不管試算表支不支援，全部都比
    const people = all || base.people, payOk = all || base.payOk;
    const cmp = t => stable({ ...t, ...(people ? {} : { by: '' }), ...(payOk ? {} : { pay: '' }) });
    const ops = [], pays = payOk ? cur.pays.filter(p => stable(p) !== stable(base.pays.find(x => x.id === p.id))) : [];
    if (pays.length) ops.push({ op: 'pays', pays });
    const old = new Map(base.tx.map(t => [t.id, t])), now = new Set();
    for (const t of cur.tx) { now.add(t.id); if (!old.has(t.id) || cmp(old.get(t.id)) !== cmp(t)) ops.push({ op: 'put', tx: t }); }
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
      else if (op.op === 'settings') { if (!st.settings || op.settings.setupAt >= st.settings.setupAt) st.settings = { ...op.settings, envelopes: keepEnvs(op.settings.envelopes, st.settings && st.settings.envelopes) }; }
      else if (op.op === 'months') for (const k of Object.keys(op.months)) { if (!st.months[k] || op.setupAt >= (st.settings ? st.settings.setupAt : 0)) st.months[k] = op.months[k]; }
      else if (op.op === 'pays') st.pays = EnvelopePay.mergePays(st.pays, op.pays);
      else if (op.op === 'item') st.items[op.name] = op.env;
      else if (op.op === 'unitem') delete st.items[op.name];
    }
    return st;
  }

  // 保護試算表裡家裡的設定（S 是試算表目前的狀態）：
  // 第一次連這份試算表（first）時，分配設定一律以試算表的為準；連過之後，比較舊的設定產生的每月方案也不能蓋過去
  function protectHome(ops, S, first) {
    const homeAt = S.settings ? S.settings.setupAt : 0;
    if (!homeAt) return ops; // 試算表還沒有人設定過：照常上傳
    const out = [];
    for (const op of ops) {
      if (op.op === 'settings') {
        const home = S.settings.envelopes, mine = op.settings.envelopes;
        if (!first && op.settings.setupAt >= homeAt) { out.push({ ...op, settings: { ...op.settings, envelopes: keepEnvs(mine, home) } }); continue; }
        // 用家裡的分配；但這台新增、而且記過帳的信封要帶過去，不然那些帳會找不到信封
        const extra = mine.filter(e => isCustom(e) && !home.some(x => x.id === e.id) && ops.some(o => o.op === 'put' && o.tx.env === e.id));
        if (extra.length) out.push({ op: 'settings', settings: { ...S.settings, envelopes: keepEnvs(home, extra.map(e => ({ ...e, amount: 0 }))) } });
        continue;
      }
      if (op.op !== 'months') { out.push(op); continue; }
      const stale = first || op.setupAt < homeAt;
      const months = Object.fromEntries(Object.entries(op.months).filter(([k, m]) => {
        if (S.months[k]) return !stale && (op.setupAt > homeAt || !!base.months[k]);
        return !stale || (k < thisYm() && m.income > 0); // 試算表沒有的月份：過去的補上，本月以後跟著家裡的設定
      }));
      if (Object.keys(months).length) out.push({ ...op, months });
    }
    return out;
  }

  let syncCfg = null, base = EMPTY_STATE();
  try { syncCfg = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); } catch {}
  try { base = canonState(JSON.parse(localStorage.getItem(BASE_KEY) || 'null')); } catch {}
  // 這台的帳上次成功同步的是哪一份試算表（中斷後也留著）：換成另一份時要先問，免得兩家的帳混在一起
  const LAST_KEY = 'envelope-budget-last';
  let lastUrl = '';
  try { lastUrl = localStorage.getItem(LAST_KEY) || (syncCfg && base.settings ? syncCfg.url : ''); } catch {}
  let syncing = false, syncAgain = false, syncTimer, syncState = { ok: null, msg: '' };
  const pendingOps = () => syncCfg ? diffOps(base, toShape(data)).length : 0;
  function scheduleSync(ms) {
    if (!syncCfg) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncNow(false), ms === undefined ? 800 : ms);
  }
  // 按「記帳」：馬上同步，結果接在「記了多少」的提示後面
  let showSync = false;
  function syncAdded() {
    if (!syncCfg) return;
    clearTimeout(syncTimer);
    showSync = true;
    $('#toastSync').textContent = '同步中…';
    $('#toastSync').hidden = false;
    syncNow(false);
  }
  async function callSheet(ops, cfg = syncCfg) {
    let res, j;
    try { res = await fetch(cfg.url, { method: 'POST', body: JSON.stringify({ key: cfg.key, ops, envs: true }) }); }
    catch { throw new Error('連不上試算表（沒有網路，或網址不對、部署時存取權沒選「所有人」）'); }
    try { j = await res.json(); } catch { throw new Error('試算表回應看不懂（網址要是 Apps Script 部署的 …/exec）'); }
    if (!j.ok) throw new Error(j.error || '同步失敗');
    return canonState({ ...j.state, people: j.people, envs: j.envs, payOk: j.payOk });
  }
  async function syncNow(interactive) {
    if (!syncCfg) return;
    if (syncing) { syncAgain = true; return; }
    syncing = true;
    renderSync();
    const url = syncCfg.url;
    const sent = toShape(data), first = !base.settings;
    let ops = diffOps(base, sent);
    try {
      // 要送分配設定或每月方案時，先讀試算表現在的，避免蓋掉家裡的設定
      let S = null;
      if (ops.some(o => o.op === 'settings' || o.op === 'months')) {
        S = await callSheet([]);
        ops = protectHome(ops, S, first);
      }
      const joined = first && !!S && !!S.settings && S.settings.setupAt > 0;
      if (!S || ops.length) S = await callSheet(ops);
      const nowShape = toShape(data);
      let next;
      if (stable(nowShape) !== stable(sent)) { next = fromShape(applyOpsLocal(clone(S), protectHome(diffOps(sent, nowShape, true), S, joined))); syncAgain = true; }
      else next = fromShape(S);
      // 試算表不支援記帳人，或剛換成支援的版本：名字先用這台留著的（剛換版本的，接著會補傳）
      if (!S.people || !base.people) {
        const names = new Map(data.tx.map(t => [t.id, t.by]));
        next.tx.forEach(t => { if (!t.by && names.get(t.id)) t.by = names.get(t.id); });
      }
      // 支付方式同樣處理
      if (!S.payOk || !base.payOk) {
        const kept = new Map(data.tx.map(t => [t.id, t.pay]));
        next.tx.forEach(t => { if (!t.pay && kept.get(t.id)) t.pay = kept.get(t.id); });
      }
      next.pays = EnvelopePay.mergePays(next.pays, data.pays);
      if (S.envs) addTithe(next);
      const replaced = joined && nowShape.settings.setupAt > 0 && stable(nowShape.settings) !== stable(S.settings);
      if (joined) setupDirty = false; // 分配頁打到一半的也換成家裡的，免得之後按儲存又蓋掉
      base = S;
      lastUrl = url;
      if (diffOps(base, toShape(next)).length) syncAgain = true; // 在試算表補記的列歸好信封了，要寫回去
      const incoming = stable(toShape(next)) !== stable(nowShape);
      if (incoming) { data = next; undoFn = null; $('#toastUndo').hidden = true; } // 別台的變更進來了：舊的「復原」不能再用
      try { localStorage.setItem(KEY, JSON.stringify(data)); localStorage.setItem(BASE_KEY, JSON.stringify(base)); localStorage.setItem(LAST_KEY, lastUrl); } catch {}
      syncState = { ok: true, msg: '已同步（' + new Date().toLocaleTimeString('zh-TW', { hour12: false }) + '）' + (replaced ? '。這台原本的分配沒有上傳，已改用試算表裡的' : '') };
      if (incoming || joined) renderAll();
      if (interactive) toast(replaced ? '已連線，分配改用試算表裡的設定' : `已同步：上傳 ${ops.length} 項變更` + (incoming ? '，也收到試算表的更新' : ''));
    } catch (e) {
      syncState = { ok: false, msg: e.message };
      if (interactive) toast('同步失敗：' + e.message);
    } finally {
      syncing = false;
      renderSync();
      renderHead();
      if (showSync && !$('#toastSync').hidden && !(syncAgain && syncState.ok)) $('#toastSync').textContent = syncState.ok ? '✓ 已同步' : '⚠ 還沒同步，連上後自動補傳';
      if (!syncAgain) showSync = false;
      if (syncAgain) { syncAgain = false; scheduleSync(300); }
    }
  }
  function renderSync() {
    const on = !!syncCfg;
    if (!on) $('#wipeBox').hidden = true;
    $('#setupJoin').hidden = on || data.setupAt > 0 || data.income > 0;
    $('#syConnect').textContent = on ? '重新連線' : '連線';
    $('#syNow').hidden = $('#syOff').hidden = !on;
    if (on && document.activeElement !== $('#syUrl')) $('#syUrl').value = syncCfg.url;
    const st = $('#syStatus'), n = pendingOps();
    st.className = on && syncState.ok === false ? 'warnline' : 'muted';
    st.textContent = !on ? '還沒連線：資料只存在這台。'
      : syncing ? '同步中…'
      : syncState.ok === false ? `同步失敗：${syncState.msg}` + (n ? `。還有 ${n} 項變更存在這台，連上後會自動補傳。` : '')
      : (syncState.msg || '已連線') + (n ? `，還有 ${n} 項變更待上傳` : '') +
        (syncState.ok && me && !base.people ? '。試算表的程式是舊版，記帳人的名字還不會同步，請照設定說明更新 Apps Script。' : '') +
        (syncState.ok && !base.payOk ? '。試算表的程式是舊版，支付方式還不會同步，請照設定說明更新 Apps Script。' : '') +
        (syncState.ok && !base.envs && data.envelopes.some(isCustom) ? '。試算表的程式是舊版，還不認得自己新增的信封，請照設定說明更新 Apps Script。' : '');
  }
  let switchTo = null; // 等使用者選「合併」或「換成那一份」的試算表 { url, key }
  function closeSwitch() { switchTo = null; $('#sySwitch').hidden = true; }
  function connectTo(url, key) {
    // 換了網址（另一份試算表）就從頭比對：這台的資料全部上傳、合併
    if (!syncCfg || syncCfg.url !== url) base = EMPTY_STATE();
    syncCfg = { url, key };
    closeSwitch();
    $('#syKey').value = '';
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(syncCfg)); localStorage.setItem(BASE_KEY, JSON.stringify(base)); } catch {}
    syncState = { ok: null, msg: '' };
    syncNow(true);
  }
  const syncBusy = () => { if (syncing) toast('正在同步，請等幾秒再按一次'); return syncing; };
  $('#syConnect').addEventListener('click', async () => {
    const url = $('#syUrl').value.trim(), key = $('#syKey').value;
    if (!/^https:\/\/\S+$/.test(url)) { toast('請貼上 Apps Script 部署的網址（https://script.google.com/macros/s/…/exec）'); $('#syUrl').focus(); return; }
    if (!key && !(syncCfg && syncCfg.url === url)) { toast('請輸入 Apps Script 裡設定的密碼'); $('#syKey').focus(); return; }
    if (syncBusy()) return;
    closeSwitch();
    const cfg = { url, key: key || syncCfg.key };
    const hasData = data.tx.length || data.income || data.setupAt;
    if (!lastUrl || lastUrl === url || !hasData) { connectTo(cfg.url, cfg.key); return; }
    // 這台有帳，而且同步過另一份試算表：先只讀不寫，確定連得上再問；選好之前維持原本的連線
    $('#syConnect').disabled = true;
    try {
      const S = await callSheet([], cfg);
      if ($('#syUrl').value.trim() !== url) return; // 等的時候又改了網址
      switchTo = cfg;
      $('#sySwitchMsg').textContent = `這台有 ${data.tx.length} 筆紀錄，是和另一份試算表同步的；你要連的這份有 ${S.tx.length} 筆。要怎麼處理？`;
      $('#sySwitch').hidden = false;
      $('#sySwitch').scrollIntoView({ block: 'nearest' });
    } catch (e) { toast('連線失敗：' + e.message + (syncCfg ? '。還是連著原本的試算表' : '')); }
    finally { $('#syConnect').disabled = false; }
  });
  $('#syUrl').addEventListener('input', closeSwitch);
  $('#sySwitchNo').addEventListener('click', () => { closeSwitch(); $('#syKey').value = ''; $('#syUrl').value = syncCfg ? syncCfg.url : ''; });
  $('#sySwitchSave').addEventListener('click', () => $('#saveBtn').click());
  $('#sySwitchMerge').addEventListener('click', () => { if (switchTo && !syncBusy()) connectTo(switchTo.url, switchTo.key); });
  $('#sySwitchNew').addEventListener('click', () => {
    if (!switchTo || syncBusy()) return;
    const n = syncCfg && syncCfg.url === lastUrl ? pendingOps() : 0;
    if (!confirm(`清掉這台的 ${data.tx.length} 筆紀錄和分配，換成另一份試算表的？這一步不能復原。` +
      (n ? `\n注意：還有 ${n} 項變更沒傳到原本的試算表，會不見。` : '') + '\n原本的試算表不會被改。')) return;
    const { url, key } = switchTo;
    syncCfg = null; // 先離開原本的試算表，清空才不會同步過去
    setupDirty = false; undoFn = null; $('#toastUndo').hidden = true;
    data = normBudget(null);
    try { localStorage.removeItem(SYNC_KEY); localStorage.removeItem(BASE_KEY); } catch {}
    save();
    connectTo(url, key);
  });
  $('#setupJoinBtn').addEventListener('click', () => { showPage('pageSet'); $('#syUrl').focus(); });
  $('#syNow').addEventListener('click', () => syncNow(true));
  function disconnectSheet() {
    syncCfg = null; base = EMPTY_STATE(); syncState = { ok: null, msg: '' };
    try { localStorage.removeItem(SYNC_KEY); localStorage.removeItem(BASE_KEY); } catch {}
  }
  $('#syOff').addEventListener('click', () => {
    if (!confirm('中斷和試算表的同步？這台的資料會留著，試算表也不會被改。')) return;
    disconnectSheet();
    renderSync(); renderHead();
    toast('已中斷同步');
  });
  $('#headSum').addEventListener('click', e => { if (e.target.closest('#syWarn')) syncNow(true); });
  window.addEventListener('online', () => scheduleSync(0));
  window.addEventListener('focus', () => scheduleSync(100));
  setInterval(() => { if (!document.hidden) scheduleSync(0); }, 120000);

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
  renderSync();
  if (syncCfg) syncNow(false);
  // 還沒設定收入 → 先到「分配」
  if (!data.income && !data.tx.length) showPage('pageSetup');
  if (location.hash === '#setup') showPage('pageSetup');
})();
