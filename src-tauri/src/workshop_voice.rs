use serde_json::Value;
use std::ffi::{c_char, CStr, CString};

extern "C" {
    fn mk_workshop_voice(
        op: *const c_char,
        token: *const c_char,
        locale: *const c_char,
        network: i32,
    ) -> *mut c_char;
    fn mk_workshop_voice_free(result: *mut c_char);
}

fn validate(op: &str, token: &str, locale: &str, smoke: bool) -> bool {
    matches!(op, "probe" | "start" | "read" | "stop" | "cancel")
        && (op != "start" || !smoke)
        && matches!(locale, "th-TH" | "en-US")
        && (16..=80).contains(&token.len())
        && token
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

// Never forward a filename, a provider credential or a recording through this bridge.
#[tauri::command]
pub fn workshop_voice(
    window: tauri::WebviewWindow,
    state: tauri::State<crate::monitor::Surface>,
    op: String,
    token: String,
    locale: String,
    allow_network: bool,
) -> Result<Value, String> {
    if !matches!(window.label(), "main" | crate::agent_window::LABEL)
        || window
            .url()
            .map_err(|_| "Voice window unavailable")?
            .host_str()
            != Some("127.0.0.1")
        || !validate(&op, &token, &locale, state.smoke)
        || (op == "start" && !window.is_focused().unwrap_or(false))
    {
        return Err("Invalid voice session".into());
    }
    let arg = |v| CString::new(v).map_err(|_| "Invalid speech argument");
    let (action, session, language) = (arg(op)?, arg(token)?, arg(locale)?);
    unsafe {
        let result = mk_workshop_voice(
            action.as_ptr(),
            session.as_ptr(),
            language.as_ptr(),
            allow_network as i32,
        );
        if result.is_null() {
            return Err("Speech service unavailable".into());
        }
        let response = serde_json::from_slice(CStr::from_ptr(result).to_bytes());
        mk_workshop_voice_free(result);
        response.map_err(|_| "Invalid speech response".into())
    }
}

#[cfg(test)]
mod tests {
    use super::validate;
    #[test]
    fn restrict_speech_to_explicit_requests() {
        let id = "f3a4ca7c-af85-4c13-9476-e1c66539e515";
        for lang in ["th-TH", "en-US"] {
            assert!(validate("probe", id, lang, true));
            assert!(!validate("start", id, lang, true));
            assert!(validate("start", id, lang, false));
            assert!(validate("cancel", id, lang, false));
        }
        assert!(!validate("start", "invalid", "en-US", false));
        assert!(!validate("start", id, "", false));
        assert!(!validate("start", &format!("{id}\0"), "en-US", false));
        assert!(!validate("record", id, "en-US", false));
    }
}
