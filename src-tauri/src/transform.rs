use crate::models::Station;

/// Prepares station data by sorting streams and setting default fallback
pub fn prepare_stations(mut stations: Vec<Station>) -> Vec<Station> {
    for station in &mut stations {
        // 1. Sort streams by quality: HTTPS first, then higher bitrate for backup mechanism
        if station.streams.len() > 1 {
            station.streams.sort_by(|a, b| {
                // Better HTTPS detection: URL must start with https://
                let a_https = a.url.starts_with("https://");
                let b_https = b.url.starts_with("https://");
                
                let https_cmp = b_https.cmp(&a_https);
                if https_cmp == std::cmp::Ordering::Equal {
                    b.bitrate.cmp(&a.bitrate)
                } else {
                    https_cmp
                }
            });
        }

        // 2. Ensure default 'stream' field is populated with the best one for the player
        if !station.streams.is_empty() {
            station.stream = station.streams[0].url.clone();
            // Update the is_https flag based on actual URL if needed
            for s in &mut station.streams {
                s.is_https = s.url.starts_with("https://");
            }
        }

        // 3. Rewrite blocked workers.dev default logo to custom domain, or fallback if missing
        if station.logo.starts_with("https://api-radio.kalingga.workers.dev/") {
            station.logo = station.logo.replacen(
                "https://api-radio.kalingga.workers.dev/",
                "https://radio-api.serat.us/",
                1,
            );
        } else if station.logo.is_empty() {
            station.logo = "https://radio-api.serat.us/default-radio.jpg".to_string();
        }
    }
    stations
}
