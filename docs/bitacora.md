# Bitácora

Cronología del proyecto: qué se ha hecho, en qué orden y por qué. Las entradas nuevas van al final, con fecha y hora. No se reescriben entradas antiguas; si algo cambió, se anota en una entrada nueva.

Documentos relacionados: [README-aprendizaje.md](README-aprendizaje.md), [decisiones.md](decisiones.md), [conceptos.md](conceptos.md), [api.md](api.md).

---

## 2026-11-09 20:34 · Commit base

- **Qué:** commit `02000da` "Base del proyecto: contrato de API y CLAUDE.md" en `main`.
- **Contiene:** `CLAUDE.md` (guía del proyecto y del flujo con Orca) y `docs/api.md` (contrato entre motor e interfaz).
- **Por qué:** fijar primero la forma de los datos y las instrucciones, para que motor e interfaz puedan avanzar en paralelo sin esperarse. Ver [D-008](decisiones.md#d-008--contrato-de-api-antes-del-código).

## 2026-11-09 20:37 · Worktree de documentación

- **Qué:** se crea el worktree `Documentacion` (rama `Documentacion`) desde `02000da`.
- **Por qué:** la documentación de aprendizaje se escribe en una rama propia, sin tocar el contrato ni `CLAUDE.md` (los mantiene el coordinador).
- **Alcance de esta rama:** solo ficheros nuevos en `docs/`: `README-aprendizaje.md`, `decisiones.md`, `conceptos.md` y `bitacora.md`.

## 2026-11-09 20:43 · Commit `312e21c` en Motor y Frontend: `leer_tema_omarchy`

- **Qué:** commit `312e21c` "api: leer_tema_omarchy", que añade una fila a la tabla de comandos de `api.md`: `leer_tema_omarchy`, que devuelve el tema de Omarchy (nombre, modo claro/oscuro y colores) o `null` fuera de Omarchy.
- **Dónde:** el commit está en las ramas **Motor** y **Frontend**. Todavía **no está en `main`** ni en la rama `Documentacion`, donde `api.md` sigue sin esa fila.
- **Por qué:** la app debe seguir el tema de Omarchy. Se decidió reconsultar el tema al recuperar el foco en lugar de vigilar el fichero; ver [D-009](decisiones.md#d-009--tema-de-omarchy-se-reconsulta-al-recuperar-el-foco-sin-watcher).

## Estado de las ramas Motor y Frontend (lectura, en esta entrada)

Lo que hay en cada rama en el momento de esta entrada. Todo es **trabajo en curso**: hay ficheros sin commitear, no hay commits de implementación todavía y no se ha compilado ni probado nada.

**Motor (`src-tauri/`), sin commitear:**

- `build.rs`, `Cargo.toml`, `tauri.conf.json`, `icons/`, `capabilities/`, `src/`, `tests/`.
- Estructura de un proyecto Tauri 2 con carpeta de pruebas. No se ha leído el contenido de cada fichero en esta entrada.

**Frontend (`src/`, `tests-frontend/`), sin commitear:**

- `src/api.js`, `src/omarchy.js`, `src/tema.js`, `src/tema-puro.js`, `src/nucleo/`, `src/assets/`.
- `tests-frontend/nucleo.test.js`.
- La carpeta `tests-frontend/` sugiere que la lógica pura (núcleo) se prueba aparte del DOM, tal como pide CLAUDE.md.

**Pendiente de verificar:** que el motor compile (`cargo build`), que `cargo test` pase, y que la interfaz arranque con `cargo tauri dev`. Ninguno de estos comandos se ha ejecutado desde esta rama de documentación.

## Pendiente de la bitácora

- Entrada final cuando Motor y Frontend tengan sus commits finales. Hasta entonces, esta bitácora se queda en el estado descrito arriba.
- Actualizar [api.md](api.md) en `main` con `leer_tema_omarchy`, o confirmar que el coordinador lo hará al fusionar. Lo decide el coordinador, no esta rama.
