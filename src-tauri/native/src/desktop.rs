//! Monitors and other apps' windows: list, measure, move, resize.

use crate::geometry::{outer_for, Rect};
use std::ffi::c_void;
use std::time::Duration;
use windows_sys::core::BOOL;
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::Graphics::Dwm::*;
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::System::Threading::*;
use windows_sys::Win32::UI::HiDpi::*;
use windows_sys::Win32::UI::WindowsAndMessaging::*;

pub struct Monitor { pub rect: Rect, pub work: Rect, pub primary: bool, pub scale: f64 }

/// `rect` is the visible window; `inner` leaves out the title bar, the menu and the borders.
pub struct Window { pub id: isize, pub title: String, pub app: String, pub rect: Rect, pub inner: Rect, pub minimized: bool }

/// What a window ended up as, and where it was before.
pub struct Placed { pub rect: Rect, pub before: Rect }

fn from_win(r: &RECT) -> Rect { Rect::new(r.left, r.top, r.right - r.left, r.bottom - r.top) }
pub fn wide(s: &str) -> Vec<u16> { s.encode_utf16().chain([0]).collect() }

unsafe extern "system" fn on_monitor(m: HMONITOR, _: HDC, _: *mut RECT, out: LPARAM) -> BOOL {
    let out = &mut *(out as *mut Vec<Monitor>);
    let mut i: MONITORINFO = std::mem::zeroed();
    i.cbSize = size_of::<MONITORINFO>() as u32;
    if GetMonitorInfoW(m, &mut i) != 0 {
        let (mut dx, mut dy) = (96, 96);
        GetDpiForMonitor(m, MDT_EFFECTIVE_DPI, &mut dx, &mut dy);
        out.push(Monitor {
            rect: from_win(&i.rcMonitor), work: from_win(&i.rcWork),
            primary: i.dwFlags & MONITORINFOF_PRIMARY != 0, scale: dx as f64 / 96.0,
        });
    }
    1
}

/// Main monitor first, then left to right.
pub fn monitors() -> Vec<Monitor> {
    let mut out: Vec<Monitor> = Vec::new();
    unsafe { EnumDisplayMonitors(std::ptr::null_mut(), std::ptr::null(), Some(on_monitor), &mut out as *mut _ as LPARAM) };
    out.sort_by_key(|m| (!m.primary, m.rect.x, m.rect.y));
    out
}

/// The monitor holding most of `r`, or the main one.
pub fn monitor_of(r: &Rect) -> Option<Monitor> {
    let mut all = monitors();
    let area = |m: &Monitor| m.rect.intersect(r).map_or(0, |i| i.area());
    let best = (0..all.len()).max_by_key(|&i| (area(&all[i]), std::cmp::Reverse(i)))?;
    Some(all.swap_remove(best))
}

pub fn outer_rect(h: HWND) -> Option<Rect> {
    let mut r: RECT = unsafe { std::mem::zeroed() };
    (unsafe { GetWindowRect(h, &mut r) } != 0).then(|| from_win(&r))
}

/// What the eye sees: the window without its invisible resize borders.
pub fn visible_rect(h: HWND) -> Option<Rect> {
    let mut r: RECT = unsafe { std::mem::zeroed() };
    let hr = unsafe { DwmGetWindowAttribute(h, DWMWA_EXTENDED_FRAME_BOUNDS as u32, &mut r as *mut _ as *mut c_void, size_of::<RECT>() as u32) };
    if hr == 0 && r.right > r.left { Some(from_win(&r)) } else { outer_rect(h) }
}

/// The inside of the window, where the app draws. Apps that paint their own title bar have it in here too.
pub fn inner_rect(h: HWND) -> Option<Rect> {
    unsafe {
        let mut r: RECT = std::mem::zeroed();
        let mut p = POINT { x: 0, y: 0 };
        (GetClientRect(h, &mut r) != 0 && ClientToScreen(h, &mut p) != 0).then(|| Rect::new(p.x, p.y, r.right, r.bottom))
    }
}

fn title(h: HWND) -> String {
    let mut buf = [0u16; 512];
    let n = unsafe { GetWindowTextW(h, buf.as_mut_ptr(), buf.len() as i32) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

fn class(h: HWND) -> String {
    let mut buf = [0u16; 128];
    let n = unsafe { GetClassNameW(h, buf.as_mut_ptr(), buf.len() as i32) };
    String::from_utf16_lossy(&buf[..n.max(0) as usize])
}

fn app_name(pid: u32) -> String {
    unsafe {
        let p = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if p.is_null() { return String::new(); }
        let mut buf = [0u16; 1024];
        let mut n = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, buf.as_mut_ptr(), &mut n);
        CloseHandle(p);
        if ok == 0 { return String::new(); }
        let path = String::from_utf16_lossy(&buf[..n as usize]);
        let file = path.rsplit('\\').next().unwrap_or("");
        file.strip_suffix(".exe").or(file.strip_suffix(".EXE")).unwrap_or(file).to_string()
    }
}

fn is_app_window(h: HWND) -> bool {
    unsafe {
        if IsWindowVisible(h) == 0 { return false; }
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32;
        if ex & WS_EX_TOOLWINDOW != 0 { return false; }
        if !GetWindow(h, GW_OWNER).is_null() && ex & WS_EX_APPWINDOW == 0 { return false; }
        // Suspended Store apps and other virtual desktops: "visible" but not on screen.
        let mut cloaked = 0u32;
        DwmGetWindowAttribute(h, DWMWA_CLOAKED as u32, &mut cloaked as *mut _ as *mut c_void, 4);
        cloaked == 0 && !matches!(class(h).as_str(), "Progman" | "WorkerW")
    }
}

unsafe extern "system" fn on_window(h: HWND, out: LPARAM) -> BOOL {
    (*(out as *mut Vec<HWND>)).push(h);
    1
}

/// Every top level window, front to back.
fn z_order() -> Vec<HWND> {
    let mut all: Vec<HWND> = Vec::new();
    unsafe { EnumWindows(Some(on_window), &mut all as *mut _ as LPARAM) };
    all
}

/// Windows of other apps that a person would recognise, front to back.
pub fn windows() -> Vec<Window> {
    let me = unsafe { GetCurrentProcessId() };
    z_order().into_iter().filter_map(|h| {
        let mut pid = 0;
        unsafe { GetWindowThreadProcessId(h, &mut pid) };
        if pid == me || !is_app_window(h) { return None; }
        let title = title(h);
        if title.is_empty() { return None; }
        Some(Window { id: h as isize, title, app: app_name(pid), rect: visible_rect(h)?, inner: inner_rect(h)?, minimized: unsafe { IsIconic(h) } != 0 })
    }).collect()
}

/// Those of `ids` that are on screen, front to back.
pub fn on_screen(ids: &[isize]) -> Vec<HWND> {
    z_order().into_iter()
        .filter(|h| ids.contains(&(*h as isize)) && unsafe { IsWindowVisible(*h) != 0 && IsIconic(*h) == 0 })
        .collect()
}

/// Corner radius in pixels that Windows 11 draws on this window's monitor. The capture checks if it is really round.
pub fn corner_radius(h: HWND) -> i32 {
    let dpi = unsafe { GetDpiForWindow(h) }.max(96);
    let scale = visible_rect(h).and_then(|r| monitor_of(&r)).map_or(dpi as f64 / 96.0, |m| m.scale);
    (8.0 * scale).ceil() as i32
}

/// Windows 11 also rounds the bottom of the inside of a window. These get square corners while this lives.
pub struct Square(Vec<HWND>);

impl Square {
    pub fn new(ids: &[isize]) -> Self { Square(ids.iter().map(|i| *i as HWND).filter(|h| set_corners(*h, DWMWCP_DONOTROUND)).collect()) }
    pub fn has(&self, h: HWND) -> bool { self.0.contains(&h) }
}

impl Drop for Square {
    fn drop(&mut self) { for h in &self.0 { set_corners(*h, DWMWCP_DEFAULT); } }
}

fn set_corners(h: HWND, how: DWM_WINDOW_CORNER_PREFERENCE) -> bool {
    unsafe { DwmSetWindowAttribute(h, DWMWA_WINDOW_CORNER_PREFERENCE as u32, &how as *const _ as *const c_void, 4) >= 0 }
}

/// Bring a window to the front and give it focus, so it is captured with its active look.
pub fn activate(h: HWND) { unsafe { SetForegroundWindow(h); } }

/// Move and resize a window until its visible part, or only its `inside`, is exactly `want`, or as close as the app allows.
/// The rects in the answer use the same measure.
pub fn place(id: isize, want: Rect, inside: bool) -> Result<Placed, String> {
    let h = id as HWND;
    let measure = if inside { inner_rect } else { visible_rect };
    unsafe {
        if IsWindow(h) == 0 { return Err("That window is closed".into()); }
        if IsHungAppWindow(h) != 0 { return Err("That app is not responding".into()); }
        if IsIconic(h) != 0 || IsZoomed(h) != 0 {
            ShowWindow(h, SW_RESTORE);
            settle();
        }
        let before = measure(h).ok_or("Could not measure that window")?;
        let mut last = before;
        // Crossing to a monitor with another scale makes apps resize themselves, so measure and correct.
        for _ in 0..5 {
            let outer = outer_rect(h).ok_or("Could not measure that window")?;
            let ask = outer_for(&want, &outer, &last);
            if SetWindowPos(h, HWND_TOP, ask.x, ask.y, ask.w, ask.h, SWP_NOACTIVATE) == 0 {
                return Err(match GetLastError() {
                    ERROR_ACCESS_DENIED => "That app runs as administrator, so Windows does not let FrameFit move it".into(),
                    e => format!("Windows refused to move that window (error {e})"),
                });
            }
            settle();
            let now = measure(h).ok_or("That window was closed")?;
            if now == want { return Ok(Placed { rect: now, before }); }
            last = now;
        }
        Ok(Placed { rect: last, before })
    }
}

/// Let the app answer and the desktop repaint.
pub fn settle() {
    unsafe { DwmFlush(); }
    std::thread::sleep(Duration::from_millis(40));
    unsafe { DwmFlush(); }
}
