use crate::state::{ColorThemeId, ThemeMode};
use gpui_kit::{rgb, rgba, Hsla};

/// Exact Omara v1.6.0 color tokens (--omara-frame, --omara-toolbar, --omara-omnibox,
/// --omara-ntp-bg, --omara-ntp-surface, --omara-accent) rendered natively on GPU.
#[derive(Debug, Clone, Copy)]
pub struct OmaraPalette {
    pub frame: Hsla,
    pub frame_text: Hsla,
    pub frame_muted: Hsla,
    pub tab_hover: Hsla,
    pub toolbar: Hsla,
    pub toolbar_hover: Hsla,
    pub omnibox: Hsla,
    pub ntp_bg: Hsla,
    pub ntp_surface: Hsla,
    pub surface_hover: Hsla,
    pub border: Hsla,
    pub border_strong: Hsla,
    pub text_primary: Hsla,
    pub text_secondary: Hsla,
    pub text_muted: Hsla,
    pub accent: Hsla,
    pub accent_hover: Hsla,
    pub accent_soft: Hsla,
    pub accent_text: Hsla,
    pub shield_green: Hsla,
    pub shield_soft: Hsla,
    pub burn_red: Hsla,
    pub burn_soft: Hsla,
    pub warning_amber: Hsla,
}

impl OmaraPalette {
    pub fn resolve(mode: ThemeMode, theme: ColorThemeId) -> Self {
        match mode {
            ThemeMode::WarmLight => {
                let (frame, toolbar, omnibox, accent, accent_hover, accent_soft, accent_text) =
                    match theme {
                        ColorThemeId::WarmSand => (
                            rgb(0xefe4d6),
                            rgb(0xfdfbf8),
                            rgb(0xf6efe7),
                            rgb(0xb87424),
                            rgb(0x9a5f1b),
                            rgba(0xb874241f),
                            rgb(0x8c5517),
                        ),
                        ColorThemeId::NeutralClassic => (
                            rgb(0xe8e8e8),
                            rgb(0xffffff),
                            rgb(0xf3f3f3),
                            rgb(0xb87424),
                            rgb(0x9a5f1b),
                            rgba(0xb874241f),
                            rgb(0x8c5517),
                        ),
                        ColorThemeId::WarmCoral => (
                            rgb(0xf5dfd8),
                            rgb(0xfefbf9),
                            rgb(0xf7ece8),
                            rgb(0xde5833),
                            rgb(0xc44825),
                            rgba(0xde58331f),
                            rgb(0xb53e1d),
                        ),
                        ColorThemeId::PrivacyBlue => (
                            rgb(0xdce5fc),
                            rgb(0xfbfcff),
                            rgb(0xedf2fc),
                            rgb(0x3969ef),
                            rgb(0x2856d6),
                            rgba(0x3969ef1f),
                            rgb(0x254ec0),
                        ),
                        ColorThemeId::ForestGreen => (
                            rgb(0xd8ece4),
                            rgb(0xfafdfb),
                            rgb(0xebf4f0),
                            rgb(0x1f7a5a),
                            rgb(0x176247),
                            rgba(0x1f7a5a1f),
                            rgb(0x14553e),
                        ),
                        ColorThemeId::PureCharcoal => (
                            rgb(0xdedede),
                            rgb(0xfafafa),
                            rgb(0xefefef),
                            rgb(0x3a3a3a),
                            rgb(0x262626),
                            rgba(0x3a3a3a1c),
                            rgb(0x262626),
                        ),
                    };

                Self {
                    frame: frame.into(),
                    frame_text: rgb(0x222222).into(),
                    frame_muted: rgb(0x666666).into(),
                    tab_hover: rgba(0x0000000e).into(),
                    toolbar: toolbar.into(),
                    toolbar_hover: rgba(0x0000000f).into(),
                    omnibox: omnibox.into(),
                    ntp_bg: rgb(0xf7f7f7).into(),
                    ntp_surface: rgb(0xffffff).into(),
                    surface_hover: rgb(0xf3f0eb).into(),
                    border: rgba(0x6f563d24).into(),
                    border_strong: rgba(0x6f563d3d).into(),
                    text_primary: rgb(0x222222).into(),
                    text_secondary: rgb(0x55524e).into(),
                    text_muted: rgb(0x7c7670).into(),
                    accent: accent.into(),
                    accent_hover: accent_hover.into(),
                    accent_soft: accent_soft.into(),
                    accent_text: accent_text.into(),
                    shield_green: rgb(0x0f8a5f).into(),
                    shield_soft: rgba(0x0f8a5f1a).into(),
                    burn_red: rgb(0xde5833).into(),
                    burn_soft: rgba(0xde58331a).into(),
                    warning_amber: rgb(0xd97706).into(),
                }
            }
            ThemeMode::WarmDark => {
                let (frame, toolbar, omnibox, accent, accent_hover, accent_soft, accent_text) =
                    match theme {
                        ColorThemeId::WarmSand => (
                            rgb(0x1c1815),
                            rgb(0x26211d),
                            rgb(0x1b1714),
                            rgb(0xd48c38),
                            rgb(0xe29d4c),
                            rgba(0xd48c3828),
                            rgb(0xe8a85a),
                        ),
                        ColorThemeId::NeutralClassic => (
                            rgb(0x1a1a1a),
                            rgb(0x252525),
                            rgb(0x1c1c1c),
                            rgb(0xd48c38),
                            rgb(0xe29d4c),
                            rgba(0xd48c3828),
                            rgb(0xe8a85a),
                        ),
                        ColorThemeId::WarmCoral => (
                            rgb(0x201715),
                            rgb(0x2a1f1c),
                            rgb(0x1c1412),
                            rgb(0xea6d49),
                            rgb(0xf2805e),
                            rgba(0xea6d4928),
                            rgb(0xf49072),
                        ),
                        ColorThemeId::PrivacyBlue => (
                            rgb(0x151926),
                            rgb(0x1e2436),
                            rgb(0x151a27),
                            rgb(0x5c89f7),
                            rgb(0x749bf9),
                            rgba(0x5c89f728),
                            rgb(0x88abfa),
                        ),
                        ColorThemeId::ForestGreen => (
                            rgb(0x141d19),
                            rgb(0x1c2823),
                            rgb(0x141d19),
                            rgb(0x34b285),
                            rgb(0x46c497),
                            rgba(0x34b28528),
                            rgb(0x5ed2a8),
                        ),
                        ColorThemeId::PureCharcoal => (
                            rgb(0x161616),
                            rgb(0x212121),
                            rgb(0x181818),
                            rgb(0xb8b8b8),
                            rgb(0xd0d0d0),
                            rgba(0xffffff1a),
                            rgb(0xdcdcdc),
                        ),
                    };

                Self {
                    frame: frame.into(),
                    frame_text: rgb(0xf2ede8).into(),
                    frame_muted: rgb(0xa39b93).into(),
                    tab_hover: rgba(0xffffff0f).into(),
                    toolbar: toolbar.into(),
                    toolbar_hover: rgba(0xffffff12).into(),
                    omnibox: omnibox.into(),
                    ntp_bg: rgb(0x1a1918).into(),
                    ntp_surface: rgb(0x262422).into(),
                    surface_hover: rgb(0x312e2b).into(),
                    border: rgba(0xf3ece41c).into(),
                    border_strong: rgba(0xf3ece433).into(),
                    text_primary: rgb(0xf5f0ea).into(),
                    text_secondary: rgb(0xc7bfb6).into(),
                    text_muted: rgb(0x948c84).into(),
                    accent: accent.into(),
                    accent_hover: accent_hover.into(),
                    accent_soft: accent_soft.into(),
                    accent_text: accent_text.into(),
                    shield_green: rgb(0x34d399).into(),
                    shield_soft: rgba(0x10b98126).into(),
                    burn_red: rgb(0xe85d3a).into(),
                    burn_soft: rgba(0xe85d3a26).into(),
                    warning_amber: rgb(0xf59e0b).into(),
                }
            }
        }
    }

    pub fn tile_accent(idx: usize) -> Hsla {
        const TILE_ACCENTS: [u32; 6] = [
            0xb87424, 0x8c5517, 0xa6632a, 0x7c5a3c, 0x9c6b3b, 0x6e5138,
        ];
        rgb(TILE_ACCENTS[idx % TILE_ACCENTS.len()]).into()
    }
}
