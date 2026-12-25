import { start, sleep } from './lib.mjs';
for (const dist of process.argv.slice(2)) { const p = await start(dist); for (const theme of ['dark', 'light']) { await p.load({ theme });
  const { root } = await p.send('DOM.getDocument', {}); const out = [];
  for (const sel of ['#playground g.arch-node:nth-of-type(1)', '#playground g.arch-node:nth-of-type(6)', '#hosting g.arch-node:nth-of-type(1)', '#hosting g.arch-node:nth-of-type(2)']) { const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel }); await p.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] }); await sleep(450);
    out.push(await p.ev(`(()=>{const g=document.querySelector(${JSON.stringify(sel)});return [...g.querySelectorAll('circle,rect')].map(e=>{const s=getComputedStyle(e);return e.tagName+(e.classList.contains('node-bg')?'.bg':'')+' '+s.fill+'/'+s.stroke}).join('; ')})()`)); await p.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] }); }
  console.log(dist.split('/').slice(-1)[0] === 'browser' ? 'base' : dist, theme); out.forEach(o => console.log('   ', o)); } await p.stop(); }
