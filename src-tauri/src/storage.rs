use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IcalFeed {
    pub id: String,
    pub name: String,
    pub url: String,
    pub color: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KidProfile {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChoreItem {
    pub id: String,
    pub title: String,
    pub routine: String, // "Morning" | "After School" | "Bedtime" | "Anytime"
    pub stars: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ChoresProgress {
    /// Map of "YYYY-MM-DD" -> Map of kid_id -> list of completed chore_ids
    pub completed_by_date: HashMap<String, HashMap<String, Vec<String>>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub family_name: String,
    pub city_name: String,
    pub latitude: f64,
    pub longitude: f64,
    pub temp_unit: String, // "fahrenheit" | "celsius"
    pub enabled_calendar_ids: Vec<String>,
    #[serde(default)]
    pub enabled_icloud_calendar_ids: Vec<String>,
    #[serde(default)]
    pub ical_feeds: Vec<IcalFeed>,
    pub slideshow_interval_sec: u64,
    pub idle_screensaver_min: u64,
    pub night_dim_start: String, // "22:30"
    pub night_dim_end: String,   // "06:30"
    #[serde(default = "default_photo_frame_width_pct")]
    pub photo_frame_width_pct: u8, // 30..=75, default 66 (2/3 photos, 1/3 calendar)
    #[serde(default = "default_kids")]
    pub kids: Vec<KidProfile>,
    #[serde(default = "default_chores")]
    pub chores: Vec<ChoreItem>,
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default)]
    pub gemini_api_key: String,
    #[serde(default = "default_ai_voice_enabled")]
    pub ai_voice_enabled: bool,
    #[serde(default = "default_wake_word_enabled")]
    pub wake_word_enabled: bool,
    #[serde(default = "default_wake_word")]
    pub wake_word: String,
    #[serde(default = "default_gemini_model")]
    pub gemini_model: String,
}

fn default_theme() -> String {
    "default".to_string()
}

fn default_ai_voice_enabled() -> bool {
    true
}

fn default_wake_word_enabled() -> bool {
    true
}

fn default_wake_word() -> String {
    "Hey Darvis".to_string()
}

fn default_gemini_model() -> String {
    "gemini-3.5-flash-lite".to_string()
}

fn default_photo_frame_width_pct() -> u8 {
    66
}

fn default_kids() -> Vec<KidProfile> {
    vec![
        KidProfile {
            id: "kid-1".to_string(),
            name: "Kid 1".to_string(),
            color: "#38bdf8".to_string(),
        },
        KidProfile {
            id: "kid-2".to_string(),
            name: "Kid 2".to_string(),
            color: "#f472b6".to_string(),
        },
    ]
}

fn default_chores() -> Vec<ChoreItem> {
    vec![
        ChoreItem {
            id: "chore-1".to_string(),
            title: "Brush teeth".to_string(),
            routine: "Morning".to_string(),
            stars: 1,
        },
        ChoreItem {
            id: "chore-2".to_string(),
            title: "Make bed".to_string(),
            routine: "Morning".to_string(),
            stars: 1,
        },
        ChoreItem {
            id: "chore-3".to_string(),
            title: "Put dishes away".to_string(),
            routine: "After School".to_string(),
            stars: 2,
        },
        ChoreItem {
            id: "chore-4".to_string(),
            title: "Read 15 minutes".to_string(),
            routine: "Bedtime".to_string(),
            stars: 2,
        },
    ]
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            family_name: "Our Family".to_string(),
            city_name: "Chicago, IL".to_string(),
            latitude: 41.8781,
            longitude: -87.6298,
            temp_unit: "fahrenheit".to_string(),
            enabled_calendar_ids: Vec::new(),
            enabled_icloud_calendar_ids: Vec::new(),
            ical_feeds: Vec::new(),
            slideshow_interval_sec: 15,
            idle_screensaver_min: 5,
            night_dim_start: "22:30".to_string(),
            night_dim_end: "06:30".to_string(),
            photo_frame_width_pct: 66,
            kids: default_kids(),
            chores: default_chores(),
            theme: default_theme(),
            gemini_api_key: String::new(),
            ai_voice_enabled: true,
            wake_word_enabled: true,
            wake_word: default_wake_word(),
            gemini_model: default_gemini_model(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GoogleTokens {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at: i64, // unix timestamp (seconds)
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ICloudCredentials {
    pub apple_id: String,
    pub app_password: String,
    #[serde(default)]
    pub calendar_home_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CachedPhoto {
    pub id: String,
    pub filename: String,
    pub created_time: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
}

pub fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app_data_dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create data dir: {e}"))?;
    Ok(dir)
}

pub fn photos_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = data_dir(app)?.join("photos");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create photos dir: {e}"))?;
    Ok(dir)
}

pub fn load_settings(app: &AppHandle) -> Result<AppSettings, String> {
    let path = data_dir(app)?.join("settings.json");
    if !path.exists() {
        return Ok(AppSettings::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Read settings failed: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Parse settings failed: {e}"))
}

pub fn save_settings(app: &AppHandle, settings: &AppSettings) -> Result<(), String> {
    let path = data_dir(app)?.join("settings.json");
    let raw = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| format!("Write settings failed: {e}"))
}

pub fn load_tokens(app: &AppHandle) -> Result<Option<GoogleTokens>, String> {
    let path = data_dir(app)?.join("google_tokens.json");
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Read tokens failed: {e}"))?;
    let tokens: GoogleTokens =
        serde_json::from_str(&raw).map_err(|e| format!("Parse tokens failed: {e}"))?;
    Ok(Some(tokens))
}

pub fn save_tokens(app: &AppHandle, tokens: &GoogleTokens) -> Result<(), String> {
    let path = data_dir(app)?.join("google_tokens.json");
    let raw = serde_json::to_string_pretty(tokens).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| format!("Write tokens failed: {e}"))
}

pub fn clear_tokens(app: &AppHandle) -> Result<(), String> {
    let path = data_dir(app)?.join("google_tokens.json");
    if path.exists() {
        fs::remove_file(path).map_err(|e| format!("Remove tokens failed: {e}"))?;
    }
    Ok(())
}

pub fn load_icloud_credentials(app: &AppHandle) -> Result<Option<ICloudCredentials>, String> {
    let path = data_dir(app)?.join("icloud_auth.json");
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Read iCloud auth failed: {e}"))?;
    let creds: ICloudCredentials =
        serde_json::from_str(&raw).map_err(|e| format!("Parse iCloud auth failed: {e}"))?;
    Ok(Some(creds))
}

pub fn save_icloud_credentials(app: &AppHandle, creds: &ICloudCredentials) -> Result<(), String> {
    let path = data_dir(app)?.join("icloud_auth.json");
    let raw = serde_json::to_string_pretty(creds).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| format!("Write iCloud auth failed: {e}"))
}

pub fn clear_icloud_credentials(app: &AppHandle) -> Result<(), String> {
    let path = data_dir(app)?.join("icloud_auth.json");
    if path.exists() {
        fs::remove_file(path).map_err(|e| format!("Remove iCloud auth failed: {e}"))?;
    }
    Ok(())
}

pub fn load_photos_manifest(app: &AppHandle) -> Result<Vec<CachedPhoto>, String> {
    let path = data_dir(app)?.join("photos.json");
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Read photos manifest failed: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Parse photos manifest failed: {e}"))
}

pub fn save_photos_manifest(app: &AppHandle, photos: &[CachedPhoto]) -> Result<(), String> {
    let path = data_dir(app)?.join("photos.json");
    let raw = serde_json::to_string_pretty(photos).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| format!("Write photos manifest failed: {e}"))
}

pub fn load_chores_progress(app: &AppHandle) -> Result<ChoresProgress, String> {
    let path = data_dir(app)?.join("chores_progress.json");
    if !path.exists() {
        return Ok(ChoresProgress::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Read chores progress failed: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Parse chores progress failed: {e}"))
}

pub fn save_chores_progress(app: &AppHandle, progress: &ChoresProgress) -> Result<(), String> {
    let path = data_dir(app)?.join("chores_progress.json");
    let raw = serde_json::to_string_pretty(progress).map_err(|e| e.to_string())?;
    fs::write(path, raw).map_err(|e| format!("Write chores progress failed: {e}"))
}
