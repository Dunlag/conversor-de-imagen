use std::env;
use std::path::PathBuf;

fn main() {
    println!("cargo:rerun-if-env-changed=CONVERSOR_WINDOWS_TESTS");
    if env::var("CONVERSOR_WINDOWS_TESTS").as_deref() != Ok("1")
        || env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows")
        || env::var("CARGO_CFG_TARGET_ENV").as_deref() != Ok("msvc")
    {
        tauri_build::build();
        return;
    }

    // tauri-build 2.7.4 solo enlaza el recurso con los binarios. Evitamos
    // duplicarlo al incluir el manifiesto también en las pruebas de lib.rs,
    // a las que no llega rustc-link-arg-tests (véase tauri 2.12.5/build.rs).
    let windows = tauri_build::WindowsAttributes::new_without_app_manifest();
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows))
        .expect("Error al preparar Tauri para las pruebas de Windows");

    let manifest =
        PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap()).join("tests/windows.manifest");
    println!("cargo:rerun-if-changed={}", manifest.display());
    println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
    println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", manifest.display());
}
