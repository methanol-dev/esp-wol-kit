// C:\Users\meth\Desktop\esp-wol-kit\firmware\src\telegram_bot.h
#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <ESP8266HTTPClient.h>
#include <ESP8266WiFi.h>
#include <WiFiClientSecureBearSSL.h>
#include "config.h"

class TelegramBotClient {
public:
    using WakeCallback = bool (*)(const AppConfig& cfg);

    void begin() {
        _lastUpdateId = 0;
        _offsetInitialized = false;
        _lastPollMs = 0;
    }

    bool verifyAndSendWelcome(const AppConfig& cfg, String& outBotUsername, String& outErrCode, String& outErrMsg) {
        outBotUsername = "";
        outErrCode = "";
        outErrMsg = "";

        if (!getMe(cfg.bot_token, outBotUsername)) {
            outErrCode = "TG_TOKEN_INVALID";
            outErrMsg = "Bot Token khong hop le hoac khong ket noi duoc api.telegram.org";
            return false;
        }

        String text;
        text.reserve(256);
        text += F("ESP WOL da san sang!\n");
        text += F("PC: ");
        text += cfg.pc_name;
        text += F("\nMAC: ");
        text += cfg.mac;
        text += F("\nIP ESP: ");
        text += WiFi.localIP().toString();
        text += F("\nWiFi: ");
        text += String(WiFi.RSSI());
        text += F(" dBm\n\nBam nut ben duoi de bat may:");

        if (!sendControlMessage(cfg, text)) {
            outErrCode = "TG_SEND_FAILED";
            outErrMsg = "Gui tin nhan toi Chat ID that bai (hay dam bao ban da bam /start cho bot)";
            return false;
        }

        initOffset(cfg.bot_token);
        return true;
    }

    void loop(const AppConfig& cfg, WakeCallback onWake) {
        if (WiFi.status() != WL_CONNECTED || !cfg.isValid()) {
            return;
        }

        unsigned long now = millis();
        if (now - _lastPollMs < 2500) {
            return;
        }
        _lastPollMs = now;

        if (!_offsetInitialized) {
            initOffset(cfg.bot_token);
            return;
        }

        pollOnce(cfg, onWake);
    }

private:
    long long _lastUpdateId = 0;
    bool _offsetInitialized = false;
    unsigned long _lastPollMs = 0;

    static void configureClient(BearSSL::WiFiClientSecure& client) {
        // Keep BearSSL footprint minimal so ESP8266 heap stays healthy
        client.setBufferSizes(2048, 512);
        // Telegram root CAs rotate over time; insecure avoids bricking deployed devices
        client.setInsecure();
        client.setTimeout(5000);
    }

    static bool getMe(const char* token, String& outUsername) {
        BearSSL::WiFiClientSecure client;
        configureClient(client);
        HTTPClient http;

        String url = F("https://api.telegram.org/bot");
        url += token;
        url += F("/getMe");

        if (!http.begin(client, url)) {
            return false;
        }
        http.setTimeout(6000);
        int code = http.GET();
        if (code != HTTP_CODE_OK) {
            http.end();
            return false;
        }

        JsonDocument filter;
        filter["ok"] = true;
        filter["result"]["username"] = true;

        JsonDocument doc;
        DeserializationError err = deserializeJson(doc, http.getStream(), DeserializationOption::Filter(filter));
        http.end();

        if (err || !(doc["ok"] | false)) {
            return false;
        }

        const char* username = doc["result"]["username"] | "";
        if (strlen(username) == 0) {
            return false;
        }
        outUsername = String("@") + username;
        return true;
    }

    static bool sendControlMessage(const AppConfig& cfg, const String& text) {
        BearSSL::WiFiClientSecure client;
        configureClient(client);
        HTTPClient http;

        String url = F("https://api.telegram.org/bot");
        url += cfg.bot_token;
        url += F("/sendMessage");

        JsonDocument payload;
        payload["chat_id"] = cfg.chat_id;
        payload["text"] = text;

        JsonObject markup = payload["reply_markup"].to<JsonObject>();
        JsonArray keyboard = markup["inline_keyboard"].to<JsonArray>();
        JsonArray row = keyboard.add<JsonArray>();

        JsonObject btnWake = row.add<JsonObject>();
        btnWake["text"] = String("⚡ Bật ") + cfg.pc_name;
        btnWake["callback_data"] = "wake";

        JsonObject btnStatus = row.add<JsonObject>();
        btnStatus["text"] = "📡 Trạng thái ESP";
        btnStatus["callback_data"] = "status";

        String body;
        serializeJson(payload, body);

        if (!http.begin(client, url)) {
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
        return ok;
    }

    static void answerCallback(const char* token, const char* callbackId, const char* text) {
        if (!callbackId || strlen(callbackId) == 0) return;
        BearSSL::WiFiClientSecure client;
        configureClient(client);
        HTTPClient http;

        String url = F("https://api.telegram.org/bot");
        url += token;
        url += F("/answerCallbackQuery");

        JsonDocument payload;
        payload["callback_query_id"] = callbackId;
        if (text && strlen(text) > 0) {
            payload["text"] = text;
        }

        String body;
        serializeJson(payload, body);

        if (http.begin(client, url)) {
            http.setTimeout(4000);
            http.addHeader("Content-Type", "application/json");
            http.POST(body);
            http.end();
        }
    }

    void initOffset(const char* token) {
        BearSSL::WiFiClientSecure client;
        configureClient(client);
        HTTPClient http;

        String url = F("https://api.telegram.org/bot");
        url += token;
        url += F("/getUpdates?offset=-1&limit=1");

        if (!http.begin(client, url)) {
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
            if (!err && (doc["ok"] | false)) {
                JsonArray results = doc["result"].as<JsonArray>();
                if (results.size() > 0) {
                    _lastUpdateId = results[0]["update_id"].as<long long>();
                }
                _offsetInitialized = true;
            }
        }
        http.end();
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
        String s;
        s.reserve(256);
        s += F("📡 Trang thai ESP8266\n");
        s += F("PC muc tieu: ");
        s += cfg.pc_name;
        s += F("\nMAC: ");
        s += cfg.mac;
        s += F("\nIP ESP: ");
        s += WiFi.localIP().toString();
        s += F("\nWiFi RSSI: ");
        s += String(WiFi.RSSI());
        s += F(" dBm\nUptime: ");
        s += formatUptime();
        s += F("\nFree Heap: ");
        s += String(ESP.getFreeHeap());
        s += F(" B\nFirmware: ");
        s += F(FW_VERSION);
        return s;
    }

    void pollOnce(const AppConfig& cfg, WakeCallback onWake) {
        BearSSL::WiFiClientSecure client;
        configureClient(client);
        HTTPClient http;

        String url = F("https://api.telegram.org/bot");
        url += cfg.bot_token;
        url += F("/getUpdates?timeout=0&limit=3&offset=");
        url += String(static_cast<long>(_lastUpdateId + 1));

        if (!http.begin(client, url)) {
            return;
        }
        http.setTimeout(6000);
        int code = http.GET();
        if (code != HTTP_CODE_OK) {
            http.end();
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
            return;
        }

        JsonArray results = doc["result"].as<JsonArray>();
        for (JsonObject upd : results) {
            long long uid = upd["update_id"].as<long long>();
            if (uid > _lastUpdateId) {
                _lastUpdateId = uid;
            }

            if (upd["callback_query"].is<JsonObject>()) {
                JsonObject cq = upd["callback_query"];
                long long chatIdNum = cq["message"]["chat"]["id"].as<long long>();
                String chatIdStr = String(static_cast<long>(chatIdNum));
                if (sizeof(long) < 8 && chatIdNum != 0) {
                    char buf[24];
                    snprintf(buf, sizeof(buf), "%lld", chatIdNum);
                    chatIdStr = String(buf);
                }

                const char* cqId = cq["id"] | "";
                const char* data = cq["data"] | "";

                // Strict owner chat_id authorization
                if (chatIdStr != cfg.chat_id) {
                    answerCallback(cfg.bot_token, cqId, "Khong co quyen!");
                    continue;
                }

                if (strcmp(data, "wake") == 0) {
                    bool sent = onWake ? onWake(cfg) : false;
                    if (sent) {
                        answerCallback(cfg.bot_token, cqId, "Da gui Magic Packet!");
                        sendControlMessage(cfg, String("⚡ Da gui lenh bat ") + cfg.pc_name + " (" + cfg.mac + ").");
                    } else {
                        answerCallback(cfg.bot_token, cqId, "Loi gui WOL!");
                        sendControlMessage(cfg, F("❌ Loi gui Magic Packet. Kiem tra lai ket noi mang."));
                    }
                } else if (strcmp(data, "status") == 0) {
                    answerCallback(cfg.bot_token, cqId, "OK");
                    sendControlMessage(cfg, buildStatusText(cfg));
                } else {
                    answerCallback(cfg.bot_token, cqId, "");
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
                if (strncmp(text, "/wake", 5) == 0) {
                    bool sent = onWake ? onWake(cfg) : false;
                    if (sent) {
                        sendControlMessage(cfg, String("⚡ Da gui lenh bat ") + cfg.pc_name + " (" + cfg.mac + ").");
                    } else {
                        sendControlMessage(cfg, F("❌ Loi gui Magic Packet."));
                    }
                } else if (strncmp(text, "/status", 7) == 0) {
                    sendControlMessage(cfg, buildStatusText(cfg));
                } else if (strncmp(text, "/start", 6) == 0 || strncmp(text, "/menu", 5) == 0) {
                    sendControlMessage(cfg, String("🤖 ESP WOL dang hoat dong.\nPC: ") + cfg.pc_name + " (" + cfg.mac + ")");
                }
            }
        }
    }
};
