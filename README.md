# ESP-WOL-Kit

**English** | [Tiếng Việt](README.vi.md) · 🌐 [wol.methanol.io.vn/en/](https://wol.methanol.io.vn/en/) · 📦 [Releases v1.3.0](https://github.com/methanol-dev/esp-wol-kit/releases/tag/v1.3.0)

Build a **~$5 remote PC power switch over Telegram** using an **ESP8266** (Wemos D1 Mini / NodeMCU 4MB) — complete with a **1-click Windows `.exe` flasher** that embeds the firmware, auto-detects your real Ethernet MAC, fixes Windows Fast Startup, and locks bot access to your personal Telegram `Chat ID`.

**No Arduino IDE. No Python. No case opening. No port forwarding (works behind CGNAT / Starlink / 5G Home Internet).**

## Why ESP-WOL-Kit?

- **External USB & `< 0.5W` idle** — never touch your motherboard `PWR_SW` pins or leave a gaming rig burning power 24/7.
- **Safe across power outages** — unlike Wi-Fi smart plugs relying on BIOS *Restore on AC Power Loss*, your PC only wakes when you explicitly tap Wake in Telegram.
- **Zero cloud accounts** — talks directly to the Telegram Bot API over BearSSL TLS 1.2 (pinned Root CAs + NTP sync) and stores credentials solely in local LittleFS.

## Features (`v1.3.0`)

- **Portable Tauri v2 + Rust Flasher (`.exe`, offline/strict CSP)**
  - Embedded `firmware.bin` + built-in ESP8266 SLIP ROM bootloader flasher (`DOUT`, 4MB).
  - Auto-detects COM ports (`CH340`, `CH9102`, `CP2102`, `FTDI`) and filters out virtual adapters (VMware, Hyper-V, Tailscale, WireGuard, ZeroTier).
  - Built-in Bot Token check (`getMe`) and one-click `Chat ID` capture (`getUpdates`).
  - **Read Config from ESP (`CFG:get`)** — masks secrets and lets you update Wi-Fi/MAC/PC name without re-entering unchanged credentials.
  - **Factory Reset ESP (`CFG:factory_reset`)** — wipes LittleFS config + rotates SoftAP password with confirmation modal.
  - **Windows WOL Helper** — checks Fast Startup & USB-serial drivers unprivileged; elevates via UAC only when you click auto-fix.
  - Bilingual **English & Vietnamese** UI across the flasher, Captive Portal, and Telegram bot.
- **Hardened ESP8266 Firmware**
  - Telegram inline keyboard: **Wake PC** (`wake`), **ESP Status** (`status`), and **Check PC Online** (`ping` / `/ping`).
  - Post-wake and `/ping` LAN TCP probes on ports **`445, 135, 3389, 22`** (Windows SMB/RPC/RDP + Linux/macOS SSH).
  - Strict owner `chat_id` authorization — unauthorized users are rejected on-device.
  - Atomic `/config.json` writes (`/config.tmp` → `rename()`).
  - Separate **Captive Portal AP** (`ESP-WOL-Setup-XXXX` with random per-device 12-char WPA2 password emitted over Serial) triggered only when unconfigured, Wi-Fi fails at boot, or `FLASH` (GPIO0) is held for 5 seconds.

## Supported Hardware

- **Wemos D1 Mini (ESP8266 4MB Flash)** — USB-C revision recommended
- **NodeMCU v2 / v3 (ESP8266 4MB Flash)** — CP2102 or CH340

> **Note:** ESP8266 supports **2.4GHz Wi-Fi only** (not 5GHz). Avoid ESP-01 modules (no onboard USB bridge and only 1MB Flash).

## Quick Start (3 Steps)

1. **Plug ESP & select target PC** — Use a 4-wire USB **data** cable (not charge-only). The flasher detects your COM port and wired Ethernet MAC automatically (or tick manual MAC to flash for a Linux/homelab host).
2. **2.4GHz Wi-Fi & Telegram Bot** — Create a bot via `@BotFather` (`/newbot`), paste the token, click **Auto-detect Chat ID**, and tap **Start** in Telegram.
3. **Flash & test** — Click **Flash New Firmware + Configure**. The ESP verifies Wi-Fi + TLS and messages you inline control buttons in ~15 seconds.

### Changing Wi-Fi Later
- **Without unplugging:** Hold the **`FLASH`** (GPIO0) button for **5 seconds** until the LED blinks fast, connect to `ESP-WOL-Setup-XXXX`, and open `192.168.4.1`.
- **Over USB:** Plug back into Windows, click **Read Config from ESP**, edit the SSID/password, and click **Update Config Only (2s)**.

## Wake-on-LAN Checklist

1. **UEFI/BIOS:** Enable `Wake on LAN` / `Power On By PCI-E` and disable `ErP Ready` / `Deep Sleep (S4/S5)` so the Ethernet port keeps standby power.
2. **Windows 10/11:** Disable **Fast Startup** and enable `Wake on Magic Packet` (or click **Check & Enable Windows WOL** in Step 1 of the desktop app).
3. **Linux (Ubuntu/Debian):** Verify `ethtool <iface>` shows `Supports Wake-on: pumbg` and enable `wakeonlan: true` in Netplan (or `nmcli`).

Full guides (CGNAT/Starlink, Moonlight/Parsec/RustDesk, Windows 11 & BIOS): [wol.methanol.io.vn/en/guides/](https://wol.methanol.io.vn/en/guides/).

## Repository Structure

```text
esp-wol-kit/
├── firmware/           # PlatformIO C++ firmware for ESP8266 (4MB, LittleFS)
├── desktop-app/        # Tauri v2 (Rust backend + Vite TypeScript UI)
├── web/                # Bilingual VI/EN docs & downloads site (Astro static)
├── docs/PROTOCOL.md    # Serial JSON protocol & LittleFS storage spec
├── .github/workflows/  # CI/CD: firmware.bin, Windows .exe release, web deploy
└── LICENSE             # MIT License
```

## Build from Source

### Firmware (PlatformIO)
```powershell
cd firmware
pio run
copy .pio\build\esp8266_4m\firmware.bin ..\desktop-app\src-tauri\assets\firmware.bin
```

### Windows Desktop App (x64)
Requires Node.js 22+, Rust toolchain (MSVC), and WebView2.

> **Note:** `desktop-app/src-tauri/assets/firmware.bin` is gitignored to avoid bundling stale binaries. Build the firmware above first, or download `esp8266-wol-firmware.bin` from [GitHub Releases](https://github.com/methanol-dev/esp-wol-kit/releases) and rename it to `firmware.bin`.

```powershell
cd desktop-app
npm ci
npm run build
npx tauri build
```
Portable binary output: `desktop-app/src-tauri/target/release/esp-wol-flasher.exe`.

## License

[MIT](LICENSE)
