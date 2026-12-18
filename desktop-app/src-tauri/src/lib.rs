mod flasher;
mod mac;
mod serial_com;
mod telegram;
mod win_wol;

use flasher::{ProvisionConfigInput, ProvisionResult};
use mac::NetworkAdapterInfo;
use serial_com::ComPortInfo;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
use telegram::{BotVerifyResult, ChatIdResult};
use win_wol::{WolCheckResult, WolFixResult};

struct AppState {
    poll_cancel: Arc<AtomicBool>,
}

#[derive(Clone, serde::Serialize)]
struct ProgressEvent {
    percent: u8,
    stage: String,
}

#[tauri::command]
fn list_network_adapters() -> Result<Vec<NetworkAdapterInfo>, String> {
    mac::list_network_adapters()
}

#[tauri::command]
fn get_current_wifi_ssid() -> Option<String> {
    mac::get_current_wifi_ssid()
}

#[tauri::command]
fn list_com_ports() -> Result<Vec<ComPortInfo>, String> {
    serial_com::list_com_ports()
}

#[tauri::command]
async fn verify_bot_token(token: String) -> Result<BotVerifyResult, String> {
    telegram::verify_bot_token(&token).await
}

#[tauri::command]
async fn start_poll_chat_id(
    token: String,
    state: State<'_, AppState>,
) -> Result<ChatIdResult, String> {
    state.poll_cancel.store(false, Ordering::Relaxed);
    let flag = state.poll_cancel.clone();
    telegram::poll_chat_id(&token, flag).await
}

#[tauri::command]
fn cancel_poll_chat_id(state: State<'_, AppState>) {
    state.poll_cancel.store(true, Ordering::Relaxed);
}

#[tauri::command]
async fn flash_and_configure(
    app: AppHandle,
    port_name: String,
    config: ProvisionConfigInput,
) -> Result<ProvisionResult, String> {
    tokio::task::spawn_blocking(move || {
        flasher::flash_firmware(
            &port_name,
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
    .map_err(|e| format!("Loi tac vu nen: {e}"))?
}

#[tauri::command]
async fn configure_only(
    app: AppHandle,
    port_name: String,
    config: ProvisionConfigInput,
) -> Result<ProvisionResult, String> {
    tokio::task::spawn_blocking(move || {
        flasher::provision_config(
            &port_name,
            &config,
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
    .map_err(|e| format!("Loi tac vu nen: {e}"))?
}

#[tauri::command]
fn check_windows_wol(adapter_name: String) -> WolCheckResult {
    win_wol::check_windows_wol(&adapter_name)
}

#[tauri::command]
async fn apply_windows_wol_elevated(adapter_name: String) -> Result<WolFixResult, String> {
    tokio::task::spawn_blocking(move || win_wol::apply_windows_wol_elevated(&adapter_name))
        .await
        .map_err(|e| format!("Loi tac vu UAC: {e}"))?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState {
            poll_cancel: Arc::new(AtomicBool::new(false)),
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
            check_windows_wol,
            apply_windows_wol_elevated,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
