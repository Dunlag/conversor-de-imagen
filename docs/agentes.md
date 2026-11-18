# Guía para agentes de IA

Cómo usar `conversor-imagen` desde un agente (Claude Code, un subagente, un script orquestado). Para la referencia completa de flags ver [cli.md](cli.md); para el contrato exacto ver [api.md](api.md).

> **Estado:** el CLI compila (`cargo build -p conversor-imagen-cli`). Los ejemplos de esta guía se ejecutaron contra el binario el 2026-11-14; lo que no se ha probado aquí está marcado como tal.

---

## Cuándo usar el CLI

Úsalo cuando la tarea sea **procesar imágenes en lote** sin interfaz: comprimir, convertir de formato o redimensionar un conjunto de archivos, o inspeccionar sus dimensiones y pesos.

- **Sí:** «pasa a WebP con calidad 75 todas las fotos de `fotos/`», «dime el tamaño de cada imagen de `assets/`», «reduce al 50 % las capturas y deja el resultado en `./out`».
- **No:** editar una imagen a mano (recortes, retoques), generar imágenes, o leer el contenido visual de una imagen. El CLI no ve píxeles: solo transforma y mide.
- **No usar la app de escritorio** desde un agente. Usa el CLI.

---

## Reglas básicas

1. **Nunca uses `interactivo`** ni ejecutes el binario sin argumentos. El menú solo se abre con terminal (TTY): sin TTY sale con código `2` y el mensaje `El menú requiere stdin y stdout conectados a una terminal (TTY). Use info o procesar.` (verificado). Aun así, el objetivo es no invocarlo nunca.
2. **Usa siempre `--json`** cuando vayas a interpretar la salida. Es NDJSON: una línea = un objeto JSON, sin texto humano en stdout.
3. **Simula antes de escribir.** Ejecuta `procesar --dry-run` y revisa el destino y el estado de cada archivo antes del lote real.
4. **No sobrescribas.** Deja `--si-existe` en `renombrar` (por defecto). Usa `sobrescribir` solo si el usuario lo pide de forma explícita.
5. **Pasa rutas explícitas.** Evita comodines que puedan recoger más de lo previsto. Si quieres carpetas, usa `--recursivo` a sabiendas.

---

## Patrón recomendado: info → dry-run → json

```bash
# 1. Inventario: qué hay y cuánto pesa (solo lectura)
conversor-imagen info fotos/ --recursivo --json > inventario.ndjson

# 2. Simulación: qué destino y qué estado tendría cada archivo (no escribe nada)
conversor-imagen procesar fotos/ --recursivo --formato webp --carpeta ./out --dry-run --json > plan.ndjson

# 3. Ejecución real, con resultado registrado
conversor-imagen procesar fotos/ --recursivo --formato webp --carpeta ./out --json > resultado.ndjson
echo "codigo: $?"
```

Flags de `procesar` que un agente puede necesitar (la referencia completa está en [cli.md](cli.md)):

| Flag | Uso típico |
|---|---|
| `--formato original\|jpeg\|png\|webp` | Cambiar de formato (por defecto, se mantiene) |
| `--calidad 1..100` | Compresión con pérdida (por defecto 80) |
| `--sin-perdida` | Compresión sin pérdida; ignora `--calidad` |
| `--tamano-objetivo <bytes>` | Límite de bytes por imagen (verificado: `20000` → 19016 bytes) |
| `--porcentaje N`, `--ancho PX`, `--alto PX`, `--caja ANCHOxALTO` | Redimensionar; son excluyentes entre sí |
| `--metadatos` | Conservar EXIF (por defecto, se descarta) |
| `--carpeta <ruta>`, `--sufijo <texto>` | Dónde y con qué nombre se guarda (por defecto `_min`, junto al original) |
| `--si-existe renombrar\|omitir\|sobrescribir` | Qué hacer si el destino existe (por defecto `renombrar`). `omitir` salta el archivo sin contarlo como fallo |

Por qué este orden:

- El paso 1 es barato y sin efectos. Permite decidir si el lote tiene sentido (¿hay imágenes válidas? ¿cuánto ocupan?).
- El paso 2 detecta destinos incorrectos o archivos que se van a renombrar **antes** de tocar disco.
- El paso 3 deja un registro línea a línea de lo que pasó.

---

## Cómo interpretar la salida

Cada línea de stdout es un JSON independiente. Léela línea a línea, no como un documento.

### Durante `procesar --json`

Una línea por archivo, **en orden de finalización** (no el de entrada). Cada una es un `ResultadoArchivo`:

```json
{"ruta":"/a/foto.png","salida":"/b/foto_min.webp","ok":true,"peso_antes":4123456,"peso_despues":512340,"ya_optimizado":false,"omitido":false,"error":null}
```

Qué mirar:

| Campo | Significado para el agente |
|---|---|
| `ok` | `false` = ese archivo falló. Mira `error` (texto en español, apto para mostrar). El lote sigue |
| `salida` | Ruta del resultado. Con `ya_optimizado: true` es la ruta del **original** |
| `ya_optimizado` | `true` = el resultado habría pesado más; **no se escribió nada** |
| `omitido` | `true` = `--si-existe omitir` y el destino ya existía. **No es un fallo**: `ok` es `true`, `error` es `null`, `salida` va vacía y no se escribió nada |
| `peso_antes`, `peso_despues` | Bytes. El ahorro es `1 - peso_despues / peso_antes`. En `--dry-run` son iguales: no hay estimación |

En `--dry-run`, cada línea trae `ok: true` y `salida` con el destino previsto (verificado); los archivos no válidos salen con `ok: false`. Nada de eso significa que se haya escrito algo: la línea `fin` lleva `"dry_run": true`.

### La última línea: el resumen

```json
{"fin":true,"ok":3,"omitidos":0,"fallidos":1,"bytes_antes":9000000,"bytes_despues":2100000,"dry_run":false}
```

Esta línea llega al final de cada `procesar --json` que ejecutó el lote. Verificado: también aparece cuando ninguna ruta es válida, en cuyo caso el código es `2` y `fallidos` es el número de rutas rechazadas. Es la fuente de verdad para el resumen: `ok`, `omitidos` y `fallidos` cuentan archivos (`ok` no incluye los omitidos); `dry_run` te dice si hubo escritura.

Si la línea `fin` **no aparece**, el proceso terminó antes de tiempo. Trátalo como fallo y no lo des por completo.

### `info --json`

Una línea por imagen, con `ruta`, `nombre`, `formato`, `ancho`, `alto` y `peso`. Las no válidas **no aparecen**: si esperabas N imágenes y llegan menos, no es un error, son archivos que el CLI no reconoce.

---

## Códigos de salida

| Código | Qué hacer |
|---|---|
| `0` | Todo bien. Puedes dar el lote por completado (revisa `fin.fallidos == 0` igualmente) |
| `1` | Hubo fallos parciales. Lee las líneas con `"ok": false`, reintenta solo esos archivos si tiene sentido, y repórtalo |
| `2` | Uso inválido: flag mal escrito, valor fuera de rango, ninguna ruta válida o menú sin TTY. **Corrige la invocación; no reintentes igual** |

Distinguir `1` de `2` es importante: con `1` el lote sí se hizo en parte; con `2` no se hizo nada.

---

## Errores habituales

- **Rango inválido** (`--calidad 0`, `--porcentaje 150`): código `2`, mensaje a stderr. Corrige el valor.
- **Dos modos de redimensión** (`--ancho` y `--caja`): código `2`. Usa uno solo.
- **Carpeta sin `--recursivo`:** solo se procesan sus archivos directos. Si esperabas subcarpetas, falta el flag.
- **Archivo demasiado grande** (más de 100 MP): ese archivo falla con `ok: false`. No es un error de uso. *No probado aquí.*
- **Archivo que no es imagen** (por ejemplo, un `.jpg` con texto): `ok: false` con `error`; el lote sigue y el código es `1`. Es el caso normal de un lote con basura, no un fallo del CLI.
- **Destino ya existente:** con `renombrar` (por defecto) se crea `nombre_1.ext`. Verificado. Con `omitir` no se escribe y **no cuenta como fallo**: `ok: true`, `omitido: true`, `error: null`, código `0` si no hay otros fallos. Cuenta en `fin.omitidos`. Verificado.
- **Ninguna ruta válida con `procesar --json`:** salen las líneas de error y la línea `fin`, y el código es `2`. Mira el código, no solo el NDJSON.

---

## Ejemplo: delegar un lote a un subagente

Si la tarea es larga o quieres aislar el contexto, delega el lote en un subagente. El prompt debe ser autocontenido: el subagente no ve esta conversación.

Ejemplo de encargo:

> Procesa las imágenes de `/ruta/fotos` con el CLI `conversor-imagen`. Reglas:
>
> 1. No uses el modo interactivo ni ejecutes el binario sin argumentos.
> 2. Primero inventario: `conversor-imagen info /ruta/fotos --recursivo --json`. Anota cuántas imágenes hay y el peso total.
> 3. Después simulación: `conversor-imagen procesar /ruta/fotos --recursivo --formato webp --carpeta /ruta/out --dry-run --json`. Si alguna `salida` cae fuera de `/ruta/out` o hay `ok: false`, para y repórtalo sin ejecutar.
> 4. Ejecuta el lote real con la misma orden sin `--dry-run`, con `--json`, guardando stdout en `/ruta/out/resultado.ndjson`.
> 5. Lee la última línea (`"fin": true`). Un código `1` con archivos inválidos es esperable: repórtalo como resultado parcial, no como fallo del CLI. No uses `--si-existe sobrescribir`.
> 6. Devuelve: código de salida, `ok`, `omitidos` y `fallidos` de la línea `fin`, bytes antes y después, y la lista de rutas con `ok: false` y su `error`. No inventes resultados: si una línea no aparece, dilo.

Lo que se espera de vuelta es un resumen corto con cifras del JSON, no el contenido de los ficheros NDJSON.

---

## Checklist para el agente

- [ ] Uso `info` antes de procesar, para comprobar qué hay.
- [ ] Ejecuto `procesar --dry-run --json` y reviso destinos antes del lote real.
- [ ] Lanzo siempre con `--json` y leo línea a línea.
- [ ] Compruebo la línea `fin` y el código de salida.
- [ ] No uso `interactivo` ni `--si-existe sobrescribir` sin petición explícita.
- [ ] Reporto fallos por archivo con su `error`, no solo el código.
