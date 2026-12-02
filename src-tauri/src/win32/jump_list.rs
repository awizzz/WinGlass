//! Recent files in an app's right-click menu, like the taskbar's jump list. Windows keeps that list
//! per AppUserModelID; it is read with IApplicationDocumentLists. The ID comes from one of the
//! app's windows, or from its pinned shortcut. Apps without an explicit ID have no list here.

use std::path::Path;

use serde::Serialize;
use windows::Win32::Foundation::{HWND, PROPERTYKEY};
use windows::Win32::System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance};
use windows::Win32::System::Com::StructuredStorage::PropVariantToBSTR;
use windows::Win32::UI::Shell::Common::IObjectArray;
use windows::Win32::UI::Shell::PropertiesSystem::{GPS_DEFAULT, IPropertyStore, SHGetPropertyStoreForWindow, SHGetPropertyStoreFromParsingName};
use windows::Win32::UI::Shell::{ADLT_RECENT, ApplicationDocumentLists, IApplicationDocumentLists, IShellItem, SIGDN_FILESYSPATH, SIGDN_NORMALDISPLAY};
use windows::core::{GUID, HSTRING};

use super::apps_enum::{self, AppEntry};

/// System.AppUserModel.ID
const PKEY_APP_USER_MODEL_ID: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0x9f4c2855_9f79_4b39_a8d0_e1d42de1d5f3), pid: 5 };
const MAX_ITEMS: u32 = 8;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecentItem {
    pub name: String,
    pub path: String,
}

fn read_id(store: &IPropertyStore) -> Option<String> {
    let value = unsafe { store.GetValue(&PKEY_APP_USER_MODEL_ID) }.ok()?;
    let text = unsafe { PropVariantToBSTR(&value) }.ok()?.to_string();
    (!text.trim().is_empty()).then_some(text)
}

fn app_id(app: &AppEntry) -> Option<String> {
    let from_window = app.windows.iter().find_map(|w| {
        let store: IPropertyStore = unsafe { SHGetPropertyStoreForWindow(HWND(w.hwnd as *mut _)) }.ok()?;
        read_id(&store)
    });
    from_window.or_else(|| {
        let link = app.pinned_path.as_deref()?;
        let store: IPropertyStore = unsafe { SHGetPropertyStoreFromParsingName(&HSTRING::from(link), None, GPS_DEFAULT) }.ok()?;
        read_id(&store)
    })
}

fn list(app: &AppEntry) -> Vec<RecentItem> {
    let Some(id) = app_id(app) else { return Vec::new() };
    let read = || -> windows::core::Result<Vec<RecentItem>> {
        let lists: IApplicationDocumentLists = unsafe { CoCreateInstance(&ApplicationDocumentLists, None, CLSCTX_INPROC_SERVER) }?;
        unsafe { lists.SetAppID(&HSTRING::from(id.as_str())) }?;
        let items: IObjectArray = unsafe { lists.GetList(ADLT_RECENT, MAX_ITEMS) }?;
        let count = unsafe { items.GetCount() }?;
        let mut out = Vec::new();
        for i in 0..count {
            let Ok(item) = (unsafe { items.GetAt::<IShellItem>(i) }) else { continue };
            let name = |kind| unsafe { item.GetDisplayName(kind) }.ok().and_then(|p| {
                let s = unsafe { p.to_string() }.ok();
                unsafe { windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as *const _)) };
                s
            });
            // Only real files and folders on disk: nothing else is opened from the dock.
            if let Some(path) = name(SIGDN_FILESYSPATH).filter(|p| Path::new(p).exists()) {
                out.push(RecentItem { name: name(SIGDN_NORMALDISPLAY).unwrap_or_else(|| path.clone()), path });
            }
        }
        Ok(out)
    };
    read().unwrap_or_default()
}

fn find(app_id: &str) -> Result<AppEntry, String> {
    apps_enum::list_apps().into_iter().find(|a| a.id == app_id).ok_or_else(|| "this app is not on the dock".to_string())
}

pub fn recent(app_id: &str) -> Result<Vec<RecentItem>, String> {
    let app = find(app_id)?;
    apps_enum::with_com(move || list(&app)).ok_or_else(|| "the jump list did not answer".into())
}

/// Open one of the app's recent items; refuses anything that is not in its list right now.
pub fn open(app_id: &str, path: &str) -> Result<(), String> {
    if !recent(app_id)?.iter().any(|item| item.path == path) {
        return Err("this file is not in the app's recent list".into());
    }
    apps_enum::shell_open(path, None)
}

