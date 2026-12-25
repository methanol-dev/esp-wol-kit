use crate::i18n::t;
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
const MAX_SLIP_FRAME_LEN: usize = 65_536;
const MAX_SERIAL_LINE_BUF: usize = 4096;

fn push_serial_bytes(raw_buf: &mut Vec<u8>, chunk: &[u8]) -> Vec<String> {
    let mut lines = Vec::new();
    for &b in chunk {
        if b == b'\n' {
            let line = String::from_utf8_lossy(raw_buf).trim().to_string();
            raw_buf.clear();
            lines.push(line);
        } else if raw_buf.len() < MAX_SERIAL_LINE_BUF {
            raw_buf.push(b);
        }
    }
    lines
}

fn default_lang() -> String {
    "vi".to_string()
}

#[derive(Debug, Clone, Deserialize)]
pub struct ProvisionConfigInput {
    pub ssid: String,
    pub pass: String,
    pub mac: String,
    pub pc_name: String,
    pub bot_token: String,
    pub chat_id: String,
    #[serde(default = "default_lang")]
    pub lang: String,
    #[serde(default)]
    pub pc_ip: String,
    #[serde(default)]
    pub api_base: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProvisionResult {
    pub ok: bool,
    pub ip: String,
    pub rssi: i32,
    pub bot: String,
    pub mac: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct DeviceConfigResult {
    pub ssid: String,
    pub mac: String,
    pub pc_name: String,
    pub pc_ip: String,
    pub chat_id: String,
    pub api_base: String,
    pub lang: String,
    pub has_pass: bool,
    pub has_token: bool,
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
        return Err("File firmware.bin không hợp lệ (thiếu magic byte 0xE9)".to_string());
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

fn read_slip_frame(
    port: &mut dyn SerialPort,
    timeout: Duration,
    en: bool,
) -> Result<Vec<u8>, String> {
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
                    if buf.len() >= MAX_SLIP_FRAME_LEN {
                        return Err(t(
                            en,
                            "Phản hồi bootloader ESP8266 vượt quá kích thước cho phép",
                            "ESP8266 bootloader response exceeded maximum allowed size",
                        )
                        .to_string());
                    }
                    match b {
                        SLIP_ESC_END => buf.push(SLIP_END),
                        SLIP_ESC_ESC => buf.push(SLIP_ESC),
                        other => buf.push(other),
                    }
                } else if b == SLIP_ESC {
                    escaped = true;
                } else {
                    if buf.len() >= MAX_SLIP_FRAME_LEN {
                        return Err(t(
                            en,
                            "Phản hồi bootloader ESP8266 vượt quá kích thước cho phép",
                            "ESP8266 bootloader response exceeded maximum allowed size",
                        )
                        .to_string());
                    }
                    buf.push(b);
                }
            }
            Ok(_) => {}
            Err(ref e)
                if e.kind() == std::io::ErrorKind::TimedOut
                    || e.kind() == std::io::ErrorKind::WouldBlock => {}
            Err(e) => {
                return Err(format!(
                    "{}: {e}",
                    t(en, "Lỗi đọc Serial", "Serial read error")
                ))
            }
        }
    }

    Err(t(
        en,
        "Hết thời gian chờ phản hồi bootloader ESP8266",
        "Timed out waiting for ESP8266 bootloader response",
    )
    .to_string())
}

fn send_rom_command(
    port: &mut dyn SerialPort,
    cmd: u8,
    data: &[u8],
    checksum: u32,
    timeout: Duration,
    en: bool,
) -> Result<(), String> {
    let frame = build_command_packet(cmd, data, checksum);
    port.write_all(&frame).map_err(|e| {
        format!(
            "{}: {e}",
            t(en, "Lỗi ghi Serial", "Serial write error")
        )
    })?;
    port.flush().ok();

    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        let remaining = deadline.saturating_duration_since(Instant::now());
        let resp = read_slip_frame(port, remaining.max(Duration::from_millis(50)), en)?;
        // Response frame: dir(1)=0x01, cmd(1), size(2), value(4), status(2 on ESP8266)
        if resp.len() >= 10 && resp[0] == 0x01 && resp[1] == cmd {
            let status_offset = resp.len() - 2;
            let status = resp[status_offset];
            let err_code = resp[status_offset + 1];
            if status != 0 {
                return Err(format!(
                    "{} cmd=0x{:02X} status={} err=0x{:02X}",
                    t(en, "ESP8266 ROM báo lỗi", "ESP8266 ROM error"),
                    cmd,
                    status,
                    err_code
                ));
            }
            return Ok(());
        }
    }
    Err(format!(
        "{} 0x{:02X}",
        t(en, "Hết thời gian chờ ACK lệnh", "Timed out waiting for ACK of command"),
        cmd
    ))
}

fn enter_bootloader(port: &mut dyn SerialPort, slow_profile: bool, en: bool) -> Result<(), String> {
    // Classic NodeMCU / Wemos D1 Mini DTR+RTS auto-reset circuit (slow profile handles large reset caps)
    let (d1, d2, d3) = if slow_profile {
        (250, 120, 100)
    } else {
        (120, 60, 80)
    };
    port.write_data_terminal_ready(false)
        .map_err(|e| format!("{}: {e}", t(en, "Không điều khiển được DTR", "Failed to control DTR")))?;
    port.write_request_to_send(true)
        .map_err(|e| format!("{}: {e}", t(en, "Không điều khiển được RTS", "Failed to control RTS")))?;
    thread::sleep(Duration::from_millis(d1));

    port.write_data_terminal_ready(true)
        .map_err(|e| format!("{}: {e}", t(en, "Không điều khiển được DTR", "Failed to control DTR")))?;
    port.write_request_to_send(false)
        .map_err(|e| format!("{}: {e}", t(en, "Không điều khiển được RTS", "Failed to control RTS")))?;
    thread::sleep(Duration::from_millis(d2));

    port.write_data_terminal_ready(false)
        .map_err(|e| format!("{}: {e}", t(en, "Không điều khiển được DTR", "Failed to control DTR")))?;
    thread::sleep(Duration::from_millis(d3));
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

fn sync_bootloader(port: &mut dyn SerialPort, en: bool) -> Result<(), String> {
    let mut sync_payload = Vec::with_capacity(36);
    sync_payload.extend_from_slice(&[0x07, 0x07, 0x12, 0x20]);
    sync_payload.extend(std::iter::repeat_n(0x55u8, 32));

    for _ in 0..8 {
        port.clear(serialport::ClearBuffer::Input).ok();
        if send_rom_command(port, CMD_SYNC, &sync_payload, 0, Duration::from_millis(250), en)
            .is_ok()
        {
            // Drain any extra sync replies
            while read_slip_frame(port, Duration::from_millis(40), en).is_ok() {}
            return Ok(());
        }
        thread::sleep(Duration::from_millis(60));
    }
    Err(t(
        en,
        "Không đồng bộ được với bootloader ESP8266",
        "Could not sync with ESP8266 bootloader",
    )
    .to_string())
}

pub fn flash_firmware<F, L>(
    port_name: &str,
    en: bool,
    mut on_progress: F,
    mut on_log: L,
) -> Result<(), String>
where
    F: FnMut(u8, &str),
    L: FnMut(&str),
{
    let fw = patch_esp8266_header(FIRMWARE_BIN).map_err(|e| {
        if en {
            "Invalid firmware.bin (missing 0xE9 magic byte)".to_string()
        } else {
            e
        }
    })?;
    on_progress(
        3,
        t(
            en,
            "Đang kết nối Bootloader ESP8266...",
            "Connecting to ESP8266 Bootloader...",
        ),
    );

    let baud_rates = [115_200u32, 230_400u32];
    let mut connected_port: Option<Box<dyn SerialPort>> = None;

    'baud_loop: for &baud in &baud_rates {
        on_log(&if en {
            format!("Trying bootloader sync at {} baud...", baud)
        } else {
            format!("Thử đồng bộ bootloader ở tốc độ {} baud...", baud)
        });
        let mut port = serialport::new(port_name, baud)
            .timeout(Duration::from_millis(120))
            .open()
            .map_err(|e| {
                if en {
                    format!("Failed to open port {}: {}", port_name, e)
                } else {
                    format!("Không mở được cổng {}: {}", port_name, e)
                }
            })?;

        for slow_profile in [false, true] {
            enter_bootloader(port.as_mut(), slow_profile, en)?;
            if sync_bootloader(port.as_mut(), en).is_ok() {
                on_log(&if en {
                    format!("Bootloader synced successfully ({} baud).", baud)
                } else {
                    format!("Đã đồng bộ bootloader thành công ({} baud).", baud)
                });
                connected_port = Some(port);
                break 'baud_loop;
            }
        }
    }

    let mut port = connected_port.ok_or_else(|| {
        t(
            en,
            "Không vào được chế độ nạp ESP8266. Thử giữ nút FLASH trên mạch trong khi bấm Nạp hoặc kiểm tra cáp USB.",
            "Failed to enter ESP8266 flash mode. Hold the FLASH button while clicking Flash, or check your USB cable.",
        )
        .to_string()
    })?;

    let total_size = fw.len() as u32;
    let num_blocks = fw.len().div_ceil(FLASH_BLOCK_SIZE) as u32;
    let erase_size = esp8266_erase_size(0, total_size);

    on_progress(
        8,
        t(en, "Đang xóa vùng nhớ Flash...", "Erasing Flash memory..."),
    );
    on_log(&if en {
        format!(
            "Flashing {} bytes ({} blocks, erase {} bytes)...",
            total_size, num_blocks, erase_size
        )
    } else {
        format!(
            "Bắt đầu nạp {} bytes ({} blocks, xóa {} bytes)...",
            total_size, num_blocks, erase_size
        )
    });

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
        en,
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
        let mut block_ok = false;
        let mut last_err = String::new();
        for attempt in 1..=3u8 {
            match send_rom_command(
                port.as_mut(),
                CMD_FLASH_DATA,
                &data_pkt,
                csum,
                Duration::from_secs(5),
                en,
            ) {
                Ok(()) => {
                    block_ok = true;
                    break;
                }
                Err(e) => {
                    last_err = e;
                    if attempt < 3 {
                        on_log(&if en {
                            format!("Block {} retry {}/3...", seq + 1, attempt + 1)
                        } else {
                            format!("Gửi lại block {} (lần {}/3)...", seq + 1, attempt + 1)
                        });
                        port.clear(serialport::ClearBuffer::Input).ok();
                        thread::sleep(Duration::from_millis(80));
                    }
                }
            }
        }
        if !block_ok {
            return Err(last_err);
        }

        let pct = 10 + (((seq + 1) * 55) / (num_blocks as usize)) as u8;
        let msg = if en {
            format!("Flashing Firmware ({}/{})", seq + 1, num_blocks)
        } else {
            format!("Đang nạp Firmware ({}/{})", seq + 1, num_blocks)
        };
        on_progress(pct.min(65), &msg);
    }

    let mut end_data = Vec::with_capacity(4);
    end_data.extend_from_slice(&1u32.to_le_bytes());
    let _ = send_rom_command(
        port.as_mut(),
        CMD_FLASH_END,
        &end_data,
        0,
        Duration::from_secs(3),
        en,
    );

    on_log(t(
        en,
        "Nạp Firmware xong. Đang khởi động lại ESP8266...",
        "Firmware flashed. Rebooting ESP8266...",
    ));
    hard_reset_esp(port.as_mut());
    drop(port);

    Ok(())
}

fn map_esp_ack_error(code: &str, raw_msg: &str, en: bool) -> String {
    match code {
        "BAD_JSON" => t(en, "Dữ liệu JSON gửi xuống ESP không hợp lệ", "Malformed JSON payload sent to ESP").to_string(),
        "INVALID_CMD" => t(en, "Lệnh cấu hình không được hỗ trợ", "Unsupported configuration command").to_string(),
        "VALIDATION_ERROR" => {
            if raw_msg.is_empty() {
                t(en, "Thông số cấu hình không hợp lệ", "Invalid configuration parameters").to_string()
            } else {
                raw_msg.to_string()
            }
        }
        "STORAGE_ERROR" => t(en, "Lỗi ghi cấu hình vào LittleFS trên ESP", "Failed to save config to ESP LittleFS").to_string(),
        "WIFI_FAILED" => t(
            en,
            "ESP không kết nối được WiFi trong 16 giây (kiểm tra mật khẩu hoặc băng tần 2.4GHz)",
            "ESP could not connect to WiFi within 16s (check password or 2.4GHz band)",
        ).to_string(),
        "NTP_SYNC_FAILED" => t(
            en,
            "Không đồng bộ được thời gian NTP trên ESP để xác thực TLS",
            "ESP failed to sync NTP time required for TLS verification",
        ).to_string(),
        "TG_TOKEN_INVALID" => t(
            en,
            "Bot Token không hợp lệ hoặc ESP không kết nối được api.telegram.org",
            "Invalid Bot Token or ESP cannot reach api.telegram.org",
        ).to_string(),
        "TG_SEND_FAILED" => t(
            en,
            "Gửi tin nhắn tới Chat ID thất bại (hãy đảm bảo bạn đã bấm /start cho bot)",
            "Failed to send message to Chat ID (make sure you pressed /start on the bot)",
        ).to_string(),
        _ if !raw_msg.is_empty() => raw_msg.to_string(),
        _ => t(en, "ESP trả về lỗi không xác định", "ESP returned an unknown error").to_string(),
    }
}

fn open_and_ping_esp<L: FnMut(&str)>(
    port_name: &str,
    en: bool,
    on_log: &mut L,
) -> Result<Box<dyn SerialPort>, String> {
    let mut port = serialport::new(port_name, 115_200)
        .timeout(Duration::from_millis(200))
        .open()
        .map_err(|e| {
            if en {
                format!("Failed to open {} at 115200 baud: {}", port_name, e)
            } else {
                format!("Không mở được cổng {} ở 115200 baud: {}", port_name, e)
            }
        })?;

    // Ensure ESP is out of reset
    let _ = port.write_data_terminal_ready(false);
    let _ = port.write_request_to_send(false);
    thread::sleep(Duration::from_millis(400));
    port.clear(serialport::ClearBuffer::Input).ok();

    let mut ready = false;
    let mut raw_buf: Vec<u8> = Vec::with_capacity(256);
    let ping_deadline = Instant::now() + Duration::from_secs(15);

    while Instant::now() < ping_deadline {
        if let Err(e) = port.write_all(b"CFG:{\"cmd\":\"ping\"}\n") {
            if e.kind() != std::io::ErrorKind::TimedOut
                && e.kind() != std::io::ErrorKind::WouldBlock
            {
                return Err(format!(
                    "{}: {e}",
                    t(
                        en,
                        "Mất kết nối Serial khi ping ESP",
                        "Serial connection lost while pinging ESP"
                    )
                ));
            }
        }
        let _ = port.flush();

        let step_deadline = Instant::now() + Duration::from_millis(700);
        while Instant::now() < step_deadline {
            let mut tmp = [0u8; 256];
            match port.read(&mut tmp) {
                Ok(n) if n > 0 => {
                    for line in push_serial_bytes(&mut raw_buf, &tmp[..n]) {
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
                Ok(_) => {}
                Err(ref e)
                    if e.kind() == std::io::ErrorKind::TimedOut
                        || e.kind() == std::io::ErrorKind::WouldBlock => {}
                Err(e) => {
                    return Err(format!(
                        "{}: {e}",
                        t(
                            en,
                            "Mất kết nối Serial khi ping ESP",
                            "Serial connection lost while pinging ESP"
                        )
                    ));
                }
            }
        }
        if ready {
            break;
        }
    }

    if !ready {
        return Err(t(
            en,
            "ESP không phản hồi lệnh cấu hình. Hãy chắc chắn bạn đã nạp Firmware ESP-WOL-Kit.",
            "ESP did not respond to config commands. Make sure ESP-WOL-Kit firmware is flashed.",
        )
        .to_string());
    }

    Ok(port)
}

fn read_next_ack(port: &mut dyn SerialPort, timeout: Duration, en: bool) -> Result<String, String> {
    let deadline = Instant::now() + timeout;
    let mut raw_buf: Vec<u8> = Vec::with_capacity(256);

    while Instant::now() < deadline {
        let mut tmp = [0u8; 256];
        match port.read(&mut tmp) {
            Ok(n) if n > 0 => {
                for line in push_serial_bytes(&mut raw_buf, &tmp[..n]) {
                    if let Some(ack_json) = line.strip_prefix("ACK:") {
                        return Ok(ack_json.to_string());
                    }
                }
            }
            Ok(_) => {}
            Err(ref e)
                if e.kind() == std::io::ErrorKind::TimedOut
                    || e.kind() == std::io::ErrorKind::WouldBlock => {}
            Err(e) => {
                return Err(format!(
                    "{}: {e}",
                    t(
                        en,
                        "Mất kết nối Serial khi chờ phản hồi ESP",
                        "Serial connection lost while waiting for ESP reply"
                    )
                ));
            }
        }
    }

    Err(t(
        en,
        "Hết thời gian chờ phản hồi ACK từ ESP8266",
        "Timed out waiting for ACK from ESP8266",
    )
    .to_string())
}

pub fn parse_device_config_ack(ack_json: &str, en: bool) -> Result<DeviceConfigResult, String> {
    let v: serde_json::Value = serde_json::from_str(ack_json).map_err(|e| {
        format!(
            "{}: {e}",
            t(en, "Phản hồi ACK lỗi JSON", "Malformed ACK JSON")
        )
    })?;
    if v["ok"].as_bool() != Some(true) {
        let code = v["code"].as_str().unwrap_or("");
        let raw_msg = v["msg"].as_str().unwrap_or("");
        return Err(map_esp_ack_error(code, raw_msg, en));
    }
    Ok(DeviceConfigResult {
        ssid: v["ssid"].as_str().unwrap_or("").to_string(),
        mac: v["mac"].as_str().unwrap_or("").to_string(),
        pc_name: v["pc_name"].as_str().unwrap_or("My PC").to_string(),
        pc_ip: v["pc_ip"].as_str().unwrap_or("").to_string(),
        chat_id: v["chat_id"].as_str().unwrap_or("").to_string(),
        api_base: v["api_base"].as_str().unwrap_or("").to_string(),
        lang: v["lang"].as_str().unwrap_or("vi").to_string(),
        has_pass: v["has_pass"].as_bool().unwrap_or(false),
        has_token: v["has_token"].as_bool().unwrap_or(false),
    })
}

pub fn read_esp_config(port_name: &str, en: bool) -> Result<DeviceConfigResult, String> {
    let mut noop = |_line: &str| {};
    let mut port = open_and_ping_esp(port_name, en, &mut noop)?;
    port.clear(serialport::ClearBuffer::Input).ok();
    port.write_all(b"CFG:{\"cmd\":\"get\"}\n").map_err(|e| {
        format!(
            "{}: {e}",
            t(en, "Lỗi gửi lệnh đọc cấu hình", "Failed to send get command")
        )
    })?;
    port.flush().ok();
    let ack_json = read_next_ack(port.as_mut(), Duration::from_secs(6), en)?;
    parse_device_config_ack(&ack_json, en)
}

pub fn factory_reset_esp(port_name: &str, en: bool) -> Result<(), String> {
    let mut noop = |_line: &str| {};
    let mut port = open_and_ping_esp(port_name, en, &mut noop)?;
    port.clear(serialport::ClearBuffer::Input).ok();
    port.write_all(b"CFG:{\"cmd\":\"factory_reset\"}\n")
        .map_err(|e| {
            format!(
                "{}: {e}",
                t(
                    en,
                    "Lỗi gửi lệnh Factory Reset",
                    "Failed to send factory_reset command"
                )
            )
        })?;
    port.flush().ok();
    let ack_json = read_next_ack(port.as_mut(), Duration::from_secs(6), en)?;
    let v: serde_json::Value = serde_json::from_str(&ack_json).map_err(|e| {
        format!(
            "{}: {e}",
            t(en, "Phản hồi ACK lỗi JSON", "Malformed ACK JSON")
        )
    })?;
    if v["ok"].as_bool() == Some(true) {
        Ok(())
    } else {
        let code = v["code"].as_str().unwrap_or("");
        let raw_msg = v["msg"].as_str().unwrap_or("");
        Err(map_esp_ack_error(code, raw_msg, en))
    }
}

pub fn provision_config<F, L>(
    port_name: &str,
    cfg: &ProvisionConfigInput,
    en: bool,
    mut on_progress: F,
    mut on_log: L,
) -> Result<ProvisionResult, String>
where
    F: FnMut(u8, &str),
    L: FnMut(&str),
{
    on_progress(
        70,
        t(
            en,
            "Đang kết nối giao thức cấu hình ESP...",
            "Connecting to ESP configuration protocol...",
        ),
    );
    let mut port = open_and_ping_esp(port_name, en, &mut on_log)?;
    let mut raw_buf: Vec<u8> = Vec::with_capacity(256);

    on_progress(
        78,
        t(
            en,
            "Đang đẩy thông số WiFi & Telegram xuống ESP...",
            "Sending WiFi & Telegram settings to ESP...",
        ),
    );
    let lang_val = if cfg.lang.eq_ignore_ascii_case("en") || en {
        "en"
    } else {
        "vi"
    };
    let mut payload_map = serde_json::Map::new();
    payload_map.insert("cmd".into(), serde_json::Value::String("set".into()));
    payload_map.insert("ssid".into(), serde_json::Value::String(cfg.ssid.trim().into()));
    payload_map.insert("pass".into(), serde_json::Value::String(cfg.pass.clone()));
    payload_map.insert("mac".into(), serde_json::Value::String(cfg.mac.trim().into()));
    let pc_name_val = if cfg.pc_name.trim().is_empty() {
        "My PC"
    } else {
        cfg.pc_name.trim()
    };
    payload_map.insert("pc_name".into(), serde_json::Value::String(pc_name_val.into()));
    payload_map.insert("bot_token".into(), serde_json::Value::String(cfg.bot_token.trim().into()));
    payload_map.insert("chat_id".into(), serde_json::Value::String(cfg.chat_id.trim().into()));
    payload_map.insert("lang".into(), serde_json::Value::String(lang_val.into()));
    payload_map.insert("pc_ip".into(), serde_json::Value::String(cfg.pc_ip.trim().into()));
    payload_map.insert("api_base".into(), serde_json::Value::String(cfg.api_base.trim().into()));
    let payload = serde_json::Value::Object(payload_map);

    let cmd_line = format!("CFG:{}\n", payload);
    if cmd_line.len() >= 1024 {
        return Err(t(
            en,
            "Dữ liệu cấu hình vượt quá giới hạn 1024 byte của giao thức Serial",
            "Configuration payload exceeds the 1024-byte Serial protocol limit",
        )
        .to_string());
    }
    port.write_all(cmd_line.as_bytes()).map_err(|e| {
        format!(
            "{}: {e}",
            t(
                en,
                "Lỗi gửi cấu hình qua Serial",
                "Failed to send config over Serial"
            )
        )
    })?;
    port.flush().ok();

    let ack_deadline = Instant::now() + Duration::from_secs(55);
    raw_buf.clear();

    while Instant::now() < ack_deadline {
        let mut tmp = [0u8; 256];
        match port.read(&mut tmp) {
            Ok(n) if n > 0 => {
                for line in push_serial_bytes(&mut raw_buf, &tmp[..n]) {
                    if let Some(evt_json) = line.strip_prefix("EVT:") {
                        on_log(&format!("[ESP] {}", line));
                        if let Ok(v) = serde_json::from_str::<serde_json::Value>(evt_json) {
                            match v["event"].as_str().unwrap_or("") {
                                "wifi_connecting" => on_progress(
                                    84,
                                    t(
                                        en,
                                        "ESP đang kết nối WiFi 2.4GHz...",
                                        "ESP is connecting to 2.4GHz WiFi...",
                                    ),
                                ),
                                "wifi_ok" => on_progress(
                                    90,
                                    t(
                                        en,
                                        "WiFi OK! Đang kiểm tra Telegram Bot...",
                                        "WiFi OK! Testing Telegram Bot...",
                                    ),
                                ),
                                "tg_testing" => on_progress(
                                    94,
                                    t(
                                        en,
                                        "Đang gửi tin nhắn thử về Telegram...",
                                        "Sending welcome message to Telegram...",
                                    ),
                                ),
                                "tg_ok" => on_progress(
                                    98,
                                    t(
                                        en,
                                        "Telegram Bot đã phản hồi OK!",
                                        "Telegram Bot responded OK!",
                                    ),
                                ),
                                _ => {}
                            }
                        }
                    } else if let Some(ack_json) = line.strip_prefix("ACK:") {
                        on_log(&format!("[ESP] {}", line));
                        let v: serde_json::Value = serde_json::from_str(ack_json).map_err(|e| {
                            format!(
                                "{}: {e}",
                                t(en, "Phản hồi ACK lỗi JSON", "Malformed ACK JSON")
                            )
                        })?;
                        if v["ok"].as_bool() == Some(true) {
                            on_progress(100, t(en, "Hoàn tất!", "Completed!"));
                            return Ok(ProvisionResult {
                                ok: true,
                                ip: v["ip"].as_str().unwrap_or("").to_string(),
                                rssi: v["rssi"].as_i64().unwrap_or(0) as i32,
                                bot: v["bot"].as_str().unwrap_or("").to_string(),
                                mac: v["mac"].as_str().unwrap_or(&cfg.mac).to_string(),
                            });
                        } else {
                            let code = v["code"].as_str().unwrap_or("");
                            let raw_msg = v["msg"].as_str().unwrap_or("");
                            return Err(map_esp_ack_error(code, raw_msg, en));
                        }
                    }
                }
            }
            Ok(_) => {}
            Err(ref e)
                if e.kind() == std::io::ErrorKind::TimedOut
                    || e.kind() == std::io::ErrorKind::WouldBlock => {}
            Err(e) => {
                return Err(format!(
                    "{}: {e}",
                    t(
                        en,
                        "Mất kết nối Serial khi đang cấu hình",
                        "Serial connection lost during configuration"
                    )
                ))
            }
        }
    }

    Err(t(
        en,
        "Hết thời gian chờ ESP xác nhận kết nối WiFi & Telegram",
        "Timed out waiting for ESP to confirm WiFi & Telegram connection",
    )
    .to_string())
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

    #[test]
    fn provision_config_deserializes_with_default_and_explicit_lang() {
        let legacy_json = r#"{
            "ssid": "Home",
            "pass": "1234",
            "mac": "AA:BB:CC:DD:EE:FF",
            "pc_name": "PC",
            "bot_token": "123456:ABC",
            "chat_id": "999"
        }"#;
        let parsed: ProvisionConfigInput = serde_json::from_str(legacy_json).expect("legacy");
        assert_eq!(parsed.lang, "vi");
        assert!(parsed.pc_ip.is_empty());
        assert!(parsed.api_base.is_empty());

        let en_json = r#"{
            "ssid": "Home",
            "pass": "1234",
            "mac": "AA:BB:CC:DD:EE:FF",
            "pc_name": "PC",
            "bot_token": "123456:ABC",
            "chat_id": "999",
            "lang": "en",
            "pc_ip": "192.168.1.50",
            "api_base": "https://tg-proxy.example.workers.dev"
        }"#;
        let parsed_en: ProvisionConfigInput = serde_json::from_str(en_json).expect("en");
        assert_eq!(parsed_en.lang, "en");
        assert_eq!(parsed_en.pc_ip, "192.168.1.50");
        assert_eq!(parsed_en.api_base, "https://tg-proxy.example.workers.dev");
    }

    #[test]
    fn push_serial_bytes_preserves_split_utf8() {
        let sample = "ACK:{\"msg\":\"Đã lưu\"}\n".as_bytes();
        let mut buf = Vec::new();
        assert!(push_serial_bytes(&mut buf, &sample[..14]).is_empty());
        let lines = push_serial_bytes(&mut buf, &sample[14..]);
        assert_eq!(lines, vec!["ACK:{\"msg\":\"Đã lưu\"}"]);
        assert!(buf.is_empty());
    }

    #[test]
    fn parses_populated_and_empty_device_config_ack() {
        let populated = r#"{
            "ok": true,
            "ssid": "Home24G",
            "mac": "AA:BB:CC:DD:EE:FF",
            "pc_name": "PC Nha",
            "pc_ip": "192.168.1.100",
            "chat_id": "987654321",
            "api_base": "https://api.telegram.org",
            "lang": "vi",
            "has_pass": true,
            "has_token": true
        }"#;
        let parsed = parse_device_config_ack(populated, false).expect("populated");
        assert_eq!(parsed.ssid, "Home24G");
        assert_eq!(parsed.mac, "AA:BB:CC:DD:EE:FF");
        assert_eq!(parsed.pc_name, "PC Nha");
        assert_eq!(parsed.pc_ip, "192.168.1.100");
        assert_eq!(parsed.chat_id, "987654321");
        assert_eq!(parsed.api_base, "https://api.telegram.org");
        assert_eq!(parsed.lang, "vi");
        assert!(parsed.has_pass);
        assert!(parsed.has_token);

        let empty = r#"{"ok":true,"ssid":"","mac":"","pc_name":"My PC","pc_ip":"","chat_id":"","api_base":"https://api.telegram.org","lang":"en","has_pass":false,"has_token":false}"#;
        let parsed_empty = parse_device_config_ack(empty, true).expect("empty");
        assert!(parsed_empty.ssid.is_empty());
        assert!(!parsed_empty.has_pass);
        assert!(!parsed_empty.has_token);

        let err = r#"{"ok":false,"code":"BAD_JSON","msg":"bad"}"#;
        assert!(parse_device_config_ack(err, true).is_err());
    }
}
