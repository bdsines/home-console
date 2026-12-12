use crate::storage::{self, GoogleTokens};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use chrono::Utc;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::sync::Mutex;
use tauri::{AppHandle, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use url::Url;

const REDIRECT_URI: &str = "http://127.0.0.1:48912/callback";
const SCOPES: &str = "https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/photospicker.mediaitems.readonly";

#[derive(Default)]
pub struct PendingOAuthState {
    pub pkce_verifier: Mutex<Option<String>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    pub connected: bool,
    pub has_refresh_token: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OAuthStartResult {
    pub auth_url: String,
    pub redirect_uri: String,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: Option<i64>,
    refresh_token: Option<String>,
}

fn generate_pkce() -> (String, String) {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    let verifier = URL_SAFE_NO_PAD.encode(bytes);
    let mut hasher = Sha256::new();
    hasher.update(verifier.as_bytes());
    let challenge = URL_SAFE_NO_PAD.encode(hasher.finalize());
    (verifier, challenge)
}

#[tauri::command]
pub fn get_google_auth_status(app: AppHandle) -> Result<AuthStatus, String> {
    match storage::load_tokens(&app)? {
        Some(t) => Ok(AuthStatus {
            connected: !t.access_token.is_empty(),
            has_refresh_token: t.refresh_token.is_some(),
        }),
        None => Ok(AuthStatus {
            connected: false,
            has_refresh_token: false,
        }),
    }
}

#[tauri::command]
pub fn disconnect_google(app: AppHandle) -> Result<(), String> {
    storage::clear_tokens(&app)
}

/// Starts a one-shot local loopback listener on 127.0.0.1:48912 and returns the Google OAuth URL.
/// The frontend opens this URL in Safari; when Google redirects back to 127.0.0.1:48912/callback,
/// the background task exchanges the code for tokens automatically.
#[tauri::command]
pub async fn start_google_oauth(
    app: AppHandle,
    pending: State<'_, PendingOAuthState>,
) -> Result<OAuthStartResult, String> {
    let settings = storage::load_settings(&app)?;
    if settings.google_client_id.trim().is_empty() {
        return Err("Please enter your Google OAuth Client ID in Settings first.".to_string());
    }

    let (verifier, challenge) = generate_pkce();
    {
        let mut guard = pending
            .pkce_verifier
            .lock()
            .map_err(|_| "OAuth state lock poisoned".to_string())?;
        *guard = Some(verifier.clone());
    }

    let mut auth_url = Url::parse("https://accounts.google.com/o/oauth2/v2/auth")
        .map_err(|e| e.to_string())?;
    auth_url
        .query_pairs_mut()
        .append_pair("client_id", settings.google_client_id.trim())
        .append_pair("redirect_uri", REDIRECT_URI)
        .append_pair("response_type", "code")
        .append_pair("scope", SCOPES)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent")
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256");

    // Spawn a one-shot loopback HTTP listener so automatic callback works seamlessly
    let app_clone = app.clone();
    let verifier_clone = verifier.clone();
    tokio::spawn(async move {
        if let Ok(listener) = TcpListener::bind("127.0.0.1:48912").await {
            if let Ok((mut socket, _)) = listener.accept().await {
                let mut buf = [0u8; 4096];
                if let Ok(n) = socket.read(&mut buf).await {
                    let req = String::from_utf8_lossy(&buf[..n]);
                    if let Some(code) = extract_code_from_http_request(&req) {
                        let res = exchange_code_for_tokens(&app_clone, &code, &verifier_clone).await;
                        let body = match res {
                            Ok(_) => "<html><body style='font-family:-apple-system,sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div style='text-align:center'><h1>Connected!</h1><p>You can return to FridgeDash now.</p></div></body></html>",
                            Err(_) => "<html><body style='font-family:-apple-system,sans-serif;background:#0f172a;color:#fca5a5;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div style='text-align:center'><h1>Sign-in error</h1><p>Please check your Client ID/Secret in FridgeDash Settings.</p></div></body></html>",
                        };
                        let resp = format!(
                            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                            body.len(),
                            body
                        );
                        let _ = socket.write_all(resp.as_bytes()).await;
                    }
                }
            }
        }
    });

    Ok(OAuthStartResult {
        auth_url: auth_url.to_string(),
        redirect_uri: REDIRECT_URI.to_string(),
    })
}

/// Manual fallback: if the user copies the redirect URL or code from Safari and pastes it in Settings.
#[tauri::command]
pub async fn complete_google_oauth_manual(
    app: AppHandle,
    pending: State<'_, PendingOAuthState>,
    code_or_url: String,
) -> Result<AuthStatus, String> {
    let verifier = {
        let guard = pending
            .pkce_verifier
            .lock()
            .map_err(|_| "OAuth state lock poisoned".to_string())?;
        guard
            .clone()
            .ok_or_else(|| "No active OAuth session. Tap 'Sign in with Google' first.".to_string())?
    };

    let code = if code_or_url.trim().starts_with("http") {
        let parsed = Url::parse(code_or_url.trim()).map_err(|e| format!("Invalid URL: {e}"))?;
        parsed
            .query_pairs()
            .find(|(k, _)| k == "code")
            .map(|(_, v)| v.to_string())
            .ok_or_else(|| "Could not find ?code= in pasted URL.".to_string())?
    } else {
        code_or_url.trim().to_string()
    };

    exchange_code_for_tokens(&app, &code, &verifier).await?;
    get_google_auth_status(app)
}

fn extract_code_from_http_request(req: &str) -> Option<String> {
    let first_line = req.lines().next()?;
    let path = first_line.split_whitespace().nth(1)?;
    let url = Url::parse(&format!("http://127.0.0.1:48912{path}")).ok()?;
    url.query_pairs()
        .find(|(k, _)| k == "code")
        .map(|(_, v)| v.to_string())
}

async fn exchange_code_for_tokens(
    app: &AppHandle,
    code: &str,
    verifier: &str,
) -> Result<GoogleTokens, String> {
    let settings = storage::load_settings(app)?;
    let client = reqwest::Client::new();

    let mut form = vec![
        ("client_id", settings.google_client_id.trim().to_string()),
        ("code", code.to_string()),
        ("code_verifier", verifier.to_string()),
        ("grant_type", "authorization_code".to_string()),
        ("redirect_uri", REDIRECT_URI.to_string()),
    ];
    if !settings.google_client_secret.trim().is_empty() {
        form.push((
            "client_secret",
            settings.google_client_secret.trim().to_string(),
        ));
    }

    let resp = client
        .post("https://oauth2.googleapis.com/token")
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Token exchange network error: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Google token exchange failed: {txt}"));
    }

    let parsed: TokenResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid token JSON: {e}"))?;

    let existing = storage::load_tokens(app)?.unwrap_or_default();
    let tokens = GoogleTokens {
        access_token: parsed.access_token,
        refresh_token: parsed.refresh_token.or(existing.refresh_token),
        expires_at: Utc::now().timestamp() + parsed.expires_in.unwrap_or(3600) - 60,
    };

    storage::save_tokens(app, &tokens)?;
    Ok(tokens)
}

pub async fn get_valid_access_token(app: &AppHandle) -> Result<String, String> {
    let tokens = storage::load_tokens(app)?
        .ok_or_else(|| "Google account not connected. Open Settings to sign in.".to_string())?;

    if Utc::now().timestamp() < tokens.expires_at && !tokens.access_token.is_empty() {
        return Ok(tokens.access_token);
    }

    let refresh_token = tokens
        .refresh_token
        .clone()
        .ok_or_else(|| "Google session expired. Please sign in again in Settings.".to_string())?;

    let settings = storage::load_settings(app)?;
    let client = reqwest::Client::new();
    let mut form = vec![
        ("client_id", settings.google_client_id.trim().to_string()),
        ("refresh_token", refresh_token.clone()),
        ("grant_type", "refresh_token".to_string()),
    ];
    if !settings.google_client_secret.trim().is_empty() {
        form.push((
            "client_secret",
            settings.google_client_secret.trim().to_string(),
        ));
    }

    let resp = client
        .post("https://oauth2.googleapis.com/token")
        .form(&form)
        .send()
        .await
        .map_err(|e| format!("Refresh token error: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Google token refresh failed: {txt}"));
    }

    let parsed: TokenResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid refresh JSON: {e}"))?;

    let updated = GoogleTokens {
        access_token: parsed.access_token.clone(),
        refresh_token: Some(refresh_token),
        expires_at: Utc::now().timestamp() + parsed.expires_in.unwrap_or(3600) - 60,
    };
    storage::save_tokens(app, &updated)?;
    Ok(updated.access_token)
}
