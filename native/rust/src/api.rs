//! What the page can ask for (see native/README.md) and what the launcher remembers between starts.
use crate::net::R;
use crate::{auth, game};
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

#[derive(Serialize, Deserialize, Clone, Default)]
struct Account {
    id: String,
    name: String,
    kind: String,
    uuid: String,
    #[serde(default)]
    token: String,
    #[serde(default)]
    refresh: String,
    #[serde(default)]
    expires: u64,
}

#[derive(Serialize, Deserialize, Clone)]
struct Profile {
    id: String,
    name: String,
    minecraft: String,
    loader: String,
}

#[derive(Serialize, Deserialize, Clone)]
struct Server {
    name: String,
    address: String,
}

#[derive(Serialize, Deserialize, Default)]
struct Store {
    #[serde(default)]
    accounts: Vec<Account>,
    #[serde(default)]
    account: String,
    #[serde(default)]
    profiles: Vec<Profile>,
    #[serde(default)]
    profile: String,
    #[serde(default)]
    servers: Vec<Server>,
    #[serde(default)]
    ram: u32,
    #[serde(default)]
    setup: bool,
}

pub struct App {
    brand: Value,
    icon: String,
    data: PathBuf,
    game: PathBuf,
    store: Mutex<Store>,
    playing: AtomicBool,
    emit: Box<dyn Fn(Value) + Send + Sync>,
}

fn total_ram_mb() -> u32 {
    use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
    let mut m: MEMORYSTATUSEX = unsafe { std::mem::zeroed() };
    m.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
    if unsafe { GlobalMemoryStatusEx(&mut m) } == 0 {
        return 8192;
    }
    (m.ullTotalPhys / (1024 * 1024)) as u32
}

fn millis() -> u128 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0)
}

impl App {
    pub fn new(exe_dir: &Path, emit: Box<dyn Fn(Value) + Send + Sync>) -> App {
        let brand: Value = fs::read(exe_dir.join("brand.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_else(|| {
            json!({"id": "my-launcher", "name": "My Launcher", "accent": "#0a84ff", "theme": "dark", "features": ["packs", "servers"], "auth": "offline", "msClientId": "", "welcome": "", "css": "", "look": {}})
        });
        let id: String = brand["id"].as_str().unwrap_or("").chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
        let id = if id.is_empty() { "my-launcher".to_string() } else { id };
        let appdata = PathBuf::from(std::env::var("APPDATA").unwrap_or_else(|_| ".".into()));
        let icon = fs::read(exe_dir.join("icon.png")).map(|b| format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(b))).unwrap_or_default();
        let data = appdata.join(&id);
        let store: Store = fs::read(data.join("launcher.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        App { brand, icon, data, game: appdata.join(format!(".{id}")), store: Mutex::new(store), playing: AtomicBool::new(false), emit }
    }

    fn save_store(&self, s: &Store) {
        let _ = fs::create_dir_all(&self.data);
        let _ = fs::write(self.data.join("launcher.json"), serde_json::to_vec_pretty(s).unwrap());
    }

    /// First start: the builder's server and profile go into the lists.
    fn setup(&self) {
        let mut s = self.store.lock().unwrap();
        if s.setup {
            return;
        }
        let pack = &self.brand["pack"];
        let (mc, loader) = match pack["minecraft"].as_str() {
            Some(mc) => (mc.to_string(), pack["loader"].as_str().filter(|l| ["fabric", "quilt"].contains(l)).unwrap_or("vanilla").to_string()),
            None => match game::latest_release() {
                Ok(v) => (v, "vanilla".into()),
                Err(_) => return, // no internet yet: try again next time
            },
        };
        let id = format!("p{}", millis());
        s.profiles.push(Profile { id: id.clone(), name: self.brand["name"].as_str().unwrap_or("Minecraft").into(), minecraft: mc, loader });
        s.profile = id;
        if let Some(addr) = self.brand["server"]["address"].as_str().filter(|a| !a.is_empty()) {
            s.servers.push(Server { name: self.brand["server"]["name"].as_str().unwrap_or(addr).into(), address: addr.into() });
        }
        s.setup = true;
        self.save_store(&s);
    }

    fn state(&self) -> Value {
        let s = self.store.lock().unwrap();
        let max = total_ram_mb().saturating_sub(1024).max(2048);
        json!({
            "accounts": s.accounts.iter().map(|a| json!({"id": a.id, "name": a.name, "type": a.kind})).collect::<Vec<_>>(),
            "account": s.account,
            "profiles": s.profiles,
            "profile": s.profile,
            "servers": s.servers,
            "ram": if s.ram == 0 { (max / 2).clamp(2048, 4096) } else { s.ram.min(max) },
            "maxRam": max,
        })
    }

    fn edit(&self, f: impl FnOnce(&mut Store)) -> Value {
        {
            let mut s = self.store.lock().unwrap();
            f(&mut s);
            self.save_store(&s);
        }
        self.state()
    }

    pub fn handle(self: &Arc<Self>, method: &str, a: Value) -> R<Value> {
        let text = |k: &str| a[k].as_str().unwrap_or("").to_string();
        match method {
            "brand" => {
                let mut b = self.brand.clone();
                b["icon"] = json!(self.icon);
                b["engine"] = json!("Rust");
                Ok(b)
            }
            "state" => {
                self.setup();
                Ok(self.state())
            }
            "versions" => game::releases().map(|v| json!(v)),
            "save" => Ok(self.edit(|s| {
                if let Some(v) = a["account"].as_str() {
                    s.account = v.into();
                }
                if let Some(v) = a["profile"].as_str() {
                    s.profile = v.into();
                }
                if let Some(v) = a["ram"].as_u64() {
                    s.ram = v as u32;
                }
                if let Ok(v) = serde_json::from_value::<Vec<Server>>(a["servers"].clone()) {
                    s.servers = v;
                }
            })),
            "addProfile" => {
                let loader = text("loader");
                if !["vanilla", "fabric", "quilt"].contains(&loader.as_str()) {
                    return Err("Такого загрузчика нет".into());
                }
                let p = Profile { id: format!("p{}", millis()), name: text("name"), minecraft: text("minecraft"), loader };
                Ok(self.edit(|s| {
                    s.profile = p.id.clone();
                    s.profiles.push(p);
                }))
            }
            "removeProfile" => Ok(self.edit(|s| {
                s.profiles.retain(|p| p.id != a["id"]);
                if !s.profiles.iter().any(|p| p.id == s.profile) {
                    s.profile = s.profiles.first().map(|p| p.id.clone()).unwrap_or_default();
                }
            })),
            "loginOffline" => {
                if self.brand["auth"] == "microsoft" {
                    return Err("В этом лаунчере вход только через Microsoft".into());
                }
                let name = text("name");
                if !(3..=16).contains(&name.len()) || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                    return Err("Ник: 3–16 латинских букв, цифр или _".into());
                }
                let acc = Account { id: format!("off-{}", name.to_lowercase()), uuid: game::offline_uuid(&name), name, kind: "offline".into(), ..Default::default() };
                Ok(self.edit(|s| {
                    s.accounts.retain(|x| x.id != acc.id);
                    s.account = acc.id.clone();
                    s.accounts.push(acc);
                }))
            }
            "loginMicrosoft" => {
                if self.brand["auth"] == "offline" {
                    return Err("В этом лаунчере вход только по нику".into());
                }
                let client = self.brand["msClientId"].as_str().unwrap_or("");
                let signed = auth::device_login(client, &|code, url| (self.emit)(json!({"type": "mscode", "code": code, "url": url})))?;
                let acc = Account { id: format!("ms-{}", signed.uuid), name: signed.name, kind: "microsoft".into(), uuid: signed.uuid, token: signed.token, refresh: signed.refresh, expires: signed.expires };
                Ok(self.edit(|s| {
                    s.accounts.retain(|x| x.id != acc.id);
                    s.account = acc.id.clone();
                    s.accounts.push(acc);
                }))
            }
            "cancelLogin" => {
                auth::CANCEL.store(true, Ordering::SeqCst);
                Ok(Value::Null)
            }
            "logout" => Ok(self.edit(|s| {
                s.accounts.retain(|x| x.id != a["id"]);
                if !s.accounts.iter().any(|x| x.id == s.account) {
                    s.account = s.accounts.first().map(|x| x.id.clone()).unwrap_or_default();
                }
            })),
            "play" => {
                if self.playing.swap(true, Ordering::SeqCst) {
                    return Err("Игра уже запускается".into());
                }
                let app = self.clone();
                let (profile, server) = (text("profile"), text("server"));
                std::thread::spawn(move || {
                    if let Err(e) = app.play(&profile, &server) {
                        (app.emit)(json!({"type": "error", "message": e}));
                    }
                    app.playing.store(false, Ordering::SeqCst);
                });
                Ok(json!(true))
            }
            "openFolder" => {
                let _ = fs::create_dir_all(&self.game);
                let _ = std::process::Command::new("explorer").arg(&self.game).spawn();
                Ok(Value::Null)
            }
            "openUrl" => {
                let url = text("url");
                if !url.starts_with("https://") {
                    return Err("Открываются только ссылки https".into());
                }
                let _ = std::process::Command::new("explorer").arg(url).spawn();
                Ok(Value::Null)
            }
            _ => Err(format!("Неизвестный вызов {method}")),
        }
    }

    fn play(&self, profile_id: &str, server: &str) -> R<()> {
        let (profile, mut account, ram) = {
            let s = self.store.lock().unwrap();
            let p = s.profiles.iter().find(|p| p.id == profile_id).cloned().ok_or("Сборка не найдена")?;
            let acc = s.accounts.iter().find(|a| a.id == s.account).cloned().ok_or("Сначала войди в аккаунт")?;
            (p, acc, if s.ram == 0 { 4096 } else { s.ram })
        };
        if account.kind == "microsoft" && account.expires < auth::now() + 300 {
            (self.emit)(json!({"type": "progress", "text": "Вход в Microsoft", "done": 0, "total": 0}));
            let r = auth::refresh(self.brand["msClientId"].as_str().unwrap_or(""), &account.refresh)?;
            account.token = r.token;
            account.refresh = r.refresh;
            account.expires = r.expires;
            let fresh = account.clone();
            self.edit(|s| {
                if let Some(x) = s.accounts.iter_mut().find(|x| x.id == fresh.id) {
                    *x = fresh;
                }
            });
        }
        let launch = game::Launch {
            root: &self.game,
            minecraft: &profile.minecraft,
            loader: &profile.loader,
            instance: self.game.join("instances").join(&profile.id),
            ram_mb: ram,
            name: &account.name,
            uuid: &account.uuid,
            token: if account.token.is_empty() { "0" } else { &account.token },
            microsoft: account.kind == "microsoft",
            server,
            launcher_name: self.brand["id"].as_str().unwrap_or("launcher"),
        };
        let emit = &self.emit;
        let mut child = game::launch(&launch, &|text, done, total| emit(json!({"type": "progress", "text": text, "done": done, "total": total})))?;
        (self.emit)(json!({"type": "running"}));
        let code = child.wait().map(|s| s.code().unwrap_or(0)).unwrap_or(0);
        (self.emit)(json!({"type": "exit", "code": code}));
        Ok(())
    }
}
