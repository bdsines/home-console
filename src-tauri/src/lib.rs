mod assistant;
mod calendar;
mod google_auth;
mod ical;
mod icloud_caldav;
mod photos;
mod storage;
mod tasks;
mod weather;

use google_auth::PendingOAuthState;
use storage::{AppSettings, ChoresProgress};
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

#[tauri::command]
fn get_chores_progress(app: AppHandle) -> Result<ChoresProgress, String> {
    storage::load_chores_progress(&app)
}

#[tauri::command]
fn toggle_chore_completion(
    app: AppHandle,
    date_key: String,
    kid_id: String,
    chore_id: String,
) -> Result<ChoresProgress, String> {
    let mut progress = storage::load_chores_progress(&app)?;
    let day_map = progress.completed_by_date.entry(date_key).or_default();
    let list = day_map.entry(kid_id).or_default();
    if let Some(pos) = list.iter().position(|c| c == &chore_id) {
        list.remove(pos);
    } else {
        list.push(chore_id);
    }
    // Keep only the most recent 14 days so the file stays tiny
    if progress.completed_by_date.len() > 14 {
        let mut keys: Vec<String> = progress.completed_by_date.keys().cloned().collect();
        keys.sort();
        for old_key in keys.into_iter().take(progress.completed_by_date.len() - 14) {
            progress.completed_by_date.remove(&old_key);
        }
    }
    storage::save_chores_progress(&app, &progress)?;
    Ok(progress)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(PendingOAuthState::default())
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            get_chores_progress,
            toggle_chore_completion,
            google_auth::get_google_auth_status,
            google_auth::start_google_oauth,
            google_auth::complete_google_oauth_manual,
            google_auth::disconnect_google,
            calendar::list_google_calendars,
            calendar::fetch_calendar_events,
            calendar::create_calendar_event,
            calendar::test_ical_feed,
            icloud_caldav::get_icloud_status,
            icloud_caldav::connect_icloud,
            icloud_caldav::disconnect_icloud,
            icloud_caldav::list_icloud_calendars,
            tasks::list_google_task_lists,
            tasks::fetch_google_tasks,
            tasks::create_google_task,
            tasks::toggle_google_task,
            tasks::delete_google_task,
            photos::create_photo_picker_session,
            photos::poll_photo_picker_session,
            photos::import_picked_photos,
            photos::list_cached_photos,
            photos::get_photo_data_url,
            photos::delete_cached_photo,
            photos::clear_cached_photos,
            weather::search_cities,
            weather::fetch_weather,
            assistant::ask_assistant,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Family Console");
}
