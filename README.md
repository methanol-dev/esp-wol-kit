# ESP-WOL-Kit

Bộ kit **Wake-on-LAN qua Telegram** dùng **ESP8266** (NodeMCU / Wemos D1 Mini 4MB) kèm **Desktop App Windows (`.exe`)** giúp người dùng cuối tự nạp firmware, tự bắt MAC card mạng thật và cấu hình Telegram Bot trong 3 bước mà không cần cài Arduino IDE hay Python.

## Tính năng chính

- **1 file `.exe` portable (Tauri v2 + Rust)**: Không cần cài thêm runtime, tích hợp sẵn `firmware.bin` và bộ nạp SLIP Bootloader cho ESP8266.
- **Tự động phát hiện thông số**:
  - Tự dò cổng COM (ưu tiên CH340, CP2102, FTDI).
  - Tự lọc card Ethernet vật lý của PC để lấy MAC chuẩn (loại bỏ card ảo VMware, Hyper-V, Tailscale, WireGuard, ZeroTier...).
  - Tự kiểm tra Bot Token (`getMe`) và tự bắt `Chat ID` (`getUpdates`) ngay khi người dùng bấm `/start`.
- **Công cụ hỗ trợ bật WOL trên Windows**: Kiểm tra Fast Startup & driver USB-Serial không cần Admin; chỉ xin quyền UAC khi người dùng bấm nút tự động sửa cấu hình card mạng & tắt Fast Startup.
- **Firmware ESP8266 tối ưu RAM & tự phục hồi**:
  - Lưu cấu hình vào LittleFS (`/config.json`), chạy BearSSL tối ưu buffer cho Telegram Bot API.
  - Khóa cứng đúng `chat_id` chủ sở hữu, giao diện nút bấm Inline Keyboard (`⚡ Bật PC` / `📡 Trạng thái ESP`).
  - **Captive Portal tách biệt**: Chỉ bật WiFi AP `ESP-WOL-Setup-XXXX` khi chưa có cấu hình, rớt WiFi lúc khởi động, hoặc nhấn giữ nút `FLASH` (GPIO0) 5 giây. Lưu xong tự `ESP.restart()` để nhường trọn RAM cho TLS.

## Phần cứng hỗ trợ

- **NodeMCU v2 / v3 (ESP8266 4MB Flash)** — CP2102 hoặc CH340
- **Wemos D1 Mini (ESP8266 4MB Flash)**

> **Lưu ý:** ESP8266 chỉ hỗ trợ **WiFi 2.4GHz** (không hỗ trợ 5GHz).

## Quy trình sử dụng cho người dùng cuối

1. **Bước 1 — Cắm ESP & Chọn PC**: Cắm cáp USB (cáp truyền được dữ liệu, không dùng cáp sạc thuần) nối ESP8266 với PC cần bật. App tự nhận cổng COM và địa chỉ MAC card mạng dây.
2. **Bước 2 — WiFi 2.4GHz & Telegram**: Nhập WiFi 2.4GHz nhà bạn, tạo bot qua `@BotFather` dán Token vào app, bấm **Tự bắt Chat ID** rồi mở bot vừa tạo nhấn **Start**.
3. **Bước 3 — Nạp & Kiểm tra**: Bấm **Nạp Firmware mới + Cấu hình**. ESP sẽ tự nạp, nối WiFi và nhắn tin xác nhận kèm nút bấm về thẳng Telegram của bạn.

### Đổi WiFi / cấu hình sau này
- **Cách 1 (Không cần tháo mạch)**: Nhấn giữ nút **`FLASH`** (GPIO0) trên mạch ESP trong **5 giây** đến khi đèn LED nháy nhanh, dùng điện thoại kết nối WiFi `ESP-WOL-Setup-XXXX` (mở trình duyệt tới `192.168.4.1`) để đổi thông số.
- **Cách 2**: Cắm lại ESP vào PC, mở tool chọn **Chỉ cập nhật Cấu hình (2 giây)**.

## Checklist bật Wake-on-LAN trên PC

1. **BIOS/UEFI**: Bật `Wake on LAN` / `Power On By PCI-E` (tùy hãng mainboard). Tắt `ErP Ready` (Deep Sleep S4/S5) nếu cổng LAN bị ngắt điện khi tắt máy.
2. **Windows**:
   - Tắt **Fast Startup** (Turn on fast startup).
   - Trong Device Manager -> Card mạng Ethernet -> Power Management: tick `Allow this device to wake the computer` và `Only allow a magic packet to wake the computer`.
   - Trong Advanced: bật `Wake on Magic Packet = Enabled`.
   *(Có thể dùng nút **Kiểm tra & Tự bật WOL Windows** ngay trong Bước 1 của Desktop App).*

## Cấu trúc dự án

```text
esp-wol-kit/
├── firmware/           # PlatformIO C++ firmware cho ESP8266 (4MB, LittleFS)
├── desktop-app/        # Tauri v2 (Rust backend + Vite TypeScript UI)
├── web/                # Trang giới thiệu & hướng dẫn (Astro static site)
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

> **Lưu ý:** `desktop-app/src-tauri/assets/firmware.bin` không được lưu trong git (đã thêm vào `.gitignore`) để tránh nhúng bản firmware cũ. Trước khi build Desktop App cục bộ, cần build firmware bằng `pio run` rồi copy sang `desktop-app/src-tauri/assets/firmware.bin` (như lệnh ở trên), hoặc tải `esp8266-wol-firmware.bin` từ [GitHub Releases](https://github.com/methanol-dev/esp-wol-kit/releases) và đổi tên thành `firmware.bin` đặt vào thư mục đó.

```powershell
cd desktop-app
npm ci
npm run build
npx tauri build
```
File `.exe` portable nằm tại `desktop-app/src-tauri/target/release/esp-wol-flasher.exe`.
