# Release and privacy policy

AppleLauncher release files are not code signed at the moment, so Windows SmartScreen may warn on the first run.

## Where release files come from

- `AppleLauncher-Installer-<version>.exe`, `.AppImage`, `.deb` and `.dmg` are built by [`.github/workflows/release.yml`](.github/workflows/release.yml) on GitHub-hosted runners when a `v*` tag is pushed.

Every release file comes from a tagged commit in this public repository and is published on [GitHub Releases](https://github.com/ssearazer/applelauncher/releases). The launcher's own updater checks the sha256 of the installer before running it.

## Maintainers

| Role | Members |
| --- | --- |
| Committers, reviewers and release managers | [ssearazer](https://github.com/ssearazer) |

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
- Playit (playit.gg), only when the player turns on internet access for a hosted server: the tunnel for that server.
- Server software sites (PaperMC, Purpur, Mohist): downloading a server for Hosting.
- applelauncher.site, only after the player links an account there:
  - the profile (nickname, avatar, badges) and the friends list; while the launcher runs it tells the site that the player is online and which pack they play, so friends can see it;
  - chats with friends, including screenshots the player chooses to send;
  - the players' marketplace, when the player publishes or installs a pack;
  - the cloud copy of settings, servers and profiles, for supporters who turn it on;
  - playing from the phone, when the player turns it on.
- Crash reports about the launcher itself (not the game), sent to the developer only with the player's consent (asked on the first crash; "always" or "never" can be chosen): the launcher and system version, the error and the last lines of the launcher's log.

Discord Rich Presence talks only to the Discord app on the same computer.

The launcher has no telemetry, ads or analytics. Microsoft sign-in happens in the system browser; the launcher never receives the account password, and tokens are stored encrypted by the operating system.

## Reporting

Report a suspicious release file or a security problem to [applelaunchersupport@gmail.com](mailto:applelaunchersupport@gmail.com) or Telegram [@applelaunchersupport](https://t.me/applelaunchersupport).
