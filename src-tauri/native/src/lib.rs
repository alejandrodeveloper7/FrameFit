//! Win32 side of FrameFit. Everything is in physical pixels, so the process must be per-monitor DPI aware
//! (the app's manifest does it; tests call `dpi_aware`).

#[cfg(windows)]
pub mod capture;
#[cfg(windows)]
pub mod desktop;
pub mod geometry;
pub mod image;
#[cfg(windows)]
pub mod overlay;

/// For programs without FrameFit's manifest.
#[cfg(windows)]
pub fn dpi_aware() {
    use windows_sys::Win32::UI::HiDpi::*;
    unsafe { SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); }
}
