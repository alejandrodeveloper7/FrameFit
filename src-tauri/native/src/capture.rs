//! Grab the pixels of an area of the desktop, and the clipboard.

use crate::desktop::{activate, corner_radius, monitors, on_screen, settle, visible_rect, wide, Square};
use crate::geometry::{covered, Rect};
use crate::image::{cut_out, over, Image};
use crate::overlay::{hide_backdrop, show_backdrop, Hidden};
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::System::DataExchange::*;
use windows_sys::Win32::System::Memory::*;
use windows_sys::Win32::System::Ole::CF_DIB;
use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

/// What goes where no captured window is.
#[derive(Clone, Copy, PartialEq)]
pub enum Background { Screen, Transparent, Color([u8; 3]) }

/// Pixels of the desktop as they are now. No mouse pointer.
pub fn grab(r: &Rect) -> Result<Image, String> {
    unsafe {
        let screen = GetDC(std::ptr::null_mut());
        let dc = CreateCompatibleDC(screen);
        let mut info: BITMAPINFO = std::mem::zeroed();
        info.bmiHeader = BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: r.w, biHeight: -r.h, biPlanes: 1, biBitCount: 32,
            biCompression: BI_RGB, ..std::mem::zeroed()
        };
        let mut bits = std::ptr::null_mut();
        let bmp = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut bits, std::ptr::null_mut(), 0);
        let mut out = Err("Not enough memory for this capture".to_string());
        if !bmp.is_null() {
            let old = SelectObject(dc, bmp);
            if BitBlt(dc, 0, 0, r.w, r.h, screen, r.x, r.y, SRCCOPY | CAPTUREBLT) != 0 {
                GdiFlush();
                let (w, h) = (r.w as usize, r.h as usize);
                let mut px = std::slice::from_raw_parts(bits as *const u8, w * h * 4).to_vec();
                for p in px.chunks_exact_mut(4) { p.swap(0, 2); p[3] = 255; }
                out = Ok(Image { w, h, px });
            } else {
                out = Err(format!("Windows could not copy the screen (error {})", GetLastError()));
            }
            SelectObject(dc, old);
            DeleteObject(bmp);
        }
        DeleteDC(dc);
        ReleaseDC(std::ptr::null_mut(), screen);
        out
    }
}

/// Capture `area` without FrameFit's own windows (`own` plus the frame). `placed` are the windows that belong to the
/// picture; with a background other than the screen, everything behind them is replaced. Those in `inside` were fitted
/// without their title bar and must fill the picture up to its corners.
pub fn capture(area: Rect, placed: &[isize], inside: &[isize], background: Background, own: &[isize]) -> Result<Image, String> {
    if area.w < 1 || area.h < 1 { return Err("The frame has no size".into()); }
    let screens: Vec<Rect> = monitors().iter().map(|m| m.rect).collect();
    if !covered(&area, &screens) { return Err("Part of the frame is outside the screen. Move it or make it smaller.".into()); }

    let front = on_screen(placed);
    if front.is_empty() && background != Background::Screen {
        return Err("Fit a window to the frame first, or set the background to Screen".into());
    }
    // Clicking our button made the captured app look inactive.
    if let Some(top) = front.first() {
        if unsafe { GetForegroundWindow() } != *top { activate(*top); std::thread::sleep(std::time::Duration::from_millis(150)); }
    }
    let square = Square::new(inside);
    let _hidden = Hidden::new(own);
    settle();
    if background == Background::Screen { return grab(&area); }

    let order = on_screen(placed);
    let last = *order.last().ok_or("That window was closed")?;
    let shot = |color| { show_backdrop(&area, last, color); settle(); grab(&area) };
    let shots = (shot(0x0000_0000), shot(0x00ff_ffff));
    hide_backdrop();
    let rects: Vec<(Rect, i32)> = order.iter()
        .filter_map(|h| visible_rect(*h).map(|r| (Rect::new(r.x - area.x, r.y - area.y, r.w, r.h), if square.has(*h) { 0 } else { corner_radius(*h) })))
        .collect();
    let cut = cut_out(shots.0?, &shots.1?, &rects);
    Ok(match background { Background::Color(c) => over(cut, c), _ => cut })
}

unsafe fn put(format: u32, parts: &[&[u8]]) -> bool {
    let m = GlobalAlloc(GMEM_MOVEABLE, parts.iter().map(|p| p.len()).sum());
    if m.is_null() { return false; }
    let mut p = GlobalLock(m) as *mut u8;
    for part in parts { std::ptr::copy_nonoverlapping(part.as_ptr(), p, part.len()); p = p.add(part.len()); }
    GlobalUnlock(m);
    if SetClipboardData(format, m).is_null() { GlobalFree(m); return false; }
    true
}

/// Copy as PNG (keeps transparency) and as a plain bitmap over white (every app takes it).
pub fn copy(img: &Image, png: &[u8]) -> Result<(), String> {
    let flat = over(img.clone(), [255; 3]);
    let stride = (img.w * 3 + 3) & !3;
    let mut rows = vec![0u8; stride * img.h];
    for y in 0..img.h {
        let row = &mut rows[(img.h - 1 - y) * stride..];
        for x in 0..img.w {
            let s = &flat.px[(y * img.w + x) * 4..];
            row[x * 3..x * 3 + 3].copy_from_slice(&[s[2], s[1], s[0]]);
        }
    }
    unsafe {
        let head = BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: img.w as i32, biHeight: img.h as i32, biPlanes: 1,
            biBitCount: 24, biCompression: BI_RGB, biSizeImage: rows.len() as u32, ..std::mem::zeroed()
        };
        let head = std::slice::from_raw_parts(&head as *const _ as *const u8, size_of::<BITMAPINFOHEADER>());
        // Another app may hold the clipboard for a moment.
        if !(0..10).any(|_| OpenClipboard(std::ptr::null_mut()) != 0 || { std::thread::sleep(std::time::Duration::from_millis(30)); false }) {
            return Err("Another app is using the clipboard".into());
        }
        EmptyClipboard();
        let ok = put(RegisterClipboardFormatW(wide("PNG").as_ptr()), &[png]) & put(CF_DIB as u32, &[head, &rows]);
        CloseClipboard();
        if ok { Ok(()) } else { Err("Could not copy to the clipboard".into()) }
    }
}
