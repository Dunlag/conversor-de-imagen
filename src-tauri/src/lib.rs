pub mod ajustes;
pub mod tema;
pub use conversor_imagen_motor::{tipos, trabajo};

use std::{
    collections::HashMap,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};
use tauri::{Emitter, Manager, State};
use tipos::*;

#[derive(Default)]
struct Estado {
    lotes: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

#[tauri::command]
async fn leer_info(rutas: Vec<String>) -> Vec<InfoImagen> {
    tauri::async_runtime::spawn_blocking(move || {
        rutas.iter().filter_map(|r| trabajo::info(r).ok()).collect()
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
async fn puede_sobrescribir_originales(rutas: Vec<String>, ajustes: Ajustes) -> bool {
    tauri::async_runtime::spawn_blocking(move || {
        trabajo::puede_sobrescribir_originales(&rutas, &ajustes)
    })
    .await
    // En la duda, sí: si el join falla, se avisa como si pudiera sobrescribir.
    .unwrap_or(true)
}

#[tauri::command]
async fn miniatura(ruta: String, lado: u32) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || trabajo::miniatura(&ruta, lado))
        .await
        .map_err(|e| format!("No se pudo generar la miniatura: {e}"))?
}

#[tauri::command]
async fn procesar_lote<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    estado: State<'_, Estado>,
    rutas: Vec<String>,
    ajustes: serde_json::Value,
    id_lote: String,
) -> Result<Vec<ResultadoArchivo>, String> {
    let ajustes: Ajustes = serde_json::from_value(ajustes)
        .map_err(|_| "Los ajustes no tienen una estructura válida.")?;
    ajustes.validar()?;
    if id_lote.trim().is_empty() {
        return Err("El identificador del lote no puede estar vacío.".into());
    }
    let cancelado = Arc::new(AtomicBool::new(false));
    {
        let mut lotes = estado
            .lotes
            .lock()
            .map_err(|_| "No se pudo acceder a los lotes.")?;
        if lotes.contains_key(&id_lote) {
            return Err("Ya existe un lote activo con ese identificador.".into());
        }
        lotes.insert(id_lote.clone(), cancelado.clone());
    }
    let id = id_lote.clone();
    let manejador = app.clone();
    let resultado = tauri::async_runtime::spawn_blocking(move || {
        let resultados = trabajo::lote(&rutas, &ajustes, &cancelado, |hechos, resultado| {
            let _ = manejador.emit(
                "lote:progreso",
                Progreso {
                    id_lote: id.clone(),
                    hechos,
                    total: rutas.len(),
                    resultado: resultado.clone(),
                },
            );
        });
        let _ = manejador.emit(
            "lote:fin",
            Fin {
                id_lote: id,
                ok: resultados.iter().filter(|r| r.ok && !r.omitido).count(),
                omitidos: resultados.iter().filter(|r| r.omitido).count(),
                fallidos: resultados.iter().filter(|r| !r.ok).count(),
                bytes_antes: resultados
                    .iter()
                    .filter(|r| r.ok && !r.omitido)
                    .map(|r| r.peso_antes)
                    .sum(),
                bytes_despues: resultados
                    .iter()
                    .filter(|r| r.ok && !r.omitido)
                    .map(|r| r.peso_despues)
                    .sum(),
                cancelado: cancelado.load(Ordering::SeqCst),
            },
        );
        resultados
    })
    .await
    .map_err(|e| format!("No se pudo completar el lote: {e}"));
    estado
        .lotes
        .lock()
        .map_err(|_| "No se pudo cerrar el lote.")?
        .remove(&id_lote);
    resultado
}

#[tauri::command]
fn cancelar_lote(estado: State<'_, Estado>, id_lote: String) {
    if let Ok(lotes) = estado.lotes.lock()
        && let Some(cancelado) = lotes.get(&id_lote)
    {
        cancelado.store(true, Ordering::SeqCst);
    }
}

#[tauri::command]
fn leer_ajustes<R: tauri::Runtime>(app: tauri::AppHandle<R>) -> Ajustes {
    app.path()
        .app_config_dir()
        .ok()
        .map(|p| ajustes::leer(&p.join("ajustes.json")))
        .unwrap_or_default()
}

#[tauri::command]
fn guardar_ajustes<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    ajustes: serde_json::Value,
) -> Result<(), String> {
    let ajustes: Ajustes = serde_json::from_value(ajustes)
        .map_err(|_| "Los ajustes no tienen una estructura válida.")?;
    ajustes.validar()?;
    let carpeta = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("No se encontró la carpeta de configuración: {e}"))?;
    ajustes::guardar(&carpeta.join("ajustes.json"), &ajustes)
}

#[tauri::command]
fn leer_tema_omarchy() -> Option<tema::TemaOmarchy> {
    let estado = std::env::var_os("XDG_STATE_HOME")
        .filter(|v| !v.is_empty())
        .map(std::path::PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME").map(|h| std::path::PathBuf::from(h).join(".local/state"))
        })?;
    tema::leer(&estado.join("omarchy/current"))
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Estado::default())
        .invoke_handler(tauri::generate_handler![
            leer_info,
            miniatura,
            puede_sobrescribir_originales,
            procesar_lote,
            cancelar_lote,
            leer_ajustes,
            guardar_ajustes,
            leer_tema_omarchy
        ])
        .run(tauri::generate_context!())
        .expect("No se pudo iniciar el conversor de imagen");
}

#[cfg(test)]
mod pruebas_ipc {
    use super::*;
    use serde_json::{Value, json};
    use tauri::{
        Listener,
        ipc::{CallbackFn, InvokeBody},
        test::{INVOKE_KEY, get_ipc_response, mock_builder, mock_context, noop_assets},
        webview::InvokeRequest,
    };

    #[test]
    fn invoke_acepta_camel_case_y_emite_eventos_del_contrato() {
        let app = mock_builder()
            .manage(Estado::default())
            .invoke_handler(tauri::generate_handler![
                leer_info,
                miniatura,
                puede_sobrescribir_originales,
                procesar_lote,
                cancelar_lote,
                leer_ajustes,
                guardar_ajustes,
                leer_tema_omarchy
            ])
            .build(mock_context(noop_assets()))
            .unwrap();
        let ventana = tauri::WebviewWindowBuilder::new(&app, "main", Default::default())
            .build()
            .unwrap();
        let invocar = |cmd: &str, body: Value| {
            get_ipc_response(
                &ventana,
                InvokeRequest {
                    cmd: cmd.into(),
                    callback: CallbackFn(0),
                    error: CallbackFn(1),
                    url: if cfg!(any(windows, target_os = "android")) {
                        "http://tauri.localhost"
                    } else {
                        "tauri://localhost"
                    }
                    .parse()
                    .unwrap(),
                    body: InvokeBody::Json(body),
                    headers: Default::default(),
                    invoke_key: INVOKE_KEY.into(),
                },
            )
            .map(|r| r.deserialize::<Value>().unwrap())
        };
        assert_eq!(
            invocar("leer_info", json!({"rutas": ["/no/existe"]})).unwrap(),
            json!([])
        );
        let fixture =
            std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/muestra.jpg");
        let carpeta_info = tempfile::tempdir().unwrap();
        let enorme = carpeta_info.path().join("enorme.jpg");
        let mut cabecera = std::fs::read(&fixture).unwrap();
        let sof = cabecera
            .windows(2)
            .position(|v| v[0] == 0xff && matches!(v[1], 0xc0..=0xc2))
            .unwrap();
        cabecera[sof + 5..sof + 7].copy_from_slice(&20_000u16.to_be_bytes());
        cabecera[sof + 7..sof + 9].copy_from_slice(&20_000u16.to_be_bytes());
        std::fs::write(&enorme, cabecera).unwrap();
        assert_eq!(
            trabajo::info(enorme.to_str().unwrap()).unwrap_err(),
            "La imagen es demasiado grande (máx. 100 megapíxeles)."
        );
        let infos = invocar(
            "leer_info",
            json!({"rutas": [fixture, enorme, carpeta_info.path(), "/no/existe"]}),
        )
        .unwrap();
        assert_eq!(infos.as_array().unwrap().len(), 1);
        assert_eq!(infos[0]["ruta"], fixture.to_str().unwrap());
        assert_eq!(infos[0]["ancho"], 240);
        let url = invocar("miniatura", json!({"ruta": fixture, "lado": 96})).unwrap();
        assert!(url.as_str().unwrap().starts_with("data:image/jpeg;base64,"));
        assert!(invocar("miniatura", json!({"ruta": "/no/existe", "lado": 96})).is_err());
        let fin = Arc::new(Mutex::new(None));
        let recibido = fin.clone();
        app.listen("lote:fin", move |evento| {
            *recibido.lock().unwrap() =
                Some(serde_json::from_str::<Value>(evento.payload()).unwrap());
        });
        assert_eq!(
            invocar(
                "procesar_lote",
                json!({"rutas": [], "ajustes": Ajustes::default(), "idLote": "prueba-ipc"})
            )
            .unwrap(),
            json!([])
        );
        let evento = fin.lock().unwrap().clone().unwrap();
        assert_eq!(evento["id_lote"], "prueba-ipc");
        assert_eq!(evento["cancelado"], false);
        assert_eq!(evento["ok"], 0);
        assert!(invocar("cancelar_lote", json!({"idLote": "prueba-ipc"})).is_ok());
        let carpeta = tempfile::tempdir().unwrap();
        let ruta = carpeta.path().join("degradado.jpg");
        let imagen = image::RgbImage::from_fn(256, 128, |x, y| {
            image::Rgb([x as u8, (x / 2 + y) as u8, (y * 2) as u8])
        });
        image::codecs::jpeg::JpegEncoder::new_with_quality(
            std::fs::File::create(&ruta).unwrap(),
            20,
        )
        .encode_image(&imagen)
        .unwrap();
        let resultados = invocar(
            "procesar_lote",
            json!({
                "rutas": [ruta], "ajustes": Ajustes { calidad: 100, ..Ajustes::default() },
                "idLote": "optimizado-ipc"
            }),
        )
        .unwrap();
        assert_eq!(resultados[0]["ya_optimizado"], true);
        let evento = fin.lock().unwrap().clone().unwrap();
        assert_eq!(evento["ok"], 1);
        assert_eq!(evento["bytes_antes"], evento["bytes_despues"]);
        assert_eq!(
            evento["bytes_antes"],
            std::fs::metadata(&ruta).unwrap().len()
        );
    }
}
