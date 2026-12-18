use crate::i18n::t;
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize)]
pub struct BotVerifyResult {
    pub id: i64,
    pub username: String,
    pub first_name: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ChatIdResult {
    pub chat_id: String,
    pub username: String,
    pub first_name: String,
}

fn build_http_client(en: bool) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| {
            format!(
                "{}: {e}",
                t(
                    en,
                    "Khởi tạo HTTP client thất bại",
                    "Failed to initialize HTTP client"
                )
            )
        })
}

pub async fn verify_bot_token(token: &str, en: bool) -> Result<BotVerifyResult, String> {
    let clean = token.trim();
    if !clean.contains(':') || clean.len() < 20 {
        return Err(t(
            en,
            "Token không đúng định dạng (ví dụ 123456789:AAH...)",
            "Invalid token format (example: 123456789:AAH...)",
        )
        .to_string());
    }

    let client = build_http_client(en)?;
    let url = format!("https://api.telegram.org/bot{}/getMe", clean);
    let resp = client.get(url).send().await.map_err(|e| {
        format!(
            "{}: {e}",
            t(
                en,
                "Không kết nối được Telegram API",
                "Could not connect to Telegram API"
            )
        )
    })?;

    let json: serde_json::Value = resp.json().await.map_err(|e| {
        format!(
            "{}: {e}",
            t(
                en,
                "Lỗi đọc phản hồi Telegram",
                "Failed to parse Telegram response"
            )
        )
    })?;

    if json["ok"].as_bool() != Some(true) {
        let fallback = t(en, "Bot Token không hợp lệ", "Invalid Bot Token");
        let desc = json["description"].as_str().unwrap_or(fallback);
        return Err(desc.to_string());
    }

    Ok(BotVerifyResult {
        id: json["result"]["id"].as_i64().unwrap_or(0),
        username: json["result"]["username"]
            .as_str()
            .unwrap_or("")
            .to_string(),
        first_name: json["result"]["first_name"]
            .as_str()
            .unwrap_or("")
            .to_string(),
    })
}

pub async fn poll_chat_id(
    token: &str,
    cancel_flag: Arc<AtomicBool>,
    en: bool,
) -> Result<ChatIdResult, String> {
    let clean = token.trim();
    let client = build_http_client(en)?;
    let mut offset: Option<i64> = None;

    // First check recent updates; if user just tapped /start in the last 3 minutes, grab it immediately
    let now_unix = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let init_url = format!("https://api.telegram.org/bot{}/getUpdates?limit=10", clean);
    if let Ok(resp) = client.get(&init_url).send().await {
        if let Ok(json) = resp.json::<serde_json::Value>().await {
            if json["ok"].as_bool() == Some(true) {
                if let Some(arr) = json["result"].as_array() {
                    for upd in arr.iter().rev() {
                        if let Some(uid) = upd["update_id"].as_i64() {
                            offset = Some(offset.map_or(uid + 1, |cur| cur.max(uid + 1)));
                        }
                        if let Some(msg) = upd["message"].as_object() {
                            let msg_date = msg.get("date").and_then(|v| v.as_i64()).unwrap_or(0);
                            if now_unix - msg_date <= 180 {
                                if let Some(found) = extract_chat_from_message(msg) {
                                    return Ok(found);
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let deadline = Instant::now() + Duration::from_secs(60);
    while Instant::now() < deadline {
        if cancel_flag.load(Ordering::Relaxed) {
            return Err(t(
                en,
                "Đã hủy tự động lấy Chat ID",
                "Cancelled Chat ID auto-detection",
            )
            .to_string());
        }

        let url = match offset {
            Some(off) => format!(
                "https://api.telegram.org/bot{}/getUpdates?timeout=0&limit=5&offset={}",
                clean, off
            ),
            None => format!(
                "https://api.telegram.org/bot{}/getUpdates?timeout=0&limit=5",
                clean
            ),
        };

        if let Ok(resp) = client.get(&url).send().await {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                if json["ok"].as_bool() == Some(true) {
                    if let Some(arr) = json["result"].as_array() {
                        for upd in arr {
                            if let Some(uid) = upd["update_id"].as_i64() {
                                offset = Some(uid + 1);
                            }
                            if let Some(msg) = upd["message"].as_object() {
                                if let Some(found) = extract_chat_from_message(msg) {
                                    return Ok(found);
                                }
                            }
                        }
                    }
                }
            }
        }

        tokio::time::sleep(Duration::from_millis(1400)).await;
    }

    Err(t(
        en,
        "Hết thời gian chờ (60s). Hãy mở bot trên Telegram và nhấn /start rồi thử lại.",
        "Timed out (60s). Open your bot in Telegram, press /start, and try again.",
    )
    .to_string())
}

fn extract_chat_from_message(
    msg: &serde_json::Map<String, serde_json::Value>,
) -> Option<ChatIdResult> {
    let chat = msg.get("chat")?.as_object()?;
    let id = chat.get("id")?.as_i64()?;
    let username = chat
        .get("username")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let first_name = chat
        .get("first_name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    Some(ChatIdResult {
        chat_id: id.to_string(),
        username,
        first_name,
    })
}
