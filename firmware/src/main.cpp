// C:\Users\meth\Desktop\esp-wol-kit\firmware\src\main.cpp
#include <Arduino.h>
#include <ESP8266WiFi.h>
#include "config.h"
#include "wol.h"
#include "telegram_bot.h"
#include "captive_portal.h"
#include "serial_proto.h"

namespace {
constexpr uint8_t BTN_FLASH_PIN = 0; // GPIO0 FLASH button on NodeMCU / Wemos D1 Mini
constexpr unsigned long FLASH_HOLD_MS = 5000;
constexpr unsigned long BOOT_WIFI_TIMEOUT_MS = 60000;
constexpr unsigned long WIFI_LOST_REBOOT_MS = 180000;

AppConfig g_cfg;
bool g_hasConfig = false;
bool g_apMode = false;
TelegramBotClient g_tg;
SerialProto g_serial;
CaptivePortal* g_portal = nullptr;

unsigned long g_btnPressedAt = 0;
bool g_btnWasLow = false;
unsigned long g_lastLedToggle = 0;
bool g_ledState = false;
unsigned long g_lastWifiRetry = 0;
unsigned long g_wifiLostAt = 0;

void setLed(bool on) {
    // LED_BUILTIN is active-LOW on ESP8266
    digitalWrite(LED_BUILTIN, on ? LOW : HIGH);
    g_ledState = on;
}

bool onWakeRequested(const AppConfig& cfg) {
    for (int i = 0; i < 4; ++i) {
        setLed(i % 2 == 0);
        delay(60);
    }
    bool ok = WolSender::send(cfg.mac);
    setLed(false);
    return ok;
}

void handleFlashButton() {
    bool isLow = (digitalRead(BTN_FLASH_PIN) == LOW);
    if (isLow && !g_btnWasLow) {
        g_btnWasLow = true;
        g_btnPressedAt = millis();
    } else if (!isLow && g_btnWasLow) {
        g_btnWasLow = false;
        g_btnPressedAt = 0;
    } else if (isLow && g_btnWasLow && (millis() - g_btnPressedAt >= FLASH_HOLD_MS)) {
        // Trigger AP mode on next reboot without wiping saved MAC/Bot settings
        ConfigStore::setForceApFlag();
        for (int i = 0; i < 8; ++i) {
            setLed(i % 2 == 0);
            delay(70);
        }
        ESP.restart();
    }
}

bool connectWifiBoot(const AppConfig& cfg, unsigned long timeoutMs) {
    WiFi.mode(WIFI_STA);
    WiFi.setAutoReconnect(true);
    WiFi.persistent(false);
    WiFi.begin(cfg.ssid, cfg.pass);

    unsigned long start = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - start < timeoutMs) {
        handleFlashButton();
        setLed(!g_ledState);
        delay(250);
        yield();
        // Keep serial responsive even during boot WiFi attempt
        g_serial.loop(g_cfg, g_hasConfig, false, g_tg);
    }
    setLed(false);
    return WiFi.status() == WL_CONNECTED;
}

void enterApMode() {
    g_apMode = true;
    g_portal = new CaptivePortal();
    g_portal->begin(g_cfg, g_hasConfig);
}

void updateStatusLed() {
    unsigned long now = millis();
    if (g_apMode) {
        if (now - g_lastLedToggle >= 200) {
            g_lastLedToggle = now;
            setLed(!g_ledState);
        }
    } else if (WiFi.status() != WL_CONNECTED) {
        if (now - g_lastLedToggle >= 600) {
            g_lastLedToggle = now;
            setLed(!g_ledState);
        }
    } else {
        // Brief heartbeat blink every 4 seconds when healthy
        unsigned long phase = now % 4000;
        bool wantOn = (phase < 80);
        if (wantOn != g_ledState) {
            setLed(wantOn);
        }
    }
}
} // namespace

void setup() {
    pinMode(LED_BUILTIN, OUTPUT);
    pinMode(BTN_FLASH_PIN, INPUT_PULLUP);
    setLed(false);

    Serial.begin(115200);
    delay(150);

    ConfigStore::begin();
    bool forceAp = ConfigStore::hasForceApFlag();
    if (forceAp) {
        ConfigStore::clearForceApFlag();
    }

    g_hasConfig = ConfigStore::load(g_cfg);
    g_tg.begin();

    if (forceAp || !g_hasConfig) {
        enterApMode();
    } else {
        if (!connectWifiBoot(g_cfg, BOOT_WIFI_TIMEOUT_MS)) {
            enterApMode();
        }
    }

    if (g_apMode && g_portal) {
        g_serial.emitReady(true, g_hasConfig, g_portal->apName().c_str(), g_portal->apPass().c_str());
    } else {
        g_serial.emitReady(false, g_hasConfig);
    }
}

void loop() {
    handleFlashButton();
    updateStatusLed();

    g_serial.loop(g_cfg, g_hasConfig, g_apMode, g_tg);

    if (g_apMode) {
        if (g_portal) {
            g_portal->loop();
        }
        return;
    }

    if (WiFi.status() != WL_CONNECTED) {
        unsigned long now = millis();
        if (g_wifiLostAt == 0) {
            g_wifiLostAt = now;
        } else if (now - g_wifiLostAt >= WIFI_LOST_REBOOT_MS) {
            Serial.flush();
            delay(50);
            ESP.restart();
        }
        if (now - g_lastWifiRetry >= 15000) {
            g_lastWifiRetry = now;
            WiFi.reconnect();
        }
        return;
    }
    g_wifiLostAt = 0;

    g_tg.loop(g_cfg, onWakeRequested);
    if (g_tg.needsRecoveryRestart()) {
        Serial.flush();
        delay(50);
        ESP.restart();
    }
}
