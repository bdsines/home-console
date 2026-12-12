use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CitySearchResult {
    pub name: String,
    pub admin1: Option<String>,
    pub country: Option<String>,
    pub latitude: f64,
    pub longitude: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HourlyPoint {
    pub time: String,
    pub temperature: f64,
    pub precip_prob: i32,
    pub weather_code: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyPoint {
    pub date: String,
    pub weather_code: i32,
    pub temp_max: f64,
    pub temp_min: f64,
    pub precip_prob_max: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherReport {
    pub current_temp: f64,
    pub feels_like: f64,
    pub weather_code: i32,
    pub is_day: bool,
    pub humidity: i32,
    pub wind_speed: f64,
    pub unit_symbol: String,
    pub hourly: Vec<HourlyPoint>,
    pub daily: Vec<DailyPoint>,
}

#[derive(Debug, Deserialize)]
struct GeoResponse {
    results: Option<Vec<GeoItem>>,
}

#[derive(Debug, Deserialize)]
struct GeoItem {
    name: String,
    admin1: Option<String>,
    country: Option<String>,
    latitude: f64,
    longitude: f64,
}

#[derive(Debug, Deserialize)]
struct ForecastResponse {
    current: ForecastCurrent,
    hourly: ForecastHourly,
    daily: ForecastDaily,
}

#[derive(Debug, Deserialize)]
struct ForecastCurrent {
    temperature_2m: f64,
    apparent_temperature: f64,
    relative_humidity_2m: i32,
    is_day: i32,
    weather_code: i32,
    wind_speed_10m: f64,
}

#[derive(Debug, Deserialize)]
struct ForecastHourly {
    time: Vec<String>,
    temperature_2m: Vec<f64>,
    precipitation_probability: Vec<Option<i32>>,
    weather_code: Vec<i32>,
}

#[derive(Debug, Deserialize)]
struct ForecastDaily {
    time: Vec<String>,
    weather_code: Vec<i32>,
    temperature_2m_max: Vec<f64>,
    temperature_2m_min: Vec<f64>,
    precipitation_probability_max: Vec<Option<i32>>,
}

#[tauri::command]
pub async fn search_cities(query: String) -> Result<Vec<CitySearchResult>, String> {
    if query.trim().len() < 2 {
        return Ok(Vec::new());
    }
    let client = reqwest::Client::new();
    let resp = client
        .get("https://geocoding-api.open-meteo.com/v1/search")
        .query(&[
            ("name", query.trim()),
            ("count", "6"),
            ("language", "en"),
            ("format", "json"),
        ])
        .send()
        .await
        .map_err(|e| format!("City search failed: {e}"))?;

    let parsed: GeoResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse city search failed: {e}"))?;

    Ok(parsed
        .results
        .unwrap_or_default()
        .into_iter()
        .map(|g| CitySearchResult {
            name: g.name,
            admin1: g.admin1,
            country: g.country,
            latitude: g.latitude,
            longitude: g.longitude,
        })
        .collect())
}

#[tauri::command]
pub async fn fetch_weather(
    latitude: f64,
    longitude: f64,
    unit: String,
) -> Result<WeatherReport, String> {
    let temp_unit = if unit == "celsius" {
        "celsius"
    } else {
        "fahrenheit"
    };
    let wind_unit = if temp_unit == "celsius" { "kmh" } else { "mph" };

    let client = reqwest::Client::new();
    let resp = client
        .get("https://api.open-meteo.com/v1/forecast")
        .query(&[
            ("latitude", latitude.to_string()),
            ("longitude", longitude.to_string()),
            (
                "current",
                "temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m".to_string(),
            ),
            (
                "hourly",
                "temperature_2m,precipitation_probability,weather_code".to_string(),
            ),
            (
                "daily",
                "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
                    .to_string(),
            ),
            ("temperature_unit", temp_unit.to_string()),
            ("wind_speed_unit", wind_unit.to_string()),
            ("timezone", "auto".to_string()),
            ("forecast_days", "6".to_string()),
        ])
        .send()
        .await
        .map_err(|e| format!("Weather request failed: {e}"))?;

    if !resp.status().is_success() {
        let txt = resp.text().await.unwrap_or_default();
        return Err(format!("Open-Meteo API error: {txt}"));
    }

    let parsed: ForecastResponse = resp
        .json()
        .await
        .map_err(|e| format!("Parse weather JSON failed: {e}"))?;

    let hourly = parsed
        .hourly
        .time
        .into_iter()
        .enumerate()
        .take(24)
        .map(|(i, t)| HourlyPoint {
            time: t,
            temperature: *parsed.hourly.temperature_2m.get(i).unwrap_or(&0.0),
            precip_prob: parsed
                .hourly
                .precipitation_probability
                .get(i)
                .and_then(|v| *v)
                .unwrap_or(0),
            weather_code: *parsed.hourly.weather_code.get(i).unwrap_or(&0),
        })
        .collect();

    let daily = parsed
        .daily
        .time
        .into_iter()
        .enumerate()
        .take(5)
        .map(|(i, d)| DailyPoint {
            date: d,
            weather_code: *parsed.daily.weather_code.get(i).unwrap_or(&0),
            temp_max: *parsed.daily.temperature_2m_max.get(i).unwrap_or(&0.0),
            temp_min: *parsed.daily.temperature_2m_min.get(i).unwrap_or(&0.0),
            precip_prob_max: parsed
                .daily
                .precipitation_probability_max
                .get(i)
                .and_then(|v| *v)
                .unwrap_or(0),
        })
        .collect();

    Ok(WeatherReport {
        current_temp: parsed.current.temperature_2m,
        feels_like: parsed.current.apparent_temperature,
        weather_code: parsed.current.weather_code,
        is_day: parsed.current.is_day == 1,
        humidity: parsed.current.relative_humidity_2m,
        wind_speed: parsed.current.wind_speed_10m,
        unit_symbol: if temp_unit == "celsius" {
            "°C".to_string()
        } else {
            "°F".to_string()
        },
        hourly,
        daily,
    })
}
