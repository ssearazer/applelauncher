//! The window: sidebar + pages. Everything slow runs in a thread; the UI only redraws on input or while work is in progress.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Receiver, channel};
use std::sync::Arc;
use std::time::{Duration, Instant};

use eframe::egui::{self, Align, Color32, CornerRadius, FontId, Layout, Margin, RichText, ScrollArea, Stroke, Vec2};

use crate::game::{Game, Phase, ServerJoin};
use crate::net::Res;
use crate::store::{self, Instance, Server, Settings};
use crate::theme::{self, Palette};
use crate::{auth, mc, mods, servers, updater};

/* ---------- background work ---------- */

struct Pending<T>(Option<Receiver<Res<T>>>);

impl<T> Default for Pending<T> {
    fn default() -> Self {
        Pending(None)
    }
}

impl<T: Send + 'static> Pending<T> {
    fn start(&mut self, ctx: &egui::Context, f: impl FnOnce() -> Res<T> + Send + 'static) {
        let (tx, rx) = channel();
        let c = ctx.clone();
        std::thread::spawn(move || {
            let _ = tx.send(f());
            c.request_repaint();
        });
        self.0 = Some(rx);
    }
    fn poll(&mut self) -> Option<Res<T>> {
        let r = self.0.as_ref()?.try_recv().ok()?;
        self.0 = None;
        Some(r)
    }
    fn busy(&self) -> bool {
        self.0.is_some()
    }
}

#[derive(PartialEq, Clone, Copy)]
enum Page {
    Home,
    Profiles,
    Mods,
    Servers,
    Settings,
}

#[derive(Default)]
struct NewProfile {
    open: bool,
    name: String,
    mc: String,
    loader: String,
    loader_version: String,
    snapshots: bool,
    loader_versions: Vec<String>,
    loader_for: String,
}

#[derive(Default)]
struct ModsPage {
    tab_catalog: bool,
    query: String,
    hits: Vec<mods::Hit>,
    installed: Vec<mods::ModFile>,
    for_profile: String,
    installing: Option<String>,
}

pub struct App {
    s: Settings,
    pal: Palette,
    applied: String,
    page: Page,
    instances: Vec<Instance>,
    accounts: Vec<auth::Account>,
    servers: Vec<Server>,
    statuses: std::collections::HashMap<String, servers::Status>,
    game: Arc<Game>,
    versions: Vec<mc::McVersion>,
    p_versions: Pending<Vec<mc::McVersion>>,
    p_loader: Pending<Vec<String>>,
    p_login: Pending<auth::Account>,
    login_cancel: Arc<AtomicBool>,
    p_search: Pending<Vec<mods::Hit>>,
    p_installed: Pending<Vec<mods::ModFile>>,
    p_install: Pending<Vec<String>>,
    p_ping: Pending<Vec<(String, servers::Status)>>,
    p_update: Pending<Option<updater::Update>>,
    p_apply: Pending<()>,
    update: Option<updater::Update>,
    upd_prog: Arc<crate::net::Progress>,
    np: NewProfile,
    mp: ModsPage,
    nick: String,
    srv_name: String,
    srv_addr: String,
    join: Option<(String, String)>,
    confirm_delete: Option<String>,
    rename: Option<(String, String, String)>,
    show_log: bool,
    toast: Option<(String, bool, Instant)>,
    last_poll: Instant,
}

impl App {
    pub fn new(cc: &eframe::CreationContext) -> Self {
        crate::fonts::install(&cc.egui_ctx);
        let s = Settings::load();
        let mut app = App {
            pal: theme::palette("dark", true),
            applied: String::new(),
            page: Page::Home,
            instances: store::load_instances(),
            accounts: auth::load(),
            servers: store::load_servers(),
            statuses: Default::default(),
            game: Arc::new(Game::default()),
            versions: vec![],
            p_versions: Default::default(),
            p_loader: Default::default(),
            p_login: Default::default(),
            login_cancel: Arc::new(AtomicBool::new(false)),
            p_search: Default::default(),
            p_installed: Default::default(),
            p_install: Default::default(),
            p_ping: Default::default(),
            p_update: Default::default(),
            p_apply: Default::default(),
            update: None,
            upd_prog: Default::default(),
            np: NewProfile { loader: "vanilla".into(), ..Default::default() },
            mp: Default::default(),
            nick: String::new(),
            srv_name: String::new(),
            srv_addr: String::new(),
            join: None,
            confirm_delete: None,
            rename: None,
            show_log: false,
            toast: None,
            last_poll: Instant::now(),
            s,
        };
        if app.s.fast_account.is_none() {
            app.s.fast_account = app.accounts.first().map(|a| a.id.clone());
        }
        if !app.instances.iter().any(|i| Some(&i.id) == app.s.selected_instance.as_ref()) {
            app.s.selected_instance = app.instances.first().map(|i| i.id.clone());
        }
        // debug builds can open on a given page (screenshots while developing)
        #[cfg(debug_assertions)]
        if let Ok(p) = std::env::var("AL_PAGE") {
            app.page = match p.as_str() {
                "profiles" => Page::Profiles,
                "mods" => Page::Mods,
                "servers" => Page::Servers,
                "settings" => Page::Settings,
                _ => Page::Home,
            };
        }
        if app.s.check_updates {
            app.p_update.start(&cc.egui_ctx, updater::check);
        }
        app
    }

    fn toast(&mut self, text: impl Into<String>, error: bool) {
        self.toast = Some((text.into(), error, Instant::now()));
    }

    fn selected(&self) -> Option<&Instance> {
        self.instances.iter().find(|i| Some(&i.id) == self.s.selected_instance.as_ref())
    }

    fn save_settings(&mut self) {
        self.s.save();
    }

    fn reload_instances(&mut self) {
        self.instances = store::load_instances();
    }

    /* ---------- polling ---------- */

    fn poll(&mut self, ctx: &egui::Context) {
        let (_pal, en) = (self.pal, self.s.en());
        if let Some(r) = self.p_versions.poll() {
            match r {
                Ok(v) => {
                    if self.np.mc.is_empty() {
                        self.np.mc = v.iter().find(|x| x.kind == "release").map(|x| x.id.clone()).unwrap_or_default();
                    }
                    self.versions = v;
                }
                Err(e) => self.toast(e, true),
            }
        }
        if let Some(r) = self.p_loader.poll() {
            match r {
                Ok(v) => {
                    self.np.loader_version = v.first().cloned().unwrap_or_default();
                    self.np.loader_versions = v;
                }
                Err(e) => self.toast(e, true),
            }
        }
        if let Some(r) = self.p_login.poll() {
            match r {
                Ok(a) => {
                    self.s.fast_account = Some(a.id.clone());
                    self.save_settings();
                    let msg = format!("{} {}", tr(en, "Вы вошли как", "Signed in as"), a.name);
                    self.toast(msg, false);
                }
                Err(e) => {
                    if !self.login_cancel.load(Ordering::Relaxed) {
                        self.toast(e, true)
                    }
                }
            }
            self.accounts = auth::load();
        }
        if let Some(r) = self.p_search.poll() {
            match r {
                Ok(v) => self.mp.hits = v,
                Err(e) => self.toast(e, true),
            }
        }
        if let Some(r) = self.p_installed.poll() {
            if let Ok(v) = r {
                self.mp.installed = v;
            }
        }
        if let Some(r) = self.p_install.poll() {
            self.mp.installing = None;
            match r {
                Ok(t) => {
                    let msg = format!("{}: {}", tr(en, "Установлено модов", "Mods installed"), t.len());
                    self.toast(msg, false);
                    self.refresh_installed(ctx);
                }
                Err(e) => self.toast(e, true),
            }
        }
        if let Some(Ok(v)) = self.p_ping.poll() {
            self.statuses = v.into_iter().collect();
        }
        if let Some(r) = self.p_update.poll() {
            if let Ok(u) = r {
                self.update = u;
            }
        }
        if let Some(r) = self.p_apply.poll() {
            match r {
                Ok(()) => ctx.send_viewport_cmd(egui::ViewportCommand::Close),
                Err(e) => self.toast(e, true),
            }
        }
        // profiles change on disk while the game runs (playtime, installed version id)
        if self.last_poll.elapsed() > Duration::from_secs(2) && self.game.busy() {
            self.last_poll = Instant::now();
            self.reload_instances();
        }
    }

    fn refresh_installed(&mut self, ctx: &egui::Context) {
        let Some(i) = self.selected().cloned() else { return };
        let dir = store::instance_dir(&self.s, &i.id);
        self.mp.for_profile = i.id.clone();
        self.p_installed.start(ctx, move || Ok(mods::identify(&dir)));
    }

    fn ping_all(&mut self, ctx: &egui::Context) {
        let list: Vec<(String, String)> = self.servers.iter().map(|s| (s.id.clone(), s.address.clone())).collect();
        self.p_ping.start(ctx, move || {
            let handles: Vec<_> = list.into_iter().map(|(id, a)| std::thread::spawn(move || (id, servers::ping(&a)))).collect();
            Ok(handles.into_iter().filter_map(|h| h.join().ok()).collect())
        });
    }

    fn play(&mut self, ctx: &egui::Context, server: Option<ServerJoin>, instance: Option<String>) {
        let (_pal, en) = (self.pal, self.s.en());
        let id = instance.or_else(|| self.s.selected_instance.clone());
        let Some(inst) = self.instances.iter().find(|i| Some(&i.id) == id.as_ref()).cloned() else {
            let m = tr(en, "Сначала создайте сборку", "Create a profile first").to_string();
            self.toast(m, true);
            return;
        };
        if !self.accounts.iter().any(|a| Some(&a.id) == self.s.fast_account.as_ref()) {
            let m = tr(en, "Добавьте аккаунт в настройках", "Add an account in Settings").to_string();
            self.toast(m, true);
            self.page = Page::Settings;
            return;
        }
        self.game.start(ctx, self.s.clone(), inst, server, false);
    }

    /* ---------- layout ---------- */

    fn sidebar(&mut self, ui: &mut egui::Ui) {
        let (pal, en) = (self.pal, self.s.en());
        ui.add_space(18.0);
        ui.horizontal(|ui| {
            ui.add_space(6.0);
            ui.label(RichText::new("AppleLauncher").font(FontId::new(19.0, egui::FontFamily::Name("bold".into()))));
            ui.label(RichText::new("Fast").color(pal.accent).font(FontId::new(13.0, egui::FontFamily::Name("bold".into()))));
        });
        ui.add_space(22.0);
        let items = [
            (Page::Home, tr(en, "Главная", "Home")),
            (Page::Profiles, tr(en, "Сборки", "Profiles")),
            (Page::Mods, tr(en, "Моды", "Mods")),
            (Page::Servers, tr(en, "Серверы", "Servers")),
            (Page::Settings, tr(en, "Настройки", "Settings")),
        ];
        for (p, label) in items {
            let on = self.page == p;
            let fill = if on { theme::mix(pal.surface, pal.text, if pal.dark { 0.08 } else { 0.06 }) } else { Color32::TRANSPARENT };
            let r = ui.add(
                egui::Button::new(RichText::new(label).size(15.0).color(if on { pal.text } else { pal.muted }))
                    .fill(fill)
                    .stroke(Stroke::NONE)
                    .corner_radius(CornerRadius::same(10))
                    .min_size(Vec2::new(ui.available_width(), 38.0)),
            );
            if r.clicked() && !on {
                self.page = p;
                let ctx = ui.ctx().clone();
                match p {
                    Page::Mods => self.refresh_installed(&ctx),
                    Page::Servers => self.ping_all(&ctx),
                    _ => {}
                }
            }
        }
        ui.with_layout(Layout::bottom_up(Align::Min), |ui| {
            ui.add_space(14.0);
            muted(&pal, ui, format!("v{}", updater::VERSION));
            let name = self.accounts.iter().find(|a| Some(&a.id) == self.s.fast_account.as_ref()).map(|a| a.name.clone());
            let label = name.unwrap_or_else(|| tr(en, "Нет аккаунта", "No account").into());
            if ui.add(egui::Button::new(RichText::new(format!("●  {label}")).size(14.0)).min_size(Vec2::new(ui.available_width(), 36.0))).clicked() {
                self.page = Page::Settings;
            }
        });
    }

    fn page_home(&mut self, ui: &mut egui::Ui) {
        let (pal, en) = (self.pal, self.s.en());
        let ctx = ui.ctx().clone();
        if let Some(u) = self.update.clone() {
            card(&pal, ui, |ui| {
                ui.horizontal(|ui| {
                    ui.label(RichText::new(format!("{} {}", tr(en, "Доступна версия", "Version available"), u.version)).strong());
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if self.p_apply.busy() {
                            let p = &self.upd_prog;
                            let done = p.done_bytes.load(Ordering::Relaxed);
                            ui.label(format!("{:.1} MB", done as f64 / 1_048_576.0));
                            ui.spinner();
                        } else if primary(&pal, ui, tr(en, "Обновить", "Update"), Vec2::new(110.0, 32.0)).clicked() {
                            let prog = self.upd_prog.clone();
                            self.p_apply.start(&ctx, move || updater::install(&u, &prog));
                        }
                    });
                });
            });
            ui.add_space(10.0);
        }

        let sel = self.selected().cloned();
        egui::Frame::new()
            .fill(pal.card)
            .stroke(Stroke::new(1.0, pal.border))
            .corner_radius(CornerRadius::same(20))
            .inner_margin(Margin::same(28))
            .show(ui, |ui| {
                ui.set_width(ui.available_width());
                match &sel {
                    Some(i) => {
                        muted(&pal, ui, tr(en, "Выбранная сборка", "Selected profile"));
                        ui.label(RichText::new(&i.name).font(bold(36.0)));
                        muted(&pal, ui, profile_line(en, i));
                    }
                    None => {
                        ui.label(RichText::new(tr(en, "Добро пожаловать", "Welcome")).font(bold(36.0)));
                        muted(&pal, ui, tr(en, "Создайте первую сборку, чтобы начать играть.", "Create your first profile to start playing."));
                    }
                }
                ui.add_space(18.0);
                let phase = self.game.phase();
                let mine = self.game.instance.lock().unwrap().clone() == sel.as_ref().map(|i| i.id.clone());
                match phase {
                    Phase::Preparing => {
                        let p = &self.game.prog;
                        let (db, tb) = (p.done_bytes.load(Ordering::Relaxed), p.total_bytes.load(Ordering::Relaxed));
                        let (df, tf) = (p.done_files.load(Ordering::Relaxed), p.total_files.load(Ordering::Relaxed));
                        let status = self.game.status.lock().unwrap().clone();
                        ui.label(RichText::new(status).strong());
                        let frac = if tb > 0 { db as f32 / tb as f32 } else if tf > 0 { df as f32 / tf as f32 } else { 0.0 };
                        let text = if tf > 0 { format!("{df} / {tf} · {:.1} / {:.1} MB", db as f64 / 1_048_576.0, tb as f64 / 1_048_576.0) } else { String::new() };
                        ui.add(egui::ProgressBar::new(frac.min(1.0)).fill(pal.accent).desired_height(8.0).corner_radius(CornerRadius::same(4)).animate(tf == 0));
                        ui.horizontal(|ui| {
                            muted(&pal, ui, text);
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                if ui.button(tr(en, "Отмена", "Cancel")).clicked() {
                                    self.game.cancel();
                                }
                            });
                        });
                        ctx.request_repaint_after(Duration::from_millis(120));
                    }
                    Phase::Running => {
                        ui.horizontal(|ui| {
                            ui.label(RichText::new(tr(en, "● Игра запущена", "● Game is running")).color(pal.accent).strong());
                            if ui.button(tr(en, "Закрыть игру", "Close game")).clicked() {
                                self.game.stop();
                            }
                        });
                    }
                    _ => {
                        if let Phase::Error(e) = &phase {
                            if mine {
                                egui::Frame::new().fill(theme::mix(pal.card, Color32::from_rgb(220, 60, 60), 0.18)).corner_radius(CornerRadius::same(10)).inner_margin(Margin::same(10)).show(ui, |ui| {
                                    ui.set_width(ui.available_width());
                                    ui.label(e.as_str());
                                });
                                ui.add_space(8.0);
                            }
                        }
                        ui.horizontal(|ui| {
                            if sel.is_some() {
                                if primary(&pal, ui, tr(en, "Играть", "Play"), Vec2::new(200.0, 48.0)).clicked() {
                                    self.play(&ctx, None, None);
                                }
                            } else if primary(&pal, ui, tr(en, "Создать сборку", "Create profile"), Vec2::new(200.0, 48.0)).clicked() {
                                self.open_new_profile(&ctx);
                            }
                        });
                    }
                }
            });

        ui.add_space(18.0);
        if self.instances.len() > 1 {
            ui.label(RichText::new(tr(en, "Сборки", "Profiles")).font(bold(17.0)));
            ui.add_space(4.0);
            let mut pick = None;
            ui.horizontal_wrapped(|ui| {
                for i in &self.instances {
                    let on = Some(&i.id) == self.s.selected_instance.as_ref();
                    let r = ui.add(
                        egui::Button::new(RichText::new(format!("{}\n{} {}", i.name, mc::loader_title(&i.loader), i.minecraft)).size(14.0))
                            .fill(if on { theme::mix(pal.card, pal.accent, 0.16) } else { pal.card })
                            .stroke(Stroke::new(1.0, if on { pal.accent } else { pal.border }))
                            .corner_radius(CornerRadius::same(12))
                            .min_size(Vec2::new(190.0, 56.0)),
                    );
                    if r.clicked() {
                        pick = Some(i.id.clone());
                    }
                }
            });
            if let Some(id) = pick {
                self.s.selected_instance = Some(id);
                self.save_settings();
            }
            ui.add_space(12.0);
        }

        let n = self.game.log.lock().unwrap().len();
        if n > 0 {
            ui.horizontal(|ui| {
                let t = if self.show_log { tr(en, "Скрыть журнал", "Hide log") } else { tr(en, "Показать журнал игры", "Show game log") };
                if ui.button(t).clicked() {
                    self.show_log = !self.show_log;
                }
                if ui.button(tr(en, "Папка логов", "Logs folder")).clicked() {
                    store::open(&store::data_dir().join("logs").to_string_lossy());
                }
            });
            if self.show_log {
                egui::Frame::new().fill(pal.surface).corner_radius(CornerRadius::same(10)).inner_margin(Margin::same(10)).show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    let log = self.game.log.lock().unwrap();
                    let rows = log.len();
                    ScrollArea::vertical().max_height(260.0).stick_to_bottom(true).auto_shrink([false, true]).show_rows(ui, 16.0, rows, |ui, range| {
                        for line in log.range(range) {
                            ui.label(RichText::new(line).monospace().size(12.0).color(pal.muted));
                        }
                    });
                });
            }
        }
    }

    fn open_new_profile(&mut self, ctx: &egui::Context) {
        self.np = NewProfile { open: true, loader: "vanilla".into(), mc: String::new(), ..Default::default() };
        if self.versions.is_empty() {
            self.p_versions.start(ctx, mc::version_list);
        } else {
            self.np.mc = self.versions.iter().find(|x| x.kind == "release").map(|x| x.id.clone()).unwrap_or_default();
        }
        self.page = Page::Profiles;
    }

    fn new_profile_form(&mut self, ui: &mut egui::Ui) {
        let (pal, en) = (self.pal, self.s.en());
        let ctx = ui.ctx().clone();
        card(&pal, ui, |ui| {
            ui.label(RichText::new(tr(en, "Новая сборка", "New profile")).font(bold(18.0)));
            ui.add_space(6.0);
            egui::Grid::new("np").num_columns(2).spacing([16.0, 10.0]).show(ui, |ui| {
                ui.label(tr(en, "Название", "Name"));
                ui.add(egui::TextEdit::singleline(&mut self.np.name).hint_text(tr(en, "Моя сборка", "My profile")).desired_width(320.0));
                ui.end_row();
                ui.label("Minecraft");
                ui.horizontal(|ui| {
                    if self.p_versions.busy() {
                        ui.spinner();
                    }
                    let snaps = self.np.snapshots;
                    egui::ComboBox::from_id_salt("mcv").width(160.0).selected_text(self.np.mc.clone()).height(360.0).show_ui(ui, |ui| {
                        for v in self.versions.iter().filter(|v| v.kind == "release" || (snaps && v.kind == "snapshot")) {
                            ui.selectable_value(&mut self.np.mc, v.id.clone(), &v.id);
                        }
                    });
                    ui.checkbox(&mut self.np.snapshots, tr(en, "Снапшоты", "Snapshots"));
                });
                ui.end_row();
                ui.label(tr(en, "Загрузчик", "Loader"));
                ui.horizontal(|ui| {
                    for l in store::LOADERS {
                        ui.selectable_value(&mut self.np.loader, l.to_string(), mc::loader_title(l));
                    }
                });
                ui.end_row();
                if self.np.loader != "vanilla" {
                    ui.label(tr(en, "Версия загрузчика", "Loader version"));
                    ui.horizontal(|ui| {
                        if self.p_loader.busy() {
                            ui.spinner();
                        } else if self.np.loader_versions.is_empty() {
                            muted(&pal, ui, tr(en, "Нет версий для этой игры", "No versions for this game version"));
                        } else {
                            egui::ComboBox::from_id_salt("lv").width(200.0).selected_text(self.np.loader_version.clone()).height(360.0).show_ui(ui, |ui| {
                                for v in &self.np.loader_versions {
                                    ui.selectable_value(&mut self.np.loader_version, v.clone(), v);
                                }
                            });
                        }
                    });
                    ui.end_row();
                }
            });
            // fetch loader versions when the pair changes
            let key = format!("{}|{}", self.np.loader, self.np.mc);
            if self.np.loader != "vanilla" && !self.np.mc.is_empty() && self.np.loader_for != key && !self.p_loader.busy() {
                self.np.loader_for = key;
                self.np.loader_versions.clear();
                self.np.loader_version.clear();
                let (l, m) = (self.np.loader.clone(), self.np.mc.clone());
                self.p_loader.start(&ctx, move || mc::loader_versions(&l, &m));
            }
            ui.add_space(8.0);
            ui.horizontal(|ui| {
                let ready = !self.np.mc.is_empty() && (self.np.loader == "vanilla" || !self.np.loader_version.is_empty());
                ui.add_enabled_ui(ready, |ui| {
                    if primary(&pal, ui, tr(en, "Создать", "Create"), Vec2::new(120.0, 36.0)).clicked() {
                        let name = if self.np.name.trim().is_empty() { format!("{} {}", mc::loader_title(&self.np.loader), self.np.mc) } else { self.np.name.trim().chars().take(40).collect() };
                        let inst = Instance {
                            id: store::uuid4(),
                            name,
                            minecraft: self.np.mc.clone(),
                            loader: self.np.loader.clone(),
                            loader_version: (self.np.loader != "vanilla").then(|| self.np.loader_version.clone()),
                            created: store::now_ms(),
                            ..Default::default()
                        };
                        let mut list = store::load_instances();
                        self.s.selected_instance = Some(inst.id.clone());
                        list.push(inst);
                        store::save_instances(&list);
                        self.save_settings();
                        self.reload_instances();
                        self.np.open = false;
                        self.page = Page::Home;
                    }
                });
                if ui.button(tr(en, "Отмена", "Cancel")).clicked() {
                    self.np.open = false;
                }
            });
        });
    }

    fn page_profiles(&mut self, ui: &mut egui::Ui) {
        let (pal, en) = (self.pal, self.s.en());
        let ctx = ui.ctx().clone();
        ui.horizontal(|ui| {
            heading(&pal, ui, tr(en, "Сборки", "Profiles"));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if !self.np.open && primary(&pal, ui, tr(en, "+ Новая сборка", "+ New profile"), Vec2::new(150.0, 36.0)).clicked() {
                    self.open_new_profile(&ctx);
                }
            });
        });
        ui.add_space(8.0);
        if self.np.open {
            self.new_profile_form(ui);
            ui.add_space(10.0);
        }
        if self.instances.is_empty() && !self.np.open {
            muted(&pal, ui, tr(en, "Сборок пока нет.", "No profiles yet."));
        }
        enum Act {
            Select(String),
            Play(String),
            Verify(String),
            Folder(String),
            Delete(String),
            Rename(String, String, String),
        }
        let mut act = None;
        let busy = self.game.busy();
        for i in &self.instances {
            let on = Some(&i.id) == self.s.selected_instance.as_ref();
            egui::Frame::new()
                .fill(pal.card)
                .stroke(Stroke::new(1.0, if on { pal.accent } else { pal.border }))
                .corner_radius(CornerRadius::same(14))
                .inner_margin(Margin::symmetric(16, 12))
                .show(ui, |ui| {
                    ui.set_width(ui.available_width());
                    ui.horizontal(|ui| {
                        ui.vertical(|ui| {
                            ui.label(RichText::new(&i.name).size(16.0).strong());
                            muted(&pal, ui, profile_line(en, i));
                        });
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            ui.menu_button("···", |ui| {
                                if ui.button(tr(en, "Переименовать и память", "Rename and memory")).clicked() {
                                    act = Some(Act::Rename(i.id.clone(), i.name.clone(), i.memory.map(|m| m.to_string()).unwrap_or_default()));
                                }
                                if ui.add_enabled(!busy, egui::Button::new(tr(en, "Проверить файлы", "Verify files"))).clicked() {
                                    act = Some(Act::Verify(i.id.clone()));
                                }
                                if ui.button(tr(en, "Открыть папку", "Open folder")).clicked() {
                                    act = Some(Act::Folder(i.id.clone()));
                                }
                                if ui.button(RichText::new(tr(en, "Удалить", "Delete")).color(Color32::from_rgb(230, 80, 80))).clicked() {
                                    act = Some(Act::Delete(i.id.clone()));
                                }
                            });
                            if ui.add_enabled(!busy, egui::Button::new(tr(en, "Играть", "Play"))).clicked() {
                                act = Some(Act::Play(i.id.clone()));
                            }
                            if !on && ui.button(tr(en, "Выбрать", "Select")).clicked() {
                                act = Some(Act::Select(i.id.clone()));
                            }
                        });
                    });
                });
            ui.add_space(6.0);
        }
        match act {
            Some(Act::Select(id)) => {
                self.s.selected_instance = Some(id);
                self.save_settings();
            }
            Some(Act::Play(id)) => {
                self.s.selected_instance = Some(id.clone());
                self.save_settings();
                self.page = Page::Home;
                self.play(&ctx, None, Some(id));
            }
            Some(Act::Verify(id)) => {
                if let Some(inst) = self.instances.iter().find(|i| i.id == id).cloned() {
                    self.s.selected_instance = Some(id);
                    self.page = Page::Home;
                    self.game.start(&ctx, self.s.clone(), inst, None, true);
                }
            }
            Some(Act::Folder(id)) => store::open(&store::instance_dir(&self.s, &id).to_string_lossy()),
            Some(Act::Delete(id)) => self.confirm_delete = Some(id),
            Some(Act::Rename(id, n, m)) => self.rename = Some((id, n, m)),
            None => {}
        }
    }

    fn page_mods(&mut self, ui: &mut egui::Ui) {
        let (pal, en) = (self.pal, self.s.en());
        let ctx = ui.ctx().clone();
        heading(&pal, ui, tr(en, "Моды", "Mods"));
        let Some(inst) = self.selected().cloned() else {
            muted(&pal, ui, tr(en, "Сначала создайте сборку.", "Create a profile first."));
            return;
        };
        if self.mp.for_profile != inst.id && !self.p_installed.busy() {
            self.mp.hits.clear();
            self.refresh_installed(&ctx);
        }
        muted(&pal, ui, format!("{} · {}", inst.name, profile_line(en, &inst)));
        if inst.loader == "vanilla" {
            ui.add_space(8.0);
            muted(&pal, ui, tr(en, "Моды работают в сборках с Fabric, Quilt, Forge или NeoForge.", "Mods need a Fabric, Quilt, Forge or NeoForge profile."));
            return;
        }
        ui.add_space(6.0);
        ui.horizontal(|ui| {
            if ui.selectable_label(!self.mp.tab_catalog, tr(en, "Установленные", "Installed")).clicked() {
                self.mp.tab_catalog = false;
            }
            if ui.selectable_label(self.mp.tab_catalog, tr(en, "Каталог Modrinth", "Modrinth catalog")).clicked() {
                self.mp.tab_catalog = true;
                if self.mp.hits.is_empty() && !self.p_search.busy() {
                    let i = inst.clone();
                    self.p_search.start(&ctx, move || mods::search(&i, ""));
                }
            }
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if ui.button(tr(en, "Папка модов", "Mods folder")).clicked() {
                    let d = mods::mods_dir(&store::instance_dir(&self.s, &inst.id));
                    let _ = std::fs::create_dir_all(&d);
                    store::open(&d.to_string_lossy());
                }
            });
        });
        ui.add_space(6.0);
        let dir = store::instance_dir(&self.s, &inst.id);
        if self.mp.tab_catalog {
            ui.horizontal(|ui| {
                let r = ui.add(egui::TextEdit::singleline(&mut self.mp.query).hint_text(tr(en, "Поиск модов", "Search mods")).desired_width(360.0));
                if (r.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter))) || ui.button(tr(en, "Найти", "Search")).clicked() {
                    let (i, q) = (inst.clone(), self.mp.query.clone());
                    self.p_search.start(&ctx, move || mods::search(&i, &q));
                }
                if self.p_search.busy() {
                    ui.spinner();
                }
            });
            ui.add_space(6.0);
            let installed: std::collections::HashSet<String> = self.mp.installed.iter().filter_map(|m| m.project.clone()).collect();
            let mut install = None;
            ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
                for h in &self.mp.hits {
                    egui::Frame::new().fill(pal.card).stroke(Stroke::new(1.0, pal.border)).corner_radius(CornerRadius::same(12)).inner_margin(Margin::symmetric(14, 10)).show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        ui.horizontal(|ui| {
                            ui.vertical(|ui| {
                                ui.set_max_width(ui.available_width() - 130.0);
                                ui.label(RichText::new(&h.title).strong());
                                muted(&pal, ui, &h.description);
                                muted(&pal, ui, format!("{} · {} ↓", h.author, compact(h.downloads)));
                            });
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                if installed.contains(&h.id) {
                                    muted(&pal, ui, tr(en, "Установлен", "Installed"));
                                } else if self.mp.installing.as_ref() == Some(&h.id) {
                                    ui.spinner();
                                } else if ui.add_enabled(!self.p_install.busy(), egui::Button::new(tr(en, "Установить", "Install"))).clicked() {
                                    install = Some(h.id.clone());
                                }
                            });
                        });
                    });
                    ui.add_space(4.0);
                }
            });
            if let Some(id) = install {
                self.mp.installing = Some(id.clone());
                let (i, d) = (inst.clone(), dir.clone());
                self.p_install.start(&ctx, move || mods::install(&i, &d, &id));
            }
        } else {
            if self.p_installed.busy() {
                ui.spinner();
            }
            if self.mp.installed.is_empty() && !self.p_installed.busy() {
                muted(&pal, ui, tr(en, "В этой сборке пока нет модов.", "No mods in this profile yet."));
            }
            let mut toggle = None;
            let mut remove = None;
            ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
                for m in &self.mp.installed {
                    egui::Frame::new().fill(pal.card).stroke(Stroke::new(1.0, pal.border)).corner_radius(CornerRadius::same(12)).inner_margin(Margin::symmetric(14, 8)).show(ui, |ui| {
                        ui.set_width(ui.available_width());
                        ui.horizontal(|ui| {
                            let mut on = m.enabled;
                            if ui.checkbox(&mut on, "").changed() {
                                toggle = Some(m.file.clone());
                            }
                            ui.vertical(|ui| {
                                let t = m.title.clone().unwrap_or_else(|| m.file.trim_end_matches(".disabled").trim_end_matches(".jar").to_string());
                                ui.label(RichText::new(t).strong().color(if m.enabled { pal.text } else { pal.muted }));
                                muted(&pal, ui, format!("{} · {:.1} MB", m.version.clone().unwrap_or_else(|| m.file.clone()), m.size as f64 / 1_048_576.0));
                            });
                            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                if ui.button(tr(en, "Удалить", "Remove")).clicked() {
                                    remove = Some(m.file.clone());
                                }
                            });
                        });
                    });
                    ui.add_space(4.0);
                }
            });
            let r = if let Some(f) = toggle { Some(mods::toggle(&dir, &f)) } else { remove.map(|f| mods::remove(&dir, &f)) };
            if let Some(r) = r {
                if let Err(e) = r {
                    self.toast(e, true);
                }
                self.refresh_installed(&ctx);
            }
        }
    }

    fn page_servers(&mut self, ui: &mut egui::Ui) {
        let (pal, en) = (self.pal, self.s.en());
        let ctx = ui.ctx().clone();
        ui.horizontal(|ui| {
            heading(&pal, ui, tr(en, "Серверы", "Servers"));
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if self.p_ping.busy() {
                    ui.spinner();
                } else if ui.button(tr(en, "Обновить", "Refresh")).clicked() {
                    self.ping_all(&ctx);
                }
            });
        });
        ui.add_space(6.0);
        card(&pal, ui, |ui| {
            ui.horizontal(|ui| {
                ui.add(egui::TextEdit::singleline(&mut self.srv_name).hint_text(tr(en, "Название", "Name")).desired_width(180.0));
                ui.add(egui::TextEdit::singleline(&mut self.srv_addr).hint_text("play.example.net").desired_width(240.0));
                if ui.button(tr(en, "Добавить", "Add")).clicked() {
                    let name = self.srv_name.trim().to_string();
                    let addr = self.srv_addr.trim().to_string();
                    if name.is_empty() || servers::parse(&addr).is_none() {
                        let m = tr(en, "Введите название и адрес, например play.example.net или 192.168.1.5:25566", "Enter a name and an address like play.example.net or 192.168.1.5:25566").to_string();
                        self.toast(m, true);
                    } else {
                        let mut list = store::load_servers();
                        list.push(Server { id: store::uuid4(), name: name.chars().take(40).collect(), address: addr, created: store::now_ms(), ..Default::default() });
                        store::save_servers(&list);
                        self.servers = list;
                        self.srv_name.clear();
                        self.srv_addr.clear();
                        self.ping_all(&ctx);
                    }
                }
            });
        });
        ui.add_space(8.0);
        let mut remove = None;
        let mut join = None;
        let busy = self.game.busy();
        for sv in &self.servers {
            egui::Frame::new().fill(pal.card).stroke(Stroke::new(1.0, pal.border)).corner_radius(CornerRadius::same(14)).inner_margin(Margin::symmetric(16, 12)).show(ui, |ui| {
                ui.set_width(ui.available_width());
                ui.horizontal(|ui| {
                    ui.vertical(|ui| {
                        ui.label(RichText::new(&sv.name).size(16.0).strong());
                        match self.statuses.get(&sv.id) {
                            Some(st) if st.online => {
                                ui.label(RichText::new(format!("● {}/{} · {} ms · {}", st.players.0, st.players.1, st.ping, st.version)).color(Color32::from_rgb(70, 190, 110)));
                                if !st.motd.is_empty() {
                                    muted(&pal, ui, &st.motd);
                                }
                            }
                            Some(st) => {
                                ui.label(RichText::new(format!("○ {}", st.error)).color(pal.muted));
                            }
                            None => muted(&pal, ui, &sv.address),
                        }
                    });
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if ui.button("✕").clicked() {
                            remove = Some(sv.id.clone());
                        }
                        if ui.add_enabled(!busy, egui::Button::new(tr(en, "Играть", "Join"))).clicked() {
                            join = Some(sv.id.clone());
                        }
                    });
                });
            });
            ui.add_space(6.0);
        }
        if let Some(id) = remove {
            self.servers.retain(|s| s.id != id);
            store::save_servers(&self.servers);
        }
        if let Some(id) = join {
            let last = self.servers.iter().find(|s| s.id == id).and_then(|s| s.last_instance.clone()).filter(|i| self.instances.iter().any(|x| &x.id == i));
            let pick = last.or_else(|| self.s.selected_instance.clone()).unwrap_or_default();
            self.join = Some((id, pick));
        }
    }

    fn page_settings(&mut self, ui: &mut egui::Ui) {
        let (pal, en) = (self.pal, self.s.en());
        let ctx = ui.ctx().clone();
        heading(&pal, ui, tr(en, "Настройки", "Settings"));
        ui.add_space(6.0);
        let mut changed = false;

        // accounts
        card(&pal, ui, |ui| {
            ui.label(RichText::new(tr(en, "Аккаунты", "Accounts")).font(bold(17.0)));
            let mut remove = None;
            for a in &self.accounts {
                ui.horizontal(|ui| {
                    let on = Some(&a.id) == self.s.fast_account.as_ref();
                    if ui.radio(on, "").clicked() && !on {
                        self.s.fast_account = Some(a.id.clone());
                        changed = true;
                    }
                    ui.label(RichText::new(&a.name).strong());
                    muted(
                        &pal,
                        ui,
                        if a.offline {
                            tr(en, "оффлайн", "offline")
                        } else if a.valid {
                            "Microsoft"
                        } else {
                            tr(en, "нужно войти заново", "sign in again")
                        },
                    );
                    ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                        if ui.button(tr(en, "Выйти", "Remove")).clicked() {
                            remove = Some(a.id.clone());
                        }
                    });
                });
            }
            if let Some(id) = remove {
                auth::remove(&id);
                self.accounts = auth::load();
                if self.s.fast_account.as_ref() == Some(&id) {
                    self.s.fast_account = self.accounts.first().map(|a| a.id.clone());
                }
                changed = true;
            }
            ui.add_space(4.0);
            ui.horizontal(|ui| {
                if self.p_login.busy() {
                    ui.spinner();
                    muted(&pal, ui, tr(en, "Завершите вход в браузере…", "Finish signing in in your browser…"));
                    if ui.button(tr(en, "Отмена", "Cancel")).clicked() {
                        self.login_cancel.store(true, Ordering::Relaxed);
                    }
                } else if primary(&pal, ui, tr(en, "Войти через Microsoft", "Sign in with Microsoft"), Vec2::new(200.0, 34.0)).clicked() {
                    self.login_cancel.store(false, Ordering::Relaxed);
                    let (client, cancel) = (self.s.ms_client_id.clone(), self.login_cancel.clone());
                    self.p_login.start(&ctx, move || auth::login(&client, &cancel));
                }
            });
            ui.horizontal(|ui| {
                ui.add(egui::TextEdit::singleline(&mut self.nick).hint_text(tr(en, "Ник для оффлайн-игры", "Offline nickname")).desired_width(200.0));
                if ui.button(tr(en, "Добавить", "Add")).clicked() {
                    match auth::add_offline(self.nick.trim()) {
                        Ok(a) => {
                            self.s.fast_account = Some(a.id);
                            self.accounts = auth::load();
                            self.nick.clear();
                            changed = true;
                        }
                        Err(e) => self.toast(e, true),
                    }
                }
            });
        });
        ui.add_space(10.0);

        // look
        card(&pal, ui, |ui| {
            ui.label(RichText::new(tr(en, "Оформление", "Appearance")).font(bold(17.0)));
            ui.horizontal(|ui| {
                ui.label(tr(en, "Язык", "Language"));
                changed |= ui.selectable_value(&mut self.s.language, "ru".into(), "Русский").changed();
                changed |= ui.selectable_value(&mut self.s.language, "en".into(), "English").changed();
            });
            let sys_dark = ctx.system_theme().map(|t| t == egui::Theme::Dark).unwrap_or(true);
            for (g, ru, en) in theme::GROUPS {
                ui.add_space(4.0);
                muted(&pal, ui, if self.s.en() { *en } else { *ru });
                ui.horizontal_wrapped(|ui| {
                    for t in theme::THEMES.iter().filter(|t| t.1 == *g) {
                        let p = theme::palette(t.0, sys_dark);
                        let on = self.s.theme == t.0;
                        let (rect, r) = ui.allocate_exact_size(Vec2::new(116.0, 46.0), egui::Sense::click());
                        let painter = ui.painter();
                        painter.rect(rect, CornerRadius::same(10), p.bg, Stroke::new(if on { 2.0 } else { 1.0 }, if on { pal.accent } else { pal.border }), egui::StrokeKind::Inside);
                        painter.circle_filled(rect.left_center() + Vec2::new(16.0, 0.0), 7.0, p.accent);
                        painter.text(rect.left_center() + Vec2::new(30.0, 0.0), egui::Align2::LEFT_CENTER, t.0, FontId::proportional(12.5), p.text);
                        if r.on_hover_cursor(egui::CursorIcon::PointingHand).clicked() {
                            self.s.theme = t.0.into();
                            changed = true;
                        }
                    }
                });
            }
        });
        ui.add_space(10.0);

        // game
        card(&pal, ui, |ui| {
            ui.label(RichText::new(tr(en, "Игра", "Game")).font(bold(17.0)));
            egui::Grid::new("game").num_columns(2).spacing([16.0, 10.0]).show(ui, |ui| {
                ui.label(tr(en, "Память", "Memory"));
                changed |= ui.add(egui::Slider::new(&mut self.s.memory, 1024..=32768).step_by(512.0).suffix(" MB")).changed();
                ui.end_row();
                ui.label(tr(en, "Разрешение", "Resolution"));
                ui.horizontal(|ui| {
                    changed |= ui.add(egui::DragValue::new(&mut self.s.width).range(640..=7680)).changed();
                    ui.label("×");
                    changed |= ui.add(egui::DragValue::new(&mut self.s.height).range(480..=4320)).changed();
                    changed |= ui.checkbox(&mut self.s.fullscreen, tr(en, "Полный экран", "Fullscreen")).changed();
                });
                ui.end_row();
                ui.label("Java");
                changed |= ui.add(egui::TextEdit::singleline(&mut self.s.java_path).hint_text(tr(en, "Авто (Java от Mojang)", "Auto (Mojang Java)")).desired_width(380.0)).changed();
                ui.end_row();
                ui.label(tr(en, "Аргументы JVM", "JVM arguments"));
                changed |= ui.add(egui::TextEdit::singleline(&mut self.s.jvm_args).hint_text("-XX:+UseG1GC").desired_width(380.0)).changed();
                ui.end_row();
                ui.label(tr(en, "Папка игры", "Game folder"));
                ui.horizontal(|ui| {
                    changed |= ui.add(egui::TextEdit::singleline(&mut self.s.game_dir).desired_width(300.0)).changed();
                    if ui.button(tr(en, "Открыть", "Open")).clicked() {
                        let _ = std::fs::create_dir_all(&self.s.game_dir);
                        store::open(&self.s.game_dir);
                    }
                });
                ui.end_row();
            });
            changed |= ui.checkbox(&mut self.s.close_on_launch, tr(en, "Сворачивать лаунчер во время игры", "Minimize the launcher while playing")).changed();
            changed |= ui.checkbox(&mut self.s.check_updates, tr(en, "Проверять обновления при запуске", "Check for updates on start")).changed();
        });
        ui.add_space(10.0);

        card(&pal, ui, |ui| {
            ui.label(RichText::new(tr(en, "О программе", "About")).font(bold(17.0)));
            muted(&pal, ui, format!("AppleLauncher Fast {} · Rust", updater::VERSION));
            ui.horizontal(|ui| {
                if self.p_update.busy() {
                    ui.spinner();
                } else if ui.button(tr(en, "Проверить обновления", "Check for updates")).clicked() {
                    self.p_update.start(&ctx, updater::check);
                }
                if ui.button(tr(en, "Сайт", "Website")).clicked() {
                    store::open("https://applelauncher.site");
                }
                if ui.button("GitHub").clicked() {
                    store::open("https://github.com/ssearazer/applelauncher");
                }
                if ui.button(tr(en, "Поддержка", "Support")).clicked() {
                    store::open("https://t.me/applelaunchersupport");
                }
            });
            if !self.p_update.busy() {
                if let Some(u) = &self.update {
                    ui.label(format!("{} {}", tr(en, "Доступна версия", "Available:"), u.version));
                }
            }
        });
        if changed {
            self.save_settings();
        }
    }

    /* ---------- dialogs ---------- */

    fn dialogs(&mut self, ctx: &egui::Context) {
        let (pal, en) = (self.pal, self.s.en());
        let frame = egui::Frame::new().fill(pal.card).stroke(Stroke::new(1.0, pal.border)).corner_radius(CornerRadius::same(16)).inner_margin(Margin::same(20));
        if let Some(id) = self.confirm_delete.clone() {
            let name = self.instances.iter().find(|i| i.id == id).map(|i| i.name.clone()).unwrap_or_default();
            let mut close = false;
            egui::Modal::new(egui::Id::unique("del")).frame(frame).show(ctx, |ui| {
                ui.set_width(380.0);
                ui.label(RichText::new(format!("{} «{name}»?", tr(en, "Удалить сборку", "Delete profile"))).size(17.0).strong());
                muted(&pal, ui, tr(en, "Миры, моды и настройки этой сборки будут удалены без возможности восстановления.", "Worlds, mods and settings of this profile will be deleted permanently."));
                ui.add_space(8.0);
                ui.horizontal(|ui| {
                    if ui.add(egui::Button::new(RichText::new(tr(en, "Удалить", "Delete")).color(Color32::WHITE)).fill(Color32::from_rgb(200, 60, 60))).clicked() {
                        let mut list = store::load_instances();
                        list.retain(|i| i.id != id);
                        store::save_instances(&list);
                        let dir = self.s.game_root().join("instances").join(&id);
                        let _ = std::fs::remove_dir_all(dir);
                        if self.s.selected_instance.as_ref() == Some(&id) {
                            self.s.selected_instance = list.first().map(|i| i.id.clone());
                            self.s.save();
                        }
                        close = true;
                    }
                    if ui.button(tr(en, "Отмена", "Cancel")).clicked() {
                        close = true;
                    }
                });
            });
            if close {
                self.confirm_delete = None;
                self.reload_instances();
            }
        }
        if let Some((id, mut name, mut mem)) = self.rename.clone() {
            let mut done = None;
            egui::Modal::new(egui::Id::unique("ren")).frame(frame).show(ctx, |ui| {
                ui.set_width(380.0);
                ui.label(RichText::new(tr(en, "Сборка", "Profile")).size(17.0).strong());
                ui.add(egui::TextEdit::singleline(&mut name).desired_width(340.0));
                ui.add(egui::TextEdit::singleline(&mut mem).hint_text(tr(en, "Память, МБ (пусто — как в настройках)", "Memory, MB (empty = global)")).desired_width(340.0));
                ui.horizontal(|ui| {
                    if primary(&pal, ui, tr(en, "Сохранить", "Save"), Vec2::new(110.0, 34.0)).clicked() {
                        done = Some(true);
                    }
                    if ui.button(tr(en, "Отмена", "Cancel")).clicked() {
                        done = Some(false);
                    }
                });
            });
            match done {
                Some(true) => {
                    let n: String = name.trim().chars().take(40).collect();
                    let m = mem.trim().parse::<u32>().ok().filter(|m| *m >= 512);
                    store::update_instance(&id, |i| {
                        if !n.is_empty() {
                            i.name = n;
                        }
                        i.memory = m;
                    });
                    self.rename = None;
                    self.reload_instances();
                }
                Some(false) => self.rename = None,
                None => self.rename = Some((id, name, mem)),
            }
        }
        if let Some((sid, mut pick)) = self.join.clone() {
            let mut done = None;
            let server = self.servers.iter().find(|s| s.id == sid).cloned();
            egui::Modal::new(egui::Id::unique("join")).frame(frame).show(ctx, |ui| {
                ui.set_width(380.0);
                ui.label(RichText::new(format!("{} {}", tr(en, "Играть на", "Join"), server.as_ref().map(|s| s.name.as_str()).unwrap_or(""))).size(17.0).strong());
                muted(&pal, ui, tr(en, "С какой сборкой зайти?", "Which profile to use?"));
                let ver = self.statuses.get(&sid).map(|s| s.version.clone()).unwrap_or_default();
                for i in &self.instances {
                    let fits = !ver.is_empty() && ver.contains(&i.minecraft);
                    let label = format!("{}  ·  {} {}{}", i.name, mc::loader_title(&i.loader), i.minecraft, if fits { "  ✓" } else { "" });
                    ui.radio_value(&mut pick, i.id.clone(), label);
                }
                ui.add_space(6.0);
                ui.horizontal(|ui| {
                    if primary(&pal, ui, tr(en, "Играть", "Play"), Vec2::new(110.0, 34.0)).clicked() && !pick.is_empty() {
                        done = Some(true);
                    }
                    if ui.button(tr(en, "Отмена", "Cancel")).clicked() {
                        done = Some(false);
                    }
                });
            });
            match done {
                Some(true) => {
                    self.join = None;
                    if let Some(sv) = server {
                        let mut list = store::load_servers();
                        if let Some(x) = list.iter_mut().find(|s| s.id == sid) {
                            x.last_played = Some(store::now_ms());
                            x.last_instance = Some(pick.clone());
                        }
                        store::save_servers(&list);
                        self.servers = list;
                        self.page = Page::Home;
                        self.s.selected_instance = Some(pick.clone());
                        self.s.save();
                        self.play(ctx, Some(ServerJoin { name: sv.name, address: sv.address }), Some(pick));
                    }
                }
                Some(false) => self.join = None,
                None => self.join = Some((sid, pick)),
            }
        }
    }
}

/* ---------- widgets (free functions, so they never hold a borrow of the app) ---------- */

fn tr<'a>(en: bool, ru: &'a str, eng: &'a str) -> &'a str {
    if en { eng } else { ru }
}

fn card<R>(pal: &Palette, ui: &mut egui::Ui, add: impl FnOnce(&mut egui::Ui) -> R) -> R {
    egui::Frame::new()
        .fill(pal.card)
        .stroke(Stroke::new(1.0, pal.border))
        .corner_radius(CornerRadius::same(14))
        .inner_margin(Margin::same(16))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            add(ui)
        })
        .inner
}

fn bold(size: f32) -> FontId {
    FontId::new(size, egui::FontFamily::Name("bold".into()))
}

fn primary(pal: &Palette, ui: &mut egui::Ui, text: &str, size: Vec2) -> egui::Response {
    ui.add(egui::Button::new(RichText::new(text).color(pal.accent_fg).font(bold(15.0))).fill(pal.accent).stroke(Stroke::NONE).corner_radius(CornerRadius::same(12)).min_size(size))
}

fn heading(pal: &Palette, ui: &mut egui::Ui, text: &str) {
    ui.label(RichText::new(text).font(bold(28.0)).color(pal.text));
}

fn muted(pal: &Palette, ui: &mut egui::Ui, text: impl Into<String>) {
    ui.label(RichText::new(text.into()).color(pal.muted));
}

fn profile_line(en: bool, i: &Instance) -> String {
    let mut t = format!("{} {}", mc::loader_title(&i.loader), i.minecraft);
    if let Some(lv) = i.loader_version.as_ref().filter(|_| i.loader != "vanilla") {
        t = format!("Minecraft {} · {} {lv}", i.minecraft, mc::loader_title(&i.loader));
    }
    if let Some(p) = i.playtime.filter(|p| *p > 60_000) {
        let h = p / 3_600_000;
        let m = (p / 60_000) % 60;
        t.push_str(&if h > 0 { if en { format!(" · {h} h {m} min") } else { format!(" · {h} ч {m} мин") } } else if en { format!(" · {m} min") } else { format!(" · {m} мин") });
    }
    t
}

fn compact(n: u64) -> String {
    match n {
        0..=999 => n.to_string(),
        1000..=999_999 => format!("{:.1}K", n as f64 / 1e3),
        _ => format!("{:.1}M", n as f64 / 1e6),
    }
}

impl eframe::App for App {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        let sys_dark = ctx.system_theme().map(|t| t == egui::Theme::Dark).unwrap_or(true);
        let key = format!("{}{}", self.s.theme, sys_dark);
        if self.applied != key {
            if !theme::is_theme(&self.s.theme) {
                self.s.theme = "dark".into();
            }
            self.pal = theme::palette(&self.s.theme, sys_dark);
            theme::apply(&ctx, &self.pal);
            self.applied = key;
        }
        let pal = self.pal;
        self.poll(&ctx);

        egui::Panel::left("nav")
            .exact_size(210.0)
            .resizable(false)
            .frame(egui::Frame::new().fill(pal.surface).inner_margin(Margin::symmetric(12, 0)).stroke(Stroke::new(1.0, pal.border)))
            .show(ui, |ui| self.sidebar(ui));
        egui::CentralPanel::default().frame(egui::Frame::new().fill(pal.bg).inner_margin(Margin::symmetric(32, 26))).show(ui, |ui| {
            let page = self.page;
            if page == Page::Mods {
                self.page_mods(ui);
            } else {
                ScrollArea::vertical().auto_shrink([false, false]).show(ui, |ui| {
                    ui.set_max_width(ui.available_width().min(980.0));
                    match page {
                        Page::Home => self.page_home(ui),
                        Page::Profiles => self.page_profiles(ui),
                        Page::Servers => self.page_servers(ui),
                        Page::Settings => self.page_settings(ui),
                        Page::Mods => {}
                    }
                });
            }
        });
        self.dialogs(&ctx);

        if let Some((text, error, at)) = self.toast.clone() {
            if at.elapsed() > Duration::from_secs(6) {
                self.toast = None;
            } else {
                egui::Area::new(egui::Id::unique("toast")).anchor(egui::Align2::CENTER_BOTTOM, Vec2::new(0.0, -24.0)).show(&ctx, |ui| {
                    egui::Frame::new()
                        .fill(if error { theme::mix(pal.card, Color32::from_rgb(220, 60, 60), 0.25) } else { pal.card })
                        .stroke(Stroke::new(1.0, pal.border))
                        .corner_radius(CornerRadius::same(12))
                        .inner_margin(Margin::symmetric(16, 10))
                        .show(ui, |ui| {
                            ui.set_max_width(560.0);
                            ui.label(text);
                        });
                });
                ctx.request_repaint_after(Duration::from_millis(500));
            }
        }
    }
}
