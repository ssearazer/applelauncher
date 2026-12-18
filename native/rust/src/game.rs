//! Getting Minecraft ready and starting it: the version, Fabric or Quilt, Java, libraries, assets, then the java command.
use crate::net::{self, Job, R};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const MANIFEST: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const JAVA: &str = "https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json";
const ASSETS: &str = "https://resources.download.minecraft.net";

/// What to start and as whom.
pub struct Launch<'a> {
    pub root: &'a Path,
    pub minecraft: &'a str,
    pub loader: &'a str,
    pub instance: PathBuf,
    pub ram_mb: u32,
    pub name: &'a str,
    pub uuid: &'a str,
    pub token: &'a str,
    pub microsoft: bool,
    pub server: &'a str,
    pub launcher_name: &'a str,
}

/// Releases, newest first.
pub fn releases() -> R<Vec<String>> {
    let m = net::get_json(MANIFEST)?;
    Ok(m["versions"].as_array().into_iter().flatten().filter(|v| v["type"] == "release").filter_map(|v| v["id"].as_str().map(String::from)).collect())
}

pub fn latest_release() -> R<String> {
    let m = net::get_json(MANIFEST)?;
    m["latest"]["release"].as_str().map(String::from).ok_or_else(|| "нет списка версий".into())
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

fn write_json(path: &Path, v: &Value) -> R<()> {
    fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    fs::write(path, serde_json::to_vec(v).unwrap()).map_err(|e| e.to_string())
}

/// The version's own description from Mojang (kept on disk, so a second start works without internet).
fn vanilla(root: &Path, id: &str) -> R<Value> {
    let file = root.join("versions").join(id).join(format!("{id}.json"));
    if let Some(v) = read_json(&file) {
        return Ok(v);
    }
    let m = net::get_json(MANIFEST)?;
    let entry = m["versions"].as_array().into_iter().flatten().find(|v| v["id"] == id).ok_or(format!("Версии {id} нет у Mojang"))?;
    let v = net::get_json(entry["url"].as_str().unwrap_or(""))?;
    write_json(&file, &v)?;
    Ok(v)
}

/// Fabric's or Quilt's addition to the version: its libraries, main class and arguments.
fn loader_profile(root: &Path, loader: &str, mc: &str) -> R<Option<Value>> {
    let base = match loader {
        "fabric" => "https://meta.fabricmc.net/v2",
        "quilt" => "https://meta.quiltmc.org/v3",
        _ => return Ok(None),
    };
    let file = root.join("versions").join(format!("{loader}-{mc}")).join("profile.json");
    let fresh = (|| -> R<Value> {
        let list = net::get_json(&format!("{base}/versions/loader/{mc}"))?;
        // the newest stable loader (Quilt marks none as stable, so: the newest without "-beta")
        let pick = list.as_array().and_then(|l| l.iter().find(|e| e["loader"]["stable"].as_bool().unwrap_or_else(|| !e["loader"]["version"].as_str().unwrap_or("-").contains('-')))).unwrap_or(&list[0]);
        let ver = pick["loader"]["version"].as_str().ok_or(format!("{loader} не поддерживает Minecraft {mc}"))?.to_string();
        net::get_json(&format!("{base}/versions/loader/{mc}/{ver}/profile/json"))
    })();
    match fresh {
        Ok(p) => {
            write_json(&file, &p)?;
            Ok(Some(p))
        }
        Err(e) => read_json(&file).map(Some).ok_or(e),
    }
}

/// Whether a library or an argument applies on Windows (features such as the demo mode are all off).
fn allowed(rules: &Value) -> bool {
    let Some(list) = rules.as_array() else { return true };
    let mut ok = false;
    for r in list {
        if r.get("features").is_some() {
            continue;
        }
        let os = &r["os"];
        let applies = os.is_null() || (os["name"].as_str().map_or(true, |n| n == "windows") && os["arch"].as_str().map_or(true, |a| a != "x86"));
        if applies {
            ok = r["action"] == "allow";
        }
    }
    ok
}

/// "group:name:version[:classifier]" → its path in a maven repository.
fn maven_path(name: &str) -> String {
    let (coords, ext) = name.split_once('@').unwrap_or((name, "jar"));
    let p: Vec<&str> = coords.split(':').collect();
    let (g, a, v) = (p[0].replace('.', "/"), p[1], p.get(2).copied().unwrap_or(""));
    let file = match p.get(3) {
        Some(c) => format!("{a}-{v}-{c}.{ext}"),
        None => format!("{a}-{v}.{ext}"),
    };
    format!("{g}/{a}/{v}/{file}")
}

/// group:name(:classifier) — two versions of one library must not both be on the class path.
fn lib_key(name: &str) -> String {
    let p: Vec<&str> = name.split(':').collect();
    match p.len() {
        n if n >= 4 => format!("{}:{}:{}", p[0], p[1], p[3]),
        n if n >= 2 => format!("{}:{}", p[0], p[1]),
        _ => name.to_string(),
    }
}

pub fn launch(l: &Launch, progress: &(dyn Fn(&str, usize, usize) + Sync)) -> R<std::process::Child> {
    let root = l.root;
    progress("Описание версии", 0, 0);
    let van = vanilla(root, l.minecraft)?;
    let loader = loader_profile(root, l.loader, l.minecraft)?;
    let id = l.minecraft;

    // Java the version asks for, from Mojang
    let component = van["javaVersion"]["component"].as_str().unwrap_or("jre-legacy");
    let java = java_runtime(root, component, progress)?;

    // libraries: the loader's first, then Minecraft's
    let libs_dir = root.join("libraries");
    let mut jobs = vec![];
    let mut classpath: Vec<PathBuf> = vec![];
    let mut natives: Vec<PathBuf> = vec![];
    let mut seen = HashSet::new();
    let empty = vec![];
    let lists = [loader.as_ref().and_then(|p| p["libraries"].as_array()).unwrap_or(&empty), van["libraries"].as_array().unwrap_or(&empty)];
    for lib in lists.into_iter().flatten() {
        if !allowed(&lib["rules"]) {
            continue;
        }
        let name = lib["name"].as_str().unwrap_or("");
        let art = &lib["downloads"]["artifact"];
        if !seen.insert(lib_key(name)) && lib["natives"].is_null() {
            continue;
        }
        if let Some(path) = art["path"].as_str() {
            let file = libs_dir.join(path);
            if let Some(url) = art["url"].as_str().filter(|u| !u.is_empty()) {
                jobs.push(Job { url: url.into(), path: file.clone(), sha1: art["sha1"].as_str().map(String::from) });
            }
            classpath.push(file);
        } else if lib["downloads"].is_null() && !name.is_empty() {
            let path = maven_path(name);
            let base = lib["url"].as_str().unwrap_or("https://libraries.minecraft.net/");
            let file = libs_dir.join(&path);
            jobs.push(Job { url: format!("{}/{}", base.trim_end_matches('/'), path), path: file.clone(), sha1: lib["sha1"].as_str().map(String::from) });
            classpath.push(file);
        }
        // old versions: native .dll files packed in a separate jar
        if let Some(cls) = lib["natives"]["windows"].as_str() {
            let cls = cls.replace("${arch}", "64");
            let n = &lib["downloads"]["classifiers"][&cls];
            if let (Some(path), Some(url)) = (n["path"].as_str(), n["url"].as_str()) {
                let file = libs_dir.join(path);
                jobs.push(Job { url: url.into(), path: file.clone(), sha1: n["sha1"].as_str().map(String::from) });
                natives.push(file);
            }
        }
    }
    let client = root.join("versions").join(id).join(format!("{id}.jar"));
    let c = &van["downloads"]["client"];
    jobs.push(Job { url: c["url"].as_str().unwrap_or("").into(), path: client.clone(), sha1: c["sha1"].as_str().map(String::from) });
    classpath.push(client);
    let total = jobs.len();
    net::download_all(jobs, &|d, t| progress("Библиотеки", d, t))?;
    let _ = total;

    let natives_dir = root.join("versions").join(id).join("natives");
    for jar in &natives {
        unpack_natives(jar, &natives_dir)?;
    }

    // assets: sounds, languages, textures
    let (assets_root, index_name, game_assets) = assets(root, &van, &l.instance, progress)?;

    // the command
    progress("Запуск", 0, 0);
    let cp = classpath.iter().map(|p| p.to_string_lossy().into_owned()).collect::<Vec<_>>().join(";");
    fs::create_dir_all(&l.instance).map_err(|e| e.to_string())?;
    let mut vars: HashMap<&str, String> = HashMap::new();
    vars.insert("auth_player_name", l.name.into());
    vars.insert("version_name", id.into());
    vars.insert("game_directory", l.instance.to_string_lossy().into());
    vars.insert("assets_root", assets_root.to_string_lossy().into());
    vars.insert("game_assets", game_assets.to_string_lossy().into());
    vars.insert("assets_index_name", index_name);
    vars.insert("auth_uuid", l.uuid.into());
    vars.insert("auth_access_token", l.token.into());
    vars.insert("auth_session", l.token.into());
    vars.insert("clientid", String::new());
    vars.insert("auth_xuid", String::new());
    vars.insert("user_type", if l.microsoft { "msa" } else { "legacy" }.into());
    vars.insert("version_type", "release".into());
    vars.insert("user_properties", "{}".into());
    vars.insert("natives_directory", natives_dir.to_string_lossy().into());
    vars.insert("launcher_name", l.launcher_name.into());
    vars.insert("launcher_version", "1.0".into());
    vars.insert("classpath", cp.clone());
    vars.insert("library_directory", libs_dir.to_string_lossy().into());
    vars.insert("classpath_separator", ";".into());
    let fill = |s: &str| {
        let mut out = s.to_string();
        for (k, v) in &vars {
            out = out.replace(&format!("${{{k}}}"), v);
        }
        out
    };
    let collect = |list: &Value, out: &mut Vec<String>| {
        for a in list.as_array().into_iter().flatten() {
            if let Some(s) = a.as_str() {
                out.push(fill(s));
            } else if allowed(&a["rules"]) {
                match &a["value"] {
                    Value::String(s) => out.push(fill(s)),
                    Value::Array(v) => out.extend(v.iter().filter_map(|x| x.as_str()).map(fill)),
                    _ => {}
                }
            }
        }
    };

    let mut jvm = vec![format!("-Xmx{}M", l.ram_mb), "-Xms512M".into(), "-Dlog4j2.formatMsgNoLookups=true".into()];
    let mut game = vec![];
    if van["arguments"].is_object() {
        if let Some(p) = &loader {
            collect(&p["arguments"]["jvm"], &mut jvm);
        }
        collect(&van["arguments"]["jvm"], &mut jvm);
        collect(&van["arguments"]["game"], &mut game);
        if let Some(p) = &loader {
            collect(&p["arguments"]["game"], &mut game);
        }
    } else {
        jvm.push(fill("-Djava.library.path=${natives_directory}"));
        jvm.push("-cp".into());
        jvm.push(cp);
        let old = van["minecraftArguments"].as_str().unwrap_or("");
        game.extend(old.split_whitespace().map(fill));
        if let Some(p) = &loader {
            collect(&p["arguments"]["game"], &mut game);
        }
    }
    if !l.server.is_empty() {
        let quick = van["arguments"]["game"].to_string().contains("quickPlayMultiplayer");
        if quick {
            game.extend(["--quickPlayMultiplayer".into(), l.server.to_string()]);
        } else {
            let (host, port) = l.server.rsplit_once(':').filter(|(_, p)| p.parse::<u16>().is_ok()).unwrap_or((l.server, "25565"));
            game.extend(["--server".into(), host.into(), "--port".into(), port.into()]);
        }
    }
    let main_class = loader.as_ref().and_then(|p| p["mainClass"].as_str()).or(van["mainClass"].as_str()).unwrap_or("net.minecraft.client.main.Main");
    let mut cmd = Command::new(java);
    cmd.args(&jvm).arg(main_class).args(&game).current_dir(&l.instance);
    cmd.spawn().map_err(|e| format!("Не получилось запустить Java: {e}"))
}

/// Mojang's Java for this version, downloaded once into runtime/<component>.
fn java_runtime(root: &Path, component: &str, progress: &(dyn Fn(&str, usize, usize) + Sync)) -> R<PathBuf> {
    let dir = root.join("runtime").join(component);
    let java = dir.join("bin").join("javaw.exe");
    let marker = dir.join(".ready");
    if java.exists() && marker.exists() {
        return Ok(java);
    }
    progress("Java", 0, 0);
    let all = net::get_json(JAVA)?;
    let entry = &all["windows-x64"][component][0];
    let url = entry["manifest"]["url"].as_str().ok_or(format!("Mojang не даёт Java «{component}» для Windows"))?;
    let manifest = net::get_json(url)?;
    let mut jobs = vec![];
    for (path, f) in manifest["files"].as_object().into_iter().flatten() {
        let target = dir.join(path);
        match f["type"].as_str() {
            Some("directory") => fs::create_dir_all(&target).map_err(|e| e.to_string())?,
            Some("file") => {
                let raw = &f["downloads"]["raw"];
                jobs.push(Job { url: raw["url"].as_str().unwrap_or("").into(), path: target, sha1: raw["sha1"].as_str().map(String::from) });
            }
            _ => {}
        }
    }
    net::download_all(jobs, &|d, t| progress("Java", d, t))?;
    fs::write(&marker, b"ok").map_err(|e| e.to_string())?;
    Ok(java)
}

/// Downloads the sounds, languages and textures; returns (assets folder, index name, folder for very old versions).
fn assets(root: &Path, van: &Value, instance: &Path, progress: &(dyn Fn(&str, usize, usize) + Sync)) -> R<(PathBuf, String, PathBuf)> {
    let dir = root.join("assets");
    let ai = &van["assetIndex"];
    let id = ai["id"].as_str().unwrap_or("legacy").to_string();
    let index_file = dir.join("indexes").join(format!("{id}.json"));
    net::download(&Job { url: ai["url"].as_str().unwrap_or("").into(), path: index_file.clone(), sha1: ai["sha1"].as_str().map(String::from) })?;
    let index = read_json(&index_file).ok_or("испорчен список ресурсов")?;
    let objects = index["objects"].as_object().cloned().unwrap_or_default();
    let mut jobs = vec![];
    for (_, o) in &objects {
        let hash = o["hash"].as_str().unwrap_or("");
        if hash.len() < 2 {
            continue;
        }
        jobs.push(Job { url: format!("{ASSETS}/{}/{hash}", &hash[..2]), path: dir.join("objects").join(&hash[..2]).join(hash), sha1: Some(hash.into()) });
    }
    net::download_all(jobs, &|d, t| progress("Ресурсы", d, t))?;
    // versions before 1.7 read assets by name, not by hash
    let legacy = index["virtual"] == json!(true) || index["map_to_resources"] == json!(true);
    let game_assets = if index["map_to_resources"] == json!(true) { instance.join("resources") } else { dir.join("virtual").join(&id) };
    if legacy {
        for (name, o) in &objects {
            let hash = o["hash"].as_str().unwrap_or("");
            let to = game_assets.join(name);
            if !to.exists() && hash.len() >= 2 {
                fs::create_dir_all(to.parent().unwrap()).map_err(|e| e.to_string())?;
                fs::copy(dir.join("objects").join(&hash[..2]).join(hash), &to).map_err(|e| e.to_string())?;
            }
        }
    }
    Ok((dir, id, game_assets))
}

fn unpack_natives(jar: &Path, to: &Path) -> R<()> {
    fs::create_dir_all(to).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipArchive::new(fs::File::open(jar).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    for i in 0..zip.len() {
        let mut f = zip.by_index(i).map_err(|e| e.to_string())?;
        let Some(name) = f.enclosed_name() else { continue };
        if f.is_dir() || name.starts_with("META-INF") {
            continue;
        }
        let out = to.join(name);
        if out.exists() {
            continue;
        }
        fs::create_dir_all(out.parent().unwrap()).map_err(|e| e.to_string())?;
        let mut w = fs::File::create(&out).map_err(|e| e.to_string())?;
        std::io::copy(&mut f, &mut w).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// The UUID Minecraft gives a nickname without an account: version 3 of "OfflinePlayer:<name>".
pub fn offline_uuid(name: &str) -> String {
    use md5::{Digest, Md5};
    let mut h: Vec<u8> = Md5::digest(format!("OfflinePlayer:{name}").as_bytes()).to_vec();
    h[6] = (h[6] & 0x0f) | 0x30;
    h[8] = (h[8] & 0x3f) | 0x80;
    h.iter().map(|b| format!("{b:02x}")).collect()
}
