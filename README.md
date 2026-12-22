# Conversor de imagen

[English](#english) · Español

Aplicación de escritorio para Linux que **comprime, convierte y redimensiona imágenes por lotes**, y un CLI con el mismo motor para usarlo desde la terminal o desde scripts. Está pensada para el escritorio Omarchy/Hyprland, se inspira en Caesium y usa la crate `libcaesium` para comprimir. Cada archivo muestra su peso antes y después y el ahorro conseguido.

- **Formatos:** JPEG, PNG, WebP, GIF y TIFF (sin AVIF por ahora: la librería de compresión no lo admite).
- **No toca tus originales:** si el nombre de salida ya existe, por defecto renombra; solo sobrescribe si lo pides, y la app pide confirmación antes de hacerlo.
- **Ajustes:** calidad (1–100) o sin pérdida, formato de salida, tamaño objetivo por archivo, redimensionado (porcentaje, ancho, alto o caja), conservar metadatos EXIF, carpeta y sufijo de salida.
- **Por lotes y en paralelo**, con progreso por archivo y opción de cancelar.
- **Tema** claro, oscuro o del sistema, y seguimiento del tema de Omarchy.

![Interfaz de la app con un lote ya procesado: cada fila muestra el peso original y el resultado con un ahorro del 75 %, a la derecha los ajustes (formato, calidad, tamaño objetivo, redimensionado) y abajo la barra de progreso y el botón Comprimir. Una etiqueta arriba indica «datos simulados»](docs/captura.png)

*Captura de la interfaz real ejecutándose en un navegador con el **motor simulado** que incluye el frontend (`?demo`); las imágenes, los pesos y el 75 % de ahorro son inventados y no salen del motor Rust (22/12/2026). La app de escritorio Tauri no se ha capturado: ver «Límites».*

## Instalación

No hay versiones publicadas ni instaladores: se compila desde el código.

Requisitos: Rust 1.90 o posterior (lo exige `libcaesium`), `tauri-cli` v2 y las herramientas de compilación de `mozjpeg-sys` y de Tauri. En Arch/Omarchy: `base-devel`, `cmake`, `nasm` y `webkit2gtk-4.1`. En Ubuntu 24.04, la CI instala `build-essential cmake nasm pkg-config libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev libjavascriptcoregtk-4.1-dev librsvg2-dev libayatana-appindicator3-dev`.

```bash
git clone https://github.com/Dunlag/conversor-de-imagen
cd conversor-de-imagen
cargo install tauri-cli --version "^2" --locked   # una sola vez
cargo tauri dev                                    # arranca la app (desde la raíz)
```

## Uso

**App de escritorio:** arrastra imágenes a la zona de soltar o pulsa *Añadir imágenes*, elige los ajustes y pulsa *Comprimir*.

**CLI** (se compila desde el mismo repositorio):

```bash
cargo build -p conversor-imagen-cli
./target/debug/conversor-imagen --help
```

Subcomandos: `info`, `procesar` e `interactivo`. Ejemplo real, ejecutado el 22/12/2026 con las imágenes de prueba del repositorio (`src-tauri/tests/fixtures`):

```text
$ conversor-imagen info muestra.jpg muestra.png
muestra.jpg: jpeg · 240×160 · 7570 bytes
muestra.png: png · 240×160 · 39350 bytes
Imágenes: 2.

$ conversor-imagen procesar muestra.png muestra.jpg --formato webp --calidad 75
Correcto: muestra.png → ./muestra_min.webp
Correcto: muestra.jpg → ./muestra_min_1.webp
Correctos: 2; omitidos: 0; fallidos: 0; bytes: 46920 → 770.
```

(Las imágenes de prueba son muy pequeñas y sintéticas, por eso el ahorro es tan grande; con fotografías reales será menor.) Todas las opciones de `procesar` (`--formato`, `--calidad`, `--sin-perdida`, `--tamano-objetivo`, `--porcentaje`, `--ancho`, `--alto`, `--caja`, `--metadatos`, `--carpeta`, `--sufijo`, `--si-existe`, `--dry-run`, `--json`, `--recursivo`) están en [docs/cli.md](docs/cli.md). El paquete npm del CLI **aún no está publicado**.

## Cómo está hecho

```
motor/       crate conversor-imagen-motor: compresión y reglas, sin Tauri (lo comparten la app y el CLI)
src-tauri/   app Tauri 2: comandos finos sobre el motor
cli/         CLI conversor-imagen
src/         interfaz: HTML, CSS y JS vanilla (módulos ES), sin paso de compilación
npm/         paquetes npm del CLI por plataforma (sin publicar)
docs/        contrato Rust↔JS, decisiones, conceptos, seguridad y guía de aprendizaje
scripts/     verificar.sh: verificación completa en un comando
```

- **Frontera única con Rust:** la interfaz solo habla con el motor a través de `src/api.js`. Sin Tauri, ese mismo archivo usa un motor simulado, lo que permite probar la interfaz en un navegador (es lo que muestra la captura).
- **Seguridad de los originales:** el formato se detecta por contenido, la salida se escribe en un temporal y se publica sin pisar nada existente, y los ajustes se validan en Rust. Detalle y lo que aún falta (por ejemplo, `cargo audit`) en [docs/seguridad.md](docs/seguridad.md).
- Contrato técnico en [docs/api.md](docs/api.md), decisiones con sus alternativas en [docs/decisiones.md](docs/decisiones.md) y explicaciones breves en [docs/conceptos.md](docs/conceptos.md).

## Pruebas

```bash
scripts/verificar.sh            # todo: formato, clippy, pruebas, frontend, CLI y prueba de humo
scripts/verificar.sh --rapido   # sin clippy ni cargo test
cargo test --workspace          # pruebas del motor, de la app y del CLI
node --test tests-frontend      # pruebas del frontend
```

Resultado de mi ejecución del 22/12/2026 sobre el commit `4b30a7a` (Rust 1.100.1, Node 26): `cargo fmt --check` y `cargo clippy -D warnings` sin avisos, `cargo test --workspace` 30 pruebas correctas, `node --test tests-frontend` 32 correctas, compilación del CLI y prueba de humo correctas. `scripts/verificar.sh --visual` (prueba de la app Tauri en una pantalla virtual con sway) **no se ejecutó**. La CI de GitHub (`verificar.yml`) ejecuta la verificación en Ubuntu 24.04 en cada pull request y en `main`.

## Límites

- Solo Linux se ha probado; hay un flujo de GitHub Actions para Windows (`windows.yml`, manual o con etiquetas `v*`) y paquetes npm previstos para macOS y Windows, pero no los he comprobado.
- Sin AVIF. Sin instaladores ni versión publicada.
- No he ejecutado la app de escritorio (`cargo tauri dev`) ni su prueba visual: la captura es del frontend con el motor simulado.
- La documentación del repositorio (`docs/README-aprendizaje.md`) describe un estado anterior del proyecto (dice que solo existe el commit base): puede estar desactualizada.

## Licencias

MIT (ver [`LICENSE`](LICENSE)). Usa `libcaesium` (Apache-2.0) y las fuentes Anton e IBM Plex Mono (OFL, en `src/assets`).

---

## English

[Español](#conversor-de-imagen) · English

A Linux desktop app that **compresses, converts and resizes images in batches**, plus a CLI on the same engine for terminals and scripts. It is built for the Omarchy/Hyprland desktop, inspired by Caesium, and uses the `libcaesium` crate to compress. Each file shows its size before and after and the saving.

- **Formats:** JPEG, PNG, WebP, GIF and TIFF (no AVIF for now: the compression library does not support it).
- **Your originals are safe:** if the output name already exists it renames by default; it only overwrites when asked, and the app asks for confirmation first.
- **Settings:** quality (1–100) or lossless, output format, target size per file, resizing (percentage, width, height or box), keep EXIF metadata, output folder and suffix.
- **Batch and parallel**, with per-file progress and cancel.
- **Theme:** light, dark or system, and it follows the Omarchy theme.

![App interface with a processed batch: each row shows the original size and the result with a 75% saving, settings on the right (format, quality, target size, resizing) and the progress bar and Compress button at the bottom. A label at the top says "datos simulados" (simulated data)](docs/captura.png)

*Screenshot of the real interface running in a browser with the **simulated engine** bundled in the frontend (`?demo`); the images, sizes and the 75% saving are made up and do not come from the Rust engine (2026-12-22). The Tauri desktop app was not captured: see "Limits". The interface is in Spanish.*

### Install

There are no published releases or installers: build from source.

Requirements: Rust 1.90 or later (required by `libcaesium`), `tauri-cli` v2, and the build tools for `mozjpeg-sys` and Tauri. On Arch/Omarchy: `base-devel`, `cmake`, `nasm` and `webkit2gtk-4.1`. On Ubuntu 24.04 the CI installs `build-essential cmake nasm pkg-config libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev libjavascriptcoregtk-4.1-dev librsvg2-dev libayatana-appindicator3-dev`.

```bash
git clone https://github.com/Dunlag/conversor-de-imagen
cd conversor-de-imagen
cargo install tauri-cli --version "^2" --locked   # once
cargo tauri dev                                    # start the app (from the repo root)
```

### Usage

**Desktop app:** drop images on the drop zone or press *Añadir imágenes* (Add images), choose the settings and press *Comprimir* (Compress).

**CLI** (built from the same repository):

```bash
cargo build -p conversor-imagen-cli
./target/debug/conversor-imagen --help
```

Subcommands: `info`, `procesar` (process) and `interactivo` (interactive). Real example, run on 2026-12-22 with the repository's test images (`src-tauri/tests/fixtures`; messages are in Spanish):

```text
$ conversor-imagen info muestra.jpg muestra.png
muestra.jpg: jpeg · 240×160 · 7570 bytes
muestra.png: png · 240×160 · 39350 bytes
Imágenes: 2.

$ conversor-imagen procesar muestra.png muestra.jpg --formato webp --calidad 75
Correcto: muestra.png → ./muestra_min.webp
Correcto: muestra.jpg → ./muestra_min_1.webp
Correctos: 2; omitidos: 0; fallidos: 0; bytes: 46920 → 770.
```

(The test images are tiny and synthetic, hence the huge saving; real photos will save less.) All `procesar` options are listed in [docs/cli.md](docs/cli.md) (in Spanish). The CLI's npm package is **not published yet**.

### How it is built

`motor/` is the compression engine crate without Tauri, shared by the app and the CLI; `src-tauri/` is the Tauri 2 app (thin commands over the engine); `cli/` is the CLI; `src/` is the interface in vanilla HTML, CSS and ES-module JS with no build step; `docs/` holds the Rust↔JS contract, decisions, concepts and the threat model.

- **Single boundary with Rust:** the interface only talks to the engine through `src/api.js`. Without Tauri, that same file uses a simulated engine, so the UI can be tested in a browser (this is what the screenshot shows).
- **Original-file safety:** the format is detected by content, output goes to a temporary file and is published without overwriting anything, and settings are validated in Rust. Details, and what is still missing (for example `cargo audit`), are in [docs/seguridad.md](docs/seguridad.md).

### Tests

```bash
scripts/verificar.sh            # everything: format, clippy, tests, frontend, CLI and smoke test
scripts/verificar.sh --rapido   # without clippy or cargo test
cargo test --workspace          # engine, app and CLI tests
node --test tests-frontend      # frontend tests
```

Result of my run on 2026-12-22 at commit `4b30a7a` (Rust 1.100.1, Node 26): `cargo fmt --check` and `cargo clippy -D warnings` clean, `cargo test --workspace` 30 passed, `node --test tests-frontend` 32 passed, CLI build and smoke test OK. `scripts/verificar.sh --visual` (Tauri app test on a virtual sway screen) was **not run**. GitHub CI (`verificar.yml`) runs the verification on Ubuntu 24.04 for every pull request and on `main`.

### Limits

- Only Linux has been tested; there is a GitHub Actions workflow for Windows (`windows.yml`, manual or on `v*` tags) and planned npm packages for macOS and Windows, but I have not checked them.
- No AVIF. No installers or published release.
- I did not run the desktop app (`cargo tauri dev`) or its visual test: the screenshot is the frontend with the simulated engine.
- `docs/README-aprendizaje.md` describes an earlier state of the project (it says only the base commit exists) and may be out of date.

### Licences

MIT (see [`LICENSE`](LICENSE)). Uses `libcaesium` (Apache-2.0) and the Anton and IBM Plex Mono fonts (OFL, in `src/assets`).
