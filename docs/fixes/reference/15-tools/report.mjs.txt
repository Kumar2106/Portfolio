// usage: node report.mjs before.json after.json
import fs from 'node:fs';
const [a, b] = [2, 3].map(i => JSON.parse(fs.readFileSync(process.argv[i], 'utf8')));
const fails = d => { const m = new Map(); for (const [st, v] of Object.entries(d)) for (const t of v.text) if (t.ratio < t.need) { const k = `${st.split('/')[0]} | ${t.fg} on ${t.bg} ${t.ratio} (need ${t.need}) | ${t.sig.split(' > ').slice(-2).join(' > ')} ${t.note}`; if (!m.has(k)) m.set(k, [t.txt, st]); } return m; };
const fa = fails(a), fb = fails(b);
console.log(`TEXT CONTRAST FAILURES  before: ${fa.size}  after: ${fb.size}`);
console.log('--- still failing after:'); for (const [k, v] of fb) console.log('  ', k, JSON.stringify(v));
console.log('--- failing before (grouped by theme and colour pair):'); const g = new Map(); for (const k of fa.keys()) { const kk = k.split(' | ').slice(0, 2).join(' | '); g.set(kk, (g.get(kk) || 0) + 1); } for (const [k, n] of g) console.log('  ', k, 'x' + n);
// computed-style diff
const props = ['color', 'bg', 'bt', 'bl', 'fill', 'stroke', 'shadow', 'bgi', 'tfc', 'outline', 'placeholder'];
for (const theme of ['dark', 'light']) { const changes = new Map(); let mism = 0, total = 0;
  for (const st of Object.keys(a).filter(s => s.startsWith(theme + '/'))) { const x = a[st].styles, y = b[st].styles; if (x.length !== y.length) { console.log('element count differs in', st, x.length, y.length); continue; }
    for (let i = 0; i < x.length; i++) { total++; if (x[i].sig.replace('.console-idle', '') !== y[i].sig.replace('.console-idle', '')) { mism++; continue; } for (const pr of props) if (x[i][pr] !== y[i][pr]) { const k = `${pr}: ${x[i][pr]} -> ${y[i][pr]}`; if (!changes.has(k)) changes.set(k, new Set()); changes.get(k).add(x[i].sig.split(' > ').slice(-1)[0]); } } }
  console.log(`\nCOMPUTED-STYLE DIFF ${theme}: ${total} element checks, ${mism} structure mismatches, ${changes.size} distinct value changes`);
  for (const [k, set] of changes) console.log('  ', k, ' @ ', [...set].slice(0, 6).join(', ') + (set.size > 6 ? ` (+${set.size - 6} more)` : '')); }
