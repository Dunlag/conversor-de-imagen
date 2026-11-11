use conversor_imagen::trabajo;
use std::time::Instant;

fn main() {
    let ruta = std::env::args().nth(1).expect("Uso: miniatura <ruta>");
    let info = trabajo::info(&ruta).expect("Imagen válida");
    println!(
        "{}: {} × {}, {} bytes",
        info.nombre, info.ancho, info.alto, info.peso
    );
    for lado in [96, 1200] {
        for intento in 1..=3 {
            let inicio = Instant::now();
            let url = trabajo::miniatura(&ruta, lado).expect("Miniatura válida");
            println!(
                "lado={lado}, intento={intento}: {:.1} ms, {} caracteres",
                inicio.elapsed().as_secs_f64() * 1000.0,
                url.len()
            );
        }
    }
}
