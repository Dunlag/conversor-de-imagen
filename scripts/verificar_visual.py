#!/usr/bin/env python3
"""Prueba visual de la app Tauri, sin tocar la pantalla del usuario.

La lanza `scripts/verificar.sh --visual`, que antes arranca un sway headless
(pantalla virtual) y exporta su WAYLAND_DISPLAY. Este script:

1. Arranca la app en esa pantalla, con carpetas de configuración temporales.
2. La maneja por accesibilidad (AT-SPI), sin teclado ni ratón: añade las
   imágenes con el diálogo de archivos, elige WEBP y pulsa COMPRIMIR.
3. Hace capturas con grim en cada paso y comprueba el resultado en disco:
   salidas WebP creadas y originales intactos.

Uso: verificar_visual.py <binario-app> <carpeta-de-trabajo>
La carpeta de trabajo debe tener fotos/ con muestra.png y muestra.jpg.
"""

import hashlib
import os
import subprocess
import sys
import time
import warnings

warnings.filterwarnings("ignore", category=DeprecationWarning)

import gi  # noqa: E402

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi  # noqa: E402


def paso(texto):
    print(f"· {texto}", flush=True)


def fallo(texto):
    raise SystemExit(f"FALLO: {texto}")


def esperar(funcion, segundos, que):
    limite = time.monotonic() + segundos
    while time.monotonic() < limite:
        valor = funcion()
        if valor:
            return valor
        time.sleep(0.25)
    fallo(f"tiempo agotado esperando {que}")


def recorrer(nodo):
    pila = [nodo]
    while pila:
        actual = pila.pop()
        yield actual
        try:
            hijos = [actual.get_child_at_index(i) for i in range(actual.get_child_count())]
        except Exception:
            continue
        pila.extend(reversed([h for h in hijos if h is not None]))


def texto_de(nodo):
    """Nombre accesible o, si no tiene, el texto que muestra (párrafos, etiquetas)."""
    nombre = nodo.get_name() or ""
    if nombre:
        return nombre
    if nodo.get_text_iface() is not None:
        return Atspi.Text.get_text(nodo, 0, -1) or ""
    return ""


def buscar(raiz, rol=None, nombre=None, contiene=None, visible=False):
    for nodo in recorrer(raiz):
        try:
            if rol and nodo.get_role_name() != rol:
                continue
            if visible and not nodo.get_state_set().contains(Atspi.StateType.SHOWING):
                continue
            texto = texto_de(nodo) if contiene is not None else (nodo.get_name() or "")
            if nombre is not None and texto != nombre:
                continue
            # WebKit expone el texto con su text-transform (MAYÚSCULAS): sin distinguir.
            if contiene is not None and contiene.casefold() not in texto.casefold():
                continue
            return nodo
        except Exception:
            continue
    return None


def pulsar(nodo):
    accion = nodo.get_action_iface()
    if accion is None or accion.get_n_actions() == 0:
        fallo(f"«{nodo.get_name()}» no tiene acciones")
    accion.do_action(0)


def app_por_pid(pid):
    escritorio = Atspi.get_desktop(0)
    for i in range(escritorio.get_child_count()):
        app = escritorio.get_child_at_index(i)
        try:
            if app is not None and app.get_process_id() == pid:
                return app
        except Exception:
            pass
    return None


def ventana(app, titulo):
    for i in range(app.get_child_count()):
        hijo = app.get_child_at_index(i)
        if hijo is not None and hijo.get_name() == titulo:
            return hijo
    return None


def captura(capturas, nombre):
    ruta = os.path.join(capturas, nombre)
    subprocess.run(["grim", ruta], check=True, timeout=15)
    print(f"  captura: {ruta}", flush=True)


def anadir(app, principal, ruta):
    pulsar(esperar(lambda: buscar(principal, "button", "AÑADIR IMÁGENES"), 10, "el botón AÑADIR IMÁGENES"))
    dialogo = esperar(lambda: ventana(app, "Open File"), 10, "el diálogo de archivos")
    selector = esperar(
        lambda: next(
            (n for n in recorrer(dialogo) if n.get_role_name() == "file chooser" and n.get_name() != "Open File"),
            None,
        ),
        10,
        "el selector de archivos",
    )
    pulsar(selector)  # show_location: muestra el campo «Lugar»
    campo = esperar(lambda: buscar(dialogo, "text", visible=True), 10, "el campo de ruta visible")
    campo.get_editable_text_iface().set_text_contents(ruta)
    esperar(lambda: Atspi.Text.get_text(campo, 0, -1) == ruta, 5, "que el campo tenga la ruta")
    time.sleep(0.5)  # GTK valida la ruta en segundo plano antes de aceptar «Abrir»
    pulsar(esperar(lambda: buscar(dialogo, "button", "Abrir"), 10, "el botón Abrir"))
    esperar(lambda: ventana(app, "Open File") is None, 10, "que se cierre el diálogo")


def huella(ruta):
    with open(ruta, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def main():
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    binario, trabajo = sys.argv[1], os.path.abspath(sys.argv[2])
    fotos = os.path.join(trabajo, "fotos")
    capturas = os.path.join(trabajo, "capturas")
    os.makedirs(capturas, exist_ok=True)
    originales = {n: huella(os.path.join(fotos, n)) for n in ("muestra.png", "muestra.jpg")}

    entorno = dict(os.environ)
    entorno.pop("NO_AT_BRIDGE", None)  # sin esto GTK no publica su árbol de accesibilidad
    entorno.pop("DISPLAY", None)
    entorno["GDK_BACKEND"] = "wayland"
    for variable, sub in (("XDG_CONFIG_HOME", "config"), ("XDG_DATA_HOME", "datos"), ("XDG_CACHE_HOME", "cache")):
        entorno[variable] = os.path.join(trabajo, "xdg", sub)  # no toca los ajustes del usuario
        os.makedirs(entorno[variable], exist_ok=True)

    paso(f"arrancar {binario} en {os.environ.get('WAYLAND_DISPLAY')}")
    principal = None
    proceso = subprocess.Popen([binario], env=entorno, stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT)
    try:
        app = esperar(lambda: app_por_pid(proceso.pid), 30, "que la app aparezca en AT-SPI")
        principal = esperar(lambda: ventana(app, "Conversor de imagen"), 30, "la ventana principal")
        esperar(lambda: buscar(principal, "button", "AÑADIR IMÁGENES"), 30, "que cargue la interfaz")
        time.sleep(1)
        captura(capturas, "01-inicio.png")

        for nombre in ("muestra.png", "muestra.jpg"):
            paso(f"añadir {nombre} con el diálogo de archivos")
            anadir(app, principal, os.path.join(fotos, nombre))
            esperar(lambda n=nombre: buscar(principal, "list item", contiene=n), 10, f"{nombre} en la lista")
        captura(capturas, "02-lista.png")

        paso("elegir WEBP y comprimir")
        pulsar(esperar(lambda: buscar(principal, "radio button", "WEBP"), 10, "la opción WEBP"))
        pulsar(esperar(lambda: buscar(principal, "button", "COMPRIMIR"), 10, "el botón COMPRIMIR"))
        # Espera al resumen FINAL: durante el lote el estado dice «Procesando n / 2…»
        # y no hay que aceptar un texto intermedio.
        def resumen_final():
            nodo = buscar(principal, "status bar")
            valor = texto_de(nodo).upper() if nodo is not None else ""
            fin = valor.startswith("2 COMPRIMIDAS") or "ERROR" in valor or "FALL" in valor
            return valor if fin else None

        texto = esperar(resumen_final, 60, "el resumen final del lote")
        print(f"  estado: {texto}", flush=True)
        time.sleep(1)  # deja terminar la animación antes de capturar
        captura(capturas, "03-resultado.png")
        if not texto.startswith("2 COMPRIMIDAS") or "ERROR" in texto:
            fallo(f"resumen inesperado: {texto}")
    except BaseException:
        try:
            captura(capturas, "error.png")  # lo que se veía cuando falló
            print("  textos accesibles de la ventana:", flush=True)
            for nodo in recorrer(principal):
                valor = texto_de(nodo).strip()
                if valor:
                    print(f"    [{nodo.get_role_name()}] {valor[:100]!r}", flush=True)
        except Exception:
            pass
        raise
    finally:
        proceso.terminate()
        try:
            proceso.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proceso.kill()

    paso("comprobar archivos")
    salidas = sorted(n for n in os.listdir(fotos) if n.endswith(".webp"))
    print(f"  salidas: {', '.join(salidas) or 'ninguna'}", flush=True)
    if len(salidas) != 2:
        fallo(f"se esperaban 2 salidas WebP y hay {len(salidas)}")
    for nombre in salidas:
        with open(os.path.join(fotos, nombre), "rb") as f:
            cabecera = f.read(12)
        if cabecera[:4] != b"RIFF" or cabecera[8:12] != b"WEBP":
            fallo(f"{nombre} no es un WebP")
    for nombre, valor in originales.items():
        if huella(os.path.join(fotos, nombre)) != valor:
            fallo(f"el original {nombre} ha cambiado")
    print("  originales intactos", flush=True)


if __name__ == "__main__":
    main()
