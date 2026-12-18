use serde::{Deserialize, Serialize};
use serialport::SerialPort;
use std::io::{Read, Write};
use std::thread;
use std::time::{Duration, Instant};

pub const FIRMWARE_BIN: &[u8] = include_bytes!("../assets/firmware.bin");

const SLIP_END: u8 = 0xC0;
const SLIP_ESC: u8 = 0xDB;
const SLIP_ESC_END: u8 = 0xDC;
const SLIP_ESC_ESC: u8 = 0xDD;

const CMD_FLASH_BEGIN: u8 = 0x02;
const CMD_FLASH_DATA: u8 = 0x03;
const CMD_FLASH_END: u8 = 0x04;
const CMD_SYNC: u8 = 0x08;

const FLASH_BLOCK_SIZE: usize = 0x400; // 1024 bytes per block for ESP8266 ROM
const ESP_CHECKSUM_MAGIC: u8 = 0xEF;

#[derive(Debug, Clone, Deserialize)]
pub struct ProvisionConfigInput {
    pub ssid: String,
    pub pass: String,
    pub mac: String,
    pub pc_name: String,
    pub bot_token: String,
    pub chat_id: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProvisionResult {
    pub ok: bool,
    pub ip: String,
    pub rssi: i32,
    pub bot: String,
    pub mac: String,
}

pub fn slip_encode(payload: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(payload.len() + 8);
    out.push(SLIP_END);
    for &b in payload {
        match b {
            SLIP_END => {
                out.push(SLIP_ESC);
                out.push(SLIP_ESC_END);
            }
            SLIP_ESC => {
                out.push(SLIP_ESC);
                out.push(SLIP_ESC_ESC);
            }
            _ => out.push(b),
        }
    }
    out.push(SLIP_END);
    out
}

pub fn esp_checksum(data: &[u8]) -> u32 {
    let mut state = ESP_CHECKSUM_MAGIC;
    for &b in data {
        state ^= b;
    }
    state as u32
}

/// Faithful ESP8266 ROM bootloader erase size calculation from esptool.py
pub fn esp8266_erase_size(offset: u32, size: u32) -> u32 {
    const FLASH_SECTOR_SIZE: u32 = 0x1000;
    const SECTORS_PER_BLOCK: u32 = 16;

    let sectors_to_erase = size.div_ceil(FLASH_SECTOR_SIZE);
    let start_sector = offset / FLASH_SECTOR_SIZE;
    let head_sectors = SECTORS_PER_BLOCK - (start_sector % SECTORS_PER_BLOCK);

    if sectors_to_erase < head_sectors {
        return sectors_to_erase * FLASH_SECTOR_SIZE;
    }
    ((sectors_to_erase - head_sectors) * 2 + head_sectors) * FLASH_SECTOR_SIZE
}

/// Patch ESP8266 firmware header for DOUT mode + 4MB (40MHz) flash so cheap clone boards boot reliably
pub fn patch_esp8266_header(bin: &[u8]) -> Result<Vec<u8>, String> {
    if bin.len() < 16 || bin[0] != 0xE9 {
        return Err("File firmware.bin khong hop le (thieu magic byte 0xE9)".to_string());
    }
    let mut patched = bin.to_vec();
    patched[2] = 0x03; // DOUT
    patched[3] = 0x40; // 4MB flash size (4), 40MHz (0)
    Ok(patched)
}

fn build_command_packet(cmd: u8, data: &[u8], checksum: u32) -> Vec<u8> {
    let mut pkt = Vec::with_capacity(8 + data.len());
    pkt.push(0x00); // direction = request
    pkt.push(cmd);
    pkt.extend_from_slice(&(data.len() as u16).to_le_bytes());
    pkt.extend_from_slice(&checksum.to_le_bytes());
    pkt.extend_from_slice(data);
    slip_encode(&pkt)
}

fn read_slip_frame(port: &mut dyn SerialPort, timeout: Duration) -> Result<Vec<u8>, String> {
    let deadline = Instant::now() + timeout;
    let mut started = false;
    let mut escaped = false;
    let mut buf = Vec::with_capacity(64);
    let mut byte = [0u8; 1];

    while Instant::now() < deadline {
        match port.read(&mut byte) {
            Ok(1) => {
                let b = byte[0];
                if !started {
                    if b == SLIP_END {
                        started = true;
                    }
                    continue;
                }
                if b == SLIP_END {
                    if !buf.is_empty() {
                        return Ok(buf);
                    }
                    continue;
                }
                if escaped {
                    escaped = false;
                    match b {
                        SLIP_ESC_END => buf.push(SLIP_END),
                        SLIP_ESC_ESC => buf.push(SLIP_ESC),
                        other => buf.push(other),
                    }
                } else if b == SLIP_ESC {
                    escaped = true;
                } else {
                    buf.push(b);
                }
            }
            Ok(_) => {}
            Err(ref e)
                if e.kind() == std::io::ErrorKind::TimedOut
                    || e.kind() == std::io::ErrorKind::WouldBlock => {}
            Err(e) => return Err(format!("Loi doc Serial: {e}")),
        }
    }

    Err("Timeout cho phan hoi bootloader ESP8266".to_string())
}

fn send_rom_command(
    port: &mut dyn SerialPort,
    cmd: u8,
    data: &[u8],
    checksum: u32,
    timeout: Duration,
) -> Result<(), String> {
    let frame = build_command_packet(cmd, data, checksum);
    port.write_all(&frame)
        .map_err(|e| format!("Loi ghi Serial: {e}"))?;
    port.flush().ok();

    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        let remaining = deadline.saturating_duration_since(Instant::now());
        let resp = read_slip_frame(port, remaining.max(Duration::from_millis(50)))?;
        // Response frame: dir(1)=0x01, cmd(1), size(2), value(4), status(2 on ESP8266)
        if resp.len() >= 10 && resp[0] == 0x01 && resp[1] == cmd {
            let status_offset = resp.len() - 2;
            let status = resp[status_offset];
            let err_code = resp[status_offset + 1];
            if status != 0 {
                return Err(format!(
                    "ESP8266 ROM bao loi cmd=0x{:02X} status={} err=0x{:02X}",
                    cmd, status, err_code
                ));
            }
            return Ok(());
        }
    }
    Err(format!("Timeout cho ACK lenh 0x{:02X}", cmd))
}

fn enter_bootloader(port: &mut dyn SerialPort) -> Result<(), String> {
    // Classic NodeMCU / Wemos D1 Mini DTR+RTS auto-reset circuit
    port.write_data_terminal_ready(false)
        .map_err(|e| format!("Khong dieu khien duoc DTR: {e}"))?;
    port.write_request_to_send(true)
        .map_err(|e| format!("Khong dieu khien duoc RTS: {e}"))?;
    thread::sleep(Duration::from_millis(120));

    port.write_data_terminal_ready(true)
        .map_err(|e| format!("Khong dieu khien duoc DTR: {e}"))?;
    port.write_request_to_send(false)
        .map_err(|e| format!("Khong dieu khien duoc RTS: {e}"))?;
    thread::sleep(Duration::from_millis(60));

    port.write_data_terminal_ready(false)
        .map_err(|e| format!("Khong dieu khien duoc DTR: {e}"))?;
    thread::sleep(Duration::from_millis(80));
    port.clear(serialport::ClearBuffer::All).ok();
    Ok(())
}

fn hard_reset_esp(port: &mut dyn SerialPort) {
    let _ = port.write_data_terminal_ready(false);
    let _ = port.write_request_to_send(true);
    thread::sleep(Duration::from_millis(120));
    let _ = port.write_request_to_send(false);
    thread::sleep(Duration::from_millis(50));
}

fn sync_bootloader(port: &mut dyn SerialPort) -> Result<(), String> {
    let mut sync_payload = Vec::with_capacity(36);
    sync_payload.extend_from_slice(&[0x07, 0x07, 0x12, 0x20]);
    sync_payload.extend(std::iter::repeat_n(0x55u8, 32));

    for _ in 0..8 {
        port.clear(serialport::ClearBuffer::Input).ok();
        if send_rom_command(port, CMD_SYNC, &sync_payload, 0, Duration::from_millis(250)).is_ok() {
            // Drain any extra sync replies
            while read_slip_frame(port, Duration::from_millis(40)).is_ok() {}
            return Ok(());
        }
        thread::sleep(Duration::from_millis(60));
    }
    Err("Khong dong bo duoc voi bootloader ESP8266".to_string())
}

pub fn flash_firmware<F, L>(
    port_name: &str,
    mut on_progress: F,
    mut on_log: L,
) -> Result<(), String>
where
    F: FnMut(u8, &str),
    L: FnMut(&str),
{
    let fw = patch_esp8266_header(FIRMWARE_BIN)?;
    on_progress(3, "Dang ket noi Bootloader ESP8266...");

    let baud_rates = [460_800u32, 230_400u32, 115_200u32];
    let mut connected_port: Option<Box<dyn SerialPort>> = None;

    for &baud in &baud_rates {
        on_log(&format!("Thu dong bo bootloader o toc do {} baud...", baud));
        let mut port = serialport::new(port_name, baud)
            .timeout(Duration::from_millis(120))
            .open()
            .map_err(|e| format!("Khong mo duoc cong {}: {}", port_name, e))?;

        enter_bootloader(port.as_mut())?;
        if sync_bootloader(port.as_mut()).is_ok() {
            on_log(&format!("Da dong bo bootloader thanh cong ({} baud).", baud));
            connected_port = Some(port);
            break;
        }
    }

    let mut port = connected_port.ok_or_else(|| {
        "Khong vao duoc che do nap ESP8266. Thu giu nut FLASH tren mach trong khi bam Nap hoac kiem tra cap USB."
            .to_string()
    })?;

    let total_size = fw.len() as u32;
    let num_blocks = fw.len().div_ceil(FLASH_BLOCK_SIZE) as u32;
    let erase_size = esp8266_erase_size(0, total_size);

    on_progress(8, "Dang xoa vung nho Flash...");
    on_log(&format!(
        "Bat dau nap {} bytes ({} blocks, erase {} bytes)...",
        total_size, num_blocks, erase_size
    ));

    let mut begin_data = Vec::with_capacity(16);
    begin_data.extend_from_slice(&erase_size.to_le_bytes());
    begin_data.extend_from_slice(&num_blocks.to_le_bytes());
    begin_data.extend_from_slice(&(FLASH_BLOCK_SIZE as u32).to_le_bytes());
    begin_data.extend_from_slice(&0u32.to_le_bytes()); // offset 0x00000
    send_rom_command(
        port.as_mut(),
        CMD_FLASH_BEGIN,
        &begin_data,
        0,
        Duration::from_secs(18),
    )?;

    for (seq, chunk) in fw.chunks(FLASH_BLOCK_SIZE).enumerate() {
        let mut block = vec![0xFFu8; FLASH_BLOCK_SIZE];
        block[..chunk.len()].copy_from_slice(chunk);

        let mut data_pkt = Vec::with_capacity(16 + FLASH_BLOCK_SIZE);
        data_pkt.extend_from_slice(&(FLASH_BLOCK_SIZE as u32).to_le_bytes());
        data_pkt.extend_from_slice(&(seq as u32).to_le_bytes());
        data_pkt.extend_from_slice(&0u32.to_le_bytes());
        data_pkt.extend_from_slice(&0u32.to_le_bytes());
        data_pkt.extend_from_slice(&block);

        let csum = esp_checksum(&block);
        send_rom_command(
            port.as_mut(),
            CMD_FLASH_DATA,
            &data_pkt,
            csum,
            Duration::from_secs(5),
        )?;

        let pct = 10 + (((seq + 1) * 55) / (num_blocks as usize)) as u8;
        on_progress(
            pct.min(65),
            &format!("Dang nap Firmware ({}/{})", seq + 1, num_blocks),
        );
    }

    // FLASH_END with reboot_flag = 1 (stay in bootloader? 1 = do not reboot automatically, 0 = reboot)
    let mut end_data = Vec::with_capacity(4);
    end_data.extend_from_slice(&1u32.to_le_bytes());
    let _ = send_rom_command(
        port.as_mut(),
        CMD_FLASH_END,
        &end_data,
        0,
        Duration::from_secs(3),
    );

    on_log("Nap Firmware xong. Dang khoi dong lai ESP8266...");
    hard_reset_esp(port.as_mut());
    drop(port);

    Ok(())
}

pub fn provision_config<F, L>(
    port_name: &str,
    cfg: &ProvisionConfigInput,
    mut on_progress: F,
    mut on_log: L,
) -> Result<ProvisionResult, String>
where
    F: FnMut(u8, &str),
    L: FnMut(&str),
{
    on_progress(70, "Dang ket noi giao thuc cau hinh ESP...");
    let mut port = serialport::new(port_name, 115_200)
        .timeout(Duration::from_millis(200))
        .open()
        .map_err(|e| format!("Khong mo duoc cong {} o 115200 baud: {}", port_name, e))?;

    // Ensure ESP is out of reset
    let _ = port.write_data_terminal_ready(false);
    let _ = port.write_request_to_send(false);
    thread::sleep(Duration::from_millis(400));
    port.clear(serialport::ClearBuffer::Input).ok();

    let mut ready = false;
    let mut line_buf = String::new();
    let ping_deadline = Instant::now() + Duration::from_secs(10);

    while Instant::now() < ping_deadline {
        let _ = port.write_all(b"CFG:{\"cmd\":\"ping\"}\n");
        let _ = port.flush();

        let step_deadline = Instant::now() + Duration::from_millis(700);
        while Instant::now() < step_deadline {
            let mut tmp = [0u8; 256];
            if let Ok(n) = port.read(&mut tmp) {
                if n > 0 {
                    let s = String::from_utf8_lossy(&tmp[..n]);
                    line_buf.push_str(&s);
                    while let Some(pos) = line_buf.find('\n') {
                        let line = line_buf[..pos].trim().to_string();
                        line_buf.drain(..=pos);
                        if line.starts_with("ACK:") || line.starts_with("EVT:") {
                            on_log(&format!("[ESP] {}", line));
                        }
                        if let Some(json_str) = line.strip_prefix("ACK:") {
                            if let Ok(v) = serde_json::from_str::<serde_json::Value>(json_str) {
                                if v["ok"].as_bool() == Some(true) {
                                    ready = true;
                                    break;
                                }
                            }
                        }
                    }
                    if ready {
                        break;
                    }
                }
            }
        }
        if ready {
            break;
        }
    }

    if !ready {
        return Err(
            "ESP khong phan hoi lenh cau hinh. Hay chac chan ban da nap Firmware ESP-WOL-Kit."
                .to_string(),
        );
    }

    on_progress(78, "Dang day thong so WiFi & Telegram xuong ESP...");
    let payload = serde_json::json!({
        "cmd": "set",
        "ssid": cfg.ssid.trim(),
        "pass": cfg.pass,
        "mac": cfg.mac.trim(),
        "pc_name": if cfg.pc_name.trim().is_empty() { "My PC" } else { cfg.pc_name.trim() },
        "bot_token": cfg.bot_token.trim(),
        "chat_id": cfg.chat_id.trim(),
    });

    let cmd_line = format!("CFG:{}\n", payload);
    port.write_all(cmd_line.as_bytes())
        .map_err(|e| format!("Loi gui cau hinh qua Serial: {e}"))?;
    port.flush().ok();

    let ack_deadline = Instant::now() + Duration::from_secs(32);
    line_buf.clear();

    while Instant::now() < ack_deadline {
        let mut tmp = [0u8; 256];
        match port.read(&mut tmp) {
            Ok(n) if n > 0 => {
                let s = String::from_utf8_lossy(&tmp[..n]);
                line_buf.push_str(&s);
                while let Some(pos) = line_buf.find('\n') {
                    let line = line_buf[..pos].trim().to_string();
                    line_buf.drain(..=pos);

                    if let Some(evt_json) = line.strip_prefix("EVT:") {
                        on_log(&format!("[ESP] {}", line));
                        if let Ok(v) = serde_json::from_str::<serde_json::Value>(evt_json) {
                            match v["event"].as_str().unwrap_or("") {
                                "wifi_connecting" => {
                                    on_progress(84, "ESP dang ket noi WiFi 2.4GHz...")
                                }
                                "wifi_ok" => {
                                    on_progress(90, "WiFi OK! Dang kiem tra Telegram Bot...")
                                }
                                "tg_testing" => {
                                    on_progress(94, "Dang gui tin nhan test ve Telegram...")
                                }
                                "tg_ok" => on_progress(98, "Telegram Bot da phan hoi OK!"),
                                _ => {}
                            }
                        }
                    } else if let Some(ack_json) = line.strip_prefix("ACK:") {
                        on_log(&format!("[ESP] {}", line));
                        let v: serde_json::Value = serde_json::from_str(ack_json)
                            .map_err(|e| format!("Phan hoi ACK loi JSON: {e}"))?;
                        if v["ok"].as_bool() == Some(true) {
                            on_progress(100, "Hoan tat!");
                            return Ok(ProvisionResult {
                                ok: true,
                                ip: v["ip"].as_str().unwrap_or("").to_string(),
                                rssi: v["rssi"].as_i64().unwrap_or(0) as i32,
                                bot: v["bot"].as_str().unwrap_or("").to_string(),
                                mac: v["mac"].as_str().unwrap_or(&cfg.mac).to_string(),
                            });
                        } else {
                            let msg = v["msg"]
                                .as_str()
                                .unwrap_or("ESP tra ve loi khong xac dinh");
                            return Err(msg.to_string());
                        }
                    }
                }
            }
            Ok(_) => {}
            Err(ref e) if e.kind() == std::io::ErrorKind::TimedOut => {}
            Err(e) => return Err(format!("Mat ket noi Serial khi dang cau hinh: {e}")),
        }
    }

    Err("Timeout cho ESP xac nhan ket noi WiFi & Telegram".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slip_encodes_special_bytes() {
        assert_eq!(
            slip_encode(&[0x01, 0xC0, 0xDB, 0x02]),
            vec![0xC0, 0x01, 0xDB, 0xDC, 0xDB, 0xDD, 0x02, 0xC0]
        );
    }

    #[test]
    fn esp_checksum_matches_spec() {
        assert_eq!(esp_checksum(&[0x00, 0xFF]), 0xEF ^ 0xFF);
    }

    #[test]
    fn erase_size_matches_esptool_formula() {
        assert_eq!(esp8266_erase_size(0, 0x1000), 0x1000);
        assert_eq!(esp8266_erase_size(0, 0x20000), 0x30000);
    }

    #[test]
    fn header_patch_validates_and_sets_dout_4mb() {
        let mut fake = vec![0u8; 32];
        fake[0] = 0xE9;
        let patched = patch_esp8266_header(&fake).expect("valid header");
        assert_eq!(patched[2], 0x03);
        assert_eq!(patched[3], 0x40);

        let bad = vec![0x00u8; 32];
        assert!(patch_esp8266_header(&bad).is_err());
    }
}
