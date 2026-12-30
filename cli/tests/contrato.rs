use serde_json::Value;
use std::{
    fs,
    path::Path,
    process::{Command, Output, Stdio},
};

fn ejecutar(argumentos: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_conversor-imagen"))
        .args(argumentos)
        .stdin(Stdio::null())
        .output()
        .unwrap()
}
fn preparar() -> (tempfile::TempDir, String) {
    let carpeta = tempfile::tempdir().unwrap();
    let ruta = carpeta.path().join("muestra.jpg");
    fs::copy(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../src-tauri/tests/fixtures/muestra.jpg"),
        &ruta,
    )
    .unwrap();
    (carpeta, ruta.to_str().unwrap().into())
}
fn objetos(salida: &Output) -> Vec<Value> {
    assert!(!salida.stdout.contains(&0x1b));
    String::from_utf8(salida.stdout.clone())
        .unwrap()
        .lines()
        .map(|linea| serde_json::from_str(linea).unwrap())
        .collect()
}

#[test]
fn info_json_y_omision_de_invalidos() {
    let (carpeta, ruta) = preparar();
    fs::write(carpeta.path().join("texto.txt"), "texto").unwrap();
    let salida = ejecutar(&["info", carpeta.path().to_str().unwrap(), "--json"]);
    assert_eq!(salida.status.code(), Some(0));
    assert!(salida.stderr.is_empty());
    let lineas = objetos(&salida);
    assert_eq!(lineas.len(), 1);
    assert_eq!(lineas[0]["ruta"], ruta);
    assert_eq!(lineas[0]["formato"], "jpeg");
    assert_eq!(lineas[0]["ancho"], 240);
    assert_eq!(lineas[0]["alto"], 160);
}

#[test]
fn procesar_ndjson_y_original_intacto() {
    let (carpeta, ruta) = preparar();
    let original = fs::read(&ruta).unwrap();
    let salida = ejecutar(&[
        "procesar",
        &ruta,
        "--formato",
        "webp",
        "--ancho",
        "120",
        "--json",
    ]);
    assert_eq!(salida.status.code(), Some(0), "{:?}", salida);
    assert!(salida.stderr.is_empty());
    let lineas = objetos(&salida);
    assert_eq!(lineas.len(), 2);
    assert_eq!(lineas[0]["ok"], true);
    assert_eq!(lineas[0]["ruta"], ruta);
    let destino = carpeta.path().join("muestra_min.webp");
    assert_eq!(lineas[0]["salida"], destino.to_str().unwrap());
    assert_eq!(
        lineas[0]["peso_despues"],
        fs::metadata(&destino).unwrap().len()
    );
    assert_eq!(lineas[1]["fin"], true);
    assert_eq!(lineas[1]["ok"], 1);
    assert_eq!(lineas[1]["fallidos"], 0);
    assert_eq!(lineas[1]["dry_run"], false);
    assert_eq!(fs::read(&ruta).unwrap(), original);
    assert_eq!(
        conversor_imagen_motor::trabajo::info(destino.to_str().unwrap())
            .unwrap()
            .ancho,
        120
    );
}

#[test]
fn dry_run_no_crea_archivos_ni_carpetas_y_anticipa_colisiones() {
    let (carpeta, ruta) = preparar();
    let original = fs::read(&ruta).unwrap();
    let destino = carpeta.path().join("salida/nueva");
    let salida = ejecutar(&[
        "procesar",
        &ruta,
        "--formato",
        "png",
        "--carpeta",
        destino.to_str().unwrap(),
        "--dry-run",
        "--json",
    ]);
    assert_eq!(salida.status.code(), Some(0));
    let lineas = objetos(&salida);
    assert_eq!(
        lineas[0]["salida"],
        destino.join("muestra_min.png").to_str().unwrap()
    );
    assert_eq!(lineas[1]["dry_run"], true);
    assert!(!destino.exists());
    assert_eq!(fs::read_dir(carpeta.path()).unwrap().count(), 1);
    let ocupado = carpeta.path().join("muestra_min.jpg");
    fs::write(&ocupado, b"ocupado").unwrap();
    let renombrar = ejecutar(&["procesar", &ruta, "--dry-run", "--json"]);
    assert_eq!(
        objetos(&renombrar)[0]["salida"],
        carpeta.path().join("muestra_min_1.jpg").to_str().unwrap()
    );
    let omitir = ejecutar(&[
        "procesar",
        &ruta,
        "--dry-run",
        "--json",
        "--si-existe",
        "omitir",
    ]);
    assert_eq!(omitir.status.code(), Some(0));
    assert_eq!(objetos(&omitir)[0]["ok"], true);
    assert_eq!(objetos(&omitir)[0]["omitido"], true);
    let sobrescribir = ejecutar(&[
        "procesar",
        &ruta,
        "--dry-run",
        "--json",
        "--si-existe",
        "sobrescribir",
        "--sufijo",
        "",
    ]);
    assert_eq!(sobrescribir.status.code(), Some(0));
    assert_eq!(objetos(&sobrescribir)[0]["salida"], ruta);
    assert_eq!(fs::read(&ruta).unwrap(), original);
    assert_eq!(fs::read(ocupado).unwrap(), b"ocupado");
}

#[test]
fn errores_de_archivo_no_interrumpen_el_lote() {
    let (carpeta, ruta) = preparar();
    let invalido = carpeta.path().join("texto.txt");
    fs::write(&invalido, "No es una imagen.").unwrap();
    let salida = ejecutar(&[
        "procesar",
        &ruta,
        invalido.to_str().unwrap(),
        "--formato",
        "webp",
        "--json",
    ]);
    assert_eq!(salida.status.code(), Some(1));
    let lineas = objetos(&salida);
    assert_eq!(lineas.len(), 3);
    assert_eq!(lineas[2]["ok"], 1);
    assert_eq!(lineas[2]["fallidos"], 1);
    assert!(carpeta.path().join("muestra_min.webp").exists());
}

#[cfg(unix)]
#[test]
fn nombres_con_control_no_manipulan_la_salida_de_texto() {
    // Un nombre con ESC y salto de línea no debe llegar crudo a la terminal.
    let carpeta = tempfile::tempdir().unwrap();
    let raro = carpeta.path().join("muestra\u{1b}[2J\n.jpg");
    fs::copy(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../src-tauri/tests/fixtures/muestra.jpg"),
        &raro,
    )
    .unwrap();
    let info = ejecutar(&["info", raro.to_str().unwrap()]);
    assert_eq!(info.status.code(), Some(0), "{info:?}");
    let texto = String::from_utf8(info.stdout).unwrap();
    assert!(!texto.contains('\u{1b}'), "ESC sin escapar: {texto:?}");
    assert_eq!(
        texto.lines().count(),
        2,
        "líneas extra por el salto de línea: {texto:?}"
    );
    let procesar = ejecutar(&["procesar", raro.to_str().unwrap(), "--formato", "webp"]);
    assert_eq!(procesar.status.code(), Some(0), "{procesar:?}");
    let texto = String::from_utf8(procesar.stdout).unwrap();
    assert!(!texto.contains('\u{1b}'), "ESC sin escapar: {texto:?}");
    assert_eq!(
        texto.lines().count(),
        2,
        "líneas extra por el salto de línea: {texto:?}"
    );
}

#[test]
fn uso_invalido_y_menu_sin_tty_salen_con_dos() {
    let (_carpeta, ruta) = preparar();
    let casos = vec![
        vec![],
        vec!["interactivo"],
        vec!["info"],
        vec!["info", "/no/existe", "--json"],
        vec!["procesar", "/no/existe", "--json"],
        vec!["procesar", &ruta, "--calidad", "0"],
        vec!["procesar", &ruta, "--calidad", "101"],
        vec!["procesar", &ruta, "--porcentaje", "101"],
        vec!["procesar", &ruta, "--ancho", "0"],
        vec!["procesar", &ruta, "--caja", "0x100"],
        vec!["procesar", &ruta, "--caja", "incorrecta"],
        vec!["procesar", &ruta, "--tamano-objetivo", "0"],
        vec!["procesar", &ruta, "--formato", "avif"],
        vec!["procesar", &ruta, "--si-existe", "otro"],
        vec!["procesar", &ruta, "--ancho", "50", "--alto", "50"],
    ];
    for caso in casos {
        let salida = ejecutar(&caso);
        assert_eq!(salida.status.code(), Some(2), "{caso:?}: {salida:?}");
        assert!(!salida.stderr.is_empty(), "{caso:?}");
        assert!(!salida.stdout.contains(&0x1b));
    }
}

#[test]
fn carpetas_solo_recursivas_con_flag_y_sin_ciclos() {
    let (carpeta, ruta) = preparar();
    let sub = carpeta.path().join("sub");
    fs::create_dir(&sub).unwrap();
    fs::copy(&ruta, sub.join("otra.jpg")).unwrap();
    #[cfg(unix)]
    std::os::unix::fs::symlink(carpeta.path(), sub.join("ciclo")).unwrap();
    let raiz = carpeta.path().to_str().unwrap();
    let directa = ejecutar(&["info", raiz, "--json"]);
    assert_eq!(objetos(&directa).len(), 1);
    let recursiva = ejecutar(&["info", raiz, "--json", "--recursivo"]);
    assert_eq!(recursiva.status.code(), Some(0));
    assert_eq!(objetos(&recursiva).len(), 2);
    let lote = ejecutar(&[
        "procesar",
        raiz,
        "--json",
        "--recursivo",
        "--formato",
        "webp",
    ]);
    assert_eq!(lote.status.code(), Some(0));
    assert_eq!(objetos(&lote).last().unwrap()["ok"], 2);
    assert!(sub.join("otra_min.webp").exists());
}

#[cfg(unix)]
#[test]
fn al_recorrer_carpeta_se_omit_enlaces_simbolicos_a_archivos() {
    let carpeta = tempfile::tempdir().unwrap();
    let afuera = tempfile::tempdir().unwrap();
    let fixture =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../src-tauri/tests/fixtures/muestra.jpg");
    let fuera = afuera.path().join("privada.jpg");
    fs::copy(&fixture, &fuera).unwrap();
    let dentro = carpeta.path().join("fotos");
    fs::create_dir(&dentro).unwrap();
    fs::copy(&fixture, dentro.join("vacaciones.jpg")).unwrap();
    std::os::unix::fs::symlink(&fuera, dentro.join("clon.jpg")).unwrap();
    // Al recorrer la carpeta solo se procesa el archivo real, no el enlace ajeno.
    let recorrido = ejecutar(&["info", dentro.to_str().unwrap(), "--recursivo", "--json"]);
    assert_eq!(recorrido.status.code(), Some(0), "{recorrido:?}");
    let lineas = objetos(&recorrido);
    assert_eq!(lineas.len(), 1);
    assert!(
        lineas[0]["ruta"]
            .as_str()
            .unwrap()
            .ends_with("vacaciones.jpg")
    );
}

#[cfg(unix)]
#[test]
fn enlace_nombrado_directamente_si_se_procesa() {
    let afuera = tempfile::tempdir().unwrap();
    let fixture =
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../src-tauri/tests/fixtures/muestra.jpg");
    let fuera = afuera.path().join("privada.jpg");
    fs::copy(&fixture, &fuera).unwrap();
    let enlace = afuera.path().join("clon.jpg");
    std::os::unix::fs::symlink(&fuera, &enlace).unwrap();
    let salida = ejecutar(&[
        "procesar",
        enlace.to_str().unwrap(),
        "--formato",
        "webp",
        "--json",
    ]);
    assert_eq!(salida.status.code(), Some(0), "{salida:?}");
    let lineas = objetos(&salida);
    assert_eq!(lineas[0]["ok"], true);
    assert!(lineas[0]["salida"].as_str().unwrap().ends_with(".webp"));
}

#[test]
fn flags_de_ajustes_aceptan_valores_validos() {
    let (_carpeta, ruta) = preparar();
    for redimension in [
        vec!["--porcentaje", "50"],
        vec!["--ancho", "100"],
        vec!["--alto", "100"],
        vec!["--caja", "120x80"],
    ] {
        let mut argumentos = vec![
            "procesar",
            &ruta,
            "--json",
            "--dry-run",
            "--metadatos",
            "--sin-perdida",
            "--tamano-objetivo",
            "10000",
            "--sufijo",
            "_copia",
            "--calidad",
            "90",
        ];
        argumentos.extend(redimension);
        let salida = ejecutar(&argumentos);
        assert_eq!(salida.status.code(), Some(0), "{salida:?}");
        assert_eq!(objetos(&salida)[0]["ok"], true);
    }
}

#[test]
fn dry_run_reserva_nombres_de_un_lote_sin_escribir() {
    let (carpeta, ruta) = preparar();
    let sub = carpeta.path().join("sub");
    fs::create_dir(&sub).unwrap();
    let segunda = sub.join("muestra.jpg");
    fs::copy(&ruta, &segunda).unwrap();
    let salida_dir = carpeta.path().join("salida");
    let salida = ejecutar(&[
        "procesar",
        &ruta,
        segunda.to_str().unwrap(),
        "--json",
        "--dry-run",
        "--formato",
        "webp",
        "--carpeta",
        salida_dir.to_str().unwrap(),
    ]);
    assert_eq!(salida.status.code(), Some(0));
    let lineas = objetos(&salida);
    assert_eq!(
        lineas[0]["salida"],
        salida_dir.join("muestra_min.webp").to_str().unwrap()
    );
    assert_eq!(
        lineas[1]["salida"],
        salida_dir.join("muestra_min_1.webp").to_str().unwrap()
    );
    assert_eq!(lineas[2]["ok"], 2);
    assert!(!salida_dir.exists());
    let omitir = ejecutar(&[
        "procesar",
        &ruta,
        segunda.to_str().unwrap(),
        "--json",
        "--dry-run",
        "--formato",
        "webp",
        "--carpeta",
        salida_dir.to_str().unwrap(),
        "--si-existe",
        "omitir",
    ]);
    assert_eq!(omitir.status.code(), Some(0));
    assert_eq!(objetos(&omitir)[2]["fallidos"], 0);
    assert_eq!(objetos(&omitir)[2]["omitidos"], 1);
    assert!(!salida_dir.exists());
}

#[test]
fn ayuda_en_espanol_y_error_de_uso_fuera_de_stdout_json() {
    for argumentos in [
        vec!["--help"],
        vec!["procesar", "--help"],
        vec!["info", "--help"],
    ] {
        let salida = ejecutar(&argumentos);
        assert_eq!(salida.status.code(), Some(0));
        let texto = String::from_utf8(salida.stdout).unwrap();
        assert!(texto.contains("Uso:"));
        assert!(texto.contains("Muestra la ayuda"));
        assert!(!texto.contains("Print help"));
        assert!(!texto.contains("Options:"));
    }
    let (_carpeta, ruta) = preparar();
    let salida = ejecutar(&["procesar", &ruta, "--json", "--calidad", "0"]);
    assert_eq!(salida.status.code(), Some(2));
    assert!(salida.stdout.is_empty());
    assert!(
        String::from_utf8(salida.stderr)
            .unwrap()
            .contains("calidad")
    );
}
