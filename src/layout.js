// Rectangles, layouts and names. Pure: no DOM, no Tauri. A rect is {x, y, w, h} in physical pixels of the desktop.

export const MAX_SIDE = 16384;

/** Sizes offered before the user saves any. */
export const PRESETS = ['2880x1800', '2560x1600', '1920x1080', '1600x900', '1280x800', '1280x720', '1080x1080'];

/** Column, columns taken, row, rows taken, in a grid of two by two. */
export const LAYOUTS = {
  full: { name: 'Whole frame', c: 0, cs: 2, r: 0, rs: 2 },
  left: { name: 'Left half', c: 0, cs: 1, r: 0, rs: 2 },
  right: { name: 'Right half', c: 1, cs: 1, r: 0, rs: 2 },
  top: { name: 'Top half', c: 0, cs: 2, r: 0, rs: 1 },
  bottom: { name: 'Bottom half', c: 0, cs: 2, r: 1, rs: 1 },
  topLeft: { name: 'Top left quarter', c: 0, cs: 1, r: 0, rs: 1 },
  topRight: { name: 'Top right quarter', c: 1, cs: 1, r: 0, rs: 1 },
  bottomLeft: { name: 'Bottom left quarter', c: 0, cs: 1, r: 1, rs: 1 },
  bottomRight: { name: 'Bottom right quarter', c: 1, cs: 1, r: 1, rs: 1 },
};

/** "2880x1800", "2880 × 1800", "2880, 1800" → {w, h}; null when it is not a size. */
export function parseSize(text) {
  const m = /^\s*(\d{1,5})\s*(?:[x×*,;]|\s)\s*(\d{1,5})\s*(?:px)?\s*$/i.exec(text);
  if (!m) return null;
  const [w, h] = [+m[1], +m[2]];
  return validSide(w) && validSide(h) ? { w, h } : null;
}
export const validSide = (n) => Number.isInteger(n) && n >= 1 && n <= MAX_SIDE;
export const sizeText = ({ w, h }) => `${w} × ${h}`;
export const sizeKey = ({ w, h }) => `${w}x${h}`;

export const same = (a, b) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
export const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const contains = (a, b) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;

/** A size in the middle of a monitor. */
export const centered = ({ w, h }, m) => ({ x: m.x + Math.floor((m.w - w) / 2), y: m.y + Math.floor((m.h - h) / 2), w, h });

/** Index of the monitor under the middle of the rect, or the nearest one. */
export function monitorAt(rect, monitors) {
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  const far = (m) => Math.hypot(Math.max(m.x - cx, 0, cx - m.x - m.w), Math.max(m.y - cy, 0, cy - m.y - m.h));
  let best = 0;
  monitors.forEach((m, i) => { if (far(m) < far(monitors[best])) best = i; });
  return best;
}

/** Why the frame cannot be captured on its monitor, or ''. */
export function frameProblem(area, monitor) {
  if (area.w > monitor.w || area.h > monitor.h) return `Bigger than this screen (${sizeText(monitor)})`;
  return contains(monitor, area) ? '' : 'Part of the frame is outside this screen';
}

/** Where a window goes for a layout. `gap` pixels are left around and between the cells; odd pixels go to the last cell. */
export function cell(area, layout, gap = 0) {
  const { c, cs, r, rs } = LAYOUTS[layout];
  const span = (start, total, from, n) => {
    if (n === 2) return [start + gap, total - 2 * gap];
    const first = Math.floor((total - 3 * gap) / 2);
    return from === 0 ? [start + gap, first] : [start + 2 * gap + first, total - 3 * gap - first];
  };
  const [x, w] = span(area.x, area.w, c, cs), [y, h] = span(area.y, area.h, r, rs);
  return { x, y, w, h };
}

/** File name of a capture: "FrameFit 2026-01-31 18.05.09 2880x1800.png". */
export function fileName(date, size) {
  const p = (n) => String(n).padStart(2, '0');
  const day = `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
  return `FrameFit ${day} ${p(date.getHours())}.${p(date.getMinutes())}.${p(date.getSeconds())} ${sizeKey(size)}.png`;
}

/** "#7d8cff" → [125, 140, 255] */
export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
