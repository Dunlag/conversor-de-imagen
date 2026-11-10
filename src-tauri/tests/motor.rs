use conversor_imagen::{
    ajustes, tema,
    tipos::{Ajustes, Redimension},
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
    assert!(!trabajo::procesar_archivo(&ruta, &ajustes).ok);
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
