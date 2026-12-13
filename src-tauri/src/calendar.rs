use crate::google_auth::get_valid_access_token;
use crate::storage;
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarInfo {
    pub id: String,
    pub summary: String,
    pub background_color: String,
    pub primary: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarEvent {
    pub id: String,
    pub calendar_id: String,
    pub calendar_name: String,
    pub color: String,
    pub title: String,
    pub location: Option<String>,
    pub start: String,
    pub end: String,
    pub all_day: bool,
}

#[derive(Debug, Deserialize)]
struct GCalendarList {
    items: Option<Vec<GCalendarListItem>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GCalendarListItem {
    id: String,
    summary: Option<String>,
    background_color: Option<String>,
    primary: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GEventsResponse {
    items: Option<Vec<GEventItem>>,
    next_page_token: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GEventItem {
    id: Option<String>,
    status: Option<String>,
    summary: Option<String>,
    location: Option<String>,
    start: Option<GEventDateTime>,
    end: Option<GEventDateTime>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GEventDateTime {
    date_time: Option<String>,
    date: Option<String>,
}

#[tauri::command]
pub async fn list_google_calendars(app: AppHandle) -> Result<Vec<CalendarInfo>, String> {
    let token = get_valid_access_token(&app).await?;
    let client = reqwest::Client::new();

    let resp = client
        .get("https://www.googleapis.com/calendar/v3/users/me/calendarList")
        .bearer_auth(&token)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch calendars: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Google Calendar API error: {txt}"));
    }

    let list: GCalendarList = resp
        .json()
        .await
        .map_err(|e| format!("Parse calendar list failed: {e}"))?;

    let calendars = list
        .items
        .unwrap_or_default()
        .into_iter()
        .map(|item| CalendarInfo {
            id: item.id,
            summary: item.summary.unwrap_or_else(|| "Calendar".to_string()),
            background_color: item
                .background_color
                .unwrap_or_else(|| "#38bdf8".to_string()),
            primary: item.primary.unwrap_or(false),
        })
        .collect();

    Ok(calendars)
}

#[tauri::command]
pub async fn fetch_calendar_events(
    app: AppHandle,
    days_ahead: Option<i64>,
) -> Result<Vec<CalendarEvent>, String> {
    let token = get_valid_access_token(&app).await?;
    let settings = storage::load_settings(&app)?;
    let calendars = list_google_calendars(app.clone()).await?;

    let selected: Vec<CalendarInfo> = if settings.enabled_calendar_ids.is_empty() {
        calendars
    } else {
        calendars
            .into_iter()
            .filter(|c| settings.enabled_calendar_ids.contains(&c.id))
            .collect()
    };

    // Look back 24h so every single event from Today (morning + all-day) is always included
    let now = Utc::now();
    let time_min = (now - Duration::hours(24)).to_rfc3339();
    let time_max = (now + Duration::days(days_ahead.unwrap_or(14))).to_rfc3339();

    let client = reqwest::Client::new();
    let mut all_events = Vec::new();

    for cal in selected {
        let encoded_id = url::form_urlencoded::byte_serialize(cal.id.as_bytes()).collect::<String>();
        let url = format!("https://www.googleapis.com/calendar/v3/calendars/{encoded_id}/events");

        let mut page_token: Option<String> = None;
        loop {
            let mut req = client
                .get(&url)
                .bearer_auth(&token)
                .query(&[
                    ("timeMin", time_min.as_str()),
                    ("timeMax", time_max.as_str()),
                    ("singleEvents", "true"),
                    ("orderBy", "startTime"),
                    ("showDeleted", "false"),
                    ("maxResults", "250"),
                ]);

            if let Some(ref pt) = page_token {
                req = req.query(&[("pageToken", pt.as_str())]);
            }

            let Ok(resp) = req.send().await else { break };
            if !resp.status().is_success() {
                break;
            }

            let Ok(parsed) = resp.json::<GEventsResponse>().await else {
                break;
            };

            for ev in parsed.items.unwrap_or_default() {
                if ev.status.as_deref() == Some("cancelled") {
                    continue;
                }
                let Some(start_obj) = ev.start else { continue };
                let (start, all_day) = match (start_obj.date_time, start_obj.date) {
                    (Some(dt), _) => (dt, false),
                    (None, Some(d)) => (d, true),
                    _ => continue,
                };
                let end = ev
                    .end
                    .and_then(|e| e.date_time.or(e.date))
                    .unwrap_or_else(|| start.clone());

                all_events.push(CalendarEvent {
                    id: ev.id.unwrap_or_else(|| format!("{}-{}", cal.id, start)),
                    calendar_id: cal.id.clone(),
                    calendar_name: cal.summary.clone(),
                    color: cal.background_color.clone(),
                    title: ev.summary.unwrap_or_else(|| "(No title)".to_string()),
                    location: ev.location,
                    start,
                    end,
                    all_day,
                });
            }

            page_token = parsed.next_page_token;
            if page_token.is_none() {
                break;
            }
        }
    }

    all_events.sort_by(|a, b| a.start.cmp(&b.start));
    Ok(all_events)
}
