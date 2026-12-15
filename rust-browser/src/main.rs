mod adblock;
mod documents;
mod privacy;
mod vpn;

use adblock::{sanitize_and_extract, CleanPage, ReaderBlock, ShieldConfig};
use documents::{
    evaluate_cell, load_csv_file, load_excel_file, save_docx_file, save_excel_file, SheetGrid,
    WordDoc,
};
use eframe::egui;
use privacy::fetch_page_hardened;
use vpn::{VpnConfig, VPN_NODES};

#[derive(Clone, PartialEq, Eq)]
enum ActiveTabKind {
    Browser,
    ExcelStudio,
    WordStudio,
    Shields,
    VpnExtension,
}

struct VelaBrowserApp {
    active_tab: ActiveTabKind,
    address_input: String,
    current_page: Option<CleanPage>,
    status_error: Option<String>,
    shields: ShieldConfig,
    vpn: VpnConfig,
    custom_domain_draft: String,
    sheets: Vec<SheetGrid>,
    active_sheet: usize,
    word_doc: WordDoc,
    total_ads_blocked: usize,
    total_trackers_blocked: usize,
}

impl Default for VelaBrowserApp {
    fn default() -> Self {
        Self {
            active_tab: ActiveTabKind::Browser,
            address_input: "https://en.wikipedia.org/wiki/Internet_privacy".into(),
            current_page: None,
            status_error: None,
            shields: ShieldConfig::default(),
            vpn: VpnConfig::default(),
            custom_domain_draft: String::new(),
            sheets: vec![SheetGrid {
                name: "Q4 Budget".into(),
                rows: vec![
                    vec!["Category".into(), "Planned ($)".into(), "Actual ($)".into(), "Variance".into()],
                    vec!["Infrastructure".into(), "4200".into(), "3980".into(), "=B2-C2".into()],
                    vec!["Security Audits".into(), "3500".into(), "3500".into(), "=B3-C3".into()],
                    vec!["Product Design".into(), "2800".into(), "2450".into(), "=B4-C4".into()],
                    vec!["Total".into(), "=SUM(B2:B4)".into(), "=SUM(C2:C4)".into(), "=SUM(D2:D4)".into()],
                ],
            }],
            active_sheet: 0,
            word_doc: WordDoc {
                title: "Zero-Login Privacy Architecture Brief".into(),
                paragraphs: vec![
                    "All browsing runs without accounts, cloud sync, or cookies.".into(),
                    "Use the toolbar to open or export native .xlsx spreadsheets and .docx Word documents locally.".into(),
                ],
            },
            total_ads_blocked: 0,
            total_trackers_blocked: 0,
        }
    }
}

impl VelaBrowserApp {
    fn navigate(&mut self, raw_url: &str) {
        self.status_error = None;
        self.address_input = raw_url.to_string();
        match fetch_page_hardened(raw_url, self.shields.https_only, &self.vpn) {
            Ok((final_url, html)) => {
                let page = sanitize_and_extract(&html, &final_url, &self.shields);
                for entry in &page.blocked {
                    match entry.category {
                        adblock::BlockCategory::Ad => self.total_ads_blocked += 1,
                        adblock::BlockCategory::Tracker | adblock::BlockCategory::Social => {
                            self.total_trackers_blocked += 1
                        }
                        _ => {}
                    }
                }
                self.address_input = page.final_url.clone();
                self.current_page = Some(page);
                self.active_tab = ActiveTabKind::Browser;
            }
            Err(err) => {
                self.status_error = Some(err);
            }
        }
    }

    fn shred_session(&mut self) {
        self.current_page = None;
        self.status_error = None;
        self.address_input.clear();
        self.total_ads_blocked = 0;
        self.total_trackers_blocked = 0;
    }
}

impl eframe::App for VelaBrowserApp {
    fn update(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        egui::TopBottomPanel::top("browser_chrome").show(ctx, |ui| {
            ui.horizontal(|ui| {
                ui.strong("Vela");
                ui.separator();

                for (kind, label) in [
                    (ActiveTabKind::Browser, "Web"),
                    (ActiveTabKind::ExcelStudio, "Excel (.xlsx)"),
                    (ActiveTabKind::WordStudio, "Word (.docx)"),
                    (ActiveTabKind::Shields, "Super Shield"),
                    (ActiveTabKind::VpnExtension, "VPN Tunnel"),
                ] {
                    if ui.selectable_label(self.active_tab == kind, label).clicked() {
                        self.active_tab = kind;
                    }
                }

                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.button("Shred Session").clicked() {
                        self.shred_session();
                    }
                    let vpn_label = if self.vpn.connected {
                        format!("VPN: {}", self.vpn.active_node().city)
                    } else {
                        "VPN: Off".into()
                    };
                    if ui.button(vpn_label).clicked() {
                        self.active_tab = ActiveTabKind::VpnExtension;
                    }
                    ui.label(format!(
                        "Blocked: {} ads · {} trackers",
                        self.total_ads_blocked, self.total_trackers_blocked
                    ));
                });
            });

            ui.separator();

            ui.horizontal(|ui| {
                let response = ui.add_sized(
                    [ui.available_width() - 90.0, 28.0],
                    egui::TextEdit::singleline(&mut self.address_input)
                        .hint_text("Enter URL (zero cookies, ads stripped)..."),
                );
                if (response.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)))
                    || ui.button("Open").clicked()
                {
                    let target = self.address_input.clone();
                    self.navigate(&target);
                }
            });
        });

        egui::CentralPanel::default().show(ctx, |ui| match self.active_tab {
            ActiveTabKind::Browser => self.render_browser_view(ui),
            ActiveTabKind::ExcelStudio => self.render_excel_studio(ui),
            ActiveTabKind::WordStudio => self.render_word_studio(ui),
            ActiveTabKind::Shields => self.render_shields_panel(ui),
            ActiveTabKind::VpnExtension => self.render_vpn_panel(ui),
        });
    }
}

impl VelaBrowserApp {
    fn render_browser_view(&mut self, ui: &mut egui::Ui) {
        if let Some(err) = &self.status_error {
            ui.colored_label(egui::Color32::from_rgb(220, 38, 38), err);
            ui.add_space(8.0);
        }

        let mut next_nav: Option<String> = None;

        if let Some(page) = &self.current_page {
            egui::ScrollArea::vertical().show(ui, |ui| {
                ui.heading(&page.title);
                ui.small(format!(
                    "{} · {} elements stripped ({} tracking params removed)",
                    page.final_url,
                    page.blocked.len(),
                    page.utm_stripped
                ));
                ui.separator();

                for block in &page.blocks {
                    match block {
                        ReaderBlock::Heading(_, text) => {
                            ui.add_space(6.0);
                            ui.strong(text);
                        }
                        ReaderBlock::Paragraph(text) => {
                            ui.label(text);
                            ui.add_space(4.0);
                        }
                        ReaderBlock::Bullet(text) => {
                            ui.label(format!("• {text}"));
                        }
                        ReaderBlock::Quote(text) => {
                            ui.italics(text);
                        }
                    }
                }

                if !page.links.is_empty() {
                    ui.separator();
                    ui.strong("Clean Destination Links");
                    for (label, href) in &page.links {
                        if ui.link(label).clicked() {
                            next_nav = Some(href.clone());
                        }
                    }
                }
            });
        } else {
            ui.heading("Vela Private Browser (Rust)");
            ui.label("Zero logins. Zero cookies. Super ad & tracker stripping enabled.");
            ui.add_space(12.0);
            for (label, url) in [
                ("Wikipedia: Internet Privacy", "https://en.wikipedia.org/wiki/Internet_privacy"),
                ("Hacker News", "https://news.ycombinator.com"),
                ("NPR Text Edition", "https://text.npr.org"),
            ] {
                if ui.button(label).clicked() {
                    next_nav = Some(url.into());
                }
            }
        }

        if let Some(url) = next_nav {
            self.navigate(&url);
        }
    }

    fn render_excel_studio(&mut self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            ui.heading("SheetCraft — Local Excel & CSV Studio");
            if ui.button("Open .xlsx / .csv").clicked() {
                if let Some(path) = rfd::FileDialog::new()
                    .add_filter("Spreadsheets", &["xlsx", "xls", "csv"])
                    .pick_file()
                {
                    let is_csv = path.extension().and_then(|e| e.to_str()) == Some("csv");
                    let loaded = if is_csv {
                        load_csv_file(&path).map(|s| vec![s])
                    } else {
                        load_excel_file(&path)
                    };
                    match loaded {
                        Ok(s) if !s.is_empty() => {
                            self.sheets = s;
                            self.active_sheet = 0;
                        }
                        Ok(_) => self.status_error = Some("Spreadsheet has no rows.".into()),
                        Err(e) => self.status_error = Some(e),
                    }
                }
            }
            if ui.button("Export .xlsx").clicked() {
                if let Some(path) = rfd::FileDialog::new()
                    .set_file_name("workbook.xlsx")
                    .save_file()
                {
                    if let Err(e) = save_excel_file(&path, &self.sheets) {
                        self.status_error = Some(e);
                    }
                }
            }
            if ui.button("+ Row").clicked() {
                if let Some(sheet) = self.sheets.get_mut(self.active_sheet) {
                    let cols = sheet.rows.first().map(|r| r.len()).unwrap_or(4);
                    sheet.rows.push(vec![String::new(); cols]);
                }
            }
        });
        ui.separator();

        if let Some(sheet) = self.sheets.get_mut(self.active_sheet) {
            let snapshot = sheet.rows.clone();
            egui::ScrollArea::both().show(ui, |ui| {
                egui::Grid::new("excel_grid").striped(true).show(ui, |ui| {
                    for row in &mut sheet.rows {
                        for cell in row.iter_mut() {
                            ui.add(egui::TextEdit::singleline(cell).desired_width(130.0));
                        }
                        ui.end_row();
                    }
                });
                ui.add_space(10.0);
                ui.strong("Calculated Formula Preview:");
                for (r_idx, row) in snapshot.iter().enumerate() {
                    let evaluated: Vec<String> = row.iter().map(|c| evaluate_cell(&snapshot, c)).collect();
                    ui.monospace(format!("Row {}: {}", r_idx + 1, evaluated.join(" | ")));
                }
            });
        }
    }

    fn render_word_studio(&mut self, ui: &mut egui::Ui) {
        ui.horizontal(|ui| {
            ui.heading("DocStudio — Local Word (.docx) Editor");
            if ui.button("Export .docx").clicked() {
                if let Some(path) = rfd::FileDialog::new()
                    .set_file_name("document.docx")
                    .save_file()
                {
                    if let Err(e) = save_docx_file(&path, &self.word_doc) {
                        self.status_error = Some(e);
                    }
                }
            }
            if ui.button("+ Paragraph").clicked() {
                self.word_doc.paragraphs.push(String::new());
            }
        });
        ui.separator();
        ui.label("Document Title:");
        ui.text_edit_singleline(&mut self.word_doc.title);
        ui.add_space(8.0);
        egui::ScrollArea::vertical().show(ui, |ui| {
            for (idx, para) in self.word_doc.paragraphs.iter_mut().enumerate() {
                ui.label(format!("Paragraph {}", idx + 1));
                ui.add(
                    egui::TextEdit::multiline(para)
                        .desired_rows(3)
                        .desired_width(f32::INFINITY),
                );
            }
        });
    }

    fn render_shields_panel(&mut self, ui: &mut egui::Ui) {
        ui.heading("Vela Super Shield");
        ui.checkbox(&mut self.shields.enabled, "Enable Global Shield");
        ui.checkbox(&mut self.shields.block_ads, "Block Ad Networks & Banners");
        ui.checkbox(&mut self.shields.block_trackers, "Block Analytics & 1x1 Pixels");
        ui.checkbox(&mut self.shields.block_social, "Block Social Tracking Beacons");
        ui.checkbox(&mut self.shields.block_cookie_nags, "Strip Cookie Consent Nags");
        ui.checkbox(&mut self.shields.strip_utm, "Strip UTM & Click-ID URL Parameters");
        ui.checkbox(&mut self.shields.https_only, "Enforce HTTPS-Only Upgrades");
        ui.separator();
        ui.horizontal(|ui| {
            ui.text_edit_singleline(&mut self.custom_domain_draft);
            if ui.button("Block Domain").clicked() && !self.custom_domain_draft.trim().is_empty() {
                self.shields
                    .custom_blocked_domains
                    .push(self.custom_domain_draft.trim().to_ascii_lowercase());
                self.custom_domain_draft.clear();
            }
        });
        for domain in &self.shields.custom_blocked_domains {
            ui.monospace(format!("• {domain}"));
        }
    }

    fn render_vpn_panel(&mut self, ui: &mut egui::Ui) {
        ui.heading("Vela Privacy Tunnel (VPN Extension)");
        ui.checkbox(&mut self.vpn.connected, "Enable Encrypted Tunnel Routing");
        ui.checkbox(&mut self.vpn.kill_switch, "Network Kill Switch");
        ui.checkbox(&mut self.vpn.webrtc_leak_guard, "WebRTC IP Leak Guard");
        ui.separator();
        ui.strong("Exit Node:");
        for node in VPN_NODES {
            let selected = self.vpn.selected_node_id == node.id;
            if ui
                .radio(
                    selected,
                    format!("{} ({}) · {} · {}", node.city, node.country, node.protocol, node.jurisdiction),
                )
                .clicked()
            {
                self.vpn.selected_node_id = node.id.into();
            }
        }
    }
}

fn main() -> eframe::Result<()> {
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_inner_size([1280.0, 820.0])
            .with_title("Vela Private Browser (Rust)"),
        ..Default::default()
    };
    eframe::run_native(
        "Vela Private Browser",
        options,
        Box::new(|_cc| Ok(Box::new(VelaBrowserApp::default()))),
    )
}
