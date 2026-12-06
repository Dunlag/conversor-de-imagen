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
