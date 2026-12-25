use crate::i18n::t;
use serde::Serialize;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
#[cfg(target_os = "windows")]
use std::process::Command;

#[derive(Debug, Clone, Serialize)]
pub struct NetworkAdapterInfo {
    pub name: String,
    pub description: String,
    pub mac: String,
    pub adapter_type: String,
    pub is_up: bool,
    pub recommended: bool,
    pub ip: String,
}

pub fn is_virtual_or_vpn(name: &str, desc: &str) -> bool {
    let combined = format!("{} {}", name, desc).to_ascii_lowercase();
    const BLACKLIST: &[&str] = &[
        "virtual",
        "vmware",
        "virtualbox",
        "vbox",
        "hyper-v",
        "vethernet",
        "tailscale",
        "wireguard",
        "zerotier",
        "radmin",
        "hamachi",
        "openvpn",
        "tap-windows",
        "wintun",
        "tun",
        "bluetooth",
        "loopback",
        "teredo",
        "isatap",
        "6to4",
        "miniport",
        "npcap",
        "km-test",
        "wsl",
        "docker",
    ];
    BLACKLIST.iter().any(|kw| combined.contains(kw))
}

#[cfg(target_os = "windows")]
pub fn list_network_adapters(en: bool) -> Result<Vec<NetworkAdapterInfo>, String> {
    let adapters = ipconfig::get_adapters().map_err(|e| {
        format!(
            "{}: {e}",
            t(
                en,
                "Không đọc được danh sách card mạng",
                "Failed to read network adapters"
            )
        )
    })?;
    let mut result = Vec::new();

    for adapter in adapters {
        let addr = match adapter.physical_address() {
            Some(bytes) if bytes.len() == 6 && bytes.iter().any(|&b| b != 0) => bytes,
            _ => continue,
        };

        let name = adapter.friendly_name().to_string();
        let desc = adapter.description().to_string();
        if is_virtual_or_vpn(&name, &desc) {
            continue;
        }

        let adapter_type = match adapter.if_type() {
            ipconfig::IfType::EthernetCsmacd => "ethernet",
            ipconfig::IfType::Ieee80211 => "wifi",
            ipconfig::IfType::SoftwareLoopback | ipconfig::IfType::Tunnel => continue,
            _ => "other",
        };

        let is_up = adapter.oper_status() == ipconfig::OperStatus::IfOperStatusUp;
        let mac = format!(
            "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
            addr[0], addr[1], addr[2], addr[3], addr[4], addr[5]
        );
        let ip = adapter
            .ip_addresses()
            .iter()
            .find(|ip_addr| ip_addr.is_ipv4())
            .map(|ip_addr| ip_addr.to_string())
            .unwrap_or_default();

        result.push(NetworkAdapterInfo {
            name,
            description: desc,
            mac,
            adapter_type: adapter_type.to_string(),
            is_up,
            recommended: false,
            ip,
        });
    }

    // Sort: Ethernet UP > Ethernet DOWN > WiFi UP > others
    result.sort_by_key(|a| {
        let type_rank = match a.adapter_type.as_str() {
            "ethernet" => 0,
            "wifi" => 2,
            _ => 4,
        };
        let up_rank = if a.is_up { 0 } else { 1 };
        (type_rank + up_rank, a.name.clone())
    });

    if let Some(best) = result.iter_mut().find(|a| a.adapter_type == "ethernet" && a.is_up) {
        best.recommended = true;
    } else if let Some(best) = result.iter_mut().find(|a| a.adapter_type == "ethernet") {
        best.recommended = true;
    } else if let Some(first) = result.first_mut() {
        first.recommended = true;
    }

    Ok(result)
}

#[cfg(not(target_os = "windows"))]
pub fn list_network_adapters(_en: bool) -> Result<Vec<NetworkAdapterInfo>, String> {
    Ok(Vec::new())
}

#[cfg(target_os = "windows")]
pub fn get_current_wifi_ssid() -> Option<String> {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let output = Command::new(crate::win_wol::system32_path("netsh.exe"))
        .args(["wlan", "show", "interfaces"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;

    if !output.status.success() {
        return None;
    }

    let text = String::from_utf8_lossy(&output.stdout);
    for line in text.lines() {
        let trimmed = line.trim();
        if let Some((key, val)) = trimmed.split_once(':') {
            if key.trim().eq_ignore_ascii_case("SSID") {
                let ssid = val.trim();
                if !ssid.is_empty() {
                    return Some(ssid.to_string());
                }
            }
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
pub fn get_current_wifi_ssid() -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn virtual_adapters_are_filtered() {
        assert!(is_virtual_or_vpn("Tailscale", "Tailscale Tunnel"));
        assert!(is_virtual_or_vpn("vEthernet (WSL)", "Hyper-V Virtual Ethernet Adapter"));
        assert!(is_virtual_or_vpn("VMware Network Adapter VMnet8", "VMware Virtual"));
        assert!(is_virtual_or_vpn("ZeroTier One", "ZeroTier Virtual Port"));
        assert!(!is_virtual_or_vpn(
            "Ethernet",
            "Realtek PCIe GbE Family Controller"
        ));
        assert!(!is_virtual_or_vpn("Wi-Fi", "Intel(R) Wi-Fi 6 AX200 160MHz"));
    }
}
