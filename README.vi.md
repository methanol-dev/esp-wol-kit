# ESP-WOL-Kit

[English](README.md) | **Tiếng Việt** · 🌐 [wol.methanol.io.vn](https://wol.methanol.io.vn/) · 📦 [Releases v1.3.0](https://github.com/methanol-dev/esp-wol-kit/releases/tag/v1.3.0)

Bộ kit **Wake-on-LAN qua Telegram** dùng **ESP8266** (NodeMCU / Wemos D1 Mini 4MB) kèm **Desktop App Windows (`.exe`)** giúp người dùng cuối tự nạp firmware, tự bắt MAC card mạng thật và cấu hình Telegram Bot trong 3 bước mà không cần cài Arduino IDE hay Python.

## Tính năng chính (`v1.3.0`)

- **1 file `.exe` portable (Tauri v2 + Rust, giao diện Hardware Datasheet)**: Không cần cài thêm runtime, tích hợp sẵn `firmware.bin` và bộ nạp SLIP Bootloader cho ESP8266, **100% offline / CSP cứng**.
- **Đọc cấu hình & Factory Reset trực tiếp**: Đọc lại cấu hình lưu trên ESP (`CFG:get`, giữ kín mật khẩu/token khi không đổi `chat_id`/`api_base`) và nút **Factory Reset ESP** kèm modal xác nhận.
- **Tự động phát hiện thông số**:
  - Tự dò cổng COM (ưu tiên CH340, CP2102, FTDI).
  - Tự lọc card Ethernet vật lý của PC để lấy MAC chuẩn (loại bỏ card ảo VMware, Hyper-V, Tailscale, WireGuard, ZeroTier...).
  - Tự kiểm tra Bot Token (`getMe`) và tự bắt `Chat ID` (`getUpdates`) ngay khi người dùng bấm `/start`.
- **Công cụ hỗ trợ bật WOL trên Windows**: Kiểm tra Fast Startup & driver USB-Serial không cần Admin; chỉ xin quyền UAC khi người dùng bấm nút tự động sửa cấu hình card mạng & tắt Fast Startup.
- **Firmware ESP8266 tối ưu RAM & bảo mật**:
  - Lưu cấu hình vào LittleFS (`/config.json`), chạy BearSSL TLS 1.2 với Root CA pinning & đồng bộ NTP.
  - Khóa cứng đúng `chat_id` chủ sở hữu, giao diện nút bấm Inline Keyboard (`⚡ Bật PC`, `📡 Trạng thái ESP`, `🔍 Kiểm tra PC` — lệnh `/ping`).
  - **TCP Online Probe mở rộng**: Kiểm tra PC online qua các cổng `{445, 135, 3389, 22}` (Windows SMB/RPC/RDP + Linux SSH).
  - **Captive Portal tách biệt**: Chỉ bật WiFi AP `ESP-WOL-Setup-XXXX` (mật khẩu WPA2 ngẫu nhiên từng mạch) khi chưa có cấu hình, rớt WiFi lúc khởi động, hoặc nhấn giữ nút `FLASH` (GPIO0) 5 giây. Lưu xong tự `ESP.restart()` để nhường trọn RAM cho TLS.

## Phần cứng hỗ trợ

- **NodeMCU v2 / v3 (ESP8266 4MB Flash)** — CP2102 hoặc CH340
- **Wemos D1 Mini (ESP8266 4MB Flash)** — khuyên chọn bản Type-C

> **Lưu ý:** ESP8266 chỉ hỗ trợ **WiFi 2.4GHz** (không hỗ trợ 5GHz). Tránh mua ESP-01 (không có USB, chỉ 1MB Flash).

## Quy trình sử dụng

1. **Bước 1 — Cắm ESP & Chọn PC**: Cắm cáp USB truyền dữ liệu nối ESP8266 với PC cần bật. App tự nhận cổng COM và địa chỉ MAC card mạng dây.
2. **Bước 2 — WiFi 2.4GHz & Telegram**: Nhập WiFi 2.4GHz, tạo bot qua `@BotFather` dán Token vào app, bấm **Tự bắt Chat ID** rồi mở bot nhấn **Start**.
3. **Bước 3 — Nạp & Kiểm tra**: Bấm **Nạp Firmware mới + Cấu hình**. ESP sẽ tự nạp, nối WiFi và nhắn tin xác nhận kèm nút bấm về Telegram.

### Đổi WiFi / cấu hình sau này
- **Cách 1 (Không tháo mạch)**: Nhấn giữ nút **`FLASH`** (GPIO0) **5 giây** đến khi LED nháy nhanh, kết nối WiFi `ESP-WOL-Setup-XXXX` rồi mở `192.168.4.1`.
- **Cách 2**: Cắm lại ESP vào PC, bấm **Đọc cấu hình từ ESP** rồi chọn **Chỉ cập nhật Cấu hình (2s)**.

## Checklist bật Wake-on-LAN trên PC

1. **BIOS/UEFI**: Bật `Wake on LAN` / `Power On By PCI-E` (tùy hãng mainboard). Tắt `ErP Ready` (Deep Sleep S4/S5) để cổng LAN vẫn có điện khi shutdown.
2. **Windows**: Tắt **Fast Startup** và bật `Wake on Magic Packet = Enabled` (có thể dùng nút tự sửa ngay trong Bước 1 của Desktop App).

Hướng dẫn chi tiết: [wol.methanol.io.vn/huong-dan/](https://wol.methanol.io.vn/huong-dan/).

## Cấu trúc dự án

```text
esp-wol-kit/
├── firmware/           # PlatformIO C++ firmware cho ESP8266 (4MB, LittleFS)
├── desktop-app/        # Tauri v2 (Rust backend + Vite TypeScript UI)
├── web/                # Trang giới thiệu & hướng dẫn song ngữ VI/EN (Astro static site)
├── docs/PROTOCOL.md    # Đặc tả giao thức Serial JSON & cấu trúc LittleFS
├── .github/workflows/  # CI/CD build firmware.bin, đóng gói .exe Windows và web
└── LICENSE             # Giấy phép MIT
```

## Tự build từ mã nguồn

### Build Firmware (PlatformIO)
```powershell
cd firmware
pio run
copy .pio\build\esp8266_4m\firmware.bin ..\desktop-app\src-tauri\assets\firmware.bin
```

### Build Desktop App (Windows x64)
Yêu cầu: Node.js 22+, Rust toolchain (MSVC), WebView2.

> **Lưu ý:** `desktop-app/src-tauri/assets/firmware.bin` không lưu trong git. Build firmware bằng `pio run` rồi copy sang thư mục đó, hoặc tải `esp8266-wol-firmware.bin` từ [GitHub Releases](https://github.com/methanol-dev/esp-wol-kit/releases) và đổi tên thành `firmware.bin`.

```powershell
cd desktop-app
npm ci
npm run build
npx tauri build
```
File `.exe` portable nằm tại `desktop-app/src-tauri/target/release/esp-wol-flasher.exe`.
