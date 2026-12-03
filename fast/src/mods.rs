//! Mods from Modrinth: search, install with required dependencies, identify installed jars by hash, toggle and remove.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use crate::net::{self, Job, Res};
use crate::store::Instance;

const API: &str = "https://api.modrinth.com/v2";

#[derive(Clone)]
pub struct Hit {
    pub id: String,
    pub title: String,
    pub description: String,
    pub downloads: u64,
    pub author: String,
}

#[derive(Clone)]
pub struct ModFile {
    pub file: String,
    pub enabled: bool,
    pub size: u64,
    pub title: Option<String>,
    pub version: Option<String>,
    pub project: Option<String>,
}

fn loaders(inst: &Instance) -> Vec<&str> {
    match inst.loader.as_str() {
        "quilt" => vec!["quilt", "fabric"],
        l => vec![l],
    }
}

pub fn mods_dir(game_dir: &Path) -> PathBuf {
    game_dir.join("mods")
}

pub fn search(inst: &Instance, query: &str) -> Res<Vec<Hit>> {
    let ls: Vec<String> = loaders(inst).iter().map(|l| format!("categories:{l}")).collect();
    let facets = json!([["project_type:mod"], ls, [format!("versions:{}", inst.minecraft)]]).to_string();
    let url = format!("{API}/search?query={}&facets={}&limit=40&index={}", net::enc(query), net::enc(&facets), if query.trim().is_empty() { "downloads" } else { "relevance" });
    let v: Value = net::get_json(&url)?;
    Ok(v["hits"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|h| Hit {
            id: h["project_id"].as_str().unwrap_or_default().into(),
            title: h["title"].as_str().unwrap_or_default().into(),
            description: h["description"].as_str().unwrap_or_default().into(),
            downloads: h["downloads"].as_u64().unwrap_or(0),
            author: h["author"].as_str().unwrap_or_default().into(),
        })
        .collect())
}

fn best_version(inst: &Instance, project: &str) -> Res<Option<Value>> {
    let url = format!(
        "{API}/project/{}/version?loaders={}&game_versions={}",
        net::enc(project),
        net::enc(&json!(loaders(inst)).to_string()),
        net::enc(&json!([inst.minecraft]).to_string())
    );
    let list: Vec<Value> = net::get_json(&url)?;
    // releases first, then whatever is newest
    Ok(list.iter().find(|v| v["version_type"] == "release").or(list.first()).cloned())
}

/// Installs the newest compatible version of `project` and its required dependencies. Returns installed titles.
pub fn install(inst: &Instance, game_dir: &Path, project: &str) -> Res<Vec<String>> {
    let dir = mods_dir(game_dir);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut have: HashSet<String> = identify(game_dir).into_iter().filter_map(|m| m.project).collect();
    let mut queue = vec![project.to_string()];
    let mut out = vec![];
    while let Some(p) = queue.pop() {
        if !have.insert(p.clone()) {
            continue;
        }
        let Some(v) = best_version(inst, &p)? else {
            if p == project {
                return Err("У мода нет версии для этой сборки".into());
            }
            continue;
        };
        let files = v["files"].as_array().cloned().unwrap_or_default();
        let f = files.iter().find(|f| f["primary"].as_bool() == Some(true)).or(files.first()).ok_or("У версии мода нет файла")?;
        let name = f["filename"].as_str().unwrap_or_default();
        if name.is_empty() || name.contains(['/', '\\']) || name.contains("..") {
            return Err("Недопустимое имя файла мода".into());
        }
        net::download(&Job::new(f["url"].as_str().unwrap_or_default(), dir.join(name), f["hashes"]["sha1"].as_str(), f["size"].as_u64()), None)?;
        out.push(v["name"].as_str().unwrap_or(name).to_string());
        for d in v["dependencies"].as_array().into_iter().flatten() {
            if d["dependency_type"] == "required" {
                if let Some(id) = d["project_id"].as_str() {
                    queue.push(id.into());
                }
            }
        }
    }
    Ok(out)
}

/// Lists jars in mods/ and asks Modrinth what they are (by sha1). Offline, only file names are shown.
pub fn identify(game_dir: &Path) -> Vec<ModFile> {
    let dir = mods_dir(game_dir);
    let mut files: Vec<(String, PathBuf, u64)> = fs::read_dir(&dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let n = e.file_name().to_string_lossy().into_owned();
            (n.ends_with(".jar") || n.ends_with(".jar.disabled")).then(|| (n, e.path(), e.metadata().map(|m| m.len()).unwrap_or(0)))
        })
        .collect();
    files.sort_by_key(|f| f.0.to_lowercase());
    let hashes: Vec<(String, String)> = files.iter().filter_map(|(n, p, _)| net::sha1_file(p).map(|h| (n.clone(), h))).collect();
    let mut by_hash: HashMap<String, (String, String)> = HashMap::new();
    let mut titles: HashMap<String, String> = HashMap::new();
    if !hashes.is_empty() {
        let body = json!({"hashes": hashes.iter().map(|h| &h.1).collect::<Vec<_>>(), "algorithm": "sha1"});
        if let Ok(v) = net::post::<Value>(&format!("{API}/version_files"), Some(&body), None, &[]) {
            if let Some(m) = v.as_object() {
                for (h, ver) in m {
                    by_hash.insert(h.clone(), (ver["project_id"].as_str().unwrap_or_default().into(), ver["version_number"].as_str().unwrap_or_default().into()));
                }
            }
            let ids: Vec<&String> = by_hash.values().map(|x| &x.0).collect::<HashSet<_>>().into_iter().collect();
            if !ids.is_empty() {
                if let Ok(projects) = net::get_json::<Vec<Value>>(&format!("{API}/projects?ids={}", net::enc(&json!(ids).to_string()))) {
                    for p in projects {
                        titles.insert(p["id"].as_str().unwrap_or_default().into(), p["title"].as_str().unwrap_or_default().into());
                    }
                }
            }
        }
    }
    let hash_of: HashMap<&String, &String> = hashes.iter().map(|(n, h)| (n, h)).collect();
    files
        .into_iter()
        .map(|(file, _, size)| {
            let meta = hash_of.get(&file).and_then(|h| by_hash.get(*h));
            ModFile {
                enabled: file.ends_with(".jar"),
                title: meta.and_then(|m| titles.get(&m.0).cloned()),
                version: meta.map(|m| m.1.clone()),
                project: meta.map(|m| m.0.clone()),
                file,
                size,
            }
        })
        .collect()
}

fn checked(game_dir: &Path, file: &str) -> Res<PathBuf> {
    if file.contains(['/', '\\']) || file.contains("..") {
        return Err("Недопустимое имя файла".into());
    }
    let p = mods_dir(game_dir).join(file);
    if p.exists() { Ok(p) } else { Err("Файл мода не найден".into()) }
}

pub fn toggle(game_dir: &Path, file: &str) -> Res<()> {
    let p = checked(game_dir, file)?;
    let to = match file.strip_suffix(".disabled") {
        Some(base) => p.with_file_name(base),
        None => p.with_file_name(format!("{file}.disabled")),
    };
    fs::rename(p, to).map_err(|e| e.to_string())
}

pub fn remove(game_dir: &Path, file: &str) -> Res<()> {
    fs::remove_file(checked(game_dir, file)?).map_err(|e| e.to_string())
}

#[cfg(test)]
mod smoke {
    /// Real Modrinth + server ping. `cargo test --release -- --ignored net_smoke --nocapture`
    #[test]
    #[ignore]
    fn net_smoke() {
        let inst = Instance { id: "t".into(), name: "t".into(), minecraft: "1.21.1".into(), loader: "fabric".into(), ..Default::default() };
        let hits = super::search(&inst, "sodium extra").unwrap();
        println!("search: {:?}", hits.iter().take(3).map(|h| &h.title).collect::<Vec<_>>());
        let extra = hits.iter().find(|h| h.title.to_lowercase().contains("sodium extra")).expect("sodium extra");
        let dir = std::env::temp_dir().join(format!("al-mods-{}", crate::store::random_hex(4)));
        let got = super::install(&inst, &dir, &extra.id).unwrap();
        println!("installed: {got:?}");
        assert!(got.len() >= 2, "a required dependency (Sodium) was not installed");
        let list = super::identify(&dir);
        println!("identified: {:?}", list.iter().map(|m| (&m.file, &m.title)).collect::<Vec<_>>());
        assert!(list.iter().all(|m| m.title.is_some()));
        super::toggle(&dir, &list[0].file).unwrap();
        assert!(!super::identify(&dir).iter().find(|m| m.file.starts_with(list[0].file.as_str())).unwrap().enabled);
        let _ = std::fs::remove_dir_all(dir);
        for a in ["mc.hypixel.net", "play.cubecraft.net"] {
            let s = crate::servers::ping(a);
            println!("{a}: online={} {}/{} {}ms {:?} {}", s.online, s.players.0, s.players.1, s.ping, s.version, s.error);
        }
    }
    use crate::store::Instance;
}
