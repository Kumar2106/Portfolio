import { start, sleep } from './lib.mjs';
const p = await start(process.argv[2]); const { ev, key, load, active, send } = p; const log = (...a) => console.log(...a);
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
// (a) drawer on a short viewport (phone in landscape, or desktop zoomed)
for (const [w, h] of [[667, 375], [740, 360], [375, 812], [320, 480]]) { await load({ w, h }); await ev(`document.querySelector('.mobile-menu-toggle').click()`); await sleep(500);
  log(`drawer ${w}x${h}:`, await ev(`(()=>{const nav=document.querySelector('header nav');const s=getComputedStyle(nav);const links=[...nav.querySelectorAll('a')].map(a=>{const r=a.getBoundingClientRect();return a.textContent+':'+Math.round(r.top)+'-'+Math.round(r.bottom)});return 'nav top '+Math.round(nav.getBoundingClientRect().top)+' h '+nav.clientHeight+' scrollH '+nav.scrollHeight+' overflowY '+s.overflowY+' | links '+links.join(' ')+' | offscreen: '+[...nav.querySelectorAll('a')].filter(a=>{const r=a.getBoundingClientRect();return r.top<68||r.bottom>innerHeight}).map(a=>a.textContent).join(',')})()`));
  await ev(`document.querySelector('header nav a').focus()`); await sleep(200); log('   focus About -> top', await ev(`Math.round(document.activeElement.getBoundingClientRect().top)`), 'nav scrollTop', await ev(`document.querySelector('header nav').scrollTop`), 'window scrollY', await ev('scrollY')); }
// (b) focus hidden behind the sticky header when tabbing backwards
await load({ w: 1280, h: 800 }); await ev(`window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})`); await sleep(300);
await ev(`(()=>{const f=[...document.querySelectorAll('a,button,input,textarea,select,[tabindex="0"]')].filter(e=>e.checkVisibility());f.at(-1).focus()})()`); await sleep(300);
const hh = await ev(`Math.round(document.querySelector('header').getBoundingClientRect().bottom)`); let hidden = [], n = 0;
for (let i = 0; i < 45; i++) { await key('Tab', 8); await sleep(250); n++; const r = await ev(`(()=>{const r=document.activeElement.getBoundingClientRect();return [Math.round(r.top),Math.round(r.bottom)]})()`); if (r[0] < hh && !(await ev(`!!document.activeElement.closest('header')`))) hidden.push((await active()).slice(0, 45) + ` top ${r[0]} bottom ${r[1]}`); }
log(`(b) Shift+Tab x${n} from the end, header bottom at ${hh}px, scroll-padding-top: ${await ev(`getComputedStyle(document.documentElement).scrollPaddingTop`)}; focused elements starting under the header: ${hidden.length}`); hidden.forEach(h => log('    ', h));
// (c) scrollable regions without focusable content at 375
await load({ w: 375, h: 812 }); log('(c) scrollers at 375:', await ev(`[...document.querySelectorAll('*')].filter(e=>{const s=getComputedStyle(e);return (/(auto|scroll)/.test(s.overflowX)&&e.scrollWidth>e.clientWidth+1)||(/(auto|scroll)/.test(s.overflowY)&&e.scrollHeight>e.clientHeight+1&&e!==document.documentElement&&e!==document.body)}).map(e=>e.className+' focusable-inside='+!!e.querySelector('a,button,input,select,[tabindex="0"]')+' tabindex='+e.getAttribute('tabindex')).join(' | ')`));
await p.stop();
