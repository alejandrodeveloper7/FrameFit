//! The two windows FrameFit draws itself: the frame (a border around the area, open in the middle) and the backdrop
//! (a plain color put behind the captured windows). Create them on a thread that runs a message loop.

use crate::desktop::{monitor_of, wide};
use crate::geometry::Rect;
use std::ffi::c_void;
use std::sync::atomic::{AtomicIsize, AtomicU32, Ordering::SeqCst};
use std::sync::{Mutex, OnceLock};
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::Graphics::Dwm::*;
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::*;
use windows_sys::Win32::UI::WindowsAndMessaging::*;

pub enum Event { Moved(Rect), Hotkey }

const HOTKEY_ID: i32 = 1;
/// To the frame window: use this hotkey (wparam = MOD_* flags, lparam = virtual key, 0 = none). Answers 1 when it worked.
const WM_SET_HOTKEY: u32 = WM_APP + 1;

static FRAME: AtomicIsize = AtomicIsize::new(0);
static BACKDROP: AtomicIsize = AtomicIsize::new(0);
static BACKDROP_COLOR: AtomicU32 = AtomicU32::new(0);
static ACCENT: AtomicU32 = AtomicU32::new(0x00ff_8c7d); // BGR of #7d8cff
static LISTENER: OnceLock<Box<dyn Fn(Event) + Send + Sync>> = OnceLock::new();
/// Area inside the frame, and how the frame is drawn around it.
static STATE: Mutex<(Rect, Look)> = Mutex::new((Rect::new(0, 0, 0, 0), Look { border: 0, tab: Rect::new(0, 0, 0, 0), pad: 0 }));

/// `pad`: distance from the frame window to the area on every side. `tab`: the size label, relative to the frame window.
#[derive(Clone, Copy)]
struct Look { border: i32, tab: Rect, pad: i32 }

fn frame() -> HWND { FRAME.load(SeqCst) as HWND }
fn backdrop() -> HWND { BACKDROP.load(SeqCst) as HWND }
pub fn area() -> Rect { STATE.lock().unwrap().0 }

/// The label goes above the area, else below, else inside. It never shows in captures, wherever it is.
fn look(area: &Rect) -> Look {
    let m = monitor_of(area);
    let scale = m.as_ref().map_or(1.0, |m| m.scale);
    let px = |v: f64| (v * scale).round() as i32;
    let (border, tab_w, tab_h) = (px(3.0).max(2), px(118.0), px(24.0));
    let pad = border + tab_h;
    let screen = m.map_or(*area, |m| m.rect);
    let y = if area.y - pad >= screen.y { 0 }
        else if area.bottom() + pad <= screen.bottom() { pad + area.h + border }
        else { pad };
    Look { border, pad, tab: Rect::new(pad - border, y, tab_w, tab_h) }
}

fn apply(area: Rect, l: Look) {
    unsafe {
        let (w, h) = (area.w + 2 * l.pad, area.h + 2 * l.pad);
        let e = l.pad - l.border;
        let ring = CreateRectRgn(e, e, w - e, h - e);
        let hole = CreateRectRgn(l.pad, l.pad, w - l.pad, h - l.pad);
        let tab = CreateRectRgn(l.tab.x, l.tab.y, l.tab.right(), l.tab.bottom());
        CombineRgn(ring, ring, hole, RGN_DIFF);
        CombineRgn(ring, ring, tab, RGN_OR);
        DeleteObject(hole);
        DeleteObject(tab);
        SetWindowRgn(frame(), ring, 1); // Windows owns the region now.
        SetWindowPos(frame(), HWND_TOPMOST, area.x - l.pad, area.y - l.pad, w, h, SWP_NOACTIVATE);
        InvalidateRect(frame(), std::ptr::null(), 1);
    }
}

/// Put the frame around this area.
pub fn set_area(area: Rect) {
    let l = look(&area);
    *STATE.lock().unwrap() = (area, l);
    apply(area, l);
}

pub fn show_frame(on: bool) { unsafe { ShowWindow(frame(), if on { SW_SHOWNOACTIVATE } else { SW_HIDE }); } }

/// Color of the frame and of its label. The text on it is dark, so it must be a light one.
pub fn set_accent([r, g, b]: [u8; 3]) {
    ACCENT.store(u32::from_le_bytes([r, g, b, 0]), SeqCst);
    unsafe { InvalidateRect(frame(), std::ptr::null(), 1); }
}

unsafe fn paint(h: HWND) {
    let (area, l) = *STATE.lock().unwrap();
    let mut ps: PAINTSTRUCT = std::mem::zeroed();
    let dc = BeginPaint(h, &mut ps);
    let brush = CreateSolidBrush(ACCENT.load(SeqCst));
    let mut all: RECT = std::mem::zeroed();
    GetClientRect(h, &mut all);
    FillRect(dc, &all, brush);
    DeleteObject(brush);
    let face = wide("Segoe UI");
    let font = CreateFontW(-(l.tab.h * 13 / 24), 0, 0, 0, FW_SEMIBOLD as i32, 0, 0, 0, DEFAULT_CHARSET as u32,
        OUT_DEFAULT_PRECIS as u32, CLIP_DEFAULT_PRECIS as u32, CLEARTYPE_QUALITY as u32, 0, face.as_ptr());
    let old = SelectObject(dc, font);
    SetBkMode(dc, TRANSPARENT as i32);
    SetTextColor(dc, 0x0018_1312);
    let mut text = wide(&format!("{} × {}", area.w, area.h));
    let mut r = RECT { left: l.tab.x, top: l.tab.y, right: l.tab.right(), bottom: l.tab.bottom() };
    DrawTextW(dc, text.as_mut_ptr(), -1, &mut r, DT_CENTER | DT_VCENTER | DT_SINGLELINE);
    SelectObject(dc, old);
    DeleteObject(font);
    EndPaint(h, &ps);
}

fn tell(e: Event) { if let Some(f) = LISTENER.get() { f(e); } }

unsafe extern "system" fn frame_proc(h: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    match msg {
        WM_NCHITTEST => return HTCAPTION as LRESULT, // the whole border drags
        WM_NCLBUTTONDBLCLK | WM_NCRBUTTONDOWN | WM_NCRBUTTONUP | WM_DPICHANGED => return 0,
        WM_MOVE => {
            // Only a drag moves the window away from the stored area; set_area stores first.
            let (x, y) = ((lp & 0xffff) as i16 as i32, ((lp >> 16) & 0xffff) as i16 as i32);
            let moved = {
                let mut s = STATE.lock().unwrap();
                let (nx, ny) = (x + s.1.pad, y + s.1.pad);
                let changed = (s.0.x, s.0.y) != (nx, ny);
                (s.0.x, s.0.y) = (nx, ny);
                changed.then_some(s.0)
            };
            if let Some(r) = moved { tell(Event::Moved(r)); }
            return 0;
        }
        WM_EXITSIZEMOVE => { set_area(area()); return 0; } // label side and thickness for the new place
        WM_KEYDOWN => {
            let step = if GetKeyState(VK_SHIFT as i32) < 0 { 10 } else { 1 };
            let (dx, dy) = match wp as u16 { VK_LEFT => (-step, 0), VK_RIGHT => (step, 0), VK_UP => (0, -step), VK_DOWN => (0, step), _ => (0, 0) };
            if (dx, dy) != (0, 0) {
                let a = area();
                let r = Rect::new(a.x + dx, a.y + dy, a.w, a.h);
                set_area(r);
                tell(Event::Moved(r));
            }
            return 0;
        }
        WM_SET_HOTKEY => {
            // Hotkeys belong to the thread that registers them, so this must run here.
            UnregisterHotKey(h, HOTKEY_ID);
            return (lp == 0 || RegisterHotKey(h, HOTKEY_ID, wp as u32 | MOD_NOREPEAT, lp as u32) != 0) as LRESULT;
        }
        WM_HOTKEY => { tell(Event::Hotkey); return 0; }
        WM_ERASEBKGND => return 1,
        WM_PAINT => { paint(h); return 0; }
        WM_CLOSE => return 0,
        _ => {}
    }
    DefWindowProcW(h, msg, wp, lp)
}

unsafe extern "system" fn backdrop_proc(h: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    match msg {
        WM_MOUSEACTIVATE => return MA_NOACTIVATE as LRESULT,
        WM_CLOSE | WM_DPICHANGED => return 0,
        WM_ERASEBKGND => return 1,
        WM_PAINT => {
            let mut ps: PAINTSTRUCT = std::mem::zeroed();
            let dc = BeginPaint(h, &mut ps);
            let mut all: RECT = std::mem::zeroed();
            GetClientRect(h, &mut all);
            let b = CreateSolidBrush(BACKDROP_COLOR.load(SeqCst));
            FillRect(dc, &all, b);
            DeleteObject(b);
            EndPaint(h, &ps);
            return 0;
        }
        _ => {}
    }
    DefWindowProcW(h, msg, wp, lp)
}

unsafe fn make(class: &str, title: &str, proc: WNDPROC, ex: u32) -> Result<HWND, String> {
    let (class, title) = (wide(class), wide(title));
    let inst = GetModuleHandleW(std::ptr::null());
    let mut c: WNDCLASSW = std::mem::zeroed();
    c.lpfnWndProc = proc;
    c.hInstance = inst;
    c.lpszClassName = class.as_ptr();
    c.hCursor = LoadCursorW(std::ptr::null_mut(), IDC_SIZEALL);
    RegisterClassW(&c);
    let h = CreateWindowExW(WS_EX_TOOLWINDOW | ex, class.as_ptr(), title.as_ptr(), WS_POPUP, 0, 0, 10, 10,
        std::ptr::null_mut(), std::ptr::null_mut(), inst, std::ptr::null());
    if h.is_null() { return Err(format!("CreateWindowEx failed ({})", GetLastError())); }
    let square = DWMWCP_DONOTROUND;
    DwmSetWindowAttribute(h, DWMWA_WINDOW_CORNER_PREFERENCE as u32, &square as *const _ as *const c_void, 4);
    let on: i32 = 1;
    DwmSetWindowAttribute(h, DWMWA_TRANSITIONS_FORCEDISABLED as u32, &on as *const _ as *const c_void, 4);
    Ok(h)
}

/// Replace the capture hotkey; `key` 0 leaves none. False when another app has it, and then there is none.
pub fn set_hotkey(modifiers: u32, key: u32) -> bool { unsafe { SendMessageW(frame(), WM_SET_HOTKEY, modifiers as usize, key as isize) != 0 } }

/// Create both windows, hidden.
pub fn create(listener: impl Fn(Event) + Send + Sync + 'static) -> Result<(), String> {
    let _ = LISTENER.set(Box::new(listener));
    unsafe {
        FRAME.store(make("FrameFitFrame", "FrameFit frame", Some(frame_proc), WS_EX_TOPMOST)? as isize, SeqCst);
        BACKDROP.store(make("FrameFitBackdrop", "FrameFit backdrop", Some(backdrop_proc), WS_EX_NOACTIVATE)? as isize, SeqCst);
    }
    Ok(())
}

/// Show the backdrop right behind `front`.
pub(crate) fn show_backdrop(area: &Rect, front: HWND, color: COLORREF) {
    BACKDROP_COLOR.store(color, SeqCst);
    unsafe {
        SetWindowPos(backdrop(), front, area.x, area.y, area.w, area.h, SWP_NOACTIVATE | SWP_SHOWWINDOW);
        RedrawWindow(backdrop(), std::ptr::null(), std::ptr::null_mut(), RDW_INVALIDATE | RDW_UPDATENOW);
    }
}

pub(crate) fn hide_backdrop() { unsafe { ShowWindow(backdrop(), SW_HIDE); } }

/// Own windows are left out of a capture while this lives. Others see through them, so nothing flickers.
pub(crate) struct Hidden(Vec<(HWND, bool)>);

impl Hidden {
    pub fn new(own: &[isize]) -> Self {
        let all = own.iter().map(|h| *h as HWND).chain([frame()]);
        Hidden(all.filter(|h| unsafe { IsWindowVisible(*h) } != 0).map(|h| unsafe {
            let excluded = SetWindowDisplayAffinity(h, WDA_EXCLUDEFROMCAPTURE) != 0;
            if !excluded { ShowWindow(h, SW_HIDE); }
            (h, excluded)
        }).collect())
    }
}

impl Drop for Hidden {
    fn drop(&mut self) {
        for (h, excluded) in &self.0 {
            unsafe { if *excluded { SetWindowDisplayAffinity(*h, WDA_NONE); } else { ShowWindow(*h, SW_SHOWNOACTIVATE); } }
        }
    }
}
