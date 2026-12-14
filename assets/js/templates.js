/* WebXcel starter templates – built through WX.Book so styles/formulas are real */
(function () {
'use strict';
const WX = window.WX, R = WX.rng;
const ACC = '#217346', DARK = '#1b5e3a', SOFT = '#e8f3ec';

function make(build) {
  const bk = new WX.Book({}); build(bk, bk.sheet);
  return JSON.parse(JSON.stringify(bk.d));
}
const put = (bk, r, c, rows) => rows.forEach((row, i) => row.forEach((v, j) => { if (v !== null && v !== '') bk.setInput(r + i, c + j, String(v)); }));
const head = (bk, g) => bk.restyle([g], { b: true, bg: ACC, color: '#ffffff', ha: 'center' });
const title = (bk, r, c, t, span) => { bk.setInput(r, c, t); bk.restyle([R(r, c, r, c + span)], { b: true, fs: 20, color: DARK }); bk.sheet.rowH[r] = 38; };
const money = (bk, g) => bk.restyle([g], { nf: 'currency', dec: 2 });
const widths = (s, w) => w.forEach((x, i) => s.colW[i] = x);
const grid = s => { s.showGrid = false; };

const T = {};

T.blank = { name: 'Blank', icon: 'sheet', desc: 'Empty workbook', build: () => null };

T.budget = { name: 'Monthly budget', icon: 'wallet', desc: 'Income, expenses and savings with a chart', build: () => make((bk, s) => {
  s.name = 'Budget'; widths(s, [190, 120, 120, 120, 120]);
  title(bk, 0, 0, 'Monthly Budget', 4);
  put(bk, 2, 0, [['Category', 'Planned', 'Actual', 'Difference', 'Status'],
    ['Salary', 4200, 4200], ['Freelance', 600, 750], ['Rent', 1100, 1100], ['Groceries', 450, 512], ['Transport', 150, 128], ['Utilities', 180, 165], ['Internet & phone', 70, 70], ['Eating out', 160, 214], ['Subscriptions', 45, 52], ['Health', 80, 40], ['Savings', 500, 500]]);
  for (let r = 4; r <= 13; r++) { bk.setInput(r, 3, '=C' + (r + 1) + '-B' + (r + 1)); bk.setInput(r, 4, '=IF(C' + (r + 1) + '<=B' + (r + 1) + ',"On track","Over")'); }
  put(bk, 14, 0, [['Total expenses', '=SUM(B6:B14)', '=SUM(C6:C14)', '=C15-B15']]);
  put(bk, 15, 0, [['Net (income − expenses)', '=B4+B5-B15', '=C4+C5-C15']]);
  head(bk, R(2, 0, 2, 4)); money(bk, R(3, 1, 15, 3)); bk.restyle([R(14, 0, 15, 4)], { b: true, bg: SOFT, color: DARK });
  s.cf.push({ id: 'b1', range: 'E4:E14', type: 'text', v1: 'Over', fmt: { bg: '#ffc7ce', color: '#9c0006' } }, { id: 'b2', range: 'E4:E14', type: 'text', v1: 'On track', fmt: { bg: '#c6efce', color: '#006100' } });
  s.charts.push({ id: 'c1', type: 'column', range: 'A6:C14', x: 640, y: 70, w: 460, h: 300, legend: true, palette: 'excel', title: 'Planned vs actual' }); s.frozen = { r: 3, c: 1 };
}) };

T.invoice = { name: 'Invoice', icon: 'receipt', desc: 'Professional invoice with totals and tax', build: () => make((bk, s) => {
  s.name = 'Invoice'; widths(s, [280, 90, 110, 120]); s.showGrid = false;
  title(bk, 0, 0, 'INVOICE', 3); put(bk, 1, 0, [['Your Company Name'], ['123 Main Street, City'], ['hello@company.com']]);
  put(bk, 1, 2, [['Invoice #', 'INV-0001'], ['Date', '=TODAY()'], ['Due', '=D3+14']]); bk.restyle([R(2, 3, 3, 3)], { nf: 'date' });
  put(bk, 5, 0, [['Bill to'], ['Client name'], ['Client address']]); bk.restyle([R(5, 0, 5, 0)], { b: true, color: ACC });
  put(bk, 9, 0, [['Description', 'Qty', 'Unit price', 'Amount'], ['Website design', 1, 1800], ['Hosting (12 months)', 12, 15], ['Maintenance retainer', 6, 120], ['', '', '']]);
  for (let r = 10; r <= 13; r++) bk.setInput(r, 3, '=IF(B' + (r + 1) + '="","",B' + (r + 1) + '*C' + (r + 1) + ')');
  put(bk, 15, 2, [['Subtotal', '=SUM(D11:D14)'], ['Tax rate', '0.08'], ['Tax', '=D16*D17'], ['TOTAL', '=D16+D18']]);
  head(bk, R(9, 0, 9, 3)); money(bk, R(10, 2, 18, 3)); bk.restyle([R(16, 3, 16, 3)], { nf: 'percent' }); bk.restyle([R(18, 2, 18, 3)], { b: true, fs: 14, bg: SOFT, color: DARK });
  bk.restyle([R(10, 0, 13, 3)], { bb: 'thin|#d9e2dc' });
}) };

T.attendance = { name: 'Attendance sheet', icon: 'check', desc: 'Checkbox register with percentage', build: () => make((bk, s) => {
  s.name = 'Attendance'; widths(s, [60, 190]); for (let c = 2; c < 12; c++) s.colW[c] = 52; s.colW[12] = 100;
  title(bk, 0, 0, 'Attendance Register', 6);
  const hd = ['Roll', 'Student']; for (let d = 1; d <= 10; d++) hd.push('D' + d); hd.push('Attendance %'); put(bk, 2, 0, [hd]);
  const names = ['Ayesha Khan', 'Bilal Ahmed', 'Chaudhry Usman', 'Dania Malik', 'Eman Fatima', 'Farhan Ali', 'Hira Noor', 'Imran Shah'];
  names.forEach((n, i) => { const r = 3 + i; put(bk, r, 0, [[i + 1, n]]); for (let c = 2; c < 12; c++) bk.setInput(r, c, (i * 7 + c * 3) % 5 === 0 ? 'FALSE' : 'TRUE'); bk.setInput(r, 12, '=COUNTIF(C' + (r + 1) + ':L' + (r + 1) + ',TRUE)/10'); });
  s.dv.push({ range: 'C4:L11', type: 'checkbox' }); head(bk, R(2, 0, 2, 12)); bk.restyle([R(3, 12, 10, 12)], { nf: 'percent', dec: 0, b: true });
  s.cf.push({ id: 'a1', range: 'M4:M11', type: 'bar', color: '#63be7b' }); s.frozen = { r: 3, c: 2 };
}) };

T.gradebook = { name: 'Gradebook', icon: 'award', desc: 'Marks, totals and automatic letter grades', build: () => make((bk, s) => {
  s.name = 'Grades'; widths(s, [190, 90, 90, 90, 90, 90, 80]);
  title(bk, 0, 0, 'Gradebook', 5);
  put(bk, 2, 0, [['Student', 'Quiz (20)', 'Mid (30)', 'Project (20)', 'Final (30)', 'Total', 'Grade'],
    ['Ayesha Khan', 18, 27, 19, 26], ['Bilal Ahmed', 14, 21, 15, 20], ['Chaudhry Usman', 11, 18, 12, 17], ['Dania Malik', 19, 28, 20, 29], ['Eman Fatima', 16, 24, 17, 22], ['Farhan Ali', 9, 14, 10, 13], ['Hira Noor', 17, 25, 18, 24]]);
  for (let r = 3; r <= 9; r++) { const n = r + 1; bk.setInput(r, 5, '=SUM(B' + n + ':E' + n + ')'); bk.setInput(r, 6, '=IF(F' + n + '>=90,"A+",IF(F' + n + '>=80,"A",IF(F' + n + '>=70,"B",IF(F' + n + '>=60,"C",IF(F' + n + '>=50,"D","F")))))'); }
  put(bk, 11, 0, [['Class average', '=AVERAGE(B4:B10)', '=AVERAGE(C4:C10)', '=AVERAGE(D4:D10)', '=AVERAGE(E4:E10)', '=AVERAGE(F4:F10)'], ['Highest', '=MAX(B4:B10)', '=MAX(C4:C10)', '=MAX(D4:D10)', '=MAX(E4:E10)', '=MAX(F4:F10)']]);
  head(bk, R(2, 0, 2, 6)); bk.restyle([R(11, 0, 12, 6)], { b: true, bg: SOFT, color: DARK }); bk.restyle([R(11, 1, 12, 5)], { nf: 'number', dec: 1 }); bk.restyle([R(3, 6, 9, 6)], { b: true, ha: 'center' });
  s.cf.push({ id: 'g1', range: 'F4:F10', type: 'scale', colors: ['#f8696b', '#ffeb84', '#63be7b'] });
  s.charts.push({ id: 'c1', type: 'column', range: 'A3:A10', x: 700, y: 70, w: 420, h: 300, palette: 'excel', legend: false, title: 'Total marks' });
  s.charts[0].range = 'F3:F10';
}) };

T.tracker = { name: 'Project tracker', icon: 'tasks', desc: 'Tasks with status, priority and progress', build: () => make((bk, s) => {
  s.name = 'Tasks'; widths(s, [34, 240, 120, 110, 110, 110, 110, 90]);
  title(bk, 0, 0, 'Project Tracker', 6);
  put(bk, 2, 0, [['', 'Task', 'Owner', 'Status', 'Priority', 'Start', 'Due', 'Days left'],
    ['', 'Kick-off meeting', 'Ali', 'Done', 'High'], ['', 'Database schema', 'Sara', 'Done', 'High'], ['', 'Formula engine', 'Ali', 'In progress', 'High'], ['', 'Chart module', 'Sara', 'In progress', 'Medium'], ['', 'Web scraper', 'Ali', 'Not started', 'Medium'], ['', 'User testing', 'Omar', 'Not started', 'Low'], ['', 'Final report', 'Sara', 'Not started', 'High']]);
  for (let r = 3; r <= 9; r++) { bk.setInput(r, 0, 'FALSE'); bk.setInput(r, 5, '=TODAY()+' + (r * 2 - 8)); bk.setInput(r, 6, '=F' + (r + 1) + '+' + (4 + r)); bk.setInput(r, 7, '=IF(D' + (r + 1) + '="Done","–",G' + (r + 1) + '-TODAY())'); }
  bk.restyle([R(3, 5, 9, 6)], { nf: 'date' }); head(bk, R(2, 0, 2, 7));
  s.dv.push({ range: 'A4:A10', type: 'checkbox' }, { range: 'D4:D10', type: 'list', list: 'Not started,In progress,Done' }, { range: 'E4:E10', type: 'list', list: 'Low,Medium,High' });
  s.cf.push({ id: 't1', range: 'D4:D10', type: 'eq', v1: 'Done', fmt: { bg: '#c6efce', color: '#006100' } }, { id: 't2', range: 'D4:D10', type: 'eq', v1: 'In progress', fmt: { bg: '#ffeb9c', color: '#9c5700' } }, { id: 't3', range: 'E4:E10', type: 'eq', v1: 'High', fmt: { bg: '#ffc7ce', color: '#9c0006' } });
  s.frozen = { r: 3, c: 0 };
}) };

T.sales = { name: 'Sales dashboard', icon: 'chart', desc: 'Regional sales, totals, sparklines and charts', build: () => make((bk, s) => {
  s.name = 'Sales'; widths(s, [150, 100, 100, 100, 100, 110, 140]);
  title(bk, 0, 0, 'Sales Dashboard 2026', 6);
  put(bk, 2, 0, [['Region', 'Q1', 'Q2', 'Q3', 'Q4', 'Total', 'Trend'], ['North', 42000, 45500, 51000, 58200], ['South', 38000, 36500, 41200, 44800], ['East', 51000, 55200, 53100, 61900], ['West', 29500, 33100, 36800, 40300], ['Central', 22000, 24800, 23900, 28700]]);
  for (let r = 3; r <= 7; r++) { bk.setInput(r, 5, '=SUM(B' + (r + 1) + ':E' + (r + 1) + ')'); bk.setInput(r, 6, '=SPARKLINE(B' + (r + 1) + ':E' + (r + 1) + ')'); }
  put(bk, 8, 0, [['Total', '=SUM(B4:B8)', '=SUM(C4:C8)', '=SUM(D4:D8)', '=SUM(E4:E8)', '=SUM(F4:F8)']]);
  head(bk, R(2, 0, 2, 6)); money(bk, R(3, 1, 8, 5)); bk.restyle([R(8, 0, 8, 6)], { b: true, bg: SOFT, color: DARK }); bk.sheet.rowH[2] = 30;
  s.cf.push({ id: 's1', range: 'F4:F8', type: 'bar', color: '#63be7b' });
  s.charts.push({ id: 'c1', type: 'column', range: 'A3:E8', x: 40, y: 260, w: 520, h: 300, palette: 'excel', legend: true, title: 'Quarterly sales by region' }, { id: 'c2', type: 'doughnut', range: 'A3:A8', x: 590, y: 260, w: 360, h: 300, palette: 'excel', legend: true, title: 'Share of annual total' });
  put(bk, 2, 8, [['Region', 'Total']]); for (let r = 3; r <= 7; r++) { bk.setInput(r, 8, '=A' + (r + 1)); bk.setInput(r, 9, '=F' + (r + 1)); } head(bk, R(2, 8, 2, 9)); money(bk, R(3, 9, 7, 9)); widths(s, [150, 100, 100, 100, 100, 110, 140, 30, 100, 110]);
  s.charts[1].range = 'I3:J8';
}) };

T.loan = { name: 'Loan calculator', icon: 'calc', desc: 'EMI, total interest and amortisation', build: () => make((bk, s) => {
  s.name = 'Loan'; widths(s, [180, 140, 110, 110, 110, 110]);
  title(bk, 0, 0, 'Loan Calculator', 4);
  put(bk, 2, 0, [['Loan amount', 250000], ['Annual rate', 0.095], ['Years', 5], ['Payments / year', 12], [''], ['Payment per period', '=-PMT(B4/B6,B5*B6,B3)'], ['Total paid', '=B8*B5*B6'], ['Total interest', '=B9-B3']]);
  money(bk, R(2, 1, 2, 1)); bk.restyle([R(3, 1, 3, 1)], { nf: 'percent', dec: 2 }); money(bk, R(7, 1, 9, 1)); bk.restyle([R(2, 1, 5, 1)], { bg: '#fff8e1', color: '#1a4fd0' }); bk.restyle([R(7, 0, 9, 1)], { b: true, bg: SOFT, color: DARK });
  put(bk, 11, 0, [['Period', 'Payment', 'Interest', 'Principal', 'Balance']]); head(bk, R(11, 0, 11, 4));
  for (let i = 1; i <= 24; i++) { const r = 11 + i, n = r + 1; bk.setInput(r, 0, i); bk.setInput(r, 1, '=$B$8'); bk.setInput(r, 2, '=' + (i === 1 ? 'B3' : 'E' + (n - 1)) + '*$B$4/$B$6'); bk.setInput(r, 3, '=B' + n + '-C' + n); bk.setInput(r, 4, '=' + (i === 1 ? 'B3' : 'E' + (n - 1)) + '-D' + n); }
  money(bk, R(12, 1, 35, 4)); s.charts.push({ id: 'c1', type: 'area', range: 'E12:E36', x: 520, y: 60, w: 460, h: 280, palette: 'excel', legend: false, title: 'Remaining balance', smooth: true });
}) };

WX.TEMPLATES = T;
})();
