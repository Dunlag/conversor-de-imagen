# Registro de correcciones

Cada error que se corrige (lo detecte quien lo detecte: el usuario, una revisión, una prueba) se apunta aquí. El objetivo es que **no se repita**, así que se arregla en el nivel más fuerte posible:

| Nivel | Qué es | Ejemplo |
|---|---|---|
| **a** | Código: el error se vuelve imposible | un tipo que no admite el valor malo, una validación en el motor |
| **b** | Herramienta: lo detecta una máquina | prueba, clippy, `scripts/verificar.sh`, CI |
| **c** | Regla o skill que el agente sigue | `CLAUDE.md`, `.claude/skills/` |
| **d** | Texto en la documentación (el más débil) | una nota en `docs/` |

Si solo se puede arreglar en un nivel débil, explica en «Causa» por qué no cabe uno más fuerte.
**Repeticiones:** cuando un error ya apuntado vuelve a pasar, suma 1 en su fila en vez de crear otra, y sube el nivel del arreglo.

| Fecha | Qué falló | Causa | Arreglo | Nivel | Dónde vive | Repeticiones |
|---|---|---|---|---|---|---|
| 2026-12-06 | Varias rondas se entregaron sin lanzar `cargo test --workspace` (ver bitácora 2026-11-14: «no se ha lanzado en esta ronda») | Cada sesión elegía a mano qué comprobar y no había un comando único | Script de verificación con todos los pasos y una skill que obliga a ejecutarlo antes de entregar | b + c | `scripts/verificar.sh`, `.claude/skills/verificar/`, regla en `CLAUDE.md` | 0 |
| 2026-12-06 | En la primera versión de `verificar.sh`, la prueba de humo cambiaba la carpeta actual y activaba `set -e` para todo el script; el resumen dejó de encontrar el repositorio git | Funciones de bash que comparten el estado de la shell | `humo()` corre en una subshell (`( … )` en vez de `{ … }`), así su `cd` y su `set -e` no pueden salir de ella | a | `scripts/verificar.sh` | 0 |
| 2026-12-07 | Revisión: `humo()` se ejecutaba dentro de `if "$@"`, donde bash desactiva `set -e`; un `cp` o un `procesar` que fallara no hacía fallar el paso si el archivo de salida existía | Regla poco conocida de bash: `set -e` no rige en nada que corra como condición | `paso()` ya no ejecuta el comando dentro de un `if` (guarda `$?`), así `set -e` vale en todo `humo()` y en cualquier línea nueva. Probado forzando un `cp` que falla | a | `scripts/verificar.sh` (`paso`) | 0 |
| 2026-12-07 | Revisión: si `cargo build` fallaba, la prueba de humo corría con un binario viejo de `target/`, y sin binario el resumen decía OMIT aunque contaba como fallo | El paso `humo` no miraba el resultado del paso `cli` | `humo` solo corre si `cli` dio OK; si no, se marca FALLO con el motivo. Probado con un build roto | a | `scripts/verificar.sh` | 0 |
| 2026-12-07 | Revisión: `!.claude/skills/` en `.gitignore` habría versionado cualquier archivo dentro de las skills (`.env`, claves) | Re-incluir una carpeta entera | Solo se re-incluyen los `SKILL.md`; comprobado con `git check-ignore` sobre `.env`, `credentials.json` y `*.pem` | a | `.gitignore` | 0 |
| 2026-12-07 | Revisión: los tests de frontend pueden fallar con Node < 22.12 (ESM sin `package.json`) | La versión mínima de Node no estaba escrita en ningún sitio | El paso `frontend` comprueba Node ≥ 22.12 y falla con un mensaje claro; la CI propuesta usa Node 24 | b | `scripts/verificar.sh` (`frontend`), `docs/ci-linux-propuesta.md` | 0 |
| 2026-12-07 | El build de Windows seguía aunque fallaran los tests (`continue-on-error: true` en «Pruebas del motor») y no había CI en Linux: un PR podía entrar en `main` con tests rotos | La única CI era el empaquetado de Windows, manual o por tag | CI `Verificar` en Linux que ejecuta `scripts/verificar.sh` en cada PR y push a `main`; quitado `continue-on-error` en `windows.yml` | b | `.github/workflows/verificar.yml`, `.github/workflows/windows.yml` | 0 |
| 2026-12-07 | La app Tauri nunca se verificaba en pantalla (la bitácora repite «no se ha visto en pantalla»); el paso `app` era siempre OMITIDO | La prueba manual dependía de la pantalla del usuario, que puede estar bloqueada | `scripts/verificar.sh --visual`: sway headless + AT-SPI + grim prueban el flujo real (añadir, WebP, comprimir) con capturas, sin tocar la pantalla ni los ajustes del usuario | b | `scripts/verificar_visual.py`, `scripts/verificar.sh`, skill `verificar` | 0 |
| 2026-12-07 | Primera ejecución de la CI: `frontend` falló en Node 24 (`node --test tests-frontend` → MODULE_NOT_FOUND) aunque en local (Node 26) pasaba | Node 24 trata el argumento carpeta como un módulo; Node 26 la recorre | El script pasa los archivos explícitos (`tests-frontend/*.test.js`), que funciona en ambas versiones | a | `scripts/verificar.sh` (`frontend`) | 0 |
| 2026-12-07 | Primera ejecución de la CI: `clippy` falló por un error de DNS del runner al bajar el índice de crates.io, y parecía un fallo del código | Cada paso de cargo descargaba dependencias por su cuenta | Paso `cargo fetch --locked` con reintentos antes de verificar, y la verificación corre con `CARGO_NET_OFFLINE` | b | `.github/workflows/verificar.yml` | 0 |
