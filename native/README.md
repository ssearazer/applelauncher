# Лаунчеры на Rust, Python и C++

Конструктор AppleLauncher собирает лаунчер не только на Electron, но и на Rust, Python и C++.
Каждый такой лаунчер — маленькая настоящая программа на своём языке. Она сама скачивает Minecraft,
Java, библиотеки, Fabric или Quilt, сама входит в аккаунт Microsoft и сама запускает игру.

Окно у всех трёх общее: страница `ui/` на HTML, CSS и JS. Поэтому все варианты дизайна
из конструктора (меню, скругления, шрифт, анимация запуска, фон) работают на любом языке.

```
native/
  ui/        окно лаунчера (общее)
  rust/      лаунчер на Rust (wry — окно WebView2)
  python/    лаунчер на Python (pywebview)
  cpp/       лаунчер на C++ (webview + WinHTTP)
```

Готовый лаунчер — это папка:

```
Мой лаунчер.exe   программа
ui/               окно; его можно править без перекомпиляции
brand.json        название, цвет, дизайн, сервер, сборка — из конструктора
icon.png          иконка
source/           исходный код, чтобы менять и собирать заново
```

## Как страница говорит с программой

Страница вызывает `call(метод, аргументы)`. Программа отвечает JSON `{"ok": ...}` или `{"error": "текст"}`.
О ходе дел программа сообщает событиями `window.__event({...})`.

| Метод | Аргументы | Ответ |
|---|---|---|
| `brand` | — | brand.json, а в `icon` — картинка как data URL |
| `state` | — | `{accounts, account, profiles, profile, servers, ram, maxRam}` |
| `versions` | — | список релизов Minecraft, новые первыми |
| `save` | любые из `account, profile, servers, ram` | новое состояние |
| `addProfile` | `name, minecraft, loader` (`vanilla`, `fabric`, `quilt`) | новое состояние |
| `removeProfile` | `id` | новое состояние |
| `loginOffline` | `name` | новое состояние |
| `loginMicrosoft` | — | новое состояние, когда вход закончен (код приходит событием `mscode`) |
| `cancelLogin` | — | — |
| `logout` | `id` | новое состояние |
| `play` | `profile, server` | `true`, когда началась подготовка |
| `openFolder` | — | — |
| `openUrl` | `url` | — |

События: `progress {text, done, total}`, `running`, `exit {code}`, `mscode {code, url}`, `error {message}`.

Как страница достаёт `call` в каждом языке:
- Rust: `window.ipc.postMessage({id, method, args})`, ответ — `window.__reply(id, json)`;
- Python: `window.pywebview.api.call(method, args)`;
- C++: `window.__call(method, args)` (функция, привязанная через `webview_bind`).

## Как запускается игра (одинаково во всех языках)

1. Список версий: `https://piston-meta.mojang.com/mc/game/version_manifest_v2.json`, из него — JSON нужной версии.
2. Fabric: `https://meta.fabricmc.net/v2/versions/loader/<mc>` (первый загрузчик), затем
   `.../<mc>/<loader>/profile/json`. Quilt — то же на `https://meta.quiltmc.org/v3/`.
   Библиотеки загрузчика идут первыми, `mainClass` и аргументы — от загрузчика плюс ванильные.
3. Java: версия берёт `javaVersion.component`. Список файлов —
   `https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json`,
   раздел `windows-x64`. Всё скачивается в `runtime/<component>/`.
4. Библиотеки: `downloads.artifact` или maven-имя `группа:имя:версия` + `url`. Правила `rules` проверяются для Windows.
   Старые нативные библиотеки (`natives.windows`) распаковываются в папку `natives`.
5. Ресурсы: индекс `assetIndex`, файлы — `https://resources.download.minecraft.net/<2 буквы>/<хеш>`.
6. Каждый файл проверяется по SHA-1 и скачивается заново, если не совпал.
7. Аргументы собираются из `arguments.jvm/game` (или старого `minecraftArguments`), `${…}` заменяются.
   Вход на сервер: `--quickPlayMultiplayer адрес` (1.20+) или `--server адрес --port порт`.

Ник без пароля получает UUID как в Minecraft: UUID v3 от `OfflinePlayer:<ник>`.

Вход Microsoft: код устройства (`/consumers/oauth2/v2.0/devicecode`), затем Xbox Live, XSTS
и `api.minecraftservices.com`. Нужен свой Client ID из Azure с включённым «Allow public client flows».

## Сборка

- Rust: `cargo build --release` в `native/rust`.
- Python: `pip install -r requirements.txt`, затем `pyinstaller launcher.spec` в `native/python`.
- C++: CMake и Visual Studio 2022, `cmake -B build && cmake --build build --config Release` в `native/cpp`
  (или LLVM MinGW; webview 0.12 и nlohmann/json CMake скачает сам).

Готовые программы собирает GitHub Actions (`.github/workflows/native.yml`) и прикладывает к выпуску AppleLauncher
как `native-rust.zip`, `native-python.zip`, `native-cpp.zip`. Конструктор скачивает нужный архив при сборке.
В архиве: `launcher.exe`, папка `ui` и `source` (исходники этого языка). Конструктор переименовывает программу,
ставит в неё иконку и название, кладёт рядом `brand.json` и `icon.png`. Чтобы проверить конструктор без выпуска,
положите свои `native-*.zip` в папку и запустите AppleLauncher из исходников с `APPLELAUNCHER_NATIVE_DIR=<папка>`.
