use crate::storage;
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistantAction {
    #[serde(rename = "type")]
    pub action_type: String, // "start_timer" | "add_event" | "add_task" | "set_theme" | "open_tab"
    pub label: Option<String>,
    pub minutes: Option<u32>,
    pub title: Option<String>,
    pub notes: Option<String>,
    pub start: Option<String>,
    pub end: Option<String>,
    pub all_day: Option<bool>,
    pub location: Option<String>,
    pub calendar_name: Option<String>,
    pub theme: Option<String>,
    pub tab: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssistantReply {
    pub reply: String,
    #[serde(default)]
    pub actions: Vec<AssistantAction>,
    #[serde(default)]
    pub audio_data_url: Option<String>,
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
#[serde(rename_all = "camelCase")]
struct GeminiPart {
    text: Option<String>,
    inline_data: Option<GeminiInlineData>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GeminiInlineData {
    mime_type: Option<String>,
    data: Option<String>,
}

const SYSTEM_PROMPT: &str = r#"You are Darvis, the warm, concise, helpful Kitchen AI Assistant inside "Family Console" (a family fridge iPad dashboard).
Keep answers short, natural, and great for reading aloud (1-3 sentences unless asked for a recipe/list).

You MUST reply with ONLY valid JSON matching this schema (no markdown fences):
{
  "reply": "Your spoken/displayed answer to the family",
  "actions": [
    // Optional array of app actions to execute right now:
    // 1. Kitchen Timer:
    //    { "type": "start_timer", "label": "Pasta", "minutes": 10 }
    // 2. Calendar Event / Appointment (ALWAYS use this for events, appointments, meetings, practices, doctor visits; default calendarName is "Family"):
    //    { "type": "add_event", "title": "Dentist", "start": "2026-12-14T15:00:00-06:00", "end": "2026-12-14T16:00:00-06:00", "allDay": false, "location": "", "calendarName": "Family" }
    //    (For all-day events, use "allDay": true and "start": "YYYY-MM-DD", "end": "YYYY-MM-DD")
    // 3. Reminder / Task / Grocery item (use this for reminders, to-dos, shopping/grocery items):
    //    { "type": "add_task", "title": "Buy milk", "notes": "2% gallon" }
    // 4. Switch Theme:
    //    { "type": "set_theme", "theme": "christmas|diwali|fall|winter|summer|thanksgiving|dasara|sankranti|default|auto" }
    // 5. Open Tab:
    //    { "type": "open_tab", "tab": "calendar|tasks|chores|photos" }
  ]
}

IMPORTANT ROUTING RULES:
- If the user asks to add an event, appointment, meeting, game, practice, or schedule something at a date/time -> use "add_event" with calendarName "Family" (unless they name a different calendar). Use the local timezone offset from LIVE FAMILY CONTEXT.
- If the user asks to add a reminder, task, note, or grocery/shopping item -> use "add_task".
- Use LIVE FAMILY CONTEXT to answer questions about their calendar, weather, timers, and kids' chores accurately. If no app action is requested, return "actions": []."#;

fn pcm16_to_wav_data_url(pcm: &[u8], sample_rate: u32) -> String {
    let data_len = pcm.len() as u32;
    let byte_rate = sample_rate * 2;
    let mut wav = Vec::with_capacity(44 + pcm.len());
    wav.extend_from_slice(b"RIFF");
    wav.extend_from_slice(&(36 + data_len).to_le_bytes());
    wav.extend_from_slice(b"WAVE");
    wav.extend_from_slice(b"fmt ");
    wav.extend_from_slice(&16u32.to_le_bytes()); // PCM chunk size
    wav.extend_from_slice(&1u16.to_le_bytes()); // PCM format
    wav.extend_from_slice(&1u16.to_le_bytes()); // mono
    wav.extend_from_slice(&sample_rate.to_le_bytes());
    wav.extend_from_slice(&byte_rate.to_le_bytes());
    wav.extend_from_slice(&2u16.to_le_bytes()); // block align
    wav.extend_from_slice(&16u16.to_le_bytes()); // bits per sample
    wav.extend_from_slice(b"data");
    wav.extend_from_slice(&data_len.to_le_bytes());
    wav.extend_from_slice(pcm);
    format!("data:audio/wav;base64,{}", STANDARD.encode(wav))
}

async fn synthesize_gemini_voice(client: &reqwest::Client, api_key: &str, text: &str) -> Option<String> {
    if text.trim().is_empty() || text.len() > 900 {
        return None;
    }
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key={api_key}"
    );
    let body = serde_json::json!({
        "contents": [{
            "parts": [{ "text": text }]
        }],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {
                        "voiceName": "Puck"
                    }
                }
            }
        }
    });

    let resp = client.post(&url).json(&body).send().await.ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let parsed: GeminiResponse = resp.json().await.ok()?;
    let inline = parsed
        .candidates?
        .into_iter()
        .next()?
        .content?
        .parts?
        .into_iter()
        .find_map(|p| p.inline_data)?;

    let b64 = inline.data?;
    let mime = inline.mime_type.unwrap_or_default();

    if mime.starts_with("audio/wav") || mime.starts_with("audio/mp3") || mime.starts_with("audio/mpeg") {
        return Some(format!("data:{mime};base64,{b64}"));
    }

    // Gemini TTS typically returns raw 24kHz 16-bit mono PCM (audio/L16;codec=pcm;rate=24000)
    let pcm_bytes = STANDARD.decode(&b64).ok()?;
    Some(pcm16_to_wav_data_url(&pcm_bytes, 24000))
}

#[tauri::command]
pub async fn ask_assistant(
    app: AppHandle,
    prompt: Option<String>,
    audio_base64: Option<String>,
    audio_mime: Option<String>,
    context_summary: String,
    want_voice: Option<bool>,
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
    let preferred = settings.gemini_model.trim().to_string();
    let mut models: Vec<String> = Vec::new();
    if !preferred.is_empty() {
        models.push(preferred);
    }
    for fallback in ["gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash"] {
        if !models.iter().any(|m| m == fallback) {
            models.push(fallback.to_string());
        }
    }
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

        let mut result = serde_json::from_str::<AssistantReply>(cleaned).unwrap_or_else(|_| {
            AssistantReply {
                reply: if cleaned.is_empty() {
                    "Sorry, I didn't catch that. Could you try again?".to_string()
                } else {
                    cleaned.to_string()
                },
                actions: Vec::new(),
                audio_data_url: None,
            }
        });

        if want_voice.unwrap_or(settings.ai_voice_enabled) {
            result.audio_data_url = synthesize_gemini_voice(&client, &api_key, &result.reply).await;
        }

        return Ok(result);
    }

    Err(last_err)
}
