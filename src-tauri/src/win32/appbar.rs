//! The dock's own space on screen. It registers as an application desktop toolbar (AppBar), like
//! the Windows taskbar does, so maximized windows stop above it instead of sliding underneath.
//! Released while the dock auto-hides, when the Windows taskbar is kept, and on exit.

use std::sync::atomic::{AtomicIsize, Ordering};

use once_cell::sync::Lazy;
use parking_lot::Mutex;
use tauri::{AppHandle, Manager};
use windows::Win32::Foundation::{HWND, LPARAM, RECT};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow};
use windows::Win32::UI::Shell::{ABE_BOTTOM, ABE_LEFT, ABE_RIGHT, ABE_TOP, ABM_NEW, ABM_QUERYPOS, ABM_REMOVE, ABM_SETPOS, APPBARDATA, SHAppBarMessage};
use windows::Win32::UI::WindowsAndMessaging::WM_APP;

use super::window_manager::{DockEdge, EDGE_MARGIN};
use crate::AppState;

/// The shell's notifications for the AppBar; the dock does not need to act on them.
const CALLBACK: u32 = WM_APP + 0x52;
/// Room between a maximized window and the dock, logical px.
const GAP: f64 = 4.0;

static REGISTERED: AtomicIsize = AtomicIsize::new(0);
static APPLIED: Lazy<Mutex<Option<RECT>>> = Lazy::new(|| Mutex::new(None));

/// The band to reserve along `edge` of `monitor`, `thickness` physical px deep.
pub fn band(monitor: RECT, edge: DockEdge, thickness: i32) -> (u32, RECT) {
    let mut rc = monitor;
    let side = match edge {
        DockEdge::Bottom => {
            rc.top = monitor.bottom - thickness;
            ABE_BOTTOM
        }
        DockEdge::Top => {
            rc.bottom = monitor.top + thickness;
            ABE_TOP
        }
        DockEdge::Left => {
            rc.right = monitor.left + thickness;
            ABE_LEFT
        }
        DockEdge::Right => {
            rc.left = monitor.right - thickness;
            ABE_RIGHT
        }
    };
    (side, rc)
}

fn data(hwnd: HWND, edge: u32, rc: RECT) -> APPBARDATA {
    APPBARDATA { cbSize: std::mem::size_of::<APPBARDATA>() as u32, hWnd: hwnd, uCallbackMessage: CALLBACK, uEdge: edge, rc, lParam: LPARAM(0) }
}

fn reserve(hwnd: HWND, monitor: RECT, edge: DockEdge, thickness: i32) {
    let (side, rc) = band(monitor, edge, thickness);
    // Every SETPOS makes Windows re-lay out maximized windows: only when something changed.
    if REGISTERED.load(Ordering::SeqCst) == hwnd.0 as isize && *APPLIED.lock() == Some(rc) {
        return;
    }
    if REGISTERED.load(Ordering::SeqCst) != hwnd.0 as isize {
        release();
        let mut abd = data(hwnd, side, rc);
        if unsafe { SHAppBarMessage(ABM_NEW, &mut abd) } == 0 {
            return;
        }
        REGISTERED.store(hwnd.0 as isize, Ordering::SeqCst);
    }
    let mut abd = data(hwnd, side, rc);
    unsafe { SHAppBarMessage(ABM_QUERYPOS, &mut abd) };
    // Windows may move the band past another AppBar; keep our depth from where it put the edge.
    match edge {
        DockEdge::Bottom => abd.rc.top = abd.rc.bottom - thickness,
        DockEdge::Top => abd.rc.bottom = abd.rc.top + thickness,
        DockEdge::Left => abd.rc.right = abd.rc.left + thickness,
        DockEdge::Right => abd.rc.left = abd.rc.right - thickness,
    }
    unsafe { SHAppBarMessage(ABM_SETPOS, &mut abd) };
    *APPLIED.lock() = Some(rc);
}

/// Give the space back. Safe to call any time, from any thread.
pub fn release() {
    let hwnd = REGISTERED.swap(0, Ordering::SeqCst);
    *APPLIED.lock() = None;
    if hwnd != 0 {
        let mut abd = data(HWND(hwnd as *mut _), 0, RECT::default());
        unsafe { SHAppBarMessage(ABM_REMOVE, &mut abd) };
    }
}

/// Reserve or release to match the settings. Cheap when nothing changed: called on every relayout
/// and from the dock's housekeeping tick.
pub fn sync(app: &AppHandle) {
    let (wanted, edge, dock_height) = {
        let state = app.state::<AppState>();
        let s = state.settings.read();
        (s.reserve_space && !s.auto_hide_dock && s.taskbar_mode != "native", DockEdge::parse(&s.position), s.dock_height())
    };
    let Some(hwnd) = app.get_webview_window("dock").and_then(|d| d.hwnd().ok()) else { return };
    if !wanted {
        release();
        return;
    }
    let hwnd = HWND(hwnd.0);
    let mut info = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
    if !unsafe { GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), &mut info) }.as_bool() {
        return;
    }
    let scale = app.get_webview_window("dock").and_then(|d| d.scale_factor().ok()).unwrap_or(1.0);
    let thickness = ((EDGE_MARGIN + dock_height + GAP) * scale).round() as i32;
    reserve(hwnd, info.rcMonitor, edge, thickness);
}

#[cfg(test)]
mod tests {
    use super::*;

    const MON: RECT = RECT { left: 0, top: 0, right: 1920, bottom: 1080 };

    #[test]
    fn bands_hug_the_dock_edge() {
        assert_eq!(band(MON, DockEdge::Bottom, 62), (ABE_BOTTOM, RECT { left: 0, top: 1018, right: 1920, bottom: 1080 }));
        assert_eq!(band(MON, DockEdge::Top, 62), (ABE_TOP, RECT { left: 0, top: 0, right: 1920, bottom: 62 }));
        assert_eq!(band(MON, DockEdge::Left, 62), (ABE_LEFT, RECT { left: 0, top: 0, right: 62, bottom: 1080 }));
        assert_eq!(band(MON, DockEdge::Right, 62), (ABE_RIGHT, RECT { left: 1858, top: 0, right: 1920, bottom: 1080 }));
    }
}
