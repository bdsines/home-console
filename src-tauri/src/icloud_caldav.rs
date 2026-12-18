use crate::calendar::{CalendarEvent, CalendarInfo};
use crate::ical;
use crate::storage::{self, ICloudCredentials};
use chrono::{DateTime, Utc};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use tauri::AppHandle;

const ICLOUD_CALDAV_ROOT: &str = "https://caldav.icloud.com/";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ICloudStatus {
    pub connected: bool,
    pub apple_id: Option<String>,
}

fn is_apple_host(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    h == "icloud.com"
        || h.ends_with(".icloud.com")
        || h == "me.com"
        || h.ends_with(".me.com")
        || h == "mac.com"
        || h.ends_with(".mac.com")
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("FamilyConsole/0.1 (CalDAV)")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))
}

/// Send a WebDAV/CalDAV request (`PROPFIND` or `REPORT`), manually following
/// redirects to Apple iCloud shards (`pXX-caldav.icloud.com`) while preserving Basic Auth.
async fn caldav_request(
    client: &reqwest::Client,
    method: Method,
    start_url: &str,
    depth: &str,
    body: &str,
    apple_id: &str,
    app_password: &str,
) -> Result<(String, String), String> {
    let mut current_url = start_url.to_string();

    for _ in 0..6 {
        let parsed_url =
            url::Url::parse(&current_url).map_err(|e| format!("Invalid CalDAV URL: {e}"))?;
        let host = parsed_url.host_str().unwrap_or_default();
        if !is_apple_host(host) {
            return Err(format!("Refusing to send iCloud credentials to host: {host}"));
        }

        let resp = client
            .request(method.clone(), &current_url)
            .basic_auth(apple_id, Some(app_password))
            .header("Depth", depth)
            .header("Content-Type", "application/xml; charset=utf-8")
            .body(body.to_string())
            .send()
            .await
            .map_err(|e| format!("iCloud CalDAV request failed: {e}"))?;

        let status = resp.status();
        if status.is_redirection() {
            if let Some(loc) = resp.headers().get(reqwest::header::LOCATION) {
                let loc_str = loc.to_str().unwrap_or_default().trim();
                let next_url = parsed_url
                    .join(loc_str)
                    .map_err(|e| format!("Invalid redirect URL: {e}"))?;
                current_url = next_url.to_string();
                continue;
            }
        }

        if status.as_u16() == 401 || status.as_u16() == 403 {
            return Err(
                "iCloud authentication failed. Check your Apple ID and use an App-Specific Password from account.apple.com."
                    .to_string(),
            );
        }

        if !status.is_success() && status.as_u16() != 207 {
            let txt = resp.text().await.unwrap_or_default();
            let snippet: String = txt.chars().take(180).collect();
            return Err(format!("iCloud CalDAV error ({status}): {snippet}"));
        }

        let text = resp
            .text()
            .await
            .map_err(|e| format!("Failed reading iCloud CalDAV response: {e}"))?;
        return Ok((current_url, text));
    }

    Err("Too many redirects from iCloud CalDAV.".to_string())
}

// ── Minimal Namespace-Agnostic XML Helpers ──────────────────────────────────

/// Return the inner contents of all elements matching local tag name `local_name`
/// (ignoring any namespace prefix such as `d:`, `D:`, `cal:`, `c:`, `ns0:`).
fn extract_blocks(xml: &str, local_name: &str) -> Vec<String> {
    let mut results = Vec::new();
    let lower = xml.to_ascii_lowercase();
    let target = local_name.to_ascii_lowercase();
    let bytes = lower.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        let Some(rel_lt) = lower[i..].find('<') else {
            break;
        };
        let open_start = i + rel_lt;
        let Some(rel_gt) = lower[open_start..].find('>') else {
            break;
        };
        let open_end = open_start + rel_gt;
        let tag_header = &lower[open_start + 1..open_end];

        // Skip comments, processing instructions, CDATA, closing tags
        if tag_header.starts_with('/')
            || tag_header.starts_with('!')
            || tag_header.starts_with('?')
        {
            i = open_end + 1;
            continue;
        }

        let self_closing = tag_header.trim_end().ends_with('/');
        let raw_name = tag_header
            .split(|c: char| c.is_ascii_whitespace() || c == '/')
            .next()
            .unwrap_or("");
        let tag_local = raw_name.rsplit(':').next().unwrap_or(raw_name);

        if tag_local == target {
            if self_closing {
                results.push(String::new());
                i = open_end + 1;
                continue;
            }

            // Scan forward tracking nesting depth of the same local tag
            let content_start = open_end + 1;
            let mut depth = 1usize;
            let mut j = content_start;
            let mut content_end = None;

            while j < bytes.len() {
                let Some(next_lt_rel) = lower[j..].find('<') else {
                    break;
                };
                let lt = j + next_lt_rel;

                // Skip CDATA blocks cleanly
                if lower[lt..].starts_with("<![cdata[") {
                    if let Some(cdata_end) = lower[lt..].find("]]>") {
                        j = lt + cdata_end + 3;
                        continue;
                    } else {
                        break;
                    }
                }

                let Some(next_gt_rel) = lower[lt..].find('>') else {
                    break;
                };
                let gt = lt + next_gt_rel;
                let hdr = &lower[lt + 1..gt];

                if hdr.starts_with('!') || hdr.starts_with('?') {
                    j = gt + 1;
                    continue;
                }

                let is_close = hdr.starts_with('/');
                let is_self = !is_close && hdr.trim_end().ends_with('/');
                let name_slice = if is_close { &hdr[1..] } else { hdr };
                let rname = name_slice
                    .split(|c: char| c.is_ascii_whitespace() || c == '/')
                    .next()
                    .unwrap_or("");
                let lcl = rname.rsplit(':').next().unwrap_or(rname);

                if lcl == target {
                    if is_close {
                        depth -= 1;
                        if depth == 0 {
                            content_end = Some(lt);
                            j = gt + 1;
                            break;
                        }
                    } else if !is_self {
                        depth += 1;
                    }
                }
                j = gt + 1;
            }

            if let Some(end_idx) = content_end {
                results.push(xml[content_start..end_idx].to_string());
                i = j;
                continue;
            }
        }

        i = open_end + 1;
    }

    results
}

fn extract_first_inner(xml: &str, local_name: &str) -> Option<String> {
    extract_blocks(xml, local_name).into_iter().next()
}

fn has_tag(xml: &str, local_name: &str) -> bool {
    !extract_blocks(xml, local_name).is_empty()
}

fn unescape_xml(raw: &str) -> String {
    let trimmed = raw.trim();
    let unwrapped = if let Some(rest) = trimmed.strip_prefix("<![CDATA[") {
        rest.strip_suffix("]]>").unwrap_or(rest)
    } else {
        trimmed
    };

    let mut out = String::with_capacity(unwrapped.len());
    let mut chars = unwrapped.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '&' {
            let mut entity = String::new();
            let mut closed = false;
            for next in chars.by_ref() {
                if next == ';' {
                    closed = true;
                    break;
                }
                entity.push(next);
                if entity.len() > 12 {
                    break;
                }
            }
            if closed {
                match entity.as_str() {
                    "amp" => out.push('&'),
                    "lt" => out.push('<'),
                    "gt" => out.push('>'),
                    "quot" => out.push('"'),
                    "apos" => out.push('\''),
                    s if s.starts_with("#x") || s.starts_with("#X") => {
                        if let Ok(code) = u32::from_str_radix(&s[2..], 16) {
                            if let Some(c) = char::from_u32(code) {
                                out.push(c);
                            }
                        }
                    }
                    s if s.starts_with('#') => {
                        if let Ok(code) = s[1..].parse::<u32>() {
                            if let Some(c) = char::from_u32(code) {
                                out.push(c);
                            }
                        }
                    }
                    _ => {
                        out.push('&');
                        out.push_str(&entity);
                        out.push(';');
                    }
                }
            } else {
                out.push('&');
                out.push_str(&entity);
            }
        } else {
            out.push(ch);
        }
    }
    out
}

fn normalize_apple_color(raw: Option<String>) -> String {
    let Some(s) = raw else {
        return "#38bdf8".to_string();
    };
    let trimmed = s.trim();
    if trimmed.starts_with('#') && trimmed.len() == 9 {
        // Apple returns #RRGGBBAA — strip alpha so `${color}33` works in CSS
        trimmed[..7].to_string()
    } else if trimmed.starts_with('#') && (trimmed.len() == 7 || trimmed.len() == 4) {
        trimmed.to_string()
    } else {
        "#38bdf8".to_string()
    }
}

fn resolve_href(base_url: &str, href: &str) -> Result<String, String> {
    let base = url::Url::parse(base_url).map_err(|e| format!("Invalid base URL: {e}"))?;
    let joined = base
        .join(href.trim())
        .map_err(|e| format!("Invalid href '{href}': {e}"))?;
    Ok(joined.to_string())
}

fn parse_calendars_from_multistatus(base_url: &str, xml: &str) -> Vec<CalendarInfo> {
    let mut calendars = Vec::new();
    let base_normalized = base_url.trim_end_matches('/');

    for resp in extract_blocks(xml, "response") {
        let Some(href_raw) = extract_first_inner(&resp, "href") else {
            continue;
        };
        let href = unescape_xml(&href_raw);
        let Ok(full_url) = resolve_href(base_url, &href) else {
            continue;
        };

        // Skip the calendar-home-set root itself
        if full_url.trim_end_matches('/') == base_normalized {
            continue;
        }

        let Some(rt) = extract_first_inner(&resp, "resourcetype") else {
            continue;
        };
        if !has_tag(&rt, "calendar") {
            continue;
        }

        // Skip VTODO-only collections (Apple Reminders lists)
        if let Some(comp_set) = extract_first_inner(&resp, "supported-calendar-component-set") {
            if !comp_set.to_ascii_uppercase().contains("VEVENT") {
                continue;
            }
        }

        let summary = extract_first_inner(&resp, "displayname")
            .map(|s| unescape_xml(&s))
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "iCloud Calendar".to_string());

        let color = normalize_apple_color(
            extract_first_inner(&resp, "calendar-color").map(|s| unescape_xml(&s)),
        );

        calendars.push(CalendarInfo {
            id: full_url,
            summary,
            background_color: color,
            primary: calendars.is_empty(),
        });
    }

    calendars
}

async fn discover_calendar_home(
    client: &reqwest::Client,
    apple_id: &str,
    app_password: &str,
) -> Result<String, String> {
    let propfind = Method::from_bytes(b"PROPFIND").unwrap();

    // 1. Discover current-user-principal
    let principal_body = r#"<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:">
  <d:prop>
    <d:current-user-principal/>
  </d:prop>
</d:propfind>"#;

    let (eff_root_url, principal_xml) = caldav_request(
        client,
        propfind.clone(),
        ICLOUD_CALDAV_ROOT,
        "0",
        principal_body,
        apple_id,
        app_password,
    )
    .await?;

    let principal_block = extract_first_inner(&principal_xml, "current-user-principal")
        .ok_or_else(|| "Could not find iCloud user principal in CalDAV response.".to_string())?;
    let principal_href = extract_first_inner(&principal_block, "href")
        .map(|s| unescape_xml(&s))
        .ok_or_else(|| "Missing href in iCloud user principal.".to_string())?;
    let principal_url = resolve_href(&eff_root_url, &principal_href)?;

    // 2. Discover calendar-home-set
    let home_body = r#"<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <c:calendar-home-set/>
  </d:prop>
</d:propfind>"#;

    let (eff_principal_url, home_xml) = caldav_request(
        client,
        propfind,
        &principal_url,
        "0",
        home_body,
        apple_id,
        app_password,
    )
    .await?;

    let home_block = extract_first_inner(&home_xml, "calendar-home-set")
        .ok_or_else(|| "Could not find iCloud calendar home set.".to_string())?;
    let home_href = extract_first_inner(&home_block, "href")
        .map(|s| unescape_xml(&s))
        .ok_or_else(|| "Missing href in iCloud calendar home set.".to_string())?;
    resolve_href(&eff_principal_url, &home_href)
}

async fn list_calendars_at_home(
    client: &reqwest::Client,
    home_url: &str,
    apple_id: &str,
    app_password: &str,
) -> Result<Vec<CalendarInfo>, String> {
    let propfind = Method::from_bytes(b"PROPFIND").unwrap();
    let list_body = r#"<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/">
  <d:prop>
    <d:displayname/>
    <d:resourcetype/>
    <a:calendar-color/>
    <c:supported-calendar-component-set/>
  </d:prop>
</d:propfind>"#;

    let (eff_home_url, list_xml) = caldav_request(
        client,
        propfind,
        home_url,
        "1",
        list_body,
        apple_id,
        app_password,
    )
    .await?;

    Ok(parse_calendars_from_multistatus(&eff_home_url, &list_xml))
}

async fn resolve_home_and_list(
    app: &AppHandle,
    creds: &mut ICloudCredentials,
) -> Result<Vec<CalendarInfo>, String> {
    let client = build_client()?;

    if let Some(ref cached_home) = creds.calendar_home_url {
        if let Ok(cals) =
            list_calendars_at_home(&client, cached_home, &creds.apple_id, &creds.app_password).await
        {
            return Ok(cals);
        }
    }

    let home_url = discover_calendar_home(&client, &creds.apple_id, &creds.app_password).await?;
    let cals =
        list_calendars_at_home(&client, &home_url, &creds.apple_id, &creds.app_password).await?;
    creds.calendar_home_url = Some(home_url);
    let _ = storage::save_icloud_credentials(app, creds);
    Ok(cals)
}

/// Fetch all events from enabled private iCloud calendars within `[window_start, window_end]`.
pub async fn fetch_icloud_events(
    app: &AppHandle,
    enabled_ids: &[String],
    window_start: DateTime<Utc>,
    window_end: DateTime<Utc>,
) -> Result<Vec<CalendarEvent>, String> {
    let Some(mut creds) = storage::load_icloud_credentials(app)? else {
        return Ok(Vec::new());
    };

    let calendars = resolve_home_and_list(app, &mut creds).await?;
    let selected: Vec<CalendarInfo> = if enabled_ids.is_empty() {
        calendars
    } else {
        calendars
            .into_iter()
            .filter(|c| enabled_ids.contains(&c.id))
            .collect()
    };

    if selected.is_empty() {
        return Ok(Vec::new());
    }

    let start_fmt = window_start.format("%Y%m%dT%H%M%SZ").to_string();
    let end_fmt = window_end.format("%Y%m%dT%H%M%SZ").to_string();
    let report_body = format!(
        r#"<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:getetag/>
    <c:calendar-data/>
  </d:prop>
  <c:filter>
    <c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VEVENT">
        <c:time-range start="{start_fmt}" end="{end_fmt}"/>
      </c:comp-filter>
    </c:comp-filter>
  </c:filter>
</c:calendar-query>"#
    );

    let client = build_client()?;
    let mut set = tokio::task::JoinSet::new();

    for cal in selected {
        let client_clone = client.clone();
        let body_clone = report_body.clone();
        let apple_id = creds.apple_id.clone();
        let app_password = creds.app_password.clone();

        set.spawn(async move {
            let report_method = Method::from_bytes(b"REPORT").unwrap();
            let (_eff, xml) = caldav_request(
                &client_clone,
                report_method,
                &cal.id,
                "1",
                &body_clone,
                &apple_id,
                &app_password,
            )
            .await?;

            let mut evs = Vec::new();
            for data_block in extract_blocks(&xml, "calendar-data") {
                let ics_text = unescape_xml(&data_block);
                let parsed = ical::parse_ical_events(
                    &ics_text,
                    &cal.id,
                    &cal.summary,
                    &cal.background_color,
                    window_start,
                    window_end,
                );
                evs.extend(parsed.events);
            }
            Ok::<Vec<CalendarEvent>, String>(evs)
        });
    }

    let mut all_events = Vec::new();
    let mut errors = Vec::new();
    while let Some(res) = set.join_next().await {
        match res {
            Ok(Ok(mut evs)) => all_events.append(&mut evs),
            Ok(Err(e)) => errors.push(e),
            Err(e) => errors.push(format!("iCloud task failed: {e}")),
        }
    }

    if all_events.is_empty() && !errors.is_empty() {
        return Err(errors.join(" · "));
    }

    Ok(all_events)
}

#[tauri::command]
pub fn get_icloud_status(app: AppHandle) -> Result<ICloudStatus, String> {
    let creds = storage::load_icloud_credentials(&app)?;
    Ok(match creds {
        Some(c) if !c.apple_id.trim().is_empty() && !c.app_password.trim().is_empty() => {
            ICloudStatus {
                connected: true,
                apple_id: Some(c.apple_id),
            }
        }
        _ => ICloudStatus {
            connected: false,
            apple_id: None,
        },
    })
}

#[tauri::command]
pub async fn connect_icloud(
    app: AppHandle,
    apple_id: String,
    app_password: String,
) -> Result<Vec<CalendarInfo>, String> {
    let clean_id = apple_id.trim().to_string();
    let clean_pw = app_password.trim().to_string();
    if clean_id.is_empty() || clean_pw.is_empty() {
        return Err("Please enter both your Apple ID email and App-Specific Password.".to_string());
    }

    let client = build_client()?;
    let home_url = discover_calendar_home(&client, &clean_id, &clean_pw).await?;
    let calendars = list_calendars_at_home(&client, &home_url, &clean_id, &clean_pw).await?;

    storage::save_icloud_credentials(
        &app,
        &ICloudCredentials {
            apple_id: clean_id,
            app_password: clean_pw,
            calendar_home_url: Some(home_url),
        },
    )?;

    Ok(calendars)
}

#[tauri::command]
pub fn disconnect_icloud(app: AppHandle) -> Result<(), String> {
    storage::clear_icloud_credentials(&app)
}

#[tauri::command]
pub async fn list_icloud_calendars(app: AppHandle) -> Result<Vec<CalendarInfo>, String> {
    let Some(mut creds) = storage::load_icloud_credentials(&app)? else {
        return Ok(Vec::new());
    };
    resolve_home_and_list(&app, &mut creds).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn test_parse_icloud_principal_and_calendar_list() {
        let principal_xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<multistatus xmlns="DAV:">
  <response>
    <href>/</href>
    <propstat>
      <prop>
        <current-user-principal>
          <href>/123456789/principal/</href>
        </current-user-principal>
      </prop>
      <status>HTTP/1.1 200 OK</status>
    </propstat>
  </response>
</multistatus>"#;

        let p_block = extract_first_inner(principal_xml, "current-user-principal").unwrap();
        let href = unescape_xml(&extract_first_inner(&p_block, "href").unwrap());
        assert_eq!(href, "/123456789/principal/");

        let list_xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<D:multistatus xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:A="http://apple.com/ns/ical/">
  <D:response>
    <D:href>/123456789/calendars/</D:href>
    <D:propstat>
      <D:prop><D:resourcetype><D:collection/></D:resourcetype></D:prop>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/123456789/calendars/home/</D:href>
    <D:propstat>
      <D:prop>
        <D:displayname>Family &amp; Home</D:displayname>
        <D:resourcetype><D:collection/><C:calendar/></D:resourcetype>
        <A:calendar-color>#1BADF8FF</A:calendar-color>
        <C:supported-calendar-component-set><C:comp name="VEVENT"/></C:supported-calendar-component-set>
      </D:prop>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/123456789/calendars/tasks/</D:href>
    <D:propstat>
      <D:prop>
        <D:displayname>Reminders</D:displayname>
        <D:resourcetype><D:collection/><C:calendar/></D:resourcetype>
        <C:supported-calendar-component-set><C:comp name="VTODO"/></C:supported-calendar-component-set>
      </D:prop>
    </D:propstat>
  </D:response>
</D:multistatus>"#;

        let cals = parse_calendars_from_multistatus(
            "https://p42-caldav.icloud.com/123456789/calendars/",
            list_xml,
        );
        assert_eq!(cals.len(), 1);
        assert_eq!(cals[0].summary, "Family & Home");
        assert_eq!(cals[0].background_color, "#1BADF8");
        assert_eq!(
            cals[0].id,
            "https://p42-caldav.icloud.com/123456789/calendars/home/"
        );
    }

    #[test]
    fn test_extract_report_calendar_data() {
        let report_xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<multistatus xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <response>
    <href>/123/calendars/home/abc.ics</href>
    <propstat>
      <prop>
        <C:calendar-data>BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:icloud-1
DTSTART:20261220T160000Z
DTEND:20261220T170000Z
SUMMARY:Dentist &amp; Checkup
END:VEVENT
END:VCALENDAR</C:calendar-data>
      </prop>
    </propstat>
  </response>
</multistatus>"#;

        let blocks = extract_blocks(report_xml, "calendar-data");
        assert_eq!(blocks.len(), 1);
        let ics = unescape_xml(&blocks[0]);
        let win_start = Utc.with_ymd_and_hms(2026, 12, 18, 0, 0, 0).unwrap();
        let win_end = Utc.with_ymd_and_hms(2026, 12, 30, 0, 0, 0).unwrap();
        let parsed = ical::parse_ical_events(&ics, "ic-1", "Family", "#1BADF8", win_start, win_end);
        assert_eq!(parsed.events.len(), 1);
        assert_eq!(parsed.events[0].title, "Dentist & Checkup");
    }
}
