//! On a real desktop: open a window, fit it to a frame, capture it and count pixels.
//! One test, because the desktop is shared.

#![cfg(windows)]

use framefit_native::capture::{capture, copy, Background};
use framefit_native::desktop::{inner_rect, monitors, place, visible_rect, wide, windows, Square};
use framefit_native::geometry::Rect;
use framefit_native::image::{to_png, Image};
use framefit_native::{dpi_aware, overlay};
use std::sync::atomic::{AtomicI32, Ordering::SeqCst};
use std::sync::mpsc::channel;
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::RegisterHotKey;
use windows_sys::Win32::UI::WindowsAndMessaging::*;

const RED: COLORREF = 0x0000_00ff;
static MIN_W: AtomicI32 = AtomicI32::new(0);

unsafe extern "system" fn window_proc(h: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    if msg == WM_GETMINMAXINFO && MIN_W.load(SeqCst) > 0 {
        (*(lp as *mut MINMAXINFO)).ptMinTrackSize.x = MIN_W.load(SeqCst);
        return 0;
    }
    DefWindowProcW(h, msg, wp, lp)
}

/// A normal resizable window with a red inside, plus FrameFit's own windows, on a thread with a message loop.
fn open() -> isize {
    let (tx, rx) = channel();
    std::thread::spawn(move || unsafe {
        overlay::create(|_| {}).unwrap();
        let class = wide("FrameFitTest");
        let mut c: WNDCLASSW = std::mem::zeroed();
        c.lpfnWndProc = Some(window_proc);
        c.lpszClassName = class.as_ptr();
        c.hbrBackground = CreateSolidBrush(RED);
        RegisterClassW(&c);
        let h = CreateWindowExW(0, class.as_ptr(), wide("Test window").as_ptr(), WS_OVERLAPPEDWINDOW | WS_VISIBLE, 30, 40, 300, 200,
            std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null_mut(), std::ptr::null());
        tx.send(h as isize).unwrap();
        let mut m: MSG = std::mem::zeroed();
        while GetMessageW(&mut m, std::ptr::null_mut(), 0, 0) > 0 { TranslateMessage(&m); DispatchMessageW(&m); }
    });
    rx.recv().unwrap()
}

fn at(i: &Image, x: i32, y: i32) -> [u8; 4] { i.px[(y as usize * i.w + x as usize) * 4..][..4].try_into().unwrap() }

#[test]
fn fit_and_capture() {
    dpi_aware();
    let screen = monitors().into_iter().next().expect("a monitor").rect;
    println!("screen {screen:?}");
    let id = open();
    std::thread::sleep(std::time::Duration::from_millis(500));
    assert!(windows().iter().all(|w| w.id != id), "own windows are not listed");

    // The visible part lands exactly on the frame.
    let area = Rect::new(screen.x + 101, screen.y + 83, 641, 403);
    overlay::set_area(area);
    overlay::show_frame(true);
    let p = place(id, area, false).unwrap();
    assert_eq!(p.rect, area);
    assert_eq!(visible_rect(id as HWND), Some(area));

    // The frame itself is not in the picture, even a frame drawn over it.
    let shot = capture(area, &[id], &[], Background::Screen, &[]).unwrap();
    assert_eq!((shot.w, shot.h), (641, 403));
    assert_eq!(at(&shot, 320, 300), [255, 0, 0, 255], "inside of the window");
    let accent = [0x7d, 0x8c, 0xff, 255];
    assert!(shot.px.chunks_exact(4).all(|p| p != accent), "the frame shows in the capture");
    let wide_area = Rect::new(area.x - 40, area.y - 40, area.w + 80, area.h + 80);
    let shot = capture(wide_area, &[id], &[], Background::Screen, &[]).unwrap();
    println!("wider shot, corner {:?}", at(&shot, 0, 0));
    if std::env::var_os("FRAMEFIT_REAL_WINDOWS").is_some() {
        assert!(shot.px.chunks_exact(4).all(|p| p != accent), "the frame is not excluded from the capture");
    }

    // Around the window: transparent, or the chosen color. The window itself is untouched.
    let cut = capture(wide_area, &[id], &[], Background::Transparent, &[]).unwrap();
    assert_eq!(at(&cut, 360, 340), [255, 0, 0, 255]);
    assert!(at(&cut, 0, 0)[3] < 128, "background still there: {:?}", at(&cut, 0, 0));
    let blue = capture(wide_area, &[id], &[], Background::Color([0, 0, 200]), &[]).unwrap();
    let c = at(&blue, 0, 0);
    assert!(c[0] == 0 && c[1] == 0 && c[2] > 100 && c[3] == 255, "{c:?}");
    copy(&cut, &to_png(&cut).unwrap()).unwrap();
    unsafe { assert!(IsClipboardFormat()); }

    // An app with a minimum size: say what it really got.
    MIN_W.store(500, SeqCst);
    let p = place(id, Rect::new(area.x, area.y, 200, 300), false).unwrap();
    assert!(p.rect.w > 400 && p.rect.h == 300, "{:?}", p.rect);
    assert_eq!(p.before, area);
    MIN_W.store(0, SeqCst);

    // Maximized windows are restored first.
    unsafe { ShowWindow(id as HWND, SW_MAXIMIZE); }
    std::thread::sleep(std::time::Duration::from_millis(300));
    assert_eq!(place(id, area, false).unwrap().rect, area);

    // Only the inside: the title bar stays out, and the picture is full up to its corners.
    let p = place(id, area, true).unwrap();
    assert_eq!(p.rect, area);
    assert_eq!(inner_rect(id as HWND), Some(area));
    assert!(visible_rect(id as HWND).unwrap().y < area.y - 10, "no title bar above");
    let shot = capture(area, &[id], &[id], Background::Transparent, &[]).unwrap();
    assert!(shot.px.chunks_exact(4).all(|p| p == [255, 0, 0, 255]), "something else than the inside of the window");

    // Hotkey: ours, or taken.
    let (ctrl_shift, f9, f10) = (6, 0x78, 0x79);
    unsafe { assert!(RegisterHotKey(std::ptr::null_mut(), 7, ctrl_shift, f10) != 0); }
    assert!(overlay::set_hotkey(ctrl_shift, f9));
    assert!(!overlay::set_hotkey(ctrl_shift, f10));
    assert!(overlay::set_hotkey(0, 0));

    // A window of another process, when the system has Notepad.
    if let Ok(mut other) = std::process::Command::new("notepad.exe").spawn() {
        let found = (0..50).find_map(|_| {
            std::thread::sleep(std::time::Duration::from_millis(100));
            windows().into_iter().find(|w| w.app.eq_ignore_ascii_case("notepad"))
        });
        if let Some(w) = found {
            assert_eq!(place(w.id, area, false).unwrap().rect, area);
            assert_eq!(place(w.id, area, true).unwrap().rect, area);
            println!("notepad fitted; square corners accepted: {}", Square::new(&[w.id]).has(w.id as HWND));
        } else { println!("no notepad window"); }
        let _ = other.kill();
    }

    // Off the screen: refuse, do not deliver black pixels.
    assert!(capture(Rect::new(screen.right() - 10, 0, 40, 40), &[], &[], Background::Screen, &[]).is_err()
        || monitors().len() > 1);
    unsafe { PostMessageW(id as HWND, WM_CLOSE, 0, 0); }
    std::thread::sleep(std::time::Duration::from_millis(300));
    assert!(place(id, area, false).is_err());
}

#[allow(non_snake_case)]
unsafe fn IsClipboardFormat() -> bool {
    use windows_sys::Win32::System::DataExchange::*;
    IsClipboardFormatAvailable(RegisterClipboardFormatW(wide("PNG").as_ptr())) != 0 && IsClipboardFormatAvailable(8) != 0
}
