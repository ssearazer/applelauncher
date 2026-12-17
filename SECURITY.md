# Безопасность / Security

## Поддерживаемые версии

Исправления безопасности выходят только для последней версии AppleLauncher. Лаунчер обновляется сам; если автообновление выключено, скачайте свежий выпуск со страницы [Releases](https://github.com/ssearazer/applelauncher/releases/latest).

| Версия | Исправления безопасности |
| --- | --- |
| Последний выпуск | ✅ |
| Более старые | ❌ |

## Как сообщить об уязвимости

Пожалуйста, **не создавайте публичный issue** про уязвимость: так о ней узнают раньше, чем выйдет исправление.

1. **GitHub (лучший способ):** вкладка [Security → Report a vulnerability](https://github.com/ssearazer/applelauncher/security/advisories/new). Сообщение видит только разработчик.
2. **Telegram:** напишите в техподдержку [@applelaunchersupport](https://t.me/applelaunchersupport) и начните сообщение со слова «Уязвимость».

Что приложить:

- версию лаунчера (Настройки → О программе) и систему (Windows, macOS, Linux);
- что именно не так и к чему это может привести;
- шаги, чтобы повторить, или небольшой пример.

Не присылайте свои пароли, токены и файлы из `%APPDATA%\AppleLauncher`: для проверки они не нужны.

## Что будет дальше

- Ответим в течение **3 дней**, что сообщение получено.
- Проверим и расскажем, что нашли, в течение **14 дней**.
- Исправление выйдет в ближайшем выпуске; в его описании мы поблагодарим вас, если вы не против.

## Что относится к безопасности

- лаунчер, его установщик и автообновление (этот репозиторий);
- вход через Microsoft и хранение данных входа;
- скачивание и проверка файлов игры, модов и сборок;
- аккаунты и форум applelauncher.site.

Не относятся: уязвимости в самом Minecraft, модах и серверах других авторов — о них сообщайте их авторам.

---

## English

Security fixes are released for the latest version only. Please **do not open a public issue** for a vulnerability. Report it privately through [Security → Report a vulnerability](https://github.com/ssearazer/applelauncher/security/advisories/new) or to [@applelaunchersupport](https://t.me/applelaunchersupport) on Telegram (start the message with "Vulnerability"). Include the launcher version, your OS, what is wrong and how to reproduce it. Do not send your passwords or tokens. We confirm receipt within 3 days and report back within 14 days; the fix ships in the next release, with credit if you want it.
