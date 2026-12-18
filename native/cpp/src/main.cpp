// A Minecraft launcher made with the AppleLauncher builder, in C++.
// The window is the page in ui/ (shown by WebView2 through the webview library); this program does the work the page asks for.
#include "auth.hpp"
#include "game.hpp"
#include <shellapi.h>
#include <webview/webview.h>

static fs::path exe_dir() {
  wchar_t buf[MAX_PATH * 4];
  GetModuleFileNameW(nullptr, buf, (DWORD)std::size(buf));
  return fs::path(buf).parent_path();
}

static std::string base64(const std::string& in) {
  static const char* t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  std::string out;
  size_t i = 0;
  for (; i + 2 < in.size(); i += 3) {
    unsigned n = ((unsigned char)in[i] << 16) | ((unsigned char)in[i + 1] << 8) | (unsigned char)in[i + 2];
    out += {t[n >> 18], t[(n >> 12) & 63], t[(n >> 6) & 63], t[n & 63]};
  }
  if (i + 1 == in.size()) {
    unsigned n = (unsigned char)in[i] << 16;
    out += {t[n >> 18], t[(n >> 12) & 63], '=', '='};
  } else if (i + 2 == in.size()) {
    unsigned n = ((unsigned char)in[i] << 16) | ((unsigned char)in[i + 1] << 8);
    out += {t[n >> 18], t[(n >> 12) & 63], t[(n >> 6) & 63], '='};
  }
  return out;
}

static long long millis() { return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count(); }

static int total_ram_mb() {
  MEMORYSTATUSEX m{sizeof m};
  return GlobalMemoryStatusEx(&m) ? (int)(m.ullTotalPhys / (1024 * 1024)) : 8192;
}

/// What the launcher knows and does; see native/README.md for the calls.
class App {
 public:
  json brand;
  webview_t w = nullptr;

  App() {
    fs::path dir = exe_dir();
    brand = game::read_json(dir / "brand.json");
    if (!brand.is_object())
      brand = {{"id", "my-launcher"}, {"name", "My Launcher"}, {"accent", "#0a84ff"}, {"theme", "dark"}, {"features", {"packs", "servers"}},
               {"auth", "offline"}, {"msClientId", ""}, {"welcome", ""}, {"css", ""}, {"look", json::object()}};
    std::string id;
    for (char c : game::str(brand, "id"))
      if (isalnum((unsigned char)c) || c == '-') id += c;
    if (id.empty()) id = "my-launcher";
    wchar_t* appdata = _wgetenv(L"APPDATA");
    fs::path base = appdata ? fs::path(appdata) : fs::path(L".");
    data_ = base / P(id);
    game_ = base / P("." + id);
    std::ifstream f(dir / "icon.png", std::ios::binary);
    if (f) icon_ = "data:image/png;base64," + base64(std::string(std::istreambuf_iterator<char>(f), {}));
    store_ = game::read_json(data_ / "launcher.json");
    if (!store_.is_object()) store_ = json::object();
    // (a named object: a temporary one would be gone before the loop reads it)
    const json defaults = {{"accounts", json::array()}, {"account", ""}, {"profiles", json::array()}, {"profile", ""}, {"servers", json::array()}, {"ram", 0}, {"setup", false}};
    for (auto& [k, v] : defaults.items())
      if (!store_.contains(k) || store_[k].is_null() || store_[k].is_array() != v.is_array()) store_[k] = v;
  }

  /// Tells the page what is happening: window.__event({...}), run on the window's thread.
  void emit(const json& e) {
    auto* js = new std::string("window.__event(" + e.dump() + ")");
    webview_dispatch(w, [](webview_t w, void* arg) {
      auto* s = static_cast<std::string*>(arg);
      webview_eval(w, s->c_str());
      delete s;
    }, js);
  }

  json handle(const std::string& method, const json& a) {
    auto text = [&](const char* k) { return game::str(a, k); };
    if (method == "brand") {
      json b = brand;
      b["icon"] = icon_;
      b["engine"] = "C++";
      return b;
    }
    if (method == "state") {
      setup();
      return state();
    }
    if (method == "versions") return game::releases();
    if (method == "save")
      return edit([&](json& s) {
        for (const char* k : {"account", "profile"})
          if (a.contains(k) && a[k].is_string()) s[k] = a[k];
        if (a.contains("ram") && a["ram"].is_number_integer()) s["ram"] = a["ram"];
        if (a.contains("servers") && a["servers"].is_array()) {
          json list = json::array();
          for (auto& x : a["servers"])
            if (x.is_object()) list.push_back({{"name", game::str(x, "name")}, {"address", game::str(x, "address")}});
          s["servers"] = list;
        }
      });
    if (method == "addProfile") {
      std::string loader = text("loader");
      if (loader != "vanilla" && loader != "fabric" && loader != "quilt") throw Error("Такого загрузчика нет");
      json p = {{"id", "p" + std::to_string(millis())}, {"name", text("name")}, {"minecraft", text("minecraft")}, {"loader", loader}};
      return edit([&](json& s) {
        s["profiles"].push_back(p);
        s["profile"] = p["id"];
      });
    }
    if (method == "removeProfile")
      return edit([&](json& s) {
        json keep = json::array();
        for (auto& p : s["profiles"])
          if (p["id"] != a.value("id", "")) keep.push_back(p);
        s["profiles"] = keep;
        if (!has(keep, s["profile"])) s["profile"] = keep.empty() ? "" : keep[0]["id"];
      });
    if (method == "loginOffline") {
      if (game::str(brand, "auth") == "microsoft") throw Error("В этом лаунчере вход только через Microsoft");
      std::string name = text("name");
      bool ok = name.size() >= 3 && name.size() <= 16;
      for (char c : name) ok = ok && (isalnum((unsigned char)c) || c == '_');
      if (!ok) throw Error("Ник: 3–16 латинских букв, цифр или _");
      std::string lower = name;
      for (auto& c : lower) c = (char)tolower((unsigned char)c);
      return remember({{"id", "off-" + lower}, {"name", name}, {"kind", "offline"}, {"uuid", game::offline_uuid(name)}});
    }
    if (method == "loginMicrosoft") {
      if (game::str(brand, "auth") == "offline") throw Error("В этом лаунчере вход только по нику");
      auto r = auth::device_login(game::str(brand, "msClientId"), [&](const std::string& code, const std::string& url) { emit({{"type", "mscode"}, {"code", code}, {"url", url}}); });
      return remember({{"id", "ms-" + r.uuid}, {"name", r.name}, {"kind", "microsoft"}, {"uuid", r.uuid}, {"token", r.token}, {"refresh", r.refresh}, {"expires", r.expires}});
    }
    if (method == "cancelLogin") {
      auth::cancel = true;
      return nullptr;
    }
    if (method == "logout")
      return edit([&](json& s) {
        json keep = json::array();
        for (auto& x : s["accounts"])
          if (x["id"] != a.value("id", "")) keep.push_back(x);
        s["accounts"] = keep;
        if (!has(keep, s["account"])) s["account"] = keep.empty() ? "" : keep[0]["id"];
      });
    if (method == "play") {
      if (playing_.exchange(true)) throw Error("Игра уже запускается");
      std::thread([this, profile = text("profile"), server = text("server")] {
        try {
          play(profile, server);
        } catch (const std::exception& e) {
          emit({{"type", "error"}, {"message", e.what()}});
        }
        playing_ = false;
      }).detach();
      return true;
    }
    if (method == "openFolder") {
      fs::create_directories(game_);
      ShellExecuteW(nullptr, L"open", game_.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
      return nullptr;
    }
    if (method == "openUrl") {
      std::string url = text("url");
      if (url.rfind("https://", 0) != 0) throw Error("Открываются только ссылки https");
      ShellExecuteW(nullptr, L"open", W(url).c_str(), nullptr, nullptr, SW_SHOWNORMAL);
      return nullptr;
    }
    throw Error("Неизвестный вызов " + method);
  }

 private:
  fs::path data_, game_;
  std::string icon_;
  json store_;
  std::mutex m_;
  std::atomic<bool> playing_{false};

  static bool has(const json& list, const json& id) {
    for (auto& x : list)
      if (x["id"] == id) return true;
    return false;
  }

  void save_store() {
    fs::create_directories(data_);
    std::ofstream(data_ / "launcher.json", std::ios::binary) << store_.dump(1);
  }

  /// First start: the builder's server and profile go into the lists.
  void setup() {
    std::lock_guard l(m_);
    if (store_["setup"] == true) return;
    json pack = brand.value("pack", json::object());
    std::string mc = game::str(pack, "minecraft"), loader = game::str(pack, "loader");
    if (loader != "fabric" && loader != "quilt") loader = "vanilla";
    if (mc.empty()) try {
        mc = game::latest_release();
      } catch (const std::exception&) {
        return;  // no internet yet: try again next time
      }
    std::string id = "p" + std::to_string(millis());
    store_["profiles"].push_back({{"id", id}, {"name", game::str(brand, "name", "Minecraft")}, {"minecraft", mc}, {"loader", loader}});
    store_["profile"] = id;
    json server = brand.value("server", json::object());
    if (!game::str(server, "address").empty())
      store_["servers"].push_back({{"name", game::str(server, "name", game::str(server, "address"))}, {"address", game::str(server, "address")}});
    store_["setup"] = true;
    save_store();
  }

  json state() {
    std::lock_guard l(m_);
    int top = std::max(total_ram_mb() - 1024, 2048);
    int ram = store_.value("ram", 0);
    json accounts = json::array();
    for (auto& x : store_["accounts"]) accounts.push_back({{"id", x["id"]}, {"name", x["name"]}, {"type", x["kind"]}});
    return {{"accounts", accounts}, {"account", store_["account"]}, {"profiles", store_["profiles"]}, {"profile", store_["profile"]},
            {"servers", store_["servers"]}, {"ram", ram ? std::min(ram, top) : std::max(2048, std::min(4096, top / 2))}, {"maxRam", top}};
  }

  json edit(const std::function<void(json&)>& change) {
    {
      std::lock_guard l(m_);
      change(store_);
      save_store();
    }
    return state();
  }

  json remember(const json& acc) {
    return edit([&](json& s) {
      json keep = json::array();
      for (auto& x : s["accounts"])
        if (x["id"] != acc["id"]) keep.push_back(x);
      keep.push_back(acc);
      s["accounts"] = keep;
      s["account"] = acc["id"];
    });
  }

  void play(const std::string& profile_id, const std::string& server) {
    json profile, account;
    int ram;
    {
      std::lock_guard l(m_);
      for (auto& p : store_["profiles"])
        if (p["id"] == profile_id) profile = p;
      for (auto& x : store_["accounts"])
        if (x["id"] == store_["account"]) account = x;
      ram = store_.value("ram", 0);
    }
    if (profile.is_null()) throw Error("Сборка не найдена");
    if (account.is_null()) throw Error("Сначала войди в аккаунт");
    if (game::str(account, "kind") == "microsoft" && account.value("expires", 0LL) < auth::now() + 300) {
      emit({{"type", "progress"}, {"text", "Вход в Microsoft"}, {"done", 0}, {"total", 0}});
      auto r = auth::refresh(game::str(brand, "msClientId"), game::str(account, "refresh"));
      account["token"] = r.token, account["refresh"] = r.refresh, account["expires"] = r.expires;
      remember(account);
    }
    std::string token = game::str(account, "token");
    game::Launch l{game_, game::str(profile, "minecraft"), game::str(profile, "loader"), game_ / "instances" / P(game::str(profile, "id")), ram ? ram : 4096,
                   game::str(account, "name"), game::str(account, "uuid"), token.empty() ? "0" : token, game::str(account, "kind") == "microsoft", server,
                   game::str(brand, "id", "launcher")};
    HANDLE proc = game::launch(l, [&](const std::string& text, size_t done, size_t total) { emit({{"type", "progress"}, {"text", text}, {"done", done}, {"total", total}}); });
    emit({{"type", "running"}});
    WaitForSingleObject(proc, INFINITE);
    DWORD code = 0;
    GetExitCodeProcess(proc, &code);
    CloseHandle(proc);
    emit({{"type", "exit"}, {"code", code}});
  }
};

/// file:///C:/.../ui/index.html with everything but plain letters percent-encoded (folders may have Russian names).
static std::string file_url(const fs::path& p) {
  std::string s = U(p.wstring()), out = "file:///";
  for (unsigned char c : s) {
    if (c == '\\')
      out += '/';
    else if (isalnum(c) || strchr("/:-_.~", c))
      out += (char)c;
    else {
      char b[4];
      snprintf(b, sizeof b, "%%%02X", c);
      out += b;
    }
  }
  return out;
}

int WINAPI wWinMain(HINSTANCE, HINSTANCE, LPWSTR, int) {
  App app;
  webview_t w = webview_create(0, nullptr);
  app.w = w;
  webview_set_title(w, game::str(app.brand, "name", "Launcher").c_str());
  webview_set_size(w, 820, 560, WEBVIEW_HINT_MIN);
  webview_set_size(w, 1180, 760, WEBVIEW_HINT_NONE);

  // the window shows the program's own icon (the builder puts the launcher's icon into the program file)
  wchar_t self[MAX_PATH * 4];
  GetModuleFileNameW(nullptr, self, (DWORD)std::size(self));
  if (HICON big = ExtractIconW(GetModuleHandleW(nullptr), self, 0); big && big != (HICON)1) {
    SendMessageW((HWND)webview_get_window(w), WM_SETICON, ICON_BIG, (LPARAM)big);
    SendMessageW((HWND)webview_get_window(w), WM_SETICON, ICON_SMALL, (LPARAM)big);
  }

  // a call from the page: window.__call(method, argsJson) → {"ok": ...} or {"error": "..."}
  webview_bind(w, "__call", [](const char* id, const char* req, void* arg) {
    auto* app = static_cast<App*>(arg);
    std::thread([app, id = std::string(id), req = std::string(req)] {
      json answer;
      try {
        json params = json::parse(req);
        json args = json::parse(params.at(1).get<std::string>(), nullptr, false);
        answer = {{"ok", app->handle(params.at(0).get<std::string>(), args.is_discarded() ? json::object() : args)}};
      } catch (const std::exception& e) {
        answer = {{"error", e.what()}};
      }
      webview_return(app->w, id.c_str(), 0, answer.dump().c_str());
    }).detach();
  }, &app);

  fs::path ui = exe_dir() / "ui";
  if (!fs::exists(ui / "index.html")) ui = exe_dir() / ".." / ".." / "ui";  // while developing: native/cpp/build → native/ui
  webview_navigate(w, file_url(ui / "index.html").c_str());
  webview_run(w);
  webview_destroy(w);
  return 0;
}
