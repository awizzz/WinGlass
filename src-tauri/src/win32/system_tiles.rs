//! System tiles of the fork: light / dark theme, recycle bin, on-screen keyboard, screenshot,
//! notification centre, keep awake and the desktop wallpaper.

use std::sync::mpsc::{self, Sender};

use once_cell::sync::Lazy;
use parking_lot::Mutex;
use serde::Serialize;
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::System::Power::{ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED, SetThreadExecutionState};
use windows::Win32::System::Registry::{HKEY_CURRENT_USER, REG_DWORD, RRF_RT_REG_DWORD, RegGetValueW, RegSetKeyValueW};
use windows::Win32::UI::Input::KeyboardAndMouse::{INPUT, INPUT_0, INPUT_KEYBOARD, KEYBD_EVENT_FLAGS, KEYBDINPUT, KEYEVENTF_KEYUP, SendInput, VIRTUAL_KEY, VK_LWIN};
use windows::Win32::UI::Shell::{SHEmptyRecycleBinW, SHQUERYRBINFO, SHQueryRecycleBinW};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowW, HWND_BROADCAST, PostMessageW, SMTO_ABORTIFHUNG, SPI_SETDESKWALLPAPER, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SendMessageTimeoutW,
    SystemParametersInfoW, WM_CLOSE, WM_SETTINGCHANGE,
};
use windows::core::{PCWSTR, w};

use super::{apps_enum, wide};

const PERSONALIZE: PCWSTR = w!(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");

fn read_dword(name: PCWSTR) -> Option<u32> {
    let mut value = 0u32;
    let mut size = std::mem::size_of::<u32>() as u32;
    unsafe { RegGetValueW(HKEY_CURRENT_USER, PERSONALIZE, name, RRF_RT_REG_DWORD, None, Some(&mut value as *mut u32 as *mut _), Some(&mut size)) }
        .ok()
        .ok()
        .map(|_| value)
}

/// Apps in light mode? (The taskbar / Start follow `SystemUsesLightTheme`; the switch sets both.)
pub fn theme_is_light() -> bool {
    read_dword(w!("AppsUseLightTheme")).unwrap_or(1) != 0
}

pub fn set_theme(light: bool) -> Result<(), String> {
    let value = u32::from(light);
    for name in [w!("AppsUseLightTheme"), w!("SystemUsesLightTheme")] {
        unsafe {
            RegSetKeyValueW(HKEY_CURRENT_USER, PERSONALIZE, name, REG_DWORD.0, Some(&value as *const u32 as *const _), std::mem::size_of::<u32>() as u32)
        }
        .ok()
        .map_err(|e| format!("the theme could not be changed ({e})"))?;
    }
    // Explorer, Settings and every app listening repaint on this broadcast.
    unsafe {
        let _ = SendMessageTimeoutW(HWND_BROADCAST, WM_SETTINGCHANGE, WPARAM(0), LPARAM(w!("ImmersiveColorSet").as_ptr() as isize), SMTO_ABORTIFHUNG, 2000, None);
    }
    Ok(())
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecycleBin {
    pub items: i64,
    pub bytes: i64,
}

pub fn recycle_bin() -> Result<RecycleBin, String> {
    let mut info = SHQUERYRBINFO { cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32, ..Default::default() };
    unsafe { SHQueryRecycleBinW(PCWSTR::null(), &mut info) }.map_err(|e| e.to_string())?;
    Ok(RecycleBin { items: info.i64NumItems, bytes: info.i64Size })
}

/// Empty every drive's bin. Windows asks for confirmation itself.
pub fn empty_recycle_bin() -> Result<(), String> {
    match unsafe { SHEmptyRecycleBinW(None, PCWSTR::null(), 0) } {
        Ok(()) => Ok(()),
        // E_UNEXPECTED: the bin was already empty. Cancelling the confirmation is no error either.
        Err(e) if e.code().0 as u32 == 0x8000_FFFF || e.code().0 as u32 == 0x8007_04C7 => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

fn win_combo(vk: u16) -> Result<(), String> {
    let key = |k: VIRTUAL_KEY, flags: KEYBD_EVENT_FLAGS| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: k, wScan: 0, dwFlags: flags, time: 0, dwExtraInfo: 0 } },
    };
    let none = KEYBD_EVENT_FLAGS(0);
    let inputs = [key(VK_LWIN, none), key(VIRTUAL_KEY(vk), none), key(VIRTUAL_KEY(vk), KEYEVENTF_KEYUP), key(VK_LWIN, KEYEVENTF_KEYUP)];
    let sent = unsafe { SendInput(&inputs, std::mem::size_of::<INPUT>() as i32) };
    if sent as usize == inputs.len() { Ok(()) } else { Err("the key combination could not be sent".into()) }
}

/// One-click system actions. A fixed list: nothing here runs a path or command line it was given.
pub fn action(name: &str) -> Result<(), String> {
    match name {
        // Win+N: the notification centre (and the calendar on Windows 11).
        "notifications" => win_combo(0x4E),
        "screenshot" => apps_enum::shell_open("ms-screenclip:", None),
        "task-manager" => apps_enum::shell_open("taskmgr.exe", None),
        "keyboard" => {
            // The on-screen keyboard toggles: close it when it is open.
            let window = unsafe { FindWindowW(w!("OSKMainClass"), PCWSTR::null()) };
            match window {
                Ok(hwnd) if !hwnd.is_invalid() => unsafe { PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0)) }.map_err(|e| e.to_string()),
                _ => apps_enum::shell_open("osk.exe", None),
            }
        }
        other => Err(format!("unknown system action '{other}'")),
    }
}

/// While on, a parked thread holds the "system and display required" state.
static AWAKE: Lazy<Mutex<Option<Sender<()>>>> = Lazy::new(|| Mutex::new(None));

pub fn keep_awake() -> bool {
    AWAKE.lock().is_some()
}

pub fn set_keep_awake(on: bool) -> bool {
    let mut awake = AWAKE.lock();
    if on && awake.is_none() {
        let (tx, rx) = mpsc::channel::<()>();
        let started = std::thread::Builder::new().name("winglass-keep-awake".into()).spawn(move || {
            // The state belongs to this thread: it lasts until the thread resets it or exits.
            unsafe { SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED) };
            let _ = rx.recv();
            unsafe { SetThreadExecutionState(ES_CONTINUOUS) };
        });
        if started.is_ok() {
            *awake = Some(tx);
        }
    } else if !on
        && let Some(tx) = awake.take()
    {
        let _ = tx.send(());
    }
    awake.is_some()
}

/// Set the desktop wallpaper to an image already on disk.
pub fn set_wallpaper(path: &std::path::Path) -> Result<(), String> {
    let path = wide(&path.to_string_lossy());
    unsafe { SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, Some(path.as_ptr() as *mut _), SPIF_UPDATEINIFILE | SPIF_SENDCHANGE) }.map_err(|e| e.to_string())
}
