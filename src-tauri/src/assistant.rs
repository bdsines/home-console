use crate::storage;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistantAction {
    #[serde(rename = "type")]
    pub action_type: String, // "start_timer" | "add_task" | "set_theme" | "open_tab"
    pub label: Option<String>,
    pub minutes: Option<u32>,
    pub title: Option<String>,
    pub notes: Option<String>,
    pub theme: Option<String>,
    pub tab: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistantReply {
    pub reply: String,
    #[serde(default)]
    pub actions: Vec<AssistantAction>,
}

#[derive(Debug, Deserialize)]
struct GeminiResponse {
    candidates: Option<Vec<GeminiCandidate>>,
}

#[derive(Debug, Deserialize)]
struct GeminiCandidate {
    content: Option<GeminiContent>,
}

#[derive(Debug, Deserialize)]
struct GeminiContent {
    parts: Option<Vec<GeminiPart>>,
}

#[derive(Debug, Deserialize)]
struct GeminiPart {
    text: Option<String>,
}

const SYSTEM_PROMPT: &str = r#"You are the warm, concise, helpful Kitchen AI Assistant inside "Family Console" (a family fridge iPad dashboard).
Keep answers short, natural, and great for reading aloud (1-3 sentences unless asked for a recipe/list).

You MUST reply with ONLY valid JSON matching this schema (no markdown fences):
{
  "reply": "Your spoken/displayed answer to the family",
  "actions": [
    // Optional array of app actions to execute right now:
    // { "type": "start_timer", "label": "Pasta", "minutes": 10 }
    // { "type": "add_task", "title": "Milk", "notes": "2% gallon" }
    // { "type": "set_theme", "theme": "christmas|diwali|fall|winter|summer|thanksgiving|dasara|sankranti|default|auto" }
    // { "type": "open_tab", "tab": "calendar|tasks|chores|photos" }
  ]
}

Use the LIVE FAMILY CONTEXT provided to answer questions about their calendar, weather, timers, and kids' chores accurately. If no app action is requested, return "actions": []."#;

#[tauri::command]
pub async fn ask_assistant(
    app: AppHandle,
    prompt: Option<String>,
    audio_base64: Option<String>,
    audio_mime: Option<String>,
    context_summary: String,
) -> Result<AssistantReply, String> {
    let settings = storage::load_settings(&app)?;
    let api_key = settings.gemini_api_key.trim().to_string();
    if api_key.is_empty() {
        return Err(
            "Please add your free Gemini API key in Settings › AI Assistant (from aistudio.google.com/apikey)."
                .to_string(),
        );
    }

    let mut parts = vec![serde_json::json!({
        "text": format!("LIVE FAMILY CONTEXT:\n{context_summary}")
    })];

    if let Some(ref text) = prompt {
        if !text.trim().is_empty() {
            parts.push(serde_json::json!({ "text": format!("USER: {}", text.trim()) }));
        }
    }

    if let Some(ref b64) = audio_base64 {
        if !b64.trim().is_empty() {
            parts.push(serde_json::json!({
                "inline_data": {
                    "mime_type": audio_mime.unwrap_or_else(|| "audio/mp4".to_string()),
                    "data": b64.trim()
                }
            }));
            parts.push(serde_json::json!({
                "text": "Listen to the user's voice request above and respond using the JSON schema."
            }));
        }
    }

    let body = serde_json::json!({
        "system_instruction": {
            "parts": [{ "text": SYSTEM_PROMPT }]
        },
        "contents": [{
            "role": "user",
            "parts": parts
        }],
        "generationConfig": {
            "temperature": 0.6,
            "responseMimeType": "application/json"
        }
    });

    let client = reqwest::Client::new();
    let models = ["gemini-2.5-flash", "gemini-2.0-flash"];
    let mut last_err = String::new();

    for model in models {
        let url = format!(
            "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        );
        let resp = client
            .post(&url)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("Network error calling Gemini: {e}"))?;

        if !resp.status().is_success() {
            let status = resp.status();
            let txt = resp.text().await.unwrap_or_default();
            last_err = format!("Gemini API ({model}) error {status}: {txt}");
            continue;
        }

        let parsed: GeminiResponse = resp
            .json()
            .await
            .map_err(|e| format!("Failed to parse Gemini response: {e}"))?;

        let raw_text = parsed
            .candidates
            .and_then(|c| c.into_iter().next())
            .and_then(|c| c.content)
            .and_then(|c| c.parts)
            .and_then(|p| p.into_iter().find_map(|part| part.text))
            .unwrap_or_default();

        let cleaned = raw_text
            .trim()
            .trim_start_matches("```json")
            .trim_start_matches("```")
            .trim_end_matches("```")
            .trim();

        if let Ok(reply) = serde_json::from_str::<AssistantReply>(cleaned) {
            return Ok(reply);
        }

        return Ok(AssistantReply {
            reply: if cleaned.is_empty() {
                "Sorry, I didn't catch that. Could you try again?".to_string()
            } else {
                cleaned.to_string()
            },
            actions: Vec::new(),
        });
    }

    Err(last_err)
}
