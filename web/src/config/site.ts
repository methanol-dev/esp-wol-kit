export const SITE = {
  name: "ESP-WOL-Kit",
  title: "ESP-WOL-Kit — Tự Làm Bộ Bật Máy Tính Từ Xa Qua Telegram",
  url: (import.meta.env.PUBLIC_SITE_URL || "https://wol.methanol.io.vn").replace(/\/$/, ""),
  locale: "vi_VN",
  version: "1.3.0",
  githubRepo: "https://github.com/methanol-dev/esp-wol-kit",
  githubIssues: "https://github.com/methanol-dev/esp-wol-kit/issues",
  zaloPhone: "0333786867",
  zaloUrl: "https://zalo.me/0333786867",
  adsenseClient: "ca-pub-3721902833694283",
};

export const DOWNLOADS = {
  portableExe:
    "https://github.com/methanol-dev/esp-wol-kit/releases/download/v1.3.0/ESP-WOL-Flasher-Portable-x64.exe",
  installerExe:
    "https://github.com/methanol-dev/esp-wol-kit/releases/download/v1.3.0/ESP.WOL.Flasher_1.3.0_x64-setup.exe",
  firmwareBin:
    "https://github.com/methanol-dev/esp-wol-kit/releases/download/v1.3.0/esp8266-wol-firmware.bin",
  sha256Sums:
    "https://github.com/methanol-dev/esp-wol-kit/releases/download/v1.3.0/SHA256SUMS.txt",
  releasePage:
    "https://github.com/methanol-dev/esp-wol-kit/releases/tag/v1.3.0",
};

export const AFFILIATE_DISCLOSURE =
  "Một số liên kết mua linh kiện trên trang là liên kết tiếp thị liên kết Shopee. Bạn không mất thêm chi phí nào khi mua qua link, đồng thời giúp duy trì dự án mã nguồn mở này.";

export type AffiliateItemId =
  | "esp8266"
  | "usbDataCable"
  | "charger5v"
  | "tuyaPcie"
  | "smartPlug";

export interface AffiliateItem {
  id: AffiliateItemId;
  name: string;
  category: "bom" | "alternative";
  roleTag: string;
  tagline: string;
  badge?: string;
  badgeTone?: "ok" | "info" | "warn";
  featured?: boolean;
  points: string[];
  warning?: string;
  shopeeUrl: string;
  ctaLabel: string;
}

// Dán link rút gọn Shopee Affiliate (https://s.shopee.vn/...) vào đúng 1 chỗ này sau khi được duyệt.
export const AFFILIATE_URLS: Record<AffiliateItemId, string> = {
  esp8266:
    "https://shopee.vn/search?keyword=Wemos%20D1%20Mini%20ESP8266%20Type-C%204MB",
  usbDataCable:
    "https://shopee.vn/search?keyword=cap%20usb%20type%20c%20truyen%20du%20lieu",
  charger5v:
    "https://shopee.vn/search?keyword=cu%20sac%205v%201a%20chinh%20hang",
  tuyaPcie:
    "https://shopee.vn/search?keyword=card%20pcie%20tuya%20bat%20may%20tinh%20tu%20xa",
  smartPlug:
    "https://shopee.vn/search?keyword=o%20cam%20thong%20minh%20wifi%20tuya",
};

export const AFFILIATE_ITEMS: AffiliateItem[] = [
  {
    id: "esp8266",
    name: "Mạch ESP8266 4MB (Wemos D1 Mini / NodeMCU)",
    category: "bom",
    roleTag: "Mạch chính · 4MB Flash",
    tagline: "Linh kiện chính duy nhất cần mua để tự làm bộ bật PC Telegram",
    badge: "Bắt buộc",
    badgeTone: "info",
    featured: true,
    points: [
      "Chọn bản 4MB Flash (Wemos D1 Mini Type-C hoặc NodeMCU CP2102/CH340)",
      "Có sẵn cổng USB cắm PC nạp 15 giây bằng Tool .exe",
      "Kết nối WiFi 2.4GHz, ăn điện < 0.5W (~10K/năm)",
      "Khuyên chọn bản Type-C cho tiện dây cáp",
    ],
    warning: "Tránh mua nhầm ESP-01 (không có cổng USB, chỉ 1MB Flash).",
    shopeeUrl: AFFILIATE_URLS.esp8266,
    ctaLabel: "Mua ESP8266 trên Shopee ↗",
  },
  {
    id: "usbDataCable",
    name: "Cáp USB Truyền Dữ Liệu (Data)",
    category: "bom",
    roleTag: "Bắt buộc khi nạp",
    tagline: "Dùng để kết nối mạch ESP8266 với PC khi nạp firmware lần đầu",
    badge: "Dễ mua nhầm",
    badgeTone: "warn",
    points: [
      "Bắt buộc cáp có lõi truyền dữ liệu (4 dây) để PC nhận cổng COM",
      "Chọn đúng đầu Type-C hoặc MicroUSB khớp mạch đã mua",
      "Có thể tận dụng dây sạc zin theo điện thoại (hỗ trợ truyền data)",
    ],
    warning: "Cáp sạc thuần đi kèm quạt mini/tai nghe sẽ khiến Tool không thấy cổng COM.",
    shopeeUrl: AFFILIATE_URLS.usbDataCable,
    ctaLabel: "Xem Cáp Data trên Shopee ↗",
  },
  {
    id: "charger5v",
    name: "Củ Sạc 5V Ổn Định (1A – 2A)",
    category: "bom",
    roleTag: "Tùy chọn · Nguồn 24/7",
    tagline: "Cấp nguồn độc lập cho mạch chạy bền bỉ 24/7 khi tắt PC",
    badge: "Tùy chọn",
    badgeTone: "ok",
    points: [
      "Nuôi mạch ESP8266 chạy 24/7 độc lập khi PC đã tắt hẳn",
      "Tránh cắm cổng USB PC nếu mainboard ngắt nguồn USB khi Shutdown",
      "Có thể dùng củ sạc điện thoại cũ hoặc cổng USB trên router WiFi",
    ],
    shopeeUrl: AFFILIATE_URLS.charger5v,
    ctaLabel: "Xem Củ Sạc 5V trên Shopee ↗",
  },
  {
    id: "tuyaPcie",
    name: "Card PCIe Tuya Bật PC Từ Xa",
    category: "alternative",
    roleTag: "Thay thế · Kích nút PWR_SW",
    tagline: "Giải pháp thay thế cho PC không dùng dây mạng LAN",
    badge: "Không cần LAN / WOL",
    badgeTone: "warn",
    points: [
      "Gắn khe PCIe + nối dây PWR_SW, kích nút nguồn vật lý",
      "Phù hợp PC không cắm dây mạng LAN hoặc main cổ không hỗ trợ Wake-on-LAN",
    ],
    shopeeUrl: AFFILIATE_URLS.tuyaPcie,
    ctaLabel: "Xem Card PCIe Tuya ↗",
  },
  {
    id: "smartPlug",
    name: "Ổ Cắm Thông Minh WiFi (Tuya/Tapo)",
    category: "alternative",
    roleTag: "Thay thế · AC Power Loss",
    tagline: "Đơn giản nhất nếu không muốn chỉnh Wake-on-LAN",
    badge: "Không tháo máy",
    badgeTone: "info",
    points: [
      "Bật nguồn bằng tính năng AC Power Loss trong BIOS",
      "Dễ cài cho người không rành mạng, lưu ý tự bật nếu cúp điện có lại",
    ],
    shopeeUrl: AFFILIATE_URLS.smartPlug,
    ctaLabel: "Xem Ổ Cắm WiFi ↗",
  },
];

export const BOM_ITEMS = AFFILIATE_ITEMS.filter((item) => item.category === "bom");
export const ALT_AFFILIATE_ITEMS = AFFILIATE_ITEMS.filter(
  (item) => item.category === "alternative"
);

export const AFFILIATE_BY_ID = AFFILIATE_ITEMS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AffiliateItemId, AffiliateItem>
);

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
    slug: "/huong-dan/bat-may-tinh-tu-xa-qua-dien-thoai/",
    title: "Cách bật máy tính từ xa bằng điện thoại 4G/WiFi không cần mở port",
    description:
      "Giải thích vì sao Wake-on-LAN qua Internet hay lỗi trên mạng nhà tại Việt Nam (CGNAT, xóa ARP) và cách dùng cầu nối ESP8266 + Telegram ổn định 100%.",
    category: "Kiến thức nền",
    readingTime: "5 phút đọc",
    updatedAt: "2026-12-20",
  },
  {
    slug: "/huong-dan/bat-wake-on-lan-bios/",
    title: "Hướng dẫn bật Wake-on-LAN trong BIOS ASUS, MSI, Gigabyte, ASRock",
    description:
      "Đường dẫn chi tiết từng hãng mainboard để bật Power On By PCI-E và tắt ErP Ready để cổng LAN vẫn có điện khi shutdown PC.",
    category: "Cài đặt BIOS",
    readingTime: "6 phút đọc",
    updatedAt: "2026-12-20",
  },
  {
    slug: "/huong-dan/sua-loi-wake-on-lan-windows-10-11/",
    title: "Sửa lỗi Wake-on-LAN không hoạt động trên Windows 10/11 (Fast Startup)",
    description:
      "Checklist xử lý dứt điểm 90% lỗi PC không bật được sau khi Shutdown: tắt Fast Startup, bật Wake on Magic Packet và chỉnh Energy Efficient Ethernet.",
    category: "Khắc phục lỗi",
    readingTime: "5 phút đọc",
    updatedAt: "2026-12-20",
  },
  {
    slug: "/huong-dan/so-sanh-cach-bat-pc-tu-xa/",
    title: "So sánh 3 cách bật PC từ xa: ESP8266 Telegram vs Card PCIe Tuya vs Ổ cắm WiFi",
    description:
      "Phân tích ưu nhược điểm, chi phí thực tế, độ an toàn cho mainboard và rủi ro tự bật khi cúp điện của 3 giải pháp phổ biến nhất hiện nay.",
    category: "Tư vấn chọn mua",
    readingTime: "6 phút đọc",
    updatedAt: "2026-12-20",
  },
  {
    slug: "/huong-dan/combo-bat-pc-tu-xa-parsec-moonlight-rustdesk/",
    title: "Combo bật PC từ xa + chơi game & làm việc bằng Parsec, Moonlight, RustDesk",
    description:
      "Hướng dẫn ghép ESP8266 Telegram đánh thức PC từ trạng thái tắt hẳn rồi kết nối ngay bằng Parsec, Moonlight (Sunshine) hoặc RustDesk qua 4G/5G.",
    category: "Remote PC",
    readingTime: "6 phút đọc",
    updatedAt: "2026-12-25",
  },
  {
    slug: "/huong-dan/cai-driver-ch340-cp2102-esp8266-windows/",
    title: "Cài driver CH340 / CP2102 cho ESP8266 trên Windows 10/11 & sửa lỗi không nhận cổng COM",
    description:
      "Phân biệt chip nạp CH340 vs CP2102 trên Wemos D1 Mini/NodeMCU, cách cài driver chuẩn trên Windows 10/11 và xử lý lỗi cắm USB không hiện cổng COM.",
    category: "Phần cứng & Driver",
    readingTime: "5 phút đọc",
    updatedAt: "2026-12-25",
  },
  {
    slug: "/huong-dan/tao-bot-telegram-botfather-lay-chat-id/",
    title: "Cách tạo Bot Telegram bằng @BotFather và lấy Chat ID cá nhân trong 60 giây",
    description:
      "Hướng dẫn từng bước tạo Bot Token trên @BotFather, lấy đúng Chat ID số nguyên và cách bảo mật Token khi dùng cho thiết bị ESP8266.",
    category: "Cài đặt Telegram",
    readingTime: "4 phút đọc",
    updatedAt: "2026-12-25",
  },
  {
    slug: "/huong-dan/bat-wake-on-lan-laptop-ubuntu-linux/",
    title: "Hướng dẫn bật Wake-on-LAN trên Laptop (Dell, HP, Lenovo, ASUS) và Ubuntu / Linux",
    description:
      "Cách bật WOL trên các dòng Laptop có cổng LAN/Dock USB-C, cấu hình ethtool và systemd/netplan cố định trên Ubuntu/Debian để không mất WOL sau khi reboot.",
    category: "Laptop & Linux",
    readingTime: "6 phút đọc",
    updatedAt: "2026-12-25",
  },
  {
    slug: "/huong-dan/wake-on-lan-cgnat-viettel-fpt-vnpt/",
    title: "Xử lý Wake-on-LAN dính CGNAT mạng Viettel, FPT, VNPT không cần mở Port",
    description:
      "Cách kiểm tra modem nhà mạng có bị CGNAT (IP 100.64.x.x) hay không, vì sao mở port UDP 9 và DDNS vô tác dụng và cách dùng cầu nối ESP8266 vượt CGNAT 100%.",
    category: "Mạng & CGNAT",
    readingTime: "5 phút đọc",
    updatedAt: "2026-12-25",
  },
  {
    slug: "/huong-dan/cach-xem-dia-chi-mac-may-tinh-windows/",
    title: "Cách xem địa chỉ MAC máy tính Windows 10/11 chuẩn nhất (tránh nhầm card ảo)",
    description:
      "3 cách xem địa chỉ MAC Ethernet thật trên Windows 10/11 bằng CMD, Settings và Tool tự lọc card ảo VMware/Tailscale để cấu hình Wake-on-LAN không bị lỗi.",
    category: "Cài đặt Windows",
    readingTime: "4 phút đọc",
    updatedAt: "2026-12-26",
  },
  {
    slug: "/huong-dan/bat-tat-may-tinh-tu-xa-qua-telegram/",
    title: "Cách bật và tắt máy tính từ xa qua Telegram an toàn (không sập nguồn nóng)",
    description:
      "Kết hợp ESP8266 đánh thức PC từ trạng thái 0W + 3 cách tắt máy mềm an toàn (Remote App, SSH, Telegram script) khóa đúng Chat ID không hại SSD.",
    category: "Telegram & Tự động hóa",
    readingTime: "6 phút đọc",
    updatedAt: "2026-12-28",
  },
  {
    slug: "/huong-dan/cau-hinh-router-viettel-fpt-vnpt-wake-on-lan/",
    title: "Cấu hình modem Viettel ZTE, FPT G-97RG6M, VNPT iGate gán IP tĩnh Wake-on-LAN",
    description:
      "Hướng dẫn giữ IP LAN tĩnh (DHCP Reservation) trên modem Viettel, FPT, VNPT để ESP-WOL-Kit /ping ổn định và giải thích vì sao port forwarding vẫn lỗi.",
    category: "Router & Mạng",
    readingTime: "6 phút đọc",
    updatedAt: "2026-12-28",
  },
];

export interface ToolItem {
  code: string;
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  category: string;
  ctaLabel: string;
}

export const TOOLS: ToolItem[] = [
  {
    code: "TOOL-01",
    slug: "/cong-cu/tao-goi-wol/",
    title: "Tạo Gói Magic Packet, Tính Broadcast & Xuất File .bat / Script WOL",
    shortTitle: "Tạo gói Magic Packet",
    description:
      "Kiểm tra địa chỉ MAC, tính IP Broadcast theo CIDR, soi Hex 102-byte, tải magic-packet.bin và xuất file .bat, PowerShell, Linux, code ESP8266.",
    category: "Packet & Script",
    ctaLabel: "Mở công cụ →",
  },
  {
    code: "TOOL-02",
    slug: "/cong-cu/chan-doan-loi-wol/",
    title: "Chẩn Đoán & Sửa Lỗi Wake-on-LAN Tương Tác (BIOS / Windows / CGNAT)",
    shortTitle: "Chẩn đoán lỗi WOL",
    description:
      "Chọn triệu chứng, hệ điều hành, hãng mainboard và loại mạng để khoanh vùng đúng nguyên nhân và copy lệnh PowerShell/ethtool kiểm tra ngay.",
    category: "Chẩn đoán",
    ctaLabel: "Chẩn đoán ngay →",
  },
];
