// Draws docs/screenshot.png: the real panel next to a window fitted to the frame, on a drawn desktop.
//   NODE_PATH=$(npm root -g) node scripts/readme-image.mjs <picture of the window's inside, 2880x1720> <window title>
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:http';

const { chromium } = createRequire(import.meta.url)('playwright');
const [picture, title] = process.argv.slice(2);
const at = (p) => readFileSync(new URL('../' + p, import.meta.url));
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png' };

const scene = `<!doctype html><meta charset="utf-8"><style>
body { margin: 0; width: 1440px; height: 860px; overflow: hidden; position: relative; font: 13px "Segoe UI", system-ui, sans-serif; color: #e7e8ec;
  background: radial-gradient(900px 600px at 15% 0%, #35407f, transparent 70%), radial-gradient(800px 600px at 90% 100%, #7a3470, transparent 70%), #171a2b; }
.win { position: absolute; background: #1a1c22; border-radius: 8px; overflow: hidden; box-shadow: 0 18px 50px #0009; }
.bar { height: 29px; display: flex; align-items: center; padding: 0 12px; background: #202229; font-size: 12px; }
.bar u { margin-left: auto; text-decoration: none; letter-spacing: 14px; color: #9a9eab; margin-right: -14px; }
.frame { position: absolute; left: 33px; top: 107px; width: 1040px; height: 650px; border: 3px solid #7d8cff; }
.tab { position: absolute; left: -3px; top: -30px; background: #7d8cff; color: #121318; font-weight: 600; font-size: 14px; padding: 4px 14px; height: 27px; box-sizing: border-box; }
iframe { border: 0; width: 320px; height: 789px; display: block; }
</style>
<div class="win" style="left:36px;top:110px;width:1040px;height:650px"><div class="bar"><span></span><u>–□×</u></div><img src="/window.png" style="width:1040px;display:block"></div>
<div class="frame"><div class="tab">2880 × 1800</div></div>
<div class="win" style="left:1098px;top:21px;width:320px;height:818px"><div class="bar">FrameFit<u>–×</u></div><iframe src="/index.html"></iframe></div>`;

const server = createServer((q, r) => {
  const p = q.url.slice(1);
  const body = p === 'scene' ? scene : p === 'window.png' ? readFileSync(picture) : at('src/' + p);
  r.writeHead(200, { 'content-type': TYPES[p.split('.')[1]] || 'text/html' }).end(body);
}).listen(0);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: 2 });
await page.addInitScript({ path: new URL('../tests/ui/fake-host.js', import.meta.url).pathname });
await page.addInitScript((title) => {
  const w = (id, app, t, w, h) => ({ id, app, title: t, rect: { x: 0, y: 0, w, h }, minimized: false });
  window.fakeDesktop({
    monitors: [{ rect: { x: 0, y: 0, w: 3840, h: 2160 }, work: { x: 0, y: 0, w: 3840, h: 2088 }, primary: true, scale: 1.5 }],
    windows: [w(1, title, title, 1980, 1290), w(2, 'Unity', 'SampleScene - Unity 6', 3840, 2088), w(3, 'explorer', 'Portfolio - File Explorer', 1680, 1050), w(4, 'notepad', 'Notes - Notepad', 1200, 900)],
  });
}, title);
const url = `http://localhost:${server.address().port}/`;
await page.goto(url + 'scene');
await page.evaluate((t) => { document.querySelector('.bar span').textContent = t; }, title);
const f = page.frames()[1];
await f.locator('.win').first().click();
await f.click('#fit');
await f.waitForSelector('.win.placed');
// The preview shows the same window.
await f.evaluate(async () => {
  const img = new Image(); img.src = '/window.png'; await img.decode();
  const c = document.createElement('canvas'); c.width = 560; c.height = 350;
  const g = c.getContext('2d'); g.fillStyle = '#202229'; g.fillRect(0, 0, 560, 16); g.drawImage(img, 0, 16, 560, 334);
  const png = await (await new Promise((r) => c.toBlob(r))).arrayBuffer();
  const invoke = window.__TAURI__.core.invoke;
  window.__TAURI__.core.invoke = (n, a) => (n === 'preview' ? Promise.resolve(png) : invoke(n, a));
});
await f.click('#capture');
await f.waitForSelector('#result:not([hidden])');
await page.mouse.move(0, 0);
await page.screenshot({ path: new URL('../docs/screenshot.png', import.meta.url).pathname });
await browser.close();
server.close();
