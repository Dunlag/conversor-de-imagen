use crate::tipos::Ajustes;
use std::{fs, io::Write, path::Path};

pub fn leer(ruta: &Path) -> Ajustes {
    fs::read(ruta)
        .ok()
        .and_then(|datos| serde_json::from_slice::<Ajustes>(&datos).ok())
        .filter(|a| a.validar().is_ok())
        .unwrap_or_default()
}

pub fn guardar(ruta: &Path, ajustes: &Ajustes) -> Result<(), String> {
    ajustes.validar()?;
    let carpeta = ruta
        .parent()
        .ok_or("No se encuentra la carpeta de configuración.")?;
    fs::create_dir_all(carpeta)
        .map_err(|e| format!("No se pudo crear la carpeta de configuración: {e}"))?;
    let mut temporal = tempfile::NamedTempFile::new_in(carpeta)
        .map_err(|e| format!("No se pudo preparar la configuración: {e}"))?;
    let datos = serde_json::to_vec_pretty(ajustes)
        .map_err(|e| format!("No se pudieron serializar los ajustes: {e}"))?;
    temporal
        .write_all(&datos)
        .and_then(|_| temporal.as_file().sync_all())
        .map_err(|e| format!("No se pudieron escribir los ajustes: {e}"))?;
    temporal
        .persist(ruta)
        .map_err(|e| format!("No se pudieron guardar los ajustes: {e}"))?;
    Ok(())
}
