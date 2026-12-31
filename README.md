# FrameFit

![A game window snaps to a 2880 × 1800 frame and is captured at that exact size, then three windows are placed in the frame and captured as a collage](docs/hero.gif)

**Any window, at the exact size you need.** FrameFit is a portable Windows app for pixel-perfect screenshots. Type a size, fit any open window to it and capture exactly those pixels, one window at a time or as a collage. It is made for portfolios, store pages, documentation and blog posts.

![FrameFit with a window fitted to a 2880 × 1800 frame and its panel on the right](docs/screenshot.png)

**Download:** get the latest `FrameFit-<version>-portable-win64.zip` from [Releases](../../releases), unzip it and run `FrameFit.exe`. There is nothing to install, and the app works offline.

To update, close FrameFit and put the new `FrameFit.exe` in the place of the old one. Your settings are in the `FrameFit_data` folder next to it, so leave that folder where it is.

## Highlights

- **Exact to the pixel:** a 2880 × 1800 frame gives a 2880 × 1800 PNG, whatever the Windows display scale.
- **Resizes the window for you:** pick any open window and it fills the frame. The invisible borders that Windows adds are taken into account.
- **Clean corners:** the rounded corners of Windows 11 come out transparent, or over a color you choose, instead of showing what was behind.
- **With or without the title bar:** fit the whole window, or only its inside, so a game or a web page gets exactly 1920 × 1080.
- **Collages:** place several windows in halves and quarters of the frame, with the gap you want.
- **Portable and offline:** one small .exe, no install and no account.

## All features

- **Frame:**
  - Type the width and height, paste a size such as `2880x1800`, or pick one from your list of saved sizes.
  - Drag the frame by its border, move it with the arrow keys (Shift: 10 pixels), type its position or center it.
  - Works with several monitors, each with its own scale.
  - Warns when the frame does not fit on the screen.
- **Windows:**
  - A live list of the open windows with their real visible size.
  - "Fit to frame", eight half and quarter layouts, and exact size and position in pixels.
  - "Inside only" measures the window without its title bar, menu and borders, and the picture stays full up to its corners.
  - Some apps have a minimum size. FrameFit measures the window afterwards and tells you what it really got.
  - Undo puts the last window back where it was.
- **Capture:**
  - Save a PNG, copy to the clipboard, or both. Files are never overwritten.
  - Background: the screen as it is, transparent, or a plain color.
  - A shortcut captures from any app: `Ctrl+Shift+F9`, or the keys you choose.
  - The FrameFit panel, the frame and the mouse pointer never appear in the picture, even when they are on top of it.

- **Interface:** English and Spanish, dark theme, and the background and accent colors of your choice. The frame takes the accent.
- **New versions:** a notice inside the app when there is one. It can be turned off.
- **Private:** your captures stay on your PC. The only connection asks GitHub, once a day at most, whether there is a new version.

Requirements: Windows 11 (or Windows 10 version 2004 and later) with Microsoft Edge WebView2, which Windows 11 already includes. The .exe is not signed, so SmartScreen may warn the first time. Choose "More info" and then "Run anyway".

Windows does not let a normal program move the windows of apps that run as administrator.

Something does not work, or you have an idea? [Open an issue](../../issues/new/choose).

## How it works

- All sizes are physical pixels. The app is per-monitor DPI aware, so nothing is scaled on the way.
- A window is resized, measured by its visible bounds and corrected until it matches the frame.
- For a transparent background, the area is captured over black and over white. The difference between both gives the exact transparency of every edge, so rounded corners keep their smooth curve.

## Building from source

1. Install [Rust](https://rustup.rs) with the Visual Studio Build Tools ("Desktop development with C++" workload).
2. In `src-tauri`, run `cargo build --release`. The executable is written to `src-tauri/target/release/framefit.exe`.

The interface is plain HTML, CSS and JavaScript with no build step.

Tests:

- `npm test` with Node 22 checks the layout math, the texts and the settings. There is nothing to install.
- `cargo test --workspace` in `src-tauri` opens a real window, fits it to a frame, captures it and checks the pixels.
- `npm run test:ui` runs the panel in headless Chromium. It needs [Playwright](https://playwright.dev) installed globally and `NODE_PATH` set to the output of `npm root -g`.

## License

FrameFit is source available under the [MIT License with the Commons Clause](LICENSE). You can use it for free, also at work, read the code and change it. You cannot sell FrameFit, or a product or service whose value comes mostly from it.

What you make with FrameFit is yours: use your captures anywhere, also commercially, with no conditions. The Rust libraries built into the app keep their own licenses, which are in the zip.
