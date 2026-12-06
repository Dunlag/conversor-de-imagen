# Propuesta: CI de verificación en Linux

> **Estado: propuesta, sin implementar.** Hoy solo existe `.github/workflows/windows.yml` (build NSIS manual o con tags `v*`). Para activarla, copia el bloque YAML a `.github/workflows/verificar.yml` en un cambio aparte.

## Idea

Ejecutar en GitHub Actions **el mismo script** que en local (`scripts/verificar.sh`). Así la CI y el agente no pueden divergir: si cambia una comprobación, cambia en un solo sitio (nivel b de `docs/correcciones.md`).

## Workflow propuesto

```yaml
name: Verificar

on:
  pull_request:
  push:
    branches: [main]
  workflow_dispatch:

concurrency:
  group: verificar-${{ github.ref }}
  cancel-in-progress: true

jobs:
  linux:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v4
      - uses: dtolnay/rust-toolchain@stable
        with:
          components: rustfmt, clippy
      - uses: Swatinem/rust-cache@v2
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      # Tauri 2 (webkit2gtk 4.1) para compilar src-tauri en clippy/test,
      # y cmake + nasm para mozjpeg-sys (libcaesium).
      - name: Dependencias del sistema
        run: |
          sudo apt-get update
          sudo apt-get install -y --no-install-recommends \
            build-essential cmake nasm pkg-config \
            libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev \
            libjavascriptcoregtk-4.1-dev librsvg2-dev libayatana-appindicator3-dev
      - name: Verificación
        run: scripts/verificar.sh
```

## Decisiones y riesgos

- **Disparadores:** PR y push a `main`, para que nada entre en `main` sin pasar la verificación. Se puede añadir como *required check* en la protección de rama (requiere al usuario).
- **Tiempo:** en local, en frío, clippy ≈ 3 min y tests ≈ 5 min. En el runner será más; `rust-cache` lo reduce a partir de la segunda ejecución.
- **App Tauri:** igual que en local, el paso `app` queda `OMITIDO`. Un paso futuro podría arrancarla con `xvfb-run` y `tauri-driver` (WebDriver), pero eso es otro proyecto.
- **No verificado:** el YAML no se ha ejecutado en GitHub. La lista de paquetes apt sigue los requisitos de Tauri 2 para Ubuntu y puede necesitar ajustes la primera vez.
- **Hallazgo en `windows.yml`:** el paso «Pruebas del motor» tiene `continue-on-error: true`, así que un test roto no detiene el build de Windows. No se toca aquí; con esta CI de Linux los tests ya bloquearían el PR.
