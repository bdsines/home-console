use crate::google_auth::get_valid_access_token;
use crate::storage::{self, CachedPhoto};
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use std::fs;
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PickerSession {
    pub id: String,
    pub picker_uri: String,
    pub media_items_set: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GPickerSessionResponse {
    id: String,
    picker_uri: Option<String>,
    media_items_set: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GPickerMediaListResponse {
    media_items: Option<Vec<GPickedMediaItem>>,
    next_page_token: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GPickedMediaItem {
    id: String,
    create_time: Option<String>,
    media_file: Option<GPickedMediaFile>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GPickedMediaFile {
    base_url: Option<String>,
    mime_type: Option<String>,
    media_file_metadata: Option<GMediaFileMetadata>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GMediaFileMetadata {
    width: Option<u32>,
    height: Option<u32>,
}

#[tauri::command]
pub async fn create_photo_picker_session(app: AppHandle) -> Result<PickerSession, String> {
    let token = get_valid_access_token(&app).await?;
    let client = reqwest::Client::new();

    let resp = client
        .post("https://photospicker.googleapis.com/v1/sessions")
        .bearer_auth(&token)
        .json(&serde_json::json!({}))
        .send()
        .await
        .map_err(|e| format!("Create picker session failed: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Google Photos Picker API error: {txt}"));
    }

    let parsed: GPickerSessionResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse picker session failed: {e}"))?;

    Ok(PickerSession {
        id: parsed.id,
        picker_uri: parsed.picker_uri.unwrap_or_default(),
        media_items_set: parsed.media_items_set.unwrap_or(false),
    })
}

#[tauri::command]
pub async fn poll_photo_picker_session(
    app: AppHandle,
    session_id: String,
) -> Result<PickerSession, String> {
    let token = get_valid_access_token(&app).await?;
    let client = reqwest::Client::new();

    let url = format!("https://photospicker.googleapis.com/v1/sessions/{session_id}");
    let resp = client
        .get(&url)
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| format!("Poll picker session failed: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Poll picker session error: {txt}"));
    }

    let parsed: GPickerSessionResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse poll response failed: {e}"))?;

    Ok(PickerSession {
        id: parsed.id,
        picker_uri: parsed.picker_uri.unwrap_or_default(),
        media_items_set: parsed.media_items_set.unwrap_or(false),
    })
}

/// Fetches all photos picked in the session and caches them locally in app_data_dir/photos/
/// so they never expire and work offline on the fridge!
#[tauri::command]
pub async fn import_picked_photos(
    app: AppHandle,
    session_id: String,
) -> Result<Vec<CachedPhoto>, String> {
    let token = get_valid_access_token(&app).await?;
    let client = reqwest::Client::new();
    let dir = storage::photos_dir(&app)?;
    let mut manifest = storage::load_photos_manifest(&app)?;

    let mut page_token: Option<String> = None;

    loop {
        let mut req = client
            .get("https://photospicker.googleapis.com/v1/mediaItems")
            .bearer_auth(&token)
            .query(&[("sessionId", session_id.as_str()), ("pageSize", "100")]);

        if let Some(ref pt) = page_token {
            req = req.query(&[("pageToken", pt.as_str())]);
        }

        let resp = req
            .send()
            .await
            .map_err(|e| format!("List picked mediaItems failed: {e}"))?;

        if !resp.status().is_success() {
            let txt = resp.text().await.unwrap_or_default();
            return Err(format!("Google Photos mediaItems error: {txt}"));
        }

        let parsed: GPickerMediaListResponse = resp
            .json()
            .await
            .map_err(|e| format!("Parse picked mediaItems failed: {e}"))?;

        for item in parsed.media_items.unwrap_or_default() {
            // Skip duplicates already cached
            if manifest.iter().any(|p| p.id == item.id) {
                continue;
            }
            let Some(file) = item.media_file else { continue };
            let mime = file.mime_type.unwrap_or_default();
            if !mime.is_empty() && !mime.starts_with("image/") {
                continue;
            }
            let Some(base_url) = file.base_url else { continue };

            // Download scaled nicely for 10.2" iPad screen (max 1600px)
            let download_url = format!("{base_url}=w1600-h1200");
            let img_resp = client
                .get(&download_url)
                .bearer_auth(&token)
                .send()
                .await;

            let Ok(img_resp) = img_resp else { continue };
            if !img_resp.status().is_success() {
                continue;
            }
            let Ok(bytes) = img_resp.bytes().await else { continue };

            let safe_id: String = item
                .id
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
                .collect();
            let filename = format!("{safe_id}.jpg");
            let dest = dir.join(&filename);
            if fs::write(&dest, &bytes).is_ok() {
                let meta = file.media_file_metadata;
                manifest.push(CachedPhoto {
                    id: item.id,
                    filename,
                    created_time: item.create_time,
                    width: meta.as_ref().and_then(|m| m.width),
                    height: meta.as_ref().and_then(|m| m.height),
                });
            }
        }

        page_token = parsed.next_page_token;
        if page_token.is_none() {
            break;
        }
    }

    storage::save_photos_manifest(&app, &manifest)?;
    Ok(manifest)
}

#[tauri::command]
pub fn list_cached_photos(app: AppHandle) -> Result<Vec<CachedPhoto>, String> {
    storage::load_photos_manifest(&app)
}

#[tauri::command]
pub fn get_photo_data_url(app: AppHandle, filename: String) -> Result<String, String> {
    if filename.contains("..") || filename.contains('/') || filename.contains('\\') {
        return Err("Invalid filename".to_string());
    }
    let path = storage::photos_dir(&app)?.join(&filename);
    let bytes = fs::read(&path).map_err(|e| format!("Read photo failed: {e}"))?;
    let b64 = STANDARD.encode(bytes);
    Ok(format!("data:image/jpeg;base64,{b64}"))
}

#[tauri::command]
pub fn delete_cached_photo(app: AppHandle, id: String) -> Result<Vec<CachedPhoto>, String> {
    let mut manifest = storage::load_photos_manifest(&app)?;
    let dir = storage::photos_dir(&app)?;

    if let Some(pos) = manifest.iter().position(|p| p.id == id) {
        let removed = manifest.remove(pos);
        let path = dir.join(&removed.filename);
        let _ = fs::remove_file(path);
    }

    storage::save_photos_manifest(&app, &manifest)?;
    Ok(manifest)
}

#[tauri::command]
pub fn clear_cached_photos(app: AppHandle) -> Result<(), String> {
    let dir = storage::photos_dir(&app)?;
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let _ = fs::remove_file(entry.path());
        }
    }
    storage::save_photos_manifest(&app, &[])
}
