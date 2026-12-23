#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod burn;
mod downloads;
mod search;
mod shield;
mod state;
mod theme;
mod webview_host;

use app::{bind_keys, OmaraBrowserView};
use gpui_kit::{
    px, size, AppContext as _, Bounds, TaskExt as _, TitlebarOptions, WindowBounds, WindowOptions,
};

fn install_crash_logger() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let dir = state::data_dir();
        let _ = std::fs::create_dir_all(&dir);
        let log_path = dir.join("crash.log");
        let msg = format!(
            "[{}] Omara Private Browser panic: {info}\n",
            chrono::Utc::now().to_rfc3339()
        );
        let _ = std::fs::write(&log_path, &msg);
        default_hook(info);
    }));
}

fn main() {
    install_crash_logger();

    #[cfg(target_os = "linux")]
    let app = gpui_kit::platform::linux(gpui_kit::WindowingModes::X11);
    #[cfg(not(target_os = "linux"))]
    let app = gpui_kit::application();

    app.with_assets(gpui_kit::assets::AllAssets).run(|cx| {
        gpui_kit::init(cx);
        bind_keys(cx);

        let bounds = Bounds::centered(None, size(px(1360.0), px(860.0)), cx);
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(bounds)),
            titlebar: Some(TitlebarOptions {
                title: Some("Omara Private Browser".into()),
                ..Default::default()
            }),
            ..Default::default()
        };

        gpui_kit::open_window(options, cx, |window, cx| {
            cx.new(|cx| OmaraBrowserView::new(window, cx))
        })
        .detach_and_log_err(cx);
        cx.activate(true);
    });
}
