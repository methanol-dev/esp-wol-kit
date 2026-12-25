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
    char api_base[96];
    char pc_ip[16];

    static constexpr const char* DEFAULT_API_BASE = "https://api.telegram.org";

    void clear() {
        memset(this, 0, sizeof(AppConfig));
        strlcpy(pc_name, "My PC", sizeof(pc_name));
        strlcpy(lang, "vi", sizeof(lang));
        strlcpy(api_base, DEFAULT_API_BASE, sizeof(api_base));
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

    static bool isValidApiBase(const char* raw) {
        if (!raw) return false;
        String s(raw);
        s.trim();
        while (s.endsWith("/")) {
            s.remove(s.length() - 1);
        }
        if (s.length() < 12 || s.length() >= 96 || !s.startsWith("https://")) {
            return false;
        }
        if (s.indexOf("..") >= 0) {
            return false;
        }
        for (size_t i = 0; i < s.length(); ++i) {
            unsigned char c = static_cast<unsigned char>(s[i]);
            if (c <= ' ' || c == 0x7F || c == '@' || c == '?' || c == '#' ||
                c == '"' || c == '\'' || c == '\\') {
                return false;
            }
        }
        String lower = s;
        lower.toLowerCase();
        if (lower.indexOf("%40") >= 0 || lower.indexOf("%3f") >= 0 ||
            lower.indexOf("%23") >= 0 || lower.indexOf("%2f") >= 0 ||
            lower.indexOf("%5c") >= 0) {
            return false;
        }
        return true;
    }

    static void normalizeApiBase(const char* raw, char out[96]) {
        if (!isValidApiBase(raw)) {
            strlcpy(out, DEFAULT_API_BASE, 96);
            return;
        }
        String s(raw);
        s.trim();
        while (s.endsWith("/")) {
            s.remove(s.length() - 1);
        }
        strlcpy(out, s.c_str(), 96);
    }

    static bool isValidChatId(const char* raw) {
        if (!raw) return false;
        size_t len = strlen(raw);
        if (len == 0 || len > 22) return false;
        size_t i = (raw[0] == '-') ? 1 : 0;
        if (i >= len) return false;
        if (raw[i] < '1' || raw[i] > '9') return false;
        for (size_t j = i + 1; j < len; ++j) {
            if (!isdigit(static_cast<unsigned char>(raw[j]))) return false;
        }
        return true;
    }

    static bool isValidBotToken(const char* raw) {
        if (!raw) return false;
        size_t len = strlen(raw);
        if (len < 20 || len > 95) return false;
        const char* colon = strchr(raw, ':');
        if (!colon || strchr(colon + 1, ':') != nullptr) return false;
        size_t idLen = static_cast<size_t>(colon - raw);
        size_t secretLen = len - idLen - 1;
        if (idLen == 0 || idLen > 16 || secretLen < 15 || secretLen > 75) return false;
        for (size_t i = 0; i < idLen; ++i) {
            if (!isdigit(static_cast<unsigned char>(raw[i]))) return false;
        }
        for (size_t i = idLen + 1; i < len; ++i) {
            unsigned char c = static_cast<unsigned char>(raw[i]);
            if (!isalnum(c) && c != '_' && c != '-') return false;
        }
        return true;
    }

    static bool isValidIpv4(const char* raw) {
        if (!raw || strlen(raw) == 0 || strlen(raw) > 15) return false;
        int octets = 0;
        int firstOctet = -1;
        const char* p = raw;
        while (*p != '\0') {
            if (!isdigit(static_cast<unsigned char>(*p))) return false;
            int val = 0;
            int digits = 0;
            if (*p == '0' && isdigit(static_cast<unsigned char>(*(p + 1)))) return false;
            while (isdigit(static_cast<unsigned char>(*p))) {
                val = val * 10 + (*p - '0');
                if (val > 255) return false;
                ++digits;
                ++p;
            }
            if (digits == 0 || digits > 3) return false;
            if (octets == 0) {
                firstOctet = val;
            }
            ++octets;
            if (*p == '.') {
                if (octets >= 4) return false;
                ++p;
                if (*p == '\0') return false;
            } else if (*p != '\0') {
                return false;
            }
        }
        if (octets != 4) return false;
        if (firstOctet == 0 || firstOctet == 127 || firstOctet >= 224) return false;
        return true;
    }

    bool isValid() const {
        return strlen(ssid) > 0 && strlen(mac) == 17 &&
               isValidBotToken(bot_token) && isValidChatId(chat_id);
    }
};

class ConfigStore {
public:
    static constexpr const char* CONFIG_PATH = "/config.json";
    static constexpr const char* TEMP_PATH = "/config.tmp";
    static constexpr const char* FORCE_AP_PATH = "/force_ap";
    static constexpr const char* AP_PASS_PATH = "/ap_pass";
    static constexpr const char* AP_PASS_TEMP_PATH = "/ap_pass.tmp";

    static bool begin() {
        if (LittleFS.begin()) {
            return true;
        }
        delay(100);
        if (LittleFS.begin()) {
            return true;
        }
        if (LittleFS.format()) {
            return LittleFS.begin();
        }
        return false;
    }

    static void getApPassword(char out[16]) {
        if (LittleFS.exists(AP_PASS_PATH)) {
            File f = LittleFS.open(AP_PASS_PATH, "r");
            if (f) {
                char buf[16];
                size_t n = f.readBytes(buf, 15);
                f.close();
                buf[n] = '\0';
                while (n > 0 && (buf[n - 1] == '\r' || buf[n - 1] == '\n' || buf[n - 1] == ' ')) {
                    buf[--n] = '\0';
                }
                if (n >= 8 && n <= 15) {
                    strlcpy(out, buf, 16);
                    return;
                }
            }
        }

        static constexpr const char ALPHABET[] = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        static constexpr size_t ALPHA_LEN = sizeof(ALPHABET) - 1;
        out[0] = 'W';
        out[1] = 'O';
        out[2] = 'L';
        out[3] = '-';
        for (size_t i = 0; i < 8; ++i) {
            out[4 + i] = ALPHABET[ESP.random() % ALPHA_LEN];
        }
        out[12] = '\0';

        if (LittleFS.exists(AP_PASS_TEMP_PATH)) {
            LittleFS.remove(AP_PASS_TEMP_PATH);
        }
        File f = LittleFS.open(AP_PASS_TEMP_PATH, "w");
        if (f) {
            size_t n = f.print(out);
            bool writeErr = (f.getWriteError() != 0);
            f.flush();
            if (f.getWriteError() != 0) writeErr = true;
            f.close();
            if (n == 12 && !writeErr) {
                if (!LittleFS.rename(AP_PASS_TEMP_PATH, AP_PASS_PATH)) {
                    LittleFS.remove(AP_PASS_TEMP_PATH);
                }
            } else {
                LittleFS.remove(AP_PASS_TEMP_PATH);
            }
        }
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
        if (allZero || (out[0] & 1) != 0) return false;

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
        AppConfig::normalizeApiBase(doc["api_base"] | AppConfig::DEFAULT_API_BASE, cfg.api_base);

        const char* rawIp = doc["pc_ip"] | "";
        if (AppConfig::isValidIpv4(rawIp)) {
            strlcpy(cfg.pc_ip, rawIp, sizeof(cfg.pc_ip));
        } else {
            cfg.pc_ip[0] = '\0';
        }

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

        char normBase[96];
        AppConfig::normalizeApiBase(cfg.api_base, normBase);
        doc["api_base"] = normBase;

        if (AppConfig::isValidIpv4(cfg.pc_ip)) {
            doc["pc_ip"] = cfg.pc_ip;
        } else {
            doc["pc_ip"] = "";
        }

        if (LittleFS.exists(TEMP_PATH)) {
            LittleFS.remove(TEMP_PATH);
        }

        File f = LittleFS.open(TEMP_PATH, "w");
        if (!f) {
            return false;
        }

        size_t written = serializeJson(doc, f);
        bool writeErr = (f.getWriteError() != 0);
        f.flush();
        if (f.getWriteError() != 0) writeErr = true;
        f.close();
        if (written == 0 || writeErr) {
            LittleFS.remove(TEMP_PATH);
            return false;
        }

        if (!LittleFS.rename(TEMP_PATH, CONFIG_PATH)) {
            LittleFS.remove(TEMP_PATH);
            return false;
        }
        return true;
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
        if (LittleFS.exists(AP_PASS_PATH)) {
            LittleFS.remove(AP_PASS_PATH);
        }
        if (LittleFS.exists(AP_PASS_TEMP_PATH)) {
            LittleFS.remove(AP_PASS_TEMP_PATH);
        }
        clearForceApFlag();
        return ok;
    }
};
