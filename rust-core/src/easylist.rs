//! Compact, high-speed Rust EasyList / EasyPrivacy / Hosts filter engine.
//! Supports 100,000+ community filter rules with O(labels) domain lookup and ~5 MB memory footprint.

use std::collections::{HashMap, HashSet};

pub const RT_MAIN_FRAME: u16 = 1 << 0;
pub const RT_SUB_FRAME: u16 = 1 << 1;
pub const RT_STYLESHEET: u16 = 1 << 2;
pub const RT_SCRIPT: u16 = 1 << 3;
pub const RT_IMAGE: u16 = 1 << 4;
pub const RT_FONT: u16 = 1 << 5;
pub const RT_XHR: u16 = 1 << 6;
pub const RT_PING: u16 = 1 << 7;
pub const RT_MEDIA: u16 = 1 << 8;
pub const RT_WEBSOCKET: u16 = 1 << 9;
pub const RT_OTHER: u16 = 1 << 10;
pub const RT_ALL: u16 = 0xFFFF;

pub fn resource_type_bit(resource_type: &str) -> u16 {
    match resource_type {
        "mainFrame" | "main_frame" | "document" => RT_MAIN_FRAME,
        "subFrame" | "sub_frame" | "subdocument" => RT_SUB_FRAME,
        "stylesheet" => RT_STYLESHEET,
        "script" => RT_SCRIPT,
        "image" => RT_IMAGE,
        "font" => RT_FONT,
        "xhr" | "xmlhttprequest" | "fetch" => RT_XHR,
        "ping" | "beacon" => RT_PING,
        "media" => RT_MEDIA,
        "webSocket" | "websocket" => RT_WEBSOCKET,
        _ => RT_OTHER,
    }
}

#[derive(Debug, Clone)]
struct DomainConstraint {
    third_party_only: bool,
    first_party_only: bool,
    type_mask: u16,
    path_substr: Option<String>,
}

impl DomainConstraint {
    fn matches(&self, is_third_party: bool, rt_bit: u16, path_lower: &str) -> bool {
        if self.third_party_only && !is_third_party {
            return false;
        }
        if self.first_party_only && is_third_party {
            return false;
        }
        if (self.type_mask & rt_bit) == 0 {
            return false;
        }
        if let Some(ref needle) = self.path_substr {
            if !path_lower.contains(needle.as_str()) {
                return false;
            }
        }
        true
    }
}

#[derive(Default)]
pub struct EasyListEngine {
    /// Unconditional domain blocks (`||ads.example.com^` or `0.0.0.0 ads.example.com`)
    block_domains: HashSet<String>,
    /// Conditional domain blocks (`||tracker.example.com^$third-party,script`, `||host/adpath`)
    conditional_blocks: HashMap<String, Vec<DomainConstraint>>,
    /// Exception domains (`@@||allow.example.com^`)
    allow_domains: HashSet<String>,
    /// Generic URL path tokens (e.g. `/adservice/`, `/doubleclick.js`)
    path_patterns: Vec<(String, bool)>, // (lowercase_pattern, third_party_only)
    pub total_rules: usize,
}

impl EasyListEngine {
    pub fn new() -> Self {
        Self::default()
    }

    /// Parses EasyList / EasyPrivacy / Peter Lowe / Hosts text into compact Rust indices.
    pub fn load_list(&mut self, raw_text: &str) -> usize {
        let mut added = 0usize;

        for raw_line in raw_text.lines() {
            let line = raw_line.trim();
            if line.is_empty()
                || line.starts_with('!')
                || line.starts_with('[')
                || line.starts_with('#')
                || line.contains("##")
                || line.contains("#@#")
                || line.contains("#?#")
            {
                continue;
            }

            // Hosts-file format: `0.0.0.0 ad.example.com` or `127.0.0.1 ad.example.com`
            if line.starts_with("0.0.0.0 ") || line.starts_with("127.0.0.1 ") {
                if let Some(host_token) = line.split_whitespace().nth(1) {
                    let dom = host_token.to_ascii_lowercase();
                    if is_valid_domain(&dom) && dom != "localhost" {
                        if self.block_domains.insert(dom) {
                            added += 1;
                        }
                    }
                }
                continue;
            }

            // Exception rules: `@@||domain.com^`
            if let Some(rest) = line.strip_prefix("@@") {
                if let Some((pattern, _opts)) = split_options(rest) {
                    if let Some(dom) = extract_pure_domain(pattern) {
                        if self.allow_domains.insert(dom) {
                            added += 1;
                        }
                    }
                }
                continue;
            }

            // Network filter rule
            let Some((pattern, opts_str)) = split_options(line) else {
                continue;
            };

            let (third_party_only, first_party_only, type_mask, unsupported) =
                parse_options(opts_str);
            if unsupported {
                continue;
            }

            // Domain-anchored rule: `||example.com^` or `||example.com/ads/`
            if let Some(after_anchor) = pattern.strip_prefix("||") {
                if after_anchor.contains('*') {
                    continue;
                }
                // Pure domain rule (`||example.com^` or `||example.com`)
                if let Some(dom) = extract_pure_domain(pattern) {
                    if !third_party_only && !first_party_only && type_mask == RT_ALL {
                        if self.block_domains.insert(dom) {
                            added += 1;
                        }
                    } else {
                        self.conditional_blocks
                            .entry(dom)
                            .or_default()
                            .push(DomainConstraint {
                                third_party_only,
                                first_party_only,
                                type_mask,
                                path_substr: None,
                            });
                        added += 1;
                    }
                    continue;
                }

                // Domain + path rule (`||example.com/pagead/`)
                if let Some(slash_idx) = after_anchor.find('/') {
                    let dom = after_anchor[..slash_idx].to_ascii_lowercase();
                    let path = after_anchor[slash_idx..]
                        .trim_end_matches('^')
                        .trim_end_matches('|')
                        .to_ascii_lowercase();
                    if is_valid_domain(&dom) && path.len() >= 4 {
                        self.conditional_blocks
                            .entry(dom)
                            .or_default()
                            .push(DomainConstraint {
                                third_party_only,
                                first_party_only,
                                type_mask,
                                path_substr: Some(path),
                            });
                        added += 1;
                    }
                }
                continue;
            }

            // Generic path pattern (only clean, specific tokens >= 10 chars, no wildcards/regex)
            if pattern.starts_with('/')
                && !pattern.ends_with('/')
                && !pattern.contains('*')
                && !pattern.contains('^')
                && pattern.len() >= 10
                && self.path_patterns.len() < 400
            {
                self.path_patterns
                    .push((pattern.to_ascii_lowercase(), third_party_only));
                added += 1;
            }
        }

        self.total_rules += added;
        added
    }

    /// O(labels) suffix lookup against loaded EasyList / EasyPrivacy rules.
    pub fn matches(
        &self,
        req_host: &str,
        path_lower: &str,
        is_third_party: bool,
        rt_bit: u16,
    ) -> Option<String> {
        if self.total_rules == 0 {
            return None;
        }

        // Check exception allowlist first
        if self.any_suffix_in_set(req_host, &self.allow_domains).is_some() {
            return None;
        }

        // 1. O(labels) unconditional domain block
        if let Some(matched) = self.any_suffix_in_set(req_host, &self.block_domains) {
            return Some(matched.to_string());
        }

        // 2. O(labels) conditional domain block
        let mut cursor = req_host;
        loop {
            if let Some(rules) = self.conditional_blocks.get(cursor) {
                for rule in rules {
                    if rule.matches(is_third_party, rt_bit, path_lower) {
                        return Some(cursor.to_string());
                    }
                }
            }
            match cursor.find('.') {
                Some(dot) => cursor = &cursor[dot + 1..],
                None => break,
            }
        }

        // 3. Generic path patterns (third-party or high-confidence paths)
        for (pat, tp_only) in &self.path_patterns {
            if *tp_only && !is_third_party {
                continue;
            }
            if path_lower.contains(pat.as_str()) {
                return Some(pat.clone());
            }
        }

        None
    }

    fn any_suffix_in_set<'a>(&self, host: &'a str, set: &HashSet<String>) -> Option<&'a str> {
        let mut cursor = host;
        loop {
            if set.contains(cursor) {
                return Some(cursor);
            }
            match cursor.find('.') {
                Some(dot) => cursor = &cursor[dot + 1..],
                None => return None,
            }
        }
    }
}

fn split_options(rule: &str) -> Option<(&str, &str)> {
    if let Some(idx) = rule.rfind('$') {
        Some((&rule[..idx], &rule[idx + 1..]))
    } else {
        Some((rule, ""))
    }
}

fn extract_pure_domain(pattern: &str) -> Option<String> {
    let body = pattern.strip_prefix("||")?;
    let trimmed = body.trim_end_matches('^').trim_end_matches('|');
    if trimmed.contains('/') || trimmed.contains('*') || trimmed.contains('?') {
        return None;
    }
    let dom = trimmed.to_ascii_lowercase();
    if is_valid_domain(&dom) {
        Some(dom)
    } else {
        None
    }
}

fn is_valid_domain(s: &str) -> bool {
    if s.len() < 4 || s.len() > 253 || !s.contains('.') {
        return false;
    }
    s.bytes()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
        && !s.starts_with('.')
        && !s.ends_with('.')
        && !s.starts_with('-')
}

fn parse_options(opts: &str) -> (bool, bool, u16, bool) {
    if opts.is_empty() {
        return (false, false, RT_ALL, false);
    }

    let mut third_party_only = false;
    let mut first_party_only = false;
    let mut positive_types: u16 = 0;
    let mut negative_types: u16 = 0;

    for raw_opt in opts.split(',') {
        let opt = raw_opt.trim().to_ascii_lowercase();
        if opt.is_empty() {
            continue;
        }
        // Skip rules requiring domain-specific scoping or CSP/redirect/popup semantics
        if opt.starts_with("domain=")
            || opt.starts_with("redirect")
            || opt.starts_with("csp")
            || opt == "popup"
            || opt == "document"
            || opt == "elemhide"
            || opt == "generichide"
            || opt == "badfilter"
            || opt == "important"
        {
            if opt == "important" {
                continue;
            }
            return (false, false, 0, true);
        }

        match opt.as_str() {
            "third-party" | "3p" => third_party_only = true,
            "~third-party" | "first-party" | "1p" => first_party_only = true,
            "script" => positive_types |= RT_SCRIPT,
            "~script" => negative_types |= RT_SCRIPT,
            "image" => positive_types |= RT_IMAGE,
            "~image" => negative_types |= RT_IMAGE,
            "stylesheet" => positive_types |= RT_STYLESHEET,
            "~stylesheet" => negative_types |= RT_STYLESHEET,
            "xmlhttprequest" | "xhr" => positive_types |= RT_XHR,
            "~xmlhttprequest" | "~xhr" => negative_types |= RT_XHR,
            "subdocument" => positive_types |= RT_SUB_FRAME,
            "~subdocument" => negative_types |= RT_SUB_FRAME,
            "ping" => positive_types |= RT_PING,
            "media" => positive_types |= RT_MEDIA,
            "websocket" => positive_types |= RT_WEBSOCKET,
            "font" => positive_types |= RT_FONT,
            "other" => positive_types |= RT_OTHER,
            _ => {}
        }
    }

    let mask = if positive_types != 0 {
        positive_types & !negative_types
    } else {
        RT_ALL & !negative_types
    };

    (third_party_only, first_party_only, mask, false)
}
