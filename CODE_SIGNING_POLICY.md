# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

## What is signed

Only Windows release files built by GitHub Actions from this repository are signed:

- `AppleLauncher-Installer-<version>.exe`, built by [`.github/workflows/release.yml`](.github/workflows/release.yml) when a `v*` tag is pushed.

Files built on a developer's own computer are never signed. Every signed file comes from a tagged commit in this public repository, built on a GitHub-hosted runner, and is published on [GitHub Releases](https://github.com/ssearazer/applelauncher/releases).

## Team roles

| Role | Members |
| --- | --- |
| Committers and reviewers | [ssearazer](https://github.com/ssearazer) |
| Approvers | [ssearazer](https://github.com/ssearazer) |

Every signing request is approved manually by an approver in SignPath before the file is signed. All members use multi-factor authentication on GitHub and SignPath.

## Privacy policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

AppleLauncher connects only to the services a feature the player uses needs:

- Microsoft, Xbox Live and Minecraft Services: signing in, the Minecraft profile and skin.
- Mojang: game versions, libraries, assets and Java runtimes.
- Fabric, Quilt, Forge and NeoForge servers: installing a mod loader.
- Modrinth and CurseForge: searching and installing mods. To name installed mods, the hash of each mod file is sent to Modrinth.
- GitHub: checking for launcher updates and release notes (can be turned off in Settings).
- Minecraft servers the player added: online status and ping.
- Google Gemini, only when the AI helper is used and configured: the text of the request and a list of candidate mods.

The launcher has no telemetry, crash reporting, ads or analytics. Microsoft sign-in happens in the system browser; the launcher never receives the account password, and tokens are stored encrypted by the operating system.

## Reporting

Report a suspicious signed file or a security problem to [applelaunchersupport@gmail.com](mailto:applelaunchersupport@gmail.com) or Telegram [@applelaunchersupport](https://t.me/applelaunchersupport).
