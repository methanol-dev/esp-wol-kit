pub fn is_en(lang: Option<&str>) -> bool {
    match lang {
        Some(raw) => {
            let trimmed = raw.trim();
            trimmed.eq_ignore_ascii_case("en")
                || trimmed.to_ascii_lowercase().starts_with("en-")
                || trimmed.to_ascii_lowercase().starts_with("en_")
        }
        None => false,
    }
}

pub fn t<'a>(en: bool, vi: &'a str, en_text: &'a str) -> &'a str {
    if en {
        en_text
    } else {
        vi
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_english_and_defaults_to_vietnamese() {
        assert!(is_en(Some("en")));
        assert!(is_en(Some("EN")));
        assert!(is_en(Some("en-US")));
        assert!(!is_en(Some("vi")));
        assert!(!is_en(Some("vi-VN")));
        assert!(!is_en(None));
        assert_eq!(t(true, "Việt", "English"), "English");
        assert_eq!(t(false, "Việt", "English"), "Việt");
    }
}
