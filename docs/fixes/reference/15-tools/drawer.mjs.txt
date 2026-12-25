import { start, sleep } from './lib.mjs';
const p = await start(process.argv[2]); const { ev, key, load, active, send } = p; const log = (...a) => console.log(...a);
await send('Emulation.setFocusEmulationEnabled', { enabled: true });
const exp = () => ev(`document.querySelector('.mobile-menu-toggle').getAttribute('aria-expanded')`);
const axLinks = async () => { const r = await send('Accessibility.getFullAXTree', {}); return r.nodes.filter(n => !n.ignored && n.role?.value === 'link').map(n => n.name?.value).join('|'); };
for (const theme of ['dark', 'light']) {
  log('=== ' + theme + ' 375'); await load({ theme, w: 375, h: 812 });
  log('closed: nav', await ev(`(()=>{const s=getComputedStyle(document.querySelector('header nav'));return 'opacity '+s.opacity+' visibility '+s.visibility+' bg '+s.backgroundColor})()`));
  log('closed: AX links', (await axLinks()).slice(0, 80));
  const seq = []; for (let i = 0; i < 4; i++) { await key('Tab'); seq.push(await active()); } log('closed Tab x4:', seq.join(' > '));
  log('button positions (x): theme', await ev(`Math.round(document.querySelector('.theme-toggle').getBoundingClientRect().x)`), 'menu', await ev(`Math.round(document.querySelector('.mobile-menu-toggle').getBoundingClientRect().x)`));
  await load({ theme, w: 375, h: 812 }); await key('Tab'); log('first Tab:', await active()); await key('Enter');
  await sleep(100); log('open +100ms: opacity', await ev(`getComputedStyle(document.querySelector('header nav')).opacity`), 'visibility', await ev(`getComputedStyle(document.querySelector('header nav')).visibility`)); await sleep(400);
  log('open: expanded', await exp(), 'focus', await active(), '| main.inert', await ev(`document.querySelector('main').inert`), 'footer inert', await ev(`document.querySelector('app-footer').inert`), 'nav bg', await ev(`getComputedStyle(document.querySelector('header nav')).backgroundColor`), 'link colour', await ev(`getComputedStyle(document.querySelector('header nav a')).color`));
  const s2 = []; for (let i = 0; i < 9; i++) { await key('Tab'); s2.push(await active()); } log('open Tab x9:', s2.join(' > '));
  await p.shot(`${process.argv[3]}-drawer-${theme}.png`);
  // Escape from a link
  await ev(`document.querySelectorAll('header nav a')[2].focus()`); await key('Escape'); await sleep(100);
  log('Escape +100ms: expanded', await exp(), 'focus', await active(), 'opacity', await ev(`getComputedStyle(document.querySelector('header nav')).opacity`), 'visibility', await ev(`getComputedStyle(document.querySelector('header nav')).visibility`)); await sleep(400);
  log('  +500ms visibility', await ev(`getComputedStyle(document.querySelector('header nav')).visibility`), 'main.inert', await ev(`document.querySelector('main').inert`), 'body class', await ev(`document.body.className`));
  // link activation
  await key('Enter'); await sleep(400); await key('Tab'); await key('Tab'); log('reopen, Tab x2:', await active()); await key('Enter'); await sleep(1500);
  log('link activated: expanded', await exp(), 'hash', await ev('location.hash'), 'scrollY', await ev('Math.round(scrollY)'), 'focus', await active()); await key('Tab'); log('  next Tab:', await active());
  // widen while open
  await load({ theme, w: 375, h: 812 }); await ev(`document.querySelector('.mobile-menu-toggle').click()`); await sleep(400); await p.size(1280, 800); await sleep(500);
  log('widened: expanded', await exp(), 'body class "' + await ev(`document.body.className`) + '"', 'main.inert', await ev(`document.querySelector('main').inert`), 'body overflow', await ev(`getComputedStyle(document.body).overflow`));
}
// desktop tab order unchanged
await load({ w: 1280, h: 800 }); const s3 = []; for (let i = 0; i < 8; i++) { await key('Tab'); s3.push(await active()); } log('desktop Tab x8:', s3.join(' > '));
log('desktop nav visibility', await ev(`getComputedStyle(document.querySelector('header nav')).visibility`), 'header rects', await ev(`JSON.stringify([...document.querySelectorAll('header nav, .theme-toggle, .logo')].map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]}))`));
await p.stop();
