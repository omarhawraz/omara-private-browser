use serde::{Deserialize, Serialize};
use std::net::{TcpStream, ToSocketAddrs};
use std::time::Duration;
use wry::{ProxyConfig, ProxyEndpoint};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ProxyProtocol {
    Socks5,
    Http,
}

impl Default for ProxyProtocol {
    fn default() -> Self {
        Self::Socks5
    }
}

impl ProxyProtocol {
    pub fn label(self) -> &'static str {
        match self {
            ProxyProtocol::Socks5 => "SOCKS5",
            ProxyProtocol::Http => "HTTP(S)",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VpnConfig {
    /// True when Omara is actively tunneling WebViews, search, and downloads through `host:port`.
    pub enabled: bool,
    pub protocol: ProxyProtocol,
    pub host: String,
    pub port: String,
    /// Blocks WebRTC local-IP leaks inside live web pages when the tunnel is active.
    pub block_webrtc_leaks: bool,
    /// Friendly label of active preset ("Direct / System VPN", "Cloudflare WARP", "Tor Network", "Custom Proxy").
    pub preset_name: String,
}

impl Default for VpnConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            protocol: ProxyProtocol::Socks5,
            host: "127.0.0.1".into(),
            port: "40000".into(),
            block_webrtc_leaks: true,
            preset_name: "Direct / System VPN".into(),
        }
    }
}

impl VpnConfig {
    pub fn normalized_host(&self) -> String {
        self.host
            .trim()
            .trim_start_matches("socks5://")
            .trim_start_matches("socks5h://")
            .trim_start_matches("http://")
            .trim_start_matches("https://")
            .trim_end_matches('/')
            .to_string()
    }

    pub fn normalized_port(&self) -> String {
        self.port.trim().to_string()
    }

    pub fn is_valid_endpoint(&self) -> bool {
        let host = self.normalized_host();
        let port = self.normalized_port();
        !host.is_empty() && port.parse::<u16>().map(|p| p > 0).unwrap_or(false)
    }

    /// Build a real OS WebView `wry::ProxyConfig` when the tunnel is enabled and valid.
    pub fn to_wry_proxy(&self) -> Option<ProxyConfig> {
        if !self.enabled || !self.is_valid_endpoint() {
            return None;
        }
        let endpoint = ProxyEndpoint {
            host: self.normalized_host(),
            port: self.normalized_port(),
        };
        Some(match self.protocol {
            ProxyProtocol::Socks5 => ProxyConfig::Socks5(endpoint),
            ProxyProtocol::Http => ProxyConfig::Http(endpoint),
        })
    }

    /// Build a `reqwest::Proxy` URL (using `socks5h://` so DNS queries also traverse the tunnel).
    pub fn proxy_url_string(&self) -> Option<String> {
        if !self.enabled || !self.is_valid_endpoint() {
            return None;
        }
        let host = self.normalized_host();
        let port = self.normalized_port();
        Some(match self.protocol {
            ProxyProtocol::Socks5 => format!("socks5h://{host}:{port}"),
            ProxyProtocol::Http => format!("http://{host}:{port}"),
        })
    }

    pub fn to_reqwest_proxy(&self) -> Option<reqwest::Proxy> {
        let url = self.proxy_url_string()?;
        reqwest::Proxy::all(&url).ok()
    }

    /// Stable filesystem-safe profile folder key so Windows WebView2 never collides
    /// when switching `--proxy-server` environment options (`ERROR_INVALID_STATE`).
    pub fn profile_key(&self) -> String {
        if !self.enabled || !self.is_valid_endpoint() {
            return "default".to_string();
        }
        let proto = match self.protocol {
            ProxyProtocol::Socks5 => "socks5",
            ProxyProtocol::Http => "http",
        };
        let host: String = self
            .normalized_host()
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
            .collect();
        let port = self.normalized_port();
        format!("proxy-{proto}-{host}-{port}")
    }
}

#[derive(Debug, Clone)]
pub struct IpCheckResult {
    pub ip: String,
    pub country: String,
    pub country_code: String,
    pub city: String,
    pub isp: String,
    pub via_proxy: bool,
}

/// Fast TCP reachability check before enabling a proxy so Omara never locks out browsing
/// when a local VPN proxy (WARP / Tor / WireGuard SOCKS5) is not running.
pub fn test_proxy_reachable(host: &str, port: &str) -> Result<(), String> {
    let clean_host = host
        .trim()
        .trim_start_matches("socks5://")
        .trim_start_matches("socks5h://")
        .trim_start_matches("http://")
        .trim_start_matches("https://")
        .trim_end_matches('/');
    let port_num: u16 = port
        .trim()
        .parse()
        .map_err(|_| "Enter a valid port number (1–65535).".to_string())?;
    if clean_host.is_empty() || port_num == 0 {
        return Err("Enter both a proxy host and port.".to_string());
    }

    let addr_str = format!("{clean_host}:{port_num}");
    let addrs: Vec<_> = addr_str
        .to_socket_addrs()
        .map_err(|e| format!("Could not resolve proxy host '{clean_host}': {e}"))?
        .collect();
    if addrs.is_empty() {
        return Err(format!("Could not resolve proxy host '{clean_host}'."));
    }

    for addr in addrs {
        if TcpStream::connect_timeout(&addr, Duration::from_millis(1600)).is_ok() {
            return Ok(());
        }
    }

    Err(format!(
        "No proxy listening at {clean_host}:{port_num}. Start your VPN/proxy (e.g. Cloudflare WARP, Tor, or Mullvad SOCKS5) first."
    ))
}

/// Build a reqwest client that automatically routes through Omara's active VPN proxy (if enabled).
pub fn build_http_client(timeout_ms: u64, vpn: &VpnConfig) -> reqwest::blocking::Client {
    let mut builder = reqwest::blocking::Client::builder()
        .timeout(Duration::from_millis(timeout_ms))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36");
    if let Some(proxy) = vpn.to_reqwest_proxy() {
        builder = builder.proxy(proxy);
    }
    builder
        .build()
        .unwrap_or_else(|_| reqwest::blocking::Client::new())
}

/// Check the real live public IP, country, and ISP through Omara's current network path
/// (either direct / OS system VPN, or through Omara's active SOCKS5/HTTP tunnel).
pub fn fetch_live_ip(vpn: &VpnConfig) -> Result<IpCheckResult, String> {
    let client = build_http_client(5000, vpn);
    let via_proxy = vpn.enabled && vpn.is_valid_endpoint();

    // Primary: ipwho.is (fast, free, zero-cookie JSON with country & ISP)
    if let Ok(resp) = client.get("https://ipwho.is/").send() {
        if let Ok(v) = resp.json::<serde_json::Value>() {
            if v.get("success").and_then(|s| s.as_bool()).unwrap_or(false) {
                let ip = v
                    .get("ip")
                    .and_then(|s| s.as_str())
                    .unwrap_or("Unknown")
                    .to_string();
                let country = v
                    .get("country")
                    .and_then(|s| s.as_str())
                    .unwrap_or("Unknown")
                    .to_string();
                let country_code = v
                    .get("country_code")
                    .and_then(|s| s.as_str())
                    .unwrap_or("--")
                    .to_string();
                let city = v
                    .get("city")
                    .and_then(|s| s.as_str())
                    .unwrap_or("")
                    .to_string();
                let isp = v
                    .get("connection")
                    .and_then(|c| c.get("isp"))
                    .and_then(|s| s.as_str())
                    .unwrap_or("")
                    .to_string();
                return Ok(IpCheckResult {
                    ip,
                    country,
                    country_code,
                    city,
                    isp,
                    via_proxy,
                });
            }
        }
    }

    // Fallback: api.ipify.org
    let resp = client
        .get("https://api.ipify.org?format=json")
        .send()
        .map_err(|e| format!("IP lookup failed: {e}"))?;
    let v = resp
        .json::<serde_json::Value>()
        .map_err(|e| format!("Invalid IP response: {e}"))?;
    let ip = v
        .get("ip")
        .and_then(|s| s.as_str())
        .ok_or_else(|| "No IP address returned".to_string())?
        .to_string();
    Ok(IpCheckResult {
        ip,
        country: "Verified".into(),
        country_code: "OK".into(),
        city: String::new(),
        isp: String::new(),
        via_proxy,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn vpn_config_builds_socks5h_and_wry_proxy_when_enabled() {
        let mut cfg = VpnConfig::default();
        assert!(cfg.to_wry_proxy().is_none());
        assert!(cfg.proxy_url_string().is_none());

        cfg.enabled = true;
        cfg.protocol = ProxyProtocol::Socks5;
        cfg.host = "socks5://127.0.0.1/".into();
        cfg.port = "9050".into();

        assert_eq!(
            cfg.proxy_url_string().as_deref(),
            Some("socks5h://127.0.0.1:9050")
        );
        match cfg.to_wry_proxy() {
            Some(ProxyConfig::Socks5(ep)) => {
                assert_eq!(ep.host, "127.0.0.1");
                assert_eq!(ep.port, "9050");
            }
            other => panic!("expected Socks5 ProxyConfig, got {other:?}"),
        }
    }

    #[test]
    fn vpn_config_rejects_invalid_port() {
        let cfg = VpnConfig {
            enabled: true,
            protocol: ProxyProtocol::Http,
            host: "127.0.0.1".into(),
            port: "notaport".into(),
            ..Default::default()
        };
        assert!(!cfg.is_valid_endpoint());
        assert!(cfg.to_wry_proxy().is_none());
    }

    #[test]
    fn vpn_profile_key_isolates_proxy_directories() {
        let mut cfg = VpnConfig::default();
        assert_eq!(cfg.profile_key(), "default");
        cfg.enabled = true;
        cfg.protocol = ProxyProtocol::Socks5;
        cfg.host = "127.0.0.1".into();
        cfg.port = "40000".into();
        assert_eq!(cfg.profile_key(), "proxy-socks5-127_0_0_1-40000");
    }
}
