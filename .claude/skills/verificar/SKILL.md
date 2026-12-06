---
name: verificar
description: Verifica de una vez que el conversor de imagen funciona (formato, clippy, pruebas Rust y frontend, build del CLI y prueba de humo con imágenes reales) y produce un resumen OK/FALLO para adjuntar como prueba. Úsala antes de dar por terminado cualquier cambio, antes de pedir revisión y cuando haya que demostrar que algo funciona. No inventes comandos de prueba: ejecuta el script.
---

# Verificar el proyecto

## Cuándo

- Antes de entregar o dar por terminado un cambio, y antes de pasarlo a revisión.
- Después de corregir un fallo, para demostrar que el arreglo funciona y no rompe otra cosa.

## Cómo

Desde la raíz del repositorio:

```bash
scripts/verificar.sh            # completo (unos 8–10 min en frío; mucho menos con target/ caliente)
scripts/verificar.sh --rapido   # sin clippy ni cargo test: para iterar, nunca para entregar
scripts/verificar.sh --visual   # además, prueba la app Tauri en una pantalla virtual (local)
```

Usa `--visual` siempre que el cambio toque `src/`, `src-tauri/` o el motor (afecta a lo que ve el usuario).

Pasos, en este orden. Un fallo no detiene los demás, así se ve el estado completo:

| Paso | Qué ejecuta |
|---|---|
| `fmt` | `cargo fmt --all --check` |
| `clippy` | `cargo clippy --workspace --all-targets -- -D warnings` (cualquier aviso es fallo) |
| `test` | `cargo test --workspace` (motor, app y contrato del CLI) |
| `frontend` | `node --test tests-frontend` |
| `cli` | `cargo build -p conversor-imagen-cli` |
| `humo` | El binario real sobre copias de `src-tauri/tests/fixtures/` en una carpeta temporal: `info --json`, PNG → WebP, compresión JPEG, relanzar con `--si-existe omitir` (D-021) y comprobación por SHA-256 de que los originales no cambian |
| `app-build` | Solo con `--visual`: `cargo build -p conversor-imagen --bin conversor-imagen-app` |
| `app` | Solo con `--visual` (si no, `OMITIDO`). Ver abajo |

## Prueba visual (`--visual`)

`scripts/verificar_visual.py` prueba la app **recién compilada**, no la instalada, sin tocar la pantalla ni los ajustes del usuario:

1. Arranca un `sway` headless (pantalla virtual propia; funciona aunque la sesión del usuario esté bloqueada).
2. Lanza la app ahí con `XDG_CONFIG_HOME`/`XDG_DATA_HOME`/`XDG_CACHE_HOME` temporales y sin `NO_AT_BRIDGE`.
3. La maneja por accesibilidad (AT-SPI), sin teclado ni ratón: AÑADIR IMÁGENES → diálogo GTK (campo «Lugar») con copias de `muestra.png` y `muestra.jpg` → WEBP → COMPRIMIR.
4. Comprueba que el estado dice «2 comprimidas» sin errores, que hay 2 salidas WebP válidas y que los originales no cambian.
5. Guarda capturas (`grim`) en `<temporal>/visual/capturas/`: `01-inicio.png`, `02-lista.png`, `03-resultado.png`, y `error.png` más el volcado de textos accesibles si algo falla. Cierra la app y sway al terminar.

Requisitos: `sway`, `grim`, `python3-gobject` con `Atspi` y el bus de accesibilidad de la sesión. No corre en la CI (no hay sesión gráfica).

**Mira las capturas**, no solo el OK: el script comprueba el flujo y los archivos, no si algo se ve mal (solapes, colores, textos cortados).

Si añades o renombras botones o textos que usa el flujo (`AÑADIR IMÁGENES`, `WEBP`, `COMPRIMIR`, el estado «comprimidas»), actualiza `verificar_visual.py` en el mismo cambio.

## Cómo leer el resultado

- Termina con un bloque `===== RESUMEN =====` y `RESULTADO: OK` o `RESULTADO: FALLO (n paso(s))`. El código de salida es 0 solo si todo pasa.
- Un paso que falla muestra sus últimas 25 líneas; el log completo está en la ruta `logs:` del resumen.
- **Prueba para la revisión:** pega el bloque de resumen entero (y con `--visual`, las rutas de las capturas) (incluye fecha, rama y commit). Si dice `(+ cambios sin commit)`, haz commit y vuelve a ejecutarlo antes de entregar.

## Reglas

1. No des un cambio por terminado sin un `RESULTADO: OK` del modo completo sobre el commit que entregas.
2. Si un paso falla y no es por tu cambio (ya fallaba en `main`), no lo rodees ni lo desactives: dilo y para.
3. No edites el script para que un fallo pase. Si una comprobación está mal, corrígela en un cambio aparte y apúntalo en `docs/correcciones.md`.
4. Si añades una función con comportamiento visible en el CLI, añade su comprobación a `humo()` en `scripts/verificar.sh`.
