export function hexARgb(hex) {
  const completo = hex.length === 4
    ? `#${[...hex.slice(1)].map(canal => canal + canal).join('')}`
    : hex;
  return [1, 3, 5].map(inicio => parseInt(completo.slice(inicio, inicio + 2), 16));
}

function rgbAHex(canales) {
  return `#${canales.map(canal => Math.round(canal).toString(16).padStart(2, '0')).join('')}`;
}

export function mezclar(hexA, hexB, k) {
  const a = hexARgb(hexA);
  const b = hexARgb(hexB);
  return rgbAHex(a.map((canal, indice) => canal * (1 - k) + b[indice] * k));
}

export function luminosidad(hex) {
  const canales = hexARgb(hex).map(canal => {
    const srgb = canal / 255;
    // WCAG compara luz lineal: los canales sRGB todavía incluyen la curva de la pantalla.
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return canales[0] * 0.2126 + canales[1] * 0.7152 + canales[2] * 0.0722;
}

export function contraste(hexA, hexB) {
  const a = luminosidad(hexA);
  const b = luminosidad(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function textoSobre(fondo, textoOscuro, textoClaro) {
  return contraste(fondo, textoOscuro) >= contraste(fondo, textoClaro) ? textoOscuro : textoClaro;
}

function rgba(hex, alfa) {
  return `rgba(${hexARgb(hex).join(',')},${alfa})`;
}

export function tokensDeOmarchy({ modo, colores }) {
  const oscuro = modo === 'oscuro';
  const fondo = colores.background;
  const tinta = colores.foreground;
  // Los tonos ausentes heredan primero uno afín del tema para conservar su identidad.
  const paleta = {
    rojo: colores.red ?? colores.bright_red ?? '#c34043',
    azul: colores.blue ?? colores.bright_blue ?? '#7e9cd8',
    amarillo: colores.yellow ?? colores.bright_yellow ?? '#c0a36e',
    magenta: colores.magenta ?? colores.bright_magenta ?? '#957fb8',
    menta: colores.cyan ?? colores.bright_cyan ?? colores.green ?? colores.bright_green ?? '#6a9589',
    naranja: colores.orange ?? colores.yellow ?? colores.red ?? '#c17158',
    verde: colores.green ?? colores.bright_green ?? '#76946a',
  };
  const acento = colores.accent ?? paleta.azul;
  const masOscuro = [fondo, colores.darker_background ?? fondo, colores.dark_background ?? fondo, tinta]
    .reduce((a, b) => luminosidad(a) <= luminosidad(b) ? a : b);
  const masClaro = [tinta, colores.bright_foreground ?? tinta, colores.light_foreground ?? tinta, fondo]
    .reduce((a, b) => luminosidad(a) >= luminosidad(b) ? a : b);
  let tintaSuave = mezclar(tinta, fondo, 0.45);
  // Los pasos enteros evitan que el redondeo flotante salte el límite de mezcla de 0,2.
  for (let paso = 8; contraste(tintaSuave, fondo) < 4.5 && paso >= 4; paso--) {
    tintaSuave = mezclar(tinta, fondo, paso / 20);
  }
  const info = mezclar(fondo, tinta, 0.22);
  const variables = {
    '--papel': fondo,
    '--tinta': tinta,
    '--tinta-suave': tintaSuave,
    '--rejilla': rgba(tinta, oscuro ? 0.055 : 0.06),
    ...Object.fromEntries(Object.entries(paleta).map(([nombre, color]) => [`--${nombre}`, color])),
    '--info': info,
    '--placeholder': mezclar(tinta, fondo, 0.6),
    '--progreso-fondo': mezclar(fondo, tinta, 0.07),
    '--sobre-color-claro': masOscuro,
    '--sobre-color-oscuro': masClaro,
    ...Object.fromEntries(Object.entries({ ...paleta, info }).map(([nombre, color]) => [
      `--sobre-${nombre}`, textoSobre(color, masOscuro, masClaro),
    ])),
    '--metal-luz': mezclar(fondo, tinta, 0.85),
    '--metal-sombra': mezclar(fondo, tinta, 0.45),
    '--metal-reflejo': mezclar(fondo, tinta, 0.7),
    '--glitch-rojo-suave': rgba(paleta.rojo, 0.45),
    '--glitch-azul-suave': rgba(paleta.azul, 0.45),
    '--glitch-rojo': rgba(paleta.rojo, 0.8),
    '--glitch-azul': rgba(paleta.azul, 0.8),
    '--panel-tinta': tinta,
    '--panel-tenue': tintaSuave,
    '--panel-acento': acento,
    '--panel-brillo': oscuro ? `drop-shadow(0 0 5px ${rgba(acento, 0.5)})` : 'none',
  };
  return { tema: oscuro ? 'oscuro' : 'claro', esquema: oscuro ? 'dark' : 'light', variables };
}
