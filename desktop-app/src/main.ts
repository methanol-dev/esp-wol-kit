import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Lang, detectInitialLang, saveLang, translations } from "./i18n";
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

interface DeviceConfigResult {
  ssid: string;
  mac: string;
  pc_name: string;
  pc_ip: string;
  chat_id: string;
  api_base: string;
  lang: string;
  has_pass: boolean;
  has_token: boolean;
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

type PollStatusType = "" | "need_token" | "waiting" | "found" | "cancelled" | "error";

const MAC_REGEX = /^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$/;
const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;
const BOT_TOKEN_REGEX = /^\d{1,16}:[A-Za-z0-9_-]{15,75}$/;
const CHAT_ID_REGEX = /^-?[1-9]\d{0,21}$/;
const APP_VERSION = "1.3.0";
const DEFAULT_API_BASE = "https://api.telegram.org";

let verifyGeneration = 0;
let pollGeneration = 0;

const state = {
  lang: detectInitialLang() as Lang,
  step: 1 as 1 | 2 | 3,
  ports: [] as ComPortInfo[],
  selectedPort: "",
  adapters: [] as NetworkAdapterInfo[],
  selectedAdapterName: "",
  manualMacMode: false,
  mac: "",
  pcIp: "",
  pcIpEdited: false,
  pcName: "My PC",
  ssid: "",
  pass: "",
  showPass: false,
  botToken: "",
  apiBase: "",
  botUsername: "",
  botVerifyError: "",
  verifyingBot: false,
  chatId: "",
  pollingChatId: false,
  pollStatusType: "" as PollStatusType,
  pollWho: "",
  pollError: "",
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
  deviceHasPass: false,
  deviceHasToken: false,
  loadedChatId: "",
  loadedApiBase: DEFAULT_API_BASE,
  readingConfig: false,
  readConfigMsg: "",
  readConfigError: "",
  showResetModal: false,
  resettingDevice: false,
  resetError: "",
  resetSuccess: "",
};

function t() {
  return translations[state.lang];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeMac(raw: string): string {
  return raw.trim().replace(/-/g, ":").toUpperCase();
}

function isStep1Valid(): boolean {
  return state.selectedPort.length > 0 && MAC_REGEX.test(state.mac.trim());
}

function isValidOptionalPcIp(): boolean {
  const ip = state.pcIp.trim();
  return ip.length === 0 || IPV4_REGEX.test(ip);
}

function isValidOptionalApiBase(): boolean {
  const base = state.apiBase.trim().replace(/\/+$/, "");
  if (base.length === 0) return true;
  if (base.length < 12 || base.length >= 96 || !base.startsWith("https://")) {
    return false;
  }
  if (base.includes("..") || /%(?:40|3f|23|2f|5c)/i.test(base)) {
    return false;
  }
  return !/[\s@?#'"\\]/.test(base);
}

function normalizeApiBase(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, "");
  return cleaned.length > 0 ? cleaned : DEFAULT_API_BASE;
}

function needsBotTokenReentry(): boolean {
  if (!state.deviceHasToken) return true;
  if (state.chatId.trim() !== state.loadedChatId.trim()) return true;
  return normalizeApiBase(state.apiBase) !== normalizeApiBase(state.loadedApiBase);
}

function isStep2Valid(): boolean {
  const token = state.botToken.trim();
  const tokenOk =
    token.length > 0 ? BOT_TOKEN_REGEX.test(token) : !needsBotTokenReentry();
  return (
    state.ssid.trim().length > 0 &&
    tokenOk &&
    CHAT_ID_REGEX.test(state.chatId.trim()) &&
    isValidOptionalPcIp() &&
    isValidOptionalApiBase()
  );
}

function getPollStatusText(): string {
  const m = t();
  switch (state.pollStatusType) {
    case "need_token":
      return m.pollNeedToken;
    case "waiting":
      return m.pollWaiting;
    case "found":
      return m.pollFound(state.chatId, state.pollWho);
    case "cancelled":
      return m.pollCancelled;
    case "error":
      return state.pollError;
    default:
      return "";
  }
}

async function setLanguage(next: Lang) {
  if (state.lang === next) return;
  state.lang = next;
  saveLang(next);
  document.title = t().windowTitle;
  render();
  if (state.showWolModal) {
    try {
      state.wolCheck = await invoke<WolCheckResult>("check_windows_wol", {
        adapterName: state.selectedAdapterName || "",
        lang: state.lang,
      });
      render();
    } catch {
      // ignore modal refresh errors
    }
  }
}

async function refreshHardware() {
  try {
    const [ports, adapters, currentSsid] = await Promise.all([
      invoke<ComPortInfo[]>("list_com_ports", { lang: state.lang }),
      invoke<NetworkAdapterInfo[]>("list_network_adapters", { lang: state.lang }),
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
      if (!state.pcIpEdited) {
        state.pcIp = picked.ip || "";
      }
    }

    if (!state.ssid && currentSsid) {
      state.ssid = currentSsid;
    }
  } catch (err) {
    state.logs.push(t().scanHwError(String(err)));
  }
  render();
}

async function verifyToken() {
  const token = state.botToken.trim();
  const apiBase = state.apiBase.trim();
  if (!token) return;
  const gen = ++verifyGeneration;
  state.verifyingBot = true;
  state.botVerifyError = "";
  state.botUsername = "";
  render();
  try {
    const res = await invoke<BotVerifyResult>("verify_bot_token", {
      token,
      apiBase: apiBase || null,
      lang: state.lang,
    });
    if (
      gen !== verifyGeneration ||
      state.botToken.trim() !== token ||
      state.apiBase.trim() !== apiBase
    ) {
      return;
    }
    state.botUsername = `@${res.username}`;
  } catch (err) {
    if (
      gen !== verifyGeneration ||
      state.botToken.trim() !== token ||
      state.apiBase.trim() !== apiBase
    ) {
      return;
    }
    state.botVerifyError = String(err);
  } finally {
    if (gen === verifyGeneration) {
      state.verifyingBot = false;
      render();
    }
  }
}

async function startPollChatId() {
  const token = state.botToken.trim();
  const apiBase = state.apiBase.trim();
  if (!token) {
    state.pollStatusType = "need_token";
    state.pollError = "";
    render();
    return;
  }
  const gen = ++pollGeneration;
  state.pollingChatId = true;
  state.pollStatusType = "waiting";
  state.pollError = "";
  render();

  try {
    const res = await invoke<ChatIdResult>("start_poll_chat_id", {
      token,
      apiBase: apiBase || null,
      lang: state.lang,
    });
    if (
      gen !== pollGeneration ||
      state.botToken.trim() !== token ||
      state.apiBase.trim() !== apiBase
    ) {
      return;
    }
    state.chatId = res.chat_id;
    state.pollWho = res.username ? `@${res.username}` : res.first_name;
    state.pollStatusType = "found";
  } catch (err) {
    if (gen !== pollGeneration) {
      return;
    }
    state.pollStatusType = "error";
    state.pollError = String(err);
  } finally {
    if (gen === pollGeneration) {
      state.pollingChatId = false;
      render();
    }
  }
}

async function cancelPollChatId() {
  pollGeneration++;
  state.pollingChatId = false;
  state.pollStatusType = "cancelled";
  render();
  try {
    await invoke("cancel_poll_chat_id");
  } catch {
    // ignore cancel errors
  }
}

async function runProvision(withFlash: boolean) {
  const m = t();
  state.flashing = true;
  state.progressPercent = withFlash ? 2 : 68;
  state.progressStage = withFlash ? m.prepFlashStage : m.connectingEspStage;
  state.logs = [];
  state.flashError = "";
  state.provisionResult = null;
  render();

  const payload = {
    portName: state.selectedPort,
    lang: state.lang,
    config: {
      ssid: state.ssid.trim(),
      pass: state.pass,
      mac: normalizeMac(state.mac),
      pc_name: state.pcName.trim() || "My PC",
      pc_ip: state.pcIp.trim(),
      bot_token: state.botToken.trim(),
      chat_id: state.chatId.trim(),
      api_base: state.apiBase.trim(),
      lang: state.lang,
    },
  };

  try {
    const cmd = withFlash ? "flash_and_configure" : "configure_only";
    const res = await invoke<ProvisionResult>(cmd, payload);
    state.provisionResult = res;
    state.progressPercent = 100;
    state.progressStage = t().doneStage;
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
      lang: state.lang,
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
        lang: state.lang,
      }
    );
    state.wolCheck = await invoke<WolCheckResult>("check_windows_wol", {
      adapterName: state.selectedAdapterName || "",
      lang: state.lang,
    });
  } catch (err) {
    state.wolFixError = String(err);
  } finally {
    state.applyingWolFix = false;
    render();
  }
}

async function readConfigFromEsp() {
  if (!state.selectedPort) return;
  state.readingConfig = true;
  state.readConfigMsg = "";
  state.readConfigError = "";
  state.resetSuccess = "";
  render();
  try {
    const res = await invoke<DeviceConfigResult>("read_esp_config", {
      portName: state.selectedPort,
      lang: state.lang,
    });
    const hasSaved = Boolean(res.ssid || res.mac || res.chat_id);
    if (!hasSaved) {
      state.deviceHasPass = false;
      state.deviceHasToken = false;
      state.loadedChatId = "";
      state.loadedApiBase = DEFAULT_API_BASE;
      state.readConfigMsg = t().readConfigEmpty;
    } else {
      state.ssid = res.ssid;
      state.pcName = res.pc_name || "My PC";
      state.pcIp = res.pc_ip || "";
      state.pcIpEdited = true;
      state.chatId = res.chat_id;
      const normApi = normalizeApiBase(res.api_base);
      state.apiBase = normApi === DEFAULT_API_BASE ? "" : normApi;
      state.pass = "";
      state.botToken = "";
      verifyGeneration++;
      state.verifyingBot = false;
      state.botUsername = "";
      state.botVerifyError = "";
      state.deviceHasPass = res.has_pass;
      state.deviceHasToken = res.has_token;
      state.loadedChatId = res.chat_id;
      state.loadedApiBase = normApi;

      if (res.mac) {
        const normMac = normalizeMac(res.mac);
        const match = state.adapters.find(
          (a) => normalizeMac(a.mac) === normMac
        );
        if (match) {
          state.manualMacMode = false;
          state.selectedAdapterName = match.name;
          state.mac = match.mac;
        } else {
          state.manualMacMode = true;
          state.mac = normMac;
        }
      }
      state.readConfigMsg = t().readConfigOk(res.has_token);
    }
  } catch (err) {
    state.readConfigError = String(err);
  } finally {
    state.readingConfig = false;
    render();
  }
}

async function confirmFactoryReset() {
  if (!state.selectedPort) return;
  state.resettingDevice = true;
  state.resetError = "";
  render();
  try {
    await invoke("factory_reset_esp", {
      portName: state.selectedPort,
      lang: state.lang,
    });
    state.deviceHasPass = false;
    state.deviceHasToken = false;
    state.loadedChatId = "";
    state.loadedApiBase = DEFAULT_API_BASE;
    state.pass = "";
    state.botToken = "";
    state.readConfigMsg = "";
    state.readConfigError = "";
    state.showResetModal = false;
    state.resetSuccess = t().resetDoneMsg;
  } catch (err) {
    state.resetError = String(err);
  } finally {
    state.resettingDevice = false;
    render();
  }
}

function renderStep1(): string {
  const m = t();
  const hasEsp = state.ports.some((p) => p.is_esp_likely);
  const selectedAdapter = state.adapters.find(
    (a) => a.name === state.selectedAdapterName
  );
  const macValid = MAC_REGEX.test(state.mac.trim());

  return `
    <h2 class="section-title">${escapeHtml(m.step1Title)}</h2>

    <div class="field">
      <label>
        <span>${escapeHtml(m.comPortLabel)}</span>
        ${
          state.ports.length > 0
            ? hasEsp
              ? `<span class="badge badge-ok">${escapeHtml(m.espDetected)}</span>`
              : `<span class="badge badge-warn">${escapeHtml(m.checkComPort)}</span>`
            : `<span class="badge badge-err">${escapeHtml(m.noComPortBadge)}</span>`
        }
      </label>
      <div class="row">
        <select id="comSelect">
          ${
            state.ports.length === 0
              ? `<option value="">${escapeHtml(m.noComPortOption)}</option>`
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
        <button class="btn-secondary btn-sm" id="btnRefreshHw">${escapeHtml(
          m.rescanBtn
        )}</button>
      </div>
    </div>

    <div class="device-tools-row">
      <button type="button" class="btn-secondary btn-sm" id="btnReadEspConfig" ${
        !state.selectedPort ||
        state.readingConfig ||
        state.resettingDevice ||
        state.flashing
          ? "disabled"
          : ""
      }>${escapeHtml(
        state.readingConfig ? m.readingConfigBtn : m.readConfigBtn
      )}</button>
      <button type="button" class="btn-ghost btn-sm" id="btnOpenResetModal" ${
        !state.selectedPort ||
        state.readingConfig ||
        state.resettingDevice ||
        state.flashing
          ? "disabled"
          : ""
      }>${escapeHtml(m.factoryResetBtn)}</button>
    </div>

    ${
      state.readConfigMsg
        ? `<div class="alert alert-info">${escapeHtml(state.readConfigMsg)}</div>`
        : ""
    }
    ${
      state.readConfigError
        ? `<div class="alert alert-danger">${escapeHtml(state.readConfigError)}</div>`
        : ""
    }
    ${
      state.resetSuccess
        ? `<div class="alert alert-success">${escapeHtml(state.resetSuccess)}</div>`
        : ""
    }

    ${
      state.ports.length === 0
        ? `<div class="alert alert-warn">${m.noComAlertHtml}</div>`
        : ""
    }

    <div class="field">
      <label>
        <span>${escapeHtml(m.adapterLabel)}</span>
        ${
          macValid
            ? `<span class="badge badge-ok">${escapeHtml(
                normalizeMac(state.mac)
              )}</span>`
            : `<span class="badge badge-err">${escapeHtml(m.macInvalidBadge)}</span>`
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
                      a.recommended ? ` (${m.recommendedTag})` : ""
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
        <span>${escapeHtml(m.manualMacLabel)}</span>
      </label>
    </div>

    ${
      !state.manualMacMode &&
      selectedAdapter &&
      selectedAdapter.adapter_type !== "ethernet"
        ? `<div class="alert alert-warn">${m.wifiAdapterWarnHtml}</div>`
        : ""
    }

    <div class="field">
      <label><span>${escapeHtml(m.pcNameLabel)}</span></label>
      <input id="pcNameInput" value="${escapeHtml(
        state.pcName
      )}" maxlength="32" placeholder="${escapeHtml(m.pcNamePlaceholder)}" />
    </div>

    <div class="footer-nav">
      <button class="btn-ghost" id="btnOpenWolModal">${escapeHtml(
        m.wolCheckBtn
      )}</button>
      <button class="btn-primary" id="btnNext1" ${
        isStep1Valid() ? "" : "disabled"
      }>${escapeHtml(m.nextStep2Btn)}</button>
    </div>
  `;
}

function renderStep2(): string {
  const m = t();
  const pollMsg = getPollStatusText();

  return `
    <h2 class="section-title">${escapeHtml(m.step2Title)}</h2>

    <div class="alert alert-warn">${m.band24WarnHtml}</div>

    <div class="field">
      <label><span>${escapeHtml(m.ssidLabel)}</span></label>
      <input id="ssidInput" value="${escapeHtml(
        state.ssid
      )}" maxlength="64" placeholder="${escapeHtml(m.ssidPlaceholder)}" />
    </div>

    <div class="field">
      <label><span>${escapeHtml(m.wifiPassLabel)}</span></label>
      <div class="row">
        <input id="passInput" type="${
          state.showPass ? "text" : "password"
        }" autocomplete="off" value="${escapeHtml(state.pass)}" maxlength="64" placeholder="${escapeHtml(
    state.deviceHasPass ? m.passStoredPlaceholder : m.wifiPassPlaceholder
  )}" />
        <button class="btn-secondary btn-sm" id="btnTogglePass">${escapeHtml(
          state.showPass ? m.hidePass : m.showPass
        )}</button>
      </div>
    </div>

    <details>
      <summary>${escapeHtml(m.botGuideSummary)}</summary>
      <ol class="guide-steps">
        ${m.botGuideStepsHtml}
      </ol>
    </details>

    <div class="field">
      <label>
        <span>${escapeHtml(m.botTokenLabel)}</span>
        ${
          state.botUsername
            ? `<span class="badge badge-ok">${escapeHtml(
                m.tokenValidBadge(state.botUsername)
              )}</span>`
            : state.botVerifyError
            ? `<span class="badge badge-err">${escapeHtml(
                m.tokenErrorBadge
              )}</span>`
            : state.deviceHasToken && !state.botToken.trim() && needsBotTokenReentry()
            ? `<span class="badge badge-warn">${escapeHtml(
                m.tokenReentryNeededBadge
              )}</span>`
            : ""
        }
      </label>
      <div class="row">
        <input id="tokenInput" autocomplete="off" value="${escapeHtml(
          state.botToken
        )}" maxlength="95" placeholder="${escapeHtml(
          state.deviceHasToken
            ? m.tokenStoredPlaceholder
            : "123456789:AAH..."
        )}" />
        <button class="btn-secondary btn-sm" id="btnVerifyToken" ${
          state.verifyingBot ? "disabled" : ""
        }>${escapeHtml(state.verifyingBot ? m.checkingBtn : m.verifyBtn)}</button>
      </div>
      ${
        state.botVerifyError
          ? `<div class="field-error">${escapeHtml(
              state.botVerifyError
            )}</div>`
          : ""
      }
    </div>

    <div class="field">
      <label>
        <span>${escapeHtml(m.chatIdLabel)}</span>
      </label>
      <div class="row">
        <input id="chatIdInput" value="${escapeHtml(
          state.chatId
        )}" maxlength="23" placeholder="${escapeHtml(m.chatIdPlaceholder)}" />
        ${
          state.pollingChatId
            ? `<button class="btn-secondary btn-sm" id="btnCancelPoll">${escapeHtml(
                m.cancelPollBtn
              )}</button>`
            : `<button class="btn-primary btn-sm" id="btnPollChatId">${escapeHtml(
                m.autoDetectChatIdBtn
              )}</button>`
        }
      </div>
      ${
        pollMsg
          ? `<div class="alert ${
              state.chatId && state.pollStatusType === "found"
                ? "alert-info"
                : "alert-warn"
            }" style="margin-top:8px;margin-bottom:0">${escapeHtml(pollMsg)}</div>`
          : ""
      }
    </div>

    <details ${state.apiBase.trim() || !isValidOptionalPcIp() || !isValidOptionalApiBase() ? "open" : ""}>
      <summary>${escapeHtml(m.advancedSummary)}</summary>
      <div class="field" style="margin-top:10px">
        <label>
          <span>${escapeHtml(m.pcIpLabel)}</span>
          ${
            !isValidOptionalPcIp()
              ? `<span class="badge badge-err">${escapeHtml(m.pcIpInvalidBadge)}</span>`
              : ""
          }
        </label>
        <input id="pcIpInput" value="${escapeHtml(
          state.pcIp
        )}" maxlength="15" placeholder="${escapeHtml(m.pcIpPlaceholder)}" />
      </div>
      <div class="field" style="margin-bottom:2px">
        <label>
          <span>${escapeHtml(m.apiBaseLabel)}</span>
          ${
            !isValidOptionalApiBase()
              ? `<span class="badge badge-err">${escapeHtml(m.apiBaseInvalidBadge)}</span>`
              : ""
          }
        </label>
        <input id="apiBaseInput" value="${escapeHtml(
          state.apiBase
        )}" maxlength="95" placeholder="${escapeHtml(m.apiBasePlaceholder)}" />
      </div>
    </details>

    <div class="footer-nav">
      <button class="btn-secondary" id="btnBack2">${escapeHtml(
        m.backBtn
      )}</button>
      <button class="btn-primary" id="btnNext2" ${
        isStep2Valid() ? "" : "disabled"
      }>${escapeHtml(m.nextStep3Btn)}</button>
    </div>
  `;
}

function renderStep3(): string {
  const m = t();

  return `
    <h2 class="section-title">${escapeHtml(m.step3Title)}</h2>

    <div class="summary-grid">
      <div class="summary-key">${escapeHtml(m.summaryCom)}</div>
      <div class="summary-val">${escapeHtml(state.selectedPort)}</div>
      <div class="summary-key">${escapeHtml(m.summaryPcMac)}</div>
      <div class="summary-val">${escapeHtml(state.pcName)} (${escapeHtml(
    normalizeMac(state.mac)
  )})</div>
      <div class="summary-key">${escapeHtml(m.summaryPcIp)}</div>
      <div class="summary-val">${escapeHtml(
        state.pcIp.trim() || m.disabledLabel
      )}</div>
      <div class="summary-key">${escapeHtml(m.summaryWifi)}</div>
      <div class="summary-val">${escapeHtml(state.ssid)}${
        !state.pass && state.deviceHasPass ? ` ${escapeHtml(m.summaryPassKept)}` : ""
      }</div>
      <div class="summary-key">${escapeHtml(m.summaryBot)}</div>
      <div class="summary-val">${escapeHtml(
        state.botUsername ||
          (!state.botToken.trim() && state.deviceHasToken
            ? m.summaryTokenKept
            : m.botUnverified)
      )} — Chat ID: ${escapeHtml(state.chatId)}</div>
      ${
        state.apiBase.trim()
          ? `<div class="summary-key">${escapeHtml(m.summaryApiBase)}</div>
             <div class="summary-val">${escapeHtml(state.apiBase.trim())}</div>`
          : ""
      }
    </div>

    <div class="row">
      <button class="btn-primary" style="flex:2" id="btnFlashAndConfig" ${
        state.flashing ? "disabled" : ""
      }>${escapeHtml(m.flashAndConfigBtn)}</button>
      <button class="btn-secondary" style="flex:1" id="btnConfigOnly" ${
        state.flashing ? "disabled" : ""
      }>${escapeHtml(m.configOnlyBtn)}</button>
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
        ? `<div class="alert alert-danger" style="margin-top:14px"><b>${escapeHtml(
            m.errorPrefix
          )}</b> ${escapeHtml(state.flashError)}</div>`
        : ""
    }

    ${
      state.provisionResult
        ? `<div class="alert alert-success" style="margin-top:14px">
            ${m.successBannerHtml(
              escapeHtml(state.provisionResult.ip),
              state.provisionResult.rssi,
              escapeHtml(state.provisionResult.bot)
            )}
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
      }>${escapeHtml(m.backEditBtn)}</button>
      <div></div>
    </div>
  `;
}

function renderWolModal(): string {
  if (!state.showWolModal) return "";
  const m = t();
  const chk = state.wolCheck;
  return `
    <div class="modal-backdrop">
      <div class="modal-card">
        <h3>${escapeHtml(m.wolModalTitle)}</h3>
        <p class="modal-desc">
          ${escapeHtml(m.wolModalDesc)}
        </p>

        ${
          chk
            ? `
          <div class="alert ${
            chk.fast_startup_enabled === false ? "alert-success" : "alert-warn"
          }">
            <b>${escapeHtml(m.fastStartupLabel)}:</b> ${escapeHtml(
                chk.fast_startup_enabled === true
                  ? m.fastStartupOn
                  : chk.fast_startup_enabled === false
                  ? m.fastStartupOff
                  : m.fastStartupUnknown
              )}<br/>
            <b>${escapeHtml(m.usbDriverLabel)}:</b> ${escapeHtml(
                chk.driver_details
              )}<br/>
            <b>${escapeHtml(m.selectedAdapterLabel)}:</b> ${escapeHtml(
                chk.adapter_name || m.adapterUnselected
              )}
          </div>`
            : `<div class="alert alert-info">${escapeHtml(m.checkingSystem)}</div>`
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
          ${m.biosTipHtml}
        </div>

        <div class="row" style="justify-content:flex-end;margin-top:14px">
          <button class="btn-secondary" id="btnCloseWolModal">${escapeHtml(
            m.closeBtn
          )}</button>
          <button class="btn-primary" id="btnApplyWolFix" ${
            state.applyingWolFix ? "disabled" : ""
          }>${escapeHtml(
    state.applyingWolFix ? m.applyingWolBtn : m.applyWolBtn
  )}</button>
        </div>
      </div>
    </div>
  `;
}

function renderResetModal(): string {
  if (!state.showResetModal) return "";
  const m = t();
  return `
    <div class="modal-backdrop">
      <div class="modal-card">
        <h3>${escapeHtml(m.resetModalTitle)}</h3>
        <p class="modal-desc">${escapeHtml(m.resetModalDesc)}</p>
        <div class="alert alert-warn">
          <b>COM:</b> <code>${escapeHtml(state.selectedPort)}</code>
        </div>
        ${
          state.resetError
            ? `<div class="alert alert-danger">${escapeHtml(state.resetError)}</div>`
            : ""
        }
        <div class="row" style="justify-content:flex-end;margin-top:14px">
          <button type="button" class="btn-secondary" id="btnCloseResetModal" ${
            state.resettingDevice ? "disabled" : ""
          }>${escapeHtml(m.closeBtn)}</button>
          <button type="button" class="btn-danger" id="btnConfirmReset" ${
            state.resettingDevice ? "disabled" : ""
          }>${escapeHtml(
            state.resettingDevice ? m.resettingBtn : m.resetConfirmBtn
          )}</button>
        </div>
      </div>
    </div>
  `;
}

function render() {
  const m = t();
  document.title = m.windowTitle;
  const app = document.querySelector<HTMLDivElement>("#app")!;
  app.innerHTML = `
    <div class="shell">
      <div class="header">
        <div>
          <h1 class="title">${escapeHtml(m.appTitle)}</h1>
          <p class="subtitle">${escapeHtml(m.appSubtitle)}</p>
        </div>
        <div class="header-actions">
          <div class="lang-switch" role="group" aria-label="Language">
            <button type="button" class="lang-btn ${
              state.lang === "vi" ? "active" : ""
            }" data-lang="vi" ${state.flashing ? "disabled" : ""}>VI</button>
            <button type="button" class="lang-btn ${
              state.lang === "en" ? "active" : ""
            }" data-lang="en" ${state.flashing ? "disabled" : ""}>EN</button>
          </div>
          <span class="badge badge-ok">v${APP_VERSION}</span>
        </div>
      </div>

      <div class="steps">
        <div class="step-pill ${
          state.step === 1 ? "active" : isStep1Valid() ? "done" : ""
        }" data-step="1">
          <div class="step-num">1</div>
          <div class="step-label">${escapeHtml(m.steps[0])}</div>
        </div>
        <div class="step-pill ${
          state.step === 2 ? "active" : isStep2Valid() ? "done" : ""
        }" data-step="2">
          <div class="step-num">2</div>
          <div class="step-label">${escapeHtml(m.steps[1])}</div>
        </div>
        <div class="step-pill ${
          state.step === 3 ? "active" : state.provisionResult ? "done" : ""
        }" data-step="3">
          <div class="step-num">3</div>
          <div class="step-label">${escapeHtml(m.steps[2])}</div>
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
    ${renderResetModal()}
  `;

  bindEvents();
}

function bindEvents() {
  document.querySelectorAll<HTMLButtonElement>(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.flashing) return;
      const next = btn.dataset.lang === "en" ? "en" : "vi";
      setLanguage(next);
    });
  });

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
    .querySelector("#btnReadEspConfig")
    ?.addEventListener("click", readConfigFromEsp);

  document
    .querySelector("#btnOpenResetModal")
    ?.addEventListener("click", () => {
      state.resetError = "";
      state.showResetModal = true;
      render();
    });

  document
    .querySelector("#btnCloseResetModal")
    ?.addEventListener("click", () => {
      state.showResetModal = false;
      render();
    });

  document
    .querySelector("#btnConfirmReset")
    ?.addEventListener("click", confirmFactoryReset);

  document
    .querySelector<HTMLSelectElement>("#adapterSelect")
    ?.addEventListener("change", (e) => {
      const name = (e.target as HTMLSelectElement).value;
      state.selectedAdapterName = name;
      const found = state.adapters.find((a) => a.name === name);
      if (found) {
        state.mac = found.mac;
        state.pcIp = found.ip || "";
        state.pcIpEdited = false;
      }
      render();
    });

  document
    .querySelector<HTMLInputElement>("#chkManualMac")
    ?.addEventListener("change", (e) => {
      state.manualMacMode = (e.target as HTMLInputElement).checked;
      if (state.manualMacMode) {
        state.pcIp = "";
        state.pcIpEdited = false;
      } else {
        const found = state.adapters.find(
          (a) => a.name === state.selectedAdapterName
        );
        if (found) {
          state.mac = found.mac;
          state.pcIp = found.ip || "";
          state.pcIpEdited = false;
        }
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
      verifyGeneration++;
      state.verifyingBot = false;
      state.botUsername = "";
      state.botVerifyError = "";
      const verifyBtn = document.querySelector<HTMLButtonElement>("#btnVerifyToken");
      if (verifyBtn) {
        verifyBtn.disabled = false;
        verifyBtn.textContent = t().verifyBtn;
      }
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
    .querySelector<HTMLInputElement>("#pcIpInput")
    ?.addEventListener("input", (e) => {
      state.pcIp = (e.target as HTMLInputElement).value;
      state.pcIpEdited = true;
      const btn = document.querySelector<HTMLButtonElement>("#btnNext2");
      if (btn) btn.disabled = !isStep2Valid();
    });

  document
    .querySelector<HTMLInputElement>("#apiBaseInput")
    ?.addEventListener("input", (e) => {
      state.apiBase = (e.target as HTMLInputElement).value;
      verifyGeneration++;
      state.verifyingBot = false;
      state.botUsername = "";
      state.botVerifyError = "";
      const verifyBtn = document.querySelector<HTMLButtonElement>("#btnVerifyToken");
      if (verifyBtn) {
        verifyBtn.disabled = false;
        verifyBtn.textContent = t().verifyBtn;
      }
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
