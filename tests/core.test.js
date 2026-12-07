const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../js/core.js');

const today = new Date(2026, 11, 7); // 2026-12-07
const opts = { today };

test('parseDate 支援西元、民國與沒有年份的寫法', () => {
  assert.equal(C.parseDate('2026/11/05', opts), '2026-11-05');
  assert.equal(C.parseDate('2026-1-5', opts), '2026-01-05');
  assert.equal(C.parseDate('115/11/05', opts), '2026-11-05');
  assert.equal(C.parseDate('民國115年11月5日', opts), '2026-11-05');
  assert.equal(C.parseDate('20261105', opts), '2026-11-05');
  assert.equal(C.parseDate('1151105', opts), '2026-11-05');
  assert.equal(C.parseDate(1151105, opts), '2026-11-05');
  assert.equal(C.parseDate('11/05/2026', opts), '2026-11-05');
  assert.equal(C.parseDate('11/05', opts), '2026-11-05');
  assert.equal(C.parseDate('12/28', { today: new Date(2026, 0, 10) }), '2025-12-28');
  assert.equal(C.parseDate(new Date(2026, 10, 4, 23, 59, 30), opts), '2026-11-05');
  assert.equal(C.parseDate(46331, opts), '2026-11-05'); // Excel 序號
  assert.equal(C.parseDate('2026/13/40', opts), null);
  assert.equal(C.parseDate('合計', opts), null);
});

test('parseAmount 處理逗號、貨幣符號與負數', () => {
  assert.equal(C.parseAmount('1,256'), 1256);
  assert.equal(C.parseAmount('NT$ 1,256.50'), 1256.5);
  assert.equal(C.parseAmount('-299'), -299);
  assert.equal(C.parseAmount('(299)'), -299);
  assert.equal(C.parseAmount('299-'), -299);
  assert.equal(C.parseAmount(85), 85);
  assert.ok(isNaN(C.parseAmount('USD 190.00')));
  assert.ok(isNaN(C.parseAmount('')));
});

test('parseCSV 處理引號內的逗號', () => {
  assert.deepEqual(C.parseCSV('a,"1,256",c\r\n"x ""y""",2,3\n'), [['a', '1,256', 'c'], ['x "y"', '2', '3']]);
});

test('範例帳單：找到標題列、略過雜訊、標出繳款', () => {
  const text = fs.readFileSync(path.join(__dirname, '../samples/sample-statement.csv'), 'utf8');
  const res = C.parseTable(C.parseCSV(text), opts);
  assert.deepEqual(res.columns, { headerRow: 2, date: 0, desc: 2, amount: 3 });
  assert.equal(res.rows.length, 20);
  assert.equal(res.skipped, 1); // 「本期應繳總額」那行
  assert.deepEqual(res.rows[2], { date: '2026-10-30', desc: '全聯福利中心-內湖店', amount: 1256, payment: false });
  assert.equal(res.rows.filter((r) => r.payment).length, 1);
  assert.equal(res.rows.find((r) => r.desc.includes('退款')).amount, -299);
});

test('沒有標題列時用內容猜欄位', () => {
  const res = C.parseTable([['2026/11/01', '星巴克', '165'], ['2026/11/02', '中油', '1,120']], opts);
  assert.equal(res.rows.length, 2);
  assert.equal(res.rows[1].amount, 1120);
});

test('parseText 解析貼上的 PDF 文字', () => {
  const res = C.parseText('消費日 入帳日 說明 金額\n11/05 11/07 統一超商-台北門市 85\n11/12 11/14 AGODA.COM HOTEL 6,200 US 190.00\n小計 6,285', opts);
  assert.deepEqual(res.rows.map((r) => [r.date, r.desc, r.amount]), [
    ['2026-11-05', '統一超商-台北門市', 85],
    ['2026-11-12', 'AGODA.COM HOTEL', 6200],
  ]);
  assert.equal(res.skipped, 2);
});

test('categorize：最長關鍵字優先，自訂規則最優先', () => {
  assert.equal(C.categorize('統一超商-台北門市'), '生活日用');
  assert.equal(C.categorize('UBER EATS'), '餐飲');
  assert.equal(C.categorize('UBER TRIP'), '交通');
  assert.equal(C.categorize('台北晶華酒店'), '旅遊');
  assert.equal(C.categorize('王品牛排'), '餐飲');
  assert.equal(C.categorize('NETFLIX.COM'), '娛樂訂閱');
  assert.equal(C.categorize('某某不明商店'), '其他');
  assert.equal(C.categorize('好市多-內湖店', [{ keyword: '好市多', category: '購物' }]), '購物');
});

test('summarizeMonth、trend、insights', () => {
  const txns = [
    { date: '2026-10-05', amount: 1000, type: 'expense', category: '餐飲', desc: '鼎泰豐', source: 'card' },
    { date: '2026-11-05', amount: 2000, type: 'expense', category: '餐飲', desc: '鼎泰豐-101店', source: 'card' },
    { date: '2026-11-06', amount: 500, type: 'expense', category: '交通', desc: '加油', source: 'manual' },
    { date: '2026-11-07', amount: -100, type: 'expense', category: '餐飲', desc: '鼎泰豐-退款', source: 'card' },
    { date: '2026-11-10', amount: 50000, type: 'income', category: '薪資', desc: '薪水', source: 'manual' },
  ];
  const s = C.summarizeMonth(txns, '2026-11');
  assert.equal(s.expense, 2400);
  assert.equal(s.income, 50000);
  assert.deepEqual(s.byCategory, { 餐飲: 1900, 交通: 500 });
  assert.deepEqual(s.bySource, { manual: 500, card: 1900 });
  assert.equal(s.merchants[0].name, '鼎泰豐');
  assert.equal(s.merchants[0].total, 1900);
  const tr = C.trend(txns, '2026-11', 3);
  assert.deepEqual(tr.map((m) => [m.ym, m.total]), [['2026-09', 0], ['2026-10', 1000], ['2026-11', 2400]]);
  assert.equal(C.addMonths('2026-01', -1), '2025-12');
  const ins = C.insights(txns, '2026-11');
  assert.ok(ins[0].includes('餐飲') && ins[0].includes('79%'));
  assert.ok(ins.some((x) => x.includes('多 NT$1,400')));
});

test('linesFromPdfItems 依座標把 PDF 文字片段排回一行', () => {
  const it = (str, x, y, w) => ({ str, transform: [10, 0, 0, 10, x, y], width: w, height: 10 });
  const lines = C.linesFromPdfItems([
    it('85', 440, 700, 10), it('11/07', 110, 700.6, 25), it('統一超商', 170, 700, 40), it('-台北門市', 210, 700, 45),
    it('11/05', 50, 700, 25), it(' ', 300, 700, 3), it('消費日', 50, 720, 30), it('金額', 430, 720, 20),
    it('11/06', 50, 682, 25), it('11/08', 110, 682, 25), it('鼎泰豐', 170, 682, 30), it('2,340', 425, 682, 25),
  ]);
  assert.deepEqual(lines, ['消費日 金額', '11/05 11/07 統一超商-台北門市 85', '11/06 11/08 鼎泰豐 2,340']);
  const res = C.parseText(lines.join('\n'), opts);
  assert.deepEqual(res.rows.map((r) => [r.date, r.desc, r.amount]), [['2026-11-05', '統一超商-台北門市', 85], ['2026-11-06', '鼎泰豐', 2340]]);
});

test('parseText 容許行首有短雜訊', () => {
  const res = C.parseText('1234 11/05 11/07 全家便利商店 65', opts);
  assert.deepEqual(res.rows.map((r) => [r.date, r.desc, r.amount]), [['2026-11-05', '全家便利商店', 65]]);
});
