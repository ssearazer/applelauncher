//! Settings, profiles and servers. The files are the same ones the Electron launcher uses (settings.json,
//! instances.json, servers.json in its data folder), so both versions see the same profiles and game files.
//! Unknown fields are kept as they are, so neither version erases what the other one wrote.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Map, Value};

fn env_path(k: &str) -> Option<PathBuf> {
    std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from)
}

pub fn home() -> PathBuf {
    env_path("USERPROFILE").or_else(|| env_path("HOME")).unwrap_or_else(|| PathBuf::from("."))
}

/// %APPDATA% on Windows, ~/.config (XDG_CONFIG_HOME) elsewhere.
fn config_root() -> PathBuf {
    if cfg!(windows) {
        env_path("APPDATA").unwrap_or_else(|| home().join("AppData").join("Roaming"))
    } else {
        env_path("XDG_CONFIG_HOME").filter(|p| p.is_absolute()).unwrap_or_else(|| home().join(".config"))
    }
}

/// The Electron launcher's userData folder.
pub fn data_dir() -> PathBuf {
    let d = config_root().join("AppleLauncher");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn default_game_dir() -> PathBuf {
    if cfg!(windows) {
        config_root().join(".applelauncher")
    } else {
        env_path("XDG_DATA_HOME").filter(|p| p.is_absolute()).unwrap_or_else(|| home().join(".local").join("share")).join("applelauncher")
    }
}

pub fn read_json<T: DeserializeOwned>(name: &str) -> Option<T> {
    serde_json::from_slice(&fs::read(data_dir().join(name)).ok()?).ok()
}

/// Write-then-rename so a crash never leaves a half-written file.
pub fn write_json<T: Serialize>(name: &str, v: &T) {
    write_json_at(&data_dir().join(name), v);
}

pub fn write_json_at<T: Serialize>(path: &Path, v: &T) {
    if let Ok(text) = serde_json::to_vec_pretty(v) {
        let tmp = path.with_extension("tmp");
        if fs::write(&tmp, text).is_ok() {
            let _ = fs::rename(&tmp, path);
        }
    }
}

/* ---------- settings ---------- */

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub theme: String,
    pub language: String,
    pub memory: u32,
    pub java_path: String,
    pub jvm_args: String,
    pub width: u32,
    pub height: u32,
    pub fullscreen: bool,
    pub game_dir: String,
    pub close_on_launch: bool,
    pub check_updates: bool,
    pub ms_client_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub selected_instance: Option<String>,
    /// The Fast version keeps its own accounts, so its selection is stored apart from the Electron one.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fast_account: Option<String>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            theme: "dark".into(),
            language: "ru".into(),
            memory: 4096,
            java_path: String::new(),
            jvm_args: String::new(),
            width: 1280,
            height: 720,
            fullscreen: false,
            game_dir: default_game_dir().to_string_lossy().into_owned(),
            close_on_launch: false,
            check_updates: true,
            ms_client_id: String::new(),
            selected_instance: None,
            fast_account: None,
            extra: Map::new(),
        }
    }
}

impl Settings {
    pub fn load() -> Self {
        let mut s: Settings = read_json("settings.json").unwrap_or_default();
        if s.game_dir.trim().is_empty() {
            s.game_dir = default_game_dir().to_string_lossy().into_owned();
        }
        if s.memory < 512 {
            s.memory = 4096;
        }
        s
    }
    /// Merges with what is on disk right now, so fields the other launcher changed meanwhile survive.
    pub fn save(&self) {
        let mut disk: Map<String, Value> = read_json("settings.json").unwrap_or_default();
        if let Ok(Value::Object(mine)) = serde_json::to_value(self) {
            for (k, v) in mine {
                disk.insert(k, v);
            }
        }
        write_json("settings.json", &disk);
    }
    pub fn game_root(&self) -> PathBuf {
        PathBuf::from(&self.game_dir)
    }
    pub fn en(&self) -> bool {
        self.language == "en"
    }
}

/* ---------- profiles ---------- */

pub const LOADERS: [&str; 5] = ["vanilla", "fabric", "quilt", "forge", "neoforge"];

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Instance {
    pub id: String,
    pub name: String,
    pub minecraft: String,
    pub loader: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub loader_version: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub version_id: Option<String>,
    #[serde(default)]
    pub created: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_played: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub playtime: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub launches: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub memory: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub java_path: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub jvm_args: Option<String>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

pub fn load_instances() -> Vec<Instance> {
    read_json("instances.json").unwrap_or_default()
}

pub fn save_instances(list: &[Instance]) {
    write_json("instances.json", &list);
}

/// Reads the list from disk, applies `f` to one profile and writes it back (the game thread updates playtime this way).
pub fn update_instance(id: &str, f: impl FnOnce(&mut Instance)) -> Option<Instance> {
    let mut list = load_instances();
    let i = list.iter_mut().find(|i| i.id == id)?;
    f(i);
    let out = i.clone();
    save_instances(&list);
    Some(out)
}

pub fn instance_dir(s: &Settings, id: &str) -> PathBuf {
    let d = s.game_root().join("instances").join(id);
    let _ = fs::create_dir_all(&d);
    d
}

/* ---------- servers ---------- */

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Server {
    pub id: String,
    pub name: String,
    pub address: String,
    #[serde(default)]
    pub created: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_played: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_instance: Option<String>,
    #[serde(flatten)]
    pub extra: Map<String, Value>,
}

pub fn load_servers() -> Vec<Server> {
    read_json("servers.json").unwrap_or_default()
}

pub fn save_servers(list: &[Server]) {
    write_json("servers.json", &list);
}

/* ---------- misc ---------- */

pub fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[cfg(test)]
pub fn random_hex(bytes: usize) -> String {
    let mut b = vec![0u8; bytes];
    let _ = getrandom::fill(&mut b);
    b.iter().map(|x| format!("{x:02x}")).collect()
}

/// RFC 4122 v4 UUID with dashes (the format the Electron launcher uses for ids).
pub fn uuid4() -> String {
    let mut b = [0u8; 16];
    let _ = getrandom::fill(&mut b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    let h: String = b.iter().map(|x| format!("{x:02x}")).collect();
    format!("{}-{}-{}-{}-{}", &h[0..8], &h[8..12], &h[12..16], &h[16..20], &h[20..32])
}

/// Opens a folder or an https link with the system handler.
pub fn open(target: &str) {
    // ShellExecuteW hands the target to its registered handler: the default browser for links, Explorer for folders.
    // (explorer.exe <url> mangles long query strings such as the Microsoft sign-in link and opens Documents instead.)
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        let wide = |s: &str| s.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
        let (verb, file) = (wide("open"), wide(target));
        // SAFETY: null-terminated UTF-16 strings that outlive the call; null parent window, parameters and directory
        unsafe {
            ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL);
        }
    }
    #[cfg(not(windows))]
    {
        let _ = std::process::Command::new("xdg-open").arg(target).spawn();
    }
}

#[cfg(test)]
mod open_smoke {
    /// Opens a loopback link with a long query (like the Microsoft sign-in link) and waits for the browser to request it.
    /// `cargo test -- --ignored open_link --nocapture`
    #[test]
    #[ignore]
    fn open_link() {
        use std::io::{BufRead, BufReader, Write};
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let q = "client_id=cf19bd3a&response_type=code&scope=XboxLive.signin%20offline_access&code_challenge=abc&state=xyz";
        super::open(&format!("http://localhost:{port}/?{q}"));
        let (mut s, _) = l.accept().unwrap();
        let mut line = String::new();
        BufReader::new(&s).read_line(&mut line).unwrap();
        let _ = s.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 34\r\nConnection: close\r\n\r\nAppleLauncher Fast: link test OK.");
        println!("browser requested: {line}");
        assert!(line.contains(q), "query was cut: {line}");
    }
}
