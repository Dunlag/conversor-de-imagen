# Conversor de imagen: guía de aprendizaje

Esta guía explica qué es la app, por qué está hecha así, cómo replicarla desde cero y cómo comprobar que funciona. Está pensada para que puedas entender cada pieza y reconstruirla sin depender de nadie.

Documentos relacionados:

- [conceptos.md](conceptos.md): explicaciones breves de Tauri, libcaesium y del contrato de API.
- [decisiones.md](decisiones.md): registro de decisiones tomadas, con alternativas y trade-off.
- [bitacora.md](bitacora.md): cronología de lo que se ha hecho y por qué.
- [api.md](api.md): contrato técnico entre el motor Rust y la interfaz. Es la fuente de verdad de los comandos y tipos.

> **Estado del proyecto al escribir esta guía:** solo existe el commit base (contrato `api.md` y `CLAUDE.md`). El motor (`src-tauri/`) y la interfaz (`src/`) están en construcción en sus propias ramas. Lo que aquí se describe como "cómo funciona" es el diseño acordado; lo que aún no existe se indica como tal.

---

## 1. Qué es la app

Una aplicación de escritorio para Linux (pensada para Omarchy/Hyprland) que **comprime, convierte de formato y redimensiona imágenes por lotes**. Replica la funcionalidad de Caesium (el compresor de imágenes de escritorio) en una app propia y pequeña.

Qué hace, en la práctica:

1. Eliges una o varias imágenes (JPEG, PNG, WebP, GIF, TIFF).
2. Eliges los ajustes: calidad, formato de salida, redimensionado, tamaño objetivo, si conservar metadatos EXIF, carpeta de salida.
3. La app procesa todo el lote en paralelo y te va mostrando el progreso.
4. Cada archivo queda con su peso antes y después y el ahorro conseguido.

Límites conocidos:

- **Sin AVIF** en la versión 1: la librería de compresión elegida no lo soporta.
- El **original nunca se sobrescribe** salvo que lo pidas explícitamente (`si_existe: "sobrescribir"`).

---

## 2. Por qué este stack

Resumen de la arquitectura (detalle en [decisiones.md](decisiones.md)):

```
┌──────────────────────────── App de escritorio (Tauri 2) ────────────────────────────┐
│                                                                                     │
│   src/  (interfaz: HTML + CSS + JS vanilla ESM, sin build)                          │
│     │                                                                               │
│     │  solo habla con Rust a través de  src/api.js  (invoke / listen)               │
│     ▼                                                                               │
│   src-tauri/  (motor en Rust)                                                       │
│     comandos Tauri (capa fina)  →  trabajo.rs  →  libcaesium (compresión)          │
│                                     └─ rayon: lote en paralelo                      │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

Las tres piezas clave:

| Pieza | Para qué | Por qué |
|---|---|---|
| **Tauri 2** | Empaqueta la interfaz web y el motor Rust en una app nativa | Reutilizamos la estética web de otro proyecto (`sitio-cli`) y el motor es Rust puro |
| **libcaesium** | Compresión y conversión de imágenes | Crate Rust con licencia Apache-2.0; según CLAUDE.md cubre JPEG, PNG, WebP, GIF y TIFF (sin AVIF) |
| **JS vanilla ESM** | La interfaz, sin framework ni paso de compilación | Cero herramientas que aprender al principio; se puede migrar a React más adelante |

### Alternativas descartadas

El registro de decisiones guarda la elección. Aquí, las alternativas que se han considerado y el motivo general de no tomarlas:

| Alternativa | Qué es | Por qué no (trade-off) |
|---|---|---|
| **egui** | GUI nativa en Rust, modo inmediato | Muy rápida de arrancar, pero la estética de tipo Caesium (tipografías, bordes, temas) hay que construirla a mano; la interfaz web lo resuelve con CSS |
| **iced** | GUI nativa en Rust, modo retenido, estilo Elm | Mismo problema de estética y menos material de referencia para lo que queremos; más código de interfaz |
| **Slint** | GUI nativa con lenguaje de marcado propio | Otro lenguaje que aprender y otra herramienta; la estética también se rehace |
| **libvips** | Librería C de procesado de imagen muy rápida | Añade una dependencia de sistema C y su binding; `libcaesium` ya cubre la compresión de los formatos que necesitamos |
| **Crates sueltos** (`image`, codificadores separados) | Montar la compresión a mano con varias librerías | Hay que replicar la lógica de calidad, cuantización PNG y tamaño objetivo que `libcaesium` ya trae; más código propio que mantener |

> Nota: CLAUDE.md fija Tauri 2 + `libcaesium` como stack, pero no detalla el razonamiento de cada descarte. Lo anterior describe los trade-offs generales de cada tecnología. Si quieres el razonamiento original, debe confirmarlo el coordinador.

### Cómo migrar a React sin tocar el motor

Esta es la razón principal de la arquitectura de dos capas:

- El motor **solo se conoce a sí mismo y al contrato** ([api.md](api.md)).
- La interfaz **solo usa `src/api.js`** para hablar con Rust.

Por tanto, para pasar a React + Vite basta con:

1. Sustituir el contenido de `src/` por la app React.
2. Mantener `src/api.js` (o reescribirlo con la misma firma) para que llame a `invoke` y `listen`.
3. No tocar `src-tauri/`.

La lógica pura (formato de pesos, cálculo de ahorro) vive en módulos sin DOM, así que también se puede reutilizar tal cual.

---

## 3. Estructura del repositorio

```
.
├── CLAUDE.md          # instrucciones para Claude Code (coordinador)
├── docs/
│   ├── api.md         # contrato motor ↔ interfaz (fuente de verdad)
│   ├── README-aprendizaje.md   # este documento
│   ├── conceptos.md
│   ├── decisiones.md
│   └── bitacora.md
├── src-tauri/         # motor Rust (Tauri 2)        → rama Motor
│   └── src/
│       └── trabajo.rs # Ajustes → CSParameters, lote en paralelo, eventos
└── src/               # interfaz JS vanilla ESM      → rama Frontend
    └── api.js         # único punto de contacto con Rust
```

> Hoy solo existen `CLAUDE.md` y `docs/api.md`. El resto se creará en las ramas Motor y Frontend.

---

## 4. Cómo replicar el proyecto desde cero

### 4.1 Herramientas

| Herramienta | Versión | Para qué |
|---|---|---|
| mise | la última | Gestiona versiones de Rust y de `tauri-cli` |
| Rust (`rust@latest`) | ≥ 1.90 | Requisito de `libcaesium` |
| `tauri-cli` | v2 | Comando `cargo tauri` |
| `base-devel` | paquete de Arch | Compilador C y herramientas de build |
| `cmake` | paquete de Arch | `mozjpeg-sys` lo necesita para compilar |
| `nasm` | paquete de Arch | `mozjpeg-sys` lo necesita (`sudo pacman -S nasm`) |

Instalación de Rust y `tauri-cli` con mise (ajusta el nombre de la herramienta si tu configuración difiere):

```bash
mise use rust@latest
cargo install tauri-cli --version "^2"    # aporta el subcomando `cargo tauri`
```

Los paquetes de sistema se instalan con `sudo pacman -S base-devel cmake nasm`. Ese comando pide contraseña: ejecútalo tú en tu terminal.

### 4.2 Orden de trabajo

Sigue este orden; cada paso depende del anterior.

1. **Contrato.** Define los tipos y comandos en [api.md](api.md) *antes* de programar. Motor y frontend se desarrollan contra él.
2. **Esqueleto Tauri 2.** Crea el proyecto con la plantilla oficial de Tauri 2 (la carpeta `src-tauri/` del motor y una carpeta `src/` para la interfaz). Comprueba que arranca con `cargo tauri dev`.
3. **Motor: validación.** Implementa la validación de `Ajustes` en Rust (rangos de calidad, redimensionado, sufijo, `si_existe`). El motor no confía en el frontend.
4. **Motor: traducción a libcaesium.** En `trabajo.rs`, convierte `Ajustes` en `CSParameters` de `libcaesium` y comprime un archivo. Escribe una prueba por caso relevante.
5. **Motor: lote.** Procesa varios archivos en paralelo con `rayon`, emite `lote:progreso` por archivo y `lote:fin` al terminar, y respeta la cancelación.
6. **Motor: comandos Tauri.** Expón `leer_info`, `procesar_lote`, `cancelar_lote`, `leer_ajustes`, `guardar_ajustes` y `leer_tema_omarchy` (este último lee el tema de Omarchy; añadido en un commit posterior de `api.md`) como capa fina sobre `trabajo.rs`, y regístralos en el builder de Tauri.
7. **Capabilities.** Declara en `src-tauri/capabilities/` los permisos que necesita la ventana. Ver [conceptos.md](conceptos.md#capabilities).
8. **Frontend.** Crea `src/api.js` con `invoke` y `listen` y construye la interfaz encima, sin llamar nunca a Tauri directamente desde otros módulos.
9. **Estética.** Tokens de color en `:root`, tipografías Anton e IBM Plex Mono, bordes de 2 px, tema claro/oscuro/Omarchy.
10. **Empaquetado.** `cargo tauri build`.

---

## 5. Cómo comprobar que funciona

### 5.1 Comandos

Desde la raíz del repositorio:

```bash
cargo tauri dev                        # arrancar la app en desarrollo
cargo tauri build                      # empaquetar
```

Desde `src-tauri/` (pruebas y calidad del motor):

```bash
cd src-tauri && cargo test             # todas las pruebas del motor
cd src-tauri && cargo test <nombre>    # una sola prueba
cd src-tauri && cargo clippy           # avisos de código
cd src-tauri && cargo fmt --check      # formato
```

### 5.2 Comprobaciones manuales

Cuando la app arranque, comprueba estos casos a mano:

- [ ] Arrastrar una imagen JPEG y ver su peso, formato y dimensiones.
- [ ] Comprimir con calidad 80 y ver que el peso baja y el original no cambia.
- [ ] Convertir un PNG a WebP y ver el archivo nuevo junto al original (sufijo `_min`).
- [ ] Redimensionar a ancho 1280 y comprobar que la proporción se mantiene.
- [ ] Procesar un lote y ver el progreso archivo a archivo.
- [ ] Cancelar un lote a mitad y ver que los archivos en curso terminan y el resto se omite.
- [ ] Intentar un valor inválido (calidad 0) y ver el mensaje de error en español.
- [ ] Cambiar entre tema claro, oscuro y Omarchy.

### 5.3 Qué significa "funciona"

- Las pruebas del motor pasan (`cargo test`).
- `cargo clippy` y `cargo fmt --check` no dan avisos.
- Los casos manuales de arriba se cumplen.
- El contrato [api.md](api.md) coincide con lo que devuelve el motor y espera la interfaz.

---

## 6. Glosario mínimo

- **Comando (Tauri):** función Rust que la interfaz puede llamar con `invoke`. Ver [conceptos.md](conceptos.md#comandos-tauri).
- **Evento (Tauri):** mensaje que Rust envía a la interfaz con `listen`. Ver [conceptos.md](conceptos.md#invoke-y-listen).
- **Capability:** permiso explícito que concede la ventana para usar comandos de plugins. Ver [conceptos.md](conceptos.md#capabilities).
- **CSParameters:** estructura de configuración de `libcaesium`. Ver [conceptos.md](conceptos.md#libcaesium-csparameters).
- **Contrato:** la especificación compartida entre motor e interfaz. Ver [conceptos.md](conceptos.md#por-qué-un-contrato-de-api).
