//! The messages Windows sends its taskbar, heard by the dock too (RegisterShellHookWindow): a
//! window opened, closed, renamed or brought to the front refreshes the dock at once instead of on
//! its next poll, and a window that flashes for attention (FlashWindowEx, e.g. a new Discord
//! message) is marked until it is activated, like the orange button on the taskbar.

use std::collections::HashSet;

use once_cell::sync::{Lazy, OnceCell};
use parking_lot::Mutex;
use tauri::{AppHandle, Emitter};
use windows::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, GetMessageW, IsWindow, MSG, RegisterClassW, RegisterShellHookWindow, RegisterWindowMessageW, TranslateMessage,
    WINDOW_EX_STYLE, WNDCLASSW, WS_EX_TOOLWINDOW, WS_POPUP,
};
use windows::core::w;

const HSHELL_WINDOWCREATED: usize = 1;
const HSHELL_WINDOWDESTROYED: usize = 2;
const HSHELL_WINDOWACTIVATED: usize = 4;
const HSHELL_REDRAW: usize = 6;
const HSHELL_RUDEAPPACTIVATED: usize = 0x8004;
const HSHELL_FLASH: usize = 0x8006;

static APP: OnceCell<AppHandle> = OnceCell::new();
static SHELLHOOK: OnceCell<u32> = OnceCell::new();
static FLASHING: Lazy<Mutex<HashSet<isize>>> = Lazy::new(|| Mutex::new(HashSet::new()));
static LAST_REDRAW: std::sync::atomic::AtomicI64 = std::sync::atomic::AtomicI64::new(0);

/// What a shell message does to the set of windows asking for attention.
#[derive(Debug, PartialEq, Eq)]
pub enum Change {
    Flash,
    Clear,
    Refresh,
    Ignore,
}

pub fn classify(code: usize) -> Change {
    match code {
        HSHELL_FLASH => Change::Flash,
        HSHELL_WINDOWACTIVATED | HSHELL_RUDEAPPACTIVATED | HSHELL_WINDOWDESTROYED => Change::Clear,
        HSHELL_WINDOWCREATED | HSHELL_REDRAW => Change::Refresh,
        _ => Change::Ignore,
    }
}

unsafe extern "system" fn wnd_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if SHELLHOOK.get() == Some(&msg) {
        let window = lparam.0;
        let change = classify(wparam.0);
        match change {
            Change::Flash => {
                FLASHING.lock().insert(window);
            }
            Change::Clear => {
                FLASHING.lock().remove(&window);
            }
            Change::Refresh | Change::Ignore => {}
        }
        // Titles change many times a second in some apps: at most one refresh per 300 ms for those.
        let throttled = wparam.0 == HSHELL_REDRAW && {
            let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
            now - LAST_REDRAW.swap(now, std::sync::atomic::Ordering::SeqCst) < 300
        };
        if change != Change::Ignore
            && !throttled
            && let Some(app) = APP.get()
        {
            // The dock reloads its app list on this event (60 ms later, coalesced).
            let _ = app.emit_to("dock", "apps:foreground", window as i64);
        }
        return LRESULT(0);
    }
    unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
}

/// Windows currently flashing for attention (closed ones dropped).
pub fn attention() -> Vec<i64> {
    let mut set = FLASHING.lock();
    set.retain(|h| unsafe { IsWindow(Some(HWND(*h as *mut _))).as_bool() });
    set.iter().map(|h| *h as i64).collect()
}

pub fn start(app: AppHandle) {
    if APP.set(app).is_err() {
        return;
    }
    let _ = std::thread::Builder::new().name("winglass-shell-hook".into()).spawn(|| unsafe {
        let Ok(module) = GetModuleHandleW(None) else { return };
        let class = w!("WinGlassShellHook");
        let wc = WNDCLASSW { lpfnWndProc: Some(wnd_proc), hInstance: module.into(), lpszClassName: class, ..Default::default() };
        RegisterClassW(&wc);
        // A top-level window that is never shown: shell hook messages only reach top-level windows.
        let Ok(hwnd) = CreateWindowExW(WINDOW_EX_STYLE(WS_EX_TOOLWINDOW.0), class, w!(""), WS_POPUP, 0, 0, 0, 0, None, None, Some(module.into()), None) else {
            return;
        };
        let _ = SHELLHOOK.set(RegisterWindowMessageW(w!("SHELLHOOK")));
        if !RegisterShellHookWindow(hwnd).as_bool() {
            return;
        }
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shell_codes_map_to_changes() {
        assert_eq!(classify(0x8006), Change::Flash);
        assert_eq!(classify(4), Change::Clear);
        assert_eq!(classify(0x8004), Change::Clear);
        assert_eq!(classify(2), Change::Clear);
        assert_eq!(classify(1), Change::Refresh);
        assert_eq!(classify(6), Change::Refresh);
        assert_eq!(classify(13), Change::Ignore);
    }
}
