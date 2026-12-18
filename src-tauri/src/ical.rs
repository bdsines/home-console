use crate::calendar::CalendarEvent;
use chrono::{
    DateTime, Datelike, Duration, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc,
    Weekday,
};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone)]
pub struct ParsedIcal {
    pub calendar_name: Option<String>,
    pub events: Vec<CalendarEvent>,
}

/// Normalize `webcal://` and `webcals://` URLs to `https://` and validate scheme.
pub fn normalize_ical_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Calendar URL cannot be empty.".to_string());
    }
    let lower = trimmed.to_ascii_lowercase();
    let normalized = if lower.starts_with("webcals://") {
        format!("https://{}", &trimmed["webcals://".len()..])
    } else if lower.starts_with("webcal://") {
        format!("https://{}", &trimmed["webcal://".len()..])
    } else if lower.starts_with("https://") || lower.starts_with("http://") {
        trimmed.to_string()
    } else {
        return Err("URL must start with https://, http://, or webcal://".to_string());
    };

    url::Url::parse(&normalized).map_err(|e| format!("Invalid URL: {e}"))?;
    Ok(normalized)
}

pub async fn fetch_ical_text(raw_url: &str) -> Result<String, String> {
    let url = normalize_ical_url(raw_url)?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent("FamilyConsole/0.1 (iCalendar)")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch iCalendar feed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("iCalendar server returned HTTP {}", resp.status()));
    }

    let text = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read iCalendar response: {e}"))?;

    if !text.contains("BEGIN:VCALENDAR") {
        return Err("URL did not return a valid iCalendar (.ics) file.".to_string());
    }

    Ok(text)
}

/// Unfold RFC 5545 folded lines (CRLF/LF followed by a single space or horizontal tab).
fn unfold_lines(raw: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for line in raw.replace("\r\n", "\n").split('\n') {
        let line = line.trim_end_matches('\r');
        if let Some(rest) = line.strip_prefix(' ').or_else(|| line.strip_prefix('\t')) {
            if let Some(last) = out.last_mut() {
                last.push_str(rest);
                continue;
            }
        }
        if !line.is_empty() {
            out.push(line.to_string());
        }
    }
    out
}

/// Parse an iCalendar content line into `(NAME_UPPER, params_map, value)`.
fn parse_content_line(line: &str) -> Option<(String, HashMap<String, String>, String)> {
    // Find first ':' outside double quotes
    let mut in_quotes = false;
    let mut colon_idx = None;
    for (i, ch) in line.char_indices() {
        match ch {
            '"' => in_quotes = !in_quotes,
            ':' if !in_quotes => {
                colon_idx = Some(i);
                break;
            }
            _ => {}
        }
    }
    let idx = colon_idx?;
    let head = &line[..idx];
    let value = line[idx + 1..].to_string();

    // Split head on ';' outside quotes
    let mut parts: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut q = false;
    for ch in head.chars() {
        match ch {
            '"' => q = !q,
            ';' if !q => {
                parts.push(std::mem::take(&mut cur));
            }
            _ => cur.push(ch),
        }
    }
    parts.push(cur);

    let name = parts.first()?.trim().to_ascii_uppercase();
    let mut params = HashMap::new();
    for p in parts.iter().skip(1) {
        if let Some((k, v)) = p.split_once('=') {
            params.insert(k.trim().to_ascii_uppercase(), v.trim().to_string());
        }
    }

    Some((name, params, value))
}

fn unescape_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars();
    while let Some(ch) = chars.next() {
        if ch == '\\' {
            match chars.next() {
                Some('n') | Some('N') => out.push(' '),
                Some(',') => out.push(','),
                Some(';') => out.push(';'),
                Some('\\') => out.push('\\'),
                Some(other) => {
                    out.push('\\');
                    out.push(other);
                }
                None => out.push('\\'),
            }
        } else {
            out.push(ch);
        }
    }
    out
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum IcalTime {
    AllDay(NaiveDate),
    DateTime(DateTime<Utc>),
}

impl IcalTime {
    fn to_utc_start(self) -> DateTime<Utc> {
        match self {
            IcalTime::AllDay(d) => {
                let naive = d.and_hms_opt(0, 0, 0).unwrap();
                Local
                    .from_local_datetime(&naive)
                    .earliest()
                    .map(|dt| dt.with_timezone(&Utc))
                    .unwrap_or_else(|| Utc.from_utc_datetime(&naive))
            }
            IcalTime::DateTime(dt) => dt,
        }
    }

    fn is_all_day(self) -> bool {
        matches!(self, IcalTime::AllDay(_))
    }

    fn to_event_string(self) -> String {
        match self {
            IcalTime::AllDay(d) => d.format("%Y-%m-%d").to_string(),
            IcalTime::DateTime(dt) => dt.to_rfc3339(),
        }
    }

    fn add_duration(self, dur: Duration) -> IcalTime {
        match self {
            IcalTime::AllDay(d) => {
                let days = dur.num_days().max(1);
                IcalTime::AllDay(d + Duration::days(days))
            }
            IcalTime::DateTime(dt) => IcalTime::DateTime(dt + dur),
        }
    }

    fn recurrence_key(self) -> String {
        match self {
            IcalTime::AllDay(d) => d.format("%Y%m%d").to_string(),
            IcalTime::DateTime(dt) => dt.format("%Y%m%dT%H%M%SZ").to_string(),
        }
    }
}

fn parse_ical_time(value: &str, params: &HashMap<String, String>) -> Option<IcalTime> {
    let val = value.trim();
    let is_date_param = params
        .get("VALUE")
        .map(|v| v.eq_ignore_ascii_case("DATE"))
        .unwrap_or(false);

    if is_date_param || (val.len() == 8 && !val.contains('T')) {
        let d = NaiveDate::parse_from_str(val, "%Y%m%d").ok()?;
        return Some(IcalTime::AllDay(d));
    }

    if let Some(stripped) = val.strip_suffix('Z') {
        let naive = NaiveDateTime::parse_from_str(stripped, "%Y%m%dT%H%M%S").ok()?;
        return Some(IcalTime::DateTime(Utc.from_utc_datetime(&naive)));
    }

    // Floating or TZID-qualified local datetime: interpret in local timezone so wall-clock time matches the iPad
    if let Ok(naive) = NaiveDateTime::parse_from_str(val, "%Y%m%dT%H%M%S") {
        let dt = Local
            .from_local_datetime(&naive)
            .earliest()
            .map(|l| l.with_timezone(&Utc))
            .unwrap_or_else(|| Utc.from_utc_datetime(&naive));
        return Some(IcalTime::DateTime(dt));
    }

    if let Ok(dt) = DateTime::parse_from_rfc3339(val) {
        return Some(IcalTime::DateTime(dt.with_timezone(&Utc)));
    }

    None
}

/// Parse a subset of ISO-8601 / RFC 5545 durations such as `P1D`, `PT1H30M`, `P1W`, `PT45M`.
fn parse_ical_duration(raw: &str) -> Option<Duration> {
    let s = raw.trim();
    let (neg, s) = if let Some(rest) = s.strip_prefix('-') {
        (true, rest)
    } else if let Some(rest) = s.strip_prefix('+') {
        (false, rest)
    } else {
        (false, s)
    };
    let s = s.strip_prefix('P')?;
    let mut total_secs: i64 = 0;
    let mut in_time = false;
    let mut num_buf = String::new();

    for ch in s.chars() {
        if ch == 'T' {
            in_time = true;
            continue;
        }
        if ch.is_ascii_digit() {
            num_buf.push(ch);
            continue;
        }
        let n: i64 = num_buf.parse().ok()?;
        num_buf.clear();
        match (in_time, ch) {
            (false, 'W') => total_secs += n * 7 * 86400,
            (false, 'D') => total_secs += n * 86400,
            (true, 'H') => total_secs += n * 3600,
            (true, 'M') => total_secs += n * 60,
            (true, 'S') => total_secs += n,
            _ => return None,
        }
    }

    let dur = Duration::seconds(total_secs);
    Some(if neg { -dur } else { dur })
}

#[derive(Debug, Default)]
struct RawVEvent {
    uid: Option<String>,
    summary: Option<String>,
    location: Option<String>,
    status: Option<String>,
    dtstart: Option<IcalTime>,
    dtend: Option<IcalTime>,
    duration: Option<Duration>,
    rrule: Option<String>,
    exdates: HashSet<String>,
    recurrence_id: Option<String>,
}

#[derive(Debug)]
struct RRule {
    freq: String,
    interval: u32,
    count: Option<usize>,
    until: Option<DateTime<Utc>>,
    byday: Vec<(Option<i32>, Weekday)>,
    bymonthday: Vec<i32>,
    bymonth: Vec<u32>,
}

fn parse_weekday(code: &str) -> Option<Weekday> {
    match code {
        "MO" => Some(Weekday::Mon),
        "TU" => Some(Weekday::Tue),
        "WE" => Some(Weekday::Wed),
        "TH" => Some(Weekday::Thu),
        "FR" => Some(Weekday::Fri),
        "SA" => Some(Weekday::Sat),
        "SU" => Some(Weekday::Sun),
        _ => None,
    }
}

fn parse_rrule(raw: &str) -> Option<RRule> {
    let mut freq = String::new();
    let mut interval: u32 = 1;
    let mut count: Option<usize> = None;
    let mut until: Option<DateTime<Utc>> = None;
    let mut byday: Vec<(Option<i32>, Weekday)> = Vec::new();
    let mut bymonthday: Vec<i32> = Vec::new();
    let mut bymonth: Vec<u32> = Vec::new();

    for part in raw.trim().split(';') {
        let Some((k, v)) = part.split_once('=') else {
            continue;
        };
        match k.trim().to_ascii_uppercase().as_str() {
            "FREQ" => freq = v.trim().to_ascii_uppercase(),
            "INTERVAL" => {
                if let Ok(n) = v.trim().parse::<u32>() {
                    interval = n.max(1);
                }
            }
            "COUNT" => {
                if let Ok(n) = v.trim().parse::<usize>() {
                    count = Some(n);
                }
            }
            "UNTIL" => {
                let empty = HashMap::new();
                if let Some(t) = parse_ical_time(v.trim(), &empty) {
                    until = Some(match t {
                        IcalTime::AllDay(d) => {
                            let naive = d.and_hms_opt(23, 59, 59).unwrap();
                            Utc.from_utc_datetime(&naive)
                        }
                        IcalTime::DateTime(dt) => dt,
                    });
                }
            }
            "BYDAY" => {
                for tok in v.split(',') {
                    let tok = tok.trim().to_ascii_uppercase();
                    if tok.len() >= 2 {
                        let wd_str = &tok[tok.len() - 2..];
                        let ord_str = &tok[..tok.len() - 2];
                        if let Some(wd) = parse_weekday(wd_str) {
                            let ord = if ord_str.is_empty() {
                                None
                            } else {
                                ord_str.parse::<i32>().ok()
                            };
                            byday.push((ord, wd));
                        }
                    }
                }
            }
            "BYMONTHDAY" => {
                for tok in v.split(',') {
                    if let Ok(d) = tok.trim().parse::<i32>() {
                        bymonthday.push(d);
                    }
                }
            }
            "BYMONTH" => {
                for tok in v.split(',') {
                    if let Ok(m) = tok.trim().parse::<u32>() {
                        if (1..=12).contains(&m) {
                            bymonth.push(m);
                        }
                    }
                }
            }
            _ => {}
        }
    }

    if freq.is_empty() {
        return None;
    }

    Some(RRule {
        freq,
        interval,
        count,
        until,
        byday,
        bymonthday,
        bymonth,
    })
}

fn days_in_month(year: i32, month: u32) -> u32 {
    let (next_y, next_m) = if month == 12 {
        (year + 1, 1)
    } else {
        (year, month + 1)
    };
    NaiveDate::from_ymd_opt(next_y, next_m, 1)
        .unwrap()
        .signed_duration_since(NaiveDate::from_ymd_opt(year, month, 1).unwrap())
        .num_days() as u32
}

fn nth_weekday_in_month(year: i32, month: u32, wd: Weekday, ord: i32) -> Option<NaiveDate> {
    let dim = days_in_month(year, month);
    let mut matches = Vec::new();
    for day in 1..=dim {
        if let Some(d) = NaiveDate::from_ymd_opt(year, month, day) {
            if d.weekday() == wd {
                matches.push(d);
            }
        }
    }
    if ord > 0 {
        matches.get((ord - 1) as usize).copied()
    } else if ord < 0 {
        let idx = matches.len() as i32 + ord;
        if idx >= 0 {
            matches.get(idx as usize).copied()
        } else {
            None
        }
    } else {
        None
    }
}

fn combine_date_with_start_time(date: NaiveDate, template: IcalTime) -> IcalTime {
    match template {
        IcalTime::AllDay(_) => IcalTime::AllDay(date),
        IcalTime::DateTime(dt) => {
            let local_template = dt.with_timezone(&Local);
            let time: NaiveTime = local_template.time();
            let naive = NaiveDateTime::new(date, time);
            let utc_dt = Local
                .from_local_datetime(&naive)
                .earliest()
                .map(|l| l.with_timezone(&Utc))
                .unwrap_or_else(|| Utc.from_utc_datetime(&naive));
            IcalTime::DateTime(utc_dt)
        }
    }
}

fn expand_rrule(
    dtstart: IcalTime,
    rrule: &RRule,
    window_start: DateTime<Utc>,
    window_end: DateTime<Utc>,
) -> Vec<IcalTime> {
    let start_date = match dtstart {
        IcalTime::AllDay(d) => d,
        IcalTime::DateTime(dt) => dt.with_timezone(&Local).date_naive(),
    };
    let start_utc = dtstart.to_utc_start();
    let hard_end = match rrule.until {
        Some(u) if u < window_end => u,
        _ => window_end,
    };

    if start_utc > hard_end {
        return Vec::new();
    }

    let mut results: Vec<IcalTime> = Vec::new();
    let mut generated_total: usize = 0;
    let max_iterations = 4000usize;

    let mut emit = |cand: IcalTime| -> bool {
        let cand_utc = cand.to_utc_start();
        if cand_utc < start_utc {
            return true;
        }
        if let Some(u) = rrule.until {
            if cand_utc > u {
                return false;
            }
        }
        if cand_utc > window_end {
            return false;
        }
        generated_total += 1;
        if cand_utc >= window_start - Duration::days(31) {
            results.push(cand);
        }
        if let Some(max_c) = rrule.count {
            if generated_total >= max_c {
                return false;
            }
        }
        true
    };

    match rrule.freq.as_str() {
        "DAILY" => {
            let mut cur = start_date;
            // Fast-forward if no COUNT limit and start is far in the past
            if rrule.count.is_none() {
                let win_start_date = (window_start - Duration::days(31))
                    .with_timezone(&Local)
                    .date_naive();
                if cur < win_start_date {
                    let diff = (win_start_date - cur).num_days();
                    let step = rrule.interval as i64;
                    let skips = (diff / step).max(0);
                    cur += Duration::days(skips * step);
                }
            }
            for _ in 0..max_iterations {
                let cand = combine_date_with_start_time(cur, dtstart);
                if !emit(cand) {
                    break;
                }
                cur += Duration::days(rrule.interval as i64);
            }
        }
        "WEEKLY" => {
            let target_wds: Vec<Weekday> = if rrule.byday.is_empty() {
                vec![start_date.weekday()]
            } else {
                let mut wds: Vec<Weekday> = rrule.byday.iter().map(|(_, w)| *w).collect();
                wds.sort_by_key(|w| w.num_days_from_monday());
                wds.dedup();
                wds
            };

            let week_monday =
                start_date - Duration::days(start_date.weekday().num_days_from_monday() as i64);
            let mut cur_monday = week_monday;

            if rrule.count.is_none() {
                let win_start_date = (window_start - Duration::days(31))
                    .with_timezone(&Local)
                    .date_naive();
                if cur_monday < win_start_date {
                    let diff_weeks = (win_start_date - cur_monday).num_days() / 7;
                    let step = rrule.interval as i64;
                    let skips = (diff_weeks / step).max(0);
                    cur_monday += Duration::days(skips * step * 7);
                }
            }

            'outer_w: for _ in 0..max_iterations {
                for &wd in &target_wds {
                    let d = cur_monday + Duration::days(wd.num_days_from_monday() as i64);
                    let cand = combine_date_with_start_time(d, dtstart);
                    if !emit(cand) {
                        break 'outer_w;
                    }
                }
                cur_monday += Duration::days(7 * rrule.interval as i64);
            }
        }
        "MONTHLY" => {
            let mut year = start_date.year();
            let mut month = start_date.month();
            'outer_m: for _ in 0..max_iterations {
                let mut month_dates: Vec<NaiveDate> = Vec::new();
                if !rrule.byday.is_empty() {
                    for &(ord, wd) in &rrule.byday {
                        if let Some(o) = ord {
                            if let Some(d) = nth_weekday_in_month(year, month, wd, o) {
                                month_dates.push(d);
                            }
                        } else {
                            let dim = days_in_month(year, month);
                            for day in 1..=dim {
                                if let Some(d) = NaiveDate::from_ymd_opt(year, month, day) {
                                    if d.weekday() == wd {
                                        month_dates.push(d);
                                    }
                                }
                            }
                        }
                    }
                } else {
                    let target_days: Vec<i32> = if rrule.bymonthday.is_empty() {
                        vec![start_date.day() as i32]
                    } else {
                        rrule.bymonthday.clone()
                    };
                    let dim = days_in_month(year, month) as i32;
                    for td in target_days {
                        let actual = if td < 0 { dim + 1 + td } else { td };
                        if actual >= 1 && actual <= dim {
                            if let Some(d) = NaiveDate::from_ymd_opt(year, month, actual as u32) {
                                month_dates.push(d);
                            }
                        }
                    }
                }

                month_dates.sort();
                month_dates.dedup();
                for d in month_dates {
                    let cand = combine_date_with_start_time(d, dtstart);
                    if !emit(cand) {
                        break 'outer_m;
                    }
                }

                let total_m = (year * 12 + (month as i32 - 1)) + rrule.interval as i32;
                year = total_m.div_euclid(12);
                month = (total_m.rem_euclid(12) + 1) as u32;
                if let Some(first_of_next) = NaiveDate::from_ymd_opt(year, month, 1) {
                    if combine_date_with_start_time(first_of_next, dtstart).to_utc_start()
                        > hard_end
                    {
                        break;
                    }
                }
            }
        }
        "YEARLY" => {
            let mut year = start_date.year();
            let target_months: Vec<u32> = if rrule.bymonth.is_empty() {
                vec![start_date.month()]
            } else {
                rrule.bymonth.clone()
            };

            'outer_y: for _ in 0..max_iterations {
                for &m in &target_months {
                    let mut dates: Vec<NaiveDate> = Vec::new();
                    if !rrule.byday.is_empty() {
                        for &(ord, wd) in &rrule.byday {
                            if let Some(o) = ord {
                                if let Some(d) = nth_weekday_in_month(year, m, wd, o) {
                                    dates.push(d);
                                }
                            }
                        }
                    } else {
                        let target_days: Vec<i32> = if rrule.bymonthday.is_empty() {
                            vec![start_date.day() as i32]
                        } else {
                            rrule.bymonthday.clone()
                        };
                        let dim = days_in_month(year, m) as i32;
                        for td in target_days {
                            let actual = if td < 0 { dim + 1 + td } else { td };
                            if actual >= 1 && actual <= dim {
                                if let Some(d) = NaiveDate::from_ymd_opt(year, m, actual as u32) {
                                    dates.push(d);
                                }
                            }
                        }
                    }
                    dates.sort();
                    dates.dedup();
                    for d in dates {
                        let cand = combine_date_with_start_time(d, dtstart);
                        if !emit(cand) {
                            break 'outer_y;
                        }
                    }
                }
                year += rrule.interval as i32;
                if let Some(first_of_year) = NaiveDate::from_ymd_opt(year, 1, 1) {
                    if combine_date_with_start_time(first_of_year, dtstart).to_utc_start()
                        > hard_end
                    {
                        break;
                    }
                }
            }
        }
        _ => {
            results.push(dtstart);
        }
    }

    results
}

pub fn parse_ical_events(
    raw_ics: &str,
    calendar_id: &str,
    fallback_name: &str,
    color: &str,
    window_start: DateTime<Utc>,
    window_end: DateTime<Utc>,
) -> ParsedIcal {
    let lines = unfold_lines(raw_ics);
    let mut cal_name: Option<String> = None;
    let mut raw_events: Vec<RawVEvent> = Vec::new();
    let mut current: Option<RawVEvent> = None;
    let mut nested_depth: usize = 0;

    for line in &lines {
        let Some((name, params, value)) = parse_content_line(line) else {
            continue;
        };

        if name == "BEGIN" {
            let block = value.trim().to_ascii_uppercase();
            if block == "VEVENT" && current.is_none() {
                current = Some(RawVEvent::default());
                nested_depth = 0;
            } else if current.is_some() {
                nested_depth += 1;
            }
            continue;
        }

        if name == "END" {
            let block = value.trim().to_ascii_uppercase();
            if current.is_some() {
                if nested_depth > 0 {
                    nested_depth -= 1;
                } else if block == "VEVENT" {
                    if let Some(ev) = current.take() {
                        raw_events.push(ev);
                    }
                }
            }
            continue;
        }

        if current.is_none() {
            if name == "X-WR-CALNAME" && cal_name.is_none() {
                let cleaned = unescape_text(value.trim());
                if !cleaned.is_empty() {
                    cal_name = Some(cleaned);
                }
            }
            continue;
        }

        if nested_depth > 0 {
            // Skip VALARM or other nested sub-components
            continue;
        }

        if let Some(ref mut ev) = current {
            match name.as_str() {
                "UID" => ev.uid = Some(value.trim().to_string()),
                "SUMMARY" => ev.summary = Some(unescape_text(value.trim())),
                "LOCATION" => {
                    let loc = unescape_text(value.trim());
                    if !loc.is_empty() {
                        ev.location = Some(loc);
                    }
                }
                "STATUS" => ev.status = Some(value.trim().to_ascii_uppercase()),
                "DTSTART" => ev.dtstart = parse_ical_time(&value, &params),
                "DTEND" => ev.dtend = parse_ical_time(&value, &params),
                "DURATION" => ev.duration = parse_ical_duration(&value),
                "RRULE" => ev.rrule = Some(value.trim().to_string()),
                "EXDATE" => {
                    for part in value.split(',') {
                        if let Some(t) = parse_ical_time(part.trim(), &params) {
                            ev.exdates.insert(t.recurrence_key());
                        }
                    }
                }
                "RECURRENCE-ID" => {
                    if let Some(t) = parse_ical_time(&value, &params) {
                        ev.recurrence_id = Some(t.recurrence_key());
                    }
                }
                _ => {}
            }
        }
    }

    // Track overridden recurrence instances by (uid, recurrence_id_key)
    let mut overridden_instances: HashSet<(String, String)> = HashSet::new();
    for ev in &raw_events {
        if let (Some(ref uid), Some(ref rec_id)) = (&ev.uid, &ev.recurrence_id) {
            overridden_instances.insert((uid.clone(), rec_id.clone()));
        }
    }

    let resolved_name = if !fallback_name.trim().is_empty() {
        fallback_name.trim().to_string()
    } else {
        cal_name
            .clone()
            .unwrap_or_else(|| "iCalendar".to_string())
    };

    let mut events = Vec::new();

    for ev in raw_events {
        if ev.status.as_deref() == Some("CANCELLED") {
            continue;
        }
        let Some(dtstart) = ev.dtstart else {
            continue;
        };

        let duration = if let Some(dtend) = ev.dtend {
            let diff = dtend.to_utc_start() - dtstart.to_utc_start();
            if diff > Duration::zero() {
                diff
            } else if dtstart.is_all_day() {
                Duration::days(1)
            } else {
                Duration::hours(1)
            }
        } else if let Some(d) = ev.duration {
            d
        } else if dtstart.is_all_day() {
            Duration::days(1)
        } else {
            Duration::hours(1)
        };

        let occurrences: Vec<IcalTime> = if let Some(ref rrule_str) = ev.rrule {
            if let Some(rule) = parse_rrule(rrule_str) {
                expand_rrule(dtstart, &rule, window_start, window_end)
            } else {
                vec![dtstart]
            }
        } else {
            vec![dtstart]
        };

        let uid_base = ev
            .uid
            .clone()
            .unwrap_or_else(|| format!("{}-{}", calendar_id, dtstart.recurrence_key()));
        let title = ev
            .summary
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "(No title)".to_string());

        for occ_start in occurrences {
            let rec_key = occ_start.recurrence_key();
            if ev.exdates.contains(&rec_key) {
                continue;
            }
            if ev.rrule.is_some() && overridden_instances.contains(&(uid_base.clone(), rec_key.clone()))
            {
                continue;
            }

            let occ_end = occ_start.add_duration(duration);
            let occ_start_utc = occ_start.to_utc_start();
            let occ_end_utc = occ_end.to_utc_start();

            if occ_end_utc < window_start || occ_start_utc > window_end {
                continue;
            }

            events.push(CalendarEvent {
                id: format!("{uid_base}-{rec_key}"),
                calendar_id: calendar_id.to_string(),
                calendar_name: resolved_name.clone(),
                color: color.to_string(),
                title: title.clone(),
                location: ev.location.clone(),
                start: occ_start.to_event_string(),
                end: occ_end.to_event_string(),
                all_day: occ_start.is_all_day(),
            });
        }
    }

    ParsedIcal {
        calendar_name: cal_name,
        events,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_ical_url() {
        assert_eq!(
            normalize_ical_url("webcal://p12-caldav.icloud.com/published/2/abc").unwrap(),
            "https://p12-caldav.icloud.com/published/2/abc"
        );
        assert_eq!(
            normalize_ical_url("WEBCALS://example.com/cal.ics").unwrap(),
            "https://example.com/cal.ics"
        );
        assert_eq!(
            normalize_ical_url("https://example.com/cal.ics").unwrap(),
            "https://example.com/cal.ics"
        );
        assert!(normalize_ical_url("ftp://example.com/cal.ics").is_err());
        assert!(normalize_ical_url("   ").is_err());
    }

    #[test]
    fn test_parse_all_day_and_timed_events_with_folding_and_valarm() {
        let ics = "\
BEGIN:VCALENDAR\r\n\
VERSION:2.0\r\n\
X-WR-CALNAME:School & Sports\r\n\
BEGIN:VEVENT\r\n\
UID:ev-1\r\n\
DTSTART;VALUE=DATE:20261220\r\n\
DTEND;VALUE=DATE:20261222\r\n\
SUMMARY:Winter Break\\, Day\r\n\
\x20 1\r\n\
LOCATION:Home\\; Sweet Home\r\n\
BEGIN:VALARM\r\n\
TRIGGER:-PT15M\r\n\
SUMMARY:Alarm should be ignored\r\n\
DURATION:PT5M\r\n\
END:VALARM\r\n\
END:VEVENT\r\n\
BEGIN:VEVENT\r\n\
UID:ev-2\r\n\
DTSTART:20261219T180000Z\r\n\
DTEND:20261219T193000Z\r\n\
SUMMARY:Soccer Practice\r\n\
END:VEVENT\r\n\
BEGIN:VEVENT\r\n\
UID:ev-cancelled\r\n\
STATUS:CANCELLED\r\n\
DTSTART:20261219T200000Z\r\n\
SUMMARY:Cancelled Event\r\n\
END:VEVENT\r\n\
END:VCALENDAR\r\n";

        let win_start = Utc.with_ymd_and_hms(2026, 12, 18, 0, 0, 0).unwrap();
        let win_end = Utc.with_ymd_and_hms(2026, 12, 30, 0, 0, 0).unwrap();

        let parsed = parse_ical_events(ics, "ical-1", "", "#38bdf8", win_start, win_end);
        assert_eq!(parsed.calendar_name.as_deref(), Some("School & Sports"));
        assert_eq!(parsed.events.len(), 2);

        let all_day = parsed.events.iter().find(|e| e.all_day).unwrap();
        assert_eq!(all_day.title, "Winter Break, Day 1");
        assert_eq!(all_day.location.as_deref(), Some("Home; Sweet Home"));
        assert_eq!(all_day.start, "2026-12-20");
        assert_eq!(all_day.end, "2026-12-22");
        assert_eq!(all_day.calendar_name, "School & Sports");

        let timed = parsed.events.iter().find(|e| !e.all_day).unwrap();
        assert_eq!(timed.title, "Soccer Practice");
        assert_eq!(timed.start, "2026-12-19T18:00:00+00:00");
        assert_eq!(timed.end, "2026-12-19T19:30:00+00:00");
    }

    #[test]
    fn test_rrule_weekly_with_exdate() {
        let ics = "\
BEGIN:VCALENDAR\r\n\
BEGIN:VEVENT\r\n\
UID:rec-1\r\n\
DTSTART:20261214T150000Z\r\n\
DURATION:PT1H\r\n\
RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6\r\n\
EXDATE:20261216T150000Z\r\n\
SUMMARY:Piano Lesson\r\n\
END:VEVENT\r\n\
END:VCALENDAR\r\n";

        let win_start = Utc.with_ymd_and_hms(2026, 12, 13, 0, 0, 0).unwrap();
        let win_end = Utc.with_ymd_and_hms(2027, 1, 5, 0, 0, 0).unwrap();

        let parsed = parse_ical_events(ics, "ical-2", "Kids", "#f472b6", win_start, win_end);
        // 6 generated occurrences (Dec 14, 16, 21, 23, 28, 30) minus 1 EXDATE (Dec 16) = 5
        assert_eq!(parsed.events.len(), 5);
        assert!(parsed.events.iter().all(|e| e.title == "Piano Lesson"));
        assert!(!parsed
            .events
            .iter()
            .any(|e| e.start.starts_with("2026-12-16")));
    }
}
