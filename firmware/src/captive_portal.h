// C:\Users\meth\Desktop\esp-wol-kit\firmware\src\captive_portal.h
#pragma once

#include <Arduino.h>
#include <DNSServer.h>
#include <ESP8266WebServer.h>
#include <ESP8266WiFi.h>
#include "config.h"

static const char PORTAL_HTML[] PROGMEM = R"rawliteral(<!DOCTYPE html>
<html lang="__LANG__">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ESP WOL Setup</title>
<style>
*{box-sizing:border-box;font-family:system-ui,-apple-system,sans-serif}
body{margin:0;background:#0f172a;color:#e2e8f0;padding:16px;display:flex;justify-content:center}
.card{width:100%;max-width:440px;background:#1e293b;border:1px solid #334155;border-radius:14px;padding:20px}
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-bottom:6px}
h1{font-size:19px;margin:0;color:#38bdf8}
p.sub{font-size:13px;color:#94a3b8;margin:0 0 14px}
.lang-sw{display:inline-flex;background:#0f172a;border:1px solid #334155;border-radius:8px;padding:2px;gap:2px}
.lang-sw button{width:auto;margin:0;padding:4px 9px;font-size:11.5px;border-radius:6px;background:transparent;color:#94a3b8;font-weight:700;border:0;cursor:pointer}
.lang-sw button.act{background:#0284c7;color:#fff}
label{display:block;font-size:13px;font-weight:600;margin:12px 0 4px;color:#cbd5e1}
input,select{width:100%;padding:10px 12px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-size:14px}
.warn{background:#451a03;border:1px solid #d97706;color:#fde68a;padding:8px 10px;border-radius:8px;font-size:12px;margin:10px 0}
details{margin-top:14px;border:1px solid #334155;border-radius:10px;padding:8px 12px;background:#0f172a}
summary{font-size:13px;font-weight:600;color:#38bdf8;cursor:pointer;user-select:none}
button.submit{width:100%;margin-top:18px;padding:12px;border:0;border-radius:10px;background:#0284c7;color:#fff;font-size:15px;font-weight:700;cursor:pointer}
.row{display:flex;gap:8px;align-items:center}
.btn-sm{width:auto;margin:0;padding:10px 12px;font-size:12px;background:#334155;color:#fff;border:0;border-radius:8px;white-space:nowrap;cursor:pointer}
</style>
</head>
<body>
<div class="card">
<div class="head">
<h1>ESP8266 WOL Setup</h1>
<div class="lang-sw">
<button type="button" id="btnVi" onclick="setLang('vi')">VI</button>
<button type="button" id="btnEn" onclick="setLang('en')">EN</button>
</div>
</div>
<p class="sub" id="tSub"></p>
<div class="warn" id="tWarn"></div>
<form method="POST" action="/save">
<input type="hidden" id="langInput" name="lang" value="__LANG__">
<input type="hidden" name="csrf" value="__CSRF__">
<label id="tSsid"></label>
<div class="row">
<input id="ssid" name="ssid" required maxlength="64" value="__SSID__">
<button type="button" class="btn-sm" id="tScan" onclick="scanWifi()"></button>
</div>
<select id="wifiList" style="display:none;margin-top:6px" onchange="if(this.value)document.getElementById('ssid').value=this.value"></select>
<label id="tPass"></label>
<input id="passInput" name="pass" type="password" maxlength="64" placeholder="">
<label id="tMac"></label>
<input name="mac" required maxlength="17" value="__MAC__" placeholder="AA:BB:CC:DD:EE:FF">
<label id="tPc"></label>
<input name="pc_name" maxlength="32" value="__PC_NAME__" placeholder="My PC">
<label id="tToken"></label>
<input id="tokenInput" name="bot_token" maxlength="95" placeholder="">
<label id="tChat"></label>
<input name="chat_id" required maxlength="23" value="__CHAT_ID__" placeholder="123456789">
<details>
<summary id="tAdv"></summary>
<label id="tPcIp"></label>
<input name="pc_ip" maxlength="15" value="__PC_IP__" placeholder="192.168.1.100">
<label id="tApiBase"></label>
<input name="api_base" maxlength="95" value="__API_BASE__" placeholder="https://api.telegram.org">
</details>
<button type="submit" class="submit" id="tSave"></button>
</form>
</div>
<script>
const HAS_PASS=__HAS_PASS__;
const HAS_TOKEN=__HAS_TOKEN__;
const TXT={
  vi:{
    sub:'Cấu hình WiFi 2.4GHz và Telegram Bot',
    warn:'ESP8266 chỉ hỗ trợ WiFi 2.4GHz (không hỗ trợ 5GHz). Để trống mật khẩu/token nếu muốn giữ nguyên giá trị cũ.',
    ssid:'Tên WiFi (SSID 2.4GHz)',
    scan:'Quét',
    scanning:'Đang quét WiFi 2.4GHz...',
    pick:'-- Chọn WiFi --',
    scanErr:'Lỗi quét WiFi',
    pass:'Mật khẩu WiFi',
    passKeep:'(Đã lưu - để trống nếu giữ nguyên)',
    passNew:'Nhập mật khẩu WiFi',
    mac:'Địa chỉ MAC của PC (AA:BB:CC:DD:EE:FF)',
    pc:'Tên PC (hiển thị trên Telegram)',
    token:'Telegram Bot Token (@BotFather)',
    tokenKeep:'(Đã lưu - để trống nếu giữ nguyên)',
    chat:'Telegram Chat ID',
    adv:'Cài đặt nâng cao (Tùy chọn)',
    pcIp:'IP LAN của PC (để kiểm tra máy đã lên thật)',
    apiBase:'Telegram API Proxy (mặc định https://api.telegram.org)',
    save:'Lưu & Khởi động lại'
  },
  en:{
    sub:'Configure 2.4GHz WiFi & Telegram Bot',
    warn:'ESP8266 only supports 2.4GHz WiFi (5GHz is not supported). Leave password/token blank to keep existing values.',
    ssid:'WiFi Name (2.4GHz SSID)',
    scan:'Scan',
    scanning:'Scanning 2.4GHz WiFi...',
    pick:'-- Select WiFi --',
    scanErr:'WiFi scan failed',
    pass:'WiFi Password',
    passKeep:'(Saved - leave blank to keep)',
    passNew:'Enter WiFi password',
    mac:'Target PC MAC Address (AA:BB:CC:DD:EE:FF)',
    pc:'PC Name (shown on Telegram)',
    token:'Telegram Bot Token (@BotFather)',
    tokenKeep:'(Saved - leave blank to keep)',
    chat:'Telegram Chat ID',
    adv:'Advanced Settings (Optional)',
    pcIp:'Target PC LAN IP (verify PC online after wake)',
    apiBase:'Telegram API Base URL (default https://api.telegram.org)',
    save:'Save & Reboot'
  }
};
let curLang='__LANG__'==='en'?'en':'vi';
function setLang(l){
  curLang=l==='en'?'en':'vi';
  const d=TXT[curLang];
  document.documentElement.lang=curLang;
  document.getElementById('langInput').value=curLang;
  document.getElementById('btnVi').className=curLang==='vi'?'act':'';
  document.getElementById('btnEn').className=curLang==='en'?'act':'';
  document.getElementById('tSub').textContent=d.sub;
  document.getElementById('tWarn').textContent=d.warn;
  document.getElementById('tSsid').textContent=d.ssid;
  document.getElementById('tScan').textContent=d.scan;
  document.getElementById('tPass').textContent=d.pass;
  document.getElementById('passInput').placeholder=HAS_PASS?d.passKeep:d.passNew;
  document.getElementById('tMac').textContent=d.mac;
  document.getElementById('tPc').textContent=d.pc;
  document.getElementById('tToken').textContent=d.token;
  document.getElementById('tokenInput').placeholder=HAS_TOKEN?d.tokenKeep:'123456789:AAH...';
  document.getElementById('tChat').textContent=d.chat;
  document.getElementById('tAdv').textContent=d.adv;
  document.getElementById('tPcIp').textContent=d.pcIp;
  document.getElementById('tApiBase').textContent=d.apiBase;
  document.getElementById('tSave').textContent=d.save;
}
async function scanWifi(){
  const d=TXT[curLang];
  const sel=document.getElementById('wifiList');
  sel.style.display='block';
  sel.innerHTML='<option>'+d.scanning+'</option>';
  try{
    const r=await fetch('/scan');
    if(!r.ok) throw new Error('HTTP '+r.status);
    const nets=await r.json();
    sel.innerHTML='<option value="">'+d.pick+'</option>';
    nets.forEach(n=>{
      const o=document.createElement('option');
      o.value=n.ssid;
      o.textContent=n.ssid+' ('+n.rssi+' dBm)';
      sel.appendChild(o);
    });
  }catch(e){sel.innerHTML='<option>'+d.scanErr+'</option>';}
}
setLang(curLang);
</script>
</body>
</html>)rawliteral";

class CaptivePortal {
public:
    CaptivePortal() : _server(80) {}

    void begin(const AppConfig& existingCfg, bool hasStoredConfig) {
        _cfg = existingCfg;
        _hasStoredConfig = hasStoredConfig;
        _startedAtMs = millis();
        _lastActivityMs = _startedAtMs;
        _rebootAtMs = 0;
        _lastScanMs = 0;
        _hasScanned = false;

        char csrfBuf[17];
        snprintf(csrfBuf, sizeof(csrfBuf), "%08lX%08lX",
                 static_cast<unsigned long>(ESP.random()),
                 static_cast<unsigned long>(ESP.random()));
        _csrfToken = csrfBuf;

        WiFi.mode(WIFI_AP_STA);
        WiFi.disconnect();
        delay(100);

        char apName[32];
        snprintf(apName, sizeof(apName), "ESP-WOL-Setup-%04X", static_cast<unsigned int>(ESP.getChipId() & 0xFFFF));
        _apName = apName;

        char apPass[16];
        ConfigStore::getApPassword(apPass);
        _apPass = apPass;

        IPAddress apIp(192, 168, 4, 1);
        IPAddress netmask(255, 255, 255, 0);
        WiFi.softAPConfig(apIp, apIp, netmask);
        WiFi.softAP(apName, apPass);

        _dns.setErrorReplyCode(DNSReplyCode::NoError);
        _dns.start(53, "*", apIp);

        _server.on("/", HTTP_GET, [this]() { handleRoot(); });
        _server.on("/scan", HTTP_GET, [this]() { handleScan(); });
        _server.on("/save", HTTP_POST, [this]() { handleSave(); });
        _server.onNotFound([this]() {
            _server.sendHeader("Location", "http://192.168.4.1/", true);
            _server.send(302, "text/plain", "");
        });
        _server.collectHeaders("Origin");
        _server.begin();
    }

    void loop() {
        _dns.processNextRequest();
        _server.handleClient();

        unsigned long now = millis();
        if (_rebootAtMs > 0 && static_cast<long>(now - _rebootAtMs) >= 0) {
            delay(100);
            ESP.restart();
        }

        // Self-heal if valid config already exists and nobody connected for 5 minutes (e.g. router power outage)
        if (_hasStoredConfig && _rebootAtMs == 0 && WiFi.softAPgetStationNum() == 0 && (now - _startedAtMs > 300000UL)) {
            ESP.restart();
        }

        // Hard inactivity cap (15 minutes) so an auto-joining phone never traps a configured device in AP mode forever
        if (_hasStoredConfig && _rebootAtMs == 0 && (now - _lastActivityMs > 900000UL)) {
            ESP.restart();
        }
    }

    const String& apName() const { return _apName; }
    const String& apPass() const { return _apPass; }

private:
    DNSServer _dns;
    ESP8266WebServer _server;
    AppConfig _cfg;
    bool _hasStoredConfig = false;
    unsigned long _startedAtMs = 0;
    unsigned long _lastActivityMs = 0;
    unsigned long _rebootAtMs = 0;
    unsigned long _lastScanMs = 0;
    bool _hasScanned = false;
    String _apName;
    String _apPass;
    String _csrfToken;

    static String htmlEscape(const char* src) {
        String out;
        for (size_t i = 0; src[i] != '\0'; ++i) {
            char c = src[i];
            if (c == '&') out += F("&amp;");
            else if (c == '<') out += F("&lt;");
            else if (c == '>') out += F("&gt;");
            else if (c == '"') out += F("&quot;");
            else if (c == '\'') out += F("&#39;");
            else out += c;
        }
        return out;
    }

    String renderPortalPage() const {
        const char* langVal = _cfg.isEnglish() ? "en" : "vi";
        String ssidEsc = htmlEscape(_cfg.ssid);
        String macEsc = htmlEscape(_cfg.mac);
        String pcNameEsc = htmlEscape(_cfg.pc_name);
        String chatIdEsc = htmlEscape(_cfg.chat_id);
        String pcIpEsc = htmlEscape(_cfg.pc_ip);
        String apiBaseEsc = htmlEscape(strlen(_cfg.api_base) >= 12 ? _cfg.api_base : AppConfig::DEFAULT_API_BASE);
        const char* hasPassVal = strlen(_cfg.pass) > 0 ? "true" : "false";
        const char* hasTokenVal = strlen(_cfg.bot_token) > 0 ? "true" : "false";

        String src = FPSTR(PORTAL_HTML);
        String out;
        out.reserve(src.length() + 256);

        int pos = 0;
        const int total = src.length();
        while (pos < total) {
            int start = src.indexOf("__", pos);
            if (start < 0) {
                out += src.substring(pos);
                break;
            }
            int end = src.indexOf("__", start + 2);
            if (end < 0) {
                out += src.substring(pos);
                break;
            }

            out += src.substring(pos, start);
            String token = src.substring(start, end + 2);
            if (token == F("__LANG__")) {
                out += langVal;
            } else if (token == F("__SSID__")) {
                out += ssidEsc;
            } else if (token == F("__MAC__")) {
                out += macEsc;
            } else if (token == F("__PC_NAME__")) {
                out += pcNameEsc;
            } else if (token == F("__CHAT_ID__")) {
                out += chatIdEsc;
            } else if (token == F("__PC_IP__")) {
                out += pcIpEsc;
            } else if (token == F("__API_BASE__")) {
                out += apiBaseEsc;
            } else if (token == F("__HAS_PASS__")) {
                out += hasPassVal;
            } else if (token == F("__HAS_TOKEN__")) {
                out += hasTokenVal;
            } else if (token == F("__CSRF__")) {
                out += _csrfToken;
            } else {
                out += token;
            }
            pos = end + 2;
        }
        return out;
    }

    bool isAllowedHostOrigin() {
        String host = _server.hostHeader();
        if (host.length() == 0 || (host != F("192.168.4.1") && host != F("192.168.4.1:80"))) {
            return false;
        }
        String origin = _server.header("Origin");
        if (origin.length() > 0 && origin != F("http://192.168.4.1") && origin != F("http://192.168.4.1:80")) {
            return false;
        }
        return true;
    }

    void handleRoot() {
        _lastActivityMs = millis();
        String page = renderPortalPage();
        _server.sendHeader("Cache-Control", "no-store", true);
        _server.sendHeader("X-Frame-Options", "DENY", true);
        _server.sendHeader("Content-Security-Policy", "default-src 'self' 'unsafe-inline'", true);
        _server.send(200, "text/html; charset=utf-8", page);
    }

    void handleScan() {
        _lastActivityMs = millis();
        if (!isAllowedHostOrigin()) {
            _server.send(403, "text/plain; charset=utf-8", "Forbidden");
            return;
        }
        unsigned long now = millis();
        if (_hasScanned && (now - _lastScanMs < 5000UL)) {
            _server.send(429, "application/json", "{\"error\":\"rate_limited\"}");
            return;
        }
        _hasScanned = true;
        _lastScanMs = now;
        int n = WiFi.scanNetworks();
        JsonDocument doc;
        JsonArray arr = doc.to<JsonArray>();
        for (int i = 0; i < n && i < 20; ++i) {
            String s = WiFi.SSID(i);
            if (s.length() == 0) continue;
            JsonObject obj = arr.add<JsonObject>();
            obj["ssid"] = s;
            obj["rssi"] = WiFi.RSSI(i);
        }
        WiFi.scanDelete();
        String json;
        serializeJson(doc, json);
        _server.send(200, "application/json", json);
    }

    void handleSave() {
        _lastActivityMs = millis();

        if (!isAllowedHostOrigin()) {
            _server.send(403, "text/plain; charset=utf-8", "Forbidden");
            return;
        }
        if (_csrfToken.length() == 0 || _server.arg("csrf") != _csrfToken) {
            _server.send(403, "text/plain; charset=utf-8", "Forbidden");
            return;
        }

        AppConfig next = _cfg;
        String ssid = _server.arg("ssid");
        String pass = _server.arg("pass");
        String mac = _server.arg("mac");
        String pcName = _server.arg("pc_name");
        String token = _server.arg("bot_token");
        String chatId = _server.arg("chat_id");
        String lang = _server.arg("lang");
        String pcIp = _server.arg("pc_ip");
        String apiBase = _server.arg("api_base");

        ssid.trim();
        mac.trim();
        pcName.trim();
        token.trim();
        chatId.trim();
        lang.trim();
        pcIp.trim();
        apiBase.trim();

        if (lang.length() > 0) {
            AppConfig::normalizeLang(lang.c_str(), next.lang);
        }
        bool en = next.isEnglish();

        if (ssid.length() == 0 || chatId.length() == 0) {
            _server.send(400, "text/plain; charset=utf-8", en ? "Missing SSID or Chat ID" : "Thiếu SSID hoặc Chat ID");
            return;
        }

        if (!AppConfig::isValidChatId(chatId.c_str())) {
            _server.send(400, "text/plain; charset=utf-8", en ? "Invalid Chat ID (numeric only)" : "Chat ID không hợp lệ (chỉ gồm chữ số)");
            return;
        }

        if (token.length() > 0 && !AppConfig::isValidBotToken(token.c_str())) {
            _server.send(400, "text/plain; charset=utf-8", en ? "Invalid Bot Token format" : "Định dạng Bot Token không hợp lệ");
            return;
        }

        uint8_t macBytes[6];
        char normMac[18];
        if (!ConfigStore::parseMac(mac.c_str(), macBytes, normMac, sizeof(normMac))) {
            _server.send(400, "text/plain; charset=utf-8", en ? "Invalid MAC address (e.g. AA:BB:CC:DD:EE:FF)" : "MAC không hợp lệ (ví dụ AA:BB:CC:DD:EE:FF)");
            return;
        }

        if (pcIp.length() > 0) {
            if (!AppConfig::isValidIpv4(pcIp.c_str())) {
                _server.send(400, "text/plain; charset=utf-8", en ? "Invalid PC LAN IPv4 address" : "Địa chỉ IP LAN của PC không hợp lệ");
                return;
            }
            strlcpy(next.pc_ip, pcIp.c_str(), sizeof(next.pc_ip));
        } else {
            next.pc_ip[0] = '\0';
        }

        if (apiBase.length() > 0) {
            if (!AppConfig::isValidApiBase(apiBase.c_str())) {
                _server.send(
                    400,
                    "text/plain; charset=utf-8",
                    en
                        ? "Invalid API Base URL (must use https:// with no invalid characters)"
                        : "API Base URL không hợp lệ (bắt buộc dùng https:// và không chứa ký tự đặc biệt)"
                );
                return;
            }
            AppConfig::normalizeApiBase(apiBase.c_str(), next.api_base);
        } else {
            strlcpy(next.api_base, AppConfig::DEFAULT_API_BASE, sizeof(next.api_base));
        }

        if (_hasStoredConfig && token.length() == 0 &&
            (strcmp(chatId.c_str(), _cfg.chat_id) != 0 || strcmp(next.api_base, _cfg.api_base) != 0)) {
            _server.send(
                400,
                "text/plain; charset=utf-8",
                en
                    ? "Must re-enter Bot Token when changing Chat ID or API Base URL"
                    : "Phải nhập lại Bot Token khi đổi Chat ID hoặc API Proxy"
            );
            return;
        }

        strlcpy(next.ssid, ssid.c_str(), sizeof(next.ssid));
        if (pass.length() > 0) {
            strlcpy(next.pass, pass.c_str(), sizeof(next.pass));
        }
        strlcpy(next.mac, normMac, sizeof(next.mac));
        strlcpy(next.pc_name, pcName.length() > 0 ? pcName.c_str() : "My PC", sizeof(next.pc_name));
        if (token.length() > 0) {
            strlcpy(next.bot_token, token.c_str(), sizeof(next.bot_token));
        }
        strlcpy(next.chat_id, chatId.c_str(), sizeof(next.chat_id));

        if (!next.isValid()) {
            _server.send(400, "text/plain; charset=utf-8", en ? "Missing Bot Token" : "Thiếu Bot Token");
            return;
        }

        if (!ConfigStore::save(next)) {
            _server.send(500, "text/plain; charset=utf-8", en ? "Failed to write LittleFS" : "Lỗi ghi LittleFS");
            return;
        }

        String okHtml = en
            ? F("<html><head><meta charset='utf-8'></head><body style='background:#0f172a;color:#4ade80;font-family:sans-serif;padding:24px;text-align:center'>"
                "<h2>Configuration saved!</h2><p>ESP8266 is rebooting to connect to WiFi and Telegram...</p></body></html>")
            : F("<html><head><meta charset='utf-8'></head><body style='background:#0f172a;color:#4ade80;font-family:sans-serif;padding:24px;text-align:center'>"
                "<h2>Đã lưu cấu hình!</h2><p>ESP8266 đang khởi động lại để kết nối WiFi và Telegram...</p></body></html>");
        _server.send(200, "text/html; charset=utf-8", okHtml);
        _rebootAtMs = millis() + 1500;
    }
};
