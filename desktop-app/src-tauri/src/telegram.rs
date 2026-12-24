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

const DEFAULT_API_BASE: &str = "https://api.telegram.org";

pub fn normalize_api_base(raw: Option<&str>, en: bool) -> Result<String, String> {
    let trimmed = raw.unwrap_or("").trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(DEFAULT_API_BASE.to_string());
    }
    if trimmed.len() < 12
        || trimmed.len() >= 96
        || !trimmed.starts_with("https://")
        || trimmed.chars().any(|c| {
            c.is_control()
                || c.is_whitespace()
                || matches!(c, '@' | '?' | '#' | '"' | '\'' | '\\')
        })
    {
        return Err(t(
            en,
            "API Proxy URL phải bắt đầu bằng https:// và không chứa ký tự đặc biệt",
            "API Proxy URL must start with https:// and contain no invalid characters",
        )
        .to_string());
    }
    Ok(trimmed.to_string())
}

pub async fn verify_bot_token(
    token: &str,
    api_base: Option<&str>,
    en: bool,
) -> Result<BotVerifyResult, String> {
    let clean = token.trim();
    if !clean.contains(':') || clean.len() < 20 {
        return Err(t(
            en,
            "Token không đúng định dạng (ví dụ 123456789:AAH...)",
            "Invalid token format (example: 123456789:AAH...)",
        )
        .to_string());
    }

    let base = normalize_api_base(api_base, en)?;
    let client = build_http_client(en)?;
    let url = format!("{base}/bot{clean}/getMe");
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
    api_base: Option<&str>,
    cancel_flag: Arc<AtomicBool>,
    en: bool,
) -> Result<ChatIdResult, String> {
    let clean = token.trim();
    let base = normalize_api_base(api_base, en)?;
    let client = build_http_client(en)?;
    let mut offset: Option<i64> = None;

    // First check recent updates; if user just tapped /start in the last 3 minutes, grab it immediately
    let now_unix = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let init_url = format!("{base}/bot{clean}/getUpdates?limit=10");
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
            Some(off) => format!("{base}/bot{clean}/getUpdates?timeout=0&limit=5&offset={off}"),
            None => format!("{base}/bot{clean}/getUpdates?timeout=0&limit=5"),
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_api_base_urls() {
        assert_eq!(
            normalize_api_base(None, true).unwrap(),
            "https://api.telegram.org"
        );
        assert_eq!(
            normalize_api_base(Some("   "), true).unwrap(),
            "https://api.telegram.org"
        );
        assert_eq!(
            normalize_api_base(Some("https://tg.example.workers.dev///"), true).unwrap(),
            "https://tg.example.workers.dev"
        );
        assert!(normalize_api_base(Some("http://api.telegram.org"), true).is_err());
        assert!(normalize_api_base(Some("https://user@evil.example"), true).is_err());
        assert!(normalize_api_base(Some("https://evil.example/?x=1"), true).is_err());
    }
}
