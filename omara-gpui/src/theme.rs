use crate::state::ThemeMode;
use gpui_kit::{Hsla, rgb, rgba};

/// Omara Private Browser's warm Sand/Umber/Amber palette rendered natively on GPU.
#[derive(Debug, Clone, Copy)]
pub struct OmaraPalette {
    pub window_bg: Hsla,
    pub tabbar_bg: Hsla,
    pub toolbar_bg: Hsla,
    pub surface_bg: Hsla,
    pub surface_hover: Hsla,
    pub surface_active: Hsla,
    pub input_bg: Hsla,
    pub border: Hsla,
    pub border_strong: Hsla,
    pub text_primary: Hsla,
    pub text_secondary: Hsla,
    pub text_muted: Hsla,
    pub accent: Hsla,
    pub accent_hover: Hsla,
    pub accent_soft: Hsla,
    pub shield_green: Hsla,
    pub shield_soft: Hsla,
    pub burn_red: Hsla,
    pub burn_soft: Hsla,
    pub warning_amber: Hsla,
}

impl OmaraPalette {
    pub fn for_mode(mode: ThemeMode) -> Self {
        match mode {
            ThemeMode::WarmDark => Self {
                window_bg: rgb(0x161412).into(),
                tabbar_bg: rgb(0x1b1815).into(),
                toolbar_bg: rgb(0x231f1b).into(),
                surface_bg: rgb(0x2a2520).into(),
                surface_hover: rgb(0x342e28).into(),
                surface_active: rgb(0x3c342d).into(),
                input_bg: rgb(0x191613).into(),
                border: rgba(0xf3ece41a).into(),
                border_strong: rgba(0xf3ece42e).into(),
                text_primary: rgb(0xf5efe8).into(),
                text_secondary: rgb(0xcabfb3).into(),
                text_muted: rgb(0x94887c).into(),
                accent: rgb(0xde663d).into(),
                accent_hover: rgb(0xeb764f).into(),
                accent_soft: rgba(0xde663d28).into(),
                shield_green: rgb(0x34d399).into(),
                shield_soft: rgba(0x10b98126).into(),
                burn_red: rgb(0xe85535).into(),
                burn_soft: rgba(0xe8553528).into(),
                warning_amber: rgb(0xf59e0b).into(),
            },
            ThemeMode::WarmLight => Self {
                window_bg: rgb(0xf7f4ef).into(),
                tabbar_bg: rgb(0xede7de).into(),
                toolbar_bg: rgb(0xfbf9f6).into(),
                surface_bg: rgb(0xffffff).into(),
                surface_hover: rgb(0xf2ece3).into(),
                surface_active: rgb(0xe7dfd3).into(),
                input_bg: rgb(0xf3efe9).into(),
                border: rgba(0x241b141a).into(),
                border_strong: rgba(0x241b1430).into(),
                text_primary: rgb(0x231b15).into(),
                text_secondary: rgb(0x574a3f).into(),
                text_muted: rgb(0x837568).into(),
                accent: rgb(0xc9552c).into(),
                accent_hover: rgb(0xb34721).into(),
                accent_soft: rgba(0xc9552c1c).into(),
                shield_green: rgb(0x059669).into(),
                shield_soft: rgba(0x0596691c).into(),
                burn_red: rgb(0xd94826).into(),
                burn_soft: rgba(0xd948261c).into(),
                warning_amber: rgb(0xd97706).into(),
            },
        }
    }
}
