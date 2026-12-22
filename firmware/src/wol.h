// C:\Users\meth\Desktop\esp-wol-kit\firmware\src\wol.h
#pragma once

#include <Arduino.h>
#include <ESP8266WiFi.h>
#include <WiFiClient.h>
#include <WiFiUdp.h>
#include "config.h"

class WolSender {
public:
    static bool send(const char* macStr) {
        if (WiFi.status() != WL_CONNECTED) {
            return false;
        }

        uint8_t mac[6];
        if (!ConfigStore::parseMac(macStr, mac)) {
            return false;
        }

        uint8_t packet[102];
        memset(packet, 0xFF, 6);
        for (int i = 0; i < 16; ++i) {
            memcpy(&packet[6 + i * 6], mac, 6);
        }

        IPAddress localIp = WiFi.localIP();
        IPAddress subnet = WiFi.subnetMask();
        IPAddress directedBroadcast(
            (localIp[0] & subnet[0]) | (~subnet[0] & 0xFF),
            (localIp[1] & subnet[1]) | (~subnet[1] & 0xFF),
            (localIp[2] & subnet[2]) | (~subnet[2] & 0xFF),
            (localIp[3] & subnet[3]) | (~subnet[3] & 0xFF)
        );
        IPAddress globalBroadcast(255, 255, 255, 255);

        const uint16_t ports[2] = {9, 7};
        WiFiUDP udp;
        bool anySent = false;

        // Send 3 redundant UDP bursts to both subnet and global broadcast on ports 9 & 7
        for (int burst = 0; burst < 3; ++burst) {
            for (uint16_t port : ports) {
                if (udp.beginPacket(directedBroadcast, port)) {
                    udp.write(packet, sizeof(packet));
                    if (udp.endPacket()) {
                        anySent = true;
                    }
                }
                if (udp.beginPacket(globalBroadcast, port)) {
                    udp.write(packet, sizeof(packet));
                    if (udp.endPacket()) {
                        anySent = true;
                    }
                }
            }
            delay(60);
            yield();
        }

        return anySent;
    }

    static bool checkPcOnline(const char* ipStr) {
        if (WiFi.status() != WL_CONNECTED || !AppConfig::isValidIpv4(ipStr)) {
            return false;
        }

        IPAddress targetIp;
        if (!targetIp.fromString(ipStr)) {
            return false;
        }

        const uint16_t probePorts[3] = {445, 135, 3389};
        WiFiClient probe;
        probe.setTimeout(350);

        for (uint16_t port : probePorts) {
            unsigned long t0 = millis();
            bool connected = probe.connect(targetIp, port);
            unsigned long dt = millis() - t0;
            probe.stop();
            yield();

            if (connected) {
                return true;
            }
            // Fast LAN TCP RST (<120ms) confirms the host IP stack is up even if firewall refuses the port
            if (dt < 120) {
                return true;
            }
        }

        return false;
    }
};
