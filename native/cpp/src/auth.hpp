// Signing in with Microsoft: a code the player types on microsoft.com/link, then Xbox Live, XSTS and Minecraft.
#pragma once
#include <chrono>
#include "net.hpp"

namespace auth {

inline const std::string MS = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
inline std::atomic<bool> cancel{false};

struct Signed {
  std::string name, uuid, token, refresh;
  long long expires = 0;
};

inline long long now() { return std::chrono::duration_cast<std::chrono::seconds>(std::chrono::system_clock::now().time_since_epoch()).count(); }

inline Signed minecraft(const std::string& ms_token, const std::string& refresh) {
  auto xbl = net::post_json("https://user.auth.xboxlive.com/user/authenticate",
                            {{"Properties", {{"AuthMethod", "RPS"}, {"SiteName", "user.auth.xboxlive.com"}, {"RpsTicket", "d=" + ms_token}}},
                             {"RelyingParty", "http://auth.xboxlive.com"},
                             {"TokenType", "JWT"}});
  if (xbl.status != 200) throw Error("Xbox Live не пустил");
  auto xsts = net::post_json("https://xsts.auth.xboxlive.com/xsts/authorize",
                             {{"Properties", {{"SandboxId", "RETAIL"}, {"UserTokens", {xbl.data()["Token"]}}}},
                              {"RelyingParty", "rp://api.minecraftservices.com/"},
                              {"TokenType", "JWT"}});
  json x = xsts.data();
  if (xsts.status != 200) {
    long long code = x.is_object() ? x.value("XErr", 0LL) : 0;
    if (code == 2148916233LL) throw Error("У этого аккаунта нет профиля Xbox. Создай его на xbox.com и попробуй снова");
    if (code == 2148916238LL) throw Error("Детский аккаунт: взрослый должен добавить его в семью Microsoft");
    throw Error("Xbox Live не пустил");
  }
  std::string uhs = x["DisplayClaims"]["xui"][0]["uhs"].get<std::string>();
  auto mc = net::post_json("https://api.minecraftservices.com/authentication/login_with_xbox",
                           {{"identityToken", "XBL3.0 x=" + uhs + ";" + x["Token"].get<std::string>()}});
  if (mc.status != 200) throw Error("Minecraft не принял вход. Если Client ID новый, Mojang должна его одобрить (форма на aka.ms/mce-reviewappid)");
  json m = mc.data();
  std::string token = m["access_token"].get<std::string>();
  auto prof = net::request("GET", "https://api.minecraftservices.com/minecraft/profile", "Authorization: Bearer " + token + "\r\n");
  if (prof.status != 200) throw Error("На этом аккаунте не куплен Minecraft");
  json p = prof.data();
  return {p["name"].get<std::string>(), p["id"].get<std::string>(), token, refresh, now() + m.value("expires_in", 86400LL)};
}

/// The whole sign-in; `show_code(code, url)` puts the code on the page.
inline Signed device_login(const std::string& client, const std::function<void(const std::string&, const std::string&)>& show_code) {
  if (client.empty()) throw Error("В лаунчере не указан Client ID для входа через Microsoft");
  cancel = false;
  auto dc = net::post_form(MS + "/devicecode", {{"client_id", client}, {"scope", "XboxLive.signin offline_access"}});
  json d = dc.data();
  if (dc.status != 200) throw Error("Microsoft не дал код входа: " + (d.is_object() ? d.value("error_description", std::string("проверь Client ID")) : "проверь Client ID"));
  show_code(d["user_code"].get<std::string>(), d.value("verification_uri", std::string("https://www.microsoft.com/link")));
  long long wait = d.value("interval", 5LL), until = now() + d.value("expires_in", 900LL);
  for (;;) {
    for (int i = 0; i < wait * 10; i++) {
      if (cancel) throw Error("Вход отменён");
      Sleep(100);
    }
    if (now() > until) throw Error("Код устарел, попробуй ещё раз");
    json t = net::post_form(MS + "/token", {{"grant_type", "urn:ietf:params:oauth:grant-type:device_code"}, {"client_id", client}, {"device_code", d["device_code"].get<std::string>()}}).data();
    std::string err = t.is_object() ? t.value("error", std::string()) : "bad";
    if (err.empty()) return minecraft(t["access_token"].get<std::string>(), t.value("refresh_token", std::string()));
    if (err == "slow_down")
      wait += 5;
    else if (err != "authorization_pending")
      throw Error("Вход не удался: " + (t.is_object() ? t.value("error_description", std::string("попробуй ещё раз")) : std::string("попробуй ещё раз")));
  }
}

/// A fresh Minecraft token from the saved Microsoft one (tokens live for a day).
inline Signed refresh(const std::string& client, const std::string& refresh_token) {
  auto r = net::post_form(MS + "/token", {{"grant_type", "refresh_token"}, {"client_id", client}, {"refresh_token", refresh_token}, {"scope", "XboxLive.signin offline_access"}});
  if (r.status != 200) throw Error("Вход через Microsoft устарел — войди ещё раз");
  json t = r.data();
  return minecraft(t["access_token"].get<std::string>(), t.value("refresh_token", refresh_token));
}

}  // namespace auth
