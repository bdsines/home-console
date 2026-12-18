use crate::google_auth::get_valid_access_token;
use crate::ical;
use crate::icloud_caldav;
use crate::storage;
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IcalFeedPreview {
    pub normalized_url: String,
    pub calendar_name: Option<String>,
    pub upcoming_count: usize,
}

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
pub async fn test_ical_feed(url: String) -> Result<IcalFeedPreview, String> {
    let normalized_url = ical::normalize_ical_url(&url)?;
    let raw = ical::fetch_ical_text(&normalized_url).await?;
    let now = Utc::now();
    let parsed = ical::parse_ical_events(
        &raw,
        "preview",
        "",
        "#38bdf8",
        now - Duration::hours(24),
        now + Duration::days(30),
    );
    Ok(IcalFeedPreview {
        normalized_url,
        calendar_name: parsed.calendar_name,
        upcoming_count: parsed.events.len(),
    })
}

#[tauri::command]
pub async fn fetch_calendar_events(
    app: AppHandle,
    days_ahead: Option<i64>,
) -> Result<Vec<CalendarEvent>, String> {
    let settings = storage::load_settings(&app)?;
    let now = Utc::now();
    let window_start = now - Duration::hours(24);
    let window_end = now + Duration::days(days_ahead.unwrap_or(30));
    let time_min = window_start.to_rfc3339();
    let time_max = window_end.to_rfc3339();

    let mut all_events = Vec::new();
    let mut errors: Vec<String> = Vec::new();
    let mut had_source = false;

    // 1. Fetch Google Calendar events if Google account is connected
    if let Ok(token) = get_valid_access_token(&app).await {
        had_source = true;
        match list_google_calendars(app.clone()).await {
            Ok(calendars) => {
                let selected: Vec<CalendarInfo> = if settings.enabled_calendar_ids.is_empty() {
                    calendars
                } else {
                    calendars
                        .into_iter()
                        .filter(|c| settings.enabled_calendar_ids.contains(&c.id))
                        .collect()
                };

                let client = reqwest::Client::new();

                for cal in selected {
                    let encoded_id = url::form_urlencoded::byte_serialize(cal.id.as_bytes())
                        .collect::<String>();
                    let url = format!(
                        "https://www.googleapis.com/calendar/v3/calendars/{encoded_id}/events"
                    );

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
            }
            Err(e) => errors.push(e),
        }
    }

    // 2. Fetch enabled iCalendar (.ics / webcal://) feeds concurrently
    let enabled_feeds: Vec<_> = settings
        .ical_feeds
        .into_iter()
        .filter(|f| f.enabled && !f.url.trim().is_empty())
        .collect();

    if !enabled_feeds.is_empty() {
        had_source = true;
        let mut set = tokio::task::JoinSet::new();
        for feed in enabled_feeds {
            set.spawn(async move {
                let raw = ical::fetch_ical_text(&feed.url).await?;
                let parsed = ical::parse_ical_events(
                    &raw,
                    &feed.id,
                    &feed.name,
                    &feed.color,
                    window_start,
                    window_end,
                );
                Ok::<Vec<CalendarEvent>, String>(parsed.events)
            });
        }

        while let Some(res) = set.join_next().await {
            match res {
                Ok(Ok(mut evs)) => all_events.append(&mut evs),
                Ok(Err(e)) => errors.push(e),
                Err(e) => errors.push(format!("iCalendar task failed: {e}")),
            }
        }
    }

    // 3. Fetch private iCloud CalDAV calendars if connected
    if let Ok(Some(_)) = storage::load_icloud_credentials(&app) {
        had_source = true;
        match icloud_caldav::fetch_icloud_events(
            &app,
            &settings.enabled_icloud_calendar_ids,
            window_start,
            window_end,
        )
        .await
        {
            Ok(mut evs) => all_events.append(&mut evs),
            Err(e) => errors.push(e),
        }
    }

    if !had_source {
        return Ok(Vec::new());
    }

    if all_events.is_empty() && !errors.is_empty() {
        return Err(errors.join(" · "));
    }

    all_events.sort_by(|a, b| a.start.cmp(&b.start));
    Ok(all_events)
}

#[tauri::command]
pub async fn create_calendar_event(
    app: AppHandle,
    title: String,
    start: String,
    end: Option<String>,
    all_day: Option<bool>,
    location: Option<String>,
    calendar_name: Option<String>,
) -> Result<CalendarEvent, String> {
    let token = get_valid_access_token(&app).await?;
    let calendars = list_google_calendars(app.clone()).await?;

    // Default to "Family" calendar if it exists, otherwise primary
    let wanted = calendar_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Family")
        .to_lowercase();

    let target_cal = calendars
        .iter()
        .find(|c| c.summary.to_lowercase() == wanted)
        .or_else(|| calendars.iter().find(|c| c.summary.to_lowercase().contains(&wanted)))
        .or_else(|| calendars.iter().find(|c| c.primary))
        .or_else(|| calendars.first())
        .cloned()
        .ok_or_else(|| "No Google Calendar found on this account.".to_string())?;

    let is_all_day = all_day.unwrap_or_else(|| !start.contains('T'));
    let end_val = end.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| {
        if is_all_day {
            start.clone()
        } else if let Ok(dt) = chrono::DateTime::parse_from_rfc3339(&start) {
            (dt + Duration::hours(1)).to_rfc3339()
        } else {
            start.clone()
        }
    });

    let mut payload = if is_all_day {
        serde_json::json!({
            "summary": title.trim(),
            "start": { "date": start.trim() },
            "end": { "date": end_val.trim() },
        })
    } else {
        serde_json::json!({
            "summary": title.trim(),
            "start": { "dateTime": start.trim() },
            "end": { "dateTime": end_val.trim() },
        })
    };

    if let Some(ref loc) = location {
        if !loc.trim().is_empty() {
            payload["location"] = serde_json::json!(loc.trim());
        }
    }

    let encoded_id =
        url::form_urlencoded::byte_serialize(target_cal.id.as_bytes()).collect::<String>();
    let url = format!("https://www.googleapis.com/calendar/v3/calendars/{encoded_id}/events");

    let client = reqwest::Client::new();
    let resp = client
        .post(&url)
        .bearer_auth(&token)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Create calendar event failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let txt = resp.text().await.unwrap_or_default();
        if status.as_u16() == 403 {
            return Err("Calendar write permission missing. Please Sign out & Sign in again in Settings › Google.".to_string());
        }
        return Err(format!("Google Calendar create error ({status}): {txt}"));
    }

    let created: GEventItem = resp
        .json()
        .await
        .map_err(|e| format!("Parse created event failed: {e}"))?;

    Ok(CalendarEvent {
        id: created.id.unwrap_or_else(|| format!("{}-{}", target_cal.id, start)),
        calendar_id: target_cal.id,
        calendar_name: target_cal.summary,
        color: target_cal.background_color,
        title: created.summary.unwrap_or(title),
        location: created.location.or(location),
        start,
        end: end_val,
        all_day: is_all_day,
    })
}
