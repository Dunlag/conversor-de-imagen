---
name: conversor-imagen
description: Procesa imágenes por lotes con el CLI conversor-imagen (comprimir, convertir a jpeg/png/webp, redimensionar, inspeccionar dimensiones y pesos). Úsalo cuando el usuario pida optimizar, convertir o redimensionar un conjunto de imágenes, o saber su tamaño, sin interfaz gráfica. No lo uses para editar píxeles a mano ni para generar imágenes.
---

# conversor-imagen (CLI)

Herramienta de línea de comandos para procesar imágenes en lote. Solo transforma y mide: no ve el contenido visual de las imágenes.

## Reglas

1. **Nunca ejecutes `interactivo`** ni el binario sin argumentos. Pregunta por teclado y bloquea.
2. **Usa siempre `--json`** para interpretar la salida. Es NDJSON: una línea = un objeto JSON.
3. **Patrón fijo:** `info` → `procesar --dry-run --json` → `procesar --json`.
4. **No sobrescribas:** deja `--si-existe` en `renombrar` (por defecto). `sobrescribir` solo si el usuario lo pide expresamente.

## Comandos

```bash
conversor-imagen info <RUTAS...> [--recursivo] [--json]
conversor-imagen procesar <RUTAS...> [opciones] [--dry-run] [--json]
```

- `<RUTAS>`: archivos o carpetas. Una carpeta solo se recorre con `--recursivo`.
- Opciones principales de `procesar`:
  - `--formato original|jpeg|png|webp` (por defecto `original`)
  - `--calidad 1..100` (por defecto `80`); `--sin-perdida` la ignora
  - `--porcentaje N` **o** `--ancho PX` **o** `--alto PX` **o** `--caja ANCHOxALTO` (excluyentes)
  - `--tamano-objetivo <bytes>` (máximo de bytes por imagen)
  - `--metadatos` (conserva EXIF), `--carpeta <ruta>`, `--sufijo <texto>` (por defecto `_min`)
  - `--si-existe renombrar|omitir|sobrescribir` (`omitir` no cuenta como fallo: la línea sale con `omitido: true` y el código es 0)
- Redimensión: `--porcentaje`, `--ancho`, `--alto` y `--caja` son excluyentes; `--alto 300` mantiene la proporción.
- Sin AVIF. Tope: 100 megapíxeles por imagen (no probado).

Consulta `docs/cli.md` del proyecto para la referencia completa.

## Flujo recomendado

```bash
# 1. Inventario (solo lectura)
conversor-imagen info <carpeta> --recursivo --json

# 2. Simulación: revisar destinos y estados sin escribir nada
conversor-imagen procesar <carpeta> --recursivo --formato webp --carpeta <salida> --dry-run --json

# 3. Ejecución real
conversor-imagen procesar <carpeta> --recursivo --formato webp --carpeta <salida> --json
```

## Cómo leer la salida

- Cada línea de stdout es un JSON. Una por archivo en `procesar` (`ResultadoArchivo`): `ruta`, `salida`, `ok`, `peso_antes`, `peso_despues`, `ya_optimizado`, `omitido`, `error`.
- La **última línea** es el resumen: `{"fin": true, "ok", "omitidos", "fallidos", "bytes_antes", "bytes_despues", "dry_run"}`. Si no aparece, el proceso no terminó: no des el lote por completado.
- `ok: false` con `error`: ese archivo falló (texto en español, apto para mostrar); el resto se procesó.
- `omitido: true`: `--si-existe omitir` y el destino ya existía. No es un fallo: `ok` es `true`, `error` es `null`, `salida` va vacía y no se escribió nada. Cuéntalo aparte de `ok`.
- `ya_optimizado: true`: el resultado habría pesado más; no se escribió nada y `salida` es el original.
- En `--dry-run`, `peso_despues` es igual a `peso_antes` (no estima la compresión) y `fin.dry_run` es `true`.

## Códigos de salida

- `0`: todo correcto.
- `1`: fallo parcial; hay líneas con `"ok": false`. Las líneas con `"omitido": true` no cuentan como fallo.
- `2`: uso inválido (flag mal escrito, rango fuera de límite, ninguna ruta válida, menú sin TTY). Corrige la invocación; no reintentes igual. Con `procesar --json` y ninguna ruta válida aún salen líneas NDJSON por stdout: mira el código.

## Qué devolver al usuario

Un resumen con cifras del JSON: número de archivos `ok`, `omitidos` y `fallidos`, bytes antes y después (y el ahorro), la carpeta de salida, y las rutas con su `error` si las hubo. No pegues el NDJSON completo.
