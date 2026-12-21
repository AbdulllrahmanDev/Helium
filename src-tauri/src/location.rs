use futures_util::future::select_ok;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

const USER_AGENT: &str = "Helium/1.9";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedLocation {
    pub latitude: f64,
    pub longitude: f64,
    pub city: Option<String>,
    pub country: Option<String>,
    pub region: Option<String>,
    pub label: String,
    pub source: String,
    pub timezone: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CitySearchResult {
    pub name: String,
    pub country: Option<String>,
    pub region: Option<String>,
    pub latitude: f64,
    pub longitude: f64,
    pub timezone: Option<String>,
    pub label: String,
}

pub fn valid_coords(lat: f64, lon: f64) -> bool {
    lat.is_finite()
        && lon.is_finite()
        && (-90.0..=90.0).contains(&lat)
        && (-180.0..=180.0).contains(&lon)
        && !(lat.abs() < f64::EPSILON && lon.abs() < f64::EPSILON)
}

fn non_empty_str(v: Option<&Value>) -> Option<String> {
    v.and_then(|val| val.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned)
}

fn format_place_label(city: Option<&str>, country: Option<&str>, lat: f64, lon: f64) -> String {
    let mut parts = Vec::new();
    if let Some(c) = city.map(str::trim).filter(|s| !s.is_empty()) {
        parts.push(c);
    }
    if let Some(co) = country.map(str::trim).filter(|s| !s.is_empty()) {
        parts.push(co);
    }
    if parts.is_empty() {
        format!("{lat:.2}°, {lon:.2}°")
    } else {
        parts.join(" · ")
    }
}

fn parse_f64_or_str(v: Option<&Value>) -> Option<f64> {
    let val = v?;
    if let Some(n) = val.as_f64() {
        Some(n)
    } else {
        val.as_str()?.trim().parse::<f64>().ok()
    }
}

pub fn parse_ipwhois(json: &Value) -> Option<DetectedLocation> {
    if json.get("success").and_then(Value::as_bool) == Some(false) {
        return None;
    }
    let lat = parse_f64_or_str(json.get("latitude"))?;
    let lon = parse_f64_or_str(json.get("longitude"))?;
    if !valid_coords(lat, lon) {
        return None;
    }
    let city = non_empty_str(json.get("city"));
    let country = non_empty_str(json.get("country"));
    let region = non_empty_str(json.get("region"));
    let timezone = json
        .get("timezone")
        .and_then(|tz| tz.get("id").or(Some(tz)))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned);
    let label = format_place_label(city.as_deref(), country.as_deref(), lat, lon);
    Some(DetectedLocation {
        latitude: lat,
        longitude: lon,
        city,
        country,
        region,
        label,
        source: "ip".to_string(),
        timezone,
    })
}

pub fn parse_geojs(json: &Value) -> Option<DetectedLocation> {
    let lat = parse_f64_or_str(json.get("latitude"))?;
    let lon = parse_f64_or_str(json.get("longitude"))?;
    if !valid_coords(lat, lon) {
        return None;
    }
    let city = non_empty_str(json.get("city"));
    let country = non_empty_str(json.get("country"));
    let region = non_empty_str(json.get("region"));
    let timezone = non_empty_str(json.get("timezone"));
    let label = format_place_label(city.as_deref(), country.as_deref(), lat, lon);
    Some(DetectedLocation {
        latitude: lat,
        longitude: lon,
        city,
        country,
        region,
        label,
        source: "ip".to_string(),
        timezone,
    })
}

pub fn parse_freeipapi(json: &Value) -> Option<DetectedLocation> {
    let lat = parse_f64_or_str(json.get("latitude"))?;
    let lon = parse_f64_or_str(json.get("longitude"))?;
    if !valid_coords(lat, lon) {
        return None;
    }
    let city = non_empty_str(json.get("cityName"));
    let country = non_empty_str(json.get("countryName"));
    let region = non_empty_str(json.get("regionName"));
    let timezone = json
        .get("timeZones")
        .and_then(Value::as_array)
        .and_then(|arr| arr.first())
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned);
    let label = format_place_label(city.as_deref(), country.as_deref(), lat, lon);
    Some(DetectedLocation {
        latitude: lat,
        longitude: lon,
        city,
        country,
        region,
        label,
        source: "ip".to_string(),
        timezone,
    })
}

pub fn parse_open_meteo_cities(json: &Value) -> Vec<CitySearchResult> {
    let Some(results) = json.get("results").and_then(Value::as_array) else {
        return Vec::new();
    };
    results
        .iter()
        .filter_map(|item| {
            let lat = parse_f64_or_str(item.get("latitude"))?;
            let lon = parse_f64_or_str(item.get("longitude"))?;
            if !valid_coords(lat, lon) {
                return None;
            }
            let name = non_empty_str(item.get("name"))?;
            let country = non_empty_str(item.get("country"));
            let region = non_empty_str(item.get("admin1"));
            let timezone = non_empty_str(item.get("timezone"));
            let mut label_parts = vec![name.clone()];
            if let Some(ref r) = region {
                if !r.eq_ignore_ascii_case(&name) {
                    label_parts.push(r.clone());
                }
            }
            if let Some(ref c) = country {
                label_parts.push(c.clone());
            }
            Some(CitySearchResult {
                name,
                country,
                region,
                latitude: lat,
                longitude: lon,
                timezone,
                label: label_parts.join(" · "),
            })
        })
        .collect()
}

pub fn parse_bigdatacloud_reverse(json: &Value, lat: f64, lon: f64) -> Option<DetectedLocation> {
    if !valid_coords(lat, lon) {
        return None;
    }
    let city = non_empty_str(json.get("city"))
        .or_else(|| non_empty_str(json.get("locality")))
        .or_else(|| non_empty_str(json.get("principalSubdivision")));
    let country = non_empty_str(json.get("countryName"));
    let region = non_empty_str(json.get("principalSubdivision"));
    let label = format_place_label(city.as_deref(), country.as_deref(), lat, lon);
    Some(DetectedLocation {
        latitude: lat,
        longitude: lon,
        city,
        country,
        region,
        label,
        source: "gps".to_string(),
        timezone: None,
    })
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            _ => {
                out.push('%');
                out.push_str(&format!("{byte:02X}"));
            }
        }
    }
    out
}

fn build_client(timeout_secs: u64) -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))
}

async fn fetch_json_value(client: &Client, url: &str) -> Result<Value, String> {
    let resp = client
        .get(url)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = resp.status();
    if !status.is_success() {
        return Err(format!("HTTP {status}"));
    }
    resp.json::<Value>().await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn detect_location_auto() -> Result<DetectedLocation, String> {
    let client = build_client(4)?;

    type LocFuture = std::pin::Pin<
        Box<dyn std::future::Future<Output = Result<DetectedLocation, String>> + Send>,
    >;

    let c1 = client.clone();
    let f1: LocFuture = Box::pin(async move {
        let json = fetch_json_value(&c1, "https://ipwho.is/").await?;
        parse_ipwhois(&json).ok_or_else(|| "ipwho.is returned invalid location".to_string())
    });

    let c2 = client.clone();
    let f2: LocFuture = Box::pin(async move {
        let json = fetch_json_value(&c2, "https://get.geojs.io/v1/ip/geo.json").await?;
        parse_geojs(&json).ok_or_else(|| "geojs returned invalid location".to_string())
    });

    if let Ok((loc, _)) = select_ok([f1, f2]).await {
        return Ok(loc);
    }

    // Fallback to freeipapi.com if both primary providers fail.
    let fallback_client = Client::builder()
        .timeout(Duration::from_millis(3500))
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let json = fetch_json_value(&fallback_client, "https://freeipapi.com/api/json")
        .await
        .map_err(|e| format!("All IP geolocation providers failed (last error: {e})"))?;

    parse_freeipapi(&json).ok_or_else(|| "All IP geolocation providers returned invalid data".to_string())
}

#[tauri::command]
pub async fn search_cities(
    query: String,
    language: Option<String>,
    count: Option<u8>,
) -> Result<Vec<CitySearchResult>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    let limit = count.unwrap_or(6).clamp(1, 10);
    let lang = match language.as_deref() {
        Some("ar") => "ar",
        _ => "en",
    };

    let client = Client::builder()
        .timeout(Duration::from_millis(4500))
        .user_agent(USER_AGENT)
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let encoded = percent_encode(trimmed);
    let url = format!(
        "https://geocoding-api.open-meteo.com/v1/search?name={encoded}&count={limit}&language={lang}&format=json"
    );
    let json = fetch_json_value(&client, &url).await?;
    let results = parse_open_meteo_cities(&json);

    if results.is_empty() && lang == "ar" {
        let fallback_url = format!(
            "https://geocoding-api.open-meteo.com/v1/search?name={encoded}&count={limit}&language=en&format=json"
        );
        if let Ok(fallback_json) = fetch_json_value(&client, &fallback_url).await {
            return Ok(parse_open_meteo_cities(&fallback_json));
        }
    }

    Ok(results)
}

#[tauri::command]
pub async fn reverse_geocode_coords(
    latitude: f64,
    longitude: f64,
    language: Option<String>,
) -> Result<DetectedLocation, String> {
    if !valid_coords(latitude, longitude) {
        return Err("Invalid coordinates".to_string());
    }

    let lang = match language.as_deref() {
        Some("ar") => "ar",
        _ => "en",
    };

    let fallback = DetectedLocation {
        latitude,
        longitude,
        city: None,
        country: None,
        region: None,
        label: format_place_label(None, None, latitude, longitude),
        source: "gps".to_string(),
        timezone: None,
    };

    let Ok(client) = Client::builder()
        .timeout(Duration::from_millis(3500))
        .user_agent(USER_AGENT)
        .build()
    else {
        return Ok(fallback);
    };

    let url = format!(
        "https://api.bigdatacloud.net/data/reverse-geocode-client?latitude={latitude}&longitude={longitude}&localityLanguage={lang}"
    );
    match fetch_json_value(&client, &url).await {
        Ok(json) => Ok(parse_bigdatacloud_reverse(&json, latitude, longitude).unwrap_or(fallback)),
        Err(_) => Ok(fallback),
    }
}

fn build_aladhan_url(
    latitude: Option<f64>,
    longitude: Option<f64>,
    city: Option<&str>,
    country: Option<&str>,
    method: &str,
) -> Result<String, String> {
    let calc = if method.trim().is_empty() {
        "5"
    } else {
        method.trim()
    };
    let calc_enc = percent_encode(calc);

    if let (Some(lat), Some(lon)) = (latitude, longitude) {
        if valid_coords(lat, lon) {
            return Ok(format!(
                "https://api.aladhan.com/v1/timings?latitude={lat}&longitude={lon}&method={calc_enc}"
            ));
        }
    }

    let city_clean = city.map(str::trim).filter(|s| !s.is_empty());
    let country_clean = country.map(str::trim).filter(|s| !s.is_empty());

    match (city_clean, country_clean) {
        (Some(c), Some(co)) => Ok(format!(
            "https://api.aladhan.com/v1/timingsByCity?city={}&country={}&method={calc_enc}",
            percent_encode(c),
            percent_encode(co)
        )),
        (Some(c), None) => Ok(format!(
            "https://api.aladhan.com/v1/timingsByAddress?address={}&method={calc_enc}",
            percent_encode(c)
        )),
        _ => Err("Missing coordinates or city for prayer times lookup".to_string()),
    }
}

#[tauri::command]
pub async fn fetch_prayer_timings(
    latitude: Option<f64>,
    longitude: Option<f64>,
    city: Option<String>,
    country: Option<String>,
    method: String,
) -> Result<Value, String> {
    let url = build_aladhan_url(
        latitude,
        longitude,
        city.as_deref(),
        country.as_deref(),
        &method,
    )?;

    let client = build_client(8)?;

    for attempt in 0..2 {
        match client
            .get(&url)
            .header("Accept", "application/json")
            .send()
            .await
        {
            Ok(resp) => {
                let status = resp.status();
                if status.is_success() {
                    return resp
                        .json::<Value>()
                        .await
                        .map_err(|e| format!("Invalid prayer API JSON: {e}"));
                }
                if attempt == 0 && status.is_server_error() {
                    tokio::time::sleep(Duration::from_millis(400)).await;
                    continue;
                }
                return Err(format!("Prayer API returned HTTP {status}"));
            }
            Err(err) => {
                if attempt == 0 {
                    tokio::time::sleep(Duration::from_millis(400)).await;
                    continue;
                }
                return Err(format!("Prayer API request failed: {err}"));
            }
        }
    }

    Err("Prayer API request failed".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn test_valid_coords() {
        assert!(valid_coords(30.0444, 31.2357));
        assert!(valid_coords(-33.8688, 151.2093));
        assert!(!valid_coords(0.0, 0.0));
        assert!(!valid_coords(91.0, 0.0));
        assert!(!valid_coords(0.0, 181.0));
        assert!(!valid_coords(f64::NAN, 10.0));
        assert!(!valid_coords(10.0, f64::INFINITY));
    }

    #[test]
    fn test_parse_ipwhois() {
        let sample = json!({
            "success": true,
            "city": "Cairo",
            "country": "Egypt",
            "region": "Al Qahirah",
            "latitude": 30.0444,
            "longitude": 31.2357,
            "timezone": { "id": "Africa/Cairo" }
        });
        let loc = parse_ipwhois(&sample).expect("should parse ipwho.is");
        assert_eq!(loc.city.as_deref(), Some("Cairo"));
        assert_eq!(loc.country.as_deref(), Some("Egypt"));
        assert_eq!(loc.region.as_deref(), Some("Al Qahirah"));
        assert_eq!(loc.timezone.as_deref(), Some("Africa/Cairo"));
        assert_eq!(loc.label, "Cairo · Egypt");
        assert_eq!(loc.source, "ip");

        let failed = json!({ "success": false, "message": "rate limit" });
        assert!(parse_ipwhois(&failed).is_none());
    }

    #[test]
    fn test_parse_geojs() {
        let sample = json!({
            "city": "New Cairo",
            "country": "Egypt",
            "latitude": "30.03",
            "longitude": "31.47",
            "timezone": "Africa/Cairo"
        });
        let loc = parse_geojs(&sample).expect("should parse geojs");
        assert!((loc.latitude - 30.03).abs() < 1e-6);
        assert!((loc.longitude - 31.47).abs() < 1e-6);
        assert_eq!(loc.city.as_deref(), Some("New Cairo"));
        assert_eq!(loc.country.as_deref(), Some("Egypt"));
        assert_eq!(loc.label, "New Cairo · Egypt");
    }

    #[test]
    fn test_parse_freeipapi() {
        let sample = json!({
            "latitude": 24.7136,
            "longitude": 46.6753,
            "cityName": "Riyadh",
            "countryName": "Saudi Arabia",
            "regionName": "Riyadh",
            "timeZones": ["Asia/Riyadh"]
        });
        let loc = parse_freeipapi(&sample).expect("should parse freeipapi");
        assert_eq!(loc.city.as_deref(), Some("Riyadh"));
        assert_eq!(loc.country.as_deref(), Some("Saudi Arabia"));
        assert_eq!(loc.timezone.as_deref(), Some("Asia/Riyadh"));
        assert_eq!(loc.label, "Riyadh · Saudi Arabia");
    }

    #[test]
    fn test_parse_open_meteo_cities() {
        let sample = json!({
            "results": [
                {
                    "name": "Cairo",
                    "country": "Egypt",
                    "admin1": "Cairo",
                    "latitude": 30.06263,
                    "longitude": 31.24967,
                    "timezone": "Africa/Cairo"
                },
                {
                    "name": "Jeddah",
                    "country": "Saudi Arabia",
                    "admin1": "Makkah",
                    "latitude": 21.4858,
                    "longitude": 39.1925,
                    "timezone": "Asia/Riyadh"
                },
                {
                    "name": "Broken",
                    "latitude": 0.0,
                    "longitude": 0.0
                }
            ]
        });
        let cities = parse_open_meteo_cities(&sample);
        assert_eq!(cities.len(), 2);
        assert_eq!(cities[0].label, "Cairo · Egypt");
        assert_eq!(cities[1].label, "Jeddah · Makkah · Saudi Arabia");
    }

    #[test]
    fn test_parse_bigdatacloud_reverse() {
        let sample = json!({
            "city": "Alexandria",
            "countryName": "Egypt",
            "principalSubdivision": "Alexandria Governorate"
        });
        let loc = parse_bigdatacloud_reverse(&sample, 31.2001, 29.9187)
            .expect("should parse bigdatacloud reverse");
        assert_eq!(loc.city.as_deref(), Some("Alexandria"));
        assert_eq!(loc.country.as_deref(), Some("Egypt"));
        assert_eq!(loc.source, "gps");
        assert_eq!(loc.label, "Alexandria · Egypt");
    }
}
