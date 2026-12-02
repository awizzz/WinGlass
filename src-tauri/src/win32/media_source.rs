//! « Show the player » for any media source, not only Liner.
//!
//! The SMTC `SourceAppUserModelId` names the player in one of three ways: an executable
//! (`Spotify.exe`, `AIMP.exe`, sometimes a full path), a packaged AUMID
//! (`SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify`), or a browser's own id (`Chrome`, `MSEdge`,
//! Firefox's install-path hash). Opening goes through `apps_enum::launch`, so an existing window
//! is restored and focused, and a player living in the tray (Spotify, AIMP) is relaunched, which
//! single-instance apps answer by showing their window.

use std::collections::HashMap;
use std::path::Path;

use once_cell::sync::Lazy;
use parking_lot::Mutex;
use windows::Win32::Foundation::CloseHandle;
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS,
};

use super::app_search::{self, APPS_FOLDER_PREFIX};
use super::{apps_enum, from_wide};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Source {
    /// Lowercase executable file name, e.g. `spotify.exe`.
    Exe(String),
    /// Packaged app, activated through `shell:AppsFolder`.
    Packaged(String),
}

/// Browsers publish their own AUMID rather than their executable: `(lowercase id prefix, exe, label)`.
/// `308046B0AF4A39CB` is Firefox's id for its default install folder.
const BROWSERS: &[(&str, &str, &str)] = &[
    ("chrome", "chrome.exe", "Chrome"),
    ("msedge", "msedge.exe", "Edge"),
    ("brave", "brave.exe", "Brave"),
    ("vivaldi", "vivaldi.exe", "Vivaldi"),
    ("opera", "opera.exe", "Opera"),
    ("308046b0af4a39cb", "firefox.exe", "Firefox"),
];

pub fn classify(aumid: &str) -> Option<Source> {
    let id = aumid.trim();
    if id.is_empty() {
        return None;
    }
    if id.contains('!') {
        return Some(Source::Packaged(id.to_string()));
    }
    let lower = id.to_ascii_lowercase();
    let file = lower.rsplit(['\\', '/']).next().unwrap_or_default();
    if file.ends_with(".exe") {
        return Some(Source::Exe(file.to_string()));
    }
    if let Some((_, exe, _)) = BROWSERS.iter().find(|(prefix, ..)| lower.starts_with(prefix)) {
        return Some(Source::Exe(exe.to_string()));
    }
    // A bare name ("VLC", "foobar2000") is usually the executable's stem.
    let plain = !file.is_empty() && file.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'));
    plain.then(|| Source::Exe(format!("{file}.exe")))
}

/// Label known without asking Windows: browsers, and the app part of a packaged AUMID.
pub fn static_label(aumid: &str) -> Option<String> {
    let lower = aumid.trim().to_ascii_lowercase();
    if let Some((.., label)) = BROWSERS.iter().find(|(prefix, ..)| lower.starts_with(prefix)) {
        return Some(label.to_string());
    }
    let (_, app) = aumid.trim().split_once('!')?;
    // `Microsoft.ZuneMusic` -> `ZuneMusic`: the last dotted part reads best.
    app.rsplit('.').next().filter(|s| !s.is_empty()).map(str::to_string)
}

/// Full path of a running process whose executable file name is `file` (lowercase).
fn running_exe_path(file: &str) -> Option<String> {
    let windowed = apps_enum::enumerate_windows()
        .into_iter()
        .find(|w| Path::new(&w.exe).file_name().is_some_and(|n| n.eq_ignore_ascii_case(file)));
    if let Some(window) = windowed {
        return Some(window.exe);
    }
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0).ok()?;
        let mut entry = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut found = None;
        if Process32FirstW(snapshot, &mut entry).is_ok() {
            loop {
                if from_wide(&entry.szExeFile).eq_ignore_ascii_case(file) {
                    found = apps_enum::process_image_path(entry.th32ProcessID);
                    if found.is_some() {
                        break;
                    }
                }
                if Process32NextW(snapshot, &mut entry).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snapshot);
        found
    }
}

/// Bring the player behind `aumid` to the front (or start it again from its running executable).
pub fn open(aumid: &str) -> Result<(), String> {
    match classify(aumid).ok_or("this player cannot be opened from the dock")? {
        Source::Packaged(id) => apps_enum::launch(&format!("{APPS_FOLDER_PREFIX}{id}")),
        Source::Exe(file) => {
            let path = running_exe_path(&file).ok_or_else(|| format!("{file} is not running"))?;
            apps_enum::launch(&path)
        }
    }
}

static LABELS: Lazy<Mutex<HashMap<String, String>>> = Lazy::new(|| Mutex::new(HashMap::new()));

/// Player name for « Show Spotify », or empty when unknown. Cached per AUMID: the media snapshot
/// asks on every refresh.
pub fn label(aumid: &str) -> String {
    if let Some(hit) = LABELS.lock().get(aumid) {
        return hit.clone();
    }
    let name = match classify(aumid) {
        Some(Source::Packaged(id)) => app_search::indexed_name(&format!("{APPS_FOLDER_PREFIX}{id}")).or_else(|| static_label(aumid)),
        Some(Source::Exe(file)) => static_label(aumid).or_else(|| running_exe_path(&file).map(|path| apps_enum::friendly_name(&path))),
        None => None,
    }
    .unwrap_or_default();
    let mut labels = LABELS.lock();
    if labels.len() >= 32 {
        labels.clear();
    }
    labels.insert(aumid.to_string(), name.clone());
    name
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn executables_and_paths_name_the_exe() {
        assert_eq!(classify("Spotify.exe"), Some(Source::Exe("spotify.exe".into())));
        assert_eq!(classify(r"C:\Program Files\AIMP\AIMP.exe"), Some(Source::Exe("aimp.exe".into())));
        assert_eq!(classify("VLC"), Some(Source::Exe("vlc.exe".into())));
        assert_eq!(classify("  "), None);
        assert_eq!(classify("Some Player"), None, "spaces are not an executable stem");
    }

    #[test]
    fn browsers_map_to_their_executable() {
        assert_eq!(classify("Chrome"), Some(Source::Exe("chrome.exe".into())));
        assert_eq!(classify("MSEdge"), Some(Source::Exe("msedge.exe".into())));
        assert_eq!(classify("308046B0AF4A39CB"), Some(Source::Exe("firefox.exe".into())));
        assert_eq!(static_label("MSEdge").as_deref(), Some("Edge"));
        assert_eq!(static_label("308046B0AF4A39CB").as_deref(), Some("Firefox"));
    }

    #[test]
    fn packaged_ids_are_activated_by_aumid() {
        let spotify = "SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify";
        assert_eq!(classify(spotify), Some(Source::Packaged(spotify.into())));
        assert_eq!(static_label(spotify).as_deref(), Some("Spotify"));
        assert_eq!(static_label("Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic").as_deref(), Some("ZuneMusic"));
        assert_eq!(static_label("Spotify.exe"), None);
    }
}
