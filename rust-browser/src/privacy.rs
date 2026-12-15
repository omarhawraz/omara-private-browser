use reqwest::blocking::Client;
use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, ACCEPT_LANGUAGE, USER_AGENT};
use std::net::{IpAddr, ToSocketAddrs};
use std::time::Duration;
use url::Url;

use crate::vpn::VpnConfig;

const MAX_RESPONSE_BYTES: usize = 2_500_000;

pub fn is_private_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let [a, b, _, _] = v4.octets();
            v4.is_loopback()
                || v4.is_private()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_multicast()
                || (a == 100 && (64..=127).contains(&b))
                || a >= 240
        }
        IpAddr::V6(v6) => {
            v6.is_loopback()
                || v6.is_unspecified()
                || v6.is_multicast()
                || (v6.segments()[0] & 0xfe00) == 0xfc00
                || (v6.segments()[0] & 0xffc0) == 0xfe80
        }
    }
}

pub fn validate_public_url(raw: &str, https_only: bool) -> Result<Url, String> {
    let trimmed = raw.trim();
    let normalized = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        if https_only && trimmed.starts_with("http://") {
            trimmed.replacen("http://", "https://", 1)
        } else {
            trimmed.to_string()
        }
    } else {
        format!("https://{trimmed}")
    };

    let parsed = Url::parse(&normalized).map_err(|_| "Invalid web address.".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("Only HTTP and HTTPS protocols are permitted.".into());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("Embedded credentials in URLs are blocked.".into());
    }

    let host = parsed
        .host_str()
        .ok_or_else(|| "URL is missing a hostname.".to_string())?
        .to_ascii_lowercase();

    if host == "localhost" || host.ends_with(".local") || host.ends_with(".internal") {
        return Err("Local and internal hosts are blocked by privacy policy.".into());
    }

    let port = parsed.port_or_known_default().unwrap_or(443);
    let addrs = (host.as_str(), port)
        .to_socket_addrs()
        .map_err(|_| format!("Could not resolve domain: {host}"))?;

    for addr in addrs {
        if is_private_ip(addr.ip()) {
            return Err("Destination resolves to a private network address.".into());
        }
    }

    Ok(parsed)
}

pub fn build_hardened_client(vpn: &VpnConfig) -> Result<Client, String> {
    let mut headers = HeaderMap::new();
    headers.insert(
        USER_AGENT,
        HeaderValue::from_static("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Safari/537.36"),
    );
    headers.insert(
        ACCEPT,
        HeaderValue::from_static("text/html,application/xhtml+xml,text/plain;q=0.9"),
    );
    headers.insert(ACCEPT_LANGUAGE, HeaderValue::from_static("en-US,en;q=0.9"));
    headers.insert("DNT", HeaderValue::from_static("1"));
    headers.insert("Sec-GPC", HeaderValue::from_static("1"));

    let mut builder = Client::builder()
        .cookie_store(false) // Zero cookies stored across requests
        .referer(false)      // Never leak Referer headers
        .timeout(Duration::from_secs(12))
        .default_headers(headers);

    if vpn.connected {
        if let Some(proxy_addr) = vpn.socks5_proxy_url.as_deref().filter(|s| !s.trim().is_empty()) {
            let proxy = reqwest::Proxy::all(proxy_addr)
                .map_err(|e| format!("Invalid VPN tunnel proxy: {e}"))?;
            builder = builder.proxy(proxy);
        }
    }

    builder
        .build()
        .map_err(|e| format!("Failed to initialize privacy HTTP client: {e}"))
}

pub fn fetch_page_hardened(
    raw_url: &str,
    https_only: bool,
    vpn: &VpnConfig,
) -> Result<(String, String), String> {
    let url = validate_public_url(raw_url, https_only)?;
    let client = build_hardened_client(vpn)?;
    let response = client
        .get(url.clone())
        .send()
        .map_err(|e| format!("Network request failed: {e}"))?;

    let final_url = response.url().to_string();
    let bytes = response
        .bytes()
        .map_err(|e| format!("Failed reading response body: {e}"))?;

    let capped = if bytes.len() > MAX_RESPONSE_BYTES {
        &bytes[..MAX_RESPONSE_BYTES]
    } else {
        &bytes[..]
    };

    Ok((final_url, String::from_utf8_lossy(capped).into_owned()))
}
