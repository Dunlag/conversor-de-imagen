use caesium::parameters::CSParameters;
use conversor_imagen::{tipos::Ajustes, trabajo};
use std::{env, fs, path::PathBuf};

// Mantiene la foto real fuera del repositorio y permite repetir la comparación con el mismo motor.
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let argumentos: Vec<_> = env::args().collect();
    if argumentos.len() != 3 {
        return Err("Uso: comparar_calidad <imagen JPEG> <carpeta de resultados>".into());
    }
    let carpeta = PathBuf::from(&argumentos[2]);
    fs::create_dir_all(&carpeta)?;
    let fuente = fs::read(&argumentos[1])?;
    for calidad in [50, 80, 95] {
        let mut parametros = CSParameters::new();
        parametros.jpeg.quality = calidad;
        parametros.jpeg.preserve_icc = false;
        let bytes = caesium::compress_in_memory(fuente.clone(), &parametros)?;
        let directa = carpeta.join(format!("libcaesium-q{calidad}.jpg"));
        fs::write(&directa, &bytes)?;
        let mut ajustes = Ajustes {
            calidad,
            ..Ajustes::default()
        };
        ajustes.salida.carpeta = Some(carpeta.to_string_lossy().into_owned());
        ajustes.salida.sufijo = format!("_motor_q{calidad}");
        ajustes.si_existe = "sobrescribir".into();
        let resultado = trabajo::procesar_archivo(&argumentos[1], &ajustes);
        if !resultado.ok {
            return Err(resultado.error.unwrap_or_default().into());
        }
        let iguales = fs::read(&resultado.salida)? == bytes;
        println!(
            "{}",
            serde_json::json!({"calidad_pedida": calidad, "bytes": bytes.len(), "motor_igual_a_libcaesium": iguales, "directa": directa, "motor": resultado.salida})
        );
        if !iguales {
            return Err("El motor y libcaesium produjeron resultados distintos.".into());
        }
    }
    Ok(())
}
