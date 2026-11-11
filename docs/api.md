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
  "peso_antes": 4123456, "peso_despues": 512340, "ya_optimizado": false, "error": null }
// ya_optimizado=true: el resultado habría pesado más que el original (mismo formato, sin redimensionar),
// así que NO se escribe nada: ok=true, salida=ruta del original, peso_despues=peso_antes.
// Con cambio de formato o redimensión se entrega siempre el resultado pedido, aunque pese más.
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

Errores: `invoke` rechaza con un string en español, apto para mostrar.

## Eventos (`listen`)

- `lote:progreso` → `{ id_lote, hechos, total, resultado: ResultadoArchivo }` (uno por archivo).
- `lote:fin` → `{ id_lote, ok, fallidos, bytes_antes, bytes_despues, cancelado }`.

## Reglas
- Solo se aceptan rutas a **archivos normales** existentes (no tuberías, dispositivos ni directorios; los enlaces simbólicos a archivos normales sí) con formato soportado (se comprueba por contenido, no por extensión).
- Límite de tamaño decodificado: `ancho × alto` ≤ 100 megapíxeles (`LIMITE_PIXELES`). Por encima, `leer_info` omite la imagen y `procesar_lote`/`miniatura` devuelven error en español («La imagen es demasiado grande (máx. 100 megapíxeles).»). Evita agotar la memoria con archivos manipulados.
- Nunca se sobrescribe el original salvo `si_existe: "sobrescribir"` explícito.
- El motor no confía en el frontend: valida rangos de `Ajustes` en Rust.

## Excepción: diálogo de archivos
`Añadir imágenes` y `Elegir carpeta` usan `window.__TAURI__.dialog.open` (plugin `tauri-plugin-dialog`, permiso `dialog:allow-open`), no un comando propio. Solo se envía al motor lo que el usuario eligió. El arrastrar y soltar usa `onDragDropEvent` de la ventana.
