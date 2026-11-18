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

---

## Data URL

Una **data URL** mete el contenido de un fichero dentro de la propia cadena de texto, con esta forma:

```
data:[tipo MIME][;base64],<datos>
```

Ejemplo de una miniatura de 1 píxel (los datos reales son mucho más largos):

```js
const img = document.createElement('img');
img.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
```

En este proyecto la usa el comando `miniatura` (ver [D-014](decisiones.md#d-014--miniaturas-como-data-url-generadas-en-rust)):

- **Rust** lee la imagen original, la reduce y la codifica en base64.
- **La interfaz** recibe una cadena y la pone en `src` de un `<img>`. No necesita permisos de disco ni conoce la ruta real del fichero.

Coste y límites, en resumen:

- El base64 ocupa un **33 % más** que los bytes originales.
- La cadena viaja por IPC y vive en memoria mientras la imagen esté en el DOM. Por eso las miniaturas son pequeñas.
- Las imágenes con `data:` requieren `img-src` con `data:` en la CSP. En `tauri.conf.json` ya está (`img-src 'self' data:`).

---

## Carga perezosa con IntersectionObserver

La **carga perezosa** (lazy loading) pide algo solo cuando hace falta. En una lista de cien fotos, pedir cien miniaturas a la vez desperdicia tiempo y memoria: el usuario solo ve unas pocas filas.

`IntersectionObserver` es la API del navegador que avisa **cuando un elemento entra o sale de la pantalla** (o de un contenedor con desplazamiento), sin tener que escuchar el evento de scroll ni calcular posiciones a mano.

```js
const observador = new IntersectionObserver((entradas) => {
  for (const entrada of entradas) {
    if (!entrada.isIntersecting) continue;     // solo cuando la fila se ve
    observador.unobserve(entrada.target);      // una sola vez por fila
    pedirMiniatura(entrada.target);            // ilustrativo: llama a invoke('miniatura', ...)
  }
}, { rootMargin: '200px' });                   // empieza un poco antes de que aparezca

for (const fila of filas) observador.observe(fila);
```

Puntos a recordar:

- `rootMargin` adelanta la carga: la miniatura está lista cuando la fila llega a la vista.
- Al pedir una vez y dejar de observar (`unobserve`), no se repiten llamadas al hacer scroll.
- Si se quita una fila de la lista, hay que llamar a `disconnect` o `unobserve` para no retener el elemento.

**Estado en el proyecto:** todavía no hay `IntersectionObserver` en `src/`. Está previsto para la lista de miniaturas (ver [D-014](decisiones.md#d-014--miniaturas-como-data-url-generadas-en-rust)) y la lista actual pinta todas las filas a la vez.

---

## Focus trap en modales

Un **modal** es un diálogo que bloquea el resto de la página hasta que se cierra. Para que sea usable con teclado, el **foco** (el elemento que recibe las pulsaciones) debe quedarse **dentro** del diálogo mientras está abierto. Ese es el *focus trap*.

Lo que hace un focus trap:

1. Al abrir, mueve el foco al primer elemento interactivo del diálogo (o al que corresponda).
2. Con **Tab** y **Shift+Tab**, recorre solo los elementos del diálogo; al salir por el final vuelve al principio y viceversa.
3. Con **Escape**, cierra el diálogo.
4. Al cerrar, devuelve el foco al elemento que lo abrió. Sin este paso, quien usa teclado pierde su posición en la página.

Esquema mínimo, ilustrativo:

```js
function atrapar(dialogo) {
  const focusables = dialogo.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
  const primero = focusables[0];
  const ultimo = focusables[focusables.length - 1];
  dialogo.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
    else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  });
  primero?.focus();
}
```

El elemento `<dialog>` con `showModal()` ya hace parte de este trabajo en los navegadores modernos (bloquea el resto y gestiona el foco). Conviene usarlo antes que escribir el código a mano, y comprobar con teclado que el foco no escapa.

**Estado en el proyecto:** no hay modales en `src/index.html` ni en `src/app.js`. Los diálogos del sistema (elegir archivos y carpeta) los muestra el propio sistema operativo a través del plugin `dialog` y no entran en este caso. El focus trap se aplicará si aparece un diálogo propio.

---

## Bomba de descompresión

Una **bomba de descompresión** es un fichero pequeño que, al decodificarse, ocupa muchísima memoria. Funciona porque los formatos comprimidos reducen mucho las zonas uniformes: un PNG de un color liso ocupa casi nada en disco, pero al decodificarse cada píxel necesita sus bytes.

El cálculo que hay que hacer es **antes** de decodificar:

```
memoria ≈ ancho × alto × bytes_por_píxel
30 000 × 30 000 × 4 (RGBA) = 3.600.000.000 bytes ≈ 3,6 GB
```

Ese tamaño sale de la **cabecera** de la imagen, que se lee en unos pocos bytes. Por eso la defensa habitual es:

1. Leer solo las dimensiones (lo hace `info` con el crate `image`).
2. Rechazar lo que supere un tope (en este proyecto, 100 megapíxeles; ver [D-017](decisiones.md#d-017--tope-de-100-megapíxeles-y-solo-archivos-normales)).
3. Solo después decodificar.

Ojo con dos errores habituales:

- **Limitar por el tamaño del fichero** no basta: un fichero de pocos KB puede declarar muchos píxeles.
- **Confiar en la cabecera sin más**: el número de la cabecera es lo que dice el archivo, no lo que de verdad contiene. Por eso conviene que el decodificador también tenga un límite de memoria (el crate `image` aplica 512 MiB por defecto en `ImageReader::decode`).

En este proyecto, el hallazgo 1 de [D-016](decisiones.md#d-016--auditoría-de-seguridad-del-2026-11-11) es justo esto: la compresión decodifica sin tope todavía.

---

## TOCTOU, noclobber y escritura atómica

**TOCTOU** (*time of check to time of use*) es una carrera: se comprueba algo, se espera, y se usa el resultado cuando ya ha cambiado.

Ejemplo del proyecto. Se mira el destino (`¿existe foto_min.jpg?`) y después se escribe. Entre las dos cosas, otro proceso puede crear ese archivo (o un enlace simbólico que apunte a `~/.bashrc`). Si el código escribe a ciegas, pisa el fichero ajeno.

Tres técnicas que lo evitan:

1. **Escritura atómica:** se escribe en un fichero temporal en la **misma carpeta** y, al final, se publica con un solo paso. Nadie ve un archivo a medias. La misma carpeta hace que el paso sea un renombrado dentro del mismo sistema de ficheros.
2. **Noclobber** (no pisar): publicar **fallando si el nombre ya existe**, en lugar de comprobarlo antes. Así no hay ventana entre comprobar y escribir.
3. **Enlaces simbólicos:** con noclobber, un enlace que ya esté en el destino hace fallar la publicación; no se sigue ni se sobrescribe.

En el código (`src-tauri/src/trabajo.rs`):

```rust
// Publica el temporal solo si el destino no existe.
match temporal.persist_noclobber(&candidato) {
    Ok(_) => break,
    Err(e) if e.error.kind() == std::io::ErrorKind::AlreadyExists => { /* prueba _1, _2... */ }
    Err(e) => return Err(error_io(e)),
}
```

Qué hace `tempfile` 3.23.0 por debajo, en Linux: usa `renameat2` con `RENAME_NOREPLACE`, que falla si el nombre existe. Si el kernel o el sistema de ficheros no lo soportan, usa `hard_link` (que también falla si el nombre existe) y después borra el temporal. Esto está en `file/imp/unix.rs` de la dependencia.

El caso `si_existe: "sobrescribir"` usa `persist` (renombrado sin comprobación). Es **a propósito**: el usuario lo pide de forma explícita (D-006).

Un límite que conviene conocer: `info` y el procesado abren el fichero **dos veces**. Entre una lectura y otra, el archivo puede cambiar. El efecto aquí es que las dimensiones leídas no coinciden con los bytes procesados, no una corrupción de memoria, porque libcaesium vuelve a validar los datos.

---

## Por qué un webview es frontera de confianza

Tauri ejecuta la interfaz (HTML, CSS y JS) en un **webview**, un navegador empotrado. El código Rust y ese JS son procesos del mismo programa, pero **no tienen la misma confianza**:

- El JS **llama** a Rust con `invoke`. Cualquier código que se ejecute en el webview puede llamar a cualquier comando y pasarle cualquier argumento.
- Por tanto, Rust **no puede confiar en lo que le llega**: valida rangos (`Ajustes::validar`), formatos (por contenido) y destinos. Es el criterio de D-005.
- La CSP reduce la probabilidad de que alguien meta código en el webview: `script-src 'self'` impide scripts externos y en línea. Pero la CSP **no sustituye** a la validación en Rust.

Lo que el webview sí tiene de confiable en esta app: su contenido se sirve del propio paquete (`frontendDist: ../src`) y no carga nada remoto. Eso hace que el riesgo sea bajo, no nulo. Si un fallo permitiera ejecutar JS ajeno, ese JS podría llamar a los comandos con rutas que el usuario nunca eligió (hallazgo 3 de [D-016](decisiones.md#d-016--auditoría-de-seguridad-del-2026-11-11)).

Regla práctica: **toda entrada que llega por `invoke` se trata como si viniera de un usuario hostil**, aunque la interfaz sea de confianza. Ver el modelo completo en [seguridad.md](seguridad.md).

---

## Workspace Cargo

Un **workspace** es un conjunto de crates de Rust que comparten un único `Cargo.lock` y un directorio de salida (`target/`). Se declara en el `Cargo.toml` de la raíz:

```toml
[workspace]
resolver = "3"
members = ["motor", "src-tauri"]   # cli se añade cuando compile
```

En este proyecto:

- **`motor/`** (`conversor-imagen-motor`): la lógica de compresión, conversión y redimensión, sin Tauri. Sus tipos (`Ajustes`, `InfoImagen`, `ResultadoArchivo`) son los del contrato de `api.md`.
- **`src-tauri/`** (`conversor-imagen`): la app de escritorio. Es una capa fina: traduce comandos de Tauri a llamadas al motor.
- **`cli/`** (previsto): el CLI `conversor-imagen`. Otra capa fina sobre el mismo motor.

Por qué importa: si el motor dependiera de Tauri, el CLI arrastraría GTK y webkit2gtk. Separándolo, cada consumidor compila solo lo que necesita, y `cargo test --workspace` prueba todos los crates desde la raíz.

Un detalle útil: `cargo` ejecuta un comando sobre el workspace entero si se pasa `--workspace`, y sobre un crate concreto con `-p <nombre>`. El nombre es el de `[package]` en su `Cargo.toml`, no el nombre de la carpeta.

```bash
cargo test --workspace                     # todos los crates
cargo test -p conversor-imagen-motor       # solo el motor
```

Decisión asociada: [D-018](decisiones.md#d-018--workspace-cargo-con-el-motor-en-motor-sin-tauri).

---

## optionalDependencies por plataforma

Un paquete de npm puede declarar otros paquetes en `optionalDependencies`. Son dependencias que npm intenta instalar, pero **si fallan no detienen la instalación**. Si además cada una declara en `os` y `cpu` para qué sistema sirve, npm **solo instala la que coincide**.

Así se distribuye un binario Rust sin compilarlo en el equipo del usuario:

```jsonc
// paquete principal (wrapper): no contiene el binario
{
  "name": "@conversor-imagen/cli",
  "bin": { "conversor-imagen": "bin/conversor-imagen.js" },
  "optionalDependencies": {
    "@conversor-imagen/cli-linux-x64": "0.0.0"   // y las demás plataformas
  }
}

// paquete de plataforma: contiene solo el binario de ese sistema
{
  "name": "@conversor-imagen/cli-linux-x64",
  "os": ["linux"],
  "cpu": ["x64"],
  "files": ["bin/"]
}
```

El fichero `bin/conversor-imagen.js` del principal localiza el binario del paquete instalado y lo ejecuta, pasándole los argumentos y la salida. Así `npx @conversor-imagen/cli` y `npm i -g @conversor-imagen/cli` funcionan igual en cada plataforma, sin compilar.

Lo que hay que mantener: una versión del binario por plataforma y las mismas versiones en el principal. Es el coste de no tener Node en el motor. Ver [D-019](decisiones.md#d-019--binario-rust-con-paquete-npm-por-plataforma-no-node-ni-napi).

Nombres según `npm/` (sin publicar). `npm/scripts/preparar-paquete.mjs` fija la misma versión en todos los paquetes y copia el binario de cada target a su paquete de plataforma. El wrapper resuelve el paquete con `require.resolve` y lanza el binario con `spawnSync`.

---

## NDJSON (JSON por líneas)

**NDJSON** («newline-delimited JSON») es un formato en el que cada línea de un fichero o de stdout es un objeto JSON completo, sin comas ni corchetes que los envuelvan. Se llama también JSON Lines.

Un JSON normal sería un único documento:

```json
[
  {"ruta": "a.png", "ok": true},
  {"ruta": "b.png", "ok": false}
]
```

El mismo contenido en NDJSON:

```
{"ruta":"a.png","ok":true}
{"ruta":"b.png","ok":false}
```

¿Por qué lo usa el CLI con `--json`?

- **Streaming:** cada archivo produce su línea al terminar, así que quien lee puede mostrar progreso sin esperar al lote entero. Con un array habría que esperar al `]`.
- **Robustez:** si el proceso se corta a mitad, las líneas ya escritas siguen siendo JSON válido. Un array truncado no se puede parsear.
- **Lectura simple:** un agente o un script lee línea a línea y parsea cada una por separado, sin estado.

Reglas del CLI:

- stdout contiene **solo** NDJSON. Los mensajes humanos y los errores de uso van a stderr, para que `| jq` o un parser no se rompa.
- Cada `procesar --json` termina con una línea de resumen `{"fin": true, ...}`. Si no aparece, el proceso no llegó al final.
- El orden de las líneas de resultado es el de **finalización**, no el de entrada, porque los archivos se procesan en paralelo.

```bash
conversor-imagen procesar fotos/ --json | jq -c 'select(.ok == false)'   # solo los fallos
```

Ver el uso desde agentes en [agentes.md](agentes.md) y el contrato en [api.md](api.md).
