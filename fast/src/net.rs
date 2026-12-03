//! HTTP: one shared agent (native TLS, keep-alive), JSON helpers, verified downloads and a small parallel pool.

use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use serde::de::DeserializeOwned;

pub const USER_AGENT: &str = concat!("AppleLauncher-Fast/", env!("CARGO_PKG_VERSION"), " (github.com/ssearazer/applelauncher)");

pub type Res<T> = Result<T, String>;

pub fn agent() -> &'static ureq::Agent {
    static AGENT: OnceLock<ureq::Agent> = OnceLock::new();
    AGENT.get_or_init(|| {
        ureq::Agent::config_builder()
            .tls_config(ureq::tls::TlsConfig::builder().provider(ureq::tls::TlsProvider::NativeTls).root_certs(ureq::tls::RootCerts::PlatformVerifier).build())
            .timeout_connect(Some(Duration::from_secs(60)))
            .timeout_global(Some(Duration::from_secs(600)))
            .user_agent(USER_AGENT)
            .max_redirects(5)
            .http_status_as_error(false)
            .build()
            .into()
    })
}

/// HTTP error with status and body, so callers can read API error payloads (Xbox XErr etc).
#[derive(Debug)]
pub struct HttpError {
    pub status: u16,
    pub body: String,
}

fn err_text(e: ureq::Error) -> String {
    match e {
        ureq::Error::HostNotFound => "Адрес не найден (нет интернета?)".into(),
        ureq::Error::ConnectionFailed => "Нет соединения с сервером".into(),
        ureq::Error::Timeout(_) => "Сервер не ответил вовремя".into(),
        other => other.to_string(),
    }
}

fn retry<T>(attempts: u32, mut f: impl FnMut() -> Result<T, (String, bool)>) -> Res<T> {
    let mut last = String::new();
    for i in 0..attempts {
        match f() {
            Ok(v) => return Ok(v),
            Err((e, retryable)) => {
                last = e;
                if !retryable {
                    break;
                }
                std::thread::sleep(Duration::from_millis(500 * (1 << i)));
            }
        }
    }
    Err(last)
}

/// GET with retries; returns status error for non-2xx.
pub fn get_raw(url: &str, headers: &[(&str, &str)]) -> Result<ureq::http::Response<ureq::Body>, HttpError> {
    let mut status = 0;
    let mut body = String::new();
    let r = retry(3, || {
        let mut req = agent().get(url);
        for (k, v) in headers {
            req = req.header(*k, *v);
        }
        match req.call() {
            Ok(mut resp) => {
                let s = resp.status().as_u16();
                if (200..300).contains(&s) {
                    Ok(resp)
                } else {
                    status = s;
                    body = resp.body_mut().read_to_string().unwrap_or_default();
                    Err((format!("HTTP {s} {url}"), s == 429 || s >= 500))
                }
            }
            Err(e) => Err((err_text(e), true)),
        }
    });
    r.map_err(|e| HttpError { status, body: if status == 0 { e } else { body } })
}

pub fn get_json<T: DeserializeOwned>(url: &str) -> Res<T> {
    get_json_h(url, &[])
}

pub fn get_json_h<T: DeserializeOwned>(url: &str, headers: &[(&str, &str)]) -> Res<T> {
    let mut resp = get_raw(url, headers).map_err(|e| if e.status == 0 { e.body } else { format!("HTTP {} {url}", e.status) })?;
    resp.body_mut().with_config().limit(64 << 20).read_json::<T>().map_err(|e| format!("Неверный ответ {url}: {e}"))
}

/// POST JSON (or a form when `form` is Some) and parse the JSON answer. Non-2xx comes back as HttpError.
pub fn post<T: DeserializeOwned>(url: &str, json: Option<&serde_json::Value>, form: Option<&[(&str, &str)]>, headers: &[(&str, &str)]) -> Result<T, HttpError> {
    let mut req = agent().post(url).header("Accept", "application/json");
    for (k, v) in headers {
        req = req.header(*k, *v);
    }
    let resp = match (json, form) {
        (Some(j), _) => req.send_json(j),
        (None, Some(f)) => req.send_form(f.iter().copied()),
        _ => req.send_empty(),
    };
    let mut resp = resp.map_err(|e| HttpError { status: 0, body: err_text(e) })?;
    let s = resp.status().as_u16();
    let text = resp.body_mut().with_config().limit(16 << 20).read_to_string().map_err(|e| HttpError { status: s, body: e.to_string() })?;
    if !(200..300).contains(&s) {
        return Err(HttpError { status: s, body: text });
    }
    serde_json::from_str(&text).map_err(|e| HttpError { status: s, body: format!("Неверный ответ: {e}") })
}

/* ---------- hashing ---------- */

pub fn sha1_file(p: &Path) -> Option<String> {
    let mut f = fs::File::open(p).ok()?;
    let mut h = sha1_smol::Sha1::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = f.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Some(h.digest().to_string())
}

pub fn sha256_file(p: &Path) -> Option<String> {
    use sha2::Digest;
    let mut f = fs::File::open(p).ok()?;
    let mut h = sha2::Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = f.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Some(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/* ---------- downloads ---------- */

/// What to fetch. `sha1`/`size` are checked when present; an existing valid file is skipped.
#[derive(Clone, Debug)]
pub struct Job {
    pub url: String,
    pub path: PathBuf,
    pub sha1: Option<String>,
    pub size: Option<u64>,
    pub executable: bool,
}

impl Job {
    pub fn new(url: impl Into<String>, path: impl Into<PathBuf>, sha1: Option<&str>, size: Option<u64>) -> Self {
        Job { url: url.into(), path: path.into(), sha1: sha1.map(|s| s.to_lowercase()), size, executable: false }
    }
    /// True when the file on disk already matches. Size is checked first (cheap); sha1 only when `deep`.
    pub fn is_ok(&self, deep: bool) -> bool {
        let Ok(meta) = fs::metadata(&self.path) else { return false };
        if let Some(s) = self.size {
            if meta.len() != s {
                return false;
            }
        }
        if deep {
            if let Some(h) = &self.sha1 {
                return sha1_file(&self.path).as_deref() == Some(h.as_str());
            }
        }
        true
    }
}

/// Shared progress counters, read by the UI.
#[derive(Default)]
pub struct Progress {
    pub done_bytes: AtomicU64,
    pub total_bytes: AtomicU64,
    pub done_files: AtomicUsize,
    pub total_files: AtomicUsize,
    pub cancel: AtomicBool,
}

impl Progress {
    pub fn reset(&self, files: usize, bytes: u64) {
        self.done_bytes.store(0, Ordering::Relaxed);
        self.total_bytes.store(bytes, Ordering::Relaxed);
        self.done_files.store(0, Ordering::Relaxed);
        self.total_files.store(files, Ordering::Relaxed);
    }
    pub fn cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }
}

/// Downloads one file through a `.part` temp file and verifies sha1 before it appears.
pub fn download(job: &Job, prog: Option<&Progress>) -> Res<()> {
    if !job.url.starts_with("https://") {
        return Err(format!("Разрешены только HTTPS-загрузки: {}", job.url));
    }
    if let Some(dir) = job.path.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    let tmp = job.path.with_extension(format!("{}part", job.path.extension().map(|e| format!("{}.", e.to_string_lossy())).unwrap_or_default()));
    let res = retry(4, || {
        if prog.is_some_and(|p| p.cancelled()) {
            return Err(("Отменено".into(), false));
        }
        let mut resp = match agent().get(&job.url).call() {
            Ok(r) => r,
            Err(e) => return Err((err_text(e), true)),
        };
        let s = resp.status().as_u16();
        if !(200..300).contains(&s) {
            return Err((format!("HTTP {s} {}", job.url), s == 429 || s >= 500));
        }
        let mut out = fs::File::create(&tmp).map_err(|e| (e.to_string(), false))?;
        let mut h = sha1_smol::Sha1::new();
        let mut r = resp.body_mut().as_reader();
        let mut buf = vec![0u8; 1 << 16];
        let mut got = 0u64;
        loop {
            if prog.is_some_and(|p| p.cancelled()) {
                return Err(("Отменено".into(), false));
            }
            let n = match r.read(&mut buf) {
                Ok(n) => n,
                Err(e) => {
                    if let Some(p) = prog {
                        p.done_bytes.fetch_sub(got.min(p.done_bytes.load(Ordering::Relaxed)), Ordering::Relaxed);
                    }
                    return Err((e.to_string(), true));
                }
            };
            if n == 0 {
                break;
            }
            got += n as u64;
            h.update(&buf[..n]);
            out.write_all(&buf[..n]).map_err(|e| (e.to_string(), false))?;
            if let Some(p) = prog {
                p.done_bytes.fetch_add(n as u64, Ordering::Relaxed);
            }
        }
        drop(out);
        if let Some(want) = &job.sha1 {
            if &h.digest().to_string() != want {
                if let Some(p) = prog {
                    p.done_bytes.fetch_sub(got.min(p.done_bytes.load(Ordering::Relaxed)), Ordering::Relaxed);
                }
                return Err((format!("Контрольная сумма не совпала: {}", job.url), true));
            }
        }
        Ok(())
    });
    if let Err(e) = res {
        let _ = fs::remove_file(&tmp);
        return Err(e);
    }
    let _ = fs::remove_file(&job.path);
    fs::rename(&tmp, &job.path).map_err(|e| format!("{}: {e}", job.path.display()))?;
    #[cfg(unix)]
    if job.executable {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&job.path, fs::Permissions::from_mode(0o755));
    }
    Ok(())
}

/// Fetches every job that is not already on disk, `threads` at a time. Returns the first error.
pub fn download_all(jobs: Vec<Job>, threads: usize, deep_check: bool, prog: &Progress) -> Res<()> {
    let todo: Vec<Job> = jobs.into_iter().filter(|j| !j.is_ok(deep_check)).collect();
    let bytes: u64 = todo.iter().map(|j| j.size.unwrap_or(0)).sum();
    prog.reset(todo.len(), bytes);
    if todo.is_empty() {
        return Ok(());
    }
    let queue = Mutex::new(todo);
    let first_err: Mutex<Option<String>> = Mutex::new(None);
    let failed = AtomicBool::new(false);
    std::thread::scope(|s| {
        for _ in 0..threads.max(1) {
            s.spawn(|| {
                loop {
                    if failed.load(Ordering::Relaxed) || prog.cancelled() {
                        return;
                    }
                    let Some(job) = queue.lock().unwrap().pop() else { return };
                    match download(&job, Some(prog)) {
                        Ok(()) => {
                            prog.done_files.fetch_add(1, Ordering::Relaxed);
                        }
                        Err(e) => {
                            failed.store(true, Ordering::Relaxed);
                            first_err.lock().unwrap().get_or_insert(e);
                            return;
                        }
                    }
                }
            });
        }
    });
    if prog.cancelled() {
        return Err("Отменено".into());
    }
    match first_err.into_inner().unwrap() {
        Some(e) => Err(e),
        None => Ok(()),
    }
}

/// Percent-encoding for query strings and form values.
pub fn enc(s: &str) -> String {
    let mut o = String::with_capacity(s.len());
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => o.push(b as char),
            _ => o.push_str(&format!("%{b:02X}")),
        }
    }
    o
}

