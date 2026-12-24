import { start, sleep } from './lib.mjs'; import { decode, diff } from './png.mjs'; import fs from 'node:fs';
const res = [];
for (const [name, dist] of [['a', process.argv[2]], ['b', process.argv[3]]]) { const p = await start(dist); await p.load({ theme: 'dark' });
  await p.ev(`(()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}body::before,body::after{display:none!important}';document.head.appendChild(s)})()`);
  const r = await p.ev(`(()=>{const e=document.querySelector('#experience');const r=e.getBoundingClientRect();return {x:Math.round(r.x+scrollX),y:Math.round(r.y+scrollY),width:Math.round(r.width),height:Math.round(r.height)}})()`); console.log(name, JSON.stringify(r), await p.ev('scrollY'));
  const data = Buffer.from((await p.send('Page.captureScreenshot', { format: 'png', clip: { ...r, scale: 1 }, captureBeyondViewport: true })).data, 'base64'); fs.writeFileSync(`out/dbg-${name}.png`, data); res.push(decode(data)); await p.stop(); }
const d = diff(res[0], res[1]); console.log(d.n, d.box); const rows = new Map(); for (const [x, y] of d.changed) rows.set(y, (rows.get(y) || 0) + 1); console.log([...rows.entries()].slice(0, 12), '...', [...rows.entries()].slice(-5));
