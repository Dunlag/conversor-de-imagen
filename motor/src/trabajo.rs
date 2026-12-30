use crate::tipos::*;
use base64::{Engine, engine::general_purpose::STANDARD};
use caesium::{SupportedFileTypes, parameters::CSParameters};
use image::{ImageFormat, ImageReader};
use rayon::prelude::*;
use std::{
    collections::{HashMap, HashSet},
    fs,
    io::{Cursor, Read, Write},
    path::Path,
    sync::{
        Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
use tempfile::NamedTempFile;

/// Error interno que `resolver_error` convierte en `omitido`; no llega al usuario.
const OMITIDO: &str = "Omitido: el archivo de salida ya existe.";

fn resolver_error(resultado: &mut ResultadoArchivo, error: String) {
    if error == OMITIDO {
        resultado.ok = true;
        resultado.omitido = true;
        resultado.peso_despues = resultado.peso_antes;
    } else {
        resultado.error = Some(error);
    }
}

pub const LIMITE_PIXELES: u64 = 100_000_000;
/// Tope de tamaño de archivo en bytes: evita cargar relleno enorme en memoria.
pub const LIMITE_BYTES: u64 = 512 * 1024 * 1024;
/// Presupuesto de memoria del lote (estimación sin medir): cuántos bytes
/// puede estar usando el motor procesando imágenes en paralelo.
pub const PRESUPUESTO_BYTES: u64 = 4 * 1024 * 1024 * 1024;
/// Bytes que ocupa una imagen decodificada y su copia de salida por píxel
/// (RGBA + copia): estimación sin medir.
pub const BYTES_POR_PIXEL: u64 = 12;

/// Píxeles que ocupa una imagen en el lote: el mayor entre los de la entrada
/// y los de la salida calculada con `parametros`. Una ampliación desde una
/// entrada pequeña puede pedir una salida enorme, y el presupuesto de hilos
/// debe dimensionarse por lo que se va a procesar, no solo por lo que entra.
pub fn pixeles_de_trabajo(imagen: &InfoImagen, ajustes: &Ajustes) -> u64 {
    let entrada = u64::from(imagen.ancho) * u64::from(imagen.alto);
    let p = parametros(ajustes, imagen);
    let salida = u64::from(p.width) * u64::from(p.height);
    entrada.max(salida)
}

/// Hilos que caben en el presupuesto para imágenes de hasta `max_pixeles`:
/// el presupuesto repartido entre los bytes de la imagen más grande, acotado
/// entre 1 y los núcleos disponibles (sin núcleos, 1).
pub fn hilos_para(max_pixeles: u64, nucleos: usize) -> usize {
    let por_imagen = max_pixeles.max(1).saturating_mul(BYTES_POR_PIXEL);
    let caben = (PRESUPUESTO_BYTES / por_imagen) as usize;
    if nucleos == 0 {
        return 1;
    }
    caben.clamp(1, nucleos)
}

fn error_io(e: impl std::fmt::Display) -> String {
    format!("No se pudo acceder al archivo: {e}")
}

fn nombre_formato(formato: ImageFormat) -> Result<&'static str, String> {
    match formato {
        ImageFormat::Jpeg => Ok("jpeg"),
        ImageFormat::Png => Ok("png"),
        ImageFormat::WebP => Ok("webp"),
        ImageFormat::Gif => Ok("gif"),
        ImageFormat::Tiff => Ok("tiff"),
        _ => Err("El formato de imagen no está soportado.".into()),
    }
}

/// Valida sobre los bytes ya leídos que el archivo no cambió desde la
/// comprobación previa: mismo formato y mismas dimensiones que la
/// `InfoImagen` informada, y dentro del tope de bytes. Cualquier diferencia
/// o error de lectura indica que el archivo se modificó entre las dos lecturas.
pub fn comprobar_lectura(imagen: &InfoImagen, bytes: &[u8]) -> Result<(), String> {
    let error = || -> String { "El archivo cambió mientras se procesaba.".into() };
    if bytes.is_empty() || bytes.len() as u64 > LIMITE_BYTES {
        return Err(error());
    }
    let lector = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .map_err(|_| error())?;
    let formato = nombre_formato(lector.format().ok_or_else(error)?).map_err(|_| error())?;
    if formato != imagen.formato {
        return Err(error());
    }
    let (ancho, alto) = lector.into_dimensions().map_err(|_| error())?;
    if ancho != imagen.ancho || alto != imagen.alto {
        return Err(error());
    }
    Ok(())
}

pub fn info(ruta: &str) -> Result<InfoImagen, String> {
    let metadata = fs::metadata(ruta).map_err(error_io)?;
    if !metadata.is_file() {
        return Err("La ruta no es un archivo normal.".into());
    }
    // El tope de bytes evita cargar un archivo con relleno enorme antes de decodificar.
    if metadata.len() > LIMITE_BYTES {
        return Err("El archivo es demasiado grande (máx. 512 MB).".into());
    }
    let lector = ImageReader::open(ruta)
        .map_err(error_io)?
        .with_guessed_format()
        .map_err(error_io)?;
    let formato = nombre_formato(
        lector
            .format()
            .ok_or("El archivo no es una imagen válida o su formato no está soportado.")?,
    )?;
    let (ancho, alto) = lector.into_dimensions().map_err(error_io)?;
    if u64::from(ancho) * u64::from(alto) > LIMITE_PIXELES {
        return Err("La imagen es demasiado grande (máx. 100 megapíxeles).".into());
    }
    Ok(InfoImagen {
        ruta: ruta.into(),
        nombre: Path::new(ruta)
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into(),
        formato: formato.into(),
        ancho,
        alto,
        peso: metadata.len(),
    })
}

/// Genera la vista previa en memoria, sin modificar el archivo de entrada.
pub fn miniatura(ruta: &str, lado: u32) -> Result<String, String> {
    info(ruta)?;
    let lado = lado.clamp(32, 1600);
    let imagen = ImageReader::open(ruta)
        .map_err(error_io)?
        .with_guessed_format()
        .map_err(error_io)?
        .decode()
        .map_err(|_| "El archivo no es una imagen válida o su formato no está soportado.")?;
    let mayor = imagen.width().max(imagen.height());
    let escala = |dimension: u32| {
        ((u64::from(dimension) * u64::from(lado) + u64::from(mayor) / 2) / u64::from(mayor)).max(1)
            as u32
    };
    let dimensiones = (escala(imagen.width()), escala(imagen.height()));
    // La reducción entera evita filtrar millones de píxeles con Triangle en fotos enormes.
    let imagen = if imagen.width().max(imagen.height()) > lado * 2 {
        imagen.thumbnail(lado * 2, lado * 2)
    } else {
        imagen
    };
    let imagen = if imagen.width().max(imagen.height()) > lado {
        imagen.resize_exact(
            dimensiones.0,
            dimensiones.1,
            image::imageops::FilterType::Triangle,
        )
    } else {
        imagen
    };
    let mut bytes = Cursor::new(Vec::new());
    let mime = if imagen.color().has_alpha() {
        imagen
            .write_to(&mut bytes, ImageFormat::Png)
            .map_err(|e| format!("No se pudo generar la miniatura: {e}"))?;
        "image/png"
    } else {
        image::codecs::jpeg::JpegEncoder::new_with_quality(&mut bytes, 80)
            .encode_image(&imagen.to_rgb8())
            .map_err(|e| format!("No se pudo generar la miniatura: {e}"))?;
        "image/jpeg"
    };
    Ok(format!(
        "data:{mime};base64,{}",
        STANDARD.encode(bytes.into_inner())
    ))
}

fn parametros(ajustes: &Ajustes, imagen: &InfoImagen) -> CSParameters {
    let mut p = CSParameters::new();
    p.jpeg.quality = ajustes.calidad;
    p.png.quality = ajustes.calidad;
    p.webp.quality = ajustes.calidad;
    p.gif.quality = if ajustes.sin_perdida {
        100
    } else {
        ajustes.calidad
    };
    p.jpeg.optimize = ajustes.sin_perdida;
    p.png.optimize = ajustes.sin_perdida;
    p.webp.lossless = ajustes.sin_perdida;
    p.keep_metadata = ajustes.conservar_metadatos;
    p.jpeg.preserve_icc = ajustes.conservar_metadatos;
    // La biblioteca estira cuando recibe ambas dimensiones: calculamos antes la proporción.
    let (w, h) = (imagen.ancho as f64, imagen.alto as f64);
    let escala = match ajustes.redimension {
        Redimension::Ninguna => return p,
        Redimension::Porcentaje { valor } => valor as f64 / 100.,
        Redimension::Ancho { valor } => valor as f64 / w,
        Redimension::Alto { valor } => valor as f64 / h,
        Redimension::Caja { ancho, alto } => (ancho as f64 / w).min(alto as f64 / h).min(1.),
    };
    p.width = (w * escala).round().max(1.) as u32;
    p.height = (h * escala).round().max(1.) as u32;
    p
}

fn tipo(formato: &str) -> SupportedFileTypes {
    match formato {
        "jpeg" => SupportedFileTypes::Jpeg,
        "png" => SupportedFileTypes::Png,
        "webp" => SupportedFileTypes::WebP,
        "gif" => SupportedFileTypes::Gif,
        _ => SupportedFileTypes::Tiff,
    }
}

struct Destino {
    carpeta: std::path::PathBuf,
    nombre: String,
    extension: String,
}

impl Destino {
    fn ruta(&self, numero: usize) -> std::path::PathBuf {
        let sufijo = if numero == 0 {
            String::new()
        } else {
            format!("_{numero}")
        };
        self.carpeta
            .join(format!("{}{sufijo}.{}", self.nombre, self.extension))
    }
}

fn destino(ruta: &str, ajustes: &Ajustes, imagen: &InfoImagen) -> Destino {
    let formato = if ajustes.formato == "original" {
        &imagen.formato
    } else {
        &ajustes.formato
    };
    let original = Path::new(ruta);
    let carpeta = ajustes
        .salida
        .carpeta
        .as_deref()
        .map(Path::new)
        .unwrap_or_else(|| {
            original
                .parent()
                .filter(|p| !p.as_os_str().is_empty())
                .unwrap_or(Path::new("."))
        });
    let nombre = format!(
        "{}{}",
        original.file_stem().unwrap_or_default().to_string_lossy(),
        ajustes.salida.sufijo
    );
    // El formato se detecta por contenido; el nombre solo cambia de extensión al convertir.
    let extension = if formato == &imagen.formato {
        original
            .extension()
            .and_then(|e| e.to_str())
            .filter(|e| !e.is_empty())
            .unwrap_or(formato)
    } else {
        formato
    };
    Destino {
        carpeta: carpeta.into(),
        nombre,
        extension: extension.into(),
    }
}

/// Prevé nombres y conflictos sin crear carpetas, temporales ni imágenes.
/// Los pesos se conservan: la compresión y su ahorro se conocen al procesar.
pub fn planificar_archivo(ruta: &str, ajustes: &Ajustes) -> ResultadoArchivo {
    planificar_con_reservas(ruta, ajustes, &HashSet::new())
}

/// Reserva los nombres previstos para que las colisiones del lote también se simulen.
pub fn planificar_lote(rutas: &[String], ajustes: &Ajustes) -> Vec<ResultadoArchivo> {
    // Al sobrescribir, la simulación decide igual que el lote real: las entradas
    // que colisionan se informan con error y sin escribir nada.
    let colision = if ajustes.si_existe == "sobrescribir" {
        colisiones_sobrescritura(rutas, ajustes)
    } else {
        HashSet::new()
    };
    let mut reservados = HashSet::new();
    rutas
        .iter()
        .map(|ruta| {
            let resultado = if colision.contains(ruta.as_str()) {
                resultado_colision(ruta)
            } else {
                planificar_con_reservas(ruta, ajustes, &reservados)
            };
            if resultado.ok {
                reservados.insert(std::path::PathBuf::from(&resultado.salida));
            }
            resultado
        })
        .collect()
}

fn planificar_con_reservas(
    ruta: &str,
    ajustes: &Ajustes,
    reservados: &HashSet<std::path::PathBuf>,
) -> ResultadoArchivo {
    let mut resultado = ResultadoArchivo {
        ruta: ruta.into(),
        salida: String::new(),
        ok: false,
        ya_optimizado: false,
        omitido: false,
        peso_antes: fs::metadata(ruta).map_or(0, |m| m.len()),
        peso_despues: 0,
        error: None,
    };
    let operacion = || -> Result<String, String> {
        ajustes.validar()?;
        let imagen = info(ruta)?;
        if ajustes.sin_perdida && ajustes.formato == "original" && imagen.formato == "gif" {
            return Err("libcaesium no permite garantizar compresión GIF sin pérdida.".into());
        }
        let destino = destino(ruta, ajustes, &imagen);
        let mut numero = 0;
        loop {
            let candidato = destino.ruta(numero);
            if ajustes.si_existe == "sobrescribir" {
                return Ok(candidato.to_string_lossy().into());
            }
            let existe = match fs::symlink_metadata(&candidato) {
                Ok(_) => true,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => false,
                Err(error) => return Err(error_io(error)),
            };
            if !existe && !reservados.contains(&candidato) {
                return Ok(candidato.to_string_lossy().into());
            }
            if ajustes.si_existe == "omitir" {
                return Err(OMITIDO.into());
            }
            numero += 1;
        }
    };
    match operacion() {
        Ok(salida) => {
            resultado.salida = salida;
            resultado.ok = true;
            resultado.peso_despues = resultado.peso_antes;
        }
        Err(error) => resolver_error(&mut resultado, error),
    }
    resultado
}

pub fn procesar_archivo(ruta: &str, ajustes: &Ajustes) -> ResultadoArchivo {
    let mut resultado = ResultadoArchivo {
        ruta: ruta.into(),
        salida: String::new(),
        ok: false,
        ya_optimizado: false,
        omitido: false,
        peso_antes: fs::metadata(ruta).map_or(0, |m| m.len()),
        peso_despues: 0,
        error: None,
    };
    let operacion = || -> Result<(String, u64, bool), String> {
        ajustes.validar()?;
        let imagen = info(ruta)?;
        let formato = if ajustes.formato == "original" {
            &imagen.formato
        } else {
            &ajustes.formato
        };
        if ajustes.sin_perdida && formato == "gif" {
            return Err("libcaesium no permite garantizar compresión GIF sin pérdida.".into());
        }
        let original = Path::new(ruta);
        let destino = destino(ruta, ajustes, &imagen);
        let carpeta = &destino.carpeta;
        fs::create_dir_all(carpeta).map_err(error_io)?;
        let permisos = fs::metadata(original).map_err(error_io)?.permissions();
        let mut temporal = NamedTempFile::new_in(carpeta).map_err(error_io)?;
        let mut p = parametros(ajustes, &imagen);
        // El límite también aplica a la salida: una redimensión puede pedir
        // miles de millones de píxeles desde una imagen pequeña dentro del límite.
        if u64::from(p.width) * u64::from(p.height) > LIMITE_PIXELES {
            return Err(
                "La imagen de salida sería demasiado grande (máx. 100 megapíxeles).".into(),
            );
        }
        // Lectura con tope y validación inmediata: el archivo se abre una vez
        // y se comprueba sobre lo leído, para que no se pueda cambiar entre
        // la comprobación previa y el procesado.
        let mut fuente = {
            let archivo = fs::File::open(ruta).map_err(error_io)?;
            let mut limitador = archivo.take(LIMITE_BYTES + 1);
            let mut buffer = Vec::new();
            limitador.read_to_end(&mut buffer).map_err(error_io)?;
            buffer
        };
        comprobar_lectura(&imagen, &fuente)?;
        let convertido = if formato != &imagen.formato {
            Some(
                caesium::convert_in_memory(std::mem::take(&mut fuente), &p, tipo(formato))
                    .map_err(|e| format!("No se pudo convertir la imagen: {e}"))?,
            )
        } else {
            None
        };
        let bytes = if let Some(maximo) = ajustes.tamano_objetivo {
            // La búsqueda debe operar sobre el formato final y redimensionar una sola vez.
            let entrada = if let Some(convertido) = convertido {
                p.width = 0;
                p.height = 0;
                convertido
            } else if fuente.len() as u64 <= maximo && p.width == 0 && p.height == 0 {
                // compress_to_size copia las entradas pequeñas: aplicar antes calidad y metadatos.
                caesium::compress_in_memory(fuente, &p)
                    .map_err(|e| format!("No se pudo comprimir la imagen: {e}"))?
            } else {
                fuente
            };
            let intermedio = NamedTempFile::new_in(carpeta).map_err(error_io)?;
            fs::write(intermedio.path(), entrada).map_err(error_io)?;
            caesium::compress_to_size(
                intermedio.path().to_string_lossy().into(),
                temporal.path().to_string_lossy().into(),
                &mut p,
                maximo as usize,
                false,
            )
            .map_err(|e| format!("No se pudo alcanzar el tamaño objetivo: {e}"))?;
            let bytes = fs::read(temporal.path()).map_err(error_io)?;
            // Algunas búsquedas de libcaesium terminan por tolerancia aunque excedan el máximo.
            if bytes.len() as u64 > maximo {
                return Err("No se puede alcanzar el tamaño objetivo con estos ajustes.".into());
            }
            bytes
        } else if let Some(convertido) = convertido {
            convertido
        } else {
            caesium::compress_in_memory(fuente, &p)
                .map_err(|e| format!("No se pudo comprimir la imagen: {e}"))?
        };
        if formato == &imagen.formato
            && matches!(ajustes.redimension, Redimension::Ninguna)
            && bytes.len() as u64 > imagen.peso
        {
            // NamedTempFile elimina cualquier salida provisional al salir de este ámbito.
            return Ok((ruta.into(), imagen.peso, true));
        }
        temporal.as_file_mut().set_len(0).map_err(error_io)?;
        temporal.write_all(&bytes).map_err(error_io)?;
        // El temporal nace con 0600: publicar con los permisos del original, también al renombrar.
        temporal
            .as_file()
            .set_permissions(permisos)
            .map_err(error_io)?;
        temporal.as_file().sync_all().map_err(error_io)?;
        let mut candidato = destino.ruta(0);
        let mut numero = 1;
        loop {
            if ajustes.si_existe == "sobrescribir" {
                temporal.persist(&candidato).map_err(error_io)?;
                break;
            }
            // persist_noclobber evita carreras, enlaces y duplicados sin tocar el destino existente.
            match temporal.persist_noclobber(&candidato) {
                Ok(_) => break,
                Err(e) if e.error.kind() == std::io::ErrorKind::AlreadyExists => {
                    temporal = e.file;
                    if ajustes.si_existe == "omitir" {
                        return Err(OMITIDO.into());
                    }
                    candidato = destino.ruta(numero);
                    numero += 1;
                }
                Err(e) => return Err(error_io(e)),
            }
        }
        Ok((
            candidato.to_string_lossy().into(),
            bytes.len() as u64,
            false,
        ))
    };
    match operacion() {
        Ok((salida, peso, ya_optimizado)) => {
            resultado.ya_optimizado = ya_optimizado;
            resultado.salida = salida;
            resultado.peso_despues = peso;
            resultado.ok = true;
        }
        Err(e) => resolver_error(&mut resultado, e),
    }
    resultado
}

/// Ejecuta el procesado de un archivo sin caer si una biblioteca entra en
/// pánico: el pánico se convierte en un resultado con error en español.
pub fn sin_caer(
    ruta: &str,
    f: impl FnOnce() -> ResultadoArchivo + std::panic::UnwindSafe,
) -> ResultadoArchivo {
    match std::panic::catch_unwind(f) {
        Ok(resultado) => resultado,
        Err(_) => ResultadoArchivo {
            ruta: ruta.into(),
            salida: String::new(),
            ok: false,
            ya_optimizado: false,
            omitido: false,
            peso_antes: fs::metadata(ruta).map_or(0, |m| m.len()),
            peso_despues: 0,
            error: Some("El archivo hizo fallar el procesado interno.".into()),
        },
    }
}

/// Normaliza una clave canónica para sistemas de archivos que no distinguen
/// mayúsculas: con `distingue_mayusculas` se devuelve tal cual, y sin él,
/// en minúsculas.
pub fn normalizar_clave(clave: &str, distingue_mayusculas: bool) -> String {
    if distingue_mayusculas {
        clave.to_string()
    } else {
        clave.to_lowercase()
    }
}

/// Clave canónica de una ruta: la carpeta resuelta (sin enlaces simbólicos)
/// más el nombre del archivo. Dos rutas que apuntan al mismo archivo real
/// comparten clave aunque su texto difiera; si la carpeta no se puede
/// resolver, se usa la ruta tal cual.
fn clave_canonica(ruta: &str) -> String {
    let p = Path::new(ruta);
    let carpeta = p
        .parent()
        .filter(|c| !c.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let nombre = p.file_name().unwrap_or_default();
    let resuelta = fs::canonicalize(carpeta).unwrap_or_else(|_| carpeta.to_path_buf());
    // En Windows y macOS el sistema de archivos no distingue mayúsculas por defecto.
    let clave = resuelta.join(nombre).to_string_lossy().into_owned();
    normalizar_clave(&clave, !cfg!(any(windows, target_os = "macos")))
}

/// ¿Esta configuración puede sobrescribir los originales de `rutas`? Misma
/// regla que el JS (`src/nucleo/sobrescritura.js`) pero resolviendo los enlaces
/// simbólicos con `fs::canonicalize` (si falla, la ruta tal cual): así se detecta
/// una carpeta de salida enlazada a la carpeta de los originales, que el JS no ve
/// al comparar como texto.
pub fn puede_sobrescribir_originales(rutas: &[String], ajustes: &Ajustes) -> bool {
    if ajustes.si_existe != "sobrescribir" {
        return false;
    }
    if !ajustes.salida.sufijo.is_empty() {
        return false;
    }
    // Sin carpeta de salida se escribe junto al original: se puede sobrescribir.
    let carpeta = ajustes
        .salida
        .carpeta
        .as_deref()
        .map(str::trim)
        .filter(|c| !c.is_empty());
    let Some(carpeta) = carpeta else {
        return true;
    };
    // En la duda (no hay archivos), sí: la interfaz debe avisar.
    if rutas.is_empty() {
        return true;
    }
    // En Windows y macOS el sistema de archivos no distingue mayúsculas por defecto.
    let distingue_mayusculas = !cfg!(any(windows, target_os = "macos"));
    let canonica = |ruta: &str| {
        let p = Path::new(ruta);
        let resuelta = fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
        normalizar_clave(&resuelta.to_string_lossy(), distingue_mayusculas)
    };
    let destino = canonica(carpeta);
    rutas.iter().any(|ruta| {
        let p = Path::new(ruta);
        let folder = p
            .parent()
            .filter(|c| !c.as_os_str().is_empty())
            .unwrap_or(Path::new("."));
        canonica(&folder.to_string_lossy()) == destino
    })
}

/// Rutas del lote cuyo destino se solapa con otra entrada cuando se sobrescribe:
/// dos entradas comparten destino, o el destino de una es la ruta de otra.
/// Solo se mira con `si_existe == "sobrescribir"`; las entradas que no son
/// imágenes válidas se dejan para el procesado normal (que las rechazará).
fn colisiones_sobrescritura(rutas: &[String], ajustes: &Ajustes) -> HashSet<String> {
    let entradas: HashSet<String> = rutas.iter().map(|r| clave_canonica(r)).collect();
    let mut mapa: HashMap<String, Vec<String>> = HashMap::new();
    for ruta in rutas {
        if let Ok(imagen) = info(ruta) {
            let destino = destino(ruta, ajustes, &imagen).ruta(0);
            mapa.entry(clave_canonica(&destino.to_string_lossy()))
                .or_default()
                .push(ruta.clone());
        }
    }
    let mut marcadas = HashSet::new();
    for (destino, origen) in mapa {
        let propia = clave_canonica(&origen[0]);
        let compartida = origen.len() > 1
            // El destino coincide con la entrada de otra ruta del lote (no consigo misma).
            || (origen.len() == 1 && destino != propia && entradas.contains(&destino));
        if compartida {
            for r in origen {
                marcadas.insert(r);
            }
        }
    }
    marcadas
}

fn resultado_colision(ruta: &str) -> ResultadoArchivo {
    ResultadoArchivo {
        ruta: ruta.into(),
        salida: String::new(),
        ok: false,
        ya_optimizado: false,
        omitido: false,
        peso_antes: fs::metadata(ruta).map_or(0, |m| m.len()),
        peso_despues: 0,
        error: Some("El destino coincide con otro archivo del lote.".into()),
    }
}

pub fn lote(
    rutas: &[String],
    ajustes: &Ajustes,
    cancelado: &AtomicBool,
    progreso: impl Fn(usize, &ResultadoArchivo) + Sync,
) -> Vec<ResultadoArchivo> {
    let hechos = Mutex::new(0);
    // Al sobrescribir, dos entradas que escriben el mismo destino se marcan
    // antes de procesar: nadie pisa a nadie sin avisar.
    let colision = if ajustes.si_existe == "sobrescribir" {
        colisiones_sobrescritura(rutas, ajustes)
    } else {
        HashSet::new()
    };
    // El pool se limita al presupuesto: una imagen de 100 MP decodificada ocupa
    // varios GB; con los núcleos todos en paralelo pueden agotar la memoria.
    // Se dimensiona por la salida prevista, no solo por la entrada: una ampliación
    // desde una entrada pequeña puede pedir una salida enorme.
    let max_pixeles = rutas
        .iter()
        .filter_map(|r| info(r).ok())
        .map(|i| pixeles_de_trabajo(&i, ajustes))
        .max()
        .unwrap_or(0);
    let hilos = hilos_para(max_pixeles, rayon::current_num_threads());
    let procesar = || {
        rutas
            .par_iter()
            .filter_map(|ruta| {
                if cancelado.load(Ordering::SeqCst) {
                    return None;
                }
                let resultado = if colision.contains(ruta.as_str()) {
                    resultado_colision(ruta)
                } else {
                    // Un pánico en una biblioteca no debe cancelar el resto del lote.
                    sin_caer(
                        ruta,
                        std::panic::AssertUnwindSafe(|| procesar_archivo(ruta, ajustes)),
                    )
                };
                // Serializar el contador junto al envío mantiene el progreso monótono.
                let mut hechos = hechos.lock().unwrap_or_else(|e| e.into_inner());
                *hechos += 1;
                progreso(*hechos, &resultado);
                Some(resultado)
            })
            .collect()
    };
    match rayon::ThreadPoolBuilder::new().num_threads(hilos).build() {
        Ok(pool) => pool.install(procesar),
        // Si el pool no se puede construir, el pool global como antes.
        Err(_) => procesar(),
    }
}
