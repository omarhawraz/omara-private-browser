fn main() {
    #[cfg(windows)]
    {
        let icon_path = "../build/icon.ico";
        if std::path::Path::new(icon_path).exists() {
            let mut res = winres::WindowsResource::new();
            res.set_icon(icon_path);
            res.set("ProductName", "Omara Private Browser");
            res.set("FileDescription", "Omara Private Browser — Rust + GPUI");
            res.set("LegalCopyright", "Omara Private Browser");
            if let Err(err) = res.compile() {
                println!("cargo:warning=Failed to embed Windows icon: {err}");
            }
        }
    }
}
