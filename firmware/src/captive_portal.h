// C:\Users\meth\Desktop\esp-wol-kit\firmware\src\captive_portal.h
#pragma once

#include <Arduino.h>
#include <DNSServer.h>
#include <ESP8266WebServer.h>
#include <ESP8266WiFi.h>
#include "config.h"

static const char PORTAL_HTML[] PROGMEM = R"rawliteral(<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ESP WOL Setup</title>
<style>
*{box-sizing:border-box;font-family:system-ui,-apple-system,sans-serif}
body{margin:0;background:#0f172a;color:#e2e8f0;padding:16px;display:flex;justify-content:center}
.card{width:100%;max-width:440px;background:#1e293b;border:1px solid #334155;border-radius:14px;padding:20px}
h1{font-size:19px;margin:0 0 6px;color:#38bdf8}
p.sub{font-size:13px;color:#94a3b8;margin:0 0 16px}
label{display:block;font-size:13px;font-weight:600;margin:12px 0 4px;color:#cbd5e1}
input,select{width:100%;padding:10px 12px;border-radius:8px;border:1px solid #475569;background:#0f172a;color:#f8fafc;font-size:14px}
.warn{background:#451a03;border:1px solid #d97706;color:#fde68a;padding:8px 10px;border-radius:8px;font-size:12px;margin:10px 0}
button{width:100%;margin-top:18px;padding:12px;border:0;border-radius:10px;background:#0284c7;color:#fff;font-size:15px;font-weight:700;cursor:pointer}
.row{display:flex;gap:8px;align-items:center}
.btn-sm{width:auto;margin:0;padding:10px 12px;font-size:12px;background:#334155;white-space:nowrap}
</style>
</head>
<body>
<div class="card">
<h1>ESP8266 WOL Setup</h1>
<p class="sub">Cau hinh WiFi 2.4GHz va Telegram Bot</p>
<div class="warn">ESP8266 chi ho tro WiFi 2.4GHz (khong ho tro 5GHz). De trong mat khau/token neu muon giu nguyen gia tri cu.</div>
<form method="POST" action="/save">
<label>Ten WiFi (SSID 2.4GHz)</label>
<div class="row">
<input id="ssid" name="ssid" required maxlength="64" value="%SSID%">
<button type="button" class="btn-sm" onclick="scanWifi()">Quet</button>
</div>
<select id="wifiList" style="display:none;margin-top:6px" onchange="if(this.value)document.getElementById('ssid').value=this.value"></select>
<label>Mat khau WiFi</label>
<input name="pass" type="password" maxlength="64" placeholder="%PASS_HINT%">
<label>Dia chi MAC cua PC (AA:BB:CC:DD:EE:FF)</label>
<input name="mac" required maxlength="17" value="%MAC%" placeholder="AA:BB:CC:DD:EE:FF">
<label>Ten PC (hien thi tren Telegram)</label>
<input name="pc_name" maxlength="32" value="%PC_NAME%" placeholder="My PC">
<label>Telegram Bot Token (@BotFather)</label>
<input name="bot_token" maxlength="95" placeholder="%TOKEN_HINT%">
<label>Telegram Chat ID</label>
<input name="chat_id" required maxlength="23" value="%CHAT_ID%" placeholder="123456789">
<button type="submit">Luu & Khoi dong lai</button>
</form>
</div>
<script>
async function scanWifi(){
  const sel=document.getElementById('wifiList');
  sel.style.display='block';
  sel.innerHTML='<option>Dang quet WiFi 2.4GHz...</option>';
  try{
    const r=await fetch('/scan');
    const nets=await r.json();
    sel.innerHTML='<option value="">-- Chon WiFi --</option>';
    nets.forEach(n=>{
      const o=document.createElement('option');
      o.value=n.ssid;
      o.textContent=n.ssid+' ('+n.rssi+' dBm)';
      sel.appendChild(o);
    });
  }catch(e){sel.innerHTML='<option>Loi quet WiFi</option>';}
}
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
        _rebootAtMs = 0;

        WiFi.mode(WIFI_AP_STA);
        WiFi.disconnect();
        delay(100);

        char apName[32];
        snprintf(apName, sizeof(apName), "ESP-WOL-Setup-%04X", static_cast<unsigned int>(ESP.getChipId() & 0xFFFF));
        _apName = apName;

        IPAddress apIp(192, 168, 4, 1);
        IPAddress netmask(255, 255, 255, 0);
        WiFi.softAPConfig(apIp, apIp, netmask);
        WiFi.softAP(apName);

        _dns.setErrorReplyCode(DNSReplyCode::NoError);
        _dns.start(53, "*", apIp);

        _server.on("/", HTTP_GET, [this]() { handleRoot(); });
        _server.on("/scan", HTTP_GET, [this]() { handleScan(); });
        _server.on("/save", HTTP_POST, [this]() { handleSave(); });
        _server.onNotFound([this]() {
            _server.sendHeader("Location", "http://192.168.4.1/", true);
            _server.send(302, "text/plain", "");
        });
        _server.begin();
    }

    void loop() {
        _dns.processNextRequest();
        _server.handleClient();

        if (_rebootAtMs > 0 && millis() >= _rebootAtMs) {
            delay(100);
            ESP.restart();
        }

        // Self-heal if valid config already exists and nobody connected for 5 minutes (e.g. router power outage)
        if (_hasStoredConfig && _rebootAtMs == 0 && WiFi.softAPgetStationNum() == 0 && (millis() - _startedAtMs > 300000UL)) {
            ESP.restart();
        }
    }

    const String& apName() const { return _apName; }

private:
    DNSServer _dns;
    ESP8266WebServer _server;
    AppConfig _cfg;
    bool _hasStoredConfig = false;
    unsigned long _startedAtMs = 0;
    unsigned long _rebootAtMs = 0;
    String _apName;

    static String htmlEscape(const char* src) {
        String out;
        for (size_t i = 0; src[i] != '\0'; ++i) {
            char c = src[i];
            if (c == '&') out += F("&amp;");
            else if (c == '<') out += F("&lt;");
            else if (c == '>') out += F("&gt;");
            else if (c == '"') out += F("&quot;");
            else out += c;
        }
        return out;
    }

    void handleRoot() {
        String page = FPSTR(PORTAL_HTML);
        page.replace("%SSID%", htmlEscape(_cfg.ssid));
        page.replace("%MAC%", htmlEscape(_cfg.mac));
        page.replace("%PC_NAME%", htmlEscape(_cfg.pc_name));
        page.replace("%CHAT_ID%", htmlEscape(_cfg.chat_id));
        page.replace("%PASS_HINT%", strlen(_cfg.pass) > 0 ? "(Da luu - de trong neu giu nguyen)" : "Nhap mat khau WiFi");
        page.replace("%TOKEN_HINT%", strlen(_cfg.bot_token) > 0 ? "(Da luu - de trong neu giu nguyen)" : "123456789:AAH...");
        _server.send(200, "text/html", page);
    }

    void handleScan() {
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
        AppConfig next = _cfg;
        String ssid = _server.arg("ssid");
        String pass = _server.arg("pass");
        String mac = _server.arg("mac");
        String pcName = _server.arg("pc_name");
        String token = _server.arg("bot_token");
        String chatId = _server.arg("chat_id");

        ssid.trim();
        mac.trim();
        pcName.trim();
        token.trim();
        chatId.trim();

        if (ssid.length() == 0 || chatId.length() == 0) {
            _server.send(400, "text/plain", "Thieu SSID hoac Chat ID");
            return;
        }

        uint8_t macBytes[6];
        char normMac[18];
        if (!ConfigStore::parseMac(mac.c_str(), macBytes, normMac, sizeof(normMac))) {
            _server.send(400, "text/plain", "MAC khong hop le (vi du AA:BB:CC:DD:EE:FF)");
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
            _server.send(400, "text/plain", "Thieu Bot Token");
            return;
        }

        if (!ConfigStore::save(next)) {
            _server.send(500, "text/plain", "Loi ghi LittleFS");
            return;
        }

        _server.send(200, "text/html",
                     "<html><body style='background:#0f172a;color:#4ade80;font-family:sans-serif;padding:24px;text-align:center'>"
                     "<h2>Da luu cau hinh!</h2><p>ESP8266 dang khoi dong lai de ket noi WiFi va Telegram...</p></body></html>");
        _rebootAtMs = millis() + 1500;
    }
};
