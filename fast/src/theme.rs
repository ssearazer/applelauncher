//! The 36 launcher themes as flat palettes (same ids and colours as the Electron version; glass themes use their solid fallback).

use eframe::egui::{self, Color32, CornerRadius, Stroke, Visuals};

#[derive(Clone, Copy)]
pub struct Palette {
    pub dark: bool,
    pub bg: Color32,
    pub surface: Color32,
    pub card: Color32,
    pub border: Color32,
    pub text: Color32,
    pub muted: Color32,
    pub accent: Color32,
    pub accent_fg: Color32,
}

const fn hex(h: u32) -> Color32 {
    Color32::from_rgb((h >> 16) as u8, (h >> 8) as u8, h as u8)
}

/// (id, group, dark, bg, surface, card, border, text, muted, accent, accentFg)
type Spec = (&'static str, &'static str, bool, u32, u32, u32, u32, u32, u32, u32, u32);

pub const DARK: Spec = ("dark", "base", true, 0x0b0b0b, 0x0e0e0e, 0x141414, 0x222222, 0xffffff, 0x8e8e93, 0xffffff, 0x0b0b0b);
pub const LIGHT: Spec = ("light", "base", false, 0xffffff, 0xf5f5f7, 0xfafafa, 0xe5e5e7, 0x111111, 0x737373, 0x111111, 0xffffff);

pub const THEMES: &[Spec] = &[
    ("system", "base", true, 0, 0, 0, 0, 0, 0, 0, 0),
    DARK,
    LIGHT,
    ("oled", "base", true, 0x000000, 0x000000, 0x0a0a0a, 0x1c1c1c, 0xffffff, 0x8e8e93, 0xffffff, 0x000000),
    ("contrast", "base", true, 0x000000, 0x000000, 0x0d0d0d, 0x8c8c8c, 0xffffff, 0xd6d6d6, 0xffe600, 0x000000),
    ("paper", "base", false, 0xf6f1e7, 0xeee7d8, 0xfbf8f1, 0xddd3bd, 0x2b2418, 0x6e6350, 0x7a4f2a, 0xffffff),
    ("glass-dark", "glass", true, 0x17171c, 0x111115, 0x1f1f25, 0x2e2e36, 0xffffff, 0xc9c9d2, 0xffffff, 0x111111),
    ("glass-light", "glass", false, 0xeeeef2, 0xe6e6ec, 0xf8f8fb, 0xd8d8de, 0x111111, 0x4a4a52, 0x111111, 0xffffff),
    ("mica-dark", "glass", true, 0x202024, 0x1a1a1e, 0x2a2a2f, 0x37373d, 0xffffff, 0xc4c4cc, 0xffffff, 0x111111),
    ("mica-light", "glass", false, 0xf1f1f5, 0xe9e9ef, 0xfbfbfd, 0xdadae0, 0x111111, 0x4a4a52, 0x111111, 0xffffff),
    ("spotify", "apps", true, 0x121212, 0x000000, 0x181818, 0x2a2a2a, 0xffffff, 0xb3b3b3, 0x1db954, 0x000000),
    ("discord", "apps", true, 0x313338, 0x2b2d31, 0x383a40, 0x42444b, 0xf2f3f5, 0xb5bac1, 0x5865f2, 0xffffff),
    ("telegram", "apps", true, 0x17212b, 0x0e1621, 0x1e2c3a, 0x2b3a4a, 0xf5f5f5, 0x9bb0c3, 0x2aabee, 0x06141f),
    ("steam", "apps", true, 0x1b2838, 0x171a21, 0x22364a, 0x31465b, 0xc7d5e0, 0x93a4b3, 0x66c0f4, 0x0a1824),
    ("twitch", "apps", true, 0x18181b, 0x0e0e10, 0x1f1f23, 0x303036, 0xefeff1, 0xadadb8, 0x9147ff, 0xffffff),
    ("github", "apps", true, 0x0d1117, 0x010409, 0x161b22, 0x30363d, 0xe6edf3, 0x8b949e, 0x238636, 0xffffff),
    ("spring", "seasons", false, 0xf8fbf4, 0xeef6e8, 0xffffff, 0xdbe8d3, 0x1f2d1c, 0x586b53, 0xc2366f, 0xffffff),
    ("summer", "seasons", false, 0xfff9ec, 0xfff0cf, 0xfffdf7, 0xf1dca8, 0x3a2a07, 0x76602b, 0xc96a00, 0x1f1200),
    ("autumn", "seasons", true, 0x1f1611, 0x17100c, 0x2a1d15, 0x44301f, 0xf5e6d3, 0xbba58b, 0xe8791f, 0x1a0e05),
    ("winter", "seasons", false, 0xf3f8fc, 0xe7f0f8, 0xffffff, 0xd2e1ee, 0x12263a, 0x4b667e, 0x2a6fb0, 0xffffff),
    ("winter-night", "seasons", true, 0x0e1a28, 0x0a131e, 0x162637, 0x243a52, 0xe6f1fb, 0x9bb4cc, 0x8cc8ff, 0x071524),
    ("overworld", "minecraft", true, 0x1d1a14, 0x15130e, 0x2a251b, 0x40372a, 0xefe8d8, 0xb3aa92, 0x6abf45, 0x0e1a08),
    ("nether", "minecraft", true, 0x200c0c, 0x170808, 0x301212, 0x4b1d1d, 0xf6dcd2, 0xc9988a, 0xff5a36, 0x1a0502),
    ("end", "minecraft", true, 0x0e0a17, 0x08050f, 0x17102a, 0x2b2047, 0xeae6f7, 0xaaa2ca, 0xb57cff, 0x12081f),
    ("deep-dark", "minecraft", true, 0x0a1214, 0x060c0d, 0x101c1f, 0x1c3337, 0xd9f3f0, 0x85b5af, 0x2ee6d0, 0x03201c),
    ("cherry-grove", "minecraft", false, 0xfff4f8, 0xfde7ef, 0xffffff, 0xf4cfdc, 0x3a1a26, 0x7f4f62, 0xc2366f, 0xffffff),
    ("forest", "nature", true, 0x101713, 0x0b110e, 0x17221b, 0x26382d, 0xe4f2e8, 0x97b3a0, 0x34d399, 0x04201a),
    ("ocean", "nature", true, 0x0a1a2a, 0x07131f, 0x102639, 0x1d3b56, 0xe3f0fb, 0x93b2cc, 0x38bdf8, 0x041a2b),
    ("sunset", "nature", true, 0x1a1020, 0x130a18, 0x26172d, 0x3d2547, 0xf8e8ee, 0xc4a1b5, 0xff7a59, 0x220b05),
    ("lavender", "nature", false, 0xf8f5ff, 0xefe9fc, 0xffffff, 0xe0d6f5, 0x241838, 0x645580, 0x7c3aed, 0xffffff),
    ("mint", "nature", false, 0xf0faf6, 0xe2f4ec, 0xffffff, 0xcde8dc, 0x10261f, 0x4b6a5e, 0x0f766e, 0xffffff),
    ("nord", "code", true, 0x2e3440, 0x272c36, 0x3b4252, 0x4c566a, 0xeceff4, 0xb4bed0, 0x88c0d0, 0x1f242d),
    ("dracula", "code", true, 0x282a36, 0x21222c, 0x343746, 0x44475a, 0xf8f8f2, 0xaab0d0, 0xbd93f9, 0x1a1b26),
    ("gruvbox", "code", true, 0x282828, 0x1d2021, 0x32302f, 0x504945, 0xebdbb2, 0xb2a58f, 0xfabd2f, 0x1d2021),
    ("tokyo-night", "code", true, 0x1a1b26, 0x16161e, 0x24283b, 0x3b4261, 0xc0caf5, 0x8f98c4, 0x7aa2f7, 0x10111a),
    ("catppuccin", "code", true, 0x1e1e2e, 0x181825, 0x313244, 0x45475a, 0xcdd6f4, 0xa1a8c6, 0xcba6f7, 0x1e1e2e),
];

pub const GROUPS: &[(&str, &str, &str)] = &[
    ("base", "Основные", "Basic"),
    ("glass", "Стекло", "Glass"),
    ("apps", "Как в приложениях", "Like your apps"),
    ("seasons", "Времена года", "Seasons"),
    ("minecraft", "Minecraft", "Minecraft"),
    ("nature", "Природа", "Nature"),
    ("code", "Редакторы кода", "Code editors"),
];

fn from(s: &Spec) -> Palette {
    Palette { dark: s.2, bg: hex(s.3), surface: hex(s.4), card: hex(s.5), border: hex(s.6), text: hex(s.7), muted: hex(s.8), accent: hex(s.9), accent_fg: hex(s.10) }
}

pub fn palette(id: &str, system_dark: bool) -> Palette {
    if id == "system" {
        return from(if system_dark { &DARK } else { &LIGHT });
    }
    THEMES.iter().find(|t| t.0 == id && t.0 != "system").map(from).unwrap_or_else(|| from(&DARK))
}

pub fn is_theme(id: &str) -> bool {
    THEMES.iter().any(|t| t.0 == id)
}

pub fn mix(a: Color32, b: Color32, t: f32) -> Color32 {
    let l = |x: u8, y: u8| (x as f32 + (y as f32 - x as f32) * t).round() as u8;
    Color32::from_rgb(l(a.r(), b.r()), l(a.g(), b.g()), l(a.b(), b.b()))
}

pub fn apply(ctx: &egui::Context, p: &Palette) {
    let mut v = if p.dark { Visuals::dark() } else { Visuals::light() };
    let r = CornerRadius::same(10);
    let hover = mix(p.card, p.text, if p.dark { 0.07 } else { 0.05 });
    let press = mix(p.card, p.text, if p.dark { 0.12 } else { 0.09 });
    v.override_text_color = Some(p.text);
    v.weak_text_color = Some(p.muted);
    v.panel_fill = p.bg;
    v.window_fill = p.card;
    v.window_stroke = Stroke::new(1.0, p.border);
    v.window_corner_radius = CornerRadius::same(16);
    v.menu_corner_radius = CornerRadius::same(12);
    v.extreme_bg_color = p.surface;
    v.text_edit_bg_color = Some(p.surface);
    v.faint_bg_color = p.surface;
    v.hyperlink_color = p.accent;
    v.selection.bg_fill = mix(p.bg, p.accent, 0.35);
    v.selection.stroke = Stroke::new(1.0, p.accent);
    let w = &mut v.widgets;
    w.noninteractive.bg_fill = p.card;
    w.noninteractive.weak_bg_fill = p.card;
    w.noninteractive.bg_stroke = Stroke::new(1.0, p.border);
    w.noninteractive.fg_stroke = Stroke::new(1.0, p.text);
    w.noninteractive.corner_radius = r;
    for (st, fill) in [(&mut w.inactive, p.card), (&mut w.hovered, hover), (&mut w.active, press), (&mut w.open, hover)] {
        st.bg_fill = fill;
        st.weak_bg_fill = fill;
        st.bg_stroke = Stroke::new(1.0, p.border);
        st.fg_stroke = Stroke::new(1.0, p.text);
        st.corner_radius = r;
        st.expansion = 0.0;
    }
    w.hovered.bg_stroke = Stroke::new(1.0, mix(p.border, p.text, 0.25));
    // checkboxes, radios and sliders paint with bg_fill (buttons use weak_bg_fill): give them a visible well
    w.inactive.bg_fill = mix(p.surface, p.text, if p.dark { 0.10 } else { 0.08 });
    w.hovered.bg_fill = mix(p.surface, p.text, if p.dark { 0.16 } else { 0.12 });
    ctx.set_visuals(v);
    ctx.global_style_mut(|s| {
        s.spacing.item_spacing = egui::vec2(8.0, 8.0);
        s.spacing.button_padding = egui::vec2(14.0, 7.0);
        s.spacing.interact_size.y = 32.0;
        s.spacing.slider_width = 260.0;
        s.spacing.scroll.bar_width = 6.0;
        s.spacing.scroll.floating = true;
        s.animation_time = 0.12;
    });
}
