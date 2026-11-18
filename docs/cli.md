# CLI `conversor-imagen`

Guía de uso del CLI. Es el segundo consumidor del motor (`motor/`), junto a la app de escritorio: comprime, convierte y redimensiona imágenes por lotes con la misma lógica que la app. La referencia exacta de tipos y reglas está en [api.md](api.md) («Contrato del CLI»); esta guía la resume para uso diario.

> **Estado:** el CLI compila (`cargo build -p conversor-imagen-cli`, versión 0.1.0). Los ejemplos y las salidas de esta guía se ejecutaron contra `target/debug/conversor-imagen` el 2026-11-14. Lo que no se ha probado aquí está marcado como tal. El paquete npm **aún no está publicado**.

---

## Instalación

### Con npm (sin compilar)

```bash
npx @conversor-imagen/cli info foto.jpg     # una vez, sin instalar
npm i -g @conversor-imagen/cli              # instalación global; el comando sigue siendo conversor-imagen
```

*No verificado:* la instalación desde npm, porque el paquete no está publicado todavía. Nombres según `npm/cli/package.json`. Plataformas: `linux-x64`, `linux-arm64`, `darwin-x64`, `darwin-arm64` y `win32-x64`. Requiere Node ≥ 18. El paquete principal no contiene el binario: lo traen paquetes `optionalDependencies` por plataforma (por ejemplo `@conversor-imagen/cli-linux-x64`), y npm instala solo el que corresponde al sistema. Si hace falta otro binario, la variable `CONVERSOR_IMAGEN_BIN` apunta a su ruta. Ver [conceptos.md](conceptos.md#optionaldependencies-por-plataforma).

### Con Cargo (desde el código)

Requisitos: Rust ≥ 1.90 (lo exige `libcaesium`), y las herramientas de compilación de `mozjpeg-sys` (`base-devel`, `cmake`, `nasm`).

Desde la raíz del repositorio (verificado):

```bash
cargo build -p conversor-imagen-cli
./target/debug/conversor-imagen --help
```

Para instalarlo en `~/.cargo/bin` (*no ejecutado aquí*):

```bash
cargo install --path cli
```

---

## Subcomandos

```
conversor-imagen info <RUTAS>... [--recursivo] [--json]
conversor-imagen procesar <RUTAS>... [opciones] [--json]
conversor-imagen interactivo
conversor-imagen --version
```

Salida real de `--help`:

```
Comprime, convierte y redimensiona imágenes.

Uso: conversor-imagen [SUBCOMANDO]

Subcomandos:
  info         Muestra la información de las imágenes
  procesar     Procesa las imágenes con los ajustes indicados
  interactivo  Abre el menú en una terminal interactiva
  help         Muestra esta ayuda o la de un subcomando

Opciones:
  -h, --help     Muestra la ayuda
  -V, --version  Muestra la versión
```

- `<RUTAS>` son archivos o carpetas.
- Una **carpeta** solo se recorre con `--recursivo`. Sin ese flag se usan solo sus archivos directos. Verificado: `procesar fotos` sin `--recursivo` no tocó `fotos/sub/c.png`.
- Los archivos no válidos se **omiten** en `info`, y en `procesar` dan **error por archivo** (el resto del lote sigue).
- Solo se aceptan archivos normales con formato soportado (JPEG, PNG, WebP, GIF, TIFF). El formato se comprueba por contenido, no por extensión. Sin AVIF.
- Tope de tamaño: `ancho × alto` ≤ 100 megapíxeles. *No probado aquí.*

### `info`

Muestra, por imagen, la ruta, el formato, las dimensiones y el peso.

```bash
conversor-imagen info fotos/                 # salida de texto
conversor-imagen info fotos/ --recursivo
conversor-imagen info fotos/ --json          # una línea NDJSON por imagen
```

Salida de texto real (`info fotos --recursivo`):

```
fotos/a.png: png · 1200×800 · 4598698 bytes
fotos/b.jpg: jpeg · 800×600 · 189706 bytes
fotos/sub/c.png: png · 400×300 · 355 bytes
Imágenes: 3.
```

Una línea por imagen y, al final, el recuento. Si ninguna ruta es válida, sale con código `2` y el mensaje `No hay ninguna ruta de imagen válida.` a stderr.

Salida JSON real (`info fotos --json`):

```
{"ruta":"fotos/a.png","nombre":"a.png","formato":"png","ancho":1200,"alto":800,"peso":4598698}
{"ruta":"fotos/b.jpg","nombre":"b.jpg","formato":"jpeg","ancho":800,"alto":600,"peso":189706}
```

### `procesar`

Aplica los ajustes a uno o varios archivos o carpetas.

```bash
# Convertir a WebP en una carpeta de salida (recursivo)
conversor-imagen procesar fotos/ --recursivo --formato webp --carpeta ./out

# Reducir al 50 % sin tocar el formato, conservando EXIF
conversor-imagen procesar foto.png --porcentaje 50 --metadatos --carpeta ./out

# Ajustar dentro de una caja de 400×400 (mantiene proporción)
conversor-imagen procesar foto.png --caja 400x400 --carpeta ./out --sufijo _c

# Simular antes de escribir nada
conversor-imagen procesar fotos/ --recursivo --formato webp --carpeta ./out --dry-run
```

Salida de texto real (archivo a archivo, con resumen):

```
Correcto: fotos/a.png → out2/a_half.png
Correctos: 1; omitidos: 0; fallidos: 0; bytes: 4598698 → 120074.
```

Un fallo aparece como `Error: <ruta> →  (<motivo>)` y el resumen cuenta `fallidos`. Un archivo omitido aparece como `Omitido: <ruta> → ` (sin destino, porque no se escribe) y cuenta en `omitidos`, no en `fallidos`. Verificado. Con `--dry-run`, el resumen añade `Simulación: pesos sin estimar la compresión.`

### `interactivo`

Menú guiado por preguntas. Se abre también al ejecutar `conversor-imagen` **sin argumentos en un terminal**.

Preguntas, en orden: imagen o carpeta (y recursivo) → formato → calidad o sin pérdida → ¿redimensionar? (modo y valores) → carpeta de salida y sufijo → resumen → confirmar. Al terminar imprime el **comando equivalente** completo, para copiarlo y reutilizarlo sin menú. *No probado aquí: el menú necesita un terminal real.*

> **Solo con TTY.** El menú se abre únicamente si stdin **y** stdout son un terminal. Sin TTY nunca pregunta: **sale con código `2`** y el mensaje a stderr. Verificado con `interactivo < /dev/null` y con `conversor-imagen < /dev/null` (sin argumentos):
>
> ```
> El menú requiere stdin y stdout conectados a una terminal (TTY). Use info o procesar.
> ```
>
> Esto evita que un script o un agente se quede bloqueado esperando una respuesta. Ver [D-020](decisiones.md#d-020--menú-interactivo-solo-con-tty).

---

## Referencia de flags de `procesar`

Los flags son 1:1 con los campos de `Ajustes` (ver [api.md](api.md)). Nombres en español, kebab-case. Descripciones de `--help` reales en la última columna.

| Flag | Campo de `Ajustes` | Valores | Por defecto | Ayuda real / verificado |
|---|---|---|---|---|
| `--recursivo` | — | (sin valor) | no | Incluye las subcarpetas |
| `--formato` | `formato` | `original`, `jpeg`, `png`, `webp` | `original` | Formato de salida |
| `--calidad` | `calidad` | `1..100` | `80` | Calidad de 1 a 100. `--calidad 0` → código 2 |
| `--sin-perdida` | `sin_perdida` | (sin valor) | no | Comprime sin pérdida. Ignora `--calidad`. Verificado en JPEG (sigue siendo `.jpg`) |
| `--tamano-objetivo` | `tamano_objetivo` | `<bytes>` | ninguno | Máximo de bytes por imagen. Verificado: `--tamano-objetivo 20000` → 19016 bytes |
| `--porcentaje` | `redimension` (modo `porcentaje`) | `1..100` | ninguna | Escala del 1 al 100 por ciento. `--porcentaje 150` → código 2 |
| `--ancho` | `redimension` (modo `ancho`) | `PX` | ninguna | Ancho en píxeles, mantiene proporción |
| `--alto` | `redimension` (modo `alto`) | `PX` | ninguna | Alto en píxeles, mantiene proporción. Verificado: `--alto 300` → 300 px de alto |
| `--caja` | `redimension` (modo `caja`) | `ANCHOxALTO` | ninguna | Caja máxima en píxeles. Verificado: `--caja 400x400` |
| `--metadatos` | `conservar_metadatos` | (sin valor) | no | Conserva los metadatos (EXIF) |
| `--carpeta` | `salida.carpeta` | `<ruta>` | junto al original | Carpeta de salida |
| `--sufijo` | `salida.sufijo` | `<texto>` | `_min` | Sufijo del nombre de salida. Verificado: `--sufijo _half` → `a_half.png` |
| `--si-existe` | `si_existe` | `renombrar`, `omitir`, `sobrescribir` | `renombrar` | Política si el destino existe. Ver abajo |
| `--dry-run` | — | (sin valor) | no | Prevé destinos y conflictos sin escribir; no estima la compresión |
| `--json` | — | (sin valor) | no | Emite resultados y resumen como NDJSON |

Reglas:

- `--porcentaje`, `--ancho`, `--alto` y `--caja` son **mutuamente excluyentes**. Verificado: `--ancho 100 --alto 100` → código 2 con `Uso inválido: argumentos ausentes, incompatibles o mal formados. Consulte conversor-imagen --help.`
- Los rangos los valida el motor (`Ajustes::validar`), no el CLI. Un valor fuera de rango es **error de uso (código 2)**. Verificado: `--calidad 0` → `La calidad debe estar entre 1 y 100.`; `--si-existe bogus` → `La política de archivos existentes no es válida.`
- `--si-existe renombrar` (por defecto) crea `nombre_1.ext` si el destino existe. Verificado: `b_min.jpg` existente → `b_min_1.jpg`.
- `--si-existe omitir` **no escribe y no cuenta como fallo**: esa línea sale con `ok: true`, `omitido: true`, `error: null`, `salida: ""` y `peso_despues == peso_antes`. El resumen cuenta `omitidos`, y el código de salida es `0` si no hay otros fallos. Verificado: lote con dos archivos ya existentes → código `0`, `Correctos: 0; omitidos: 2; fallidos: 0`. Un lote que relanza sobre sus propias salidas no ve error por saltarse lo ya hecho (ver D-021).
- `--si-existe sobrescribir` es la **única** forma de reemplazar un archivo existente. Verificado: sobrescribe `b_min.jpg`. El original nunca se sobrescribe sin ese flag explícito.
- `info` admite `--recursivo` y `--json`. `interactivo` no admite flags de procesado.

---

## Salida

### Texto (por defecto)

Una línea por archivo y un resumen al final (ver ejemplos arriba). Los colores solo aparecen si stdout es un TTY y no está definida la variable `NO_COLOR`. *No verificado aquí:* sin TTY no hay color que comprobar.

### `--json`: NDJSON

Con `--json`, stdout es **NDJSON**: un objeto JSON por línea y nada más. Los mensajes humanos y los errores de uso van a **stderr**, así que stdout siempre se puede parsear línea a línea. Verificado: con `--calidad 0 --json`, stdout queda vacío y el mensaje sale por stderr.

- `info --json` → una línea por `InfoImagen` (ver ejemplo arriba).

- `procesar --json` → una línea por `ResultadoArchivo`, **en orden de finalización** (no el de entrada). Real, con un archivo que no es imagen y dos correctos:

  ```
  {"ruta":"fotos/texto.jpg","salida":"","ok":false,"ya_optimizado":false,"omitido":false,"peso_antes":13,"peso_despues":0,"error":"No se pudo acceder al archivo: Format error decoding Jpeg: Error parsing image. Illegal start bytes:6E6F"}
  {"ruta":"fotos/sub/c.png","salida":"out/c_min.webp","ok":true,"ya_optimizado":false,"omitido":false,"peso_antes":355,"peso_despues":278,"error":null}
  {"ruta":"fotos/b.jpg","salida":"out/b_min.webp","ok":true,"ya_optimizado":false,"omitido":false,"peso_antes":189706,"peso_despues":44218,"error":null}
  ```

- Y una **última línea** de resumen. Real:

  ```
  {"bytes_antes":4788772,"bytes_despues":93804,"dry_run":false,"fallidos":1,"fin":true,"ok":3,"omitidos":0}
  ```

  Son los mismos campos que el evento `lote:fin` de la app, sin `id_lote`. `ok` cuenta los correctos **sin** los omitidos; `omitidos` cuenta los saltados por `--si-existe omitir`.

Campos de `ResultadoArchivo` que conviene conocer:

- `ok: false` con `error` en español: ese archivo falló; el lote continúa. `salida` queda vacía.
- `omitido: true`: `--si-existe omitir` y el destino ya existía. No es fallo (`ok: true`, `error: null`); `salida` queda vacía y no se escribió nada. Verificado: `procesar fotos --si-existe omitir` con las salidas ya creadas → `"omitido":true`, `"omitidos":2`, código `0`.
- `ya_optimizado: true`: el resultado habría pesado más que el original (mismo formato, sin redimensionar). **No se escribe nada**: `ok: true`, `salida` es la ruta del original y `peso_despues == peso_antes`. Verificado: `procesar out5/a_min.webp --formato webp --calidad 100 --carpeta out7 --json` → `"ya_optimizado":true,"salida":"out5/a_min.webp"` y la carpeta `out7` no se creó. Con cambio de formato o redimensión se entrega siempre el resultado pedido, aunque pese más.
- `--dry-run` (verificado con `--formato webp --carpeta out --dry-run --json`): cada línea tiene `ok: true` si el archivo es válido, `salida` con el destino previsto, `peso_despues == peso_antes` (**no estima la compresión**), `ya_optimizado: false`; la línea `fin` lleva `"dry_run": true`. No se crea la carpeta de salida. Los archivos no válidos salen con `ok: false` y `salida: ""`, igual que en un lote real.

---

## Códigos de salida

| Código | Significado | Verificado |
|---|---|---|
| `0` | Todo correcto. Incluye `ya_optimizado` y `omitido` | sí |
| `1` | Al menos un archivo falló (`ok: false`). `omitido` no cuenta. Los demás se procesan igualmente | sí |
| `2` | Uso inválido: argumentos, rangos fuera de límite, ninguna ruta válida, o menú sin TTY | sí |

Casos verificados con código `2`:

- `--calidad 0`, `--porcentaje 150`, `--ancho 100 --alto 100`, `--si-existe bogus`.
- `info /no/existe.png` (ninguna ruta válida).
- `procesar /no/existe.png --json`: imprime la línea de error y la línea `fin` por stdout, y **además** sale con `2`. Un agente debe mirar el código aunque haya NDJSON.
- `interactivo` o sin argumentos sin TTY.

Un script puede distinguir «hubo fallos en algunos archivos» (`1`) de «la invocación estaba mal» (`2`).

---

## Ejemplos completos

Verificados contra el binario, con la carpeta `fotos/` (`a.png`, `b.jpg`, `sub/c.png` y un `texto.jpg` que no es imagen). `foto.png` de los ejemplos de `procesar` es un marcador: sustitúyelo por una ruta real.

```bash
# 1. Ver qué hay
conversor-imagen info fotos/ --recursivo --json > inventario.ndjson

# 2. Simular el lote (no crea la carpeta de salida; código 1 por el texto.jpg inválido)
conversor-imagen procesar fotos/ --recursivo --formato webp --carpeta ./out --dry-run --json

# 3. Ejecutar y registrar el resultado (código 1 por el texto.jpg inválido)
conversor-imagen procesar fotos/ --recursivo --formato webp --carpeta ./out --json > resultado.ndjson
echo "codigo: $?"

# Leer solo el resumen final
tail -n 1 resultado.ndjson

# Solo los fallos
conversor-imagen procesar fotos/ --recursivo --carpeta ./out --json | jq -c 'select(.ok == false)'
```

---

## Ver también

- [agentes.md](agentes.md): cómo usar el CLI desde un agente de IA (patrón `info` → `procesar --dry-run` → `procesar --json`).
- [api.md](api.md): contrato exacto (tipos, reglas, códigos).
- [decisiones.md](decisiones.md) y [conceptos.md](conceptos.md): por qué el CLI es un binario Rust con wrapper npm, y qué es NDJSON.
