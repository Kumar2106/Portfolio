import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process';
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function start(dist) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0];
    if (url === '/blank.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><title>b</title>'); }
    fs.readFile(path.join(dist, url === '/' ? 'index.html' : url), (err, data) => { if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': types[path.extname(url)] || 'text/html', 'cache-control': 'no-store' }); res.end(data); });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'probe-'));
  const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--window-size=1280,800', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise(resolve => { let buf = ''; chrome.stderr.on('data', d => { buf += d; const m = buf.match(/DevTools listening on (ws:\S+)/); if (m) resolve(m[1]); }); });
  const targets = await (await fetch(`http://127.0.0.1:${new URL(wsUrl).port}/json`)).json();
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pending = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, m => { if (m.error) console.log('CDP error', method, m.error.message); r(m.result); }); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) console.log('JS error', r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable'); await send('CSS.enable'); await send('Accessibility.enable');
  const keymap = { Tab: 9, Enter: 13, Escape: 27, ' ': 32, ArrowRight: 39, ArrowLeft: 37, Home: 36, End: 35 };
  const key = async (k, mods = 0) => { const p = { key: k, code: k === ' ' ? 'Space' : k, windowsVirtualKeyCode: keymap[k], nativeVirtualKeyCode: keymap[k], modifiers: mods };
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...p }); if (k === 'Enter' || k === ' ') await send('Input.dispatchKeyEvent', { type: 'char', text: k === 'Enter' ? '\r' : ' ', ...p });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...p }); await sleep(120); };
  const size = async (w, h, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  const load = async ({ theme = 'dark', w = 1280, h = 800, reduce = false } = {}) => {
    await size(w, h); await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }, { name: 'prefers-color-scheme', value: theme }] });
    await send('Page.navigate', { url: origin + '/blank.html' }); await sleep(200); await ev(`localStorage.setItem('user-theme','${theme}')`);
    await send('Page.navigate', { url: origin + '/' }); await sleep(900);
  };
  const shot = async (file, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const stop = async () => { ws.close(); chrome.kill(); server.close(); await sleep(300); fs.rmSync(profile, { recursive: true, force: true }); };
  const active = () => ev(`(()=>{const a=document.activeElement; if(!a) return 'null'; return a.tagName+(a.id?'#'+a.id:'')+(a.className&&a.className.baseVal===undefined?'.'+String(a.className).split(' ').join('.'):'')+' "'+(a.getAttribute('aria-label')||a.textContent||'').trim().replace(/\\s+/g,' ').slice(0,40)+'"'})()`);
  return { send, ev, key, size, load, shot, stop, active, origin };
}
// WCAG contrast
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const hex = h => { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
export const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const over = (fg, a, bg) => fg.map((v, i) => v * a + bg[i] * (1 - a));
export const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
