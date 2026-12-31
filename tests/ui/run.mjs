// UI check in headless Chromium on a fake desktop. Needs Playwright installed globally:
//   NODE_PATH=$(npm root -g) npm run test:ui [-- screenshot folder]     ONLY=<part of a name> runs one scenario
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../../src/', import.meta.url), shots = process.argv[2];
const CSP = JSON.parse(readFileSync(new URL('../../src-tauri/tauri.conf.json', import.meta.url), 'utf8')).app.security.csp; // the one of the app
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const server = createServer((q, r) => {
  const f = new URL('.' + (q.url === '/' ? '/index.html' : q.url), root);
  if (!existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': MIME[f.pathname.split('.').pop()], 'content-security-policy': CSP }).end(readFileSync(f));
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();

const screen = (x, y, w, h, scale, primary = false) => ({ rect: { x, y, w, h }, work: { x, y, w, h: h - 48 }, primary, scale });
const MAIN = screen(0, 0, 3840, 2160, 1.5, true);
const THREE = [MAIN, screen(-1920, 0, 1920, 1080, 1), screen(3840, 0, 2560, 1440, 1)];
const win = (id, app, title, w, h, more) => ({ id, app, title, rect: { x: 50, y: 60, w, h }, minimized: false, ...more });
const WINDOWS = [
  win(1, 'MapForge', 'MapForge', 1980, 1290), win(2, 'Unity', 'Demo - SampleScene - Unity 6', 3840, 2112, { min: 1500, bar: 0 }),
  win(3, 'notepad', '<b>notes</b>.txt - Notepad', 900, 700), win(4, 'Taskmgr', 'Task Manager', 1000, 800, { admin: true }),
];

async function open(monitors = [MAIN], context, taken = [], version = '') {
  const page = await (context || await browser.newContext({ viewport: { width: 320, height: 800 } })).newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.addInitScript({ path: new URL('fake-host.js', import.meta.url).pathname });
  await page.addInitScript((o) => window.fakeDesktop(o), { monitors, windows: structuredClone(WINDOWS), taken, version });
  await page.route('https://api.github.com/**', (r) => r.fulfill({ json: { tag_name: 'v9.9.0' }, headers: { 'access-control-allow-origin': '*' } }));
  await page.goto(url);
  await page.waitForFunction(() => window.desk.frame && document.querySelector('.win'));
  page.setDefaultTimeout(4000);
  page.desk = (key) => page.evaluate((k) => window.desk[k], key);
  page.rect = async (id) => (await page.desk('windows')).find((w) => w.id === id).rect;
  page.shot = (n) => shots && page.screenshot({ path: `${shots}/${n}.png` });
  return page;
}

let failed = 0;
async function scenario(name, fn, ...args) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  const page = await open(...args);
  try { await fn(page); assert.deepEqual(page.errors, []); console.log('ok    ', name); } catch (e) {
    failed++; console.log('FAILED', name, '\n', e.message, page.errors);
  }
  await page.context().close();
}
const FRAME = { x: 480, y: 180, w: 2880, h: 1800 };

await scenario('fit a window to the frame and capture it', async (p) => {
  assert.deepEqual(await p.desk('area'), FRAME);
  assert.equal(await p.locator('#fit').isDisabled(), true);
  await p.shot('start');
  await p.getByText('MapForge').first().click();
  await p.click('#fit');
  await p.getByText('Exactly 2880 × 1800').waitFor();
  assert.deepEqual(await p.rect(1), FRAME);
  await p.click('#capture');
  await p.getByText('Saved · Copied').waitFor();
  const [s] = await p.desk('shots');
  assert.deepEqual([s.placed, s.background, s.folder, s.copy], [[1], 'transparent', 'C:\\Users\\Me\\Pictures\\FrameFit', true]);
  assert.match(s.name, /^FrameFit \d{4}-.* 2880x1800\.png$/);
  await p.waitForFunction(() => document.getElementById('thumb').naturalWidth === 16);
  await p.click('#reveal');
  assert.match(await p.desk('revealed'), /2880x1800\.png$/);
  await p.shot('captured');
  // Everything visible at the default size, without a scroll bar.
  assert.ok(await p.evaluate(() => { const m = document.querySelector('main'); return m.scrollHeight <= m.clientHeight && m.scrollWidth <= m.clientWidth; }), 'the panel scrolls');
  await p.click('#undo');
  await p.waitForFunction(() => window.desk.windows[0].rect.w === 1980);
  await p.evaluate(() => window.desk.listeners['capture-hotkey']());
  await p.waitForFunction(() => window.desk.shots.length === 2);
  assert.deepEqual([(await p.desk('shots'))[1].placed, (await p.desk('shots'))[1].background], [[], 'screen']);
  await p.getByText('the background stayed').waitFor();
});

await scenario('frame by typing, pasting, arrows, dragging and presets', async (p) => {
  await p.fill('#w', '1000'); await p.press('#w', 'Enter');
  assert.deepEqual(await p.desk('area'), { x: 1420, y: 180, w: 1000, h: 1800 });
  await p.evaluate(() => {
    const d = new DataTransfer(); d.setData('text', '1280 × 800');
    document.getElementById('h').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
  });
  assert.deepEqual(await p.desk('area'), { x: 1280, y: 680, w: 1280, h: 800 });
  await p.press('#x', 'ArrowUp'); await p.press('#x', 'Shift+ArrowUp');
  assert.equal((await p.desk('area')).x, 1291);
  await p.fill('#w', 'abc'); await p.press('#w', 'Tab');
  assert.equal(await p.locator('#w.bad').count(), 1);
  assert.equal((await p.desk('area')).w, 1280);
  await p.selectOption('#preset', '1920x1080'); await p.click('#center');
  assert.deepEqual(await p.desk('area'), { x: 960, y: 540, w: 1920, h: 1080 });
  await p.click('#swap');
  assert.deepEqual(await p.desk('area'), { x: 1380, y: 120, w: 1080, h: 1920 });
  await p.click('#save-size');
  assert.equal(await p.inputValue('#preset'), '1080x1920');
  await p.evaluate(() => window.desk.listeners['frame-moved']({ x: 3000, y: 10, w: 1080, h: 1920 }));
  assert.equal(await p.inputValue('#x'), '3000');
  await p.getByText('Part of the frame is outside').waitFor();
  await p.click('#drop-size');
  assert.equal(await p.locator('#preset option[value="1080x1920"]').count(), 0);
  await p.uncheck('#visible');
  assert.equal(await p.desk('frame'), false);
});

await scenario('collage with a gap', async (p) => {
  await p.fill('#gap', '20'); await p.press('#gap', 'Enter');
  await p.locator('.win').nth(0).click(); await p.getByLabel('Left half').click();
  await p.locator('.win').nth(2).click(); await p.getByLabel('Bottom right quarter').click();
  await p.waitForFunction(() => window.desk.windows[2].rect.w === 1410);
  assert.deepEqual(await p.rect(1), { x: 500, y: 200, w: 1410, h: 1760 });
  assert.deepEqual(await p.rect(3), { x: 1930, y: 1090, w: 1410, h: 870 });
  await p.click('#exact-toggle'); await p.fill('#ey', '20'); await p.fill('#eh', '500'); await p.click('#apply');
  await p.waitForFunction(() => window.desk.windows[2].rect.h === 500);
  assert.deepEqual(await p.rect(3), { x: 1930, y: 200, w: 1410, h: 500 });
  await p.click('#background [data-bg=color]'); await p.click('#capture');
  await p.waitForFunction(() => window.desk.shots.length === 1);
  const [s] = await p.desk('shots');
  assert.deepEqual([s.placed, s.background, s.color], [[1, 3], 'color', [125, 140, 255]]);
  await p.shot('collage');
});

await scenario('apps that do not obey, and errors', async (p) => {
  await p.selectOption('#preset', '1280x720');
  await p.locator('.win').nth(1).click(); await p.click('#fit');
  await p.getByText('The app only allows 1500 × 720').waitFor();
  await p.locator('.win').nth(3).click(); await p.click('#fit');
  await p.getByText('runs as administrator').waitFor();
  assert.equal(await p.locator('.win b').count(), 0, 'titles are text');
  await p.evaluate(() => { window.desk.fail = 'Part of the frame is outside the screen'; });
  await p.click('#capture');
  await p.locator('#capture-note', { hasText: 'outside the screen' }).waitFor();
  await p.uncheck('#to-file'); await p.uncheck('#to-clipboard');
  assert.equal(await p.locator('#capture').isDisabled(), true);
});

await scenario('three screens', async (p) => {
  assert.equal(await p.locator('#screen option').count(), 3);
  await p.selectOption('#screen', '1');
  assert.deepEqual(await p.desk('area'), { x: -2400, y: -360, w: 2880, h: 1800 });
  await p.getByText('Bigger than this screen (1920 × 1080)').waitFor();
  await p.selectOption('#preset', '1280x800');
  assert.deepEqual(await p.desk('area'), { x: -1600, y: 140, w: 1280, h: 800 });
  assert.equal(await p.locator('#frame-note').isHidden(), true);
  await p.shot('three-screens');
}, THREE);

await scenario('only the inside of a window', async (p) => {
  await p.check('#inside');
  await p.getByText('MapForge · 1978 × 1259').waitFor();
  await p.locator('.win').nth(0).click();
  assert.equal(await p.getByLabel('Left half').isDisabled(), true);
  await p.click('#fit');
  await p.getByText('Exactly 2880 × 1800').waitFor();
  assert.deepEqual(await p.rect(1), { x: 479, y: 150, w: 2882, h: 1831 });
  await p.click('#capture');
  await p.waitForFunction(() => window.desk.shots.length === 1);
  assert.deepEqual((await p.desk('shots'))[0].inside, [1]);
  await p.shot('inside');
  await p.uncheck('#inside'); await p.click('#undo');
  await p.waitForFunction(() => window.desk.windows[0].rect.w === 1980);
  assert.deepEqual(await p.rect(1), WINDOWS[0].rect);
  await p.check('#inside'); await p.locator('.win').nth(1).click(); await p.click('#fit');
  await p.getByText('draws its own title bar').waitFor();
});

await scenario('choosing the shortcut', async (p) => {
  assert.deepEqual(await p.desk('hotkey'), [6, 120]);
  await p.click('#shortcut');
  await p.getByText('Press keys').waitFor();
  assert.equal(await p.desk('hotkey'), null);
  await p.shot('shortcut');
  await p.keyboard.press('a'); // cannot be used alone
  await p.keyboard.press('Control+Alt+K');
  await p.locator('#shortcut', { hasText: 'Ctrl+Alt+K' }).waitFor();
  assert.deepEqual(await p.desk('hotkey'), [3, 75]);
  await p.click('#shortcut'); await p.keyboard.press('F8');
  await p.getByText('F8 is used by another app').waitFor();
  await p.waitForFunction(() => window.desk.hotkey?.[1] === 75);
  await p.click('#shortcut'); await p.keyboard.press('Escape');
  await p.locator('#shortcut', { hasText: 'Ctrl+Alt+K' }).waitFor();
  await p.click('#shortcut'); await p.keyboard.press('Delete');
  await p.getByText('Set a shortcut').waitFor();
  assert.equal(await p.desk('hotkey'), null);
}, [MAIN], null, [119]);

await scenario('settings are remembered, a lost screen is not', async (p) => {
  await p.selectOption('#screen', '2'); await p.click('#background [data-bg=screen]'); await p.click('#folder');
  const again = await open(THREE, p.context());
  assert.equal((await again.desk('area')).x, 3680);
  assert.equal(await again.locator('[data-bg=screen].on').count(), 1);
  assert.equal(await again.locator('#folder').textContent(), 'Shots');
  const alone = await open([screen(0, 0, 1920, 1080, 1, true)], p.context(), [120]);
  assert.deepEqual(await alone.desk('area'), { x: 160, y: 90, w: 1600, h: 900 });
  await alone.getByText('Ctrl+Shift+F9 is used by another app').waitFor();
}, THREE);

await scenario('settings: language, color and new version', async (p) => {
  const fits = () => p.evaluate(() => [document.querySelector('main'), document.querySelector('dialog'), ...document.querySelectorAll('.card, .card-title, .row, .seg, .seg button, .card button')]
    .filter((e) => e && !e.hidden && !e.matches('.link') && e.scrollWidth > e.clientWidth + 1).map((e) => e.id || e.className || e.textContent));
  await p.waitForSelector('#update:not([hidden])');
  assert.deepEqual(await p.desk('accent'), [125, 140, 255]);
  await p.locator('.win').first().click(); await p.click('#fit'); await p.click('#capture'); await p.click('#exact-toggle');
  await p.getByText('Saved · Copied').waitFor();
  await p.click('#settings'); await p.click('.base-color[title=teal]'); const plain = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await p.click('[data-kind=back] [title=plum]'); assert.notEqual(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), plain, 'the background follows its color');
  await p.waitForFunction(() => window.desk.accent.join() === '69,205,185');
  await p.shot('settings');
  await p.selectOption('.base select', 'es');
  assert.deepEqual(await fits(), []);
  await p.shot('settings-es');
  await p.keyboard.press('Escape');
  await p.getByText('Guardada · Copiada').waitFor();
  assert.equal(await p.textContent('#capture'), 'Capturar');
  assert.equal(await p.getByLabel('Mitad izquierda').count(), 1);
  assert.deepEqual(await fits(), []);
  await p.shot('spanish');
  await p.locator('.win').nth(3).click(); await p.click('#fit');
  await p.getByText('se ejecuta como administrador').waitFor();
  await p.click('#folder');
  assert.equal((await p.desk('asked')).title, 'Guardar las capturas en');
  await p.click('#update');
  assert.deepEqual(await fits(), []);
  await p.shot('update');
  await p.click('.base-main');
  await p.waitForFunction(() => window.desk.opened === 'https://github.com/alejandrodeveloper7/FrameFit/releases/latest');
  await p.click('#update'); await p.getByText('Saltar esta versión').click();
  assert.equal(await p.locator('#update').isHidden(), true);
}, [MAIN], null, [], '0.3.0');

await browser.close(); server.close();
process.exit(failed ? 1 : 0);
