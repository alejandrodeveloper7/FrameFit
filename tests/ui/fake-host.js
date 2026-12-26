// A small fake Windows desktop behind window.__TAURI__, for the UI tests and the README picture.
// Runs in the page. `min`: smallest size an app accepts.
window.fakeDesktop = ({ monitors, windows, hotkey = true }) => {
  const D = window.desk = { area: null, windows, shots: [], frame: false, listeners: {}, folder: 'D:\\Shots', fail: null };
  const cmds = {
    desktop_info: () => ({ monitors, area: { x: 0, y: 0, w: 0, h: 0 }, hotkey, pictures: 'C:\\Users\\Me\\Pictures\\FrameFit' }),
    set_area: ({ area }) => { D.area = area; }, show_frame: ({ on }) => { D.frame = on; },
    list_windows: () => D.windows.map(({ min, ...w }) => structuredClone(w)),
    place_window: ({ id, area }) => {
      const w = D.windows.find((o) => o.id === id), before = w.rect;
      if (w.admin) throw 'That app runs as administrator, so Windows does not let FrameFit move it';
      w.rect = { ...area, w: Math.max(area.w, w.min || 0) }; w.minimized = false;
      return { rect: w.rect, before };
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
    reveal: ({ path }) => { D.revealed = path; },
  };
  window.__TAURI__ = {
    core: { invoke: async (c, a) => cmds[c](a) },
    dialog: { open: async () => D.folder },
    event: { listen: async (n, f) => { D.listeners[n] = (payload) => f({ payload }); } },
  };
};
