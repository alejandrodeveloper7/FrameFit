// UI state and DOM. Geometry lives in layout.js, everything about Windows behind host.js.
import * as host from './host.js';
import {
  LAYOUTS, PRESETS, cell, centered, fileName, frameProblem, monitorAt, overlaps, parseSize, rgb, same, sizeKey, sizeText, validSide,
} from './layout.js';

const $ = (id) => document.getElementById(id);
const STORE = 'framefit';
const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();

const S = {
  area: null, monitors: [], windows: [], selected: null, placed: new Set(), undo: null, shot: null,
  sizes: saved.sizes || PRESETS, visible: true, gap: saved.gap || 0, background: saved.background || 'transparent',
  color: saved.color || '#7d8cff', toFile: saved.toFile ?? true, toClipboard: saved.toClipboard ?? true, folder: saved.folder || null,
};

function store() {
  const { area, sizes, gap, background, color, toFile, toClipboard, folder } = S;
  localStorage.setItem(STORE, JSON.stringify({ area, sizes, gap, background, color, toFile, toClipboard, folder }));
}

/** Text of one of the note lines; empty hides it. */
function note(id, text, ok = false) {
  const el = $(id);
  el.textContent = text;
  el.hidden = !text;
  el.classList.toggle('ok', ok);
}

/** Whole number typed in a field, or null. Marks wrong ones. */
function read(id, valid) {
  const text = $(id).value.trim(), n = Number(text);
  const ok = text !== '' && Number.isInteger(n) && valid(n);
  $(id).classList.toggle('bad', !ok);
  return ok ? n : null;
}
function write(id, value) { $(id).value = value; $(id).classList.remove('bad'); }

// ---- frame ----
const rects = () => S.monitors.map((m) => m.rect);

function showArea() {
  for (const k of ['x', 'y', 'w', 'h']) if (document.activeElement !== $(k)) write(k, S.area[k]);
  const i = monitorAt(S.area, rects());
  $('screen').value = i;
  note('frame-note', frameProblem(S.area, S.monitors[i].rect));
  drawSizes();
  drawWindows();
}

async function setArea(area) {
  S.area = area;
  showArea();
  store();
  await host.setArea(area).catch((e) => note('frame-note', String(e)));
}

/** New size around the same middle, so a centered frame stays centered. */
function resizeArea({ w, h }) {
  const { x, y, w: ow, h: oh } = S.area;
  return setArea({ x: x + Math.floor((ow - w) / 2), y: y + Math.floor((oh - h) / 2), w, h });
}

function drawSizes() {
  const key = sizeKey(S.area), known = S.sizes.includes(key);
  const options = S.sizes.map((s) => new Option(sizeText(parseSize(s)), s));
  if (!known) options.unshift(new Option('Saved sizes', ''));
  $('preset').replaceChildren(...options);
  $('preset').value = known ? key : '';
  $('save-size').disabled = known;
  $('drop-size').disabled = !known;
}

function typedSize() {
  const w = read('w', validSide), h = read('h', validSide);
  if (w && h && (w !== S.area.w || h !== S.area.h)) resizeArea({ w, h });
}
function typedPosition() {
  const near = (n) => Math.abs(n) < 100000;
  const x = read('x', near), y = read('y', near);
  if (x !== null && y !== null && (x !== S.area.x || y !== S.area.y)) setArea({ ...S.area, x, y });
}

/** Number fields apply on Enter, on leaving, and with the up and down arrows (Shift: 10). */
function numberField(id, apply) {
  $(id).addEventListener('change', apply);
  $(id).addEventListener('focus', () => $(id).select());
  $(id).addEventListener('keydown', (e) => {
    const d = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    $(id).value = (Number($(id).value) || 0) + d * (e.shiftKey ? 10 : 1);
    apply();
  });
}

// ---- windows ----
const selected = () => S.windows.find((w) => w.id === S.selected);
/** Windows put in the frame that are still there. They are the ones kept with a background other than the screen. */
const inFrame = () => S.windows.filter((w) => S.placed.has(w.id) && !w.minimized && overlaps(w.rect, S.area));

function drawWindows() {
  const placed = new Set(inFrame().map((w) => w.id));
  $('windows').replaceChildren(...S.windows.map((w) => {
    const row = document.createElement('div'), title = document.createElement('div'), sub = document.createElement('div');
    row.className = 'win';
    row.classList.toggle('on', w.id === S.selected);
    row.classList.toggle('placed', placed.has(w.id));
    row.classList.toggle('off', w.minimized);
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', w.id === S.selected);
    row.dataset.id = w.id;
    row.title = w.title;
    title.textContent = w.title;
    sub.className = 'sub';
    sub.textContent = [w.app, w.minimized ? 'minimized' : sizeText(w.rect), placed.has(w.id) && 'in frame'].filter(Boolean).join(' · ');
    row.append(title, sub);
    return row;
  }));
  if (!S.windows.length) $('windows').innerHTML = '<div class="empty">No open windows</div>';
  const none = !selected();
  for (const b of [$('fit'), $('apply'), ...$('layouts').children]) b.disabled = none;
  $('undo').disabled = !S.undo;
}

async function refresh() {
  const list = await host.listWindows();
  if (JSON.stringify(list) === JSON.stringify(S.windows)) return;
  S.windows = list;
  if (!selected()) S.selected = null;
  drawWindows();
}

async function place(target, id = S.selected, undoing = false) {
  try {
    const { rect, before } = await host.placeWindow(id, target);
    S.undo = undoing ? null : { id, rect: before };
    if (undoing) S.placed.delete(id); else S.placed.add(id);
    if (same(rect, target)) note('window-note', undoing ? '' : `Exactly ${sizeText(rect)}`, true);
    else if (rect.w === target.w && rect.h === target.h) note('window-note', 'Right size, but the app moved itself');
    else note('window-note', `The app only allows ${sizeText(rect)}`);
  } catch (e) { note('window-note', String(e)); }
  await refresh();
  drawWindows();
}

function placeLayout(name) {
  const to = cell(S.area, name, S.gap);
  if (to.w < 1 || to.h < 1) note('window-note', 'The gap leaves no room for the window');
  else return place(to);
}

function fillExact() {
  const w = selected();
  if (!w) return;
  write('ew', w.rect.w); write('eh', w.rect.h);
  write('ex', w.rect.x - S.area.x); write('ey', w.rect.y - S.area.y);
}

// ---- capture ----
function drawCapture() {
  for (const b of $('background').children) {
    b.classList.toggle('on', b.dataset.bg === S.background);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', b.dataset.bg === S.background);
  }
  $('color').hidden = S.background !== 'color';
  $('color').value = S.color;
  $('to-file').checked = S.toFile;
  $('to-clipboard').checked = S.toClipboard;
  $('folder').hidden = !S.toFile;
  $('folder').textContent = S.folder?.split(/[\\/]/).filter(Boolean).pop() || 'Choose folder';
  $('folder').title = `${S.folder || ''}\nClick to change`;
  $('capture').disabled = !S.toFile && !S.toClipboard;
}

let capturing = false;
async function capture() {
  if (capturing || $('capture').disabled) return;
  capturing = true;
  note('capture-note', '');
  try {
    await refresh();
    if (S.toFile && !S.folder) await chooseFolder();
    if (S.toFile && !S.folder) return;
    const placed = inFrame().map((w) => w.id);
    // Without a fitted window there is nothing to cut out: capture the screen as it is.
    const plain = !placed.length && S.background !== 'screen';
    const shot = await host.captureFrame({
      placed, background: plain ? 'screen' : S.background, color: rgb(S.color),
      folder: S.toFile ? S.folder : null, name: fileName(new Date(), S.area), copy: S.toClipboard,
    });
    S.shot = shot;
    const old = $('thumb').src;
    $('thumb').src = URL.createObjectURL(new Blob([await host.preview()], { type: 'image/png' }));
    if (old.startsWith('blob:')) URL.revokeObjectURL(old);
    $('result-size').textContent = sizeText(shot);
    $('result-text').textContent = [shot.path && 'Saved', shot.copied && 'Copied'].filter(Boolean).join(' · ');
    $('reveal').hidden = !shot.path;
    $('result').hidden = false;
    if (plain) note('capture-note', 'No window fitted to the frame, so the background stayed');
  } catch (e) { note('capture-note', String(e)); } finally { capturing = false; }
}

async function chooseFolder() {
  const f = await host.pickFolder(S.folder || undefined);
  if (f) { S.folder = f; store(); drawCapture(); }
}

// ---- wiring ----
function wire() {
  numberField('w', typedSize); numberField('h', typedSize);
  numberField('x', typedPosition); numberField('y', typedPosition);
  for (const id of ['w', 'h']) $(id).addEventListener('paste', (e) => { // "2880x1800" pasted in either field
    const size = parseSize(e.clipboardData.getData('text'));
    if (!size) return;
    e.preventDefault();
    write('w', size.w); write('h', size.h);
    typedSize();
  });
  $('swap').onclick = () => resizeArea({ w: S.area.h, h: S.area.w });
  $('preset').onchange = (e) => { const s = parseSize(e.target.value); if (s) resizeArea(s); };
  $('save-size').onclick = () => { S.sizes = [sizeKey(S.area), ...S.sizes]; store(); drawSizes(); };
  $('drop-size').onclick = () => { S.sizes = S.sizes.filter((s) => s !== sizeKey(S.area)); store(); drawSizes(); };
  $('center').onclick = () => setArea(centered(S.area, rects()[monitorAt(S.area, rects())]));
  $('screen').onchange = (e) => setArea(centered(S.area, rects()[+e.target.value]));
  $('visible').onchange = (e) => { S.visible = e.target.checked; host.showFrame(S.visible); };

  for (const [key, l] of Object.entries(LAYOUTS)) {
    if (key === 'full') continue; // that is the "Fit to frame" button
    const b = document.createElement('button'), i = document.createElement('i');
    const at = [l.r, 2 - l.c - l.cs, 2 - l.r - l.rs, l.c].map((n) => `${n * 50}%`).join(' ');
    i.style.setProperty('--at', at);
    b.title = l.name;
    b.setAttribute('aria-label', l.name);
    b.onclick = () => placeLayout(key);
    b.append(i);
    $('layouts').append(b);
  }
  $('fit').onclick = () => placeLayout('full');
  $('undo').onclick = () => place(S.undo.rect, S.undo.id, true);
  $('windows').onclick = (e) => {
    const row = e.target.closest('.win');
    if (!row) return;
    S.selected = +row.dataset.id;
    note('window-note', '');
    drawWindows();
    fillExact();
  };
  $('windows').ondblclick = () => { if (selected()) placeLayout('full'); };
  numberField('gap', () => { const n = read('gap', (v) => v >= 0 && v <= 2000); if (n !== null) { S.gap = n; store(); } });
  $('exact-toggle').onclick = () => {
    const open = $('exact').hidden;
    $('exact').hidden = !open;
    $('exact-toggle').setAttribute('aria-expanded', open);
    fillExact();
  };
  $('exact').onsubmit = (e) => {
    e.preventDefault();
    const near = (n) => Math.abs(n) < 50000;
    const [w, h, x, y] = [read('ew', validSide), read('eh', validSide), read('ex', near), read('ey', near)];
    if ([w, h, x, y].includes(null) || !selected()) return;
    place({ x: S.area.x + x, y: S.area.y + y, w, h });
  };

  $('background').onclick = (e) => { const bg = e.target.dataset.bg; if (bg) { S.background = bg; store(); drawCapture(); } };
  $('color').oninput = (e) => { S.color = e.target.value; store(); };
  $('to-file').onchange = (e) => { S.toFile = e.target.checked; store(); drawCapture(); };
  $('to-clipboard').onchange = (e) => { S.toClipboard = e.target.checked; store(); drawCapture(); };
  $('folder').onclick = chooseFolder;
  $('capture').onclick = capture;
  $('reveal').onclick = () => host.reveal(S.shot.path).catch((e) => note('capture-note', String(e)));
  host.onHotkey(capture);
  host.onFrameMoved((area) => { S.area = area; showArea(); store(); });
}

async function start() {
  wire();
  const info = await host.desktopInfo();
  S.monitors = info.monitors;
  S.folder ||= info.pictures;
  $('keys').hidden = !info.hotkey;
  $('screen').replaceChildren(...S.monitors.map((m, i) =>
    new Option(`Screen ${i + 1}${m.primary ? ' (main)' : ''} · ${sizeText(m.rect)} · ${Math.round(m.scale * 100)}%`, i)));
  $('screen').hidden = S.monitors.length < 2;
  write('gap', S.gap);
  drawCapture();
  // Last frame if its screen is still there; else a centered one that fits.
  const main = rects()[0];
  const kept = saved.area && rects().some((m) => overlaps(saved.area, m)) ? saved.area : null;
  const first = S.sizes.map(parseSize).find((s) => s && s.w < main.w && s.h < main.h) || { w: Math.min(main.w, 800), h: Math.min(main.h, 600) };
  await setArea(kept || centered(first, main));
  await host.showFrame(true);
  await refresh();
  setInterval(() => { if (!document.hidden && !capturing) refresh().catch(() => {}); }, 1000);
}
start().catch((e) => note('capture-note', String(e)));
