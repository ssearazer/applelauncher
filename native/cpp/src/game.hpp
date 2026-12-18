// Getting Minecraft ready and starting it: the version, Fabric or Quilt, Java, libraries, assets, then the java command.
#pragma once
#include <map>
#include <set>
#include "net.hpp"

namespace game {

inline const std::string MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
inline const std::string JAVA = "https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json";
inline const std::string ASSETS = "https://resources.download.minecraft.net";

using Progress = std::function<void(const std::string&, size_t, size_t)>;

inline std::string str(const json& j, const char* key, const std::string& def = "") {
  auto it = j.find(key);
  return it != j.end() && it->is_string() ? it->get<std::string>() : def;
}

/// Releases, newest first.
inline std::vector<std::string> releases() {
  std::vector<std::string> out;
  for (auto& v : net::get_json(MANIFEST)["versions"])
    if (str(v, "type") == "release") out.push_back(str(v, "id"));
  return out;
}

inline std::string latest_release() { return net::get_json(MANIFEST)["latest"]["release"].get<std::string>(); }

inline json read_json(const fs::path& p) {
  std::ifstream f(p, std::ios::binary);
  if (!f) return nullptr;
  json j = json::parse(f, nullptr, false);
  return j.is_discarded() ? json(nullptr) : j;
}

inline void write_json(const fs::path& p, const json& j) {
  fs::create_directories(p.parent_path());
  std::ofstream(p, std::ios::binary) << j.dump();
}

/// The version's own description from Mojang (kept on disk, so a second start works without internet).
inline json vanilla(const fs::path& root, const std::string& id) {
  fs::path file = root / "versions" / P(id) / P(id + ".json");
  json v = read_json(file);
  if (v.is_object()) return v;
  for (auto& e : net::get_json(MANIFEST)["versions"])
    if (str(e, "id") == id) {
      v = net::get_json(str(e, "url"));
      write_json(file, v);
      return v;
    }
  throw Error("Версии " + id + " нет у Mojang");
}

/// Fabric's or Quilt's addition to the version: its libraries, main class and arguments.
inline json loader_profile(const fs::path& root, const std::string& loader, const std::string& mc) {
  std::string base = loader == "fabric" ? "https://meta.fabricmc.net/v2" : loader == "quilt" ? "https://meta.quiltmc.org/v3" : "";
  if (base.empty()) return nullptr;
  fs::path file = root / "versions" / P(loader + "-" + mc) / "profile.json";
  try {
    json list = net::get_json(base + "/versions/loader/" + mc);
    if (!list.is_array() || list.empty()) throw Error(loader + " не поддерживает Minecraft " + mc);
    // the newest stable loader (Quilt marks none as stable, so: the newest without "-beta")
    json pick = list[0];
    for (auto& e : list) {
      std::string v = str(e["loader"], "version");
      if (e["loader"].contains("stable") ? e["loader"]["stable"] == true : v.find('-') == std::string::npos) {
        pick = e;
        break;
      }
    }
    json p = net::get_json(base + "/versions/loader/" + mc + "/" + pick["loader"]["version"].get<std::string>() + "/profile/json");
    write_json(file, p);
    return p;
  } catch (const Error&) {
    json cached = read_json(file);
    if (cached.is_object()) return cached;
    throw;
  }
}

/// Whether a library or an argument applies on Windows (features such as the demo mode are all off).
inline bool allowed(const json& rules) {
  if (!rules.is_array()) return true;
  bool ok = false;
  for (auto& r : rules) {
    if (r.contains("features")) continue;
    json os = r.value("os", json::object());
    if (str(os, "name", "windows") == "windows" && str(os, "arch") != "x86") ok = str(r, "action") == "allow";
  }
  return ok;
}

inline std::vector<std::string> split(const std::string& s, char sep) {
  std::vector<std::string> out;
  size_t a = 0, b;
  while ((b = s.find(sep, a)) != std::string::npos) out.push_back(s.substr(a, b - a)), a = b + 1;
  out.push_back(s.substr(a));
  return out;
}

/// "group:name:version[:classifier]" → its path in a maven repository.
inline std::string maven_path(const std::string& name) {
  std::string coords = name, ext = "jar";
  if (auto at = name.find('@'); at != std::string::npos) coords = name.substr(0, at), ext = name.substr(at + 1);
  auto p = split(coords, ':');
  std::string g = p[0];
  for (auto& ch : g)
    if (ch == '.') ch = '/';
  std::string v = p.size() > 2 ? p[2] : "";
  std::string file = p.size() > 3 ? p[1] + "-" + v + "-" + p[3] + "." + ext : p[1] + "-" + v + "." + ext;
  return g + "/" + p[1] + "/" + v + "/" + file;
}

/// group:name(:classifier) — two versions of one library must not both be on the class path.
inline std::string lib_key(const std::string& name) {
  auto p = split(name, ':');
  if (p.size() >= 4) return p[0] + ":" + p[1] + ":" + p[3];
  return p.size() >= 2 ? p[0] + ":" + p[1] : name;
}

/// Runs a program and waits for it (used for Windows' own tar.exe, which unpacks .jar files).
inline DWORD run_and_wait(std::wstring cmd) {
  STARTUPINFOW si{sizeof si};
  PROCESS_INFORMATION pi{};
  if (!CreateProcessW(nullptr, cmd.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) return (DWORD)-1;
  WaitForSingleObject(pi.hProcess, INFINITE);
  DWORD code = 0;
  GetExitCodeProcess(pi.hProcess, &code);
  CloseHandle(pi.hThread);
  CloseHandle(pi.hProcess);
  return code;
}

/// Quoting by Windows' rules, so paths with spaces reach java whole.
inline std::wstring quote(const std::wstring& a) {
  if (!a.empty() && a.find_first_of(L" \t\"") == std::wstring::npos) return a;
  std::wstring out = L"\"";
  size_t slashes = 0;
  for (wchar_t ch : a) {
    if (ch == L'\\') {
      slashes++;
      continue;
    }
    out.append(ch == L'"' ? slashes * 2 + 1 : slashes, L'\\');
    slashes = 0;
    out += ch;
  }
  out.append(slashes * 2, L'\\');
  return out + L"\"";
}

/// Mojang's Java for this version, downloaded once into runtime/<component>.
inline fs::path java_runtime(const fs::path& root, const std::string& component, const Progress& progress) {
  fs::path dir = root / "runtime" / P(component);
  fs::path java = dir / "bin" / "javaw.exe";
  if (fs::exists(java) && fs::exists(dir / ".ready")) return java;
  progress("Java", 0, 0);
  json all = net::get_json(JAVA);
  json list = all["windows-x64"].value(component, json::array());
  if (list.empty()) throw Error("Mojang не даёт Java «" + component + "» для Windows");
  json manifest = net::get_json(list[0]["manifest"]["url"].get<std::string>());
  std::vector<net::Job> jobs;
  for (auto& [path, f] : manifest["files"].items()) {
    fs::path target = dir / P(path);
    if (str(f, "type") == "directory")
      fs::create_directories(target);
    else if (str(f, "type") == "file")
      jobs.push_back({str(f["downloads"]["raw"], "url"), target, str(f["downloads"]["raw"], "sha1")});
  }
  net::download_all(jobs, [&](size_t d, size_t t) { progress("Java", d, t); });
  std::ofstream(dir / ".ready") << "ok";
  return java;
}

struct Assets {
  fs::path root;
  std::string index;
  fs::path legacy;
};

/// Downloads the sounds, languages and textures.
inline Assets assets(const fs::path& root, const json& van, const fs::path& instance, const Progress& progress) {
  fs::path dir = root / "assets";
  json ai = van["assetIndex"];
  std::string id = str(ai, "id", "legacy");
  fs::path index_file = dir / "indexes" / P(id + ".json");
  net::download({str(ai, "url"), index_file, str(ai, "sha1")});
  json index = read_json(index_file);
  std::vector<net::Job> jobs;
  for (auto& [name, o] : index["objects"].items()) {
    std::string h = str(o, "hash");
    if (h.size() > 2) jobs.push_back({ASSETS + "/" + h.substr(0, 2) + "/" + h, dir / "objects" / P(h.substr(0, 2)) / P(h), h});
  }
  net::download_all(jobs, [&](size_t d, size_t t) { progress("Ресурсы", d, t); });
  // versions before 1.7 read assets by name, not by hash
  bool map = index.value("map_to_resources", false);
  fs::path legacy = map ? instance / "resources" : dir / "virtual" / P(id);
  if (map || index.value("virtual", false))
    for (auto& [name, o] : index["objects"].items()) {
      std::string h = str(o, "hash");
      fs::path to = legacy / P(name);
      if (!fs::exists(to) && h.size() > 2) {
        fs::create_directories(to.parent_path());
        fs::copy_file(dir / "objects" / P(h.substr(0, 2)) / P(h), to);
      }
    }
  return {dir, id, legacy};
}

struct Launch {
  fs::path root;
  std::string minecraft, loader;
  fs::path instance;
  int ram_mb;
  std::string name, uuid, token;
  bool microsoft;
  std::string server, launcher_name;
};

/// Downloads what is missing and starts the game; returns the running process.
inline HANDLE launch(const Launch& l, const Progress& progress) {
  progress("Описание версии", 0, 0);
  json van = vanilla(l.root, l.minecraft);
  json prof = loader_profile(l.root, l.loader, l.minecraft);
  fs::path java = java_runtime(l.root, van.contains("javaVersion") ? str(van["javaVersion"], "component", "jre-legacy") : "jre-legacy", progress);

  // libraries: the loader's first, then Minecraft's
  fs::path libs = l.root / "libraries";
  std::vector<net::Job> jobs;
  std::vector<fs::path> classpath, natives;
  std::set<std::string> seen;
  json all = json::array();
  if (prof.is_object())
    for (auto& x : prof.value("libraries", json::array())) all.push_back(x);
  for (auto& x : van.value("libraries", json::array())) all.push_back(x);
  for (auto& lib : all) {
    if (!allowed(lib.value("rules", json(nullptr)))) continue;
    std::string name = str(lib, "name");
    if (!seen.insert(lib_key(name)).second && !lib.contains("natives")) continue;
    json art = lib.contains("downloads") ? lib["downloads"].value("artifact", json(nullptr)) : json(nullptr);
    if (art.is_object() && !str(art, "path").empty()) {
      fs::path file = libs / P(str(art, "path"));
      if (!str(art, "url").empty()) jobs.push_back({str(art, "url"), file, str(art, "sha1")});
      classpath.push_back(file);
    } else if (!lib.contains("downloads") && !name.empty()) {
      std::string path = maven_path(name), base = str(lib, "url", "https://libraries.minecraft.net/");
      while (!base.empty() && base.back() == '/') base.pop_back();
      fs::path file = libs / P(path);
      jobs.push_back({base + "/" + path, file, str(lib, "sha1")});
      classpath.push_back(file);
    }
    // old versions: native .dll files packed in a separate jar
    if (lib.contains("natives") && lib["natives"].contains("windows")) {
      std::string cls = lib["natives"]["windows"].get<std::string>();
      if (auto at = cls.find("${arch}"); at != std::string::npos) cls.replace(at, 7, "64");
      json n = lib["downloads"]["classifiers"].value(cls, json(nullptr));
      if (n.is_object()) {
        fs::path file = libs / P(str(n, "path"));
        jobs.push_back({str(n, "url"), file, str(n, "sha1")});
        natives.push_back(file);
      }
    }
  }
  fs::path client = l.root / "versions" / P(l.minecraft) / P(l.minecraft + ".jar");
  jobs.push_back({str(van["downloads"]["client"], "url"), client, str(van["downloads"]["client"], "sha1")});
  classpath.push_back(client);
  net::download_all(jobs, [&](size_t d, size_t t) { progress("Библиотеки", d, t); });

  fs::path natives_dir = l.root / "versions" / P(l.minecraft) / "natives";
  fs::create_directories(natives_dir);
  for (auto& jar : natives)
    run_and_wait(L"tar.exe -xf " + quote(jar.wstring()) + L" -C " + quote(natives_dir.wstring()) + L" --exclude META-INF");

  Assets a = assets(l.root, van, l.instance, progress);

  progress("Запуск", 0, 0);
  fs::create_directories(l.instance);
  std::string cp;
  for (auto& c : classpath) cp += (cp.empty() ? "" : ";") + U(c);
  std::map<std::string, std::string> vars = {
      {"auth_player_name", l.name}, {"version_name", l.minecraft}, {"game_directory", U(l.instance)}, {"assets_root", U(a.root)},
      {"game_assets", U(a.legacy)}, {"assets_index_name", a.index}, {"auth_uuid", l.uuid}, {"auth_access_token", l.token},
      {"auth_session", l.token}, {"clientid", ""}, {"auth_xuid", ""}, {"user_type", l.microsoft ? "msa" : "legacy"},
      {"version_type", "release"}, {"user_properties", "{}"}, {"natives_directory", U(natives_dir)}, {"launcher_name", l.launcher_name},
      {"launcher_version", "1.0"}, {"classpath", cp}, {"library_directory", U(libs)}, {"classpath_separator", ";"}};
  auto fill = [&](std::string s) {
    for (auto& [k, v] : vars) {
      std::string key = "${" + k + "}";
      for (size_t at; (at = s.find(key)) != std::string::npos;) s.replace(at, key.size(), v);
    }
    return s;
  };
  auto collect = [&](const json& list, std::vector<std::string>& out) {
    if (!list.is_array()) return;
    for (auto& x : list) {
      if (x.is_string())
        out.push_back(fill(x.get<std::string>()));
      else if (allowed(x.value("rules", json(nullptr)))) {
        json v = x["value"];
        if (v.is_string()) out.push_back(fill(v.get<std::string>()));
        if (v.is_array())
          for (auto& y : v) out.push_back(fill(y.get<std::string>()));
      }
    }
  };
  auto args_of = [](const json& j, const char* kind) { return j.is_object() && j.contains("arguments") ? j["arguments"].value(kind, json(nullptr)) : json(nullptr); };

  std::vector<std::string> jvm = {"-Xmx" + std::to_string(l.ram_mb) + "M", "-Xms512M", "-Dlog4j2.formatMsgNoLookups=true"}, gameArgs;
  if (van.contains("arguments")) {
    collect(args_of(prof, "jvm"), jvm);
    collect(args_of(van, "jvm"), jvm);
    collect(args_of(van, "game"), gameArgs);
    collect(args_of(prof, "game"), gameArgs);
  } else {
    jvm.push_back(fill("-Djava.library.path=${natives_directory}"));
    jvm.push_back("-cp");
    jvm.push_back(cp);
    for (auto& x : split(str(van, "minecraftArguments"), ' '))
      if (!x.empty()) gameArgs.push_back(fill(x));
    collect(args_of(prof, "game"), gameArgs);
  }
  if (!l.server.empty()) {
    if (args_of(van, "game").dump().find("quickPlayMultiplayer") != std::string::npos) {
      gameArgs.push_back("--quickPlayMultiplayer");
      gameArgs.push_back(l.server);
    } else {
      std::string host = l.server, port = "25565";
      if (auto c = l.server.rfind(':'); c != std::string::npos && c + 1 < l.server.size() && isdigit((unsigned char)l.server[c + 1]))
        host = l.server.substr(0, c), port = l.server.substr(c + 1);
      gameArgs.insert(gameArgs.end(), {"--server", host, "--port", port});
    }
  }
  std::string main_class = prof.is_object() ? str(prof, "mainClass") : "";
  if (main_class.empty()) main_class = str(van, "mainClass", "net.minecraft.client.main.Main");

  std::wstring cmd = quote(java.wstring());
  for (auto& x : jvm) cmd += L" " + quote(W(x));
  cmd += L" " + quote(W(main_class));
  for (auto& x : gameArgs) cmd += L" " + quote(W(x));
  STARTUPINFOW si{sizeof si};
  PROCESS_INFORMATION pi{};
  std::wstring cwd = l.instance.wstring();
  if (!CreateProcessW(nullptr, cmd.data(), nullptr, nullptr, FALSE, 0, nullptr, cwd.c_str(), &si, &pi))
    throw Error("Не получилось запустить Java (код " + std::to_string(GetLastError()) + ")");
  CloseHandle(pi.hThread);
  return pi.hProcess;
}

/// The UUID Minecraft gives a nickname without an account: version 3 of "OfflinePlayer:<name>".
inline std::string offline_uuid(const std::string& name) {
  std::string text = "OfflinePlayer:" + name;
  auto h = net::digest(BCRYPT_MD5_ALGORITHM, [&](BCRYPT_HASH_HANDLE x) { return BCryptHashData(x, (PUCHAR)text.data(), (ULONG)text.size(), 0) == 0; });
  h[6] = (h[6] & 0x0f) | 0x30;
  h[8] = (h[8] & 0x3f) | 0x80;
  return net::hex(h);
}

}  // namespace game
