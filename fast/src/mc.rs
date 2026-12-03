//! Minecraft: version manifests, inheritance, libraries, natives, assets, Java runtimes, loaders and the launch command.
//! Folder layout is the standard one (versions/, libraries/, assets/, runtime/), shared with the Electron launcher.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{Value, json};

use crate::net::{self, Job, Progress, Res};
use crate::store::{Instance, Settings};

pub const OS: &str = if cfg!(windows) { "windows" } else if cfg!(target_os = "macos") { "osx" } else { "linux" };
const CP_SEP: &str = if cfg!(windows) { ";" } else { ":" };
const THREADS: usize = 16;

/// Status lines for the UI: (text, has byte progress).
pub type Status<'a> = &'a dyn Fn(String);

/* ---------- catalog ---------- */

#[derive(Clone)]
pub struct McVersion {
    pub id: String,
    pub kind: String,
    pub url: String,
    pub sha1: String,
}

pub fn version_list() -> Res<Vec<McVersion>> {
    let v: Value = net::get_json("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json")?;
    Ok(v["versions"]
        .as_array()
        .map(|a| {
            a.iter()
                .map(|x| McVersion {
                    id: js(&x["id"]),
                    kind: js(&x["type"]),
                    url: js(&x["url"]),
                    sha1: js(&x["sha1"]),
                })
                .collect()
        })
        .unwrap_or_default())
}

fn js(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_string()
}

/// NeoForge versions encode the game version: 21.1.x → 1.21.1, 20.4.x → 1.20.4, 26.1.x → 26.1
pub fn neoforge_matches(neo: &str, mc: &str) -> bool {
    let mut p = neo.split('.');
    let (a, b) = (p.next().unwrap_or(""), p.next().unwrap_or(""));
    if a.parse::<u32>().unwrap_or(0) >= 26 {
        let want = if b == "0" { a.to_string() } else { format!("{a}.{b}") };
        return mc == want || mc.starts_with(&format!("{a}.{b}."));
    }
    mc == if b == "0" { format!("1.{a}") } else { format!("1.{a}.{b}") }
}

/// Loader versions for a game version, newest first.
pub fn loader_versions(loader: &str, mc: &str) -> Res<Vec<String>> {
    Ok(match loader {
        "fabric" => {
            let v: Vec<Value> = net::get_json(&format!("https://meta.fabricmc.net/v2/versions/loader/{}", net::enc(mc)))?;
            v.iter().map(|x| js(&x["loader"]["version"])).collect()
        }
        "quilt" => {
            let v: Vec<Value> = net::get_json(&format!("https://meta.quiltmc.org/v3/versions/loader/{}", net::enc(mc)))?;
            v.iter().map(|x| js(&x["loader"]["version"])).collect()
        }
        "forge" => {
            let v: HashMap<String, Vec<String>> = net::get_json("https://files.minecraftforge.net/net/minecraftforge/forge/maven-metadata.json")?;
            let prefix = format!("{mc}-");
            let mut list: Vec<String> = v.get(mc).cloned().unwrap_or_default().into_iter().map(|f| f.strip_prefix(&prefix).unwrap_or(&f).to_string()).collect();
            list.reverse();
            list
        }
        "neoforge" => {
            let v: Value = net::get_json("https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge")?;
            let mut list: Vec<String> = v["versions"].as_array().map(|a| a.iter().map(js).filter(|x| neoforge_matches(x, mc)).collect()).unwrap_or_default();
            list.reverse();
            list
        }
        _ => vec![],
    })
}

/* ---------- version json ---------- */

fn version_json_path(root: &Path, id: &str) -> PathBuf {
    root.join("versions").join(id).join(format!("{id}.json"))
}

fn read_version(root: &Path, id: &str) -> Res<Value> {
    let p = version_json_path(root, id);
    let bytes = fs::read(&p).map_err(|_| format!("Версия {id} не установлена"))?;
    serde_json::from_slice(&bytes).map_err(|e| format!("{}: {e}", p.display()))
}

/// The game coordinate without version: group:artifact[:classifier], used to let a child override a parent library.
fn lib_key(name: &str) -> String {
    let parts: Vec<&str> = name.split('@').next().unwrap_or("").split(':').collect();
    match parts.len() {
        0..=2 => name.to_string(),
        3 => format!("{}:{}", parts[0], parts[1]),
        _ => format!("{}:{}:{}", parts[0], parts[1], parts[3]),
    }
}

/// A version with all its parents folded in (Fabric/Forge inherit from vanilla).
pub struct Resolved {
    pub id: String,
    pub json: Value,
    /// id of the vanilla version at the bottom of the chain: its jar is the game
    pub jar: String,
}

pub fn resolve(root: &Path, id: &str) -> Res<Resolved> {
    let mut chain = vec![read_version(root, id)?];
    while let Some(parent) = chain.last().unwrap()["inheritsFrom"].as_str().map(str::to_string) {
        if chain.len() > 8 {
            return Err("Слишком длинная цепочка наследования версий".into());
        }
        chain.push(read_version(root, &parent)?);
    }
    let base = chain.last().unwrap();
    let jar = base["jar"].as_str().map(str::to_string).unwrap_or_else(|| js(&base["id"]));
    // fold from the vanilla base up to the child
    let mut merged = chain.pop().unwrap();
    while let Some(child) = chain.pop() {
        let mut libs: Vec<Value> = child["libraries"].as_array().cloned().unwrap_or_default();
        let seen: HashSet<String> = libs.iter().map(|l| lib_key(l["name"].as_str().unwrap_or(""))).collect();
        for l in merged["libraries"].as_array().cloned().unwrap_or_default() {
            if !seen.contains(&lib_key(l["name"].as_str().unwrap_or(""))) {
                libs.push(l);
            }
        }
        let mut args = merged["arguments"].clone();
        if let Some(ca) = child["arguments"].as_object() {
            for k in ["game", "jvm"] {
                let mut list = args[k].as_array().cloned().unwrap_or_default();
                list.extend(ca.get(k).and_then(|v| v.as_array()).cloned().unwrap_or_default());
                if args.is_null() {
                    args = json!({});
                }
                args[k] = Value::Array(list);
            }
        }
        let mut next = merged.clone();
        if let (Some(n), Some(c)) = (next.as_object_mut(), child.as_object()) {
            for (k, v) in c {
                if k != "libraries" && k != "arguments" && k != "inheritsFrom" {
                    n.insert(k.clone(), v.clone());
                }
            }
        }
        next["libraries"] = Value::Array(libs);
        if !args.is_null() {
            next["arguments"] = args;
        }
        merged = next;
    }
    Ok(Resolved { id: id.to_string(), json: merged, jar })
}

/* ---------- rules ---------- */

fn arch_ok(a: &str) -> bool {
    match a {
        "x86" => cfg!(target_arch = "x86"),
        "arm64" | "aarch64" => cfg!(target_arch = "aarch64"),
        _ => true,
    }
}

/// Mojang rule list: the last matching rule wins; no rules means allowed.
fn rules_allow(rules: &Value, features: &HashSet<&str>) -> bool {
    let Some(list) = rules.as_array() else { return true };
    let mut allowed = false;
    for r in list {
        let mut matches = true;
        if let Some(os) = r.get("os") {
            if let Some(n) = os["name"].as_str() {
                matches &= n == OS;
            }
            if let Some(a) = os["arch"].as_str() {
                matches &= arch_ok(a);
            }
        }
        if let Some(f) = r.get("features").and_then(|f| f.as_object()) {
            for (k, v) in f {
                matches &= v.as_bool().unwrap_or(false) == features.contains(k.as_str());
            }
        }
        if matches {
            allowed = r["action"].as_str() == Some("allow");
        }
    }
    allowed
}

/* ---------- libraries ---------- */

/// "group:artifact:version[:classifier][@ext]" → maven path
pub fn maven_path(name: &str) -> Option<String> {
    let (coords, ext) = match name.split_once('@') {
        Some((c, e)) => (c, e),
        None => (name, "jar"),
    };
    let p: Vec<&str> = coords.split(':').collect();
    if p.len() < 3 {
        return None;
    }
    let file = match p.get(3) {
        Some(c) => format!("{}-{}-{}.{ext}", p[1], p[2], c),
        None => format!("{}-{}.{ext}", p[1], p[2]),
    };
    Some(format!("{}/{}/{}/{file}", p[0].replace('.', "/"), p[1], p[2]))
}

struct Libs {
    classpath: Vec<PathBuf>,
    natives: Vec<(PathBuf, Vec<String>)>,
    jobs: Vec<Job>,
}

fn collect_libs(root: &Path, v: &Value, features: &HashSet<&str>) -> Libs {
    let lib_dir = root.join("libraries");
    let mut out = Libs { classpath: vec![], natives: vec![], jobs: vec![] };
    let mut seen = HashSet::new();
    for l in v["libraries"].as_array().into_iter().flatten() {
        if !rules_allow(&l["rules"], features) {
            continue;
        }
        let name = l["name"].as_str().unwrap_or("");
        // old style natives: a classifier per OS, extracted before launch
        if let Some(cls) = l["natives"][OS].as_str() {
            let cls = cls.replace("${arch}", if cfg!(target_pointer_width = "64") { "64" } else { "32" });
            let d = &l["downloads"]["classifiers"][&cls];
            let rel = d["path"].as_str().map(str::to_string).or_else(|| maven_path(&format!("{name}:{cls}")));
            if let Some(rel) = rel {
                let path = lib_dir.join(&rel);
                let url = d["url"].as_str().map(str::to_string).unwrap_or_else(|| format!("{}{rel}", l["url"].as_str().unwrap_or("https://libraries.minecraft.net/")));
                if !url.is_empty() {
                    out.jobs.push(Job::new(url, &path, d["sha1"].as_str(), d["size"].as_u64()));
                }
                let exclude = l["extract"]["exclude"].as_array().map(|a| a.iter().map(js).collect()).unwrap_or_default();
                out.natives.push((path, exclude));
            }
            if l["downloads"]["artifact"].is_null() {
                continue;
            }
        }
        if !seen.insert(lib_key(name)) {
            continue;
        }
        let a = &l["downloads"]["artifact"];
        let rel = a["path"].as_str().map(str::to_string).or_else(|| maven_path(name));
        let Some(rel) = rel else { continue };
        let path = lib_dir.join(&rel);
        let url = if a.is_object() {
            js(&a["url"])
        } else {
            let base = l["url"].as_str().unwrap_or("https://libraries.minecraft.net/");
            format!("{}/{rel}", base.trim_end_matches('/'))
        };
        // Forge writes some libraries itself (empty url): they are only put on the classpath
        if url.starts_with("https://") {
            out.jobs.push(Job::new(url, &path, a["sha1"].as_str().or(l["sha1"].as_str()), a["size"].as_u64().or(l["size"].as_u64())));
        }
        out.classpath.push(path);
    }
    out
}

fn extract_natives(natives: &[(PathBuf, Vec<String>)], dir: &Path) -> Res<()> {
    let marker = dir.join(".applelauncher-natives");
    let want: String = natives.iter().map(|(p, _)| p.to_string_lossy().into_owned()).collect::<Vec<_>>().join("\n");
    if fs::read_to_string(&marker).ok().as_deref() == Some(want.as_str()) {
        return Ok(());
    }
    let _ = fs::remove_dir_all(dir);
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    for (jar, exclude) in natives {
        let f = fs::File::open(jar).map_err(|e| format!("{}: {e}", jar.display()))?;
        let mut z = zip::ZipArchive::new(f).map_err(|e| format!("{}: {e}", jar.display()))?;
        for i in 0..z.len() {
            let mut entry = z.by_index(i).map_err(|e| e.to_string())?;
            let name = entry.name().map(|n| n.to_string()).unwrap_or_default();
            if entry.is_dir() || name.starts_with("META-INF") || exclude.iter().any(|x| name.starts_with(x.as_str())) {
                continue;
            }
            let Some(rel) = entry.enclosed_name() else { continue };
            let out = dir.join(rel);
            if let Some(p) = out.parent() {
                fs::create_dir_all(p).map_err(|e| e.to_string())?;
            }
            let mut buf = Vec::with_capacity(entry.size() as usize);
            entry.read_to_end(&mut buf).map_err(|e| e.to_string())?;
            fs::write(&out, buf).map_err(|e| e.to_string())?;
        }
    }
    let _ = fs::write(marker, want);
    Ok(())
}

/* ---------- assets ---------- */

struct Assets {
    jobs: Vec<Job>,
    /// legacy versions read assets from a flat folder: (object path, name)
    copies: Vec<(PathBuf, String)>,
    virtual_dir: Option<PathBuf>,
    resources: bool,
    index_id: String,
}

fn collect_assets(root: &Path, v: &Value) -> Res<Assets> {
    let ai = &v["assetIndex"];
    let id = ai["id"].as_str().or(v["assets"].as_str()).unwrap_or("legacy").to_string();
    let index_path = root.join("assets").join("indexes").join(format!("{id}.json"));
    let job = Job::new(js(&ai["url"]), &index_path, ai["sha1"].as_str(), ai["size"].as_u64());
    if !job.is_ok(true) {
        if job.url.is_empty() {
            return Err("В версии нет списка ресурсов".into());
        }
        net::download(&job, None)?;
    }
    let index: Value = serde_json::from_slice(&fs::read(&index_path).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let objects = root.join("assets").join("objects");
    let is_virtual = index["virtual"].as_bool().unwrap_or(false);
    let resources = index["map_to_resources"].as_bool().unwrap_or(false);
    let mut out = Assets { jobs: vec![], copies: vec![], virtual_dir: None, resources, index_id: id.clone() };
    let mut seen = HashSet::new();
    if let Some(map) = index["objects"].as_object() {
        for (name, o) in map {
            let hash = js(&o["hash"]);
            if hash.len() < 2 {
                continue;
            }
            let path = objects.join(&hash[..2]).join(&hash);
            if is_virtual || resources {
                out.copies.push((path.clone(), name.clone()));
            }
            if seen.insert(hash.clone()) {
                out.jobs.push(Job::new(format!("https://resources.download.minecraft.net/{}/{hash}", &hash[..2]), path, Some(&hash), o["size"].as_u64()));
            }
        }
    }
    if is_virtual {
        out.virtual_dir = Some(root.join("assets").join("virtual").join(&id));
    }
    Ok(out)
}

fn place_legacy_assets(a: &Assets, game_dir: &Path) {
    let target = if let Some(v) = &a.virtual_dir {
        v.clone()
    } else if a.resources {
        game_dir.join("resources")
    } else {
        return;
    };
    for (src, name) in &a.copies {
        let dst = target.join(name);
        if !dst.exists() {
            if let Some(p) = dst.parent() {
                let _ = fs::create_dir_all(p);
            }
            let _ = fs::copy(src, &dst);
        }
    }
}

/* ---------- java ---------- */

fn runtime_platform() -> Option<&'static str> {
    match (OS, std::env::consts::ARCH) {
        ("windows", "x86_64") => Some("windows-x64"),
        ("windows", "aarch64") => Some("windows-arm64"),
        ("windows", "x86") => Some("windows-x86"),
        ("linux", "x86_64") => Some("linux"),
        ("linux", "x86") => Some("linux-i386"),
        ("osx", "aarch64") => Some("mac-os-arm64"),
        ("osx", _) => Some("mac-os"),
        _ => None,
    }
}

pub fn java_exe(dir: &Path) -> PathBuf {
    if cfg!(windows) {
        dir.join("bin").join("javaw.exe")
    } else if cfg!(target_os = "macos") {
        dir.join("jre.bundle/Contents/Home/bin/java")
    } else {
        dir.join("bin").join("java")
    }
}

/// Mojang ships the exact runtime each version expects (runtime/<component>), the same folder the Electron launcher uses.
fn ensure_java(root: &Path, v: &Value, custom: &str, status: Status, prog: &Progress) -> Res<PathBuf> {
    if !custom.trim().is_empty() {
        let p = PathBuf::from(custom.trim());
        return if p.exists() { Ok(p) } else { Err(format!("Java не найдена: {}", p.display())) };
    }
    let component = v["javaVersion"]["component"].as_str().unwrap_or("jre-legacy").to_string();
    let major = v["javaVersion"]["majorVersion"].as_u64().unwrap_or(8);
    let dir = root.join("runtime").join(&component);
    let exe = java_exe(&dir);
    let marker = dir.join(".applelauncher-complete");
    if exe.exists() && (marker.exists() || dir.join("release").exists()) {
        return Ok(exe);
    }
    let platform = runtime_platform().ok_or("Mojang не публикует Java для этой системы. Укажите путь к Java в настройках")?;
    status(format!("Java {major}"));
    let all: Value = net::get_json("https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json")?;
    let target = &all[platform][&component][0];
    let url = target["manifest"]["url"].as_str().ok_or_else(|| format!("Mojang не публикует Java «{component}» для {platform}"))?;
    let manifest: Value = net::get_json(url)?;
    let mut jobs = vec![];
    let mut links = vec![];
    for (rel, f) in manifest["files"].as_object().into_iter().flatten() {
        let path = dir.join(rel);
        match f["type"].as_str() {
            Some("directory") => {
                let _ = fs::create_dir_all(&path);
            }
            Some("file") => {
                let raw = &f["downloads"]["raw"];
                let mut j = Job::new(js(&raw["url"]), path, raw["sha1"].as_str(), raw["size"].as_u64());
                j.executable = f["executable"].as_bool().unwrap_or(false);
                jobs.push(j);
            }
            Some("link") => links.push((path, js(&f["target"]))),
            _ => {}
        }
    }
    net::download_all(jobs, THREADS, false, prog)?;
    #[cfg(unix)]
    for (p, t) in links {
        let _ = std::os::unix::fs::symlink(t, p);
    }
    #[cfg(not(unix))]
    drop(links);
    let _ = fs::write(marker, "ok");
    Ok(exe)
}

/* ---------- installing a profile ---------- */

fn install_vanilla(root: &Path, mc: &str) -> Res<()> {
    let p = version_json_path(root, mc);
    if p.exists() {
        return Ok(());
    }
    let list = version_list()?;
    let m = list.iter().find(|v| v.id == mc).ok_or_else(|| format!("Версия {mc} не найдена в каталоге Mojang"))?;
    net::download(&Job::new(&m.url, &p, Some(&m.sha1), None), None)
}

fn write_profile_json(root: &Path, url: &str) -> Res<String> {
    let v: Value = net::get_json(url)?;
    let id = js(&v["id"]);
    if id.is_empty() || id.contains(['/', '\\']) || id.contains("..") {
        return Err("Неверный ответ сервера загрузчика".into());
    }
    let p = version_json_path(root, &id);
    fs::create_dir_all(p.parent().unwrap()).map_err(|e| e.to_string())?;
    fs::write(&p, serde_json::to_vec_pretty(&v).unwrap()).map_err(|e| e.to_string())?;
    Ok(id)
}

/// Forge and NeoForge ship an installer that patches the game; it runs headless with the game's own Java.
fn run_forge_installer(root: &Path, java: &Path, url: &str, prog: &Progress) -> Res<String> {
    let tmp = std::env::temp_dir().join("applelauncher-fast");
    fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let jar = tmp.join(url.rsplit('/').next().unwrap_or("installer.jar"));
    net::download(&Job::new(url, &jar, None, None), Some(prog))?;
    // the id the installer will create is in its version.json
    let id = (|| {
        let mut z = zip::ZipArchive::new(fs::File::open(&jar).ok()?).ok()?;
        let mut e = z.by_name("version.json").ok()?;
        let mut t = String::new();
        e.read_to_string(&mut t).ok()?;
        serde_json::from_str::<Value>(&t).ok()?["id"].as_str().map(str::to_string)
    })()
    .ok_or("Установщик загрузчика повреждён")?;
    let profiles = root.join("launcher_profiles.json");
    if !profiles.exists() {
        let _ = fs::write(&profiles, r#"{"profiles":{}}"#);
    }
    // the console java is needed for the installer's output; javaw would also work but prints nothing
    let mut cmd = Command::new(java);
    cmd.arg("-jar").arg(&jar).arg("--installClient").arg(root).current_dir(&tmp).stdout(Stdio::piped()).stderr(Stdio::piped());
    no_window(&mut cmd);
    let out = cmd.output().map_err(|e| format!("Не удалось запустить установщик: {e}"))?;
    let _ = fs::remove_file(&jar);
    if !version_json_path(root, &id).exists() {
        let text = String::from_utf8_lossy(&out.stdout).lines().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join("\n");
        return Err(format!("Установщик загрузчика завершился с ошибкой.\n{text}"));
    }
    Ok(id)
}

pub fn no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

pub struct Prepared {
    pub version: Resolved,
    pub java: PathBuf,
    pub classpath: Vec<PathBuf>,
    pub natives_dir: PathBuf,
    pub assets_index: String,
    pub game_assets: PathBuf,
    pub log_config: Option<(PathBuf, String)>,
}

/// Installs or re-checks everything a profile needs. `deep` re-hashes every file (the "verify files" action).
pub fn prepare(s: &Settings, inst: &Instance, status: Status, prog: &Progress, deep: bool) -> Res<(Prepared, Option<String>)> {
    let root = s.game_root();
    fs::create_dir_all(&root).map_err(|e| format!("{}: {e}", root.display()))?;
    status(format!("Minecraft {}", inst.minecraft));
    install_vanilla(&root, &inst.minecraft)?;
    let base = resolve(&root, &inst.minecraft)?;
    let java = ensure_java(&root, &base.json, inst.java_path.as_deref().unwrap_or(&s.java_path), status, prog)?;
    if prog.cancelled() {
        return Err("Отменено".into());
    }

    let mut new_version_id = None;
    let version_id = match &inst.version_id {
        Some(v) if version_json_path(&root, v).exists() => v.clone(),
        _ => {
            let lv = inst.loader_version.clone().unwrap_or_default();
            if inst.loader != "vanilla" && lv.is_empty() {
                return Err("Не выбрана версия загрузчика".into());
            }
            status(loader_title(&inst.loader).to_string());
            let id = match inst.loader.as_str() {
                "fabric" => write_profile_json(&root, &format!("https://meta.fabricmc.net/v2/versions/loader/{}/{}/profile/json", net::enc(&inst.minecraft), net::enc(&lv)))?,
                "quilt" => write_profile_json(&root, &format!("https://meta.quiltmc.org/v3/versions/loader/{}/{}/profile/json", net::enc(&inst.minecraft), net::enc(&lv)))?,
                "forge" => {
                    let full = format!("{}-{lv}", inst.minecraft);
                    run_forge_installer(&root, &java, &format!("https://maven.minecraftforge.net/net/minecraftforge/forge/{full}/forge-{full}-installer.jar"), prog)?
                }
                "neoforge" => run_forge_installer(&root, &java, &format!("https://maven.neoforged.net/releases/net/neoforged/neoforge/{lv}/neoforge-{lv}-installer.jar"), prog)?,
                _ => inst.minecraft.clone(),
            };
            new_version_id = Some(id.clone());
            id
        }
    };

    let version = resolve(&root, &version_id)?;
    let v = &version.json;
    status(if deep { "Проверка файлов".into() } else { "Библиотеки и ресурсы".into() });
    let features = HashSet::new();
    let libs = collect_libs(&root, v, &features);
    let assets = collect_assets(&root, v)?;
    let mut jobs = libs.jobs;
    // the game jar
    let jar_path = root.join("versions").join(&version.jar).join(format!("{}.jar", version.jar));
    let client = &v["downloads"]["client"];
    if client.is_object() {
        jobs.push(Job::new(js(&client["url"]), &jar_path, client["sha1"].as_str(), client["size"].as_u64()));
    }
    // log4j configuration (also closes Log4Shell on old versions)
    let mut log_config = None;
    let lc = &v["logging"]["client"];
    if let Some(file) = lc["file"].as_object() {
        let id = file.get("id").and_then(|x| x.as_str()).unwrap_or("client.xml");
        let p = root.join("assets").join("log_configs").join(id);
        jobs.push(Job::new(file.get("url").and_then(|x| x.as_str()).unwrap_or(""), &p, file.get("sha1").and_then(|x| x.as_str()), file.get("size").and_then(|x| x.as_u64())));
        log_config = Some((p, js(&lc["argument"])));
    }
    jobs.extend(assets.jobs.iter().cloned());
    jobs.retain(|j| !j.url.is_empty());
    // flaky routes to the asset CDN: each retry only fetches what is still missing
    let mut attempt = 1;
    loop {
        match net::download_all(jobs.clone(), THREADS, deep, prog) {
            Ok(()) => break,
            Err(e) if attempt < 4 && !prog.cancelled() && !e.contains("Контрольная") => {
                attempt += 1;
                status(format!("Сеть нестабильна, повтор {attempt}/4…"));
                std::thread::sleep(std::time::Duration::from_millis(1500 * attempt as u64));
            }
            Err(e) => return Err(e),
        }
    }

    let natives_dir = root.join("natives").join(&version.id);
    if !libs.natives.is_empty() {
        extract_natives(&libs.natives, &natives_dir)?;
    } else {
        let _ = fs::create_dir_all(&natives_dir);
    }
    // the game jar goes on the classpath under the profile's own version id, like the official launcher does:
    // Forge 1.17+ excludes "${version_name}.jar" from its module layer, a jar named after vanilla clashes with it
    let mut classpath = libs.classpath;
    if version.id != version.jar {
        let own = root.join("versions").join(&version.id).join(format!("{}.jar", version.id));
        let stale = fs::metadata(&own).map(|m| Some(m.len()) != fs::metadata(&jar_path).ok().map(|j| j.len())).unwrap_or(true);
        if stale {
            fs::copy(&jar_path, &own).map_err(|e| format!("{}: {e}", own.display()))?;
        }
        classpath.push(own);
    } else {
        classpath.push(jar_path);
    }
    let game_assets = assets.virtual_dir.clone().unwrap_or_else(|| root.join("assets"));
    let index_id = assets.index_id.clone();
    place_legacy_assets(&assets, &crate::store::instance_dir(s, &inst.id));
    Ok((Prepared { version, java, classpath, natives_dir, assets_index: index_id, game_assets, log_config }, new_version_id))
}

pub fn loader_title(l: &str) -> &'static str {
    match l {
        "fabric" => "Fabric",
        "quilt" => "Quilt",
        "forge" => "Forge",
        "neoforge" => "NeoForge",
        _ => "Vanilla",
    }
}

/* ---------- command line ---------- */

pub struct Auth {
    pub name: String,
    pub uuid: String,
    pub token: String,
    pub offline: bool,
}

pub struct JoinServer {
    pub host: String,
    pub port: Option<u16>,
}

fn split_args(s: &str) -> Vec<String> {
    let mut out = vec![];
    let mut cur = String::new();
    let mut quoted = false;
    let mut any = false;
    for c in s.chars() {
        match c {
            '"' => {
                quoted = !quoted;
                any = true;
            }
            c if c.is_whitespace() && !quoted => {
                if any {
                    out.push(std::mem::take(&mut cur));
                    any = false;
                }
            }
            c => {
                cur.push(c);
                any = true;
            }
        }
    }
    if any {
        out.push(cur);
    }
    out
}

pub fn build_command(s: &Settings, inst: &Instance, p: &Prepared, auth: &Auth, server: Option<&JoinServer>) -> Command {
    let root = s.game_root();
    let game_dir = crate::store::instance_dir(s, &inst.id);
    let v = &p.version.json;
    let modern_args = v["arguments"].is_object();
    let quick_play = v["arguments"]["game"].to_string().contains("quickPlayMultiplayer");
    let mut features: HashSet<&str> = HashSet::from(["has_custom_resolution"]);
    if server.is_some() && quick_play {
        features.insert("is_quick_play_multiplayer");
    }
    let server_text = server.map(|j| match j.port {
        Some(port) => format!("{}:{port}", j.host),
        None => j.host.clone(),
    });
    let cp = p.classpath.iter().filter(|x| x.exists()).map(|x| x.to_string_lossy().into_owned()).collect::<Vec<_>>().join(CP_SEP);
    let vars: HashMap<&str, String> = HashMap::from([
        ("auth_player_name", auth.name.clone()),
        ("version_name", p.version.id.clone()),
        ("game_directory", game_dir.to_string_lossy().into_owned()),
        ("assets_root", root.join("assets").to_string_lossy().into_owned()),
        ("game_assets", p.game_assets.to_string_lossy().into_owned()),
        ("assets_index_name", p.assets_index.clone()),
        ("auth_uuid", auth.uuid.clone()),
        ("auth_access_token", auth.token.clone()),
        ("auth_session", auth.token.clone()),
        ("auth_xuid", "0".into()),
        ("clientid", "0".into()),
        ("user_type", if auth.offline { "legacy".into() } else { "msa".into() }),
        ("user_properties", "{}".into()),
        ("version_type", s_or(&v["type"], "release")),
        ("resolution_width", s.width.to_string()),
        ("resolution_height", s.height.to_string()),
        ("natives_directory", p.natives_dir.to_string_lossy().into_owned()),
        ("launcher_name", "AppleLauncher".into()),
        ("launcher_version", env!("CARGO_PKG_VERSION").into()),
        ("classpath", cp.clone()),
        ("classpath_separator", CP_SEP.into()),
        ("library_directory", root.join("libraries").to_string_lossy().into_owned()),
        ("quickPlayMultiplayer", server_text.clone().unwrap_or_default()),
    ]);
    let sub = |t: &str| -> String {
        let mut out = String::with_capacity(t.len());
        let mut rest = t;
        while let Some(i) = rest.find("${") {
            out.push_str(&rest[..i]);
            let after = &rest[i + 2..];
            match after.find('}') {
                Some(j) => {
                    let key = &after[..j];
                    match vars.get(key) {
                        Some(val) => out.push_str(val),
                        None => out.push_str(&rest[i..i + 3 + j]),
                    }
                    rest = &after[j + 1..];
                }
                None => {
                    out.push_str(&rest[i..]);
                    rest = "";
                }
            }
        }
        out.push_str(rest);
        out
    };
    let expand = |list: &Value, out: &mut Vec<String>| {
        for a in list.as_array().into_iter().flatten() {
            match a {
                Value::String(t) => out.push(sub(t)),
                Value::Object(_) => {
                    if rules_allow(&a["rules"], &features) {
                        match &a["value"] {
                            Value::String(t) => out.push(sub(t)),
                            Value::Array(l) => out.extend(l.iter().filter_map(|x| x.as_str()).map(sub)),
                            _ => {}
                        }
                    }
                }
                _ => {}
            }
        }
    };

    let memory = inst.memory.filter(|m| *m >= 512).unwrap_or(s.memory);
    let mut args: Vec<String> = vec![format!("-Xmx{memory}M"), format!("-Xms{}M", memory.min(1024))];
    args.extend(split_args(inst.jvm_args.as_deref().filter(|x| !x.trim().is_empty()).unwrap_or(&s.jvm_args)));
    args.push("-Dminecraft.launcher.brand=AppleLauncher".into());
    args.push(format!("-Dminecraft.launcher.version={}", env!("CARGO_PKG_VERSION")));
    if let Some((path, arg)) = &p.log_config {
        if path.exists() && !arg.is_empty() {
            args.push(arg.replace("${path}", &path.to_string_lossy()));
        }
    }
    if modern_args {
        expand(&v["arguments"]["jvm"], &mut args);
    } else {
        args.push(format!("-Djava.library.path={}", p.natives_dir.to_string_lossy()));
        args.push("-cp".into());
        args.push(cp);
    }
    args.push(js(&v["mainClass"]));
    if modern_args {
        expand(&v["arguments"]["game"], &mut args);
    } else {
        args.extend(split_args(v["minecraftArguments"].as_str().unwrap_or("")).iter().map(|a| sub(a)));
        args.extend(["--width".into(), s.width.to_string(), "--height".into(), s.height.to_string()]);
    }
    if s.fullscreen {
        args.push("--fullscreen".into());
    }
    if let Some(j) = server {
        if !quick_play {
            args.push("--server".into());
            args.push(j.host.clone());
            args.push("--port".into());
            args.push(j.port.unwrap_or(25565).to_string());
        }
    }
    let mut cmd = Command::new(&p.java);
    cmd.args(args).current_dir(&game_dir).stdout(Stdio::piped()).stderr(Stdio::piped()).stdin(Stdio::null());
    cmd
}

fn s_or(v: &Value, d: &str) -> String {
    v.as_str().unwrap_or(d).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn neo() {
        assert!(neoforge_matches("21.1.77", "1.21.1"));
        assert!(neoforge_matches("20.4.1", "1.20.4"));
        assert!(neoforge_matches("21.0.1", "1.21"));
        assert!(!neoforge_matches("21.1.77", "1.21"));
    }
    #[test]
    fn maven() {
        assert_eq!(maven_path("org.ow2.asm:asm:9.6").unwrap(), "org/ow2/asm/asm/9.6/asm-9.6.jar");
        assert_eq!(maven_path("a.b:c:1:natives-windows").unwrap(), "a/b/c/1/c-1-natives-windows.jar");
        assert_eq!(maven_path("a:b:1@zip").unwrap(), "a/b/1/b-1.zip");
    }
    #[test]
    fn args() {
        assert_eq!(split_args(r#"-Xss2M -Dfoo="a b"  -X"#), vec!["-Xss2M", "-Dfoo=a b", "-X"]);
    }
}

/// End-to-end check against the real Mojang/loader servers: installs a profile, starts the game offline and waits
/// until the engine is up. Run with `cargo test --release -- --ignored launch_smoke --nocapture`.
/// AL_SMOKE_DIR: game folder (default: a temp folder), AL_SMOKE_MC, AL_SMOKE_LOADER, AL_SMOKE_LV: the profile,
/// AL_SMOKE_INSTANCE: use this existing profile from instances.json instead.
#[cfg(test)]
mod smoke {
    use super::*;
    use std::io::BufRead;
    #[test]
    #[ignore]
    fn launch_smoke() {
        let env = |k: &str| std::env::var(k).ok().filter(|v| !v.is_empty());
        let mut s = Settings::load();
        if let Some(d) = env("AL_SMOKE_DIR") {
            s.game_dir = d;
        }
        let inst = match env("AL_SMOKE_INSTANCE") {
            Some(id) => crate::store::load_instances().into_iter().find(|i| i.id == id || i.name == id).expect("no such profile"),
            None => Instance {
                id: "smoke".into(),
                name: "smoke".into(),
                minecraft: env("AL_SMOKE_MC").unwrap_or("1.21.4".into()),
                loader: env("AL_SMOKE_LOADER").unwrap_or("vanilla".into()),
                loader_version: env("AL_SMOKE_LV"),
                ..Default::default()
            },
        };
        let prog = Progress::default();
        let t = std::time::Instant::now();
        let status = |m: String| println!("[{:>5.1}s] {m}", t.elapsed().as_secs_f32());
        let (p, id) = prepare(&s, &inst, &status, &prog, false).expect("prepare failed");
        println!("prepared {} (new id {id:?}) in {:.1}s, java {}", p.version.id, t.elapsed().as_secs_f32(), p.java.display());
        let mut inst = inst;
        if id.is_some() {
            inst.version_id = id;
        }
        let auth = Auth { name: "Smoke".into(), uuid: crate::auth::offline_uuid("Smoke"), token: "0".into(), offline: true };
        let mut cmd = build_command(&s, &inst, &p, &auth, None);
        let mut child = cmd.spawn().expect("spawn");
        let (tx, rx) = std::sync::mpsc::channel();
        let pipes: Vec<Box<dyn std::io::Read + Send>> = vec![Box::new(child.stdout.take().unwrap()), Box::new(child.stderr.take().unwrap())];
        for pipe in pipes {
            let tx = tx.clone();
            std::thread::spawn(move || {
                for l in std::io::BufReader::new(pipe).lines().map_while(Result::ok) {
                    let _ = tx.send(l);
                }
            });
        }
        drop(tx);
        let deadline = std::time::Instant::now() + std::time::Duration::from_secs(180);
        let mut ok = false;
        while std::time::Instant::now() < deadline {
            match rx.recv_timeout(std::time::Duration::from_secs(1)) {
                Ok(l) => {
                    println!("  | {l}");
                    if l.contains("Sound engine started") || l.contains("Created: ") || l.contains("Reloading ResourceManager") || l.contains("Backend library: LWJGL") {
                        ok = true;
                        break;
                    }
                }
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                    if let Ok(Some(st)) = child.try_wait() {
                        panic!("game exited early: {st}");
                    }
                }
                Err(_) => break,
            }
        }
        let status = child.try_wait();
        let _ = child.kill();
        assert!(ok, "the game did not reach the main menu in time (process: {status:?})");
        println!("game started in {:.1}s total", t.elapsed().as_secs_f32());
    }
}
