use regex::Regex;
use serde::Serialize;
use std::{collections::BTreeMap, fs, path::Path};

#[derive(Clone, Serialize)]
pub struct TemaOmarchy {
    pub nombre: Option<String>,
    pub modo: String,
    pub colores: BTreeMap<String, String>,
}

pub fn leer(carpeta: &Path) -> Option<TemaOmarchy> {
    let contenido = fs::read_to_string(carpeta.join("theme/colors.toml")).ok()?;
    let asignacion = Regex::new(
        r#"^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(?:"([^"\r\n]*)"|'([^'\r\n]*)')\s*(?:#.*)?$"#,
    )
    .ok()?;
    let color = Regex::new(r"^#(?:[\da-fA-F]{3}|[\da-fA-F]{6})$").ok()?;
    let mut colores = BTreeMap::new();
    let mut modo = String::new();
    for linea in contenido.lines() {
        let Some(captura) = asignacion.captures(linea) else {
            continue;
        };
        let clave = &captura[1];
        let valor = captura.get(2).or_else(|| captura.get(3))?.as_str();
        if clave == "mode" {
            modo = valor.into();
        } else if color.is_match(valor) {
            let valor = valor.to_lowercase();
            let valor = if valor.len() == 4 {
                format!(
                    "#{}",
                    valor[1..].chars().flat_map(|c| [c, c]).collect::<String>()
                )
            } else {
                valor
            };
            colores.insert(clave.into(), valor);
        }
    }
    let fondo = colores.get("background")?;
    colores.get("foreground")?;
    if !["light", "dark"].contains(&modo.as_str()) {
        let canal = |i| u8::from_str_radix(&fondo[i..i + 2], 16).unwrap_or(0) as f64;
        modo = if 0.299 * canal(1) + 0.587 * canal(3) + 0.114 * canal(5) >= 128. {
            "light"
        } else {
            "dark"
        }
        .into();
    }
    let nombre = fs::read_to_string(carpeta.join("theme.name"))
        .ok()
        .map(|n| n.trim().to_owned())
        .filter(|n| !n.is_empty());
    let modo = if modo == "light" { "claro" } else { "oscuro" }.into();
    Some(TemaOmarchy {
        nombre,
        modo,
        colores,
    })
}
