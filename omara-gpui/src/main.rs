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

fn main() {
    #[cfg(target_os = "linux")]
    let app = gpui_kit::platform::linux(gpui_kit::WindowingModes::X11);
    #[cfg(not(target_os = "linux"))]
    let app = gpui_kit::application();

    app.with_assets(gpui_kit::assets::Assets).run(|cx| {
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
    });
}
