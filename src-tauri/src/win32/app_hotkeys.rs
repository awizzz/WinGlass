//! Win+1 … Win+0 open the dock's apps, as they do on the Windows taskbar. Windows keeps those
//! shortcuts for its own (hidden) taskbar, so they are caught with a low-level keyboard hook that
//! only looks at digit keys pressed with the Windows key alone; everything else passes through.
//! Win+Shift / Ctrl / Alt + digit are left to Windows.

use std::sync::atomic::{AtomicBool, AtomicU16, Ordering};
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::Foundation::{HINSTANCE, LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    GetAsyncKeyState, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput, VIRTUAL_KEY, VK_CONTROL, VK_LWIN, VK_MENU,
    VK_RWIN, VK_SHIFT,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, HC_ACTION, HHOOK, KBDLLHOOKSTRUCT, LLKHF_INJECTED, MSG, MsgWaitForMultipleObjects, PM_REMOVE, PeekMessageW, QS_ALLINPUT,
    SetWindowsHookExW, TranslateMessage, UnhookWindowsHookEx, WH_KEYBOARD_LL, WM_KEYDOWN, WM_KEYUP, WM_SYSKEYDOWN, WM_SYSKEYUP,
};

use crate::AppState;

static APP: once_cell::sync::OnceCell<AppHandle> = once_cell::sync::OnceCell::new();
/// Digits currently held, one bit each, so auto-repeat fires once.
static HELD: AtomicU16 = AtomicU16::new(0);
static RUNNING: AtomicBool = AtomicBool::new(false);

const VK_0: u32 = 0x30;
const VK_9: u32 = 0x39;
/// An unassigned key, tapped so releasing Win after the shortcut does not open Start.
const MASK_KEY: u16 = 0xE8;

fn down(vk: VIRTUAL_KEY) -> bool {
    unsafe { GetAsyncKeyState(vk.0 as i32) as u16 & 0x8000 != 0 }
}

/// Dock position for a digit key: 1 → 0, …, 9 → 8, 0 → 9.
pub fn slot(vk: u32) -> Option<u8> {
    match vk {
        VK_0 => Some(9),
        v if (VK_0 + 1..=VK_9).contains(&v) => Some((v - VK_0 - 1) as u8),
        _ => None,
    }
}

fn tap_mask_key() {
    let key = |flags: KEYBD_EVENT_FLAGS| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(MASK_KEY), wScan: 0, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
    };
    let inputs = [key(KEYBD_EVENT_FLAGS(0)), key(KEYEVENTF_KEYUP)];
    unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
}

unsafe extern "system" fn hook(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code == HC_ACTION as i32 {
        let kb = unsafe { &*(lparam.0 as *const KBDLLHOOKSTRUCT) };
        if let Some(index) = slot(kb.vkCode).filter(|_| kb.flags.0 & LLKHF_INJECTED.0 == 0) {
            let bit = 1u16 << index;
            match wparam.0 as u32 {
                WM_KEYDOWN | WM_SYSKEYDOWN if (down(VK_LWIN) || down(VK_RWIN)) && !down(VK_SHIFT) && !down(VK_CONTROL) && !down(VK_MENU) => {
                    if HELD.fetch_or(bit, Ordering::SeqCst) & bit == 0
                        && let Some(app) = APP.get()
                    {
                        let _ = app.emit("fork:app-hotkey", index);
                    }
                    tap_mask_key();
                    return LRESULT(1);
                }
                WM_KEYUP | WM_SYSKEYUP => {
                    HELD.fetch_and(!bit, Ordering::SeqCst);
                }
                _ => {}
            }
        }
    }
    unsafe { CallNextHookEx(Some(HHOOK::default()), code, wparam, lparam) }
}

fn enabled(app: &AppHandle) -> bool {
    app.state::<AppState>().settings.read().app_hotkeys
}

/// A thread that installs the hook while the setting is on and removes it when it is turned off.
pub fn start(app: AppHandle) {
    if RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    let _ = APP.set(app.clone());
    let _ = std::thread::Builder::new().name("winglass-app-hotkeys".into()).spawn(move || {
        let mut hook_handle: Option<HHOOK> = None;
        loop {
            let want = enabled(&app);
            match (want, hook_handle) {
                (true, None) => {
                    let module = unsafe { GetModuleHandleW(None) }.ok().map(|m| HINSTANCE(m.0));
                    hook_handle = unsafe { SetWindowsHookExW(WH_KEYBOARD_LL, Some(hook), module, 0) }.ok();
                }
                (false, Some(h)) => {
                    let _ = unsafe { UnhookWindowsHookEx(h) };
                    hook_handle = None;
                    HELD.store(0, Ordering::SeqCst);
                }
                _ => {}
            }
            // Low-level hooks run on this thread's message loop: keep pumping, look at the setting every second.
            unsafe {
                MsgWaitForMultipleObjects(None, false, Duration::from_secs(1).as_millis() as u32, QS_ALLINPUT);
                let mut msg = MSG::default();
                while PeekMessageW(&mut msg, None, 0, 0, PM_REMOVE).as_bool() {
                    let _ = TranslateMessage(&msg);
                    DispatchMessageW(&msg);
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::slot;

    #[test]
    fn digits_map_to_dock_positions() {
        assert_eq!(slot(0x31), Some(0));
        assert_eq!(slot(0x39), Some(8));
        assert_eq!(slot(0x30), Some(9));
        assert_eq!(slot(0x41), None);
    }
}
