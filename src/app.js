// UI state and DOM. Geometry lives in layout.js, everything about Windows behind host.js.
import * as host from './host.js';
import { wireBase } from './common/dialog.js';
import { DEFAULT_SHORTCUT, NO_SHORTCUT, shortcutOf } from './keys.js';
import {
  LAYOUTS, PRESETS, cell, centered, fileName, frameProblem, monitorAt, overlaps, parseSize, rgb, same, sizeKey, sizeText, validSide,
} from './layout.js';
import { base, failText, onBaseChange, t } from './setup.js';

const $ = (id) => document.getElementById(id);
const STORE = 'framefit';
const saved = (() => { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; } })();

const S = {
  // placed: window id → fitted by its inside only. undo: {id, rect, inside}
  area: null, monitors: [], windows: [], selected: null, placed: new Map(), undo: null, shot: null,
  sizes: saved.sizes || PRESETS, visible: true, gap: saved.gap || 0, background: saved.background || 'transparent',
  color: saved.color || '#7d8cff', toFile: saved.toFile ?? true, toClipboard: saved.toClipboard ?? true, folder: saved.folder || null,
  inside: saved.inside || false, shortcut: saved.shortcut || DEFAULT_SHORTCUT,
};

function store() {
  const { area, sizes, gap, background, color, toFile, toClipboard, folder, inside, shortcut } = S;
  localStorage.setItem(STORE, JSON.stringify({ area, sizes, gap, background, color, toFile, toClipboard, folder, inside, shortcut }));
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
  const problem = frameProblem(S.area, S.monitors[i].rect);
  note('frame-note', problem ? t(...problem) : '');
  drawSizes();
  drawWindows();
}

async function setArea(area) {
  S.area = area;
  showArea();
  store();
  await host.setArea(area).catch((e) => note('frame-note', failText(e)));
}

/** New size around the same middle, so a centered frame stays centered. */
function resizeArea({ w, h }) {
  const { x, y, w: ow, h: oh } = S.area;
  return setArea({ x: x + Math.floor((ow - w) / 2), y: y + Math.floor((oh - h) / 2), w, h });
}

function drawSizes() {
  const key = sizeKey(S.area), known = S.sizes.includes(key);
  const options = S.sizes.map((s) => new Option(sizeText(parseSize(s)), s));
  if (!known) options.unshift(new Option(t('sizes'), ''));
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
/** What counts as the window now: all of it, or its inside. */
const measured = (w) => (S.inside ? w.inner : w.rect);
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
    sub.textContent = [w.app, w.minimized ? t('minimized') : sizeText(measured(w)), placed.has(w.id) && t('inFrame')].filter(Boolean).join(' · ');
    row.append(title, sub);
    return row;
  }));
  if (!S.windows.length) {
    const empty = Object.assign(document.createElement('div'), { className: 'empty', textContent: t('noWindows') });
    $('windows').replaceChildren(empty);
  }
  const none = !selected();
  for (const b of [$('fit'), $('apply')]) b.disabled = none;
  // Side by side, the title bar of one window would cover the next one.
  for (const b of $('layouts').children) b.disabled = none || S.inside;
  $('gap').disabled = S.inside;
  $('undo').disabled = !S.undo;
}

async function refresh() {
  const list = await host.listWindows();
  if (JSON.stringify(list) === JSON.stringify(S.windows)) return;
  S.windows = list;
  if (!selected()) S.selected = null;
  drawWindows();
}

async function place(target, id = S.selected, inside = S.inside, undoing = false) {
  try {
    const { rect, before } = await host.placeWindow(id, target, inside);
    S.undo = undoing ? null : { id, rect: before, inside };
    if (undoing) S.placed.delete(id); else S.placed.set(id, inside);
    if (same(rect, target)) note('window-note', undoing ? '' : t('fitted', sizeText(rect)), true);
    else if (rect.w === target.w && rect.h === target.h) note('window-note', t('movedItself'));
    else note('window-note', t('onlyAllows', sizeText(rect)));
    await refresh();
    const w = S.windows.find((o) => o.id === id);
    if (inside && !undoing && w && w.inner.y - w.rect.y < 8) note('window-note', t('ownBar'));
  } catch (e) { note('window-note', failText(e)); await refresh(); }
  drawWindows();
}

function placeLayout(name) {
  const to = cell(S.area, name, S.inside ? 0 : S.gap);
  if (to.w < 1 || to.h < 1) note('window-note', t('gapTooBig'));
  else return place(to);
}

function fillExact() {
  const w = selected();
  if (!w) return;
  const r = measured(w);
  write('ew', r.w); write('eh', r.h);
  write('ex', r.x - S.area.x); write('ey', r.y - S.area.y);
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
  $('folder').textContent = S.folder?.split(/[\\/]/).filter(Boolean).pop() || t('chooseFolder');
  $('folder').title = t('folderTip', S.folder || '');
  $('capture').disabled = !S.toFile && !S.toClipboard;
}

function drawResult() {
  if (!S.shot) return;
  $('result-size').textContent = sizeText(S.shot);
  $('result-text').textContent = [S.shot.path && t('saved'), S.shot.copied && t('copied')].filter(Boolean).join(' · ');
  $('reveal').hidden = !S.shot.path;
  $('result').hidden = false;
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
      placed, inside: placed.filter((id) => S.placed.get(id)), background: plain ? 'screen' : S.background, color: rgb(S.color),
      folder: S.toFile ? S.folder : null, name: fileName(new Date(), S.area), copy: S.toClipboard,
    });
    S.shot = shot;
    const old = $('thumb').src;
    $('thumb').src = URL.createObjectURL(new Blob([await host.preview()], { type: 'image/png' }));
    if (old.startsWith('blob:')) URL.revokeObjectURL(old);
    drawResult();
    if (plain) note('capture-note', t('plain'));
  } catch (e) { note('capture-note', failText(e)); } finally { capturing = false; }
}

async function chooseFolder() {
  const f = await host.pickFolder(S.folder || undefined, t('saveIn'));
  if (f) { S.folder = f; store(); drawCapture(); }
}

// ---- shortcut ----
let recording = false;
async function useShortcut(s) {
  const ok = await host.setHotkey(s);
  if (ok) { S.shortcut = s; store(); }
  return ok;
}
function drawShortcut() {
  $('shortcut').textContent = recording ? t('pressKeys') : S.shortcut.text || t('setShortcut');
  $('shortcut').classList.toggle('busy', recording);
}
/** Listen for the next key combination. The current one is released, or pressing it would capture. */
async function record() {
  if (recording) return;
  recording = true;
  note('capture-note', '');
  drawShortcut();
  const before = S.shortcut;
  await host.setHotkey(NO_SHORTCUT);
  const end = async (chosen) => {
    removeEventListener('keydown', onKey, true); removeEventListener('keyup', onKey, true); removeEventListener('blur', cancel);
    recording = false;
    if (!(await useShortcut(chosen))) {
      note('capture-note', t('taken', chosen.text));
      if (chosen !== before) await host.setHotkey(before);
    }
    drawShortcut();
  };
  const cancel = () => end(before);
  const onKey = (e) => {
    if (e.type === 'keyup' && e.keyCode !== 44) return; // Print Screen only sends keyup
    e.preventDefault(); e.stopPropagation();
    if (e.repeat) return;
    const plain = !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey;
    if (plain && e.key === 'Escape') return cancel();
    if (plain && (e.key === 'Delete' || e.key === 'Backspace')) return end(NO_SHORTCUT);
    const s = shortcutOf(e);
    if (s) end(s);
  };
  addEventListener('keydown', onKey, true); addEventListener('keyup', onKey, true); addEventListener('blur', cancel);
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
    b.dataset.tTitle = b.dataset.tAriaLabel = `layout.${key}`;
    b.onclick = () => placeLayout(key);
    b.append(i);
    $('layouts').append(b);
  }
  $('fit').onclick = () => placeLayout('full');
  $('undo').onclick = () => place(S.undo.rect, S.undo.id, S.undo.inside, true);
  $('windows').onclick = (e) => {
    const row = e.target.closest('.win');
    if (!row) return;
    S.selected = +row.dataset.id;
    note('window-note', '');
    drawWindows();
    fillExact();
  };
  $('windows').ondblclick = () => { if (selected()) placeLayout('full'); };
  $('inside').onchange = (e) => { S.inside = e.target.checked; store(); note('window-note', ''); drawWindows(); fillExact(); };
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
  $('shortcut').onclick = record;
  $('reveal').onclick = () => host.reveal(S.shot.path).catch((e) => note('capture-note', failText(e)));
  host.onHotkey(capture);
  host.onFrameMoved((area) => { S.area = area; showArea(); store(); });
}

// ---- language and color ----
/** Everything with words that does not depend on the frame. */
function drawTexts() {
  base.localize();
  $('screen').replaceChildren(...S.monitors.map((m, i) =>
    new Option(`${t('screenN', i + 1, m.primary)} · ${sizeText(m.rect)} · ${Math.round(m.scale * 100)}%`, i)));
  drawCapture();
  drawResult();
  drawShortcut();
}
/** The frame on the desktop takes the color of the app. */
const showAccent = () => host.setAccent(rgb(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()));

async function start() {
  wire();
  const info = await host.desktopInfo();
  S.monitors = info.monitors;
  S.folder ||= info.pictures;
  $('screen').hidden = S.monitors.length < 2;
  write('gap', S.gap);
  $('inside').checked = S.inside;
  drawTexts();
  await showAccent();
  if (!(await useShortcut(S.shortcut))) note('capture-note', t('takenStart', S.shortcut.text));
  // Last frame if its screen is still there; else a centered one that fits.
  const main = rects()[0];
  const kept = saved.area && rects().some((m) => overlaps(saved.area, m)) ? saved.area : null;
  const first = S.sizes.map(parseSize).find((s) => s && s.w < main.w && s.h < main.h) || { w: Math.min(main.w, 800), h: Math.min(main.h, 600) };
  await setArea(kept || centered(first, main));
  await host.showFrame(true);
  await refresh();
  const showVersion = wireBase(base, { settings: $('settings'), update: $('update'), failed: (text) => note('capture-note', text) });
  onBaseChange((name) => {
    if (name === 'accent' || name === 'back') return showAccent();
    if (name !== 'lang') return;
    for (const id of ['window-note', 'capture-note']) note(id, '');
    drawTexts();
    showArea();
    showVersion();
  });
  setInterval(() => { if (!document.hidden && !capturing) refresh().catch(() => {}); }, 1000);
}
start().catch((e) => note('capture-note', failText(e)));
