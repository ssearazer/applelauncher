//! Talking to the internet: JSON requests and file downloads checked by SHA-1.
use serde_json::Value;
use sha1::{Digest, Sha1};
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

pub type R<T> = Result<T, String>;

fn agent() -> &'static ureq::Agent {
    static A: OnceLock<ureq::Agent> = OnceLock::new();
    A.get_or_init(|| {
        ureq::Agent::config_builder()
            .timeout_connect(Some(Duration::from_secs(15)))
            .timeout_recv_response(Some(Duration::from_secs(30)))
            // answers like 400 or 404 are read as answers, not thrown as errors (sign-in needs them)
            .http_status_as_error(false)
            .user_agent("launcher-made-with-applelauncher/1.0")
            .build()
            .into()
    })
}

fn text_of(mut res: http::Response<ureq::Body>) -> R<(u16, String)> {
    let status = res.status().as_u16();
    let mut s = String::new();
    res.body_mut().as_reader().read_to_string(&mut s).map_err(|e| e.to_string())?;
    Ok((status, s))
}

fn parse(s: &str) -> Value {
    serde_json::from_str(s).unwrap_or(Value::Null)
}

/// GET a JSON document; anything but 200 is an error.
pub fn get_json(url: &str) -> R<Value> {
    let res = agent().get(url).call().map_err(|e| format!("Нет связи с {}: {e}", host(url)))?;
    let (status, body) = text_of(res)?;
    if status != 200 {
        return Err(format!("{} ответил {status}", host(url)));
    }
    serde_json::from_str(&body).map_err(|e| e.to_string())
}

/// GET with a bearer token; returns the status and the JSON answer.
pub fn get_auth(url: &str, token: &str) -> R<(u16, Value)> {
    let res = agent().get(url).header("Authorization", &format!("Bearer {token}")).call().map_err(|e| e.to_string())?;
    let (s, b) = text_of(res)?;
    Ok((s, parse(&b)))
}

pub fn post_form(url: &str, form: &[(&str, &str)]) -> R<(u16, Value)> {
    let res = agent().post(url).send_form(form.iter().copied()).map_err(|e| e.to_string())?;
    let (s, b) = text_of(res)?;
    Ok((s, parse(&b)))
}

pub fn post_json(url: &str, body: &Value) -> R<(u16, Value)> {
    let res = agent().post(url).header("Accept", "application/json").send_json(body).map_err(|e| e.to_string())?;
    let (s, b) = text_of(res)?;
    Ok((s, parse(&b)))
}

fn host(url: &str) -> &str {
    url.split("://").nth(1).and_then(|r| r.split('/').next()).unwrap_or(url)
}

pub fn sha1_file(path: &Path) -> Option<String> {
    let mut f = fs::File::open(path).ok()?;
    let mut h = Sha1::new();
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

/// One file to have on disk.
#[derive(Clone)]
pub struct Job {
    pub url: String,
    pub path: PathBuf,
    pub sha1: Option<String>,
}

/// Whether a file is already there and whole.
fn ready(job: &Job) -> bool {
    match &job.sha1 {
        Some(s) => job.path.exists() && sha1_file(&job.path).as_deref() == Some(s.as_str()),
        None => job.path.exists(),
    }
}

/// Download one file (into a temporary name first, so a broken download never looks finished).
pub fn download(job: &Job) -> R<()> {
    if ready(job) {
        return Ok(());
    }
    if let Some(dir) = job.path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    // the whole name plus .part: java.exe and java.dll must not share one temporary file
    let mut tmp = job.path.clone().into_os_string();
    tmp.push(".part");
    let tmp = PathBuf::from(tmp);
    let mut last = String::new();
    for _ in 0..3 {
        match fetch_to(&job.url, &tmp) {
            Ok(()) => {
                if let Some(want) = &job.sha1 {
                    if sha1_file(&tmp).as_deref() != Some(want.as_str()) {
                        last = format!("файл повреждён: {}", job.url);
                        continue;
                    }
                }
                fs::rename(&tmp, &job.path).map_err(|e| e.to_string())?;
                return Ok(());
            }
            Err(e) => last = e,
        }
    }
    let _ = fs::remove_file(&tmp);
    Err(format!("Не скачалось: {last}"))
}

fn fetch_to(url: &str, path: &Path) -> R<()> {
    let mut res = agent().get(url).call().map_err(|e| e.to_string())?;
    if res.status().as_u16() != 200 {
        return Err(format!("{} ответил {}", host(url), res.status().as_u16()));
    }
    let mut out = fs::File::create(path).map_err(|e| e.to_string())?;
    let mut reader = res.body_mut().as_reader();
    std::io::copy(&mut reader, &mut out).map_err(|e| e.to_string())?;
    out.flush().map_err(|e| e.to_string())
}

/// Download many files with several threads at once, reporting how many are done.
pub fn download_all(jobs: Vec<Job>, progress: &(dyn Fn(usize, usize) + Sync)) -> R<()> {
    let total = jobs.len();
    let queue = Arc::new(Mutex::new(jobs));
    let done = AtomicUsize::new(0);
    let failed: Mutex<Option<String>> = Mutex::new(None);
    std::thread::scope(|s| {
        for _ in 0..16 {
            s.spawn(|| loop {
                if failed.lock().unwrap().is_some() {
                    return;
                }
                let job = queue.lock().unwrap().pop();
                let Some(job) = job else { return };
                if let Err(e) = download(&job) {
                    *failed.lock().unwrap() = Some(e);
                    return;
                }
                let n = done.fetch_add(1, Ordering::Relaxed) + 1;
                if n % 8 == 0 || n == total {
                    progress(n, total);
                }
            });
        }
    });
    match failed.into_inner().unwrap() {
        Some(e) => Err(e),
        None => Ok(()),
    }
}
