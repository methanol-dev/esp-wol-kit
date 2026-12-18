import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import "./styles.css";

interface ComPortInfo {
  port_name: string;
  label: string;
  vid: number | null;
  pid: number | null;
  is_esp_likely: boolean;
}

interface NetworkAdapterInfo {
  name: string;
  description: string;
  mac: string;
  adapter_type: "ethernet" | "wifi" | "other";
  is_up: boolean;
  recommended: boolean;
  ip: string;
}

interface BotVerifyResult {
  id: number;
  username: string;
  first_name: string;
}

interface ChatIdResult {
  chat_id: string;
  username: string;
  first_name: string;
}

interface ProvisionResult {
  ok: boolean;
  ip: string;
  rssi: number;
  bot: string;
  mac: string;
}

interface WolCheckResult {
  fast_startup_enabled: boolean | null;
  has_usb_serial_driver: boolean;
  driver_details: string;
  adapter_name: string;
}

interface WolFixResult {
  ok: boolean;
  message: string;
  details: string[];
}

interface ProgressEvent {
  percent: number;
  stage: string;
}

const MAC_REGEX = /^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$/;

const state = {
  step: 1 as 1 | 2 | 3,
  ports: [] as ComPortInfo[],
  selectedPort: "",
  adapters: [] as NetworkAdapterInfo[],
  selectedAdapterName: "",
  manualMacMode: false,
  mac: "",
  pcName: "My PC",
  ssid: "",
  pass: "",
  showPass: false,
  botToken: "",
  botUsername: "",
  botVerifyError: "",
  verifyingBot: false,
  chatId: "",
  pollingChatId: false,
  pollStatusMsg: "",
  flashing: false,
  progressPercent: 0,
  progressStage: "",
  logs: [] as string[],
  flashError: "",
  provisionResult: null as ProvisionResult | null,
  showWolModal: false,
  wolCheck: null as WolCheckResult | null,
  wolFixResult: null as WolFixResult | null,
  wolFixError: "",
  applyingWolFix: false,
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeMac(raw: string): string {
  return raw.trim().replace(/-/g, ":").toUpperCase();
}

function isStep1Valid(): boolean {
  return state.selectedPort.length > 0 && MAC_REGEX.test(state.mac.trim());
}

function isStep2Valid(): boolean {
  return (
    state.ssid.trim().length > 0 &&
    state.botToken.trim().length > 10 &&
    state.chatId.trim().length > 0
  );
}

async function refreshHardware() {
  try {
    const [ports, adapters, currentSsid] = await Promise.all([
      invoke<ComPortInfo[]>("list_com_ports"),
      invoke<NetworkAdapterInfo[]>("list_network_adapters"),
      invoke<string | null>("get_current_wifi_ssid"),
    ]);

    state.ports = ports;
    if (
      !state.selectedPort ||
      !ports.some((p) => p.port_name === state.selectedPort)
    ) {
      const preferred = ports.find((p) => p.is_esp_likely) ?? ports[0];
      state.selectedPort = preferred ? preferred.port_name : "";
    }

    state.adapters = adapters;
    if (!state.manualMacMode && adapters.length > 0) {
      const existing = adapters.find(
        (a) => a.name === state.selectedAdapterName
      );
      const picked = existing ?? adapters.find((a) => a.recommended) ?? adapters[0];
      state.selectedAdapterName = picked.name;
      state.mac = picked.mac;
    }

    if (!state.ssid && currentSsid) {
      state.ssid = currentSsid;
    }
  } catch (err) {
    state.logs.push(`[UI] Loi quet thiet bi: ${String(err)}`);
  }
  render();
}

async function verifyToken() {
  const token = state.botToken.trim();
  if (!token) return;
  state.verifyingBot = true;
  state.botVerifyError = "";
  state.botUsername = "";
  render();
  try {
    const res = await invoke<BotVerifyResult>("verify_bot_token", { token });
    state.botUsername = `@${res.username}`;
  } catch (err) {
    state.botVerifyError = String(err);
  } finally {
    state.verifyingBot = false;
    render();
  }
}

async function startPollChatId() {
  const token = state.botToken.trim();
  if (!token) {
    state.pollStatusMsg = "Nhap Bot Token truoc roi moi bat Chat ID.";
    render();
    return;
  }
  state.pollingChatId = true;
  state.pollStatusMsg =
    "Dang cho ban mo Telegram va nhan nut Start (/start) cho bot...";
  render();

  try {
    const res = await invoke<ChatIdResult>("start_poll_chat_id", { token });
    state.chatId = res.chat_id;
    const who = res.username ? `@${res.username}` : res.first_name;
    state.pollStatusMsg = `Da bat duoc Chat ID: ${res.chat_id} (${who})`;
  } catch (err) {
    state.pollStatusMsg = String(err);
  } finally {
    state.pollingChatId = false;
    render();
  }
}

async function cancelPollChatId() {
  await invoke("cancel_poll_chat_id");
  state.pollingChatId = false;
  state.pollStatusMsg = "Da dung cho Chat ID.";
  render();
}

async function runProvision(withFlash: boolean) {
  state.flashing = true;
  state.progressPercent = withFlash ? 2 : 68;
  state.progressStage = withFlash
    ? "Dang chuan bi nap Firmware..."
    : "Dang ket noi ESP...";
  state.logs = [];
  state.flashError = "";
  state.provisionResult = null;
  render();

  const payload = {
    portName: state.selectedPort,
    config: {
      ssid: state.ssid.trim(),
      pass: state.pass,
      mac: normalizeMac(state.mac),
      pc_name: state.pcName.trim() || "My PC",
      bot_token: state.botToken.trim(),
      chat_id: state.chatId.trim(),
    },
  };

  try {
    const cmd = withFlash ? "flash_and_configure" : "configure_only";
    const res = await invoke<ProvisionResult>(cmd, payload);
    state.provisionResult = res;
    state.progressPercent = 100;
    state.progressStage = "Hoan tat!";
  } catch (err) {
    state.flashError = String(err);
  } finally {
    state.flashing = false;
    render();
  }
}

async function openWolModal() {
  state.showWolModal = true;
  state.wolFixResult = null;
  state.wolFixError = "";
  render();
  try {
    state.wolCheck = await invoke<WolCheckResult>("check_windows_wol", {
      adapterName: state.selectedAdapterName || "",
    });
  } catch (err) {
    state.wolFixError = String(err);
  }
  render();
}

async function applyWolFix() {
  state.applyingWolFix = true;
  state.wolFixError = "";
  state.wolFixResult = null;
  render();
  try {
    state.wolFixResult = await invoke<WolFixResult>(
      "apply_windows_wol_elevated",
      {
        adapterName: state.selectedAdapterName || "",
      }
    );
    state.wolCheck = await invoke<WolCheckResult>("check_windows_wol", {
      adapterName: state.selectedAdapterName || "",
    });
  } catch (err) {
    state.wolFixError = String(err);
  } finally {
    state.applyingWolFix = false;
    render();
  }
}

function renderStep1(): string {
  const hasEsp = state.ports.some((p) => p.is_esp_likely);
  const selectedAdapter = state.adapters.find(
    (a) => a.name === state.selectedAdapterName
  );
  const macValid = MAC_REGEX.test(state.mac.trim());

  return `
    <h2 class="section-title">1. Cam mach ESP8266 & Chon PC muc tieu</h2>

    <div class="field">
      <label>
        <span>Cong COM cua ESP8266</span>
        ${
          state.ports.length > 0
            ? hasEsp
              ? `<span class="badge badge-ok">Da nhan mach ESP</span>`
              : `<span class="badge badge-warn">Kiem tra lai cong COM</span>`
            : `<span class="badge badge-err">Chua thay cong COM</span>`
        }
      </label>
      <div class="row">
        <select id="comSelect">
          ${
            state.ports.length === 0
              ? `<option value="">-- Chua phat hien cong COM nao --</option>`
              : state.ports
                  .map(
                    (p) =>
                      `<option value="${escapeHtml(p.port_name)}" ${
                        p.port_name === state.selectedPort ? "selected" : ""
                      }>${escapeHtml(p.label)}</option>`
                  )
                  .join("")
          }
        </select>
        <button class="btn-secondary btn-sm" id="btnRefreshHw">Quet lai</button>
      </div>
    </div>

    ${
      state.ports.length === 0
        ? `<div class="alert alert-warn">Khong thay cong COM? Hay dung cap USB truyen du lieu (khong dung cap sac thuan) hoac cai driver <b>CH340</b> / <b>CP2102</b>.</div>`
        : ""
    }

    <div class="field">
      <label>
        <span>Card mang PC can bat tu xa (MAC Address)</span>
        ${
          macValid
            ? `<span class="badge badge-ok">${escapeHtml(normalizeMac(state.mac))}</span>`
            : `<span class="badge badge-err">MAC khong hop le</span>`
        }
      </label>
      ${
        !state.manualMacMode && state.adapters.length > 0
          ? `<select id="adapterSelect">
              ${state.adapters
                .map(
                  (a) =>
                    `<option value="${escapeHtml(a.name)}" ${
                      a.name === state.selectedAdapterName ? "selected" : ""
                    }>[${a.adapter_type.toUpperCase()}${
                      a.is_up ? " - Online" : ""
                    }] ${escapeHtml(a.name)} — ${escapeHtml(a.mac)}${
                      a.recommended ? " (Khuyen dung)" : ""
                    }</option>`
                )
                .join("")}
            </select>`
          : `<input id="manualMacInput" value="${escapeHtml(
              state.mac
            )}" placeholder="AA:BB:CC:DD:EE:FF" maxlength="17" />`
      }
      <label class="checkbox-row">
        <input type="checkbox" id="chkManualMac" ${
          state.manualMacMode ? "checked" : ""
        } />
        <span>Tu nhap dia chi MAC thu cong (de nap ho cho PC khac)</span>
      </label>
    </div>

    ${
      !state.manualMacMode &&
      selectedAdapter &&
      selectedAdapter.adapter_type !== "ethernet"
        ? `<div class="alert alert-warn">Canh bao: Card dang chon la <b>Wi-Fi</b>. Da so PC chi ho tro Wake-on-LAN qua <b>mang day (Ethernet)</b>.</div>`
        : ""
    }

    <div class="field">
      <label><span>Ten hien thi cua PC (tren nut bam Telegram)</span></label>
      <input id="pcNameInput" value="${escapeHtml(
        state.pcName
      )}" maxlength="32" placeholder="VD: PC Nha" />
    </div>

    <div class="footer-nav">
      <button class="btn-ghost" id="btnOpenWolModal">Kiem tra & Tu bat WOL Windows</button>
      <button class="btn-primary" id="btnNext1" ${
        isStep1Valid() ? "" : "disabled"
      }>Tiep theo: WiFi & Telegram →</button>
    </div>
  `;
}

function renderStep2(): string {
  return `
    <h2 class="section-title">2. Cau hinh WiFi 2.4GHz & Telegram Bot</h2>

    <div class="alert alert-warn">
      <b>Bat buoc:</b> ESP8266 chi bat duoc WiFi bang tan <b>2.4GHz</b> (khong ho tro 5GHz).
    </div>

    <div class="field">
      <label><span>Ten WiFi (SSID 2.4GHz)</span></label>
      <input id="ssidInput" value="${escapeHtml(
        state.ssid
      )}" maxlength="64" placeholder="Nhap ten WiFi nha ban" />
    </div>

    <div class="field">
      <label><span>Mat khau WiFi</span></label>
      <div class="row">
        <input id="passInput" type="${
          state.showPass ? "text" : "password"
        }" value="${escapeHtml(state.pass)}" maxlength="64" placeholder="Nhap mat khau WiFi" />
        <button class="btn-secondary btn-sm" id="btnTogglePass">${
          state.showPass ? "An" : "Hien"
        }</button>
      </div>
    </div>

    <details>
      <summary>Chua co Bot Token? Xem huong dan tao bot Telegram trong 30 giay</summary>
      <ol style="margin:8px 0 0;padding-left:18px;line-height:1.6;color:#cbd5e1">
        <li>Mo Telegram, tim <b>@BotFather</b> va nhan <b>Start</b>.</li>
        <li>Gui lenh <code>/newbot</code>, dat ten bot (ket thuc bang chu <code>bot</code>).</li>
        <li>Copy doan <b>Token</b> co dang <code>123456789:AAH...</code> dan vao o ben duoi.</li>
      </ol>
    </details>

    <div class="field">
      <label>
        <span>Telegram Bot Token</span>
        ${
          state.botUsername
            ? `<span class="badge badge-ok">Hop le: ${escapeHtml(
                state.botUsername
              )}</span>`
            : state.botVerifyError
            ? `<span class="badge badge-err">Token loi</span>`
            : ""
        }
      </label>
      <div class="row">
        <input id="tokenInput" value="${escapeHtml(
          state.botToken
        )}" maxlength="95" placeholder="123456789:AAH..." />
        <button class="btn-secondary btn-sm" id="btnVerifyToken" ${
          state.verifyingBot ? "disabled" : ""
        }>${state.verifyingBot ? "Dang check..." : "Kiem tra"}</button>
      </div>
      ${
        state.botVerifyError
          ? `<div style="color:#f87171;font-size:12px;margin-top:4px">${escapeHtml(
              state.botVerifyError
            )}</div>`
          : ""
      }
    </div>

    <div class="field">
      <label>
        <span>Telegram Chat ID (Chi dinh dung tai khoan cua ban)</span>
      </label>
      <div class="row">
        <input id="chatIdInput" value="${escapeHtml(
          state.chatId
        )}" maxlength="23" placeholder="Bam nut ben phai de tu bat" />
        ${
          state.pollingChatId
            ? `<button class="btn-secondary btn-sm" id="btnCancelPoll">Huy cho</button>`
            : `<button class="btn-primary btn-sm" id="btnPollChatId">Tu bat Chat ID</button>`
        }
      </div>
      ${
        state.pollStatusMsg
          ? `<div class="alert ${
              state.chatId ? "alert-info" : "alert-warn"
            }" style="margin-top:8px;margin-bottom:0">${escapeHtml(
              state.pollStatusMsg
            )}</div>`
          : ""
      }
    </div>

    <div class="footer-nav">
      <button class="btn-secondary" id="btnBack2">← Quay lai</button>
      <button class="btn-primary" id="btnNext2" ${
        isStep2Valid() ? "" : "disabled"
      }>Tiep theo: Nap & Kiem tra →</button>
    </div>
  `;
}

function renderStep3(): string {
  return `
    <h2 class="section-title">3. Nap Firmware & Kiem tra ket noi</h2>

    <div class="summary-grid">
      <div class="summary-key">Cong COM</div>
      <div class="summary-val">${escapeHtml(state.selectedPort)}</div>
      <div class="summary-key">PC / MAC</div>
      <div class="summary-val">${escapeHtml(state.pcName)} (${escapeHtml(
    normalizeMac(state.mac)
  )})</div>
      <div class="summary-key">WiFi 2.4GHz</div>
      <div class="summary-val">${escapeHtml(state.ssid)}</div>
      <div class="summary-key">Telegram Bot</div>
      <div class="summary-val">${escapeHtml(
        state.botUsername || "(Chua xac thuc truoc)"
      )} — Chat ID: ${escapeHtml(state.chatId)}</div>
    </div>

    <div class="row">
      <button class="btn-primary" style="flex:2" id="btnFlashAndConfig" ${
        state.flashing ? "disabled" : ""
      }>Nap Firmware moi + Cau hinh</button>
      <button class="btn-secondary" style="flex:1" id="btnConfigOnly" ${
        state.flashing ? "disabled" : ""
      }>Chi cap nhat Cau hinh (2s)</button>
    </div>

    ${
      state.flashing || state.progressPercent > 0
        ? `
      <div class="progress-wrap">
        <div class="progress-stage">
          <span>${escapeHtml(state.progressStage)}</span>
          <span>${state.progressPercent}%</span>
        </div>
        <div class="progress-bar-bg">
          <div class="progress-bar-fill" style="width:${
            state.progressPercent
          }%"></div>
        </div>
      </div>`
        : ""
    }

    ${
      state.flashError
        ? `<div class="alert alert-danger" style="margin-top:14px"><b>Loi:</b> ${escapeHtml(
            state.flashError
          )}</div>`
        : ""
    }

    ${
      state.provisionResult
        ? `<div class="alert alert-success" style="margin-top:14px">
            <b>Thanh cong!</b> ESP8266 da online tai IP <code>${escapeHtml(
              state.provisionResult.ip
            )}</code> (${state.provisionResult.rssi} dBm) va da gui tin nhan kem nut bam ve <b>${escapeHtml(
            state.provisionResult.bot
          )}</b>.<br/>
            <span style="opacity:0.9">Meo: Sau nay doi WiFi khong can thao mach — chi can nhan giu nut <b>FLASH</b> tren ESP 5 giay roi dung dien thoai ket noi WiFi <code>ESP-WOL-Setup-XXXX</code>.</span>
          </div>`
        : ""
    }

    ${
      state.logs.length > 0
        ? `<div class="log-box">${escapeHtml(state.logs.join("\n"))}</div>`
        : ""
    }

    <div class="footer-nav">
      <button class="btn-secondary" id="btnBack3" ${
        state.flashing ? "disabled" : ""
      }>← Sua cau hinh</button>
      <div></div>
    </div>
  `;
}

function renderWolModal(): string {
  if (!state.showWolModal) return "";
  const chk = state.wolCheck;
  return `
    <div class="modal-backdrop">
      <div class="modal-card">
        <h3 style="margin:0 0 8px">Kiem tra & Bat Wake-on-LAN Windows</h3>
        <p style="margin:0 0 12px;font-size:12.5px;color:#94a3b8">
          90% truong hop WOL khong chay la do Windows bat Fast Startup hoac tat Wake on Magic Packet tren card mang.
        </p>

        ${
          chk
            ? `
          <div class="alert ${
            chk.fast_startup_enabled === false ? "alert-success" : "alert-warn"
          }">
            <b>Fast Startup:</b> ${
              chk.fast_startup_enabled === true
                ? "Dang BAT (can tat de WOL hoat dong sau khi Shutdown)"
                : chk.fast_startup_enabled === false
                ? "Da TAT (Tot)"
                : "Khong doc duoc trang thai"
            }<br/>
            <b>Driver USB-Serial:</b> ${escapeHtml(chk.driver_details)}<br/>
            <b>Card mang dang chon:</b> ${escapeHtml(
              chk.adapter_name || "(Chua chon)"
            )}
          </div>`
            : `<div class="alert alert-info">Dang kiem tra he thong...</div>`
        }

        ${
          state.wolFixResult
            ? `<div class="alert alert-success">
                <b>${escapeHtml(state.wolFixResult.message)}</b>
                <ul style="margin:6px 0 0;padding-left:18px">
                  ${state.wolFixResult.details
                    .map((d) => `<li>${escapeHtml(d)}</li>`)
                    .join("")}
                </ul>
              </div>`
            : ""
        }

        ${
          state.wolFixError
            ? `<div class="alert alert-danger">${escapeHtml(
                state.wolFixError
              )}</div>`
            : ""
        }

        <div class="alert alert-info" style="font-size:12px">
          <b>Luu y BIOS/UEFI:</b> Nho bat <i>Wake on LAN / Power On By PCI-E</i> trong BIOS va tat <i>ErP Ready</i> de cong LAN van co dien khi tat may.
        </div>

        <div class="row" style="justify-content:flex-end;margin-top:14px">
          <button class="btn-secondary" id="btnCloseWolModal">Dong</button>
          <button class="btn-primary" id="btnApplyWolFix" ${
            state.applyingWolFix ? "disabled" : ""
          }>${
    state.applyingWolFix
      ? "Dang xin quyen Admin..."
      : "Tu dong bat WOL & Tat Fast Startup (Admin)"
  }</button>
        </div>
      </div>
    </div>
  `;
}

function render() {
  const app = document.querySelector<HTMLDivElement>("#app")!;
  app.innerHTML = `
    <div class="shell">
      <div class="header">
        <div>
          <h1 class="title">ESP8266 Telegram WOL Flasher</h1>
          <p class="subtitle">Nap firmware, tu bat MAC PC va cau hinh Bot Telegram trong 3 buoc</p>
        </div>
        <span class="badge badge-ok">v1.0.0</span>
      </div>

      <div class="steps">
        <div class="step-pill ${state.step === 1 ? "active" : isStep1Valid() ? "done" : ""}" data-step="1">
          <div class="step-num">1</div>
          <div class="step-label">Cam ESP & MAC</div>
        </div>
        <div class="step-pill ${state.step === 2 ? "active" : isStep2Valid() ? "done" : ""}" data-step="2">
          <div class="step-num">2</div>
          <div class="step-label">WiFi & Telegram</div>
        </div>
        <div class="step-pill ${state.step === 3 ? "active" : state.provisionResult ? "done" : ""}" data-step="3">
          <div class="step-num">3</div>
          <div class="step-label">Nap & Kiem tra</div>
        </div>
      </div>

      <div class="card">
        ${
          state.step === 1
            ? renderStep1()
            : state.step === 2
            ? renderStep2()
            : renderStep3()
        }
      </div>
    </div>
    ${renderWolModal()}
  `;

  bindEvents();
}

function bindEvents() {
  document.querySelectorAll<HTMLElement>(".step-pill").forEach((el) => {
    el.addEventListener("click", () => {
      if (state.flashing) return;
      const target = Number(el.dataset.step) as 1 | 2 | 3;
      if (target === 2 && !isStep1Valid()) return;
      if (target === 3 && (!isStep1Valid() || !isStep2Valid())) return;
      state.step = target;
      render();
    });
  });

  document
    .querySelector<HTMLSelectElement>("#comSelect")
    ?.addEventListener("change", (e) => {
      state.selectedPort = (e.target as HTMLSelectElement).value;
      render();
    });

  document
    .querySelector("#btnRefreshHw")
    ?.addEventListener("click", refreshHardware);

  document
    .querySelector<HTMLSelectElement>("#adapterSelect")
    ?.addEventListener("change", (e) => {
      const name = (e.target as HTMLSelectElement).value;
      state.selectedAdapterName = name;
      const found = state.adapters.find((a) => a.name === name);
      if (found) state.mac = found.mac;
      render();
    });

  document
    .querySelector<HTMLInputElement>("#chkManualMac")
    ?.addEventListener("change", (e) => {
      state.manualMacMode = (e.target as HTMLInputElement).checked;
      if (!state.manualMacMode) {
        const found = state.adapters.find(
          (a) => a.name === state.selectedAdapterName
        );
        if (found) state.mac = found.mac;
      }
      render();
    });

  document
    .querySelector<HTMLInputElement>("#manualMacInput")
    ?.addEventListener("input", (e) => {
      state.mac = (e.target as HTMLInputElement).value;
      const btn = document.querySelector<HTMLButtonElement>("#btnNext1");
      if (btn) btn.disabled = !isStep1Valid();
    });

  document
    .querySelector<HTMLInputElement>("#pcNameInput")
    ?.addEventListener("input", (e) => {
      state.pcName = (e.target as HTMLInputElement).value;
    });

  document
    .querySelector("#btnOpenWolModal")
    ?.addEventListener("click", openWolModal);
  document.querySelector("#btnCloseWolModal")?.addEventListener("click", () => {
    state.showWolModal = false;
    render();
  });
  document
    .querySelector("#btnApplyWolFix")
    ?.addEventListener("click", applyWolFix);

  document.querySelector("#btnNext1")?.addEventListener("click", () => {
    if (!isStep1Valid()) return;
    state.step = 2;
    render();
  });

  document
    .querySelector<HTMLInputElement>("#ssidInput")
    ?.addEventListener("input", (e) => {
      state.ssid = (e.target as HTMLInputElement).value;
      const btn = document.querySelector<HTMLButtonElement>("#btnNext2");
      if (btn) btn.disabled = !isStep2Valid();
    });

  document
    .querySelector<HTMLInputElement>("#passInput")
    ?.addEventListener("input", (e) => {
      state.pass = (e.target as HTMLInputElement).value;
    });

  document.querySelector("#btnTogglePass")?.addEventListener("click", () => {
    state.showPass = !state.showPass;
    render();
  });

  document
    .querySelector<HTMLInputElement>("#tokenInput")
    ?.addEventListener("input", (e) => {
      state.botToken = (e.target as HTMLInputElement).value;
      state.botUsername = "";
      state.botVerifyError = "";
      const btn = document.querySelector<HTMLButtonElement>("#btnNext2");
      if (btn) btn.disabled = !isStep2Valid();
    });

  document
    .querySelector("#btnVerifyToken")
    ?.addEventListener("click", verifyToken);

  document
    .querySelector<HTMLInputElement>("#chatIdInput")
    ?.addEventListener("input", (e) => {
      state.chatId = (e.target as HTMLInputElement).value;
      const btn = document.querySelector<HTMLButtonElement>("#btnNext2");
      if (btn) btn.disabled = !isStep2Valid();
    });

  document
    .querySelector("#btnPollChatId")
    ?.addEventListener("click", startPollChatId);
  document
    .querySelector("#btnCancelPoll")
    ?.addEventListener("click", cancelPollChatId);

  document.querySelector("#btnBack2")?.addEventListener("click", () => {
    state.step = 1;
    render();
  });
  document.querySelector("#btnNext2")?.addEventListener("click", () => {
    if (!isStep2Valid()) return;
    state.step = 3;
    render();
  });

  document
    .querySelector("#btnFlashAndConfig")
    ?.addEventListener("click", () => runProvision(true));
  document
    .querySelector("#btnConfigOnly")
    ?.addEventListener("click", () => runProvision(false));
  document.querySelector("#btnBack3")?.addEventListener("click", () => {
    state.step = 2;
    render();
  });
}

async function init() {
  await listen<ProgressEvent>("flash-progress", (event) => {
    state.progressPercent = event.payload.percent;
    state.progressStage = event.payload.stage;
    render();
  });

  await listen<string>("serial-log", (event) => {
    state.logs.push(event.payload);
    if (state.logs.length > 200) {
      state.logs.shift();
    }
    const logEl = document.querySelector<HTMLElement>(".log-box");
    if (logEl) {
      logEl.textContent = state.logs.join("\n");
      logEl.scrollTop = logEl.scrollHeight;
    } else {
      render();
    }
  });

  render();
  await refreshHardware();
}

init();
