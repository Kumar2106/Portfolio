import fs from 'node:fs'; import { start, sleep, cr } from './lib.mjs'; import { decode, diff } from './png.mjs';
const p = await start(process.argv[2]); const { ev, key, load, send } = p; const log = (...a) => console.log(...a);
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
const snap = async clip => decode(Buffer.from((await send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } })).data, 'base64'));
// focus an element by keyboard-like focus (focusVisible), compare pixels around it before/after; report how many changed pixels differ >=3:1 from their previous colour
async function ring(name, prep, sel, pad = 8) {
  if (prep) await ev(prep); await sleep(250); await ev(`document.activeElement.blur()`);
  await ev(`(${sel}).scrollIntoView({block:'center',behavior:'instant'})`); await sleep(250);
  const r = await ev(`(()=>{const r=(${sel}).getBoundingClientRect();return {x:Math.max(0,Math.floor(r.x+scrollX-${pad})),y:Math.max(0,Math.floor(r.y+scrollY-${pad})),width:Math.ceil(r.width+${2 * pad}),height:Math.ceil(r.height+${2 * pad})}})()`);
  const a = await snap(r); await ev(`(${sel}).focus({focusVisible:true})`); await sleep(350); const b = await snap(r); const d = diff(a, b);
  let strong = 0; for (const [x, y] of d.changed || []) if (cr(a.at(x, y), b.at(x, y)) >= 3) strong++;
  const st = await ev(`(()=>{const e=(${sel});const s=getComputedStyle(e);return s.outlineStyle+' '+s.outlineWidth+' '+s.outlineColor+' offset '+s.outlineOffset+' fv='+e.matches(':focus-visible')})()`);
  log(`  ${name}: outline ${st} | pixels changed ${d.n}, of which >=3:1 against before: ${strong}`); await ev(`document.activeElement.blur()`);
}
for (const theme of ['dark', 'light']) { await load({ theme }); await ev(`(()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{transition:none!important;animation:none!important}';document.head.appendChild(s)})()`); log('=== ' + theme);
  await ring('nav link', null, `document.querySelector('header nav a')`);
  await ring('theme button', null, `document.querySelector('.theme-toggle')`);
  await ring('hero primary button', null, `document.querySelector('.btn-primary')`);
  await ring('tech tab', null, `document.querySelector('#tech .tab-btn:not(.active)')`);
  await ring('slider', `document.querySelectorAll('#playground .tab-btn')[1].click()`, `document.querySelector('.range-slider')`);
  await ring('api select', `document.querySelectorAll('#playground .tab-btn')[2].click()`, `document.querySelector('.api-select')`);
  await ring('api Send button', null, `document.querySelector('.api-request-bar button')`);
  await ring('api response pre', null, `document.querySelector('.api-json-pre')`);
  await ring('pipeline Run button', `document.querySelectorAll('#playground .tab-btn')[3].click()`, `document.querySelector('.pipeline-console button')`);
  await ring('cert card link', null, `document.querySelector('.cert-card')`);
  await ring('hosting node (route53)', null, `document.querySelectorAll('#hosting g.arch-node')[1]`, 14);
  await ring('hosting node (acm, alt)', null, `document.querySelectorAll('#hosting g.arch-node')[3]`, 14);
  await ring('contact input', null, `document.querySelector('#name')`);
  await ring('contact input in error state', `document.querySelector('#contact form button').click()`, `document.querySelector('#email')`);
  await ring('contact Send button', null, `document.querySelector('#contact form button')`);
  if (process.argv[3] === 'svgoutline') { await ev(`(()=>{const s=document.createElement('style');s.textContent='.arch-node:focus-visible{outline:2px solid var(--color-primary)!important;outline-offset:2px}';document.head.appendChild(s)})()`); await ring('hosting node with outline forced on <g>', null, `document.querySelectorAll('#hosting g.arch-node')[1]`, 14); await p.shot(`${process.argv[4]}-${theme}.png`); }
}
await p.stop();
