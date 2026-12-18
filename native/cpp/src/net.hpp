// Talking to the internet with WinHTTP: JSON requests and file downloads checked by SHA-1.
#pragma once
#include <windows.h>
#include <winhttp.h>
#include <bcrypt.h>
#include <atomic>
#include <cctype>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <functional>
#include <mutex>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>
#include <nlohmann/json.hpp>

namespace fs = std::filesystem;
using json = nlohmann::json;

/// A problem worth showing to the player as it is (UTF-8 text).
struct Error : std::runtime_error {
  using std::runtime_error::runtime_error;
};

inline std::wstring W(const std::string& s) {
  if (s.empty()) return {};
  int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), nullptr, 0);
  std::wstring w(n, 0);
  MultiByteToWideChar(CP_UTF8, 0, s.data(), (int)s.size(), w.data(), n);
  return w;
}
inline std::string U(const std::wstring& w) {
  if (w.empty()) return {};
  int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), nullptr, 0, nullptr, nullptr);
  std::string s(n, 0);
  WideCharToMultiByte(CP_UTF8, 0, w.data(), (int)w.size(), s.data(), n, nullptr, nullptr);
  return s;
}
inline fs::path P(const std::string& utf8) { return fs::path(W(utf8)); }
inline std::string U(const fs::path& p) { return U(p.wstring()); }

namespace net {

struct Answer {
  int status = 0;
  std::string body;
  json data() const { return json::parse(body, nullptr, false); }
};

inline HINTERNET session() {
  static HINTERNET s = [] {
    HINTERNET h = WinHttpOpen(L"launcher-made-with-applelauncher/1.0", WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0);
    DWORD tls = WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_2 | WINHTTP_FLAG_SECURE_PROTOCOL_TLS1_3;
    WinHttpSetOption(h, WINHTTP_OPTION_SECURE_PROTOCOLS, &tls, sizeof tls);
    WinHttpSetTimeouts(h, 15000, 15000, 30000, 60000);
    return h;
  }();
  return s;
}

inline std::string host_of(const std::string& url) {
  auto a = url.find("://");
  auto b = url.find('/', a == std::string::npos ? 0 : a + 3);
  return url.substr(a == std::string::npos ? 0 : a + 3, b == std::string::npos ? std::string::npos : b - a - 3);
}

/// One request; `sink` gets the body piece by piece (for files), otherwise it is collected into the answer.
inline Answer request(const std::string& method, const std::string& url, const std::string& headers = "", const std::string& body = "",
                      const std::function<void(const char*, size_t)>& sink = nullptr) {
  std::wstring wurl = W(url);
  URL_COMPONENTS c{sizeof c};
  wchar_t hostname[256], path[4096];
  c.lpszHostName = hostname;
  c.dwHostNameLength = 256;
  c.lpszUrlPath = path;
  c.dwUrlPathLength = 4096;
  if (!WinHttpCrackUrl(wurl.c_str(), 0, 0, &c)) throw Error("Неверная ссылка: " + url);
  HINTERNET con = WinHttpConnect(session(), hostname, c.nPort, 0);
  if (!con) throw Error("Нет связи с " + host_of(url));
  HINTERNET req = WinHttpOpenRequest(con, W(method).c_str(), path, nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES,
                                     c.nScheme == INTERNET_SCHEME_HTTPS ? WINHTTP_FLAG_SECURE : 0);
  auto close = [&] {
    if (req) WinHttpCloseHandle(req);
    WinHttpCloseHandle(con);
  };
  std::wstring wh = W(headers);
  BOOL ok = req && WinHttpSendRequest(req, wh.empty() ? WINHTTP_NO_ADDITIONAL_HEADERS : wh.c_str(), (DWORD)-1L, (LPVOID)body.data(), (DWORD)body.size(),
                                      (DWORD)body.size(), 0) &&
            WinHttpReceiveResponse(req, nullptr);
  if (!ok) {
    close();
    throw Error("Нет связи с " + host_of(url));
  }
  Answer a;
  DWORD status = 0, size = sizeof status;
  WinHttpQueryHeaders(req, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_HEADER_NAME_BY_INDEX, &status, &size, WINHTTP_NO_HEADER_INDEX);
  a.status = (int)status;
  std::vector<char> buf(1 << 16);
  for (;;) {
    DWORD got = 0;
    if (!WinHttpReadData(req, buf.data(), (DWORD)buf.size(), &got)) {
      close();
      throw Error("Связь оборвалась: " + host_of(url));
    }
    if (got == 0) break;
    if (sink && a.status == 200)
      sink(buf.data(), got);
    else
      a.body.append(buf.data(), got);
  }
  close();
  return a;
}

inline json get_json(const std::string& url) {
  Answer a = request("GET", url);
  if (a.status != 200) throw Error(host_of(url) + " ответил " + std::to_string(a.status));
  json j = a.data();
  if (j.is_discarded()) throw Error(host_of(url) + " прислал непонятный ответ");
  return j;
}

inline std::string form_escape(const std::string& s) {
  std::string out;
  for (unsigned char ch : s) {
    if (isalnum(ch) || ch == '-' || ch == '_' || ch == '.' || ch == '~')
      out += (char)ch;
    else {
      char b[4];
      snprintf(b, sizeof b, "%%%02X", ch);
      out += b;
    }
  }
  return out;
}

inline Answer post_form(const std::string& url, const std::vector<std::pair<std::string, std::string>>& form) {
  std::string body;
  for (auto& [k, v] : form) body += (body.empty() ? "" : "&") + form_escape(k) + "=" + form_escape(v);
  return request("POST", url, "Content-Type: application/x-www-form-urlencoded\r\n", body);
}

inline Answer post_json(const std::string& url, const json& body) {
  return request("POST", url, "Content-Type: application/json\r\nAccept: application/json\r\n", body.dump());
}

/// A hash of a file or text with Windows' own cryptography ("SHA1" or "MD5").
inline std::vector<unsigned char> digest(LPCWSTR alg, const std::function<bool(BCRYPT_HASH_HANDLE)>& feed) {
  BCRYPT_ALG_HANDLE a = nullptr;
  BCRYPT_HASH_HANDLE h = nullptr;
  DWORD len = 0, got = 0;
  BCryptOpenAlgorithmProvider(&a, alg, nullptr, 0);
  BCryptGetProperty(a, BCRYPT_HASH_LENGTH, (PUCHAR)&len, sizeof len, &got, 0);
  std::vector<unsigned char> out(len);
  BCryptCreateHash(a, &h, nullptr, 0, nullptr, 0, 0);
  bool ok = feed(h);
  BCryptFinishHash(h, out.data(), len, 0);
  BCryptDestroyHash(h);
  BCryptCloseAlgorithmProvider(a, 0);
  return ok ? out : std::vector<unsigned char>{};
}

inline std::string hex(const std::vector<unsigned char>& v) {
  std::string s;
  char b[3];
  for (auto c : v) snprintf(b, 3, "%02x", c), s += b;
  return s;
}

inline std::string sha1_file(const fs::path& path) {
  return hex(digest(BCRYPT_SHA1_ALGORITHM, [&](BCRYPT_HASH_HANDLE h) {
    std::ifstream f(path, std::ios::binary);
    if (!f) return false;
    std::vector<char> buf(1 << 16);
    while (f) {
      f.read(buf.data(), buf.size());
      if (f.gcount()) BCryptHashData(h, (PUCHAR)buf.data(), (ULONG)f.gcount(), 0);
    }
    return true;
  }));
}

/// One file to have on disk.
struct Job {
  std::string url;
  fs::path path;
  std::string sha1;
};

inline bool ready(const Job& j) {
  std::error_code e;
  if (!fs::exists(j.path, e)) return false;
  return j.sha1.empty() || sha1_file(j.path) == j.sha1;
}

/// Download one file (into name.part first, so a broken download never looks finished).
inline void download(const Job& j) {
  if (ready(j)) return;
  fs::create_directories(j.path.parent_path());
  fs::path tmp = j.path;
  tmp += L".part";
  std::string last;
  for (int attempt = 0; attempt < 3; attempt++) {
    try {
      Answer a;
      {
        std::ofstream out(tmp, std::ios::binary | std::ios::trunc);
        a = request("GET", j.url, "", "", [&](const char* d, size_t n) { out.write(d, n); });
      }
      if (a.status != 200) {
        last = host_of(j.url) + " ответил " + std::to_string(a.status);
        continue;
      }
      if (!j.sha1.empty() && sha1_file(tmp) != j.sha1) {
        last = "файл повреждён: " + j.url;
        continue;
      }
      fs::rename(tmp, j.path);
      return;
    } catch (const std::exception& e) {
      last = e.what();
    }
  }
  std::error_code e;
  fs::remove(tmp, e);
  throw Error("Не скачалось: " + last);
}

/// Download many files with 16 threads at once, reporting how many are done.
inline void download_all(const std::vector<Job>& jobs, const std::function<void(size_t, size_t)>& progress) {
  std::atomic<size_t> next{0}, done{0};
  std::mutex m;
  std::string failed;
  std::vector<std::thread> workers;
  for (int t = 0; t < 16; t++)
    workers.emplace_back([&] {
      for (;;) {
        {
          std::lock_guard l(m);
          if (!failed.empty()) return;
        }
        size_t i = next++;
        if (i >= jobs.size()) return;
        try {
          download(jobs[i]);
        } catch (const std::exception& e) {
          std::lock_guard l(m);
          failed = e.what();
          return;
        }
        size_t n = ++done;
        if (n % 8 == 0 || n == jobs.size()) {
          std::lock_guard l(m);
          progress(n, jobs.size());
        }
      }
    });
  for (auto& w : workers) w.join();
  if (!failed.empty()) throw Error(failed);
}

}  // namespace net
