//! App menu actions of the fork: End task and Open file location. Both act only on an app the
//! dock lists right now, and End task never touches the processes Windows itself runs on.

use std::collections::BTreeSet;
use std::path::Path;

use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM};
use windows::Win32::System::Threading::{GetCurrentProcessId, OpenProcess, PROCESS_TERMINATE, TerminateProcess};
use windows::Win32::UI::WindowsAndMessaging::EnumChildWindows;
use windows::core::BOOL;

use super::apps_enum::{self, AppEntry};

/// Ending one of these would take the desktop, the shell or the session down with it.
const PROTECTED: &[&str] = &[
    "explorer.exe",
    "dwm.exe",
    "csrss.exe",
    "winlogon.exe",
    "wininit.exe",
    "lsass.exe",
    "services.exe",
    "smss.exe",
    "svchost.exe",
    "sihost.exe",
    "fontdrvhost.exe",
    "applicationframehost.exe",
    "shellexperiencehost.exe",
    "startmenuexperiencehost.exe",
    "searchhost.exe",
    "textinputhost.exe",
];

pub fn is_protected(exe_path: &str) -> bool {
    let name = Path::new(exe_path).file_name().map(|n| n.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    name.is_empty() || PROTECTED.contains(&name.as_str())
}

fn listed(app_id: &str) -> Result<AppEntry, String> {
    apps_enum::list_apps().into_iter().find(|a| a.id == app_id).ok_or_else(|| "this app is not on the dock".to_string())
}

unsafe extern "system" fn child_pid(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let state = unsafe { &mut *(lparam.0 as *mut (u32, u32)) };
    let pid = apps_enum::window_pid(hwnd);
    if pid != state.0 {
        state.1 = pid;
        return BOOL(0);
    }
    BOOL(1)
}

/// The process that owns a window; for a Store app, the app inside ApplicationFrameHost.
fn owner_pid(hwnd: HWND) -> u32 {
    let pid = apps_enum::window_pid(hwnd);
    let host = apps_enum::process_image_path(pid).is_some_and(|p| p.to_ascii_lowercase().ends_with("applicationframehost.exe"));
    if !host {
        return pid;
    }
    let mut state = (pid, 0u32);
    unsafe {
        let _ = EnumChildWindows(Some(hwnd), Some(child_pid), LPARAM(&mut state as *mut _ as isize));
    }
    state.1
}

/// Terminate every process behind the app's windows, like Task Manager's End task.
pub fn end_task(app_id: &str) -> Result<usize, String> {
    let app = listed(app_id)?;
    let own = unsafe { GetCurrentProcessId() };
    let pids: BTreeSet<u32> = app.windows.iter().map(|w| owner_pid(HWND(w.hwnd as *mut _))).filter(|pid| *pid != 0 && *pid != own).collect();
    if pids.is_empty() {
        return Err("this app has no open window".into());
    }
    let mut ended = 0;
    for pid in pids {
        let exe = apps_enum::process_image_path(pid).unwrap_or_default();
        if is_protected(&exe) {
            return Err(format!("{} is part of Windows: it is not ended from the dock", Path::new(&exe).file_name().map(|n| n.to_string_lossy()).unwrap_or_default()));
        }
        unsafe {
            let handle = OpenProcess(PROCESS_TERMINATE, false, pid).map_err(|e| format!("access denied ({e})"))?;
            let result = TerminateProcess(handle, 1);
            let _ = CloseHandle(handle);
            result.map_err(|e| e.to_string())?;
        }
        ended += 1;
    }
    Ok(ended)
}

/// Explorer with the app's executable selected.
pub fn open_file_location(app_id: &str) -> Result<(), String> {
    let app = listed(app_id)?;
    let path = app.exe_path.or(app.pinned_path).filter(|p| !p.contains('"') && Path::new(p).exists()).ok_or("this app has no file on disk")?;
    apps_enum::shell_open("explorer.exe", Some(&format!("/select,\"{path}\"")))
}

#[cfg(test)]
mod tests {
    use super::is_protected;

    #[test]
    fn windows_own_processes_are_never_ended() {
        assert!(is_protected(r"C:\Windows\explorer.exe"));
        assert!(is_protected(r"C:\Windows\System32\SVCHOST.EXE"));
        assert!(is_protected(""));
        assert!(!is_protected(r"C:\Users\me\AppData\Local\Discord\app-1.0\Discord.exe"));
    }
}
