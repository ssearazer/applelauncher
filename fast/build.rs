// Embeds the app icon and version info into the Windows exe (rc.exe on MSVC, windres from llvm-mingw on gnullvm).
fn main() {
    println!("cargo:rerun-if-changed=../build/icon.ico");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let mut res = winresource::WindowsResource::new();
        res.set_icon("../build/icon.ico")
            .set("ProductName", "AppleLauncher Fast")
            .set("FileDescription", "AppleLauncher Fast")
            .set("CompanyName", "riffeds")
            .set("LegalCopyright", "Copyright © 2026 riffeds");
        if let Err(e) = res.compile() {
            println!("cargo:warning=icon not embedded: {e}");
        }
    }
}
