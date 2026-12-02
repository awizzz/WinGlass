//! Tauri commands added by the awizz fork, kept apart from `commands.rs` so merges from the
//! original stay simple.

use std::time::{Duration, Instant};

use once_cell::sync::Lazy;
use parking_lot::Mutex;
use serde::Serialize;
use serde_json::Value;

use crate::providers::api_poller::CLIENT;
use crate::win32::system_tiles::{self, RecycleBin};

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn system_theme_light() -> bool {
    system_tiles::theme_is_light()
}

#[tauri::command]
pub async fn set_system_theme(light: bool) -> Result<bool, String> {
    blocking(move || system_tiles::set_theme(light).map(|()| system_tiles::theme_is_light())).await
}

#[tauri::command]
pub async fn recycle_bin() -> Result<RecycleBin, String> {
    blocking(system_tiles::recycle_bin).await
}

#[tauri::command]
pub async fn empty_recycle_bin() -> Result<RecycleBin, String> {
    blocking(|| {
        system_tiles::empty_recycle_bin()?;
        system_tiles::recycle_bin()
    })
    .await
}

#[tauri::command]
pub async fn system_action(name: String) -> Result<(), String> {
    blocking(move || system_tiles::action(&name)).await
}

#[tauri::command]
pub async fn app_end_task(app_id: String) -> Result<usize, String> {
    blocking(move || crate::win32::app_actions::end_task(&app_id)).await
}

#[tauri::command]
pub async fn app_open_location(app_id: String) -> Result<(), String> {
    blocking(move || crate::win32::app_actions::open_file_location(&app_id)).await
}

#[tauri::command]
pub fn attention_windows() -> Vec<i64> {
    crate::win32::shell_hook::attention()
}

#[tauri::command]
pub async fn app_recent_files(app_id: String) -> Result<Vec<crate::win32::jump_list::RecentItem>, String> {
    blocking(move || crate::win32::jump_list::recent(&app_id)).await
}

#[tauri::command]
pub async fn app_open_recent_file(app_id: String, path: String) -> Result<(), String> {
    blocking(move || crate::win32::jump_list::open(&app_id, &path)).await
}

#[tauri::command]
pub fn keep_awake(on: Option<bool>) -> bool {
    match on {
        Some(on) => system_tiles::set_keep_awake(on),
        None => system_tiles::keep_awake(),
    }
}

// ---------------------------------------------------------------- wallpaper gallery

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Wallpaper {
    pub title: String,
    pub credit: String,
    pub date: String,
    pub thumb: String,
    pub full: String,
}

const BING: &str = "https://www.bing.com";

/// Bing's picture of the day list: `urlbase` like `/th?id=OHR.Name_FR-FR123`.
pub fn parse_bing(v: &Value) -> Vec<Wallpaper> {
    v["images"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|img| {
            let base = img["urlbase"].as_str().filter(|b| b.starts_with("/th?id=OHR."))?;
            Some(Wallpaper {
                title: img["title"].as_str().unwrap_or_default().to_string(),
                credit: img["copyright"].as_str().unwrap_or_default().to_string(),
                date: img["startdate"].as_str().unwrap_or_default().to_string(),
                thumb: format!("{BING}{base}_400x240.jpg"),
                full: format!("{BING}{base}_UHD.jpg"),
            })
        })
        .collect()
}

type Cached = Option<(Instant, Vec<Wallpaper>)>;
static GALLERY: Lazy<Mutex<Cached>> = Lazy::new(|| Mutex::new(None));

#[tauri::command]
pub async fn wallpaper_gallery(market: Option<String>) -> Result<Vec<Wallpaper>, String> {
    if let Some((at, list)) = GALLERY.lock().as_ref()
        && at.elapsed() < Duration::from_secs(3 * 3600)
    {
        return Ok(list.clone());
    }
    let market = market.filter(|m| m.len() == 5 && m.as_bytes()[2] == b'-').unwrap_or_else(|| "en-US".into());
    let v: Value = CLIENT
        .get(format!("{BING}/HPImageArchive.aspx"))
        .query(&[("format", "js"), ("idx", "0"), ("n", "8"), ("mkt", market.as_str())])
        .send()
        .await
        .map_err(|e| format!("network error: {e}"))?
        .json()
        .await
        .map_err(|e| format!("invalid JSON: {e}"))?;
    let list = parse_bing(&v);
    if list.is_empty() {
        return Err("Bing sent no pictures".into());
    }
    *GALLERY.lock() = Some((Instant::now(), list.clone()));
    Ok(list)
}

/// Download one of the gallery's pictures and make it the wallpaper. Only Bing's own image URLs.
#[tauri::command]
pub async fn set_wallpaper(url: String) -> Result<(), String> {
    let id = url
        .strip_prefix(&format!("{BING}/th?id=OHR."))
        .filter(|rest| rest.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c)))
        .ok_or("only pictures from the gallery can be set")?
        .to_string();
    let dir = std::env::var_os("LOCALAPPDATA").map(std::path::PathBuf::from).ok_or("no LOCALAPPDATA")?.join("winglass").join("wallpapers");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(id.replace("_UHD.jpg", ".jpg"));
    if !path.exists() {
        let bytes = CLIENT.get(&url).send().await.map_err(|e| format!("network error: {e}"))?.error_for_status().map_err(|e| e.to_string())?.bytes().await.map_err(|e| e.to_string())?;
        if bytes.len() < 10_000 || !bytes.starts_with(&[0xFF, 0xD8]) {
            return Err("the picture did not download".into());
        }
        std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    }
    blocking(move || system_tiles::set_wallpaper(&path)).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn bing_list_keeps_only_its_own_images() {
        let v = json!({ "images": [
            { "urlbase": "/th?id=OHR.Lavender_FR-FR123", "title": "Lavande", "copyright": "© Someone", "startdate": "20261202" },
            { "urlbase": "https://evil.example/x", "title": "nope" },
        ] });
        let list = parse_bing(&v);
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].full, "https://www.bing.com/th?id=OHR.Lavender_FR-FR123_UHD.jpg");
        assert_eq!(list[0].thumb, "https://www.bing.com/th?id=OHR.Lavender_FR-FR123_400x240.jpg");
    }
}
