# Conceptos

Explicaciones breves, con ejemplo, de las piezas que usa la app. Para el flujo completo ver [README-aprendizaje.md](README-aprendizaje.md); para el contrato exacto ver [api.md](api.md).

> Los fragmentos de código son **ilustrativos**. El código real se escribirá en `src-tauri/` y `src/` en sus ramas; cuando haya diferencias, manda el código y se actualiza esta guía.

---

## Tauri 2 en una frase

Tauri empaqueta una **interfaz web** (HTML/CSS/JS) dentro de una ventana nativa del sistema y da a esa interfaz un canal para llamar a **código Rust**. El proceso tiene dos lados:

- **Lado Rust** (`src-tauri/`): lógica, acceso a ficheros, compresión.
- **Lado web** (`src/`): pantalla, eventos del usuario, estado visible.

Ambos se comunican por mensajes. No comparten memoria: todo lo que pasa de un lado a otro se serializa (JSON).

---

## Comandos Tauri

Un **comando** es una función Rust marcada para que la interfaz pueda llamarla.

```rust
// src-tauri/src/lib.rs (ilustrativo)
#[tauri::command]
fn leer_info(rutas: Vec<String>) -> Vec<InfoImagen> {
    // Devuelve la info de cada ruta válida; las no válidas se omiten (no lanza).
    rutas.iter().filter_map(|r| info_de(r)).collect()
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![leer_info])   // registrar el comando
        .run(tauri::generate_context!())
        .expect("error al arrancar la app");
}
```

Puntos clave:

- `#[tauri::command]` convierte la función en un punto de entrada. Los argumentos y el valor de retorno se convierten de/a JSON automáticamente.
- `generate_handler!` es la **lista blanca**: lo que no se registra no se puede llamar desde la web.
- Un comando puede devolver `Result<T, String>`. Si devuelve `Err`, la interfaz recibe un rechazo con ese string. Por eso el contrato pide mensajes **en español y aptos para mostrar**.

Mapeado en este proyecto: los comandos Tauri son "una capa fina" que llama a `trabajo.rs`. La lógica no vive en la función del comando, sino en el motor, para poder probarla sin levantar la ventana.

---

## `invoke` y `listen`

Son las dos formas de comunicación desde la web:

| Dirección | Mecanismo | Uso en la app |
|---|---|---|
| Web → Rust (pregunta, espera respuesta) | `invoke(nombre, argumentos)` → Promesa | `leer_info`, `procesar_lote`, `guardar_ajustes` |
| Rust → Web (aviso, sin respuesta) | evento con `listen(nombre, callback)` | `lote:progreso`, `lote:fin` |

Ejemplo de uso desde la web:

```js
// src/api.js (ilustrativo)
const { invoke } = window.__TAURI__.core;   // ver nota abajo
const { listen } = window.__TAURI__.event;

export const leerInfo = (rutas) => invoke('leer_info', { rutas });

export const alProgresar = (callback) =>
  listen('lote:progreso', (evento) => callback(evento.payload));
```

Y desde Rust, el motor emite el evento mientras procesa:

```rust
// ilustrativo: un evento por archivo terminado
app.emit("lote:progreso", ProgresoLote { id_lote, hechos, total, resultado })?;
```

Por qué **eventos** para el progreso: `procesar_lote` solo responde al final, cuando todo el lote ha terminado. Para mostrar progreso archivo a archivo, el motor emite un evento por cada archivo y la interfaz se suscribe antes de lanzar el lote.

> **Nota sobre el acceso a la API:** si `tauri.conf.json` tiene `withGlobalTauri` activado, Tauri expone `window.__TAURI__` y se puede usar sin paquetes npm ni build, que es lo que pide la app. La rama Frontend debe confirmar esa opción; si no se activa, la alternativa es importar `@tauri-apps/api` con un bundler. En ambos casos, solo `src/api.js` conoce esa diferencia.

---

## Capabilities

Tauri 2 separa **qué puede hacer el código** de **qué puede pedir la web**. Una *capability* es un fichero JSON en `src-tauri/capabilities/` que dice qué ventana tiene qué permisos.

```json
{
  "identifier": "default",
  "description": "Permisos de la ventana principal",
  "windows": ["main"],
  "permissions": ["core:default"]
}
```

Qué significa:

- `windows`: a qué ventanas se aplica (aquí, la ventana `main`).
- `permissions`: qué API de Tauri puede usar la web. `core:default` cubre lo básico (incluido `invoke`/`listen`).
- Los **comandos propios de la app** (los de `generate_handler!`) se pueden llamar sin declararlos en capabilities.
- Los **plugins** (diálogo para elegir carpeta, sistema de ficheros, etc.) **sí** necesitan su permiso. Si la web llama a un plugin sin permiso, la llamada se rechaza.

Regla práctica para el proyecto: si añades un plugin, añade su permiso en la capability en el mismo cambio. Si falla una llamada sin mensaje claro, revisa primero esta lista.

---

## libcaesium: CSParameters

`libcaesium` es el crate que hace la compresión. Su configuración se pasa en una estructura llamada **`CSParameters`**: describe cómo comprimir (qué formato, calidad, si conservar metadatos, etc.).

En este proyecto la traducción está en `trabajo.rs`:

```
Ajustes (lo que elige el usuario, validado)
    │  trabajo.rs: traducción
    ▼
CSParameters (lo que entiende libcaesium)
    │
    ▼
compresión del archivo → ResultadoArchivo (peso antes/después, error si lo hay)
```

Ejemplo conceptual (no son los nombres de campo reales):

```rust
// ilustrativo: "calidad 80" del usuario se convierte en la configuración de la librería
fn a_parametros(ajustes: &Ajustes) -> CSParameters {
    // 1. calidad 1..100 → parámetro de calidad del formato
    // 2. sin_perdida = true → desactiva la calidad y usa compresión sin pérdida
    // 3. formato "original" → se mantiene el de entrada
    // Los nombres exactos de campos y tipos se comprueban en docs.rs del crate
    // en el momento de implementar.
    todo!()
}
```

Puntos a recordar:

- **Sin AVIF.** La librería no lo soporta; el contrato no lo ofrece.
- **Calidad en PNG.** En PNG la calidad se traduce a cuantización de color (menos colores, menos peso), no a un parámetro de calidad como en JPEG. Por eso el contrato dice "en PNG se mapea a la cuantización".
- **Traducir en un solo sitio.** Toda la conversión `Ajustes → CSParameters` vive en `trabajo.rs`. Así, si la librería cambia, se toca un fichero.

Para entender el lote en paralelo: `trabajo.rs` usa **`rayon`**, que reparte los archivos entre los núcleos del procesador. Cada archivo es independiente, así que no hace falta sincronizar la compresión; solo el progreso se sincroniza, y la forma más sencilla es emitir un evento por archivo terminado.

---

## Por qué un contrato de API

Un **contrato** es la especificación escrita de lo que se intercambian motor e interfaz: nombres de comandos, tipos de argumentos y resultados, eventos y reglas. En este proyecto es [api.md](api.md).

Por qué compensa escribirlo primero:

1. **Dos personas (o agentes) pueden trabajar a la vez.** El motor se construye contra `api.md` y la interfaz contra `api.md`. Nadie espera a que el otro termine.
2. **Se detectan malentendidos pronto.** Si la interfaz espera `ruta` y el motor devuelve `path`, el choque aparece en la especificación, no en la app.
3. **Permite cambiar una parte sin tocar la otra.** Para pasar a React, la interfaz se reemplaza, pero el contrato sigue valiendo.
4. **Sirve como documentación.** Es la referencia que se consulta al depurar.

Regla del proyecto: **cualquier cambio de interfaz se escribe primero en `api.md`** y después se implementa a ambos lados.

Ejemplo de contrato (extracto de [api.md](api.md)):

```jsonc
// Ajustes: lo que la interfaz envía al motor
{ "formato": "webp", "calidad": 80, "sin_perdida": false, "si_existe": "renombrar" }
```

Si el motor recibe `calidad: 0`, debe **rechazarlo** (la regla "valida rangos en Rust" del contrato). La interfaz puede validar antes para dar mejor respuesta, pero el motor siempre valida.

---

## WebGL2 y SDF

Dos técnicas de la interfaz: la barra de metal líquido y el titular que se funde. Las dos se apoyan en el mismo shader (`src/fluido.frag.glsl`).

### WebGL2

WebGL2 es la API de gráficos del navegador (basada en OpenGL ES 3.0) que permite dibujar en un `<canvas>` con la tarjeta gráfica. El código no pinta píxel a píxel en JavaScript: escribe un **shader**, un programa pequeño que la GPU ejecuta en paralelo para cada píxel.

En este proyecto:

- El **fragment shader** decide el color de cada píxel. Recibe valores fijos llamados **uniforms** (tiempo, progreso, modo) desde JavaScript.
- Un solo shader sirve a dos componentes; un uniform decide si dibuja la barra o el titular.

```js
// ilustrativo: el JS fija un uniform y la GPU dibuja el fotograma
gl.uniform1f(uProgreso, 0.42); // 0..1
gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
```

Si el navegador no tiene WebGL2, `canvas.getContext('webgl2')` devuelve `null`. El código detecta ese caso y usa la versión en CSS, así que la barra sigue funcionando sin efectos.

### SDF (campo de distancia con signo)

Una imagen normal guarda colores. Un **SDF** guarda, en cada píxel, **a qué distancia está del borde de la letra**, con signo: positivo dentro y negativo fuera (aquí se codifica en el rango 0..1 con 0,5 en el borde).

Por qué sirve para el titular:

- Como el valor varía de forma suave, el shader puede **mezclar** dos palabras: un píxel con valor intermedio queda a medio camino entre las dos letras (el *morph*).
- Se puede **engordar o deformar** el trazo cambiando el umbral (a qué valor se considera «dentro»), sin perder nitidez a cualquier tamaño. Una imagen escalada se pixela; un SDF no.

```
valor 0.5  → justo en el borde de la letra
valor > 0.5 → dentro de la letra
valor < 0.5 → fuera
```

En el código, `src/sdf.js` genera el campo a partir del texto (con el algoritmo de Felzenszwalb, el mismo de la librería tiny-sdf) y deja un margen alrededor del texto para guardar la información de «fuera».

Para aprender a reproducirlo: primero dibuja un círculo en un SDF y comprueba que el valor 0,5 cae en el borde; después mezcla dos SDF con `mix(a, b, morph)` y observa cómo se funden.

Relacionado: [decisiones D-012](decisiones.md#d-012--estilo-de-sitio-cli-en-dos-fases).
