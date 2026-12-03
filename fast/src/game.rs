//! The running game: preparing in a worker thread, the process, its log, stopping it and counting playtime.

use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Write};
use std::process::Child;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use eframe::egui;

use crate::net::Progress;
use crate::store::{self, Instance, Settings};
use crate::{auth, mc, servers};

#[derive(Clone, PartialEq)]
pub enum Phase {
    Idle,
    Preparing,
    Running,
    Error(String),
}

#[derive(Default)]
pub struct Game {
    pub phase: Mutex<Option<Phase>>,
    pub status: Mutex<String>,
    pub prog: Progress,
    pub log: Mutex<VecDeque<String>>,
    child: Mutex<Option<Child>>,
    pub instance: Mutex<Option<String>>,
}

pub struct ServerJoin {
    pub name: String,
    pub address: String,
}

const LOG_LINES: usize = 3000;

impl Game {
    pub fn phase(&self) -> Phase {
        self.phase.lock().unwrap().clone().unwrap_or(Phase::Idle)
    }
    fn set(&self, p: Phase) {
        *self.phase.lock().unwrap() = Some(p);
    }
    pub fn busy(&self) -> bool {
        matches!(self.phase(), Phase::Preparing | Phase::Running)
    }
    pub fn push_log(&self, line: String) {
        let mut l = self.log.lock().unwrap();
        if l.len() >= LOG_LINES {
            l.pop_front();
        }
        l.push_back(line);
    }

    /// Prepares and starts the game in the background. `deep` only verifies files and does not start anything.
    pub fn start(self: &Arc<Self>, ctx: &egui::Context, s: Settings, inst: Instance, server: Option<ServerJoin>, verify_only: bool) {
        if self.busy() {
            return;
        }
        self.set(Phase::Preparing);
        self.prog.cancel.store(false, Ordering::Relaxed);
        self.prog.reset(0, 0);
        *self.instance.lock().unwrap() = Some(inst.id.clone());
        *self.status.lock().unwrap() = if s.en() { "Checking account".into() } else { "Проверка аккаунта".into() };
        let me = self.clone();
        let ctx = ctx.clone();
        std::thread::spawn(move || {
            let r = me.run(&ctx, &s, &inst, server, verify_only);
            if let Err(e) = r {
                if me.prog.cancelled() {
                    me.push_log("[AppleLauncher] Запуск отменён".into());
                    me.set(Phase::Idle);
                } else {
                    me.push_log(format!("[AppleLauncher] {e}"));
                    me.set(Phase::Error(e));
                }
            }
            ctx.request_repaint();
        });
    }

    fn run(self: &Arc<Self>, ctx: &egui::Context, s: &Settings, inst: &Instance, server: Option<ServerJoin>, verify_only: bool) -> Result<(), String> {
        let auth = if verify_only { None } else { Some(auth::fresh(s.fast_account.as_deref(), &s.ms_client_id)?) };
        let status = |t: String| {
            *self.status.lock().unwrap() = t;
            ctx.request_repaint();
        };
        let (prepared, new_id) = mc::prepare(s, inst, &status, &self.prog, verify_only)?;
        if let Some(id) = new_id {
            store::update_instance(&inst.id, |i| i.version_id = Some(id));
        }
        if verify_only {
            *self.status.lock().unwrap() = if s.en() { "Files verified".into() } else { "Файлы проверены".into() };
            self.set(Phase::Idle);
            return Ok(());
        }
        if self.prog.cancelled() {
            return Err("Отменено".into());
        }
        let game_dir = store::instance_dir(s, &inst.id);
        let join = server.as_ref().and_then(|j| {
            // quick play does not add the server to the game's list: do it here so it is in Multiplayer later
            if let Err(e) = servers::ensure_in_game_list(&game_dir, &j.name, &j.address) {
                self.push_log(format!("[AppleLauncher] servers.dat: {e}"));
            }
            servers::parse(&j.address).map(|a| mc::JoinServer { host: a.host, port: a.explicit.then_some(a.port) })
        });
        status(if s.en() { "Launching".into() } else { "Запуск".into() });
        let mut cmd = mc::build_command(s, inst, &prepared, auth.as_ref().unwrap(), join.as_ref());
        mc::no_window(&mut cmd);
        let mut child = cmd.spawn().map_err(|e| format!("Не удалось запустить Java: {e}"))?;
        let started = store::now_ms();
        store::update_instance(&inst.id, |i| {
            i.last_played = Some(started);
            i.launches = Some(i.launches.unwrap_or(0) + 1);
        });
        let log_file = std::fs::File::create(store::data_dir().join("logs").join("latest-game.log"))
            .or_else(|_| {
                let _ = std::fs::create_dir_all(store::data_dir().join("logs"));
                std::fs::File::create(store::data_dir().join("logs").join("latest-game.log"))
            })
            .ok()
            .map(|f| Arc::new(Mutex::new(f)));
        let token = auth.as_ref().map(|a| a.token.clone()).unwrap_or_default();
        for pipe in [child.stdout.take().map(|p| Box::new(p) as Box<dyn std::io::Read + Send>), child.stderr.take().map(|p| Box::new(p) as Box<dyn std::io::Read + Send>)].into_iter().flatten() {
            let me = self.clone();
            let file = log_file.clone();
            let ctx = ctx.clone();
            let token = token.clone();
            std::thread::spawn(move || {
                for line in BufReader::new(pipe).lines().map_while(Result::ok) {
                    // never keep the access token in logs
                    let line = if token.len() > 8 { line.replace(&token, "***") } else { line };
                    // with Mojang's log config the game writes log4j XML: keep only the message text
                    let Some(line) = plain_log(&line) else { continue };
                    if let Some(f) = &file {
                        let _ = writeln!(f.lock().unwrap(), "{line}");
                    }
                    if me.phase() == Phase::Preparing {
                        me.set(Phase::Running);
                    }
                    me.push_log(line);
                    ctx.request_repaint_after(Duration::from_millis(250));
                }
            });
        }
        *self.child.lock().unwrap() = Some(child);
        self.set(Phase::Running);
        status(if s.en() { "Game is running".into() } else { "Игра запущена".into() });
        if s.close_on_launch {
            ctx.send_viewport_cmd(egui::ViewportCommand::Minimized(true));
        }
        // wait for the end without holding the lock, so Stop can reach the process
        let code = loop {
            std::thread::sleep(Duration::from_millis(400));
            let mut g = self.child.lock().unwrap();
            match g.as_mut().map(|c| c.try_wait()) {
                Some(Ok(Some(st))) => {
                    g.take();
                    break st.code().unwrap_or(-1);
                }
                Some(Ok(None)) => continue,
                _ => {
                    g.take();
                    break -1;
                }
            }
        };
        let played = store::now_ms().saturating_sub(started);
        store::update_instance(&inst.id, |i| i.playtime = Some(i.playtime.unwrap_or(0) + played));
        if s.close_on_launch {
            ctx.send_viewport_cmd(egui::ViewportCommand::Minimized(false));
            ctx.send_viewport_cmd(egui::ViewportCommand::Focus);
        }
        if code == 0 {
            self.set(Phase::Idle);
            *self.status.lock().unwrap() = String::new();
        } else {
            self.set(Phase::Error(format!("Игра завершилась с кодом {code}. Подробности в журнале.")));
        }
        ctx.request_repaint();
        Ok(())
    }

    pub fn cancel(&self) {
        self.prog.cancel.store(true, Ordering::Relaxed);
    }

    /// Asks the game to close like the window's X (so the world is saved), then kills it after 15 s.
    pub fn stop(self: &Arc<Self>) {
        let pid = self.child.lock().unwrap().as_ref().map(|c| c.id());
        let Some(pid) = pid else { return };
        #[cfg(windows)]
        {
            let mut c = std::process::Command::new("taskkill");
            c.args(["/PID", &pid.to_string(), "/T"]);
            mc::no_window(&mut c);
            let _ = c.status();
        }
        #[cfg(unix)]
        {
            let _ = std::process::Command::new("kill").args(["-TERM", &pid.to_string()]).status();
        }
        let me = self.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(15));
            if let Some(c) = me.child.lock().unwrap().as_mut() {
                if c.id() == pid {
                    let _ = c.kill();
                }
            }
        });
    }
}

/// One line of log4j XML output → readable text; None for pure markup lines.
fn plain_log(line: &str) -> Option<String> {
    let t = line.trim();
    if t.starts_with("<log4j:Event") || t.starts_with("</log4j:Event>") || t.starts_with("<log4j:Throwable>") && t.ends_with("</log4j:Throwable>") && t.len() < 40 {
        return None;
    }
    let mut s = line.to_string();
    for p in ["<log4j:Message><![CDATA[", "<log4j:Throwable><![CDATA["] {
        if let Some(i) = s.find(p) {
            s = s[i + p.len()..].to_string();
        }
    }
    for p in ["]]></log4j:Message>", "]]></log4j:Throwable>"] {
        if let Some(i) = s.find(p) {
            s.truncate(i);
        }
    }
    if s.trim().is_empty() { None } else { Some(s) }
}

#[cfg(test)]
mod tests {
    #[test]
    fn xml_log() {
        assert_eq!(super::plain_log("  <log4j:Event logger=\"x\" level=\"INFO\">"), None);
        assert_eq!(super::plain_log("    <log4j:Message><![CDATA[Hello]]></log4j:Message>").as_deref(), Some("Hello"));
        assert_eq!(super::plain_log("plain line").as_deref(), Some("plain line"));
    }
}
