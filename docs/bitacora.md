# Bitácora

Cronología del proyecto: qué se ha hecho, en qué orden y por qué. Las entradas nuevas van al final, con fecha y hora. No se reescriben entradas antiguas; si algo cambió, se anota en una entrada nueva.

Documentos relacionados: [README-aprendizaje.md](README-aprendizaje.md), [decisiones.md](decisiones.md), [conceptos.md](conceptos.md), [api.md](api.md).

---

## 2026-11-09 20:34 · Commit base

- **Qué:** commit `02000da` "Base del proyecto: contrato de API y CLAUDE.md" en `main`.
- **Contiene:** `CLAUDE.md` (guía del proyecto y del flujo con Orca) y `docs/api.md` (contrato entre motor e interfaz).
- **Por qué:** fijar primero la forma de los datos y las instrucciones, para que motor e interfaz puedan avanzar en paralelo sin esperarse. Ver [D-008](decisiones.md#d-008--contrato-de-api-antes-del-código).

## 2026-11-09 20:37 · Worktree de documentación

- **Qué:** se crea el worktree `Documentacion` (rama `Documentacion`) desde `02000da`.
- **Por qué:** la documentación de aprendizaje se escribe en una rama propia, sin tocar el contrato ni `CLAUDE.md` (los mantiene el coordinador).
- **Alcance de esta rama:** solo ficheros nuevos en `docs/`: `README-aprendizaje.md`, `decisiones.md`, `conceptos.md` y `bitacora.md`.

## 2026-11-09 20:43 · Commit `312e21c` en Motor y Frontend: `leer_tema_omarchy`

- **Qué:** commit `312e21c` "api: leer_tema_omarchy", que añade una fila a la tabla de comandos de `api.md`: `leer_tema_omarchy`, que devuelve el tema de Omarchy (nombre, modo claro/oscuro y colores) o `null` fuera de Omarchy.
- **Dónde:** el commit está en las ramas **Motor** y **Frontend**. Todavía **no está en `main`** ni en la rama `Documentacion`, donde `api.md` sigue sin esa fila.
- **Por qué:** la app debe seguir el tema de Omarchy. Se decidió reconsultar el tema al recuperar el foco en lugar de vigilar el fichero; ver [D-009](decisiones.md#d-009--tema-de-omarchy-se-reconsulta-al-recuperar-el-foco-sin-watcher).

## Estado de las ramas Motor y Frontend (lectura, en esta entrada)

Lo que hay en cada rama en el momento de esta entrada. Todo es **trabajo en curso**: hay ficheros sin commitear, no hay commits de implementación todavía y no se ha compilado ni probado nada.

**Motor (`src-tauri/`), sin commitear:**

- `build.rs`, `Cargo.toml`, `tauri.conf.json`, `icons/`, `capabilities/`, `src/`, `tests/`.
- Estructura de un proyecto Tauri 2 con carpeta de pruebas. No se ha leído el contenido de cada fichero en esta entrada.

**Frontend (`src/`, `tests-frontend/`), sin commitear:**

- `src/api.js`, `src/omarchy.js`, `src/tema.js`, `src/tema-puro.js`, `src/nucleo/`, `src/assets/`.
- `tests-frontend/nucleo.test.js`.
- La carpeta `tests-frontend/` sugiere que la lógica pura (núcleo) se prueba aparte del DOM, tal como pide CLAUDE.md.

**Pendiente de verificar:** que el motor compile (`cargo build`), que `cargo test` pase, y que la interfaz arranque con `cargo tauri dev`. Ninguno de estos comandos se ha ejecutado desde esta rama de documentación.

## Pendiente de la bitácora

- Entrada final cuando Motor y Frontend tengan sus commits finales. Hasta entonces, esta bitácora se queda en el estado descrito arriba.
- Actualizar [api.md](api.md) en `main` con `leer_tema_omarchy`, o confirmar que el coordinador lo hará al fusionar. Lo decide el coordinador, no esta rama.

## 2026-11-09 · Entrada final: Motor y Frontend fusionados en `main`

Esta entrada cierra la bitácora. Se basa en la lectura del código y de los commits de `main` (merge `15ebe2b`); la rama Documentacion ha hecho `git merge main` para incorporarlos.

### Qué hizo cada rama

**Frontend** (commit `5a23361`, fusionado en `7827566`):

- Interfaz JS vanilla ESM sin build: `src/index.html`, `src/estilos.css`, `src/app.js`.
- `src/api.js` es la única frontera con Rust. Si existe `window.__TAURI__`, usa `invoke`/`listen` reales; si no, un **mock** simula el motor para probar la interfaz en un navegador.
- Módulos puros sin DOM en `src/nucleo/` (`ahorro.js`, `ajustes.js`, `formato.js`), más `src/omarchy.js`, `src/tema.js` y `src/tema-puro.js` para el tema.
- Fuentes Anton e IBM Plex Mono con su licencia OFL en `src/assets/`.
- Pruebas de la lógica pura en `tests-frontend/nucleo.test.js`.

**Motor** (commit `b6247eb`, fusionado en `15ebe2b`):

- Proyecto Tauri 2 en `src-tauri/`: `lib.rs` (comandos y registro), `tipos.rs`, `ajustes.rs` (validación), `trabajo.rs` (traducción a libcaesium y lote en paralelo con `rayon`), `tema.rs` (lectura del tema de Omarchy).
- Comandos: `leer_info`, `procesar_lote`, `cancelar_lote`, `leer_ajustes`, `guardar_ajustes`, `leer_tema_omarchy`. Eventos: `lote:progreso` y `lote:fin`. Cancelación cooperativa.
- Configuración en `tauri.conf.json`: `withGlobalTauri: true`, una CSP restrictiva (`default-src 'self'`, `connect-src 'self' ipc: http://ipc.localhost`) y el plugin `dialog`.
- Pruebas en `src-tauri/tests/motor.rs` con fixtures JPEG, PNG y WebP.

Según el informe del propio Motor (`/tmp/motor-verificacion.txt`), `cargo test`, `cargo clippy -D warnings`, `cargo fmt --check` y `cargo build` terminaron con código 0, y `cargo tauri dev --no-watch` abrió la ventana. Ese informe lo escribió el agente de Motor; esta entrada no lo ha vuelto a ejecutar.

### Excepción al contrato: plugin `dialog`

`docs/api.md` no menciona los diálogos de sistema, pero la app los necesita para elegir archivos y carpeta de salida:

- Motor añade `tauri-plugin-dialog` en `Cargo.toml` y el permiso `dialog:allow-open` en `src-tauri/capabilities/default.json`.
- Frontend lo usa en `src/api.js` (`elegirArchivos`, `elegirCarpeta`) y lo marca con un comentario `shortcut:` porque no está en el contrato.

Es una excepción: la interfaz llama a un plugin, no a un comando del contrato. Pendiente para el coordinador: documentarlo en `api.md`, o decidir que `elegirArchivos` y `elegirCarpeta` pasen a ser comandos propios del motor.

### Limitaciones de libcaesium (versión 0.21.2, fijada en `Cargo.lock`)

Según el informe de Motor:

1. **GIF sin pérdida:** libcaesium no garantiza un modo sin pérdida para GIF. El motor devuelve un error en español en lugar de afirmar falsamente que el resultado es sin pérdida.
2. **Tamaño objetivo:** la búsqueda puede terminar por tolerancia o por calidad mínima. El motor comprueba los bytes finales y rechaza el resultado si supera el máximo.
3. **Archivos que ya caben:** `compress_to_size` copia el archivo sin cambios y no redimensiona. El motor aplica antes la calidad y los metadatos para no ignorar esos ajustes.
4. **Animaciones aplanadas:** la conversión usa `image::decode`, así que un GIF animado o un TIFF de varias páginas se convierte solo a su primer fotograma o página. La recompresión de un GIF original sí usa la ruta animada de libcaesium.
5. **Sin pérdida no es "sin codificar":** en una conversión a JPEG hace falta una codificación JPEG inicial, aunque se pida sin pérdida.
6. **AVIF:** excluido, como indica el contrato.

### Qué NO se ha verificado

- **Empaquetado:** no se ha ejecutado `cargo tauri build`. El informe de Motor dice que solo se pidió `cargo build`.
- **Omarchy real:** `leer_tema_omarchy` se ha probado en una carpeta temporal, no en un Omarchy real con su `colors.toml` y sus cambios de tema.
- **Accesibilidad (a11y):** no hay auditoría de contraste, foco ni lector de pantalla.
- **Interfaz en Tauri:** la captura de ventana citada por Motor (`/tmp/motor-ventana.png`) no la he revisado en esta entrada. Tampoco he ejecutado las pruebas de Frontend (`tests-frontend/nucleo.test.js`).
- **CSP en ejecución:** la CSP está declarada, pero no he comprobado que no bloquee nada en la app real.
- **Contrato:** `api.md` en `main` ya incluye `leer_tema_omarchy`, pero no el plugin `dialog`.

### Estado actual

- Motor y Frontend están fusionados en `main` (`15ebe2b`). El estado descrito en la entrada anterior (20:43) ya no es el vigente.
- La bitácora queda cerrada, salvo que se decida documentar la excepción de `dialog` en `api.md` o las verificaciones pendientes.
