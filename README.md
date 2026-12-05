# Conversor de imagen

**English** · [Español](#español)

Linux desktop app that compresses, converts and resizes images in batches (inspired by Caesium). Rust backend (Tauri 2, `libcaesium` crate) and a build-free vanilla JS interface.

- Formats: JPEG, PNG, WebP, GIF, TIFF.
- Never overwrites the original unless explicitly asked to.
- Light/dark/system theme, following the Omarchy desktop theme.

License: MIT.

## Español

App de escritorio para Linux que comprime, convierte y redimensiona imágenes por lotes (inspirada en Caesium). Backend en Rust (Tauri 2, crate `libcaesium`) e interfaz en JS vanilla sin build.

- Formatos: JPEG, PNG, WebP, GIF, TIFF (sin AVIF por ahora).
- Nunca sobrescribe el original salvo que se pida expresamente.
- Tema claro/oscuro/sistema, con seguimiento del tema de Omarchy.

## Uso

```bash
cargo tauri dev              # arrancar la app (desde la raíz)
cargo test --workspace       # pruebas del motor (motor/) y de la app (src-tauri/)
cargo test <nombre>          # una sola prueba
node --test tests-frontend   # pruebas del frontend
```

El motor de compresión está en `motor/` (crate `conversor-imagen-motor`, sin Tauri), compartido por la app y, cuando compile, por el CLI. Uso del CLI y referencia de flags en [docs/cli.md](docs/cli.md); guía para agentes en [docs/agentes.md](docs/agentes.md).

Requisitos: Rust ≥ 1.90, `tauri-cli` v2, `base-devel`, `cmake`, `nasm`, `webkit2gtk-4.1`.

La documentación (contrato Rust↔JS, decisiones, conceptos) está en `docs/`.

## Licencias

MIT (ver `LICENSE`). Usa `libcaesium` (Apache-2.0) y las fuentes Anton e IBM Plex Mono (OFL, en `src/assets`).
