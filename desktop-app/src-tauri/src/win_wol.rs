use crate::i18n::t;
use serde::{Deserialize, Serialize};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
use std::process::Command;

#[derive(Debug, Clone, Serialize)]
pub struct WolCheckResult {
    pub fast_startup_enabled: Option<bool>,
    pub has_usb_serial_driver: bool,
    pub driver_details: String,
    pub adapter_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WolFixResult {
    pub ok: bool,
    pub message: String,
    pub details: Vec<String>,
}

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(target_os = "windows")]
fn encode_powershell_utf16le_base64(script: &str) -> String {
    const TABLE: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut bytes = Vec::with_capacity(script.len() * 2);
    for unit in script.encode_utf16() {
        bytes.extend_from_slice(&unit.to_le_bytes());
    }
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((n >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(n & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

#[cfg(target_os = "windows")]
fn sanitize_adapter_name(raw: &str, en: bool) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.len() > 128
        || trimmed
            .chars()
            .any(|c| c.is_control() || matches!(c, '$' | '`' | ';' | '|' | '&' | '"' | '\''))
    {
        return Err(t(
            en,
            "Tên card mạng chứa ký tự không hợp lệ",
            "Network adapter name contains invalid characters",
        )
        .to_string());
    }
    Ok(trimmed.to_string())
}

#[cfg(target_os = "windows")]
pub fn check_windows_wol(adapter_name: &str, en: bool) -> WolCheckResult {
    let fast_startup_enabled = check_fast_startup();
    let (has_usb_serial_driver, driver_details) = check_usb_serial_drivers(en);
    WolCheckResult {
        fast_startup_enabled,
        has_usb_serial_driver,
        driver_details,
        adapter_name: adapter_name.to_string(),
    }
}

#[cfg(not(target_os = "windows"))]
pub fn check_windows_wol(adapter_name: &str, en: bool) -> WolCheckResult {
    WolCheckResult {
        fast_startup_enabled: None,
        has_usb_serial_driver: false,
        driver_details: t(en, "Chỉ hỗ trợ trên Windows", "Windows only").to_string(),
        adapter_name: adapter_name.to_string(),
    }
}

#[cfg(target_os = "windows")]
fn check_fast_startup() -> Option<bool> {
    let out = Command::new("reg")
        .args([
            "query",
            r"HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Power",
            "/v",
            "HiberbootEnabled",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;

    if !out.status.success() {
        return None;
    }

    let txt = String::from_utf8_lossy(&out.stdout);
    if txt.contains("0x1") {
        Some(true)
    } else if txt.contains("0x0") {
        Some(false)
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
fn check_usb_serial_drivers(en: bool) -> (bool, String) {
    let out = Command::new("pnputil")
        .args(["/enum-drivers"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    if let Ok(res) = out {
        let txt = String::from_utf8_lossy(&res.stdout).to_ascii_lowercase();
        let mut found = Vec::new();
        if txt.contains("ch34") || txt.contains("wch") {
            found.push("CH340/CH341");
        }
        if txt.contains("silab") || txt.contains("cp210") {
            found.push("CP210x");
        }
        if txt.contains("ftdi") {
            found.push("FTDI");
        }
        if !found.is_empty() {
            return (
                true,
                format!(
                    "{}: {}",
                    t(en, "Đã cài driver", "Installed drivers"),
                    found.join(", ")
                ),
            );
        }
    }

    (
        false,
        t(
            en,
            "Chưa thấy driver CH340/CP210x trong kho driver Windows (nếu cắm mạch không nhận COM, hãy cài driver CH340)",
            "No CH340/CP210x driver found in Windows Driver Store (if no COM port appears when plugged in, install the CH340 driver)",
        )
        .to_string(),
    )
}

#[cfg(target_os = "windows")]
pub fn apply_windows_wol_elevated(adapter_name: &str, en: bool) -> Result<WolFixResult, String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;

    let clean_adapter = sanitize_adapter_name(adapter_name, en)?;
    let nonce = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let result_path = std::env::temp_dir().join(format!(
        "esp-wol-fix-{}-{nonce}.json",
        std::process::id()
    ));
    if let Ok(meta) = std::fs::symlink_metadata(&result_path) {
        if meta.file_type().is_symlink() {
            return Err(t(
                en,
                "Phát hiện tệp tạm không an toàn",
                "Unsafe temporary file detected",
            )
            .to_string());
        }
        let _ = std::fs::remove_file(&result_path);
    }
    let safe_result = result_path.to_string_lossy().replace('\'', "''");

    let msg_fast_off = t(
        en,
        "Đã tắt Fast Startup (HiberbootEnabled = 0)",
        "Disabled Fast Startup (HiberbootEnabled = 0)",
    );
    let msg_fast_err = t(
        en,
        "Không tắt được Fast Startup",
        "Failed to disable Fast Startup",
    );
    let msg_nic_ok = t(
        en,
        "Đã bật Wake on Magic Packet trên card mạng",
        "Enabled Wake on Magic Packet on adapter",
    );
    let msg_nic_err = t(
        en,
        "Lỗi cấu hình card mạng",
        "Failed to configure network adapter",
    );
    let msg_done = t(
        en,
        "Đã áp dụng cấu hình Wake-on-LAN Windows",
        "Applied Windows Wake-on-LAN settings",
    );

    // Pass UTF-16LE Base64 script via -EncodedCommand to eliminate command-line quoting risks and avoid dropping .ps1 files
    let ps_script = format!(
        "$ErrorActionPreference = 'Continue'\n\
$details = @()\n\
try {{ reg add 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power' /v HiberbootEnabled /t REG_DWORD /d 0 /f | Out-Null; $details += '{msg_fast_off}' }} catch {{ $details += '{msg_fast_err}' }}\n\
$target = '{clean_adapter}'\n\
if ($target) {{ try {{ Enable-NetAdapterPowerManagement -Name $target -WakeOnMagicPacket -ErrorAction SilentlyContinue; Set-NetAdapterAdvancedProperty -Name $target -RegistryKeyword '*WakeOnMagicPacket' -RegistryValue 1 -ErrorAction SilentlyContinue; Set-NetAdapterAdvancedProperty -Name $target -DisplayName 'Wake on Magic Packet' -DisplayValue 'Enabled' -ErrorAction SilentlyContinue; Set-NetAdapterAdvancedProperty -Name $target -DisplayName 'Shutdown Wake-On-Lan' -DisplayValue 'Enabled' -ErrorAction SilentlyContinue; $details += '{msg_nic_ok}: ' + $target }} catch {{ $details += '{msg_nic_err}: ' + $target }} }}\n\
$out = @{{ ok = $true; message = '{msg_done}'; details = $details }} | ConvertTo-Json -Compress\n\
[System.IO.File]::WriteAllText('{safe_result}', $out, [System.Text.UTF8Encoding]::new($false))"
    );

    let encoded_cmd = encode_powershell_utf16le_base64(&ps_script);
    let params = format!("-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand {encoded_cmd}");

    let verb_w: Vec<u16> = OsStr::new("runas").encode_wide().chain(Some(0)).collect();
    let file_w: Vec<u16> = OsStr::new("powershell.exe")
        .encode_wide()
        .chain(Some(0))
        .collect();
    let params_w: Vec<u16> = OsStr::new(&params).encode_wide().chain(Some(0)).collect();

    let rc = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            verb_w.as_ptr(),
            file_w.as_ptr(),
            params_w.as_ptr(),
            std::ptr::null(),
            SW_HIDE,
        )
    } as isize;

    if rc <= 32 {
        return Err(t(
            en,
            "Người dùng đã từ chối cấp quyền Admin (UAC) hoặc không chạy được PowerShell",
            "Admin permission (UAC) was declined or PowerShell failed to launch",
        )
        .to_string());
    }

    // Wait up to 8 seconds for elevated PowerShell to write result JSON
    for _ in 0..40 {
        if result_path.exists() {
            if let Ok(raw) = std::fs::read_to_string(&result_path) {
                if let Ok(parsed) = serde_json::from_str::<WolFixResult>(&raw) {
                    let _ = std::fs::remove_file(&result_path);
                    return Ok(parsed);
                }
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }

    Ok(WolFixResult {
        ok: true,
        message: t(
            en,
            "Đã gửi lệnh cấp quyền Admin để bật WOL Windows",
            "Elevated command sent to enable Windows WOL",
        )
        .to_string(),
        details: vec![t(
            en,
            "Kiểm tra lại trạng thái Fast Startup sau vài giây",
            "Recheck Fast Startup status in a few seconds",
        )
        .to_string()],
    })
}

#[cfg(not(target_os = "windows"))]
pub fn apply_windows_wol_elevated(_adapter_name: &str, en: bool) -> Result<WolFixResult, String> {
    Err(t(
        en,
        "Tính năng này chỉ hỗ trợ trên Windows",
        "This feature is only supported on Windows",
    )
    .to_string())
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    fn sanitize_adapter_accepts_valid_and_rejects_injection() {
        assert_eq!(sanitize_adapter_name(" Ethernet 2 ", false).unwrap(), "Ethernet 2");
        assert_eq!(sanitize_adapter_name("", false).unwrap(), "");
        assert!(sanitize_adapter_name("Ethernet; calc.exe", false).is_err());
        assert!(sanitize_adapter_name("Eth$(whoami)", false).is_err());
    }

    #[test]
    fn encodes_powershell_utf16le_base64() {
        assert_eq!(encode_powershell_utf16le_base64("abc"), "YQBiAGMA");
    }
}
