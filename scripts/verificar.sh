#!/usr/bin/env bash
# Verificación completa del proyecto en un solo comando.
#
#   scripts/verificar.sh            # todos los pasos
#   scripts/verificar.sh --rapido   # sin clippy ni cargo test (formato, frontend, CLI y humo)
#   scripts/verificar.sh --visual   # además, prueba visual de la app en una pantalla virtual
#                                   # (local; necesita sway, grim, python3-gobject y AT-SPI)
#
# Imprime OK/FALLO por paso y un resumen final pensado para pegarlo como
# prueba en una revisión. Cada paso guarda su salida completa en un log;
# si falla, se muestran sus últimas líneas. Sale con código 1 si algo falla.
# No modifica el repositorio: la prueba de humo trabaja en una carpeta temporal.

set -uo pipefail

RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$RAIZ" || exit 1

RAPIDO=0
VISUAL=0
for argumento in "$@"; do
  case "$argumento" in
    --rapido) RAPIDO=1 ;;
    --visual) VISUAL=1 ;;
    -h | --help)
      sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Argumento desconocido: $argumento" >&2
      exit 2
      ;;
  esac
done

TEMPORAL="$(mktemp -d -t verificar-conversor.XXXXXX)"
LOGS="$TEMPORAL/logs"
mkdir -p "$LOGS"
# Se conservan los logs y las capturas (son la prueba); se borran las copias de
# imágenes y la configuración temporal de la app.
trap 'rm -rf "$TEMPORAL/humo" "$TEMPORAL/visual/fotos" "$TEMPORAL/visual/xdg"' EXIT
FIXTURES="$RAIZ/src-tauri/tests/fixtures"
CLI="$RAIZ/target/debug/conversor-imagen"
APP="$RAIZ/target/debug/conversor-imagen-app"

# En la CI de un PR el checkout está en HEAD separado: usa el nombre de la rama.
RAMA="${GITHUB_HEAD_REF:-$(git rev-parse --abbrev-ref HEAD)}"

RESULTADOS=()
FALLOS=0
INICIO_TOTAL=$SECONDS

ESTADO_PASO=""

# paso <id> <descripción> <comando...>
# El comando NO va dentro de un `if`: bash desactiva `set -e` en todo lo que
# corre como condición, incluidas las funciones y subshells que llama, y humo()
# depende de `set -e` (ver docs/correcciones.md, 2026-12-07).
paso() {
  local id="$1" descripcion="$2"
  shift 2
  local log="$LOGS/$id.log" inicio=$SECONDS
  printf '%-10s %s ... ' "$id" "$descripcion"
  "$@" >"$log" 2>&1
  local codigo=$?
  local estado="OK"
  if ((codigo != 0)); then
    estado="FALLO"
    FALLOS=$((FALLOS + 1))
  fi
  ESTADO_PASO=$estado
  local duracion=$((SECONDS - inicio))
  printf '%s (%ss)\n' "$estado" "$duracion"
  if [[ $estado == FALLO ]]; then
    tail -n 25 "$log" | sed 's/^/    | /'
  fi
  RESULTADOS+=("$(printf '%-6s %-10s %s (%ss)' "$estado" "$id" "$descripcion" "$duracion")")
}

# fallo_sin_ejecutar <id> <descripción> <motivo>: cuenta como fallo.
fallo_sin_ejecutar() {
  printf '%-10s %s ... FALLO (%s)\n' "$1" "$2" "$3"
  RESULTADOS+=("$(printf '%-6s %-10s %s (%s)' "FALLO" "$1" "$2" "$3")")
  FALLOS=$((FALLOS + 1))
}

# Node < 22.12 no detecta solo que los .js de src/ son ESM (no hay package.json).
frontend() {
  local version
  version="$(node -p 'process.versions.node')" || return 1
  if ! node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=12)?0:1)'; then
    echo "Node $version es demasiado antiguo: hace falta Node >= 22.12 (ESM sin package.json)."
    return 1
  fi
  # Archivos explícitos: con una carpeta, Node 24 intenta cargarla como módulo
  # y falla (Node 26 sí la recorre). Ver docs/correcciones.md, 2026-12-07.
  node --test tests-frontend/*.test.js
}

omitir() {
  printf '%-10s %s ... OMITIDO (%s)\n' "$1" "$2" "$3"
  RESULTADOS+=("$(printf '%-6s %-10s %s (%s)' "OMIT" "$1" "$2" "$3")")
}

# --- Prueba de humo del CLI -------------------------------------------------
# Comprueba con el binario real: info, conversión, compresión, que la salida
# existe y tiene el formato pedido, que el original no cambia (regla: nunca se
# sobrescribe sin --si-existe sobrescribir) y que relanzar con «omitir» no es
# fallo (D-021).
# Va entre paréntesis (subshell) a propósito: así el `cd` y el `set -e` no se
# escapan al resto del script (ver docs/correcciones.md, 2026-12-06).
humo() (
  set -e
  local dir="$TEMPORAL/humo"
  mkdir -p "$dir/fotos" "$dir/out"
  cp "$FIXTURES/muestra.jpg" "$FIXTURES/muestra.png" "$dir/fotos/"
  cd "$dir"
  local huellas
  huellas="$(sha256sum fotos/*)"

  echo "· info --json"
  local lineas
  lineas="$("$CLI" info fotos --json | wc -l)"
  [[ $lineas -eq 2 ]] || { echo "info devolvió $lineas líneas (esperaba 2)"; return 1; }

  echo "· convertir PNG → WebP en carpeta de salida"
  "$CLI" procesar fotos/muestra.png --formato webp --carpeta out --json
  [[ -s out/muestra_min.webp ]] || { echo "falta out/muestra_min.webp"; return 1; }
  "$CLI" info out/muestra_min.webp --json | grep -q '"formato":"webp"' \
    || { echo "la salida no es WebP"; return 1; }

  echo "· comprimir JPEG junto al original (sufijo por defecto)"
  "$CLI" procesar fotos/muestra.jpg --calidad 60 --json
  [[ -s fotos/muestra_min.jpg ]] || { echo "falta fotos/muestra_min.jpg"; return 1; }

  echo "· relanzar con --si-existe omitir: código 0 y 1 omitido"
  local resumen
  resumen="$("$CLI" procesar fotos/muestra.png --formato webp --carpeta out --si-existe omitir --json | tail -n 1)"
  echo "$resumen"
  grep -q '"omitidos":1' <<<"$resumen" || { echo "no contó el omitido"; return 1; }
  grep -q '"fallidos":0' <<<"$resumen" || { echo "omitir contó como fallo"; return 1; }

  echo "· originales intactos"
  sha256sum -c <<<"$huellas"
)

# --- Prueba visual de la app -------------------------------------------------
# Arranca un sway headless (pantalla virtual propia, no la del usuario), lanza en
# él la app recién compilada y la maneja por accesibilidad con
# scripts/verificar_visual.py. Las capturas quedan en $TEMPORAL/visual/capturas.
# Pide a sway que termine; si en 10 s no lo hace, lo mata. Nunca se queda esperando.
parar_sway() {
  kill "$SWAY_PID" 2>/dev/null || return 0
  for _ in $(seq 50); do kill -0 "$SWAY_PID" 2>/dev/null || return 0; sleep 0.2; done
  kill -9 "$SWAY_PID" 2>/dev/null || true
}

visual() (
  set -e
  local dir="$TEMPORAL/visual"
  mkdir -p "$dir/fotos" "$dir/capturas" "$dir/sway"
  cp "$FIXTURES/muestra.jpg" "$FIXTURES/muestra.png" "$dir/fotos/"
  for herramienta in sway grim python3; do
    command -v "$herramienta" >/dev/null || { echo "falta $herramienta"; return 1; }
  done
  python3 -c 'import gi; gi.require_version("Atspi", "2.0")' \
    || { echo "falta python3-gobject con Atspi"; return 1; }
  cat >"$dir/sway/config" <<CONFIG
output HEADLESS-1 resolution 1280x900
default_border none
exec sh -c 'echo "\$WAYLAND_DISPLAY" > "$dir/sway/display"'
CONFIG
  env -u WAYLAND_DISPLAY -u DISPLAY -u SWAYSOCK -u HYPRLAND_INSTANCE_SIGNATURE \
    WLR_BACKENDS=headless WLR_LIBINPUT_NO_DEVICES=1 WLR_RENDERER=pixman \
    sway -c "$dir/sway/config" >"$dir/sway/sway.log" 2>&1 &
  SWAY_PID=$! # global de la subshell: el trap corre cuando ya no hay variables locales
  trap 'parar_sway' EXIT
  for _ in $(seq 50); do [[ -s $dir/sway/display ]] && break; sleep 0.2; done
  [[ -s $dir/sway/display ]] || { echo "sway headless no arrancó"; cat "$dir/sway/sway.log"; return 1; }
  WAYLAND_DISPLAY="$(cat "$dir/sway/display")" python3 -I "$RAIZ/scripts/verificar_visual.py" "$APP" "$dir"
)

echo "Verificación de conversor de imagen"
echo "Rama: $RAMA · commit: $(git rev-parse --short HEAD)$( [[ -n $(git status --porcelain) ]] && echo ' (+ cambios sin commit)')"
echo

paso fmt "cargo fmt --check" cargo fmt --all --check
if ((RAPIDO)); then
  omitir clippy "cargo clippy -D warnings" "--rapido"
  omitir test "cargo test --workspace" "--rapido"
else
  paso clippy "cargo clippy -D warnings" cargo clippy --workspace --all-targets -- -D warnings
  paso test "cargo test --workspace" cargo test --workspace
fi
paso frontend "node --test tests-frontend" frontend
paso cli "cargo build CLI" cargo build -p conversor-imagen-cli
# Si el build falla no se prueba un binario viejo que pudiera quedar en target/.
if [[ $ESTADO_PASO != OK ]]; then
  fallo_sin_ejecutar humo "prueba de humo del CLI" "no se ejecuta: falló el build"
elif [[ ! -x $CLI ]]; then
  fallo_sin_ejecutar humo "prueba de humo del CLI" "no hay binario en $CLI"
else
  paso humo "prueba de humo del CLI" humo
fi
if ((VISUAL)); then
  paso app-build "cargo build app" cargo build -p conversor-imagen --bin conversor-imagen-app
  if [[ $ESTADO_PASO != OK ]]; then
    fallo_sin_ejecutar app "app Tauri en pantalla virtual" "no se ejecuta: falló el build"
  else
    paso app "app Tauri en pantalla virtual" visual
    [[ -d $TEMPORAL/visual/capturas ]] && echo "           capturas: $TEMPORAL/visual/capturas"
  fi
else
  omitir app "app Tauri en pantalla" "usa --visual (local, necesita sway)"
fi

echo
echo "===== RESUMEN ====="
echo "Fecha: $(date '+%Y-%m-%d %H:%M') · rama $RAMA · commit $(git rev-parse --short HEAD)"
printf '%s\n' "${RESULTADOS[@]}"
echo "Tiempo total: $((SECONDS - INICIO_TOTAL))s · logs: $LOGS"
if ((FALLOS)); then
  echo "RESULTADO: FALLO ($FALLOS paso(s))"
  exit 1
fi
echo "RESULTADO: OK"
