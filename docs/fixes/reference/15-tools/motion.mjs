import { start, sleep } from './lib.mjs';
const p = await start(process.argv[2]); const { ev, key, load, active, send } = p; const log = (...a) => console.log(...a);
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
for (const reduce of [false, true]) {
  await load({ reduce }); log('=== reduce=' + reduce);
  log('running animations', await ev(`document.getAnimations().filter(a=>a.playState==='running').length`), '| scroll-behavior', await ev(`getComputedStyle(document.documentElement).scrollBehavior`), '| elements with transition > 1ms', await ev(`[...document.querySelectorAll('*')].filter(e=>getComputedStyle(e).transitionDuration.split(',').some(d=>parseFloat(d)>0.001)).length`));
  log('flow-path dashoffset now / +1s', await ev(`getComputedStyle(document.querySelector('#hosting .flow-path')).strokeDashoffset`), await ev(`new Promise(r=>setTimeout(()=>r(getComputedStyle(document.querySelector('#hosting .flow-path')).strokeDashoffset),1000))`), 'dasharray', await ev(`getComputedStyle(document.querySelector('#hosting .flow-path')).strokeDasharray`));
  // anchor scroll
  await ev(`document.querySelector('header nav a[href="#contact"]').click()`); const ys = []; for (const t of [50, 250, 700, 1200]) { await sleep(t === 50 ? 50 : t - ys.at(-1)[0]); ys.push([t, await ev('Math.round(scrollY)')]); } log('anchor #contact scrollY over time', JSON.stringify(ys));
  // theme toggle
  await ev(`document.querySelector('.theme-toggle').click()`); await sleep(60); log('theme toggle +60ms body bg', await ev(`getComputedStyle(document.body).backgroundColor`)); await sleep(500); log('  +560ms', await ev(`getComputedStyle(document.body).backgroundColor`)); await ev(`document.querySelector('.theme-toggle').click()`);
  // hover lift still applies as a state
  await ev(`document.querySelectorAll('#hosting g.arch-node')[2].focus()`); await sleep(60); log('node focus +60ms transform', await ev(`getComputedStyle(document.querySelectorAll('#hosting g.arch-node')[2]).transform`), 'active paths', await ev(`document.querySelectorAll('#hosting .active-path').length`));
  // pipeline rows end state
  await ev(`[...document.querySelectorAll('#playground .tab-btn')][3].click()`); await sleep(200); await ev(`document.querySelector('.pipeline-console button').click()`); await sleep(7200);
  log('pipeline rows', await ev(`(()=>{const rows=[...document.querySelectorAll('.log-line')];return rows.length+' opacity!=1: '+rows.filter(r=>getComputedStyle(r).opacity!=='1').length+' status btn: '+document.querySelector('.pipeline-console button').textContent.trim()})()`));
  // spinner
  await ev(`[...document.querySelectorAll('#playground .tab-btn')][2].click()`); await sleep(200); await ev(`document.querySelector('.api-request-bar button').click()`); await sleep(150);
  log('spinner during load: present', await ev(`!!document.querySelector('.api-spinner')`), 'animations on it running', await ev(`document.querySelector('.api-spinner')?.getAnimations().filter(a=>a.playState==='running').length`), 'button text', await ev(`document.querySelector('.api-request-bar button').textContent.trim()`)); await sleep(700);
  // drawer under reduce
  await load({ reduce, w: 375, h: 812 }); await ev(`document.querySelector('.mobile-menu-toggle').click()`); await sleep(50); log('drawer +50ms opacity', await ev(`getComputedStyle(document.querySelector('header nav')).opacity`), 'visibility', await ev(`getComputedStyle(document.querySelector('header nav')).visibility`));
  await ev(`document.querySelector('.mobile-menu-toggle').click()`); await sleep(50); log('drawer close +50ms opacity', await ev(`getComputedStyle(document.querySelector('header nav')).opacity`), 'visibility', await ev(`getComputedStyle(document.querySelector('header nav')).visibility`));
}
await p.stop();
