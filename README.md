# Conversor de imagen

App de escritorio para Linux que comprime, convierte y redimensiona imágenes por lotes (inspirada en Caesium). Backend en Rust (Tauri 2, crate `libcaesium`) e interfaz en JS vanilla sin build.

- Formatos: JPEG, PNG, WebP, GIF, TIFF (sin AVIF por ahora).
- Nunca sobrescribe el original salvo que se pida expresamente.
- Tema claro/oscuro/sistema, con seguimiento del tema de Omarchy.

## Uso

```bash
cargo tauri dev            # arrancar
cd src-tauri && cargo test # pruebas del motor
node --test tests-frontend # pruebas del frontend
```

Requisitos: Rust ≥ 1.90, `tauri-cli` v2, `base-devel`, `cmake`, `nasm`, `webkit2gtk-4.1`.

La documentación (contrato Rust↔JS, decisiones, conceptos) está en `docs/`.

## Licencias

MIT (ver `LICENSE`). Usa `libcaesium` (Apache-2.0) y las fuentes Anton e IBM Plex Mono (OFL, en `src/assets`).
