// usage: node sections.mjs <distA> <distB> [theme...]  -> per-section pixel comparison at rest
import { start, sleep } from './lib.mjs'; import { decode, diff } from './png.mjs';
const [, , A, B] = process.argv; const sels = ['header', '#hero, app-hero section', '#about', '#tech', '#playground', '#experience', '#certifications', '#hosting .section-header', '#hosting .hosting-intro-card', '#hosting .arch-diagram-wrapper', '#hosting .hosting-cards-grid', '#contact', 'footer'];
async function capture(dist, theme, w, h, drawer) { const p = await start(dist); await p.load({ theme, w, h });
  await p.ev(`(()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}body::before,body::after{display:none!important}#playground{display:none!important}';document.head.appendChild(s)})()`);
  if (drawer) { await p.ev(`document.querySelector('.mobile-menu-toggle').click()`); await sleep(300); }
  const out = {}; for (const sel of drawer ? ['html'] : sels) { const r = await p.ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x+scrollX),y:Math.round(r.y+scrollY),width:Math.round(r.width),height:Math.round(${drawer ? 'innerHeight' : 'r.height'})}})()`);
    if (!r || !r.width || !r.height) { out[sel] = null; continue; } out[sel] = decode(Buffer.from((await p.send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 1 }, captureBeyondViewport: true })).data, 'base64')); }
  await p.stop(); return out; }
for (const [theme, w, h, drawer] of [['dark', 1280, 800], ['light', 1280, 800], ['dark', 375, 812], ['light', 375, 812], ['dark', 375, 812, true], ['light', 375, 812, true]]) {
  const a = await capture(A, theme, w, h, drawer), b = await capture(B, theme, w, h, drawer); console.log(`--- ${theme} ${w}px${drawer ? ' drawer open' : ''}`);
  for (const sel of Object.keys(a)) { if (!a[sel] || !b[sel]) { continue; } const d = diff(a[sel], b[sel]); console.log('  ', sel.padEnd(34), d.size ? 'SIZE ' + d.size : d.n === 0 ? 'identical' : `${d.n} px differ (max channel delta ${d.max}) box ${d.box}`); } }
