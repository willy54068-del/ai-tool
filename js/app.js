/* 介面：資料存在瀏覽器 localStorage，不會上傳到任何地方。 */
(function () {
  'use strict';
  const C = window.Core;
  const KEY = 'ledger.v1';
  const $ = (sel, el) => (el || document).querySelector(sel);
  const app = $('#app');

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = C.money;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const ymLabel = (ym) => `${ym.slice(0, 4)} 年 ${+ym.slice(5)} 月`;
  const catColor = (c) => { const i = C.EXPENSE_CATEGORIES.indexOf(c); return `var(--cat-${i < 0 ? 8 : i})`; };

  // ---------- 資料 ----------
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || '{}');
      return { txns: d.txns || [], rules: d.rules || [], imports: d.imports || [] };
    } catch (e) { return { txns: [], rules: [], imports: [] }; }
  }
  const data = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) { toast('儲存失敗：瀏覽器儲存空間不足，請先到「設定」匯出備份。'); }
  }

  const ui = { view: 'dashboard', ym: null, filterCat: '', search: '', preview: null };
  function latestMonth() {
    let m = '';
    for (const t of data.txns) if (t.date.slice(0, 7) > m) m = t.date.slice(0, 7);
    return m || todayStr().slice(0, 7);
  }
  ui.ym = latestMonth();

  // ---------- 小工具 ----------
  let toastTimer;
  function toast(msg, actionLabel, action) {
    const el = $('#toast');
    el.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
    if (actionLabel) $('button', el).onclick = () => { el.hidden = true; action(); };
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, actionLabel ? 9000 : 3500);
  }
  const tip = $('#tooltip');
  function showTip(html, x, y) {
    tip.innerHTML = html; tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(x + 14, window.innerWidth - r.width - 8)) + 'px';
    tip.style.top = Math.max(8, Math.min(y + 14, window.innerHeight - r.height - 8)) + 'px';
  }
  const hideTip = () => { tip.hidden = true; };
  const options = (list, sel) => list.map((c) => `<option${c === sel ? ' selected' : ''}>${esc(c)}</option>`).join('');
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function monthBar() {
    return `<div class="monthbar">
      <button class="btn" data-act="month" data-d="-1" aria-label="上個月">‹</button>
      <strong>${ymLabel(ui.ym)}</strong>
      <button class="btn" data-act="month" data-d="1" aria-label="下個月">›</button>
    </div>`;
  }

  // ---------- 分析 ----------
  function niceMax(v) {
    if (v <= 0) return 1000;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    for (const k of [1, 2, 4, 5, 8, 10]) if (k * p >= v) return k * p;
    return 10 * p;
  }
  const shortMoney = (n) => (n >= 10000 ? `${+(n / 10000).toFixed(1)} 萬` : Math.round(n).toLocaleString('en-US'));

  function renderDashboard() {
    if (!data.txns.length) {
      app.innerHTML = `<div class="card"><h2>還沒有資料</h2>
        <p class="muted">到「記帳」手動記一筆，或到「匯入帳單」上傳信用卡消費明細，這裡就會出現分析。</p>
        <p style="margin-top:12px"><button class="btn primary" data-act="goto" data-view="import">匯入信用卡帳單</button>
        <button class="btn" data-act="goto" data-view="txns">手動記帳</button></p></div>`;
      return;
    }
    const cur = C.summarizeMonth(data.txns, ui.ym);
    const prev = C.summarizeMonth(data.txns, C.addMonths(ui.ym, -1));
    const [y, m] = ui.ym.split('-').map(Number);
    const isThisMonth = ui.ym === todayStr().slice(0, 7);
    const days = isThisMonth ? new Date().getDate() : new Date(y, m, 0).getDate();
    let delta = '上個月沒有資料';
    if (prev.expense > 0) {
      const d = cur.expense - prev.expense;
      delta = `${d >= 0 ? '▲ 比上月多' : '▼ 比上月少'} ${money(Math.abs(d))}（${Math.round((Math.abs(d) / prev.expense) * 100)}%）`;
    }
    const cats = C.EXPENSE_CATEGORIES.map((c) => [c, cur.byCategory[c] || 0]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const maxCat = cats.length ? cats[0][1] : 1;
    const catHtml = cats.length ? cats.map(([c, v]) => `
      <button class="catbar" data-act="cat" data-cat="${esc(c)}" title="看「${esc(c)}」的明細">
        <span>${esc(c)}</span>
        <span class="track"><span class="fill" style="display:block;width:${Math.max(0, (v / maxCat) * 100)}%;background:${catColor(c)}"></span></span>
        <span class="num">${money(v)}<small>${Math.round((v / cur.expense) * 100)}%</small></span>
      </button>`).join('') : '<div class="empty">這個月沒有支出紀錄</div>';

    const tr = C.trend(data.txns, ui.ym, 12);
    const top = niceMax(Math.max(...tr.map((x) => x.total)));
    const cols = tr.map((mo, i) => {
      const segs = C.EXPENSE_CATEGORIES.map((c) => {
        const v = Math.max(0, mo.byCategory[c] || 0);
        return v > 0 ? `<span class="seg" style="height:${(v / top) * 100}%;background:${catColor(c)}"></span>` : '';
      }).join('');
      return `<button class="col" data-act="pick" data-ym="${mo.ym}" data-i="${i}" aria-label="${ymLabel(mo.ym)} 支出 ${money(mo.total)}">${segs}</button>`;
    }).join('');
    const usedCats = C.EXPENSE_CATEGORIES.filter((c) => tr.some((mo) => (mo.byCategory[c] || 0) > 0));
    const trendTable = `<table><tr><th>月份</th>${usedCats.map((c) => `<th class="num">${esc(c)}</th>`).join('')}<th class="num">合計</th></tr>
      ${tr.map((mo) => `<tr><td>${mo.ym}</td>${usedCats.map((c) => `<td class="num">${Math.round(mo.byCategory[c] || 0).toLocaleString('en-US')}</td>`).join('')}<td class="num">${Math.round(mo.total).toLocaleString('en-US')}</td></tr>`).join('')}</table>`;

    const ins = C.insights(data.txns, ui.ym);
    const merchants = cur.merchants.slice(0, 10);

    app.innerHTML = `
      ${monthBar()}
      <div class="tiles">
        <div class="card tile"><div class="label">本月支出</div><div class="value">${money(cur.expense)}</div><div class="sub">${delta}</div></div>
        <div class="card tile"><div class="label">本月收入</div><div class="value">${money(cur.income)}</div><div class="sub">結餘 ${money(cur.income - cur.expense)}</div></div>
        <div class="card tile"><div class="label">平均每天花</div><div class="value">${money(cur.expense / days)}</div><div class="sub">${cur.count} 筆支出${isThisMonth ? '，算到今天' : ''}</div></div>
        <div class="card tile"><div class="label">信用卡消費</div><div class="value">${money(cur.bySource.card)}</div><div class="sub">手動記帳 ${money(cur.bySource.manual)}</div></div>
      </div>
      ${ins.length ? `<div class="card"><h2>這個月的重點</h2><ul class="insights">${ins.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
      <div class="grid-2">
        <div class="card"><h2>錢花在哪些分類<small>點一下看明細</small></h2><div class="catbars">${catHtml}</div></div>
        <div class="card"><h2>每月支出趨勢<small>最近 12 個月</small></h2>
          <div class="trend">
            <div class="yaxis">${[0, 1, 2, 3, 4].map((k) => `<span>${shortMoney((top * k) / 4)}</span>`).join('')}</div>
            <div class="plot" id="trendPlot">${cols}</div>
            <div class="xaxis">${tr.map((mo) => `<span class="${mo.ym === ui.ym ? 'cur' : ''}">${+mo.ym.slice(5)}月</span>`).join('')}</div>
          </div>
          <div class="legend">${usedCats.map((c) => `<span><i class="swatch" style="background:${catColor(c)}"></i>${esc(c)}</span>`).join('')}</div>
          <details><summary>用表格看數字</summary><div class="table-wrap">${trendTable}</div></details>
        </div>
      </div>
      <div class="grid-2">
        <div class="card"><h2>花最多的商家</h2>${merchants.length ? `<div class="table-wrap"><table>
          <tr><th>商家</th><th>分類</th><th class="num">次數</th><th class="num">金額</th></tr>
          ${merchants.map((x) => `<tr><td class="desc">${esc(x.name)}</td><td><i class="swatch" style="background:${catColor(x.category)}"></i>${esc(x.category)}</td><td class="num">${x.count}</td><td class="num">${money(x.total)}</td></tr>`).join('')}
        </table></div>` : '<div class="empty">沒有資料</div>'}</div>
        <div class="card"><h2>最大的幾筆</h2>${cur.biggest.length ? `<div class="table-wrap"><table>
          <tr><th>日期</th><th>說明</th><th class="num">金額</th></tr>
          ${cur.biggest.map((t) => `<tr><td>${t.date.slice(5)}</td><td class="desc">${esc(t.desc)}</td><td class="num">${money(t.amount)}</td></tr>`).join('')}
        </table></div>` : '<div class="empty">沒有資料</div>'}</div>
      </div>`;

    const plot = $('#trendPlot');
    const tipFor = (el, x, y) => {
      const mo = tr[+el.dataset.i];
      const rows = C.EXPENSE_CATEGORIES.filter((c) => (mo.byCategory[c] || 0) > 0).reverse()
        .map((c) => `<div class="row"><span><i class="swatch" style="background:${catColor(c)}"></i>${esc(c)}</span><b>${money(mo.byCategory[c])}</b></div>`).join('');
      showTip(`<div class="title">${ymLabel(mo.ym)}　${money(mo.total)}</div>${rows || '<span class="muted">沒有支出</span>'}`, x, y);
    };
    plot.addEventListener('mousemove', (e) => { const el = e.target.closest('.col'); if (el) tipFor(el, e.clientX, e.clientY); else hideTip(); });
    plot.addEventListener('mouseleave', hideTip);
    plot.addEventListener('focusin', (e) => { const el = e.target.closest('.col'); if (el) { const r = el.getBoundingClientRect(); tipFor(el, r.right, r.top); } });
    plot.addEventListener('focusout', hideTip);
  }

  // ---------- 記帳 ----------
  function renderTxns() {
    const q = ui.search.trim().toLowerCase();
    const list = data.txns
      .filter((t) => t.date.slice(0, 7) === ui.ym)
      .filter((t) => !ui.filterCat || t.category === ui.filterCat)
      .filter((t) => !q || t.desc.toLowerCase().includes(q))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const sum = list.reduce((s, t) => s + (t.type === 'income' ? 0 : t.amount), 0);
    app.innerHTML = `
      <div class="card"><h2>新增一筆</h2>
        <form id="addForm" class="form-row">
          <label>日期<input type="date" name="date" value="${todayStr()}" required></label>
          <label>類型<select name="type"><option value="expense">支出</option><option value="income">收入</option></select></label>
          <label>金額<input type="number" name="amount" min="0" step="1" inputmode="decimal" required style="width:8em"></label>
          <label class="grow">說明<input name="desc" placeholder="例如：午餐、房租" autocomplete="off"></label>
          <label>分類<select name="category"><option value="">自動判斷</option>${options(C.EXPENSE_CATEGORIES)}</select></label>
          <button class="btn primary">記下來</button>
        </form>
      </div>
      <div class="card">
        <div class="form-row" style="margin-bottom:12px">
          ${monthBar()}
          <label>分類<select id="fCat"><option value="">全部</option>${options([...C.EXPENSE_CATEGORIES, ...C.INCOME_CATEGORIES], ui.filterCat)}</select></label>
          <label class="grow">搜尋<input id="fSearch" value="${esc(ui.search)}" placeholder="輸入說明關鍵字"></label>
          <span class="muted">${list.length} 筆，支出合計 ${money(sum)}</span>
        </div>
        ${list.length ? `<div class="table-wrap"><table>
          <tr><th>日期</th><th>說明</th><th>分類</th><th class="num">金額</th><th></th></tr>
          ${list.map((t) => `<tr data-id="${t.id}">
            <td>${t.date.slice(5)}</td>
            <td class="desc">${esc(t.desc) || '<span class="muted">（未填）</span>'}${t.source === 'card' ? `<span class="tag">${esc(t.card || '信用卡')}</span>` : ''}</td>
            <td><select data-act="setcat">${options(t.type === 'income' ? C.INCOME_CATEGORIES : C.EXPENSE_CATEGORIES, t.category)}</select></td>
            <td class="num">${t.type === 'income' ? '+' : ''}${money(t.amount)}</td>
            <td><button class="btn small danger" data-act="del">刪除</button></td></tr>`).join('')}
        </table></div>` : '<div class="empty">這個月沒有符合的紀錄</div>'}
      </div>`;
    const form = $('#addForm');
    form.type.onchange = () => {
      form.category.innerHTML = form.type.value === 'income' ? options(C.INCOME_CATEGORIES) : `<option value="">自動判斷</option>${options(C.EXPENSE_CATEGORIES)}`;
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const amount = parseFloat(f.get('amount'));
      if (!(amount > 0)) return toast('請輸入大於 0 的金額');
      const type = f.get('type'), desc = String(f.get('desc')).trim();
      const category = f.get('category') || (type === 'income' ? C.INCOME_CATEGORIES[0] : C.categorize(desc, data.rules));
      data.txns.push({ id: uid(), date: f.get('date'), amount, type, category, desc, source: 'manual' });
      save();
      ui.ym = f.get('date').slice(0, 7);
      render();
      toast(`已記下 ${money(amount)}（${category}）`);
      $('#addForm').amount.focus();
    };
    $('#fCat').onchange = (e) => { ui.filterCat = e.target.value; render(); };
    $('#fSearch').oninput = (e) => {
      ui.search = e.target.value; render();
      const el = $('#fSearch'); el.focus(); el.setSelectionRange(el.value.length, el.value.length);
    };
  }

  function setCategory(id, category) {
    const t = data.txns.find((x) => x.id === id);
    if (!t) return;
    t.category = category;
    save();
    const key = C.merchantKey(t.desc);
    if (t.type !== 'income' && key && key.length >= 2) {
      toast(`已改為「${category}」`, `以後「${key}」都算${category}`, () => {
        data.rules = data.rules.filter((r) => r.keyword.toLowerCase() !== key.toLowerCase());
        data.rules.push({ keyword: key, category });
        let n = 0;
        for (const x of data.txns) {
          if (x.type !== 'income' && x.desc.toLowerCase().includes(key.toLowerCase()) && x.category !== category) { x.category = category; n++; }
        }
        save(); render();
        toast(`已記住規則${n ? `，並更新另外 ${n} 筆` : ''}`);
      });
    }
  }

  // ---------- 匯入 ----------
  function renderImport() {
    const p = ui.preview;
    const picked = p ? p.rows.filter((r) => r.on).length : 0;
    app.innerHTML = `
      <div class="card"><h2>匯入信用卡消費明細</h2>
        <p class="muted" style="margin-bottom:12px">把銀行寄來的 PDF 電子帳單，或網路銀行下載的消費明細（CSV、Excel）在這裡上傳。會自動找出日期、說明、金額欄位並分類，匯入前可以先檢查。檔案只在你的瀏覽器裡處理，不會上傳。</p>
        <div class="form-row">
          <label>卡片名稱（選填）<input id="cardName" placeholder="例如：國泰 CUBE" value="${esc((p && p.card) || '')}"></label>
          <label>帳單檔案（.pdf / .csv / .xlsx / .xls）<input type="file" id="file" accept=".pdf,.csv,.txt,.xls,.xlsx"></label>
        </div>
        <details><summary>檔案讀不出來？把明細文字貼上來</summary>
          <p class="muted" style="margin:8px 0">打開帳單，選取消費明細那幾行複製貼上。每行要以日期開頭，例如「11/05 11/07 統一超商 85」。</p>
          <textarea id="paste" placeholder="11/05 11/07 統一超商-台北門市 85"></textarea>
          <p style="margin-top:8px"><button class="btn" data-act="parsePaste">解析貼上的文字</button></p>
        </details>
      </div>
      ${p ? `<div class="card"><h2>預覽：${esc(p.name)}<small>讀到 ${p.rows.length} 筆${p.skipped ? `，略過 ${p.skipped} 行看不懂的` : ''}</small></h2>
        <p class="muted" style="margin-bottom:8px">沒打勾的不會匯入。繳款紀錄和已經匯入過的會自動取消勾選；負數金額視為退款。</p>
        <div class="table-wrap" style="max-height:420px;overflow-y:auto"><table>
          <tr><th></th><th>日期</th><th>說明</th><th>分類</th><th class="num">金額</th></tr>
          ${p.rows.map((r, i) => `<tr data-i="${i}" class="${r.on ? '' : 'off'}">
            <td><input type="checkbox" data-act="pvToggle" ${r.on ? 'checked' : ''} aria-label="匯入這筆"></td>
            <td>${r.date}</td>
            <td class="desc">${esc(r.desc)}${r.dup ? '<span class="tag">已匯入過</span>' : ''}${r.payment ? '<span class="tag">繳款</span>' : ''}</td>
            <td><select data-act="pvCat">${options(C.EXPENSE_CATEGORIES, r.category)}</select></td>
            <td class="num">${money(r.amount)}</td></tr>`).join('')}
        </table></div>
        <p style="margin-top:12px"><button class="btn primary" data-act="doImport" ${picked ? '' : 'disabled'}>匯入 ${picked} 筆</button>
        <button class="btn" data-act="cancelImport">取消</button></p></div>` : ''}
      <div class="card"><h2>匯入紀錄</h2>
        ${data.imports.length ? `<div class="table-wrap"><table><tr><th>時間</th><th>檔案</th><th>卡片</th><th class="num">筆數</th><th></th></tr>
          ${data.imports.slice().reverse().map((im) => `<tr data-id="${im.id}"><td>${esc(im.at.slice(0, 10))}</td><td class="desc">${esc(im.name)}</td><td>${esc(im.card || '')}</td><td class="num">${im.count}</td>
          <td><button class="btn small danger" data-act="undoImport">刪除這批</button></td></tr>`).join('')}</table></div>` : '<div class="empty">還沒匯入過帳單</div>'}
      </div>`;
    $('#file').onchange = (e) => { const f = e.target.files[0]; if (f) readFile(f); };
  }

  function decodeText(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder('big5').decode(buf); } // 台灣銀行的 CSV 常是 Big5
  }

  // 內嵌的中文字元對照表（vendor/pdf-cmaps.js），讓 pdf.js 不必另外下載
  class EmbeddedCMaps {
    async fetch({ name }) {
      const b64 = (window.PDF_CMAPS || {})[name];
      if (!b64) throw new Error(`缺少字元對照表 ${name}`);
      const bin = atob(b64);
      const cMapData = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) cMapData[i] = bin.charCodeAt(i);
      return { cMapData, compressionType: pdfjsLib.CMapCompressionType.BINARY };
    }
  }

  /** 讀出 PDF 全部文字（一行一行）。有密碼會跳出詢問；使用者取消時回 null。 */
  async function readPdfText(buf) {
    if (!window.pdfjsLib) throw new Error('PDF 模組沒有載入');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    const task = pdfjsLib.getDocument({
      data: new Uint8Array(buf),
      CMapReaderFactory: EmbeddedCMaps,
      cMapUrl: 'embedded/', cMapPacked: true, useWorkerFetch: false, // 位址只是佔位，實際由上面的 EmbeddedCMaps 提供
      isEvalSupported: false, // 不讓 PDF 內的字型觸發動態程式碼
      disableFontFace: true,
    });
    let cancelled = false;
    task.onPassword = (update, reason) => {
      const pw = prompt(reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD
        ? '密碼不對，請再輸入一次（銀行帳單通常是身分證字號或生日）'
        : '這份 PDF 有密碼保護，請輸入密碼（銀行帳單通常是身分證字號）。密碼只在這台電腦上使用。');
      if (pw === null) { cancelled = true; task.destroy(); } else update(pw);
    };
    let pdf;
    try { pdf = await task.promise; }
    catch (err) { if (cancelled) return null; throw err; }
    const lines = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      lines.push(...C.linesFromPdfItems(content.items));
    }
    await task.destroy();
    return lines.join('\n');
  }

  async function readFile(file) {
    const card = $('#cardName').value.trim();
    try {
      const buf = await file.arrayBuffer();
      let parsed = null;
      if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
        const text = await readPdfText(buf);
        if (text === null) return; // 使用者取消輸入密碼
        if (!text.trim()) throw new Error('這份 PDF 裡沒有文字（可能是掃描的圖片），請改用 CSV 或 Excel');
        parsed = C.parseText(text);
      } else if (/\.(xlsx|xls)$/i.test(file.name)) {
        if (!window.XLSX) throw new Error('Excel 模組沒有載入');
        const wb = XLSX.read(buf, { type: 'array', cellDates: true });
        for (const name of wb.SheetNames) {
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
          const res = C.parseTable(rows);
          if (res && (!parsed || res.rows.length > parsed.rows.length)) parsed = res;
        }
      } else {
        const text = decodeText(buf);
        parsed = C.parseTable(C.parseCSV(text));
        if (!parsed || !parsed.rows.length) {
          const alt = C.parseText(text);
          if (alt.rows.length) parsed = alt;
        }
      }
      setPreview(parsed, file.name, card);
    } catch (err) {
      console.error(err);
      toast(`讀不了這個檔案：${err.message}`);
    }
  }

  function setPreview(parsed, name, card) {
    if (!parsed || !parsed.rows.length) {
      ui.preview = null; render();
      return toast('找不到消費明細。請確認檔案裡每筆消費都有日期、說明、金額。');
    }
    const seen = new Set(data.txns.map(C.dupKey));
    ui.preview = {
      name, card, skipped: parsed.skipped,
      rows: parsed.rows.map((r) => {
        const dup = seen.has(C.dupKey(r));
        return { ...r, dup, on: !dup && !r.payment, category: C.categorize(r.desc, data.rules) };
      }),
    };
    render();
  }

  function doImport() {
    const p = ui.preview;
    const rows = p.rows.filter((r) => r.on);
    const im = { id: uid(), name: p.name, card: p.card, at: new Date().toISOString(), count: rows.length };
    for (const r of rows) {
      data.txns.push({ id: uid(), date: r.date, amount: r.amount, type: 'expense', category: r.category, desc: r.desc, source: 'card', card: p.card, importId: im.id });
    }
    data.imports.push(im);
    save();
    ui.preview = null;
    ui.ym = rows.map((r) => r.date.slice(0, 7)).sort().pop();
    ui.view = 'dashboard';
    render();
    toast(`已匯入 ${rows.length} 筆`);
  }

  // ---------- 設定 ----------
  function renderSettings() {
    app.innerHTML = `
      <div class="card"><h2>我的分類規則<small>說明裡包含關鍵字就歸到指定分類，優先於內建規則</small></h2>
        <form id="ruleForm" class="form-row" style="margin-bottom:12px">
          <label class="grow">關鍵字<input name="keyword" placeholder="例如：全聯" required></label>
          <label>分類<select name="category">${options(C.EXPENSE_CATEGORIES)}</select></label>
          <button class="btn primary">新增規則</button>
        </form>
        ${data.rules.length ? `<div class="table-wrap"><table><tr><th>關鍵字</th><th>分類</th><th></th></tr>
          ${data.rules.map((r, i) => `<tr data-i="${i}"><td>${esc(r.keyword)}</td><td><i class="swatch" style="background:${catColor(r.category)}"></i>${esc(r.category)}</td>
          <td><button class="btn small danger" data-act="delRule">刪除</button></td></tr>`).join('')}</table></div>
          <p style="margin-top:12px"><button class="btn" data-act="reapply">把規則重新套用到所有信用卡消費</button></p>` : '<div class="empty">還沒有自訂規則。在「記帳」頁改某筆的分類時，也可以順手記成規則。</div>'}
      </div>
      <div class="card"><h2>備份與還原</h2>
        <p class="muted" style="margin-bottom:12px">資料只存在這台電腦的這個瀏覽器裡（目前 ${data.txns.length} 筆）。清除瀏覽器資料會一起清掉，建議定期匯出備份。</p>
        <div class="form-row">
          <button class="btn" data-act="exportJson">匯出備份（JSON）</button>
          <button class="btn" data-act="exportCsv">匯出明細（CSV）</button>
          <label>從備份還原<input type="file" id="restore" accept=".json"></label>
          <button class="btn danger" data-act="wipe">清除所有資料</button>
        </div>
      </div>`;
    $('#ruleForm').onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const keyword = String(f.get('keyword')).trim();
      if (!keyword) return;
      data.rules = data.rules.filter((r) => r.keyword.toLowerCase() !== keyword.toLowerCase());
      data.rules.push({ keyword, category: f.get('category') });
      save(); render();
    };
    $('#restore').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const d = JSON.parse(await f.text());
        if (!Array.isArray(d.txns)) throw new Error('格式不對');
        if (data.txns.length && !confirm(`還原會取代目前的 ${data.txns.length} 筆資料，確定嗎？`)) return;
        data.txns = d.txns; data.rules = d.rules || []; data.imports = d.imports || [];
        save(); ui.ym = latestMonth(); render();
        toast(`已還原 ${data.txns.length} 筆`);
      } catch (err) { toast(`還原失敗：${err.message}`); }
    };
  }

  // ---------- 事件 ----------
  const views = { dashboard: renderDashboard, txns: renderTxns, import: renderImport, settings: renderSettings };
  function render() {
    hideTip();
    document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.view === ui.view));
    views[ui.view]();
  }
  $('#tabs').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) { ui.view = b.dataset.view; if (ui.view !== 'txns') { ui.filterCat = ''; ui.search = ''; } render(); }
  };

  app.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || el.tagName === 'SELECT' || el.type === 'checkbox') return;
    const act = el.dataset.act;
    const row = el.closest('tr');
    if (act === 'month') { ui.ym = C.addMonths(ui.ym, +el.dataset.d); render(); }
    else if (act === 'goto') { ui.view = el.dataset.view; render(); }
    else if (act === 'pick') { ui.ym = el.dataset.ym; render(); }
    else if (act === 'cat') { ui.filterCat = el.dataset.cat; ui.search = ''; ui.view = 'txns'; render(); window.scrollTo(0, 0); }
    else if (act === 'del') {
      const id = row.dataset.id, i = data.txns.findIndex((t) => t.id === id);
      if (i < 0) return;
      const [gone] = data.txns.splice(i, 1);
      save(); render();
      toast('已刪除', '復原', () => { data.txns.push(gone); save(); render(); });
    }
    else if (act === 'parsePaste') {
      const text = $('#paste').value;
      if (!text.trim()) return toast('請先貼上文字');
      setPreview(C.parseText(text), '貼上的文字', $('#cardName').value.trim());
    }
    else if (act === 'doImport') doImport();
    else if (act === 'cancelImport') { ui.preview = null; render(); }
    else if (act === 'undoImport') {
      const id = row.dataset.id;
      const n = data.txns.filter((t) => t.importId === id).length;
      if (!confirm(`要刪除這批匯入的 ${n} 筆消費嗎？`)) return;
      data.txns = data.txns.filter((t) => t.importId !== id);
      data.imports = data.imports.filter((im) => im.id !== id);
      save(); render();
    }
    else if (act === 'delRule') { data.rules.splice(+row.dataset.i, 1); save(); render(); }
    else if (act === 'reapply') {
      let n = 0;
      for (const t of data.txns) {
        if (t.source !== 'card') continue;
        const c = C.categorize(t.desc, data.rules);
        if (c !== t.category) { t.category = c; n++; }
      }
      save(); render(); toast(`已更新 ${n} 筆的分類`);
    }
    else if (act === 'exportJson') download(`記帳備份-${todayStr()}.json`, JSON.stringify(data, null, 2), 'application/json');
    else if (act === 'exportCsv') {
      const q = (s) => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
      const lines = ['日期,類型,分類,說明,金額,來源,卡片'].concat(data.txns.slice().sort((a, b) => (a.date < b.date ? -1 : 1))
        .map((t) => [t.date, t.type === 'income' ? '收入' : '支出', t.category, t.desc, t.amount, t.source === 'card' ? '信用卡' : '手動', t.card || ''].map(q).join(',')));
      download(`記帳明細-${todayStr()}.csv`, '﻿' + lines.join('\r\n'), 'text/csv');
    }
    else if (act === 'wipe') {
      if (!confirm('確定要清除所有記帳資料與規則嗎？這個動作無法復原。')) return;
      data.txns = []; data.rules = []; data.imports = [];
      save(); ui.ym = latestMonth(); render();
    }
  });

  app.addEventListener('change', (e) => {
    const el = e.target;
    const act = el.dataset && el.dataset.act;
    const row = el.closest('tr');
    if (act === 'setcat') setCategory(row.dataset.id, el.value);
    else if (act === 'pvToggle') {
      // 不整頁重畫，免得預覽表格捲動位置跳掉
      ui.preview.rows[+row.dataset.i].on = el.checked;
      row.classList.toggle('off', !el.checked);
      const n = ui.preview.rows.filter((r) => r.on).length;
      const btn = $('[data-act="doImport"]');
      btn.textContent = `匯入 ${n} 筆`; btn.disabled = !n;
    }
    else if (act === 'pvCat') { ui.preview.rows[+row.dataset.i].category = el.value; }
  });

  render();

  // 裝到手機主畫面後可離線使用（只有透過 http/https 開啟時才有）
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('離線快取沒有啟用', err));
  }
  // 請瀏覽器不要自動清掉這裡的資料
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
