import { start, sleep } from './lib.mjs';
const p = await start(process.argv[2]); const { ev, key, load, active, send } = p; const log = (...a) => console.log(...a);
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
const st = sel => ev(`(()=>{const e=${sel};const s=getComputedStyle(e);return 'outline '+s.outlineStyle+' '+s.outlineWidth+' '+s.outlineColor+' | shadow '+s.boxShadow+' | border '+s.borderTopColor+' | fv '+e.matches(':focus-visible')})()`);
for (const theme of ['dark', 'light']) {
  await load({ theme }); log('=== ' + theme);
  await ev(`[...document.querySelectorAll('#playground .tab-btn')][1].click()`); await sleep(200);
  await ev(`[...document.querySelectorAll('#playground .tab-btn')][3].focus()`); await key('Tab');
  log('P2 slider focus:', await active(), await st('document.activeElement'));
  await ev(`[...document.querySelectorAll('#playground .tab-btn')][2].click()`); await sleep(200); await ev(`[...document.querySelectorAll('#playground .tab-btn')][3].focus()`); await key('Tab');
  log('P2 select focus:', await active(), await st('document.activeElement'));
  await key('Tab'); log('P3 before Enter', await active()); await key('Enter'); await sleep(150); log('  during', await active(), 'disabled?', await ev(`document.querySelector('.api-request-bar button').disabled`)); await sleep(900); log('  after', await active());
  await key('Tab'); log('  next Tab ->', await active());
  // hosting
  const nodes = `document.querySelectorAll('#hosting g.arch-node')`;
  await ev(`${nodes}[3].focus()`); await sleep(600);
  log('H1 focus acm: active paths', await ev(`document.querySelectorAll('#hosting .active-path').length`), 'cards', await ev(`document.querySelectorAll('#hosting .hosting-card.active').length`), ':focus matches', await ev(`${nodes}[3].matches(':focus')`));
  log('M3 icon transform focused', await ev(`getComputedStyle(${nodes}[3].querySelector('.node-icon')).transform`), 'icon rect', await ev(`JSON.stringify(${nodes}[3].querySelector('.node-icon').getBoundingClientRect().toJSON(),['x','y'])`), 'node rect', await ev(`JSON.stringify(${nodes}[3].querySelector('.node-bg').getBoundingClientRect().toJSON(),['x','y','width'])`));
  log('C7 badge fill focused', await ev(`getComputedStyle(${nodes}[3].querySelectorAll(':scope > rect')[1]).fill`), 'unfocused', await ev(`getComputedStyle(${nodes}[1].querySelectorAll(':scope > rect')[1]).fill`));
  log('H7 focused acm node-bg stroke', await ev(`getComputedStyle(${nodes}[3].querySelector('.node-bg')).stroke`), 'fill', await ev(`getComputedStyle(${nodes}[3].querySelector('.node-bg')).fill`), 'outline', await ev(`getComputedStyle(${nodes}[3]).outlineStyle`));
  await ev(`${nodes}[4].focus()`); await sleep(500);
  log('M4 s3 node-bg rect focused', await ev(`JSON.stringify(${nodes}[4].querySelector('.node-bg').getBoundingClientRect().toJSON(),['x','y','width'])`)); await ev(`document.activeElement.blur()`); await sleep(500);
  log('   unfocused', await ev(`JSON.stringify(${nodes}[4].querySelector('.node-bg').getBoundingClientRect().toJSON(),['x','y','width'])`));
  // playground arch node focus stroke
  await ev(`[...document.querySelectorAll('#playground .tab-btn')][0].click()`); await sleep(200); await ev(`document.querySelector('#playground g.arch-node').focus()`); await sleep(400);
  log('P2svg playground node focus stroke', await ev(`getComputedStyle(document.querySelector('#playground g.arch-node circle')).stroke`), 'path stroke at rest', await ev(`getComputedStyle(document.querySelector('#playground .flow-path')).stroke`));
  // tab hover white
  const { root } = await send('DOM.getDocument', {}); const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#tech .tab-btn:not(.active)' });
  await send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] }); await sleep(400);
  log('C6 tab hover color', await ev(`getComputedStyle(document.querySelector('#tech .tab-btn:not(.active)')).color`));
  // contact error + focus
  await ev(`document.querySelector('#contact form button').focus()`); await key('Enter'); await sleep(300); log('C1c after empty submit focus on', await active());
  await ev(`document.querySelector('#name').focus()`); await sleep(400);
  log('C11b name error+focus:', await st(`document.querySelector('#name')`)); log('     email error only:', await st(`document.querySelector('#email')`));
  log('     err msg color', await ev(`getComputedStyle(document.querySelector('.error-message')).color`), 'placeholder', await ev(`getComputedStyle(document.querySelector('#email'),'::placeholder').color`), 'input border', await ev(`getComputedStyle(document.querySelector('#message')).borderTopColor`), 'input bg', await ev(`getComputedStyle(document.querySelector('#message')).backgroundColor`));
  // contact success
  await ev(`(()=>{const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))};set('name','A');set('email','a@b.co');set('message','hi')})()`);
  await ev(`document.querySelector('#contact form button').focus()`); await key('Enter'); await sleep(200); log('C2 sending: focus', await active()); await sleep(1300); log('C2 success: focus', await active(), 'alert attrs', await ev(`document.querySelector('.form-success-alert')?.getAttributeNames().join(',')`));
}
await p.stop();
