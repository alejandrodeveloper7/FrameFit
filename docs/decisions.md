# Decisions

Format: **ID · date · title** – decision, why, alternatives rejected. Never delete; mark superseded.

**D-001 · 2026-12-25 · Same stack as the sibling apps: Tauri 2 + plain ES modules**
CI release, exe metadata, manifest, portable folder, look and docs harness are reused.

**D-002 · 2026-12-25 · Win32 code in its own crate without Tauri**
Its tests link and run without WebView2, and the pure modules also run on Linux.

**D-003 · 2026-12-25 · The frame is a native window with a hole, not a transparent webview**
A window region leaves only the border and the label, so clicks inside reach the app below and the border sits outside the
area. Rejected: transparent webview (heavier, rounds to logical pixels, needs click-through tricks).

**D-004 · 2026-12-25 · Own windows are excluded from captures only while capturing**
`WDA_EXCLUDEFROMCAPTURE` removes the panel and the frame without hiding them, so there is no flicker and the panel may cover the
frame. It is not left on, or nobody could take a screenshot of FrameFit itself. If Windows refuses, they are hidden instead.

**D-005 · 2026-12-25 · Transparency from two shots, over black and over white**
Gives the real antialiased corners whatever their radius, also in collages with shadows. Inside a placed window, away from
its corners, pixels are always opaque, so animations between shots do no harm. In the corners of the picture the leftover of
the window's shadow is removed. Rejected: a computed rounded mask (guesses the curve), `PrintWindow` (fails with many GPU apps).

**D-006 · 2026-12-25 · Desktop copy (BitBlt) instead of Windows.Graphics.Capture**
Captures any mix of windows in one go, in exact desktop pixels, without the yellow border or a permission prompt.

**D-007 · 2026-12-25 · Releases publish themselves on merge to main**
Bump the version and merge; CI creates the tag and the release.

**D-008 · 2026-12-25 · README picture is a drawn desktop with the real panel**
Made by `scripts/readme-image.mjs`, so it can be redrawn after a UI change. The window shown is MapForge, an own app.

**D-009 · 2026-12-26 · README opens with an animated picture, then a short description, then the app**
Shared layout of the sibling repos; the GIF also works alone in a portfolio. `scripts/readme-hero.mjs` draws it as a function of
time, so any frame can be checked, and it starts on the finished picture because many places show only the first frame. The main
window plays ClipForge's original demo game: color and movement, and no app interface that could be mistaken for the frame.

**D-010 · 2026-12-26 · "Inside only" is one switch for the whole Windows card**
The client area is what a game or a page draws in. The switch changes what every size in the card means, so there is one
measure on screen at a time. Layouts are off in this mode: the title bar of one window would cover the next. Apps that paint
their own title bar have it inside the client area; the panel says so instead of guessing its height.

**D-011 · 2026-12-26 · Square corners during an "inside" capture**
Windows 11 rounds the bottom of the client area, which would cut a full 1920×1080 picture. The window gets
`DWMWCP_DONOTROUND` only while it is captured. If Windows refuses, the corners are treated as in any other window.
