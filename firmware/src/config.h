// C:\Users\meth\Desktop\esp-wol-kit\firmware\src\config.h
#pragma once

#include <Arduino.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include <ctype.h>
#include <stdio.h>
#include <string.h>

struct AppConfig {
    char ssid[65];
    char pass[65];
    char mac[18];
    char pc_name[33];
    char bot_token[96];
    char chat_id[24];
    char lang[4];

    void clear() {
        memset(this, 0, sizeof(AppConfig));
        strlcpy(pc_name, "My PC", sizeof(pc_name));
        strlcpy(lang, "vi", sizeof(lang));
    }

    bool isEnglish() const {
        return strcmp(lang, "en") == 0;
    }

    static void normalizeLang(const char* raw, char out[4]) {
        if (raw && (strcasecmp(raw, "en") == 0 || strncasecmp(raw, "en-", 3) == 0 || strncasecmp(raw, "en_", 3) == 0)) {
            strlcpy(out, "en", 4);
        } else {
            strlcpy(out, "vi", 4);
        }
    }

    bool isValid() const {
        return strlen(ssid) > 0 && strlen(mac) == 17 &&
               strlen(bot_token) > 10 && strlen(chat_id) > 0;
    }
};

class ConfigStore {
public:
    static constexpr const char* CONFIG_PATH = "/config.json";
    static constexpr const char* TEMP_PATH = "/config.tmp";
    static constexpr const char* FORCE_AP_PATH = "/force_ap";

    static bool begin() {
        if (LittleFS.begin()) {
            return true;
        }
        if (LittleFS.format()) {
            return LittleFS.begin();
        }
        return false;
    }

    static bool parseMac(const char* input, uint8_t out[6], char* normalizedOut = nullptr, size_t normSize = 0) {
        if (!input) return false;
        char hexOnly[13];
        size_t idx = 0;

        for (size_t i = 0; input[i] != '\0'; ++i) {
            char c = input[i];
            if (c == ':' || c == '-' || c == ' ') continue;
            if (!isxdigit(static_cast<unsigned char>(c))) return false;
            if (idx >= 12) return false;
            hexOnly[idx++] = static_cast<char>(toupper(static_cast<unsigned char>(c)));
        }

        if (idx != 12) return false;
        hexOnly[12] = '\0';

        bool allZero = true;
        for (size_t i = 0; i < 6; ++i) {
            char byteStr[3] = {hexOnly[i * 2], hexOnly[i * 2 + 1], '\0'};
            out[i] = static_cast<uint8_t>(strtoul(byteStr, nullptr, 16));
            if (out[i] != 0) allZero = false;
        }
        if (allZero) return false;

        if (normalizedOut && normSize >= 18) {
            snprintf(normalizedOut, normSize, "%02X:%02X:%02X:%02X:%02X:%02X",
                     out[0], out[1], out[2], out[3], out[4], out[5]);
        }
        return true;
    }

    static bool load(AppConfig& cfg) {
        cfg.clear();
        if (!LittleFS.exists(CONFIG_PATH)) {
            return false;
        }

        File f = LittleFS.open(CONFIG_PATH, "r");
        if (!f) {
            return false;
        }

        JsonDocument doc;
        DeserializationError err = deserializeJson(doc, f);
        f.close();
        if (err) {
            return false;
        }

        strlcpy(cfg.ssid, doc["ssid"] | "", sizeof(cfg.ssid));
        strlcpy(cfg.pass, doc["pass"] | "", sizeof(cfg.pass));
        strlcpy(cfg.pc_name, doc["pc_name"] | "My PC", sizeof(cfg.pc_name));
        if (strlen(cfg.pc_name) == 0) {
            strlcpy(cfg.pc_name, "My PC", sizeof(cfg.pc_name));
        }
        strlcpy(cfg.bot_token, doc["bot_token"] | "", sizeof(cfg.bot_token));
        strlcpy(cfg.chat_id, doc["chat_id"] | "", sizeof(cfg.chat_id));
        AppConfig::normalizeLang(doc["lang"] | "vi", cfg.lang);

        const char* rawMac = doc["mac"] | "";
        uint8_t macBytes[6];
        if (!parseMac(rawMac, macBytes, cfg.mac, sizeof(cfg.mac))) {
            cfg.mac[0] = '\0';
        }

        return cfg.isValid();
    }

    static bool save(const AppConfig& cfg) {
        JsonDocument doc;
        doc["ssid"] = cfg.ssid;
        doc["pass"] = cfg.pass;
        doc["mac"] = cfg.mac;
        doc["pc_name"] = strlen(cfg.pc_name) > 0 ? cfg.pc_name : "My PC";
        doc["bot_token"] = cfg.bot_token;
        doc["chat_id"] = cfg.chat_id;
        doc["lang"] = cfg.isEnglish() ? "en" : "vi";

        if (LittleFS.exists(TEMP_PATH)) {
            LittleFS.remove(TEMP_PATH);
        }

        File f = LittleFS.open(TEMP_PATH, "w");
        if (!f) {
            return false;
        }

        size_t written = serializeJson(doc, f);
        f.flush();
        f.close();
        if (written == 0) {
            LittleFS.remove(TEMP_PATH);
            return false;
        }

        if (LittleFS.exists(CONFIG_PATH)) {
            LittleFS.remove(CONFIG_PATH);
        }
        return LittleFS.rename(TEMP_PATH, CONFIG_PATH);
    }

    static bool hasForceApFlag() {
        return LittleFS.exists(FORCE_AP_PATH);
    }

    static bool setForceApFlag() {
        File f = LittleFS.open(FORCE_AP_PATH, "w");
        if (!f) return false;
        f.print("1");
        f.close();
        return true;
    }

    static void clearForceApFlag() {
        if (LittleFS.exists(FORCE_AP_PATH)) {
            LittleFS.remove(FORCE_AP_PATH);
        }
    }

    static bool factoryReset() {
        bool ok = true;
        if (LittleFS.exists(CONFIG_PATH)) {
            ok &= LittleFS.remove(CONFIG_PATH);
        }
        if (LittleFS.exists(TEMP_PATH)) {
            LittleFS.remove(TEMP_PATH);
        }
        clearForceApFlag();
        return ok;
    }
};
