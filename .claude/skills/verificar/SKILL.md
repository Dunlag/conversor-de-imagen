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
```

Pasos, en este orden. Un fallo no detiene los demás, así se ve el estado completo:

| Paso | Qué ejecuta |
|---|---|
| `fmt` | `cargo fmt --all --check` |
| `clippy` | `cargo clippy --workspace --all-targets -- -D warnings` (cualquier aviso es fallo) |
| `test` | `cargo test --workspace` (motor, app y contrato del CLI) |
| `frontend` | `node --test tests-frontend` |
| `cli` | `cargo build -p conversor-imagen-cli` |
| `humo` | El binario real sobre copias de `src-tauri/tests/fixtures/` en una carpeta temporal: `info --json`, PNG → WebP, compresión JPEG, relanzar con `--si-existe omitir` (D-021) y comprobación por SHA-256 de que los originales no cambian |
| `app` | Siempre `OMITIDO`: la app Tauri no se verifica sin pantalla (paso futuro) |

## Cómo leer el resultado

- Termina con un bloque `===== RESUMEN =====` y `RESULTADO: OK` o `RESULTADO: FALLO (n paso(s))`. El código de salida es 0 solo si todo pasa.
- Un paso que falla muestra sus últimas 25 líneas; el log completo está en la ruta `logs:` del resumen.
- **Prueba para la revisión:** pega el bloque de resumen entero (incluye fecha, rama y commit). Si dice `(+ cambios sin commit)`, haz commit y vuelve a ejecutarlo antes de entregar.

## Reglas

1. No des un cambio por terminado sin un `RESULTADO: OK` del modo completo sobre el commit que entregas.
2. Si un paso falla y no es por tu cambio (ya fallaba en `main`), no lo rodees ni lo desactives: dilo y para.
3. No edites el script para que un fallo pase. Si una comprobación está mal, corrígela en un cambio aparte y apúntalo en `docs/correcciones.md`.
4. Si añades una función con comportamiento visible en el CLI, añade su comprobación a `humo()` en `scripts/verificar.sh`.
