use crate::state::{DownloadItem, DownloadStatus};
use chrono::Utc;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

pub fn downloads_dir() -> PathBuf {
    dirs::download_dir().unwrap_or_else(|| {
        dirs::home_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("Downloads")
    })
}

/// Detect whether a URL points to a directly downloadable binary/archive/document.
pub fn looks_like_download_url(raw_url: &str) -> bool {
    let Ok(parsed) = url::Url::parse(raw_url) else {
        return false;
    };
    let lower_path = parsed.path().to_ascii_lowercase();
    const EXTS: &[&str] = &[
        ".exe", ".msi", ".dmg", ".pkg", ".deb", ".rpm", ".appimage", ".zip", ".tar.gz", ".tgz",
        ".7z", ".rar", ".pdf", ".xlsx", ".docx", ".pptx", ".csv", ".mp3", ".mp4", ".iso",
    ];
    EXTS.iter().any(|ext| lower_path.ends_with(ext))
}

/// Generate a collision-free target file path in the Downloads folder (`file (1).ext`).
pub fn unique_download_path(dir: &Path, raw_filename: &str) -> (String, PathBuf) {
    let clean: String = raw_filename
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => c,
        })
        .collect();
    let base_name = if clean.trim().is_empty() {
        "download.bin".to_string()
    } else {
        clean
    };

    let candidate = dir.join(&base_name);
    if !candidate.exists() {
        return (base_name, candidate);
    }

    let path = Path::new(&base_name);
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("download");
    let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("");

    for i in 1..1000 {
        let numbered = if ext.is_empty() {
            format!("{stem} ({i})")
        } else {
            format!("{stem} ({i}).{ext}")
        };
        let p = dir.join(&numbered);
        if !p.exists() {
            return (numbered, p);
        }
    }
    (base_name, candidate)
}

pub fn infer_filename_from_url(raw_url: &str) -> String {
    url::Url::parse(raw_url)
        .ok()
        .and_then(|u| {
            u.path_segments()
                .and_then(|s| s.last().map(|seg| seg.to_string()))
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "download.bin".into())
}

/// Refresh on-disk existence of completed downloads so deleted files show `Removed` strikethrough.
pub fn refresh_download_existence(items: &mut [DownloadItem]) {
    for item in items.iter_mut() {
        if item.status == DownloadStatus::Completed && !Path::new(&item.path).exists() {
            item.status = DownloadStatus::Removed;
        } else if item.status == DownloadStatus::Removed && Path::new(&item.path).exists() {
            item.status = DownloadStatus::Completed;
        }
    }
}

/// Start an asynchronous background download on an OS thread, updating shared state as chunks stream in.
pub fn spawn_background_download(
    id: u64,
    url: String,
    shared_downloads: Arc<Mutex<Vec<DownloadItem>>>,
) -> DownloadItem {
    let dir = downloads_dir();
    let _ = fs::create_dir_all(&dir);
    let inferred = infer_filename_from_url(&url);
    let (filename, dest_path) = unique_download_path(&dir, &inferred);
    let dest_str = dest_path.to_string_lossy().to_string();

    let item = DownloadItem {
        id,
        filename: filename.clone(),
        url: url.clone(),
        path: dest_str.clone(),
        bytes_received: 0,
        total_bytes: None,
        status: DownloadStatus::InProgress,
        started_at: Utc::now().timestamp(),
        error: None,
    };

    if let Ok(mut list) = shared_downloads.lock() {
        list.insert(0, item.clone());
    }

    std::thread::spawn(move || {
        let client = reqwest::blocking::Client::builder()
            .timeout(Duration::from_secs(300))
            .build()
            .unwrap_or_else(|_| reqwest::blocking::Client::new());

        let result = (|| -> Result<u64, String> {
            let mut resp = client
                .get(&url)
                .send()
                .map_err(|e| format!("Network error: {e}"))?;
            if !resp.status().is_success() {
                return Err(format!("HTTP {}", resp.status()));
            }
            let total = resp.content_length();
            if let Ok(mut list) = shared_downloads.lock() {
                if let Some(entry) = list.iter_mut().find(|d| d.id == id) {
                    entry.total_bytes = total;
                }
            }

            let mut file =
                File::create(&dest_path).map_err(|e| format!("Could not create file: {e}"))?;
            let mut buf = [0u8; 32 * 1024];
            let mut received: u64 = 0;

            loop {
                let n = resp
                    .read(&mut buf)
                    .map_err(|e| format!("Read interrupted: {e}"))?;
                if n == 0 {
                    break;
                }
                file.write_all(&buf[..n])
                    .map_err(|e| format!("Disk write error: {e}"))?;
                received += n as u64;

                if let Ok(mut list) = shared_downloads.lock() {
                    if let Some(entry) = list.iter_mut().find(|d| d.id == id) {
                        entry.bytes_received = received;
                    }
                }
            }
            Ok(received)
        })();

        if let Ok(mut list) = shared_downloads.lock() {
            if let Some(entry) = list.iter_mut().find(|d| d.id == id) {
                match result {
                    Ok(total_received) => {
                        entry.bytes_received = total_received;
                        entry.status = DownloadStatus::Completed;
                    }
                    Err(err) => {
                        entry.status = DownloadStatus::Failed;
                        entry.error = Some(err);
                    }
                }
            }
        }
    });

    item
}

pub fn format_bytes(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    let b = bytes as f64;
    if b >= GB {
        format!("{:.1} GB", b / GB)
    } else if b >= MB {
        format!("{:.1} MB", b / MB)
    } else if b >= KB {
        format!("{:.0} KB", b / KB)
    } else {
        format!("{bytes} B")
    }
}

pub fn open_file_native(path: &str) {
    let _ = open::that(path);
}

pub fn open_downloads_folder_native() {
    let dir = downloads_dir();
    let _ = fs::create_dir_all(&dir);
    let _ = open::that(&dir);
}
