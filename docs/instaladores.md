# Instaladores

Los genera `.github/workflows/instaladores.yml` en GitHub Actions.

## Cómo se dispara

- **Etiqueta `v*`:** debe ser exactamente `v` + la `version` de `src-tauri/tauri.conf.json` (hoy `v0.1.0`). Crea una release **en borrador** y le adjunta los instaladores. Nada es público hasta que se publica a mano.
- **A mano** (Actions → Instaladores → Run workflow, sobre una rama): no crea release; los instaladores quedan como artefactos del workflow. Útil para probar antes de etiquetar. GitHub solo ofrece el botón cuando el archivo ya está en `main`.

Antes de publicar, comprobar que el borrador tiene los cinco instaladores: si un job falla, los demás siguen y el borrador queda incompleto. «Re-run failed jobs» lo completa.

## Qué genera

| Sistema | Runner | Archivo |
|---|---|---|
| Linux x86_64 | `ubuntu-22.04` | `.AppImage` y `.deb` |
| Windows x86_64 | `windows-latest` | `-setup.exe` (NSIS) |
| macOS Apple Silicon | `macos-latest` | `.dmg` (aarch64) |
| macOS Intel | `macos-15-intel` | `.dmg` (x64) |

Puede que macOS adjunte además un `.app.tar.gz`. El `.exe` suelto (sin instalador) que dejaba el antiguo `windows.yml` ya no se sube.

## Qué no se puede probar desde este PC

Los instaladores de **Windows y macOS** no se pueden compilar ni ejecutar aquí, y el workflow entero solo se comprueba ejecutándolo en GitHub. Hay que instalarlos y abrirlos en esos sistemas antes de publicar.

En un repositorio privado, los minutos de Actions se cobran, y los de Windows y macOS cuestan más que los de Linux.

## Sin firma de código

No hay certificados ni secretos de firma. Quien descargue verá avisos de desarrollador desconocido:

- **Windows (SmartScreen):** «Más información» → «Ejecutar de todas formas».
- **macOS (Gatekeeper):** Ajustes del sistema → Privacidad y seguridad → «Abrir igualmente».

macOS usa una firma *ad-hoc* (`signingIdentity: "-"`), que no identifica a nadie ni quita el aviso; la documentación de Tauri la recomienda para que las descargas en Apple Silicon no aparezcan como «dañadas».

## Fuentes

[tauri-action](https://github.com/tauri-apps/tauri-action) · [Tauri: GitHub](https://v2.tauri.app/distribute/pipelines/github/) · [Tauri: firma en macOS](https://v2.tauri.app/distribute/sign/macos/)
