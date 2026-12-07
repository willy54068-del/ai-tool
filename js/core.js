/*
 * 核心邏輯：分類、帳單解析、統計。
 * 不碰 DOM，瀏覽器與 Node（測試）都能載入。
 */
(function (root) {
  'use strict';

  // 支出分類：順序固定，圖表顏色跟著分類走（見 css 的 --cat-N）。
  const EXPENSE_CATEGORIES = ['餐飲', '購物', '交通', '生活日用', '娛樂訂閱', '居家帳單', '醫療保險', '旅遊', '其他'];
  const INCOME_CATEGORIES = ['薪資', '獎金', '投資', '其他收入'];
  const OTHER = '其他';

  // 內建關鍵字規則。比對時取「最長的命中關鍵字」，所以「飯店」會贏過「飯」。
  const DEFAULT_RULES = {
    餐飲: ['麥當勞', '肯德基', '摩斯', '星巴克', 'starbucks', '路易莎', 'louisa', 'cama', '85度', '餐', '食', '咖啡', '茶',
      '鍋', '燒肉', '壽司', '拉麵', '便當', '小吃', '麵', '飯', 'uber eats', 'ubereats', 'foodpanda', '50嵐', '清心',
      '可不可', '迷客夏', '鼎泰豐', '王品', '瓦城', '爭鮮', '藏壽司', '八方雲集', '早餐', '麥味登', '漢堡', '必勝客',
      '達美樂', 'pizza', 'bistro', 'cafe', 'coffee', 'restaurant', '酒', '牛排', '火鍋', '烘焙', '麵包', '甜點', '飲料',
      '居酒屋', '燒烤', '丼', '滷味', '雞排', '豆漿', '三商巧福', '吉野家', 'sukiya', '築間', '石二鍋'],
    購物: ['蝦皮', 'shopee', 'momo', '富邦媒', 'pchome', '網路家庭', 'yahoo', '博客來', 'amazon', '淘寶', 'taobao',
      'uniqlo', 'zara', 'h&m', 'gu ', '百貨', '新光三越', 'sogo', '遠百', '微風', '誠品', 'ikea', '宜得利', 'nitori',
      '無印', 'muji', '燦坤', '全國電子', 'apple store', '三井', 'outlet', '大創', 'daiso', '光南', '迪卡儂', 'decathlon',
      'nike', 'adidas', 'coupang', '酷澎', '購物', '服飾', '3c', '巨城', '夢時代', '環球購物', '大遠百', '京站', '統一時代'],
    交通: ['高鐵', '台鐵', '臺鐵', '捷運', '悠遊卡', '一卡通', 'uber', '計程車', '台灣大車隊', '55688', 'line taxi', 'yoxi',
      '中油', '台塑石油', '台亞', '全國加油', '加油', '停車', '遠通', 'etag', 'gogoro', 'wemo', 'irent', '客運', '和運',
      '公車', 'ubike', 'youbike', '車麻吉', '監理', '洗車', '汽車', '機車', '輪胎', '格上', '嘟嘟房', '台灣聯通'],
    生活日用: ['7-eleven', '7-11', '統一超商', '全家', 'familymart', '萊爾富', 'ok超商', 'okmart', '全聯', 'pxmart',
      'px mart', '家樂福', 'carrefour', '大潤發', '好市多', 'costco', '愛買', '美廉社', '屈臣氏', 'watsons', '康是美',
      'cosmed', '寶雅', 'poya', '小北百貨', '超市', '超商', '藥妝', '楓康', '里仁', '棉花田', '洗衣', '理髮', '美髮', '髮廊'],
    娛樂訂閱: ['netflix', 'spotify', 'youtube', 'disney', 'apple.com/bill', 'itunes', 'google play', 'google', 'steam',
      'playstation', 'nintendo', '任天堂', 'kkbox', '威秀', '秀泰', '影城', '電影', 'ktv', '錢櫃', '好樂迪', '健身',
      'world gym', 'chatgpt', 'openai', 'claude', 'anthropic', 'icloud', '遊戲', 'kktix', '拓元', 'tixcraft', '書店',
      'microsoft', 'adobe', 'patreon', 'twitch', '訂閱', '樂園', '展覽'],
    居家帳單: ['台電', '電費', '台灣電力', '自來水', '水費', '瓦斯', '天然氣', '中華電信', '台灣大哥大', '遠傳', '電信',
      '第四台', '凱擘', '管理費', '房租', '租金', '網路費', '電話費', '特力屋', '修繕', '稅', '學費'],
    醫療保險: ['醫院', '診所', '藥局', '牙醫', '健保', '保險', '人壽', '產險', '南山', '大樹', '丁丁', '杏一', '醫', '藥',
      '眼科', '中醫', '復健', '健檢', '眼鏡'],
    旅遊: ['飯店', '酒店', '旅館', '民宿', 'hotel', 'agoda', 'booking.com', 'airbnb', 'klook', 'kkday', 'trip.com',
      'expedia', '航空', '華航', '長榮', '星宇', '虎航', '樂桃', 'airlines', 'airways', '旅行社', '雄獅', '可樂旅遊',
      '易遊網', 'eztravel', '免稅', '旅遊', '機場', '商旅', 'inn', 'resort', '溫泉'],
  };

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

  function validYMD(y, m, d) {
    if (!(y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }

  // 民國年（3 位數）轉西元；2 位數視為 20xx。
  function fixYear(y) {
    if (y >= 1000) return y;
    if (y >= 100) return y + 1911;
    return y + 2000;
  }

  /**
   * 把各種日期寫法轉成 'YYYY-MM-DD'，失敗回 null。
   * 支援：2026/11/05、2026-11-05、115/11/05（民國）、20261105、1151105、
   * 11/05（沒年份，用 opts.today 推算）、11/05/2026、Date 物件、Excel 序號。
   */
  function parseDate(v, opts) {
    const today = (opts && opts.today) || new Date();
    if (v == null || v === '') return null;
    if (v instanceof Date) {
      if (isNaN(v)) return null;
      // SheetJS 轉出的日期可能差幾秒落在前一天深夜，加 12 小時再取日期。
      const s = new Date(v.getTime() + 12 * 3600 * 1000);
      return ymd(s.getFullYear(), s.getMonth() + 1, s.getDate());
    }
    if (typeof v === 'number') {
      if (!Number.isInteger(v)) v = Math.floor(v);
      if (v >= 19900101 && v <= 21001231) return parseDate(String(v), opts);
      if (v >= 1000101 && v <= 1991231) return parseDate(String(v), opts);
      if (v >= 32000 && v <= 73000) { // Excel 日期序號（約 1987–2099）
        const dt = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
        return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
      }
      return null;
    }
    const s = String(v).trim();
    let m;
    if ((m = s.match(/^(\d{8})(?!\d)/))) {
      const y = +m[1].slice(0, 4), mo = +m[1].slice(4, 6), d = +m[1].slice(6, 8);
      return validYMD(y, mo, d) ? ymd(y, mo, d) : null;
    }
    if ((m = s.match(/^(\d{7})(?!\d)/))) {
      const y = +m[1].slice(0, 3) + 1911, mo = +m[1].slice(3, 5), d = +m[1].slice(5, 7);
      return validYMD(y, mo, d) ? ymd(y, mo, d) : null;
    }
    if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?!\d)/))) { // 月/日/西元年
      const y = +m[3], mo = +m[1], d = +m[2];
      return validYMD(y, mo, d) ? ymd(y, mo, d) : null;
    }
    if ((m = s.match(/^(?:民國)?\s*(\d{2,4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})(?!\d)/))) {
      const y = fixYear(+m[1]), mo = +m[2], d = +m[3];
      return validYMD(y, mo, d) ? ymd(y, mo, d) : null;
    }
    if ((m = s.match(/^(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})日?$/))) {
      const mo = +m[1], d = +m[2];
      let y = today.getFullYear();
      if (!validYMD(y, mo, d)) return null;
      // 帳單上的日期不會在未來：超過今天一週以上就當作去年。
      const limit = new Date(today.getTime() + 7 * 86400000);
      if (new Date(y, mo - 1, d) > limit) y -= 1;
      return validYMD(y, mo, d) ? ymd(y, mo, d) : null;
    }
    return null;
  }

  /** 金額字串轉數字：去掉 NT$、逗號；括號、結尾負號或 CR 視為負數。失敗回 NaN。 */
  function parseAmount(v) {
    if (typeof v === 'number') return v;
    if (v == null) return NaN;
    let s = String(v).trim();
    if (!s) return NaN;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (/(-|CR)$/i.test(s)) { neg = true; s = s.replace(/(-|CR)$/i, ''); }
    s = s.replace(/NT\$|TWD|NTD|[$＄,，\s元]/gi, '');
    if (s.startsWith('-') || s.startsWith('－')) { neg = !neg; s = s.slice(1); }
    if (s.startsWith('+')) s = s.slice(1);
    if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    const n = parseFloat(s);
    return neg ? -n : n;
  }

  /** 簡單的 CSV 解析（支援引號、自動判斷逗號／Tab／分號）。回傳二維陣列。 */
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const head = text.slice(0, 5000);
    const count = (ch) => head.split(ch).length - 1;
    let delim = ',';
    if (count('\t') > count(',') && count('\t') >= count(';')) delim = '\t';
    else if (count(';') > count(',')) delim = ';';
    const rows = [];
    let row = [], cell = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false;
        } else cell += c;
      } else if (c === '"' && cell.trim() === '') { inQ = true; cell = ''; }
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        rows.push(row); row = [];
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  const DATE_KEYS = ['消費日', '交易日', '刷卡日', '日期', 'transactiondate', 'date', '入帳日'];
  const DESC_KEYS = ['消費明細', '交易說明', '帳單說明', '消費說明', '說明', '摘要', '商店', '特店', '店名', '明細',
    '項目', '內容', 'description', 'merchant', 'details'];
  const AMOUNT_KEYS = ['新臺幣金額', '新台幣金額', '臺幣金額', '台幣金額', '入帳金額', '請款金額', '消費金額',
    '交易金額', '金額', 'amount'];

  const normHeader = (c) => String(c == null ? '' : c).replace(/\s+/g, '').toLowerCase();

  function pickColumn(cells, keys, isOk) {
    for (const k of keys) {
      for (let i = 0; i < cells.length; i++) {
        if (cells[i].includes(k) && (!isOk || isOk(cells[i], k))) return i;
      }
    }
    return -1;
  }

  /** 找出標題列與日期／說明／金額欄。找不到回 null。 */
  function findHeader(rows) {
    for (let r = 0; r < Math.min(rows.length, 60); r++) {
      const cells = (rows[r] || []).map(normHeader);
      if (cells.filter(Boolean).length < 3) continue;
      const date = pickColumn(cells, DATE_KEYS);
      const desc = pickColumn(cells, DESC_KEYS, (c) => !/金額|日/.test(c));
      // 外幣金額欄不要；除非關鍵字本身就寫明臺幣。
      const amount = pickColumn(cells, AMOUNT_KEYS, (c, k) => /[臺台]幣/.test(k) || !/外幣|原幣|foreign/.test(c));
      if (date >= 0 && desc >= 0 && amount >= 0 && new Set([date, desc, amount]).size === 3) {
        return { headerRow: r, date, desc, amount };
      }
    }
    return null;
  }

  /** 沒有標題列時，用內容猜欄位。 */
  function guessColumns(rows, opts) {
    const width = Math.max(0, ...rows.map((r) => r.length));
    const stat = Array.from({ length: width }, () => ({ date: 0, num: 0, text: 0 }));
    for (const r of rows.slice(0, 200)) {
      for (let i = 0; i < width; i++) {
        const v = r[i];
        if (v == null || v === '') continue;
        const isDate = parseDate(v, opts) !== null && (v instanceof Date || /[\/\-.年]/.test(String(v)) || /^\d{7,8}$/.test(String(v)));
        if (isDate) stat[i].date++;
        else if (!isNaN(parseAmount(v))) stat[i].num++;
        else stat[i].text += String(v).trim().length;
      }
    }
    const best = (key, skip) => {
      let bi = -1;
      stat.forEach((s, i) => { if (!skip.includes(i) && s[key] > 0 && (bi < 0 || s[key] > stat[bi][key])) bi = i; });
      return bi;
    };
    const date = best('date', []);
    const desc = best('text', [date]);
    const amount = best('num', [date, desc]);
    if (date < 0 || desc < 0 || amount < 0) return null;
    return { headerRow: -1, date, desc, amount };
  }

  const isPayment = (desc) => /繳款|扣繳|上期應繳|上期餘額|溢繳|感謝您|繳費金額/.test(desc);

  /**
   * 把表格（二維陣列）解析成交易。
   * 回傳 { columns, rows: [{date, desc, amount, payment}], skipped }；看不懂回 null。
   */
  function parseTable(rows, opts) {
    const columns = findHeader(rows) || guessColumns(rows, opts);
    if (!columns) return null;
    const out = [];
    let skipped = 0;
    for (let r = columns.headerRow + 1; r < rows.length; r++) {
      const row = rows[r] || [];
      if (!row.some((c) => c != null && String(c).trim() !== '')) continue;
      const date = parseDate(row[columns.date], opts);
      const amount = parseAmount(row[columns.amount]);
      const desc = String(row[columns.desc] == null ? '' : row[columns.desc]).replace(/\s+/g, ' ').trim();
      if (!date || isNaN(amount) || amount === 0 || !desc) { skipped++; continue; }
      out.push({ date, desc, amount, payment: isPayment(desc) });
    }
    return { columns, rows: out, skipped };
  }

  /**
   * 把 PDF 的文字片段（pdf.js 的 textContent.items）依座標排回一行一行的文字。
   * 同一行的片段 y 座標相近；片段之間有明顯空隙就補空白，讓欄位分得開。
   */
  function linesFromPdfItems(items) {
    const parts = [];
    for (const it of items) {
      if (!it || !it.str || !it.str.trim() || !it.transform) continue;
      const h = Math.abs(it.height || it.transform[3] || 10) || 10;
      parts.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0, h });
    }
    parts.sort((a, b) => b.y - a.y || a.x - b.x);
    const lines = [];
    for (const p of parts) {
      const line = lines[lines.length - 1];
      if (line && Math.abs(line.y - p.y) <= Math.max(2, Math.min(line.h, p.h) * 0.45)) line.parts.push(p);
      else lines.push({ y: p.y, h: p.h, parts: [p] });
    }
    return lines.map((line) => {
      line.parts.sort((a, b) => a.x - b.x);
      let text = '', end = null;
      for (const p of line.parts) {
        if (end !== null && p.x - end > p.h * 0.25 && !/\s$/.test(text) && !/^\s/.test(p.str)) text += ' ';
        text += p.str;
        end = p.x + p.w;
      }
      return text.replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
  }

  const DATE_TOKEN = '(?:\\d{2,4}[\\/.\\-]\\d{1,2}[\\/.\\-]\\d{1,2}|\\d{1,2}[\\/.\\-]\\d{1,2})';
  const LINE_START_RE = new RegExp(`\\s${DATE_TOKEN}\\s`);
  const LINE_RE = new RegExp(`^\\s*(${DATE_TOKEN})\\s+(?:${DATE_TOKEN}\\s+)?(.+)$`);

  /**
   * 解析貼上的文字（例如從 PDF 帳單複製）。每行開頭要有日期，
   * 說明後面第一個像金額的欄位當作金額。盡力而為，匯入前請在預覽確認。
   */
  function parseText(text, opts) {
    const out = [];
    let skipped = 0;
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let m = line.match(LINE_RE);
      // PDF 的行首有時會多出卡號末四碼之類的短字，往後找一點點
      if (!m) { const at = line.slice(0, 16).search(LINE_START_RE); if (at > 0) m = line.slice(at + 1).match(LINE_RE); }
      const date = m && parseDate(m[1], opts);
      if (!date) { skipped++; continue; }
      const tokens = m[2].trim().split(/\s+/);
      let ai = -1;
      for (let i = 1; i < tokens.length; i++) {
        if (/^[-(]?(NT\$|\$)?\d{1,3}(,\d{3})*(\.\d+)?\)?-?$|^-?\d+(\.\d+)?$/.test(tokens[i])) { ai = i; break; }
      }
      const amount = ai > 0 ? parseAmount(tokens[ai]) : NaN;
      const desc = ai > 0 ? tokens.slice(0, ai).join(' ') : '';
      if (isNaN(amount) || amount === 0 || !desc) { skipped++; continue; }
      out.push({ date, desc, amount, payment: isPayment(desc) });
    }
    return { columns: null, rows: out, skipped };
  }

  /** 依說明文字分類。userRules: [{keyword, category}]，優先於內建規則。 */
  function categorize(desc, userRules) {
    const text = String(desc || '').toLowerCase();
    let best = null;
    for (const r of userRules || []) {
      const k = String(r.keyword || '').toLowerCase();
      if (k && text.includes(k) && (!best || k.length > best.k.length)) best = { k, c: r.category };
    }
    if (best) return best.c;
    for (const cat of Object.keys(DEFAULT_RULES)) {
      for (const k of DEFAULT_RULES[cat]) {
        if (text.includes(k) && (!best || k.length > best.k.length)) best = { k, c: cat };
      }
    }
    return best ? best.c : OTHER;
  }

  /** 把「統一超商-台北門市」這類說明收斂成商家名，方便統計。 */
  function merchantKey(desc) {
    const s = String(desc || '').trim();
    const head = s.split(/[-－–—_\/(（#＃*＊]/)[0].replace(/\s*\d+\s*$/, '').trim();
    return head.length >= 2 ? head : s;
  }

  const monthOf = (date) => date.slice(0, 7);

  function addMonths(ym, n) {
    const [y, m] = ym.split('-').map(Number);
    const t = y * 12 + (m - 1) + n;
    return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
  }

  /** 單月統計。 */
  function summarizeMonth(txns, ym) {
    const res = { ym, expense: 0, income: 0, count: 0, byCategory: {}, bySource: { manual: 0, card: 0 }, merchants: [], biggest: [] };
    const merchants = new Map();
    const list = [];
    for (const t of txns) {
      if (monthOf(t.date) !== ym) continue;
      if (t.type === 'income') { res.income += t.amount; continue; }
      res.expense += t.amount;
      res.count++;
      res.byCategory[t.category] = (res.byCategory[t.category] || 0) + t.amount;
      res.bySource[t.source === 'card' ? 'card' : 'manual'] += t.amount;
      const key = merchantKey(t.desc) || '（未填說明）';
      const m = merchants.get(key) || { name: key, total: 0, count: 0, category: t.category };
      m.total += t.amount; m.count++;
      merchants.set(key, m);
      list.push(t);
    }
    res.merchants = [...merchants.values()].sort((a, b) => b.total - a.total);
    res.biggest = list.sort((a, b) => b.amount - a.amount).slice(0, 5);
    return res;
  }

  /** 截至 endYm 的最近 n 個月，每月各分類支出。 */
  function trend(txns, endYm, n) {
    const months = [];
    for (let i = n - 1; i >= 0; i--) months.push({ ym: addMonths(endYm, -i), total: 0, byCategory: {} });
    const idx = new Map(months.map((m, i) => [m.ym, i]));
    for (const t of txns) {
      if (t.type === 'income') continue;
      const i = idx.get(monthOf(t.date));
      if (i === undefined) continue;
      months[i].total += t.amount;
      months[i].byCategory[t.category] = (months[i].byCategory[t.category] || 0) + t.amount;
    }
    return months;
  }

  const money = (n) => `NT$${Math.round(n).toLocaleString('en-US')}`;

  /** 產生幾句白話的分析。 */
  function insights(txns, ym) {
    const cur = summarizeMonth(txns, ym);
    const prev = summarizeMonth(txns, addMonths(ym, -1));
    const out = [];
    if (cur.expense <= 0) return out;
    const cats = Object.entries(cur.byCategory).sort((a, b) => b[1] - a[1]);
    if (cats.length) {
      const [c, v] = cats[0];
      out.push(`花最多的是「${c}」，共 ${money(v)}，佔本月支出 ${Math.round((v / cur.expense) * 100)}%。`);
    }
    if (prev.expense > 0) {
      const diff = cur.expense - prev.expense;
      const pct = Math.round((Math.abs(diff) / prev.expense) * 100);
      if (Math.abs(diff) >= 1) out.push(`總支出比上個月${diff > 0 ? '多' : '少'} ${money(Math.abs(diff))}（${pct}%）。`);
      let top = null;
      for (const c of new Set([...Object.keys(cur.byCategory), ...Object.keys(prev.byCategory)])) {
        const d = (cur.byCategory[c] || 0) - (prev.byCategory[c] || 0);
        if (d > 0 && (!top || d > top.d)) top = { c, d };
      }
      if (top && top.d >= 100) out.push(`增加最多的分類是「${top.c}」，比上個月多 ${money(top.d)}。`);
    }
    const m = cur.merchants[0];
    if (m) out.push(`消費最多的商家是「${m.name}」，${m.count} 筆共 ${money(m.total)}。`);
    const small = cur.merchants.filter((x) => x.count >= 5).sort((a, b) => b.count - a.count)[0];
    if (small && small !== m) out.push(`最常去的是「${small.name}」，這個月去了 ${small.count} 次，累計 ${money(small.total)}。`);
    if (cur.income > 0) {
      const left = cur.income - cur.expense;
      out.push(left >= 0 ? `本月收入扣掉支出還剩 ${money(left)}。` : `本月支出超過收入 ${money(-left)}。`);
    }
    return out;
  }

  const dupKey = (t) => `${t.date}|${Math.round(t.amount * 100)}|${String(t.desc).replace(/\s+/g, '').toLowerCase()}`;

  const api = {
    EXPENSE_CATEGORIES, INCOME_CATEGORIES, OTHER, DEFAULT_RULES,
    parseDate, parseAmount, parseCSV, findHeader, parseTable, parseText, linesFromPdfItems, isPayment,
    categorize, merchantKey, monthOf, addMonths, summarizeMonth, trend, insights, money, dupKey,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
