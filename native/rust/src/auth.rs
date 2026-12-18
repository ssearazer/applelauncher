//! Signing in with Microsoft: a code the player types on microsoft.com/link, then Xbox Live, XSTS and Minecraft.
use crate::net::{self, R};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const MS: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
pub static CANCEL: AtomicBool = AtomicBool::new(false);

pub struct Signed {
    pub name: String,
    pub uuid: String,
    pub token: String,
    pub refresh: String,
    pub expires: u64,
}

pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// The whole sign-in; `show_code(code, url)` puts the code on the page.
pub fn device_login(client: &str, show_code: &dyn Fn(&str, &str)) -> R<Signed> {
    if client.is_empty() {
        return Err("В лаунчере не указан Client ID для входа через Microsoft".into());
    }
    CANCEL.store(false, Ordering::SeqCst);
    let (s, dc) = net::post_form(&format!("{MS}/devicecode"), &[("client_id", client), ("scope", "XboxLive.signin offline_access")])?;
    if s != 200 {
        return Err(format!("Microsoft не дал код входа: {}", dc["error_description"].as_str().unwrap_or("проверь Client ID")));
    }
    show_code(dc["user_code"].as_str().unwrap_or(""), dc["verification_uri"].as_str().unwrap_or("https://www.microsoft.com/link"));
    let device = dc["device_code"].as_str().unwrap_or("").to_string();
    let mut wait = dc["interval"].as_u64().unwrap_or(5);
    let until = Instant::now() + Duration::from_secs(dc["expires_in"].as_u64().unwrap_or(900));
    loop {
        for _ in 0..wait * 10 {
            if CANCEL.load(Ordering::SeqCst) {
                return Err("Вход отменён".into());
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        if Instant::now() > until {
            return Err("Код устарел, попробуй ещё раз".into());
        }
        let (_, t) = net::post_form(
            &format!("{MS}/token"),
            &[("grant_type", "urn:ietf:params:oauth:grant-type:device_code"), ("client_id", client), ("device_code", &device)],
        )?;
        match t["error"].as_str() {
            None => return minecraft(t["access_token"].as_str().unwrap_or(""), t["refresh_token"].as_str().unwrap_or("")),
            Some("authorization_pending") => {}
            Some("slow_down") => wait += 5,
            Some(_) => return Err(format!("Вход не удался: {}", t["error_description"].as_str().unwrap_or("попробуй ещё раз"))),
        }
    }
}

/// A fresh Minecraft token from the saved Microsoft one (tokens live for a day).
pub fn refresh(client: &str, refresh_token: &str) -> R<Signed> {
    let (s, t) = net::post_form(&format!("{MS}/token"), &[("grant_type", "refresh_token"), ("client_id", client), ("refresh_token", refresh_token), ("scope", "XboxLive.signin offline_access")])?;
    if s != 200 {
        return Err("Вход через Microsoft устарел — войди ещё раз".into());
    }
    minecraft(t["access_token"].as_str().unwrap_or(""), t["refresh_token"].as_str().unwrap_or(refresh_token))
}

fn minecraft(ms_token: &str, refresh: &str) -> R<Signed> {
    let (s, xbl) = net::post_json(
        "https://user.auth.xboxlive.com/user/authenticate",
        &json!({"Properties": {"AuthMethod": "RPS", "SiteName": "user.auth.xboxlive.com", "RpsTicket": format!("d={ms_token}")}, "RelyingParty": "http://auth.xboxlive.com", "TokenType": "JWT"}),
    )?;
    if s != 200 {
        return Err("Xbox Live не пустил".into());
    }
    let (s, xsts) = net::post_json(
        "https://xsts.auth.xboxlive.com/xsts/authorize",
        &json!({"Properties": {"SandboxId": "RETAIL", "UserTokens": [xbl["Token"]]}, "RelyingParty": "rp://api.minecraftservices.com/", "TokenType": "JWT"}),
    )?;
    if s != 200 {
        return Err(match xsts["XErr"].as_u64() {
            Some(2148916233) => "У этого аккаунта нет профиля Xbox. Создай его на xbox.com и попробуй снова".into(),
            Some(2148916238) => "Детский аккаунт: взрослый должен добавить его в семью Microsoft".into(),
            _ => "Xbox Live не пустил".to_string(),
        });
    }
    let uhs = xsts["DisplayClaims"]["xui"][0]["uhs"].as_str().unwrap_or("");
    let (s, mc) = net::post_json("https://api.minecraftservices.com/authentication/login_with_xbox", &json!({"identityToken": format!("XBL3.0 x={uhs};{}", xsts["Token"].as_str().unwrap_or(""))}))?;
    if s != 200 {
        return Err("Minecraft не принял вход. Если Client ID новый, Mojang должна его одобрить (форма на aka.ms/mce-reviewappid)".into());
    }
    let token = mc["access_token"].as_str().unwrap_or("").to_string();
    let (s, p): (u16, Value) = net::get_auth("https://api.minecraftservices.com/minecraft/profile", &token)?;
    if s != 200 {
        return Err("На этом аккаунте не куплен Minecraft".into());
    }
    Ok(Signed {
        name: p["name"].as_str().unwrap_or("").into(),
        uuid: p["id"].as_str().unwrap_or("").into(),
        token,
        refresh: refresh.into(),
        expires: now() + mc["expires_in"].as_u64().unwrap_or(86400),
    })
}
