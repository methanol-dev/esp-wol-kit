// C:\Users\meth\Desktop\esp-wol-kit\firmware\src\telegram_bot.h
#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <ESP8266HTTPClient.h>
#include <ESP8266WiFi.h>
#include <WiFiClientSecureBearSSL.h>
#include <time.h>
#include "config.h"
#include "root_cas.h"
#include "wol.h"

class TelegramBotClient {
public:
    using WakeCallback = bool (*)(const AppConfig& cfg);

    void begin() {
        _lastUpdateId = 0;
        _offsetInitialized = false;
        _lastPollMs = 0;
        _consecutiveFailures = 0;
        _pendingWakeCheckAt = 0;

        _client.stop();
        _client.setSession(&_tlsSession);
        _client.setSSLVersion(BR_TLS12, BR_TLS12);
        _client.setBufferSizes(4096, 1024);
        if (!_anchorsLoaded) {
            _anchorsLoaded = _trustAnchors.append(ROOT_CAS_PEM);
        }
        if (_anchorsLoaded) {
            _client.setTrustAnchors(&_trustAnchors);
        }
        _client.setTimeout(6000);
    }

    bool verifyAndSendWelcome(const AppConfig& cfg, String& outBotUsername, String& outErrCode, String& outErrMsg) {
        outBotUsername = "";
        outErrCode = "";
        outErrMsg = "";
        bool en = cfg.isEnglish();

        if (!_anchorsLoaded) {
            outErrCode = "TG_TOKEN_INVALID";
            outErrMsg = en
                ? F("TLS trust anchors failed to load")
                : F("Không nạp được chứng chỉ gốc TLS");
            return false;
        }

        if (!ensureNtpTime(6000)) {
            outErrCode = "NTP_SYNC_FAILED";
            outErrMsg = en
                ? F("Failed to sync NTP clock required for TLS verification")
                : F("Không đồng bộ được thời gian NTP để xác thực TLS");
            return false;
        }

        if (!getMe(cfg, outBotUsername)) {
            outErrCode = "TG_TOKEN_INVALID";
            outErrMsg = en
                ? F("Invalid Bot Token or unable to reach Telegram API")
                : F("Bot Token không hợp lệ hoặc không kết nối được Telegram API");
            return false;
        }

        String text;
        text.reserve(300);
        text += en ? F("ESP WOL is ready!\nPC: ") : F("ESP WOL đã sẵn sàng!\nPC: ");
        text += cfg.pc_name;
        text += F("\nMAC: ");
        text += cfg.mac;
        if (strlen(cfg.pc_ip) > 0) {
            text += F("\nPC IP: ");
            text += cfg.pc_ip;
        }
        text += en ? F("\nESP IP: ") : F("\nIP ESP: ");
        text += WiFi.localIP().toString();
        text += F("\nWiFi: ");
        text += String(WiFi.RSSI());
        text += en
            ? F(" dBm\n\nTap a button below to wake your PC:")
            : F(" dBm\n\nBấm nút bên dưới để bật máy:");

        if (!sendControlMessage(cfg, text)) {
            outErrCode = "TG_SEND_FAILED";
            outErrMsg = en
                ? F("Failed to send message to Chat ID (make sure you pressed /start on the bot)")
                : F("Gửi tin nhắn tới Chat ID thất bại (hãy đảm bảo bạn đã bấm /start cho bot)");
            return false;
        }

        initOffset(cfg);
        return true;
    }

    void loop(const AppConfig& cfg, WakeCallback onWake) {
        if (WiFi.status() != WL_CONNECTED || !cfg.isValid() || !_anchorsLoaded) {
            return;
        }

        if (_pendingWakeCheckAt > 0 && static_cast<long>(millis() - _pendingWakeCheckAt) >= 0) {
            _pendingWakeCheckAt = 0;
            bool online = WolSender::checkPcOnline(cfg.pc_ip);
            bool en = cfg.isEnglish();
            String report;
            report.reserve(200);
            if (online) {
                report += en ? F("✅ PC is online on LAN: ") : F("✅ PC đã lên nguồn trong mạng LAN: ");
                report += cfg.pc_name;
                report += F(" (");
                report += cfg.pc_ip;
                report += F(")");
            } else {
                report += en
                    ? F("⏳ Magic Packet sent, but no LAN TCP response from ")
                    : F("⏳ Đã gửi Magic Packet nhưng chưa thấy phản hồi LAN từ ");
                report += cfg.pc_ip;
                report += en
                    ? F(" yet (check if still booting, Windows Firewall, or BIOS WOL).")
                    : F(" (có thể máy đang khởi động, Firewall chặn, hoặc chưa bật WOL trong BIOS).");
            }
            sendControlMessage(cfg, report);
        }

        unsigned long now = millis();
        if (now - _lastPollMs < 400) {
            return;
        }
        _lastPollMs = now;

        if (!isTimeSynced()) {
            kickNtpIfNeeded();
            return;
        }

        if (!_offsetInitialized) {
            initOffset(cfg);
            return;
        }

        pollOnce(cfg, onWake);
    }

    bool needsRecoveryRestart() const {
        return (_consecutiveFailures >= 20) || (ESP.getMaxFreeBlockSize() < 10240);
    }

private:
    static constexpr time_t MIN_VALID_EPOCH = 1756382400L;

    BearSSL::WiFiClientSecure _client;
    BearSSL::Session _tlsSession;
    BearSSL::X509List _trustAnchors;
    bool _anchorsLoaded = false;
    bool _ntpConfigured = false;
    unsigned long _lastNtpKickMs = 0;
    long long _lastUpdateId = 0;
    bool _offsetInitialized = false;
    unsigned long _lastPollMs = 0;
    uint8_t _consecutiveFailures = 0;
    unsigned long _pendingWakeCheckAt = 0;

    bool isTimeSynced() const {
        return time(nullptr) >= MIN_VALID_EPOCH;
    }

    void kickNtpIfNeeded(bool force = false) {
        if (isTimeSynced()) {
            return;
        }
        unsigned long now = millis();
        if (force || !_ntpConfigured || (now - _lastNtpKickMs >= 15000UL)) {
            configTime(0, 0, "pool.ntp.org", "time.cloudflare.com", "time.nist.gov");
            _ntpConfigured = true;
            _lastNtpKickMs = now;
        }
    }

    bool ensureNtpTime(unsigned long maxWaitMs = 6000) {
        if (isTimeSynced()) {
            return true;
        }
        kickNtpIfNeeded(true);
        unsigned long start = millis();
        while (!isTimeSynced() && (millis() - start < maxWaitMs)) {
            delay(150);
            yield();
        }
        return isTimeSynced();
    }

    static bool matchCommand(const char* text, const char* cmd) {
        size_t len = strlen(cmd);
        if (strncmp(text, cmd, len) != 0) return false;
        char c = text[len];
        return c == '\0' || c == ' ' || c == '@';
    }

    static String buildApiUrl(const AppConfig& cfg, const char* path) {
        String url;
        url.reserve(160);
        url += (strlen(cfg.api_base) >= 12) ? cfg.api_base : AppConfig::DEFAULT_API_BASE;
        url += F("/bot");
        url += cfg.bot_token;
        url += path;
        return url;
    }

    void resetClientOnError() {
        _client.stop();
        if (_consecutiveFailures < 255) {
            ++_consecutiveFailures;
        }
    }

    void markSuccess() {
        _consecutiveFailures = 0;
    }

    bool getMe(const AppConfig& cfg, String& outUsername) {
        if (!_anchorsLoaded) return false;
        HTTPClient http;
        http.useHTTP10(true);
        http.setReuse(false);
        String url = buildApiUrl(cfg, "/getMe");

        if (!http.begin(_client, url)) {
            resetClientOnError();
            return false;
        }
        http.setTimeout(6000);
        int code = http.GET();
        if (code != HTTP_CODE_OK) {
            http.end();
            resetClientOnError();
            return false;
        }

        JsonDocument filter;
        filter["ok"] = true;
        filter["result"]["username"] = true;

        JsonDocument doc;
        DeserializationError err = deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter));
        http.end();

        if (err || !(doc["ok"] | false)) {
            resetClientOnError();
            return false;
        }

        const char* username = doc["result"]["username"] | "";
        if (strlen(username) == 0) {
            resetClientOnError();
            return false;
        }
        outUsername = String("@") + username;
        markSuccess();
        return true;
    }

    bool sendControlMessage(const AppConfig& cfg, const String& text) {
        if (!_anchorsLoaded) return false;
        HTTPClient http;
        http.useHTTP10(true);
        http.setReuse(false);
        bool en = cfg.isEnglish();

        String url = buildApiUrl(cfg, "/sendMessage");

        JsonDocument payload;
        payload["chat_id"] = cfg.chat_id;
        payload["text"] = text;

        JsonObject markup = payload["reply_markup"].to<JsonObject>();
        JsonArray keyboard = markup["inline_keyboard"].to<JsonArray>();
        JsonArray row = keyboard.add<JsonArray>();

        JsonObject btnWake = row.add<JsonObject>();
        btnWake["text"] = (en ? String("⚡ Wake ") : String("⚡ Bật ")) + cfg.pc_name;
        btnWake["callback_data"] = "wake";

        JsonObject btnStatus = row.add<JsonObject>();
        btnStatus["text"] = en ? "📡 ESP Status" : "📡 Trạng thái ESP";
        btnStatus["callback_data"] = "status";

        JsonArray row2 = keyboard.add<JsonArray>();
        JsonObject btnPing = row2.add<JsonObject>();
        btnPing["text"] = en ? "🔍 Check PC Online" : "🔍 Kiểm tra PC";
        btnPing["callback_data"] = "ping";

        String body;
        serializeJson(payload, body);

        if (!http.begin(_client, url)) {
            resetClientOnError();
            return false;
        }
        http.setTimeout(6000);
        http.addHeader("Content-Type", "application/json");
        int code = http.POST(body);
        bool ok = false;
        if (code == HTTP_CODE_OK) {
            JsonDocument filter;
            filter["ok"] = true;
            JsonDocument resp;
            if (!deserializeJson(resp, http.getStream(), DeserializationOption::Filter(filter))) {
                ok = resp["ok"] | false;
            }
        }
        http.end();
        if (ok) {
            markSuccess();
        } else {
            resetClientOnError();
        }
        return ok;
    }

    void answerCallback(const AppConfig& cfg, const char* callbackId, const char* text) {
        if (!_anchorsLoaded || !callbackId || strlen(callbackId) == 0) return;
        HTTPClient http;
        http.useHTTP10(true);
        http.setReuse(false);

        String url = buildApiUrl(cfg, "/answerCallbackQuery");

        JsonDocument payload;
        payload["callback_query_id"] = callbackId;
        if (text && strlen(text) > 0) {
            payload["text"] = text;
        }

        String body;
        serializeJson(payload, body);

        if (http.begin(_client, url)) {
            http.setTimeout(4000);
            http.addHeader("Content-Type", "application/json");
            int code = http.POST(body);
            http.end();
            if (code < 0 || code >= 500) {
                resetClientOnError();
            }
        } else {
            resetClientOnError();
        }
    }

    void initOffset(const AppConfig& cfg) {
        if (!_anchorsLoaded) return;
        HTTPClient http;
        http.useHTTP10(true);
        http.setReuse(false);

        String url = buildApiUrl(cfg, "/getUpdates?offset=-1&limit=1");

        if (!http.begin(_client, url)) {
            resetClientOnError();
            return;
        }
        http.setTimeout(6000);
        int code = http.GET();
        if (code == HTTP_CODE_OK) {
            JsonDocument filter;
            filter["ok"] = true;
            filter["result"][0]["update_id"] = true;

            JsonDocument doc;
            DeserializationError err = deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter));
            http.end();
            if (!err && (doc["ok"] | false)) {
                JsonArray results = doc["result"].as<JsonArray>();
                if (results.size() > 0) {
                    _lastUpdateId = results[0]["update_id"].as<long long>();
                }
                _offsetInitialized = true;
                markSuccess();
                return;
            }
        } else {
            http.end();
        }
        resetClientOnError();
    }

    static String formatUptime() {
        unsigned long sec = millis() / 1000;
        unsigned long days = sec / 86400;
        sec %= 86400;
        unsigned long hrs = sec / 3600;
        sec %= 3600;
        unsigned long mins = sec / 60;
        sec %= 60;

        String out;
        if (days > 0) {
            out += String(days) + "d ";
        }
        out += String(hrs) + "h " + String(mins) + "m " + String(sec) + "s";
        return out;
    }

    static String buildStatusText(const AppConfig& cfg) {
        bool en = cfg.isEnglish();
        String s;
        s.reserve(340);
        s += en ? F("📡 ESP8266 Status\nTarget PC: ") : F("📡 Trạng thái ESP8266\nPC mục tiêu: ");
        s += cfg.pc_name;
        s += F("\nMAC: ");
        s += cfg.mac;
        if (strlen(cfg.pc_ip) > 0) {
            s += F("\nPC IP: ");
            s += cfg.pc_ip;
        }
        s += en ? F("\nESP IP: ") : F("\nIP ESP: ");
        s += WiFi.localIP().toString();
        s += F("\nWiFi RSSI: ");
        s += String(WiFi.RSSI());
        s += F(" dBm\nUptime: ");
        s += formatUptime();
        s += F("\nFree Heap: ");
        s += String(ESP.getFreeHeap());
        s += F(" B\nMax Block: ");
        s += String(ESP.getMaxFreeBlockSize());
        s += F(" B\nFirmware: ");
        s += F(FW_VERSION);
        return s;
    }

    void handlePingCommand(const AppConfig& cfg, const char* cqId) {
        bool en = cfg.isEnglish();
        if (strlen(cfg.pc_ip) == 0) {
            if (cqId) {
                answerCallback(cfg, cqId, en ? "PC IP not configured" : "Chưa cài IP PC");
            }
            sendControlMessage(
                cfg,
                en
                    ? F("ℹ️ Target PC LAN IP is not set. Open ESP-WOL-Flasher (Advanced Settings) or Captive Portal to enter your PC's static LAN IP to use /ping.")
                    : F("ℹ️ Chưa cấu hình IP LAN của PC. Mở Tool ESP-WOL-Flasher (Cài đặt nâng cao) hoặc Captive Portal để điền IP tĩnh LAN của PC để dùng /ping.")
            );
            return;
        }

        if (cqId) {
            answerCallback(cfg, cqId, en ? "Checking PC..." : "Đang kiểm tra PC...");
        }
        bool online = WolSender::checkPcOnline(cfg.pc_ip);
        String report;
        report.reserve(220);
        if (online) {
            report += en ? F("✅ PC is ONLINE on LAN: ") : F("✅ PC đang ONLINE trong mạng LAN: ");
            report += cfg.pc_name;
            report += F(" (");
            report += cfg.pc_ip;
            report += F(")");
        } else {
            report += en
                ? F("⭕ PC appears OFFLINE (no TCP 445/135/3389/22 reply from ")
                : F("⭕ PC đang OFFLINE (không thấy phản hồi TCP 445/135/3389/22 từ ");
            report += cfg.pc_ip;
            report += F(").");
        }
        sendControlMessage(cfg, report);
    }

    void triggerWakeWithReport(const AppConfig& cfg, WakeCallback onWake, const char* cqId) {
        bool en = cfg.isEnglish();
        bool sent = onWake ? onWake(cfg) : false;
        if (sent) {
            if (cqId) {
                answerCallback(cfg, cqId, en ? "Magic Packet sent!" : "Đã gửi Magic Packet!");
            }
            if (strlen(cfg.pc_ip) > 0) {
                _pendingWakeCheckAt = millis() + 18000UL;
            }
            sendControlMessage(
                cfg,
                (en ? String("⚡ Sent wake command to ") : String("⚡ Đã gửi lệnh bật ")) + cfg.pc_name + " (" + cfg.mac + ")."
            );
        } else {
            if (cqId) {
                answerCallback(cfg, cqId, en ? "Failed to send WOL!" : "Lỗi gửi WOL!");
            }
            sendControlMessage(
                cfg,
                en
                    ? F("❌ Failed to send Magic Packet. Check your network connection.")
                    : F("❌ Lỗi gửi Magic Packet. Kiểm tra lại kết nối mạng.")
            );
        }
    }

    void pollOnce(const AppConfig& cfg, WakeCallback onWake) {
        if (!_anchorsLoaded) return;
        HTTPClient http;
        http.useHTTP10(true);
        http.setReuse(false);
        bool en = cfg.isEnglish();

        char pathBuf[72];
        snprintf(pathBuf, sizeof(pathBuf), "/getUpdates?timeout=4&limit=3&offset=%lld", _lastUpdateId + 1);
        String url = buildApiUrl(cfg, pathBuf);

        if (!http.begin(_client, url)) {
            resetClientOnError();
            return;
        }
        http.setTimeout(7500);
        int code = http.GET();
        if (code != HTTP_CODE_OK) {
            http.end();
            resetClientOnError();
            return;
        }

        JsonDocument filter;
        filter["ok"] = true;
        JsonObject r0 = filter["result"][0].to<JsonObject>();
        r0["update_id"] = true;
        r0["message"]["chat"]["id"] = true;
        r0["message"]["text"] = true;
        r0["callback_query"]["id"] = true;
        r0["callback_query"]["data"] = true;
        r0["callback_query"]["message"]["chat"]["id"] = true;

        JsonDocument doc;
        DeserializationError err = deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter));
        http.end();

        if (err || !(doc["ok"] | false)) {
            resetClientOnError();
            return;
        }
        markSuccess();

        JsonArray results = doc["result"].as<JsonArray>();
        for (JsonObject upd : results) {
            long long uid = upd["update_id"].as<long long>();
            if (uid > _lastUpdateId) {
                _lastUpdateId = uid;
            }

            if (upd["callback_query"].is<JsonObject>()) {
                JsonObject cq = upd["callback_query"];
                long long chatIdNum = cq["message"]["chat"]["id"].as<long long>();
                char chatBuf[24];
                snprintf(chatBuf, sizeof(chatBuf), "%lld", chatIdNum);

                const char* cqId = cq["id"] | "";
                const char* data = cq["data"] | "";

                // Strict owner chat_id authorization
                if (strcmp(chatBuf, cfg.chat_id) != 0) {
                    answerCallback(cfg, cqId, en ? "Unauthorized!" : "Không có quyền!");
                    continue;
                }

                if (strcmp(data, "wake") == 0) {
                    triggerWakeWithReport(cfg, onWake, cqId);
                } else if (strcmp(data, "status") == 0) {
                    answerCallback(cfg, cqId, "OK");
                    sendControlMessage(cfg, buildStatusText(cfg));
                } else if (strcmp(data, "ping") == 0) {
                    handlePingCommand(cfg, cqId);
                } else {
                    answerCallback(cfg, cqId, "");
                }
            } else if (upd["message"].is<JsonObject>()) {
                JsonObject msg = upd["message"];
                long long chatIdNum = msg["chat"]["id"].as<long long>();
                char chatBuf[24];
                snprintf(chatBuf, sizeof(chatBuf), "%lld", chatIdNum);

                if (strcmp(chatBuf, cfg.chat_id) != 0) {
                    continue;
                }

                const char* text = msg["text"] | "";
                if (matchCommand(text, "/wake")) {
                    triggerWakeWithReport(cfg, onWake, nullptr);
                } else if (matchCommand(text, "/status")) {
                    sendControlMessage(cfg, buildStatusText(cfg));
                } else if (matchCommand(text, "/ping")) {
                    handlePingCommand(cfg, nullptr);
                } else if (matchCommand(text, "/start") || matchCommand(text, "/menu")) {
                    sendControlMessage(
                        cfg,
                        (en ? String("🤖 ESP WOL is online.\nPC: ") : String("🤖 ESP WOL đang hoạt động.\nPC: ")) + cfg.pc_name + " (" + cfg.mac + ")"
                    );
                }
            }
        }
    }
};
