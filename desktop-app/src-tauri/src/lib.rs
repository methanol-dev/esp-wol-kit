mod flasher;
mod i18n;
mod mac;
mod serial_com;
mod telegram;
mod win_wol;

use flasher::{DeviceConfigResult, ProvisionConfigInput, ProvisionResult};
use mac::NetworkAdapterInfo;
use serial_com::ComPortInfo;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};
use telegram::{BotVerifyResult, ChatIdResult};
use win_wol::{WolCheckResult, WolFixResult};

struct AppState {
    poll_cancel: Mutex<Arc<AtomicBool>>,
}

#[derive(Clone, serde::Serialize)]
struct ProgressEvent {
    percent: u8,
    stage: String,
}

#[tauri::command]
fn list_network_adapters(lang: Option<String>) -> Result<Vec<NetworkAdapterInfo>, String> {
    let en = i18n::is_en(lang.as_deref());
    mac::list_network_adapters(en)
}

#[tauri::command]
fn get_current_wifi_ssid() -> Option<String> {
    mac::get_current_wifi_ssid()
}

#[tauri::command]
fn list_com_ports(lang: Option<String>) -> Result<Vec<ComPortInfo>, String> {
    let en = i18n::is_en(lang.as_deref());
    serial_com::list_com_ports(en)
}

#[tauri::command]
async fn verify_bot_token(
    token: String,
    api_base: Option<String>,
    lang: Option<String>,
) -> Result<BotVerifyResult, String> {
    let en = i18n::is_en(lang.as_deref());
    telegram::verify_bot_token(&token, api_base.as_deref(), en).await
}

#[tauri::command]
async fn start_poll_chat_id(
    token: String,
    api_base: Option<String>,
    lang: Option<String>,
    state: State<'_, AppState>,
) -> Result<ChatIdResult, String> {
    let en = i18n::is_en(lang.as_deref());
    let flag = {
        let mut guard = state.poll_cancel.lock().unwrap_or_else(|e| e.into_inner());
        guard.store(true, Ordering::Relaxed);
        let next = Arc::new(AtomicBool::new(false));
        *guard = next.clone();
        next
    };
    telegram::poll_chat_id(&token, api_base.as_deref(), flag, en).await
}

#[tauri::command]
fn cancel_poll_chat_id(state: State<'_, AppState>) {
    let guard = state.poll_cancel.lock().unwrap_or_else(|e| e.into_inner());
    guard.store(true, Ordering::Relaxed);
}

#[tauri::command]
async fn flash_and_configure(
    app: AppHandle,
    port_name: String,
    config: ProvisionConfigInput,
    lang: Option<String>,
) -> Result<ProvisionResult, String> {
    let en = i18n::is_en(lang.as_deref().or(Some(config.lang.as_str())));
    tokio::task::spawn_blocking(move || {
        flasher::flash_firmware(
            &port_name,
            en,
            |percent, stage| {
                let _ = app.emit(
                    "flash-progress",
                    ProgressEvent {
                        percent,
                        stage: stage.to_string(),
                    },
                );
            },
            |line| {
                let _ = app.emit("serial-log", line.to_string());
            },
        )?;

        // Wait for ESP8266 boot & LittleFS mount after hard reset
        std::thread::sleep(std::time::Duration::from_millis(1400));

        flasher::provision_config(
            &port_name,
            &config,
            en,
            |percent, stage| {
                let _ = app.emit(
                    "flash-progress",
                    ProgressEvent {
                        percent,
                        stage: stage.to_string(),
                    },
                );
            },
            |line| {
                let _ = app.emit("serial-log", line.to_string());
            },
        )
    })
    .await
    .map_err(|e| format!("{}: {e}", i18n::t(en, "Lỗi tác vụ nền", "Background task error")))?
}

#[tauri::command]
async fn configure_only(
    app: AppHandle,
    port_name: String,
    config: ProvisionConfigInput,
    lang: Option<String>,
) -> Result<ProvisionResult, String> {
    let en = i18n::is_en(lang.as_deref().or(Some(config.lang.as_str())));
    tokio::task::spawn_blocking(move || {
        flasher::provision_config(
            &port_name,
            &config,
            en,
            |percent, stage| {
                let _ = app.emit(
                    "flash-progress",
                    ProgressEvent {
                        percent,
                        stage: stage.to_string(),
                    },
                );
            },
            |line| {
                let _ = app.emit("serial-log", line.to_string());
            },
        )
    })
    .await
    .map_err(|e| format!("{}: {e}", i18n::t(en, "Lỗi tác vụ nền", "Background task error")))?
}

#[tauri::command]
async fn read_esp_config(
    port_name: String,
    lang: Option<String>,
) -> Result<DeviceConfigResult, String> {
    let en = i18n::is_en(lang.as_deref());
    tokio::task::spawn_blocking(move || flasher::read_esp_config(&port_name, en))
        .await
        .map_err(|e| format!("{}: {e}", i18n::t(en, "Lỗi tác vụ nền", "Background task error")))?
}

#[tauri::command]
async fn factory_reset_esp(port_name: String, lang: Option<String>) -> Result<(), String> {
    let en = i18n::is_en(lang.as_deref());
    tokio::task::spawn_blocking(move || flasher::factory_reset_esp(&port_name, en))
        .await
        .map_err(|e| format!("{}: {e}", i18n::t(en, "Lỗi tác vụ nền", "Background task error")))?
}

#[tauri::command]
fn check_windows_wol(adapter_name: String, lang: Option<String>) -> WolCheckResult {
    let en = i18n::is_en(lang.as_deref());
    win_wol::check_windows_wol(&adapter_name, en)
}

#[tauri::command]
async fn apply_windows_wol_elevated(
    adapter_name: String,
    lang: Option<String>,
) -> Result<WolFixResult, String> {
    let en = i18n::is_en(lang.as_deref());
    tokio::task::spawn_blocking(move || win_wol::apply_windows_wol_elevated(&adapter_name, en))
        .await
        .map_err(|e| format!("{}: {e}", i18n::t(en, "Lỗi tác vụ UAC", "UAC task error")))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState {
            poll_cancel: Mutex::new(Arc::new(AtomicBool::new(false))),
        })
        .invoke_handler(tauri::generate_handler![
            list_network_adapters,
            get_current_wifi_ssid,
            list_com_ports,
            verify_bot_token,
            start_poll_chat_id,
            cancel_poll_chat_id,
            flash_and_configure,
            configure_only,
            read_esp_config,
            factory_reset_esp,
            check_windows_wol,
            apply_windows_wol_elevated,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
