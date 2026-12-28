export interface MacParseResult {
  ok: boolean;
  error?: "empty" | "invalid_chars" | "invalid_length";
  bytes: number[];
  colon: string;
  hyphen: string;
  bare: string;
  cisco: string;
  cArray: string;
  isBroadcast: boolean;
  isMulticast: boolean;
}

export function parseMac(raw: string): MacParseResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "empty",
      bytes: [],
      colon: "",
      hyphen: "",
      bare: "",
      cisco: "",
      cArray: "",
      isBroadcast: false,
      isMulticast: false,
    };
  }
  const stripped = trimmed.replace(/[:.\-\s]/g, "");
  if (!/^[0-9a-fA-F]+$/.test(stripped)) {
    return {
      ok: false,
      error: "invalid_chars",
      bytes: [],
      colon: "",
      hyphen: "",
      bare: "",
      cisco: "",
      cArray: "",
      isBroadcast: false,
      isMulticast: false,
    };
  }
  if (stripped.length !== 12) {
    return {
      ok: false,
      error: "invalid_length",
      bytes: [],
      colon: "",
      hyphen: "",
      bare: "",
      cisco: "",
      cArray: "",
      isBroadcast: false,
      isMulticast: false,
    };
  }
  const upper = stripped.toUpperCase();
  const pairs: string[] = [];
  const bytes: number[] = [];
  for (let i = 0; i < 12; i += 2) {
    const p = upper.slice(i, i + 2);
    pairs.push(p);
    bytes.push(parseInt(p, 16));
  }
  const lower = stripped.toLowerCase();
  const isBroadcast = bytes.every((b) => b === 0xff);
  const isMulticast = !isBroadcast && (bytes[0] & 1) === 1;
  return {
    ok: true,
    bytes,
    colon: pairs.join(":"),
    hyphen: pairs.join("-"),
    bare: upper,
    cisco: `${lower.slice(0, 4)}.${lower.slice(4, 8)}.${lower.slice(8, 12)}`,
    cArray: `const uint8_t TARGET_MAC[6] = { ${pairs.map((p) => `0x${p}`).join(", ")} };`,
    isBroadcast,
    isMulticast,
  };
}

export interface SubnetResult {
  ok: boolean;
  network: string;
  broadcast: string;
  firstHost: string;
  lastHost: string;
  mask: string;
  cidr: number;
  hostCount: number;
}

function ipToInt(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    num = ((num << 8) | n) >>> 0;
  }
  return num;
}

function intToIp(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

export function calcSubnet(ipRaw: string, cidrOrMask: string): SubnetResult {
  const ipInt = ipToInt(ipRaw);
  const empty: SubnetResult = {
    ok: false,
    network: "",
    broadcast: "",
    firstHost: "",
    lastHost: "",
    mask: "",
    cidr: 24,
    hostCount: 0,
  };
  if (ipInt === null) return empty;

  let cidr = 24;
  let maskInt = 0xffffff00;
  const trimmed = cidrOrMask.trim().replace(/^\//, "");
  if (/^\d{1,2}$/.test(trimmed)) {
    const parsedCidr = Number(trimmed);
    if (parsedCidr < 0 || parsedCidr > 32) return empty;
    cidr = parsedCidr;
    maskInt = cidr === 0 ? 0 : (0xffffffff << (32 - cidr)) >>> 0;
  } else {
    const parsedMask = ipToInt(trimmed);
    if (parsedMask === null) return empty;
    const inv = (~parsedMask) >>> 0;
    if ((inv & (inv + 1)) !== 0) return empty;
    maskInt = parsedMask;
    cidr = 32 - Math.clz32(inv === 0 ? 0 : inv);
    if (inv === 0) cidr = 32;
    else {
      let count = 0;
      let tmp = maskInt;
      while (tmp !== 0) {
        count += tmp & 1;
        tmp >>>= 1;
      }
      cidr = count;
    }
  }

  const netInt = (ipInt & maskInt) >>> 0;
  const bcastInt = (netInt | (~maskInt >>> 0)) >>> 0;
  const hostCount = cidr >= 31 ? (cidr === 32 ? 1 : 2) : Math.max(0, 2 ** (32 - cidr) - 2);
  const firstHost = cidr >= 31 ? intToIp(netInt) : intToIp((netInt + 1) >>> 0);
  const lastHost = cidr >= 31 ? intToIp(bcastInt) : intToIp((bcastInt - 1) >>> 0);

  return {
    ok: true,
    network: intToIp(netInt),
    broadcast: intToIp(bcastInt),
    firstHost,
    lastHost,
    mask: intToIp(maskInt),
    cidr,
    hostCount,
  };
}

export function buildMagicPacketBytes(macBytes: number[]): Uint8Array {
  const pkt = new Uint8Array(102);
  pkt.fill(0xff, 0, 6);
  for (let i = 0; i < 16; i++) {
    pkt.set(macBytes, 6 + i * 6);
  }
  return pkt;
}

export function buildWindowsBat(macColon: string, broadcast: string, port: number): string {
  return [
    "@echo off",
    `:: Wake-on-LAN Magic Packet sender -> ${macColon} via ${broadcast}:${port}`,
    `set "MAC=${macColon}"`,
    `set "BCAST=${broadcast}"`,
    `set "PORT=${port}"`,
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "$m='%MAC%' -replace '[:.\\-\\s]',''; $b=0..5|ForEach-Object{[Convert]::ToByte($m.Substring($_*2,2),16)}; $p=([byte[]](,0xFF*6))+($b*16); $u=New-Object Net.Sockets.UdpClient; $u.EnableBroadcast=$true; $ep=New-Object Net.IPEndPoint([Net.IPAddress]::Parse('%BCAST%'),%PORT%); [void]$u.Send($p,$p.Length,$ep); $u.Close(); Write-Host 'Magic Packet sent to %MAC% via %BCAST%:%PORT%'"`,
    "pause",
  ].join("\r\n");
}

export function buildPowerShellScript(macColon: string, broadcast: string, port: number): string {
  return [
    `# Save as wake-pc.ps1 (Target: ${macColon}, ${broadcast}:${port})`,
    `param([string]$Mac = "${macColon}", [string]$Broadcast = "${broadcast}", [int]$Port = ${port})`,
    `$clean = $Mac -replace '[:.\\-\\s]', ''`,
    `$macBytes = 0..5 | ForEach-Object { [Convert]::ToByte($clean.Substring($_ * 2, 2), 16) }`,
    `$packet = [byte[]](,0xFF * 6) + ($macBytes * 16)`,
    `$udp = [System.Net.Sockets.UdpClient]::new()`,
    `$udp.EnableBroadcast = $true`,
    `$ep = [System.Net.IPEndPoint]::new([System.Net.IPAddress]::Parse($Broadcast), $Port)`,
    `[void]$udp.Send($packet, $packet.Length, $ep)`,
    `$udp.Close()`,
    `Write-Host "Sent 102-byte Magic Packet to $Mac via $Broadcast:$Port" -ForegroundColor Green`,
  ].join("\n");
}

export function buildLinuxScript(macColon: string, broadcast: string, port: number): string {
  const bare = macColon.replace(/:/g, "");
  return [
    `# Option 1: wakeonlan (Debian/Ubuntu: sudo apt install wakeonlan)`,
    `wakeonlan -i ${broadcast} -p ${port} ${macColon}`,
    "",
    `# Option 2: etherwake (replace eth0 with your LAN NIC)`,
    `sudo etherwake -i eth0 ${macColon}`,
    "",
    `# Option 3: zero-dependency Python 3 (Linux / macOS / BSD)`,
    `python3 -c 'import socket; m=bytes.fromhex("${bare}"); s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); s.setsockopt(socket.SOL_SOCKET,socket.SO_BROADCAST,1); s.sendto(b"\\xff"*6+m*16,("${broadcast}",${port})); s.close(); print("Magic Packet sent")'`,
  ].join("\n");
}

export function buildEsp8266Snippet(macBytes: number[], broadcast: string, port: number): string {
  const hexArr = macBytes.map((b) => `0x${b.toString(16).toUpperCase().padStart(2, "0")}`).join(", ");
  const octets = broadcast.split(".").join(", ");
  return [
    `#include <ESP8266WiFi.h>`,
    `#include <WiFiUdp.h>`,
    "",
    `const uint8_t TARGET_MAC[6] = { ${hexArr} };`,
    `const IPAddress BROADCAST_IP(${octets});`,
    `const uint16_t WOL_PORT = ${port};`,
    `WiFiUDP udp;`,
    "",
    `void sendMagicPacket() {`,
    `  uint8_t packet[102];`,
    `  memset(packet, 0xFF, 6);`,
    `  for (int i = 0; i < 16; i++) {`,
    `    memcpy(packet + 6 + (i * 6), TARGET_MAC, 6);`,
    `  }`,
    `  for (int burst = 0; burst < 3; burst++) {`,
    `    udp.beginPacket(BROADCAST_IP, WOL_PORT);`,
    `    udp.write(packet, sizeof(packet));`,
    `    udp.endPacket();`,
    `    delay(60);`,
    `  }`,
    `}`,
  ].join("\n");
}
