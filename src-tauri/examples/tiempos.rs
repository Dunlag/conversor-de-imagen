//! Benchmark del camino real del motor, sin ventana Tauri ni compilación dentro del cronómetro.
use conversor_imagen::{tipos::Ajustes, trabajo};
use std::{env, fs, path::Path, sync::atomic::AtomicBool, time::Instant};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<_> = env::args().collect();
    if args.len() != 3 {
        return Err("Uso: tiempos <entrada> <salida>".into());
    }
    let mut rutas: Vec<_> = fs::read_dir(&args[1])?
        .filter_map(Result::ok)
        .map(|e| e.path().to_string_lossy().into_owned())
        .filter(|r| Path::new(r).is_file())
        .collect();
    rutas.sort();
    let mut ajustes = Ajustes::default();
    ajustes.salida.carpeta = Some(args[2].clone());
    let inicio_info = Instant::now();
    for ruta in &rutas {
        let info = trabajo::info(ruta)?;
        println!(
            "entrada;{};{};{}x{}",
            info.nombre, info.peso, info.ancho, info.alto
        );
    }
    println!(
        "info_ms;{:.3}",
        inicio_info.elapsed().as_secs_f64() * 1000.0
    );
    println!(
        "hilos;{};cpus;{}",
        rayon::current_num_threads(),
        std::thread::available_parallelism()?.get()
    );
    for ruta in &rutas {
        let inicio = Instant::now();
        let miniatura = trabajo::miniatura(ruta, 96)?;
        println!(
            "miniatura96;{};{:.3};{}",
            Path::new(ruta).file_name().unwrap().to_string_lossy(),
            inicio.elapsed().as_secs_f64(),
            miniatura.len()
        );
    }
    let inicio_secuencial = Instant::now();
    for ruta in &rutas {
        let inicio = Instant::now();
        let r = trabajo::procesar_archivo(ruta, &ajustes);
        println!(
            "archivo;{};{:.3};{};{};{}",
            Path::new(ruta).file_name().unwrap().to_string_lossy(),
            inicio.elapsed().as_secs_f64(),
            r.ok,
            r.peso_despues,
            r.ya_optimizado
        );
        if !r.ok {
            return Err(r.error.unwrap_or_default().into());
        }
    }
    println!(
        "secuencial_s;{:.3}",
        inicio_secuencial.elapsed().as_secs_f64()
    );
    let inicio = Instant::now();
    let resultados = trabajo::lote(&rutas, &ajustes, &AtomicBool::new(false), |_, r| {
        println!(
            "fin_archivo;{};{:.3};hilo;{:?}",
            Path::new(&r.ruta).file_name().unwrap().to_string_lossy(),
            inicio.elapsed().as_secs_f64(),
            rayon::current_thread_index()
        );
    });
    println!("lote_s;{:.3}", inicio.elapsed().as_secs_f64());
    if resultados.iter().any(|r| !r.ok) {
        return Err("Falló un archivo del lote".into());
    }
    Ok(())
}
