/** @OnlyCurrentDoc */
// ↑ 只存取這一份試算表（權限較小），這行不要刪
// 信封理財 — Google 試算表同步（Apps Script）
//
// 設定步驟（詳見 README「Google 試算表同步」）：
// 1. 建一份新的 Google 試算表（不用公開分享）
// 2. 選「擴充功能 → Apps Script」，把編輯器裡原本的內容全部換成這整個檔案
// 3. 把下面的 KEY 改成你自己的密碼（App 裡要填一樣的），按儲存
// 4. 「部署 → 新增部署作業 → 類型：網頁應用程式」，執行身分選「我」，存取權選「所有人」，按部署並授權
// 5. 把產生的網址（https://script.google.com/macros/s/…/exec）和密碼填到 App 的「設定 → Google 試算表同步」
// 之後改了這個檔案，要「部署 → 管理部署作業 → 編輯 → 版本：新版本」才會生效。
//
// 試算表內容：
// - 一年一個分頁（例如「2026」）：左邊是明細（日期、品項、信封、金額、記帳人、支付），右邊是每月的收入、預算、花費、剩餘、每人花費、支付方式、信用卡扣款
//   可以直接在明細往下補記或修改（日期、品項、信封、金額、記帳人、支付），App 下次同步會讀進來；E 欄（隱藏）是編號，不要改
// - 「設定」分頁：信封、每月分配、收入、記住的品項（只供查看，請在 App 裡改）
// - 「_app」分頁（隱藏）：App 用的設定資料，不要改

const KEY = "請改成你自己的密碼";

const APP_SHEET = "_app";
const SET_SHEET = "設定";
const DEFAULT_ENVS = ["食物", "交通", "水電帳單", "居住", "娛樂社交", "治裝日用", "教育進修", "醫療保險", "雜支稅金", "儲蓄"];
const SAVE_ENV = "e10";
const isSave_ = function (e) { return e.id === SAVE_ENV || e.type === "save"; };      // 存錢型：不算花費
const isCustom_ = function (e) { return !/^e([1-9]|10)$/.test(e.id); };                 // 在 App 自己新增的信封
const DEFAULT_PAYS = [{ id: "p1", name: "現金", kind: "cash", at: 0 }, { id: "p2", name: "LINE Pay", kind: "wallet", at: 0 }, { id: "p3", name: "Google Pay", kind: "wallet", at: 0 }, { id: "p4", name: "轉帳", kind: "cash", at: 0 }]; // 和 pay.js 相同
const FIRST_ROW = 4;  // 明細從第 4 列開始（第 3 列是表頭）
const COLORS = { head: "#b9583a", headInk: "#ffffff", sub: "#fbe3d6", red: "#fbe0dc", redInk: "#b3362a", note: "#85705f", text: "#4a3b30", line: "#eedfcf" };
const MONEY = '#,##0;[Red]-#,##0;"-"';

function doGet() {
  return out_({ ok: true, app: "envelope-budget", msg: "信封理財同步服務運作中" });
}

function doPost(e) {
  let p = {};
  try { p = JSON.parse(e.postData.contents); } catch (_) {}
  return handle_(p);
}

function handle_(p) {
  try {
    if (KEY === "請改成你自己的密碼") throw new Error("Apps Script 裡的 KEY 還沒改成你的密碼");
    if (p.key !== KEY) throw new Error("密碼不正確");
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const st = readState_(ss);
      // v0.9.x 以前的 App 只認得 10 個信封，會把新信封的帳改歸到別處：先擋下來，它的變更會留著，更新後自動補傳
      if (!p.envs && envNames_(st).some(isCustom_)) throw new Error("家裡新增了信封，這台的 App 是舊版，請關掉再開一次更新到 v0.10.0；這台記的帳會留著，更新後自動補傳");
      const changed = applyOps_(st, p.ops || []) || st.dirty;
      delete st.dirty;
      if (changed) writeState_(ss, st);
      return out_({ ok: true, people: true, envs: true, payOk: true, state: st }); // people：支援記帳人；envs：支援自己新增的信封；payOk：支援支付方式
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return out_({ ok: false, error: String((err && err.message) || err) });
  }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// 在編輯器選這個函式按「執行」，可以確認程式讀得到試算表（結果顯示在執行記錄）
function testRead() {
  const st = readState_(SpreadsheetApp.getActiveSpreadsheet());
  Logger.log("讀到 " + st.tx.length + " 筆紀錄；" + (st.settings ? "有" : "還沒有") + " App 設定");
}

// ---------- 純資料邏輯（不碰試算表；App 的測試也會直接拿來用） ----------

// 狀態：{ settings: { income, incomes, envelopes: [{ id, name, amount }], setupAt } | null,
//        months: { 'YYYY-MM': 方案 }, items: { 品項: 信封 id },
//        tx: [{ id, date: 'YYYY-MM-DD' 或看不懂的原文, note, env: 信封 id 或 '', envName, amount, by: 記帳人, tab }] }
function envNames_(st) {
  return st.settings && st.settings.envelopes ? st.settings.envelopes : DEFAULT_ENVS.map(function (n, i) { return { id: "e" + (i + 1), name: n }; });
}
function nameOfEnv_(st, id) {
  const e = envNames_(st).find(function (x) { return x.id === id; });
  return e ? e.name : "";
}
function envOfName_(st, name) {
  const n = String(name || "").trim();
  const same = envNames_(st).filter(function (x) { return x.name === n; });
  const e = same.find(function (x) { return !x.hidden; }) || same[0];
  return e ? e.id : "";
}

// 支付方式：內建的加上 App 送來的
function payList_(st) {
  return DEFAULT_PAYS.map(function (d) { return (st.pays || []).find(function (p) { return p.id === d.id; }) || d; })
    .concat((st.pays || []).filter(function (p) { return !DEFAULT_PAYS.some(function (d) { return d.id === p.id; }); }));
}
function nameOfPay_(st, id) {
  const p = payList_(st).find(function (x) { return x.id === id; });
  return p ? p.name : "";
}
function payOfName_(st, name) {
  const n = String(name || "").trim().toLowerCase();
  const same = n ? payList_(st).filter(function (x) { return x.name.trim().toLowerCase() === n; }) : [];
  const p = same.find(function (x) { return !x.hidden; }) || same[0];
  return p ? p.id : "";
}

// 套用 App 送來的變更；有改到東西就回傳 true
function applyOps_(st, ops) {
  let changed = false;
  ops.forEach(function (op) {
    if (!op || typeof op !== "object") return;
    if (op.op === "put" && op.tx && op.tx.id) {
      const t = op.tx;
      const row = { id: String(t.id), date: String(t.date || ""), note: String(t.note || ""), env: String(t.env || ""), amount: +t.amount || 0, by: String(t.by || ""), pay: String(t.pay || "") };
      const i = st.tx.findIndex(function (x) { return x.id === row.id; });
      if (i >= 0) { row.tab = st.tx[i].tab; if (t.by === undefined) row.by = st.tx[i].by || ""; /* 舊版 App 沒有送記帳人 */ if (t.pay === undefined) row.pay = st.tx[i].pay || ""; if (!row.pay) row.payName = st.tx[i].payName || ""; st.tx[i] = row; } else st.tx.push(row);
      changed = true;
    } else if (op.op === "del" && op.id) {
      const n = st.tx.length;
      st.tx = st.tx.filter(function (x) { return x.id !== String(op.id); });
      if (st.tx.length !== n) changed = true;
    } else if (op.op === "settings" && op.settings) {
      // 分配設定：用比較新儲存的那一邊
      if (!st.settings || (+op.settings.setupAt || 0) >= (+st.settings.setupAt || 0)) {
        // 別台新增、這台還沒收到的信封要留著
        const own = st.settings ? (st.settings.envelopes || []).filter(function (e) { return isCustom_(e) && !(op.settings.envelopes || []).some(function (x) { return x.id === e.id; }); }) : [];
        st.settings = op.settings;
        if (own.length) st.settings = Object.assign({}, op.settings, { envelopes: (op.settings.envelopes || []).concat(own) });
        changed = true;
      }
    } else if (op.op === "months" && op.months) {
      Object.keys(op.months).forEach(function (k) { st.months[k] = op.months[k]; });
      changed = true;
    } else if (op.op === "pays" && Array.isArray(op.pays)) {
      // 支付方式：同一個用比較新的
      st.pays = st.pays || [];
      op.pays.forEach(function (p) {
        if (!p || !p.id || !p.name) return;
        const i = st.pays.findIndex(function (x) { return x.id === p.id; });
        if (i < 0) st.pays.push(p); else if ((+p.at || 0) > (+st.pays[i].at || 0)) st.pays[i] = p; else return;
        changed = true;
      });
    } else if (op.op === "item" && op.name) {
      st.items[op.name] = op.env;
      changed = true;
    } else if (op.op === "unitem" && op.name) {
      if (op.name in st.items) { delete st.items[op.name]; changed = true; }
    }
  });
  // 信封名稱跟著目前設定（改名後明細也一起換）
  st.tx.forEach(function (t) { if (t.env) t.envName = nameOfEnv_(st, t.env); });
  return changed;
}

// 某月的方案：有快照用快照；本月或以前、有用到的月份用目前設定
function monthPlan_(st, ym, thisYm) {
  if (st.months[ym]) return st.months[ym];
  if (ym > thisYm || !st.settings) return null;
  const used = ym === thisYm || st.tx.some(function (t) { return t.date.slice(0, 7) === ym; });
  if (!used) return null;
  const alloc = {};
  st.settings.envelopes.forEach(function (e) { alloc[e.id] = +e.amount || 0; });
  return { income: +st.settings.income || 0, incomes: st.settings.incomes || [], alloc: alloc };
}

// ---------- 讀寫試算表 ----------

function readState_(ss) {
  const st = { settings: null, months: {}, items: {}, pays: [], tx: [] };
  const app = ss.getSheetByName(APP_SHEET);
  if (app) {
    const v = app.getRange(1, 1, 4, 1).getValues();
    try { st.settings = v[0][0] ? JSON.parse(v[0][0]) : null; } catch (_) {}
    try { st.months = v[1][0] ? JSON.parse(v[1][0]) : {}; } catch (_) {}
    try { st.items = v[2][0] ? JSON.parse(v[2][0]) : {}; } catch (_) {}
    try { st.pays = v[3][0] ? JSON.parse(v[3][0]) : []; } catch (_) {}
  }
  const tz = ss.getSpreadsheetTimeZone();
  ss.getSheets().forEach(function (sh) {
    const tab = sh.getName();
    if (!/^\d{4}$/.test(tab)) return;
    const last = sh.getLastRow();
    if (last < FIRST_ROW) return;
    sh.getRange(FIRST_ROW, 1, last - FIRST_ROW + 1, 7).getValues().forEach(function (r) {
      const [d, note, envName, amt, id, by, pay] = r;
      if (d === "" && note === "" && amt === "") return;  // 空白列
      let date = "";
      if (d instanceof Date) date = Utilities.formatDate(d, tz, "yyyy-MM-dd");
      else {
        const m = String(d).trim().match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
        date = m ? m[1] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[3]).slice(-2) : String(d).trim();
      }
      const amount = typeof amt === "number" ? amt : +String(amt).replace(/[,$\s]/g, "") || 0;
      const row = { id: String(id || ""), date: date, note: String(note).trim(), env: envOfName_(st, envName), envName: String(envName).trim(), amount: amount, by: String(by || "").trim(), pay: payOfName_(st, pay), payName: String(pay || "").trim(), tab: tab };
      if (!row.id) { row.id = "s" + Utilities.getUuid().replace(/-/g, "").slice(0, 10); st.dirty = true; } // 在試算表手動新增的列：給編號
      st.tx.push(row);
    });
  });
  return st;
}

function writeState_(ss, st) {
  const tz = ss.getSpreadsheetTimeZone();
  const thisYm = Utilities.formatDate(new Date(), tz, "yyyy-MM");

  // _app：App 的設定（隱藏）
  let app = ss.getSheetByName(APP_SHEET);
  if (!app) { app = ss.insertSheet(APP_SHEET); app.hideSheet(); }
  app.getRange(1, 1, 4, 1).setNumberFormat("@").setValues([[JSON.stringify(st.settings)], [JSON.stringify(st.months)], [JSON.stringify(st.items)], [JSON.stringify(st.pays || [])]]);
  app.getRange(1, 2, 4, 1).setValues([["App 設定（不要改）"], ["每月方案（不要改）"], ["記住的品項（不要改）"], ["支付方式（不要改）"]]);

  writeSettingsSheet_(ss, st);

  // 年度分頁：依日期分年；看不懂的日期留在原本的分頁
  const byYear = {};
  st.tx.forEach(function (t) {
    const y = /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date.slice(0, 4) : (t.tab || thisYm.slice(0, 4));
    (byYear[y] = byYear[y] || []).push(t);
  });
  ss.getSheets().forEach(function (sh) { if (/^\d{4}$/.test(sh.getName()) && !byYear[sh.getName()]) byYear[sh.getName()] = []; });
  if (!byYear[thisYm.slice(0, 4)]) byYear[thisYm.slice(0, 4)] = [];
  Object.keys(byYear).sort().forEach(function (y) { writeYear_(ss, st, y, byYear[y], tz, thisYm); });
}

function writeSettingsSheet_(ss, st) {
  let sh = ss.getSheetByName(SET_SHEET);
  if (!sh) { sh = ss.insertSheet(SET_SHEET, 0); }
  sh.clear();
  sh.getRange(1, 1).setValue("信封理財：設定（只供查看，請在 App 裡改）").setFontSize(14).setFontWeight("bold").setFontColor(COLORS.head);
  const envs = envNames_(st).filter(function (e) { return !e.hidden; });
  const s = st.settings || {};
  const rows = [["信封", "每月分配"]].concat(envs.map(function (e) {
    const full = (s.envelopes || []).find(function (x) { return x.id === e.id; }) || {};
    return [e.name, +full.amount || 0];
  }));
  sh.getRange(3, 1, rows.length, 2).setValues(rows);
  head_(sh.getRange(3, 1, 1, 2));
  sh.getRange(4, 2, envs.length, 1).setNumberFormat(MONEY);
  const inc = [["收入來源", "每月金額"]].concat((s.incomes || []).map(function (x) { return [x.name || "收入", +x.amount || 0]; }));
  sh.getRange(3, 4, inc.length, 2).setValues(inc);
  head_(sh.getRange(3, 4, 1, 2));
  if (inc.length > 1) sh.getRange(4, 5, inc.length - 1, 1).setNumberFormat(MONEY);
  const items = Object.keys(st.items).sort().map(function (n) { return [n, nameOfEnv_(st, st.items[n])]; });
  const it = [["記住的品項", "歸到信封"]].concat(items);
  sh.getRange(3, 7, it.length, 2).setValues(it);
  head_(sh.getRange(3, 7, 1, 2));
  sh.setColumnWidth(1, 110); sh.setColumnWidth(4, 110); sh.setColumnWidth(7, 160);
}

function head_(range) {
  range.setBackground(COLORS.head).setFontColor(COLORS.headInk).setFontWeight("bold").setHorizontalAlignment("center");
}

function writeYear_(ss, st, y, list, tz, thisYm) {
  let sh = ss.getSheetByName(y);
  if (!sh) sh = ss.insertSheet(y);
  sh.clear();
  sh.setConditionalFormatRules([]);
  const ymOf = function (m) { return y + "-" + ("0" + m).slice(-2); };
  const plans = [];
  for (let m = 1; m <= 12; m++) plans.push(monthPlan_(st, ymOf(m), thisYm));
  // 花費的排前面、存錢的排後面；隱藏的信封只有這一年用過才列
  const used = envNames_(st).filter(function (e) {
    return !e.hidden || list.some(function (t) { return t.env === e.id; }) || plans.some(function (p) { return p && +p.alloc[e.id]; });
  });
  const saves = used.filter(isSave_), envs = used.filter(function (e) { return !isSave_(e); }).concat(saves);
  const spendN = envs.length - saves.length;

  sh.getRange(1, 1).setValue(y + " 年 信封理財").setFontSize(14).setFontWeight("bold").setFontColor(COLORS.head);
  sh.getRange(1, 3).setValue("由 App 同步。可以在左邊明細往下補記或修改（日期、品項、信封、金額、記帳人、支付），App 下次同步會讀進來；E 欄編號不要改。").setFontColor(COLORS.note);

  // 左邊：明細
  sh.getRange(3, 1, 1, 7).setValues([["日期", "品項", "信封", "金額", "編號（勿改）", "記帳人", "支付"]]);
  head_(sh.getRange(3, 1, 1, 7));
  list.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  if (list.length) {
    const rows = list.map(function (t) {
      const ok = /^\d{4}-\d{2}-\d{2}$/.test(t.date);
      return [ok ? Utilities.parseDate(t.date, tz, "yyyy-MM-dd") : t.date, t.note, t.env ? nameOfEnv_(st, t.env) : t.envName, t.amount, t.id, t.by || "", (t.pay && nameOfPay_(st, t.pay)) || t.payName || ""];
    });
    sh.getRange(FIRST_ROW, 1, rows.length, 7).setValues(rows);
    sh.getRange(FIRST_ROW, 1, rows.length, 1).setNumberFormat("yyyy/m/d");
    sh.getRange(FIRST_ROW, 4, rows.length, 1).setNumberFormat(MONEY);
  }
  // 信封欄下拉選單（補記時用）
  const rule = SpreadsheetApp.newDataValidation().requireValueInList(envs.filter(function (e) { return !e.hidden; }).map(function (e) { return e.name; }), true).setAllowInvalid(true).build();
  sh.getRange(FIRST_ROW, 3, Math.max(list.length, 1) + 200, 1).setDataValidation(rule);
  const payRule = SpreadsheetApp.newDataValidation().requireValueInList(payList_(st).filter(function (p) { return !p.hidden; }).map(function (p) { return p.name; }), true).setAllowInvalid(true).build();
  sh.getRange(FIRST_ROW, 7, Math.max(list.length, 1) + 200, 1).setDataValidation(payRule);

  // 右邊：月份總表（H 欄標題，I~T 是 1~12 月，U 全年）
  const L = 8, M0 = 9, T = 21;
  const grid = [];   // [列, 標題, 12 個值或公式, 全年, 樣式]
  let r = 3;
  const header = function (title) { grid.push([r++, title, null, null, "head"]); };
  const line = function (label, fn, kind) {
    const vals = [];
    for (let i = 0; i < 12; i++) vals.push(fn(i, r));
    grid.push([r, label, vals, "=SUM(I" + r + ":T" + r + ")", kind || ""]);
    return r++;
  };
  const col = function (i) { return String.fromCharCode(73 + i); }; // I..T
  const money = function (v) { return v === null || v === undefined ? "" : v; };

  header("收入");
  const names = [];
  plans.forEach(function (p) { if (p) (p.incomes || []).forEach(function (x) { const n = x.name || "收入"; if (names.indexOf(n) < 0) names.push(n); }); });
  const incFirst = r;
  names.forEach(function (n) {
    line(n, function (i) { const p = plans[i]; return p ? (p.incomes || []).filter(function (x) { return (x.name || "收入") === n; }).reduce(function (s, x) { return s + (+x.amount || 0); }, 0) : ""; });
  });
  const incRow = line("收入合計", function (i) {
    if (!plans[i]) return "";
    return names.length ? "=SUM(" + col(i) + incFirst + ":" + col(i) + (r - 1) + ")" : (+plans[i].income || 0);
  }, "sub");
  r++;
  header("預算");
  const budFirst = r;
  envs.forEach(function (e) { line(e.name, function (i) { return plans[i] ? (+plans[i].alloc[e.id] || 0) : ""; }); });
  const budSpend = line("可花預算（不含儲蓄）", function (i) { return plans[i] ? "=SUM(" + col(i) + budFirst + ":" + col(i) + (budFirst + spendN - 1) + ")" : ""; }, "sub");
  r++;
  header(saves.length > 1 ? "花費（存錢的信封＝已存）" : "花費（儲蓄＝已存）");
  const spFirst = r;
  envs.forEach(function (e, k) {
    line(e.name, function (i) {
      return plans[i] ? '=SUMIFS($D$4:$D,$C$4:$C,$H' + (spFirst + k) + ',$A$4:$A,">="&DATE(' + y + "," + (i + 1) + ',1),$A$4:$A,"<"&DATE(' + y + "," + (i + 2) + ",1))" : "";
    });
  });
  const spSpend = line("花費合計（不含儲蓄）", function (i) { return plans[i] ? "=SUM(" + col(i) + spFirst + ":" + col(i) + (spFirst + spendN - 1) + ")" : ""; }, "sub");
  r++;
  header("剩餘（紅色＝超支）");
  const remFirst = r;
  envs.forEach(function (e, k) {
    line(isSave_(e) ? e.name + "（還差）" : e.name, function (i) { return plans[i] ? "=" + col(i) + (budFirst + k) + "-" + col(i) + (spFirst + k) : ""; });
  });
  const leftRow = line("本月還能花", function (i) { return plans[i] ? "=" + col(i) + budSpend + "-" + col(i) + spSpend : ""; }, "sub");

  // 每人花費：這一年出現過的記帳人各一列（SUMIFS 不分大小寫，所以 Amy 和 amy 算同一人）；都沒填名字就不顯示
  const people = [];
  list.forEach(function (t) {
    const n = t.by || "";
    if (n && !people.some(function (x) { return x.toLowerCase() === n.toLowerCase(); })) people.push(n);
  });
  const inMonth = function (i) {
    return saves.map(function (_, k) { return '$C$4:$C,"<>"&$H$' + (spFirst + spendN + k); }).join(",") + ',$A$4:$A,">="&DATE(' + y + "," + (i + 1) + ',1),$A$4:$A,"<"&DATE(' + y + "," + (i + 2) + ",1)";
  };
  if (people.length) {
    r++;
    header("每人花費（不含儲蓄）");
    const pFirst = r;
    people.forEach(function (n, k) {
      line(n, function (i) { return plans[i] ? "=SUMIFS($D$4:$D,$F$4:$F,$H" + (pFirst + k) + "," + inMonth(i) + ")" : ""; });
    });
    if (list.some(function (t) { return !t.by && !saves.some(function (e) { return e.id === t.env; }); })) {
      line("（沒填名字）", function (i) { return plans[i] ? "=SUMIFS($D$4:$D," + inMonth(i) + ")-SUM(" + col(i) + pFirst + ":" + col(i) + (pFirst + people.length - 1) + ")" : ""; });
    }
  }

  // 支付方式：這一年用過的各一列
  const isSaveTx = function (t) { return saves.some(function (e) { return e.id === t.env; }); };
  const payUsed = payList_(st).filter(function (p) { return list.some(function (t) { return t.pay === p.id && !isSaveTx(t); }); });
  if (payUsed.length) {
    r++;
    header("支付方式（不含儲蓄）");
    const yFirst = r;
    payUsed.forEach(function (p, k) {
      line(p.name, function (i) { return plans[i] ? "=SUMIFS($D$4:$D,$G$4:$G,$H" + (yFirst + k) + "," + inMonth(i) + ")" : ""; });
    });
    if (list.some(function (t) { return !t.pay && !isSaveTx(t); })) {
      line("（沒選支付）", function (i) { return plans[i] ? "=SUMIFS($D$4:$D," + inMonth(i) + ")-SUM(" + col(i) + yFirst + ":" + col(i) + (yFirst + payUsed.length - 1) + ")" : ""; });
    }
  }

  // 信用卡扣款：每個月扣款日要扣多少（含綁這張卡的行動支付；會跨月跨年，所以直接算好數字）
  const cards = payList_(st).filter(function (p) { return p.kind === "card" && p.close && p.due && st.tx.some(function (t) { return t.pay === p.id; }) || p.kind === "card" && p.close && p.due && !p.hidden; });
  if (cards.length) {
    r++;
    header("信用卡扣款（同步時更新）");
    const iso = function (yy, mm, dd) { const d = new Date(yy, mm, Math.min(dd, new Date(yy, mm + 1, 0).getDate())); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); };
    cards.forEach(function (c) {
      const ids = payList_(st).filter(function (p) { return p.id === c.id || p.link === c.id; }).map(function (p) { return p.id; });
      line(c.name, function (i) {
        const m = c.due > c.close ? i : i - 1, from = iso(+y, m - 1, c.close), to = iso(+y, m, c.close); // 上次結帳日之後，到這次結帳日
        return st.tx.reduce(function (s, t) { return ids.indexOf(t.pay) >= 0 && t.date > from && t.date <= to ? s + t.amount : s; }, 0);
      });
    });
  }

  // 寫進去：先把整塊值／公式組好一次寫入
  const lastRow = r;
  const block = [];
  for (let rr = 3; rr < lastRow; rr++) block.push(new Array(T - L + 1).fill(""));
  const kinds = {};
  grid.forEach(function (g) {
    const row = block[g[0] - 3];
    row[0] = g[1];
    if (g[4] === "head") { for (let i = 0; i < 12; i++) row[1 + i] = (i + 1) + "月"; row[13] = "全年"; }
    else { g[2].forEach(function (v, i) { row[1 + i] = money(v); }); row[13] = g[3]; }
    kinds[g[0]] = g[4];
  });
  sh.getRange(3, L, block.length, T - L + 1).setValues(block);
  sh.getRange(3, M0, block.length, 13).setNumberFormat(MONEY);
  Object.keys(kinds).forEach(function (row) {
    const rg = sh.getRange(+row, L, 1, T - L + 1);
    if (kinds[row] === "head") head_(rg);
    else if (kinds[row] === "sub") rg.setBackground(COLORS.sub).setFontWeight("bold");
  });
  sh.getRange(lastRow, L).setValue((saves.length > 1 ? "存錢的信封（" + saves.map(function (e) { return e.name; }).join("、") + "）" : "儲蓄那一列") + "：預算是目標，花費是已存，剩餘是還差多少（0 或負數＝達標）。").setFontColor(COLORS.note);

  // 超支標紅
  const red = SpreadsheetApp.newConditionalFormatRule().whenNumberLessThan(0).setBackground(COLORS.red).setFontColor(COLORS.redInk)
    .setRanges([sh.getRange(remFirst, M0, spendN, 13), sh.getRange(leftRow, M0, 1, 13)]).build();
  sh.setConditionalFormatRules([red]);

  sh.setFrozenRows(3);
  sh.hideColumns(5);
  sh.setColumnWidth(1, 95); sh.setColumnWidth(2, 170); sh.setColumnWidth(3, 90); sh.setColumnWidth(4, 80); sh.setColumnWidth(6, 80); sh.setColumnWidth(7, 90); sh.setColumnWidth(8, 160);
  void incRow;
}
