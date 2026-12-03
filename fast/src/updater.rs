//! Self-update for the portable exe. Only releases tagged `fast-v*` count, so the Electron and Fast lines never mix.
//! The new exe must carry a GitHub sha256 digest; it is verified before it replaces the running one.

use std::path::PathBuf;

use serde_json::Value;

use crate::net::{self, Job, Res};

const REPO: &str = "ssearazer/applelauncher";
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

#[derive(Clone)]
pub struct Update {
    pub version: String,
    pub url: String,
    pub sha256: String,
}

fn parts(v: &str) -> Vec<u32> {
    v.split(|c: char| !c.is_ascii_digit()).filter(|x| !x.is_empty()).take(3).map(|x| x.parse().unwrap_or(0)).collect()
}

pub fn newer(a: &str, b: &str) -> bool {
    let (x, y) = (parts(a), parts(b));
    for i in 0..3 {
        let d = x.get(i).copied().unwrap_or(0) as i64 - y.get(i).copied().unwrap_or(0) as i64;
        if d != 0 {
            return d > 0;
        }
    }
    false
}

fn asset_ok(name: &str) -> bool {
    let n = name.to_lowercase();
    n.starts_with("applelauncher-fast") && if cfg!(windows) { n.ends_with(".exe") } else { n.contains("linux") && !n.ends_with(".sha256") }
}

pub fn check() -> Res<Option<Update>> {
    let list: Vec<Value> = net::get_json_h(&format!("https://api.github.com/repos/{REPO}/releases?per_page=20"), &[("Accept", "application/vnd.github+json")])?;
    let mut best: Option<Update> = None;
    for r in &list {
        if r["draft"].as_bool() == Some(true) {
            continue;
        }
        let Some(ver) = r["tag_name"].as_str().and_then(|t| t.strip_prefix("fast-v")) else { continue };
        if !newer(ver, VERSION) || best.as_ref().is_some_and(|b| !newer(ver, &b.version)) {
            continue;
        }
        let Some(a) = r["assets"].as_array().into_iter().flatten().find(|a| asset_ok(a["name"].as_str().unwrap_or(""))) else { continue };
        let url = a["browser_download_url"].as_str().unwrap_or_default();
        let sha = a["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")).unwrap_or_default().to_lowercase();
        if !url.starts_with(&format!("https://github.com/{REPO}/releases/download/")) || sha.len() != 64 {
            continue;
        }
        best = Some(Update { version: ver.into(), url: url.into(), sha256: sha });
    }
    Ok(best)
}

fn old_path(exe: &std::path::Path) -> PathBuf {
    exe.with_extension("old")
}

/// Removes the previous exe left after an update.
pub fn cleanup() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = std::fs::remove_file(old_path(&exe));
    }
}

/// Downloads, verifies and swaps the exe, then starts the new one. The caller exits right after.
pub fn install(u: &Update, prog: &net::Progress) -> Res<()> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let new = exe.with_extension("new");
    prog.reset(1, 0);
    net::download(&Job::new(&u.url, &new, None, None), Some(prog))?;
    if net::sha256_file(&new).as_deref() != Some(u.sha256.as_str()) {
        let _ = std::fs::remove_file(&new);
        return Err("Контрольная сумма обновления не совпала: обновление отменено".into());
    }
    let old = old_path(&exe);
    let _ = std::fs::remove_file(&old);
    // a running exe can be renamed on Windows, but not overwritten
    std::fs::rename(&exe, &old).map_err(|e| format!("Не удалось заменить файл: {e}"))?;
    if let Err(e) = std::fs::rename(&new, &exe) {
        let _ = std::fs::rename(&old, &exe);
        return Err(format!("Не удалось заменить файл: {e}"));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&exe, std::fs::Permissions::from_mode(0o755));
    }
    std::process::Command::new(&exe).spawn().map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    fn versions() {
        assert!(super::newer("1.0.1", "1.0.0"));
        assert!(super::newer("1.1", "1.0.9"));
        assert!(!super::newer("1.0.0", "1.0.0"));
    }
}
