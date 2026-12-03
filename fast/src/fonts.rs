//! Uses the system UI font (Segoe UI on Windows, Noto/DejaVu on Linux) instead of bundling one: a smaller exe, native look.

use std::sync::Arc;

use eframe::egui::{self, FontData, FontDefinitions, FontFamily};

const REGULAR: &[&str] = &[
    "C:\\Windows\\Fonts\\segoeui.ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
    "/usr/share/fonts/noto/NotoSans-Regular.ttf",
    "/usr/share/fonts/google-noto/NotoSans-Regular.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/TTF/DejaVuSans.ttf",
];
const BOLD: &[&str] = &[
    "C:\\Windows\\Fonts\\seguisb.ttf",
    "C:\\Windows\\Fonts\\segoeuib.ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-SemiBold.ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
    "/usr/share/fonts/noto/NotoSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
];
const SYMBOLS: &[&str] = &["C:\\Windows\\Fonts\\seguisym.ttf"];

fn first(list: &[&str]) -> Option<Vec<u8>> {
    list.iter().find_map(|p| std::fs::read(p).ok())
}

pub fn install(ctx: &egui::Context) {
    let mut f = FontDefinitions::default();
    let mut prop = vec![];
    if let Some(b) = first(REGULAR) {
        f.font_data.insert("ui".into(), Arc::new(FontData::from_owned(b)));
        prop.push("ui".to_string());
    }
    if let Some(b) = first(SYMBOLS) {
        f.font_data.insert("sym".into(), Arc::new(FontData::from_owned(b)));
    }
    let defaults = f.families.get(&FontFamily::Proportional).cloned().unwrap_or_default();
    let mut regular = prop.clone();
    regular.extend(defaults.iter().cloned());
    if f.font_data.contains_key("sym") {
        regular.push("sym".into());
    }
    let mut bold = vec![];
    if let Some(b) = first(BOLD) {
        f.font_data.insert("ui-bold".into(), Arc::new(FontData::from_owned(b)));
        bold.push("ui-bold".to_string());
    }
    bold.extend(regular.iter().cloned());
    f.families.insert(FontFamily::Proportional, regular);
    f.families.insert(FontFamily::Name("bold".into()), bold);
    ctx.set_fonts(f);
}
