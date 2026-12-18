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
pub fn check_windows_wol(adapter_name: &str) -> WolCheckResult {
    let fast_startup_enabled = check_fast_startup();
    let (has_usb_serial_driver, driver_details) = check_usb_serial_drivers();
    WolCheckResult {
        fast_startup_enabled,
        has_usb_serial_driver,
        driver_details,
        adapter_name: adapter_name.to_string(),
    }
}

#[cfg(not(target_os = "windows"))]
pub fn check_windows_wol(adapter_name: &str) -> WolCheckResult {
    WolCheckResult {
        fast_startup_enabled: None,
        has_usb_serial_driver: false,
        driver_details: "Chi ho tro tren Windows".to_string(),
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
fn check_usb_serial_drivers() -> (bool, String) {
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
            return (true, format!("Da cai driver: {}", found.join(", ")));
        }
    }

    (
        false,
        "Chua thay driver CH340/CP210x trong kho driver Windows (neu cam mach khong nhan COM, hay cai driver CH340)".to_string(),
    )
}

#[cfg(target_os = "windows")]
pub fn apply_windows_wol_elevated(adapter_name: &str) -> Result<WolFixResult, String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_HIDE;

    let temp_dir = std::env::temp_dir();
    let script_path = temp_dir.join("esp-wol-fix.ps1");
    let result_path = temp_dir.join("esp-wol-fix-result.json");
    let _ = std::fs::remove_file(&result_path);

    let safe_adapter = adapter_name.replace('\'', "''");
    let safe_result = result_path.to_string_lossy().replace('\'', "''");

    let script = format!(
        r#"$ErrorActionPreference = 'Continue'
$details = @()
try {{
    reg add "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Power" /v HiberbootEnabled /t REG_DWORD /d 0 /f | Out-Null
    $details += "Da tat Fast Startup (HiberbootEnabled = 0)"
}} catch {{
    $details += "Khong tat duoc Fast Startup: $($_.Exception.Message)"
}}

$target = '{safe_adapter}'
if ($target) {{
    try {{
        Enable-NetAdapterPowerManagement -Name $target -WakeOnMagicPacket -ErrorAction SilentlyContinue
        Set-NetAdapterAdvancedProperty -Name $target -RegistryKeyword "*WakeOnMagicPacket" -RegistryValue 1 -ErrorAction SilentlyContinue
        Set-NetAdapterAdvancedProperty -Name $target -DisplayName "Wake on Magic Packet" -DisplayValue "Enabled" -ErrorAction SilentlyContinue
        Set-NetAdapterAdvancedProperty -Name $target -DisplayName "Shutdown Wake-On-Lan" -DisplayValue "Enabled" -ErrorAction SilentlyContinue
        $details += "Da bat Wake on Magic Packet tren card mang: $target"
    }} catch {{
        $details += "Loi cau hinh card mang $target : $($_.Exception.Message)"
    }}
}}

$out = @{{
    ok = $true
    message = "Da ap dung cau hinh Wake-on-LAN Windows"
    details = $details
}} | ConvertTo-Json -Compress
[System.IO.File]::WriteAllText('{safe_result}', $out, [System.Text.UTF8Encoding]::new($false))
"#,
        safe_adapter = safe_adapter,
        safe_result = safe_result
    );

    // Write UTF-8 with BOM so Windows PowerShell 5.1 reads cleanly
    let mut bom_content = vec![0xEF, 0xBB, 0xBF];
    bom_content.extend_from_slice(script.as_bytes());
    std::fs::write(&script_path, bom_content)
        .map_err(|e| format!("Khong tao duoc script tam: {e}"))?;

    let params = format!(
        "-NoProfile -ExecutionPolicy Bypass -File \"{}\"",
        script_path.to_string_lossy()
    );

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
        return Err("Nguoi dung da tu choi cap quyen Admin (UAC) hoac khong chay duoc PowerShell".to_string());
    }

    // Wait up to 8 seconds for elevated PowerShell to write result JSON
    for _ in 0..40 {
        if result_path.exists() {
            if let Ok(raw) = std::fs::read_to_string(&result_path) {
                if let Ok(parsed) = serde_json::from_str::<WolFixResult>(&raw) {
                    let _ = std::fs::remove_file(&script_path);
                    let _ = std::fs::remove_file(&result_path);
                    return Ok(parsed);
                }
            }
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }

    Ok(WolFixResult {
        ok: true,
        message: "Da gui lenh cap quyen Admin de bat WOL Windows".to_string(),
        details: vec!["Kiem tra lai trang thai Fast Startup sau vai giay".to_string()],
    })
}

#[cfg(not(target_os = "windows"))]
pub fn apply_windows_wol_elevated(_adapter_name: &str) -> Result<WolFixResult, String> {
    Err("Tinh nang nay chi ho tro tren Windows".to_string())
}
