import { start, sleep } from './lib.mjs';
const p = await start(process.argv[2]); const { ev, key, load, active, send } = p; const log = (...a) => console.log(...a);
// ---- D1 closed drawer at 375
await load({ w: 375, h: 812 });
log('D1 closed drawer: nav opacity/vis', await ev(`(()=>{const s=getComputedStyle(document.querySelector('header nav'));return s.opacity+' '+s.visibility+' '+s.pointerEvents})()`));
for (let i = 0; i < 3; i++) { await key('Tab'); log('  Tab', i + 1, await active()); }
// ---- D3 open drawer then Tab
await load({ w: 375, h: 812 });
await ev(`document.querySelector('.mobile-menu-toggle').focus()`); await key('Enter'); await sleep(400);
log('D3 open: expanded', await ev(`document.querySelector('.mobile-menu-toggle').getAttribute('aria-expanded')`), 'focus', await active());
await key('Tab'); log('  Tab ->', await active(), '| elementFromPoint at its centre:', await ev(`(()=>{const r=document.activeElement.getBoundingClientRect();const e=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e? e.tagName+' '+e.textContent.trim().slice(0,20):'none'})()`));
await key('Tab', 8); await key('Tab', 8); log('  Shift+Tab x2 ->', await active());
// ---- D4 Escape
await key('Escape'); log('D4 after Escape: expanded', await ev(`document.querySelector('.mobile-menu-toggle').getAttribute('aria-expanded')`));
// ---- D5 widen
await p.size(1280, 800); await sleep(300);

log('D5 widened: expanded', await ev(`document.querySelector('.mobile-menu-toggle').getAttribute('aria-expanded')`), 'toggle display', await ev(`getComputedStyle(document.querySelector('.mobile-menu-toggle')).display`), 'body overflow', await ev(`getComputedStyle(document.body).overflow`), 'scrollY', await ev('scrollY'), 'docH', await ev('document.documentElement.scrollHeight'));
// ---- D2 light drawer colours
await load({ theme: 'light', w: 375, h: 812 }); await ev(`document.querySelector('.mobile-menu-toggle').click()`); await sleep(500);
log('D2 light drawer: bg', await ev(`getComputedStyle(document.querySelector('header nav')).backgroundColor`), 'link', await ev(`getComputedStyle(document.querySelector('header nav a')).color`));
// ---- P2 focus ring on slider/select
await load({});
await ev(`[...document.querySelectorAll('#playground .tab-btn')][1].click()`); await sleep(200);
await ev(`[...document.querySelectorAll('#playground .tab-btn')][1].focus()`); await key('Tab');
log('P2 slider focus:', await active(), await ev(`(()=>{const s=getComputedStyle(document.activeElement);return 'outline '+s.outlineStyle+' '+s.outlineWidth+' shadow '+s.boxShadow+' fv '+document.activeElement.matches(':focus-visible')})()`));
log('P1 names: sliders aria', await ev(`[...document.querySelectorAll('input[type=range]')].map(e=>e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')||e.labels.length).join(',')`));
await ev(`[...document.querySelectorAll('#playground .tab-btn')][2].click()`); await sleep(200); await ev(`[...document.querySelectorAll('#playground .tab-btn')][2].focus()`); await key('Tab');
log('P2 select focus:', await active(), await ev(`(()=>{const s=getComputedStyle(document.activeElement);return 'outline '+s.outlineStyle+' shadow '+s.boxShadow})()`));
// ---- P3 focus loss
await key('Tab'); log('P3 before Enter', await active()); await key('Enter'); await sleep(100); log('  during', await active(), 'disabled?', await ev(`document.querySelector('.api-request-bar button').disabled`)); await sleep(900); log('  after', await active());
// ---- T1 tabs AX
const ax = async sel => { const { root } = await send('DOM.getDocument', {}); const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: sel }); const r = await send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false }); const n = r.nodes[0]; return `${n.role?.value} "${n.name?.value ?? ''}" ${(n.properties || []).map(x => x.name + '=' + x.value.value).join(' ')}`; };
log('T1 AX tech tab active:', await ax('#tech .tab-btn.active'));
// ---- H1 hosting focus
await ev(`document.querySelectorAll('#hosting g.arch-node')[2].focus()`); await sleep(500);
log('H1 focus cloudfront: active paths', await ev(`document.querySelectorAll('#hosting .active-path').length`), 'active cards', await ev(`document.querySelectorAll('#hosting .hosting-card.active').length`));
log('H2 AX node:', await ax('#hosting g.arch-node:nth-of-type(3)'));
// ---- M3 icon transform, C7 badge leak, M4 origin
log('M3 focused node icon transform', await ev(`getComputedStyle(document.querySelectorAll('#hosting g.arch-node')[2].querySelector('.node-icon')).transform`), 'unfocused', await ev(`getComputedStyle(document.querySelectorAll('#hosting g.arch-node')[4].querySelector('.node-icon')).transform`));
log('C7 badge rect fill focused', await ev(`getComputedStyle(document.querySelectorAll('#hosting g.arch-node')[2].querySelectorAll('rect')[2]).fill`), 'unfocused', await ev(`getComputedStyle(document.querySelectorAll('#hosting g.arch-node')[4].querySelectorAll('rect')[2]).fill`), '(all rects in node:', await ev(`document.querySelectorAll('#hosting g.arch-node')[2].querySelectorAll('rect').length`), ')');
log('M4 arch-node transform-origin/box', await ev(`(()=>{const s=getComputedStyle(document.querySelector('#hosting g.arch-node'));return s.transformOrigin+' '+s.transformBox})()`), 'bbox shift S3 focused:', await ev(`(()=>{const n=document.querySelectorAll('#hosting g.arch-node')[4];const a=n.querySelector('.node-bg').getBoundingClientRect();n.focus();return new Promise(r=>setTimeout(()=>{const b=n.querySelector('.node-bg').getBoundingClientRect();r(Math.round(b.left-a.left)+','+Math.round(b.top-a.top)+' w '+Math.round(a.width)+'->'+Math.round(b.width))},500))})()`));
// ---- M1 reduced motion
for (const reduce of [false, true]) { await load({ reduce });
  log('M1 reduce=' + reduce, 'running anims', await ev(`document.getAnimations().filter(a=>a.playState==='running').length`), 'scroll-behavior', await ev(`getComputedStyle(document.documentElement).scrollBehavior`), 'els with transition>1ms', await ev(`[...document.querySelectorAll('*')].filter(e=>getComputedStyle(e).transitionDuration.split(',').some(d=>parseFloat(d)>0.001)).length`)); }
// ---- C6 tab hover in light; C3 computed primary
await load({ theme: 'light' });
log('C3 light section-label color', await ev(`getComputedStyle(document.querySelector('.section-label')).color`), 'btn-primary bg/color', await ev(`(()=>{const s=getComputedStyle(document.querySelector('.btn-primary'));return s.backgroundColor+' / '+s.color})()`), 'footer p', await ev(`getComputedStyle(document.querySelector('footer p')).color`), 'body bg', await ev(`getComputedStyle(document.body).backgroundColor`));
// ---- C11b error + focus
await ev(`document.querySelector('#contact form button').click()`); await sleep(300); await ev(`document.querySelector('#name').focus()`); await sleep(400);
log('C11b error+focus name: border', await ev(`(()=>{const s=getComputedStyle(document.querySelector('#name'));return s.borderColor+' shadow '+s.boxShadow+' outline '+s.outlineStyle})()`), '| email (error, no focus):', await ev(`(()=>{const s=getComputedStyle(document.querySelector('#email'));return s.borderColor+' shadow '+s.boxShadow})()`));
log('C1(contact) aria-invalid', await ev(`document.querySelector('#name').getAttribute('aria-invalid')`), 'live regions', await ev(`document.querySelectorAll('[aria-live],[role=status],[role=alert],[role=log]').length`));
// ---- M6 pipeline console
await load({}); await ev(`[...document.querySelectorAll('#playground .tab-btn')][3].click()`); await sleep(200); await ev(`document.querySelector('.pipeline-console button').click()`); await sleep(7500);
log('M6 console', await ev(`(()=>{const c=document.querySelector('.pipeline-console-window');const cr=c.getBoundingClientRect();const rows=[...c.querySelectorAll('.log-line')];return 'client '+c.clientHeight+' scrollH '+c.scrollHeight+' scrollTop '+c.scrollTop+' overflowY '+getComputedStyle(c).overflowY+' rows '+rows.length+' visible '+rows.filter(r=>r.getBoundingClientRect().bottom<=cr.bottom+1).length})()`));
// headings + svg count
log('S1 headings', await ev(`[...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(h=>h.tagName[1]).join('')`), 'svgs rendered', await ev(`document.querySelectorAll('svg').length`));
await p.stop();
