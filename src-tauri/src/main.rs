#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use framefit_native::capture::{self, Background};
use framefit_native::desktop::{self, monitors};
use framefit_native::geometry::Rect;
use framefit_native::image::{thumbnail, to_png};
use framefit_native::overlay::{self, Event};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// The only address `open_url` accepts.
const REPO: &str = "https://github.com/alejandrodeveloper7/FrameFit";
/// Biggest side of the frame. More than any desktop, and keeps a capture under 1 GB.
const MAX_SIDE: i32 = 16384;
const PANEL: (f64, f64) = (320.0, 800.0);

#[derive(Serialize, Deserialize, Clone, Copy)]
struct Area { x: i32, y: i32, w: i32, h: i32 }
impl From<Rect> for Area { fn from(r: Rect) -> Self { Area { x: r.x, y: r.y, w: r.w, h: r.h } } }
impl From<Area> for Rect { fn from(a: Area) -> Self { Rect::new(a.x, a.y, a.w, a.h) } }

#[derive(Serialize)]
struct Screen { rect: Area, work: Area, primary: bool, scale: f64 }
#[derive(Serialize)]
struct Desktop { monitors: Vec<Screen>, area: Area, pictures: Option<PathBuf> }
#[derive(Serialize)]
struct Win { id: isize, title: String, app: String, rect: Area, inner: Area, minimized: bool }
#[derive(Serialize)]
struct Placed { rect: Area, before: Area }
#[derive(Serialize)]
struct Shot { w: usize, h: usize, path: Option<PathBuf>, copied: bool }

/// The preview of the last capture, and a lock so there is one capture at a time.
#[derive(Default)]
struct App { preview: Mutex<Vec<u8>>, busy: Mutex<()> }

fn sane(a: Area) -> Result<Rect, String> {
    if (1..=MAX_SIDE).contains(&a.w) && (1..=MAX_SIDE).contains(&a.h) && a.x.abs() < 100_000 && a.y.abs() < 100_000 { Ok(a.into()) }
    else { Err(format!("badSize {MAX_SIDE}")) }
}

/// Monitors, frame and the Pictures folder.
#[tauri::command(async)]
fn desktop_info(app: AppHandle) -> Desktop {
    Desktop {
        monitors: monitors().into_iter().map(|m| Screen { rect: m.rect.into(), work: m.work.into(), primary: m.primary, scale: m.scale }).collect(),
        area: overlay::area().into(),
        pictures: app.path().picture_dir().ok().map(|p| p.join("FrameFit")),
    }
}

#[tauri::command(async)]
fn set_area(area: Area) -> Result<(), String> { overlay::set_area(sane(area)?); Ok(()) }

#[tauri::command(async)]
fn show_frame(on: bool) { overlay::show_frame(on) }

/// Color of the frame: the one of the app.
#[tauri::command(async)]
fn set_accent(color: [u8; 3]) { overlay::set_accent(color) }

/// Capture hotkey as MOD_* flags and a virtual key; key 0 = none. False when another app has it.
#[tauri::command(async)]
fn set_hotkey(modifiers: u32, key: u32) -> bool { overlay::set_hotkey(modifiers & 0xf, key & 0xff) }

#[tauri::command(async)]
fn list_windows() -> Vec<Win> {
    desktop::windows().into_iter()
        .map(|w| Win { id: w.id, title: w.title, app: w.app, rect: w.rect.into(), inner: w.inner.into(), minimized: w.minimized })
        .collect()
}

/// Move and resize another app's window, or only its `inside`. The answer says what it really became.
#[tauri::command(async)]
fn place_window(id: isize, area: Area, inside: bool) -> Result<Placed, String> {
    desktop::place(id, sane(area)?, inside).map(|p| Placed { rect: p.rect.into(), before: p.before.into() })
}

/// "name.png", or "name (2).png" when it exists.
fn free_path(folder: &Path, name: &str) -> PathBuf {
    let stem = name.strip_suffix(".png").unwrap_or(name);
    (1..).map(|n| folder.join(if n == 1 { format!("{stem}.png") } else { format!("{stem} ({n}).png") }))
        .find(|p| !p.exists()).unwrap()
}

/// Capture the frame. `background`: "screen", "transparent" or "color" (with `color`).
/// Saves to `folder` when given, and copies when asked.
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
fn capture_frame(window: WebviewWindow, state: State<'_, App>, placed: Vec<isize>, inside: Vec<isize>, background: String, color: [u8; 3],
    folder: Option<PathBuf>, name: String, copy: bool) -> Result<Shot, String> {
    let _one = state.busy.try_lock().map_err(|_| "busy")?;
    if name.contains(['/', '\\', ':']) { return Err("badName".into()); }
    let background = match background.as_str() {
        "transparent" => Background::Transparent, "color" => Background::Color(color), _ => Background::Screen,
    };
    let own = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    let img = capture::capture(overlay::area(), &placed, &inside, background, &[own])?;
    let png = to_png(&img)?;
    let path = match folder {
        Some(f) => {
            std::fs::create_dir_all(&f).map_err(|e| format!("{}: {e}", f.display()))?;
            let p = free_path(&f, &name);
            std::fs::write(&p, &png).map_err(|e| format!("{}: {e}", p.display()))?;
            Some(p)
        }
        None => None,
    };
    let t = thumbnail(&img, 560);
    *state.preview.lock().unwrap() = to_png(&t)?;
    if copy { capture::copy(&img, &png)?; }
    Ok(Shot { w: img.w, h: img.h, path, copied: copy })
}

/// Small PNG of the last capture.
#[tauri::command]
fn preview(state: State<'_, App>) -> tauri::ipc::Response { tauri::ipc::Response::new(state.preview.lock().unwrap().clone()) }

/// Open the folder in Explorer with the file selected.
#[tauri::command]
fn reveal(path: String) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    if !Path::new(&path).exists() { return Err(format!("gone {path}")); }
    // Explorer parses its own command line: the quotes go around the path only.
    std::process::Command::new("explorer.exe").raw_arg(format!("/select,\"{}\"", path.replace('/', "\\")))
        .spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Open a page of the repository of this app in the browser. Nothing else can be opened.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    let page = url.strip_prefix(REPO).ok_or("address not allowed")?;
    if !page.starts_with('/') || !page.bytes().all(|c| c.is_ascii_alphanumeric() || b"/-_.".contains(&c)) || page.contains("..") { return Err("address not allowed".into()); }
    open_in_browser(&url)
}

#[cfg(windows)]
fn open_in_browser(url: &str) -> Result<(), String> {
    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteW(hwnd: *mut std::ffi::c_void, verb: *const u16, file: *const u16, args: *const u16, dir: *const u16, show: i32) -> isize;
    }
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let (verb, file) = (wide("open"), wide(url));
    // SAFETY: both strings end in 0 and live until the call returns; the other pointers may be null.
    let r = unsafe { ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), 1) };
    if r > 32 { Ok(()) } else { Err(format!("ShellExecute: {r}")) }
}
#[cfg(not(windows))]
fn open_in_browser(_: &str) -> Result<(), String> { Err("only on Windows".into()) }

/// Portable mode: keep WebView data next to the exe when that folder is writable.
fn portable_data_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?.join("FrameFit_data");
    std::fs::create_dir_all(&dir).ok()?;
    let probe = dir.join(".write_test");
    std::fs::write(&probe, b"ok").ok()?;
    let _ = std::fs::remove_file(probe);
    Some(dir)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(App::default())
        .invoke_handler(tauri::generate_handler![
            desktop_info, set_area, show_frame, set_hotkey, list_windows, place_window, capture_frame, preview, reveal,
            set_accent, open_url
        ])
        .setup(|app| {
            // The frame lives on this thread, so Tauri's message loop serves it too.
            let handle = app.handle().clone();
            overlay::create(move |e| {
                let _ = match e {
                    Event::Moved(r) => handle.emit("frame-moved", Area::from(r)),
                    Event::Hotkey => handle.emit("capture-hotkey", ()),
                };
            })?;

            // Panel at the right edge of the main monitor, out of the way of a centered frame.
            let main = monitors().into_iter().next().ok_or("No monitor")?;
            let (w, h) = PANEL;
            let work = (main.work.w as f64 / main.scale, main.work.h as f64 / main.scale);
            let h = h.min(work.1 - 60.0);
            let mut b = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("FrameFit")
                .inner_size(w, h)
                .min_inner_size(w, 420.0)
                .max_inner_size(480.0, 2000.0)
                .maximizable(false)
                .always_on_top(true)
                .position(main.work.x as f64 / main.scale + work.0 - w, main.work.y as f64 / main.scale + (work.1 - h - 32.0) / 2.0);
            if let Some(dir) = portable_data_dir() { b = b.data_directory(dir); }
            b.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while starting FrameFit");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn never_overwrites() {
        let d = std::env::temp_dir().join(format!("framefit-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        assert_eq!(free_path(&d, "a.png"), d.join("a.png"));
        std::fs::write(d.join("a.png"), b"").unwrap();
        assert_eq!(free_path(&d, "a.png"), d.join("a (2).png"));
        std::fs::remove_dir_all(&d).unwrap();
    }
}
