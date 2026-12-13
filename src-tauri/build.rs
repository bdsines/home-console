use std::fs;
use std::path::Path;

fn main() {
    println!("cargo:rerun-if-env-changed=GOOGLE_CLIENT_ID");
    println!("cargo:rerun-if-env-changed=GOOGLE_CLIENT_SECRET");
    println!("cargo:rerun-if-changed=.oauth_build.json");

    // Xcode strips shell env vars before running `Build Rust Code`, so CI writes
    // a gitignored `.oauth_build.json` file that we read here and forward via cargo:rustc-env.
    let mut client_id = std::env::var("GOOGLE_CLIENT_ID").unwrap_or_default();
    let mut client_secret = std::env::var("GOOGLE_CLIENT_SECRET").unwrap_or_default();

    let cfg_path = Path::new(".oauth_build.json");
    if (client_id.trim().is_empty() || client_secret.trim().is_empty()) && cfg_path.exists() {
        if let Ok(raw) = fs::read_to_string(cfg_path) {
            if client_id.trim().is_empty() {
                if let Some(val) = extract_json_string(&raw, "client_id") {
                    client_id = val;
                }
            }
            if client_secret.trim().is_empty() {
                if let Some(val) = extract_json_string(&raw, "client_secret") {
                    client_secret = val;
                }
            }
        }
    }

    if !client_id.trim().is_empty() {
        println!("cargo:rustc-env=GOOGLE_CLIENT_ID={}", client_id.trim());
    }
    if !client_secret.trim().is_empty() {
        println!(
            "cargo:rustc-env=GOOGLE_CLIENT_SECRET={}",
            client_secret.trim()
        );
    }

    tauri_build::build()
}

fn extract_json_string(raw: &str, key: &str) -> Option<String> {
    let needle = format!("\"{key}\"");
    let start = raw.find(&needle)? + needle.len();
    let rest = &raw[start..];
    let colon = rest.find(':')?;
    let after_colon = rest[colon + 1..].trim_start();
    if !after_colon.starts_with('"') {
        return None;
    }
    let inner = &after_colon[1..];
    let end = inner.find('"')?;
    Some(inner[..end].to_string())
}
