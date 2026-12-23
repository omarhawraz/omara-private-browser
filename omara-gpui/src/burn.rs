use gpui_kit::{
    div, px, relative, rgb, rgba, IntoElement, ParentElement as _, Styled as _,
};

/// Render Omara's single signature Scorch + Rising Flame Burn animation on the GPU at 120 FPS.
/// `progress` runs smoothly from `0.0` to `1.0` over ~1.15 seconds.
pub fn render_burn_overlay(progress: f32) -> impl IntoElement {
    let p = progress.clamp(0.0, 1.0);
    // Flame wall rises rapidly from bottom (0.0 -> 0.55) then fades cleanly into ash (0.55 -> 1.0)
    let rise = (p / 0.52).min(1.0);
    let fade = if p < 0.62 {
        1.0
    } else {
        1.0 - ((p - 0.62) / 0.38).clamp(0.0, 1.0)
    };

    let scorch_alpha = ((rise * 0.86) * fade).clamp(0.0, 0.92);
    let flame_height_frac = (rise * 1.08).min(1.0);
    let inner_height_frac = (rise * 0.72).min(0.85);
    let core_height_frac = (rise * 0.42).min(0.55);

    // Deterministic glowing ember particles rising at staggered velocities
    let embers: &[(f32, f32, f32, u32)] = &[
        (0.08, 1.15, 6.0, 0xfbbf24),
        (0.16, 0.92, 8.0, 0xf97316),
        (0.24, 1.32, 5.0, 0xfef08a),
        (0.33, 1.05, 7.0, 0xea580c),
        (0.41, 1.24, 6.0, 0xfbbf24),
        (0.50, 1.40, 9.0, 0xfef08a),
        (0.58, 1.08, 6.0, 0xf97316),
        (0.67, 1.28, 7.0, 0xfbbf24),
        (0.75, 0.96, 8.0, 0xea580c),
        (0.84, 1.20, 5.0, 0xfef08a),
        (0.92, 1.10, 7.0, 0xf97316),
    ];

    let badge_opacity = if p < 0.14 {
        p / 0.14
    } else if p < 0.78 {
        1.0
    } else {
        1.0 - ((p - 0.78) / 0.22).clamp(0.0, 1.0)
    };

    let mut overlay = div()
        .absolute()
        .inset_0()
        .overflow_hidden()
        .bg(rgba(
            0x14080500u32 | ((scorch_alpha * 255.0) as u32 & 0xff),
        ))
        // Outer deep ember flame wave
        .child(
            div()
                .absolute()
                .left_0()
                .right_0()
                .bottom_0()
                .h(relative(flame_height_frac))
                .bg(rgba(
                    0xc2381500u32 | (((0.52 * fade) * 255.0) as u32 & 0xff),
                )),
        )
        // Mid orange volumetric flame band
        .child(
            div()
                .absolute()
                .left_0()
                .right_0()
                .bottom_0()
                .h(relative(inner_height_frac))
                .bg(rgba(
                    0xf9731600u32 | (((0.62 * fade) * 255.0) as u32 & 0xff),
                )),
        )
        // Bright gold thermal core along bottom edge
        .child(
            div()
                .absolute()
                .left_0()
                .right_0()
                .bottom_0()
                .h(relative(core_height_frac))
                .bg(rgba(
                    0xfbbf2400u32 | (((0.55 * fade) * 255.0) as u32 & 0xff),
                )),
        );

    // Rising ember sparks
    for (x_frac, speed, size, color_hex) in embers {
        let y_from_bottom = ((p * speed * 1.15) - 0.05).clamp(0.0, 1.05);
        let ember_fade = fade * (1.0 - (y_from_bottom * 0.55)).clamp(0.0, 1.0);
        let rgba_hex = (*color_hex << 8) | (((ember_fade * 255.0) as u32) & 0xff);
        overlay = overlay.child(
            div()
                .absolute()
                .left(relative(*x_frac))
                .bottom(relative(y_from_bottom))
                .w(px(*size))
                .h(px(*size))
                .rounded_full()
                .bg(rgba(rgba_hex)),
        );
    }

    // Centered crisp status badge
    overlay.child(
        div()
            .absolute()
            .inset_0()
            .flex()
            .items_center()
            .justify_center()
            .child(
                div()
                    .opacity(badge_opacity)
                    .px(px(22.0))
                    .py(px(14.0))
                    .rounded(px(16.0))
                    .bg(rgba(0x1b120ef0))
                    .border_1()
                    .border_color(rgba(0xf9731666))
                    .flex()
                    .flex_col()
                    .items_center()
                    .gap(px(4.0))
                    .child(
                        div()
                            .text_sm()
                            .font_weight(gpui_kit::FontWeight::SEMIBOLD)
                            .text_color(rgb(0xfef3c7))
                            .child("Burning Tabs & Local Data"),
                    )
                    .child(
                        div()
                            .text_xs()
                            .text_color(rgb(0xfdba74))
                            .child("Wiping WebViews, history, cookies & caches in Rust"),
                    ),
            ),
    )
}
