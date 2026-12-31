# Catalog – what exists (check here before creating anything)

Keep this in sync with the code, in the same commit.

## Dependencies
| Name | Version | Where | Why |
|---|---|---|---|
| tauri | 2 (`custom-protocol`) | main crate | Panel window, IPC |
| tauri-build | 2 | build | Codegen, Windows resources |
| tauri-plugin-dialog | 2 | main crate, `T.dialog` | Folder picker |
| serde | 1 | main crate | Command arguments and results |
| windows-sys | 0.61 | `native` | Win32 calls (already in Tauri's tree) |
| png | 0.18 | `native` | PNG output (already in Tauri's tree) |
| rcedit | v2.0.0 | CI only | FileDescription on the exe |

## Rust commands (`src-tauri/src/main.rs`)
| Command | Signature | Notes |
|---|---|---|
| `desktop_info` | `() → {monitors: [{rect, work, primary, scale}], area, pictures}` | Main monitor first |
| `set_area` | `(area)` | Sides 1 to 16384 |
| `show_frame` | `(on)` | |
| `list_windows` | `() → [{id, title, app, rect, inner, minimized}]` | Front to back, never our own; `inner` = without title bar and borders |
| `set_hotkey` | `(modifiers, key) → bool` | false = taken by another app; key 0 = none |
| `place_window` | `(id, area, inside) → {rect, before}` | `rect` = what it really became, in the same measure |
| `capture_frame` | `(placed, inside, background, color, folder, name, copy) → {w, h, path, copied}` | `folder: null` = do not save |
| `preview` | `() → PNG bytes` | Last capture, 560 px at most |
| `reveal` | `(path)` | Explorer with the file selected |
| `set_accent` | `(color: [r, g, b])` | Color of the frame |
| `open_url` | `(url)` | Browser; only pages under `REPO` |

Events: `frame-moved {x, y, w, h}`, `capture-hotkey`. Failures are "id" or "id detail" (D-014). Helpers: `sane`, `free_path`, `portable_data_dir`.

## Native crate (`src-tauri/native`)
| Module | Exports |
|---|---|
| `geometry` (pure) | `Rect` (`right`, `bottom`, `intersect`, `area`), `covered(r, monitors)`, `outer_for(want, outer, measured)` |
| `image` (pure) | `Image`, `cut_out(black, white, windows)`, `over(img, color)`, `is_opaque`, `to_png`, `thumbnail(img, max)` |
| `desktop` | `monitors`, `monitor_of`, `windows`, `on_screen(ids)`, `visible_rect`, `inner_rect`, `outer_rect`, `Square` (square corners while it lives), `corner_radius`, `activate`, `place`, `settle`, `wide` |
| `overlay` | `create(listener)`, `set_hotkey`, `set_accent`, `set_area`, `area`, `show_frame`, `Event`; inside the crate `show_backdrop`, `hide_backdrop`, `Hidden` |
| `capture` | `grab(rect)`, `capture(area, placed, inside, background, own)`, `copy(img, png)`, `Background` |
| root | `dpi_aware()` for tests |

## Layout (`src/layout.js`) – pure
`MAX_SIDE`, `PRESETS`, `LAYOUTS`, `parseSize`, `validSide`, `sizeText`, `sizeKey`, `same`, `overlaps`, `centered`, `monitorAt`,
`frameProblem`, `cell(area, layout, gap)`, `fileName(date, size)`, `rgb(hex)`.

## Shortcuts (`src/keys.js`) – pure
`DEFAULT_SHORTCUT`, `NO_SHORTCUT`, `shortcutOf(event)` → `{modifiers, key, text}` or null.

## Common base and texts
- `src/common/`: shared by several apps, see its `README.md`. `createBase`, `wireBase`, `core.js`.
- `src/setup.js`: `GREYS` (variables that follow the background color), `REPO`, `base`, `t(key, …)`, `onBaseChange(fn)`, `failText(e)` (what Rust answers → text).
- `src/i18n.js`: `TEXTS`. Fixed texts of the page use `data-t`, `data-t-title`, `data-t-aria-label`. Layout names are `layout.<key>`.
- `src/host.js`: also `appVersion`, `openUrl`, `setAccent`, `pickFolder(defaultPath, title)`.

## UI patterns (`src/app.js`, `src/styles.css`)
- `note(id, text, ok)` for messages, `read(id, valid)` / `write(id, value)` and `numberField(id, apply)` for number fields.
- `place(rect, id, inside, undoing)` for every window move; `measured(w)` = the rect that counts now; `store()` after changing a setting (localStorage key `framefit`).
- `drawTexts()` after a change of language, `showAccent()` after one of color, `drawResult()` for the last capture.
- `.card` + `.card-title`, `.row`, `label.num` (field with a letter inside), `.seg`, `button.primary`, `button.icon`, `button.link`, `button.bare`, `.note`.

## Tests and scripts
- `tests/layout.test.mjs`, `tests/keys.test.mjs`; `tests/ui/run.mjs` (Playwright) on `tests/ui/fake-host.js`, a fake desktop (`window.desk`).
- `tests/common.test.mjs`: texts in both languages, ids of Rust, settings, content policy, license.
- `scripts/notices.mjs`: licenses of the Rust libraries for the zip. `packaging/licenses/` has the ones that crates do not carry.
- `src-tauri/native/tests/desktop.rs`: end to end on a real desktop. `FRAMEFIT_REAL_WINDOWS=1` adds the checks that need real DWM.
- `scripts/readme-image.mjs`: redraws `docs/screenshot.png`. `scripts/readme-hero.mjs`: redraws `docs/hero.gif` (give it a folder to get stills). `scripts/cross-windows-gnu.toml`: Cargo config to build from Linux.
