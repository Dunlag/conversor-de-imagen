use conversor_imagen::{
    tipos::{Ajustes, Redimension},
    trabajo,
};
use std::{collections::HashMap, env, fs, path::Path, sync::atomic::AtomicBool, time::Instant};

fn permisos(ruta: &Path) -> String {
    let Ok(datos) = fs::metadata(ruta) else {
        return "?".into();
    };
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        format!("{:04o}", datos.permissions().mode() & 0o7777)
    }
    #[cfg(not(unix))]
    {
        if datos.permissions().readonly() {
            "solo lectura"
        } else {
            "lectura/escritura"
        }
        .into()
    }
}

fn celda(texto: &str) -> String {
    texto.replace('|', "\\|").replace(['\r', '\n'], " ")
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let argumentos: Vec<_> = env::args().collect();
    if argumentos.len() != 4 {
        return Err(
            "Uso: lote <carpeta de entrada> <carpeta de salida> <comprimir80|webp|redimensionar50>"
                .into(),
        );
    }
    let entrada = Path::new(&argumentos[1]);
    let salida = Path::new(&argumentos[2]);
    let mut ajustes = Ajustes::default();
    match argumentos[3].as_str() {
        "comprimir80" => {}
        "webp" => ajustes.formato = "webp".into(),
        "redimensionar50" => ajustes.redimension = Redimension::Porcentaje { valor: 50 },
        _ => return Err("Preset no válida: use comprimir80, webp o redimensionar50.".into()),
    }
    ajustes.salida.carpeta = Some(salida.to_string_lossy().into_owned());
    ajustes.validar()?;
    let mut archivos = fs::read_dir(entrada)?.collect::<Result<Vec<_>, _>>()?;
    archivos.sort_by_key(|archivo| archivo.file_name());
    let mut imagenes = HashMap::new();
    let mut modos = HashMap::new();
    let mut rutas = Vec::new();
    // Se inspecciona el contenido igual que leer_info; no se filtra por la extensión.
    for archivo in archivos {
        let ruta = archivo.path();
        if !ruta.is_file() {
            continue;
        }
        let texto = ruta
            .to_str()
            .ok_or("La ruta no se puede representar como texto UTF-8.")?;
        match trabajo::info(texto) {
            Ok(imagen) => {
                rutas.push(texto.to_owned());
                modos.insert(texto.to_owned(), permisos(&ruta));
                imagenes.insert(texto.to_owned(), imagen);
            }
            Err(error) => eprintln!("Omitido {}: {error}", ruta.display()),
        }
    }
    if rutas.is_empty() {
        return Err("La carpeta no contiene imágenes compatibles.".into());
    }
    fs::create_dir_all(salida)?;
    println!(
        "Preset: {}; imágenes: {}; hilos Rayon: {}; si_existe: {}",
        argumentos[3],
        rutas.len(),
        rayon::current_num_threads(),
        ajustes.si_existe
    );
    let inicio = Instant::now();
    // Es la misma función paralela que invoca procesar_lote, sin duplicar la compresión.
    let resultados = trabajo::lote(&rutas, &ajustes, &AtomicBool::new(false), |_, _| {});
    let duracion = inicio.elapsed();
    println!(
        "| archivo | salida | formato antes | formato después | dimensiones antes | dimensiones después | bytes antes | bytes después | ahorro % | permisos antes/después | error |"
    );
    println!("|---|---|---|---|---|---|---:|---:|---:|---|---|");
    let mut fallidos = 0;
    let mut bytes_antes = 0;
    let mut bytes_despues = 0;
    for resultado in resultados {
        let antes = &imagenes[&resultado.ruta];
        let despues = if resultado.ok {
            trabajo::info(&resultado.salida)
        } else {
            Err(resultado
                .error
                .clone()
                .unwrap_or_else(|| "No se pudo procesar la imagen.".into()))
        };
        let (formato, dimensiones, peso, modo, error) = match despues {
            Ok(imagen) => (
                imagen.formato,
                format!("{}x{}", imagen.ancho, imagen.alto),
                imagen.peso,
                permisos(Path::new(&resultado.salida)),
                String::new(),
            ),
            Err(error) => {
                fallidos += 1;
                ("—".into(), "—".into(), 0, "—".into(), error)
            }
        };
        let ahorro = if error.is_empty() && antes.peso > 0 {
            format!("{:.2}", 100. * (1. - peso as f64 / antes.peso as f64))
        } else {
            "—".into()
        };
        let nombre_salida = Path::new(&resultado.salida)
            .file_name()
            .unwrap_or_default()
            .to_string_lossy();
        println!(
            "| {} | {} | {} | {} | {}x{} | {} | {} | {} | {} | {}/{} | {} |",
            celda(&antes.nombre),
            celda(&nombre_salida),
            antes.formato,
            formato,
            antes.ancho,
            antes.alto,
            dimensiones,
            antes.peso,
            peso,
            ahorro,
            modos[&resultado.ruta],
            modo,
            celda(&error)
        );
        if error.is_empty() {
            bytes_antes += antes.peso;
            bytes_despues += peso;
        }
    }
    println!(
        "Tiempo del lote: {:.3} s; correctos: {}; fallidos: {}; bytes antes/después: {}/{}",
        duracion.as_secs_f64(),
        rutas.len() - fallidos,
        fallidos,
        bytes_antes,
        bytes_despues
    );
    if fallidos > 0 {
        return Err(format!("El lote terminó con {fallidos} errores.").into());
    }
    Ok(())
}
