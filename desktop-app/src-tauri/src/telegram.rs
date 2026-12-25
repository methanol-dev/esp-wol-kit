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
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| {
            format!(
                "{}: {}",
                t(
                    en,
                    "Khởi tạo HTTP client thất bại",
                    "Failed to initialize HTTP client"
                ),
                e.without_url()
            )
        })
}

const DEFAULT_API_BASE: &str = "https://api.telegram.org";

fn validate_bot_token(token: &str, en: bool) -> Result<String, String> {
    let clean = token.trim();
    let valid = (20..=95).contains(&clean.len())
        && clean
            .split_once(':')
            .is_some_and(|(id, secret)| {
                !secret.contains(':')
                    && (1..=16).contains(&id.len())
                    && id.bytes().all(|b| b.is_ascii_digit())
                    && (15..=75).contains(&secret.len())
                    && secret
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
            });
    if !valid {
        return Err(t(
            en,
            "Token không đúng định dạng (ví dụ 123456789:AAH...)",
            "Invalid token format (example: 123456789:AAH...)",
        )
        .to_string());
    }
    Ok(clean.to_string())
}

pub fn normalize_api_base(raw: Option<&str>, en: bool) -> Result<String, String> {
    let trimmed = raw.unwrap_or("").trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(DEFAULT_API_BASE.to_string());
    }
    let lower = trimmed.to_ascii_lowercase();
    let has_forbidden_encoded = ["%40", "%3f", "%23", "%2f", "%5c"]
        .iter()
        .any(|pat| lower.contains(pat));
    if trimmed.len() < 12
        || trimmed.len() >= 96
        || !trimmed.starts_with("https://")
        || trimmed.contains("..")
        || has_forbidden_encoded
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
    let clean = validate_bot_token(token, en)?;

    let base = normalize_api_base(api_base, en)?;
    let client = build_http_client(en)?;
    let url = format!("{base}/bot{clean}/getMe");
    let resp = client.get(url).send().await.map_err(|e| {
        format!(
            "{}: {}",
            t(
                en,
                "Không kết nối được Telegram API",
                "Could not connect to Telegram API"
            ),
            e.without_url()
        )
    })?;

    let json: serde_json::Value = resp.json().await.map_err(|e| {
        format!(
            "{}: {}",
            t(
                en,
                "Lỗi đọc phản hồi Telegram",
                "Failed to parse Telegram response"
            ),
            e.without_url()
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

async fn fetch_updates_once(
    client: &reqwest::Client,
    url: &str,
    en: bool,
) -> Result<Option<Vec<serde_json::Value>>, String> {
    let resp = match client.get(url).send().await {
        Ok(r) => r,
        Err(_) => return Ok(None),
    };

    let status = resp.status();
    let is_fatal_status = matches!(status.as_u16(), 401 | 403 | 409);

    match resp.json::<serde_json::Value>().await {
        Ok(json) => {
            if is_fatal_status || json["ok"].as_bool() == Some(false) {
                let fallback = match status.as_u16() {
                    401 => t(en, "Bot Token không hợp lệ (HTTP 401)", "Invalid Bot Token (HTTP 401)"),
                    403 => t(en, "Bot bị từ chối truy cập (HTTP 403)", "Bot access forbidden (HTTP 403)"),
                    409 => t(
                        en,
                        "Bot đang dùng Webhook hoặc có phiên polling khác (HTTP 409)",
                        "Conflict: webhook active or another polling session is running (HTTP 409)",
                    ),
                    _ => t(en, "Telegram API trả về lỗi", "Telegram API returned an error"),
                };
                let desc = json["description"].as_str().unwrap_or(fallback);
                return Err(desc.to_string());
            }
            if json["ok"].as_bool() == Some(true) {
                return Ok(json["result"].as_array().cloned());
            }
            Ok(None)
        }
        Err(_) => {
            if is_fatal_status {
                let msg = match status.as_u16() {
                    401 => t(en, "Bot Token không hợp lệ (HTTP 401)", "Invalid Bot Token (HTTP 401)"),
                    403 => t(en, "Bot bị từ chối truy cập (HTTP 403)", "Bot access forbidden (HTTP 403)"),
                    _ => t(
                        en,
                        "Bot đang dùng Webhook hoặc có phiên polling khác (HTTP 409)",
                        "Conflict: webhook active or another polling session is running (HTTP 409)",
                    ),
                };
                return Err(msg.to_string());
            }
            Ok(None)
        }
    }
}

pub async fn poll_chat_id(
    token: &str,
    api_base: Option<&str>,
    cancel_flag: Arc<AtomicBool>,
    en: bool,
) -> Result<ChatIdResult, String> {
    let clean = validate_bot_token(token, en)?;
    let base = normalize_api_base(api_base, en)?;
    let client = build_http_client(en)?;
    let mut offset: Option<i64> = None;

    if cancel_flag.load(Ordering::Relaxed) {
        return Err(t(
            en,
            "Đã hủy tự động lấy Chat ID",
            "Cancelled Chat ID auto-detection",
        )
        .to_string());
    }

    // First check recent updates; if user just tapped /start in the last 3 minutes, grab it immediately
    let now_unix = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let init_url = format!("{base}/bot{clean}/getUpdates?limit=10");
    if let Some(arr) = fetch_updates_once(&client, &init_url, en).await? {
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

        if let Some(arr) = fetch_updates_once(&client, &url, en).await? {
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
        assert!(normalize_api_base(Some("https://evil.example/../api"), true).is_err());
        assert!(normalize_api_base(Some("https://evil.example/%40x"), true).is_err());
        assert!(normalize_api_base(Some("https://evil.example/%3Fx"), true).is_err());
        assert!(normalize_api_base(Some("https://evil.example/%23x"), true).is_err());
        assert!(normalize_api_base(Some("https://evil.example/%2fx"), true).is_err());
        assert!(normalize_api_base(Some("https://evil.example/%5Cx"), true).is_err());
    }
}
