use crate::{argumentos::Procesar, linea, procesar};
use inquire::{Confirm, Select, Text};
use std::io::{self, IsTerminal};

fn preguntar(texto: &str, defecto: &str) -> Result<String, (u8, String)> {
    Text::new(texto)
        .with_default(defecto)
        .prompt()
        .map_err(error)
}
fn elegir<'a>(texto: &str, opciones: Vec<&'a str>) -> Result<&'a str, (u8, String)> {
    Select::new(texto, opciones)
        .with_help_message("↑/↓ para elegir · Intro para confirmar")
        .prompt()
        .map_err(error)
}
fn confirmar(texto: &str, defecto: bool) -> Result<bool, (u8, String)> {
    Confirm::new(texto)
        .with_default(defecto)
        .with_default_value_formatter(&|valor| if valor { "S/n".into() } else { "s/N".into() })
        .with_formatter(&|valor| if valor { "Sí".into() } else { "No".into() })
        .with_help_message("s/n")
        .with_error_message("Responda sí o no.")
        .with_parser(&|valor| match valor.to_lowercase().as_str() {
            "s" | "si" | "sí" => Ok(true),
            "n" | "no" => Ok(false),
            _ => Err(()),
        })
        .prompt()
        .map_err(error)
}
fn error(error: inquire::InquireError) -> (u8, String) {
    let mensaje = match error {
        inquire::InquireError::OperationCanceled | inquire::InquireError::OperationInterrupted => {
            "Menú cancelado."
        }
        _ => "No se pudo completar el menú interactivo.",
    };
    (2, mensaje.into())
}
fn numero(texto: &str, defecto: &str) -> Result<u32, (u8, String)> {
    preguntar(texto, defecto)?
        .parse()
        .map_err(|_| (2, "Se esperaba un número entero positivo.".into()))
}
fn citar(valor: &str) -> String {
    format!("'{}'", valor.replace('\'', "'\\''"))
}

pub fn ejecutar() -> Result<u8, (u8, String)> {
    if !io::stdin().is_terminal() || !io::stdout().is_terminal() {
        return Err((
            2,
            "El menú requiere stdin y stdout conectados a una terminal (TTY). Use info o procesar."
                .into(),
        ));
    }
    let ruta = preguntar("Imagen o carpeta:", "")?;
    let recursivo = confirmar("¿Incluir subcarpetas?", false)?;
    let formato = elegir(
        "Formato de salida:",
        vec!["original", "jpeg", "png", "webp"],
    )?;
    let sin_perdida = elegir("Compresión:", vec!["Con calidad", "Sin pérdida"])? == "Sin pérdida";
    let calidad = if sin_perdida {
        80
    } else {
        numero("Calidad (1 a 100):", "80")?
    };
    let mut opciones = Procesar {
        rutas: vec![ruta.clone()],
        recursivo,
        formato: formato.into(),
        calidad,
        sin_perdida,
        sufijo: "_min".into(),
        si_existe: "renombrar".into(),
        ..Procesar::default()
    };
    if confirmar("¿Redimensionar?", false)? {
        match elegir("Modo:", vec!["porcentaje", "ancho", "alto", "caja"])? {
            "porcentaje" => opciones.porcentaje = Some(numero("Porcentaje (1 a 100):", "50")?),
            "ancho" => opciones.ancho = Some(numero("Ancho en píxeles:", "1280")?),
            "alto" => opciones.alto = Some(numero("Alto en píxeles:", "720")?),
            _ => {
                opciones.caja = Some((
                    numero("Ancho máximo:", "1920")?,
                    numero("Alto máximo:", "1080")?,
                ))
            }
        }
    }
    let carpeta = preguntar("Carpeta de salida (vacía = junto al original):", "")?;
    opciones.carpeta = if carpeta.is_empty() {
        None
    } else {
        Some(carpeta)
    };
    opciones.sufijo = preguntar("Sufijo:", "_min")?;
    let ajustes = opciones.ajustes().map_err(|e| (2, e))?;
    let mut comando = format!(
        "conversor-imagen procesar --formato {} --calidad {} --sufijo {} --si-existe renombrar",
        opciones.formato,
        opciones.calidad,
        citar(&opciones.sufijo)
    );
    if recursivo {
        comando.push_str(" --recursivo");
    }
    if sin_perdida {
        comando.push_str(" --sin-perdida");
    }
    if let Some(valor) = opciones.porcentaje {
        comando.push_str(&format!(" --porcentaje {valor}"));
    }
    if let Some(valor) = opciones.ancho {
        comando.push_str(&format!(" --ancho {valor}"));
    }
    if let Some(valor) = opciones.alto {
        comando.push_str(&format!(" --alto {valor}"));
    }
    if let Some((ancho, alto)) = opciones.caja {
        comando.push_str(&format!(" --caja {ancho}x{alto}"));
    }
    if let Some(carpeta) = &opciones.carpeta {
        comando.push_str(&format!(" --carpeta {}", citar(carpeta)));
    }
    comando.push_str(&format!(" -- {}", citar(&ruta)));
    linea(format!(
        "Resumen: {ruta}; ajustes: {}",
        serde_json::to_string(&ajustes).unwrap()
    ))?;
    let resultado = if confirmar("¿Procesar?", true)? {
        procesar(opciones)
    } else {
        linea("Operación cancelada.")?;
        Ok(0)
    };
    linea(format!("Comando equivalente: {comando}"))?;
    resultado
}
