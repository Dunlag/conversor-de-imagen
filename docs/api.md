# Contrato de API (Rust ↔ JS)

Única frontera entre `src-tauri/` (motor) y `src/` (interfaz). El frontend solo la usa a través de `src/api.js`. Idioma: español en textos al usuario; los nombres de campos van en snake_case.

## Tipos

```jsonc
// Ajustes: entrada de procesar_lote y lo que guarda guardar_ajustes
{
  "formato": "original",          // "original" | "jpeg" | "png" | "webp"   (sin AVIF en v1)
  "calidad": 80,                  // 1..100; en PNG se mapea a la cuantización
  "sin_perdida": false,           // true = compresión sin pérdida (ignora calidad)
  "tamano_objetivo": null,        // bytes máximos por archivo o null
  "redimension": { "modo": "ninguna" },
  //   { "modo": "ninguna" }
  //   { "modo": "porcentaje", "valor": 50 }          // 1..100
  //   { "modo": "ancho", "valor": 1280 }             // px, mantiene proporción
  //   { "modo": "alto", "valor": 720 }
  //   { "modo": "caja", "ancho": 1920, "alto": 1080 } // cabe dentro, mantiene proporción
  "conservar_metadatos": false,   // EXIF
  "salida": { "carpeta": "/ruta" /* o null = junto al original */, "sufijo": "_min" },
  "si_existe": "renombrar"        // "renombrar" | "omitir" | "sobrescribir"; el original NUNCA se sobrescribe por defecto
}

// InfoImagen: resultado de leer_info
{ "ruta": "/a/foto.png", "nombre": "foto.png", "formato": "png",
  "ancho": 3000, "alto": 2000, "peso": 4123456 }

// ResultadoArchivo
{ "ruta": "/a/foto.png", "salida": "/b/foto_min.webp", "ok": true,
  "peso_antes": 4123456, "peso_despues": 512340, "ya_optimizado": false, "omitido": false, "error": null }
// ya_optimizado=true: el resultado habría pesado más que el original (mismo formato, sin redimensionar),
// así que NO se escribe nada: ok=true, salida=ruta del original, peso_despues=peso_antes.
// Con cambio de formato o redimensión se entrega siempre el resultado pedido, aunque pese más.
// omitido=true: `si_existe: "omitir"` y el destino ya existía. NO es un fallo: ok=true, error=null, salida=""
// (no se escribió nada), peso_despues=peso_antes. No cuenta como ahorro ni como error; se muestra aparte.
```

## Comandos (`invoke`)

| Comando | Argumentos | Devuelve |
|---|---|---|
| `leer_info` | `rutas: string[]` | `InfoImagen[]` (los no válidos se omiten; no lanza) |
| `procesar_lote` | `rutas: string[]`, `ajustes: Ajustes`, `id_lote: string` | `ResultadoArchivo[]` al terminar; emite eventos mientras tanto |
| `cancelar_lote` | `id_lote: string` | `void` (los archivos en curso terminan; el resto se omite) |
| `leer_ajustes` | — | `Ajustes` (los de por defecto si no hay o son inválidos) |
| `leer_tema_omarchy` | — | `{ nombre: string\|null, modo: "claro"\|"oscuro"\|null, colores: { [clave]: "#rrggbb" } }` o `null` fuera de Omarchy. Lee `${XDG_STATE_HOME:-~/.local/state}/omarchy/current/theme/colors.toml` (solo claves `clave = "#hex"` válidas, más `mode`); no lanza. Sin watcher en v1: el frontend lo reconsulta al recuperar el foco |
| `miniatura` | `ruta: string`, `lado: number` (32..1600, lado mayor en px) | `string`: `data:image/jpeg;base64,...` (o `image/png` si tiene transparencia), mantiene proporción. Rechaza con error en español si no es imagen válida. Pura lectura; puede llamarse en paralelo. Sirve para la lista (≈96), la vista grande (≈1200) y para ver el resultado (`salida`) |
| `guardar_ajustes` | `ajustes: Ajustes` | `void` (valida; un valor inválido devuelve error en español) |
| `puede_sobrescribir_originales` | `rutas: string[]`, `ajustes: Ajustes` | `boolean`: si la configuración puede sobrescribir los originales de las rutas. Resuelve los enlaces simbólicos con `canonicalize` (el JS no puede), así que una carpeta de salida enlazada a la de los originales se detecta. Si el cómputo falla, devuelve `true` (en la duda, se avisa). |

Errores: `invoke` rechaza con un string en español, apto para mostrar.

## Eventos (`listen`)

- `lote:progreso` → `{ id_lote, hechos, total, resultado: ResultadoArchivo }` (uno por archivo).
- `lote:fin` → `{ id_lote, ok, omitidos, fallidos, bytes_antes, bytes_despues, cancelado }`.

## Reglas
- Solo se aceptan rutas a **archivos normales** existentes (no tuberías, dispositivos ni directorios; los enlaces simbólicos a archivos normales sí, aunque al recorrer una carpeta se omiten y solo se procesan si el usuario nombra su ruta directamente) con formato soportado (se comprueba por contenido, no por extensión).
- Límite de tamaño decodificado: `ancho × alto` ≤ 100 megapíxeles (`LIMITE_PIXELES`). Por encima, `leer_info` omite la imagen y `procesar_lote`/`miniatura` devuelven error en español («La imagen es demasiado grande (máx. 100 megapíxeles).»). Evita agotar la memoria con archivos manipulados.
- Nunca se sobrescribe el original salvo `si_existe: "sobrescribir"` explícito.
- El motor no confía en el frontend: valida rangos de `Ajustes` en Rust.

## Excepción: diálogo de archivos
`Añadir imágenes` y `Elegir carpeta` usan `window.__TAURI__.dialog.open` (plugin `tauri-plugin-dialog`, permiso `dialog:allow-open`), no un comando propio. Solo se envía al motor lo que el usuario eligió. El arrastrar y soltar usa `onDragDropEvent` de la ventana.

---

# Contrato del CLI (`conversor-imagen`)

Segundo consumidor del motor (`motor/`), junto a la app Tauri. Mismos tipos (`Ajustes`, `InfoImagen`, `ResultadoArchivo`) y mismas reglas de arriba (archivos normales, 100 MP, nunca sobrescribir sin `--si-existe sobrescribir`). Nombres de flags en español, kebab-case.

## Subcomandos

```
conversor-imagen info <RUTAS...> [--recursivo]
conversor-imagen procesar <RUTAS...> [opciones]
conversor-imagen interactivo            # menú; también se abre al ejecutar sin argumentos en un TTY
```

`<RUTAS>` son archivos o carpetas. Una carpeta solo se recorre con `--recursivo` (si no, solo sus archivos directos). Los no válidos se omiten en `info` y dan error por archivo en `procesar`.

### Opciones de `procesar` (1:1 con `Ajustes`)

| Flag | Campo | Por defecto |
|---|---|---|
| `--formato original\|jpeg\|png\|webp` | `formato` | `original` |
| `--calidad 1..100` | `calidad` | `80` |
| `--sin-perdida` | `sin_perdida` | no |
| `--tamano-objetivo <bytes>` | `tamano_objetivo` | ninguno |
| `--porcentaje N` / `--ancho PX` / `--alto PX` / `--caja ANCHOxALTO` | `redimension` (mutuamente excluyentes) | ninguna |
| `--metadatos` | `conservar_metadatos` | no |
| `--carpeta <ruta>` | `salida.carpeta` | junto al original |
| `--sufijo <texto>` | `salida.sufijo` | `_min` |
| `--si-existe renombrar\|omitir\|sobrescribir` | `si_existe` | `renombrar` |
| `--dry-run` | — | no escribe nada; devuelve el destino y el estado que tendría cada archivo |
| `--json` | — | salida para máquinas (ver abajo) |

Los rangos los valida `Ajustes::validar`; un valor inválido es error de uso (código 2).

## Salida

- **Texto** (por defecto): una línea por archivo y un resumen; colores solo si stdout es un TTY y no hay `NO_COLOR`.
- **`--json`**: stdout es **NDJSON**, un objeto por línea y nada más; los mensajes humanos y errores de uso van a stderr.
  - `info` → una línea por `InfoImagen`.
  - `procesar` → una línea por `ResultadoArchivo` (en orden de finalización) y una última `{"fin": true, "ok", "omitidos", "fallidos", "bytes_antes", "bytes_despues", "dry_run"}` (mismos campos que el evento `lote:fin`, sin `id_lote`).

## Códigos de salida

| Código | Significado |
|---|---|
| 0 | Todo correcto (incluye `ya_optimizado` y `omitido`) |
| 1 | Al menos un archivo falló (los demás se procesan igualmente) |
| 2 | Uso inválido: argumentos, rangos, ninguna ruta válida, o menú sin TTY |

## Menú interactivo

Solo se abre si stdin **y** stdout son un TTY. Sin TTY nunca pregunta: sale con código 2 y un mensaje a stderr (un agente no se queda bloqueado). Preguntas, en orden: imagen o carpeta (y recursivo) → formato → calidad o sin pérdida → ¿redimensionar? modo y valores → carpeta de salida y sufijo → resumen → confirmar. Al terminar imprime el **comando equivalente** completo.
