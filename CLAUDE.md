# FrameFit – working rules

Portable Windows 11 desktop app (Tauri 2 + vanilla JS) that shows a frame of an exact size in pixels, fits other
apps' windows to it and captures exactly that area.

## Before touching code
1. Read `docs/progress.md` (current state, next steps).
2. Read `docs/catalog.md` before creating **any** function, module, command, dependency or UI pattern.
   If something similar exists, reuse or extend it. Do not duplicate.
3. Skim `docs/mistakes.md` so known errors are not repeated.
4. For structural changes, read `docs/architecture.md` and the relevant entries in `docs/decisions.md`.

## After every change (same commit)
- `docs/progress.md`: update state, done items, next steps.
- `docs/catalog.md`: add / change / remove every module, export, command, dependency or reusable helper you touched.
- `docs/decisions.md`: add an entry for any non-obvious choice (what, why, alternatives rejected).
- `docs/mistakes.md`: add any bug or wrong approach worth not repeating, with the fix.
- `docs/architecture.md`: update if layers, data flow or file layout changed.

## Checks and releases
- Run `npm test` (Node 22, no install) before every commit. CI runs it too.
- UI changes: `NODE_PATH=$(npm root -g) npm run test:ui` (Playwright installed globally). A new flow adds a scenario.
- Pure Rust: `cargo test -p framefit-native --lib` in `src-tauri` runs on any system.
- Compile check on Linux: `cargo check --target x86_64-pc-windows-gnu --tests` (needs `gcc-mingw-w64-x86-64`).
- `native/tests/desktop.rs` needs a real Windows desktop. CI runs it on every pull request.
- Release: bump the version (see below) and merge to `main`. GitHub Actions builds on Windows and, when no release
  `vX.Y.Z` exists yet, creates the tag and publishes `FrameFit-X.Y.Z-portable-win64.zip` (D-007). Never hand-build zips.

## Code rules
- `src/layout.js` is pure: no DOM, no Tauri. Sizes, layouts, centering and file names live there.
- `src/host.js` is the only file that knows about Tauri. `src/app.js` owns the state `S` and the DOM.
- `src-tauri/native` holds all Win32 code and knows nothing about Tauri. `geometry.rs` and `image.rs` are pure.
  `src-tauri/src/main.rs` only turns commands into calls to it.
- Every rectangle, in Rust and JS, is `{x, y, w, h}` in physical pixels of the virtual desktop. Never logical pixels.
- A window's size means its visible bounds (`visible_rect`), never `GetWindowRect`.
- Commands that touch windows are `#[tauri::command(async)]`: the main thread runs the message loop of the frame.
- No new runtime dependency without a decision entry. The JS side has zero dependencies on purpose.
- Every text of the interface lives in `src/i18n.js`, in English and Spanish at the same time. Rust never writes a sentence: a
  failure is an id, or "id detail", with its text in `err.<id>` (D-014).
- `src/common/` is the common base shared by several apps. Never edit it for FrameFit only: read its `README.md` first.
- The only address the app contacts is `api.github.com` (`csp` in `tauri.conf.json`). `open_url` opens only pages of this repository.
- The license is MIT with the Commons Clause: write "source available", never "open source".
- Dark theme only; colors come from the CSS variables in `src/styles.css`. A new grey (surface, line, dim text) is one more variable there and in `GREYS` (`src/setup.js`), or it ignores the background color. Titles of other apps'
  windows reach the DOM only as text.
- Bump the version in `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, the root package in `src-tauri/Cargo.lock` and
  the `assemblyIdentity` in `src-tauri/windows-app-manifest.xml` (as X.Y.Z.0) together. CI fails if they differ.

## Public presentation
- `README.md` is for users: title, horizontal animated GIF, short description, picture of the app, highlights, all features, how to build and test. Nothing about this harness
  or the release process.
- Docs, comments, commits and pull requests are neutral: no personal data, no quotes of conversations. No paid assets.
