#[derive(Clone, Debug)]
pub struct VpnNode {
    pub id: &'static str,
    pub city: &'static str,
    pub country: &'static str,
    pub protocol: &'static str,
    pub endpoint: &'static str,
    pub jurisdiction: &'static str,
}

pub const VPN_NODES: &[VpnNode] = &[
    VpnNode {
        id: "ch-zrh",
        city: "Zurich",
        country: "Switzerland",
        protocol: "WireGuard",
        endpoint: "ch-zrh.vela-relay.example:51820",
        jurisdiction: "Outside 14-Eyes · Strict privacy law",
    },
    VpnNode {
        id: "is-rek",
        city: "Reykjavik",
        country: "Iceland",
        protocol: "WireGuard",
        endpoint: "is-rek.vela-relay.example:51820",
        jurisdiction: "No mandatory data retention",
    },
    VpnNode {
        id: "se-sto",
        city: "Stockholm",
        country: "Sweden",
        protocol: "WireGuard",
        endpoint: "se-sto.vela-relay.example:51820",
        jurisdiction: "RAM-only relay profile",
    },
    VpnNode {
        id: "nl-ams",
        city: "Amsterdam",
        country: "Netherlands",
        protocol: "OpenVPN",
        endpoint: "nl-ams.vela-relay.example:1194",
        jurisdiction: "European backbone node",
    },
    VpnNode {
        id: "jp-tyo",
        city: "Tokyo",
        country: "Japan",
        protocol: "WireGuard",
        endpoint: "jp-tyo.vela-relay.example:51820",
        jurisdiction: "APAC private relay",
    },
];

#[derive(Clone, Debug)]
pub struct VpnConfig {
    pub connected: bool,
    pub selected_node_id: String,
    pub kill_switch: bool,
    pub dns_over_https: String,
    pub webrtc_leak_guard: bool,
    /// Optional local WireGuard/SOCKS5 endpoint (e.g., "socks5h://127.0.0.1:1080")
    pub socks5_proxy_url: Option<String>,
    pub split_tunnel_bypass: Vec<String>,
}

impl Default for VpnConfig {
    fn default() -> Self {
        Self {
            connected: true,
            selected_node_id: "ch-zrh".into(),
            kill_switch: true,
            dns_over_https: "https://adblock.dns.mullvad.net/dns-query".into(),
            webrtc_leak_guard: true,
            socks5_proxy_url: None,
            split_tunnel_bypass: Vec::new(),
        }
    }
}

impl VpnConfig {
    pub fn active_node(&self) -> &'static VpnNode {
        VPN_NODES
            .iter()
            .find(|n| n.id == self.selected_node_id)
            .unwrap_or(&VPN_NODES[0])
    }
}
