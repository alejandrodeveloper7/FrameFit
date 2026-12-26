# Mistakes already made (do not repeat)

**M-001 · First frame filled the whole screen**
On a 1920×1080 monitor the first saved size that fitted was 1920×1080, so the frame's border was off screen. The first
frame must be smaller than the monitor.

**M-002 · The release run failed because it looked for the frame after a fixed wait**
"The app starts" waited 8 seconds and then checked one pixel. The same code had passed minutes before. It now looks every second
for up to a minute, prints how long it took, and keeps the picture of the desktop when it fails too.

## Inherited from the sibling apps (same stack)
- Build with MSVC on CI so `WebView2Loader.dll` is linked statically.
- FileDescription is only set by the rcedit step in CI; tauri-build ignores it.
- CI creates the release tags; nobody pushes them by hand.
- `[hidden]` needs `!important`, or any class with `display` wins.
