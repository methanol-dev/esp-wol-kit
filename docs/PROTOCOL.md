# ESP-WOL-Kit Serial & Storage Protocol (v1.2.0)

## 1. LittleFS Storage (`/config.json`)

Firmware stores configuration atomically in LittleFS at `/config.json` (written via `/config.tmp` -> remove old -> rename).

```json
{
  "ssid": "MyHomeWiFi_2.4G",
  "pass": "secret_password",
  "mac": "AA:BB:CC:DD:EE:FF",
  "pc_name": "My PC",
  "pc_ip": "192.168.1.100",
  "bot_token": "123456789:AAH...",
  "chat_id": "987654321",
  "api_base": "https://api.telegram.org",
  "lang": "vi"
}
```

- `mac`: Normalized uppercase colon-separated 6-byte MAC (`AA:BB:CC:DD:EE:FF`).
- `pc_name`: Friendly name shown in Telegram inline keyboard (`1..32` chars, defaults to `"My PC"`).
- `pc_ip`: Optional target PC LAN IPv4 address (`""` disables post-wake LAN TCP probe).
- `api_base`: Optional Telegram Bot API base URL (defaults to `"https://api.telegram.org"`, HTTPS-only, verified via BearSSL Root CA trust anchors + NTP).
- `lang`: Optional UI/bot language (`"vi"` or `"en"`, defaults to `"vi"` if omitted).
- Marker file `/force_ap`: If present on boot, enters Captive Portal AP mode once without erasing `/config.json`, then deletes `/force_ap`.
- SoftAP Security: Captive portal `ESP-WOL-Setup-XXXX` uses a random per-device 12-character WPA2 password (`WOL-XXXXXXXX`, 8 random chars from `ESP.random()`, persisted in `/ap_pass`, emitted in `EVT:ready`, rotated on `factory_reset`).
- Magic Packet delivery: Sends 3 bursts to both subnet directed broadcast and `255.255.255.255` on **UDP ports `9` and `7`**.

---

## 2. Serial Line Protocol (`115200` baud, 8N1, `\n` terminated)

Because ESP8266 ROM bootloader emits raw bytes at `74880` baud during reset, every structured frame uses a strict 4-character prefix so the host parser safely ignores boot noise.

### Host -> ESP Commands (`CFG:`)

1. **Ping / Handshake**
   ```text
   CFG:{"cmd":"ping"}
   ```
   Response:
   ```text
   ACK:{"ok":true,"fw":"1.2.0","mode":"normal","configured":true,"ip":"192.168.1.50","mac":"AA:BB:CC:DD:EE:FF"}
   ```

2. **Get Non-Sensitive Config**
   ```text
   CFG:{"cmd":"get"}
   ```
   Response (secrets omitted/masked):
   ```text
   ACK:{"ok":true,"ssid":"MyHomeWiFi_2.4G","mac":"AA:BB:CC:DD:EE:FF","pc_name":"My PC","pc_ip":"192.168.1.100","chat_id":"987654321","api_base":"https://api.telegram.org","lang":"vi","has_pass":true,"has_token":true}
   ```

3. **Set Config & Live Verify**
   ```text
   CFG:{"cmd":"set","ssid":"...","pass":"...","mac":"AA:BB:CC:DD:EE:FF","pc_name":"My PC","pc_ip":"192.168.1.100","bot_token":"...","chat_id":"...","api_base":"https://api.telegram.org","lang":"vi"}
   ```
   - `pc_ip` and `api_base` are optional.
   - If `pass` or `bot_token` is empty/omitted and already stored in LittleFS, the existing secret is preserved.
   - ESP validates fields, saves `/config.json`, connects to WiFi (16s timeout), verifies Telegram `getMe` + sends welcome message with inline keyboard to `chat_id`.
   - On success, if ESP was in AP mode, it flushes Serial and reboots cleanly into Normal mode after 500ms.

4. **Factory Reset**
   ```text
   CFG:{"cmd":"factory_reset"}
   ```
   Removes `/config.json` and `/force_ap`, returns `ACK:{"ok":true}`, then reboots into AP mode after 400ms.

### ESP -> Host Async Events (`EVT:`)

- `EVT:{"event":"ready","fw":"1.2.0","mode":"normal","configured":true}`
- `EVT:{"event":"ready","fw":"1.2.0","mode":"ap","configured":false,"ap_ssid":"ESP-WOL-Setup-1A2B","ap_pass":"WOL-1A2B"}`
- `EVT:{"event":"wifi_connecting","ssid":"..."}`
- `EVT:{"event":"wifi_ok","ip":"192.168.1.50","rssi":-54}`
- `EVT:{"event":"tg_testing"}`
- `EVT:{"event":"tg_ok","bot":"@my_wol_bot"}`

### ESP -> Host Final Command Response (`ACK:`)

Success on `set`:
```text
ACK:{"ok":true,"ip":"192.168.1.50","rssi":-54,"bot":"@my_wol_bot","mac":"AA:BB:CC:DD:EE:FF"}
```

Failure:
```text
ACK:{"ok":false,"code":"WIFI_FAILED","msg":"Không kết nối được WiFi trong 16 giây (kiểm tra mật khẩu hoặc băng tần 2.4GHz)"}
```

Error codes:
- `BAD_JSON` — Malformed JSON payload
- `INVALID_CMD` — Unknown `cmd`
- `VALIDATION_ERROR` — Missing `ssid`, invalid `mac`, invalid `pc_ip`, missing `bot_token`, or missing `chat_id`
- `STORAGE_ERROR` — LittleFS write failed
- `WIFI_FAILED` — Could not connect within 16s
- `TG_TOKEN_INVALID` — Telegram `getMe` failed (wrong token or unreachable API)
- `TG_SEND_FAILED` — Telegram `sendMessage` failed (wrong `chat_id` or user hasn't started bot)
