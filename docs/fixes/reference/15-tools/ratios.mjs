import { hex, cr, over } from './lib.mjs';
const r = (fg, bg, a = 1) => cr(a === 1 ? hex(fg) : over(hex(fg), a, hex(bg)), hex(bg)).toFixed(2);
const L = { page: '#f8fafc', sec: '#f1f5f9', white: '#ffffff' }, D = { page: '#070a13', sec: '#0d1222' };
const tint = (c, a, bg) => '#' + over(hex(c), a, hex(bg)).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
console.log('LIGHT text-muted'); for (const c of ['#94a3b8', '#64748b', '#5b6b82', '#586579', '#566479', '#475569']) console.log(' ', c, 'page', r(c, L.page), 'sec', r(c, L.sec), 'white', r(c, L.white), 'save-box #f2f0ed', r(c, '#f2f0ed'));
console.log('DARK text-muted'); for (const c of ['#6b7280', '#848b98', '#8b93a1', '#9ca3af']) console.log(' ', c, 'page', r(c, D.page), 'sec', r(c, D.sec), 'console #05070a', r(c, '#05070a'), 'save-box #191920', r(c, '#191920'));
console.log('LIGHT primary'); for (const c of ['#0284c7', '#0375b0', '#0369a1', '#075985']) { const t1 = tint(c, 0.1, L.page), t2 = tint(c, 0.1, L.sec); console.log(' ', c, 'page', r(c, L.page), 'sec', r(c, L.sec), 'own tint/page', r(c, t1), 'own tint/sec', r(c, t2), 'white on it', r('#ffffff', c), 'on dark console #05070a', r(c, '#05070a'), 'on dark-drawer', r(c, '#070a13')); }
console.log('LIGHT secondary'); for (const c of ['#d97706', '#c2410c', '#b45309', '#92400e']) console.log(' ', c, 'page', r(c, L.page), 'sec', r(c, L.sec), 'white card', r(c, L.white), '#f2f0ed', r(c, '#f2f0ed'));
console.log('status light'); for (const [n, c] of [['err', '#ef4444'], ['err', '#dc2626'], ['err', '#b91c1c'], ['ok', '#10b981'], ['ok', '#047857']]) console.log(' ', n, c, 'page', r(c, L.page), 'on own 10% tint', r(c, tint(c, 0.1, L.page)), 'on 8% tint', r(c, tint(c, 0.08, L.page)), '| dark page', r(c, D.page), 'dark tint', r(c, tint(c, 0.1, D.page)));
console.log('badges white / dark text'); for (const c of ['#10b981', '#3b82f6', '#f59e0b', '#ef4444']) console.log(' ', c, 'white', r('#ffffff', c), '#070a13', r('#070a13', c));
console.log('badges darker fill, white text'); for (const c of ['#047857', '#1d4ed8', '#b45309', '#b91c1c']) console.log(' ', c, r('#ffffff', c));
console.log('placeholder #757575: dark input', r('#757575', '#0c0f18'), 'light', r('#757575', L.page));
console.log('flow-num white on #10b981', r('#ffffff', '#10b981'), ' #070a13 on it', r('#070a13', '#10b981'), 'f8fafc on 0369a1', r('#f8fafc', '#0369a1'));
console.log('focus ring: dark primary on page', r('#00e5ff', D.page), 'light #0369a1 on page', r('#0369a1', L.page), 'on white', r('#0369a1', '#fff'.padEnd(7, 'f')), 'on dark console', r('#0369a1', '#05070a'), 'text-header light on console', r('#0f172a', '#05070a'));
console.log('border-control: dark #6b7280 page', r('#6b7280', D.page), 'light #7c8ba1 page', r('#7c8ba1', L.page), 'sec', r('#7c8ba1', L.sec));
console.log('whatsapp #25d366 light', r('#25d366', L.page), 'hosting-card svg muted');
console.log('gradient blue light stops', r('#0284c7', L.page), r('#0369a1', L.page), ' orange', r('#d97706', L.page), r('#b45309', L.page), r('#92400e', L.page));
