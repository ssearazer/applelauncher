# AppleLauncher Fast

The Minecraft Java Edition launcher rewritten in Rust with a native [egui](https://github.com/emilk/egui) interface (no browser engine). It is a separate, portable program next to the Electron launcher in the repository root and shares its data: `settings.json`, `instances.json`, `servers.json` and the game folder.

| Module | What it does |
| --- | --- |
| `mc.rs` | version manifests, inheritance, libraries, natives, assets, Mojang Java runtimes, Fabric/Quilt/Forge/NeoForge, launch arguments |
| `auth.rs` | Microsoft sign-in (OAuth code flow + PKCE, loopback redirect), offline accounts, DPAPI-encrypted tokens |
| `mods.rs` | Modrinth search, install with dependencies, identify jars by hash |
| `servers.rs` | Server List Ping with SRV lookup, the game's `servers.dat` |
| `game.rs` | preparing and running the game, log, playtime |
| `updater.rs` | self-update from `fast-v*` releases, verified by SHA-256 |
| `app.rs`, `theme.rs` | the interface and the 36 themes |

## Build

```sh
cargo test
cargo build --release
```

On Windows without Visual Studio, use the `x86_64-pc-windows-gnullvm` toolchain with [llvm-mingw](https://github.com/mstorsjo/llvm-mingw) on `PATH` (see `.cargo/config.toml`). Linux needs `libxkbcommon-dev libwayland-dev libx11-dev libgl1-mesa-dev libssl-dev`.

End-to-end check against the real servers (installs a profile into a temp folder and starts the game offline):

```sh
AL_SMOKE_MC=1.20.1 AL_SMOKE_LOADER=forge AL_SMOKE_LV=47.3.0 cargo test --release -- --ignored launch_smoke --nocapture
```

## Release

Push a tag `fast-vX.Y.Z`: `.github/workflows/fast.yml` builds Windows and Linux binaries and publishes a release with `RELEASE_NOTES.md`. It is never marked "latest", so the Electron launcher's downloads and updates are not affected.
