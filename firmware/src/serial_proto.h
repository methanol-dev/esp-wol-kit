// C:\Users\meth\Desktop\esp-wol-kit\firmware\src\serial_proto.h
#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <ESP8266WiFi.h>
#include "config.h"
#include "telegram_bot.h"

class SerialProto {
public:
    void emitReady(bool isApMode, bool configured, const char* apSsid = nullptr, const char* apPass = nullptr) {
        JsonDocument doc;
        doc["event"] = "ready";
        doc["fw"] = FW_VERSION;
        doc["mode"] = isApMode ? "ap" : "normal";
        doc["configured"] = configured;
        if (isApMode && apSsid && apPass) {
            doc["ap_ssid"] = apSsid;
            doc["ap_pass"] = apPass;
        }
        sendFrame("EVT:", doc);
    }

    void loop(AppConfig& cfg, bool& configured, bool isApMode, TelegramBotClient& tg) {
        while (Serial.available() > 0) {
            char c = static_cast<char>(Serial.read());
            if (c == '\r') continue;
            if (c == '\n') {
                _buf[_pos] = '\0';
                if (_pos > 4 && strncmp(_buf, "CFG:", 4) == 0) {
                    handleCommand(_buf + 4, cfg, configured, isApMode, tg);
                }
                _pos = 0;
            } else if (_pos < sizeof(_buf) - 1) {
                _buf[_pos++] = c;
            }
        }

        if (_pendingRestartAt > 0 && static_cast<long>(millis() - _pendingRestartAt) >= 0) {
            Serial.flush();
            delay(50);
            ESP.restart();
        }
    }

private:
    char _buf[1024];
    size_t _pos = 0;
    unsigned long _pendingRestartAt = 0;

    static void sendFrame(const char* prefix, const JsonDocument& doc) {
        Serial.print(prefix);
        serializeJson(doc, Serial);
        Serial.print('\n');
        Serial.flush();
    }

    static void sendError(const char* code, const char* msg) {
        JsonDocument doc;
        doc["ok"] = false;
        doc["code"] = code;
        doc["msg"] = msg;
        sendFrame("ACK:", doc);
    }

    static void emitEvent(const char* eventName, const char* key = nullptr, const char* val = nullptr) {
        JsonDocument doc;
        doc["event"] = eventName;
        if (key && val) {
            doc[key] = val;
        }
        sendFrame("EVT:", doc);
    }

    void handleCommand(const char* jsonStr, AppConfig& cfg, bool& configured, bool isApMode, TelegramBotClient& tg) {
        JsonDocument req;
        DeserializationError err = deserializeJson(req, jsonStr);
        if (err) {
            sendError("BAD_JSON", cfg.isEnglish() ? "Malformed JSON payload" : "Dữ liệu JSON không hợp lệ");
            return;
        }

        const char* cmd = req["cmd"] | "";
        if (strcmp(cmd, "ping") == 0) {
            JsonDocument resp;
            resp["ok"] = true;
            resp["fw"] = FW_VERSION;
            resp["mode"] = isApMode ? "ap" : "normal";
            resp["configured"] = configured;
            resp["ip"] = WiFi.status() == WL_CONNECTED ? WiFi.localIP().toString() : String("");
            resp["mac"] = cfg.mac;
            sendFrame("ACK:", resp);
            return;
        }

        if (strcmp(cmd, "get") == 0) {
            JsonDocument resp;
            resp["ok"] = true;
            resp["ssid"] = cfg.ssid;
            resp["mac"] = cfg.mac;
            resp["pc_name"] = cfg.pc_name;
            resp["pc_ip"] = cfg.pc_ip;
            resp["chat_id"] = cfg.chat_id;
            resp["api_base"] = strlen(cfg.api_base) >= 12 ? cfg.api_base : AppConfig::DEFAULT_API_BASE;
            resp["lang"] = cfg.isEnglish() ? "en" : "vi";
            resp["has_pass"] = strlen(cfg.pass) > 0;
            resp["has_token"] = strlen(cfg.bot_token) > 0;
            sendFrame("ACK:", resp);
            return;
        }

        if (strcmp(cmd, "factory_reset") == 0) {
            ConfigStore::factoryReset();
            cfg.clear();
            configured = false;
            JsonDocument resp;
            resp["ok"] = true;
            sendFrame("ACK:", resp);
            _pendingRestartAt = millis() + 400;
            return;
        }

        if (strcmp(cmd, "set") == 0) {
            handleSet(req, cfg, configured, isApMode, tg);
            return;
        }

        sendError("INVALID_CMD", cfg.isEnglish() ? "Unsupported command" : "Lệnh không được hỗ trợ");
    }

    void handleSet(const JsonDocument& req, AppConfig& cfg, bool& configured, bool isApMode, TelegramBotClient& tg) {
        AppConfig next = cfg;
        const char* ssid = req["ssid"] | "";
        const char* pass = req["pass"] | "";
        const char* macRaw = req["mac"] | "";
        const char* pcName = req["pc_name"] | "";
        const char* botToken = req["bot_token"] | "";
        const char* chatId = req["chat_id"] | "";
        const char* langRaw = req["lang"] | "";

        if (strlen(langRaw) > 0) {
            AppConfig::normalizeLang(langRaw, next.lang);
        }
        bool en = next.isEnglish();

        if (strlen(ssid) == 0 || strlen(chatId) == 0) {
            sendError(
                "VALIDATION_ERROR",
                en ? "Missing WiFi SSID or chat_id" : "Thiếu tên WiFi (ssid) hoặc chat_id"
            );
            return;
        }

        if (!AppConfig::isValidChatId(chatId)) {
            sendError(
                "VALIDATION_ERROR",
                en ? "Invalid chat_id (numeric only)" : "chat_id không hợp lệ (chỉ gồm chữ số)"
            );
            return;
        }

        if (strlen(botToken) > 0 && !AppConfig::isValidBotToken(botToken)) {
            sendError(
                "VALIDATION_ERROR",
                en ? "Invalid Bot Token format" : "Định dạng Bot Token không hợp lệ"
            );
            return;
        }

        uint8_t macBytes[6];
        char normMac[18];
        if (!ConfigStore::parseMac(macRaw, macBytes, normMac, sizeof(normMac))) {
            sendError(
                "VALIDATION_ERROR",
                en ? "Invalid MAC address" : "Địa chỉ MAC không hợp lệ"
            );
            return;
        }

        if (!req["pc_ip"].isNull()) {
            const char* pcIpRaw = req["pc_ip"] | "";
            if (strlen(pcIpRaw) > 0) {
                if (!AppConfig::isValidIpv4(pcIpRaw)) {
                    sendError(
                        "VALIDATION_ERROR",
                        en ? "Invalid PC LAN IPv4 address" : "Địa chỉ IP LAN của PC không hợp lệ"
                    );
                    return;
                }
                strlcpy(next.pc_ip, pcIpRaw, sizeof(next.pc_ip));
            } else {
                next.pc_ip[0] = '\0';
            }
        }

        if (!req["api_base"].isNull()) {
            const char* apiBaseRaw = req["api_base"] | "";
            if (strlen(apiBaseRaw) == 0) {
                strlcpy(next.api_base, AppConfig::DEFAULT_API_BASE, sizeof(next.api_base));
            } else if (!AppConfig::isValidApiBase(apiBaseRaw)) {
                sendError(
                    "VALIDATION_ERROR",
                    en
                        ? "Invalid api_base URL (must use https:// with no invalid characters)"
                        : "api_base không hợp lệ (bắt buộc dùng https:// và không chứa ký tự đặc biệt)"
                );
                return;
            } else {
                AppConfig::normalizeApiBase(apiBaseRaw, next.api_base);
            }
        } else if (strlen(next.api_base) < 12) {
            strlcpy(next.api_base, AppConfig::DEFAULT_API_BASE, sizeof(next.api_base));
        }

        if (configured && strlen(botToken) == 0 &&
            (strcmp(chatId, cfg.chat_id) != 0 || strcmp(next.api_base, cfg.api_base) != 0)) {
            sendError(
                "VALIDATION_ERROR",
                en
                    ? "Must re-enter Bot Token when changing Chat ID or API Base URL"
                    : "Phải nhập lại Bot Token khi đổi Chat ID hoặc API Proxy"
            );
            return;
        }

        strlcpy(next.ssid, ssid, sizeof(next.ssid));
        if (strlen(pass) > 0) {
            strlcpy(next.pass, pass, sizeof(next.pass));
        }
        strlcpy(next.mac, normMac, sizeof(next.mac));
        strlcpy(next.pc_name, strlen(pcName) > 0 ? pcName : "My PC", sizeof(next.pc_name));
        if (strlen(botToken) > 0) {
            strlcpy(next.bot_token, botToken, sizeof(next.bot_token));
        }
        strlcpy(next.chat_id, chatId, sizeof(next.chat_id));

        if (!next.isValid()) {
            sendError(
                "VALIDATION_ERROR",
                en ? "Missing Bot Token or required fields" : "Thiếu Bot Token hoặc thông tin bắt buộc"
            );
            return;
        }

        emitEvent("wifi_connecting", "ssid", next.ssid);

        if (isApMode) {
            WiFi.softAPdisconnect(true);
        }
        WiFi.mode(WIFI_STA);
        WiFi.disconnect();
        delay(100);
        WiFi.begin(next.ssid, next.pass);

        unsigned long start = millis();
        while (WiFi.status() != WL_CONNECTED && millis() - start < 16000) {
            delay(250);
            yield();
        }

        if (WiFi.status() != WL_CONNECTED) {
            sendError(
                "WIFI_FAILED",
                en
                    ? "Could not connect to WiFi within 16s (check password or 2.4GHz band)"
                    : "Không kết nối được WiFi trong 16 giây (kiểm tra mật khẩu hoặc băng tần 2.4GHz)"
            );
            if (isApMode) {
                _pendingRestartAt = millis() + 800;
            }
            return;
        }

        {
            JsonDocument evt;
            evt["event"] = "wifi_ok";
            evt["ip"] = WiFi.localIP().toString();
            evt["rssi"] = WiFi.RSSI();
            sendFrame("EVT:", evt);
        }

        emitEvent("tg_testing");
        String botUser, errCode, errMsg;
        if (!tg.verifyAndSendWelcome(next, botUser, errCode, errMsg)) {
            sendError(errCode.c_str(), errMsg.c_str());
            if (isApMode) {
                _pendingRestartAt = millis() + 800;
            }
            return;
        }

        if (!ConfigStore::save(next)) {
            sendError(
                "STORAGE_ERROR",
                en ? "Failed to write LittleFS /config.json" : "Không ghi được LittleFS /config.json"
            );
            if (isApMode) {
                _pendingRestartAt = millis() + 800;
            }
            return;
        }

        cfg = next;
        configured = true;

        emitEvent("tg_ok", "bot", botUser.c_str());

        JsonDocument ack;
        ack["ok"] = true;
        ack["ip"] = WiFi.localIP().toString();
        ack["rssi"] = WiFi.RSSI();
        ack["bot"] = botUser;
        ack["mac"] = cfg.mac;
        sendFrame("ACK:", ack);

        if (isApMode) {
            _pendingRestartAt = millis() + 500;
        }
    }
};
