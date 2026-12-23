/// Listing the commands puts them under Tauri's permission system: only windows named in
/// capabilities/ may call them. The login window is not, so Purdue's pages get no access.
const COMMANDS: &[&str] = &["api_get", "log_in", "log_out", "open_external", "restore_session"];

fn main() {
    let manifest = tauri_build::AppManifest::new().commands(COMMANDS);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to run tauri-build");
}
