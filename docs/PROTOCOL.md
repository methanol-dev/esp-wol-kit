# ESP-WOL-Kit Serial & Storage Protocol (v1.1.0)

## 1. LittleFS Storage (`/config.json`)

Firmware stores configuration atomically in LittleFS at `/config.json` (written via `/config.tmp` -> remove old -> rename).

```json
{
  "ssid": "MyHomeWiFi_2.4G",
  "pass": "secret_password",
  "mac": "AA:BB:CC:DD:EE:FF",
  "pc_name": "My PC",
  "bot_token": "123456789:AAH...",
  "chat_id": "987654321",
  "lang": "vi"
}
```

- `mac`: Normalized uppercase colon-separated 6-byte MAC (`AA:BB:CC:DD:EE:FF`).
- `pc_name`: Friendly name shown in Telegram inline keyboard (`1..32` chars, defaults to `"My PC"`).
- `lang`: Optional UI/bot language (`"vi"` or `"en"`, defaults to `"vi"` if omitted).
- Marker file `/force_ap`: If present on boot, enters Captive Portal AP mode once without erasing `/config.json`, then deletes `/force_ap`.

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
   ACK:{"ok":true,"fw":"1.0.0","mode":"normal","configured":true,"ip":"192.168.1.50","mac":"AA:BB:CC:DD:EE:FF"}
   ```

2. **Get Non-Sensitive Config**
   ```text
   CFG:{"cmd":"get"}
   ```
   Response (secrets omitted/masked):
   ```text
   ACK:{"ok":true,"ssid":"MyHomeWiFi_2.4G","mac":"AA:BB:CC:DD:EE:FF","pc_name":"My PC","chat_id":"987654321","lang":"vi","has_pass":true,"has_token":true}
   ```

3. **Set Config & Live Verify**
   ```text
   CFG:{"cmd":"set","ssid":"...","pass":"...","mac":"AA:BB:CC:DD:EE:FF","pc_name":"My PC","bot_token":"...","chat_id":"...","lang":"vi"}
   ```
   - If `pass` or `bot_token` is empty/omitted and already stored in LittleFS, the existing secret is preserved.
   - ESP validates fields, saves `/config.json`, connects to WiFi (15s timeout), verifies Telegram `getMe` + sends welcome message with inline keyboard to `chat_id`.
   - On success, if ESP was in AP mode, it flushes Serial and reboots cleanly into Normal mode after 500ms.

4. **Factory Reset**
   ```text
   CFG:{"cmd":"factory_reset"}
   ```
   Removes `/config.json` and `/force_ap`, returns `ACK:{"ok":true}`, then reboots into AP mode after 500ms.

### ESP -> Host Async Events (`EVT:`)

- `EVT:{"event":"ready","fw":"1.0.0","mode":"normal|ap","configured":true|false}`
- `EVT:{"event":"wifi_connecting","ssid":"..."}`
- `EVT:{"event":"wifi_ok","ip":"192.168.1.50","rssi":-54}`
- `EVT:{"event":"tg_testing"}`
- `EVT:{"event":"tg_ok","bot":"@my_wol_bot"}`
- `EVT:{"event":"error","code":"ERR_CODE","msg":"Human readable message"}`

### ESP -> Host Final Command Response (`ACK:`)

Success on `set`:
```text
ACK:{"ok":true,"ip":"192.168.1.50","rssi":-54,"bot":"@my_wol_bot","mac":"AA:BB:CC:DD:EE:FF"}
```

Failure:
```text
ACK:{"ok":false,"code":"WIFI_FAILED","msg":"Khong ket noi duoc WiFi (sai mat khau hoac dung bang tan 5GHz)"}
```

Error codes:
- `BAD_JSON` — Malformed JSON payload
- `INVALID_CMD` — Unknown `cmd`
- `VALIDATION_ERROR` — Missing `ssid`, invalid `mac`, missing `bot_token`, or missing `chat_id`
- `STORAGE_ERROR` — LittleFS write failed
- `WIFI_FAILED` — Could not connect within 15s
- `TG_TOKEN_INVALID` — Telegram `getMe` failed (wrong token or no internet)
- `TG_SEND_FAILED` — Telegram `sendMessage` failed (wrong `chat_id` or user hasn't started bot)
