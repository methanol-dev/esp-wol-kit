import { DOWNLOADS, SITE } from "./site";

export const EN_SITE = {
  name: SITE.name,
  title: "ESP-WOL-Kit — Wake Your PC Remotely via Telegram",
  url: SITE.url,
  locale: "en_US",
  version: SITE.version,
  githubRepo: SITE.githubRepo,
  githubIssues: SITE.githubIssues,
  adsenseClient: SITE.adsenseClient,
  downloads: DOWNLOADS,
};

export interface ReleaseAssetHash {
  id: "REL-01" | "REL-02" | "REL-03";
  filename: string;
  sizeLabel: string;
  sha256: string;
  url: string;
}

export const RELEASE_SHA256: ReleaseAssetHash[] = [
  {
    id: "REL-01",
    filename: "ESP-WOL-Flasher-Portable-x64.exe",
    sizeLabel: "~5.2 MB (5,200,896 B)",
    sha256: "4561902be4b894e099b0235279f5bdc1d5774c867c7542f790266950813b305c",
    url: DOWNLOADS.portableExe,
  },
  {
    id: "REL-02",
    filename: "ESP.WOL.Flasher_1.3.0_x64-setup.exe",
    sizeLabel: "~2.2 MB (2,167,531 B)",
    sha256: "a0f7215cbcfbc710e690edc69ca49869b483f9bf3a1ca31e76b5e7b0016eaac2",
    url: DOWNLOADS.installerExe,
  },
  {
    id: "REL-03",
    filename: "esp8266-wol-firmware.bin",
    sizeLabel: "~514 KB (514,400 B)",
    sha256: "4c9fd53640de48f37312d96208624cd7507c308a291d9345e1d6c6b887b22da9",
    url: DOWNLOADS.firmwareBin,
  },
];

export const EN_AFFILIATE_DISCLOSURE =
  "Some hardware links on this page are affiliate links (Amazon / AliExpress). Buying through them costs you nothing extra and helps keep this open-source firmware and Windows flasher free. As an Amazon Associate, we may earn from qualifying purchases.";

export type EnAffiliateItemId =
  | "esp8266"
  | "usbDataCable"
  | "charger5v"
  | "tuyaPcie"
  | "smartPlug";

export interface EnAffiliateUrls {
  amazonUrl: string;
  aliexpressUrl: string;
}

// Single source of truth: swap search links with Amazon OneLink / AliExpress affiliate URLs after approval.
export const EN_AFFILIATE_URLS: Record<EnAffiliateItemId, EnAffiliateUrls> = {
  esp8266: {
    amazonUrl:
      "https://www.amazon.com/s?k=Wemos+D1+Mini+ESP8266+USB-C+4MB",
    aliexpressUrl:
      "https://www.aliexpress.com/wholesale?SearchText=Wemos+D1+Mini+ESP8266+Type-C+4MB",
  },
  usbDataCable: {
    amazonUrl: "https://www.amazon.com/s?k=USB-C+data+transfer+cable",
    aliexpressUrl:
      "https://www.aliexpress.com/wholesale?SearchText=USB-C+data+sync+cable",
  },
  charger5v: {
    amazonUrl: "https://www.amazon.com/s?k=5V+1A+USB+wall+charger+UL+listed",
    aliexpressUrl:
      "https://www.aliexpress.com/wholesale?SearchText=5V+1A+USB+power+adapter",
  },
  tuyaPcie: {
    amazonUrl: "https://www.amazon.com/s?k=PCIe+remote+power+switch+WiFi+Tuya+PC",
    aliexpressUrl:
      "https://www.aliexpress.com/wholesale?SearchText=Tuya+PCIe+remote+PC+power+switch",
  },
  smartPlug: {
    amazonUrl: "https://www.amazon.com/s?k=TP-Link+Tapo+smart+plug+WiFi",
    aliexpressUrl:
      "https://www.aliexpress.com/wholesale?SearchText=Tuya+WiFi+smart+plug",
  },
};

export interface EnAffiliateItem {
  id: EnAffiliateItemId;
  code: string;
  name: string;
  category: "bom" | "alternative";
  roleTag: string;
  tagline: string;
  badge?: string;
  badgeTone?: "ok" | "info" | "warn";
  featured?: boolean;
  points: string[];
  warning?: string;
  amazonUrl: string;
  aliexpressUrl: string;
}

export const EN_AFFILIATE_ITEMS: EnAffiliateItem[] = [
  {
    id: "esp8266",
    code: "BOM-01",
    name: "ESP8266 4MB Board (Wemos D1 Mini / NodeMCU)",
    category: "bom",
    roleTag: "Core board · 4MB Flash",
    tagline: "The only microcontroller needed to build the Telegram WOL bridge",
    badge: "Required",
    badgeTone: "info",
    featured: true,
    points: [
      "Pick a 4MB Flash board (Wemos D1 Mini USB-C or NodeMCU CP2102/CH340)",
      "Built-in USB port flashes in ~15 seconds using the Windows .exe",
      "Connects to 2.4GHz Wi-Fi and idles under 0.5W (~$1/year electricity)",
      "USB-C revisions are easiest to pair with modern spare cables",
    ],
    warning: "Avoid ESP-01 modules — no onboard USB bridge and only 1MB Flash.",
    ...EN_AFFILIATE_URLS.esp8266,
  },
  {
    id: "usbDataCable",
    code: "BOM-02",
    name: "USB Data Transfer Cable",
    category: "bom",
    roleTag: "Required for flashing",
    tagline: "Connects the ESP8266 to your PC for initial firmware flashing",
    badge: "Common gotcha",
    badgeTone: "warn",
    points: [
      "Must be a 4-wire data cable so Windows enumerates a COM port",
      "Match USB-C or Micro-USB to the board you order",
      "Any spare phone sync cable usually works out of the box",
    ],
    warning: "Charge-only cables (bundled with mini fans or earbuds) will hide the COM port.",
    ...EN_AFFILIATE_URLS.usbDataCable,
  },
  {
    id: "charger5v",
    code: "BOM-03",
    name: "5V USB Power Adapter (1A–2A)",
    category: "bom",
    roleTag: "Optional · 24/7 power",
    tagline: "Keeps the ESP8266 online independently while the PC is shut down",
    badge: "Optional",
    badgeTone: "ok",
    points: [
      "Recommended if your motherboard cuts USB standby power in S5",
      "A router USB port or spare phone charger also works reliably",
      "Draws less than 0.5W during continuous 24/7 operation",
    ],
    ...EN_AFFILIATE_URLS.charger5v,
  },
  {
    id: "tuyaPcie",
    code: "ALT-01",
    name: "PCIe Tuya Remote PC Power Card",
    category: "alternative",
    roleTag: "Alternative · Physical PWR_SW",
    tagline: "Hardware button switcher if your PC has no Ethernet or WOL support",
    badge: "No LAN / WOL needed",
    badgeTone: "warn",
    points: [
      "Installs inside a PCIe slot and wires directly to motherboard PWR_SW pins",
      "Useful for Wi-Fi-only desktops or older motherboards lacking Wake-on-LAN",
    ],
    ...EN_AFFILIATE_URLS.tuyaPcie,
  },
  {
    id: "smartPlug",
    code: "ALT-02",
    name: "Wi-Fi Smart Plug (Tapo / Tuya)",
    category: "alternative",
    roleTag: "Alternative · AC Power Loss",
    tagline: "Simplest fallback if you do not want to configure Wake-on-LAN",
    badge: "No case opening",
    badgeTone: "info",
    points: [
      "Relies on BIOS Restore on AC Power Loss = Power On",
      "Note: your PC will automatically boot after every grid power outage",
    ],
    ...EN_AFFILIATE_URLS.smartPlug,
  },
];

export const EN_BOM_ITEMS = EN_AFFILIATE_ITEMS.filter((i) => i.category === "bom");
export const EN_ALT_ITEMS = EN_AFFILIATE_ITEMS.filter((i) => i.category === "alternative");

export const EN_AFFILIATE_BY_ID = EN_AFFILIATE_ITEMS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<EnAffiliateItemId, EnAffiliateItem>
);

export interface EnGuideItem {
  code: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  readingTime: string;
  updatedAt: string;
}

export const EN_GUIDES: EnGuideItem[] = [
  {
    code: "DOC-01",
    slug: "/en/guides/wake-pc-behind-cgnat-starlink/",
    title: "Wake Your PC Behind CGNAT, Starlink, or 5G Home Internet (No Port Forwarding)",
    description:
      "Why UDP port 9 forwarding and DDNS fail on Starlink, T-Mobile 5G, and fiber CGNAT — plus how a ~$5 ESP8266 Telegram bridge bypasses NAT cleanly.",
    category: "Networking & CGNAT",
    readingTime: "5 min read",
    updatedAt: "2026-12-26",
  },
  {
    code: "DOC-02",
    slug: "/en/guides/remote-gaming-parsec-moonlight-esp8266/",
    title: "Remote Gaming Setup: Wake a Shut-Down PC for Moonlight, Parsec, or RustDesk",
    description:
      "Keep your gaming rig at 0W until needed, wake it over 4G/5G via Telegram in 20 seconds, and avoid Lock Screen / headless GPU black-screen traps.",
    category: "Remote Gaming",
    readingTime: "6 min read",
    updatedAt: "2026-12-26",
  },
  {
    code: "DOC-03",
    slug: "/en/guides/fix-windows-11-wake-on-lan-fast-startup/",
    title: "Fix Wake-on-LAN Not Working After Shutdown on Windows 10/11 (Fast Startup & BIOS)",
    description:
      "Complete checklist to fix 90% of S5 Wake-on-LAN failures: disable Fast Startup, enable Magic Packet, switch off ErP Ready in ASUS/MSI/Gigabyte/ASRock BIOS, and Linux ethtool tip.",
    category: "Windows & BIOS",
    readingTime: "6 min read",
    updatedAt: "2026-12-26",
  },
  {
    code: "DOC-04",
    slug: "/en/guides/wake-on-lan-bios-asus-msi-gigabyte-asrock/",
    title: "Wake-on-LAN BIOS Settings: ASUS, MSI, Gigabyte & ASRock (Disable ErP Ready)",
    description:
      "Exact UEFI/BIOS menu paths to disable ErP Ready / Deep Sleep and enable Power On By PCI-E on ASUS, MSI, Gigabyte, and ASRock motherboards.",
    category: "BIOS Setup",
    readingTime: "5 min read",
    updatedAt: "2026-12-26",
  },
  {
    code: "DOC-05",
    slug: "/en/guides/turn-on-and-off-pc-remotely-telegram/",
    title: "Turn On and Off Your PC Remotely via Telegram (Safe Shutdown + Wake)",
    description:
      "Pair ESP-WOL-Kit hardware wake (0W standby, CGNAT-proof) with safe remote shutdown via Moonlight/Parsec, OpenSSH, or a Chat-ID-locked Telegram script.",
    category: "Telegram & Automation",
    readingTime: "6 min read",
    updatedAt: "2026-12-28",
  },
  {
    code: "DOC-06",
    slug: "/en/guides/wake-on-lan-ubuntu-linux-ethtool-systemd/",
    title: "Ubuntu & Linux Wake-on-LAN Persistent After Reboot (Netplan, nmcli, systemd)",
    description:
      "Keep ethtool Wake-on-LAN enabled across reboots on Ubuntu, Debian, and Proxmox VE (vmbr0 bridge tip), plus Telegram /ping SSH port 22 checks.",
    category: "Linux & Proxmox",
    readingTime: "6 min read",
    updatedAt: "2026-12-28",
  },
  {
    code: "DOC-07",
    slug: "/en/guides/esp8266-wake-on-lan-telegram-wiring-code/",
    title: "ESP8266 Wake-on-LAN via Telegram: Wiring, BearSSL TLS & Rust Flasher",
    description:
      "Build a zero-soldering Wemos D1 Mini or NodeMCU Telegram WOL bridge using 5V USB power, pinned BearSSL TLS 1.2, LittleFS atomic saves, and UDP 9/7 bursts.",
    category: "Hardware & Firmware",
    readingTime: "7 min read",
    updatedAt: "2026-12-28",
  },
];

export interface EnToolItem {
  code: string;
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  category: string;
  ctaLabel: string;
}

export const EN_TOOLS: EnToolItem[] = [
  {
    code: "TOOL-01",
    slug: "/en/tools/wol-packet-generator/",
    title: "Wake-on-LAN Magic Packet, Subnet Broadcast & Script Generator",
    shortTitle: "Magic Packet Generator",
    description:
      "Validate MAC formats, compute CIDR directed broadcast IPs, inspect the 102-byte hex packet, and download .bat, PowerShell, Linux, or ESP8266 scripts.",
    category: "Packet & Scripts",
    ctaLabel: "Open generator →",
  },
  {
    code: "TOOL-02",
    slug: "/en/tools/wol-troubleshooter/",
    title: "Interactive Wake-on-LAN Troubleshooter (BIOS / Windows / CGNAT / Linux)",
    shortTitle: "WOL Troubleshooter",
    description:
      "Pick your symptom, OS, motherboard brand, and ISP type to pinpoint Fast Startup, ErP Ready, or CGNAT failures and copy a tailored diagnostic command.",
    category: "Diagnostics",
    ctaLabel: "Run wizard →",
  },
];

export interface RoutePair {
  vi: string;
  en: string;
}

export const ROUTE_PAIRS: RoutePair[] = [
  { vi: "/", en: "/en/" },
  { vi: "/download/", en: "/en/download/" },
  { vi: "/huong-dan/", en: "/en/guides/" },
  { vi: "/chinh-sach-bao-mat/", en: "/en/privacy/" },
  { vi: "/cong-cu/", en: "/en/tools/" },
  { vi: "/cong-cu/tao-goi-wol/", en: "/en/tools/wol-packet-generator/" },
  { vi: "/cong-cu/chan-doan-loi-wol/", en: "/en/tools/wol-troubleshooter/" },
  {
    vi: "/huong-dan/wake-on-lan-cgnat-viettel-fpt-vnpt/",
    en: "/en/guides/wake-pc-behind-cgnat-starlink/",
  },
  {
    vi: "/huong-dan/combo-bat-pc-tu-xa-parsec-moonlight-rustdesk/",
    en: "/en/guides/remote-gaming-parsec-moonlight-esp8266/",
  },
  {
    vi: "/huong-dan/sua-loi-wake-on-lan-windows-10-11/",
    en: "/en/guides/fix-windows-11-wake-on-lan-fast-startup/",
  },
  {
    vi: "/huong-dan/bat-wake-on-lan-bios/",
    en: "/en/guides/wake-on-lan-bios-asus-msi-gigabyte-asrock/",
  },
  {
    vi: "/huong-dan/bat-tat-may-tinh-tu-xa-qua-telegram/",
    en: "/en/guides/turn-on-and-off-pc-remotely-telegram/",
  },
  {
    vi: "/huong-dan/bat-wake-on-lan-laptop-ubuntu-linux/",
    en: "/en/guides/wake-on-lan-ubuntu-linux-ethtool-systemd/",
  },
];
