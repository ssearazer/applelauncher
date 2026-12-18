//! A Minecraft launcher made with the AppleLauncher builder, in Rust.
//! The window is the page in ui/ (shown by WebView2 through wry); this program does the work the page asks for.
#![windows_subsystem = "windows"]

mod api;
mod auth;
mod game;
mod net;

use serde_json::{json, Value};
use std::borrow::Cow;
use std::path::PathBuf;
use std::sync::Arc;
use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder};
use tao::window::WindowBuilder;
use wry::WebViewBuilder;

fn exe_dir() -> PathBuf {
    std::env::current_exe().ok().and_then(|p| p.parent().map(PathBuf::from)).unwrap_or_else(|| ".".into())
}

/// The ui folder: next to the program, or (while developing) native/ui.
fn ui_dir() -> PathBuf {
    let near = exe_dir().join("ui");
    if near.join("index.html").exists() {
        return near;
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("ui")
}

fn mime(path: &str) -> &'static str {
    match path.rsplit('.').next().unwrap_or("") {
        "html" => "text/html; charset=utf-8",
        "css" => "text/css",
        "js" => "text/javascript",
        "woff2" => "font/woff2",
        "png" => "image/png",
        "svg" => "image/svg+xml",
        "json" => "application/json",
        _ => "application/octet-stream",
    }
}

fn main() {
    let event_loop = EventLoopBuilder::<String>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    // the page hears about progress through window.__event(...)
    let events = proxy.clone();
    let app = Arc::new(api::App::new(&exe_dir(), Box::new(move |e: Value| {
        let _ = events.send_event(format!("window.__event({e})"));
    })));
    let title = app.handle("brand", json!({})).ok().and_then(|b| b["name"].as_str().map(String::from)).unwrap_or_else(|| "Launcher".into());

    let window = WindowBuilder::new()
        .with_title(&title)
        .with_inner_size(LogicalSize::new(1180.0, 760.0))
        .with_min_inner_size(LogicalSize::new(820.0, 560.0))
        .build(&event_loop)
        .expect("window");

    let ui = ui_dir();
    let replies = proxy.clone();
    let worker = app.clone();
    let webview = WebViewBuilder::new()
        // the page's files are served from ui/ under app:// (http://app.localhost on Windows)
        .with_custom_protocol("app".into(), move |_id, req| {
            let path = req.uri().path().trim_start_matches('/');
            let path = if path.is_empty() { "index.html" } else { path };
            let file = ui.join(path);
            // nothing outside ui/ is served
            let inside = file.canonicalize().ok().zip(ui.canonicalize().ok()).is_some_and(|(f, u)| f.starts_with(u));
            match std::fs::read(&file).ok().filter(|_| inside) {
                Some(body) => http::Response::builder().header("Content-Type", mime(path)).body(Cow::Owned(body)).unwrap(),
                None => http::Response::builder().status(404).body(Cow::Borrowed(&[][..])).unwrap(),
            }
        })
        // a call from the page: {id, method, args}; the answer goes back through window.__reply(id, json)
        .with_ipc_handler(move |req| {
            let msg: Value = serde_json::from_str(req.body()).unwrap_or(Value::Null);
            let id = msg["id"].as_u64().unwrap_or(0);
            let method = msg["method"].as_str().unwrap_or("").to_string();
            let args: Value = serde_json::from_str(msg["args"].as_str().unwrap_or("{}")).unwrap_or(json!({}));
            let app = worker.clone();
            let replies = replies.clone();
            std::thread::spawn(move || {
                let answer = match app.handle(&method, args) {
                    Ok(v) => json!({"ok": v}),
                    Err(e) => json!({"error": e}),
                };
                let text = serde_json::to_string(&answer.to_string()).unwrap();
                let _ = replies.send_event(format!("window.__reply({id}, {text})"));
            });
        })
        .with_url("http://app.localhost/index.html")
        .build(&window)
        .expect("webview");

    event_loop.run(move |event, _, flow| {
        *flow = ControlFlow::Wait;
        match event {
            Event::UserEvent(js) => {
                let _ = webview.evaluate_script(&js);
            }
            Event::WindowEvent { event: WindowEvent::CloseRequested, .. } => *flow = ControlFlow::Exit,
            _ => {}
        }
    });
}
