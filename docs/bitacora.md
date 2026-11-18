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

## 2026-11-10 · Prueba real, hallazgos y estilo (fase 1)

Entradas posteriores a la entrada final. Se basan en el código de `main` (merge `22e6ed8`), en el informe `src-tauri/INFORME_CALIDAD.txt` de Motor y en los commits citados. Las cifras de la prueba real son las que comunicó el coordinador; esta rama no ha vuelto a ejecutar la app.

### 1. Prueba real en Tauri

- Entrada: una foto JPEG de la carpeta Descargas, 3000×4000, 2,89 MB (2.892.873 bytes), sin metadatos EXIF en la salida.
- Resultado con el motor: **2,89 MB → 898 KB**, reducción de **−68,9 %**. Las dimensiones se mantienen (3000×4000).
- Esta prueba confirma el flujo de punta a punta, pero no cubre todos los formatos ni los lotes grandes.

### 2. Hallazgos de la prueba y correcciones (Motor, commit `0a9d55c`, fusionado en `826d911`)

**a) Permisos 0600 en la salida.** El fichero temporal se crea con permisos restrictivos (0600) y el archivo final los heredaba. Corrección: tras escribir el temporal y antes de publicarlo, el motor copia los permisos del original. En el experimento, la salida sale con 0644, igual que la entrada. La publicación sigue siendo atómica y no sobrescribe.

**b) Extensión `.jpg` → `.jpeg`.** Al convertir, el motor usaba siempre la extensión del formato de salida y cambiaba `.jpg` por `.jpeg`. Corrección: si el formato no cambia, se conserva la extensión original (`.jpg`, `.jpeg` o `.JPG`); si cambia, se usa la del nuevo formato. El sufijo y el contador de colisiones usan esa misma extensión.

**c) La estimación «q≈50» de ImageMagick era engañosa.** `identify -format '%Q'` estima una calidad a partir de las tablas de cuantización, y no recupera la calidad que pidió mozjpeg. En la misma foto devolvía 92 para una entrada de calidad 50, 50 para calidad 80 y 88 para calidad 95. Verificación:

| Codificador y calidad pedida | Bytes | PSNR RGB (dB) |
|---|---|---|
| Motor (= libcaesium directo) / 80 | 898.710 | 37,96 |
| cjpeg mozjpeg / 80, 2×2, sin metadatos | 898.496 | 37,96 |

- El motor y libcaesium directo dan **archivos idénticos byte a byte** en calidades 50, 80 y 95. Las tablas de cuantización de q80 coinciden con las de cjpeg.
- La diferencia entre el motor y cjpeg (214 bytes, unas 0,024 %) se explica por el muestreo y los metadatos, no por otro codificador.
- Decisión: **no se cambia el mapeo de calidad**. Ver [D-011](decisiones.md#d-011--mantener-el-mapeo-de-calidad-tras-comparar-con-mozjpeg).

Se añadieron pruebas de regresión: igualdad frente a libcaesium con calidades 40, 80 y 95; permisos 0644, 0640 y 0600; extensiones `.jpg`, `.jpeg` y `.JPG` con colisiones; y cambio de extensión al convertir de verdad a WebP. Según el informe de Motor, `cargo test` pasa 13 de 13, con clippy y fmt sin avisos. Esta rama no lo ha vuelto a ejecutar.

### 3. Estilo, fase 1 (Frontend, commit `8696418`, fusionado en `22e6ed8`)

Se añade el estilo de sitio-cli en su primera fase:

- **Barra de progreso de metal líquido** en WebGL2 (`src/fluido.js` y `src/fluido.frag.glsl`, un shader portado de spotseek). Si WebGL2 no existe, cae a una versión en CSS.
- **Titular con campo de distancia (SDF)** (`src/sdf.js`) que se funde entre dos palabras (morph) y tiene una ráfaga de glitch. Las curvas de animación son funciones puras en `src/animacion.js`, con tests en `tests-frontend/animacion.test.js`.
- **Filas de color** con los colores de identidad `c0`..`c6` en `src/estilos.css`.
- **Diseño responsive.**

Ver [WebGL2 y SDF](conceptos.md#webgl2-y-sdf) para la explicación de estas dos técnicas. La decisión de dividir el estilo en fases está en [D-012](decisiones.md#d-012--estilo-de-sitio-cli-en-dos-fases).

**Fase 2, pendiente:** panel ASCII, monograma y panel de salud.

### 4. Error mal distinguido del rojo (en corrección)

La fila con error usa el mismo color que la fila `c0`: en `src/estilos.css`, `.c0` y `.error` usan `var(--rojo)`. Por eso un error se confunde con una fila terminada en rojo. El coordinador informa de que está en corrección; esta rama no ha revisado esa corrección.

### 5. Lecciones del proceso

- **`wtype` no entrega Enter ni Escape a los diálogos GTK.** Para pulsar esas teclas en el diálogo de archivos hay que usar otro método, no `wtype`.
- **`pkill -f` mató la shell del worker.** Un patrón amplio con `pkill -f` puede alcanzar al propio proceso que lo ejecuta. Regla del usuario: matar siempre por PID, nunca con patrones amplios.

### 6. Pendiente

- **Icono real:** la app usa un icono de prueba de 104 bytes (`src-tauri/icons/icon.png`).
- **`cargo tauri build`:** empaquetado no ejecutado.
- **Lote real completo:** la prueba cubre una foto, no un lote grande.
- **Tema de Omarchy:** no probado en un Omarchy real.
- **Accesibilidad (a11y):** no auditada; el titular animado y el shader necesitan revisión (por ejemplo, respetar movimiento reducido).
- **Fase 2 del estilo:** panel ASCII, monograma y panel de salud.
- **Corrección del error en rojo:** en curso.

---

## 2026-11-11 · Error-row, barra quieta, sondeo del tema y lote real

Entradas nuevas que cierran o amplían puntos de las entradas anteriores. Ninguna entrada antigua se reescribe. Todo lo citado está ya en `main` (comprobado con `git merge-base`) salvo que se diga lo contrario.

### 1. Fila con error: estilo propio (cierra el punto 4 de 2026-11-10)

- **Qué:** la fila con error ya no comparte color con `c0`. Tiene fondo con rayado diagonal, borde discontinuo y el texto «✕ Error» en la columna de estado. Se distingue por la forma, no solo por el color.
- **Dónde:** commit `b06ea81` (Frontend), fusionado en `53a8bbd`. En el código: clase `.fila.fallo` en `src/estilos.css` y la lógica de `pintarLista` en `src/app.js`.
- **Por qué:** en la prueba del 10 de noviembre, un error se confundía con una fila terminada en rojo. Un color solo no basta: quien no distingue el rojo también necesita otra señal.
- **Detalle:** las filas con error no consumen un color de la serie `c1..c6`, así que las filas buenas no cambian de color cuando aparece un error.

### 2. Barra de metal líquido quieta en reposo

- **Qué:** cuando no hay lote en curso, la barra deja de pedir fotogramas (`requestAnimationFrame`) y se queda dibujada. El bucle solo vuelve a arrancar al empezar un lote o al cambiar de estado.
- **Dónde:** commit `d5e56bc` (Frontend), fusionado en `5c7319e`. En el código: `src/fluido.js`, funciones `pintar`/`bucle` y `pedirFrame`.
- **Por qué:** una animación que no se ve no debe gastar CPU ni batería, sobre todo en un portátil sin GPU dedicada (el equipo es un ThinkPad sin GPU potente).
- **Relación con las fases:** es parte de la fase 1 del estilo ([D-012](decisiones.md#d-012--estilo-de-sitio-cli-en-dos-fases)). Las ráfagas de glitch del titular solo se disparan con la ventana enfocada y visible.

### 3. Tema de Omarchy: sondeo en lugar de confiar en el foco

- **Qué:** con el ajuste de tema «sistema», la interfaz vuelve a leer el tema de Omarchy cada ~2 segundos mientras la ventana está visible. Solo repinta cuando la huella del tema cambia.
- **Dónde:** commit `d5e56bc`, fusionado en `5c7319e`. En el código: `sondearTema` y `pintarTema` en `src/app.js`, y la lógica pura en `src/tema-puro.js`.
- **Por qué:** [D-009](decisiones.md#d-009--tema-de-omarchy-se-reconsulta-al-recuperar-el-foco-sin-watcher) decidió reconsultar al recuperar el foco. En la prueba, el evento `focus` no era fiable en WebKitGTK, así que el foco por sí solo no bastaba. El sondeo se encadena con `setTimeout` (nunca se solapan dos lecturas) y no hace nada cuando la ventana está oculta.
- **Coste:** una lectura de un fichero pequeño cada 2 s. Se acepta a cambio de no depender del foco.
- **Nota:** esto matiza D-009; el detalle está en esa decisión.

### 4. Lote real: 6 imágenes, 3 presets

- **Qué:** `src-tauri/examples/lote.rs` ejecuta el mismo camino que el comando `procesar_lote` (`trabajo::lote` con Rayon) sobre 6 imágenes de prueba (JPEG, PNG y WebP) y tres presets: `comprimir80`, `webp` y `redimensionar50`. Dejó el informe en `src-tauri/INFORME_LOTES.txt`.
- **Resultados verificados según el informe:**
  - 36 salidas comprobadas con `magick identify`: ninguna con formato o dimensiones incorrectos.
  - Permisos 0644 conservados en todas.
  - Los 6 originales intactos (SHA-256) después de cada pasada.
  - Una segunda pasada crea 6 archivos nuevos y no toca los anteriores; cada preset acaba con 12 archivos.
  - Las colisiones de nombre (`grande.jpg` y `grande.png`, `muestra.jpg`/`.png`/`.webp` en WebP) se resuelven con renombrado atómico.
  - Total de entrada: 34.819.288 bytes por pasada; `comprimir80` deja 3.697.120 bytes (−89,38 %).
- **Hallazgo:** `degradado.png` **crece** con `comprimir80` (12.836 → 14.114 bytes, −9,96 %). Es el motivo de [D-013](decisiones.md#d-013--archivos-que-crecen-al-comprimir-ya_optimizado).
- **Límites del lote:** tiempos con compilación `dev` y 8 hilos; no es un benchmark aislado. Son 6 imágenes, no un lote de cientos. `comprimir80` tardó 49,5 s la primera vez y 32,2 s la segunda, y `redimensionar50` 37,8 s y 46,9 s; las diferencias no se han explicado.
- **Comprobaciones de código del informe:** `cargo test` con 13 pruebas aprobadas, `cargo clippy --all-targets -- -D warnings` sin avisos y `cargo fmt --check` sin diferencias.

### 5. Esta ronda: estado de cada pieza

| Pieza | Estado | Dónde está |
|---|---|---|
| Fila con error con estilo propio | Fusionado en `main` | `b06ea81` → `53a8bbd` |
| Barra quieta en reposo | Fusionado en `main` | `d5e56bc` → `5c7319e` |
| Sondeo del tema de Omarchy | Fusionado en `main` | `d5e56bc` → `5c7319e` |
| Lote real (6 imágenes, 3 presets) | Fusionado en `main` | `f013755`, `2045d82` |
| Icono B en `src-tauri/icons/` | Fusionado en `main` | `f24efe6` |
| `ya_optimizado` en `api.md` | Fusionado en `main` (contrato); **en curso** en el motor: no hay código en `src-tauri/src/` ni en las ramas Motor y Frontend | `94f0b1a` |
| Comando `miniatura` en `api.md` | Fusionado en `main` (contrato); **en curso** en el motor | `94f0b1a` |
| Carga perezosa de miniaturas | **En curso**: depende de `miniatura`; no hay `IntersectionObserver` en `src/` | — |
| Esta documentación (D-013..D-015, conceptos, esta entrada) | **En curso** hasta fusionarse en `main` | rama `Documentacion` |

### 6. Qué no se ha verificado

- **Motor, `ya_optimizado`:** no implementado todavía; la regla de D-013 es solo contrato. No se ha medido si desactivar el tramado en `degradado.png` reduce el tamaño.
- **Motor, `miniatura`:** no implementado; no hay medida de tiempo ni de memoria. El coste de D-014 es una estimación.
- **Icono:** no se ha revisado a tamaño real en la barra de tareas del escritorio ni en el paquete.
- **Interfaz:** no se ha ejecutado `cargo tauri dev` en esta ronda. La comprobación visual de la fila con error y de la barra quieta sigue pendiente.
- **Omarchy real:** el sondeo del tema no se ha probado con cambios reales de tema en Omarchy.
- **Empaquetado:** `cargo tauri build` sigue sin ejecutarse.
- **Accesibilidad:** el focus trap y el movimiento reducido de la barra y del titular no se han auditado. No hay modales en la app.

---

## 2026-11-11 · Ronda de seguridad: auditoría, tope de píxeles y modelo de amenazas

Entrada nueva. Lo ya fusionado en `main` se marca como tal; lo que no lo está, como **en curso**. Esta ronda es solo documentación: no se han cambiado ni compilado ficheros de código.

### 1. Lo que se fusionó desde la entrada anterior

- **`ya_optimizado` implementado** (commit `ce52b34`, motor). El [D-013](decisiones.md#d-013--archivos-que-crecen-al-comprimir-ya_optimizado) ya no es solo contrato: el motor no escribe la salida cuando pesaría más que el original y lo indica con `ya_optimizado: true`.
- **Miniaturas implementadas** (`ce52b34`, motor; `a0a5ed8`, interfaz). La interfaz carga miniaturas de forma perezosa y muestra vista previa del original y del resultado. Ver [D-014](decisiones.md#d-014--miniaturas-como-data-url-generadas-en-rust).
- **Icono B aplicado** en `tauri.conf.json` (`30bd284`). Ver [D-015](decisiones.md#d-015--icono-b-cuadro-grande--pequeño-con-flecha).
- **Contrato de seguridad** en `api.md` (`d3b5497`): archivos normales y tope de 100 MP. **Solo es contrato:** el código todavía no lo aplica (ver punto 3).
- Otros commits de `main` sin relación con la seguridad: calidad editable y progreso de la barra (`85d5957`, `b8b285f`), licencia MIT y README (`0cf1947`).

### 2. Auditoría de lectura (D-016)

- **Qué:** revisión del código de `main` contra un modelo de amenazas. Se leyeron `trabajo.rs`, `lib.rs`, `tipos.rs`, `ajustes.rs`, la configuración de Tauri y las dependencias en `Cargo.lock`.
- **Hallazgos principales:** sin tope de dimensiones en la compresión (no confirmado con prueba), sin comprobación de archivos normales, rutas arbitrarias por IPC (riesgo aceptado con razones), CSP sin `base-uri` ni `form-action`, sin `cargo audit`.
- **Lo que sí está bien:** la validación de `sufijo` impide escapar de la carpeta de salida; la publicación con `persist_noclobber` no pisa ficheros ni sigue enlaces.
- **Resultado:** D-016 lista cada hallazgo con su estado y el orden de prioridad.

### 3. Tope de 100 megapíxeles (D-017)

- **Qué:** decisión de limitar `ancho × alto` antes de decodificar y de rechazar lo que no sea un fichero normal.
- **Estado:** **en curso**. Está en el contrato (`d3b5497`, fusionado), pero `LIMITE_PIXELES` no existe todavía en `src-tauri/src/`. Hasta que se implemente, una cabecera inflada puede pedir mucha memoria.
- **Lo que falta:** la implementación en `trabajo::info` y en `procesar_archivo`, y una prueba con una cabecera PNG inflada.

### 4. Modelo de amenazas y conceptos

- **Qué:** [seguridad.md](seguridad.md), el modelo en una página (qué es de confianza, qué no, controles y pendientes), y tres conceptos nuevos en [conceptos.md](conceptos.md): bomba de descompresión, TOCTOU con noclobber y escritura atómica, y por qué el webview es frontera de confianza.
- **Por qué:** las decisiones de seguridad solo se entienden si se sabe contra qué se defiende cada control. Sin el modelo, el lector no sabe qué se considera un riesgo.

### 5. Qué no se ha verificado

- **Memoria con cabeceras infladas:** el hallazgo 1 de D-016 es una deducción del código. Falta medirlo.
- **Archivos no normales:** un FIFO podría bloquear la apertura. No se ha reproducido.
- **libwebp:** la tabla `kTableSize` del código vendorizado tiene los valores corregidos, pero no he comparado la versión embebida con el aviso ni con el changelog.
- **`cargo audit`:** no está instalado aquí; no hay revisión de avisos de dependencias.
- **CSP:** no se ha probado que añadir `base-uri` y `form-action` no rompa nada en la app.
- **Ejecución:** no se ha ejecutado `cargo test`, `cargo tauri dev` ni `cargo tauri build` en esta ronda.

### 6. Estado de esta ronda

| Pieza | Estado |
|---|---|
| D-016 (auditoría) y D-017 (tope y normales) | **En curso** hasta fusionarse en `main` |
| `docs/seguridad.md` y conceptos de seguridad | **En curso** hasta fusionarse en `main` |
| Tope de 100 MP y archivos normales en el código | **Pendiente** (motor) |
| Lista de rutas permitidas, CSP completa, `cargo audit`, prueba de memoria | **Pendiente** |

## 2026-11-14 · CLI `conversor-imagen`: documentación y contrato

### 1. Qué se hizo en esta ronda (documentación)

- **Qué:** se escribe la documentación del CLI en `docs/` antes de tener el código, para que el motor, el CLI y el wrapper npm se desarrollen contra el mismo contrato.
- **Ficheros nuevos:** [cli.md](cli.md) (guía de uso y referencia de flags), [agentes.md](agentes.md) (guía para agentes de IA) y `docs/skill/SKILL.md` (skill para que Claude use el CLI).
- **Ficheros actualizados:** [decisiones.md](decisiones.md) (D-018 a D-020), [conceptos.md](conceptos.md) (workspace Cargo, `optionalDependencies` por plataforma, NDJSON), este diario y la sección de comandos del `README.md`.
- **Por qué:** el contrato del CLI (`api.md`, «Contrato del CLI») ya fija flags, salida y códigos. Documentarlo ahora permite contrastar la ayuda real con lo previsto cuando `cli/` compile, en vez de descubrir diferencias al final.

### 2. Decisiones tomadas

- **D-018:** workspace Cargo con el motor en `motor/`, sin Tauri. El `Cargo.toml` raíz ya declara `members = ["motor", "src-tauri"]`.
- **D-019:** binario Rust distribuido con paquetes npm por plataforma, en lugar de reescribir el motor en Node o usar napi.
- **D-020:** el menú interactivo solo se abre con TTY; sin terminal sale con código `2`, así que un script o un agente nunca se bloquea.

### 3. Qué no está hecho

- **`npm/`:** existe (wrapper y cinco paquetes de plataforma, versión `0.0.0`), sin publicar. No se ha probado la instalación real desde npm.
- **`cargo test --workspace`:** no se ha lanzado en esta ronda.
- **Menú interactivo con TTY:** no probado; sin terminal solo se verificó la salida con código `2`.

### 4. Estado de esta ronda

| Pieza | Estado |
|---|---|
| `docs/cli.md`, `docs/agentes.md`, `docs/skill/SKILL.md` | **Escritos.** Pendiente contrastar con `--help` |
| D-018 a D-020 | **Escritos.** D-019 pendiente de los nombres de paquete |
| `conceptos.md` (workspace, npm, NDJSON) | **Escrito** |
| Sección de comandos del `README.md` | **Actualizada** (`cargo test --workspace`; motor en `motor/`) |
| `cli/` | **Compila** (`cargo build -p conversor-imagen-cli`, 0.1.0) |
| `npm/` | **Escrito** (sin publicar) |
| Contraste de flags con la ayuda real (`--help`) y ejemplos | **Hecho** contra `target/debug/conversor-imagen`; ver `cli.md` |

### 5. Segunda ronda: contraste con el binario

- **Qué:** se ejecutaron los comandos de `cli.md`, `agentes.md` y `SKILL.md` contra el binario sobre imágenes de prueba. Las salidas de `info` en texto, `--dry-run` y los códigos de salida se copiaron de la salida real.
- **Hallazgos que cambian el uso:** `--si-existe omitir` cuenta como fallo (`ok: false`, código `1`). **Corregido después** (ver «Omitir no es fallo»): hoy omitir sale con `ok: true`, `omitido: true` y código `0`; `procesar --json` sin rutas válidas emite NDJSON y sale con `2`; `--dry-run` deja `peso_despues == peso_antes` y no crea la carpeta de salida.
- **Qué no se ha verificado:** instalación desde npm, el menú con TTY real, el límite de 100 MP y el color con `NO_COLOR`.


## 2026-11-14 · Omitir no es fallo (D-021)

### 1. Qué se hizo en esta ronda

- **Qué:** se corrigió el contrato de `--si-existe omitir`. Antes, una línea omitida salía con `ok: false` y código `1`; ahora sale con `ok: true`, `omitido: true`, `error: null`, `salida: ""` y `peso_despues == peso_antes`. El cambio está en el motor (`motor/src/trabajo.rs`), así que app y CLI lo comparten.
- **Docs actualizadas:** `docs/cli.md` (reglas, salida, códigos y ejemplos JSON), `docs/agentes.md` (tabla de campos, resumen y reglas del agente), `docs/skill/SKILL.md` (lectura de salida y códigos), `docs/decisiones.md` (D-021) y la entrada de bitacora anterior, que decía que omitir era fallo y ahora apunta aquí. `docs/api.md` no se tocó: ya traía el contrato nuevo.

### 2. Decisiones tomadas

- **D-021:** omitir no es fallo. Un agente que relanza un lote no debe ver error por saltarse lo ya hecho. Se corrige en el motor para app y CLI a la vez.

### 3. Verificación

- **Qué:** se compiló el CLI (`cargo build -p conversor-imagen-cli`) y se ejecutó `target/debug/conversor-imagen` sobre una copia de los fixtures de `src-tauri/tests/fixtures/` (`muestra.png`, `muestra.jpg`) en un directorio temporal.
- **Resultados:**
  - `procesar` con salidas ya existentes y `--si-existe omitir` → código `0`, `Correctos: 0; omitidos: 2; fallidos: 0`, líneas con `"omitido":true`.
  - Mismo lote con un `.jpg` inválido → código `1` y `fallidos: 1`. Los omitidos no suman ahí.
  - `--dry-run --si-existe omitir --json` → `dry_run: true`, `omitidos: 2`, código `0`.
  - `--si-existe renombrar --json` sobre un archivo existente → `omitido: false`, `salida: out/a_min_1.webp`.
  - Sin rutas válidas → código `2`, `fin` con `fallidos` = número de rutas rechazadas.

### 4. Qué no se ha verificado

- **Texto de la línea omitida:** la línea de omitido en texto sale como `Omitido: <ruta> → ` sin destino. Es correcto por diseño (no se escribe nada), pero la flecha queda sin nada detrás. Sin cambiar.
- **App (Tauri):** no se ejecutó la app. Se afirma por lectura del código y del contrato: la línea se muestra como neutro «Omitido» y `lote:fin` lleva `omitidos`. No se ha visto en pantalla.
- **`cargo test --workspace`:** no se ha lanzado en esta ronda.
- **Ejemplos de `renombrar` con `--formato`/`--carpeta` de los docs:** solo se revisaron los que cambian de forma (líneas `ResultadoArchivo`, `fin`, texto de resumen, códigos). El resto de ejemplos no se volvió a ejecutar.
