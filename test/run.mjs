// 跑全部測試：node test/run.mjs（smoke 用無頭 Chrome；找不到就設環境變數 CHROME）
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runNode = f => new Promise(r => {
  let out = '';
  const p = spawn(process.execPath, [path.join(root, 'test', f)], { cwd: root });
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  p.on('close', code => r({ out: out.trim(), ok: code === 0 }));
});

async function smoke() {
  const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && fs.existsSync(p));
  if (!chrome) return { out: '找不到 Chrome，請設環境變數 CHROME', ok: false };
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json' };
  const srv = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); r.end(b); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'envelope-smoke-'));
  const ch = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--no-first-run', '--user-data-dir=' + prof, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const gone = new Promise(r => ch.once('exit', r));
  let text = '';
  try {
    const url = await new Promise((res, rej) => { let b = ''; ch.stderr.on('data', d => { b += d; const m = b.match(/ws:\S+/); if (m) res(m[0]); }); setTimeout(() => rej(new Error('Chrome 沒有啟動')), 20000); });
    const ws = new WebSocket(url), wait = {};
    await new Promise(r => { ws.onopen = r; });
    let id = 0;
    ws.onmessage = m => { const o = JSON.parse(m.data); if (wait[o.id]) { wait[o.id](o.result || {}); delete wait[o.id]; } };
    const send = (method, params, sessionId) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params, sessionId })); });
    const { targetId } = await send('Target.createTarget', { url: `http://127.0.0.1:${srv.address().port}/test/smoke.html` });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    for (const t0 = Date.now(); !text && Date.now() - t0 < 120000;) {
      const r = await send('Runtime.evaluate', { expression: "(document.getElementById('done') || {}).textContent || ''", returnByValue: true }, sessionId);
      text = (r.result && r.result.value) || '';
      if (!text) await new Promise(r2 => setTimeout(r2, 200));
    }
    send('Browser.close'); // 不等回應：Chrome 可能先關掉
  } catch (e) { text = 'FAIL ' + e.message; ch.kill(); }
  await gone;
  srv.close(); srv.closeAllConnections();
  try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
  const pass = (text.match(/^PASS/gm) || []).length;
  return { out: (text || 'FAIL 逾時').split('\n').filter(l => !l.startsWith('PASS')).join('\n') + `（通過 ${pass} 項）`, ok: /SMOKE OK/.test(text) };
}

const all = await Promise.all([runNode('voice.test.js'), runNode('pay.test.js'), runNode('apps-script.test.js'), smoke()]);
all.forEach(r => console.log(r.out));
process.exit(all.every(r => r.ok) ? 0 : 1);
