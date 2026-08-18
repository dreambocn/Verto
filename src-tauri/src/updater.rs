use crate::config::get_or_init_bool;
use crate::window::updater_window;
use log::{info, warn};
use tauri_plugin_updater::UpdaterExt;

pub fn check_update(app_handle: tauri::AppHandle) {
    let enable = get_or_init_bool("check_update", true);
    if enable {
        tauri::async_runtime::spawn(async move {
            match app_handle.updater() {
                Ok(updater) => match updater.check().await {
                    Ok(Some(_update)) => {
                        info!("New version available");
                        updater_window();
                    }
                    Ok(None) => {}
                    Err(e) => {
                        warn!("Failed to check update: {}", e);
                    }
                },
                Err(e) => {
                    warn!("Failed to build updater: {}", e);
                }
            }
        });
    }
}
