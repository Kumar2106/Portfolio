(() => {
  const parse = c => { let m = c.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(/[,\s\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]]; }
    m = c.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/); if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] === undefined ? 1 : +m[4]]; return null; };
  const over = (f, b) => { const a = f[3]; return [0, 1, 2].map(i => f[i] * a + b[i] * (1 - a)).concat(1); };
  const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const lum = c => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const hex = c => '#' + c.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const sig = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.getAttribute('class') ? '.' + e.getAttribute('class').trim().split(/\s+/).filter(c => !c.startsWith('ng-')).join('.') : '');
  const path = e => { const out = []; for (let n = e; n && n !== document.documentElement && out.length < 3; n = n.parentElement) out.unshift(sig(n)); return out.join(' > '); };
  const bgOf = el => { const layers = []; for (let n = el; n; n = n.parentElement) { const s = getComputedStyle(n); const c = parse(s.backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] === 1) break; } }
    let base = parse(getComputedStyle(document.body).backgroundColor) || [255, 255, 255, 1]; if (!layers.length || layers.at(-1)[3] !== 1) layers.push(base); let acc = layers.pop(); while (layers.length) acc = over(layers.pop(), acc); return acc; };
  const all = [...document.querySelectorAll('body *')].filter(e => !['SCRIPT', 'STYLE'].includes(e.tagName));
  const styles = all.map(e => { const s = getComputedStyle(e); const o = { sig: path(e), color: s.color, bg: s.backgroundColor, bt: s.borderTopColor + '/' + s.borderTopWidth, bl: s.borderLeftColor + '/' + s.borderLeftWidth, fill: s.fill, stroke: s.stroke, shadow: s.boxShadow, bgi: s.backgroundImage, tfc: s.webkitTextFillColor, outline: s.outlineStyle };
    if (e.matches('input,textarea')) o.placeholder = getComputedStyle(e, '::placeholder').color; return o; });
  const text = [];
  for (const e of all) {
    const own = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ');
    const isInput = e.matches('input:not([type=range]),textarea,select'); if (!own && !isInput) continue;
    if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue; if (e.closest('.hp-field')) continue;
    const s = getComputedStyle(e); const svgText = e instanceof SVGElement;
    let fg = parse(svgText ? s.fill : s.color); if (!fg) continue; let bg, note = '';
    if (svgText) { const g = e.closest('g.arch-node'); let rect = null; const prev = e.previousElementSibling; if (prev && prev.tagName === 'rect' && !prev.classList.contains('node-bg')) rect = prev; else if (g) rect = g.querySelector('.node-bg, circle, rect');
      const host = bgOf(e.closest('svg').parentElement); bg = host; if (rect) { const f = parse(getComputedStyle(rect).fill); if (f) bg = over(f, host); note = 'on ' + rect.tagName + (rect.classList.contains('node-bg') ? '.node-bg' : ''); } }
    else bg = bgOf(e);
    if (s.webkitTextFillColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage.includes('gradient')) { const stops = [...s.backgroundImage.matchAll(/rgba?\([^)]+\)/g)].map(m => parse(m[0])); const pb = bgOf(e.parentElement); const worst = stops.map(c => cr(over(c, pb), pb)).sort((a, b) => a - b)[0];
      const px = parseFloat(s.fontSize); text.push({ sig: path(e), txt: own.slice(0, 30), fg: 'gradient', bg: hex(pb), ratio: +worst.toFixed(2), need: 3, px, note: 'gradient worst stop' }); continue; }
    fg = over(fg, bg); const px = parseFloat(s.fontSize) * (svgText ? e.getBoundingClientRect().height / (e.getBBox().height || 1) : 1); const bold = +s.fontWeight >= 700; const need = (px >= 24 || (px >= 18.66 && bold)) ? 3 : 4.5;
    text.push({ sig: path(e), txt: (own || e.value || '').slice(0, 30), fg: hex(fg), bg: hex(bg), ratio: +cr(fg, bg).toFixed(2), need, px: +px.toFixed(1), note });
    if (e.matches('input,textarea') && e.placeholder) { const pf = over(parse(getComputedStyle(e, '::placeholder').color), bg); text.push({ sig: path(e) + '::placeholder', txt: e.placeholder.slice(0, 30), fg: hex(pf), bg: hex(bg), ratio: +cr(pf, bg).toFixed(2), need: 4.5, px, note: '' }); }
  }
  return JSON.stringify({ styles, text });
})()
