use crate::state::{SearchEngine, SearchResultItem};
use std::time::Duration;

#[derive(Debug, Clone)]
pub enum OmniboxResolution {
    Internal(String),
    WebUrl(String),
    OmaraSearch(String),
}

/// Resolve user input from the address bar or New Tab search box into either
/// an internal `omara://` page, a normalized web URL, or an Omara/engine search.
pub fn resolve_omnibox_input(raw: &str, engine: SearchEngine) -> OmniboxResolution {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return OmniboxResolution::Internal("omara://newtab".into());
    }

    if trimmed.starts_with("omara://") {
        return OmniboxResolution::Internal(trimmed.to_string());
    }

    // Explicit scheme
    if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
        return OmniboxResolution::WebUrl(trimmed.to_string());
    }

    // localhost or domain-like token without spaces
    if !trimmed.contains(' ') {
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("localhost") || lower.starts_with("127.0.0.1") {
            return OmniboxResolution::WebUrl(format!("http://{trimmed}"));
        }
        if let Some(dot) = trimmed.rfind('.') {
            let tld = &trimmed[dot + 1..];
            let tld_clean = tld.split('/').next().unwrap_or("");
            if tld_clean.len() >= 2
                && tld_clean.len() <= 12
                && tld_clean.chars().all(|c| c.is_ascii_alphabetic())
            {
                return OmniboxResolution::WebUrl(format!("https://{trimmed}"));
            }
        }
    }

    // Search query
    if engine == SearchEngine::Omara {
        OmniboxResolution::OmaraSearch(trimmed.to_string())
    } else {
        OmniboxResolution::WebUrl(engine.search_url(trimmed))
    }
}

fn http_client(timeout_ms: u64) -> reqwest::blocking::Client {
    reqwest::blocking::Client::builder()
        .timeout(Duration::from_millis(timeout_ms))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36")
        .build()
        .unwrap_or_else(|_| reqwest::blocking::Client::new())
}

/// Zero-cookie live typing suggestions via DuckDuckGo AC with Wikipedia fallback.
pub fn fetch_suggestions(query: &str) -> Vec<String> {
    let q = query.trim();
    if q.len() < 2 {
        return Vec::new();
    }

    let encoded = url::form_urlencoded::byte_serialize(q.as_bytes()).collect::<String>();
    let client = http_client(1800);

    // 1. DuckDuckGo autocomplete (JSON array of {phrase})
    let ddg_url = format!("https://duckduckgo.com/ac/?q={encoded}&type=list");
    if let Ok(resp) = client.get(&ddg_url).send() {
        if let Ok(val) = resp.json::<serde_json::Value>() {
            if let Some(arr) = val.get(1).and_then(|v| v.as_array()) {
                let items: Vec<String> = arr
                    .iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .take(6)
                    .collect();
                if !items.is_empty() {
                    return items;
                }
            }
        }
    }

    // 2. Fallback: Wikipedia OpenSearch
    let wiki_url = format!(
        "https://en.wikipedia.org/w/api.php?action=opensearch&search={encoded}&limit=6&format=json"
    );
    if let Ok(resp) = client.get(&wiki_url).send() {
        if let Ok(val) = resp.json::<serde_json::Value>() {
            if let Some(arr) = val.get(1).and_then(|v| v.as_array()) {
                return arr
                    .iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .take(6)
                    .collect();
            }
        }
    }

    Vec::new()
}

/// Zero-cookie Omara Private Search combining Official Site shortcuts, DuckDuckGo Lite,
/// and Wikipedia OpenSearch so results are always fast and reliable.
pub fn run_omara_search(query: &str) -> Result<Vec<SearchResultItem>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }

    let mut results: Vec<SearchResultItem> = Vec::new();
    let lower = q.to_ascii_lowercase();

    // Instant official site cards for common daily sites
    let known_sites: &[(&str, &str, &str, &str)] = &[
        ("youtube", "YouTube", "https://www.youtube.com", "Watch videos, music, and live streams directly in Omara with Rust ad-shield active."),
        ("wikipedia", "Wikipedia — The Free Encyclopedia", "https://en.wikipedia.org", "The free online encyclopedia written and maintained by a global community."),
        ("gmail", "Gmail", "https://mail.google.com", "Google Mail — fast, encrypted webmail directly in Omara."),
        ("github", "GitHub", "https://github.com", "Code hosting, repositories, and open-source software collaboration."),
        ("reddit", "Reddit", "https://www.reddit.com", "Dive into communities, discussions, and news across the web."),
        ("whatsapp", "WhatsApp Web", "https://web.whatsapp.com", "Private messaging from your desktop browser."),
        ("discord", "Discord", "https://discord.com/app", "Voice, video, and text communities."),
        ("duckduckgo", "DuckDuckGo", "https://duckduckgo.com", "Private search engine without tracking."),
    ];

    for (key, title, url, desc) in known_sites {
        if lower == *key || lower.starts_with(&format!("{key} ")) {
            results.push(SearchResultItem {
                title: (*title).into(),
                url: (*url).into(),
                snippet: (*desc).into(),
                source: "Official Site".into(),
            });
        }
    }

    let encoded = url::form_urlencoded::byte_serialize(q.as_bytes()).collect::<String>();
    let client = http_client(5000);

    // 1. DuckDuckGo Lite HTML (fast, lightweight, zero cookies)
    let ddg_lite = format!("https://lite.duckduckgo.com/lite/?q={encoded}");
    if let Ok(resp) = client.get(&ddg_lite).send() {
        if let Ok(html) = resp.text() {
            let parsed = parse_ddg_lite_html(&html);
            results.extend(parsed);
        }
    }

    // 2. Wikipedia OpenSearch (great for knowledge queries + reliable fallback)
    let wiki_url = format!(
        "https://en.wikipedia.org/w/api.php?action=opensearch&search={encoded}&limit=6&format=json"
    );
    if let Ok(resp) = client.get(&wiki_url).send() {
        if let Ok(val) = resp.json::<serde_json::Value>() {
            let titles = val.get(1).and_then(|v| v.as_array());
            let descs = val.get(2).and_then(|v| v.as_array());
            let urls = val.get(3).and_then(|v| v.as_array());
            if let (Some(t), Some(u)) = (titles, urls) {
                for i in 0..t.len().min(u.len()) {
                    let title = t[i].as_str().unwrap_or("").to_string();
                    let link = u[i].as_str().unwrap_or("").to_string();
                    let snippet = descs
                        .and_then(|d| d.get(i))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Wikipedia encyclopedia entry.")
                        .to_string();
                    if !title.is_empty()
                        && !link.is_empty()
                        && !results.iter().any(|r| r.url == link)
                    {
                        results.push(SearchResultItem {
                            title,
                            url: link,
                            snippet: if snippet.is_empty() {
                                "Encyclopedia article on Wikipedia.".into()
                            } else {
                                snippet
                            },
                            source: "Wikipedia".into(),
                        });
                    }
                }
            }
        }
    }

    if results.is_empty() {
        // Always provide direct fallback search links so the user is never stuck
        results.push(SearchResultItem {
            title: format!("Search DuckDuckGo for \"{q}\""),
            url: SearchEngine::DuckDuckGo.search_url(q),
            snippet: "Open live results directly on DuckDuckGo.".into(),
            source: "Fallback".into(),
        });
        results.push(SearchResultItem {
            title: format!("Search Brave for \"{q}\""),
            url: SearchEngine::Brave.search_url(q),
            snippet: "Open independent web results on Brave Search.".into(),
            source: "Fallback".into(),
        });
    }

    Ok(results)
}

fn parse_ddg_lite_html(html: &str) -> Vec<SearchResultItem> {
    let mut items = Vec::new();
    let mut cursor = html;

    while let Some(link_idx) = cursor.find("class='result-link'") {
        let before = &cursor[..link_idx];
        let href = before
            .rfind("href=\"")
            .or_else(|| before.rfind("href='"))
            .and_then(|h_pos| {
                let quote = before.as_bytes()[h_pos + 5] as char;
                let rest = &before[h_pos + 6..];
                rest.find(quote).map(|end| rest[..end].to_string())
            })
            .unwrap_or_default();

        let after = &cursor[link_idx..];
        let title = after
            .find('>')
            .and_then(|gt| {
                let inner = &after[gt + 1..];
                inner.find("</a>").map(|end| strip_html_tags(&inner[..end]))
            })
            .unwrap_or_default();

        let snippet = after
            .find("result-snippet")
            .and_then(|s_idx| {
                let s_after = &after[s_idx..];
                s_after.find('>').and_then(|gt| {
                    let inner = &s_after[gt + 1..];
                    inner.find("</td>").map(|end| strip_html_tags(&inner[..end]))
                })
            })
            .unwrap_or_default();

        let clean_url = unwrap_ddg_redirect(&href);
        if !title.is_empty() && clean_url.starts_with("http") {
            items.push(SearchResultItem {
                title,
                url: clean_url,
                snippet,
                source: "Web".into(),
            });
            if items.len() >= 10 {
                break;
            }
        }
        cursor = &cursor[link_idx + 19..];
    }
    items
}

fn unwrap_ddg_redirect(href: &str) -> String {
    if href.contains("uddg=") {
        if let Some(pos) = href.find("uddg=") {
            let encoded = &href[pos + 5..];
            let end = encoded.find('&').unwrap_or(encoded.len());
            let decoded: String = url::form_urlencoded::parse(
                format!("u={}", &encoded[..end]).as_bytes(),
            )
            .next()
            .map(|(_, v)| v.into_owned())
            .unwrap_or_default();
            if decoded.starts_with("http") {
                return decoded;
            }
        }
    }
    if href.starts_with("//") {
        format!("https:{href}")
    } else {
        href.to_string()
    }
}

fn strip_html_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_tag = false;
    for ch in input.chars() {
        match ch {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#x27;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn omnibox_resolves_domains_internal_routes_and_searches() {
        match resolve_omnibox_input("youtube.com", SearchEngine::Omara) {
            OmniboxResolution::WebUrl(u) => assert_eq!(u, "https://youtube.com"),
            other => panic!("expected WebUrl, got {other:?}"),
        }
        match resolve_omnibox_input("omara://shields", SearchEngine::Omara) {
            OmniboxResolution::Internal(r) => assert_eq!(r, "omara://shields"),
            other => panic!("expected Internal, got {other:?}"),
        }
        match resolve_omnibox_input("rust gpui browser", SearchEngine::Omara) {
            OmniboxResolution::OmaraSearch(q) => assert_eq!(q, "rust gpui browser"),
            other => panic!("expected OmaraSearch, got {other:?}"),
        }
        match resolve_omnibox_input("rust gpui", SearchEngine::DuckDuckGo) {
            OmniboxResolution::WebUrl(u) => assert!(u.starts_with("https://duckduckgo.com/?q=")),
            other => panic!("expected DuckDuckGo WebUrl, got {other:?}"),
        }
    }
}
