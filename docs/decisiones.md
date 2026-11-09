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

---

## Decisiones pendientes

Candidatas que aparecerán al construir el motor y la interfaz (anótalas aquí cuando se tomen):

- Cómo se implementa la cancelación de un lote (bandera compartida frente a canal).
- Plugins de Tauri que se usarán (p. ej. diálogo para elegir carpeta) y sus permisos en capabilities.
