// Draws docs/hero.gif: a window is fitted to the frame and captured, then three of them become a collage.
//   NODE_PATH=$(npm root -g) node scripts/readme-hero.mjs <ClipForge's scripts/demo/scene.js> <MapForge picture> <BuildLens picture> [stills folder]
// Needs Playwright and ffmpeg. One window plays ClipForge's demo game; the other two show README screenshots.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const [game, map, build, stills] = process.argv.slice(2);
const FPS = 20, SECONDS = 8.5, STILLS = [0, 1.6, 2.2, 2.7, 3.2, 4.05, 4.5, 5.2, 5.9, 6.6];

/** Runs in the page. Returns paint(t), t in seconds; the loop starts on the finished picture. */
async function scene(sources, seconds) {
  const W = 1200, H = 450, canvas = document.querySelector('canvas'), g = canvas.getContext('2d');
  const FONT = '"Inter", "Segoe UI", sans-serif', ACCENT = '#7d8cff', OK = '#6fd3a0';
  g.imageSmoothingQuality = 'high';

  // Windows: picture, and the part of it shown (center and width, 0 to 1) in each state.
  const load = async (src, name, views) => {
    const img = new Image(); img.src = src; await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 1200, height: Math.round(1200 * img.height / img.width) });
    const q = c.getContext('2d'); q.imageSmoothingQuality = 'high'; q.drawImage(img, 0, 0, c.width, c.height);
    return { name, pic: c, views };
  };
  // The game keeps playing; `play` moves it to a moment of the loop.
  const { scene: drawGame } = await import(sources[0]);
  const game = { name: 'Robot Run', pic: Object.assign(document.createElement('canvas'), { width: 1280, height: 720 }), views: [[.5, .5, 1], [.5, .5, 1], [.46, .5, .6]] };
  const play = (t) => drawGame(game.pic.getContext('2d'), 5 + (t < 1.25 ? t + seconds : t));
  const [map, build] = await Promise.all([
    load(sources[1], 'MapForge', [[.5, .5, 1], [.5, .5, 1], [.36, .505, .5]]),
    load(sources[2], 'BuildLens', [[.5, .5, 1], [.5, .5, 1], [.3, .2, .62]]),
  ]);

  const all = [game, map, build];

  const STAGE = { x: 24, y: 24, w: 800, h: 402 }, F = { x: 190, y: 62, w: 480, h: 300 }, GAP = 12;
  const half = (F.w - 3 * GAP) / 2, quarter = (F.h - 3 * GAP) / 2;
  const CELLS = [
    { x: F.x + GAP, y: F.y + GAP, w: half, h: F.h - 2 * GAP },
    { x: F.x + 2 * GAP + half, y: F.y + GAP, w: half, h: quarter },
    { x: F.x + 2 * GAP + half, y: F.y + 2 * GAP + quarter, w: half, h: quarter },
  ];
  const LOOSE = [{ x: 252, y: 108, w: 318, h: 226 }, { x: 556, y: 52, w: 244, h: 166 }, { x: 46, y: 214, w: 250, h: 164 }];
  const SLOTS = [{ x: 888, y: 24, w: 288, h: 180 }, { x: 888, y: 238, w: 288, h: 180 }].map((s) => ({ ...s, w: 272, h: 170 }));
  const BUTTONS = [{ x: 302, y: 378, w: 124, h: 32, text: 'Fit to frame' }, { x: 434, y: 378, w: 124, h: 32, text: 'Capture' }];

  const clamp = (v) => Math.min(1, Math.max(0, v));
  const at = (t, a, b) => clamp((t - a) / (b - a));
  const ease = (v) => 1 - (1 - v) ** 3;
  const smooth = (v) => v * v * (3 - 2 * v);
  const back = (v) => 1 + 2.2 * (v - 1) ** 3 + 1.2 * (v - 1) ** 2; // small overshoot, for things that land
  const mix = (a, b, k) => a + (b - a) * k;
  const mixRect = (a, b, k) => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), w: mix(a.w, b.w, k), h: mix(a.h, b.h, k) });
  const box = (c, r, radius) => { c.beginPath(); c.roundRect(r.x, r.y, r.w, r.h, radius); };
  const write = (c, s, x, y, size, color, weight = 600, align = 'left') => {
    c.fillStyle = color; c.font = `${weight} ${size}px ${FONT}`; c.textAlign = align; c.fillText(s, x, y);
  };

  const drawWindow = (c, win, r, view, shadow = 1) => {
    const bar = 19;
    if (shadow) {
      c.save(); c.shadowColor = `rgba(0,0,0,${.5 * shadow})`; c.shadowBlur = 22; c.shadowOffsetY = 8;
      c.fillStyle = '#202229'; box(c, r, 7); c.fill(); c.restore();
    }
    c.save(); box(c, r, 7); c.clip();
    c.fillStyle = '#20222b'; c.fillRect(r.x, r.y, r.w, bar);
    write(c, win.name, r.x + 9, r.y + 13.5, 10, '#c9ccd6', 500);
    c.strokeStyle = '#9a9eab'; c.lineWidth = 1;
    const X = r.x + r.w - 13, Y = r.y + 9.5;
    c.beginPath(); c.moveTo(X - 3, Y - 3); c.lineTo(X + 3, Y + 3); c.moveTo(X + 3, Y - 3); c.lineTo(X - 3, Y + 3);
    c.moveTo(X - 35, Y); c.lineTo(X - 29, Y); c.rect(X - 19, Y - 3, 6, 6); c.stroke();
    const { width: pw, height: ph } = win.pic, a = r.w / (r.h - bar);
    let sw = view[2] * pw, sh = sw / a;
    if (sh > ph) { sh = ph; sw = sh * a; }
    const sx = Math.min(pw - sw, Math.max(0, view[0] * pw - sw / 2)), sy = Math.min(ph - sh, Math.max(0, view[1] * ph - sh / 2));
    c.drawImage(win.pic, sx, sy, sw, sh, r.x, r.y + bar, r.w, r.h - bar);
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,.13)'; c.lineWidth = 1; box(c, { x: r.x + .5, y: r.y + .5, w: r.w - 1, h: r.h - 1 }, 7); c.stroke();
  };

  // The two captures, drawn once at double size.
  const shot = (paint) => {
    const s = Object.assign(document.createElement('canvas'), { width: F.w * 2, height: F.h * 2 }), c = s.getContext('2d');
    c.imageSmoothingQuality = 'high'; c.scale(2, 2); c.translate(-F.x, -F.y); paint(c); return s;
  };
  const collageBack = (c) => {
    c.fillStyle = '#f2916b'; c.fillRect(F.x, F.y, F.w, F.h);
  };
  const SHOTS = [
    shot((c) => { play(3); drawWindow(c, game, F, game.views[1], 0); }),
    shot((c) => { play(5.5); collageBack(c); all.forEach((w, i) => drawWindow(c, w, CELLS[i], w.views[2])); }),
  ];

  const wall = Object.assign(document.createElement('canvas'), { width: W, height: H });
  {
    const c = wall.getContext('2d');
    c.fillStyle = '#121318'; c.fillRect(0, 0, W, H);
    c.save(); box(c, STAGE, 12); c.clip();
    c.fillStyle = '#1b1f38'; c.fillRect(0, 0, W, H);
    for (const [x, y, r, color] of [[120, 20, 430, '#34408a'], [760, 430, 400, '#7a3874']]) {
      const b = c.createRadialGradient(x, y, 0, x, y, r); b.addColorStop(0, color); b.addColorStop(1, color + '00');
      c.fillStyle = b; c.fillRect(0, 0, W, H);
    }
    c.restore();
  }

  const pointer = (x, y, down) => {
    g.save(); g.translate(x, y); g.scale(down ? .88 : 1, down ? .88 : 1);
    g.beginPath(); [[0, 0], [0, 19], [4.6, 15], [7.8, 22], [11, 20.6], [7.9, 13.8], [14, 13.4]].forEach(([a, b]) => g.lineTo(a, b)); g.closePath();
    g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 5; g.fillStyle = '#fff'; g.fill(); g.shadowColor = 'transparent';
    g.strokeStyle = '#121318'; g.lineWidth = 1.4; g.stroke(); g.restore();
  };
  const sizeOf = (r) => `${Math.round(r.w * 6)} × ${Math.round(r.h * 6)}`; // F is 480 × 300 here: one unit is 6 pixels

  const CLICKS = [[1.95, 0], [2.95, 1], [5.45, 1]]; // time, button
  const SECOND = 3.95;

  const paint = (t) => {
    play(t);
    const fresh = smooth(at(t, .9, 1.25)); // 0 while the finished picture of the last round is still there
    const old = t < 1.25;
    g.globalAlpha = 1; g.drawImage(wall, 0, 0);

    const frame = old ? 1 - fresh : ease(at(t, 1.3, 1.8));
    const fit = back(at(t, 2, 2.5)), place = (i) => back(at(t, SECOND + i * .16, SECOND + .55 + i * .16));
    const color = old ? 1 - fresh : smooth(at(t, SECOND, SECOND + .4));

    const windows = (first) => {
      if (color > 0 && (first || t > 2)) { g.save(); g.globalAlpha *= first ? 1 : color; collageBack(g); g.restore(); }
      for (const i of [2, 1, 0]) {
        const w = all[i], k = first ? 1 : place(i);
        const from = i === 0 ? mixRect(LOOSE[0], F, fit) : LOOSE[i], v = clamp(k);
        drawWindow(g, w, mixRect(from, CELLS[i], k), w.views[1].map((n, j) => mix(n, w.views[2][j], v)));
      }
    };
    g.save(); box(g, STAGE, 12); g.clip();
    if (old) {
      if (fresh > 0) for (const i of [2, 1, 0]) drawWindow(g, all[i], LOOSE[i], all[i].views[1]);
      g.globalAlpha = 1 - fresh; windows(true); g.globalAlpha = 1;
    } else {
      windows(false);
    }

    // The frame, growing from its center, with its size.
    if (frame > 0) {
      g.globalAlpha = old ? frame : clamp(frame * 3);
      const k = old ? 1 : mix(.25, 1, frame), r = { x: F.x + F.w * (1 - k) / 2, y: F.y + F.h * (1 - k) / 2, w: F.w * k, h: F.h * k };
      g.strokeStyle = ACCENT; g.lineWidth = 3; g.strokeRect(r.x - 1.5, r.y - 1.5, r.w + 3, r.h + 3);
      g.fillStyle = ACCENT; g.fillRect(r.x - 3, r.y - 26, 112, 24);
      write(g, sizeOf(r), r.x + 53, r.y - 9, 13.5, '#121318', 700, 'center');
      g.globalAlpha = 1;
    }
    // Size of the loose window, until it matches.
    const chip = old ? 0 : at(t, 1.4, 1.6) * (1 - at(t, 3.05, 3.2));
    if (chip > 0) {
      const r = mixRect(LOOSE[0], F, fit), done = t >= 2.5, text = (done ? '✓ ' : '') + sizeOf(done ? F : r);
      g.globalAlpha = chip;
      const w = 124, x = r.x + r.w / 2 - w / 2, y = r.y + r.h - 44;
      g.fillStyle = done ? OK : 'rgba(18,19,24,.88)'; box(g, { x, y, w, h: 28 }, 14); g.fill();
      write(g, text, x + w / 2, y + 19, 13.5, done ? '#121318' : '#e7e8ec', 700, 'center');
      g.globalAlpha = 1;
    }
    // Buttons and pointer.
    const pressed = (b) => CLICKS.some(([c, i]) => i === b && t >= c - .06 && t < c + .14);
    BUTTONS.forEach((b, i) => {
      const p = pressed(i), r = p ? { x: b.x + 2, y: b.y + 1, w: b.w - 4, h: b.h - 2 } : b;
      g.fillStyle = p ? '#8f9cff' : '#5a6bf0'; box(g, r, 7); g.fill();
      write(g, b.text, b.x + b.w / 2, b.y + 21, 13, '#fff', 600, 'center');
    });
    const REST = [628, 396], spot = (i) => [BUTTONS[i].x + BUTTONS[i].w - 26, BUTTONS[i].y + 16];
    let p = REST;
    for (const [from, to, a, b] of [[REST, spot(0), 1.45, 1.88], [spot(0), spot(1), 2.5, 2.85], [spot(1), REST, 3.3, 3.7], [REST, spot(1), 5, 5.35], [spot(1), REST, 5.9, 6.3]]) {
      if (t >= a) { const k = smooth(at(t, a, b)); p = [mix(from[0], to[0], k), mix(from[1], to[1], k)]; }
    }
    pointer(p[0], p[1], pressed(0) || pressed(1));
    // Shutter.
    for (const c of [3, 5.5]) {
      const f = t >= c ? 1 - at(t, c, c + .28) : 0;
      if (f > 0) { g.globalAlpha = f * .85; g.fillStyle = '#fff'; g.fillRect(F.x, F.y, F.w, F.h); g.globalAlpha = 1; }
    }
    g.restore();

    // Results.
    SLOTS.forEach((s, i) => {
      const start = [3.05, 5.55][i], k = old ? 1 : smooth(at(t, start, start + .55)), shown = old ? 1 - fresh : k;
      if (shown < 1) { g.strokeStyle = '#353945'; g.lineWidth = 1.5; g.setLineDash([6, 5]); box(g, s, 7); g.stroke(); g.setLineDash([]); }
      write(g, ['Pixel-exact screenshot', 'Collage in one shot'][i], s.x + s.w / 2, s.y + s.h + 24, 14.5, shown >= 1 || (old && fresh < 1) ? '#e7e8ec' : '#7a7f90', 600, 'center');
      if (shown > 0) {
        const r = old ? s : mixRect(F, s, k);
        g.save(); g.globalAlpha = old ? 1 - fresh : 1;
        g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = old || k === 1 ? 0 : 26;
        g.drawImage(SHOTS[i], r.x, r.y, r.w, r.h); g.restore();
      }
    });
  };
  await document.fonts.ready;
  paint(0);
  return paint;
}

const picture = (p) => `data:image/png;base64,${readFileSync(p).toString('base64')}`;
const dir = mkdtempSync(join(tmpdir(), 'framefit-hero-')), video = join(dir, 'hero.mkv');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent('<canvas width=1200 height=450></canvas>');
  const module = 'data:text/javascript;base64,' + readFileSync(game).toString('base64');
  await page.evaluate(async ([code, sources, s]) => { window.paint = await eval(`(${code})`)(sources, s); }, [scene.toString(), [module, picture(map), picture(build)], SECONDS]);
  const frame = async (t) => Buffer.from((await page.evaluate((t) => { window.paint(t); return document.querySelector('canvas').toDataURL('image/jpeg', .97); }, t)).split(',')[1], 'base64');
  if (stills) for (const t of STILLS) writeFileSync(join(stills, `t${t.toFixed(2)}.jpg`), await frame(t));
  else {
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-c:v', 'ffv1', video], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let i = 0; i < SECONDS * FPS; i++) if (!ff.stdin.write(await frame(i / FPS))) await new Promise((r) => ff.stdin.once('drain', r));
    ff.stdin.end();
    await new Promise((r) => ff.on('close', r));
    const out = fileURLToPath(new URL('../docs/hero.gif', import.meta.url));
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vf', 'split[a][b];[a]palettegen=max_colors=255:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle', out], { stdio: 'inherit' });
    if (r.status) throw new Error('ffmpeg failed');
  }
} finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
