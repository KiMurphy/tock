// The days out: which one each date lands on (lifted straight out of scene.js and run here)
const fs = require('fs');
const src = fs.readFileSync(require('path').join(__dirname, '..', '..', 'media', 'scene.js'), 'utf8');
const block = src.slice(src.indexOf('  const DIWALI = '), src.indexOf('  const HOLI_PREVIEW'));
const holidayOn = new Function(block + '; return holidayOn;')();
const on = (s) => { const [y, m, d] = s.split('-').map(Number); const hs = holidayOn(new Date(y, m - 1, d, 12)); return hs.length ? hs.map((h) => h.key + (h.n ? h.n : '') + (h.forDay ? '(' + h.forDay + ')' : '') + (h.animal ? ':' + h.animal : '')).join('+') : '-'; };
const days = ['2026-12-09', '2027-01-25', '2027-02-05', '2027-02-08', '2027-03-09', '2027-03-25', '2027-03-29', '2027-03-30', '2027-05-14', '2027-05-17', '2027-10-27', '2027-10-29', '2027-11-05', '2027-11-30', '2027-12-24', '2027-12-27', '2028-01-25', '2026-11-30', '2027-06-01', '2027-10-22', '2027-10-31', '2033-01-03', '2033-12-23', '2036-01-01', '2035-02-08', '2034-11-10', '2032-03-22', '2032-11-27'];
console.log('days: ' + days.map((d) => d + '=' + on(d)).join(' '));
