//! Accounts: Microsoft sign-in (OAuth 2.0 code flow with PKCE in the system browser, loopback redirect) and offline nicknames.
//! Tokens are encrypted with the OS (DPAPI on Windows) before they touch the disk.

use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use base64::Engine;
use base64::engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::Digest;

use crate::net::{self, Res};
use crate::store;

const AUTH: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
const SCOPE: &str = "XboxLive.signin offline_access";
// AppleLauncher's own Azure app (public client id, not a secret)
const BUILT_IN_CLIENT_ID: &str = "cf19bd3a-0d9c-4c7a-b791-4ca1647cb852";
const FILE: &str = "accounts-fast.json";

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub offline: bool,
    #[serde(default = "yes")]
    pub valid: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    refresh: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    mc_token: Option<String>,
    #[serde(default)]
    mc_expires: u64,
}

fn yes() -> bool {
    true
}

pub fn load() -> Vec<Account> {
    store::read_json(FILE).unwrap_or_default()
}

fn save(list: &[Account]) {
    store::write_json(FILE, &list);
}

fn upsert(acc: Account) {
    let mut list = load();
    list.retain(|a| a.id != acc.id);
    list.push(acc);
    save(&list);
}

pub fn remove(id: &str) {
    let mut list = load();
    list.retain(|a| a.id != id);
    save(&list);
}

/* ---------- offline ---------- */

pub fn valid_nick(n: &str) -> bool {
    (3..=16).contains(&n.len()) && n.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

/// The UUID offline-mode servers assign: UUIDv3 of "OfflinePlayer:<name>", without dashes.
pub fn offline_uuid(name: &str) -> String {
    let mut b: [u8; 16] = md5::Md5::digest(format!("OfflinePlayer:{name}").as_bytes()).into();
    b[6] = (b[6] & 0x0f) | 0x30;
    b[8] = (b[8] & 0x3f) | 0x80;
    b.iter().map(|x| format!("{x:02x}")).collect()
}

pub fn add_offline(name: &str) -> Res<Account> {
    if !valid_nick(name) {
        return Err("Ник: 3–16 символов, латиница, цифры и _".into());
    }
    let acc = Account { id: offline_uuid(name), name: name.into(), offline: true, valid: true, ..Default::default() };
    upsert(acc.clone());
    Ok(acc)
}

/* ---------- token protection ---------- */

#[cfg(windows)]
fn protect(data: &[u8], encrypt: bool) -> Option<Vec<u8>> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CRYPT_INTEGER_BLOB, CryptProtectData, CryptUnprotectData};
    let input = CRYPT_INTEGER_BLOB { cbData: data.len() as u32, pbData: data.as_ptr() as *mut u8 };
    let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
    // SAFETY: plain Win32 calls with valid blobs; the output buffer is copied and then freed with LocalFree
    unsafe {
        let ok = if encrypt {
            CryptProtectData(&input, std::ptr::null(), std::ptr::null(), std::ptr::null(), std::ptr::null(), 0, &mut out)
        } else {
            CryptUnprotectData(&input, std::ptr::null_mut(), std::ptr::null(), std::ptr::null(), std::ptr::null(), 0, &mut out)
        };
        if ok == 0 || out.pbData.is_null() {
            return None;
        }
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        LocalFree(out.pbData as _);
        Some(v)
    }
}

#[cfg(not(windows))]
fn protect(data: &[u8], _encrypt: bool) -> Option<Vec<u8>> {
    // the accounts file is created with 0600 permissions below; no system keyring dependency
    Some(data.to_vec())
}

fn enc(s: &str) -> String {
    protect(s.as_bytes(), true).map(|b| STANDARD.encode(b)).unwrap_or_default()
}

fn dec(s: &str) -> Option<String> {
    let raw = STANDARD.decode(s).ok()?;
    String::from_utf8(protect(&raw, false)?).ok()
}

/* ---------- Microsoft ---------- */

pub fn client_id(custom: &str) -> String {
    let c = custom.trim();
    if !c.is_empty() {
        return c.into();
    }
    std::env::var("APPLELAUNCHER_MS_CLIENT_ID").ok().filter(|v| !v.is_empty()).unwrap_or_else(|| BUILT_IN_CLIENT_ID.into())
}

fn rand_b64(n: usize) -> String {
    let mut b = vec![0u8; n];
    let _ = getrandom::fill(&mut b);
    URL_SAFE_NO_PAD.encode(b)
}

const PAGE_OK: &str = "Готово. Вернитесь в AppleLauncher — эту вкладку можно закрыть. / Done. Return to AppleLauncher.";
const PAGE_FAIL: &str = "Вход отменён. Можно закрыть эту вкладку. / Sign-in cancelled.";

fn reply(stream: &mut std::net::TcpStream, text: &str) {
    let body = format!(
        "<!doctype html><meta charset=utf-8><title>AppleLauncher</title><body style=\"font:16px Segoe UI,sans-serif;background:#080808;color:#fff;display:grid;place-items:center;height:100vh;margin:0\"><p>{text}</p></body>"
    );
    let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
}

fn query_param(q: &str, key: &str) -> Option<String> {
    q.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=')?;
        (k == key).then(|| url_decode(v))
    })
}

fn url_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        match b[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < b.len() => {
                if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                    out.push(v);
                    i += 2;
                }
            }
            c => out.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Opens the browser, waits for the loopback redirect (5 minutes or until `cancel`) and signs in.
pub fn login(custom_client: &str, cancel: &AtomicBool) -> Res<Account> {
    let client = client_id(custom_client);
    let verifier = rand_b64(32);
    let challenge = URL_SAFE_NO_PAD.encode(sha2::Sha256::digest(verifier.as_bytes()));
    let state = rand_b64(16);
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let redirect = format!("http://localhost:{}", listener.local_addr().map_err(|e| e.to_string())?.port());
    let url = format!(
        "{AUTH}/authorize?client_id={}&response_type=code&redirect_uri={}&scope={}&code_challenge={challenge}&code_challenge_method=S256&state={state}&prompt=select_account",
        net::enc(&client),
        net::enc(&redirect),
        net::enc(SCOPE)
    );
    store::open(&url);
    let started = Instant::now();
    let code = loop {
        if cancel.load(Ordering::Relaxed) {
            return Err("Вход отменён".into());
        }
        if started.elapsed() > Duration::from_secs(300) {
            return Err("Время ожидания входа истекло".into());
        }
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_nonblocking(false);
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                let mut line = String::new();
                let _ = BufReader::new(&stream).read_line(&mut line);
                let path = line.split_whitespace().nth(1).unwrap_or("/");
                let Some(q) = path.strip_prefix("/?") else {
                    let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                    continue;
                };
                if query_param(q, "state").as_deref() != Some(state.as_str()) {
                    reply(&mut stream, PAGE_FAIL);
                    return Err("Ответ авторизации не прошёл проверку".into());
                }
                match query_param(q, "code") {
                    Some(c) => {
                        reply(&mut stream, PAGE_OK);
                        break c;
                    }
                    None => {
                        reply(&mut stream, PAGE_FAIL);
                        return Err(query_param(q, "error_description").unwrap_or_else(|| "Вход отменён".into()));
                    }
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(100)),
            Err(e) => return Err(e.to_string()),
        }
    };
    let ms: Value = net::post(
        &format!("{AUTH}/token"),
        None,
        Some(&[("client_id", &client), ("scope", SCOPE), ("grant_type", "authorization_code"), ("code", &code), ("code_verifier", &verifier), ("redirect_uri", &redirect)]),
        &[],
    )
    .map_err(|e| format!("Microsoft: {}", short(&e.body)))?;
    finish(&ms)
}

fn short(s: &str) -> String {
    serde_json::from_str::<Value>(s).ok().and_then(|v| v["error_description"].as_str().map(|x| x.lines().next().unwrap_or("").to_string())).unwrap_or_else(|| s.chars().take(200).collect())
}

fn xsts_error(code: u64) -> &'static str {
    match code {
        2148916233 => "У этой учётной записи Microsoft нет профиля Xbox. Создайте его на xbox.com и повторите вход.",
        2148916235 => "Xbox Live недоступен в вашей стране.",
        2148916236 | 2148916237 => "Аккаунту требуется подтверждение возраста на xbox.com.",
        2148916238 => "Это детская учётная запись. Добавьте её в семейную группу Microsoft.",
        _ => "Не удалось войти в Xbox Live",
    }
}

/// MS token → Xbox Live → XSTS → Minecraft token + profile, then stores the account.
fn finish(ms: &Value) -> Res<Account> {
    let access = ms["access_token"].as_str().ok_or("Microsoft не вернул токен")?;
    let refresh = ms["refresh_token"].as_str().unwrap_or_default();
    let xbl: Value = net::post(
        "https://user.auth.xboxlive.com/user/authenticate",
        Some(&json!({"Properties":{"AuthMethod":"RPS","SiteName":"user.auth.xboxlive.com","RpsTicket":format!("d={access}")},"RelyingParty":"http://auth.xboxlive.com","TokenType":"JWT"})),
        None,
        &[],
    )
    .map_err(|_| "Не удалось войти в Xbox Live".to_string())?;
    let xbl_token = xbl["Token"].as_str().unwrap_or_default();
    let uhs = xbl["DisplayClaims"]["xui"][0]["uhs"].as_str().unwrap_or_default();
    let xsts: Value = net::post(
        "https://xsts.auth.xboxlive.com/xsts/authorize",
        Some(&json!({"Properties":{"SandboxId":"RETAIL","UserTokens":[xbl_token]},"RelyingParty":"rp://api.minecraftservices.com/","TokenType":"JWT"})),
        None,
        &[],
    )
    .map_err(|e| xsts_error(serde_json::from_str::<Value>(&e.body).ok().and_then(|v| v["XErr"].as_u64()).unwrap_or(0)).to_string())?;
    let mc: Value = net::post(
        "https://api.minecraftservices.com/authentication/login_with_xbox",
        Some(&json!({"identityToken": format!("XBL3.0 x={uhs};{}", xsts["Token"].as_str().unwrap_or_default())})),
        None,
        &[],
    )
    .map_err(|e| {
        if e.status == 403 {
            "Minecraft отклонил это Azure-приложение (Client ID не одобрен Mojang)".to_string()
        } else {
            format!("Minecraft: HTTP {}", e.status)
        }
    })?;
    let token = mc["access_token"].as_str().ok_or("Minecraft не вернул токен")?;
    let bearer = format!("Bearer {token}");
    let mut resp = net::get_raw("https://api.minecraftservices.com/minecraft/profile", &[("Authorization", &bearer)]).map_err(|e| {
        if e.status == 404 {
            "На этом аккаунте нет Minecraft: Java Edition. Купите игру на minecraft.net или войдите в другой аккаунт.".to_string()
        } else {
            format!("Профиль Minecraft: {}", if e.status == 0 { e.body } else { format!("HTTP {}", e.status) })
        }
    })?;
    let profile: Value = resp.body_mut().read_json().map_err(|e| e.to_string())?;
    let acc = Account {
        id: profile["id"].as_str().unwrap_or_default().into(),
        name: profile["name"].as_str().unwrap_or_default().into(),
        offline: false,
        valid: true,
        refresh: Some(enc(refresh)),
        mc_token: Some(enc(token)),
        mc_expires: store::now_ms() + mc["expires_in"].as_u64().unwrap_or(86400) * 1000,
    };
    if acc.id.is_empty() {
        return Err("Не удалось получить профиль Minecraft".into());
    }
    upsert(acc.clone());
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(store::data_dir().join(FILE), std::fs::Permissions::from_mode(0o600));
    }
    Ok(acc)
}

/// A usable Minecraft token, refreshing the Microsoft chain when it is close to expiry.
pub fn fresh(id: Option<&str>, custom_client: &str) -> Res<crate::mc::Auth> {
    let list = load();
    let acc = list.iter().find(|a| Some(a.id.as_str()) == id).ok_or("Добавьте и выберите аккаунт, чтобы играть")?;
    if acc.offline {
        return Ok(crate::mc::Auth { name: acc.name.clone(), uuid: acc.id.clone(), token: "0".into(), offline: true });
    }
    if acc.mc_expires > store::now_ms() + 5 * 60_000 {
        if let Some(t) = acc.mc_token.as_deref().and_then(dec) {
            return Ok(crate::mc::Auth { name: acc.name.clone(), uuid: acc.id.clone(), token: t, offline: false });
        }
    }
    let refresh = acc.refresh.as_deref().and_then(dec).ok_or("Сессия истекла. Войдите в аккаунт заново.")?;
    let client = client_id(custom_client);
    let ms: Value = match net::post(&format!("{AUTH}/token"), None, Some(&[("client_id", &client), ("scope", SCOPE), ("grant_type", "refresh_token"), ("refresh_token", &refresh)]), &[]) {
        Ok(v) => v,
        Err(e) if e.status == 400 => {
            let mut a = acc.clone();
            a.valid = false;
            upsert(a);
            return Err("Сессия истекла. Войдите в аккаунт заново.".into());
        }
        Err(e) => return Err(if e.status == 0 { e.body } else { format!("Microsoft: HTTP {}", e.status) }),
    };
    let a = finish(&ms)?;
    let token = a.mc_token.as_deref().and_then(dec).ok_or("Не удалось сохранить токен")?;
    Ok(crate::mc::Auth { name: a.name, uuid: a.id, token, offline: false })
}

#[cfg(test)]
mod tests {
    #[test]
    fn offline_uuid() {
        // matches the Electron launcher and offline-mode servers
        assert_eq!(super::offline_uuid("Notch"), "b50ad385829d3141a2167e7d7539ba7f");
    }
}
