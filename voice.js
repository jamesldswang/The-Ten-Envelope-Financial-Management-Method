// 信封理財 — 口語記帳解析（改自 voice-ledger 的 parser.js，瀏覽器與 Node 共用）
// 「昨天晚餐三百，加油一千二」→ [{ name, amount, date, income, raw }, ...]
(function (root) {
  'use strict';

  const DIGIT = { '零': 0, '〇': 0, '一': 1, '二': 2, '兩': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  const UNIT = { '十': 10, '百': 100, '千': 1000 };
  const NUM_CHARS = '零〇一二兩两三四五六七八九十百千萬万';
  // 量詞：數字後面接這些字，那個數字是數量、不是金額
  const MEASURE = ['公斤', '台斤', '公克', '公升', '斤', '兩', '克', '朵', '個', '个', '顆', '颗', '粒', '把', '包', '盒', '瓶', '罐', '條', '根', '支', '袋', '串', '份', '杯', '張', '件', '片', '隻', '只', '塊', '捆', '束', '盤', '碗', '打', '箱', '雙', '對', '組', '套', '本', '尾', '株', '次', '人'];
  const CURRENCY = /^(塊錢|塊|块钱|块|元|圓)/;
  const SMALL_PUNCT = { '﹐': '，', '﹑': '、', '﹒': '。', '﹔': '；', '﹕': '：', '﹖': '？', '﹗': '！' };
  // 名稱裡本來就有數字的，不能當成金額：店名、股票代號（0050）、「12月房租」的月份
  const KEEP = /[什十]一奉獻|什一|7-?ELEVEN|7[-－]11|85\s?度\s?C|3C|五十嵐|九份|(?<!\d)00\d{2,4}[A-Z]?(?![\d年])|(?<!\d)\d{1,2}月(?!\s*\d)/gi;

  // 中文數字 → 數字（一百五=150、兩萬三=23000、一百零五=105、3千5=3500）
  function cn2num(s) {
    if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
    let total = 0, section = 0, num = 0, hadNum = false, lastUnit = 0, zero = false;
    for (const t of s.match(/\d+(?:\.\d+)?|./g) || []) {
      if (/^\d/.test(t)) { num = parseFloat(t); hadNum = true; }
      else if (t in DIGIT) { if (DIGIT[t] === 0) zero = true; else { num = DIGIT[t]; hadNum = true; } }
      else if (t in UNIT) { section += (hadNum ? num : 1) * UNIT[t]; num = 0; hadNum = false; lastUnit = UNIT[t]; zero = false; }
      else { section += hadNum ? num : 0; total += (section || 1) * 10000; section = 0; num = 0; hadNum = false; lastUnit = 10000; zero = false; }
    }
    if (hadNum) {
      if (!zero && lastUnit >= 100 && num < 10) num *= lastUnit / 10; // 口語省略：一百五、兩千三
      section += num;
    }
    return total + section;
  }

  // 語音常見同音錯字（五食 → 五十、一白 → 一百）、贅字
  function normalize(s) {
    return s
      .replace(/NT\$|\$|＄/gi, '')
      .replace(/([一二兩两三四五六七八九\d])[食時石實什拾是]/g, '$1十')
      .replace(/^[食時石實拾]([一二三四五六七八九])/, '十$1')
      .replace(/([一二兩两三四五六七八九\d])[白柏伯擺](?=$|[塊块元圓\s，,。]|[一二三四五六七八九零])/g, '$1百')
      .replace(/([一二兩两三四五六七八九\d])[前錢遷](?=$|[塊块元圓\s，,。]|[一二三四五六七八九零])/g, '$1千')
      .replace(/(嗯+|呃+|欸+|那個|就是|我買了|買了|記下來|記一下|幫我記)/g, ' ')
      .replace(/(?<!\d)\s+|\s+(?!\d)/g, '') // 空白只留在兩個阿拉伯數字中間
      .trim();
  }

  function measureAt(s, pos) {
    const w = MEASURE.find(x => s.startsWith(x, pos));
    return w && s.charAt(pos + w.length) !== '子' ? w : null; // 「五十包子」的包不是量詞
  }
  function findNumbers(s) {
    const out = [];
    for (const m of s.matchAll(new RegExp('(?:\\d+(?:\\.\\d+)?|[' + NUM_CHARS + '])+', 'g'))) {
      const t = m[0], end = m.index + t.length;
      if (!/[\d一二兩两三四五六七八九十]/.test(t)) continue; // 萬巒豬腳、百貨
      // 名稱裡的單一數字字（四季豆、五花肉、三明治）
      if (t.length === 1 && t in DIGIT && /[一-鿿]/.test(s.charAt(end)) && !measureAt(s, end) && !CURRENCY.test(s.slice(end))) continue;
      out.push({ index: m.index, end, value: cn2num(t) });
    }
    return out;
  }
  const cleanName = s => s.replace(/[\s，,。、；;:：!！?？「」"'()（）\-]+/g, '').replace(/^(和|跟|與|及|再|又|還有|還|的)/, '');
  const stripCurrency = s => s.replace(CURRENCY, '');

  function hasNameText(s) {
    let rest = s;
    for (const n of findNumbers(s).reverse()) rest = rest.slice(0, n.index) + rest.slice(n.end);
    return cleanName(rest.replace(new RegExp('(' + MEASURE.join('|') + '|塊錢|元|圓)', 'g'), '')).length > 0;
  }

  // 講很快、辨識沒有斷句：「咖啡五十便當一百」→ 在金額後面切開
  function splitRun(s) {
    const nums = findNumbers(s), out = [];
    let start = 0;
    for (let i = 0; i < nums.length - 1; i++) {
      const n = nums[i], after = s.slice(n.end), cur = after.match(CURRENCY);
      if (!cur && measureAt(s, n.end)) continue;
      const end = n.end + (cur ? cur[0].length : 0);
      if (hasNameText(s.slice(start, n.index)) && cleanName(s.slice(end, nums[i + 1].index))) { out.push(s.slice(start, end)); start = end; }
    }
    out.push(s.slice(start));
    return out;
  }

  // 收入不是花費（App 的收入在「分配」填）；紅包、投資在信封理財是支出／儲蓄，要明講「收到」才算收入
  const TYPE_PREFIX = /^(收入|進帳|入帳|賺了|領了|領到|收到|支出|花了|付了)[:：]?/;
  const INCOME_WORDS = /薪水|薪資|月薪|加班費|年終|獎金|股利|股息|配息|退款|退費|退貨|退稅|兼職收入|接案收入/;

  function parseItem(s) {
    const tm = s.match(TYPE_PREFIX);
    let income = null;
    if (tm) { income = !/^(支出|花了|付了)$/.test(tm[1]); s = s.slice(tm[0].length); }
    const nums = findNumbers(s);
    let name, amount = null;
    if (!nums.length) name = cleanName(s);
    else {
      const first = nums[0], last = nums[nums.length - 1], afterLast = s.slice(last.end), m = measureAt(s, last.end);
      const onlyQty = nums.length === 1 && m && m !== '塊'; // 「蘋果三顆」沒講金額
      if (!onlyQty) amount = last.value;
      name = cleanName(s.slice(0, first.index));
      // 「三朵花椰菜一百」→ 名稱在數量和金額中間
      if (!name && nums.length > 1) name = cleanName(stripCurrency(s.slice(first.end + (measureAt(s, first.end) || '').length, last.index)));
      // 「一百塊的花椰菜」→ 名稱在最後
      if (!name) name = cleanName(onlyQty ? afterLast.slice(m.length) : stripCurrency(afterLast));
    }
    if (income === null) income = INCOME_WORDS.test(name);
    if (income && !name) name = '收入';
    return name || amount !== null ? { name, amount, income } : null;
  }

  // ---------- 日期 ----------
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const N = '(?:\\d{1,2}|[一二三四五六七八九十]{1,3})';
  const DATE = new RegExp(`(大前天|前天|昨天|昨日|昨晚|今天|今日|今早|今晚)|(?<![\\d${NUM_CHARS}])(?:(${N})\\s*月\\s*)?(${N})\\s*(?:號|号|日)(?!電池|[本線])`, 'g');
  const BACK = { 大前天: 3, 前天: 2, 昨天: 1, 昨日: 1, 昨晚: 1 };
  // 沒講月份是最近一次的那一天；算出來在未來就往前一個月／一年
  function dateOf(rel, mon, day, today) {
    const [y, m, d] = today.split('-').map(Number);
    if (rel) return ymd(new Date(y, m - 1, d - (BACK[rel] || 0)));
    const dd = cn2num(day), mm = mon ? cn2num(mon) : m;
    for (let i = 0; i < 12; i++) {
      const t = mon ? new Date(y - i, mm - 1, dd) : new Date(y, m - 1 - i, dd);
      if (t.getDate() === dd && (!mon || t.getMonth() === mm - 1) && ymd(t) <= today) return ymd(t);
    }
    return null;
  }

  // ---------- 怎麼付 ----------
  // 支付名稱 → 找它的規則。信用卡要有「刷／用」或「卡」，或單獨說（「國泰醫院掛號」不是刷國泰）；現金、行動支付講到就算
  const PAY_TAIL = '(?:刷卡|付款|支付|付的|刷的|付|刷)?', NOT_PAY = '(?!回饋|紅包|禮|股利|流|卡|手續費|費)';
  function payRules(pays) {
    const rx = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
    const rules = (pays || []).map(p => {
      const name = p.name.trim(), brand = name.match(/^(line|google|apple)\s*pay$/i);
      if (p.kind !== 'card') {
        const alias = brand ? `${brand[1]}\\s*(?:pay|配|沛)` + (/line/i.test(name) ? '|賴\\s*(?:pay|配|沛)' : /google/i.test(name) ? '|谷歌\\s*(?:pay|支付)' : '') : rx(name);
        return { id: p.id, len: name.length, re: `(?:用|刷|以)?\\s*(?:${alias})${NOT_PAY}\\s*${PAY_TAIL}` };
      }
      const core = rx(name.replace(/(信用卡|卡)$/, '') || name), card = '(?:銀行)?(?:信用卡|卡)(?!費|片|友|年費)';
      return { id: p.id, len: name.length, re: `(?:刷|用|以)\\s*${core}\\s*(?:${card})?${PAY_TAIL}|${core}\\s*${card}${PAY_TAIL}|${core}(?:銀行)?(?:刷卡|付款|支付|刷的|刷)|(?<=(?:^|[，,、。；;\\n])\\s*(?:都|全部|通通)?)${core}(?=\\s*(?:$|[，,、。；;\\n]))` };
    }).sort((a, b) => b.len - a.len);
    // 只說「刷卡」：只有一張卡就是它，有好幾張就留著再問
    const cards = (pays || []).filter(p => p.kind === 'card');
    if (rules.length) rules.push({ id: cards.length === 1 ? cards[0].id : '', re: '(?:刷|用)\\s*信用卡(?:付款|支付|付|刷)?|信用卡(?:付款|支付|付)|刷卡' });
    return rules.map(r => ({ id: r.id, re: new RegExp(r.re, 'gi') }));
  }

  // 回答裡講的卡名：「我要用國泰世華信用卡支付」→ 國泰世華；沒講是哪張是 ''
  const BANK = /國泰世華|國泰|玉山|中國信託|中信|台新|臺新|台北富邦|富邦|永豐|聯邦|星展|花旗|匯豐|滙豐|兆豐|華南|彰化銀行|彰銀|第一銀行|一銀|合作金庫|合庫|新光|遠東|凱基|元大|王道|將來銀行|樂天|渣打|上海商銀|台灣銀行|臺灣銀行|土地銀行|土銀|台中銀行|美國運通/;
  function cardName(text) {
    const s = text.replace(/[，,。！!？?\s]/g, ''), bank = s.match(BANK);
    if (!/信用卡|[^刷]卡/.test(s) && !bank) return '';
    const n = s.replace(/^(?:我|要|想|都|全部|就|是|請|這批|這次|使用|用|刷|以)+/, '').replace(/(?:來|支付|付款|付錢|付|刷卡|刷|結帳|吧|好了|喔|哦|啦|的)+$/, '').replace(/(?:銀行)?(?:信用卡|卡)$/, '').replace(/(?:銀行|的)$/, '');
    if (/悠遊|一卡通|金融|簽帳|^[沒不]|新增|[這那哪幾張]/.test(n)) return '';
    return n.length >= 2 && n.length <= 12 ? n : bank ? bank[0] : '';
  }
  // 回答「請問您的支付方式」：回傳支付 id；說「不一定」或講了好幾種是 ''（每筆再說）；聽不出來是 null；
  // 說信用卡但不知道哪張是 'card?'；講了還沒加過的卡是 { card: 名稱 }
  function payAnswer(text, pays) {
    const orig = String(text || '').trim().replace(/[。！!？?]+$/, ''), hit = new Set(), rules = payRules(pays);
    const generic = rules.pop(); // 最後一條是只說「刷卡」
    let s = orig;
    for (const r of rules) s = s.replace(r.re, () => { hit.add(r.id); return '，'; });
    // 已經知道在回答支付，名稱有出現就算（「玉山銀行」「是玉山」）；長的先認，認過的拿掉
    const flat = x => x.toLowerCase().replace(/\s+/g, ''), core = p => flat(p.name).replace(/(信用卡|卡)$/, '') || flat(p.name);
    let rest = flat(s);
    (pays || []).map(p => ({ id: p.id, n: core(p) })).sort((a, b) => b.n.length - a.n.length)
      .forEach(p => { if (rest.includes(p.n)) { hit.add(p.id); rest = rest.split(p.n).join('，'); } });
    if (hit.size > 1 || (!hit.size && /不一定|不一樣|不同|都有|分開|混|每筆|跳過|略過|等一下再/.test(s))) return '';
    if (hit.size) return [...hit][0];
    const cards = (pays || []).filter(p => p.kind === 'card'), name = cardName(orig);
    if (name) { // 說「國泰」而卡片叫「國泰世華」：只有一張對得上就是它
      const near = cards.filter(p => core(p).startsWith(flat(name)));
      return near.length === 1 ? near[0].id : near.length ? 'card?' : { card: name };
    }
    if (/信用卡/.test(orig) || (generic && orig.search(generic.re) >= 0)) return cards.length === 1 ? cards[0].id : 'card?';
    return null;
  }

  // pays：[{ id, name, kind }]，有給才認怎麼付；每筆的 pay 是 id，沒講是空的
  //   「晚餐三百刷玉山」只算那一筆；單獨說「現金」：前面還沒講的都算，前面都講過了就套用到後面
  // today：'YYYY-MM-DD'。沒講日期的 date 是 null；講了日期，後面的幾筆都跟著，直到講了別的日期
  function parse(text, today, pays) {
    // 日期和含數字的名稱先換成代號（Unicode 私用區），免得裡面的數字被當成金額
    const tokens = [];
    const token = v => String.fromCharCode(0xE000 + tokens.push(v) - 1);
    let s = String(text || '')
      .replace(/[\uE000-\uF8FF]/g, '')
      .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/[﹐﹑﹒﹔﹕﹖﹗]/g, c => SMALL_PUNCT[c]);
    for (const r of payRules(pays)) s = s.replace(r.re, () => token({ pay: r.id }));
    s = s
      .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
      .replace(DATE, (all, rel, mon, day) => { const date = dateOf(rel, mon, day, today); return date ? token({ date }) : all; })
      .replace(KEEP, all => token({ text: all }))
      .replace(/([A-Za-z])\s+(?=[A-Za-z])/g, (_, a) => a + token({ text: ' ' })); // Uber Eats 的空白要留著
    const restore = x => x.replace(/[\uE000-\uF8FF]/g, c => tokens[c.charCodeAt(0) - 0xE000].text || '');

    const payIn = x => { const c = [...x].find(c => (tokens[c.charCodeAt(0) - 0xE000] || {}).pay !== undefined); return c ? tokens[c.charCodeAt(0) - 0xE000].pay : undefined; };
    const noPay = x => x.replace(/[\uE000-\uF8FF]/g, c => tokens[c.charCodeAt(0) - 0xE000].pay !== undefined ? '' : c);
    const payOnly = x => payIn(x) !== undefined && !noPay(x).replace(/都是|都|全部|通通|是|用|的/g, '');
    // 沒有斷句的「晚餐三百刷玉山停車五十現金」：切開後跑到下一筆開頭的，還給前一筆
    const payBack = list => { for (let i = 1; i < list.length; i++) if (payIn(list[i - 1]) === undefined && payIn(list[i][0]) !== undefined) { list[i - 1] += list[i][0]; list[i] = list[i].slice(1); } return list; };

    const items = [];
    let date = null, carry = '';
    // 硬分隔：下一個、第二筆、然後、換行、句號；軟分隔：逗號（「花椰菜，三朵，一百」要合併回去）
    for (const chunk of s.split(/下一[個个筆笔項项樣样]|第\s*[一二三四五六七八九十\d]+\s*[筆笔個个項项]|然後|還有|再來|接著|另外|\n|。|\.(?!\d)/)) {
      const merged = [];
      for (const p of chunk.split(/[，,、；;]/).map(normalize).filter(Boolean)) {
        const prev = merged.length ? parseItem(merged[merged.length - 1]) : null;
        // 「豬後腿肉七十」常被聽成「豬後腿肉輕食」：沒有金額、後面又是另一筆，就當成 70（「午餐輕食」不算）
        const last = merged[merged.length - 1] || '';
        if (prev && prev.amount === null && /[\u4e00-\u9fff]{2}輕食$/.test(last) && !/(早餐|午餐|晚餐|早午餐|下午茶|宵夜|點心|吃|買|的)輕食$/.test(last) && hasNameText(p) && (parseItem(p) || {}).amount > 0) {
          merged[merged.length - 1] = last.replace(/輕食$/, '70');
          merged.push(p);
          continue;
        }
        // 「雞胸肉，雞腿排80」：兩個都是吃的用的，就是漏了前一筆的金額，不要黏成一筆（「午餐，牛肉麵」「麥當勞，漢堡」還是同一筆）
        if (prev && prev.amount === null && payIn(last) === undefined && extraEnv(prev.name) && !/麥當勞|肯德基|星巴克|小七|餐廳|自助餐|小吃|火鍋|滷味|[早午晚]餐|宵夜|[店家攤行]$/.test(prev.name)) {
          const next = splitRun(p).map(parseItem)[0];
          if (next && next.amount > 0 && extraEnv(next.name)) { merged.push(p); continue; }
        }
        if (payOnly(p) && (!prev || prev.amount !== null || payOnly(merged[merged.length - 1]))) { merged.push(p); continue; }
        if (merged.length && payOnly(merged[merged.length - 1])) { merged.push(p); continue; }
        if (merged.length && (!prev || prev.amount === null || !hasNameText(p))) merged[merged.length - 1] += p;
        else merged.push(p);
      }
      for (const raw of merged.flatMap(x => payBack(splitRun(x)))) {
        if (payOnly(raw)) {
          const unset = items.filter(x => !x.pay && !x.income);
          if (unset.length) unset.forEach(x => { x.pay = payIn(raw); }); else carry = payIn(raw);
          continue;
        }
        const body = noPay(raw).replace(/[\uE000-\uF8FF]/g, c => { const t = tokens[c.charCodeAt(0) - 0xE000]; if (!t.date) return c; date = t.date; return ''; });
        const it = parseItem(body);
        if (it) items.push({ ...it, name: restore(it.name).trim(), date, raw: restore(raw), pay: it.income ? '' : payIn(raw) || carry });
      }
    }
    return items;
  }

  // ---------- 補充的品項 → 信封（內建常見品項和記過的都對不上時才用） ----------
  const EXTRA = {
    e1: '花椰 韭菜 白菜 地瓜 萵苣 蔥 蒜 薑 辣椒 番茄 蕃茄 黃瓜 絲瓜 苦瓜 南瓜 冬瓜 茄子 青椒 甜椒 蘿蔔 馬鈴薯 洋芋 番薯 芋頭 山藥 玉米 筍 菇 木耳 豆芽 四季豆 敏豆 豌豆 毛豆 秋葵 九層塔 牛蒡 蓮藕 ' +
      '蘋果 香蕉 芭樂 橘子 柳丁 柳橙 葡萄 西瓜 木瓜 鳳梨 芒果 奇異果 草莓 藍莓 櫻桃 水梨 水蜜桃 李子 蓮霧 火龍果 荔枝 龍眼 釋迦 百香果 檸檬 柚子 文旦 哈密瓜 酪梨 柿子 楊桃 ' +
      '五花 里肌 排骨 雞 培根 火腿 香腸 熱狗 豬腳 魚 蝦 蟹 花枝 透抽 蛤蜊 蚵 干貝 海鮮 海帶 紫菜 蛋 豆腐 豆干 豆皮 豆漿 鮮奶 優格 優酪乳 起司 奶油 ' +
      '花生 麵 冬粉 米粉 燕麥 麥片 紅豆 綠豆 堅果 核桃 杏仁 腰果 芝麻 吐司 饅頭 包子 水餃 餃子 三明治 漢堡 披薩 壽司 沙拉 火鍋 醬油 味噌 胡椒 沙茶 咖哩 沙拉油 橄欖油 ' +
      '茶 果汁 汽水 可樂 啤酒 紅酒 礦泉水 拿鐵 餅乾 洋芋片 糖果 巧克力 冰淇淋 布丁 點心 自助餐 小吃 滷味 鹹酥雞 餐廳 7-11 7-ELEVEN 小七 麥當勞 肯德基 星巴克 85度C 五十嵐',
    e2: '汽油 ETC 交通',
    e6: '面紙 洗碗精 牙膏 牙刷 垃圾袋 保鮮膜 電池 燈泡 肥皂',
  };
  const EXTRA_LIST = Object.entries(EXTRA).flatMap(([id, s]) => s.split(' ').map(w => [w.toLowerCase(), id]));
  function extraEnv(name) {
    const k = String(name || '').trim().toLowerCase();
    if (/^00\d{2,4}[a-z]?/.test(k)) return 'e10'; // 0050、00878 等 ETF 代號
    let best = null;
    for (const x of EXTRA_LIST) if (k.includes(x[0]) && (!best || x[0].length > best[0].length)) best = x;
    return best ? best[1] : /菜$/.test(k) ? 'e1' : null;
  }

  const api = { parse, payAnswer, cn2num, extraEnv };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EnvelopeVoice = api;
})(this);
