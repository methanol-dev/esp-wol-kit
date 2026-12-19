export const SITE = {
  name: "ESP-WOL-Kit",
  title: "ESP-WOL-Kit — Bật Máy Tính Từ Xa Qua Telegram",
  url: (import.meta.env.PUBLIC_SITE_URL || "https://wol.methanol.io.vn").replace(/\/$/, ""),
  locale: "vi_VN",
  version: "1.1.0",
  githubRepo: "https://github.com/methanol-dev/esp-wol-kit",
};

export const DOWNLOADS = {
  portableExe:
    "https://github.com/methanol-dev/esp-wol-kit/releases/download/v1.1.0/ESP-WOL-Flasher-Portable-x64.exe",
  installerExe:
    "https://github.com/methanol-dev/esp-wol-kit/releases/download/v1.1.0/ESP.WOL.Flasher_1.1.0_x64-setup.exe",
  firmwareBin:
    "https://github.com/methanol-dev/esp-wol-kit/releases/download/v1.1.0/esp8266-wol-firmware.bin",
  releasePage:
    "https://github.com/methanol-dev/esp-wol-kit/releases/tag/v1.1.0",
};

// Thay đổi thông tin liên hệ bán hàng của bạn duy nhất tại đây
export const CONTACT = {
  zaloPhone: "0333786867",
  zaloUrl: "https://zalo.me/0333786867",
  shopeeUrl: "https://shopee.vn/esp-wol-kit",
  supportEmail: "support@espwol.vn",
  warrantyText: "Bảo hành 1 đổi 1 trong 6 tháng (lỗi mạch hoặc phần mềm)",
};

export interface ProductPackage {
  id: "basic" | "full" | "pro";
  name: string;
  price: number;
  priceLabel: string;
  tagline: string;
  badge?: string;
  featured?: boolean;
  items: string[];
  ctaLabel: string;
}

export const PACKAGES: ProductPackage[] = [
  {
    id: "basic",
    name: "Gói Cơ Bản",
    price: 149000,
    priceLabel: "149.000đ",
    tagline: "Cho bạn đã có sẵn cáp USB truyền dữ liệu & củ sạc 5V",
    items: [
      "Mạch ESP8266 (4MB Flash) đã nạp sẵn Firmware v1.1.0",
      "Vỏ bảo vệ nhỏ gọn chống chạm chập",
      "Tool Windows .exe miễn phí (tự bắt MAC, tắt Fast Startup)",
      "Hướng dẫn bật BIOS WOL & video cấu hình 3 bước",
    ],
    ctaLabel: "Chọn Gói Cơ Bản (149K)",
  },
  {
    id: "full",
    name: "Gói Đầy Đủ",
    price: 199000,
    priceLabel: "199.000đ",
    tagline: "Cắm phát ăn ngay — tránh 100% lỗi cáp sạc thuần",
    badge: "Khuyên dùng",
    featured: true,
    items: [
      "Mạch ESP8266 (4MB Flash) đã nạp sẵn Firmware v1.1.0",
      "Vỏ in 3D hoàn thiện sắc nét, tản nhiệt tốt",
      "Cáp USB truyền dữ liệu chuẩn (dùng nạp & cấp nguồn)",
      "Củ sạc 5V ổn định, chạy 24/7 không treo mạch",
      "Tool Windows .exe + Bảo hành 1 đổi 1 6 tháng",
    ],
    ctaLabel: "Chọn Gói Đầy Đủ (199K)",
  },
  {
    id: "pro",
    name: "Gói Cài Sẵn 1-1",
    price: 249000,
    priceLabel: "249.000đ",
    tagline: "Nhận hàng xong ngồi xem kỹ thuật viên làm hộ A–Z",
    badge: "Nhàn nhất",
    items: [
      "Trọn bộ phần cứng như Gói Đầy Đủ (vỏ + cáp data + củ sạc)",
      "Hỗ trợ UltraView 1-1 bật Wake-on-LAN trong BIOS",
      "Tự cấu hình Windows, tạo Bot Telegram & khóa Chat ID",
      "Test bật máy từ xa qua 4G thành công mới bàn giao",
      "Ưu tiên hỗ trợ kỹ thuật nhanh qua Zalo",
    ],
    ctaLabel: "Chọn Gói Cài Sẵn (249K)",
  },
];

export interface GuideItem {
  slug: string;
  title: string;
  description: string;
  category: string;
  readingTime: string;
  updatedAt: string;
}

export const GUIDES: GuideItem[] = [
  {
    slug: "/huong-dan/bat-may-tinh-tu-xa-qua-dien-thoai",
    title: "Cách bật máy tính từ xa bằng điện thoại 4G/WiFi không cần mở port",
    description:
      "Giải thích vì sao Wake-on-LAN qua Internet hay lỗi trên mạng nhà tại Việt Nam (CGNAT, xóa ARP) và cách dùng cầu nối ESP8266 + Telegram ổn định 100%.",
    category: "Kiến thức nền",
    readingTime: "5 phút đọc",
    updatedAt: "2026-12-20",
  },
  {
    slug: "/huong-dan/bat-wake-on-lan-bios",
    title: "Hướng dẫn bật Wake-on-LAN trong BIOS ASUS, MSI, Gigabyte, ASRock",
    description:
      "Đường dẫn chi tiết từng hãng mainboard để bật Power On By PCI-E và tắt ErP Ready để cổng LAN vẫn có điện khi shutdown PC.",
    category: "Cài đặt BIOS",
    readingTime: "6 phút đọc",
    updatedAt: "2026-12-20",
  },
  {
    slug: "/huong-dan/sua-loi-wake-on-lan-windows-10-11",
    title: "Sửa lỗi Wake-on-LAN không hoạt động trên Windows 10/11 (Fast Startup)",
    description:
      "Checklist xử lý dứt điểm 90% lỗi PC không bật được sau khi Shutdown: tắt Fast Startup, bật Wake on Magic Packet và chỉnh Energy Efficient Ethernet.",
    category: "Khắc phục lỗi",
    readingTime: "5 phút đọc",
    updatedAt: "2026-12-20",
  },
  {
    slug: "/huong-dan/so-sanh-cach-bat-pc-tu-xa",
    title: "So sánh 3 cách bật PC từ xa: ESP8266 Telegram vs Card PCIe Tuya vs Ổ cắm WiFi",
    description:
      "Phân tích ưu nhược điểm, chi phí thực tế, độ an toàn cho mainboard và rủi ro tự bật khi cúp điện của 3 giải pháp phổ biến nhất hiện nay.",
    category: "Tư vấn chọn mua",
    readingTime: "6 phút đọc",
    updatedAt: "2026-12-20",
  },
];
