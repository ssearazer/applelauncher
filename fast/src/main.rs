#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! AppleLauncher Fast: the Minecraft launcher rewritten in Rust with a native (no browser engine) interface.

mod app;
mod auth;
mod fonts;
mod game;
mod mc;
mod mods;
mod net;
mod servers;
mod store;
mod theme;
mod updater;

use eframe::egui;

fn icon() -> Option<egui::IconData> {
    let img = image::load_from_memory_with_format(include_bytes!("../../build/icon.png"), image::ImageFormat::Png).ok()?;
    let img = img.resize(128, 128, image::imageops::FilterType::Triangle).into_rgba8();
    let (w, h) = img.dimensions();
    Some(egui::IconData { rgba: img.into_raw(), width: w, height: h })
}

fn main() -> eframe::Result {
    updater::cleanup();
    let mut viewport = egui::ViewportBuilder::default()
        .with_title("AppleLauncher Fast")
        .with_app_id("applelauncher-fast")
        .with_inner_size([1120.0, 720.0])
        .with_min_inner_size([880.0, 560.0]);
    if let Some(i) = icon() {
        viewport = viewport.with_icon(i);
    }
    let options = eframe::NativeOptions { viewport, ..Default::default() };
    eframe::run_native("AppleLauncher Fast", options, Box::new(|cc| Ok(Box::new(app::App::new(cc)))))
}
