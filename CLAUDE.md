# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Resumen

App de escritorio para Linux (Omarchy/Hyprland) que replica Caesium: comprimir, convertir formato y redimensionar imágenes por lotes. Backend en Rust (Tauri 2) usando el crate `libcaesium` (Apache-2.0; JPEG/PNG/WebP/GIF/TIFF, **sin AVIF**); frontend en JS vanilla ESM sin build, con la estética de `~/Projects/sitio-cli/app/renderer` (papel `#f2f1ed`, tinta `#0a0a0a`, acentos planos, Anton + IBM Plex Mono, bordes de 2px, MAYÚSCULAS, tema claro/oscuro/Omarchy). Textos al usuario, comentarios e identificadores de dominio en **español**. Es un proyecto de aprendizaje: al terminar una tarea explica qué, por qué y en qué orden.

## Comandos

Toolchain vía mise (`rust@latest`, ≥ 1.90 por `libcaesium`) y `tauri-cli` v2 (`cargo tauri`). `mozjpeg-sys` necesita `base-devel`, `cmake` y `nasm` (`sudo pacman -S nasm`).

```bash
cargo tauri dev                  # arrancar la app (desde la raíz)
cargo tauri build                # empaquetar
cargo test --workspace           # pruebas del motor y la app
cargo test <nombre>              # una sola prueba
cargo clippy --workspace && cargo fmt --check
scripts/verificar.sh             # todo lo anterior + frontend + build y humo del CLI (--visual: app en pantalla virtual)
```

## Verificación y correcciones (obligatorio)

- **Antes de entregar** cualquier cambio, ejecuta `scripts/verificar.sh` (skill `verificar`) sobre el commit que entregas y adjunta su bloque `RESUMEN`. Sin `RESULTADO: OK` no está terminado. Si falla algo que ya fallaba en `main`, dilo y para; no lo rodees.
- **Cuando el usuario (o una revisión) corrija algo**, apúntalo en `docs/correcciones.md` y arréglalo en el nivel más fuerte posible: a) código que lo haga imposible, b) prueba/clippy/script/CI, c) regla o skill, d) texto en docs. Si vuelve a pasar, suma una repetición y sube el nivel.

## Arquitectura

- `motor/`: motor Rust sin Tauri (`tipos.rs`, `trabajo.rs`), compartido por la app y el CLI. `trabajo.rs` traduce `Ajustes` a `CSParameters` de `libcaesium`, procesa el lote en paralelo (`rayon`) y emite eventos de progreso. `src-tauri/` (comandos Tauri) y `cli/` (CLI `conversor-imagen`, contrato al final de `docs/api.md`) son capas finas sobre él.
- `src/`: interfaz. **Solo habla con Rust a través de `src/api.js`** (`invoke`/`listen`); así se puede migrar a React/Vite reemplazando `src/` sin tocar el motor. La lógica pura (formato de pesos, ahorro) va en módulos sin DOM.
- `docs/api.md`: **contrato** entre ambos lados (comandos, tipos `Ajustes`/`InfoImagen`/`ResultadoArchivo`, eventos). Cámbialo primero si cambia la interfaz; motor y frontend se desarrollan contra él.
- El original nunca se sobrescribe salvo `si_existe: "sobrescribir"` explícito; el motor valida los rangos de `Ajustes` (no confía en el frontend).

## Flujo de trabajo

Ya no se usa Orca. Los cambios los hace el agente Programador de OpenBot, cada tarea en su rama `openbot/<tarea>` con su pull request. Antes de darla por terminada:

1. `scripts/verificar.sh` en verde sobre el commit que se entrega (la CI `Verificar` lo repite en GitHub en cada PR y en cada push a `main`).
2. Revisión del agente Revisor, también de la seguridad del código. Lo que encuentre se corrige y se apunta en `docs/correcciones.md`.
3. Merge a `main`, despliegues, force push, borrados y publicar en npm solo con el sí del usuario.

`docs/api.md` sigue siendo el contrato: si cambia la interfaz entre Rust y JS, se cambia primero.
