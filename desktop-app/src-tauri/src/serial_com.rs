use crate::i18n::t;
use serde::Serialize;
use serialport::SerialPortType;

#[derive(Debug, Clone, Serialize)]
pub struct ComPortInfo {
    pub port_name: String,
    pub label: String,
    pub vid: Option<u16>,
    pub pid: Option<u16>,
    pub is_esp_likely: bool,
}

fn identify_usb_chip(vid: u16, pid: u16) -> Option<&'static str> {
    match (vid, pid) {
        (0x1A86, 0x7523) | (0x1A86, 0x5523) | (0x1A86, 0x55D4) => Some("CH340/CH9102"),
        (0x10C4, 0xEA60) | (0x10C4, 0xEA70) => Some("CP2102"),
        (0x0403, 0x6001) | (0x0403, 0x6015) => Some("FTDI"),
        _ => None,
    }
}

pub fn list_com_ports(en: bool) -> Result<Vec<ComPortInfo>, String> {
    let ports = serialport::available_ports().map_err(|e| {
        format!(
            "{}: {e}",
            t(en, "Không quét được cổng COM", "Failed to scan COM ports")
        )
    })?;
    let mut result = Vec::new();

    for p in ports {
        match p.port_type {
            SerialPortType::UsbPort(info) => {
                let chip = identify_usb_chip(info.vid, info.pid);
                let product = info.product.unwrap_or_default();
                let label = match chip {
                    Some(c) => format!("{} ({})", p.port_name, c),
                    None if !product.is_empty() => format!("{} ({})", p.port_name, product),
                    None => format!("{} (USB {:04X}:{:04X})", p.port_name, info.vid, info.pid),
                };
                result.push(ComPortInfo {
                    port_name: p.port_name,
                    label,
                    vid: Some(info.vid),
                    pid: Some(info.pid),
                    is_esp_likely: chip.is_some(),
                });
            }
            _ => {
                result.push(ComPortInfo {
                    port_name: p.port_name.clone(),
                    label: format!("{} (Serial)", p.port_name),
                    vid: None,
                    pid: None,
                    is_esp_likely: false,
                });
            }
        }
    }

    result.sort_by_key(|p| (!p.is_esp_likely, p.port_name.clone()));
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_common_esp_usb_bridges() {
        assert_eq!(identify_usb_chip(0x1A86, 0x7523), Some("CH340/CH9102"));
        assert_eq!(identify_usb_chip(0x10C4, 0xEA60), Some("CP2102"));
        assert_eq!(identify_usb_chip(0x0403, 0x6001), Some("FTDI"));
        assert_eq!(identify_usb_chip(0x1234, 0x5678), None);
    }
}
