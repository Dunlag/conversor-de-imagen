# Modelo de amenazas

Resumen de una página: qué protege la app, en qué confía y qué le falta. Estado a **2026-11-11**, según la lectura del código de `main`. Las decisiones están en [decisiones.md](decisiones.md) (D-016 y D-017) y las explicaciones en [conceptos.md](conceptos.md).

## Qué se protege

1. **Los originales del usuario.** Nunca se sobrescriben por defecto, y la publicación no pisa nada que ya exista.
2. **La memoria y la CPU** del equipo: una imagen manipulada no debe agotarlas.
3. **El sistema de ficheros fuera de lo elegido:** la app solo debe escribir donde el usuario indicó.
4. **La configuración** (`ajustes.json`): se valida al leerla y al guardarla.

## Actores y fronteras

| Elemento | ¿De confianza? | Por qué |
|---|---|---|
| Usuario | Sí | Elige archivos y carpetas. No es un atacante. |
| Motor Rust (`src-tauri/`) | Sí | Es el único que toca el disco. Valida todo lo que recibe. |
| Interfaz JS (webview) | **Parcialmente** | Es nuestra, pero cualquier JS que corra en ella puede llamar a los comandos. Ver [conceptos](conceptos.md#por-qué-un-webview-es-frontera-de-confianza). |
| Imágenes de entrada | **No** | Pueden ser manipuladas: cabeceras infladas, formatos mal formados, archivos que no son ficheros. |
| Rutas y argumentos que llegan por `invoke` | **No** | Se tratan como entrada hostil, aunque vengan de la interfaz. |
| Bibliotecas de terceros (`libcaesium`, `image`, `libwebp-sys`, `tauri`) | Sí, con revisión pendiente | Confiamos en su código, pero no hay `cargo audit` todavía. |
| `colors.toml` de Omarchy | **No** (solo se lee) | Solo se aceptan claves `clave = "#hex"`. Un valor raro no puede ejecutar nada. |

## Controles actuales

- **Validación en Rust** de `Ajustes` (rangos, formato, política de existentes, sufijo sin barras, carpeta sin NUL). Ver [D-005](decisiones.md#d-005--validación-de-ajustes-en-el-motor-no-en-la-interfaz).
- **El formato se detecta por contenido**, no por la extensión.
- **Publicación segura:** escritura en un temporal de la misma carpeta, publicada con `persist_noclobber` (no pisa, no sigue enlaces). Ver [conceptos](conceptos.md#toctou-noclobber-y-escritura-atómica).
- **Permisos del original** en la salida (D-010).
- **Miniatura:** el crate `image` aplica un límite de 512 MiB de asignación al decodificar; el lado se limita a 32..1600 px.
- **CSP:** `default-src 'self'`, `script-src 'self'`, `img-src 'self' data:`; no hay contenido remoto.
- **Capacidades mínimas:** `core:default` y `dialog:allow-open`.

## Pendientes

Por orden de prioridad (detalle en [D-016](decisiones.md#d-016--auditoría-de-seguridad-del-2026-11-11)):

1. **Tope de 100 megapíxeles** antes de decodificar, en `info` y en `procesar_archivo` ([D-017](decisiones.md#d-017--tope-de-100-megapíxeles-y-solo-archivos-normales)). Hoy está en el contrato, no en el código.
2. **Solo archivos normales:** rechazar directorios, tuberías y dispositivos antes de abrir. Hoy no se comprueba.
3. **Prueba de memoria** con una cabecera PNG inflada, para confirmar o descartar el riesgo de agotar la memoria.
4. **`cargo audit`** sobre `Cargo.lock`, y comprobar la versión de libwebp embebida.
5. **CSP completa:** añadir `base-uri 'none'` y `form-action 'none'` en `tauri.conf.json` y en `src/index.html`.
6. **Lista de rutas permitidas:** que el motor recuerde las rutas que devolvió el diálogo y rechace el resto. Es el riesgo aceptado del hallazgo 3 de D-016.

## Límites de este documento

Es una revisión de lectura. No hay pruebas de penetración, ni fuzzing, ni medidas de memoria. Lo marcado como «no confirmado» debe tratarse como hipótesis hasta que una prueba lo demuestre.
