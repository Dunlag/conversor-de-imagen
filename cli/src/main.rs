mod argumentos;
mod menu;

use argumentos::{Cli, Comando, Procesar};
use clap::Parser;
use conversor_imagen_motor::{tipos::ResultadoArchivo, trabajo};
use std::{
    collections::HashSet,
    fs,
    io::{self, IsTerminal, Write},
    path::{Path, PathBuf},
    process::ExitCode,
    sync::atomic::{AtomicBool, Ordering},
};

fn main() -> ExitCode {
    let cli = match Cli::try_parse() {
        Ok(cli) => cli,
        Err(error) => {
            if matches!(
                error.kind(),
                clap::error::ErrorKind::DisplayHelp | clap::error::ErrorKind::DisplayVersion
            ) {
                let mut ayuda = error.to_string();
                // Clap todavía no ofrece catálogos de traducción para su ayuda automática.
                for (original, traduccion) in [
                    ("Usage:", "Uso:"),
                    ("Arguments:", "Argumentos:"),
                    ("Options:", "Opciones:"),
                    ("Commands:", "Subcomandos:"),
                    ("[OPTIONS]", "[OPCIONES]"),
                    ("[COMMAND]", "[SUBCOMANDO]"),
                    ("[default:", "[por defecto:"),
                    (
                        "Print this message or the help of the given subcommand(s)",
                        "Muestra esta ayuda o la de un subcomando",
                    ),
                    (
                        "Print help (see more with '--help')",
                        "Muestra la ayuda ampliada con --help",
                    ),
                    ("Print help", "Muestra la ayuda"),
                    ("Print version", "Muestra la versión"),
                ] {
                    ayuda = ayuda.replace(original, traduccion);
                }
                return if write!(io::stdout().lock(), "{ayuda}").is_ok() {
                    ExitCode::SUCCESS
                } else {
                    ExitCode::from(1)
                };
            }
            eprintln!(
                "Uso inválido: argumentos ausentes, incompatibles o mal formados. Consulte conversor-imagen --help."
            );
            return ExitCode::from(2);
        }
    };
    match ejecutar(cli.comando) {
        Ok(codigo) => ExitCode::from(codigo),
        Err((codigo, error)) => {
            eprintln!("{error}");
            ExitCode::from(codigo)
        }
    }
}

fn linea(texto: impl std::fmt::Display) -> Result<(), (u8, String)> {
    writeln!(io::stdout().lock(), "{texto}")
        .map_err(|e| (1, format!("No se pudo escribir la salida: {e}")))
}

/// Sustituye los caracteres de control por su secuencia `\uXXXX`, para que un
/// nombre de archivo con ESC o saltos de línea no manipule la terminal.
fn escapar(texto: &str) -> String {
    let mut escapado = String::with_capacity(texto.len());
    for caracter in texto.chars() {
        if caracter.is_control() {
            escapado.push_str(&format!("\\u{{{:04x}}}", u32::from(caracter)));
        } else {
            escapado.push(caracter);
        }
    }
    escapado
}

fn expandir(rutas: Vec<String>, recursivo: bool) -> Vec<String> {
    fn visitar(
        ruta: &Path,
        recursivo: bool,
        vistos: &mut HashSet<PathBuf>,
        archivos: &mut Vec<String>,
    ) {
        if !ruta.is_dir() {
            archivos.push(ruta.to_string_lossy().into());
            return;
        }
        if let Ok(real) = ruta.canonicalize()
            && !vistos.insert(real)
        {
            return;
        }
        let entradas = match fs::read_dir(ruta).and_then(|entradas| {
            entradas
                .map(|e| e.map(|v| v.path()))
                .collect::<io::Result<Vec<_>>>()
        }) {
            Ok(mut entradas) => {
                entradas.sort();
                entradas
            }
            Err(_) => {
                archivos.push(ruta.to_string_lossy().into());
                return;
            }
        };
        for entrada in entradas {
            if entrada.is_dir() {
                // No seguimos enlaces a carpetas: evita ciclos y salir del árbol elegido.
                if recursivo && !entrada.is_symlink() {
                    visitar(&entrada, true, vistos, archivos);
                }
            } else if !entrada.is_symlink() {
                // Enlaces a archivos: se ignoran al recorrer (pueden apuntar fuera de la
                // carpeta elegida); si el usuario nombra la ruta, entra por !ruta.is_dir().
                archivos.push(entrada.to_string_lossy().into());
            }
        }
    }
    let mut archivos = Vec::new();
    let mut vistos = HashSet::new();
    for ruta in rutas {
        visitar(Path::new(&ruta), recursivo, &mut vistos, &mut archivos);
    }
    // Evita procesar dos veces un archivo indicado también mediante su carpeta.
    let mut repetidos = HashSet::new();
    archivos.retain(|ruta| {
        repetidos.insert(fs::canonicalize(ruta).unwrap_or_else(|_| PathBuf::from(ruta)))
    });
    archivos
}

fn ejecutar(comando: Option<Comando>) -> Result<u8, (u8, String)> {
    match comando {
        Some(Comando::Info {
            rutas,
            recursivo,
            json,
        }) => {
            let mut validas = 0;
            for ruta in expandir(rutas, recursivo) {
                if let Ok(imagen) = trabajo::info(&ruta) {
                    validas += 1;
                    if json {
                        linea(serde_json::to_string(&imagen).unwrap())?;
                    } else {
                        linea(format!(
                            "{}: {} · {}×{} · {} bytes",
                            escapar(&imagen.ruta),
                            imagen.formato,
                            imagen.ancho,
                            imagen.alto,
                            imagen.peso
                        ))?;
                    }
                }
            }
            if validas == 0 {
                return Err((2, "No hay ninguna ruta de imagen válida.".into()));
            }
            if !json {
                linea(format!("Imágenes: {validas}."))?;
            }
            Ok(0)
        }
        Some(Comando::Procesar(opciones)) => procesar(*opciones),
        Some(Comando::Interactivo) | None => menu::ejecutar(),
    }
}

fn mostrar(resultado: &ResultadoArchivo, json: bool) -> Result<(), (u8, String)> {
    if json {
        return linea(serde_json::to_string(resultado).unwrap());
    }
    let estado = if resultado.omitido {
        "Omitido"
    } else if resultado.ok {
        "Correcto"
    } else {
        "Error"
    };
    let estado = if io::stdout().is_terminal() && std::env::var_os("NO_COLOR").is_none() {
        format!(
            "\x1b[{}m{estado}\x1b[0m",
            if resultado.omitido {
                33
            } else if resultado.ok {
                32
            } else {
                31
            }
        )
    } else {
        estado.into()
    };
    linea(format!(
        "{estado}: {} → {}{}",
        escapar(&resultado.ruta),
        escapar(&resultado.salida),
        resultado
            .error
            .as_ref()
            .map(|e| format!(" ({})", escapar(e)))
            .unwrap_or_default()
    ))
}

fn procesar(opciones: Procesar) -> Result<u8, (u8, String)> {
    let ajustes = opciones.ajustes().map_err(|e| (2, e))?;
    let rutas = expandir(opciones.rutas, opciones.recursivo);
    let alguna_valida = rutas.iter().any(|ruta| trabajo::info(ruta).is_ok());
    let fallo_salida = AtomicBool::new(false);
    let resultados = if opciones.dry_run {
        let resultados = trabajo::planificar_lote(&rutas, &ajustes);
        for resultado in &resultados {
            mostrar(resultado, opciones.json)?;
        }
        resultados
    } else if rutas.len() == 1 {
        let resultado = trabajo::procesar_archivo(&rutas[0], &ajustes);
        mostrar(&resultado, opciones.json)?;
        vec![resultado]
    } else {
        trabajo::lote(&rutas, &ajustes, &AtomicBool::new(false), |_, resultado| {
            if mostrar(resultado, opciones.json).is_err() {
                fallo_salida.store(true, Ordering::Relaxed);
            }
        })
    };
    if fallo_salida.load(Ordering::Relaxed) {
        return Err((1, "No se pudo escribir la salida.".into()));
    }
    let omitidos = resultados.iter().filter(|r| r.omitido).count();
    let ok = resultados.iter().filter(|r| r.ok).count() - omitidos;
    let fallidos = resultados.iter().filter(|r| !r.ok).count();
    let bytes_antes: u64 = resultados.iter().map(|r| r.peso_antes).sum();
    let bytes_despues: u64 = resultados.iter().map(|r| r.peso_despues).sum();
    if opciones.json {
        linea(
            serde_json::json!({"fin": true, "ok": ok, "omitidos": omitidos, "fallidos": fallidos, "bytes_antes": bytes_antes, "bytes_despues": bytes_despues, "dry_run": opciones.dry_run}),
        )?;
    } else {
        linea(format!(
            "Correctos: {ok}; omitidos: {omitidos}; fallidos: {fallidos}; bytes: {bytes_antes} → {bytes_despues}.{}",
            if opciones.dry_run {
                " Simulación: pesos sin estimar la compresión."
            } else {
                ""
            }
        ))?;
    }
    if !alguna_valida {
        return Err((2, "No hay ninguna ruta de imagen válida.".into()));
    }
    Ok(if fallidos > 0 { 1 } else { 0 })
}
