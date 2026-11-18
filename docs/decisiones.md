# Registro de decisiones

Cada decisión tiene: fecha, contexto, opciones consideradas, trade-off y la opción elegida. Las decisiones nuevas se añaden al final con el siguiente número. Si una decisión cambia, no se borra: se marca como **sustituida** y se enlaza la nueva.

Documentos relacionados: [README-aprendizaje.md](README-aprendizaje.md), [conceptos.md](conceptos.md), [bitacora.md](bitacora.md), [api.md](api.md).

---

## D-001 · Tauri 2 frente a una GUI nativa en Rust

- **Fecha:** 2026-11-09
- **Contexto:** la app debe ser de escritorio para Linux (Omarchy/Hyprland), con la estética de `sitio-cli` (papel, tinta, tipografías Anton e IBM Plex Mono, temas claro/oscuro/Omarchy). El motor de compresión es Rust.
- **Opciones:**
  1. **Tauri 2:** interfaz web (HTML/CSS/JS) dentro de una ventana del sistema, motor en Rust.
  2. **egui:** GUI nativa en Rust, modo inmediato.
  3. **iced:** GUI nativa en Rust, modo retenido.
  4. **Slint:** GUI nativa con lenguaje de marcado propio.
- **Trade-off:**
  - Tauri permite reutilizar HTML/CSS para la estética y migrar la interfaz a un framework web sin tocar Rust. Coste: hay dos lenguajes (Rust y JS) y una frontera que mantener (ver D-004).
  - Las GUI nativas en Rust dan un solo lenguaje, pero la estética tipo Caesium hay que construirla con sus herramientas y el material de referencia es menor.
- **Elegida:** Tauri 2.
- **Fuente:** CLAUDE.md, sección "Resumen".

---

## D-002 · Motor de compresión: `libcaesium`, sin AVIF en v1

- **Fecha:** 2026-11-09
- **Contexto:** hace falta comprimir, convertir y redimensionar JPEG, PNG, WebP, GIF y TIFF con la misma lógica de calidad que Caesium.
- **Opciones:**
  1. **`libcaesium`:** crate Rust (Apache-2.0) para compresión de imágenes.
  2. **libvips:** librería C de procesado de imagen, con binding a Rust.
  3. **Crates sueltos:** `image` y codificadores separados por formato, combinados a mano.
- **Trade-off:**
  - `libcaesium` evita reimplementar la lógica de calidad, cuantización PNG y tamaño objetivo, pero no soporta **AVIF**. Se acepta esa limitación en v1.
  - libvips es rápida y amplia, pero añade una dependencia C de sistema.
  - Los crates sueltos dan control total, con más código propio que mantener.
- **Elegida:** `libcaesium`. **AVIF queda fuera de la versión 1.**
- **Consecuencias:** el formato de salida admitido en [api.md](api.md) es `original | jpeg | png | webp`. Compilar `mozjpeg-sys` requiere `base-devel`, `cmake` y `nasm`.
- **Fuente:** CLAUDE.md, "Resumen" y "Comandos".

---

## D-003 · Interfaz en JS vanilla ESM, sin build

- **Fecha:** 2026-11-09
- **Contexto:** es un proyecto de aprendizaje. El usuario debe poder entender y replicar cada pieza.
- **Opciones:**
  1. **JS vanilla ESM**, sin bundler ni framework.
  2. **React + Vite** desde el principio.
- **Trade-off:** vanilla tiene cero herramientas extra y el código se lee directamente; React añade un paso de compilación, JSX y estado que aprender antes de tener la app funcionando. Coste de vanilla: más trabajo manual de renderizado y eventos.
- **Elegida:** JS vanilla ESM. Migrar a React queda posible porque la interfaz solo habla con el motor a través de `src/api.js` (ver D-004).
- **Fuente:** CLAUDE.md, "Resumen" y "Arquitectura".

---

## D-004 · Frontera única con `src/api.js` y contrato en `docs/api.md`

- **Fecha:** 2026-11-09
- **Contexto:** motor e interfaz se desarrollan en paralelo, por agentes distintos, y la interfaz debe poder cambiar de framework.
- **Opciones:**
  1. **Acoplamiento libre:** cada parte llama a Tauri donde le convenga.
  2. **Contrato explícito:** `docs/api.md` define comandos, tipos y eventos; la interfaz solo usa `src/api.js` (`invoke`/`listen`).
- **Trade-off:** el contrato obliga a actualizar primero `api.md` cuando cambia algo, lo que añade un paso. A cambio, motor e interfaz no se bloquean mutuamente y la migración a otro framework no toca Rust.
- **Elegida:** contrato explícito. `api.md` lo mantiene el coordinador y se cambia antes que el código.
- **Fuente:** CLAUDE.md, "Arquitectura"; [api.md](api.md).

---

## D-005 · Validación de `Ajustes` en el motor, no en la interfaz

- **Fecha:** 2026-11-09
- **Contexto:** los ajustes llegan desde la interfaz, pero cualquier proceso podría invocar los comandos.
- **Opciones:**
  1. **Validar solo en la interfaz.**
  2. **Validar en Rust** (el motor no confía en el frontend).
- **Trade-off:** validar en Rust duplica algo de comprobación con la interfaz, pero es la única garantía real. Coste: más código en el motor.
- **Elegida:** validar en Rust. Los rangos (p. ej. calidad 1..100, porcentaje 1..100) están en [api.md](api.md).
- **Fuente:** CLAUDE.md, "Arquitectura"; [api.md](api.md), "Reglas".

---

## D-006 · Original nunca se sobrescribe por defecto

- **Fecha:** 2026-11-09
- **Contexto:** comprimir "en su sitio" puede destruir el original si algo sale mal.
- **Opciones:**
  1. **Sobrescribir por defecto.**
  2. **Renombrar por defecto**, con sobrescritura solo si se pide explícitamente.
- **Trade-off:** renombrar llena la carpeta de archivos nuevos; sobrescribir ahorra espacio y arriesga datos. Se prefiere no perder datos.
- **Elegida:** por defecto `si_existe: "renombrar"`; `"sobrescribir"` solo si el usuario lo elige explícitamente.
- **Fuente:** CLAUDE.md, "Arquitectura"; [api.md](api.md), `Ajustes.si_existe`.

---

## D-007 · Orquestación con tres agentes en worktrees

- **Fecha:** 2026-11-09
- **Contexto:** el trabajo se puede repartir en motor, interfaz y documentación.
- **Opciones:**
  1. **Un solo agente** para todo el proyecto.
  2. **Tres agentes en worktrees separados**, cada uno con su rama y su carpeta de ficheros permitidos.
- **Trade-off:** un solo agente es más simple pero secuencial y con mayor riesgo de mezclar cambios. Tres worktrees permiten paralelismo y aislamiento; coste: el coordinador debe revisar y fusionar.
- **Elegida:** tres agentes en worktrees:
  - `motor` (Codex, solo `src-tauri/`), rama **Motor**;
  - `frontend` (Claude, solo `src/`), rama **Frontend**;
  - `docs` (Haiku, solo `docs/` salvo `api.md`), rama **Documentacion**.
  
  El coordinador revisa y fusiona en `main`.
- **Fuente:** CLAUDE.md, "Flujo con Orca".

---

## D-008 · Contrato de API antes del código

- **Fecha:** 2026-11-09 (commit base `02000da`)
- **Contexto:** para que motor e interfaz avancen sin esperar, ambos necesitan acordar primero la forma de los datos.
- **Opciones:**
  1. **Código primero**, y el contrato se deduce después.
  2. **Contrato primero** en `docs/api.md`, y código contra él.
- **Trade-off:** escribir el contrato antes cuesta tiempo al inicio; evita reescrituras y malentendidos después.
- **Elegida:** contrato primero. Commit base `02000da` con `docs/api.md` y `CLAUDE.md`.
- **Fuente:** [api.md](api.md); historial de git.

---

## D-009 · Tema de Omarchy: se reconsulta al recuperar el foco, sin watcher

- **Fecha:** 2026-11-09 (commit `312e21c` en las ramas Motor y Frontend, no en `main`)
- **Contexto:** el tema claro/oscuro de Omarchy vive en un fichero de sistema (`colors.toml` bajo `${XDG_STATE_HOME:-~/.local/state}/omarchy/current/theme/`) que puede cambiar mientras la app está abierta.
- **Opciones:**
  1. **Watcher de ficheros** (el motor vigila el fichero y emite un evento al cambiar).
  2. **Reconsultar al recuperar el foco** (la interfaz vuelve a llamar a `leer_tema_omarchy`).
- **Trade-off:** el watcher reacciona al instante, pero añade un hilo o dependencia de vigilancia que mantener. La reconsulta es un comando sin estado; el coste es que el tema puede tardar en actualizarse hasta que la ventana recupera el foco.
- **Elegida:** reconsulta al recuperar el foco. El comando `leer_tema_omarchy` no lanza errores: devuelve `null` fuera de Omarchy.
- **Fuente:** [api.md](api.md), fila `leer_tema_omarchy`.
- **Nota (2026-11-11):** la decisión de no usar watcher sigue vigente, pero el foco no basta: en WebKitGTK el evento `focus` no es fiable. La interfaz también sondea cada ~2 s mientras la ventana está visible y el ajuste es «sistema». Ver [bitácora, 2026-11-11](bitacora.md).

---

## Decisiones pendientes

Candidatas que aparecerán al construir el motor y la interfaz (anótalas aquí cuando se tomen):

- Cómo se implementa la cancelación de un lote (bandera compartida frente a canal).
- Plugins de Tauri que se usarán (p. ej. diálogo para elegir carpeta) y sus permisos en capabilities.

---

## D-010 · Salida con los permisos y la extensión del original

- **Fecha:** 2026-11-10 (commit `0a9d55c` en Motor)
- **Contexto:** la prueba real mostró que la salida tenía permisos 0600 (heredados del fichero temporal) y que `.jpg` cambiaba a `.jpeg` aunque el formato no cambiara.
- **Opciones:**
  1. **Dejar los valores por defecto:** permisos del temporal y extensión del formato de salida.
  2. **Conservar lo del original:** copiar sus permisos y, si el formato no cambia, su extensión.
- **Trade-off:** la opción 2 necesita un paso extra antes de publicar el fichero. A cambio, la salida se comporta como el original para el usuario: mismo acceso y mismo nombre.
- **Elegida:** opción 2. La publicación sigue siendo atómica y sin sobrescritura.
- **Fuente:** `src-tauri/INFORME_CALIDAD.txt`, "Correcciones realizadas" 1 y 2.

---

## D-011 · Mantener el mapeo de calidad tras comparar con mozjpeg

- **Fecha:** 2026-11-10 (commit `0a9d55c` en Motor)
- **Contexto:** ImageMagick estimaba una calidad distinta de la pedida (50 para una entrada de 80), lo que sugería un mapeo incorrecto.
- **Opciones:**
  1. **Cambiar el mapeo** para que `%Q` coincida con la calidad pedida.
  2. **Mantener el mapeo** y comparar con un codificador de referencia.
- **Trade-off:** la opción 1 haría los archivos mucho mayores y cambiaría el significado de «calidad 80». La opción 2 exige compilar una referencia; el costo es ese paso de verificación.
- **Elegida:** opción 2. Se compiló `cjpeg` desde la fuente vendorizada de mozjpeg-sys y se comparó con el motor: q80 da 898.710 bytes frente a 898.496 de cjpeg (2×2, sin metadatos), con PSNR 37,96 dB en ambos.
- **Fuente:** `src-tauri/INFORME_CALIDAD.txt`; `src-tauri/examples/comparar_calidad.rs`.

---

## D-012 · Estilo de sitio-cli en dos fases

- **Fecha:** 2026-11-10 (commits `8696418` y `22e6ed8`)
- **Contexto:** la interfaz debe parecerse al estilo de sitio-cli. Ese estilo incluye efectos de WebGL que no todos los navegadores o equipos soportan.
- **Opciones:**
  1. **Todo de una vez:** barra, titular, panel ASCII, monograma y panel de salud.
  2. **Dos fases:** primero la barra de metal líquido, el titular SDF y las filas de color (con fallback CSS); después el panel ASCII, el monograma y el panel de salud.
- **Trade-off:** dos fases permiten validar primero la parte visual más arriesgada (WebGL2) y tener algo usable antes. Coste: la interfaz queda a medio estilo hasta la fase 2.
- **Elegida:** opción 2. Si no hay WebGL2, la barra y el titular caen a CSS; nada se rompe.
- **Fuente:** `src/fluido.js` (cabecera), `src/estilos.css`; bitácora, sección 3.

---

## D-013 · Archivos que crecen al comprimir: `ya_optimizado`

- **Fecha:** 2026-11-11
- **Estado:** decidida y documentada en [api.md](api.md) (commit `94f0b1a`). Implementada en `main` (commit `ce52b34`, motor; `a0a5ed8`, interfaz).
- **Contexto:** en el lote real de [INFORME_LOTES.txt](../src-tauri/INFORME_LOTES.txt), `degradado.png` (1600×900) pasó de 12.836 a 14.114 bytes con el preset `comprimir80`: un **−9,96 %** de «ahorro». Se repitió igual en la segunda pasada. No hubo error ni sobrescritura, pero el usuario recibía un archivo más grande que el original.
- **Causa probable (hipótesis, no medida):** en PNG, `libcaesium` reduce la imagen a una paleta de hasta 256 colores con `imagequant` (`src/png.rs`, función `lossy`). El **tramado** (dithering) de `imagequant` 4.4.1 está activo por defecto (nivel 1,0 en `src/quant.rs`), y `libcaesium` no lo cambia. En un degradado liso, el tramado reparte el error de cuantización en un patrón de puntos. Ese patrón tiene más entropía que las bandas lisas del original, y el deflate de PNG lo comprime peor. Sería una cuestión de la **cuantización combinada con el tramado** y no de la calidad pedida.
  - **Verificación pendiente:** repetir el caso con el tramado a 0 (o con una paleta menor) y medir bytes y PSNR. Hasta entonces, esto es una explicación plausible, no un hecho comprobado.
- **Opciones:**
  1. **Dejar que pese más** y mostrar el resultado tal cual.
  2. **Cambiar el tramado o la paleta** para este caso. Afina la calidad, pero cambia el resultado de todas las imágenes de PNG y exige medir cada caso.
  3. **Un control de tamaño:** si el resultado pesa más que el original, no escribir nada y dar el original como resultado con `ya_optimizado: true`.
- **Trade-off:** la opción 3 no elimina la causa, pero evita escribir archivos más grandes y no obliga a cambiar la compresión para todas las imágenes. Su coste es que el usuario no obtiene un fichero nuevo en ese caso.
- **Elegida:** opción 3, con una **regla** precisa:
  - Solo se aplica si el **formato no cambia** y **no hay redimensión**. Si el usuario convierte a WebP o reduce las dimensiones, la salida se entrega siempre, aunque pese más, porque lo ha pedido.
  - Si se cumple la condición, no se escribe nada: `ok: true`, `salida` apunta al original y `peso_despues = peso_antes`.
- **Consecuencias:** `ResultadoArchivo` gana el campo `ya_optimizado` (ver [api.md](api.md)). La interfaz debe mostrar que no hubo salida nueva, en lugar de un «−0 %».
- **Fuente:** `src-tauri/INFORME_LOTES.txt`, tabla de `comprimir80`; `docs/api.md`, `ResultadoArchivo`; `libcaesium` 0.21.2, `src/png.rs`; `imagequant` 4.4.1, `src/quant.rs` (valor por defecto del tramado).

---

## D-014 · Miniaturas como data URL generadas en Rust

- **Fecha:** 2026-11-11
- **Estado:** decidida y documentada en [api.md](api.md) (comando `miniatura`, commit `94f0b1a`). Implementada en `main` (commit `ce52b34`, motor; `a0a5ed8`, interfaz perezosa).
- **Contexto:** la lista y la vista grande deben mostrar la imagen, no solo su nombre. Una foto de 3000×4000 pesa varios MB y, si la interfaz la carga tal cual, el navegador tiene que decodificarla entera para dibujar un cuadro de 96 píxeles.
- **Opciones:**
  1. **Protocolo de ficheros de Tauri** (`asset:`): la interfaz pide la ruta del archivo original y el navegador la carga. Requiere activar el *asset protocol* con un ámbito de rutas en `tauri.conf.json` y abrir `img-src` en la CSP hacia `asset:`/`http://asset.localhost`.
  2. **Data URL generada en Rust:** el comando `miniatura` lee la imagen, la reduce con el crate `image` (ya es dependencia) y devuelve `data:image/jpeg;base64,...` como texto.
- **Por qué no la opción 1:** el ámbito de rutas amplía lo que la interfaz puede leer del disco, justo lo que D-005 y el contrato quieren acotar. La CSP actual ya permite `img-src 'self' data:` (`tauri.conf.json`), así que la opción 2 no cambia la configuración de seguridad.
- **Trade-off y coste:**
  - **Tamaño:** base64 ocupa un 33 % más que el binario. Por eso el lado se limita a 32..1600 px: una miniatura de 96 px pesa unos pocos KB.
  - **Tiempo:** cada miniatura decodifica la imagen completa; el crate `image` no hace escalado al decodificar. Para lotes grandes, el coste es lineal con el número de archivos. **No medido** todavía.
  - **Memoria:** el texto base64 viaja por IPC y vive en el DOM. Con 96 px el impacto es pequeño; con la vista grande (1200 px) es mayor.
  - **Formato:** JPEG por defecto y PNG si hay transparencia, para no perder el canal alfa.
- **Límites:** `lado` entre 32 y 1600; la validación ocurre en Rust (D-005). Si el archivo no es una imagen válida, el comando rechaza con un error en español. Es una lectura pura: puede llamarse en paralelo.
- **Consecuencias:** la carga de miniaturas en la interfaz se hace de forma perezosa (ver [conceptos.md](conceptos.md#carga-perezosa-con-intersectionobserver)).
- **Fuente:** `docs/api.md`, fila `miniatura`; `src-tauri/tauri.conf.json`, CSP; `src-tauri/Cargo.toml`, crate `image` 0.25.

---

## D-015 · Icono B: cuadro grande → pequeño con flecha

- **Fecha:** 2026-11-11
- **Estado:** aplicada en `main` (commit `f24efe6`): `src-tauri/icons/` tiene PNG de 32, 128, 256 (`@2x`) y 512 px (`icon.png`), además de `icon.ico`. Sustituye al icono de prueba de 104 bytes.
- **Contexto:** la app necesita un icono propio. Se propusieron cuatro diseños en [docs/iconos/](iconos/) con la misma base: fondo `#f2f1ed`, trazo `#0a0a0a` y colores planos. La vista de conjunto está en [hoja.png](iconos/hoja.png), de izquierda a derecha.
- **Alternativas:**
  - **A · Cuadrados concéntricos** ([a-cuadrados.svg](iconos/a-cuadrados.svg)): tres cuadros anidados, azul, amarillo y rojo. Es limpio, pero no dice nada sobre comprimir.
  - **B · Cuadro grande → pequeño con flecha** ([b-reducir.svg](iconos/b-reducir.svg)): un cuadro rojo grande con una flecha que apunta a uno verde pequeño.
  - **C · Mosaico de píxeles** ([c-pixeles.svg](iconos/c-pixeles.svg)): una cuadrícula de bloques de colores. Evoca la imagen, pero se vuelve ruido a 32 px.
  - **D · Gota bajo una barra** ([d-gota.svg](iconos/d-gota.svg)): una gota negra bajo una barra con un punto rojo. Evoca el «goteo» de la compresión de forma poco directa.
- **Elegida:** B. Es la única propuesta que muestra la acción de la app, **reducir**, y se lee bien en 32 px porque tiene dos formas grandes y una flecha.
- **Trade-off:** B es más literal que A y menos abstracta. Su riesgo es que dé la idea de «cambiar el tamaño» y no de «comprimir el peso»; por eso la explicación del icono debe decirlo.
- **Nota:** el texto anterior no recoge una razón explícita del coordinador para elegir B. La razón de arriba es una lectura de los diseños y debe confirmarse.
- **Fuente:** `docs/iconos/*.svg`, `docs/iconos/hoja.png`; commit `f24efe6`.

---

## D-016 · Auditoría de seguridad del 2026-11-11

- **Fecha:** 2026-11-11
- **Estado:** auditoría de lectura del código de `main` (merge `d3b5497`). No se han ejecutado ataques ni pruebas de carga. Modelo de amenazas en [seguridad.md](seguridad.md).
- **Contexto:** la app lee ficheros que elige el usuario y los procesa con código nativo (libcaesium, `image`, libwebp). Una imagen manipulada puede pedir mucha memoria, y la interfaz (un webview) puede llamar a cualquier comando de Rust.

### Hallazgos y estado

| # | Hallazgo | Estado | Confirmado con prueba |
|---|---|---|---|
| 1 | **Sin tope de dimensiones en la ruta de compresión.** `info` lee el ancho y el alto de la cabecera sin límite. `procesar_archivo` lee el fichero entero con `fs::read` y libcaesium (lodepng, mozjpeg) lo decodifica sin límite. Una cabecera PNG de 30 000 × 30 000 píxeles pide unos 3,6 GB en RGBA. | **Pendiente.** El contrato lo fija en 100 MP ([D-017](#d-017--tope-de-100-megapíxeles-y-solo-archivos-normales)), pero el código no lo aplica todavía. | **No.** Riesgo deducido de la lectura, sin confirmar con una prueba de memoria. |
| 2 | **Archivos no normales.** `info` y `procesar_archivo` aceptan cualquier ruta. Abrir una tubería con nombre (FIFO) sin escritor puede bloquear la apertura, y un directorio o un dispositivo no es una imagen válida. | **Pendiente.** El contrato dice «solo archivos normales»; el código no lo comprueba. | **No.** Deducido del código; no reproducido. |
| 3 | **Rutas arbitrarias por IPC.** Cualquier cadena que llegue a `leer_info`, `procesar_lote` o `miniatura` se usa como ruta. Lo mismo con `salida.carpeta`: se crea y se escribe en cualquier carpeta. | **Riesgo de diseño aceptado**, con controles compensatorios (abajo). Pendiente: una lista de rutas permitidas. | — |
| 4 | **CSP incompleta.** `base-uri` y `form-action` no están definidas; `default-src` no las cubre. | **Pendiente.** Añadir `base-uri 'none'; form-action 'none'` en `tauri.conf.json` y en el `<meta>` de `src/index.html`, que deben coincidir. | — |
| 5 | **Dependencias sin `cargo audit`.** `cargo-audit` no está instalado en esta máquina; no hay revisión automática de avisos de `Cargo.lock`. | **Pendiente.** | — |
| 6 | **libwebp-sys 0.9.5.** La tabla `kTableSize` de `vendor/src/dec/vp8l_dec.c` tiene los valores corregidos (`FIXED_TABLE_SIZE + n`), que es la zona del aviso de desbordamiento en el decodificador de WebP sin pérdida. El brief indica que está parcheada. | **Revisado en el código.** No he comparado la versión embebida con el changelog de libwebp. | No. |
| 7 | **Entrada manipulada en `tamano_objetivo` y `sufijo`.** `sufijo` no admite barras (`validar`, `tipos.rs`). Esto impide escapar de la carpeta de salida. | **Corregido** antes de la auditoría; se cita como control. | Pruebas del motor. |

### Controles que sí existen

- `Ajustes` se valida en Rust (D-005), tanto al recibirlo como al leer `ajustes.json`.
- Nunca se sobrescribe el original; la publicación usa `persist_noclobber` (D-006 y [conceptos](conceptos.md#toctou-noclobber-y-escritura-atómica)).
- El formato se detecta por contenido, no por extensión.
- La miniatura usa `ImageReader::decode` del crate `image` 0.25.10, que aplica un límite de asignación de 512 MiB por defecto (`io/limits.rs` de la dependencia). Es un control real para la miniatura, pero no se ha probado con una imagen grande.
- La CSP impide scripts y contenido remotos: `script-src 'self'`, `img-src 'self' data:`, y el paquete de la app se sirve desde `../src`, sin URL remota.
- Las capacidades son mínimas: `core:default` y `dialog:allow-open`.

### Por qué se acepta el hallazgo 3

- La app es local: el webview solo carga su propio paquete y no hay contenido remoto (ver [conceptos](conceptos.md#por-qué-un-webview-es-frontera-de-confianza)).
- En el flujo normal, las rutas salen de un diálogo del sistema que elige el usuario.
- Un atacante que ejecute JS en el webview ya tiene el control de la sesión; restringir rutas reduce el daño, pero no evita que use el propio flujo de la app.
- Lo que sí queda: una lista de rutas que el motor haya recibido del diálogo, y rechazar el resto. Es el paso siguiente para cerrarlo.

### Qué se arregla y qué queda

- **Hecho:** validación de `sufijo`, noclobber, permisos del original (D-010), límite de la miniatura de `image`, CSP base.
- **Pendiente, en orden de prioridad:**
  1. Tope de 100 MP y solo archivos normales (D-017), en el motor y antes de decodificar.
  2. `cargo audit` sobre `Cargo.lock`, y comprobar la versión de libwebp embebida.
  3. CSP con `base-uri` y `form-action`.
  4. Lista de rutas permitidas por el diálogo.
  5. Prueba de memoria con una cabecera PNG inflada, para confirmar o descartar el hallazgo 1.
- **Fuente:** lectura de `src-tauri/src/trabajo.rs`, `lib.rs`, `tipos.rs`, `ajustes.rs`; `src-tauri/tauri.conf.json`; `src-tauri/capabilities/default.json`; `docs/api.md` (d3b5497); `Cargo.lock`.

---

## D-017 · Tope de 100 megapíxeles y solo archivos normales

- **Fecha:** 2026-11-11
- **Estado:** decidida y documentada en [api.md](api.md) (commit `d3b5497`). **Pendiente en el motor:** `LIMITE_PIXELES` no aparece en `src-tauri/src/`.
- **Contexto:** la [auditoría D-016](#d-016--auditoría-de-seguridad-del-2026-11-11) encontró que la compresión decodifica la imagen entera sin límite, y que se pueden abrir rutas que no son ficheros.
- **Opciones:**
  1. **Sin límite** (estado actual). Es lo más simple, pero una cabecera inflada agota la memoria.
  2. **Límite por bytes del fichero.** Es fácil de medir, pero no protege: un PNG de pocos KB con zonas lisas puede declarar muchos píxeles.
  3. **Límite por píxeles declarados (`ancho × alto`), comprobado antes de decodificar.** Las dimensiones salen de la cabecera, sin decodificar nada.
  4. **Límite por memoria** calculado a partir del formato. Más preciso, pero más código y más casos.
- **Elegida:** opción 3, con un tope de **100 megapíxeles**. Un mapa RGBA de 100 MP ocupa unos 400 MB, y la decodificación y las copias pueden multiplicarlo. El número es una elección de diseño, no una medida; cubre cámaras de 50-60 MP con margen.
- **Solo archivos normales:** antes de abrir, comprobar que la ruta es un fichero normal (`is_file`, que sigue los enlaces simbólicos a ficheros). Se rechazan directorios, tuberías y dispositivos.
- **Comportamiento** (según `api.md`): `leer_info` omite la imagen; `procesar_lote` y `miniatura` devuelven un error en español.
- **Trade-off:** la comprobación de la cabecera no detecta todos los formatos que fingen dimensiones; a cambio, es barata y ocurre antes de reservar memoria. Coste: un número mal elegido rechaza imágenes válidas, por eso el tope debe revisarse con una medida real.
- **Pendiente:** implementar en `trabajo::info` y en la entrada de `procesar_archivo`, con una prueba que use una cabecera PNG inflada.
- **Fuente:** `docs/api.md` (líneas de Reglas, d3b5497); [D-016](#d-016--auditoría-de-seguridad-del-2026-11-11).

---

## D-018 · Workspace Cargo con el motor en `motor/`, sin Tauri

- **Fecha:** 2026-11-14
- **Estado:** decidida. El `Cargo.toml` raíz, `motor/` y `cli/` existen en esta rama; `cli/` compila.
- **Contexto:** la app de escritorio y el CLI necesitan la misma lógica de compresión, conversión y redimensión (`Ajustes`, `trabajo`, `miniatura`). Hasta ahora el motor vivía dentro de `src-tauri/`, así que cualquier consumidor arrastraba Tauri, GTK y webkit2gtk.
- **Opciones:**
  1. **Motor dentro de `src-tauri/`** y el CLI depende de ese crate. Sin cambios de estructura, pero el CLI compila con todo el stack de Tauri.
  2. **Workspace Cargo con un crate `motor/` sin Tauri**, que usan `src-tauri/` (app) y `cli/` (CLI).
  3. **Repositorios separados** para motor, app y CLI. Aísla todo, pero duplica la publicación y el contrato.
- **Elegida:** opción 2. El `Cargo.toml` raíz declara `members = ["motor", "src-tauri"]`, y `cli/` se añade cuando compile.
- **Trade-off:** hay un fichero más de configuración y una separación que mantener (qué va en el motor y qué en la capa de Tauri). A cambio, el CLI no necesita webkit2gtk, `cargo test --workspace` prueba el motor y la app juntos, y el contrato de `docs/api.md` se cumple desde un único código.
- **Consecuencia práctica:** la documentación de pruebas usa `cargo test --workspace` desde la raíz. El motor ya no está en `src-tauri/`.
- **Fuente:** `CLAUDE.md` («Arquitectura»), `Cargo.toml` raíz, `motor/Cargo.toml` (comentario: «Motor compartido por la app de escritorio (src-tauri) y el CLI (cli). Sin Tauri»).

---

## D-019 · Binario Rust con paquete npm por plataforma, no Node ni napi

- **Fecha:** 2026-11-14
- **Estado:** decidida. El wrapper existe en `npm/` con nombre `@conversor-imagen/cli` y versión `0.0.0`; sin publicar aún.
- **Contexto:** el CLI debe poder usarse con `npx` y `npm i -g`, pero el motor es Rust (`libcaesium`, `rayon`) y no queremos mantener dos implementaciones de la misma lógica.
- **Opciones:**
  1. **CLI en Node**, reescribiendo el motor en JS. Duplica la lógica y cambia el comportamiento de compresión respecto a la app.
  2. **Binding nativo con napi-rs**: un módulo `.node` que carga Node. El CLI sería una API de JS, con el coste de ABI de Node y de compilación por versión.
  3. **Binario Rust precompilado por plataforma**, distribuido como paquetes npm que se declaran en `optionalDependencies` del paquete principal; un wrapper JS lanza el binario que corresponde.
  4. **Solo `cargo install`**. Sin dependencia de Node, pero obliga a tener Rust y las herramientas de `mozjpeg-sys` en cada máquina.
- **Elegida:** opción 3 para `npx`/`npm i -g`, y `cargo install` como vía alternativa.
- **Trade-off:** hay que publicar y mantener un paquete por plataforma y sincronizar versiones. A cambio, hay una sola implementación del motor, y el contrato del CLI es la línea de comandos y NDJSON (`docs/api.md`), no una API de JS. Node solo hace falta para el wrapper, no para el motor. Ver [conceptos.md](conceptos.md#optionaldependencies-por-plataforma).
- **Fuente:** `docs/api.md` («Contrato del CLI»), `motor/Cargo.toml`.

---

## D-020 · Menú interactivo solo con TTY

- **Fecha:** 2026-11-14
- **Estado:** decidida (contrato en [api.md](api.md)). Implementada en `cli/` y verificada: sin TTY, `interactivo` y la invocación sin argumentos salen con código `2`.
- **Contexto:** `conversor-imagen interactivo` hace preguntas, y el mismo binario se usa desde scripts y por agentes de IA. Un proceso que pregunta sin terminal se queda bloqueado esperando una respuesta que nadie va a dar.
- **Opciones:**
  1. **Preguntar siempre que falten datos**, también sin terminal. Cómodo a mano, pero bloquea scripts y agentes.
  2. **Abrir el menú solo si stdin y stdout son TTY**. Sin TTY, salir con código `2` y un mensaje a stderr.
  3. **Un flag `--no-interactivo`** que el llamador debe pasar. Hace falta recordarlo en cada invocación y un olvido bloquea.
- **Elegida:** opción 2. El menú también se abre al ejecutar sin argumentos en un terminal, y al terminar imprime el comando equivalente completo.
- **Trade-off:** sin terminal no hay preguntas nunca, así que un error de uso sale directamente con código `2`. A cambio, ningún script ni agente se queda bloqueado, y no hace falta un flag de seguridad. Coste: el menú y los flags son dos vías que hay que mantener en paralelo.
- **Fuente:** `docs/api.md` («Menú interactivo»), `docs/agentes.md`.


---

## D-021 · Omitir no es fallo

- **Fecha:** 2026-11-14
- **Estado:** decidida (contrato en [api.md](api.md), «Contrato del CLI» y tipo `ResultadoArchivo`). Implementada en `motor/src/trabajo.rs` (`resolver_error`), así la app y el CLI usan el mismo comportamiento. Verificada con el binario: lote con salidas ya existentes → código `0`, `omitidos: N`, `fallidos: 0`.
- **Contexto:** `--si-existe omitir` no escribe nada cuando el destino ya existe. Hasta ahora esa línea salía con `ok: false` y `error: "Omitido: ..."`, y el código de salida era `1`. Un agente que relanza un lote sobre su propia carpeta de salida veía fallos por archivos que ya estaban hechos, y tenía que filtrar el texto del error para distinguirlos de fallos reales.
- **Opciones:**
  1. **Mantener omitir como fallo**, con texto de error fijo. Sencillo de implementar, pero el código `1` y `fallidos` mienten: nada salió mal, y el agente tiene que parsear un mensaje para saberlo.
  2. **Estado propio `omitido`:** `ok: true`, `omitido: true`, `error: null`, `salida: ""`, `peso_despues == peso_antes`. El resumen cuenta `omitidos` aparte y el código es `0`.
  3. **No emitir las líneas omitidas.** Limpio, pero el lote pierde trazabilidad: el agente no sabe qué archivos se saltó.
- **Elegida:** opción 2. Un fallo es solo lo que lo es (`ok: false`); lo omitido se declara con su propio campo.
- **Trade-off:** `ok: true` con `salida` vacía es un caso nuevo. Quien lea solo `ok` debe mirar también `omitido`, por eso el campo va en todas las líneas (`omitido: false` en las normales). `ok` del resumen no incluye los omitidos, así que `ok + omitidos + fallidos` es el total.
- **Fuente:** `docs/api.md` («Contrato del CLI», `ResultadoArchivo`, `lote:fin`), `docs/cli.md` («Reglas» y «Códigos de salida»), `docs/agentes.md`, `docs/skill/SKILL.md`.
