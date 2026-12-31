# Architecture

```
src/index.html, styles.css
src/app.js      state S + DOM
  ├─ layout.js  pure: sizes, cells, centering, names
  ├─ keys.js    pure: keyboard event to shortcut
  ├─ setup.js   common base with the data of this app: t(), settings, new versions
  │    ├─ i18n.js   every text, English and Spanish
  │    └─ common/   shared by several apps, copied unchanged
  └─ host.js    Tauri calls and events
        │  IPC
src-tauri/src/main.rs        commands, panel window, portable data folder
src-tauri/native/            Win32, no Tauri
  ├─ geometry.rs             pure: Rect, coverage, invisible borders
  ├─ image.rs                pure: transparency, background, PNG, thumbnail
  ├─ desktop.rs              monitors, window list, place()
  ├─ overlay.rs              frame and backdrop windows, hotkey
  └─ capture.rs              grab, capture(), clipboard
```

## Flows
- **Frame:** `app.js` → `set_area` → `overlay::set_area`. Dragging or arrow keys on the frame go the other way:
  `Event::Moved` → `frame-moved` → `S.area`. The capture always uses the area stored in `overlay.rs`.
- **Fit:** `layout.cell` → `place_window` → `desktop::place`: restore, ask, measure, correct (up to 5 times). Returns
  the real rect and the previous one, for the note and for Undo.
- **Window list:** polled every second. `inFrame()` = windows placed by the user that still overlap the frame.
- **Capture:** activate the front placed window → exclude own windows (`Hidden`) → one shot, or two with the backdrop
  in black and white right behind the last placed window → `cut_out` → optional color → PNG → file and clipboard.

- **Color:** `--accent` (from the accent or the background color) → `showAccent()` → `set_accent` → the native frame is painted again.
- **New version:** `base.check()` → `api.github.com`, once a day at most → link in the title of the first card.

## Threads
Hotkeys belong to the thread that registers them, so `overlay::set_hotkey` sends a message to the frame window.
The frame and the backdrop are created in Tauri's `setup`, so its message loop serves them. Commands run on worker
threads and talk to them with `SetWindowPos` / `RedrawWindow`, which Windows forwards to the main thread. `STATE` is never
locked across a Win32 call.
