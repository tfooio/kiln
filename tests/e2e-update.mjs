// Installs the old build, serves the new one from a local feed, and checks the app offers and applies it.
// Usage: node tests/e2e-update.mjs <old-installer> <feed-dir> <new-version>   (Windows, per-user install, cleans up after itself)
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [oldInstaller, feedDir, newVersion] = process.argv.slice(2).map((p, i) => (i < 2 ? path.resolve(p) : p));
const installDir = path.join(process.env.LOCALAPPDATA, 'Programs', 'Kiln');
const exe = path.join(installDir, 'Kiln.exe');
const PORT = 8799, DEBUG = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[e2e]', ...a);
const killKiln = () => spawnSync('taskkill', ['/IM', 'Kiln.exe', '/F'], { stdio: 'ignore' });
const fileVersion = () => spawnSync('powershell', ['-NoProfile', '-Command', `(Get-Item '${exe}').VersionInfo.ProductVersion`], { encoding: 'utf8' }).stdout.trim();
const running = () => spawnSync('tasklist', ['/FI', 'IMAGENAME eq Kiln.exe'], { encoding: 'utf8' }).stdout.includes('Kiln.exe');

const feed = http.createServer((req, res) => {
  const f = path.join(feedDir, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(feedDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-length': fs.statSync(f).size }); fs.createReadStream(f).pipe(res);
}).listen(PORT, '127.0.0.1');

async function cdp() {
  for (let i = 0; i < 60; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json();
      const page = pages.find((p) => p.url.startsWith('app://kiln'));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        let id = 0; const waits = new Map();
        ws.onmessage = (m) => { const d = JSON.parse(m.data); waits.get(d.id)?.(d); };
        const send = (method, params = {}) => new Promise((r) => { const n = ++id; waits.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
        const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result.result.value;
        return { ev, send, close: () => ws.close() };
      }
    } catch { /* app still starting */ }
    await sleep(500);
  }
  throw new Error('app window never appeared');
}

let ok = false;
try {
  killKiln();
  log('installing', path.basename(oldInstaller));
  spawnSync(oldInstaller, ['/S'], { stdio: 'ignore' });
  for (let i = 0; i < 60 && !fs.existsSync(exe); i++) await sleep(500);
  if (!fs.existsSync(exe)) throw new Error('installer did not create Kiln.exe');
  const installed = fileVersion();
  log('installed version', installed);
  await sleep(2000); killKiln(); await sleep(1000);

  const app = spawn(exe, [`--remote-debugging-port=${DEBUG}`], { env: { ...process.env, KILN_UPDATE_FEED: `http://127.0.0.1:${PORT}` }, stdio: 'ignore' });
  const page = await cdp();
  log('running app reports version', await page.ev('window.workbench.version()'));

  const seen = [];
  let ready = false;
  for (let i = 0; i < 400 && !ready; i++) {
    const s = await page.ev('window.workbench.updateState()');
    const tag = s.status + (s.percent != null ? `:${s.percent}` : '');
    if (seen.at(-1) !== tag) seen.push(tag);
    ready = s.status === 'ready';
    if (s.status === 'error') throw new Error('updater error: ' + s.message);
    await sleep(300);
  }
  log('update states seen:', seen.join(' -> '));
  if (!ready) throw new Error('update never became ready');
  await sleep(600);
  log('banner text:', JSON.stringify(await page.ev("document.querySelector('.banner:not([hidden])')?.innerText || null")));
  const shot = await page.send('Page.captureScreenshot', { format: 'png' });
  fs.mkdirSync('screenshots', { recursive: true });
  fs.writeFileSync('screenshots/m1-update-banner-live.png', Buffer.from(shot.result.data, 'base64'));

  log('clicking Restart and update');
  await page.ev("[...document.querySelectorAll('.banner button')].find((b) => b.textContent.includes('Restart')).click()");
  page.close();
  for (let i = 0; i < 120 && !fileVersion().startsWith(newVersion + '.'); i++) await sleep(500);
  const after = fileVersion();
  await sleep(4000);
  log('installed version after update:', after, '| app relaunched:', running());
  ok = after.startsWith(newVersion + '.') && running();
} catch (e) {
  console.error('[e2e] FAILED:', e.message);
} finally {
  killKiln(); await sleep(1500);
  const un = path.join(installDir, 'Uninstall Kiln.exe');
  if (fs.existsSync(un)) spawnSync(un, ['/S'], { stdio: 'ignore' });
  await sleep(4000);
  fs.rmSync(path.join(process.env.APPDATA, 'Kiln'), { recursive: true, force: true });
  feed.close();
  log('cleaned up; install dir present:', fs.existsSync(exe));
  console.log(ok ? 'E2E PASS' : 'E2E FAIL');
  process.exit(ok ? 0 : 1);
}
