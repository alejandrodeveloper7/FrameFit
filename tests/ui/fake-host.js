// A small fake Windows desktop behind window.__TAURI__, for the UI tests and the README picture.
// Runs in the page. `min`: smallest size an app accepts.
window.fakeDesktop = ({ monitors, windows, taken = [], version = '' }) => {
  const D = window.desk = { area: null, windows, shots: [], frame: false, listeners: {}, hotkey: null, folder: 'D:\\Shots', fail: null };
  // Title bar of `bar` pixels and a border of one.
  const inner = (r, bar) => ({ x: r.x + 1, y: r.y + bar, w: r.w - 2, h: r.h - bar - 1 });
  const cmds = {
    desktop_info: () => ({ monitors, area: { x: 0, y: 0, w: 0, h: 0 }, pictures: 'C:\\Users\\Me\\Pictures\\FrameFit' }),
    set_area: ({ area }) => { D.area = area; }, show_frame: ({ on }) => { D.frame = on; },
    list_windows: () => D.windows.map(({ min, bar = 30, ...w }) => structuredClone({ ...w, inner: inner(w.rect, bar) })),
    // `taken`: virtual keys other apps have.
    set_hotkey: ({ modifiers, key }) => { const ok = !taken.includes(key); D.hotkey = ok && key ? [modifiers, key] : null; return ok; },
    place_window: ({ id, area, inside }) => {
      const w = D.windows.find((o) => o.id === id), bar = w.bar ?? 30, seen = () => (inside ? inner(w.rect, bar) : w.rect), before = seen();
      if (inside) area = { x: area.x - 1, y: area.y - bar, w: area.w + 2, h: area.h + bar + 1 };
      if (w.admin) throw 'admin';
      w.rect = { ...area, w: Math.max(area.w, w.min || 0) }; w.minimized = false;
      return { rect: seen(), before };
    },
    capture_frame: (o) => {
      if (D.fail) throw D.fail;
      D.shots.push(o);
      return { w: D.area.w, h: D.area.h, path: o.folder && `${o.folder}\\${o.name}`, copied: o.copy };
    },
    preview: async () => {
      const c = document.createElement('canvas'); c.width = 16; c.height = 10;
      const g = c.getContext('2d'); g.fillStyle = '#7d8cff'; g.fillRect(1, 1, 14, 8);
      return (await new Promise((r) => c.toBlob(r))).arrayBuffer();
    },
    set_accent: ({ color }) => { D.accent = color; }, open_url: ({ url }) => { D.opened = url; },
    reveal: ({ path }) => { D.revealed = path; },
  };
  window.__TAURI__ = {
    core: { invoke: async (c, a) => cmds[c](a) },
    app: { getVersion: async () => version },
    dialog: { open: async (o) => { D.asked = o; return D.folder; } },
    event: { listen: async (n, f) => { D.listeners[n] = (payload) => f({ payload }); } },
  };
};
