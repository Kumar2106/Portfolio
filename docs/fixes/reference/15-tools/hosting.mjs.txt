import { start, sleep } from './lib.mjs';
const p = await start(process.argv[2]); const { ev, key, load, active, send } = p; const log = (...a) => console.log(...a);
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
const N = `document.querySelectorAll('#hosting g.arch-node')`;
const state = () => ev(`(()=>{const ids=[...document.querySelectorAll('#hosting .flow-path.active-path')].map(e=>e.id.replace('path-','')).join(',');const g=[...${N}].map((n,i)=>n.classList.contains('active-glow')?i:'').join('');const c=[...document.querySelectorAll('#hosting .hosting-card')].map((n,i)=>n.classList.contains('active')?i:'').join('');return 'paths['+ids+'] glow['+g+'] card['+c+']'})()`);
const axDump = async sel => { const { root } = await send('DOM.getDocument', { depth: 0 }); const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: sel }); const { node } = await send('DOM.describeNode', { nodeId });
  const r = await send('Accessibility.getFullAXTree', {}); const byId = new Map(r.nodes.map(n => [n.nodeId, n])); const rootAx = r.nodes.find(n => n.backendDOMNodeId === node.backendNodeId); const out = [];
  const walk = (n, d) => { if (!n) return; if (!n.ignored) out.push('  '.repeat(d) + `${n.role?.value} "${(n.name?.value ?? '').slice(0, 70)}"` + (n.description?.value ? ` desc="${n.description.value.slice(0, 50)}…"` : '') + ((n.properties || []).some(x => x.name === 'focusable' && x.value.value) ? ' [focusable]' : '')); (n.childIds || []).forEach(c => walk(byId.get(c), d + (n.ignored ? 0 : 1))); };
  walk(rootAx, 0); return out.join('\n'); };
for (const theme of ['dark', 'light']) {
  await load({ theme }); log('=== ' + theme);
  await ev(`document.querySelector('#hosting').scrollIntoView({block:'start',behavior:'instant'})`); await sleep(300);
  await ev(`document.querySelector('#hosting-card-s3, #hosting .hosting-card:last-child')`);
  // keyboard: focus node 0 then Tab through
  await ev(`${N}[0].focus()`); await sleep(350); log('focus client:', await state());
  for (let i = 1; i < 5; i++) { await key('Tab'); await sleep(350); log('Tab -> node', i, await state(), '|', (await active()).slice(0, 40)); }
  // icon position relative to node while focused (S3)
  log('focused s3: icon offset inside node', await ev(`(()=>{const n=${N}[4];const a=n.querySelector('.node-bg').getBoundingClientRect(),b=n.querySelector('.node-icon').getBoundingClientRect();return Math.round(b.x-a.x)+','+Math.round(b.y-a.y)+' nodeX '+Math.round(a.x)+' w '+Math.round(a.width)})()`), 'badge fill', await ev(`getComputedStyle(${N}[4].querySelectorAll(':scope > rect')[1]).fill`));
  await p.shot(`${process.argv[3]}-hosting-focus-${theme}.png`);
  await key('Tab'); await sleep(350); log('Tab out:', await state(), '|', (await active()).slice(0, 50));
  log('unfocused s3: icon offset', await ev(`(()=>{const n=${N}[4];const a=n.querySelector('.node-bg').getBoundingClientRect(),b=n.querySelector('.node-icon').getBoundingClientRect();return Math.round(b.x-a.x)+','+Math.round(b.y-a.y)+' nodeX '+Math.round(a.x)+' w '+Math.round(a.width)})()`));
  await ev(`document.querySelector('#hosting .arch-diagram-wrapper').scrollIntoView({block:'start',behavior:'instant'})`); await sleep(400);
  // mouse hover on node 1, then leave
  const c = await ev(`(()=>{const r=${N}[1].querySelector('.node-bg').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c[0], y: c[1] }); await sleep(350); log('mouse over route53:', await state(), 'badge fill', await ev(`getComputedStyle(${N}[1].querySelectorAll(':scope > rect')[1]).fill`));
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await sleep(350); log('mouse away:', await state());
  // mouse click then away -> stays (focused)
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c[0], y: c[1] }); await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c[0], y: c[1], button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c[0], y: c[1], button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await sleep(350); log('click route53 then mouse away:', await state());
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 5, y: 300, button: 'left', clickCount: 1 }); await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 5, y: 300, button: 'left', clickCount: 1 }); await sleep(350); log('click elsewhere:', await state());
  // hover a card
  const cc = await ev(`(()=>{const r=document.querySelectorAll('#hosting .hosting-card')[3].getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cc[0], y: cc[1] }); await sleep(350); log('mouse over acm card:', await state()); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); await sleep(300);
  if (theme === 'dark') {
    // touch tap
    await load({ theme, w: 390, h: 844 }); await send('Emulation.setTouchEmulationEnabled', { enabled: true }); await send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
    await ev(`document.querySelector('#hosting .arch-diagram-wrapper').scrollIntoView({block:'center',behavior:'instant'})`); await sleep(300);
    const t = await ev(`(()=>{const r=${N}[0].querySelector('.node-bg').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: t[0], y: t[1] }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(600); log('touch tap client (390px):', await state());
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 10, y: 60 }] }); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(600); log('touch tap elsewhere:', await state());
    await send('Emulation.setTouchEmulationEnabled', { enabled: false }); await send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
    await load({ theme }); log('AX hosting svg:\n' + await axDump('#hosting svg.arch-svg')); log('AX card heading:\n' + await axDump('#hosting .hosting-card'));
    log('AX playground svg:\n' + await axDump('#playground svg.arch-svg'));
    const seq = []; await ev(`document.querySelectorAll('#playground .tab-btn')[3].focus()`); for (let i = 0; i < 2; i++) { await key('Tab'); seq.push((await active()).slice(0, 40)); } log('Tab after playground tabs:', seq.join(' > '));
    await ev(`document.querySelector('#playground').scrollIntoView({block:'start',behavior:'instant'})`); await sleep(300); await p.shot(`${process.argv[3]}-playground-${theme}.png`);
  }
}
await p.stop();
