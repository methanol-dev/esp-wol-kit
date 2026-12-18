// C:\Users\meth\Desktop\esp-wol-kit\firmware\src\serial_proto.h
#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <ESP8266WiFi.h>
#include "config.h"
#include "telegram_bot.h"

class SerialProto {
public:
    void emitReady(bool isApMode, bool configured) {
        JsonDocument doc;
        doc["event"] = "ready";
        doc["fw"] = FW_VERSION;
        doc["mode"] = isApMode ? "ap" : "normal";
        doc["configured"] = configured;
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

        if (_pendingRestartAt > 0 && millis() >= _pendingRestartAt) {
            Serial.flush();
            delay(50);
            ESP.restart();
        }
    }

private:
    char _buf[512];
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
            sendError("BAD_JSON", "Du lieu JSON khong hop le");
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
            resp["chat_id"] = cfg.chat_id;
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

        sendError("INVALID_CMD", "Lenh khong duoc ho tro");
    }

    void handleSet(const JsonDocument& req, AppConfig& cfg, bool& configured, bool isApMode, TelegramBotClient& tg) {
        AppConfig next = cfg;
        const char* ssid = req["ssid"] | "";
        const char* pass = req["pass"] | "";
        const char* macRaw = req["mac"] | "";
        const char* pcName = req["pc_name"] | "";
        const char* botToken = req["bot_token"] | "";
        const char* chatId = req["chat_id"] | "";

        if (strlen(ssid) == 0 || strlen(chatId) == 0) {
            sendError("VALIDATION_ERROR", "Thieu ten WiFi (ssid) hoac chat_id");
            return;
        }

        uint8_t macBytes[6];
        char normMac[18];
        if (!ConfigStore::parseMac(macRaw, macBytes, normMac, sizeof(normMac))) {
            sendError("VALIDATION_ERROR", "Dia chi MAC khong hop le");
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
            sendError("VALIDATION_ERROR", "Thieu Bot Token hoac thong tin bat buoc");
            return;
        }

        if (!ConfigStore::save(next)) {
            sendError("STORAGE_ERROR", "Khong ghi duoc LittleFS /config.json");
            return;
        }

        cfg = next;
        configured = true;

        emitEvent("wifi_connecting", "ssid", cfg.ssid);

        if (isApMode) {
            WiFi.softAPdisconnect(true);
        }
        WiFi.mode(WIFI_STA);
        WiFi.disconnect();
        delay(100);
        WiFi.begin(cfg.ssid, cfg.pass);

        unsigned long start = millis();
        while (WiFi.status() != WL_CONNECTED && millis() - start < 16000) {
            delay(250);
            yield();
        }

        if (WiFi.status() != WL_CONNECTED) {
            sendError("WIFI_FAILED", "Khong ket noi duoc WiFi trong 16s (kiem tra mat khau hoac bang tan 2.4GHz)");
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
        if (!tg.verifyAndSendWelcome(cfg, botUser, errCode, errMsg)) {
            sendError(errCode.c_str(), errMsg.c_str());
            return;
        }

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
