// usage: node scan.mjs <dist> <outfile.json>   -> visits states in both themes, records computed colours and text contrast
import fs from 'node:fs'; import { start, sleep } from './lib.mjs';
const p = await start(process.argv[2]); const { ev, key, load, send } = p; const inpage = fs.readFileSync(new URL('./inpage.js', import.meta.url), 'utf8');
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
const noTransitions = () => ev(`(()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{transition:none!important;animation:none!important}';document.head.appendChild(s)})()`);
const out = {}; const grab = async name => { await sleep(150); out[name] = JSON.parse(await ev(inpage)); };
const hover = async sel => { const { root } = await send('DOM.getDocument', {}); const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: sel }); await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] }); return nodeId; };
const unhover = async nodeId => send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
for (const theme of ['dark', 'light']) {
  await load({ theme }); await noTransitions(); await grab(`${theme}/rest`);
  for (let i = 1; i < 5; i++) { await ev(`document.querySelectorAll('#tech .tab-btn')[${i}].click()`); await grab(`${theme}/tech${i}`); }
  for (let i = 1; i < 4; i++) { await ev(`document.querySelectorAll('#playground .tab-btn')[${i}].click()`); await grab(`${theme}/pg${i}`); }
  await ev(`document.querySelector('.pipeline-console button').click()`); await sleep(2500); await grab(`${theme}/pipeline-running`); await sleep(4800); await grab(`${theme}/pipeline-done`);
  await ev(`document.querySelectorAll('#playground .tab-btn')[2].click()`); await ev(`document.querySelector('.api-request-bar button').click()`); await sleep(900); await grab(`${theme}/api-done`);
  for (const [n, sel] of [['tab', '#tech .tab-btn:not(.active)'], ['techitem', '.tech-item'], ['navlink', 'header nav a'], ['btn', '.btn-primary'], ['cert', '.cert-card'], ['hostnode', '#hosting g.arch-node:nth-of-type(2)'], ['hostnode-alt', '#hosting g.arch-node.alt'], ['hostcard', '.hosting-card'], ['timeline', '.timeline-item']]) {
    const exists = await ev(`!!document.querySelector(${JSON.stringify(sel)})`); if (!exists) { console.log('no', sel); continue; } const id = await hover(sel); await grab(`${theme}/hover-${n}`); await unhover(id); }
  await ev(`document.querySelectorAll('#hosting g.arch-node')[1].focus()`); await grab(`${theme}/focus-hostnode`); await ev(`document.activeElement.blur()`);
  await ev(`document.querySelector('#contact form button').click()`); await grab(`${theme}/contact-errors`);
  await ev(`(()=>{const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};set('name','A');set('email','a@b.co');set('message','hi')})()`);
  await ev(`document.querySelector('#contact form button').click()`); await sleep(1300); await grab(`${theme}/contact-success`);
  await load({ theme, w: 375, h: 812 }); await noTransitions(); await grab(`${theme}/m-rest`); await ev(`document.querySelector('.mobile-menu-toggle').click()`); await grab(`${theme}/m-drawer`);
}
fs.writeFileSync(process.argv[3], JSON.stringify(out)); await p.stop();
