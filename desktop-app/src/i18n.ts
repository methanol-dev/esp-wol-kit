export type Lang = "vi" | "en";

const STORAGE_KEY = "esp-wol-lang";

export function detectInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "vi" || saved === "en") {
      document.documentElement.lang = saved;
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  const nav = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "vi";
  const detected: Lang = nav.startsWith("vi") ? "vi" : "en";
  document.documentElement.lang = detected;
  return detected;
}

export function saveLang(lang: Lang): void {
  document.documentElement.lang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export interface Messages {
  windowTitle: string;
  appTitle: string;
  appSubtitle: string;
  steps: [string, string, string];
  step1Title: string;
  comPortLabel: string;
  espDetected: string;
  checkComPort: string;
  noComPortBadge: string;
  noComPortOption: string;
  rescanBtn: string;
  noComAlertHtml: string;
  adapterLabel: string;
  macInvalidBadge: string;
  recommendedTag: string;
  manualMacLabel: string;
  wifiAdapterWarnHtml: string;
  pcNameLabel: string;
  pcNamePlaceholder: string;
  wolCheckBtn: string;
  nextStep2Btn: string;
  step2Title: string;
  band24WarnHtml: string;
  ssidLabel: string;
  ssidPlaceholder: string;
  wifiPassLabel: string;
  wifiPassPlaceholder: string;
  hidePass: string;
  showPass: string;
  botGuideSummary: string;
  botGuideStepsHtml: string;
  botTokenLabel: string;
  tokenValidBadge: (username: string) => string;
  tokenErrorBadge: string;
  checkingBtn: string;
  verifyBtn: string;
  chatIdLabel: string;
  chatIdPlaceholder: string;
  cancelPollBtn: string;
  autoDetectChatIdBtn: string;
  advancedSummary: string;
  pcIpLabel: string;
  pcIpPlaceholder: string;
  pcIpInvalidBadge: string;
  apiBaseLabel: string;
  apiBasePlaceholder: string;
  apiBaseInvalidBadge: string;
  backBtn: string;
  nextStep3Btn: string;
  step3Title: string;
  summaryCom: string;
  summaryPcMac: string;
  summaryPcIp: string;
  summaryWifi: string;
  summaryBot: string;
  summaryApiBase: string;
  disabledLabel: string;
  botUnverified: string;
  flashAndConfigBtn: string;
  configOnlyBtn: string;
  prepFlashStage: string;
  connectingEspStage: string;
  doneStage: string;
  errorPrefix: string;
  successBannerHtml: (ip: string, rssi: number, bot: string) => string;
  backEditBtn: string;
  wolModalTitle: string;
  wolModalDesc: string;
  fastStartupLabel: string;
  fastStartupOn: string;
  fastStartupOff: string;
  fastStartupUnknown: string;
  usbDriverLabel: string;
  selectedAdapterLabel: string;
  adapterUnselected: string;
  checkingSystem: string;
  biosTipHtml: string;
  closeBtn: string;
  applyingWolBtn: string;
  applyWolBtn: string;
  pollNeedToken: string;
  pollWaiting: string;
  pollFound: (chatId: string, who: string) => string;
  pollCancelled: string;
  scanHwError: (err: string) => string;
  readConfigBtn: string;
  readingConfigBtn: string;
  readConfigOk: (hasToken: boolean) => string;
  readConfigEmpty: string;
  factoryResetBtn: string;
  resetModalTitle: string;
  resetModalDesc: string;
  resetConfirmBtn: string;
  resettingBtn: string;
  resetDoneMsg: string;
  tokenStoredPlaceholder: string;
  passStoredPlaceholder: string;
  tokenReentryNeededBadge: string;
  summaryTokenKept: string;
  summaryPassKept: string;
}

export const translations: Record<Lang, Messages> = {
  vi: {
    windowTitle: "ESP8266 WOL Flasher & Cài đặt",
    appTitle: "ESP8266 Telegram WOL Flasher",
    appSubtitle: "Nạp firmware, tự bắt MAC PC và cấu hình Bot Telegram trong 3 bước",
    steps: ["Cắm ESP & MAC", "WiFi & Telegram", "Nạp & Kiểm tra"],
    step1Title: "1. Cắm mạch ESP8266 & Chọn PC mục tiêu",
    comPortLabel: "Cổng COM của ESP8266",
    espDetected: "Đã nhận mạch ESP",
    checkComPort: "Kiểm tra lại cổng COM",
    noComPortBadge: "Chưa thấy cổng COM",
    noComPortOption: "-- Chưa phát hiện cổng COM nào --",
    rescanBtn: "Quét lại",
    noComAlertHtml:
      "Không thấy cổng COM? Hãy dùng cáp USB truyền dữ liệu (không dùng cáp sạc thuần) hoặc cài driver <b>CH340</b> / <b>CP2102</b>.",
    adapterLabel: "Card mạng PC cần bật từ xa (MAC Address)",
    macInvalidBadge: "MAC không hợp lệ",
    recommendedTag: "Khuyên dùng",
    manualMacLabel: "Tự nhập địa chỉ MAC thủ công (để nạp hộ cho PC khác)",
    wifiAdapterWarnHtml:
      "Cảnh báo: Card đang chọn là <b>Wi-Fi</b>. Đa số PC chỉ hỗ trợ Wake-on-LAN qua <b>mạng dây (Ethernet)</b>.",
    pcNameLabel: "Tên hiển thị của PC (trên nút bấm Telegram)",
    pcNamePlaceholder: "VD: PC Nhà",
    wolCheckBtn: "Kiểm tra & Tự bật WOL Windows",
    nextStep2Btn: "Tiếp theo: WiFi & Telegram →",
    step2Title: "2. Cấu hình WiFi 2.4GHz & Telegram Bot",
    band24WarnHtml:
      "<b>Bắt buộc:</b> ESP8266 chỉ bắt được WiFi băng tần <b>2.4GHz</b> (không hỗ trợ 5GHz).",
    ssidLabel: "Tên WiFi (SSID 2.4GHz)",
    ssidPlaceholder: "Nhập tên WiFi nhà bạn",
    wifiPassLabel: "Mật khẩu WiFi",
    wifiPassPlaceholder: "Nhập mật khẩu WiFi",
    hidePass: "Ẩn",
    showPass: "Hiện",
    botGuideSummary: "Chưa có Bot Token? Xem hướng dẫn tạo bot Telegram trong 30 giây",
    botGuideStepsHtml:
      "<li>Mở Telegram, tìm <b>@BotFather</b> và nhấn <b>Start</b>.</li>" +
      "<li>Gửi lệnh <code>/newbot</code>, đặt tên bot (kết thúc bằng chữ <code>bot</code>).</li>" +
      "<li>Copy đoạn <b>Token</b> có dạng <code>123456789:AAH...</code> dán vào ô bên dưới.</li>",
    botTokenLabel: "Telegram Bot Token",
    tokenValidBadge: (username: string) => `Hợp lệ: ${username}`,
    tokenErrorBadge: "Token lỗi",
    checkingBtn: "Đang kiểm tra...",
    verifyBtn: "Kiểm tra",
    chatIdLabel: "Telegram Chat ID (Chỉ định đúng tài khoản của bạn)",
    chatIdPlaceholder: "Bấm nút bên phải để tự bắt",
    cancelPollBtn: "Hủy chờ",
    autoDetectChatIdBtn: "Tự bắt Chat ID",
    advancedSummary: "Cài đặt nâng cao (Tùy chọn: Kiểm tra PC lên nguồn & Proxy Telegram)",
    pcIpLabel: "IP LAN của PC (tự lấy để xác nhận PC đã lên nguồn sau khi bật)",
    pcIpPlaceholder: "VD: 192.168.1.100 (để trống để tắt)",
    pcIpInvalidBadge: "IPv4 không hợp lệ",
    apiBaseLabel: "Telegram API Proxy HTTPS (chỉ dùng khi nhà mạng bóp api.telegram.org)",
    apiBasePlaceholder: "https://api.telegram.org (mặc định)",
    apiBaseInvalidBadge: "Phải bắt đầu bằng https://",
    backBtn: "← Quay lại",
    nextStep3Btn: "Tiếp theo: Nạp & Kiểm tra →",
    step3Title: "3. Nạp Firmware & Kiểm tra kết nối",
    summaryCom: "Cổng COM",
    summaryPcMac: "PC / MAC",
    summaryPcIp: "IP LAN kiểm tra",
    summaryWifi: "WiFi 2.4GHz",
    summaryBot: "Telegram Bot",
    summaryApiBase: "API Proxy",
    disabledLabel: "(Đã tắt)",
    botUnverified: "(Chưa xác thực trước)",
    flashAndConfigBtn: "Nạp Firmware mới + Cấu hình",
    configOnlyBtn: "Chỉ cập nhật Cấu hình (2s)",
    prepFlashStage: "Đang chuẩn bị nạp Firmware...",
    connectingEspStage: "Đang kết nối ESP...",
    doneStage: "Hoàn tất!",
    errorPrefix: "Lỗi:",
    successBannerHtml: (ip: string, rssi: number, bot: string) =>
      `<b>Thành công!</b> ESP8266 đã online tại IP <code>${ip}</code> (${rssi} dBm) và đã gửi tin nhắn kèm nút bấm về <b>${bot}</b>.<br/>` +
      `<span style="opacity:0.9">Mẹo: Sau này đổi WiFi không cần tháo mạch — chỉ cần nhấn giữ nút <b>FLASH</b> trên ESP 5 giây rồi dùng điện thoại kết nối WiFi <code>ESP-WOL-Setup-XXXX</code>.</span>`,
    backEditBtn: "← Sửa cấu hình",
    wolModalTitle: "Kiểm tra & Bật Wake-on-LAN Windows",
    wolModalDesc:
      "90% trường hợp WOL không chạy là do Windows bật Fast Startup hoặc tắt Wake on Magic Packet trên card mạng.",
    fastStartupLabel: "Fast Startup",
    fastStartupOn: "Đang BẬT (cần tắt để WOL hoạt động sau khi Shutdown)",
    fastStartupOff: "Đã TẮT (Tốt)",
    fastStartupUnknown: "Không đọc được trạng thái",
    usbDriverLabel: "Driver USB-Serial",
    selectedAdapterLabel: "Card mạng đang chọn",
    adapterUnselected: "(Chưa chọn)",
    checkingSystem: "Đang kiểm tra hệ thống...",
    biosTipHtml:
      "<b>Lưu ý BIOS/UEFI:</b> Nhớ bật <i>Wake on LAN / Power On By PCI-E</i> trong BIOS và tắt <i>ErP Ready</i> để cổng LAN vẫn có điện khi tắt máy.",
    closeBtn: "Đóng",
    applyingWolBtn: "Đang xin quyền Admin...",
    applyWolBtn: "Tự động bật WOL & Tắt Fast Startup (Admin)",
    pollNeedToken: "Nhập Bot Token trước rồi mới bắt Chat ID.",
    pollWaiting: "Đang chờ bạn mở Telegram và nhấn nút Start (/start) cho bot...",
    pollFound: (chatId: string, who: string) => `Đã bắt được Chat ID: ${chatId} (${who})`,
    pollCancelled: "Đã dừng chờ Chat ID.",
    scanHwError: (err: string) => `[UI] Lỗi quét thiết bị: ${err}`,
    readConfigBtn: "Đọc cấu hình từ ESP",
    readingConfigBtn: "Đang đọc ESP...",
    readConfigOk: (hasToken: boolean) =>
      hasToken
        ? "Đã đọc cấu hình lưu trên ESP (mật khẩu WiFi và Bot Token được giữ kín — để trống nếu không muốn đổi)."
        : "Đã đọc cấu hình lưu trên ESP. Hãy nhập Bot Token mới trước khi cập nhật.",
    readConfigEmpty: "Mạch ESP này chưa có cấu hình lưu sẵn.",
    factoryResetBtn: "Factory Reset ESP",
    resetModalTitle: "Xác nhận Factory Reset mạch ESP8266",
    resetModalDesc:
      "Thao tác này sẽ xóa toàn bộ cấu hình WiFi, MAC, Bot Token, Chat ID và mật khẩu SoftAP trên bộ nhớ LittleFS của mạch, rồi khởi động lại về chế độ cài đặt ban đầu.",
    resetConfirmBtn: "Xác nhận xóa sạch cấu hình",
    resettingBtn: "Đang reset ESP...",
    resetDoneMsg: "Đã xóa sạch cấu hình trên ESP8266. Mạch đang khởi động lại vào chế độ cài đặt.",
    tokenStoredPlaceholder: "Đã lưu sẵn trên ESP — bỏ trống để giữ nguyên",
    passStoredPlaceholder: "Đã lưu sẵn trên ESP — bỏ trống để giữ nguyên",
    tokenReentryNeededBadge: "Cần nhập lại Token",
    summaryTokenKept: "(Giữ Bot Token đã lưu trên ESP)",
    summaryPassKept: "(Giữ mật khẩu WiFi đã lưu trên ESP)",
  },
  en: {
    windowTitle: "ESP8266 WOL Flasher & Setup",
    appTitle: "ESP8266 Telegram WOL Flasher",
    appSubtitle: "Flash firmware, auto-detect PC MAC, and configure Telegram Bot in 3 steps",
    steps: ["ESP & MAC", "WiFi & Telegram", "Flash & Verify"],
    step1Title: "1. Connect ESP8266 & Select Target PC",
    comPortLabel: "ESP8266 COM Port",
    espDetected: "ESP Board Detected",
    checkComPort: "Verify COM Port",
    noComPortBadge: "No COM Port Found",
    noComPortOption: "-- No COM port detected --",
    rescanBtn: "Rescan",
    noComAlertHtml:
      "No COM port found? Use a data-capable USB cable (not charge-only) or install the <b>CH340</b> / <b>CP2102</b> driver.",
    adapterLabel: "Target PC Network Adapter (MAC Address)",
    macInvalidBadge: "Invalid MAC",
    recommendedTag: "Recommended",
    manualMacLabel: "Enter MAC address manually (to flash for another PC)",
    wifiAdapterWarnHtml:
      "Warning: Selected adapter is <b>Wi-Fi</b>. Most PCs only support Wake-on-LAN over wired <b>Ethernet</b>.",
    pcNameLabel: "PC Display Name (shown on Telegram button)",
    pcNamePlaceholder: "e.g. Home PC",
    wolCheckBtn: "Check & Enable Windows WOL",
    nextStep2Btn: "Next: WiFi & Telegram →",
    step2Title: "2. Configure 2.4GHz WiFi & Telegram Bot",
    band24WarnHtml:
      "<b>Required:</b> ESP8266 only supports <b>2.4GHz</b> WiFi (5GHz is not supported).",
    ssidLabel: "WiFi Name (2.4GHz SSID)",
    ssidPlaceholder: "Enter your 2.4GHz WiFi SSID",
    wifiPassLabel: "WiFi Password",
    wifiPassPlaceholder: "Enter WiFi password",
    hidePass: "Hide",
    showPass: "Show",
    botGuideSummary: "No Bot Token yet? Create a Telegram bot in 30 seconds",
    botGuideStepsHtml:
      "<li>Open Telegram, search for <b>@BotFather</b>, and tap <b>Start</b>.</li>" +
      "<li>Send <code>/newbot</code> and choose a name (username must end in <code>bot</code>).</li>" +
      "<li>Copy the <b>Token</b> (format <code>123456789:AAH...</code>) and paste it below.</li>",
    botTokenLabel: "Telegram Bot Token",
    tokenValidBadge: (username: string) => `Valid: ${username}`,
    tokenErrorBadge: "Invalid Token",
    checkingBtn: "Checking...",
    verifyBtn: "Verify",
    chatIdLabel: "Telegram Chat ID (Locks bot access to your account)",
    chatIdPlaceholder: "Click the button on the right to auto-detect",
    cancelPollBtn: "Cancel",
    autoDetectChatIdBtn: "Auto-detect Chat ID",
    advancedSummary: "Advanced Settings (Optional: PC Online Check & Telegram Proxy)",
    pcIpLabel: "Target PC LAN IP (auto-filled to verify PC booted after wake)",
    pcIpPlaceholder: "e.g. 192.168.1.100 (leave blank to disable)",
    pcIpInvalidBadge: "Invalid IPv4",
    apiBaseLabel: "Telegram API HTTPS Proxy (only if your ISP throttles api.telegram.org)",
    apiBasePlaceholder: "https://api.telegram.org (default)",
    apiBaseInvalidBadge: "Must start with https://",
    backBtn: "← Back",
    nextStep3Btn: "Next: Flash & Verify →",
    step3Title: "3. Flash Firmware & Verify Connection",
    summaryCom: "COM Port",
    summaryPcMac: "PC / MAC",
    summaryPcIp: "PC Online Probe IP",
    summaryWifi: "2.4GHz WiFi",
    summaryBot: "Telegram Bot",
    summaryApiBase: "API Proxy",
    disabledLabel: "(Disabled)",
    botUnverified: "(Not pre-verified)",
    flashAndConfigBtn: "Flash New Firmware + Configure",
    configOnlyBtn: "Update Config Only (2s)",
    prepFlashStage: "Preparing firmware flash...",
    connectingEspStage: "Connecting to ESP...",
    doneStage: "Completed!",
    errorPrefix: "Error:",
    successBannerHtml: (ip: string, rssi: number, bot: string) =>
      `<b>Success!</b> ESP8266 is online at IP <code>${ip}</code> (${rssi} dBm) and sent a control message to <b>${bot}</b>.<br/>` +
      `<span style="opacity:0.9">Tip: To change WiFi later without unplugging, hold the <b>FLASH</b> button on the ESP for 5s and connect to <code>ESP-WOL-Setup-XXXX</code>.</span>`,
    backEditBtn: "← Edit Config",
    wolModalTitle: "Check & Enable Windows Wake-on-LAN",
    wolModalDesc:
      "90% of Wake-on-LAN failures happen because Windows Fast Startup is enabled or Wake on Magic Packet is disabled on the NIC.",
    fastStartupLabel: "Fast Startup",
    fastStartupOn: "ENABLED (must be disabled for WOL after Shutdown)",
    fastStartupOff: "DISABLED (Good)",
    fastStartupUnknown: "Unable to read status",
    usbDriverLabel: "USB-Serial Driver",
    selectedAdapterLabel: "Selected Network Adapter",
    adapterUnselected: "(None selected)",
    checkingSystem: "Checking system...",
    biosTipHtml:
      "<b>BIOS/UEFI Note:</b> Enable <i>Wake on LAN / Power On By PCI-E</i> in BIOS and disable <i>ErP Ready</i> so the LAN port stays powered when shut down.",
    closeBtn: "Close",
    applyingWolBtn: "Requesting Admin...",
    applyWolBtn: "Auto-Enable WOL & Disable Fast Startup (Admin)",
    pollNeedToken: "Enter your Bot Token before detecting Chat ID.",
    pollWaiting: "Waiting for you to open Telegram and press Start (/start) on your bot...",
    pollFound: (chatId: string, who: string) => `Detected Chat ID: ${chatId} (${who})`,
    pollCancelled: "Stopped waiting for Chat ID.",
    scanHwError: (err: string) => `[UI] Hardware scan failed: ${err}`,
    readConfigBtn: "Read Config from ESP",
    readingConfigBtn: "Reading ESP...",
    readConfigOk: (hasToken: boolean) =>
      hasToken
        ? "Loaded config from ESP (WiFi password and Bot Token are masked — leave blank to keep existing values)."
        : "Loaded config from ESP. Enter a Bot Token before updating.",
    readConfigEmpty: "This ESP board has no saved configuration yet.",
    factoryResetBtn: "Factory Reset ESP",
    resetModalTitle: "Confirm ESP8266 Factory Reset",
    resetModalDesc:
      "This erases all saved WiFi, MAC, Bot Token, Chat ID, and SoftAP password data from LittleFS and reboots the board into setup mode.",
    resetConfirmBtn: "Erase Config & Reset",
    resettingBtn: "Resetting ESP...",
    resetDoneMsg: "ESP8266 configuration erased. Board is rebooting into setup mode.",
    tokenStoredPlaceholder: "Saved on ESP — leave blank to keep",
    passStoredPlaceholder: "Saved on ESP — leave blank to keep",
    tokenReentryNeededBadge: "Token re-entry required",
    summaryTokenKept: "(Keep stored Bot Token on ESP)",
    summaryPassKept: "(Keep stored WiFi password on ESP)",
  },
};
