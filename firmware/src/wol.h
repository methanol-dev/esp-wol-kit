// C:\Users\meth\Desktop\esp-wol-kit\firmware\src\wol.h
#pragma once

#include <Arduino.h>
#include <ESP8266WiFi.h>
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

        WiFiUDP udp;
        bool anySent = false;

        // Send 3 redundant UDP bursts to both subnet and global broadcast on port 9
        for (int burst = 0; burst < 3; ++burst) {
            if (udp.beginPacket(directedBroadcast, 9)) {
                udp.write(packet, sizeof(packet));
                if (udp.endPacket()) {
                    anySent = true;
                }
            }
            if (udp.beginPacket(globalBroadcast, 9)) {
                udp.write(packet, sizeof(packet));
                if (udp.endPacket()) {
                    anySent = true;
                }
            }
            delay(80);
            yield();
        }

        return anySent;
    }
};
