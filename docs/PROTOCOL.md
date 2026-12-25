# ESP-WOL-Kit Serial & Storage Protocol (v1.3.0)

## 1. LittleFS Storage (`/config.json`)

Firmware stores configuration atomically in LittleFS at `/config.json` (written via `/config.tmp` -> atomic `rename()`).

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

- `mac`: Normalized uppercase colon-separated 6-byte unicast MAC (`AA:BB:CC:DD:EE:FF`; all-zero, multicast, and broadcast MACs are rejected).
- `pc_name`: Friendly name shown in Telegram inline keyboard (`1..32` UTF-8 **bytes**, defaults to `"My PC"`).
- `pc_ip`: Optional target PC LAN unicast IPv4 address (rejects `0.x.x.x`, `127.x.x.x`, `>=224.x.x.x`, and `255.255.255.255`; explicit `""` clears/disables post-wake LAN TCP probe & `/ping`; omitted/`null` preserves prior value).
- TCP online probe ports: `445, 135, 3389, 22` (Windows SMB/RPC/RDP + Linux/macOS SSH), used both post-wake and on Telegram `/ping` (or inline `ping` button).
- `api_base`: Optional Telegram Bot API base URL (defaults to `"https://api.telegram.org"`, HTTPS-only, length `12..95`, rejects control/whitespace/`@`/`?`/`#`/`"`/`'`/`\`/`..` and encoded `%40`/`%3f`/`%23`/`%2f`/`%5c`, verified via BearSSL TLS 1.2 Root CA trust anchors + NTP; explicit `""` resets to default; omitted/`null` preserves prior value).
- `lang`: Optional UI/bot language (`"vi"` or `"en"`, defaults to `"vi"` if omitted).
- Marker file `/force_ap`: If present on boot, enters Captive Portal AP mode once without erasing `/config.json`, then deletes `/force_ap`.
- SoftAP Security: Captive portal `ESP-WOL-Setup-XXXX` uses a random per-device 12-character WPA2 password (`WOL-XXXXXXXX`, 8 random chars from `ESP.random()`, written atomically via `/ap_pass.tmp` -> `rename()` to `/ap_pass`, emitted in `EVT:ready`, rotated on `factory_reset`).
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
   ACK:{"ok":true,"fw":"1.3.0","mode":"normal","configured":true,"ip":"192.168.1.50","mac":"AA:BB:CC:DD:EE:FF"}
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
   - `pc_ip` and `api_base` are optional: omitting/`null` preserves the stored value, while sending explicit `""` clears `pc_ip` (disables LAN probe) or resets `api_base` to `"https://api.telegram.org"`.
   - Desktop host always sends both `pc_ip` and `api_base` (including `""`). Total serialized `CFG:{...}\n` frame must be `< 1024` bytes.
   - If `pass` is empty/omitted and already stored in LittleFS, the existing WiFi password is preserved.
   - Bot Token re-entry rule (enforced by both Serial and Captive Portal): if already configured and `bot_token` is empty/omitted, changing `chat_id` or `api_base` is rejected with `VALIDATION_ERROR` (HTTP 400 in Portal).
   - ESP validates fields, connects to WiFi (16s timeout), verifies NTP clock + Telegram `getMe` + sends welcome message with inline keyboard to `chat_id`, and **only then** commits `/config.json` via atomic `rename()`.
   - In AP mode, ESP reboots after `500ms` on success or `800ms` on `WIFI_FAILED`, Telegram failure, `NTP_SYNC_FAILED`, or `STORAGE_ERROR`.

4. **Factory Reset**
   ```text
   CFG:{"cmd":"factory_reset"}
   ```
   Removes `/config.json`, `/config.tmp`, `/ap_pass`, `/ap_pass.tmp`, and `/force_ap`, returns `ACK:{"ok":true}`, then reboots into AP mode after 400ms.

### ESP -> Host Async Events (`EVT:`)

- `EVT:{"event":"ready","fw":"1.3.0","mode":"normal","configured":true}`
- `EVT:{"event":"ready","fw":"1.3.0","mode":"ap","configured":false,"ap_ssid":"ESP-WOL-Setup-1A2B","ap_pass":"WOL-K7M9P2X4"}`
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
- `VALIDATION_ERROR` — Missing `ssid`, invalid `mac` (zero/multicast/broadcast), invalid `pc_ip` (non-unicast/loopback/zero), invalid `chat_id` (must match `-?[1-9][0-9]*`, max 22 chars), invalid `bot_token` format, invalid `api_base` (must be `https://`, len `12..95`, no forbidden chars/`..`/encoded delimiters), missing `bot_token`, or missing `bot_token` re-entry when changing `chat_id` or `api_base`
- `STORAGE_ERROR` — LittleFS write or atomic `rename()` failed
- `WIFI_FAILED` — Could not connect within 16s
- `NTP_SYNC_FAILED` — Could not sync NTP time (`>= 1756382400`) required for BearSSL TLS verification
- `TG_TOKEN_INVALID` — Telegram `getMe` failed (wrong token, trust anchor load failure, or unreachable API)
- `TG_SEND_FAILED` — Telegram `sendMessage` failed (wrong `chat_id` or user hasn't started bot)
