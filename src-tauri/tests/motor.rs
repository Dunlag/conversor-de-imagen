use conversor_imagen::{
    ajustes, tema,
    tipos::{Ajustes, InfoImagen, Redimension},
    trabajo,
};
use std::{
    fs,
    path::PathBuf,
    sync::{
        Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

fn fixture(extension: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(format!("tests/fixtures/muestra.{extension}"))
}
fn preparar(extension: &str) -> (tempfile::TempDir, String) {
    let carpeta = tempfile::tempdir().unwrap();
    let ruta = carpeta.path().join(format!("imagen.{extension}"));
    fs::copy(fixture(extension), &ruta).unwrap();
    (carpeta, ruta.to_string_lossy().into())
}

#[test]
fn comprime_jpeg_png_y_webp() {
    for extension in ["jpg", "png", "webp"] {
        let (_carpeta, ruta) = preparar(extension);
        let resultado = trabajo::procesar_archivo(
            &ruta,
            &Ajustes {
                calidad: 50,
                ..Ajustes::default()
            },
        );
        assert!(resultado.ok, "{extension}: {:?}", resultado.error);
        assert!(
            resultado.peso_despues < resultado.peso_antes,
            "{extension}: {resultado:?}"
        );
    }
}

#[test]
fn convierte_png_a_webp_por_contenido() {
    let (carpeta, ruta) = preparar("png");
    let falsa = carpeta.path().join("extension.jpg");
    fs::rename(ruta, &falsa).unwrap();
    let ruta = falsa.to_str().unwrap();
    assert_eq!(trabajo::info(ruta).unwrap().formato, "png");
    let resultado = trabajo::procesar_archivo(
        ruta,
        &Ajustes {
            formato: "webp".into(),
            ..Ajustes::default()
        },
    );
    assert!(resultado.ok, "{:?}", resultado.error);
    assert_eq!(trabajo::info(&resultado.salida).unwrap().formato, "webp");
}

#[test]
fn redimensiona_todos_los_modos_sin_deformar() {
    let (_carpeta, ruta) = preparar("png");
    for (redimension, esperado) in [
        (Redimension::Porcentaje { valor: 50 }, (120, 80)),
        (Redimension::Ancho { valor: 90 }, (90, 60)),
        (Redimension::Alto { valor: 60 }, (90, 60)),
        (
            Redimension::Caja {
                ancho: 100,
                alto: 100,
            },
            (100, 67),
        ),
    ] {
        let resultado = trabajo::procesar_archivo(
            &ruta,
            &Ajustes {
                redimension,
                ..Ajustes::default()
            },
        );
        assert!(resultado.ok, "{:?}", resultado.error);
        let imagen = trabajo::info(&resultado.salida).unwrap();
        assert_eq!((imagen.ancho, imagen.alto), esperado);
    }
}

#[test]
fn objetivo_es_un_maximo_estricto_incluso_al_convertir() {
    let (_carpeta, ruta) = preparar("png");
    for formato in ["original", "webp"] {
        let resultado = trabajo::procesar_archivo(
            &ruta,
            &Ajustes {
                formato: formato.into(),
                tamano_objetivo: Some(2500),
                ..Ajustes::default()
            },
        );
        assert!(resultado.ok, "{formato}: {:?}", resultado.error);
        assert!(resultado.peso_despues <= 2500);
    }
    let imposible = trabajo::procesar_archivo(
        &ruta,
        &Ajustes {
            tamano_objetivo: Some(1),
            ..Ajustes::default()
        },
    );
    assert!(!imposible.ok);
}

#[test]
fn protege_original_y_resuelve_colisiones_en_paralelo() {
    let (_carpeta, ruta) = preparar("png");
    let original = fs::read(&ruta).unwrap();
    let mut ajustes = Ajustes::default();
    ajustes.salida.sufijo.clear();
    let rutas = vec![ruta.clone(); 4];
    let resultados = trabajo::lote(&rutas, &ajustes, &AtomicBool::new(false), |_, _| {});
    assert!(resultados.iter().all(|r| r.ok));
    let salidas: std::collections::HashSet<_> = resultados.iter().map(|r| &r.salida).collect();
    assert_eq!(salidas.len(), 4);
    assert_eq!(fs::read(&ruta).unwrap(), original);
    ajustes.si_existe = "omitir".into();
    let omitido = trabajo::procesar_archivo(&ruta, &ajustes);
    assert!(
        omitido.ok && omitido.omitido && omitido.error.is_none() && omitido.salida.is_empty(),
        "{omitido:?}"
    );
    assert_eq!(omitido.peso_despues, omitido.peso_antes);
    assert_eq!(fs::read(&ruta).unwrap(), original);
    ajustes.si_existe = "sobrescribir".into();
    let resultado = trabajo::procesar_archivo(&ruta, &ajustes);
    assert!(resultado.ok, "{:?}", resultado.error);
    assert_eq!(resultado.salida, ruta);
}

#[test]
fn valida_ajustes_y_persistencia_atomica() {
    let carpeta = tempfile::tempdir().unwrap();
    let ruta = carpeta.path().join("config/ajustes.json");
    assert_eq!(ajustes::leer(&ruta).calidad, 80);
    let valido = Ajustes {
        calidad: 43,
        ..Ajustes::default()
    };
    ajustes::guardar(&ruta, &valido).unwrap();
    assert_eq!(ajustes::leer(&ruta).calidad, 43);
    for invalido in [
        Ajustes {
            calidad: 0,
            ..Ajustes::default()
        },
        Ajustes {
            calidad: 101,
            ..Ajustes::default()
        },
        Ajustes {
            tamano_objetivo: Some(0),
            ..Ajustes::default()
        },
        Ajustes {
            formato: "avif".into(),
            ..Ajustes::default()
        },
        Ajustes {
            si_existe: "borrar".into(),
            ..Ajustes::default()
        },
        Ajustes {
            redimension: Redimension::Porcentaje { valor: 101 },
            ..Ajustes::default()
        },
        Ajustes {
            redimension: Redimension::Caja { ancho: 0, alto: 10 },
            ..Ajustes::default()
        },
    ] {
        assert!(invalido.validar().is_err());
        assert!(ajustes::guardar(&ruta, &invalido).is_err());
        assert_eq!(ajustes::leer(&ruta).calidad, 43);
        fs::write(&ruta, serde_json::to_vec(&invalido).unwrap()).unwrap();
        assert_eq!(ajustes::leer(&ruta).calidad, 80);
        ajustes::guardar(&ruta, &valido).unwrap();
    }
    fs::write(&ruta, b"no es JSON").unwrap();
    assert_eq!(ajustes::leer(&ruta).calidad, 80);
}

#[test]
fn cancelacion_deja_terminar_solo_el_archivo_iniciado() {
    let (_carpeta, ruta) = preparar("jpg");
    let cancelado = AtomicBool::new(false);
    let eventos = Mutex::new(Vec::new());
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(1)
        .build()
        .unwrap();
    let resultados = pool.install(|| {
        trabajo::lote(
            &vec![ruta; 3],
            &Ajustes::default(),
            &cancelado,
            |hechos, _| {
                eventos.lock().unwrap().push(hechos);
                cancelado.store(true, Ordering::SeqCst);
            },
        )
    });
    assert_eq!(resultados.len(), 1);
    assert_eq!(*eventos.lock().unwrap(), vec![1]);
}

#[test]
fn tema_omarchy_solo_admite_colores_y_resuelve_modo() {
    let carpeta = tempfile::tempdir().unwrap();
    assert!(tema::leer(carpeta.path()).is_none());
    fs::create_dir(carpeta.path().join("theme")).unwrap();
    fs::write(carpeta.path().join("theme/colors.toml"), "background = '#FFF' # fondo\nforeground = \"#123abc\"\nmode = 'dark'\nmal = 'url(foo)'\notro = '#1234'\n").unwrap();
    fs::write(carpeta.path().join("theme.name"), "  Tokyo Night\n").unwrap();
    let tema_leido = tema::leer(carpeta.path()).unwrap();
    assert_eq!(tema_leido.modo, "oscuro");
    assert_eq!(tema_leido.nombre.as_deref(), Some("Tokyo Night"));
    assert_eq!(tema_leido.colores.len(), 2);
    assert_eq!(tema_leido.colores["background"], "#ffffff");
    fs::write(
        carpeta.path().join("theme/colors.toml"),
        "background = '#FFF'\nforeground = '#000'\n",
    )
    .unwrap();
    assert_eq!(tema::leer(carpeta.path()).unwrap().modo, "claro");
}

#[test]
fn aplica_metadatos_aunque_el_original_ya_cabe_en_el_objetivo() {
    let (_carpeta, ruta) = preparar("jpg");
    let original = fs::read(&ruta).unwrap();
    // APP1 con EXIF TIFF mínimo: permite comprobar conservación y borrado sin otra dependencia.
    let exif = b"Exif\0\0II\x2a\0\x08\0\0\0\0\0\0\0\0\0";
    let mut marcado = vec![0xff, 0xd8, 0xff, 0xe1];
    marcado.extend_from_slice(&((exif.len() + 2) as u16).to_be_bytes());
    marcado.extend_from_slice(exif);
    marcado.extend_from_slice(&original[2..]);
    fs::write(&ruta, marcado).unwrap();
    for conservar_metadatos in [false, true] {
        let resultado = trabajo::procesar_archivo(
            &ruta,
            &Ajustes {
                conservar_metadatos,
                tamano_objetivo: Some(1_000_000),
                ..Ajustes::default()
            },
        );
        assert!(resultado.ok, "{:?}", resultado.error);
        let contenido = fs::read(resultado.salida).unwrap();
        assert_eq!(
            contenido.windows(6).any(|v| v == b"Exif\0\0"),
            conservar_metadatos
        );
    }
}

#[test]
fn conserva_extension_sufijo_y_extension_en_colisiones_sin_conversion() {
    for extension in ["jpg", "jpeg", "JPG"] {
        let carpeta = tempfile::tempdir().unwrap();
        let ruta = carpeta.path().join(format!("foto.{extension}"));
        fs::copy(fixture("jpg"), &ruta).unwrap();
        for formato in ["original", "jpeg"] {
            let mut ajustes = Ajustes {
                formato: formato.into(),
                ..Ajustes::default()
            };
            ajustes.salida.sufijo = format!("_{formato}");
            for numero in 0..3 {
                let resultado = trabajo::procesar_archivo(ruta.to_str().unwrap(), &ajustes);
                assert!(resultado.ok, "{:?}", resultado.error);
                let sufijo_colision = if numero == 0 {
                    String::new()
                } else {
                    format!("_{numero}")
                };
                assert_eq!(
                    PathBuf::from(resultado.salida).file_name().unwrap(),
                    format!("foto_{formato}{sufijo_colision}.{extension}").as_str()
                );
            }
        }
        let convertido = trabajo::procesar_archivo(
            ruta.to_str().unwrap(),
            &Ajustes {
                formato: "webp".into(),
                ..Ajustes::default()
            },
        );
        assert!(convertido.ok, "{:?}", convertido.error);
        assert_eq!(
            PathBuf::from(convertido.salida).file_name().unwrap(),
            "foto_min.webp"
        );
    }
}

#[cfg(unix)]
#[test]
fn copia_permisos_del_original_en_salida_colisiones_y_sobrescritura() {
    use std::os::unix::fs::PermissionsExt;
    let (_carpeta, ruta) = preparar("jpg");
    for modo in [0o644, 0o640, 0o600] {
        fs::set_permissions(&ruta, fs::Permissions::from_mode(modo)).unwrap();
        for _ in 0..2 {
            let resultado = trabajo::procesar_archivo(&ruta, &Ajustes::default());
            assert!(resultado.ok, "{:?}", resultado.error);
            assert_eq!(
                fs::metadata(resultado.salida).unwrap().permissions().mode() & 0o777,
                modo
            );
        }
        let mut ajustes = Ajustes {
            si_existe: "sobrescribir".into(),
            ..Ajustes::default()
        };
        ajustes.salida.sufijo.clear();
        let resultado = trabajo::procesar_archivo(&ruta, &ajustes);
        assert!(resultado.ok, "{:?}", resultado.error);
        assert_eq!(resultado.salida, ruta);
        assert_eq!(
            fs::metadata(&ruta).unwrap().permissions().mode() & 0o777,
            modo
        );
    }
}

#[test]
fn aplica_calidad_solicitada_igual_que_libcaesium_directo() {
    let (_carpeta, ruta) = preparar("jpg");
    let fuente = fs::read(&ruta).unwrap();
    let mut anteriores = None;
    for calidad in [40, 80, 95] {
        let resultado = trabajo::procesar_archivo(
            &ruta,
            &Ajustes {
                calidad,
                ..Ajustes::default()
            },
        );
        assert!(resultado.ok, "{:?}", resultado.error);
        let mut parametros = caesium::parameters::CSParameters::new();
        parametros.jpeg.quality = calidad;
        parametros.jpeg.preserve_icc = false;
        let esperados = caesium::compress_in_memory(fuente.clone(), &parametros).unwrap();
        let obtenidos = fs::read(resultado.salida).unwrap();
        assert_eq!(obtenidos, esperados, "calidad {calidad}");
        if let Some(anteriores) = anteriores {
            assert_ne!(obtenidos, anteriores);
        }
        anteriores = Some(obtenidos);
    }
}

fn degradado_jpeg() -> (tempfile::TempDir, String) {
    let carpeta = tempfile::tempdir().unwrap();
    let ruta = carpeta.path().join("degradado.jpg");
    let imagen = image::RgbImage::from_fn(256, 128, |x, y| {
        image::Rgb([x as u8, (x / 2 + y) as u8, (x * y) as u8])
    });
    image::codecs::jpeg::JpegEncoder::new_with_quality(fs::File::create(&ruta).unwrap(), 20)
        .encode_image(&imagen)
        .unwrap();
    (carpeta, ruta.to_string_lossy().into())
}

#[test]
fn ya_optimizado_conserva_degradado_y_no_publica_temporales() {
    let (carpeta, ruta) = degradado_jpeg();
    let original = fs::read(&ruta).unwrap();
    for formato in ["original", "jpeg"] {
        let resultado = trabajo::procesar_archivo(
            &ruta,
            &Ajustes {
                formato: formato.into(),
                calidad: 100,
                ..Ajustes::default()
            },
        );
        assert!(resultado.ok, "{resultado:?}");
        assert!(resultado.ya_optimizado, "{resultado:?}");
        assert_eq!(resultado.salida, ruta);
        assert_eq!(resultado.peso_antes, resultado.peso_despues);
        assert_eq!(fs::read(&ruta).unwrap(), original);
        assert_eq!(fs::read_dir(carpeta.path()).unwrap().count(), 1);
        assert_eq!(
            serde_json::to_value(resultado).unwrap()["ya_optimizado"],
            true
        );
    }
    let resultados = trabajo::lote(
        &[ruta],
        &Ajustes {
            calidad: 100,
            ..Ajustes::default()
        },
        &AtomicBool::new(false),
        |_, r| {
            assert!(r.ya_optimizado);
            assert_eq!(r.peso_antes, r.peso_despues);
        },
    );
    assert_eq!(
        resultados.iter().map(|r| r.peso_antes).sum::<u64>(),
        resultados.iter().map(|r| r.peso_despues).sum::<u64>()
    );
}

#[test]
fn entrega_conversion_y_redimension_aunque_pesen_mas() {
    let (_carpeta, ruta) = degradado_jpeg();
    for ajustes in [
        Ajustes {
            formato: "png".into(),
            sin_perdida: true,
            ..Ajustes::default()
        },
        Ajustes {
            calidad: 100,
            redimension: Redimension::Ancho { valor: 255 },
            ..Ajustes::default()
        },
    ] {
        let resultado = trabajo::procesar_archivo(&ruta, &ajustes);
        assert!(resultado.ok, "{resultado:?}");
        assert!(!resultado.ya_optimizado);
        assert_ne!(resultado.salida, ruta);
        assert!(
            resultado.peso_despues > resultado.peso_antes,
            "{resultado:?}"
        );
        let info = trabajo::info(&resultado.salida).unwrap();
        if ajustes.formato == "png" {
            assert_eq!(info.formato, "png");
        } else {
            assert_eq!(info.ancho, 255);
        }
    }
}

fn decodificar_miniatura(url: &str) -> image::DynamicImage {
    use base64::{Engine, engine::general_purpose::STANDARD};
    let (prefijo, datos) = url.split_once(',').unwrap();
    let bytes = STANDARD.decode(datos).unwrap();
    let formato = image::guess_format(&bytes).unwrap();
    assert_eq!(
        prefijo,
        match formato {
            image::ImageFormat::Jpeg => "data:image/jpeg;base64",
            image::ImageFormat::Png => "data:image/png;base64",
            _ => panic!("formato inesperado"),
        }
    );
    image::load_from_memory(&bytes).unwrap()
}

#[test]
fn miniaturas_respetan_lado_clamp_proporcion_y_no_amplian() {
    let (_carpeta, ruta) = preparar("jpg");
    let original = fs::read(&ruta).unwrap();
    for (lado, dimensiones) in [(96, (96, 64)), (0, (32, 21)), (1601, (240, 160))] {
        let url = trabajo::miniatura(&ruta, lado).unwrap();
        assert!(url.starts_with("data:image/jpeg;base64,"));
        let imagen = decodificar_miniatura(&url);
        assert_eq!((imagen.width(), imagen.height()), dimensiones);
    }
    assert_eq!(fs::read(&ruta).unwrap(), original);
    let carpeta = tempfile::tempdir().unwrap();
    let ruta = carpeta.path().join("grande.png");
    image::RgbImage::new(2000, 1000).save(&ruta).unwrap();
    let imagen =
        decodificar_miniatura(&trabajo::miniatura(ruta.to_str().unwrap(), u32::MAX).unwrap());
    assert_eq!((imagen.width(), imagen.height()), (1600, 800));
}

#[test]
fn miniatura_preserva_alfa_y_rechaza_archivos_invalidos() {
    let carpeta = tempfile::tempdir().unwrap();
    let ruta = carpeta.path().join("alfa.bin");
    image::RgbaImage::from_pixel(80, 40, image::Rgba([255, 0, 0, 64]))
        .save_with_format(&ruta, image::ImageFormat::Png)
        .unwrap();
    let url = trabajo::miniatura(ruta.to_str().unwrap(), 40).unwrap();
    assert!(url.starts_with("data:image/png;base64,"));
    let imagen = decodificar_miniatura(&url);
    assert_eq!((imagen.width(), imagen.height()), (40, 20));
    assert_eq!(imagen.to_rgba8().get_pixel(0, 0)[3], 64);
    fs::write(&ruta, b"esto no es una imagen").unwrap();
    assert!(
        trabajo::miniatura(ruta.to_str().unwrap(), 96)
            .unwrap_err()
            .contains("no es una imagen válida")
    );
    fs::write(&ruta, b"\x89PNG\r\n\x1a\ntruncado").unwrap();
    assert!(trabajo::miniatura(ruta.to_str().unwrap(), 96).is_err());
}

fn png_solo_cabecera(ancho: u32, alto: u32) -> Vec<u8> {
    fn chunk(bytes: &mut Vec<u8>, tipo: &[u8; 4], datos: &[u8]) {
        bytes.extend_from_slice(&(datos.len() as u32).to_be_bytes());
        bytes.extend_from_slice(tipo);
        bytes.extend_from_slice(datos);
        let mut crc = u32::MAX;
        for byte in tipo.iter().chain(datos) {
            crc ^= u32::from(*byte);
            for _ in 0..8 {
                crc = (crc >> 1) ^ (0xedb88320 & 0u32.wrapping_sub(crc & 1));
            }
        }
        bytes.extend_from_slice(&(!crc).to_be_bytes());
    }
    let mut bytes = b"\x89PNG\r\n\x1a\n".to_vec();
    let mut ihdr = Vec::from(ancho.to_be_bytes());
    ihdr.extend_from_slice(&alto.to_be_bytes());
    ihdr.extend_from_slice(&[8, 2, 0, 0, 0]);
    chunk(&mut bytes, b"IHDR", &ihdr);
    chunk(&mut bytes, b"IDAT", &[]);
    chunk(&mut bytes, b"IEND", &[]);
    bytes
}

fn con_timeout<T: Send + 'static>(operacion: impl FnOnce() -> T + Send + 'static) -> T {
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = tx.send(operacion());
    });
    rx.recv_timeout(std::time::Duration::from_secs(2))
        .expect("La comprobación no debe bloquear ni decodificar la imagen enorme")
}

#[test]
fn rechaza_mas_de_cien_megapixeles_desde_cabecera_sin_decodificar() {
    let carpeta = tempfile::tempdir().unwrap();
    for (ancho, alto) in [(20_000, 20_000), (65_536, 65_536), (10_001, 10_000)] {
        let ruta = carpeta.path().join(format!("enorme_{ancho}.png"));
        let bytes = png_solo_cabecera(ancho, alto);
        assert!(bytes.len() < 100);
        fs::write(&ruta, bytes).unwrap();
        con_timeout(move || {
            let ruta = ruta.to_str().unwrap();
            let esperado = "La imagen es demasiado grande (máx. 100 megapíxeles).";
            assert_eq!(trabajo::info(ruta).unwrap_err(), esperado);
            assert_eq!(trabajo::miniatura(ruta, 96).unwrap_err(), esperado);
            let resultado = trabajo::procesar_archivo(ruta, &Ajustes::default());
            assert!(!resultado.ok);
            assert_eq!(resultado.error.as_deref(), Some(esperado));
        });
    }
    assert_eq!(fs::read_dir(carpeta.path()).unwrap().count(), 3);
    let limite = carpeta.path().join("limite.png");
    fs::write(&limite, png_solo_cabecera(10_000, 10_000)).unwrap();
    // El límite es inclusivo: leer la cabecera no necesita los píxeles truncados.
    let info = trabajo::info(limite.to_str().unwrap()).unwrap();
    assert_eq!(
        u64::from(info.ancho) * u64::from(info.alto),
        trabajo::LIMITE_PIXELES
    );
}

#[test]
fn rechaza_redimension_que_pida_mas_de_cien_megapixeles_de_salida() {
    let carpeta = tempfile::tempdir().unwrap();
    let ruta = carpeta.path().join("estrecha.png");
    // 1 × 100 000 px cabecera: dentro del límite de entrada, pero «ancho 1280»
    // pediría una salida de 1280 × 128 000 000 px que agota la memoria.
    fs::write(&ruta, png_solo_cabecera(1, 100_000)).unwrap();
    con_timeout(move || {
        let resultado = trabajo::procesar_archivo(
            ruta.to_str().unwrap(),
            &Ajustes {
                redimension: Redimension::Ancho { valor: 1280 },
                ..Ajustes::default()
            },
        );
        assert!(!resultado.ok);
        assert_eq!(
            resultado.error.as_deref(),
            Some("La imagen de salida sería demasiado grande (máx. 100 megapíxeles).")
        );
    });
    assert_eq!(fs::read_dir(carpeta.path()).unwrap().count(), 1);
}

#[test]
fn rechaza_archivos_de_mas_de_512_megabytes() {
    let carpeta = tempfile::tempdir().unwrap();
    let ruta = carpeta.path().join("enorme.png");
    // Disperso: ocupa poco en disco pero informa un tamaño que no cabe en el límite.
    let archivo = fs::File::create(&ruta).unwrap();
    archivo.set_len(trabajo::LIMITE_BYTES + 1).unwrap();
    let esperado = "El archivo es demasiado grande (máx. 512 MB).";
    assert_eq!(trabajo::info(ruta.to_str().unwrap()).unwrap_err(), esperado);
}

#[test]
fn un_panico_en_un_archivo_no_tumba_el_lote() {
    let (_carpeta, ruta) = preparar("jpg");
    let resultado = trabajo::sin_caer(&ruta, || panic!("simulado"));
    assert!(!resultado.ok);
    assert_eq!(
        resultado.error.as_deref(),
        Some("El archivo hizo fallar el procesado interno.")
    );
    assert_eq!(resultado.ruta, ruta);
}

#[test]
fn sobrescribir_no_pisa_otra_entrada_del_lote() {
    let carpeta = tempfile::tempdir().unwrap();
    let a_png = carpeta.path().join("a.png");
    let a_webp = carpeta.path().join("a.webp");
    // Ambos son la misma imagen válida (el formato se detecta por contenido).
    fs::copy(fixture("png"), &a_png).unwrap();
    fs::copy(fixture("png"), &a_webp).unwrap();
    let antes = fs::read(&a_webp).unwrap();
    let mut ajustes = Ajustes {
        formato: "webp".into(),
        ..Ajustes::default()
    };
    ajustes.salida.sufijo.clear();
    ajustes.si_existe = "sobrescribir".into();
    let rutas = vec![
        a_png.to_string_lossy().into(),
        a_webp.to_string_lossy().into(),
    ];
    let resultados = trabajo::lote(&rutas, &ajustes, &AtomicBool::new(false), |_, _| {});
    let nombre_a_png: String = a_png.to_string_lossy().into();
    let de_a_png = resultados
        .iter()
        .find(|r| r.ruta == nombre_a_png)
        .expect("a.png debe estar en los resultados");
    assert!(!de_a_png.ok);
    assert_eq!(
        de_a_png.error.as_deref(),
        Some("El destino coincide con otro archivo del lote.")
    );
    // El original a.webp (otra entrada del lote) queda intacto.
    assert_eq!(fs::read(&a_webp).unwrap(), antes);
}

#[test]
fn sobrescribir_no_escribe_dos_entradas_con_mismo_destino() {
    let carpeta = tempfile::tempdir().unwrap();
    let salida = carpeta.path().join("salida");
    fs::create_dir(&salida).unwrap();
    let dir1 = carpeta.path().join("dir1");
    let dir2 = carpeta.path().join("dir2");
    fs::create_dir(&dir1).unwrap();
    fs::create_dir(&dir2).unwrap();
    let x1 = dir1.join("x.jpg");
    let x2 = dir2.join("x.jpg");
    fs::copy(fixture("jpg"), &x1).unwrap();
    fs::copy(fixture("jpg"), &x2).unwrap();
    let mut ajustes = Ajustes::default();
    ajustes.salida.carpeta = Some(salida.to_string_lossy().into());
    ajustes.si_existe = "sobrescribir".into();
    let rutas = vec![x1.to_string_lossy().into(), x2.to_string_lossy().into()];
    let resultados = trabajo::lote(&rutas, &ajustes, &AtomicBool::new(false), |_, _| {});
    // Ninguna se informa como correcta en silencio: al menos una con error de colisión.
    assert!(
        resultados.iter().any(|r| !r.ok
            && r.error.as_deref() == Some("El destino coincide con otro archivo del lote."))
    );
    // El destino compartido no se escribe con el contenido de una sola sin avisar.
    assert!(!salida.join("x.jpg").exists());
}

#[test]
fn simulacion_de_lote_avisa_de_colisiones_al_sobrescribir() {
    let carpeta = tempfile::tempdir().unwrap();
    let a_png = carpeta.path().join("a.png");
    let a_webp = carpeta.path().join("a.webp");
    fs::copy(fixture("png"), &a_png).unwrap();
    fs::copy(fixture("png"), &a_webp).unwrap();
    let mut ajustes = Ajustes {
        formato: "webp".into(),
        ..Ajustes::default()
    };
    ajustes.salida.sufijo.clear();
    ajustes.si_existe = "sobrescribir".into();
    let rutas = vec![
        a_png.to_string_lossy().into(),
        a_webp.to_string_lossy().into(),
    ];
    let simulacion = trabajo::planificar_lote(&rutas, &ajustes);
    // La simulación decide igual que el lote real: colisión con error en español.
    assert!(
        simulacion.iter().all(|r| !r.ok
            && r.error.as_deref() == Some("El destino coincide con otro archivo del lote.")),
        "{simulacion:?}"
    );
    // Nada se escribe en disco: sigue existiendo solo lo que se puso.
    assert_eq!(fs::read_dir(carpeta.path()).unwrap().count(), 2);
}

#[test]
fn simulacion_de_lote_avisa_de_mismo_destino() {
    let carpeta = tempfile::tempdir().unwrap();
    let salida = carpeta.path().join("salida");
    let dir1 = carpeta.path().join("dir1");
    let dir2 = carpeta.path().join("dir2");
    fs::create_dir(&salida).unwrap();
    fs::create_dir(&dir1).unwrap();
    fs::create_dir(&dir2).unwrap();
    let x1 = dir1.join("x.jpg");
    let x2 = dir2.join("x.jpg");
    fs::copy(fixture("jpg"), &x1).unwrap();
    fs::copy(fixture("jpg"), &x2).unwrap();
    let mut ajustes = Ajustes::default();
    ajustes.salida.carpeta = Some(salida.to_string_lossy().into());
    ajustes.si_existe = "sobrescribir".into();
    let rutas = vec![x1.to_string_lossy().into(), x2.to_string_lossy().into()];
    let simulacion = trabajo::planificar_lote(&rutas, &ajustes);
    assert!(
        simulacion.iter().all(|r| !r.ok
            && r.error.as_deref() == Some("El destino coincide con otro archivo del lote.")),
        "{simulacion:?}"
    );
    // La carpeta de salida se queda vacía: la simulación no escribe nada.
    assert_eq!(fs::read_dir(&salida).unwrap().count(), 0);
}

#[cfg(unix)]
#[test]
fn sobrescribir_detecta_colision_con_carpeta_de_salida_enlazada() {
    let carpeta = tempfile::tempdir().unwrap();
    let a_png = carpeta.path().join("a.png");
    let a_webp = carpeta.path().join("a.webp");
    fs::copy(fixture("png"), &a_png).unwrap();
    fs::copy(fixture("png"), &a_webp).unwrap();
    let antes = fs::read(&a_webp).unwrap();
    // Carpeta de salida que es un enlace a la misma carpeta de las entradas.
    let enlace = carpeta.path().join("enlace");
    std::os::unix::fs::symlink(carpeta.path(), &enlace).unwrap();
    let mut ajustes = Ajustes {
        formato: "webp".into(),
        ..Ajustes::default()
    };
    ajustes.salida.carpeta = Some(enlace.to_string_lossy().into());
    ajustes.salida.sufijo.clear();
    ajustes.si_existe = "sobrescribir".into();
    let rutas = vec![
        a_png.to_string_lossy().into(),
        a_webp.to_string_lossy().into(),
    ];
    let resultados = trabajo::lote(&rutas, &ajustes, &AtomicBool::new(false), |_, _| {});
    let nombre_a_png: String = a_png.to_string_lossy().into();
    let de_a_png = resultados
        .iter()
        .find(|r| r.ruta == nombre_a_png)
        .expect("a.png debe estar en los resultados");
    assert!(!de_a_png.ok);
    assert_eq!(
        de_a_png.error.as_deref(),
        Some("El destino coincide con otro archivo del lote.")
    );
    // El original a.webp queda intacto: no se pisó por el enlace.
    assert_eq!(fs::read(&a_webp).unwrap(), antes);
}

#[cfg(unix)]
#[test]
fn sobrescribir_detecta_colision_a_traves_de_enlace_con_entrada_no_valida() {
    let carpeta = tempfile::tempdir().unwrap();
    let a_png = carpeta.path().join("a.png");
    let a_webp = carpeta.path().join("a.webp");
    fs::copy(fixture("png"), &a_png).unwrap();
    // a.webp existe pero no es una imagen válida: no entra al mapa de destinos,
    // así que la única regla que puede detectarla es destino-vs-entrada.
    fs::write(&a_webp, b"basura que no es imagen").unwrap();
    let antes = fs::read(&a_webp).unwrap();
    // Carpeta de salida que es un enlace a la misma carpeta de las entradas:
    // textualmente «enlace/a.webp» no es «carpeta/a.webp».
    let enlace = carpeta.path().join("enlace");
    std::os::unix::fs::symlink(carpeta.path(), &enlace).unwrap();
    let mut ajustes = Ajustes {
        formato: "webp".into(),
        ..Ajustes::default()
    };
    ajustes.salida.carpeta = Some(enlace.to_string_lossy().into());
    ajustes.salida.sufijo.clear();
    ajustes.si_existe = "sobrescribir".into();
    let rutas = vec![
        a_png.to_string_lossy().into(),
        a_webp.to_string_lossy().into(),
    ];
    let resultados = trabajo::lote(&rutas, &ajustes, &AtomicBool::new(false), |_, _| {});
    let nombre_a_png: String = a_png.to_string_lossy().into();
    let de_a_png = resultados
        .iter()
        .find(|r| r.ruta == nombre_a_png)
        .expect("a.png debe estar en los resultados");
    assert!(!de_a_png.ok);
    assert_eq!(
        de_a_png.error.as_deref(),
        Some("El destino coincide con otro archivo del lote.")
    );
    // El archivo ajeno queda intacto: no se pisó a través del enlace.
    assert_eq!(fs::read(&a_webp).unwrap(), antes);
}

#[test]
fn pixeles_de_trabajo_es_el_mayor_entro_salida() {
    // Una ampliación desde una entrada pequeña puede pedir una salida enorme:
    // el presupuesto de hilos debe dimensionarse por la salida, no por la entrada.
    let imagen = InfoImagen {
        ruta: "muestra.png".into(),
        nombre: "muestra.png".into(),
        formato: "png".into(),
        ancho: 400,
        alto: 400,
        peso: 1000,
    };
    assert_eq!(
        trabajo::pixeles_de_trabajo(
            &imagen,
            &Ajustes {
                redimension: Redimension::Ancho { valor: 3000 },
                ..Ajustes::default()
            }
        ),
        9_000_000
    );
    assert_eq!(
        trabajo::pixeles_de_trabajo(&imagen, &Ajustes::default()),
        160_000
    );
    // Entrada mayor que la salida: se dimensiona por la entrada.
    let grande = InfoImagen {
        ruta: "grande.png".into(),
        nombre: "grande.png".into(),
        formato: "png".into(),
        ancho: 4000,
        alto: 3000,
        peso: 1000,
    };
    assert_eq!(
        trabajo::pixeles_de_trabajo(
            &grande,
            &Ajustes {
                redimension: Redimension::Porcentaje { valor: 50 },
                ..Ajustes::default()
            }
        ),
        12_000_000
    );
}

#[test]
fn hilos_para_acota_la_concurrencia_por_presupuesto() {
    // 100 MP × 12 bytes/píxel = 1,2 GB por imagen: con 4 GiB de presupuesto
    // solo caben 3 en paralelo, aunque haya 16 núcleos.
    assert_eq!(trabajo::hilos_para(100_000_000, 16), 3);
    // Imagen pequeña: caben todas las imágenes en paralelo, sin exceder los núcleos.
    assert_eq!(trabajo::hilos_para(1_000_000, 16), 16);
    // El presupuesto nunca da más hilos que núcleos disponibles.
    assert_eq!(trabajo::hilos_para(100_000_000, 2), 2);
    // Sin píxeles conocidos (lote sin imágenes válidas): un hilo, no cero.
    assert_eq!(trabajo::hilos_para(0, 8), 8);
    assert_eq!(trabajo::hilos_para(100_000_000, 0), 1);
}

#[test]
fn hilos_para_satura_con_pixeles_de_u64_maximo() {
    // Una salida de redimensión puede llegar a u32::MAX × u32::MAX; la
    // multiplicación por BYTES_POR_PIXEL debe saturar sin desbordar ni pánico.
    assert_eq!(trabajo::hilos_para(u64::MAX, 8), 1);
    assert_eq!(trabajo::hilos_para(u64::MAX / 2, 16), 1);
}

#[test]
fn normalizar_clave_respeta_o_fusiona_mayusculas() {
    // Con distinción de mayúsculas la clave se devuelve tal cual;
    // sin ella, se devuelve en minúsculas para que el sistema de
    // archivos que no las distingue vea una sola clave.
    assert_eq!(
        trabajo::normalizar_clave("/x/Foto.WEBP", true),
        "/x/Foto.WEBP"
    );
    assert_eq!(
        trabajo::normalizar_clave("/x/Foto.WEBP", false),
        "/x/foto.webp"
    );
}

fn ajustes_sobrescribir() -> Ajustes {
    let mut ajustes = Ajustes {
        si_existe: "sobrescribir".into(),
        ..Ajustes::default()
    };
    ajustes.salida.sufijo.clear();
    ajustes
}

#[test]
fn puede_sobrescribir_originales_sigue_la_misma_regla_que_el_contrato() {
    let carpeta = tempfile::tempdir().unwrap();
    let origen = carpeta.path().join("origen");
    fs::create_dir(&origen).unwrap();
    let entrada = origen.join("foto.png");
    fs::copy(fixture("png"), &entrada).unwrap();
    let ruta_entrada: String = entrada.to_string_lossy().into();
    let mut ajustes = ajustes_sobrescribir();
    // (a) salida en una carpeta distinta → false
    let otra = carpeta.path().join("otra");
    fs::create_dir(&otra).unwrap();
    ajustes.salida.carpeta = Some(otra.to_string_lossy().into());
    assert!(
        !trabajo::puede_sobrescribir_originales(std::slice::from_ref(&ruta_entrada), &ajustes),
        "carpeta distinta no debe poder sobrescribir"
    );
    // (d) si_existe «renombrar» → false
    let mut renombrar = ajustes.clone();
    renombrar.si_existe = "renombrar".into();
    assert!(!trabajo::puede_sobrescribir_originales(
        std::slice::from_ref(&ruta_entrada),
        &renombrar
    ));
    // (c) sufijo «_min» → false
    let mut con_sufijo = ajustes.clone();
    con_sufijo.salida.sufijo = "_min".into();
    assert!(!trabajo::puede_sobrescribir_originales(
        std::slice::from_ref(&ruta_entrada),
        &con_sufijo
    ));
    // (e) sin carpeta de salida (None o vacía) → true
    ajustes.salida.carpeta = None;
    assert!(trabajo::puede_sobrescribir_originales(
        std::slice::from_ref(&ruta_entrada),
        &ajustes
    ));
    ajustes.salida.carpeta = Some(String::new());
    assert!(trabajo::puede_sobrescribir_originales(
        std::slice::from_ref(&ruta_entrada),
        &ajustes
    ));
    // (f) rutas vacías con carpeta de salida → true (en la duda, sí)
    ajustes.salida.carpeta = Some(origen.to_string_lossy().into());
    assert!(trabajo::puede_sobrescribir_originales(&[], &ajustes));
    // Salida en la carpeta de las entradas (sin enlaces) → true
    assert!(trabajo::puede_sobrescribir_originales(
        std::slice::from_ref(&ruta_entrada),
        &ajustes
    ));
}

#[cfg(unix)]
#[test]
fn puede_sobrescribir_originales_resuelve_enlaces_simbolicos() {
    // La carpeta de salida es un enlace a la carpeta donde está la entrada:
    // el JS lo compara como texto y no lo ve; el motor resuelve y sí lo ve.
    let carpeta = tempfile::tempdir().unwrap();
    let origen = carpeta.path().join("origen");
    fs::create_dir(&origen).unwrap();
    let entrada = origen.join("foto.png");
    fs::copy(fixture("png"), &entrada).unwrap();
    let ruta_entrada: String = entrada.to_string_lossy().into();
    let enlace = carpeta.path().join("enlace");
    std::os::unix::fs::symlink(&origen, &enlace).unwrap();
    let mut ajustes = ajustes_sobrescribir();
    ajustes.salida.carpeta = Some(enlace.to_string_lossy().into());
    assert!(
        trabajo::puede_sobrescribir_originales(&[ruta_entrada], &ajustes),
        "el enlace a la carpeta de los originales debe detectarse"
    );
}

#[cfg(target_os = "linux")]
#[test]
fn puede_sobrescribir_originales_distingue_mayusculas_de_carpetas() {
    // En Linux «Origen» y «origen» son dos carpetas distintas: la salida en
    // «origen» NO puede sobrescribir los originales de «Origen».
    let carpeta = tempfile::tempdir().unwrap();
    let origen_mayuscula = carpeta.path().join("Origen");
    let origen_minuscula = carpeta.path().join("origen");
    fs::create_dir(&origen_mayuscula).unwrap();
    fs::create_dir(&origen_minuscula).unwrap();
    let entrada = origen_mayuscula.join("foto.png");
    fs::copy(fixture("png"), &entrada).unwrap();
    let mut ajustes = ajustes_sobrescribir();
    ajustes.salida.carpeta = Some(origen_minuscula.to_string_lossy().into());
    assert!(
        !trabajo::puede_sobrescribir_originales(&[entrada.to_string_lossy().into()], &ajustes),
        "carpetas que solo difieren en mayúsculas no deben confundirse en Linux"
    );
}

#[cfg(target_os = "linux")]
#[test]
fn no_colisionan_nombres_que_solo_difieren_en_mayusculas() {
    // En Linux son dos archivos distintos: un lote con «sobrescribir»
    // formato original y sufijo vacío debe procesar ambos sin colisión.
    let carpeta = tempfile::tempdir().unwrap();
    let mayuscula = carpeta.path().join("Foto.png");
    let minuscula = carpeta.path().join("foto.png");
    fs::copy(fixture("png"), &mayuscula).unwrap();
    fs::copy(fixture("png"), &minuscula).unwrap();
    let mut ajustes = Ajustes::default();
    ajustes.salida.sufijo.clear();
    ajustes.si_existe = "sobrescribir".into();
    let rutas = vec![
        mayuscula.to_string_lossy().into(),
        minuscula.to_string_lossy().into(),
    ];
    let resultados = trabajo::lote(&rutas, &ajustes, &AtomicBool::new(false), |_, _| {});
    assert!(resultados.iter().all(|r| r.ok), "{resultados:?}");
    assert!(resultados.iter().all(|r| r.error.is_none()));
}

#[test]
fn comprobar_lectura_valida_lo_leido_contra_la_info() {
    // La lectura debe coincidir con la información previa: mismo formato y dimensiones.
    let (_carpeta, ruta) = preparar("png");
    let imagen = trabajo::info(&ruta).unwrap();
    let bytes = fs::read(&ruta).unwrap();
    assert!(trabajo::comprobar_lectura(&imagen, &bytes).is_ok());
    // Formato distinto (JPEG informado, bytes de un PNG): el archivo cambió.
    let jpeg = trabajo::info(fixture("jpg").to_str().unwrap()).unwrap();
    let png_bytes = fs::read(fixture("png")).unwrap();
    let err = trabajo::comprobar_lectura(&jpeg, &png_bytes).unwrap_err();
    assert_eq!(err, "El archivo cambió mientras se procesaba.");
    // Sin bytes: también es una diferencia con lo informado.
    let err = trabajo::comprobar_lectura(&imagen, &[]).unwrap_err();
    assert_eq!(err, "El archivo cambió mientras se procesaba.");
}

fn rechazar_archivo_no_normal(ruta: PathBuf) {
    con_timeout(move || {
        let ruta = ruta.to_str().unwrap();
        let esperado = "La ruta no es un archivo normal.";
        assert_eq!(trabajo::info(ruta).unwrap_err(), esperado);
        assert_eq!(trabajo::miniatura(ruta, 96).unwrap_err(), esperado);
        let resultado = trabajo::procesar_archivo(ruta, &Ajustes::default());
        assert!(!resultado.ok);
        assert_eq!(resultado.error.as_deref(), Some(esperado));
    });
}

#[test]
fn rechaza_directorios_antes_de_abrir() {
    let carpeta = tempfile::tempdir().unwrap();
    rechazar_archivo_no_normal(carpeta.path().into());
}

#[cfg(unix)]
#[test]
fn rechaza_fifo_y_su_enlace_sin_bloquear() {
    let carpeta = tempfile::tempdir().unwrap();
    let fifo = carpeta.path().join("tuberia.png");
    assert!(
        std::process::Command::new("mkfifo")
            .arg(&fifo)
            .status()
            .unwrap()
            .success()
    );
    rechazar_archivo_no_normal(fifo.clone());
    let enlace = carpeta.path().join("enlace.png");
    std::os::unix::fs::symlink(fifo, &enlace).unwrap();
    rechazar_archivo_no_normal(enlace);
}

#[cfg(unix)]
#[test]
fn permite_enlaces_a_imagenes_normales() {
    let (carpeta, ruta) = preparar("jpg");
    let enlace = carpeta.path().join("enlace.jpg");
    std::os::unix::fs::symlink(&ruta, &enlace).unwrap();
    let enlace = enlace.to_str().unwrap();
    assert_eq!(trabajo::info(enlace).unwrap().formato, "jpeg");
    let imagen = decodificar_miniatura(&trabajo::miniatura(enlace, 96).unwrap());
    assert_eq!((imagen.width(), imagen.height()), (96, 64));
    let resultado = trabajo::procesar_archivo(enlace, &Ajustes::default());
    assert!(resultado.ok, "{resultado:?}");
    assert_eq!(trabajo::info(&ruta).unwrap().ancho, 240);
}
