mod calendar;
mod google_auth;
mod photos;
mod storage;
mod weather;

use google_auth::PendingOAuthState;
use storage::AppSettings;
use tauri::AppHandle;

#[tauri::command]
fn get_settings(app: AppHandle) -> Result<AppSettings, String> {
    storage::load_settings(&app)
}

#[tauri::command]
fn update_settings(app: AppHandle, settings: AppSettings) -> Result<AppSettings, String> {
    storage::save_settings(&app, &settings)?;
    Ok(settings)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(PendingOAuthState::default())
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            google_auth::get_google_auth_status,
            google_auth::start_google_oauth,
            google_auth::complete_google_oauth_manual,
            google_auth::disconnect_google,
            calendar::list_google_calendars,
            calendar::fetch_calendar_events,
            photos::create_photo_picker_session,
            photos::poll_photo_picker_session,
            photos::import_picked_photos,
            photos::list_cached_photos,
            photos::get_photo_data_url,
            photos::delete_cached_photo,
            photos::clear_cached_photos,
            weather::search_cities,
            weather::fetch_weather,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Family Console");
}
